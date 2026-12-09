import { describe, expect, it, vi } from "vitest";
import {
  fulfillPaidOrder,
  fulfillPaidPaymentIntent,
  verifyPaidOrder,
  verifyPaidPaymentIntent,
  type PaidCheckout,
  type PaidPaymentIntent,
  type PaymentIntentOrderDependencies,
  type PaymentOrder,
  type PaymentOrderDependencies,
} from "./payment-order";

const order: PaymentOrder = {
  id: "order_1",
  userId: "alice",
  environment: "test",
  authority: "wheelrouter",
  amountMicroUsd: 5_000_000,
  chargeAmountCents: 500,
  stripeCustomerId: "cus_alice",
  stripeCheckoutSessionId: "cs_one",
  coreUserId: null,
  coreInstanceId: null,
  coreRedemptionCode: null,
  status: "pending_payment",
};
const checkout: PaidCheckout = {
  id: "cs_one",
  mode: "payment",
  payment_status: "paid",
  livemode: false,
  currency: "usd",
  amount_total: 500,
  customer: "cus_alice",
  metadata: {
    wheelrouterOrderId: "order_1",
    userId: "alice",
    billingEnvironment: "test",
    creditsMicroUsd: "5000000",
  },
};
const dependencies = () => ({
  acceptPayment: vi.fn(async () => {}),
  grant: vi.fn<PaymentOrderDependencies["grant"]>(async () => {}),
  markCredited: vi.fn(async () => {}),
  markPending: vi.fn(async () => {}),
});
const paymentIntent: PaidPaymentIntent = {
  id: "pi_one",
  status: "succeeded",
  livemode: false,
  currency: "usd",
  amount: 500,
  customer: "cus_alice",
  metadata: { ...checkout.metadata!, purpose: "auto_top_up" },
};
const paymentIntentDependencies = () => ({
  acceptPayment: vi.fn(async () => {}),
  grant: vi.fn<PaymentIntentOrderDependencies["grant"]>(async () => {}),
  markCredited: vi.fn(async () => {}),
  markPending: vi.fn(async () => {}),
});

describe("payment confirmation and credit fulfillment", () => {
  it("records paid before grant; marks credited only after grant", async () => {
    const deps = dependencies();
    await fulfillPaidOrder(order, checkout, deps);
    expect(deps.acceptPayment.mock.invocationCallOrder[0]).toBeLessThan(
      deps.grant.mock.invocationCallOrder[0],
    );
    expect(deps.grant.mock.invocationCallOrder[0]).toBeLessThan(
      deps.markCredited.mock.invocationCallOrder[0],
    );
    expect(deps.markPending).not.toHaveBeenCalled();
  });
  it.each([
    { mode: "setup" },
    { payment_status: "unpaid" },
    { livemode: true },
    { currency: "eur" },
    { amount_total: 499 },
    { amount_total: null },
    { customer: "cus_bob" },
    { customer: null },
    { id: "cs_other" },
    { metadata: { ...checkout.metadata!, userId: "bob" } },
    { metadata: { ...checkout.metadata!, wheelrouterOrderId: "other" } },
    { metadata: { ...checkout.metadata!, billingEnvironment: "live" } },
    { metadata: { ...checkout.metadata!, creditsMicroUsd: "5000001" } },
    { metadata: null },
  ])("rejects mismatched payment before any write: %j", async (patch) => {
    const deps = dependencies();
    await expect(
      fulfillPaidOrder(order, { ...checkout, ...patch }, deps),
    ).rejects.toThrow("payment_order_mismatch");
    expect(deps.acceptPayment).not.toHaveBeenCalled();
    expect(deps.grant).not.toHaveBeenCalled();
  });
  it("accepts expanded customer and a webhook racing the Checkout association write", () => {
    expect(() =>
      verifyPaidOrder(
        { ...order, stripeCheckoutSessionId: null },
        { ...checkout, customer: { id: "cus_alice" } },
      ),
    ).not.toThrow();
  });
  it("does not replay a completed grant", async () => {
    const deps = dependencies();
    await fulfillPaidOrder({ ...order, status: "credited" }, checkout, deps);
    expect(deps.grant).not.toHaveBeenCalled();
  });
  it("retains paid/pending when delivery fails, and retries the identical target", async () => {
    const deps = dependencies();
    deps.grant.mockRejectedValueOnce(
      new Error("upstream credential must not leak"),
    );
    await expect(fulfillPaidOrder(order, checkout, deps)).rejects.toThrow(
      "payment_credit_pending",
    );
    expect(deps.markCredited).not.toHaveBeenCalled();
    expect(deps.markPending).toHaveBeenCalledWith(order.id);
    await fulfillPaidOrder(
      { ...order, status: "pending_credit" },
      checkout,
      deps,
    );
    expect(deps.grant.mock.calls.map((call) => call[0].id)).toEqual([
      order.id,
      order.id,
    ]);
    expect(deps.markCredited).toHaveBeenCalledOnce();
  });
  it("recovers a crash after delivery using the same financial idempotency identity", async () => {
    const credited = new Set<string>();
    let grants = 0;
    const deps = {
      ...dependencies(),
      grant: async (target: PaymentOrder) => {
        if (!credited.has(target.id)) {
          credited.add(target.id);
          grants++;
        }
      },
    };
    deps.markCredited.mockRejectedValueOnce(new Error("database unavailable"));
    await expect(fulfillPaidOrder(order, checkout, deps)).rejects.toThrow(
      "payment_credit_pending",
    );
    await fulfillPaidOrder(
      { ...order, status: "pending_credit" },
      checkout,
      deps,
    );
    expect(grants).toBe(1);
  });
  it("binds a successful off-session PaymentIntent to its auto-top-up order", () => {
    expect(() =>
      verifyPaidPaymentIntent(
        { ...order, source: "auto_top_up", stripePaymentIntentId: "pi_one" },
        paymentIntent,
      ),
    ).not.toThrow();
  });
  it("records a successful off-session payment before delivering its credit", async () => {
    const deps = paymentIntentDependencies();
    await fulfillPaidPaymentIntent(
      { ...order, source: "auto_top_up", stripePaymentIntentId: "pi_one" },
      paymentIntent,
      deps,
    );
    expect(deps.acceptPayment.mock.invocationCallOrder[0]).toBeLessThan(
      deps.grant.mock.invocationCallOrder[0],
    );
    expect(deps.grant.mock.invocationCallOrder[0]).toBeLessThan(
      deps.markCredited.mock.invocationCallOrder[0],
    );
    expect(deps.markPending).not.toHaveBeenCalled();
  });
  it("keeps a captured off-session payment pending when credit delivery fails", async () => {
    const deps = paymentIntentDependencies();
    deps.grant.mockRejectedValueOnce(new Error("native delivery unavailable"));
    await expect(
      fulfillPaidPaymentIntent(
        { ...order, source: "auto_top_up", stripePaymentIntentId: "pi_one" },
        paymentIntent,
        deps,
      ),
    ).rejects.toThrow("payment_credit_pending");
    expect(deps.markPending).toHaveBeenCalledWith(order.id);
    expect(deps.markCredited).not.toHaveBeenCalled();
  });
  it.each([
    { status: "requires_action" },
    { livemode: true },
    { currency: "eur" },
    { amount: 499 },
    { customer: "cus_bob" },
    { id: "pi_other" },
    { metadata: { ...checkout.metadata!, purpose: "checkout" } },
  ])("rejects a mismatched off-session PaymentIntent: %j", (patch) => {
    expect(() =>
      verifyPaidPaymentIntent(
        { ...order, source: "auto_top_up", stripePaymentIntentId: "pi_one" },
        {
          id: "pi_one",
          status: "succeeded",
          livemode: false,
          currency: "usd",
          amount: 500,
          customer: "cus_alice",
          metadata: { ...checkout.metadata!, purpose: "auto_top_up" },
          ...patch,
        },
      ),
    ).toThrow("payment_order_mismatch");
  });
});
