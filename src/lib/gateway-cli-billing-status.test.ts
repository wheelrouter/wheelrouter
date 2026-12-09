import { describe, expect, it } from "vitest";

import {
  buildGatewayCliBillingStatusPath,
  parseGatewayCliBillingStatusResponse,
} from "./gateway-cli-billing-status";

function response(overrides: Record<string, unknown> = {}) {
  return {
    accountUserId: "user_private",
    actorApiKeyId: "key_private",
    authType: "management_key",
    billingEnvironment: "test",
    configured: true,
    links: { self: "/api/billing/status", secret: "private" },
    paymentMethodConfigured: true,
    paymentMethodConfiguredAt: "2026-09-25T01:00:00.000Z",
    readiness: {
      actionHref: "/api/billing/checkout",
      blockers: [],
      code: "ready_for_paid_usage",
      tone: "ready",
    },
    status: "active",
    stripeCheckoutConfigured: true,
    stripeCustomerConfigured: true,
    stripeSubscriptionConfigured: true,
    ...overrides,
  };
}

describe("gateway CLI billing status", () => {
  it("targets the root billing status endpoint", () => {
    expect(buildGatewayCliBillingStatusPath()).toBe("/api/billing/status");
  });

  it("projects and freezes only bounded operational readiness fields", () => {
    const result = parseGatewayCliBillingStatusResponse(
      response({
        rawError: "stripe request failed with secret",
        secret: "sk_private",
        unknown: { customerId: "cus_private" },
      }),
    );

    expect(result).toEqual({
      billingEnvironment: "test",
      configured: true,
      paymentMethodConfigured: true,
      paymentMethodConfiguredAt: "2026-09-25T01:00:00.000Z",
      readiness: {
        actionHref: "/api/billing/checkout",
        blockers: [],
        code: "ready_for_paid_usage",
        tone: "ready",
      },
      status: "active",
      stripeCheckoutConfigured: true,
      stripeCustomerConfigured: true,
      stripeSubscriptionConfigured: true,
    });
    expect(Object.isFrozen(result)).toBe(true);
    expect(Object.isFrozen(result.readiness)).toBe(true);
    expect(Object.isFrozen(result.readiness.blockers)).toBe(true);
    expect(JSON.stringify(result)).not.toMatch(
      /accountUserId|actorApiKeyId|authType|customerId|links|rawError|secret/i,
    );
  });

  it("accepts the unconfigured readiness boundary", () => {
    expect(
      parseGatewayCliBillingStatusResponse(
        response({
          billingEnvironment: null,
          configured: false,
          paymentMethodConfigured: false,
          paymentMethodConfiguredAt: null,
          readiness: {
            actionHref: "/api/billing/status",
            blockers: ["stripe_checkout_missing"],
            code: "checkout_not_configured",
            tone: "warning",
          },
          status: "inactive",
          stripeCheckoutConfigured: false,
          stripeCustomerConfigured: false,
          stripeSubscriptionConfigured: false,
        }),
      ),
    ).toMatchObject({
      billingEnvironment: null,
      configured: false,
      readiness: { code: "checkout_not_configured" },
      status: "inactive",
    });
  });

  it.each([
    null,
    [],
    {},
    response({ billingEnvironment: "legacy_unknown" }),
    response({ configured: 1 }),
    response({ status: "unknown" }),
    response({ status: "x".repeat(1_000_000) }),
    response({ paymentMethodConfiguredAt: "2026-02-30T01:00:00.000Z" }),
    response({ paymentMethodConfiguredAt: "x".repeat(65) }),
    response({ readiness: null }),
    response({ readiness: { blockers: [], code: "ready_for_paid_usage" } }),
    response({
      readiness: {
        actionHref: "/private",
        blockers: [],
        code: "ready_for_paid_usage",
        tone: "ready",
      },
    }),
    response({
      readiness: {
        actionHref: "/api/billing/checkout",
        blockers: ["stripe_customer_missing"],
        code: "ready_for_paid_usage",
        tone: "ready",
      },
    }),
    response({ stripeCheckoutConfigured: false }),
    response({ stripeCustomerConfigured: false }),
  ])("rejects malformed, oversized, or inconsistent responses", (input) => {
    expect(() => parseGatewayCliBillingStatusResponse(input)).toThrow(
      "Invalid billing status response",
    );
  });

  it("rejects accessors without executing them", () => {
    let getterCalls = 0;
    const hostile = response();
    Object.defineProperty(hostile, "rawError", {
      enumerable: true,
      get() {
        getterCalls += 1;
        return "private error";
      },
    });

    expect(() => parseGatewayCliBillingStatusResponse(hostile)).toThrow(
      "Invalid billing status response",
    );
    expect(getterCalls).toBe(0);
  });

  it("rejects nested accessors without executing them", () => {
    let getterCalls = 0;
    const readiness = {
      actionHref: "/api/billing/checkout",
      blockers: [],
      code: "ready_for_paid_usage",
      tone: "ready",
    };
    Object.defineProperty(readiness, "rawError", {
      enumerable: true,
      get() {
        getterCalls += 1;
        return "private error";
      },
    });

    expect(() =>
      parseGatewayCliBillingStatusResponse(response({ readiness })),
    ).toThrow("Invalid billing status response");
    expect(getterCalls).toBe(0);
  });

  it("rejects proxies without invoking their traps", () => {
    let trapCalls = 0;
    const target = response();
    const hostile = new Proxy(target, {
      ownKeys() {
        trapCalls += 1;
        return Reflect.ownKeys(target);
      },
    });

    expect(() => parseGatewayCliBillingStatusResponse(hostile)).toThrow(
      "Invalid billing status response",
    );
    expect(trapCalls).toBe(0);
  });

  it("rejects proxied blocker arrays without invoking their traps", () => {
    let trapCalls = 0;
    const blockers: string[] = [];
    const hostile = new Proxy(blockers, {
      ownKeys() {
        trapCalls += 1;
        return Reflect.ownKeys(blockers);
      },
    });

    expect(() =>
      parseGatewayCliBillingStatusResponse(
        response({
          readiness: {
            actionHref: "/api/billing/checkout",
            blockers: hostile,
            code: "ready_for_paid_usage",
            tone: "ready",
          },
        }),
      ),
    ).toThrow("Invalid billing status response");
    expect(trapCalls).toBe(0);
  });

  it("uses a fixed error that cannot reflect hostile values", () => {
    expect(() =>
      parseGatewayCliBillingStatusResponse(
        response({ status: "customer-secret-value" }),
      ),
    ).toThrowError(new TypeError("Invalid billing status response"));
  });
});
