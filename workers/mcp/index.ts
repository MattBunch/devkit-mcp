import { createMcpHandler } from "agents/mcp/server";
import { createServer } from "./src/server.ts";
import { routeRequest } from "./src/http.ts";
import { mcpPaths } from "./src/mcp.constants.ts";

const handlers = {
  [mcpPaths.legacy.endpoint]: createMcpHandler(createServer, {
    route: mcpPaths.legacy.endpoint,
  }),
  [mcpPaths.public.endpoint]: createMcpHandler(createServer, {
    route: mcpPaths.public.endpoint,
  }),
};

export default {
  fetch(
    request: Request,
    env: unknown,
    ctx: Parameters<ReturnType<typeof createMcpHandler>>[2],
  ) {
    return routeRequest(request, (bounded, path) =>
      handlers[path](bounded, env, ctx),
    );
  },
};
