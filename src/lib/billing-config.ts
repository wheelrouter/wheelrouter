export const CREDIT_TOPUP_PRESETS_USD = [5, 10, 25] as const

export const DEFAULT_CREDIT_TOPUP_USD = 10

const MICRO_USD_PER_USD = 1_000_000
const STRIPE_CENTS_PER_USD = 100

export type CreditTopUpPresetUsd = (typeof CREDIT_TOPUP_PRESETS_USD)[number]

export function parseRequestedCreditTopUpAmountUsd(input: unknown) {
  if (typeof input === "number" && Number.isFinite(input)) {
    return Math.round(input)
  }

  if (typeof input === "string" && input.trim()) {
    const parsed = Number(input.trim())

    if (Number.isFinite(parsed)) {
      return Math.round(parsed)
    }
  }

  // `undefined` tells the checkout service to use the configured/default pack.
  // The whitelist resolver still runs downstream, so parsed values are not
  // trusted as arbitrary Stripe product amounts.
  return undefined
}

export function resolveCreditTopUpAmountUsd(amountUsd: number) {
  // Keep Checkout, Dashboard buttons, and Pricing packs on the same whitelist.
  // Unknown values fall back to the middle pack instead of creating arbitrary
  // Stripe products from user-controlled input.
  return CREDIT_TOPUP_PRESETS_USD.includes(amountUsd as CreditTopUpPresetUsd)
    ? amountUsd
    : DEFAULT_CREDIT_TOPUP_USD
}

export function getCreditTopUpMicroUsd(amountUsd: number) {
  const resolvedAmountUsd = resolveCreditTopUpAmountUsd(amountUsd)

  return resolvedAmountUsd * MICRO_USD_PER_USD
}

export function getStripeTopUpUnitAmountCents(amountUsd: number) {
  const resolvedAmountUsd = resolveCreditTopUpAmountUsd(amountUsd)

  // Stripe Checkout expects USD card payments in cents while the app ledger
  // stores credits in micro USD. Keeping both conversions next to the preset
  // resolver makes the top-up product math auditable.
  return resolvedAmountUsd * STRIPE_CENTS_PER_USD
}
