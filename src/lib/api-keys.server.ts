import { createHash, randomBytes, randomUUID } from "node:crypto";

import { and, count, desc, eq, inArray, isNull, or, sql } from "drizzle-orm";

import { safeDatabaseError } from "#/lib/safe-database-error";
import { db } from "#/db";
import {
  apiKey,
  apiKeyAuditEvent,
  apiKeyAuthCode,
  workspace,
  workspaceMember,
} from "#/db/schema";
import {
  ApiKeyCreatorAttributionError,
  ApiKeyWorkspaceNotFoundError,
  isApiKeyWorkspaceNotFoundError,
} from "#/lib/api-key-errors";
import { isRetiredChatPlatformKeyName } from "#/lib/chat-key.server";
import { readCurrentSession } from "#/lib/session.server";
import {
  evaluateWorkspaceCapability,
  parseWorkspaceDeveloperBillingRolesEnabled,
  type WorkspaceCapability,
} from "#/lib/workspace-capabilities";

type JsonPrimitive = boolean | number | string | null;
type JsonValue =
  | JsonPrimitive
  | Array<JsonValue>
  | { [key: string]: JsonValue };

function hashApiKey(key: string) {
  return createHash("sha256").update(key).digest("hex");
}

function createPlaintextApiKey() {
  return `sk-agw_${randomBytes(32).toString("base64url")}`;
}

export function isReservedInternalApiKeyName(name: string) {
  return name.startsWith("__");
}

async function requireUserId() {
  const session = await readCurrentSession();

  if (!session) {
    throw new Response("Unauthorized", { status: 401 });
  }

  return session.user.id;
}

export async function listApiKeysForCurrentUser() {
  const userId = await requireUserId();
  return listApiKeysForUser(userId);
}

export async function listApiKeyAuditEventsForCurrentUser() {
  const userId = await requireUserId();
  const page = await listApiKeyAuditEventsPageForUser(userId);
  return page.data;
}

export type ApiKeyWorkspaceScope = string | null;

function workspaceScopeCondition(scope: ApiKeyWorkspaceScope | undefined) {
  return scope === undefined
    ? undefined
    : scope === null
      ? isNull(apiKey.workspaceId)
      : eq(apiKey.workspaceId, scope);
}

export async function listApiKeysForUser(
  userId: string,
  workspaceScope?: ApiKeyWorkspaceScope,
) {
  const rows = await db
    .select({
      id: apiKey.id,
      openRouterId: apiKey.openRouterId,
      keyHash: apiKey.keyHash,
      name: apiKey.name,
      keyPrefix: apiKey.keyPrefix,
      keyLast4: apiKey.keyLast4,
      allowedModels: apiKey.allowedModels,
      budgetResetInterval: apiKey.budgetResetInterval,
      canManageKeys: sql<boolean>`${apiKey.canManageKeys} OR ${apiKey.isProvisioningKey}`,
      isProvisioningKey: apiKey.isProvisioningKey,
      creatorUserId: apiKey.creatorUserId,
      includeByokUsageInLimits: apiKey.includeByokUsageInLimits,
      monthlyBudgetMicroUsd: apiKey.monthlyBudgetMicroUsd,
      requestsPerMinute: apiKey.requestsPerMinute,
      tokensPerMinute: apiKey.tokensPerMinute,
      workspaceId: apiKey.workspaceId,
      createdAt: apiKey.createdAt,
      disabledAt: apiKey.disabledAt,
      expiresAt: apiKey.expiresAt,
      lastUsedAt: apiKey.lastUsedAt,
    })
    .from(apiKey)
    .where(
      and(
        eq(apiKey.userId, userId),
        isNull(apiKey.revokedAt),
        workspaceScopeCondition(workspaceScope),
      ),
    )
    .orderBy(desc(apiKey.createdAt));

  const accessibleRows = await filterRowsByApiKeyReadAccess(userId, rows);
  const visibleRows = accessibleRows.filter(
    (row) => !isReservedInternalApiKeyName(row.name),
  );
  const { getApiKeySpendLimit } = await import("#/lib/usage.server");
  const spendLimits = await Promise.all(
    visibleRows.map((row) =>
      getApiKeySpendLimit(
        row.id,
        row.monthlyBudgetMicroUsd,
        row.budgetResetInterval,
        row.includeByokUsageInLimits,
      ),
    ),
  );

  return visibleRows.map((row, index) =>
    formatApiKeyControlRow(row, spendLimits[index]),
  );
}

export async function getApiKeyForUser(
  userId: string,
  id: string,
  workspaceScope?: ApiKeyWorkspaceScope,
) {
  const [row] = await db
    .select({
      id: apiKey.id,
      openRouterId: apiKey.openRouterId,
      keyHash: apiKey.keyHash,
      name: apiKey.name,
      keyPrefix: apiKey.keyPrefix,
      keyLast4: apiKey.keyLast4,
      allowedModels: apiKey.allowedModels,
      budgetResetInterval: apiKey.budgetResetInterval,
      canManageKeys: sql<boolean>`${apiKey.canManageKeys} OR ${apiKey.isProvisioningKey}`,
      isProvisioningKey: apiKey.isProvisioningKey,
      creatorUserId: apiKey.creatorUserId,
      includeByokUsageInLimits: apiKey.includeByokUsageInLimits,
      monthlyBudgetMicroUsd: apiKey.monthlyBudgetMicroUsd,
      requestsPerMinute: apiKey.requestsPerMinute,
      tokensPerMinute: apiKey.tokensPerMinute,
      workspaceId: apiKey.workspaceId,
      createdAt: apiKey.createdAt,
      disabledAt: apiKey.disabledAt,
      expiresAt: apiKey.expiresAt,
      lastUsedAt: apiKey.lastUsedAt,
    })
    .from(apiKey)
    .where(
      and(
        eq(apiKey.userId, userId),
        or(eq(apiKey.id, id), eq(apiKey.keyHash, id)),
        isNull(apiKey.revokedAt),
        workspaceScopeCondition(workspaceScope),
      ),
    )
    .limit(1);

  if (!row) {
    return null;
  }

  if (!(await hasApiKeyReadAccess(userId, row))) {
    return null;
  }

  const { getApiKeySpendLimit } = await import("#/lib/usage.server");
  const spendLimit = await getApiKeySpendLimit(
    row.id,
    row.monthlyBudgetMicroUsd,
    row.budgetResetInterval,
    row.includeByokUsageInLimits,
  );
  return formatApiKeyControlRow(row, spendLimit);
}

export async function resolveApiKeyIdForUser(
  userId: string,
  idOrHash: string,
  workspaceScope?: ApiKeyWorkspaceScope,
) {
  const [row] = await db
    .select({ id: apiKey.id, workspaceId: apiKey.workspaceId })
    .from(apiKey)
    .where(
      and(
        eq(apiKey.userId, userId),
        or(eq(apiKey.id, idOrHash), eq(apiKey.keyHash, idOrHash)),
        isNull(apiKey.revokedAt),
        workspaceScopeCondition(workspaceScope),
      ),
    )
    .limit(1);

  return row && (await hasWorkspaceAccess(userId, row.workspaceId))
    ? row.id
    : null;
}

export async function resolveApiKeyIdByHashForUser(
  userId: string,
  hash: string,
  workspaceScope?: ApiKeyWorkspaceScope,
) {
  const [row] = await db
    .select({
      canManageKeys: sql<boolean>`${apiKey.canManageKeys} OR ${apiKey.isProvisioningKey}`,
      isProvisioningKey: apiKey.isProvisioningKey,
      creatorUserId: apiKey.creatorUserId,
      id: apiKey.id,
      workspaceId: apiKey.workspaceId,
    })
    .from(apiKey)
    .where(
      and(
        eq(apiKey.userId, userId),
        eq(apiKey.keyHash, hash),
        isNull(apiKey.revokedAt),
        workspaceScopeCondition(workspaceScope),
      ),
    )
    .limit(1);

  return row && (await hasApiKeyReadAccess(userId, row))
    ? row.id
    : null;
}

async function hasWorkspaceAccess(userId: string, workspaceId: string | null) {
  if (!workspaceId) return true;
  const { resolveWorkspaceRoleForUser } =
    await import("#/lib/workspaces.server");
  return Boolean(await resolveWorkspaceRoleForUser(userId, workspaceId));
}

type ApiKeyReadAccessRow = {
  canManageKeys: boolean;
  creatorUserId: string | null;
  workspaceId: string | null;
};

function canRoleReadApiKeyMetadata(
  userId: string,
  row: ApiKeyReadAccessRow,
  role: unknown,
) {
  const isOwnOrdinaryKey =
    !row.canManageKeys &&
    // Legacy user-owned rows predate explicit creator attribution. The query
    // remains scoped to apiKey.userId, so a null creator stays in that user's
    // own-key bucket rather than becoming shared workspace metadata.
    (row.creatorUserId === null || row.creatorUserId === userId);
  const capability: WorkspaceCapability = isOwnOrdinaryKey
    ? "own_key_manage"
    : "shared_key_metadata_read";

  return (
    evaluateWorkspaceCapability(role, capability, {
      developerBillingRolesEnabled: parseWorkspaceDeveloperBillingRolesEnabled(
        process.env.WORKSPACE_DEVELOPER_BILLING_ROLES_ENABLED,
      ),
    }).decision === "allow"
  );
}

async function hasApiKeyReadAccess(userId: string, row: ApiKeyReadAccessRow) {
  if (!row.workspaceId) return true;
  const { resolveWorkspaceCapabilityRoleForUser } =
    await import("#/lib/workspaces.server");
  const access = await resolveWorkspaceCapabilityRoleForUser(
    userId,
    row.workspaceId,
  );
  return access ? canRoleReadApiKeyMetadata(userId, row, access.role) : false;
}

async function filterRowsByApiKeyReadAccess<Row extends ApiKeyReadAccessRow>(
  userId: string,
  rows: Array<Row>,
): Promise<Array<Row>> {
  const roleByWorkspace = new Map<string, Promise<unknown | null>>();
  const { resolveWorkspaceCapabilityRoleForUser } =
    await import("#/lib/workspaces.server");
  const decisions = await Promise.all(
    rows.map(async (row) => {
      if (!row.workspaceId) return { allowed: true, row };
      let role = roleByWorkspace.get(row.workspaceId);
      if (!role) {
        role = resolveWorkspaceCapabilityRoleForUser(
          userId,
          row.workspaceId,
        ).then((access) => access?.role ?? null);
        roleByWorkspace.set(row.workspaceId, role);
      }
      return {
        allowed: canRoleReadApiKeyMetadata(userId, row, await role),
        row,
      };
    }),
  );

  return decisions
    .filter((decision) => decision.allowed)
    .map((decision) => decision.row);
}

export async function resolveApiKeyIdByHashForCurrentUser(
  hash: string,
  workspaceScope: ApiKeyWorkspaceScope,
) {
  const userId = await requireUserId();
  return resolveApiKeyIdByHashForUser(userId, hash, workspaceScope);
}

export async function listApiKeyAuditEventsForUser(userId: string) {
  const page = await listApiKeyAuditEventsPageForUser(userId);
  return page.data;
}

export async function listApiKeyAuditEventsPageForUser(
  userId: string,
  input: {
    action?: string | null;
    limit?: number;
    offset?: number;
    targetApiKeyId?: string | null;
  } = {},
  workspaceScope?: ApiKeyWorkspaceScope,
) {
  const limit = clampInteger(input.limit ?? 50, 1, 100);
  const offset = Math.max(0, input.offset ?? 0);
  const keyClassificationRows = await db
    .select({
      canManageKeys: sql<boolean>`${apiKey.canManageKeys} OR ${apiKey.isProvisioningKey}`,
      isProvisioningKey: apiKey.isProvisioningKey,
      creatorUserId: apiKey.creatorUserId,
      id: apiKey.id,
      name: apiKey.name,
      workspaceId: apiKey.workspaceId,
    })
    .from(apiKey)
    .where(
      and(eq(apiKey.userId, userId), workspaceScopeCondition(workspaceScope)),
    );
  const visibleKeys = (
    await filterRowsByApiKeyReadAccess(userId, keyClassificationRows)
  ).filter((key) => !isReservedInternalApiKeyName(key.name));
  const visibleApiKeyIds = new Set(visibleKeys.map((key) => key.id));

  if (visibleApiKeyIds.size === 0) {
    return { data: [], has_more: false, limit, offset, total: 0 };
  }

  const conditions = [
    eq(apiKeyAuditEvent.userId, userId),
    inArray(apiKeyAuditEvent.targetApiKeyId, [...visibleApiKeyIds]),
  ];

  if (input.action) {
    conditions.push(eq(apiKeyAuditEvent.action, input.action));
  }

  if (input.targetApiKeyId) {
    conditions.push(eq(apiKeyAuditEvent.targetApiKeyId, input.targetApiKeyId));
  }

  const where = and(...conditions);
  const [total] = await db
    .select({ value: count() })
    .from(apiKeyAuditEvent)
    .where(where);
  const rows = await db
    .select({
      action: apiKeyAuditEvent.action,
      actorApiKeyId: apiKeyAuditEvent.actorApiKeyId,
      createdAt: apiKeyAuditEvent.createdAt,
      id: apiKeyAuditEvent.id,
      metadata: apiKeyAuditEvent.metadata,
      targetApiKeyId: apiKeyAuditEvent.targetApiKeyId,
    })
    .from(apiKeyAuditEvent)
    .where(where)
    .orderBy(desc(apiKeyAuditEvent.createdAt))
    .limit(limit)
    .offset(offset);

  const totalCount = total?.value ?? 0;

  return {
    data: rows.map((row) => ({
      ...row,
      actorApiKeyId:
        row.actorApiKeyId && visibleApiKeyIds.has(row.actorApiKeyId)
          ? row.actorApiKeyId
          : null,
      createdAt: row.createdAt.toISOString(),
      metadata: parseAuditMetadata(row.metadata),
    })),
    has_more: offset + rows.length < totalCount,
    limit,
    offset,
    total: totalCount,
  };
}

export async function logApiKeyAuditEvent(input: {
  action: string;
  actorApiKeyId?: string | null;
  metadata?: Record<string, unknown>;
  targetApiKeyId?: string | null;
  userId: string;
}) {
  const id = randomUUID();

  await db.insert(apiKeyAuditEvent).values({
    id,
    action: input.action,
    actorApiKeyId: input.actorApiKeyId,
    metadata: input.metadata ? JSON.stringify(input.metadata) : null,
    targetApiKeyId: input.targetApiKeyId,
    userId: input.userId,
  });

  return { id };
}

export async function logApiKeyAuditEventForCurrentUser(input: {
  action: string;
  metadata?: Record<string, unknown>;
  targetApiKeyId?: string | null;
}) {
  const userId = await requireUserId();
  return logApiKeyAuditEvent({ ...input, actorApiKeyId: null, userId });
}

export async function createApiKeyForCurrentUser(
  input: {
    allowedModels?: unknown;
    canManageKeys?: unknown;
    expiresAt?: unknown;
    includeByokUsageInLimits?: unknown;
    monthlyBudgetUsd?: unknown;
    name?: string;
    budgetResetInterval?: unknown;
    requestsPerMinute?: unknown;
    tokensPerMinute?: unknown;
    workspaceId?: unknown;
  } = {},
) {
  const userId = await requireUserId();
  return createApiKeyForUser(userId, input, { actorApiKeyId: null });
}

export async function createApiKeyAuthCodeForCurrentUser(
  input: {
    allowedModels?: unknown;
    budgetResetInterval?: unknown;
    callback_url?: unknown;
    code_challenge?: unknown;
    code_challenge_method?: unknown;
    expires_at?: unknown;
    includeByokUsageInLimits?: unknown;
    key_label?: unknown;
    limit?: unknown;
    monthlyBudgetUsd?: unknown;
    name?: unknown;
    requestsPerMinute?: unknown;
    tokensPerMinute?: unknown;
    usage_limit_type?: unknown;
    workspace_id?: unknown;
  } = {},
) {
  const userId = await requireUserId();
  const expiresAt =
    readOptionalFutureDate(input.expires_at) ??
    new Date(Date.now() + 10 * 60_000);
  const allowedModels =
    typeof input.allowedModels === "string"
      ? normalizeAllowedModels(input.allowedModels)
      : null;
  const monthlyBudgetMicroUsd = readNullableUsdMicroAmount(
    input.monthlyBudgetUsd ?? input.limit,
    10_000,
  );
  const requestsPerMinute = readNullablePositiveInt(
    input.requestsPerMinute,
    1_000,
  );
  const tokensPerMinute = readNullablePositiveInt(
    input.tokensPerMinute,
    10_000_000,
  );
  const budgetResetInterval = normalizeBudgetResetInterval(
    input.budgetResetInterval ?? input.usage_limit_type,
  );
  const callbackUrl = readOptionalAuthCodeCallbackUrl(input.callback_url);
  const codeChallenge = readOptionalNonEmptyString(input.code_challenge, 256);
  const codeChallengeMethod = readPkceChallengeMethod(
    input.code_challenge_method,
    codeChallenge !== null,
  );
  const requestedWorkspaceId = readOptionalNonEmptyString(
    input.workspace_id,
    120,
  );
  if (
    input.workspace_id !== undefined &&
    input.workspace_id !== null &&
    (requestedWorkspaceId === null ||
      (typeof input.workspace_id === "string" &&
        input.workspace_id.trim().length > 120))
  ) {
    throw new ApiKeyWorkspaceNotFoundError();
  }
  const workspaceAccess = requestedWorkspaceId
    ? await resolveWorkspaceAccessForApiKey(userId, requestedWorkspaceId)
    : null;

  if (workspaceAccess) {
    const roleOptions = {
      developerBillingRolesEnabled: parseWorkspaceDeveloperBillingRolesEnabled(
        process.env.WORKSPACE_DEVELOPER_BILLING_ROLES_ENABLED,
      ),
    };
    const canReadWorkspace = evaluateWorkspaceCapability(
      workspaceAccess.role,
      "workspace_read",
      roleOptions,
    );
    const canManageOwnKeys = evaluateWorkspaceCapability(
      workspaceAccess.role,
      "own_key_manage",
      roleOptions,
    );

    if (
      canReadWorkspace.decision !== "allow" ||
      canManageOwnKeys.decision !== "allow"
    ) {
      throw new ApiKeyWorkspaceNotFoundError();
    }
  }

  const workspaceId = workspaceAccess?.workspaceId ?? null;

  let created: { code: string; createdAt: Date; expiresAt: Date };

  const insertAuthCode = async (executor: Pick<typeof db, "insert">) => {
    const [row] = await executor
      .insert(apiKeyAuthCode)
      .values({
        id: randomUUID(),
        code: `agw_code_${randomBytes(32).toString("base64url")}`,
        callbackUrl,
        codeChallenge,
        codeChallengeMethod,
        userId,
        name: readAuthCodeKeyName(input.name ?? input.key_label),
        allowedModels,
        budgetResetInterval,
        includeByokUsageInLimits: input.includeByokUsageInLimits !== false,
        monthlyBudgetMicroUsd,
        requestsPerMinute,
        tokensPerMinute,
        workspaceId,
        expiresAt,
      })
      .returning({
        code: apiKeyAuthCode.code,
        createdAt: apiKeyAuthCode.createdAt,
        expiresAt: apiKeyAuthCode.expiresAt,
      });
    return row;
  };

  try {
    created = workspaceId
      ? await db.transaction(async (tx) => {
          const role = await assertWorkspaceMutationAccess(
            tx,
            userId,
            workspaceId,
          );
          const capability = evaluateWorkspaceCapability(
            role,
            "own_key_manage",
            {
              developerBillingRolesEnabled:
                parseWorkspaceDeveloperBillingRolesEnabled(
                  process.env.WORKSPACE_DEVELOPER_BILLING_ROLES_ENABLED,
                ),
            },
          );
          if (capability.decision !== "allow") {
            throw new ApiKeyWorkspaceNotFoundError();
          }
          return insertAuthCode(tx);
        })
      : await insertAuthCode(db);
  } catch (error) {
    if (isApiKeyWorkspaceNotFoundError(error)) throw error;
    console.warn(
      "[api-keys] auth code store unavailable.",
      safeDatabaseError(error),
    );
    return { error: "auth_code_store_unavailable" as const };
  }

  return {
    code: created.code,
    createdAt: created.createdAt.toISOString(),
    expiresAt: created.expiresAt.toISOString(),
  };
}

export async function exchangeApiKeyAuthCode(input: {
  code?: unknown;
  code_challenge_method?: unknown;
  code_verifier?: unknown;
}) {
  if (typeof input.code !== "string" || !input.code.trim()) {
    return { error: "missing_code" as const };
  }
  const code = input.code.trim();

  try {
    return await db.transaction(async (tx) => {
      let authCode:
        | {
            id: string;
            allowedModels: string | null;
            budgetResetInterval: string | null;
            codeChallenge: string | null;
            codeChallengeMethod: string | null;
            expiresAt: Date;
            includeByokUsageInLimits: boolean;
            monthlyBudgetMicroUsd: number | null;
            name: string;
            requestsPerMinute: number | null;
            tokensPerMinute: number | null;
            usedAt: Date | null;
            userId: string;
            workspaceId: string | null;
          }
        | undefined;

      try {
        [authCode] = await tx
          .select({
            id: apiKeyAuthCode.id,
            allowedModels: apiKeyAuthCode.allowedModels,
            budgetResetInterval: apiKeyAuthCode.budgetResetInterval,
            codeChallenge: apiKeyAuthCode.codeChallenge,
            codeChallengeMethod: apiKeyAuthCode.codeChallengeMethod,
            expiresAt: apiKeyAuthCode.expiresAt,
            includeByokUsageInLimits: apiKeyAuthCode.includeByokUsageInLimits,
            monthlyBudgetMicroUsd: apiKeyAuthCode.monthlyBudgetMicroUsd,
            name: apiKeyAuthCode.name,
            requestsPerMinute: apiKeyAuthCode.requestsPerMinute,
            tokensPerMinute: apiKeyAuthCode.tokensPerMinute,
            usedAt: apiKeyAuthCode.usedAt,
            userId: apiKeyAuthCode.userId,
            workspaceId: apiKeyAuthCode.workspaceId,
          })
          .from(apiKeyAuthCode)
          .where(eq(apiKeyAuthCode.code, code))
          .for("update")
          .limit(1);
      } catch (error) {
        throw new ApiKeyAuthCodeStoreReadError(error);
      }

      if (
        !authCode ||
        authCode.usedAt ||
        authCode.expiresAt.getTime() <= Date.now()
      ) {
        throw new ApiKeyAuthCodeExchangeError("invalid_or_expired_code");
      }

      if (!isValidPkceVerifier(authCode, input)) {
        throw new ApiKeyAuthCodeExchangeError("invalid_code_verifier");
      }

      const creationPlan = prepareApiKeyCreationPlan(authCode.userId, {
        allowedModels: authCode.allowedModels ?? undefined,
        budgetResetInterval: authCode.budgetResetInterval ?? undefined,
        canManageKeys: false,
        includeByokUsageInLimits: authCode.includeByokUsageInLimits,
        monthlyBudgetUsd:
          authCode.monthlyBudgetMicroUsd === null
            ? null
            : authCode.monthlyBudgetMicroUsd / 1_000_000,
        name: authCode.name,
        requestsPerMinute: authCode.requestsPerMinute,
        tokensPerMinute: authCode.tokensPerMinute,
        workspaceId: authCode.workspaceId ?? undefined,
      });
      const created = await createApiKeyWithExecutor(
        tx,
        authCode.userId,
        creationPlan,
        authCode.workspaceId,
      );
      const consumedAt = new Date();
      const [consumed] = await tx
        .update(apiKeyAuthCode)
        .set({ usedAt: consumedAt })
        .where(
          and(
            eq(apiKeyAuthCode.id, authCode.id),
            isNull(apiKeyAuthCode.usedAt),
          ),
        )
        .returning({ id: apiKeyAuthCode.id });

      if (!consumed) {
        throw new ApiKeyAuthCodeExchangeError("invalid_or_expired_code");
      }

      await tx.insert(apiKeyAuditEvent).values({
        id: randomUUID(),
        action: "auth_code_exchange",
        actorApiKeyId: null,
        metadata: JSON.stringify({
          codeId: authCode.id,
          includeByokUsageInLimits: created.includeByokUsageInLimits,
          monthlyBudgetMicroUsd: created.monthlyBudgetMicroUsd,
          requestsPerMinute: created.requestsPerMinute,
          tokensPerMinute: created.tokensPerMinute,
          workspaceId: created.workspaceId,
        }),
        targetApiKeyId: created.id,
        userId: authCode.userId,
      });

      return {
        ...created,
        userId: authCode.userId,
      };
    });
  } catch (error) {
    if (error instanceof ApiKeyAuthCodeExchangeError) {
      return { error: error.code };
    }

    if (
      isApiKeyWorkspaceNotFoundError(error) ||
      isWorkspaceApiKeyForeignKeyViolation(error)
    ) {
      return { error: "workspace_not_found" as const };
    }

    if (!(error instanceof ApiKeyAuthCodeStoreReadError)) {
      throw error;
    }

    console.warn(
      "[api-keys] auth code store unavailable.",
      safeDatabaseError(error.cause),
    );
    return { error: "auth_code_store_unavailable" as const };
  }
}

class ApiKeyAuthCodeExchangeError extends Error {
  constructor(
    readonly code: "invalid_code_verifier" | "invalid_or_expired_code",
  ) {
    super(code);
  }
}

class ApiKeyAuthCodeStoreReadError extends Error {
  constructor(readonly cause: unknown) {
    super("auth_code_store_unavailable");
  }
}

type CreateApiKeyInput = {
  allowedModels?: unknown;
  canManageKeys?: unknown;
  isProvisioningKey?: unknown;
  creatorUserId?: unknown;
  expiresAt?: unknown;
  includeByokUsageInLimits?: unknown;
  monthlyBudgetUsd?: unknown;
  name?: string;
  budgetResetInterval?: unknown;
  requestsPerMinute?: unknown;
  tokensPerMinute?: unknown;
  workspaceId?: unknown;
};

export type ApiKeyCreationExecutor = Pick<typeof db, "insert" | "select">;

export type ApiKeyCreationAudit = {
  actorApiKeyId: string | null;
};

type ApiKeyCreationPlan = {
  allowedModels: string | null;
  budgetResetInterval: string | null;
  canManageKeys: boolean;
  isProvisioningKey: boolean;
  creatorUserId: string | null;
  expiresAt: Date | null;
  hasCreatorInput: boolean;
  includeByokUsageInLimits: boolean;
  monthlyBudgetMicroUsd: number | null;
  name: string;
  requestedWorkspaceId: string | null;
  requestsPerMinute: number | null;
  requiresSharedKeyManage: boolean;
  tokensPerMinute: number | null;
};

export async function createApiKeyForUser(
  userId: string,
  input: CreateApiKeyInput = {},
  audit?: ApiKeyCreationAudit,
) {
  const plan = prepareApiKeyCreationPlan(userId, input);
  const workspaceAccess = plan.requestedWorkspaceId
    ? await resolveWorkspaceAccessForApiKey(userId, plan.requestedWorkspaceId)
    : null;
  if (plan.hasCreatorInput && plan.creatorUserId && !workspaceAccess) {
    throw new ApiKeyCreatorAttributionError(
      "creator_user_id requires an organization-owned workspace key.",
    );
  }

  if (workspaceAccess) {
    assertWorkspaceKeyCreationCapability(
      workspaceAccess.role,
      "own_key_manage",
    );

    if (plan.requiresSharedKeyManage) {
      assertWorkspaceKeyCreationCapability(
        workspaceAccess.role,
        "shared_key_manage",
      );
    }
  }

  let creation;

  try {
    creation =
      workspaceAccess || audit
        ? await db.transaction((tx) =>
            createApiKeyWithOptionalAudit(
              tx,
              userId,
              plan,
              workspaceAccess?.workspaceId ?? null,
              audit,
            ),
          )
        : await createApiKeyWithExecutor(db, userId, plan, null);
  } catch (error) {
    if (isWorkspaceApiKeyForeignKeyViolation(error)) {
      throw new ApiKeyWorkspaceNotFoundError(error);
    }

    throw error;
  }

  return creation;
}

/**
 * Creates a key entirely through a transaction or database executor owned by
 * the caller. This is the transaction-aware counterpart to
 * createApiKeyForUser: it performs workspace resolution, locked capability
 * and creator checks, key insertion, and the optional create audit without
 * opening another transaction.
 */
export async function createApiKeyForUserWithExecutor(
  executor: ApiKeyCreationExecutor,
  userId: string,
  input: CreateApiKeyInput = {},
  audit?: ApiKeyCreationAudit,
) {
  const plan = prepareApiKeyCreationPlan(userId, input);
  const workspaceId = plan.requestedWorkspaceId
    ? await resolveWorkspaceIdForApiKeyCreationWithExecutor(
        executor,
        userId,
        plan.requestedWorkspaceId,
      )
    : null;

  if (workspaceId === null && plan.hasCreatorInput && plan.creatorUserId) {
    throw new ApiKeyCreatorAttributionError(
      "creator_user_id requires an organization-owned workspace key.",
    );
  }

  try {
    return await createApiKeyWithOptionalAudit(
      executor,
      userId,
      plan,
      workspaceId,
      audit,
    );
  } catch (error) {
    if (isWorkspaceApiKeyForeignKeyViolation(error)) {
      throw new ApiKeyWorkspaceNotFoundError(error);
    }

    throw error;
  }
}

async function resolveWorkspaceIdForApiKeyCreationWithExecutor(
  executor: ApiKeyCreationExecutor,
  userId: string,
  idOrSlug: string,
) {
  const candidates = await executor
    .select({ id: workspace.id, userId: workspace.userId })
    .from(workspace)
    .where(or(eq(workspace.id, idOrSlug), eq(workspace.slug, idOrSlug)))
    .limit(2);
  const owned = candidates.find((candidate) => candidate.userId === userId);

  if (owned) return owned.id;
  if (candidates.length === 0) throw new ApiKeyWorkspaceNotFoundError();

  const memberships = await executor
    .select({ workspaceId: workspaceMember.workspaceId })
    .from(workspaceMember)
    .where(
      and(
        eq(workspaceMember.userId, userId),
        inArray(
          workspaceMember.workspaceId,
          candidates.map((candidate) => candidate.id),
        ),
      ),
    )
    .limit(2);

  if (memberships.length !== 1) throw new ApiKeyWorkspaceNotFoundError();
  return memberships[0].workspaceId;
}

async function createApiKeyWithOptionalAudit(
  executor: ApiKeyCreationExecutor,
  userId: string,
  plan: ApiKeyCreationPlan,
  workspaceId: string | null,
  audit?: ApiKeyCreationAudit,
) {
  const created = await createApiKeyWithExecutor(
    executor,
    userId,
    plan,
    workspaceId,
  );

  if (audit) {
    await executor.insert(apiKeyAuditEvent).values({
      id: randomUUID(),
      action: "create",
      actorApiKeyId: audit.actorApiKeyId,
      metadata: JSON.stringify({
        allowedModels: created.allowedModels,
        budgetResetInterval: created.budgetResetInterval,
        canManageKeys: created.canManageKeys,
        creatorUserId: created.creatorUserId,
        expiresAt: created.expiresAt,
        includeByokUsageInLimits: created.includeByokUsageInLimits,
        monthlyBudgetMicroUsd: created.monthlyBudgetMicroUsd,
        name: created.name,
        requestsPerMinute: created.requestsPerMinute,
        tokensPerMinute: created.tokensPerMinute,
        workspaceId: created.workspaceId,
      }),
      targetApiKeyId: created.id,
      userId,
    });
  }

  return created;
}

function prepareApiKeyCreationPlan(
  userId: string,
  input: CreateApiKeyInput,
): ApiKeyCreationPlan {
  const requestedWorkspaceId = readOptionalNonEmptyString(
    input.workspaceId,
    120,
  );

  if (
    input.workspaceId !== undefined &&
    input.workspaceId !== null &&
    (requestedWorkspaceId === null ||
      (typeof input.workspaceId === "string" &&
        input.workspaceId.trim().length > 120))
  ) {
    throw new ApiKeyWorkspaceNotFoundError();
  }

  const hasCreatorInput = input.creatorUserId !== undefined;
  const creatorUserId = hasCreatorInput
    ? readOptionalNonEmptyString(input.creatorUserId, 120)
    : userId;
  // Provisioning keys require the same shared-key authority and must never be
  // classified as ordinary inference keys, including legacy provisioning rows.
  const isProvisioningKey = input.isProvisioningKey === true;
  const canManageKeys = input.canManageKeys === true || isProvisioningKey;

  return {
    allowedModels:
      typeof input.allowedModels === "string"
        ? normalizeAllowedModels(input.allowedModels)
        : null,
    budgetResetInterval: normalizeBudgetResetInterval(
      input.budgetResetInterval,
    ),
    canManageKeys,
    isProvisioningKey,
    creatorUserId,
    expiresAt: readNullableFutureDate(input.expiresAt),
    hasCreatorInput,
    includeByokUsageInLimits: input.includeByokUsageInLimits !== false,
    monthlyBudgetMicroUsd: readNullableUsdMicroAmount(
      input.monthlyBudgetUsd,
      10_000,
    ),
    name: input.name ?? "Default key",
    requestedWorkspaceId,
    requestsPerMinute: readNullablePositiveInt(input.requestsPerMinute, 1_000),
    requiresSharedKeyManage:
      canManageKeys || (creatorUserId !== null && creatorUserId !== userId),
    tokensPerMinute: readNullablePositiveInt(input.tokensPerMinute, 10_000_000),
  };
}

async function createApiKeyWithExecutor(
  executor: ApiKeyCreationExecutor,
  userId: string,
  plan: ApiKeyCreationPlan,
  workspaceId: string | null,
) {
  if (workspaceId !== null) {
    const [lockedWorkspace] = await executor
      .select({ id: workspace.id, userId: workspace.userId })
      .from(workspace)
      .where(eq(workspace.id, workspaceId))
      .for("key share")
      .limit(1);

    if (!lockedWorkspace) {
      throw new ApiKeyWorkspaceNotFoundError();
    }

    const [membership] =
      lockedWorkspace.userId === userId
        ? [{ role: "owner" }]
        : await executor
            .select({
              id: workspaceMember.id,
              role: workspaceMember.role,
            })
            .from(workspaceMember)
            .where(
              and(
                eq(workspaceMember.workspaceId, workspaceId),
                eq(workspaceMember.userId, userId),
              ),
            )
            .for("update")
            .limit(1);

    if (!membership) {
      throw new ApiKeyWorkspaceNotFoundError();
    }

    assertWorkspaceKeyCreationCapability(membership.role, "own_key_manage");

    if (plan.requiresSharedKeyManage) {
      assertWorkspaceKeyCreationCapability(
        membership.role,
        "shared_key_manage",
      );
    }

    if (plan.creatorUserId && plan.creatorUserId !== lockedWorkspace.userId) {
      const [creatorMembership] = await executor
        .select({
          id: workspaceMember.id,
          role: workspaceMember.role,
        })
        .from(workspaceMember)
        .where(
          and(
            eq(workspaceMember.workspaceId, workspaceId),
            eq(workspaceMember.userId, plan.creatorUserId),
          ),
        )
        .for("key share")
        .limit(1);

      if (!creatorMembership) {
        throw new ApiKeyCreatorAttributionError(
          "creator_user_id must identify a member of the selected workspace.",
        );
      }

      if (plan.canManageKeys && creatorMembership.role !== "admin") {
        throw new ApiKeyCreatorAttributionError(
          "creator_user_id must identify a workspace admin for management keys.",
          403,
        );
      }
    }
  }

  // Key material is generated only after all transaction-local authorization
  // checks. The caller owns the transaction, so exchange can atomically insert
  // the key, consume its auth code, and append the audit event without nesting.
  const generatedKey = createPlaintextApiKey();
  const [row] = await executor
    .insert(apiKey)
    .values({
      id: randomUUID(),
      name: plan.name,
      keyHash: hashApiKey(generatedKey),
      keyPrefix: generatedKey.slice(0, 12),
      keyLast4: generatedKey.slice(-4),
      allowedModels: plan.allowedModels,
      budgetResetInterval: plan.budgetResetInterval,
      canManageKeys: plan.canManageKeys,
      isProvisioningKey: plan.isProvisioningKey,
      creatorUserId: plan.creatorUserId,
      includeByokUsageInLimits: plan.includeByokUsageInLimits,
      monthlyBudgetMicroUsd: plan.monthlyBudgetMicroUsd,
      requestsPerMinute: plan.requestsPerMinute,
      tokensPerMinute: plan.tokensPerMinute,
      userId,
      workspaceId,
      createdAt: new Date(),
      expiresAt: plan.expiresAt,
    })
    .returning({
      id: apiKey.id,
      openRouterId: apiKey.openRouterId,
      keyHash: apiKey.keyHash,
      name: apiKey.name,
      keyPrefix: apiKey.keyPrefix,
      keyLast4: apiKey.keyLast4,
      allowedModels: apiKey.allowedModels,
      budgetResetInterval: apiKey.budgetResetInterval,
      canManageKeys: sql<boolean>`${apiKey.canManageKeys} OR ${apiKey.isProvisioningKey}`,
      isProvisioningKey: apiKey.isProvisioningKey,
      creatorUserId: apiKey.creatorUserId,
      includeByokUsageInLimits: apiKey.includeByokUsageInLimits,
      disabledAt: apiKey.disabledAt,
      expiresAt: apiKey.expiresAt,
      monthlyBudgetMicroUsd: apiKey.monthlyBudgetMicroUsd,
      requestsPerMinute: apiKey.requestsPerMinute,
      tokensPerMinute: apiKey.tokensPerMinute,
      workspaceId: apiKey.workspaceId,
      createdAt: apiKey.createdAt,
    });

  if (!row) {
    throw new Response("Unable to create API key", { status: 500 });
  }

  return {
    ...formatApiKeyControlRow({
      ...row,
      lastUsedAt: null,
    }),
    plaintextKey: generatedKey,
  };
}

function assertWorkspaceKeyCreationCapability(
  role: unknown,
  capability: WorkspaceCapability,
) {
  const evaluation = evaluateWorkspaceCapability(role, capability, {
    developerBillingRolesEnabled: parseWorkspaceDeveloperBillingRolesEnabled(
      process.env.WORKSPACE_DEVELOPER_BILLING_ROLES_ENABLED,
    ),
  });

  if (evaluation.decision === "allow") return;

  if (capability === "shared_key_manage") {
    throw new Response(
      "Workspace members cannot create shared or management keys.",
      { status: 403 },
    );
  }

  throw new Response("Workspace members cannot create API keys.", {
    status: 403,
  });
}

function isWorkspaceApiKeyForeignKeyViolation(error: unknown) {
  let current = error;

  for (let depth = 0; depth < 4; depth += 1) {
    if (!current || typeof current !== "object") {
      return false;
    }

    if (
      "code" in current &&
      current.code === "23503" &&
      "constraint" in current &&
      current.constraint === "api_key_workspace_id_workspace_id_fk"
    ) {
      return true;
    }

    current = "cause" in current ? current.cause : undefined;
  }

  return false;
}

async function resolveWorkspaceAccessForApiKey(
  userId: string,
  idOrSlug: string,
) {
  const { resolveWorkspaceCapabilityRoleForUser } =
    await import("#/lib/workspaces.server");
  const access = await resolveWorkspaceCapabilityRoleForUser(userId, idOrSlug);

  if (!access) {
    throw new ApiKeyWorkspaceNotFoundError();
  }

  return access;
}

async function assertWorkspaceMutationAccess(
  executor: Pick<typeof db, "select">,
  userId: string,
  workspaceScope: ApiKeyWorkspaceScope,
) {
  if (workspaceScope === null) return "owner" as const;

  const [lockedWorkspace] = await executor
    .select({ id: workspace.id, userId: workspace.userId })
    .from(workspace)
    .where(eq(workspace.id, workspaceScope))
    .for("key share")
    .limit(1);

  if (!lockedWorkspace) throw new ApiKeyWorkspaceNotFoundError();
  if (lockedWorkspace.userId === userId) return "owner" as const;

  const [membership] = await executor
    .select({ role: workspaceMember.role })
    .from(workspaceMember)
    .where(
      and(
        eq(workspaceMember.workspaceId, workspaceScope),
        eq(workspaceMember.userId, userId),
      ),
    )
    .for("update")
    .limit(1);

  if (!membership) throw new ApiKeyWorkspaceNotFoundError();
  return membership.role;
}

export async function revokeApiKeyForCurrentUser(
  id: string,
  workspaceScope: ApiKeyWorkspaceScope,
) {
  const userId = await requireUserId();
  return revokeApiKeyForUser(userId, id, workspaceScope, {
    actorApiKeyId: null,
  });
}

export async function revokeApiKeyForUser(
  userId: string,
  id: string,
  workspaceScope: ApiKeyWorkspaceScope,
  audit?: { actorApiKeyId: string | null },
) {
  const revoked = await db.transaction(async (tx) => {
    if (workspaceScope !== null) {
      const role = await assertWorkspaceMutationAccess(
        tx,
        userId,
        workspaceScope,
      );
      const [lockedKey] = await tx
        .select({
          canManageKeys: sql<boolean>`${apiKey.canManageKeys} OR ${apiKey.isProvisioningKey}`,
      isProvisioningKey: apiKey.isProvisioningKey,
          creatorUserId: apiKey.creatorUserId,
          id: apiKey.id,
        })
        .from(apiKey)
        .where(
          and(
            eq(apiKey.id, id),
            eq(apiKey.userId, userId),
            isNull(apiKey.revokedAt),
            workspaceScopeCondition(workspaceScope),
          ),
        )
        .for("update")
        .limit(1);

      if (!lockedKey) {
        return undefined;
      }

      const isOwnOrdinaryKey =
        !lockedKey.canManageKeys &&
        (lockedKey.creatorUserId === null ||
          lockedKey.creatorUserId === userId);
      const capability: WorkspaceCapability = isOwnOrdinaryKey
        ? "own_key_manage"
        : "shared_key_manage";
      const evaluation = evaluateWorkspaceCapability(role, capability, {
        developerBillingRolesEnabled:
          parseWorkspaceDeveloperBillingRolesEnabled(
            process.env.WORKSPACE_DEVELOPER_BILLING_ROLES_ENABLED,
          ),
      });

      if (evaluation.decision !== "allow") {
        throw new ApiKeyWorkspaceNotFoundError();
      }
    }

    const [row] = await tx
      .update(apiKey)
      .set({ revokedAt: new Date() })
      .where(
        and(
          eq(apiKey.id, id),
          eq(apiKey.userId, userId),
          isNull(apiKey.revokedAt),
          workspaceScopeCondition(workspaceScope),
        ),
      )
      .returning({ id: apiKey.id });

    if (row && audit) {
      await tx.insert(apiKeyAuditEvent).values({
        id: randomUUID(),
        action: "revoke",
        actorApiKeyId: audit.actorApiKeyId,
        targetApiKeyId: row.id,
        userId,
      });
    }

    return row;
  });

  if (!revoked) {
    return { error: "API key not found." };
  }

  return { deleted: true as const };
}

export async function setApiKeyDisabledForCurrentUser(
  id: string,
  disabled: boolean,
  workspaceScope: ApiKeyWorkspaceScope,
) {
  const userId = await requireUserId();
  return setApiKeyDisabledForUser(userId, id, disabled, workspaceScope, {
    actorApiKeyId: null,
  });
}

// Targeted monthly-cap update. Unlike updateApiKeyControlsForUser (a full
// controls replace that would reset allowedModels / rate limit / flags), this
// touches ONLY monthlyBudgetMicroUsd so Dashboard/Workspaces can change the cap
// without clobbering the key's other controls. `monthlyBudgetUsd === null` (or
// empty) clears the cap.
export async function setApiKeyMonthlyCapForCurrentUser(
  id: string,
  monthlyBudgetUsd: string | null,
  workspaceScope: ApiKeyWorkspaceScope,
) {
  const userId = await requireUserId();
  return setApiKeyMonthlyCapForUser(
    userId,
    id,
    monthlyBudgetUsd,
    workspaceScope,
    { actorApiKeyId: null },
  );
}

export async function setApiKeyMonthlyCapForUser(
  userId: string,
  id: string,
  monthlyBudgetUsd: string | null,
  workspaceScope: ApiKeyWorkspaceScope,
  audit?: { actorApiKeyId: string | null },
) {
  const monthlyBudgetMicroUsd = readNullableUsdMicroAmount(
    monthlyBudgetUsd,
    10_000,
  );
  const updated = await db.transaction(async (tx) => {
    if (workspaceScope !== null) {
      const role = await assertWorkspaceMutationAccess(
        tx,
        userId,
        workspaceScope,
      );
      const [lockedKey] = await tx
        .select({
          canManageKeys: sql<boolean>`${apiKey.canManageKeys} OR ${apiKey.isProvisioningKey}`,
      isProvisioningKey: apiKey.isProvisioningKey,
          creatorUserId: apiKey.creatorUserId,
          id: apiKey.id,
        })
        .from(apiKey)
        .where(
          and(
            eq(apiKey.id, id),
            eq(apiKey.userId, userId),
            isNull(apiKey.revokedAt),
            workspaceScopeCondition(workspaceScope),
          ),
        )
        .for("update")
        .limit(1);

      if (!lockedKey) {
        return undefined;
      }

      const isOwnOrdinaryKey =
        !lockedKey.canManageKeys &&
        (lockedKey.creatorUserId === null ||
          lockedKey.creatorUserId === userId);
      const capability: WorkspaceCapability = isOwnOrdinaryKey
        ? "own_key_manage"
        : "shared_key_manage";
      const evaluation = evaluateWorkspaceCapability(role, capability, {
        developerBillingRolesEnabled:
          parseWorkspaceDeveloperBillingRolesEnabled(
            process.env.WORKSPACE_DEVELOPER_BILLING_ROLES_ENABLED,
          ),
      });

      if (evaluation.decision !== "allow") {
        throw new ApiKeyWorkspaceNotFoundError();
      }
    }

    const [row] = await tx
      .update(apiKey)
      .set({ monthlyBudgetMicroUsd })
      .where(
        and(
          eq(apiKey.id, id),
          eq(apiKey.userId, userId),
          isNull(apiKey.revokedAt),
          workspaceScopeCondition(workspaceScope),
        ),
      )
      .returning({
        id: apiKey.id,
        openRouterId: apiKey.openRouterId,
        monthlyBudgetMicroUsd: apiKey.monthlyBudgetMicroUsd,
      });

    if (row && audit) {
      await tx.insert(apiKeyAuditEvent).values({
        id: randomUUID(),
        action: "update",
        actorApiKeyId: audit.actorApiKeyId,
        metadata: JSON.stringify({
          monthlyBudgetMicroUsd: row.monthlyBudgetMicroUsd,
        }),
        targetApiKeyId: row.id,
        userId,
      });
    }

    return row;
  });

  if (!updated) {
    return { error: "API key not found." };
  }

  return updated;
}

export async function setApiKeyDisabledForUser(
  userId: string,
  id: string,
  disabled: boolean,
  workspaceScope: ApiKeyWorkspaceScope,
  audit?: { actorApiKeyId: string | null },
) {
  const updated = await db.transaction(async (tx) => {
    if (workspaceScope !== null) {
      const role = await assertWorkspaceMutationAccess(
        tx,
        userId,
        workspaceScope,
      );
      const [lockedKey] = await tx
        .select({
          canManageKeys: sql<boolean>`${apiKey.canManageKeys} OR ${apiKey.isProvisioningKey}`,
      isProvisioningKey: apiKey.isProvisioningKey,
          creatorUserId: apiKey.creatorUserId,
          id: apiKey.id,
        })
        .from(apiKey)
        .where(
          and(
            eq(apiKey.id, id),
            eq(apiKey.userId, userId),
            isNull(apiKey.revokedAt),
            workspaceScopeCondition(workspaceScope),
          ),
        )
        .for("update")
        .limit(1);

      if (!lockedKey) {
        return undefined;
      }

      const isOwnOrdinaryKey =
        !lockedKey.canManageKeys &&
        (lockedKey.creatorUserId === null ||
          lockedKey.creatorUserId === userId);
      const capability: WorkspaceCapability = isOwnOrdinaryKey
        ? "own_key_manage"
        : "shared_key_manage";
      const evaluation = evaluateWorkspaceCapability(role, capability, {
        developerBillingRolesEnabled:
          parseWorkspaceDeveloperBillingRolesEnabled(
            process.env.WORKSPACE_DEVELOPER_BILLING_ROLES_ENABLED,
          ),
      });

      if (evaluation.decision !== "allow") {
        throw new ApiKeyWorkspaceNotFoundError();
      }
    }

    const [row] = await tx
      .update(apiKey)
      .set({ disabledAt: disabled ? new Date() : null })
      .where(
        and(
          eq(apiKey.id, id),
          eq(apiKey.userId, userId),
          isNull(apiKey.revokedAt),
          workspaceScopeCondition(workspaceScope),
        ),
      )
      .returning({
        disabledAt: apiKey.disabledAt,
        id: apiKey.id,
      });

    if (row && audit) {
      await tx.insert(apiKeyAuditEvent).values({
        id: randomUUID(),
        action: disabled ? "disable" : "enable",
        actorApiKeyId: audit.actorApiKeyId,
        metadata: JSON.stringify({ disabled }),
        targetApiKeyId: row.id,
        userId,
      });
    }

    return row;
  });

  if (!updated) {
    return { error: "API key not found." };
  }

  return {
    id: updated.id,
    disabledAt: updated.disabledAt?.toISOString() ?? null,
  };
}

export async function updateApiKeyAllowedModelsForCurrentUser(
  id: string,
  input: {
    allowedModels: string;
    budgetResetInterval?: unknown;
    canManageKeys?: unknown;
    expiresAt?: unknown;
    includeByokUsageInLimits?: unknown;
    monthlyBudgetUsd?: unknown;
    name?: unknown;
    requestsPerMinute?: unknown;
    tokensPerMinute?: unknown;
    workspaceId?: unknown;
  },
  workspaceScope: ApiKeyWorkspaceScope,
) {
  const userId = await requireUserId();
  return updateApiKeyControlsForUser(userId, id, input, workspaceScope, {
    actorApiKeyId: null,
  });
}

export async function updateApiKeyControlsForUser(
  userId: string,
  id: string,
  input: {
    allowedModels: string;
    budgetResetInterval?: unknown;
    canManageKeys?: unknown;
    expiresAt?: unknown;
    includeByokUsageInLimits?: unknown;
    monthlyBudgetUsd?: unknown;
    name?: unknown;
    requestsPerMinute?: unknown;
    tokensPerMinute?: unknown;
    workspaceId?: unknown;
  },
  workspaceScope: ApiKeyWorkspaceScope,
  audit?: {
    actorApiKeyId: string | null;
  },
) {
  const normalized = normalizeAllowedModels(input.allowedModels);
  const requestsPerMinute = readNullablePositiveInt(
    input.requestsPerMinute,
    1_000,
  );
  const tokensPerMinute = readNullablePositiveInt(
    input.tokensPerMinute,
    10_000_000,
  );
  const monthlyBudgetMicroUsd = readNullableUsdMicroAmount(
    input.monthlyBudgetUsd,
    10_000,
  );
  const budgetResetInterval = normalizeBudgetResetInterval(
    input.budgetResetInterval,
  );
  const expiresAt = readNullableFutureDate(input.expiresAt);
  const name = readOptionalApiKeyName(input.name);
  const workspaceId =
    input.workspaceId === undefined
      ? undefined
      : readOptionalNonEmptyString(input.workspaceId, 120);
  if (
    input.workspaceId !== undefined &&
    input.workspaceId !== null &&
    (workspaceId === null ||
      (typeof input.workspaceId === "string" &&
        input.workspaceId.trim().length > 120))
  ) {
    throw new ApiKeyWorkspaceNotFoundError();
  }
  if (workspaceId !== undefined && workspaceId !== workspaceScope) {
    throw new ApiKeyWorkspaceNotFoundError();
  }

  const persistUpdate = async (executor: Pick<typeof db, "update">) => {
    const [row] = await executor
      .update(apiKey)
      .set({
        allowedModels: normalized,
        budgetResetInterval,
        canManageKeys: input.canManageKeys === true,
        includeByokUsageInLimits: input.includeByokUsageInLimits !== false,
        monthlyBudgetMicroUsd,
        ...(name ? { name } : {}),
        requestsPerMinute,
        tokensPerMinute,
        expiresAt,
        ...(input.workspaceId === undefined ? {} : { workspaceId }),
      })
      .where(
        and(
          eq(apiKey.id, id),
          eq(apiKey.userId, userId),
          isNull(apiKey.revokedAt),
          workspaceScopeCondition(workspaceScope),
        ),
      )
      .returning({
        id: apiKey.id,
        allowedModels: apiKey.allowedModels,
        budgetResetInterval: apiKey.budgetResetInterval,
        canManageKeys: sql<boolean>`${apiKey.canManageKeys} OR ${apiKey.isProvisioningKey}`,
      isProvisioningKey: apiKey.isProvisioningKey,
        expiresAt: apiKey.expiresAt,
        includeByokUsageInLimits: apiKey.includeByokUsageInLimits,
        monthlyBudgetMicroUsd: apiKey.monthlyBudgetMicroUsd,
        name: apiKey.name,
        requestsPerMinute: apiKey.requestsPerMinute,
        tokensPerMinute: apiKey.tokensPerMinute,
        workspaceId: apiKey.workspaceId,
      });

    return row;
  };

  let updated;

  try {
    updated = await db.transaction(async (tx) => {
      const role = await assertWorkspaceMutationAccess(
        tx,
        userId,
        workspaceScope,
      );

      if (workspaceScope !== null) {
        const [lockedKey] = await tx
          .select({
            canManageKeys: sql<boolean>`${apiKey.canManageKeys} OR ${apiKey.isProvisioningKey}`,
      isProvisioningKey: apiKey.isProvisioningKey,
            creatorUserId: apiKey.creatorUserId,
            id: apiKey.id,
          })
          .from(apiKey)
          .where(
            and(
              eq(apiKey.id, id),
              eq(apiKey.userId, userId),
              isNull(apiKey.revokedAt),
              workspaceScopeCondition(workspaceScope),
            ),
          )
          .for("update")
          .limit(1);

        if (!lockedKey) {
          throw new ApiKeyWorkspaceNotFoundError();
        }

        const isOwnOrdinaryKey =
          !lockedKey.canManageKeys &&
          (lockedKey.creatorUserId === null ||
            lockedKey.creatorUserId === userId);
        const requiredCapability: WorkspaceCapability = isOwnOrdinaryKey
          ? "own_key_manage"
          : "shared_key_manage";
        const roleOptions = {
          developerBillingRolesEnabled:
            parseWorkspaceDeveloperBillingRolesEnabled(
              process.env.WORKSPACE_DEVELOPER_BILLING_ROLES_ENABLED,
            ),
        };

        if (
          evaluateWorkspaceCapability(role, requiredCapability, roleOptions)
            .decision !== "allow" ||
          (input.canManageKeys === true &&
            evaluateWorkspaceCapability(role, "shared_key_manage", roleOptions)
              .decision !== "allow")
        ) {
          throw new ApiKeyWorkspaceNotFoundError();
        }
      }

      const row = await persistUpdate(tx);

      if (row && audit) {
        await tx.insert(apiKeyAuditEvent).values({
          id: randomUUID(),
          action: "update",
          actorApiKeyId: audit.actorApiKeyId,
          metadata: JSON.stringify({
            allowedModels: row.allowedModels,
            budgetResetInterval: row.budgetResetInterval,
            canManageKeys: row.canManageKeys,
            expiresAt: row.expiresAt,
            includeByokUsageInLimits: row.includeByokUsageInLimits,
            monthlyBudgetMicroUsd: row.monthlyBudgetMicroUsd,
            name: row.name,
            requestsPerMinute: row.requestsPerMinute,
            tokensPerMinute: row.tokensPerMinute,
            workspaceId: row.workspaceId,
          }),
          targetApiKeyId: row.id,
          userId,
        });
      }

      return row;
    });
  } catch (error) {
    if (isWorkspaceApiKeyForeignKeyViolation(error)) {
      throw new ApiKeyWorkspaceNotFoundError(error);
    }

    throw error;
  }

  if (!updated) {
    return { error: "API key not found." };
  }

  return updated;
}

export type BillingRemediationApiKeyControlsRow = {
  allowedModels: string | null;
  budgetResetInterval: string | null;
  canManageKeys: boolean;
  creatorUserId: string | null;
  expiresAt: Date | null;
  id: string;
  includeByokUsageInLimits: boolean;
  monthlyBudgetMicroUsd: number | null;
  name: string;
  requestsPerMinute: number | null;
  tokensPerMinute: number | null;
  workspaceId: string | null;
};

type BillingRemediationAuditMetadataBuilder = {
  bivarianceHack(updated: BillingRemediationApiKeyControlsRow): unknown;
}["bivarianceHack"];

/**
 * Applies the narrow controls patch used by billing key-risk remediation.
 *
 * Unlike the full controls replacement above, this path locks and rereads the
 * current key, then changes only the explicitly supplied billing controls. It
 * therefore cannot restore stale allowed-model, name, expiry, management, or
 * token-limit values captured by a transaction-external readiness read.
 * The specialized audit event is inserted in the same transaction, and its
 * metadata builder receives the row returned by the update.
 */
export async function updateApiKeyControlsWithAuditForUser(
  userId: string,
  id: string,
  patch: {
    monthlyBudgetUsd?: unknown;
    requestsPerMinute?: unknown;
  },
  workspaceScope: ApiKeyWorkspaceScope,
  audit: {
    action: string;
    actorApiKeyId: string | null;
    metadataForUpdatedRow: BillingRemediationAuditMetadataBuilder;
  },
) {
  if (
    patch.monthlyBudgetUsd === undefined &&
    patch.requestsPerMinute === undefined
  ) {
    throw new TypeError("Billing remediation controls patch is empty.");
  }

  const monthlyBudgetMicroUsd =
    patch.monthlyBudgetUsd === undefined
      ? undefined
      : readNullableUsdMicroAmount(patch.monthlyBudgetUsd, 10_000);
  const requestsPerMinute =
    patch.requestsPerMinute === undefined
      ? undefined
      : readNullablePositiveInt(patch.requestsPerMinute, 1_000);

  const result = await db.transaction(async (tx) => {
    const role = await assertWorkspaceMutationAccess(
      tx,
      userId,
      workspaceScope,
    );
    const [lockedKey] = await tx
      .select({
        allowedModels: apiKey.allowedModels,
        budgetResetInterval: apiKey.budgetResetInterval,
        canManageKeys: sql<boolean>`${apiKey.canManageKeys} OR ${apiKey.isProvisioningKey}`,
      isProvisioningKey: apiKey.isProvisioningKey,
        creatorUserId: apiKey.creatorUserId,
        expiresAt: apiKey.expiresAt,
        id: apiKey.id,
        includeByokUsageInLimits: apiKey.includeByokUsageInLimits,
        monthlyBudgetMicroUsd: apiKey.monthlyBudgetMicroUsd,
        name: apiKey.name,
        requestsPerMinute: apiKey.requestsPerMinute,
        tokensPerMinute: apiKey.tokensPerMinute,
        workspaceId: apiKey.workspaceId,
      })
      .from(apiKey)
      .where(
        and(
          eq(apiKey.id, id),
          eq(apiKey.userId, userId),
          isNull(apiKey.revokedAt),
          workspaceScopeCondition(workspaceScope),
        ),
      )
      .for("update")
      .limit(1);

    if (!lockedKey) {
      return undefined;
    }

    if (workspaceScope !== null) {
      const isOwnOrdinaryKey =
        !lockedKey.canManageKeys &&
        (lockedKey.creatorUserId === null ||
          lockedKey.creatorUserId === userId);
      const requiredCapability: WorkspaceCapability = isOwnOrdinaryKey
        ? "own_key_manage"
        : "shared_key_manage";
      const evaluation = evaluateWorkspaceCapability(role, requiredCapability, {
        developerBillingRolesEnabled:
          parseWorkspaceDeveloperBillingRolesEnabled(
            process.env.WORKSPACE_DEVELOPER_BILLING_ROLES_ENABLED,
          ),
      });

      if (evaluation.decision !== "allow") {
        throw new ApiKeyWorkspaceNotFoundError();
      }
    }

    const [updated] = await tx
      .update(apiKey)
      .set({
        ...(monthlyBudgetMicroUsd === undefined
          ? {}
          : { monthlyBudgetMicroUsd }),
        ...(requestsPerMinute === undefined ? {} : { requestsPerMinute }),
      })
      .where(
        and(
          eq(apiKey.id, lockedKey.id),
          eq(apiKey.userId, userId),
          isNull(apiKey.revokedAt),
          workspaceScopeCondition(workspaceScope),
        ),
      )
      .returning({
        allowedModels: apiKey.allowedModels,
        budgetResetInterval: apiKey.budgetResetInterval,
        canManageKeys: sql<boolean>`${apiKey.canManageKeys} OR ${apiKey.isProvisioningKey}`,
      isProvisioningKey: apiKey.isProvisioningKey,
        creatorUserId: apiKey.creatorUserId,
        expiresAt: apiKey.expiresAt,
        id: apiKey.id,
        includeByokUsageInLimits: apiKey.includeByokUsageInLimits,
        monthlyBudgetMicroUsd: apiKey.monthlyBudgetMicroUsd,
        name: apiKey.name,
        requestsPerMinute: apiKey.requestsPerMinute,
        tokensPerMinute: apiKey.tokensPerMinute,
        workspaceId: apiKey.workspaceId,
      });

    if (!updated) {
      return undefined;
    }

    const auditEventId = randomUUID();
    await tx.insert(apiKeyAuditEvent).values({
      id: auditEventId,
      action: audit.action,
      actorApiKeyId: audit.actorApiKeyId,
      metadata: JSON.stringify(audit.metadataForUpdatedRow(updated)),
      targetApiKeyId: updated.id,
      userId,
    });

    return { auditEventId, updated };
  });

  if (!result) {
    return { error: "API key not found." };
  }

  return result;
}

export async function findUserIdByApiKey(plaintextKey: string) {
  const [row] = await db
    .select({
      allowedModels: apiKey.allowedModels,
      disabledAt: apiKey.disabledAt,
      expiresAt: apiKey.expiresAt,
      id: apiKey.id,
      budgetResetInterval: apiKey.budgetResetInterval,
      canManageKeys: sql<boolean>`${apiKey.canManageKeys} OR ${apiKey.isProvisioningKey}`,
      isProvisioningKey: apiKey.isProvisioningKey,
      includeByokUsageInLimits: apiKey.includeByokUsageInLimits,
      keyHash: apiKey.keyHash,
      creatorUserId: apiKey.creatorUserId,
      lastUsedAt: apiKey.lastUsedAt,
      monthlyBudgetMicroUsd: apiKey.monthlyBudgetMicroUsd,
      name: apiKey.name,
      requestsPerMinute: apiKey.requestsPerMinute,
      resolvedWorkspaceId: workspace.id,
      workspaceOwnerUserId: workspace.userId,
      workspaceId: apiKey.workspaceId,
      userId: apiKey.userId,
    })
    .from(apiKey)
    .leftJoin(workspace, eq(apiKey.workspaceId, workspace.id))
    .where(
      and(
        eq(apiKey.keyHash, hashApiKey(plaintextKey)),
        isNull(apiKey.revokedAt),
      ),
    )
    .limit(1);

  if (!row) {
    return null;
  }

  if (isRetiredChatPlatformKeyName(row.name)) {
    return null;
  }

  if (row.workspaceId && row.resolvedWorkspaceId !== row.workspaceId) {
    return null;
  }

  if (row.disabledAt) {
    return {
      disabled: true,
    };
  }

  if (row.expiresAt && row.expiresAt.getTime() <= Date.now()) {
    return {
      expired: true,
    };
  }

  const creatorUserId = row.creatorUserId ?? row.userId;

  if (row.workspaceId) {
    const actorRole =
      creatorUserId === row.workspaceOwnerUserId
        ? "owner"
        : (
            await db
              .select({ role: workspaceMember.role })
              .from(workspaceMember)
              .where(
                and(
                  eq(workspaceMember.workspaceId, row.workspaceId),
                  eq(workspaceMember.userId, creatorUserId),
                ),
              )
              .limit(1)
          )[0]?.role;
    const requiredCapability: WorkspaceCapability = row.canManageKeys
      ? "shared_key_use"
      : "inference_execute";
    const capability = evaluateWorkspaceCapability(
      actorRole,
      requiredCapability,
      {
        developerBillingRolesEnabled:
          parseWorkspaceDeveloperBillingRolesEnabled(
            process.env.WORKSPACE_DEVELOPER_BILLING_ROLES_ENABLED,
          ),
      },
    );

    if (capability.decision !== "allow") {
      return { disabled: true };
    }
  }

  await db
    .update(apiKey)
    .set({ lastUsedAt: new Date() })
    .where(eq(apiKey.id, row.id));

  return {
    apiKeyId: row.id,
    apiKeyName: row.name,
    apiKeyHash: row.keyHash,
    creatorUserId,
    allowedModels: parseAllowedModels(row.allowedModels),
    userId: row.userId,
    lastUsedAt: row.lastUsedAt?.toISOString() ?? null,
    budgetResetInterval: row.budgetResetInterval ?? "monthly",
    canManageKeys: row.canManageKeys || row.isProvisioningKey === true,
    ...(row.isProvisioningKey === true ? { isProvisioningKey: true } : {}),
    includeByokUsageInLimits: row.includeByokUsageInLimits,
    expiresAt: row.expiresAt?.toISOString() ?? null,
    monthlyBudgetMicroUsd: row.monthlyBudgetMicroUsd,
    requestsPerMinute: row.requestsPerMinute,
    workspaceId: row.workspaceId,
  };
}

/**
 * Rechecks the exact authenticated key and its persisted Workspace capability
 * in one short transaction immediately before non-database inference work.
 */
export async function isApiKeyInferenceStillAuthorized(input: {
  apiKeyId: string;
  creatorUserId: string;
  workspaceId: string | null;
  now?: Date;
}): Promise<boolean> {
  return Boolean(await resolveApiKeyInferenceExternalWorkAuthorization(input));
}

export type ApiKeyInferenceExternalWorkAuthorization =
  | "allow_workspace_byok"
  | "exclude_workspace_byok";

/**
 * Returns the source policy for external inference work only after rechecking
 * the exact key and persisted role. Developer inference deliberately excludes
 * shared Workspace BYOK credentials even when inference itself is allowed.
 */
export async function resolveApiKeyInferenceExternalWorkAuthorization(input: {
  apiKeyId: string;
  creatorUserId: string;
  workspaceId: string | null;
  now?: Date;
}): Promise<ApiKeyInferenceExternalWorkAuthorization | null> {
  const now = input.now ?? new Date();

  return db.transaction(async (tx) => {
    let persistedRole: unknown = null;
    if (input.workspaceId) {
      const [lockedWorkspace] = await tx
        .select({ id: workspace.id, userId: workspace.userId })
        .from(workspace)
        .where(eq(workspace.id, input.workspaceId))
        .for("update")
        .limit(1);
      if (!lockedWorkspace) return null;

      persistedRole =
        lockedWorkspace.userId === input.creatorUserId
          ? "owner"
          : (
              await tx
                .select({ role: workspaceMember.role })
                .from(workspaceMember)
                .where(
                  and(
                    eq(workspaceMember.workspaceId, input.workspaceId),
                    eq(workspaceMember.userId, input.creatorUserId),
                  ),
                )
                .for("update")
                .limit(1)
            )[0]?.role;
      if (
        evaluateWorkspaceCapability(persistedRole, "inference_execute", {
          developerBillingRolesEnabled:
            parseWorkspaceDeveloperBillingRolesEnabled(
              process.env.WORKSPACE_DEVELOPER_BILLING_ROLES_ENABLED,
            ),
        }).decision !== "allow"
      ) {
        return null;
      }
    }

    const [lockedKey] = await tx
      .select({
        canManageKeys: sql<boolean>`${apiKey.canManageKeys} OR ${apiKey.isProvisioningKey}`,
      isProvisioningKey: apiKey.isProvisioningKey,
        creatorUserId: apiKey.creatorUserId,
        disabledAt: apiKey.disabledAt,
        expiresAt: apiKey.expiresAt,
        name: apiKey.name,
        revokedAt: apiKey.revokedAt,
        userId: apiKey.userId,
        workspaceId: apiKey.workspaceId,
      })
      .from(apiKey)
      .where(eq(apiKey.id, input.apiKeyId))
      .for("update")
      .limit(1);
    if (!lockedKey) return null;

    const keyIsAuthorized =
      !lockedKey.canManageKeys &&
      !lockedKey.disabledAt &&
      !lockedKey.revokedAt &&
      (!lockedKey.expiresAt || lockedKey.expiresAt > now) &&
      !isRetiredChatPlatformKeyName(lockedKey.name) &&
      lockedKey.workspaceId === input.workspaceId &&
      (lockedKey.creatorUserId ?? lockedKey.userId) === input.creatorUserId;
    if (!keyIsAuthorized) return null;

    return input.workspaceId && persistedRole === "developer"
      ? "exclude_workspace_byok"
      : "allow_workspace_byok";
  });
}

function normalizeAllowedModels(input: string) {
  const models = parseAllowedModels(input);
  return models.length > 0 ? models.join(",") : null;
}

function readAuthCodeKeyName(input: unknown) {
  return typeof input === "string" && input.trim()
    ? input.trim().slice(0, 80)
    : "Connected app key";
}

function readOptionalFutureDate(input: unknown) {
  if (typeof input !== "string" || !input.trim()) return null;
  const date = new Date(input);
  return Number.isFinite(date.getTime()) && date.getTime() > Date.now()
    ? date
    : null;
}

function readOptionalAuthCodeCallbackUrl(input: unknown) {
  if (typeof input !== "string" || !input.trim()) return null;

  try {
    const url = new URL(input);
    if (url.protocol === "https:") {
      return url.toString();
    }

    if (url.protocol === "http:" && isLoopbackCallbackHost(url.hostname)) {
      return url.toString();
    }

    return null;
  } catch {
    return null;
  }
}

function isLoopbackCallbackHost(hostname: string) {
  return (
    hostname === "localhost" ||
    hostname === "127.0.0.1" ||
    hostname === "[::1]" ||
    hostname === "::1"
  );
}

function readOptionalNonEmptyString(input: unknown, maxLength: number) {
  return typeof input === "string" && input.trim()
    ? input.trim().slice(0, maxLength)
    : null;
}

function readPkceChallengeMethod(input: unknown, hasChallenge: boolean) {
  if (!hasChallenge) return null;
  return input === "plain" ? "plain" : "S256";
}

function isValidPkceVerifier(
  authCode: {
    codeChallenge: string | null;
    codeChallengeMethod: string | null;
  },
  input: { code_challenge_method?: unknown; code_verifier?: unknown },
) {
  if (!authCode.codeChallenge) return true;
  if (typeof input.code_verifier !== "string" || !input.code_verifier.trim()) {
    return false;
  }

  if (
    input.code_challenge_method !== undefined &&
    input.code_challenge_method !== authCode.codeChallengeMethod
  ) {
    return false;
  }

  if (
    authCode.codeChallengeMethod !== "plain" &&
    authCode.codeChallengeMethod !== "S256"
  ) {
    return false;
  }

  const verifier = input.code_verifier.trim();
  const expected =
    authCode.codeChallengeMethod === "plain"
      ? verifier
      : createHash("sha256").update(verifier).digest("base64url");

  return expected === authCode.codeChallenge;
}

function formatApiKeyControlRow(
  row: {
    allowedModels: string | null;
    budgetResetInterval: string | null;
    canManageKeys: boolean;
    isProvisioningKey?: boolean;
    createdAt: Date;
    creatorUserId?: string | null;
    disabledAt: Date | null;
    expiresAt: Date | null;
    id: string;
    openRouterId?: number;
    includeByokUsageInLimits: boolean;
    keyHash: string;
    keyLast4: string;
    keyPrefix: string;
    lastUsedAt: Date | null;
    monthlyBudgetMicroUsd: number | null;
    name: string;
    requestsPerMinute: number | null;
    tokensPerMinute: number | null;
    workspaceId: string | null;
  },
  spendLimit?: {
    allowed: boolean;
    costMicroUsd30d: number;
    unknownCostRequests?: number;
    remainingMicroUsd: number | null;
  },
) {
  // OpenRouter management APIs use the key hash as the stable path locator.
  // Keep our internal UUID too, but expose the hash without leaking plaintext.
  const { keyHash, openRouterId, ...publicRow } = row;
  const unknownCostRequests = spendLimit?.unknownCostRequests ?? 0;
  const budgetKnownUsedMicroUsd = spendLimit?.costMicroUsd30d ?? 0;
  const budgetUsedMicroUsd =
    unknownCostRequests > 0 ? null : budgetKnownUsedMicroUsd;
  const budgetRemainingMicroUsd =
    spendLimit?.remainingMicroUsd ??
    (row.monthlyBudgetMicroUsd && row.monthlyBudgetMicroUsd > 0
      ? row.monthlyBudgetMicroUsd
      : null);

  return {
    ...publicRow,
    creatorUserId: row.creatorUserId ?? null,
    budgetExhausted: spendLimit ? !spendLimit.allowed : false,
    budgetRemainingMicroUsd,
    budgetUsedMicroUsd,
    budgetKnownUsedMicroUsd,
    unknownCostRequests,
    createdAt: row.createdAt.toISOString(),
    disabledAt: row.disabledAt?.toISOString() ?? null,
    expiresAt: row.expiresAt?.toISOString() ?? null,
    hash: keyHash,
    ioLoggingId: openRouterId ?? null,
    lastUsedAt: row.lastUsedAt?.toISOString() ?? null,
  };
}

function readOptionalApiKeyName(input: unknown) {
  return typeof input === "string" && input.trim()
    ? input.trim().slice(0, 80)
    : undefined;
}

function parseAllowedModels(input: string | null) {
  if (!input) {
    return [];
  }

  return Array.from(
    new Set(
      input
        .split(",")
        .map((model) => model.trim())
        .filter(Boolean),
    ),
  );
}

function normalizeBudgetResetInterval(input: unknown) {
  return input === "daily" || input === "weekly" || input === "monthly"
    ? input
    : "monthly";
}

function readNullablePositiveInt(input: unknown, max: number) {
  if (input === "" || input === null || input === undefined) {
    return null;
  }

  const value = typeof input === "number" ? input : Number(input);

  if (!Number.isFinite(value) || value <= 0) {
    return null;
  }

  return Math.min(max, Math.round(value));
}

function readNullableUsdMicroAmount(input: unknown, maxUsd: number) {
  if (input === "" || input === null || input === undefined) {
    return null;
  }

  const value = typeof input === "number" ? input : Number(input);

  if (!Number.isFinite(value) || value <= 0) {
    return null;
  }

  return Math.min(maxUsd * 1_000_000, Math.round(value * 1_000_000));
}

function clampInteger(value: number, min: number, max: number) {
  if (!Number.isFinite(value)) {
    return min;
  }

  return Math.min(max, Math.max(min, Math.trunc(value)));
}

function readNullableFutureDate(input: unknown) {
  if (input === "" || input === null || input === undefined) {
    return null;
  }

  const date = input instanceof Date ? input : new Date(String(input));

  // API handlers validate client-facing expires_at before reaching this helper.
  // This low-level path accepts any valid timestamp so partial updates can
  // preserve an already-expired target key until the user explicitly changes it.
  if (!Number.isFinite(date.getTime())) {
    return null;
  }

  return date;
}

function parseAuditMetadata(input: string | null): JsonValue {
  if (!input) {
    return null;
  }

  try {
    return toJsonValue(JSON.parse(input));
  } catch {
    return null;
  }
}

function toJsonValue(input: unknown): JsonValue {
  if (
    input === null ||
    typeof input === "boolean" ||
    typeof input === "number" ||
    typeof input === "string"
  ) {
    return input;
  }

  if (Array.isArray(input)) {
    return input.map(toJsonValue);
  }

  if (typeof input === "object") {
    return Object.fromEntries(
      Object.entries(input).map(([key, value]) => [key, toJsonValue(value)]),
    );
  }

  return null;
}
