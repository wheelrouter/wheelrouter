import { describe, expect, it } from "vitest";

import { validateBillingWalletControlsDraft } from "#/lib/billing-wallet-controls";

describe("validateBillingWalletControlsDraft", () => {
  it("normalizes valid USD controls without performing a request", () => {
    expect(
      validateBillingWalletControlsDraft({
        autoTopUpAmountUsd: "25.50",
        autoTopUpEnabled: true,
        lowBalanceAlertUsd: "4.25",
      }),
    ).toEqual({
      errors: {},
      valid: true,
      values: {
        autoTopUpAmountMicroUsd: 25_500_000,
        autoTopUpEnabled: true,
        lowBalanceAlertMicroUsd: 4_250_000,
      },
    });
  });

  it.each([
    ["", "low_balance_threshold_invalid"],
    ["-1", "low_balance_threshold_invalid"],
    ["10000.01", "low_balance_threshold_invalid"],
    ["not-money", "low_balance_threshold_invalid"],
  ])("rejects unsafe low-balance threshold %j", (value, error) => {
    const result = validateBillingWalletControlsDraft({
      autoTopUpAmountUsd: "10",
      autoTopUpEnabled: false,
      lowBalanceAlertUsd: value,
    });

    expect(result.valid).toBe(false);
    expect(result.values).toBeNull();
    expect(result.errors.lowBalanceAlertUsd).toBe(error);
  });

  it.each([
    ["", "auto_top_up_amount_invalid"],
    ["0", "auto_top_up_amount_invalid"],
    ["1000.01", "auto_top_up_amount_invalid"],
    ["not-money", "auto_top_up_amount_invalid"],
  ])("rejects unsafe auto top-up amount %j", (value, error) => {
    const result = validateBillingWalletControlsDraft({
      autoTopUpAmountUsd: value,
      autoTopUpEnabled: true,
      lowBalanceAlertUsd: "1",
    });

    expect(result.valid).toBe(false);
    expect(result.values).toBeNull();
    expect(result.errors.autoTopUpAmountUsd).toBe(error);
  });
});
