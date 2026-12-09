import { describe, expect, it } from "vitest";

import {
  buildGatewayCliBillingReceiptsPath,
  parseGatewayCliBillingReceiptsResponse,
} from "./gateway-cli-billing-receipts";

const receipt = {
  id: "rcpt_private",
  ledger_id: "ledger_private",
  billing_environment: "test",
  type: "topup",
  amount: 25,
  amount_micro_usd: 25_000_000,
  balance_after: 30,
  balance_after_micro_usd: 30_000_000,
  currency: "USD",
  description: "Customer-entered private note",
  external_id: "external_private",
  stripe_checkout_session_id: "cs_private",
  stripe_invoice_id: "in_private",
  stripe_payment_intent_id: "pi_private",
  stripe_receipt_url: "https://processor.invalid/private",
  receipt_detail_href: "/api/billing/receipts?ledger_id=ledger_private",
  receipt_evidence_status: "linked",
  receipt_support_action: "view_stripe_receipt",
  receipt_support_action_href: "https://processor.invalid/private",
  receipt_support_report_href: "/api/billing/investigation?private=1",
  receipt_reconciliation_href: "/api/billing/receipts?stripe_invoice_id=in_private",
  resolve_href: "https://processor.invalid/private",
  created_at: "2026-09-25T01:00:00.000Z",
  raw_error: "processor failure details",
  secret: "private-secret",
};

function validResponse(overrides: Record<string, unknown> = {}) {
  return {
    object: "list",
    auth_type: "management_key",
    actor_api_key_id: "key_private",
    account_user_id: "user_private",
    data: [receipt],
    type_filter: "all",
    start_date: null,
    end_date: null,
    ledger_id: null,
    receipt_evidence_status: null,
    receipt_support_action: null,
    support_queue: { suggested_next_action: "Private free text" },
    stripe_invoice_id: null,
    stripe_payment_intent_id: null,
    stripe_receipt_url: null,
    total: 1,
    summary: {
      filtered_receipts: 1,
      credits_micro_usd: 25_000_000,
      debits_micro_usd: 0,
      net_micro_usd: 25_000_000,
      invoice_reference_count: 1,
      payment_intent_reference_count: 1,
      pending_receipt_link_count: 0,
      receipt_link_count: 1,
      by_evidence_status: { linked: 1 },
      by_support_action: { view_stripe_receipt: 1 },
      by_type: [{ type: "topup", external_id: "private" }],
      raw_error: "private",
    },
    has_more: false,
    limit: 20,
    offset: 0,
    links: { self: "/private", next: "https://processor.invalid/private" },
    ...overrides,
  };
}

describe("gateway CLI billing receipts", () => {
  it("builds the conservative unfiltered first-page JSON path", () => {
    expect(buildGatewayCliBillingReceiptsPath()).toBe(
      "/api/billing/receipts?limit=20&offset=0",
    );
  });

  it("returns only a deeply frozen reconciliation-safe projection", () => {
    const result = parseGatewayCliBillingReceiptsResponse(validResponse());

    expect(result).toEqual({
      data: [
        {
          amount_micro_usd: 25_000_000,
          balance_after_micro_usd: 30_000_000,
          billing_environment: "test",
          created_at: "2026-09-25T01:00:00.000Z",
          currency: "USD",
          receipt_evidence_status: "linked",
          receipt_support_action: "view_stripe_receipt",
          type: "topup",
        },
      ],
      has_more: false,
      limit: 20,
      object: "list",
      offset: 0,
      summary: {
        credits_micro_usd: 25_000_000,
        debits_micro_usd: 0,
        filtered_receipts: 1,
        invoice_reference_count: 1,
        net_micro_usd: 25_000_000,
        payment_intent_reference_count: 1,
        pending_receipt_link_count: 0,
        receipt_link_count: 1,
      },
      total: 1,
      type_filter: "all",
    });
    expect(Object.isFrozen(result)).toBe(true);
    expect(Object.isFrozen(result.data)).toBe(true);
    expect(Object.isFrozen(result.data[0])).toBe(true);
    expect(Object.isFrozen(result.summary)).toBe(true);
    expect(JSON.stringify(result)).not.toMatch(
      /account|actor|api_key|description|external|href|ledger_id|stripe_(?:checkout|invoice|payment)|receipt_url|raw_error|secret|private/i,
    );
  });

  it("accepts an empty first page and nullable billing environment", () => {
    const empty = parseGatewayCliBillingReceiptsResponse(
      validResponse({
        data: [],
        total: 0,
        summary: {
          filtered_receipts: 0,
          credits_micro_usd: 0,
          debits_micro_usd: 0,
          net_micro_usd: 0,
          invoice_reference_count: 0,
          payment_intent_reference_count: 0,
          pending_receipt_link_count: 0,
          receipt_link_count: 0,
        },
      }),
    );
    const nullable = parseGatewayCliBillingReceiptsResponse(
      validResponse({ data: [{ ...receipt, billing_environment: null }] }),
    );

    expect(empty.data).toEqual([]);
    expect(nullable.data[0]?.billing_environment).toBeNull();
  });

  it("rejects responses that do not match the fixed unfiltered request", () => {
    for (const [field, value] of [
      ["object", "billing_receipts"],
      ["limit", 50],
      ["offset", 1],
      ["type_filter", "topup"],
      ["start_date", "2026-09-01T00:00:00.000Z"],
      ["end_date", "2026-09-30T00:00:00.000Z"],
      ["ledger_id", "ledger_private"],
      ["receipt_evidence_status", "linked"],
      ["receipt_support_action", "view_stripe_receipt"],
      ["stripe_invoice_id", "in_private"],
      ["stripe_payment_intent_id", "pi_private"],
      ["stripe_receipt_url", "https://processor.invalid/private"],
    ] as const) {
      expect(() =>
        parseGatewayCliBillingReceiptsResponse(validResponse({ [field]: value })),
      ).toThrow("Invalid billing receipts response");
    }
  });

  it("rejects malformed receipt fields and mismatched evidence actions", () => {
    for (const candidate of [
      { ...receipt, billing_environment: "sandbox" },
      { ...receipt, type: "charge" },
      { ...receipt, amount_micro_usd: 1.5 },
      { ...receipt, balance_after_micro_usd: Number.NaN },
      { ...receipt, currency: "EUR" },
      { ...receipt, created_at: "2026-02-30T00:00:00.000Z" },
      { ...receipt, receipt_evidence_status: "unknown" },
      { ...receipt, receipt_support_action: "review_ledger_receipt" },
    ]) {
      expect(() =>
        parseGatewayCliBillingReceiptsResponse(
          validResponse({ data: [candidate] }),
        ),
      ).toThrow("Invalid billing receipts response");
    }
  });

  it("accepts each valid evidence-to-action relationship", () => {
    for (const [status, action] of [
      ["linked", "view_stripe_receipt"],
      ["pending_stripe_receipt", "reconcile_stripe_receipt"],
      ["ledger_only", "review_ledger_receipt"],
      ["non_receipt_ledger", "review_ledger_receipt"],
    ] as const) {
      const result = parseGatewayCliBillingReceiptsResponse(
        validResponse({
          data: [
            {
              ...receipt,
              receipt_evidence_status: status,
              receipt_support_action: action,
            },
          ],
        }),
      );
      expect(result.data[0]?.receipt_support_action).toBe(action);
    }
  });

  it("rejects oversized and sparse receipt arrays", () => {
    expect(() =>
      parseGatewayCliBillingReceiptsResponse(
        validResponse({ data: new Array(21).fill(receipt), total: 21 }),
      ),
    ).toThrow("Invalid billing receipts response");
    expect(() =>
      parseGatewayCliBillingReceiptsResponse(validResponse({ data: new Array(1) })),
    ).toThrow("Invalid billing receipts response");
  });

  it("rejects inconsistent totals and reconciliation summaries", () => {
    for (const overrides of [
      { total: 0 },
      { has_more: true },
      { summary: { ...validResponse().summary, filtered_receipts: 2 } },
      { summary: { ...validResponse().summary, net_micro_usd: 1 } },
      { summary: { ...validResponse().summary, invoice_reference_count: 2 } },
      { summary: { ...validResponse().summary, pending_receipt_link_count: 1 } },
      { summary: { ...validResponse().summary, receipt_link_count: -1 } },
    ]) {
      expect(() =>
        parseGatewayCliBillingReceiptsResponse(validResponse(overrides)),
      ).toThrow("Invalid billing receipts response");
    }
  });

  it("rejects proxies at every parsed structured boundary", () => {
    expect(() =>
      parseGatewayCliBillingReceiptsResponse(new Proxy(validResponse(), {})),
    ).toThrow("Invalid billing receipts response");

    for (const field of ["data", "summary"] as const) {
      const input = validResponse();
      Reflect.set(input, field, new Proxy(input[field], {}));
      expect(() => parseGatewayCliBillingReceiptsResponse(input)).toThrow(
        "Invalid billing receipts response",
      );
    }

    const input = validResponse();
    input.data[0] = new Proxy(input.data[0]!, {});
    expect(() => parseGatewayCliBillingReceiptsResponse(input)).toThrow(
      "Invalid billing receipts response",
    );
  });

  it("rejects accessors without executing them", () => {
    for (const location of ["envelope", "array", "receipt", "summary"] as const) {
      const input = validResponse();
      const target =
        location === "envelope"
          ? input
          : location === "array"
            ? input.data
            : location === "receipt"
              ? input.data[0]!
              : input.summary;
      let reads = 0;
      Object.defineProperty(target, "hostile", {
        enumerable: true,
        get() {
          reads += 1;
          return "private";
        },
      });

      expect(() => parseGatewayCliBillingReceiptsResponse(input)).toThrow(
        "Invalid billing receipts response",
      );
      expect(reads).toBe(0);
    }
  });
});
