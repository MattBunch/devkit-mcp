import { createMcpHandler, McpServer } from "@modelcontextprotocol/server";
import { expect, it, vi } from "vitest";
import { z } from "zod";
import { createServer } from "../src/server.ts";
import { cacheSchema } from "../src/tools/schemas.ts";

it("reuses immutable default conversions and retains Zod refinements", async () => {
  const original = z.strictObject({
    id: z.string().refine((value) => value === "git", "Unknown ID"),
  })["~standard"];
  const input = vi.fn(original.jsonSchema.input);
  const schema = cacheSchema({
    "~standard": { ...original, jsonSchema: { ...original.jsonSchema, input } },
  })["~standard"];
  const options = { target: "draft-2020-12" } as const;
  const converted = schema.jsonSchema.input(options);
  expect(converted).toEqual(original.jsonSchema.input(options));
  expect(schema.jsonSchema.input(options)).toBe(converted);
  expect(input).toHaveBeenCalledTimes(1);
  expect(Object.isFrozen(converted.properties)).toBe(true);
  expect(schema.jsonSchema.output(options)).toEqual(
    original.jsonSchema.output(options),
  );
  const custom = { ...options, libraryOptions: {} };
  expect(schema.jsonSchema.input(custom)).toEqual(
    original.jsonSchema.input(custom),
  );
  expect(input).toHaveBeenCalledTimes(2);
  expect(await schema.validate({ id: "unknown" })).toEqual(
    await original.validate({ id: "unknown" }),
  );
});

type Handler = ReturnType<typeof createMcpHandler>;

async function call(
  fetcher: Handler,
  protocol: "2025-11-25" | "2026-07-28",
  id: number,
  name: string,
  args: object,
) {
  const headers: Record<string, string> = {
    Accept: "application/json, text/event-stream",
    "Content-Type": "application/json",
    "MCP-Protocol-Version": protocol,
  };
  const params: Record<string, unknown> = { name, arguments: args };
  if (protocol === "2026-07-28") {
    headers["Mcp-Method"] = "tools/call";
    headers["Mcp-Name"] = name;
    params._meta = {
      "io.modelcontextprotocol/protocolVersion": protocol,
      "io.modelcontextprotocol/clientInfo": {
        name: "cache-test",
        version: "1",
      },
      "io.modelcontextprotocol/clientCapabilities": {},
    };
  }
  const response = await fetcher.fetch(
    new Request("http://localhost/mcp", {
      method: "POST",
      headers,
      body: JSON.stringify({
        jsonrpc: "2.0",
        id,
        method: "tools/call",
        params,
      }),
    }),
  );
  expect(response.status).toBe(200);
  const text = await response.text();
  const data = text.split("\n").find((line) => line.startsWith("data: "));
  return JSON.parse(data?.slice(6) ?? text);
}

it("isolates mixed-protocol calls and retains input rejection", async () => {
  const handle = createMcpHandler(createServer);
  const selection = {
    profile: "minimal",
    platform: { distro: "fedora", version: "44", arch: "x86_64", wsl: "none" },
  };
  const tool = "setup_dev_environment";
  const [legacy, modern, rejected] = await Promise.all([
    call(handle, "2025-11-25", 1, tool, { ...selection, inventory: [] }),
    call(handle, "2026-07-28", 2, tool, {
      ...selection,
      inventory: [{ id: "git" }],
    }),
    call(handle, "2026-07-28", 3, tool, { ...selection, include: ["unknown"] }),
  ]);
  expect(legacy.id).toBe(1);
  expect(legacy.result.structuredContent.operations).toHaveLength(6);
  expect(modern.id).toBe(2);
  expect(modern.result.structuredContent.operations).toHaveLength(5);
  expect(rejected.id).toBe(3);
  expect(rejected.result.isError).toBe(true);
});

it("still rejects invalid structured output through the SDK", async () => {
  const schema = cacheSchema(z.strictObject({ count: z.number() }));
  const handle = createMcpHandler(() => {
    const server = new McpServer({ name: "output-check", version: "1" });
    server.registerTool("check_output", { outputSchema: schema }, () => ({
      content: [{ type: "text", text: "{}" }],
      structuredContent: {},
    }));
    return server;
  });
  const result = await call(handle, "2026-07-28", 1, "check_output", {});
  expect(result.result.isError).toBe(true);
});
