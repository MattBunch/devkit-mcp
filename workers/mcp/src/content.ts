import {
  type McpServer,
  ProtocolError,
  ProtocolErrorCode,
  ResourceNotFoundError,
} from "@modelcontextprotocol/server";
import {
  catalogue,
  distributions,
  manifestVersion,
  modules,
  profiles,
} from "@devkit/core";

const workflows = {
  bootstrap:
    "Build a reviewed local inventory with devkit doctor --json. Use setup_dev_environment to preview Minimal or Full. Present the plan and have the user confirm devkit apply in their terminal.",
  wsl: "Confirm WSL2 and the Linux distribution locally. Select WSL2 and show the plan. Keep changes inside the distribution.",
  audit:
    "Inspect the local inventory, share only approved catalogue IDs and versions, and call get_environment_diff.",
  repair:
    "Compare local verification results with get_verification_plan. Plan missing tools and ask the user to approve local reconciliation.",
  migrate:
    "Review the origin inventory locally. Select the target distribution and resolve a new plan. Review machine-local configuration separately.",
  agentic:
    "Resolve Agentic AI and explicitly choose client tools. Review upstream sources and authenticate only in the chosen client.",
};

const mimeType = "application/json";

function buildResourceCatalogue() {
  const descriptors: Readonly<{
    uri: string;
    name: string;
    mimeType: string;
  }>[] = [];
  const dataByUri = new Map<string, unknown>();

  function resource(name: string, uri: string, data: unknown) {
    if (dataByUri.has(uri)) {
      throw new Error(`Duplicate DevKit resource URI: ${uri}`);
    }
    descriptors.push(Object.freeze({ uri, name, mimeType }));
    dataByUri.set(uri, data);
  }

  resource("Profiles", "devkit://profiles", profiles);
  for (const [id, profile] of Object.entries(profiles)) {
    resource(profile.name, `devkit://profiles/${id}`, profile);
  }
  resource("Current manifest", "devkit://manifests/current", catalogue);
  resource(
    "Versioned manifest",
    `devkit://manifests/${manifestVersion}`,
    catalogue,
  );
  for (const target of distributions) {
    resource(target.label, `devkit://platforms/${target.id}`, {
      distro: target.id,
      ...target,
    });
  }
  for (const module of modules) {
    resource(module.id, `devkit://configuration/${module.id}`, module);
  }
  resource("Workflows", "devkit://docs/workflows", workflows);
  Object.freeze(descriptors);
  return { descriptors, dataByUri };
}

const resources = buildResourceCatalogue();

export function registerContent(
  server: McpServer,
  digestPromise: Promise<string>,
) {
  server.server.registerCapabilities({ resources: { listChanged: true } });
  server.server.setRequestHandler("resources/list", () => ({
    resources: resources.descriptors,
  }));
  server.server.setRequestHandler("resources/templates/list", () => ({
    resourceTemplates: [],
  }));
  server.server.setRequestHandler("resources/read", async ({ params }) => {
    let uri: string;
    try {
      uri = new URL(params.uri).href;
    } catch {
      throw new ProtocolError(
        ProtocolErrorCode.InvalidParams,
        `Resource URI ${params.uri} is invalid`,
        { uri: params.uri, reason: "invalid_uri" },
      );
    }
    if (!resources.dataByUri.has(uri)) {
      throw new ResourceNotFoundError(params.uri);
    }
    return {
      contents: [
        {
          uri,
          mimeType,
          text: JSON.stringify({
            manifestVersion,
            digest: await digestPromise,
            data: resources.dataByUri.get(uri),
          }),
        },
      ],
    };
  });
  for (const [name, text] of Object.entries(workflows)) {
    server.registerPrompt(name, { description: text }, () => ({
      messages: [{ role: "user", content: { type: "text", text } }],
    }));
  }
}
