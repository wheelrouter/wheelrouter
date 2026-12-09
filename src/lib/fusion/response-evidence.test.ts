import { describe, expect, it } from "vitest";

import {
  readFusionMeasuredUsage,
  readFusionResponseEvidence,
  sumFusionMeasuredCostMicroUsd,
} from "#/lib/fusion/response-evidence";

describe("Fusion response evidence", () => {
  it("reads measured token and gateway cost facts", () => {
    expect(
      readFusionMeasuredUsage({
        completion_tokens: 7,
        cost: 0.000016,
        cost_micro_usd: 16,
        is_byok: true,
        prompt_tokens: 11,
        total_tokens: 18,
      }),
    ).toEqual({
      completionTokens: 7,
      costMicroUsd: 16,
      isByok: true,
      promptTokens: 11,
      totalTokens: 18,
    });
  });

  it("rejects malformed or estimate-only usage", () => {
    expect(readFusionMeasuredUsage(null)).toBeNull();
    expect(readFusionMeasuredUsage({ cost: 0.2 })).toBeNull();
    expect(readFusionMeasuredUsage({ total_tokens: -1 })).toBeNull();
  });

  it("sums only measured child costs", () => {
    expect(
      sumFusionMeasuredCostMicroUsd([
        {
          cacheSourceId: null,
          generationId: "gen_1",
          model: "openai/gpt-4.1-mini",
          provider: "openai",
          providerRequestId: "req_1",
          providerResponseId: "chatcmpl_1",
          statusCode: 200,
          upstreamModel: "gpt-4.1-mini",
          usage: {
            completionTokens: 7,
            costMicroUsd: 16,
            isByok: false,
            promptTokens: 11,
            totalTokens: 18,
          },
        },
        null,
        {
          cacheSourceId: null,
          generationId: "gen_2",
          model: "anthropic/claude-sonnet-4",
          provider: "anthropic",
          providerRequestId: "req_2",
          providerResponseId: "msg_2",
          statusCode: 200,
          upstreamModel: "claude-sonnet-4",
          usage: {
            completionTokens: null,
            costMicroUsd: 9,
            isByok: true,
            promptTokens: null,
            totalTokens: null,
          },
        },
      ]),
    ).toBe(25);
  });

  it("prefers gateway headers and keeps provider ids distinct", () => {
    const response = new Response(null, {
      headers: {
        "anthropic-request-id": "fallback_request",
        "x-gateway-byok": "true",
        "x-gateway-provider": "anthropic",
        "x-gateway-upstream-model": "claude-sonnet-4",
        "x-generation-id": "gen_header",
        "x-request-id": "provider_request",
      },
      status: 200,
    });

    expect(
      readFusionResponseEvidence(response, {
        id: "gen_body",
        model: "anthropic/claude-sonnet-4",
        provider_response_id: "msg_provider",
        usage: { cost_micro_usd: 21, is_byok: false, total_tokens: 19 },
      }),
    ).toMatchObject({
      generationId: "gen_header",
      model: "anthropic/claude-sonnet-4",
      provider: "anthropic",
      providerRequestId: "provider_request",
      providerResponseId: "msg_provider",
      upstreamModel: "claude-sonnet-4",
      usage: { costMicroUsd: 21, isByok: true, totalTokens: 19 },
    });
  });

  it("falls back across provider request id headers", () => {
    expect(
      readFusionResponseEvidence(
        new Response(null, { headers: { "request-id": "request_fallback" } }),
      ).providerRequestId,
    ).toBe("request_fallback");
    expect(
      readFusionResponseEvidence(
        new Response(null, {
          headers: { "anthropic-request-id": "anthropic_fallback" },
        }),
      ).providerRequestId,
    ).toBe("anthropic_fallback");
  });
});
