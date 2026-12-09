import { usdToMicroUsd } from '#/lib/billing-money'

export const DEFAULT_LOW_BALANCE_ALERT_MICRO_USD = 1_000_000
export const DEFAULT_AUTO_TOP_UP_AMOUNT_MICRO_USD = 10_000_000
export const MAX_LOW_BALANCE_ALERT_USD = 10_000
export const MAX_AUTO_TOP_UP_AMOUNT_USD = 1_000

export type CreditWalletControlsInput = {
  autoTopUpAmountUsd?: unknown
  autoTopUpEnabled?: unknown
  lowBalanceAlertUsd?: unknown
}

export function parseCreditWalletControls(input: CreditWalletControlsInput) {
  // Browser forms submit strings, while the wallet stores integer micro USD.
  // Keeping fallback rules here keeps persistence code focused on database writes.
  // Max bounds are a server-side safety net; product-specific enterprise limits
  // should be modeled separately instead of trusting editable browser fields.
  return {
    autoTopUpAmountMicroUsd:
      usdToMicroUsd(input.autoTopUpAmountUsd, {
        maxUsd: MAX_AUTO_TOP_UP_AMOUNT_USD,
        minUsd: 1,
      }) ??
      DEFAULT_AUTO_TOP_UP_AMOUNT_MICRO_USD,
    autoTopUpEnabled: input.autoTopUpEnabled === true,
    lowBalanceAlertMicroUsd:
      usdToMicroUsd(input.lowBalanceAlertUsd, {
        maxUsd: MAX_LOW_BALANCE_ALERT_USD,
        minUsd: 0,
      }) ??
      DEFAULT_LOW_BALANCE_ALERT_MICRO_USD,
  }
}
