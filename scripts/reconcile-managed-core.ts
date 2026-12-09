import { evaluateManagedRecoveryRemoteAuthorization } from '#/lib/managed-recovery-remote-authorization'
import { runManagedRecoveryCli } from '#/lib/managed-recovery-cli'

// Run with the same explicit DATABASE_URL and managed instance configuration
// as the application. Never discover credentials or change runtime targets.
if (process.argv.slice(2).join(' ') !== '--apply') {
  console.log('Use --apply to recover verified paid orders and pending native usage. Does not charge Stripe or replay inference.')
  process.exit(0)
}

const remoteAuthorization = evaluateManagedRecoveryRemoteAuthorization({
  databaseUrl: process.env.DATABASE_URL,
  remoteAuthorization: process.env.MANAGED_RECOVERY_REMOTE_AUTHORIZATION,
  expectedRemoteHost: process.env.MANAGED_RECOVERY_EXPECTED_REMOTE_HOST,
})

if (!remoteAuthorization.allowed) {
  console.error(
    'Managed recovery authorization failed before loading business modules.',
  )
  process.exit(1)
}

try {
  // Keep all modules that can initialize database-backed clients behind the
  // explicit target and remote-authorization checks above.
  const [
    { retryPendingNativeCreditOrders },
    { reconcilePendingManagedUsage },
    { readManagedCoreConfig },
    { withManagedRecoveryLock },
  ] = await Promise.all([
    import('#/lib/payment-order.server'),
    import('#/lib/sub2api-managed-reconciliation.server'),
    import('#/lib/sub2api-managed-client.server'),
    import('#/lib/managed-recovery-lock.server'),
  ])
  const result = await runManagedRecoveryCli({
    isManagedCoreConfigured: () => Boolean(readManagedCoreConfig()),
    retryPayments: retryPendingNativeCreditOrders,
    reconcileUsage: reconcilePendingManagedUsage,
    withLock: withManagedRecoveryLock,
  })
  if (result.kind === 'configuration_required') {
    console.error('Explicit managed-core configuration required')
    process.exit(1)
  }
  if (result.kind === 'already_running') {
    console.log(JSON.stringify({
      incomplete: true,
      error: 'managed_recovery_already_running',
    }))
    process.exit(result.exitCode)
  }
  console.log(JSON.stringify({
    incomplete: result.incomplete,
    payments: result.payments,
    usage: result.usage,
  }))
  process.exit(result.exitCode)
} catch {
  console.error('Managed recovery failed; verify database and immutable instance configuration. No automatic target fallback.')
  process.exit(1)
}
