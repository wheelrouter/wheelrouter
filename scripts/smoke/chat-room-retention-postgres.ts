import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'

type Check = { name: string; passed: boolean }
type RoomRow = {
  deleted_at: Date | null
  id: string
  messages_json: string
  model_ids: string
  title: string
  updated_at: Date
  user_id: string
  workspace_id: string | null
}

const object = 'chat_room_retention_postgres_smoke'
const checks: Check[] = []
let failure: { code: string; stage: string } | undefined
let stage = 'preflight'

const databaseUrl = process.env.TEST_DATABASE_URL?.trim()
const databaseTarget = validateDatabaseTarget(databaseUrl)

if (!databaseTarget.ready) {
  report({
    blocker: { code: databaseTarget.code },
    database: databaseTarget.database,
    external_network_requests: 0,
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
process.env.CHAT_ROOM_RETENTION_DAYS = '30'
process.env.CHAT_ROOM_TOMBSTONE_RETENTION_DAYS = '365'

const fixedNow = new Date('2026-09-24T12:00:00.000Z')
const environment = {
  CHAT_ROOM_RETENTION_DAYS: '30',
  CHAT_ROOM_TOMBSTONE_RETENTION_DAYS: '365',
}
const batchLimit = 20
const { default: pg } = await import('pg')
// The schema intentionally uses PostgreSQL `timestamp without time zone`.
// Interpret those wall-clock values as UTC so acceptance is host-TZ invariant.
pg.types.setTypeParser(1114, value => new Date(`${value}Z`))
const sql = new pg.Client({ connectionString: databaseUrl })

try {
  await sql.connect()
  await sql.query(
    `SELECT id, user_id, workspace_id, title, model_ids, messages_json,
            deleted_at, updated_at
       FROM chat_room LIMIT 0`,
  )
} catch {
  await sql.end().catch(() => undefined)
  report({
    blocker: { code: 'local_database_or_chat_room_migration_unavailable' },
    database: 'explicit_loopback_test_or_preview',
    external_network_requests: 0,
    object,
    provider_requests: 0,
    ready: false,
    status: 'blocked',
  })
  process.exit(2)
}

const fixture = {
  foreignUserId: randomUUID(),
  foreignWorkspaceId: randomUUID(),
  primaryUserId: randomUUID(),
  primaryWorkspaceId: randomUUID(),
  secondaryWorkspaceId: randomUUID(),
  rooms: {
    foreignRecentActive: randomUUID(),
    personalEligibleTombstone: randomUUID(),
    personalOldActive: randomUUID(),
    personalOldIneligibleTombstone: randomUUID(),
    personalRecentActive: randomUUID(),
    personalRecentTombstone: randomUUID(),
    secondaryWorkspaceRecentActive: randomUUID(),
    workspaceEligibleTombstone: randomUUID(),
    workspaceOldActive: randomUUID(),
  },
}

try {
  stage = 'fixture_setup'
  await insertFixtures()
  check('uuid_scoped_fixtures_created', true)

  stage = 'real_store_import'
  const scopes = await import('#/lib/chat-room-retention-scopes.server')
  const scheduler = await import('#/lib/chat-room-retention-scheduler-runtime.server')

  stage = 'real_scope_enumeration'
  const dueScopes = await scopes.listDueChatRoomRetentionScopes({
    activeCutoff: new Date('2026-08-25T12:00:00.000Z'),
    limit: batchLimit,
    tombstoneCutoff: new Date('2025-09-24T12:00:00.000Z'),
  })
  assert.deepEqual(dueScopes, [
    { userId: fixture.primaryUserId, workspaceId: fixture.primaryWorkspaceId },
    { userId: fixture.primaryUserId, workspaceId: null },
  ])
  check('real_store_enumerates_only_due_personal_and_workspace_scopes', true)

  stage = 'read_only_preview'
  const beforePreview = await readFixtureRooms()
  const preview = await scheduler.previewScheduledChatRoomRetention(
    { batchLimit },
    { environment, now: fixedNow },
  )
  assert.deepEqual(preview, {
    batch_full: false,
    batch_limit: batchLimit,
    due_scopes: 2,
    object: 'chat_room_retention_scheduler_preview',
  })
  assert.deepEqual(await readFixtureRooms(), beforePreview)
  assert.deepEqual(Object.keys(preview).sort(), [
    'batch_full',
    'batch_limit',
    'due_scopes',
    'object',
  ])
  assertNoFixtureIdentity(preview)
  check('preview_is_read_only_bounded_and_aggregate_only', true)

  stage = 'scheduler_execution'
  const receipt = await scheduler.runScheduledChatRoomRetention(
    { batchLimit },
    { environment, now: fixedNow },
  )
  assert.deepEqual(receipt, {
    completed_scopes: 2,
    disabled_scopes: 0,
    object: 'chat_room_retention_scheduler_receipt',
    purged_tombstones: 2,
    scrubbed_rooms: 2,
    total_scopes: 2,
  })
  assert.deepEqual(Object.keys(receipt).sort(), [
    'completed_scopes',
    'disabled_scopes',
    'object',
    'purged_tombstones',
    'scrubbed_rooms',
    'total_scopes',
  ])
  assertNoFixtureIdentity(receipt)
  check('scheduler_returns_bounded_aggregate_only_receipt', true)

  stage = 'retention_results'
  const after = new Map((await readFixtureRooms()).map(room => [room.id, room]))
  assert.equal(after.has(fixture.rooms.personalEligibleTombstone), false)
  assert.equal(after.has(fixture.rooms.workspaceEligibleTombstone), false)
  check('eligible_old_tombstones_are_purged', true)

  assertScrubbed(after.get(fixture.rooms.personalOldActive))
  assertScrubbed(after.get(fixture.rooms.workspaceOldActive))
  check('expired_active_rooms_are_scrubbed', true)

  assertRoomUnchanged(
    beforePreview,
    after,
    fixture.rooms.personalRecentTombstone,
  )
  assertRoomUnchanged(
    beforePreview,
    after,
    fixture.rooms.personalOldIneligibleTombstone,
  )
  check('recent_and_ineligible_tombstones_are_retained', true)

  assertRoomUnchanged(beforePreview, after, fixture.rooms.personalRecentActive)
  assertRoomUnchanged(
    beforePreview,
    after,
    fixture.rooms.secondaryWorkspaceRecentActive,
  )
  assertRoomUnchanged(
    beforePreview,
    after,
    fixture.rooms.foreignRecentActive,
  )
  check('personal_workspace_and_cross_user_isolation_is_preserved', true)

  stage = 'post_run_enumeration'
  assert.deepEqual(
    await scopes.listDueChatRoomRetentionScopes({
      activeCutoff: new Date('2026-08-25T12:00:00.000Z'),
      limit: batchLimit,
      tombstoneCutoff: new Date('2025-09-24T12:00:00.000Z'),
    }),
    [],
  )
  check('completed_pass_leaves_no_due_fixture_scope', true)
} catch (error) {
  failure = { code: safeErrorCode(error), stage }
  check('chat_room_retention_acceptance_completed', false)
} finally {
  stage = 'fixture_cleanup'
  try {
    await sql.query('DELETE FROM chat_room WHERE id = ANY($1::text[])', [roomIds()])
    await sql.query('DELETE FROM workspace WHERE id = ANY($1::text[])', [workspaceIds()])
    await sql.query('DELETE FROM "user" WHERE id = ANY($1::text[])', [userIds()])

    const remaining = await sql.query<{ count: number }>(
      `SELECT
        (SELECT count(*) FROM chat_room
          WHERE id = ANY($1::text[]) OR user_id = ANY($2::text[])
             OR workspace_id = ANY($3::text[]))
        + (SELECT count(*) FROM workspace
          WHERE id = ANY($3::text[]) OR user_id = ANY($2::text[])
             OR slug = ANY($3::text[]))
        + (SELECT count(*) FROM "user"
          WHERE id = ANY($2::text[]) OR email = ANY($4::text[])) AS count`,
      [roomIds(), userIds(), workspaceIds(), userEmails()],
    )
    check('exact_fixture_cleanup_completed', Number(remaining.rows[0]?.count ?? -1) === 0)
  } catch (error) {
    failure ??= { code: safeErrorCode(error), stage }
    check('exact_fixture_cleanup_completed', false)
  }
  await sql.end().catch(() => undefined)
  await (globalThis as typeof globalThis & { pool?: { end: () => Promise<void> } }).pool?.end()
}

const failed = checks.filter(({ passed }) => !passed)
report({
  checks,
  database: 'explicit_loopback_test_or_preview',
  external_network_requests: 0,
  ...(failure ? { failure } : {}),
  object,
  policy: {
    active_days: Number(environment.CHAT_ROOM_RETENTION_DAYS),
    fixed_now: fixedNow.toISOString(),
    tombstone_days: Number(environment.CHAT_ROOM_TOMBSTONE_RETENTION_DAYS),
  },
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
  const createdAt = new Date('2024-01-01T00:00:00.000Z')
  await sql.query(
    `INSERT INTO "user" (id,name,email,email_verified,created_at,updated_at)
     VALUES ($1,$2,$3,true,$4,$4),($5,$6,$7,true,$4,$4)`,
    [
      fixture.primaryUserId,
      'Chat retention smoke primary',
      userEmail(fixture.primaryUserId),
      createdAt,
      fixture.foreignUserId,
      'Chat retention smoke foreign',
      userEmail(fixture.foreignUserId),
    ],
  )
  await sql.query(
    `INSERT INTO workspace (id,user_id,name,slug,created_by,created_at)
     VALUES ($1,$2,$3,$1,$2,$4),($5,$2,$6,$5,$2,$4),($7,$8,$9,$7,$8,$4)`,
    [
      fixture.primaryWorkspaceId,
      fixture.primaryUserId,
      'Chat retention smoke primary workspace',
      createdAt,
      fixture.secondaryWorkspaceId,
      'Chat retention smoke secondary workspace',
      fixture.foreignWorkspaceId,
      fixture.foreignUserId,
      'Chat retention smoke foreign workspace',
    ],
  )

  await insertRoom({
    id: fixture.rooms.personalOldActive,
    title: 'Personal old active',
    updatedAt: new Date('2026-07-01T00:00:00.000Z'),
    userId: fixture.primaryUserId,
    workspaceId: null,
  })
  await insertRoom({
    deletedAt: new Date('2025-01-01T00:00:00.000Z'),
    id: fixture.rooms.personalEligibleTombstone,
    scrubbed: true,
    title: '',
    updatedAt: new Date('2025-01-01T00:00:00.000Z'),
    userId: fixture.primaryUserId,
    workspaceId: null,
  })
  await insertRoom({
    id: fixture.rooms.personalRecentActive,
    title: 'Personal recent active',
    updatedAt: new Date('2026-09-20T00:00:00.000Z'),
    userId: fixture.primaryUserId,
    workspaceId: null,
  })
  await insertRoom({
    deletedAt: new Date('2026-09-01T00:00:00.000Z'),
    id: fixture.rooms.personalRecentTombstone,
    scrubbed: true,
    title: '',
    updatedAt: new Date('2026-09-01T00:00:00.000Z'),
    userId: fixture.primaryUserId,
    workspaceId: null,
  })
  await insertRoom({
    deletedAt: new Date('2025-01-01T00:00:00.000Z'),
    id: fixture.rooms.personalOldIneligibleTombstone,
    title: 'Unscrubbed tombstone',
    updatedAt: new Date('2025-01-01T00:00:00.000Z'),
    userId: fixture.primaryUserId,
    workspaceId: null,
  })
  await insertRoom({
    id: fixture.rooms.workspaceOldActive,
    title: 'Workspace old active',
    updatedAt: new Date('2026-07-02T00:00:00.000Z'),
    userId: fixture.primaryUserId,
    workspaceId: fixture.primaryWorkspaceId,
  })
  await insertRoom({
    deletedAt: new Date('2025-01-02T00:00:00.000Z'),
    id: fixture.rooms.workspaceEligibleTombstone,
    scrubbed: true,
    title: '',
    updatedAt: new Date('2025-01-02T00:00:00.000Z'),
    userId: fixture.primaryUserId,
    workspaceId: fixture.primaryWorkspaceId,
  })
  await insertRoom({
    id: fixture.rooms.secondaryWorkspaceRecentActive,
    title: 'Secondary workspace recent active',
    updatedAt: new Date('2026-09-20T00:00:00.000Z'),
    userId: fixture.primaryUserId,
    workspaceId: fixture.secondaryWorkspaceId,
  })
  await insertRoom({
    id: fixture.rooms.foreignRecentActive,
    title: 'Foreign user recent active',
    updatedAt: new Date('2026-09-20T00:00:00.000Z'),
    userId: fixture.foreignUserId,
    workspaceId: fixture.foreignWorkspaceId,
  })
}

async function insertRoom(input: {
  deletedAt?: Date
  id: string
  scrubbed?: boolean
  title: string
  updatedAt: Date
  userId: string
  workspaceId: string | null
}) {
  const modelIds = input.scrubbed ? '[]' : '["openai/gpt-4o-mini"]'
  const messagesJson = input.scrubbed ? '[]' : '[{"role":"user","content":"fixture"}]'
  await sql.query(
    `INSERT INTO chat_room
      (id,user_id,workspace_id,title,model_ids,messages_json,deleted_at,created_at,updated_at)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$8)`,
    [
      input.id,
      input.userId,
      input.workspaceId,
      input.title,
      modelIds,
      messagesJson,
      input.deletedAt ?? null,
      input.updatedAt,
    ],
  )
}

async function readFixtureRooms() {
  const result = await sql.query<RoomRow>(
    `SELECT id,user_id,workspace_id,title,model_ids,messages_json,deleted_at,updated_at
       FROM chat_room WHERE id = ANY($1::text[]) ORDER BY id`,
    [roomIds()],
  )
  return result.rows
}

function assertScrubbed(room: RoomRow | undefined) {
  assert.ok(room)
  assert.equal(room.title, '')
  assert.equal(room.model_ids, '[]')
  assert.equal(room.messages_json, '[]')
  assert.equal(room.deleted_at?.toISOString(), fixedNow.toISOString())
  assert.equal(room.updated_at.toISOString(), fixedNow.toISOString())
}

function assertRoomUnchanged(before: RoomRow[], after: Map<string, RoomRow>, id: string) {
  const expected = before.find(room => room.id === id)
  const actual = after.get(id)
  assert.ok(expected)
  assert.ok(actual)
  assert.deepEqual(actual, expected)
}

function assertNoFixtureIdentity(value: unknown) {
  const serialized = JSON.stringify(value)
  for (const id of [...userIds(), ...workspaceIds(), ...roomIds()]) {
    assert.equal(serialized.includes(id), false)
  }
}

function check(name: string, passed: boolean) {
  checks.push({ name, passed })
}

function roomIds() {
  return Object.values(fixture.rooms)
}

function userIds() {
  return [fixture.primaryUserId, fixture.foreignUserId]
}

function workspaceIds() {
  return [
    fixture.primaryWorkspaceId,
    fixture.secondaryWorkspaceId,
    fixture.foreignWorkspaceId,
  ]
}

function userEmail(userId: string) {
  return `${userId}@example.invalid`
}

function userEmails() {
  return userIds().map(userEmail)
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
    const databaseName = decodeURIComponent(target.pathname.replace(/^\/+/, ''))
    const isLoopback = ['127.0.0.1', 'localhost', '[::1]'].includes(target.hostname)
    const isPostgres = target.protocol === 'postgres:' || target.protocol === 'postgresql:'
    const isDedicated = databaseName.length > 0 && /(test|preview)/i.test(databaseName)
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
