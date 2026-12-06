import { distros } from "./distributions.ts";
import { z } from "zod";
import {
  architectures,
  catalogue,
  manifestVersion,
  profileIds,
} from "./catalogue.ts";

const packageIds = new Set(catalogue.map(({ id }) => id));
const id = z
  .string()
  .max(40)
  .refine((value) => packageIds.has(value), "Unknown catalogue ID");
const ids = z
  .array(id)
  .max(catalogue.length)
  .refine((values) => new Set(values).size === values.length);
const fact = z.enum(["present", "absent", "unknown"]);
export const platformSchema = z.strictObject({
  distro: z.enum([...distros, "unknown"]),
  version: z.string().regex(/^(\d{1,4}(\.\d{1,3}){0,2}|rolling|unknown)$/),
  arch: z.enum([...architectures, "unknown"]),
  wsl: z.enum(["none", "wsl1", "wsl2", "unknown"]),
  desktop: fact.optional(),
  systemd: fact.optional(),
});
export const selectionSchema = z.strictObject({
  profile: z.enum(profileIds),
  platform: platformSchema,
  include: ids.optional(),
  exclude: ids.optional(),
});
const digest = z.string().regex(/^[a-f0-9]{64}$/);
export const portableSchema = selectionSchema.extend({
  schemaVersion: z.literal(1),
  manifestVersion: z.literal(manifestVersion),
  digest,
});
export const inventorySchema = z
  .array(
    z.strictObject({
      id,
      version: z
        .string()
        .regex(/^v?\d[A-Za-z0-9._+~:-]{0,62}$/)
        .optional(),
    }),
  )
  .max(catalogue.length)
  .refine(
    (items) => new Set(items.map((item) => item.id)).size === items.length,
  );
export const planSchema = selectionSchema.extend({
  inventory: inventorySchema.optional(),
  manifestVersion: z.literal(manifestVersion).optional(),
});
export type Platform = z.infer<typeof platformSchema>;
export type Selection = z.infer<typeof selectionSchema>;
export type Inventory = z.infer<typeof inventorySchema>;
export type PlanInput = z.infer<typeof planSchema>;
