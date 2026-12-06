import type { StandardSchemaWithJSON } from "@modelcontextprotocol/server";
import { z } from "zod";
import {
  distros,
  inventorySchema,
  manifestVersion,
  modules,
  planSchema,
  platformSchema,
  selectionSchema,
} from "@devkit/core";

// Only fixed tool metadata is shared across requests. Zod still validates every call.
export function cacheSchema<Input, Output>(
  schema: StandardSchemaWithJSON<Input, Output>,
): StandardSchemaWithJSON<Input, Output> {
  const standard = schema["~standard"];
  const { jsonSchema } = standard;
  return {
    "~standard": {
      ...standard,
      validate: (value) => standard.validate(value),
      jsonSchema: {
        input: cacheConversion(jsonSchema.input.bind(jsonSchema)),
        output: cacheConversion(jsonSchema.output.bind(jsonSchema)),
      },
    },
  };
}

type ConvertSchema = StandardSchemaWithJSON["~standard"]["jsonSchema"]["input"];

function freezeSchema(value: unknown): void {
  if (value !== null && typeof value === "object") {
    for (const child of Object.values(value)) {
      freezeSchema(child);
    }
    Object.freeze(value);
  }
}

function cacheConversion(convert: ConvertSchema): ConvertSchema {
  const byTarget = new Map<string, ReturnType<ConvertSchema>>();
  return (options) => {
    if (options.libraryOptions !== undefined) {
      return convert(options);
    }
    const cached = byTarget.get(options.target);
    if (cached !== undefined) {
      return cached;
    }
    const converted = convert(options);
    freezeSchema(converted);
    byTarget.set(options.target, converted);
    return converted;
  };
}

export const planInput = cacheSchema(planSchema);
export const selection = cacheSchema(
  selectionSchema.extend({
    manifestVersion: z.literal(manifestVersion).optional(),
  }),
);
export const audit = cacheSchema(
  planSchema.extend({ inventory: inventorySchema }),
);
const versioned = z.object({
  manifestVersion: z.literal(manifestVersion),
  digest: z.string().length(64),
});
const distroMappings = z.partialRecord(z.enum(distros), z.string());
const item = z.strictObject({
  id: z.string(),
  name: z.string(),
  description: z.string(),
  category: z.string(),
  executable: z.string(),
  dependencies: z.array(z.string()),
  state: z.enum(["satisfied", "missing", "unknown", "mismatch"]),
  strategy: z.enum(["native", "manual", "blocked"]),
  privilege: z.enum(["administrator", "none"]),
  reason: z.string().optional(),
  packages: distroMappings,
  binaries: distroMappings.optional(),
  packageName: z.string().optional(),
  source: z.string().optional(),
  version: z.string().optional(),
  major: z.number().int().optional(),
  configuration: z.string().optional(),
  optionalDependencies: z.array(z.string()).optional(),
  conflicts: z.array(z.string()).optional(),
  desktop: z.boolean().optional(),
  nativeOnly: z.boolean().optional(),
});
const check = z.object({
  id: z.string(),
  kind: z.string(),
  expected: z.string(),
});
const moduleSchema = z.object({
  id: z.string(),
  repository: z.url(),
  revision: z.string().length(40),
  status: z.literal("manual"),
  prerequisites: z.array(z.string()),
  footprint: z.string(),
  limitation: z.string(),
  review: z.string(),
});
export const planOutput = cacheSchema(
  versioned.extend({
    profile: z.string(),
    platform: platformSchema,
    compatibility: z.string(),
    items: z.array(item),
    operations: z.array(
      z.object({
        kind: z.literal("native-install"),
        id: z.string(),
        packageName: z.string(),
        privilege: z.literal("administrator"),
      }),
    ),
    checks: z.array(check),
    configuration: z.array(moduleSchema),
    warnings: z.array(z.string()),
    prerequisites: z.array(z.string()),
    limitations: z.array(z.string()),
  }),
);

export const profilesInput = cacheSchema(
  z.strictObject({
    platform: platformSchema.optional(),
  }),
);

export const profilesOutput = cacheSchema(
  versioned.extend({
    profiles: z.array(
      z.object({
        id: z.string(),
        name: z.string(),
        description: z.string(),
        packages: z.array(z.string()),
        categories: z.array(z.string()),
        compatibility: z.string(),
      }),
    ),
  }),
);

export const manifestOutput = cacheSchema(
  versioned.extend({
    compatibility: z.string(),
    items: z.array(item),
    exclusions: z.array(z.string()),
  }),
);

export const configurationInput = cacheSchema(
  z.strictObject({
    platform: platformSchema,
    modules: z
      .array(z.enum(["zsh", "git", "tmux", "ghostty"]))
      .max(modules.length)
      .optional(),
  }),
);

export const configurationOutput = cacheSchema(
  versioned.extend({
    modules: z.array(moduleSchema),
  }),
);

export const verificationOutput = cacheSchema(
  versioned.extend({
    checks: z.array(check),
    warnings: z.array(z.string()),
  }),
);

export const diffOutput = cacheSchema(
  versioned.extend({
    differences: z.array(item),
    optional: z.array(z.string()),
    warnings: z.array(z.string()),
  }),
);

export const upgradeOutput = cacheSchema(
  versioned.extend({
    candidates: z.array(item),
    limitations: z.array(z.string()),
    warnings: z.array(z.string()),
  }),
);
