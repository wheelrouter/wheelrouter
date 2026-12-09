import { describe, expect, it } from 'vitest'

import {
  MANAGED_ACCEPTANCE_OBJECTS,
  parseManagedAcceptanceArtifact,
  safeManagedAcceptanceArtifactMetadata,
  type ManagedAcceptanceArtifactType,
} from './managed-acceptance-artifact'

const now = new Date('2026-09-22T12:00:00.000Z')

const requiredAssertions: Record<ManagedAcceptanceArtifactType, string[]> = {
  authenticated: [
    'better_auth_session_is_valid',
    'session_user_belongs_to_isolated_database',
    'session_catalog_is_account_scoped_and_managed',
    'native_identity_is_created_or_reused_once',
    'native_test_balance_is_pre_funded',
    'session_created_frontend_api_key_over_http',
    'api_key_reads_models_over_http',
    'api_key_completes_synthetic_text_over_http',
    'api_key_completes_synthetic_image_over_http',
    'disabled_frontend_key_is_rejected_over_http',
  ],
  image: [
    'image_request_uses_account_scoped_native_key',
    'image_receipt_reconciles_exact_cost',
    'image_idempotency_replay_is_rejected',
    'image_replay_creates_no_second_debit',
  ],
  sandbox: [
    'managed_identity_is_created_or_reused_once',
    'native_test_credit_is_replay_safe',
    'synthetic_text_receipt_reconciles_exact_cost',
    'disabled_frontend_key_is_rejected',
  ],
}

function fixture(type: ManagedAcceptanceArtifactType) {
  return {
    object: MANAGED_ACCEPTANCE_OBJECTS[type],
    status: 'passed',
    completed_at: '2026-09-22T11:00:00.000Z',
    environment: 'test',
    isolation: 'isolated',
    assertions: requiredAssertions[type].map((name) => ({ name, passed: true })),
    safety: {
      provider_egress: false,
      real_payment: false,
      secrets_logged: false,
    },
  }
}

describe('managed acceptance artifact import', () => {
  for (const type of ['sandbox', 'authenticated', 'image'] as const) {
    it(`normalizes and hashes the known ${type} smoke`, () => {
      const artifact = parseManagedAcceptanceArtifact(JSON.stringify(fixture(type)), now)
      const metadata = safeManagedAcceptanceArtifactMetadata(artifact)

      expect(metadata).toMatchObject({
        assertionCount: requiredAssertions[type].length,
        completedAt: '2026-09-22T11:00:00.000Z',
        object: MANAGED_ACCEPTANCE_OBJECTS[type],
        status: 'passed',
        type,
      })
      expect(metadata.contentSha256).toMatch(/^[a-f0-9]{64}$/)
      expect(metadata).not.toHaveProperty('hashInput')
    })
  }

  it('produces a stable hash across field and assertion order', () => {
    const left = fixture('image')
    const right = {
      safety: {
        secrets_logged: false,
        real_payment: false,
        provider_egress: false,
      },
      assertions: [...left.assertions].reverse(),
      isolation: left.isolation,
      environment: left.environment,
      completed_at: left.completed_at,
      status: left.status,
      object: left.object,
    }

    expect(parseManagedAcceptanceArtifact(JSON.stringify(left), now).contentSha256)
      .toBe(parseManagedAcceptanceArtifact(JSON.stringify(right), now).contentSha256)
  })

  it.each([
    ['failed status', (value: ReturnType<typeof fixture>) => { value.status = 'failed' }],
    ['non-test environment', (value: ReturnType<typeof fixture>) => { value.environment = 'live' }],
    ['non-isolated run', (value: ReturnType<typeof fixture>) => { value.isolation = 'shared' }],
    ['provider egress', (value: ReturnType<typeof fixture>) => { value.safety.provider_egress = true }],
    ['real payment', (value: ReturnType<typeof fixture>) => { value.safety.real_payment = true }],
    ['secret logging', (value: ReturnType<typeof fixture>) => { value.safety.secrets_logged = true }],
  ])('rejects %s', (_name, mutate) => {
    const value = fixture('sandbox')
    mutate(value)
    expect(() => parseManagedAcceptanceArtifact(JSON.stringify(value), now))
      .toThrow('managed_acceptance_artifact_not_safe')
  })

  it('rejects a failed assertion and a missing required assertion', () => {
    const failed = fixture('authenticated')
    failed.assertions[0]!.passed = false
    expect(() => parseManagedAcceptanceArtifact(JSON.stringify(failed), now))
      .toThrow('managed_acceptance_artifact_assertions_invalid')

    const missing = fixture('authenticated')
    missing.assertions.pop()
    expect(() => parseManagedAcceptanceArtifact(JSON.stringify(missing), now))
      .toThrow('managed_acceptance_artifact_assertions_missing')
  })

  it('rejects unknown object types and conflicting unknown fields', () => {
    const unknown = { ...fixture('sandbox'), object: 'managed_checkout_acceptance' }
    expect(() => parseManagedAcceptanceArtifact(JSON.stringify(unknown), now))
      .toThrow('managed_acceptance_artifact_unknown')

    const conflict = { ...fixture('sandbox'), Status: 'passed' }
    expect(() => parseManagedAcceptanceArtifact(JSON.stringify(conflict), now))
      .toThrow('managed_acceptance_artifact_unknown_field')
  })

  it('rejects secret-bearing fields before normalizing', () => {
    const value = { ...fixture('image'), session_cookie: 'do-not-import' }
    expect(() => parseManagedAcceptanceArtifact(JSON.stringify(value), now))
      .toThrow('managed_acceptance_artifact_secret_field')
  })

  it('rejects future and non-canonical timestamps', () => {
    const future = fixture('sandbox')
    future.completed_at = '2026-09-23T12:00:00.000Z'
    expect(() => parseManagedAcceptanceArtifact(JSON.stringify(future), now))
      .toThrow('managed_acceptance_artifact_time_invalid')

    const nonCanonical = fixture('sandbox')
    nonCanonical.completed_at = '2026-09-22T11:00:00Z'
    expect(() => parseManagedAcceptanceArtifact(JSON.stringify(nonCanonical), now))
      .toThrow('managed_acceptance_artifact_time_invalid')
  })

  it('rejects malformed, oversized, and duplicate assertions', () => {
    expect(() => parseManagedAcceptanceArtifact('{', now))
      .toThrow('managed_acceptance_artifact_invalid')
    expect(() => parseManagedAcceptanceArtifact(`{"padding":"${'x'.repeat(300_000)}"}`, now))
      .toThrow('managed_acceptance_artifact_invalid')

    const duplicate = fixture('image')
    duplicate.assertions.push({ ...duplicate.assertions[0]! })
    expect(() => parseManagedAcceptanceArtifact(JSON.stringify(duplicate), now))
      .toThrow('managed_acceptance_artifact_assertions_invalid')
  })
})
