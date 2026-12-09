import { types as nodeUtilTypes } from "node:util";

const MAX_CHANNELS = 1_000;
const MAX_ID_LENGTH = 160;
const MAX_NAME_LENGTH = 120;
const MAX_TOKEN_LENGTH = 160;
const MAX_REGIONS = 50;
const MAX_SUPPORTED_MODELS = 100;
const TOKEN_PATTERN = /^[a-z0-9][a-z0-9._:/-]*$/i;
const ISO_TIMESTAMP_PATTERN =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/;

export type GatewayCliProviderChannel = Readonly<{
  created_at: string;
  data_policy: "standard" | "configurable" | "zero-data-retention";
  failure_count: number;
  features: Readonly<{
    streaming: boolean;
    structured_outputs: boolean;
    tools: boolean;
  }>;
  id: string;
  key_configured: boolean;
  last_error_code: "provider_request_failed" | null;
  last_healthy_at: string | null;
  name: string;
  next_recovery_probe_at: string | null;
  priority: number;
  provider: string;
  recovery_probe_due: boolean;
  regions: ReadonlyArray<string>;
  routing_group: string;
  status: "enabled" | "degraded" | "disabled";
  supported_models: ReadonlyArray<string>;
  updated_at: string;
  weight: number;
}>;

export type GatewayCliProviderChannelsResponse = Readonly<{
  data: ReadonlyArray<GatewayCliProviderChannel>;
  object: "list";
}>;

export function parseGatewayCliProviderChannelsResponse(
  input: unknown,
): GatewayCliProviderChannelsResponse {
  const envelope = readPlainObject(input);
  if (readValue(envelope, "object") !== "list") invalidResponse();

  return Object.freeze({
    data: readArray(readValue(envelope, "data"), MAX_CHANNELS, parseChannel),
    object: "list" as const,
  });
}

function parseChannel(value: unknown): GatewayCliProviderChannel {
  const channel = readPlainObject(value);
  const features = readPlainObject(readValue(channel, "features"));

  return Object.freeze({
    created_at: readTimestamp(readValue(channel, "created_at")),
    data_policy: readDataPolicy(readValue(channel, "data_policy")),
    failure_count: readBoundedInteger(
      readValue(channel, "failure_count"),
      0,
      1_000,
    ),
    features: Object.freeze({
      streaming: readBoolean(readValue(features, "streaming")),
      structured_outputs: readBoolean(
        readValue(features, "structured_outputs"),
      ),
      tools: readBoolean(readValue(features, "tools")),
    }),
    id: readText(readValue(channel, "id"), MAX_ID_LENGTH),
    key_configured: readBoolean(readValue(channel, "key_configured")),
    last_error_code: readLastErrorCode(
      readValue(channel, "last_error_code"),
    ),
    last_healthy_at: readNullableTimestamp(
      readValue(channel, "last_healthy_at"),
    ),
    name: readText(readValue(channel, "name"), MAX_NAME_LENGTH),
    next_recovery_probe_at: readNullableTimestamp(
      readValue(channel, "next_recovery_probe_at"),
    ),
    priority: readBoundedInteger(readValue(channel, "priority"), 0, 10_000),
    provider: readToken(readValue(channel, "provider"), 80),
    recovery_probe_due: readBoolean(
      readValue(channel, "recovery_probe_due"),
    ),
    regions: readStringArray(
      readValue(channel, "regions"),
      MAX_REGIONS,
      80,
    ),
    routing_group: readToken(readValue(channel, "routing_group"), 80),
    status: readStatus(readValue(channel, "status")),
    supported_models: readStringArray(
      readValue(channel, "supported_models"),
      MAX_SUPPORTED_MODELS,
      MAX_TOKEN_LENGTH,
    ),
    updated_at: readTimestamp(readValue(channel, "updated_at")),
    weight: readBoundedInteger(readValue(channel, "weight"), 0, 10_000),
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

function readArray<T>(
  value: unknown,
  maximumLength: number,
  parseItem: (item: unknown) => T,
): ReadonlyArray<T> {
  if (!Array.isArray(value) || nodeUtilTypes.isProxy(value)) invalidResponse();
  try {
    rejectAccessors(Object.values(Object.getOwnPropertyDescriptors(value)));
    const lengthDescriptor = Object.getOwnPropertyDescriptor(value, "length");
    const length = lengthDescriptor?.value;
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
      const descriptor = Object.getOwnPropertyDescriptor(value, String(index));
      if (!descriptor || !("value" in descriptor)) invalidResponse();
      output.push(parseItem(descriptor.value));
    }
    return Object.freeze(output);
  } catch {
    return invalidResponse();
  }
}

function readStringArray(
  value: unknown,
  maximumLength: number,
  maximumItemLength: number,
): ReadonlyArray<string> {
  return readArray(value, maximumLength, (item) =>
    readToken(item, maximumItemLength),
  );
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

function readText(value: unknown, maximumLength: number): string {
  if (
    typeof value !== "string" ||
    value.length === 0 ||
    value.length > maximumLength
  ) {
    invalidResponse();
  }
  return value;
}

function readToken(value: unknown, maximumLength: number): string {
  const token = readText(value, maximumLength);
  if (!TOKEN_PATTERN.test(token)) invalidResponse();
  return token;
}

function readBoolean(value: unknown): boolean {
  if (typeof value !== "boolean") invalidResponse();
  return value;
}

function readBoundedInteger(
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

function readTimestamp(value: unknown): string {
  const timestamp = readText(value, 64);
  if (
    !ISO_TIMESTAMP_PATTERN.test(timestamp) ||
    !Number.isFinite(Date.parse(timestamp))
  ) {
    invalidResponse();
  }
  return timestamp;
}

function readNullableTimestamp(value: unknown): string | null {
  return value === null ? null : readTimestamp(value);
}

function readStatus(value: unknown): GatewayCliProviderChannel["status"] {
  if (value !== "enabled" && value !== "degraded" && value !== "disabled") {
    invalidResponse();
  }
  return value;
}

function readDataPolicy(
  value: unknown,
): GatewayCliProviderChannel["data_policy"] {
  if (
    value !== "standard" &&
    value !== "configurable" &&
    value !== "zero-data-retention"
  ) {
    invalidResponse();
  }
  return value;
}

function readLastErrorCode(
  value: unknown,
): GatewayCliProviderChannel["last_error_code"] {
  if (value !== null && value !== "provider_request_failed") {
    invalidResponse();
  }
  return value;
}

function invalidResponse(): never {
  throw new TypeError("Invalid provider-channels response");
}
