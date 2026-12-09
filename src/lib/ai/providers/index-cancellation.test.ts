import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  executeChatCompletionRoute: vi.fn(),
  explainProviderRouteCandidates: vi.fn(),
  findByokCredentialsForRoute: vi.fn(),
  getDataPolicyForUserId: vi.fn(),
  getProviderOperationalSignals: vi.fn(),
  readConfiguredFallbacks: vi.fn(),
  resolveProviderRoutes: vi.fn(),
}));

vi.mock("#/lib/provider-adapters/chat-completions.server", () => ({
  executeChatCompletionRoute: mocks.executeChatCompletionRoute,
}));

vi.mock("#/lib/routing-policy/provider-routing", () => ({
  explainProviderRouteCandidates: mocks.explainProviderRouteCandidates,
  readConfiguredFallbacks: mocks.readConfiguredFallbacks,
  resolveProviderRoutes: mocks.resolveProviderRoutes,
}));

vi.mock("#/lib/usage.server", () => ({
  getProviderOperationalSignals: mocks.getProviderOperationalSignals,
}));

vi.mock("#/lib/byok.server", () => ({
  findByokCredentialsForRoute: mocks.findByokCredentialsForRoute,
}));

vi.mock("#/lib/data-policy.server", () => ({
  getDataPolicyForUserId: mocks.getDataPolicyForUserId,
}));

import { gatewayModels, type ModelRoute } from "#/lib/ai/models";
import { createChatCompletionForModel } from "#/lib/ai/providers/index.server";
import {
  closePreparedChatReservationsOnError,
  type PreparedChatBillingAttempt,
} from "#/lib/ai/chat-completions-api.server";
import type { UsageBillingTerms } from "#/lib/inference-billing/usage-billing-terms";

const firstRoute: ModelRoute = {
  provider: "openai",
  upstreamModel: "gpt-4.1-mini",
};
const secondRoute: ModelRoute = {
  provider: "together",
  upstreamModel: "meta-llama/Llama-3.3-70B-Instruct-Turbo",
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.explainProviderRouteCandidates.mockReturnValue([]);
  mocks.getDataPolicyForUserId.mockResolvedValue({
    freeTrain: true,
    paidTrain: true,
    zdrNonFrontier: false,
  });
  mocks.getProviderOperationalSignals.mockResolvedValue({});
  mocks.readConfiguredFallbacks.mockReturnValue([]);
  mocks.findByokCredentialsForRoute.mockResolvedValue([]);
});

describe("provider route request cancellation", () => {
  it("does not try the next provider route after an active attempt aborts", async () => {
    const model = gatewayModels[0]!;
    const abortController = new AbortController();
    mocks.resolveProviderRoutes.mockReturnValue([firstRoute, secondRoute]);
    mocks.executeChatCompletionRoute.mockImplementationOnce(async () => {
      abortController.abort("client disconnected");
      return Response.json(
        { error: { code: "upstream_error" } },
        { status: 503 },
      );
    });

    const response = await createChatCompletionForModel(
      model,
      {
        messages: [{ content: "hello", role: "user" }],
        model: model.id,
      },
      { signal: abortController.signal },
    );

    expect(response.status).toBe(503);
    expect(mocks.executeChatCompletionRoute).toHaveBeenCalledTimes(1);
    expect(mocks.executeChatCompletionRoute).toHaveBeenCalledWith(
      expect.objectContaining({
        byokCredential: null,
        route: firstRoute,
        signal: abortController.signal,
      }),
    );
  });

  it("does not try a fallback BYOK credential after an active attempt aborts", async () => {
    const model = gatewayModels[0]!;
    const abortController = new AbortController();
    mocks.resolveProviderRoutes.mockReturnValue([firstRoute]);
    mocks.findByokCredentialsForRoute.mockResolvedValue([
      {
        apiKey: "test-provider-key",
        id: "credential_1",
        isFallback: true,
        label: "sk-test...1234",
        sortOrder: 0,
      },
    ]);
    mocks.executeChatCompletionRoute.mockImplementationOnce(async () => {
      abortController.abort("client disconnected");
      return Response.json(
        { error: { code: "upstream_error" } },
        { status: 503 },
      );
    });

    const response = await createChatCompletionForModel(
      model,
      {
        messages: [{ content: "hello", role: "user" }],
        model: model.id,
      },
      {
        apiKeyHash: "hash_1",
        signal: abortController.signal,
        userId: "user_1",
        workspaceId: "workspace_1",
      },
    );

    expect(response.status).toBe(503);
    expect(mocks.findByokCredentialsForRoute).toHaveBeenCalledWith({
      apiKeyHash: "hash_1",
      modelId: model.id,
      provider: firstRoute.provider,
      userId: "user_1",
      workspaceId: "workspace_1",
    });
    expect(mocks.executeChatCompletionRoute).toHaveBeenCalledTimes(1);
    expect(mocks.executeChatCompletionRoute).toHaveBeenCalledWith(
      expect.objectContaining({
        byokCredential: null,
        route: firstRoute,
        signal: abortController.signal,
      }),
    );
  });

  it("tries prioritized credentials, shared capacity, then fallback credentials", async () => {
    const model = gatewayModels[0]!;
    mocks.resolveProviderRoutes.mockReturnValue([firstRoute]);
    mocks.findByokCredentialsForRoute.mockResolvedValue([
      byokCredential("prioritized_0", false, 0),
      byokCredential("prioritized_1", false, 1),
      byokCredential("fallback_0", true, 0),
    ]);
    mocks.executeChatCompletionRoute
      .mockResolvedValueOnce(Response.json({}, { status: 429 }))
      .mockResolvedValueOnce(Response.json({}, { status: 503 }))
      .mockResolvedValueOnce(Response.json({}, { status: 502 }))
      .mockResolvedValueOnce(Response.json({ ok: true }, { status: 200 }));

    const response = await createChatCompletionForModel(
      model,
      { messages: [{ content: "hello", role: "user" }], model: model.id },
      {
        apiKeyHash: "hash_1",
        userId: "user_1",
        workspaceId: "workspace_1",
      },
    );

    expect(response.status).toBe(200);
    expect(
      mocks.executeChatCompletionRoute.mock.calls.map(
        ([call]) => call.byokCredential?.id ?? "shared",
      ),
    ).toEqual(["prioritized_0", "prioritized_1", "shared", "fallback_0"]);
    expect(response.headers.get("x-gateway-byok-credential-id")).toBe(
      "fallback_0",
    );
  });

  it("runs the billing gate before every dispatch and exposes the winning index", async () => {
    const model = gatewayModels[0]!;
    const beforeAttempt = vi
      .fn()
      .mockResolvedValueOnce(4)
      .mockResolvedValueOnce(5);
    mocks.resolveProviderRoutes.mockReturnValue([firstRoute, secondRoute]);
    mocks.executeChatCompletionRoute
      .mockResolvedValueOnce(Response.json({}, { status: 503 }))
      .mockResolvedValueOnce(Response.json({ ok: true }, { status: 200 }));

    const response = await createChatCompletionForModel(
      model,
      { messages: [{ content: "hello", role: "user" }], model: model.id },
      { beforeAttempt },
    );

    expect(beforeAttempt).toHaveBeenCalledTimes(2);
    expect(beforeAttempt).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({ credential: null, route: firstRoute }),
    );
    expect(mocks.executeChatCompletionRoute).toHaveBeenCalledTimes(2);
    expect(response.headers.get("x-gateway-billing-attempt-index")).toBe("5");
  });

  it("holds the reservation when a fallback billing gate fails after a dispatched platform attempt", async () => {
    const model = gatewayModels[0]!;
    const terms = {
      authorizedPlatformChargeMicroUsd: 100,
      fundingSource: { kind: "platform", provider: model.provider },
      identity: {
        apiKeyId: "key-1",
        gatewayRequestId: "request-1",
        generationId: "generation-1",
        surface: "chat",
        userId: "user-1",
        workspaceId: null,
      },
      price: {
        id: "price-1",
        modelId: model.id,
        platformChargePricing: model.pricing,
        provider: model.provider,
        upstreamPricing: model.pricing,
      },
    } as UsageBillingTerms;
    const attempts = new Map<number, PreparedChatBillingAttempt>();
    let nextAttempt = 0;
    const beforeAttempt = vi.fn(async () => {
      const attemptIndex = nextAttempt++;
      const attempt: PreparedChatBillingAttempt = {
        attemptId: `attempt-${attemptIndex}`,
        dispatchState: "prepared",
        terms,
      };
      attempts.set(attemptIndex, attempt);
      if (attemptIndex === 1) {
        attempt.dispatchState = "unknown";
        throw new Error("dispatch state write failed");
      }
      attempt.dispatchState = "dispatched";
      return attemptIndex;
    });
    mocks.resolveProviderRoutes.mockReturnValue([firstRoute, secondRoute]);
    mocks.executeChatCompletionRoute.mockResolvedValueOnce(
      Response.json({}, { status: 503 }),
    );

    await expect(
      createChatCompletionForModel(
        model,
        { messages: [{ content: "hello", role: "user" }], model: model.id },
        { beforeAttempt },
      ),
    ).rejects.toThrow("dispatch state write failed");

    expect(mocks.executeChatCompletionRoute).toHaveBeenCalledTimes(1);
    expect(
      [...attempts.values()].map((attempt) => attempt.dispatchState),
    ).toEqual(["dispatched", "unknown"]);
    const holdPending = vi.fn(async () => undefined);
    const release = vi.fn(async () => undefined);
    await expect(
      closePreparedChatReservationsOnError(attempts, {
        holdPending,
        release,
      }),
    ).resolves.toBe("held");
    expect(holdPending).toHaveBeenCalledWith("request-1");
    expect(release).not.toHaveBeenCalled();
  });

  it("retains ordered cross-provider attempt diagnostics for generation detail", async () => {
    const model = gatewayModels[0]!;
    mocks.resolveProviderRoutes.mockReturnValue([firstRoute, secondRoute]);
    mocks.executeChatCompletionRoute
      .mockResolvedValueOnce(
        Response.json(
          { error: { code: "upstream_error" } },
          {
            headers: {
              "retry-after": "15",
              "x-provider-attempts": "3",
              "x-provider-code": "UNAVAILABLE",
              "x-provider-error-type": "provider_overloaded",
              "x-request-id": "req_openai_failed",
            },
            status: 503,
          },
        ),
      )
      .mockResolvedValueOnce(
        Response.json(
          { ok: true },
          {
            headers: {
              "x-request-id": "req_together_selected",
              "x-service-tier": "priority",
            },
            status: 200,
          },
        ),
      );

    const response = await createChatCompletionForModel(model, {
      messages: [{ content: "hello", role: "user" }],
      model: model.id,
    });
    const attempts = JSON.parse(
      response.headers.get("x-gateway-route-attempts")!,
    );

    expect(attempts).toEqual([
      expect.objectContaining({
        byok: false,
        latencyMs: expect.any(Number),
        model: firstRoute.upstreamModel,
        provider: firstRoute.provider,
        providerAttempts: 3,
        providerCode: "UNAVAILABLE",
        errorType: "provider_overloaded",
        retryAfterSeconds: 15,
        status: 503,
        upstreamId: "req_openai_failed",
      }),
      expect.objectContaining({
        byok: false,
        latencyMs: expect.any(Number),
        model: secondRoute.upstreamModel,
        provider: secondRoute.provider,
        serviceTier: "priority",
        status: 200,
        upstreamId: "req_together_selected",
      }),
    ]);
  });
});

function byokCredential(id: string, isFallback: boolean, sortOrder: number) {
  return {
    apiKey: `provider-key-${id}`,
    id,
    isFallback,
    label: `sk-${id}`,
    sortOrder,
  };
}
