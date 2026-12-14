package manifest

import (
	"encoding/json"
	"os"
	"strings"
	"testing"

	"github.com/MattBunch/devkit-mcp/native/internal/catalogue"
)

func TestSharedManifestErrors(t *testing.T) {
	var cases []struct{ Name, Find, Replace, Code string }
	raw, err := os.ReadFile("../../../packages/devkit/testdata/compat/manifest-errors.json")
	if err != nil {
		t.Fatal(err)
	}
	if err := json.Unmarshal(raw, &cases); err != nil {
		t.Fatal(err)
	}
	document, err := os.ReadFile(websiteManifest)
	if err != nil {
		t.Fatal(err)
	}
	data, err := catalogue.Load()
	if err != nil {
		t.Fatal(err)
	}
	for _, example := range cases {
		t.Run(example.Name, func(t *testing.T) {
			changed := strings.Replace(string(document), example.Find, example.Replace, 1)
			if changed == string(document) {
				t.Fatalf("fixture token missing: %q", example.Find)
			}
			_, err := Parse([]byte(changed), data)
			if typed, ok := err.(*Error); !ok || typed.Code != example.Code {
				t.Fatalf("want %s, got %v", example.Code, err)
			}
		})
	}
}
