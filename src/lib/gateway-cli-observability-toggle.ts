import { types as nodeUtilTypes } from "node:util";

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const MAX_PLAIN_DATA_DEPTH = 12;
const MAX_PLAIN_DATA_PROPERTIES = 256;

type DescriptorMap = Record<string, PropertyDescriptor>;

export type GatewayCliObservabilityToggleArguments = Readonly<{
  enabled: boolean;
  id: string;
}>;

export type GatewayCliObservabilityToggleReceipt = Readonly<{
  enabled: boolean;
  id: string;
  object: "observability_destination_update";
}>;

export type GatewayCliObservabilityToggleRequestInit = Readonly<{
  body: string;
  headers: Readonly<{ "content-type": "application/json" }>;
  method: "PATCH";
}>;

export class GatewayCliObservabilityToggleArgumentsError extends Error {
  override readonly name = "GatewayCliObservabilityToggleArgumentsError";
  readonly code = "invalid_arguments" as const;

  constructor() {
    super("Invalid observability-toggle arguments.");
  }
}

export class GatewayCliObservabilityToggleResponseError extends Error {
  override readonly name = "GatewayCliObservabilityToggleResponseError";
  readonly code = "invalid_response" as const;

  constructor() {
    super("Invalid observability-toggle response.");
  }
}

export function parseGatewayCliObservabilityToggleArguments(
  tokens: readonly string[],
): GatewayCliObservabilityToggleArguments {
  const values = readArgumentTokens(tokens);
  if (values[0] !== "--id" || values[2] !== "--enabled") {
    invalidArguments();
  }

  return Object.freeze({
    enabled: readEnabledToken(values[3]),
    id: readUuid(values[1], invalidArguments),
  });
}

export function buildGatewayCliObservabilityTogglePath(
  arguments_: GatewayCliObservabilityToggleArguments,
): string {
  const values = readToggleArgumentsObject(arguments_);
  return `/observability/destinations/${encodeURIComponent(values.id)}`;
}

export function buildGatewayCliObservabilityToggleRequestInit(
  arguments_: GatewayCliObservabilityToggleArguments,
): GatewayCliObservabilityToggleRequestInit {
  const values = readToggleArgumentsObject(arguments_);
  return Object.freeze({
    body: JSON.stringify({ enabled: values.enabled }),
    headers: Object.freeze({ "content-type": "application/json" as const }),
    method: "PATCH" as const,
  });
}

export function parseGatewayCliObservabilityToggleResponse(
  input: unknown,
): GatewayCliObservabilityToggleReceipt {
  assertPlainData(input, 0, new Set<object>());
  const envelope = readPlainObject(input, invalidResponse);
  const destination = readPlainObject(
    readValue(envelope, "data", invalidResponse),
    invalidResponse,
  );

  return Object.freeze({
    enabled: readBoolean(
      readValue(destination, "enabled", invalidResponse),
      invalidResponse,
    ),
    id: readUuid(
      readValue(destination, "id", invalidResponse),
      invalidResponse,
    ),
    object: "observability_destination_update" as const,
  });
}

function readArgumentTokens(
  tokens: readonly string[],
): readonly [string, string, string, string] {
  if (!Array.isArray(tokens) || nodeUtilTypes.isProxy(tokens))
    invalidArguments();

  try {
    const descriptors = Object.getOwnPropertyDescriptors(tokens);
    rejectUnexpectedKeysAndAccessors(
      tokens,
      ["0", "1", "2", "3", "length"],
      invalidArguments,
    );
    if (Object.getOwnPropertyDescriptor(tokens, "length")?.value !== 4) {
      invalidArguments();
    }

    const values = [0, 1, 2, 3].map((index) => {
      const descriptor = descriptors[index];
      if (
        !descriptor ||
        !("value" in descriptor) ||
        typeof descriptor.value !== "string"
      ) {
        invalidArguments();
      }
      return descriptor.value;
    });
    return values as [string, string, string, string];
  } catch {
    return invalidArguments();
  }
}

function readToggleArgumentsObject(
  input: unknown,
): GatewayCliObservabilityToggleArguments {
  const descriptors = readPlainObject(input, invalidArguments);
  rejectUnexpectedDescriptorKeys(
    descriptors,
    ["enabled", "id"],
    invalidArguments,
  );
  return {
    enabled: readBoolean(
      readValue(descriptors, "enabled", invalidArguments),
      invalidArguments,
    ),
    id: readUuid(
      readValue(descriptors, "id", invalidArguments),
      invalidArguments,
    ),
  };
}

function readEnabledToken(value: string): boolean {
  if (value === "true") return true;
  if (value === "false") return false;
  return invalidArguments();
}

function readPlainObject(value: unknown, fail: () => never): DescriptorMap {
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
    const descriptors = Object.getOwnPropertyDescriptors(value);
    rejectAccessorsAndSymbols(value, fail);
    if (Object.keys(descriptors).length > MAX_PLAIN_DATA_PROPERTIES) fail();
    return descriptors;
  } catch {
    return fail();
  }
}

function rejectUnexpectedKeysAndAccessors(
  value: object,
  allowedKeys: readonly string[],
  fail: () => never,
): void {
  const allowed = new Set(allowedKeys);
  for (const key of Reflect.ownKeys(value)) {
    if (typeof key !== "string" || !allowed.has(key)) fail();
    const descriptor = Object.getOwnPropertyDescriptor(value, key);
    if (!descriptor || "get" in descriptor || "set" in descriptor) fail();
  }
}

function rejectAccessorsAndSymbols(value: object, fail: () => never): void {
  for (const key of Reflect.ownKeys(value)) {
    if (typeof key !== "string") fail();
    const descriptor = Object.getOwnPropertyDescriptor(value, key);
    if (!descriptor || "get" in descriptor || "set" in descriptor) fail();
  }
}

function rejectUnexpectedDescriptorKeys(
  descriptors: DescriptorMap,
  allowedKeys: readonly string[],
  fail: () => never,
): void {
  const keys = Object.keys(descriptors);
  if (
    keys.length !== allowedKeys.length ||
    keys.some((key) => !allowedKeys.includes(key))
  ) {
    fail();
  }
}

function readValue(
  descriptors: DescriptorMap,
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

function readBoolean(value: unknown, fail: () => never): boolean {
  if (typeof value !== "boolean") fail();
  return value;
}

function assertPlainData(
  value: unknown,
  depth: number,
  ancestors: Set<object>,
): void {
  if (
    value === null ||
    typeof value === "string" ||
    typeof value === "boolean" ||
    (typeof value === "number" && Number.isFinite(value))
  ) {
    return;
  }
  if (typeof value !== "object" || nodeUtilTypes.isProxy(value)) {
    invalidResponse();
  }
  if (depth >= MAX_PLAIN_DATA_DEPTH || ancestors.has(value)) invalidResponse();

  try {
    const prototype = Object.getPrototypeOf(value);
    if (
      prototype !== Object.prototype &&
      prototype !== Array.prototype &&
      prototype !== null
    ) {
      invalidResponse();
    }
    const descriptors = Object.getOwnPropertyDescriptors(value);
    rejectAccessorsAndSymbols(value, invalidResponse);
    const keys = Object.keys(descriptors).filter((key) => key !== "length");
    if (keys.length > MAX_PLAIN_DATA_PROPERTIES) invalidResponse();

    ancestors.add(value);
    for (const key of keys) {
      const descriptor = descriptors[key];
      if (!descriptor || !("value" in descriptor)) invalidResponse();
      assertPlainData(descriptor.value, depth + 1, ancestors);
    }
    ancestors.delete(value);
  } catch {
    invalidResponse();
  }
}

function invalidArguments(): never {
  throw new GatewayCliObservabilityToggleArgumentsError();
}

function invalidResponse(): never {
  throw new GatewayCliObservabilityToggleResponseError();
}
