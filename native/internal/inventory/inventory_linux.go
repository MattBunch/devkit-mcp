// Package inventory reports local executable and privilege observations.
package inventory

import (
	"errors"
	"io/fs"
	"os"
	"path/filepath"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"syscall"

	"github.com/MattBunch/devkit-mcp/native/internal/catalogue"
	"github.com/MattBunch/devkit-mcp/native/internal/probe"
)

const (
	passwdLimit        = 1 << 20
	processStatusLimit = 64 << 10
	dpkgStatusLimit    = 32 << 20
	atCurrentDirectory = -100
	atEffectiveAccess  = 0x200
	executeAccess      = 1
)

type Privileges struct {
	UID                   int          `json:"uid"`
	EUID                  int          `json:"euid"`
	IsRoot                bool         `json:"isRoot"`
	EffectiveCapabilities *string      `json:"effectiveCapabilities"`
	EscalationTools       []Executable `json:"escalationTools"`
}

type Executable struct {
	ID           string `json:"id"`
	Availability string `json:"availability"`
}

type Tool struct {
	ID            string  `json:"id"`
	CatalogueID   *string `json:"catalogueId"`
	Executable    *string `json:"executable"`
	Availability  string  `json:"availability"`
	Version       *string `json:"version"`
	VersionSource *string `json:"versionSource"`
}

type Report struct {
	Privileges      Privileges
	PackageManagers []Executable
	Tools           []Tool
	Username        *string
	Warnings        []string
}

type Probe struct {
	Read       probe.ReadFile
	Path       string
	Executable func(path string) error
	UID        int
	EUID       int
}

var (
	managerIDs     = []string{"apk", "apt", "apt-get", "dnf", "dnf5", "dpkg-query", "pacman", "rpm", "xbps-install", "xbps-query"}
	escalationIDs  = []string{"doas", "sudo"}
	extraToolIDs   = []string{"cargo", "go", "npm", "rustc"}
	capabilityMask = regexp.MustCompile(`^[a-fA-F0-9]{1,16}$`)
)

func SystemProbe() Probe {
	return Probe{probe.File, os.Getenv("PATH"), checkExecutable, os.Getuid(), os.Geteuid()}
}

func checkExecutable(path string) error {
	info, err := os.Stat(path)
	if err != nil {
		return err
	}
	if !info.Mode().IsRegular() {
		return fs.ErrNotExist
	}
	err = syscall.Faccessat(atCurrentDirectory, path, executeAccess, atEffectiveAccess)
	if errors.Is(err, syscall.EACCES) {
		// A denied directory traversal is caught by Stat above. Here the file
		// exists but the current effective user cannot execute it.
		return fs.ErrNotExist
	}
	return err
}

func (p Probe) lookup(names ...string) (string, string) {
	if len(names) == 0 {
		return "", "not_applicable"
	}
	uncertain := false
	searched := false
	for entry := range strings.SplitSeq(p.Path, string(os.PathListSeparator)) {
		if !filepath.IsAbs(entry) {
			continue
		}
		searched = true
		for _, name := range names {
			err := p.Executable(filepath.Join(entry, name))
			if err == nil {
				return name, "present"
			}
			if !errors.Is(err, fs.ErrNotExist) && !errors.Is(err, syscall.ENOTDIR) {
				uncertain = true
			}
		}
	}
	if uncertain || !searched {
		return names[0], "unknown"
	}
	return names[0], "absent"
}

func (p Probe) availability(ids []string) []Executable {
	result := make([]Executable, 0, len(ids))
	for _, id := range ids {
		_, status := p.lookup(id)
		result = append(result, Executable{id, status})
	}
	return result
}

func (p Probe) Inspect(data catalogue.Data, distro string, localNames bool) Report {
	report := Report{
		Privileges:      Privileges{UID: p.UID, EUID: p.EUID, IsRoot: p.EUID == 0, EscalationTools: p.availability(escalationIDs)},
		PackageManagers: p.availability(managerIDs),
		Tools:           make([]Tool, 0, len(data.Tools)+len(extraToolIDs)),
	}
	if status, err := p.Read("/proc/self/status", processStatusLimit); err == nil {
		report.Privileges.EffectiveCapabilities = capabilities(string(status))
	}
	if localNames {
		if passwd, err := p.Read("/etc/passwd", passwdLimit); err == nil {
			report.Username = username(string(passwd), p.EUID)
		}
	}
	var versions map[string]string
	if distro == "debian" || distro == "ubuntu" {
		if status, err := p.Read("/var/lib/dpkg/status", dpkgStatusLimit); err == nil {
			versions = dpkgVersions(string(status))
		} else {
			report.Warnings = append(report.Warnings, "dpkg_status_unavailable")
		}
	}
	for _, item := range data.Tools {
		names := make([]string, 0, 2)
		if alias := item.Binaries[distro]; alias != "" {
			names = append(names, alias)
		} else if item.Executable != "" {
			names = append(names, item.Executable)
		}
		if item.ID == "node" {
			names = append(names, "nodejs")
		}
		name, status := p.lookup(names...)
		tool := Tool{ID: item.ID, CatalogueID: &item.ID, Executable: probe.Display(name), Availability: status}
		if version, found := versions[item.Packages[distro]]; found {
			source := "dpkg-status"
			tool.Version, tool.VersionSource = &version, &source
		}
		report.Tools = append(report.Tools, tool)
	}
	for _, id := range extraToolIDs {
		name, status := p.lookup(id)
		report.Tools = append(report.Tools, Tool{ID: id, Executable: probe.Display(name), Availability: status})
	}
	slices.SortFunc(report.Tools, func(left, right Tool) int { return strings.Compare(left.ID, right.ID) })
	return report
}

func capabilities(status string) *string {
	for line := range strings.SplitSeq(status, "\n") {
		if value, found := strings.CutPrefix(line, "CapEff:"); found {
			if value = strings.TrimSpace(value); capabilityMask.MatchString(value) {
				return &value
			}
			break
		}
	}
	return nil
}

func username(passwd string, uid int) *string {
	want := strconv.Itoa(uid)
	for line := range strings.SplitSeq(passwd, "\n") {
		fields := strings.SplitN(line, ":", 4)
		if len(fields) == 4 && fields[2] == want {
			return probe.Display(fields[0])
		}
	}
	return nil
}
