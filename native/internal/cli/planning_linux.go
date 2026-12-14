package cli

import (
	"errors"
	"fmt"
	"io"
	"slices"
	"strings"

	"github.com/MattBunch/devkit-mcp/native/internal/catalogue"
	"github.com/MattBunch/devkit-mcp/native/internal/manifest"
	"github.com/MattBunch/devkit-mcp/native/internal/probe"
	"github.com/MattBunch/devkit-mcp/native/internal/resolver"
)

const exitManifest = 3

var planningUsage = map[string]string{
	"tui":       "Usage: devkit tui [--profile ID | --manifest FILE] [--dry-run]\nExplore profiles, select packages and review a plan. --dry-run disables installation.\n",
	"profiles":  "Usage: devkit profiles [--json]\nList profiles and their default package selections.\n",
	"catalogue": "Usage: devkit catalogue [--json]\nList embedded package definitions and mappings.\n",
	"plan":      "Usage: devkit plan [--profile ID | --manifest FILE] [--json]\nBuild an offline plan for the local target.\n",
	"diff":      "Usage: devkit diff [--profile ID | --manifest FILE] [--json]\nShow local package differences.\n",
	"verify":    "Usage: devkit verify [--profile ID | --manifest FILE] [--json]\nVerify local package evidence.\n",
	"upgrade":   "Usage: devkit upgrade [--profile ID | --manifest FILE] [--json]\nReport known version mismatches.\n",
	"apply":     "Usage: devkit apply [--profile ID | --manifest FILE] [--dry-run [--json]]\nReview or apply a native install-only transaction.\n",
	"validate":  "Usage: devkit validate --manifest FILE [--json]\nValidate a selection file independently of the host.\n",
}

type planningOptions struct {
	json    bool
	dryRun  bool
	profile string
	file    string
}

type profileRow struct {
	ID string `json:"id"`
	catalogue.Profile
}

func parsePlanningOptions(command string, args []string) (planningOptions, bool) {
	var opts planningOptions
	for len(args) > 0 {
		flag := args[0]
		args = args[1:]
		switch flag {
		case "--json":
			if opts.json {
				return opts, false
			}
			opts.json = true
		case "--dry-run":
			if (command != "apply" && command != "tui") || opts.dryRun {
				return opts, false
			}
			opts.dryRun = true
		case "--profile", "--manifest":
			if len(args) == 0 || args[0] == "" || strings.HasPrefix(args[0], "--") ||
				opts.profile != "" || opts.file != "" {
				return opts, false
			}
			if flag == "--profile" && command != "validate" && command != "profiles" && command != "catalogue" {
				opts.profile = args[0]
			} else if flag == "--manifest" && command != "profiles" && command != "catalogue" {
				opts.file = args[0]
			} else {
				return opts, false
			}
			args = args[1:]
		default:
			return opts, false
		}
	}
	return opts, (command != "tui" || !opts.json) && (command != "validate" || opts.file != "") && (command != "apply" || !opts.json || opts.dryRun)
}

func (a App) runPlanning(command string, args []string, stdout, stderr io.Writer) int {
	if slices.Equal(args, []string{"--help"}) || slices.Equal(args, []string{"-h"}) {
		return outputText(stdout, stderr, planningUsage[command])
	}
	opts, valid := parsePlanningOptions(command, args)
	if !valid {
		fmt.Fprint(stderr, planningUsage[command])
		return exitUsage
	}
	data, err := a.LoadCatalogue()
	if err != nil {
		return catalogueError(stderr)
	}
	switch command {
	case "profiles":
		rows := make([]profileRow, 0, len(data.ProfileIDs))
		var out strings.Builder
		for _, id := range data.ProfileIDs {
			item := data.Profiles[id]
			rows = append(rows, profileRow{id, item})
			fmt.Fprintf(&out, "%s — %s\n  %s\n", id, item.Description, strings.Join(item.Packages, ", "))
		}
		if opts.json {
			return outputJSON(stdout, stderr, rows)
		}
		return outputText(stdout, stderr, out.String())
	case "catalogue":
		if opts.json {
			return outputJSON(stdout, stderr, data)
		}
		var out strings.Builder
		fmt.Fprintf(&out, "DevKit catalogue %s (%s)\n", data.ManifestVersion, data.CatalogueDigest)
		for _, item := range data.Tools {
			fmt.Fprintf(&out, "  %s — %s\n", item.ID, item.Description)
		}
		out.WriteString("Use --json for package mappings and dependency details.\n")
		return outputText(stdout, stderr, out.String())
	}

	var selection manifest.Selection
	var exported *manifest.Manifest
	if opts.file != "" {
		bytes, err := a.Inventory.Read(opts.file, manifest.MaxBytes)
		switch {
		case errors.Is(err, probe.ErrLimit):
			return selectionError(stderr, &manifest.Error{Code: "manifest_too_large", Message: "Use a DevKit selection file of at most 64 KiB."})
		case err != nil:
			return selectionError(stderr, &manifest.Error{Code: "manifest_unreadable", Message: "Provide a readable DevKit selection file."})
		}
		parsed, err := manifest.Parse(bytes, data)
		if err != nil {
			return selectionError(stderr, err)
		}
		exported = &parsed
		if command == "validate" {
			if opts.json {
				result := struct {
					Valid           bool   `json:"valid"`
					SchemaVersion   int    `json:"schemaVersion"`
					ManifestVersion string `json:"manifestVersion"`
					Digest          string `json:"digest"`
					Profile         string `json:"profile"`
				}{true, exported.SchemaVersion, exported.ManifestVersion, exported.Digest, exported.Profile}
				return outputJSON(stdout, stderr, result)
			}
			return outputText(stdout, stderr, fmt.Sprintf("Valid DevKit %s manifest for profile %s\n", exported.ManifestVersion, exported.Profile))
		}
		selection = exported.Selection
	} else {
		selection.Profile = opts.profile
		if selection.Profile == "" {
			selection.Profile = "minimal"
		}
		if _, known := data.Profiles[selection.Profile]; !known {
			return usageError(stderr, "Unknown profile. See devkit profiles.")
		}
	}

	if command != "plan" && command != "tui" {
		return a.runProvision(command, opts, data, selection, exported, stdout, stderr)
	}
	system, environment, _ := a.Platform.Inspect(data)
	target := system.Target(environment)
	if opts.file != "" {
		if err := exported.MatchTarget(data, target); err != nil {
			return selectionError(stderr, err)
		}
	}
	selection.Platform = target
	if command == "tui" {
		return a.runTUI(opts, data, selection, exported, stdout, stderr)
	}
	plan := resolver.Resolve(data, selection, a.Inventory.Packages(target))
	if opts.json {
		return outputJSON(stdout, stderr, plan)
	}
	return outputText(stdout, stderr, renderPlan(plan))
}

func selectionError(stderr io.Writer, err error) int {
	fmt.Fprintf(stderr, "devkit: %s\n", err)
	return exitManifest
}

func renderPlan(plan resolver.Plan) string {
	var out strings.Builder
	fmt.Fprintf(&out, "DevKit %s · %s · %s\nTarget: %s %s (%s, WSL %s)\n",
		plan.ManifestVersion, plan.Profile, plan.Compatibility,
		plan.Platform.Distro, plan.Platform.Version, plan.Platform.Arch, plan.Platform.WSL)
	for _, item := range plan.Items {
		fmt.Fprintf(&out, "  %s: %s · %s", item.ID, item.State, item.Strategy)
		if item.Reason != nil {
			fmt.Fprintf(&out, " (%s)", *item.Reason)
		}
		if item.PackageName != nil {
			fmt.Fprintf(&out, " [%s, repository availability unverified]", *item.PackageName)
		}
		out.WriteByte('\n')
	}
	fmt.Fprintf(&out, "\nNative install candidates with confirmed local absence: %d\n", len(plan.Operations))
	for _, warning := range plan.Warnings {
		if warning == "package-inventory-incomplete" {
			out.WriteString("Local package inventory is incomplete. Some package states are unknown.\n")
		}
	}
	if plan.Guide != "" {
		fmt.Fprintf(&out, "Distribution guide: %s\n", plan.Guide)
	}
	if len(plan.Configuration) > 0 {
		out.WriteString("Configuration references for manual review:\n")
		for _, module := range plan.Configuration {
			fmt.Fprintf(&out, "  %s · %s @ %s\n", module.ID, module.Repository, module.Revision)
		}
	}
	return out.String()
}
