#!/usr/bin/env bash
set -euo pipefail

if [[ $# != 1 || ! $1 =~ ^[a-f0-9]{64}$ || $(uname -s) != Linux || $(id -u) == 0 || ! -t 0 ]]; then
  echo "Usage on Linux as a normal user: bash bootstrap.sh <verified-devkit.mjs-sha256>" >&2
  exit 1
fi
script_dir=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd -P)
printf '%s  %s\n' "$1" "$script_dir/devkit.mjs" | sha256sum --check --status

case "$(uname -m)" in
  x86_64) arch=x64; digest=fd8e59d5a511510f6a298afb548f18c7d2b1be404d8b4a27d94fbe49f56cb2d6 ;;
  aarch64) arch=arm64; digest=6ad1325edbdb5649c379b75a237147a666c95d4f9ae8d340fef2d1575d289ad2 ;;
  *) echo "Unsupported architecture." >&2; exit 1 ;;
esac

umask 077
prefix="$HOME/.devkit"
echo "Install the verified DevKit CLI under $prefix. If Node 24 is unavailable, install pinned Node 24.21.0 there too."
read -r -p 'Type yes to approve: ' answer
[[ $answer == yes ]] || exit 0
mkdir -p -m 700 -- "$prefix"
if [[ -L $prefix || ! -O $prefix || $(stat -c '%a' -- "$prefix") != 700 ]]; then
  echo "DevKit directory must be a privately owned directory with mode 0700." >&2
  exit 1
fi
lock="$prefix/bootstrap.lock"
mkdir -- "$lock"
stage=""
trap 'if [[ -n $stage ]]; then rm -r -- "$stage"; fi; rmdir -- "$lock"' EXIT
stage=$(mktemp -d "$prefix/.bootstrap.XXXXXXXX")
if [[ $(node --version 2>/dev/null || true) == v24.* ]]; then
  node_bin=$(command -v node)
else
  artifact="node-v24.21.0-linux-$arch"
  node_dir="$prefix/$artifact"
  if [[ ! -e $node_dir && ! -L $node_dir ]]; then
    curl --proto '=https' --tlsv1.2 --max-time 180 -fsSLo "$stage/$artifact.tar.xz" "https://nodejs.org/dist/v24.21.0/$artifact.tar.xz"
    printf '%s  %s\n' "$digest" "$stage/$artifact.tar.xz" | sha256sum --check --status
    tar -xJf "$stage/$artifact.tar.xz" -C "$stage" --no-same-owner
    mv -T -- "$stage/$artifact" "$node_dir"
  fi
  [[ ! -L $node_dir && -O $node_dir && -x $node_dir/bin/node ]]
  node_bin="$node_dir/bin/node"
fi
cp -- "$script_dir/devkit.mjs" "$stage/devkit.mjs"
printf '%s  %s\n' "$1" "$stage/devkit.mjs" | sha256sum --check --status
for destination in devkit.mjs devkit; do
  if [[ -L $prefix/$destination || ( -e $prefix/$destination && ! -f $prefix/$destination ) ]]; then
    echo "Unexpected DevKit installation target." >&2
    exit 1
  fi
done
printf '#!/usr/bin/env bash\nexec %q %q "$@"\n' "$node_bin" "$prefix/devkit.mjs" > "$stage/devkit"
chmod 700 "$stage/devkit"
backup=""
for destination in devkit.mjs devkit; do
  if [[ -f $prefix/$destination ]] && cmp -s -- "$stage/$destination" "$prefix/$destination"; then
    continue
  fi
  if [[ -f $prefix/$destination ]]; then
    if [[ -z $backup ]]; then
      backup=$(mktemp -d "$prefix/bootstrap-backup.XXXXXXXX")
    fi
    cp -p -- "$prefix/$destination" "$backup/$destination"
  fi
done
for destination in devkit.mjs devkit; do
  if [[ ! -f $prefix/$destination ]] || ! cmp -s -- "$stage/$destination" "$prefix/$destination"; then
    mv -T -- "$stage/$destination" "$prefix/$destination"
  fi
done
if [[ -n $backup ]]; then
  printf 'Previous DevKit files preserved in %q.\n' "$backup"
fi
printf 'Run %q doctor or add its directory to your PATH yourself.\n' "$prefix/devkit"
