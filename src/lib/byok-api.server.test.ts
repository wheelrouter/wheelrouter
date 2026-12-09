import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('#/lib/api-keys.server', () => ({
  findUserIdByApiKey: vi.fn(),
}))

vi.mock('#/lib/byok.server', () => ({
  createOpenRouterByokCredentialForUser: vi.fn(),
  getOpenRouterByokCredentialForUser: vi.fn(),
  listOpenRouterByokCredentialsForUser: vi.fn(),
  revokeProviderCredentialForUser: vi.fn(),
  updateOpenRouterByokCredentialForUser: vi.fn(),
}))

vi.mock('#/lib/workspaces.server', () => ({
  ensureDefaultWorkspaceForUser: vi.fn(),
  requireWorkspaceAdminForUser: vi.fn(),
}))

const { findUserIdByApiKey } = vi.mocked(await import('#/lib/api-keys.server'))
const {
  createOpenRouterByokCredentialForUser,
  getOpenRouterByokCredentialForUser,
  listOpenRouterByokCredentialsForUser,
  revokeProviderCredentialForUser,
  updateOpenRouterByokCredentialForUser,
} = vi.mocked(await import('#/lib/byok.server'))
const { ensureDefaultWorkspaceForUser, requireWorkspaceAdminForUser } = vi.mocked(
  await import('#/lib/workspaces.server'),
)
const {
  handleOpenRouterByokCreateRequest,
  handleOpenRouterByokDeleteRequest,
  handleOpenRouterByokGetRequest,
  handleOpenRouterByokListRequest,
  handleOpenRouterByokUpdateRequest,
} = await import('#/lib/byok-api.server')

describe('OpenRouter BYOK compatibility API', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    ensureDefaultWorkspaceForUser.mockResolvedValue({
      id: 'workspace_default',
    } as Awaited<ReturnType<typeof ensureDefaultWorkspaceForUser>>)
    requireWorkspaceAdminForUser.mockResolvedValue({
      role: 'owner',
      workspaceId: 'workspace_123',
    })
  })

  it('requires a management key before listing encrypted provider credentials', async () => {
    findUserIdByApiKey.mockResolvedValue({
      allowedModels: [],
      apiKeyHash: 'hash_regular',
      apiKeyId: 'key_123',
      apiKeyName: 'Regular key',
      creatorUserId: 'user_123',
      budgetResetInterval: 'monthly',
      canManageKeys: false,
      expiresAt: null,
      includeByokUsageInLimits: true,
      lastUsedAt: null,
      monthlyBudgetMicroUsd: null,
      requestsPerMinute: 1000,
      userId: 'user_123',
      workspaceId: null,
    })

    const response = await handleOpenRouterByokListRequest(
      new Request('https://gateway.example/byok', {
        headers: { authorization: 'Bearer sk-agw_regular' },
      }),
    )
    const body = await response.json()

    expect(response.status).toBe(403)
    expect(body.error.code).toBe('management_permission_required')
    expect(listOpenRouterByokCredentialsForUser).not.toHaveBeenCalled()
  })

  it('lists BYOK credentials using the OpenRouter list envelope', async () => {
    mockManagementKey()
    listOpenRouterByokCredentialsForUser.mockResolvedValue({
      data: [
        {
          allowed_api_key_hashes: null,
          allowed_models: null,
          allowed_user_ids: null,
          created_at: '2026-05-27T00:00:00.000Z',
          disabled: false,
          id: 'cred_123',
          is_fallback: false,
          label: 'sk-proj...1234',
          name: 'OpenAI production',
          provider: 'openai',
          sort_order: 0,
          workspace_id: 'workspace_123',
        },
      ],
      has_more: false,
      limit: 50,
      offset: 0,
      total_count: 1,
    })

    const response = await handleOpenRouterByokListRequest(
      new Request(
        'https://gateway.example/byok?provider=openai&workspace_id=workspace_123',
        {
          headers: { authorization: 'Bearer sk-agw_management' },
        },
      ),
    )
    const body = await response.json()

    expect(response.status).toBe(200)
    expect(body.total_count).toBe(1)
    expect(body.data[0]).toMatchObject({
      id: 'cred_123',
      label: 'sk-proj...1234',
      provider: 'openai',
    })
    expect(listOpenRouterByokCredentialsForUser).toHaveBeenCalledWith(
      'user_123',
      { provider: 'openai', workspaceId: 'workspace_123' },
    )
    expect(requireWorkspaceAdminForUser).toHaveBeenCalledWith(
      'user_123',
      'workspace_123',
    )
    expect(ensureDefaultWorkspaceForUser).not.toHaveBeenCalled()
  })

  it('defaults BYOK lists to the account default workspace', async () => {
    mockManagementKey()
    listOpenRouterByokCredentialsForUser.mockResolvedValue({
      data: [],
      has_more: false,
      limit: 50,
      offset: 0,
      total_count: 0,
    })

    const response = await handleOpenRouterByokListRequest(
      new Request('https://gateway.example/byok', {
        headers: { authorization: 'Bearer sk-agw_management' },
      }),
    )

    expect(response.status).toBe(200)
    expect(ensureDefaultWorkspaceForUser).toHaveBeenCalledWith('user_123')
    expect(listOpenRouterByokCredentialsForUser).toHaveBeenCalledWith(
      'user_123',
      { workspaceId: 'workspace_default' },
    )
  })

  it('creates BYOK credentials from the OpenRouter key field', async () => {
    mockManagementKey()
    createOpenRouterByokCredentialForUser.mockResolvedValue({
      data: {
        allowed_api_key_hashes: null,
        allowed_models: null,
        allowed_user_ids: null,
        created_at: '2026-05-27T00:00:00.000Z',
        disabled: false,
        id: 'cred_456',
        is_fallback: false,
        label: 'sk-proj...9876',
        name: 'OpenAI BYOK',
        provider: 'openai',
        sort_order: 0,
        workspace_id: 'workspace_default',
      },
    })

    const response = await handleOpenRouterByokCreateRequest(
      new Request('https://gateway.example/byok', {
        method: 'POST',
        headers: {
          authorization: 'Bearer sk-agw_management',
          'content-type': 'application/json',
        },
        body: JSON.stringify({
          key: 'sk-proj-real-provider-key',
          name: 'OpenAI BYOK',
          provider: 'openai',
        }),
      }),
    )
    const body = await response.json()

    expect(response.status).toBe(201)
    expect(createOpenRouterByokCredentialForUser).toHaveBeenCalledWith('user_123', {
      key: 'sk-proj-real-provider-key',
      name: 'OpenAI BYOK',
      provider: 'openai',
      workspace_id: 'workspace_default',
    })
    expect(body.data.id).toBe('cred_456')
  })

  it('returns an OpenRouter-shaped 400 for invalid policy input', async () => {
    mockManagementKey()
    createOpenRouterByokCredentialForUser.mockResolvedValue({
      error:
        'allowed_models must be an array of non-empty strings or null.',
    })

    const response = await handleOpenRouterByokCreateRequest(
      new Request('https://gateway.example/byok', {
        method: 'POST',
        headers: {
          authorization: 'Bearer sk-agw_management',
          'content-type': 'application/json',
        },
        body: JSON.stringify({
          allowed_models: 'openai/gpt-4.1-mini',
          key: 'sk-proj-real-provider-key',
          provider: 'openai',
        }),
      }),
    )
    const body = await response.json()

    expect(response.status).toBe(400)
    expect(body.error).toMatchObject({
      code: 'provider_credential_invalid',
      message:
        'allowed_models must be an array of non-empty strings or null.',
      type: 'invalid_request_error',
    })
  })

  it('gets and deletes BYOK credentials by id', async () => {
    mockManagementKey()
    getOpenRouterByokCredentialForUser.mockResolvedValue({
      data: {
        allowed_api_key_hashes: null,
        allowed_models: null,
        allowed_user_ids: null,
        created_at: '2026-05-27T00:00:00.000Z',
        disabled: false,
        id: 'cred_789',
        is_fallback: false,
        label: 'sk...7890',
        name: 'Anthropic BYOK',
        provider: 'anthropic',
        sort_order: 0,
        workspace_id: null,
      },
    })
    revokeProviderCredentialForUser.mockResolvedValue({ deleted: true })

    const getResponse = await handleOpenRouterByokGetRequest(
      new Request('https://gateway.example/byok/cred_789', {
        headers: { authorization: 'Bearer sk-agw_management' },
      }),
      'cred_789',
    )
    const deleteResponse = await handleOpenRouterByokDeleteRequest(
      new Request('https://gateway.example/byok/cred_789', {
        method: 'DELETE',
        headers: { authorization: 'Bearer sk-agw_management' },
      }),
      'cred_789',
    )

    await expect(getResponse.json()).resolves.toMatchObject({
      data: { id: 'cred_789', provider: 'anthropic' },
    })
    await expect(deleteResponse.json()).resolves.toEqual({ deleted: true })
  })

  it('returns 404 when deleting a missing BYOK credential', async () => {
    mockManagementKey()
    revokeProviderCredentialForUser.mockResolvedValue(null)

    const response = await handleOpenRouterByokDeleteRequest(
      new Request('https://gateway.example/byok/cred_missing', {
        method: 'DELETE',
        headers: { authorization: 'Bearer sk-agw_management' },
      }),
      'cred_missing',
    )
    const body = await response.json()

    expect(response.status).toBe(404)
    expect(body.error.code).toBe('byok_credential_not_found')
  })

  it('updates BYOK policy fields and key material through the OpenRouter PATCH shape', async () => {
    mockManagementKey()
    updateOpenRouterByokCredentialForUser.mockResolvedValue({
      data: {
        allowed_api_key_hashes: null,
        allowed_models: ['openai/gpt-4.1-mini'],
        allowed_user_ids: ['user_123'],
        created_at: '2026-05-27T00:00:00.000Z',
        disabled: true,
        id: 'cred_patch',
        is_fallback: true,
        label: 'sk-new...4321',
        name: 'Updated OpenAI BYOK',
        provider: 'openai',
        sort_order: 0,
        workspace_id: null,
      },
    })

    const response = await handleOpenRouterByokUpdateRequest(
      new Request('https://gateway.example/byok/cred_patch', {
        method: 'PATCH',
        headers: {
          authorization: 'Bearer sk-agw_management',
          'content-type': 'application/json',
        },
        body: JSON.stringify({
          allowed_models: ['openai/gpt-4.1-mini'],
          allowed_user_ids: ['user_123'],
          disabled: true,
          is_fallback: true,
          key: 'sk-new-provider-key-4321',
          name: 'Updated OpenAI BYOK',
        }),
      }),
      'cred_patch',
    )
    const body = await response.json()

    expect(response.status).toBe(200)
    expect(updateOpenRouterByokCredentialForUser).toHaveBeenCalledWith(
      'user_123',
      'cred_patch',
      {
        allowed_models: ['openai/gpt-4.1-mini'],
        allowed_user_ids: ['user_123'],
        disabled: true,
        is_fallback: true,
        key: 'sk-new-provider-key-4321',
        name: 'Updated OpenAI BYOK',
      },
    )
    expect(body.data).toMatchObject({
      allowed_models: ['openai/gpt-4.1-mini'],
      disabled: true,
      is_fallback: true,
      label: 'sk-new...4321',
    })
  })
})

function mockManagementKey() {
  findUserIdByApiKey.mockResolvedValue({
    allowedModels: [],
    apiKeyHash: 'hash_management',
    apiKeyId: 'key_123',
    apiKeyName: 'Management key',
    creatorUserId: 'user_123',
    budgetResetInterval: 'monthly',
    canManageKeys: true,
    expiresAt: null,
    includeByokUsageInLimits: true,
    lastUsedAt: null,
    monthlyBudgetMicroUsd: null,
    requestsPerMinute: 1000,
    userId: 'user_123',
    workspaceId: null,
  })
}
