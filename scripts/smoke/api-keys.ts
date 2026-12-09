import {
  createSmokeScopedApiKey,
  deleteSmokeApiKey,
  withSmokeScopedApiKey,
} from './control-plane.ts'
import {
  assert,
  baseUrl,
  expectOpenAIError,
  expectOpenAIJsonError,
  expectStatus,
} from './http.ts'

export async function createSmokeManagementKeyRecord(cookie: string) {
  // The preset creation API intentionally requires management-key auth, just
  // like OpenRouter's account-level management surfaces. Creating a short-lived
  // smoke-only key keeps the dashboard checks faithful to the production path.
  const response = await fetch(`${baseUrl}/api/keys`, {
    body: JSON.stringify({
      canManageKeys: true,
      expiresAt: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
      name: `Smoke preset detail ${Date.now()}`,
      requestsPerMinute: 60,
    }),
    headers: {
      cookie,
      'content-type': 'application/json',
      origin: new URL(baseUrl).origin,
    },
    method: 'POST',
  })

  assert(response.ok, `/api/keys returned ${response.status}`)
  const body = (await response.json()) as {
    canManageKeys?: boolean
    id?: string
    plaintextKey?: string
  }
  assert(body.canManageKeys === true, 'smoke API key was not a management key')
  assert(typeof body.id === 'string', 'smoke API key did not return a public hash')
  assert(typeof body.plaintextKey === 'string', 'smoke API key did not return plaintext')

  return {
    id: body.id,
    plaintextKey: body.plaintextKey,
  }
}

export async function withSmokeManagementKey<T>(
  cookie: string,
  run: (key: { id: string; plaintextKey: string }) => Promise<T>,
) {
  const key = await createSmokeManagementKeyRecord(cookie)

  try {
    return await run(key)
  } finally {
    const revokeResponse = await fetch(`${baseUrl}/api/keys`, {
      body: JSON.stringify({ id: key.id }),
      headers: {
        cookie,
        'content-type': 'application/json',
        origin: new URL(baseUrl).origin,
      },
      method: 'DELETE',
    })
    assert(
      revokeResponse.ok,
      `/api/keys management-key cleanup returned ${revokeResponse.status}`,
    )

    await expectOpenAIError(
      '/api/v1/key',
      key.plaintextKey,
      401,
      'invalid_api_key',
    )
  }
}

export async function smokeApiKeyAuditApi(managementKey: string) {
  const scopedKeyId = await withSmokeScopedApiKey(
    managementKey,
    { label: 'api-key-audit', requestsPerMinute: 1 },
    async (scopedKey) => {
      const response = await fetch(
        `${baseUrl}/api/v1/keys?audit=1&action=create&limit=1&offset=0`,
        {
          headers: { authorization: `Bearer ${managementKey}` },
        },
      )
      assert(response.ok, `/api/v1/keys?audit=1 returned ${response.status}`)
      const body = (await response.json()) as {
        data?: Array<{ action?: string }>
        has_more?: boolean
        limit?: number
        object?: string
        offset?: number
        total?: number
      }

      assert(
        body.object === 'list' &&
          Array.isArray(body.data) &&
          body.data.every((event) => event.action === 'create') &&
          body.limit === 1 &&
          body.offset === 0 &&
          typeof body.total === 'number' &&
          typeof body.has_more === 'boolean',
        '/api/v1/keys?audit=1 did not return paginated key audit metadata',
      )

      await expectTargetAuditEvents(managementKey, scopedKey.id, 'create')
      await expectManagedKeyBudgetPrecision({
        hash: scopedKey.hash,
        managementKey,
      })
      await expectManagedKeyListBudgetPrecision({
        managementKey,
        targetApiKeyId: scopedKey.id,
      })

      const updateResponse = await fetch(
        `${baseUrl}/api/v1/keys/${scopedKey.hash}`,
        {
          body: JSON.stringify({ name: `Smoke api-key-audit updated ${Date.now()}` }),
          headers: {
            authorization: `Bearer ${managementKey}`,
            'content-type': 'application/json',
          },
          method: 'PATCH',
        },
      )
      assert(
        updateResponse.ok,
        `/api/v1/keys/${scopedKey.hash} PATCH returned ${updateResponse.status}`,
      )
      const updateBody = (await updateResponse.json()) as {
        data?: ManagedKeyBudgetPrecision
      }
      assertManagedKeyBudgetPrecision(
        updateBody.data,
        '/api/v1/keys/{id} PATCH did not return budget precision fields',
      )

      await expectTargetAuditEvents(managementKey, scopedKey.id, 'update')

      await expectApiKeyDisabledState({
        disabled: true,
        hash: scopedKey.hash,
        managementKey,
        plaintext: scopedKey.plaintext,
        targetApiKeyId: scopedKey.id,
      })

      await expectApiKeyDisabledState({
        disabled: false,
        hash: scopedKey.hash,
        managementKey,
        plaintext: scopedKey.plaintext,
        targetApiKeyId: scopedKey.id,
      })

      return scopedKey.id
    },
  )

  await expectTargetAuditEvents(managementKey, scopedKeyId, 'revoke')
}

type ManagedKeyBudgetPrecision = {
  id?: string
  limit_exhausted?: boolean
  limit_micro_usd?: number | null
  limit_remaining_micro_usd?: number | null
}

async function expectManagedKeyBudgetPrecision(input: {
  hash: string
  managementKey: string
}) {
  const response = await fetch(`${baseUrl}/api/v1/keys/${input.hash}`, {
    headers: { authorization: `Bearer ${input.managementKey}` },
  })
  assert(response.ok, `/api/v1/keys/${input.hash} GET returned ${response.status}`)
  const body = (await response.json()) as { data?: ManagedKeyBudgetPrecision }

  assertManagedKeyBudgetPrecision(
    body.data,
    '/api/v1/keys/{id} GET did not return budget precision fields',
  )
}

async function expectManagedKeyListBudgetPrecision(input: {
  managementKey: string
  targetApiKeyId: string
}) {
  const response = await fetch(`${baseUrl}/api/v1/keys?status=active&limit=50&offset=0`, {
    headers: { authorization: `Bearer ${input.managementKey}` },
  })
  assert(response.ok, `/api/v1/keys list returned ${response.status}`)
  const body = (await response.json()) as {
    data?: Array<ManagedKeyBudgetPrecision>
  }
  const row = body.data?.find((key) => key.id === input.targetApiKeyId)

  assertManagedKeyBudgetPrecision(
    row,
    '/api/v1/keys list did not return budget precision fields',
  )
}

function assertManagedKeyBudgetPrecision(
  data: ManagedKeyBudgetPrecision | undefined,
  message: string,
) {
  assert(
    typeof data?.limit_exhausted === 'boolean' &&
      (data.limit_micro_usd === null ||
        typeof data.limit_micro_usd === 'number') &&
      (data.limit_remaining_micro_usd === null ||
        typeof data.limit_remaining_micro_usd === 'number'),
    message,
  )
}

export async function smokeApiKeyModelAllowlistApi(managementKey: string) {
  const allowedModel = 'openai/gpt-4.1-mini'
  const deniedTextModel = 'openai/gpt-4o-mini'
  const deniedEmbeddingModel = 'openai/text-embedding-3-small'
  const scopedKey = await createSmokeScopedApiKey(managementKey, {
    allowedModels: [allowedModel],
    label: 'model-allowlist',
    requestsPerMinute: 10,
  })

  try {
    // Model allowlists are enforced before upstream provider calls. That keeps
    // restricted customer keys from spending credits or leaking prompts through
    // any OpenAI-compatible alias when they ask for an unauthorized model.
    for (const path of [
      '/v1/chat/completions',
      '/api/v1/chat/completions',
      '/chat/completions',
    ]) {
      await expectOpenAIJsonError(path, scopedKey.plaintext, 403, 'model_not_allowed', {
        max_tokens: 8,
        messages: [{ role: 'user', content: 'smoke' }],
        model: deniedTextModel,
      })
    }

    for (const path of ['/v1/responses', '/api/v1/responses', '/responses']) {
      await expectOpenAIJsonError(path, scopedKey.plaintext, 403, 'model_not_allowed', {
        input: 'smoke',
        max_output_tokens: 8,
        model: deniedTextModel,
      })
    }

    for (const path of ['/v1/embeddings', '/api/v1/embeddings', '/embeddings']) {
      await expectOpenAIJsonError(path, scopedKey.plaintext, 403, 'model_not_allowed', {
        input: 'smoke',
        model: deniedEmbeddingModel,
      })
    }

    await expectOpenAIJsonError('/messages', scopedKey.plaintext, 403, 'model_not_allowed', {
      max_tokens: 8,
      messages: [{ role: 'user', content: 'smoke' }],
      model: deniedTextModel,
    })
  } finally {
    await deleteSmokeApiKey(managementKey, scopedKey.hash)
  }
}

export async function smokeRequestValidationAliasesApi(managementKey: string) {
  // These are authenticated malformed requests. They catch alias drift where a
  // root OpenRouter-style path accidentally skips gateway validation and either
  // falls through to upstream providers or returns a browser-oriented response.
  for (const path of ['/api/v1/responses', '/v1/responses', '/responses']) {
    await expectOpenAIJsonError(path, managementKey, 400, 'invalid_input', {
      max_output_tokens: 8,
      model: 'openai/gpt-4.1-mini',
    })
  }

  for (const path of ['/api/v1/embeddings', '/v1/embeddings', '/embeddings']) {
    await expectOpenAIJsonError(path, managementKey, 400, 'invalid_input', {
      model: 'openai/text-embedding-3-small',
    })
  }

  await expectOpenAIJsonError('/messages', managementKey, 400, 'invalid_messages', {
    max_tokens: 8,
    model: 'openai/gpt-4.1-mini',
  })
}

export async function smokeUserModelCatalogApi(managementKey: string) {
  const allowedModel = 'openai/gpt-4.1-mini'
  const scopedKey = await createSmokeScopedApiKey(managementKey, {
    allowedModels: [allowedModel],
    label: 'user-model-catalog',
    requestsPerMinute: 10,
  })

  try {
    await expectUserModelCatalog({
      bearerToken: scopedKey.plaintext,
      expectedIds: [allowedModel],
      path: '/models/user',
    })
    await expectUserModelCatalog({
      bearerToken: scopedKey.plaintext,
      expectedIds: [allowedModel],
      path: '/models/user?q=gpt&provider=openai&supported_parameters=tools',
    })
    await expectUserModelCatalog({
      bearerToken: scopedKey.plaintext,
      expectedIds: [],
      path: '/models/user?q=claude',
    })
  } finally {
    await deleteSmokeApiKey(managementKey, scopedKey.hash)
  }
}

async function expectUserModelCatalog(input: {
  bearerToken: string
  expectedIds: Array<string>
  path: string
}) {
  const response = await fetch(`${baseUrl}${input.path}`, {
    headers: { authorization: `Bearer ${input.bearerToken}` },
  })
  assert(response.ok, `${input.path} returned ${response.status}`)
  const body = (await response.json()) as {
    data?: Array<{ id?: unknown; pricing?: { prompt?: unknown } }>
    object?: unknown
  }
  const ids = body.data?.map((model) => model.id)

  // `/models/user` is the OpenRouter-style per-key catalog. The smoke key is
  // deliberately allow-listed to one model so this check proves user-specific
  // model policy and catalog filters compose before clients render choices.
  assert(body.object === undefined, `${input.path} leaked an OpenAI list envelope`)
  assert(
    Array.isArray(body.data) &&
      JSON.stringify(ids) === JSON.stringify(input.expectedIds),
    `${input.path} did not return the expected scoped model catalog`,
  )

  if (body.data.length > 0) {
    assert(
      typeof body.data[0]?.pricing?.prompt === 'string',
      `${input.path} did not include OpenRouter pricing fields`,
    )
  }
}

async function expectApiKeyDisabledState(input: {
  disabled: boolean
  hash: string
  managementKey: string
  plaintext: string
  targetApiKeyId: string
}) {
  const response = await fetch(`${baseUrl}/api/v1/keys/${input.hash}`, {
    body: JSON.stringify({ disabled: input.disabled }),
    headers: {
      authorization: `Bearer ${input.managementKey}`,
      'content-type': 'application/json',
    },
    method: 'PATCH',
  })
  assert(
    response.ok,
    `/api/v1/keys/${input.hash} PATCH disabled=${input.disabled} returned ${response.status}`,
  )
  const body = (await response.json()) as { data?: { disabled?: boolean } }
  assert(
    body.data?.disabled === input.disabled,
    `/api/v1/keys/{id} PATCH did not return disabled=${input.disabled}`,
  )

  if (input.disabled) {
    await expectOpenAIError('/v1/models', input.plaintext, 403, 'disabled_api_key')
    await expectTargetAuditEvents(input.managementKey, input.targetApiKeyId, 'disable')
    return
  }

  await expectStatus('/v1/models', 200, input.plaintext)
  await expectTargetAuditEvents(input.managementKey, input.targetApiKeyId, 'enable')
}

async function expectTargetAuditEvents(
  managementKey: string,
  targetApiKeyId: string,
  action: 'create' | 'disable' | 'enable' | 'revoke' | 'update',
) {
  const response = await fetch(
    `${baseUrl}/api/v1/keys?audit=1&action=${action}&target_api_key_id=${targetApiKeyId}&limit=5&offset=0`,
    {
      headers: { authorization: `Bearer ${managementKey}` },
    },
  )
  assert(
    response.ok,
    `/api/v1/keys?audit=1&action=${action} returned ${response.status}`,
  )
  const body = (await response.json()) as {
    data?: Array<{ action?: string; targetApiKeyId?: string | null }>
    has_more?: boolean
    limit?: number
    object?: string
    offset?: number
    total?: number
  }
  assert(
    body.object === 'list' &&
      Array.isArray(body.data) &&
      body.data.length >= 1 &&
      body.data.every(
        (event) =>
          event.action === action && event.targetApiKeyId === targetApiKeyId,
      ) &&
      body.limit === 5 &&
      body.offset === 0 &&
      typeof body.total === 'number' &&
      typeof body.has_more === 'boolean',
    `/api/v1/keys?audit=1 did not filter ${action} events by target_api_key_id`,
  )
}
