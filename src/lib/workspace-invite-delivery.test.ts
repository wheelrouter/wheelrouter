import { describe, expect, it } from 'vitest'

import {
  canClaimWorkspaceInviteDelivery,
  ownsWorkspaceInviteDeliveryLease,
  shouldActivateWorkspaceInviteDelivery,
} from '#/lib/workspace-invite-delivery'

describe('workspace invitation delivery state machine', () => {
  it('activates the highest successful version, even when a newer version failed first', () => {
    let active = 0
    expect(shouldActivateWorkspaceInviteDelivery(active, 2)).toBe(true)
    // v2 fails, so it never changes the active version. A late v1 success remains valid.
    expect(shouldActivateWorkspaceInviteDelivery(active, 1)).toBe(true)
    active = 1
    expect(shouldActivateWorkspaceInviteDelivery(active, 2)).toBe(true)
    active = 2
    expect(shouldActivateWorkspaceInviteDelivery(active, 1)).toBe(false)
  })

  it('reclaims expired leases and fences stale workers from applying results', () => {
    const now = new Date('2026-09-10T00:00:00Z')
    expect(
      canClaimWorkspaceInviteDelivery({
        leaseExpiresAt: new Date('2026-09-09T23:59:59Z'),
        now,
        status: 'sending',
      }),
    ).toBe(true)
    const current = {
      leaseOwner: 'worker-b',
      leaseToken: 'fence-2',
      status: 'sending',
    }
    expect(
      ownsWorkspaceInviteDeliveryLease(current, {
        owner: 'worker-a',
        token: 'fence-1',
      }),
    ).toBe(false)
    expect(
      ownsWorkspaceInviteDeliveryLease(current, {
        owner: 'worker-b',
        token: 'fence-2',
      }),
    ).toBe(true)
  })
})
