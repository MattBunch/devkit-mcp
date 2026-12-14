import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { catalogueDigest, planSchema, portableSchema, resolve } from "./index.ts";

function fixture(path: string): unknown {
  return JSON.parse(readFileSync(new URL(path, import.meta.url), "utf8"));
}

const cases = fixture("./testdata/compat/phase2-plans.json") as {
  name: string;
  compatibility: string;
  items: unknown[];
}[];

test.each(cases)("$name", (sample) => {
  const { name, compatibility, items, ...input } = sample;
  const plan = resolve(planSchema.parse(input));
  expect(plan.compatibility).toBe(compatibility);
  expect(
    plan.items.map(({ id, packageName, strategy, reason }) => ({
      id,
      packageName: packageName ?? null,
      strategy,
      reason: reason ?? null,
    })),
  ).toEqual(items);
  expect(plan.operations).toEqual([]);
});

test("the published website export still matches the TypeScript catalogue", async () => {
  const exported = portableSchema.parse(
    fixture("./testdata/compat/website-ubuntu-24.04.json"),
  );
  expect(exported.digest).toBe(await catalogueDigest());
  const plan = resolve({
    profile: exported.profile,
    platform: exported.platform,
    include: exported.include,
    exclude: exported.exclude,
  });
  expect(plan.items.some(({ id }) => id === "git-lfs")).toBe(true);
  expect(plan.items.some(({ id }) => id === "ripgrep")).toBe(false);
});
