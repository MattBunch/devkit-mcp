#!/usr/bin/env bash
set -euo pipefail
export LC_ALL=C

native_dir=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd -P)
cd "$native_dir"
mode=${1:---smoke}
if [[ "$mode" != --smoke && "$mode" != --full ]]; then
  echo 'Usage: qualify.sh [--smoke | --full] [--pull]' >&2
  exit 2
fi
if [[ $# -gt 2 || ( $# -eq 2 && "$2" != --pull ) ]]; then
  echo 'The only second argument is --pull.' >&2
  exit 2
fi
machine=$(uname -m)
case "$machine" in
  x86_64) arch=amd64; kernel_arch=x86_64 ;;
  aarch64) arch=arm64; kernel_arch=arm64 ;;
  *) echo "Unsupported qualification host: $machine" >&2; exit 2 ;;
esac
if [[ "$mode" == --full && "$arch" != amd64 ]]; then
  echo 'The full distro matrix is defined for an AMD64 host.' >&2
  exit 2
fi
python3 -c 'import jsonschema'
out=${DEVKIT_OUTPUT:-dist}
binary="$out/devkit-linux-$arch"
stage=$(mktemp -d)
scratch_prefix="localhost/devkit-native-qualification:${stage##*/}"
scratch_images=()
cleanup() {
  if ((${#scratch_images[@]})); then
    podman image rm "${scratch_images[@]}" >/dev/null || true
  fi
  rm -rf -- "$stage"
}
trap cleanup EXIT
chmod 755 "$stage"
install -m 755 "$binary" "$stage/devkit"
install -m 644 ../packages/devkit/testdata/compat/website-ubuntu-24.04.json "$stage/devkit-environment.json"
evidence=$(mktemp -d "$out/qualification-$arch.XXXXXXXX")
policy=(--rm --network none --read-only --read-only-tmpfs=false --cap-drop=all --security-opt=no-new-privileges)
base=(podman run "${policy[@]}" --pull=never --platform "linux/$arch")
mount=(-v "$stage:/opt/devkit:ro,Z")
target=/opt/devkit/devkit

printf 'Evidence directory %s\n' "$evidence"
{
  printf 'host_kernel_arch=%s\nartifact_arch=%s\n' "$machine" "$arch"
  podman --version
  sha256sum "$binary"
} > "$evidence/context.txt"

capture() {
  local name=$1 expected=$2 actual=0
  shift 2
  printf '%q ' "$@" > "$evidence/$name.command"
  printf '\n' >> "$evidence/$name.command"
  "$@" > "$evidence/$name.stdout" 2> "$evidence/$name.stderr" || actual=$?
  printf '%s\n' "$actual" > "$evidence/$name.exit"
  if [[ "$actual" != "$expected" ]]; then
    printf '%s exited %s, expected %s\n' "$name" "$actual" "$expected" >&2
    cat "$evidence/$name.stderr" >&2
    return 1
  fi
}

validate_json() {
  local name=$1 schema=${2:-doctor}
  test ! -s "$evidence/$name.stderr"
  python3 - "$native_dir/schemas/$schema-v1.schema.json" "$evidence/$name.stdout" <<'PY'
import json
import sys

from jsonschema import Draft202012Validator

with open(sys.argv[1], encoding="utf-8") as source:
    schema = json.load(source)
with open(sys.argv[2], encoding="utf-8") as source:
    document = json.load(source)
Draft202012Validator.check_schema(schema)
Draft202012Validator(schema).validate(document)
PY
}

selected() {
  [[ "$1" == "$arch" && ( "$mode" == --full || "$2" == ubuntu-24.04 || "$2" == debian-13 ) ]]
}

image_ref() {
  printf '%s@%s' "${1%:*}" "$2"
}

# Resolve or pull all selected images before the isolated runtime checks.
while read -r name tag image_arch digest _; do
  if ! selected "$image_arch" "$name"; then
    continue
  fi
  ref=$(image_ref "$tag" "$digest")
  if [[ "${2:-}" == --pull ]]; then
    capture "$name-pull" 0 podman pull --platform "linux/$arch" "$ref"
  else
    podman image exists "$ref"
  fi
done < testdata/images.tsv

# Expand shell variables inside the test container.
# shellcheck disable=SC2016
runtime_script='
  set -eu
  printf "effective_uid=%s\n" "$(id -u)"
  test "$(id -u)" = 65534
  for tool in node nodejs npm pnpm go python python3 docker podman; do
    if command -v "$tool" >/dev/null 2>&1; then
      printf "present %s\n" "$tool"
    else
      printf "absent %s\n" "$tool"
    fi
  done
  if test -r /proc/net/dev; then
    while IFS= read -r line; do
      case "$line" in
        *lo:*) printf "loopback_interface=%s\n" "$line" ;;
        *:*) printf "unexpected_interface=%s\n" "$line" >&2; exit 1 ;;
      esac
    done </proc/net/dev
  fi
'

clean=
ubuntu=
while read -r name tag image_arch digest distro version status manager; do
  if ! selected "$image_arch" "$name"; then
    continue
  fi
  ref=$(image_ref "$tag" "$digest")
  printf 'tag=%s\narchitecture=%s\ndigest=%s\nreference=%s\n' "$tag" "$image_arch" "$digest" "$ref" > "$evidence/$name.image"
  if [[ "$name" == ubuntu-24.04 ]]; then
    ubuntu=$ref
  fi
  run=("${base[@]}" --user 65534:65534 "${mount[@]}")
  capture "$name-runtimes" 0 "${run[@]}" --entrypoint /bin/sh "$ref" -ec "$runtime_script"
  if [[ "$name" == ubuntu-24.04 || "$name" == debian-13 ]] &&
    [[ $(grep -c '^absent ' "$evidence/$name-runtimes.stdout") == 9 && -z "$clean" ]]; then
    clean=$name
  fi
  direct=("${run[@]}" --entrypoint "$target" "$ref")
  capture "$name-help" 0 "${direct[@]}" --help
  capture "$name-version" 0 "${direct[@]}" version
  capture "$name-doctor" 0 "${direct[@]}" doctor
  capture "$name-json" 0 "${direct[@]}" doctor --json
  capture "$name-invalid" 2 "${direct[@]}" doctor --invalid
  test ! -s "$evidence/$name-invalid.stdout"
  for command in help version doctor; do
    test -s "$evidence/$name-$command.stdout"
    test ! -s "$evidence/$name-$command.stderr"
  done
  validate_json "$name-json"
  jq -e --arg distro "$distro" --arg version "$version" --arg status "$status" \
    --arg arch "$image_arch" --arg kernel "$kernel_arch" --arg manager "$manager" '
    .platform.recognized and .platform.distro == $distro
    and ($version == "any" or .platform.version == $version)
    and .platform.devkitStatus == $status and (.platform.automationEligible == ($status == "eligible"))
    and .platform.arch == $kernel and .build.goarch == $arch
    and .environment.container.status == "detected"
    and .privileges.euid == 65534 and (.privileges.isRoot | not)
    and .privileges.effectiveCapabilities == "0000000000000000"
    and any(.packageManagers[]; .id == $manager and .availability == "present")
  ' "$evidence/$name-json.stdout" >/dev/null
  printf 'PASS %s %s\n' "$name" "$arch" | tee -a "$evidence/results.txt"
done < testdata/images.tsv

if [[ -z "$clean" ]]; then
  echo 'Neither pinned Ubuntu 24.04 nor Debian 13 passed the clean runtime absence assertions.' >&2
  exit 1
fi
printf 'PASS strict absence on %s\n' "$clean" | tee -a "$evidence/results.txt"

# Exercise the planning commands in the same offline environment.
offline=("${base[@]}" --user 65534:65534 "${mount[@]}" --entrypoint "$target" "$ubuntu")
fixture=/opt/devkit/devkit-environment.json
capture tui-no-input 2 "${offline[@]}" tui
grep -q 'requires an interactive terminal' "$evidence/tui-no-input.stderr"
test ! -s "$evidence/tui-no-input.stdout"
capture tui-interactive 0 python3 scripts/qualify-tui.py "${base[@]}" -it \
  --user 65534:65534 "${mount[@]}" --entrypoint "$target" "$ubuntu"
grep -q 'PASS interactive navigation' "$evidence/tui-interactive.stdout"
printf 'PASS offline TUI, verification, approval guard and non-terminal refusal\n' | tee -a "$evidence/results.txt"
capture offline-profiles 0 "${offline[@]}" profiles --json
capture offline-catalogue 0 "${offline[@]}" catalogue --json
capture offline-validate 0 "${offline[@]}" validate --manifest "$fixture" --json
capture offline-profile-plan 0 "${offline[@]}" plan --profile minimal --json
validate_json offline-profile-plan plan
jq -e 'map(.id) == ["minimal", "full", "wsl", "agentic", "server", "custom"]' "$evidence/offline-profiles.stdout" >/dev/null
jq -e '.manifestVersion == "0.2.0" and any(.catalogue[]; .id == "git-lfs")' "$evidence/offline-catalogue.stdout" >/dev/null
jq -e '.valid and .schemaVersion == 1 and .profile == "minimal"' "$evidence/offline-validate.stdout" >/dev/null
if [[ "$arch" == amd64 ]]; then
  capture offline-manifest-plan 0 "${offline[@]}" plan --manifest "$fixture" --json
  capture offline-manifest-repeat 0 "${offline[@]}" plan --manifest "$fixture" --json
  validate_json offline-manifest-plan plan
  cmp "$evidence/offline-manifest-plan.stdout" "$evidence/offline-manifest-repeat.stdout"
  jq -e '
    .compatibility == "eligible"
    and ([.items[].id] == ["curl", "fd", "git", "git-lfs", "jq", "rsync"])
    and all(.items[]; .repositoryAvailability == "unverified")
    and all(.operations[]; .repositoryAvailability == "unverified")
    and any(.operations[]; .id == "git-lfs" and .kind == "native-install")
  ' "$evidence/offline-manifest-plan.stdout" >/dev/null
else
  capture offline-manifest-wrong-arch 3 "${offline[@]}" plan --manifest "$fixture" --json
  grep -q platform_mismatch "$evidence/offline-manifest-wrong-arch.stderr"
  test ! -s "$evidence/offline-manifest-wrong-arch.stdout"
fi
printf 'PASS offline profile discovery, catalogue, manifest validation, and planning\n' | tee -a "$evidence/results.txt"

# Separate fixtures exercise shell-free execution and permission/PATH edges.
rootfs="$stage/rootfs"
mkdir -m 755 "$rootfs"
mkdir -m 755 "$rootfs/etc" "$rootfs/tools"
install -m 755 "$binary" "$rootfs/devkit"
printf 'ID=alien\nNAME="Fixture Linux"\nINVALID-METADATA\n' > "$rootfs/etc/os-release"
printf 'fixture with execute bits and no executable program\n' > "$rootfs/tools/git"
chmod 755 "$rootfs/tools/git"
cp "$rootfs/etc/os-release" "$stage/os-release.expected"
cp "$rootfs/tools/git" "$stage/git.expected"
scratch_image() {
  local name=$1
  tar --sort=name --mtime=@0 --owner=0 --group=0 -C "$rootfs" -cf "$stage/$name.tar" .
  scratch_images+=("$scratch_prefix-$name")
  capture "$name-import" 0 podman import --arch "$arch" --os linux "$stage/$name.tar" "$scratch_prefix-$name"
}
scratch_image shellless-fixture
capture shellless-fixture 0 "${base[@]}" --user 12345:12345 --entrypoint /devkit \
  --env PATH=/tools --env LANG=C.UTF-8 --env WSL_INTEROP=fixture "$scratch_prefix-shellless-fixture" doctor --json
validate_json shellless-fixture
jq -e '
  .platform.distro == "other" and (.platform.recognized | not)
  and .platform.devkitStatus == "unsupported"
  and .privileges.euid == 12345
  and any(.warnings[]; .code == "os_release_malformed")
  and any(.tools[]; .id == "git" and .availability == "present" and .version == null)
' "$evidence/shellless-fixture.stdout" >/dev/null
cmp "$stage/os-release.expected" "$rootfs/etc/os-release"
cmp "$stage/git.expected" "$rootfs/tools/git"
mv "$rootfs/etc/os-release" "$stage/os-release.malformed"
scratch_image shellless-missing
capture shellless-missing 0 "${base[@]}" --user 12345:12345 --entrypoint /devkit \
  --env PATH= --env LANG=C "$scratch_prefix-shellless-missing" doctor --json
validate_json shellless-missing
jq -e '
  .platform.osReleaseId == null and (.platform.recognized | not)
  and any(.warnings[]; .code == "os_release_missing")
  and any(.tools[]; .id == "git" and .availability == "unknown")
' "$evidence/shellless-missing.stdout" >/dev/null
capture ubuntu-root 0 "${base[@]}" --user 0:0 "${mount[@]}" --entrypoint "$target" "$ubuntu" doctor --json
validate_json ubuntu-root
jq -e '.privileges.euid == 0 and .privileges.isRoot' "$evidence/ubuntu-root.stdout" >/dev/null
printf 'PASS shellless, malformed/missing metadata, restricted PATH, and root read-only cases\n' | tee -a "$evidence/results.txt"
