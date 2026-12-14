import { parseArgs } from "node:util";
import {
  catalogueDigest,
  matchPortableTarget,
  PortableError,
  profileIds,
  profiles,
  resolve,
  selectionSchema,
} from "@devkit/core";
import { apply } from "./apply.ts";
import { detect, inspect, verify } from "./local.ts";
import { readPortable } from "./portable-file.ts";

const help =
  "Usage: devkit doctor [--json] | profiles | validate | plan | diff | verify | upgrade | apply [--profile <id> | --manifest <file>] [--confirm-wsl2] [--dry-run] [--json]";
const json = (value: unknown) => console.log(JSON.stringify(value, null, 2));

async function main() {
  const { positionals, values } = parseArgs({
    allowPositionals: true,
    options: {
      profile: { type: "string" },
      manifest: { type: "string" },
      json: { type: "boolean" },
      "dry-run": { type: "boolean" },
      "confirm-wsl2": { type: "boolean" },
      help: { type: "boolean" },
    },
  });
  const [mode] = positionals;
  if (values.help || !mode) {
    console.log(help);
    return;
  }
  if (
    positionals.length !== 1 ||
    (values["dry-run"] && mode !== "apply") ||
    (mode === "apply" && values.json && !values["dry-run"]) ||
    values.profile === "" ||
    values.manifest === "" ||
    (values.profile && values.manifest) ||
    (values.profile && !profileIds.some((id) => id === values.profile))
  ) {
    throw new Error(help);
  }
  if (mode === "profiles") {
    json(profiles);
    return;
  }
  if (mode === "validate") {
    if (!values.manifest) {
      throw new Error("Usage: devkit validate --manifest FILE [--json]");
    }
    const manifest = await readPortable(values.manifest);
    if (values.json) {
      json({
        valid: true,
        schemaVersion: manifest.schemaVersion,
        manifestVersion: manifest.manifestVersion,
        digest: manifest.digest,
        profile: manifest.profile,
      });
    } else {
      console.log(
        `Valid DevKit ${manifest.manifestVersion} manifest for profile ${manifest.profile}`,
      );
    }
    return;
  }
  if (process.platform !== "linux") {
    throw new Error("Local inspection and provisioning require Linux.");
  }
  const detectTarget = () => detect(!!values["confirm-wsl2"]);
  const platform = detectTarget();
  if (mode === "doctor") {
    json({ platform, inventory: inspect(platform) });
    return;
  }
  const manifest = values.manifest
    ? await readPortable(values.manifest)
    : undefined;
  if (manifest) {
    matchPortableTarget(manifest.platform, platform, mode === "apply");
  }
  const selection = selectionSchema.parse({
    profile: manifest?.profile ?? values.profile ?? "minimal",
    platform,
    include: manifest?.include,
    exclude: manifest?.exclude,
  });
  const plan = resolve({
    ...selection,
    inventory: inspect(platform, mode === "apply"),
  });
  switch (mode) {
    case "verify": {
      const checks = verify(plan);
      json(checks);
      if (
        checks.some(
          ({ status }) => status === "missing" || status === "blocked",
        )
      ) {
        process.exitCode = 1;
      }
      break;
    }
    case "diff":
      json({
        differences: plan.items.filter(
          (item) => item.state !== "satisfied" || item.reason,
        ),
        warnings: plan.warnings,
      });
      break;
    case "upgrade":
      json({
        candidates: plan.items.filter((item) => item.state === "mismatch"),
        limitations: plan.limitations,
      });
      break;
    case "apply":
      await apply(plan, selection, {
        dryRun: !!values["dry-run"],
        json: !!values.json,
        detect: detectTarget,
      });
      break;
    case "plan":
      if (values.json) {
        json({ ...plan, digest: await catalogueDigest() });
      } else {
        console.log(
          `DevKit ${plan.manifestVersion} · ${plan.profile} · ${plan.compatibility}`,
        );
        for (const item of plan.items) {
          console.log(
            `${item.id}: ${item.state} · ${item.reason ?? item.strategy}${item.packageName ? ` (${item.packageName})` : ""}`,
          );
        }
        for (const warning of plan.warnings) {
          console.log(warning);
        }
      }
      break;
    default:
      throw new Error(help);
  }
}
main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : "DevKit failed.");
  process.exitCode = error instanceof PortableError ? 3 : 1;
});
