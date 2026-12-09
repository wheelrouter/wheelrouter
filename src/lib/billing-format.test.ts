import { describe, expect, it } from "vitest";

import {
  formatLedgerDisplay,
  formatLedgerType,
  formatReceiptId,
  formatSignedUsdFromMicro,
  formatUsdFromMicro,
  formatUsdInput,
} from "#/lib/billing-format";
import {
  getCreditTopUpMicroUsd,
  getStripeTopUpUnitAmountCents,
  parseRequestedCreditTopUpAmountUsd,
  resolveCreditTopUpAmountUsd,
} from "#/lib/billing-config";
import { stripeMinorUnitsToMicroUsd, usdToMicroUsd } from "#/lib/billing-money";
import {
  buildStripeLedgerExternalId,
  getCreditLedgerDirection,
  summarizeCreditLedger,
} from "#/lib/credit-ledger";
import { parseCreditWalletControls } from "#/lib/credit-wallet-controls";
import {
  canRetryStripeWebhookEvent,
  STRIPE_WEBHOOK_EVENT_STATUS,
} from "#/lib/stripe-webhook-event";

describe("billing format helpers", () => {
  it("formats micro USD amounts for display and inputs", () => {
    expect(formatUsdFromMicro(1_250_000)).toBe("$1.2500");
    expect(formatSignedUsdFromMicro(1_250_000)).toBe("$1.2500");
    expect(formatSignedUsdFromMicro(-1_250_000)).toBe("-$1.2500");
    expect(formatSignedUsdFromMicro(0)).toBe("$0.0000");
    expect(formatUsdInput(10_000_000)).toBe("10");
  });

  it("builds stable short receipt identifiers from ledger ids", () => {
    expect(formatReceiptId("12345678-abcd-4000-9000-abcdefabcdef")).toBe(
      "rcpt_12345678abcd",
    );
  });

  it("formats ledger rows into display-ready text", () => {
    const t = (key: string) =>
      key === "billing.typeRefund"
        ? "Refund"
        : key === "billing.description"
          ? "No description"
          : key;
    const display = formatLedgerDisplay(
      {
        amountMicroUsd: -2_500_000,
        balanceAfterMicroUsd: 7_500_000,
        description: "Stripe refund re_123",
        externalId: "stripe_refund:re_123",
        id: "abcdef12-3456-4000-9000-abcdefabcdef",
        type: "refund",
      },
      t,
    );

    expect(display).toEqual({
      amount: "-$2.5000",
      balance: "$7.5000",
      receiptId: "rcpt_abcdef123456",
      subtitle: "Stripe refund re_123 · stripe_refund:re_123",
      title: "Refund",
    });
  });

  it("uses localized ledger labels when available and falls back to raw type", () => {
    const t = (key: string) =>
      key === "billing.typeTopup"
        ? "Top-up"
        : key === "billing.typeDispute"
          ? "Dispute"
          : key;

    expect(formatLedgerType("topup", t)).toBe("Top-up");
    expect(formatLedgerType("dispute", t)).toBe("Dispute");
    expect(formatLedgerType("unknown-entry", t)).toBe("unknown-entry");
  });

  it("summarizes ledger amounts by monetary direction", () => {
    const summary = summarizeCreditLedger([
      { amountMicroUsd: 5_000_000, type: "grant" },
      { amountMicroUsd: 10_000_000, type: "topup" },
      { amountMicroUsd: -2_500_000, type: "debit" },
      { amountMicroUsd: -1_000_000, type: "refund" },
      { amountMicroUsd: 0, type: "adjustment" },
      { amountMicroUsd: -100_000, type: "reservation" },
      { amountMicroUsd: 100_000, type: "reservation_release" },
    ]);

    expect(summary).toEqual({
      creditsMicroUsd: 15_000_000,
      debitsMicroUsd: 3_500_000,
      netMicroUsd: 11_500_000,
    });
    expect(
      getCreditLedgerDirection({ amountMicroUsd: 0, type: "adjustment" }),
    ).toBe("neutral");
  });

  it("converts Stripe USD minor units into internal micro USD", () => {
    expect(stripeMinorUnitsToMicroUsd(1234, "usd")).toBe(12_340_000);
    expect(stripeMinorUnitsToMicroUsd(1234, "USD")).toBe(12_340_000);
    expect(stripeMinorUnitsToMicroUsd(0, "usd")).toBe(0);
    expect(stripeMinorUnitsToMicroUsd(1234, "eur")).toBeNull();
  });

  it("converts user-entered USD values into internal micro USD", () => {
    expect(usdToMicroUsd("1.25")).toBe(1_250_000);
    expect(usdToMicroUsd(10)).toBe(10_000_000);
    expect(usdToMicroUsd("", { minUsd: 1 })).toBeNull();
    expect(usdToMicroUsd("0.5", { minUsd: 1 })).toBeNull();
    expect(usdToMicroUsd("101", { maxUsd: 100 })).toBeNull();
    expect(usdToMicroUsd("not-a-number")).toBeNull();
  });

  it("parses wallet controls from form input with safe fallbacks", () => {
    expect(
      parseCreditWalletControls({
        autoTopUpAmountUsd: "15",
        autoTopUpEnabled: true,
        lowBalanceAlertUsd: "2.5",
      }),
    ).toEqual({
      autoTopUpAmountMicroUsd: 15_000_000,
      autoTopUpEnabled: true,
      lowBalanceAlertMicroUsd: 2_500_000,
    });

    expect(
      parseCreditWalletControls({
        autoTopUpAmountUsd: "1001",
        autoTopUpEnabled: "true",
        lowBalanceAlertUsd: "10001",
      }),
    ).toEqual({
      autoTopUpAmountMicroUsd: 10_000_000,
      autoTopUpEnabled: false,
      lowBalanceAlertMicroUsd: 1_000_000,
    });
  });

  it("resolves credit top-up presets through a shared whitelist", () => {
    expect(parseRequestedCreditTopUpAmountUsd(10.2)).toBe(10);
    expect(parseRequestedCreditTopUpAmountUsd(" 25 ")).toBe(25);
    expect(parseRequestedCreditTopUpAmountUsd("later")).toBeUndefined();
    expect(resolveCreditTopUpAmountUsd(5)).toBe(5);
    expect(resolveCreditTopUpAmountUsd(10)).toBe(10);
    expect(resolveCreditTopUpAmountUsd(25)).toBe(25);
    expect(resolveCreditTopUpAmountUsd(999)).toBe(10);
    expect(getCreditTopUpMicroUsd(25)).toBe(25_000_000);
    expect(getCreditTopUpMicroUsd(999)).toBe(10_000_000);
    expect(getStripeTopUpUnitAmountCents(25)).toBe(2_500);
    expect(getStripeTopUpUnitAmountCents(999)).toBe(1_000);
  });

  it("only retries Stripe webhook events after local processing failed", () => {
    expect(canRetryStripeWebhookEvent(STRIPE_WEBHOOK_EVENT_STATUS.failed)).toBe(
      true,
    );
    expect(
      canRetryStripeWebhookEvent(STRIPE_WEBHOOK_EVENT_STATUS.processing),
    ).toBe(false);
    expect(
      canRetryStripeWebhookEvent(STRIPE_WEBHOOK_EVENT_STATUS.processed),
    ).toBe(false);
    expect(canRetryStripeWebhookEvent(undefined)).toBe(false);
  });

  it("builds stable Stripe ledger external ids for idempotency", () => {
    expect(buildStripeLedgerExternalId("refund", "re_123")).toBe(
      "stripe_refund:re_123",
    );
    expect(buildStripeLedgerExternalId("dispute", "dp_123")).toBe(
      "stripe_dispute:dp_123",
    );
  });
});
