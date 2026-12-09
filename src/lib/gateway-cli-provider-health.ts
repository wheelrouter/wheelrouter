import { types as nodeUtilTypes } from "node:util";

import {
  PROVIDER_DEGRADED_ERROR_RATE,
  PROVIDER_SLOW_LATENCY_MS,
} from "./provider-health";

const MAX_PROVIDER_HEALTH_ENTRIES = 1_000;
const MAX_PROVIDER_SLUG_LENGTH = 120;
const MAX_TIMESTAMP_LENGTH = 64;
const PROVIDER_SLUG_PATTERN = /^[a-z0-9][a-z0-9._-]{0,119}$/;
const RFC3339_TIMESTAMP_PATTERN =
  /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d+)?(?:Z|([+-])(\d{2}):(\d{2}))$/;

export type GatewayCliProviderHealthStatus =
  | "degraded"
  | "healthy"
  | "slow"
  | "unknown";

export type GatewayCliProviderHealth = Readonly<{
  avgLatencyMs: number | null;
  errorRate: number;
  errors: number;
  lastSeenAt: string;
  provider: string;
  requests: number;
  status: GatewayCliProviderHealthStatus;
}>;

export type GatewayCliProviderHealthResponse = Readonly<{
  data: ReadonlyArray<GatewayCliProviderHealth>;
  object: "list";
}>;

export function buildGatewayCliProviderHealthPath(): "/api/providers/health" {
  return "/api/providers/health";
}

export function parseGatewayCliProviderHealthResponse(
  input: unknown,
): GatewayCliProviderHealthResponse {
  const envelope = readPlainObject(input);

  return Object.freeze({
    data: readArray(
      readValue(envelope, "data"),
      MAX_PROVIDER_HEALTH_ENTRIES,
      parseProviderHealth,
    ),
    object: "list" as const,
  });
}

function parseProviderHealth(value: unknown): GatewayCliProviderHealth {
  const row = readPlainObject(value);
  const requests = readNonnegativeSafeInteger(readValue(row, "requests"));
  const errors = readNonnegativeSafeInteger(readValue(row, "errors"));
  const errorRate = readRate(readValue(row, "errorRate"));
  const avgLatencyMs = readNullableNonnegativeSafeInteger(
    readValue(row, "avgLatencyMs"),
  );
  const status = readStatus(readValue(row, "status"));

  if (errors > requests) invalidResponse();
  const expectedErrorRate = requests === 0 ? 0 : errors / requests;
  if (errorRate !== expectedErrorRate) invalidResponse();

  const expectedStatus = classifyStatus({
    avgLatencyMs,
    errorRate,
    requests,
  });
  if (status !== expectedStatus) invalidResponse();

  return Object.freeze({
    avgLatencyMs,
    errorRate,
    errors,
    lastSeenAt: readTimestamp(readValue(row, "lastSeenAt")),
    provider: readProviderSlug(readValue(row, "provider")),
    requests,
    status,
  });
}

function classifyStatus(input: {
  avgLatencyMs: number | null;
  errorRate: number;
  requests: number;
}): GatewayCliProviderHealthStatus {
  if (input.requests === 0) return "unknown";
  if (input.errorRate >= PROVIDER_DEGRADED_ERROR_RATE) return "degraded";
  if (
    input.avgLatencyMs !== null &&
    input.avgLatencyMs >= PROVIDER_SLOW_LATENCY_MS
  ) {
    return "slow";
  }
  return "healthy";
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
    return readDataDescriptors(value);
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
    if (Object.getPrototypeOf(value) !== Array.prototype) invalidResponse();
    const descriptors = readDataDescriptors(value);
    const length = descriptors.length?.value;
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
      const descriptor = descriptors[index];
      if (!descriptor || !("value" in descriptor)) invalidResponse();
      output.push(parseItem(descriptor.value));
    }
    return Object.freeze(output);
  } catch {
    return invalidResponse();
  }
}

function readDataDescriptors(value: object): PropertyDescriptorMap {
  const descriptors: PropertyDescriptorMap = {};
  for (const key of Reflect.ownKeys(value)) {
    const descriptor = Object.getOwnPropertyDescriptor(value, key);
    if (!descriptor || "get" in descriptor || "set" in descriptor) {
      invalidResponse();
    }
    Object.defineProperty(descriptors, key, {
      configurable: true,
      enumerable: true,
      value: descriptor,
      writable: true,
    });
  }
  return descriptors;
}

function readValue(descriptors: PropertyDescriptorMap, key: string): unknown {
  const descriptor = descriptors[key];
  if (!descriptor || !("value" in descriptor)) invalidResponse();
  return descriptor.value;
}

function readNonnegativeSafeInteger(value: unknown): number {
  if (
    typeof value !== "number" ||
    !Number.isSafeInteger(value) ||
    value < 0 ||
    Object.is(value, -0)
  ) {
    invalidResponse();
  }
  return value;
}

function readNullableNonnegativeSafeInteger(value: unknown): number | null {
  return value === null ? null : readNonnegativeSafeInteger(value);
}

function readRate(value: unknown): number {
  if (
    typeof value !== "number" ||
    !Number.isFinite(value) ||
    value < 0 ||
    value > 1 ||
    Object.is(value, -0)
  ) {
    invalidResponse();
  }
  return value;
}

function readProviderSlug(value: unknown): string {
  if (
    typeof value !== "string" ||
    value.length === 0 ||
    value.length > MAX_PROVIDER_SLUG_LENGTH ||
    !PROVIDER_SLUG_PATTERN.test(value)
  ) {
    invalidResponse();
  }
  return value;
}

function readStatus(value: unknown): GatewayCliProviderHealthStatus {
  if (
    value !== "degraded" &&
    value !== "healthy" &&
    value !== "slow" &&
    value !== "unknown"
  ) {
    invalidResponse();
  }
  return value;
}

function readTimestamp(value: unknown): string {
  if (
    typeof value !== "string" ||
    value.length === 0 ||
    value.length > MAX_TIMESTAMP_LENGTH
  ) {
    invalidResponse();
  }

  const match = RFC3339_TIMESTAMP_PATTERN.exec(value);
  if (!match) invalidResponse();
  const [, yearText, monthText, dayText, hourText, minuteText, secondText] =
    match;
  const year = Number(yearText);
  const month = Number(monthText);
  const day = Number(dayText);
  const hour = Number(hourText);
  const minute = Number(minuteText);
  const second = Number(secondText);
  const offsetHour = Number(match[8] ?? 0);
  const offsetMinute = Number(match[9] ?? 0);
  const daysInMonth = [
    31,
    isLeapYear(year) ? 29 : 28,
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
    day > daysInMonth[month - 1]! ||
    hour > 23 ||
    minute > 59 ||
    second > 59 ||
    offsetHour > 14 ||
    offsetMinute > 59 ||
    (offsetHour === 14 && offsetMinute !== 0) ||
    !Number.isFinite(Date.parse(value))
  ) {
    invalidResponse();
  }
  return value;
}

function isLeapYear(year: number): boolean {
  return year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
}

function invalidResponse(): never {
  throw new TypeError("Invalid provider health response");
}
