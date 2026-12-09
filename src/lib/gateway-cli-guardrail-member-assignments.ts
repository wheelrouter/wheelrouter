import { types as nodeUtilTypes } from "node:util";

const MAX_OBJECT_PROPERTIES = 64;
const MAX_MEMBER_USER_ID_LENGTH = 160;
const MAX_TEXT_LENGTH = 200;
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const CONTROL_CHARACTER_PATTERN = /[\u0000-\u001f\u007f]/;
const ISO_TIMESTAMP_PATTERN =
  /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.(\d{1,9}))?Z$/;

type StringPropertyDescriptors = Record<string, PropertyDescriptor>;

export type GatewayCliGuardrailMemberAssignmentsArguments = Readonly<{
  id: string;
}>;

export type GatewayCliGuardrailMemberAssignmentSummary = Readonly<{
  object: "guardrail_member_assignment_summary";
  total_count: number;
  has_more: boolean;
}>;

export class GatewayCliGuardrailMemberAssignmentsArgumentsError extends Error {
  override readonly name =
    "GatewayCliGuardrailMemberAssignmentsArgumentsError";
  readonly code = "invalid_arguments" as const;

  constructor() {
    super("Invalid guardrail-member-assignments arguments.");
  }
}

export function parseGatewayCliGuardrailMemberAssignmentsArguments(
  tokens: readonly string[],
): GatewayCliGuardrailMemberAssignmentsArguments {
  const values = readArgumentTokens(tokens);
  if (values[0] !== "--id") invalidArguments();
  return Object.freeze({ id: readUuid(values[1], invalidArguments) });
}

export function buildGatewayCliGuardrailMemberAssignmentsPath(
  arguments_: GatewayCliGuardrailMemberAssignmentsArguments,
): string {
  const descriptors = readPlainObject(arguments_, invalidArguments);
  if (Object.keys(descriptors).length !== 1) invalidArguments();
  const id = readUuid(
    readValue(descriptors, "id", invalidArguments),
    invalidArguments,
  );
  return `/guardrails/${encodeURIComponent(id)}/assignments/members?limit=1&offset=0`;
}

export function parseGatewayCliGuardrailMemberAssignmentsResponse(
  input: unknown,
): GatewayCliGuardrailMemberAssignmentSummary {
  const envelope = readPlainObject(input, invalidResponse);
  const data = readAssignmentArray(
    readValue(envelope, "data", invalidResponse),
  );
  const totalCount = readSafeInteger(
    readValue(envelope, "total_count", invalidResponse),
  );
  const hasMore = readBoolean(
    readValue(envelope, "has_more", invalidResponse),
  );
  const limit = readSafeInteger(readValue(envelope, "limit", invalidResponse));
  const offset = readSafeInteger(
    readValue(envelope, "offset", invalidResponse),
  );

  if (
    limit !== 1 ||
    offset !== 0 ||
    (totalCount === 0 && (data.length !== 0 || hasMore)) ||
    (totalCount > 0 && data.length !== 1) ||
    hasMore !== totalCount > 1
  ) {
    invalidResponse();
  }

  return Object.freeze({
    object: "guardrail_member_assignment_summary" as const,
    total_count: totalCount,
    has_more: hasMore,
  });
}

function readArgumentTokens(tokens: readonly string[]): readonly [string, string] {
  if (!Array.isArray(tokens) || nodeUtilTypes.isProxy(tokens)) invalidArguments();
  try {
    const descriptors = Object.getOwnPropertyDescriptors(tokens);
    rejectAccessorsAndSymbols(tokens, invalidArguments);
    if (Object.getOwnPropertyDescriptor(tokens, "length")?.value !== 2) {
      invalidArguments();
    }
    rejectUnexpectedArrayProperties(descriptors, 2, invalidArguments);
    const first = descriptors[0];
    const second = descriptors[1];
    if (
      !first ||
      !("value" in first) ||
      typeof first.value !== "string" ||
      !second ||
      !("value" in second) ||
      typeof second.value !== "string"
    ) {
      invalidArguments();
    }
    return [first.value, second.value];
  } catch {
    return invalidArguments();
  }
}

function readAssignmentArray(value: unknown): readonly unknown[] {
  if (!Array.isArray(value) || nodeUtilTypes.isProxy(value)) invalidResponse();
  try {
    const descriptors = Object.getOwnPropertyDescriptors(value);
    rejectAccessorsAndSymbols(value, invalidResponse);
    const length = Object.getOwnPropertyDescriptor(value, "length")?.value;
    if (!Number.isSafeInteger(length) || length < 0 || length > 1) {
      invalidResponse();
    }
    rejectUnexpectedArrayProperties(descriptors, length, invalidResponse);

    if (length === 1) {
      const descriptor = descriptors[0];
      if (!descriptor || !("value" in descriptor)) invalidResponse();
      validateAssignment(descriptor.value);
    }
    return value;
  } catch {
    return invalidResponse();
  }
}

function validateAssignment(value: unknown): void {
  const row = readPlainObject(value, invalidResponse);
  readUuid(readValue(row, "id", invalidResponse), invalidResponse);
  readIdentity(
    readValue(row, "user_id", invalidResponse),
    MAX_MEMBER_USER_ID_LENGTH,
  );
  readIdentity(readValue(row, "organization_id", invalidResponse), MAX_TEXT_LENGTH);
  readUuid(readValue(row, "guardrail_id", invalidResponse), invalidResponse);
  readNullableIdentity(readValue(row, "assigned_by", invalidResponse));
  readTimestamp(readValue(row, "created_at", invalidResponse));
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
    const descriptors = Object.getOwnPropertyDescriptors(value);
    if (Object.keys(descriptors).length > MAX_OBJECT_PROPERTIES) fail();
    return descriptors;
  } catch {
    return fail();
  }
}

function rejectAccessorsAndSymbols(value: object, fail: () => never): void {
  for (const key of Reflect.ownKeys(value)) {
    if (typeof key !== "string" || key.length > 128) fail();
    const descriptor = Object.getOwnPropertyDescriptor(value, key);
    if (!descriptor || "get" in descriptor || "set" in descriptor) fail();
  }
}

function rejectUnexpectedArrayProperties(
  descriptors: StringPropertyDescriptors,
  length: number,
  fail: () => never,
): void {
  if (Object.keys(descriptors).length !== length + 1) fail();
  for (const key of Object.keys(descriptors)) {
    if (key === "length") continue;
    const index = Number(key);
    if (
      !Number.isSafeInteger(index) ||
      index < 0 ||
      index >= length ||
      String(index) !== key
    ) {
      fail();
    }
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

function readIdentity(value: unknown, maximumLength: number): string {
  if (
    typeof value !== "string" ||
    value.length < 1 ||
    value.length > maximumLength ||
    value !== value.trim() ||
    CONTROL_CHARACTER_PATTERN.test(value)
  ) {
    invalidResponse();
  }
  return value;
}

function readNullableIdentity(value: unknown): string | null {
  return value === null ? null : readIdentity(value, MAX_TEXT_LENGTH);
}

function readSafeInteger(value: unknown): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0) {
    invalidResponse();
  }
  return value;
}

function readBoolean(value: unknown): boolean {
  if (typeof value !== "boolean") invalidResponse();
  return value;
}

function readTimestamp(value: unknown): string {
  if (typeof value !== "string" || value.length > 40) invalidResponse();
  const match = ISO_TIMESTAMP_PATTERN.exec(value);
  if (!match || !Number.isFinite(Date.parse(value))) invalidResponse();
  const [, yearText, monthText, dayText, hourText, minuteText, secondText] = match;
  const year = Number(yearText);
  const month = Number(monthText);
  const day = Number(dayText);
  const daysInMonth = [
    31,
    year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0) ? 29 : 28,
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
    day > (daysInMonth[month - 1] ?? 0) ||
    Number(hourText) > 23 ||
    Number(minuteText) > 59 ||
    Number(secondText) > 59
  ) {
    invalidResponse();
  }
  return value;
}

function invalidArguments(): never {
  throw new GatewayCliGuardrailMemberAssignmentsArgumentsError();
}

function invalidResponse(): never {
  throw new TypeError("Invalid guardrail member assignments response.");
}
