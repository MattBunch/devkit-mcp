# DevKit Native

DevKit Native is an offline Linux inspector and planner for developers and agents setting up a machine. It runs as a single Go executable with no external language runtime, shell, container engine, or network dependency. Both local CLIs also support approved installation using the target system’s package manager.

## Run

Choose a qualified binary for the target architecture and copy it to the Linux machine.

```sh
./devkit-linux-amd64 --help
./devkit-linux-amd64 version
./devkit-linux-amd64 doctor
./devkit-linux-amd64 doctor --json
./devkit-linux-amd64 profiles
./devkit-linux-amd64 catalogue --json
./devkit-linux-amd64 plan --profile minimal --json
./devkit-linux-amd64 validate --manifest devkit-environment.json
./devkit-linux-amd64 plan --manifest devkit-environment.json --json
```

`doctor` reads local system information. It runs without elevation and launches no child processes. The text report can include the local username and hostname. JSON omits both and contains only the [versioned inventory fields](schemas/doctor-v1.schema.json). Review inventory before sharing it with a remote service.

| Exit | Meaning |
| --- | --- |
| 0 | Command succeeded. Unknown facts and unsupported platforms can appear in a usable inventory. |
| 1 | The command could not produce its output. |
| 2 | Invalid command or arguments. |
| 3 | The input manifest could not be read, failed validation, or targets a different environment. |
| 4 | Verification found unresolved native or blocked items, or provisioning failed or was refused. |

## Interactive terminal

Run `devkit tui --dry-run` for a session with installation disabled. Run `devkit tui --profile full` or `devkit tui --manifest devkit-environment.json` to start with a particular selection. The default is Minimal. The terminal uses line input. Press Enter after each command. Use `TERM=dumb` for a scrolling transcript.

| Input | Effect |
| --- | --- |
| `o` | Show local system, platform policy, package managers and tool counts. |
| `p` then a number | Load a profile and replace the current selections and exclusions. |
| `s` | Browse tools. Type `/git` to filter, `/` to clear and `b` or `n` to page. |
| `?1` or `1` | Inspect dependencies and conflicts or toggle the first visible package. Numbers refer to the current page. |
| `r` | Review the offline plan. Use `b` and `n` to see the other pages. |
| `verify` or `preview` | From review, query current package evidence or request a manager dry run for eligible targets. Press Enter to return. |
| `apply` | From review, leave the menu for the existing install workflow. Review all dependencies, follow the two approval prompts and watch manager progress and verification in the terminal. |
| `q` | Quit and discard session edits. |

The selector marks selected tools with `[x]`, explicit exclusions with `[-]` and blocked choices with `[!]`. Selecting a dependent adds required tools. Excluding a requirement can block other choices. Edits stay in memory. The original manifest target restrictions remain in force. A dry-run session cannot switch to installation mode. Start a new session to install.

The overview and offline plan use a snapshot taken at startup. Verification and manager actions inspect current state independently. The interactive command requires terminal input, output and error streams. Scripts and agents should use the existing JSON commands.

## Interpret inventory

- **Platform** reports observed distro, kernel, architecture, and the embedded DevKit policy. `automationEligible` describes the existing catalogue. Distro family and package-manager discovery are informational. Release documentation should cite the actual architecture and environment tested.
- **Environment** combines kernel information and heuristic signals. Ambiguous Microsoft kernels report unknown WSL status. Missing container, VM, systemd, or desktop markers can leave the corresponding status unknown. A container shares its host kernel.
- **Privileges** use real and effective UIDs and the Linux `CapEff` mask when readable. Presence of `sudo` or `doas` has no bearing on the caller's authorization.
- **Tools** use absolute PATH entries, regular files, and effective execute access. Relative and empty PATH entries are skipped, and a wholly restricted PATH yields unknown availability. The executable alias can refer to a shim or a file that still needs other components. Package versions, when available, are observations from exact Debian/Ubuntu mappings in the installed dpkg status file. The reported version describes the package even if a different executable appears earlier in PATH. Missing, ambiguous, and unsupported metadata sources yield a null version. Tool discovery runs no version commands.
- **Build** describes the binary and embedded catalogue. `dev` and `unknown` are local defaults. The build script adds the Git base revision and marks a dirty source tree.

JSON emits one UTF-8 document with no terminal formatting. Array order is stable. Unknown classifications use `unknown` and unavailable scalar observations use `null`. Consumers should check `schemaVersion` before interpreting fields. Tool records with a null `catalogueId` are inventory-only observations. The portable selection manifest has its own version and schema.

## Plan an environment

`plan` defaults to the Minimal profile. Use `--profile` for another profile or `--manifest` for an exported selection with package additions and exclusions. A compatible selection carries the portable schema version, manifest version and catalogue digest. `validate` checks the document without inspecting the host. `plan` checks the selected target against observed distro, release, architecture and WSL, then uses the local desktop and systemd observations. Some planning-only distros allow a manifest with an unspecified release.

The [plan JSON schema](schemas/plan-v1.schema.json) defines ordered items, operations, verification checks, and review-only configuration references. Items distinguish native mappings, manual setup and blocked choices. The CLI reads installed package records on Debian and Ubuntu for the target package architecture. Missing package entries become known absences only after a complete local database read. Other platforms, incomplete databases, and manual tools without attributable metadata can leave package state unknown. PATH evidence from `doctor` is advisory.

A catalogue mapping or native install candidate carries `repositoryAvailability: "unverified"`. Planning works offline and produces structured intent. Installation can require network access.

## Controlled provisioning

Use the same profile or manifest on each invocation. The default is Minimal.

```sh
devkit validate --manifest devkit-environment.json --json
devkit diff --manifest devkit-environment.json --json
devkit apply --manifest devkit-environment.json --dry-run --json
devkit apply --manifest devkit-environment.json
devkit verify --manifest devkit-environment.json --json
devkit upgrade --manifest devkit-environment.json
```

`diff` lists unresolved items. `verify` checks native package evidence and expected system executables. Manual items require separate review. `upgrade` only reports known major mismatches and may query a trusted system Node executable. These commands and apply can query RPM on Fedora. Offline `plan` and `doctor` never invoke RPM. The CLIs share selection semantics but local observations and display fields can differ.

For eligible Ubuntu and Debian targets use APT, and for eligible Fedora targets use DNF5. The preview needs usable cached metadata. Review configured repositories and keys and refresh metadata separately if needed. DNF may need a user cache as well as the system cache. Dry-run does not invoke sudo, install packages or write the DevKit journal. The manager can maintain its own cache and logs. JSON apply output is limited to dry-run. Check the status and review every package, dependency, version and source. An unchanged result means there are no native install operations. Blocked or manual work may remain.

Run real apply as a normal user in a terminal. Type `yes` for the package list and again for elevation. Declining returns `declined` without installation. Both CLIs lock the private state directory, regenerate the local plan and preview, and abort on drift. Only validated catalogue mappings go to the system manager through sudo. DevKit rejects previews showing upgrades, replacements or removals. The manager resolves again under its own lock, so review its final prompts too. The DevKit lock cannot freeze external package activity or repository updates. Use only trusted system repositories, configuration and signing keys. Package scripts can run as root. DevKit never runs manifest commands, edits dotfiles or applies configuration references.

After failure, inspect `~/.devkit/install-report.jsonl` (0600 inside a 0700 directory) and native package logs. A started entry without completion can indicate interruption. Check for active transactions in either CLI and the manager before recovering a stale `~/.devkit/apply.lock`. Resolve outstanding package database issues, run verify, regenerate the plan and review a new preview. No general rollback is available.

## Develop and qualify

Use Go 1.26 or newer for local development. The reproducibility gate uses upstream Go 1.26.11. Build and test from this directory.

```sh
GOWORK=off GOTOOLCHAIN=local go test ./...
GOWORK=off GOTOOLCHAIN=local go vet ./...
./scripts/build.sh
./scripts/qualify.sh --smoke --pull
```

For a quick Go-only build, use `CGO_ENABLED=0 go build -trimpath -o dist/devkit ./cmd/devkit`. For a clean development checkout outside Git, set `DEVKIT_REVISION=unknown` when using the qualification build script. Development-time dependencies for the qualification harness are described in the [qualification runbook](docs/qualification.md).

The [shared catalogue JSON](../packages/devkit/data/catalogue.json) is the authoring source. After an edit, run the generator from the repository root and check in both updated projections. CI validates the schema, references, published digest and projection freshness. Published manifest versions retain their digest. A changed legacy payload needs a new manifest version and a new entry in the [digest fixtures](../packages/devkit/testdata/compat/catalogue-digests.json).

```sh
node scripts/devkit/generate-native-catalogue.mjs
node scripts/devkit/generate-native-catalogue.mjs --check
```

The Go module builds from the checked-in projection with Go alone. See [architecture decisions](docs/decisions.md) for catalogue evolution, compatibility, releases, and the provisioning policy.
