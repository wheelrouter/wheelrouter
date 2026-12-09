import { parseManagedAcceptanceArtifact } from '../src/lib/managed-acceptance-artifact'
import { buildManagedAcceptanceEvidenceManifest } from '../src/lib/managed-acceptance-evidence-builder'
import { readBoundedEvidenceFileAsync } from '../src/lib/bounded-evidence-file-reader'
import { readManagedCoreConfig } from '../src/lib/sub2api-managed-client.server'

const MAX_ARTIFACT_BYTES = 256 * 1024

try {
  const files = readExplicitFiles(process.argv.slice(2))
  const [sandboxRaw, authenticatedRaw, imageRaw] = await Promise.all([
    readArtifact(files.sandbox),
    readArtifact(files.authenticated),
    files.image ? readArtifact(files.image) : undefined,
  ])
  const sandboxArtifact = parseManagedAcceptanceArtifact(sandboxRaw)
  const authenticatedArtifact = parseManagedAcceptanceArtifact(authenticatedRaw)
  const imageArtifact = imageRaw
    ? parseManagedAcceptanceArtifact(imageRaw)
    : undefined
  const config = readManagedCoreConfig()
  if (!config) throw new Error('managed_acceptance_evidence_managed_core_disabled')
  const built = buildManagedAcceptanceEvidenceManifest({
    sandboxArtifact,
    authenticatedArtifact,
    imageArtifact,
    config,
    environment: process.env,
  })

  process.stdout.write(`${JSON.stringify({
    object: 'managed_acceptance_evidence_manifest_build',
    valid: true,
    mode: 'read_only_explicit_file_build',
    manifest: built.manifest,
    manifest_json: built.manifestJson,
    manifest_sha256: built.manifestSha256,
    side_effects: safeSideEffects(),
  }, null, 2)}\n`)
} catch (error) {
  process.stdout.write(`${JSON.stringify({
    object: 'managed_acceptance_evidence_manifest_build',
    valid: false,
    mode: 'read_only_explicit_file_build',
    blocker: safeBlocker(error),
    side_effects: safeSideEffects(),
  }, null, 2)}\n`)
  process.exitCode = 1
}

async function readArtifact(file: string) {
  try {
    return (await readBoundedEvidenceFileAsync(file, MAX_ARTIFACT_BYTES)).toString('utf8')
  } catch {
    throw new Error('managed_acceptance_artifact_invalid')
  }
}

function readExplicitFiles(args: readonly string[]) {
  if (args.length !== 4 && args.length !== 6) {
    throw new Error('managed_acceptance_evidence_files_required')
  }
  const values = new Map<string, string>()
  for (let index = 0; index < args.length; index += 2) {
    const flag = args[index]
    const value = args[index + 1]?.trim()
    if (
      (flag !== '--sandbox-file' &&
        flag !== '--authenticated-file' &&
        flag !== '--image-file') ||
      !value ||
      values.has(flag)
    ) {
      throw new Error('managed_acceptance_evidence_files_required')
    }
    values.set(flag, value)
  }
  const sandbox = values.get('--sandbox-file')
  const authenticated = values.get('--authenticated-file')
  const image = values.get('--image-file')
  if (!sandbox || !authenticated) {
    throw new Error('managed_acceptance_evidence_files_required')
  }
  return { sandbox, authenticated, image }
}

function safeBlocker(error: unknown) {
  const message = error instanceof Error ? error.message : ''
  return /^managed_(acceptance|core)[a-z0-9_]{1,100}$/.test(message)
    ? message
    : 'managed_acceptance_evidence_build_invalid'
}

function safeSideEffects() {
  return {
    exposes_artifact_content: false,
    exposes_secret_values: false,
    runs_acceptance_harness: false,
    accesses_network: false,
    accesses_database: false,
    calls_payment_provider: false,
    calls_inference_provider: false,
    mutates_state: false,
    writes_files: false,
  }
}
