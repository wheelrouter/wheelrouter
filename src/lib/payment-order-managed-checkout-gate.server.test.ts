import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  values: vi.fn(),
  ensureManagedCoreAccount: vi.fn(),
}));

vi.mock("#/db", () => ({
  db: {
    insert: vi.fn(() => ({
      values: mocks.values,
    })),
  },
}));

vi.mock("./sub2api-managed-account.server", () => ({
  ensureManagedCoreAccount: mocks.ensureManagedCoreAccount,
}));

vi.mock("./session.server", () => ({ readCurrentSession: vi.fn() }));

import { createCreditOrder } from "./payment-order.server";

const managed = {
  SUB2API_MANAGED_ENABLED: "true",
  SUB2API_MANAGED_ENVIRONMENT: "test",
  SUB2API_MANAGED_INSTANCE_ID: "sandbox-checkout",
  SUB2API_MANAGED_API_BASE_URL: "http://127.0.0.1:8091/api/v1",
  SUB2API_MANAGED_ADMIN_KEY: "fixture-admin",
  SUB2API_MANAGED_SECRET: "fixture-encryption-secret-at-least-32-characters",
  SUB2API_MANAGED_GROUP_ID: "2",
  SUB2API_MANAGED_MAX_REQUEST_COST_MICRO_USD: "1000000",
  SUB2API_MANAGED_SANDBOX: "isolated",
};

const input = {
  userId: "user-fixture",
  environment: "test" as const,
  amountMicroUsd: 5_000_000,
  chargeAmountCents: 500,
  stripeCustomerId: "cus_fixture",
};

describe("payment order managed Checkout gate", () => {
  beforeEach(() => {
    vi.stubEnv("MANAGED_NATIVE_CHECKOUT_ENABLED", "false");
    for (const [name, value] of Object.entries(managed)) vi.stubEnv(name, value);
    mocks.ensureManagedCoreAccount.mockResolvedValue({ coreUserId: 17 });
    mocks.values.mockImplementation((value) => ({
      onConflictDoNothing: () => ({
        returning: async () => [{ ...value, status: "pending_payment" }],
      }),
    }));
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.clearAllMocks();
  });

  it("keeps the ordinary ledger when managed inference is the only switch", async () => {
    const order = await createCreditOrder(input);
    expect(order).toMatchObject({
      authority: "wheelrouter",
      coreUserId: null,
      coreInstanceId: null,
      coreRedemptionCode: null,
    });
    expect(mocks.ensureManagedCoreAccount).not.toHaveBeenCalled();
  });

  it("fails before persistence when the native switch lacks acceptance", async () => {
    vi.stubEnv("MANAGED_NATIVE_CHECKOUT_ENABLED", "true");
    await expect(createCreditOrder(input)).rejects.toThrow(
      "MANAGED_NATIVE_CHECKOUT_ACCEPTANCE_REF",
    );
    expect(mocks.values).not.toHaveBeenCalled();
    expect(mocks.ensureManagedCoreAccount).not.toHaveBeenCalled();
  });

  it("selects immutable native ownership only after all gates pass", async () => {
    vi.stubEnv("MANAGED_NATIVE_CHECKOUT_ENABLED", "true");
    vi.stubEnv(
      "MANAGED_NATIVE_CHECKOUT_ACCEPTANCE_REF",
      "stripe:acceptance:test:native-checkout:v1:bcdefghijklmnopqrstuvwxyza",
    );
    vi.stubEnv(
      "MANAGED_SAVED_CARD_ACCEPTANCE_REF",
      "stripe:acceptance:test:saved-card-off-session:v1:abcdefghijklmnopqrstuvwxyz",
    );

    const order = await createCreditOrder(input);
    expect(order).toMatchObject({
      authority: "sub2api",
      coreUserId: 17,
      coreInstanceId: "sandbox-checkout",
    });
    expect(order.coreRedemptionCode).toMatch(/^wrp_[a-zA-Z0-9_-]{28}$/);
    expect(mocks.ensureManagedCoreAccount).toHaveBeenCalledWith(
      "user-fixture",
      expect.objectContaining({ instanceId: "sandbox-checkout" }),
    );
  });
});
