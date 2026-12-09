import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

// Explicitly opt in to a disposable local database with migrations applied.
// Neither DATABASE_URL nor application email credentials are used by this suite.
const fixture = await vi.hoisted(async () => {
  const { Pool } = await import('pg')
  const { drizzle } = await import('drizzle-orm/node-postgres')
  const connectionString = process.env.WORKSPACE_INVITATION_TEST_DATABASE_URL
  if (connectionString && !['127.0.0.1', 'localhost', '[::1]'].includes(new URL(connectionString).hostname)) {
    throw new Error('Invitation tests require a disposable loopback PostgreSQL database.')
  }
  const namespace = `invite_test_${process.pid}_${Date.now()}`
  const pool = new Pool({ connectionString, options: `-c search_path=${namespace}` })
  return { connectionString, namespace, pool, database: drizzle(pool), send: vi.fn<(email: { url: string }) => Promise<void>>() }
})

vi.mock('#/db', () => ({ db: fixture.database }))
vi.mock('#/lib/auth-email.server', () => ({
  createAuthEmailDelivery: () => ({ assertConfigured: () => {}, send: fixture.send }),
}))
vi.mock('#/lib/public-app-url', () => ({ resolvePublicAppUrl: () => 'http://localhost:3000' }))

import {
  cancelWorkspaceInviteForUser,
  decideWorkspaceInviteForUser,
  deliverWorkspaceInvitationOutbox,
  inviteWorkspaceMemberByEmailForUser,
  retryWorkspaceInvitationDeliveries,
} from '#/lib/workspaces.server'

describe.skipIf(!fixture.connectionString)('workspace invitation terminal states (PostgreSQL)', () => {
  const tables = ['user', 'workspace', 'workspace_member', 'workspace_invite', 'workspace_invite_outbox', 'workspace_invite_audit_event']
  let ownerId: string
  let recipientId: string
  let workspaceId: string
  let recipientEmail: string

  beforeAll(async () => {
    await fixture.pool.query(`CREATE SCHEMA "${fixture.namespace}"`)
    for (const table of tables) {
      await fixture.pool.query(`CREATE TABLE "${table}" (LIKE public."${table}" INCLUDING ALL)`)
    }
    vi.stubEnv('WORKSPACE_INVITATION_ENCRYPTION_KEY', 'invitation-regression-fixture-key')
  })

  beforeEach(async () => {
    await fixture.pool.query(`TRUNCATE ${tables.map((table) => `"${table}"`).join(', ')}`)
    fixture.send.mockReset().mockResolvedValue(undefined)
    ownerId = randomUUID()
    recipientId = randomUUID()
    workspaceId = randomUUID()
    recipientEmail = `${recipientId}@example.test`
    await fixture.pool.query('INSERT INTO "user" (id, name, email, email_verified, created_at, updated_at) VALUES ($1, $1, $2, true, now(), now()), ($3, $3, $4, true, now(), now())', [ownerId, `${ownerId}@example.test`, recipientId, recipientEmail])
    await fixture.pool.query('INSERT INTO workspace (id, user_id, name, slug, created_by) VALUES ($1, $2, $1, $1, $2)', [workspaceId, ownerId])
  })

  afterAll(async () => {
    await fixture.pool.query(`DROP SCHEMA IF EXISTS "${fixture.namespace}" CASCADE`)
    await fixture.pool.end()
    vi.unstubAllEnvs()
  })

  async function invite() {
    const result = await inviteWorkspaceMemberByEmailForUser(ownerId, workspaceId, recipientEmail)
    if (!result || 'error' in result) throw new Error(`Unexpected invite result: ${JSON.stringify(result)}`)
    return result
  }

  function lastToken() {
    const email = fixture.send.mock.calls.at(-1)?.[0]
    if (!email) throw new Error('Expected a captured invitation email')
    return new URL(email.url).pathname.split('/').at(-1)!
  }

  async function pendingOutboxId() {
    const { rows } = await fixture.pool.query<{ id: string }>('SELECT id FROM workspace_invite_outbox ORDER BY delivery_version DESC LIMIT 1')
    return rows[0].id
  }

  it('never retries a failed delivery after the invitation is revoked', async () => {
    fixture.send.mockRejectedValueOnce(new Error('simulated transport failure'))
    const invitation = await invite()
    expect(invitation.delivery).toBe('unavailable')
    const token = lastToken()
    expect(await cancelWorkspaceInviteForUser(ownerId, workspaceId, invitation.inviteId)).toEqual({ cancelled_count: 1 })
    await retryWorkspaceInvitationDeliveries()
    expect(fixture.send).toHaveBeenCalledTimes(1)
    expect(await decideWorkspaceInviteForUser(recipientId, recipientEmail, token, 'accept')).toMatchObject({ status: 404 })
  })

  it('fences a successful send that completes after revocation', async () => {
    const entered = deferred()
    const finish = deferred()
    fixture.send.mockImplementationOnce(async () => { entered.resolve(); await finish.promise })
    const sending = invite()
    await entered.promise
    const { rows } = await fixture.pool.query<{ id: string }>('SELECT id FROM workspace_invite')
    expect(await cancelWorkspaceInviteForUser(ownerId, workspaceId, rows[0].id)).toEqual({ cancelled_count: 1 })
    finish.resolve()
    expect((await sending).delivery).toBe('unavailable')
    expect(await decideWorkspaceInviteForUser(recipientId, recipientEmail, lastToken(), 'accept')).toMatchObject({ status: 404 })
  })

  it.each(['accept', 'reject', 'expire'] as const)('does not let a queued resend undo %s', async (decision) => {
    await invite()
    const activeToken = lastToken()
    fixture.send.mockRejectedValueOnce(new Error('simulated transport failure'))
    await invite()
    const queuedToken = lastToken()
    if (decision === 'expire') {
      await fixture.pool.query("UPDATE workspace_invite SET expires_at = now() - interval '1 second'")
    }
    expect(await decideWorkspaceInviteForUser(recipientId, recipientEmail, activeToken, decision === 'reject' ? 'reject' : 'accept')).toMatchObject(
      decision === 'expire' ? { status: 404 } : { status: decision === 'accept' ? 'accepted' : 'rejected' },
    )
    await retryWorkspaceInvitationDeliveries()
    expect(fixture.send).toHaveBeenCalledTimes(2)
    expect(await decideWorkspaceInviteForUser(recipientId, recipientEmail, queuedToken, 'accept')).toMatchObject({ status: 404 })
    const { rows } = await fixture.pool.query('SELECT accepted_at, rejected_at, expired_at FROM workspace_invite')
    expect(rows[0][decision === 'accept' ? 'accepted_at' : decision === 'reject' ? 'rejected_at' : 'expired_at']).not.toBeNull()
  })

  it('allows an explicit new invitation after revocation while fencing the old worker', async () => {
    const entered = deferred()
    const finish = deferred()
    fixture.send.mockImplementationOnce(async () => { entered.resolve(); await finish.promise })
    const oldDelivery = invite()
    await entered.promise
    const oldToken = lastToken()
    const { rows } = await fixture.pool.query<{ id: string }>('SELECT id FROM workspace_invite')
    await cancelWorkspaceInviteForUser(ownerId, workspaceId, rows[0].id)
    expect((await invite()).delivery).toBe('sent')
    const newToken = lastToken()
    finish.resolve()
    expect((await oldDelivery).delivery).toBe('unavailable')
    expect(await decideWorkspaceInviteForUser(recipientId, recipientEmail, oldToken, 'accept')).toMatchObject({ status: 404 })
    expect(await decideWorkspaceInviteForUser(recipientId, recipientEmail, newToken, 'accept')).toEqual({ status: 'accepted' })
  })

  it('keeps the old worker fenced when the explicit new invitation fails delivery', async () => {
    const entered = deferred()
    const finish = deferred()
    fixture.send.mockImplementationOnce(async () => { entered.resolve(); await finish.promise })
    const oldDelivery = invite()
    await entered.promise
    const oldToken = lastToken()
    const { rows } = await fixture.pool.query<{ id: string }>('SELECT id FROM workspace_invite')
    await cancelWorkspaceInviteForUser(ownerId, workspaceId, rows[0].id)
    fixture.send.mockRejectedValueOnce(new Error('simulated transport failure'))
    expect((await invite()).delivery).toBe('unavailable')
    const newToken = lastToken()
    finish.resolve()
    expect((await oldDelivery).delivery).toBe('unavailable')
    expect(await decideWorkspaceInviteForUser(recipientId, recipientEmail, oldToken, 'accept')).toMatchObject({ status: 404 })
    expect(await retryWorkspaceInvitationDeliveries()).toEqual(['sent'])
    expect(await decideWorkspaceInviteForUser(recipientId, recipientEmail, newToken, 'accept')).toEqual({ status: 'accepted' })
  })

  it.each(['reject', 'expire', 'accept'] as const)('allows explicit re-invitation after %s once the account is not a member', async (decision) => {
    await invite()
    const oldToken = lastToken()
    if (decision === 'expire') {
      await fixture.pool.query("UPDATE workspace_invite SET expires_at = now() - interval '1 second'")
    }
    await decideWorkspaceInviteForUser(recipientId, recipientEmail, oldToken, decision === 'reject' ? 'reject' : 'accept')
    if (decision === 'accept') {
      expect(await inviteWorkspaceMemberByEmailForUser(ownerId, workspaceId, recipientEmail)).toMatchObject({ status: 409 })
      await fixture.pool.query('DELETE FROM workspace_member WHERE user_id = $1', [recipientId])
    }
    expect((await invite()).delivery).toBe('sent')
    expect(await decideWorkspaceInviteForUser(recipientId, recipientEmail, oldToken, 'accept')).toMatchObject({ status: 404 })
    expect(await decideWorkspaceInviteForUser(recipientId, recipientEmail, lastToken(), 'accept')).toEqual({ status: 'accepted' })
  })

  it('keeps the active link valid when an ordinary resend fails', async () => {
    await invite()
    const activeToken = lastToken()
    fixture.send.mockRejectedValueOnce(new Error('simulated transport failure'))
    expect((await invite()).delivery).toBe('unavailable')
    expect(await decideWorkspaceInviteForUser(recipientId, recipientEmail, activeToken, 'accept')).toEqual({ status: 'accepted' })
  })

  it('serializes concurrent acceptance and revocation into one terminal decision', async () => {
    const invitation = await invite()
    await Promise.all([
      decideWorkspaceInviteForUser(recipientId, recipientEmail, lastToken(), 'accept'),
      cancelWorkspaceInviteForUser(ownerId, workspaceId, invitation.inviteId),
    ])
    const { rows } = await fixture.pool.query<{ accepted_at: Date | null; revoked_at: Date | null; member_count: string }>(
      'SELECT accepted_at, revoked_at, (SELECT count(*) FROM workspace_member) AS member_count FROM workspace_invite',
    )
    expect([rows[0].accepted_at, rows[0].revoked_at].filter(Boolean)).toHaveLength(1)
    expect(Number(rows[0].member_count)).toBe(rows[0].accepted_at ? 1 : 0)
  })

  it('does not activate a delivery whose own token has expired', async () => {
    fixture.send.mockRejectedValueOnce(new Error('simulated transport failure'))
    await invite()
    const outboxId = await pendingOutboxId()
    await fixture.pool.query("UPDATE workspace_invite_outbox SET expires_at = now() - interval '1 second'")
    expect(await deliverWorkspaceInvitationOutbox(outboxId)).toBe('unavailable')
    expect(fixture.send).toHaveBeenCalledTimes(1)
  })

  it('does not activate a token that expires while its email is in flight', async () => {
    const entered = deferred()
    const finish = deferred()
    fixture.send.mockImplementationOnce(async () => { entered.resolve(); await finish.promise })
    const sending = invite()
    await entered.promise
    await fixture.pool.query("UPDATE workspace_invite_outbox SET expires_at = now() - interval '1 second'")
    finish.resolve()
    expect((await sending).delivery).toBe('unavailable')
    expect(await decideWorkspaceInviteForUser(recipientId, recipientEmail, lastToken(), 'accept')).toMatchObject({ status: 404 })
  })
})

function deferred() {
  let resolve!: () => void
  const promise = new Promise<void>((done) => { resolve = done })
  return { promise, resolve }
}
