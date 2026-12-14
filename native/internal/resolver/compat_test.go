package resolver

import (
	"encoding/json"
	"os"
	"slices"
	"testing"

	"github.com/MattBunch/devkit-mcp/native/internal/catalogue"
	"github.com/MattBunch/devkit-mcp/native/internal/manifest"
)

func TestSharedInventoryAndProfileContract(t *testing.T) {
	var cases []struct {
		Name string
		manifest.Selection
		Inventory                        []struct{ ID, Version string }
		Order, Operations, Configuration []string
		Compatibility                    string
		States, Reasons                  map[string]string
		Checks                           map[string][]string
	}
	raw, err := os.ReadFile("../../../packages/devkit/testdata/compat/phase3-plans.json")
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
	for _, example := range cases {
		t.Run(example.Name, func(t *testing.T) {
			facts := Observations{Installed: map[string]string{}, Missing: map[string]bool{}, Complete: example.Inventory != nil}
			for _, item := range example.Inventory {
				facts.Installed[item.ID] = item.Version
			}
			if facts.Complete {
				for _, tool := range data.Tools {
					_, installed := facts.Installed[tool.ID]
					facts.Missing[tool.ID] = !installed
				}
			}
			plan := ResolveObserved(data, example.Selection, facts)
			again := example.Selection
			again.Include = slices.Clone(again.Include)
			slices.Reverse(again.Include)
			first, _ := json.Marshal(plan)
			second, _ := json.Marshal(ResolveObserved(data, again, facts))
			if string(first) != string(second) {
				t.Fatal("input order affected the output")
			}
			var ids, actions, configuration []string
			items := map[string]Item{}
			checks := map[string]Check{}
			for _, item := range plan.Items {
				ids = append(ids, item.ID)
				items[item.ID] = item
			}
			for _, item := range plan.Operations {
				actions = append(actions, item.ID)
			}
			for _, module := range plan.Configuration {
				configuration = append(configuration, module.ID)
			}
			for _, check := range plan.Checks {
				checks[check.ID] = check
			}
			if plan.Compatibility != example.Compatibility || !slices.Equal(ids, example.Order) ||
				!slices.Equal(actions, example.Operations) || !slices.Equal(configuration, example.Configuration) {
				t.Fatalf("unexpected policy %s, items %v, actions %v or configuration %v", plan.Compatibility, ids, actions, configuration)
			}
			for id, state := range example.States {
				if items[id].State != state {
					t.Errorf("%s state = %q, want %q", id, items[id].State, state)
				}
			}
			for id, reason := range example.Reasons {
				if got := items[id].Reason; got == nil || *got != reason {
					t.Errorf("%s reason = %v, want %q", id, got, reason)
				}
			}
			for id, fields := range example.Checks {
				if check := checks[id]; !slices.Equal(fields, []string{check.Kind, check.Expected}) {
					t.Errorf("%s check = %#v, want %v", id, check, fields)
				}
			}
		})
	}
}
