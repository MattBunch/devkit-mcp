package resolver

import (
	"encoding/json"
	"os"
	"reflect"
	"testing"

	"github.com/MattBunch/devkit-mcp/native/internal/catalogue"
	"github.com/MattBunch/devkit-mcp/native/internal/inventory"
	"github.com/MattBunch/devkit-mcp/native/internal/manifest"
	"github.com/MattBunch/devkit-mcp/native/internal/platform"
)

func TestSharedExpectedPlans(t *testing.T) {
	type item struct {
		ID          string
		PackageName *string
		Strategy    string
		Reason      *string
	}
	var cases []struct {
		Name string
		manifest.Selection
		Compatibility string
		Items         []item
	}
	raw, err := os.ReadFile("../../../packages/devkit/testdata/compat/phase2-plans.json")
	if err != nil {
		t.Fatal(err)
	}
	if err := json.Unmarshal(raw, &cases); err != nil {
		t.Fatal(err)
	}
	data, err := catalogue.Load()
	if err != nil {
		t.Fatal(err)
	}
	for _, sample := range cases {
		t.Run(sample.Name, func(t *testing.T) {
			plan := Resolve(data, sample.Selection, inventory.PackageInventory{})
			if plan.Compatibility != sample.Compatibility || len(plan.Operations) != 0 {
				t.Fatalf("unexpected policy or operations: %#v", plan)
			}
			got := make([]item, 0, len(plan.Items))
			for _, row := range plan.Items {
				got = append(got, item{row.ID, row.PackageName, row.Strategy, row.Reason})
			}
			if !reflect.DeepEqual(sample.Items, got) {
				jsonPlan, _ := json.Marshal(got)
				t.Fatalf("unexpected ordered plan %s", jsonPlan)
			}
		})
	}
}

func TestLocalPackageEvidence(t *testing.T) {
	data, err := catalogue.Load()
	if err != nil {
		t.Fatal(err)
	}
	selection := manifest.Selection{
		Profile:  "minimal",
		Platform: platform.Target{Distro: "ubuntu", Version: "24.04", Arch: "x86_64", WSL: "none"},
		Include:  []string{"docker"},
	}
	packages := inventory.PackageInventory{Installed: map[string]string{"git": "1:2.46.0-1", "podman": "5.8.0"}, Complete: true}
	plan := Resolve(data, selection, packages)
	for _, row := range plan.Items {
		switch row.ID {
		case "git":
			if row.State != "satisfied" || row.Version == nil || *row.Version != "1:2.46.0-1" {
				t.Fatalf("git observation: %#v", row)
			}
		case "docker":
			if row.State != "unknown" || row.Reason == nil || *row.Reason != "conflicting-tool" {
				t.Fatalf("Docker vs installed Podman: %#v", row)
			}
		default:
			if row.State != "missing" || row.RepositoryAvailability == nil || *row.RepositoryAvailability != "unverified" {
				t.Fatalf("missing mapping: %#v", row)
			}
		}
	}
	if len(plan.Operations) != 5 {
		t.Fatalf("unexpected operations %#v", plan.Operations)
	}
	packages.Complete = false
	plan = Resolve(data, selection, packages)
	if len(plan.Operations) != 0 {
		t.Fatalf("guessed package absence from incomplete evidence: %#v", plan.Operations)
	}
}
