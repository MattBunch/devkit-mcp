// Package buildinfo reports reproducible build identity.
package buildinfo

import (
	"runtime"

	"github.com/MattBunch/devkit-mcp/native/internal/catalogue"
)

// The build script sets these from explicit qualification inputs.
var (
	version  = "dev"
	revision = "unknown"
)

type Info struct {
	Version         string `json:"version"`
	Revision        string `json:"revision"`
	GOOS            string `json:"goos"`
	GOARCH          string `json:"goarch"`
	GoVersion       string `json:"goVersion"`
	ManifestVersion string `json:"manifestVersion"`
	CatalogueDigest string `json:"catalogueDigest"`
}

func Current(data catalogue.Data) Info {
	return Info{version, revision, runtime.GOOS, runtime.GOARCH, runtime.Version(), data.ManifestVersion, data.CatalogueDigest}
}
