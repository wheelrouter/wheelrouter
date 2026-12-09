import { types as nodeUtilTypes } from "node:util";

const MAX_CATALOG_COUNT = 1_000_000;

export type GatewayCliModelCountResponse = Readonly<{
  data: Readonly<{
    aliases: number;
    count: number;
    filtered: boolean;
    providers: number;
    total: number;
  }>;
}>;

export function buildGatewayCliModelCountPath(): "/api/v1/models/count" {
  return "/api/v1/models/count";
}

export function parseGatewayCliModelCountResponse(
  input: unknown,
): GatewayCliModelCountResponse {
  const envelope = readPlainObject(input);
  const data = readPlainObject(readValue(envelope, "data"));
  const count = readCount(readValue(data, "count"));
  const total = readCount(readValue(data, "total"));
  const providers = readCount(readValue(data, "providers"));

  if (count > total || providers > count) invalidResponse();

  return Object.freeze({
    data: Object.freeze({
      aliases: readCount(readValue(data, "aliases")),
      count,
      filtered: readBoolean(readValue(data, "filtered")),
      providers,
      total,
    }),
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

function readCount(value: unknown): number {
  if (
    typeof value !== "number" ||
    !Number.isSafeInteger(value) ||
    value < 0 ||
    value > MAX_CATALOG_COUNT
  ) {
    invalidResponse();
  }
  return value;
}

function readBoolean(value: unknown): boolean {
  if (typeof value !== "boolean") invalidResponse();
  return value;
}

function invalidResponse(): never {
  throw new TypeError("Invalid model-count response");
}
