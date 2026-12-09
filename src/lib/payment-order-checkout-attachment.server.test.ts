import { type SQL } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { billingCreditOrder } from "#/db/schema";

type Acknowledgment = { id: string };

const mocks = vi.hoisted(() => ({
  update: vi.fn(),
  set: vi.fn(),
  where: vi.fn<(condition: SQL) => unknown>(),
  returning: vi.fn(),
  execute: vi.fn<() => Promise<Acknowledgment[]>>(),
}));

// Full replacement: importing the subject must never initialize the real DB.
vi.mock("#/db", () => ({ db: { update: mocks.update } }));
vi.mock("./session.server", () => ({ readCurrentSession: vi.fn() }));

import { attachOrderCheckout } from "./payment-order.server";

const orderId = "order_checkout_attachment_fixture";
const sessionId = "cs_test_attachment_fixture";

beforeEach(() => {
  vi.resetAllMocks();
  mocks.execute.mockResolvedValue([{ id: orderId }]);

  // Support both the old await .where() and the required .where().returning().
  // Results are supplied by each test; this mock does not evaluate predicates.
  const query: PromiseLike<Acknowledgment[]> = {
    then(onfulfilled, onrejected) {
      return mocks.execute().then(onfulfilled, onrejected);
    },
  };
  mocks.returning.mockImplementation(() => mocks.execute());
  mocks.where.mockReturnValue({ ...query, returning: mocks.returning });
  mocks.set.mockReturnValue({ where: mocks.where });
  mocks.update.mockReturnValue({ set: mocks.set });
});

describe("attachOrderCheckout acknowledgment contract (mocked database)", () => {
  it("resolves void for an acknowledged NULL-to-reference attachment", async () => {
    mocks.execute.mockResolvedValueOnce([{ id: orderId }]);

    await expect(attachOrderCheckout(orderId, sessionId)).resolves.toBeUndefined();
    expect(mocks.execute).toHaveBeenCalledTimes(1);
  });

  it("resolves void for an acknowledged same-reference replay", async () => {
    mocks.execute
      .mockResolvedValueOnce([{ id: orderId }])
      .mockResolvedValueOnce([{ id: orderId }]);

    await expect(attachOrderCheckout(orderId, sessionId)).resolves.toBeUndefined();
    await expect(attachOrderCheckout(orderId, sessionId)).resolves.toBeUndefined();
    expect(mocks.execute).toHaveBeenCalledTimes(2);
  });

  // Both database outcomes are indistinguishable to this API. These fixtures
  // verify result handling, not real persistence or concurrent execution.
  it.each(["missing order", "conflicting reference"])(
    "rejects zero-row acknowledgment for %s instead of reporting success",
    async () => {
      mocks.execute.mockResolvedValueOnce([]);

      await expect(attachOrderCheckout(orderId, sessionId)).rejects.toEqual(
        new Error("payment_order_attachment_conflict"),
      );
    },
  );

  it("propagates the original database rejection", async () => {
    const failure = new Error("fixture_database_update_failed");
    mocks.execute.mockRejectedValueOnce(failure);

    await expect(attachOrderCheckout(orderId, sessionId)).rejects.toBe(failure);
    expect(mocks.execute).toHaveBeenCalledTimes(1);
  });

  it("updates the requested reference under the exact ID AND null-or-same SQL guard", async () => {
    await attachOrderCheckout(orderId, sessionId);

    expect(mocks.update).toHaveBeenCalledExactlyOnceWith(billingCreditOrder);
    expect(mocks.set).toHaveBeenCalledExactlyOnceWith({
      stripeCheckoutSessionId: sessionId,
      updatedAt: expect.any(Date),
    });
    expect(mocks.where).toHaveBeenCalledTimes(1);
    const [predicate] = mocks.where.mock.calls[0];
    const query = new PgDialect().sqlToQuery(predicate);
    expect(query.sql).toBe(
      '("billing_credit_order"."id" = $1 and ("billing_credit_order"."stripe_checkout_session_id" is null or "billing_credit_order"."stripe_checkout_session_id" = $2))',
    );
    expect(query.params).toEqual([orderId, sessionId]);
  });

  it("requests the order ID acknowledgment from the guarded UPDATE via returning", async () => {
    await attachOrderCheckout(orderId, sessionId);

    expect(mocks.returning).toHaveBeenCalledExactlyOnceWith({
      id: billingCreditOrder.id,
    });
    expect(mocks.update).toHaveBeenCalledTimes(1);
    expect(mocks.execute).toHaveBeenCalledTimes(1);
  });
});
