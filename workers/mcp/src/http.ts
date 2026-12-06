import { manifestVersion } from "@devkit/core";
import {
  maxRequest,
  mcpPaths,
  type McpEndpointPath,
  websiteOrigin,
} from "./mcp.constants.ts";

async function boundedRequest(request: Request): Promise<Request | undefined> {
  const reader = request.body?.getReader();
  if (!reader) {
    return request;
  }
  const buffer = new Uint8Array(maxRequest);
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) {
        return new Request(request.url, {
          method: request.method,
          headers: request.headers,
          body: buffer.subarray(0, size),
        });
      }
      if (value.length + size > maxRequest) {
        await reader.cancel();
        return undefined;
      }
      buffer.set(value, size);
      size += value.length;
    }
  } finally {
    reader.releaseLock();
  }
}

function healthResponse(method: string, origin: string | null) {
  if (origin && origin !== websiteOrigin) {
    return new Response(null, { status: 403 });
  }
  if (!["GET", "HEAD"].includes(method)) {
    return new Response(null, {
      status: 405,
      headers: { Allow: "GET, HEAD" },
    });
  }
  const headers = {
    "Cache-Control": "no-store",
    Vary: "Origin",
    ...(origin ? { "Access-Control-Allow-Origin": websiteOrigin } : {}),
  };
  return method === "HEAD"
    ? new Response(null, { headers })
    : Response.json(
        { status: "ok", service: "devkit-mcp", manifestVersion },
        { headers },
      );
}

export async function routeRequest(
  request: Request,
  serveMcp: (bounded: Request, path: McpEndpointPath) => Promise<Response>,
): Promise<Response> {
  const url = new URL(request.url);
  const { pathname } = url;
  const origin = request.headers.get("Origin");
  if (
    pathname === mcpPaths.legacy.health ||
    pathname === mcpPaths.public.health
  ) {
    return healthResponse(request.method, origin);
  }
  if (
    pathname !== mcpPaths.legacy.endpoint &&
    pathname !== mcpPaths.public.endpoint
  ) {
    return new Response(null, { status: 404 });
  }
  if (origin) {
    return new Response(null, { status: 403 });
  }
  if (request.method !== "POST") {
    return new Response(null, { status: 405, headers: { Allow: "POST" } });
  }
  if (
    request.headers.has("Authorization") ||
    request.headers.has("Cookie") ||
    url.search
  ) {
    return new Response(null, { status: 400 });
  }
  if (Number(request.headers.get("Content-Length")) > maxRequest) {
    return new Response(null, { status: 413 });
  }
  const bounded = await boundedRequest(request);
  return bounded
    ? serveMcp(bounded, pathname)
    : new Response(null, { status: 413 });
}
