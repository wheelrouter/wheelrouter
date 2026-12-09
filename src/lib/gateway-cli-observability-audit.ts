import { types as nodeUtilTypes } from "node:util";

const DEFAULT_LIMIT = 25;
const MAX_LIMIT = 100;
const MAX_OFFSET = Number.MAX_SAFE_INTEGER;
const CONTROL_CHARACTER_PATTERN = /[\u0000-\u001f\u007f]/;
const MAX_ID_LENGTH = 256;
const ISO_TIMESTAMP_PATTERN =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;
const ACTIONS = ["created", "enabled", "disabled", "deleted"] as const;

type ObservabilityAuditAction = (typeof ACTIONS)[number];

export type GatewayCliObservabilityAuditQuery = Readonly<{
  action?: ObservabilityAuditAction;
  destinationId?: string;
  limit: number;
  offset: number;
  workspaceId: string;
}>;

export type GatewayCliObservabilityAuditEvent = Readonly<{
  action: ObservabilityAuditAction;
  actor_user_id: string | null;
  destination_id: string;
  occurred_at: string;
}>;

export type GatewayCliObservabilityAuditResponse = Readonly<{
  data: ReadonlyArray<GatewayCliObservabilityAuditEvent>;
  has_more: boolean;
  limit: number;
  object: "observability_destination_audit_events";
  offset: number;
  total_count: number;
}>;

export class GatewayCliObservabilityAuditQueryError extends Error {
  override readonly name = "GatewayCliObservabilityAuditQueryError";
  readonly code = "invalid_arguments" as const;

  constructor() {
    super("Invalid observability-audit arguments.");
  }
}

export function parseGatewayCliObservabilityAuditQuery(
  tokens: readonly string[],
): GatewayCliObservabilityAuditQuery {
  const argumentsList = readArgumentTokens(tokens);

  let action: ObservabilityAuditAction | undefined;
  let destinationId: string | undefined;
  let workspaceId: string | undefined;
  let limit = DEFAULT_LIMIT;
  let offset = 0;
  const seen = new Set<string>();

  for (let index = 0; index < argumentsList.length; index += 2) {
    const flag = argumentsList[index];
    const value = argumentsList[index + 1];
    if (seen.has(flag)) invalidArguments();
    seen.add(flag);

    if (flag === "--workspace-id") {
      workspaceId = readArgumentId(value);
      continue;
    }
    if (flag === "--destination-id") {
      destinationId = readArgumentId(value);
      continue;
    }
    if (flag === "--action") {
      action = readArgumentAction(value);
      continue;
    }
    if (flag === "--limit") {
      limit = readInteger(value, 1, MAX_LIMIT);
      continue;
    }
    if (flag === "--offset") {
      offset = readInteger(value, 0, MAX_OFFSET);
      continue;
    }
    invalidArguments();
  }

  if (workspaceId === undefined) invalidArguments();
  return Object.freeze({
    ...(action === undefined ? {} : { action }),
    ...(destinationId === undefined ? {} : { destinationId }),
    limit,
    offset,
    workspaceId,
  });
}

export function buildGatewayCliObservabilityAuditPath(
  query: GatewayCliObservabilityAuditQuery,
): string {
  const fields = readArgumentObject(query, [
    "action",
    "destinationId",
    "limit",
    "offset",
    "workspaceId",
  ]);
  const workspaceId = readArgumentId(readArgumentString(fields, "workspaceId"));
  const destinationId = readOptionalArgumentId(fields, "destinationId");
  const action = readOptionalArgumentAction(fields, "action");
  const limit = readArgumentNumber(fields, "limit");
  const offset = readArgumentNumber(fields, "offset");
  if (
    !Number.isSafeInteger(limit) ||
    limit < 1 ||
    limit > MAX_LIMIT ||
    !Number.isSafeInteger(offset) ||
    offset < 0
  ) {
    invalidArguments();
  }

  const searchParams = new URLSearchParams();
  searchParams.set("workspace_id", workspaceId);
  if (destinationId !== undefined) {
    searchParams.set("destination_id", destinationId);
  }
  if (action !== undefined) searchParams.set("action", action);
  searchParams.set("limit", String(limit));
  searchParams.set("offset", String(offset));
  return `/observability/destination-audit-events?${searchParams.toString()}`;
}

export function parseGatewayCliObservabilityAuditResponse(
  input: unknown,
): GatewayCliObservabilityAuditResponse {
  const envelope = readPlainObject(input);
  const object = readLiteral(
    readValue(envelope, "object"),
    "observability_destination_audit_events",
  );
  const limit = readIntegerValue(readValue(envelope, "limit"), 1, MAX_LIMIT);
  const offset = readIntegerValue(
    readValue(envelope, "offset"),
    0,
    MAX_OFFSET,
  );
  const totalCount = readIntegerValue(
    readValue(envelope, "total_count"),
    0,
    MAX_OFFSET,
  );
  const hasMore = readBoolean(readValue(envelope, "has_more"));
  const data = readEvents(readValue(envelope, "data"), limit);

  if (
    data.length > totalCount ||
    hasMore !== offset + data.length < totalCount
  ) {
    invalidResponse();
  }

  return Object.freeze({
    data,
    has_more: hasMore,
    limit,
    object,
    offset,
    total_count: totalCount,
  });
}

function readEvents(
  input: unknown,
  limit: number,
): ReadonlyArray<GatewayCliObservabilityAuditEvent> {
  if (!Array.isArray(input) || nodeUtilTypes.isProxy(input)) invalidResponse();

  try {
    const descriptors = Object.getOwnPropertyDescriptors(input);
    rejectAccessors(descriptors);
    const length = Object.getOwnPropertyDescriptor(input, "length")?.value;
    if (
      typeof length !== "number" ||
      !Number.isSafeInteger(length) ||
      length < 0 ||
      length > limit
    ) {
      invalidResponse();
    }

    const events: GatewayCliObservabilityAuditEvent[] = [];
    for (let index = 0; index < length; index += 1) {
      const descriptor = descriptors[String(index)];
      if (!descriptor || !("value" in descriptor)) invalidResponse();
      events.push(readEvent(descriptor.value));
    }
    return Object.freeze(events);
  } catch {
    return invalidResponse();
  }
}

function readEvent(input: unknown): GatewayCliObservabilityAuditEvent {
  const event = readPlainObject(input);
  return Object.freeze({
    action: readEnum(readValue(event, "action"), ACTIONS),
    actor_user_id: readNullableId(readValue(event, "actor_user_id")),
    destination_id: readId(readValue(event, "destination_id")),
    occurred_at: readIsoTimestamp(readValue(event, "occurred_at")),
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
    rejectAccessors(descriptors);
    return descriptors;
  } catch {
    return invalidResponse();
  }
}

function rejectAccessors(descriptors: object): void {
  for (const descriptor of Object.values(descriptors)) {
    if ("get" in descriptor || "set" in descriptor) invalidResponse();
  }
}

function readValue(descriptors: PropertyDescriptorMap, key: string): unknown {
  const descriptor = descriptors[key];
  if (!descriptor || !("value" in descriptor)) invalidResponse();
  return descriptor.value;
}

function readId(value: unknown): string {
  if (
    typeof value !== "string" ||
    value.length < 1 ||
    value.length > 256 ||
    value.trim() !== value ||
    CONTROL_CHARACTER_PATTERN.test(value)
  ) {
    invalidResponse();
  }
  return value;
}

function readNullableId(value: unknown): string | null {
  return value === null ? null : readId(value);
}

function readIsoTimestamp(value: unknown): string {
  if (typeof value !== "string" || !ISO_TIMESTAMP_PATTERN.test(value)) {
    invalidResponse();
  }
  const timestamp = new Date(value);
  if (!Number.isFinite(timestamp.getTime()) || timestamp.toISOString() !== value) {
    invalidResponse();
  }
  return value;
}

function readEnum<const T extends readonly string[]>(
  value: unknown,
  allowed: T,
): T[number] {
  if (typeof value !== "string" || !allowed.includes(value)) invalidResponse();
  return value as T[number];
}

function readLiteral<const T extends string>(value: unknown, literal: T): T {
  if (value !== literal) invalidResponse();
  return literal;
}

function readBoolean(value: unknown): boolean {
  if (typeof value !== "boolean") invalidResponse();
  return value;
}

function readIntegerValue(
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

function readInteger(value: string, minimum: number, maximum: number): number {
  if (!/^\d+$/.test(value)) invalidArguments();
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || parsed < minimum || parsed > maximum) {
    invalidArguments();
  }
  return parsed;
}

function readArgumentId(value: string): string {
  const normalized = value.trim();
  if (
    normalized.length < 1 ||
    normalized.length > MAX_ID_LENGTH ||
    CONTROL_CHARACTER_PATTERN.test(value)
  ) {
    invalidArguments();
  }
  return normalized;
}

function readArgumentAction(value: string): ObservabilityAuditAction {
  if (!ACTIONS.includes(value as ObservabilityAuditAction)) invalidArguments();
  return value as ObservabilityAuditAction;
}

function readArgumentTokens(input: readonly string[]): readonly string[] {
  if (!Array.isArray(input) || nodeUtilTypes.isProxy(input)) invalidArguments();
  try {
    const descriptors = Object.getOwnPropertyDescriptors(input);
    rejectArgumentAccessors(descriptors);
    const length = Object.getOwnPropertyDescriptor(input, "length")?.value;
    if (
      typeof length !== "number" ||
      !Number.isSafeInteger(length) ||
      length < 0 ||
      length % 2 !== 0
    ) {
      invalidArguments();
    }

    const tokens: string[] = [];
    for (let index = 0; index < length; index += 1) {
      const descriptor = descriptors[String(index)];
      if (!descriptor || !("value" in descriptor)) invalidArguments();
      const value = descriptor.value;
      if (
        typeof value !== "string" ||
        value.length < 1 ||
        CONTROL_CHARACTER_PATTERN.test(value)
      ) {
        invalidArguments();
      }
      tokens.push(value);
    }
    return tokens;
  } catch (error) {
    if (error instanceof GatewayCliObservabilityAuditQueryError) throw error;
    return invalidArguments();
  }
}

function readArgumentObject(
  input: unknown,
  allowedKeys: readonly string[],
): PropertyDescriptorMap {
  if (
    typeof input !== "object" ||
    input === null ||
    nodeUtilTypes.isProxy(input)
  ) {
    invalidArguments();
  }
  try {
    const prototype = Object.getPrototypeOf(input);
    if (prototype !== Object.prototype && prototype !== null) invalidArguments();
    const descriptors = Object.getOwnPropertyDescriptors(input);
    rejectArgumentAccessors(descriptors);
    if (Object.keys(descriptors).some((key) => !allowedKeys.includes(key))) {
      invalidArguments();
    }
    return descriptors;
  } catch (error) {
    if (error instanceof GatewayCliObservabilityAuditQueryError) throw error;
    return invalidArguments();
  }
}

function rejectArgumentAccessors(descriptors: object): void {
  for (const descriptor of Object.values(descriptors)) {
    if ("get" in descriptor || "set" in descriptor) invalidArguments();
  }
}

function readArgumentString(
  descriptors: PropertyDescriptorMap,
  key: string,
): string {
  const descriptor = descriptors[key];
  if (!descriptor || !("value" in descriptor) || typeof descriptor.value !== "string") {
    invalidArguments();
  }
  return descriptor.value;
}

function readArgumentNumber(
  descriptors: PropertyDescriptorMap,
  key: string,
): number {
  const descriptor = descriptors[key];
  if (!descriptor || !("value" in descriptor) || typeof descriptor.value !== "number") {
    invalidArguments();
  }
  return descriptor.value;
}

function readOptionalArgumentId(
  descriptors: PropertyDescriptorMap,
  key: string,
): string | undefined {
  if (!(key in descriptors)) return undefined;
  return readArgumentId(readArgumentString(descriptors, key));
}

function readOptionalArgumentAction(
  descriptors: PropertyDescriptorMap,
  key: string,
): ObservabilityAuditAction | undefined {
  if (!(key in descriptors)) return undefined;
  return readArgumentAction(readArgumentString(descriptors, key));
}

function invalidArguments(): never {
  throw new GatewayCliObservabilityAuditQueryError();
}

function invalidResponse(): never {
  throw new TypeError("Invalid observability audit response.");
}
