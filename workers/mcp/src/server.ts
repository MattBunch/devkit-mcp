import { McpServer } from "@modelcontextprotocol/server";
import { catalogueDigest, manifestVersion } from "@devkit/core";
import { registerContent } from "./content.ts";
import { registerInventoryTools } from "./tools/inventory.ts";
import { registerPlanningTools } from "./tools/planning.ts";
import { formatToolResult } from "./tools/result.ts";

const digest = catalogueDigest();

export function createServer() {
  const server = new McpServer({
    name: "Matt Bunch DevKit",
    version: manifestVersion,
  });
  const result = async (value: Record<string, unknown>) =>
    formatToolResult(value, await digest);
  registerPlanningTools(server, result);
  registerInventoryTools(server, result);
  registerContent(server, digest);
  return server;
}
