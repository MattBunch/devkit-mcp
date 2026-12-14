// Package catalogue exposes the generated projection of DevKit's public catalogue.
package catalogue

import (
	"crypto/sha256"
	_ "embed"
	"encoding/hex"
	"encoding/json"
	"errors"
)

//go:embed data/catalogue.json
var bundle []byte

type Data struct {
	SchemaVersion   int      `json:"schemaVersion"`
	CatalogueDigest string   `json:"digest"`
	Architectures   []string `json:"architectures"`
	ProfileIDs      []string `json:"profileIds"`
	Payload
}

type Payload struct {
	ManifestVersion string             `json:"manifestVersion"`
	Tools           []Tool             `json:"catalogue"`
	Profiles        map[string]Profile `json:"profiles"`
	Distributions   []Distribution     `json:"distributions"`
	Modules         []Module           `json:"modules"`
}

type Distribution struct {
	ID          string   `json:"id"`
	Label       string   `json:"label"`
	Guide       string   `json:"guide"`
	OSReleaseID *string  `json:"osReleaseId,omitempty"`
	Releases    []string `json:"releases,omitempty"`
	VersionMode string   `json:"versionMode,omitempty"`
	Automatic   bool     `json:"automatic"`
}

type Tool struct {
	ID                   string            `json:"id"`
	Name                 string            `json:"name"`
	Description          string            `json:"description"`
	Category             string            `json:"category"`
	Executable           string            `json:"executable"`
	Binaries             map[string]string `json:"binaries,omitempty"`
	Packages             map[string]string `json:"packages"`
	Dependencies         []string          `json:"dependencies"`
	OptionalDependencies []string          `json:"optionalDependencies,omitempty"`
	Conflicts            []string          `json:"conflicts,omitempty"`
	Configuration        string            `json:"configuration,omitempty"`
	Source               string            `json:"source,omitempty"`
	Desktop              bool              `json:"desktop,omitempty"`
	NativeOnly           bool              `json:"nativeOnly,omitempty"`
	Major                int               `json:"major,omitempty"`
}

type Profile struct {
	Name        string   `json:"name"`
	Description string   `json:"description"`
	Packages    []string `json:"packages"`
}

type Module struct {
	ID            string   `json:"id"`
	Repository    string   `json:"repository"`
	Revision      string   `json:"revision"`
	Prerequisites []string `json:"prerequisites"`
	Footprint     string   `json:"footprint"`
	Limitation    string   `json:"limitation"`
	Status        string   `json:"status"`
	Review        string   `json:"review"`
}

func Load() (Data, error) {
	var source struct {
		SchemaVersion int             `json:"schemaVersion"`
		Architectures []string        `json:"architectures"`
		ProfileIDs    []string        `json:"profileIds"`
		Payload       json.RawMessage `json:"payload"`
	}
	if err := json.Unmarshal(bundle, &source); err != nil {
		return Data{}, err
	}
	if source.SchemaVersion != 1 || len(source.Payload) == 0 {
		return Data{}, errors.New("unsupported embedded catalogue schema")
	}
	var payload Payload
	if err := json.Unmarshal(source.Payload, &payload); err != nil {
		return Data{}, err
	}
	sum := sha256.Sum256(source.Payload)
	return Data{
		SchemaVersion: source.SchemaVersion, CatalogueDigest: hex.EncodeToString(sum[:]),
		Architectures: source.Architectures, ProfileIDs: source.ProfileIDs, Payload: payload,
	}, nil
}
