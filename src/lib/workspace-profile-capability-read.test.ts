import { afterEach, describe, expect, it, vi } from "vitest";

const database = vi.hoisted(() => {
  const results: Array<Array<unknown>> = [];
  const queryLog: Array<{
    forMode?: string;
    from?: unknown;
    projection?: unknown;
  }> = [];

  const makeQuery = (projection: unknown) => {
    const entry: (typeof queryLog)[number] = { projection };
    queryLog.push(entry);

    const resolve = () => Promise.resolve(results.shift() ?? []);
    const query = {
      for: vi.fn((mode: string) => {
        entry.forMode = mode;
        return resolve();
      }),
      from: vi.fn((source: unknown) => {
        entry.from = source;
        return query;
      }),
      innerJoin: vi.fn(() => query),
      limit: vi.fn(() => query),
      then: (
        onFulfilled: (value: Array<unknown>) => unknown,
        onRejected?: (reason: unknown) => unknown,
      ) => resolve().then(onFulfilled, onRejected),
      where: vi.fn(() => query),
    };
    return query;
  };

  const tx = { select: vi.fn((projection?: unknown) => makeQuery(projection)) };
  const db = {
    select: vi.fn((projection?: unknown) => makeQuery(projection)),
    transaction: vi.fn(async (callback: (executor: typeof tx) => unknown) =>
      callback(tx),
    ),
  };

  return {
    db,
    queryLog,
    queue(...queued: Array<Array<unknown>>) {
      results.push(...queued);
    },
    reset() {
      results.length = 0;
      queryLog.length = 0;
      db.select.mockClear();
      db.transaction.mockClear();
      tx.select.mockClear();
    },
    tx,
  };
});

vi.mock("#/db", () => ({ db: database.db }));

import { getOpenRouterWorkspaceProfileForUser } from "#/lib/workspaces.server";

const originalFlag = process.env.WORKSPACE_DEVELOPER_BILLING_ROLES_ENABLED;

afterEach(() => {
  database.reset();
  if (originalFlag === undefined) {
    delete process.env.WORKSPACE_DEVELOPER_BILLING_ROLES_ENABLED;
  } else {
    process.env.WORKSPACE_DEVELOPER_BILLING_ROLES_ENABLED = originalFlag;
  }
});

function workspaceRow() {
  return {
    createdAt: new Date("2026-09-26T00:00:00.000Z"),
    createdBy: "owner-user",
    dailyBudgetMicroUsd: null,
    defaultImageModel: null,
    defaultProviderSort: null,
    defaultTextModel: null,
    description: null,
    id: "workspace-1",
    ioLoggingApiKeyIds: null,
    ioLoggingSamplingRatePpm: 0,
    isDataDiscountLoggingEnabled: false,
    isObservabilityBroadcastEnabled: false,
    isObservabilityIoLoggingEnabled: false,
    lifetimeBudgetMicroUsd: null,
    monthlyBudgetMicroUsd: null,
    name: "Workspace One",
    slug: "workspace-one",
    updatedAt: null,
    userId: "owner-user",
    weeklyBudgetMicroUsd: null,
  };
}

describe("Workspace profile capability read", () => {
  it.each(["developer", "billing"] as const)(
    "reads the exact Workspace for a flag-enabled persisted %s",
    async (role) => {
      process.env.WORKSPACE_DEVELOPER_BILLING_ROLES_ENABLED = "true";
      const row = workspaceRow();
      database.queue([{ id: row.id, ownerId: row.userId }], [{ role }], [row]);

      await expect(
        getOpenRouterWorkspaceProfileForUser(`${role}-user`, row.slug),
      ).resolves.toEqual({
        data: {
          created_at: "2026-09-26T00:00:00.000Z",
          created_by: "owner-user",
          description: null,
          id: row.id,
          name: "Workspace One",
          slug: row.slug,
          updated_at: null,
        },
      });

      expect(database.db.transaction).toHaveBeenCalledTimes(1);
      expect(database.tx.select).toHaveBeenCalledTimes(3);
      expect(database.queryLog.map((entry) => entry.forMode)).toEqual([
        "share",
        "share",
        undefined,
      ]);
    },
  );

  it("locks the canonical Workspace and reads an owner profile without requiring a membership row", async () => {
    process.env.WORKSPACE_DEVELOPER_BILLING_ROLES_ENABLED = "true";
    const row = workspaceRow();
    database.queue([{ id: row.id, ownerId: row.userId }], [row]);

    await expect(
      getOpenRouterWorkspaceProfileForUser(row.userId, row.id),
    ).resolves.toMatchObject({ data: { id: row.id } });

    expect(database.tx.select).toHaveBeenCalledTimes(2);
  });

  it.each([
    ["removed member", []],
    ["unknown role", [{ role: "support" }]],
  ] as const)(
    "returns null before loading profile data for a %s",
    async (_label, membership) => {
      process.env.WORKSPACE_DEVELOPER_BILLING_ROLES_ENABLED = "true";
      database.queue(
        [{ id: "workspace-1", ownerId: "owner-user" }],
        [...membership],
      );

      await expect(
        getOpenRouterWorkspaceProfileForUser("member-user", "workspace-1"),
      ).resolves.toBeNull();

      expect(database.tx.select).toHaveBeenCalledTimes(2);
    },
  );

  it("fails closed for missing or ambiguous canonical Workspace matches", async () => {
    process.env.WORKSPACE_DEVELOPER_BILLING_ROLES_ENABLED = "true";
    database.queue(
      [],
      [
        { id: "workspace-1", ownerId: "owner-1" },
        { id: "workspace-2", ownerId: "owner-2" },
      ],
    );

    await expect(
      getOpenRouterWorkspaceProfileForUser("user-1", "missing"),
    ).resolves.toBeNull();
    await expect(
      getOpenRouterWorkspaceProfileForUser("user-1", "duplicate-slug"),
    ).resolves.toBeNull();

    expect(database.tx.select).toHaveBeenCalledTimes(2);
  });

  it("keeps the default-off path on the legacy resolver without opening a transaction", async () => {
    delete process.env.WORKSPACE_DEVELOPER_BILLING_ROLES_ENABLED;
    database.queue([], [{ row: workspaceRow() }], [{ role: "developer" }]);

    await expect(
      getOpenRouterWorkspaceProfileForUser("developer-user", "workspace-1"),
    ).resolves.toBeNull();

    expect(database.db.transaction).not.toHaveBeenCalled();
    expect(database.db.select).toHaveBeenCalledTimes(3);
  });
});
