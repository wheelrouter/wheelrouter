import { types as nodeTypes } from "node:util";

export const STRIPE_TEST_ACCEPTANCE_SCOPE_SCHEMA =
  "ai_gateway.stripe_test_acceptance_scope.v1" as const;

export const STRIPE_TEST_ACCEPTANCE_LIMITS = Object.freeze({
  amountMicroUsd: Object.freeze({ min: 1_000_000, max: 1_000_000_000 }),
  thresholdMicroUsd: Object.freeze({ min: 0, max: 10_000_000_000 }),
  maxWindowMilliseconds: 60 * 60 * 1_000,
} as const);

export const STRIPE_TEST_ACCEPTANCE_ISSUES = Object.freeze({
  inputInvalid: Object.freeze({ code: "stripe_test_acceptance_input_invalid" }),
  fieldsInvalid: Object.freeze({ code: "stripe_test_acceptance_fields_invalid" }),
  simulationRequired: Object.freeze({ code: "stripe_test_acceptance_simulation_required" }),
  environmentInvalid: Object.freeze({ code: "stripe_test_acceptance_environment_invalid" }),
  keyPrefixInvalid: Object.freeze({ code: "stripe_test_acceptance_key_prefix_invalid" }),
  accountRefInvalid: Object.freeze({ code: "stripe_test_acceptance_account_ref_invalid" }),
  workspaceRefInvalid: Object.freeze({ code: "stripe_test_acceptance_workspace_ref_invalid" }),
  thresholdInvalid: Object.freeze({ code: "stripe_test_acceptance_threshold_invalid" }),
  amountInvalid: Object.freeze({ code: "stripe_test_acceptance_amount_invalid" }),
  windowInvalid: Object.freeze({ code: "stripe_test_acceptance_window_invalid" }),
  operatorInvalid: Object.freeze({ code: "stripe_test_acceptance_operator_invalid" }),
  rollbackOwnerInvalid: Object.freeze({ code: "stripe_test_acceptance_rollback_owner_invalid" }),
} as const);

type StripeTestAcceptanceIssue =
  (typeof STRIPE_TEST_ACCEPTANCE_ISSUES)[keyof typeof STRIPE_TEST_ACCEPTANCE_ISSUES];

export type StripeTestAcceptanceScope = Readonly<{
  schema: typeof STRIPE_TEST_ACCEPTANCE_SCOPE_SCHEMA;
  simulated: true;
  environment: "test";
  credential_mode: "test-prefix-markers-only";
  account_ref: "[redacted-account]";
  workspace_ref: "[redacted-workspace]";
  threshold_micro_usd: number;
  amount_micro_usd: number;
  window: Readonly<{
    starts_at: string;
    ends_at: string;
    evaluated_at: string;
  }>;
  operator: "[redacted-operator]";
  rollback_owner: "[redacted-rollback-owner]";
}>;

export type StripeTestAcceptanceScopeResult =
  | Readonly<{
      accepted: true;
      issues: readonly [];
      scope: StripeTestAcceptanceScope;
    }>
  | Readonly<{
      accepted: false;
      issues: readonly StripeTestAcceptanceIssue[];
      scope: null;
    }>;

type SafeRecord = Record<string, unknown>;

const INPUT_FIELDS = Object.freeze([
  "simulated",
  "environment",
  "secret_key_prefix",
  "publishable_key_prefix",
  "account_ref",
  "workspace_ref",
  "threshold_micro_usd",
  "amount_micro_usd",
  "window_starts_at",
  "window_ends_at",
  "now",
  "operator",
  "rollback_owner",
] as const);

const OPAQUE_REF_PATTERN = /^(?:fixture|synthetic):[A-Za-z0-9][A-Za-z0-9._:-]{7,117}$/;
const ACTOR_PATTERN = /^[A-Za-z0-9][A-Za-z0-9 ._:@/-]{2,127}$/;
const UTC_TIMESTAMP_PATTERN = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/;
const FORBIDDEN_VALUE_PATTERN =
  /(?:\b(?:sk|pk|rk)_(?:test|live)_[A-Za-z0-9]|\bwhsec_|\b(?:pm|cus|pi|seti|src|card)_[A-Za-z0-9]|https?:\/\/|[\w.+-]+@[\w.-]+\.[A-Za-z]{2,}|\d[ -]?\d[ -]?\d[ -]?\d[ -]?\d[ -]?\d[ -]?\d[ -]?\d[ -]?\d[ -]?\d[ -]?\d[ -]?\d)/i;
const PLACEHOLDER_PATTERN = /(?:change-?me|example|placeholder|replace-?me|todo|pending)/i;

function isProxy(value: object): boolean {
  try {
    return nodeTypes.isProxy(value);
  } catch {
    return true;
  }
}

function readOrdinaryRecord(input: unknown): SafeRecord | null {
  if (
    typeof input !== "object" ||
    input === null ||
    Array.isArray(input) ||
    isProxy(input)
  ) {
    return null;
  }

  try {
    const prototype = Reflect.getPrototypeOf(input);
    if (prototype !== Object.prototype && prototype !== null) return null;

    const keys = Reflect.ownKeys(input);
    if (keys.some(key => typeof key !== "string")) return null;

    const descriptors = Object.getOwnPropertyDescriptors(input);
    const record: SafeRecord = Object.create(null) as SafeRecord;
    for (const key of keys) {
      if (typeof key !== "string") return null;
      const descriptor = descriptors[key];
      if (!descriptor || !descriptor.enumerable || !("value" in descriptor)) return null;
      record[key] = descriptor.value;
    }
    return record;
  } catch {
    return null;
  }
}

function isSafeOpaqueRef(value: unknown): value is string {
  return (
    typeof value === "string" &&
    value === value.trim() &&
    OPAQUE_REF_PATTERN.test(value) &&
    !PLACEHOLDER_PATTERN.test(value) &&
    !FORBIDDEN_VALUE_PATTERN.test(value)
  );
}

function isSafeActor(value: unknown): value is string {
  return (
    typeof value === "string" &&
    value === value.trim() &&
    ACTOR_PATTERN.test(value) &&
    !PLACEHOLDER_PATTERN.test(value) &&
    !FORBIDDEN_VALUE_PATTERN.test(value)
  );
}

function parseUtcTimestamp(value: unknown): number | null {
  if (typeof value !== "string" || !UTC_TIMESTAMP_PATTERN.test(value)) return null;
  const timestamp = Date.parse(value);
  if (
    !Number.isFinite(timestamp) ||
    new Date(timestamp).toISOString().replace(".000Z", "Z") !== value
  ) {
    return null;
  }
  return timestamp;
}

function isBoundedInteger(value: unknown, min: number, max: number): value is number {
  return (
    typeof value === "number" &&
    Number.isSafeInteger(value) &&
    value >= min &&
    value <= max
  );
}

function rejected(
  issues: readonly StripeTestAcceptanceIssue[],
): StripeTestAcceptanceScopeResult {
  return Object.freeze({
    accepted: false,
    issues: Object.freeze([...issues]),
    scope: null,
  });
}

/**
 * Builds metadata-only scope for an isolated simulation. It deliberately has
 * no execution callback and accepts only exact key-prefix markers, never keys.
 */
export function createStripeTestAcceptanceScope(
  input: unknown,
): StripeTestAcceptanceScopeResult {
  const candidate = readOrdinaryRecord(input);
  if (!candidate) return rejected([STRIPE_TEST_ACCEPTANCE_ISSUES.inputInvalid]);

  const keys = Object.keys(candidate);
  if (
    keys.length !== INPUT_FIELDS.length ||
    INPUT_FIELDS.some(field => !Object.hasOwn(candidate, field))
  ) {
    return rejected([STRIPE_TEST_ACCEPTANCE_ISSUES.fieldsInvalid]);
  }

  const issues: StripeTestAcceptanceIssue[] = [];
  if (candidate.simulated !== true) {
    issues.push(STRIPE_TEST_ACCEPTANCE_ISSUES.simulationRequired);
  }
  if (candidate.environment !== "test") {
    issues.push(STRIPE_TEST_ACCEPTANCE_ISSUES.environmentInvalid);
  }
  if (
    candidate.secret_key_prefix !== "sk_test_" ||
    candidate.publishable_key_prefix !== "pk_test_"
  ) {
    issues.push(STRIPE_TEST_ACCEPTANCE_ISSUES.keyPrefixInvalid);
  }
  if (!isSafeOpaqueRef(candidate.account_ref)) {
    issues.push(STRIPE_TEST_ACCEPTANCE_ISSUES.accountRefInvalid);
  }
  if (!isSafeOpaqueRef(candidate.workspace_ref)) {
    issues.push(STRIPE_TEST_ACCEPTANCE_ISSUES.workspaceRefInvalid);
  }

  const threshold = candidate.threshold_micro_usd;
  if (
    !isBoundedInteger(
      threshold,
      STRIPE_TEST_ACCEPTANCE_LIMITS.thresholdMicroUsd.min,
      STRIPE_TEST_ACCEPTANCE_LIMITS.thresholdMicroUsd.max,
    )
  ) {
    issues.push(STRIPE_TEST_ACCEPTANCE_ISSUES.thresholdInvalid);
  }

  const amount = candidate.amount_micro_usd;
  if (
    !isBoundedInteger(
      amount,
      STRIPE_TEST_ACCEPTANCE_LIMITS.amountMicroUsd.min,
      STRIPE_TEST_ACCEPTANCE_LIMITS.amountMicroUsd.max,
    ) ||
    (typeof amount === "number" && amount % 10_000 !== 0)
  ) {
    issues.push(STRIPE_TEST_ACCEPTANCE_ISSUES.amountInvalid);
  }

  const windowStartsAt = parseUtcTimestamp(candidate.window_starts_at);
  const windowEndsAt = parseUtcTimestamp(candidate.window_ends_at);
  const now = parseUtcTimestamp(candidate.now);
  if (
    windowStartsAt === null ||
    windowEndsAt === null ||
    now === null ||
    windowStartsAt >= windowEndsAt ||
    windowEndsAt - windowStartsAt > STRIPE_TEST_ACCEPTANCE_LIMITS.maxWindowMilliseconds ||
    now < windowStartsAt ||
    now > windowEndsAt
  ) {
    issues.push(STRIPE_TEST_ACCEPTANCE_ISSUES.windowInvalid);
  }
  if (!isSafeActor(candidate.operator)) {
    issues.push(STRIPE_TEST_ACCEPTANCE_ISSUES.operatorInvalid);
  }
  if (!isSafeActor(candidate.rollback_owner)) {
    issues.push(STRIPE_TEST_ACCEPTANCE_ISSUES.rollbackOwnerInvalid);
  }

  if (issues.length > 0) return rejected(issues);

  const window = Object.freeze({
    starts_at: candidate.window_starts_at as string,
    ends_at: candidate.window_ends_at as string,
    evaluated_at: candidate.now as string,
  });
  const scope: StripeTestAcceptanceScope = Object.freeze({
    schema: STRIPE_TEST_ACCEPTANCE_SCOPE_SCHEMA,
    simulated: true,
    environment: "test",
    credential_mode: "test-prefix-markers-only",
    account_ref: "[redacted-account]",
    workspace_ref: "[redacted-workspace]",
    threshold_micro_usd: threshold as number,
    amount_micro_usd: amount as number,
    window,
    operator: "[redacted-operator]",
    rollback_owner: "[redacted-rollback-owner]",
  });

  return Object.freeze({
    accepted: true,
    issues: Object.freeze([] as const),
    scope,
  });
}
