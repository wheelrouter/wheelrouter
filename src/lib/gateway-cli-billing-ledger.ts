import { types as nodeUtilTypes } from "node:util";

const LEDGER_LIMIT = 20;
const POSTGRES_INTEGER_MIN = -2_147_483_648;
const POSTGRES_INTEGER_MAX = 2_147_483_647;
const ISO_TIMESTAMP_PATTERN =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;

const LEDGER_TYPES = [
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

type LedgerType = (typeof LEDGER_TYPES)[number];
type ReceiptEvidenceStatus = (typeof RECEIPT_EVIDENCE_STATUSES)[number];
type ReceiptSupportAction = (typeof RECEIPT_SUPPORT_ACTIONS)[number];

export type GatewayCliBillingLedgerEntry = Readonly<{
  amount: number;
  amount_micro_usd: number;
  balance_after: number;
  balance_after_micro_usd: number;
  billing_environment: "legacy_unknown" | "live" | "test";
  created_at: string;
  receipt_evidence_status: ReceiptEvidenceStatus;
  receipt_support_action: ReceiptSupportAction;
  type: LedgerType;
}>;

export type GatewayCliBillingLedgerResponse = Readonly<{
  data: ReadonlyArray<GatewayCliBillingLedgerEntry>;
  has_more: boolean;
  limit: 20;
  object: "list";
  offset: 0;
  total: number;
}>;

export function buildGatewayCliBillingLedgerPath(): "/api/billing/ledger?limit=20&offset=0" {
  return "/api/billing/ledger?limit=20&offset=0";
}

export function parseGatewayCliBillingLedgerResponse(
  input: unknown,
): GatewayCliBillingLedgerResponse {
  const envelope = readPlainObject(input);

  if (
    readValue(envelope, "object") !== "list" ||
    readValue(envelope, "limit") !== LEDGER_LIMIT ||
    readValue(envelope, "offset") !== 0 ||
    readValue(envelope, "type_filter") !== "all" ||
    readValue(envelope, "generation_filter") !== null ||
    readValue(envelope, "start_date") !== null ||
    readValue(envelope, "end_date") !== null
  ) {
    invalidResponse();
  }

  const data = readEntries(readValue(envelope, "data"));
  const total = readBoundedInteger(
    readValue(envelope, "total"),
    0,
    Number.MAX_SAFE_INTEGER,
  );
  const hasMore = readBoolean(readValue(envelope, "has_more"));

  if (data.length > total || hasMore !== data.length < total) {
    invalidResponse();
  }

  return Object.freeze({
    data,
    has_more: hasMore,
    limit: LEDGER_LIMIT,
    object: "list" as const,
    offset: 0 as const,
    total,
  });
}

function readEntries(input: unknown): ReadonlyArray<GatewayCliBillingLedgerEntry> {
  if (!Array.isArray(input) || nodeUtilTypes.isProxy(input)) invalidResponse();

  try {
    const descriptors = Object.getOwnPropertyDescriptors(input);
    rejectAccessors(descriptors);
    const length = Object.getOwnPropertyDescriptor(input, "length")?.value;
    if (
      typeof length !== "number" ||
      !Number.isSafeInteger(length) ||
      length < 0 ||
      length > LEDGER_LIMIT
    ) {
      invalidResponse();
    }

    const entries: GatewayCliBillingLedgerEntry[] = [];
    for (let index = 0; index < length; index += 1) {
      const descriptor = descriptors[String(index)];
      if (!descriptor || !("value" in descriptor)) invalidResponse();
      entries.push(readEntry(descriptor.value));
    }
    return Object.freeze(entries);
  } catch {
    return invalidResponse();
  }
}

function readEntry(input: unknown): GatewayCliBillingLedgerEntry {
  const entry = readPlainObject(input);
  const amountMicroUsd = readBoundedInteger(
    readValue(entry, "amount_micro_usd"),
    POSTGRES_INTEGER_MIN,
    POSTGRES_INTEGER_MAX,
  );
  const balanceAfterMicroUsd = readBoundedInteger(
    readValue(entry, "balance_after_micro_usd"),
    POSTGRES_INTEGER_MIN,
    POSTGRES_INTEGER_MAX,
  );
  const amount = readUsdAmount(readValue(entry, "amount"), amountMicroUsd);
  const balanceAfter = readUsdAmount(
    readValue(entry, "balance_after"),
    balanceAfterMicroUsd,
  );
  const receiptEvidenceStatus = readEnum(
    readValue(entry, "receipt_evidence_status"),
    RECEIPT_EVIDENCE_STATUSES,
  );
  const receiptSupportAction = readEnum(
    readValue(entry, "receipt_support_action"),
    RECEIPT_SUPPORT_ACTIONS,
  );

  if (
    !receiptFieldsReconcile(
      amountMicroUsd,
      receiptEvidenceStatus,
      receiptSupportAction,
    )
  ) {
    invalidResponse();
  }

  return Object.freeze({
    amount,
    amount_micro_usd: amountMicroUsd,
    balance_after: balanceAfter,
    balance_after_micro_usd: balanceAfterMicroUsd,
    billing_environment: readEnum(
      readValue(entry, "billing_environment"),
      ["legacy_unknown", "live", "test"] as const,
    ),
    created_at: readIsoTimestamp(readValue(entry, "created_at")),
    receipt_evidence_status: receiptEvidenceStatus,
    receipt_support_action: receiptSupportAction,
    type: readEnum(readValue(entry, "type"), LEDGER_TYPES),
  });
}

function receiptFieldsReconcile(
  amountMicroUsd: number,
  status: ReceiptEvidenceStatus,
  action: ReceiptSupportAction,
): boolean {
  if (status === "linked") return action === "view_stripe_receipt";
  if (status === "pending_stripe_receipt") {
    return action === "reconcile_stripe_receipt";
  }
  if (action !== "review_ledger_receipt") return false;
  return status === (amountMicroUsd > 0 ? "ledger_only" : "non_receipt_ledger");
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
    rejectAccessors(descriptors);
    return descriptors;
  } catch {
    return invalidResponse();
  }
}

function rejectAccessors(descriptors: object): void {
  for (const descriptor of Object.values(descriptors)) {
    if ("get" in descriptor || "set" in descriptor) invalidResponse();
  }
}

function readValue(descriptors: PropertyDescriptorMap, key: string): unknown {
  const descriptor = descriptors[key];
  if (!descriptor || !("value" in descriptor)) invalidResponse();
  return descriptor.value;
}

function readBoolean(value: unknown): boolean {
  if (typeof value !== "boolean") invalidResponse();
  return value;
}

function readBoundedInteger(
  value: unknown,
  minimum: number,
  maximum: number,
): number {
  if (
    typeof value !== "number" ||
    !Number.isSafeInteger(value) ||
    value < minimum ||
    value > maximum
  ) {
    invalidResponse();
  }
  return value;
}

function readUsdAmount(value: unknown, microUsd: number): number {
  if (
    typeof value !== "number" ||
    !Number.isFinite(value) ||
    value !== microUsd / 1_000_000
  ) {
    invalidResponse();
  }
  return value;
}

function readIsoTimestamp(value: unknown): string {
  if (
    typeof value !== "string" ||
    !ISO_TIMESTAMP_PATTERN.test(value) ||
    value.length > 24
  ) {
    invalidResponse();
  }
  try {
    if (new Date(value).toISOString() !== value) invalidResponse();
  } catch {
    invalidResponse();
  }
  return value;
}

function readEnum<const Values extends readonly string[]>(
  value: unknown,
  values: Values,
): Values[number] {
  if (typeof value !== "string" || !values.includes(value)) invalidResponse();
  return value;
}

function invalidResponse(): never {
  throw new TypeError("Invalid billing ledger response");
}
