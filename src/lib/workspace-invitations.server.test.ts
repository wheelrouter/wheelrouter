import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

describe('workspace invitation lifecycle contract', () => {
  // This is a source-order guard, not a quote-style guard. Runtime/Postgres
  // invitation tests separately exercise the actual lifecycle behavior.
  const server = readFileSync('src/lib/workspaces.server.ts', 'utf8').replaceAll('"', "'")
  const migration = readFileSync(
    'drizzle/0078_workspace_invitation_lifecycle.sql',
    'utf8',
  )

  it('uses an exact normalized session email and a uniform unavailable result', () => {
    expect(server).toContain('invite.email !== email.value')
    expect(server).toContain("error: 'This invitation is unavailable.'")
    expect(server).not.toContain('includes(email.value)')
  })

  it('stores only a SHA-256 token hash and never returns a link from list rows', () => {
    expect(server).toContain("createHash('sha256').update(token, 'utf8').digest('hex')")
    expect(server).toContain('tokenHash,')
    const listMapper = server.slice(server.indexOf('function toOpenRouterWorkspaceInvite'))
    expect(listMapper).not.toContain('accept_path')
    expect(migration).toContain(
      'encode(sha256(convert_to("token", \'UTF8\')), \'hex\')',
    )
    expect(migration).toContain('DROP COLUMN IF EXISTS "token"')
    expect(migration).toContain('"workspace_invite_outbox"')
    expect(migration).toContain('"encrypted_token" text NOT NULL')
    expect(migration).toContain('"delivery_version" integer NOT NULL')
    expect(migration).toContain('"encryption_key_version" integer NOT NULL DEFAULT 1')
    expect(server).not.toContain('acceptPath,\n    delivery')
  })

  it('keeps delivery recoverable without rotating the active token before send', () => {
    expect(server).toContain('.insert(workspaceInviteOutbox)')
    expect(server).toContain("status: 'failed'")
    expect(server).toContain('leaseExpiresAt: new Date(now.getTime() + 60_000)')
    expect(server).toContain(
      'lt(workspaceInvite.activeDeliveryVersion, outbox.deliveryVersion)',
    )
    expect(server).not.toContain(
      'eq(workspaceInvite.nextDeliveryVersion, outbox.deliveryVersion)',
    )
    expect(server).toContain('eq(workspaceInviteOutbox.leaseOwner, leaseOwner)')
    expect(server).toContain('eq(workspaceInviteOutbox.leaseToken, leaseToken)')
    expect(server).toContain("process.env.WORKSPACE_INVITATION_ENCRYPTION_KEY?.trim()")
    expect(server).not.toContain(
      "process.env.BETTER_AUTH_SECRET?.trim() ||",
    )
    expect(server).toContain("status: 'superseded'")
    expect(server.indexOf("await delivery.send({")).toBeLessThan(
      server.indexOf('tokenHash: outbox.tokenHash'),
    )
  })

  it('rejects invitations for an existing member before queuing delivery', () => {
    expect(server).toContain("error: 'This user is already a workspace member.'")
    expect(server.indexOf('if (member) return { memberExists: true }')).toBeLessThan(
      server.indexOf('.insert(workspaceInviteOutbox)'),
    )
    expect(server).toContain('if (existingMember) return unavailableInvite()')
  })

  it('serializes competing decisions and applies every terminal transition with CAS', () => {
    expect(server).toContain(".for('update')")
    for (const terminal of [
      'acceptedAt',
      'rejectedAt',
      'revokedAt',
      'expiredAt',
    ]) {
      expect(server).toContain(`isNull(workspaceInvite.${terminal})`)
    }
    expect(server).toContain('gt(workspaceInvite.expiresAt, now)')
    expect(server.indexOf('.set({ acceptedAt: now')).toBeLessThan(
      server.indexOf('.insert(workspaceMember)', server.indexOf('.set({ acceptedAt: now')),
    )
  })

  it('keeps terminal state and audit invariants in the expand-only migration', () => {
    expect(migration).toContain(
      'num_nonnulls("accepted_at", "rejected_at", "revoked_at", "expired_at") <= 1',
    )
    expect(migration).toContain('"workspace_invite_audit_action_check"')
    expect(migration).toContain("'created', 'resent', 'accepted', 'rejected', 'revoked', 'expired'")
  })
})
