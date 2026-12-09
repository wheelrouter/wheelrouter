import assert from 'node:assert/strict'
import { createHash, randomUUID } from 'node:crypto'
import { createServer } from 'node:http'
import { once } from 'node:events'
import pg from 'pg'

const connection = process.env.TEST_DATABASE_URL?.trim()
if (!connection) throw new Error('TEST_DATABASE_URL is required.')
const target = new URL(connection)
if (!['postgres:', 'postgresql:'].includes(target.protocol) ||
    !['127.0.0.1', 'localhost', '[::1]'].includes(target.hostname) ||
    !/(test|smoke)/i.test(target.pathname) || target.search) {
  throw new Error('Use a dedicated migrated loopback test database without connection overrides.')
}
process.env.DATABASE_URL = connection
process.env.HTTP_PROXY = ''
process.env.HTTPS_PROXY = ''
process.env.OPENAI_API_KEY = 'synthetic-local-provider-fixture'
process.env.BILLING_ENVIRONMENT = 'test'
process.env.STRIPE_SECRET_KEY = 'sk_test_local_fixture_not_a_credential'
const sql = new pg.Client({ connectionString: connection })
await sql.connect()
let userId = randomUUID()
let keyId = randomUUID()
const fixtureUsers = [userId]
let secret = `sk-agw_${randomUUID()}`
let behavior = 'json'
const payloads: Array<Record<string, unknown>> = []
const server = createServer(async (request, response) => {
  const chunks: Buffer[] = []
  for await (const chunk of request) chunks.push(Buffer.from(chunk))
  const body = JSON.parse(Buffer.concat(chunks).toString()) as Record<string, unknown>
  payloads.push(body)
  if (behavior === 'disconnect') {
    request.socket.destroy()
    return
  }
  const status = behavior === 'incomplete' ? 'incomplete' : 'completed'
  const usage = behavior === 'missing' || behavior === 'stream-missing'
    ? undefined : { input_tokens: 2, output_tokens: 3, total_tokens: 5 }
  const result = { id: 'fixture-response', model: body.model, status, output: [], usage }
  if (body.stream) {
    response.writeHead(200, { 'content-type': 'text/event-stream' })
    if (behavior === 'cancel') {
      response.write('event: response.created\ndata: {"type":"response.created","sequence_number":0}\n\n')
      return
    }
    response.end(`event: response.${status}\ndata: ${JSON.stringify({ type: `response.${status}`, response: result, sequence_number: 0 })}\n\n`)
  } else {
    response.writeHead(200, { 'content-type': 'application/json' })
    response.end(JSON.stringify(result))
  }
})
try {
  await sql.query('SELECT admission_id FROM api_key_token_reservation LIMIT 0')
  await sql.query('INSERT INTO "user" (id,name,email,email_verified,created_at,updated_at) VALUES ($1,$2,$3,true,now(),now())', [userId, 'Responses fixture', `${userId}@example.test`])
  await sql.query('INSERT INTO api_key (id,name,key_hash,key_prefix,key_last4,user_id,tokens_per_minute) VALUES ($1,$2,$3,$4,$5,$6,100000)', [keyId, 'Responses fixture', createHash('sha256').update(secret).digest('hex'), 'sk-agw_', 'test', userId])
  await sql.query('INSERT INTO credit_wallet (id,user_id,balance_micro_usd,test_balance_micro_usd) VALUES ($1,$2,0,1000000)', [randomUUID(), userId])
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const address = server.address()
  if (!address || typeof address === 'string') throw new Error('Missing fixture port.')
  process.env.OPENAI_BASE_URL = `http://127.0.0.1:${address.port}/v1`
  const { handleResponsesApiPost } = await import('../src/lib/ai/responses-api.server')
  const { runWithRequestDatabase } = await import('../src/db/index')
  async function send(extra: Record<string, unknown> = {}, idempotencyKey?: string) {
    return runWithRequestDatabase(connection!, () => handleResponsesApiPost(new Request('http://gateway.test/v1/responses', {
      method: 'POST', headers: {
        authorization: `Bearer ${secret}`, 'content-type': 'application/json',
        ...(idempotencyKey ? { 'idempotency-key': idempotencyKey } : {}),
      }, body: JSON.stringify({ model: 'openai/gpt-4.1-mini', input: 'hello', ...extra }),
    })))
  }
  async function facts(generationId: string) {
    const request = await sql.query('SELECT id,state,authorized_platform_charge_micro_usd FROM inference_billing_request WHERE generation_id=$1', [generationId])
    assert.equal(request.rows.length, 1)
    const usage = await sql.query('SELECT cost_micro_usd,status_code,stream_accounting_state FROM usage_event WHERE id=$1', [generationId])
    const debits = await sql.query("SELECT amount_micro_usd FROM credit_ledger WHERE usage_event_id=$1 AND type='debit'", [generationId])
    return { request: request.rows[0], usage: usage.rows[0], debits: debits.rows }
  }
  const results: Array<Record<string, unknown>> = []
  for (const stream of [false, true]) {
    const response = await send({ stream })
    assert.equal(response.status, 402, await response.text())
    assert.equal(payloads.length, 0)
  }
  results.push({ name: 'zero_live_balance_json_and_stream', status: 402, dispatches: 0 })
  await sql.query('UPDATE credit_wallet SET balance_micro_usd=1000000 WHERE user_id=$1', [userId])
  await sql.query("INSERT INTO credit_ledger (id,user_id,type,amount_micro_usd,balance_after_micro_usd) VALUES ($1,$2,'grant',1000000,1000000)", [randomUUID(), userId])
  for (const provider of [{ ignore: ['openai'] }, { only: ['anthropic'] }, { max_price: { prompt: 0 } }, { zdr: true }]) {
    const response = await send({ provider })
    assert.ok(response.status >= 400)
    await response.text()
    assert.equal(payloads.length, 0)
  }
  results.push({ name: 'provider_constraints', cases: 4, dispatches: 0 })
  for (const scenario of ['json', 'stream', 'incomplete']) {
    behavior = scenario
    const idempotencyKey = `responses-fixture-${scenario}`
    const response = await send({ stream: scenario !== 'json', provider: { only: ['openai'] } }, idempotencyKey)
    assert.equal(response.status, 200)
    await response.text()
    const state = await facts(response.headers.get('x-generation-id')!)
    assert.equal(state.request.state, 'settled')
    assert.equal(state.usage.cost_micro_usd, 6)
    assert.equal(state.debits.length, 1)
    assert.equal(state.debits[0].amount_micro_usd, -6)
    assert.equal(payloads.at(-1)?.max_output_tokens, 1024)
    const dispatched = payloads.length
    const replay = await send({ stream: scenario !== 'json' }, idempotencyKey)
    assert.equal(replay.status, 409, await replay.text())
    assert.equal(payloads.length, dispatched)
    results.push({ name: scenario, billingState: 'settled', costMicroUsd: 6, debits: 1, replayStatus: 409 })
  }
  for (const scenario of ['missing', 'stream-missing', 'cancel', 'disconnect']) {
    // Unknown cost correctly blocks this account's finite quota. Use an
    // independent disposable account for each unknown-outcome scenario.
    userId = randomUUID()
    keyId = randomUUID()
    secret = `sk-agw_${randomUUID()}`
    fixtureUsers.push(userId)
    await sql.query('INSERT INTO "user" (id,name,email,email_verified,created_at,updated_at) VALUES ($1,$2,$3,true,now(),now())', [userId, 'Responses fixture', `${userId}@example.test`])
    await sql.query('INSERT INTO api_key (id,name,key_hash,key_prefix,key_last4,user_id,tokens_per_minute) VALUES ($1,$2,$3,$4,$5,$6,100000)', [keyId, 'Responses fixture', createHash('sha256').update(secret).digest('hex'), 'sk-agw_', 'test', userId])
    await sql.query('INSERT INTO credit_wallet (id,user_id,balance_micro_usd,test_balance_micro_usd) VALUES ($1,$2,1000000,1000000)', [randomUUID(), userId])
    await sql.query("INSERT INTO credit_ledger (id,user_id,type,amount_micro_usd,balance_after_micro_usd) VALUES ($1,$2,'grant',1000000,1000000)", [randomUUID(), userId])
    behavior = scenario
    const response = await send({ stream: scenario === 'stream-missing'  || scenario === 'cancel' })
    if (scenario === 'cancel') await response.body!.cancel()
    else {
      const body = await response.text()
      if (scenario === 'missing') assert.equal(JSON.parse(body).usage.cost_micro_usd, null)
    }
    assert.ok(response.headers.get('x-generation-id'), `${scenario}: HTTP ${response.status}`)
    const state = await facts(response.headers.get('x-generation-id')!)
    assert.equal(state.request.state, 'pending_reconciliation', scenario)
    assert.equal(state.usage.cost_micro_usd, null)
    assert.equal(state.debits.length, 0)
    results.push({ name: scenario, billingState: state.request.state, costMicroUsd: null, debits: 0 })
  }
  const wallet = await sql.query('SELECT balance_micro_usd,test_balance_micro_usd FROM credit_wallet WHERE user_id=$1', [userId])
  const ledger = await sql.query('SELECT sum(amount_micro_usd)::bigint AS balance FROM credit_ledger WHERE user_id=$1', [userId])
  assert.equal(wallet.rows[0].balance_micro_usd, Number(ledger.rows[0].balance))
  assert.equal(wallet.rows[0].test_balance_micro_usd, 1000000)
  console.log(JSON.stringify({ passed: true, results, walletEqualsLedger: true }, null, 2))
} finally {
  server.closeAllConnections()
  if (server.listening) await new Promise<void>((resolve) => server.close(() => resolve()))
  try {
    const { deleteFixtureUsers } = await import('./lib/delete-fixture-users')
    await deleteFixtureUsers(fixtureUsers)
  } finally {
    await sql.end()
    const globalPool = (globalThis as { pool?: pg.Pool }).pool
    await globalPool?.end()
  }
}
