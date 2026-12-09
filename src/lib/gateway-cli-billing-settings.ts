import { types as nodeUtilTypes } from 'node:util'

const MAX_AUTO_TOP_UP_AMOUNT_MICRO_USD = 1_000_000_000
const MAX_LOW_BALANCE_ALERT_MICRO_USD = 10_000_000_000

export type GatewayCliBillingSettings = Readonly<{
  auto_top_up_amount_micro_usd: number
  auto_top_up_configured: boolean
  auto_top_up_enabled: boolean
  auto_top_up_readiness:
    | 'amount_missing'
    | 'disabled'
    | 'payment_method_missing'
    | 'ready_for_off_session'
    | 'stripe_not_configured'
  auto_top_up_recovery_required: boolean
  billing_environment: 'live' | 'test'
  is_low_balance: boolean
  low_balance_alert_micro_usd: number
  payment_method_configured: boolean
  stripe_checkout_configured: boolean
  top_up_required_to_threshold_micro_usd: number
}>

export function buildGatewayCliBillingSettingsPath(): '/api/billing/settings' {
  return '/api/billing/settings'
}

export function parseGatewayCliBillingSettingsResponse(
  input: unknown,
): GatewayCliBillingSettings {
  const response = readPlainObject(input)

  return Object.freeze({
    auto_top_up_amount_micro_usd: readBoundedInteger(
      readValue(response, 'autoTopUpAmountMicroUsd'),
      0,
      MAX_AUTO_TOP_UP_AMOUNT_MICRO_USD,
    ),
    auto_top_up_configured: readBoolean(
      readValue(response, 'autoTopUpConfigured'),
    ),
    auto_top_up_enabled: readBoolean(
      readValue(response, 'autoTopUpEnabled'),
    ),
    auto_top_up_readiness: readAutoTopUpReadiness(
      readValue(response, 'autoTopUpReadiness'),
    ),
    auto_top_up_recovery_required: readBoolean(
      readValue(response, 'autoTopUpRecoveryRequired'),
    ),
    billing_environment: readBillingEnvironment(
      readValue(response, 'billingEnvironment'),
    ),
    is_low_balance: readBoolean(readValue(response, 'isLowBalance')),
    low_balance_alert_micro_usd: readBoundedInteger(
      readValue(response, 'lowBalanceAlertMicroUsd'),
      0,
      MAX_LOW_BALANCE_ALERT_MICRO_USD,
    ),
    payment_method_configured: readBoolean(
      readValue(response, 'paymentMethodConfigured'),
    ),
    stripe_checkout_configured: readBoolean(
      readValue(response, 'stripeCheckoutConfigured'),
    ),
    top_up_required_to_threshold_micro_usd: readBoundedInteger(
      readValue(response, 'topUpRequiredToThresholdMicroUsd'),
      0,
      MAX_LOW_BALANCE_ALERT_MICRO_USD,
    ),
  })
}

function readPlainObject(value: unknown): PropertyDescriptorMap {
  if (
    typeof value !== 'object' ||
    value === null ||
    nodeUtilTypes.isProxy(value)
  ) {
    invalidResponse()
  }

  try {
    const prototype = Object.getPrototypeOf(value)
    if (prototype !== Object.prototype && prototype !== null) invalidResponse()

    const descriptors = Object.getOwnPropertyDescriptors(value)
    for (const descriptor of Object.values(descriptors)) {
      if ('get' in descriptor || 'set' in descriptor) invalidResponse()
    }
    return descriptors
  } catch {
    return invalidResponse()
  }
}

function readValue(
  descriptors: PropertyDescriptorMap,
  key: string,
): unknown {
  const descriptor = descriptors[key]
  if (!descriptor || !('value' in descriptor)) invalidResponse()
  return descriptor.value
}

function readBoolean(value: unknown): boolean {
  if (typeof value !== 'boolean') invalidResponse()
  return value
}

function readBoundedInteger(
  value: unknown,
  minimum: number,
  maximum: number,
): number {
  if (
    typeof value !== 'number' ||
    !Number.isSafeInteger(value) ||
    value < minimum ||
    value > maximum
  ) {
    invalidResponse()
  }
  return value
}

function readBillingEnvironment(
  value: unknown,
): GatewayCliBillingSettings['billing_environment'] {
  if (value !== 'live' && value !== 'test') invalidResponse()
  return value
}

function readAutoTopUpReadiness(
  value: unknown,
): GatewayCliBillingSettings['auto_top_up_readiness'] {
  if (
    value !== 'amount_missing' &&
    value !== 'disabled' &&
    value !== 'payment_method_missing' &&
    value !== 'ready_for_off_session' &&
    value !== 'stripe_not_configured'
  ) {
    invalidResponse()
  }
  return value
}

function invalidResponse(): never {
  throw new TypeError('Invalid billing settings response')
}
