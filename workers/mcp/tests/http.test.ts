import { describe, expect, it, vi } from "vitest";
import { routeRequest } from "../src/http.ts";
import { maxRequest, mcpPaths, websiteOrigin } from "../src/mcp.constants.ts";

const url = "https://mcp.mattbunch.dev";
const post = { method: "POST" };

describe.each(Object.values(mcpPaths))(
  "DevKit HTTP boundary at $endpoint",
  ({ endpoint, health: healthPath }) => {
    it("allows the website to read health and supports originless HEAD", async () => {
      const delegate = vi.fn();
      const health = await routeRequest(
        new Request(`${url}${healthPath}`, {
          headers: { Origin: websiteOrigin },
        }),
        delegate,
      );
      expect(health.headers.get("Access-Control-Allow-Origin")).toBe(
        websiteOrigin,
      );
      expect(await health.json()).toMatchObject({
        status: "ok",
        service: "devkit-mcp",
      });
      const head = await routeRequest(
        new Request(`${url}${healthPath}`, { method: "HEAD" }),
        delegate,
      );
      expect(await head.text()).toBe("");
      expect(head.headers.get("Cache-Control")).toBe("no-store");
      expect(delegate).not.toHaveBeenCalled();
    });

    it.each([
      [healthPath, { headers: { Origin: "https://example.org" } }, 403],
      [healthPath, post, 405],
      ["/other", post, 404],
      [endpoint, { headers: { Origin: websiteOrigin }, ...post }, 403],
      [endpoint, {}, 405],
      [`${endpoint}?query=1`, post, 400],
      [
        endpoint,
        { headers: { Authorization: "Bearer fixture" }, ...post },
        400,
      ],
      [endpoint, { headers: { Cookie: "fixture=1" }, ...post }, 400],
      [
        endpoint,
        { headers: { "Content-Length": String(maxRequest + 1) }, ...post },
        413,
      ],
    ] as const)(
      "rejects %s when the request violates the route policy",
      async (path, init, status) => {
        const delegate = vi.fn();
        expect(
          (await routeRequest(new Request(url + path, init), delegate)).status,
        ).toBe(status);
        expect(delegate).not.toHaveBeenCalled();
      },
    );

    it.each([
      [maxRequest, 200],
      [maxRequest + 1, 413],
    ])(
      "bounds a streamed request of %i bytes without Content-Length",
      async (size, status) => {
        const body = new ReadableStream<Uint8Array>({
          start(controller) {
            controller.enqueue(new Uint8Array(maxRequest - 1));
            controller.enqueue(new Uint8Array(size - maxRequest + 1));
            controller.close();
          },
        });
        const request = new Request(`${url}${endpoint}`, {
          method: "POST",
          body,
          duplex: "half",
        } as RequestInit & { duplex: "half" });
        const delegate = vi.fn(async (bounded: Request, path: string) => {
          expect(path).toBe(endpoint);
          expect((await bounded.arrayBuffer()).byteLength).toBe(size);
          return new Response();
        });
        expect(request.headers.has("Content-Length")).toBe(false);
        expect((await routeRequest(request, delegate)).status).toBe(status);
        expect(delegate).toHaveBeenCalledTimes(status === 200 ? 1 : 0);
      },
    );
  },
);
