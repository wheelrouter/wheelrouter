import { types as nodeUtilTypes } from "node:util";

const MAX_OBJECT_PROPERTIES = 64;
const MAX_GUARDRAIL_NAME_LENGTH = 200;
const MAX_MODEL_POLICIES = 200;
const MAX_PROVIDER_POLICIES = 200;
const MAX_CONTENT_FILTERS = 50;
const MAX_LIMIT_USD = Number.MAX_SAFE_INTEGER;
const CONTROL_CHARACTER_PATTERN = /[\u0000-\u001f\u007f]/;
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const ISO_TIMESTAMP_PATTERN =
  /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.(\d{1,9}))?Z$/;

type StringPropertyDescriptors = Record<string, PropertyDescriptor>;

export type GatewayCliGuardrailDetailArguments = Readonly<{
  id: string;
}>;

export type GatewayCliGuardrailDetail = Readonly<{
  id: string;
  name: string;
  created_at: string;
  updated_at: string | null;
  limit_usd: number | null;
  reset_interval: "daily" | "weekly" | "monthly" | null;
  enforce_zdr_anthropic: boolean | null;
  enforce_zdr_google: boolean | null;
  enforce_zdr_openai: boolean | null;
  enforce_zdr_other: boolean | null;
  enforce_zdr_xai: boolean | null;
  policy_counts: Readonly<{
    allowed_models: number;
    allowed_providers: number;
    ignored_models: number;
    ignored_providers: number;
    content_filters: number;
    content_filter_builtins: number;
  }>;
}>;

export type GatewayCliGuardrailDetailResponse = Readonly<{
  data: GatewayCliGuardrailDetail;
}>;

export class GatewayCliGuardrailDetailArgumentsError extends Error {
  override readonly name = "GatewayCliGuardrailDetailArgumentsError";
  readonly code = "invalid_arguments" as const;

  constructor() {
    super("Invalid guardrail-detail arguments.");
  }
}

export function parseGatewayCliGuardrailDetailArguments(
  tokens: readonly string[],
): GatewayCliGuardrailDetailArguments {
  const values = readArgumentTokens(tokens);
  if (values[0] !== "--id") invalidArguments();
  return Object.freeze({ id: readUuid(values[1], invalidArguments) });
}

export function buildGatewayCliGuardrailDetailPath(
  arguments_: GatewayCliGuardrailDetailArguments,
): string {
  const descriptors = readPlainObject(arguments_, invalidArguments);
  if (Object.keys(descriptors).length !== 1) invalidArguments();
  const id = readUuid(readValue(descriptors, "id", invalidArguments), invalidArguments);
  return `/guardrails/${encodeURIComponent(id)}`;
}

export function parseGatewayCliGuardrailDetailResponse(
  input: unknown,
): GatewayCliGuardrailDetailResponse {
  const envelope = readPlainObject(input, invalidResponse);
  const row = readPlainObject(
    readValue(envelope, "data", invalidResponse),
    invalidResponse,
  );
  const policyCounts = Object.freeze({
    allowed_models: readNullableArrayLength(
      readValue(row, "allowed_models", invalidResponse),
      MAX_MODEL_POLICIES,
    ),
    allowed_providers: readNullableArrayLength(
      readValue(row, "allowed_providers", invalidResponse),
      MAX_PROVIDER_POLICIES,
    ),
    ignored_models: readNullableArrayLength(
      readValue(row, "ignored_models", invalidResponse),
      MAX_MODEL_POLICIES,
    ),
    ignored_providers: readNullableArrayLength(
      readValue(row, "ignored_providers", invalidResponse),
      MAX_PROVIDER_POLICIES,
    ),
    content_filters: readNullableArrayLength(
      readValue(row, "content_filters", invalidResponse),
      MAX_CONTENT_FILTERS,
    ),
    content_filter_builtins: readNullableArrayLength(
      readValue(row, "content_filter_builtins", invalidResponse),
      MAX_CONTENT_FILTERS,
    ),
  });

  const guardrail = Object.freeze({
    id: readUuid(readValue(row, "id", invalidResponse), invalidResponse),
    name: readText(
      readValue(row, "name", invalidResponse),
      MAX_GUARDRAIL_NAME_LENGTH,
    ),
    created_at: readTimestamp(readValue(row, "created_at", invalidResponse)),
    updated_at: readNullableTimestamp(
      readValue(row, "updated_at", invalidResponse),
    ),
    limit_usd: readNullableLimitUsd(
      readValue(row, "limit_usd", invalidResponse),
    ),
    reset_interval: readResetInterval(
      readValue(row, "reset_interval", invalidResponse),
    ),
    enforce_zdr_anthropic: readNullableBoolean(
      readValue(row, "enforce_zdr_anthropic", invalidResponse),
    ),
    enforce_zdr_google: readNullableBoolean(
      readValue(row, "enforce_zdr_google", invalidResponse),
    ),
    enforce_zdr_openai: readNullableBoolean(
      readValue(row, "enforce_zdr_openai", invalidResponse),
    ),
    enforce_zdr_other: readNullableBoolean(
      readValue(row, "enforce_zdr_other", invalidResponse),
    ),
    enforce_zdr_xai: readNullableBoolean(
      readValue(row, "enforce_zdr_xai", invalidResponse),
    ),
    policy_counts: policyCounts,
  });

  return Object.freeze({ data: guardrail });
}

function readArgumentTokens(tokens: readonly string[]): readonly [string, string] {
  if (!Array.isArray(tokens) || nodeUtilTypes.isProxy(tokens)) invalidArguments();
  try {
    const descriptors = Object.getOwnPropertyDescriptors(tokens);
    rejectAccessorsAndSymbols(tokens, invalidArguments);
    if (Object.getOwnPropertyDescriptor(tokens, "length")?.value !== 2) {
      invalidArguments();
    }
    rejectUnexpectedArrayProperties(descriptors, 2, invalidArguments);
    const first = descriptors[0];
    const second = descriptors[1];
    if (
      !first ||
      !("value" in first) ||
      typeof first.value !== "string" ||
      !second ||
      !("value" in second) ||
      typeof second.value !== "string"
    ) {
      invalidArguments();
    }
    return [first.value, second.value];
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

function readUuid(value: unknown, fail: () => never): string {
  if (typeof value !== "string" || !UUID_PATTERN.test(value)) fail();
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

function readArrayLength(value: unknown, maximum: number): number {
  if (!Array.isArray(value) || nodeUtilTypes.isProxy(value)) invalidResponse();
  try {
    const descriptors = Object.getOwnPropertyDescriptors(value);
    rejectAccessorsAndSymbols(value, invalidResponse);
    const length = Object.getOwnPropertyDescriptor(value, "length")?.value;
    if (!Number.isSafeInteger(length) || length < 0 || length > maximum) {
      invalidResponse();
    }
    rejectUnexpectedArrayProperties(descriptors, length, invalidResponse);
    for (let index = 0; index < length; index += 1) {
      const descriptor = descriptors[index];
      if (!descriptor || !("value" in descriptor)) invalidResponse();
    }
    return length;
  } catch {
    return invalidResponse();
  }
}

function rejectUnexpectedArrayProperties(
  descriptors: StringPropertyDescriptors,
  length: number,
  fail: () => never,
): void {
  if (Object.keys(descriptors).length !== length + 1) fail();
  for (const key of Object.keys(descriptors)) {
    if (key === "length") continue;
    const index = Number(key);
    if (!Number.isSafeInteger(index) || index < 0 || index >= length || String(index) !== key) {
      fail();
    }
  }
}

function readNullableArrayLength(value: unknown, maximum: number): number {
  return value === null ? 0 : readArrayLength(value, maximum);
}

function readNullableLimitUsd(value: unknown): number | null {
  if (value === null) return null;
  if (
    typeof value !== "number" ||
    !Number.isFinite(value) ||
    value < 0 ||
    value > MAX_LIMIT_USD
  ) {
    invalidResponse();
  }
  return value;
}

function readResetInterval(
  value: unknown,
): GatewayCliGuardrailDetail["reset_interval"] {
  if (value === null) return null;
  if (value !== "daily" && value !== "weekly" && value !== "monthly") {
    invalidResponse();
  }
  return value;
}

function readNullableBoolean(value: unknown): boolean | null {
  if (value !== null && typeof value !== "boolean") invalidResponse();
  return value;
}

function readNullableTimestamp(value: unknown): string | null {
  return value === null ? null : readTimestamp(value);
}

function readTimestamp(value: unknown): string {
  if (typeof value !== "string" || value.length > 40) invalidResponse();
  const match = ISO_TIMESTAMP_PATTERN.exec(value);
  if (!match || !Number.isFinite(Date.parse(value))) invalidResponse();
  const [, yearText, monthText, dayText, hourText, minuteText, secondText] = match;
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
  throw new GatewayCliGuardrailDetailArgumentsError();
}

function invalidResponse(): never {
  throw new TypeError("Invalid guardrail detail response.");
}
