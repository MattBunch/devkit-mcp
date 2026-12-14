// Package resolver creates offline plans from trusted catalogue data.
package resolver

import (
	"regexp"
	"slices"
	"strconv"

	"github.com/MattBunch/devkit-mcp/native/internal/catalogue"
	"github.com/MattBunch/devkit-mcp/native/internal/inventory"
	"github.com/MattBunch/devkit-mcp/native/internal/manifest"
	"github.com/MattBunch/devkit-mcp/native/internal/platform"
)

const repositoryUnverified = "unverified"

type Plan struct {
	SchemaVersion   int                `json:"schemaVersion"`
	ManifestVersion string             `json:"manifestVersion"`
	Digest          string             `json:"digest"`
	Profile         string             `json:"profile"`
	Platform        platform.Target    `json:"platform"`
	Compatibility   string             `json:"compatibility"`
	Items           []Item             `json:"items"`
	Operations      []Operation        `json:"operations"`
	Checks          []Check            `json:"checks"`
	Configuration   []catalogue.Module `json:"configuration"`
	Warnings        []string           `json:"warnings"`
	Guide           string             `json:"guide,omitempty"`
}

type Item struct {
	ID                     string   `json:"id"`
	Name                   string   `json:"name"`
	Dependencies           []string `json:"dependencies"`
	PackageName            *string  `json:"packageName"`
	Executable             *string  `json:"executable"`
	State                  string   `json:"state"`
	Version                *string  `json:"version"`
	Reason                 *string  `json:"reason"`
	Strategy               string   `json:"strategy"`
	Source                 *string  `json:"source"`
	RepositoryAvailability *string  `json:"repositoryAvailability"`
}

type Operation struct {
	Kind                   string `json:"kind"`
	ID                     string `json:"id"`
	PackageName            string `json:"packageName"`
	Privilege              string `json:"privilege"`
	RepositoryAvailability string `json:"repositoryAvailability"`
}

type Check struct {
	ID       string `json:"id"`
	Kind     string `json:"kind"`
	Expected string `json:"expected"`
}

var versionMajor = regexp.MustCompile(`^v?([0-9]+)(\.|$)`)

// Observations records knowable states by catalogue ID. Complete describes
// the selected evidence source. Missing only names IDs that source can assess.
type Observations struct {
	Installed map[string]string
	Missing   map[string]bool
	Conflicts map[string]bool
	Complete  bool
}

func Resolve(data catalogue.Data, selection manifest.Selection, packages inventory.PackageInventory) Plan {
	return ResolveObserved(data, selection, PackageObservations(data, selection.Platform.Distro, packages))
}

func PackageObservations(data catalogue.Data, distro string, packages inventory.PackageInventory) Observations {
	observed := Observations{Installed: map[string]string{}, Missing: map[string]bool{}, Conflicts: map[string]bool{}, Complete: packages.Complete}
	for _, tool := range data.Tools {
		if name := tool.Packages[distro]; name != "" {
			if version, installed := packages.Installed[name]; installed {
				observed.Installed[tool.ID] = version
			} else if packages.Complete {
				observed.Missing[tool.ID] = true
			}
		}
	}
	return observed
}

// ResolveObserved is the shared resolver contract before machine-specific evidence collection.
func ResolveObserved(data catalogue.Data, selection manifest.Selection, observed Observations) Plan {
	target := selection.Platform
	compatibility := platform.Status(data, target)
	if selection.Profile == "wsl" && target.WSL != "wsl2" {
		compatibility = "unsupported"
	}
	plan := Plan{
		SchemaVersion: 1, ManifestVersion: data.ManifestVersion, Digest: data.CatalogueDigest,
		Profile: selection.Profile, Platform: target, Compatibility: compatibility,
		Items: []Item{}, Operations: []Operation{}, Checks: []Check{},
		Configuration: []catalogue.Module{}, Warnings: []string{},
	}
	if compatibility == "preview" {
		plan.Warnings = append(plan.Warnings, "planning-only-platform")
		for _, distro := range data.Distributions {
			if distro.ID == target.Distro {
				plan.Guide = distro.Guide
				break
			}
		}
	}
	if compatibility == "unsupported" {
		plan.Warnings = append(plan.Warnings, "unsupported-platform")
	}
	if !observed.Complete {
		plan.Warnings = append(plan.Warnings, "package-inventory-incomplete")
	}

	definitions := make(map[string]catalogue.Tool, len(data.Tools))
	for _, definition := range data.Tools {
		definitions[definition.ID] = definition
	}
	excluded := make(map[string]bool, len(selection.Exclude))
	for _, id := range selection.Exclude {
		excluded[id] = true
	}
	selected := slices.Concat(data.Profiles[selection.Profile].Packages, selection.Include)
	order, chosen := orderPackages(definitions, selected, excluded)
	blocked := make(map[string]bool)
	configuration := make(map[string]bool)
	for _, id := range order {
		definition := definitions[id]
		name := definition.Packages[target.Distro]
		executable := definition.Executable
		if alias, ok := definition.Binaries[target.Distro]; ok {
			executable = alias
		}
		state, version := packageState(observed, id, definition.Major)
		reason := blockReason(definition, compatibility, target, excluded, chosen, blocked, observed)
		item := Item{
			ID: id, Name: definition.Name, Dependencies: definition.Dependencies,
			PackageName: optional(name), Executable: optional(executable), State: state,
			Version: optional(version), Reason: optional(reason), Strategy: "manual", Source: optional(definition.Source),
		}
		if name != "" {
			item.RepositoryAvailability = optional(repositoryUnverified)
		}
		if reason != "" {
			blocked[id] = true
			item.Strategy = "blocked"
			plan.Items = append(plan.Items, item)
			continue
		}
		if name != "" && compatibility == "eligible" {
			item.Strategy = "native"
			item.Source = optional("Signed distribution repository")
			if state == "missing" {
				plan.Operations = append(plan.Operations, Operation{"native-install", id, name, "administrator", repositoryUnverified})
			}
		}
		plan.Items = append(plan.Items, item)
		switch {
		case executable != "":
			plan.Checks = append(plan.Checks, Check{id, "executable", executable})
		case name != "":
			plan.Checks = append(plan.Checks, Check{id, "native-package", name})
		default:
			plan.Checks = append(plan.Checks, Check{id, "manual", definition.Name})
		}
		if definition.Configuration != "" {
			configuration[definition.Configuration] = true
		}
	}
	for _, module := range data.Modules {
		if configuration[module.ID] {
			plan.Configuration = append(plan.Configuration, module)
		}
	}
	return plan
}

func orderPackages(definitions map[string]catalogue.Tool, selected []string, excluded map[string]bool) ([]string, map[string]bool) {
	slices.Sort(selected)
	chosen := make(map[string]bool, len(selected))
	order := make([]string, 0, len(selected))
	var visit func(string)
	visit = func(id string) {
		definition, known := definitions[id]
		if !known || chosen[id] || excluded[id] {
			return
		}
		chosen[id] = true
		for _, dependency := range definition.Dependencies {
			visit(dependency)
		}
		order = append(order, id)
	}
	for _, id := range selected {
		visit(id)
	}
	return order, chosen
}

func blockReason(def catalogue.Tool, compatibility string, target platform.Target, excluded, chosen, blocked map[string]bool, observed Observations) string {
	if compatibility == "unsupported" {
		return "unsupported-platform"
	}
	if slices.ContainsFunc(def.Dependencies, func(id string) bool { return excluded[id] }) {
		return "excluded-dependency"
	}
	for _, conflict := range def.Conflicts {
		_, installed := observed.Installed[conflict]
		if chosen[conflict] || installed || observed.Conflicts[conflict] {
			return "conflicting-tool"
		}
	}
	if def.NativeOnly && target.WSL != "none" {
		return "native-linux-only"
	}
	if def.Desktop && target.Desktop != "present" {
		return "desktop-required"
	}
	if slices.ContainsFunc(def.Dependencies, func(id string) bool { return blocked[id] }) {
		return "blocked-dependency"
	}
	return ""
}

func packageState(observed Observations, id string, expectedMajor int) (state, version string) {
	version, installed := observed.Installed[id]
	if !installed {
		if observed.Missing[id] {
			return "missing", ""
		}
		return "unknown", ""
	}
	if expectedMajor == 0 {
		return "satisfied", version
	}
	matches := versionMajor.FindStringSubmatch(version)
	if len(matches) == 0 {
		return "unknown", version
	}
	if major, err := strconv.Atoi(matches[1]); err == nil && major == expectedMajor {
		return "satisfied", version
	}
	return "mismatch", version
}

func optional(value string) *string {
	if value == "" {
		return nil
	}
	return &value
}
