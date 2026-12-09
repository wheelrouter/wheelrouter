import { eq } from 'drizzle-orm'

import { db } from '../../src/db/index.ts'
import { apiKey } from '../../src/db/schema.ts'
import { assert, baseUrl } from './http.ts'

type SmokeScopedApiKey = {
  hash: string
  id: string
  plaintext: string
}

type SmokeScopedApiKeyOptions = {
  allowedModels?: Array<string>
  label: string
  limit?: number
  requestsPerMinute?: number
}

export async function smokeControlPlanePaginationApi(managementKey: string) {
  // These endpoints power the commercial admin surface that sits behind the
  // public OpenRouter-compatible API. A cheap list-only smoke keeps the shared
  // pagination contract stable without creating persistent workspace or policy
  // data on every release gate run.
  const endpoints = [
    { label: 'workspaces', path: '/workspaces?limit=1&offset=0' },
    { label: 'organization members', path: '/organization/members?limit=1&offset=0' },
    { label: 'guardrails', path: '/guardrails?limit=1&offset=0' },
    {
      label: 'guardrail key assignments',
      path: '/guardrails/assignments/keys?limit=1&offset=0',
    },
    {
      label: 'guardrail member assignments',
      path: '/guardrails/assignments/members?limit=1&offset=0',
    },
    {
      label: 'observability destinations',
      path: '/observability/destinations?limit=1&offset=0',
    },
  ]

  for (const endpoint of endpoints) {
    await expectControlPlaneListPagination(endpoint.path, managementKey, endpoint.label)
  }
}

export async function createSmokeScopedApiKey(
  managementKey: string,
  options: SmokeScopedApiKeyOptions,
): Promise<SmokeScopedApiKey> {
  // Smoke-managed keys are intentionally created through the public
  // OpenRouter-style management API. That gives the release gate coverage for
  // both resource lifecycle tests and the key-management surface they depend on.
  const response = await fetch(`${baseUrl}/api/v1/keys`, {
    body: JSON.stringify({
      allowedModels: options.allowedModels,
      canManageKeys: false,
      limit: options.limit,
      name: `Smoke ${options.label} ${Date.now()}`,
      requestsPerMinute: options.requestsPerMinute,
    }),
    headers: {
      authorization: `Bearer ${managementKey}`,
      'content-type': 'application/json',
    },
    method: 'POST',
  })
  assert(response.status === 201, `/api/v1/keys POST returned ${response.status}`)
  const body = (await response.json()) as {
    data?: {
      hash?: string
      limit_exhausted?: boolean
      limit_micro_usd?: number | null
      limit_remaining_micro_usd?: number | null
    }
    key?: string
  }
  assert(
    typeof body.data?.hash === 'string' &&
      typeof body.key === 'string',
    `/api/v1/keys POST did not return a ${options.label} smoke key`,
  )
  assert(
    typeof body.data.limit_exhausted === 'boolean' &&
      (body.data.limit_micro_usd === null ||
        typeof body.data.limit_micro_usd === 'number') &&
      (body.data.limit_remaining_micro_usd === null ||
        typeof body.data.limit_remaining_micro_usd === 'number'),
    `/api/v1/keys POST did not return ${options.label} budget precision fields`,
  )

  const [createdRow] = await db
    .select({ id: apiKey.id })
    .from(apiKey)
    .where(eq(apiKey.keyHash, body.data.hash))
    .limit(1)
  assert(
    typeof createdRow?.id === 'string',
    `/api/v1/keys POST did not persist the ${options.label} smoke key`,
  )

  return { hash: body.data.hash, id: createdRow.id, plaintext: body.key }
}

export async function deleteSmokeApiKey(managementKey: string, keyHash: string) {
  const response = await fetch(`${baseUrl}/api/v1/keys/${keyHash}`, {
    headers: { authorization: `Bearer ${managementKey}` },
    method: 'DELETE',
  })
  assert(response.ok, `/api/v1/keys/${keyHash} DELETE returned ${response.status}`)
}

export async function withSmokeScopedApiKey<T>(
  managementKey: string,
  options: SmokeScopedApiKeyOptions,
  run: (key: SmokeScopedApiKey) => Promise<T>,
) {
  const key = await createSmokeScopedApiKey(managementKey, options)

  try {
    return await run(key)
  } finally {
    await deleteSmokeApiKey(managementKey, key.hash)
  }
}

export async function readCanManageKeys(bearerToken: string) {
  const response = await fetch(`${baseUrl}/api/v1/key`, {
    headers: { authorization: `Bearer ${bearerToken}` },
  })
  assert(response.ok, `/api/v1/key returned ${response.status}`)
  const body = (await response.json()) as { can_manage_keys?: boolean }
  return body.can_manage_keys === true
}

export async function expectControlPlaneListContainsId({
  bearerToken,
  expectedLimit,
  id,
  label,
  path,
}: {
  bearerToken: string
  expectedLimit: number
  id: string
  label: string
  path: string
}) {
  const response = await fetch(`${baseUrl}${path}`, {
    headers: { authorization: `Bearer ${bearerToken}` },
  })
  assert(response.ok, `${path} returned ${response.status}`)
  const body = (await response.json()) as {
    data?: Array<{ id?: string }>
    has_more?: boolean
    limit?: number
    offset?: number
    total_count?: number
  }
  assert(
    Array.isArray(body.data) &&
      body.data.some((item) => item.id === id) &&
      typeof body.total_count === 'number' &&
      typeof body.has_more === 'boolean' &&
      body.limit === expectedLimit &&
      body.offset === 0,
    `${label} did not return the created resource with stable pagination metadata`,
  )
}

async function expectControlPlaneListPagination(
  path: string,
  bearerToken: string,
  label: string,
) {
  const response = await fetch(`${baseUrl}${path}`, {
    headers: { authorization: `Bearer ${bearerToken}` },
  })
  assert(response.ok, `${path} returned ${response.status}`)
  const body = (await response.json()) as {
    data?: Array<unknown>
    has_more?: boolean
    limit?: number
    offset?: number
    total_count?: number
  }

  assert(
    Array.isArray(body.data) &&
      typeof body.total_count === 'number' &&
      typeof body.has_more === 'boolean' &&
      body.limit === 1 &&
      body.offset === 0,
    `${label} did not return stable control-plane pagination metadata`,
  )
}
