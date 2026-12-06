import { distributionFor, planningVersionAllowed } from "./distributions.ts";
import type { Platform } from "./schemas.ts";

export function platformStatus(platform: Platform) {
  const { distro, version, arch, wsl } = platform;
  const target = distributionFor(distro);
  if (
    !target ||
    arch === "unknown" ||
    wsl === "unknown" ||
    wsl === "wsl1" ||
    (wsl === "wsl2" && distro !== "ubuntu" && distro !== "debian") ||
    (distro === "arch" && arch !== "x86_64")
  ) {
    return "unsupported" as const;
  }
  if ("versionMode" in target) {
    return planningVersionAllowed(target.versionMode, version)
      ? ("preview" as const)
      : ("unsupported" as const);
  }
  if (!(target.releases as readonly string[]).includes(version)) {
    return "unsupported" as const;
  }
  return target.automatic ? ("eligible" as const) : ("preview" as const);
}
