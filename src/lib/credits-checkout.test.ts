import { describe, expect, it } from "vitest";
import {
  buildCreditsCheckoutParams,
  buildHostedPaymentMethodSetupParams,
} from "./credits-checkout";
const base = {
  amountUsd: 25,
  crypto: false,
  customerId: "cus_test",
  userId: "user-a",
  environment: "test" as const,
  appUrl: "http://127.0.0.1:3000",
};
describe("embedded credits checkout", () => {
  it("includes the currency required by Stripe hosted setup sessions", () => {
    expect(
      buildHostedPaymentMethodSetupParams({
        customerId: base.customerId,
        cancelUrl: `${base.appUrl}/billing?payment_method=cancelled`,
        environment: base.environment,
        purpose: "auto_top_up_payment_method",
        successUrl: `${base.appUrl}/billing?payment_method=success`,
        userId: base.userId,
      }),
    ).toMatchObject({
      cancel_url: `${base.appUrl}/billing?payment_method=cancelled`,
      currency: "usd",
      mode: "setup",
      success_url: `${base.appUrl}/billing?payment_method=success`,
    });
  });

  it("saves a payment method with setup mode, no charge and existing webhook metadata", () => {
    const p = buildCreditsCheckoutParams({ ...base, mode: "setup" });
    expect(p.mode).toBe("setup");
    expect(p.line_items).toBeUndefined();
    expect(p.metadata).toEqual({
      billingEnvironment: "test",
      userId: "user-a",
      purpose: "auto_top_up_payment_method",
    });
    expect(p.payment_method_types).toEqual(["card", "link"]);
    expect(p.success_url).toBeUndefined();
    expect(p.return_url).toContain("#credits");
  });
  it("keeps dollars, Stripe cents and ledger micro-dollars consistent", () => {
    const p = buildCreditsCheckoutParams({ ...base, mode: "payment" });
    expect(p.line_items?.[0].price_data?.unit_amount).toBe(2500);
    expect(p.line_items?.[0].price_data?.product_data?.name).toBe("$25 WheelRouter credits");
    expect(p.metadata?.creditsMicroUsd).toBe("25000000");
    expect(p.payment_intent_data?.metadata?.userId).toBe("user-a");
    expect(p.ui_mode).toBe("elements");
  });
  it("offers hosted HTTPS checkout without mixing embedded return parameters", () => {
    const p = buildCreditsCheckoutParams({
      ...base,
      mode: "setup",
      hosted: true,
    });
    expect(p.ui_mode).toBe("hosted_page");
    expect(p.success_url).toBe(
      `${base.appUrl}/dashboard?payment=setup#credits`,
    );
    expect(p.cancel_url).toBe(`${base.appUrl}/dashboard#credits`);
    expect(p.return_url).toBeUndefined();
    expect(p.redirect_on_completion).toBeUndefined();
    expect(p.line_items).toBeUndefined();
  });
  it("uses crypto only for a one-time purchase", () => {
    expect(
      buildCreditsCheckoutParams({ ...base, mode: "payment", crypto: true })
        .payment_method_types,
    ).toEqual(["crypto"]);
    expect(() =>
      buildCreditsCheckoutParams({ ...base, mode: "setup", crypto: true }),
    ).toThrow();
  });
  it.each([0, 4, 5.5, 10001, NaN, Infinity])(
    "rejects invalid amount %s before contacting Stripe",
    (amountUsd) => {
      expect(() =>
        buildCreditsCheckoutParams({ ...base, mode: "payment", amountUsd }),
      ).toThrow();
    },
  );
});
