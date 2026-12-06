import { manifestVersion } from "@devkit/core";
import { maxResponse, responseEnvelopeHeadroom } from "../mcp.constants.ts";

const encoder = new TextEncoder();
export type ToolResult = ReturnType<typeof formatToolResult>;
export function formatToolResult(
  value: Record<string, unknown>,
  digest: string,
) {
  const structuredContent = {
    ...value,
    manifestVersion,
    digest,
  };
  const content = [
    { type: "text" as const, text: JSON.stringify(structuredContent, null, 0) },
  ];
  if (
    encoder.encode(JSON.stringify({ content, structuredContent })).length >
    maxResponse - responseEnvelopeHeadroom
  ) {
    return {
      isError: true,
      content: [
        {
          type: "text" as const,
          text: "RESULT_TOO_LARGE: narrow the selection.",
        },
      ],
    };
  }
  return { content, structuredContent };
}
