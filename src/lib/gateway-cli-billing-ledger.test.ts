import { describe, expect, it } from "vitest";

import {
  buildGatewayCliBillingLedgerPath,
  parseGatewayCliBillingLedgerResponse,
} from "./gateway-cli-billing-ledger";

function entry(overrides: Record<string, unknown> = {}) {
  return {
    amount: -1.25,
    amount_micro_usd: -1_250_000,
    balance_after: 8.75,
    balance_after_micro_usd: 8_750_000,
    billing_environment: "test",
    created_at: "2026-09-25T01:00:00.000Z",
    description: "private free text",
    external_id: "payment-private",
    id: "ledger-private",
    receipt_detail_href: "/private/receipt",
    receipt_evidence_status: "non_receipt_ledger",
    receipt_reconciliation_href: "/private/reconcile",
    receipt_support_action: "review_ledger_receipt",
    stripe_checkout_session_id: "cs_private",
    stripe_invoice_id: "in_private",
    stripe_payment_intent_id: "pi_private",
    stripe_receipt_url: "https://private.example/receipt",
    type: "debit",
    usage_event_id: "generation-private",
    ...overrides,
  };
}

function response(overrides: Record<string, unknown> = {}) {
  return {
    account_user_id: "user-private",
    actor_api_key_id: "key-private",
    auth_type: "management_key",
    data: [entry()],
    end_date: null,
    generation_filter: null,
    has_more: false,
    limit: 20,
    links: { self: "/api/billing/ledger?limit=20&offset=0" },
    object: "list",
    offset: 0,
    start_date: null,
    total: 1,
    type_filter: "all",
    unknown: "must not leak",
    ...overrides,
  };
}

describe("gateway CLI billing ledger response", () => {
  it("uses the conservative unfiltered first-page JSON path", () => {
    expect(buildGatewayCliBillingLedgerPath()).toBe(
      "/api/billing/ledger?limit=20&offset=0",
    );
    expect(buildGatewayCliBillingLedgerPath()).not.toMatch(
      /format|type|start_date|end_date|generation/,
    );
  });

  it("projects and freezes only bounded money, type, time, and reconciliation fields", () => {
    const parsed = parseGatewayCliBillingLedgerResponse(response());

    expect(parsed).toEqual({
      data: [
        {
          amount: -1.25,
          amount_micro_usd: -1_250_000,
          balance_after: 8.75,
          balance_after_micro_usd: 8_750_000,
          billing_environment: "test",
          created_at: "2026-09-25T01:00:00.000Z",
          receipt_evidence_status: "non_receipt_ledger",
          receipt_support_action: "review_ledger_receipt",
          type: "debit",
        },
      ],
      has_more: false,
      limit: 20,
      object: "list",
      offset: 0,
      total: 1,
    });
    expect(Object.isFrozen(parsed)).toBe(true);
    expect(Object.isFrozen(parsed.data)).toBe(true);
    expect(Object.isFrozen(parsed.data[0])).toBe(true);
    expect(JSON.stringify(parsed)).not.toMatch(
      /account_user_id|actor_api_key_id|description|external_id|generation-private|"id"|links|payment-private|receipt_url|stripe_|unknown/i,
    );
  });

  it.each([
    ["ledger_only", "review_ledger_receipt", 2_000_000, 2],
    ["linked", "view_stripe_receipt", 2_000_000, 2],
    ["pending_stripe_receipt", "reconcile_stripe_receipt", -2_000_000, -2],
    ["non_receipt_ledger", "review_ledger_receipt", 0, 0],
  ] as const)(
    "accepts reconciled %s evidence",
    (receiptEvidenceStatus, receiptSupportAction, amountMicroUsd, amount) => {
      const parsed = parseGatewayCliBillingLedgerResponse(
        response({
          data: [
            entry({
              amount,
              amount_micro_usd: amountMicroUsd,
              receipt_evidence_status: receiptEvidenceStatus,
              receipt_support_action: receiptSupportAction,
            }),
          ],
        }),
      );
      expect(parsed.data[0]?.receipt_evidence_status).toBe(
        receiptEvidenceStatus,
      );
    },
  );

  it("accepts an empty page and a bounded page with more rows", () => {
    expect(
      parseGatewayCliBillingLedgerResponse(
        response({ data: [], total: 0 }),
      ),
    ).toMatchObject({ data: [], has_more: false, total: 0 });
    expect(
      parseGatewayCliBillingLedgerResponse(
        response({ has_more: true, total: 21 }),
      ).has_more,
    ).toBe(true);
  });

  it.each([
    null,
    [],
    response({ object: "ledger" }),
    response({ limit: 50 }),
    response({ offset: 1 }),
    response({ type_filter: "debit" }),
    response({ generation_filter: "generation-private" }),
    response({ start_date: "2026-09-01T00:00:00.000Z" }),
    response({ end_date: "2026-09-30T00:00:00.000Z" }),
    response({ total: -1 }),
    response({ total: 0 }),
    response({ has_more: true, total: 1 }),
    response({ data: Array.from({ length: 21 }, () => entry()), total: 21 }),
    response({ data: [entry({ amount: -1.2 })] }),
    response({ data: [entry({ amount_micro_usd: 2_147_483_648 })] }),
    response({ data: [entry({ balance_after: 9 })] }),
    response({ data: [entry({ type: "charge" })] }),
    response({ data: [entry({ billing_environment: "sandbox" })] }),
    response({ data: [entry({ created_at: "2026-02-30T01:00:00.000Z" })] }),
    response({ data: [entry({ created_at: "x".repeat(1_000_000) })] }),
    response({
      data: [
        entry({
          receipt_evidence_status: "linked",
          receipt_support_action: "review_ledger_receipt",
        }),
      ],
    }),
    response({
      data: [
        entry({
          amount: 1,
          amount_micro_usd: 1_000_000,
          receipt_evidence_status: "non_receipt_ledger",
        }),
      ],
    }),
  ])("rejects malformed, filtered, inconsistent, or oversized data", (input) => {
    expect(() => parseGatewayCliBillingLedgerResponse(input)).toThrowError(
      new TypeError("Invalid billing ledger response"),
    );
  });

  it("rejects sparse and accessor arrays without invoking getters", () => {
    const sparse = new Array(1);
    expect(() =>
      parseGatewayCliBillingLedgerResponse(response({ data: sparse })),
    ).toThrow(TypeError);

    let getterCalls = 0;
    const hostile: unknown[] = [];
    Object.defineProperty(hostile, "0", {
      enumerable: true,
      get() {
        getterCalls += 1;
        return entry();
      },
    });
    hostile.length = 1;
    expect(() =>
      parseGatewayCliBillingLedgerResponse(response({ data: hostile })),
    ).toThrow(TypeError);
    expect(getterCalls).toBe(0);
  });

  it("rejects object getters without invoking them", () => {
    let getterCalls = 0;
    const hostile = entry();
    Object.defineProperty(hostile, "description", {
      enumerable: true,
      get() {
        getterCalls += 1;
        return "private";
      },
    });
    expect(() =>
      parseGatewayCliBillingLedgerResponse(response({ data: [hostile] })),
    ).toThrow(TypeError);
    expect(getterCalls).toBe(0);
  });

  it("rejects proxies without invoking their traps", () => {
    let trapCalls = 0;
    const target = response();
    const hostile = new Proxy(target, {
      ownKeys() {
        trapCalls += 1;
        return Reflect.ownKeys(target);
      },
    });
    expect(() => parseGatewayCliBillingLedgerResponse(hostile)).toThrow(
      TypeError,
    );
    expect(trapCalls).toBe(0);
  });
});
