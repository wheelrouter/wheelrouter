import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'

import type { FusionRunRecord } from '#/lib/fusion/fusion-runs.server'

import {
  evaluateFusionPersistencePreflight,
  serializeFusionPersistencePreflight,
} from './fusion-persistence-postgres-preflight'

type Check = { name: string; passed: boolean; detail?: unknown }

const preflight = evaluateFusionPersistencePreflight(process.env)
const preflightOnly = process.argv.includes('--preflight')

if (preflightOnly) {
  process.stdout.write(`${JSON.stringify(serializeFusionPersistencePreflight(preflight), null, 2)}\n`)
  if (preflight.status === 'blocked') process.exitCode = 2
  process.exit()
}

if (preflight.status === 'blocked') {
  reportBlocked(preflight.blocker.code, preflight.database, preflight.blocker.target)
  process.exit(2)
}

const databaseUrl = preflight.databaseUrl
process.env.DATABASE_URL = databaseUrl
const { default: pg } = await import('pg')
const sql = new pg.Client({ connectionString: databaseUrl })

try {
  await sql.connect()
  await sql.query('SELECT id FROM fusion_run LIMIT 0')
} catch {
  await sql.end().catch(() => undefined)
  reportBlocked('local_database_or_0099_unavailable', 'explicit_loopback_test_or_preview')
  process.exit(2)
}

const runId = randomUUID()
const ownerId = `fusion-smoke-owner-${runId}`
const foreignUserId = `fusion-smoke-foreign-${runId}`
const workspaceId = `fusion-smoke-workspace-${runId}`
const foreignWorkspaceId = `fusion-smoke-other-workspace-${runId}`
const checks: Check[] = []

try {
  const store = await import('#/lib/fusion/fusion-runs.server')
  const { runWithRequestDatabase } = await import('#/db')
  const now = new Date()
  await sql.query(
    'INSERT INTO "user" (id,name,email,email_verified,created_at,updated_at) VALUES ($1,$2,$3,true,$4,$4),($5,$6,$7,true,$4,$4)',
    [ownerId, 'Fusion smoke owner', `${ownerId}@example.invalid`, now, foreignUserId, 'Fusion smoke foreign', `${foreignUserId}@example.invalid`],
  )
  await sql.query(
    'INSERT INTO workspace (id,user_id,name,slug,created_by,created_at) VALUES ($1,$2,$3,$4,$2,$5),($6,$7,$8,$9,$7,$5)',
    [workspaceId, ownerId, 'Fusion smoke workspace', workspaceId, now, foreignWorkspaceId, foreignUserId, 'Fusion smoke foreign workspace', foreignWorkspaceId],
  )

  const input = fusionInput({
    prompt: 'Evidence round trip',
    userId: ownerId,
    workspaceId,
  })
  const evidenceRun = await store.createFusionRunForUser(input)
  assert.ok(evidenceRun && !('error' in evidenceRun))
  assert.deepEqual(evidenceRun, {
    ...input,
    id: evidenceRun.id,
    createdAt: evidenceRun.createdAt,
    updatedAt: evidenceRun.updatedAt,
  })
  assert.ok(Number.isFinite(evidenceRun.createdAt.getTime()))
  assert.ok(Number.isFinite(evidenceRun.updatedAt.getTime()))
  assert.equal(evidenceRun.candidates[0]?.evidence?.usage?.costMicroUsd, 123)
  assert.deepEqual(evidenceRun.candidates[1]?.recovery, {
    body: 'Retry after provider recovery.',
    kind: 'provider',
  })
  check('cost_and_recovery_evidence_round_trip', true)

  const listed = await store.listFusionRunsForUser({ userId: ownerId, workspaceId })
  const fetched = await store.getFusionRunForUser({ id: evidenceRun.id, userId: ownerId, workspaceId })
  assert.equal(listed[0]?.id, evidenceRun.id)
  assert.equal(fetched?.fused.evidence?.generationId, 'generation-fuser')
  check('create_list_and_get_use_real_store', true)

  // This request owns a new PostgreSQL client, independent of the writer pool.
  await runWithRequestDatabase(databaseUrl, async () => {
    assert.deepEqual(await store.getFusionRunForUser({ id: evidenceRun.id, userId: ownerId, workspaceId }), evidenceRun)
    assert.deepEqual(await store.listFusionRunsForUser({ userId: ownerId, workspaceId }), [evidenceRun])
    return new Response(null)
  })
  const persisted = await sql.query<{
    selected_models: string
    candidates_json: string
    fused_json: string
  }>('SELECT selected_models,candidates_json,fused_json FROM fusion_run WHERE id=$1', [evidenceRun.id])
  assert.equal(persisted.rowCount, 1)
  assert.deepEqual(JSON.parse(persisted.rows[0].selected_models), input.selectedModels)
  assert.deepEqual(JSON.parse(persisted.rows[0].candidates_json), input.candidates)
  assert.deepEqual(JSON.parse(persisted.rows[0].fused_json), input.fused)
  check('fresh_database_connection_reloads_full_record', true)

  // The store accepts resolved scopes; membership authorization belongs to the API.
  const neighbors: FusionRunRecord[] = []
  for (const scope of [
    { userId: foreignUserId, workspaceId },
    { userId: ownerId, workspaceId: foreignWorkspaceId },
    { userId: foreignUserId, workspaceId: foreignWorkspaceId },
  ]) {
    const neighbor = await store.createFusionRunForUser(fusionInput({ prompt: 'Neighbor scope', ...scope }))
    assert.ok(neighbor && !('error' in neighbor))
    neighbors.push(neighbor)
  }
  await assertNeighborsUnchanged()
  assert.deepEqual(await store.listFusionRunsForUser({ userId: ownerId, workspaceId }), [evidenceRun])
  check('list_is_isolated_by_user_and_workspace', true)

  assert.equal(await store.getFusionRunForUser({ id: evidenceRun.id, userId: foreignUserId, workspaceId }), null)
  assert.equal(await store.getFusionRunForUser({ id: evidenceRun.id, userId: ownerId, workspaceId: foreignWorkspaceId }), null)
  assert.equal(await store.deleteFusionRunForUser({ id: evidenceRun.id, userId: foreignUserId, workspaceId }), false)
  assert.equal(await store.deleteFusionRunForUser({ id: evidenceRun.id, userId: ownerId, workspaceId: foreignWorkspaceId }), false)
  assert.deepEqual(await store.getFusionRunForUser({ id: evidenceRun.id, userId: ownerId, workspaceId }), evidenceRun)
  check('cross_user_and_workspace_access_is_denied', true)

  await expectConstraint(
    'INSERT INTO fusion_run SELECT * FROM fusion_run WHERE id=$1',
    [evidenceRun.id],
    '23505',
  )
  for (const column of ['user_id', 'workspace_id'] as const) {
    await expectConstraint(
      `UPDATE fusion_run SET ${column}=$1 WHERE id=$2`,
      [`fusion-smoke-missing-${runId}`, evidenceRun.id],
      '23503',
    )
  }
  for (const column of [
    'id', 'user_id', 'workspace_id', 'prompt', 'selected_models', 'fuser_model',
    'preset', 'candidates_json', 'fused_json', 'status', 'created_at', 'updated_at',
  ]) {
    await expectConstraint(
      `UPDATE fusion_run SET ${column}=NULL WHERE id=$1`,
      [evidenceRun.id],
      '23502',
      column,
    )
  }
  check('postgres_primary_key_foreign_keys_and_not_null_are_enforced', true)

  // Rollback preserves fixtures, and each probe must exercise its own FK cascade.
  for (const parent of ['user', 'workspace'] as const) {
    await sql.query('BEGIN')
    try {
      const deleted = await sql.query(`DELETE FROM "${parent}" WHERE id=$1`, [parent === 'user' ? foreignUserId : workspaceId])
      assert.equal(deleted.rowCount, 1)
      const remaining = await sql.query<{ count: number }>(
        `SELECT count(*)::integer AS count FROM fusion_run WHERE ${parent === 'user' ? 'user_id' : 'workspace_id'}=$1`,
        [parent === 'user' ? foreignUserId : workspaceId],
      )
      assert.equal(remaining.rows[0]?.count, 0)
      const survivingParent = await sql.query(
        `SELECT id FROM "${parent === 'user' ? 'workspace' : 'user'}" WHERE id=$1`,
        [parent === 'user' ? workspaceId : ownerId],
      )
      assert.equal(survivingParent.rowCount, 1)
    } finally {
      await sql.query('ROLLBACK')
    }
  }
  check('postgres_user_and_workspace_deletes_cascade', true)

  // Make eviction deterministic even when several creates share a millisecond.
  await sql.query('UPDATE fusion_run SET created_at=$1,updated_at=$1 WHERE id=$2', [new Date('2000-01-01T00:00:00Z'), evidenceRun.id])
  for (let index = 0; index < 30; index += 1) {
    const created = await store.createFusionRunForUser(fusionInput({
      prompt: `Retention run ${index + 1}`,
      userId: ownerId,
      workspaceId,
    }))
    assert.ok(created && !('error' in created))
  }
  const retained = await store.listFusionRunsForUser({ userId: ownerId, workspaceId })
  const persistedCount = await sql.query<{ count: number }>(
    'SELECT count(*)::integer AS count FROM fusion_run WHERE user_id=$1 AND workspace_id=$2',
    [ownerId, workspaceId],
  )
  assert.equal(retained.length, 30)
  assert.equal(persistedCount.rows[0]?.count, 30)
  assert.equal(await store.getFusionRunForUser({ id: evidenceRun.id, userId: ownerId, workspaceId }), null)
  await assertNeighborsUnchanged()
  check('history_retention_is_capped_at_30', true)
  check('retention_preserves_other_user_and_workspace_scopes', true)

  const corruptId = `fusion-smoke-corrupt-${runId}`
  await sql.query(
    `INSERT INTO fusion_run
      (id,user_id,workspace_id,prompt,selected_models,fuser_model,preset,candidates_json,fused_json,degradation_reason,status,created_at,updated_at)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,NULL,$10,now(),$11)`,
    [corruptId, ownerId, workspaceId, 'Corrupt fixture', '["openai/gpt-5","anthropic/claude-sonnet-4"]', 'openai/gpt-5', 'quality', '{', '{}', 'completed', new Date('2099-01-01T00:00:00.000Z')],
  )
  const withoutCorrupt = await store.listFusionRunsForUser({ userId: ownerId, workspaceId })
  assert.equal(withoutCorrupt.some(({ id }) => id === corruptId), false)
  assert.equal(withoutCorrupt.length, 29)
  assert.equal(await store.getFusionRunForUser({ id: corruptId, userId: ownerId, workspaceId }), null)
  check('corrupted_rows_fail_closed_and_are_skipped', true)

  const deleteTarget = withoutCorrupt[0]
  assert.ok(deleteTarget)
  assert.equal(await store.deleteFusionRunForUser({ id: deleteTarget.id, userId: ownerId, workspaceId }), true)
  assert.equal(await store.getFusionRunForUser({ id: deleteTarget.id, userId: ownerId, workspaceId }), null)
  const deletedRow = await sql.query('SELECT id FROM fusion_run WHERE id=$1', [deleteTarget.id])
  assert.equal(deletedRow.rowCount, 0)
  await assertNeighborsUnchanged()
  check('scoped_delete_removes_the_selected_run', true)

  async function assertNeighborsUnchanged() {
    for (const neighbor of neighbors) {
      const scope = { userId: neighbor.userId, workspaceId: neighbor.workspaceId }
      assert.deepEqual(await store.listFusionRunsForUser(scope), [neighbor])
      assert.deepEqual(await store.getFusionRunForUser({ id: neighbor.id, ...scope }), neighbor)
    }
  }
} catch (error) {
  checks.push({
    detail: error instanceof Error ? { message: error.message, name: error.name } : { message: String(error) },
    name: 'fusion_persistence_acceptance_completed',
    passed: false,
  })
} finally {
  try {
    await sql.query('DELETE FROM fusion_run WHERE user_id = ANY($1::text[])', [[ownerId, foreignUserId]])
    await sql.query('DELETE FROM workspace WHERE id = ANY($1::text[])', [[workspaceId, foreignWorkspaceId]])
    await sql.query('DELETE FROM "user" WHERE id = ANY($1::text[])', [[ownerId, foreignUserId]])
    const remaining = await sql.query<{ count: number }>(
      `SELECT (
        (SELECT count(*) FROM fusion_run WHERE user_id = ANY($1::text[])) +
        (SELECT count(*) FROM workspace WHERE id = ANY($2::text[])) +
        (SELECT count(*) FROM "user" WHERE id = ANY($1::text[]))
      )::integer AS count`,
      [[ownerId, foreignUserId], [workspaceId, foreignWorkspaceId]],
    )
    checks.push({ name: 'fixture_cleanup_completed', passed: remaining.rows[0]?.count === 0 })
  } catch (error) {
    checks.push({
      detail: error instanceof Error ? { message: error.message, name: error.name } : { message: String(error) },
      name: 'fixture_cleanup_completed',
      passed: false,
    })
  }
  await sql.end()
  await (globalThis as typeof globalThis & { pool?: { end: () => Promise<void> } }).pool?.end()
}

const failed = checks.filter(({ passed }) => !passed)
process.stdout.write(`${JSON.stringify({
  checks,
  database: 'loopback',
  object: 'fusion_persistence_postgres_smoke',
  provider_requests: 0,
  ready: failed.length === 0,
  summary: {
    failed_checks: failed.length,
    passed_checks: checks.length - failed.length,
    total_checks: checks.length,
  },
}, null, 2)}\n`)
if (failed.length > 0) process.exitCode = 1

function fusionInput(input: { prompt: string; userId: string; workspaceId: string }) {
  const evidence = (model: string, generationId: string, costMicroUsd: number) => ({
    cacheSourceId: null,
    generationId,
    model,
    provider: model.split('/')[0],
    providerRequestId: `request-${generationId}`,
    providerResponseId: null,
    statusCode: 200,
    upstreamModel: model,
    usage: { completionTokens: 20, costMicroUsd, isByok: false, promptTokens: 10, totalTokens: 30 },
  })
  return {
    candidates: [
      { content: 'OpenAI answer', evidence: evidence('openai/gpt-5', 'generation-openai', 123), error: null, model: 'openai/gpt-5', pending: false, recovery: null },
      { content: '', evidence: null, error: 'Provider unavailable', model: 'anthropic/claude-sonnet-4', pending: false, recovery: { body: 'Retry after provider recovery.', kind: 'provider' } },
    ],
    degradationReason: null,
    fused: { content: 'Fused answer', evidence: evidence('openai/gpt-5', 'generation-fuser', 77), error: null, model: 'openai/gpt-5', pending: false, recovery: null },
    fuserModel: 'openai/gpt-5',
    preset: 'quality',
    selectedModels: ['openai/gpt-5', 'anthropic/claude-sonnet-4'],
    status: 'degraded',
    ...input,
  } as const
}

function check(name: string, passed: boolean, detail?: unknown) {
  checks.push({ name, passed, ...(detail === undefined ? {} : { detail }) })
}

async function expectConstraint(query: string, values: string[], code: string, column?: string) {
  // Always roll back, including when a missing constraint allows the mutation.
  await sql.query('BEGIN')
  try {
    await assert.rejects(sql.query(query, values), (error: unknown) => {
      assert.ok(error instanceof pg.DatabaseError)
      assert.equal(error.code, code)
      assert.equal(error.table, 'fusion_run')
      if (column) assert.equal(error.column, column)
      return true
    })
  } finally {
    await sql.query('ROLLBACK')
  }
}

function reportBlocked(
  code: string,
  database: 'explicit_loopback_test_or_preview' | 'unconfigured' | 'unsafe',
  target?: 'application' | 'database',
) {
  process.stdout.write(`${JSON.stringify({
    blocker: { code, ...(target ? { target } : {}) },
    database,
    object: 'fusion_persistence_postgres_smoke',
    provider_requests: 0,
    ready: false,
    status: 'blocked',
  }, null, 2)}\n`)
}
