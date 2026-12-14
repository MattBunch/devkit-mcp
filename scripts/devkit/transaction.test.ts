import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { parseTransactionPreview, type Manager } from "./transaction.ts";

const cases = JSON.parse(
  readFileSync(
    new URL(
      "../../packages/devkit/testdata/compat/transaction-previews.json",
      import.meta.url,
    ),
    "utf8",
  ),
) as {
  name: string;
  manager: Manager;
  status: number;
  output: string;
  requested: string[];
  changes: unknown[] | null;
}[];

test.each(cases)("$name", ({ manager, status, output, requested, changes }) => {
  const parse = () =>
    parseTransactionPreview(manager, status, output, requested);
  if (changes) {
    expect(parse()).toEqual(changes);
  } else {
    expect(parse).toThrow(/install-only/);
  }
});
