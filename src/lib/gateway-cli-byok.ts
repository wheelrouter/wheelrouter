import { types as nodeUtilTypes } from "node:util";

const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 100;
const MAX_OFFSET = 10_000;
const MAX_PROVIDER_LENGTH = 120;
const MAX_WORKSPACE_ID_LENGTH = 200;
const MAX_CREDENTIAL_ID_LENGTH = 256;
const MAX_LABEL_LENGTH = 256;
const MAX_NAME_LENGTH = 200;
const MAX_ALLOWLIST_ITEMS = 100;
const MAX_ALLOWLIST_ITEM_LENGTH = 256;
const MAX_OBJECT_PROPERTIES = 32;
const CONTROL_CHARACTER_PATTERN = /[\u0000-\u001f\u007f]/;
const PROVIDER_PATTERN = /^[a-z0-9][a-z0-9._-]*$/;
const WORKSPACE_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:@-]*$/;
const ISO_TIMESTAMP_PATTERN =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;

export type GatewayCliByokQuery = Readonly<{
  limit: number;
  offset: number;
  provider?: string;
  workspaceId?: string;
}>;

export type GatewayCliByokCredential = Readonly<{
  allowed_api_key_hashes_count: number;
  allowed_models_count: number;
  allowed_user_ids_count: number;
  created_at: string;
  disabled: boolean;
  is_fallback: boolean;
  provider: string;
  sort_order: number;
}>;

export type GatewayCliByokResponse = Readonly<{
  data: ReadonlyArray<GatewayCliByokCredential>;
  has_more: boolean;
  limit: number;
  object: "byok_credential_list";
  offset: number;
  total_count: number;
}>;

export type GatewayCliByokListResponse = GatewayCliByokResponse;

export class GatewayCliByokQueryError extends Error {
  override readonly name = "GatewayCliByokQueryError";
  readonly code = "invalid_arguments" as const;

  constructor() {
    super("Invalid BYOK arguments.");
  }
}

export function parseGatewayCliByokQuery(
  tokens: readonly string[],
): GatewayCliByokQuery {
  const values = readArgumentTokens(tokens);
  let limit = DEFAULT_LIMIT;
  let offset = 0;
  let provider: string | undefined;
  let workspaceId: string | undefined;
  const seen = new Set<string>();

  for (let index = 0; index < values.length; index += 2) {
    const flag = values[index];
    const value = values[index + 1];
    if (flag === undefined || value === undefined || seen.has(flag)) {
      invalidArguments();
    }
    seen.add(flag);

    if (flag === "--limit") {
      limit = readArgumentInteger(value, 1, MAX_LIMIT);
      continue;
    }
    if (flag === "--offset") {
      offset = readArgumentInteger(value, 0, MAX_OFFSET);
      continue;
    }
    if (flag === "--provider") {
      provider = readProviderArgument(value);
      continue;
    }
    if (flag === "--workspace-id") {
      workspaceId = readWorkspaceIdArgument(value);
      continue;
    }
    invalidArguments();
  }

  return Object.freeze({
    limit,
    offset,
    ...(provider === undefined ? {} : { provider }),
    ...(workspaceId === undefined ? {} : { workspaceId }),
  });
}

export function buildGatewayCliByokPath(query: GatewayCliByokQuery): string {
  const validated = readQuery(query);
  const search = new URLSearchParams();
  search.set("limit", String(validated.limit));
  search.set("offset", String(validated.offset));
  if (validated.provider !== undefined) {
    search.set("provider", validated.provider);
  }
  if (validated.workspaceId !== undefined) {
    search.set("workspace_id", validated.workspaceId);
  }
  return `/byok?${search.toString()}`;
}

export function parseGatewayCliByokResponse(
  input: unknown,
  query?: GatewayCliByokQuery,
): GatewayCliByokResponse {
  const expectedQuery = query === undefined ? undefined : readQuery(query);
  const envelope = readPlainObject(input, invalidResponse);
  const limit = readSafeInteger(
    readValue(envelope, "limit", invalidResponse),
    1,
    MAX_LIMIT,
    invalidResponse,
  );
  const offset = readSafeInteger(
    readValue(envelope, "offset", invalidResponse),
    0,
    MAX_OFFSET,
    invalidResponse,
  );
  if (
    expectedQuery !== undefined &&
    (limit !== expectedQuery.limit || offset !== expectedQuery.offset)
  ) {
    invalidResponse();
  }

  const totalCount = readSafeInteger(
    readValue(envelope, "total_count", invalidResponse),
    0,
    Number.MAX_SAFE_INTEGER,
    invalidResponse,
  );
  const hasMore = readBoolean(
    readValue(envelope, "has_more", invalidResponse),
  );
  const data = readArray(
    readValue(envelope, "data", invalidResponse),
    limit,
    parseCredential,
    invalidResponse,
  );

  if (
    data.length > totalCount ||
    (data.length > 0 && offset + data.length > totalCount) ||
    hasMore !== offset + data.length < totalCount
  ) {
    invalidResponse();
  }

  return Object.freeze({
    data,
    has_more: hasMore,
    limit,
    object: "byok_credential_list" as const,
    offset,
    total_count: totalCount,
  });
}

export const parseGatewayCliByokListResponse = parseGatewayCliByokResponse;

function parseCredential(value: unknown): GatewayCliByokCredential {
  const row = readPlainObject(value, invalidResponse);
  readPrivateText(
    readValue(row, "id", invalidResponse),
    MAX_CREDENTIAL_ID_LENGTH,
  );
  readPrivateText(readValue(row, "label", invalidResponse), MAX_LABEL_LENGTH);
  readNullableWorkspaceId(readValue(row, "workspace_id", invalidResponse));
  const nameDescriptor = row.name;
  if (nameDescriptor !== undefined) {
    const name = readUnknownDescriptorValue(nameDescriptor, invalidResponse);
    if (name !== null) readPrivateText(name, MAX_NAME_LENGTH);
  }

  return Object.freeze({
    allowed_api_key_hashes_count: readAllowlistCount(
      readValue(row, "allowed_api_key_hashes", invalidResponse),
    ),
    allowed_models_count: readAllowlistCount(
      readValue(row, "allowed_models", invalidResponse),
    ),
    allowed_user_ids_count: readAllowlistCount(
      readValue(row, "allowed_user_ids", invalidResponse),
    ),
    created_at: readTimestamp(
      readValue(row, "created_at", invalidResponse),
    ),
    disabled: readBoolean(readValue(row, "disabled", invalidResponse)),
    is_fallback: readBoolean(
      readValue(row, "is_fallback", invalidResponse),
    ),
    provider: readProviderResponse(
      readValue(row, "provider", invalidResponse),
    ),
    sort_order: readSafeInteger(
      readValue(row, "sort_order", invalidResponse),
      0,
      2_147_483_647,
      invalidResponse,
    ),
  });
}

function readArgumentTokens(tokens: readonly string[]): readonly string[] {
  if (!Array.isArray(tokens) || nodeUtilTypes.isProxy(tokens)) {
    invalidArguments();
  }
  try {
    rejectAccessorsAndSymbols(tokens, invalidArguments);
    const descriptors = Object.getOwnPropertyDescriptors(tokens);
    const length = Object.getOwnPropertyDescriptor(tokens, "length")?.value;
    if (
      typeof length !== "number" ||
      !Number.isSafeInteger(length) ||
      length < 0 ||
      length > 8 ||
      length % 2 !== 0 ||
      Reflect.ownKeys(tokens).length !== length + 1
    ) {
      invalidArguments();
    }

    const values: string[] = [];
    for (let index = 0; index < length; index += 1) {
      const descriptor = descriptors[index];
      if (!descriptor || !("value" in descriptor)) invalidArguments();
      const value = descriptor.value;
      if (
        typeof value !== "string" ||
        value.length === 0 ||
        value.length > MAX_ALLOWLIST_ITEM_LENGTH ||
        CONTROL_CHARACTER_PATTERN.test(value)
      ) {
        invalidArguments();
      }
      values.push(value);
    }
    return values;
  } catch {
    return invalidArguments();
  }
}

function readQuery(value: unknown): GatewayCliByokQuery {
  const query = readPlainObject(value, invalidArguments);
  const keys = Object.keys(query);
  if (
    keys.some(
      (key) =>
        key !== "limit" &&
        key !== "offset" &&
        key !== "provider" &&
        key !== "workspaceId",
    ) ||
    keys.length < 2 ||
    keys.length > 4
  ) {
    invalidArguments();
  }

  const limit = readSafeInteger(
    readValue(query, "limit", invalidArguments),
    1,
    MAX_LIMIT,
    invalidArguments,
  );
  const offset = readSafeInteger(
    readValue(query, "offset", invalidArguments),
    0,
    MAX_OFFSET,
    invalidArguments,
  );
  const providerDescriptor = query.provider;
  const workspaceDescriptor = query.workspaceId;
  const provider =
    providerDescriptor === undefined
      ? undefined
      : readProviderArgument(readDescriptorValue(providerDescriptor));
  const workspaceId =
    workspaceDescriptor === undefined
      ? undefined
      : readWorkspaceIdArgument(readDescriptorValue(workspaceDescriptor));

  return Object.freeze({
    limit,
    offset,
    ...(provider === undefined ? {} : { provider }),
    ...(workspaceId === undefined ? {} : { workspaceId }),
  });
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

function readArray<T>(
  value: unknown,
  maximumLength: number,
  parseItem: (item: unknown) => T,
  fail: () => never,
): ReadonlyArray<T> {
  if (!Array.isArray(value) || nodeUtilTypes.isProxy(value)) fail();
  try {
    rejectAccessorsAndSymbols(value, fail);
    const descriptors = Object.getOwnPropertyDescriptors(value);
    const length = Object.getOwnPropertyDescriptor(value, "length")?.value;
    if (
      typeof length !== "number" ||
      !Number.isSafeInteger(length) ||
      length < 0 ||
      length > maximumLength ||
      Reflect.ownKeys(value).length !== length + 1
    ) {
      fail();
    }

    const output: T[] = [];
    for (let index = 0; index < length; index += 1) {
      const descriptor = descriptors[index];
      if (!descriptor || !("value" in descriptor)) fail();
      output.push(parseItem(descriptor.value));
    }
    return Object.freeze(output);
  } catch {
    return fail();
  }
}

function readAllowlistCount(value: unknown): number {
  if (value === null) return 0;
  return readArray(
    value,
    MAX_ALLOWLIST_ITEMS,
    readAllowlistItem,
    invalidResponse,
  ).length;
}

function readAllowlistItem(value: unknown): string {
  if (
    typeof value !== "string" ||
    value.length === 0 ||
    value.length > MAX_ALLOWLIST_ITEM_LENGTH ||
    value.trim() !== value ||
    CONTROL_CHARACTER_PATTERN.test(value)
  ) {
    invalidResponse();
  }
  return value;
}

function rejectAccessorsAndSymbols(value: object, fail: () => never): void {
  for (const key of Reflect.ownKeys(value)) {
    if (typeof key !== "string" || key.length > 128) fail();
    const descriptor = Object.getOwnPropertyDescriptor(value, key);
    if (!descriptor || "get" in descriptor || "set" in descriptor) fail();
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

function readDescriptorValue(descriptor: PropertyDescriptor): string {
  if (!("value" in descriptor) || typeof descriptor.value !== "string") {
    invalidArguments();
  }
  return descriptor.value;
}

function readUnknownDescriptorValue(
  descriptor: PropertyDescriptor,
  fail: () => never,
): unknown {
  if (!("value" in descriptor)) fail();
  return descriptor.value;
}

function readArgumentInteger(
  value: string,
  minimum: number,
  maximum: number,
): number {
  if (!/^\d+$/.test(value)) invalidArguments();
  const parsed = Number(value);
  return readSafeInteger(parsed, minimum, maximum, invalidArguments);
}

function readSafeInteger(
  value: unknown,
  minimum: number,
  maximum: number,
  fail: () => never,
): number {
  if (
    typeof value !== "number" ||
    !Number.isSafeInteger(value) ||
    value < minimum ||
    value > maximum
  ) {
    fail();
  }
  return value;
}

function readProviderArgument(value: string): string {
  if (
    value.length > MAX_PROVIDER_LENGTH ||
    !PROVIDER_PATTERN.test(value)
  ) {
    invalidArguments();
  }
  return value;
}

function readWorkspaceIdArgument(value: string): string {
  if (
    value.length > MAX_WORKSPACE_ID_LENGTH ||
    value === "." ||
    value === ".." ||
    !WORKSPACE_ID_PATTERN.test(value)
  ) {
    invalidArguments();
  }
  return value;
}

function readProviderResponse(value: unknown): string {
  if (
    typeof value !== "string" ||
    value.length > MAX_PROVIDER_LENGTH ||
    !PROVIDER_PATTERN.test(value)
  ) {
    invalidResponse();
  }
  return value;
}

function readPrivateText(value: unknown, maximumLength: number): string {
  if (
    typeof value !== "string" ||
    value.length === 0 ||
    value.length > maximumLength ||
    value.trim() !== value ||
    CONTROL_CHARACTER_PATTERN.test(value)
  ) {
    invalidResponse();
  }
  return value;
}

function readNullableWorkspaceId(value: unknown): void {
  if (value === null) return;
  if (
    typeof value !== "string" ||
    value.length > MAX_WORKSPACE_ID_LENGTH ||
    !WORKSPACE_ID_PATTERN.test(value)
  ) {
    invalidResponse();
  }
}

function readTimestamp(value: unknown): string {
  if (
    typeof value !== "string" ||
    !ISO_TIMESTAMP_PATTERN.test(value) ||
    !Number.isFinite(Date.parse(value)) ||
    new Date(value).toISOString() !== value
  ) {
    invalidResponse();
  }
  return value;
}

function readBoolean(value: unknown): boolean {
  if (typeof value !== "boolean") invalidResponse();
  return value;
}

function invalidArguments(): never {
  throw new GatewayCliByokQueryError();
}

function invalidResponse(): never {
  throw new TypeError("Invalid BYOK response.");
}
