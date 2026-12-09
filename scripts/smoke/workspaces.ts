import { expectControlPlaneListContainsId } from './control-plane.ts'
import { assert, baseUrl } from './http.ts'

export async function smokeWorkspaceManagementApi(managementKey: string) {
  const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
  const workspaceSlug = `smoke-workspace-${suffix}`
  const workspaceName = `Smoke Workspace ${suffix}`
  const memberUserId = `smoke-member-${suffix}`
  let workspaceId: string | undefined

  try {
    const createResponse = await fetch(`${baseUrl}/workspaces`, {
      body: JSON.stringify({
        default_image_model: 'openai/gpt-image-1',
        default_provider_sort: 'price',
        default_text_model: 'openai/gpt-4.1-mini',
        description: 'Smoke workspace created by release gate.',
        io_logging_api_key_ids: [101, 202],
        io_logging_sampling_rate: 0.25,
        is_data_discount_logging_enabled: true,
        is_observability_broadcast_enabled: false,
        is_observability_io_logging_enabled: true,
        name: workspaceName,
        slug: workspaceSlug,
      }),
      headers: {
        authorization: `Bearer ${managementKey}`,
        'content-type': 'application/json',
      },
      method: 'POST',
    })
    assert(createResponse.status === 201, `/workspaces POST returned ${createResponse.status}`)
    const createBody = (await createResponse.json()) as {
      data?: {
        default_provider_sort?: string | null
        id?: string
        io_logging_api_key_ids?: Array<number> | null
        io_logging_sampling_rate?: number
        name?: string
        slug?: string
      }
    }
    workspaceId = createBody.data?.id
    assert(
      typeof workspaceId === 'string' &&
        createBody.data?.name === workspaceName &&
        createBody.data.slug === workspaceSlug &&
        createBody.data.default_provider_sort === 'price' &&
        createBody.data.io_logging_sampling_rate === 0.25 &&
        createBody.data.io_logging_api_key_ids?.includes(101),
      '/workspaces POST did not return the created OpenRouter-compatible workspace',
    )

    const getResponse = await fetch(`${baseUrl}/workspaces/${workspaceSlug}`, {
      headers: { authorization: `Bearer ${managementKey}` },
    })
    assert(getResponse.ok, `/workspaces/{slug} GET returned ${getResponse.status}`)
    const getBody = (await getResponse.json()) as {
      data?: { id?: string; slug?: string }
    }
    assert(
      getBody.data?.id === workspaceId && getBody.data.slug === workspaceSlug,
      '/workspaces/{slug} GET did not resolve the created workspace',
    )

    const patchResponse = await fetch(`${baseUrl}/workspaces/${workspaceId}`, {
      body: JSON.stringify({
        default_provider_sort: 'latency',
        default_text_model: 'anthropic/claude-sonnet-4',
        description: 'Updated smoke workspace.',
        io_logging_api_key_ids: null,
        io_logging_sampling_rate: 0.5,
        is_observability_broadcast_enabled: true,
        name: `${workspaceName} updated`,
      }),
      headers: {
        authorization: `Bearer ${managementKey}`,
        'content-type': 'application/json',
      },
      method: 'PATCH',
    })
    assert(patchResponse.ok, `/workspaces/{id} PATCH returned ${patchResponse.status}`)
    const patchBody = (await patchResponse.json()) as {
      data?: {
        default_provider_sort?: string | null
        default_text_model?: string | null
        description?: string | null
        io_logging_api_key_ids?: Array<number> | null
        io_logging_sampling_rate?: number
        is_observability_broadcast_enabled?: boolean
        name?: string
      }
    }
    assert(
      patchBody.data?.name === `${workspaceName} updated` &&
        patchBody.data.description === 'Updated smoke workspace.' &&
        patchBody.data.default_provider_sort === 'latency' &&
        patchBody.data.default_text_model === 'anthropic/claude-sonnet-4' &&
        patchBody.data.io_logging_sampling_rate === 0.5 &&
        patchBody.data.io_logging_api_key_ids === null &&
        patchBody.data.is_observability_broadcast_enabled === true,
      '/workspaces/{id} PATCH did not persist mutable workspace controls',
    )

    await expectWorkspaceListContains(
      '/workspaces?limit=100&offset=0',
      managementKey,
      workspaceId,
      100,
    )

    const addMemberResponse = await fetch(
      `${baseUrl}/workspaces/${workspaceId}/members/add`,
      {
        body: JSON.stringify({ user_ids: [memberUserId] }),
        headers: {
          authorization: `Bearer ${managementKey}`,
          'content-type': 'application/json',
        },
        method: 'POST',
      },
    )
    assert(
      addMemberResponse.ok,
      `/workspaces/{id}/members/add POST returned ${addMemberResponse.status}`,
    )
    const addMemberBody = (await addMemberResponse.json()) as {
      added_count?: number
      data?: Array<{ role?: string; user_id?: string; workspace_id?: string }>
    }
    assert(
      addMemberBody.added_count === 1 &&
        addMemberBody.data?.some(
          (member) =>
            member.user_id === memberUserId &&
            member.workspace_id === workspaceId &&
            member.role === 'member',
        ),
      '/workspaces/{id}/members/add did not return the added member',
    )

    const removeMemberResponse = await fetch(
      `${baseUrl}/workspaces/${workspaceId}/members/remove`,
      {
        body: JSON.stringify({ user_ids: [memberUserId] }),
        headers: {
          authorization: `Bearer ${managementKey}`,
          'content-type': 'application/json',
        },
        method: 'POST',
      },
    )
    assert(
      removeMemberResponse.ok,
      `/workspaces/{id}/members/remove POST returned ${removeMemberResponse.status}`,
    )
    const removeMemberBody = (await removeMemberResponse.json()) as {
      removed_count?: number
    }
    assert(
      removeMemberBody.removed_count === 1,
      '/workspaces/{id}/members/remove did not remove the smoke member',
    )
  } finally {
    if (workspaceId) {
      const deleteResponse = await fetch(`${baseUrl}/workspaces/${workspaceId}`, {
        headers: { authorization: `Bearer ${managementKey}` },
        method: 'DELETE',
      })
      assert(
        deleteResponse.ok,
        `/workspaces/{id} DELETE returned ${deleteResponse.status}`,
      )
    }
  }
}

async function expectWorkspaceListContains(
  path: string,
  bearerToken: string,
  workspaceId: string,
  expectedLimit: number,
) {
  await expectControlPlaneListContainsId({
    bearerToken,
    expectedLimit,
    id: workspaceId,
    label: 'workspaces',
    path,
  })
}
