import { types as nodeUtilTypes } from "node:util";

const DEFAULT_LIMIT = 50;
const MAX_LIMIT = 100;
const MAX_OFFSET = 10_000;
const MAX_DESTINATION_ID_LENGTH = 200;
const CONTROL_CHARACTER_PATTERN = /[\u0000-\u001f\u007f]/;
const RFC3339_TIMESTAMP_PATTERN =
  /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/;
const ERROR_CODES = ["network", "rejected", "timeout", "unknown"] as const;

export type GatewayCliObservabilityDeliveriesQuery = Readonly<{
  destinationId: string;
  limit: number;
  offset: number;
}>;

export type GatewayCliObservabilityDelivery = Readonly<{
  attempt_count: number;
  error_code: (typeof ERROR_CODES)[number] | null;
  occurred_at: string;
  status: "delivered" | "failed";
}>;

export type GatewayCliObservabilityDeliveriesResponse = Readonly<{
  data: ReadonlyArray<GatewayCliObservabilityDelivery>;
  destination_id: string;
  has_more: boolean;
  limit: number;
  object: "observability_delivery_history";
  offset: number;
  total_count: number;
}>;

export class GatewayCliObservabilityDeliveriesArgumentsError extends Error {
  override readonly name = "GatewayCliObservabilityDeliveriesArgumentsError";
  readonly code = "invalid_arguments" as const;

  constructor() {
    super("Invalid observability-deliveries arguments.");
  }
}

export function parseGatewayCliObservabilityDeliveriesArguments(
  tokens: readonly string[],
): GatewayCliObservabilityDeliveriesQuery {
  if (tokens.some((token) => CONTROL_CHARACTER_PATTERN.test(token))) {
    invalidArguments();
  }

  let destinationId: string | undefined;
  let limit = DEFAULT_LIMIT;
  let offset = 0;
  const seen = new Set<string>();

  for (let index = 0; index < tokens.length; index += 2) {
    const flag = tokens[index];
    const value = tokens[index + 1];
    if (flag === undefined || value === undefined || seen.has(flag)) {
      invalidArguments();
    }
    seen.add(flag);

    if (flag === "--destination-id") {
      if (!isSafeDestinationId(value)) invalidArguments();
      destinationId = value;
      continue;
    }
    if (flag === "--limit") {
      limit = readArgumentInteger(value, 1, MAX_LIMIT);
      continue;
    }
    if (flag === "--offset") {
      offset = readArgumentInteger(value, 0, MAX_OFFSET);
      continue;
    }
    invalidArguments();
  }

  if (destinationId === undefined) invalidArguments();
  return Object.freeze({ destinationId, limit, offset });
}

export function buildGatewayCliObservabilityDeliveriesPath(
  query: GatewayCliObservabilityDeliveriesQuery,
): string {
  assertQuery(query);
  const search = new URLSearchParams({
    limit: String(query.limit),
    offset: String(query.offset),
  });
  return `/observability/destinations/${encodeURIComponent(query.destinationId)}/deliveries?${search.toString()}`;
}

export function parseGatewayCliObservabilityDeliveriesResponse(
  input: unknown,
  query: GatewayCliObservabilityDeliveriesQuery,
): GatewayCliObservabilityDeliveriesResponse {
  assertQuery(query);
  const envelope = readPlainObject(input);
  if (
    readValue(envelope, "object") !== "observability_delivery_history"
  ) {
    invalidResponse();
  }

  const limit = readSafeInteger(readValue(envelope, "limit"), 1, MAX_LIMIT);
  const offset = readSafeInteger(
    readValue(envelope, "offset"),
    0,
    MAX_OFFSET,
  );
  if (limit !== query.limit || offset !== query.offset) invalidResponse();

  const totalCount = readSafeInteger(
    readValue(envelope, "total_count"),
    0,
    MAX_LIMIT,
  );
  const hasMore = readBoolean(readValue(envelope, "has_more"));
  const data = readDeliveryArray(readValue(envelope, "data"), limit);
  if (
    data.length > totalCount ||
    hasMore !== offset + data.length < totalCount
  ) {
    invalidResponse();
  }

  return Object.freeze({
    data,
    destination_id: query.destinationId,
    has_more: hasMore,
    limit,
    object: "observability_delivery_history" as const,
    offset,
    total_count: totalCount,
  });
}

function readDelivery(value: unknown): GatewayCliObservabilityDelivery {
  const row = readPlainObject(value);
  const status = readStatus(readValue(row, "status"));
  const errorCode = readErrorCode(readValue(row, "error_code"));
  if (
    (status === "delivered" && errorCode !== null) ||
    (status === "failed" && errorCode === null)
  ) {
    invalidResponse();
  }

  return Object.freeze({
    attempt_count: readSafeInteger(readValue(row, "attempt_count"), 1, 3),
    error_code: errorCode,
    occurred_at: readTimestamp(readValue(row, "occurred_at")),
    status,
  });
}

function readDeliveryArray(
  value: unknown,
  maximumLength: number,
): ReadonlyArray<GatewayCliObservabilityDelivery> {
  if (!Array.isArray(value) || nodeUtilTypes.isProxy(value)) invalidResponse();

  try {
    const descriptors = Object.getOwnPropertyDescriptors(value);
    rejectAccessors(value);
    const length = value.length;
    if (
      typeof length !== "number" ||
      !Number.isSafeInteger(length) ||
      length < 0 ||
      length > maximumLength
    ) {
      invalidResponse();
    }

    const rows: GatewayCliObservabilityDelivery[] = [];
    for (let index = 0; index < length; index += 1) {
      const descriptor = descriptors[index];
      if (!descriptor || !("value" in descriptor)) invalidResponse();
      rows.push(readDelivery(descriptor.value));
    }
    return Object.freeze(rows);
  } catch {
    return invalidResponse();
  }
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
    rejectAccessors(value);
    return descriptors;
  } catch {
    return invalidResponse();
  }
}

function rejectAccessors(value: object): void {
  for (const key of Reflect.ownKeys(value)) {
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

function readStatus(value: unknown): GatewayCliObservabilityDelivery["status"] {
  if (value !== "delivered" && value !== "failed") invalidResponse();
  return value;
}

function readErrorCode(
  value: unknown,
): GatewayCliObservabilityDelivery["error_code"] {
  if (value === null) return null;
  if (typeof value !== "string" || !ERROR_CODES.includes(value as never)) {
    invalidResponse();
  }
  return value as GatewayCliObservabilityDelivery["error_code"];
}

function readBoolean(value: unknown): boolean {
  if (typeof value !== "boolean") invalidResponse();
  return value;
}

function readTimestamp(value: unknown): string {
  if (typeof value !== "string" || value.length > 64) invalidResponse();
  const match = RFC3339_TIMESTAMP_PATTERN.exec(value);
  if (!match || !Number.isFinite(Date.parse(value))) invalidResponse();

  const [, yearText, monthText, dayText, hourText, minuteText, secondText] =
    match;
  const year = Number(yearText);
  const month = Number(monthText);
  const day = Number(dayText);
  const hour = Number(hourText);
  const minute = Number(minuteText);
  const second = Number(secondText);
  const daysInMonth = [
    31,
    year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0) ? 29 : 28,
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
  if (
    year === 0 ||
    month < 1 ||
    month > 12 ||
    day < 1 ||
    day > daysInMonth[month - 1] ||
    hour > 23 ||
    minute > 59 ||
    second > 59
  ) {
    invalidResponse();
  }
  return value;
}

function readSafeInteger(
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

function readArgumentInteger(
  value: string,
  minimum: number,
  maximum: number,
): number {
  if (!/^\d+$/.test(value)) invalidArguments();
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || parsed < minimum || parsed > maximum) {
    invalidArguments();
  }
  return parsed;
}

function assertQuery(query: GatewayCliObservabilityDeliveriesQuery): void {
  if (
    !isSafeDestinationId(query.destinationId) ||
    !Number.isSafeInteger(query.limit) ||
    query.limit < 1 ||
    query.limit > MAX_LIMIT ||
    !Number.isSafeInteger(query.offset) ||
    query.offset < 0 ||
    query.offset > MAX_OFFSET
  ) {
    invalidArguments();
  }
}

function isSafeDestinationId(value: string): boolean {
  return (
    value.length > 0 &&
    value.length <= MAX_DESTINATION_ID_LENGTH &&
    value === value.trim() &&
    !CONTROL_CHARACTER_PATTERN.test(value)
  );
}

function invalidArguments(): never {
  throw new GatewayCliObservabilityDeliveriesArgumentsError();
}

function invalidResponse(): never {
  throw new TypeError("Invalid observability deliveries response");
}
