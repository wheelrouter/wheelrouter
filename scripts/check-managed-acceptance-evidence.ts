import { readManagedAcceptanceEvidenceManifest } from '../src/lib/managed-acceptance-evidence'
import { readManagedCoreConfig } from '../src/lib/sub2api-managed-client.server'

try {
  const core = readManagedCoreConfig()
  if (!core) throw new Error('managed_core_disabled')
  const manifest = readManagedAcceptanceEvidenceManifest(core)
  process.stdout.write(`${JSON.stringify({
    object: 'managed_acceptance_evidence_readiness',
    ready: true,
    mode: 'read_only_preflight',
    instance_id: core.instanceId,
    environment: core.environment,
    observed_at: manifest.observedAt.toISOString(),
    expires_at: manifest.expiresAt.toISOString(),
    evidence: [...manifest.evidence.values()].map((item) => ({
      type: item.type,
      completed_at: item.completedAt.toISOString(),
      content_checksum_verified: true,
      subject_checksum_verified: true,
    })),
    side_effects: {
      exposes_secret_values: false,
      accesses_network: false,
      accesses_database: false,
      calls_payment_provider: false,
      calls_inference_provider: false,
      mutates_state: false,
    },
  }, null, 2)}\n`)
} catch (error) {
  const reason = error instanceof Error && /^[a-zA-Z0-9 _-]{1,240}$/.test(error.message)
    ? error.message
    : 'managed_acceptance_evidence_invalid'
  process.stdout.write(`${JSON.stringify({
    object: 'managed_acceptance_evidence_readiness',
    ready: false,
    mode: 'read_only_preflight',
    blocker: reason,
    side_effects: {
      exposes_secret_values: false,
      accesses_network: false,
      accesses_database: false,
      calls_payment_provider: false,
      calls_inference_provider: false,
      mutates_state: false,
    },
  }, null, 2)}\n`)
  process.exitCode = 1
}
