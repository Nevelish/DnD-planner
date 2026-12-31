import { z } from "zod";

/** An optional text field: left out of the form keeps what's saved,
 * cleared in the form removes it. */
const optionalText = (max: number) =>
  z
    .union([z.string(), z.null(), z.undefined()])
    .transform((v) => (v === null || v === undefined ? undefined : v.trim() || null))
    .pipe(z.string().max(max, `Keep it to ${max} characters.`).nullable().optional());

export const characterSchema = z.object({
  name: z.string().trim().min(1, "Name is required").max(80),
  class: z.string().trim().min(1, "Class is required").max(60),
  level: z.coerce.number().int().min(1).max(20),
  race: optionalText(60),
  heritage: optionalText(60),
  background: optionalText(60),
  notes: optionalText(2000),
});

export type CharacterInput = z.infer<typeof characterSchema>;
