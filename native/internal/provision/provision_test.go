package provision

import (
	"bytes"
	"encoding/json"
	"errors"
	"io"
	"os"
	"path/filepath"
	"reflect"
	"strings"
	"testing"

	"github.com/MattBunch/devkit-mcp/native/internal/platform"
	"github.com/MattBunch/devkit-mcp/native/internal/resolver"
)

func previews(t *testing.T) []struct {
	Name, Manager, Output string
	Status                int
	Requested             []string
	Changes               []Change
} {
	t.Helper()
	data, err := os.ReadFile("../../../packages/devkit/testdata/compat/transaction-previews.json")
	if err != nil {
		t.Fatal(err)
	}
	var cases []struct {
		Name, Manager, Output string
		Status                int
		Requested             []string
		Changes               []Change
	}
	if err = json.Unmarshal(data, &cases); err != nil {
		t.Fatal(err)
	}
	return cases
}

func TestSharedTransactionPreviews(t *testing.T) {
	for _, example := range previews(t) {
		t.Run(example.Name, func(t *testing.T) {
			changes, err := parsePreview("/usr/bin/"+example.Manager, example.Status, example.Output, example.Requested)
			if example.Changes == nil {
				if err == nil {
					t.Fatalf("accepted invalid transaction: %v", changes)
				}
			} else if err != nil || !reflect.DeepEqual(changes, example.Changes) {
				t.Fatalf("got %#v, %v", changes, err)
			}
		})
	}
}

func applyPlan() resolver.Plan {
	executable := "jq"
	return resolver.Plan{
		Compatibility: "eligible",
		Platform:      platform.Target{Distro: "ubuntu", Version: "24.04", Arch: "x86_64", WSL: "none"},
		Operations:    []resolver.Operation{{Kind: "native-install", ID: "jq", PackageName: "jq"}},
		Items:         []resolver.Item{{ID: "jq", Executable: &executable, State: "missing", Strategy: "native"}},
	}
}

func TestApplyControlsAndRecovery(t *testing.T) {
	example := previews(t)[0]
	for _, tc := range []struct {
		name, answers, outcome        string
		root, dryRun, change, failure bool
		wantError                     bool
	}{
		{name: "dry run", dryRun: true, outcome: "preview"},
		{name: "root denied", root: true, wantError: true},
		{name: "decline first prompt", answers: "no\n", outcome: "declined"},
		{name: "decline elevation", answers: "yes\nno\n", outcome: "declined"},
		{name: "preview changed after review", answers: "yes\nyes\n", change: true, wantError: true},
		{name: "approved", answers: "yes\nyes\n", outcome: "completed"},
		{name: "journal reports partial failure", answers: "yes\nyes\n", outcome: "interrupted", failure: true, wantError: true},
	} {
		t.Run(tc.name, func(t *testing.T) {
			plan := applyPlan()
			var entries []string
			var log bytes.Buffer
			installed, captures := false, 0
			runtime := Runtime{
				UID: 1000, EUID: 1000, Terminal: true,
				SudoAvailable: func() bool { return true },
				Executable:    func(string) bool { return true },
				Capture: func(path string, args []string) (string, int, error) {
					captures++
					if path != apt || args[0] != "-s" {
						t.Fatalf("unsafe preview invocation %s %v", path, args)
					}
					output := example.Output
					if tc.change && captures > 1 {
						output = strings.ReplaceAll(output, "1.7.1-1", "1.7.1-2")
					}
					return output, 0, nil
				},
				Journal: func(run func(func(Entry) error) error) error {
					return run(func(entry Entry) error {
						entries = append(entries, entry.State)
						return nil
					})
				},
				Install: func(tx Transaction, _ io.Reader, _, _ io.Writer) error {
					if !reflect.DeepEqual(entries, []string{"started"}) || tx.manager != apt {
						t.Fatalf("launch without journal: %v", entries)
					}
					if tc.failure {
						return errors.New("manager interrupted")
					}
					installed = true
					return nil
				},
			}
			if tc.root {
				runtime.UID, runtime.EUID = 0, 0
			}
			refresh := func() (resolver.Plan, error) {
				if installed {
					after := applyPlan()
					after.Items[0].State, after.Operations = "satisfied", nil
					return after, nil
				}
				return plan, nil
			}
			report, err := runtime.Apply(plan, refresh, tc.dryRun, strings.NewReader(tc.answers), &log, &log)
			if (err != nil) != tc.wantError || report.Status != tc.outcome {
				t.Fatalf("got status=%q error=%v", report.Status, err)
			}
			switch tc.outcome {
			case "completed", "interrupted":
				if !reflect.DeepEqual(entries, []string{"started", tc.outcome}) {
					t.Fatalf("entries = %v", entries)
				}
			default:
				if len(entries) > 0 || installed {
					t.Fatalf("transaction escaped preview or approval guard: %v", entries)
				}
			}
		})
	}
}

func TestPrivateJournal(t *testing.T) {
	home := t.TempDir()
	uid := os.Getuid()
	dir := filepath.Join(home, ".devkit")
	run := func(append func(Entry) error) error {
		if err := withJournal(home, uid, func(func(Entry) error) error {
			t.Fatal("second transaction acquired the lock")
			return nil
		}); err == nil {
			t.Fatal("second transaction was not refused")
		}
		return append(Entry{State: "started"})
	}
	if err := withJournal(home, uid, run); err != nil {
		t.Fatal(err)
	}
	path := filepath.Join(dir, "install-report.jsonl")
	info, err := os.Stat(path)
	if err != nil || info.Mode().Perm() != 0600 {
		t.Fatalf("report mode: %v", err)
	}
	if err := os.Rename(path, path+".saved"); err != nil {
		t.Fatal(err)
	}
	if err := os.Symlink(path+".saved", path); err != nil {
		t.Fatal(err)
	}
	if err := withJournal(home, uid, func(func(Entry) error) error {
		t.Fatal("opened a symlink as a report")
		return nil
	}); err == nil {
		t.Fatal("expected a protected report error")
	}
}

func TestRPMInventoryMatchesArchitecture(t *testing.T) {
	snapshot := parseRPM("foo\t1.0-1.fc44\tx86_64\nfoo\t2.0-1.fc44\ti686\nbar\t1-1.fc44\tnoarch\n", "x86_64")
	if !snapshot.Complete || !reflect.DeepEqual(snapshot.Installed, map[string]string{"foo": "1.0-1.fc44", "bar": "1-1.fc44"}) {
		t.Fatalf("unexpected RPM inventory: %#v", snapshot)
	}
}

func TestToolWrapperAndCommandPolicies(t *testing.T) {
	dir := t.TempDir()
	wrapper := filepath.Join(dir, "share", "postgresql-common", "pg_wrapper")
	if err := os.MkdirAll(filepath.Dir(wrapper), 0755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(wrapper, []byte("fixture"), 0755); err != nil {
		t.Fatal(err)
	}
	link := filepath.Join(dir, "psql")
	if err := os.Symlink(wrapper, link); err != nil {
		t.Fatal(err)
	}
	if trustedExecutable(link) == nil {
		t.Fatal("command escaped the system binary directories")
	}
	if (trustedFile(link) == nil) != (os.Geteuid() == 0) {
		t.Fatal("wrapper ownership check failed")
	}
	for _, mode := range []os.FileMode{0644, 0775, 0757} {
		if err := os.Chmod(wrapper, mode); err != nil {
			t.Fatal(err)
		}
		if trustedFile(link) == nil {
			t.Errorf("accepted unsafe wrapper mode %o", mode)
		}
	}
	if SystemToolAvailable("../bin/sh") {
		t.Fatal("accepted a path as a tool name")
	}
}
