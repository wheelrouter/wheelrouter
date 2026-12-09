import http from "node:http";
import https from "node:https";
import net from "node:net";
import tls from "node:tls";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => {
  const blocked = (boundary: string) => vi.fn(() => {
    throw new Error(`${boundary} must not be reached before release gating`);
  });
  return {
    select: blocked("database select"),
    database: blocked("database access"),
    paymentIntent: blocked("Stripe PaymentIntent"),
    stripeOperation: blocked("Stripe operation"),
    paymentOrder: blocked("payment order"),
    network: blocked("network"),
    auth: blocked("authentication"),
    stripeConstructor: vi.fn(),
    stripeHttpClient: vi.fn(() => ({})),
  };
});

// Never import the real DB module: even import-time pool setup is out of scope.
vi.mock("#/db", () => ({
  db: new Proxy({ select: mocks.select }, {
    get(target, property) {
      if (property === "select") return target.select;
      return mocks.database();
    },
  }),
}));

vi.mock("stripe", () => ({
  default: class OfflineStripe {
    static createFetchHttpClient = mocks.stripeHttpClient;
    constructor(...args: unknown[]) {
      mocks.stripeConstructor(...args);
    }
    paymentIntents = new Proxy({}, { get: () => mocks.paymentIntent });
    customers = new Proxy({}, { get: () => mocks.stripeOperation });
    checkout = { sessions: new Proxy({}, { get: () => mocks.stripeOperation }) };
  },
}));

vi.mock("#/lib/payment-order.server", () => ({
  createCreditOrder: mocks.paymentOrder,
  getOrCreateAutoTopUpOrder: mocks.paymentOrder,
  attachOrderCheckout: mocks.paymentOrder,
  attachOrderPaymentIntent: mocks.paymentOrder,
  markPaymentOrderFailed: mocks.paymentOrder,
  fulfillCheckoutOrder: mocks.paymentOrder,
  fulfillPaymentIntentOrder: mocks.paymentOrder,
  retryPendingNativeCreditOrders: mocks.paymentOrder,
  listCurrentUserCreditOrders: mocks.paymentOrder,
}));
vi.mock("#/lib/openai-compatible", () => ({
  authenticateApiRequest: mocks.auth,
  openAIError: mocks.auth,
}));
vi.mock("#/lib/session.server", () => ({ readCurrentSession: mocks.auth }));

const isolatedEnvironmentKeys = [
  "BILLING_ENVIRONMENT",
  "STRIPE_SECRET_KEY",
  "STRIPE_PUBLISHABLE_KEY",
  "STRIPE_WEBHOOK_SECRET",
  "OFF_SESSION_AUTO_TOP_UP_ENABLED",
  "OFF_SESSION_AUTO_TOP_UP_ENVIRONMENT",
  "OFF_SESSION_AUTO_TOP_UP_LIVE_ENABLED",
  "OFF_SESSION_AUTO_TOP_UP_ACCEPTANCE_REF",
  "MANAGED_NATIVE_CHECKOUT_ENABLED",
  "MANAGED_NATIVE_CHECKOUT_ACCEPTANCE_REF",
  "MANAGED_SAVED_CARD_ACCEPTANCE_REF",
  "SUB2API_MANAGED_ENABLED",
  "SUB2API_MANAGED_ENVIRONMENT",
  "SUB2API_MANAGED_INSTANCE_ID",
  "SUB2API_MANAGED_ADMIN_KEY",
  "SUB2API_MANAGED_SECRET",
  "SUB2API_MANAGED_GROUP_ID",
  "SUB2API_MANAGED_MAX_REQUEST_COST_MICRO_USD",
  "SUB2API_MANAGED_API_BASE_URL",
  "SUB2API_MANAGED_SANDBOX",
];

function setEnvironment(values: Record<string, string | undefined>) {
  for (const [key, value] of Object.entries(values)) vi.stubEnv(key, value);
}

// Syntactically valid evidence identifiers and keys are synthetic fixtures only.
function configureActivation(environment: "test" | "live" = "test") {
  setEnvironment({
    BILLING_ENVIRONMENT: environment,
    STRIPE_SECRET_KEY: `sk_${environment}_fixture_only_not_a_real_key`,
    OFF_SESSION_AUTO_TOP_UP_ENABLED: "true",
    OFF_SESSION_AUTO_TOP_UP_ENVIRONMENT: environment,
    OFF_SESSION_AUTO_TOP_UP_ACCEPTANCE_REF:
      `stripe:acceptance:${environment}:saved-card-off-session:v1:abcdefghijklmnopqrstuvwxyz`,
  });
}

function configureManagedCheckout() {
  setEnvironment({
    MANAGED_NATIVE_CHECKOUT_ENABLED: "true",
    MANAGED_NATIVE_CHECKOUT_ACCEPTANCE_REF:
      "stripe:acceptance:test:native-checkout:v1:bcdefghijklmnopqrstuvwxyza",
    MANAGED_SAVED_CARD_ACCEPTANCE_REF:
      "stripe:acceptance:test:saved-card-off-session:v1:abcdefghijklmnopqrstuvwxyz",
    SUB2API_MANAGED_ENABLED: "true",
    SUB2API_MANAGED_ENVIRONMENT: "test",
    SUB2API_MANAGED_INSTANCE_ID: "sandbox-offline-gate",
    SUB2API_MANAGED_ADMIN_KEY: "fixture-admin-only",
    SUB2API_MANAGED_SECRET: "fixture-encryption-secret-at-least-32-characters",
    SUB2API_MANAGED_GROUP_ID: "2",
    SUB2API_MANAGED_MAX_REQUEST_COST_MICRO_USD: "1000000",
    SUB2API_MANAGED_API_BASE_URL: "http://127.0.0.1:8091/api/v1",
    SUB2API_MANAGED_SANDBOX: "isolated",
  });
}

let attemptAutoTopUpForUser: typeof import("./billing.server").attemptAutoTopUpForUser;

describe("off-session auto top-up dispatch gate", () => {
  beforeEach(async () => {
    // Clear known keys even when absent, plus inherited keys in these namespaces.
    const inheritedKeys = Object.keys(process.env).filter(key =>
      /^(BILLING_|STRIPE_|OFF_SESSION_AUTO_TOP_UP_|MANAGED_NATIVE_CHECKOUT_|MANAGED_SAVED_CARD_|SUB2API_MANAGED_)/.test(key),
    );
    for (const key of new Set([...isolatedEnvironmentKeys, ...inheritedKeys])) {
      vi.stubEnv(key, undefined);
    }
    vi.stubGlobal("fetch", mocks.network);
    vi.spyOn(http, "request").mockImplementation(mocks.network);
    vi.spyOn(http, "get").mockImplementation(mocks.network);
    vi.spyOn(https, "request").mockImplementation(mocks.network);
    vi.spyOn(https, "get").mockImplementation(mocks.network);
    vi.spyOn(net, "connect").mockImplementation(mocks.network);
    vi.spyOn(net, "createConnection").mockImplementation(mocks.network);
    vi.spyOn(net.Socket.prototype, "connect").mockImplementation(mocks.network);
    vi.spyOn(tls, "connect").mockImplementation(mocks.network);
    ({ attemptAutoTopUpForUser } = await import("./billing.server"));
  });

  afterEach(() => {
    try {
      for (const boundary of [mocks.select, mocks.database, mocks.paymentIntent,
        mocks.stripeOperation, mocks.paymentOrder, mocks.network, mocks.auth]) {
        expect(boundary).not.toHaveBeenCalled();
      }
    } finally {
      vi.unstubAllEnvs();
      vi.unstubAllGlobals();
      vi.restoreAllMocks();
      vi.clearAllMocks();
    }
  });

  it("stops before database, order, and PaymentIntent work when disabled", async () => {
    vi.stubEnv("BILLING_ENVIRONMENT", "test");
    vi.stubEnv("STRIPE_SECRET_KEY", "sk_test_fixture_only_not_a_real_key");
    vi.stubEnv("OFF_SESSION_AUTO_TOP_UP_ENABLED", "false");

    await expect(
      attemptAutoTopUpForUser({ userId: "user-fixture" }),
    ).resolves.toEqual({
      reason: "off_session_not_enabled",
      status: "skipped",
    });
    expect(mocks.select).not.toHaveBeenCalled();
  });

  it("fails closed before database work when enabled without acceptance", async () => {
    vi.stubEnv("BILLING_ENVIRONMENT", "test");
    vi.stubEnv("STRIPE_SECRET_KEY", "sk_test_fixture_only_not_a_real_key");
    vi.stubEnv("OFF_SESSION_AUTO_TOP_UP_ENABLED", "true");
    vi.stubEnv("OFF_SESSION_AUTO_TOP_UP_ENVIRONMENT", "test");

    await expect(
      attemptAutoTopUpForUser({ userId: "user-fixture" }),
    ).rejects.toThrow("OFF_SESSION_AUTO_TOP_UP_ACCEPTANCE_REF");
    expect(mocks.select).not.toHaveBeenCalled();
  });

  it("skips when Stripe is absent before evaluating malformed activation", async () => {
    vi.stubEnv("OFF_SESSION_AUTO_TOP_UP_ENABLED", "invalid");
    await expect(attemptAutoTopUpForUser({ userId: "user-fixture" })).resolves.toEqual({
      reason: "stripe_not_configured", status: "skipped",
    });
    expect(mocks.stripeConstructor).not.toHaveBeenCalled();
    expect(mocks.stripeHttpClient).not.toHaveBeenCalled();
  });

  it.each(["BILLING_ENVIRONMENT", "STRIPE_SECRET_KEY"])(
    "rejects partial Stripe configuration missing %s before SDK construction",
    async key => {
      configureActivation();
      vi.stubEnv(key, undefined);
      await expect(attemptAutoTopUpForUser({ userId: "user-fixture" })).rejects.toThrow(
        "BILLING_ENVIRONMENT and STRIPE_SECRET_KEY must be configured together",
      );
      expect(mocks.stripeConstructor).not.toHaveBeenCalled();
    },
  );

  it.each([undefined, "", "  "])("defaults to disabled for activation %j", async flag => {
    configureActivation();
    vi.stubEnv("OFF_SESSION_AUTO_TOP_UP_ENABLED", flag);
    await expect(attemptAutoTopUpForUser({ userId: "user-fixture" })).resolves.toEqual({
      reason: "off_session_not_enabled", status: "skipped",
    });
    expect(mocks.stripeConstructor).toHaveBeenCalledTimes(1);
  });

  it.each(["1", "0", "yes", "enabled", "tru"])(
    "rejects malformed activation flag %j", async flag => {
      configureActivation();
      vi.stubEnv("OFF_SESSION_AUTO_TOP_UP_ENABLED", flag);
      await expect(attemptAutoTopUpForUser({ userId: "user-fixture" })).rejects.toThrow(
        "OFF_SESSION_AUTO_TOP_UP_ENABLED must be true or false",
      );
    },
  );

  it.each([undefined, "", "preview", "TEST"])(
    "rejects missing or malformed activation environment %j", async environment => {
      configureActivation();
      vi.stubEnv("OFF_SESSION_AUTO_TOP_UP_ENVIRONMENT", environment);
      await expect(attemptAutoTopUpForUser({ userId: "user-fixture" })).rejects.toThrow(
        "OFF_SESSION_AUTO_TOP_UP_ENVIRONMENT must be test or live",
      );
    },
  );

  it.each(["test", "live"] as const)(
    "rejects activation environment mismatch against Stripe %s", async environment => {
      configureActivation(environment);
      vi.stubEnv("OFF_SESSION_AUTO_TOP_UP_ENVIRONMENT", environment === "test" ? "live" : "test");
      await expect(attemptAutoTopUpForUser({ userId: "user-fixture" })).rejects.toThrow(
        "off-session auto top-up and Stripe billing environments must match",
      );
    },
  );

  it.each(["test", "live"] as const)(
    "rejects Stripe key mode mismatch for billing %s before SDK construction", async environment => {
      configureActivation(environment);
      vi.stubEnv("STRIPE_SECRET_KEY", `sk_${environment === "test" ? "live" : "test"}_fixture_only_not_a_real_key`);
      await expect(attemptAutoTopUpForUser({ userId: "user-fixture" })).rejects.toThrow(
        "does not match the Stripe",
      );
      expect(mocks.stripeConstructor).not.toHaveBeenCalled();
    },
  );

  it.each([undefined, "", "  ", "pending", "acceptance/placeholder", "acceptance/replace-with-evidence",
    "acceptance/example", "acceptance/TODO", "short", "acceptance/bad ref", "acceptance/line\nbreak"])(
    "rejects missing, placeholder, or malformed evidence %j", async reference => {
      configureActivation();
      vi.stubEnv("OFF_SESSION_AUTO_TOP_UP_ACCEPTANCE_REF", reference);
      await expect(attemptAutoTopUpForUser({ userId: "user-fixture" })).rejects.toThrow(
        "OFF_SESSION_AUTO_TOP_UP_ACCEPTANCE_REF must identify completed acceptance evidence",
      );
    },
  );

  it.each([undefined, "", "  ", "false"])(
    "rejects live activation without explicit second flag %j", async flag => {
      configureActivation("live");
      vi.stubEnv("OFF_SESSION_AUTO_TOP_UP_LIVE_ENABLED", flag);
      await expect(attemptAutoTopUpForUser({ userId: "user-fixture" })).rejects.toThrow(
        "live off-session auto top-up requires OFF_SESSION_AUTO_TOP_UP_LIVE_ENABLED=true",
      );
    },
  );

  it.each(["1", "yes", "enabled"])("rejects malformed live flag %j", async flag => {
    configureActivation("live");
    vi.stubEnv("OFF_SESSION_AUTO_TOP_UP_LIVE_ENABLED", flag);
    await expect(attemptAutoTopUpForUser({ userId: "user-fixture" })).rejects.toThrow(
      "OFF_SESSION_AUTO_TOP_UP_LIVE_ENABLED must be true or false",
    );
  });

  it("still requires acceptance after explicit live activation", async () => {
    configureActivation("live");
    vi.stubEnv("OFF_SESSION_AUTO_TOP_UP_LIVE_ENABLED", "true");
    vi.stubEnv("OFF_SESSION_AUTO_TOP_UP_ACCEPTANCE_REF", undefined);
    await expect(attemptAutoTopUpForUser({ userId: "user-fixture" })).rejects.toThrow(
      "OFF_SESSION_AUTO_TOP_UP_ACCEPTANCE_REF must identify completed acceptance evidence",
    );
  });

  it("rejects managed saved-card evidence that differs from off-session evidence", async () => {
    configureActivation();
    configureManagedCheckout();
    vi.stubEnv(
      "MANAGED_SAVED_CARD_ACCEPTANCE_REF",
      "stripe:acceptance:test:saved-card-off-session:v1:cdefghijklmnopqrstuvwxyzab",
    );
    await expect(attemptAutoTopUpForUser({ userId: "user-fixture" })).rejects.toThrow(
      "managed native Checkout and off-session auto top-up must reference the same saved-card acceptance",
    );
  });

  it.each(["MANAGED_NATIVE_CHECKOUT_ACCEPTANCE_REF", "MANAGED_SAVED_CARD_ACCEPTANCE_REF"])(
    "rejects missing managed evidence %s", async key => {
      configureActivation();
      configureManagedCheckout();
      vi.stubEnv(key, undefined);
      await expect(attemptAutoTopUpForUser({ userId: "user-fixture" })).rejects.toThrow(
        `${key} must identify completed acceptance evidence`,
      );
    },
  );

  it("rejects managed core environment mismatch before storage or dispatch", async () => {
    configureActivation("live");
    vi.stubEnv("OFF_SESSION_AUTO_TOP_UP_LIVE_ENABLED", "true");
    configureManagedCheckout();
    await expect(attemptAutoTopUpForUser({ userId: "user-fixture" })).rejects.toThrow(
      "managed native Checkout billing and core environments must match",
    );
  });

});
