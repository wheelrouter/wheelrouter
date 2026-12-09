import { describe, expect, it } from 'vitest'

import {
  buildFirstCallRecoveryItems,
  classifyFirstCallFailure,
  classifyProviderFailureRecovery,
  type FirstCallRecoveryCopy,
} from '#/lib/first-call-recovery'

const copy: FirstCallRecoveryCopy = {
  actionNeeded: 'Action needed',
  autoTopUpNeedsAction: 'Review auto top-up',
  autoTopUpReady: 'Auto top-up ready',
  autoTopUpTitle: 'Auto top-up',
  budgetNeedsAction: 'Review budget',
  budgetReady: 'Budget ready',
  budgetTitle: 'Budget',
  byokNeedsAction: 'Review BYOK',
  byokReady: 'BYOK ready',
  byokTitle: 'BYOK',
  creditsNeedsAction: 'Add credits',
  creditsReady: 'Credits ready',
  creditsTitle: 'Credits',
  modelNeedsAction: 'Select a model',
  modelReady: 'Model ready',
  modelTitle: 'Model',
  ready: 'Ready',
  usageNeedsAction: 'Review usage',
  usageReady: 'Usage ready',
  usageTitle: 'Usage',
}

describe('first-call billing recovery', () => {
  it('routes insufficient-credit actions to the Dashboard billing panel', () => {
    const recoveryKind = classifyFirstCallFailure({
      errorCode: 'insufficient_credits',
      httpStatus: 402,
    })
    const items = buildFirstCallRecoveryItems({ copy, recoveryKind })

    expect(recoveryKind).toBe('credits')
    expect(items.find((item) => item.key === 'credits')).toMatchObject({
      href: '/dashboard#billing',
      ready: false,
    })
    expect(items.find((item) => item.key === 'auto-top-up')).toMatchObject({
      href: '/dashboard#billing',
    })
  })

  it('keeps provider quota diagnostics without enabling blind retries', () => {
    expect(
      classifyProviderFailureRecovery({
        errorCode: 'insufficient_quota',
        httpStatus: 429,
        providerRequestId: 'req_quota',
        retryAfter: '120',
      }),
    ).toEqual({
      provider_failure_kind: 'provider_quota',
      provider_request_id: 'req_quota',
      retry_after: '120',
      retryable: false,
    })
  })

  it('makes typed rate limits retryable after the provider window', () => {
    expect(
      classifyProviderFailureRecovery({
        errorType: 'rate_limit_exceeded',
        httpStatus: 429,
        providerRequestId: 'req_rate',
        retryAfter: '3',
      }),
    ).toEqual({
      provider_failure_kind: 'rate_limit',
      provider_request_id: 'req_rate',
      retry_after: '3',
      retryable: true,
    })
  })

  it('routes OpenRouter payment-required failures to credits', () => {
    expect(
      classifyFirstCallFailure({
        errorType: 'payment_required',
        httpStatus: 402,
      }),
    ).toBe('credits')
  })
})
