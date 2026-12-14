import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import {
  matchPortableTarget,
  parsePortable,
  planSchema,
  resolve,
} from "./index.ts";

const directory = new URL("./testdata/compat/", import.meta.url);
const website = readFileSync(
  new URL("website-ubuntu-24.04.json", directory),
  "utf8",
);
const plans = JSON.parse(
  readFileSync(new URL("phase3-plans.json", directory), "utf8"),
) as {
  name: string;
  compatibility: string;
  order: string[];
  operations?: string[];
  configuration: string[];
  states?: Record<string, string>;
  reasons?: Record<string, string>;
  checks?: Record<string, string[]>;
}[];
const errors = JSON.parse(
  readFileSync(new URL("manifest-errors.json", directory), "utf8"),
) as {
  name: string;
  find: string;
  replace: string;
  code: string;
}[];

test.each(plans)("$name", (sample) => {
  const {
    name: _name,
    compatibility,
    order,
    operations = [],
    configuration,
    states = {},
    reasons = {},
    checks = {},
    ...rawInput
  } = sample;
  const input = planSchema.parse(rawInput);
  const plan = resolve(input);
  expect(resolve({ ...input, include: input.include?.toReversed() })).toEqual(
    plan,
  );
  expect(plan.compatibility).toBe(compatibility);
  expect(plan.items.map(({ id }) => id)).toEqual(order);
  expect(plan.operations.map(({ id }) => id)).toEqual(operations);
  expect(plan.configuration.map(({ id }) => id)).toEqual(configuration);
  for (const [id, state] of Object.entries(states)) {
    expect(plan.items.find((item) => item.id === id)?.state).toBe(state);
  }
  for (const [id, reason] of Object.entries(reasons)) {
    expect(plan.items.find((item) => item.id === id)?.reason).toBe(reason);
  }
  for (const [id, [kind, expected]] of Object.entries(checks)) {
    expect(plan.checks.find((item) => item.id === id)).toMatchObject({
      kind,
      expected,
    });
  }
});

test.each(errors)(
  "$name manifest rejection",
  async ({ find, replace, code }) => {
    expect(website).toContain(find);
    await expect(
      parsePortable(Buffer.from(website.replace(find, replace))),
    ).rejects.toMatchObject({ code });
  },
);

test("portable target equality checks architecture, while planning-only versions may be unspecified", async () => {
  const exported = await parsePortable(Buffer.from(website));
  const selected = exported.platform;
  expect(() =>
    matchPortableTarget(selected, { ...selected, arch: "arm64" }),
  ).toThrow(/platform_mismatch/);
  const alpine = { ...selected, distro: "alpine" as const, version: "unknown" };
  const observed = { ...alpine, version: "3.24" };
  expect(() => matchPortableTarget(alpine, observed)).not.toThrow();
  expect(() => matchPortableTarget(alpine, observed, true)).toThrow(
    /platform_mismatch/,
  );
});
