import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import pg from 'pg'
import { parseManagedAcceptanceArtifact } from '../src/lib/managed-acceptance-artifact'
import {
  readManagedAuthenticatedAcceptanceConfig,
  safeManagedAuthenticatedAcceptanceReadiness,
} from './managed-authenticated-acceptance-config'

const localReadiness = safeManagedAuthenticatedAcceptanceReadiness(process.env)
if (!localReadiness.ready) {
  process.stdout.write(`${JSON.stringify(localReadiness, null, 2)}\n`)
  process.exit(1)
}
const config = readManagedAuthenticatedAcceptanceConfig(process.env)

// The read-only sandbox preflight is mandatory and runs before this script
// imports the application database or sends any state-changing request.
const sandboxReadinessRaw = execFileSync(
  'pnpm',
  ['--silent', 'managed-sandbox:readiness'],
  {
    encoding: 'utf8',
    env: {
      ...process.env,
      DATABASE_URL: '',
      MIGRATION_DATABASE_URL: '',
    },
  },
)
const sandboxReadiness = JSON.parse(sandboxReadinessRaw) as {
  ready?: boolean
  blockers?: unknown
}
assert.equal(
  sandboxReadiness.ready,
  true,
  `managed sandbox readiness failed: ${JSON.stringify(sandboxReadiness.blockers ?? [])}`,
)

process.env.DATABASE_URL = config.databaseUrl
const sql = new pg.Client({ connectionString: config.databaseUrl })
await sql.connect()

const assertions: Array<{ name: string; passed: boolean }> = []
let createdKey:
  | { id: string; plaintextKey: string; workspaceId: string | null }
  | undefined
let sessionUserId: string | undefined

try {
  const sessionResponse = await appFetch('/api/auth/get-session')
  const sessionBody = (await sessionResponse.json()) as {
    user?: { id?: unknown }
  }
  assert.equal(sessionResponse.status, 200)
  assert.equal(typeof sessionBody.user?.id, 'string')
  sessionUserId = sessionBody.user!.id as string
  record('better_auth_session_is_valid', true)

  const localUser = await sql.query<{ id: string }>(
    'select id from "user" where id=$1 limit 1',
    [sessionUserId],
  )
  assert.equal(localUser.rows[0]?.id, sessionUserId)
  record('session_user_belongs_to_isolated_database', true)

  const catalogResponse = await appFetch('/api/models/callable')
  const catalog = (await catalogResponse.json()) as {
    data?: Array<{ id?: string }>
    source?: string
  }
  assert.equal(catalogResponse.status, 200)
  assert.equal(catalog.source, 'managed_account')
  assert.equal(catalog.data?.some((model) => model.id === 'openai/gpt-4o-mini'), true)
  assert.equal(catalog.data?.some((model) => model.id === 'openai/gpt-image-2'), true)
  record('session_catalog_is_account_scoped_and_managed', true)

  const identity = await sql.query<{
    core_user_id: string
    environment: string
    instance_id: string
    origin: string
  }>(
    `select core_user_id::text, environment, instance_id, origin
       from sub2api_managed_account
      where user_id=$1`,
    [sessionUserId],
  )
  assert.equal(identity.rowCount, 1)
  assert.deepEqual(
    {
      environment: identity.rows[0]?.environment,
      instance_id: identity.rows[0]?.instance_id,
      origin: identity.rows[0]?.origin,
    },
    {
      environment: 'test',
      instance_id: process.env.SUB2API_MANAGED_INSTANCE_ID,
      origin: 'http://127.0.0.1:8091/api/v1',
    },
  )
  record('native_identity_is_created_or_reused_once', true)

  const { getManagedCoreBalance } = await import(
    '#/lib/sub2api-managed-account.server'
  )
  const balance = await getManagedCoreBalance(sessionUserId)
  assert.ok(
    balance && balance.balanceMicroUsd >= 20_000,
    'sandbox session user needs at least 20,000 native micro-USD before inference',
  )
  record('native_test_balance_is_pre_funded', true)

  const createResponse = await appFetch('/api/keys', {
    body: JSON.stringify({ name: `Managed HTTP acceptance ${randomUUID()}` }),
    headers: { 'content-type': 'application/json' },
    method: 'POST',
    mutation: true,
  })
  const created = (await createResponse.json()) as {
    id?: unknown
    plaintextKey?: unknown
    workspaceId?: unknown
  }
  assert.equal(createResponse.status, 200)
  assert.equal(typeof created.id, 'string')
  assert.equal(typeof created.plaintextKey, 'string')
  createdKey = {
    id: created.id as string,
    plaintextKey: created.plaintextKey as string,
    workspaceId:
      typeof created.workspaceId === 'string' ? created.workspaceId : null,
  }
  record('session_created_frontend_api_key_over_http', true)

  const modelsResponse = await bearerFetch('/v1/models', createdKey.plaintextKey)
  assert.equal(modelsResponse.status, 200)
  const models = (await modelsResponse.json()) as { data?: Array<{ id?: string }> }
  assert.equal(models.data?.some((model) => model.id === 'openai/gpt-4o-mini'), true)
  record('api_key_reads_models_over_http', true)

  const chatResponse = await bearerFetch(
    '/v1/chat/completions',
    createdKey.plaintextKey,
    {
      model: 'openai/gpt-4o-mini',
      messages: [{ role: 'user', content: 'managed HTTP acceptance' }],
      max_tokens: 16,
    },
  )
  assert.equal(chatResponse.status, 200, await chatResponse.text())
  assert.equal(chatResponse.headers.get('x-gateway-core'), 'sub2api-managed')
  record('api_key_completes_synthetic_text_over_http', true)

  const imageResponse = await bearerFetch('/images', createdKey.plaintextKey, {
    model: 'openai/gpt-image-2',
    prompt: 'A synthetic routing wheel acceptance fixture',
    size: '1024x1024',
    n: 1,
  })
  const imageBody = await imageResponse.text()
  assert.equal(imageResponse.status, 200, imageBody.slice(0, 200))
  assert.equal(imageResponse.headers.get('x-gateway-core'), 'sub2api-managed')
  assert.match(imageBody, /b64_json/)
  record('api_key_completes_synthetic_image_over_http', true)
} finally {
  if (createdKey) {
    const disableResponse = await appFetch('/api/keys', {
      body: JSON.stringify({
        disabled: true,
        id: createdKey.id,
        workspaceId: createdKey.workspaceId,
      }),
      headers: { 'content-type': 'application/json' },
      method: 'PATCH',
      mutation: true,
    })
    assert.equal(disableResponse.status, 200, await disableResponse.text())
    const rejected = await bearerFetch(
      '/v1/chat/completions',
      createdKey.plaintextKey,
      {
        model: 'openai/gpt-4o-mini',
        messages: [{ role: 'user', content: 'must be rejected' }],
      },
    )
    assert.equal(rejected.status, 403)
    record('disabled_frontend_key_is_rejected_over_http', true)
  }
  await sql.end()
}

const completedArtifact = JSON.stringify({
  object: 'managed_authenticated_http_acceptance',
  status: 'passed',
  completed_at: new Date().toISOString(),
  environment: 'test',
  isolation: 'isolated',
  assertions,
  safety: {
    provider_egress: false,
    real_payment: false,
    secrets_logged: false,
  },
})
// Do not emit an artifact that the release-evidence importer would reject.
parseManagedAcceptanceArtifact(completedArtifact)
process.stdout.write(`${completedArtifact}\n`)

function record(name: string, passed: boolean) {
  assertions.push({ name, passed })
}

async function appFetch(
  path: string,
  init: RequestInit & { mutation?: boolean } = {},
) {
  const headers = new Headers(init.headers)
  headers.set('cookie', config.sessionCookie)
  if (init.mutation) headers.set('origin', config.appBaseUrl)
  return fetch(`${config.appBaseUrl}${path}`, {
    ...init,
    headers,
    redirect: 'error',
    signal: AbortSignal.timeout(30_000),
  })
}

async function bearerFetch(path: string, key: string, body?: unknown) {
  return fetch(`${config.appBaseUrl}${path}`, {
    body: body === undefined ? undefined : JSON.stringify(body),
    headers: {
      authorization: `Bearer ${key}`,
      ...(body === undefined ? {} : { 'content-type': 'application/json' }),
      ...(body === undefined
        ? {}
        : { 'idempotency-key': `managed-auth-${randomUUID()}` }),
    },
    method: body === undefined ? 'GET' : 'POST',
    redirect: 'error',
    signal: AbortSignal.timeout(30_000),
  })
}
