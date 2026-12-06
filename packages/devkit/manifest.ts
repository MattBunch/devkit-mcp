import { distributions } from "./distributions.ts";
import { catalogue, manifestVersion, modules, profiles } from "./catalogue.ts";
import type { Selection } from "./schemas.ts";

export async function catalogueDigest(): Promise<string> {
  const text = JSON.stringify({
    manifestVersion,
    catalogue,
    profiles,
    distributions,
    modules,
  });
  const bytes = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(text),
  );
  return Array.from(new Uint8Array(bytes), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
}

export async function portable(selection: Selection) {
  return {
    ...selection,
    schemaVersion: 1 as const,
    manifestVersion,
    digest: await catalogueDigest(),
  };
}
