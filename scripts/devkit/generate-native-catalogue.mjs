import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { validateCatalogue } from "../../packages/devkit/data/validate.mjs";

const root = new URL("../../", import.meta.url);
const args = process.argv.slice(2);
if (args.length > 1 || (args.length === 1 && args[0] !== "--check")) {
  throw new Error("Usage: node scripts/devkit/generate-native-catalogue.mjs [--check]");
}

const data = JSON.parse(await readFile(new URL("packages/devkit/data/catalogue.json", root), "utf8"));
validateCatalogue(data);
const { schemaVersion, architectures, manifestVersion, catalogue, profiles, distributions, modules } = data;
// The v1 portable manifest hashes these five fields in this order. Retain
// the catalogue's authored array and property order inside the projection.
const payload = JSON.stringify({ manifestVersion, catalogue, profiles, distributions, modules });
const digest = createHash("sha256").update(payload).digest("hex");
const baselines = JSON.parse(await readFile(new URL("packages/devkit/testdata/compat/catalogue-digests.json", root), "utf8"));
if (baselines[manifestVersion] !== digest) {
  throw new Error("Catalogue digest " + digest + " does not match version " + manifestVersion + ". Keep published digests and register new data under a new manifest version.");
}

const literal = (value) => JSON.stringify(value, null, 2);
const mapped = distributions.filter((target) => "releases" in target);
const profileIds = Object.keys(profiles);
const ts = [
  "// Generated from data/catalogue.json. Run scripts/devkit/generate-native-catalogue.mjs.",
  'import type { ConfigurationModule, Package, Profile } from "../catalogue.ts";',
  "",
  "export const manifestVersion = " + literal(manifestVersion) + ";",
  "export const architectures = " + literal(architectures) + " as const;",
  "export const profileIds = " + literal(profileIds) + " as const;",
  "export const profiles: Record<(typeof profileIds)[number], Profile> = " + literal(profiles) + ";",
  "export const catalogue: readonly Package[] = " + literal(catalogue) + ";",
  "export const modules: ConfigurationModule[] = " + literal(modules) + ";",
  "export const releases = " + literal(Object.fromEntries(mapped.map(({ id, releases }) => [id, releases]))) + " as const;",
  "export const installableDistros = " + literal(mapped.filter(({ automatic }) => automatic).map(({ id }) => id)) + " as const;",
  "export const mappedDistros = " + literal(mapped.map(({ id }) => id)) + " as const;",
  "export const distributions = " + literal(distributions) + " as const;",
  "",
].join("\n");
const bundle = {
  schemaVersion,
  architectures,
  profileIds,
  payload: JSON.parse(payload),
};
for (const [file, contents] of [
  ["packages/devkit/data/catalogue.generated.ts", ts],
  ["native/internal/catalogue/data/catalogue.json", JSON.stringify(bundle) + "\n"],
]) {
  const destination = new URL(file, root);
  if (args[0] === "--check") {
    if (await readFile(destination, "utf8") !== contents) {
      throw new Error(file + " is stale. Run node scripts/devkit/generate-native-catalogue.mjs.");
    }
  } else {
    await writeFile(destination, contents);
  }
}
