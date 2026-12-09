import { listOpenAICompatibleModels } from '#/lib/ai/models'
import { authenticateApiRequest } from '#/lib/openai-compatible'
import { createOpenRouterKeyLimitsEnvelope } from '#/lib/openrouter-key-limits'

export async function handleKeyIntrospectionRequest(request: Request) {
  const authResult = await authenticateApiRequest(request)

  if (authResult instanceof Response) {
    return authResult
  }

  const { getOrCreateCreditWallet } = await import('#/lib/credits.server')
  const {
    applyLimitHeaders,
    getApiKeyRateLimit,
    getApiKeySpendLimit,
    getApiKeyUsageBreakdown,
    getApiKeyUsageWindows,
    getUsageQuotaForUser,
  } = await import('#/lib/usage.server')
  const [quota, rateLimit, spendLimit, usage, usageBreakdown, wallet] =
    await Promise.all([
      getUsageQuotaForUser(authResult.userId),
      getApiKeyRateLimit(authResult.apiKeyId, authResult.requestsPerMinute),
      getApiKeySpendLimit(
        authResult.apiKeyId,
        authResult.monthlyBudgetMicroUsd,
        authResult.budgetResetInterval,
        authResult.includeByokUsageInLimits,
      ),
      getApiKeyUsageWindows(authResult.apiKeyId),
      getApiKeyUsageBreakdown(authResult.apiKeyId),
      getOrCreateCreditWallet(authResult.userId),
    ])
  const models = listOpenAICompatibleModels({
    allowedModels: authResult.allowedModels,
  })
  const limitMicroUsd =
    spendLimit.budgetMicroUsd ?? quota.monthlyCostLimitMicroUsd ?? null
  const remainingMicroUsd =
    spendLimit.remainingMicroUsd ?? quota.monthlyCostRemainingMicroUsd ?? null
  const openRouterLimits = createOpenRouterKeyLimitsEnvelope({
    includeByokUsageInLimits: authResult.includeByokUsageInLimits,
    isFreeTier: wallet.balanceMicroUsd <= 5_000_000,
    label: authResult.apiKeyName,
    limitMicroUsd,
    rateLimit,
    remainingMicroUsd,
    resetInterval: spendLimit.resetInterval,
    usage,
    creatorUserId: authResult.creatorUserId,
    expiresAt: authResult.expiresAt,
    isManagementKey: authResult.canManageKeys,
  })

  const response = Response.json({
    object: 'key',
    name: authResult.apiKeyName,
    status: 'active',
    disabled: openRouterLimits.disabled,
    expires_at: openRouterLimits.expires_at,
    last_used_at: authResult.lastUsedAt,
    can_manage_keys: authResult.canManageKeys,
    is_free_tier: openRouterLimits.is_free_tier,
    is_management_key: openRouterLimits.is_management_key,
    is_provisioning_key: openRouterLimits.is_provisioning_key,
    limit: openRouterLimits.limit,
    limit_micro_usd: openRouterLimits.limit_micro_usd,
    limit_remaining: openRouterLimits.limit_remaining,
    limit_remaining_micro_usd: openRouterLimits.limit_remaining_micro_usd,
    limit_exhausted: openRouterLimits.limit_exhausted,
    limit_reset: openRouterLimits.limit_reset,
    include_byok_in_limit: openRouterLimits.include_byok_in_limit,
    include_byok_usage_in_limits: authResult.includeByokUsageInLimits,
    byok_usage: openRouterLimits.byok_usage,
    byok_usage_daily: openRouterLimits.byok_usage_daily,
    byok_usage_weekly: openRouterLimits.byok_usage_weekly,
    byok_usage_monthly: openRouterLimits.byok_usage_monthly,
    allowed_models: authResult.allowedModels,
    model_count: models.data.length,
    credits: {
      balance_micro_usd: wallet.balanceMicroUsd,
    },
    rate_limit: {
      requests_per_minute: rateLimit.limit,
      remaining: rateLimit.remaining,
      reset_seconds: rateLimit.resetSeconds,
    },
    quota: {
      daily_request_limit: quota.dailyRequestLimit,
      daily_requests_used: quota.requestsToday,
      daily_requests_remaining: quota.dailyRequestsRemaining,
      monthly_cost_limit_micro_usd: quota.monthlyCostLimitMicroUsd,
      monthly_cost_used_micro_usd:
        (quota.unknownCostRequests ?? 0) > 0 ? null : quota.costMicroUsd30d,
      known_monthly_cost_used_micro_usd: quota.costMicroUsd30d,
      unknown_cost_requests: quota.unknownCostRequests ?? 0,
      monthly_cost_remaining_micro_usd: quota.monthlyCostRemainingMicroUsd,
    },
    monthly_budget: {
      budget_micro_usd: spendLimit.budgetMicroUsd,
      reset_interval: spendLimit.resetInterval,
      used_micro_usd:
        (spendLimit.unknownCostRequests ?? 0) > 0 ? null : spendLimit.costMicroUsd30d,
      known_used_micro_usd: spendLimit.costMicroUsd30d,
      unknown_cost_requests: spendLimit.unknownCostRequests ?? 0,
      remaining_micro_usd: spendLimit.remainingMicroUsd,
    },
    usage,
    usage_breakdown: usageBreakdown,
    // Keep OpenRouter-style fields both at the top level and under `data`:
    // older client code often reads one shape directly while migration scripts
    // still expect the nested envelope.
    data: openRouterLimits,
  })

  applyLimitHeaders(response, { quota, rateLimit })
  response.headers.set('x-credits-balance-micro-usd', String(wallet.balanceMicroUsd))

  return response
}
