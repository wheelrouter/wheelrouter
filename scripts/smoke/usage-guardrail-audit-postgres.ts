import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import type { Client } from 'pg'
import { evaluateFusionPersistencePreflight } from './fusion-persistence-postgres-preflight'

// Run with the local tsx executable after migration 0103 is applied. Only this
// explicit variable is accepted; no runtime configuration or dotenv is loaded.
const databaseUrl = process.env.USAGE_GUARDRAIL_AUDIT_DATABASE_URL?.trim()
const preflight = evaluateFusionPersistencePreflight({
  FUSION_PERSISTENCE_DATABASE_URL: databaseUrl,
})
const object = 'usage_guardrail_audit_postgres_smoke'
if (preflight.status === 'blocked' || /[?#]/.test(databaseUrl ?? '')) {
  console.log(JSON.stringify({
    object,
    passed: false,
    blocker: preflight.status === 'blocked' ? preflight.blocker.code : 'unsafe_local_target',
    database_connections: 0,
  }))
  process.exit(2)
}

const checks: string[] = []
let stage = 'client_setup'
let failureStage: string | undefined
let cleanupFailed = false

async function run(connectionString: string) {
  const { default: pg } = await import('pg')
  function createClient() {
    const client = new pg.Client({
      connectionString,
      connectionTimeoutMillis: 5000,
      statement_timeout: 10000,
      lock_timeout: 5000,
      options: '-c search_path=public',
    })
    // Idle connection failures must not become uncaught errors containing input.
    client.on('error', () => { failureStage ??= stage })
    client.on('notice', () => undefined)
    return client
  }

  const writer = createClient()
  const reader = createClient()
  const userId = randomUUID()
  const defaultUsageId = randomUUID()
  const countedUsageId = randomUUID()
  const usageIds = [defaultUsageId, countedUsageId]
  let fixturesAttempted = false

  async function verifyRows(client: Client) {
    const defaults = await client.query<Counts>(
      `SELECT guardrail_flag_count, guardrail_redaction_count
       FROM public.usage_event WHERE id=$1 AND user_id=$2`,
      [defaultUsageId, userId],
    )
    assert.deepEqual(defaults.rows, [{ guardrail_flag_count: 0, guardrail_redaction_count: 0 }])
    const counted = await client.query<Counts>(
      `SELECT guardrail_flag_count, guardrail_redaction_count
       FROM public.usage_event WHERE id=$1 AND user_id=$2`,
      [countedUsageId, userId],
    )
    assert.deepEqual(counted.rows, [{ guardrail_flag_count: 2, guardrail_redaction_count: 3 }])
  }

  try {
    stage = 'connect'
    await writer.connect()
    stage = 'schema'
    await writer.query(`SELECT guardrail_flag_count, guardrail_redaction_count
                        FROM public.usage_event LIMIT 0`)
    stage = 'fixtures'
    fixturesAttempted = true
    await writer.query('BEGIN')
    // A bare FK identity only: no account, password, session, or login flow.
    await writer.query(
      `INSERT INTO public."user" (id, name, email, email_verified, created_at, updated_at)
       VALUES ($1, 'Guardrail audit fixture', $2, false, now(), now())`,
      [userId, `guardrail-audit-${userId}@example.invalid`],
    )
    // Omit both columns to exercise PostgreSQL defaults rather than supplying 0.
    await writer.query(
      `INSERT INTO public.usage_event (id, user_id, model, provider, status_code)
       VALUES ($1, $2, 'guardrail-audit-fixture', 'fixture', '200')`,
      [defaultUsageId, userId],
    )
    await writer.query(
      `INSERT INTO public.usage_event
       (id, user_id, model, provider, status_code, guardrail_flag_count, guardrail_redaction_count)
       VALUES ($1, $2, 'guardrail-audit-fixture', 'fixture', '200', 2, 3)`,
      [countedUsageId, userId],
    )
    await verifyRows(writer)
    checks.push('actual_usage_event_zero_defaults', 'actual_usage_event_nonzero_counts')
    stage = 'commit'
    await writer.query('COMMIT')
    stage = 'fresh_connection_reload'
    await reader.connect()
    await verifyRows(reader)
    checks.push('committed_defaults_and_nonzero_counts_reloaded_on_fresh_connection')

    stage = 'constraints'
    await writer.query('BEGIN')
    for (const column of ['guardrail_flag_count', 'guardrail_redaction_count'] as const) {
      for (const value of [-1, null]) {
        await writer.query('SAVEPOINT constraint_probe')
        try {
          await assert.rejects(
            // The identifier comes only from the fixed column allowlist above.
            () => writer.query(
              `UPDATE public.usage_event SET ${column}=$1 WHERE id=$2 AND user_id=$3`,
              [value, countedUsageId, userId],
            ),
            (error: unknown) => {
              if (typeof error !== 'object' || error === null
                || !('schema' in error) || error.schema !== 'public'
                || !('table' in error) || error.table !== 'usage_event'
                || !('code' in error)) return false
              if (value === null) {
                // PostgreSQL NOT NULL violations identify the column; 0103
                // does not give these a portable named pg_constraint entry.
                return error.code === '23502' && 'column' in error && error.column === column
              }
              return error.code === '23514' && 'constraint' in error
                && error.constraint === `usage_event_${column}_check`
            },
          )
        } finally {
          await writer.query('ROLLBACK TO SAVEPOINT constraint_probe')
          await writer.query('RELEASE SAVEPOINT constraint_probe')
        }
        checks.push(`${column}_${value === null ? 'null_rejected_by_not_null' : 'negative_rejected_by_named_check'}`)
      }
    }
    await writer.query('ROLLBACK')
    await verifyRows(reader)
    checks.push('constraint_probes_preserve_committed_counts')
  } catch {
    failureStage ??= stage
  } finally {
    // Closing the writer rolls back any unfinished probe/setup transaction.
    // A fresh cleanup connection also handles an uncertain COMMIT response.
    await reader.end().catch(() => { failureStage ??= 'disconnect' })
    await writer.end().catch(() => { failureStage ??= 'disconnect' })
    if (fixturesAttempted) {
      stage = 'cleanup'
      const cleanup = createClient()
      try {
        await cleanup.connect()
        await cleanup.query('BEGIN')
        await cleanup.query(
          'DELETE FROM public.usage_event WHERE id=ANY($1::text[]) AND user_id=$2',
          [usageIds, userId],
        )
        await cleanup.query('DELETE FROM public."user" WHERE id=$1', [userId])
        await cleanup.query('COMMIT')
        const remaining = await cleanup.query<{ present: boolean }>(
          `SELECT EXISTS (SELECT 1 FROM public.usage_event WHERE id=ANY($1::text[]) OR user_id=$2)
            OR EXISTS (SELECT 1 FROM public."user" WHERE id=$2) AS present`,
          [usageIds, userId],
        )
        assert.deepEqual(remaining.rows, [{ present: false }])
        checks.push('uuid_scoped_fixtures_removed')
      } catch {
        cleanupFailed = true
        failureStage ??= 'cleanup'
      } finally {
        await cleanup.end().catch(() => {
          cleanupFailed = true
          failureStage ??= 'cleanup'
        })
      }
    }
  }
}

type Counts = { guardrail_flag_count: number; guardrail_redaction_count: number }

await run(preflight.databaseUrl).catch(() => { failureStage ??= stage })
process.exitCode = failureStage ? 1 : 0
console.log(JSON.stringify({
  object,
  passed: !failureStage,
  ...(failureStage ? { failure_stage: failureStage } : {}),
  cleanup_failed: cleanupFailed,
  checks,
  provider_requests: 0,
  stripe_requests: 0,
  auth_requests: 0,
}, null, 2))
