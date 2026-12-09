import { describe, expect, it } from 'vitest'

import {
  buildGatewayCliBillingSettingsPath,
  parseGatewayCliBillingSettingsResponse,
} from '#/lib/gateway-cli-billing-settings'

const validResponse = {
  accountUserId: 'user-secret',
  actorApiKeyId: 'key-secret',
  authType: 'session',
  autoTopUpAmountMicroUsd: 10_000_000,
  autoTopUpConfigured: true,
  autoTopUpEnabled: true,
  autoTopUpLastAttempt: {
    lastAttemptErrorCode: 'raw-provider-error',
  },
  autoTopUpReadiness: 'ready_for_off_session',
  autoTopUpRecoveryPath: '/api/billing/settings',
  autoTopUpRecoveryRequired: false,
  balanceMicroUsd: 20_000_000,
  billingEnvironment: 'test',
  id: 'wallet-secret',
  isLowBalance: false,
  links: { self: '/api/billing/settings' },
  liveBalanceMicroUsd: 50_000_000,
  lowBalanceAlertMicroUsd: 5_000_000,
  paymentMethodConfigured: true,
  paymentMethodConfiguredAt: '2026-09-25T00:00:00.000Z',
  stripeCheckoutConfigured: true,
  stripeCustomerId: 'cus_secret',
  stripeDefaultPaymentMethodId: 'pm_secret',
  testBalanceMicroUsd: 20_000_000,
  topUpRequiredToThresholdMicroUsd: 0,
  topUpRequiredToThresholdUsd: 0,
  unknown: 'must-not-leak',
}

describe('gateway CLI billing settings response', () => {
  it('builds the root read-only billing settings path', () => {
    expect(buildGatewayCliBillingSettingsPath()).toBe('/api/billing/settings')
  })

  it('projects only bounded wallet-control acceptance fields', () => {
    const parsed = parseGatewayCliBillingSettingsResponse(validResponse)

    expect(parsed).toEqual({
      auto_top_up_amount_micro_usd: 10_000_000,
      auto_top_up_configured: true,
      auto_top_up_enabled: true,
      auto_top_up_readiness: 'ready_for_off_session',
      auto_top_up_recovery_required: false,
      billing_environment: 'test',
      is_low_balance: false,
      low_balance_alert_micro_usd: 5_000_000,
      payment_method_configured: true,
      stripe_checkout_configured: true,
      top_up_required_to_threshold_micro_usd: 0,
    })
    expect(parsed).not.toHaveProperty('accountUserId')
    expect(parsed).not.toHaveProperty('actorApiKeyId')
    expect(parsed).not.toHaveProperty('autoTopUpLastAttempt')
    expect(parsed).not.toHaveProperty('id')
    expect(parsed).not.toHaveProperty('links')
    expect(parsed).not.toHaveProperty('paymentMethodConfiguredAt')
    expect(parsed).not.toHaveProperty('stripeCustomerId')
    expect(parsed).not.toHaveProperty('stripeDefaultPaymentMethodId')
    expect(parsed).not.toHaveProperty('unknown')
    expect(Object.isFrozen(parsed)).toBe(true)
  })

  it.each([
    'amount_missing',
    'disabled',
    'payment_method_missing',
    'ready_for_off_session',
    'stripe_not_configured',
  ] as const)('accepts the %s readiness state', (autoTopUpReadiness) => {
    expect(
      parseGatewayCliBillingSettingsResponse({
        ...validResponse,
        autoTopUpReadiness,
      }).auto_top_up_readiness,
    ).toBe(autoTopUpReadiness)
  })

  it.each(['live', 'test'] as const)(
    'accepts the %s billing environment',
    (billingEnvironment) => {
      expect(
        parseGatewayCliBillingSettingsResponse({
          ...validResponse,
          billingEnvironment,
        }).billing_environment,
      ).toBe(billingEnvironment)
    },
  )

  it.each([
    ['autoTopUpAmountMicroUsd', -1],
    ['autoTopUpAmountMicroUsd', 1_000_000_001],
    ['autoTopUpAmountMicroUsd', 1.5],
    ['lowBalanceAlertMicroUsd', -1],
    ['lowBalanceAlertMicroUsd', 10_000_000_001],
    ['topUpRequiredToThresholdMicroUsd', 10_000_000_001],
    ['topUpRequiredToThresholdMicroUsd', Number.NaN],
  ] as const)('rejects an invalid bounded number for %s', (key, value) => {
    expect(() =>
      parseGatewayCliBillingSettingsResponse({
        ...validResponse,
        [key]: value,
      }),
    ).toThrow(TypeError)
  })

  it.each([
    'autoTopUpConfigured',
    'autoTopUpEnabled',
    'autoTopUpRecoveryRequired',
    'isLowBalance',
    'paymentMethodConfigured',
    'stripeCheckoutConfigured',
  ] as const)('rejects a non-boolean %s', (key) => {
    expect(() =>
      parseGatewayCliBillingSettingsResponse({
        ...validResponse,
        [key]: 1,
      }),
    ).toThrow(TypeError)
  })

  it('rejects unknown enum values', () => {
    expect(() =>
      parseGatewayCliBillingSettingsResponse({
        ...validResponse,
        autoTopUpReadiness: 'ready',
      }),
    ).toThrow(TypeError)
    expect(() =>
      parseGatewayCliBillingSettingsResponse({
        ...validResponse,
        billingEnvironment: 'sandbox',
      }),
    ).toThrow(TypeError)
  })

  it('rejects missing required fields and malformed containers', () => {
    const { autoTopUpEnabled: _, ...missing } = validResponse
    expect(() => parseGatewayCliBillingSettingsResponse(missing)).toThrow(
      TypeError,
    )
    expect(() => parseGatewayCliBillingSettingsResponse(null)).toThrow(
      TypeError,
    )
    expect(() => parseGatewayCliBillingSettingsResponse([])).toThrow(TypeError)
  })

  it('rejects proxies without invoking traps', () => {
    let trapInvoked = false
    const proxy = new Proxy(validResponse, {
      get() {
        trapInvoked = true
        throw new Error('must not run')
      },
    })

    expect(() => parseGatewayCliBillingSettingsResponse(proxy)).toThrow(
      TypeError,
    )
    expect(trapInvoked).toBe(false)
  })

  it('rejects getters without invoking them', () => {
    let getterInvoked = false
    const response = {
      ...validResponse,
      get accountUserId() {
        getterInvoked = true
        throw new Error('must not run')
      },
    }

    expect(() => parseGatewayCliBillingSettingsResponse(response)).toThrow(
      TypeError,
    )
    expect(getterInvoked).toBe(false)
  })
})
