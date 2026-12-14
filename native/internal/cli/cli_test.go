package cli

import (
	"bytes"
	"encoding/json"
	"errors"
	"io"
	"io/fs"
	"os"
	"strings"
	"testing"

	"github.com/MattBunch/devkit-mcp/native/internal/catalogue"
	"github.com/MattBunch/devkit-mcp/native/internal/inventory"
	"github.com/MattBunch/devkit-mcp/native/internal/manifest"
	"github.com/MattBunch/devkit-mcp/native/internal/platform"
	"github.com/MattBunch/devkit-mcp/native/internal/probe"
)

func TestDispatch(t *testing.T) {
	for _, tt := range []struct {
		args   []string
		code   int
		output string
	}{
		{nil, 0, "Usage:"},
		{[]string{"--help"}, 0, "Usage:"},
		{[]string{"doctor", "--help"}, 0, "Inspect"},
		{[]string{"version"}, 0, "DevKit Native dev (unknown) linux/"},
		{[]string{"version", "--json"}, 2, ""},
		{[]string{"doctor", "--json", "--json"}, 2, ""},
		{[]string{"doctor", "--json=1"}, 2, ""},
		{[]string{"doctor", "extra"}, 2, ""},
		{[]string{"doctor", "--made-up"}, 2, ""},
		{[]string{"untrusted-token"}, 2, ""},
	} {
		t.Run(strings.Join(tt.args, " "), func(t *testing.T) {
			var stdout, stderr bytes.Buffer
			app := App{LoadCatalogue: catalogue.Load}
			got := app.Run(tt.args, &stdout, &stderr)
			if got != tt.code || (tt.code == 0 && (!strings.Contains(stdout.String(), tt.output) || stderr.Len() > 0)) ||
				(tt.code != 0 && (stdout.Len() > 0 || !strings.Contains(stderr.String(), "Usage:"))) ||
				strings.Contains(stderr.String(), "untrusted-token") {
				t.Fatalf("exit=%d stdout=%q stderr=%q", got, stdout.String(), stderr.String())
			}
		})
	}
}

func TestDoctorJSON(t *testing.T) {
	app := App{
		Platform: platform.Probe{
			Read:   func(string, int64) ([]byte, error) { return nil, fs.ErrNotExist },
			Exists: func(string) bool { return false },
			Env:    func(string) string { return "" },
			Kernel: func() (string, string, error) { return "test", "x86_64", nil },
		},
		Inventory: inventory.Probe{
			UID: 65534, EUID: 65534,
			Read: func(path string, _ int64) ([]byte, error) {
				if path == "/etc/passwd" {
					t.Fatal("read username for JSON report")
				}
				return nil, fs.ErrNotExist
			},
		},
		Hostname: func() (string, error) {
			t.Fatal("looked up hostname for JSON report")
			return "", nil
		},
		LoadCatalogue: catalogue.Load,
	}
	var stdout, stderr bytes.Buffer
	if code := app.Run([]string{"doctor", "--json"}, &stdout, &stderr); code != 0 || stderr.Len() > 0 {
		t.Fatalf("exit=%d stderr=%q", code, stderr.String())
	}
	var report Doctor
	if err := json.Unmarshal(stdout.Bytes(), &report); err != nil {
		t.Fatal(err)
	}
	if report.SchemaVersion != 1 || report.Platform.Recognized || report.Platform.AutomationEligible ||
		report.Privileges.IsRoot || report.Environment.VM.Evidence == nil || len(report.Warnings) != 1 ||
		report.Warnings[0].Code != "os_release_missing" || len(report.Build.CatalogueDigest) != 64 {
		t.Fatalf("unexpected inventory: %#v", report)
	}
	raw := stdout.String()
	if strings.Contains(raw, `"hostname"`) || strings.Contains(raw, `"username"`) || strings.Count(raw, "\n") != 1 {
		t.Fatal("JSON contract violated")
	}
	stdout.Reset()
	if app.Run([]string{"doctor", "--json"}, &stdout, &stderr) != 0 || raw != stdout.String() {
		t.Fatal("JSON is not deterministic")
	}
}

type brokenWriter struct{}

func (brokenWriter) Write([]byte) (int, error) {
	return 0, errors.New("broken")
}

func TestFatalErrors(t *testing.T) {
	var stderr bytes.Buffer
	if Run([]string{"--help"}, brokenWriter{}, &stderr) != 1 || !strings.Contains(stderr.String(), "write output") {
		t.Fatalf("stderr=%q", stderr.String())
	}
	stderr.Reset()
	app := App{LoadCatalogue: func() (catalogue.Data, error) { return catalogue.Data{}, errors.New("bad catalogue") }}
	if app.Run([]string{"version"}, io.Discard, &stderr) != 1 || !strings.Contains(stderr.String(), "embedded catalogue") {
		t.Fatalf("stderr=%q", stderr.String())
	}
}

func TestValidateDoesNotInspectHost(t *testing.T) {
	var stdout, stderr bytes.Buffer
	app := App{
		Inventory: inventory.Probe{Read: func(path string, limit int64) ([]byte, error) {
			if path != "selection.json" || limit != manifest.MaxBytes {
				t.Fatalf("unexpected read %q with limit %d", path, limit)
			}
			return os.ReadFile("../../../packages/devkit/testdata/compat/website-ubuntu-24.04.json")
		}},
		LoadCatalogue: catalogue.Load,
	}
	if code := app.Run([]string{"validate", "--manifest", "selection.json", "--json"}, &stdout, &stderr); code != 0 || stderr.Len() > 0 {
		t.Fatalf("exit=%d stdout=%q stderr=%q", code, stdout.String(), stderr.String())
	}
	var result struct {
		Valid         bool
		SchemaVersion int
	}
	if err := json.Unmarshal(stdout.Bytes(), &result); err != nil || !result.Valid || result.SchemaVersion != 1 {
		t.Fatalf("invalid result %q: %v", stdout.String(), err)
	}
}

func TestManifestReadErrors(t *testing.T) {
	app := App{
		Inventory:     inventory.Probe{Read: func(string, int64) ([]byte, error) { return nil, probe.ErrLimit }},
		LoadCatalogue: catalogue.Load,
	}
	var stdout, stderr bytes.Buffer
	if code := app.Run([]string{"plan", "--manifest", "private-filename", "--json"}, &stdout, &stderr); code != 3 ||
		stdout.Len() != 0 || !strings.Contains(stderr.String(), "manifest_too_large") || strings.Contains(stderr.String(), "private-filename") {
		t.Fatalf("exit=%d stdout=%q stderr=%q", code, stdout.String(), stderr.String())
	}
}

func TestProvisionDispatch(t *testing.T) {
	read := func(path string, _ int64) ([]byte, error) {
		if path == "/etc/os-release" {
			return []byte("ID=ubuntu\nVERSION_ID=24.04\n"), nil
		}
		if path == "/var/lib/dpkg/status" {
			return []byte("Package: unrelated\nArchitecture: amd64\nVersion: 1\nStatus: install ok installed\n"), nil
		}
		return nil, fs.ErrNotExist
	}
	app := App{
		Platform:  platform.Probe{Read: read, Exists: func(string) bool { return false }, Env: func(string) string { return "" }, Kernel: func() (string, string, error) { return "test", "x86_64", nil }},
		Inventory: inventory.Probe{UID: 65534, EUID: 65534, Read: read}, LoadCatalogue: catalogue.Load, Input: strings.NewReader("yes\nyes\n"),
	}
	for _, tc := range []struct {
		args string
		code int
		want string
	}{
		{"apply --json", 2, "Usage:"}, {"diff --dry-run", 2, "Usage:"}, {"apply --dry-run --dry-run", 2, "Usage:"},
		{"diff --json", 0, "missing"}, {"verify --json", 4, "missing"}, {"apply", 4, "interactive terminal"},
		{"apply --profile custom --dry-run --json", 0, "unchanged"},
	} {
		var out, diag bytes.Buffer
		code := app.Run(strings.Fields(tc.args), &out, &diag)
		if code != tc.code || !strings.Contains(out.String()+diag.String(), tc.want) || out.Len() > 0 && !json.Valid(out.Bytes()) {
			t.Errorf("%s exit %d stdout %q stderr %q", tc.args, code, out.String(), diag.String())
		}
	}
}
