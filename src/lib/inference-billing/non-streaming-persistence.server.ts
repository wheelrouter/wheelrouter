import { randomUUID } from "node:crypto";

import { and, eq, inArray, notExists } from "drizzle-orm";

import { db } from "#/db";
import { inferenceBillingAttempt, inferenceBillingRequest } from "#/db/schema";
import {
  captureUsageBillingTerms,
  type UsageBillingTerms,
  type UsagePriceVersion,
} from "./usage-billing-terms";

export type BillingRequestSnapshot = {
  apiKeyId: string | null;
  apiSurface: UsageBillingTerms["identity"]["surface"];
  authorizedPlatformChargeMicroUsd: number;
  generationId: string;
  id: string;
  state?: string;
  userId: string;
  workspaceId: string | null;
};

export type BillingAttemptSnapshot = {
  attemptIndex: number;
  billingRequestId: string;
  byokCredentialId: string | null;
  endpointRef: string | null;
  fundingKind: UsageBillingTerms["fundingSource"]["kind"];
  id?: string;
  modelId: string;
  priceSnapshot: UsagePriceVersion & { schemaVersion: 1 };
  provider: string;
  providerChannelId?: string | null;
  state?: string;
  upstreamModelId: string | null;
};

export type InferenceBillingPersistenceStore = {
  insertAttempt(
    value: BillingAttemptSnapshot & { id: string; state: "prepared" },
  ): Promise<void>;
  insertRequest(
    value: BillingRequestSnapshot & { state: "open" },
  ): Promise<void>;
  readAttempt(
    requestId: string,
    attemptIndex: number,
  ): Promise<BillingAttemptSnapshot | null>;
  readFirstAttempt(requestId: string): Promise<BillingAttemptSnapshot | null>;
  readRequest(generationId: string): Promise<BillingRequestSnapshot | null>;
};

export type InferenceBillingLifecycleStore = {
  dispatchAttempt(input: {
    attemptIndex: number;
    requestId: string;
  }): Promise<string | null>;
  finalizeAttempt(input: {
    attemptIndex: number;
    closedAt: Date;
    providerRequestId: string | null;
    requestId: string;
    upstreamCostEvidence: "provider_reported" | "price_calculated";
    upstreamCostMicroUsd: number;
  } & (
    | { attemptId: string; providerChannelId: string }
    | { attemptId?: never; providerChannelId?: never }
  )): Promise<string | null>;
  markAttemptsUnknown(requestId: string): Promise<number>;
  markRequestPending(requestId: string): Promise<string | null>;
  failAttempt(input: {
    attemptIndex: number;
    closedAt: Date;
    expectedState?: "prepared";
    requestId: string;
  }): Promise<string | null>;
  releaseRequest(input: {
    closedAt: Date;
    requestId: string;
  }): Promise<string | null>;
  settleRequest(input: {
    closedAt: Date;
    platformChargeMicroUsd: number;
    requestId: string;
  }): Promise<string | null>;
};

export type PrepareInferenceBillingAttemptInput = {
  allowAdditionalAttempt?: boolean;
  attemptIndex: number;
  endpointRef: string | null;
  providerChannelId?: string | null;
  terms: UsageBillingTerms;
  upstreamModelId: string | null;
};

export class InferenceBillingReplayConflictError extends Error {
  readonly code = "inference_billing_replay_conflict";

  constructor() {
    super("Inference billing request has already been dispatched or closed.");
    this.name = "InferenceBillingReplayConflictError";
  }
}

export async function prepareInferenceBillingAttempt(
  input: PrepareInferenceBillingAttemptInput,
) {
  return db.transaction(async (tx) =>
    prepareInferenceBillingAttemptWithStore(
      createDrizzlePersistenceStore(tx),
      input,
    ),
  );
}

export async function markInferenceBillingAttemptDispatched(input: {
  attemptIndex: number;
  requestId: string;
}) {
  return markInferenceBillingAttemptDispatchedWithStore(
    createDrizzleLifecycleStore(db),
    input,
  );
}

export async function markInferenceBillingAttemptDispatchedWithStore(
  store: InferenceBillingLifecycleStore,
  input: { attemptIndex: number; requestId: string },
) {
  const attemptId = await store.dispatchAttempt(input);
  if (!attemptId) throw new InferenceBillingReplayConflictError();
  return { attemptId };
}

export async function markInferenceBillingPendingReconciliation(input: {
  requestId: string;
}) {
  await db.transaction((tx) =>
    markInferenceBillingPendingReconciliationWithStore(
      createDrizzleLifecycleStore(tx),
      input,
    ),
  );
}

export async function markInferenceBillingPendingReconciliationWithStore(
  store: InferenceBillingLifecycleStore,
  input: { requestId: string },
) {
  const attemptCount = await store.markAttemptsUnknown(input.requestId);
  if (attemptCount === 0) throw new InferenceBillingReplayConflictError();
  const requestId = await store.markRequestPending(input.requestId);
  if (!requestId) throw new InferenceBillingReplayConflictError();
}

export async function finalizeInferenceBillingRequest(input: {
  attemptIndex: number;
  platformChargeMicroUsd: number;
  providerRequestId?: string | null;
  requestId: string;
  upstreamCostMicroUsd: number;
}) {
  await db.transaction((tx) =>
    finalizeInferenceBillingRequestWithStore(
      createDrizzleLifecycleStore(tx),
      input,
    ),
  );
}

export type FinalizeInferenceBillingAttemptAtZeroCostInput = {
  attemptId: string;
  attemptIndex: number;
  providerChannelId: string;
  providerRequestId?: string | null;
  requestId: string;
  upstreamCostEvidence: "provider_reported" | "price_calculated";
};

export async function finalizeInferenceBillingAttemptAtZeroCost(
  input: FinalizeInferenceBillingAttemptAtZeroCostInput,
) {
  return db.transaction((tx) =>
    finalizeInferenceBillingAttemptAtZeroCostWithStore(
      createDrizzleLifecycleStore(tx),
      input,
    ),
  );
}

export async function finalizeInferenceBillingAttemptAtZeroCostWithStore(
  store: InferenceBillingLifecycleStore,
  input: FinalizeInferenceBillingAttemptAtZeroCostInput,
) {
  assertNonBlankAttemptIdentity("attemptId", input.attemptId);
  assertNonBlankAttemptIdentity("providerChannelId", input.providerChannelId);
  const attemptId = await store.finalizeAttempt({
    attemptId: input.attemptId,
    attemptIndex: input.attemptIndex,
    closedAt: new Date(),
    providerChannelId: input.providerChannelId,
    providerRequestId: input.providerRequestId ?? null,
    requestId: input.requestId,
    upstreamCostEvidence: input.upstreamCostEvidence,
    upstreamCostMicroUsd: 0,
  });
  if (!attemptId) throw new InferenceBillingReplayConflictError();
  return { attemptId };
}

function assertNonBlankAttemptIdentity(
  field: "attemptId" | "providerChannelId",
  value: string,
) {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new TypeError(`${field} must be a non-empty string.`);
  }
}

export async function finalizeInferenceBillingRequestPendingReconciliation(input: {
  attemptIndex: number;
  platformChargeMicroUsd: number;
  providerRequestId?: string | null;
  requestId: string;
  upstreamCostMicroUsd: number;
}) {
  await db.transaction((tx) =>
    finalizeInferenceBillingRequestPendingReconciliationWithStore(
      createDrizzleLifecycleStore(tx),
      input,
    ),
  );
}

export async function finalizeInferenceBillingRequestPendingReconciliationWithStore(
  store: InferenceBillingLifecycleStore,
  input: {
    attemptIndex: number;
    platformChargeMicroUsd: number;
    providerRequestId?: string | null;
    requestId: string;
    upstreamCostMicroUsd: number;
  },
) {
  const attemptId = await store.finalizeAttempt({
    attemptIndex: input.attemptIndex,
    closedAt: new Date(),
    providerRequestId: input.providerRequestId ?? null,
    requestId: input.requestId,
    upstreamCostEvidence: "price_calculated",
    upstreamCostMicroUsd: input.upstreamCostMicroUsd,
  });
  if (!attemptId) throw new InferenceBillingReplayConflictError();
  await markInferenceBillingPendingReconciliationWithStore(store, {
    requestId: input.requestId,
  });
}

export async function releaseInferenceBillingRequest(input: {
  attemptIndex: number;
  requestId: string;
}) {
  await db.transaction((tx) =>
    releaseInferenceBillingRequestWithStore(
      createDrizzleLifecycleStore(tx),
      input,
    ),
  );
}

export async function failInferenceBillingAttempt(input: {
  attemptIndex: number;
  requestId: string;
}) {
  const attemptId = await createDrizzleLifecycleStore(db).failAttempt({
    ...input,
    closedAt: new Date(),
  });
  if (!attemptId) throw new InferenceBillingReplayConflictError();
  return { attemptId };
}

export async function releaseInferenceBillingRequestWithStore(
  store: InferenceBillingLifecycleStore,
  input: { attemptIndex: number; requestId: string },
) {
  const closedAt = new Date();
  const attemptId = await store.failAttempt({
    ...input,
    closedAt,
    expectedState: "prepared",
  });
  if (!attemptId) throw new InferenceBillingReplayConflictError();
  const requestId = await store.releaseRequest({
    closedAt,
    requestId: input.requestId,
  });
  if (!requestId) throw new InferenceBillingReplayConflictError();
  return { attemptId, requestId };
}

export async function finalizeInferenceBillingRequestWithStore(
  store: InferenceBillingLifecycleStore,
  input: {
    attemptIndex: number;
    platformChargeMicroUsd: number;
    providerRequestId?: string | null;
    requestId: string;
    upstreamCostMicroUsd: number;
  },
) {
  const closedAt = new Date();
  const attemptId = await store.finalizeAttempt({
    attemptIndex: input.attemptIndex,
    closedAt,
    providerRequestId: input.providerRequestId ?? null,
    requestId: input.requestId,
    upstreamCostEvidence: "price_calculated",
    upstreamCostMicroUsd: input.upstreamCostMicroUsd,
  });
  if (!attemptId) throw new InferenceBillingReplayConflictError();
  const requestId = await store.settleRequest({
    closedAt,
    platformChargeMicroUsd: input.platformChargeMicroUsd,
    requestId: input.requestId,
  });
  if (!requestId) throw new InferenceBillingReplayConflictError();
  return { attemptId, requestId };
}

export async function prepareInferenceBillingAttemptWithStore(
  store: InferenceBillingPersistenceStore,
  input: PrepareInferenceBillingAttemptInput,
) {
  if (!Number.isSafeInteger(input.attemptIndex) || input.attemptIndex < 0) {
    throw new Error("Billing attempt index must be a non-negative integer.");
  }
  if (
    input.providerChannelId != null &&
    (typeof input.providerChannelId !== "string" ||
      input.providerChannelId.trim().length === 0)
  ) {
    throw new TypeError("providerChannelId must be a non-empty string or null.");
  }
  const terms = captureUsageBillingTerms(input.terms);
  const request = toRequestSnapshot(terms);
  let existingRequest = await store.readRequest(terms.identity.generationId);
  if (existingRequest) {
    assertRequestReplay(existingRequest, request);
  } else {
    await store.insertRequest(request);
    existingRequest = await store.readRequest(terms.identity.generationId);
    if (!existingRequest) {
      throw new Error("Prepared inference billing request was not persisted.");
    }
    assertRequestReplay(existingRequest, request);
  }

  if (existingRequest.state && existingRequest.state !== "open") {
    throw new InferenceBillingReplayConflictError();
  }

  const attempt = toAttemptSnapshot(input, terms);
  let existingAttempt = await store.readAttempt(
    terms.identity.gatewayRequestId,
    input.attemptIndex,
  );
  if (existingAttempt) {
    assertAttemptReplay(existingAttempt, attempt);
  } else {
    if (
      !input.allowAdditionalAttempt &&
      (await store.readFirstAttempt(terms.identity.gatewayRequestId))
    ) {
      throw new InferenceBillingReplayConflictError();
    }
    await store.insertAttempt(attempt);
    existingAttempt = await store.readAttempt(
      terms.identity.gatewayRequestId,
      input.attemptIndex,
    );
    if (!existingAttempt) {
      throw new Error("Prepared inference billing attempt was not persisted.");
    }
    assertAttemptReplay(existingAttempt, attempt);
  }

  if (existingAttempt.state && existingAttempt.state !== "prepared") {
    throw new InferenceBillingReplayConflictError();
  }

  return {
    attemptId: existingAttempt.id ?? attempt.id,
    requestId: request.id,
    terms,
  };
}

function toRequestSnapshot(terms: UsageBillingTerms) {
  return {
    apiKeyId: terms.identity.apiKeyId,
    apiSurface: terms.identity.surface,
    authorizedPlatformChargeMicroUsd: terms.authorizedPlatformChargeMicroUsd,
    generationId: terms.identity.generationId,
    id: terms.identity.gatewayRequestId,
    state: "open" as const,
    userId: terms.identity.userId,
    workspaceId: terms.identity.workspaceId,
  };
}

function toAttemptSnapshot(
  input: PrepareInferenceBillingAttemptInput,
  terms: UsageBillingTerms,
) {
  return {
    attemptIndex: input.attemptIndex,
    billingRequestId: terms.identity.gatewayRequestId,
    byokCredentialId:
      terms.fundingSource.kind === "byok"
        ? terms.fundingSource.credentialId
        : null,
    endpointRef: input.endpointRef,
    fundingKind: terms.fundingSource.kind,
    id: randomUUID(),
    modelId: terms.price.modelId,
    priceSnapshot: { ...terms.price, schemaVersion: 1 as const },
    provider: terms.price.provider,
    providerChannelId: input.providerChannelId ?? null,
    state: "prepared" as const,
    upstreamModelId: input.upstreamModelId,
  };
}

function assertRequestReplay(
  actual: BillingRequestSnapshot,
  expected: BillingRequestSnapshot,
) {
  for (const key of [
    "id",
    "generationId",
    "userId",
    "workspaceId",
    "apiKeyId",
    "apiSurface",
    "authorizedPlatformChargeMicroUsd",
  ] as const) {
    if (actual[key] !== expected[key]) {
      throw new InferenceBillingReplayConflictError();
    }
  }
}

function assertAttemptReplay(
  actual: BillingAttemptSnapshot,
  expected: BillingAttemptSnapshot,
) {
  const scalarKeys = [
    "billingRequestId",
    "attemptIndex",
    "modelId",
    "provider",
    "providerChannelId",
    "upstreamModelId",
    "endpointRef",
    "fundingKind",
    "byokCredentialId",
  ] as const;
  if (
    scalarKeys.some((key) =>
      key === "providerChannelId"
        ? (actual[key] ?? null) !== (expected[key] ?? null)
        : actual[key] !== expected[key],
    ) ||
    stableJson(actual.priceSnapshot) !== stableJson(expected.priceSnapshot)
  ) {
    throw new InferenceBillingReplayConflictError();
  }
}

function stableJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableJson).join(",")}]`;
  if (value && typeof value === "object") {
    return `{${Object.entries(value as Record<string, unknown>)
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([key, entry]) => `${JSON.stringify(key)}:${stableJson(entry)}`)
      .join(",")}}`;
  }
  return JSON.stringify(value);
}

export function createDrizzlePersistenceStore(
  tx: Parameters<Parameters<typeof db.transaction>[0]>[0],
): InferenceBillingPersistenceStore {
  return {
    async insertRequest(value) {
      await tx
        .insert(inferenceBillingRequest)
        .values(value)
        .onConflictDoNothing();
    },
    async insertAttempt(value) {
      await tx
        .insert(inferenceBillingAttempt)
        .values(value)
        .onConflictDoNothing();
    },
    async readRequest(generationId) {
      const [row] = await tx
        .select({
          apiKeyId: inferenceBillingRequest.apiKeyId,
          apiSurface: inferenceBillingRequest.apiSurface,
          authorizedPlatformChargeMicroUsd:
            inferenceBillingRequest.authorizedPlatformChargeMicroUsd,
          generationId: inferenceBillingRequest.generationId,
          id: inferenceBillingRequest.id,
          state: inferenceBillingRequest.state,
          userId: inferenceBillingRequest.userId,
          workspaceId: inferenceBillingRequest.workspaceId,
        })
        .from(inferenceBillingRequest)
        .where(eq(inferenceBillingRequest.generationId, generationId))
        .for("update")
        .limit(1);
      return row ?? null;
    },
    async readAttempt(requestId, attemptIndex) {
      const [row] = await tx
        .select({
          attemptIndex: inferenceBillingAttempt.attemptIndex,
          billingRequestId: inferenceBillingAttempt.billingRequestId,
          byokCredentialId: inferenceBillingAttempt.byokCredentialId,
          endpointRef: inferenceBillingAttempt.endpointRef,
          fundingKind: inferenceBillingAttempt.fundingKind,
          id: inferenceBillingAttempt.id,
          modelId: inferenceBillingAttempt.modelId,
          priceSnapshot: inferenceBillingAttempt.priceSnapshot,
          provider: inferenceBillingAttempt.provider,
          providerChannelId: inferenceBillingAttempt.providerChannelId,
          state: inferenceBillingAttempt.state,
          upstreamModelId: inferenceBillingAttempt.upstreamModelId,
        })
        .from(inferenceBillingAttempt)
        .where(
          and(
            eq(inferenceBillingAttempt.billingRequestId, requestId),
            eq(inferenceBillingAttempt.attemptIndex, attemptIndex),
          ),
        )
        .for("update")
        .limit(1);
      return row ?? null;
    },
    async readFirstAttempt(requestId) {
      const [row] = await tx
        .select({
          attemptIndex: inferenceBillingAttempt.attemptIndex,
          billingRequestId: inferenceBillingAttempt.billingRequestId,
          byokCredentialId: inferenceBillingAttempt.byokCredentialId,
          endpointRef: inferenceBillingAttempt.endpointRef,
          fundingKind: inferenceBillingAttempt.fundingKind,
          id: inferenceBillingAttempt.id,
          modelId: inferenceBillingAttempt.modelId,
          priceSnapshot: inferenceBillingAttempt.priceSnapshot,
          provider: inferenceBillingAttempt.provider,
          providerChannelId: inferenceBillingAttempt.providerChannelId,
          state: inferenceBillingAttempt.state,
          upstreamModelId: inferenceBillingAttempt.upstreamModelId,
        })
        .from(inferenceBillingAttempt)
        .where(eq(inferenceBillingAttempt.billingRequestId, requestId))
        .limit(1);
      return row ?? null;
    },
  };
}

export function createDrizzleLifecycleStore(
  database: Pick<typeof db, "update">,
): InferenceBillingLifecycleStore {
  return {
    async dispatchAttempt(input) {
      const [row] = await database
        .update(inferenceBillingAttempt)
        .set({ state: "dispatched" })
        .where(
          and(
            eq(inferenceBillingAttempt.billingRequestId, input.requestId),
            eq(inferenceBillingAttempt.attemptIndex, input.attemptIndex),
            eq(inferenceBillingAttempt.state, "prepared"),
          ),
        )
        .returning({ id: inferenceBillingAttempt.id });
      return row?.id ?? null;
    },
    async finalizeAttempt(input) {
      const [row] = await database
        .update(inferenceBillingAttempt)
        .set({
          closedAt: input.closedAt,
          providerRequestId: input.providerRequestId,
          state: "finalized",
          upstreamCostEvidence: input.upstreamCostEvidence,
          upstreamCostMicroUsd: input.upstreamCostMicroUsd,
        })
        .where(
          and(
            input.attemptId
              ? eq(inferenceBillingAttempt.id, input.attemptId)
              : undefined,
            eq(inferenceBillingAttempt.billingRequestId, input.requestId),
            eq(inferenceBillingAttempt.attemptIndex, input.attemptIndex),
            input.providerChannelId
              ? eq(
                  inferenceBillingAttempt.providerChannelId,
                  input.providerChannelId,
                )
              : undefined,
            eq(inferenceBillingAttempt.state, "dispatched"),
          ),
        )
        .returning({ id: inferenceBillingAttempt.id });
      return row?.id ?? null;
    },
    async markAttemptsUnknown(requestId) {
      const rows = await database
        .update(inferenceBillingAttempt)
        .set({
          closedAt: new Date(),
          providerRequestId: null,
          state: "unknown",
          upstreamCostEvidence: "unknown",
          upstreamCostMicroUsd: null,
        })
        .where(
          and(
            eq(inferenceBillingAttempt.billingRequestId, requestId),
            inArray(inferenceBillingAttempt.state, ["prepared", "dispatched"]),
          ),
        )
        .returning({ id: inferenceBillingAttempt.id });
      return rows.length;
    },
    async markRequestPending(requestId) {
      const [row] = await database
        .update(inferenceBillingRequest)
        .set({ state: "pending_reconciliation" })
        .where(
          and(
            eq(inferenceBillingRequest.id, requestId),
            eq(inferenceBillingRequest.state, "open"),
          ),
        )
        .returning({ id: inferenceBillingRequest.id });
      return row?.id ?? null;
    },
    async failAttempt(input) {
      const [row] = await database
        .update(inferenceBillingAttempt)
        .set({
          closedAt: input.closedAt,
          state: "failed",
          upstreamCostEvidence: "unknown",
          upstreamCostMicroUsd: null,
        })
        .where(
          and(
            eq(inferenceBillingAttempt.billingRequestId, input.requestId),
            eq(inferenceBillingAttempt.attemptIndex, input.attemptIndex),
            input.expectedState
              ? eq(inferenceBillingAttempt.state, input.expectedState)
              : inArray(inferenceBillingAttempt.state, [
                  "prepared",
                  "dispatched",
                ]),
          ),
        )
        .returning({ id: inferenceBillingAttempt.id });
      return row?.id ?? null;
    },
    async releaseRequest(input) {
      const [row] = await database
        .update(inferenceBillingRequest)
        .set({
          closedAt: input.closedAt,
          settledPlatformChargeMicroUsd: 0,
          state: "released",
        })
        .where(
          and(
            eq(inferenceBillingRequest.id, input.requestId),
            eq(inferenceBillingRequest.state, "open"),
            notExists(
              db
                .select({ id: inferenceBillingAttempt.id })
                .from(inferenceBillingAttempt)
                .where(
                  and(
                    eq(
                      inferenceBillingAttempt.billingRequestId,
                      inferenceBillingRequest.id,
                    ),
                    eq(inferenceBillingAttempt.fundingKind, "platform"),
                    inArray(inferenceBillingAttempt.state, [
                      "dispatched",
                      "unknown",
                      "finalized",
                    ]),
                  ),
                ),
            ),
          ),
        )
        .returning({ id: inferenceBillingRequest.id });
      return row?.id ?? null;
    },
    async settleRequest(input) {
      const [row] = await database
        .update(inferenceBillingRequest)
        .set({
          closedAt: input.closedAt,
          settledPlatformChargeMicroUsd: input.platformChargeMicroUsd,
          state: "settled",
        })
        .where(
          and(
            eq(inferenceBillingRequest.id, input.requestId),
            eq(inferenceBillingRequest.state, "open"),
          ),
        )
        .returning({ id: inferenceBillingRequest.id });
      return row?.id ?? null;
    },
  };
}
