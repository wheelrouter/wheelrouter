import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { evaluateFusionPersistencePreflight } from './fusion-persistence-postgres-preflight'

const preflight = evaluateFusionPersistencePreflight({
  FUSION_PERSISTENCE_DATABASE_URL: process.env.PROVIDER_CHANNEL_BILLING_DATABASE_URL,
})
if (preflight.status === 'blocked') {
  console.log(JSON.stringify({ passed: false, blocker: preflight.blocker.code, database_connections: 0 }))
  process.exit(2)
}
const { default: pg } = await import('pg')
const sql = new pg.Client({ connectionString: preflight.databaseUrl, connectionTimeoutMillis: 5000 })
const reader = new pg.Client({ connectionString: preflight.databaseUrl, connectionTimeoutMillis: 5000 })
const userId = `channel-attribution-test-${randomUUID()}`
const requestId = randomUUID()
const attemptId = randomUUID()
const usageId = randomUUID()
const channelId = `deleted-channel-${randomUUID()}`
const checks: string[] = []
let connected = false
let fixtures = false
let stage = 'connect'

try {
  await sql.connect()
  connected = true
  stage = 'schema'
  await sql.query('SELECT provider_channel_id FROM inference_billing_attempt LIMIT 0')
  await sql.query('SELECT inference_billing_attempt_id FROM usage_event LIMIT 0')
  stage = 'fixtures'
  await sql.query('BEGIN')
  await sql.query('INSERT INTO "user" (id,name,email,email_verified,created_at,updated_at) VALUES ($1,$2,$3,true,now(),now())', [userId, 'Attribution fixture', `${userId}@example.invalid`])
  await sql.query('INSERT INTO inference_billing_request (id,generation_id,user_id,api_surface,authorized_platform_charge_micro_usd) VALUES ($1,$2,$3,$4,0)', [requestId, usageId, userId, 'chat'])
  const price = { schemaVersion: 1, id: 'fixture', modelId: 'fixture-model', provider: 'fixture-provider', upstreamPricing: {}, platformChargePricing: {} }
  await sql.query('INSERT INTO inference_billing_attempt (id,billing_request_id,attempt_index,model_id,provider,funding_kind,price_snapshot,provider_channel_id) VALUES ($1,$2,0,$3,$4,$5,$6,$7)', [attemptId, requestId, price.modelId, price.provider, 'platform', price, channelId])
  await sql.query('INSERT INTO usage_event (id,user_id,model,provider,status_code,inference_billing_attempt_id) VALUES ($1,$2,$3,$4,$5,$6)', [usageId, userId, price.modelId, price.provider, '200', attemptId])
  await sql.query('COMMIT')
  fixtures = true
  stage = 'reload'
  await reader.connect()
  const loaded = await reader.query('SELECT a.provider_channel_id,u.inference_billing_attempt_id FROM usage_event u JOIN inference_billing_attempt a ON a.id=u.inference_billing_attempt_id WHERE u.id=$1', [usageId])
  assert.equal(loaded.rows.length, 1)
  assert.equal(loaded.rows[0].provider_channel_id, channelId)
  assert.equal(loaded.rows[0].inference_billing_attempt_id, attemptId)
  checks.push('committed_attribution_reloaded_on_independent_connection', 'channel_snapshot_needs_no_live_configuration')
  stage = 'constraints'
  await sql.query('BEGIN')
  for (const value of ['', '   ']) {
    await rejectsConstraint('UPDATE inference_billing_attempt SET provider_channel_id=$1 WHERE id=$2', [value, attemptId], '23514', 'inference_billing_attempt_provider_channel_id_check')
  }
  checks.push('blank_channel_ids_rejected')
  await rejectsConstraint('UPDATE usage_event SET inference_billing_attempt_id=$1 WHERE id=$2', [randomUUID(), usageId], '23503', 'usage_event_inference_billing_attempt_fk')
  checks.push('dangling_attempt_reference_rejected')
  await rejectsConstraint('DELETE FROM inference_billing_attempt WHERE id=$1', [attemptId], '23503', 'usage_event_inference_billing_attempt_fk')
  checks.push('referenced_attempt_delete_restricted')
  await sql.query('UPDATE inference_billing_attempt SET provider_channel_id=NULL WHERE id=$1', [attemptId])
  await sql.query('UPDATE usage_event SET inference_billing_attempt_id=NULL WHERE id=$1', [usageId])
  checks.push('historical_null_attribution_allowed')
  await sql.query('ROLLBACK')
  const restored = await reader.query('SELECT inference_billing_attempt_id FROM usage_event WHERE id=$1', [usageId])
  assert.equal(restored.rows[0].inference_billing_attempt_id, attemptId)
  checks.push('constraint_probes_preserve_committed_attribution')
} catch {
  process.exitCode = 1
} finally {
  await reader.end().catch(() => undefined)
  if (connected) {
    try {
      await sql.query('ROLLBACK')
      if (fixtures) {
        await sql.query('BEGIN')
        await sql.query('DELETE FROM usage_event WHERE id=$1 AND user_id=$2', [usageId, userId])
        await sql.query('DELETE FROM inference_billing_attempt WHERE id=$1 AND billing_request_id=$2', [attemptId, requestId])
        await sql.query('DELETE FROM inference_billing_request WHERE id=$1 AND user_id=$2', [requestId, userId])
        await sql.query('DELETE FROM "user" WHERE id=$1', [userId])
        await sql.query('COMMIT')
      }
    } catch {
      stage = 'cleanup'
      process.exitCode = 1
    }
  }
  await sql.end().catch(() => undefined)
}
console.log(JSON.stringify({
  object: 'provider_channel_billing_attribution_postgres_smoke',
  passed: !process.exitCode,
  ...(process.exitCode ? { failure_stage: stage } : {}),
  checks,
  provider_requests: 0,
  stripe_requests: 0,
}, null, 2))

async function rejectsConstraint(query: string, values: string[], code: string, constraint: string) {
  await sql.query('SAVEPOINT constraint_probe')
  await assert.rejects(() => sql.query(query, values), (error: unknown) => (
    typeof error === 'object' && error !== null && 'code' in error && error.code === code
    && 'constraint' in error && error.constraint === constraint
  ))
  await sql.query('ROLLBACK TO SAVEPOINT constraint_probe')
}
