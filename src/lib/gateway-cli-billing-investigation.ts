import { types as nodeUtilTypes } from "node:util";

const MAX_DEPTH = 12;
const MAX_ARRAY_LENGTH = 1_000;
const MAX_OBJECT_KEYS = 256;
const MAX_STRING_LENGTH = 4_096;
const MAX_VISITED_VALUES = 20_000;
const MAX_NEXT_ACTIONS = 10;
const NEXT_ACTION_CODE_PATTERN = /^[a-z0-9_:-]{1,96}$/;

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

export type GatewayCliBillingInvestigationResponse = Readonly<{
  escalationLevel: "high" | "normal" | "watch";
  generatedAt: string;
  matchesEscalationFilter: boolean;
  nextActionCodes: readonly string[];
  object: "billing.investigation";
  requiresSupportFollowUp: boolean;
  summary: Readonly<{
    readiness: Readonly<{
      blockers: readonly ReadinessBlocker[];
      code: ReadinessCode;
      tone: "ready" | "warning";
    }>;
    risk: Readonly<{
      exhaustedBudgetKeys: number;
      exhaustedRateLimitKeys: number;
      guardrailRejections30d: number;
      limitedKeys: number;
      supportFollowUpAlerts: number;
      totalKeys: number;
      unlimitedKeys: number;
      warningAlerts: number;
    }>;
    usage30d: Readonly<{
      costMicroUsd: number | null;
      dailyBurnMicroUsd: number | null;
      knownCostMicroUsd: number;
      requests: number;
      tokens: number;
      unknownCostRequests: number;
    }>;
    wallet: Readonly<{
      autoTopUpEnabled: boolean;
      balanceMicroUsd: number;
      billingEnvironment: "live" | "test" | null;
      isLowBalance: boolean;
      runwayDays: number | null;
    }>;
  }>;
}>;

export function buildGatewayCliBillingInvestigationPath(): "/api/billing/investigation?severity=warning&escalation=follow_up&limit=10" {
  return "/api/billing/investigation?severity=warning&escalation=follow_up&limit=10";
}

export function parseGatewayCliBillingInvestigationResponse(
  input: unknown,
): GatewayCliBillingInvestigationResponse {
  assertBoundedPlainData(input);

  const envelope = readPlainObject(input);
  const escalationLevel = readEnum(readValue(envelope, "escalation_level"), [
    "normal",
    "watch",
    "high",
  ]);
  const matchesEscalationFilter = readBoolean(
    readValue(envelope, "matches_escalation_filter"),
  );
  const requiresSupportFollowUp = readBoolean(
    readValue(envelope, "requires_support_follow_up"),
  );

  if (
    readValue(envelope, "object") !== "billing.investigation" ||
    readValue(envelope, "alert_severity_filter") !== "warning" ||
    readValue(envelope, "escalation_filter") !== "follow_up" ||
    readInteger(readValue(envelope, "limit"), { minimum: 1 }) !== 10 ||
    requiresSupportFollowUp !== (escalationLevel !== "normal") ||
    matchesEscalationFilter !== requiresSupportFollowUp
  ) {
    invalidResponse();
  }

  const summary = readPlainObject(readValue(envelope, "summary"));
  const wallet = readWallet(readValue(summary, "wallet"));
  const usage30d = readUsage(readValue(summary, "usage_30d"));
  const keyRisk = readPlainObject(readValue(summary, "key_risk"));
  const guardrailRejections = readPlainObject(
    readValue(summary, "guardrail_rejections_30d"),
  );
  const readiness = readReadiness(
    readValue(summary, "paid_usage_readiness"),
  );
  const risk = Object.freeze({
    exhaustedBudgetKeys: readCount(
      readValue(keyRisk, "exhausted_budget"),
    ),
    exhaustedRateLimitKeys: readCount(
      readValue(keyRisk, "exhausted_rate_limit"),
    ),
    guardrailRejections30d: readCount(
      readValue(guardrailRejections, "total"),
    ),
    limitedKeys: readCount(readValue(keyRisk, "limited")),
    supportFollowUpAlerts: readCount(
      readValue(summary, "support_follow_up_alerts"),
    ),
    totalKeys: readCount(readValue(keyRisk, "total")),
    unlimitedKeys: readCount(readValue(keyRisk, "unlimited")),
    warningAlerts: readCount(readValue(summary, "warning_alerts")),
  });

  if (
    risk.limitedKeys > risk.totalKeys ||
    risk.unlimitedKeys > risk.totalKeys ||
    risk.exhaustedBudgetKeys > risk.totalKeys ||
    risk.exhaustedRateLimitKeys > risk.totalKeys ||
    risk.supportFollowUpAlerts > risk.warningAlerts
  ) {
    invalidResponse();
  }

  return Object.freeze({
    escalationLevel,
    generatedAt: readTimestamp(readValue(envelope, "generated_at")),
    matchesEscalationFilter,
    nextActionCodes: readNextActionCodes(
      readValue(envelope, "next_actions"),
    ),
    object: "billing.investigation",
    requiresSupportFollowUp,
    summary: Object.freeze({ readiness, risk, usage30d, wallet }),
  });
}

function readWallet(
  input: unknown,
): GatewayCliBillingInvestigationResponse["summary"]["wallet"] {
  const value = readPlainObject(input);
  return Object.freeze({
    autoTopUpEnabled: readBoolean(readValue(value, "auto_top_up_enabled")),
    balanceMicroUsd: readInteger(readValue(value, "balance_micro_usd")),
    billingEnvironment: readNullableEnum(
      readValue(value, "billing_environment"),
      ["live", "test"],
    ),
    isLowBalance: readBoolean(readValue(value, "is_low_balance")),
    runwayDays: readNullableInteger(readValue(value, "runway_days")),
  });
}

function readUsage(
  input: unknown,
): GatewayCliBillingInvestigationResponse["summary"]["usage30d"] {
  const value = readPlainObject(input);
  const costMicroUsd = readNullableCount(readValue(value, "cost_micro_usd"));
  const dailyBurnMicroUsd = readNullableCount(
    readValue(value, "daily_burn_micro_usd"),
  );
  const knownCostMicroUsd = readCount(
    readValue(value, "known_cost_micro_usd"),
  );
  const unknownCostRequests = readCount(
    readValue(value, "unknown_cost_requests"),
  );

  if (
    (unknownCostRequests > 0 &&
      (costMicroUsd !== null || dailyBurnMicroUsd !== null)) ||
    (unknownCostRequests === 0 && costMicroUsd !== knownCostMicroUsd)
  ) {
    invalidResponse();
  }

  return Object.freeze({
    costMicroUsd,
    dailyBurnMicroUsd,
    knownCostMicroUsd,
    requests: readCount(readValue(value, "requests")),
    tokens: readCount(readValue(value, "tokens")),
    unknownCostRequests,
  });
}

function readReadiness(
  input: unknown,
): GatewayCliBillingInvestigationResponse["summary"]["readiness"] {
  const value = readPlainObject(input);
  const code = readEnum(readValue(value, "code"), READINESS_CODES);
  const tone = readEnum(readValue(value, "tone"), ["ready", "warning"]);
  const blockers = readEnumArray(
    readValue(value, "blockers"),
    READINESS_BLOCKERS,
    3,
  );
  const expected = {
    checkout_not_configured: ["warning", ["stripe_checkout_missing"]],
    customer_not_configured: ["warning", ["stripe_customer_missing"]],
    payment_method_missing: ["warning", ["payment_method_missing"]],
    ready_for_paid_usage: ["ready", []],
  } as const;
  const [expectedTone, expectedBlockers] = expected[code];

  if (
    tone !== expectedTone ||
    blockers.length !== expectedBlockers.length ||
    blockers.some((blocker, index) => blocker !== expectedBlockers[index])
  ) {
    invalidResponse();
  }

  return Object.freeze({ blockers, code, tone });
}

function readNextActionCodes(input: unknown): readonly string[] {
  if (!Array.isArray(input) || input.length > MAX_NEXT_ACTIONS) {
    invalidResponse();
  }
  const descriptors = readArrayDescriptors(input);
  const codes: string[] = [];
  for (let index = 0; index < input.length; index += 1) {
    const action = readPlainObject(readValue(descriptors, String(index)));
    const code = readValue(action, "code");
    if (typeof code !== "string" || !NEXT_ACTION_CODE_PATTERN.test(code)) {
      invalidResponse();
    }
    codes.push(code);
  }
  return Object.freeze(codes);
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
      if (value.length > MAX_ARRAY_LENGTH) invalidResponse();
      const descriptors = readArrayDescriptors(value);
      for (let index = 0; index < value.length; index += 1) {
        pending.push({
          depth: current.depth + 1,
          value: readValue(descriptors, String(index)),
        });
      }
      continue;
    }

    const descriptors = readPlainObject(value);
    const keys = Object.keys(descriptors);
    if (keys.length > MAX_OBJECT_KEYS) invalidResponse();
    for (const key of keys) {
      pending.push({
        depth: current.depth + 1,
        value: readValue(descriptors, key),
      });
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

function readArrayDescriptors(
  value: unknown[],
): Record<string, PropertyDescriptor | undefined> {
  if (nodeUtilTypes.isProxy(value)) invalidResponse();
  try {
    const descriptors = Object.getOwnPropertyDescriptors(value);
    for (const descriptor of Object.values(descriptors)) {
      if ("get" in descriptor || "set" in descriptor) invalidResponse();
    }
    return descriptors;
  } catch {
    return invalidResponse();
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

function readBoolean(value: unknown): boolean {
  if (typeof value !== "boolean") invalidResponse();
  return value;
}

function readCount(value: unknown): number {
  return readInteger(value, { minimum: 0 });
}

function readNullableCount(value: unknown): number | null {
  return value === null ? null : readCount(value);
}

function readNullableInteger(value: unknown): number | null {
  return value === null ? null : readInteger(value);
}

function readInteger(
  value: unknown,
  bounds: { minimum?: number } = {},
): number {
  if (
    typeof value !== "number" ||
    !Number.isSafeInteger(value) ||
    (bounds.minimum !== undefined && value < bounds.minimum)
  ) {
    invalidResponse();
  }
  return value;
}

function readTimestamp(value: unknown): string {
  if (
    typeof value !== "string" ||
    value.length > 32 ||
    !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value) ||
    new Date(value).toISOString() !== value
  ) {
    invalidResponse();
  }
  return value;
}

function readEnum<const T extends readonly string[]>(
  value: unknown,
  allowed: T,
): T[number] {
  if (typeof value !== "string" || !allowed.includes(value)) invalidResponse();
  return value as T[number];
}

function readNullableEnum<const T extends readonly string[]>(
  value: unknown,
  allowed: T,
): T[number] | null {
  return value === null ? null : readEnum(value, allowed);
}

function readEnumArray<const T extends readonly string[]>(
  input: unknown,
  allowed: T,
  maximum: number,
): readonly T[number][] {
  if (!Array.isArray(input) || input.length > maximum) invalidResponse();
  const descriptors = readArrayDescriptors(input);
  const values: T[number][] = [];
  for (let index = 0; index < input.length; index += 1) {
    values.push(readEnum(readValue(descriptors, String(index)), allowed));
  }
  return Object.freeze(values);
}

function invalidResponse(): never {
  throw new TypeError("Invalid billing investigation response");
}
