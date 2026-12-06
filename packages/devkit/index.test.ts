import { describe, expect, it } from "vitest";
import {
  catalogue,
  inventorySchema,
  planSchema,
  portable,
  portableSchema,
  profiles,
  resolve,
} from "./index.ts";

const platform = {
  distro: "ubuntu",
  version: "24.04",
  arch: "x86_64",
  wsl: "none",
} as const;
describe("DevKit catalogue and resolver", () => {
  it("has unique package IDs, acyclic requirements and valid profile references", () => {
    const byId = new Map(catalogue.map((item) => [item.id, item]));
    expect(byId.size).toBe(catalogue.length);
    function visit(id: string, ancestors: string[]) {
      expect(ancestors).not.toContain(id);
      const item = byId.get(id);
      expect(item).toBeDefined();
      for (const dependency of item?.dependencies ?? []) {
        visit(dependency, [...ancestors, id]);
      }
    }
    for (const id of [
      ...byId.keys(),
      ...Object.values(profiles).flatMap((profile) => profile.packages),
    ]) {
      visit(id, []);
    }
  });
  it("resolves distro-specific binaries and plans only missing packages", () => {
    const plan = resolve({
      profile: "minimal",
      platform,
      inventory: [{ id: "git", version: "2.43.0" }],
    });
    expect(plan.items.find(({ id }) => id === "fd")).toMatchObject({
      executable: "fdfind",
      packageName: "fd-find",
    });
    expect(plan.operations.map(({ id }) => id)).toEqual([
      "curl",
      "fd",
      "jq",
      "ripgrep",
      "rsync",
    ]);
    expect(resolve({ profile: "minimal", platform }).operations).toEqual([]);
  });
  it("orders dependencies, respects exclusions and flags conflicting engines", () => {
    const plan = resolve({
      profile: "custom",
      platform,
      include: ["pnpm", "docker", "podman"],
      inventory: [{ id: "node", version: "22.5.1" }],
    });
    expect(plan.items.map(({ id }) => id)).toEqual([
      "docker",
      "node",
      "pnpm",
      "podman",
    ]);
    expect(plan.items.map(({ reason }) => reason)).toEqual([
      "conflicting-tool",
      undefined,
      undefined,
      "conflicting-tool",
    ]);
    expect(plan.items[1].state).toBe("mismatch");
    expect(
      resolve({
        profile: "custom",
        platform,
        include: ["pnpm"],
        exclude: ["node"],
      }).items[0].reason,
    ).toBe("excluded-dependency");
  });
  it("separates Arch planning and unknown targets from install operations", () => {
    const arch = { ...platform, distro: "arch", version: "rolling" } as const;
    expect(
      resolve({ profile: "minimal", platform: arch, inventory: [] }),
    ).toMatchObject({ compatibility: "preview", operations: [] });
    expect(resolve({ profile: "wsl", platform, inventory: [] })).toMatchObject({
      compatibility: "unsupported",
      operations: [],
    });
  });
  it("rejects injected or duplicate catalogue and inventory values", () => {
    expect(
      planSchema.safeParse({
        profile: "minimal",
        platform,
        include: ["git; echo bad"],
      }).success,
    ).toBe(false);
    expect(
      planSchema.safeParse({
        profile: "minimal",
        platform: { ...platform, hostname: "private" },
      }).success,
    ).toBe(false);
    expect(
      inventorySchema.safeParse([{ id: "git" }, { id: "git" }]).success,
    ).toBe(false);
    expect(
      inventorySchema.safeParse([{ id: "git", version: "/home/private" }])
        .success,
    ).toBe(false);
  });
  it("exports the same portable manifest across calls", async () => {
    const selection = { profile: "minimal", platform } as const;
    const saved = await portable(selection);
    expect(portableSchema.parse(saved)).toEqual(await portable(selection));
  });
});
