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
  const observation: {
    fields: Record<string, unknown>;
    from: unknown;
    where: unknown;
  } = { fields, from: undefined, where: undefined };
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
  transaction: vi.fn(async (callback: (executor: typeof tx) => unknown) =>
    callback(tx),
  ),
};

vi.mock("#/db", async (importOriginal) => ({
  ...(await importOriginal<typeof import("#/db")>()),
  db,
}));

const { getWorkspaceBillingAggregateForUser } =
  await import("#/lib/usage.server");

function queueSuccessfulRead(role: "billing" | "owner") {
  harness.selectResults.push([
    {
      id: "workspace-a",
      monthlyBudgetMicroUsd: 25_000_000,
      name: "Finance-safe workspace",
      userId: role === "owner" ? "user-a" : "owner-a",
    },
  ]);
  if (role !== "owner") harness.selectResults.push([{ role }]);
  harness.selectResults.push([
    {
      requests: 17,
      totalCostMicroUsd: 4_250_000,
      totalTokens: 91_000,
      unknownCostRequests: 2,
    },
  ]);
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

describe("Workspace billing aggregate projection", () => {
  it.each(["owner", "billing"] as const)(
    "allows a persisted, feature-enabled %s with all read capabilities",
    async (role) => {
      queueSuccessfulRead(role);

      await expect(
        getWorkspaceBillingAggregateForUser("user-a", "workspace-a"),
      ).resolves.toMatchObject({
        requests30d: 17,
        totalCostMicroUsd30d: 4_250_000,
        workspaceId: "workspace-a",
      });

      expect(db.transaction).toHaveBeenCalledTimes(1);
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

  it.each(["developer", "member", "viewer", "unknown"])(
    "denies persisted %s non-enumerably before querying usage",
    async (role) => {
      harness.selectResults = [
        [
          {
            id: "workspace-a",
            monthlyBudgetMicroUsd: 1,
            name: "Workspace A",
            userId: "owner-a",
          },
        ],
        [{ role }],
      ];

      await expect(
        getWorkspaceBillingAggregateForUser("user-a", "workspace-a"),
      ).resolves.toEqual({ error: "not_found" });
      expect(
        harness.selections.filter((selection) => selection.from === usageEvent),
      ).toHaveLength(0);
    },
  );

  it("denies billing while its feature flag is disabled", async () => {
    vi.stubEnv("WORKSPACE_DEVELOPER_BILLING_ROLES_ENABLED", "false");
    harness.selectResults = [
      [
        {
          id: "workspace-a",
          monthlyBudgetMicroUsd: 1,
          name: "Workspace A",
          userId: "owner-a",
        },
      ],
      [{ role: "billing" }],
    ];

    await expect(
      getWorkspaceBillingAggregateForUser("user-a", "workspace-a"),
    ).resolves.toEqual({ error: "not_found" });
  });

  it.each([
    ["missing workspace", []],
    [
      "missing membership",
      [
        {
          id: "workspace-a",
          monthlyBudgetMicroUsd: 1,
          name: "Workspace A",
          userId: "owner-a",
        },
      ],
    ],
  ] as const)("denies %s without querying usage", async (_label, firstRows) => {
    harness.selectResults = [Array.from(firstRows), []];

    await expect(
      getWorkspaceBillingAggregateForUser("outsider-a", "workspace-a"),
    ).resolves.toEqual({ error: "not_found" });
    expect(
      harness.selections.filter((selection) => selection.from === usageEvent),
    ).toHaveLength(0);
  });

  it("queries only non-BYOK current-ledger usage in the selected Workspace", async () => {
    queueSuccessfulRead("billing");
    await getWorkspaceBillingAggregateForUser("billing-a", "workspace-a");

    const usageRead = harness.selections.find(
      (selection) => selection.from === usageEvent,
    );
    const query = new PgDialect().sqlToQuery(usageRead?.where as never);
    expect(query.sql).toContain('"usage_event"."workspace_id" =');
    expect(query.sql).toContain('"usage_event"."is_byok" =');
    expect(query.sql).toContain('"usage_event"."created_at" >=');
    expect(query.sql).not.toContain('"usage_event"."user_id" =');
    expect(query.params).toContain("workspace-a");
    expect(query.params).not.toContain("workspace-b");
    expect(query.params).toContain(false);
    expect(query.params).toContain("2026-08-28T12:00:00.000Z");
  });

  it("returns only approved aggregate and Workspace display/budget fields", async () => {
    queueSuccessfulRead("billing");
    const result = await getWorkspaceBillingAggregateForUser(
      "billing-a",
      "workspace-a",
    );

    expect(result).toEqual({
      monthlyBudgetMicroUsd: 25_000_000,
      requests30d: 17,
      totalCostMicroUsd30d: 4_250_000,
      totalTokens30d: 91_000,
      unknownCostRequests: 2,
      workspaceId: "workspace-a",
      workspaceName: "Finance-safe workspace",
    });
    const propertyNames = allPropertyNames(result);
    for (const forbidden of [
      /key/i,
      /byok/i,
      /card/i,
      /customer/i,
      /payment.?method/i,
      /secret/i,
      /wallet/i,
    ]) {
      expect(propertyNames, forbidden.source).not.toEqual(
        expect.arrayContaining([expect.stringMatching(forbidden)]),
      );
    }
  });
});
