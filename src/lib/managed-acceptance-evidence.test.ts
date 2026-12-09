import { createHash } from 'node:crypto'
import { describe, expect, it } from 'vitest'

import {
  managedAcceptanceSubjectSha256,
  readManagedAcceptanceEvidenceManifest,
} from './managed-acceptance-evidence'
import {
  MANAGED_ACCEPTANCE_OBJECTS,
  MANAGED_ACCEPTANCE_REQUIRED_ASSERTIONS,
  parseManagedAcceptanceArtifact,
} from './managed-acceptance-artifact'
import type { ManagedCoreConfig } from './sub2api-managed-client.server'

const now = new Date('2026-09-22T12:00:00.000Z')
const config: ManagedCoreConfig = {
  instanceId: 'managed-live',
  environment: 'live',
  origin: 'https://native.example.invalid',
  adminKey: 'not-exposed',
  secret: 'not-exposed-and-long-enough-for-the-test',
  groupId: 7,
  maxRequestCostMicroUsd: 1_000_000,
}

function fixture() {
  const environment: Record<string, string> = {
    MANAGED_SANDBOX_ACCEPTANCE_REF: 'acceptance/sandbox-2026-09-22',
    MANAGED_AUTHENTICATED_ACCEPTANCE_REF: 'acceptance/authenticated-2026-09-22',
    MANAGED_IMAGE_ACCEPTANCE_REF: 'acceptance/image-2026-09-22',
    SUB2API_MANAGED_IMAGE_MODELS_JSON: '[{"id":"openai/gpt-image-2"}]',
  }
  const artifacts = Object.fromEntries(
    (['sandbox', 'authenticated', 'image'] as const).map((type) => {
      const raw = JSON.stringify({
        assertions: MANAGED_ACCEPTANCE_REQUIRED_ASSERTIONS[type].map((name) => ({
          name,
          passed: true,
        })),
        completed_at: '2026-09-22T10:00:00.000Z',
        environment: 'test',
        isolation: 'isolated',
        object: MANAGED_ACCEPTANCE_OBJECTS[type],
        safety: {
          provider_egress: false,
          real_payment: false,
          secrets_logged: false,
        },
        status: 'passed',
      })
      return [type, { parsed: parseManagedAcceptanceArtifact(raw, now), raw }]
    }),
  ) as Record<
    'sandbox' | 'authenticated' | 'image',
    { parsed: ReturnType<typeof parseManagedAcceptanceArtifact>; raw: string }
  >
  environment.MANAGED_SANDBOX_ACCEPTANCE_ARTIFACT_JSON = artifacts.sandbox.raw
  environment.MANAGED_AUTHENTICATED_ACCEPTANCE_ARTIFACT_JSON =
    artifacts.authenticated.raw
  environment.MANAGED_IMAGE_ACCEPTANCE_ARTIFACT_JSON = artifacts.image.raw
  const manifest = JSON.stringify({
    schema: 'wheelrouter.managed-acceptance-evidence.v1',
    instance_id: config.instanceId,
    environment: config.environment,
    observed_at: '2026-09-22T11:30:00.000Z',
    expires_at: '2026-09-23T11:30:00.000Z',
    evidence: (['sandbox', 'authenticated', 'image'] as const).map((type) => ({
      type,
      reference: environment[type === 'sandbox'
        ? 'MANAGED_SANDBOX_ACCEPTANCE_REF'
        : type === 'authenticated'
          ? 'MANAGED_AUTHENTICATED_ACCEPTANCE_REF'
          : 'MANAGED_IMAGE_ACCEPTANCE_REF'],
      status: 'passed',
      completed_at: '2026-09-22T10:00:00.000Z',
      content_sha256: artifacts[type].parsed.contentSha256,
      subject_sha256: managedAcceptanceSubjectSha256(type, config, environment),
    })),
  })
  environment.MANAGED_ACCEPTANCE_EVIDENCE_MANIFEST_JSON = manifest
  environment.MANAGED_ACCEPTANCE_EVIDENCE_MANIFEST_SHA256 =
    createHash('sha256').update(manifest).digest('hex')
  return environment
}

describe('managed acceptance evidence manifest', () => {
  it('accepts a checksum-pinned, current, instance-bound manifest', () => {
    const evidence = readManagedAcceptanceEvidenceManifest(config, fixture(), now)
    expect([...evidence.evidence.keys()]).toEqual(['sandbox', 'authenticated', 'image'])
    expect(evidence.expiresAt.toISOString()).toBe('2026-09-23T11:30:00.000Z')
  })

  it('rejects non-passing evidence even with a recomputed manifest digest', () => {
    const environment = fixture()
    const manifest = JSON.parse(environment.MANAGED_ACCEPTANCE_EVIDENCE_MANIFEST_JSON)
    manifest.evidence[0].status = 'pending'
    environment.MANAGED_ACCEPTANCE_EVIDENCE_MANIFEST_JSON = JSON.stringify(manifest)
    environment.MANAGED_ACCEPTANCE_EVIDENCE_MANIFEST_SHA256 = createHash('sha256')
      .update(environment.MANAGED_ACCEPTANCE_EVIDENCE_MANIFEST_JSON).digest('hex')
    expect(() => readManagedAcceptanceEvidenceManifest(config, environment, now))
      .toThrow('managed_acceptance_evidence_mismatch')
  })

  it('rejects a manifest that omits authenticated HTTP acceptance', () => {
    const environment = fixture()
    const manifest = JSON.parse(environment.MANAGED_ACCEPTANCE_EVIDENCE_MANIFEST_JSON)
    manifest.evidence = manifest.evidence.filter(
      (item: { type: string }) => item.type !== 'authenticated',
    )
    environment.MANAGED_ACCEPTANCE_EVIDENCE_MANIFEST_JSON = JSON.stringify(manifest)
    environment.MANAGED_ACCEPTANCE_EVIDENCE_MANIFEST_SHA256 = createHash('sha256')
      .update(environment.MANAGED_ACCEPTANCE_EVIDENCE_MANIFEST_JSON).digest('hex')
    expect(() => readManagedAcceptanceEvidenceManifest(config, environment, now))
      .toThrow('managed_acceptance_evidence_mismatch')
  })

  it('binds authenticated acceptance to its own explicit reference', () => {
    const environment = fixture()
    environment.MANAGED_AUTHENTICATED_ACCEPTANCE_REF = 'acceptance/authenticated-other'
    expect(() => readManagedAcceptanceEvidenceManifest(config, environment, now))
      .toThrow('managed_acceptance_evidence_mismatch')
  })

  it('rejects expired manifests', () => {
    expect(() => readManagedAcceptanceEvidenceManifest(
      config,
      fixture(),
      new Date('2026-09-24T12:00:00.000Z'),
    )).toThrow('managed_acceptance_evidence_expired')
  })

  it('rejects empty artifact hashes even when the manifest is re-pinned', () => {
    const environment = fixture()
    const manifest = JSON.parse(environment.MANAGED_ACCEPTANCE_EVIDENCE_MANIFEST_JSON)
    manifest.evidence[0].content_sha256 = createHash('sha256').update('').digest('hex')
    environment.MANAGED_ACCEPTANCE_EVIDENCE_MANIFEST_JSON = JSON.stringify(manifest)
    environment.MANAGED_ACCEPTANCE_EVIDENCE_MANIFEST_SHA256 = createHash('sha256')
      .update(environment.MANAGED_ACCEPTANCE_EVIDENCE_MANIFEST_JSON).digest('hex')
    expect(() => readManagedAcceptanceEvidenceManifest(config, environment, now))
      .toThrow('managed_acceptance_evidence_mismatch')
  })

  it('rejects an arbitrary declared content hash even when the manifest is re-pinned', () => {
    const environment = fixture()
    const manifest = JSON.parse(environment.MANAGED_ACCEPTANCE_EVIDENCE_MANIFEST_JSON)
    manifest.evidence[0].content_sha256 = createHash('sha256')
      .update('different artifact').digest('hex')
    environment.MANAGED_ACCEPTANCE_EVIDENCE_MANIFEST_JSON = JSON.stringify(manifest)
    environment.MANAGED_ACCEPTANCE_EVIDENCE_MANIFEST_SHA256 = createHash('sha256')
      .update(environment.MANAGED_ACCEPTANCE_EVIDENCE_MANIFEST_JSON).digest('hex')
    expect(() => readManagedAcceptanceEvidenceManifest(config, environment, now))
      .toThrow('managed_acceptance_evidence_content_mismatch')
  })

  it('fails closed when the canonical acceptance artifact is unavailable', () => {
    const environment = fixture()
    delete environment.MANAGED_SANDBOX_ACCEPTANCE_ARTIFACT_JSON
    expect(() => readManagedAcceptanceEvidenceManifest(config, environment, now))
      .toThrow('managed_acceptance_evidence_content_unverified')
  })

  it('rejects unknown manifest and evidence fields', () => {
    for (const mutate of [
      (manifest: { extra?: boolean; evidence: Array<{ extra?: boolean }> }) => {
        manifest.extra = true
      },
      (manifest: { extra?: boolean; evidence: Array<{ extra?: boolean }> }) => {
        manifest.evidence[0]!.extra = true
      },
    ]) {
      const environment = fixture()
      const manifest = JSON.parse(environment.MANAGED_ACCEPTANCE_EVIDENCE_MANIFEST_JSON)
      mutate(manifest)
      environment.MANAGED_ACCEPTANCE_EVIDENCE_MANIFEST_JSON = JSON.stringify(manifest)
      environment.MANAGED_ACCEPTANCE_EVIDENCE_MANIFEST_SHA256 = createHash('sha256')
        .update(environment.MANAGED_ACCEPTANCE_EVIDENCE_MANIFEST_JSON).digest('hex')
      expect(() => readManagedAcceptanceEvidenceManifest(config, environment, now))
        .toThrow('managed_acceptance_evidence_invalid')
    }
  })
})
