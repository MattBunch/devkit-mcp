import { catalogue, manifestVersion, profileIds } from "./catalogue.ts";
import { catalogueDigest } from "./manifest.ts";
import { platformStatus } from "./platform.ts";
import { platformSchema, portableSchema, type Platform } from "./schemas.ts";

export const portableByteLimit = 64 * 1024;

export class PortableError extends Error {
  readonly code: string;

  constructor(code: string, message: string) {
    super(code + ": " + message);
    this.code = code;
  }
}

const manifestFields = [
  "schemaVersion",
  "manifestVersion",
  "digest",
  "profile",
  "platform",
  "include",
  "exclude",
];
const platformFields = [
  "distro",
  "version",
  "arch",
  "wsl",
  "desktop",
  "systemd",
];
const ids = new Set(catalogue.map(({ id }) => id));

function invalid() {
  return new PortableError(
    "invalid_manifest",
    "Use a single DevKit selection with unique, recognized fields and valid values.",
  );
}

function object(
  value: unknown,
  keys: readonly string[],
): Record<string, unknown> {
  if (
    !value ||
    typeof value !== "object" ||
    Array.isArray(value) ||
    Object.keys(value).some((key) => !keys.includes(key))
  ) {
    throw invalid();
  }
  return value as Record<string, unknown>;
}

function rejectDuplicateKeys(text: string) {
  const objects: (Set<string> | undefined)[] = [];
  // JSON.parse has already validated the grammar. Consume quoted strings
  // whole, so punctuation inside a value cannot be misread as structure.
  for (const token of text.matchAll(
    /(?<key>"(?:[^"\\]|\\.)*")(?=\s*:)|"(?:[^"\\]|\\.)*"|[{}\[\]]/g,
  )) {
    const part = token[0];
    if (part === "{") {
      objects.push(new Set());
    } else if (part === "[") {
      objects.push(undefined);
    } else if (part === "}" || part === "]") {
      objects.pop();
    } else if (token.groups?.key !== undefined) {
      const keys = objects.at(-1);
      const key: string = JSON.parse(part);
      if (keys?.has(key)) {
        throw invalid();
      }
      keys?.add(key);
    }
  }
}

function checkIDs(value: unknown) {
  if (value === undefined) {
    return;
  }
  if (
    !Array.isArray(value) ||
    value.some((id) => id !== null && typeof id !== "string")
  ) {
    throw invalid();
  }
  const seen = new Set();
  for (const id of value) {
    if (!ids.has(id)) {
      throw new PortableError(
        "unknown_package",
        "Use stable DevKit catalogue package IDs.",
      );
    }
    if (seen.has(id)) {
      throw new PortableError(
        "duplicate_package",
        "List each package ID once per include or exclude list.",
      );
    }
    seen.add(id);
  }
}

export async function parsePortable(bytes: Uint8Array) {
  if (bytes.byteLength > portableByteLimit) {
    throw new PortableError(
      "manifest_too_large",
      "Use a DevKit selection file of at most 64 KiB.",
    );
  }
  let raw: unknown;
  let text: string;
  try {
    text = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(
      bytes,
    );
    raw = JSON.parse(text);
  } catch {
    throw invalid();
  }
  rejectDuplicateKeys(text);
  const fields = object(raw, manifestFields);
  if (typeof fields.schemaVersion !== "number") {
    throw invalid();
  }
  if (fields.schemaVersion !== 1) {
    throw new PortableError(
      "manifest_schema_unsupported",
      "Use a schema version 1 DevKit selection.",
    );
  }
  if (typeof fields.manifestVersion !== "string" || !fields.manifestVersion) {
    throw invalid();
  }
  if (fields.manifestVersion !== manifestVersion) {
    throw new PortableError(
      "manifest_version_mismatch",
      "Use a matching DevKit build or export a new selection.",
    );
  }
  if (
    typeof fields.digest !== "string" ||
    !/^[a-f0-9]{64}$/.test(fields.digest)
  ) {
    throw invalid();
  }
  if (fields.digest !== (await catalogueDigest())) {
    throw new PortableError(
      "catalogue_digest_mismatch",
      "Use a matching catalogue or export a new selection.",
    );
  }
  if (!profileIds.some((id) => id === fields.profile)) {
    throw new PortableError(
      "unknown_profile",
      "Choose a profile listed by devkit profiles.",
    );
  }
  const { desktop, systemd, ...target } = object(
    fields.platform,
    platformFields,
  );
  if (!platformSchema.safeParse(target).success) {
    throw new PortableError(
      "invalid_platform",
      "Use a DevKit distro, release, architecture and WSL value.",
    );
  }
  for (const fact of [desktop, systemd]) {
    if (
      fact !== undefined &&
      fact !== "present" &&
      fact !== "absent" &&
      fact !== "unknown"
    ) {
      throw invalid();
    }
  }
  checkIDs(fields.include);
  checkIDs(fields.exclude);
  const result = portableSchema.safeParse(fields);
  if (!result.success) {
    throw invalid();
  }
  return result.data;
}

export function matchPortableTarget(
  selected: Platform,
  observed: Platform,
  forApply = false,
) {
  const unspecified =
    !forApply &&
    selected.version === "unknown" &&
    platformStatus(selected) === "preview";
  if (
    selected.distro !== observed.distro ||
    selected.arch !== observed.arch ||
    selected.wsl !== observed.wsl ||
    (selected.version !== observed.version && !unspecified)
  ) {
    throw new PortableError(
      "platform_mismatch",
      "Export a selection for the target distro, release, architecture and WSL environment.",
    );
  }
}
