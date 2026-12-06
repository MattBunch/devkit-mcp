import { createMcpHandler } from "@modelcontextprotocol/server";
import {
  catalogue,
  catalogueDigest,
  distributions,
  manifestVersion,
  modules,
  profiles,
} from "@devkit/core";
import { expect, it } from "vitest";
import { createServer } from "../src/server.ts";

const clientInfo = { name: "devkit-content-test", version: "1" };
const legacy = "2025-11-25";
const modern = "2026-07-28";
const mimeType = "application/json";
const resource = (uri: string, name: string, data: unknown) => ({
  descriptor: { uri: `devkit://${uri}`, name, mimeType },
  data,
});

it.each([legacy, modern])(
  "serves the ordered resource catalogue on %s",
  async (protocol) => {
    const handle = createMcpHandler(createServer);
    let id = 0;
    async function rpc(
      method: string,
      params: { uri?: string; name?: string } = {},
    ) {
      const headers = new Headers({
        Accept: "application/json, text/event-stream",
        "Content-Type": "application/json",
        "MCP-Protocol-Version": protocol,
      });
      const requestId = ++id;
      const body = {
        jsonrpc: "2.0",
        id: requestId,
        method,
        params: { ...params } as Record<string, unknown>,
      };
      if (protocol === modern) {
        headers.set("Mcp-Method", method);
        const name = params.uri ?? params.name;
        if (name) {
          headers.set("Mcp-Name", name);
        }
        body.params._meta = {
          "io.modelcontextprotocol/protocolVersion": protocol,
          "io.modelcontextprotocol/clientInfo": clientInfo,
          "io.modelcontextprotocol/clientCapabilities": {},
        };
      } else if (method === "initialize") {
        body.params = {
          protocolVersion: protocol,
          clientInfo,
          capabilities: {},
        };
      }

      const response = await handle.fetch(
        new Request("http://localhost/mcp", {
          method: "POST",
          headers,
          body: JSON.stringify(body),
        }),
      );
      const text = await response.text();
      expect(response.status, text).toBe(200);
      const event = text.split("\n").find((line) => line.startsWith("data: "));
      const reply = JSON.parse(event?.slice(6) ?? text);
      expect(reply.id).toBe(requestId);
      return reply;
    }

    const discovery = await rpc(
      protocol === legacy ? "initialize" : "server/discover",
    );
    expect(discovery.result.capabilities.resources).toEqual({
      listChanged: true,
    });

    const prompts = (await rpc("prompts/list")).result.prompts as {
      name: string;
      description: string;
    }[];
    expect(prompts.map(({ name }) => name)).toEqual([
      "bootstrap",
      "wsl",
      "audit",
      "repair",
      "migrate",
      "agentic",
    ]);
    const expected = [
      resource("profiles", "Profiles", profiles),
      ...Object.entries(profiles).map(([id, profile]) =>
        resource(`profiles/${id}`, profile.name, profile),
      ),
      resource("manifests/current", "Current manifest", catalogue),
      resource(`manifests/${manifestVersion}`, "Versioned manifest", catalogue),
      ...distributions.map((target) =>
        resource(`platforms/${target.id}`, target.label, {
          distro: target.id,
          ...target,
        }),
      ),
      ...modules.map((module) =>
        resource(`configuration/${module.id}`, module.id, module),
      ),
      resource(
        "docs/workflows",
        "Workflows",
        Object.fromEntries(
          prompts.map(({ name, description }) => [name, description]),
        ),
      ),
    ];
    const list = await rpc("resources/list");
    expect(list.result.resources).toEqual(
      expected.map(({ descriptor }) => descriptor),
    );
    expect(
      (await rpc("resources/templates/list")).result.resourceTemplates,
    ).toEqual([]);

    const malformedUri = "invalid";
    expect(
      (await rpc("resources/read", { uri: malformedUri })).error,
    ).toMatchObject({
      code: -32602,
      message: `Resource URI ${malformedUri} is invalid`,
      data: { uri: malformedUri, reason: "invalid_uri" },
    });
    const unknownUri = "devkit://missing";
    expect(
      (await rpc("resources/read", { uri: unknownUri })).error,
    ).toMatchObject({
      code: -32602,
      message: `Resource not found: ${unknownUri}`,
      data: { uri: unknownUri },
    });

    const digest = await catalogueDigest();
    await Promise.all(
      expected.map(async ({ descriptor: { uri }, data }) => {
        const response = await rpc("resources/read", { uri });
        expect(response.result.contents).toEqual([
          {
            uri,
            mimeType,
            text: JSON.stringify({ manifestVersion, digest, data }),
          },
        ]);
      }),
    );
    expect(
      (await rpc("resources/read", { uri: "DEVKIT://profiles" })).result
        .contents[0].uri,
    ).toBe("devkit://profiles");
    expect((await rpc("resources/list")).result).toEqual(list.result);
  },
);
