import { pathToFileURL } from 'node:url'

import {
  readProviderChannelRecoveryConfig,
} from '../src/lib/provider-channel-recovery-config'

type SafeRecoverySettings = Readonly<{
  batchLimit: number
  concurrency: number
  timeoutMs: number
}>

export type ProviderChannelRecoveryReadiness =
  | {
      status: 'disabled'
      ready: false
      requireConfigured: boolean
      blocker: 'not_configured' | null
    }
  | {
      status: 'ready'
      ready: true
      requireConfigured: boolean
      settings: SafeRecoverySettings
    }
  | {
      status: 'invalid'
      ready: false
      requireConfigured: boolean
      blocker: 'invalid_configuration' | 'invalid_arguments'
    }

export function inspectProviderChannelRecoveryReadiness(
  environment: NodeJS.ProcessEnv,
  options: { requireConfigured?: boolean } = {},
): ProviderChannelRecoveryReadiness {
  const requireConfigured = options.requireConfigured ?? false

  try {
    const config = readProviderChannelRecoveryConfig(environment)
    if (!config.enabled) {
      return {
        status: 'disabled',
        ready: false,
        requireConfigured,
        blocker: requireConfigured ? 'not_configured' : null,
      }
    }
    return {
      status: 'ready',
      ready: true,
      requireConfigured,
      settings: {
        batchLimit: config.batchLimit,
        concurrency: config.concurrency,
        timeoutMs: config.timeoutMs,
      },
    }
  } catch {
    return {
      status: 'invalid',
      ready: false,
      requireConfigured,
      blocker: 'invalid_configuration',
    }
  }
}

export function serializeProviderChannelRecoveryReadiness(
  result: ProviderChannelRecoveryReadiness,
) {
  return {
    object: 'provider_channel_recovery_scheduler_readiness',
    status: result.status,
    ready: result.ready,
    require_configured: result.requireConfigured,
    blocker: result.status === 'ready' ? null : result.blocker,
    endpoint: '/api/internal/provider-channel-recovery',
    method: 'POST',
    secret_configured: result.status === 'ready',
    settings: result.status === 'ready'
      ? {
          batch_limit: result.settings.batchLimit,
          concurrency: result.settings.concurrency,
          timeout_ms: result.settings.timeoutMs,
        }
      : null,
    database_connections: 0,
    network_requests: 0,
  }
}

export function parseProviderChannelRecoveryReadinessArgs(args: string[]) {
  if (args.length === 0) return { requireConfigured: false } as const
  if (args.length === 1 && args[0] === '--require-configured') {
    return { requireConfigured: true } as const
  }
  return null
}

export function shouldFailProviderChannelRecoveryReadiness(
  result: ProviderChannelRecoveryReadiness,
) {
  return result.status === 'invalid'
    || (result.requireConfigured && result.status === 'disabled')
}

async function main() {
  const options = parseProviderChannelRecoveryReadinessArgs(process.argv.slice(2))
  const result: ProviderChannelRecoveryReadiness = options
    ? inspectProviderChannelRecoveryReadiness(process.env, options)
    : {
        status: 'invalid',
        ready: false,
        requireConfigured: false,
        blocker: 'invalid_arguments',
      }

  process.stdout.write(
    `${JSON.stringify(serializeProviderChannelRecoveryReadiness(result))}\n`,
  )
  if (shouldFailProviderChannelRecoveryReadiness(result)) process.exitCode = 1
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await main()
}
