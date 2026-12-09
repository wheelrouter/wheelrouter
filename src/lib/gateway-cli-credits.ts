import { types as nodeUtilTypes } from 'node:util'

export type GatewayCliCredits = Readonly<{
  currency: 'USD'
  balance_micro_usd: number
  total_credits_micro_usd: number
  total_usage_micro_usd: number
  is_low_balance: boolean
  low_balance_alert_micro_usd: number
  auto_top_up_enabled: boolean
  auto_top_up_amount_micro_usd: number
  top_up_required_to_threshold_micro_usd: number
}>

export type GatewayCliCreditsResponse = Readonly<{
  data: GatewayCliCredits
}>

function invalidResponse(): never {
  throw new TypeError('Invalid credits response')
}

function readPlainDataObject(value: unknown): PropertyDescriptorMap {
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

function descriptorValue(
  descriptors: PropertyDescriptorMap,
  key: string,
): unknown {
  const descriptor = descriptors[key]
  if (!descriptor || !('value' in descriptor)) invalidResponse()
  return descriptor.value
}

function nonnegativeSafeInteger(value: unknown): number {
  if (
    typeof value !== 'number' ||
    !Number.isFinite(value) ||
    !Number.isSafeInteger(value) ||
    value < 0
  ) {
    invalidResponse()
  }
  return value
}

function exactBoolean(value: unknown): boolean {
  if (typeof value !== 'boolean') invalidResponse()
  return value
}

export function parseGatewayCliCreditsResponse(
  input: unknown,
): GatewayCliCreditsResponse {
  const topLevel = readPlainDataObject(input)
  if (
    Reflect.ownKeys(topLevel).length !== 1 ||
    !Object.prototype.hasOwnProperty.call(topLevel, 'data')
  ) {
    invalidResponse()
  }

  const data = readPlainDataObject(descriptorValue(topLevel, 'data'))
  const currency = descriptorValue(data, 'currency')
  if (currency !== 'USD') invalidResponse()

  const projected = Object.freeze({
    currency,
    balance_micro_usd: nonnegativeSafeInteger(
      descriptorValue(data, 'balance_micro_usd'),
    ),
    total_credits_micro_usd: nonnegativeSafeInteger(
      descriptorValue(data, 'total_credits_micro_usd'),
    ),
    total_usage_micro_usd: nonnegativeSafeInteger(
      descriptorValue(data, 'total_usage_micro_usd'),
    ),
    is_low_balance: exactBoolean(descriptorValue(data, 'is_low_balance')),
    low_balance_alert_micro_usd: nonnegativeSafeInteger(
      descriptorValue(data, 'low_balance_alert_micro_usd'),
    ),
    auto_top_up_enabled: exactBoolean(
      descriptorValue(data, 'auto_top_up_enabled'),
    ),
    auto_top_up_amount_micro_usd: nonnegativeSafeInteger(
      descriptorValue(data, 'auto_top_up_amount_micro_usd'),
    ),
    top_up_required_to_threshold_micro_usd: nonnegativeSafeInteger(
      descriptorValue(data, 'top_up_required_to_threshold_micro_usd'),
    ),
  })

  return Object.freeze({ data: projected })
}
