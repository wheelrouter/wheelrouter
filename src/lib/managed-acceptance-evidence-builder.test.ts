import { createHash } from 'node:crypto'
import { describe, expect, it } from 'vitest'

import {
  MANAGED_ACCEPTANCE_OBJECTS,
  parseManagedAcceptanceArtifact,
} from './managed-acceptance-artifact'
import { buildManagedAcceptanceEvidenceManifest } from './managed-acceptance-evidence-builder'
import {
  managedAcceptanceSubjectSha256,
  readManagedAcceptanceEvidenceManifest,
} from './managed-acceptance-evidence'
import type { ManagedCoreConfig } from './sub2api-managed-client.server'

const now = new Date('2026-09-22T12:00:00.000Z')
const config: ManagedCoreConfig = {
  instanceId: 'managed-live',
  environment: 'live',
  origin: 'https://native.example.invalid',
  adminKey: 'must-never-be-emitted',
  secret: 'must-never-be-emitted-and-long-enough',
  groupId: 7,
  maxRequestCostMicroUsd: 1_000_000,
}
const environment = {
  MANAGED_SANDBOX_ACCEPTANCE_REF: 'acceptance/sandbox-2026-09-22',
  MANAGED_AUTHENTICATED_ACCEPTANCE_REF: 'acceptance/authenticated-2026-09-22',
  MANAGED_IMAGE_ACCEPTANCE_REF: 'acceptance/image-2026-09-22',
  SUB2API_MANAGED_IMAGE_MODELS_JSON: JSON.stringify([{
    id: 'openai/gpt-image-2',
    upstream_model: 'gpt-image-2',
    name: 'GPT Image 2',
    max_cost_micro_usd: 1_000_000,
    max_images: 4,
    allowed_sizes: ['1024x1024'],
    allowed_qualities: ['high'],
  }]),
}

function artifact(
  type: 'sandbox' | 'authenticated' | 'image',
  completedAt = '2026-09-22T10:00:00.000Z',
  includeImageAssertions = false,
) {
  const assertions = type === 'sandbox'
    ? [
        'managed_identity_is_created_or_reused_once',
        'native_test_credit_is_replay_safe',
        'synthetic_text_receipt_reconciles_exact_cost',
        'disabled_frontend_key_is_rejected',
        ...(includeImageAssertions
          ? [
              'image_request_uses_account_scoped_native_key',
              'image_receipt_reconciles_exact_cost',
              'image_idempotency_replay_is_rejected',
              'image_replay_creates_no_second_debit',
            ]
          : []),
      ]
    : type === 'authenticated'
      ? [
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
        ]
      : [
        'image_request_uses_account_scoped_native_key',
        'image_receipt_reconciles_exact_cost',
        'image_idempotency_replay_is_rejected',
        'image_replay_creates_no_second_debit',
      ]
  return parseManagedAcceptanceArtifact(JSON.stringify({
    object: MANAGED_ACCEPTANCE_OBJECTS[type],
    status: 'passed',
    completed_at: completedAt,
    environment: 'test',
    isolation: 'isolated',
    assertions: assertions.map((name) => ({ name, passed: true })),
    safety: {
      provider_egress: false,
      real_payment: false,
      secrets_logged: false,
    },
  }), now)
}

describe('managed acceptance evidence builder', () => {
  it('builds byte-exact evidence that the production importer accepts', () => {
    const sandboxArtifact = artifact('sandbox')
    const authenticatedArtifact = artifact('authenticated')
    const imageArtifact = artifact('image')
    const built = buildManagedAcceptanceEvidenceManifest({
      sandboxArtifact,
      authenticatedArtifact,
      imageArtifact,
      config,
      environment,
      now,
    })
    expect(built.manifest.schema).toBe('wheelrouter.managed-acceptance-evidence.v1')
    expect(built.manifest.evidence.map((item) => item.type)).toEqual([
      'sandbox',
      'authenticated',
      'image',
    ])
    expect(built.manifestSha256).toBe(
      createHash('sha256').update(built.manifestJson).digest('hex'),
    )
    expect(() => readManagedAcceptanceEvidenceManifest(config, {
      ...environment,
      MANAGED_SANDBOX_ACCEPTANCE_ARTIFACT_JSON: sandboxArtifact.hashInput,
      MANAGED_AUTHENTICATED_ACCEPTANCE_ARTIFACT_JSON:
        authenticatedArtifact.hashInput,
      MANAGED_IMAGE_ACCEPTANCE_ARTIFACT_JSON: imageArtifact.hashInput,
      MANAGED_ACCEPTANCE_EVIDENCE_MANIFEST_JSON: built.manifestJson,
      MANAGED_ACCEPTANCE_EVIDENCE_MANIFEST_SHA256: built.manifestSha256,
    }, now)).not.toThrow()
  })

  it('derives image evidence only from the same sandbox artifact with every image assertion', () => {
    const sandboxArtifact = artifact('sandbox', undefined, true)
    const derivedEnvironment = {
      ...environment,
      MANAGED_IMAGE_ACCEPTANCE_REF: environment.MANAGED_SANDBOX_ACCEPTANCE_REF,
    }
    const built = buildManagedAcceptanceEvidenceManifest({
      sandboxArtifact,
      authenticatedArtifact: artifact('authenticated'),
      config,
      environment: derivedEnvironment,
      now,
    })

    expect(built.manifest.evidence[0]?.content_sha256).toBe(sandboxArtifact.contentSha256)
    expect(built.manifest.evidence[2]?.content_sha256).toBe(sandboxArtifact.contentSha256)
    expect(built.manifest.evidence[2]?.subject_sha256)
      .toBe(managedAcceptanceSubjectSha256('image', config, derivedEnvironment))
  })

  it('refuses to derive image evidence from a sandbox-only artifact', () => {
    expect(() => buildManagedAcceptanceEvidenceManifest({
      sandboxArtifact: artifact('sandbox'),
      authenticatedArtifact: artifact('authenticated'),
      config,
      environment,
      now,
    })).toThrow('managed_acceptance_evidence_image_assertions_missing')
  })

  it('refuses derived image evidence that names a different artifact reference', () => {
    expect(() => buildManagedAcceptanceEvidenceManifest({
      sandboxArtifact: artifact('sandbox', undefined, true),
      authenticatedArtifact: artifact('authenticated'),
      config,
      environment,
      now,
    })).toThrow('managed_acceptance_evidence_derived_reference_mismatch')
  })

  it('rejects swapped artifact types', () => {
    expect(() => buildManagedAcceptanceEvidenceManifest({
      sandboxArtifact: artifact('image'),
      authenticatedArtifact: artifact('authenticated'),
      imageArtifact: artifact('sandbox'),
      config,
      environment,
      now,
    })).toThrow('managed_acceptance_evidence_artifact_type_mismatch')
  })

  it('rejects an acceptance reference without a configured image allowlist', () => {
    expect(() => buildManagedAcceptanceEvidenceManifest({
      sandboxArtifact: artifact('sandbox'),
      authenticatedArtifact: artifact('authenticated'),
      imageArtifact: artifact('image'),
      config,
      environment: { ...environment, SUB2API_MANAGED_IMAGE_MODELS_JSON: '[]' },
      now,
    })).toThrow('managed_acceptance_evidence_image_models_missing')
  })

  it('does not include raw artifact assertions or managed secrets', () => {
    const built = buildManagedAcceptanceEvidenceManifest({
      sandboxArtifact: artifact('sandbox'),
      authenticatedArtifact: artifact('authenticated'),
      imageArtifact: artifact('image'),
      config,
      environment,
      now,
    })
    const serialized = JSON.stringify(built.manifest)
    expect(serialized).not.toContain('native_test_credit_is_replay_safe')
    expect(serialized).not.toContain('better_auth_session_is_valid')
    expect(serialized).not.toContain(config.adminKey)
    expect(serialized).not.toContain(config.secret)
  })

  it('requires a separate authenticated HTTP artifact of the exact type', () => {
    expect(() => buildManagedAcceptanceEvidenceManifest({
      sandboxArtifact: artifact('sandbox'),
      authenticatedArtifact: artifact('image'),
      imageArtifact: artifact('image'),
      config,
      environment,
      now,
    })).toThrow('managed_acceptance_evidence_artifact_type_mismatch')
  })
})
