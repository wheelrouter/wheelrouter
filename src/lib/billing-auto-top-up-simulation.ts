export const BILLING_AUTO_TOP_UP_SIMULATION_SCHEMA =
  "ai_gateway.billing_auto_top_up_simulation.v1" as const;

export const BILLING_AUTO_TOP_UP_SIMULATION_LIMITS = Object.freeze({
  amountMicroUsd: Object.freeze({ min: 1_000_000, max: 1_000_000_000 }),
  thresholdMicroUsd: Object.freeze({ min: 0, max: 10_000_000_000 }),
  maxRequestCount: 100,
} as const);

export type BillingAutoTopUpSimulationInput = Readonly<{
  environment: "test_fixture";
  fixtureAccountRef: string;
  fixtureWorkspaceRef: string;
  fixtureAttemptRef: string;
  previousBalanceMicroUsd: number;
  balanceMicroUsd: number;
  thresholdMicroUsd: number;
  amountMicroUsd: number;
  concurrentRequestCount: number;
  replayRequestCount: number;
  paymentOutcome: "captured";
  creditAttemptOutcomes: readonly ("failed" | "granted")[];
}>;

export type BillingAutoTopUpSimulation = Readonly<{
  schema: typeof BILLING_AUTO_TOP_UP_SIMULATION_SCHEMA;
  stage: "accepted_offline";
  simulated: true;
  environment: "test_fixture";
  stripe_requests: 0;
  database_writes: 0;
  threshold_crossings: 1;
  order_count: 1;
  payment_intent_count: 1;
  ledger_grant_count: 1;
  concurrent_request_count: number;
  replay_request_count: number;
  concurrency_converged: true;
  replay_converged: true;
  captured_then_credit_recovery: boolean;
  final_balance_micro_usd: number;
}>;

const INPUT_FIELDS = Object.freeze([
  "environment",
  "fixtureAccountRef",
  "fixtureWorkspaceRef",
  "fixtureAttemptRef",
  "previousBalanceMicroUsd",
  "balanceMicroUsd",
  "thresholdMicroUsd",
  "amountMicroUsd",
  "concurrentRequestCount",
  "replayRequestCount",
  "paymentOutcome",
  "creditAttemptOutcomes",
] as const);

const FIXTURE_REF = /^fixture:[a-z][a-z0-9-]{7,79}$/;
const REAL_IDENTIFIER =
  /(?:^|[-:])(?:sk|pk|rk)-(?:test|live)|(?:^|[-:])(?:cus|pm|pi|seti|ch|src|card)-|\buser[_-][a-z0-9]|^[0-9a-f]{8}-[0-9a-f-]{27}$/i;

function fail(code: string): never {
  throw new Error(`offline_auto_top_up_simulation:${code}`);
}

function readExactInput(value: unknown): BillingAutoTopUpSimulationInput {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    fail("input_invalid");
  }

  try {
    const prototype = Object.getPrototypeOf(value);
    if (prototype !== Object.prototype && prototype !== null) fail("input_invalid");
    const descriptors = Object.getOwnPropertyDescriptors(value);
    const keys = Reflect.ownKeys(descriptors);
    if (
      keys.length !== INPUT_FIELDS.length ||
      keys.some(key => typeof key !== "string" || !INPUT_FIELDS.includes(key as never))
    ) {
      fail("fields_invalid");
    }

    const input: Record<string, unknown> = Object.create(null);
    for (const field of INPUT_FIELDS) {
      const descriptor = descriptors[field];
      if (!descriptor?.enumerable || !("value" in descriptor)) fail("input_invalid");
      input[field] = descriptor.value;
    }
    return input as BillingAutoTopUpSimulationInput;
  } catch (error) {
    if (error instanceof Error && error.message.startsWith("offline_auto_top_up_simulation:")) {
      throw error;
    }
    fail("input_invalid");
  }
}

function assertFixtureRef(value: unknown): asserts value is string {
  if (
    typeof value !== "string" ||
    value !== value.trim() ||
    !FIXTURE_REF.test(value) ||
    REAL_IDENTIFIER.test(value)
  ) {
    fail("fixture_ref_invalid");
  }
}

function assertIntegerInRange(
  value: unknown,
  min: number,
  max: number,
  code: string,
): asserts value is number {
  if (
    typeof value !== "number" ||
    !Number.isSafeInteger(value) ||
    value < min ||
    value > max
  ) {
    fail(code);
  }
}

function assertMoney(input: BillingAutoTopUpSimulationInput) {
  assertIntegerInRange(
    input.thresholdMicroUsd,
    BILLING_AUTO_TOP_UP_SIMULATION_LIMITS.thresholdMicroUsd.min,
    BILLING_AUTO_TOP_UP_SIMULATION_LIMITS.thresholdMicroUsd.max,
    "threshold_invalid",
  );
  assertIntegerInRange(
    input.amountMicroUsd,
    BILLING_AUTO_TOP_UP_SIMULATION_LIMITS.amountMicroUsd.min,
    BILLING_AUTO_TOP_UP_SIMULATION_LIMITS.amountMicroUsd.max,
    "amount_invalid",
  );
  if (input.amountMicroUsd % 10_000 !== 0) fail("amount_invalid");
  assertIntegerInRange(
    input.previousBalanceMicroUsd,
    0,
    Number.MAX_SAFE_INTEGER,
    "balance_invalid",
  );
  assertIntegerInRange(
    input.balanceMicroUsd,
    0,
    Number.MAX_SAFE_INTEGER,
    "balance_invalid",
  );
  if (
    input.previousBalanceMicroUsd <= input.thresholdMicroUsd ||
    input.balanceMicroUsd > input.thresholdMicroUsd
  ) {
    fail("threshold_crossing_required");
  }
  if (!Number.isSafeInteger(input.balanceMicroUsd + input.amountMicroUsd)) {
    fail("balance_invalid");
  }
}

function assertCreditRecoveryPlan(
  outcomes: BillingAutoTopUpSimulationInput["creditAttemptOutcomes"],
) {
  if (!Array.isArray(outcomes) || outcomes.length < 1 || outcomes.length > 2) {
    fail("credit_recovery_uncertain");
  }
  if (outcomes.some(outcome => outcome !== "failed" && outcome !== "granted")) {
    fail("credit_recovery_uncertain");
  }
  const grants = outcomes.filter(outcome => outcome === "granted").length;
  if (grants !== 1) {
    fail(grants > 1 ? "duplicate_grant" : "credit_recovery_uncertain");
  }
  if (outcomes.length === 2 && outcomes[0] !== "failed") fail("duplicate_grant");
}

function runInMemoryModel(input: BillingAutoTopUpSimulationInput) {
  const orders = new Set<string>();
  const paymentIntents = new Set<string>();
  const ledgerGrants = new Set<string>();
  const orderRef = `${input.fixtureAttemptRef}:order`;
  const paymentIntentRef = `${input.fixtureAttemptRef}:payment-intent`;
  const grantRef = `${input.fixtureAttemptRef}:grant`;

  const convergeAttempt = () => {
    orders.add(orderRef);
    paymentIntents.add(paymentIntentRef);
  };
  for (let index = 0; index < input.concurrentRequestCount; index += 1) {
    convergeAttempt();
  }

  for (const outcome of input.creditAttemptOutcomes) {
    if (outcome === "granted") {
      if (ledgerGrants.has(grantRef)) fail("duplicate_grant");
      ledgerGrants.add(grantRef);
    }
  }

  for (let index = 0; index < input.replayRequestCount; index += 1) {
    convergeAttempt();
    // A replay observes the existing grant; it never creates another one.
    if (!ledgerGrants.has(grantRef)) fail("credit_recovery_uncertain");
  }

  return Object.freeze({
    capturedThenCreditRecovery: input.creditAttemptOutcomes.length === 2,
    ledgerGrantCount: ledgerGrants.size,
    orderCount: orders.size,
    paymentIntentCount: paymentIntents.size,
  });
}

/**
 * Runs a closed, in-memory acceptance model. It creates no executable payment
 * objects and returns counts only, so its output cannot be reused as Stripe
 * acceptance evidence.
 */
export function simulateOffSessionAutoTopUp(
  rawInput: unknown,
): BillingAutoTopUpSimulation {
  const input = readExactInput(rawInput);

  if (input.environment !== "test_fixture") fail("environment_invalid");
  assertFixtureRef(input.fixtureAccountRef);
  assertFixtureRef(input.fixtureWorkspaceRef);
  assertFixtureRef(input.fixtureAttemptRef);
  assertMoney(input);
  assertIntegerInRange(
    input.concurrentRequestCount,
    1,
    BILLING_AUTO_TOP_UP_SIMULATION_LIMITS.maxRequestCount,
    "concurrency_invalid",
  );
  assertIntegerInRange(
    input.replayRequestCount,
    1,
    BILLING_AUTO_TOP_UP_SIMULATION_LIMITS.maxRequestCount,
    "replay_invalid",
  );
  if (input.paymentOutcome !== "captured") fail("payment_state_uncertain");

  assertCreditRecoveryPlan(input.creditAttemptOutcomes);
  const model = runInMemoryModel(input);
  if (
    model.orderCount !== 1 ||
    model.paymentIntentCount !== 1 ||
    model.ledgerGrantCount !== 1
  ) {
    fail("convergence_failed");
  }

  return Object.freeze({
    schema: BILLING_AUTO_TOP_UP_SIMULATION_SCHEMA,
    stage: "accepted_offline",
    simulated: true,
    environment: "test_fixture",
    stripe_requests: 0,
    database_writes: 0,
    threshold_crossings: 1,
    order_count: 1,
    payment_intent_count: 1,
    ledger_grant_count: 1,
    concurrent_request_count: input.concurrentRequestCount,
    replay_request_count: input.replayRequestCount,
    concurrency_converged: true,
    replay_converged: true,
    captured_then_credit_recovery: model.capturedThenCreditRecovery,
    final_balance_micro_usd: input.balanceMicroUsd + input.amountMicroUsd,
  });
}
