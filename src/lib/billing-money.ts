const MICRO_USD_PER_USD = 1_000_000
const STRIPE_CARD_MINOR_UNITS_PER_USD = 100

export function usdToMicroUsd(
  input: unknown,
  options?: { maxUsd?: number; minUsd?: number },
) {
  if (input === null || input === undefined || input === '') {
    return null
  }

  const value = Number(input)
  const minUsd = options?.minUsd ?? 0

  if (!Number.isFinite(value) || value < minUsd) {
    return null
  }

  if (options?.maxUsd !== undefined && value > options.maxUsd) {
    return null
  }

  // User-facing billing controls are entered in USD, but every wallet balance
  // and ledger entry is stored in micro USD to keep small model costs exact.
  return Math.round(value * MICRO_USD_PER_USD)
}

export function stripeMinorUnitsToMicroUsd(amountMinor: number, currency: string) {
  if (currency.toLowerCase() !== 'usd') {
    return null
  }

  if (!Number.isFinite(amountMinor) || amountMinor <= 0) {
    return 0
  }

  // Stripe card payments report USD amounts in cents. Internally the gateway
  // stores money in micro USD so tiny model costs and refunds remain exact.
  return Math.round(
    (amountMinor / STRIPE_CARD_MINOR_UNITS_PER_USD) * MICRO_USD_PER_USD,
  )
}
