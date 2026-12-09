import { createHash } from 'node:crypto'

import type { ManagedAcceptanceArtifact } from './managed-acceptance-artifact'
import { MANAGED_ACCEPTANCE_REQUIRED_ASSERTIONS } from './managed-acceptance-artifact'
import {
  managedAcceptanceSubjectSha256,
  readManagedAcceptanceEvidenceManifest,
} from './managed-acceptance-evidence'
import type { ManagedCoreConfig } from './sub2api-managed-client.server'
import { readManagedImageModels } from './sub2api-managed-image-config'

type Environment = Readonly<Record<string, string | undefined>>

const VALIDITY_MS = 24 * 60 * 60 * 1_000

export type ManagedAcceptanceEvidenceManifestValue = {
  schema: 'wheelrouter.managed-acceptance-evidence.v1'
  instance_id: string
  environment: 'test' | 'live'
  observed_at: string
  expires_at: string
  evidence: Array<{
    type: 'sandbox' | 'authenticated' | 'image'
    reference: string
    status: 'passed'
    completed_at: string
    content_sha256: string
    subject_sha256: string
  }>
}

export type ManagedAcceptanceEvidenceBuild = {
  manifest: ManagedAcceptanceEvidenceManifestValue
  manifestJson: string
  manifestSha256: string
}

/**
 * Builds the byte-exact deployment manifest from already imported acceptance
 * artifacts. It never sees raw artifact bytes and validates its own output
 * through the production manifest reader before returning it.
 */
export function buildManagedAcceptanceEvidenceManifest(input: {
  sandboxArtifact: ManagedAcceptanceArtifact
  authenticatedArtifact: ManagedAcceptanceArtifact
  imageArtifact?: ManagedAcceptanceArtifact
  config: ManagedCoreConfig
  environment: Environment
  now?: Date
}): ManagedAcceptanceEvidenceBuild {
  if (
    input.sandboxArtifact.type !== 'sandbox' ||
    input.authenticatedArtifact.type !== 'authenticated' ||
    (input.imageArtifact && input.imageArtifact.type !== 'image')
  ) {
    throw new Error('managed_acceptance_evidence_artifact_type_mismatch')
  }
  const imageArtifact = input.imageArtifact ?? deriveImageArtifact(
    input.sandboxArtifact,
    input.environment,
  )
  const now = input.now ?? new Date()
  if (!Number.isFinite(now.getTime())) {
    throw new Error('managed_acceptance_evidence_build_time_invalid')
  }
  if (readManagedImageModels(input.environment).length === 0) {
    throw new Error('managed_acceptance_evidence_image_models_missing')
  }

  const manifest: ManagedAcceptanceEvidenceManifestValue = {
    schema: 'wheelrouter.managed-acceptance-evidence.v1',
    instance_id: input.config.instanceId,
    environment: input.config.environment,
    observed_at: now.toISOString(),
    expires_at: new Date(now.getTime() + VALIDITY_MS).toISOString(),
    evidence: [
      evidenceRow('sandbox', input.sandboxArtifact, input.config, input.environment),
      evidenceRow(
        'authenticated',
        input.authenticatedArtifact,
        input.config,
        input.environment,
      ),
      evidenceRow('image', imageArtifact, input.config, input.environment),
    ],
  }
  const manifestJson = JSON.stringify(manifest)
  const manifestSha256 = sha256(manifestJson)

  readManagedAcceptanceEvidenceManifest(
    input.config,
    {
      ...input.environment,
      MANAGED_SANDBOX_ACCEPTANCE_ARTIFACT_JSON:
        input.sandboxArtifact.hashInput,
      MANAGED_AUTHENTICATED_ACCEPTANCE_ARTIFACT_JSON:
        input.authenticatedArtifact.hashInput,
      MANAGED_IMAGE_ACCEPTANCE_ARTIFACT_JSON: imageArtifact.hashInput,
      MANAGED_ACCEPTANCE_EVIDENCE_MANIFEST_JSON: manifestJson,
      MANAGED_ACCEPTANCE_EVIDENCE_MANIFEST_SHA256: manifestSha256,
    },
    now,
  )

  return { manifest, manifestJson, manifestSha256 }
}

function deriveImageArtifact(
  sandboxArtifact: ManagedAcceptanceArtifact,
  environment: Environment,
) {
  const assertions = new Set(sandboxArtifact.assertions.map((assertion) => assertion.name))
  if (
    MANAGED_ACCEPTANCE_REQUIRED_ASSERTIONS.image.some((name) => !assertions.has(name))
  ) {
    throw new Error('managed_acceptance_evidence_image_assertions_missing')
  }
  const sandboxReference = environment.MANAGED_SANDBOX_ACCEPTANCE_REF?.trim() ?? ''
  const imageReference = environment.MANAGED_IMAGE_ACCEPTANCE_REF?.trim() ?? ''
  if (!sandboxReference || sandboxReference !== imageReference) {
    throw new Error('managed_acceptance_evidence_derived_reference_mismatch')
  }
  return sandboxArtifact
}

function evidenceRow(
  type: 'sandbox' | 'authenticated' | 'image',
  artifact: ManagedAcceptanceArtifact,
  config: ManagedCoreConfig,
  environment: Environment,
) {
  const reference = type === 'sandbox'
    ? environment.MANAGED_SANDBOX_ACCEPTANCE_REF?.trim() ?? ''
    : type === 'authenticated'
      ? environment.MANAGED_AUTHENTICATED_ACCEPTANCE_REF?.trim() ?? ''
      : environment.MANAGED_IMAGE_ACCEPTANCE_REF?.trim() ?? ''
  return {
    type,
    reference,
    status: 'passed' as const,
    completed_at: artifact.completedAt.toISOString(),
    content_sha256: artifact.contentSha256,
    subject_sha256: managedAcceptanceSubjectSha256(type, config, environment),
  }
}

function sha256(value: string) {
  return createHash('sha256').update(value, 'utf8').digest('hex')
}
