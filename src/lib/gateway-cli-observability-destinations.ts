import { types as nodeUtilTypes } from "node:util";

const DESTINATIONS_LIMIT = 50;
const MAX_ID_LENGTH = 160;
const MAX_NAME_LENGTH = 200;
const ISO_TIMESTAMP_PATTERN =
  /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/;
const ID_PATTERN = /^[a-z0-9][a-z0-9._:-]*$/i;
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

export type GatewayCliObservabilityDestinationsResponse = Readonly<{
  data: ReadonlyArray<GatewayCliObservabilityDestination>;
  has_more: boolean;
  limit: 50;
  offset: 0;
  total_count: number;
}>;

export function buildGatewayCliObservabilityDestinationsPath(): "/observability/destinations?limit=50&offset=0" {
  return "/observability/destinations?limit=50&offset=0";
}

export function parseGatewayCliObservabilityDestinationsResponse(
  input: unknown,
): GatewayCliObservabilityDestinationsResponse {
  const envelope = readPlainObject(input);
  if (readValue(envelope, "limit") !== DESTINATIONS_LIMIT) invalidResponse();
  if (readValue(envelope, "offset") !== 0) invalidResponse();

  const data = readDestinationArray(readValue(envelope, "data"));
  const totalCount = readUnsignedSafeInteger(
    readValue(envelope, "total_count"),
  );
  const hasMore = readBoolean(readValue(envelope, "has_more"));
  if (data.length > totalCount || hasMore !== data.length < totalCount) {
    invalidResponse();
  }

  return Object.freeze({
    data,
    has_more: hasMore,
    limit: DESTINATIONS_LIMIT,
    offset: 0 as const,
    total_count: totalCount,
  });
}

function readDestination(
  value: unknown,
): GatewayCliObservabilityDestination {
  const destination = readPlainObject(value);
  const lastDeliveryStatus = readNullableEnum(
    readValue(destination, "last_delivery_status"),
    DELIVERY_STATUSES,
  );
  const lastDeliveryErrorCode = readNullableEnum(
    readValue(destination, "last_delivery_error_code"),
    DELIVERY_ERROR_CODES,
  );
  const lastDeliveryAt = readNullableTimestamp(
    readValue(destination, "last_delivery_at"),
  );

  if (
    lastDeliveryStatus === "delivered" &&
    lastDeliveryErrorCode !== null
  ) {
    invalidResponse();
  }
  if (lastDeliveryStatus === null && lastDeliveryErrorCode !== null) {
    invalidResponse();
  }
  if (lastDeliveryStatus === null && lastDeliveryAt !== null) {
    invalidResponse();
  }

  return Object.freeze({
    created_at: readTimestamp(readValue(destination, "created_at")),
    enabled: readBoolean(readValue(destination, "enabled")),
    id: readId(readValue(destination, "id")),
    last_delivery_at: lastDeliveryAt,
    last_delivery_error_code: lastDeliveryErrorCode,
    last_delivery_status: lastDeliveryStatus,
    name: readNullableText(
      readValue(destination, "name"),
      MAX_NAME_LENGTH,
    ),
    privacy_mode: readBoolean(readValue(destination, "privacy_mode")),
    sampling_rate: readSamplingRate(
      readValue(destination, "sampling_rate"),
    ),
    type: readEnum(readValue(destination, "type"), DESTINATION_TYPES),
    updated_at: readTimestamp(readValue(destination, "updated_at")),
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
    rejectAccessors(Object.values(descriptors));
    return descriptors;
  } catch {
    return invalidResponse();
  }
}

function readDestinationArray(
  value: unknown,
): ReadonlyArray<GatewayCliObservabilityDestination> {
  if (!Array.isArray(value) || nodeUtilTypes.isProxy(value)) invalidResponse();

  try {
    const descriptors = Object.getOwnPropertyDescriptors(value);
    rejectAccessors(Object.values(descriptors));
    const length = Object.getOwnPropertyDescriptor(value, "length")?.value;
    if (
      typeof length !== "number" ||
      !Number.isSafeInteger(length) ||
      length < 0 ||
      length > DESTINATIONS_LIMIT
    ) {
      invalidResponse();
    }

    const destinations: GatewayCliObservabilityDestination[] = [];
    for (let index = 0; index < length; index += 1) {
      const descriptor = descriptors[index];
      if (!descriptor || !("value" in descriptor)) invalidResponse();
      destinations.push(readDestination(descriptor.value));
    }
    return Object.freeze(destinations);
  } catch {
    return invalidResponse();
  }
}

function rejectAccessors(descriptors: readonly PropertyDescriptor[]): void {
  for (const descriptor of descriptors) {
    if ("get" in descriptor || "set" in descriptor) invalidResponse();
  }
}

function readValue(descriptors: PropertyDescriptorMap, key: string): unknown {
  const descriptor = descriptors[key];
  if (!descriptor || !("value" in descriptor)) invalidResponse();
  return descriptor.value;
}

function readBoolean(value: unknown): boolean {
  if (typeof value !== "boolean") invalidResponse();
  return value;
}

function readUnsignedSafeInteger(value: unknown): number {
  if (
    typeof value !== "number" ||
    !Number.isSafeInteger(value) ||
    value < 0
  ) {
    invalidResponse();
  }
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
    /[\u0000-\u001f\u007f]/.test(value)
  ) {
    invalidResponse();
  }
  return value;
}

function readNullableText(
  value: unknown,
  maximumLength: number,
): string | null {
  return value === null ? null : readText(value, maximumLength);
}

function readId(value: unknown): string {
  const id = readText(value, MAX_ID_LENGTH);
  if (!ID_PATTERN.test(id)) invalidResponse();
  return id;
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

function readNullableTimestamp(value: unknown): string | null {
  return value === null ? null : readTimestamp(value);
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
  throw new TypeError("Invalid observability-destinations response");
}
