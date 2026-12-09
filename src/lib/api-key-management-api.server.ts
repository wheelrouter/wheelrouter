import {
  authenticateApiRequest,
  openAIError,
  readOpenAIJsonObjectBody,
} from '#/lib/openai-compatible'
import {
  isApiKeyCreatorAttributionError,
  isApiKeyWorkspaceNotFoundError,
} from '#/lib/api-key-errors'
import { createOpenRouterKeyLimitsEnvelope } from '#/lib/openrouter-key-limits'

type ApiKeyManagementBody = {
  allowedModels?: unknown
  budgetResetInterval?: unknown
  canManageKeys?: unknown
  creator_user_id?: unknown
  disabled?: unknown
  expires_at?: unknown
  expiresAt?: unknown
  id?: unknown
  include_byok_in_limit?: unknown
  include_byok_usage_in_limits?: unknown
  includeByokUsageInLimits?: unknown
  limit?: unknown
  limit_reset?: unknown
  monthlyBudgetUsd?: unknown
  name?: unknown
  requestsPerMinute?: unknown
  tokensPerMinute?: unknown
  workspace_id?: unknown
}

type ManagedKeyLifecycleStatus = 'active' | 'disabled' | 'expired'
type ManagedKeyListStatusFilter = ManagedKeyLifecycleStatus | 'all'

async function authenticateManagementRequest(request: Request) {
  const authResult = await authenticateApiRequest(request)

  if (authResult instanceof Response) {
    return authResult
  }

  return authorizeKeyManagementResult(authResult)
}

/**
 * Authorize a resolved Bearer API key for the keys-management REST API.
 *
 * OpenRouter parity: a provisioning key (`isProvisioningKey`) may
 * programmatically manage the account's other API keys. A legacy
 * management-capable key (`canManageKeys`) keeps working too. Any other
 * (normal) key is rejected with 403.
 *
 * Scope is inherently owner-bounded: every downstream CRUD helper is called
 * with `authResult.userId` (the authenticated key owner). Authorization never
 * widens that scope, so a provisioning key cannot manage keys belonging to a
 * different owner/workspace.
 */
export function authorizeKeyManagementResult<
  T extends { canManageKeys?: boolean; isProvisioningKey?: boolean },
>(authResult: T): T | Response {
  if (!authResult.canManageKeys && !authResult.isProvisioningKey) {
    return openAIError(
      'This API key cannot manage keys.',
      403,
      'management_permission_required',
      'permission_error',
    )
  }

  return authResult
}

export async function handleApiKeysCollectionGet(request: Request) {
  const authResult = await authenticateManagementRequest(request)

  if (authResult instanceof Response) {
    return authResult
  }

  const { searchParams } = new URL(request.url)
  const requestedWorkspace = searchParams.has('workspace_id')
    ? await readManagedKeyWorkspaceIdForActor(
        authResult.userId,
        authResult.workspaceId,
        searchParams.get('workspace_id'),
      )
    : { value: authResult.workspaceId }

  if (requestedWorkspace instanceof Response) {
    return requestedWorkspace
  }

  if (searchParams.get('audit') === '1') {
    const { listApiKeyAuditEventsPageForUser } =
      await import('#/lib/api-keys.server')
    const auditQuery = parseApiKeyAuditQuery(searchParams)

    return Response.json({
      object: 'list',
      ...(await listApiKeyAuditEventsPageForUser(
        authResult.userId,
        auditQuery,
        authResult.workspaceId,
      )),
    })
  }

  const { listApiKeysForUser } = await import('#/lib/api-keys.server')
  const keys = await listApiKeysForUser(
    authResult.userId,
    authResult.workspaceId,
  )
  const statusFilter = readManagedKeyStatusFilter(searchParams.get('status'))

  if (statusFilter instanceof Response) {
    return statusFilter
  }

  const includeDisabled = readBooleanQuery(searchParams.get('include_disabled'))
  const workspaceId =
    requestedWorkspace.value === undefined
      ? authResult.workspaceId
      : requestedWorkspace.value
  const visibleKeys = keys.filter((key) =>
    matchesManagedKeyListFilter(key, {
      includeDisabled,
      status: statusFilter,
      workspaceId,
    }),
  )
  const limit = readQueryInteger(searchParams.get('limit'), 50, 1, 100)
  const offset = readQueryInteger(searchParams.get('offset'), 0, 0, 100_000)
  const page = visibleKeys.slice(offset, offset + limit)

  return Response.json({
    data: await Promise.all(page.map(toOpenRouterManagedApiKey)),
    has_more: offset + limit < visibleKeys.length,
    limit,
    object: 'list',
    offset,
    status_filter:
      statusFilter ?? (includeDisabled === false ? 'non_disabled' : 'all'),
    total: visibleKeys.length,
  })
}

export async function handleApiKeysCollectionPost(request: Request) {
  const authResult = await authenticateManagementRequest(request)

  if (authResult instanceof Response) {
    return authResult
  }

  const parsed = await readApiKeyManagementBody(request)

  if (parsed instanceof Response) {
    return parsed
  }

  const body = normalizeApiKeyManagementBody(parsed)
  const resetIntervalError = validateManagedKeyResetInterval(
    body.budgetResetInterval,
  )

  if (resetIntervalError) {
    return resetIntervalError
  }
  const creatorUserId = readManagedKeyCreatorUserId(body.creatorUserId)

  if (creatorUserId instanceof Response) {
    return creatorUserId
  }
  const expiresAt = readOpenRouterExpiresAt(body.expiresAt)

  if (expiresAt instanceof Response) {
    return expiresAt
  }
  const workspaceId = await readManagedKeyWorkspaceIdForActor(
    authResult.userId,
    authResult.workspaceId,
    body.workspaceId,
  )

  if (workspaceId instanceof Response) {
    return workspaceId
  }
  const { createApiKeyForUser } = await import('#/lib/api-keys.server')

  let created: Awaited<ReturnType<typeof createApiKeyForUser>>

  try {
    created = await createApiKeyForUser(
      authResult.userId,
      {
        allowedModels: body.allowedModels,
        budgetResetInterval: body.budgetResetInterval,
        canManageKeys: body.canManageKeys,
        creatorUserId: creatorUserId.value,
        expiresAt,
        includeByokUsageInLimits: body.includeByokUsageInLimits,
        monthlyBudgetUsd: body.monthlyBudgetUsd,
        name: readName(body.name),
        requestsPerMinute: body.requestsPerMinute,
        tokensPerMinute: body.tokensPerMinute,
        workspaceId: workspaceId.value,
      },
      { actorApiKeyId: authResult.apiKeyId },
    )
  } catch (error) {
    if (isApiKeyCreatorAttributionError(error)) {
      return openAIError(
        error.message,
        error.status,
        error.code,
        error.status === 403 ? 'permission_error' : 'invalid_request_error',
        'creator_user_id',
      )
    }

    if (isApiKeyWorkspaceNotFoundError(error)) {
      return workspaceNotFoundError()
    }

    throw error
  }

  return Response.json(
    {
      data: await toOpenRouterManagedApiKey(created),
      key: created.plaintextKey,
    },
    { status: 201 },
  )
}

export async function handleApiKeysCollectionPatch(request: Request) {
  const authResult = await authenticateManagementRequest(request)

  if (authResult instanceof Response) {
    return authResult
  }

  const parsed = await readApiKeyManagementBody(request)

  if (parsed instanceof Response) {
    return parsed
  }

  const body = normalizeApiKeyManagementBody(parsed)
  const resetIntervalError = validateManagedKeyResetInterval(
    body.budgetResetInterval,
  )

  if (resetIntervalError) {
    return resetIntervalError
  }

  if (typeof body.disabled === 'boolean' && body.workspaceId !== undefined) {
    return disabledWorkspaceUpdateError()
  }
  const expiresAt = readOpenRouterExpiresAt(body.expiresAt)

  if (expiresAt instanceof Response) {
    return expiresAt
  }
  const workspaceId = await readManagedKeyWorkspaceIdForActor(
    authResult.userId,
    authResult.workspaceId,
    body.workspaceId,
  )

  if (workspaceId instanceof Response) {
    return workspaceId
  }

  if (typeof body.id !== 'string') {
    return openAIError('Missing key id.', 400, 'missing_key_id')
  }

  const {
    getApiKeyForUser,
    resolveApiKeyIdForUser,
    setApiKeyDisabledForUser,
    updateApiKeyControlsForUser,
  } = await import('#/lib/api-keys.server')
  const existing = await getApiKeyForUser(
    authResult.userId,
    body.id,
    authResult.workspaceId,
  )
  const targetApiKeyId = await resolveApiKeyIdForUser(
    authResult.userId,
    body.id,
    authResult.workspaceId,
  )

  if (!existing || !targetApiKeyId) {
    return managedApiKeyNotFoundError()
  }

  if (typeof body.disabled === 'boolean') {
    let result: Awaited<ReturnType<typeof setApiKeyDisabledForUser>>

    try {
      result = await setApiKeyDisabledForUser(
        authResult.userId,
        targetApiKeyId,
        body.disabled,
        authResult.workspaceId,
        { actorApiKeyId: authResult.apiKeyId },
      )
    } catch (error) {
      if (isApiKeyWorkspaceNotFoundError(error)) {
        return managedApiKeyNotFoundError()
      }

      throw error
    }

    if ('error' in result) {
      return openAIError(
        result.error ?? 'API key not found.',
        404,
        'key_not_found',
      )
    }

    return Response.json({
      data: await toOpenRouterManagedApiKey({ ...existing, ...result }),
    })
  }

  let result: Awaited<ReturnType<typeof updateApiKeyControlsForUser>>

  try {
    result = await updateApiKeyControlsForUser(
      authResult.userId,
      targetApiKeyId,
      {
        allowedModels:
          typeof body.allowedModels === 'string'
            ? body.allowedModels
            : (existing.allowedModels ?? ''),
        budgetResetInterval:
          body.budgetResetInterval ?? existing.budgetResetInterval,
        canManageKeys: body.canManageKeys ?? existing.canManageKeys,
        expiresAt:
          body.expiresAt === undefined ? existing.expiresAt : expiresAt,
        includeByokUsageInLimits:
          body.includeByokUsageInLimits ?? existing.includeByokUsageInLimits,
        monthlyBudgetUsd:
          body.monthlyBudgetUsd ??
          (existing.monthlyBudgetMicroUsd === null
            ? undefined
            : existing.monthlyBudgetMicroUsd / 1_000_000),
        name: body.name ?? existing.name,
        requestsPerMinute: body.requestsPerMinute ?? existing.requestsPerMinute,
        tokensPerMinute: body.tokensPerMinute ?? existing.tokensPerMinute,
        workspaceId:
          workspaceId.value === undefined
            ? existing.workspaceId
            : workspaceId.value,
      },
      authResult.workspaceId,
      { actorApiKeyId: authResult.apiKeyId },
    )
  } catch (error) {
    if (isApiKeyWorkspaceNotFoundError(error)) {
      return managedApiKeyNotFoundError()
    }

    throw error
  }

  if ('error' in result) {
    return openAIError(
      result.error ?? 'API key not found.',
      404,
      'key_not_found',
    )
  }

  return Response.json({
    data: await toOpenRouterManagedApiKey({
      ...existing,
      ...result,
      disabledAt: existing.disabledAt,
    }),
  })
}

export async function handleApiKeysCollectionDelete(request: Request) {
  const authResult = await authenticateManagementRequest(request)

  if (authResult instanceof Response) {
    return authResult
  }

  const parsed = await readApiKeyManagementBody(request)

  if (parsed instanceof Response) {
    return parsed
  }

  const body = normalizeApiKeyManagementBody(parsed)

  if (typeof body.id !== 'string') {
    return openAIError('Missing key id.', 400, 'missing_key_id')
  }

  return revokeManagedApiKey({
    actorApiKeyId: authResult.apiKeyId,
    keyId: body.id,
    userId: authResult.userId,
    workspaceId: authResult.workspaceId,
  })
}

export async function handleApiKeyItemGet(input: {
  keyId: string
  request: Request
}) {
  const authResult = await authenticateManagementRequest(input.request)

  if (authResult instanceof Response) {
    return authResult
  }

  const { getApiKeyForUser } = await import('#/lib/api-keys.server')
  const key = await getApiKeyForUser(
    authResult.userId,
    input.keyId,
    authResult.workspaceId,
  )

  if (!key) {
    return openAIError('API key not found.', 404, 'key_not_found')
  }

  return Response.json({
    data: await toOpenRouterManagedApiKey(key),
  })
}

export async function handleApiKeyItemPatch(input: {
  keyId: string
  request: Request
}) {
  const authResult = await authenticateManagementRequest(input.request)

  if (authResult instanceof Response) {
    return authResult
  }

  const parsed = await readApiKeyManagementBody(input.request)

  if (parsed instanceof Response) {
    return parsed
  }

  const body = normalizeApiKeyManagementBody(parsed)
  const resetIntervalError = validateManagedKeyResetInterval(
    body.budgetResetInterval,
  )

  if (resetIntervalError) {
    return resetIntervalError
  }

  if (typeof body.disabled === 'boolean' && body.workspaceId !== undefined) {
    return disabledWorkspaceUpdateError()
  }

  if (typeof body.disabled === 'boolean') {
    const {
      getApiKeyForUser,
      resolveApiKeyIdForUser,
      setApiKeyDisabledForUser,
    } = await import('#/lib/api-keys.server')
    const existing = await getApiKeyForUser(
      authResult.userId,
      input.keyId,
      authResult.workspaceId,
    )
    const targetApiKeyId = await resolveApiKeyIdForUser(
      authResult.userId,
      input.keyId,
      authResult.workspaceId,
    )

    if (!existing || !targetApiKeyId) {
      return managedApiKeyNotFoundError()
    }

    let result: Awaited<ReturnType<typeof setApiKeyDisabledForUser>>

    try {
      result = await setApiKeyDisabledForUser(
        authResult.userId,
        targetApiKeyId,
        body.disabled,
        authResult.workspaceId,
        { actorApiKeyId: authResult.apiKeyId },
      )
    } catch (error) {
      if (isApiKeyWorkspaceNotFoundError(error)) {
        return managedApiKeyNotFoundError()
      }

      throw error
    }

    if ('error' in result) {
      return openAIError(
        result.error ?? 'API key not found.',
        404,
        'key_not_found',
      )
    }

    return Response.json({
      data: await toOpenRouterManagedApiKey({ ...existing, ...result }),
    })
  }

  const {
    getApiKeyForUser,
    resolveApiKeyIdForUser,
    updateApiKeyControlsForUser,
  } = await import('#/lib/api-keys.server')
  const existing = await getApiKeyForUser(
    authResult.userId,
    input.keyId,
    authResult.workspaceId,
  )
  const expiresAt = readOpenRouterExpiresAt(body.expiresAt)

  if (expiresAt instanceof Response) {
    return expiresAt
  }
  const workspaceId = await readManagedKeyWorkspaceIdForActor(
    authResult.userId,
    authResult.workspaceId,
    body.workspaceId,
  )

  if (workspaceId instanceof Response) {
    return workspaceId
  }

  if (!existing) {
    return managedApiKeyNotFoundError()
  }
  const targetApiKeyId = await resolveApiKeyIdForUser(
    authResult.userId,
    input.keyId,
    authResult.workspaceId,
  )

  if (!targetApiKeyId) {
    return managedApiKeyNotFoundError()
  }

  // Path-level PATCH follows OpenRouter's partial-update shape. Preserve
  // omitted controls instead of resetting budgets, model filters, or BYOK
  // inclusion flags when connected apps update only one field.
  let result: Awaited<ReturnType<typeof updateApiKeyControlsForUser>>

  try {
    result = await updateApiKeyControlsForUser(
      authResult.userId,
      targetApiKeyId,
      {
        allowedModels:
          typeof body.allowedModels === 'string'
            ? body.allowedModels
            : (existing.allowedModels ?? ''),
        budgetResetInterval:
          body.budgetResetInterval ?? existing.budgetResetInterval,
        canManageKeys: body.canManageKeys ?? existing.canManageKeys,
        expiresAt:
          body.expiresAt === undefined ? existing.expiresAt : expiresAt,
        includeByokUsageInLimits:
          body.includeByokUsageInLimits ?? existing.includeByokUsageInLimits,
        monthlyBudgetUsd:
          body.monthlyBudgetUsd ??
          (existing.monthlyBudgetMicroUsd === null
            ? undefined
            : existing.monthlyBudgetMicroUsd / 1_000_000),
        name: body.name ?? existing.name,
        requestsPerMinute: body.requestsPerMinute ?? existing.requestsPerMinute,
        tokensPerMinute: body.tokensPerMinute ?? existing.tokensPerMinute,
        workspaceId:
          workspaceId.value === undefined
            ? existing.workspaceId
            : workspaceId.value,
      },
      authResult.workspaceId,
      { actorApiKeyId: authResult.apiKeyId },
    )
  } catch (error) {
    if (isApiKeyWorkspaceNotFoundError(error)) {
      return managedApiKeyNotFoundError()
    }

    throw error
  }

  if ('error' in result) {
    return openAIError(
      result.error ?? 'API key not found.',
      404,
      'key_not_found',
    )
  }

  return Response.json({
    data: await toOpenRouterManagedApiKey({
      ...existing,
      ...result,
      disabledAt: existing.disabledAt,
    }),
  })
}

export async function handleApiKeyItemDelete(input: {
  keyId: string
  request: Request
}) {
  const authResult = await authenticateManagementRequest(input.request)

  if (authResult instanceof Response) {
    return authResult
  }

  return revokeManagedApiKey({
    actorApiKeyId: authResult.apiKeyId,
    keyId: input.keyId,
    userId: authResult.userId,
    workspaceId: authResult.workspaceId,
  })
}

async function revokeManagedApiKey(input: {
  actorApiKeyId: string
  keyId: string
  userId: string
  workspaceId: string | null
}) {
  const { getApiKeyForUser, resolveApiKeyIdForUser, revokeApiKeyForUser } =
    await import('#/lib/api-keys.server')
  const key = await getApiKeyForUser(
    input.userId,
    input.keyId,
    input.workspaceId,
  )

  if (!key) {
    return managedApiKeyNotFoundError()
  }
  const targetApiKeyId = await resolveApiKeyIdForUser(
    input.userId,
    input.keyId,
    input.workspaceId,
  )

  if (!targetApiKeyId) {
    return managedApiKeyNotFoundError()
  }

  if (targetApiKeyId === input.actorApiKeyId) {
    return openAIError(
      'A management key cannot revoke itself.',
      400,
      'cannot_revoke_current_key',
    )
  }

  // Both body-based and path-based deletes share this helper so revocation
  // policy, not-found behavior, and audit events cannot drift across aliases.
  let result: Awaited<ReturnType<typeof revokeApiKeyForUser>>

  try {
    result = await revokeApiKeyForUser(
      input.userId,
      targetApiKeyId,
      input.workspaceId,
      { actorApiKeyId: input.actorApiKeyId },
    )
  } catch (error) {
    if (isApiKeyWorkspaceNotFoundError(error)) {
      return managedApiKeyNotFoundError()
    }

    throw error
  }

  if ('error' in result) {
    return openAIError(
      result.error ?? 'API key not found.',
      404,
      'key_not_found',
    )
  }

  return Response.json(result)
}

async function readApiKeyManagementBody(request: Request) {
  const parsed = await readOpenAIJsonObjectBody<ApiKeyManagementBody>(request)

  if (!parsed.ok) {
    return parsed.response
  }

  return parsed.body
}

export function normalizeApiKeyManagementBody(body: ApiKeyManagementBody) {
  const allowedModels = Array.isArray(body.allowedModels)
    ? body.allowedModels.filter((model) => typeof model === 'string').join(',')
    : body.allowedModels

  return {
    ...body,
    allowedModels,
    budgetResetInterval: body.budgetResetInterval ?? body.limit_reset,
    expiresAt: body.expiresAt ?? body.expires_at,
    includeByokUsageInLimits:
      body.includeByokUsageInLimits ??
      body.include_byok_in_limit ??
      body.include_byok_usage_in_limits,
    monthlyBudgetUsd: body.monthlyBudgetUsd ?? body.limit,
    name:
      typeof body.name === 'string' ? body.name.trim().slice(0, 80) : body.name,
    creatorUserId: body.creator_user_id,
    workspaceId: body.workspace_id,
  }
}

export function validateManagedKeyResetInterval(input: unknown) {
  if (
    input === undefined ||
    input === 'daily' ||
    input === 'weekly' ||
    input === 'monthly'
  ) {
    return null
  }

  return openAIError(
    'limit_reset must be daily, weekly, or monthly.',
    400,
    'invalid_limit_reset',
    'invalid_request_error',
    'limit_reset',
  )
}

function readManagedKeyCreatorUserId(input: unknown) {
  if (input === undefined || input === null) {
    return { value: input }
  }

  if (typeof input !== 'string' || !input.trim() || input.trim().length > 120) {
    return openAIError(
      'creator_user_id must be a non-empty string or null.',
      400,
      'invalid_creator_user_id',
      'invalid_request_error',
      'creator_user_id',
    )
  }

  return { value: input.trim().slice(0, 120) }
}

export function parseApiKeyAuditQuery(searchParams: URLSearchParams) {
  return {
    action: readOptionalQueryString(searchParams.get('action')),
    limit: readQueryInteger(searchParams.get('limit'), 50, 1, 100),
    offset: readQueryInteger(searchParams.get('offset'), 0, 0, 100_000),
    targetApiKeyId: readOptionalQueryString(
      searchParams.get('target_api_key_id') ??
        searchParams.get('targetApiKeyId'),
    ),
  }
}

async function readManagedKeyWorkspaceId(userId: string, input: unknown) {
  if (input === undefined) {
    return { value: undefined }
  }

  if (input === null) {
    return { value: null }
  }

  if (typeof input !== 'string' || !input.trim()) {
    return openAIError(
      'workspace_id must be a non-empty string.',
      400,
      'invalid_workspace_id',
      'invalid_request_error',
      'workspace_id',
    )
  }

  const { resolveWorkspaceRoleForUser } =
    await import('#/lib/workspaces.server')
  const access = await resolveWorkspaceRoleForUser(userId, input.trim())

  if (!access) {
    return openAIError(
      'Workspace not found.',
      404,
      'workspace_not_found',
      'invalid_request_error',
      'workspace_id',
    )
  }

  return { value: access.workspaceId }
}

async function readManagedKeyWorkspaceIdForActor(
  userId: string,
  actorWorkspaceId: string | null,
  input: unknown,
) {
  if (input === undefined) {
    return { value: actorWorkspaceId }
  }

  const requested = await readManagedKeyWorkspaceId(userId, input)

  if (requested instanceof Response) {
    return requested
  }

  if (!managementWorkspaceScopeMatches(actorWorkspaceId, requested.value)) {
    return workspaceNotFoundError()
  }

  return requested
}

export function managementWorkspaceScopeMatches(
  actorWorkspaceId: string | null,
  targetWorkspaceId: string | null | undefined,
) {
  return (
    targetWorkspaceId !== undefined && actorWorkspaceId === targetWorkspaceId
  )
}

function workspaceNotFoundError() {
  return openAIError(
    'Workspace not found.',
    404,
    'workspace_not_found',
    'invalid_request_error',
    'workspace_id',
  )
}

function managedApiKeyNotFoundError() {
  return openAIError('API key not found.', 404, 'key_not_found')
}

function disabledWorkspaceUpdateError() {
  return openAIError(
    'disabled and workspace_id cannot be updated in the same request.',
    400,
    'invalid_request',
    'invalid_request_error',
    'workspace_id',
  )
}

function readOpenRouterExpiresAt(input: unknown) {
  if (input === undefined) {
    return undefined
  }

  if (input === null || input === '') {
    return null
  }

  const expiresAt = new Date(String(input))

  if (!Number.isFinite(expiresAt.getTime())) {
    return openAIError(
      'expires_at must be a valid ISO 8601 timestamp.',
      400,
      'invalid_expires_at',
      'invalid_request_error',
      'expires_at',
    )
  }

  if (expiresAt.getTime() <= Date.now()) {
    return openAIError(
      'expires_at must be in the future.',
      400,
      'invalid_expires_at',
      'invalid_request_error',
      'expires_at',
    )
  }

  return expiresAt
}

export async function toOpenRouterManagedApiKey(key: {
  allowedModels?: string | null
  budgetResetInterval?: string | null
  canManageKeys?: boolean
  createdAt?: Date | string
  creatorUserId?: string | null
  disabledAt?: string | null
  expiresAt?: Date | string | null
  hash?: string
  id: string
  includeByokUsageInLimits?: boolean
  ioLoggingId?: number | null
  keyLast4?: string
  keyPrefix?: string
  lastUsedAt?: Date | string | null
  monthlyBudgetMicroUsd?: number | null
  name?: string
  requestsPerMinute?: number | null
  tokensPerMinute?: number | null
  workspaceId?: string | null
}) {
  const { getApiKeySpendLimit, getApiKeyUsageWindows } = await import('#/lib/usage.server')
  const [usage, spendLimit] = await Promise.all([
    getApiKeyUsageWindows(key.id),
    getApiKeySpendLimit(
      key.id,
      key.monthlyBudgetMicroUsd,
      key.budgetResetInterval,
      key.includeByokUsageInLimits ?? true,
    ),
  ])
  const limit = spendLimit.budgetMicroUsd
  const remaining = spendLimit.remainingMicroUsd
  const status = getManagedKeyLifecycleStatus(key)
  // OpenRouter key APIs use `label`, `limit`, usage windows, and key hashes as
  // the migration-friendly public shape. Construct this DTO explicitly so
  // internal UUIDs, camelCase fields, and create-only plaintext never leak.
  const limitsEnvelope = createOpenRouterKeyLimitsEnvelope({
    creatorUserId: key.creatorUserId ?? null,
    disabled: Boolean(key.disabledAt),
    includeByokUsageInLimits: key.includeByokUsageInLimits ?? true,
    isFreeTier: false,
    isManagementKey: key.canManageKeys === true,
    label: key.name ?? 'Managed key',
    limitMicroUsd: limit,
    remainingMicroUsd: remaining,
    resetInterval: key.budgetResetInterval,
    usage,
  })

  return {
    ...limitsEnvelope,
    created_at: formatTimestamp(key.createdAt),
    disabled: Boolean(key.disabledAt),
    expires_at: formatTimestamp(key.expiresAt),
    hash: key.hash ?? key.id,
    io_logging_id: key.ioLoggingId ?? null,
    limit_reset: key.budgetResetInterval ?? 'monthly',
    name: key.name ?? 'Managed key',
    status,
    updated_at: formatTimestamp(key.lastUsedAt ?? key.createdAt),
    workspace_id: key.workspaceId ?? null,
  }
}

function matchesManagedKeyListFilter(
  key: {
    disabledAt?: string | null
    expiresAt?: Date | string | null
    workspaceId?: string | null
  },
  filter: {
    includeDisabled: boolean | null
    status: ManagedKeyListStatusFilter | null
    workspaceId: string | null
  },
) {
  const status = getManagedKeyLifecycleStatus(key)

  if (filter.workspaceId && key.workspaceId !== filter.workspaceId) {
    return false
  }

  if (filter.status && filter.status !== 'all') {
    return status === filter.status
  }

  if (filter.includeDisabled === false) {
    return status !== 'disabled'
  }

  return true
}

function getManagedKeyLifecycleStatus(key: {
  disabledAt?: string | null
  expiresAt?: Date | string | null
}): ManagedKeyLifecycleStatus {
  if (key.disabledAt) {
    return 'disabled'
  }

  if (isExpiredTimestamp(key.expiresAt)) {
    return 'expired'
  }

  return 'active'
}

function isExpiredTimestamp(input: Date | string | null | undefined) {
  if (!input) {
    return false
  }

  const time =
    input instanceof Date ? input.getTime() : new Date(input).getTime()
  return Number.isFinite(time) && time <= Date.now()
}

function formatTimestamp(input: Date | string | null | undefined) {
  return input instanceof Date ? input.toISOString() : (input ?? null)
}

function readManagedKeyStatusFilter(
  input: string | null,
): ManagedKeyListStatusFilter | null | Response {
  if (input === null || input.trim() === '') {
    return null
  }

  if (['active', 'disabled', 'expired', 'all'].includes(input)) {
    return input as ManagedKeyListStatusFilter
  }

  return openAIError(
    'status must be one of active, disabled, expired, or all.',
    400,
    'invalid_key_status_filter',
    'invalid_request_error',
    'status',
  )
}

function readBooleanQuery(input: string | null) {
  if (input === null || input.trim() === '') {
    return null
  }

  return ['1', 'true', 'yes'].includes(input.toLowerCase())
}

function readName(input: unknown) {
  return typeof input === 'string' && input.trim()
    ? input.trim().slice(0, 80)
    : 'Managed key'
}

function readOptionalQueryString(input: string | null) {
  const value = input?.trim()
  return value ? value.slice(0, 120) : null
}

function readQueryInteger(
  input: string | null,
  fallback: number,
  min: number,
  max: number,
) {
  if (input === null || input.trim() === '') {
    return fallback
  }

  const value = Number(input)

  if (!Number.isFinite(value)) {
    return fallback
  }

  return Math.min(max, Math.max(min, Math.trunc(value)))
}
