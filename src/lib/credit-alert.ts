// Pure, side-effect-free credit alert + auto-top-up decision logic.
//
// This module is the single source of truth for two provider-neutral billing
// behaviors on the credits/billing ledger:
//
//   1. low-balance alert state: balance <= configured threshold.
//   2. the ordered set of skip reasons / proceed decision an auto-top-up
//      attempt must evaluate before initiating a real Stripe charge.
//
// Keeping this logic pure (no DB, no Stripe SDK, no clock access except an
// injected `now`) lets `billing.server.ts` reuse it for the real off-session
// charge path while the unit tests verify threshold/preference/Stripe-gating
// behavior without any live Stripe credentials. Money is always micro-USD.

// Auto-top-up attempts dedupe on a wallet cooldown window so a burst of
// low-balance debits cannot fan out into many charges. Five minutes mirrors the
// existing ledger-scan dedup window and keeps a single recovery charge in
// flight per wallet.
export const AUTO_TOP_UP_COOLDOWN_MS = 5 * 60 * 1000

export type CreditAlertSeverity = 'ok' | 'warning'

export type LowBalanceAlert = {
  balanceMicroUsd: number
  isLowBalance: boolean
  lowBalanceAlertMicroUsd: number
  severity: CreditAlertSeverity
  // How much would need to be added to climb back above the alert threshold.
  // Zero when the balance already sits above the threshold.
  topUpRequiredToThresholdMicroUsd: number
}

export function computeLowBalanceAlert(input: {
  balanceMicroUsd: number
  lowBalanceAlertMicroUsd: number
}): LowBalanceAlert {
  const isLowBalance = input.balanceMicroUsd <= input.lowBalanceAlertMicroUsd

  return {
    balanceMicroUsd: input.balanceMicroUsd,
    isLowBalance,
    lowBalanceAlertMicroUsd: input.lowBalanceAlertMicroUsd,
    severity: isLowBalance ? 'warning' : 'ok',
    topUpRequiredToThresholdMicroUsd: Math.max(
      0,
      input.lowBalanceAlertMicroUsd - input.balanceMicroUsd,
    ),
  }
}

export type AutoTopUpSkipReason =
  | 'already_topped_up_recently'
  | 'auto_top_up_disabled'
  | 'balance_above_threshold'
  | 'missing_payment_method'
  | 'stripe_not_configured'

export type AutoTopUpDecision =
  | {
      // The amount to charge, mirrored as micro-USD for the wallet ledger.
      amountMicroUsd: number
      proceed: true
    }
  | {
      proceed: false
      reason: AutoTopUpSkipReason
    }

export type AutoTopUpWalletState = {
  autoTopUpAmountMicroUsd: number
  autoTopUpEnabled: boolean
  balanceMicroUsd: number
  lowBalanceAlertMicroUsd: number
}

// Decide whether an off-session auto-top-up charge should run. The check order
// is deliberate and the first failing gate wins:
//
//   stripe_not_configured  -> never attempt a charge without Stripe (CRITICAL:
//                             prod keys are unset; degrade gracefully).
//   balance_above_threshold-> only top up when actually low.
//   auto_top_up_disabled   -> respect the per-user preference / zero amount.
//   missing_payment_method -> need a saved off-session card.
//   already_topped_up_recently -> cooldown dedup so bursts of debits don't fan
//                             out into multiple charges.
//
// This function performs no I/O; callers supply persisted wallet/cooldown state
// and the current time.
export function decideAutoTopUp(input: {
  cooldownUntil?: Date | null
  now?: Date
  paymentMethodConfigured: boolean
  stripeConfigured: boolean
  wallet: AutoTopUpWalletState
}): AutoTopUpDecision {
  if (!input.stripeConfigured) {
    return { proceed: false, reason: 'stripe_not_configured' }
  }

  const alert = computeLowBalanceAlert({
    balanceMicroUsd: input.wallet.balanceMicroUsd,
    lowBalanceAlertMicroUsd: input.wallet.lowBalanceAlertMicroUsd,
  })

  if (!alert.isLowBalance) {
    return { proceed: false, reason: 'balance_above_threshold' }
  }

  if (
    !input.wallet.autoTopUpEnabled ||
    input.wallet.autoTopUpAmountMicroUsd <= 0
  ) {
    return { proceed: false, reason: 'auto_top_up_disabled' }
  }

  if (!input.paymentMethodConfigured) {
    return { proceed: false, reason: 'missing_payment_method' }
  }

  if (isWithinAutoTopUpCooldown(input.cooldownUntil, input.now)) {
    return { proceed: false, reason: 'already_topped_up_recently' }
  }

  return { amountMicroUsd: input.wallet.autoTopUpAmountMicroUsd, proceed: true }
}

export function isWithinAutoTopUpCooldown(
  cooldownUntil: Date | null | undefined,
  now: Date = new Date(),
): boolean {
  if (!cooldownUntil) {
    return false
  }

  return cooldownUntil.getTime() > now.getTime()
}

export function nextAutoTopUpCooldownUntil(now: Date = new Date()): Date {
  return new Date(now.getTime() + AUTO_TOP_UP_COOLDOWN_MS)
}
