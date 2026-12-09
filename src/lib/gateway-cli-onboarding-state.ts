import { types as nodeUtilTypes } from "node:util";

const MAX_ACTIVE_KEYS = 1_000_000;
const MAX_PROVIDERS = 10;
const MAX_STEPS = 5;
const MAX_TIMESTAMP_LENGTH = 64;
const MAX_TOKEN_LENGTH = 80;
const TOKEN_PATTERN = /^[a-z][a-z0-9_]*$/;
const RFC3339_TIMESTAMP =
  /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/;

const PROVIDERS = [
  "anthropic",
  "deepseek",
  "gemini",
  "groq",
  "mistral",
  "moonshotai",
  "openai",
  "openrouter",
  "together",
  "xai",
] as const;

const STEP_CONTRACT = {
  account_workspace: { blocker: null, href: "/dashboard" },
  credits: { blocker: "credits_empty", href: "/billing" },
  api_key: { blocker: "api_key_missing", href: "/dashboard#api-key-create" },
  provider_runtime: {
    blocker: "provider_runtime_not_configured",
    href: "/providers",
  },
  recommended_model: {
    blocker: "recommended_model_unavailable",
    href: "/models",
  },
} as const;

type Provider = (typeof PROVIDERS)[number];
type StepKey = keyof typeof STEP_CONTRACT;

export type GatewayCliOnboardingStep = Readonly<{
  blocker_code: string | null;
  key: StepKey;
  ready: boolean;
}>;

export type GatewayCliOnboardingStateResponse = Readonly<{
  accountType: "individual" | "organization" | null;
  completedAt: string | null;
  currentStep: 1 | 2 | 3 | 4 | 5;
  object: "user_onboarding_state";
  paymentMethodConfigured: boolean;
  readiness: Readonly<{
    api_keys: Readonly<{
      active_count: number;
      has_active_key: boolean;
    }>;
    credits: Readonly<{
      balance_micro_usd: number;
      has_positive_balance: boolean;
    }>;
    next_best_action: Readonly<{
      code: string;
      href: string;
    }>;
    object: "personal_user_onboarding_readiness";
    provider_runtime: Readonly<{
      configured_providers: ReadonlyArray<Provider>;
      recommended_provider: Provider | null;
      total_configured: number;
      total_supported: number;
    }>;
    status: "blocked" | "ready";
    steps: ReadonlyArray<GatewayCliOnboardingStep>;
  }>;
}>;

export function buildGatewayCliOnboardingStatePath(): "/api/onboarding/state" {
  return "/api/onboarding/state";
}

export function parseGatewayCliOnboardingStateResponse(
  input: unknown,
): GatewayCliOnboardingStateResponse {
  const envelope = readPlainObject(input);
  if (readValue(envelope, "object") !== "user_onboarding_state") {
    invalidResponse();
  }

  const currentStep = readWizardStep(readValue(envelope, "currentStep"));
  const completedAt = readNullableTimestamp(
    readValue(envelope, "completedAt"),
  );
  if (completedAt !== null && currentStep !== 5) invalidResponse();

  const readiness = readPlainObject(readValue(envelope, "readiness"));
  if (
    readValue(readiness, "object") !== "personal_user_onboarding_readiness"
  ) {
    invalidResponse();
  }

  const apiKeys = readPlainObject(readValue(readiness, "api_keys"));
  const activeCount = readBoundedInteger(
    readValue(apiKeys, "active_count"),
    0,
    MAX_ACTIVE_KEYS,
  );
  const hasActiveKey = readBoolean(readValue(apiKeys, "has_active_key"));
  if (hasActiveKey !== (activeCount > 0)) invalidResponse();

  const credits = readPlainObject(readValue(readiness, "credits"));
  const balance = readBoundedInteger(
    readValue(credits, "balance_micro_usd"),
    0,
    Number.MAX_SAFE_INTEGER,
  );
  const hasPositiveBalance = readBoolean(
    readValue(credits, "has_positive_balance"),
  );
  if (hasPositiveBalance !== (balance > 0)) invalidResponse();

  const providerRuntime = parseProviderRuntime(
    readValue(readiness, "provider_runtime"),
  );
  const steps = parseSteps(readValue(readiness, "steps"));
  assertStepConsistency(steps, {
    hasActiveKey,
    hasPositiveBalance,
    hasProvider: providerRuntime.total_configured > 0,
  });

  const status = readReadinessStatus(readValue(readiness, "status"));
  if ((status === "ready") !== steps.every((step) => step.ready)) {
    invalidResponse();
  }

  const nextBestAction = parseNextBestAction(
    readValue(readiness, "next_best_action"),
    steps,
  );

  return Object.freeze({
    accountType: readAccountType(readValue(envelope, "accountType")),
    completedAt,
    currentStep,
    object: "user_onboarding_state" as const,
    paymentMethodConfigured: readBoolean(
      readValue(envelope, "paymentMethodConfigured"),
    ),
    readiness: Object.freeze({
      api_keys: Object.freeze({
        active_count: activeCount,
        has_active_key: hasActiveKey,
      }),
      credits: Object.freeze({
        balance_micro_usd: balance,
        has_positive_balance: hasPositiveBalance,
      }),
      next_best_action: nextBestAction,
      object: "personal_user_onboarding_readiness" as const,
      provider_runtime: providerRuntime,
      status,
      steps,
    }),
  });
}

function parseProviderRuntime(
  value: unknown,
): GatewayCliOnboardingStateResponse["readiness"]["provider_runtime"] {
  const runtime = readPlainObject(value);
  const configuredProviders = readProviderArray(
    readValue(runtime, "configured_providers"),
  );
  const missingProviders = readProviderArray(
    readValue(runtime, "missing_providers"),
  );
  const totalConfigured = readBoundedInteger(
    readValue(runtime, "total_configured"),
    0,
    MAX_PROVIDERS,
  );
  const totalSupported = readBoundedInteger(
    readValue(runtime, "total_supported"),
    0,
    MAX_PROVIDERS,
  );
  const recommendedProvider = readNullableProvider(
    readValue(runtime, "recommended_provider"),
  );

  const configuredSet = new Set(configuredProviders);
  if (
    totalConfigured !== configuredProviders.length ||
    totalSupported !== configuredProviders.length + missingProviders.length ||
    totalSupported !== PROVIDERS.length ||
    missingProviders.some((provider) => configuredSet.has(provider)) ||
    !PROVIDERS.every(
      (provider) =>
        configuredSet.has(provider) || missingProviders.includes(provider),
    ) ||
    (recommendedProvider === null) !== (configuredProviders.length === 0) ||
    (recommendedProvider !== null &&
      recommendedProvider !== configuredProviders[0])
  ) {
    invalidResponse();
  }

  return Object.freeze({
    configured_providers: configuredProviders,
    recommended_provider: recommendedProvider,
    total_configured: totalConfigured,
    total_supported: totalSupported,
  });
}

function parseSteps(value: unknown): ReadonlyArray<GatewayCliOnboardingStep> {
  const steps = readArray(value, MAX_STEPS, (item) => {
    const step = readPlainObject(item);
    const key = readStepKey(readValue(step, "key"));
    const ready = readBoolean(readValue(step, "ready"));
    const blocker = readNullableToken(readValue(step, "blocker_code"));
    const expectedBlocker = STEP_CONTRACT[key].blocker;
    if (blocker !== (ready ? null : expectedBlocker)) invalidResponse();
    return Object.freeze({ blocker_code: blocker, key, ready });
  });

  if (
    steps.length !== MAX_STEPS ||
    steps.some((step, index) => step.key !== Object.keys(STEP_CONTRACT)[index])
  ) {
    invalidResponse();
  }
  return steps;
}

function assertStepConsistency(
  steps: ReadonlyArray<GatewayCliOnboardingStep>,
  facts: {
    hasActiveKey: boolean;
    hasPositiveBalance: boolean;
    hasProvider: boolean;
  },
): void {
  const byKey = new Map(steps.map((step) => [step.key, step]));
  if (
    byKey.get("account_workspace")?.ready !== true ||
    byKey.get("credits")?.ready !== facts.hasPositiveBalance ||
    byKey.get("api_key")?.ready !== facts.hasActiveKey ||
    byKey.get("provider_runtime")?.ready !== facts.hasProvider
  ) {
    invalidResponse();
  }
}

function parseNextBestAction(
  value: unknown,
  steps: ReadonlyArray<GatewayCliOnboardingStep>,
): GatewayCliOnboardingStateResponse["readiness"]["next_best_action"] {
  const action = readPlainObject(value);
  const code = readToken(readValue(action, "code"));
  const href = readInternalHref(readValue(action, "href"));
  const blocked = steps.find((step) => !step.ready);
  const expectedCode = blocked?.blocker_code ?? "run_playground";
  const expectedHref = blocked ? STEP_CONTRACT[blocked.key].href : "/playground";
  if (code !== expectedCode || href !== expectedHref) invalidResponse();
  return Object.freeze({ code, href });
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
    rejectAccessors(value);
    return Object.getOwnPropertyDescriptors(value);
  } catch {
    return invalidResponse();
  }
}

function readArray<T>(
  value: unknown,
  maximumLength: number,
  parseItem: (item: unknown) => T,
): ReadonlyArray<T> {
  if (!Array.isArray(value) || nodeUtilTypes.isProxy(value)) invalidResponse();
  try {
    rejectAccessors(value);
    const lengthDescriptor = Object.getOwnPropertyDescriptor(value, "length");
    const length = lengthDescriptor?.value;
    if (
      typeof length !== "number" ||
      !Number.isSafeInteger(length) ||
      length < 0 ||
      length > maximumLength
    ) {
      invalidResponse();
    }
    const output: T[] = [];
    for (let index = 0; index < length; index += 1) {
      const descriptor = Object.getOwnPropertyDescriptor(value, String(index));
      if (!descriptor || !("value" in descriptor)) invalidResponse();
      output.push(parseItem(descriptor.value));
    }
    return Object.freeze(output);
  } catch {
    return invalidResponse();
  }
}

function rejectAccessors(value: object): void {
  for (const key of Reflect.ownKeys(value)) {
    const descriptor = Object.getOwnPropertyDescriptor(value, key);
    if (!descriptor) invalidResponse();
    if ("get" in descriptor || "set" in descriptor) invalidResponse();
  }
}

function readValue(descriptors: PropertyDescriptorMap, key: string): unknown {
  const descriptor = descriptors[key];
  if (!descriptor || !("value" in descriptor)) invalidResponse();
  return descriptor.value;
}

function readProviderArray(value: unknown): ReadonlyArray<Provider> {
  const providers = readArray(value, MAX_PROVIDERS, readProvider);
  if (new Set(providers).size !== providers.length) invalidResponse();
  return providers;
}

function readProvider(value: unknown): Provider {
  if (!PROVIDERS.some((provider) => provider === value)) invalidResponse();
  return value as Provider;
}

function readNullableProvider(value: unknown): Provider | null {
  return value === null ? null : readProvider(value);
}

function readAccountType(
  value: unknown,
): GatewayCliOnboardingStateResponse["accountType"] {
  if (value !== null && value !== "individual" && value !== "organization") {
    invalidResponse();
  }
  return value;
}

function readWizardStep(value: unknown): 1 | 2 | 3 | 4 | 5 {
  if (
    value !== 1 &&
    value !== 2 &&
    value !== 3 &&
    value !== 4 &&
    value !== 5
  ) {
    invalidResponse();
  }
  return value;
}

function readReadinessStatus(value: unknown): "blocked" | "ready" {
  if (value !== "blocked" && value !== "ready") invalidResponse();
  return value;
}

function readStepKey(value: unknown): StepKey {
  if (typeof value !== "string" || !(value in STEP_CONTRACT)) {
    invalidResponse();
  }
  return value as StepKey;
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

function readToken(value: unknown): string {
  if (
    typeof value !== "string" ||
    value.length === 0 ||
    value.length > MAX_TOKEN_LENGTH ||
    !TOKEN_PATTERN.test(value)
  ) {
    invalidResponse();
  }
  return value;
}

function readNullableToken(value: unknown): string | null {
  return value === null ? null : readToken(value);
}

function readInternalHref(value: unknown): string {
  if (
    typeof value !== "string" ||
    value.length === 0 ||
    value.length > 160 ||
    !/^\/[a-z0-9/?#=&._-]*$/i.test(value) ||
    value.startsWith("//")
  ) {
    invalidResponse();
  }
  return value;
}

function readNullableTimestamp(value: unknown): string | null {
  if (value === null) return null;
  if (typeof value !== "string" || value.length > MAX_TIMESTAMP_LENGTH) {
    invalidResponse();
  }
  const match = RFC3339_TIMESTAMP.exec(value);
  if (
    !match ||
    !isValidDateParts(match) ||
    !Number.isFinite(Date.parse(value))
  ) {
    invalidResponse();
  }
  return value;
}

function isValidDateParts(match: RegExpExecArray): boolean {
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const hour = Number(match[4]);
  const minute = Number(match[5]);
  const second = Number(match[6]);
  const leapYear = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const daysInMonth = [
    31,
    leapYear ? 29 : 28,
    31,
    30,
    31,
    30,
    31,
    31,
    30,
    31,
    30,
    31,
  ];
  return (
    year > 0 &&
    month >= 1 &&
    month <= 12 &&
    day >= 1 &&
    day <= daysInMonth[month - 1]! &&
    hour <= 23 &&
    minute <= 59 &&
    second <= 59
  );
}

function invalidResponse(): never {
  throw new TypeError("Invalid onboarding state response");
}
