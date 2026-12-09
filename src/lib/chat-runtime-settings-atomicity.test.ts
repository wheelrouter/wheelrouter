import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { chatRuntimeSetting, workspace, workspaceMember } from "#/db/schema";

type Row = Record<string, unknown>;

const harness = vi.hoisted(() => ({
  events: [] as string[],
  legacyRole: "admin" as string | null,
  rollbacks: 0,
  rows: new Map<unknown, Array<Array<Row>>>(),
  selections: [] as Array<{ executor: "db" | "tx"; from: unknown }>,
  upsertFailure: null as Error | null,
  upserts: [] as Array<{ executor: "db" | "tx"; values: unknown }>,
}));

function takeRows(source: unknown): Array<Row> {
  return harness.rows.get(source)?.shift() ?? [];
}

function selectChain(executor: "db" | "tx") {
  let source: unknown;
  let result: Array<Row> | undefined;
  const read = () => {
    if (!result) result = takeRows(source);
    return result;
  };
  const query = {
    for: vi.fn((mode: string) => {
      harness.events.push(`lock:${tableName(source)}:${mode}`);
      return query;
    }),
    from: vi.fn((value: unknown) => {
      source = value;
      harness.selections.push({ executor, from: value });
      harness.events.push(`select:${tableName(value)}`);
      return query;
    }),
    innerJoin: vi.fn(() => query),
    limit: vi.fn(() => query),
    then: (
      resolve: (rows: Array<Row>) => unknown,
      reject: (reason: unknown) => unknown,
    ) => Promise.resolve(read()).then(resolve, reject),
    where: vi.fn(() => query),
  };
  return query;
}

function insertChain(executor: "db" | "tx") {
  let values: unknown;
  const query = {
    onConflictDoUpdate: vi.fn(async () => {
      harness.events.push(`upsert:${executor}`);
      harness.upserts.push({ executor, values });
      if (harness.upsertFailure) throw harness.upsertFailure;
    }),
    values: vi.fn((input: unknown) => {
      values = input;
      return query;
    }),
  };
  return query;
}

function tableName(source: unknown) {
  if (source === workspace) return "workspace";
  if (source === workspaceMember) return "workspaceMember";
  if (source === chatRuntimeSetting) return "chatRuntimeSetting";
  return "unknown";
}

const tx = {
  insert: vi.fn(() => insertChain("tx")),
  select: vi.fn(() => selectChain("tx")),
};

const db = {
  insert: vi.fn(() => insertChain("db")),
  select: vi.fn(() => selectChain("db")),
  transaction: vi.fn(async (callback: (executor: typeof tx) => unknown) => {
    harness.events.push("transaction:start");
    try {
      const result = await callback(tx);
      harness.events.push("transaction:commit");
      return result;
    } catch (error) {
      harness.rollbacks += 1;
      harness.events.push("transaction:rollback");
      throw error;
    }
  }),
};

vi.mock("#/db", async (importOriginal) => ({
  ...(await importOriginal<typeof import("#/db")>()),
  db,
}));

vi.mock("#/lib/workspaces.server", async (importOriginal) => {
  const original =
    await importOriginal<typeof import("#/lib/workspaces.server")>();
  return {
    ...original,
    requireWorkspaceAdminForUser: vi.fn(async () => {
      if (harness.legacyRole === null) return { error: "not_found" as const };
      if (harness.legacyRole !== "owner" && harness.legacyRole !== "admin") {
        return { error: "forbidden" as const };
      }
      return { role: harness.legacyRole, workspaceId: "workspace-a" };
    }),
    resolveWorkspaceRoleForUser: vi.fn(async () =>
      harness.legacyRole === null
        ? null
        : { role: harness.legacyRole, workspaceId: "workspace-a" },
    ),
  };
});

const { readChatRuntimeSettingsForUser, updateChatRuntimeSettingsForUser } =
  await import("#/lib/chat-runtime-settings.server");

const workspaceRow = {
  id: "workspace-a",
  userId: "owner-a",
};
const settingsRow = {
  datetimeEnabled: true,
  enabledServerTools: ["openrouter:datetime"],
  memoryEnabled: false,
  memoryMaxMessages: 12,
};

function queue(source: unknown, ...results: Array<Array<Row>>) {
  harness.rows.set(source, results);
}

function queueWorkspaceRead(role: string, userId = "member-a") {
  if (role === "owner") {
    queue(workspace, [{ id: workspaceRow.id, userId }]);
  } else {
    queue(
      workspace,
      [],
      [{ workspaceId: workspaceRow.id }],
      [{ id: workspaceRow.id }],
    );
    queue(workspaceMember, [{ role }]);
  }
  queue(chatRuntimeSetting, [settingsRow]);
}

function settingReads() {
  return harness.selections.filter(({ from }) => from === chatRuntimeSetting);
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("WORKSPACE_DEVELOPER_BILLING_ROLES_ENABLED", "true");
  harness.events.length = 0;
  harness.legacyRole = "admin";
  harness.rollbacks = 0;
  harness.rows.clear();
  harness.selections.length = 0;
  harness.upsertFailure = null;
  harness.upserts.length = 0;
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("Chat runtime settings transaction boundaries", () => {
  it.each(["owner", "admin", "member", "viewer"])(
    "reads Workspace settings for a legacy %s after locking authorization in order",
    async (role) => {
      const userId = role === "owner" ? "owner-a" : `${role}-a`;
      harness.legacyRole = role;
      queueWorkspaceRead(role, userId);

      await expect(
        readChatRuntimeSettingsForUser(userId, "workspace-a"),
      ).resolves.toMatchObject({
        chat_memory: { enabled: false, max_context_messages: 12 },
        scope: { id: "workspace-a", role, type: "workspace" },
      });

      expect(db.transaction).toHaveBeenCalledTimes(1);
      expect(harness.events).toEqual(
        expect.arrayContaining([
          "transaction:start",
          "select:workspace",
          "lock:workspace:update",
          "select:chatRuntimeSetting",
          "transaction:commit",
        ]),
      );
      if (role !== "owner") {
        expect(harness.events).toEqual(
          expect.arrayContaining([
            "select:workspaceMember",
            "lock:workspaceMember:update",
          ]),
        );
      }
      expect(harness.events.indexOf("select:workspace")).toBeLessThan(
        harness.events.indexOf("select:workspaceMember") === -1
          ? harness.events.indexOf("select:chatRuntimeSetting")
          : harness.events.indexOf("select:workspaceMember"),
      );
      expect(
        harness.events.indexOf("select:chatRuntimeSetting"),
      ).toBeGreaterThan(
        role === "owner"
          ? harness.events.indexOf("lock:workspace:update")
          : harness.events.indexOf("lock:workspaceMember:update"),
      );
    },
  );

  it.each([
    ["developer", "true"],
    ["billing", "true"],
    ["developer", "false"],
    ["unknown", "true"],
  ])(
    "denies %s with feature flag %s before reading the setting row",
    async (role, enabled) => {
      vi.stubEnv("WORKSPACE_DEVELOPER_BILLING_ROLES_ENABLED", enabled);
      harness.legacyRole = role;
      queue(
        workspace,
        [],
        [{ workspaceId: workspaceRow.id }],
        [{ id: workspaceRow.id }],
      );
      queue(workspaceMember, [{ role }]);
      queue(chatRuntimeSetting, [settingsRow]);

      await expect(
        readChatRuntimeSettingsForUser(`${role}-a`, "workspace-a"),
      ).resolves.toBeNull();

      expect(settingReads()).toHaveLength(0);
    },
  );

  it.each([
    ["missing Workspace", [], []],
    ["removed member", [workspaceRow], []],
  ] as const)(
    "denies a %s before reading settings",
    async (_label, workspaces, members) => {
      harness.legacyRole = "admin";
      if (workspaces.length === 0) {
        queue(workspace, [], []);
      } else {
        queue(
          workspace,
          [],
          [{ workspaceId: workspaceRow.id }],
          [{ id: workspaceRow.id }],
        );
        queue(workspaceMember, Array.from(members));
      }
      queue(chatRuntimeSetting, [settingsRow]);

      await expect(
        readChatRuntimeSettingsForUser("admin-a", "workspace-a"),
      ).resolves.toBeNull();
      expect(settingReads()).toHaveLength(0);
    },
  );

  it.each(["owner", "admin"])(
    "reads current behavior and upserts as %s in the same locked transaction",
    async (role) => {
      const userId = role === "owner" ? "owner-a" : "admin-a";
      harness.legacyRole = role;
      queueWorkspaceRead(role, userId);

      await expect(
        updateChatRuntimeSettingsForUser(userId, "workspace-a", {
          memoryEnabled: true,
        }),
      ).resolves.toMatchObject({
        chat_memory: { enabled: true, max_context_messages: 12 },
        scope: { role },
      });

      expect(db.transaction).toHaveBeenCalledTimes(1);
      expect(harness.upserts).toHaveLength(1);
      expect(harness.upserts[0]?.executor).toBe("tx");
      expect(db.insert).not.toHaveBeenCalled();
      expect(harness.events.indexOf("select:chatRuntimeSetting")).toBeLessThan(
        harness.events.indexOf("upsert:tx"),
      );
      expect(harness.events.at(-1)).toBe("transaction:commit");
    },
  );

  it.each([
    ["demoted admin", "member"],
    ["removed admin", null],
  ] as const)(
    "denies a %s before reading current behavior or upserting",
    async (_label, lockedRole) => {
      harness.legacyRole = "admin";
      queue(
        workspace,
        [],
        [{ workspaceId: workspaceRow.id }],
        [{ id: workspaceRow.id }],
      );
      queue(workspaceMember, lockedRole ? [{ role: lockedRole }] : []);
      queue(chatRuntimeSetting, [settingsRow]);

      const result = await updateChatRuntimeSettingsForUser(
        "admin-a",
        "workspace-a",
        { memoryEnabled: false },
      );

      expect(result).toEqual(
        expect.objectContaining({ error: expect.any(String) }),
      );
      expect(settingReads()).toHaveLength(0);
      expect(harness.upserts).toHaveLength(0);
    },
  );

  it("rolls back the locked read and update when the upsert fails", async () => {
    harness.legacyRole = "admin";
    queueWorkspaceRead("admin", "admin-a");
    harness.upsertFailure = new Error("simulated upsert failure");

    await expect(
      updateChatRuntimeSettingsForUser("admin-a", "workspace-a", {
        memoryMaxMessages: 24,
      }),
    ).rejects.toThrow("simulated upsert failure");

    expect(harness.rollbacks).toBe(1);
    expect(harness.events.at(-1)).toBe("transaction:rollback");
    expect(harness.upserts).toHaveLength(1);
    expect(harness.upserts[0]?.executor).toBe("tx");
  });

  it("preserves personal-scope read and update behavior", async () => {
    queue(chatRuntimeSetting, [settingsRow], [settingsRow]);

    await expect(
      readChatRuntimeSettingsForUser("user-a"),
    ).resolves.toMatchObject({
      scope: { can_write: true, id: "user-a", role: "owner", type: "user" },
    });
    await expect(
      updateChatRuntimeSettingsForUser("user-a", undefined, {
        memoryEnabled: true,
      }),
    ).resolves.toMatchObject({
      chat_memory: { enabled: true },
      scope: { id: "user-a", type: "user" },
    });

    expect(harness.upserts).toHaveLength(1);
    expect(settingReads()).toHaveLength(2);
  });
});
