import {
  createSmokeScopedApiKey,
  deleteSmokeApiKey,
  expectControlPlaneListContainsId,
} from './control-plane.ts'
import { assert, baseUrl } from './http.ts'

export async function smokeGuardrailManagementApi(managementKey: string) {
  const guardrailName = `Smoke guardrail ${Date.now()}`
  const memberUserId = `smoke-member-${Date.now()}`
  let guardrailId: string | undefined
  let assignmentKeyHash: string | undefined

  try {
    assignmentKeyHash = (
      await createSmokeScopedApiKey(managementKey, {
        label: 'guardrail assignment',
        limit: 1,
        requestsPerMinute: 30,
      })
    ).hash

    const createResponse = await fetch(`${baseUrl}/guardrails`, {
      body: JSON.stringify({
        allowed_models: ['openai/gpt-4.1-mini'],
        content_filter_builtins: [
          { action: 'block', slug: 'regex-prompt-injection' },
        ],
        description: 'Smoke policy created by release gate.',
        enforce_zdr: true,
        limit_usd: 1,
        name: guardrailName,
        reset_interval: 'daily',
      }),
      headers: {
        authorization: `Bearer ${managementKey}`,
        'content-type': 'application/json',
      },
      method: 'POST',
    })
    assert(createResponse.status === 201, `/guardrails POST returned ${createResponse.status}`)
    const createBody = (await createResponse.json()) as {
      data?: {
        allowed_models?: Array<string> | null
        id?: string
        name?: string
        reset_interval?: string | null
      }
    }
    guardrailId = createBody.data?.id
    assert(
      typeof guardrailId === 'string' &&
        createBody.data?.name === guardrailName &&
        createBody.data.allowed_models?.includes('openai/gpt-4.1-mini') &&
        createBody.data.reset_interval === 'daily',
      '/guardrails POST did not return the created OpenRouter-compatible policy',
    )

    const getResponse = await fetch(`${baseUrl}/guardrails/${guardrailId}`, {
      headers: { authorization: `Bearer ${managementKey}` },
    })
    assert(getResponse.ok, `/guardrails/{id} GET returned ${getResponse.status}`)

    const patchResponse = await fetch(`${baseUrl}/guardrails/${guardrailId}`, {
      body: JSON.stringify({
        description: 'Updated smoke policy.',
        ignored_providers: ['experimental-provider'],
        limit_usd: 2,
      }),
      headers: {
        authorization: `Bearer ${managementKey}`,
        'content-type': 'application/json',
      },
      method: 'PATCH',
    })
    assert(patchResponse.ok, `/guardrails/{id} PATCH returned ${patchResponse.status}`)
    const patchBody = (await patchResponse.json()) as {
      data?: {
        description?: string | null
        ignored_providers?: Array<string> | null
        limit_usd?: number | null
      }
    }
    assert(
      patchBody.data?.description === 'Updated smoke policy.' &&
        patchBody.data.limit_usd === 2 &&
        patchBody.data.ignored_providers?.includes('experimental-provider'),
      '/guardrails/{id} PATCH did not persist mutable policy fields',
    )

    await expectGuardrailListContains(
      `/guardrails?limit=100&offset=0`,
      managementKey,
      guardrailId,
      'guardrail list',
      100,
    )

    const assignKeysResponse = await fetch(
      `${baseUrl}/guardrails/${guardrailId}/assignments/keys`,
      {
        body: JSON.stringify({ key_hashes: [assignmentKeyHash] }),
        headers: {
          authorization: `Bearer ${managementKey}`,
          'content-type': 'application/json',
        },
        method: 'POST',
      },
    )
    assert(
      assignKeysResponse.ok,
      `/guardrails/{id}/assignments/keys POST returned ${assignKeysResponse.status}`,
    )
    const assignKeysBody = (await assignKeysResponse.json()) as {
      assigned_count?: number
    }
    assert(assignKeysBody.assigned_count === 1, 'guardrail key assignment was not created')

    await expectGuardrailAssignmentContains(
      `/guardrails/${guardrailId}/assignments/keys?limit=1&offset=0`,
      managementKey,
      guardrailId,
      'key_hash',
      assignmentKeyHash,
    )

    const removeKeysResponse = await fetch(
      `${baseUrl}/guardrails/${guardrailId}/assignments/keys/remove`,
      {
        body: JSON.stringify({ key_hashes: [assignmentKeyHash] }),
        headers: {
          authorization: `Bearer ${managementKey}`,
          'content-type': 'application/json',
        },
        method: 'POST',
      },
    )
    assert(
      removeKeysResponse.ok,
      `/guardrails/{id}/assignments/keys/remove POST returned ${removeKeysResponse.status}`,
    )
    const removeKeysBody = (await removeKeysResponse.json()) as {
      unassigned_count?: number
    }
    assert(removeKeysBody.unassigned_count === 1, 'guardrail key assignment was not removed')

    const assignMembersResponse = await fetch(
      `${baseUrl}/guardrails/${guardrailId}/assignments/members`,
      {
        body: JSON.stringify({ member_user_ids: [memberUserId] }),
        headers: {
          authorization: `Bearer ${managementKey}`,
          'content-type': 'application/json',
        },
        method: 'POST',
      },
    )
    assert(
      assignMembersResponse.ok,
      `/guardrails/{id}/assignments/members POST returned ${assignMembersResponse.status}`,
    )
    const assignMembersBody = (await assignMembersResponse.json()) as {
      assigned_count?: number
    }
    assert(
      assignMembersBody.assigned_count === 1,
      'guardrail member assignment was not created',
    )

    await expectGuardrailAssignmentContains(
      `/guardrails/${guardrailId}/assignments/members?limit=1&offset=0`,
      managementKey,
      guardrailId,
      'user_id',
      memberUserId,
    )

    const removeMembersResponse = await fetch(
      `${baseUrl}/guardrails/${guardrailId}/assignments/members/remove`,
      {
        body: JSON.stringify({ member_user_ids: [memberUserId] }),
        headers: {
          authorization: `Bearer ${managementKey}`,
          'content-type': 'application/json',
        },
        method: 'POST',
      },
    )
    assert(
      removeMembersResponse.ok,
      `/guardrails/{id}/assignments/members/remove POST returned ${removeMembersResponse.status}`,
    )
    const removeMembersBody = (await removeMembersResponse.json()) as {
      unassigned_count?: number
    }
    assert(
      removeMembersBody.unassigned_count === 1,
      'guardrail member assignment was not removed',
    )
  } finally {
    if (guardrailId) {
      await fetch(`${baseUrl}/guardrails/${guardrailId}`, {
        headers: { authorization: `Bearer ${managementKey}` },
        method: 'DELETE',
      })
    }
    if (assignmentKeyHash) {
      await deleteSmokeApiKey(managementKey, assignmentKeyHash)
    }
  }
}

async function expectGuardrailListContains(
  path: string,
  bearerToken: string,
  guardrailId: string,
  label: string,
  expectedLimit: number,
) {
  await expectControlPlaneListContainsId({
    bearerToken,
    expectedLimit,
    id: guardrailId,
    label,
    path,
  })
}

async function expectGuardrailAssignmentContains(
  path: string,
  bearerToken: string,
  guardrailId: string,
  valueKey: 'key_hash' | 'user_id',
  expectedValue: string,
) {
  const response = await fetch(`${baseUrl}${path}`, {
    headers: { authorization: `Bearer ${bearerToken}` },
  })
  assert(response.ok, `${path} returned ${response.status}`)
  const body = (await response.json()) as {
    data?: Array<Record<string, unknown>>
    has_more?: boolean
    limit?: number
    offset?: number
    total_count?: number
  }
  assert(
    Array.isArray(body.data) &&
      body.data.some(
        (item) =>
          item.guardrail_id === guardrailId && item[valueKey] === expectedValue,
      ) &&
      typeof body.total_count === 'number' &&
      typeof body.has_more === 'boolean' &&
      body.limit === 1 &&
      body.offset === 0,
    `${path} did not return the expected guardrail assignment`,
  )
}
