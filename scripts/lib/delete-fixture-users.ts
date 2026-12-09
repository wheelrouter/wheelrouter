import { inArray } from "drizzle-orm";

import { db } from "../../src/db/index";
import {
  billingCustomer, creditLedger, creditWallet, creditWalletEnvironmentCutover,
  inferenceBillingAttempt, inferenceBillingRequest, usageEvent, user,
} from "../../src/db/schema";

// Test teardown only. Callers must pass only their own fixture identities.
// Production account deletion must never erase financial history this way.
export async function deleteFixtureUsers(userIds: readonly string[]) {
  if (userIds.length === 0) return;
  if (userIds.some((id) => !id.trim())) throw new Error("Empty fixture user identity.");
  await db.transaction(async (tx) => {
    await tx.select({ id: user.id }).from(user).where(inArray(user.id, userIds)).for("update");
    await tx.delete(creditLedger).where(inArray(creditLedger.userId, userIds));
    // Usage receipts reference billing attempts with RESTRICT; remove only
    // these fixtures' receipts before deleting their attempts.
    await tx.delete(usageEvent).where(inArray(usageEvent.userId, userIds));
    const requests = tx.select({ id: inferenceBillingRequest.id })
      .from(inferenceBillingRequest).where(inArray(inferenceBillingRequest.userId, userIds));
    await tx.delete(inferenceBillingAttempt).where(inArray(inferenceBillingAttempt.billingRequestId, requests));
    await tx.delete(inferenceBillingRequest).where(inArray(inferenceBillingRequest.userId, userIds));
    await tx.delete(creditWalletEnvironmentCutover).where(inArray(creditWalletEnvironmentCutover.userId, userIds));
    await tx.delete(creditWallet).where(inArray(creditWallet.userId, userIds));
    await tx.delete(billingCustomer).where(inArray(billingCustomer.userId, userIds));
    await tx.delete(user).where(inArray(user.id, userIds));
  });
}
