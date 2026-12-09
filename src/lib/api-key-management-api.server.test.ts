import { beforeEach, describe, expect, it, vi } from 'vitest'

import {
  authorizeKeyManagementResult,
  handleApiKeyItemDelete,
  handleApiKeyItemPatch,
  handleApiKeysCollectionDelete,
  managementWorkspaceScopeMatches,
  normalizeApiKeyManagementBody,
  parseApiKeyAuditQuery,
  toOpenRouterManagedApiKey,
  validateManagedKeyResetInterval,
  handleApiKeysCollectionPatch,
  handleApiKeysCollectionPost,
} from '#/lib/api-key-management-api.server'
import { ApiKeyWorkspaceNotFoundError } from '#/lib/api-key-errors'

import { getApiKeySpendLimit, getApiKeyUsageWindows } from '#/lib/usage.server'

const managementApiMocks = vi.hoisted(() => ({
  authenticateApiRequest: vi.fn(),
  createApiKeyForUser: vi.fn(),
  getApiKeyForUser: vi.fn(),
  logApiKeyAuditEvent: vi.fn(),
  resolveApiKeyIdForUser: vi.fn(),
  revokeApiKeyForUser: vi.fn(),
  setApiKeyDisabledForUser: vi.fn(),
  updateApiKeyControlsForUser: vi.fn(),
}))

vi.mock('#/lib/openai-compatible', async (importOriginal) => ({
  ...(await importOriginal<typeof import('#/lib/openai-compatible')>()),
  authenticateApiRequest: managementApiMocks.authenticateApiRequest,
}))

vi.mock('#/lib/api-keys.server', async (importOriginal) => ({
  ...(await importOriginal<typeof import('#/lib/api-keys.server')>()),
  createApiKeyForUser: managementApiMocks.createApiKeyForUser,
  getApiKeyForUser: managementApiMocks.getApiKeyForUser,
  logApiKeyAuditEvent: managementApiMocks.logApiKeyAuditEvent,
  resolveApiKeyIdForUser: managementApiMocks.resolveApiKeyIdForUser,
  revokeApiKeyForUser: managementApiMocks.revokeApiKeyForUser,
  setApiKeyDisabledForUser: managementApiMocks.setApiKeyDisabledForUser,
  updateApiKeyControlsForUser: managementApiMocks.updateApiKeyControlsForUser,
}))

vi.mock('#/lib/usage.server', () => ({
  getApiKeySpendLimit: vi.fn(async () => ({ allowed: true, budgetMicroUsd: null, costMicroUsd30d: 0, remainingMicroUsd: null, resetInterval: 'monthly', unknownCostRequests: 0 })),
  getApiKeyUsageWindows: vi.fn(async () => ({
    all_time: { byokCostMicroUsd: 0, costMicroUsd: 0 },
    daily: { byokCostMicroUsd: 0, costMicroUsd: 0 },
    monthly: { byokCostMicroUsd: 0, costMicroUsd: 0 },
    weekly: { byokCostMicroUsd: 0, costMicroUsd: 0 },
  })),
}))

const managedKey = {
  allowedModels: '',
  budgetResetInterval: 'monthly',
  canManageKeys: false,
  createdAt: new Date('2026-09-26T00:00:00.000Z'),
  creatorUserId: 'user_1',
  disabledAt: null,
  expiresAt: null,
  hash: 'managed_hash',
  id: 'key_internal',
  includeByokUsageInLimits: true,
  ioLoggingId: 7,
  monthlyBudgetMicroUsd: null,
  name: 'Managed key',
  plaintextKey: 'sk-agw_test_fixture',
  requestsPerMinute: null,
  tokensPerMinute: null,
  userId: 'user_1',
  workspaceId: null,
}

function managementRequest(method: 'DELETE' | 'PATCH' | 'POST', body: object) {
  return new Request('http://localhost/api/v1/keys', {
    body: JSON.stringify(body),
    headers: { authorization: 'Bearer fixture', 'content-type': 'application/json' },
    method,
  })
}

describe('Management API atomic audit delegation', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    managementApiMocks.authenticateApiRequest.mockResolvedValue({
      apiKeyId: 'management_actor',
      canManageKeys: true,
      userId: 'user_1',
      workspaceId: null,
    })
    managementApiMocks.createApiKeyForUser.mockResolvedValue(managedKey)
    managementApiMocks.getApiKeyForUser.mockResolvedValue(managedKey)
    managementApiMocks.resolveApiKeyIdForUser.mockResolvedValue(
      managedKey.id,
    )
    managementApiMocks.revokeApiKeyForUser.mockResolvedValue({ deleted: true })
    managementApiMocks.setApiKeyDisabledForUser.mockResolvedValue({
      disabledAt: new Date('2026-09-26T01:00:00.000Z'),
      id: managedKey.id,
    })
    managementApiMocks.updateApiKeyControlsForUser.mockResolvedValue({
      ...managedKey,
      name: 'Updated key',
    })
  })

  it('delegates create audit to the atomic create operation', async () => {
    const response = await handleApiKeysCollectionPost(
      managementRequest('POST', { name: 'Managed key' }),
    )

    expect(response.status).toBe(201)
    expect(managementApiMocks.createApiKeyForUser).toHaveBeenCalledWith(
      'user_1',
      expect.objectContaining({ name: 'Managed key' }),
      { actorApiKeyId: 'management_actor' },
    )
    expect(managementApiMocks.logApiKeyAuditEvent).not.toHaveBeenCalled()
  })

  it.each([
    ['collection', () => handleApiKeysCollectionPatch(
      managementRequest('PATCH', { id: managedKey.hash, name: 'Updated key' }),
    )],
    ['item', () => handleApiKeyItemPatch({
      keyId: managedKey.hash,
      request: managementRequest('PATCH', { name: 'Updated key' }),
    })],
  ])('delegates %s update audit to the atomic update operation', async (_route, invoke) => {
    const response = await invoke()

    expect(response.status).toBe(200)
    expect(managementApiMocks.updateApiKeyControlsForUser).toHaveBeenCalledWith(
      'user_1',
      managedKey.id,
      expect.objectContaining({ name: 'Updated key' }),
      null,
      { actorApiKeyId: 'management_actor' },
    )
    expect(managementApiMocks.logApiKeyAuditEvent).not.toHaveBeenCalled()
  })

  it.each([
    ['collection', () => handleApiKeysCollectionPatch(
      managementRequest('PATCH', { disabled: true, id: managedKey.hash }),
    )],
    ['item', () => handleApiKeyItemPatch({
      keyId: managedKey.hash,
      request: managementRequest('PATCH', { disabled: true }),
    })],
  ])('delegates %s disable audit to the atomic disable operation', async (_route, invoke) => {
    const response = await invoke()

    expect(response.status).toBe(200)
    expect(managementApiMocks.setApiKeyDisabledForUser).toHaveBeenCalledWith(
      'user_1',
      managedKey.id,
      true,
      null,
      { actorApiKeyId: 'management_actor' },
    )
    expect(managementApiMocks.logApiKeyAuditEvent).not.toHaveBeenCalled()
  })

  const aliases = [
    {
      invoke: (body: object) => handleApiKeysCollectionPatch(
        managementRequest('PATCH', { id: managedKey.hash, ...body }),
      ),
      label: 'collection full PATCH',
      mutation: managementApiMocks.updateApiKeyControlsForUser,
      mutationBody: { name: 'Updated key' },
    },
    {
      invoke: (body: object) => handleApiKeyItemPatch({
        keyId: managedKey.hash,
        request: managementRequest('PATCH', body),
      }),
      label: 'item full PATCH',
      mutation: managementApiMocks.updateApiKeyControlsForUser,
      mutationBody: { name: 'Updated key' },
    },
    {
      invoke: (body: object) => handleApiKeysCollectionPatch(
        managementRequest('PATCH', {
          disabled: true,
          id: managedKey.hash,
          ...body,
        }),
      ),
      label: 'collection disable PATCH',
      mutation: managementApiMocks.setApiKeyDisabledForUser,
      mutationBody: { disabled: true },
    },
    {
      invoke: (body: object) => handleApiKeyItemPatch({
        keyId: managedKey.hash,
        request: managementRequest('PATCH', { disabled: true, ...body }),
      }),
      label: 'item disable PATCH',
      mutation: managementApiMocks.setApiKeyDisabledForUser,
      mutationBody: { disabled: true },
    },
    {
      invoke: () => handleApiKeysCollectionDelete(
        managementRequest('DELETE', { id: managedKey.hash }),
      ),
      label: 'collection DELETE',
      mutation: managementApiMocks.revokeApiKeyForUser,
      mutationBody: {},
    },
    {
      invoke: () => handleApiKeyItemDelete({
        keyId: managedKey.hash,
        request: managementRequest('DELETE', {}),
      }),
      label: 'item DELETE',
      mutation: managementApiMocks.revokeApiKeyForUser,
      mutationBody: {},
    },
  ]

  async function expectKeyNotFound(response: Response) {
    expect(response.status).toBe(404)
    await expect(response.json()).resolves.toEqual({
      error: {
        code: 'key_not_found',
        message: 'API key not found.',
        param: null,
        type: 'invalid_request_error',
      },
    })
  }

  it.each(aliases)(
    '$label returns the same key_not_found response for a missing key without mutation or audit',
    async ({ invoke, mutation }) => {
      managementApiMocks.getApiKeyForUser.mockResolvedValue(null)

      await expectKeyNotFound(await invoke({}))

      expect(mutation).not.toHaveBeenCalled()
      expect(managementApiMocks.logApiKeyAuditEvent).not.toHaveBeenCalled()
    },
  )

  it.each(aliases)(
    '$label returns the same key_not_found response for a wrong-scope key without mutation or audit',
    async ({ invoke, mutation }) => {
      managementApiMocks.resolveApiKeyIdForUser.mockResolvedValue(null)

      await expectKeyNotFound(await invoke({}))

      expect(mutation).not.toHaveBeenCalled()
      expect(managementApiMocks.logApiKeyAuditEvent).not.toHaveBeenCalled()
    },
  )

  it.each(aliases)(
    '$label converts workspace authorization denial to key_not_found without a successful audit side effect',
    async ({ invoke, mutation, mutationBody }) => {
      mutation.mockRejectedValue(new ApiKeyWorkspaceNotFoundError())

      await expectKeyNotFound(await invoke(mutationBody))

      expect(managementApiMocks.logApiKeyAuditEvent).not.toHaveBeenCalled()
    },
  )

  it.each(aliases)(
    '$label continues to reject unrelated mutation errors',
    async ({ invoke, mutation, mutationBody }) => {
      const error = new Error('database unavailable')
      mutation.mockRejectedValue(error)

      await expect(invoke(mutationBody)).rejects.toBe(error)
      expect(managementApiMocks.logApiKeyAuditEvent).not.toHaveBeenCalled()
    },
  )

  it.each([
    ['collection', () => handleApiKeysCollectionDelete(
      managementRequest('DELETE', { id: managedKey.hash }),
    )],
    ['item', () => handleApiKeyItemDelete({
      keyId: managedKey.hash,
      request: managementRequest('DELETE', {}),
    })],
  ])('preserves the %s DELETE self-revoke response', async (_route, invoke) => {
    managementApiMocks.resolveApiKeyIdForUser.mockResolvedValue(
      'management_actor',
    )

    const response = await invoke()

    expect(response.status).toBe(400)
    await expect(response.json()).resolves.toMatchObject({
      error: { code: 'cannot_revoke_current_key' },
    })
    expect(managementApiMocks.revokeApiKeyForUser).not.toHaveBeenCalled()
    expect(managementApiMocks.logApiKeyAuditEvent).not.toHaveBeenCalled()
  })
})

describe('toOpenRouterManagedApiKey', () => {
  it('exposes the logging id without leaking internal or plaintext fields', async () => {
    const data = await toOpenRouterManagedApiKey({
      canManageKeys: true,
      createdAt: new Date('2026-07-13T00:00:00.000Z'),
      creatorUserId: 'user_2',
      hash: 'public_hash',
      id: 'internal_uuid',
      ioLoggingId: 42,
      name: 'Production key',
      plaintextKey: 'sk-agw_secret',
      workspaceId: 'workspace_123',
    } as Parameters<typeof toOpenRouterManagedApiKey>[0] & {
      plaintextKey: string
    })

    expect(data).toMatchObject({
      hash: 'public_hash',
      io_logging_id: 42,
      is_management_key: true,
      is_provisioning_key: true,
      creator_user_id: 'user_2',
      name: 'Production key',
      workspace_id: 'workspace_123',
    })
    expect(data).not.toHaveProperty('id')
    expect(data).not.toHaveProperty('ioLoggingId')
    expect(data).not.toHaveProperty('plaintextKey')
  })
})

describe('authorizeKeyManagementResult', () => {
  it('authorizes a provisioning key (OpenRouter parity)', () => {
    const authResult = {
      apiKeyId: 'key_prov',
      userId: 'owner_1',
      canManageKeys: false,
      isProvisioningKey: true,
    }

    expect(authorizeKeyManagementResult(authResult)).toBe(authResult)
  })

  it('authorizes a legacy management-capable key', () => {
    const authResult = {
      apiKeyId: 'key_mgmt',
      userId: 'owner_1',
      canManageKeys: true,
      isProvisioningKey: false,
    }

    expect(authorizeKeyManagementResult(authResult)).toBe(authResult)
  })

  it('rejects a normal (non-provisioning) key with 403', async () => {
    const result = authorizeKeyManagementResult({
      apiKeyId: 'key_normal',
      userId: 'owner_1',
      canManageKeys: false,
      isProvisioningKey: false,
    })

    expect(result).toBeInstanceOf(Response)
    const response = result as Response
    expect(response.status).toBe(403)
    const body = await response.json()
    expect(body.error.type).toBe('permission_error')
    expect(body.error.code).toBe('management_permission_required')
  })

  it('preserves the owner userId so authorization cannot widen scope', () => {
    const authResult = {
      apiKeyId: 'key_prov',
      userId: 'owner_1',
      canManageKeys: false,
      isProvisioningKey: true,
    }

    const authorized = authorizeKeyManagementResult(authResult)
    expect(authorized).not.toBeInstanceOf(Response)
    // Downstream CRUD helpers are scoped by this userId; a provisioning key for
    // owner_1 can never resolve or mutate keys owned by owner_2.
    expect((authorized as typeof authResult).userId).toBe('owner_1')
  })
})

describe('normalizeApiKeyManagementBody', () => {
  it('normalizes OpenRouter-style key update fields to internal controls', () => {
    const body = normalizeApiKeyManagementBody({
      allowedModels: ['openai/gpt-4.1-mini', 'gemini/latest'],
      creator_user_id: ' user_2 ',
      include_byok_in_limit: false,
      expires_at: '2026-12-31T00:00:00.000Z',
      limit: 25,
      limit_reset: 'monthly',
      name: '  Production key  ',
      requestsPerMinute: 60,
    })

    expect(body.allowedModels).toBe('openai/gpt-4.1-mini,gemini/latest')
    expect(body.creatorUserId).toBe(' user_2 ')
    expect(body.includeByokUsageInLimits).toBe(false)
    expect(body.monthlyBudgetUsd).toBe(25)
    expect(body.budgetResetInterval).toBe('monthly')
    expect(body.expiresAt).toBe('2026-12-31T00:00:00.000Z')
    expect(body.name).toBe('Production key')
    expect(body.requestsPerMinute).toBe(60)
  })
})

describe('validateManagedKeyResetInterval', () => {
  it.each(['daily', 'weekly', 'monthly', undefined])(
    'accepts the documented reset interval %s',
    (interval) => {
      expect(validateManagedKeyResetInterval(interval)).toBeNull()
    },
  )

  it.each(['hourly', '', null, 30])(
    'rejects unsupported reset interval %s instead of silently using monthly',
    async (interval) => {
      const response = validateManagedKeyResetInterval(interval)
      expect(response).toBeInstanceOf(Response)
      expect(response?.status).toBe(400)
      await expect(response?.json()).resolves.toMatchObject({
        error: {
          code: 'invalid_limit_reset',
          param: 'limit_reset',
        },
      })
    },
  )
})

describe('management workspace scope', () => {
  it('permits only the exact personal or workspace scope', () => {
    expect(managementWorkspaceScopeMatches(null, null)).toBe(true)
    expect(managementWorkspaceScopeMatches('workspace-a', 'workspace-a')).toBe(true)
    expect(managementWorkspaceScopeMatches('workspace-a', 'workspace-b')).toBe(false)
    expect(managementWorkspaceScopeMatches('workspace-a', null)).toBe(false)
    expect(managementWorkspaceScopeMatches(null, 'workspace-a')).toBe(false)
    expect(managementWorkspaceScopeMatches('workspace-a', undefined)).toBe(false)
  })
})

describe('parseApiKeyAuditQuery', () => {
  it('clamps pagination and accepts OpenRouter-style audit filters', () => {
    const query = parseApiKeyAuditQuery(
      new URLSearchParams({
        action: ' update ',
        limit: '250',
        offset: '-10',
        target_api_key_id: 'key_123',
      }),
    )

    expect(query).toEqual({
      action: 'update',
      limit: 100,
      offset: 0,
      targetApiKeyId: 'key_123',
    })
  })

  it('falls back on invalid pagination without throwing', () => {
    const query = parseApiKeyAuditQuery(
      new URLSearchParams({
        limit: 'many',
        offset: 'later',
        targetApiKeyId: 'key_hash',
      }),
    )

    expect(query).toEqual({
      action: null,
      limit: 50,
      offset: 0,
      targetApiKeyId: 'key_hash',
    })
  })
})

it('uses the canonical scoped budget result when costs are unknown', async () => {
  const unknown = { byokCostMicroUsd: 0, costMicroUsd: 0, unknownCostRequests: 1, unknownByokCostRequests: 1, errors: 0, requests: 1, tokens: 0 }
  vi.mocked(getApiKeyUsageWindows).mockResolvedValueOnce({ all_time: unknown, daily: unknown, monthly: unknown, weekly: unknown })
  vi.mocked(getApiKeySpendLimit).mockResolvedValueOnce({ allowed: false, budgetMicroUsd: 100, costMicroUsd30d: 0, remainingMicroUsd: 0, resetInterval: 'weekly', unknownCostRequests: 1 })
  const row = await toOpenRouterManagedApiKey({ id: 'key', monthlyBudgetMicroUsd: 100, budgetResetInterval: 'weekly', includeByokUsageInLimits: true })
  expect(row).toMatchObject({ usage: null, limit_remaining_micro_usd: 0, limit_exhausted: true })
  expect(getApiKeySpendLimit).toHaveBeenLastCalledWith('key', 100, 'weekly', true)
})
