import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import { parseEnv } from 'node:util'

assert.equal(process.env.REAL_OPENAI_ACCEPTANCE, '1', 'Real calls require explicit opt-in.')
const base = 'http://127.0.0.1:3002'
const source = parseEnv(await fs.readFile('.env.local', 'utf8'))
const database = new URL(source.DATABASE_URL!)
assert.equal(database.hostname, '127.0.0.1')
assert.equal(database.port, '55479')
database.pathname = '/wheelrouter_local_preview'
Object.assign(process.env, {
  DATABASE_URL: database.toString(),
  SMOKE_BASE_URL: base,
  NODE_ENV: 'development',
  SUB2API_MANAGED_ENABLED: 'false',
})

const [
  { db }, schema, { eq },
  { createApiKeyForUser, revokeApiKeyForUser },
  { getAuthCookie },
  { parseCallableModelCatalogSnapshot },
  { estimateModelCostMicroUsd },
] = await Promise.all([
  import('#/db'), import('#/db/schema'), import('drizzle-orm'),
  import('#/lib/api-keys.server'), import('./auth'),
  import('#/lib/ai/callable-model-catalog'), import('#/lib/ai/models'),
])
const [owner] = await db.select({ id: schema.user.id }).from(schema.user)
  .where(eq(schema.user.email, 'preview@example.invalid')).limit(1)
assert.ok(owner, 'Existing isolated preview user required; no automatic signup or seed.')
const [before] = await db.select().from(schema.creditWallet)
  .where(eq(schema.creditWallet.userId, owner.id))
assert.ok(before && before.balanceMicroUsd > 100_000)
const results: Record<string, unknown>[] = []
let key: Awaited<ReturnType<typeof createApiKeyForUser>> | undefined
let keyRevoked = false
let failure: unknown
let totalCost = 0
let catalogCount = 0
let catalogIds: string[] = []

async function post(body: object, headers: Record<string, string>) {
  return fetch(`${base}/v1/chat/completions`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: base, ...headers },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(60_000),
  })
}

try {
  const cookie = await getAuthCookie({
    authEmail: 'preview@example.invalid', authPassword: 'LocalPreview2026!',
  })
  assert.ok(cookie)
  const preflight = await fetch(`${base}/api/providers/preflight?provider=openai&model=openai%2Fgpt-4.1-nano`, {
    headers: { cookie },
  })
  const facts = await preflight.json()
  assert.equal(facts.providers?.[0]?.base_url_origin, 'https://api.openai.com')
  assert.equal(facts.providers?.[0]?.status, 'ready')

  const response = await fetch(`${base}/api/models/callable`, { headers: { cookie } })
  assert.equal(response.status, 200)
  const catalog = parseCallableModelCatalogSnapshot(await response.json())
  catalogCount = catalog.data.length
  catalogIds = catalog.data.map(model => model.id)
  assert.ok(catalogCount > 5)
  assert.ok(catalog.data.some(model => model.id === 'openai/gpt-4o'))
  assert.ok(!catalog.data.some(model => model.id === 'openai/gpt-4.1-nano'))
  assert.ok(catalog.data.every(model => model.provider === 'openai'))
  assert.ok(catalog.data.every(model => model.catalogEvidence?.eligible?.source === 'openai_user_catalog'))
  assert.ok(catalog.data.every(model => model.catalogEvidence?.live_verified === null))
  key = await createApiKeyForUser(owner.id, {
    name: 'Bounded native catalog integration',
    allowedModels: 'openai/gpt-4o,openai/gpt-4.1',
    monthlyBudgetUsd: 0.02,
    requestsPerMinute: 10,
    tokensPerMinute: 4_000,
  })

  for (const test of [
    { id: 'openai/gpt-4o', stream: false, session: false },
    { id: 'openai/gpt-4.1', stream: true, session: false },
  ]) {
    const expected = String(Math.floor(Math.random() * 400) + 500)
    const body = {
      model: test.id,
      max_tokens: 64,
      stream: test.stream,
      temperature: 0,
      messages: [{ role: 'user', content: `Reply with only the number ${expected}.` }],
    }
    const actual: Response = test.session
      ? await fetch(`${base}/api/chat/completions`, {
          method: 'POST', headers: { cookie, origin: base, 'content-type': 'application/json' },
          body: JSON.stringify(body), signal: AbortSignal.timeout(60_000),
        })
      : await post(body, { authorization: `Bearer ${key.plaintextKey}` })
    if (actual.status !== 200) {
      const failure = await actual.json().catch(() => null) as {
        error?: { code?: unknown; type?: unknown; message?: unknown }
      } | null
      throw new Error(
        `Native ${test.id} returned HTTP ${actual.status}; code=${String(failure?.error?.code ?? 'unknown')}; type=${String(failure?.error?.type ?? 'unknown')}; message=${String(failure?.error?.message ?? 'unavailable').slice(0, 240)}.`,
      )
    }
    const generation = actual.headers.get('x-generation-id')
    assert.ok(generation)
    let content = ''
    let usage: { prompt_tokens: number; completion_tokens: number; total_tokens: number } | undefined
    if (test.stream) {
      assert.match(actual.headers.get('content-type') || '', /text\/event-stream/)
      let done = 0
      for (const line of (await actual.text()).split(/\r?\n/)) {
        if (!line.startsWith('data:')) continue
        const data = line.slice(5).trim()
        if (data === '[DONE]') { done++; continue }
        const frame = JSON.parse(data)
        content += frame.choices?.[0]?.delta?.content || ''
        if (frame.usage) usage = frame.usage
      }
      assert.equal(done, 1)
    } else {
      const json = await actual.json()
      content = json.choices?.[0]?.message?.content || ''
      usage = json.usage
    }
    assert.equal(content.trim(), expected)
    assert.ok(usage && usage.total_tokens > 0)
    const model = catalog.data.find(model => model.id === test.id)!
    const cost = estimateModelCostMicroUsd({
      model, promptTokens: usage.prompt_tokens, completionTokens: usage.completion_tokens,
    })
    const [event] = await db.select().from(schema.usageEvent).where(eq(schema.usageEvent.id, generation))
    assert.ok(event?.providerRequestId)
    assert.equal(event.model, test.id)
    assert.equal(event.totalTokens, usage.total_tokens)
    assert.equal(event.costMicroUsd, cost)
    const [billing] = await db.select().from(schema.inferenceBillingRequest)
      .where(eq(schema.inferenceBillingRequest.generationId, generation))
    assert.equal(billing?.state, 'settled')
    assert.equal(billing.settledPlatformChargeMicroUsd, cost)
    const attempts = await db.select().from(schema.inferenceBillingAttempt)
      .where(eq(schema.inferenceBillingAttempt.billingRequestId, billing.id))
    assert.equal(attempts.length, 1)
    assert.equal(attempts[0]?.state, 'finalized')
    assert.equal(attempts[0]?.upstreamCostEvidence, 'price_calculated')
    const debits = await db.select().from(schema.creditLedger)
      .where(eq(schema.creditLedger.externalId, `usage:${generation}:debit`))
    assert.equal(debits.length, 1)
    assert.equal(debits[0]?.amountMicroUsd, -cost)
    totalCost += cost
    results.push({ model: test.id, stream: test.stream, session: test.session, generation, tokens: usage.total_tokens, costMicroUsd: cost, passed: true })
    console.log(`PASS ${test.id} ${test.session ? 'session' : 'API Key'} ${test.stream ? 'SSE' : 'JSON'} / usage / single debit`)
  }
  const denied = await post({
    model: 'openai/gpt-4.1-mini', max_tokens: 16,
    messages: [{ role: 'user', content: 'Must not dispatch.' }],
  }, { authorization: `Bearer ${key.plaintextKey}` })
  assert.equal(denied.status, 403)
  const [after] = await db.select().from(schema.creditWallet).where(eq(schema.creditWallet.userId, owner.id))
  assert.equal(before.balanceMicroUsd - after!.balanceMicroUsd, totalCost)
} catch (error) {
  failure = error
} finally {
  if (key) {
    await revokeApiKeyForUser(owner.id, key.id, null, { actorApiKeyId: null })
    keyRevoked = true
  }
  await fs.mkdir('.artifacts/native-model-integration-20261031', { recursive: true })
  await fs.writeFile('.artifacts/native-model-integration-20261031/result.json', JSON.stringify({
    checkedAt: new Date().toISOString(), catalogCount, catalogIds, keyRevoked,
    totalCalculatedChargeMicroUsd: totalCost, results,
    scope: 'Two real text calls; isolated granted credits; calculated token pricing, not supplier invoices or certification of every advertised model.',
    passed: !failure,
    error: failure instanceof Error ? failure.message : failure ? 'acceptance_failed' : null,
  }, null, 2))
}
if (failure) { console.error(failure instanceof Error ? failure.message : 'Acceptance failed.'); process.exit(1) }
console.log(`PASS catalog=${catalogCount}; calls=${results.length}; key revoked; charge=${totalCost} microUSD`)
process.exit(0)
