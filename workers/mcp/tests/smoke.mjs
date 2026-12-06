import assert from "node:assert/strict";
import { parseArgs } from "node:util";
import { maxRequest, mcpPaths } from "../src/mcp.constants.ts";

const { positionals, values } = parseArgs({
  options: { "public-paths": { type: "boolean" } },
  allowPositionals: true,
});
assert.ok(positionals.length <= 1, "Provide at most one Worker base URL");
const base = positionals[0] ?? "http://127.0.0.1:8789";
const paths = values["public-paths"] ? mcpPaths.public : mcpPaths.legacy;
const health = await fetch(new URL(paths.health, base), {
  signal: AbortSignal.timeout(15_000),
});
assert.equal(health.status, 200);
assert.equal((await health.json()).status, "ok");
const endpoint = new URL(paths.endpoint, base);
const transport = {
  "Content-Type": "application/json",
  Accept: "application/json, text/event-stream",
};
let id = 0;
async function rpc(method, params, headers = {}) {
  const response = await fetch(endpoint, {
    method: "POST",
    signal: AbortSignal.timeout(15_000),
    headers: { ...transport, ...headers },
    body: JSON.stringify({ jsonrpc: "2.0", id: ++id, method, params }),
  });
  assert.equal(response.status, 200, await response.clone().text());
  return response.headers.get("content-type")?.includes("text/event-stream")
    ? JSON.parse(
        (await response.text())
          .split("\n")
          .find((line) => line.startsWith("data: "))
          .slice(6),
      )
    : response.json();
}
const initialized = await rpc("initialize", {
  protocolVersion: "2025-11-25",
  capabilities: {},
  clientInfo: { name: "devkit-smoke", version: "1.0.0" },
});
const legacy = { "MCP-Protocol-Version": initialized.result.protocolVersion };
const tools = await rpc("tools/list", {}, legacy);
assert.equal(tools.result.tools.length, 7);
const argumentsForPlan = {
  profile: "minimal",
  platform: { distro: "fedora", version: "44", arch: "x86_64", wsl: "none" },
  inventory: [{ id: "git", version: "2.43" }],
};
const plan = await rpc(
  "tools/call",
  { name: "setup_dev_environment", arguments: argumentsForPlan },
  legacy,
);
assert.equal(plan.result.structuredContent.operations.length, 5);
const { inventory, ...selection } = argumentsForPlan;
const calls = [
  ["list_environment_profiles", {}, "profiles"],
  ["get_package_manifest", selection, "items"],
  ["get_configuration_modules", { platform: selection.platform }, "modules"],
  ["get_environment_diff", { ...selection, inventory }, "differences"],
  ["get_verification_plan", selection, "checks"],
  ["get_upgrade_plan", { ...selection, inventory }, "candidates"],
];
for (const [name, args, key] of calls) {
  const reply = await rpc("tools/call", { name, arguments: args }, legacy);
  assert.ok(Array.isArray(reply.result.structuredContent[key]), name);
  assert.equal(
    reply.result.structuredContent.digest,
    plan.result.structuredContent.digest,
  );
}
const manifest = await rpc(
  "resources/read",
  { uri: "devkit://manifests/current" },
  legacy,
);
assert.equal(
  JSON.parse(manifest.result.contents[0].text).digest,
  plan.result.structuredContent.digest,
);
const resources = (await rpc("resources/list", {}, legacy)).result.resources;
assert.equal(
  resources.filter(({ uri }) => uri.startsWith("devkit://platforms/")).length,
  38,
);
for (const [distro, version] of [
  ["nixos", "25.11"],
  ["gentoo", "rolling"],
  ["alpine", "3.23.1"],
  ["other", "unknown"],
]) {
  const args = {
    ...argumentsForPlan,
    platform: { ...argumentsForPlan.platform, distro, version },
  };
  const reply = await rpc(
    "tools/call",
    { name: "setup_dev_environment", arguments: args },
    legacy,
  );
  assert.equal(reply.result.structuredContent.compatibility, "preview", distro);
  assert.deepEqual(reply.result.structuredContent.operations, []);
  const resource = await rpc(
    "resources/read",
    { uri: `devkit://platforms/${distro}` },
    legacy,
  );
  assert.equal(
    JSON.parse(resource.result.contents[0].text).data.distro,
    distro,
  );
}
const bootstrap = await rpc("prompts/get", { name: "bootstrap" }, legacy);
assert.match(bootstrap.result.messages[0].content.text, /devkit doctor/);

assert.equal((await rpc("prompts/list", {}, legacy)).result.prompts.length, 6);
const modernVersion = "2026-07-28";
const modernMeta = {
  "io.modelcontextprotocol/protocolVersion": modernVersion,
  "io.modelcontextprotocol/clientCapabilities": {},
  "io.modelcontextprotocol/clientInfo": {
    name: "devkit-smoke",
    version: "1.0.0",
  },
};
const modernTools = await rpc(
  "tools/list",
  { _meta: modernMeta },
  {
    "MCP-Protocol-Version": modernVersion,
    "Mcp-Method": "tools/list",
  },
);
assert.equal(modernTools.result.tools.length, 7);
const modernPlan = await rpc(
  "tools/call",
  {
    _meta: modernMeta,
    name: "setup_dev_environment",
    arguments: argumentsForPlan,
  },
  {
    "MCP-Protocol-Version": modernVersion,
    "Mcp-Method": "tools/call",
    "Mcp-Name": "setup_dev_environment",
  },
);
assert.deepEqual(
  modernPlan.result.structuredContent,
  plan.result.structuredContent,
);
const rejected = await fetch(endpoint, {
  method: "POST",
  headers: { ...transport, Origin: "https://example.org" },
  body: "{}",
});
assert.equal(rejected.status, 403);
const oversized = await fetch(endpoint, {
  method: "POST",
  headers: transport,
  body: "x".repeat(maxRequest + 1),
});
assert.equal(oversized.status, 413);
console.log(
  "Health, both revisions, all seven tools, resource and prompt reads, origin and size checks passed.",
);
