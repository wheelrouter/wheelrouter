import { describe, expect, it } from "vitest";

import {
  API_KEY_AUTOMATION_RESTRICTED_ACTIONS,
  buildApiKeyAutomationExecutionPolicy,
} from "./api-key-automation-execution-policy";

describe("API-key automation execution policy", () => {
  it("builds the established fail-closed policy exactly", () => {
    expect(buildApiKeyAutomationExecutionPolicy()).toEqual({
      object: "dashboard_api_key_automation_execution_policy",
      automated_execution_allowed: false,
      requires_explicit_operator_authorization: true,
      restricted_actions: [
        "create_api_key",
        "provider_models_probe",
        "provider_chat_completion",
        "record_smoke_evidence",
      ],
      next_operator_step:
        "Automation must stop until a human explicitly authorizes the concrete environment and operation.",
    });
  });

  it("freezes both the policy and its restricted action tuple", () => {
    const policy = buildApiKeyAutomationExecutionPolicy();

    expect(Object.isFrozen(policy)).toBe(true);
    expect(Object.isFrozen(policy.restricted_actions)).toBe(true);
    expect(policy.restricted_actions).toBe(
      API_KEY_AUTOMATION_RESTRICTED_ACTIONS,
    );

    expect(Reflect.set(policy, "automated_execution_allowed", true)).toBe(
      false,
    );
    expect(() =>
      Object.defineProperty(policy.restricted_actions, "0", {
        value: "unsafe_action",
      }),
    ).toThrow(TypeError);
    expect(policy.automated_execution_allowed).toBe(false);
    expect(policy.restricted_actions[0]).toBe("create_api_key");
  });

  it("does not serialize secret-bearing field names", () => {
    const serialized = JSON.stringify(buildApiKeyAutomationExecutionPolicy());
    const fieldNames = Array.from(
      serialized.matchAll(/"([^"\\]+)"\s*:/g),
      (match) => match[1],
    );

    expect(fieldNames).not.toContain("plaintext");
    expect(fieldNames).not.toContain("secret");
    expect(fieldNames).not.toContain("token");
    expect(fieldNames).not.toContain("authorization_header");
  });
});
