import { readFileSync } from "node:fs";
import { parseArgs } from "node:util";
import {
  catalogueDigest,
  manifestVersion,
  platformStatus,
  portableSchema,
  profileIds,
  profiles,
  resolve,
  selectionSchema,
} from "@devkit/core";
import { apply } from "./apply.ts";
import { detect, inspect, verify } from "./local.ts";

const help =
  "Usage: devkit doctor [--json] | profiles | plan | diff | verify | upgrade | apply [--profile <id> | --manifest <file>] [--confirm-wsl2] [--json]";
const json = (value: unknown) => console.log(JSON.stringify(value, null, 2));

async function main() {
  const { positionals, values } = parseArgs({
    allowPositionals: true,
    options: {
      profile: { type: "string" },
      manifest: { type: "string" },
      json: { type: "boolean" },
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
    (values.profile && values.manifest) ||
    (values.profile && !profileIds.some((id) => id === values.profile))
  ) {
    throw new Error(help);
  }
  if (mode === "profiles") {
    json(profiles);
    return;
  }
  if (process.platform !== "linux") {
    throw new Error("Local inspection and provisioning require Linux.");
  }
  const platform = detect(!!values["confirm-wsl2"]);
  const inventory = inspect(platform);
  if (mode === "doctor") {
    json({ platform, inventory });
    return;
  }
  const exported: unknown = values.manifest
    ? JSON.parse(readFileSync(values.manifest, "utf8"))
    : undefined;
  if (
    exported &&
    typeof exported === "object" &&
    "manifestVersion" in exported &&
    exported.manifestVersion !== manifestVersion
  ) {
    throw new Error(
      "The selection manifest is from a different release. Regenerate it in the DevKit configurator.",
    );
  }
  const manifest = values.manifest ? portableSchema.parse(exported) : undefined;
  if (manifest && manifest.digest !== (await catalogueDigest())) {
    throw new Error(
      "The selection manifest catalogue has changed. Regenerate it in the DevKit configurator.",
    );
  }
  const unspecifiedPlanningVersion =
    manifest?.platform.version === "unknown" &&
    platformStatus(manifest.platform) === "preview" &&
    mode !== "apply";
  if (
    manifest &&
    ((["arch", "distro", "wsl"] as const).some(
      (key) => manifest.platform[key] !== platform[key],
    ) ||
      (!unspecifiedPlanningVersion &&
        manifest.platform.version !== platform.version))
  ) {
    throw new Error(
      "The selection manifest does not match the detected platform.",
    );
  }
  const selection = selectionSchema.parse({
    profile: manifest?.profile ?? values.profile ?? "minimal",
    platform,
    include: manifest?.include,
    exclude: manifest?.exclude,
  });
  const plan = resolve({ ...selection, inventory });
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
      await apply(plan, selection);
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
  process.exitCode = 1;
});
