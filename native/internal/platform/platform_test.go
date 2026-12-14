package platform

import (
	"errors"
	"io/fs"
	"testing"

	"github.com/MattBunch/devkit-mcp/native/internal/catalogue"
)

func TestOSRelease(t *testing.T) {
	input := `# comment
ID=ubuntu
NAME="Sue's \"Linux\""
VERSION_ID='24.04'
ID_LIKE=debian\ fedora
BROKEN="unfinished
PRETTY_NAME="literal \$HOME"
`
	fields, malformed := parseOSRelease(input)
	if !malformed || fields["ID"] != "ubuntu" || fields["NAME"] != `Sue's "Linux"` ||
		fields["VERSION_ID"] != "24.04" || fields["ID_LIKE"] != "debian fedora" || fields["PRETTY_NAME"] != "literal $HOME" {
		t.Fatalf("fields=%#v malformed=%t", fields, malformed)
	}
	for _, input := range []string{`"trailing"junk`, `'two''strings'`, `two words`, "escape\\"} {
		if _, ok := releaseValue(input); ok {
			t.Errorf("accepted %q", input)
		}
	}
}

func TestOSReleaseFallback(t *testing.T) {
	fields, warning := readOSRelease(func(path string, _ int64) ([]byte, error) {
		if path == "/etc/os-release" {
			return nil, fs.ErrNotExist
		}
		return []byte("ID=alpine\n"), nil
	})
	if fields["ID"] != "alpine" || warning != "" {
		t.Fatalf("fallback = %#v, %q", fields, warning)
	}
	_, warning = readOSRelease(func(path string, _ int64) ([]byte, error) {
		if path != "/etc/os-release" {
			t.Fatalf("unexpected fallback after permission error: %s", path)
		}
		return nil, fs.ErrPermission
	})
	if warning != "os_release_unreadable" {
		t.Fatalf("warning = %q", warning)
	}
}

func TestDevKitPolicy(t *testing.T) {
	data, err := catalogue.Load()
	if err != nil {
		t.Fatal(err)
	}
	cases := []struct {
		id, version, name, arch, wsl, wantDistro, wantVersion, wantStatus string
	}{
		{"fedora", "44", "Fedora", "x86_64", "none", "fedora", "44", "eligible"},
		{"fedora", "43", "Fedora", "x86_64", "none", "fedora", "43", "unsupported"},
		{"fedora", "45", "Fedora", "arm64", "wsl2", "fedora", "45", "unsupported"},
		{"ubuntu", "24.04", "Ubuntu", "arm64", "wsl2", "ubuntu", "24.04", "eligible"},
		{"ubuntu", "26.04", "Ubuntu", "x86_64", "wsl1", "ubuntu", "26.04", "unsupported"},
		{"debian", "13", "Debian", "x86_64", "unknown", "debian", "13", "unsupported"},
		{"arch", "", "Arch Linux", "x86_64", "none", "arch", "rolling", "preview"},
		{"arch", "", "Arch Linux", "arm64", "none", "arch", "rolling", "unsupported"},
		{"alpine", "3.24.1", "Alpine", "x86_64", "none", "alpine", "3.24.1", "preview"},
		{"void", "", "Void", "x86_64", "none", "void", "rolling", "preview"},
		{"centos", "10", "CentOS Stream", "x86_64", "none", "centos-stream", "10", "preview"},
		{"centos", "7", "CentOS Linux", "x86_64", "none", "other", "unknown", "preview"},
		{"unknown-derivative", "24.04", "", "x86_64", "none", "other", "unknown", "preview"},
		{"ubuntu", "24.04", "Ubuntu", "unknown", "none", "ubuntu", "24.04", "unsupported"},
	}
	for _, tt := range cases {
		t.Run(tt.id+"/"+tt.version+"/"+tt.arch+"/"+tt.wsl, func(t *testing.T) {
			distro, version, _ := identify(data.Distributions, tt.id, tt.version, tt.name)
			status := Status(data, Target{Distro: distro, Version: version, Arch: tt.arch, WSL: tt.wsl})
			if distro != tt.wantDistro || version != tt.wantVersion || status != tt.wantStatus {
				t.Fatalf("got %s %s %s", distro, version, status)
			}
		})
	}
}

func TestSystemObservations(t *testing.T) {
	data, err := catalogue.Load()
	if err != nil {
		t.Fatal(err)
	}
	probe := Probe{
		Read: func(path string, _ int64) ([]byte, error) {
			switch path {
			case "/etc/os-release":
				return []byte("ID=derivative\nNAME=Example\nID_LIKE=debian\nBADLINE"), nil
			case "/sys/class/dmi/id/product_name":
				return []byte("KVM"), nil
			default:
				return nil, fs.ErrNotExist
			}
		},
		Exists: func(path string) bool { return path == "/run/.containerenv" },
		Env:    func(string) string { return "" },
		Kernel: func() (string, string, error) { return "5.15-microsoft-standard-WSL2", "aarch64", nil },
	}
	got, env, warnings := probe.Inspect(data)
	if got.Recognized || got.Family != "debian" || got.Distro != "other" || got.AutomationEligible ||
		got.Arch != "arm64" || env.WSL.Status != "wsl2" || env.Container.Status != "detected" ||
		env.VM.Status != "unknown" || len(warnings) != 1 || warnings[0] != "os_release_malformed" {
		t.Fatalf("got %#v %#v %#v", got, env, warnings)
	}
	probe.Exists = func(string) bool { return false }
	probe.Kernel = func() (string, string, error) { return "", "", errors.New("unavailable") }
	got, env, warnings = probe.Inspect(data)
	if got.Arch != "unknown" || env.WSL.Status != "unknown" || env.VM.Status != "detected" || len(warnings) != 2 {
		t.Fatalf("got %#v %#v %#v", got, env, warnings)
	}
	if got := observeWSL("4.4-Microsoft", false); got.Status != "unknown" {
		t.Fatalf("ambiguous Microsoft kernel = %#v", got)
	}
}

func FuzzOSRelease(f *testing.F) {
	f.Add("ID=ubuntu\nNAME=\"Ubuntu Linux\"")
	f.Add("NAME=\"bad\\\"\n")
	f.Fuzz(func(t *testing.T, input string) {
		fields, _ := parseOSRelease(input)
		for key := range fields {
			if !fieldName.MatchString(key) {
				t.Fatalf("invalid key %q", key)
			}
		}
	})
}
