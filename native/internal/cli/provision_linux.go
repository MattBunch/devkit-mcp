package cli

import (
	"fmt"
	"io"
	"os"
	"strings"

	"github.com/MattBunch/devkit-mcp/native/internal/catalogue"
	"github.com/MattBunch/devkit-mcp/native/internal/manifest"
	"github.com/MattBunch/devkit-mcp/native/internal/provision"
	"github.com/MattBunch/devkit-mcp/native/internal/resolver"
)

const exitProvision = 4

func (a App) runProvision(command string, opts planningOptions, data catalogue.Data, selection manifest.Selection,
	exported *manifest.Manifest, stdout, stderr io.Writer) int {
	refresh := func() (resolver.Plan, error) {
		system, environment, _ := a.Platform.Inspect(data)
		target := system.Target(environment)
		if exported != nil {
			if err := exported.MatchTarget(data, target); err != nil {
				return resolver.Plan{}, err
			}
		}
		local := selection
		local.Platform = target
		packages := provision.PackageInventory(a.Inventory, target)
		facts := resolver.PackageObservations(data, target.Distro, packages)
		for _, tool := range a.Inventory.Inspect(data, target.Distro, false).Tools {
			// A Docker executable can block selecting Podman, but PATH is
			// never promoted to evidence that a mapped package is installed.
			if tool.ID == "docker" && tool.Availability == "present" {
				facts.Conflicts[tool.ID] = true
			}
		}
		if command == "upgrade" {
			if version := provision.SystemNodeVersion(); version != "" {
				facts.Installed["node"] = version
			}
		}
		return resolver.ResolveObserved(data, local, facts), nil
	}
	plan, err := refresh()
	if err != nil {
		return selectionError(stderr, err)
	}

	switch command {
	case "diff", "upgrade":
		items := make([]resolver.Item, 0, len(plan.Items))
		for _, item := range plan.Items {
			if command == "diff" && (item.State != "satisfied" || item.Reason != nil) ||
				command == "upgrade" && item.State == "mismatch" && item.Reason == nil {
				items = append(items, item)
			}
		}
		if opts.json {
			return outputJSON(stdout, stderr, struct {
				SchemaVersion int             `json:"schemaVersion"`
				Items         []resolver.Item `json:"items"`
				Warnings      []string        `json:"warnings"`
			}{1, items, plan.Warnings})
		}
		var out strings.Builder
		fmt.Fprintf(&out, "DevKit %s · %s · %s\n", command, plan.Profile, plan.Compatibility)
		for _, item := range items {
			fmt.Fprintf(&out, "  %s · %s", item.ID, item.State)
			if item.Reason != nil {
				fmt.Fprintf(&out, " (%s)", *item.Reason)
			}
			if item.Version != nil {
				fmt.Fprintf(&out, " [%s]", *item.Version)
			}
			out.WriteByte('\n')
		}
		if len(items) == 0 {
			out.WriteString("  No candidates.\n")
		}
		return outputText(stdout, stderr, out.String())
	case "verify":
		checks := provision.Verify(plan, provision.SystemToolAvailable)
		failed := false
		var result int
		for _, check := range checks {
			if check.Status != "verified" && check.Status != "manual" {
				failed = true
			}
		}
		if opts.json {
			result = outputJSON(stdout, stderr, checks)
		} else {
			var out strings.Builder
			for _, check := range checks {
				fmt.Fprintf(&out, "%s · %s\n", check.ID, check.Status)
			}
			result = outputText(stdout, stderr, out.String())
		}
		if result == exitOK && failed {
			return exitProvision
		}
		return result
	default:
		input := a.Input
		if input == nil {
			input = os.Stdin
		}
		runtime := provision.System(input, stderr, a.Inventory.UID, a.Inventory.EUID)
		report, err := runtime.Apply(plan, refresh, opts.dryRun, input, stdout, stderr)
		if err != nil {
			fmt.Fprintf(stderr, "devkit: %s\n", err)
			return exitProvision
		}
		if opts.json {
			return outputJSON(stdout, stderr, report)
		}
		var out strings.Builder
		fmt.Fprintf(&out, "Apply status: %s\n", report.Status)
		if opts.dryRun {
			for _, change := range report.Changes {
				fmt.Fprintf(&out, "  %s %s (%s)\n", change.Package, change.Version, change.Source)
			}
		}
		for _, check := range report.Checks {
			fmt.Fprintf(&out, "  %s · %s\n", check.ID, check.Status)
		}
		return outputText(stdout, stderr, out.String())
	}
}
