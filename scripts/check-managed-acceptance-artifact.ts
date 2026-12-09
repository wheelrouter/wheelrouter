import { readFile, stat } from 'node:fs/promises'

import {
  parseManagedAcceptanceArtifact,
  safeManagedAcceptanceArtifactMetadata,
} from '../src/lib/managed-acceptance-artifact'

const MAX_ARTIFACT_BYTES = 256 * 1024

try {
  const file = readExplicitFileArgument(process.argv.slice(2))
  const fileStat = await stat(file)
  if (!fileStat.isFile() || fileStat.size <= 0 || fileStat.size > MAX_ARTIFACT_BYTES) {
    throw new Error('managed_acceptance_artifact_invalid')
  }
  const artifact = parseManagedAcceptanceArtifact(await readFile(file, 'utf8'))
  process.stdout.write(`${JSON.stringify({
    object: 'managed_acceptance_artifact_import',
    valid: true,
    mode: 'read_only_file_check',
    metadata: safeManagedAcceptanceArtifactMetadata(artifact),
    side_effects: {
      exposes_artifact_content: false,
      exposes_secret_values: false,
      accesses_network: false,
      accesses_database: false,
      calls_payment_provider: false,
      calls_inference_provider: false,
      mutates_state: false,
    },
  }, null, 2)}\n`)
} catch (error) {
  process.stdout.write(`${JSON.stringify({
    object: 'managed_acceptance_artifact_import',
    valid: false,
    mode: 'read_only_file_check',
    blocker: safeBlocker(error),
    side_effects: {
      exposes_artifact_content: false,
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

function readExplicitFileArgument(args: readonly string[]) {
  if (args.length !== 2 || args[0] !== '--file' || !args[1]?.trim()) {
    throw new Error('managed_acceptance_artifact_file_required')
  }
  return args[1]
}

function safeBlocker(error: unknown) {
  const message = error instanceof Error ? error.message : ''
  return /^managed_acceptance_artifact_[a-z_]{1,80}$/.test(message)
    ? message
    : 'managed_acceptance_artifact_invalid'
}
