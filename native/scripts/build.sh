#!/usr/bin/env bash
set -euo pipefail

native_dir=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd -P)
cd "$native_dir"
export CGO_ENABLED=0 GOOS=linux GOAMD64=v1 GOARM64=v8.0 GOTOOLCHAIN=local GOWORK=off
export GOFLAGS='' GOEXPERIMENT='' GOENV=off LC_ALL=C

version=${DEVKIT_VERSION:-dev}
revision=${DEVKIT_REVISION:-}
if [[ -z "$revision" ]]; then
  revision=$(git rev-parse HEAD)
  if [[ -n "$(git status --porcelain)" ]]; then
    revision+=-dirty
  fi
fi
if [[ ! "$version" =~ ^[A-Za-z0-9.+-]+$ || ! "$revision" =~ ^([0-9a-f]{40}(-dirty)?|unknown)$ ]]; then
  echo 'Invalid DEVKIT_VERSION or DEVKIT_REVISION' >&2
  exit 2
fi
identity=github.com/MattBunch/devkit-mcp/native/internal/buildinfo
ldflags="-X $identity.version=$version -X $identity.revision=$revision"
out=${DEVKIT_OUTPUT:-dist}
mkdir -p "$out"
out=$(cd -- "$out" && pwd -P)
scratch=$(mktemp -d)
trap 'rm -rf -- "$scratch"' EXIT
mkdir "$scratch/native"
cp -R go.mod cmd internal "$scratch/native/"

{
  go version
  printf 'version=%s\nrevision=%s\n' "$version" "$revision"
  printf 'build=CGO_ENABLED=0 GOOS=linux GOARCH=<arch> go build -mod=readonly -trimpath -buildvcs=false -ldflags %q -o <output> ./cmd/devkit\n' "$ldflags"
  for arch in amd64 arm64; do
    name=devkit-linux-$arch
    GOARCH=$arch go build -mod=readonly -trimpath -buildvcs=false -ldflags "$ldflags" -o "$out/$name" ./cmd/devkit
    (
      cd "$scratch/native"
      GOARCH=$arch go build -mod=readonly -trimpath -buildvcs=false -ldflags "$ldflags" -o "$scratch/$name" ./cmd/devkit
    )
    cmp "$out/$name" "$scratch/$name"
    printf '%s reproducible across source roots\n' "$name"
    file "$out/$name"
    stat -c 'size_bytes=%s' "$out/$name"
    readelf -h -l -d "$out/$name" > "$out/$name.readelf.txt"
    case "$arch" in
      amd64) grep -q 'Machine:.*Advanced Micro Devices X86-64' "$out/$name.readelf.txt" ;;
      arm64) grep -q 'Machine:.*AArch64' "$out/$name.readelf.txt" ;;
    esac
    if grep -Eq 'INTERP|\(NEEDED\)' "$out/$name.readelf.txt"; then
      echo "$name requires dynamic libraries" >&2
      exit 1
    fi
    ldd "$out/$name" > "$out/$name.ldd.txt" 2>&1 || true
  done
  (cd "$out" && sha256sum devkit-linux-amd64 devkit-linux-arm64 | tee SHA256SUMS)
} | tee "$out/build.txt"
