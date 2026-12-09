export const CREDIT_LEDGER_TYPES = [
  "grant",
  "topup",
  "debit",
  "refund",
  "dispute",
  "adjustment",
  "reservation",
  "reservation_release",
] as const;

export type CreditLedgerType = (typeof CREDIT_LEDGER_TYPES)[number];

export type CreditLedgerLike = {
  amountMicroUsd: number;
  type: string;
};

export function isCreditLedgerType(type: string): type is CreditLedgerType {
  return CREDIT_LEDGER_TYPES.includes(type as CreditLedgerType);
}

export function buildStripeLedgerExternalId(
  kind: Extract<CreditLedgerType, "refund" | "dispute">,
  stripeId: string,
) {
  // This value backs the unique credit_ledger.external_id constraint. Keep the
  // namespace stable so Stripe retries and duplicate webhooks stay idempotent.
  return `stripe_${kind}:${stripeId}`;
}

export function getCreditLedgerDirection(entry: CreditLedgerLike) {
  if (entry.amountMicroUsd === 0) {
    return "neutral";
  }

  // Amount sign is the source of truth because refunds and manual adjustments
  // can be partial, reversed, or corrected without introducing new row types.
  return entry.amountMicroUsd > 0 ? "credit" : "debit";
}

export function summarizeCreditLedger(entries: CreditLedgerLike[]) {
  return entries.reduce(
    (summary, entry) => {
      const direction = getCreditLedgerDirection(entry);

      summary.netMicroUsd += entry.amountMicroUsd;

      if (direction === "credit" && entry.type !== "reservation_release") {
        summary.creditsMicroUsd += entry.amountMicroUsd;
      }

      if (direction === "debit" && entry.type !== "reservation") {
        summary.debitsMicroUsd += Math.abs(entry.amountMicroUsd);
      }

      return summary;
    },
    { creditsMicroUsd: 0, debitsMicroUsd: 0, netMicroUsd: 0 },
  );
}
