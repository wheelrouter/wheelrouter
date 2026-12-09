import assert from 'node:assert/strict'
import { createHash, randomUUID } from 'node:crypto'
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import pg from 'pg'

const connection = process.env.TEST_DATABASE_URL?.trim()
if (!connection) throw new Error('TEST_DATABASE_URL is required; runtime DATABASE_URL is never used.')
const target = new URL(connection)
if (!['postgres:', 'postgresql:'].includes(target.protocol) || !['127.0.0.1', 'localhost', '[::1]'].includes(target.hostname) || !/^\/agw_files_[a-z0-9_]+_test$/.test(target.pathname) || target.search || target.hash) {
  throw new Error('Files smoke requires a dedicated loopback agw_files_*_test database without connection overrides.')
}
process.env.DATABASE_URL = connection

type Operation = { operation: 'upload' | 'list' | 'metadata' | 'delete' | 'content'; token: string; id?: string; query?: string; text?: string; filename?: string }
type Reply = { status: number; body: { id?: string; downloadable?: boolean; size_bytes?: number; data?: Array<{ id: string }>; cursor?: string | null; has_more?: boolean; error?: { code: string } } }

if (process.argv.includes('--child')) {
  const chunks: Buffer[] = []
  for await (const chunk of process.stdin) chunks.push(Buffer.from(chunk))
  const input: Operation = JSON.parse(Buffer.concat(chunks).toString())
  const api = await import('../src/lib/files-api.server')
  const { runWithRequestDatabase } = await import('../src/db/index')
  const response = await runWithRequestDatabase(connection, async () => {
    const form = new FormData()
    form.set('file', new File([input.text ?? 'persistent private bytes'], input.filename ?? 'fixture.txt', { type: 'text/plain' }))
    const req = new Request(`http://gateway.test/files${input.query ?? ''}`, { headers: { authorization: `Bearer ${input.token}` }, ...(input.operation === 'upload' ? { method: 'POST', body: form } : {}) })
    switch (input.operation) {
      case 'upload': return api.handleFilesUploadRequest(req)
      case 'list': return api.handleFilesListRequest(req)
      case 'metadata': return api.handleFileMetadataRequest(req, input.id!)
      case 'delete': return api.handleFileDeleteRequest(req, input.id!)
      case 'content': return api.handleFileContentRequest(req, input.id!)
    }
  })
  console.log(JSON.stringify({ status: response.status, body: await response.json() }))
} else {
  await main()
}

async function call(input: Operation): Promise<Reply> {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, ['--import', 'tsx', fileURLToPath(import.meta.url), '--child'], { env: process.env, stdio: ['pipe', 'pipe', 'pipe'] })
    const output: Buffer[] = []
    const errors: Buffer[] = []
    child.stdout.on('data', chunk => output.push(Buffer.from(chunk)))
    child.stderr.on('data', chunk => errors.push(Buffer.from(chunk)))
    child.on('error', reject)
    child.on('close', code => {
      if (code !== 0) return reject(new Error(`Files child exited ${code}: ${Buffer.concat(errors).toString()}`))
      try { resolve(JSON.parse(Buffer.concat(output).toString())) } catch (error) { reject(error) }
    })
    child.stdin.end(JSON.stringify(input))
  })
}

async function main() {
  const sql = new pg.Client({ connectionString: connection })
  await sql.connect()
  const userId = randomUUID()
  const otherUserId = randomUUID()
  const workspaceId = randomUUID()
  const otherWorkspaceId = randomUUID()
  const keyId = randomUUID()
  const token = `sk-agw_${randomUUID()}`
  const otherKeyToken = `sk-agw_${randomUUID()}`
  const otherUserToken = `sk-agw_${randomUUID()}`
  const results: string[] = []
  try {
    await sql.query('SELECT bytes FROM gateway_file LIMIT 0')
    for (const id of [userId, otherUserId]) await sql.query('INSERT INTO "user"(id,name,email,email_verified,created_at,updated_at) VALUES($1,$2,$3,true,now(),now())', [id, 'Files fixture', `${id}@example.test`])
    for (const id of [workspaceId, otherWorkspaceId]) await sql.query('INSERT INTO workspace(id,user_id,name,slug,created_by) VALUES($1,$2,$3,$1,$2)', [id, userId, 'Files fixture'])
    for (const [id, plaintext, owner, scope] of [[keyId, token, userId, workspaceId], [randomUUID(), otherKeyToken, userId, workspaceId], [randomUUID(), otherUserToken, otherUserId, null]]) {
      await sql.query('INSERT INTO api_key(id,name,key_hash,key_prefix,key_last4,user_id,workspace_id) VALUES($1,$2,$3,$4,$5,$6,$7)', [id, 'Files fixture', createHash('sha256').update(plaintext!).digest('hex'), 'sk-agw_', 'test', owner, scope])
    }
    const uploaded = await call({ operation: 'upload', token })
    assert.equal(uploaded.status, 200)
    assert.equal(uploaded.body.downloadable, false)
    const id = uploaded.body.id!
    assert.ok(id)
    const stored = await sql.query('SELECT bytes,size_bytes,source,user_id,api_key_id,workspace_id FROM gateway_file WHERE id=$1', [id])
    assert.equal(stored.rows[0].bytes.toString(), 'persistent private bytes')
    assert.equal(stored.rows[0].size_bytes, Buffer.byteLength('persistent private bytes'))
    assert.equal(stored.rows[0].source, 'user_upload')
    assert.equal(stored.rows[0].workspace_id, workspaceId)
    assert.deepEqual((await call({ operation: 'metadata', token, id })).body, uploaded.body)
    assert.equal((await call({ operation: 'list', token })).body.data?.[0].id, id)
    assert.equal((await call({ operation: 'content', token, id })).body.error?.code, 'file_not_downloadable')
    results.push('upload_bytes_and_metadata_survive_process_exit')

    for (const foreignToken of [otherKeyToken, otherUserToken]) {
      assert.deepEqual((await call({ operation: 'list', token: foreignToken })).body.data, [])
      for (const operation of ['metadata', 'delete', 'content'] as const) assert.equal((await call({ operation, token: foreignToken, id })).status, 404)
    }
    await sql.query('UPDATE api_key SET workspace_id=$1 WHERE id=$2', [otherWorkspaceId, keyId])
    assert.deepEqual((await call({ operation: 'list', token })).body.data, [])
    assert.equal((await call({ operation: 'metadata', token, id })).status, 404)
    await sql.query('UPDATE api_key SET workspace_id=$1 WHERE id=$2', [workspaceId, keyId])
    assert.equal((await call({ operation: 'metadata', token, id })).status, 200)
    results.push('real_user_key_and_original_workspace_isolation')

    await sql.query('UPDATE api_key SET revoked_at=now() WHERE id=$1', [keyId])
    for (const operation of ['upload', 'list', 'metadata', 'content', 'delete'] as const) assert.equal((await call({ operation, token, id })).status, 401)
    await sql.query('UPDATE api_key SET revoked_at=NULL WHERE id=$1', [keyId])
    assert.equal((await call({ operation: 'metadata', token, id })).status, 200)
    results.push('database_revocation_blocks_every_handler_without_deleting_upload')

    const empty = await call({ operation: 'upload', token, text: '' })
    assert.equal(empty.status, 200)
    assert.equal(empty.body.size_bytes, 0)
    const third = await call({ operation: 'upload', token, text: 'third' })
    await sql.query('UPDATE gateway_file SET created_at=$1 WHERE user_id=$2', [new Date('2026-09-15T00:00:00.000Z'), userId])
    const firstPage = await call({ operation: 'list', token, query: '?limit=2' })
    assert.equal(firstPage.body.data?.length, 2)
    assert.equal(firstPage.body.has_more, true)
    const secondPage = await call({ operation: 'list', token, query: `?limit=2&cursor=${firstPage.body.cursor}` })
    assert.equal(secondPage.body.data?.length, 1)
    assert.equal(secondPage.body.has_more, false)
    assert.equal(new Set([...firstPage.body.data!, ...secondPage.body.data!].map(file => file.id)).size, 3)
    results.push('zero_byte_upload_and_cross_process_sql_pagination')

    // A database-injected statement failure exercises the real upload handler error boundary.
    await sql.query(`CREATE FUNCTION files_fixture_reject() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.filename = 'reject.fixture' THEN RAISE EXCEPTION 'private database failure'; END IF; RETURN NEW; END $$`)
    await sql.query('CREATE TRIGGER files_fixture_reject BEFORE INSERT ON gateway_file FOR EACH ROW EXECUTE FUNCTION files_fixture_reject()')
    const before = await sql.query('SELECT count(*)::integer AS n FROM gateway_file WHERE user_id=$1', [userId])
    const failedUpload = await call({ operation: 'upload', token, filename: 'reject.fixture' })
    assert.equal(failedUpload.status, 500)
    assert.equal(failedUpload.body.error?.code, 'file_storage_unavailable')
    assert.equal(JSON.stringify(failedUpload).includes('private database failure'), false)
    const after = await sql.query('SELECT count(*)::integer AS n FROM gateway_file WHERE user_id=$1', [userId])
    assert.equal(after.rows[0].n, before.rows[0].n)
    await assert.rejects(() => sql.query('INSERT INTO gateway_file(id,user_id,api_key_id,source,filename,mime_type,size_bytes,bytes) VALUES($1,$2,$3,$4,$5,$6,2,$7)', [randomUUID(), userId, keyId, 'user_upload', 'bad-size', 'text/plain', Buffer.from('x')]), /gateway_file_size_check/)
    results.push('failed_insert_and_size_constraint_leave_no_partial_file')

    const concurrentDeletes = await Promise.all([call({ operation: 'delete', token, id: third.body.id! }), call({ operation: 'delete', token, id: third.body.id! })])
    assert.deepEqual(concurrentDeletes.map(result => result.status).sort(), [200, 404])
    for (const fileId of [id, empty.body.id!]) assert.equal((await call({ operation: 'delete', token, id: fileId })).status, 200)
    assert.equal((await call({ operation: 'metadata', token, id })).status, 404)
    assert.equal((await sql.query('SELECT count(*)::integer AS n FROM gateway_file WHERE user_id=$1', [userId])).rows[0].n, 0)
    results.push('deletion_removes_metadata_and_bytes_across_processes')
    console.log(JSON.stringify({ passed: true, results }, null, 2))
  } finally {
    await sql.query('DROP TRIGGER IF EXISTS files_fixture_reject ON gateway_file')
    await sql.query('DROP FUNCTION IF EXISTS files_fixture_reject()')
    await sql.query('DELETE FROM "user" WHERE id=ANY($1::text[])', [[userId, otherUserId]])
    await sql.end()
  }
}
