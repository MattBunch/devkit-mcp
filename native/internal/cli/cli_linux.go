// Package cli implements the Native command and output contracts.
package cli

import (
	"encoding/json"
	"flag"
	"fmt"
	"io"
	"os"
	"slices"
	"strings"

	"github.com/MattBunch/devkit-mcp/native/internal/buildinfo"
	"github.com/MattBunch/devkit-mcp/native/internal/catalogue"
	"github.com/MattBunch/devkit-mcp/native/internal/inventory"
	"github.com/MattBunch/devkit-mcp/native/internal/platform"
	"github.com/MattBunch/devkit-mcp/native/internal/probe"
)

const (
	exitOK        = 0
	exitFailure   = 1
	exitUsage     = 2
	schemaVersion = 1

	usage       = "Usage: devkit [--help | version | doctor | profiles | catalogue | plan | validate | diff | verify | upgrade | apply | tui]\n"
	doctorUsage = "Usage: devkit doctor [--json]\nInspect the local Linux environment.\n"
)

type Doctor struct {
	SchemaVersion   int                    `json:"schemaVersion"`
	Build           buildinfo.Info         `json:"build"`
	Platform        platform.System        `json:"platform"`
	Environment     platform.Environment   `json:"environment"`
	Privileges      inventory.Privileges   `json:"privileges"`
	PackageManagers []inventory.Executable `json:"packageManagers"`
	Tools           []inventory.Tool       `json:"tools"`
	Warnings        []Warning              `json:"warnings"`
}

type Warning struct {
	Code    string `json:"code"`
	Message string `json:"message"`
}

var warningMessages = map[string]string{
	"dpkg_status_unavailable": "The local dpkg status file is unavailable. Package versions are unknown.",
	"kernel_unavailable":      "Linux kernel information is unavailable.",
	"os_release_malformed":    "Some distribution metadata is missing or malformed.",
	"os_release_missing":      "No os-release file was found.",
	"os_release_unreadable":   "The os-release file could not be read.",
}

type App struct {
	Platform      platform.Probe
	Inventory     inventory.Probe
	Input         io.Reader
	Hostname      func() (string, error)
	LoadCatalogue func() (catalogue.Data, error)
}

func Run(args []string, stdout, stderr io.Writer) int {
	return App{Platform: platform.SystemProbe(), Inventory: inventory.SystemProbe(), Input: os.Stdin, Hostname: os.Hostname, LoadCatalogue: catalogue.Load}.Run(args, stdout, stderr)
}

func (a App) Run(args []string, stdout, stderr io.Writer) int {
	if len(args) == 0 || slices.Equal(args, []string{"--help"}) || slices.Equal(args, []string{"-h"}) {
		return outputText(stdout, stderr, usage)
	}
	if _, planning := planningUsage[args[0]]; planning {
		return a.runPlanning(args[0], args[1:], stdout, stderr)
	}
	jsonOutput := false
	switch args[0] {
	case "version":
		if len(args) != 1 {
			return usageError(stderr, "version takes no arguments")
		}
	case "doctor":
		if len(args) == 2 && (args[1] == "--help" || args[1] == "-h") {
			return outputText(stdout, stderr, doctorUsage)
		}
		flags := flag.NewFlagSet("doctor", flag.ContinueOnError)
		flags.SetOutput(io.Discard)
		flags.BoolVar(&jsonOutput, "json", false, "emit one JSON report")
		// Keep the public option grammar exact. flag also accepts -json,
		// repeats and boolean assignments, which are outside this interface.
		if err := flags.Parse(args[1:]); err != nil || flags.NArg() != 0 ||
			(len(args) > 1 && !slices.Equal(args[1:], []string{"--json"})) {
			return usageError(stderr, "doctor accepts --json or --help")
		}
	default:
		return usageError(stderr, "unknown command")
	}

	data, err := a.LoadCatalogue()
	if err != nil {
		return catalogueError(stderr)
	}
	build := buildinfo.Current(data)
	if args[0] == "version" {
		return outputText(stdout, stderr, versionLine(build))
	}

	system, environment, codes := a.Platform.Inspect(data)
	observed := a.Inventory.Inspect(data, system.Distro, !jsonOutput)
	codes = append(codes, observed.Warnings...)
	slices.Sort(codes)
	warnings := make([]Warning, 0, len(codes))
	for _, code := range codes {
		warnings = append(warnings, Warning{code, warningMessages[code]})
	}
	report := Doctor{schemaVersion, build, system, environment, observed.Privileges, observed.PackageManagers, observed.Tools, warnings}
	if jsonOutput {
		return outputJSON(stdout, stderr, report)
	}
	host, _ := a.Hostname()
	return outputText(stdout, stderr, render(report, observed.Username, probe.Display(host)))
}

func usageError(stderr io.Writer, message string) int {
	fmt.Fprintf(stderr, "devkit: %s\n%s", message, usage)
	return exitUsage
}

func catalogueError(stderr io.Writer) int {
	fmt.Fprintln(stderr, "devkit: cannot read the embedded catalogue. Rebuild or replace the binary.")
	return exitFailure
}

func outputJSON(stdout, stderr io.Writer, value any) int {
	if err := json.NewEncoder(stdout).Encode(value); err != nil {
		return writeError(stderr)
	}
	return exitOK
}

func outputText(stdout, stderr io.Writer, value string) int {
	if _, err := io.WriteString(stdout, value); err != nil {
		return writeError(stderr)
	}
	return exitOK
}

func writeError(stderr io.Writer) int {
	fmt.Fprintln(stderr, "devkit: could not write output")
	return exitFailure
}

func versionLine(info buildinfo.Info) string {
	return fmt.Sprintf("DevKit Native %s (%s) %s/%s %s\nCatalogue %s %s\n",
		info.Version, info.Revision, info.GOOS, info.GOARCH, info.GoVersion, info.ManifestVersion, info.CatalogueDigest)
}

func render(report Doctor, user, host *string) string {
	var out strings.Builder
	out.WriteString(versionLine(report.Build))
	system := report.Platform
	fmt.Fprintf(&out, "\nSystem\n  Distribution  %s [%s %s]\n  Family        %s\n  Kernel        %s\n  Architecture  %s\n  Hostname      %s\n  DevKit policy %s\n",
		value(system.Name), system.Distro, system.Version, system.Family, value(system.KernelRelease), system.Arch, value(host), system.DevKitStatus)
	fmt.Fprintf(&out, "  WSL           %s\n  Container     %s\n  VM            %s\n  Systemd hint  %s\n  Desktop hint  %s\n",
		report.Environment.WSL.Status, report.Environment.Container.Status, report.Environment.VM.Status, report.Environment.Systemd, report.Environment.Desktop)
	p := report.Privileges
	userLabel := value(user)
	if user == nil {
		userLabel = fmt.Sprint(p.EUID)
	}
	fmt.Fprintf(&out, "\nPrivileges\n  User          %s (UID %d, EUID %d)\n  Root          %t\n  CapEff        %s\n",
		userLabel, p.UID, p.EUID, p.IsRoot, value(p.EffectiveCapabilities))
	for _, tool := range p.EscalationTools {
		fmt.Fprintf(&out, "  %-14s%s\n", tool.ID, tool.Availability)
	}
	out.WriteString("\nPackage manager commands\n")
	for _, manager := range report.PackageManagers {
		fmt.Fprintf(&out, "  %-14s%s\n", manager.ID, manager.Availability)
	}
	out.WriteString("\nDevelopment tools\n")
	for _, tool := range report.Tools {
		fmt.Fprintf(&out, "  %-26s%s", tool.ID, tool.Availability)
		if tool.Executable != nil && *tool.Executable != tool.ID {
			fmt.Fprintf(&out, " (%s)", *tool.Executable)
		}
		if tool.Version != nil {
			fmt.Fprintf(&out, " · package %s [%s]", *tool.Version, *tool.VersionSource)
		}
		out.WriteByte('\n')
	}
	if len(report.Warnings) > 0 {
		out.WriteString("\nWarnings\n")
		for _, warning := range report.Warnings {
			fmt.Fprintf(&out, "  %s\n", warning.Message)
		}
	}
	return out.String()
}

func value(value *string) string {
	if value != nil {
		return *value
	}
	return "unknown"
}
