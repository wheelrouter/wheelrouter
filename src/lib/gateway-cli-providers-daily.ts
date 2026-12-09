import { types as nodeUtilTypes } from "node:util";

const MAX_RESPONSE_ENTRIES = 3_000;
const MAX_PROVIDER_TEXT_LENGTH = 512;
const MAX_META_TEXT_LENGTH = 2_048;
const MAX_NUMERIC_TEXT_LENGTH = 100;
const UTC_DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const NONNEGATIVE_INTEGER_PATTERN = /^(?:0|[1-9]\d*)$/;

export type GatewayCliProviderDailyRow = Readonly<{
  avg_latency_ms: string | null;
  date: string;
  errors: string;
  provider: string;
  requests: string;
  total_tokens: string;
}>;

export type GatewayCliProvidersDailyMeta = Readonly<{
  as_of: string;
  citation: string;
  end_date: string;
  source: string;
  start_date: string;
  version: string;
}>;

export type GatewayCliProvidersDailyResponse = Readonly<{
  object: "list";
  data: ReadonlyArray<GatewayCliProviderDailyRow>;
  meta: GatewayCliProvidersDailyMeta;
}>;

export function parseGatewayCliProvidersDailyResponse(
  input: unknown,
  limit: number,
): GatewayCliProvidersDailyResponse {
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > 100) {
    throw new RangeError(
      "Providers daily limit must be an integer from 1 to 100",
    );
  }

  const envelope = readPlainObject(input);
  const meta = parseMeta(readValue(envelope, "meta"));
  const rows = readArray(readValue(envelope, "data"));
  const countsByDate = new Map<string, number>();
  const projected: GatewayCliProviderDailyRow[] = [];

  for (const value of rows) {
    const row = parseRow(value);
    if (row.date < meta.start_date || row.date > meta.end_date) {
      invalidResponse();
    }
    const count = (countsByDate.get(row.date) ?? 0) + 1;
    if (count > limit) invalidResponse();
    countsByDate.set(row.date, count);
    projected.push(row);
  }

  return Object.freeze({
    object: "list" as const,
    data: Object.freeze(projected),
    meta,
  });
}

function parseRow(value: unknown): GatewayCliProviderDailyRow {
  const row = readPlainObject(value);
  const requests = readCount(readValue(row, "requests"));
  const errors = readCount(readValue(row, "errors"));
  if (BigInt(errors) > BigInt(requests)) invalidResponse();

  const averageLatency = readValue(row, "avg_latency_ms");
  return Object.freeze({
    avg_latency_ms: averageLatency === null ? null : readCount(averageLatency),
    date: readUtcDate(readValue(row, "date")),
    errors,
    provider: readBoundedString(
      readValue(row, "provider"),
      MAX_PROVIDER_TEXT_LENGTH,
    ),
    requests,
    total_tokens: readCount(readValue(row, "total_tokens")),
  });
}

function parseMeta(value: unknown): GatewayCliProvidersDailyMeta {
  const meta = readPlainObject(value);
  const startDate = readUtcDate(readValue(meta, "start_date"));
  const endDate = readUtcDate(readValue(meta, "end_date"));
  if (startDate > endDate) invalidResponse();

  return Object.freeze({
    as_of: readIsoTimestamp(readValue(meta, "as_of")),
    citation: readBoundedString(
      readValue(meta, "citation"),
      MAX_META_TEXT_LENGTH,
    ),
    end_date: endDate,
    source: readBoundedString(readValue(meta, "source"), MAX_META_TEXT_LENGTH),
    start_date: startDate,
    version: readBoundedString(
      readValue(meta, "version"),
      MAX_META_TEXT_LENGTH,
    ),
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
    for (const descriptor of Object.values(descriptors)) {
      if ("get" in descriptor || "set" in descriptor) invalidResponse();
    }
    return descriptors;
  } catch {
    return invalidResponse();
  }
}

function readArray(value: unknown): unknown[] {
  if (!Array.isArray(value) || nodeUtilTypes.isProxy(value)) invalidResponse();

  try {
    const descriptors = Object.getOwnPropertyDescriptors(value);
    for (const descriptor of Object.values(descriptors)) {
      if ("get" in descriptor || "set" in descriptor) invalidResponse();
    }
    const length = value.length;
    if (
      typeof length !== "number" ||
      !Number.isSafeInteger(length) ||
      length < 0 ||
      length > MAX_RESPONSE_ENTRIES
    ) {
      invalidResponse();
    }

    const rows: unknown[] = [];
    for (let index = 0; index < length; index += 1) {
      const descriptor = descriptors[index];
      if (!descriptor || !("value" in descriptor)) invalidResponse();
      rows.push(descriptor.value);
    }
    return rows;
  } catch {
    return invalidResponse();
  }
}

function readValue(descriptors: PropertyDescriptorMap, key: string): unknown {
  const descriptor = descriptors[key];
  if (!descriptor || !("value" in descriptor)) invalidResponse();
  return descriptor.value;
}

function readBoundedString(value: unknown, maximum: number): string {
  if (
    typeof value !== "string" ||
    value.length === 0 ||
    value.length > maximum
  ) {
    invalidResponse();
  }
  return value;
}

function readCount(value: unknown): string {
  if (
    typeof value !== "string" ||
    value.length > MAX_NUMERIC_TEXT_LENGTH ||
    !NONNEGATIVE_INTEGER_PATTERN.test(value)
  ) {
    invalidResponse();
  }
  return value;
}

function readUtcDate(value: unknown): string {
  if (typeof value !== "string") invalidResponse();
  const match = UTC_DATE_PATTERN.exec(value);
  if (!match) invalidResponse();
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const parsed = new Date(Date.UTC(year, month - 1, day));
  if (
    parsed.getUTCFullYear() !== year ||
    parsed.getUTCMonth() !== month - 1 ||
    parsed.getUTCDate() !== day
  ) {
    invalidResponse();
  }
  return value;
}

function readIsoTimestamp(value: unknown): string {
  const timestamp = readBoundedString(value, MAX_META_TEXT_LENGTH);
  if (
    !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/.test(timestamp) ||
    !Number.isFinite(Date.parse(timestamp))
  ) {
    invalidResponse();
  }
  return timestamp;
}

function invalidResponse(): never {
  throw new TypeError("Invalid providers daily response");
}
