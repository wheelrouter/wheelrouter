import {
  createSmokeScopedApiKey,
  deleteSmokeApiKey,
  expectControlPlaneListContainsId,
} from './control-plane.ts'
import { assert, baseUrl } from './http.ts'

export async function smokeObservabilityDestinationManagementApi(
  managementKey: string,
) {
  const destinationName = `Smoke Langfuse ${Date.now()}`
  let destinationId: string | undefined
  let scopedKeyHash: string | undefined

  try {
    scopedKeyHash = (
      await createSmokeScopedApiKey(managementKey, {
        label: 'observability scope',
        limit: 1,
        requestsPerMinute: 30,
      })
    ).hash

    const createResponse = await fetch(`${baseUrl}/observability/destinations`, {
      body: JSON.stringify({
        api_key_hashes: [scopedKeyHash],
        config: {
          baseUrl: 'https://cloud.langfuse.com',
          publicKey: 'pk-smoke-public-1234',
          secretKey: 'sk-smoke-secret-1234567890',
        },
        enabled: true,
        filter_rules: { sample_only_models: ['openai/gpt-4.1-mini'] },
        name: destinationName,
        privacy_mode: true,
        sampling_rate: 0.25,
        type: 'langfuse',
      }),
      headers: {
        authorization: `Bearer ${managementKey}`,
        'content-type': 'application/json',
      },
      method: 'POST',
    })
    assert(
      createResponse.status === 201,
      `/observability/destinations POST returned ${createResponse.status}`,
    )
    const createBody = (await createResponse.json()) as {
      data?: {
        api_key_hashes?: Array<string> | null
        config?: Record<string, unknown>
        id?: string
        name?: string | null
        privacy_mode?: boolean
        sampling_rate?: number
        type?: string
      }
    }
    destinationId = createBody.data?.id
    assert(
      typeof destinationId === 'string' &&
        createBody.data?.name === destinationName &&
        createBody.data.type === 'langfuse' &&
        createBody.data.privacy_mode === true &&
        createBody.data.sampling_rate === 0.25 &&
        createBody.data.api_key_hashes?.includes(scopedKeyHash),
      '/observability/destinations POST did not return the created destination',
    )
    assert(
      createBody.data.config?.secretKey === 'sk-s...7890' &&
        createBody.data.config.publicKey === 'pk-s...1234',
      '/observability/destinations POST did not mask secret-like config fields',
    )

    const getResponse = await fetch(
      `${baseUrl}/observability/destinations/${destinationId}`,
      {
        headers: { authorization: `Bearer ${managementKey}` },
      },
    )
    assert(
      getResponse.ok,
      `/observability/destinations/{id} GET returned ${getResponse.status}`,
    )
    const getBody = (await getResponse.json()) as {
      data?: { id?: string; config?: Record<string, unknown> }
    }
    assert(
      getBody.data?.id === destinationId &&
        getBody.data.config?.secretKey === 'sk-s...7890',
      '/observability/destinations/{id} GET did not return masked config',
    )

    const patchResponse = await fetch(
      `${baseUrl}/observability/destinations/${destinationId}`,
      {
        body: JSON.stringify({
          enabled: false,
          filter_rules: { sample_only_providers: ['openai'] },
          name: `${destinationName} updated`,
          sampling_rate: 0.5,
        }),
        headers: {
          authorization: `Bearer ${managementKey}`,
          'content-type': 'application/json',
        },
        method: 'PATCH',
      },
    )
    assert(
      patchResponse.ok,
      `/observability/destinations/{id} PATCH returned ${patchResponse.status}`,
    )
    const patchBody = (await patchResponse.json()) as {
      data?: {
        enabled?: boolean
        filter_rules?: Record<string, unknown> | null
        name?: string | null
        sampling_rate?: number
      }
    }
    assert(
      patchBody.data?.enabled === false &&
        patchBody.data.name === `${destinationName} updated` &&
        patchBody.data.sampling_rate === 0.5 &&
        Array.isArray(patchBody.data.filter_rules?.sample_only_providers),
      '/observability/destinations/{id} PATCH did not persist mutable fields',
    )

    await expectObservabilityDestinationListContains(
      '/observability/destinations?limit=100&offset=0',
      managementKey,
      destinationId,
      100,
    )
  } finally {
    if (destinationId) {
      await fetch(`${baseUrl}/observability/destinations/${destinationId}`, {
        headers: { authorization: `Bearer ${managementKey}` },
        method: 'DELETE',
      })
    }
    if (scopedKeyHash) {
      await deleteSmokeApiKey(managementKey, scopedKeyHash)
    }
  }
}

async function expectObservabilityDestinationListContains(
  path: string,
  bearerToken: string,
  destinationId: string,
  expectedLimit: number,
) {
  await expectControlPlaneListContainsId({
    bearerToken,
    expectedLimit,
    id: destinationId,
    label: 'observability destinations',
    path,
  })
}
