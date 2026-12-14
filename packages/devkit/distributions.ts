import { distributions, mappedDistros } from "./data/catalogue.generated.ts";

export {
  distributions,
  installableDistros,
  mappedDistros,
  releases,
} from "./data/catalogue.generated.ts";

type VersionMode = "fixed" | "rolling" | "mixed" | "unspecified";

export const planningTargets = distributions
  .filter((target) => "versionMode" in target)
  .map(({ automatic, ...target }) => target);

export type Distro = (typeof distributions)[number]["id"];
export const distros = distributions.map(({ id }) => id);

export function distributionFor(id: string) {
  return distributions.find((target) => target.id === id);
}

export const numericVersion = /^\d{1,4}(?:\.\d{1,3}){0,2}$/;

export function planningVersionAllowed(mode: VersionMode, version: string) {
  if (mode === "rolling" || mode === "unspecified") {
    return version === (mode === "rolling" ? "rolling" : "unknown");
  }
  return (
    version === "unknown" ||
    numericVersion.test(version) ||
    (mode === "mixed" && version === "rolling")
  );
}

export function detectDistribution(
  id: string | undefined,
  version: string | undefined,
  name: string | undefined,
) {
  const mapped = mappedDistros.find((distro) => distro === id);
  if (mapped) {
    return {
      distro: mapped,
      version: mapped === "arch" ? "rolling" : (version ?? "unknown"),
    };
  }
  const target =
    id &&
    planningTargets.find(
      (entry) =>
        entry.osReleaseId === id &&
        (entry.id !== "centos-stream" || name === "CentOS Stream"),
    );
  if (!target) {
    return { distro: "other", version: "unknown" } as const;
  }
  const release =
    target.versionMode === "rolling" ? "rolling" : (version ?? "unknown");
  return {
    distro: target.id,
    version: planningVersionAllowed(target.versionMode, release)
      ? release
      : "unknown",
  };
}
