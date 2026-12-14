import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { validateCatalogue } from "./validate.mjs";

test("authored JSON validation rejects unsafe mappings, unresolved references and dependency cycles", () => {
  const fresh = () => JSON.parse(readFileSync(new URL("./catalogue.json", import.meta.url), "utf8"));
  const unsafe = fresh();
  unsafe.catalogue[0].packages.ubuntu = "--remove-everything";
  expect(() => validateCatalogue(unsafe)).toThrow();
  const missing = fresh();
  missing.catalogue[0].dependencies.push("no-such-tool");
  expect(() => validateCatalogue(missing)).toThrow(/Unknown/);
  const cyclic = fresh();
  cyclic.catalogue[0].dependencies.push("git-lfs");
  expect(() => validateCatalogue(cyclic)).toThrow(/cycle/);
});
