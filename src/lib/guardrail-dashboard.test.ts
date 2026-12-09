import { describe, expect, it } from "vitest";

import {
  assignmentCountLabel,
  buildGuardrailPolicyPayload,
  createGuardrailPolicyDraft,
} from "#/lib/guardrail-dashboard";

describe("guardrail dashboard policy editing", () => {
  it("round-trips allow and deny restrictions into the existing write contract", () => {
    const draft = createGuardrailPolicyDraft({
      allowed_models: ["openai/gpt-5"],
      allowed_providers: ["openai"],
      ignored_models: ["openai/gpt-4"],
      ignored_providers: ["legacy"],
      limit_usd: 25,
    });

    expect(buildGuardrailPolicyPayload(draft)).toEqual({
      ok: true,
      value: {
        allowed_models: ["openai/gpt-5"],
        allowed_providers: ["openai"],
        ignored_models: ["openai/gpt-4"],
        ignored_providers: ["legacy"],
        limit_usd: 25,
      },
    });
  });

  it("trims, deduplicates, and clears comma-separated restrictions", () => {
    expect(
      buildGuardrailPolicyPayload({
        allowedModels: " openai/gpt-5, openai/gpt-5 ",
        allowedProviders: "",
        ignoredModels: "anthropic/legacy",
        ignoredProviders: " legacy, legacy ",
        limitUsd: "",
      }),
    ).toMatchObject({
      ok: true,
      value: {
        allowed_models: ["openai/gpt-5"],
        allowed_providers: null,
        ignored_models: ["anthropic/legacy"],
        ignored_providers: ["legacy"],
        limit_usd: null,
      },
    });
  });

  it("rejects invalid spend limits before calling the API", () => {
    expect(
      buildGuardrailPolicyPayload({
        allowedModels: "",
        allowedProviders: "",
        ignoredModels: "",
        ignoredProviders: "",
        limitUsd: "-1",
      }),
    ).toEqual({ error: "invalid_limit", ok: false });
  });

  it("does not describe an empty assignment list as applying to all subjects", () => {
    const labels = {
      count: (value: number) => `${value} assigned`,
      manage: "Manage",
      none: "None assigned",
    };
    expect(assignmentCountLabel(undefined, labels)).toBe("Manage");
    expect(assignmentCountLabel([], labels)).toBe("None assigned");
    expect(assignmentCountLabel(["one"], labels)).toBe("1 assigned");
  });
});
