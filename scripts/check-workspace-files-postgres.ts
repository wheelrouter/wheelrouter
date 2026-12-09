import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import pg from 'pg'

const connection = process.env.TEST_DATABASE_URL?.trim()
if (!connection) throw new Error('TEST_DATABASE_URL is required.')
const target = new URL(connection)
if (!['postgres:', 'postgresql:'].includes(target.protocol) || !['127.0.0.1', 'localhost', '[::1]'].includes(target.hostname) || !/^\/agw_files_[a-z0-9_]+_test$/.test(target.pathname) || target.search || target.hash) throw new Error('A dedicated loopback agw_files_*_test database is required.')
process.env.DATABASE_URL = connection
const sql = new pg.Client({ connectionString: connection })
await sql.connect()
const { runWithRequestDatabase } = await import('../src/db/index')
const api = await import('../src/lib/workspace-files.server')
const userId = randomUUID(), memberId = randomUUID(), outsiderId = randomUUID()
const workspaceId = randomUUID(), otherWorkspaceId = randomUUID()
const ownerKeyId = randomUUID(), memberKeyId = randomUUID()
async function call<T>(action: () => Promise<T>): Promise<T> {
  const response = await runWithRequestDatabase(connection!, async () => Response.json(await action()))
  return response.json()
}
const denied = (action: () => Promise<unknown>, code: string) => assert.rejects(action, error => error instanceof api.WorkspaceFilesError && error.code === code)
const results: string[] = []
try {
  for (const id of [userId, memberId, outsiderId]) await sql.query('INSERT INTO "user"(id,name,email,email_verified,created_at,updated_at) VALUES($1,$2,$3,true,now(),now())', [id, 'Workspace files fixture', `${id}@example.test`])
  for (const id of [workspaceId, otherWorkspaceId]) await sql.query('INSERT INTO workspace(id,user_id,name,slug,created_by) VALUES($1,$2,$3,$1,$2)', [id, userId, 'Workspace files fixture'])
  await sql.query('INSERT INTO workspace_member(id,workspace_id,user_id,role) VALUES($1,$2,$3,$4)', [randomUUID(), workspaceId, memberId, 'member'])
  async function key(id: string, owner: string, scope: string | null, overrides: { name?: string; creator?: string | null; management?: boolean; disabled?: boolean; revoked?: boolean; expired?: boolean } = {}) {
    await sql.query('INSERT INTO api_key(id,user_id,workspace_id,name,key_hash,key_prefix,key_last4,creator_user_id,can_manage_keys,disabled_at,revoked_at,expires_at) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)', [id, owner, scope, overrides.name ?? 'Eligible fixture', randomUUID(), 'fixture', 'test', overrides.creator === undefined ? owner : overrides.creator, overrides.management ?? false, overrides.disabled ? new Date() : null, overrides.revoked ? new Date() : null, overrides.expired ? new Date(0) : null])
  }
  await key(ownerKeyId, userId, workspaceId)
  await key(memberKeyId, memberId, workspaceId)
  const hiddenIds: string[] = []
  for (const options of [{ creator: memberId }, { name: '__internal' }, { management: true }, { disabled: true }, { revoked: true }, { expired: true }]) {
    const id = randomUUID(); hiddenIds.push(id); await key(id, userId, workspaceId, options)
  }
  const wrongScope = randomUUID(), legacyKey = randomUUID()
  await key(wrongScope, userId, otherWorkspaceId)
  await key(legacyKey, userId, null)
  const listed = await call(() => api.readWorkspaceFilesForUser(userId, workspaceId))
  assert.deepEqual(listed.keys.map(row => row.id), [ownerKeyId])
  assert.equal(JSON.stringify(listed).includes('key_hash'), false)
  for (const id of [...hiddenIds, wrongScope, legacyKey, memberKeyId]) await denied(() => call(() => api.readWorkspaceFilesForUser(userId, workspaceId, id)), 'api_key_not_found')
  await denied(() => call(() => api.readWorkspaceFilesForUser(outsiderId, workspaceId)), 'workspace_not_found')
  results.push('eligible_actual_keys_only_no_cross_owner_or_admin_attributed_namespace')

  const file = await call(() => api.uploadWorkspaceFileForUser(userId, workspaceId, ownerKeyId, new File(['workspace upload'], 'workspace.txt', { type: 'text/plain' })))
  assert.equal(file.downloadable, false)
  const stored = await sql.query('SELECT user_id,api_key_id,workspace_id,bytes FROM gateway_file WHERE id=$1', [file.id])
  assert.equal(stored.rows[0].user_id, userId)
  assert.equal(stored.rows[0].api_key_id, ownerKeyId)
  assert.equal(stored.rows[0].workspace_id, workspaceId)
  assert.equal(stored.rows[0].bytes.toString(), 'workspace upload')
  assert.deepEqual((await call(() => api.readWorkspaceFilesForUser(userId, workspaceId, ownerKeyId))).files, [file])
  await denied(() => call(() => api.deleteWorkspaceFileForUser(userId, workspaceId, wrongScope, file.id)), 'api_key_not_found')
  await denied(() => call(() => api.deleteWorkspaceFileForUser(memberId, workspaceId, memberKeyId, file.id)), 'file_not_found')
  assert.deepEqual((await call(() => api.readWorkspaceFilesForUser(memberId, workspaceId, memberKeyId))).files, [])
  results.push('session_facade_reuses_exact_bearer_file_owner_and_durable_storage')

  await sql.query('UPDATE api_key SET revoked_at=now() WHERE id=$1', [ownerKeyId])
  await denied(() => call(() => api.readWorkspaceFilesForUser(userId, workspaceId, ownerKeyId)), 'api_key_not_found')
  await denied(() => call(() => api.deleteWorkspaceFileForUser(userId, workspaceId, ownerKeyId, file.id)), 'api_key_not_found')
  await sql.query('UPDATE api_key SET revoked_at=NULL WHERE id=$1', [ownerKeyId])
  const memberFile = await call(() => api.uploadWorkspaceFileForUser(memberId, workspaceId, memberKeyId, new File(['member'], 'member.txt')))
  await sql.query('DELETE FROM workspace_member WHERE workspace_id=$1 AND user_id=$2', [workspaceId, memberId])
  await denied(() => call(() => api.readWorkspaceFilesForUser(memberId, workspaceId, memberKeyId)), 'workspace_not_found')
  await denied(() => call(() => api.deleteWorkspaceFileForUser(memberId, workspaceId, memberKeyId, memberFile.id)), 'workspace_not_found')
  results.push('database_key_revocation_and_membership_removal_block_file_access')
  await call(() => api.deleteWorkspaceFileForUser(userId, workspaceId, ownerKeyId, file.id))
  assert.equal((await sql.query('SELECT count(*)::integer AS n FROM gateway_file WHERE id=$1', [file.id])).rows[0].n, 0)
  results.push('session_delete_physically_removes_its_owned_file')
  console.log(JSON.stringify({ passed: true, results }, null, 2))
} finally {
  await sql.query('DELETE FROM "user" WHERE id=ANY($1::text[])', [[userId, memberId, outsiderId]])
  await sql.end()
}
