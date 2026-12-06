import { expect, it } from "vitest";
import { maxResponse } from "../src/mcp.constants.ts";
import { formatToolResult } from "../src/tools/result.ts";

it("returns identical structured and text representations with the digest", () => {
  const result = formatToolResult({ profiles: ["minimal"] }, "fixture");
  expect(result.structuredContent).toMatchObject({
    profiles: ["minimal"],
    digest: "fixture",
  });
  expect(JSON.parse(result.content[0].text)).toEqual(result.structuredContent);
});

it("returns a bounded error when serialization would exceed the response budget", () => {
  expect(
    formatToolResult({ text: "x".repeat(maxResponse) }, "fixture"),
  ).toEqual({
    isError: true,
    content: [
      { type: "text", text: "RESULT_TOO_LARGE: narrow the selection." },
    ],
  });
});
