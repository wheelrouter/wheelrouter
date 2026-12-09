import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => {
  const fetch = vi.fn(() => {
    throw new Error("Network forbidden in offline billing acceptance");
  });
  // Block fetch before importing the real orchestration module as well.
  vi.stubGlobal("fetch", fetch);
  return {
    fetch,
    select: vi.fn(),
    update: vi.fn(),
    insert: vi.fn(),
    create: vi.fn(),
    retrieve: vi.fn(),
    getOrder: vi.fn(),
    attach: vi.fn(),
    fulfill: vi.fn(),
    markFailed: vi.fn(),
    readActivation: vi.fn(),
  };
});

// Full boundary replacements: never import the real DB, SDK, or auth graph.
vi.mock("#/db", () => ({
  db: { select: mocks.select, update: mocks.update, insert: mocks.insert },
}));
vi.mock("stripe", () => {
  class StripeError extends Error {
    constructor(raw: { message: string }) {
      super(raw.message);
    }
    code = "card_declined";
    type = "StripeCardError";
    payment_intent = { status: "requires_payment_method" };
  }
  return {
    default: class Stripe {
      static errors = { StripeError };
      static createFetchHttpClient() {
        return { fetch: mocks.fetch };
      }
      paymentIntents = { create: mocks.create, retrieve: mocks.retrieve };
    },
  };
});
vi.mock("#/lib/payment-order.server", () => ({
  getOrCreateAutoTopUpOrder: mocks.getOrder,
  attachOrderPaymentIntent: mocks.attach,
  fulfillPaymentIntentOrder: mocks.fulfill,
  markPaymentOrderFailed: mocks.markFailed,
}));
vi.mock("./off-session-auto-top-up-config.server", async (original) => ({
  ...await original<typeof import("./off-session-auto-top-up-config.server")>(),
  readOffSessionAutoTopUpConfig: mocks.readActivation,
}));
vi.mock("#/lib/session.server", () => ({
  readCurrentSession: () => { throw new Error("Unexpected auth boundary"); },
}));
vi.mock("#/lib/openai-compatible", () => ({
  authenticateApiRequest: () => { throw new Error("Unexpected auth boundary"); },
  openAIError: () => { throw new Error("Unexpected API boundary"); },
}));

import Stripe from "stripe";
import { creditLedger, creditWallet } from "#/db/schema";
import { attemptAutoTopUpForUser } from "./billing.server";

const now = new Date("2026-09-25T00:00:00.000Z");
const rawError = "synthetic-private-error customer=private@example.invalid token=fixture-only";
const input = { userId: "user_offline", trigger: "offline_acceptance" };
const intent = {
  id: "pi_offline",
  status: "succeeded",
  livemode: false,
  amount: 2_500,
  currency: "usd",
  metadata: {
    billingEnvironment: "test",
    purpose: "auto_top_up",
    userId: input.userId,
    creditsMicroUsd: "25000000",
    wheelrouterOrderId: "order_offline",
  },
  latest_charge: {
    id: "ch_offline",
    receipt_url: "https://receipt.example.invalid/offline",
  },
};
const order = {
  id: "order_offline",
  amountMicroUsd: 25_000_000,
  chargeAmountCents: 2_500,
  stripePaymentIntentId: null,
  status: "pending_payment",
};
const pendingCredit = {
  amountMicroUsd: order.amountMicroUsd,
  orderId: order.id,
  paymentIntentId: intent.id,
  status: "pending_credit",
};
const setWallet = vi.fn();
const insertLedger = vi.fn();

function expectPrivate(result: unknown) {
  const exposed = JSON.stringify({
    result,
    ledger: insertLedger.mock.calls,
    failures: mocks.markFailed.mock.calls,
    logs: [console.log, console.info, console.warn, console.error].flatMap(
      (log) => vi.mocked(log).mock.calls,
    ),
  });
  for (const value of [rawError, "private@example.invalid", "token=fixture-only"]) {
    expect(exposed).not.toContain(value);
  }
}

describe("offline auto top-up orchestration (synthetic acceptance only)", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.useFakeTimers();
    vi.setSystemTime(now);
    vi.stubGlobal("fetch", mocks.fetch);
    vi.stubEnv("BILLING_ENVIRONMENT", "test");
    vi.stubEnv("BILLING_PURCHASES_ENABLED", "true");
    vi.stubEnv("STRIPE_SECRET_KEY", "sk_test_fixture_only_not_a_real_key");
    vi.stubEnv("SUB2API_MANAGED_ENABLED", "false");
    vi.stubEnv("MANAGED_NATIVE_CHECKOUT_ENABLED", "false");
    // Only the orchestration dependency is simulated; this is deliberately
    // not a valid runtime acceptance reference or a charging activation.
    mocks.readActivation.mockImplementation((environment: string) => {
      expect(environment).toBe("test");
      return {
        enabled: true,
        billingEnvironment: "test",
        acceptanceRef: "offline-orchestration-only",
        managedNativeCheckout: { enabled: false },
      };
    });
    for (const method of ["log", "info", "warn", "error"] as const) {
      vi.spyOn(console, method).mockImplementation(() => {});
    }

    const wallet = {
      autoTopUpEnabled: true,
      autoTopUpAmountMicroUsd: 25_000_000,
      lowBalanceAlertMicroUsd: 5_000_000,
      balanceMicroUsd: 100_000_000,
      testBalanceMicroUsd: 0,
      autoTopUpCooldownUntil: new Date(now.getTime() + 60_000),
      // An expired persisted test cooldown avoids unrelated legacy ledger scans.
      testAutoTopUpCooldownUntil: new Date(now.getTime() - 1),
      stripeCustomerId: "cus_offline",
      stripeDefaultPaymentMethodId: "pm_offline",
      stripeEnvironment: "test",
    };
    mocks.select.mockImplementation(() => ({
      from: (table: unknown) => {
        expect(table).toBe(creditWallet);
        return { leftJoin: () => ({ where: () => ({ limit: async () => [wallet] }) }) };
      },
    }));
    mocks.update.mockImplementation((table: unknown) => {
      expect(table).toBe(creditWallet);
      return { set: setWallet };
    });
    setWallet.mockImplementation((patch: Record<string, unknown>) => ({
      where: async () => { Object.assign(wallet, patch); },
    }));
    mocks.insert.mockImplementation((table: unknown) => {
      expect(table).toBe(creditLedger);
      return { values: insertLedger };
    });
    insertLedger.mockResolvedValue(undefined);
    mocks.getOrder.mockResolvedValue({ ...order });
    mocks.create.mockResolvedValue({ ...intent });
    mocks.retrieve.mockResolvedValue({ ...intent });
    mocks.attach.mockResolvedValue(undefined);
    mocks.fulfill.mockResolvedValue(true);
    mocks.markFailed.mockResolvedValue(undefined);
  });

  afterEach(() => {
    try {
      expect(globalThis.fetch).toBe(mocks.fetch);
      expect(mocks.fetch).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
      vi.unstubAllEnvs();
      vi.unstubAllGlobals();
      vi.restoreAllMocks();
    }
  });

  it("stops before any payment access when purchases are disabled", async () => {
    vi.stubEnv("BILLING_PURCHASES_ENABLED", "false");
    expect(await attemptAutoTopUpForUser(input)).toEqual({
      status: "skipped", reason: "billing_purchases_disabled",
    });
    expect(mocks.select).not.toHaveBeenCalled();
    expect(mocks.create).not.toHaveBeenCalled();
    expect(mocks.retrieve).not.toHaveBeenCalled();
  });

  it("creates, fulfills, and persists only the test cooldown, suppressing a repeat", async () => {
    const result = await attemptAutoTopUpForUser(input);
    expect(result).toEqual({
      amountMicroUsd: order.amountMicroUsd,
      paymentIntentId: intent.id,
      status: "succeeded",
    });
    expect(mocks.getOrder).toHaveBeenCalledExactlyOnceWith({
      amountMicroUsd: 25_000_000,
      chargeAmountCents: 2_500,
      environment: "test",
      sourceIdempotencyKey: `${input.userId}:${Math.floor(now.getTime() / 300_000)}`,
      stripeCustomerId: "cus_offline",
      userId: input.userId,
    });
    expect(mocks.create).toHaveBeenCalledExactlyOnceWith({
      amount: 2_500,
      confirm: true,
      currency: "usd",
      customer: "cus_offline",
      description: "WheelRouter auto top-up",
      expand: ["latest_charge"],
      metadata: { ...intent.metadata, trigger: input.trigger },
      off_session: true,
      payment_method: "pm_offline",
    }, { idempotencyKey: `wheelrouter-auto-top-up:${order.id}` });
    expect(mocks.retrieve).not.toHaveBeenCalled();
    expect(mocks.attach).toHaveBeenCalledExactlyOnceWith(order.id, intent.id);
    expect(mocks.fulfill).toHaveBeenCalledExactlyOnceWith(intent, {
      stripeChargeId: "ch_offline",
      stripeReceiptUrl: intent.latest_charge.receipt_url,
    });
    expect(mocks.attach.mock.invocationCallOrder[0]).toBeLessThan(mocks.fulfill.mock.invocationCallOrder[0]);
    expect(mocks.fulfill.mock.invocationCallOrder[0]).toBeLessThan(setWallet.mock.invocationCallOrder[0]);
    expect(setWallet).toHaveBeenCalledExactlyOnceWith({
      testAutoTopUpCooldownUntil: new Date(now.getTime() + 300_000),
    });
    expect(insertLedger).not.toHaveBeenCalled();
    await expect(attemptAutoTopUpForUser(input)).resolves.toEqual({
      status: "skipped", reason: "already_topped_up_recently",
    });
    expect(mocks.create).toHaveBeenCalledTimes(1);
    expect(mocks.getOrder).toHaveBeenCalledTimes(1);
    expect(mocks.fulfill).toHaveBeenCalledTimes(1);
  });

  it("stops before wallet or payment access when activation is disabled", async () => {
    mocks.readActivation.mockReturnValue({ enabled: false });
    await expect(attemptAutoTopUpForUser(input)).resolves.toEqual({
      status: "skipped", reason: "off_session_not_enabled",
    });
    expect(mocks.select).not.toHaveBeenCalled();
    expect(mocks.getOrder).not.toHaveBeenCalled();
    expect(mocks.create).not.toHaveBeenCalled();
  });

  it("retains real acceptance rejection before wallet or payment access", async () => {
    const { readOffSessionAutoTopUpConfig } = await vi.importActual<
      typeof import("./off-session-auto-top-up-config.server")
    >("./off-session-auto-top-up-config.server");
    mocks.readActivation.mockImplementation((environment: "test" | "live") =>
      readOffSessionAutoTopUpConfig(environment, {
        OFF_SESSION_AUTO_TOP_UP_ENABLED: "true",
        OFF_SESSION_AUTO_TOP_UP_ENVIRONMENT: "test",
        OFF_SESSION_AUTO_TOP_UP_ACCEPTANCE_REF:
          "test-suite/runtime-gate-contract-2026-09-26",
      }),
    );
    await expect(attemptAutoTopUpForUser(input)).rejects.toThrow(
      "completed acceptance evidence",
    );
    expect(mocks.select).not.toHaveBeenCalled();
    expect(mocks.getOrder).not.toHaveBeenCalled();
    expect(mocks.create).not.toHaveBeenCalled();
  });

  it("retrieves an existing PaymentIntent instead of creating another", async () => {
    mocks.getOrder.mockResolvedValue({ ...order, stripePaymentIntentId: intent.id });
    await expect(attemptAutoTopUpForUser(input)).resolves.toMatchObject({ status: "succeeded" });
    expect(mocks.retrieve).toHaveBeenCalledExactlyOnceWith(intent.id, { expand: ["latest_charge"] });
    expect(mocks.create).not.toHaveBeenCalled();
    expect(mocks.fulfill).toHaveBeenCalledTimes(1);
    expect(setWallet).toHaveBeenCalledTimes(1);
  });

  it("does not fulfill a failed intent or expose its raw error message", async () => {
    mocks.create.mockResolvedValue({ ...intent, status: "requires_payment_method",
      last_payment_error: { code: "card_declined", message: rawError } });
    const result = await attemptAutoTopUpForUser(input);
    expect(result).toEqual({ reason: "payment_failed", status: "skipped" });
    expect(mocks.markFailed).toHaveBeenCalledExactlyOnceWith(order.id, "card_declined");
    expect(mocks.fulfill).not.toHaveBeenCalled();
    expect(mocks.update).not.toHaveBeenCalled();
    expect(insertLedger).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
      amountMicroUsd: 0, billingEnvironment: "test", stripePaymentIntentId: intent.id,
    }));
    expectPrivate(result);
  });

  it("keeps a captured payment pending credit when fulfillment throws", async () => {
    mocks.fulfill.mockRejectedValue(new Error(rawError));
    const result = await attemptAutoTopUpForUser(input);
    expect(result).toEqual(pendingCredit);
    expect(mocks.create).toHaveBeenCalledTimes(1);
    expect(mocks.retrieve).not.toHaveBeenCalled();
    expect(mocks.fulfill).toHaveBeenCalledTimes(1);
    expect(mocks.markFailed).not.toHaveBeenCalled();
    expect(mocks.update).not.toHaveBeenCalled();
    expect(insertLedger).not.toHaveBeenCalled();
    expectPrivate(result);
  });

  it("rejects a succeeded intent from the wrong environment before attachment or fulfillment", async () => {
    mocks.create.mockResolvedValue({ ...intent, livemode: true });
    const result = await attemptAutoTopUpForUser(input);
    expect(result).toEqual({ reason: "payment_failed", status: "skipped" });
    expect(mocks.attach).not.toHaveBeenCalled();
    expect(mocks.fulfill).not.toHaveBeenCalled();
    expect(mocks.update).not.toHaveBeenCalled();
    expect(mocks.markFailed).not.toHaveBeenCalled();
    expectPrivate(result);
  });

  it("retains the existing order amount in recovery rather than using changed wallet preferences", async () => {
    mocks.getOrder.mockResolvedValue({ ...order, amountMicroUsd: 10_000_000,
      chargeAmountCents: 1_000, stripePaymentIntentId: intent.id });
    mocks.retrieve.mockResolvedValue({ ...intent, amount: 1_000,
      metadata: { ...intent.metadata, creditsMicroUsd: "10000000" } });
    mocks.attach.mockRejectedValue(new Error(rawError));
    const result = await attemptAutoTopUpForUser(input);
    expect(result).toEqual({ ...pendingCredit, amountMicroUsd: 10_000_000 });
    expect(mocks.create).not.toHaveBeenCalled();
    expect(mocks.retrieve).toHaveBeenCalledTimes(1);
    expect(mocks.fulfill).not.toHaveBeenCalled();
    expect(mocks.update).not.toHaveBeenCalled();
    expect(insertLedger).not.toHaveBeenCalled();
    expectPrivate(result);
  });

  it.each(["generic", "stripe"])("returns a fixed safe failure on %s creation errors", async (kind) => {
    const error = kind === "stripe"
      ? new Stripe.errors.StripeError({ message: rawError })
      : new Error(rawError);
    expect(error.message).toBe(rawError);
    mocks.create.mockRejectedValue(error);
    const result = await attemptAutoTopUpForUser(input);
    expect(result).toEqual({ reason: "payment_failed", status: "skipped" });
    expect(mocks.create).toHaveBeenCalledTimes(1);
    expect(mocks.retrieve).not.toHaveBeenCalled();
    expect(mocks.attach).not.toHaveBeenCalled();
    expect(mocks.fulfill).not.toHaveBeenCalled();
    expect(mocks.update).not.toHaveBeenCalled();
    expect(insertLedger).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
      amountMicroUsd: 0, billingEnvironment: "test", balanceAfterMicroUsd: 0,
    }));
    expectPrivate(result);
  });

  it.each(["create", "retrieve"])("keeps a succeeded %s pending credit when attachment fails", async (method) => {
    if (method === "retrieve") {
      mocks.getOrder.mockResolvedValue({ ...order, stripePaymentIntentId: intent.id });
    }
    mocks.attach.mockRejectedValue(new Error(rawError));
    const result = await attemptAutoTopUpForUser(input);
    expect(mocks.create).toHaveBeenCalledTimes(method === "create" ? 1 : 0);
    expect(mocks.retrieve).toHaveBeenCalledTimes(method === "retrieve" ? 1 : 0);
    expect(mocks.attach).toHaveBeenCalledExactlyOnceWith(order.id, intent.id);
    expect(mocks.fulfill).not.toHaveBeenCalled();
    expect(mocks.update).not.toHaveBeenCalled();
    expect(mocks.markFailed).not.toHaveBeenCalled();
    // Failure breadcrumbs may be zero-value adjustments, never a credit grant.
    for (const [entry] of insertLedger.mock.calls) expect(entry.amountMicroUsd).toBe(0);
    expectPrivate(result);
    expect(result).toEqual(pendingCredit);
  });

  it("keeps an unhandled fulfillment pending credit without a cooldown", async () => {
    // The real fulfillment boundary returns false for missing order metadata.
    mocks.create.mockResolvedValue({ ...intent, metadata: {} });
    mocks.fulfill.mockResolvedValue(false);
    const result = await attemptAutoTopUpForUser(input);
    expect(mocks.create).toHaveBeenCalledTimes(1);
    expect(mocks.retrieve).not.toHaveBeenCalled();
    expect(mocks.fulfill).toHaveBeenCalledTimes(1);
    expect(mocks.markFailed).not.toHaveBeenCalled();
    expect(insertLedger).not.toHaveBeenCalled();
    expectPrivate(result);
    expect.soft(mocks.update).not.toHaveBeenCalled();
    expect(result).toEqual(pendingCredit);
  });
});
