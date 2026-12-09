import { readCanManageKeys } from './control-plane.ts'
import { assert, baseUrl } from './http.ts'

export async function smokePresetCreationEndpoints(
  bearerToken: string,
  chatModel: string,
) {
  const canManageKeys = await readCanManageKeys(bearerToken)
  const expectedStatus = canManageKeys ? 200 : 403
  const uniqueSlug = `smoke-${Date.now()}`
  const endpoints = [
    {
      body: {
        messages: [
          { role: 'system', content: 'Keep smoke replies short.' },
          { role: 'user', content: 'This content must not be stored.' },
        ],
        model: chatModel,
        temperature: 0.1,
      },
      path: `/presets/${uniqueSlug}-chat/chat/completions`,
    },
    {
      body: {
        max_tokens: 16,
        messages: [{ role: 'user', content: 'This content must not be stored.' }],
        model: chatModel,
        system: 'Keep smoke replies short.',
      },
      path: `/presets/${uniqueSlug}-messages/messages`,
    },
    {
      body: {
        input: 'This input must not be stored.',
        instructions: 'Keep smoke replies short.',
        model: chatModel,
        temperature: 0.1,
      },
      path: `/presets/${uniqueSlug}-responses/responses`,
    },
  ]

  for (const endpoint of endpoints) {
    const response = await fetch(`${baseUrl}${endpoint.path}`, {
      body: JSON.stringify(endpoint.body),
      headers: {
        authorization: `Bearer ${bearerToken}`,
        'content-type': 'application/json',
      },
      method: 'POST',
    })
    assert(
      response.status === expectedStatus,
      `${endpoint.path} returned ${response.status}, expected ${expectedStatus}`,
    )

    if (expectedStatus === 200) {
      const body = (await response.json()) as {
        data?: {
          designated_version?: {
            config?: Record<string, unknown>
            system_prompt?: string | null
          }
        }
      }
      const version = body.data?.designated_version
      assert(version, `${endpoint.path} did not return a preset version`)
      assert(
        version.system_prompt === 'Keep smoke replies short.',
        `${endpoint.path} did not preserve reusable system instructions`,
      )
      assert(
        !('messages' in (version.config ?? {})) && !('input' in (version.config ?? {})),
        `${endpoint.path} stored one-off prompt content in preset config`,
      )
    }
  }
}

export async function createSmokePreset(managementKey: string, chatModel: string) {
  const slug = `smoke-dashboard-${Date.now()}-${Math.random().toString(36).slice(2)}`
  const response = await fetch(`${baseUrl}/presets/${slug}/responses`, {
    body: JSON.stringify({
      input: 'This input must not be stored.',
      instructions: 'Keep smoke replies short.',
      model: chatModel,
      temperature: 0.1,
    }),
    headers: {
      authorization: `Bearer ${managementKey}`,
      'content-type': 'application/json',
    },
    method: 'POST',
  })

  assert(response.ok, `/presets/${slug}/responses returned ${response.status}`)
  const body = (await response.json()) as {
    data?: {
      id?: string
      slug?: string
    }
  }
  assert(typeof body.data?.id === 'string', 'smoke preset creation did not return an id')
  assert(body.data.slug === slug, 'smoke preset creation returned the wrong slug')

  return { id: body.data.id, slug }
}

async function appendSmokePresetVersion(
  managementKey: string,
  slug: string,
  chatModel: string,
) {
  const response = await fetch(`${baseUrl}/presets/${slug}/responses`, {
    body: JSON.stringify({
      input: 'This second input must not be stored.',
      instructions: 'Keep smoke replies short. Mention rollback readiness.',
      model: chatModel,
      temperature: 0.2,
    }),
    headers: {
      authorization: `Bearer ${managementKey}`,
      'content-type': 'application/json',
    },
    method: 'POST',
  })

  assert(response.ok, `/presets/${slug}/responses second version returned ${response.status}`)
  const body = (await response.json()) as {
    data?: {
      designated_version?: {
        preset_id?: string
        system_prompt?: string | null
        version?: number
      }
      slug?: string
    }
  }
  assert(
    body.data?.slug === slug &&
      body.data.designated_version?.version === 2 &&
      body.data.designated_version.system_prompt ===
        'Keep smoke replies short. Mention rollback readiness.',
    'second smoke preset creation did not append a designated reusable version',
  )
}

export async function smokePresetManagementApi(
  managementKey: string,
  preset: { id: string; slug: string },
  chatModel: string,
) {
  await appendSmokePresetVersion(managementKey, preset.slug, chatModel)

  const listResponse = await fetch(`${baseUrl}/api/presets`, {
    headers: { authorization: `Bearer ${managementKey}` },
  })
  assert(listResponse.ok, `/api/presets returned ${listResponse.status}`)
  const listBody = (await listResponse.json()) as {
    data?: Array<{ id?: string; slug?: string }>
    has_more?: boolean
    limit?: number
    offset?: number
    total?: number
  }
  assert(
    Array.isArray(listBody.data) &&
      listBody.data.some((item) => item.id === preset.id && item.slug === preset.slug),
    '/api/presets did not return the smoke preset',
  )
  assert(
    typeof listBody.total === 'number' &&
      typeof listBody.has_more === 'boolean' &&
      listBody.limit === 50 &&
      listBody.offset === 0,
    '/api/presets did not return stable pagination metadata',
  )

  const filteredResponse = await fetch(
    `${baseUrl}/api/presets?status=active&limit=1&offset=0`,
    {
      headers: { authorization: `Bearer ${managementKey}` },
    },
  )
  assert(
    filteredResponse.ok,
    `/api/presets filtered list returned ${filteredResponse.status}`,
  )
  const filteredBody = (await filteredResponse.json()) as {
    data?: Array<{ status?: string }>
    limit?: number
    offset?: number
  }
  assert(
    filteredBody.limit === 1 &&
      filteredBody.offset === 0 &&
      Array.isArray(filteredBody.data) &&
      filteredBody.data.every((item) => item.status === 'active'),
    '/api/presets filtered pagination did not return active preset rows',
  )

  const detailApiResponse = await fetch(`${baseUrl}/api/presets/${preset.id}`, {
    headers: { authorization: `Bearer ${managementKey}` },
  })
  assert(
    detailApiResponse.ok,
    `/api/presets/${preset.id} returned ${detailApiResponse.status}`,
  )
  const detailApiBody = (await detailApiResponse.json()) as {
    data?: {
      auditEvents?: Array<unknown>
      id?: string
      slug?: string
      versions?: Array<{ id?: string; isDesignated?: boolean; version?: number }>
    }
    object?: string
  }
  assert(
    detailApiBody.object === 'preset' &&
      detailApiBody.data?.id === preset.id &&
      detailApiBody.data.slug === preset.slug &&
      Array.isArray(detailApiBody.data.versions) &&
      Array.isArray(detailApiBody.data.auditEvents),
    '/api/presets/{id} did not return preset detail with versions and audit events',
  )
  const firstVersion = detailApiBody.data?.versions?.find(
    (version) => version.version === 1,
  )
  const secondVersion = detailApiBody.data?.versions?.find(
    (version) => version.version === 2,
  )
  assert(
    typeof firstVersion?.id === 'string' &&
      typeof secondVersion?.id === 'string' &&
      secondVersion.isDesignated === true,
    '/api/presets/{id} did not append and designate a second preset version',
  )

  await assertInvalidPresetPatch(
    `${baseUrl}/api/presets/${preset.id}`,
    managementKey,
    {},
    '/api/presets/{id} accepted an empty PATCH body',
  )
  await assertInvalidPresetPatch(
    `${baseUrl}/api/presets/${preset.id}`,
    managementKey,
    { designatedVersionId: firstVersion.id, status: 'disabled' },
    '/api/presets/{id} accepted both status and designatedVersionId',
  )
  await assertInvalidPresetPatch(
    `${baseUrl}/api/presets`,
    managementKey,
    { id: preset.id, designatedVersionId: firstVersion.id, status: 'disabled' },
    '/api/presets accepted both status and designatedVersionId',
  )

  await assertInvalidPresetVersionPatch(
    `${baseUrl}/api/presets/${preset.id}`,
    managementKey,
    { designatedVersionId: '   ' },
    '/api/presets/{id} accepted a blank designatedVersionId',
  )

  const rollbackResponse = await fetch(`${baseUrl}/api/presets/${preset.id}`, {
    body: JSON.stringify({ designatedVersionId: firstVersion.id }),
    headers: {
      authorization: `Bearer ${managementKey}`,
      'content-type': 'application/json',
    },
    method: 'PATCH',
  })
  assert(
    rollbackResponse.ok,
    `/api/presets/${preset.id} PATCH designatedVersionId returned ${rollbackResponse.status}`,
  )
  const rollbackBody = (await rollbackResponse.json()) as {
    designatedVersion?: number | null
  }

  // Version rollback is the point of persisted presets: users can promote a
  // new reusable request shape, then designate a known-good version again
  // without deleting history or hiding audit events.
  assert(
    rollbackBody.designatedVersion === 1,
    '/api/presets/{id} PATCH did not roll back the designated preset version',
  )

  const restoreResponse = await fetch(`${baseUrl}/api/presets/${preset.id}`, {
    body: JSON.stringify({ designatedVersionId: secondVersion.id }),
    headers: {
      authorization: `Bearer ${managementKey}`,
      'content-type': 'application/json',
    },
    method: 'PATCH',
  })
  assert(
    restoreResponse.ok,
    `/api/presets/${preset.id} restore designatedVersionId returned ${restoreResponse.status}`,
  )

  for (const status of ['disabled', 'active']) {
    const pathPatchResponse = await fetch(`${baseUrl}/api/presets/${preset.id}`, {
      body: JSON.stringify({ status }),
      headers: {
        authorization: `Bearer ${managementKey}`,
        'content-type': 'application/json',
      },
      method: 'PATCH',
    })
    assert(
      pathPatchResponse.ok,
      `/api/presets/${preset.id} PATCH ${status} returned ${pathPatchResponse.status}`,
    )
    const pathPatchBody = (await pathPatchResponse.json()) as { status?: string }
    assert(
      pathPatchBody.status === status,
      `/api/presets/{id} PATCH did not return status ${status}`,
    )

    if (status === 'disabled') {
      const inactiveAliasResponse = await fetch(
        `${baseUrl}/api/presets?status=inactive&q=${encodeURIComponent(preset.slug)}`,
        {
          headers: { authorization: `Bearer ${managementKey}` },
        },
      )
      assert(
        inactiveAliasResponse.ok,
        `/api/presets?status=inactive returned ${inactiveAliasResponse.status}`,
      )
      const inactiveAliasBody = (await inactiveAliasResponse.json()) as {
        data?: Array<{ id?: string; status?: string }>
      }
      assert(
        inactiveAliasBody.data?.some(
          (item) => item.id === preset.id && item.status === 'disabled',
        ),
        '/api/presets?status=inactive did not alias to disabled preset rows',
      )
    }
  }

  for (const status of ['disabled', 'active']) {
    const patchResponse = await fetch(`${baseUrl}/api/presets`, {
      body: JSON.stringify({ id: preset.id, status }),
      headers: {
        authorization: `Bearer ${managementKey}`,
        'content-type': 'application/json',
      },
      method: 'PATCH',
    })
    assert(patchResponse.ok, `/api/presets PATCH ${status} returned ${patchResponse.status}`)
    const patchBody = (await patchResponse.json()) as { status?: string }
    assert(
      patchBody.status === status,
      `/api/presets PATCH did not return status ${status}`,
    )
  }

  const auditResponse = await fetch(`${baseUrl}/api/presets?audit=1&id=${preset.id}`, {
    headers: { authorization: `Bearer ${managementKey}` },
  })
  assert(
    auditResponse.ok,
    `/api/presets?audit=1&id=${preset.id} returned ${auditResponse.status}`,
  )
  const auditBody = (await auditResponse.json()) as {
    data?: Array<{ action?: string; metadata?: { slug?: string } }>
    has_more?: boolean
    limit?: number
    offset?: number
    total?: number
  }
  assert(
    Array.isArray(auditBody.data) &&
      auditBody.data.some(
        (event) => event.action === 'create' && event.metadata?.slug === preset.slug,
      ) &&
      auditBody.data.some((event) => event.action === 'status.update'),
    '/api/presets?audit=1 did not return the smoke preset audit events',
  )
  assert(
    typeof auditBody.total === 'number' &&
      typeof auditBody.has_more === 'boolean' &&
      auditBody.limit === 25 &&
      auditBody.offset === 0,
    '/api/presets?audit=1 did not return stable pagination metadata',
  )
  const filteredAuditParams = new URLSearchParams({
    action: ' status.update ',
    audit: '1',
    id: ` ${preset.id} `,
  })
  const filteredAuditResponse = await fetch(`${baseUrl}/api/presets?${filteredAuditParams}`, {
    headers: { authorization: `Bearer ${managementKey}` },
  })
  assert(
    filteredAuditResponse.ok,
    `/api/presets?${filteredAuditParams} returned ${filteredAuditResponse.status}`,
  )
  const filteredAuditBody = (await filteredAuditResponse.json()) as {
    data?: Array<{ action?: string }>
  }
  assert(
    Array.isArray(filteredAuditBody.data) &&
      filteredAuditBody.data.length > 0 &&
      filteredAuditBody.data.every((event) => event.action === 'status.update'),
    '/api/presets?audit=1 action filter did not return only matching audit events',
  )

  const deleteResponse = await fetch(`${baseUrl}/api/presets`, {
    body: JSON.stringify({ ids: [preset.id, 'preset_missing_for_smoke'] }),
    headers: {
      authorization: `Bearer ${managementKey}`,
      'content-type': 'application/json',
    },
    method: 'DELETE',
  })
  assert(deleteResponse.ok, `/api/presets DELETE returned ${deleteResponse.status}`)
  const deleteBody = (await deleteResponse.json()) as {
    archived_ids?: Array<string>
    data?: Array<{ id?: string; status?: string }>
    not_found_ids?: Array<string>
  }
  assert(
    deleteBody.archived_ids?.includes(preset.id) &&
      deleteBody.not_found_ids?.includes('preset_missing_for_smoke') &&
      deleteBody.data?.some((item) => item.id === preset.id && item.status === 'archived'),
    '/api/presets DELETE did not archive matched presets and report missing ids',
  )

  const archivedAuditResponse = await fetch(
    `${baseUrl}/api/presets?audit=1&id=${preset.id}`,
    {
      headers: { authorization: `Bearer ${managementKey}` },
    },
  )
  assert(
    archivedAuditResponse.ok,
    `/api/presets?audit=1&id=${preset.id} after DELETE returned ${archivedAuditResponse.status}`,
  )
  const archivedAuditBody = (await archivedAuditResponse.json()) as {
    data?: Array<{ action?: string }>
  }
  assert(
    Array.isArray(archivedAuditBody.data) &&
      archivedAuditBody.data.some((event) => event.action === 'bulk.archive'),
    '/api/presets DELETE did not write bulk.archive audit events',
  )

  const pathDeleteResponse = await fetch(`${baseUrl}/api/presets/${preset.id}`, {
    headers: { authorization: `Bearer ${managementKey}` },
    method: 'DELETE',
  })
  assert(
    pathDeleteResponse.ok,
    `/api/presets/${preset.id} DELETE returned ${pathDeleteResponse.status}`,
  )
  const pathDeleteBody = (await pathDeleteResponse.json()) as {
    archived_ids?: Array<string>
    data?: Array<{ id?: string; status?: string }>
  }
  assert(
    pathDeleteBody.archived_ids?.includes(preset.id) &&
      pathDeleteBody.data?.some((item) => item.id === preset.id && item.status === 'archived'),
    '/api/presets/{id} DELETE did not archive the preset resource',
  )
}

async function assertInvalidPresetPatch(
  url: string,
  managementKey: string,
  body: Record<string, unknown>,
  message: string,
) {
  const response = await fetch(url, {
    body: JSON.stringify(body),
    headers: {
      authorization: `Bearer ${managementKey}`,
      'content-type': 'application/json',
    },
    method: 'PATCH',
  })
  assert(response.status === 400, `${message}; returned ${response.status}`)

  const errorBody = (await response.json()) as { code?: string }
  // Exactly-one PATCH is part of the public management contract. Checking the
  // stable code here keeps Dashboard clients and future SDKs from accepting
  // ambiguous lifecycle/version updates.
  assert(errorBody.code === 'preset_invalid_patch', message)
}

async function assertInvalidPresetVersionPatch(
  url: string,
  managementKey: string,
  body: Record<string, unknown>,
  message: string,
) {
  const response = await fetch(url, {
    body: JSON.stringify(body),
    headers: {
      authorization: `Bearer ${managementKey}`,
      'content-type': 'application/json',
    },
    method: 'PATCH',
  })
  assert(response.status === 400, `${message}; returned ${response.status}`)

  const errorBody = (await response.json()) as { code?: string }
  // Blank version ids should fail before database lookup so SDKs get a stable
  // client-side contract error instead of a misleading "version not found".
  assert(errorBody.code === 'missing_preset_version_id', message)
}
