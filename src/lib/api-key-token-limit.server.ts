import { lockInferenceAdmission, assertInferenceAdmission } from "#/lib/inference-admission.server";
import { and, eq, sql } from "drizzle-orm";

import { db, type Database } from "#/db";
import { apiKey, apiKeyTokenReservation, apiKeyTokenWindow } from "#/db/schema";

const DEFAULT_PER_KEY_TOKENS_PER_MINUTE = 40_000;

export class ApiKeyTokenLimitExceededError extends Error {
  readonly code = "token_rate_limit_exceeded";

  constructor(
    readonly limit: number,
    readonly remaining: number,
    readonly resetSeconds: number,
  ) {
    super(`API key token limit exceeded. Limit is ${limit} tokens per minute.`);
    this.name = "ApiKeyTokenLimitExceededError";
  }
}

export class ApiKeyTokenReservationConflictError extends Error {
  readonly code = "token_reservation_conflict";

  constructor() {
    super("Token reservation does not match the original request.");
    this.name = "ApiKeyTokenReservationConflictError";
  }
}

export class ApiKeyNoLongerAuthorizedError extends Error {
  readonly code = "api_key_no_longer_authorized";

  constructor() {
    super("API key is no longer authorized.");
    this.name = "ApiKeyNoLongerAuthorizedError";
  }
}

export type ApiKeyTokenReservationResult = {
  bypassed: boolean;
  created: boolean;
  limit: number | null;
  remaining: number | null;
  requestId: string;
  resetSeconds: number;
  state: "reserved" | "pending_reconciliation" | "released" | "settled";
  windowStartedAt: Date | null;
};

export type ApiKeyTokenReservationOutcome =
  | { dispatched: false; kind: "failed" }
  | { dispatched: true; kind: "cancelled" | "failed" | "unknown" }
  | {
      actualTokens: 0;
      dispatched: true;
      kind: "provider_rejected_before_inference";
    }
  | { actualTokens: number; dispatched: true; kind: "succeeded" };

export function resolveApiKeyTokenReservationOutcome(
  outcome: ApiKeyTokenReservationOutcome,
) {
  if (!outcome.dispatched) return { action: "release" as const };
  if (outcome.kind === "provider_rejected_before_inference") {
    return Object.is(outcome.actualTokens, 0)
      ? { action: "settle" as const, actualTokens: 0 }
      : { action: "pending_reconciliation" as const };
  }
  if (outcome.kind !== "succeeded") {
    return { action: "pending_reconciliation" as const };
  }
  requireNonNegativeInteger(outcome.actualTokens, "actualTokens");
  return { action: "settle" as const, actualTokens: outcome.actualTokens };
}

export async function finalizeApiKeyTokenReservation(input: {
  outcome: ApiKeyTokenReservationOutcome;
  requestId: string;
}) {
  return db.transaction((tx) =>
    finalizeApiKeyTokenReservationWithTransaction(tx, input),
  );
}

type ApiKeyTokenReservationTransaction = Parameters<
  Parameters<typeof db.transaction>[0]
>[0];

export async function finalizeApiKeyTokenReservationWithTransaction(
  transaction: ApiKeyTokenReservationTransaction,
  input: {
    outcome: ApiKeyTokenReservationOutcome;
    requestId: string;
  },
) {
  const decision = resolveApiKeyTokenReservationOutcome(input.outcome);
  if (decision.action === "release")
    return closeReservationWithStore(
      transaction,
      input.requestId,
      "released",
      0,
    );
  if (decision.action === "pending_reconciliation") {
    return markApiKeyTokensPendingReconciliationWithStore(
      transaction,
      input.requestId,
    );
  }
  return closeReservationWithStore(
    transaction,
    input.requestId,
    "settled",
    decision.actualTokens,
    input.outcome.kind === "provider_rejected_before_inference",
  );
}

export function evaluateTokenReservation(input: {
  estimatedTokens: number;
  limit: number;
  reservedTokens: number;
  settledTokens: number;
}) {
  requirePositiveInteger(input.estimatedTokens, "estimatedTokens");
  requirePositiveInteger(input.limit, "limit");
  requireNonNegativeInteger(input.reservedTokens, "reservedTokens");
  requireNonNegativeInteger(input.settledTokens, "settledTokens");
  const remaining = Math.max(
    0,
    input.limit - input.reservedTokens - input.settledTokens,
  );
  return {
    allowed: input.estimatedTokens <= remaining,
    remaining,
    remainingAfterReservation: Math.max(0, remaining - input.estimatedTokens),
  };
}

export function applyTokenReservationSettlement(input: {
  actualTokens: number;
  reservedByRequest: number;
  reservedTokens: number;
  settledTokens: number;
}) {
  requireNonNegativeInteger(input.actualTokens, "actualTokens");
  requirePositiveInteger(input.reservedByRequest, "reservedByRequest");
  requireNonNegativeInteger(input.reservedTokens, "reservedTokens");
  requireNonNegativeInteger(input.settledTokens, "settledTokens");
  if (input.reservedTokens < input.reservedByRequest) {
    throw new ApiKeyTokenReservationConflictError();
  }
  return {
    reservedTokens: input.reservedTokens - input.reservedByRequest,
    settledTokens: input.settledTokens + input.actualTokens,
  };
}

export function getTokenLimitWindow(now = new Date()) {
  const windowStartedAt = new Date(now);
  windowStartedAt.setUTCSeconds(0, 0);
  return {
    resetSeconds: Math.max(
      1,
      Math.ceil((windowStartedAt.getTime() + 60_000 - now.getTime()) / 1_000),
    ),
    windowStartedAt,
  };
}

export async function reserveApiKeyTokens(input: {
  apiKeyId: string;
  estimatedTokens: number;
  admissionId?: string;
  cachedRequest?: boolean;
  generationId?: string;
  estimatedCostMicroUsd?: number | null;
  modelId?: string;
  includeByokUsageInLimits: boolean;
  isByok: boolean;
  now?: Date;
  requestId: string;
}, database: Pick<Database, 'transaction'> = db): Promise<ApiKeyTokenReservationResult> {
  requirePositiveInteger(input.estimatedTokens, "estimatedTokens");
  if (input.cachedRequest && (input.estimatedTokens !== 1 || input.estimatedCostMicroUsd !== 0 || input.isByok)) {
    throw new TypeError("Cached admissions must use one marker token, zero cost, and no provider credential.");
  }
  requireRequestId(input.requestId);
  const now = input.now ?? new Date();
  const { resetSeconds, windowStartedAt } = getTokenLimitWindow(now);
  return database.transaction(async (tx) => {
    await lockInferenceAdmission(tx, input.apiKeyId);
    const [key] = await tx
      .select({
        id: apiKey.id, workspaceId: apiKey.workspaceId, allowedModels: apiKey.allowedModels,
        requestsPerMinute: apiKey.requestsPerMinute, monthlyBudgetMicroUsd: apiKey.monthlyBudgetMicroUsd,
        budgetResetInterval: apiKey.budgetResetInterval, includeByokUsageInLimits: apiKey.includeByokUsageInLimits,
        disabledAt: apiKey.disabledAt,
        expiresAt: apiKey.expiresAt,
        revokedAt: apiKey.revokedAt,
        tokensPerMinute: apiKey.tokensPerMinute,
      })
      .from(apiKey)
      .where(eq(apiKey.id, input.apiKeyId))
      .for("update")
      .limit(1);
    if (
      !key ||
      key.disabledAt ||
      key.revokedAt ||
      (key.expiresAt && key.expiresAt <= now)
    ) {
      throw new ApiKeyNoLongerAuthorizedError();
    }

    const countsTowardLimit = !input.cachedRequest && !(input.isByok && !key.includeByokUsageInLimits);
    const limit = normalizeTokenLimit(key.tokensPerMinute);
    const [existing] = await tx
      .select()
      .from(apiKeyTokenReservation)
      .where(eq(apiKeyTokenReservation.id, input.requestId))
      .limit(1);
    if (existing) {
      if (
        existing.apiKeyId !== input.apiKeyId ||
        existing.reservedTokens !== input.estimatedTokens ||
        existing.countsTowardLimit !== countsTowardLimit
      ) {
        throw new ApiKeyTokenReservationConflictError();
      }
      const [window] = await tx
        .select()
        .from(apiKeyTokenWindow)
        .where(
          and(
            eq(apiKeyTokenWindow.apiKeyId, existing.apiKeyId),
            eq(apiKeyTokenWindow.windowStartedAt, existing.windowStartedAt),
          ),
        )
        .limit(1);
      return {
        bypassed: !countsTowardLimit,
        created: false,
        limit: countsTowardLimit ? limit : null,
        remaining: countsTowardLimit
          ? Math.max(
              0,
              limit -
                (window?.reservedTokens ?? 0) -
                (window?.settledTokens ?? 0),
            )
          : null,
        requestId: input.requestId,
        resetSeconds,
        state: existing.state,
        windowStartedAt: existing.windowStartedAt,
      };
    }

    await assertInferenceAdmission(tx, { key, admissionId: input.admissionId ?? input.requestId,
      estimatedCostMicroUsd: input.estimatedCostMicroUsd ?? null, isByok: input.isByok, modelId: input.modelId, cachedRequest: input.cachedRequest, now });
    await tx
      .insert(apiKeyTokenWindow)
      .values({ apiKeyId: input.apiKeyId, windowStartedAt })
      .onConflictDoNothing();
    if (input.cachedRequest) {
      // Released in the admission transaction: counted for RPM, never a money/TPM hold.
      await tx.insert(apiKeyTokenReservation).values({
        id: input.requestId, apiKeyId: key.id, workspaceId: key.workspaceId,
        admissionId: input.admissionId ?? input.requestId, generationId: input.generationId,
        estimatedCostMicroUsd: 0, isByok: false, reservedTokens: 1,
        countsTowardLimit: false, actualTokens: 0, state: "released", closedAt: now, windowStartedAt,
      });
      return { bypassed: true, created: true, limit: null, remaining: null,
        requestId: input.requestId, resetSeconds, state: "released", windowStartedAt };
    }
    const [window] = await tx
      .select()
      .from(apiKeyTokenWindow)
      .where(
        and(
          eq(apiKeyTokenWindow.apiKeyId, input.apiKeyId),
          eq(apiKeyTokenWindow.windowStartedAt, windowStartedAt),
        ),
      )
      .for("update")
      .limit(1);
    if (!window) throw new Error("Token limit window was not created.");
    const decision = countsTowardLimit
      ? evaluateTokenReservation({
          estimatedTokens: input.estimatedTokens,
          limit,
          reservedTokens: window.reservedTokens,
          settledTokens: window.settledTokens,
        })
      : null;
    if (decision && !decision.allowed) {
      throw new ApiKeyTokenLimitExceededError(
        limit,
        decision.remaining,
        resetSeconds,
      );
    }
    await tx.insert(apiKeyTokenReservation).values({
      admissionId: input.admissionId ?? input.requestId, generationId: input.generationId,
      workspaceId: key.workspaceId, estimatedCostMicroUsd: input.estimatedCostMicroUsd ?? null,
      isByok: input.isByok,
      apiKeyId: input.apiKeyId,
      countsTowardLimit,
      id: input.requestId,
      reservedTokens: input.estimatedTokens,
      windowStartedAt,
    });
    if (countsTowardLimit) {
      await tx
        .update(apiKeyTokenWindow)
        .set({
          reservedTokens: sql`${apiKeyTokenWindow.reservedTokens} + ${input.estimatedTokens}`,
          updatedAt: now,
        })
        .where(
          and(
            eq(apiKeyTokenWindow.apiKeyId, input.apiKeyId),
            eq(apiKeyTokenWindow.windowStartedAt, windowStartedAt),
          ),
        );
    }
    return {
      bypassed: !countsTowardLimit,
      created: true,
      limit: countsTowardLimit ? limit : null,
      remaining: decision?.remainingAfterReservation ?? null,
      requestId: input.requestId,
      resetSeconds,
      state: "reserved",
      windowStartedAt,
    };
  });
}

export async function markApiKeyTokenReservationDispatched(
  input: { apiKeyId: string; now?: Date; requestId: string },
  database: Pick<Database, 'transaction'> = db,
) {
  requireRequestId(input.requestId);
  const now = input.now ?? new Date();
  return database.transaction(async (tx) => {
    const [key] = await tx
      .select({
        disabledAt: apiKey.disabledAt,
        expiresAt: apiKey.expiresAt,
        revokedAt: apiKey.revokedAt,
      })
      .from(apiKey)
      .where(eq(apiKey.id, input.apiKeyId))
      .for("update")
      .limit(1);
    if (
      !key ||
      key.disabledAt ||
      key.revokedAt ||
      (key.expiresAt && key.expiresAt <= now)
    ) {
      throw new ApiKeyNoLongerAuthorizedError();
    }
    const [reservation] = await tx
      .select()
      .from(apiKeyTokenReservation)
      .where(eq(apiKeyTokenReservation.id, input.requestId))
      .for("update")
      .limit(1);
    if (
      !reservation ||
      reservation.apiKeyId !== input.apiKeyId ||
      reservation.state !== "reserved"
    ) {
      throw new ApiKeyTokenReservationConflictError();
    }
    if (reservation.dispatchedAt) {
      return { changed: false, dispatchedAt: reservation.dispatchedAt };
    }
    const dispatchedAt = new Date();
    await tx
      .update(apiKeyTokenReservation)
      .set({ dispatchedAt })
      .where(eq(apiKeyTokenReservation.id, input.requestId));
    return { changed: true, dispatchedAt };
  });
}

export async function settleApiKeyTokens(input: {
  actualTokens: number;
  requestId: string;
}, database: Pick<Database, 'transaction'> = db) {
  requireNonNegativeInteger(input.actualTokens, "actualTokens");
  return closeReservation(input.requestId, "settled", input.actualTokens, database);
}

export async function releaseApiKeyTokens(requestId: string) {
  return closeReservation(requestId, "released", 0);
}

export async function markApiKeyTokensPendingReconciliation(requestId: string) {
  requireRequestId(requestId);
  return db.transaction((tx) =>
    markApiKeyTokensPendingReconciliationWithStore(tx, requestId),
  );
}

async function markApiKeyTokensPendingReconciliationWithStore(
  store: ApiKeyTokenReservationTransaction,
  requestId: string,
) {
  requireRequestId(requestId);
  const [reservation] = await store
      .select()
      .from(apiKeyTokenReservation)
      .where(eq(apiKeyTokenReservation.id, requestId))
      .for("update")
      .limit(1);
  if (!reservation) return { changed: false, state: "missing" as const };
  if (reservation.state === "reserved") {
    await store
      .update(apiKeyTokenReservation)
      .set({ state: "pending_reconciliation" })
      .where(eq(apiKeyTokenReservation.id, requestId));
    return { changed: true, state: "pending_reconciliation" as const };
  }
  return { changed: false, state: reservation.state };
}

async function closeReservation(
  requestId: string,
  state: "released" | "settled",
  actualTokens: number,
  database: Pick<Database, 'transaction'> = db,
) {
  requireRequestId(requestId);
  return database.transaction((tx) =>
    closeReservationWithStore(tx, requestId, state, actualTokens),
  );
}

async function closeReservationWithStore(
  store: ApiKeyTokenReservationTransaction,
  requestId: string,
  state: "released" | "settled",
  actualTokens: number,
  requireDispatched = false,
) {
  requireRequestId(requestId);
  const [reservation] = await store
    .select()
    .from(apiKeyTokenReservation)
    .where(eq(apiKeyTokenReservation.id, requestId))
    .for("update")
    .limit(1);
  if (!reservation) return { changed: false, state: "missing" as const };
  if (requireDispatched && !reservation.dispatchedAt) {
    throw new ApiKeyTokenReservationConflictError();
  }
  if (reservation.state === "released" || reservation.state === "settled") {
    if (
      reservation.state !== state ||
      reservation.actualTokens !== actualTokens
    ) {
      throw new ApiKeyTokenReservationConflictError();
    }
    return { changed: false, state };
  }
  if (state === "released" && reservation.dispatchedAt) {
    throw new ApiKeyTokenReservationConflictError();
  }
  if (!reservation.countsTowardLimit) {
    await store
      .update(apiKeyTokenReservation)
      .set({ actualTokens, closedAt: new Date(), state })
      .where(eq(apiKeyTokenReservation.id, requestId));
    return { changed: true, state };
  }
  const [window] = await store
    .select()
    .from(apiKeyTokenWindow)
    .where(
      and(
        eq(apiKeyTokenWindow.apiKeyId, reservation.apiKeyId),
        eq(apiKeyTokenWindow.windowStartedAt, reservation.windowStartedAt),
      ),
    )
    .for("update")
    .limit(1);
  if (!window) {
    throw new ApiKeyTokenReservationConflictError();
  }
  const nextWindow = applyTokenReservationSettlement({
    actualTokens,
    reservedByRequest: reservation.reservedTokens,
    reservedTokens: window.reservedTokens,
    settledTokens: window.settledTokens,
  });
  await store
    .update(apiKeyTokenWindow)
    .set({
      reservedTokens: nextWindow.reservedTokens,
      settledTokens: nextWindow.settledTokens,
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(apiKeyTokenWindow.apiKeyId, reservation.apiKeyId),
        eq(apiKeyTokenWindow.windowStartedAt, reservation.windowStartedAt),
      ),
    );
  await store
    .update(apiKeyTokenReservation)
    .set({ actualTokens, closedAt: new Date(), state })
    .where(eq(apiKeyTokenReservation.id, requestId));
  return { changed: true, state };
}

export function applyApiKeyTokenLimitHeaders(
  response: Response,
  input: { limit: number; remaining: number; resetSeconds: number },
) {
  response.headers.set("retry-after", String(input.resetSeconds));
  response.headers.set("x-ratelimit-limit-tokens", String(input.limit));
  response.headers.set("x-ratelimit-remaining-tokens", String(input.remaining));
  response.headers.set("x-ratelimit-reset-tokens", String(input.resetSeconds));
}

function normalizeTokenLimit(value: number | null) {
  if (value && Number.isSafeInteger(value) && value > 0) return value;
  const configured = Number(process.env.PER_KEY_TOKENS_PER_MINUTE);
  return Number.isSafeInteger(configured) && configured > 0
    ? configured
    : DEFAULT_PER_KEY_TOKENS_PER_MINUTE;
}

function requireRequestId(value: string) {
  if (!value.trim() || value.length > 255) {
    throw new TypeError("requestId must contain 1 to 255 characters.");
  }
}

function requirePositiveInteger(value: number, name: string) {
  if (!Number.isSafeInteger(value) || value <= 0) {
    throw new TypeError(`${name} must be a positive safe integer.`);
  }
}

function requireNonNegativeInteger(value: number, name: string) {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new TypeError(`${name} must be a non-negative safe integer.`);
  }
}
