import { formatCostEstimateUsd } from '#/lib/chat/cost-estimate'

export type FirstCallRecoveryKind =
  | 'auth'
  | 'credits'
  | 'quota'
  | 'model'
  | 'unknown'

export type ProviderFailureKind =
  | 'payment_required'
  | 'provider_quota'
  | 'rate_limit'

export type ProviderFailureRecovery = {
  provider_failure_kind: ProviderFailureKind | null
  provider_request_id: string | null
  retry_after: string | null
  retryable: boolean
}

export type FirstCallRecoveryItemKey =
  | 'auth'
  | 'credits'
  | 'auto-top-up'
  | 'budget'
  | 'byok'
  | 'model'
  | 'usage'

export type FirstCallRecoveryCopy = {
  actionNeeded: string
  autoTopUpNeedsAction: string
  autoTopUpReady: string
  autoTopUpTitle: string
  authBody?: string
  authTitle?: string
  budgetNeedsAction: string
  budgetReady: string
  budgetTitle: string
  byokNeedsAction?: string
  byokReady?: string
  byokTitle?: string
  creditsNeedsAction: string
  creditsReady: string
  creditsTitle: string
  modelNeedsAction: string
  modelReady: string
  modelTitle: string
  ready: string
  review?: string
  usageNeedsAction?: string
  usageReady?: string
  usageTitle?: string
  unknown?: string
}

export type FirstCallRecoveryItem = {
  body: string
  code: string
  href: string
  key: FirstCallRecoveryItemKey
  ready: boolean
  status: string
  title: string
}

export function classifyFirstCallFailure(input: {
  errorCode?: string | null
  errorType?: string | null
  httpStatus?: number | null
  message?: string | null
}): FirstCallRecoveryKind {
  const code = (input.errorCode ?? '').toLowerCase()
  const type = (input.errorType ?? '').toLowerCase()
  const message = (input.message ?? '').toLowerCase()
  const status = input.httpStatus ?? 0
  const providerFailure = classifyProviderFailureRecovery(input)

  if (status === 401 || code.includes('key') || type.includes('auth')) {
    return 'auth'
  }

  if (providerFailure.provider_failure_kind === 'payment_required') {
    return 'credits'
  }

  if (
    providerFailure.provider_failure_kind === 'provider_quota' ||
    providerFailure.provider_failure_kind === 'rate_limit' ||
    code.includes('budget')
  ) {
    return 'quota'
  }

  if (
    status === 402 ||
    code.includes('credit') ||
    code.includes('insufficient') ||
    message.includes('credit') ||
    message.includes('balance')
  ) {
    return 'credits'
  }

  if (
    code === 'model_not_allowed' ||
    code.includes('model') ||
    message.includes('model')
  ) {
    return 'model'
  }

  return 'unknown'
}

export function classifyProviderFailureRecovery(input: {
  errorCode?: string | null
  errorType?: string | null
  httpStatus?: number | null
  providerRequestId?: string | null
  retryAfter?: string | null
}): ProviderFailureRecovery {
  const code = (input.errorCode ?? '').toLowerCase()
  const type = (input.errorType ?? '').toLowerCase()
  const status = input.httpStatus ?? 0
  const providerRequestId = readOptionalText(input.providerRequestId)
  const retryAfter = readOptionalText(input.retryAfter)
  let providerFailureKind: ProviderFailureKind | null = null

  if (
    status === 402 ||
    type === 'payment_required' ||
    code.includes('payment_required') ||
    code.includes('insufficient_credit')
  ) {
    providerFailureKind = 'payment_required'
  } else if (
    code.includes('insufficient_quota') ||
    code.includes('provider_quota') ||
    code.includes('quota_exceeded')
  ) {
    providerFailureKind = 'provider_quota'
  } else if (
    status === 429 ||
    type.includes('rate_limit') ||
    code.includes('rate_limit') ||
    code.includes('rate_limited')
  ) {
    providerFailureKind = 'rate_limit'
  }

  return {
    provider_failure_kind: providerFailureKind,
    provider_request_id: providerRequestId,
    retry_after: retryAfter,
    retryable: providerFailureKind === 'rate_limit',
  }
}

function readOptionalText(value: string | null | undefined) {
  return typeof value === 'string' && value.trim() ? value.trim() : null
}

export function buildFirstCallRecoveryItems(input: {
  balanceMicroUsd?: number | null
  copy: FirstCallRecoveryCopy
  costEstimateMicroUsd?: number | null
  hasAutoTopUpCoverage?: boolean
  hasCreditsCoverage?: boolean
  hasWorkspaceBudgetBlocker?: boolean
  recoveryKind?: FirstCallRecoveryKind
  showAuth?: boolean
  unknownLabel?: string
}): Array<FirstCallRecoveryItem> {
  const recoveryKind = input.recoveryKind ?? 'unknown'
  const balanceCanCoverEstimate =
    typeof input.balanceMicroUsd === 'number' &&
    typeof input.costEstimateMicroUsd === 'number' &&
    input.balanceMicroUsd > input.costEstimateMicroUsd
  const hasCreditsCoverage =
    input.hasCreditsCoverage ?? balanceCanCoverEstimate
  const hasAutoTopUpCoverage = Boolean(input.hasAutoTopUpCoverage)
  const hasBudgetBlocker =
    Boolean(input.hasWorkspaceBudgetBlocker) || recoveryKind === 'quota'
  const isCreditsFailure = recoveryKind === 'credits'
  const isModelFailure = recoveryKind === 'model'
  const balance = formatNullableMicroUsd(
    input.balanceMicroUsd ?? null,
    input.copy.unknown ?? input.unknownLabel ?? 'unknown',
  )
  const cost = formatNullableMicroUsd(
    input.costEstimateMicroUsd ?? null,
    input.copy.unknown ?? input.unknownLabel ?? 'unknown',
  )
  const items: Array<FirstCallRecoveryItem> = []

  if (input.showAuth) {
    items.push({
      body: input.copy.authBody ?? '',
      code: '401 invalid_api_key',
      href: '#api-keys',
      key: 'auth',
      ready: recoveryKind !== 'auth',
      status: recoveryKind === 'auth' ? input.copy.actionNeeded : input.copy.ready,
      title: input.copy.authTitle ?? 'Auth',
    })
  }

  items.push(
    {
      body: replaceRecoveryTemplate(
        isCreditsFailure || !hasCreditsCoverage
          ? input.copy.creditsNeedsAction
          : input.copy.creditsReady,
        { balance, cost },
      ),
      code: '402 insufficient_credits',
      href: '/dashboard#billing',
      key: 'credits',
      ready: !isCreditsFailure && hasCreditsCoverage,
      status:
        !isCreditsFailure && hasCreditsCoverage
          ? input.copy.ready
          : input.copy.actionNeeded,
      title: input.copy.creditsTitle,
    },
    {
      body: hasAutoTopUpCoverage
        ? input.copy.autoTopUpReady
        : input.copy.autoTopUpNeedsAction,
      code: 'low_balance auto_top_up',
      href: '/dashboard#billing',
      key: 'auto-top-up',
      ready: hasAutoTopUpCoverage,
      status: hasAutoTopUpCoverage
        ? input.copy.ready
        : input.copy.review ?? input.copy.actionNeeded,
      title: input.copy.autoTopUpTitle,
    },
    {
      body: hasBudgetBlocker
        ? input.copy.budgetNeedsAction
        : input.copy.budgetReady,
      code: '429 quota_exceeded',
      href: '/dashboard#workspaces',
      key: 'budget',
      ready: !hasBudgetBlocker,
      status: hasBudgetBlocker ? input.copy.actionNeeded : input.copy.ready,
      title: input.copy.budgetTitle,
    },
    {
      body: hasBudgetBlocker
        ? input.copy.byokNeedsAction ??
          'Check BYOK provider quota or route through a configured provider key before retrying.'
        : input.copy.byokReady ??
          'No provider quota blocker was detected for this request.',
      code: '429 provider_quota_byok',
      href: '/dashboard#byok',
      key: 'byok',
      ready: !hasBudgetBlocker,
      status: hasBudgetBlocker ? input.copy.actionNeeded : input.copy.ready,
      title: input.copy.byokTitle ?? 'BYOK provider quota',
    },
    {
      body: isModelFailure
        ? input.copy.modelNeedsAction
        : input.copy.modelReady,
      code: '404 model_not_found',
      href: '/models',
      key: 'model',
      ready: !isModelFailure,
      status: isModelFailure ? input.copy.actionNeeded : input.copy.ready,
      title: input.copy.modelTitle,
    },
    {
      body: hasBudgetBlocker
        ? input.copy.usageNeedsAction ??
          'Open Usage to compare the failed request with the latest successful generation evidence.'
        : input.copy.usageReady ??
          'Usage evidence is a secondary check when the request reaches provider execution.',
      code: 'generation_activity',
      href: '/dashboard#usage',
      key: 'usage',
      ready: !hasBudgetBlocker,
      status: hasBudgetBlocker
        ? input.copy.review ?? input.copy.actionNeeded
        : input.copy.ready,
      title: input.copy.usageTitle ?? 'Usage evidence',
    },
  )

  return items
}

export function formatNullableMicroUsd(value: number | null, unknown: string) {
  return value === null ? unknown : formatCostEstimateUsd(value)
}

export function replaceRecoveryTemplate(
  template: string,
  values: { balance: string; cost: string },
) {
  return template
    .replace('{balance}', values.balance)
    .replace('{cost}', values.cost)
}
