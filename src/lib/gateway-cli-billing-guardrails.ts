import { types as nodeUtilTypes } from "node:util";

export const GATEWAY_CLI_BILLING_GUARDRAILS_PATH =
  "/api/billing/guardrails?format=json" as const;

const MAX_API_KEY_LENGTH = 4_096;
const MAX_ARRAY_LENGTH = 10_000;
const MAX_BODY_BYTES = 5_000_000;
const MAX_DEPTH = 16;
const MAX_OBJECT_PROPERTIES = 256;
const MAX_STRING_LENGTH = 16_384;
const MAX_VISITED_VALUES = 100_000;
const CONTROL_CHARACTER_PATTERN = /[\u0000-\u001f\u007f]/;
const validatedReports = new WeakSet<object>();

const ENVELOPE_KEYS = [
  "object",
  "auth_type",
  "actor_api_key_id",
  "account_user_id",
  "wallet",
  "auto_top_up",
  "paid_usage_readiness",
  "usage_30d",
  "keys",
  "guardrail_rejections_30d",
  "key_limits",
  "key_support_queues",
  "key_risk_queue",
  "workspace_guardrails",
  "findings",
  "links",
] as const;

const KEY_AGGREGATE_KEYS = [
  "total",
  "limited",
  "unlimited",
  "disabled",
  "expired",
  "rate_limited",
  "exhausted_rate_limit",
  "exhausted_budget",
  "total_budget",
  "total_budget_micro_usd",
  "wallet_coverage_percent",
] as const;

const QUEUE_KEYS = [
  "object",
  "key_risk",
  "support_action",
  "selected",
  "count",
  "keys",
  "resolve_href",
  "queue_href",
  "alerts_href",
  "csv_href",
  "report_href",
  "remediation_plan",
  "suggested_next_action",
] as const;

const PLAN_KEYS = [
  "object",
  "key_risk",
  "support_action",
  "dry_run",
  "management_patch_href",
  "dashboard_patch_href",
  "review_summary",
  "review_items",
  "patch_requests",
  "resolution_notes",
] as const;

const REVIEW_SUMMARY_KEYS = [
  "object",
  "patch_count",
  "budget_patch_count",
  "rate_limit_patch_count",
  "requires_review",
  "audit_evidence_href",
  "support_ticket_manifest_href",
  "safety_checks",
] as const;

const READINESS_CODES = [
  "checkout_not_configured",
  "customer_not_configured",
  "payment_method_missing",
  "ready_for_paid_usage",
] as const;

const READINESS_BLOCKERS = [
  "payment_method_missing",
  "stripe_checkout_missing",
  "stripe_customer_missing",
] as const;

type ReadinessCode = (typeof READINESS_CODES)[number];
type ReadinessBlocker = (typeof READINESS_BLOCKERS)[number];

export type GatewayCliBillingGuardrails = Readonly<{
  key_risk: Readonly<{
    budget_patch_count: number;
    count: number;
    patch_count: number;
    rate_limit_patch_count: number;
    requires_review: boolean;
  }>;
  limit_readiness: Readonly<{
    disabled: number;
    exhausted_budget: number;
    exhausted_rate_limit: number;
    expired: number;
    limited: number;
    rate_limited: number;
    total: number;
    unlimited: number;
  }>;
  object: "billing.guardrails.summary";
  paid_usage_readiness: Readonly<{
    blockers: readonly ReadinessBlocker[];
    code: ReadinessCode;
    tone: "ready" | "warning";
  }>;
}>;

export type GatewayCliBillingGuardrailsResponse = GatewayCliBillingGuardrails;

export type GatewayCliBillingGuardrailsClientInput = Readonly<{
  apiKey: string;
  baseUrl: string;
  fetchImpl: typeof fetch;
  signal?: AbortSignal;
}>;

export type GatewayCliBillingGuardrailsErrorCode =
  | "gateway_response_error"
  | "invalid_client_config"
  | "invalid_gateway_response"
  | "request_failed"
  | "response_too_large";

export class GatewayCliBillingGuardrailsError extends Error {
  override readonly name = "GatewayCliBillingGuardrailsError";

  constructor(readonly code: GatewayCliBillingGuardrailsErrorCode) {
    super(
      {
        gateway_response_error:
          "Billing guardrails endpoint returned an error.",
        invalid_client_config:
          "Invalid billing guardrails client configuration.",
        invalid_gateway_response: "Invalid billing guardrails response.",
        request_failed: "Billing guardrails request failed.",
        response_too_large: "Billing guardrails response is too large.",
      }[code],
    );
  }
}

export function buildGatewayCliBillingGuardrailsPath(): typeof GATEWAY_CLI_BILLING_GUARDRAILS_PATH {
  return GATEWAY_CLI_BILLING_GUARDRAILS_PATH;
}

export function buildGatewayCliBillingGuardrailsUrl(baseUrl: string): string {
  const url = readBaseUrl(baseUrl);
  url.pathname = "/api/billing/guardrails";
  url.search = "format=json";
  url.hash = "";
  return url.toString();
}

export async function fetchGatewayCliBillingGuardrails(
  input: GatewayCliBillingGuardrailsClientInput,
): Promise<GatewayCliBillingGuardrails> {
  const apiKey = readApiKey(input.apiKey);
  if (typeof input.fetchImpl !== "function") invalidConfig();
  const url = buildGatewayCliBillingGuardrailsUrl(input.baseUrl);

  let response: Response;
  try {
    response = await input.fetchImpl(url, {
      cache: "no-store",
      credentials: "omit",
      headers: {
        accept: "application/json",
        authorization: `Bearer ${apiKey}`,
      },
      method: "GET",
      redirect: "error",
      referrerPolicy: "no-referrer",
      signal: input.signal ?? AbortSignal.timeout(10_000),
    });
  } catch {
    throw new GatewayCliBillingGuardrailsError("request_failed");
  }

  if (!response.ok) {
    throw new GatewayCliBillingGuardrailsError("gateway_response_error");
  }

  const contentType = response.headers
    .get("content-type")
    ?.split(";", 1)[0]
    ?.trim()
    .toLowerCase();
  if (contentType !== "application/json") invalidResponse();

  const text = await readBoundedResponseText(response);
  let payload: unknown;
  try {
    payload = JSON.parse(text) as unknown;
  } catch {
    return invalidResponse();
  }
  return parseGatewayCliBillingGuardrailsResponse(payload);
}

export const queryGatewayCliBillingGuardrails =
  fetchGatewayCliBillingGuardrails;

export function parseGatewayCliBillingGuardrailsResponse(
  input: unknown,
): GatewayCliBillingGuardrails {
  try {
    assertBoundedPlainData(input);
    const envelope = readPlainObject(input);
    assertExactKeys(envelope, ENVELOPE_KEYS);
    if (readValue(envelope, "object") !== "billing.guardrails") {
      invalidResponse();
    }

    const authType = readEnum(readValue(envelope, "auth_type"), [
      "management_key",
      "session",
    ]);
    const actorApiKeyId = readNullableText(
      readValue(envelope, "actor_api_key_id"),
    );
    readText(readValue(envelope, "account_user_id"));
    if (
      (authType === "management_key" && actorApiKeyId === null) ||
      (authType === "session" && actorApiKeyId !== null)
    ) {
      invalidResponse();
    }

    const limitReadiness = readLimitReadiness(readValue(envelope, "keys"));
    const paidUsageReadiness = readPaidUsageReadiness(
      readValue(envelope, "paid_usage_readiness"),
    );
    const keyRisk = readKeyRisk(
      readValue(envelope, "key_risk_queue"),
      limitReadiness.total,
    );

    const result = Object.freeze({
      key_risk: keyRisk,
      limit_readiness: limitReadiness,
      object: "billing.guardrails.summary" as const,
      paid_usage_readiness: paidUsageReadiness,
    });
    validatedReports.add(result);
    return result;
  } catch (error) {
    if (error instanceof GatewayCliBillingGuardrailsError) throw error;
    return invalidResponse();
  }
}

export const parseGatewayCliBillingGuardrails =
  parseGatewayCliBillingGuardrailsResponse;

export function formatGatewayCliBillingGuardrails(input: unknown): string {
  const value = isValidatedProjection(input)
    ? input
    : parseGatewayCliBillingGuardrailsResponse(input);
  return JSON.stringify(value, null, 2);
}

export const formatGatewayCliBillingGuardrailsJson =
  formatGatewayCliBillingGuardrails;
export const formatGatewayCliBillingGuardrailsJSON =
  formatGatewayCliBillingGuardrails;

export async function runGatewayCliBillingGuardrails(
  input: GatewayCliBillingGuardrailsClientInput,
): Promise<string> {
  return formatGatewayCliBillingGuardrails(
    await fetchGatewayCliBillingGuardrails(input),
  );
}

function readLimitReadiness(
  input: unknown,
): GatewayCliBillingGuardrails["limit_readiness"] {
  const value = readPlainObject(input);
  assertExactKeys(value, KEY_AGGREGATE_KEYS);
  const total = readCount(readValue(value, "total"));
  const result = {
    disabled: readCount(readValue(value, "disabled")),
    exhausted_budget: readCount(readValue(value, "exhausted_budget")),
    exhausted_rate_limit: readCount(readValue(value, "exhausted_rate_limit")),
    expired: readCount(readValue(value, "expired")),
    limited: readCount(readValue(value, "limited")),
    rate_limited: readCount(readValue(value, "rate_limited")),
    total,
    unlimited: readCount(readValue(value, "unlimited")),
  };

  readNonnegativeFiniteNumber(readValue(value, "total_budget"));
  const totalBudgetMicroUsd = readCount(
    readValue(value, "total_budget_micro_usd"),
  );
  readNullablePercent(readValue(value, "wallet_coverage_percent"));
  if (
    readValue(value, "total_budget") !== totalBudgetMicroUsd / 1_000_000 ||
    Object.values(result).some((count) => count > total)
  ) {
    invalidResponse();
  }
  return Object.freeze(result);
}

function readPaidUsageReadiness(
  input: unknown,
): GatewayCliBillingGuardrails["paid_usage_readiness"] {
  const value = readPlainObject(input);
  assertExactKeys(value, ["actionHref", "blockers", "code", "tone"]);
  const code = readEnum(readValue(value, "code"), READINESS_CODES);
  const tone = readEnum(readValue(value, "tone"), ["ready", "warning"]);
  const actionHref = readEnum(readValue(value, "actionHref"), [
    "/api/billing/checkout",
    "/api/billing/payment-method/setup",
    "/api/billing/status",
  ]);
  const blockers = readEnumArray(
    readValue(value, "blockers"),
    READINESS_BLOCKERS,
    1,
  );
  const expected = {
    checkout_not_configured: {
      actionHref: "/api/billing/status",
      blockers: ["stripe_checkout_missing"],
      tone: "warning",
    },
    customer_not_configured: {
      actionHref: "/api/billing/checkout",
      blockers: ["stripe_customer_missing"],
      tone: "warning",
    },
    payment_method_missing: {
      actionHref: "/api/billing/payment-method/setup",
      blockers: ["payment_method_missing"],
      tone: "warning",
    },
    ready_for_paid_usage: {
      actionHref: "/api/billing/checkout",
      blockers: [],
      tone: "ready",
    },
  } as const;
  const contract = expected[code];
  if (
    actionHref !== contract.actionHref ||
    tone !== contract.tone ||
    blockers.length !== contract.blockers.length ||
    blockers.some((blocker, index) => blocker !== contract.blockers[index])
  ) {
    invalidResponse();
  }
  return Object.freeze({ blockers, code, tone });
}

function readKeyRisk(
  input: unknown,
  totalKeys: number,
): GatewayCliBillingGuardrails["key_risk"] {
  const queue = readPlainObject(input);
  assertExactKeys(queue, QUEUE_KEYS);
  if (
    readValue(queue, "object") !== "billing.key_risk_queue" ||
    readValue(queue, "key_risk") !== "all" ||
    readValue(queue, "support_action") !== "all" ||
    readValue(queue, "selected") !== false ||
    readValue(queue, "suggested_next_action") !== "review_budget"
  ) {
    invalidResponse();
  }
  const count = readCount(readValue(queue, "count"));
  const keys = readArray(readValue(queue, "keys"), MAX_ARRAY_LENGTH);
  if (count > totalKeys || keys.length !== count) invalidResponse();

  const plan = readPlainObject(readValue(queue, "remediation_plan"));
  assertExactKeys(plan, PLAN_KEYS);
  if (
    readValue(plan, "object") !== "billing.key_risk_remediation_plan" ||
    readValue(plan, "key_risk") !== "all" ||
    readValue(plan, "support_action") !== "all" ||
    readValue(plan, "dry_run") !== true
  ) {
    invalidResponse();
  }
  const reviewItems = readArray(
    readValue(plan, "review_items"),
    MAX_ARRAY_LENGTH,
  );
  const patchRequests = readArray(
    readValue(plan, "patch_requests"),
    MAX_ARRAY_LENGTH,
  );
  const resolutionNotes = readArray(
    readValue(plan, "resolution_notes"),
    MAX_ARRAY_LENGTH,
  );
  if (
    reviewItems.length !== count ||
    patchRequests.length !== count ||
    resolutionNotes.length !== count
  ) {
    invalidResponse();
  }

  const summary = readPlainObject(readValue(plan, "review_summary"));
  assertExactKeys(summary, REVIEW_SUMMARY_KEYS);
  if (
    readValue(summary, "object") !==
    "billing.key_risk_remediation_review_summary"
  ) {
    invalidResponse();
  }
  const patchCount = readCount(readValue(summary, "patch_count"));
  const budgetPatchCount = readCount(readValue(summary, "budget_patch_count"));
  const rateLimitPatchCount = readCount(
    readValue(summary, "rate_limit_patch_count"),
  );
  const requiresReview = readBoolean(readValue(summary, "requires_review"));
  if (
    patchCount !== count ||
    budgetPatchCount + rateLimitPatchCount !== patchCount ||
    requiresReview !== patchCount > 0
  ) {
    invalidResponse();
  }
  return Object.freeze({
    budget_patch_count: budgetPatchCount,
    count,
    patch_count: patchCount,
    rate_limit_patch_count: rateLimitPatchCount,
    requires_review: requiresReview,
  });
}

function assertBoundedPlainData(root: unknown): void {
  const pending: Array<{ depth: number; value: unknown }> = [
    { depth: 0, value: root },
  ];
  let visited = 0;
  while (pending.length > 0) {
    const current = pending.pop();
    if (!current) break;
    visited += 1;
    if (visited > MAX_VISITED_VALUES || current.depth > MAX_DEPTH) {
      invalidResponse();
    }
    const value = current.value;
    if (typeof value === "string") {
      if (value.length > MAX_STRING_LENGTH) invalidResponse();
      continue;
    }
    if (
      value === null ||
      typeof value === "boolean" ||
      (typeof value === "number" && Number.isFinite(value))
    ) {
      continue;
    }
    if (typeof value !== "object" || nodeUtilTypes.isProxy(value)) {
      invalidResponse();
    }
    if (Array.isArray(value)) {
      const items = readArray(value, MAX_ARRAY_LENGTH);
      for (const item of items) {
        pending.push({ depth: current.depth + 1, value: item });
      }
      continue;
    }
    const descriptors = readPlainObject(value);
    if (Object.keys(descriptors).length > MAX_OBJECT_PROPERTIES) {
      invalidResponse();
    }
    for (const descriptor of Object.values(descriptors)) {
      if (!descriptor || !("value" in descriptor)) invalidResponse();
      pending.push({ depth: current.depth + 1, value: descriptor.value });
    }
  }
}

function readPlainObject(value: unknown): PropertyDescriptorMap {
  if (
    typeof value !== "object" ||
    value === null ||
    Array.isArray(value) ||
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

function readArray(value: unknown, maximum: number): readonly unknown[] {
  if (
    !Array.isArray(value) ||
    nodeUtilTypes.isProxy(value) ||
    value.length > maximum
  ) {
    invalidResponse();
  }
  try {
    if (Object.getPrototypeOf(value) !== Array.prototype) invalidResponse();
    const descriptors = Object.getOwnPropertyDescriptors(value);
    const result: unknown[] = [];
    for (const descriptor of Object.values(descriptors)) {
      if ("get" in descriptor || "set" in descriptor) invalidResponse();
    }
    for (let index = 0; index < value.length; index += 1) {
      result.push(readValue(descriptors, String(index)));
    }
    return result;
  } catch {
    return invalidResponse();
  }
}

function assertExactKeys(
  descriptors: PropertyDescriptorMap,
  expected: readonly string[],
): void {
  const actual = Object.keys(descriptors).sort();
  const required = [...expected].sort();
  if (
    actual.length !== required.length ||
    actual.some((key, index) => key !== required[index])
  ) {
    invalidResponse();
  }
}

function readValue(
  descriptors: Record<string, PropertyDescriptor | undefined>,
  key: string,
): unknown {
  const descriptor = descriptors[key];
  if (!descriptor || !("value" in descriptor)) invalidResponse();
  return descriptor.value;
}

function readCount(value: unknown): number {
  if (
    typeof value !== "number" ||
    !Number.isSafeInteger(value) ||
    value < 0 ||
    Object.is(value, -0)
  ) {
    invalidResponse();
  }
  return value;
}

function readNonnegativeFiniteNumber(value: unknown): number {
  if (
    typeof value !== "number" ||
    !Number.isFinite(value) ||
    value < 0 ||
    Object.is(value, -0)
  ) {
    invalidResponse();
  }
  return value;
}

function readNullablePercent(value: unknown): true {
  if (
    value !== null &&
    (typeof value !== "number" ||
      !Number.isSafeInteger(value) ||
      value < 0 ||
      value > 100 ||
      Object.is(value, -0))
  ) {
    invalidResponse();
  }
  return true;
}

function readBoolean(value: unknown): boolean {
  if (typeof value !== "boolean") invalidResponse();
  return value;
}

function readText(value: unknown): string {
  if (
    typeof value !== "string" ||
    value.length === 0 ||
    value.length > MAX_STRING_LENGTH ||
    CONTROL_CHARACTER_PATTERN.test(value)
  ) {
    invalidResponse();
  }
  return value;
}

function readNullableText(value: unknown): string | null {
  return value === null ? null : readText(value);
}

function readEnum<const Values extends readonly string[]>(
  value: unknown,
  values: Values,
): Values[number] {
  if (typeof value !== "string" || !values.includes(value)) invalidResponse();
  return value;
}

function readEnumArray<const Values extends readonly string[]>(
  value: unknown,
  values: Values,
  maximum: number,
): readonly Values[number][] {
  const items = readArray(value, maximum);
  return Object.freeze(items.map((item) => readEnum(item, values)));
}

function readApiKey(value: unknown): string {
  if (
    typeof value !== "string" ||
    value.length === 0 ||
    value.length > MAX_API_KEY_LENGTH ||
    CONTROL_CHARACTER_PATTERN.test(value)
  ) {
    invalidConfig();
  }
  return value;
}

function readBaseUrl(value: unknown): URL {
  if (typeof value !== "string") invalidConfig();
  try {
    const url = new URL(value);
    const loopback =
      url.hostname === "127.0.0.1" || url.hostname === "localhost";
    if (
      url.username ||
      url.password ||
      url.search ||
      url.hash ||
      (url.protocol !== "https:" && !(url.protocol === "http:" && loopback))
    ) {
      invalidConfig();
    }
    return url;
  } catch {
    return invalidConfig();
  }
}

async function readBoundedResponseText(response: Response): Promise<string> {
  const declaredLength = response.headers.get("content-length");
  if (declaredLength !== null) {
    if (
      !/^\d+$/.test(declaredLength) ||
      Number(declaredLength) > MAX_BODY_BYTES
    ) {
      throw new GatewayCliBillingGuardrailsError("response_too_large");
    }
  }
  if (response.body === null) return "";

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let bytes = 0;
  let text = "";
  try {
    while (true) {
      const chunk = await reader.read();
      if (chunk.done) break;
      bytes += chunk.value.byteLength;
      if (bytes > MAX_BODY_BYTES) {
        await reader.cancel();
        throw new GatewayCliBillingGuardrailsError("response_too_large");
      }
      text += decoder.decode(chunk.value, { stream: true });
    }
    return text + decoder.decode();
  } catch (error) {
    if (error instanceof GatewayCliBillingGuardrailsError) throw error;
    throw new GatewayCliBillingGuardrailsError("invalid_gateway_response");
  }
}

function isValidatedProjection(
  input: unknown,
): input is GatewayCliBillingGuardrails {
  return (
    typeof input === "object" && input !== null && validatedReports.has(input)
  );
}

function invalidConfig(): never {
  throw new GatewayCliBillingGuardrailsError("invalid_client_config");
}

function invalidResponse(): never {
  throw new GatewayCliBillingGuardrailsError("invalid_gateway_response");
}
