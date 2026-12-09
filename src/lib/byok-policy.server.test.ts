import { beforeEach, describe, expect, it, vi } from 'vitest'

const script: {
  selectResults: Array<Array<Record<string, unknown>>>
  updateResults: Array<Array<Record<string, unknown>>>
  updateValues: Array<Record<string, unknown>>
} = {
  selectResults: [],
  updateResults: [],
  updateValues: [],
}

function makeChain(getResult: () => unknown) {
  const chain: Record<string, unknown> = {}
  const passthrough = () => chain

  for (const method of ['from', 'where', 'for']) {
    chain[method] = passthrough
  }

  for (const method of ['limit', 'orderBy', 'returning']) {
    chain[method] = () => Promise.resolve(getResult())
  }
  chain.set = (value: Record<string, unknown>) => {
    script.updateValues.push(value)
    return chain
  }

  return chain
}

const db = {
  transaction: vi.fn(async (callback: (executor: unknown) => unknown) => callback(db)),
  insert: vi.fn(() => makeChain(() => [])),
  select: vi.fn(() =>
    makeChain(() => script.selectResults.shift() ?? []),
  ),
  update: vi.fn(() =>
    makeChain(() => script.updateResults.shift() ?? []),
  ),
}

vi.mock('#/db', () => ({ db }))
vi.mock('#/db/schema', () => ({
  providerCredential: new Proxy({}, { get: (_target, key) => String(key) }),
  workspace: new Proxy({}, { get: (_target, key) => String(key) }),
  workspaceMember: new Proxy({}, { get: (_target, key) => String(key) }),
}))
vi.mock('#/lib/session.server', () => ({ readCurrentSession: vi.fn() }))

const {
  createProviderCredentialForUser,
  findByokCredentialForRoute,
  updateOpenRouterByokCredentialForUser,
} = await import('#/lib/byok.server')

beforeEach(() => {
  vi.clearAllMocks()
  script.selectResults = []
  script.updateResults = []
  script.updateValues = []
})

describe('BYOK policy persistence', () => {
  it('accepts Moonshot AI as a BYOK provider', async () => {
    const result = await createProviderCredentialForUser('user-1', {
      provider: 'moonshotai',
    })

    expect(result).toEqual({ error: 'Provider key is required.' })
    expect(db.insert).not.toHaveBeenCalled()
  })

  it.each([
    ['allowedModels', 'openai/gpt-4.1-mini'],
    ['allowedUserIds', ['user-1', 42]],
    ['allowedApiKeyHashes', ['hash-1', '   ']],
  ] as const)('rejects invalid %s before writing', async (field, value) => {
    const result = await createProviderCredentialForUser('user-1', {
      [field]: value,
      provider: 'openai',
      providerKey: 'sk-provider-key',
    })

    expect(result).toHaveProperty('error')
    expect(db.insert).not.toHaveBeenCalled()
  })

  it('does not clear omitted allowlists during an OpenRouter PATCH', async () => {
    const existing = {
      allowedApiKeyHashes: '["hash-1"]',
      allowedModels: '["openai/gpt-4.1-mini"]',
      allowedUserIds: '["user-1"]',
      createdAt: new Date('2026-07-14T00:00:00.000Z'),
      disabledAt: null,
      id: 'credential-1',
      isFallback: false,
      keyLast4: '1234',
      keyPrefix: 'sk-',
      lastUsedAt: null,
      name: 'Original',
      provider: 'openai',
      sortOrder: 0,
      workspaceId: null,
    }
    script.selectResults.push([existing])
    script.updateResults.push([{ ...existing, name: 'Renamed' }])

    await updateOpenRouterByokCredentialForUser('user-1', 'credential-1', {
      name: 'Renamed',
    })

    expect(script.updateValues).toEqual([{ name: 'Renamed' }])
  })

  it('does not reset an omitted name during an OpenRouter PATCH', async () => {
    const existing = {
      allowedApiKeyHashes: '["hash-1"]',
      allowedModels: '["openai/gpt-4.1-mini"]',
      allowedUserIds: '["user-1"]',
      createdAt: new Date('2026-07-14T00:00:00.000Z'),
      disabledAt: null,
      id: 'credential-1',
      isFallback: false,
      keyLast4: '1234',
      keyPrefix: 'sk-',
      lastUsedAt: null,
      name: 'Original',
      provider: 'openai',
      sortOrder: 0,
      workspaceId: null,
    }
    script.selectResults.push([existing])
    script.updateResults.push([
      { ...existing, disabledAt: new Date('2026-07-14T00:01:00.000Z') },
    ])

    await updateOpenRouterByokCredentialForUser('user-1', 'credential-1', {
      disabled: true,
    })

    expect(script.updateValues).toHaveLength(1)
    expect(script.updateValues[0]).toEqual({
      disabledAt: expect.any(Date),
    })
  })

  it('rejects an invalid policy update without writing', async () => {
    const existing = {
      allowedApiKeyHashes: null,
      allowedModels: null,
      allowedUserIds: null,
      createdAt: new Date('2026-07-14T00:00:00.000Z'),
      disabledAt: null,
      id: 'credential-1',
      isFallback: false,
      keyLast4: '1234',
      keyPrefix: 'sk-',
      lastUsedAt: null,
      name: 'Original',
      provider: 'openai',
      sortOrder: 0,
      workspaceId: null,
    }
    script.selectResults.push([existing])

    const result = await updateOpenRouterByokCredentialForUser(
      'user-1',
      'credential-1',
      { allowed_models: ['openai/gpt-4.1-mini', 42] },
    )

    expect(result).toEqual({
      error:
        'allowed_models must be an array of non-empty strings or null.',
    })
    expect(db.update).not.toHaveBeenCalled()
  })

  it('never selects a credential from another workspace', async () => {
    script.selectResults.push([
      {
        allowedApiKeyHashes: null,
        allowedModels: null,
        allowedUserIds: null,
        encryptedKey: 'must-not-be-decrypted',
        encryptionIv: 'must-not-be-decrypted',
        encryptionTag: 'must-not-be-decrypted',
        id: 'credential-workspace-b',
        isFallback: false,
        keyLast4: '0002',
        keyPrefix: 'sk-',
        sortOrder: 0,
        workspaceId: 'workspace-b',
      },
      {
        allowedApiKeyHashes: null,
        allowedModels: '[]',
        allowedUserIds: null,
        encryptedKey: 'not-read-when-policy-denies',
        encryptionIv: 'not-read-when-policy-denies',
        encryptionTag: 'not-read-when-policy-denies',
        id: 'credential-workspace-a',
        isFallback: false,
        keyLast4: '0001',
        keyPrefix: 'sk-',
        sortOrder: 1,
        workspaceId: 'workspace-a',
      },
    ])

    await expect(
      findByokCredentialForRoute({
        modelId: 'openai/gpt-4.1-mini',
        provider: 'openai',
        userId: 'user-1',
        workspaceId: 'workspace-a',
      }),
    ).resolves.toBeNull()
  })

  it('treats a persisted empty model allowlist as deny-all', async () => {
    script.selectResults.push([
      {
        allowedApiKeyHashes: null,
        allowedModels: '[]',
        allowedUserIds: null,
        encryptedKey: 'not-read-when-policy-denies',
        encryptionIv: 'not-read-when-policy-denies',
        encryptionTag: 'not-read-when-policy-denies',
        id: 'credential-1',
        isFallback: false,
        keyLast4: '1234',
        keyPrefix: 'sk-',
        sortOrder: 0,
      },
    ])

    await expect(
      findByokCredentialForRoute({
        modelId: 'openai/gpt-4.1-mini',
        provider: 'openai',
        userId: 'user-1',
        workspaceId: null,
      }),
    ).resolves.toBeNull()
  })

  it.each([
    'not-json',
    '{"model":"openai/gpt-4.1-mini"}',
    '["openai/gpt-4.1-mini",42]',
    '["openai/gpt-4.1-mini","   "]',
  ])(
    'fails closed for malformed persisted model policy %s',
    async (allowedModels) => {
      script.selectResults.push([
        {
          allowedApiKeyHashes: null,
          allowedModels,
          allowedUserIds: null,
          encryptedKey: 'not-read-when-policy-denies',
          encryptionIv: 'not-read-when-policy-denies',
          encryptionTag: 'not-read-when-policy-denies',
          id: 'credential-1',
          isFallback: false,
          keyLast4: '1234',
          keyPrefix: 'sk-',
          sortOrder: 0,
        },
      ])

      await expect(
        findByokCredentialForRoute({
          modelId: 'openai/gpt-4.1-mini',
          provider: 'openai',
          userId: 'user-1',
          workspaceId: null,
        }),
      ).resolves.toBeNull()
    },
  )
})
