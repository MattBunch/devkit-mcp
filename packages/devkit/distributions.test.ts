import { describe, expect, it } from "vitest";
import { apply } from "../../scripts/devkit/apply.ts";
import {
  detectDistribution,
  distributions,
  platformStatus,
  portable,
  portableSchema,
  releases,
  resolve,
  selectionSchema,
} from "./index.ts";

describe("distribution registry", () => {
  it("exports every target while restricting automatic operations to the allowlist", async () => {
    expect(new Set(distributions.map(({ id }) => id)).size).toBe(38);
    for (const target of distributions) {
      const input = selectionSchema.parse({
        profile: "minimal",
        platform: {
          distro: target.id,
          version:
            "releases" in target
              ? target.releases[0]
              : target.versionMode === "rolling"
                ? "rolling"
                : "unknown",
          arch: "x86_64",
          wsl: "none",
        },
      });
      const plan = resolve({ ...input, inventory: [] });
      expect(plan.items.length).toBeGreaterThan(0);
      expect(plan.compatibility).toBe(
        target.automatic ? "eligible" : "preview",
      );
      expect(plan.operations.length > 0).toBe(target.automatic);
      expect(portableSchema.parse(await portable(input))).toMatchObject(input);
    }
  });

  it("keeps the existing release, architecture and WSL eligibility rules", () => {
    for (const distro of ["fedora", "ubuntu", "debian"] as const) {
      for (const version of releases[distro]) {
        for (const arch of ["x86_64", "arm64"] as const) {
          expect(platformStatus({ distro, version, arch, wsl: "none" })).toBe(
            "eligible",
          );
          expect(platformStatus({ distro, version, arch, wsl: "wsl2" })).toBe(
            distro === "fedora" ? "unsupported" : "eligible",
          );
        }
      }
    }
    expect(
      platformStatus({
        distro: "fedora",
        version: "unknown",
        arch: "x86_64",
        wsl: "none",
      }),
    ).toBe("unsupported");
    expect(
      platformStatus({
        distro: "gentoo",
        version: "12",
        arch: "x86_64",
        wsl: "none",
      }),
    ).toBe("unsupported");
    expect(
      platformStatus({
        distro: "alpine",
        version: "3.23.1",
        arch: "arm64",
        wsl: "none",
      }),
    ).toBe("preview");
  });

  it("uses explicit distro IDs and falls back when CentOS Stream cannot be confirmed", () => {
    expect(detectDistribution("nixos", "25.11", "NixOS")).toEqual({
      distro: "nixos",
      version: "25.11",
    });
    expect(detectDistribution("gentoo", undefined, "Gentoo")).toEqual({
      distro: "gentoo",
      version: "rolling",
    });
    expect(detectDistribution("centos", "10", "CentOS Stream")).toEqual({
      distro: "centos-stream",
      version: "10",
    });
    expect(detectDistribution("centos", "7", "CentOS Linux")).toEqual({
      distro: "other",
      version: "unknown",
    });
  });

  it("refuses to apply planning-only manifests before reaching installation", async () => {
    const selection = selectionSchema.parse({
      profile: "minimal",
      platform: {
        distro: "nixos",
        version: "unknown",
        arch: "x86_64",
        wsl: "none",
      },
    });
    const plan = resolve({ ...selection, inventory: [] });
    await expect(apply(plan, selection)).rejects.toThrow("planning-only");
  });
});
