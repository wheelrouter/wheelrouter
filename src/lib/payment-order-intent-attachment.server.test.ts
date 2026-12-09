import type { SQL } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { billingCreditOrder } from "#/db/schema";

const mocks = vi.hoisted(() => ({
  update: vi.fn(),
  set: vi.fn(),
  where: vi.fn<(predicate: SQL) => unknown>(),
  returning: vi.fn(),
  execute: vi.fn<() => Promise<Array<{ id: string }>>>(),
}));

// Replace the whole connection module before importing the server module.
vi.mock("#/db", () => ({ db: { update: mocks.update } }));
vi.mock("./session.server", () => ({ readCurrentSession: vi.fn() }));

import { attachOrderPaymentIntent } from "./payment-order.server";

const orderId = "order_private_fixture";
const paymentIntentId = "pi_fixture_secret_fixture_only";

beforeEach(() => {
  vi.resetAllMocks();
  mocks.execute.mockResolvedValue([{ id: orderId }]);

  // Both the original await .where() and the new await .returning() execute
  // the same supplied DB outcome; this mock never evaluates the SQL guard.
  const then: PromiseLike<Array<{ id: string }>>["then"] = (
    onfulfilled,
    onrejected,
  ) => mocks.execute().then(onfulfilled, onrejected);
  const query = { then, returning: mocks.returning };
  mocks.returning.mockReturnValue(query);
  mocks.where.mockReturnValue(query);
  mocks.set.mockReturnValue({ where: mocks.where });
  mocks.update.mockReturnValue({ set: mocks.set });
});

describe("attachOrderPaymentIntent acknowledgment", () => {
  it("resolves void when the NULL-to-reference update acknowledges the order", async () => {
    await expect(
      attachOrderPaymentIntent(orderId, paymentIntentId),
    ).resolves.toBeUndefined();
    expect(mocks.execute).toHaveBeenCalledTimes(1);
  });

  it("resolves void for acknowledged same-reference replays", async () => {
    await expect(
      attachOrderPaymentIntent(orderId, paymentIntentId),
    ).resolves.toBeUndefined();
    await expect(
      attachOrderPaymentIntent(orderId, paymentIntentId),
    ).resolves.toBeUndefined();
    expect(mocks.execute).toHaveBeenCalledTimes(2);
  });

  it.each(["missing order", "conflicting reference"])(
    "rejects zero rows for %s with the fixed error and no ID or secret",
    async () => {
      mocks.execute.mockResolvedValue([]);

      const attachment = attachOrderPaymentIntent(orderId, paymentIntentId);
      await expect(attachment).rejects.toBeInstanceOf(Error);
      await expect(attachment).rejects.toThrowError(
        /^payment_order_attachment_conflict$/,
      );
    },
  );

  it("propagates the database failure without swallowing or replacing it", async () => {
    const failure = new Error("fixture_database_failure");
    mocks.execute.mockRejectedValue(failure);

    await expect(
      attachOrderPaymentIntent(orderId, paymentIntentId),
    ).rejects.toBe(failure);
    expect(mocks.execute).toHaveBeenCalledTimes(1);
  });

  it("uses one guarded UPDATE scoped by ID and NULL-or-same reference to prevent overwrite", async () => {
    await attachOrderPaymentIntent(orderId, paymentIntentId);

    expect(mocks.update).toHaveBeenCalledExactlyOnceWith(billingCreditOrder);
    expect(mocks.set).toHaveBeenCalledExactlyOnceWith({
      stripePaymentIntentId: paymentIntentId,
      updatedAt: expect.any(Date),
    });
    expect(mocks.where).toHaveBeenCalledTimes(1);
    const query = new PgDialect().sqlToQuery(mocks.where.mock.calls[0][0]);
    expect(query.sql).toBe(
      '("billing_credit_order"."id" = $1 and ("billing_credit_order"."stripe_payment_intent_id" is null or "billing_credit_order"."stripe_payment_intent_id" = $2))',
    );
    expect(query.params).toEqual([orderId, paymentIntentId]);
  });

  it("requests the ID acknowledgment from the guarded UPDATE via returning", async () => {
    await attachOrderPaymentIntent(orderId, paymentIntentId);

    expect(mocks.returning).toHaveBeenCalledExactlyOnceWith({
      id: billingCreditOrder.id,
    });
  });
});
