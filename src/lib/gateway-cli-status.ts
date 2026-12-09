import { types as nodeUtilTypes } from "node:util";

const MAX_PROVIDERS = 1_000;
const MAX_INCIDENTS = 100;
const MAX_TEXT_LENGTH = 512;
const MAX_INCIDENT_BODY_LENGTH = 4_096;
const MAX_URL_LENGTH = 2_048;
const MAX_TIMESTAMP_LENGTH = 64;
const RFC3339_TIMESTAMP =
  /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/;

export type GatewayCliStatusSeverity =
  | "healthy"
  | "degraded"
  | "slow"
  | "ready";

export type GatewayCliProviderStatus = Readonly<{
  avgLatencyMs: number | null;
  errorRate: number;
  lastSeenAt: string | null;
  provider: string;
  requests: number;
  status: GatewayCliStatusSeverity;
}>;

export type GatewayCliStatusIncident = Readonly<{
  body: string | null;
  provider: string;
  resolvedAt: string | null;
  severity: GatewayCliStatusSeverity;
  source: "manual" | "system";
  startedAt: string;
  title: string;
}>;

export type GatewayCliStatusResponse = Readonly<{
  generated_at: string;
  incidents: ReadonlyArray<GatewayCliStatusIncident>;
  links: Readonly<{
    rss: string;
    self: string;
    status_page: string;
  }>;
  object: "status";
  providers: ReadonlyArray<GatewayCliProviderStatus>;
  summary: Readonly<{
    avgLatencyMs: number | null;
    completedDayRequests: number;
    errorRate: number;
    systemStatus: GatewayCliStatusSeverity;
    totalProviders: number;
  }>;
  version: "v1";
}>;

export function buildGatewayCliStatusPath(): "/api/status" {
  return "/api/status";
}

export function parseGatewayCliStatusResponse(
  input: unknown,
): GatewayCliStatusResponse {
  const envelope = readPlainObject(input);
  if (readValue(envelope, "object") !== "status") invalidResponse();
  if (readValue(envelope, "version") !== "v1") invalidResponse();

  const summary = readPlainObject(readValue(envelope, "summary"));
  const links = readPlainObject(readValue(envelope, "links"));

  return Object.freeze({
    generated_at: readTimestamp(readValue(envelope, "generated_at")),
    incidents: readArray(
      readValue(envelope, "incidents"),
      MAX_INCIDENTS,
      parseIncident,
    ),
    links: Object.freeze({
      rss: readPublicUrl(readValue(links, "rss")),
      self: readPublicUrl(readValue(links, "self")),
      status_page: readPublicUrl(readValue(links, "status_page")),
    }),
    object: "status" as const,
    providers: readArray(
      readValue(envelope, "providers"),
      MAX_PROVIDERS,
      parseProvider,
    ),
    summary: Object.freeze({
      avgLatencyMs: readNullableNonnegativeFiniteNumber(
        readValue(summary, "avgLatencyMs"),
      ),
      completedDayRequests: readNonnegativeSafeInteger(
        readValue(summary, "completedDayRequests"),
      ),
      errorRate: readRate(readValue(summary, "errorRate")),
      systemStatus: readSeverity(readValue(summary, "systemStatus")),
      totalProviders: readNonnegativeSafeInteger(
        readValue(summary, "totalProviders"),
      ),
    }),
    version: "v1" as const,
  });
}

function parseProvider(value: unknown): GatewayCliProviderStatus {
  const provider = readPlainObject(value);
  return Object.freeze({
    avgLatencyMs: readNullableNonnegativeFiniteNumber(
      readValue(provider, "avgLatencyMs"),
    ),
    errorRate: readRate(readValue(provider, "errorRate")),
    lastSeenAt: readNullableTimestamp(readValue(provider, "lastSeenAt")),
    provider: readText(readValue(provider, "provider")),
    requests: readNonnegativeSafeInteger(readValue(provider, "requests")),
    status: readSeverity(readValue(provider, "status")),
  });
}

function parseIncident(value: unknown): GatewayCliStatusIncident {
  const incident = readPlainObject(value);
  return Object.freeze({
    body: readNullableText(
      readValue(incident, "body"),
      MAX_INCIDENT_BODY_LENGTH,
    ),
    provider: readText(readValue(incident, "provider")),
    resolvedAt: readNullableTimestamp(readValue(incident, "resolvedAt")),
    severity: readSeverity(readValue(incident, "severity")),
    source: readIncidentSource(readValue(incident, "source")),
    startedAt: readTimestamp(readValue(incident, "startedAt")),
    title: readText(readValue(incident, "title")),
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
    rejectAccessors(value);
    const descriptors = Object.getOwnPropertyDescriptors(value);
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

function readArray<T>(
  value: unknown,
  maximumLength: number,
  parseItem: (item: unknown) => T,
): ReadonlyArray<T> {
  if (!Array.isArray(value) || nodeUtilTypes.isProxy(value)) invalidResponse();

  let descriptors: Record<string, PropertyDescriptor>;
  try {
    rejectAccessors(value);
    descriptors = Object.getOwnPropertyDescriptors(value);
  } catch {
    return invalidResponse();
  }

  const length = descriptors.length?.value;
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
    const descriptor = descriptors[index];
    if (!descriptor || !("value" in descriptor)) invalidResponse();
    output.push(parseItem(descriptor.value));
  }
  return Object.freeze(output);
}

function rejectAccessors(value: object): void {
  for (const key of Reflect.ownKeys(value)) {
    const descriptor = Object.getOwnPropertyDescriptor(value, key);
    if (!descriptor || "get" in descriptor || "set" in descriptor) {
      invalidResponse();
    }
  }
}

function readText(value: unknown, maximumLength = MAX_TEXT_LENGTH): string {
  if (
    typeof value !== "string" ||
    value.length === 0 ||
    value.length > maximumLength
  ) {
    invalidResponse();
  }
  return value;
}

function readNullableText(
  value: unknown,
  maximumLength: number,
): string | null {
  return value === null ? null : readText(value, maximumLength);
}

function readNonnegativeSafeInteger(value: unknown): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0) {
    invalidResponse();
  }
  return value;
}

function readNullableNonnegativeFiniteNumber(value: unknown): number | null {
  if (value === null) return null;
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) {
    invalidResponse();
  }
  return value;
}

function readRate(value: unknown): number {
  if (
    typeof value !== "number" ||
    !Number.isFinite(value) ||
    value < 0 ||
    value > 1
  ) {
    invalidResponse();
  }
  return value;
}

function readSeverity(value: unknown): GatewayCliStatusSeverity {
  if (
    value !== "healthy" &&
    value !== "degraded" &&
    value !== "slow" &&
    value !== "ready"
  ) {
    invalidResponse();
  }
  return value;
}

function readIncidentSource(
  value: unknown,
): GatewayCliStatusIncident["source"] {
  if (value !== "manual" && value !== "system") invalidResponse();
  return value;
}

function readNullableTimestamp(value: unknown): string | null {
  return value === null ? null : readTimestamp(value);
}

function readTimestamp(value: unknown): string {
  if (typeof value !== "string" || value.length > MAX_TIMESTAMP_LENGTH) {
    invalidResponse();
  }
  const match = RFC3339_TIMESTAMP.exec(value);
  if (!match) invalidResponse();

  const [, yearText, monthText, dayText, hourText, minuteText, secondText] =
    match;
  const year = Number(yearText);
  const month = Number(monthText);
  const day = Number(dayText);
  const hour = Number(hourText);
  const minute = Number(minuteText);
  const second = Number(secondText);
  const daysInMonth = [
    31,
    isLeapYear(year) ? 29 : 28,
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
    year === 0 ||
    month < 1 ||
    month > 12 ||
    day < 1 ||
    day > daysInMonth[month - 1] ||
    hour > 23 ||
    minute > 59 ||
    second > 59 ||
    !Number.isFinite(Date.parse(value))
  ) {
    invalidResponse();
  }
  return value;
}

function isLeapYear(year: number): boolean {
  return year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
}

function readPublicUrl(value: unknown): string {
  if (
    typeof value !== "string" ||
    value.length === 0 ||
    value.length > MAX_URL_LENGTH
  ) {
    invalidResponse();
  }

  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return invalidResponse();
  }
  if (
    (url.protocol !== "http:" && url.protocol !== "https:") ||
    url.username !== "" ||
    url.password !== ""
  ) {
    invalidResponse();
  }
  return value;
}

function invalidResponse(): never {
  throw new TypeError("Invalid status response");
}
