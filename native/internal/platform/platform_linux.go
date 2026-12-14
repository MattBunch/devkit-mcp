// Package platform observes Linux facts and evaluates DevKit's platform policy.
package platform

import (
	"os"
	"regexp"
	"slices"
	"strings"
	"syscall"

	"github.com/MattBunch/devkit-mcp/native/internal/catalogue"
	"github.com/MattBunch/devkit-mcp/native/internal/probe"
)

const environmentLimit = 64 << 10

type System struct {
	OS                 string  `json:"os"`
	OSReleaseID        *string `json:"osReleaseId"`
	Name               *string `json:"name"`
	VersionID          *string `json:"versionId"`
	Distro             string  `json:"distro"`
	Version            string  `json:"version"`
	Family             string  `json:"family"`
	KernelRelease      *string `json:"kernelRelease"`
	Arch               string  `json:"arch"`
	Recognized         bool    `json:"recognized"`
	DevKitStatus       string  `json:"devkitStatus"`
	AutomationEligible bool    `json:"automationEligible"`
}

// Target is the portable platform shape shared by a selection and a plan.
type Target struct {
	Distro  string `json:"distro"`
	Version string `json:"version"`
	Arch    string `json:"arch"`
	WSL     string `json:"wsl"`
	Desktop string `json:"desktop,omitempty"`
	Systemd string `json:"systemd,omitempty"`
}

func (system System) Target(environment Environment) Target {
	return Target{
		Distro: system.Distro, Version: system.Version, Arch: system.Arch,
		WSL: environment.WSL.Status, Desktop: environment.Desktop, Systemd: environment.Systemd,
	}
}

type Observation struct {
	Status   string   `json:"status"`
	Evidence []string `json:"evidence"`
}

type Environment struct {
	WSL       Observation `json:"wsl"`
	Container Observation `json:"container"`
	VM        Observation `json:"vm"`
	Systemd   string      `json:"systemd"`
	Desktop   string      `json:"desktop"`
}

type Probe struct {
	Read   probe.ReadFile
	Exists func(string) bool
	Env    func(string) string
	Kernel func() (release, machine string, err error)
}

var (
	numericVersion = regexp.MustCompile(`^[0-9]{1,4}(\.[0-9]{1,3}){0,2}$`)
	osID           = regexp.MustCompile(`^[a-z0-9._-]+$`)
)

func Kernel() (string, string, error) {
	var info syscall.Utsname
	if err := syscall.Uname(&info); err != nil {
		return "", "", err
	}
	return utsField(info.Release), utsField(info.Machine), nil
}

func utsField[T ~int8 | ~uint8](field [65]T) string {
	bytes := make([]byte, 0, len(field))
	for _, char := range field {
		if char == 0 {
			break
		}
		bytes = append(bytes, byte(char))
	}
	return string(bytes)
}

func SystemProbe() Probe {
	return Probe{
		Read: probe.File,
		Exists: func(path string) bool {
			_, err := os.Stat(path)
			return err == nil
		},
		Env:    os.Getenv,
		Kernel: Kernel,
	}
}

func (p Probe) Inspect(data catalogue.Data) (System, Environment, []string) {
	fields, warning := readOSRelease(p.Read)
	warnings := make([]string, 0, 2)
	if warning != "" {
		warnings = append(warnings, warning)
	}
	release, machine, err := p.Kernel()
	if err != nil {
		warnings = append(warnings, "kernel_unavailable")
	}
	id := fields["ID"]
	if !osID.MatchString(id) {
		id = ""
		if warning == "" {
			warnings = append(warnings, "os_release_malformed")
		}
	}
	wsl := observeWSL(release, p.Env("WSL_INTEROP") != "")
	distro, version, recognized := identify(data.Distributions, id, fields["VERSION_ID"], fields["NAME"])
	arch := architecture(machine)
	status := Status(data, Target{Distro: distro, Version: version, Arch: arch, WSL: wsl.Status})
	return System{
		OS: "linux", OSReleaseID: probe.Display(id), Name: probe.Display(fields["NAME"]),
		VersionID: probe.Display(fields["VERSION_ID"]), Distro: distro, Version: version,
		Family: family(id, fields["ID_LIKE"]), KernelRelease: probe.Display(release), Arch: arch,
		Recognized: recognized, DevKitStatus: status, AutomationEligible: status == "eligible",
	}, p.environment(wsl), warnings
}

func architecture(machine string) string {
	switch machine {
	case "x86_64":
		return "x86_64"
	case "aarch64", "arm64":
		return "arm64"
	default:
		return "unknown"
	}
}

func identify(targets []catalogue.Distribution, id, version, name string) (string, string, bool) {
	for _, target := range targets {
		if target.VersionMode == "" {
			if id != target.ID {
				continue
			}
		} else if target.OSReleaseID == nil || *target.OSReleaseID != id ||
			(target.ID == "centos-stream" && name != "CentOS Stream") {
			continue
		}
		if target.ID == "arch" || target.VersionMode == "rolling" {
			version = "rolling"
		} else if target.VersionMode == "" && !numericVersion.MatchString(version) ||
			target.VersionMode != "" && !planningVersionAllowed(target.VersionMode, version) {
			version = "unknown"
		}
		return target.ID, version, true
	}
	return "other", "unknown", false
}

func planningVersionAllowed(mode, version string) bool {
	switch mode {
	case "rolling":
		return version == "rolling"
	case "unspecified":
		return version == "unknown"
	default:
		return version == "unknown" || numericVersion.MatchString(version) || (mode == "mixed" && version == "rolling")
	}
}

func Status(data catalogue.Data, platform Target) string {
	distro, version, arch, wsl := platform.Distro, platform.Version, platform.Arch, platform.WSL
	if !slices.Contains(data.Architectures, arch) || (wsl != "none" && wsl != "wsl2") ||
		(wsl == "wsl2" && distro != "ubuntu" && distro != "debian") ||
		(distro == "arch" && arch != "x86_64") {
		return "unsupported"
	}
	for _, target := range data.Distributions {
		if target.ID != distro {
			continue
		}
		if target.VersionMode != "" {
			if planningVersionAllowed(target.VersionMode, version) {
				return "preview"
			}
		} else if slices.Contains(target.Releases, version) {
			if target.Automatic {
				return "eligible"
			}
			return "preview"
		}
		break
	}
	return "unsupported"
}

func family(id, like string) string {
	for _, candidate := range append([]string{id}, strings.Fields(like)...) {
		switch candidate {
		case "debian", "ubuntu", "linuxmint", "pop":
			return "debian"
		case "fedora", "rhel", "centos", "rocky", "almalinux":
			return "fedora"
		case "arch", "manjaro", "endeavouros":
			return "arch"
		case "alpine", "void", "gentoo", "nixos", "slackware", "guix":
			return candidate
		case "opensuse", "suse", "opensuse-tumbleweed", "opensuse-leap":
			return "suse"
		}
	}
	return "unknown"
}

func observeWSL(kernel string, interop bool) Observation {
	kernel = strings.ToLower(kernel)
	switch {
	case strings.Contains(kernel, "microsoft-standard"):
		return observation("wsl2", "kernel_wsl2")
	case strings.Contains(kernel, "microsoft"):
		return observation("unknown", "kernel_microsoft")
	case interop:
		return observation("unknown", "wsl_interop")
	case kernel == "":
		return observation("unknown")
	default:
		return observation("none", "kernel_release")
	}
}

func observation(status string, codes ...string) Observation {
	return Observation{status, append([]string{}, codes...)}
}

func (p Probe) environment(wsl Observation) Environment {
	container := observation("unknown")
	cgroup, _ := p.Read("/proc/1/cgroup", environmentLimit)
	switch {
	case p.Exists("/run/.containerenv"):
		container = observation("detected", "containerenv_file")
	case p.Exists("/.dockerenv"):
		container = observation("detected", "dockerenv_file")
	case slices.Contains([]string{"podman", "docker", "lxc", "systemd-nspawn"}, p.Env("container")):
		container = observation("detected", "container_environment")
	case containsAny(string(cgroup), "libpod", "docker", "kubepods", "/lxc/"):
		container = observation("detected", "container_cgroup")
	}
	vm := observation("unknown")
	if container.Status != "detected" {
		for _, path := range []string{"/sys/class/dmi/id/product_name", "/sys/class/dmi/id/sys_vendor", "/sys/hypervisor/type"} {
			value, _ := p.Read(path, environmentLimit)
			if containsAny(strings.ToLower(string(value)), "kvm", "qemu", "virtualbox", "vmware", "virtual machine", "xen", "bhyve", "parallels") {
				vm = observation("detected", "virtualization_marker")
				break
			}
		}
	}
	return Environment{
		WSL: wsl, Container: container, VM: vm,
		Systemd: hint(p.Exists("/run/systemd/system")),
		Desktop: hint(p.Env("WAYLAND_DISPLAY") != "" || p.Env("DISPLAY") != ""),
	}
}

func hint(present bool) string {
	if present {
		return "present"
	}
	return "unknown"
}

func containsAny(value string, needles ...string) bool {
	for _, needle := range needles {
		if strings.Contains(value, needle) {
			return true
		}
	}
	return false
}
