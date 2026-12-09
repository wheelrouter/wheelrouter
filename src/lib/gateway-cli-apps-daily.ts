import { types as nodeUtilTypes } from "node:util";

const MAX_APPS_DAILY_RESPONSE_ENTRIES = 3_000;
const MAX_TEXT_LENGTH = 2_048;
const MAX_CATEGORIES_PER_APP = 100;
const MAX_CATEGORY_LENGTH = 256;
const UTC_DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const NONNEGATIVE_INTEGER_PATTERN = /^(?:0|[1-9]\d*)$/;

export type GatewayCliAppsDailyRow = Readonly<{
  app_categories: ReadonlyArray<string>;
  app_title: string;
  app_url: string;
  date: string;
  requests: string;
  total_tokens: string;
}>;

export type GatewayCliAppsDailyMeta = Readonly<{
  as_of: string;
  citation: string;
  end_date: string;
  source: string;
  start_date: string;
  version: string;
}>;

export type GatewayCliAppsDailyResponse = Readonly<{
  object: "list";
  data: ReadonlyArray<GatewayCliAppsDailyRow>;
  meta: GatewayCliAppsDailyMeta;
}>;

export function parseGatewayCliAppsDailyResponse(
  input: unknown,
  limit: number,
): GatewayCliAppsDailyResponse {
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > 100) {
    throw new RangeError("Apps daily limit must be an integer from 1 to 100");
  }

  const envelope = readPlainObject(input);
  const meta = parseMeta(readValue(envelope, "meta"));
  const rows = readDenseArray(
    readValue(envelope, "data"),
    MAX_APPS_DAILY_RESPONSE_ENTRIES,
  );
  const perDayCounts = new Map<string, number>();
  const projected: GatewayCliAppsDailyRow[] = [];

  for (const value of rows) {
    const row = parseRow(value);
    if (row.date < meta.start_date || row.date > meta.end_date)
      invalidResponse();
    const count = (perDayCounts.get(row.date) ?? 0) + 1;
    if (count > limit) invalidResponse();
    perDayCounts.set(row.date, count);
    projected.push(row);
  }

  return Object.freeze({
    object: "list" as const,
    data: Object.freeze(projected),
    meta,
  });
}

function parseRow(value: unknown): GatewayCliAppsDailyRow {
  const row = readPlainObject(value);
  const categories = readDenseArray(
    readValue(row, "app_categories"),
    MAX_CATEGORIES_PER_APP,
  ).map((category) => readText(category, MAX_CATEGORY_LENGTH));

  return Object.freeze({
    app_categories: Object.freeze(categories),
    app_title: readText(readValue(row, "app_title"), MAX_TEXT_LENGTH),
    app_url: readText(readValue(row, "app_url"), MAX_TEXT_LENGTH),
    date: readUtcDate(readValue(row, "date")),
    requests: readCount(readValue(row, "requests")),
    total_tokens: readCount(readValue(row, "total_tokens")),
  });
}

function parseMeta(value: unknown): GatewayCliAppsDailyMeta {
  const meta = readPlainObject(value);
  const startDate = readUtcDate(readValue(meta, "start_date"));
  const endDate = readUtcDate(readValue(meta, "end_date"));
  if (startDate > endDate) invalidResponse();

  return Object.freeze({
    as_of: readIsoTimestamp(readValue(meta, "as_of")),
    citation: readText(readValue(meta, "citation"), MAX_TEXT_LENGTH),
    end_date: endDate,
    source: readText(readValue(meta, "source"), MAX_TEXT_LENGTH),
    start_date: startDate,
    version: readText(readValue(meta, "version"), MAX_TEXT_LENGTH),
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

function readValue(descriptors: PropertyDescriptorMap, key: string): unknown {
  const descriptor = descriptors[key];
  if (!descriptor || !("value" in descriptor)) invalidResponse();
  return descriptor.value;
}

function readDenseArray(value: unknown, maximum: number): unknown[] {
  if (!Array.isArray(value) || nodeUtilTypes.isProxy(value)) invalidResponse();

  try {
    const descriptors = Object.getOwnPropertyDescriptors(value);
    for (const descriptor of Object.values(descriptors)) {
      if ("get" in descriptor || "set" in descriptor) invalidResponse();
    }
    const length = Object.getOwnPropertyDescriptor(value, "length")?.value;
    if (
      typeof length !== "number" ||
      !Number.isSafeInteger(length) ||
      length < 0 ||
      length > maximum
    ) {
      invalidResponse();
    }

    const entries: unknown[] = [];
    for (let index = 0; index < length; index += 1) {
      const descriptor = descriptors[index];
      if (!descriptor || !("value" in descriptor)) invalidResponse();
      entries.push(descriptor.value);
    }
    return entries;
  } catch {
    return invalidResponse();
  }
}

function readText(value: unknown, maximum: number): string {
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
    value.length > 100 ||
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
  const timestamp = readText(value, MAX_TEXT_LENGTH);
  if (
    !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/.test(timestamp) ||
    !Number.isFinite(Date.parse(timestamp))
  ) {
    invalidResponse();
  }
  return timestamp;
}

function invalidResponse(): never {
  throw new TypeError("Invalid apps daily response");
}
