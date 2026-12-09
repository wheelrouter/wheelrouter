import { usdToMicroUsd } from "#/lib/billing-money";
import {
  MAX_AUTO_TOP_UP_AMOUNT_USD,
  MAX_LOW_BALANCE_ALERT_USD,
} from "#/lib/credit-wallet-controls";

export type BillingWalletControlError =
  | "auto_top_up_amount_invalid"
  | "low_balance_threshold_invalid";

export type BillingWalletControlsDraft = {
  autoTopUpAmountUsd: string;
  autoTopUpEnabled: boolean;
  lowBalanceAlertUsd: string;
};

// Pure validation is shared by the initial server render and browser edits.
export function validateBillingWalletControlsDraft(
  draft: BillingWalletControlsDraft,
) {
  const errors: Partial<
    Record<
      "autoTopUpAmountUsd" | "lowBalanceAlertUsd",
      BillingWalletControlError
    >
  > = {};
  const lowBalanceAlertMicroUsd = usdToMicroUsd(draft.lowBalanceAlertUsd, {
    maxUsd: MAX_LOW_BALANCE_ALERT_USD,
    minUsd: 0,
  });
  const autoTopUpAmountMicroUsd = usdToMicroUsd(draft.autoTopUpAmountUsd, {
    maxUsd: MAX_AUTO_TOP_UP_AMOUNT_USD,
    minUsd: 1,
  });

  if (lowBalanceAlertMicroUsd === null) {
    errors.lowBalanceAlertUsd = "low_balance_threshold_invalid";
  }

  if (autoTopUpAmountMicroUsd === null) {
    errors.autoTopUpAmountUsd = "auto_top_up_amount_invalid";
  }

  return {
    errors,
    valid: Object.keys(errors).length === 0,
    values:
      lowBalanceAlertMicroUsd === null || autoTopUpAmountMicroUsd === null
        ? null
        : {
            autoTopUpAmountMicroUsd,
            autoTopUpEnabled: draft.autoTopUpEnabled,
            lowBalanceAlertMicroUsd,
          },
  };
}
