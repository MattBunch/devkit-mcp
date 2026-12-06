import type { McpServer } from "@modelcontextprotocol/server";
import {
  catalogue,
  modules,
  platformStatus,
  profiles,
  resolve,
} from "@devkit/core";
import { annotations } from "../mcp.constants.ts";
import {
  selection,
  planInput,
  planOutput,
  profilesInput,
  profilesOutput,
  manifestOutput,
  configurationInput,
  configurationOutput,
  verificationOutput,
} from "./schemas.ts";
import type { ToolResult } from "./result.ts";

export function registerPlanningTools(
  server: McpServer,
  result: (value: Record<string, unknown>) => Promise<ToolResult>,
) {
  server.registerTool(
    "list_environment_profiles",
    {
      description: "List DevKit profiles and optional target compatibility.",
      inputSchema: profilesInput,
      outputSchema: profilesOutput,
      annotations,
    },
    ({ platform }) =>
      result({
        profiles: Object.entries(profiles).map(([id, policy]) => ({
          id,
          ...policy,
          categories: [
            ...new Set(
              catalogue
                .filter((definition) =>
                  (policy.packages as readonly string[]).includes(
                    definition.id,
                  ),
                )
                .map(({ category }) => category),
            ),
          ].sort(),
          compatibility: platform
            ? id === "wsl" && platform.wsl !== "wsl2"
              ? "unsupported"
              : platformStatus(platform)
            : "unspecified",
        })),
      }),
  );
  server.registerTool(
    "get_package_manifest",
    {
      description:
        "Resolve catalogued packages and source mappings for a target.",
      inputSchema: selection,
      outputSchema: manifestOutput,
      annotations,
    },
    (input) => {
      const { compatibility, items } = resolve(input);
      return result({ compatibility, items, exclusions: input.exclude ?? [] });
    },
  );
  server.registerTool(
    "setup_dev_environment",
    {
      description:
        "Generate a dry-run provisioning plan. Approval and execution belong to the local CLI.",
      inputSchema: planInput,
      outputSchema: planOutput,
      annotations,
    },
    (input) => result(resolve(input)),
  );
  server.registerTool(
    "get_configuration_modules",
    {
      description: "Find reviewed configuration references and prerequisites.",
      inputSchema: configurationInput,
      outputSchema: configurationOutput,
      annotations,
    },
    (input) =>
      result({
        modules: modules.filter(
          (module) =>
            (!input.modules || input.modules.some((id) => id === module.id)) &&
            (module.id !== "ghostty" || input.platform.wsl === "none"),
        ),
      }),
  );
  server.registerTool(
    "get_verification_plan",
    {
      description: "Describe local verification checks for a selection.",
      inputSchema: selection,
      outputSchema: verificationOutput,
      annotations,
    },
    (input) => {
      const { checks, warnings } = resolve(input);
      return result({ checks, warnings });
    },
  );
}
