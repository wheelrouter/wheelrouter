import { PgDialect } from "drizzle-orm/pg-core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { usageEvent, workspace, workspaceMember } from "#/db/schema";

type Row = Record<string, unknown>;

const harness = vi.hoisted(() => ({
  locks: [] as Array<{ from: unknown; mode: string }>,
  selectResults: [] as Array<Array<Row>>,
  selections: [] as Array<{
    fields: Record<string, unknown>;
    from: unknown;
    where: unknown;
  }>,
}));

function selectChain(fields: Record<string, unknown>) {
  const observation = {
    fields,
    from: undefined as unknown,
    where: undefined as unknown,
  };
  const result = harness.selectResults.shift() ?? [];
  const query = {
    for(mode: string) {
      harness.locks.push({ from: observation.from, mode });
      return query;
    },
    from(source: unknown) {
      observation.from = source;
      return query;
    },
    limit: vi.fn(async () => result),
    then(
      resolve: (rows: Array<Row>) => unknown,
      reject: (reason: unknown) => unknown,
    ) {
      return Promise.resolve(result).then(resolve, reject);
    },
    where(condition: unknown) {
      observation.where = condition;
      return query;
    },
  };
  harness.selections.push(observation);
  return query;
}

const tx = { select: vi.fn(selectChain) };
const db = {
  transaction: vi.fn(
    async (callback: (executor: typeof tx) => unknown, _options?: unknown) =>
      callback(tx),
  ),
};

vi.mock("#/db", async (importOriginal) => ({
  ...(await importOriginal<typeof import("#/db")>()),
  db,
}));

const { getWorkspaceUsageAggregateForUser } =
  await import("#/lib/usage.server");

function queueAllowedRead(role: "owner" | "admin" | "developer" | "billing") {
  const actorUserId = `${role}-user`;
  harness.selectResults.push([
    {
      id: "workspace-canonical",
      name: "Aggregate-safe workspace",
      userId: role === "owner" ? actorUserId : "workspace-owner",
    },
  ]);
  if (role !== "owner") harness.selectResults.push([{ role }]);
  harness.selectResults.push([
    {
      requests: 23,
      totalCostMicroUsd: 7_250_000,
      totalTokens: 144_000,
      unknownCostRequests: 3,
    },
  ]);
  return actorUserId;
}

function allPropertyNames(value: unknown): Array<string> {
  if (Array.isArray(value)) return value.flatMap(allPropertyNames);
  if (!value || typeof value !== "object") return [];
  return Object.entries(value).flatMap(([key, child]) => [
    key,
    ...allPropertyNames(child),
  ]);
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-09-27T12:00:00.000Z"));
  vi.stubEnv("WORKSPACE_DEVELOPER_BILLING_ROLES_ENABLED", "true");
  vi.clearAllMocks();
  harness.locks = [];
  harness.selectResults = [];
  harness.selections = [];
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

describe("Workspace usage aggregate projection", () => {
  it.each(["owner", "admin", "developer", "billing"] as const)(
    "allows a feature-enabled %s with aggregate usage capabilities",
    async (role) => {
      const actorUserId = queueAllowedRead(role);

      await expect(
        getWorkspaceUsageAggregateForUser(actorUserId, "workspace-requested"),
      ).resolves.toEqual({
        requests30d: 23,
        totalCostMicroUsd30d: 7_250_000,
        totalTokens30d: 144_000,
        unknownCostRequests: 3,
        workspaceId: "workspace-canonical",
        workspaceName: "Aggregate-safe workspace",
      });

      expect(db.transaction).toHaveBeenCalledWith(expect.any(Function), {
        accessMode: "read only",
        isolationLevel: "repeatable read",
      });
      expect(harness.locks).toEqual(
        role === "owner"
          ? [{ from: workspace, mode: "share" }]
          : [
              { from: workspace, mode: "share" },
              { from: workspaceMember, mode: "share" },
            ],
      );
    },
  );

  it.each(["member", "viewer", "unknown"])(
    "denies persisted %s before querying usage",
    async (role) => {
      harness.selectResults = [
        [
          {
            id: "workspace-canonical",
            name: "Workspace A",
            userId: "workspace-owner",
          },
        ],
        [{ role }],
      ];

      await expect(
        getWorkspaceUsageAggregateForUser(
          `${role}-user`,
          "workspace-requested",
        ),
      ).resolves.toEqual({ error: "not_found" });
      expect(
        harness.selections.filter((selection) => selection.from === usageEvent),
      ).toHaveLength(0);
    },
  );

  it.each(["developer", "billing"] as const)(
    "denies %s while the capability flag is disabled",
    async (role) => {
      vi.stubEnv("WORKSPACE_DEVELOPER_BILLING_ROLES_ENABLED", "false");
      harness.selectResults = [
        [
          {
            id: "workspace-canonical",
            name: "Workspace A",
            userId: "workspace-owner",
          },
        ],
        [{ role }],
      ];

      await expect(
        getWorkspaceUsageAggregateForUser(
          `${role}-user`,
          "workspace-requested",
        ),
      ).resolves.toEqual({ error: "not_found" });
      expect(
        harness.selections.filter((selection) => selection.from === usageEvent),
      ).toHaveLength(0);
    },
  );

  it.each([
    ["missing workspace", []],
    [
      "missing membership",
      [
        {
          id: "workspace-canonical",
          name: "Workspace A",
          userId: "workspace-owner",
        },
      ],
    ],
  ] as const)("denies %s before querying usage", async (_label, rows) => {
    harness.selectResults = [Array.from(rows), []];

    await expect(
      getWorkspaceUsageAggregateForUser(
        "outsider-user",
        "workspace-requested",
      ),
    ).resolves.toEqual({ error: "not_found" });
    expect(
      harness.selections.filter((selection) => selection.from === usageEvent),
    ).toHaveLength(0);
  });

  it("uses the locked canonical Workspace for non-BYOK current-ledger 30-day usage", async () => {
    const actorUserId = queueAllowedRead("developer");

    await getWorkspaceUsageAggregateForUser(
      actorUserId,
      "workspace-requested",
    );

    const usageRead = harness.selections.find(
      (selection) => selection.from === usageEvent,
    );
    const query = new PgDialect().sqlToQuery(usageRead?.where as never);
    expect(query.sql).toContain('"usage_event"."workspace_id" =');
    expect(query.sql).toContain('"usage_event"."is_byok" =');
    expect(query.sql).toContain('"usage_event"."created_at" >=');
    expect(query.sql).toContain('"usage_event"."native_instance_id" is null');
    expect(query.sql).toContain('"usage_event"."native_environment" is null');
    expect(query.sql).toContain('"usage_event"."native_origin" is null');
    expect(query.params).toContain("workspace-canonical");
    expect(query.params).not.toContain("workspace-requested");
    expect(query.params).toContain(false);
    expect(query.params).toContain("2026-08-28T12:00:00.000Z");
  });

  it("returns only the content-free aggregate DTO", async () => {
    const actorUserId = queueAllowedRead("billing");

    const result = await getWorkspaceUsageAggregateForUser(
      actorUserId,
      "workspace-requested",
    );

    expect(result).toEqual({
      requests30d: 23,
      totalCostMicroUsd30d: 7_250_000,
      totalTokens30d: 144_000,
      unknownCostRequests: 3,
      workspaceId: "workspace-canonical",
      workspaceName: "Aggregate-safe workspace",
    });
    const propertyNames = allPropertyNames(result);
    for (const forbidden of [
      /budget/i,
      /key/i,
      /model/i,
      /provider/i,
      /generation/i,
      /app/i,
      /session/i,
      /trace/i,
      /error/i,
      /byok/i,
      /payment/i,
      /customer/i,
      /card/i,
      /wallet/i,
    ]) {
      expect(propertyNames, forbidden.source).not.toEqual(
        expect.arrayContaining([expect.stringMatching(forbidden)]),
      );
    }
  });
});
