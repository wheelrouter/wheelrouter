import { describe, expect, it, vi } from "vitest";

import {
  listObservabilityDeliveryHistoryForUser,
  recordObservabilityDeliveryHistory,
  type ObservabilityDeliveryHistoryPersistence,
  type ObservabilityDeliveryHistoryTransaction,
} from "./observability-delivery-history.server";

function createPersistence(
  overrides: Partial<ObservabilityDeliveryHistoryTransaction> = {},
) {
  const transaction: ObservabilityDeliveryHistoryTransaction = {
    countForDestination: vi.fn().mockResolvedValue(0),
    deleteByIds: vi.fn().mockResolvedValue(undefined),
    destinationIsOwnedAndActive: vi.fn().mockResolvedValue(true),
    insert: vi.fn().mockResolvedValue(undefined),
    listForDestination: vi.fn().mockResolvedValue([]),
    lockDestination: vi.fn().mockResolvedValue(undefined),
    listIdsAfterRetentionLimit: vi.fn().mockResolvedValue([]),
    ...overrides,
  };
  const persistence: ObservabilityDeliveryHistoryPersistence = {
    transaction: vi.fn(async (operation) => operation(transaction)),
  };
  return { persistence, transaction };
}

describe("recordObservabilityDeliveryHistory", () => {
  it("records only the bounded delivery projection and prunes after 100 rows", async () => {
    const occurredAt = new Date("2026-09-24T10:00:00.000Z");
    const { persistence, transaction } = createPersistence({
      listIdsAfterRetentionLimit: vi
        .fn()
        .mockResolvedValue(["stale-2", "stale-1"]),
    });

    await expect(
      recordObservabilityDeliveryHistory(
        {
          attemptCount: 2,
          destinationId: "destination-1",
          errorCode: "timeout",
          occurredAt,
          status: "failed",
          userId: "user-1",
          workspaceId: "workspace-1",
          // Runtime callers may carry sensitive context; it must never enter persistence.
          ...({
            payload: { prompt: "secret" },
            url: "https://secret.invalid",
          } as object),
        },
        persistence,
      ),
    ).resolves.toBe(true);

    expect(transaction.lockDestination).toHaveBeenCalledWith("destination-1");
    expect(transaction.destinationIsOwnedAndActive).toHaveBeenCalledWith(
      expect.objectContaining({
        destinationId: "destination-1",
        userId: "user-1",
        workspaceId: "workspace-1",
      }),
    );
    expect(transaction.insert).toHaveBeenCalledWith({
      attemptCount: 2,
      destinationId: "destination-1",
      errorCode: "timeout",
      id: expect.any(String),
      occurredAt,
      status: "failed",
      userId: "user-1",
      workspaceId: "workspace-1",
    });
    expect(transaction.listIdsAfterRetentionLimit).toHaveBeenCalledWith(
      "destination-1",
      100,
    );
    expect(transaction.deleteByIds).toHaveBeenCalledWith("destination-1", [
      "stale-2",
      "stale-1",
    ]);
  });

  it("does not insert when the destination is not owned and active", async () => {
    const { persistence, transaction } = createPersistence({
      destinationIsOwnedAndActive: vi.fn().mockResolvedValue(false),
    });

    await expect(
      recordObservabilityDeliveryHistory(
        {
          attemptCount: 1,
          destinationId: "destination-1",
          status: "delivered",
          userId: "user-1",
          workspaceId: "workspace-1",
        },
        persistence,
      ),
    ).resolves.toBe(false);
    expect(transaction.insert).not.toHaveBeenCalled();
    expect(transaction.listIdsAfterRetentionLimit).not.toHaveBeenCalled();
  });

  it("stores unknown for a failed delivery without a classified error", async () => {
    const { persistence, transaction } = createPersistence();

    await recordObservabilityDeliveryHistory(
      {
        attemptCount: 3,
        destinationId: "destination-1",
        status: "failed",
        userId: "user-1",
        workspaceId: "workspace-1",
      },
      persistence,
    );

    expect(transaction.insert).toHaveBeenCalledWith(
      expect.objectContaining({ errorCode: "unknown" }),
    );
  });

  it.each([0, 4, 1.5])(
    "rejects invalid attempt count %s",
    async (attemptCount) => {
      const { persistence } = createPersistence();
      await expect(
        recordObservabilityDeliveryHistory(
          {
            attemptCount,
            destinationId: "destination-1",
            status: "failed",
            userId: "user-1",
            workspaceId: "workspace-1",
          },
          persistence,
        ),
      ).rejects.toThrow("attemptCount");
    },
  );

  it("rejects error codes on successful deliveries", async () => {
    const { persistence } = createPersistence();
    await expect(
      recordObservabilityDeliveryHistory(
        {
          attemptCount: 1,
          destinationId: "destination-1",
          errorCode: "network",
          status: "delivered",
          userId: "user-1",
          workspaceId: "workspace-1",
        },
        persistence,
      ),
    ).rejects.toThrow("cannot include an error code");
  });

  it("rejects invalid timestamps before opening a transaction", async () => {
    const { persistence } = createPersistence();
    await expect(
      recordObservabilityDeliveryHistory(
        {
          attemptCount: 1,
          destinationId: "destination-1",
          occurredAt: new Date(Number.NaN),
          status: "delivered",
          userId: "user-1",
          workspaceId: "workspace-1",
        },
        persistence,
      ),
    ).rejects.toThrow("valid Date");
    expect(persistence.transaction).not.toHaveBeenCalled();
  });
});

describe("listObservabilityDeliveryHistoryForUser", () => {
  it("proves ownership and returns only aggregate-safe delivery fields", async () => {
    const occurredAt = "2026-09-24 10:00:00";
    const { persistence, transaction } = createPersistence({
      countForDestination: vi.fn().mockResolvedValue(3),
      listForDestination: vi.fn().mockResolvedValue([
        {
          attemptCount: 2,
          errorCode: "rejected",
          id: "internal-event-id",
          occurredAt,
          status: "failed",
        },
      ]),
    });

    const result = await listObservabilityDeliveryHistoryForUser(
      "user-1",
      {
        destinationId: "destination-1",
        limit: 1,
        offset: 1,
        workspaceId: "workspace-1",
      },
      persistence,
    );

    expect(transaction.destinationIsOwnedAndActive).toHaveBeenCalledWith({
      destinationId: "destination-1",
      userId: "user-1",
      workspaceId: "workspace-1",
    });
    expect(result).toEqual({
      data: [
        {
          attempt_count: 2,
          error_code: "rejected",
          occurred_at: "2026-09-24T10:00:00.000Z",
          status: "failed",
        },
      ],
      has_more: true,
      limit: 1,
      object: "observability_delivery_history",
      offset: 1,
      total_count: 3,
    });
    expect(persistence.transaction).toHaveBeenCalledWith(expect.any(Function), {
      readOnly: true,
    });
  });

  it("returns null and never reads events when ownership cannot be proven", async () => {
    const { persistence, transaction } = createPersistence({
      destinationIsOwnedAndActive: vi.fn().mockResolvedValue(false),
    });

    await expect(
      listObservabilityDeliveryHistoryForUser(
        "other-user",
        { destinationId: "destination-1" },
        persistence,
      ),
    ).resolves.toBeNull();
    expect(transaction.countForDestination).not.toHaveBeenCalled();
    expect(transaction.listForDestination).not.toHaveBeenCalled();
  });

  it("clamps pagination to safe bounds", async () => {
    const { persistence, transaction } = createPersistence();

    await listObservabilityDeliveryHistoryForUser(
      "user-1",
      { destinationId: "destination-1", limit: 500, offset: -20 },
      persistence,
    );

    expect(transaction.listForDestination).toHaveBeenCalledWith({
      destinationId: "destination-1",
      limit: 100,
      offset: 0,
    });
  });

  it("rejects an empty optional workspace scope", async () => {
    const { persistence } = createPersistence();
    await expect(
      listObservabilityDeliveryHistoryForUser(
        "user-1",
        { destinationId: "destination-1", workspaceId: "" },
        persistence,
      ),
    ).rejects.toThrow("workspaceId");
  });
});
