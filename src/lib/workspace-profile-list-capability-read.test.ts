import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type Row = Record<string, unknown>;
type Context = Record<string, Row | null>;
type Expression =
  | { args: Array<Expression | undefined>; op: "and" | "or" }
  | { column: string; op: "eq"; value: unknown }
  | { column: string; op: "inArray"; values: ReadonlyArray<unknown> };
type Ordering = { column: string; direction: "asc" };

const database = vi.hoisted(() => ({
  afterFirstQuery: undefined as (() => void) | undefined,
  insert: vi.fn(() => {
    throw new Error("Workspace profile listing must not create data");
  }),
  memberships: [] as Array<Row>,
  queryCount: 0,
  transactionOptions: [] as Array<unknown>,
  workspaces: [] as Array<Row>,
}));

vi.mock("drizzle-orm", () => {
  const sql = Object.assign(
    (strings: TemplateStringsArray) => ({ sql: strings.join("?") }),
    { join: vi.fn() },
  );

  return {
    and: (...args: Array<Expression | undefined>) => ({ args, op: "and" }),
    asc: (column: string): Ordering => ({ column, direction: "asc" }),
    count: () => ({ count: true }),
    eq: (column: string, value: unknown): Expression => ({
      column,
      op: "eq",
      value,
    }),
    gt: vi.fn(),
    inArray: (column: string, values: ReadonlyArray<unknown>): Expression => ({
      column,
      op: "inArray",
      values,
    }),
    isNull: vi.fn(),
    lt: vi.fn(),
    lte: vi.fn(),
    or: (...args: Array<Expression | undefined>) => ({ args, op: "or" }),
    sql,
  };
});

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
  user: table("user"),
  workspace: table("workspace"),
  workspaceInvite: table("workspaceInvite"),
  workspaceInviteAuditEvent: table("workspaceInviteAuditEvent"),
  workspaceInviteOutbox: table("workspaceInviteOutbox"),
  workspaceMember: table("workspaceMember"),
}));

function readColumn(context: Context, column: string): unknown {
  const separator = column.indexOf(".");
  const tableName = column.slice(0, separator);
  const field = column.slice(separator + 1);
  return context[tableName]?.[field];
}

function matches(context: Context, expression: Expression | undefined): boolean {
  if (!expression) return true;
  if (expression.op === "and") {
    return expression.args.every((part) => matches(context, part));
  }
  if (expression.op === "or") {
    return expression.args.some((part) => matches(context, part));
  }
  if (expression.op === "eq") {
    const right =
      typeof expression.value === "string" &&
      /^(workspace|workspaceMember)\./.test(expression.value)
        ? readColumn(context, expression.value)
        : expression.value;
    return readColumn(context, expression.column) === right;
  }
  const membershipExpression = expression as Extract<
    Expression,
    { op: "inArray" }
  >;
  return membershipExpression.values.includes(
    readColumn(context, membershipExpression.column),
  );
}

function compareValues(left: unknown, right: unknown): number {
  const normalizedLeft = left instanceof Date ? left.getTime() : String(left);
  const normalizedRight = right instanceof Date ? right.getTime() : String(right);
  return normalizedLeft < normalizedRight ? -1 : normalizedLeft > normalizedRight ? 1 : 0;
}

function createExecutor(snapshot: {
  memberships: Array<Row>;
  workspaces: Array<Row>;
}) {
  return {
    select: vi.fn((projection: Record<string, unknown> = {}) => {
      let joinExpression: Expression | undefined;
      let limit: number | undefined;
      let offset = 0;
      let orderings: Array<Ordering> = [];
      let source = "";
      let whereExpression: Expression | undefined;

      const execute = () => {
        if (source !== "workspace") {
          throw new Error(`Unexpected profile-list source: ${source}`);
        }

        let contexts: Array<Context> = snapshot.workspaces.flatMap<Context>(
          (workspace) => {
            const joined = snapshot.memberships
              .map((workspaceMember) => ({ workspace, workspaceMember }))
              .filter((context) => matches(context, joinExpression));
            return joined.length > 0
              ? joined
              : [{ workspace, workspaceMember: null }];
          },
        );
        contexts = contexts.filter((context) =>
          matches(context, whereExpression),
        );

        const isCount = Object.values(projection).some(
          (value) =>
            typeof value === "object" && value !== null && "count" in value,
        );
        const result = isCount
          ? [{ value: contexts.length }]
          : [...contexts]
              .sort((left, right) => {
                for (const ordering of orderings) {
                  const comparison = compareValues(
                    readColumn(left, ordering.column),
                    readColumn(right, ordering.column),
                  );
                  if (comparison !== 0) return comparison;
                }
                return 0;
              })
              .slice(offset, limit === undefined ? undefined : offset + limit)
              .map((context) =>
                Object.fromEntries(
                  Object.entries(projection).map(([key, column]) => [
                    key,
                    readColumn(context, String(column)),
                  ]),
                ),
              );

        database.queryCount += 1;
        if (database.queryCount === 1) database.afterFirstQuery?.();
        return result;
      };

      const query = {
        from(value: { __table: string }) {
          source = value.__table;
          return query;
        },
        leftJoin(_table: unknown, expression: Expression) {
          joinExpression = expression;
          return query;
        },
        limit(value: number) {
          limit = value;
          return query;
        },
        offset(value: number) {
          offset = value;
          return query;
        },
        orderBy(...values: Array<Ordering>) {
          orderings = values;
          return query;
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
        where(expression: Expression) {
          whereExpression = expression;
          return query;
        },
      };

      return query;
    }),
  };
}

const directExecutor = createExecutor({
  get memberships() {
    return database.memberships;
  },
  get workspaces() {
    return database.workspaces;
  },
});
const db = {
  insert: database.insert,
  select: directExecutor.select,
  transaction: vi.fn(
    async (
      callback: (executor: ReturnType<typeof createExecutor>) => unknown,
      options?: unknown,
    ) => {
      database.transactionOptions.push(options);
      const snapshot = {
        memberships: [...database.memberships],
        workspaces: [...database.workspaces],
      };
      return callback(createExecutor(snapshot));
    },
  ),
};

vi.doMock("#/db", () => ({ db }));

const { listOpenRouterWorkspaceProfilesForUser } =
  await import("#/lib/workspaces.server");

const originalFlag = process.env.WORKSPACE_DEVELOPER_BILLING_ROLES_ENABLED;
const createdAt = new Date("2026-09-27T01:00:00.000Z");

function workspaceRow(
  id: string,
  ownerId: string,
  overrides: Row = {},
): Row {
  const row: Row = {
    createdAt,
    createdBy: ownerId,
    description: `${id} description`,
    id,
    name: `${id} name`,
    slug: `${id}-slug`,
    updatedAt: null,
    userId: ownerId,
    ...overrides,
  };
  Object.defineProperty(row, "monthlyBudgetMicroUsd", {
    enumerable: true,
    get() {
      throw new Error(`Sensitive Workspace fields must not be selected: ${id}`);
    },
  });
  return row;
}

function membership(workspaceId: string, role: string, userId = "actor") {
  return { role, userId, workspaceId };
}

function profile(id: string, ownerId: string, created = createdAt) {
  return {
    created_at: created.toISOString(),
    created_by: ownerId,
    description: `${id} description`,
    id,
    name: `${id} name`,
    slug: `${id}-slug`,
    updated_at: null,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  database.afterFirstQuery = undefined;
  database.memberships = [];
  database.queryCount = 0;
  database.transactionOptions = [];
  database.workspaces = [];
});

afterEach(() => {
  if (originalFlag === undefined) {
    delete process.env.WORKSPACE_DEVELOPER_BILLING_ROLES_ENABLED;
  } else {
    process.env.WORKSPACE_DEVELOPER_BILLING_ROLES_ENABLED = originalFlag;
  }
});

describe("listOpenRouterWorkspaceProfilesForUser", () => {
  it("lists only narrow profiles for owners and flag-enabled persisted developer and billing memberships", async () => {
    process.env.WORKSPACE_DEVELOPER_BILLING_ROLES_ENABLED = "true";
    database.workspaces = [
      workspaceRow("workspace-z", "actor", {
        createdAt: new Date("2026-09-27T02:00:00.000Z"),
      }),
      workspaceRow("workspace-b", "billing-owner"),
      workspaceRow("workspace-hidden-removed", "other-owner"),
      workspaceRow("workspace-hidden-unknown", "other-owner"),
      workspaceRow("workspace-hidden-fake-owner", "other-owner"),
      workspaceRow("workspace-a", "developer-owner"),
    ];
    database.memberships = [
      membership("workspace-a", "developer"),
      membership("workspace-b", "billing"),
      membership("workspace-hidden-unknown", "support"),
      membership("workspace-hidden-fake-owner", "owner"),
    ];

    await expect(
      listOpenRouterWorkspaceProfilesForUser("actor", {
        limit: 2,
        offset: 1,
      }),
    ).resolves.toEqual({
      data: [
        profile("workspace-b", "billing-owner"),
        profile(
          "workspace-z",
          "actor",
          new Date("2026-09-27T02:00:00.000Z"),
        ),
      ],
      has_more: false,
      limit: 2,
      offset: 1,
      total_count: 3,
    });
  });

  it("uses one eligibility snapshot for count and data", async () => {
    process.env.WORKSPACE_DEVELOPER_BILLING_ROLES_ENABLED = "true";
    database.workspaces = [
      workspaceRow("workspace-a", "owner-a"),
      workspaceRow("workspace-b", "owner-b"),
    ];
    database.memberships = [
      membership("workspace-a", "developer"),
      membership("workspace-b", "billing"),
    ];
    database.afterFirstQuery = () => {
      database.memberships = [];
    };

    await expect(
      listOpenRouterWorkspaceProfilesForUser("actor"),
    ).resolves.toEqual({
      data: [
        profile("workspace-a", "owner-a"),
        profile("workspace-b", "owner-b"),
      ],
      has_more: false,
      limit: 50,
      offset: 0,
      total_count: 2,
    });
    expect(database.transactionOptions).toEqual([
      { accessMode: "read only", isolationLevel: "repeatable read" },
    ]);
  });

  it("fails closed for developer and billing by default while retaining legacy owner and member visibility", async () => {
    delete process.env.WORKSPACE_DEVELOPER_BILLING_ROLES_ENABLED;
    database.workspaces = [
      workspaceRow("workspace-owner", "actor"),
      workspaceRow("workspace-admin", "owner-admin"),
      workspaceRow("workspace-member", "owner-member"),
      workspaceRow("workspace-viewer", "owner-viewer"),
      workspaceRow("workspace-developer", "owner-developer"),
      workspaceRow("workspace-billing", "owner-billing"),
    ];
    database.memberships = [
      membership("workspace-admin", "admin"),
      membership("workspace-member", "member"),
      membership("workspace-viewer", "viewer"),
      membership("workspace-developer", "developer"),
      membership("workspace-billing", "billing"),
    ];

    const result = await listOpenRouterWorkspaceProfilesForUser("actor");

    expect(result.data.map((entry) => entry.id)).toEqual([
      "workspace-admin",
      "workspace-member",
      "workspace-owner",
      "workspace-viewer",
    ]);
    expect(result.total_count).toBe(4);
    expect(db.select).not.toHaveBeenCalled();
    expect(database.insert).not.toHaveBeenCalled();
  });
});
