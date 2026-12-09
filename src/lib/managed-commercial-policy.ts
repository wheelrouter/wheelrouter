type Environment = Readonly<Record<string, string | undefined>>;

export type ManagedCommercialPolicyBinding = {
  billingEnvironment: "test" | "live";
  managedEnvironment: "test" | "live";
  managedInstanceId: string;
};

export const MANAGED_COMMERCIAL_POLICY_VERSION =
  "wheelrouter.managed-commercial-policy.v1" as const;

export const MANAGED_COMMERCIAL_PAYMENT_METHODS = [
  "apple_pay",
  "card",
  "cash_app_pay",
  "crypto",
  "google_pay",
  "link",
  "us_bank_account",
] as const;

export type ManagedCommercialPaymentMethod =
  (typeof MANAGED_COMMERCIAL_PAYMENT_METHODS)[number];

export type ManagedCommercialPolicy = {
  version: typeof MANAGED_COMMERCIAL_POLICY_VERSION;
  billingEnvironment: "test" | "live";
  managed: {
    environment: "test" | "live";
    instanceId: string;
  };
  tier: string;
  pricing: {
    kind: "platform_fee" | "markup";
    basisPoints: number;
  };
  credits: {
    currency: "USD";
    ledgerUnit: "micro-usd";
    microUsdPerUsd: 1_000_000;
    cashIncrementMicroUsd: 10_000;
    redemption: "not-redeemable" | "original-payment-method-only";
  };
  paymentMethods: ManagedCommercialPaymentMethod[];
  tax: {
    handling: "merchant-calculated" | "prices-tax-inclusive" | "stripe-tax";
    declarationRef: string;
  };
};

export type ManagedCommercialPolicyConfig =
  | { enabled: false }
  | { enabled: true; policy: ManagedCommercialPolicy };

const POLICY_KEYS = [
  "billingEnvironment",
  "credits",
  "managed",
  "paymentMethods",
  "pricing",
  "tax",
  "tier",
  "version",
] as const;
const MANAGED_KEYS = ["environment", "instanceId"] as const;
const PRICING_KEYS = ["basisPoints", "kind"] as const;
const CREDIT_KEYS = [
  "cashIncrementMicroUsd",
  "currency",
  "ledgerUnit",
  "microUsdPerUsd",
  "redemption",
] as const;
const TAX_KEYS = ["declarationRef", "handling"] as const;
const PLACEHOLDER =
  /(?:change-?me|example|fixme|pending|placeholder|replace-with|todo|tbd)/i;
const SAFE_REFERENCE = /^[a-zA-Z0-9][a-zA-Z0-9._:/-]{7,199}$/;
const SAFE_TIER = /^[a-z][a-z0-9_-]{1,63}$/;
const MAX_POLICY_BYTES = 16_384;

/**
 * Validates the commercial agreement that sits in front of managed credit
 * sales. This function intentionally performs no discovery or I/O: operators
 * must supply one complete, environment-bound policy or the gate stays shut.
 */
export function readManagedCommercialPolicyConfig(
  binding: ManagedCommercialPolicyBinding,
  environment: Environment = process.env,
): ManagedCommercialPolicyConfig {
  const enabled = readBoolean(
    environment.MANAGED_COMMERCIAL_POLICY_ENABLED,
    "MANAGED_COMMERCIAL_POLICY_ENABLED",
  );
  if (!enabled) return { enabled: false };

  assertBinding(binding);
  const raw = environment.MANAGED_COMMERCIAL_POLICY_JSON?.trim() ?? "";
  if (!raw || new TextEncoder().encode(raw).byteLength > MAX_POLICY_BYTES) {
    throw new Error(
      "MANAGED_COMMERCIAL_POLICY_JSON must contain a bounded commercial policy",
    );
  }

  let candidate: unknown;
  try {
    candidate = JSON.parse(raw);
  } catch {
    throw new Error("MANAGED_COMMERCIAL_POLICY_JSON must be valid JSON");
  }

  const policy = parsePolicy(candidate);
  if (
    policy.billingEnvironment !== binding.billingEnvironment ||
    policy.managed.environment !== binding.managedEnvironment ||
    policy.managed.instanceId !== binding.managedInstanceId
  ) {
    throw new Error(
      "managed commercial policy must match the billing environment and managed target",
    );
  }
  if (policy.billingEnvironment !== policy.managed.environment) {
    throw new Error(
      "managed commercial policy billing and managed environments must match",
    );
  }

  return { enabled: true, policy };
}

function parsePolicy(value: unknown): ManagedCommercialPolicy {
  const policy = readObject(value, "managed commercial policy");
  assertExactKeys(policy, POLICY_KEYS, "managed commercial policy");
  if (policy.version !== MANAGED_COMMERCIAL_POLICY_VERSION) {
    throw new Error("managed commercial policy version is unsupported");
  }
  if (
    policy.billingEnvironment !== "test" &&
    policy.billingEnvironment !== "live"
  ) {
    throw new Error(
      "managed commercial billing environment must be test or live",
    );
  }

  const managed = readObject(policy.managed, "managed commercial target");
  assertExactKeys(managed, MANAGED_KEYS, "managed commercial target");
  if (managed.environment !== "test" && managed.environment !== "live") {
    throw new Error(
      "managed commercial target environment must be test or live",
    );
  }
  const instanceId = readSafeIdentifier(
    managed.instanceId,
    "managed commercial target instance",
  );

  if (
    typeof policy.tier !== "string" ||
    !SAFE_TIER.test(policy.tier) ||
    PLACEHOLDER.test(policy.tier)
  ) {
    throw new Error("managed commercial policy tier must be explicit");
  }

  const pricing = readObject(policy.pricing, "managed commercial pricing");
  assertExactKeys(pricing, PRICING_KEYS, "managed commercial pricing");
  if (pricing.kind !== "platform_fee" && pricing.kind !== "markup") {
    throw new Error(
      "managed commercial pricing must select platform_fee or markup",
    );
  }
  const basisPoints = readBasisPoints(pricing.basisPoints);

  const credits = readObject(policy.credits, "managed commercial credits");
  assertExactKeys(credits, CREDIT_KEYS, "managed commercial credits");
  if (
    credits.currency !== "USD" ||
    credits.ledgerUnit !== "micro-usd" ||
    credits.microUsdPerUsd !== 1_000_000 ||
    credits.cashIncrementMicroUsd !== 10_000 ||
    (credits.redemption !== "not-redeemable" &&
      credits.redemption !== "original-payment-method-only")
  ) {
    throw new Error(
      "managed commercial credit-to-cash rule must use USD micro-USD accounting and cent increments",
    );
  }

  const paymentMethods = parsePaymentMethods(policy.paymentMethods);
  const tax = readObject(policy.tax, "managed commercial tax policy");
  assertExactKeys(tax, TAX_KEYS, "managed commercial tax policy");
  if (
    tax.handling !== "merchant-calculated" &&
    tax.handling !== "prices-tax-inclusive" &&
    tax.handling !== "stripe-tax"
  ) {
    throw new Error("managed commercial tax handling must be explicit");
  }
  const declarationRef = readReference(
    tax.declarationRef,
    "managed commercial tax declaration",
  );

  return {
    version: MANAGED_COMMERCIAL_POLICY_VERSION,
    billingEnvironment: policy.billingEnvironment,
    managed: {
      environment: managed.environment,
      instanceId,
    },
    tier: policy.tier,
    pricing: {
      kind: pricing.kind,
      basisPoints,
    },
    credits: {
      currency: "USD",
      ledgerUnit: "micro-usd",
      microUsdPerUsd: 1_000_000,
      cashIncrementMicroUsd: 10_000,
      redemption: credits.redemption,
    },
    paymentMethods,
    tax: { handling: tax.handling, declarationRef },
  };
}

function parsePaymentMethods(value: unknown): ManagedCommercialPaymentMethod[] {
  if (!Array.isArray(value) || value.length === 0) {
    throw new Error("managed commercial payment methods must not be empty");
  }
  const supported = new Set<string>(MANAGED_COMMERCIAL_PAYMENT_METHODS);
  const methods: ManagedCommercialPaymentMethod[] = [];
  for (const method of value) {
    if (!isPaymentMethod(method, supported)) {
      throw new Error("managed commercial payment method is unsupported");
    }
    if (methods.includes(method)) {
      throw new Error("managed commercial payment methods must be unique");
    }
    methods.push(method);
  }
  return methods;
}

function isPaymentMethod(
  value: unknown,
  supported: ReadonlySet<string>,
): value is ManagedCommercialPaymentMethod {
  return typeof value === "string" && supported.has(value);
}

function readBasisPoints(value: unknown) {
  if (
    typeof value !== "number" ||
    !Number.isSafeInteger(value) ||
    value < 0 ||
    value > 10_000
  ) {
    throw new Error(
      "managed commercial pricing basisPoints must be from 0 through 10000",
    );
  }
  return value;
}

function assertBinding(binding: ManagedCommercialPolicyBinding) {
  if (
    binding.billingEnvironment !== "test" &&
    binding.billingEnvironment !== "live"
  ) {
    throw new Error("managed commercial billing binding is invalid");
  }
  if (
    binding.managedEnvironment !== "test" &&
    binding.managedEnvironment !== "live"
  ) {
    throw new Error("managed commercial environment binding is invalid");
  }
  readSafeIdentifier(
    binding.managedInstanceId,
    "managed commercial instance binding",
  );
}

function readBoolean(value: string | undefined, name: string) {
  const normalized = value?.trim().toLowerCase();
  if (normalized === undefined || normalized === "" || normalized === "false") {
    return false;
  }
  if (normalized === "true") return true;
  throw new Error(`${name} must be true or false`);
}

function readObject(value: unknown, label: string): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error(`${label} must be an object`);
  }
  return value as Record<string, unknown>;
}

function assertExactKeys(
  value: Record<string, unknown>,
  expected: readonly string[],
  label: string,
) {
  const actual = Object.keys(value).sort();
  const required = [...expected].sort();
  if (
    actual.length !== required.length ||
    actual.some((key, index) => key !== required[index])
  ) {
    throw new Error(`${label} fields must match the versioned schema exactly`);
  }
}

function readSafeIdentifier(value: unknown, label: string) {
  if (
    typeof value !== "string" ||
    !/^[a-zA-Z0-9_-]{3,100}$/.test(value) ||
    PLACEHOLDER.test(value)
  ) {
    throw new Error(`${label} is invalid`);
  }
  return value;
}

function readReference(value: unknown, label: string) {
  if (
    typeof value !== "string" ||
    !SAFE_REFERENCE.test(value) ||
    PLACEHOLDER.test(value) ||
    /[\r\n]/.test(value)
  ) {
    throw new Error(`${label} must reference an approved declaration`);
  }
  return value;
}
