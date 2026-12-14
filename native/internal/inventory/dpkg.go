package inventory

import (
	"regexp"
	"slices"
	"strings"

	"github.com/MattBunch/devkit-mcp/native/internal/platform"
)

var (
	packageToken      = regexp.MustCompile(`^[a-z0-9][a-z0-9+.-]*$`)
	dpkgVersion       = regexp.MustCompile(`^[0-9][a-zA-Z0-9.+:~-]{0,127}$`)
	dpkgArchitecture  = regexp.MustCompile(`^[a-z0-9][a-z0-9-]*$`)
	packageStates     = []string{"not-installed", "config-files", "half-installed", "unpacked", "half-configured", "triggers-awaited", "triggers-pending", "installed"}
	packageSelections = []string{"unknown", "install", "hold", "deinstall", "purge"}
)

// PackageInventory is evidence from the local package database for the
// target architecture. An empty version still records an installed package.
type PackageInventory struct {
	Installed map[string]string
	Complete  bool
}

func (p Probe) Packages(target platform.Target) PackageInventory {
	if target.Distro != "ubuntu" && target.Distro != "debian" {
		return PackageInventory{}
	}
	var architecture string
	switch target.Arch {
	case "x86_64":
		architecture = "amd64"
	case "arm64":
		architecture = "arm64"
	default:
		return PackageInventory{}
	}
	status, err := p.Read("/var/lib/dpkg/status", dpkgStatusLimit)
	if err != nil {
		return PackageInventory{}
	}
	return dpkgInventory(string(status), architecture)
}

func dpkgVersions(status string) map[string]string {
	result := dpkgInventory(status, "").Installed
	for name, version := range result {
		if version == "" {
			delete(result, name)
		}
	}
	return result
}

func dpkgInventory(status, architecture string) PackageInventory {
	result := PackageInventory{Installed: make(map[string]string), Complete: true}
	for record := range strings.SplitSeq(status, "\n\n") {
		if strings.TrimSpace(record) == "" {
			continue
		}
		fields, wellFormed := dpkgFields(record)
		name, version, arch := fields["Package"], fields["Version"], fields["Architecture"]
		state := strings.Fields(fields["Status"])
		if !wellFormed || !packageToken.MatchString(name) || len(state) != 3 ||
			!slices.Contains(packageSelections, state[0]) || state[1] != "ok" ||
			!slices.Contains(packageStates, state[2]) {
			result.Complete = false
			continue
		}
		if state[2] != "installed" {
			// Interrupted package states are ambiguous, not a known absence.
			if state[2] != "not-installed" && state[2] != "config-files" {
				result.Complete = false
			}
			continue
		}
		if architecture != "" {
			if !dpkgArchitecture.MatchString(arch) {
				result.Complete = false
				continue
			}
			if arch != architecture && arch != "all" {
				continue
			}
		}
		if !dpkgVersion.MatchString(version) {
			version = ""
		}
		if existing, found := result.Installed[name]; found && existing != version {
			version = ""
		}
		result.Installed[name] = version
	}
	return result
}

func dpkgFields(record string) (map[string]string, bool) {
	fields := make(map[string]string, 4)
	for line := range strings.SplitSeq(record, "\n") {
		key, value, ok := strings.Cut(line, ": ")
		if !ok {
			continue
		}
		switch key {
		case "Package", "Architecture", "Version", "Status":
			if _, duplicate := fields[key]; duplicate {
				return nil, false
			}
			fields[key] = value
		}
	}
	return fields, true
}
