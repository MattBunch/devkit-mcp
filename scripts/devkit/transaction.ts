import { spawnSync } from "node:child_process";
import { realpathSync, statSync } from "node:fs";
import { dirname } from "node:path";
import type { Plan } from "@devkit/core";
import {
  commandLocale,
  commandOutputLimit,
  commandTimeoutMs,
  systemPath,
} from "./devkit.constants.ts";

export type Manager = "apt-get" | "dnf5";
export type Change = { package: string; version: string; source: string };

const destructive =
  /^(Remv |Purg |Removing\b|Erasing\b|Replacing\b|Downgrading\b|Reinstalling\b|Upgrading\b|Obsoleting\b)/i;

function unproven(): never {
  throw new Error(
    "Package manager preview did not prove an install-only transaction. Check the local repository cache and package database.",
  );
}

function sameChange(left: Change, right: Change) {
  return (
    left.package === right.package &&
    left.version === right.version &&
    left.source === right.source
  );
}

function parseAPT(lines: string[]) {
  let count: number | undefined;
  const installs: Change[] = [];
  const configure: Change[] = [];
  for (const line of lines) {
    const summary = line.match(
      /^([0-9]+) upgraded, ([0-9]+) newly installed, ([0-9]+) to remove and [0-9]+ not upgraded\.$/,
    );
    if (summary) {
      if (count !== undefined || summary[1] !== "0" || summary[3] !== "0") {
        unproven();
      }
      count = Number(summary[2]);
    }
    if (line.startsWith("Inst ") || line.startsWith("Conf ")) {
      const row = line.match(
        /^(Inst|Conf) ([a-z0-9][a-z0-9.+-]*(?::[a-z0-9-]+)?) \(([0-9][a-zA-Z0-9.+:~_\-]*) ([^)]+)\)$/,
      );
      if (!row) {
        unproven();
      }
      (row[1] === "Inst" ? installs : configure).push({
        package: row[2],
        version: row[3],
        source: row[4],
      });
    }
  }
  if (
    count !== installs.length ||
    configure.length !== installs.length ||
    new Set(installs.map((row) => row.package)).size !== installs.length ||
    installs.some((row) => !configure.some((item) => sameChange(item, row)))
  ) {
    unproven();
  }
  return installs;
}

function parseDNF(lines: string[]) {
  let state: "heading" | "rows" | "summary" = "heading";
  let count: number | undefined;
  let aborted = false;
  const rows: Change[] = [];
  for (const line of lines) {
    if (
      [
        "Installing:",
        "Installing dependencies:",
        "Installing weak dependencies:",
      ].includes(line)
    ) {
      if (state === "summary") {
        unproven();
      }
      state = "rows";
    } else if (line === "Transaction Summary:") {
      state = "summary";
    } else if (
      [
        "Operation aborted by the user.",
        "Operation aborted.",
        "Exiting on user command.",
      ].includes(line)
    ) {
      aborted = true;
    } else if (state === "summary") {
      const summary = line.match(/^Installing:\s+([0-9]+) packages?$/);
      if (summary) {
        if (count !== undefined) {
          unproven();
        }
        count = Number(summary[1]);
      }
    } else if (state === "rows" && line !== "") {
      const row = line.match(
        /^([A-Za-z0-9][A-Za-z0-9.+_-]*)\s+([a-zA-Z0-9_]+)\s+([0-9][A-Za-z0-9.:+_~\-]*)\s+([^\s]+)\s+[0-9.]+\s+(?:[kKMGT]i?B|B)$/,
      );
      if (!row) {
        unproven();
      }
      const name = row[1] + ":" + row[2];
      if (rows.some((item) => item.package === name)) {
        unproven();
      }
      rows.push({ package: name, version: row[3], source: row[4] });
    }
  }
  if (!aborted || count !== rows.length) {
    unproven();
  }
  return rows;
}

export function parseTransactionPreview(
  manager: Manager,
  code: number | null,
  output: string,
  requested: string[],
) {
  const lines = output.split("\n").map((line) => line.trim());
  if (
    lines.some((line) => destructive.test(line)) ||
    (manager === "apt-get" && code !== 0) ||
    (manager === "dnf5" && code !== 1)
  ) {
    unproven();
  }
  const changes = manager === "apt-get" ? parseAPT(lines) : parseDNF(lines);
  if (
    !changes.length ||
    requested.some(
      (name) =>
        !changes.some((change) => change.package.split(":")[0] === name),
    )
  ) {
    unproven();
  }
  return changes;
}

export function transaction(plan: Plan) {
  const names = [
    ...new Set(plan.operations.map(({ packageName }) => packageName)),
  ];
  if (names.some((name) => !/^[a-z0-9][a-z0-9.+-]{0,127}$/.test(name))) {
    throw new Error("Invalid distribution package mapping.");
  }
  if (plan.platform.distro === "fedora") {
    const args = [
      "--setopt=install_weak_deps=False",
      "--setopt=obsoletes=False",
      "--setopt=*.gpgcheck=True",
      "install",
      "--no-allow-downgrade",
      ...names,
    ];
    return {
      manager: "dnf5" as const,
      names,
      preview: ["--cacheonly", "--assumeno", ...args],
      apply: ["--setopt=metadata_expire=-1", ...args],
    };
  }
  if (plan.platform.distro !== "ubuntu" && plan.platform.distro !== "debian") {
    throw new Error("No trusted package manager for the target.");
  }
  const args = [
    "--no-remove",
    "--no-install-recommends",
    "-o",
    "APT::Get::AllowUnauthenticated=false",
    "install",
    ...names,
  ];
  return {
    manager: "apt-get" as const,
    names,
    preview: ["-s", ...args],
    apply: args,
  };
}

export function trustedSystemCommand(
  name: "sudo" | Manager | "rpm" | "dpkg-query",
) {
  const path = "/usr/bin/" + name;
  const realPath = realpathSync(path);
  const info = statSync(realPath);
  if (
    !["/usr/bin", "/usr/sbin"].includes(dirname(realPath)) ||
    !info.isFile() ||
    info.uid !== 0 ||
    info.mode & 0o022 ||
    !(info.mode & 0o111)
  ) {
    throw new Error("Expected a trusted root-owned system executable.");
  }
  return path;
}

export function controlledCommand(
  name: "sudo" | Manager | "rpm" | "dpkg-query",
  args: string[],
  interactive = false,
) {
  return spawnSync(trustedSystemCommand(name), args, {
    cwd: "/",
    env: {
      PATH: systemPath,
      LC_ALL: commandLocale,
      LANG: commandLocale,
      TERM: "dumb",
    },
    encoding: "utf8",
    maxBuffer: commandOutputLimit,
    ...(interactive
      ? { stdio: "inherit" as const }
      : { timeout: commandTimeoutMs }),
  });
}
