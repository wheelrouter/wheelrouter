export type WorkspaceInviteDeliveryStatus =
  | 'pending'
  | 'sending'
  | 'failed'
  | 'sent'
  | 'superseded'

export function canClaimWorkspaceInviteDelivery(input: {
  leaseExpiresAt: Date | null
  now: Date
  status: string
}) {
  return (
    input.status === 'pending' ||
    input.status === 'failed' ||
    (input.status === 'sending' &&
      input.leaseExpiresAt !== null &&
      input.leaseExpiresAt <= input.now)
  )
}

export function shouldActivateWorkspaceInviteDelivery(
  activeDeliveryVersion: number,
  completedDeliveryVersion: number,
) {
  return completedDeliveryVersion > activeDeliveryVersion
}

export function ownsWorkspaceInviteDeliveryLease(
  row: { leaseOwner: string | null; leaseToken: string | null; status: string },
  lease: { owner: string; token: string },
) {
  return (
    row.status === 'sending' &&
    row.leaseOwner === lease.owner &&
    row.leaseToken === lease.token
  )
}
