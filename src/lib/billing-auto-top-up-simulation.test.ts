import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import {
  BILLING_AUTO_TOP_UP_SIMULATION_LIMITS,
  simulateOffSessionAutoTopUp,
} from "./billing-auto-top-up-simulation";

const acceptedInput = Object.freeze({
  environment: "test_fixture",
  fixtureAccountRef: "fixture:account-alpha",
  fixtureWorkspaceRef: "fixture:workspace-alpha",
  fixtureAttemptRef: "fixture:attempt-alpha",
  previousBalanceMicroUsd: 5_010_000,
  balanceMicroUsd: 5_000_000,
  thresholdMicroUsd: 5_000_000,
  amountMicroUsd: 25_000_000,
  concurrentRequestCount: 8,
  replayRequestCount: 4,
  paymentOutcome: "captured",
  creditAttemptOutcomes: ["granted"],
} as const);

function simulate(overrides: Record<string, unknown> = {}) {
  return simulateOffSessionAutoTopUp({ ...acceptedInput, ...overrides });
}

describe("offline off-session auto top-up simulation", () => {
  it("models one threshold crossing and converges concurrent replays", () => {
    expect(simulate()).toEqual({
      schema: "ai_gateway.billing_auto_top_up_simulation.v1",
      stage: "accepted_offline",
      simulated: true,
      environment: "test_fixture",
      stripe_requests: 0,
      database_writes: 0,
      threshold_crossings: 1,
      order_count: 1,
      payment_intent_count: 1,
      ledger_grant_count: 1,
      concurrent_request_count: 8,
      replay_request_count: 4,
      concurrency_converged: true,
      replay_converged: true,
      captured_then_credit_recovery: false,
      final_balance_micro_usd: 30_000_000,
    });
  });

  it("recovers credit after capture without another simulated PaymentIntent", () => {
    expect(simulate({ creditAttemptOutcomes: ["failed", "granted"] })).toMatchObject({
      stage: "accepted_offline",
      payment_intent_count: 1,
      ledger_grant_count: 1,
      captured_then_credit_recovery: true,
      stripe_requests: 0,
      database_writes: 0,
    });
  });

  it.each([
    ["live", "environment_invalid"],
    ["test", "environment_invalid"],
  ])("rejects environment %s", (environment, code) => {
    expect(() => simulate({ environment })).toThrow(code);
  });

  it.each([
    ["fixtureAccountRef", "user_123456789"],
    ["fixtureWorkspaceRef", "cus_123456789"],
    ["fixtureAttemptRef", "pi_123456789"],
    ["fixtureAccountRef", "fixture:cus-123456789"],
    ["fixtureWorkspaceRef", "fixture:user-123456789"],
    ["fixtureAttemptRef", "fixture:pi-123456789"],
  ])("rejects real-looking ref in %s", (field, value) => {
    expect(() => simulate({ [field]: value })).toThrow("fixture_ref_invalid");
  });

  it.each([
    ["amountMicroUsd", 0, "amount_invalid"],
    ["amountMicroUsd", 1_000_001, "amount_invalid"],
    ["amountMicroUsd", BILLING_AUTO_TOP_UP_SIMULATION_LIMITS.amountMicroUsd.max + 10_000, "amount_invalid"],
    ["thresholdMicroUsd", -1, "threshold_invalid"],
    ["thresholdMicroUsd", BILLING_AUTO_TOP_UP_SIMULATION_LIMITS.thresholdMicroUsd.max + 1, "threshold_invalid"],
    ["balanceMicroUsd", 0.5, "balance_invalid"],
  ])("rejects invalid money %s=%s", (field, value, code) => {
    expect(() => simulate({ [field]: value })).toThrow(code);
  });

  it("requires an actual transition from above to at-or-below threshold", () => {
    expect(() => simulate({ previousBalanceMicroUsd: 5_000_000 })).toThrow(
      "threshold_crossing_required",
    );
    expect(() => simulate({ balanceMicroUsd: 5_000_001 })).toThrow(
      "threshold_crossing_required",
    );
  });

  it("rejects duplicate grants", () => {
    expect(() =>
      simulate({ creditAttemptOutcomes: ["granted", "granted"] }),
    ).toThrow("duplicate_grant");
  });

  it.each([
    { outcomes: [] },
    { outcomes: ["failed"] },
    { outcomes: ["unknown"] },
    { outcomes: ["failed", "unknown"] },
    { outcomes: ["failed", "failed", "granted"] },
  ])("rejects uncertain recovery %#", ({ outcomes: creditAttemptOutcomes }) => {
    expect(() => simulate({ creditAttemptOutcomes })).toThrow(
      "credit_recovery_uncertain",
    );
  });

  it("rejects an uncertain payment state", () => {
    expect(() => simulate({ paymentOutcome: "unknown" })).toThrow(
      "payment_state_uncertain",
    );
  });

  it("has no external execution boundary or dynamic import", () => {
    const source = readFileSync(
      fileURLToPath(new URL("./billing-auto-top-up-simulation.ts", import.meta.url)),
      "utf8",
    );
    expect(source).not.toMatch(/^\s*import\s/m);
    expect(source).not.toMatch(/\bimport\s*\(/);
    expect(source).not.toMatch(/\bfetch\s*\(/);
    expect(source).not.toMatch(/from\s+["'](?:stripe|#\/db|\.\.\/db)/);
  });

  it("rejects accessors without invoking them", () => {
    let invoked = false;
    const input = { ...acceptedInput } as Record<string, unknown>;
    Object.defineProperty(input, "fixtureAccountRef", {
      enumerable: true,
      get() {
        invoked = true;
        return "fixture:account-alpha";
      },
    });

    expect(() => simulateOffSessionAutoTopUp(input)).toThrow("input_invalid");
    expect(invoked).toBe(false);
  });

  it("returns frozen metadata without fixture identifiers", () => {
    const result = simulate();
    expect(Object.isFrozen(result)).toBe(true);
    expect(JSON.stringify(result)).not.toContain("fixture:");
    expect(Object.keys(result)).not.toContain("acceptance_ref");
  });
});
