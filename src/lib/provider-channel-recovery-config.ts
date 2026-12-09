export type ProviderChannelRecoveryConfig =
  | { enabled: false }
  | {
      enabled: true
      secret: string
      batchLimit: number
      concurrency: number
      timeoutMs: number
    }

const DEFAULT_BATCH_LIMIT = 64
const MAX_BATCH_LIMIT = 64
const DEFAULT_CONCURRENCY = 3
const MAX_CONCURRENCY = 8
const DEFAULT_TIMEOUT_MS = 5_000
const MAX_TIMEOUT_MS = 30_000
const PLACEHOLDER_SECRET = /(change-?me|example|placeholder|replace-(?:me|with))/i

/**
 * Scheduled recovery is a separately enabled internal capability. Invalid
 * enabled configuration throws so callers can fail closed without exposing
 * which setting was rejected.
 */
export function readProviderChannelRecoveryConfig(
  environment: NodeJS.ProcessEnv = process.env,
): ProviderChannelRecoveryConfig {
  const enabled = readBoolean(
    environment.PROVIDER_CHANNEL_RECOVERY_ENABLED,
    'PROVIDER_CHANNEL_RECOVERY_ENABLED',
  )
  if (!enabled) return { enabled: false }

  const secret = environment.PROVIDER_CHANNEL_RECOVERY_SECRET?.trim() ?? ''
  if (secret.length < 32 || PLACEHOLDER_SECRET.test(secret)) {
    throw new Error(
      'PROVIDER_CHANNEL_RECOVERY_SECRET must be a non-placeholder secret of at least 32 characters',
    )
  }

  return {
    enabled: true,
    secret,
    batchLimit: readBoundedInteger(
      environment.PROVIDER_CHANNEL_RECOVERY_BATCH_LIMIT,
      'PROVIDER_CHANNEL_RECOVERY_BATCH_LIMIT',
      DEFAULT_BATCH_LIMIT,
      MAX_BATCH_LIMIT,
    ),
    concurrency: readBoundedInteger(
      environment.PROVIDER_CHANNEL_RECOVERY_CONCURRENCY,
      'PROVIDER_CHANNEL_RECOVERY_CONCURRENCY',
      DEFAULT_CONCURRENCY,
      MAX_CONCURRENCY,
    ),
    timeoutMs: readBoundedInteger(
      environment.PROVIDER_CHANNEL_RECOVERY_TIMEOUT_MS,
      'PROVIDER_CHANNEL_RECOVERY_TIMEOUT_MS',
      DEFAULT_TIMEOUT_MS,
      MAX_TIMEOUT_MS,
    ),
  }
}

function readBoolean(value: string | undefined, name: string): boolean {
  const normalized = value?.trim().toLowerCase()
  if (normalized === undefined || normalized === '' || normalized === 'false') {
    return false
  }
  if (normalized === 'true') return true
  throw new Error(`${name} must be true or false`)
}

function readBoundedInteger(
  value: string | undefined,
  name: string,
  fallback: number,
  maximum: number,
): number {
  if (value === undefined || value.trim() === '') return fallback
  const normalized = value.trim()
  if (!/^\d+$/.test(normalized)) throw new Error(`${name} must be an integer`)
  const parsed = Number(normalized)
  if (!Number.isSafeInteger(parsed) || parsed < 1 || parsed > maximum) {
    throw new Error(`${name} must be between 1 and ${maximum}`)
  }
  return parsed
}
