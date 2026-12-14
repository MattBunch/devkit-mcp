import {
  chmodSync,
  mkdtempSync,
  mkdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { resolve } from "@devkit/core";
import { systemPath } from "./devkit.constants.ts";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  command,
  inspect,
  parseToolVersion,
  transaction,
  verify,
} from "./local.ts";

const fedora = {
  distro: "fedora",
  version: "44",
  arch: "x86_64",
  wsl: "none",
} as const;
const minimal = {
  profile: "minimal",
  platform: fedora,
  inventory: [],
} as const;
const planFor = () => resolve({ ...minimal, inventory: [] });

describe("native transaction construction", () => {
  it("constructs exact DNF preview and apply arguments and deduplicates packages in order", () => {
    const plan = planFor();
    plan.operations = [
      plan.operations[1],
      plan.operations[0],
      plan.operations[1],
    ];
    expect(transaction(plan)).toEqual({
      manager: "dnf5",
      names: ["fd-find", "curl"],
      preview: [
        "--cacheonly",
        "--assumeno",
        "--setopt=install_weak_deps=False",
        "--setopt=obsoletes=False",
        "--setopt=*.gpgcheck=True",
        "install",
        "--no-allow-downgrade",
        "fd-find",
        "curl",
      ],
      apply: [
        "--setopt=metadata_expire=-1",
        "--setopt=install_weak_deps=False",
        "--setopt=obsoletes=False",
        "--setopt=*.gpgcheck=True",
        "install",
        "--no-allow-downgrade",
        "fd-find",
        "curl",
      ],
    });
  });

  it.each(["ubuntu", "debian"] as const)(
    "constructs exact APT commands for %s",
    (distro) => {
      const plan = planFor();
      plan.platform = { ...plan.platform, distro };
      plan.operations = [plan.operations[0]];
      expect(transaction(plan)).toEqual({
        manager: "apt-get",
        names: ["curl"],
        preview: [
          "-s",
          "--no-remove",
          "--no-install-recommends",
          "-o",
          "APT::Get::AllowUnauthenticated=false",
          "install",
          "curl",
        ],
        apply: [
          "--no-remove",
          "--no-install-recommends",
          "-o",
          "APT::Get::AllowUnauthenticated=false",
          "install",
          "curl",
        ],
      });
    },
  );

  it.each(["--assumeyes", "a b", "a/b", "a;echo", "a\nnew-package"])(
    "rejects invalid package name %j",
    (packageName) => {
      const plan = planFor();
      plan.operations = [{ ...plan.operations[0], packageName }];
      expect(() => transaction(plan)).toThrow(
        "Invalid distribution package mapping",
      );
    },
  );
});

describe("local inventory", () => {
  it("parses javac and preserves plain runtime version formats", () => {
    expect(parseToolVersion("java", "javac 21.0.2\n")).toBe("21.0.2");
    expect(parseToolVersion("java", "javac 25.0.2")).toBe("25.0.2");
    expect(parseToolVersion("java", "unknown javac output")).toBeUndefined();
    expect(parseToolVersion("node", "v24.1.0")).toBe("24.1.0");
    expect(parseToolVersion("pnpm", "11.20.0")).toBe("11.20.0");
    expect(parseToolVersion("dotnet", "10.0.100")).toBe("10.0.100");
  });

  const dirs: string[] = [];
  afterEach(() => {
    vi.unstubAllEnvs();
    for (const directory of dirs.splice(0)) {
      rmSync(directory, { recursive: true, force: true });
    }
  });

  function fixture() {
    const directory = mkdtempSync(join(tmpdir(), "devkit-inventory-"));
    dirs.push(directory);
    vi.stubEnv("PATH", directory);
    return directory;
  }

  it.each([
    ["21.0.2", "satisfied"],
    ["25.0.2", "mismatch"],
  ])("passes javac %s through to the resolver", (version, state) => {
    const directory = fixture();
    writeFileSync(
      join(directory, "javac"),
      `#!/bin/sh\nprintf '%s\\n' 'javac ${version}'\n`,
      { mode: 0o700 },
    );
    const inventory = inspect({ ...fedora, distro: "unknown" });
    const plan = resolve({
      profile: "custom",
      platform: fedora,
      include: ["java"],
      inventory,
    });
    expect(inventory).toContainEqual({ id: "java", version });
    expect(plan.items[0].state).toBe(state);
  });

  it.each([
    ["11.20.0", "satisfied"],
    ["10.0.0", "mismatch"],
  ])(
    "detects pnpm %s when its launcher requires Node on the user PATH",
    (version, state) => {
      const directory = fixture();
      writeFileSync(
        join(directory, "node"),
        `#!/bin/sh\nif [ "$1" = "--version" ]; then printf 'v24.1.0\n'; else printf '${version}\n'; fi\n`,
        { mode: 0o700 },
      );
      writeFileSync(join(directory, "pnpm"), "#!/usr/bin/env node\n", {
        mode: 0o700,
      });
      const inventory = inspect({ ...fedora, distro: "unknown" });
      expect(inventory).toContainEqual({ id: "pnpm", version });
      const plan = resolve({
        profile: "custom",
        platform: fedora,
        include: ["pnpm"],
        inventory,
      });
      expect(plan.items.find(({ id }) => id === "pnpm")?.state).toBe(state);
    },
  );

  it("keeps the command runner on system PATH", () => {
    const directory = fixture();
    writeFileSync(
      join(directory, "devkit-user-fixture"),
      "#!/bin/sh\nexit 0\n",
      { mode: 0o700 },
    );
    expect(command("devkit-user-fixture", []).error).toMatchObject({
      code: "ENOENT",
    });
    expect(command("printenv", ["PATH"]).stdout?.trim()).toBe(systemPath);
  });

  it("detects manual Docker without executing it and blocks Podman", () => {
    const directory = fixture();
    const docker = join(directory, "docker");
    writeFileSync(
      docker,
      "This file is deliberately not an executable program.",
    );
    mkdirSync(join(directory, "ghostty"));
    expect(inspect({ ...fedora, distro: "unknown" })).not.toContainEqual({
      id: "docker",
    });
    chmodSync(docker, 0o700);
    const inventory = inspect({ ...fedora, distro: "unknown" });
    expect(inventory).toEqual([{ id: "docker" }]);
    const plan = resolve({
      profile: "custom",
      platform: fedora,
      include: ["podman"],
      inventory,
    });
    expect(plan.operations).toEqual([]);
    expect(plan.items[0].reason).toBe("conflicting-tool");
    const installed = resolve({
      profile: "custom",
      platform: fedora,
      include: ["docker"],
      inventory,
    });
    expect(verify(installed)).toEqual([{ id: "docker", status: "verified" }]);
  });
});
