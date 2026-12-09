import { types as nodeUtilTypes } from "node:util";

const MAX_APPS_RESPONSE_ENTRIES = 10_000;
const MAX_APP_TEXT_LENGTH = 512;
const MAX_TOKEN_TEXT_LENGTH = 100;
const NONNEGATIVE_INTEGER_PATTERN = /^(?:0|[1-9]\d*)$/;

export type GatewayCliAppRanking = Readonly<{
  app_name: string;
  rank: number;
  top_model: string | null;
  top_model_tokens: string;
  top_provider: string | null;
  top_provider_tokens: string;
  total_requests: number;
  total_tokens: string;
}>;

export type GatewayCliAppsResponse = Readonly<{
  object: "list";
  data: ReadonlyArray<GatewayCliAppRanking>;
}>;

export function parseGatewayCliAppsResponse(
  input: unknown,
  limit: number,
): GatewayCliAppsResponse {
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > 100) {
    throw new RangeError("App rankings limit must be an integer from 1 to 100");
  }

  const envelope = readPlainObject(input);
  const data = readValue(envelope, "data");
  const rows = readArray(data);
  const projected: GatewayCliAppRanking[] = [];

  for (let index = 0; index < rows.length; index += 1) {
    const row = parseAppRanking(rows[index]);
    if (projected.length < limit) projected.push(row);
  }

  return Object.freeze({
    object: "list" as const,
    data: Object.freeze(projected),
  });
}

function parseAppRanking(value: unknown): GatewayCliAppRanking {
  const row = readPlainObject(value);
  return Object.freeze({
    app_name: readText(readValue(row, "app_name")),
    rank: readPositiveSafeInteger(readValue(row, "rank")),
    top_model: readNullableText(readValue(row, "top_model")),
    top_model_tokens: readTokenCount(readValue(row, "top_model_tokens")),
    top_provider: readNullableText(readValue(row, "top_provider")),
    top_provider_tokens: readTokenCount(readValue(row, "top_provider_tokens")),
    total_requests: readNonnegativeSafeInteger(
      readValue(row, "total_requests"),
    ),
    total_tokens: readTokenCount(readValue(row, "total_tokens")),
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

function readArray(value: unknown): unknown[] {
  if (!Array.isArray(value) || nodeUtilTypes.isProxy(value)) invalidResponse();
  let descriptors: ReturnType<typeof Object.getOwnPropertyDescriptors>;
  try {
    descriptors = Object.getOwnPropertyDescriptors(value);
    for (const descriptor of Object.values(descriptors)) {
      if ("get" in descriptor || "set" in descriptor) invalidResponse();
    }
  } catch {
    return invalidResponse();
  }

  const length = descriptors.length?.value;
  if (
    typeof length !== "number" ||
    !Number.isSafeInteger(length) ||
    length < 0 ||
    length > MAX_APPS_RESPONSE_ENTRIES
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
}

function readText(value: unknown): string {
  if (
    typeof value !== "string" ||
    value.length === 0 ||
    value.length > MAX_APP_TEXT_LENGTH
  ) {
    invalidResponse();
  }
  return value;
}

function readNullableText(value: unknown): string | null {
  return value === null ? null : readText(value);
}

function readTokenCount(value: unknown): string {
  if (
    typeof value !== "string" ||
    value.length > MAX_TOKEN_TEXT_LENGTH ||
    !NONNEGATIVE_INTEGER_PATTERN.test(value)
  ) {
    invalidResponse();
  }
  return value;
}

function readPositiveSafeInteger(value: unknown): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 1) {
    invalidResponse();
  }
  return value;
}

function readNonnegativeSafeInteger(value: unknown): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0) {
    invalidResponse();
  }
  return value;
}

function invalidResponse(): never {
  throw new TypeError("Invalid app rankings response");
}
