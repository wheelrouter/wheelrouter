import { randomUUID } from "node:crypto";

import { eq, or } from "drizzle-orm";

import { db } from "#/db";
import { creditLedger, creditWallet, inferenceBillingRequest, usageEvent } from "#/db/schema";
import { getOrCreateCreditWallet } from "#/lib/credits.server";
import { logUsageEvent, type LogUsageEventInput } from "#/lib/usage.server";
import {
  calculateAuthorizedPlatformCharge,
  captureUsageBillingTerms,
  type UsageBillingTerms,
} from "./usage-billing-terms";
import {
  createDrizzlePersistenceStore,
  createDrizzleLifecycleStore,
  finalizeInferenceBillingRequestPendingReconciliationWithStore,
  finalizeInferenceBillingRequestWithStore,
  markInferenceBillingPendingReconciliationWithStore,
  prepareInferenceBillingAttemptWithStore,
  releaseInferenceBillingRequestWithStore,
  type PrepareInferenceBillingAttemptInput,
} from "./non-streaming-persistence.server";

type BillingTransaction = Parameters<Parameters<typeof db.transaction>[0]>[0];

export async function recordPendingPlatformStream(input: {
  terms: UsageBillingTerms;
  usage: LogUsageEventInput;
}) {
  const terms = requirePlatformTerms(input.terms);
  assertUsageOwnership(terms, input.usage);
  if (!input.usage.streamed || input.usage.streamAccountingState !== "pending" || input.usage.costMicroUsd !== null) {
    throw new PlatformCreditReservationConflictError();
  }
  return db.transaction(async (tx) => {
    // Match settlement's wallet-first lock order. A late cancellation must
    // never overwrite a completed settlement or release its retained hold.
    const [wallet] = await tx.select({ id: creditWallet.id }).from(creditWallet)
      .where(eq(creditWallet.userId, terms.identity.userId)).for("update");
    if (!wallet) throw new PlatformCreditReservationConflictError();
    const [request] = await tx.select().from(inferenceBillingRequest)
      .where(eq(inferenceBillingRequest.id, terms.identity.gatewayRequestId)).for("update");
    if (!request || request.userId !== terms.identity.userId ||
        request.generationId !== terms.identity.generationId ||
        request.apiKeyId !== terms.identity.apiKeyId ||
        request.workspaceId !== terms.identity.workspaceId ||
        request.apiSurface !== terms.identity.surface ||
        request.authorizedPlatformChargeMicroUsd !== terms.authorizedPlatformChargeMicroUsd) {
      throw new PlatformCreditReservationConflictError();
    }
    if (request.state === "settled" || request.state === "released") return;
    const [existing] = await tx.select().from(usageEvent)
      .where(eq(usageEvent.id, terms.identity.generationId)).for("update");
    if (existing) {
      if (existing.userId !== terms.identity.userId || existing.apiKeyId !== terms.identity.apiKeyId ||
          existing.workspaceId !== terms.identity.workspaceId || existing.model !== terms.price.modelId ||
          existing.provider !== terms.price.provider || existing.isByok || !existing.streamed ||
          existing.streamAccountingState !== "pending" ||
          existing.costMicroUsd !== null) throw new PlatformCreditReservationConflictError();
      return;
    }
    await markInferenceBillingPendingReconciliationWithStore(createDrizzleLifecycleStore(tx), {
      requestId: request.id,
    });
    await logUsageEvent({ ...input.usage, id: terms.identity.generationId }, tx);
  });
}

export class InsufficientPlatformCreditsError extends Error {
  readonly code = "insufficient_credits";

  constructor(readonly balanceMicroUsd: number) {
    super("Insufficient credits.");
    this.name = "InsufficientPlatformCreditsError";
  }
}

export class PlatformCreditReservationConflictError extends Error {
  readonly code = "platform_credit_reservation_conflict";

  constructor() {
    super("Credit reservation does not match the request.");
    this.name = "PlatformCreditReservationConflictError";
  }
}

export function requireNewPlatformReservation(created: boolean) {
  if (!created) throw new PlatformCreditReservationConflictError();
}

export function platformReservationExternalId(requestId: string) {
  return `inference:${requestId}:reservation`;
}

export function platformReservationReleaseExternalId(requestId: string) {
  return `inference:${requestId}:reservation-release`;
}

export async function reservePlatformCredits(input: {
  terms: UsageBillingTerms;
}) {
  const terms = requirePlatformTerms(input.terms);
  await getOrCreateCreditWallet(terms.identity.userId);

  return db.transaction((tx) => reservePlatformCreditsInTransaction(tx, terms));
}

export async function preparePlatformBillingReservation(
  input: PrepareInferenceBillingAttemptInput,
) {
  const terms = requirePlatformTerms(input.terms);
  await getOrCreateCreditWallet(terms.identity.userId);
  return db.transaction(async (tx) => {
    const prepared = await prepareInferenceBillingAttemptWithStore(
      createDrizzlePersistenceStore(tx),
      { ...input, terms },
    );
    const reservation = await reservePlatformCreditsInTransaction(tx, terms);
    return { ...prepared, reservationCreated: reservation.reserved };
  });
}

async function reservePlatformCreditsInTransaction(
  tx: BillingTransaction,
  terms: UsageBillingTerms,
) {
  const [wallet] = await tx
    .select({ balanceMicroUsd: creditWallet.balanceMicroUsd })
    .from(creditWallet)
    .where(eq(creditWallet.userId, terms.identity.userId))
    .for("update")
    .limit(1);
  if (!wallet) throw new Error("Credit wallet does not exist.");

  const externalId = platformReservationExternalId(
    terms.identity.gatewayRequestId,
  );
  const [existing] = await tx
    .select({
      amountMicroUsd: creditLedger.amountMicroUsd,
      balanceAfterMicroUsd: creditLedger.balanceAfterMicroUsd,
      type: creditLedger.type,
      userId: creditLedger.userId,
    })
    .from(creditLedger)
    .where(eq(creditLedger.externalId, externalId))
    .limit(1);
  if (existing) {
    if (
      existing.userId !== terms.identity.userId ||
      existing.type !== "reservation" ||
      existing.amountMicroUsd !== -terms.authorizedPlatformChargeMicroUsd
    ) {
      throw new PlatformCreditReservationConflictError();
    }
    return { balanceMicroUsd: wallet.balanceMicroUsd, reserved: false };
  }

  const balanceMicroUsd = calculatePlatformReservationBalance({
    authorizedChargeMicroUsd: terms.authorizedPlatformChargeMicroUsd,
    availableBalanceMicroUsd: wallet.balanceMicroUsd,
  });
  await tx
    .update(creditWallet)
    .set({ balanceMicroUsd, updatedAt: new Date() })
    .where(eq(creditWallet.userId, terms.identity.userId));
  await tx.insert(creditLedger).values({
    amountMicroUsd: -terms.authorizedPlatformChargeMicroUsd,
    balanceAfterMicroUsd: balanceMicroUsd,
    description: `Credit reservation for inference generation ${terms.identity.generationId}`,
    externalId,
    id: randomUUID(),
    type: "reservation",
    userId: terms.identity.userId,
  });
  return { balanceMicroUsd, reserved: true };
}

export async function releasePlatformCredits(input: {
  terms: UsageBillingTerms;
}) {
  const terms = requirePlatformTerms(input.terms);
  return db.transaction((tx) => releasePlatformCreditsInTransaction(tx, terms));
}

export async function releasePlatformBillingReservation(input: {
  attemptIndex: number;
  terms: UsageBillingTerms;
}) {
  const terms = requirePlatformTerms(input.terms);
  return db.transaction(async (tx) => {
    const release = await releasePlatformCreditsInTransaction(tx, terms);
    try {
      await releaseInferenceBillingRequestWithStore(
        createDrizzleLifecycleStore(tx),
        {
          attemptIndex: input.attemptIndex,
          requestId: terms.identity.gatewayRequestId,
        },
      );
    } catch (error) {
      if (release.released) throw error;
    }
    return release;
  });
}

async function releasePlatformCreditsInTransaction(
  tx: BillingTransaction,
  terms: UsageBillingTerms,
) {
  const [wallet] = await tx
    .select({ balanceMicroUsd: creditWallet.balanceMicroUsd })
    .from(creditWallet)
    .where(eq(creditWallet.userId, terms.identity.userId))
    .for("update")
    .limit(1);
  if (!wallet) throw new Error("Credit wallet does not exist.");
  const externalId = platformReservationExternalId(
    terms.identity.gatewayRequestId,
  );
  const releaseExternalId = platformReservationReleaseExternalId(
    terms.identity.gatewayRequestId,
  );
  const [reservation, release] = await tx
    .select({
      amountMicroUsd: creditLedger.amountMicroUsd,
      balanceAfterMicroUsd: creditLedger.balanceAfterMicroUsd,
      externalId: creditLedger.externalId,
      id: creditLedger.id,
      type: creditLedger.type,
      userId: creditLedger.userId,
    })
    .from(creditLedger)
    .where(
      or(
        eq(creditLedger.externalId, externalId),
        eq(creditLedger.externalId, releaseExternalId),
      ),
    )
    .for("update")
    .limit(2);
  if (!reservation) throw new PlatformCreditReservationConflictError();
  const reservationRow =
    reservation.externalId === externalId ? reservation : release;
  const releaseRow =
    reservation.externalId === releaseExternalId ? reservation : release;
  if (
    !reservationRow ||
    reservationRow.userId !== terms.identity.userId ||
    reservationRow.type !== "reservation" ||
    reservationRow.amountMicroUsd !== -terms.authorizedPlatformChargeMicroUsd
  ) {
    throw new PlatformCreditReservationConflictError();
  }
  if (releaseRow) {
    if (
      releaseRow.userId !== terms.identity.userId ||
      releaseRow.type !== "reservation_release" ||
      releaseRow.amountMicroUsd !== terms.authorizedPlatformChargeMicroUsd
    ) {
      throw new PlatformCreditReservationConflictError();
    }
    return {
      balanceMicroUsd: releaseRow.balanceAfterMicroUsd,
      released: false,
    };
  }
  const balanceMicroUsd =
    wallet.balanceMicroUsd + terms.authorizedPlatformChargeMicroUsd;
  await tx
    .update(creditWallet)
    .set({ balanceMicroUsd, updatedAt: new Date() })
    .where(eq(creditWallet.userId, terms.identity.userId));
  await tx.insert(creditLedger).values({
    amountMicroUsd: terms.authorizedPlatformChargeMicroUsd,
    balanceAfterMicroUsd: balanceMicroUsd,
    description: `Released credit reservation for generation ${terms.identity.generationId}`,
    externalId: releaseExternalId,
    id: randomUUID(),
    type: "reservation_release",
    userId: terms.identity.userId,
  });
  return { balanceMicroUsd, released: true };
}

export async function settlePlatformCredits(input: {
  billingFinalization?: {
    attemptIndex: number;
    pendingReconciliation?: boolean;
    providerRequestId?: string | null;
    upstreamCostMicroUsd: number;
  };
  description: string;
  terms: UsageBillingTerms;
  usage: LogUsageEventInput;
}) {
  const terms = requirePlatformTerms(input.terms);
  assertUsageOwnership(terms, input.usage);
  const amountMicroUsd = calculateAuthorizedPlatformCharge({
    billingTerms: terms,
    completionTokens: input.usage.completionTokens,
    promptTokens: input.usage.promptTokens,
  });
  const usageEventId = terms.identity.generationId;
  const reservationExternalId = platformReservationExternalId(
    terms.identity.gatewayRequestId,
  );
  const debitExternalId = `usage:${usageEventId}:debit`;
  const releaseExternalId = platformReservationReleaseExternalId(
    terms.identity.gatewayRequestId,
  );

  const result = await db.transaction(async (tx) => {
    const [wallet] = await tx
      .select({
        balanceMicroUsd: creditWallet.balanceMicroUsd,
        lowBalanceAlertMicroUsd: creditWallet.lowBalanceAlertMicroUsd,
      })
      .from(creditWallet)
      .where(eq(creditWallet.userId, terms.identity.userId))
      .for("update")
      .limit(1);
    if (!wallet) throw new Error("Credit wallet does not exist.");

    const ledgerRows = await tx
      .select({
        amountMicroUsd: creditLedger.amountMicroUsd,
        balanceAfterMicroUsd: creditLedger.balanceAfterMicroUsd,
        externalId: creditLedger.externalId,
        id: creditLedger.id,
        type: creditLedger.type,
        usageEventId: creditLedger.usageEventId,
        userId: creditLedger.userId,
      })
      .from(creditLedger)
      .where(
        or(
          eq(creditLedger.externalId, reservationExternalId),
          eq(creditLedger.externalId, releaseExternalId),
          eq(creditLedger.externalId, debitExternalId),
        ),
      )
      .for("update")
      .limit(3);
    const reservation = ledgerRows.find(
      (row) => row.externalId === reservationExternalId,
    );
    const release = ledgerRows.find(
      (row) => row.externalId === releaseExternalId,
    );
    const debit = ledgerRows.find((row) => row.externalId === debitExternalId);
    if (
      !reservation ||
      reservation.userId !== terms.identity.userId ||
      reservation.type !== "reservation" ||
      reservation.usageEventId !== null ||
      reservation.amountMicroUsd !== -terms.authorizedPlatformChargeMicroUsd
    ) {
      throw new PlatformCreditReservationConflictError();
    }
    if (debit) {
      if (
        !release ||
        debit.userId !== terms.identity.userId ||
        debit.type !== "debit" ||
        debit.usageEventId !== usageEventId ||
        debit.amountMicroUsd !== -amountMicroUsd ||
        release.userId !== terms.identity.userId ||
        release.type !== "reservation_release" ||
        release.amountMicroUsd !== terms.authorizedPlatformChargeMicroUsd
      ) {
        throw new PlatformCreditReservationConflictError();
      }
      return {
        debited: false,
        usageEvent: { id: usageEventId },
        wallet: {
          ...wallet,
          balanceMicroUsd: debit.balanceAfterMicroUsd,
        },
      };
    }
    if (release) {
      throw new PlatformCreditReservationConflictError();
    }

    const [existingUsage] = await tx
      .select({ id: usageEvent.id, userId: usageEvent.userId })
      .from(usageEvent)
      .where(eq(usageEvent.id, usageEventId))
      .for("update")
      .limit(1);
    if (existingUsage) {
      throw new PlatformCreditReservationConflictError();
    }
    const usage = await logUsageEvent(
      { ...input.usage, costMicroUsd: amountMicroUsd, id: usageEventId },
      tx,
    );
    const balanceMicroUsd = calculatePlatformReservationSettlement({
      actualChargeMicroUsd: amountMicroUsd,
      authorizedChargeMicroUsd: terms.authorizedPlatformChargeMicroUsd,
      reservedBalanceMicroUsd: wallet.balanceMicroUsd,
    });
    const auditEntries = buildPlatformSettlementAuditEntries({
      actualChargeMicroUsd: amountMicroUsd,
      authorizedChargeMicroUsd: terms.authorizedPlatformChargeMicroUsd,
      reservedBalanceMicroUsd: wallet.balanceMicroUsd,
    });
    await tx
      .update(creditWallet)
      .set({ balanceMicroUsd, updatedAt: new Date() })
      .where(eq(creditWallet.userId, terms.identity.userId));
    await tx.insert(creditLedger).values([
      {
        amountMicroUsd: auditEntries[0].amountMicroUsd,
        balanceAfterMicroUsd: auditEntries[0].balanceAfterMicroUsd,
        description: `Settled credit reservation for generation ${terms.identity.generationId}`,
        externalId: releaseExternalId,
        id: randomUUID(),
        type: auditEntries[0].type,
        userId: terms.identity.userId,
      },
      {
        amountMicroUsd: auditEntries[1].amountMicroUsd,
        balanceAfterMicroUsd: auditEntries[1].balanceAfterMicroUsd,
        description: input.description,
        externalId: debitExternalId,
        id: randomUUID(),
        type: auditEntries[1].type,
        usageEventId,
        userId: terms.identity.userId,
      },
    ]);
    if (input.billingFinalization) {
      const finalization = {
        attemptIndex: input.billingFinalization.attemptIndex,
        platformChargeMicroUsd: amountMicroUsd,
        providerRequestId: input.billingFinalization.providerRequestId ?? null,
        requestId: terms.identity.gatewayRequestId,
        upstreamCostMicroUsd: input.billingFinalization.upstreamCostMicroUsd,
      };
      const lifecycleStore = createDrizzleLifecycleStore(tx);
      if (input.billingFinalization.pendingReconciliation) {
        await finalizeInferenceBillingRequestPendingReconciliationWithStore(
          lifecycleStore,
          finalization,
        );
      } else {
        await finalizeInferenceBillingRequestWithStore(
          lifecycleStore,
          finalization,
        );
      }
    }
    return {
      debited: amountMicroUsd > 0,
      usageEvent: usage,
      wallet: { ...wallet, balanceMicroUsd },
    };
  });

  if (
    result.debited &&
    result.wallet.balanceMicroUsd <= result.wallet.lowBalanceAlertMicroUsd
  ) {
    try {
      const { attemptAutoTopUpForUser } = await import("#/lib/billing.server");
      await attemptAutoTopUpForUser({
        trigger: "post_debit_low_balance",
        userId: terms.identity.userId,
      });
    } catch {
      // Settlement is already committed; auto top-up remains a recovery action.
    }
  }

  return result;
}

export function calculatePlatformReservationSettlement(input: {
  actualChargeMicroUsd: number;
  authorizedChargeMicroUsd: number;
  reservedBalanceMicroUsd: number;
}) {
  for (const [field, value] of Object.entries(input)) {
    if (!Number.isSafeInteger(value) || value < 0) {
      throw new Error(`${field} must be a non-negative safe integer.`);
    }
  }
  if (input.actualChargeMicroUsd > input.authorizedChargeMicroUsd) {
    throw new PlatformCreditReservationConflictError();
  }
  return (
    input.reservedBalanceMicroUsd +
    input.authorizedChargeMicroUsd -
    input.actualChargeMicroUsd
  );
}

export function calculatePlatformReservationBalance(input: {
  authorizedChargeMicroUsd: number;
  availableBalanceMicroUsd: number;
}) {
  for (const [field, value] of Object.entries(input)) {
    if (!Number.isSafeInteger(value) || value < 0) {
      throw new Error(`${field} must be a non-negative safe integer.`);
    }
  }
  if (input.availableBalanceMicroUsd < input.authorizedChargeMicroUsd) {
    throw new InsufficientPlatformCreditsError(input.availableBalanceMicroUsd);
  }
  return input.availableBalanceMicroUsd - input.authorizedChargeMicroUsd;
}

export function buildPlatformSettlementAuditEntries(input: {
  actualChargeMicroUsd: number;
  authorizedChargeMicroUsd: number;
  reservedBalanceMicroUsd: number;
}) {
  const finalBalanceMicroUsd = calculatePlatformReservationSettlement(input);
  return [
    {
      amountMicroUsd: input.authorizedChargeMicroUsd,
      balanceAfterMicroUsd:
        input.reservedBalanceMicroUsd + input.authorizedChargeMicroUsd,
      type: "reservation_release" as const,
    },
    {
      amountMicroUsd: -input.actualChargeMicroUsd,
      balanceAfterMicroUsd: finalBalanceMicroUsd,
      type: "debit" as const,
    },
  ];
}

function requirePlatformTerms(input: UsageBillingTerms) {
  const terms = captureUsageBillingTerms(input);
  if (terms.fundingSource.kind !== "platform") {
    throw new Error(
      "Credit reservations require platform-funded inference terms.",
    );
  }
  return terms;
}

function assertUsageOwnership(
  terms: UsageBillingTerms,
  usage: LogUsageEventInput,
) {
  if (
    usage.userId !== terms.identity.userId ||
    (usage.workspaceId ?? null) !== terms.identity.workspaceId ||
    (usage.apiKeyId ?? null) !== terms.identity.apiKeyId ||
    usage.model !== terms.price.modelId ||
    usage.provider !== terms.price.provider ||
    usage.isByok ||
    usage.byokCredentialId
  ) {
    throw new PlatformCreditReservationConflictError();
  }
}
