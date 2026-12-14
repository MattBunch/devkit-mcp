package cli

import (
	"bytes"
	"fmt"
	"io"
	"slices"
	"strings"
	"testing"

	"github.com/MattBunch/devkit-mcp/native/internal/catalogue"
	"github.com/MattBunch/devkit-mcp/native/internal/manifest"
	"github.com/MattBunch/devkit-mcp/native/internal/platform"
)

func testDashboard(t *testing.T) dashboard {
	t.Helper()
	data, err := catalogue.Load()
	if err != nil {
		t.Fatal(err)
	}
	target := platform.Target{Distro: "ubuntu", Version: "24.04", Arch: "x86_64", WSL: "none"}
	return dashboard{data: data, selection: manifest.Selection{Profile: "custom", Platform: target}, view: "overview"}
}

func TestInteractiveSelection(t *testing.T) {
	ui := testDashboard(t)
	var output bytes.Buffer
	commands := "apply\ns\nn\nb\n/not-a-tool\n/GIT-LFS\n?1\n1\n/git\n1\nr\nverify\n\ns\n1\nr\npreview\n\napply\n"
	var actions []string
	code := ui.session(strings.NewReader(commands), &output, io.Discard, false, func(action string, s manifest.Selection) int {
		actions = append(actions, action)
		if !slices.Equal(s.Include, []string{"git-lfs", "git"}) && action != "verify" {
			t.Fatalf("selection %#v", s)
		}
		if action == "verify" && !slices.Equal(s.Exclude, []string{"git"}) {
			t.Fatalf("expected excluded dependency: %#v", s)
		}
		if action == "apply" {
			return exitProvision
		}
		return 0
	})
	if code != exitProvision || !slices.Equal(actions, []string{"verify", "preview", "apply"}) {
		t.Fatalf("actions %v code %d", actions, code)
	}
	for _, want := range []string{"Open the plan first", "Page 2/", "No results", "Requires  git", "excluded-dependency", "preview finished"} {
		if !strings.Contains(output.String(), want) {
			t.Errorf("missing %q", want)
		}
	}
}

func TestSessionLimits(t *testing.T) {
	for _, tc := range []struct {
		dry            bool
		distro, expect string
	}{
		{true, "ubuntu", "Installation disabled"}, {false, "alpine", "Installation is unavailable"},
	} {
		ui := testDashboard(t)
		ui.previewOnly = tc.dry
		ui.selection.Platform.Distro = tc.distro
		ui.selection.Include = []string{"git-lfs"}
		full := slices.Index(ui.data.ProfileIDs, "full") + 1
		var out bytes.Buffer
		code := ui.session(strings.NewReader(fmt.Sprintf("p\n%d\nr\nn\napply\nq\n", full)), &out, io.Discard, true, func(string, manifest.Selection) int { t.Fatal("unexpected action"); return 1 })
		if code != 0 || ui.selection.Profile != "full" || len(ui.selection.Include) != 0 || !strings.Contains(out.String(), tc.expect) || !strings.Contains(out.String(), "Page 2/") {
			t.Fatalf("invalid session: %s", out.String())
		}
	}
}
func TestTUIContract(t *testing.T) {
	for _, args := range [][]string{{"tui"}, {"tui", "--json"}, {"tui", "--dry-run", "--dry-run"}, {"tui", "--profile", "minimal", "--manifest", "x"}} {
		var out, diag bytes.Buffer
		if code := Run(args, &out, &diag); code != exitUsage || out.Len() != 0 {
			t.Fatalf("%v: %d %q", args, code, out.String())
		}
	}
	ui := testDashboard(t)
	for _, input := range []string{"", "apply", "s\n/\x1b[31m\nq\n"} {
		var out bytes.Buffer
		if ui.session(strings.NewReader(input), &out, io.Discard, false, nil) != exitOK || strings.Contains(out.String(), "\x1b") {
			t.Fatal("unsafe terminal output or exit")
		}
	}
}
