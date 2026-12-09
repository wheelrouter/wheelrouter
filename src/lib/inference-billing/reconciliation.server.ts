import { randomUUID } from "node:crypto";

import {
  and,
  eq,
  gt,
  gte,
  inArray,
  isNull,
  lt,
  lte,
  or,
  sql,
} from "drizzle-orm";

import { db } from "#/db";
import {
  creditLedger,
  creditWallet,
  inferenceBillingAttempt,
  inferenceBillingRequest,
  usageEvent,
} from "#/db/schema";
import {
  platformReservationExternalId,
  platformReservationReleaseExternalId,
} from "./platform-credit-reservation.server";
import {
  calculateAuthorizedPlatformCharge,
  captureUsageBillingTerms,
  type UsageBillingTerms,
  type UsagePriceVersion,
} from "./usage-billing-terms";

type BillingTransaction = Parameters<Parameters<typeof db.transaction>[0]>[0];

export type ReconciliationAttemptEvidence = {
  attemptIndex: number;
  fundingKind: "platform" | "byok";
  modelId: string;
  priceSnapshot: UsagePriceVersion & { schemaVersion: 1 };
  provider: string;
  providerRequestId: string | null;
  state: "prepared" | "dispatched" | "failed" | "finalized" | "unknown";
  upstreamCostMicroUsd: number | null;
};

export type ReconciliationEvidence = {
  attempts: ReconciliationAttemptEvidence[];
  ledger: Array<{
    amountMicroUsd: number;
    externalId: string | null;
    type: string;
    usageEventId: string | null;
    userId: string;
  }>;
  request: {
    apiKeyId: string | null;
    apiSurface: UsageBillingTerms["identity"]["surface"];
    authorizedPlatformChargeMicroUsd: number;
    generationId: string;
    id: string;
    userId: string;
    workspaceId: string | null;
  };
  usage: null | {
    apiKeyId: string | null;
    costMicroUsd: number | null;
    apiType: string;
    errorMessage: string | null;
    id: string;
    isByok: boolean;
    model: string;
    completionTokens: number;
    promptTokens: number;
    provider: string;
    providerRequestId: string | null;
    statusCode: string;
    streamAccountingState: string | null;
    streamed: boolean;
    userId: string;
    workspaceId: string | null;
  };
};

export type ReconciliationDecision =
  | { action: "acknowledge_released" }
  | { action: "acknowledge_settled"; chargeMicroUsd: number }
  | { action: "release_reservation" }
  | { action: "settle_from_usage"; chargeMicroUsd: number }
  | { action: "defer"; reason: string }
  | { action: "manual_review"; reason: string };

export type ReconciliationClaim = {
  attemptCount: number;
  fencingToken: string;
  maxAttempts: number;
  requestId: string;
};

export type InferenceBillingReconciliationStore = {
  apply(input: {
    claim: ReconciliationClaim;
    decision: ReconciliationDecision;
    retryDelayMs: number;
    workerId: string;
  }): Promise<"applied" | "lost_lease" | "stale_evidence">;
  claim(input: {
    batchSize: number;
    leaseMs: number;
    staleAfterMs: number;
    workerId: string;
  }): Promise<{
    claims: ReconciliationClaim[];
    manualReviewIds: string[];
  }>;
  loadEvidence(input: {
    claim: ReconciliationClaim;
    leaseMs: number;
    workerId: string;
  }): Promise<ReconciliationEvidence | null>;
  recordFailure(input: {
    retryDelayMs: number;
    reason: string;
    claim: ReconciliationClaim;
    workerId: string;
  }): Promise<"lost_lease" | "manual_review" | "retry_scheduled">;
};

export function decideInferenceBillingReconciliation(
  evidence: ReconciliationEvidence,
): ReconciliationDecision {
  const { request, attempts, usage } = evidence;
  const reservationId = platformReservationExternalId(request.id);
  const releaseId = platformReservationReleaseExternalId(request.id);
  const debitId = `usage:${request.generationId}:debit`;
  const reservation = evidence.ledger.find(
    (entry) => entry.externalId === reservationId,
  );
  const release = evidence.ledger.find(
    (entry) => entry.externalId === releaseId,
  );
  const debit = evidence.ledger.find((entry) => entry.externalId === debitId);

  if (
    !reservation ||
    reservation.userId !== request.userId ||
    reservation.type !== "reservation" ||
    reservation.amountMicroUsd !== -request.authorizedPlatformChargeMicroUsd
  ) {
    return {
      action: "manual_review",
      reason: "missing_or_conflicting_reservation",
    };
  }
  if (
    release &&
    (release.userId !== request.userId ||
      release.type !== "reservation_release" ||
      release.amountMicroUsd !== request.authorizedPlatformChargeMicroUsd)
  ) {
    return { action: "manual_review", reason: "conflicting_release_evidence" };
  }
  if (debit && !release) {
    return {
      action: "manual_review",
      reason: "debit_without_reservation_release",
    };
  }

  const provablyNotDispatched =
    attempts.length > 0 &&
    attempts.every((attempt) => attempt.state === "prepared");
  const costsKnown =
    attempts.length > 0 &&
    attempts.every(
      (attempt) =>
        attempt.state === "finalized" &&
        attempt.upstreamCostMicroUsd !== null &&
        attempt.upstreamCostMicroUsd >= 0,
    );
  const matchingAttempts = usage
    ? attempts.filter(
        (attempt) =>
          attempt.fundingKind === "platform" &&
          attempt.modelId === usage.model &&
          attempt.provider === usage.provider &&
          attempt.priceSnapshot.modelId === attempt.modelId &&
          attempt.priceSnapshot.provider === attempt.provider &&
          Number.isSafeInteger(attempt.attemptIndex) &&
          attempt.attemptIndex >= 0 &&
          (usage.providerRequestId
            ? attempt.providerRequestId === usage.providerRequestId
            : true),
      )
    : [];
  const matchingAttempt =
    matchingAttempts.length === 1 ? matchingAttempts[0] : undefined;
  const calculatedCharge =
    usage && matchingAttempt
      ? calculateReconciliationCharge(evidence, matchingAttempt)
      : null;
  const usageMatches =
    usage !== null &&
    usage.id === request.generationId &&
    usage.userId === request.userId &&
    usage.workspaceId === request.workspaceId &&
    usage.apiKeyId === request.apiKeyId &&
    !usage.isByok &&
    matchingAttempt !== undefined &&
    usage.costMicroUsd !== null &&
    Number.isSafeInteger(usage.costMicroUsd) &&
    usage.costMicroUsd >= 0 &&
    usage.costMicroUsd <= request.authorizedPlatformChargeMicroUsd &&
    calculatedCharge === usage.costMicroUsd;
  const usageSafety = assessUsageSafety(evidence, usageMatches);
  if (usageSafety) return usageSafety;

  if (release && debit) {
    if (
      costsKnown &&
      usageMatches &&
      usage?.costMicroUsd != null &&
      debit.userId === request.userId &&
      debit.type === "debit" &&
      debit.usageEventId === request.generationId &&
      debit.amountMicroUsd === -usage!.costMicroUsd
    ) {
      return {
        action: "acknowledge_settled",
        chargeMicroUsd: usage!.costMicroUsd,
      };
    }
    return {
      action: "manual_review",
      reason: "settlement_evidence_incomplete",
    };
  }
  if (release) {
    return provablyNotDispatched && !usage
      ? { action: "acknowledge_released" }
      : { action: "manual_review", reason: "release_not_proven_safe" };
  }
  if (debit) {
    return {
      action: "manual_review",
      reason: "debit_without_reservation_release",
    };
  }
  if (provablyNotDispatched && !usage) {
    return { action: "release_reservation" };
  }
  if (costsKnown && usageMatches && usage?.costMicroUsd != null) {
    return { action: "settle_from_usage", chargeMicroUsd: usage!.costMicroUsd };
  }
  if (
    attempts.some((attempt) =>
      ["dispatched", "unknown", "failed"].includes(attempt.state),
    )
  ) {
    return { action: "defer", reason: "dispatched_cost_unknown" };
  }
  return { action: "defer", reason: "insufficient_financial_evidence" };
}

function assessUsageSafety(
  evidence: ReconciliationEvidence,
  usageMatches: boolean,
): ReconciliationDecision | null {
  const usage = evidence.usage;
  if (!usage) return null;
  if (usage.streamAccountingState === "pending") {
    return { action: "defer", reason: "usage_accounting_pending" };
  }
  const expectedApiType =
    evidence.request.apiSurface === "embeddings" ? "embeddings" : "completions";
  const successfulStatus = /^2\d\d$/.test(usage.statusCode);
  const terminalStreamState = usage.streamed
    ? usage.streamAccountingState === "finalized"
    : usage.streamAccountingState === null ||
      usage.streamAccountingState === "finalized";
  if (
    !successfulStatus ||
    (usage.errorMessage !== null && usage.errorMessage.trim().length > 0) ||
    usage.streamAccountingState === "quarantined" ||
    !terminalStreamState ||
    usage.apiType !== expectedApiType ||
    !usageMatches
  ) {
    return { action: "manual_review", reason: "usage_evidence_conflict" };
  }
  return null;
}

function calculateReconciliationCharge(
  evidence: ReconciliationEvidence,
  attempt: ReconciliationAttemptEvidence,
) {
  if (!evidence.usage) return null;
  try {
    return calculateAuthorizedPlatformCharge({
      billingTerms: captureUsageBillingTerms({
        authorizedPlatformChargeMicroUsd:
          evidence.request.authorizedPlatformChargeMicroUsd,
        fundingSource: {
          kind: "platform",
          provider: attempt.priceSnapshot.provider,
        },
        identity: {
          apiKeyId: evidence.request.apiKeyId,
          gatewayRequestId: evidence.request.id,
          generationId: evidence.request.generationId,
          surface: evidence.request.apiSurface,
          userId: evidence.request.userId,
          workspaceId: evidence.request.workspaceId,
        },
        price: attempt.priceSnapshot,
      }),
      completionTokens: evidence.usage.completionTokens,
      promptTokens: evidence.usage.promptTokens,
    });
  } catch {
    return null;
  }
}

export async function runInferenceBillingReconciliation(input?: {
  batchSize?: number;
  leaseMs?: number;
  staleAfterMs?: number;
  store?: InferenceBillingReconciliationStore;
  workerId?: string;
}) {
  const batchSize = clampInteger(input?.batchSize ?? 25, 1, 100);
  const leaseMs = clampInteger(input?.leaseMs ?? 60_000, 10_000, 15 * 60_000);
  const staleAfterMs = clampInteger(
    input?.staleAfterMs ?? 5 * 60_000,
    60_000,
    24 * 60 * 60_000,
  );
  const workerId = input?.workerId ?? randomUUID();
  const store = input?.store ?? createDrizzleReconciliationStore();
  const claimedBatch = await store.claim({
    batchSize,
    leaseMs,
    staleAfterMs,
    workerId,
  });
  const results: Array<{
    action: ReconciliationDecision["action"] | "lost_lease";
    requestId: string;
  }> = [];
  for (const claim of claimedBatch.claims) {
    try {
      const evidence = await store.loadEvidence({
        claim,
        leaseMs,
        workerId,
      });
      if (!evidence) {
        results.push({ action: "lost_lease", requestId: claim.requestId });
        continue;
      }
      const decision = resolveDecisionForAttempt(
        decideInferenceBillingReconciliation(evidence),
        claim,
      );
      const applied = await store.apply({
        claim,
        decision,
        retryDelayMs: reconciliationBackoffMs(claim.attemptCount),
        workerId,
      });
      if (applied === "stale_evidence") {
        const failureResult = await store.recordFailure({
          retryDelayMs: reconciliationBackoffMs(claim.attemptCount),
          reason: "evidence_changed_during_reconciliation",
          claim,
          workerId,
        });
        results.push({
          action:
            failureResult === "manual_review" ? "manual_review" : "lost_lease",
          requestId: claim.requestId,
        });
        continue;
      }
      results.push({
        action: applied === "applied" ? decision.action : "lost_lease",
        requestId: claim.requestId,
      });
    } catch {
      const failureResult = await store
        .recordFailure({
          retryDelayMs: reconciliationBackoffMs(claim.attemptCount),
          reason: "worker_processing_error",
          claim,
          workerId,
        })
        .catch(() => "lost_lease" as const);
      results.push({
        action:
          failureResult === "manual_review" ? "manual_review" : "lost_lease",
        requestId: claim.requestId,
      });
    }
  }
  const summary = {
    deferred: results.filter((result) => result.action === "defer").length,
    failed: results.filter((result) => result.action === "lost_lease").length,
    manual:
      claimedBatch.manualReviewIds.length +
      results.filter((result) => result.action === "manual_review").length,
    processed: results.filter((result) =>
      [
        "acknowledge_released",
        "acknowledge_settled",
        "release_reservation",
        "settle_from_usage",
      ].includes(result.action),
    ).length,
  };
  return {
    claimed: claimedBatch.claims.length,
    manualReviewIds: [
      ...claimedBatch.manualReviewIds,
      ...results
        .filter((result) => result.action === "manual_review")
        .map((result) => result.requestId),
    ],
    results,
    summary,
    workerId,
  };
}

export function resolveDecisionForAttempt(
  decision: ReconciliationDecision,
  claim: ReconciliationClaim,
): ReconciliationDecision {
  return decision.action === "defer" && claim.attemptCount >= claim.maxAttempts
    ? {
        action: "manual_review",
        reason:
          decision.reason === "dispatched_cost_unknown"
            ? "unknown_cost_retry_limit_exceeded"
            : `${decision.reason}_retry_limit_exceeded`,
      }
    : decision;
}

export function reconciliationBackoffMs(attemptCount: number) {
  const exponent = Math.max(0, Math.min(11, attemptCount - 1));
  return Math.min(24 * 60 * 60_000, 60_000 * 2 ** exponent);
}

export function reconciliationExitCode(summary: {
  failed: number;
  manual: number;
}) {
  if (summary.failed > 0) return 1;
  if (summary.manual > 0) return 2;
  return 0;
}

export function createDrizzleReconciliationStore(): InferenceBillingReconciliationStore {
  return {
    async claim(input) {
      return db.transaction(async (tx) => {
        const manuallyIsolated = await tx
          .update(inferenceBillingRequest)
          .set({
            reconciliationFencingToken: null,
            reconciliationLastError: "retry_limit_exceeded_before_claim",
            reconciliationLeaseExpiresAt: null,
            reconciliationLeaseOwner: null,
            reconciliationStatus: "manual_review",
            state: "pending_reconciliation",
          })
          .where(
            and(
              inArray(inferenceBillingRequest.state, [
                "open",
                "pending_reconciliation",
              ]),
              eq(inferenceBillingRequest.reconciliationStatus, "active"),
              gte(
                inferenceBillingRequest.reconciliationAttemptCount,
                inferenceBillingRequest.reconciliationMaxAttempts,
              ),
              or(
                isNull(inferenceBillingRequest.reconciliationLeaseExpiresAt),
                lte(
                  inferenceBillingRequest.reconciliationLeaseExpiresAt,
                  sql`now()`,
                ),
              ),
            ),
          )
          .returning({ id: inferenceBillingRequest.id });
        const rows = await tx
          .select({
            attemptCount: inferenceBillingRequest.reconciliationAttemptCount,
            maxAttempts: inferenceBillingRequest.reconciliationMaxAttempts,
            requestId: inferenceBillingRequest.id,
          })
          .from(inferenceBillingRequest)
          .where(
            and(
              inArray(inferenceBillingRequest.state, [
                "open",
                "pending_reconciliation",
              ]),
              eq(inferenceBillingRequest.reconciliationStatus, "active"),
              lt(
                inferenceBillingRequest.reconciliationAttemptCount,
                inferenceBillingRequest.reconciliationMaxAttempts,
              ),
              lte(
                inferenceBillingRequest.createdAt,
                sql`now() - (${input.staleAfterMs} * interval '1 millisecond')`,
              ),
              lte(
                inferenceBillingRequest.reconciliationNextAttemptAt,
                sql`now()`,
              ),
              or(
                isNull(inferenceBillingRequest.reconciliationLeaseExpiresAt),
                lte(
                  inferenceBillingRequest.reconciliationLeaseExpiresAt,
                  sql`now()`,
                ),
              ),
            ),
          )
          .orderBy(
            inferenceBillingRequest.reconciliationNextAttemptAt,
            inferenceBillingRequest.createdAt,
            inferenceBillingRequest.id,
          )
          .limit(input.batchSize)
          .for("update", { skipLocked: true });
        const claimed: ReconciliationClaim[] = [];
        for (const row of rows) {
          const fencingToken = randomUUID();
          const [updated] = await tx
            .update(inferenceBillingRequest)
            .set({
              reconciliationAttemptCount: row.attemptCount + 1,
              reconciliationFencingToken: fencingToken,
              reconciliationLastError: null,
              reconciliationLeaseExpiresAt: sql`now() + (${input.leaseMs} * interval '1 millisecond')`,
              reconciliationLeaseOwner: input.workerId,
            })
            .where(eq(inferenceBillingRequest.id, row.requestId))
            .returning({ id: inferenceBillingRequest.id });
          if (updated) {
            claimed.push({
              attemptCount: row.attemptCount + 1,
              fencingToken,
              maxAttempts: row.maxAttempts,
              requestId: row.requestId,
            });
          }
        }
        return {
          claims: claimed,
          manualReviewIds: manuallyIsolated.map((row) => row.id),
        };
      });
    },
    async loadEvidence(input) {
      return db.transaction(async (tx) => {
        const locked = await lockClaim(tx, input);
        if (!locked) return null;
        await tx
          .update(inferenceBillingRequest)
          .set({
            reconciliationLeaseExpiresAt: sql`now() + (${input.leaseMs} * interval '1 millisecond')`,
          })
          .where(eq(inferenceBillingRequest.id, input.claim.requestId));
        return loadEvidence(tx, input.claim.requestId);
      });
    },
    async recordFailure(input) {
      const [row] = await db
        .update(inferenceBillingRequest)
        .set({
          reconciliationLastError: input.reason.slice(0, 500),
          reconciliationFencingToken: null,
          reconciliationLeaseExpiresAt: null,
          reconciliationLeaseOwner: null,
          reconciliationNextAttemptAt: sql`now() + (${input.retryDelayMs} * interval '1 millisecond')`,
          reconciliationStatus:
            input.claim.attemptCount >= input.claim.maxAttempts
              ? "manual_review"
              : "active",
          state: "pending_reconciliation",
        })
        .where(
          and(
            eq(inferenceBillingRequest.id, input.claim.requestId),
            eq(
              inferenceBillingRequest.reconciliationLeaseOwner,
              input.workerId,
            ),
            eq(
              inferenceBillingRequest.reconciliationFencingToken,
              input.claim.fencingToken,
            ),
            eq(
              inferenceBillingRequest.reconciliationAttemptCount,
              input.claim.attemptCount,
            ),
            gt(
              inferenceBillingRequest.reconciliationLeaseExpiresAt,
              sql`now()`,
            ),
            inArray(inferenceBillingRequest.state, [
              "open",
              "pending_reconciliation",
            ]),
          ),
        )
        .returning({
          id: inferenceBillingRequest.id,
          status: inferenceBillingRequest.reconciliationStatus,
        });
      if (!row) return "lost_lease";
      return row.status === "manual_review"
        ? "manual_review"
        : "retry_scheduled";
    },
    async apply(input) {
      return db.transaction(async (tx) => {
        if (!(await lockClaim(tx, input))) return "lost_lease" as const;
        const evidence = await loadEvidence(tx, input.claim.requestId);
        if (!evidence) return "lost_lease" as const;
        const currentDecision = resolveDecisionForAttempt(
          decideInferenceBillingReconciliation(evidence),
          input.claim,
        );
        if (
          JSON.stringify(currentDecision) !== JSON.stringify(input.decision)
        ) {
          return "stale_evidence" as const;
        }
        if (currentDecision.action === "defer") {
          await tx
            .update(inferenceBillingRequest)
            .set({
              reconciliationLastError: currentDecision.reason.slice(0, 500),
              reconciliationFencingToken: null,
              reconciliationLeaseExpiresAt: null,
              reconciliationLeaseOwner: null,
              reconciliationNextAttemptAt: sql`now() + (${input.retryDelayMs} * interval '1 millisecond')`,
              reconciliationStatus: "active",
              state: "pending_reconciliation",
            })
            .where(eq(inferenceBillingRequest.id, input.claim.requestId));
          return "applied" as const;
        }
        if (currentDecision.action === "manual_review") {
          await tx
            .update(inferenceBillingRequest)
            .set({
              reconciliationFencingToken: null,
              reconciliationLastError: currentDecision.reason.slice(0, 500),
              reconciliationLeaseExpiresAt: null,
              reconciliationLeaseOwner: null,
              reconciliationStatus: "manual_review",
              state: "pending_reconciliation",
            })
            .where(eq(inferenceBillingRequest.id, input.claim.requestId));
          return "applied" as const;
        }
        if (
          currentDecision.action === "release_reservation" ||
          currentDecision.action === "acknowledge_released"
        ) {
          if (currentDecision.action === "release_reservation") {
            await releaseReservation(tx, evidence);
          }
          await tx
            .update(inferenceBillingAttempt)
            .set({ closedAt: new Date(), state: "failed" })
            .where(
              and(
                eq(
                  inferenceBillingAttempt.billingRequestId,
                  evidence.request.id,
                ),
                eq(inferenceBillingAttempt.state, "prepared"),
              ),
            );
          await closeRequest(tx, evidence.request.id, "released", 0);
          return "applied" as const;
        }
        if (currentDecision.action === "settle_from_usage") {
          await settleReservation(tx, evidence, currentDecision.chargeMicroUsd);
        }
        await closeRequest(
          tx,
          evidence.request.id,
          "settled",
          currentDecision.chargeMicroUsd,
        );
        return "applied" as const;
      });
    },
  };
}

async function lockClaim(
  tx: BillingTransaction,
  input: { claim: ReconciliationClaim; workerId: string },
) {
  const [row] = await tx
    .select({ id: inferenceBillingRequest.id })
    .from(inferenceBillingRequest)
    .where(
      and(
        eq(inferenceBillingRequest.id, input.claim.requestId),
        eq(inferenceBillingRequest.reconciliationLeaseOwner, input.workerId),
        eq(
          inferenceBillingRequest.reconciliationFencingToken,
          input.claim.fencingToken,
        ),
        eq(
          inferenceBillingRequest.reconciliationAttemptCount,
          input.claim.attemptCount,
        ),
        eq(inferenceBillingRequest.reconciliationStatus, "active"),
        gt(inferenceBillingRequest.reconciliationLeaseExpiresAt, sql`now()`),
        inArray(inferenceBillingRequest.state, [
          "open",
          "pending_reconciliation",
        ]),
      ),
    )
    .for("update")
    .limit(1);
  return row ?? null;
}

async function loadEvidence(
  tx: BillingTransaction,
  requestId: string,
): Promise<ReconciliationEvidence | null> {
  const [request] = await tx
    .select({
      apiKeyId: inferenceBillingRequest.apiKeyId,
      apiSurface: inferenceBillingRequest.apiSurface,
      authorizedPlatformChargeMicroUsd:
        inferenceBillingRequest.authorizedPlatformChargeMicroUsd,
      generationId: inferenceBillingRequest.generationId,
      id: inferenceBillingRequest.id,
      userId: inferenceBillingRequest.userId,
      workspaceId: inferenceBillingRequest.workspaceId,
    })
    .from(inferenceBillingRequest)
    .where(eq(inferenceBillingRequest.id, requestId))
    .limit(1);
  if (!request) return null;
  const attempts = await tx
    .select({
      attemptIndex: inferenceBillingAttempt.attemptIndex,
      fundingKind: inferenceBillingAttempt.fundingKind,
      modelId: inferenceBillingAttempt.modelId,
      priceSnapshot: inferenceBillingAttempt.priceSnapshot,
      provider: inferenceBillingAttempt.provider,
      providerRequestId: inferenceBillingAttempt.providerRequestId,
      state: inferenceBillingAttempt.state,
      upstreamCostMicroUsd: inferenceBillingAttempt.upstreamCostMicroUsd,
    })
    .from(inferenceBillingAttempt)
    .where(eq(inferenceBillingAttempt.billingRequestId, requestId));
  const ledger = await tx
    .select({
      amountMicroUsd: creditLedger.amountMicroUsd,
      externalId: creditLedger.externalId,
      type: creditLedger.type,
      usageEventId: creditLedger.usageEventId,
      userId: creditLedger.userId,
    })
    .from(creditLedger)
    .where(
      inArray(creditLedger.externalId, [
        platformReservationExternalId(requestId),
        platformReservationReleaseExternalId(requestId),
        `usage:${request.generationId}:debit`,
      ]),
    );
  const [usage] = await tx
    .select({
      apiKeyId: usageEvent.apiKeyId,
      apiType: usageEvent.apiType,
      costMicroUsd: usageEvent.costMicroUsd,
      errorMessage: usageEvent.errorMessage,
      id: usageEvent.id,
      isByok: usageEvent.isByok,
      model: usageEvent.model,
      completionTokens: usageEvent.completionTokens,
      promptTokens: usageEvent.promptTokens,
      provider: usageEvent.provider,
      providerRequestId: usageEvent.providerRequestId,
      statusCode: usageEvent.statusCode,
      streamAccountingState: usageEvent.streamAccountingState,
      streamed: usageEvent.streamed,
      userId: usageEvent.userId,
      workspaceId: usageEvent.workspaceId,
    })
    .from(usageEvent)
    .where(eq(usageEvent.id, request.generationId))
    .limit(1);
  return { attempts, ledger, request, usage: usage ?? null };
}

async function releaseReservation(
  tx: BillingTransaction,
  evidence: ReconciliationEvidence,
) {
  const [wallet] = await tx
    .select({ balanceMicroUsd: creditWallet.balanceMicroUsd })
    .from(creditWallet)
    .where(eq(creditWallet.userId, evidence.request.userId))
    .for("update")
    .limit(1);
  if (!wallet) throw new Error("Credit wallet does not exist.");
  const balance =
    wallet.balanceMicroUsd + evidence.request.authorizedPlatformChargeMicroUsd;
  await tx
    .update(creditWallet)
    .set({ balanceMicroUsd: balance, updatedAt: new Date() })
    .where(eq(creditWallet.userId, evidence.request.userId));
  await tx.insert(creditLedger).values({
    amountMicroUsd: evidence.request.authorizedPlatformChargeMicroUsd,
    balanceAfterMicroUsd: balance,
    description: `Reconciled unused inference reservation ${evidence.request.generationId}`,
    externalId: platformReservationReleaseExternalId(evidence.request.id),
    id: randomUUID(),
    type: "reservation_release",
    userId: evidence.request.userId,
  });
}

async function settleReservation(
  tx: BillingTransaction,
  evidence: ReconciliationEvidence,
  chargeMicroUsd: number,
) {
  const [wallet] = await tx
    .select({ balanceMicroUsd: creditWallet.balanceMicroUsd })
    .from(creditWallet)
    .where(eq(creditWallet.userId, evidence.request.userId))
    .for("update")
    .limit(1);
  if (!wallet || !evidence.usage)
    throw new Error("Settlement evidence is missing.");
  const releasedBalance =
    wallet.balanceMicroUsd + evidence.request.authorizedPlatformChargeMicroUsd;
  const finalBalance = releasedBalance - chargeMicroUsd;
  await tx
    .update(creditWallet)
    .set({ balanceMicroUsd: finalBalance, updatedAt: new Date() })
    .where(eq(creditWallet.userId, evidence.request.userId));
  await tx.insert(creditLedger).values([
    {
      amountMicroUsd: evidence.request.authorizedPlatformChargeMicroUsd,
      balanceAfterMicroUsd: releasedBalance,
      description: `Reconciled inference reservation ${evidence.request.generationId}`,
      externalId: platformReservationReleaseExternalId(evidence.request.id),
      id: randomUUID(),
      type: "reservation_release",
      userId: evidence.request.userId,
    },
    {
      amountMicroUsd: -chargeMicroUsd,
      balanceAfterMicroUsd: finalBalance,
      description: `Reconciled inference usage ${evidence.request.generationId}`,
      externalId: `usage:${evidence.request.generationId}:debit`,
      id: randomUUID(),
      type: "debit",
      usageEventId: evidence.usage.id,
      userId: evidence.request.userId,
    },
  ]);
}

async function closeRequest(
  tx: BillingTransaction,
  requestId: string,
  state: "released" | "settled",
  chargeMicroUsd: number,
) {
  await tx
    .update(inferenceBillingRequest)
    .set({
      closedAt: new Date(),
      reconciliationFencingToken: null,
      reconciliationLastError: null,
      reconciliationLeaseExpiresAt: null,
      reconciliationLeaseOwner: null,
      reconciliationStatus: "complete",
      settledPlatformChargeMicroUsd: chargeMicroUsd,
      state,
    })
    .where(eq(inferenceBillingRequest.id, requestId));
}

function clampInteger(value: number, minimum: number, maximum: number) {
  if (!Number.isSafeInteger(value)) throw new Error("Expected a safe integer.");
  return Math.max(minimum, Math.min(maximum, value));
}
