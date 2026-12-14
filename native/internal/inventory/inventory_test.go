package inventory

import (
	"io/fs"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/MattBunch/devkit-mcp/native/internal/catalogue"
)

func TestLookups(t *testing.T) {
	probe := Probe{
		Path: ":relative:/unknown:/usr/bin",
		Executable: func(path string) error {
			if !filepath.IsAbs(path) || strings.HasPrefix(path, "/relative") {
				t.Fatalf("searched untrusted PATH entry %s", path)
			}
			switch path {
			case "/unknown/git":
				return fs.ErrPermission
			case "/usr/bin/fdfind":
				return nil
			default:
				return fs.ErrNotExist
			}
		},
	}
	for _, tt := range []struct{ name, status string }{{"git", "unknown"}, {"fdfind", "present"}, {"rg", "absent"}} {
		if name, status := probe.lookup(tt.name); name != tt.name || status != tt.status {
			t.Errorf("%s: got %s %s", tt.name, name, status)
		}
	}
	probe.Path = ""
	if _, status := probe.lookup("git"); status != "unknown" {
		t.Fatalf("empty PATH status = %s", status)
	}
}

func TestSystemExecutable(t *testing.T) {
	dir := t.TempDir()
	target := filepath.Join(dir, "tool")
	if err := os.WriteFile(target, []byte("would fail if run"), 0600); err != nil {
		t.Fatal(err)
	}
	link := filepath.Join(dir, "tool-link")
	if err := os.Symlink(target, link); err != nil {
		t.Fatal(err)
	}
	if err := checkExecutable(link); err == nil {
		t.Fatal("accepted a non-executable file")
	}
	if err := os.Chmod(target, 0700); err != nil {
		t.Fatal(err)
	}
	if err := checkExecutable(link); err != nil {
		t.Fatal(err)
	}
	if err := checkExecutable(dir); err == nil {
		t.Fatal("accepted directory")
	}
}

func TestInventory(t *testing.T) {
	data, err := catalogue.Load()
	if err != nil {
		t.Fatal(err)
	}
	p := Probe{Path: "/usr/bin", UID: 1000, EUID: 1001,
		Executable: func(path string) error {
			if path == "/usr/bin/fdfind" || path == "/usr/bin/nodejs" || path == "/usr/bin/apt-get" {
				return nil
			}
			return fs.ErrNotExist
		},
		Read: func(path string, _ int64) ([]byte, error) {
			switch path {
			case "/proc/self/status":
				return []byte("CapEff:\t0000000000000000\n"), nil
			case "/etc/passwd":
				return []byte("local:x:1001:1001::/private:/bin/sh"), nil
			case "/var/lib/dpkg/status":
				return []byte("Package: fd-find\nVersion: 10.2.0-1\nStatus: hold ok installed\n"), nil
			default:
				return nil, fs.ErrNotExist
			}
		}}
	result := p.Inspect(data, "debian", true)
	if result.Username == nil || *result.Username != "local" || result.Privileges.IsRoot ||
		result.Privileges.UID != 1000 || result.Privileges.EUID != 1001 ||
		result.Privileges.EffectiveCapabilities == nil || *result.Privileges.EffectiveCapabilities != "0000000000000000" {
		t.Fatalf("privileges = %#v", result.Privileges)
	}
	tools := make(map[string]Tool)
	for _, tool := range result.Tools {
		tools[tool.ID] = tool
	}
	if fd := tools["fd"]; *fd.Executable != "fdfind" || fd.Availability != "present" ||
		fd.Version == nil || *fd.Version != "10.2.0-1" || *fd.VersionSource != "dpkg-status" {
		t.Fatalf("fd = %#v", fd)
	}
	if *tools["node"].Executable != "nodejs" || tools["npm"].CatalogueID != nil ||
		tools["mcp-inspector"].Availability != "not_applicable" {
		t.Fatalf("tool projection = %#v", tools)
	}
	p.EUID = 0
	result = p.Inspect(data, "fedora", false)
	if !result.Privileges.IsRoot || result.Username != nil {
		t.Fatal("expected root observation without username")
	}
}

func TestDPKGStatus(t *testing.T) {
	got := dpkgVersions("Package: curl\nStatus: deinstall ok config-files\nVersion: 1\n\n" +
		"Package: git\nStatus: install ok installed\nVersion: 1:2.4~rc1-1\n\n" +
		"Package: git\nStatus: install ok installed\nVersion: 2.4-1\n\n" +
		"Package: git\nStatus: install ok installed\nVersion: 2.4-1\n\n" +
		"Package: jq\nStatus: install ok installed\nVersion: 1.8-1\n")
	if len(got) != 1 || got["jq"] != "1.8-1" {
		t.Fatalf("got %#v", got)
	}
}

func FuzzDPKGStatus(f *testing.F) {
	f.Add("Package: git\nStatus: install ok installed\nVersion: 1:2.4~rc1-1")
	f.Add("Package: curl\nStatus: deinstall ok config-files")
	f.Fuzz(func(t *testing.T, input string) {
		for name, version := range dpkgVersions(input) {
			if !packageToken.MatchString(name) || !dpkgVersion.MatchString(version) {
				t.Fatalf("invalid metadata %q %q", name, version)
			}
		}
	})
}

func TestDPKGInventoryUsesTargetArchitecture(t *testing.T) {
	status := "Package: git\nStatus: install ok installed\nArchitecture: amd64\nVersion: 2.46-1\n\n" +
		"Package: curl\nStatus: install ok installed\nArchitecture: i386\nVersion: 8.1\n\n" +
		"Package: git-lfs\nStatus: install ok installed\nArchitecture: all\nVersion: 3.0\n"
	got := dpkgInventory(status, "amd64")
	if !got.Complete || len(got.Installed) != 2 || got.Installed["git"] != "2.46-1" || got.Installed["git-lfs"] != "3.0" {
		t.Fatalf("unexpected inventory: %#v", got)
	}
	status += "\nPackage: jq\nStatus: install ok unpacked\nArchitecture: amd64\nVersion: 1.8\n"
	if got := dpkgInventory(status, "amd64"); got.Complete {
		t.Fatalf("treated interrupted transaction as complete: %#v", got)
	}
}
