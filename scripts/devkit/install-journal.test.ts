import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import {
  installLockName,
  installReportName,
  privateDirectoryMode,
  stateDirectoryName,
} from "./devkit.constants.ts";
import { withInstallJournal } from "./install-journal.ts";

let root: string;
let state: string;
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "devkit-journal-"));
  state = join(root, stateDirectoryName);
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

it("appends JSON lines in order and releases the lock after a partial run", () => {
  expect(() =>
    withInstallJournal(state, (append) => {
      expect(existsSync(join(state, installLockName))).toBe(true);
      append({ state: "started" });
      throw new Error("interrupted");
    }),
  ).toThrow("interrupted");
  expect(existsSync(join(state, installLockName))).toBe(false);
  withInstallJournal(state, (append) => append({ state: "completed" }));
  expect(readFileSync(join(state, installReportName), "utf8")).toBe(
    '{"state":"started"}\n{"state":"completed"}\n',
  );
});

it("rejects a symlinked report and releases its own lock", () => {
  mkdirSync(state, { mode: privateDirectoryMode });
  const elsewhere = join(root, "outside");
  writeFileSync(elsewhere, "keep");
  symlinkSync(elsewhere, join(state, installReportName));
  const run = vi.fn();
  expect(() => withInstallJournal(state, run)).toThrow("private regular file");
  expect(run).not.toHaveBeenCalled();
  expect(existsSync(join(state, installLockName))).toBe(false);
  expect(readFileSync(elsewhere, "utf8")).toBe("keep");
});

it("preserves an existing transaction lock", () => {
  mkdirSync(state, { mode: privateDirectoryMode });
  const lock = join(state, installLockName);
  writeFileSync(lock, "existing");
  const run = vi.fn();
  expect(() => withInstallJournal(state, run)).toThrow("EEXIST");
  expect(run).not.toHaveBeenCalled();
  expect(readFileSync(lock, "utf8")).toBe("existing");
});
