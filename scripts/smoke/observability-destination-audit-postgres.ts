import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'

type Check = { name: string; passed: boolean }
type CrossWorkspaceResult = 'accepted_by_database' | 'rejected_by_database' | 'not_tested'

const object = 'observability_destination_audit_postgres_smoke'
const checks: Check[] = []
let crossWorkspaceMismatch: CrossWorkspaceResult = 'not_tested'
let failure: { code: string; stage: string } | undefined
let stage = 'preflight'

const databaseUrl = process.env.TEST_DATABASE_URL?.trim()
const databaseTarget = validateDatabaseTarget(databaseUrl)

if (!databaseTarget.ready) {
  report({
    blocker: { code: databaseTarget.code },
    database: databaseTarget.database,
    object,
    provider_requests: 0,
    ready: false,
    status: 'blocked',
  })
  process.exit(2)
}

process.env.DATABASE_URL = databaseUrl
process.env.HTTP_PROXY = ''
process.env.HTTPS_PROXY = ''

const { default: pg } = await import('pg')
const sql = new pg.Client({ connectionString: databaseUrl })

try {
  await sql.connect()
  await sql.query('SELECT id FROM observability_destination_audit_event LIMIT 0')
} catch {
  await sql.end().catch(() => undefined)
  report({
    blocker: { code: 'local_database_or_0102_unavailable' },
    database: 'explicit_loopback_test_or_preview',
    object,
    provider_requests: 0,
    ready: false,
    status: 'blocked',
  })
  process.exit(2)
}

const fixture = {
  actorUserId: randomUUID(),
  cascadeDestinationId: randomUUID(),
  foreignDestinationId: randomUUID(),
  foreignUserId: randomUUID(),
  foreignWorkspaceId: randomUUID(),
  primaryDestinationId: randomUUID(),
  primaryEventId: '',
  primaryUserId: randomUUID(),
  primaryWorkspaceId: randomUUID(),
  workspaceCascadeDestinationId: randomUUID(),
  workspaceCascadeId: randomUUID(),
}
const attemptedEventIds = new Set<string>()

try {
  stage = 'fixture_setup'
  await insertFixtures()
  check('uuid_scoped_fixtures_created', true)

  stage = 'real_store_import'
  const auditStore = await import('#/lib/observability-destination-audit.server')
  const occurredAt = new Date('2026-09-24T21:58:00.000Z')
  stage = 'real_store_write'
  const recorded = await auditStore.recordObservabilityDestinationAuditEventForUser(
    fixture.actorUserId,
    {
      action: 'created',
      destinationId: fixture.primaryDestinationId,
      occurredAt,
      workspaceId: fixture.primaryWorkspaceId,
    },
  )
  fixture.primaryEventId = recorded.id
  attemptedEventIds.add(recorded.id)

  stage = 'bounded_sql_read'
  const listed = await sql.query<{
    action: string
    actor_user_id: string | null
    destination_id: string
    occurred_at: Date
  }>(
    `SELECT action, actor_user_id, destination_id, occurred_at
     FROM observability_destination_audit_event
     WHERE workspace_id=$1 ORDER BY occurred_at DESC, id DESC`,
    [fixture.primaryWorkspaceId],
  )
  assert.equal(listed.rows.length, 1)
  assert.equal(listed.rows[0]?.action, 'created')
  assert.equal(listed.rows[0]?.actor_user_id, fixture.actorUserId)
  assert.equal(listed.rows[0]?.destination_id, fixture.primaryDestinationId)
  assert.ok(listed.rows[0]?.occurred_at instanceof Date)
  assert.ok(Number.isFinite(listed.rows[0]?.occurred_at.getTime()))
  assert.deepEqual(Object.keys(listed.rows[0] ?? {}).sort(), [
    'action',
    'actor_user_id',
    'destination_id',
    'occurred_at',
  ])
  check('real_store_persist_and_bounded_read', true)

  stage = 'real_store_read_projection'
  const projected = await auditStore.listObservabilityDestinationAuditEvents({
    limit: 1,
    workspaceId: fixture.primaryWorkspaceId,
  })
  assert.deepEqual(projected, {
    data: [{
      action: 'created',
      actor_user_id: fixture.actorUserId,
      destination_id: fixture.primaryDestinationId,
      occurred_at: occurredAt.toISOString(),
    }],
    has_more: false,
    limit: 1,
    object: 'observability_destination_audit_events',
    offset: 0,
    total_count: 1,
  })
  check('real_store_read_projection_serializes_timestamp', true)

  stage = 'reconnect_read'
  const reconnect = new pg.Client({ connectionString: databaseUrl })
  try {
    await reconnect.connect()
    const persisted = await reconnect.query<{
      action: string
      actor_user_id: string | null
      destination_id: string
      workspace_id: string
    }>(
      `SELECT action, actor_user_id, destination_id, workspace_id
       FROM observability_destination_audit_event WHERE id=$1`,
      [recorded.id],
    )
    assert.deepEqual(persisted.rows, [
      {
        action: 'created',
        actor_user_id: fixture.actorUserId,
        destination_id: fixture.primaryDestinationId,
        workspace_id: fixture.primaryWorkspaceId,
      },
    ])
    check('reconnect_reads_persisted_event', true)
  } finally {
    await reconnect.end().catch(() => undefined)
  }

  stage = 'filtered_read_projection'
  const filteredEventId = randomUUID()
  attemptedEventIds.add(filteredEventId)
  await insertAuditEvent({
    action: 'disabled',
    actorUserId: fixture.primaryUserId,
    destinationId: fixture.cascadeDestinationId,
    id: filteredEventId,
    workspaceId: fixture.primaryWorkspaceId,
  })
  const actionFiltered = await auditStore.listObservabilityDestinationAuditEvents({
    action: 'created',
    workspaceId: fixture.primaryWorkspaceId,
  })
  assert.deepEqual(actionFiltered.data.map((event) => event.destination_id), [
    fixture.primaryDestinationId,
  ])
  assert.equal(actionFiltered.total_count, 1)
  const destinationFiltered =
    await auditStore.listObservabilityDestinationAuditEvents({
      destinationId: fixture.cascadeDestinationId,
      workspaceId: fixture.primaryWorkspaceId,
    })
  assert.deepEqual(destinationFiltered.data.map((event) => event.action), [
    'disabled',
  ])
  assert.equal(destinationFiltered.total_count, 1)
  check('real_store_filters_share_count_and_page_scope', true)

  stage = 'safe_field_contract'
  const columns = await sql.query<{ column_name: string }>(
    `SELECT column_name FROM information_schema.columns
     WHERE table_schema='public' AND table_name='observability_destination_audit_event'
     ORDER BY column_name`,
  )
  assert.deepEqual(
    columns.rows.map(({ column_name }) => column_name),
    ['action', 'actor_user_id', 'destination_id', 'id', 'occurred_at', 'workspace_id'],
  )
  check('table_contains_only_bounded_audit_fields', true)

  stage = 'database_constraints'
  await expectConstraint('invalid_action_is_rejected', '23514', {
    action: 'renamed',
    actorUserId: fixture.primaryUserId,
    destinationId: fixture.primaryDestinationId,
    workspaceId: fixture.primaryWorkspaceId,
  })
  await expectConstraint('missing_workspace_fk_is_rejected', '23503', {
    action: 'enabled',
    actorUserId: fixture.primaryUserId,
    destinationId: fixture.primaryDestinationId,
    workspaceId: randomUUID(),
  })
  await expectConstraint('missing_destination_fk_is_rejected', '23503', {
    action: 'enabled',
    actorUserId: fixture.primaryUserId,
    destinationId: randomUUID(),
    workspaceId: fixture.primaryWorkspaceId,
  })
  await expectConstraint('missing_actor_fk_is_rejected', '23503', {
    action: 'enabled',
    actorUserId: randomUUID(),
    destinationId: fixture.primaryDestinationId,
    workspaceId: fixture.primaryWorkspaceId,
  })

  stage = 'cross_workspace_observation'
  const mismatchEventId = randomUUID()
  attemptedEventIds.add(mismatchEventId)
  try {
    await insertAuditEvent({
      action: 'enabled',
      actorUserId: fixture.primaryUserId,
      destinationId: fixture.foreignDestinationId,
      id: mismatchEventId,
      workspaceId: fixture.primaryWorkspaceId,
    })
    crossWorkspaceMismatch = 'accepted_by_database'
  } catch (error) {
    if (!isPostgresError(error, '23503')) throw error
    crossWorkspaceMismatch = 'rejected_by_database'
  }
  check(
    'cross_workspace_scope_constraint_rejects_mismatch',
    crossWorkspaceMismatch === 'rejected_by_database',
  )

  stage = 'lifecycle_cleanup_behavior'
  await sql.query('DELETE FROM "user" WHERE id=$1', [fixture.actorUserId])
  const actorLifecycle = await sql.query<{ actor_user_id: string | null }>(
    'SELECT actor_user_id FROM observability_destination_audit_event WHERE id=$1',
    [recorded.id],
  )
  assert.deepEqual(actorLifecycle.rows, [{ actor_user_id: null }])
  check('actor_delete_sets_audit_actor_to_null', true)

  await sql.query('UPDATE observability_destination SET deleted_at=now() WHERE id=$1', [
    fixture.primaryDestinationId,
  ])
  assert.equal(await countAuditEvents({ id: recorded.id }), 1)
  check('soft_deleted_destination_retains_audit_history', true)

  const cascadeEventId = randomUUID()
  attemptedEventIds.add(cascadeEventId)
  await insertAuditEvent({
    action: 'deleted',
    actorUserId: fixture.primaryUserId,
    destinationId: fixture.cascadeDestinationId,
    id: cascadeEventId,
    workspaceId: fixture.primaryWorkspaceId,
  })
  await sql.query('DELETE FROM observability_destination WHERE id=$1', [
    fixture.cascadeDestinationId,
  ])
  assert.equal(await countAuditEvents({ id: cascadeEventId }), 0)
  check('hard_deleted_destination_cascades_audit_history', true)

  const workspaceCascadeEventId = randomUUID()
  attemptedEventIds.add(workspaceCascadeEventId)
  await insertAuditEvent({
    action: 'disabled',
    actorUserId: fixture.foreignUserId,
    destinationId: fixture.workspaceCascadeDestinationId,
    id: workspaceCascadeEventId,
    workspaceId: fixture.workspaceCascadeId,
  })
  await sql.query('DELETE FROM workspace WHERE id=$1', [fixture.workspaceCascadeId])
  assert.equal(await countAuditEvents({ id: workspaceCascadeEventId }), 0)
  const cascadedDestination = await sql.query<{ count: number }>(
    'SELECT count(*)::integer AS count FROM observability_destination WHERE id=$1',
    [fixture.workspaceCascadeDestinationId],
  )
  assert.equal(cascadedDestination.rows[0]?.count, 0)
  check('workspace_delete_cascades_destination_and_audit_history', true)
} catch (error) {
  failure = { code: safeErrorCode(error), stage }
  check('audit_persistence_acceptance_completed', false)
} finally {
  try {
    await sql.query(
      `DELETE FROM observability_destination_audit_event
       WHERE id = ANY($1::text[])
          OR destination_id = ANY($2::text[])
          OR workspace_id = ANY($3::text[])
          OR actor_user_id = ANY($4::text[])`,
      [
        [...attemptedEventIds],
        destinationIds(),
        workspaceIds(),
        userIds(),
      ],
    )
    await sql.query('DELETE FROM observability_destination WHERE id = ANY($1::text[])', [
      destinationIds(),
    ])
    await sql.query('DELETE FROM workspace WHERE id = ANY($1::text[])', [workspaceIds()])
    await sql.query('DELETE FROM "user" WHERE id = ANY($1::text[])', [userIds()])

    const remaining = await sql.query<{ count: number }>(
      `SELECT
        (SELECT count(*) FROM observability_destination_audit_event
          WHERE id = ANY($1::text[]) OR destination_id = ANY($2::text[])
             OR workspace_id = ANY($3::text[]) OR actor_user_id = ANY($4::text[]))
        + (SELECT count(*) FROM observability_destination
          WHERE id = ANY($2::text[]) OR workspace_id = ANY($3::text[]) OR user_id = ANY($4::text[]))
        + (SELECT count(*) FROM workspace
          WHERE id = ANY($3::text[]) OR user_id = ANY($4::text[]))
        + (SELECT count(*) FROM "user" WHERE id = ANY($4::text[])) AS count`,
      [[...attemptedEventIds], destinationIds(), workspaceIds(), userIds()],
    )
    check('exact_fixture_cleanup_completed', Number(remaining.rows[0]?.count ?? -1) === 0)
  } catch (error) {
    failure ??= { code: safeErrorCode(error), stage: 'fixture_cleanup' }
    check('exact_fixture_cleanup_completed', false)
  }
  await sql.end().catch(() => undefined)
  await (globalThis as typeof globalThis & { pool?: { end: () => Promise<void> } }).pool?.end()
}

const failed = checks.filter(({ passed }) => !passed)
report({
  checks,
  cross_workspace_mismatch: crossWorkspaceMismatch,
  database: 'explicit_loopback_test_or_preview',
  external_network_requests: 0,
  ...(failure ? { failure } : {}),
  object,
  provider_requests: 0,
  ready: failed.length === 0,
  summary: {
    failed_checks: failed.length,
    passed_checks: checks.length - failed.length,
    total_checks: checks.length,
  },
})
if (failed.length > 0) process.exitCode = 1

async function insertFixtures() {
  const now = new Date()
  await sql.query(
    `INSERT INTO "user" (id,name,email,email_verified,created_at,updated_at)
     VALUES ($1,$2,$3,true,$4,$4),($5,$6,$7,true,$4,$4),($8,$9,$10,true,$4,$4)`,
    [
      fixture.primaryUserId,
      'Destination audit smoke owner',
      `${fixture.primaryUserId}@example.invalid`,
      now,
      fixture.actorUserId,
      'Destination audit smoke actor',
      `${fixture.actorUserId}@example.invalid`,
      fixture.foreignUserId,
      'Destination audit smoke foreign owner',
      `${fixture.foreignUserId}@example.invalid`,
    ],
  )
  await sql.query(
    `INSERT INTO workspace (id,user_id,name,slug,created_by,created_at)
     VALUES ($1,$2,$3,$4,$2,$5),($6,$7,$8,$9,$7,$5),($10,$7,$11,$12,$7,$5)`,
    [
      fixture.primaryWorkspaceId,
      fixture.primaryUserId,
      'Destination audit smoke workspace',
      fixture.primaryWorkspaceId,
      now,
      fixture.foreignWorkspaceId,
      fixture.foreignUserId,
      'Destination audit smoke foreign workspace',
      fixture.foreignWorkspaceId,
      fixture.workspaceCascadeId,
      'Destination audit smoke cascade workspace',
      fixture.workspaceCascadeId,
    ],
  )
  await sql.query(
    `INSERT INTO observability_destination
      (id,user_id,workspace_id,name,type,encrypted_config,encryption_iv,encryption_tag,created_at,updated_at)
     VALUES
      ($1,$2,$3,'Primary fixture','webhook','fixture','fixture','fixture',$4,$4),
      ($5,$2,$3,'Destination cascade fixture','webhook','fixture','fixture','fixture',$4,$4),
      ($6,$7,$8,'Foreign fixture','webhook','fixture','fixture','fixture',$4,$4),
      ($9,$7,$10,'Workspace cascade fixture','webhook','fixture','fixture','fixture',$4,$4)`,
    [
      fixture.primaryDestinationId,
      fixture.primaryUserId,
      fixture.primaryWorkspaceId,
      now,
      fixture.cascadeDestinationId,
      fixture.foreignDestinationId,
      fixture.foreignUserId,
      fixture.foreignWorkspaceId,
      fixture.workspaceCascadeDestinationId,
      fixture.workspaceCascadeId,
    ],
  )
}

async function insertAuditEvent(input: {
  action: string
  actorUserId: string
  destinationId: string
  id: string
  workspaceId: string
}) {
  return sql.query(
    `INSERT INTO observability_destination_audit_event
      (id,workspace_id,destination_id,actor_user_id,action,occurred_at)
     VALUES ($1,$2,$3,$4,$5,now())`,
    [input.id, input.workspaceId, input.destinationId, input.actorUserId, input.action],
  )
}

async function expectConstraint(
  name: string,
  code: string,
  input: Omit<Parameters<typeof insertAuditEvent>[0], 'id'>,
) {
  const id = randomUUID()
  attemptedEventIds.add(id)
  await sql.query('BEGIN')
  try {
    await assert.rejects(() => insertAuditEvent({ ...input, id }), (error: unknown) =>
      isPostgresError(error, code),
    )
    await sql.query('ROLLBACK')
    check(name, true)
  } catch (error) {
    await sql.query('ROLLBACK').catch(() => undefined)
    throw error
  }
}

async function countAuditEvents(input: { id: string }) {
  const result = await sql.query<{ count: number }>(
    'SELECT count(*)::integer AS count FROM observability_destination_audit_event WHERE id=$1',
    [input.id],
  )
  return result.rows[0]?.count ?? 0
}

function check(name: string, passed: boolean) {
  checks.push({ name, passed })
}

function destinationIds() {
  return [
    fixture.primaryDestinationId,
    fixture.cascadeDestinationId,
    fixture.foreignDestinationId,
    fixture.workspaceCascadeDestinationId,
  ]
}

function workspaceIds() {
  return [fixture.primaryWorkspaceId, fixture.foreignWorkspaceId, fixture.workspaceCascadeId]
}

function userIds() {
  return [fixture.primaryUserId, fixture.actorUserId, fixture.foreignUserId]
}

function isPostgresError(error: unknown, code: string) {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    error.code === code
  )
}

function safeErrorCode(error: unknown) {
  if (typeof error === 'object' && error !== null && 'code' in error) {
    const code = error.code
    if (typeof code === 'string' && /^[A-Z0-9_]{1,32}$/.test(code)) return code
  }
  return error instanceof assert.AssertionError ? 'assertion_failed' : 'operation_failed'
}

function validateDatabaseTarget(value: string | undefined):
  | { ready: true }
  | {
      code: 'test_database_url_missing' | 'test_database_url_not_explicit_loopback_test_or_preview'
      database: 'unconfigured' | 'unsafe'
      ready: false
    } {
  if (!value) {
    return { code: 'test_database_url_missing', database: 'unconfigured', ready: false }
  }

  try {
    const target = new URL(value)
    const isLoopback = ['127.0.0.1', 'localhost', '[::1]'].includes(target.hostname)
    const isPostgres = target.protocol === 'postgres:' || target.protocol === 'postgresql:'
    const isDedicated = /(test|preview)/i.test(decodeURIComponent(target.pathname))
    if (!isLoopback || !isPostgres || !isDedicated || target.search || target.hash) {
      return {
        code: 'test_database_url_not_explicit_loopback_test_or_preview',
        database: 'unsafe',
        ready: false,
      }
    }
  } catch {
    return {
      code: 'test_database_url_not_explicit_loopback_test_or_preview',
      database: 'unsafe',
      ready: false,
    }
  }

  return { ready: true }
}

function report(value: Record<string, unknown>) {
  process.stdout.write(`${JSON.stringify(value, null, 2)}\n`)
}
