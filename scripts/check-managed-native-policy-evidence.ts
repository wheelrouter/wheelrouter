import { readManagedCoreConfig } from '../src/lib/sub2api-managed-client.server'
import { readManagedNativePolicyEvidence } from '../src/lib/sub2api-managed-native-policy-evidence'

const enabled = process.env.SUB2API_MANAGED_NATIVE_POLICY_EVIDENCE_ENABLED === 'true'

if (!enabled) {
  process.stdout.write(`${JSON.stringify({
    object: 'managed_native_policy_evidence_readiness',
    enabled: false,
    ready: false,
    model_count: 0,
  })}\n`)
} else {
  try {
    const core = readManagedCoreConfig()
    if (!core) throw new Error('managed_core_disabled')
    const evidence = readManagedNativePolicyEvidence(core)
    process.stdout.write(`${JSON.stringify({
      object: 'managed_native_policy_evidence_readiness',
      enabled: true,
      ready: true,
      instance_id: core.instanceId,
      environment: core.environment,
      group_id: core.groupId,
      model_count: evidence.models.size,
      observed_at: evidence.observedAt.toISOString(),
      expires_at: evidence.expiresAt.toISOString(),
      checksum_verified: true,
    })}\n`)
  } catch (error) {
    process.stderr.write(`${JSON.stringify({
      object: 'managed_native_policy_evidence_readiness',
      enabled: true,
      ready: false,
      error: error instanceof Error ? error.message : 'managed_core_native_policy_evidence_invalid',
    })}\n`)
    process.exitCode = 1
  }
}
