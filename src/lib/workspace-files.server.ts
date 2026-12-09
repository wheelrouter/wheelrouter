import { and, eq, isNull, or, sql } from "drizzle-orm";
import { db } from "#/db";
import { apiKey, gatewayFile, workspace, workspaceMember } from "#/db/schema";
import { isReservedInternalApiKeyName } from "#/lib/api-keys.server";
import {
  evaluateWorkspaceCapability,
  parseWorkspaceDeveloperBillingRolesEnabled,
} from "#/lib/workspace-capabilities";
import { resolveWorkspaceRoleForUser } from "#/lib/workspaces.server";
import {
  deleteStoredFileWithExecutor,
  listStoredFilesWithExecutor,
  readStoredFileWithBytesWithExecutor,
  storeUploadedFileWithExecutor,
  type FileOwner,
  type StoredFileDeleteExecutor,
  type StoredFileInsertExecutor,
  type StoredFileReadExecutor,
  type StoredFileMetadata,
} from "#/lib/file-storage.server";
import type {
  WorkspaceFileItem,
  WorkspaceFilesResponse,
} from "#/lib/workspace-files-copy";

export class WorkspaceFilesError extends Error {
  constructor(
    readonly code: string,
    readonly status: number,
  ) {
    super(code);
  }
}

async function access(userId: string, workspaceId: string, keyId?: string) {
  if (!workspaceId || workspaceId.length > 200)
    throw new WorkspaceFilesError("invalid_workspace", 400);
  const role = await resolveWorkspaceRoleForUser(userId, workspaceId);
  if (!role) throw new WorkspaceFilesError("workspace_not_found", 404);
  const canonicalWorkspaceId = role.workspaceId;
  // user_id owns the file namespace; creator_user_id is attribution and must not
  // let a session adopt another member's key or an admin-attributed namespace.
  const candidates = await db
    .select({ id: apiKey.id, name: apiKey.name })
    .from(apiKey)
    .where(
      and(
        eq(apiKey.userId, userId),
        eq(apiKey.workspaceId, canonicalWorkspaceId),
        eq(apiKey.canManageKeys, false),
        or(isNull(apiKey.creatorUserId), eq(apiKey.creatorUserId, userId)),
        isNull(apiKey.revokedAt),
        isNull(apiKey.disabledAt),
        or(isNull(apiKey.expiresAt), sql`${apiKey.expiresAt} > now()`),
      ),
    )
    .orderBy(apiKey.createdAt, apiKey.id);
  const keys = candidates.filter((key) => !key.name.startsWith("__"));
  if (keyId && !keys.some((key) => key.id === keyId))
    throw new WorkspaceFilesError("api_key_not_found", 404);
  return {
    keys,
    owner: {
      userId,
      apiKeyId: keyId ?? "",
      workspaceId: canonicalWorkspaceId,
    } satisfies FileOwner,
  };
}

const LEGACY_WORKSPACE_FILE_ROLES = new Set([
  "owner",
  "admin",
  "member",
  "viewer",
]);

type LockedWorkspaceFileReadContext = {
  executor: StoredFileReadExecutor &
    StoredFileDeleteExecutor &
    StoredFileInsertExecutor;
  keys: Array<{ id: string; name: string }>;
  owner: FileOwner;
};

async function withLockedLegacyWorkspaceFileRead<T>(
  userId: string,
  idOrSlug: string,
  keyId: string | undefined,
  operation: (context: LockedWorkspaceFileReadContext) => Promise<T> | T,
): Promise<T> {
  if (!idOrSlug || idOrSlug.length > 200) {
    throw new WorkspaceFilesError("invalid_workspace", 400);
  }

  return db.transaction(async (tx) => {
    const ownedRows = await tx
      .select({ id: workspace.id, userId: workspace.userId })
      .from(workspace)
      .where(
        and(
          eq(workspace.userId, userId),
          or(eq(workspace.id, idOrSlug), eq(workspace.slug, idOrSlug)),
        ),
      )
      .for("update")
      .limit(2);

    let workspaceId: string;
    let persistedRole: string | undefined;
    if (ownedRows.length === 1) {
      workspaceId = ownedRows[0].id;
      persistedRole = "owner";
    } else if (ownedRows.length > 1) {
      throw new WorkspaceFilesError("workspace_not_found", 404);
    } else {
      const memberCandidates = await tx
        .select({ id: workspace.id })
        .from(workspace)
        .innerJoin(
          workspaceMember,
          and(
            eq(workspaceMember.workspaceId, workspace.id),
            eq(workspaceMember.userId, userId),
          ),
        )
        .where(or(eq(workspace.id, idOrSlug), eq(workspace.slug, idOrSlug)))
        .for("update", { of: workspace })
        .limit(2);
      if (memberCandidates.length !== 1) {
        throw new WorkspaceFilesError("workspace_not_found", 404);
      }

      workspaceId = memberCandidates[0].id;
      persistedRole = (
        await tx
          .select({ role: workspaceMember.role })
          .from(workspaceMember)
          .where(
            and(
              eq(workspaceMember.workspaceId, workspaceId),
              eq(workspaceMember.userId, userId),
            ),
          )
          .for("update")
          .limit(1)
      )[0]?.role;
    }

    if (!persistedRole || !LEGACY_WORKSPACE_FILE_ROLES.has(persistedRole)) {
      throw new WorkspaceFilesError("workspace_not_found", 404);
    }

    const candidates = await tx
      .select({ id: apiKey.id, name: apiKey.name })
      .from(apiKey)
      .where(
        and(
          eq(apiKey.userId, userId),
          eq(apiKey.workspaceId, workspaceId),
          eq(apiKey.canManageKeys, false),
          or(isNull(apiKey.creatorUserId), eq(apiKey.creatorUserId, userId)),
          isNull(apiKey.revokedAt),
          isNull(apiKey.disabledAt),
          or(isNull(apiKey.expiresAt), sql`${apiKey.expiresAt} > now()`),
          sql`left(${apiKey.name}, 2) <> '__'`,
        ),
      )
      .orderBy(apiKey.createdAt, apiKey.id)
      .for("update");
    const keys = candidates.filter(
      (candidate) => !isReservedInternalApiKeyName(candidate.name),
    );
    if (keyId && !keys.some((candidate) => candidate.id === keyId)) {
      throw new WorkspaceFilesError("api_key_not_found", 404);
    }

    return operation({
      executor: tx,
      keys,
      owner: { userId, apiKeyId: keyId ?? "", workspaceId },
    });
  });
}

export async function readWorkspaceFilesForUser(
  userId: string,
  workspaceId: string,
  keyId?: string,
  cursor?: string,
): Promise<WorkspaceFilesResponse> {
  return withLockedLegacyWorkspaceFileRead(
    userId,
    workspaceId,
    keyId,
    async ({ executor, keys, owner }) => {
      if (!keyId) return { keys, files: [], cursor: null, hasMore: false };
      const page = await listStoredFilesWithExecutor(
        executor,
        owner,
        50,
        cursor,
      );
      if (!page) throw new WorkspaceFilesError("invalid_cursor", 400);
      return {
        keys,
        files: page.files.map(toItem),
        cursor: page.files.at(-1)?.id ?? null,
        hasMore: page.hasMore,
      };
    },
  );
}

export async function uploadWorkspaceFileForUser(
  userId: string,
  workspaceId: string,
  keyId: string,
  file: File,
) {
  if (!keyId) throw new WorkspaceFilesError("missing_key_id", 400);
  await access(userId, workspaceId, keyId);
  if (file.size > 100 * 1024 * 1024)
    throw new WorkspaceFilesError("file_too_large", 413);
  const bytes = new Uint8Array(await file.arrayBuffer());
  return withLockedLegacyWorkspaceFileRead(
    userId,
    workspaceId,
    keyId,
    async ({ executor, owner }) => {
      const stored = await storeUploadedFileWithExecutor(executor, {
        ...owner,
        id: `file_${crypto.randomUUID().replaceAll("-", "")}`,
        filename: file.name || "upload.bin",
        mimeType: file.type || "application/octet-stream",
        bytes,
      });
      return toItem(stored);
    },
  );
}

export async function deleteWorkspaceFileForUser(
  userId: string,
  workspaceId: string,
  keyId: string,
  fileId: string,
) {
  if (!keyId || !fileId) throw new WorkspaceFilesError("invalid_request", 400);
  return withLockedLegacyWorkspaceFileRead(
    userId,
    workspaceId,
    keyId,
    async ({ executor, owner }) => {
      const deleted = await deleteStoredFileWithExecutor(
        executor,
        owner,
        fileId,
      );
      if (!deleted) throw new WorkspaceFilesError("file_not_found", 404);
      return { id: deleted.id, type: "file_deleted" };
    },
  );
}

export async function readWorkspaceFileContentForUser(
  userId: string,
  workspaceId: string,
  keyId: string,
  fileId: string,
) {
  if (!keyId || !fileId) throw new WorkspaceFilesError("invalid_request", 400);
  return withLockedLegacyWorkspaceFileRead(
    userId,
    workspaceId,
    keyId,
    async ({ executor, owner }) => {
      const file = await readStoredFileWithBytesWithExecutor(
        executor,
        owner,
        fileId,
      );
      if (!file) throw new WorkspaceFilesError("file_not_found", 404);
      return file;
    },
  );
}

function validChatInferenceFileId(value: string) {
  return (
    value.length > 0 &&
    value.length <= 200 &&
    value.trim() === value &&
    !/[\u0000-\u001f\u007f]/.test(value)
  );
}

/**
 * Reads an attachment only after rechecking the caller's inference capability
 * and exact ordinary-key ownership in the same short database transaction.
 * This intentionally does not widen the generic Workspace file API.
 */
export async function readWorkspaceFileContentForChatInference(
  userId: string,
  workspaceId: string,
  keyId: string,
  fileId: string,
) {
  if (![userId, workspaceId, keyId, fileId].every(validChatInferenceFileId)) {
    throw new WorkspaceFilesError("invalid_request", 400);
  }

  return db.transaction(async (tx) => {
    const notFound = () => new WorkspaceFilesError("file_not_found", 404);
    const [lockedWorkspace] = await tx
      .select({ id: workspace.id, userId: workspace.userId })
      .from(workspace)
      .where(eq(workspace.id, workspaceId))
      .for("update")
      .limit(1);
    if (!lockedWorkspace) throw notFound();

    const persistedRole =
      lockedWorkspace.userId === userId
        ? "owner"
        : (
            await tx
              .select({ role: workspaceMember.role })
              .from(workspaceMember)
              .where(
                and(
                  eq(workspaceMember.workspaceId, workspaceId),
                  eq(workspaceMember.userId, userId),
                ),
              )
              .for("update")
              .limit(1)
          )[0]?.role;
    const inferenceCapability = evaluateWorkspaceCapability(
      persistedRole,
      "inference_execute",
      {
        developerBillingRolesEnabled:
          parseWorkspaceDeveloperBillingRolesEnabled(
            process.env.WORKSPACE_DEVELOPER_BILLING_ROLES_ENABLED,
          ),
      },
    );
    if (inferenceCapability.decision !== "allow") throw notFound();

    const [lockedKey] = await tx
      .select({ id: apiKey.id, name: apiKey.name })
      .from(apiKey)
      .where(
        and(
          eq(apiKey.id, keyId),
          eq(apiKey.userId, userId),
          eq(apiKey.workspaceId, workspaceId),
          eq(apiKey.canManageKeys, false),
          or(isNull(apiKey.creatorUserId), eq(apiKey.creatorUserId, userId)),
          isNull(apiKey.revokedAt),
          isNull(apiKey.disabledAt),
          or(isNull(apiKey.expiresAt), sql`${apiKey.expiresAt} > now()`),
        ),
      )
      .for("update")
      .limit(1);
    if (!lockedKey || isReservedInternalApiKeyName(lockedKey.name))
      throw notFound();

    const [file] = await tx
      .select({
        id: gatewayFile.id,
        createdAt: gatewayFile.createdAt,
        filename: gatewayFile.filename,
        mimeType: gatewayFile.mimeType,
        sizeBytes: gatewayFile.sizeBytes,
        source: gatewayFile.source,
        bytes: gatewayFile.bytes,
      })
      .from(gatewayFile)
      .where(
        and(
          eq(gatewayFile.id, fileId),
          eq(gatewayFile.userId, userId),
          eq(gatewayFile.workspaceId, workspaceId),
          eq(gatewayFile.apiKeyId, keyId),
        ),
      )
      .limit(1);
    if (!file) throw notFound();
    return file;
  });
}

function toItem(file: StoredFileMetadata): WorkspaceFileItem {
  return {
    id: file.id,
    filename: file.filename,
    mimeType: file.mimeType,
    sizeBytes: file.sizeBytes,
    createdAt: file.createdAt.toISOString(),
    downloadable: false,
  };
}
