import { createSmokeScopedApiKey, deleteSmokeApiKey } from './control-plane.ts'
import {
  assert,
  baseUrl,
  expectControlPlaneJsonError,
  expectOpenAIError,
  expectOpenAIJsonError,
} from './http.ts'

export async function smokeControlPlaneErrorSemanticsApi(managementKey: string) {
  let regularKeyHash: string | undefined

  try {
    const regularKey = await createSmokeScopedApiKey(managementKey, {
      label: 'non-management key',
    })
    regularKeyHash = regularKey.hash

    // Control-plane APIs must fail closed for ordinary inference keys. Keeping
    // these assertions in smoke prevents accidental privilege expansion while
    // the gateway adds more OpenRouter-style account management endpoints.
    const managementOnlyPaths = [
      '/api/presets',
      '/api/v1/credits',
      '/api/v1/keys',
      '/api/v1/keys?audit=1',
      '/api/v1/status/incidents',
      '/byok',
      '/generation/content?id=generation_missing_for_smoke',
      '/guardrails',
      '/observability/destinations',
      '/organization/members',
      '/workspaces',
    ]

    for (const path of managementOnlyPaths) {
      await expectManagementPermissionError(path, regularKey.plaintext)
    }

    await expectOpenAIError(
      '/workspaces/workspace_missing_for_smoke',
      managementKey,
      404,
      'workspace_not_found',
    )
    await expectOpenAIError(
      '/guardrails/guardrail_missing_for_smoke',
      managementKey,
      404,
      'guardrail_not_found',
    )
    await expectOpenAIError(
      '/observability/destinations/destination_missing_for_smoke',
      managementKey,
      404,
      'observability_destination_not_found',
    )

    await expectOpenAIJsonError(
      '/workspaces',
      managementKey,
      400,
      'workspace_invalid',
      { name: 'Bad slug workspace', slug: 'Bad Slug' },
    )
    await expectOpenAIJsonError(
      '/guardrails',
      managementKey,
      400,
      'guardrail_invalid',
      { allowed_models: ['openai/gpt-4.1-mini'] },
    )
    await expectOpenAIJsonError(
      '/observability/destinations',
      managementKey,
      400,
      'observability_destination_invalid',
      {
        config: ['not', 'an', 'object'],
        name: 'Invalid smoke destination',
        type: 'langfuse',
      },
    )
    await expectControlPlaneJsonError({
      body: { status: 'active' },
      code: 'missing_preset_id',
      method: 'PATCH',
      path: '/api/presets',
      status: 400,
      token: managementKey,
    })
    await expectControlPlaneJsonError({
      body: { id: '   ', status: 'active' },
      code: 'missing_preset_id',
      method: 'PATCH',
      path: '/api/presets',
      status: 400,
      token: managementKey,
    })
    await expectControlPlaneJsonError({
      body: { id: 'preset_missing_for_smoke' },
      code: 'preset_invalid_patch',
      method: 'PATCH',
      path: '/api/presets',
      status: 400,
      token: managementKey,
    })
    await expectControlPlaneJsonError({
      body: { status: 'sleeping' },
      code: 'preset_invalid_status',
      method: 'PATCH',
      path: '/api/presets/preset_missing_for_smoke',
      status: 400,
      token: managementKey,
    })
    await expectControlPlaneJsonError({
      body: { status: 'active' },
      code: 'missing_preset_id',
      method: 'PATCH',
      path: '/api/presets/%20%20%20',
      status: 400,
      token: managementKey,
    })
    await expectControlPlaneQueryError(
      '/api/presets?limit=0',
      managementKey,
      400,
      'invalid_query',
    )
    await expectControlPlaneJsonError({
      body: { ids: ['preset_missing_for_smoke', '   '] },
      code: 'preset_invalid_patch',
      method: 'DELETE',
      path: '/api/presets',
      status: 400,
      token: managementKey,
    })
  } finally {
    if (regularKeyHash) {
      await deleteSmokeApiKey(managementKey, regularKeyHash)
    }
  }
}

async function expectControlPlaneQueryError(
  path: string,
  bearerToken: string,
  status: number,
  code: string,
) {
  const response = await fetch(`${baseUrl}${path}`, {
    headers: { authorization: `Bearer ${bearerToken}` },
  })
  assert(response.status === status, `${path} returned ${response.status}`)
  const body = (await response.json()) as { code?: string }

  // GET-style management APIs use the same compact error envelope as JSON
  // mutations. This keeps SDK error handling identical for list and write APIs.
  assert(
    body.code === code,
    `${path} returned error code ${body.code ?? 'missing'}, expected ${code}`,
  )
}

async function expectManagementPermissionError(path: string, bearerToken: string) {
  const response = await fetch(`${baseUrl}${path}`, {
    headers: { authorization: `Bearer ${bearerToken}` },
  })
  assert(response.status === 403, `${path} returned ${response.status}`)
  const body = (await response.json()) as {
    error?: {
      code?: string
      type?: string
    }
  }
  assert(
    body.error?.code === 'management_permission_required',
    `${path} returned error code ${body.error?.code ?? 'missing'}`,
  )
  assert(
    body.error?.type === 'permission_error',
    `${path} returned error type ${body.error?.type ?? 'missing'}`,
  )
}
