import { createHash } from "node:crypto";
import { copyFile, mkdir, readFile, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { build } from "esbuild";

const directory = "dist/devkit";
await mkdir(directory, { recursive: true });
await build({
  entryPoints: ["scripts/devkit/cli.ts"],
  outfile: `${directory}/devkit.mjs`,
  platform: "node",
  target: "node24",
  format: "esm",
  bundle: true,
});
await copyFile("scripts/devkit/bootstrap.sh", `${directory}/bootstrap.sh`);
await copyFile("docs/devkit/LICENSE", `${directory}/LICENSE`);
const requireFromCore = createRequire(
  new URL("../../packages/devkit/package.json", import.meta.url),
);
const zodDirectory = dirname(requireFromCore.resolve("zod/package.json"));
await copyFile(join(zodDirectory, "LICENSE"), `${directory}/ZOD-LICENSE`);
const sums = await Promise.all(
  ["devkit.mjs", "bootstrap.sh", "LICENSE", "ZOD-LICENSE"].map(async (name) => {
    const digest = createHash("sha256")
      .update(await readFile(`${directory}/${name}`))
      .digest("hex");
    return `${digest}  ${name}`;
  }),
);
await writeFile(`${directory}/SHA256SUMS`, sums.join("\n") + "\n");
