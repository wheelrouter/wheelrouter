import { readFileSync } from "node:fs";

import { describe, expect, it, vi } from "vitest";

import {
  decideInferenceBillingReconciliation,
  reconciliationBackoffMs,
  reconciliationExitCode,
  resolveDecisionForAttempt,
  runInferenceBillingReconciliation,
  type InferenceBillingReconciliationStore,
  type ReconciliationEvidence,
} from "./reconciliation.server";

function evidence(): ReconciliationEvidence {
  return {
    attempts: [
      {
        attemptIndex: 0,
        fundingKind: "platform",
        modelId: "openai/gpt-4o-mini",
        priceSnapshot: {
          id: "price-1",
          modelId: "openai/gpt-4o-mini",
          platformChargePricing: {
            inputPerMillionUsd: 1,
            outputPerMillionUsd: 1,
          },
          provider: "openai",
          schemaVersion: 1,
          upstreamPricing: {
            inputPerMillionUsd: 1,
            outputPerMillionUsd: 1,
          },
        },
        provider: "openai",
        providerRequestId: "provider-request-1",
        state: "prepared",
        upstreamCostMicroUsd: null,
      },
    ],
    ledger: [
      {
        amountMicroUsd: -100,
        externalId: "inference:req-1:reservation",
        type: "reservation",
        usageEventId: null,
        userId: "user-1",
      },
    ],
    request: {
      apiKeyId: "key-1",
      apiSurface: "chat",
      authorizedPlatformChargeMicroUsd: 100,
      generationId: "gen-1",
      id: "req-1",
      userId: "user-1",
      workspaceId: "workspace-1",
    },
    usage: null,
  };
}

describe("inference billing reconciliation decisions", () => {
  it("releases only when every attempt is still provably undispatched", () => {
    expect(decideInferenceBillingReconciliation(evidence())).toEqual({
      action: "release_reservation",
    });
    for (const state of ["dispatched", "unknown", "failed"] as const) {
      const input = evidence();
      input.attempts[0].state = state;
      expect(decideInferenceBillingReconciliation(input)).toEqual({
        action: "defer",
        reason: "dispatched_cost_unknown",
      });
    }
  });

  it("never interprets missing usage as a zero-cost settlement", () => {
    const input = evidence();
    input.attempts[0] = {
      ...input.attempts[0],
      state: "finalized",
      upstreamCostMicroUsd: 12,
    };
    expect(decideInferenceBillingReconciliation(input)).toEqual({
      action: "defer",
      reason: "insufficient_financial_evidence",
    });
  });

  it("settles a held reservation only from matching usage and known attempt costs", () => {
    const input = evidence();
    input.attempts[0] = {
      ...input.attempts[0],
      state: "finalized",
      upstreamCostMicroUsd: 12,
    };
    input.usage = {
      apiKeyId: "key-1",
      apiType: "completions",
      errorMessage: null,
      costMicroUsd: 20,
      id: "gen-1",
      isByok: false,
      model: "openai/gpt-4o-mini",
      completionTokens: 10,
      promptTokens: 10,
      provider: "openai",
      providerRequestId: "provider-request-1",
      statusCode: "200",
      streamAccountingState: null,
      streamed: false,
      userId: "user-1",
      workspaceId: "workspace-1",
    };
    expect(decideInferenceBillingReconciliation(input)).toEqual({
      action: "settle_from_usage",
      chargeMicroUsd: 20,
    });
    input.usage.costMicroUsd = null;
    expect(decideInferenceBillingReconciliation(input)).toEqual({
      action: "manual_review",
      reason: "usage_evidence_conflict",
    });
  });

  it("acknowledges an already appended debit but rejects mismatched evidence", () => {
    const input = evidence();
    input.attempts[0] = {
      ...input.attempts[0],
      state: "finalized",
      upstreamCostMicroUsd: 12,
    };
    input.usage = {
      apiKeyId: "key-1",
      apiType: "completions",
      errorMessage: null,
      costMicroUsd: 20,
      id: "gen-1",
      isByok: false,
      model: "openai/gpt-4o-mini",
      completionTokens: 10,
      promptTokens: 10,
      provider: "openai",
      providerRequestId: "provider-request-1",
      statusCode: "200",
      streamAccountingState: null,
      streamed: false,
      userId: "user-1",
      workspaceId: "workspace-1",
    };
    input.ledger.push(
      {
        amountMicroUsd: 100,
        externalId: "inference:req-1:reservation-release",
        type: "reservation_release",
        usageEventId: null,
        userId: "user-1",
      },
      {
        amountMicroUsd: -20,
        externalId: "usage:gen-1:debit",
        type: "debit",
        usageEventId: "gen-1",
        userId: "user-1",
      },
    );
    expect(decideInferenceBillingReconciliation(input)).toEqual({
      action: "acknowledge_settled",
      chargeMicroUsd: 20,
    });
    input.ledger[2].amountMicroUsd = -19;
    expect(decideInferenceBillingReconciliation(input)).toEqual({
      action: "manual_review",
      reason: "settlement_evidence_incomplete",
    });
  });

  it.each([
    ["non-success status", { statusCode: "500" }],
    ["recorded error", { errorMessage: "upstream failed" }],
    ["quarantined stream", { streamAccountingState: "quarantined" }],
    ["wrong API surface", { apiType: "embeddings" }],
  ] as const)(
    "isolates %s usage evidence for manual review",
    (_label, patch) => {
      const input = evidence();
      input.attempts[0] = {
        ...input.attempts[0],
        state: "finalized",
        upstreamCostMicroUsd: 12,
      };
      input.usage = {
        apiKeyId: "key-1",
        apiType: "completions",
        completionTokens: 10,
        costMicroUsd: 20,
        errorMessage: null,
        id: "gen-1",
        isByok: false,
        model: "openai/gpt-4o-mini",
        promptTokens: 10,
        provider: "openai",
        providerRequestId: "provider-request-1",
        statusCode: "200",
        streamAccountingState: null,
        streamed: false,
        userId: "user-1",
        workspaceId: "workspace-1",
        ...patch,
      };
      expect(decideInferenceBillingReconciliation(input)).toEqual({
        action: "manual_review",
        reason: "usage_evidence_conflict",
      });
    },
  );

  it("defers a pending stream without treating its usage as terminal", () => {
    const input = evidence();
    input.attempts[0] = {
      ...input.attempts[0],
      state: "finalized",
      upstreamCostMicroUsd: 12,
    };
    input.usage = {
      apiKeyId: "key-1",
      apiType: "completions",
      completionTokens: 10,
      costMicroUsd: 20,
      errorMessage: null,
      id: "gen-1",
      isByok: false,
      model: "openai/gpt-4o-mini",
      promptTokens: 10,
      provider: "openai",
      providerRequestId: "provider-request-1",
      statusCode: "200",
      streamAccountingState: "pending",
      streamed: true,
      userId: "user-1",
      workspaceId: "workspace-1",
    };
    expect(decideInferenceBillingReconciliation(input)).toEqual({
      action: "defer",
      reason: "usage_accounting_pending",
    });
  });

  it("requires a unique attempt binding when provider request evidence is absent", () => {
    const input = evidence();
    input.attempts[0] = {
      ...input.attempts[0],
      state: "finalized",
      upstreamCostMicroUsd: 12,
    };
    input.attempts.push({
      ...input.attempts[0],
      attemptIndex: 1,
      providerRequestId: "provider-request-2",
    });
    input.usage = {
      apiKeyId: "key-1",
      apiType: "completions",
      completionTokens: 10,
      costMicroUsd: 20,
      errorMessage: null,
      id: "gen-1",
      isByok: false,
      model: "openai/gpt-4o-mini",
      promptTokens: 10,
      provider: "openai",
      providerRequestId: null,
      statusCode: "200",
      streamAccountingState: null,
      streamed: false,
      userId: "user-1",
      workspaceId: "workspace-1",
    };
    expect(decideInferenceBillingReconciliation(input)).toEqual({
      action: "manual_review",
      reason: "usage_evidence_conflict",
    });
  });

  it("uses provider request id to bind usage to exactly one frozen-price attempt", () => {
    const input = evidence();
    input.attempts[0] = {
      ...input.attempts[0],
      state: "finalized",
      upstreamCostMicroUsd: 12,
    };
    input.attempts.push({
      ...input.attempts[0],
      attemptIndex: 1,
      providerRequestId: "provider-request-2",
    });
    input.usage = {
      apiKeyId: "key-1",
      apiType: "completions",
      completionTokens: 10,
      costMicroUsd: 20,
      errorMessage: null,
      id: "gen-1",
      isByok: false,
      model: "openai/gpt-4o-mini",
      promptTokens: 10,
      provider: "openai",
      providerRequestId: "provider-request-2",
      statusCode: "200",
      streamAccountingState: null,
      streamed: false,
      userId: "user-1",
      workspaceId: "workspace-1",
    };
    expect(decideInferenceBillingReconciliation(input)).toEqual({
      action: "settle_from_usage",
      chargeMicroUsd: 20,
    });
  });

  it.each([
    ["invalid attempt index", { attemptIndex: -1 }],
    [
      "price snapshot identity mismatch",
      {
        priceSnapshot: {
          ...evidence().attempts[0].priceSnapshot,
          provider: "mistral" as const,
        },
      },
    ],
  ])("rejects %s while binding settlement evidence", (_label, patch) => {
    const input = evidence();
    input.attempts[0] = {
      ...input.attempts[0],
      ...patch,
      state: "finalized",
      upstreamCostMicroUsd: 12,
    };
    input.usage = {
      apiKeyId: "key-1",
      apiType: "completions",
      completionTokens: 10,
      costMicroUsd: 20,
      errorMessage: null,
      id: "gen-1",
      isByok: false,
      model: "openai/gpt-4o-mini",
      promptTokens: 10,
      provider: "openai",
      providerRequestId: "provider-request-1",
      statusCode: "200",
      streamAccountingState: null,
      streamed: false,
      userId: "user-1",
      workspaceId: "workspace-1",
    };
    expect(decideInferenceBillingReconciliation(input)).toEqual({
      action: "manual_review",
      reason: "usage_evidence_conflict",
    });
  });

  it("moves unresolved dispatched cost to manual review at its retry ceiling", () => {
    expect(
      resolveDecisionForAttempt(
        { action: "defer", reason: "dispatched_cost_unknown" },
        {
          attemptCount: 12,
          fencingToken: "fence-12",
          maxAttempts: 12,
          requestId: "req-1",
        },
      ),
    ).toEqual({
      action: "manual_review",
      reason: "unknown_cost_retry_limit_exceeded",
    });
  });
});

describe("inference billing reconciliation worker", () => {
  it("uses a persisted fence, database-time lease checks, and manual isolation", () => {
    const implementation = readFileSync(
      "src/lib/inference-billing/reconciliation.server.ts",
      "utf8",
    );
    const migration = readFileSync(
      "drizzle/0075_inference_billing_reconciliation.sql",
      "utf8",
    );
    expect(implementation).toContain('.for("update", { skipLocked: true })');
    expect(implementation).toContain("reconciliationFencingToken");
    expect(implementation).toContain("sql`now()");
    expect(migration).toContain(
      "\"reconciliation_status\" IN ('active', 'manual_review', 'complete')",
    );
    expect(migration).toContain('"reconciliation_max_attempts" > 0');
  });

  it("claims once and applies a deterministic decision", async () => {
    const store = {
      claim: vi.fn(async () => ({
        claims: [
          {
            attemptCount: 1,
            fencingToken: "fence-1",
            maxAttempts: 12,
            requestId: "req-1",
          },
        ],
        manualReviewIds: [],
      })),
      loadEvidence: vi.fn(async () => evidence()),
      apply: vi.fn(async () => "applied" as const),
      recordFailure: vi.fn(async () => "retry_scheduled" as const),
    } satisfies InferenceBillingReconciliationStore;
    const result = await runInferenceBillingReconciliation({
      store,
      workerId: "worker-1",
    });
    expect(result).toMatchObject({
      claimed: 1,
      summary: { deferred: 0, failed: 0, manual: 0, processed: 1 },
      workerId: "worker-1",
    });
    expect(store.apply).toHaveBeenCalledWith(
      expect.objectContaining({
        decision: { action: "release_reservation" },
        workerId: "worker-1",
      }),
    );
  });

  it("releases the lease into retry state after a processing failure", async () => {
    const store = {
      claim: vi.fn(async () => ({
        claims: [
          {
            attemptCount: 3,
            fencingToken: "fence-3",
            maxAttempts: 12,
            requestId: "req-1",
          },
        ],
        manualReviewIds: [],
      })),
      loadEvidence: vi.fn(async () => {
        throw new Error("database read interrupted");
      }),
      apply: vi.fn(async () => "applied" as const),
      recordFailure: vi.fn(async () => "retry_scheduled" as const),
    } satisfies InferenceBillingReconciliationStore;
    await runInferenceBillingReconciliation({
      store,
      workerId: "worker-1",
    });
    expect(store.recordFailure).toHaveBeenCalledWith({
      retryDelayMs: 240_000,
      reason: "worker_processing_error",
      claim: {
        attemptCount: 3,
        fencingToken: "fence-3",
        maxAttempts: 12,
        requestId: "req-1",
      },
      workerId: "worker-1",
    });
  });

  it("uses bounded exponential retry delay", () => {
    expect(reconciliationBackoffMs(1)).toBe(60_000);
    expect(reconciliationBackoffMs(2)).toBe(120_000);
    expect(reconciliationBackoffMs(100)).toBe(24 * 60 * 60_000);
  });

  it.each([
    ["worker exception", "exception"],
    ["stale evidence", "stale"],
  ] as const)(
    "reports final-attempt %s as manual review",
    async (_label, path) => {
      const store = {
        claim: vi.fn(async () => ({
          claims: [
            {
              attemptCount: 12,
              fencingToken: "fence-12",
              maxAttempts: 12,
              requestId: "req-final",
            },
          ],
          manualReviewIds: [],
        })),
        loadEvidence: vi.fn(async () => {
          if (path === "exception")
            throw new Error("database read interrupted");
          return evidence();
        }),
        apply: vi.fn(async () =>
          path === "stale" ? ("stale_evidence" as const) : ("applied" as const),
        ),
        recordFailure: vi.fn(async () => "manual_review" as const),
      } satisfies InferenceBillingReconciliationStore;

      const result = await runInferenceBillingReconciliation({
        store,
        workerId: "worker-1",
      });

      expect(result).toMatchObject({
        claimed: 1,
        manualReviewIds: ["req-final"],
        summary: { deferred: 0, failed: 0, manual: 1, processed: 0 },
      });
      expect(reconciliationExitCode(result.summary)).toBe(2);
      expect(store.recordFailure).toHaveBeenCalledWith(
        expect.objectContaining({
          claim: expect.objectContaining({ attemptCount: 12 }),
          reason:
            path === "stale"
              ? "evidence_changed_during_reconciliation"
              : "worker_processing_error",
        }),
      );
    },
  );

  it("reports rows isolated during claim and exposes machine-readable exit codes", async () => {
    const store = {
      claim: vi.fn(async () => ({
        claims: [],
        manualReviewIds: ["req-retry-limit"],
      })),
      loadEvidence: vi.fn(async () => null),
      apply: vi.fn(async () => "applied" as const),
      recordFailure: vi.fn(async () => "retry_scheduled" as const),
    } satisfies InferenceBillingReconciliationStore;
    const result = await runInferenceBillingReconciliation({ store });
    expect(result).toMatchObject({
      claimed: 0,
      manualReviewIds: ["req-retry-limit"],
      summary: { deferred: 0, failed: 0, manual: 1, processed: 0 },
    });
    expect(reconciliationExitCode(result.summary)).toBe(2);
    expect(reconciliationExitCode({ failed: 1, manual: 1 })).toBe(1);
    expect(reconciliationExitCode({ failed: 0, manual: 0 })).toBe(0);
  });
});
