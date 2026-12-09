import { createHash } from "node:crypto";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({
  session: vi.fn(),
  limit: vi.fn(),
  grant: vi.fn(),
}));
vi.mock("#/lib/session.server", () => ({ readCurrentSession: mocks.session }));
vi.mock("#/lib/credits.server", () => ({
  recordCreditAdjustment: mocks.grant,
}));
vi.mock("#/db", () => ({
  db: {
    select: () => ({ from: () => ({ where: () => ({ limit: mocks.limit }) }) }),
  },
}));
import { redeemCreditPromoForCurrentUser } from "./credit-promo.server";
const code = "TEST-12345678";
const hash = createHash("sha256").update(code).digest("hex");
beforeEach(() => {
  vi.stubEnv("STRIPE_SECRET_KEY", "");
  vi.stubEnv("BILLING_ENVIRONMENT", "");
  vi.stubEnv(
    "CREDIT_PROMO_CODES_JSON",
    JSON.stringify([
      {
        sha256: hash,
        amountMicroUsd: 5000000,
        environment: "live",
        expiresAt: "2099-01-01T00:00:00Z",
        email: "fixture@example.invalid",
      },
    ]),
  );
  mocks.session.mockResolvedValue({
    user: { id: "fixture", email: "fixture@example.invalid" },
  });
  mocks.limit.mockResolvedValue([]);
  mocks.grant.mockResolvedValue({ balanceMicroUsd: 5000000 });
});
afterEach(() => {
  vi.clearAllMocks();
  vi.unstubAllEnvs();
});
it("requires a signed-in account", async () => {
  mocks.session.mockResolvedValue(null);
  await expect(redeemCreditPromoForCurrentUser(code)).rejects.toMatchObject({
    status: 401,
  });
  expect(mocks.grant).not.toHaveBeenCalled();
});
it("credits only the authenticated recipient using a globally unique redemption identity", async () => {
  expect(await redeemCreditPromoForCurrentUser(code)).toEqual({
    amountMicroUsd: 5000000,
  });
  expect(mocks.grant).toHaveBeenCalledWith(
    expect.objectContaining({
      userId: "fixture",
      amountMicroUsd: 5000000,
      externalId: `promo:live:${hash}`,
      billingEnvironment: "live",
      type: "adjustment",
    }),
  );
});
it("rejects already-used codes before changing money", async () => {
  mocks.limit.mockResolvedValue([{ id: "existing" }]);
  expect(await redeemCreditPromoForCurrentUser(code)).toEqual({
    error: "usedPromo",
  });
  expect(mocks.grant).not.toHaveBeenCalled();
});
it("reports a concurrent redemption conflict after the transaction rolls back", async () => {
  mocks.grant.mockRejectedValue({ cause: { code: "23505" } });
  expect(await redeemCreditPromoForCurrentUser(code)).toEqual({
    error: "usedPromo",
  });
});
it("does not grant another recipient or an unknown code any credits", async () => {
  mocks.session.mockResolvedValue({
    user: { id: "other", email: "other@example.invalid" },
  });
  expect(await redeemCreditPromoForCurrentUser(code)).toEqual({
    error: "invalidPromo",
  });
  expect(await redeemCreditPromoForCurrentUser("UNKNOWN-12345")).toEqual({
    error: "invalidPromo",
  });
  expect(mocks.grant).not.toHaveBeenCalled();
});
