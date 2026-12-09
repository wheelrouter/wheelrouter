import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
  randomUUID,
} from "node:crypto";

import { and, desc, eq, isNull, sql } from "drizzle-orm";

import { db } from "#/db";
import { providerCredential, workspace, workspaceMember } from "#/db/schema";
import { isModelAllowedByPolicy, type ProviderId } from "#/lib/ai/models";
import {
  createByokKeyHint,
  formatByokKeyLabel,
  normalizeByokKeyHint,
  readByokEncryptionSecret,
  readProviderKey,
} from "#/lib/byok-security";
import { parseByokPolicyList } from "#/lib/byok-policy";
import { readCurrentSession } from "#/lib/session.server";

const supportedProviders = [
  "openai",
  "anthropic",
  "gemini",
  "mistral",
  "deepseek",
  "xai",
  "groq",
  "together",
  "moonshotai",
  "openrouter",
] as const;

const dbSchemaDriftErrorCodes = new Set(["42P01", "42703"]);

function isDbSchemaDriftError(
  error: unknown,
): error is { code: string | number } {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    dbSchemaDriftErrorCodes.has(String(error.code))
  );
}

async function requireUserId() {
  const session = await readCurrentSession();

  if (!session) {
    throw new Response("Unauthorized", { status: 401 });
  }

  return session.user.id;
}

export async function listProviderCredentialsForCurrentUser() {
  const userId = await requireUserId();
  return listProviderCredentialsForUser(userId);
}

export async function listProviderCredentialsForUser(
  userId: string,
  workspaceId?: string | null,
) {
  let rows: ProviderCredentialSelectRow[];
  const scopeFilter =
    workspaceId === undefined
      ? eq(providerCredential.userId, userId)
      : workspaceId === null
        ? and(
            eq(providerCredential.userId, userId),
            isNull(providerCredential.workspaceId),
          )
        : eq(providerCredential.workspaceId, workspaceId);

  try {
    rows = await db
      .select({
        allowedApiKeyHashes: providerCredential.allowedApiKeyHashes,
        allowedModels: providerCredential.allowedModels,
        allowedUserIds: providerCredential.allowedUserIds,
        createdAt: providerCredential.createdAt,
        disabledAt: providerCredential.disabledAt,
        id: providerCredential.id,
        isFallback: providerCredential.isFallback,
        keyLast4: providerCredential.keyLast4,
        keyPrefix: providerCredential.keyPrefix,
        lastUsedAt: providerCredential.lastUsedAt,
        name: providerCredential.name,
        provider: providerCredential.provider,
        sortOrder: providerCredential.sortOrder,
        workspaceId: providerCredential.workspaceId,
      })
      .from(providerCredential)
      .where(
        and(
          scopeFilter,
          isNull(providerCredential.revokedAt),
          credentialManagementScope(userId),
        ),
      )
      .orderBy(desc(providerCredential.createdAt));
  } catch (error) {
    if (!isDbSchemaDriftError(error)) {
      throw error;
    }

    // Keep the authenticated dashboard usable while a deploy is ahead of
    // database migrations. The migration runner still needs to be applied for
    // BYOK to become writable again, but the whole app should not white-screen.
    console.warn("provider credential schema is behind deployed code", {
      code: String(error.code),
    });

    return [];
  }

  return rows.map((row) => ({
    ...row,
    ...normalizeByokKeyHint(row),
    createdAt: row.createdAt.toISOString(),
    lastUsedAt: row.lastUsedAt?.toISOString() ?? null,
  }));
}

type ProviderCredentialSelectRow = {
  allowedApiKeyHashes: string | null;
  allowedModels: string | null;
  allowedUserIds: string | null;
  createdAt: Date;
  disabledAt: Date | null;
  id: string;
  isFallback: boolean;
  keyLast4: string;
  keyPrefix: string;
  lastUsedAt: Date | null;
  name: string;
  provider: string;
  sortOrder: number;
  workspaceId: string | null;
};

type ProviderCredentialRow = Awaited<
  ReturnType<typeof listProviderCredentialsForUser>
>[number];

export async function listOpenRouterByokCredentialsForUser(
  userId: string,
  filters: {
    limit?: number;
    offset?: number;
    provider?: string;
    workspaceId?: string | null;
  } = {},
) {
  const credentials = await listProviderCredentialsForUser(
    userId,
    filters.workspaceId,
  );
  const filteredCredentials = credentials.filter(
    (credential) =>
      (!filters.provider || credential.provider === filters.provider) &&
      (filters.workspaceId === undefined ||
        credential.workspaceId === filters.workspaceId),
  );
  const limit = clampInteger(filters.limit ?? 50, 1, 100);
  const offset = Math.max(0, filters.offset ?? 0);
  const page = filteredCredentials.slice(offset, offset + limit);

  return {
    data: page.map(formatOpenRouterByokCredential),
    has_more: offset + page.length < filteredCredentials.length,
    limit,
    offset,
    total_count: filteredCredentials.length,
  };
}

export async function getOpenRouterByokCredentialForUser(
  userId: string,
  id: string,
) {
  const credential = await getProviderCredentialForUser(userId, id);

  return credential
    ? { data: formatOpenRouterByokCredential(credential) }
    : null;
}

export async function createOpenRouterByokCredentialForUser(
  userId: string,
  input: {
    allowed_api_key_hashes?: unknown;
    allowed_models?: unknown;
    allowed_user_ids?: unknown;
    disabled?: unknown;
    is_fallback?: unknown;
    key?: unknown;
    name?: unknown;
    provider?: unknown;
    providerKey?: unknown;
    workspace_id?: unknown;
  },
) {
  const created = await createProviderCredentialForUser(userId, {
    allowedApiKeyHashes: input.allowed_api_key_hashes,
    allowedModels: input.allowed_models,
    allowedUserIds: input.allowed_user_ids,
    disabled: input.disabled,
    isFallback: input.is_fallback,
    name: input.name,
    provider: input.provider,
    providerKey: input.key ?? input.providerKey,
    workspaceId: input.workspace_id,
  });

  if ("error" in created) {
    return created;
  }

  return {
    data: formatOpenRouterByokCredential(created),
  };
}

export async function updateOpenRouterByokCredentialForUser(
  userId: string,
  id: string,
  input: {
    allowed_api_key_hashes?: unknown;
    allowed_models?: unknown;
    allowed_user_ids?: unknown;
    disabled?: unknown;
    is_fallback?: unknown;
    key?: unknown;
    name?: unknown;
  },
) {
  const updated = await updateProviderCredentialForUser(userId, id, {
    ...("allowed_api_key_hashes" in input
      ? { allowedApiKeyHashes: input.allowed_api_key_hashes }
      : {}),
    ...("allowed_models" in input
      ? { allowedModels: input.allowed_models }
      : {}),
    ...("allowed_user_ids" in input
      ? { allowedUserIds: input.allowed_user_ids }
      : {}),
    ...("disabled" in input ? { disabled: input.disabled } : {}),
    ...("is_fallback" in input ? { isFallback: input.is_fallback } : {}),
    ...("name" in input ? { name: input.name } : {}),
    ...("key" in input ? { providerKey: input.key } : {}),
  });

  if (!updated || "error" in updated) {
    return updated;
  }

  return {
    data: formatOpenRouterByokCredential(updated),
  };
}

// Credential creators retain personal ownership, but shared credentials require
// current workspace administration. Read filters also hide stale shared entries.
function credentialManagementScope(userId: string) {
  return sql`(${providerCredential.workspaceId} is null or exists (
    select 1 from ${workspace} w
    where w.id = ${providerCredential.workspaceId}
      and (w.user_id = ${userId} or exists (
        select 1 from ${workspaceMember} m
        where m.workspace_id = w.id and m.user_id = ${userId}
          and m.role in ('owner', 'admin')
      ))
  ))`;
}

async function readCredentialWorkspaceAccess(
  executor: Pick<typeof db, "select">,
  userId: string,
  workspaceId: string | null,
) {
  if (!workspaceId) return "allowed";
  // Membership removals/demotions lock the workspace before its members. Keep
  // the same order and retain the locks until the credential write commits.
  const [currentWorkspace] = await executor
    .select({ userId: workspace.userId })
    .from(workspace)
    .where(eq(workspace.id, workspaceId))
    .for("key share")
    .limit(1);
  if (!currentWorkspace) return "not_found";
  if (currentWorkspace.userId === userId) return "allowed";
  const [member] = await executor
    .select({ role: workspaceMember.role })
    .from(workspaceMember)
    .where(
      and(
        eq(workspaceMember.workspaceId, workspaceId),
        eq(workspaceMember.userId, userId),
      ),
    )
    .for("update")
    .limit(1);
  if (!member) return "not_found";
  return member.role === "admin" || member.role === "owner"
    ? "allowed"
    : "forbidden";
}

export async function getProviderCredentialForUser(userId: string, id: string) {
  return db.transaction((tx) => getManagedProviderCredential(tx, userId, id));
}

async function getManagedProviderCredential(
  executor: Pick<typeof db, "select">,
  userId: string,
  id: string,
) {
  const [row] = await executor
    .select({
      allowedApiKeyHashes: providerCredential.allowedApiKeyHashes,
      allowedModels: providerCredential.allowedModels,
      allowedUserIds: providerCredential.allowedUserIds,
      createdAt: providerCredential.createdAt,
      disabledAt: providerCredential.disabledAt,
      id: providerCredential.id,
      isFallback: providerCredential.isFallback,
      keyLast4: providerCredential.keyLast4,
      keyPrefix: providerCredential.keyPrefix,
      lastUsedAt: providerCredential.lastUsedAt,
      name: providerCredential.name,
      provider: providerCredential.provider,
      sortOrder: providerCredential.sortOrder,
      workspaceId: providerCredential.workspaceId,
    })
    .from(providerCredential)
    .where(
      and(
        eq(providerCredential.id, id),
        eq(providerCredential.userId, userId),
        isNull(providerCredential.revokedAt),
      ),
    )
    .limit(1);

  if (
    row &&
    (await readCredentialWorkspaceAccess(executor, userId, row.workspaceId)) !==
      "allowed"
  )
    return null;

  return row
    ? {
        ...row,
        ...normalizeByokKeyHint(row),
        createdAt: row.createdAt.toISOString(),
        lastUsedAt: row.lastUsedAt?.toISOString() ?? null,
      }
    : null;
}

export async function createProviderCredentialForCurrentUser(input: {
  name?: unknown;
  provider?: unknown;
  providerKey?: unknown;
  workspaceId?: unknown;
}) {
  const userId = await requireUserId();
  return createProviderCredentialForUser(userId, input);
}

export async function createProviderCredentialForUser(
  userId: string,
  input: {
    allowedApiKeyHashes?: unknown;
    allowedModels?: unknown;
    allowedUserIds?: unknown;
    disabled?: unknown;
    isFallback?: unknown;
    name?: unknown;
    provider?: unknown;
    providerKey?: unknown;
    workspaceId?: unknown;
  },
) {
  const provider = normalizeProvider(input.provider);
  const providerKey = readProviderKey(input.providerKey);
  const workspaceId = readNullableString(input.workspaceId, 120);

  if (!provider) {
    return { error: "Unsupported provider." };
  }

  if (!providerKey) {
    return { error: "Provider key is required." };
  }

  const allowedApiKeyHashes = parseByokPolicyList(
    input.allowedApiKeyHashes,
    "allowed_api_key_hashes",
  );
  const allowedModels = parseByokPolicyList(
    input.allowedModels,
    "allowed_models",
  );
  const allowedUserIds = parseByokPolicyList(
    input.allowedUserIds,
    "allowed_user_ids",
  );

  if (!allowedApiKeyHashes.ok) {
    return { error: allowedApiKeyHashes.error };
  }

  if (!allowedModels.ok) {
    return { error: allowedModels.error };
  }

  if (!allowedUserIds.ok) {
    return { error: allowedUserIds.error };
  }

  const encrypted = encryptProviderKey(providerKey);
  const keyHint = createByokKeyHint(providerKey);
  return db.transaction(async (tx) => {
    const access = await readCredentialWorkspaceAccess(tx, userId, workspaceId);
    if (access !== "allowed") {
      return {
        error:
          access === "not_found"
            ? "Workspace not found."
            : "Workspace admin access required.",
      };
    }
    const [created] = await tx
      .insert(providerCredential)
      .values({
        id: randomUUID(),
        allowedApiKeyHashes: allowedApiKeyHashes.value,
        allowedModels: allowedModels.value,
        allowedUserIds: allowedUserIds.value,
        disabledAt: input.disabled === true ? new Date() : null,
        encryptedKey: encrypted.encryptedKey,
        encryptionIv: encrypted.iv,
        encryptionTag: encrypted.tag,
        isFallback: input.isFallback === true,
        keyLast4: keyHint.keyLast4,
        keyPrefix: keyHint.keyPrefix,
        name: readName(input.name, provider),
        provider,
        userId,
        workspaceId,
      })
      .returning({
        allowedApiKeyHashes: providerCredential.allowedApiKeyHashes,
        allowedModels: providerCredential.allowedModels,
        allowedUserIds: providerCredential.allowedUserIds,
        createdAt: providerCredential.createdAt,
        disabledAt: providerCredential.disabledAt,
        id: providerCredential.id,
        isFallback: providerCredential.isFallback,
        keyLast4: providerCredential.keyLast4,
        keyPrefix: providerCredential.keyPrefix,
        name: providerCredential.name,
        provider: providerCredential.provider,
        sortOrder: providerCredential.sortOrder,
        workspaceId: providerCredential.workspaceId,
      });

    if (!created) {
      throw new Response("Unable to create provider credential", {
        status: 500,
      });
    }

    return {
      ...created,
      createdAt: created.createdAt.toISOString(),
      lastUsedAt: null,
    };
  });
}

export async function updateProviderCredentialForUser(
  userId: string,
  id: string,
  input: {
    allowedApiKeyHashes?: unknown;
    allowedModels?: unknown;
    allowedUserIds?: unknown;
    disabled?: unknown;
    isFallback?: unknown;
    name?: unknown;
    providerKey?: unknown;
  },
) {
  return db.transaction(async (tx) => {
    const existing = await getManagedProviderCredential(tx, userId, id);

    if (!existing) {
      return null;
    }

    const values: Partial<typeof providerCredential.$inferInsert> = {};

    if ("allowedApiKeyHashes" in input) {
      const policy = parseByokPolicyList(
        input.allowedApiKeyHashes,
        "allowed_api_key_hashes",
      );

      if (!policy.ok) {
        return { error: policy.error };
      }

      values.allowedApiKeyHashes = policy.value;
    }

    if ("allowedModels" in input) {
      const policy = parseByokPolicyList(input.allowedModels, "allowed_models");

      if (!policy.ok) {
        return { error: policy.error };
      }

      values.allowedModels = policy.value;
    }

    if ("allowedUserIds" in input) {
      const policy = parseByokPolicyList(
        input.allowedUserIds,
        "allowed_user_ids",
      );

      if (!policy.ok) {
        return { error: policy.error };
      }

      values.allowedUserIds = policy.value;
    }

    if ("disabled" in input && typeof input.disabled === "boolean") {
      values.disabledAt = input.disabled ? new Date() : null;
    }

    if ("isFallback" in input && typeof input.isFallback === "boolean") {
      values.isFallback = input.isFallback;
    }

    if ("name" in input) {
      values.name = readName(input.name, existing.provider);
    }

    if ("providerKey" in input && input.providerKey !== undefined) {
      const providerKey = readProviderKey(input.providerKey);

      if (!providerKey) {
        return { error: "Provider key is required." };
      }

      const encrypted = encryptProviderKey(providerKey);
      const keyHint = createByokKeyHint(providerKey);
      values.encryptedKey = encrypted.encryptedKey;
      values.encryptionIv = encrypted.iv;
      values.encryptionTag = encrypted.tag;
      values.keyLast4 = keyHint.keyLast4;
      values.keyPrefix = keyHint.keyPrefix;
    }

    if (Object.keys(values).length === 0) {
      return existing;
    }

    const [updated] = await tx
      .update(providerCredential)
      .set(values)
      .where(
        and(
          eq(providerCredential.id, id),
          eq(providerCredential.userId, userId),
          isNull(providerCredential.revokedAt),
        ),
      )
      .returning({
        allowedApiKeyHashes: providerCredential.allowedApiKeyHashes,
        allowedModels: providerCredential.allowedModels,
        allowedUserIds: providerCredential.allowedUserIds,
        createdAt: providerCredential.createdAt,
        disabledAt: providerCredential.disabledAt,
        id: providerCredential.id,
        isFallback: providerCredential.isFallback,
        keyLast4: providerCredential.keyLast4,
        keyPrefix: providerCredential.keyPrefix,
        lastUsedAt: providerCredential.lastUsedAt,
        name: providerCredential.name,
        provider: providerCredential.provider,
        sortOrder: providerCredential.sortOrder,
        workspaceId: providerCredential.workspaceId,
      });

    return updated
      ? {
          ...updated,
          createdAt: updated.createdAt.toISOString(),
          lastUsedAt: updated.lastUsedAt?.toISOString() ?? null,
        }
      : null;
  });
}

type ByokRouteInput = {
  apiKeyHash?: string | null;
  modelId: string;
  provider: ProviderId;
  userId: string;
  workspaceId: string | null;
};

export type ByokRouteCredential = {
  apiKey: string;
  id: string;
  isFallback: boolean;
  label: string;
  sortOrder: number;
};

export type ByokCatalogCredential = ByokRouteCredential & {
  allowedModels: Array<string> | null;
};

export async function findByokCatalogCredentials(input: {
  apiKeyHash?: string | null;
  provider: ProviderId;
  userId: string;
  workspaceId: string | null;
}): Promise<Array<ByokCatalogCredential>> {
  const rows = await db
    .select({
      allowedApiKeyHashes: providerCredential.allowedApiKeyHashes,
      allowedModels: providerCredential.allowedModels,
      allowedUserIds: providerCredential.allowedUserIds,
      encryptedKey: providerCredential.encryptedKey,
      encryptionIv: providerCredential.encryptionIv,
      encryptionTag: providerCredential.encryptionTag,
      id: providerCredential.id,
      isFallback: providerCredential.isFallback,
      keyLast4: providerCredential.keyLast4,
      keyPrefix: providerCredential.keyPrefix,
      sortOrder: providerCredential.sortOrder,
      userId: providerCredential.userId,
      workspaceId: providerCredential.workspaceId,
    })
    .from(providerCredential)
    .where(
      and(
        eq(providerCredential.provider, input.provider),
        input.workspaceId === null
          ? and(
              eq(providerCredential.userId, input.userId),
              isNull(providerCredential.workspaceId),
            )
          : eq(providerCredential.workspaceId, input.workspaceId),
        isNull(providerCredential.disabledAt),
        isNull(providerCredential.revokedAt),
      ),
    )
    .orderBy(
      providerCredential.isFallback,
      providerCredential.sortOrder,
      providerCredential.id,
    );

  return rows
    .filter((row) => byokCredentialMatchesScope(row, input))
    .map((credential) => ({
      allowedModels: parsePolicyAllowlist(credential.allowedModels),
      apiKey: decryptProviderKey({
        encryptedKey: credential.encryptedKey,
        iv: credential.encryptionIv,
        tag: credential.encryptionTag,
      }),
      id: credential.id,
      isFallback: credential.isFallback,
      label: formatByokKeyLabel(credential),
      sortOrder: credential.sortOrder,
    }));
}

export async function findByokCredentialsForRoute(
  input: ByokRouteInput,
): Promise<Array<ByokRouteCredential>> {
  const rows = await db
    .select({
      allowedApiKeyHashes: providerCredential.allowedApiKeyHashes,
      allowedModels: providerCredential.allowedModels,
      allowedUserIds: providerCredential.allowedUserIds,
      encryptedKey: providerCredential.encryptedKey,
      encryptionIv: providerCredential.encryptionIv,
      encryptionTag: providerCredential.encryptionTag,
      id: providerCredential.id,
      isFallback: providerCredential.isFallback,
      keyLast4: providerCredential.keyLast4,
      keyPrefix: providerCredential.keyPrefix,
      sortOrder: providerCredential.sortOrder,
      userId: providerCredential.userId,
      workspaceId: providerCredential.workspaceId,
    })
    .from(providerCredential)
    .where(
      and(
        eq(providerCredential.provider, input.provider),
        input.workspaceId === null
          ? and(
              eq(providerCredential.userId, input.userId),
              isNull(providerCredential.workspaceId),
            )
          : eq(providerCredential.workspaceId, input.workspaceId),
        isNull(providerCredential.disabledAt),
        isNull(providerCredential.revokedAt),
      ),
    )
    .orderBy(
      providerCredential.isFallback,
      providerCredential.sortOrder,
      providerCredential.id,
    );

  return rows
    .filter((row) => byokCredentialMatchesRoute(row, input))
    .map((credential) => ({
      apiKey: decryptProviderKey({
        encryptedKey: credential.encryptedKey,
        iv: credential.encryptionIv,
        tag: credential.encryptionTag,
      }),
      id: credential.id,
      isFallback: credential.isFallback,
      label: formatByokKeyLabel(credential),
      sortOrder: credential.sortOrder,
    }));
}

export async function findByokCredentialForRoute(input: ByokRouteInput) {
  return (await findByokCredentialsForRoute(input))[0] ?? null;
}

function byokCredentialMatchesRoute(
  row: {
    allowedApiKeyHashes: string | null;
    allowedModels: string | null;
    allowedUserIds: string | null;
    userId: string;
    workspaceId: string | null;
  },
  input: ByokRouteInput,
) {
  const allowedModels = parsePolicyAllowlist(row.allowedModels);

  return (
    byokCredentialMatchesScope(row, input) &&
    (!allowedModels || isModelAllowedByPolicy(input.modelId, allowedModels))
  );
}

function byokCredentialMatchesScope(
  row: {
    allowedApiKeyHashes: string | null;
    allowedUserIds: string | null;
    userId: string;
    workspaceId: string | null;
  },
  input: {
    apiKeyHash?: string | null;
    userId: string;
    workspaceId: string | null;
  },
) {
  const allowedApiKeyHashes = parseApiKeyHashAllowlist(row.allowedApiKeyHashes);
  const allowedUserIds = parsePolicyAllowlist(row.allowedUserIds);

  return (
    (input.workspaceId === null
      ? row.userId === input.userId && row.workspaceId === null
      : row.workspaceId === input.workspaceId) &&
    (!allowedApiKeyHashes ||
      Boolean(
        input.apiKeyHash && allowedApiKeyHashes.includes(input.apiKeyHash),
      )) &&
    (!allowedUserIds || allowedUserIds.includes(input.userId))
  );
}

export async function revokeProviderCredentialForCurrentUser(id: string) {
  const userId = await requireUserId();
  const revoked = await revokeProviderCredentialForUser(userId, id);
  if (!revoked)
    throw new Response("Provider credential not found", { status: 404 });
  return { ok: true };
}

export async function revokeProviderCredentialForUser(
  userId: string,
  id: string,
) {
  return db.transaction(async (tx) => {
    const credential = await getManagedProviderCredential(tx, userId, id);
    if (!credential) return null;
    const [revoked] = await tx
      .update(providerCredential)
      .set(providerCredentialTombstone())
      .where(
        and(
          eq(providerCredential.id, id),
          eq(providerCredential.userId, userId),
          isNull(providerCredential.revokedAt),
        ),
      )
      .returning({ id: providerCredential.id });
    return revoked ? { deleted: true } : null;
  });
}

function providerCredentialTombstone() {
  return {
    encryptedKey: "",
    encryptionIv: "",
    encryptionTag: "",
    keyLast4: "",
    keyPrefix: "",
    revokedAt: new Date(),
  };
}

export function formatOpenRouterByokCredential(row: ProviderCredentialRow) {
  return {
    allowed_api_key_hashes: parseNullableStringList(row.allowedApiKeyHashes),
    allowed_models: parseNullableStringList(row.allowedModels),
    allowed_user_ids: parseNullableStringList(row.allowedUserIds),
    created_at: row.createdAt,
    disabled: Boolean(row.disabledAt),
    id: row.id,
    is_fallback: row.isFallback,
    // OpenRouter returns a masked key label. Keep this derived from stored
    // prefix/last4 only; raw provider key material is encrypted and never read
    // back for control-plane responses.
    label: formatByokKeyLabel(row),
    name: row.name,
    provider: row.provider,
    sort_order: row.sortOrder,
    workspace_id: row.workspaceId,
  };
}

function encryptProviderKey(providerKey: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", readEncryptionKey(), iv);
  const encrypted = Buffer.concat([
    cipher.update(providerKey, "utf8"),
    cipher.final(),
  ]);

  return {
    encryptedKey: encrypted.toString("base64url"),
    iv: iv.toString("base64url"),
    tag: cipher.getAuthTag().toString("base64url"),
  };
}

function decryptProviderKey(input: {
  encryptedKey: string;
  iv: string;
  tag: string;
}) {
  const decipher = createDecipheriv(
    "aes-256-gcm",
    readEncryptionKey(),
    Buffer.from(input.iv, "base64url"),
  );
  decipher.setAuthTag(Buffer.from(input.tag, "base64url"));

  return Buffer.concat([
    decipher.update(Buffer.from(input.encryptedKey, "base64url")),
    decipher.final(),
  ]).toString("utf8");
}

function readEncryptionKey() {
  return createHash("sha256").update(readByokEncryptionSecret()).digest();
}

function normalizeProvider(input: unknown) {
  return supportedProviders.find((provider) => provider === input) ?? null;
}

function readName(input: unknown, provider: string) {
  return typeof input === "string" && input.trim()
    ? input.trim().slice(0, 80)
    : `${provider} BYOK`;
}

function readNullableString(input: unknown, maxLength: number) {
  return typeof input === "string" && input.trim()
    ? input.trim().slice(0, maxLength)
    : null;
}

function clampInteger(value: number, min: number, max: number) {
  if (!Number.isFinite(value)) {
    return min;
  }

  return Math.min(max, Math.max(min, Math.trunc(value)));
}

function parseNullableStringList(input: string | null) {
  if (!input) {
    return null;
  }

  try {
    const parsed = JSON.parse(input) as unknown;

    return Array.isArray(parsed)
      ? parsed.filter((value): value is string => typeof value === "string")
      : null;
  } catch {
    // Older rows may have been created before JSON policy storage existed.
    // Treat malformed policy metadata as unrestricted instead of breaking the
    // key vault API, then let future migrations repair individual records.
    return null;
  }
}

function parseApiKeyHashAllowlist(input: string | null) {
  return parsePolicyAllowlist(input);
}

function parsePolicyAllowlist(input: string | null) {
  if (!input) {
    return null;
  }

  try {
    const parsed = JSON.parse(input) as unknown;

    if (
      !Array.isArray(parsed) ||
      !parsed.every(
        (value): value is string =>
          typeof value === "string" && Boolean(value.trim()),
      )
    ) {
      return [];
    }

    return parsed.map((value) => value.trim());
  } catch {
    // Access-control metadata fails closed. Only a database null means the
    // credential is unrestricted.
    return [];
  }
}
