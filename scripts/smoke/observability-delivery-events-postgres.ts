import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'

type Check = { name: string; passed: boolean }
type ConstraintExpectation = { constraint?: string; rejected: boolean }

const OBJECT = 'observability_delivery_events_postgres_smoke'
const databaseUrl = process.env.OBSERVABILITY_DELIVERY_EVENTS_DATABASE_URL?.trim()
const checks: Check[] = []

if (!databaseUrl) {
  reportBlocked('database_url_unconfigured')
  process.exit(2)
}

let parsedUrl: URL
try {
  parsedUrl = new URL(databaseUrl)
} catch {
  reportBlocked('database_url_invalid')
  process.exit(2)
}

const loopbackHosts = new Set(['127.0.0.1', '::1', 'localhost'])
const databaseName = decodeURIComponent(parsedUrl.pathname.replace(/^\//, ''))
if (
  !['postgres:', 'postgresql:'].includes(parsedUrl.protocol) ||
  !loopbackHosts.has(parsedUrl.hostname) ||
  !/(?:^|[_-])(test|preview)(?:$|[_-])/i.test(databaseName)
) {
  reportBlocked('database_url_not_explicit_loopback_test_or_preview')
  process.exit(2)
}

process.env.DATABASE_URL = databaseUrl
const { default: pg } = await import('pg')
const sql = new pg.Client({ connectionString: databaseUrl })

try {
  await sql.connect()
  await sql.query('SELECT id FROM observability_delivery_event LIMIT 0')
} catch {
  await sql.end().catch(() => undefined)
  reportBlocked('local_database_or_0101_unavailable')
  process.exit(2)
}

const scope = randomUUID()
const ownerId = `observability-smoke-owner-${scope}`
const foreignUserId = `observability-smoke-foreign-${scope}`
const workspaceId = `observability-smoke-workspace-${scope}`
const foreignWorkspaceId = `observability-smoke-foreign-workspace-${scope}`
const destinationId = `observability-smoke-destination-${scope}`
const directMismatchId = `observability-smoke-mismatch-${scope}`
let failureCode: string | undefined
let crossTenantMismatchAccepted: boolean | null = null
let projectionRuntime: 'passed' | 'timestamp_serialization_failed' | 'unknown_failure' | 'not_observed' = 'not_observed'
let projectionFailureStage: string | undefined
let stage = 'fixture_setup'

try {
  stage = 'real_store_import'
  const store = await import('#/lib/observability-delivery-history.server')
  const now = new Date()
  stage = 'user_fixture_setup'
  await sql.query(
    `INSERT INTO "user" (id,name,email,email_verified,created_at,updated_at)
     VALUES ($1,$2,$3,true,$4,$4),($5,$6,$7,true,$4,$4)`,
    [
      ownerId,
      'Observability smoke owner',
      `${ownerId}@example.invalid`,
      now,
      foreignUserId,
      'Observability smoke foreign user',
      `${foreignUserId}@example.invalid`,
    ],
  )
  stage = 'workspace_fixture_setup'
  await sql.query(
    `INSERT INTO workspace (id,user_id,name,slug,created_by,created_at)
     VALUES ($1,$2,$3,$4,$2,$5),($6,$7,$8,$9,$7,$5)`,
    [
      workspaceId,
      ownerId,
      'Observability smoke workspace',
      workspaceId,
      now,
      foreignWorkspaceId,
      foreignUserId,
      'Observability smoke foreign workspace',
      foreignWorkspaceId,
    ],
  )
  stage = 'destination_fixture_setup'
  await sql.query(
    `INSERT INTO observability_destination
      (id,user_id,workspace_id,name,type,enabled,privacy_mode,sampling_rate_ppm,
       encrypted_config,encryption_iv,encryption_tag,created_at,updated_at)
     VALUES ($1,$2,$3,$4,'webhook',true,true,1000000,$5,$6,$7,$8,$8)`,
    [
      destinationId,
      ownerId,
      workspaceId,
      'Observability smoke destination',
      'smoke-config',
      'smoke-iv',
      'smoke-tag',
      now,
    ],
  )

  stage = 'real_store_write'
  const deliveredAt = new Date('2026-01-02T03:04:05.000Z')
  const failedAt = new Date('2026-01-02T03:05:05.000Z')
  // Extra caller fields must never become persisted or projected history.
  const deliveredInput = {
    attemptCount: 1,
    destinationId,
    occurredAt: deliveredAt,
    status: 'delivered' as const,
    userId: ownerId,
    workspaceId,
    payload: { input: 'synthetic-payload-marker' },
    url: 'https://collector.example.invalid/synthetic-marker',
    headers: { 'x-smoke-marker': 'synthetic-header-marker' },
    secret: 'synthetic-secret-marker',
    rawError: 'synthetic-raw-error-marker',
  }
  assert.equal(
    await store.recordObservabilityDeliveryHistory(deliveredInput),
    true,
  )
  assert.equal(
    await store.recordObservabilityDeliveryHistory({
      ...deliveredInput,
      attemptCount: 3,
      errorCode: 'timeout',
      occurredAt: failedAt,
      status: 'failed',
    }),
    true,
  )
  check('real_store_persists_terminal_outcomes', true)

  // Discard the writer's pool/database so the public store must reload from
  // PostgreSQL through a fresh connection, not the writer's runtime state.
  stage = 'writer_disconnect'
  await closeStoreDatabase()
  stage = 'safe_projection_lookup'
  try {
    const history = await store.listObservabilityDeliveryHistoryForUser(ownerId, {
      destinationId,
      limit: 1,
      workspaceId,
    })
    stage = 'safe_projection_shape'
    assert.ok(history)
    assert.equal(history.total_count, 2)
    assert.equal(history.data.length, 1)
    assert.equal(history.has_more, true)
    assert.deepEqual(Object.keys(history.data[0] ?? {}).sort(), [
      'attempt_count',
      'error_code',
      'occurred_at',
      'status',
    ])
    stage = 'safe_projection_values'
    assert.deepEqual(history.data[0], {
      attempt_count: 3,
      error_code: 'timeout',
      occurred_at: failedAt.toISOString(),
      status: 'failed',
    })
    assert.deepEqual(Object.keys(history).sort(), [
      'data', 'has_more', 'limit', 'object', 'offset', 'total_count',
    ])
    assert.equal(history.limit, 1)
    assert.equal(history.offset, 0)
    assert.equal(history.object, 'observability_delivery_history')
    const secondPage = await store.listObservabilityDeliveryHistoryForUser(ownerId, {
      destinationId, limit: 1, offset: 1, workspaceId,
    })
    assert.deepEqual(secondPage, {
      data: [{
        attempt_count: 1,
        error_code: null,
        occurred_at: deliveredAt.toISOString(),
        status: 'delivered',
      }],
      has_more: false,
      limit: 1,
      object: 'observability_delivery_history',
      offset: 1,
      total_count: 2,
    })
    projectionRuntime = 'passed'
    check('history_projection_is_bounded_and_safe', true)
  } catch (error) {
    projectionFailureStage = stage
    projectionRuntime =
      error instanceof TypeError && error.message.includes('toISOString')
        ? 'timestamp_serialization_failed'
        : 'unknown_failure'
    check('history_projection_is_bounded_and_safe', false)
  }

  stage = 'tenant_scope'
  assert.equal(
    await store.listObservabilityDeliveryHistoryForUser(foreignUserId, {
      destinationId,
      workspaceId,
    }),
    null,
  )
  assert.equal(
    await store.listObservabilityDeliveryHistoryForUser(ownerId, {
      destinationId,
      workspaceId: foreignWorkspaceId,
    }),
    null,
  )
  assert.equal(
    await store.recordObservabilityDeliveryHistory({
      attemptCount: 1,
      destinationId,
      status: 'delivered',
      userId: foreignUserId,
      workspaceId,
    }),
    false,
  )
  assert.equal(
    await store.recordObservabilityDeliveryHistory({
      attemptCount: 1,
      destinationId,
      status: 'delivered',
      userId: ownerId,
      workspaceId: foreignWorkspaceId,
    }),
    false,
  )
  check('real_store_enforces_user_and_workspace_scope', true)

  stage = 'reconnect_read'
  const reconnect = new pg.Client({ connectionString: databaseUrl })
  try {
    await reconnect.connect()
    const persisted = await reconnect.query<{
      event: { id: string; occurred_at: string } & Record<string, unknown>
    }>(
      `SELECT to_jsonb(event) AS event
       FROM observability_delivery_event AS event
       WHERE destination_id=$1
       ORDER BY occurred_at,id`,
      [destinationId],
    )
    // Inspect complete stored rows, not a SELECT that could hide new sensitive columns.
    for (const { event } of persisted.rows) {
      assert.deepEqual(Object.keys(event).sort(), [
        'attempt_count', 'destination_id', 'error_code', 'id',
        'occurred_at', 'status', 'user_id', 'workspace_id',
      ])
      assert.match(event.id, /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i)
    }
    assert.equal(new Set(persisted.rows.map(({ event }) => event.id)).size, 2)
    assert.deepEqual(persisted.rows.map(({ event: { id, occurred_at, ...metadata } }) => ({
      ...metadata,
      // Migration 0101 stores a UTC timestamp without a timezone suffix.
      occurred_at: new Date(`${occurred_at}Z`).toISOString(),
    })), [
      {
        attempt_count: 1, error_code: null, status: 'delivered',
        destination_id: destinationId, user_id: ownerId, workspace_id: workspaceId,
        occurred_at: deliveredAt.toISOString(),
      },
      {
        attempt_count: 3, error_code: 'timeout', status: 'failed',
        destination_id: destinationId, user_id: ownerId, workspace_id: workspaceId,
        occurred_at: failedAt.toISOString(),
      },
    ])
    check('persist_reconnect_and_read', true)
    check('stored_history_contains_only_allowed_metadata', true)
  } finally {
    await reconnect.end().catch(() => undefined)
  }

  stage = 'check_constraints'
  const invalidStatus = await expectConstraint('observability_delivery_event_status_check', [
    `INSERT INTO observability_delivery_event
      (id,destination_id,user_id,workspace_id,status,error_code,attempt_count)
     VALUES ($1,$2,$3,$4,'pending',NULL,1)`,
    [`observability-smoke-invalid-status-${scope}`, destinationId, ownerId, workspaceId],
  ])
  const invalidErrorCode = await expectConstraint(
    'observability_delivery_event_error_code_check',
    [
      `INSERT INTO observability_delivery_event
        (id,destination_id,user_id,workspace_id,status,error_code,attempt_count)
       VALUES ($1,$2,$3,$4,'failed','secret-error',1)`,
      [`observability-smoke-invalid-error-${scope}`, destinationId, ownerId, workspaceId],
    ],
  )
  const invalidAttemptCount = await expectConstraint(
    'observability_delivery_event_attempt_count_check',
    [
      `INSERT INTO observability_delivery_event
        (id,destination_id,user_id,workspace_id,status,error_code,attempt_count)
       VALUES ($1,$2,$3,$4,'failed','unknown',0)`,
      [`observability-smoke-invalid-attempt-${scope}`, destinationId, ownerId, workspaceId],
    ],
  )
  const excessiveAttemptCount = await expectConstraint(
    'observability_delivery_event_attempt_count_check',
    [
      `INSERT INTO observability_delivery_event
        (id,destination_id,user_id,workspace_id,status,error_code,attempt_count)
       VALUES ($1,$2,$3,$4,'failed','unknown',4)`,
      [`observability-smoke-excessive-attempt-${scope}`, destinationId, ownerId, workspaceId],
    ],
  )
  assert.ok(invalidStatus.rejected && invalidErrorCode.rejected && invalidAttemptCount.rejected && excessiveAttemptCount.rejected)
  check('status_error_code_and_attempt_checks_reject_invalid_rows', true)

  stage = 'foreign_key_constraints'
  const missingDestination = await expectConstraint(
    'observability_delivery_event_destination_scope_fk',
    [
      `INSERT INTO observability_delivery_event
        (id,destination_id,user_id,workspace_id,status,error_code,attempt_count)
       VALUES ($1,$2,$3,$4,'failed','unknown',1)`,
      [`observability-smoke-missing-destination-${scope}`, `missing-${scope}`, ownerId, workspaceId],
    ],
  )
  const missingUser = await expectConstraint(
    'observability_delivery_event_destination_scope_fk',
    [
      `INSERT INTO observability_delivery_event
        (id,destination_id,user_id,workspace_id,status,error_code,attempt_count)
       VALUES ($1,$2,$3,$4,'failed','unknown',1)`,
      [`observability-smoke-missing-user-${scope}`, destinationId, `missing-${scope}`, workspaceId],
    ],
  )
  const missingWorkspace = await expectConstraint(
    'observability_delivery_event_destination_scope_fk',
    [
      `INSERT INTO observability_delivery_event
        (id,destination_id,user_id,workspace_id,status,error_code,attempt_count)
       VALUES ($1,$2,$3,$4,'failed','unknown',1)`,
      [`observability-smoke-missing-workspace-${scope}`, destinationId, ownerId, `missing-${scope}`],
    ],
  )
  assert.ok(missingDestination.rejected && missingUser.rejected && missingWorkspace.rejected)
  check('foreign_keys_reject_missing_parents', true)

  stage = 'cross_tenant_observation'
  const crossTenantMismatch = await expectConstraint(
    'observability_delivery_event_destination_scope_fk',
    [
      `INSERT INTO observability_delivery_event
        (id,destination_id,user_id,workspace_id,status,error_code,attempt_count)
       VALUES ($1,$2,$3,$4,'failed','unknown',1)`,
      [directMismatchId, destinationId, foreignUserId, foreignWorkspaceId],
    ],
  )
  crossTenantMismatchAccepted = !crossTenantMismatch.rejected
  const wrongUser = await expectConstraint(
    'observability_delivery_event_destination_scope_fk',
    [
      `INSERT INTO observability_delivery_event
        (id,destination_id,user_id,workspace_id,status,error_code,attempt_count)
       VALUES ($1,$2,$3,$4,'failed','unknown',1)`,
      [`${directMismatchId}-user`, destinationId, foreignUserId, workspaceId],
    ],
  )
  const wrongWorkspace = await expectConstraint(
    'observability_delivery_event_destination_scope_fk',
    [
      `INSERT INTO observability_delivery_event
        (id,destination_id,user_id,workspace_id,status,error_code,attempt_count)
       VALUES ($1,$2,$3,$4,'failed','unknown',1)`,
      [`${directMismatchId}-workspace`, destinationId, ownerId, foreignWorkspaceId],
    ],
  )
  const scopeRejected = crossTenantMismatch.rejected && wrongUser.rejected && wrongWorkspace.rejected
  check('cross_tenant_scope_constraint_rejects_mismatch', scopeRejected)
  assert.ok(scopeRejected)

  stage = 'retention_limit'
  // Two existing events plus 99 new events exercise the 100-event boundary.
  for (let index = 0; index < 99; index += 1) {
    assert.equal(await store.recordObservabilityDeliveryHistory({
      attemptCount: 2,
      destinationId,
      occurredAt: new Date(failedAt.getTime() + (index + 1) * 1000),
      status: 'delivered',
      userId: ownerId,
      workspaceId,
    }), true)
  }
  await closeStoreDatabase()
  const retained = await store.listObservabilityDeliveryHistoryForUser(ownerId, {
    destinationId, limit: 101, workspaceId,
  })
  assert.ok(retained)
  assert.equal(retained.limit, 100)
  assert.equal(retained.total_count, 100)
  assert.equal(retained.data.length, 100)
  assert.equal(retained.has_more, false)
  assert.deepEqual(retained.data, [
    ...Array.from({ length: 99 }, (_, index) => ({
      attempt_count: 2,
      error_code: null,
      occurred_at: new Date(failedAt.getTime() + (99 - index) * 1000).toISOString(),
      status: 'delivered',
    })),
    { attempt_count: 3, error_code: 'timeout', occurred_at: failedAt.toISOString(), status: 'failed' },
  ])
  const retainedCount = await sql.query<{ count: number }>(
    'SELECT count(*)::integer AS count FROM observability_delivery_event WHERE destination_id=$1',
    [destinationId],
  )
  assert.equal(retainedCount.rows[0]?.count, 100)
  check('retention_and_page_limit_are_bounded_after_reload', true)
} catch {
  failureCode = `${stage}_failed`
} finally {
  try {
    await sql.query(
      'DELETE FROM observability_delivery_event WHERE destination_id=$1 OR user_id=ANY($2::text[]) OR workspace_id=ANY($3::text[])',
      [destinationId, [ownerId, foreignUserId], [workspaceId, foreignWorkspaceId]],
    )
    await sql.query('DELETE FROM observability_destination WHERE id=$1', [destinationId])
    await sql.query('DELETE FROM workspace WHERE id=ANY($1::text[])', [
      [workspaceId, foreignWorkspaceId],
    ])
    await sql.query('DELETE FROM "user" WHERE id=ANY($1::text[])', [
      [ownerId, foreignUserId],
    ])
    const remaining = await sql.query<{ count: number }>(
      `SELECT (
        (SELECT count(*) FROM observability_delivery_event WHERE destination_id=$1 OR user_id=ANY($2::text[]) OR workspace_id=ANY($3::text[])) +
        (SELECT count(*) FROM observability_destination WHERE id=$1) +
        (SELECT count(*) FROM workspace WHERE id=ANY($3::text[])) +
        (SELECT count(*) FROM "user" WHERE id=ANY($2::text[]))
      )::integer AS count`,
      [destinationId, [ownerId, foreignUserId], [workspaceId, foreignWorkspaceId]],
    )
    check('fixture_cleanup_is_exact', remaining.rows[0]?.count === 0)
  } catch {
    check('fixture_cleanup_is_exact', false)
    failureCode ??= 'fixture_cleanup_failed'
  }
  await sql.end().catch(() => undefined)
  try {
    await closeStoreDatabase()
  } catch {
    failureCode ??= 'store_disconnect_failed'
  }
}

const failedChecks = checks.filter(({ passed }) => !passed)
const ready = failureCode === undefined && failedChecks.length === 0
process.stdout.write(
  `${JSON.stringify(
    {
      checks,
      database: 'explicit_loopback_test_or_preview',
      external_network_requests: 0,
      findings: {
        cross_tenant_mismatch_at_database_layer:
          crossTenantMismatchAccepted === null
            ? 'not_observed'
            : crossTenantMismatchAccepted
              ? 'accepted'
              : 'rejected',
        history_projection_runtime: projectionRuntime,
        ...(projectionFailureStage ? { history_projection_failure_stage: projectionFailureStage } : {}),
      },
      ...(failureCode ? { failure_code: failureCode } : {}),
      object: OBJECT,
      ready,
      summary: {
        failed_checks: failedChecks.length,
        passed_checks: checks.length - failedChecks.length,
        total_checks: checks.length,
      },
    },
    null,
    2,
  )}\n`,
)
if (!ready) process.exitCode = 1

async function expectConstraint(
  constraint: string,
  statement: [string, unknown[]],
): Promise<ConstraintExpectation> {
  try {
    await sql.query(statement[0], statement[1])
    return { rejected: false }
  } catch (error) {
    if (!isPgConstraintError(error)) throw error
    const expectedCode = constraint.endsWith('_fk') ? '23503' : '23514'
    if (error.constraint !== constraint || error.code !== expectedCode) throw error
    return {
      constraint: error.constraint,
      rejected: true,
    }
  }
}

function isPgConstraintError(
  error: unknown,
): error is { code?: string; constraint?: string } {
  return (
    typeof error === 'object' &&
    error !== null &&
    ['23503', '23514'].includes(String(Reflect.get(error, 'code')))
  )
}

function check(name: string, passed: boolean) {
  checks.push({ name, passed })
}

async function closeStoreDatabase() {
  const runtime = globalThis as typeof globalThis & {
    db?: unknown
    pool?: { end: () => Promise<void> }
  }
  await runtime.pool?.end()
  delete runtime.db
  delete runtime.pool
}

function reportBlocked(code: string) {
  process.stdout.write(
    `${JSON.stringify(
      {
        blocker: { code },
        database: 'explicit_loopback_test_or_preview',
        external_network_requests: 0,
        object: OBJECT,
        ready: false,
        status: 'blocked',
      },
      null,
      2,
    )}\n`,
  )
}
