import { types as nodeUtilTypes } from "node:util";

const MAX_INCIDENT_TEXT_LENGTH = 2_000;
const MAX_INCIDENT_ID_LENGTH = 200;
const MAX_PROVIDER_LENGTH = 120;
const MAX_INCIDENTS_RESPONSE_ENTRIES = 100;
const PROVIDER_SLUG_PATTERN = /^[a-z0-9._-]{1,120}$/;
const ISO_TIMESTAMP_PATTERN =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/;

export type GatewayCliIncident = Readonly<{
  body: string | null;
  created_at: string;
  id: string;
  provider: string;
  resolved_at: string | null;
  severity: "healthy" | "ready" | "slow" | "degraded";
  source: "manual" | "system";
  started_at: string;
  status: "active" | "resolved";
  title: string;
  updated_at: string;
}>;

export type GatewayCliIncidentsResponse = Readonly<{
  object: "list";
  data: ReadonlyArray<GatewayCliIncident>;
  filters: Readonly<{
    provider: string | null;
    severity: string | null;
    status: "active" | "resolved" | null;
  }>;
  has_more: boolean;
  limit: number;
  offset: number;
  total: number;
}>;

export function parseGatewayCliIncidentsResponse(
  input: unknown,
  requestedLimit: number,
): GatewayCliIncidentsResponse {
  if (
    !Number.isSafeInteger(requestedLimit) ||
    requestedLimit < 1 ||
    requestedLimit > 100
  ) {
    throw new RangeError("Incidents limit must be an integer from 1 to 100");
  }
  const envelope = readPlainObject(input);
  const object = readValue(envelope, "object");
  if (object !== "list") invalidResponse();

  const limit = readSafeInteger(readValue(envelope, "limit"), 1, 100);
  if (limit !== requestedLimit) invalidResponse();
  const offset = readSafeInteger(readValue(envelope, "offset"), 0, 10_000);
  const total = readSafeInteger(
    readValue(envelope, "total"),
    0,
    Number.MAX_SAFE_INTEGER,
  );
  const hasMore = readValue(envelope, "has_more");
  if (typeof hasMore !== "boolean") invalidResponse();

  const rows = readArray(readValue(envelope, "data"));
  if (rows.length > limit) invalidResponse();
  const data = Object.freeze(rows.map(parseIncident));
  if (hasMore !== offset + data.length < total) invalidResponse();

  return Object.freeze({
    object: "list" as const,
    data,
    filters: parseFilters(readValue(envelope, "filters")),
    has_more: hasMore,
    limit,
    offset,
    total,
  });
}

function parseIncident(value: unknown): GatewayCliIncident {
  const row = readPlainObject(value);
  const startedAt = readIsoTimestamp(readValue(row, "started_at"));
  const resolvedAt = readNullableIsoTimestamp(readValue(row, "resolved_at"));
  const status = readStatus(readValue(row, "status"));
  if (
    (status === "active" && resolvedAt !== null) ||
    (status === "resolved" && resolvedAt === null) ||
    (resolvedAt !== null && Date.parse(resolvedAt) < Date.parse(startedAt))
  ) {
    invalidResponse();
  }

  return Object.freeze({
    body: readNullableBoundedString(
      readValue(row, "body"),
      MAX_INCIDENT_TEXT_LENGTH,
    ),
    created_at: readIsoTimestamp(readValue(row, "created_at")),
    id: readBoundedString(readValue(row, "id"), MAX_INCIDENT_ID_LENGTH),
    provider: readProvider(readValue(row, "provider")),
    resolved_at: resolvedAt,
    severity: readSeverity(readValue(row, "severity")),
    source: readSource(readValue(row, "source")),
    started_at: startedAt,
    status,
    title: readBoundedString(readValue(row, "title"), 160),
    updated_at: readIsoTimestamp(readValue(row, "updated_at")),
  });
}

function parseFilters(value: unknown): GatewayCliIncidentsResponse["filters"] {
  const filters = readPlainObject(value);
  const providerValue = readValue(filters, "provider");
  const severityValue = readValue(filters, "severity");
  const statusValue = readValue(filters, "status");

  return Object.freeze({
    provider: providerValue === null ? null : readProvider(providerValue),
    severity: severityValue === null ? null : readSeverity(severityValue),
    status: statusValue === null ? null : readStatus(statusValue),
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

function readArray(value: unknown): unknown[] {
  if (!Array.isArray(value) || nodeUtilTypes.isProxy(value)) invalidResponse();
  try {
    const descriptors = Object.getOwnPropertyDescriptors(value);
    for (const descriptor of Object.values(descriptors)) {
      if ("get" in descriptor || "set" in descriptor) invalidResponse();
    }
    const length = value.length;
    if (
      typeof length !== "number" ||
      !Number.isSafeInteger(length) ||
      length < 0 ||
      length > MAX_INCIDENTS_RESPONSE_ENTRIES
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

function readValue(descriptors: PropertyDescriptorMap, key: string): unknown {
  const descriptor = descriptors[key];
  if (!descriptor || !("value" in descriptor)) invalidResponse();
  return descriptor.value;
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

function readNullableBoundedString(
  value: unknown,
  maximum: number,
): string | null {
  return value === null ? null : readBoundedString(value, maximum);
}

function readProvider(value: unknown): string {
  const provider = readBoundedString(value, MAX_PROVIDER_LENGTH);
  if (!PROVIDER_SLUG_PATTERN.test(provider)) invalidResponse();
  return provider;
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

function readSeverity(value: unknown): GatewayCliIncident["severity"] {
  if (
    value !== "healthy" &&
    value !== "ready" &&
    value !== "slow" &&
    value !== "degraded"
  ) {
    invalidResponse();
  }
  return value;
}

function readSource(value: unknown): GatewayCliIncident["source"] {
  if (value !== "manual" && value !== "system") invalidResponse();
  return value;
}

function readStatus(value: unknown): GatewayCliIncident["status"] {
  if (value !== "active" && value !== "resolved") invalidResponse();
  return value;
}

function readSafeInteger(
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

function invalidResponse(): never {
  throw new TypeError("Invalid incidents response");
}
