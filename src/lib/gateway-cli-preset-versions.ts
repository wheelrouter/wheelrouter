import { types as nodeUtilTypes } from "node:util";

const DEFAULT_LIMIT = 50;
const MAX_LIMIT = 100;
const MAX_OFFSET = 100_000;
const MAX_TOTAL_COUNT = 100_000;
const MAX_VERSION = 2_147_483_647;
const PRESET_SLUG_PATTERN = /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,127}$/;
const RFC3339_TIMESTAMP_PATTERN =
  /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/;

export type GatewayCliPresetVersionsQuery = Readonly<{
  limit: number;
  offset: number;
  slug: string;
}>;

export type GatewayCliPresetVersion = Readonly<{
  created_at: string;
  id: string;
  updated_at: string;
  version: number;
}>;

export type GatewayCliPresetVersionsResponse = Readonly<{
  data: ReadonlyArray<GatewayCliPresetVersion>;
  limit: number;
  offset: number;
  total_count: number;
}>;

export class GatewayCliPresetVersionsArgumentsError extends Error {
  override readonly name = "GatewayCliPresetVersionsArgumentsError";
  readonly code = "invalid_arguments" as const;

  constructor() {
    super("Invalid preset-versions arguments.");
  }
}

export function parseGatewayCliPresetVersionsArguments(
  tokens: readonly string[],
): GatewayCliPresetVersionsQuery {
  const safeTokens = readArgumentTokens(tokens);
  let slug: string | undefined;
  let limit = DEFAULT_LIMIT;
  let offset = 0;
  const seen = new Set<string>();

  for (let index = 0; index < safeTokens.length; index += 2) {
    const flag = safeTokens[index];
    const value = safeTokens[index + 1];
    if (flag === undefined || value === undefined || seen.has(flag)) {
      invalidArguments();
    }
    seen.add(flag);

    if (flag === "--slug") {
      if (!isSafeSlug(value)) invalidArguments();
      slug = value;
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

  if (slug === undefined) invalidArguments();
  return Object.freeze({ limit, offset, slug });
}

export function buildGatewayCliPresetVersionsPath(
  query: GatewayCliPresetVersionsQuery,
): string {
  assertQuery(query);
  const search = new URLSearchParams({
    limit: String(query.limit),
    offset: String(query.offset),
  });
  return `/presets/${encodeURIComponent(query.slug)}/versions?${search.toString()}`;
}

export function parseGatewayCliPresetVersionsResponse(
  input: unknown,
  query: GatewayCliPresetVersionsQuery,
): GatewayCliPresetVersionsResponse {
  assertQuery(query);
  const envelope = readPlainObject(input);
  const totalCount = readSafeInteger(
    readValue(envelope, "total_count"),
    0,
    MAX_TOTAL_COUNT,
  );
  const data = readVersionArray(readValue(envelope, "data"), query.limit);

  if (data.length > totalCount || query.offset + data.length > totalCount) {
    invalidResponse();
  }

  return Object.freeze({
    data,
    limit: query.limit,
    offset: query.offset,
    total_count: totalCount,
  });
}

function readArgumentTokens(tokens: readonly string[]): readonly string[] {
  if (!Array.isArray(tokens) || nodeUtilTypes.isProxy(tokens)) invalidArguments();
  try {
    rejectAccessors(tokens);
    if (tokens.length > 6 || tokens.length % 2 !== 0) invalidArguments();
    const descriptors = Object.getOwnPropertyDescriptors(tokens);
    const result: string[] = [];
    for (let index = 0; index < tokens.length; index += 1) {
      const descriptor = descriptors[index];
      if (!descriptor || !("value" in descriptor) || typeof descriptor.value !== "string") {
        invalidArguments();
      }
      result.push(descriptor.value);
    }
    return result;
  } catch {
    return invalidArguments();
  }
}

function readVersionArray(
  value: unknown,
  maximumLength: number,
): ReadonlyArray<GatewayCliPresetVersion> {
  if (!Array.isArray(value) || nodeUtilTypes.isProxy(value)) invalidResponse();
  try {
    rejectAccessors(value);
    if (value.length > maximumLength) invalidResponse();
    const descriptors = Object.getOwnPropertyDescriptors(value);
    const rows: GatewayCliPresetVersion[] = [];
    for (let index = 0; index < value.length; index += 1) {
      const descriptor = descriptors[index];
      if (!descriptor || !("value" in descriptor)) invalidResponse();
      rows.push(readVersion(descriptor.value));
    }
    return Object.freeze(rows);
  } catch {
    return invalidResponse();
  }
}

function readVersion(value: unknown): GatewayCliPresetVersion {
  const row = readPlainObject(value);
  return Object.freeze({
    created_at: readTimestamp(readValue(row, "created_at")),
    id: readBoundedString(readValue(row, "id"), 200),
    updated_at: readTimestamp(readValue(row, "updated_at")),
    version: readSafeInteger(readValue(row, "version"), 1, MAX_VERSION),
  });
}

function readPlainObject(value: unknown): PropertyDescriptorMap {
  if (typeof value !== "object" || value === null || nodeUtilTypes.isProxy(value)) {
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

function readBoundedString(value: unknown, maximumLength: number): string {
  if (
    typeof value !== "string" ||
    value.length < 1 ||
    value.length > maximumLength ||
    value !== value.trim() ||
    /[\u0000-\u001f\u007f]/.test(value)
  ) {
    invalidResponse();
  }
  return value;
}

function readTimestamp(value: unknown): string {
  if (typeof value !== "string" || value.length > 64) invalidResponse();
  const match = RFC3339_TIMESTAMP_PATTERN.exec(value);
  if (!match || !Number.isFinite(Date.parse(value))) invalidResponse();
  const [, yearText, monthText, dayText, hourText, minuteText, secondText] = match;
  const year = Number(yearText);
  const month = Number(monthText);
  const day = Number(dayText);
  const daysInMonth = [
    31,
    year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0) ? 29 : 28,
    31, 30, 31, 30, 31, 31, 30, 31, 30, 31,
  ];
  if (
    year === 0 || month < 1 || month > 12 || day < 1 ||
    day > daysInMonth[month - 1] || Number(hourText) > 23 ||
    Number(minuteText) > 59 || Number(secondText) > 59
  ) invalidResponse();
  return value;
}

function readSafeInteger(value: unknown, minimum: number, maximum: number): number {
  if (
    typeof value !== "number" || !Number.isSafeInteger(value) ||
    value < minimum || value > maximum
  ) invalidResponse();
  return value;
}

function readArgumentInteger(value: string, minimum: number, maximum: number): number {
  if (!/^\d+$/.test(value)) invalidArguments();
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || parsed < minimum || parsed > maximum) {
    invalidArguments();
  }
  return parsed;
}

function assertQuery(query: GatewayCliPresetVersionsQuery): void {
  if (
    typeof query !== "object" || query === null || nodeUtilTypes.isProxy(query) ||
    !isSafeSlug(query.slug) || !Number.isSafeInteger(query.limit) ||
    query.limit < 1 || query.limit > MAX_LIMIT ||
    !Number.isSafeInteger(query.offset) || query.offset < 0 || query.offset > MAX_OFFSET
  ) invalidArguments();
}

function isSafeSlug(value: string): boolean {
  return PRESET_SLUG_PATTERN.test(value);
}

function invalidArguments(): never {
  throw new GatewayCliPresetVersionsArgumentsError();
}

function invalidResponse(): never {
  throw new TypeError("Invalid preset versions response");
}
