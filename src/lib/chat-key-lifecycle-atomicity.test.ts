import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const tables = vi.hoisted(() => {
  const table = (name: string) =>
    new Proxy(
      { __name: name },
      {
        get(target, key) {
          if (key === "__name") return target.__name;
          return `${name}.${String(key)}`;
        },
      },
    );

  return {
    apiKey: table("apiKey"),
    apiKeyAuditEvent: table("apiKeyAuditEvent"),
    workspace: table("workspace"),
    workspaceMember: table("workspaceMember"),
  };
});

type Row = Record<string, unknown>;

const harness = vi.hoisted(() => ({
  apiKeyInsertResults: [] as Array<Array<Row>>,
  apiKeySelectResults: [] as Array<Array<Row>>,
  apiKeyUpdateResults: [] as Array<Array<Row>>,
  auditError: undefined as unknown,
  insertValues: [] as Array<{
    table: string;
    values: Row | Array<Row>;
  }>,
  operations: [] as Array<string>,
  resolveWorkspaceCapabilityRoleForUser: vi.fn(),
  resolveWorkspaceRoleForUser: vi.fn(),
  transactionCommits: 0,
  transactionDepth: 0,
  transactionRollbacks: 0,
  updateReturning: [] as Array<unknown>,
  workspaceMemberSelectResults: [] as Array<Array<Row>>,
  workspaceSelectResults: [] as Array<Array<Row>>,
}));

const cryptoCalls = vi.hoisted(() => ({
  createHmac: vi.fn(),
}));

function tableName(table: unknown) {
  return (table as { __name?: string }).__name ?? "unknown";
}

function selectChain() {
  let source = "unknown";
  let execution: Promise<Array<Row>> | undefined;
  const result = () => {
    if (source === "workspace")
      return (
        harness.workspaceSelectResults.shift() ?? [
          { id: "workspace-1", userId: "user-1" },
        ]
      );
    if (source === "workspaceMember")
      return harness.workspaceMemberSelectResults.shift() ?? [];
    if (source === "apiKey") return harness.apiKeySelectResults.shift() ?? [];
    return [];
  };
  const execute = () => (execution ??= Promise.resolve(result()));
  const chain = {
    for: vi.fn((mode: string) => {
      harness.operations.push(`select:${source}:lock:${mode}`);
      return chain;
    }),
    from: vi.fn((table: unknown) => {
      source = tableName(table);
      harness.operations.push(
        `select:${source}:${harness.transactionDepth ? "tx" : "outside"}`,
      );
      return chain;
    }),
    limit: vi.fn(() => chain),
    orderBy: vi.fn(() => chain),
    then: (
      resolve: (rows: Array<Row>) => unknown,
      reject: (reason: unknown) => unknown,
    ) => execute().then(resolve, reject),
    where: vi.fn(() => chain),
  };
  return chain;
}

function updateChain(table: unknown) {
  const source = tableName(table);
  let execution: Promise<Array<Row>> | undefined;
  const execute = () =>
    (execution ??= Promise.resolve(
      source === "apiKey" ? (harness.apiKeyUpdateResults.shift() ?? []) : [],
    ));
  const chain = {
    returning: vi.fn((projection?: unknown) => {
      harness.updateReturning.push(projection);
      harness.operations.push(`update:${source}:returning`);
      return execute();
    }),
    set: vi.fn(() => chain),
    then: (
      resolve: (rows: Array<Row>) => unknown,
      reject: (reason: unknown) => unknown,
    ) => execute().then(resolve, reject),
    where: vi.fn(() => {
      harness.operations.push(
        `update:${source}:${harness.transactionDepth ? "tx" : "outside"}`,
      );
      return chain;
    }),
  };
  return chain;
}

function insertChain(table: unknown) {
  const source = tableName(table);
  let execution: Promise<Array<Row>> | undefined;
  const execute = () => {
    if (!execution) {
      const error =
        source === "apiKeyAuditEvent" ? harness.auditError : undefined;
      execution = error
        ? Promise.reject(error)
        : Promise.resolve(
            source === "apiKey"
              ? (harness.apiKeyInsertResults.shift() ?? [])
              : [],
          );
    }
    return execution;
  };
  const chain = {
    onConflictDoNothing: vi.fn(() => chain),
    returning: vi.fn(() => execute()),
    then: (
      resolve: (rows: Array<Row>) => unknown,
      reject: (reason: unknown) => unknown,
    ) => execute().then(resolve, reject),
    values: vi.fn((values: Row | Array<Row>) => {
      harness.insertValues.push({ table: source, values });
      harness.operations.push(
        `insert:${source}:${harness.transactionDepth ? "tx" : "outside"}`,
      );
      return chain;
    }),
  };
  return chain;
}

const db = {
  insert: vi.fn((table: unknown) => insertChain(table)),
  select: vi.fn(() => selectChain()),
  transaction: vi.fn(async (callback: (tx: typeof db) => unknown) => {
    harness.operations.push("transaction:start");
    harness.transactionDepth += 1;
    try {
      const result = await callback(db);
      harness.transactionCommits += 1;
      harness.operations.push("transaction:commit");
      return result;
    } catch (error) {
      harness.transactionRollbacks += 1;
      harness.operations.push("transaction:rollback");
      throw error;
    } finally {
      harness.transactionDepth -= 1;
    }
  }),
  update: vi.fn((table: unknown) => updateChain(table)),
};

vi.mock("#/db", () => ({ db }));
vi.mock("#/db/schema", () => tables);
vi.mock("node:crypto", async (importOriginal) => {
  const actual = await importOriginal<typeof import("node:crypto")>();
  return {
    ...actual,
    createHmac: (...args: Parameters<typeof actual.createHmac>) => {
      cryptoCalls.createHmac(...args);
      return actual.createHmac(...args);
    },
  };
});
vi.mock("#/lib/session.server", () => ({
  readCurrentSession: vi.fn(async () => ({ user: { id: "user-1" } })),
}));
vi.mock("#/lib/workspaces.server", () => ({
  ensureDefaultWorkspaceForUser: vi.fn(async () => ({ id: "workspace-1" })),
  resolveWorkspaceCapabilityRoleForUser:
    harness.resolveWorkspaceCapabilityRoleForUser,
  resolveWorkspaceRoleForUser: harness.resolveWorkspaceRoleForUser,
}));

const {
  deriveFirstPartyChatKey,
  deriveFirstPartyChatKeyHashForUser,
  ensureFirstPartyChatKeyForCurrentUser,
} = await import("#/lib/chat-key.server");

const originalSecret = process.env.BETTER_AUTH_SECRET;
const originalDeveloperBillingFlag =
  process.env.WORKSPACE_DEVELOPER_BILLING_ROLES_ENABLED;
const testSecret = "fixture-chat-signing-secret";

function auditRows(): Array<Row> {
  return harness.insertValues
    .filter(({ table }) => table === "apiKeyAuditEvent")
    .flatMap(({ values }) => (Array.isArray(values) ? values : [values]));
}

beforeEach(() => {
  vi.clearAllMocks();
  process.env.BETTER_AUTH_SECRET = testSecret;
  harness.apiKeyInsertResults = [];
  harness.apiKeySelectResults = [];
  harness.apiKeyUpdateResults = [];
  harness.auditError = undefined;
  harness.insertValues = [];
  harness.operations = [];
  harness.transactionCommits = 0;
  harness.transactionDepth = 0;
  harness.transactionRollbacks = 0;
  harness.updateReturning = [];
  harness.workspaceMemberSelectResults = [];
  harness.workspaceSelectResults = [];
  harness.resolveWorkspaceCapabilityRoleForUser.mockResolvedValue({
    role: "owner",
    workspaceId: "workspace-1",
  });
  harness.resolveWorkspaceRoleForUser.mockResolvedValue({
    role: "owner",
    workspaceId: "workspace-1",
  });
});

afterEach(() => {
  if (originalSecret === undefined) delete process.env.BETTER_AUTH_SECRET;
  else process.env.BETTER_AUTH_SECRET = originalSecret;
  if (originalDeveloperBillingFlag === undefined) {
    delete process.env.WORKSPACE_DEVELOPER_BILLING_ROLES_ENABLED;
  } else {
    process.env.WORKSPACE_DEVELOPER_BILLING_ROLES_ENABLED =
      originalDeveloperBillingFlag;
  }
});

describe("atomic first-party Chat key lifecycle", () => {
  it("uses the dedicated resolver so an enabled developer reaches the locked raw-role check", async () => {
    process.env.WORKSPACE_DEVELOPER_BILLING_ROLES_ENABLED = "true";
    harness.resolveWorkspaceCapabilityRoleForUser.mockResolvedValue({
      role: "developer",
      workspaceId: "workspace-1",
    });
    harness.resolveWorkspaceRoleForUser.mockRejectedValue(
      new Error("legacy Workspace resolver must not gate first-party Chat"),
    );
    harness.workspaceSelectResults = [
      [{ id: "workspace-1", userId: "owner-1" }],
    ];
    harness.workspaceMemberSelectResults = [[{ role: "developer" }]];
    harness.apiKeySelectResults = [[], [{ id: "key-developer" }]];
    harness.apiKeyUpdateResults = [[]];
    harness.apiKeyInsertResults = [[{ id: "key-developer" }]];

    await expect(
      ensureFirstPartyChatKeyForCurrentUser("workspace-1"),
    ).resolves.toMatchObject({
      id: "key-developer",
      workspaceId: "workspace-1",
    });

    expect(harness.resolveWorkspaceCapabilityRoleForUser).toHaveBeenCalledWith(
      "user-1",
      "workspace-1",
    );
    expect(harness.resolveWorkspaceRoleForUser).not.toHaveBeenCalled();
    expect(
      harness.insertValues.filter(({ table }) => table === "apiKey"),
    ).toHaveLength(1);
    expect(auditRows()).toHaveLength(1);
  });

  it.each([
    {
      label: "billing",
      resolved: { role: "billing", workspaceId: "workspace-1" },
      flag: "true",
      useLegacyResolver: false,
      lockedMembership: [{ role: "billing" }],
    },
    {
      label: "default-off developer",
      resolved: null,
      flag: undefined,
      useLegacyResolver: true,
      lockedMembership: undefined,
    },
    {
      label: "missing membership",
      resolved: null,
      flag: "true",
      useLegacyResolver: false,
      lockedMembership: undefined,
    },
    {
      label: "unknown role",
      resolved: null,
      flag: "true",
      useLegacyResolver: false,
      lockedMembership: undefined,
    },
  ])(
    "rejects $label before secret derivation or lifecycle side effects",
    async ({ flag, lockedMembership, resolved, useLegacyResolver }) => {
      if (flag === undefined) {
        delete process.env.WORKSPACE_DEVELOPER_BILLING_ROLES_ENABLED;
      } else {
        process.env.WORKSPACE_DEVELOPER_BILLING_ROLES_ENABLED = flag;
      }
      harness.resolveWorkspaceCapabilityRoleForUser.mockResolvedValue(resolved);
      harness.resolveWorkspaceRoleForUser.mockResolvedValue(null);
      if (lockedMembership) {
        harness.workspaceSelectResults = [
          [{ id: "workspace-1", userId: "owner-1" }],
        ];
        harness.workspaceMemberSelectResults = [lockedMembership];
      }

      await expect(
        ensureFirstPartyChatKeyForCurrentUser("workspace-1"),
      ).rejects.toMatchObject({ status: 404 });

      expect(harness.resolveWorkspaceRoleForUser).toHaveBeenCalledTimes(
        useLegacyResolver ? 1 : 0,
      );
      expect(
        harness.resolveWorkspaceCapabilityRoleForUser,
      ).toHaveBeenCalledTimes(useLegacyResolver ? 0 : 1);
      expect(cryptoCalls.createHmac).not.toHaveBeenCalled();
      expect(db.transaction).toHaveBeenCalledTimes(lockedMembership ? 1 : 0);
      expect(db.update).not.toHaveBeenCalled();
      expect(db.insert).not.toHaveBeenCalled();
      expect(auditRows()).toEqual([]);
    },
  );

  it.each([
    { label: "removed", lockedMembership: [] },
    { label: "demoted to billing", lockedMembership: [{ role: "billing" }] },
  ])(
    "rejects a developer $label under lock without key mutation or audit",
    async ({ lockedMembership }) => {
      process.env.WORKSPACE_DEVELOPER_BILLING_ROLES_ENABLED = "true";
      harness.resolveWorkspaceCapabilityRoleForUser.mockResolvedValue({
        role: "developer",
        workspaceId: "workspace-1",
      });
      harness.resolveWorkspaceRoleForUser.mockRejectedValue(
        new Error("legacy Workspace resolver must not gate first-party Chat"),
      );
      harness.workspaceSelectResults = [
        [{ id: "workspace-1", userId: "owner-1" }],
      ];
      harness.workspaceMemberSelectResults = [lockedMembership];

      await expect(
        ensureFirstPartyChatKeyForCurrentUser("workspace-1"),
      ).rejects.toMatchObject({ status: 404 });

      expect(harness.resolveWorkspaceRoleForUser).not.toHaveBeenCalled();
      expect(db.update).not.toHaveBeenCalled();
      expect(db.insert).not.toHaveBeenCalled();
      expect(auditRows()).toEqual([]);
      expect(harness.transactionRollbacks).toBe(1);
    },
  );

  it("returns an existing exact key without writes or audit events", async () => {
    const keyHash = deriveFirstPartyChatKeyHashForUser("user-1", "workspace-1");
    harness.apiKeySelectResults = [[{ id: "key-current", keyHash }]];

    await expect(
      ensureFirstPartyChatKeyForCurrentUser("workspace-1"),
    ).resolves.toMatchObject({ id: "key-current", workspaceId: "workspace-1" });

    expect(db.update).not.toHaveBeenCalled();
    expect(db.insert).not.toHaveBeenCalled();
    expect(auditRows()).toEqual([]);
  });

  it("rechecks persisted inference capability after locking the workspace", async () => {
    harness.workspaceSelectResults = [
      [{ id: "workspace-1", userId: "owner-1" }],
    ];
    harness.workspaceMemberSelectResults = [[]];

    await expect(
      ensureFirstPartyChatKeyForCurrentUser("workspace-1"),
    ).rejects.toMatchObject({ status: 404 });

    expect(db.update).not.toHaveBeenCalled();
    expect(db.insert).not.toHaveBeenCalled();
    expect(harness.transactionRollbacks).toBe(1);
  });

  it("revokes a stale duplicate even when the deterministic key already exists", async () => {
    const keyHash = deriveFirstPartyChatKeyHashForUser("user-1", "workspace-1");
    harness.apiKeySelectResults = [
      [
        { id: "key-current", keyHash },
        { id: "key-stale", keyHash: "stale-hash" },
      ],
    ];
    harness.apiKeyUpdateResults = [[{ id: "key-stale" }]];

    await expect(
      ensureFirstPartyChatKeyForCurrentUser("workspace-1"),
    ).resolves.toMatchObject({ id: "key-current" });

    expect(
      auditRows().map(({ action, targetApiKeyId }) => ({
        action,
        targetApiKeyId,
      })),
    ).toEqual([{ action: "revoke", targetApiKeyId: "key-stale" }]);
    expect(
      harness.insertValues.filter(({ table }) => table === "apiKey"),
    ).toEqual([]);
  });

  it("locks the workspace and atomically audits the exact revoked and created key IDs", async () => {
    harness.apiKeySelectResults = [[], [{ id: "key-created" }]];
    harness.apiKeyUpdateResults = [
      [{ id: "key-stale-a" }, { id: "key-stale-b" }],
    ];
    harness.apiKeyInsertResults = [[{ id: "key-created" }]];

    await expect(
      ensureFirstPartyChatKeyForCurrentUser("workspace-1"),
    ).resolves.toMatchObject({ id: "key-created", workspaceId: "workspace-1" });

    expect(db.transaction).toHaveBeenCalledTimes(1);
    expect(harness.operations).toContain("select:workspace:lock:update");
    expect(harness.operations).toContain("update:apiKey:returning");
    expect(harness.updateReturning).toHaveLength(1);
    expect(
      harness.operations.filter(
        (operation) =>
          operation.startsWith("update:apiKey:") ||
          operation.startsWith("insert:apiKey:"),
      ),
    ).toEqual(expect.arrayContaining(["update:apiKey:tx", "insert:apiKey:tx"]));

    const audits = auditRows();
    expect(
      audits.map(({ action, targetApiKeyId }) => ({ action, targetApiKeyId })),
    ).toEqual(
      expect.arrayContaining([
        { action: "revoke", targetApiKeyId: "key-stale-a" },
        { action: "revoke", targetApiKeyId: "key-stale-b" },
        { action: "create", targetApiKeyId: "key-created" },
      ]),
    );
    expect(audits).toHaveLength(3);
    expect(audits.every(({ userId }) => userId === "user-1")).toBe(true);

    const serializedAudits = JSON.stringify(audits);
    const plaintext = deriveFirstPartyChatKey(
      "user-1",
      "workspace-1",
      testSecret,
    );
    const keyHash = deriveFirstPartyChatKeyHashForUser("user-1", "workspace-1");
    expect(serializedAudits).not.toContain(testSecret);
    expect(serializedAudits).not.toContain(plaintext);
    expect(serializedAudits).not.toContain(keyHash);
    expect(serializedAudits).not.toMatch(/keyHash|plaintextKey/i);
    expect(harness.transactionCommits).toBe(1);
    expect(harness.transactionRollbacks).toBe(0);
  });

  it("rejects an audit failure so the lifecycle transaction can roll back", async () => {
    const auditFailure = new Error("chat lifecycle audit failed");
    harness.apiKeySelectResults = [[], [{ id: "key-created" }]];
    harness.apiKeyUpdateResults = [[{ id: "key-stale" }]];
    harness.apiKeyInsertResults = [[{ id: "key-created" }]];
    harness.auditError = auditFailure;
    const fulfilled = vi.fn();

    await ensureFirstPartyChatKeyForCurrentUser("workspace-1").then(
      fulfilled,
      (error) => expect(error).toBe(auditFailure),
    );

    expect(fulfilled).not.toHaveBeenCalled();
    expect(harness.transactionCommits).toBe(0);
    expect(harness.transactionRollbacks).toBe(1);
  });

  it("resolves an insert conflict without emitting a duplicate create audit", async () => {
    harness.apiKeySelectResults = [[], [{ id: "key-concurrent-winner" }]];
    harness.apiKeyUpdateResults = [[]];
    harness.apiKeyInsertResults = [[]];

    await expect(
      ensureFirstPartyChatKeyForCurrentUser("workspace-1"),
    ).resolves.toMatchObject({
      id: "key-concurrent-winner",
      workspaceId: "workspace-1",
    });

    expect(db.transaction).toHaveBeenCalledTimes(1);
    expect(auditRows().filter(({ action }) => action === "create")).toEqual([]);
    expect(harness.transactionCommits).toBe(1);
  });
});
