import {
  appendFileSync,
  closeSync,
  constants,
  fstatSync,
  fsyncSync,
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

function openPrivateReport(path: string) {
  let fd: number;
  try {
    fd = openSync(
      path,
      constants.O_WRONLY |
        constants.O_CREAT |
        constants.O_APPEND |
        constants.O_NOFOLLOW |
        constants.O_NONBLOCK,
      privateFileMode,
    );
  } catch {
    throw new Error("DevKit report must be a private regular file.");
  }
  try {
    const stat = fstatSync(fd);
    if (
      !stat.isFile() ||
      stat.nlink !== 1 ||
      stat.uid !== process.getuid?.() ||
      (stat.mode & 0o777) !== privateFileMode
    ) {
      throw new Error("DevKit report must be a private regular file.");
    }
    return fd;
  } catch (error) {
    closeSync(fd);
    throw error;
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
    const report = openPrivateReport(join(directory, installReportName));
    try {
      run((entry) => {
        appendFileSync(report, JSON.stringify(entry) + "\n");
        fsyncSync(report);
      });
    } finally {
      closeSync(report);
    }
  } finally {
    closeSync(fd);
    unlinkSync(lock);
  }
}
