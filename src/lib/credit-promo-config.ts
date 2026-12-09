import { createHash } from "node:crypto";
import { z } from "zod";

const codesSchema = z
  .array(
    z.object({
      sha256: z.string().regex(/^[a-f0-9]{64}$/),
      amountMicroUsd: z.number().int().min(1).max(10_000_000_000),
      expiresAt: z.iso.datetime(),
      environment: z.enum(["test", "live"]),
      email: z.email().optional(),
    }),
  )
  .max(1000);

export function resolveCreditPromo(
  code: string,
  config: string | undefined,
  environment: "test" | "live",
  email: string,
  now = Date.now(),
) {
  const hash = createHash("sha256")
    .update(code.trim().toUpperCase())
    .digest("hex");
  let entries: z.infer<typeof codesSchema>;
  try {
    entries = codesSchema.parse(JSON.parse(config ?? "[]"));
  } catch {
    return null;
  }
  return (
    entries.find(
      (entry) =>
        entry.sha256 === hash &&
        entry.environment === environment &&
        Date.parse(entry.expiresAt) > now &&
        (!entry.email || entry.email.toLowerCase() === email.toLowerCase()),
    ) ?? null
  );
}
