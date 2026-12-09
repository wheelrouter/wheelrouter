type UsageWindow = {
  unknownCostRequests?: number
  unknownByokCostRequests?: number
  byokCostMicroUsd?: number
  costMicroUsd: number
}

type OpenRouterKeyLimitsInput = {
  creatorUserId?: string | null
  disabled?: boolean
  expiresAt?: string | null
  includeByokUsageInLimits: boolean
  isFreeTier: boolean
  isManagementKey?: boolean
  label: string
  limitMicroUsd: number | null
  resetInterval?: string | null
  rateLimit?: {
    limit: number
    remaining: number
    resetSeconds: number
  }
  remainingMicroUsd: number | null
  usage: {
    all_time: UsageWindow
    daily: UsageWindow
    monthly: UsageWindow
    weekly: UsageWindow
  }
}

export function createOpenRouterKeyLimitsEnvelope(
  input: OpenRouterKeyLimitsInput,
) {
  const limitExhausted =
    input.limitMicroUsd !== null &&
    input.remainingMicroUsd !== null &&
    input.remainingMicroUsd <= 0

  // OpenRouter reports BYOK usage beside normal key usage. Keep these windows
  // derived from the same immutable usage_event rows so key limits, activity,
  // and generation metadata all reconcile to one billing ledger.
  return {
    label: input.label,
    creator_user_id: input.creatorUserId ?? null,
    disabled: input.disabled ?? false,
    expires_at: input.expiresAt ?? null,
    is_management_key: input.isManagementKey ?? false,
    is_provisioning_key: input.isManagementKey ?? false,
    usage: formatWindowCost(input.usage.all_time),
    usage_daily: formatWindowCost(input.usage.daily),
    usage_weekly: formatWindowCost(input.usage.weekly),
    usage_monthly: formatWindowCost(input.usage.monthly),
    limit:
      input.limitMicroUsd === null ? null : microUsdToUsd(input.limitMicroUsd),
    limit_micro_usd: input.limitMicroUsd,
    limit_remaining:
      input.remainingMicroUsd === null
        ? null
        : microUsdToUsd(input.remainingMicroUsd),
    limit_remaining_micro_usd: input.remainingMicroUsd,
    limit_exhausted: limitExhausted,
    limit_reset: input.resetInterval ?? 'monthly',
    is_free_tier: input.isFreeTier,
    ...(input.rateLimit
      ? {
          rate_limit: {
            interval: '1m',
            note: 'OpenRouter-compatible deprecated rate limit shape; gateway-specific fields are included for precision.',
            requests: input.rateLimit.limit,
            requests_per_minute: input.rateLimit.limit,
            remaining: input.rateLimit.remaining,
            reset_seconds: input.rateLimit.resetSeconds,
          },
        }
      : {}),
    include_byok_in_limit: input.includeByokUsageInLimits,
    include_byok_usage_in_limits: input.includeByokUsageInLimits,
    byok_usage: formatWindowCost(input.usage.all_time, true),
    byok_usage_daily: formatWindowCost(input.usage.daily, true),
    byok_usage_monthly: formatWindowCost(input.usage.monthly, true),
    byok_usage_weekly: formatWindowCost(input.usage.weekly, true),
  }
}

function formatWindowCost(window: UsageWindow, byok = false) {
  const unknownCount = byok
    ? window.unknownByokCostRequests
    : window.unknownCostRequests
  if ((unknownCount ?? 0) > 0) return null
  return microUsdToUsd(byok ? window.byokCostMicroUsd ?? 0 : window.costMicroUsd)
}

function microUsdToUsd(input: number) {
  return input / 1_000_000
}
