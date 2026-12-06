import { spawnSync } from "node:child_process";
import {
  accessSync,
  constants,
  existsSync,
  readFileSync,
  statSync,
} from "node:fs";
import { machine, release } from "node:os";
import {
  catalogue,
  detectDistribution,
  mappedDistros,
  platformSchema,
  type Inventory,
  type Platform,
  type Plan,
} from "@devkit/core";

import {
  commandLocale,
  commandOutputLimit,
  commandTimeoutMs,
  systemPath,
} from "./devkit.constants.ts";
function runCommand(
  file: string,
  args: string[],
  env: NodeJS.ProcessEnv,
  interactive = false,
) {
  return spawnSync(file, args, {
    env,
    cwd: "/",
    encoding: "utf8",
    maxBuffer: commandOutputLimit,
    ...(interactive
      ? { stdio: "inherit" as const }
      : { timeout: commandTimeoutMs }),
  });
}
export function command(file: string, args: string[], interactive = false) {
  return runCommand(
    file,
    args,
    { ...process.env, PATH: systemPath, LC_ALL: commandLocale },
    interactive,
  );
}

export function detect(confirmedWsl2: boolean): Platform {
  const fields = Object.fromEntries(
    readFileSync("/etc/os-release", "utf8")
      .split("\n")
      .map((line) =>
        line.match(/^(ID|VERSION_ID|NAME)=(?:"([^"]*)"|'([^']*)'|([^\s]+))$/),
      )
      .filter((line) => line !== null)
      .map(([, key, double, single, bare]) => [key, double ?? single ?? bare]),
  );
  const kernel = release();
  const arch = { x86_64: "x86_64", aarch64: "arm64" }[machine()] ?? "unknown";
  const wsl = /microsoft-standard/i.test(kernel)
    ? "wsl2"
    : /microsoft/i.test(kernel) || process.env.WSL_INTEROP
      ? confirmedWsl2
        ? "wsl2"
        : "unknown"
      : "none";
  if (confirmedWsl2 && wsl === "none") {
    throw new Error("No WSL evidence was detected.");
  }
  return platformSchema.parse({
    ...detectDistribution(fields.ID, fields.VERSION_ID, fields.NAME),
    arch,
    wsl,
    systemd: existsSync("/run/systemd/system") ? "present" : "absent",
    desktop:
      process.env.WAYLAND_DISPLAY || process.env.DISPLAY ? "present" : "absent",
  });
}
export function parseToolVersion(id: string, output: string) {
  const pattern =
    id === "java"
      ? /^javac\s+(\d+(?:\.\d+){1,3})(?:\s|$)/
      : /^v?(\d+(?:\.\d+){1,3})(?:\s|$)/;
  return output.trim().match(pattern)?.[1];
}

function findExecutable(name: string, path = process.env.PATH ?? "") {
  return path
    .split(":")
    .filter((entry) => entry.startsWith("/"))
    .map((directory) => `${directory}/${name}`)
    .find((candidate) => {
      try {
        if (!statSync(candidate).isFile()) {
          return false;
        }
        accessSync(candidate, constants.X_OK);
        return true;
      } catch {
        return false;
      }
    });
}

export function inspect(platform: Platform): Inventory {
  const { distro } = platform;
  const mapped = mappedDistros.some((id) => id === distro);
  return catalogue.flatMap((definition) => {
    const pkg =
      mapped && distro !== "unknown" ? definition.packages[distro] : undefined;
    const executable =
      (distro === "unknown" ? undefined : definition.binaries?.[distro]) ??
      definition.executable;
    if (pkg) {
      const query =
        distro === "fedora"
          ? command("rpm", ["-q", "--qf", "%{VERSION}-%{RELEASE}", pkg])
          : distro === "arch"
            ? command("pacman", ["-Q", pkg])
            : command("dpkg-query", ["-W", "-f=${Status} ${Version}", pkg]);
      const output = query.stdout?.trim();
      const version =
        distro === "fedora"
          ? output
          : distro === "arch"
            ? output?.split(" ")[1]
            : output?.match(/^install ok installed (\S+)$/)?.[1];
      if (
        query.status === 0 &&
        version &&
        /^v?\d[\w.+~:-]{0,62}$/.test(version)
      ) {
        return [{ id: definition.id, version }];
      }
    }
    if (executable && (!pkg || definition.major)) {
      const program = findExecutable(executable);
      if (program) {
        if (!definition.major) {
          return [{ id: definition.id }];
        }
        const query = runCommand(program, ["--version"], {
          ...process.env,
          LC_ALL: commandLocale,
        });
        const version =
          query.status === 0
            ? parseToolVersion(definition.id, query.stdout ?? "")
            : undefined;
        return [{ id: definition.id, ...(version ? { version } : {}) }];
      }
    }
    return [];
  });
}

export function transaction(plan: Plan) {
  const packages = [
    ...new Set(plan.operations.map(({ packageName }) => packageName)),
  ];
  if (packages.some((name) => !/^[a-z0-9][a-z0-9.+-]+$/i.test(name))) {
    throw new Error("Invalid distribution package mapping.");
  }
  return plan.platform.distro === "fedora"
    ? {
        manager: "dnf",
        preview: ["--cacheonly", "--assumeno", "install", ...packages],
        apply: ["--setopt=metadata_expire=-1", "install", ...packages],
      }
    : {
        manager: "apt-get",
        preview: ["-s", "--no-remove", "install", ...packages],
        apply: ["--no-remove", "install", ...packages],
      };
}

export function verify(plan: Plan) {
  return plan.items.map((item) => {
    const found =
      !!item.executable &&
      !!findExecutable(
        item.executable,
        item.packageName ? systemPath : undefined,
      );
    const available =
      item.state === "satisfied" && (!item.executable || found || !!item.major);
    return {
      id: item.id,
      status: item.reason
        ? "blocked"
        : available
          ? "verified"
          : item.strategy === "manual"
            ? "manual"
            : "missing",
    };
  });
}
