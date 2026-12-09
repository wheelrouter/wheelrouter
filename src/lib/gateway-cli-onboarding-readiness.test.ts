import { describe, expect, it } from "vitest";

import {
  buildGatewayCliOnboardingReadinessPath,
  parseGatewayCliOnboardingReadinessResponse,
} from "./gateway-cli-onboarding-readiness";

function response(overrides: Record<string, unknown> = {}) {
  return {
    object: "personal_user_onboarding_readiness",
    api_keys: {
      active_count: 1,
      create_href: "/dashboard#api-key-create",
      has_active_key: true,
      latest_key_id: "key_private",
    },
    credits: {
      balance_micro_usd: 5_000_000,
      has_positive_balance: true,
      top_up_href: "/billing",
    },
    default_workspace: {
      id: "workspace_private",
      name: "Private workspace",
      ready: true,
      slug: "private-workspace",
    },
    first_success_smoke: {
      curl_command: "curl -H 'Authorization: Bearer sk-private'",
      request_body: { messages: [{ content: "private prompt" }] },
      request_headers: { authorization: "Bearer sk-private" },
    },
    next_best_action: {
      code: "run_playground",
      href: "/playground",
      label: "Run the first model request in Playground",
    },
    provider_runtime: {
      configured_providers: ["openai"],
      missing_providers: ["anthropic"],
      recommended_provider: "openai",
      total_configured: 1,
      total_supported: 2,
    },
    recommended_model: {
      id: "openai/gpt-5-mini",
      name: "GPT-5 mini",
      provider: "openai",
    },
    status: "ready",
    steps: [
      { blocker_code: null, key: "account_workspace", ready: true },
      { blocker_code: null, key: "credits", ready: true },
      { blocker_code: null, key: "api_key", ready: true },
      { blocker_code: null, key: "provider_runtime", ready: true },
      { blocker_code: null, key: "recommended_model", ready: true },
    ],
    user: {
      email: "private@example.com",
      id: "user_private",
      name: "Private User",
    },
    raw_error: "provider failed with a private credential",
    ...overrides,
  };
}

describe("gateway CLI onboarding readiness", () => {
  it("targets the personal onboarding readiness endpoint", () => {
    expect(buildGatewayCliOnboardingReadinessPath()).toBe(
      "/api/onboarding/readiness",
    );
  });

  it("projects a compact, deeply frozen safe summary", () => {
    const result = parseGatewayCliOnboardingReadinessResponse(response());

    expect(result).toEqual({
      api_keys: { active_count: 1, has_active_key: true },
      credits: {
        balance_micro_usd: 5_000_000,
        has_positive_balance: true,
      },
      next_best_action: { code: "run_playground", href: "/playground" },
      provider_runtime: {
        configured_providers: ["openai"],
        missing_providers: ["anthropic"],
        recommended_provider: "openai",
        total_configured: 1,
        total_supported: 2,
      },
      recommended_model: {
        id: "openai/gpt-5-mini",
        name: "GPT-5 mini",
        provider: "openai",
      },
      status: "ready",
      steps: [
        { blocker_code: null, key: "account_workspace", ready: true },
        { blocker_code: null, key: "credits", ready: true },
        { blocker_code: null, key: "api_key", ready: true },
        { blocker_code: null, key: "provider_runtime", ready: true },
        { blocker_code: null, key: "recommended_model", ready: true },
      ],
    });
    expect(Object.isFrozen(result)).toBe(true);
    expect(Object.isFrozen(result.api_keys)).toBe(true);
    expect(Object.isFrozen(result.provider_runtime.configured_providers)).toBe(
      true,
    );
    expect(Object.isFrozen(result.recommended_model)).toBe(true);
    expect(Object.isFrozen(result.steps)).toBe(true);
    expect(result.steps.every(Object.isFrozen)).toBe(true);

    expect(JSON.stringify(result)).not.toMatch(
      /"user"|email|latest_key_id|default_workspace|request_body|request_headers|curl|raw_error|private/i,
    );
  });

  it("accepts a consistent blocked response and retains only the first action", () => {
    const result = parseGatewayCliOnboardingReadinessResponse(
      response({
        api_keys: { active_count: 0, has_active_key: false },
        credits: { balance_micro_usd: 0, has_positive_balance: false },
        next_best_action: { code: "credits_empty", href: "/billing" },
        provider_runtime: {
          configured_providers: [],
          missing_providers: ["anthropic", "openai"],
          recommended_provider: null,
          total_configured: 0,
          total_supported: 2,
        },
        recommended_model: null,
        status: "blocked",
        steps: [
          { blocker_code: null, key: "account_workspace", ready: true },
          { blocker_code: "credits_empty", key: "credits", ready: false },
          { blocker_code: "api_key_missing", key: "api_key", ready: false },
          {
            blocker_code: "provider_runtime_not_configured",
            key: "provider_runtime",
            ready: false,
          },
          {
            blocker_code: "recommended_model_unavailable",
            key: "recommended_model",
            ready: false,
          },
        ],
      }),
    );

    expect(result).toMatchObject({
      next_best_action: { code: "credits_empty", href: "/billing" },
      recommended_model: null,
      status: "blocked",
    });
  });

  it.each([
    null,
    [],
    {},
    response({ object: "wrong" }),
    response({ api_keys: { active_count: 0, has_active_key: true } }),
    response({ credits: { balance_micro_usd: 0, has_positive_balance: true } }),
    response({ status: "blocked" }),
    response({
      provider_runtime: {
        configured_providers: ["openai"],
        missing_providers: ["openai"],
        recommended_provider: "openai",
        total_configured: 1,
        total_supported: 2,
      },
    }),
    response({
      provider_runtime: {
        configured_providers: ["openai"],
        missing_providers: ["anthropic"],
        recommended_provider: "anthropic",
        total_configured: 1,
        total_supported: 2,
      },
    }),
    response({
      recommended_model: {
        id: "anthropic/claude",
        name: "Claude",
        provider: "anthropic",
      },
    }),
    response({ next_best_action: { code: "run_playground", href: "/models" } }),
    response({ steps: [] }),
    response({
      steps: response().steps.map((step) => ({ ...step })).reverse(),
    }),
  ])("rejects malformed or inconsistent response %#", (input) => {
    expect(() => parseGatewayCliOnboardingReadinessResponse(input)).toThrow(
      "Invalid onboarding readiness response",
    );
  });

  it("rejects accessors without executing them", () => {
    let getterCalls = 0;
    const hostile = response();
    Object.defineProperty(hostile, "raw_error", {
      enumerable: true,
      get() {
        getterCalls += 1;
        return "private error";
      },
    });

    expect(() => parseGatewayCliOnboardingReadinessResponse(hostile)).toThrow(
      "Invalid onboarding readiness response",
    );
    expect(getterCalls).toBe(0);
  });

  it("rejects nested accessors and proxies without invoking them", () => {
    let getterCalls = 0;
    const apiKeys = { active_count: 1, has_active_key: true };
    Object.defineProperty(apiKeys, "latest_key_id", {
      enumerable: true,
      get() {
        getterCalls += 1;
        return "key_private";
      },
    });
    expect(() =>
      parseGatewayCliOnboardingReadinessResponse(response({ api_keys: apiKeys })),
    ).toThrow("Invalid onboarding readiness response");
    expect(getterCalls).toBe(0);

    let trapCalls = 0;
    const providers = ["openai"];
    const proxy = new Proxy(providers, {
      ownKeys() {
        trapCalls += 1;
        return Reflect.ownKeys(providers);
      },
    });
    expect(() =>
      parseGatewayCliOnboardingReadinessResponse(
        response({
          provider_runtime: {
            configured_providers: proxy,
            missing_providers: ["anthropic"],
            recommended_provider: "openai",
            total_configured: 1,
            total_supported: 2,
          },
        }),
      ),
    ).toThrow("Invalid onboarding readiness response");
    expect(trapCalls).toBe(0);
  });

  it("rejects oversized values, collections, sparse arrays, and unsafe numbers", () => {
    expect(() =>
      parseGatewayCliOnboardingReadinessResponse(
        response({
          recommended_model: {
            id: "x".repeat(201),
            name: "model",
            provider: "openai",
          },
        }),
      ),
    ).toThrow("Invalid onboarding readiness response");
    expect(() =>
      parseGatewayCliOnboardingReadinessResponse(
        response({ api_keys: { active_count: Number.MAX_SAFE_INTEGER + 1, has_active_key: true } }),
      ),
    ).toThrow("Invalid onboarding readiness response");
    expect(() =>
      parseGatewayCliOnboardingReadinessResponse(
        response({ api_keys: { active_count: 10_001, has_active_key: true } }),
      ),
    ).toThrow("Invalid onboarding readiness response");

    const sparseProviders = Array(2);
    sparseProviders[0] = "openai";
    expect(() =>
      parseGatewayCliOnboardingReadinessResponse(
        response({
          provider_runtime: {
            configured_providers: sparseProviders,
            missing_providers: [],
            recommended_provider: "openai",
            total_configured: 2,
            total_supported: 2,
          },
        }),
      ),
    ).toThrow("Invalid onboarding readiness response");
  });

  it("uses a fixed error that cannot reflect hostile input", () => {
    expect(() =>
      parseGatewayCliOnboardingReadinessResponse(
        response({ status: "customer-secret-value" }),
      ),
    ).toThrowError(new TypeError("Invalid onboarding readiness response"));
  });
});
