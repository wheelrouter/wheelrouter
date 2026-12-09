import { types as nodeUtilTypes } from "node:util";

const BILLING_RECEIPTS_LIMIT = 20;
const BILLING_ENVIRONMENTS = ["live", "test"] as const;
const CREDIT_LEDGER_TYPES = [
  "grant",
  "topup",
  "debit",
  "refund",
  "dispute",
  "adjustment",
  "reservation",
  "reservation_release",
] as const;
const RECEIPT_EVIDENCE_STATUSES = [
  "ledger_only",
  "linked",
  "non_receipt_ledger",
  "pending_stripe_receipt",
] as const;
const RECEIPT_SUPPORT_ACTIONS = [
  "reconcile_stripe_receipt",
  "review_ledger_receipt",
  "view_stripe_receipt",
] as const;
const ISO_TIMESTAMP_PATTERN =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;

type BillingEnvironment = (typeof BILLING_ENVIRONMENTS)[number];
type CreditLedgerType = (typeof CREDIT_LEDGER_TYPES)[number];
type ReceiptEvidenceStatus = (typeof RECEIPT_EVIDENCE_STATUSES)[number];
type ReceiptSupportAction = (typeof RECEIPT_SUPPORT_ACTIONS)[number];

export type GatewayCliBillingReceipt = Readonly<{
  amount_micro_usd: number;
  balance_after_micro_usd: number;
  billing_environment: BillingEnvironment | null;
  created_at: string;
  currency: "USD";
  receipt_evidence_status: ReceiptEvidenceStatus;
  receipt_support_action: ReceiptSupportAction;
  type: CreditLedgerType;
}>;

export type GatewayCliBillingReceiptsResponse = Readonly<{
  data: ReadonlyArray<GatewayCliBillingReceipt>;
  has_more: boolean;
  limit: 20;
  object: "list";
  offset: 0;
  summary: Readonly<{
    credits_micro_usd: number;
    debits_micro_usd: number;
    filtered_receipts: number;
    invoice_reference_count: number;
    net_micro_usd: number;
    payment_intent_reference_count: number;
    pending_receipt_link_count: number;
    receipt_link_count: number;
  }>;
  total: number;
  type_filter: "all";
}>;

export function buildGatewayCliBillingReceiptsPath(): "/api/billing/receipts?limit=20&offset=0" {
  return "/api/billing/receipts?limit=20&offset=0";
}

export function parseGatewayCliBillingReceiptsResponse(
  input: unknown,
): GatewayCliBillingReceiptsResponse {
  const envelope = readPlainObject(input);
  if (readValue(envelope, "object") !== "list") invalidResponse();
  if (readValue(envelope, "limit") !== BILLING_RECEIPTS_LIMIT) {
    invalidResponse();
  }
  if (readValue(envelope, "offset") !== 0) invalidResponse();
  if (readValue(envelope, "type_filter") !== "all") invalidResponse();

  for (const field of [
    "start_date",
    "end_date",
    "ledger_id",
    "receipt_evidence_status",
    "receipt_support_action",
    "stripe_invoice_id",
    "stripe_payment_intent_id",
    "stripe_receipt_url",
  ] as const) {
    if (readValue(envelope, field) !== null) invalidResponse();
  }

  const data = readReceiptArray(readValue(envelope, "data"));
  const total = readUnsignedSafeInteger(readValue(envelope, "total"));
  const hasMore = readBoolean(readValue(envelope, "has_more"));
  if (data.length > total || hasMore !== data.length < total) {
    invalidResponse();
  }

  return Object.freeze({
    data,
    has_more: hasMore,
    limit: BILLING_RECEIPTS_LIMIT,
    object: "list" as const,
    offset: 0 as const,
    summary: readSummary(readValue(envelope, "summary"), total),
    total,
    type_filter: "all" as const,
  });
}

function readReceipt(value: unknown): GatewayCliBillingReceipt {
  const receipt = readPlainObject(value);
  const evidenceStatus = readEnum(
    readValue(receipt, "receipt_evidence_status"),
    RECEIPT_EVIDENCE_STATUSES,
  );
  const supportAction = readEnum(
    readValue(receipt, "receipt_support_action"),
    RECEIPT_SUPPORT_ACTIONS,
  );

  if (
    (evidenceStatus === "linked" && supportAction !== "view_stripe_receipt") ||
    (evidenceStatus === "pending_stripe_receipt" &&
      supportAction !== "reconcile_stripe_receipt") ||
    ((evidenceStatus === "ledger_only" ||
      evidenceStatus === "non_receipt_ledger") &&
      supportAction !== "review_ledger_receipt")
  ) {
    invalidResponse();
  }

  return Object.freeze({
    amount_micro_usd: readSignedSafeInteger(
      readValue(receipt, "amount_micro_usd"),
    ),
    balance_after_micro_usd: readSignedSafeInteger(
      readValue(receipt, "balance_after_micro_usd"),
    ),
    billing_environment: readNullableEnum(
      readValue(receipt, "billing_environment"),
      BILLING_ENVIRONMENTS,
    ),
    created_at: readIsoTimestamp(readValue(receipt, "created_at")),
    currency: readLiteral(readValue(receipt, "currency"), "USD"),
    receipt_evidence_status: evidenceStatus,
    receipt_support_action: supportAction,
    type: readEnum(readValue(receipt, "type"), CREDIT_LEDGER_TYPES),
  });
}

function readSummary(
  value: unknown,
  total: number,
): GatewayCliBillingReceiptsResponse["summary"] {
  const summary = readPlainObject(value);
  const filteredReceipts = readUnsignedSafeInteger(
    readValue(summary, "filtered_receipts"),
  );
  const creditsMicroUsd = readUnsignedSafeInteger(
    readValue(summary, "credits_micro_usd"),
  );
  const debitsMicroUsd = readUnsignedSafeInteger(
    readValue(summary, "debits_micro_usd"),
  );
  const netMicroUsd = readSignedSafeInteger(
    readValue(summary, "net_micro_usd"),
  );
  const invoiceReferenceCount = readUnsignedSafeInteger(
    readValue(summary, "invoice_reference_count"),
  );
  const paymentIntentReferenceCount = readUnsignedSafeInteger(
    readValue(summary, "payment_intent_reference_count"),
  );
  const pendingReceiptLinkCount = readUnsignedSafeInteger(
    readValue(summary, "pending_receipt_link_count"),
  );
  const receiptLinkCount = readUnsignedSafeInteger(
    readValue(summary, "receipt_link_count"),
  );

  if (
    filteredReceipts !== total ||
    creditsMicroUsd - debitsMicroUsd !== netMicroUsd ||
    invoiceReferenceCount > total ||
    paymentIntentReferenceCount > total ||
    pendingReceiptLinkCount > total ||
    receiptLinkCount > total ||
    pendingReceiptLinkCount + receiptLinkCount > total
  ) {
    invalidResponse();
  }

  return Object.freeze({
    credits_micro_usd: creditsMicroUsd,
    debits_micro_usd: debitsMicroUsd,
    filtered_receipts: filteredReceipts,
    invoice_reference_count: invoiceReferenceCount,
    net_micro_usd: netMicroUsd,
    payment_intent_reference_count: paymentIntentReferenceCount,
    pending_receipt_link_count: pendingReceiptLinkCount,
    receipt_link_count: receiptLinkCount,
  });
}

function readPlainObject(value: unknown): PropertyDescriptorMap {
  if (
    typeof value !== "object" ||
    value === null ||
    nodeUtilTypes.isProxy(value)
  ) {
    invalidResponse();
  }

  try {
    const prototype = Object.getPrototypeOf(value);
    if (prototype !== Object.prototype && prototype !== null) invalidResponse();
    const descriptors = Object.getOwnPropertyDescriptors(value);
    for (const descriptor of Object.values(descriptors)) {
      if ("get" in descriptor || "set" in descriptor) invalidResponse();
    }
    return descriptors;
  } catch {
    return invalidResponse();
  }
}

function readReceiptArray(
  value: unknown,
): ReadonlyArray<GatewayCliBillingReceipt> {
  if (!Array.isArray(value) || nodeUtilTypes.isProxy(value)) invalidResponse();

  try {
    const descriptors = Object.getOwnPropertyDescriptors(value);
    for (const descriptor of Object.values(descriptors)) {
      if ("get" in descriptor || "set" in descriptor) invalidResponse();
    }
    const length = Object.getOwnPropertyDescriptor(value, "length")?.value;
    if (
      typeof length !== "number" ||
      !Number.isSafeInteger(length) ||
      length < 0 ||
      length > BILLING_RECEIPTS_LIMIT
    ) {
      invalidResponse();
    }

    const receipts: GatewayCliBillingReceipt[] = [];
    for (let index = 0; index < length; index += 1) {
      const descriptor = descriptors[index];
      if (!descriptor || !("value" in descriptor)) invalidResponse();
      receipts.push(readReceipt(descriptor.value));
    }
    return Object.freeze(receipts);
  } catch {
    return invalidResponse();
  }
}

function readValue(descriptors: PropertyDescriptorMap, key: string): unknown {
  const descriptor = descriptors[key];
  if (!descriptor || !("value" in descriptor)) invalidResponse();
  return descriptor.value;
}

function readEnum<const Values extends readonly string[]>(
  value: unknown,
  values: Values,
): Values[number] {
  if (typeof value !== "string" || !values.includes(value)) invalidResponse();
  return value;
}

function readNullableEnum<const Values extends readonly string[]>(
  value: unknown,
  values: Values,
): Values[number] | null {
  return value === null ? null : readEnum(value, values);
}

function readLiteral<const Value extends string>(
  value: unknown,
  expected: Value,
): Value {
  if (value !== expected) invalidResponse();
  return expected;
}

function readIsoTimestamp(value: unknown): string {
  if (
    typeof value !== "string" ||
    value.length > 32 ||
    !ISO_TIMESTAMP_PATTERN.test(value) ||
    !Number.isFinite(Date.parse(value)) ||
    new Date(value).toISOString() !== value
  ) {
    invalidResponse();
  }
  return value;
}

function readSignedSafeInteger(value: unknown): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value)) {
    invalidResponse();
  }
  return value;
}

function readUnsignedSafeInteger(value: unknown): number {
  const integer = readSignedSafeInteger(value);
  if (integer < 0) invalidResponse();
  return integer;
}

function readBoolean(value: unknown): boolean {
  if (typeof value !== "boolean") invalidResponse();
  return value;
}

function invalidResponse(): never {
  throw new TypeError("Invalid billing receipts response");
}
