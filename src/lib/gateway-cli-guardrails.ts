import { types as nodeUtilTypes } from "node:util";

const MAX_GUARDRAIL_ID_LENGTH = 200;
const MAX_GUARDRAIL_NAME_LENGTH = 200;
const ISO_TIMESTAMP_PATTERN =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/;

export type GatewayCliGuardrail = Readonly<{
  id: string;
  name: string;
  created_at: string;
  updated_at: string | null;
  limit_usd: number | null;
  reset_interval: "daily" | "weekly" | "monthly" | null;
  enforces_zdr: boolean;
  policy_counts: Readonly<{
    allowed_models: number;
    ignored_models: number;
    allowed_providers: number;
    ignored_providers: number;
    content_filters: number;
    content_filter_builtins: number;
  }>;
}>;

export type GatewayCliGuardrailsResponse = Readonly<{
  object: "list";
  data: ReadonlyArray<GatewayCliGuardrail>;
  has_more: boolean;
  limit: number;
  offset: number;
  total_count: number;
}>;

export function parseGatewayCliGuardrailsResponse(
  input: unknown,
  requestedLimit: number,
): GatewayCliGuardrailsResponse {
  if (
    !Number.isSafeInteger(requestedLimit) ||
    requestedLimit < 1 ||
    requestedLimit > 100
  ) {
    throw new RangeError("Guardrails limit must be an integer from 1 to 100");
  }

  const envelope = readPlainObject(input);
  const limit = readSafeInteger(readValue(envelope, "limit"), 1, 100);
  if (limit !== requestedLimit) invalidResponse();
  const offset = readSafeInteger(
    readValue(envelope, "offset"),
    0,
    Number.MAX_SAFE_INTEGER,
  );
  const totalCount = readSafeInteger(
    readValue(envelope, "total_count"),
    0,
    Number.MAX_SAFE_INTEGER,
  );
  const hasMore = readBoolean(readValue(envelope, "has_more"));
  const rows = readArray(readValue(envelope, "data"), limit);
  const data = Object.freeze(rows.map(parseGuardrail));

  if (hasMore !== offset + data.length < totalCount) invalidResponse();

  return Object.freeze({
    object: "list" as const,
    data,
    has_more: hasMore,
    limit,
    offset,
    total_count: totalCount,
  });
}

function parseGuardrail(value: unknown): GatewayCliGuardrail {
  const row = readPlainObject(value);
  const policyCounts = Object.freeze({
    allowed_models: readNullableArrayLength(
      readValue(row, "allowed_models"),
      200,
    ),
    ignored_models: readNullableArrayLength(
      readValue(row, "ignored_models"),
      200,
    ),
    allowed_providers: readNullableArrayLength(
      readValue(row, "allowed_providers"),
      200,
    ),
    ignored_providers: readNullableArrayLength(
      readValue(row, "ignored_providers"),
      200,
    ),
    content_filters: readNullableArrayLength(
      readValue(row, "content_filters"),
      50,
    ),
    content_filter_builtins: readNullableArrayLength(
      readValue(row, "content_filter_builtins"),
      50,
    ),
  });

  const zdrValues = [
    "enforce_zdr_anthropic",
    "enforce_zdr_google",
    "enforce_zdr_openai",
    "enforce_zdr_other",
    "enforce_zdr_xai",
  ].map((key) => readNullableBoolean(readValue(row, key)));

  return Object.freeze({
    id: readBoundedString(readValue(row, "id"), MAX_GUARDRAIL_ID_LENGTH),
    name: readBoundedString(
      readValue(row, "name"),
      MAX_GUARDRAIL_NAME_LENGTH,
    ),
    created_at: readIsoTimestamp(readValue(row, "created_at")),
    updated_at: readNullableIsoTimestamp(readValue(row, "updated_at")),
    limit_usd: readNullableNonnegativeNumber(readValue(row, "limit_usd")),
    reset_interval: readResetInterval(readValue(row, "reset_interval")),
    enforces_zdr: zdrValues.some((item) => item === true),
    policy_counts: policyCounts,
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

function readArray(value: unknown, maximum: number): unknown[] {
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

function readNullableArrayLength(value: unknown, maximum: number): number {
  return value === null ? 0 : readArray(value, maximum).length;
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

function readIsoTimestamp(value: unknown): string {
  const timestamp = readBoundedString(value, 40);
  if (
    !ISO_TIMESTAMP_PATTERN.test(timestamp) ||
    !Number.isFinite(Date.parse(timestamp))
  ) {
    invalidResponse();
  }
  return timestamp;
}

function readNullableIsoTimestamp(value: unknown): string | null {
  return value === null ? null : readIsoTimestamp(value);
}

function readNullableNonnegativeNumber(value: unknown): number | null {
  if (value === null) return null;
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) {
    invalidResponse();
  }
  return value;
}

function readResetInterval(
  value: unknown,
): GatewayCliGuardrail["reset_interval"] {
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

function readBoolean(value: unknown): boolean {
  if (typeof value !== "boolean") invalidResponse();
  return value;
}

function readSafeInteger(value: unknown, minimum: number, maximum: number) {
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

function invalidResponse(): never {
  throw new TypeError("Invalid guardrails response");
}
