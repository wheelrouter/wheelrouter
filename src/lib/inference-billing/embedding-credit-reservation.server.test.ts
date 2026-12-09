import { describe, expect, it, vi } from "vitest";

import {
  buildEmbeddingSettlementAuditEntries,
  calculateEmbeddingReservationBalance,
  calculateEmbeddingReservationSettlement,
  embeddingReservationExternalId,
  embeddingReservationReleaseExternalId,
  requireNewEmbeddingReservation,
} from "./embedding-credit-reservation.server";
import {
  getEmbeddingReservationDisposition,
  runEmbeddingBillingOperation,
  shouldReleaseEmbeddingPlatformReservation,
} from "#/lib/ai/embeddings-api.server";

describe("embedding platform credit reservation", () => {
  it("uses a stable request-scoped ledger identity", () => {
    expect(embeddingReservationExternalId("request-1")).toBe(
      "inference:request-1:reservation",
    );
    expect(embeddingReservationReleaseExternalId("request-1")).toBe(
      "inference:request-1:reservation-release",
    );
  });

  it("returns the unused authorization while retaining the actual charge", () => {
    expect(
      calculateEmbeddingReservationSettlement({
        actualChargeMicroUsd: 35,
        authorizedChargeMicroUsd: 100,
        reservedBalanceMicroUsd: 900,
      }),
    ).toBe(965);
  });

  it("keeps an append-only release and final debit audit trail", () => {
    expect(
      buildEmbeddingSettlementAuditEntries({
        actualChargeMicroUsd: 35,
        authorizedChargeMicroUsd: 100,
        reservedBalanceMicroUsd: 900,
      }),
    ).toEqual([
      {
        amountMicroUsd: 100,
        balanceAfterMicroUsd: 1000,
        type: "reservation_release",
      },
      { amountMicroUsd: -35, balanceAfterMicroUsd: 965, type: "debit" },
    ]);
  });

  it("cannot overdraw two serialized reservations against one wallet", () => {
    const afterFirst = calculateEmbeddingReservationBalance({
      authorizedChargeMicroUsd: 100,
      availableBalanceMicroUsd: 150,
    });
    expect(afterFirst).toBe(50);
    expect(() =>
      calculateEmbeddingReservationBalance({
        authorizedChargeMicroUsd: 100,
        availableBalanceMicroUsd: afterFirst,
      }),
    ).toThrow("Insufficient credits");
  });

  it("rejects a concurrent replay that did not create the hold", () => {
    expect(() => requireNewEmbeddingReservation(false)).toThrow(
      "does not match",
    );
    expect(() => requireNewEmbeddingReservation(true)).not.toThrow();
  });

  it("releases the entire authorization for an established zero charge", () => {
    expect(
      calculateEmbeddingReservationSettlement({
        actualChargeMicroUsd: 0,
        authorizedChargeMicroUsd: 100,
        reservedBalanceMicroUsd: 900,
      }),
    ).toBe(1000);
  });

  it("rejects settlement above the authorized reservation", () => {
    expect(() =>
      calculateEmbeddingReservationSettlement({
        actualChargeMicroUsd: 101,
        authorizedChargeMicroUsd: 100,
        reservedBalanceMicroUsd: 900,
      }),
    ).toThrow("does not match");
  });

  it("runs the explicit release transition on provider failure", async () => {
    const failure = new DOMException("cancelled", "AbortError");
    const releaseThenPending = vi.fn(async () => undefined);
    const fallbackPending = vi.fn(async () => undefined);

    await expect(
      runEmbeddingBillingOperation(
        async () => {
          throw failure;
        },
        {
          generationId: "generation-1",
          hasPlatformAttempts: () => true,
          requestId: "request-1",
        },
        fallbackPending,
        releaseThenPending,
      ),
    ).rejects.toBe(failure);
    expect(releaseThenPending).toHaveBeenCalledOnce();
    expect(fallbackPending).not.toHaveBeenCalled();
  });

  it("does not release a BYOK-only provider failure", async () => {
    const releaseThenPending = vi.fn(async () => undefined);

    await expect(
      runEmbeddingBillingOperation(
        async () => {
          throw new Error("provider failed");
        },
        {
          generationId: "generation-1",
          hasPlatformAttempts: () => false,
          requestId: "request-1",
        },
        vi.fn(),
        releaseThenPending,
      ),
    ).rejects.toThrow("provider failed");
    expect(releaseThenPending).not.toHaveBeenCalled();
  });

  it("holds a reservation when successful usage evidence is missing", () => {
    expect(
      getEmbeddingReservationDisposition({
        dispatched: true,
        hasReliableUsage: false,
        responseOk: true,
      }),
    ).toBe("hold");
  });

  it("settles reliable success and releases only before dispatch", () => {
    expect(
      getEmbeddingReservationDisposition({
        dispatched: true,
        hasReliableUsage: true,
        responseOk: true,
      }),
    ).toBe("settle");
    expect(
      getEmbeddingReservationDisposition({
        dispatched: false,
        hasReliableUsage: false,
        responseOk: false,
      }),
    ).toBe("release");
    expect(
      getEmbeddingReservationDisposition({
        dispatched: true,
        hasReliableUsage: false,
        responseOk: false,
      }),
    ).toBe("hold");
    expect(
      shouldReleaseEmbeddingPlatformReservation({ dispatchStarted: false }),
    ).toBe(true);
    expect(
      shouldReleaseEmbeddingPlatformReservation({ dispatchStarted: true }),
    ).toBe(false);
  });
});
