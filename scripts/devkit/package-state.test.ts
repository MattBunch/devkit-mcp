import { expect, test } from "vitest";
import { parseSnapshot } from "./package-state.ts";

const ubuntu = {
  distro: "ubuntu",
  version: "24.04",
  arch: "x86_64",
  wsl: "none",
} as const;

test("dpkg distinguishes held, removed and foreign records", () => {
  const snapshot = parseSnapshot(
    ubuntu,
    "jq\t1.2\tamd64\thold ok installed\njq\t2\ti386\tinstall ok installed\ntree\t1\tall\tdeinstall ok config-files\n",
  );
  expect([...snapshot]).toEqual([["jq", "1.2"]]);
});
test("RPM uses native and noarch records", () => {
  const snapshot = parseSnapshot(
    { ...ubuntu, distro: "fedora", version: "44" },
    "jq\t1\tx86_64\njq\t2\ti686\nother\t3\tnoarch\n",
  );
  expect([...snapshot]).toEqual([
    ["jq", "1"],
    ["other", "3"],
  ]);
});
test.each([
  "",
  "junk",
  "jq\t1\tamd64\tinstall ok half-installed",
  "jq\t1\tarm64\tinstall ok installed",
])("refuses incomplete snapshot %s", (text) => {
  expect(() => parseSnapshot(ubuntu, text)).toThrow(/incomplete/);
});
