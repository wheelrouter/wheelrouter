import { describe, expect, it } from 'vitest'

import {
  createManagedSandboxAcceptanceReport,
  type ManagedSandboxAcceptanceAssertion,
} from './managed-sandbox-acceptance-report'
import { parseManagedAcceptanceArtifact } from './managed-acceptance-artifact'

const completedAt = new Date('2026-09-22T10:00:00.000Z')
const assertions: ManagedSandboxAcceptanceAssertion[] = [
  { name: 'managed_identity_is_created_or_reused_once', passed: true },
  { name: 'native_test_credit_is_replay_safe', passed: true },
  { name: 'synthetic_text_receipt_reconciles_exact_cost', passed: true },
  { name: 'disabled_frontend_key_is_rejected', passed: true },
  { name: 'image_request_uses_account_scoped_native_key', passed: true },
  { name: 'image_receipt_reconciles_exact_cost', passed: true },
  { name: 'image_idempotency_replay_is_rejected', passed: true },
  { name: 'image_replay_creates_no_second_debit', passed: true },
]

describe('managed sandbox acceptance reporter', () => {
  it('creates a strict importer-compatible artifact only from required passes', () => {
    const serialized = createManagedSandboxAcceptanceReport({ assertions, completedAt })
    const artifact = parseManagedAcceptanceArtifact(serialized, completedAt)

    expect(artifact.type).toBe('sandbox')
    expect(artifact.assertions).toHaveLength(8)
    expect(serialized).not.toMatch(/password|authorization|cookie|bearer/i)
    expect(serialized).not.toContain('sandbox-fixture')
  })

  it('refuses to produce a passed artifact when an assertion failed', () => {
    expect(() => createManagedSandboxAcceptanceReport({
      assertions: assertions.map((assertion, index) =>
        index === 0 ? { ...assertion, passed: false } : assertion),
      completedAt,
    })).toThrow('managed_acceptance_artifact_assertions_invalid')
  })

  it('refuses to produce a passed artifact when a required assertion is missing', () => {
    expect(() => createManagedSandboxAcceptanceReport({
      assertions: assertions.filter((assertion) =>
        assertion.name !== 'disabled_frontend_key_is_rejected'),
      completedAt,
    })).toThrow('managed_acceptance_artifact_assertions_missing')
  })

  it('refuses a combined sandbox artifact missing image acceptance', () => {
    expect(() => createManagedSandboxAcceptanceReport({
      assertions: assertions.filter((assertion) =>
        assertion.name !== 'image_replay_creates_no_second_debit'),
      completedAt,
    })).toThrow('managed_acceptance_artifact_image_assertions_missing')
  })
})
