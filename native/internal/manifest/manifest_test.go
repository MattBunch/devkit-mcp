package manifest

import (
	"bytes"
	"os"
	"strings"
	"testing"

	"github.com/MattBunch/devkit-mcp/native/internal/catalogue"
	"github.com/MattBunch/devkit-mcp/native/internal/platform"
)

const websiteManifest = "../../../packages/devkit/testdata/compat/website-ubuntu-24.04.json"

func TestWebsiteExport(t *testing.T) {
	data, err := catalogue.Load()
	if err != nil {
		t.Fatal(err)
	}
	raw, err := os.ReadFile(websiteManifest)
	if err != nil {
		t.Fatal(err)
	}
	exported, err := Parse(raw, data)
	if err != nil {
		t.Fatal(err)
	}
	if exported.Profile != "minimal" || exported.Platform.Distro != "ubuntu" ||
		exported.Digest != "9b3c419dadefde5597e35cf577c70b2bc11240f40034753b334c926134281cd3" {
		t.Fatalf("unexpected export: %#v", exported)
	}
	target := exported.Platform
	target.Desktop = "unknown"
	if err := exported.MatchTarget(data, target); err != nil {
		t.Fatal(err)
	}
	target.Arch = "arm64"
	if err := exported.MatchTarget(data, target); err == nil {
		t.Fatal("accepted a mismatched architecture")
	}
}

func TestManifestRejections(t *testing.T) {
	data, err := catalogue.Load()
	if err != nil {
		t.Fatal(err)
	}
	valid, err := os.ReadFile(websiteManifest)
	if err != nil {
		t.Fatal(err)
	}
	rewrite := func(old, replacement string) []byte {
		actual := strings.Replace(string(valid), old, replacement, 1)
		if actual == string(valid) {
			t.Fatalf("fixture does not contain %q", old)
		}
		return []byte(actual)
	}
	cases := []struct {
		label, code string
		input       []byte
	}{
		{"schema version", "manifest_schema_unsupported", rewrite(`"schemaVersion": 1`, `"schemaVersion": 2`)},
		{"manifest version", "manifest_version_mismatch", rewrite(`"0.2.0"`, `"0.1.0"`)},
		{"digest", "catalogue_digest_mismatch", rewrite(data.CatalogueDigest, strings.Repeat("0", 64))},
		{"duplicate key", "invalid_manifest", rewrite(`"profile":`, `"prof\u0069le":"minimal","profile":`)},
		{"duplicate platform key", "invalid_manifest", rewrite(`"distro":`, `"distro":"ubuntu","distro":`)},
		{"unknown field", "invalid_manifest", rewrite(`"profile":`, `"apply":true,"profile":`)},
		{"unknown profile", "unknown_profile", rewrite(`"minimal"`, `"tiny"`)},
		{"unknown package", "unknown_package", rewrite(`"git-lfs"`, `"--bad"`)},
		{"duplicate package", "duplicate_package", rewrite(`"git-lfs"`, `"git-lfs","git-lfs"`)},
		{"unknown arch", "invalid_platform", rewrite(`"x86_64"`, `"amd64"`)},
		{"null WSL", "invalid_platform", rewrite(`"none"`, "null")},
		{"null array entry", "unknown_package", rewrite(`"git-lfs"`, "null")},
		{"trailing value", "invalid_manifest", append(bytes.Clone(valid), []byte("{}")...)},
		{"oversize", "manifest_too_large", make([]byte, MaxBytes+1)},
	}
	for _, tc := range cases {
		t.Run(tc.label, func(t *testing.T) {
			_, err := Parse(tc.input, data)
			if typed, ok := err.(*Error); !ok || typed.Code != tc.code {
				t.Fatalf("want %s, got %v", tc.code, err)
			}
		})
	}
}

func TestPlanningOnlyVersionWildcard(t *testing.T) {
	data, err := catalogue.Load()
	if err != nil {
		t.Fatal(err)
	}
	exported := Manifest{Selection: Selection{Platform: platform.Target{Distro: "alpine", Version: "unknown", Arch: "x86_64", WSL: "none"}}}
	target := exported.Platform
	target.Version = "3.24"
	if err := exported.MatchTarget(data, target); err != nil {
		t.Fatal(err)
	}
	exported.Platform.Distro, target.Distro = "ubuntu", "ubuntu"
	if err := exported.MatchTarget(data, target); err == nil {
		t.Fatal("allowed a release wildcard on the native Ubuntu target")
	}
}

func FuzzParse(f *testing.F) {
	data, err := catalogue.Load()
	if err != nil {
		f.Fatal(err)
	}
	raw, err := os.ReadFile(websiteManifest)
	if err != nil {
		f.Fatal(err)
	}
	f.Add(raw)
	f.Add([]byte(`{"platform":{"distro":"ubuntu","distro":"alpine"}}`))
	f.Fuzz(func(t *testing.T, input []byte) {
		got, err := Parse(input, data)
		if err == nil && (got.Digest != data.CatalogueDigest || got.ManifestVersion != data.ManifestVersion) {
			t.Fatal("accepted a manifest for another catalogue")
		}
	})
}
