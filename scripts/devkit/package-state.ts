import type { Platform } from "@devkit/core";
import { controlledCommand } from "./transaction.ts";

function unavailable(): never {
  throw new Error(
    "Package inventory is incomplete. Check the local package database before applying.",
  );
}

// Query once so a failed per-package lookup cannot masquerade as absence.
export function packageSnapshot(platform: Platform) {
  const query =
    platform.distro === "fedora"
      ? controlledCommand("rpm", [
          "--noplugins",
          "-qa",
          "--qf",
          "%{NAME}\\t%{VERSION}-%{RELEASE}\\t%{ARCH}\\n",
        ])
      : controlledCommand("dpkg-query", [
          "-W",
          "-f=${Package}\\t${Version}\\t${Architecture}\\t${Status}\\n",
        ]);
  if (query.error || query.status !== 0 || query.stderr || !query.stdout) {
    unavailable();
  }
  return parseSnapshot(platform, query.stdout);
}

export function parseSnapshot(platform: Platform, text: string) {
  const rpm = platform.distro === "fedora";
  const arch = rpm
    ? platform.arch === "arm64"
      ? "aarch64"
      : "x86_64"
    : platform.arch === "arm64"
      ? "arm64"
      : "amd64";
  const packages = new Map<string, string>();
  for (const row of text.trimEnd().split("\n")) {
    const fields = row.split("\t");
    const [name, version, target, status] = fields;
    if (fields.length !== (rpm ? 3 : 4) || !name) {
      unavailable();
    }
    if (!rpm) {
      if (/^\w+ ok (config-files|not-installed)$/.test(status)) {
        continue;
      }
      if (!/^\w+ ok installed$/.test(status)) {
        unavailable();
      }
    }
    if (!target || !version) {
      unavailable();
    }
    if (target === arch || target === (rpm ? "noarch" : "all")) {
      packages.set(name, packages.has(name) ? "" : version);
    }
  }
  if (!packages.size) {
    unavailable();
  }
  return packages;
}
