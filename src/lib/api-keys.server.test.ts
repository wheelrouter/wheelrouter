import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const cryptoSpies = vi.hoisted(() => ({
  randomBytes: vi.fn(),
}));

vi.mock("node:crypto", async (importOriginal) => {
  const actual = await importOriginal<typeof import("node:crypto")>();

  return {
    ...actual,
    randomBytes(size: number) {
      cryptoSpies.randomBytes(size);
      return actual.randomBytes(size);
    },
  };
});

const script: {
  insertErrors: Array<unknown>;
  insertResults: Array<Array<Record<string, unknown>>>;
  insertValues: Array<Record<string, unknown>>;
  operations: Array<string>;
  selectResults: Array<Array<Record<string, unknown>>>;
  updateErrors: Array<unknown>;
  updateResults: Array<Array<Record<string, unknown>>>;
  updateValues: Array<Record<string, unknown>>;
} = {
  insertErrors: [],
  insertResults: [],
  insertValues: [],
  operations: [],
  selectResults: [],
  updateErrors: [],
  updateResults: [],
  updateValues: [],
};

function makeChain(
  operation: "insert" | "select" | "update",
  getResult: () => unknown,
) {
  const chain: Record<string, unknown> = {};
  let insertErrorRead = false;
  const passthrough = () => chain;

  for (const method of ["from", "leftJoin", "where", "limit", "orderBy"]) {
    chain[method] = passthrough;
  }
  chain.for = (lock: unknown) => {
    script.operations.push(`${operation}:for:${String(lock)}`);
    return chain;
  };

  chain.values = (value: Record<string, unknown>) => {
    script.insertValues.push(value);
    return chain;
  };
  chain.set = (value: Record<string, unknown>) => {
    script.updateValues.push(value);
    return chain;
  };
  chain.returning = () => {
    const error =
      operation === "insert"
        ? script.insertErrors.shift()
        : operation === "update"
          ? script.updateErrors.shift()
          : undefined;
    insertErrorRead = operation === "insert";
    return error ? Promise.reject(error) : Promise.resolve(getResult());
  };
  (chain as { then: unknown }).then = (
    resolve: (value: unknown) => unknown,
    reject: (error: unknown) => unknown,
  ) => {
    const error =
      operation === "insert" && !insertErrorRead
        ? script.insertErrors.shift()
        : undefined;
    insertErrorRead = operation === "insert";
    return (error ? Promise.reject(error) : Promise.resolve(getResult())).then(
      resolve,
      reject,
    );
  };

  return chain;
}

const db = {
  insert: vi.fn(() => {
    script.operations.push("insert");
    return makeChain("insert", () => script.insertResults.shift() ?? []);
  }),
  select: vi.fn(() => {
    script.operations.push("select");
    return makeChain("select", () => script.selectResults.shift() ?? []);
  }),
  transaction: vi.fn(async (callback: (executor: unknown) => unknown) => {
    script.operations.push("transaction:start");
    try {
      const result = await callback(db);
      script.operations.push("transaction:commit");
      return result;
    } catch (error) {
      script.operations.push("transaction:rollback");
      throw error;
    }
  }),
  update: vi.fn(() => {
    script.operations.push("update");
    return makeChain("update", () => script.updateResults.shift() ?? []);
  }),
};

const readCurrentSession = vi.fn();
const resolveWorkspaceCapabilityRoleForUser = vi.fn();
const resolveWorkspaceRoleForUser = vi.fn();
const getApiKeySpendLimit = vi.fn();
vi.mock("#/lib/usage.server", () => ({ getApiKeySpendLimit }));

vi.mock("#/db", () => ({ db }));
vi.mock("#/db/schema", () => ({
  apiKey: new Proxy({}, { get: (_target, key) => String(key) }),
  apiKeyAuditEvent: new Proxy({}, { get: (_target, key) => String(key) }),
  apiKeyAuthCode: new Proxy({}, { get: (_target, key) => String(key) }),
  workspace: new Proxy({}, { get: (_target, key) => String(key) }),
  workspaceMember: new Proxy({}, { get: (_target, key) => String(key) }),
}));
vi.mock("#/lib/session.server", () => ({ readCurrentSession }));
vi.mock("#/lib/workspaces.server", () => ({
  resolveWorkspaceCapabilityRoleForUser,
  resolveWorkspaceRoleForUser,
}));

const {
  createApiKeyAuthCodeForCurrentUser,
  createApiKeyForCurrentUser,
  createApiKeyForUser,
  createApiKeyForUserWithExecutor,
  exchangeApiKeyAuthCode,
  findUserIdByApiKey,
  getApiKeyForUser,
  isApiKeyInferenceStillAuthorized,
  listApiKeysForUser,
  isReservedInternalApiKeyName,
  revokeApiKeyForUser,
  resolveApiKeyIdByHashForUser,
  resolveApiKeyInferenceExternalWorkAuthorization,
  setApiKeyDisabledForCurrentUser,
  setApiKeyDisabledForUser,
  setApiKeyMonthlyCapForCurrentUser,
  setApiKeyMonthlyCapForUser,
  updateApiKeyAllowedModelsForCurrentUser,
  updateApiKeyControlsForUser,
  updateApiKeyControlsWithAuditForUser,
} = await import("#/lib/api-keys.server");
const apiKeyCreationExecutor = db as unknown as Parameters<
  typeof createApiKeyForUserWithExecutor
>[0];

const originalDeveloperBillingFlag =
  process.env.WORKSPACE_DEVELOPER_BILLING_ROLES_ENABLED;

function resetScript() {
  script.insertErrors = [];
  script.insertResults = [];
  script.insertValues = [];
  script.operations = [];
  script.selectResults = [];
  script.updateErrors = [];
  script.updateResults = [];
  script.updateValues = [];
}

beforeEach(() => {
  vi.clearAllMocks();
  resetScript();
  readCurrentSession.mockResolvedValue({ user: { id: "user-1" } });
  resolveWorkspaceCapabilityRoleForUser.mockResolvedValue({
    role: "owner",
    workspaceId: "workspace-123",
  });
  resolveWorkspaceRoleForUser.mockResolvedValue({
    role: "owner",
    workspaceId: "workspace-123",
  });
});

afterEach(() => {
  if (originalDeveloperBillingFlag === undefined) {
    delete process.env.WORKSPACE_DEVELOPER_BILLING_ROLES_ENABLED;
  } else {
    process.env.WORKSPACE_DEVELOPER_BILLING_ROLES_ENABLED =
      originalDeveloperBillingFlag;
  }
});

function createdApiKeyRow(
  overrides: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    allowedModels: null,
    budgetResetInterval: null,
    canManageKeys: false,
    createdAt: new Date("2026-09-26T00:00:00.000Z"),
    creatorUserId: "user-1",
    disabledAt: null,
    expiresAt: null,
    id: "api-key-1",
    includeByokUsageInLimits: true,
    keyHash: "hash-1",
    keyLast4: "abcd",
    keyPrefix: "sk-agw_1234",
    monthlyBudgetMicroUsd: null,
    name: "Default key",
    requestsPerMinute: null,
    tokensPerMinute: null,
    workspaceId: "workspace-123",
    ...overrides,
  };
}

describe("reserved internal API key names", () => {
  it("keeps first-party credentials out of user key lists", () => {
    expect(isReservedInternalApiKeyName("__chat_platform__")).toBe(true);
    expect(isReservedInternalApiKeyName("__first_party_chat__")).toBe(true);
    expect(isReservedInternalApiKeyName("Default key")).toBe(false);
  });
});

describe("workspace-scoped API key creation", () => {
  it("fails closed instead of turning an empty workspace id into a personal key", async () => {
    await expect(
      createApiKeyForUser("user-1", { workspaceId: "   " }),
    ).rejects.toMatchObject({ code: "workspace_not_found", status: 404 });

    expect(db.insert).not.toHaveBeenCalled();
  });

  it("rejects overlong workspace ids instead of accepting a truncated scope", async () => {
    await expect(
      createApiKeyForUser("user-1", { workspaceId: "w".repeat(121) }),
    ).rejects.toMatchObject({ code: "workspace_not_found", status: 404 });

    expect(resolveWorkspaceCapabilityRoleForUser).not.toHaveBeenCalled();
    expect(resolveWorkspaceRoleForUser).not.toHaveBeenCalled();
    expect(db.insert).not.toHaveBeenCalled();
  });

  it("rejects a missing workspace before plaintext generation or persistence", async () => {
    resolveWorkspaceCapabilityRoleForUser.mockResolvedValue(null);

    await expect(
      createApiKeyForUser("user-1", { workspaceId: "missing-workspace" }),
    ).rejects.toMatchObject({ code: "workspace_not_found", status: 404 });

    expect(resolveWorkspaceCapabilityRoleForUser).toHaveBeenCalledWith(
      "user-1",
      "missing-workspace",
    );
    expect(resolveWorkspaceRoleForUser).not.toHaveBeenCalled();
    expect(cryptoSpies.randomBytes).not.toHaveBeenCalled();
    expect(db.insert).not.toHaveBeenCalled();
    expect(script.insertValues).toEqual([]);
  });

  it.each([
    {
      enabled: true,
      label: "billing",
      role: "billing",
    },
    {
      enabled: false,
      label: "a disabled developer",
      role: "developer",
    },
    {
      enabled: true,
      label: "an unknown persisted role",
      role: "support_operator",
    },
  ])(
    "rejects $label before plaintext generation or persistence",
    async ({ enabled, role }) => {
      process.env.WORKSPACE_DEVELOPER_BILLING_ROLES_ENABLED = String(enabled);
      resolveWorkspaceCapabilityRoleForUser.mockResolvedValue({
        role,
        workspaceId: "workspace-123",
      });

      await expect(
        createApiKeyForUser("user-1", { workspaceId: "workspace-123" }),
      ).rejects.toMatchObject({ status: 403 });

      expect(cryptoSpies.randomBytes).not.toHaveBeenCalled();
      expect(db.insert).not.toHaveBeenCalled();
      expect(script.insertValues).toEqual([]);
      expect(resolveWorkspaceRoleForUser).not.toHaveBeenCalled();
    },
  );

  it("allows an explicitly enabled developer to create only an ordinary self-attributed key", async () => {
    process.env.WORKSPACE_DEVELOPER_BILLING_ROLES_ENABLED = "true";
    resolveWorkspaceCapabilityRoleForUser.mockResolvedValue({
      role: "developer",
      workspaceId: "workspace-123",
    });
    script.selectResults = [
      [{ id: "workspace-123", userId: "owner-1" }],
      [{ id: "member-row-1", role: "developer" }],
      [{ id: "member-row-1", role: "developer" }],
    ];
    script.insertResults = [[createdApiKeyRow()]];

    await expect(
      createApiKeyForUser("user-1", { workspaceId: "workspace-123" }),
    ).resolves.toMatchObject({
      canManageKeys: false,
      creatorUserId: "user-1",
      workspaceId: "workspace-123",
    });

    expect(cryptoSpies.randomBytes).toHaveBeenCalledOnce();
    expect(resolveWorkspaceRoleForUser).not.toHaveBeenCalled();
    expect(script.insertValues[0]).toMatchObject({
      canManageKeys: false,
      creatorUserId: "user-1",
      userId: "user-1",
      workspaceId: "workspace-123",
    });
  });

  it.each([
    {
      input: { canManageKeys: true, workspaceId: "workspace-123" },
      label: "a management key",
    },
    {
      input: {
        creatorUserId: "user-2",
        workspaceId: "workspace-123",
      },
      label: "a key attributed to another member",
    },
  ])("denies an enabled developer creating $label", async ({ input }) => {
    process.env.WORKSPACE_DEVELOPER_BILLING_ROLES_ENABLED = "true";
    resolveWorkspaceCapabilityRoleForUser.mockResolvedValue({
      role: "developer",
      workspaceId: "workspace-123",
    });

    await expect(createApiKeyForUser("user-1", input)).rejects.toMatchObject({
      status: 403,
    });

    expect(cryptoSpies.randomBytes).not.toHaveBeenCalled();
    expect(db.insert).not.toHaveBeenCalled();
    expect(resolveWorkspaceRoleForUser).not.toHaveBeenCalled();
  });

  it.each(["owner", "admin"] as const)(
    "preserves %s management-key creation",
    async (role) => {
      resolveWorkspaceCapabilityRoleForUser.mockResolvedValue({
        role,
        workspaceId: "workspace-123",
      });
      if (role === "owner") {
        script.selectResults = [[{ id: "workspace-123", userId: "user-1" }]];
      } else {
        script.selectResults = [
          [{ id: "workspace-123", userId: "owner-1" }],
          [{ id: "member-row-1", role: "admin" }],
          [{ id: "member-row-1", role: "admin" }],
        ];
      }
      script.insertResults = [[createdApiKeyRow({ canManageKeys: true })]];

      await expect(
        createApiKeyForUser("user-1", {
          canManageKeys: true,
          workspaceId: "workspace-123",
        }),
      ).resolves.toMatchObject({
        canManageKeys: true,
        creatorUserId: "user-1",
      });

      expect(script.insertValues[0]).toMatchObject({
        canManageKeys: true,
        creatorUserId: "user-1",
      });
    },
  );

  it("rechecks capabilities under lock and rejects a developer demoted to billing", async () => {
    process.env.WORKSPACE_DEVELOPER_BILLING_ROLES_ENABLED = "true";
    resolveWorkspaceCapabilityRoleForUser.mockResolvedValue({
      role: "developer",
      workspaceId: "workspace-123",
    });
    script.selectResults = [
      [{ id: "workspace-123", userId: "owner-1" }],
      [{ id: "member-row-1", role: "billing" }],
    ];

    await expect(
      createApiKeyForUser("user-1", { workspaceId: "workspace-123" }),
    ).rejects.toMatchObject({ status: 403 });

    expect(cryptoSpies.randomBytes).not.toHaveBeenCalled();
    expect(db.insert).not.toHaveBeenCalled();
    expect(script.insertValues).toEqual([]);
  });

  it("rejects management-key escalation for an assigned workspace member", async () => {
    resolveWorkspaceCapabilityRoleForUser.mockResolvedValue({
      role: "member",
      workspaceId: "workspace-123",
    });

    await expect(
      createApiKeyForUser("user-1", {
        canManageKeys: true,
        workspaceId: "workspace-123",
      }),
    ).rejects.toMatchObject({ status: 403 });

    expect(db.insert).not.toHaveBeenCalled();
  });

  it("rejects management-key escalation for an assigned workspace viewer", async () => {
    resolveWorkspaceCapabilityRoleForUser.mockResolvedValue({
      role: "viewer",
      workspaceId: "workspace-123",
    });

    await expect(
      createApiKeyForUser("user-1", {
        canManageKeys: true,
        workspaceId: "workspace-123",
      }),
    ).rejects.toMatchObject({ status: 403 });

    expect(db.insert).not.toHaveBeenCalled();
  });

  it("rejects promotion of an existing assigned-workspace key", async () => {
    script.selectResults = [
      [{ id: "workspace-123", userId: "owner-1" }],
      [{ role: "member" }],
      [
        {
          canManageKeys: false,
          creatorUserId: "user-1",
          id: "key-1",
        },
      ],
    ];
    resolveWorkspaceCapabilityRoleForUser.mockResolvedValue({
      role: "member",
      workspaceId: "workspace-123",
    });

    await expect(
      updateApiKeyControlsForUser(
        "user-1",
        "key-1",
        {
          allowedModels: "",
          canManageKeys: true,
        },
        "workspace-123",
      ),
    ).rejects.toMatchObject({ code: "workspace_not_found", status: 404 });

    expect(db.update).not.toHaveBeenCalled();
  });

  it("maps the workspace delete race constraint to a 404 response", async () => {
    script.selectResults = [[{ id: "workspace-123", userId: "user-1" }]];
    script.insertErrors = [
      {
        cause: {
          code: "23503",
          constraint: "api_key_workspace_id_workspace_id_fk",
        },
        name: "DrizzleQueryError",
      },
    ];

    await expect(
      createApiKeyForUser("user-1", { workspaceId: "workspace-123" }),
    ).rejects.toMatchObject({ status: 404 });
  });

  it("does not hide unrelated database constraint failures", async () => {
    const error = {
      cause: { code: "23503", constraint: "other_foreign_key" },
      name: "DrizzleQueryError",
    };
    script.selectResults = [[{ id: "workspace-123", userId: "user-1" }]];
    script.insertErrors = [error];

    await expect(
      createApiKeyForUser("user-1", { workspaceId: "workspace-123" }),
    ).rejects.toBe(error);
  });

  it("returns workspace not found when a member loses access before insert", async () => {
    resolveWorkspaceCapabilityRoleForUser.mockResolvedValue({
      role: "member",
      workspaceId: "workspace-123",
    });
    script.selectResults = [[{ id: "workspace-123", userId: "owner-1" }], []];

    await expect(
      createApiKeyForUser("user-1", { workspaceId: "workspace-123" }),
    ).rejects.toMatchObject({
      code: "workspace_not_found",
      status: 404,
    });

    expect(db.insert).not.toHaveBeenCalled();
  });

  it("persists creator attribution for a member of an owner workspace", async () => {
    const createdAt = new Date("2026-07-14T00:00:00.000Z");
    script.selectResults = [
      [{ id: "workspace-123", userId: "user-1" }],
      [{ id: "member-row-1" }],
    ];
    script.insertResults = [
      [
        {
          allowedModels: null,
          budgetResetInterval: null,
          canManageKeys: false,
          createdAt,
          creatorUserId: "user-2",
          disabledAt: null,
          expiresAt: null,
          id: "api-key-1",
          includeByokUsageInLimits: true,
          keyHash: "hash-1",
          keyLast4: "abcd",
          keyPrefix: "sk-agw_1234",
          monthlyBudgetMicroUsd: null,
          name: "Member key",
          requestsPerMinute: null,
          workspaceId: "workspace-123",
        },
      ],
    ];

    await expect(
      createApiKeyForUser("user-1", {
        creatorUserId: "user-2",
        name: "Member key",
        workspaceId: "workspace-123",
      }),
    ).resolves.toMatchObject({
      creatorUserId: "user-2",
      workspaceId: "workspace-123",
    });

    expect(script.insertValues[0]).toMatchObject({
      creatorUserId: "user-2",
      userId: "user-1",
      workspaceId: "workspace-123",
    });
  });

  it("rejects creator attribution when the target is not a workspace member", async () => {
    script.selectResults = [[{ id: "workspace-123", userId: "user-1" }], []];

    await expect(
      createApiKeyForUser("user-1", {
        creatorUserId: "outside-user",
        workspaceId: "workspace-123",
      }),
    ).rejects.toMatchObject({
      code: "invalid_creator_user_id",
      status: 400,
    });

    expect(db.insert).not.toHaveBeenCalled();
  });

  it("rejects management-key attribution to a workspace member", async () => {
    script.selectResults = [
      [{ id: "workspace-123", userId: "user-1" }],
      [{ id: "member-row-1", role: "member" }],
    ];

    await expect(
      createApiKeyForUser("user-1", {
        canManageKeys: true,
        creatorUserId: "user-2",
        workspaceId: "workspace-123",
      }),
    ).rejects.toMatchObject({
      code: "invalid_creator_user_id",
      status: 403,
    });

    expect(db.insert).not.toHaveBeenCalled();
  });

  it("rejects creator attribution for a personal key", async () => {
    await expect(
      createApiKeyForUser("user-1", { creatorUserId: "user-2" }),
    ).rejects.toMatchObject({
      code: "invalid_creator_user_id",
      status: 400,
    });

    expect(db.insert).not.toHaveBeenCalled();
  });

  it("maps a concurrent workspace delete during scope update to 404", async () => {
    script.selectResults = [
      [{ id: "workspace-123", userId: "user-1" }],
      [
        {
          canManageKeys: false,
          creatorUserId: "user-1",
          id: "key-1",
        },
      ],
    ];
    script.updateErrors = [
      {
        cause: {
          code: "23503",
          constraint: "api_key_workspace_id_workspace_id_fk",
        },
        name: "DrizzleQueryError",
      },
    ];

    await expect(
      updateApiKeyControlsForUser(
        "user-1",
        "key-1",
        {
          allowedModels: "",
          workspaceId: "workspace-123",
        },
        "workspace-123",
      ),
    ).rejects.toMatchObject({ status: 404 });
  });

  it("aborts a normal key update when membership disappears before the locked mutation", async () => {
    script.selectResults = [[{ id: "workspace-123", userId: "owner-1" }], []];

    await expect(
      updateApiKeyControlsForUser(
        "user-2",
        "key-1",
        { allowedModels: "openai/gpt-4o" },
        "workspace-123",
      ),
    ).rejects.toMatchObject({ code: "workspace_not_found", status: 404 });
    expect(db.update).not.toHaveBeenCalled();
  });

  it("rejects moving a key from the authenticated workspace to another scope", async () => {
    await expect(
      updateApiKeyControlsForUser(
        "user-1",
        "key-1",
        {
          allowedModels: "",
          workspaceId: "workspace-b",
        },
        "workspace-a",
      ),
    ).rejects.toMatchObject({ code: "workspace_not_found", status: 404 });
    expect(db.update).not.toHaveBeenCalled();
  });
});

describe("atomic current-user API key create audit", () => {
  it("creates a personal key and one create audit in the same transaction", async () => {
    script.insertResults = [
      [createdApiKeyRow({ name: "Personal key", workspaceId: null })],
      [{ id: "audit-create-personal" }],
    ];

    await expect(
      createApiKeyForCurrentUser({ name: "Personal key" }),
    ).resolves.toMatchObject({
      id: "api-key-1",
      name: "Personal key",
      workspaceId: null,
    });

    expect(script.operations).toEqual([
      "transaction:start",
      "insert",
      "insert",
      "transaction:commit",
    ]);
    expect(
      script.insertValues.filter((value) => value.action === "create"),
    ).toEqual([
      expect.objectContaining({
        action: "create",
        actorApiKeyId: null,
        metadata: JSON.stringify({
          allowedModels: null,
          budgetResetInterval: null,
          canManageKeys: false,
          creatorUserId: "user-1",
          expiresAt: null,
          includeByokUsageInLimits: true,
          monthlyBudgetMicroUsd: null,
          name: "Personal key",
          requestsPerMinute: null,
          tokensPerMinute: null,
          workspaceId: null,
        }),
        targetApiKeyId: "api-key-1",
        userId: "user-1",
      }),
    ]);
  });

  it("creates a Workspace key and one create audit in the same transaction", async () => {
    script.selectResults = [[{ id: "workspace-123", userId: "user-1" }]];
    script.insertResults = [
      [createdApiKeyRow({ name: "Workspace key" })],
      [{ id: "audit-create-workspace" }],
    ];

    await expect(
      createApiKeyForCurrentUser({
        name: "Workspace key",
        workspaceId: "workspace-123",
      }),
    ).resolves.toMatchObject({
      id: "api-key-1",
      name: "Workspace key",
      workspaceId: "workspace-123",
    });

    expect(script.operations).toEqual([
      "transaction:start",
      "select",
      "select:for:key share",
      "insert",
      "insert",
      "transaction:commit",
    ]);
    expect(
      script.insertValues.filter((value) => value.action === "create"),
    ).toEqual([
      expect.objectContaining({
        action: "create",
        actorApiKeyId: null,
        metadata: expect.stringContaining('"workspaceId":"workspace-123"'),
        targetApiKeyId: "api-key-1",
        userId: "user-1",
      }),
    ]);
  });

  it("does not audit a denied Workspace create", async () => {
    process.env.WORKSPACE_DEVELOPER_BILLING_ROLES_ENABLED = "true";
    resolveWorkspaceCapabilityRoleForUser.mockResolvedValue({
      role: "billing",
      workspaceId: "workspace-123",
    });

    await expect(
      createApiKeyForCurrentUser({ workspaceId: "workspace-123" }),
    ).rejects.toMatchObject({ status: 403 });

    expect(db.insert).not.toHaveBeenCalled();
    expect(script.insertValues).toEqual([]);
  });

  it("does not audit when the key insert fails", async () => {
    const insertFailure = new Error("create key insert failed");
    script.insertErrors = [insertFailure];

    await expect(createApiKeyForCurrentUser()).rejects.toBe(insertFailure);

    expect(
      script.insertValues.filter((value) => value.action === "create"),
    ).toEqual([]);
    expect(script.operations).toContain("transaction:rollback");
  });

  it("rejects an audit failure and rolls back without returning plaintext", async () => {
    const auditFailure = new Error("create audit insert failed");
    script.insertResults = [[createdApiKeyRow({ workspaceId: null })]];
    script.insertErrors = [undefined, auditFailure];

    let returned: unknown;
    await expect(
      createApiKeyForCurrentUser().then((value) => {
        returned = value;
        return value;
      }),
    ).rejects.toBe(auditFailure);

    expect(returned).toBeUndefined();
    expect(script.insertValues).toContainEqual(
      expect.objectContaining({
        action: "create",
        targetApiKeyId: "api-key-1",
      }),
    );
    expect(script.operations).toContain("transaction:rollback");
    expect(script.operations).not.toContain("transaction:commit");
  });

  it("keeps direct callers compatible without inserting a create audit", async () => {
    script.insertResults = [[createdApiKeyRow({ workspaceId: null })]];

    await expect(createApiKeyForUser("user-1")).resolves.toMatchObject({
      id: "api-key-1",
      workspaceId: null,
    });

    expect(script.insertValues).toHaveLength(1);
    expect(script.insertValues).not.toContainEqual(
      expect.objectContaining({ action: "create" }),
    );
  });

  it("uses a caller-owned executor without opening a nested transaction", async () => {
    script.insertResults = [
      [createdApiKeyRow({ name: "Onboarding key", workspaceId: null })],
    ];

    await expect(
      createApiKeyForUserWithExecutor(apiKeyCreationExecutor, "user-1", {
        name: "Onboarding key",
      }),
    ).resolves.toMatchObject({ id: "api-key-1", name: "Onboarding key" });

    expect(db.transaction).not.toHaveBeenCalled();
    expect(script.operations).toEqual(["insert"]);
  });

  it("keeps explicit null creator attribution compatible in a caller-owned transaction", async () => {
    script.insertResults = [
      [createdApiKeyRow({ creatorUserId: null, workspaceId: null })],
    ];

    await expect(
      createApiKeyForUserWithExecutor(apiKeyCreationExecutor, "user-1", {
        creatorUserId: null,
      }),
    ).resolves.toMatchObject({ creatorUserId: null });

    expect(script.insertValues[0]).toMatchObject({ creatorUserId: null });
    expect(db.transaction).not.toHaveBeenCalled();
  });
});

describe("workspace-scoped API key controls update authorization", () => {
  function lockedControlKey(
    overrides: Record<string, unknown> = {},
  ): Record<string, unknown> {
    return {
      canManageKeys: false,
      creatorUserId: "user-1",
      id: "key-1",
      ...overrides,
    };
  }

  function updatedControls(
    overrides: Record<string, unknown> = {},
  ): Record<string, unknown> {
    return {
      allowedModels: "openai/gpt-4o",
      budgetResetInterval: null,
      canManageKeys: false,
      expiresAt: null,
      id: "key-1",
      includeByokUsageInLimits: true,
      monthlyBudgetMicroUsd: null,
      name: "Developer key",
      requestsPerMinute: null,
      tokensPerMinute: null,
      workspaceId: "workspace-123",
      ...overrides,
    };
  }

  it.each([
    { creatorUserId: "user-1", label: "their own ordinary key" },
    {
      creatorUserId: null,
      label: "a legacy creator-null key in their user scope",
    },
  ])(
    "allows an enabled developer to update $label without promotion",
    async ({ creatorUserId }) => {
      process.env.WORKSPACE_DEVELOPER_BILLING_ROLES_ENABLED = "true";
      script.selectResults = [
        [{ id: "workspace-123", userId: "owner-1" }],
        [{ role: "developer" }],
        [lockedControlKey({ creatorUserId })],
      ];
      script.updateResults = [[updatedControls()]];

      await expect(
        updateApiKeyControlsForUser(
          "user-1",
          "key-1",
          {
            allowedModels: "openai/gpt-4o",
            canManageKeys: false,
            name: "Developer key",
          },
          "workspace-123",
        ),
      ).resolves.toMatchObject({
        canManageKeys: false,
        id: "key-1",
      });

      expect(db.update).toHaveBeenCalledOnce();
      expect(script.updateValues).toEqual([
        expect.objectContaining({ canManageKeys: false }),
      ]);
      expect(db.insert).not.toHaveBeenCalled();
    },
  );

  it.each([
    {
      inputCanManageKeys: false,
      key: lockedControlKey({ canManageKeys: true }),
      label: "a management key",
    },
    {
      inputCanManageKeys: false,
      key: lockedControlKey({ creatorUserId: "user-2" }),
      label: "a key attributed to another member",
    },
    {
      inputCanManageKeys: true,
      key: lockedControlKey(),
      label: "promotion of their own ordinary key",
    },
  ])(
    "denies an enabled developer updating $label without side effects",
    async ({ inputCanManageKeys, key }) => {
      process.env.WORKSPACE_DEVELOPER_BILLING_ROLES_ENABLED = "true";
      script.selectResults = [
        [{ id: "workspace-123", userId: "owner-1" }],
        [{ role: "developer" }],
        [key],
      ];

      await expect(
        updateApiKeyControlsForUser(
          "user-1",
          "key-1",
          {
            allowedModels: "openai/gpt-4o",
            canManageKeys: inputCanManageKeys,
          },
          "workspace-123",
        ),
      ).rejects.toMatchObject({ code: "workspace_not_found", status: 404 });

      expect(db.update).not.toHaveBeenCalled();
      expect(db.insert).not.toHaveBeenCalled();
      expect(script.updateValues).toEqual([]);
      expect(script.insertValues).toEqual([]);
    },
  );

  it.each([
    { enabled: "true", label: "billing", membership: [{ role: "billing" }] },
    {
      enabled: "false",
      label: "a disabled developer role",
      membership: [{ role: "developer" }],
    },
    {
      enabled: "true",
      label: "an unknown role",
      membership: [{ role: "support_operator" }],
    },
    { enabled: "true", label: "missing membership", membership: [] },
  ])(
    "fails closed for $label before update or audit side effects",
    async ({ enabled, membership }) => {
      process.env.WORKSPACE_DEVELOPER_BILLING_ROLES_ENABLED = enabled;
      script.selectResults = [
        [{ id: "workspace-123", userId: "owner-1" }],
        membership,
        [lockedControlKey()],
      ];

      await expect(
        updateApiKeyControlsForUser(
          "user-1",
          "key-1",
          { allowedModels: "openai/gpt-4o" },
          "workspace-123",
        ),
      ).rejects.toMatchObject({ code: "workspace_not_found", status: 404 });

      expect(db.update).not.toHaveBeenCalled();
      expect(db.insert).not.toHaveBeenCalled();
      expect(script.updateValues).toEqual([]);
      expect(script.insertValues).toEqual([]);
    },
  );

  it.each(["owner", "admin"] as const)(
    "preserves %s controls-update compatibility",
    async (role) => {
      script.selectResults = [
        [
          {
            id: "workspace-123",
            userId: role === "owner" ? "user-1" : "owner-1",
          },
        ],
        ...(role === "admin" ? [[{ role: "admin" }]] : []),
        [lockedControlKey({ canManageKeys: true })],
      ];
      script.updateResults = [
        [updatedControls({ canManageKeys: true, name: `${role} key` })],
      ];

      await expect(
        updateApiKeyControlsForUser(
          "user-1",
          "key-1",
          {
            allowedModels: "openai/gpt-4o",
            canManageKeys: true,
            name: `${role} key`,
          },
          "workspace-123",
        ),
      ).resolves.toMatchObject({ canManageKeys: true, id: "key-1" });
      expect(db.update).toHaveBeenCalledOnce();
    },
  );

  it("keeps personal-key controls updates independent of workspace policy", async () => {
    script.updateResults = [
      [updatedControls({ name: "Personal key", workspaceId: null })],
    ];

    await expect(
      updateApiKeyControlsForUser(
        "user-1",
        "key-1",
        { allowedModels: "openai/gpt-4o", name: "Personal key" },
        null,
      ),
    ).resolves.toMatchObject({ id: "key-1", workspaceId: null });
    expect(db.select).not.toHaveBeenCalled();
    expect(db.update).toHaveBeenCalledOnce();
  });

  it("aborts when membership is removed under lock", async () => {
    process.env.WORKSPACE_DEVELOPER_BILLING_ROLES_ENABLED = "true";
    resolveWorkspaceCapabilityRoleForUser.mockResolvedValue({
      role: "developer",
      workspaceId: "workspace-123",
    });
    script.selectResults = [[{ id: "workspace-123", userId: "owner-1" }], []];

    await expect(
      updateApiKeyControlsForUser(
        "user-1",
        "key-1",
        { allowedModels: "openai/gpt-4o" },
        "workspace-123",
      ),
    ).rejects.toMatchObject({ code: "workspace_not_found", status: 404 });
    expect(db.update).not.toHaveBeenCalled();
    expect(db.insert).not.toHaveBeenCalled();
  });

  it("honors a lock-time demotion before updating controls", async () => {
    process.env.WORKSPACE_DEVELOPER_BILLING_ROLES_ENABLED = "true";
    resolveWorkspaceCapabilityRoleForUser.mockResolvedValue({
      role: "developer",
      workspaceId: "workspace-123",
    });
    script.selectResults = [
      [{ id: "workspace-123", userId: "owner-1" }],
      [{ role: "billing" }],
      [lockedControlKey()],
    ];

    await expect(
      updateApiKeyControlsForUser(
        "user-1",
        "key-1",
        { allowedModels: "openai/gpt-4o" },
        "workspace-123",
      ),
    ).rejects.toMatchObject({ code: "workspace_not_found", status: 404 });
    expect(db.update).not.toHaveBeenCalled();
    expect(db.insert).not.toHaveBeenCalled();
    expect(script.updateValues).toEqual([]);
    expect(script.insertValues).toEqual([]);
  });
});

describe("atomic API key controls update audit", () => {
  const lockedKey = (overrides: Record<string, unknown> = {}) => ({
    canManageKeys: false,
    creatorUserId: "user-1",
    id: "key-1",
    ...overrides,
  });

  const updatedControls = (overrides: Record<string, unknown> = {}) => ({
    allowedModels: "openai/gpt-4o",
    budgetResetInterval: "monthly",
    canManageKeys: false,
    expiresAt: null,
    id: "key-1",
    includeByokUsageInLimits: true,
    monthlyBudgetMicroUsd: 2_500_000,
    name: "Updated key",
    requestsPerMinute: 120,
    tokensPerMinute: 12_000,
    workspaceId: "workspace-123",
    ...overrides,
  });

  it("writes exactly one update audit event inside the current-user transaction", async () => {
    script.selectResults = [
      [{ id: "workspace-123", userId: "user-1" }],
      [lockedKey()],
    ];
    script.updateResults = [[updatedControls()]];

    await expect(
      updateApiKeyAllowedModelsForCurrentUser(
        "key-1",
        {
          allowedModels: "openai/gpt-4o",
          budgetResetInterval: "monthly",
          monthlyBudgetUsd: 2.5,
          name: "Updated key",
          requestsPerMinute: 120,
          tokensPerMinute: 12_000,
        },
        "workspace-123",
      ),
    ).resolves.toMatchObject({ id: "key-1", name: "Updated key" });

    expect(script.operations).toEqual([
      "transaction:start",
      "select",
      "select:for:key share",
      "select",
      "select:for:update",
      "update",
      "insert",
      "transaction:commit",
    ]);
    expect(
      script.insertValues.filter((value) => value.action === "update"),
    ).toEqual([
      expect.objectContaining({
        action: "update",
        actorApiKeyId: null,
        metadata: JSON.stringify({
          allowedModels: "openai/gpt-4o",
          budgetResetInterval: "monthly",
          canManageKeys: false,
          expiresAt: null,
          includeByokUsageInLimits: true,
          monthlyBudgetMicroUsd: 2_500_000,
          name: "Updated key",
          requestsPerMinute: 120,
          tokensPerMinute: 12_000,
          workspaceId: "workspace-123",
        }),
        targetApiKeyId: "key-1",
        userId: "user-1",
      }),
    ]);
  });

  it.each([
    {
      label: "missing target key",
      selects: [[{ id: "workspace-123", userId: "user-1" }], []],
      updates: [],
    },
    {
      label: "denied workspace role",
      selects: [
        [{ id: "workspace-123", userId: "owner-1" }],
        [{ role: "billing" }],
        [lockedKey()],
      ],
      updates: [],
    },
    {
      label: "lost update",
      selects: [[{ id: "workspace-123", userId: "user-1" }], [lockedKey()]],
      updates: [[]],
    },
  ])(
    "does not audit a $label through the current-user wrapper",
    async ({ label, selects, updates }) => {
      process.env.WORKSPACE_DEVELOPER_BILLING_ROLES_ENABLED = "true";
      script.selectResults = selects;
      script.updateResults = updates;

      const operation = updateApiKeyAllowedModelsForCurrentUser(
        "key-1",
        { allowedModels: "openai/gpt-4o" },
        "workspace-123",
      );

      if (label === "denied workspace role") {
        await expect(operation).rejects.toMatchObject({
          code: "workspace_not_found",
          status: 404,
        });
      } else if (label === "missing target key") {
        await expect(operation).rejects.toMatchObject({
          code: "workspace_not_found",
          status: 404,
        });
      } else {
        await expect(operation).resolves.toEqual({
          error: "API key not found.",
        });
      }

      expect(db.insert).not.toHaveBeenCalled();
      expect(script.insertValues).toEqual([]);
    },
  );

  it("rejects an audit failure so the controls update transaction can roll back", async () => {
    const auditFailure = new Error("controls update audit insert failed");
    script.selectResults = [
      [{ id: "workspace-123", userId: "user-1" }],
      [lockedKey()],
    ];
    script.updateResults = [[updatedControls()]];
    script.insertErrors = [auditFailure];

    await expect(
      updateApiKeyAllowedModelsForCurrentUser(
        "key-1",
        { allowedModels: "openai/gpt-4o" },
        "workspace-123",
      ),
    ).rejects.toBe(auditFailure);

    expect(script.insertValues).toContainEqual(
      expect.objectContaining({ action: "update", targetApiKeyId: "key-1" }),
    );
    expect(script.operations).toContain("transaction:rollback");
    expect(script.operations).not.toContain("transaction:commit");
  });

  it("keeps direct Management and billing callers compatible without an audit insert", async () => {
    script.selectResults = [
      [{ id: "workspace-123", userId: "user-1" }],
      [lockedKey({ canManageKeys: true, creatorUserId: "user-2" })],
    ];
    script.updateResults = [
      [updatedControls({ canManageKeys: true, name: "Managed key" })],
    ];

    await expect(
      updateApiKeyControlsForUser(
        "user-1",
        "key-1",
        {
          allowedModels: "openai/gpt-4o",
          canManageKeys: true,
          name: "Managed key",
        },
        "workspace-123",
      ),
    ).resolves.toMatchObject({ canManageKeys: true, id: "key-1" });

    expect(db.update).toHaveBeenCalledOnce();
    expect(db.insert).not.toHaveBeenCalled();
    expect(script.insertValues).toEqual([]);
  });
});

describe("specialized atomic API key controls update audit", () => {
  const lockedKey = (overrides: Record<string, unknown> = {}) => ({
    allowedModels: "openai/gpt-4o",
    budgetResetInterval: "weekly",
    canManageKeys: true,
    creatorUserId: "user-1",
    expiresAt: new Date("2099-07-05T10:00:00.000Z"),
    id: "key-1",
    includeByokUsageInLimits: false,
    monthlyBudgetMicroUsd: 1_000_000,
    name: "Concurrent name",
    requestsPerMinute: 60,
    tokensPerMinute: 90_000,
    workspaceId: "workspace-123",
    ...overrides,
  });

  const updatedKey = (overrides: Record<string, unknown> = {}) => ({
    ...lockedKey(),
    monthlyBudgetMicroUsd: 3_250_000,
    requestsPerMinute: 90,
    ...overrides,
  });

  function remediationAudit(
    buildMetadata: (updated: ReturnType<typeof updatedKey>) => unknown,
  ) {
    return {
      action: "billing.key_risk_remediation.apply",
      actorApiKeyId: "management-key-1",
      metadataForUpdatedRow: buildMetadata,
    };
  }

  it("locks the current row, patches only billing controls, and audits the actual updated row in one transaction", async () => {
    const updated = updatedKey();
    const buildMetadata = vi.fn((row: typeof updated) => ({
      monthlyBudgetMicroUsd: row.monthlyBudgetMicroUsd,
      observedName: row.name,
      requestsPerMinute: row.requestsPerMinute,
    }));
    script.selectResults = [
      [{ id: "workspace-123", userId: "user-1" }],
      [lockedKey()],
    ];
    script.updateResults = [[updated]];
    const result = await updateApiKeyControlsWithAuditForUser(
      "user-1",
      "key-1",
      { monthlyBudgetUsd: 3.25, requestsPerMinute: 90 },
      "workspace-123",
      remediationAudit(buildMetadata),
    );

    expect(result).toEqual({
      auditEventId: expect.any(String),
      updated,
    });

    expect(script.operations).toEqual([
      "transaction:start",
      "select",
      "select:for:key share",
      "select",
      "select:for:update",
      "update",
      "insert",
      "transaction:commit",
    ]);
    expect(script.updateValues).toEqual([
      {
        monthlyBudgetMicroUsd: 3_250_000,
        requestsPerMinute: 90,
      },
    ]);
    expect(buildMetadata).toHaveBeenCalledOnce();
    expect(buildMetadata).toHaveBeenCalledWith(updated);
    expect(script.insertValues).toEqual([
      expect.objectContaining({
        action: "billing.key_risk_remediation.apply",
        actorApiKeyId: "management-key-1",
        metadata: JSON.stringify({
          monthlyBudgetMicroUsd: 3_250_000,
          observedName: "Concurrent name",
          requestsPerMinute: 90,
        }),
        targetApiKeyId: "key-1",
        userId: "user-1",
      }),
    ]);
    expect(result).toMatchObject({
      auditEventId: script.insertValues[0]?.id,
    });
  });

  it("rolls back the controls mutation when the specialized audit insert fails", async () => {
    const auditFailure = new Error("remediation audit insert failed");
    const buildMetadata = vi.fn((row: ReturnType<typeof updatedKey>) => ({
      monthlyBudgetMicroUsd: row.monthlyBudgetMicroUsd,
    }));
    script.selectResults = [
      [{ id: "workspace-123", userId: "user-1" }],
      [lockedKey()],
    ];
    script.updateResults = [[updatedKey()]];
    script.insertErrors = [auditFailure];

    await expect(
      updateApiKeyControlsWithAuditForUser(
        "user-1",
        "key-1",
        { monthlyBudgetUsd: 3.25 },
        "workspace-123",
        remediationAudit(buildMetadata),
      ),
    ).rejects.toBe(auditFailure);

    expect(script.operations).toContain("transaction:rollback");
    expect(script.operations).not.toContain("transaction:commit");
    expect(buildMetadata).toHaveBeenCalledWith(updatedKey());
  });

  it.each([
    {
      label: "denied billing member",
      selects: [
        [{ id: "workspace-123", userId: "owner-1" }],
        [{ role: "billing" }],
        [lockedKey()],
      ],
      updates: [] as Array<Array<Record<string, unknown>>>,
    },
    {
      label: "lost update",
      selects: [[{ id: "workspace-123", userId: "user-1" }], [lockedKey()]],
      updates: [[]],
    },
  ])(
    "does not audit or expose a receipt for a $label",
    async ({ label, selects, updates }) => {
      process.env.WORKSPACE_DEVELOPER_BILLING_ROLES_ENABLED = "true";
      const buildMetadata = vi.fn(() => ({ shouldNotBeBuilt: true }));
      script.selectResults = selects;
      script.updateResults = updates;

      const operation = updateApiKeyControlsWithAuditForUser(
        "user-1",
        "key-1",
        { requestsPerMinute: 90 },
        "workspace-123",
        remediationAudit(buildMetadata),
      );

      if (label === "denied billing member") {
        await expect(operation).rejects.toMatchObject({
          code: "workspace_not_found",
          status: 404,
        });
        expect(db.update).not.toHaveBeenCalled();
      } else {
        await expect(operation).resolves.toEqual({
          error: "API key not found.",
        });
      }

      expect(buildMetadata).not.toHaveBeenCalled();
      expect(db.insert).not.toHaveBeenCalled();
      expect(script.insertValues).toEqual([]);
    },
  );
});

describe("workspace-scoped API key visibility", () => {
  it("lets an enabled developer resolve only their own ordinary key hash", async () => {
    process.env.WORKSPACE_DEVELOPER_BILLING_ROLES_ENABLED = "true";
    resolveWorkspaceCapabilityRoleForUser.mockResolvedValue({
      role: "developer",
      workspaceId: "workspace-123",
    });
    script.selectResults = [
      [
        {
          canManageKeys: false,
          creatorUserId: "user-1",
          id: "own-key",
          workspaceId: "workspace-123",
        },
      ],
    ];

    await expect(
      resolveApiKeyIdByHashForUser(
        "user-1",
        "hash-own",
        "workspace-123",
      ),
    ).resolves.toBe("own-key");
    expect(resolveWorkspaceRoleForUser).not.toHaveBeenCalled();
  });

  it.each([
    { canManageKeys: true, creatorUserId: "user-1", role: "developer" },
    { canManageKeys: false, creatorUserId: "user-2", role: "developer" },
    { canManageKeys: false, creatorUserId: "user-1", role: "billing" },
  ])(
    "hides non-owned or forbidden hash targets before mutation",
    async ({ canManageKeys, creatorUserId, role }) => {
      process.env.WORKSPACE_DEVELOPER_BILLING_ROLES_ENABLED = "true";
      resolveWorkspaceCapabilityRoleForUser.mockResolvedValue({
        role,
        workspaceId: "workspace-123",
      });
      script.selectResults = [
        [
          {
            canManageKeys,
            creatorUserId,
            id: "hidden-key",
            workspaceId: "workspace-123",
          },
        ],
      ];

      await expect(
        resolveApiKeyIdByHashForUser(
          "user-1",
          "hash-hidden",
          "workspace-123",
        ),
      ).resolves.toBeNull();
      expect(db.update).not.toHaveBeenCalled();
      expect(db.insert).not.toHaveBeenCalled();
    },
  );

  const knownSpendLimit = {
    allowed: true,
    costMicroUsd30d: 0,
    remainingMicroUsd: null,
    unknownCostRequests: 0,
  };

  it("shows an enabled developer only their own ordinary workspace key", async () => {
    process.env.WORKSPACE_DEVELOPER_BILLING_ROLES_ENABLED = "true";
    resolveWorkspaceCapabilityRoleForUser.mockResolvedValue({
      role: "developer",
      workspaceId: "workspace-123",
    });
    script.selectResults = [
      [
        createdApiKeyRow({ id: "own-ordinary-key" }),
        createdApiKeyRow({
          canManageKeys: true,
          id: "own-management-key",
        }),
        createdApiKeyRow({
          creatorUserId: "user-2",
          id: "shared-attributed-key",
        }),
      ],
    ];
    getApiKeySpendLimit.mockResolvedValue(knownSpendLimit);

    await expect(listApiKeysForUser("user-1")).resolves.toEqual([
      expect.objectContaining({
        canManageKeys: false,
        creatorUserId: "user-1",
        id: "own-ordinary-key",
      }),
    ]);
    expect(getApiKeySpendLimit).toHaveBeenCalledOnce();
    expect(getApiKeySpendLimit).toHaveBeenCalledWith(
      "own-ordinary-key",
      null,
      null,
      true,
    );
  });

  it.each([
    { enabled: true, label: "billing", role: "billing" },
    { enabled: false, label: "a disabled developer role", role: "developer" },
    { enabled: true, label: "an unknown role", role: "support_operator" },
  ])("shows no workspace keys to $label", async ({ enabled, role }) => {
    process.env.WORKSPACE_DEVELOPER_BILLING_ROLES_ENABLED = String(enabled);
    resolveWorkspaceCapabilityRoleForUser.mockResolvedValue({
      role,
      workspaceId: "workspace-123",
    });
    script.selectResults = [[createdApiKeyRow()]];

    await expect(listApiKeysForUser("user-1")).resolves.toEqual([]);
    expect(getApiKeySpendLimit).not.toHaveBeenCalled();
  });

  it.each(["owner", "admin"])(
    "%s retains workspace key read compatibility",
    async (role) => {
      resolveWorkspaceCapabilityRoleForUser.mockResolvedValue({
        role,
        workspaceId: "workspace-123",
      });
      script.selectResults = [
        [
          createdApiKeyRow({ id: "ordinary-key" }),
          createdApiKeyRow({ canManageKeys: true, id: "management-key" }),
          createdApiKeyRow({
            creatorUserId: "user-2",
            id: "shared-attributed-key",
          }),
        ],
      ];
      getApiKeySpendLimit.mockResolvedValue(knownSpendLimit);

      const rows = await listApiKeysForUser("user-1");

      expect(rows.map((row) => row.id)).toEqual([
        "ordinary-key",
        "management-key",
        "shared-attributed-key",
      ]);
      expect(getApiKeySpendLimit).toHaveBeenCalledTimes(3);
    },
  );

  it("keeps personal-key reads independent of workspace role policy", async () => {
    script.selectResults = [[createdApiKeyRow({ workspaceId: null })]];
    getApiKeySpendLimit.mockResolvedValue(knownSpendLimit);

    await expect(listApiKeysForUser("user-1")).resolves.toEqual([
      expect.objectContaining({ id: "api-key-1", workspaceId: null }),
    ]);
    expect(resolveWorkspaceCapabilityRoleForUser).not.toHaveBeenCalled();
  });

  it.each([
    {
      canManageKeys: true,
      creatorUserId: "user-1",
      label: "management",
    },
    {
      canManageKeys: false,
      creatorUserId: "user-2",
      label: "shared-attributed",
    },
  ])(
    "returns null for a developer reading a $label key without loading spend evidence",
    async ({ canManageKeys, creatorUserId }) => {
      process.env.WORKSPACE_DEVELOPER_BILLING_ROLES_ENABLED = "true";
      resolveWorkspaceCapabilityRoleForUser.mockResolvedValue({
        role: "developer",
        workspaceId: "workspace-123",
      });
      script.selectResults = [
        [createdApiKeyRow({ canManageKeys, creatorUserId })],
      ];

      await expect(getApiKeyForUser("user-1", "api-key-1")).resolves.toBeNull();
      expect(getApiKeySpendLimit).not.toHaveBeenCalled();
    },
  );

  it("allows a developer to read their own ordinary key", async () => {
    process.env.WORKSPACE_DEVELOPER_BILLING_ROLES_ENABLED = "true";
    resolveWorkspaceCapabilityRoleForUser.mockResolvedValue({
      role: "developer",
      workspaceId: "workspace-123",
    });
    script.selectResults = [[createdApiKeyRow()]];
    getApiKeySpendLimit.mockResolvedValue(knownSpendLimit);

    await expect(getApiKeyForUser("user-1", "api-key-1")).resolves.toEqual(
      expect.objectContaining({
        canManageKeys: false,
        creatorUserId: "user-1",
        id: "api-key-1",
      }),
    );
    expect(getApiKeySpendLimit).toHaveBeenCalledOnce();
  });

  it("keeps legacy creator-null ordinary keys in the owning user scope", async () => {
    process.env.WORKSPACE_DEVELOPER_BILLING_ROLES_ENABLED = "true";
    resolveWorkspaceCapabilityRoleForUser.mockResolvedValue({
      role: "developer",
      workspaceId: "workspace-123",
    });
    script.selectResults = [
      [createdApiKeyRow({ creatorUserId: null, id: "legacy-own-key" })],
    ];
    getApiKeySpendLimit.mockResolvedValue(knownSpendLimit);

    await expect(getApiKeyForUser("user-1", "legacy-own-key")).resolves.toEqual(
      expect.objectContaining({
        canManageKeys: false,
        creatorUserId: null,
        id: "legacy-own-key",
      }),
    );
    expect(getApiKeySpendLimit).toHaveBeenCalledOnce();
  });

  it("hides a key after the requesting member loses workspace access", async () => {
    script.selectResults = [
      [
        {
          id: "api-key-1",
          name: "Former member key",
          workspaceId: "workspace-123",
        },
      ],
    ];
    resolveWorkspaceCapabilityRoleForUser.mockResolvedValue(null);

    await expect(getApiKeyForUser("user-2", "api-key-1")).resolves.toBeNull();
    expect(resolveWorkspaceCapabilityRoleForUser).toHaveBeenCalledWith(
      "user-2",
      "workspace-123",
    );
  });
});

describe("workspace-scoped API key revocation", () => {
  function lockedKey(
    overrides: Record<string, unknown> = {},
  ): Record<string, unknown> {
    return {
      canManageKeys: false,
      creatorUserId: "user-1",
      id: "key-1",
      userId: "user-1",
      workspaceId: "workspace-123",
      ...overrides,
    };
  }

  it.each([
    {
      creatorUserId: "user-1",
      label: "their own ordinary key",
    },
    {
      creatorUserId: null,
      label: "a legacy creator-null ordinary key in their user scope",
    },
  ])(
    "allows an enabled developer to revoke $label",
    async ({ creatorUserId }) => {
      process.env.WORKSPACE_DEVELOPER_BILLING_ROLES_ENABLED = "true";
      script.selectResults = [
        [{ id: "workspace-123", userId: "owner-1" }],
        [{ role: "developer" }],
        [lockedKey({ creatorUserId })],
      ];
      script.updateResults = [[{ id: "key-1" }]];

      await expect(
        revokeApiKeyForUser("user-1", "key-1", "workspace-123", {
          actorApiKeyId: "developer-key",
        }),
      ).resolves.toEqual({ deleted: true });

      expect(db.update).toHaveBeenCalledOnce();
      expect(script.insertValues).toContainEqual(
        expect.objectContaining({
          action: "revoke",
          actorApiKeyId: "developer-key",
          targetApiKeyId: "key-1",
          userId: "user-1",
        }),
      );
    },
  );

  it.each([
    {
      key: lockedKey({ canManageKeys: true }),
      label: "a management key",
    },
    {
      key: lockedKey({ creatorUserId: "user-2" }),
      label: "a key attributed to another member",
    },
  ])(
    "denies a developer revoking $label without side effects",
    async ({ key }) => {
      process.env.WORKSPACE_DEVELOPER_BILLING_ROLES_ENABLED = "true";
      script.selectResults = [
        [{ id: "workspace-123", userId: "owner-1" }],
        [{ role: "developer" }],
        [key],
      ];

      await expect(
        revokeApiKeyForUser("user-1", "key-1", "workspace-123", {
          actorApiKeyId: "developer-key",
        }),
      ).rejects.toMatchObject({ code: "workspace_not_found", status: 404 });

      expect(db.update).not.toHaveBeenCalled();
      expect(db.insert).not.toHaveBeenCalled();
      expect(script.updateValues).toEqual([]);
      expect(script.insertValues).toEqual([]);
    },
  );

  it.each([
    { enabled: true, label: "billing", role: "billing" },
    { enabled: false, label: "a disabled developer", role: "developer" },
    { enabled: true, label: "an unknown role", role: "support_operator" },
  ])(
    "fails closed for $label without mutation or audit",
    async ({ enabled, role }) => {
      process.env.WORKSPACE_DEVELOPER_BILLING_ROLES_ENABLED = String(enabled);
      script.selectResults = [
        [{ id: "workspace-123", userId: "owner-1" }],
        [{ role }],
        [lockedKey()],
      ];

      await expect(
        revokeApiKeyForUser("user-1", "key-1", "workspace-123", {
          actorApiKeyId: "actor-key",
        }),
      ).rejects.toMatchObject({ code: "workspace_not_found", status: 404 });

      expect(db.update).not.toHaveBeenCalled();
      expect(db.insert).not.toHaveBeenCalled();
      expect(script.updateValues).toEqual([]);
      expect(script.insertValues).toEqual([]);
    },
  );

  it.each([
    {
      key: lockedKey({ canManageKeys: true }),
      role: "owner",
    },
    {
      key: lockedKey({ creatorUserId: "user-2" }),
      role: "admin",
    },
  ])("preserves $role revocation compatibility", async ({ key, role }) => {
    script.selectResults =
      role === "owner"
        ? [[{ id: "workspace-123", userId: "user-1" }], [key]]
        : [
            [{ id: "workspace-123", userId: "owner-1" }],
            [{ role: "admin" }],
            [key],
          ];
    script.updateResults = [[{ id: "key-1" }]];

    await expect(
      revokeApiKeyForUser("user-1", "key-1", "workspace-123", {
        actorApiKeyId: `${role}-key`,
      }),
    ).resolves.toEqual({ deleted: true });

    expect(db.update).toHaveBeenCalledOnce();
    expect(script.insertValues).toContainEqual(
      expect.objectContaining({
        action: "revoke",
        actorApiKeyId: `${role}-key`,
        targetApiKeyId: "key-1",
      }),
    );
  });

  it("rechecks membership under lock and aborts before mutation after access is removed", async () => {
    process.env.WORKSPACE_DEVELOPER_BILLING_ROLES_ENABLED = "true";
    resolveWorkspaceCapabilityRoleForUser.mockResolvedValue({
      role: "developer",
      workspaceId: "workspace-123",
    });
    script.selectResults = [[{ id: "workspace-123", userId: "owner-1" }], []];

    await expect(
      revokeApiKeyForUser("user-2", "key-1", "workspace-123", {
        actorApiKeyId: null,
      }),
    ).rejects.toMatchObject({ code: "workspace_not_found", status: 404 });
    expect(db.update).not.toHaveBeenCalled();
    expect(db.insert).not.toHaveBeenCalled();
  });

  it("honors a lock-time demotion even when an earlier role read was developer", async () => {
    process.env.WORKSPACE_DEVELOPER_BILLING_ROLES_ENABLED = "true";
    resolveWorkspaceCapabilityRoleForUser.mockResolvedValue({
      role: "developer",
      workspaceId: "workspace-123",
    });
    script.selectResults = [
      [{ id: "workspace-123", userId: "owner-1" }],
      [{ role: "billing" }],
      [lockedKey()],
    ];

    await expect(
      revokeApiKeyForUser("user-1", "key-1", "workspace-123", {
        actorApiKeyId: "developer-key",
      }),
    ).rejects.toMatchObject({ code: "workspace_not_found", status: 404 });

    expect(db.update).not.toHaveBeenCalled();
    expect(db.insert).not.toHaveBeenCalled();
    expect(script.updateValues).toEqual([]);
    expect(script.insertValues).toEqual([]);
  });

  it("uses a revoked-at CAS and writes one audit event for a successful revoke", async () => {
    script.selectResults = [
      [{ id: "workspace-123", userId: "user-1" }],
      [lockedKey()],
    ];
    script.updateResults = [[{ id: "key-1" }]];

    await expect(
      revokeApiKeyForUser("user-1", "key-1", "workspace-123", {
        actorApiKeyId: "manager-1",
      }),
    ).resolves.toEqual({ deleted: true });
    expect(script.insertValues).toContainEqual(
      expect.objectContaining({
        action: "revoke",
        actorApiKeyId: "manager-1",
        targetApiKeyId: "key-1",
        userId: "user-1",
      }),
    );
  });

  it("does not write a duplicate audit event when a concurrent revoke loses the CAS", async () => {
    script.selectResults = [
      [{ id: "workspace-123", userId: "user-1" }],
      [lockedKey()],
    ];
    script.insertResults = [[]];

    await expect(
      revokeApiKeyForUser("user-1", "key-1", "workspace-123", {
        actorApiKeyId: "manager-1",
      }),
    ).resolves.toEqual({ error: "API key not found." });
    expect(db.insert).not.toHaveBeenCalled();
  });
});

describe("workspace-scoped API key disable and enable authorization", () => {
  function lockedKey(
    overrides: Record<string, unknown> = {},
  ): Record<string, unknown> {
    return {
      canManageKeys: false,
      creatorUserId: "user-1",
      id: "key-1",
      ...overrides,
    };
  }

  it.each([
    {
      creatorUserId: "user-1",
      disabled: true,
      disabledAt: new Date("2026-09-26T12:00:00.000Z"),
      label: "disable their own ordinary key",
    },
    {
      creatorUserId: null,
      disabled: false,
      disabledAt: null,
      label: "enable a legacy creator-null ordinary key in their user scope",
    },
  ])(
    "allows an enabled developer to $label",
    async ({ creatorUserId, disabled, disabledAt }) => {
      process.env.WORKSPACE_DEVELOPER_BILLING_ROLES_ENABLED = "true";
      script.selectResults = [
        [{ id: "workspace-123", userId: "owner-1" }],
        [{ role: "developer" }],
        [lockedKey({ creatorUserId })],
      ];
      script.updateResults = [[{ disabledAt, id: "key-1" }]];

      await expect(
        setApiKeyDisabledForUser("user-1", "key-1", disabled, "workspace-123"),
      ).resolves.toEqual({
        disabledAt: disabledAt?.toISOString() ?? null,
        id: "key-1",
      });

      expect(db.update).toHaveBeenCalledOnce();
      expect(script.updateValues).toEqual([
        expect.objectContaining({
          disabledAt: disabled ? expect.any(Date) : null,
        }),
      ]);
      expect(db.insert).not.toHaveBeenCalled();
    },
  );

  it.each([
    {
      key: lockedKey({ canManageKeys: true }),
      label: "a management key",
    },
    {
      key: lockedKey({ creatorUserId: "user-2" }),
      label: "a key attributed to another member",
    },
  ])(
    "denies a developer mutating $label without side effects",
    async ({ key }) => {
      process.env.WORKSPACE_DEVELOPER_BILLING_ROLES_ENABLED = "true";
      script.selectResults = [
        [{ id: "workspace-123", userId: "owner-1" }],
        [{ role: "developer" }],
        [key],
      ];

      await expect(
        setApiKeyDisabledForUser("user-1", "key-1", true, "workspace-123"),
      ).rejects.toMatchObject({ code: "workspace_not_found", status: 404 });

      expect(db.update).not.toHaveBeenCalled();
      expect(db.insert).not.toHaveBeenCalled();
      expect(script.updateValues).toEqual([]);
      expect(script.insertValues).toEqual([]);
    },
  );

  it.each([
    { enabled: "true", label: "billing", membership: [{ role: "billing" }] },
    {
      enabled: "false",
      label: "a disabled developer role",
      membership: [{ role: "developer" }],
    },
    {
      enabled: "true",
      label: "an unknown role",
      membership: [{ role: "support_operator" }],
    },
    { enabled: "true", label: "missing membership", membership: [] },
  ])(
    "fails closed for $label before update or audit side effects",
    async ({ enabled, membership }) => {
      process.env.WORKSPACE_DEVELOPER_BILLING_ROLES_ENABLED = enabled;
      script.selectResults = [
        [{ id: "workspace-123", userId: "owner-1" }],
        membership,
        [lockedKey()],
      ];

      await expect(
        setApiKeyDisabledForUser("user-1", "key-1", true, "workspace-123"),
      ).rejects.toMatchObject({ code: "workspace_not_found", status: 404 });

      expect(db.update).not.toHaveBeenCalled();
      expect(db.insert).not.toHaveBeenCalled();
      expect(script.updateValues).toEqual([]);
      expect(script.insertValues).toEqual([]);
    },
  );

  it.each(["owner", "admin"] as const)(
    "preserves %s disable compatibility for shared and management keys",
    async (role) => {
      script.selectResults = [
        [
          {
            id: "workspace-123",
            userId: role === "owner" ? "user-1" : "owner-1",
          },
        ],
        ...(role === "admin" ? [[{ role: "admin" }]] : []),
        [
          lockedKey({
            canManageKeys: role === "owner",
            creatorUserId: "user-2",
          }),
        ],
      ];
      const disabledAt = new Date("2026-09-26T12:00:00.000Z");
      script.updateResults = [[{ disabledAt, id: "key-1" }]];

      await expect(
        setApiKeyDisabledForUser("user-1", "key-1", true, "workspace-123"),
      ).resolves.toEqual({
        disabledAt: disabledAt.toISOString(),
        id: "key-1",
      });
      expect(db.update).toHaveBeenCalledOnce();
      expect(db.insert).not.toHaveBeenCalled();
    },
  );

  it("keeps personal-key disable and enable independent of workspace policy", async () => {
    script.updateResults = [[{ disabledAt: null, id: "personal-key" }]];

    await expect(
      setApiKeyDisabledForUser("user-1", "personal-key", false, null),
    ).resolves.toEqual({ disabledAt: null, id: "personal-key" });

    expect(db.select).not.toHaveBeenCalled();
    expect(db.update).toHaveBeenCalledOnce();
    expect(db.insert).not.toHaveBeenCalled();
  });

  it("aborts before mutation when membership is removed under lock", async () => {
    process.env.WORKSPACE_DEVELOPER_BILLING_ROLES_ENABLED = "true";
    resolveWorkspaceCapabilityRoleForUser.mockResolvedValue({
      role: "developer",
      workspaceId: "workspace-123",
    });
    script.selectResults = [[{ id: "workspace-123", userId: "owner-1" }], []];

    await expect(
      setApiKeyDisabledForUser("user-1", "key-1", true, "workspace-123"),
    ).rejects.toMatchObject({ code: "workspace_not_found", status: 404 });

    expect(db.update).not.toHaveBeenCalled();
    expect(db.insert).not.toHaveBeenCalled();
    expect(script.updateValues).toEqual([]);
    expect(script.insertValues).toEqual([]);
  });

  it("honors a lock-time demotion before enabling a key", async () => {
    process.env.WORKSPACE_DEVELOPER_BILLING_ROLES_ENABLED = "true";
    resolveWorkspaceCapabilityRoleForUser.mockResolvedValue({
      role: "developer",
      workspaceId: "workspace-123",
    });
    script.selectResults = [
      [{ id: "workspace-123", userId: "owner-1" }],
      [{ role: "billing" }],
      [lockedKey()],
    ];

    await expect(
      setApiKeyDisabledForUser("user-1", "key-1", false, "workspace-123"),
    ).rejects.toMatchObject({ code: "workspace_not_found", status: 404 });

    expect(db.update).not.toHaveBeenCalled();
    expect(db.insert).not.toHaveBeenCalled();
    expect(script.updateValues).toEqual([]);
    expect(script.insertValues).toEqual([]);
  });

  it.each([
    {
      action: "disable",
      disabled: true,
      disabledAt: new Date("2026-09-26T12:00:00.000Z"),
    },
    {
      action: "enable",
      disabled: false,
      disabledAt: null,
    },
  ] as const)(
    "writes exactly one $action audit event inside the current-user transaction",
    async ({ action, disabled, disabledAt }) => {
      script.selectResults = [
        [{ id: "workspace-123", userId: "user-1" }],
        [lockedKey()],
      ];
      script.updateResults = [[{ disabledAt, id: "key-1" }]];

      await expect(
        setApiKeyDisabledForCurrentUser("key-1", disabled, "workspace-123"),
      ).resolves.toEqual({
        disabledAt: disabledAt?.toISOString() ?? null,
        id: "key-1",
      });

      expect(script.operations).toEqual([
        "transaction:start",
        "select",
        "select:for:key share",
        "select",
        "select:for:update",
        "update",
        "insert",
        "transaction:commit",
      ]);
      expect(
        script.insertValues.filter((value) => value.action === action),
      ).toEqual([
        expect.objectContaining({
          action,
          actorApiKeyId: null,
          metadata: JSON.stringify({ disabled }),
          targetApiKeyId: "key-1",
          userId: "user-1",
        }),
      ]);
    },
  );

  it.each([
    {
      label: "missing target key",
      selects: [[{ id: "workspace-123", userId: "user-1" }], []],
      updates: [],
    },
    {
      label: "denied workspace role",
      selects: [
        [{ id: "workspace-123", userId: "owner-1" }],
        [{ role: "billing" }],
        [lockedKey()],
      ],
      updates: [],
    },
    {
      label: "lost update",
      selects: [[{ id: "workspace-123", userId: "user-1" }], [lockedKey()]],
      updates: [[]],
    },
  ])(
    "does not audit a $label through the current-user wrapper",
    async ({ label, selects, updates }) => {
      process.env.WORKSPACE_DEVELOPER_BILLING_ROLES_ENABLED = "true";
      script.selectResults = selects;
      script.updateResults = updates;

      const operation = setApiKeyDisabledForCurrentUser(
        "key-1",
        true,
        "workspace-123",
      );

      if (label === "denied workspace role") {
        await expect(operation).rejects.toMatchObject({
          code: "workspace_not_found",
          status: 404,
        });
      } else {
        await expect(operation).resolves.toEqual({
          error: "API key not found.",
        });
      }

      expect(db.insert).not.toHaveBeenCalled();
      expect(script.insertValues).toEqual([]);
    },
  );

  it("rejects an audit insert failure so the disable transaction can roll back", async () => {
    const auditFailure = new Error("disable audit insert failed");
    script.selectResults = [
      [{ id: "workspace-123", userId: "user-1" }],
      [lockedKey()],
    ];
    script.updateResults = [
      [{ disabledAt: new Date("2026-09-26T12:00:00.000Z"), id: "key-1" }],
    ];
    script.insertErrors = [auditFailure];

    await expect(
      setApiKeyDisabledForCurrentUser("key-1", true, "workspace-123"),
    ).rejects.toBe(auditFailure);

    expect(script.insertValues).toContainEqual(
      expect.objectContaining({
        action: "disable",
        targetApiKeyId: "key-1",
      }),
    );
    expect(script.operations).toContain("transaction:rollback");
    expect(script.operations).not.toContain("transaction:commit");
  });

  it("keeps the direct Management caller compatible without an audit insert", async () => {
    script.selectResults = [
      [{ id: "workspace-123", userId: "user-1" }],
      [lockedKey({ canManageKeys: true, creatorUserId: "user-2" })],
    ];
    script.updateResults = [
      [{ disabledAt: new Date("2026-09-26T12:00:00.000Z"), id: "key-1" }],
    ];

    await expect(
      setApiKeyDisabledForUser("user-1", "key-1", true, "workspace-123"),
    ).resolves.toMatchObject({ id: "key-1" });

    expect(db.update).toHaveBeenCalledOnce();
    expect(db.insert).not.toHaveBeenCalled();
    expect(script.insertValues).toEqual([]);
  });
});

describe("workspace-scoped API key monthly-cap authorization", () => {
  function lockedKey(
    overrides: Record<string, unknown> = {},
  ): Record<string, unknown> {
    return {
      canManageKeys: false,
      creatorUserId: "user-1",
      id: "key-1",
      ...overrides,
    };
  }

  function updatedCap(
    monthlyBudgetMicroUsd: number | null = 25_000_000,
  ): Record<string, unknown> {
    return {
      id: "key-1",
      monthlyBudgetMicroUsd,
      openRouterId: 42,
    };
  }

  it.each([
    { creatorUserId: "user-1", label: "their own ordinary key" },
    {
      creatorUserId: null,
      label: "a legacy creator-null ordinary key in their user scope",
    },
  ])(
    "allows an enabled developer to update $label",
    async ({ creatorUserId }) => {
      process.env.WORKSPACE_DEVELOPER_BILLING_ROLES_ENABLED = "true";
      script.selectResults = [
        [{ id: "workspace-123", userId: "owner-1" }],
        [{ role: "developer" }],
        [lockedKey({ creatorUserId })],
      ];
      script.updateResults = [[updatedCap()]];

      await expect(
        setApiKeyMonthlyCapForUser("user-1", "key-1", "25", "workspace-123"),
      ).resolves.toEqual(updatedCap());

      expect(db.update).toHaveBeenCalledOnce();
      expect(script.updateValues).toEqual([
        { monthlyBudgetMicroUsd: 25_000_000 },
      ]);
      expect(db.insert).not.toHaveBeenCalled();
    },
  );

  it.each([
    {
      key: lockedKey({ canManageKeys: true }),
      label: "a management key",
    },
    {
      key: lockedKey({ creatorUserId: "user-2" }),
      label: "a key attributed to another member",
    },
  ])(
    "denies a developer changing the monthly cap for $label without side effects",
    async ({ key }) => {
      process.env.WORKSPACE_DEVELOPER_BILLING_ROLES_ENABLED = "true";
      script.selectResults = [
        [{ id: "workspace-123", userId: "owner-1" }],
        [{ role: "developer" }],
        [key],
      ];

      await expect(
        setApiKeyMonthlyCapForUser("user-1", "key-1", "25", "workspace-123"),
      ).rejects.toMatchObject({ code: "workspace_not_found", status: 404 });

      expect(db.update).not.toHaveBeenCalled();
      expect(db.insert).not.toHaveBeenCalled();
      expect(script.updateValues).toEqual([]);
      expect(script.insertValues).toEqual([]);
    },
  );

  it.each([
    { enabled: "true", label: "billing", membership: [{ role: "billing" }] },
    {
      enabled: "false",
      label: "a disabled developer role",
      membership: [{ role: "developer" }],
    },
    {
      enabled: "true",
      label: "an unknown role",
      membership: [{ role: "support_operator" }],
    },
    { enabled: "true", label: "missing membership", membership: [] },
  ])(
    "fails closed for $label before monthly-cap update or audit side effects",
    async ({ enabled, membership }) => {
      process.env.WORKSPACE_DEVELOPER_BILLING_ROLES_ENABLED = enabled;
      script.selectResults = [
        [{ id: "workspace-123", userId: "owner-1" }],
        membership,
        [lockedKey()],
      ];

      await expect(
        setApiKeyMonthlyCapForUser("user-1", "key-1", "25", "workspace-123"),
      ).rejects.toMatchObject({ code: "workspace_not_found", status: 404 });

      expect(db.update).not.toHaveBeenCalled();
      expect(db.insert).not.toHaveBeenCalled();
      expect(script.updateValues).toEqual([]);
      expect(script.insertValues).toEqual([]);
    },
  );

  it.each(["owner", "admin"] as const)(
    "preserves %s monthly-cap compatibility for shared management keys",
    async (role) => {
      script.selectResults = [
        [
          {
            id: "workspace-123",
            userId: role === "owner" ? "user-1" : "owner-1",
          },
        ],
        ...(role === "admin" ? [[{ role: "admin" }]] : []),
        [lockedKey({ canManageKeys: true, creatorUserId: "user-2" })],
      ];
      script.updateResults = [[updatedCap()]];

      await expect(
        setApiKeyMonthlyCapForUser("user-1", "key-1", "25", "workspace-123"),
      ).resolves.toEqual(updatedCap());
      expect(db.update).toHaveBeenCalledOnce();
      expect(db.insert).not.toHaveBeenCalled();
    },
  );

  it("keeps personal-key monthly-cap changes independent of workspace policy", async () => {
    script.updateResults = [[updatedCap(null)]];

    await expect(
      setApiKeyMonthlyCapForUser("user-1", "key-1", null, null),
    ).resolves.toEqual(updatedCap(null));

    expect(db.select).not.toHaveBeenCalled();
    expect(db.update).toHaveBeenCalledOnce();
    expect(script.updateValues).toEqual([{ monthlyBudgetMicroUsd: null }]);
    expect(db.insert).not.toHaveBeenCalled();
  });

  it("preserves legacy invalid-amount normalization after authorization", async () => {
    script.selectResults = [
      [{ id: "workspace-123", userId: "user-1" }],
      [lockedKey()],
    ];
    script.updateResults = [[updatedCap(null)]];

    await expect(
      setApiKeyMonthlyCapForUser(
        "user-1",
        "key-1",
        "not-a-dollar-amount",
        "workspace-123",
      ),
    ).resolves.toEqual(updatedCap(null));

    expect(script.updateValues).toEqual([{ monthlyBudgetMicroUsd: null }]);
    expect(db.insert).not.toHaveBeenCalled();
  });

  it("aborts before mutation when membership is removed under lock", async () => {
    process.env.WORKSPACE_DEVELOPER_BILLING_ROLES_ENABLED = "true";
    script.selectResults = [[{ id: "workspace-123", userId: "owner-1" }], []];

    await expect(
      setApiKeyMonthlyCapForUser("user-1", "key-1", "25", "workspace-123"),
    ).rejects.toMatchObject({ code: "workspace_not_found", status: 404 });

    expect(db.update).not.toHaveBeenCalled();
    expect(db.insert).not.toHaveBeenCalled();
    expect(script.updateValues).toEqual([]);
    expect(script.insertValues).toEqual([]);
  });

  it("honors a lock-time demotion before changing the monthly cap", async () => {
    process.env.WORKSPACE_DEVELOPER_BILLING_ROLES_ENABLED = "true";
    script.selectResults = [
      [{ id: "workspace-123", userId: "owner-1" }],
      [{ role: "billing" }],
      [lockedKey()],
    ];

    await expect(
      setApiKeyMonthlyCapForUser("user-1", "key-1", "25", "workspace-123"),
    ).rejects.toMatchObject({ code: "workspace_not_found", status: 404 });

    expect(db.update).not.toHaveBeenCalled();
    expect(db.insert).not.toHaveBeenCalled();
    expect(script.updateValues).toEqual([]);
    expect(script.insertValues).toEqual([]);
  });
});

describe("atomic API key monthly-cap audit", () => {
  const lockedKey = (overrides: Record<string, unknown> = {}) => ({
    canManageKeys: false,
    creatorUserId: "user-1",
    id: "key-1",
    ...overrides,
  });

  const updatedCap = (
    monthlyBudgetMicroUsd: number | null = 25_000_000,
  ): Record<string, unknown> => ({
    id: "key-1",
    monthlyBudgetMicroUsd,
    openRouterId: 42,
  });

  it.each([
    {
      label: "personal key",
      selects: [] as Array<Array<Record<string, unknown>>>,
      workspaceScope: null,
    },
    {
      label: "Workspace key",
      selects: [[{ id: "workspace-123", userId: "user-1" }], [lockedKey()]],
      workspaceScope: "workspace-123",
    },
  ])(
    "writes exactly one update audit with normalized cap metadata for a $label",
    async ({ selects, workspaceScope }) => {
      script.selectResults = selects;
      script.updateResults = [[updatedCap()]];

      await expect(
        setApiKeyMonthlyCapForCurrentUser("key-1", "25", workspaceScope),
      ).resolves.toEqual(updatedCap());

      expect(
        script.insertValues.filter((value) => value.action === "update"),
      ).toEqual([
        expect.objectContaining({
          action: "update",
          actorApiKeyId: null,
          metadata: JSON.stringify({ monthlyBudgetMicroUsd: 25_000_000 }),
          targetApiKeyId: "key-1",
          userId: "user-1",
        }),
      ]);
      expect(script.operations.at(-1)).toBe("transaction:commit");
    },
  );

  it("rolls back the monthly-cap update when its audit insert fails", async () => {
    const auditFailure = new Error("monthly-cap audit insert failed");
    script.updateResults = [[updatedCap()]];
    script.insertErrors = [auditFailure];

    await expect(
      setApiKeyMonthlyCapForCurrentUser("key-1", "25", null),
    ).rejects.toBe(auditFailure);

    expect(script.insertValues).toContainEqual(
      expect.objectContaining({
        action: "update",
        metadata: JSON.stringify({ monthlyBudgetMicroUsd: 25_000_000 }),
        targetApiKeyId: "key-1",
      }),
    );
    expect(script.operations).toContain("transaction:rollback");
    expect(script.operations).not.toContain("transaction:commit");
  });

  it.each([
    {
      expected: "reject",
      label: "denied Workspace role",
      selects: [
        [{ id: "workspace-123", userId: "owner-1" }],
        [{ role: "billing" }],
        [lockedKey()],
      ],
      updates: [] as Array<Array<Record<string, unknown>>>,
    },
    {
      expected: "not-found-result",
      label: "missing target key",
      selects: [[{ id: "workspace-123", userId: "user-1" }], []],
      updates: [] as Array<Array<Record<string, unknown>>>,
    },
    {
      expected: "not-found-result",
      label: "lost update",
      selects: [[{ id: "workspace-123", userId: "user-1" }], [lockedKey()]],
      updates: [[]],
    },
  ])("does not audit a $label", async ({ expected, selects, updates }) => {
    process.env.WORKSPACE_DEVELOPER_BILLING_ROLES_ENABLED = "true";
    script.selectResults = selects;
    script.updateResults = updates;

    const operation = setApiKeyMonthlyCapForCurrentUser(
      "key-1",
      "25",
      "workspace-123",
    );

    if (expected === "reject") {
      await expect(operation).rejects.toMatchObject({ status: 404 });
    } else {
      await expect(operation).resolves.toEqual({
        error: "API key not found.",
      });
    }

    expect(db.insert).not.toHaveBeenCalled();
    expect(script.insertValues).toEqual([]);
  });

  it("keeps direct monthly-cap callers compatible without an audit descriptor", async () => {
    script.updateResults = [[updatedCap(null)]];

    await expect(
      setApiKeyMonthlyCapForUser("user-1", "key-1", null, null),
    ).resolves.toEqual(updatedCap(null));

    expect(script.updateValues).toEqual([{ monthlyBudgetMicroUsd: null }]);
    expect(db.insert).not.toHaveBeenCalled();
    expect(script.insertValues).toEqual([]);
  });
});

describe("workspace API key capability authentication", () => {
  function workspaceAuthenticationRow(
    overrides: Record<string, unknown> = {},
  ): Record<string, unknown> {
    return {
      allowedModels: null,
      budgetResetInterval: null,
      canManageKeys: false,
      creatorUserId: "user-2",
      disabledAt: null,
      expiresAt: null,
      id: "api-key-1",
      includeByokUsageInLimits: true,
      keyHash: "hash-1",
      lastUsedAt: null,
      monthlyBudgetMicroUsd: null,
      name: "Workspace inference key",
      requestsPerMinute: null,
      resolvedWorkspaceId: "workspace-123",
      userId: "user-2",
      workspaceId: "workspace-123",
      workspaceOwnerUserId: "user-1",
      ...overrides,
    };
  }

  function lockedInferenceKey(
    overrides: Record<string, unknown> = {},
  ): Record<string, unknown> {
    return {
      canManageKeys: false,
      creatorUserId: "user-2",
      disabledAt: null,
      expiresAt: null,
      name: "Workspace inference key",
      revokedAt: null,
      userId: "user-2",
      workspaceId: "workspace-123",
      ...overrides,
    };
  }

  it("freshly authorizes an enabled developer's exact active ordinary key", async () => {
    process.env.WORKSPACE_DEVELOPER_BILLING_ROLES_ENABLED = "true";
    script.selectResults = [
      [{ id: "workspace-123", userId: "user-1" }],
      [{ role: "developer" }],
      [lockedInferenceKey()],
    ];

    await expect(
      isApiKeyInferenceStillAuthorized({
        apiKeyId: "api-key-1",
        creatorUserId: "user-2",
        workspaceId: "workspace-123",
      }),
    ).resolves.toBe(true);
    expect(script.operations).toEqual([
      "transaction:start",
      "select",
      "select:for:update",
      "select",
      "select:for:update",
      "select",
      "select:for:update",
      "transaction:commit",
    ]);
  });

  it("excludes Workspace BYOK for an enabled developer after the same fresh checks", async () => {
    process.env.WORKSPACE_DEVELOPER_BILLING_ROLES_ENABLED = "true";
    script.selectResults = [
      [{ id: "workspace-123", userId: "user-1" }],
      [{ role: "developer" }],
      [lockedInferenceKey()],
    ];

    await expect(
      resolveApiKeyInferenceExternalWorkAuthorization({
        apiKeyId: "api-key-1",
        creatorUserId: "user-2",
        workspaceId: "workspace-123",
      }),
    ).resolves.toBe("exclude_workspace_byok");
  });

  it("preserves Workspace BYOK eligibility for a legacy inference member", async () => {
    script.selectResults = [
      [{ id: "workspace-123", userId: "user-1" }],
      [{ role: "member" }],
      [lockedInferenceKey()],
    ];

    await expect(
      resolveApiKeyInferenceExternalWorkAuthorization({
        apiKeyId: "api-key-1",
        creatorUserId: "user-2",
        workspaceId: "workspace-123",
      }),
    ).resolves.toBe("allow_workspace_byok");
  });

  it.each([
    { label: "removed member", membership: [], role: null },
    { label: "billing member", membership: [{ role: "billing" }], role: "billing" },
    { label: "unknown member", membership: [{ role: "contractor" }], role: "contractor" },
  ])("freshly denies a $label before loading the key", async ({ membership }) => {
    process.env.WORKSPACE_DEVELOPER_BILLING_ROLES_ENABLED = "true";
    script.selectResults = [
      [{ id: "workspace-123", userId: "user-1" }],
      membership,
    ];

    await expect(
      isApiKeyInferenceStillAuthorized({
        apiKeyId: "api-key-1",
        creatorUserId: "user-2",
        workspaceId: "workspace-123",
      }),
    ).resolves.toBe(false);
    expect(db.select).toHaveBeenCalledTimes(2);
    expect(script.operations.at(-1)).toBe("transaction:commit");
  });

  it.each([
    { label: "management", overrides: { canManageKeys: true } },
    { label: "disabled", overrides: { disabledAt: new Date("2026-09-27T00:00:00.000Z") } },
    { label: "revoked", overrides: { revokedAt: new Date("2026-09-27T00:00:00.000Z") } },
    { label: "expired", overrides: { expiresAt: new Date("2026-09-26T00:00:00.000Z") } },
    { label: "wrong workspace", overrides: { workspaceId: "workspace-other" } },
  ])("freshly denies a $label key", async ({ overrides }) => {
    script.selectResults = [
      [{ id: "workspace-123", userId: "user-1" }],
      [{ role: "member" }],
      [lockedInferenceKey(overrides)],
    ];

    await expect(
      isApiKeyInferenceStillAuthorized({
        apiKeyId: "api-key-1",
        creatorUserId: "user-2",
        now: new Date("2026-09-27T01:00:00.000Z"),
        workspaceId: "workspace-123",
      }),
    ).resolves.toBe(false);
  });

  it("preserves an exact active personal inference key", async () => {
    script.selectResults = [
      [lockedInferenceKey({ creatorUserId: null, userId: "user-2", workspaceId: null })],
    ];

    await expect(
      isApiKeyInferenceStillAuthorized({
        apiKeyId: "api-key-1",
        creatorUserId: "user-2",
        workspaceId: null,
      }),
    ).resolves.toBe(true);
    expect(db.select).toHaveBeenCalledTimes(1);
  });

  it("invalidates an inference key immediately after its workspace member loses access", async () => {
    script.selectResults = [[workspaceAuthenticationRow()], []];

    await expect(findUserIdByApiKey("sk-agw_member")).resolves.toEqual({
      disabled: true,
    });
    expect(db.update).not.toHaveBeenCalled();
  });

  it("allows an ordinary key while its member creator retains inference_execute", async () => {
    script.selectResults = [
      [workspaceAuthenticationRow({ allowedModels: "openai/gpt-4o" })],
      [{ role: "member" }],
    ];

    await expect(findUserIdByApiKey("sk-agw_member")).resolves.toMatchObject({
      apiKeyId: "api-key-1",
      canManageKeys: false,
      creatorUserId: "user-2",
      userId: "user-2",
      workspaceId: "workspace-123",
    });
    expect(db.update).toHaveBeenCalledTimes(1);
  });

  it("allows an ordinary key for an explicitly enabled developer", async () => {
    process.env.WORKSPACE_DEVELOPER_BILLING_ROLES_ENABLED = "true";
    script.selectResults = [
      [workspaceAuthenticationRow()],
      [{ role: "developer" }],
    ];

    await expect(findUserIdByApiKey("sk-agw_developer")).resolves.toMatchObject(
      {
        apiKeyId: "api-key-1",
        canManageKeys: false,
        creatorUserId: "user-2",
        workspaceId: "workspace-123",
      },
    );
    expect(db.update).toHaveBeenCalledTimes(1);
  });

  it.each([
    { label: "billing", role: "billing", enabled: "true" },
    { label: "disabled developer", role: "developer", enabled: "false" },
    { label: "unknown role", role: "contractor", enabled: "true" },
  ])(
    "denies an ordinary key for $label without updating lastUsedAt",
    async ({ role, enabled }) => {
      process.env.WORKSPACE_DEVELOPER_BILLING_ROLES_ENABLED = enabled;
      script.selectResults = [[workspaceAuthenticationRow()], [{ role }]];

      await expect(findUserIdByApiKey(`sk-agw_${role}`)).resolves.toEqual({
        disabled: true,
      });
      expect(db.update).not.toHaveBeenCalled();
      expect(script.updateValues).toEqual([]);
    },
  );

  it("denies an ordinary key with missing membership without updating lastUsedAt", async () => {
    process.env.WORKSPACE_DEVELOPER_BILLING_ROLES_ENABLED = "true";
    script.selectResults = [[workspaceAuthenticationRow()], []];

    await expect(findUserIdByApiKey("sk-agw_missing")).resolves.toEqual({
      disabled: true,
    });
    expect(db.update).not.toHaveBeenCalled();
    expect(script.updateValues).toEqual([]);
  });

  it("requires shared_key_use for a management key and denies developer", async () => {
    process.env.WORKSPACE_DEVELOPER_BILLING_ROLES_ENABLED = "true";
    script.selectResults = [
      [workspaceAuthenticationRow({ canManageKeys: true, userId: "user-1" })],
      [{ role: "developer" }],
    ];

    await expect(findUserIdByApiKey("sk-agw_management")).resolves.toEqual({
      disabled: true,
    });
    expect(db.update).not.toHaveBeenCalled();
    expect(script.updateValues).toEqual([]);
  });

  it.each(["owner", "admin"] as const)(
    "preserves %s management-key authentication",
    async (role) => {
      const creatorUserId = role === "owner" ? "user-1" : "user-2";
      script.selectResults = [
        [
          workspaceAuthenticationRow({
            canManageKeys: true,
            creatorUserId,
            userId: "user-1",
          }),
        ],
        ...(role === "admin" ? [[{ role: "admin" }]] : []),
      ];

      await expect(findUserIdByApiKey(`sk-agw_${role}`)).resolves.toMatchObject(
        {
          apiKeyId: "api-key-1",
          canManageKeys: true,
          creatorUserId,
          workspaceId: "workspace-123",
        },
      );
      expect(db.update).toHaveBeenCalledTimes(1);
    },
  );

  it("rejects retired browser-issued chat keys before updating usage", async () => {
    script.selectResults = [
      [
        {
          allowedModels: null,
          canManageKeys: false,
          creatorUserId: null,
          disabledAt: null,
          expiresAt: null,
          id: "legacy-chat-key",
          includeByokUsageInLimits: true,
          keyHash: "hash-1",
          lastUsedAt: null,
          monthlyBudgetMicroUsd: null,
          name: "__chat_platform__",
          requestsPerMinute: 240,
          resolvedWorkspaceId: null,
          userId: "user-1",
          workspaceId: null,
          workspaceOwnerUserId: null,
        },
      ],
    ];

    await expect(findUserIdByApiKey("sk-agw_legacy")).resolves.toBeNull();
    expect(db.update).not.toHaveBeenCalled();
  });

  it("rejects a delegated management key after its creator loses admin role", async () => {
    script.selectResults = [
      [
        workspaceAuthenticationRow({
          canManageKeys: true,
          name: "Delegated management key",
          userId: "user-1",
        }),
      ],
      [{ role: "member" }],
    ];

    await expect(findUserIdByApiKey("sk-agw_delegated")).resolves.toEqual({
      disabled: true,
    });
    expect(db.update).not.toHaveBeenCalled();
  });
});

describe("OpenRouter auth-code API key workspace handoff", () => {
  it("rejects an unknown workspace before storing an auth code", async () => {
    resolveWorkspaceCapabilityRoleForUser.mockResolvedValue(null);

    await expect(
      createApiKeyAuthCodeForCurrentUser({
        workspace_id: "missing-workspace",
      }),
    ).rejects.toMatchObject({
      status: 404,
    });

    expect(resolveWorkspaceCapabilityRoleForUser).toHaveBeenCalledWith(
      "user-1",
      "missing-workspace",
    );
    expect(resolveWorkspaceRoleForUser).not.toHaveBeenCalled();
    expect(cryptoSpies.randomBytes).not.toHaveBeenCalled();
    expect(db.insert).not.toHaveBeenCalled();
  });

  it.each([
    { enabled: "true", label: "billing", role: "billing" },
    {
      enabled: "false",
      label: "a feature-disabled developer",
      role: "developer",
    },
    {
      enabled: "true",
      label: "an unknown persisted role",
      role: "support_operator",
    },
  ])(
    "rejects $label before generating or storing a workspace auth code",
    async ({ enabled, role }) => {
      process.env.WORKSPACE_DEVELOPER_BILLING_ROLES_ENABLED = enabled;
      resolveWorkspaceCapabilityRoleForUser.mockResolvedValue({
        role,
        workspaceId: "workspace-123",
      });

      await expect(
        createApiKeyAuthCodeForCurrentUser({
          workspace_id: "workspace-slug",
        }),
      ).rejects.toMatchObject({ status: 404 });

      expect(resolveWorkspaceCapabilityRoleForUser).toHaveBeenCalledWith(
        "user-1",
        "workspace-slug",
      );
      expect(cryptoSpies.randomBytes).not.toHaveBeenCalled();
      expect(db.insert).not.toHaveBeenCalled();
      expect(script.insertValues).toEqual([]);
      expect(resolveWorkspaceRoleForUser).not.toHaveBeenCalled();
    },
  );

  it.each(["owner", "admin", "member", "viewer"] as const)(
    "keeps %s workspace auth-code issuance compatible with central policy",
    async (role) => {
      resolveWorkspaceCapabilityRoleForUser.mockResolvedValue({
        role,
        workspaceId: "workspace-123",
      });
      script.selectResults =
        role === "owner"
          ? [[{ id: "workspace-123", userId: "user-1" }]]
          : [
              [{ id: "workspace-123", userId: "owner-1" }],
              [{ role }],
            ];
      script.insertResults = [
        [
          {
            code: `agw_code_${role}`,
            createdAt: new Date("2099-07-05T10:00:00.000Z"),
            expiresAt: new Date("2099-07-05T10:10:00.000Z"),
          },
        ],
      ];

      await expect(
        createApiKeyAuthCodeForCurrentUser({
          workspace_id: "workspace-slug",
        }),
      ).resolves.toMatchObject({ code: `agw_code_${role}` });

      expect(cryptoSpies.randomBytes).toHaveBeenCalledOnce();
      expect(resolveWorkspaceRoleForUser).not.toHaveBeenCalled();
      expect(script.insertValues).toHaveLength(1);
      expect(script.insertValues[0]).toMatchObject({
        userId: "user-1",
        workspaceId: "workspace-123",
      });
    },
  );

  it("allows an explicitly enabled developer to issue a workspace auth code", async () => {
    process.env.WORKSPACE_DEVELOPER_BILLING_ROLES_ENABLED = "true";
    resolveWorkspaceCapabilityRoleForUser.mockResolvedValue({
      role: "developer",
      workspaceId: "workspace-123",
    });
    script.selectResults = [
      [{ id: "workspace-123", userId: "owner-1" }],
      [{ role: "developer" }],
    ];
    script.insertResults = [
      [
        {
          code: "agw_code_developer",
          createdAt: new Date("2099-07-05T10:00:00.000Z"),
          expiresAt: new Date("2099-07-05T10:10:00.000Z"),
        },
      ],
    ];

    await expect(
      createApiKeyAuthCodeForCurrentUser({
        workspace_id: "workspace-slug",
      }),
    ).resolves.toMatchObject({ code: "agw_code_developer" });

    expect(cryptoSpies.randomBytes).toHaveBeenCalledOnce();
    expect(resolveWorkspaceRoleForUser).not.toHaveBeenCalled();
    expect(script.insertValues).toHaveLength(1);
    expect(script.insertValues[0]).toMatchObject({
      userId: "user-1",
      workspaceId: "workspace-123",
    });
  });

  it("rejects auth-code issuance when the developer membership is removed under lock", async () => {
    process.env.WORKSPACE_DEVELOPER_BILLING_ROLES_ENABLED = "true";
    resolveWorkspaceCapabilityRoleForUser.mockResolvedValue({
      role: "developer",
      workspaceId: "workspace-123",
    });
    script.selectResults = [[{ id: "workspace-123", userId: "owner-1" }], []];

    await expect(
      createApiKeyAuthCodeForCurrentUser({ workspace_id: "workspace-slug" }),
    ).rejects.toMatchObject({ code: "workspace_not_found", status: 404 });

    expect(resolveWorkspaceRoleForUser).not.toHaveBeenCalled();
    expect(cryptoSpies.randomBytes).not.toHaveBeenCalled();
    expect(db.insert).not.toHaveBeenCalled();
    expect(script.insertValues).toEqual([]);
  });

  it("rejects auth-code issuance when the developer is demoted to billing under lock", async () => {
    process.env.WORKSPACE_DEVELOPER_BILLING_ROLES_ENABLED = "true";
    resolveWorkspaceCapabilityRoleForUser.mockResolvedValue({
      role: "developer",
      workspaceId: "workspace-123",
    });
    script.selectResults = [
      [{ id: "workspace-123", userId: "owner-1" }],
      [{ role: "billing" }],
    ];

    await expect(
      createApiKeyAuthCodeForCurrentUser({ workspace_id: "workspace-slug" }),
    ).rejects.toMatchObject({ code: "workspace_not_found", status: 404 });

    expect(resolveWorkspaceRoleForUser).not.toHaveBeenCalled();
    expect(cryptoSpies.randomBytes).not.toHaveBeenCalled();
    expect(db.insert).not.toHaveBeenCalled();
    expect(script.insertValues).toEqual([]);
  });

  it("keeps personal auth-code issuance independent of workspace roles", async () => {
    process.env.WORKSPACE_DEVELOPER_BILLING_ROLES_ENABLED = "false";
    resolveWorkspaceCapabilityRoleForUser.mockResolvedValue(null);
    script.insertResults = [
      [
        {
          code: "agw_code_personal",
          createdAt: new Date("2099-07-05T10:00:00.000Z"),
          expiresAt: new Date("2099-07-05T10:10:00.000Z"),
        },
      ],
    ];

    await expect(createApiKeyAuthCodeForCurrentUser()).resolves.toMatchObject({
      code: "agw_code_personal",
    });

    expect(resolveWorkspaceCapabilityRoleForUser).not.toHaveBeenCalled();
    expect(resolveWorkspaceRoleForUser).not.toHaveBeenCalled();
    expect(cryptoSpies.randomBytes).toHaveBeenCalledOnce();
    expect(script.insertValues).toHaveLength(1);
    expect(script.insertValues[0]).toMatchObject({
      userId: "user-1",
      workspaceId: null,
    });
  });

  const pkceVerifier = "dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk";
  const pkceS256Challenge = "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM";

  function queueAuthCodeExchange(options: {
    challenge: string | null;
    method: "plain" | "S256" | null;
  }) {
    script.selectResults = [
      [
        {
          allowedModels: null,
          budgetResetInterval: null,
          codeChallenge: options.challenge,
          codeChallengeMethod: options.method,
          expiresAt: new Date("2099-07-05T10:10:00.000Z"),
          id: "auth-code-pkce",
          includeByokUsageInLimits: true,
          monthlyBudgetMicroUsd: null,
          name: "PKCE key",
          requestsPerMinute: null,
          tokensPerMinute: null,
          usedAt: null,
          userId: "user-1",
          workspaceId: null,
        },
      ],
    ];
    script.insertResults = [
      [createdApiKeyRow({ name: "PKCE key", workspaceId: null })],
      [{ id: "audit-pkce" }],
    ];
    script.updateResults = [[{ id: "auth-code-pkce" }]];
  }

  it("locks, creates, consumes with CAS, and audits one exchange in order", async () => {
    queueAuthCodeExchange({ challenge: null, method: null });

    await expect(
      exchangeApiKeyAuthCode({ code: "agw_code_atomic" }),
    ).resolves.toMatchObject({ id: "api-key-1", userId: "user-1" });

    expect(script.operations).toEqual([
      "transaction:start",
      "select",
      "select:for:update",
      "insert",
      "update",
      "insert",
      "transaction:commit",
    ]);
    expect(script.insertValues).toHaveLength(2);
    expect(script.insertValues[0]).toMatchObject({
      name: "PKCE key",
      userId: "user-1",
    });
    expect(script.updateValues).toHaveLength(1);
    expect(script.updateValues[0]?.usedAt).toBeInstanceOf(Date);
    expect(script.insertValues[1]).toMatchObject({
      action: "auth_code_exchange",
      targetApiKeyId: "api-key-1",
    });
    expect(
      script.insertValues.filter((value) => value.action === "create"),
    ).toHaveLength(0);
  });

  it("returns invalid_or_expired_code and rolls back when the consume CAS loses", async () => {
    queueAuthCodeExchange({ challenge: null, method: null });
    script.updateResults = [[]];

    await expect(
      exchangeApiKeyAuthCode({ code: "agw_code_lost_cas" }),
    ).resolves.toEqual({ error: "invalid_or_expired_code" });

    expect(script.insertValues).toHaveLength(1);
    expect(script.insertValues).not.toContainEqual(
      expect.objectContaining({ action: "auth_code_exchange" }),
    );
    expect(script.operations).toContain("transaction:rollback");
    expect(script.operations).not.toContain("transaction:commit");
  });

  it.each([
    {
      label: "used",
      row: { usedAt: new Date("2099-07-05T10:00:00.000Z") },
    },
    {
      label: "expired",
      row: { expiresAt: new Date("2000-01-01T00:00:00.000Z") },
    },
  ])("does not create, consume, or audit a $label code", async ({ row }) => {
    queueAuthCodeExchange({ challenge: null, method: null });
    script.selectResults[0] = [
      {
        ...script.selectResults[0]?.[0],
        ...row,
      },
    ];

    await expect(
      exchangeApiKeyAuthCode({ code: "agw_code_unusable" }),
    ).resolves.toEqual({ error: "invalid_or_expired_code" });

    expect(script.insertValues).toEqual([]);
    expect(script.updateValues).toEqual([]);
    expect(script.operations).toContain("transaction:rollback");
  });

  it("rejects a key insert failure so the transaction can roll back", async () => {
    queueAuthCodeExchange({ challenge: null, method: null });
    const insertFailure = new Error("key insert failed");
    script.insertErrors = [insertFailure];

    await expect(
      exchangeApiKeyAuthCode({ code: "agw_code_key_failure" }),
    ).rejects.toBe(insertFailure);

    expect(script.updateValues).toEqual([]);
    expect(script.insertValues).not.toContainEqual(
      expect.objectContaining({ action: "auth_code_exchange" }),
    );
    expect(script.operations).toContain("transaction:rollback");
  });

  it("rejects an audit failure so key creation and consumption roll back together", async () => {
    queueAuthCodeExchange({ challenge: null, method: null });
    const auditFailure = new Error("audit insert failed");
    script.insertErrors = [undefined, auditFailure];

    await expect(
      exchangeApiKeyAuthCode({ code: "agw_code_audit_failure" }),
    ).rejects.toBe(auditFailure);

    expect(script.updateValues).toHaveLength(1);
    expect(script.insertValues).toContainEqual(
      expect.objectContaining({ action: "auth_code_exchange" }),
    );
    expect(script.operations).toContain("transaction:rollback");
    expect(script.operations).not.toContain("transaction:commit");
  });

  it("allows only one successful response when a replay loses the consume CAS", async () => {
    const authCodeRow = {
      allowedModels: null,
      budgetResetInterval: null,
      codeChallenge: null,
      codeChallengeMethod: null,
      expiresAt: new Date("2099-07-05T10:10:00.000Z"),
      id: "auth-code-replay",
      includeByokUsageInLimits: true,
      monthlyBudgetMicroUsd: null,
      name: "Replay key",
      requestsPerMinute: null,
      tokensPerMinute: null,
      usedAt: null,
      userId: "user-1",
      workspaceId: null,
    };
    script.selectResults = [[authCodeRow], [authCodeRow]];
    script.insertResults = [
      [createdApiKeyRow({ id: "api-key-first", workspaceId: null })],
      [{ id: "audit-first" }],
      [createdApiKeyRow({ id: "api-key-replay", workspaceId: null })],
    ];
    script.updateResults = [[{ id: "auth-code-replay" }], []];

    const first = await exchangeApiKeyAuthCode({ code: "agw_code_replay" });
    const replay = await exchangeApiKeyAuthCode({ code: "agw_code_replay" });

    expect(first).toMatchObject({ id: "api-key-first" });
    expect(replay).toEqual({ error: "invalid_or_expired_code" });
    expect(
      script.insertValues.filter(
        (value) => value.action === "auth_code_exchange",
      ),
    ).toHaveLength(1);
    expect(
      script.operations.filter(
        (operation) => operation === "transaction:commit",
      ),
    ).toHaveLength(1);
    expect(
      script.operations.filter(
        (operation) => operation === "transaction:rollback",
      ),
    ).toHaveLength(1);
  });

  it("rechecks workspace capability under the auth-code transaction lock", async () => {
    process.env.WORKSPACE_DEVELOPER_BILLING_ROLES_ENABLED = "true";
    script.selectResults = [
      [
        {
          allowedModels: null,
          budgetResetInterval: null,
          codeChallenge: null,
          codeChallengeMethod: null,
          expiresAt: new Date("2099-07-05T10:10:00.000Z"),
          id: "auth-code-demoted",
          includeByokUsageInLimits: true,
          monthlyBudgetMicroUsd: null,
          name: "Demoted member key",
          requestsPerMinute: null,
          tokensPerMinute: null,
          usedAt: null,
          userId: "user-1",
          workspaceId: "workspace-123",
        },
      ],
      [{ id: "workspace-123", userId: "owner-1" }],
      [{ id: "member-row-1", role: "billing" }],
    ];

    await expect(
      exchangeApiKeyAuthCode({ code: "agw_code_demoted" }),
    ).rejects.toMatchObject({ status: 403 });

    expect(script.insertValues).toEqual([]);
    expect(script.updateValues).toEqual([]);
    expect(script.operations).toContain("transaction:rollback");
  });

  it("does not downgrade a persisted S256 challenge to request plain", async () => {
    queueAuthCodeExchange({ challenge: pkceS256Challenge, method: "S256" });

    await expect(
      exchangeApiKeyAuthCode({
        code: "agw_code_pkce",
        code_challenge_method: "plain",
        code_verifier: pkceS256Challenge,
      }),
    ).resolves.toEqual({ error: "invalid_code_verifier" });

    expect(db.insert).not.toHaveBeenCalled();
    expect(db.update).not.toHaveBeenCalled();
  });

  it("does not switch a persisted plain challenge to request S256", async () => {
    queueAuthCodeExchange({ challenge: pkceVerifier, method: "plain" });

    await expect(
      exchangeApiKeyAuthCode({
        code: "agw_code_pkce",
        code_challenge_method: "S256",
        code_verifier: pkceVerifier,
      }),
    ).resolves.toEqual({ error: "invalid_code_verifier" });

    expect(db.insert).not.toHaveBeenCalled();
    expect(db.update).not.toHaveBeenCalled();
  });

  it("exchanges a persisted S256 challenge with the correct verifier", async () => {
    queueAuthCodeExchange({ challenge: pkceS256Challenge, method: "S256" });

    await expect(
      exchangeApiKeyAuthCode({
        code: "agw_code_pkce",
        code_challenge_method: "S256",
        code_verifier: pkceVerifier,
      }),
    ).resolves.toMatchObject({ id: "api-key-1", userId: "user-1" });

    expect(db.update).toHaveBeenCalledOnce();
    expect(script.insertValues).toHaveLength(2);
  });

  it("exchanges a persisted plain challenge with the correct verifier", async () => {
    queueAuthCodeExchange({ challenge: pkceVerifier, method: "plain" });

    await expect(
      exchangeApiKeyAuthCode({
        code: "agw_code_pkce",
        code_challenge_method: "plain",
        code_verifier: pkceVerifier,
      }),
    ).resolves.toMatchObject({ id: "api-key-1", userId: "user-1" });

    expect(db.update).toHaveBeenCalledOnce();
    expect(script.insertValues).toHaveLength(2);
  });

  it("does not consume the code or insert records for a wrong verifier", async () => {
    queueAuthCodeExchange({ challenge: pkceS256Challenge, method: "S256" });

    await expect(
      exchangeApiKeyAuthCode({
        code: "agw_code_pkce",
        code_challenge_method: "S256",
        code_verifier: "wrong-verifier",
      }),
    ).resolves.toEqual({ error: "invalid_code_verifier" });

    expect(db.insert).not.toHaveBeenCalled();
    expect(db.update).not.toHaveBeenCalled();
    expect(script.insertValues).toEqual([]);
    expect(script.updateValues).toEqual([]);
  });

  it("keeps legacy auth codes without a challenge compatible", async () => {
    queueAuthCodeExchange({ challenge: null, method: null });

    await expect(
      exchangeApiKeyAuthCode({ code: "agw_code_legacy" }),
    ).resolves.toMatchObject({ id: "api-key-1", userId: "user-1" });

    expect(db.update).toHaveBeenCalledOnce();
    expect(script.insertValues).toHaveLength(2);
  });

  it("stores workspace_id on the auth code and propagates it to the exchanged API key", async () => {
    const createdAt = new Date("2099-07-05T10:00:00.000Z");
    const authCodeExpiresAt = new Date("2099-07-05T10:10:00.000Z");
    const apiKeyCreatedAt = new Date("2099-07-05T10:01:00.000Z");

    script.insertResults = [
      [
        {
          code: "agw_code_test",
          createdAt,
          expiresAt: authCodeExpiresAt,
        },
      ],
      [
        {
          allowedModels: "openai/gpt-4o",
          budgetResetInterval: "monthly",
          canManageKeys: false,
          createdAt: apiKeyCreatedAt,
          disabledAt: null,
          expiresAt: null,
          id: "api-key-1",
          includeByokUsageInLimits: true,
          keyHash: "hash-1",
          keyLast4: "abcd",
          keyPrefix: "sk-agw_1234",
          monthlyBudgetMicroUsd: 2_000_000,
          name: "Connected app key",
          requestsPerMinute: 60,
          tokensPerMinute: 80_000,
          workspaceId: "workspace-123",
        },
      ],
      [{ id: "audit-1" }],
    ];
    script.selectResults = [
      [{ id: "workspace-123", userId: "user-1" }],
      [
        {
          allowedModels: "openai/gpt-4o",
          budgetResetInterval: "monthly",
          codeChallenge: null,
          codeChallengeMethod: null,
          expiresAt: authCodeExpiresAt,
          id: "auth-code-1",
          includeByokUsageInLimits: true,
          monthlyBudgetMicroUsd: 2_000_000,
          name: "Connected app key",
          requestsPerMinute: 60,
          tokensPerMinute: 80_000,
          usedAt: null,
          userId: "user-1",
          workspaceId: "workspace-123",
        },
      ],
      [{ id: "workspace-123", userId: "user-1" }],
    ];
    script.updateResults = [[{ id: "auth-code-1" }]];

    await expect(
      createApiKeyAuthCodeForCurrentUser({
        allowedModels: "openai/gpt-4o",
        limit: "2",
        requestsPerMinute: 60,
        tokensPerMinute: 80_000,
        workspace_id: "workspace-slug",
      }),
    ).resolves.toMatchObject({
      code: "agw_code_test",
      createdAt: createdAt.toISOString(),
      expiresAt: authCodeExpiresAt.toISOString(),
    });

    expect(resolveWorkspaceCapabilityRoleForUser).toHaveBeenCalledWith(
      "user-1",
      "workspace-slug",
    );
    expect(script.insertValues[0]).toMatchObject({
      allowedModels: "openai/gpt-4o",
      tokensPerMinute: 80_000,
      workspaceId: "workspace-123",
    });

    const exchanged = await exchangeApiKeyAuthCode({ code: "agw_code_test" });

    expect(script.insertValues[1]).toMatchObject({
      creatorUserId: "user-1",
      tokensPerMinute: 80_000,
      userId: "user-1",
      workspaceId: "workspace-123",
    });
    expect(script.insertValues[2]).toMatchObject({
      action: "auth_code_exchange",
      targetApiKeyId: "api-key-1",
    });
    expect(JSON.parse(String(script.insertValues[2]?.metadata))).toMatchObject({
      workspaceId: "workspace-123",
    });
    expect(exchanged).toMatchObject({
      id: "api-key-1",
      userId: "user-1",
      workspaceId: "workspace-123",
    });
  });

  it("keeps the auth code unused when its workspace disappears before exchange", async () => {
    const expiresAt = new Date("2099-07-05T10:10:00.000Z");
    script.selectResults = [
      [
        {
          allowedModels: null,
          budgetResetInterval: null,
          codeChallenge: null,
          codeChallengeMethod: null,
          expiresAt,
          id: "auth-code-race",
          includeByokUsageInLimits: true,
          monthlyBudgetMicroUsd: null,
          name: "Race key",
          requestsPerMinute: null,
          usedAt: null,
          userId: "user-1",
          workspaceId: "workspace-123",
        },
      ],
    ];
    script.insertErrors = [
      {
        cause: {
          code: "23503",
          constraint: "api_key_workspace_id_workspace_id_fk",
        },
        name: "DrizzleQueryError",
      },
    ];

    await expect(
      exchangeApiKeyAuthCode({ code: "agw_code_race" }),
    ).resolves.toEqual({ error: "workspace_not_found" });
    expect(db.update).not.toHaveBeenCalled();
  });
});

it("keeps unknown budget usage distinct from its known subtotal in key controls", async () => {
  script.selectResults = [
    [
      {
        id: "key",
        name: "key",
        keyHash: "hash",
        keyPrefix: "sk",
        keyLast4: "test",
        createdAt: new Date(),
        disabledAt: null,
        expiresAt: null,
        lastUsedAt: null,
        workspaceId: null,
        monthlyBudgetMicroUsd: 100,
        includeByokUsageInLimits: true,
      },
    ],
  ];
  getApiKeySpendLimit.mockResolvedValueOnce({
    allowed: false,
    costMicroUsd30d: 5,
    remainingMicroUsd: 0,
    unknownCostRequests: 1,
  });
  const [row] = await listApiKeysForUser("user-1");
  expect(row).toMatchObject({
    budgetUsedMicroUsd: null,
    budgetKnownUsedMicroUsd: 5,
    unknownCostRequests: 1,
    budgetRemainingMicroUsd: 0,
    budgetExhausted: true,
  });
});

it("loads canonical spend evidence for a single-key control response", async () => {
  script.selectResults = [
    [
      {
        id: "key",
        name: "key",
        keyHash: "hash",
        keyPrefix: "sk",
        keyLast4: "test",
        createdAt: new Date(),
        disabledAt: null,
        expiresAt: null,
        lastUsedAt: null,
        workspaceId: null,
        monthlyBudgetMicroUsd: 100,
        budgetResetInterval: "weekly",
        includeByokUsageInLimits: true,
      },
    ],
  ];
  getApiKeySpendLimit.mockResolvedValueOnce({
    allowed: false,
    costMicroUsd30d: 5,
    remainingMicroUsd: 0,
    unknownCostRequests: 1,
  });
  const row = await getApiKeyForUser("user-1", "key");
  expect(row).toMatchObject({
    budgetUsedMicroUsd: null,
    budgetKnownUsedMicroUsd: 5,
    unknownCostRequests: 1,
    budgetRemainingMicroUsd: 0,
    budgetExhausted: true,
  });
  expect(getApiKeySpendLimit).toHaveBeenLastCalledWith(
    "key",
    100,
    "weekly",
    true,
  );
});
