const DEFAULT_RETENTION_DAYS = 7
const MAX_RETENTION_DAYS = 365

export type GenerationContentRetentionConfig = {
  enabled: boolean
  retentionDays: number
  retentionDaysReason:
    | 'above_maximum'
    | 'invalid'
    | 'not_configured'
    | null
  retentionDaysStatus: 'clamped' | 'configured' | 'defaulted'
}

/**
 * Reads generation-content retention settings without retaining or returning
 * the supplied environment values.
 */
export function readGenerationContentRetentionConfig(
  environment: Record<string, string | undefined>,
): GenerationContentRetentionConfig {
  const enabled =
    environment.GENERATION_CONTENT_RETENTION_ENABLED === 'true'
  const daysValue = environment.GENERATION_CONTENT_RETENTION_DAYS

  if (daysValue === undefined || daysValue.trim() === '') {
    return {
      enabled,
      retentionDays: DEFAULT_RETENTION_DAYS,
      retentionDaysReason: 'not_configured',
      retentionDaysStatus: 'defaulted',
    }
  }

  const normalizedDays = daysValue.trim()
  if (!/^\d+$/.test(normalizedDays) || BigInt(normalizedDays) < 1n) {
    return {
      enabled,
      retentionDays: DEFAULT_RETENTION_DAYS,
      retentionDaysReason: 'invalid',
      retentionDaysStatus: 'defaulted',
    }
  }

  if (BigInt(normalizedDays) > BigInt(MAX_RETENTION_DAYS)) {
    return {
      enabled,
      retentionDays: MAX_RETENTION_DAYS,
      retentionDaysReason: 'above_maximum',
      retentionDaysStatus: 'clamped',
    }
  }

  return {
    enabled,
    retentionDays: Number(normalizedDays),
    retentionDaysReason: null,
    retentionDaysStatus: 'configured',
  }
}
