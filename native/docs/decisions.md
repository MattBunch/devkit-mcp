# Architecture decisions

## ADR 1 — Go and the public DevKit repository

A static Go binary brings its own runtime. This removes the Node bootstrap from the local inspection path and supports Linux AMD64 and ARM64 from one small module. The module lives at `native/` in the public MIT DevKit repo, where data changes and consumer tests can share one review. A separate repo would add a synchronization boundary. The private website can consume published data and artifacts through its existing public integration.

Use the standard library for Linux reads, process identity, JSON, and the small command surface. Additional CLI or terminal UI dependencies can be evaluated when commands or genuinely useful interactive workflows warrant them.

## ADR 2 — Authored catalogue and generated embedded data

The public DevKit repository authors the catalogue in validated, language-independent JSON. A development generator emits a typed TypeScript projection and the Go bundle. Go embeds its package-local copy and hashes the original legacy payload bytes. TypeScript assembles that payload from the equivalent generated values. The versioned digest fixtures guard the UTF-8 serialization, including nested property and array order. Keep the portable selection format and existing published digest.

Website integration will pin a shared catalogue snapshot in a separate change. Until then, the published exports that match the embedded version and digest remain compatible.

## ADR 3 — Compatibility fixtures

The TypeScript and Go planners consume authored expectations and a real configurator export under `packages/devkit/testdata/compat/`. Phase 2 covers mappings. Phase 3 adds profile expansion, observations, conflicts, exclusions, reordered inputs, platform gates and malformed manifest cases. Transaction fixtures cover both accepted and rejected APT and DNF5 previews. Run both suites and the generator freshness check when either implementation changes. Compare version/digest, stable IDs, dependency order, compatibility, operations and error codes. Keep field order and human prose out of semantic comparisons unless a public contract requires it. Intentional changes update the shared spec and fixtures together.

## ADR 4 — Platform classification

Report exact distro evidence and normalized OS facts, existing DevKit policy eligibility, and runtime qualification as independent concepts. `ID_LIKE` can suggest a family. A package manager on PATH is evidence of executable availability. Fedora, Ubuntu and Debian eligibility follows the DevKit catalogue. Arch, Alpine and Void have preview policy in the applicable combinations.

## ADR 5 — Release identity

Use independent Native SemVer and the `native/vX.Y.Z` tag namespace. GitHub Actions produces candidate binaries under the public repo. A future approved release will publish the reviewed architecture artifacts, checksums, documentation and attestations. Version metadata uses an explicit source revision, with a dirty marker for local candidate builds, and includes the embedded catalogue identity.

## ADR 6 — Controlled provisioning

Native inspection and offline planning use local facts and embedded mappings. Each local installer rebuilds a plan locally, uses trusted package-manager paths and structured arguments, requires transaction review and local privilege confirmation, and performs an inventory recheck before applying under a private lock. Manifest and MCP inputs are selection data. Preserve native package-source signature verification, record partial failure in a private journal, and test idempotency in clean VMs. Configuration changes and release publication require separate approval.

## ADR 7 — Optional line-oriented terminal interface

Keep the terminal interface behind `devkit tui` in the Go CLI. A small set of paged views uses normal line editing and Enter, with redraw disabled on dumb terminals. The standard library suffices for this interaction and keeps the module dependency-free. Bubble Tea would simplify single-key navigation, resize events and asynchronous progress, at the cost of a larger dependency graph and additional terminal lifecycle handling. Revisit it if those interactions become requirements.

The menu edits an in-memory selection and uses the same resolver as offline planning. Preview, verification and interactive installation reuse the CLI provisioning path. The native manager owns progress output and any prompts during a transaction. A dedicated dry-run session suppresses installation throughout. Ordinary commands never open a menu.
