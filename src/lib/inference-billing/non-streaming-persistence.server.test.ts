import { readFileSync } from "node:fs";

import { describe, expect, it, vi } from "vitest";

import {
  finalizeInferenceBillingAttemptAtZeroCostWithStore,
  finalizeInferenceBillingRequestWithStore,
  finalizeInferenceBillingRequestPendingReconciliationWithStore,
  markInferenceBillingAttemptDispatchedWithStore,
  markInferenceBillingPendingReconciliationWithStore,
  prepareInferenceBillingAttemptWithStore,
  releaseInferenceBillingRequestWithStore,
  type BillingAttemptSnapshot,
  type BillingRequestSnapshot,
  type InferenceBillingPersistenceStore,
} from "./non-streaming-persistence.server";
import { captureUsageBillingTerms } from "./usage-billing-terms";

function terms() {
  return captureUsageBillingTerms({
    authorizedPlatformChargeMicroUsd: 100,
    fundingSource: { kind: "platform", provider: "openai" },
    identity: {
      apiKeyId: "key-1",
      gatewayRequestId: "request-1",
      generationId: "generation-1",
      surface: "embeddings",
      userId: "user-1",
      workspaceId: "workspace-1",
    },
    price: {
      id: "price-1",
      modelId: "openai/text-embedding-3-small",
      platformChargePricing: {
        inputPerMillionUsd: 0.02,
        outputPerMillionUsd: 0,
      },
      provider: "openai",
      upstreamPricing: {
        inputPerMillionUsd: 0.02,
        outputPerMillionUsd: 0,
      },
    },
  });
}

function store(existing?: {
  attempt?: BillingAttemptSnapshot;
  request?: BillingRequestSnapshot;
}) {
  let attempt = existing?.attempt ?? null;
  let request = existing?.request ?? null;
  return {
    insertAttempt: vi.fn(async (value) => {
      attempt = value;
    }),
    insertRequest: vi.fn(async (value) => {
      request = value;
    }),
    readAttempt: vi.fn(async () => attempt),
    readFirstAttempt: vi.fn(async () => attempt),
    readRequest: vi.fn(async () => request),
  } satisfies InferenceBillingPersistenceStore;
}

describe("non-streaming inference billing persistence", () => {
  it("freezes the request and attempt before provider dispatch", async () => {
    const persistence = store();

    await prepareInferenceBillingAttemptWithStore(persistence, {
      attemptIndex: 0,
      endpointRef: "openai:embeddings",
      terms: terms(),
      upstreamModelId: "text-embedding-3-small",
    });

    expect(persistence.insertRequest).toHaveBeenCalledWith({
      apiKeyId: "key-1",
      apiSurface: "embeddings",
      authorizedPlatformChargeMicroUsd: 100,
      generationId: "generation-1",
      id: "request-1",
      state: "open",
      userId: "user-1",
      workspaceId: "workspace-1",
    });
    expect(persistence.insertAttempt).toHaveBeenCalledWith(
      expect.objectContaining({
        attemptIndex: 0,
        billingRequestId: "request-1",
        byokCredentialId: null,
        fundingKind: "platform",
        modelId: "openai/text-embedding-3-small",
        provider: "openai",
        providerChannelId: null,
        state: "prepared",
        upstreamModelId: "text-embedding-3-small",
      }),
    );
  });

  it("persists and replay-checks immutable Provider Channel attribution", async () => {
    const frozen = terms();
    const persistence = store();

    await prepareInferenceBillingAttemptWithStore(persistence, {
      attemptIndex: 0,
      endpointRef: "openai:chat-completions",
      providerChannelId: "channel-primary",
      terms: frozen,
      upstreamModelId: "gpt-5",
    });

    expect(persistence.insertAttempt).toHaveBeenCalledWith(
      expect.objectContaining({ providerChannelId: "channel-primary" }),
    );

    const replayStore = store({
      request: {
        apiKeyId: "key-1",
        apiSurface: "embeddings",
        authorizedPlatformChargeMicroUsd: 100,
        generationId: "generation-1",
        id: "request-1",
        state: "open",
        userId: "user-1",
        workspaceId: "workspace-1",
      },
      attempt: {
        attemptIndex: 0,
        billingRequestId: "request-1",
        byokCredentialId: null,
        endpointRef: "openai:chat-completions",
        fundingKind: "platform",
        id: "attempt-1",
        modelId: frozen.price.modelId,
        priceSnapshot: { ...frozen.price, schemaVersion: 1 },
        provider: "openai",
        providerChannelId: "channel-primary",
        state: "prepared",
        upstreamModelId: "gpt-5",
      },
    });

    await expect(prepareInferenceBillingAttemptWithStore(replayStore, {
      attemptIndex: 0,
      endpointRef: "openai:chat-completions",
      providerChannelId: "channel-secondary",
      terms: frozen,
      upstreamModelId: "gpt-5",
    })).rejects.toMatchObject({ code: "inference_billing_replay_conflict" });
  });

  it.each(["", "   "])("rejects blank Provider Channel attribution %j", async (providerChannelId) => {
    await expect(prepareInferenceBillingAttemptWithStore(store(), {
      attemptIndex: 0,
      endpointRef: "openai:chat-completions",
      providerChannelId,
      terms: terms(),
      upstreamModelId: "gpt-5",
    })).rejects.toThrow("providerChannelId must be a non-empty string or null");
  });

  it("accepts an identical replay without inserting again", async () => {
    const frozen = terms();
    const persistence = store({
      request: {
        apiKeyId: "key-1",
        apiSurface: "embeddings",
        authorizedPlatformChargeMicroUsd: 100,
        generationId: "generation-1",
        id: "request-1",
        userId: "user-1",
        workspaceId: "workspace-1",
      },
      attempt: {
        attemptIndex: 0,
        billingRequestId: "request-1",
        byokCredentialId: null,
        endpointRef: "openai:embeddings",
        fundingKind: "platform",
        id: "persisted-attempt-1",
        modelId: frozen.price.modelId,
        priceSnapshot: { ...frozen.price, schemaVersion: 1 },
        provider: "openai",
        upstreamModelId: "text-embedding-3-small",
      },
    });

    const result = await prepareInferenceBillingAttemptWithStore(persistence, {
      attemptIndex: 0,
      endpointRef: "openai:embeddings",
      terms: frozen,
      upstreamModelId: "text-embedding-3-small",
    });

    expect(persistence.insertRequest).not.toHaveBeenCalled();
    expect(persistence.insertAttempt).not.toHaveBeenCalled();
    expect(result.attemptId).toBe("persisted-attempt-1");
  });

  it.each(["dispatched", "finalized", "unknown"] as const)(
    "rejects a replay of an attempt already in %s state",
    async (state) => {
      const frozen = terms();
      const persistence = store({
        request: {
          apiKeyId: "key-1",
          apiSurface: "embeddings",
          authorizedPlatformChargeMicroUsd: 100,
          generationId: "generation-1",
          id: "request-1",
          state: state === "dispatched" ? "open" : "settled",
          userId: "user-1",
          workspaceId: "workspace-1",
        },
        attempt: {
          attemptIndex: 0,
          billingRequestId: "request-1",
          byokCredentialId: null,
          endpointRef: "openai:embeddings",
          fundingKind: "platform",
          id: "persisted-attempt-1",
          modelId: frozen.price.modelId,
          priceSnapshot: { ...frozen.price, schemaVersion: 1 },
          provider: "openai",
          state,
          upstreamModelId: "text-embedding-3-small",
        },
      });

      await expect(
        prepareInferenceBillingAttemptWithStore(persistence, {
          attemptIndex: 0,
          endpointRef: "openai:embeddings",
          terms: frozen,
          upstreamModelId: "text-embedding-3-small",
        }),
      ).rejects.toMatchObject({ code: "inference_billing_replay_conflict" });
    },
  );

  it("rejects a replay whose routing now selects another attempt index", async () => {
    const frozen = terms();
    const persistence = store({
      request: {
        apiKeyId: "key-1",
        apiSurface: "embeddings",
        authorizedPlatformChargeMicroUsd: 100,
        generationId: "generation-1",
        id: "request-1",
        state: "open",
        userId: "user-1",
        workspaceId: "workspace-1",
      },
      attempt: {
        attemptIndex: 1,
        billingRequestId: "request-1",
        byokCredentialId: null,
        endpointRef: "openai:embeddings",
        fundingKind: "platform",
        id: "persisted-attempt-1",
        modelId: frozen.price.modelId,
        priceSnapshot: { ...frozen.price, schemaVersion: 1 },
        provider: "openai",
        state: "dispatched",
        upstreamModelId: "text-embedding-3-small",
      },
    });
    persistence.readAttempt.mockResolvedValueOnce(null);

    await expect(
      prepareInferenceBillingAttemptWithStore(persistence, {
        attemptIndex: 0,
        endpointRef: "openai:embeddings",
        terms: frozen,
        upstreamModelId: "text-embedding-3-small",
      }),
    ).rejects.toMatchObject({ code: "inference_billing_replay_conflict" });
    expect(persistence.insertAttempt).not.toHaveBeenCalled();
  });

  it("allows an explicitly sequenced fallback attempt on the same open request", async () => {
    const frozen = terms();
    const persistence = store({
      request: {
        apiKeyId: "key-1",
        apiSurface: "embeddings",
        authorizedPlatformChargeMicroUsd: 100,
        generationId: "generation-1",
        id: "request-1",
        state: "open",
        userId: "user-1",
        workspaceId: "workspace-1",
      },
      attempt: {
        attemptIndex: 0,
        billingRequestId: "request-1",
        byokCredentialId: null,
        endpointRef: "openai:embeddings",
        fundingKind: "platform",
        modelId: frozen.price.modelId,
        priceSnapshot: { ...frozen.price, schemaVersion: 1 },
        provider: "openai",
        state: "dispatched",
        upstreamModelId: "text-embedding-3-small",
      },
    });
    persistence.readAttempt.mockResolvedValueOnce(null);

    await expect(
      prepareInferenceBillingAttemptWithStore(persistence, {
        allowAdditionalAttempt: true,
        attemptIndex: 1,
        endpointRef: "openai:chat-completions",
        terms: frozen,
        upstreamModelId: "text-embedding-3-small",
      }),
    ).resolves.toMatchObject({ requestId: "request-1" });
    expect(persistence.insertAttempt).toHaveBeenCalledWith(
      expect.objectContaining({ attemptIndex: 1, state: "prepared" }),
    );
  });

  it("rejects a replay whose owner or frozen price differs", async () => {
    const persistence = store({
      request: {
        apiKeyId: "key-1",
        apiSurface: "embeddings",
        authorizedPlatformChargeMicroUsd: 100,
        generationId: "generation-1",
        id: "request-1",
        userId: "other-user",
        workspaceId: "workspace-1",
      },
    });

    await expect(
      prepareInferenceBillingAttemptWithStore(persistence, {
        attemptIndex: 0,
        endpointRef: "openai:embeddings",
        terms: terms(),
        upstreamModelId: "text-embedding-3-small",
      }),
    ).rejects.toMatchObject({ code: "inference_billing_replay_conflict" });
  });
});

describe("non-streaming inference billing state transitions", () => {
  it.each(["provider_reported", "price_calculated"] as const)(
    "finalizes a confirmed zero-cost attempt with %s evidence while keeping its request open",
    async (upstreamCostEvidence) => {
      const lifecycle = {
        failAttempt: vi.fn(),
        releaseRequest: vi.fn(),
        dispatchAttempt: vi.fn(),
        finalizeAttempt: vi.fn(async () => "attempt-1"),
        markAttemptsUnknown: vi.fn(),
        markRequestPending: vi.fn(),
        settleRequest: vi.fn(),
      };

      await expect(
        finalizeInferenceBillingAttemptAtZeroCostWithStore(lifecycle, {
          attemptId: "attempt-1",
          attemptIndex: 0,
          providerChannelId: "channel-primary",
          providerRequestId: "provider-request-1",
          requestId: "request-1",
          upstreamCostEvidence,
        }),
      ).resolves.toEqual({ attemptId: "attempt-1" });

      expect(lifecycle.finalizeAttempt).toHaveBeenCalledWith({
        attemptId: "attempt-1",
        attemptIndex: 0,
        closedAt: expect.any(Date),
        providerChannelId: "channel-primary",
        providerRequestId: "provider-request-1",
        requestId: "request-1",
        upstreamCostEvidence,
        upstreamCostMicroUsd: 0,
      });
      expect(lifecycle.settleRequest).not.toHaveBeenCalled();
      expect(lifecycle.releaseRequest).not.toHaveBeenCalled();
      expect(lifecycle.markRequestPending).not.toHaveBeenCalled();
    },
  );

  it("persists the caller's zero-cost evidence in the Drizzle transition", () => {
    const source = readFileSync(
      "src/lib/inference-billing/non-streaming-persistence.server.ts",
      "utf8",
    );

    expect(source).toContain(
      "upstreamCostEvidence: input.upstreamCostEvidence",
    );
    expect(source).toContain(
      'eq(inferenceBillingAttempt.state, "dispatched")',
    );
    expect(source).toContain(
      "eq(inferenceBillingAttempt.id, input.attemptId)",
    );
    expect(source).toContain(
      "inferenceBillingAttempt.providerChannelId,",
    );
  });

  it("fails closed when exact attempt or Provider Channel identity does not match", async () => {
    const lifecycle = {
      failAttempt: vi.fn(),
      releaseRequest: vi.fn(),
      dispatchAttempt: vi.fn(),
      finalizeAttempt: vi.fn(async () => null),
      markAttemptsUnknown: vi.fn(),
      markRequestPending: vi.fn(),
      settleRequest: vi.fn(),
    };

    await expect(
      finalizeInferenceBillingAttemptAtZeroCostWithStore(lifecycle, {
        attemptId: "attempt-other",
        attemptIndex: 0,
        providerChannelId: "channel-other",
        requestId: "request-1",
        upstreamCostEvidence: "provider_reported",
      }),
    ).rejects.toMatchObject({ code: "inference_billing_replay_conflict" });
    expect(lifecycle.settleRequest).not.toHaveBeenCalled();
    expect(lifecycle.releaseRequest).not.toHaveBeenCalled();
  });

  it.each([
    ["attemptId", ""],
    ["attemptId", "   "],
    ["providerChannelId", ""],
    ["providerChannelId", "   "],
  ] as const)("rejects blank zero-cost finalization identity %s=%j", async (field, value) => {
    const lifecycle = {
      failAttempt: vi.fn(),
      releaseRequest: vi.fn(),
      dispatchAttempt: vi.fn(),
      finalizeAttempt: vi.fn(async () => "attempt-1"),
      markAttemptsUnknown: vi.fn(),
      markRequestPending: vi.fn(),
      settleRequest: vi.fn(),
    };
    const input = {
      attemptId: "attempt-1",
      attemptIndex: 0,
      providerChannelId: "channel-primary",
      requestId: "request-1",
      upstreamCostEvidence: "provider_reported" as const,
      [field]: value,
    };

    await expect(
      finalizeInferenceBillingAttemptAtZeroCostWithStore(lifecycle, input),
    ).rejects.toThrow(`${field} must be a non-empty string.`);
    expect(lifecycle.finalizeAttempt).not.toHaveBeenCalled();
  });

  it("finalizes the winner but keeps a request pending when fallback cost is unknown", async () => {
    const lifecycle = {
      failAttempt: vi.fn(),
      releaseRequest: vi.fn(),
      dispatchAttempt: vi.fn(),
      finalizeAttempt: vi.fn(async () => "attempt-2"),
      markAttemptsUnknown: vi.fn(async () => 1),
      markRequestPending: vi.fn(async () => "request-1"),
      settleRequest: vi.fn(),
    };

    await finalizeInferenceBillingRequestPendingReconciliationWithStore(
      lifecycle,
      {
        attemptIndex: 2,
        platformChargeMicroUsd: 10,
        providerRequestId: "provider-winning-attempt",
        requestId: "request-1",
        upstreamCostMicroUsd: 8,
      },
    );

    expect(lifecycle.finalizeAttempt).toHaveBeenCalledOnce();
    expect(lifecycle.markAttemptsUnknown).toHaveBeenCalledWith("request-1");
    expect(lifecycle.markRequestPending).toHaveBeenCalledWith("request-1");
    expect(lifecycle.settleRequest).not.toHaveBeenCalled();
  });

  it("allows exactly one prepared-to-dispatched transition", async () => {
    let state = "prepared";
    const lifecycle = {
      failAttempt: vi.fn(),
      releaseRequest: vi.fn(),
      finalizeAttempt: vi.fn(),
      markAttemptsUnknown: vi.fn(),
      markRequestPending: vi.fn(),
      settleRequest: vi.fn(),
      dispatchAttempt: vi.fn(async () => {
        if (state !== "prepared") return null;
        state = "dispatched";
        return "attempt-1";
      }),
    };

    await expect(
      markInferenceBillingAttemptDispatchedWithStore(lifecycle, {
        attemptIndex: 0,
        requestId: "request-1",
      }),
    ).resolves.toEqual({ attemptId: "attempt-1" });
    await expect(
      markInferenceBillingAttemptDispatchedWithStore(lifecycle, {
        attemptIndex: 0,
        requestId: "request-1",
      }),
    ).rejects.toMatchObject({ code: "inference_billing_replay_conflict" });
  });

  it("does not settle a request unless its dispatched attempt is finalized", async () => {
    const lifecycle = {
      failAttempt: vi.fn(),
      releaseRequest: vi.fn(),
      dispatchAttempt: vi.fn(),
      finalizeAttempt: vi.fn(async () => null),
      markAttemptsUnknown: vi.fn(),
      markRequestPending: vi.fn(),
      settleRequest: vi.fn(async () => "request-1"),
    };

    await expect(
      finalizeInferenceBillingRequestWithStore(lifecycle, {
        attemptIndex: 0,
        platformChargeMicroUsd: 10,
        providerRequestId: "provider-1",
        requestId: "request-1",
        upstreamCostMicroUsd: 8,
      }),
    ).rejects.toMatchObject({ code: "inference_billing_replay_conflict" });
    expect(lifecycle.settleRequest).not.toHaveBeenCalled();
  });

  it("finalizes only the winning dispatched attempt before settling the request", async () => {
    const lifecycle = {
      failAttempt: vi.fn(),
      releaseRequest: vi.fn(),
      dispatchAttempt: vi.fn(),
      finalizeAttempt: vi.fn(async () => "attempt-2"),
      markAttemptsUnknown: vi.fn(),
      markRequestPending: vi.fn(),
      settleRequest: vi.fn(async () => "request-1"),
    };

    await expect(
      finalizeInferenceBillingRequestWithStore(lifecycle, {
        attemptIndex: 2,
        platformChargeMicroUsd: 10,
        providerRequestId: "provider-winning-attempt",
        requestId: "request-1",
        upstreamCostMicroUsd: 8,
      }),
    ).resolves.toEqual({ attemptId: "attempt-2", requestId: "request-1" });
    expect(lifecycle.finalizeAttempt).toHaveBeenCalledWith(
      expect.objectContaining({
        attemptIndex: 2,
        providerRequestId: "provider-winning-attempt",
        requestId: "request-1",
        upstreamCostEvidence: "price_calculated",
      }),
    );
    expect(lifecycle.settleRequest).toHaveBeenCalledTimes(1);
  });

  it("marks unresolved attempts and the open request pending without a provider id", async () => {
    const lifecycle = {
      failAttempt: vi.fn(),
      releaseRequest: vi.fn(),
      dispatchAttempt: vi.fn(),
      finalizeAttempt: vi.fn(),
      markAttemptsUnknown: vi.fn(async () => 2),
      markRequestPending: vi.fn(async () => "request-1"),
      settleRequest: vi.fn(),
    };

    await markInferenceBillingPendingReconciliationWithStore(lifecycle, {
      requestId: "request-1",
    });

    expect(lifecycle.markAttemptsUnknown).toHaveBeenCalledWith("request-1");
    expect(lifecycle.markRequestPending).toHaveBeenCalledWith("request-1");
  });

  it("closes a failed attempt with an explicit zero-charge release", async () => {
    const lifecycle = {
      dispatchAttempt: vi.fn(),
      failAttempt: vi.fn(async () => "attempt-1"),
      finalizeAttempt: vi.fn(),
      markAttemptsUnknown: vi.fn(),
      markRequestPending: vi.fn(),
      releaseRequest: vi.fn(async () => "request-1"),
      settleRequest: vi.fn(),
    };
    await expect(
      releaseInferenceBillingRequestWithStore(lifecycle, {
        attemptIndex: 0,
        requestId: "request-1",
      }),
    ).resolves.toEqual({ attemptId: "attempt-1", requestId: "request-1" });
    expect(lifecycle.failAttempt).toHaveBeenCalledWith(
      expect.objectContaining({ expectedState: "prepared" }),
    );
  });

  it("does not release a request after provider dispatch", async () => {
    const lifecycle = {
      dispatchAttempt: vi.fn(),
      failAttempt: vi.fn(async (input: { expectedState?: string }) =>
        input.expectedState === "prepared" ? null : "attempt-1",
      ),
      finalizeAttempt: vi.fn(),
      markAttemptsUnknown: vi.fn(),
      markRequestPending: vi.fn(),
      releaseRequest: vi.fn(async () => "request-1"),
      settleRequest: vi.fn(),
    };
    await expect(
      releaseInferenceBillingRequestWithStore(lifecycle, {
        attemptIndex: 0,
        requestId: "request-1",
      }),
    ).rejects.toMatchObject({ code: "inference_billing_replay_conflict" });
    expect(lifecycle.releaseRequest).not.toHaveBeenCalled();
  });

  it("does not release the request when the failed-attempt transition loses its CAS", async () => {
    const lifecycle = {
      dispatchAttempt: vi.fn(),
      failAttempt: vi.fn(async () => null),
      finalizeAttempt: vi.fn(),
      markAttemptsUnknown: vi.fn(),
      markRequestPending: vi.fn(),
      releaseRequest: vi.fn(async () => "request-1"),
      settleRequest: vi.fn(),
    };
    await expect(
      releaseInferenceBillingRequestWithStore(lifecycle, {
        attemptIndex: 0,
        requestId: "request-1",
      }),
    ).rejects.toMatchObject({ code: "inference_billing_replay_conflict" });
    expect(lifecycle.releaseRequest).not.toHaveBeenCalled();
  });

  it("serializes request release against platform dispatch at the database boundary", () => {
    const migration = readFileSync(
      "drizzle/0073_inference_billing_contracts.sql",
      "utf8",
    );
    const store = readFileSync(
      "src/lib/inference-billing/non-streaming-persistence.server.ts",
      "utf8",
    );

    expect(migration).toContain("FOR UPDATE;");
    expect(migration).toContain(
      `NEW."state" IN ('dispatched', 'unknown', 'finalized')`,
    );
    expect(migration).toContain('SET "platform_dispatch_risk" = true');
    expect(migration).toContain('AND "platform_dispatch_risk" = false');
    expect(migration).toContain("IF request_state = 'released'");
    expect(migration).toContain('AND OLD."platform_dispatch_risk"');
    expect(migration).toContain(
      'CREATE TRIGGER "inference_billing_request_release_guard_trigger"',
    );
    expect(store).toContain("notExists(");
    expect(store).toContain(
      'eq(inferenceBillingAttempt.fundingKind, "platform")',
    );
  });
});
