export const mcpPaths = {
  legacy: { endpoint: "/mcp", health: "/health" },
  public: { endpoint: "/devkit-mcp", health: "/devkit-mcp/health" },
} as const;
export type McpEndpointPath =
  (typeof mcpPaths)[keyof typeof mcpPaths]["endpoint"];

export const websiteOrigin = "https://mattbunch.dev";
export const maxRequest = 32 * 1024;
export const maxResponse = 128 * 1024;
export const annotations = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: false,
};
export const responseEnvelopeHeadroom = 1024;
