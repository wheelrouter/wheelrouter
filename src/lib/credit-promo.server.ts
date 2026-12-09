import { resolveCreditPromo } from "./credit-promo-config";
import { eq } from "drizzle-orm";
import { db } from "#/db";
import { creditLedger } from "#/db/schema";
import { readCurrentSession } from "#/lib/session.server";
import { recordCreditAdjustment } from "#/lib/credits.server";
import { resolveStripeBillingIdentity } from "#/lib/billing-environment";

export async function redeemCreditPromoForCurrentUser(code: string) {
  const session = await readCurrentSession();
  if (!session) throw new Response("Unauthorized", { status: 401 });
  const identity = resolveStripeBillingIdentity({
    environment: process.env.BILLING_ENVIRONMENT,
    secretKey: process.env.STRIPE_SECRET_KEY,
  });
  const environment = identity?.environment ?? "live";
  const promo = resolveCreditPromo(
    code,
    process.env.CREDIT_PROMO_CODES_JSON,
    environment,
    session.user.email,
  );
  if (!promo) return { error: "invalidPromo" as const };
  const externalId = `promo:${environment}:${promo.sha256}`;
  const [existing] = await db
    .select({ id: creditLedger.id })
    .from(creditLedger)
    .where(eq(creditLedger.externalId, externalId))
    .limit(1);
  if (existing) return { error: "usedPromo" as const };
  try {
    await recordCreditAdjustment({
      userId: session.user.id,
      amountMicroUsd: promo.amountMicroUsd,
      billingEnvironment: environment,
      externalId,
      type: "adjustment",
      description: "Promotional credits",
    });
    return { amountMicroUsd: promo.amountMicroUsd };
  } catch (error) {
    // Concurrent redemption by another wallet rolls back at the ledger's unique external ID.
    if (
      error &&
      typeof error === "object" &&
      (("code" in error && error.code === "23505") ||
        ("cause" in error &&
          error.cause &&
          typeof error.cause === "object" &&
          "code" in error.cause &&
          error.cause.code === "23505"))
    )
      return { error: "usedPromo" as const };
    throw error;
  }
}
