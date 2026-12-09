import { types as nodeUtilTypes } from "node:util";

const MAX_ID_LENGTH = 200;
const MAX_OBJECT_PROPERTIES = 32;
const MAX_SLUG_LENGTH = 128;
const MAX_VERSION = 2_147_483_647;
const CONTROL_CHARACTER_PATTERN = /[\u0000-\u001f\u007f]/;
const PRESET_SLUG_PATTERN = /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,127}$/;
const POSITIVE_INTEGER_PATTERN = /^[1-9]\d*$/;
const RFC3339_TIMESTAMP_PATTERN =
  /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/;

export type GatewayCliPresetVersionDetailArguments = Readonly<{
  slug: string;
  version: number;
}>;

export type GatewayCliPresetVersionDetail = Readonly<{
  created_at: string;
  id: string;
  updated_at: string;
  version: number;
}>;

export type GatewayCliPresetVersionDetailResponse = Readonly<{
  data: GatewayCliPresetVersionDetail;
}>;

export class GatewayCliPresetVersionDetailArgumentsError extends Error {
  override readonly name = "GatewayCliPresetVersionDetailArgumentsError";
  readonly code = "invalid_arguments" as const;

  constructor() {
    super("Invalid preset-version-detail arguments.");
  }
}

export function parseGatewayCliPresetVersionDetailArguments(
  tokens: readonly string[],
): GatewayCliPresetVersionDetailArguments {
  const values = readArgumentTokens(tokens);
  let slug: string | undefined;
  let version: number | undefined;
  const seen = new Set<string>();

  for (let index = 0; index < values.length; index += 2) {
    const flag = values[index];
    const value = values[index + 1];
    if (flag === undefined || value === undefined || seen.has(flag)) {
      invalidArguments();
    }
    seen.add(flag);

    if (flag === "--slug") {
      if (!isSafeSlug(value)) invalidArguments();
      slug = value;
      continue;
    }
    if (flag === "--version") {
      version = readArgumentVersion(value);
      continue;
    }
    invalidArguments();
  }

  if (slug === undefined || version === undefined) invalidArguments();
  return Object.freeze({ slug, version });
}

export function buildGatewayCliPresetVersionDetailPath(
  arguments_: GatewayCliPresetVersionDetailArguments,
): string {
  const descriptors = readPlainObject(arguments_, invalidArguments);
  if (Object.keys(descriptors).length !== 2) invalidArguments();

  const slug = readValue(descriptors, "slug", invalidArguments);
  const version = readValue(descriptors, "version", invalidArguments);
  if (!isSafeSlug(slug) || !isVersion(version)) invalidArguments();

  return `/presets/${encodeURIComponent(slug)}/versions/${version}`;
}

export function parseGatewayCliPresetVersionDetailResponse(
  input: unknown,
): GatewayCliPresetVersionDetailResponse {
  const envelope = readPlainObject(input, invalidResponse);
  const data = readPlainObject(
    readValue(envelope, "data", invalidResponse),
    invalidResponse,
  );

  return Object.freeze({
    data: Object.freeze({
      created_at: readTimestamp(readValue(data, "created_at", invalidResponse)),
      id: readId(readValue(data, "id", invalidResponse)),
      updated_at: readTimestamp(readValue(data, "updated_at", invalidResponse)),
      version: readVersion(readValue(data, "version", invalidResponse)),
    }),
  });
}

function readArgumentTokens(tokens: readonly string[]): readonly string[] {
  if (!Array.isArray(tokens) || nodeUtilTypes.isProxy(tokens))
    invalidArguments();

  try {
    rejectAccessorsAndSymbols(tokens, invalidArguments);
    const descriptors = Object.getOwnPropertyDescriptors(tokens);
    const length = Object.getOwnPropertyDescriptor(tokens, "length")?.value;
    if (length !== 4 || Object.keys(descriptors).length !== length + 1) {
      invalidArguments();
    }

    const values: string[] = [];
    for (let index = 0; index < length; index += 1) {
      const descriptor = descriptors[index];
      if (
        !descriptor ||
        !("value" in descriptor) ||
        typeof descriptor.value !== "string"
      ) {
        invalidArguments();
      }
      values.push(descriptor.value);
    }
    return values;
  } catch {
    return invalidArguments();
  }
}

function readPlainObject(
  value: unknown,
  fail: () => never,
): PropertyDescriptorMap {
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
    if (Object.keys(descriptors).length > MAX_OBJECT_PROPERTIES) fail();
    return descriptors;
  } catch {
    return fail();
  }
}

function rejectAccessorsAndSymbols(value: object, fail: () => never): void {
  for (const key of Reflect.ownKeys(value)) {
    if (typeof key !== "string" || key.length > 128) fail();
    const descriptor = Object.getOwnPropertyDescriptor(value, key);
    if (!descriptor || "get" in descriptor || "set" in descriptor) fail();
  }
}

function readValue(
  descriptors: PropertyDescriptorMap,
  key: string,
  fail: () => never,
): unknown {
  const descriptor = descriptors[key];
  if (!descriptor || !("value" in descriptor)) fail();
  return descriptor.value;
}

function readArgumentVersion(value: string): number {
  if (!POSITIVE_INTEGER_PATTERN.test(value) || value.length > 10) {
    invalidArguments();
  }
  const version = Number(value);
  if (!isVersion(version)) invalidArguments();
  return version;
}

function isSafeSlug(value: unknown): value is string {
  return (
    typeof value === "string" &&
    value.length > 0 &&
    value.length <= MAX_SLUG_LENGTH &&
    !CONTROL_CHARACTER_PATTERN.test(value) &&
    PRESET_SLUG_PATTERN.test(value)
  );
}

function isVersion(value: unknown): value is number {
  return (
    typeof value === "number" &&
    Number.isSafeInteger(value) &&
    value >= 1 &&
    value <= MAX_VERSION
  );
}

function readVersion(value: unknown): number {
  if (!isVersion(value)) invalidResponse();
  return value;
}

function readId(value: unknown): string {
  if (
    typeof value !== "string" ||
    value.length < 1 ||
    value.length > MAX_ID_LENGTH ||
    value !== value.trim() ||
    CONTROL_CHARACTER_PATTERN.test(value)
  ) {
    invalidResponse();
  }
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
    day > (daysInMonth[month - 1] ?? 0) ||
    Number(hourText) > 23 ||
    Number(minuteText) > 59 ||
    Number(secondText) > 59
  ) {
    invalidResponse();
  }
  return value;
}

function invalidArguments(): never {
  throw new GatewayCliPresetVersionDetailArgumentsError();
}

function invalidResponse(): never {
  throw new TypeError("Invalid preset version detail response.");
}
