import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { apiKey, workspace, workspaceMember } from "#/db/schema";

type Row = Record<string, unknown>;

const harness = vi.hoisted(() => ({
  events: [] as string[],
  rows: new Map<unknown, Array<Array<Row>>>(),
  selections: [] as Array<{ executor: "db" | "tx"; from: unknown }>,
}));

const storage = vi.hoisted(() => ({
  deleteStoredFile: vi.fn(),
  deleteStoredFileWithExecutor: vi.fn(),
}));

const legacyWorkspaceResolver = vi.hoisted(() => vi.fn());

function tableName(source: unknown) {
  if (source === workspace) return "workspace";
  if (source === workspaceMember) return "workspaceMember";
  if (source === apiKey) return "apiKey";
  return "unknown";
}

function takeRows(source: unknown) {
  return harness.rows.get(source)?.shift() ?? [];
}

function selectChain(executor: "db" | "tx") {
  let source: unknown;
  let result: Array<Row> | undefined;
  const read = () => (result ??= takeRows(source));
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
    orderBy: vi.fn(() => query),
    then: (
      resolve: (rows: Array<Row>) => unknown,
      reject: (reason: unknown) => unknown,
    ) => Promise.resolve(read()).then(resolve, reject),
    where: vi.fn(() => query),
  };
  return query;
}

const tx = { select: vi.fn(() => selectChain("tx")) };
const db = {
  select: vi.fn(() => selectChain("db")),
  transaction: vi.fn(async (callback: (executor: typeof tx) => unknown) => {
    harness.events.push("transaction:start");
    try {
      const result = await callback(tx);
      harness.events.push("transaction:commit");
      return result;
    } catch (error) {
      harness.events.push("transaction:rollback");
      throw error;
    }
  }),
};

vi.mock("#/db", async (importOriginal) => ({
  ...(await importOriginal<typeof import("#/db")>()),
  db,
}));

vi.mock("#/lib/api-keys.server", () => ({
  isReservedInternalApiKeyName: (name: string) => name.startsWith("__"),
}));

vi.mock("#/lib/file-storage.server", () => ({
  deleteStoredFile: storage.deleteStoredFile,
  deleteStoredFileWithExecutor: storage.deleteStoredFileWithExecutor,
  listStoredFilesWithExecutor: vi.fn(),
  readStoredFileWithBytesWithExecutor: vi.fn(),
  storeUploadedFile: vi.fn(),
}));

vi.mock("#/lib/workspaces.server", () => ({
  resolveWorkspaceRoleForUser: legacyWorkspaceResolver,
}));

const { deleteWorkspaceFileForUser } =
  await import("#/lib/workspace-files.server");

const ordinaryKey = { id: "key-a", name: "ordinary" };
const deletedFile = { id: "file-a" };

function queue(source: unknown, ...results: Array<Array<Row>>) {
  harness.rows.set(source, results);
}

function queueAuthorized(role: string) {
  const userId = role === "owner" ? "owner-a" : `${role}-a`;
  queue(
    workspace,
    ...(role === "owner"
      ? [[{ id: "workspace-a", userId: "owner-a", slug: "team-a" }]]
      : [[], [{ id: "workspace-a" }]]),
  );
  if (role !== "owner") queue(workspaceMember, [{ role }]);
  queue(apiKey, [ordinaryKey]);
  return userId;
}

function expectNoDelete() {
  expect(storage.deleteStoredFileWithExecutor).not.toHaveBeenCalled();
  expect(storage.deleteStoredFile).not.toHaveBeenCalled();
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("WORKSPACE_DEVELOPER_BILLING_ROLES_ENABLED", "true");
  harness.events.length = 0;
  harness.rows.clear();
  harness.selections.length = 0;
  storage.deleteStoredFileWithExecutor.mockResolvedValue(deletedFile);
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("Workspace file deletion transaction boundaries", () => {
  it.each(["owner", "admin", "member", "viewer"])(
    "atomically deletes an owned file for a legacy %s",
    async (role) => {
      const userId = queueAuthorized(role);

      await expect(
        deleteWorkspaceFileForUser(userId, "workspace-a", "key-a", "file-a"),
      ).resolves.toEqual({ id: "file-a", type: "file_deleted" });

      expect(db.transaction).toHaveBeenCalledTimes(1);
      expect(storage.deleteStoredFileWithExecutor).toHaveBeenCalledWith(
        tx,
        { userId, workspaceId: "workspace-a", apiKeyId: "key-a" },
        "file-a",
      );
      expect(storage.deleteStoredFile).not.toHaveBeenCalled();
      expect(harness.events.at(0)).toBe("transaction:start");
      expect(harness.events.at(-1)).toBe("transaction:commit");
      expect(legacyWorkspaceResolver).not.toHaveBeenCalled();
      expect(db.select).not.toHaveBeenCalled();
    },
  );

  it("canonicalizes a Workspace slug before constructing the owner tuple", async () => {
    const userId = queueAuthorized("member");

    await deleteWorkspaceFileForUser(userId, "team-a", "key-a", "file-a");

    expect(storage.deleteStoredFileWithExecutor).toHaveBeenCalledWith(
      tx,
      {
        userId: "member-a",
        workspaceId: "workspace-a",
        apiKeyId: "key-a",
      },
      "file-a",
    );
  });

  it.each(["developer", "billing", "unknown"])(
    "denies the %s role before selecting a key or deleting a file",
    async (role) => {
      queue(workspace, [], [{ id: "workspace-a" }]);
      queue(workspaceMember, [
        { role: role === "unknown" ? "superuser" : role },
      ]);

      await expect(
        deleteWorkspaceFileForUser(
          `${role}-a`,
          "workspace-a",
          "key-a",
          "file-a",
        ),
      ).rejects.toMatchObject({ code: "workspace_not_found", status: 404 });

      expect(harness.selections.some(({ from }) => from === apiKey)).toBe(
        false,
      );
      expectNoDelete();
      expect(harness.events.at(-1)).toBe("transaction:rollback");
    },
  );

  it("denies a removed member before selecting a key or deleting a file", async () => {
    queue(workspace, [], [{ id: "workspace-a" }]);
    queue(workspaceMember, []);

    await expect(
      deleteWorkspaceFileForUser("member-a", "team-a", "key-a", "file-a"),
    ).rejects.toMatchObject({ code: "workspace_not_found", status: 404 });

    expect(harness.selections.some(({ from }) => from === apiKey)).toBe(false);
    expectNoDelete();
    expect(harness.events.at(-1)).toBe("transaction:rollback");
  });

  it.each([
    "wrong-user key",
    "cross-Workspace key",
    "shared key",
    "management key",
    "reserved key",
    "revoked key",
    "disabled key",
    "expired key",
  ])("denies a %s before deletion", async () => {
    queueAuthorized("member");
    queue(apiKey, []);

    await expect(
      deleteWorkspaceFileForUser("member-a", "workspace-a", "key-a", "file-a"),
    ).rejects.toMatchObject({ code: "api_key_not_found", status: 404 });

    expectNoDelete();
    expect(harness.events.at(-1)).toBe("transaction:rollback");
  });

  it("passes only the exact canonical owner and file tuple to storage", async () => {
    queueAuthorized("admin");

    await deleteWorkspaceFileForUser("admin-a", "team-a", "key-a", "file-a");

    expect(storage.deleteStoredFileWithExecutor).toHaveBeenCalledOnce();
    expect(storage.deleteStoredFileWithExecutor).toHaveBeenCalledWith(
      tx,
      {
        userId: "admin-a",
        workspaceId: "workspace-a",
        apiKeyId: "key-a",
      },
      "file-a",
    );
  });

  it("returns a non-enumerating 404 and rolls back when the file is missing", async () => {
    queueAuthorized("viewer");
    storage.deleteStoredFileWithExecutor.mockResolvedValueOnce(null);

    await expect(
      deleteWorkspaceFileForUser(
        "viewer-a",
        "workspace-a",
        "key-a",
        "missing-file",
      ),
    ).rejects.toMatchObject({ code: "file_not_found", status: 404 });

    expect(storage.deleteStoredFileWithExecutor).toHaveBeenCalledWith(
      tx,
      {
        userId: "viewer-a",
        workspaceId: "workspace-a",
        apiKeyId: "key-a",
      },
      "missing-file",
    );
    expect(harness.events.at(-1)).toBe("transaction:rollback");
  });

  it("propagates deletion failure and rolls the transaction back", async () => {
    queueAuthorized("owner");
    const failure = new Error("fixture delete failure");
    storage.deleteStoredFileWithExecutor.mockRejectedValueOnce(failure);

    await expect(
      deleteWorkspaceFileForUser("owner-a", "workspace-a", "key-a", "file-a"),
    ).rejects.toBe(failure);

    expect(storage.deleteStoredFileWithExecutor).toHaveBeenCalledOnce();
    expect(harness.events.at(-1)).toBe("transaction:rollback");
  });
});
