import {
  MANAGED_ACCEPTANCE_REQUIRED_ASSERTIONS,
  parseManagedAcceptanceArtifact,
} from './managed-acceptance-artifact'

export type ManagedSandboxAcceptanceAssertion = Readonly<{
  name: string
  passed: boolean
}>

/**
 * Produces the stdout artifact only after the shared strict importer accepts
 * it. Callers may report progress elsewhere, but must not serialize their own
 * passed artifact before every required assertion has completed.
 */
export function createManagedSandboxAcceptanceReport(input: {
  assertions: readonly ManagedSandboxAcceptanceAssertion[]
  completedAt?: Date
}) {
  const serialized = JSON.stringify({
    object: 'managed_sandbox_acceptance',
    status: 'passed',
    completed_at: (input.completedAt ?? new Date()).toISOString(),
    environment: 'test',
    isolation: 'isolated',
    assertions: input.assertions,
    safety: {
      provider_egress: false,
      real_payment: false,
      secrets_logged: false,
    },
  })

  const artifact = parseManagedAcceptanceArtifact(serialized, input.completedAt)
  const passed = new Set(artifact.assertions.map((assertion) => assertion.name))
  if (MANAGED_ACCEPTANCE_REQUIRED_ASSERTIONS.image.some((name) => !passed.has(name))) {
    throw new Error('managed_acceptance_artifact_image_assertions_missing')
  }
  return serialized
}
