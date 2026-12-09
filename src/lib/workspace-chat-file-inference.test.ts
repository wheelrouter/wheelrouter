import { PgDialect } from "drizzle-orm/pg-core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { apiKey, gatewayFile, workspace, workspaceMember } from "#/db/schema";

type Row = Record<string, unknown>;

const harness = vi.hoisted(() => ({
  operations: [] as Array<string>,
  selectResults: [] as Array<Array<Row>>,
  selections: [] as Array<{
    fields: Record<string, unknown>;
    from: unknown;
    where: unknown;
  }>,
}));

function sourceName(source: unknown) {
  if (source === workspace) return "workspace";
  if (source === workspaceMember) return "workspaceMember";
  if (source === apiKey) return "apiKey";
  if (source === gatewayFile) return "gatewayFile";
  return "unknown";
}

function selectChain(fields: Record<string, unknown>) {
  const observation = {
    fields,
    from: undefined as unknown,
    where: undefined as unknown,
  };
  const rows = harness.selectResults.shift() ?? [];
  const query = {
    for(mode: string) {
      harness.operations.push(`lock:${sourceName(observation.from)}:${mode}`);
      return query;
    },
    from(source: unknown) {
      observation.from = source;
      harness.operations.push(`select:${sourceName(source)}`);
      return query;
    },
    limit: vi.fn(async () => rows),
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
  transaction: vi.fn(async (callback: (executor: typeof tx) => unknown) => {
    harness.operations.push("transaction:start");
    try {
      const result = await callback(tx);
      harness.operations.push("transaction:commit");
      return result;
    } catch (error) {
      harness.operations.push("transaction:rollback");
      throw error;
    }
  }),
};

const legacyFileReads = vi.hoisted(() => ({
  readStoredFileWithBytes: vi.fn(),
}));

vi.mock("#/db", async (importOriginal) => ({
  ...(await importOriginal<typeof import("#/db")>()),
  db,
}));
vi.mock("#/lib/api-keys.server", () => ({
  isReservedInternalApiKeyName: (name: string) => name.startsWith("__"),
}));
vi.mock("#/lib/file-storage.server", () => ({
  deleteStoredFile: vi.fn(),
  listStoredFiles: vi.fn(),
  readStoredFileWithBytes: legacyFileReads.readStoredFileWithBytes,
  storeUploadedFile: vi.fn(),
}));
vi.mock("#/lib/workspaces.server", () => ({
  resolveWorkspaceRoleForUser: vi.fn(),
}));

const { readWorkspaceFileContentForChatInference } =
  await import("#/lib/workspace-files.server");

const fileRow = {
  id: "file-a",
  createdAt: new Date("2026-09-27T00:00:00.000Z"),
  filename: "notes.txt",
  mimeType: "text/plain",
  sizeBytes: 5,
  source: "user_upload",
  bytes: new Uint8Array([104, 101, 108, 108, 111]),
};

function queueDeveloperSuccess() {
  harness.selectResults.push(
    [{ id: "workspace-a", userId: "owner-a" }],
    [{ role: "developer" }],
    [{ id: "key-a", name: "Developer key" }],
    [fileRow],
  );
}

function expectNoByteRead() {
  expect(
    harness.selections.some((selection) => selection.from === gatewayFile),
  ).toBe(false);
  expect(legacyFileReads.readStoredFileWithBytes).not.toHaveBeenCalled();
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("WORKSPACE_DEVELOPER_BILLING_ROLES_ENABLED", "true");
  harness.operations = [];
  harness.selectResults = [];
  harness.selections = [];
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("readWorkspaceFileContentForChatInference", () => {
  it("allows a persisted developer only when the strict rollout flag is exactly true", async () => {
    queueDeveloperSuccess();

    await expect(
      readWorkspaceFileContentForChatInference(
        "developer-a",
        "workspace-a",
        "key-a",
        "file-a",
      ),
    ).resolves.toEqual(fileRow);

    expect(harness.operations).toEqual([
      "transaction:start",
      "select:workspace",
      "lock:workspace:update",
      "select:workspaceMember",
      "lock:workspaceMember:update",
      "select:apiKey",
      "lock:apiKey:update",
      "select:gatewayFile",
      "transaction:commit",
    ]);
  });

  it.each([undefined, "false", "TRUE", "1", " true"])(
    "denies developer before key and file reads when flag is %s",
    async (flag) => {
      if (flag === undefined) vi.unstubAllEnvs();
      else vi.stubEnv("WORKSPACE_DEVELOPER_BILLING_ROLES_ENABLED", flag);
      harness.selectResults.push(
        [{ id: "workspace-a", userId: "owner-a" }],
        [{ role: "developer" }],
      );

      await expect(
        readWorkspaceFileContentForChatInference(
          "developer-a",
          "workspace-a",
          "key-a",
          "file-a",
        ),
      ).rejects.toMatchObject({ code: "file_not_found", status: 404 });

      expect(
        harness.selections.some((selection) => selection.from === apiKey),
      ).toBe(false);
      expectNoByteRead();
    },
  );

  it.each([
    ["billing", [{ role: "billing" }]],
    ["unknown role", [{ role: "superuser" }]],
    ["removed member", []],
  ] as const)(
    "denies %s before key and file reads",
    async (_label, membership) => {
      const membershipRows: Array<Row> = [];
      for (const row of membership) membershipRows.push(row);
      harness.selectResults.push(
        [{ id: "workspace-a", userId: "owner-a" }],
        membershipRows,
      );

      await expect(
        readWorkspaceFileContentForChatInference(
          "member-a",
          "workspace-a",
          "key-a",
          "file-a",
        ),
      ).rejects.toMatchObject({ code: "file_not_found", status: 404 });

      expect(
        harness.selections.some((selection) => selection.from === apiKey),
      ).toBe(false);
      expectNoByteRead();
    },
  );

  it("denies a missing Workspace before membership, key, and file reads", async () => {
    harness.selectResults.push([]);

    await expect(
      readWorkspaceFileContentForChatInference(
        "developer-a",
        "workspace-a",
        "key-a",
        "file-a",
      ),
    ).rejects.toMatchObject({ code: "file_not_found", status: 404 });

    expect(harness.selections).toHaveLength(1);
    expectNoByteRead();
  });

  it.each([
    "wrong user or Workspace",
    "shared or another member key",
    "management key",
    "revoked key",
    "disabled key",
    "expired key",
  ])("denies a %s before reading file bytes", async () => {
    harness.selectResults.push(
      [{ id: "workspace-a", userId: "owner-a" }],
      [{ role: "developer" }],
      [],
    );

    await expect(
      readWorkspaceFileContentForChatInference(
        "developer-a",
        "workspace-a",
        "key-a",
        "file-a",
      ),
    ).rejects.toMatchObject({ code: "file_not_found", status: 404 });

    expectNoByteRead();
  });

  it("denies a reserved internal key before reading file bytes", async () => {
    harness.selectResults.push(
      [{ id: "workspace-a", userId: "owner-a" }],
      [{ role: "developer" }],
      [{ id: "key-a", name: "__first_party_chat__" }],
    );

    await expect(
      readWorkspaceFileContentForChatInference(
        "developer-a",
        "workspace-a",
        "key-a",
        "file-a",
      ),
    ).rejects.toMatchObject({ code: "file_not_found", status: 404 });

    expectNoByteRead();
  });

  it("constrains the key to an active owned ordinary key and the file to the exact tuple", async () => {
    queueDeveloperSuccess();
    await readWorkspaceFileContentForChatInference(
      "developer-a",
      "workspace-a",
      "key-a",
      "file-a",
    );

    const keyRead = harness.selections.find(
      (selection) => selection.from === apiKey,
    );
    const keyQuery = new PgDialect().sqlToQuery(keyRead?.where as never);
    expect(keyQuery.sql).toContain('"api_key"."id" =');
    expect(keyQuery.sql).toContain('"api_key"."user_id" =');
    expect(keyQuery.sql).toContain('"api_key"."workspace_id" =');
    expect(keyQuery.sql).toContain('"api_key"."can_manage_keys" =');
    expect(keyQuery.sql).toContain('"api_key"."creator_user_id" is null');
    expect(keyQuery.sql).toContain('"api_key"."revoked_at" is null');
    expect(keyQuery.sql).toContain('"api_key"."disabled_at" is null');
    expect(keyQuery.sql).toContain('"api_key"."expires_at" > now()');
    expect(keyQuery.params).toEqual(
      expect.arrayContaining(["key-a", "developer-a", "workspace-a", false]),
    );

    const fileRead = harness.selections.find(
      (selection) => selection.from === gatewayFile,
    );
    const fileQuery = new PgDialect().sqlToQuery(fileRead?.where as never);
    expect(fileQuery.sql).toContain('"gateway_file"."id" =');
    expect(fileQuery.sql).toContain('"gateway_file"."user_id" =');
    expect(fileQuery.sql).toContain('"gateway_file"."workspace_id" =');
    expect(fileQuery.sql).toContain('"gateway_file"."api_key_id" =');
    expect(fileQuery.params).toEqual([
      "file-a",
      "developer-a",
      "workspace-a",
      "key-a",
    ]);
  });

  it("returns the same non-enumerating error for a wrong file tuple", async () => {
    harness.selectResults.push(
      [{ id: "workspace-a", userId: "owner-a" }],
      [{ role: "developer" }],
      [{ id: "key-a", name: "Developer key" }],
      [],
    );

    await expect(
      readWorkspaceFileContentForChatInference(
        "developer-a",
        "workspace-a",
        "key-a",
        "file-from-another-tuple",
      ),
    ).rejects.toMatchObject({ code: "file_not_found", status: 404 });
  });
});
