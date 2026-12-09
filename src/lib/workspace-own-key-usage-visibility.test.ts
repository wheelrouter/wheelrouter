import { PgDialect } from "drizzle-orm/pg-core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { usageEvent } from "#/db/schema";

type Row = Record<string, unknown>;

const harness = vi.hoisted(() => ({
  locks: [] as Array<{ mode: string; of: Array<unknown> | undefined }>,
  selectResults: [] as Array<Array<Row>>,
  selections: [] as Array<{ from: unknown; where: unknown }>,
  session: { user: { id: "developer-user" } } as unknown,
}));

function selectChain() {
  const observation = {
    from: undefined as unknown,
    where: undefined as unknown,
  };
  const result = harness.selectResults.shift() ?? [];
  const query = {
    for(mode: string, options?: { of?: Array<unknown> }) {
      harness.locks.push({ mode, of: options?.of });
      return query;
    },
    from(source: unknown) {
      observation.from = source;
      return query;
    },
    groupBy() {
      return query;
    },
    innerJoin() {
      return query;
    },
    leftJoin() {
      return query;
    },
    orderBy() {
      return query;
    },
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
  select: vi.fn(selectChain),
  transaction: vi.fn(
    async (callback: (executor: typeof tx) => unknown, _options?: unknown) =>
      callback(tx),
  ),
};

vi.mock("#/db", async (importOriginal) => ({
  ...(await importOriginal<typeof import("#/db")>()),
  db,
}));
vi.mock("#/lib/session.server", () => ({
  readCurrentSession: vi.fn(async () => harness.session),
}));

const { listApiKeyUsageForCurrentUser } = await import("#/lib/usage.server");

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-09-27T12:00:00.000Z"));
  vi.clearAllMocks();
  vi.stubEnv("WORKSPACE_DEVELOPER_BILLING_ROLES_ENABLED", "true");
  harness.locks = [];
  harness.selectResults = [];
  harness.selections = [];
  harness.session = { user: { id: "developer-user" } };
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

describe("Workspace own-key usage visibility", () => {
  it("keeps the legacy query unchanged while the feature flag is off", async () => {
    vi.stubEnv("WORKSPACE_DEVELOPER_BILLING_ROLES_ENABLED", "false");
    harness.selectResults = [[{ apiKeyId: "personal-key", requests: 1 }]];

    await expect(listApiKeyUsageForCurrentUser()).resolves.toEqual([
      { apiKeyId: "personal-key", requests: 1 },
    ]);

    expect(db.transaction).not.toHaveBeenCalled();
    expect(db.select).toHaveBeenCalledTimes(1);
    expect(tx.select).not.toHaveBeenCalled();
    const query = new PgDialect().sqlToQuery(
      harness.selections[0]?.where as never,
    );
    expect(query.sql).toContain('"usage_event"."user_id" =');
    expect(query.params).toContain("developer-user");
  });

  it("locks current membership and active own ordinary keys before reading usage", async () => {
    harness.selectResults = [
      [{ workspaceId: "workspace-a" }],
      [{ id: "workspace-a", ownerUserId: "workspace-owner" }],
      [{ role: "developer", workspaceId: "workspace-a" }],
      [
        {
          apiKeyId: "developer-own-key",
          workspaceId: "workspace-a",
        },
      ],
      [{ apiKeyId: "developer-own-key", requests: 3 }],
    ];

    await expect(listApiKeyUsageForCurrentUser()).resolves.toEqual([
      { apiKeyId: "developer-own-key", requests: 3 },
    ]);

    expect(db.transaction).toHaveBeenCalledTimes(1);
    expect(db.transaction).toHaveBeenCalledWith(expect.any(Function), {
      accessMode: "read only",
      isolationLevel: "repeatable read",
    });
    expect(harness.locks).toEqual([
      { mode: "share", of: undefined },
      { mode: "share", of: undefined },
      { mode: "share", of: undefined },
    ]);
    const keyQuery = new PgDialect().sqlToQuery(
      harness.selections[3]?.where as never,
    );
    expect(keyQuery.sql).toContain('"api_key"."creator_user_id" =');
    expect(keyQuery.sql).toContain('"api_key"."can_manage_keys" =');
    expect(keyQuery.sql).toContain('"api_key"."revoked_at" is null');
    expect(keyQuery.sql).toContain('"api_key"."disabled_at" is null');
    expect(keyQuery.sql).toContain('left("api_key"."name", 2) <>');
    expect(keyQuery.params).toContain("developer-user");
    expect(keyQuery.params).toContain(false);

    const usageQuery = new PgDialect().sqlToQuery(
      harness.selections[4]?.where as never,
    );
    expect(usageQuery.sql).toContain('"usage_event"."api_key_id" =');
    expect(usageQuery.sql).toContain('"usage_event"."workspace_id" =');
    expect(usageQuery.params).toContain("workspace-owner");
    expect(usageQuery.params).toContain("workspace-a");
    expect(usageQuery.params).toContain("developer-own-key");
    expect(harness.selections[4]?.from).toBe(usageEvent);
  });

  it.each(["billing", "member", "viewer", "unknown"])(
    "does not widen current usage for persisted %s rows",
    async (role) => {
      harness.selectResults = [
        [{ workspaceId: "workspace-a" }],
        [{ id: "workspace-a", ownerUserId: "workspace-owner" }],
        [{ role, workspaceId: "workspace-a" }],
        [],
      ];

      await expect(listApiKeyUsageForCurrentUser()).resolves.toEqual([]);
      const usageQuery = new PgDialect().sqlToQuery(
        harness.selections[3]?.where as never,
      );
      expect(usageQuery.sql).toContain('"usage_event"."user_id" =');
      expect(usageQuery.sql).not.toContain('"usage_event"."api_key_id" =');
      expect(usageQuery.params).not.toContain("candidate-key");
    },
  );

  it("fails closed before any usage read when the session is absent", async () => {
    harness.session = null;

    await expect(listApiKeyUsageForCurrentUser()).rejects.toMatchObject({
      status: 401,
    });
    expect(db.transaction).not.toHaveBeenCalled();
    expect(db.select).not.toHaveBeenCalled();
  });
});
