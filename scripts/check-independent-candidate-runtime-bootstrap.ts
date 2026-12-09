import { readFile, stat } from 'node:fs/promises'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

import {
  evaluateIndependentCandidateRuntimeBootstrap,
  safeBootstrapBlocker,
} from '../src/lib/independent-candidate-runtime-bootstrap'
import {
  collectKnownTrackResources,
  independentCandidateIsolationEnvironment,
} from './check-independent-candidate-isolation'

const MAX_ARTIFACT_BYTES = 64 * 1024

export async function buildIndependentCandidateRuntimeBootstrapReadiness(
  args: readonly string[],
  environment: NodeJS.ProcessEnv,
  now = new Date(),
) {
  try {
    const file = readExplicitFileArgument(args)
    const fileStat = await stat(file)
    if (!fileStat.isFile() || fileStat.size <= 0 || fileStat.size > MAX_ARTIFACT_BYTES) {
      throw new Error('independent_candidate_bootstrap_artifact_invalid')
    }
    const result = evaluateIndependentCandidateRuntimeBootstrap({
      rawArtifact: await readFile(file, 'utf8'),
      environment: independentCandidateIsolationEnvironment(environment),
      knownResources: collectKnownTrackResources(environment),
      now,
    })
    return {
      object: 'independent_candidate_runtime_bootstrap_readiness' as const,
      schema_version: 1 as const,
      ready: result.ready,
      product_ready: false as const,
      mode: 'read_only_artifact_check' as const,
      blockers: result.blockers,
      ...(result.ready
        ? {
            metadata: {
              content_sha256: result.artifact.contentSha256,
              observed_at: result.artifact.observedAt.toISOString(),
              release: result.artifact.release,
              revision: result.artifact.revision,
            },
          }
        : {}),
      side_effects: safeSideEffects(),
    }
  } catch (error) {
    return {
      object: 'independent_candidate_runtime_bootstrap_readiness' as const,
      schema_version: 1 as const,
      ready: false as const,
      product_ready: false as const,
      mode: 'read_only_artifact_check' as const,
      blockers: [safeBootstrapBlocker(error)],
      side_effects: safeSideEffects(),
    }
  }
}

function readExplicitFileArgument(args: readonly string[]) {
  if (args.length !== 2 || args[0] !== '--file' || !args[1]?.trim()) {
    throw new Error('independent_candidate_bootstrap_artifact_file_required')
  }
  return args[1]
}

function safeSideEffects() {
  return {
    accesses_network: false,
    accesses_database: false,
    writes_ledger: false,
    writes_sessions: false,
    calls_payment_provider: false,
    calls_inference_provider: false,
    mutates_state: false,
  }
}

async function main() {
  const report = await buildIndependentCandidateRuntimeBootstrapReadiness(
    process.argv.slice(2),
    process.env,
  )
  process.stdout.write(`${JSON.stringify(report, null, 2)}\n`)
  if (!report.ready) process.exitCode = 1
}

if (typeof process.argv[1] === 'string' && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await main()
}
