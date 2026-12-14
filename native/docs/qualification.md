# Native qualification

## Build artifacts

Use the upstream Go toolchain pinned by [Native CI](../../.github/workflows/native-ci.yml), Bash, coreutils, and binutils. Check the upstream toolchain checksum before use. From `native/`, run `./scripts/build.sh`. The script verifies reproducible output from two source roots, reports ELF headers and `ldd` diagnostics, and generates `dist/SHA256SUMS`.

Record the compiler, build identity, size, and checksums for both assets. A reproducible build requires identical source, metadata, and toolchain inputs. For a release candidate, use a clean reviewed revision and explicit version. Cross-compilation establishes the ELF target. Actual runtime qualification is recorded per architecture.

## Disposable Linux tests

The verification host needs rootless Podman, jq, Python 3 with `jsonschema`, Bash, and tar. The target containers need only the binary. The [image lock](../testdata/images.tsv) records distribution publisher tags and architecture-specific digests. A planned image update requires requalification against the new digest.

```sh
./scripts/qualify.sh --smoke --pull  # Native host architecture, Ubuntu and Debian
./scripts/qualify.sh --full --pull   # AMD64, all eight distributions
./scripts/qualify.sh --full          # AMD64, reuses the already-pulled images
```

The harness prefetches by digest when requested, then disables networking and pulls for all runtime checks. It uses non-root container users, a read-only root filesystem, and a read-only binary mount with SELinux relabeling scoped to a temporary directory. Lack of language runtimes and container engines is mandatory on at least one pinned Ubuntu 24.04 or Debian 13 image. Images with tools already installed are recorded as observed.

The harness also runs profile discovery, catalogue listing, and planning in the isolated Ubuntu image. It validates the saved public configurator export and checks the AMD64 plan against the schema, the expected package order, and an identical rerun. The ARM64 run validates the file independently of the host and checks that planning rejects its AMD64 target.

The shell-free cases import two throwaway local scratch images from a temporary root filesystem. They test missing and malformed `os-release`, arbitrary numeric IDs, unsupported policy, restricted PATH, a controlled tool presence case, and locale variation. A separate root run verifies read-only inspection and root classification. The harness removes its uniquely named scratch images after use.

Run evidence is saved under `dist/qualification-<arch>.*`. Each runtime invocation records the command, stdout, stderr and exit code, and each upstream image records its tag and digest. Keep the complete evidence with the checksums and mark each architecture separately. Human stdout may contain local-only identifiers. Review evidence before publishing it.

## Full Linux qualification

For a future VM candidate, use verified publisher images and KVM/QEMU if available. Begin with one minimal Fedora and one Ubuntu system, one guest at a time. Allow about 2 GiB RAM, two vCPUs and a 16–24 GiB sparse disk per guest. Snapshot a clean system, transfer the verified binary and optional manifest, disconnect the NIC, and run as its ordinary user. Record the systemd, package database, kernel and user facts. Restore snapshots between provisioning cases when that phase has been approved.

Report container runtime, KVM guest, emulated runtime, native ARM64 runtime and physical hardware results independently. The initial Linux guest procedure covers inspection. Later provisioning qualification must separately test first apply, idempotency, interruption, and verification.

## CI and reporting

The PR workflow tests and builds on AMD64 and native ARM64 runners and runs the offline smoke profile. A manual workflow run expands AMD64 to the full matrix. Shared catalogue changes also trigger TypeScript tests, builds and the existing local Worker smoke suite. Job artifacts contain candidate evidence. A future independently approved release will verify the evidence and attach the binaries, checksums, and provenance to the reviewed tag.

## Disposable provisioning run

Use a **disposable x86_64 KVM guest** with systemd, a clean overlay, SSH forwarded exclusively on loopback, and no shared host directories. Only this test needs host Python with pexpect. The harness sends both consent responses and answers native package prompts. Never use a development machine or a production SSH target.

1. Verify the publisher image and prepare a fresh NoCloud guest. Use the hostname `devkit-provision-ubuntu`, `devkit-provision-fedora` or `devkit-provision-debian` and a temporary non-root `devkit` account with guest-only passwordless sudo. Pin the guest SSH key in a dedicated known-hosts file. Keep private credentials outside the evidence directory.
2. Confirm jq and tree are absent. Prepare signed repository metadata inside the guest. Allow guest networking for package downloads. Use `sudo apt-get update` or `sudo dnf5 makecache` and `dnf5 makecache` as the guest user.
3. From the repo root run `native/scripts/build.sh` and `pnpm devkit:build`. Generate two matching selections, adjusting distro and version as needed.

```sh
node --input-type=module <<'JS'
import { writeFile } from "node:fs/promises";
import { portable } from "./packages/devkit/manifest.ts";
const platform = { distro: "ubuntu", version: "24.04", arch: "x86_64", wsl: "none" };
for (const id of ["jq", "tree"]) {
  const data = await portable({ profile: "custom", platform, include: [id] });
  await writeFile("native/dist/" + platform.distro + "-" + id + ".json", JSON.stringify(data));
}
JS
```

4. Copy both JSON files, `devkit-linux-amd64`, the bundled `dist/devkit/devkit.mjs` and a trusted Node 24 executable named `node` into the guest home. Node runs only the TypeScript CLI. Run from the host using a fresh evidence directory.

```sh
python3 native/scripts/qualify-provision.py --distro ubuntu --port 28224 \
  --key "$VM/guest-key" --known-hosts "$VM/known_hosts" \
  --evidence native/dist/provision-ubuntu
```

5. Inspect recorded commands, output, transcripts and exit codes for both CLIs. Check the absence, dry run, non-TTY rejection, each decline, successful transaction, verification, unchanged repeats, permissions and dotfile checks. Power down the guest and restore a clean overlay before repeating. Record simulated failures separately from real manager failures.

## Interactive terminal checks

Both Podman modes run `scripts/qualify-tui.py` through a host Python pseudo-terminal against the offline Ubuntu guest. They also check that redirected input is refused. The guest needs only the binary. For a direct Linux terminal check from the module directory, run `python3 scripts/qualify-tui.py dist/devkit-linux-amd64` with the appropriate architecture. The script uses dry-run mode, exercises dependency selection and blocked verification, and supplies no approval responses. Go unit tests use a fake action to check installation handoff. These checks do not exercise a live installation.
