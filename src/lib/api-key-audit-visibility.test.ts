import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type Row = Record<string, unknown>;
type Expression =
  | { args: Array<Expression | undefined>; op: "and" | "or" }
  | { column: string; op: "eq"; value: unknown }
  | { column: string; op: "inArray"; values: Array<unknown> }
  | { column: string; op: "isNull" };

const database = vi.hoisted(() => ({
  apiKeys: [] as Array<Row>,
  auditEvents: [] as Array<Row>,
}));

const resolveWorkspaceRoleForUser = vi.hoisted(() => vi.fn());

vi.mock("drizzle-orm", () => ({
  and: (...args: Array<Expression | undefined>) => ({ args, op: "and" }),
  count: () => ({ count: true }),
  desc: (column: string) => ({ column, descending: true }),
  eq: (column: string, value: unknown) => ({ column, op: "eq", value }),
  inArray: (column: string, values: Array<unknown>) => ({
    column,
    op: "inArray",
    values,
  }),
  isNull: (column: string) => ({ column, op: "isNull" }),
  or: (...args: Array<Expression | undefined>) => ({ args, op: "or" }),
  sql: (_strings: TemplateStringsArray, ...columns: string[]) => ({ columns, op: "sqlOr" }),
}));

function table(name: string) {
  return new Proxy(
    { __table: name },
    {
      get(target, key) {
        return key === "__table" ? target.__table : `${name}.${String(key)}`;
      },
    },
  );
}

vi.mock("#/db/schema", () => ({
  apiKey: table("apiKey"),
  apiKeyAuditEvent: table("apiKeyAuditEvent"),
  apiKeyAuthCode: table("apiKeyAuthCode"),
  workspace: table("workspace"),
  workspaceMember: table("workspaceMember"),
}));

function readColumn(row: Row, column: string) {
  return row[column.slice(column.lastIndexOf(".") + 1)];
}

function matches(row: Row, expression: Expression | undefined): boolean {
  if (!expression) return true;

  if (expression.op === "and") {
    return expression.args.every((part) => matches(row, part));
  }
  if (expression.op === "or") {
    return expression.args.some((part) => matches(row, part));
  }
  if (expression.op === "eq") {
    return readColumn(row, expression.column) === expression.value;
  }
  if (expression.op === "inArray") {
    return expression.values.includes(readColumn(row, expression.column));
  }
  if (expression.op === "isNull") {
    return readColumn(row, expression.column) === null;
  }
  throw new Error(`unsupported expression: ${expression.op}`);
}

function select(projection: Record<string, unknown>) {
  let source = "";
  let where: Expression | undefined;
  let limit: number | undefined;
  let offset = 0;
  let descendingColumn: string | undefined;

  const execute = () => {
    const sourceRows =
      source === "apiKey" ? database.apiKeys : database.auditEvents;
    let rows = sourceRows.filter((row) => matches(row, where));
    const countSelection = Object.values(projection).some(
      (value) =>
        typeof value === "object" && value !== null && "count" in value,
    );

    if (countSelection) return [{ value: rows.length }];

    if (descendingColumn) {
      const column = descendingColumn;
      rows = [...rows].sort((left, right) => {
        const leftValue = readColumn(left, column);
        const rightValue = readColumn(right, column);
        return Number(rightValue) - Number(leftValue);
      });
    }

    rows = rows.slice(offset, limit === undefined ? undefined : offset + limit);
    return rows.map((row) =>
      Object.fromEntries(
        Object.entries(projection).map(([key, column]) => [
          key,
          typeof column === "object" && column !== null && "columns" in column
            ? (column.columns as string[]).some(name => readColumn(row, name) === true)
            : readColumn(row, String(column)),
        ]),
      ),
    );
  };

  const chain = {
    from(value: { __table: string }) {
      source = value.__table;
      return chain;
    },
    leftJoin() {
      return chain;
    },
    limit(value: number) {
      limit = value;
      return chain;
    },
    offset(value: number) {
      offset = value;
      return chain;
    },
    orderBy(value: { column?: string }) {
      descendingColumn = value.column;
      return chain;
    },
    then<TResult1 = Array<Row>, TResult2 = never>(
      onfulfilled?:
        | ((value: Array<Row>) => TResult1 | PromiseLike<TResult1>)
        | null,
      onrejected?:
        | ((reason: unknown) => TResult2 | PromiseLike<TResult2>)
        | null,
    ) {
      return Promise.resolve(execute()).then(onfulfilled, onrejected);
    },
    where(value: Expression | undefined) {
      where = value;
      return chain;
    },
  };

  return chain;
}

vi.mock("#/db", () => ({
  db: { select: vi.fn(select) },
}));

vi.mock("#/lib/session.server", () => ({ readCurrentSession: vi.fn() }));
vi.mock("#/lib/workspaces.server", () => ({
  resolveWorkspaceCapabilityRoleForUser: resolveWorkspaceRoleForUser,
  resolveWorkspaceRoleForUser,
}));

const { listApiKeyAuditEventsPageForUser } =
  await import("#/lib/api-keys.server");

const originalRoleFlag = process.env.WORKSPACE_DEVELOPER_BILLING_ROLES_ENABLED;

function key(overrides: Row): Row {
  return {
    canManageKeys: false,
    creatorUserId: "user-1",
    id: "key-1",
    name: "Visible key",
    revokedAt: null,
    userId: "user-1",
    workspaceId: null,
    ...overrides,
  };
}

function event(id: string, targetApiKeyId: string, overrides: Row = {}): Row {
  return {
    action: "update",
    actorApiKeyId: null,
    createdAt: new Date("2026-09-27T00:00:00.000Z"),
    id,
    metadata: JSON.stringify({ event: id }),
    targetApiKeyId,
    userId: "user-1",
    ...overrides,
  };
}

function hiddenEvent(id: string, targetApiKeyId: string): Row {
  const row = event(id, targetApiKeyId);
  Object.defineProperty(row, "metadata", {
    enumerable: true,
    get() {
      throw new Error(`hidden audit metadata selected: ${id}`);
    },
  });
  return row;
}

function ids(
  page: Awaited<ReturnType<typeof listApiKeyAuditEventsPageForUser>>,
) {
  return page.data.map((row) => row.id);
}

beforeEach(() => {
  vi.clearAllMocks();
  database.apiKeys = [];
  database.auditEvents = [];
  process.env.WORKSPACE_DEVELOPER_BILLING_ROLES_ENABLED = "true";
});

afterEach(() => {
  if (originalRoleFlag === undefined) {
    delete process.env.WORKSPACE_DEVELOPER_BILLING_ROLES_ENABLED;
  } else {
    process.env.WORKSPACE_DEVELOPER_BILLING_ROLES_ENABLED = originalRoleFlag;
  }
});

describe("listApiKeyAuditEventsPageForUser visibility", () => {
  it("keeps personal, own ordinary Workspace, shared, and management targets visible when currently authorized", async () => {
    database.apiKeys = [
      key({ id: "personal" }),
      key({ id: "own", workspaceId: "workspace-1" }),
      key({
        creatorUserId: "user-2",
        id: "shared",
        workspaceId: "workspace-1",
      }),
      key({
        canManageKeys: true,
        id: "management",
        workspaceId: "workspace-1",
      }),
    ];
    database.auditEvents = [
      event("event-personal", "personal"),
      event("event-own", "own"),
      event("event-shared", "shared"),
      event("event-management", "management"),
    ];
    resolveWorkspaceRoleForUser.mockResolvedValue({ role: "owner" });

    const page = await listApiKeyAuditEventsPageForUser("user-1");

    expect(ids(page)).toEqual([
      "event-personal",
      "event-own",
      "event-shared",
      "event-management",
    ]);
    expect(page.data[0]?.metadata).toEqual({ event: "event-personal" });
    expect(resolveWorkspaceRoleForUser).toHaveBeenCalledWith(
      "user-1",
      "workspace-1",
    );
  });

  it("keeps authorized revoked-key audit history visible", async () => {
    database.apiKeys = [
      key({
        id: "revoked-shared",
        creatorUserId: "user-2",
        revokedAt: new Date("2026-09-27T00:30:00.000Z"),
        workspaceId: "workspace-1",
      }),
    ];
    database.auditEvents = [event("event-revoke", "revoked-shared")];
    resolveWorkspaceRoleForUser.mockResolvedValue({ role: "owner" });

    const page = await listApiKeyAuditEventsPageForUser("user-1");

    expect(ids(page)).toEqual(["event-revoke"]);
    expect(page.total).toBe(1);
  });

  it.each([
    { enabled: true, label: "member without the capability", role: "member" },
    { enabled: true, label: "billing", role: "billing" },
    { enabled: false, label: "disabled developer", role: "developer" },
    { enabled: true, label: "removed member", role: null },
    { enabled: true, label: "unknown role", role: "unexpected-role" },
  ])(
    "hides shared and management targets for a $label before selecting audit metadata",
    async ({ enabled, role }) => {
      process.env.WORKSPACE_DEVELOPER_BILLING_ROLES_ENABLED = String(enabled);
      database.apiKeys = [
        key({
          creatorUserId: "user-2",
          id: "shared",
          workspaceId: "workspace-1",
        }),
        key({
          canManageKeys: true,
          id: "management",
          workspaceId: "workspace-1",
        }),
      ];
      database.auditEvents = [
        hiddenEvent("event-shared", "shared"),
        hiddenEvent("event-management", "management"),
      ];
      resolveWorkspaceRoleForUser.mockResolvedValue(
        role === null ? null : { role },
      );

      await expect(listApiKeyAuditEventsPageForUser("user-1")).resolves.toEqual(
        {
          data: [],
          has_more: false,
          limit: 50,
          offset: 0,
          total: 0,
        },
      );
    },
  );

  it("lets a developer see only personal and own ordinary targets and hides another Workspace", async () => {
    database.apiKeys = [
      key({ id: "personal" }),
      key({ id: "own", workspaceId: "workspace-1" }),
      key({
        creatorUserId: "user-2",
        id: "shared",
        workspaceId: "workspace-1",
      }),
      key({
        canManageKeys: true,
        id: "management",
        workspaceId: "workspace-1",
      }),
      key({ id: "cross-workspace", workspaceId: "workspace-2" }),
    ];
    database.auditEvents = [
      event("event-personal", "personal"),
      event("event-own", "own"),
      hiddenEvent("event-shared", "shared"),
      hiddenEvent("event-management", "management"),
      hiddenEvent("event-cross-workspace", "cross-workspace"),
    ];
    resolveWorkspaceRoleForUser.mockImplementation(
      async (_userId: string, workspaceId: string) =>
        workspaceId === "workspace-1" ? { role: "developer" } : null,
    );

    const page = await listApiKeyAuditEventsPageForUser("user-1");

    expect(ids(page)).toEqual(["event-personal", "event-own"]);
    expect(page.total).toBe(2);
    expect(resolveWorkspaceRoleForUser).toHaveBeenCalledWith(
      "user-1",
      "workspace-2",
    );
  });

  it("redacts actorApiKeyId when the actor key is not visible", async () => {
    database.apiKeys = [
      key({ id: "target" }),
      key({ id: "visible-actor", workspaceId: "workspace-1" }),
      key({ id: "hidden-actor", workspaceId: "workspace-2" }),
    ];
    database.auditEvents = [
      event("event-hidden-actor", "target", {
        actorApiKeyId: "hidden-actor",
      }),
      event("event-visible-actor", "target", {
        actorApiKeyId: "visible-actor",
      }),
    ];
    resolveWorkspaceRoleForUser.mockImplementation(
      async (_userId: string, workspaceId: string) =>
        workspaceId === "workspace-1" ? { role: "owner" } : null,
    );

    const page = await listApiKeyAuditEventsPageForUser("user-1");

    expect(page.data).toEqual([
      expect.objectContaining({
        actorApiKeyId: null,
        id: "event-hidden-actor",
      }),
      expect.objectContaining({
        actorApiKeyId: "visible-actor",
        id: "event-visible-actor",
      }),
    ]);
  });

  it("computes pagination totals and has_more from visible target IDs only", async () => {
    database.apiKeys = [
      key({ id: "visible-1" }),
      key({ id: "visible-2" }),
      key({ id: "hidden", workspaceId: "workspace-2" }),
    ];
    database.auditEvents = [
      event("visible-event-1", "visible-1", {
        createdAt: new Date("2026-09-27T03:00:00.000Z"),
      }),
      hiddenEvent("hidden-event", "hidden"),
      event("visible-event-2", "visible-2", {
        createdAt: new Date("2026-09-27T01:00:00.000Z"),
      }),
    ];
    resolveWorkspaceRoleForUser.mockResolvedValue(null);

    const firstPage = await listApiKeyAuditEventsPageForUser("user-1", {
      limit: 1,
    });
    const secondPage = await listApiKeyAuditEventsPageForUser("user-1", {
      limit: 1,
      offset: 1,
    });

    expect(firstPage).toMatchObject({
      has_more: true,
      limit: 1,
      offset: 0,
      total: 2,
    });
    expect(ids(firstPage)).toEqual(["visible-event-1"]);
    expect(secondPage).toMatchObject({
      has_more: false,
      limit: 1,
      offset: 1,
      total: 2,
    });
    expect(ids(secondPage)).toEqual(["visible-event-2"]);
  });
});
