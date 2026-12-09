import { describe, expect, it } from "vitest";
import {
  MANAGED_COMMERCIAL_POLICY_VERSION,
  readManagedCommercialPolicyConfig,
  type ManagedCommercialPolicyBinding,
} from "./managed-commercial-policy";

const binding: ManagedCommercialPolicyBinding = {
  billingEnvironment: "test",
  managedEnvironment: "test",
  managedInstanceId: "sandbox-commercial",
};

const policy = {
  version: MANAGED_COMMERCIAL_POLICY_VERSION,
  billingEnvironment: "test",
  managed: {
    environment: "test",
    instanceId: "sandbox-commercial",
  },
  tier: "pay_as_you_go",
  pricing: { kind: "markup", basisPoints: 500 },
  credits: {
    currency: "USD",
    ledgerUnit: "micro-usd",
    microUsdPerUsd: 1_000_000,
    cashIncrementMicroUsd: 10_000,
    redemption: "original-payment-method-only",
  },
  paymentMethods: ["card", "link"],
  tax: {
    handling: "stripe-tax",
    declarationRef: "policy/tax/test-2026-09-22",
  },
};

function enabled(candidate: unknown = policy) {
  return {
    MANAGED_COMMERCIAL_POLICY_ENABLED: "true",
    MANAGED_COMMERCIAL_POLICY_JSON: JSON.stringify(candidate),
  };
}

describe("managed commercial policy", () => {
  it("is disabled by default without parsing a policy", () => {
    expect(
      readManagedCommercialPolicyConfig(binding, {
        MANAGED_COMMERCIAL_POLICY_JSON: "not json",
      }),
    ).toEqual({ enabled: false });
  });

  it.each(["1", "yes", "enabled"])(
    "rejects ambiguous activation %s",
    (value) => {
      expect(() =>
        readManagedCommercialPolicyConfig(binding, {
          MANAGED_COMMERCIAL_POLICY_ENABLED: value,
        }),
      ).toThrow("must be true or false");
    },
  );

  it("accepts one complete policy bound to the current target", () => {
    expect(readManagedCommercialPolicyConfig(binding, enabled())).toEqual({
      enabled: true,
      policy,
    });
  });

  it.each([
    ["billing environment", { ...policy, billingEnvironment: "live" }],
    [
      "managed environment",
      { ...policy, managed: { ...policy.managed, environment: "live" } },
    ],
    [
      "managed instance",
      { ...policy, managed: { ...policy.managed, instanceId: "other-core" } },
    ],
  ])("rejects a mismatched %s", (_label, candidate) => {
    expect(() =>
      readManagedCommercialPolicyConfig(binding, enabled(candidate)),
    ).toThrow("must match the billing environment and managed target");
  });

  it("requires billing and managed policy environments to agree", () => {
    const liveBinding = {
      billingEnvironment: "live" as const,
      managedEnvironment: "test" as const,
      managedInstanceId: "sandbox-commercial",
    };
    expect(() =>
      readManagedCommercialPolicyConfig(
        liveBinding,
        enabled({ ...policy, billingEnvironment: "live" }),
      ),
    ).toThrow("billing and managed environments must match");
  });

  it.each(["todo", "example-tier", "bad tier", "A"])(
    "rejects invalid or placeholder tier %j",
    (tier) => {
      expect(() =>
        readManagedCommercialPolicyConfig(
          binding,
          enabled({ ...policy, tier }),
        ),
      ).toThrow("tier must be explicit");
    },
  );

  it.each([
    [{ kind: "commission", basisPoints: 500 }, "platform_fee or markup"],
    [{ kind: "markup", basisPoints: -1 }, "0 through 10000"],
    [{ kind: "markup", basisPoints: 10_001 }, "0 through 10000"],
    [{ kind: "markup", basisPoints: 1.5 }, "0 through 10000"],
  ])("rejects invalid pricing %#", (pricing, message) => {
    expect(() =>
      readManagedCommercialPolicyConfig(
        binding,
        enabled({ ...policy, pricing }),
      ),
    ).toThrow(message);
  });

  it.each([
    { currency: "EUR" },
    { ledgerUnit: "credits" },
    { microUsdPerUsd: 100 },
    { cashIncrementMicroUsd: 1 },
    { redemption: "cash-on-demand" },
  ])("rejects an inconsistent credit-to-cash rule %#", (override) => {
    expect(() =>
      readManagedCommercialPolicyConfig(
        binding,
        enabled({
          ...policy,
          credits: { ...policy.credits, ...override },
        }),
      ),
    ).toThrow("credit-to-cash rule");
  });

  it.each([
    [[], "must not be empty"],
    [["card", "card"], "must be unique"],
    [["card", "wire_transfer"], "is unsupported"],
  ])("rejects invalid payment methods %#", (paymentMethods, message) => {
    expect(() =>
      readManagedCommercialPolicyConfig(
        binding,
        enabled({ ...policy, paymentMethods }),
      ),
    ).toThrow(message);
  });

  it.each([
    [
      { ...policy.tax, handling: "unspecified" },
      "tax handling must be explicit",
    ],
    [
      { ...policy.tax, declarationRef: "replace-with-tax-policy" },
      "approved declaration",
    ],
    [{ ...policy.tax, declarationRef: "pending" }, "approved declaration"],
  ])("rejects incomplete tax policy %#", (tax, message) => {
    expect(() =>
      readManagedCommercialPolicyConfig(binding, enabled({ ...policy, tax })),
    ).toThrow(message);
  });

  it("rejects unknown fields instead of silently weakening the policy", () => {
    expect(() =>
      readManagedCommercialPolicyConfig(
        binding,
        enabled({ ...policy, approvalOverride: true }),
      ),
    ).toThrow("versioned schema exactly");
  });

  it("rejects malformed and oversized policy documents", () => {
    expect(() =>
      readManagedCommercialPolicyConfig(binding, {
        MANAGED_COMMERCIAL_POLICY_ENABLED: "true",
        MANAGED_COMMERCIAL_POLICY_JSON: "{broken",
      }),
    ).toThrow("valid JSON");
    expect(() =>
      readManagedCommercialPolicyConfig(binding, {
        MANAGED_COMMERCIAL_POLICY_ENABLED: "true",
        MANAGED_COMMERCIAL_POLICY_JSON: "x".repeat(16_385),
      }),
    ).toThrow("bounded commercial policy");
  });
});
