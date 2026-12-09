import { types as nodeUtilTypes } from "node:util";

const MAX_OBJECT_PROPERTIES = 32;
const MAX_PROPERTY_KEY_LENGTH = 128;
const MAX_PROVIDERS = 32;
const MAX_STEPS = 8;
const MAX_ACTIVE_API_KEYS = 10_000;
const MAX_IDENTIFIER_LENGTH = 200;
const MAX_MODEL_NAME_LENGTH = 200;
const SAFE_IDENTIFIER_PATTERN = /^[a-zA-Z0-9][a-zA-Z0-9._:/-]*$/;

const STEP_CONTRACTS = [
  {
    blockedCode: null,
    href: "/dashboard",
    key: "account_workspace",
  },
  { blockedCode: "credits_empty", href: "/billing", key: "credits" },
  {
    blockedCode: "api_key_missing",
    href: "/dashboard#api-key-create",
    key: "api_key",
  },
  {
    blockedCode: "provider_runtime_not_configured",
    href: "/providers",
    key: "provider_runtime",
  },
  {
    blockedCode: "recommended_model_unavailable",
    href: "/models",
    key: "recommended_model",
  },
] as const;

type GatewayCliOnboardingStepKey = (typeof STEP_CONTRACTS)[number]["key"];
type GatewayCliOnboardingBlocker = Exclude<
  (typeof STEP_CONTRACTS)[number]["blockedCode"],
  null
>;

export type GatewayCliOnboardingReadinessResponse = Readonly<{
  api_keys: Readonly<{
    active_count: number;
    has_active_key: boolean;
  }>;
  credits: Readonly<{
    balance_micro_usd: number;
    has_positive_balance: boolean;
  }>;
  next_best_action: Readonly<{
    code: GatewayCliOnboardingBlocker | "run_playground";
    href: string;
  }>;
  provider_runtime: Readonly<{
    configured_providers: readonly string[];
    missing_providers: readonly string[];
    recommended_provider: string | null;
    total_configured: number;
    total_supported: number;
  }>;
  recommended_model: Readonly<{
    id: string;
    name: string;
    provider: string;
  }> | null;
  status: "blocked" | "ready";
  steps: ReadonlyArray<
    Readonly<{
      blocker_code: GatewayCliOnboardingBlocker | null;
      key: GatewayCliOnboardingStepKey;
      ready: boolean;
    }>
  >;
}>;

export function buildGatewayCliOnboardingReadinessPath(): "/api/onboarding/readiness" {
  return "/api/onboarding/readiness";
}

export function parseGatewayCliOnboardingReadinessResponse(
  input: unknown,
): GatewayCliOnboardingReadinessResponse {
  const envelope = readPlainObject(input);
  if (readValue(envelope, "object") !== "personal_user_onboarding_readiness") {
    invalidResponse();
  }

  const apiKeys = readApiKeys(readValue(envelope, "api_keys"));
  const credits = readCredits(readValue(envelope, "credits"));
  const providerRuntime = readProviderRuntime(
    readValue(envelope, "provider_runtime"),
  );
  const recommendedModel = readRecommendedModel(
    readValue(envelope, "recommended_model"),
  );
  const steps = readSteps(readValue(envelope, "steps"));
  const status = readEnum(readValue(envelope, "status"), ["blocked", "ready"]);
  const nextBestAction = readNextBestAction(
    readValue(envelope, "next_best_action"),
  );

  validateConsistency({
    apiKeys,
    credits,
    nextBestAction,
    providerRuntime,
    recommendedModel,
    status,
    steps,
  });

  return Object.freeze({
    api_keys: apiKeys,
    credits,
    next_best_action: nextBestAction,
    provider_runtime: providerRuntime,
    recommended_model: recommendedModel,
    status,
    steps,
  });
}

function readApiKeys(
  input: unknown,
): GatewayCliOnboardingReadinessResponse["api_keys"] {
  const value = readPlainObject(input);
  return Object.freeze({
    active_count: readBoundedCount(
      readValue(value, "active_count"),
      MAX_ACTIVE_API_KEYS,
    ),
    has_active_key: readBoolean(readValue(value, "has_active_key")),
  });
}

function readCredits(
  input: unknown,
): GatewayCliOnboardingReadinessResponse["credits"] {
  const value = readPlainObject(input);
  return Object.freeze({
    balance_micro_usd: readNonnegativeSafeInteger(
      readValue(value, "balance_micro_usd"),
    ),
    has_positive_balance: readBoolean(
      readValue(value, "has_positive_balance"),
    ),
  });
}

function readProviderRuntime(
  input: unknown,
): GatewayCliOnboardingReadinessResponse["provider_runtime"] {
  const value = readPlainObject(input);
  const configuredProviders = readIdentifierArray(
    readValue(value, "configured_providers"),
    MAX_PROVIDERS,
  );
  const missingProviders = readIdentifierArray(
    readValue(value, "missing_providers"),
    MAX_PROVIDERS,
  );
  const recommendedProvider = readNullableIdentifier(
    readValue(value, "recommended_provider"),
  );
  const totalConfigured = readNonnegativeSafeInteger(
    readValue(value, "total_configured"),
  );
  const totalSupported = readNonnegativeSafeInteger(
    readValue(value, "total_supported"),
  );

  if (
    totalConfigured !== configuredProviders.length ||
    totalSupported !== configuredProviders.length + missingProviders.length ||
    totalSupported > MAX_PROVIDERS ||
    new Set(configuredProviders).size !== configuredProviders.length ||
    new Set(missingProviders).size !== missingProviders.length ||
    configuredProviders.some((provider) => missingProviders.includes(provider)) ||
    recommendedProvider !== (configuredProviders[0] ?? null)
  ) {
    invalidResponse();
  }

  return Object.freeze({
    configured_providers: configuredProviders,
    missing_providers: missingProviders,
    recommended_provider: recommendedProvider,
    total_configured: totalConfigured,
    total_supported: totalSupported,
  });
}

function readRecommendedModel(
  input: unknown,
): GatewayCliOnboardingReadinessResponse["recommended_model"] {
  if (input === null) return null;
  const value = readPlainObject(input);
  return Object.freeze({
    id: readIdentifier(readValue(value, "id")),
    name: readText(readValue(value, "name"), MAX_MODEL_NAME_LENGTH),
    provider: readIdentifier(readValue(value, "provider")),
  });
}

function readNextBestAction(
  input: unknown,
): GatewayCliOnboardingReadinessResponse["next_best_action"] {
  const value = readPlainObject(input);
  return Object.freeze({
    code: readEnum(readValue(value, "code"), [
      "credits_empty",
      "api_key_missing",
      "provider_runtime_not_configured",
      "recommended_model_unavailable",
      "run_playground",
    ]),
    href: readEnum(readValue(value, "href"), [
      "/billing",
      "/dashboard#api-key-create",
      "/providers",
      "/models",
      "/playground",
    ]),
  });
}

function readSteps(
  input: unknown,
): GatewayCliOnboardingReadinessResponse["steps"] {
  return readArray(input, MAX_STEPS, (item, index) => {
    const contract = STEP_CONTRACTS[index];
    if (!contract) invalidResponse();
    const value = readPlainObject(item);
    const key = readEnum(readValue(value, "key"), [contract.key]);
    const ready = readBoolean(readValue(value, "ready"));
    const blockerCode = readNullableEnum(readValue(value, "blocker_code"), [
      "credits_empty",
      "api_key_missing",
      "provider_runtime_not_configured",
      "recommended_model_unavailable",
    ]);

    if (
      (ready && blockerCode !== null) ||
      (!ready && blockerCode !== contract.blockedCode)
    ) {
      invalidResponse();
    }
    return Object.freeze({ blocker_code: blockerCode, key, ready });
  });
}

function validateConsistency(input: {
  apiKeys: GatewayCliOnboardingReadinessResponse["api_keys"];
  credits: GatewayCliOnboardingReadinessResponse["credits"];
  nextBestAction: GatewayCliOnboardingReadinessResponse["next_best_action"];
  providerRuntime: GatewayCliOnboardingReadinessResponse["provider_runtime"];
  recommendedModel: GatewayCliOnboardingReadinessResponse["recommended_model"];
  status: GatewayCliOnboardingReadinessResponse["status"];
  steps: GatewayCliOnboardingReadinessResponse["steps"];
}): void {
  if (input.steps.length !== STEP_CONTRACTS.length) invalidResponse();

  const expectedReady = [
    true,
    input.credits.has_positive_balance,
    input.apiKeys.has_active_key,
    input.providerRuntime.total_configured > 0,
    input.recommendedModel !== null,
  ];
  if (
    input.apiKeys.has_active_key !== (input.apiKeys.active_count > 0) ||
    input.credits.has_positive_balance !==
      (input.credits.balance_micro_usd > 0) ||
    input.steps.some((step, index) => step.ready !== expectedReady[index]) ||
    (input.recommendedModel !== null &&
      !input.providerRuntime.configured_providers.includes(
        input.recommendedModel.provider,
      ))
  ) {
    invalidResponse();
  }

  const blockedStepIndex = input.steps.findIndex((step) => !step.ready);
  const allReady = blockedStepIndex === -1;
  const expectedAction = allReady
    ? { code: "run_playground", href: "/playground" }
    : {
        code: input.steps[blockedStepIndex]?.blocker_code,
        href: STEP_CONTRACTS[blockedStepIndex]?.href,
      };
  if (
    input.status !== (allReady ? "ready" : "blocked") ||
    input.nextBestAction.code !== expectedAction.code ||
    input.nextBestAction.href !== expectedAction.href
  ) {
    invalidResponse();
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
    rejectAccessorsAndSymbols(value);
    const descriptors = Object.getOwnPropertyDescriptors(value);
    if (Object.keys(descriptors).length > MAX_OBJECT_PROPERTIES) {
      invalidResponse();
    }
    return descriptors;
  } catch {
    return invalidResponse();
  }
}

function readArray<T>(
  value: unknown,
  maximumLength: number,
  parseItem: (item: unknown, index: number) => T,
): ReadonlyArray<T> {
  if (!Array.isArray(value) || nodeUtilTypes.isProxy(value)) invalidResponse();

  try {
    if (Object.getPrototypeOf(value) !== Array.prototype) invalidResponse();
    rejectAccessorsAndSymbols(value);
    const descriptors = Object.getOwnPropertyDescriptors(value);
    const lengthDescriptor = Object.getOwnPropertyDescriptor(value, "length");
    const length =
      lengthDescriptor && "value" in lengthDescriptor
        ? lengthDescriptor.value
        : undefined;
    if (
      typeof length !== "number" ||
      !Number.isSafeInteger(length) ||
      length < 0 ||
      length > maximumLength ||
      Reflect.ownKeys(value).length !== length + 1
    ) {
      invalidResponse();
    }

    const output: T[] = [];
    for (let index = 0; index < length; index += 1) {
      const descriptor = descriptors[index];
      if (!descriptor || !("value" in descriptor)) invalidResponse();
      output.push(parseItem(descriptor.value, index));
    }
    return Object.freeze(output);
  } catch {
    return invalidResponse();
  }
}

function rejectAccessorsAndSymbols(value: object): void {
  for (const key of Reflect.ownKeys(value)) {
    if (typeof key !== "string" || key.length > MAX_PROPERTY_KEY_LENGTH) {
      invalidResponse();
    }
    const descriptor = Object.getOwnPropertyDescriptor(value, key);
    if (!descriptor || "get" in descriptor || "set" in descriptor) {
      invalidResponse();
    }
  }
}

function readValue(descriptors: PropertyDescriptorMap, key: string): unknown {
  const descriptor = descriptors[key];
  if (!descriptor || !("value" in descriptor)) invalidResponse();
  return descriptor.value;
}

function readIdentifierArray(
  value: unknown,
  maximumLength: number,
): readonly string[] {
  return readArray(value, maximumLength, (item) => readIdentifier(item));
}

function readIdentifier(value: unknown): string {
  const identifier = readText(value, MAX_IDENTIFIER_LENGTH);
  if (!SAFE_IDENTIFIER_PATTERN.test(identifier)) invalidResponse();
  return identifier;
}

function readNullableIdentifier(value: unknown): string | null {
  return value === null ? null : readIdentifier(value);
}

function readText(value: unknown, maximumLength: number): string {
  if (
    typeof value !== "string" ||
    value.length === 0 ||
    value.length > maximumLength ||
    /[\u0000-\u001f\u007f]/.test(value)
  ) {
    invalidResponse();
  }
  return value;
}

function readNonnegativeSafeInteger(value: unknown): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0) {
    invalidResponse();
  }
  return value;
}

function readBoundedCount(value: unknown, maximum: number): number {
  const count = readNonnegativeSafeInteger(value);
  if (count > maximum) invalidResponse();
  return count;
}

function readBoolean(value: unknown): boolean {
  if (typeof value !== "boolean") invalidResponse();
  return value;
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

function invalidResponse(): never {
  throw new TypeError("Invalid onboarding readiness response");
}
