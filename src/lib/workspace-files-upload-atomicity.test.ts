import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { apiKey, workspace, workspaceMember } from "#/db/schema";

type Row = Record<string, unknown>;
type ExecutorName = "db" | "tx";

const harness = vi.hoisted(() => ({
  events: [] as string[],
  rows: new Map<string, Array<Array<Row>>>(),
  selections: [] as Array<{ executor: ExecutorName; from: unknown }>,
}));

const storage = vi.hoisted(() => ({
  storeUploadedFile: vi.fn(),
  storeUploadedFileWithExecutor: vi.fn(),
}));

const legacyWorkspaceResolver = vi.hoisted(() => vi.fn());

function tableName(source: unknown) {
  if (source === workspace) return "workspace";
  if (source === workspaceMember) return "workspaceMember";
  if (source === apiKey) return "apiKey";
  return "unknown";
}

function rowKey(executor: ExecutorName, source: unknown) {
  return `${executor}:${tableName(source)}`;
}

function takeRows(executor: ExecutorName, source: unknown) {
  return harness.rows.get(rowKey(executor, source))?.shift() ?? [];
}

function selectChain(executor: ExecutorName) {
  let source: unknown;
  let result: Array<Row> | undefined;
  const read = () => (result ??= takeRows(executor, source));
  const query = {
    for: vi.fn((mode: string) => {
      harness.events.push(`lock:${tableName(source)}:${mode}`);
      return query;
    }),
    from: vi.fn((value: unknown) => {
      source = value;
      harness.selections.push({ executor, from: value });
      harness.events.push(`select:${executor}:${tableName(value)}`);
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

const tx = {
  insert: vi.fn(),
  select: vi.fn(() => selectChain("tx")),
};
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
  deleteStoredFileWithExecutor: vi.fn(),
  listStoredFilesWithExecutor: vi.fn(),
  readStoredFileWithBytesWithExecutor: vi.fn(),
  storeUploadedFile: storage.storeUploadedFile,
  storeUploadedFileWithExecutor: storage.storeUploadedFileWithExecutor,
}));

vi.mock("#/lib/workspaces.server", () => ({
  resolveWorkspaceRoleForUser: legacyWorkspaceResolver,
}));

const { uploadWorkspaceFileForUser } =
  await import("#/lib/workspace-files.server");

const ordinaryKey = { id: "key-a", name: "ordinary" };
const storedFile = {
  id: "file_generated",
  createdAt: new Date("2026-09-27T00:00:00.000Z"),
  filename: "notes.txt",
  mimeType: "text/plain",
  sizeBytes: 5,
  source: "user_upload",
};

function queue(
  executor: ExecutorName,
  source: unknown,
  ...results: Array<Array<Row>>
) {
  harness.rows.set(rowKey(executor, source), results);
}

function makeFile({
  bytes = new Uint8Array([104, 101, 108, 108, 111]),
  name = "notes.txt",
  type = "text/plain",
  size = bytes.byteLength,
}: {
  bytes?: Uint8Array;
  name?: string;
  type?: string;
  size?: number;
} = {}) {
  const arrayBuffer = vi.fn(async () => {
    harness.events.push("file:arrayBuffer");
    return bytes.buffer.slice(
      bytes.byteOffset,
      bytes.byteOffset + bytes.byteLength,
    );
  });
  return {
    file: { arrayBuffer, name, size, type } as unknown as File,
    arrayBuffer,
  };
}

function queuePreflight() {
  legacyWorkspaceResolver.mockImplementationOnce(async () => {
    harness.events.push("preflight:workspace");
    return { role: "member", workspaceId: "workspace-a" };
  });
  queue("db", apiKey, [ordinaryKey]);
}

function queueFinalAuthorization(role: string) {
  if (role === "owner") {
    queue("tx", workspace, [
      { id: "workspace-a", userId: "owner-a", slug: "team-a" },
    ]);
  } else {
    queue("tx", workspace, [], [{ id: "workspace-a" }]);
    queue("tx", workspaceMember, [{ role }]);
  }
  queue("tx", apiKey, [ordinaryKey]);
}

function queueAuthorized(role: string) {
  const userId = role === "owner" ? "owner-a" : `${role}-a`;
  queuePreflight();
  queueFinalAuthorization(role);
  return userId;
}

function expectNoInsert() {
  expect(storage.storeUploadedFile).not.toHaveBeenCalled();
  expect(storage.storeUploadedFileWithExecutor).not.toHaveBeenCalled();
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("WORKSPACE_DEVELOPER_BILLING_ROLES_ENABLED", "true");
  vi.spyOn(crypto, "randomUUID").mockReturnValue(
    "11111111-2222-4333-8444-555555555555",
  );
  harness.events.length = 0;
  harness.rows.clear();
  harness.selections.length = 0;
  storage.storeUploadedFileWithExecutor.mockImplementation(
    async (_executor, input) => {
      harness.events.push("storage:insert");
      return {
        ...storedFile,
        id: input.id,
        filename: input.filename,
        mimeType: input.mimeType,
        sizeBytes: input.bytes.byteLength,
      };
    },
  );
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

describe("Workspace file upload transaction boundaries", () => {
  it("rejects a missing key before preflight or reading bytes", async () => {
    const { file, arrayBuffer } = makeFile();

    await expect(
      uploadWorkspaceFileForUser("member-a", "workspace-a", "", file),
    ).rejects.toMatchObject({ code: "missing_key_id", status: 400 });

    expect(legacyWorkspaceResolver).not.toHaveBeenCalled();
    expect(arrayBuffer).not.toHaveBeenCalled();
    expect(db.transaction).not.toHaveBeenCalled();
    expectNoInsert();
  });

  it("runs the side-effect-free access preflight before reading bytes", async () => {
    queueAuthorized("member");
    const { file, arrayBuffer } = makeFile();

    await uploadWorkspaceFileForUser("member-a", "workspace-a", "key-a", file);

    expect(arrayBuffer).toHaveBeenCalledOnce();
    expect(harness.events.indexOf("preflight:workspace")).toBeLessThan(
      harness.events.indexOf("file:arrayBuffer"),
    );
    expect(harness.events.indexOf("file:arrayBuffer")).toBeLessThan(
      harness.events.indexOf("transaction:start"),
    );
  });

  it("rejects an oversized file without reading bytes or starting the final transaction", async () => {
    queuePreflight();
    const { file, arrayBuffer } = makeFile({ size: 100 * 1024 * 1024 + 1 });

    await expect(
      uploadWorkspaceFileForUser("member-a", "workspace-a", "key-a", file),
    ).rejects.toMatchObject({ code: "file_too_large", status: 413 });

    expect(legacyWorkspaceResolver).toHaveBeenCalledOnce();
    expect(arrayBuffer).not.toHaveBeenCalled();
    expect(db.transaction).not.toHaveBeenCalled();
    expectNoInsert();
  });

  it.each(["owner", "admin", "member", "viewer"])(
    "atomically stores an upload for a legacy %s",
    async (role) => {
      const userId = queueAuthorized(role);
      const { file } = makeFile();

      await expect(
        uploadWorkspaceFileForUser(userId, "workspace-a", "key-a", file),
      ).resolves.toMatchObject({
        filename: "notes.txt",
        mimeType: "text/plain",
        sizeBytes: 5,
      });

      expect(db.transaction).toHaveBeenCalledTimes(1);
      expect(storage.storeUploadedFileWithExecutor).toHaveBeenCalledWith(
        tx,
        expect.objectContaining({
          userId,
          workspaceId: "workspace-a",
          apiKeyId: "key-a",
          filename: "notes.txt",
          mimeType: "text/plain",
          bytes: new Uint8Array([104, 101, 108, 108, 111]),
        }),
      );
      expect(storage.storeUploadedFile).not.toHaveBeenCalled();
      expect(harness.events.at(-1)).toBe("transaction:commit");
    },
  );

  it("preserves the canonical Workspace id in the final owner tuple", async () => {
    queuePreflight();
    queueFinalAuthorization("member");
    const { file } = makeFile();

    await uploadWorkspaceFileForUser("member-a", "workspace-a", "key-a", file);

    expect(storage.storeUploadedFileWithExecutor).toHaveBeenCalledWith(
      tx,
      expect.objectContaining({
        userId: "member-a",
        workspaceId: "workspace-a",
        apiKeyId: "key-a",
      }),
    );
  });

  it.each(["developer", "billing", "unknown"])(
    "denies a final %s role after bytes but before insert",
    async (role) => {
      queuePreflight();
      queue("tx", workspace, [], [{ id: "workspace-a" }]);
      queue("tx", workspaceMember, [
        { role: role === "unknown" ? "superuser" : role },
      ]);
      const { file, arrayBuffer } = makeFile();

      await expect(
        uploadWorkspaceFileForUser(`${role}-a`, "workspace-a", "key-a", file),
      ).rejects.toMatchObject({ code: "workspace_not_found", status: 404 });

      expect(arrayBuffer).toHaveBeenCalledOnce();
      expect(
        harness.selections.some(
          ({ executor, from }) => executor === "tx" && from === apiKey,
        ),
      ).toBe(false);
      expectNoInsert();
      expect(harness.events.at(-1)).toBe("transaction:rollback");
    },
  );

  it.each(["member removed", "member demoted"])(
    "denies when the %s while bytes are being read",
    async (scenario) => {
      queuePreflight();
      queue("tx", workspace, [], [{ id: "workspace-a" }]);
      queue(
        "tx",
        workspaceMember,
        scenario === "member removed" ? [] : [{ role: "developer" }],
      );
      const { file, arrayBuffer } = makeFile();

      await expect(
        uploadWorkspaceFileForUser("member-a", "workspace-a", "key-a", file),
      ).rejects.toMatchObject({ code: "workspace_not_found", status: 404 });

      expect(arrayBuffer).toHaveBeenCalledOnce();
      expectNoInsert();
    },
  );

  it.each([
    "revoked key",
    "disabled key",
    "expired key",
    "management key",
    "reserved key",
    "wrong-user key",
    "cross-Workspace key",
  ])("denies a %s after bytes but before insert", async () => {
    queuePreflight();
    queueFinalAuthorization("member");
    queue("tx", apiKey, []);
    const { file, arrayBuffer } = makeFile();

    await expect(
      uploadWorkspaceFileForUser("member-a", "workspace-a", "key-a", file),
    ).rejects.toMatchObject({ code: "api_key_not_found", status: 404 });

    expect(arrayBuffer).toHaveBeenCalledOnce();
    expectNoInsert();
    expect(harness.events.at(-1)).toBe("transaction:rollback");
  });

  it("passes the exact tuple and applies filename and MIME defaults", async () => {
    queueAuthorized("viewer");
    const { file } = makeFile({ name: "", type: "" });

    await uploadWorkspaceFileForUser("viewer-a", "workspace-a", "key-a", file);

    expect(storage.storeUploadedFileWithExecutor).toHaveBeenCalledWith(tx, {
      userId: "viewer-a",
      workspaceId: "workspace-a",
      apiKeyId: "key-a",
      id: "file_11111111222243338444555555555555",
      filename: "upload.bin",
      mimeType: "application/octet-stream",
      bytes: new Uint8Array([104, 101, 108, 108, 111]),
    });
  });

  it("rolls back and returns no metadata when the insert fails", async () => {
    queueAuthorized("admin");
    storage.storeUploadedFileWithExecutor.mockRejectedValueOnce(
      new Error("insert failed"),
    );
    const { file } = makeFile();

    await expect(
      uploadWorkspaceFileForUser("admin-a", "workspace-a", "key-a", file),
    ).rejects.toThrow("insert failed");

    expect(harness.events.at(-1)).toBe("transaction:rollback");
  });

  it("does not resolve upload metadata until the transaction commits", async () => {
    queueAuthorized("owner");
    const { file } = makeFile();
    const resolved = vi.fn(() => harness.events.push("upload:resolved"));

    await uploadWorkspaceFileForUser(
      "owner-a",
      "workspace-a",
      "key-a",
      file,
    ).then(resolved);

    expect(resolved).toHaveBeenCalledOnce();
    expect(harness.events.indexOf("storage:insert")).toBeLessThan(
      harness.events.indexOf("transaction:commit"),
    );
    expect(harness.events.indexOf("transaction:commit")).toBeLessThan(
      harness.events.indexOf("upload:resolved"),
    );
  });
});
