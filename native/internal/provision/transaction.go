// Package provision previews and executes approved local package transactions.
package provision

import (
	"errors"
	"fmt"
	"regexp"
	"slices"
	"strconv"
	"strings"

	"github.com/MattBunch/devkit-mcp/native/internal/resolver"
)

const (
	apt = "/usr/bin/apt-get"
	dnf = "/usr/bin/dnf5"
)

type Transaction struct {
	manager string
	names   []string
	preview []string
	apply   []string
}

type Change struct {
	Package string `json:"package"`
	Version string `json:"version"`
	Source  string `json:"source"`
}

var (
	packageToken   = regexp.MustCompile(`^[a-z0-9][a-z0-9.+-]{0,127}$`)
	aptSummary     = regexp.MustCompile(`^([0-9]+) upgraded, ([0-9]+) newly installed, ([0-9]+) to remove and [0-9]+ not upgraded\.$`)
	aptRow         = regexp.MustCompile(`^(Inst|Conf) ([a-z0-9][a-z0-9.+-]*(?::[a-z0-9-]+)?) \(([0-9][a-zA-Z0-9.+:~_\-]*) ([^)]+)\)$`)
	dnfSummary     = regexp.MustCompile(`^Installing:\s+([0-9]+) packages?$`)
	dnfRow         = regexp.MustCompile(`^([A-Za-z0-9][A-Za-z0-9.+_-]*)\s+([a-zA-Z0-9_]+)\s+([0-9][A-Za-z0-9.:+_~\-]*)\s+([^\s]+)\s+[0-9.]+\s+(?:[kKMGT]i?B|B)$`)
	destructiveRow = regexp.MustCompile(`(?i)^(Remv |Purg |Removing\b|Erasing\b|Replacing\b|Downgrading\b|Reinstalling\b|Upgrading\b|Obsoleting\b)`)
)

func transaction(plan resolver.Plan) (Transaction, error) {
	if plan.Compatibility != "eligible" {
		return Transaction{}, errors.New("This target has no automated package installation policy.")
	}
	for _, item := range plan.Items {
		if item.Strategy == "native" && (item.State == "unknown" || item.State == "mismatch") {
			return Transaction{}, errors.New("Native package state is uncertain. Resolve the package inventory or use devkit verify before applying.")
		}
	}
	var names []string
	for _, action := range plan.Operations {
		if action.Kind != "native-install" || !packageToken.MatchString(action.PackageName) {
			return Transaction{}, errors.New("Invalid native package mapping.")
		}
		if !slices.Contains(names, action.PackageName) {
			names = append(names, action.PackageName)
		}
	}
	switch plan.Platform.Distro {
	case "ubuntu", "debian":
		flags := []string{"--no-remove", "--no-install-recommends", "-o", "APT::Get::AllowUnauthenticated=false"}
		args := slices.Concat(flags, []string{"install"}, names)
		return Transaction{apt, names, slices.Concat([]string{"-s"}, args), args}, nil
	case "fedora":
		flags := []string{"--setopt=install_weak_deps=False", "--setopt=obsoletes=False", "--setopt=*.gpgcheck=True"}
		args := slices.Concat(flags, []string{"install", "--no-allow-downgrade"}, names)
		return Transaction{dnf, names,
			slices.Concat([]string{"--cacheonly", "--assumeno"}, args),
			slices.Concat([]string{"--setopt=metadata_expire=-1"}, args)}, nil
	default:
		return Transaction{}, errors.New("No trusted package manager for the target.")
	}
}

func parsePreview(manager string, code int, output string, requested []string) ([]Change, error) {
	var changes []Change
	var err error
	switch manager {
	case apt:
		if code == 0 {
			changes, err = parseAPT(output)
		}
	case dnf:
		if code == 1 {
			changes, err = parseDNF(output)
		}
	}
	if err != nil || len(changes) == 0 {
		return nil, errors.New("Package manager preview did not prove an install-only transaction. Check the local repository cache and package database.")
	}
	for _, name := range requested {
		if !slices.ContainsFunc(changes, func(change Change) bool {
			pkg, _, _ := strings.Cut(change.Package, ":")
			return pkg == name
		}) {
			return nil, fmt.Errorf("Package manager preview omitted the requested package %s.", name)
		}
	}
	return changes, nil
}

var errPreview = errors.New("ambiguous package transaction")

func parseAPT(output string) ([]Change, error) {
	count := -1
	var installs, configure []Change
	for line := range strings.SplitSeq(output, "\n") {
		line = strings.TrimSpace(line)
		if destructiveRow.MatchString(line) {
			return nil, errPreview
		}
		if match := aptSummary.FindStringSubmatch(line); match != nil {
			if count >= 0 || match[1] != "0" || match[3] != "0" {
				return nil, errPreview
			}
			count, _ = strconv.Atoi(match[2])
		}
		if strings.HasPrefix(line, "Inst ") || strings.HasPrefix(line, "Conf ") {
			match := aptRow.FindStringSubmatch(line)
			if match == nil {
				return nil, errPreview
			}
			change := Change{match[2], match[3], match[4]}
			if match[1] == "Inst" {
				installs = append(installs, change)
			} else {
				configure = append(configure, change)
			}
		}
	}
	seen := make(map[string]bool, len(installs))
	for _, change := range installs {
		if seen[change.Package] || !slices.Contains(configure, change) {
			return nil, errPreview
		}
		seen[change.Package] = true
	}
	if count != len(installs) || len(configure) != len(installs) {
		return nil, errPreview
	}
	return installs, nil
}

func parseDNF(output string) ([]Change, error) {
	count := -1
	mode := ""
	aborted := false
	var installs []Change
	for line := range strings.SplitSeq(output, "\n") {
		line = strings.TrimSpace(line)
		if destructiveRow.MatchString(line) {
			return nil, errPreview
		}
		switch line {
		case "Installing:", "Installing dependencies:", "Installing weak dependencies:":
			if mode == "summary" {
				return nil, errPreview
			}
			mode = "rows"
			continue
		case "Transaction Summary:":
			mode = "summary"
			continue
		case "Operation aborted by the user.", "Operation aborted.", "Exiting on user command.":
			aborted = true
			continue
		}
		if mode == "summary" {
			if match := dnfSummary.FindStringSubmatch(line); match != nil {
				if count >= 0 {
					return nil, errPreview
				}
				count, _ = strconv.Atoi(match[1])
			}
		}
		if mode == "rows" && line != "" {
			match := dnfRow.FindStringSubmatch(line)
			if match == nil {
				return nil, errPreview
			}
			change := Change{match[1] + ":" + match[2], match[3], match[4]}
			if slices.ContainsFunc(installs, func(item Change) bool { return item.Package == change.Package }) {
				return nil, errPreview
			}
			installs = append(installs, change)
		}
	}
	if !aborted || count != len(installs) {
		return nil, errPreview
	}
	return installs, nil
}
