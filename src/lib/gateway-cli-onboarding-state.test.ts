import { describe, expect, it } from "vitest";

import {
  buildGatewayCliOnboardingStatePath,
  parseGatewayCliOnboardingStateResponse,
} from "./gateway-cli-onboarding-state";

function validResponse() {
  return {
    object: "user_onboarding_state",
    userId: "user-secret-id",
    accountType: "individual",
    currentStep: 4,
    onboardingKeyId: "key-secret-id",
    surveySource: "friend_or_colleague",
    completedAt: null as string | null,
    paymentMethodConfigured: true,
    readiness: {
      object: "personal_user_onboarding_readiness",
      status: "blocked",
      api_keys: {
        active_count: 1,
        has_active_key: true,
        latest_key_id: "latest-secret-key-id",
        create_href: "/dashboard#api-key-create",
      },
      credits: {
        balance_micro_usd: 50_000,
        has_positive_balance: true,
        top_up_href: "/billing",
      },
      provider_runtime: {
        configured_providers: ["openai", "anthropic"],
        missing_providers: [
          "deepseek",
          "gemini",
          "groq",
          "mistral",
          "moonshotai",
          "openrouter",
          "together",
          "xai",
        ],
        recommended_provider: "openai",
        total_configured: 2,
        total_supported: 10,
      },
      next_best_action: {
        code: "recommended_model_unavailable",
        href: "/models",
        label: "Review model availability",
        ui_action: { kind: "navigate", target_id: null },
      },
      steps: [
        step("account_workspace", true, null, "/dashboard"),
        step("credits", true, null, "/billing"),
        step("api_key", true, null, "/dashboard#api-key-create"),
        step("provider_runtime", true, null, "/providers"),
        step(
          "recommended_model",
          false,
          "recommended_model_unavailable",
          "/models",
        ),
      ],
      user: {
        id: "user-secret-id",
        email: "private@example.com",
        name: "Private User",
      },
      default_workspace: {
        id: "workspace-secret-id",
        slug: "private-workspace",
        name: "Private Workspace",
        ready: true,
      },
      first_success_smoke: {
        curl_command: "curl -H 'Authorization: Bearer sk-secret'",
        request_headers: { authorization: "Bearer sk-secret" },
        request_body: { messages: [{ role: "user", content: "private" }] },
      },
    },
  };
}

function step(
  key: string,
  ready: boolean,
  blocker_code: string | null,
  action_href: string,
) {
  return {
    action_href,
    blocker_code,
    description: "Long user-facing description",
    key,
    ready,
    ui_action: { kind: "navigate", target_id: null },
  };
}

describe("gateway CLI onboarding state", () => {
  it("targets the session-gated onboarding state endpoint", () => {
    expect(buildGatewayCliOnboardingStatePath()).toBe("/api/onboarding/state");
  });

  it("returns only a deeply frozen, compact progress projection", () => {
    const result = parseGatewayCliOnboardingStateResponse(validResponse());

    expect(result).toEqual({
      accountType: "individual",
      completedAt: null,
      currentStep: 4,
      object: "user_onboarding_state",
      paymentMethodConfigured: true,
      readiness: {
        api_keys: { active_count: 1, has_active_key: true },
        credits: {
          balance_micro_usd: 50_000,
          has_positive_balance: true,
        },
        next_best_action: {
          code: "recommended_model_unavailable",
          href: "/models",
        },
        object: "personal_user_onboarding_readiness",
        provider_runtime: {
          configured_providers: ["openai", "anthropic"],
          recommended_provider: "openai",
          total_configured: 2,
          total_supported: 10,
        },
        status: "blocked",
        steps: [
          { blocker_code: null, key: "account_workspace", ready: true },
          { blocker_code: null, key: "credits", ready: true },
          { blocker_code: null, key: "api_key", ready: true },
          { blocker_code: null, key: "provider_runtime", ready: true },
          {
            blocker_code: "recommended_model_unavailable",
            key: "recommended_model",
            ready: false,
          },
        ],
      },
    });
    expect(Object.isFrozen(result)).toBe(true);
    expect(Object.isFrozen(result.readiness)).toBe(true);
    expect(Object.isFrozen(result.readiness.api_keys)).toBe(true);
    expect(Object.isFrozen(result.readiness.credits)).toBe(true);
    expect(Object.isFrozen(result.readiness.next_best_action)).toBe(true);
    expect(Object.isFrozen(result.readiness.provider_runtime)).toBe(true);
    expect(
      Object.isFrozen(result.readiness.provider_runtime.configured_providers),
    ).toBe(true);
    expect(Object.isFrozen(result.readiness.steps)).toBe(true);
    expect(Object.isFrozen(result.readiness.steps[0])).toBe(true);

    const serialized = JSON.stringify(result);
    expect(serialized).not.toMatch(
      /userId|onboardingKeyId|latest_key_id|default_workspace|email|curl|authorization|request_body|request_headers|secret|private/i,
    );
  });

  it("accepts a complete, ready state with no configured provider omission", () => {
    const input = validResponse();
    input.currentStep = 5;
    input.completedAt = "2026-09-25T08:15:30.000Z";
    input.readiness.status = "ready";
    input.readiness.steps[4] = step(
      "recommended_model",
      true,
      null,
      "/models",
    );
    input.readiness.next_best_action.code = "run_playground";
    input.readiness.next_best_action.href = "/playground";

    expect(parseGatewayCliOnboardingStateResponse(input)).toMatchObject({
      completedAt: "2026-09-25T08:15:30.000Z",
      currentStep: 5,
      readiness: { status: "ready" },
    });
  });

  it("rejects proxies at every projected structured boundary", () => {
    for (const location of [
      "envelope",
      "readiness",
      "api_keys",
      "credits",
      "provider_runtime",
      "configured_providers",
      "missing_providers",
      "next_best_action",
      "steps",
      "step",
    ] as const) {
      const input = validResponse();
      const readiness = input.readiness;
      if (location === "envelope") {
        expect(() =>
          parseGatewayCliOnboardingStateResponse(new Proxy(input, {})),
        ).toThrow("Invalid onboarding state response");
        continue;
      }
      if (location === "readiness") input.readiness = new Proxy(readiness, {});
      else if (location === "step") {
        readiness.steps[0] = new Proxy(readiness.steps[0], {});
      } else if (
        location === "configured_providers" ||
        location === "missing_providers"
      ) {
        readiness.provider_runtime[location] = new Proxy(
          readiness.provider_runtime[location],
          {},
        );
      } else if (location === "api_keys")
        readiness.api_keys = new Proxy(readiness.api_keys, {});
      else if (location === "credits")
        readiness.credits = new Proxy(readiness.credits, {});
      else if (location === "provider_runtime")
        readiness.provider_runtime = new Proxy(readiness.provider_runtime, {});
      else if (location === "next_best_action")
        readiness.next_best_action = new Proxy(readiness.next_best_action, {});
      else readiness.steps = new Proxy(readiness.steps, {});
      expect(
        () => parseGatewayCliOnboardingStateResponse(input),
        location,
      ).toThrow("Invalid onboarding state response");
    }
  });

  it("rejects accessors without invoking them", () => {
    for (const location of [
      "envelope",
      "readiness",
      "api_keys",
      "credits",
      "provider_runtime",
      "next_best_action",
      "steps",
      "step",
    ] as const) {
      const input = validResponse();
      const target =
        location === "envelope"
          ? input
          : location === "readiness"
            ? input.readiness
            : location === "step"
              ? input.readiness.steps[0]
              : input.readiness[location];
      let reads = 0;
      Object.defineProperty(target, Symbol("hostile"), {
        get() {
          reads += 1;
          return "secret";
        },
      });

      expect(
        () => parseGatewayCliOnboardingStateResponse(input),
        location,
      ).toThrow("Invalid onboarding state response");
      expect(reads).toBe(0);
    }
  });

  it.each([
    (input: ReturnType<typeof validResponse>) => {
      input.currentStep = 0;
    },
    (input: ReturnType<typeof validResponse>) => {
      input.currentStep = 5;
      input.completedAt = "2026-02-30T00:00:00Z";
    },
    (input: ReturnType<typeof validResponse>) => {
      input.readiness.api_keys.active_count = 0;
    },
    (input: ReturnType<typeof validResponse>) => {
      input.readiness.credits.has_positive_balance = false;
    },
    (input: ReturnType<typeof validResponse>) => {
      input.readiness.provider_runtime.total_configured = 1;
    },
    (input: ReturnType<typeof validResponse>) => {
      input.readiness.provider_runtime.configured_providers[1] = "openai";
    },
    (input: ReturnType<typeof validResponse>) => {
      input.readiness.provider_runtime.missing_providers[0] = "openai";
    },
    (input: ReturnType<typeof validResponse>) => {
      input.readiness.provider_runtime.recommended_provider = "anthropic";
    },
    (input: ReturnType<typeof validResponse>) => {
      input.readiness.status = "ready";
    },
    (input: ReturnType<typeof validResponse>) => {
      input.readiness.steps[2].ready = false;
      input.readiness.steps[2].blocker_code = "api_key_missing";
    },
    (input: ReturnType<typeof validResponse>) => {
      input.readiness.steps[4].blocker_code = "wrong_blocker";
    },
    (input: ReturnType<typeof validResponse>) => {
      input.readiness.next_best_action.href = "https://evil.example";
    },
  ])("rejects malformed or inconsistent responses", (mutate) => {
    const input = validResponse();
    mutate(input);
    expect(() => parseGatewayCliOnboardingStateResponse(input)).toThrowError(
      new TypeError("Invalid onboarding state response"),
    );
  });

  it("bounds provider and step collections and rejects sparse arrays", () => {
    const tooMany = validResponse();
    tooMany.readiness.provider_runtime.configured_providers = new Array(11).fill(
      "openai",
    );
    expect(() => parseGatewayCliOnboardingStateResponse(tooMany)).toThrow();

    for (const field of ["steps", "configured_providers"] as const) {
      const input = validResponse();
      if (field === "steps") input.readiness.steps = new Array(5);
      else input.readiness.provider_runtime.configured_providers = new Array(2);
      expect(() => parseGatewayCliOnboardingStateResponse(input)).toThrow();
    }
  });
});
