import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { apiKey, workspace, workspaceMember } from "#/db/schema";

type Row = Record<string, unknown>;

const harness = vi.hoisted(() => ({
  events: [] as string[],
  rows: new Map<unknown, Array<Array<Row>>>(),
  selections: [] as Array<{ executor: "db" | "tx"; from: unknown }>,
}));

const storage = vi.hoisted(() => ({
  listStoredFiles: vi.fn(),
  listStoredFilesWithExecutor: vi.fn(),
  readStoredFileWithBytes: vi.fn(),
  readStoredFileWithBytesWithExecutor: vi.fn(),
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
  deleteStoredFile: vi.fn(),
  listStoredFiles: storage.listStoredFiles,
  listStoredFilesWithExecutor: storage.listStoredFilesWithExecutor,
  readStoredFileWithBytes: storage.readStoredFileWithBytes,
  readStoredFileWithBytesWithExecutor:
    storage.readStoredFileWithBytesWithExecutor,
  storeUploadedFile: vi.fn(),
}));

vi.mock("#/lib/workspaces.server", () => ({
  resolveWorkspaceRoleForUser: legacyWorkspaceResolver,
}));

const { readWorkspaceFileContentForUser, readWorkspaceFilesForUser } =
  await import("#/lib/workspace-files.server");

const ordinaryKey = { id: "key-a", name: "ordinary" };
const file = {
  id: "file-a",
  createdAt: new Date("2026-09-27T00:00:00.000Z"),
  filename: "notes.txt",
  mimeType: "text/plain",
  sizeBytes: 5,
  source: "user_upload",
  bytes: new Uint8Array([104, 101, 108, 108, 111]),
};

function queue(source: unknown, ...results: Array<Array<Row>>) {
  harness.rows.set(source, results);
}

function queueAuthorized(role: string, input = "workspace-a") {
  const userId = role === "owner" ? "owner-a" : `${role}-a`;
  queue(
    workspace,
    ...(role === "owner"
      ? [[{ id: "workspace-a", userId: "owner-a", slug: "team-a" }]]
      : [[], [{ id: "workspace-a" }]]),
  );
  if (role !== "owner") queue(workspaceMember, [{ role }]);
  queue(apiKey, [ordinaryKey]);
  return { input, userId };
}

function expectNoKeyOrFileQuery() {
  expect(harness.selections.some(({ from }) => from === apiKey)).toBe(false);
  expect(storage.listStoredFilesWithExecutor).not.toHaveBeenCalled();
  expect(storage.readStoredFileWithBytesWithExecutor).not.toHaveBeenCalled();
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("WORKSPACE_DEVELOPER_BILLING_ROLES_ENABLED", "true");
  harness.events.length = 0;
  harness.rows.clear();
  harness.selections.length = 0;
  storage.listStoredFilesWithExecutor.mockResolvedValue({
    files: [file],
    hasMore: false,
  });
  storage.readStoredFileWithBytesWithExecutor.mockResolvedValue(file);
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("Workspace file read transaction boundaries", () => {
  it.each(["owner", "admin", "member", "viewer"])(
    "atomically lists files for a legacy %s",
    async (role) => {
      const { userId } = queueAuthorized(role);

      await expect(
        readWorkspaceFilesForUser(userId, "workspace-a", "key-a"),
      ).resolves.toMatchObject({
        files: [{ id: "file-a", filename: "notes.txt" }],
        hasMore: false,
      });

      expect(db.transaction).toHaveBeenCalledTimes(1);
      expect(storage.listStoredFilesWithExecutor).toHaveBeenCalledWith(
        tx,
        { userId, workspaceId: "workspace-a", apiKeyId: "key-a" },
        50,
        undefined,
      );
      expect(harness.events.at(0)).toBe("transaction:start");
      expect(harness.events.at(-1)).toBe("transaction:commit");
      expect(legacyWorkspaceResolver).not.toHaveBeenCalled();
      expect(db.select).not.toHaveBeenCalled();
    },
  );

  it.each([
    ["canonical id", "workspace-a"],
    ["canonical slug", "team-a"],
  ])(
    "resolves a %s to the canonical Workspace tuple",
    async (_label, input) => {
      const { userId } = queueAuthorized("member", input);

      await readWorkspaceFileContentForUser(userId, input, "key-a", "file-a");

      expect(storage.readStoredFileWithBytesWithExecutor).toHaveBeenCalledWith(
        tx,
        { userId, workspaceId: "workspace-a", apiKeyId: "key-a" },
        "file-a",
      );
    },
  );

  it.each(["developer", "billing", "unknown"])(
    "denies the %s role before key or file queries",
    async (role) => {
      queue(workspace, [], [{ id: "workspace-a" }]);
      queue(workspaceMember, [
        { role: role === "unknown" ? "superuser" : role },
      ]);

      await expect(
        readWorkspaceFilesForUser(`${role}-a`, "workspace-a", "key-a"),
      ).rejects.toMatchObject({ code: "workspace_not_found", status: 404 });

      expectNoKeyOrFileQuery();
    },
  );

  it("denies a removed member before key or file queries", async () => {
    queue(workspace, [], [{ id: "workspace-a" }]);
    queue(workspaceMember, []);

    await expect(
      readWorkspaceFilesForUser("member-a", "team-a", "key-a"),
    ).rejects.toMatchObject({ code: "workspace_not_found", status: 404 });

    expectNoKeyOrFileQuery();
    expect(harness.events.at(-1)).toBe("transaction:rollback");
  });

  it.each([
    "revoked key",
    "disabled key",
    "expired key",
    "management key",
    "wrong user or Workspace",
  ])("denies a %s before the file query", async () => {
    queueAuthorized("member");
    queue(apiKey, []);

    await expect(
      readWorkspaceFileContentForUser(
        "member-a",
        "workspace-a",
        "key-a",
        "file-a",
      ),
    ).rejects.toMatchObject({ code: "api_key_not_found", status: 404 });

    expect(storage.readStoredFileWithBytesWithExecutor).not.toHaveBeenCalled();
    expect(harness.events.at(-1)).toBe("transaction:rollback");
  });

  it("lists eligible keys without querying files when no key is selected", async () => {
    queueAuthorized("viewer");

    await expect(
      readWorkspaceFilesForUser("viewer-a", "team-a"),
    ).resolves.toEqual({
      keys: [ordinaryKey],
      files: [],
      cursor: null,
      hasMore: false,
    });

    expect(storage.listStoredFilesWithExecutor).not.toHaveBeenCalled();
    expect(harness.events.at(-1)).toBe("transaction:commit");
  });

  it("passes the exact canonical owner tuple to the byte reader", async () => {
    queueAuthorized("admin");

    await expect(
      readWorkspaceFileContentForUser("admin-a", "team-a", "key-a", "file-a"),
    ).resolves.toEqual(file);

    expect(storage.readStoredFileWithBytesWithExecutor).toHaveBeenCalledOnce();
    expect(storage.readStoredFileWithBytesWithExecutor).toHaveBeenCalledWith(
      tx,
      {
        userId: "admin-a",
        workspaceId: "workspace-a",
        apiKeyId: "key-a",
      },
      "file-a",
    );
    expect(storage.readStoredFileWithBytes).not.toHaveBeenCalled();
  });

  it("keeps an invalid cursor as a 400 and rolls the transaction back", async () => {
    queueAuthorized("member");
    storage.listStoredFilesWithExecutor.mockResolvedValueOnce(null);

    await expect(
      readWorkspaceFilesForUser(
        "member-a",
        "workspace-a",
        "key-a",
        "foreign-cursor",
      ),
    ).rejects.toMatchObject({ code: "invalid_cursor", status: 400 });

    expect(storage.listStoredFilesWithExecutor).toHaveBeenCalledWith(
      tx,
      {
        userId: "member-a",
        workspaceId: "workspace-a",
        apiKeyId: "key-a",
      },
      50,
      "foreign-cursor",
    );
    expect(harness.events.at(-1)).toBe("transaction:rollback");
  });

  it("propagates storage errors and rolls back the read transaction", async () => {
    queueAuthorized("owner");
    const failure = new Error("fixture storage failure");
    storage.readStoredFileWithBytesWithExecutor.mockRejectedValueOnce(failure);

    await expect(
      readWorkspaceFileContentForUser(
        "owner-a",
        "workspace-a",
        "key-a",
        "file-a",
      ),
    ).rejects.toBe(failure);

    expect(harness.events.at(-1)).toBe("transaction:rollback");
  });
});
