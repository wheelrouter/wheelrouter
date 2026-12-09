import { types as nodeUtilTypes } from "node:util";

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export type GatewayCliObservabilityDeleteArguments = Readonly<{
  confirm: string;
  id: string;
}>;

export type GatewayCliObservabilityDeleteReceipt = Readonly<{
  deleted: true;
  id: string;
  object: "observability_destination_delete";
}>;

export class GatewayCliObservabilityDeleteArgumentsError extends Error {
  override readonly name = "GatewayCliObservabilityDeleteArgumentsError";
  readonly code = "invalid_arguments" as const;

  constructor() {
    super("Invalid observability-delete arguments.");
  }
}

export function parseGatewayCliObservabilityDeleteArguments(
  tokens: readonly string[],
): GatewayCliObservabilityDeleteArguments {
  const values = readArgumentTokens(tokens);
  if (values[0] !== "--id" || values[2] !== "--confirm") {
    invalidArguments();
  }

  const id = readUuid(values[1], invalidArguments);
  const confirm = readUuid(values[3], invalidArguments);
  if (confirm !== id) invalidArguments();

  return Object.freeze({ confirm, id });
}

export function buildGatewayCliObservabilityDeletePath(
  arguments_: GatewayCliObservabilityDeleteArguments,
): string {
  const descriptors = readPlainObject(arguments_, invalidArguments);
  requireExactKeys(descriptors, ["confirm", "id"], invalidArguments);
  const id = readUuid(readValue(descriptors, "id", invalidArguments), invalidArguments);
  const confirm = readUuid(
    readValue(descriptors, "confirm", invalidArguments),
    invalidArguments,
  );
  if (confirm !== id) invalidArguments();
  return `/observability/destinations/${encodeURIComponent(id)}`;
}

export function buildGatewayCliObservabilityDeleteRequestInit(): Readonly<RequestInit> {
  return Object.freeze({ method: "DELETE" as const });
}

export function parseGatewayCliObservabilityDeleteResponse(
  input: unknown,
  arguments_: GatewayCliObservabilityDeleteArguments,
): GatewayCliObservabilityDeleteReceipt {
  const argumentDescriptors = readPlainObject(arguments_, invalidArguments);
  requireExactKeys(argumentDescriptors, ["confirm", "id"], invalidArguments);
  const id = readUuid(
    readValue(argumentDescriptors, "id", invalidArguments),
    invalidArguments,
  );
  const confirm = readUuid(
    readValue(argumentDescriptors, "confirm", invalidArguments),
    invalidArguments,
  );
  if (confirm !== id) invalidArguments();

  const response = readPlainObject(input, invalidResponse);
  requireExactKeys(response, ["deleted"], invalidResponse);
  if (readValue(response, "deleted", invalidResponse) !== true) {
    invalidResponse();
  }

  return Object.freeze({
    deleted: true as const,
    id,
    object: "observability_destination_delete" as const,
  });
}

function readArgumentTokens(
  tokens: readonly string[],
): readonly [string, string, string, string] {
  if (!Array.isArray(tokens) || nodeUtilTypes.isProxy(tokens)) {
    invalidArguments();
  }

  try {
    rejectAccessorsAndSymbols(tokens, invalidArguments);
    const descriptors = Object.getOwnPropertyDescriptors(tokens);
    if (Object.getOwnPropertyDescriptor(tokens, "length")?.value !== 4) {
      invalidArguments();
    }
    if (Object.keys(descriptors).length !== 5) invalidArguments();

    const values: string[] = [];
    for (let index = 0; index < 4; index += 1) {
      const descriptor = descriptors[String(index)];
      if (
        !descriptor ||
        !("value" in descriptor) ||
        typeof descriptor.value !== "string"
      ) {
        invalidArguments();
      }
      values.push(descriptor.value);
    }
    return values as [string, string, string, string];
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
    return Object.getOwnPropertyDescriptors(value);
  } catch {
    return fail();
  }
}

function rejectAccessorsAndSymbols(value: object, fail: () => never): void {
  for (const key of Reflect.ownKeys(value)) {
    if (typeof key !== "string") fail();
    const descriptor = Object.getOwnPropertyDescriptor(value, key);
    if (!descriptor || "get" in descriptor || "set" in descriptor) fail();
  }
}

function requireExactKeys(
  descriptors: PropertyDescriptorMap,
  expected: readonly string[],
  fail: () => never,
): void {
  const keys = Object.keys(descriptors);
  if (
    keys.length !== expected.length ||
    expected.some((key) => !Object.prototype.hasOwnProperty.call(descriptors, key))
  ) {
    fail();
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

function invalidArguments(): never {
  throw new GatewayCliObservabilityDeleteArgumentsError();
}

function invalidResponse(): never {
  throw new TypeError("Invalid observability-delete response.");
}
