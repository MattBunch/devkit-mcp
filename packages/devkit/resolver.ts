import { distributionFor } from "./distributions.ts";
import { catalogue, manifestVersion, modules, profiles } from "./catalogue.ts";
import { platformStatus } from "./platform.ts";
import type { Inventory, PlanInput } from "./schemas.ts";

const catalogueById = new Map(catalogue.map((item) => [item.id, item]));

function orderPackages(
  selected: ReadonlySet<string>,
  excluded: ReadonlySet<string>,
) {
  const ordered = new Set<string>();
  function visit(packageId: string) {
    const definition = catalogueById.get(packageId);
    if (!definition || excluded.has(packageId) || ordered.has(packageId)) {
      return;
    }
    for (const dependency of definition.dependencies) {
      visit(dependency);
    }
    ordered.add(packageId);
  }
  for (const packageId of [...selected].sort()) {
    visit(packageId);
  }
  return ordered;
}

function packageState(
  installed: Inventory[number] | undefined,
  expectedMajor: number | undefined,
  hasInventory: boolean,
) {
  if (!installed) {
    return hasInventory ? "missing" : "unknown";
  }
  if (!expectedMajor) {
    return "satisfied";
  }
  const major = installed.version?.match(/^v?(\d+)(?:\.|$)/)?.[1];
  if (!major) {
    return "unknown";
  }
  return Number(major) === expectedMajor ? "satisfied" : "mismatch";
}

export function resolve(input: PlanInput) {
  const { platform, profile, inventory } = input;
  const compatibility =
    profile === "wsl" && platform.wsl !== "wsl2"
      ? "unsupported"
      : platformStatus(platform);
  const excluded = new Set(input.exclude);
  const selected = new Set(
    [...profiles[profile].packages, ...(input.include ?? [])].filter(
      (item) => !excluded.has(item),
    ),
  );
  const observed = new Map(inventory?.map((item) => [item.id, item]));
  const ordered = orderPackages(selected, excluded);
  const candidates = [...ordered].map((packageId) => {
    const definition = catalogueById.get(packageId)!;
    const distro = platform.distro;
    const packageName =
      distro === "unknown" ? undefined : definition.packages[distro];
    const executable =
      (distro === "unknown" ? undefined : definition.binaries?.[distro]) ??
      definition.executable;
    const installed = observed.get(packageId);
    const state = packageState(
      installed,
      definition.major,
      inventory !== undefined,
    );
    const reason =
      compatibility === "unsupported"
        ? "unsupported-platform"
        : definition.dependencies.some((dependency) => excluded.has(dependency))
          ? "excluded-dependency"
          : definition.conflicts?.some(
                (conflict) => ordered.has(conflict) || observed.has(conflict),
              )
            ? "conflicting-tool"
            : definition.nativeOnly && platform.wsl !== "none"
              ? "native-linux-only"
              : definition.desktop && platform.desktop !== "present"
                ? "desktop-required"
                : undefined;
    const strategy = reason
      ? "blocked"
      : packageName && compatibility === "eligible"
        ? "native"
        : "manual";
    return {
      ...definition,
      executable,
      packageName,
      state,
      reason,
      strategy,
      version: installed?.version,
      privilege: strategy === "native" ? "administrator" : "none",
      source:
        strategy === "native"
          ? "Signed distribution repository"
          : definition.source,
    };
  });
  const itemsById = new Map<string, (typeof candidates)[number]>();
  const items = candidates.map((item) => {
    const blocked =
      !item.reason &&
      item.dependencies.some((dependency) => itemsById.get(dependency)?.reason);
    const resolved = blocked
      ? {
          ...item,
          reason: "blocked-dependency",
          strategy: "blocked",
          privilege: "none",
        }
      : item;
    itemsById.set(item.id, resolved);
    return resolved;
  });
  const configuration = modules.filter((module) =>
    items.some((item) => item.configuration === module.id && !item.reason),
  );
  const operations = items
    .filter((item) => item.strategy === "native" && item.state === "missing")
    .map((item) => ({
      kind: "native-install" as const,
      id: item.id,
      packageName: item.packageName!,
      privilege: "administrator" as const,
    }));
  const checks = items
    .filter((item) => !item.reason)
    .map((item) => ({
      id: item.id,
      kind: item.executable
        ? "executable"
        : item.packageName
          ? "native-package"
          : "manual",
      expected: item.executable || item.packageName || item.name,
    }));
  const target = distributionFor(platform.distro);
  const warnings = [
    ...(compatibility === "eligible"
      ? []
      : [`Platform status: ${compatibility}`]),
    ...(compatibility === "preview"
      ? [
          target?.guide
            ? `Planning only. Consult the official guide at ${target.guide}.`
            : "Planning only. Check package availability and installation steps in your distribution documentation.",
        ]
      : []),
    ...(inventory
      ? []
      : ["Installed tools are unknown until local inspection."]),
    ...items
      .filter((item) => item.reason)
      .map((item) => `${item.id}: ${item.reason}`),
  ];
  return {
    manifestVersion,
    profile,
    platform,
    compatibility,
    items,
    operations,
    checks,
    configuration,
    warnings,
    prerequisites: operations.length
      ? [
          "Supported package manager",
          "Approved administrator access",
          "Available signed distribution repositories",
        ]
      : [],
    limitations: [
      "Repository availability is verified locally.",
      "Manual modules are never applied by the resolver.",
    ],
  };
}

export type Plan = ReturnType<typeof resolve>;
