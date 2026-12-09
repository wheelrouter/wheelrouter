import { types as nodeUtilTypes } from "node:util";

const MAX_TIMESTAMP_LENGTH = 64;
const MAX_COMMIT_LENGTH = 64;
const ISO_TIMESTAMP_PATTERN =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/;
const GIT_COMMIT_PATTERN = /^[a-f0-9]{7,64}$/i;

export type GatewayCliReadinessResponse = Readonly<{
  checked_at: string;
  checks: Readonly<{
    database: "ready" | "unavailable";
    server: "ready";
  }>;
  commit: string | null;
  object: "deployment_readiness";
  status: "ready" | "unavailable";
}>;

export function buildGatewayCliReadinessPath(): "/api/readiness" {
  return "/api/readiness";
}

export function parseGatewayCliReadinessResponse(
  input: unknown,
): GatewayCliReadinessResponse {
  const envelope = readPlainObject(input);
  if (readValue(envelope, "object") !== "deployment_readiness") {
    invalidResponse();
  }

  const checks = readPlainObject(readValue(envelope, "checks"));
  const database = readDatabaseStatus(readValue(checks, "database"));
  const server = readServerStatus(readValue(checks, "server"));
  const status = readReadinessStatus(readValue(envelope, "status"));

  if (
    (status === "ready" && database !== "ready") ||
    (status === "unavailable" && database !== "unavailable")
  ) {
    invalidResponse();
  }

  return Object.freeze({
    checked_at: readTimestamp(readValue(envelope, "checked_at")),
    checks: Object.freeze({ database, server }),
    commit: readCommit(readValue(envelope, "commit")),
    object: "deployment_readiness" as const,
    status,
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
    value.length === 0 ||
    value.length > MAX_TIMESTAMP_LENGTH ||
    !ISO_TIMESTAMP_PATTERN.test(value) ||
    Number.isNaN(Date.parse(value))
  ) {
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

function readDatabaseStatus(value: unknown): "ready" | "unavailable" {
  if (value !== "ready" && value !== "unavailable") invalidResponse();
  return value;
}

function readServerStatus(value: unknown): "ready" {
  if (value !== "ready") invalidResponse();
  return value;
}

function readReadinessStatus(value: unknown): "ready" | "unavailable" {
  if (value !== "ready" && value !== "unavailable") invalidResponse();
  return value;
}

function invalidResponse(): never {
  throw new Error("Gateway returned an invalid readiness response.");
}
