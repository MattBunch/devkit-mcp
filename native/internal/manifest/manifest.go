// Package manifest validates versioned, untrusted DevKit selection files.
package manifest

import (
	"bytes"
	"encoding/json"
	"errors"
	"io"
	"regexp"
	"slices"
	"unicode/utf8"

	"github.com/MattBunch/devkit-mcp/native/internal/catalogue"
	"github.com/MattBunch/devkit-mcp/native/internal/platform"
)

const MaxBytes = 64 << 10

type Selection struct {
	Profile  string
	Platform platform.Target
	Include  []string
	Exclude  []string
}

type Manifest struct {
	Selection
	SchemaVersion   int
	ManifestVersion string
	Digest          string
}

type Error struct {
	Code    string
	Message string
}

func (err *Error) Error() string {
	return err.Code + ": " + err.Message
}

var (
	manifestFields = []string{"schemaVersion", "manifestVersion", "digest", "profile", "platform", "include", "exclude"}
	platformFields = []string{"distro", "version", "arch", "wsl", "desktop", "systemd"}
	digestPattern  = regexp.MustCompile(`^[a-f0-9]{64}$`)
	versionPattern = regexp.MustCompile(`^([0-9]{1,4}(\.[0-9]{1,3}){0,2}|rolling|unknown)$`)
	errShape       = errors.New("invalid manifest object")
)

func Parse(document []byte, data catalogue.Data) (Manifest, error) {
	if len(document) > MaxBytes {
		return Manifest{}, &Error{"manifest_too_large", "Use a DevKit selection file of at most 64 KiB."}
	}
	if !utf8.Valid(document) {
		return Manifest{}, invalid()
	}
	fields, err := object(document, manifestFields)
	if err != nil {
		return Manifest{}, invalid()
	}
	var schemaVersion *float64
	if json.Unmarshal(fields["schemaVersion"], &schemaVersion) != nil || schemaVersion == nil {
		return Manifest{}, invalid()
	}
	if *schemaVersion != 1 {
		return Manifest{}, &Error{"manifest_schema_unsupported", "Use a schema version 1 DevKit selection."}
	}
	version, ok := stringField(fields["manifestVersion"])
	if !ok || version == "" {
		return Manifest{}, invalid()
	}
	if version != data.ManifestVersion {
		return Manifest{}, &Error{"manifest_version_mismatch", "Use a matching DevKit build or export a new selection from the configurator."}
	}
	digest, _ := stringField(fields["digest"])
	if !digestPattern.MatchString(digest) {
		return Manifest{}, invalid()
	}
	if digest != data.CatalogueDigest {
		return Manifest{}, &Error{"catalogue_digest_mismatch", "Use a build with the manifest's catalogue digest or export a new selection."}
	}
	profile, _ := stringField(fields["profile"])
	if _, known := data.Profiles[profile]; !known {
		return Manifest{}, &Error{"unknown_profile", "Choose a profile listed by devkit profiles."}
	}
	target, err := parseTarget(fields["platform"], data)
	if err != nil {
		return Manifest{}, err
	}
	known := make(map[string]bool, len(data.Tools))
	for _, item := range data.Tools {
		known[item.ID] = true
	}
	include, err := parseIDs(fields["include"], known)
	if err != nil {
		return Manifest{}, err
	}
	exclude, err := parseIDs(fields["exclude"], known)
	if err != nil {
		return Manifest{}, err
	}
	return Manifest{Selection{profile, target, include, exclude}, 1, version, digest}, nil
}

func (manifest Manifest) MatchTarget(data catalogue.Data, observed platform.Target) error {
	selected := manifest.Platform
	unspecified := selected.Version == "unknown" && platform.Status(data, selected) == "preview"
	if selected.Distro != observed.Distro || selected.Arch != observed.Arch ||
		selected.WSL != observed.WSL || (selected.Version != observed.Version && !unspecified) {
		return &Error{"platform_mismatch", "Export a selection for the target distro, release, architecture and WSL environment."}
	}
	return nil
}

func parseTarget(raw json.RawMessage, data catalogue.Data) (platform.Target, error) {
	fields, err := object(raw, platformFields)
	if err != nil {
		return platform.Target{}, invalid()
	}
	distro, _ := stringField(fields["distro"])
	version, _ := stringField(fields["version"])
	arch, _ := stringField(fields["arch"])
	wsl, _ := stringField(fields["wsl"])
	knownDistro := distro == "unknown" || slices.ContainsFunc(data.Distributions, func(target catalogue.Distribution) bool {
		return target.ID == distro
	})
	if !knownDistro || !versionPattern.MatchString(version) ||
		(arch != "unknown" && !slices.Contains(data.Architectures, arch)) ||
		!slices.Contains([]string{"none", "wsl1", "wsl2", "unknown"}, wsl) {
		return platform.Target{}, &Error{"invalid_platform", "Use a DevKit distro, release, architecture and WSL value."}
	}
	facts := make([]string, 0, 2)
	for _, key := range []string{"desktop", "systemd"} {
		value := ""
		if raw, present := fields[key]; present {
			value, _ = stringField(raw)
			if !slices.Contains([]string{"present", "absent", "unknown"}, value) {
				return platform.Target{}, invalid()
			}
		}
		facts = append(facts, value)
	}
	return platform.Target{Distro: distro, Version: version, Arch: arch, WSL: wsl, Desktop: facts[0], Systemd: facts[1]}, nil
}

func parseIDs(raw json.RawMessage, known map[string]bool) ([]string, error) {
	if raw == nil {
		return nil, nil
	}
	var ids []string
	if len(bytes.TrimSpace(raw)) == 0 || bytes.TrimSpace(raw)[0] != '[' || json.Unmarshal(raw, &ids) != nil {
		return nil, invalid()
	}
	seen := make(map[string]bool, len(ids))
	for _, id := range ids {
		if !known[id] {
			return nil, &Error{"unknown_package", "Include and exclude entries must use IDs listed by devkit catalogue."}
		}
		if seen[id] {
			return nil, &Error{"duplicate_package", "List each package ID once per include or exclude list."}
		}
		seen[id] = true
	}
	return ids, nil
}

func stringField(raw json.RawMessage) (string, bool) {
	var value *string
	if json.Unmarshal(raw, &value) != nil || value == nil {
		return "", false
	}
	return *value, true
}

func invalid() error {
	return &Error{"invalid_manifest", "Use a single DevKit selection object with unique, recognized fields and valid values."}
}

// Only the manifest and platform may be JSON objects. All other values are
// checked against scalar and string-array types before they reach the planner.
func object(raw []byte, allowed []string) (map[string]json.RawMessage, error) {
	decoder := json.NewDecoder(bytes.NewReader(raw))
	if token, err := decoder.Token(); err != nil || token != json.Delim('{') {
		return nil, errShape
	}
	fields := make(map[string]json.RawMessage)
	for decoder.More() {
		token, err := decoder.Token()
		key, ok := token.(string)
		if err != nil || !ok || !slices.Contains(allowed, key) || fields[key] != nil {
			return nil, errShape
		}
		var value json.RawMessage
		if err := decoder.Decode(&value); err != nil {
			return nil, errShape
		}
		fields[key] = value
	}
	if token, err := decoder.Token(); err != nil || token != json.Delim('}') {
		return nil, errShape
	}
	if _, err := decoder.Token(); err != io.EOF {
		return nil, errShape
	}
	return fields, nil
}
