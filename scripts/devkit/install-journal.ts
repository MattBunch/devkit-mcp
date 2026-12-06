import {
  appendFileSync,
  closeSync,
  fchmodSync,
  lstatSync,
  mkdirSync,
  openSync,
  unlinkSync,
} from "node:fs";
import { join } from "node:path";
import {
  installLockName,
  installReportName,
  privateDirectoryMode,
  privateFileMode,
} from "./devkit.constants.ts";

function isAlreadyPresent(error: unknown) {
  return (error as NodeJS.ErrnoException).code === "EEXIST";
}

function ensurePrivateDirectory(directory: string) {
  try {
    mkdirSync(directory, { mode: privateDirectoryMode });
  } catch (error) {
    if (!isAlreadyPresent(error)) {
      throw error;
    }
  }
  const stat = lstatSync(directory);
  if (
    !stat.isDirectory() ||
    stat.uid !== process.getuid?.() ||
    stat.mode & 0o077
  ) {
    throw new Error(
      "DevKit state directory must be privately owned and have mode 0700.",
    );
  }
}

function ensurePrivateReport(path: string) {
  try {
    closeSync(openSync(path, "ax", privateFileMode));
  } catch (error) {
    if (!isAlreadyPresent(error)) {
      throw error;
    }
  }
  const stat = lstatSync(path);
  if (
    !stat.isFile() ||
    stat.nlink !== 1 ||
    stat.uid !== process.getuid?.() ||
    stat.mode & 0o077
  ) {
    throw new Error("DevKit report must be a private regular file.");
  }
}

export function withInstallJournal(
  directory: string,
  run: (append: (entry: object) => void) => void,
) {
  ensurePrivateDirectory(directory);
  const lock = join(directory, installLockName);
  const fd = openSync(lock, "wx", privateFileMode);
  try {
    fchmodSync(fd, privateFileMode);
    const report = join(directory, installReportName);
    ensurePrivateReport(report);
    run((entry) => appendFileSync(report, JSON.stringify(entry) + "\n"));
  } finally {
    closeSync(fd);
    unlinkSync(lock);
  }
}
