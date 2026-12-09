import { describe, expect, it } from "vitest";

import {
  claimStripeWebhookEvent,
  STRIPE_WEBHOOK_EVENT_STATUS,
} from "#/lib/stripe-webhook-event";

describe("Stripe webhook retry claim", () => {
  it("allows only one concurrent failed-to-processing CAS claim", async () => {
    let status: string = STRIPE_WEBHOOK_EVENT_STATUS.failed;
    const store = {
      readStatus: async () => status,
      tryClaim: async () => {
        if (status !== STRIPE_WEBHOOK_EVENT_STATUS.failed) return null;
        status = STRIPE_WEBHOOK_EVENT_STATUS.processing;
        return "new-owner-token";
      },
    };

    const claims = await Promise.all([
      claimStripeWebhookEvent(store),
      claimStripeWebhookEvent(store),
    ]);

    expect(claims).toEqual([
      { status: "claimed", token: "new-owner-token" },
      { status: "busy" },
    ]);
    expect(status).toBe(STRIPE_WEBHOOK_EVENT_STATUS.processing);
  });

  it.each(["processing", "failed", "unknown", null, undefined])(
    "does not acknowledge an unclaimed %s receipt as completed",
    async (status) => {
      await expect(claimStripeWebhookEvent({
        tryClaim: async () => null,
        readStatus: async () => status,
      })).resolves.toEqual({ status: "busy" });
    },
  );

  it("acknowledges a duplicate only after durable processing completed", async () => {
    await expect(claimStripeWebhookEvent({
      tryClaim: async () => null,
      readStatus: async () => "processed",
    })).resolves.toEqual({ status: "processed" });
  });

  it("propagates database claim failures instead of acknowledging the event", async () => {
    await expect(claimStripeWebhookEvent({
      tryClaim: async () => { throw new Error("database unavailable"); },
      readStatus: async () => "processed",
    })).rejects.toThrow("database unavailable");
  });
});
