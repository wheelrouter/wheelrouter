import { describe, expect, it, vi } from "vitest";

import {
  attachGenerationIdToJsonResponse,
  attachGenerationIdToStreamingCacheHitResponse,
  attachStreamingResponseCacheWriter,
  attachStreamingUsageFinalizer,
  authorizeManagedProviderChannelFallback,
  canonicalizeChatRouteAttempts,
  closePreparedChatReservationsOnError,
  closePreparedChatTokenReservationsOnError,
  createChatTokenReservationId,
  createApiKeyRateLimitError,
  createOpenRouterMetadata,
  createRouterExplanation,
  deriveChatBillingIdentity,
  estimateChatAuthorizationPromptTokens,
  hasReliableChatUsage,
  shouldSettlePlatformStreamingUsage,
  readUsageFromResponse,
  readUsageFromStreamingResponse,
  readOpenRouterObservability,
  runPlatformStreamingReservationFinalizer,
  shouldWriteResponseCache,
  type PreparedChatBillingAttempt,
  type PreparedChatTokenAttempt,
} from "#/lib/ai/chat-completions-api.server";
import { gatewayModels } from "#/lib/ai/models";
import { createGatewayRouteSummary } from "#/lib/ai/providers/index.server";
import { requireNewPlatformReservation } from "#/lib/inference-billing/platform-credit-reservation.server";
import { attachProviderChannelAttemptAccountingEvidence } from "#/lib/provider-channel-attempt-accounting.server";

describe("non-streaming chat billing identity", () => {
  it("authorizes prompt text, tools, and a conservative multimodal allowance", () => {
    const textOnly = estimateChatAuthorizationPromptTokens({
      messages: [{ role: "user", content: "hello" }],
    });
    const withTool = estimateChatAuthorizationPromptTokens({
      messages: [{ role: "user", content: "hello" }],
      tools: [
        {
          type: "function",
          function: {
            name: "lookup",
            parameters: {
              type: "object",
              properties: { id: { type: "string" } },
            },
          },
        },
      ],
    });
    const withImage = estimateChatAuthorizationPromptTokens({
      messages: [
        {
          role: "user",
          content: [
            { type: "image_url", image_url: { url: "https://x.test/a" } },
          ],
        },
      ],
    });

    expect(withTool).toBeGreaterThan(textOnly);
    expect(withImage).toBeGreaterThanOrEqual(16_384);
  });

  it("is stable within an API-key scope and isolated across users", () => {
    const input = {
      apiKeyId: "key-1",
      idempotencyKey: "retry-1",
      userId: "user-1",
      workspaceId: "workspace-1",
    };
    expect(deriveChatBillingIdentity(input)).toEqual(
      deriveChatBillingIdentity(input),
    );
    expect(deriveChatBillingIdentity(input)).not.toEqual(
      deriveChatBillingIdentity({ ...input, userId: "user-2" }),
    );
    expect(deriveChatBillingIdentity(input)).not.toEqual(
      deriveChatBillingIdentity({ ...input, surface: "responses" }),
    );
  });

  it("rejects ambiguous idempotency keys", () => {
    expect(() =>
      deriveChatBillingIdentity({
        apiKeyId: "key-1",
        idempotencyKey: "contains whitespace",
        userId: "user-1",
        workspaceId: null,
      }),
    ).toThrow("Invalid Idempotency-Key");
    expect(() =>
      deriveChatBillingIdentity({
        apiKeyId: "key-1",
        idempotencyKey: "",
        userId: "user-1",
        workspaceId: null,
      }),
    ).toThrow("Invalid Idempotency-Key");
  });

  it("holds settlement unless both provider token counts are reliable", () => {
    expect(hasReliableChatUsage({ promptTokens: 3, completionTokens: 0 })).toBe(
      true,
    );
    expect(hasReliableChatUsage({ promptTokens: 3 })).toBe(false);
    expect(hasReliableChatUsage({ completionTokens: 2 })).toBe(false);
  });
});

describe("canonicalizeChatRouteAttempts", () => {
  it("uses the shared generation-attempt shape for response and persistence", () => {
    const canonical = canonicalizeChatRouteAttempts(
      JSON.stringify([
        {
          byok: true,
          latencyMs: 42,
          model: "openai/gpt-4.1-mini",
          privateDetail: "do not persist",
          provider: "openai",
          providerAttempts: 2,
          providerCode: "rate_limit_exceeded",
          reason: "rate_limited",
          retryAfterSeconds: 7,
          source: "prioritized",
          status: 429,
        },
      ]),
    );

    expect(JSON.parse(canonical!)).toEqual([
      {
        isByok: true,
        latencyMs: 42,
        model: "openai/gpt-4.1-mini",
        provider: "openai",
        providerAttempts: 2,
        providerCode: "rate_limit_exceeded",
        reason: "rate_limited",
        retryAfterSeconds: 7,
        source: "prioritized",
        status: 429,
      },
    ]);
  });

  it("drops provider codes and private fields from status 500 attempts", () => {
    const canonical = canonicalizeChatRouteAttempts(
      JSON.stringify([
        {
          errorType: "provider_error",
          model: "openai/gpt-4.1-mini",
          privateDetail: "database connection string",
          provider: "openai",
          providerCode: "private_internal_code",
          reason: "upstream_error",
          status: 500,
        },
      ]),
    );

    expect(JSON.parse(canonical!)).toEqual([
      {
        errorType: "provider_error",
        model: "openai/gpt-4.1-mini",
        provider: "openai",
        reason: "upstream_error",
        status: 500,
      },
    ]);
  });

  it("returns null for malformed attempts so raw trace is not persisted", () => {
    expect(canonicalizeChatRouteAttempts('{"private":"detail"}')).toBeNull();
  });
});

describe("createApiKeyRateLimitError", () => {
  it("uses a retryable 429 rate-limit envelope instead of a permission error", async () => {
    const response = createApiKeyRateLimitError({
      allowed: false,
      limit: 20,
      remaining: 0,
      requestsInWindow: 20,
      resetSeconds: 60,
      windowSeconds: 60,
    });

    expect(response.status).toBe(429);
    await expect(response.json()).resolves.toEqual({
      error: {
        code: "rate_limit_exceeded",
        message:
          "API key rate limit exceeded. Limit is 20 requests per minute.",
        param: null,
        type: "rate_limit_error",
      },
    });
  });
});

describe("shouldWriteResponseCache", () => {
  it("never tees a response unless the request explicitly enables caching", () => {
    expect(
      shouldWriteResponseCache({
        responseCacheDisabledByDataPolicy: false,
        responseCacheHit: false,
        responseCacheRequested: false,
        responseOk: true,
      }),
    ).toBe(false);
    expect(
      shouldWriteResponseCache({
        responseCacheDisabledByDataPolicy: false,
        responseCacheHit: false,
        responseCacheRequested: true,
        responseOk: true,
      }),
    ).toBe(true);
  });

  it("does not clone cache hits, failed responses, or policy-disabled responses", () => {
    const base = {
      responseCacheDisabledByDataPolicy: false,
      responseCacheHit: false,
      responseCacheRequested: true,
      responseOk: true,
    };

    expect(shouldWriteResponseCache({ ...base, responseCacheHit: true })).toBe(
      false,
    );
    expect(shouldWriteResponseCache({ ...base, responseOk: false })).toBe(
      false,
    );
    expect(
      shouldWriteResponseCache({
        ...base,
        responseCacheDisabledByDataPolicy: true,
      }),
    ).toBe(false);
  });
});

describe("attachStreamingResponseCacheWriter", () => {
  it("persists exactly once after a stream completes normally", async () => {
    const onComplete = vi.fn();
    const wrapped = attachStreamingResponseCacheWriter(
      new Response('data: {"choices":[]}\n\ndata: [DONE]\n\n', {
        headers: { "content-type": "text/event-stream" },
      }),
      onComplete,
    );

    await expect(wrapped.text()).resolves.toContain("data: [DONE]");
    expect(onComplete).toHaveBeenCalledTimes(1);
    expect(new TextDecoder().decode(onComplete.mock.calls[0]?.[0])).toContain(
      "data: [DONE]",
    );
  });

  it("propagates cancellation upstream and never persists a partial stream", async () => {
    const upstreamCancel = vi.fn();
    const onComplete = vi.fn();
    const source = new ReadableStream<Uint8Array>({
      cancel: upstreamCancel,
      start(controller) {
        controller.enqueue(new TextEncoder().encode("data: partial\n\n"));
      },
    });
    const wrapped = attachStreamingResponseCacheWriter(
      new Response(source, {
        headers: { "content-type": "text/event-stream" },
      }),
      onComplete,
    );
    const reader = wrapped.body!.getReader();

    await reader.read();
    await reader.cancel("client disconnected");

    await vi.waitFor(() => expect(upstreamCancel).toHaveBeenCalledTimes(1));
    expect(upstreamCancel).toHaveBeenCalledWith("client disconnected");
    expect(onComplete).not.toHaveBeenCalled();
  });
});

describe("attachStreamingUsageFinalizer", () => {
  const input = {
    apiKeyHash: "key-hash",
    generationId: "generation-id",
    isByok: false,
    model: gatewayModels[0]!,
    provider: "anthropic",
    startedAt: Date.now(),
    statusCode: 200,
    userId: "user-id",
  };

  it("never accounts a stream reader failure as a successful HTTP outcome", async () => {
    const finalize = vi.fn();
    const source = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.error(new Error("upstream failed"));
      },
    });
    const wrapped = attachStreamingUsageFinalizer(
      new Response(source),
      input,
      finalize,
    );
    await expect(wrapped.text()).rejects.toThrow("upstream failed");
    expect(finalize).toHaveBeenCalledWith(
      expect.objectContaining({
        statusCode: 502,
        finishReason: "errored",
        errorMessage: "stream_read_failed",
      }),
      input,
    );
  });

  it("finalizes a completed stream exactly once", async () => {
    const finalize = vi.fn();
    const wrapped = attachStreamingUsageFinalizer(
      new Response("data: [DONE]\n\n", {
        headers: { "content-type": "text/event-stream" },
      }),
      input,
      finalize,
    );

    await wrapped.text();

    expect(finalize).toHaveBeenCalledTimes(1);
    expect(finalize.mock.calls[0]?.[0]).not.toMatchObject({
      errorMessage: "client_cancelled",
    });
    expect(finalize.mock.calls[0]?.[0]).toMatchObject({
      streamCompleted: true,
    });
  });

  it("does not mistake a cleanly closed truncated stream for a terminal stream", async () => {
    const finalize = vi.fn();
    const wrapped = attachStreamingUsageFinalizer(
      new Response(
        'data: {"usage":{"prompt_tokens":3,"completion_tokens":2}}\n\n',
        { headers: { "content-type": "text/event-stream" } },
      ),
      input,
      finalize,
    );

    await wrapped.text();

    expect(finalize).toHaveBeenCalledWith(
      expect.objectContaining({
        completionTokens: 2,
        promptTokens: 3,
        streamCompleted: false,
      }),
      input,
    );
  });

  it("finalizes client cancellation once and propagates upstream cancel", async () => {
    const upstreamCancel = vi.fn();
    const finalize = vi.fn();
    const source = new ReadableStream<Uint8Array>({
      cancel: upstreamCancel,
      start(controller) {
        controller.enqueue(new TextEncoder().encode("data: partial\n\n"));
      },
    });
    const wrapped = attachStreamingUsageFinalizer(
      new Response(source, {
        headers: { "content-type": "text/event-stream" },
      }),
      input,
      finalize,
    );
    const reader = wrapped.body!.getReader();

    await reader.read();
    await reader.cancel("client disconnected");
    await reader.cancel("duplicate cancellation");

    expect(upstreamCancel).toHaveBeenCalledTimes(1);
    expect(finalize).toHaveBeenCalledTimes(1);
    expect(finalize.mock.calls[0]?.[0]).toMatchObject({
      errorMessage: "client_cancelled",
      finishReason: "cancelled",
      statusCode: 499,
      streamCompleted: false,
    });
  });

  it("retries a transient streaming settlement failure", async () => {
    const finalize = vi
      .fn()
      .mockRejectedValueOnce(new Error("database temporarily unavailable"))
      .mockResolvedValue(undefined);
    const wrapped = attachStreamingUsageFinalizer(
      new Response("data: [DONE]\n\n", {
        headers: { "content-type": "text/event-stream" },
      }),
      input,
      finalize,
    );

    await wrapped.text();

    expect(finalize).toHaveBeenCalledTimes(2);
    expect(finalize.mock.calls[1]?.[0]).toEqual(finalize.mock.calls[0]?.[0]);
  });

  it("bounds retries when streaming settlement keeps failing", async () => {
    const finalize = vi
      .fn()
      .mockRejectedValue(new Error("database unavailable"));
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const wrapped = attachStreamingUsageFinalizer(
      new Response("data: [DONE]\n\n", {
        headers: { "content-type": "text/event-stream" },
      }),
      input,
      finalize,
    );

    await wrapped.text();

    expect(finalize).toHaveBeenCalledTimes(3);
    expect(warn).toHaveBeenCalledWith(
      "Failed to finalize streaming usage accounting.",
      expect.objectContaining({ attempts: 3, generationId: "generation-id" }),
    );
    warn.mockRestore();
  });
});

describe("platform streaming reservation disposition", () => {
  it("rejects an idempotent replay before it can reuse the first request hold", () => {
    expect(() => requireNewPlatformReservation(false)).toThrow(
      "does not match the request",
    );
  });

  it("settles only a complete successful stream with reliable usage", () => {
    expect(
      shouldSettlePlatformStreamingUsage({
        completionTokens: 2,
        promptTokens: 3,
        streamCompleted: true,
      }),
    ).toBe(true);
  });

  it.each([
    {
      completionTokens: 2,
      promptTokens: 3,
      streamCompleted: false,
    },
    {
      completionTokens: 2,
      errorMessage: "client_cancelled",
      promptTokens: 3,
      statusCode: 499,
      streamCompleted: false,
    },
    { completionTokens: 2, streamCompleted: true },
    {
      completionTokens: 2,
      promptTokens: 3,
      statusCode: 502,
      streamCompleted: true,
    },
  ])(
    "holds the reservation for an incomplete or uncertain outcome",
    (usage) => {
      expect(shouldSettlePlatformStreamingUsage(usage)).toBe(false);
    },
  );

  it("keeps the hold pending after cancellation without invoking settlement", async () => {
    const holdPending = vi.fn(async () => undefined);
    const settle = vi.fn(async () => undefined);

    await expect(
      runPlatformStreamingReservationFinalizer(
        {
          completionTokens: 2,
          errorMessage: "client_cancelled",
          promptTokens: 3,
          statusCode: 499,
          streamCompleted: false,
        },
        { holdPending, settle },
      ),
    ).resolves.toBe("held");
    expect(holdPending).toHaveBeenCalledOnce();
    expect(settle).not.toHaveBeenCalled();
  });

  it("settles a terminal stream exactly once", async () => {
    const holdPending = vi.fn(async () => undefined);
    const settle = vi.fn(async () => undefined);
    const usage = {
      completionTokens: 2,
      promptTokens: 3,
      streamCompleted: true,
    };

    await expect(
      runPlatformStreamingReservationFinalizer(usage, {
        holdPending,
        settle,
      }),
    ).resolves.toBe("settled");
    expect(settle).toHaveBeenCalledOnce();
    expect(settle).toHaveBeenCalledWith(usage);
    expect(holdPending).not.toHaveBeenCalled();
  });
});

describe("failed chat reservation cleanup", () => {
  const terms = {
    identity: { gatewayRequestId: "request-1" },
  } as unknown as PreparedChatBillingAttempt["terms"];

  it("releases only when every tracked attempt is provably undispatched", async () => {
    const attempts = new Map<number, PreparedChatBillingAttempt>([
      [0, { attemptId: "attempt-1", dispatchState: "prepared", terms }],
    ]);
    const holdPending = vi.fn(async () => undefined);
    const release = vi.fn(async () => undefined);

    await expect(
      closePreparedChatReservationsOnError(attempts, {
        holdPending,
        release,
      }),
    ).resolves.toBe("released");
    expect(release).toHaveBeenCalledWith({ attemptIndex: 0, terms });
    expect(holdPending).not.toHaveBeenCalled();
  });

  it("releases only undispatched TPM attempts and holds dispatched attempts", async () => {
    const attempts = new Map<number, PreparedChatTokenAttempt>([
      [
        0,
        { dispatchState: "unknown", requestId: "chat:request-1:0" },
      ],
      [
        1,
        { dispatchState: "prepared", requestId: "chat:request-1:1" },
      ],
    ]);
    const finalize = vi.fn(async () => undefined);

    await closePreparedChatTokenReservationsOnError(attempts, finalize);

    expect(finalize).toHaveBeenCalledWith({
      outcome: { dispatched: true, kind: "unknown" },
      requestId: "chat:request-1:0",
    });
    expect(finalize).toHaveBeenCalledWith({
      outcome: { dispatched: false, kind: "failed" },
      requestId: "chat:request-1:1",
    });
    expect(attempts.size).toBe(0);
  });

  it("gives every provider attempt a stable, distinct TPM identity", () => {
    expect(createChatTokenReservationId("request-1", 0)).toBe(
      "chat:request-1:0",
    );
    expect(createChatTokenReservationId("request-1", 1)).toBe(
      "chat:request-1:1",
    );
  });

  it("skips retry attempts already finalized with exact zero-cost evidence", async () => {
    const platformAttempts = new Map<number, PreparedChatBillingAttempt>([
      [0, { attemptId: "attempt-1", dispatchState: "finalized_zero_cost", terms }],
      [1, { attemptId: "attempt-2", dispatchState: "prepared", terms }],
    ]);
    const tokenAttempts = new Map<number, PreparedChatTokenAttempt>([
      [0, { dispatchState: "settled_zero_cost", requestId: "chat:request-1:0" }],
    ]);
    const holdPending = vi.fn(async () => undefined);
    const release = vi.fn(async () => undefined);
    const finalize = vi.fn(async () => undefined);

    await expect(closePreparedChatReservationsOnError(platformAttempts, {
      holdPending,
      release,
    })).resolves.toBe("released");
    await closePreparedChatTokenReservationsOnError(tokenAttempts, finalize);

    expect(release).toHaveBeenCalledWith({ attemptIndex: 1, terms });
    expect(holdPending).not.toHaveBeenCalled();
    expect(finalize).not.toHaveBeenCalled();
  });

  it("keeps the request pending when a finalized zero-cost attempt has no prepared successor", async () => {
    const attempts = new Map<number, PreparedChatBillingAttempt>([
      [0, { attemptId: "attempt-1", dispatchState: "finalized_zero_cost", terms }],
    ]);
    const holdPending = vi.fn(async () => undefined);
    const release = vi.fn(async () => undefined);

    await expect(closePreparedChatReservationsOnError(attempts, {
      holdPending,
      release,
    })).resolves.toBe("held");
    expect(holdPending).toHaveBeenCalledWith("request-1");
    expect(release).not.toHaveBeenCalled();
  });
});

describe("managed Provider Channel fallback authorization", () => {
  const terms = {
    identity: { gatewayRequestId: "request-1" },
  } as unknown as PreparedChatBillingAttempt["terms"];

  function attempts() {
    return {
      preparedPlatformAttempts: new Map<number, PreparedChatBillingAttempt>([
        [0, { attemptId: "attempt-1", dispatchState: "dispatched", terms }],
      ]),
      tokenAttemptReservations: new Map<number, PreparedChatTokenAttempt>([
        [0, { dispatchState: "dispatched", requestId: "chat:request-1:0" }],
      ]),
    };
  }

  it("atomically finalizes exact trusted zero-cost evidence before authorizing retry", async () => {
    const failedResponse = Response.json({ error: "busy" }, { status: 503 });
    expect(attachProviderChannelAttemptAccountingEvidence(failedResponse, {
      channelId: "channel-1",
      completionTokens: 0,
      outcome: "provider_rejected_before_inference",
      promptTokens: 0,
      providerRequestId: "provider-request-1",
      totalTokens: 0,
      upstreamCostMicroUsd: 0,
    })).toBe(true);
    const tracked = attempts();
    const receipt = Object.freeze({ receipt: true });
    const finalize = vi.fn(async () => receipt as never);
    const mayRetry = vi.fn(() => true);

    await expect(authorizeManagedProviderChannelFallback({
      authorization: { billingAttemptIndex: 0, channelId: "channel-1" },
      failedResponse,
      ...tracked,
    }, { finalize, mayRetry })).resolves.toBe(true);

    expect(finalize).toHaveBeenCalledWith({
      attemptId: "attempt-1",
      attemptIndex: 0,
      channelId: "channel-1",
      providerRequestId: "provider-request-1",
      requestId: "request-1",
      tokenReservationId: "chat:request-1:0",
    });
    expect(mayRetry).toHaveBeenCalledWith({
      expectedIdentity: {
        attemptId: "attempt-1",
        channelId: "channel-1",
        requestId: "request-1",
      },
      previousAttemptReceipt: receipt,
    });
    expect(tracked.preparedPlatformAttempts.get(0)?.dispatchState)
      .toBe("finalized_zero_cost");
    expect(tracked.tokenAttemptReservations.get(0)?.dispatchState)
      .toBe("settled_zero_cost");

    await expect(authorizeManagedProviderChannelFallback({
      authorization: { billingAttemptIndex: 0, channelId: "channel-1" },
      failedResponse,
      ...tracked,
    }, { finalize, mayRetry })).resolves.toBe(false);
    expect(finalize).toHaveBeenCalledOnce();
  });

  it("denies missing evidence and marks an uncertain transaction failure for reconciliation", async () => {
    const withoutEvidence = attempts();
    const finalize = vi.fn(async () => ({} as never));
    const mayRetry = vi.fn(() => true);
    await expect(authorizeManagedProviderChannelFallback({
      authorization: { billingAttemptIndex: 0, channelId: "channel-1" },
      failedResponse: Response.json({ error: "busy" }, { status: 503 }),
      ...withoutEvidence,
    }, { finalize, mayRetry })).resolves.toBe(false);
    expect(finalize).not.toHaveBeenCalled();

    const uncertain = attempts();
    const failedResponse = Response.json({ error: "busy" }, { status: 503 });
    attachProviderChannelAttemptAccountingEvidence(failedResponse, {
      channelId: "channel-1",
      completionTokens: 0,
      outcome: "provider_rejected_before_inference",
      promptTokens: 0,
      totalTokens: 0,
      upstreamCostMicroUsd: 0,
    });
    finalize.mockRejectedValueOnce(new Error("transaction outcome unknown"));
    await expect(authorizeManagedProviderChannelFallback({
      authorization: { billingAttemptIndex: 0, channelId: "channel-1" },
      failedResponse,
      ...uncertain,
    }, { finalize, mayRetry })).resolves.toBe(false);
    expect(uncertain.preparedPlatformAttempts.get(0)?.dispatchState).toBe("unknown");
    expect(uncertain.tokenAttemptReservations.get(0)?.dispatchState).toBe("unknown");
  });
});

describe("createRouterExplanation", () => {
  it("keeps strategy and summary stable for metadata and simulation output", () => {
    expect(
      createRouterExplanation({
        requestedModel: "openai/gpt-4.1-mini",
        routeCount: 2,
        selectedProvider: "openai",
      }),
    ).toEqual({
      strategy: "fallback",
      summary: "available=2, selected=openai",
    });

    expect(
      createRouterExplanation({
        requestedModel: "auto",
        routeCount: 1,
        selectedProvider: "openai",
      }),
    ).toEqual({
      strategy: "auto",
      summary: "available=1, selected=openai",
    });

    expect(
      createRouterExplanation({
        requestedModel: "openai/gpt-4.1-mini",
        routeCount: 0,
      }),
    ).toEqual({
      strategy: "direct",
      summary: "available=0, selected=none",
    });
  });
});

describe("createGatewayRouteSummary", () => {
  it("keeps runtime routing diagnostics safe and compact for response headers", () => {
    expect(
      createGatewayRouteSummary({
        fallbackUsed: false,
        filteredRoutes: [{ provider: "anthropic" }],
        provider: "openai",
        routeCount: 2,
        routeIndex: 0,
      }),
    ).toBe(
      "available=2, selected=openai, attempt=1, filtered=1, fallback=false",
    );
  });
});

describe("attachGenerationIdToJsonResponse", () => {
  it("uses the gateway generation id as the response id and preserves the provider id", async () => {
    const response = Response.json(
      {
        id: "chatcmpl_provider_123",
        model: "gpt-4o-mini",
        object: "chat.completion",
        choices: [
          {
            finish_reason: "stop",
            index: 0,
            message: {
              content: "done",
              role: "assistant",
            },
          },
        ],
        usage: {
          completion_tokens: 4,
          prompt_tokens_details: {
            cached_tokens: 2,
          },
          prompt_tokens: 8,
          total_tokens: 12,
        },
      },
      {
        headers: {
          "x-generation-id": "usage_123",
        },
      },
    );

    const updated = await attachGenerationIdToJsonResponse(
      response,
      "usage_123",
      {
        costMicroUsd: 42,
        modelId: "openai/gpt-4o-mini",
      },
    );
    const body = (await updated.json()) as {
      id?: string;
      model?: string;
      provider_response_id?: string;
      upstream_model?: string;
      choices?: Array<{
        finish_reason?: string | null;
        native_finish_reason?: string | null;
      }>;
      usage?: {
        cost?: number;
        cost_details?: {
          gateway_cost_micro_usd?: number;
          upstream_inference_completions_cost?: number;
          upstream_inference_prompt_cost?: number;
        };
        cost_micro_usd?: number;
        is_byok?: boolean;
        completion_tokens_details?: {
          accepted_prediction_tokens?: number;
          rejected_prediction_tokens?: number;
          reasoning_tokens?: number;
        };
        prompt_tokens_details?: {
          audio_tokens?: number;
          cached_tokens?: number;
          cache_write_tokens?: number;
          video_tokens?: number;
        };
        total_tokens?: number;
      };
    };

    expect(body.id).toBe("usage_123");
    expect(body.model).toBe("openai/gpt-4o-mini");
    expect(body.provider_response_id).toBe("chatcmpl_provider_123");
    expect(body.upstream_model).toBe("gpt-4o-mini");
    expect(body.choices?.[0]?.finish_reason).toBe("stop");
    expect(body.choices?.[0]?.native_finish_reason).toBe("stop");
    expect(body.usage?.total_tokens).toBe(12);
    expect(body.usage?.cost).toBe(0.000042);
    expect(body.usage?.cost_micro_usd).toBe(42);
    expect(body.usage?.is_byok).toBe(false);
    expect(body.usage?.cost_details?.gateway_cost_micro_usd).toBe(42);
    expect(body.usage?.cost_details?.upstream_inference_prompt_cost).toBe(0);
    expect(body.usage?.cost_details?.upstream_inference_completions_cost).toBe(
      0,
    );
    expect(body.usage?.prompt_tokens_details?.cached_tokens).toBe(2);
    expect(body.usage?.prompt_tokens_details?.cache_write_tokens).toBe(0);
    expect(body.usage?.prompt_tokens_details?.audio_tokens).toBe(0);
    expect(body.usage?.prompt_tokens_details?.video_tokens).toBe(0);
    expect(body.usage?.completion_tokens_details?.reasoning_tokens).toBe(0);
    expect(
      body.usage?.completion_tokens_details?.accepted_prediction_tokens,
    ).toBe(0);
    expect(
      body.usage?.completion_tokens_details?.rejected_prediction_tokens,
    ).toBe(0);
    expect(updated.headers.get("x-generation-id")).toBe("usage_123");
  });

  it("zeroes client-visible billable tokens for a response-cache hit", async () => {
    const response = Response.json({
      id: "cached-provider-id",
      openrouter_metadata: { summary: "historical provider route" },
      usage: {
        completion_tokens: 7,
        completion_tokens_details: { reasoning_tokens: 3 },
        prompt_tokens: 11,
        prompt_tokens_details: { cached_tokens: 11 },
        total_tokens: 18,
      },
    });

    const updated = await attachGenerationIdToJsonResponse(
      response,
      "usage_hit",
      {
        costMicroUsd: 0,
        zeroUsageTokens: true,
      },
    );
    const body = (await updated.json()) as {
      openrouter_metadata?: unknown;
      usage?: Record<string, any>;
    };

    expect(body.openrouter_metadata).toBeUndefined();
    expect(body.usage).toMatchObject({
      completion_tokens: 0,
      cost_micro_usd: 0,
      prompt_tokens: 0,
      total_tokens: 0,
    });
    expect(body.usage?.prompt_tokens_details).toMatchObject({
      cached_tokens: 0,
      cache_write_tokens: 0,
    });
    expect(body.usage?.completion_tokens_details).toMatchObject({
      reasoning_tokens: 0,
    });
  });

  it("leaves non-json responses untouched", async () => {
    const response = new Response("data: chunk\n\n", {
      headers: {
        "content-type": "text/event-stream",
      },
    });

    const updated = await attachGenerationIdToJsonResponse(
      response,
      "usage_123",
    );

    expect(updated).toBe(response);
  });

  it("adds experimental router metadata only when the caller opts in", async () => {
    const response = Response.json({
      id: "chatcmpl_provider_123",
      object: "chat.completion",
    });

    const updated = await attachGenerationIdToJsonResponse(
      response,
      "usage_123",
      {
        metadata: {
          attempt: 1,
          attempts: [
            {
              model: "openai/gpt-4.1-mini",
              provider: "openai",
              reason: "selected",
              status: 200,
            },
          ],
          endpoints: {
            available: [
              {
                latency_ms: null,
                model: "openai/gpt-4.1-mini",
                provider: "openai",
                route_index: 0,
                selected: true,
                throughput_tokens_per_second: null,
                uptime_last_30m: null,
              },
            ],
            total: 1,
          },
          filtered_routes: [],
          generation_id: "usage_123",
          byok_credential_id: null,
          is_byok: false,
          region: null,
          requested: "openai/gpt-4.1-mini",
          routing_policy: {
            allow_fallbacks: null,
            data_collection: null,
            ignore: [],
            max_price: null,
            only: [],
            order: [],
            quantizations: [],
            require_parameters: false,
            sort: null,
            zdr: false,
          },
          strategy: "direct",
          summary: "available=1, selected=openai",
          transforms: [],
        },
      },
    );
    const body = (await updated.json()) as {
      openrouter_metadata?: {
        generation_id?: string;
        summary?: string;
      };
    };

    expect(body.openrouter_metadata?.generation_id).toBe("usage_123");
    expect(body.openrouter_metadata?.summary).toBe(
      "available=1, selected=openai",
    );
  });

  it("includes selected provider telemetry in experimental router metadata", async () => {
    const response = Response.json(
      {
        id: "chatcmpl_provider_123",
        object: "chat.completion",
      },
      {
        headers: {
          "x-gateway-provider": "groq",
          "x-gateway-route-count": "2",
          "x-gateway-route-index": "0",
          "x-gateway-route-attempts": JSON.stringify([
            {
              model: "openai/gpt-oss-120b",
              provider: "groq",
              status: 200,
            },
          ]),
          "x-gateway-route-trace":
            "groq:openai/gpt-oss-120b,together:meta-llama/Llama-3.3-70B-Instruct-Turbo",
          "x-gateway-filtered-routes": JSON.stringify([
            {
              model: "claude-sonnet-4-20250514",
              provider: "anthropic",
              reasons: ["provider_ignored"],
            },
          ]),
          "x-gateway-route-latency-ms": "120",
          "x-gateway-route-throughput-tps": "140.5",
          "x-gateway-route-uptime-30m": "99.7",
          "x-gateway-upstream-model": "openai/gpt-oss-120b",
        },
      },
    );

    const metadata = createOpenRouterMetadata({
      generationId: "usage_123",
      model: gatewayModels[0]!,
      requestedModel: "openai/gpt-4.1-mini",
      response,
    });
    const updated = await attachGenerationIdToJsonResponse(
      response,
      "usage_123",
      {
        metadata,
      },
    );
    const body = (await updated.json()) as {
      openrouter_metadata?: {
        endpoints?: {
          available?: Array<{
            latency_ms?: number | null;
            model?: string;
            provider?: string;
            route_index?: number;
            selected?: boolean;
            throughput_tokens_per_second?: number | null;
            uptime_last_30m?: number | null;
          }>;
        };
        filtered_routes?: Array<{
          model: string;
          provider: string;
          reasons: Array<string>;
        }>;
      };
    };
    const selectedEndpoint =
      body.openrouter_metadata?.endpoints?.available?.[0];

    expect(selectedEndpoint).toMatchObject({
      latency_ms: 120,
      model: "openai/gpt-oss-120b",
      provider: "groq",
      route_index: 0,
      selected: true,
      throughput_tokens_per_second: 140.5,
      uptime_last_30m: 99.7,
    });
    expect(body.openrouter_metadata?.endpoints?.available?.[1]).toMatchObject({
      latency_ms: null,
      model: "meta-llama/Llama-3.3-70B-Instruct-Turbo",
      provider: "together",
      route_index: 1,
      selected: false,
    });
    expect(body.openrouter_metadata?.filtered_routes).toEqual([
      {
        model: "claude-sonnet-4-20250514",
        provider: "anthropic",
        reasons: ["provider_ignored"],
      },
    ]);
  });

  it("includes a safe routing policy snapshot in experimental router metadata", () => {
    const response = Response.json(
      {
        id: "chatcmpl_provider_123",
        object: "chat.completion",
      },
      {
        headers: {
          "x-gateway-provider": "openai",
          "x-gateway-route-count": "1",
          "x-gateway-route-index": "0",
          "x-gateway-route-trace": "openai:gpt-4.1-mini",
          "x-gateway-upstream-model": "gpt-4.1-mini",
        },
      },
    );

    const metadata = createOpenRouterMetadata({
      generationId: "usage_123",
      model: gatewayModels[0]!,
      provider: {
        allow_fallbacks: false,
        data_collection: "deny",
        ignore: ["anthropic"],
        max_price: {
          completion: "5",
          prompt: "1",
        },
        only: ["openai"],
        order: [],
        quantizations: ["fp16"],
        require_parameters: true,
        sort: "latency",
        zdr: true,
      },
      requestedModel: "openai/gpt-4.1-mini",
      response,
    });

    expect(metadata.routing_policy).toEqual({
      allow_fallbacks: false,
      data_collection: "deny",
      ignore: ["anthropic"],
      max_price: {
        completion: "5",
        prompt: "1",
      },
      only: ["openai"],
      order: [],
      quantizations: ["fp16"],
      require_parameters: true,
      sort: "latency",
      zdr: true,
    });
  });

  it("preserves fallback attempt statuses in experimental router metadata", () => {
    const response = Response.json(
      {
        id: "chatcmpl_provider_123",
        object: "chat.completion",
      },
      {
        headers: {
          "x-gateway-provider": "together",
          "x-gateway-route-attempts": JSON.stringify([
            {
              model: "openai/gpt-oss-120b",
              provider: "groq",
              reason: "upstream_error",
              status: 502,
            },
            {
              model: "meta-llama/Llama-3.3-70B-Instruct-Turbo",
              provider: "together",
              reason: "selected",
              status: 200,
            },
          ]),
          "x-gateway-route-count": "2",
          "x-gateway-route-index": "1",
          "x-gateway-route-trace":
            "groq:openai/gpt-oss-120b,together:meta-llama/Llama-3.3-70B-Instruct-Turbo",
          "x-gateway-upstream-model": "meta-llama/Llama-3.3-70B-Instruct-Turbo",
        },
      },
    );

    const metadata = createOpenRouterMetadata({
      generationId: "usage_123",
      model: gatewayModels[0]!,
      requestedModel: "openai/gpt-4.1-mini",
      response,
    });

    expect(metadata.attempt).toBe(2);
    expect(metadata.attempts).toEqual([
      {
        model: "openai/gpt-oss-120b",
        provider: "groq",
        reason: "upstream_error",
        status: 502,
      },
      {
        model: "meta-llama/Llama-3.3-70B-Instruct-Turbo",
        provider: "together",
        reason: "selected",
        status: 200,
      },
    ]);
    expect(
      metadata.endpoints.available.map((endpoint) => endpoint.selected),
    ).toEqual([false, true]);
  });

  it("marks experimental router metadata as BYOK when the selected route used a BYOK credential", () => {
    const response = Response.json(
      {
        id: "chatcmpl_provider_123",
        object: "chat.completion",
      },
      {
        headers: {
          "x-gateway-byok": "true",
          "x-gateway-byok-credential-id": "cred_123",
          "x-gateway-provider": "openai",
          "x-gateway-route-count": "1",
          "x-gateway-route-index": "0",
          "x-gateway-route-trace": "openai:gpt-4.1-mini",
          "x-gateway-upstream-model": "gpt-4.1-mini",
        },
      },
    );

    const metadata = createOpenRouterMetadata({
      generationId: "usage_123",
      model: gatewayModels[0]!,
      requestedModel: "openai/gpt-4.1-mini",
      response,
    });

    expect(metadata.is_byok).toBe(true);
    expect(metadata.byok_credential_id).toBe("cred_123");
  });
});

describe("attachGenerationIdToStreamingCacheHitResponse", () => {
  it("rewrites cached SSE identity and usage while preserving content and done", async () => {
    const response = new Response(
      [
        'data: {"id":"source","created":1,"choices":[{"delta":{"content":"Hi"}}],"openrouter_metadata":{"summary":"old route"}}',
        "",
        "event: message\r",
        'data: {"id":"source","created":1,\r',
        'data: "choices":[],"usage":{"prompt_tokens":11,"completion_tokens":7,"total_tokens":18,"cost_details":{"upstream_inference_cost":0.25}}}\r',
        "\r",
        "data: [DONE]",
        "",
      ].join("\n"),
      { headers: { "content-type": "text/event-stream" } },
    );

    const updated = await attachGenerationIdToStreamingCacheHitResponse(
      response,
      "usage_hit",
      1_725_000_000,
    );
    const text = await updated.text();
    const frames = text
      .split("\n")
      .filter((line) => line.startsWith("data: {"))
      .map((line) => JSON.parse(line.slice("data: ".length))) as Array<
      Record<string, any>
    >;

    expect(frames).toHaveLength(2);
    expect(frames.every((frame) => frame.id === "usage_hit")).toBe(true);
    expect(frames.every((frame) => frame.created === 1_725_000_000)).toBe(true);
    expect(frames[0]?.choices).toEqual([{ delta: { content: "Hi" } }]);
    expect(frames[0]?.openrouter_metadata).toBeUndefined();
    expect(frames[1]?.usage).toMatchObject({
      completion_tokens: 0,
      cost_micro_usd: 0,
      prompt_tokens: 0,
      total_tokens: 0,
    });
    expect(frames[1]?.usage?.cost_details).toMatchObject({
      upstream_inference_cost: 0,
    });
    expect(text).toContain("data: [DONE]\n");
  });
});

describe("readUsageFromStreamingResponse", () => {
  it("reads final usage and finish reason across chunk and event boundaries", async () => {
    const encoder = new TextEncoder();
    const chunks = [
      'data: {"choices":[{"delta":{"content":"Hi"},"finish_reason":null}]}\n\n',
      'data: {"choices":[{"delta":{},"finish_reason":"stop"}],',
      '"usage":{"prompt_tokens":11,"completion_tokens":7,',
      '"total_tokens":18,"prompt_tokens_details":{"cached_tokens":2}}}\r\n\r\n',
      "data: [DONE]\n\n",
    ];
    const response = new Response(
      new ReadableStream<Uint8Array>({
        start(controller) {
          for (const chunk of chunks) controller.enqueue(encoder.encode(chunk));
          controller.close();
        },
      }),
      { headers: { "content-type": "text/event-stream" } },
    );

    await expect(
      readUsageFromStreamingResponse(response),
    ).resolves.toMatchObject({
      cachedTokens: 2,
      completionTokens: 7,
      finishReason: "stop",
      promptTokens: 11,
      totalTokens: 18,
    });
  });

  it("captures the provider status from a terminal mid-stream error", async () => {
    const response = new Response(
      'data: {"choices":[{"delta":{"content":""},"finish_reason":"error"}],"error":{"code":502,"message":"Provider disconnected"}}\n\n',
      { headers: { "content-type": "text/event-stream" } },
    );

    await expect(readUsageFromStreamingResponse(response)).resolves.toEqual({
      errorMessage: "Provider disconnected",
      finishReason: "error",
      statusCode: 502,
      streamCompleted: false,
    });
  });
});

describe("readUsageFromResponse", () => {
  it("extracts OpenRouter-style cache accounting fields from usage details", async () => {
    const usage = await readUsageFromResponse(
      Response.json({
        usage: {
          completion_tokens: 7,
          cost_details: {
            cache_discount_micro_usd: 35,
          },
          prompt_tokens: 11,
          prompt_tokens_details: {
            cache_write_tokens: 3,
            cached_tokens: 5,
          },
          total_tokens: 18,
        },
      }),
    );

    expect(usage).toEqual({
      cacheDiscountMicroUsd: 35,
      cachedTokens: 5,
      cacheWriteTokens: 3,
      completionTokens: 7,
      errorMessage: undefined,
      promptTokens: 11,
      totalTokens: 18,
    });
  });

  it("does not settle from negative or fractional provider usage", async () => {
    const usage = await readUsageFromResponse(
      Response.json({
        usage: { completion_tokens: 1.5, prompt_tokens: -1, total_tokens: 0.5 },
      }),
    );

    expect(hasReliableChatUsage(usage)).toBe(false);
    expect(usage).toMatchObject({
      completionTokens: undefined,
      promptTokens: undefined,
      totalTokens: undefined,
    });
  });
});

describe("readOpenRouterObservability", () => {
  it("prefers OpenRouter trace object fields over metadata fallbacks", () => {
    expect(
      readOpenRouterObservability(
        {
          metadata: {
            generation_name: "metadata generation",
            session_id: "metadata_session",
            trace_id: "metadata_trace",
          },
          session_id: "body_session",
          trace: {
            generation_name: "trace generation",
            parent_span_id: "span_parent",
            session_id: "trace_session",
            span_name: "chat completion",
            trace_id: "trace_123",
            trace_name: "checkout",
          },
        },
        new Request("https://gateway.example/v1/chat/completions", {
          headers: {
            "X-Session-Id": "header_session",
          },
        }),
      ),
    ).toEqual({
      generationName: "trace generation",
      parentSpanId: "span_parent",
      sessionId: "body_session",
      spanName: "chat completion",
      traceId: "trace_123",
      traceName: "checkout",
    });
  });
});
