import { types as nodeUtilTypes } from "node:util";

const MAX_TIMESTAMP_LENGTH = 32;
const ISO_TIMESTAMP_PATTERN =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;

const BILLING_STATUSES = [
  "active",
  "canceled",
  "incomplete",
  "incomplete_expired",
  "inactive",
  "past_due",
  "paused",
  "trialing",
  "unpaid",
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

type BillingStatus = (typeof BILLING_STATUSES)[number];
type ReadinessCode = (typeof READINESS_CODES)[number];
type ReadinessBlocker = (typeof READINESS_BLOCKERS)[number];

export type GatewayCliBillingStatusResponse = Readonly<{
  billingEnvironment: "live" | "test" | null;
  configured: boolean;
  paymentMethodConfigured: boolean;
  paymentMethodConfiguredAt: string | null;
  readiness: Readonly<{
    actionHref:
      | "/api/billing/checkout"
      | "/api/billing/payment-method/setup"
      | "/api/billing/status";
    blockers: readonly ReadinessBlocker[];
    code: ReadinessCode;
    tone: "ready" | "warning";
  }>;
  status: BillingStatus;
  stripeCheckoutConfigured: boolean;
  stripeCustomerConfigured: boolean;
  stripeSubscriptionConfigured: boolean;
}>;

export function buildGatewayCliBillingStatusPath(): "/api/billing/status" {
  return "/api/billing/status";
}

export function parseGatewayCliBillingStatusResponse(
  input: unknown,
): GatewayCliBillingStatusResponse {
  const envelope = readPlainObject(input);
  const billingEnvironment = readBillingEnvironment(
    readValue(envelope, "billingEnvironment"),
  );
  const configured = readBoolean(readValue(envelope, "configured"));
  const paymentMethodConfigured = readBoolean(
    readValue(envelope, "paymentMethodConfigured"),
  );
  const stripeCheckoutConfigured = readBoolean(
    readValue(envelope, "stripeCheckoutConfigured"),
  );
  const stripeCustomerConfigured = readBoolean(
    readValue(envelope, "stripeCustomerConfigured"),
  );
  const stripeSubscriptionConfigured = readBoolean(
    readValue(envelope, "stripeSubscriptionConfigured"),
  );
  const readiness = readReadiness(readValue(envelope, "readiness"));

  if (
    configured !== stripeCheckoutConfigured ||
    (stripeCheckoutConfigured && billingEnvironment === null) ||
    (!stripeCheckoutConfigured && billingEnvironment !== null) ||
    (paymentMethodConfigured && !stripeCustomerConfigured) ||
    (stripeSubscriptionConfigured && !stripeCustomerConfigured) ||
    !readinessMatchesConfiguration(readiness, {
      paymentMethodConfigured,
      stripeCheckoutConfigured,
      stripeCustomerConfigured,
    })
  ) {
    invalidResponse();
  }

  return Object.freeze({
    billingEnvironment,
    configured,
    paymentMethodConfigured,
    paymentMethodConfiguredAt: readTimestampOrNull(
      readValue(envelope, "paymentMethodConfiguredAt"),
    ),
    readiness,
    status: readEnum(readValue(envelope, "status"), BILLING_STATUSES),
    stripeCheckoutConfigured,
    stripeCustomerConfigured,
    stripeSubscriptionConfigured,
  });
}

function readReadiness(
  input: unknown,
): GatewayCliBillingStatusResponse["readiness"] {
  const value = readPlainObject(input);
  const code = readEnum(readValue(value, "code"), READINESS_CODES);
  const tone = readEnum(readValue(value, "tone"), ["ready", "warning"]);
  const actionHref = readEnum(readValue(value, "actionHref"), [
    "/api/billing/checkout",
    "/api/billing/payment-method/setup",
    "/api/billing/status",
  ]);
  const blockers = readBlockers(readValue(value, "blockers"));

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

  return Object.freeze({
    actionHref,
    blockers: Object.freeze(blockers),
    code,
    tone,
  });
}

function readBlockers(input: unknown): ReadinessBlocker[] {
  if (!Array.isArray(input) || nodeUtilTypes.isProxy(input) || input.length > 3) {
    invalidResponse();
  }

  try {
    const descriptors = Object.getOwnPropertyDescriptors(input);
    for (const descriptor of Object.values(descriptors)) {
      if ("get" in descriptor || "set" in descriptor) invalidResponse();
    }

    const blockers: ReadinessBlocker[] = [];
    for (let index = 0; index < input.length; index += 1) {
      blockers.push(
        readEnum(readValue(descriptors, String(index)), READINESS_BLOCKERS),
      );
    }
    return blockers;
  } catch {
    return invalidResponse();
  }
}

function readinessMatchesConfiguration(
  readiness: GatewayCliBillingStatusResponse["readiness"],
  configuration: {
    paymentMethodConfigured: boolean;
    stripeCheckoutConfigured: boolean;
    stripeCustomerConfigured: boolean;
  },
): boolean {
  const expectedCode = !configuration.stripeCheckoutConfigured
    ? "checkout_not_configured"
    : !configuration.stripeCustomerConfigured
      ? "customer_not_configured"
      : !configuration.paymentMethodConfigured
        ? "payment_method_missing"
        : "ready_for_paid_usage";
  return readiness.code === expectedCode;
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

function readBillingEnvironment(value: unknown): "live" | "test" | null {
  if (value === null || value === "live" || value === "test") return value;
  return invalidResponse();
}

function readTimestampOrNull(value: unknown): string | null {
  if (value === null) return null;
  if (
    typeof value !== "string" ||
    value.length === 0 ||
    value.length > MAX_TIMESTAMP_LENGTH ||
    !ISO_TIMESTAMP_PATTERN.test(value)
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
  throw new TypeError("Invalid billing status response");
}
