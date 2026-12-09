import { types as nodeUtilTypes } from "node:util";

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const ISO_TIMESTAMP_PATTERN =
  /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/;
const CONTROL_CHARACTER_PATTERN = /[\u0000-\u001f\u007f]/;
const MAX_NAME_LENGTH = 200;
const MAX_PLAIN_DATA_DEPTH = 12;
const MAX_PLAIN_DATA_PROPERTIES = 256;
const DESTINATION_TYPES = [
  "arize",
  "braintrust",
  "clickhouse",
  "datadog",
  "grafana",
  "langfuse",
  "langsmith",
  "newrelic",
  "opik",
  "otel-collector",
  "posthog",
  "ramp",
  "s3",
  "sentry",
  "snowflake",
  "weave",
  "webhook",
] as const;
const DELIVERY_ERROR_CODES = [
  "network",
  "rejected",
  "timeout",
  "unknown",
] as const;
const DELIVERY_STATUSES = ["delivered", "failed"] as const;

type DestinationType = (typeof DESTINATION_TYPES)[number];
type DeliveryErrorCode = (typeof DELIVERY_ERROR_CODES)[number];
type DeliveryStatus = (typeof DELIVERY_STATUSES)[number];
type DescriptorMap = Record<string, PropertyDescriptor>;

export type GatewayCliObservabilityDestinationArguments = Readonly<{
  id: string;
}>;

export type GatewayCliObservabilityDestination = Readonly<{
  created_at: string;
  enabled: boolean;
  id: string;
  last_delivery_at: string | null;
  last_delivery_error_code: DeliveryErrorCode | null;
  last_delivery_status: DeliveryStatus | null;
  name: string | null;
  privacy_mode: boolean;
  sampling_rate: number;
  type: DestinationType;
  updated_at: string;
}>;

export type GatewayCliObservabilityDestinationResponse = Readonly<{
  data: GatewayCliObservabilityDestination;
}>;

export class GatewayCliObservabilityDestinationArgumentsError extends Error {
  override readonly name = "GatewayCliObservabilityDestinationArgumentsError";
  readonly code = "invalid_arguments" as const;

  constructor() {
    super("Invalid observability-destination arguments.");
  }
}

export class GatewayCliObservabilityDestinationResponseError extends Error {
  override readonly name = "GatewayCliObservabilityDestinationResponseError";
  readonly code = "invalid_response" as const;

  constructor() {
    super("Invalid observability-destination response.");
  }
}

export function parseGatewayCliObservabilityDestinationArguments(
  tokens: readonly string[],
): GatewayCliObservabilityDestinationArguments {
  const values = readArgumentTokens(tokens);
  if (values[0] !== "--id") invalidArguments();
  return Object.freeze({ id: readUuid(values[1], invalidArguments) });
}

export function buildGatewayCliObservabilityDestinationPath(
  arguments_: GatewayCliObservabilityDestinationArguments,
): string {
  const descriptors = readPlainObject(arguments_, invalidArguments);
  requireExactKeys(descriptors, ["id"], invalidArguments);
  const id = readUuid(
    readValue(descriptors, "id", invalidArguments),
    invalidArguments,
  );
  return `/observability/destinations/${encodeURIComponent(id)}`;
}

export function parseGatewayCliObservabilityDestinationResponse(
  input: unknown,
): GatewayCliObservabilityDestinationResponse {
  assertPlainData(input, 0, new Set<object>());
  const envelope = readPlainObject(input, invalidResponse);
  const destination = readPlainObject(
    readValue(envelope, "data", invalidResponse),
    invalidResponse,
  );
  const lastDeliveryStatus = readNullableEnum(
    readValue(destination, "last_delivery_status", invalidResponse),
    DELIVERY_STATUSES,
  );
  const lastDeliveryErrorCode = readNullableEnum(
    readValue(destination, "last_delivery_error_code", invalidResponse),
    DELIVERY_ERROR_CODES,
  );
  const lastDeliveryAt = readNullableTimestamp(
    readValue(destination, "last_delivery_at", invalidResponse),
  );

  if (
    (lastDeliveryStatus === "delivered" && lastDeliveryErrorCode !== null) ||
    (lastDeliveryStatus === null &&
      (lastDeliveryErrorCode !== null || lastDeliveryAt !== null))
  ) {
    invalidResponse();
  }

  return Object.freeze({
    data: Object.freeze({
      created_at: readTimestamp(
        readValue(destination, "created_at", invalidResponse),
      ),
      enabled: readBoolean(
        readValue(destination, "enabled", invalidResponse),
      ),
      id: readUuid(readValue(destination, "id", invalidResponse), invalidResponse),
      last_delivery_at: lastDeliveryAt,
      last_delivery_error_code: lastDeliveryErrorCode,
      last_delivery_status: lastDeliveryStatus,
      name: readNullableText(
        readValue(destination, "name", invalidResponse),
        MAX_NAME_LENGTH,
      ),
      privacy_mode: readBoolean(
        readValue(destination, "privacy_mode", invalidResponse),
      ),
      sampling_rate: readSamplingRate(
        readValue(destination, "sampling_rate", invalidResponse),
      ),
      type: readEnum(
        readValue(destination, "type", invalidResponse),
        DESTINATION_TYPES,
      ),
      updated_at: readTimestamp(
        readValue(destination, "updated_at", invalidResponse),
      ),
    }),
  });
}

function readArgumentTokens(tokens: readonly string[]): readonly [string, string] {
  if (!Array.isArray(tokens) || nodeUtilTypes.isProxy(tokens)) invalidArguments();

  try {
    const descriptors = Object.getOwnPropertyDescriptors(tokens);
    rejectAccessorsAndSymbols(tokens, invalidArguments);
    if (
      Object.getOwnPropertyDescriptor(tokens, "length")?.value !== 2 ||
      Object.keys(descriptors).length !== 3
    ) {
      invalidArguments();
    }
    const values = [0, 1].map((index) => {
      const descriptor = descriptors[index];
      if (
        !descriptor ||
        !("value" in descriptor) ||
        typeof descriptor.value !== "string"
      ) {
        invalidArguments();
      }
      return descriptor.value;
    });
    return values as [string, string];
  } catch {
    return invalidArguments();
  }
}

function readPlainObject(value: unknown, fail: () => never): DescriptorMap {
  if (
    typeof value !== "object" ||
    value === null ||
    Array.isArray(value) ||
    nodeUtilTypes.isProxy(value)
  ) {
    fail();
  }
  try {
    const prototype = Object.getPrototypeOf(value);
    if (prototype !== Object.prototype && prototype !== null) fail();
    rejectAccessorsAndSymbols(value, fail);
    const descriptors = Object.getOwnPropertyDescriptors(value);
    if (Object.keys(descriptors).length > MAX_PLAIN_DATA_PROPERTIES) fail();
    return descriptors;
  } catch {
    return fail();
  }
}

function rejectAccessorsAndSymbols(value: object, fail: () => never): void {
  for (const key of Reflect.ownKeys(value)) {
    if (typeof key !== "string") fail();
    const descriptor = Object.getOwnPropertyDescriptor(value, key);
    if (!descriptor || "get" in descriptor || "set" in descriptor) fail();
  }
}

function requireExactKeys(
  descriptors: DescriptorMap,
  expected: readonly string[],
  fail: () => never,
): void {
  const keys = Object.keys(descriptors);
  if (
    keys.length !== expected.length ||
    expected.some((key) => !Object.prototype.hasOwnProperty.call(descriptors, key))
  ) {
    fail();
  }
}

function readValue(
  descriptors: DescriptorMap,
  key: string,
  fail: () => never,
): unknown {
  const descriptor = descriptors[key];
  if (!descriptor || !("value" in descriptor)) fail();
  return descriptor.value;
}

function readUuid(value: unknown, fail: () => never): string {
  if (typeof value !== "string" || !UUID_PATTERN.test(value)) fail();
  return value;
}

function readBoolean(value: unknown): boolean {
  if (typeof value !== "boolean") invalidResponse();
  return value;
}

function readSamplingRate(value: unknown): number {
  if (
    typeof value !== "number" ||
    !Number.isFinite(value) ||
    value < 0 ||
    value > 1
  ) {
    invalidResponse();
  }
  return value;
}

function readText(value: unknown, maximumLength: number): string {
  if (
    typeof value !== "string" ||
    value.length === 0 ||
    value.length > maximumLength ||
    CONTROL_CHARACTER_PATTERN.test(value)
  ) {
    invalidResponse();
  }
  return value;
}

function readNullableText(value: unknown, maximumLength: number): string | null {
  return value === null ? null : readText(value, maximumLength);
}

function readTimestamp(value: unknown): string {
  const timestamp = readText(value, 64);
  const match = ISO_TIMESTAMP_PATTERN.exec(timestamp);
  if (
    !match ||
    !isValidCalendarTimestamp(match) ||
    !Number.isFinite(Date.parse(timestamp))
  ) {
    invalidResponse();
  }
  return timestamp;
}

function readNullableTimestamp(value: unknown): string | null {
  return value === null ? null : readTimestamp(value);
}

function isValidCalendarTimestamp(match: RegExpExecArray): boolean {
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const hour = Number(match[4]);
  const minute = Number(match[5]);
  const second = Number(match[6]);
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return (
    month >= 1 &&
    month <= 12 &&
    day >= 1 &&
    day <= daysInMonth &&
    hour <= 23 &&
    minute <= 59 &&
    second <= 59
  );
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

function assertPlainData(
  value: unknown,
  depth: number,
  ancestors: Set<object>,
): void {
  if (
    value === null ||
    typeof value === "string" ||
    typeof value === "boolean" ||
    (typeof value === "number" && Number.isFinite(value))
  ) {
    return;
  }
  if (typeof value !== "object" || nodeUtilTypes.isProxy(value)) {
    invalidResponse();
  }
  if (depth >= MAX_PLAIN_DATA_DEPTH || ancestors.has(value)) invalidResponse();

  try {
    const prototype = Object.getPrototypeOf(value);
    if (
      prototype !== Object.prototype &&
      prototype !== Array.prototype &&
      prototype !== null
    ) {
      invalidResponse();
    }
    const descriptors = Object.getOwnPropertyDescriptors(value);
    rejectAccessorsAndSymbols(value, invalidResponse);
    const keys = Object.keys(descriptors).filter((key) => key !== "length");
    if (keys.length > MAX_PLAIN_DATA_PROPERTIES) invalidResponse();

    ancestors.add(value);
    for (const key of keys) {
      const descriptor = descriptors[key];
      if (!descriptor || !("value" in descriptor)) invalidResponse();
      assertPlainData(descriptor.value, depth + 1, ancestors);
    }
    ancestors.delete(value);
  } catch {
    invalidResponse();
  }
}

function invalidArguments(): never {
  throw new GatewayCliObservabilityDestinationArgumentsError();
}

function invalidResponse(): never {
  throw new GatewayCliObservabilityDestinationResponseError();
}
