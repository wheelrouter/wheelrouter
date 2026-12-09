import { and, desc, eq, isNull, lt, or } from "drizzle-orm";
import { db } from "#/db";
import { gatewayFile } from "#/db/schema";

export type FileOwner = {
  userId: string;
  apiKeyId: string;
  workspaceId: string | null;
};
const metadata = {
  id: gatewayFile.id,
  createdAt: gatewayFile.createdAt,
  filename: gatewayFile.filename,
  mimeType: gatewayFile.mimeType,
  sizeBytes: gatewayFile.sizeBytes,
  source: gatewayFile.source,
};
export type StoredFileMetadata = Pick<
  typeof gatewayFile.$inferSelect,
  keyof typeof metadata
>;
export type StoredFileWithBytes = StoredFileMetadata & { bytes: Uint8Array };
export type StoredFileInsertExecutor = Pick<typeof db, "insert">;
export type StoredFileReadExecutor = Pick<typeof db, "select">;
export type StoredFileDeleteExecutor = Pick<typeof db, "delete">;

function ownedBy(owner: FileOwner) {
  return and(
    eq(gatewayFile.userId, owner.userId),
    eq(gatewayFile.apiKeyId, owner.apiKeyId),
    owner.workspaceId === null
      ? isNull(gatewayFile.workspaceId)
      : eq(gatewayFile.workspaceId, owner.workspaceId),
  );
}

export async function storeUploadedFileWithExecutor(
  executor: StoredFileInsertExecutor,
  input: FileOwner & {
    id: string;
    filename: string;
    mimeType: string;
    bytes: Uint8Array;
  },
) {
  // Metadata and bytes are one row: a failed INSERT cannot leave either half behind.
  const [file] = await executor
    .insert(gatewayFile)
    .values({
      ...input,
      source: "user_upload",
      sizeBytes: input.bytes.byteLength,
      createdAt: new Date(),
    })
    .returning(metadata);
  return file;
}

export async function storeUploadedFile(
  input: FileOwner & {
    id: string;
    filename: string;
    mimeType: string;
    bytes: Uint8Array;
  },
) {
  return storeUploadedFileWithExecutor(db, input);
}

export async function readStoredFileWithExecutor(
  executor: StoredFileReadExecutor,
  owner: FileOwner,
  id: string,
) {
  const [file] = await executor
    .select(metadata)
    .from(gatewayFile)
    .where(and(ownedBy(owner), eq(gatewayFile.id, id)))
    .limit(1);
  return file ?? null;
}

export async function readStoredFile(owner: FileOwner, id: string) {
  return readStoredFileWithExecutor(db, owner, id);
}

export async function readStoredFileWithBytesWithExecutor(
  executor: StoredFileReadExecutor,
  owner: FileOwner,
  id: string,
): Promise<StoredFileWithBytes | null> {
  const [file] = await executor
    .select({ ...metadata, bytes: gatewayFile.bytes })
    .from(gatewayFile)
    .where(and(ownedBy(owner), eq(gatewayFile.id, id)))
    .limit(1);
  return file ?? null;
}

export async function readStoredFileWithBytes(
  owner: FileOwner,
  id: string,
): Promise<StoredFileWithBytes | null> {
  return readStoredFileWithBytesWithExecutor(db, owner, id);
}

export async function listStoredFilesWithExecutor(
  executor: StoredFileReadExecutor,
  owner: FileOwner,
  limit: number,
  cursor?: string,
) {
  const previous = cursor
    ? await readStoredFileWithExecutor(executor, owner, cursor)
    : null;
  if (cursor && !previous) return null;
  const rows = await executor
    .select(metadata)
    .from(gatewayFile)
    .where(
      and(
        ownedBy(owner),
        previous
          ? or(
              lt(gatewayFile.createdAt, previous.createdAt),
              and(
                eq(gatewayFile.createdAt, previous.createdAt),
                lt(gatewayFile.id, previous.id),
              ),
            )
          : undefined,
      ),
    )
    .orderBy(desc(gatewayFile.createdAt), desc(gatewayFile.id))
    .limit(limit + 1);
  return { files: rows.slice(0, limit), hasMore: rows.length > limit };
}

export async function listStoredFiles(
  owner: FileOwner,
  limit: number,
  cursor?: string,
) {
  return listStoredFilesWithExecutor(db, owner, limit, cursor);
}

export async function deleteStoredFileWithExecutor(
  executor: StoredFileDeleteExecutor,
  owner: FileOwner,
  id: string,
) {
  const [deleted] = await executor
    .delete(gatewayFile)
    .where(and(ownedBy(owner), eq(gatewayFile.id, id)))
    .returning({ id: gatewayFile.id });
  return deleted ?? null;
}

export async function deleteStoredFile(owner: FileOwner, id: string) {
  return deleteStoredFileWithExecutor(db, owner, id);
}
