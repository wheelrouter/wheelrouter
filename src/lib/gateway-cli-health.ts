import { types as nodeUtilTypes } from "node:util";

const MAX_TIMESTAMP_LENGTH = 32;
const MAX_COMMIT_LENGTH = 64;
const ISO_UTC_TIMESTAMP_PATTERN =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;
const GIT_COMMIT_PATTERN = /^[a-f0-9]{7,64}$/i;

export type GatewayCliHealthResponse = Readonly<{
  checked_at: string;
  commit: string | null;
  object: "deployment_liveness";
  status: "ok";
}>;

export function buildGatewayCliHealthPath(): "/api/health" {
  return "/api/health";
}

export function parseGatewayCliHealthResponse(
  input: unknown,
): GatewayCliHealthResponse {
  const envelope = readPlainObject(input);

  if (readValue(envelope, "object") !== "deployment_liveness") {
    invalidResponse();
  }
  if (readValue(envelope, "status") !== "ok") invalidResponse();

  return Object.freeze({
    checked_at: readTimestamp(readValue(envelope, "checked_at")),
    commit: readCommit(readValue(envelope, "commit")),
    object: "deployment_liveness" as const,
    status: "ok" as const,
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

function readTimestamp(value: unknown): string {
  if (
    typeof value !== "string" ||
    value.length > MAX_TIMESTAMP_LENGTH ||
    !ISO_UTC_TIMESTAMP_PATTERN.test(value)
  ) {
    invalidResponse();
  }

  try {
    if (new Date(value).toISOString() !== value) invalidResponse();
  } catch {
    invalidResponse();
  }
  return value;
}

function readCommit(value: unknown): string | null {
  if (value === null) return null;
  if (
    typeof value !== "string" ||
    value.length > MAX_COMMIT_LENGTH ||
    !GIT_COMMIT_PATTERN.test(value)
  ) {
    invalidResponse();
  }
  return value;
}

function invalidResponse(): never {
  throw new TypeError("Invalid health response");
}
