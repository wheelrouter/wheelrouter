import { describe, expect, it } from "vitest";

import {
  createGenerationRouteAttempts,
  parseGenerationRouteAttempts,
  serializeGenerationRouteAttempts,
  toOpenRouterProviderResponses,
} from "#/lib/generation-route-attempts";

describe("generation route attempt persistence", () => {
  it("enriches provider attempts with safe diagnostics before persistence", () => {
    expect(
      createGenerationRouteAttempts({
        attempts: [
          {
            byok: true,
            errorType: "rate_limit_error",
            latencyMs: 81,
            providerAttempts: 3,
            providerCode: "rate_limit_exceeded",
            retryAfterSeconds: 12,
            status: 429,
            upstreamId: "req_attempt_1",
          },
          { latencyMs: 120, status: 503 },
          { latencyMs: 42, serviceTier: "priority", status: 200 },
        ],
        model: "openai/gpt-4.1-mini",
        provider: "openai",
      }),
    ).toEqual([
      {
        errorType: "rate_limit_error",
        isByok: true,
        latencyMs: 81,
        model: "openai/gpt-4.1-mini",
        provider: "openai",
        providerAttempts: 3,
        providerCode: "rate_limit_exceeded",
        reason: "rate_limited",
        retryAfterSeconds: 12,
        status: 429,
        upstreamId: "req_attempt_1",
      },
      {
        latencyMs: 120,
        model: "openai/gpt-4.1-mini",
        provider: "openai",
        reason: "upstream_error",
        status: 503,
      },
      {
        latencyMs: 42,
        model: "openai/gpt-4.1-mini",
        provider: "openai",
        reason: "selected",
        routedServiceTier: "priority",
        status: 200,
      },
    ]);
  });

  it("preserves dispatch order while stripping non-operational fields", () => {
    const persisted = serializeGenerationRouteAttempts(
      JSON.stringify([
        {
          apiKey: "provider-secret",
          byok: true,
          errorType: "  overloaded_error  ",
          latencyMs: 90,
          model: "  anthropic/claude-sonnet-4  ",
          provider: "  anthropic  ",
          providerAttempts: 2,
          providerCode: "  overloaded  ",
          reason: "  upstream_error  ",
          retryAfterSeconds: 4,
          routedServiceTier: "  flex  ",
          status: 529,
          upstreamId: "  req_anthropic_1  ",
        },
        {
          credentialId: "cred_private",
          model: "openai/gpt-4.1-mini",
          provider: "openai",
          reason: "selected",
          status: 200,
        },
      ]),
    );

    expect(JSON.parse(persisted!)).toEqual([
      {
        errorType: "overloaded_error",
        isByok: true,
        latencyMs: 90,
        model: "anthropic/claude-sonnet-4",
        provider: "anthropic",
        providerAttempts: 2,
        providerCode: "overloaded",
        reason: "upstream_error",
        retryAfterSeconds: 4,
        routedServiceTier: "flex",
        status: 529,
        upstreamId: "req_anthropic_1",
      },
      {
        model: "openai/gpt-4.1-mini",
        provider: "openai",
        reason: "selected",
        status: 200,
      },
    ]);
    expect(
      toOpenRouterProviderResponses(parseGenerationRouteAttempts(persisted)),
    ).toEqual([
      {
        is_byok: true,
        latency: 90,
        model_permaslug: "anthropic/claude-sonnet-4",
        provider_name: "anthropic",
        routed_service_tier: "flex",
        status: 529,
        upstream_id: "req_anthropic_1",
      },
      {
        model_permaslug: "openai/gpt-4.1-mini",
        provider_name: "openai",
        status: 200,
      },
    ]);
  });

  it("keeps bounded retry diagnostics and drops invalid or oversized values", () => {
    expect(
      parseGenerationRouteAttempts(
        JSON.stringify([
          {
            errorType: "e".repeat(100),
            model: "openai/gpt-4.1-mini",
            provider: "openai",
            providerAttempts: 100,
            providerCode: "p".repeat(100),
            reason: "rate_limited",
            retryAfterSeconds: 86_400,
            status: 429,
          },
          {
            errorType: "e".repeat(101),
            model: "openai/gpt-4.1-mini",
            provider: "openai",
            providerAttempts: 101,
            providerCode: "p".repeat(101),
            reason: "upstream_error",
            retryAfterSeconds: 86_401,
            status: 503,
          },
          {
            errorType: "",
            model: "openai/gpt-4.1-mini",
            provider: "openai",
            providerAttempts: 0,
            providerCode: 429,
            reason: "upstream_error",
            retryAfterSeconds: -1,
            status: 503,
          },
          {
            errorType: ["provider_unavailable"],
            model: "openai/gpt-4.1-mini",
            provider: "openai",
            providerAttempts: 1.5,
            providerCode: { code: "upstream_error" },
            reason: "upstream_error",
            retryAfterSeconds: Number.NaN,
            status: 503,
          },
        ]),
      ),
    ).toEqual([
      {
        errorType: "e".repeat(100),
        model: "openai/gpt-4.1-mini",
        provider: "openai",
        providerAttempts: 100,
        providerCode: "p".repeat(100),
        reason: "rate_limited",
        retryAfterSeconds: 86_400,
        status: 429,
      },
      {
        model: "openai/gpt-4.1-mini",
        provider: "openai",
        reason: "upstream_error",
        status: 503,
      },
      {
        model: "openai/gpt-4.1-mini",
        provider: "openai",
        reason: "upstream_error",
        status: 503,
      },
      {
        model: "openai/gpt-4.1-mini",
        provider: "openai",
        reason: "upstream_error",
        status: 503,
      },
    ]);
  });

  it("drops provider codes from status 500 at the canonical boundary", () => {
    expect(
      parseGenerationRouteAttempts(
        JSON.stringify([
          {
            errorType: "server_error",
            model: "openai/gpt-4.1-mini",
            provider: "openai",
            providerCode: "private_backend_failure",
            reason: "upstream_error",
            status: 500,
          },
          {
            errorType: "overloaded_error",
            model: "openai/gpt-4.1-mini",
            provider: "openai",
            providerCode: "overloaded",
            reason: "upstream_error",
            status: 529,
          },
        ]),
      ),
    ).toEqual([
      {
        errorType: "server_error",
        model: "openai/gpt-4.1-mini",
        provider: "openai",
        reason: "upstream_error",
        status: 500,
      },
      {
        errorType: "overloaded_error",
        model: "openai/gpt-4.1-mini",
        provider: "openai",
        providerCode: "overloaded",
        reason: "upstream_error",
        status: 529,
      },
    ]);
  });

  it("drops malformed rows and caps persisted attempts at twenty", () => {
    const validAttempts = Array.from({ length: 21 }, (_, index) => ({
      model: `model-${index}`,
      provider: "provider",
      reason: "upstream_error",
      status: 500,
    }));
    const attempts = parseGenerationRouteAttempts(
      JSON.stringify([
        { ...validAttempts[0], status: 99 },
        {
          ...validAttempts[0],
          apiKey: "provider-secret",
          model: "x".repeat(201),
        },
        ...validAttempts,
      ]),
    );

    // The bound applies to dispatched header rows before validation so an
    // attacker cannot use invalid prefixes to force unbounded parsing.
    expect(attempts).toHaveLength(18);
    expect(attempts[0]?.model).toBe("model-0");
    expect(attempts.at(-1)?.model).toBe("model-17");
    expect(serializeGenerationRouteAttempts("not-json")).toBeNull();
  });
});
