import type { McpServer } from "@modelcontextprotocol/server";
import { resolve } from "@devkit/core";
import { annotations } from "../mcp.constants.ts";
import { audit, diffOutput, upgradeOutput } from "./schemas.ts";
import type { ToolResult } from "./result.ts";

export function registerInventoryTools(
  server: McpServer,
  result: (value: Record<string, unknown>) => Promise<ToolResult>,
) {
  server.registerTool(
    "get_environment_diff",
    {
      description:
        "Compare an approved minimal inventory against the selected profile.",
      inputSchema: audit,
      outputSchema: diffOutput,
      annotations,
    },
    (input) => {
      const plan = resolve(input);
      const optional = [
        ...new Set(
          plan.items.flatMap((entry) => entry.optionalDependencies ?? []),
        ),
      ]
        .filter(
          (id) =>
            !plan.items.some((entry) => entry.id === id) &&
            !input.exclude?.includes(id),
        )
        .sort();
      return result({
        differences: plan.items.filter(
          (entry) => entry.state !== "satisfied" || entry.reason,
        ),
        optional,
        warnings: plan.warnings,
      });
    },
  );
  server.registerTool(
    "get_upgrade_plan",
    {
      description:
        "Identify constraint gaps for reviewed, targeted local reconciliation.",
      inputSchema: audit,
      outputSchema: upgradeOutput,
      annotations,
    },
    (input) => {
      const { items, limitations, warnings } = resolve(input);
      return result({
        candidates: items.filter(
          (entry) => entry.state === "mismatch" || entry.state === "unknown",
        ),
        limitations,
        warnings,
      });
    },
  );
}
