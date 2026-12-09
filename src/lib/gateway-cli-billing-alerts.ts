import { types as nodeUtilTypes } from "node:util";

const BILLING_ALERTS_LIMIT = 50;
const MAX_ALERT_CODE_LENGTH = 96;
const MAX_SUPPORT_ACTION_LENGTH = 96;
const ALERT_CODE_PATTERN = /^[a-z0-9_:-]{1,96}$/;
const SUPPORT_ACTION_PATTERN = /^[a-z0-9_:-]{1,96}$/;
const ISO_TIMESTAMP_PATTERN =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/;

export type GatewayCliBillingAlert = Readonly<{
  code: string;
  requires_support_follow_up: true;
  severity: "warning";
  support_action: string;
}>;

export type GatewayCliBillingAlertsResponse = Readonly<{
  data: ReadonlyArray<GatewayCliBillingAlert>;
  generated_at: string;
  has_more: boolean;
  limit: 50;
  object: "list";
  offset: 0;
  page_info: Readonly<{
    current_page: 1;
    range_end: number | null;
    range_start: 1 | null;
    remaining: number;
    total_pages: number;
  }>;
  summary: Readonly<{
    filtered_alerts: number;
    page_remaining: number;
    returned_alerts: number;
    support_follow_up_alerts: number;
    total_alerts: number;
    warning_alerts: number;
  }>;
  total: number;
}>;

export function buildGatewayCliBillingAlertsPath(): "/api/billing/alerts?severity=warning&follow_up=true&limit=50&offset=0" {
  return "/api/billing/alerts?severity=warning&follow_up=true&limit=50&offset=0";
}

export function parseGatewayCliBillingAlertsResponse(
  input: unknown,
): GatewayCliBillingAlertsResponse {
  const envelope = readPlainObject(input);
  if (readValue(envelope, "object") !== "list") invalidResponse();
  if (readValue(envelope, "limit") !== BILLING_ALERTS_LIMIT) invalidResponse();
  if (readValue(envelope, "offset") !== 0) invalidResponse();
  if (readValue(envelope, "severity_filter") !== "warning") invalidResponse();
  if (readValue(envelope, "follow_up_filter") !== true) invalidResponse();
  if (readValue(envelope, "code_filter") !== null) invalidResponse();
  if (readValue(envelope, "support_action_filter") !== null) invalidResponse();
  if (readValue(envelope, "api_key_id_filter") !== null) invalidResponse();

  const data = readArray(readValue(envelope, "data"), BILLING_ALERTS_LIMIT);
  const total = readSafeInteger(readValue(envelope, "total"));
  const hasMore = readBoolean(readValue(envelope, "has_more"));
  if (data.length > total || hasMore !== data.length < total) invalidResponse();

  const summary = parseSummary(readValue(envelope, "summary"), {
    returned: data.length,
    total,
  });
  const pageInfo = parsePageInfo(readValue(envelope, "page_info"), {
    returned: data.length,
    total,
  });

  return Object.freeze({
    data,
    generated_at: readIsoTimestamp(readValue(envelope, "generated_at")),
    has_more: hasMore,
    limit: BILLING_ALERTS_LIMIT,
    object: "list" as const,
    offset: 0 as const,
    page_info: pageInfo,
    summary,
    total,
  });
}

function parseAlert(value: unknown): GatewayCliBillingAlert {
  const alert = readPlainObject(value);
  if (readValue(alert, "severity") !== "warning") invalidResponse();
  if (readValue(alert, "requires_support_follow_up") !== true) {
    invalidResponse();
  }

  return Object.freeze({
    code: readPatternString(
      readValue(alert, "code"),
      MAX_ALERT_CODE_LENGTH,
      ALERT_CODE_PATTERN,
    ),
    requires_support_follow_up: true as const,
    severity: "warning" as const,
    support_action: readPatternString(
      readValue(alert, "support_action"),
      MAX_SUPPORT_ACTION_LENGTH,
      SUPPORT_ACTION_PATTERN,
    ),
  });
}

function parseSummary(
  value: unknown,
  expected: { returned: number; total: number },
): GatewayCliBillingAlertsResponse["summary"] {
  const summary = readPlainObject(value);
  const filteredAlerts = readSafeInteger(readValue(summary, "filtered_alerts"));
  const pageRemaining = readSafeInteger(readValue(summary, "page_remaining"));
  const returnedAlerts = readSafeInteger(readValue(summary, "returned_alerts"));
  const supportFollowUpAlerts = readSafeInteger(
    readValue(summary, "support_follow_up_alerts"),
  );
  const totalAlerts = readSafeInteger(readValue(summary, "total_alerts"));
  const warningAlerts = readSafeInteger(readValue(summary, "warning_alerts"));

  if (
    filteredAlerts !== expected.total ||
    returnedAlerts !== expected.returned ||
    pageRemaining !== expected.total - expected.returned ||
    supportFollowUpAlerts < expected.total ||
    warningAlerts < expected.total ||
    totalAlerts < supportFollowUpAlerts ||
    totalAlerts < warningAlerts
  ) {
    invalidResponse();
  }

  return Object.freeze({
    filtered_alerts: filteredAlerts,
    page_remaining: pageRemaining,
    returned_alerts: returnedAlerts,
    support_follow_up_alerts: supportFollowUpAlerts,
    total_alerts: totalAlerts,
    warning_alerts: warningAlerts,
  });
}

function parsePageInfo(
  value: unknown,
  expected: { returned: number; total: number },
): GatewayCliBillingAlertsResponse["page_info"] {
  const pageInfo = readPlainObject(value);
  const rangeStart = readNullableSafeInteger(readValue(pageInfo, "range_start"));
  const rangeEnd = readNullableSafeInteger(readValue(pageInfo, "range_end"));
  const remaining = readSafeInteger(readValue(pageInfo, "remaining"));
  const totalPages = readSafeInteger(readValue(pageInfo, "total_pages"));
  const expectedRangeStart = expected.returned === 0 ? null : 1;
  const expectedRangeEnd = expected.returned === 0 ? null : expected.returned;

  if (
    readValue(pageInfo, "current_page") !== 1 ||
    rangeStart !== expectedRangeStart ||
    rangeEnd !== expectedRangeEnd ||
    remaining !== expected.total - expected.returned ||
    totalPages !== Math.max(1, Math.ceil(expected.total / BILLING_ALERTS_LIMIT))
  ) {
    invalidResponse();
  }

  return Object.freeze({
    current_page: 1 as const,
    range_end: rangeEnd,
    range_start: rangeStart as 1 | null,
    remaining,
    total_pages: totalPages,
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

function readArray(
  value: unknown,
  maximumLength: number,
): ReadonlyArray<GatewayCliBillingAlert> {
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
      length > maximumLength
    ) {
      invalidResponse();
    }

    const output: GatewayCliBillingAlert[] = [];
    for (let index = 0; index < length; index += 1) {
      const descriptor = descriptors[index];
      if (!descriptor || !("value" in descriptor)) invalidResponse();
      output.push(parseAlert(descriptor.value));
    }
    return Object.freeze(output);
  } catch {
    return invalidResponse();
  }
}

function readValue(descriptors: PropertyDescriptorMap, key: string): unknown {
  const descriptor = descriptors[key];
  if (!descriptor || !("value" in descriptor)) invalidResponse();
  return descriptor.value;
}

function readPatternString(
  value: unknown,
  maximumLength: number,
  pattern: RegExp,
): string {
  if (
    typeof value !== "string" ||
    value.length === 0 ||
    value.length > maximumLength ||
    !pattern.test(value)
  ) {
    invalidResponse();
  }
  return value;
}

function readIsoTimestamp(value: unknown): string {
  if (
    typeof value !== "string" ||
    value.length > 40 ||
    !ISO_TIMESTAMP_PATTERN.test(value) ||
    !Number.isFinite(Date.parse(value)) ||
    new Date(value).toISOString() !== value
  ) {
    invalidResponse();
  }
  return value;
}

function readSafeInteger(value: unknown): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0) {
    invalidResponse();
  }
  return value;
}

function readNullableSafeInteger(value: unknown): number | null {
  return value === null ? null : readSafeInteger(value);
}

function readBoolean(value: unknown): boolean {
  if (typeof value !== "boolean") invalidResponse();
  return value;
}

function invalidResponse(): never {
  throw new TypeError("Invalid billing alerts response");
}
