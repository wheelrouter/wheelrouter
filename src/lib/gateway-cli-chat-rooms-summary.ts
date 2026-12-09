import { types as nodeUtilTypes } from "node:util";

const MAX_ROOMS = 20;
const MAX_MESSAGES_PER_ROOM = 80;
const MAX_MODELS_PER_ROOM = 4;
const MAX_WORKSPACE_ID_LENGTH = 200;
const MAX_PROPERTY_KEY_LENGTH = 128;
const MAX_OBJECT_PROPERTIES = 32;
const MAX_MESSAGE_CONTENT_LENGTH = 8_000;
const CONTROL_CHARACTER_PATTERN = /[\u0000-\u001f\u007f]/;
const WORKSPACE_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:@-]*$/;
const RFC3339_TIMESTAMP_PATTERN =
  /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/;

export type GatewayCliChatRoomsSummaryQuery = Readonly<{
  workspaceId?: string;
}>;

export type GatewayCliChatRoomsSummaryResponse = Readonly<{
  object: "chat_room_summary";
  room_count: number;
  total_message_count: number;
  rooms_with_multiple_models: number;
  updated_at: string | null;
  sync_policy: Readonly<{
    max_messages_per_room: 80;
    max_models_per_room: 4;
    stores_api_keys: false;
    stores_authorization_headers: false;
    stores_messages: true;
  }>;
}>;

export class GatewayCliChatRoomsSummaryQueryError extends Error {
  override readonly name = "GatewayCliChatRoomsSummaryQueryError";
  readonly code = "invalid_arguments" as const;

  constructor() {
    super("Invalid chat-rooms-summary arguments.");
  }
}

export function parseGatewayCliChatRoomsSummaryQuery(
  tokens: readonly string[],
): GatewayCliChatRoomsSummaryQuery {
  const values = readArgumentTokens(tokens);
  if (values.length === 0) return Object.freeze({});
  if (values.length !== 2 || values[0] !== "--workspace-id") {
    invalidArguments();
  }
  return Object.freeze({ workspaceId: readWorkspaceId(values[1]) });
}

export function buildGatewayCliChatRoomsSummaryPath(
  query: GatewayCliChatRoomsSummaryQuery,
): string {
  const descriptors = readPlainObject(query, invalidArguments);
  const keys = Object.keys(descriptors);
  if (keys.length > 1 || keys.some((key) => key !== "workspaceId")) {
    invalidArguments();
  }

  const workspaceDescriptor = descriptors.workspaceId;
  if (workspaceDescriptor === undefined) return "/api/chat/rooms";

  const workspaceId = readWorkspaceId(
    readDescriptorValue(workspaceDescriptor, invalidArguments),
  );
  const search = new URLSearchParams();
  search.set("workspace_id", workspaceId);
  return `/api/chat/rooms?${search.toString()}`;
}

export function parseGatewayCliChatRoomsSummaryResponse(
  input: unknown,
): GatewayCliChatRoomsSummaryResponse {
  const response = readPlainObject(input, invalidResponse);
  if (readValue(response, "object", invalidResponse) !== "chat_room_list") {
    invalidResponse();
  }

  const rooms = readArray(
    readValue(response, "rooms", invalidResponse),
    MAX_ROOMS,
    invalidResponse,
  );
  const syncPolicy = parseSyncPolicy(
    readValue(response, "sync_policy", invalidResponse),
  );

  let totalMessageCount = 0;
  let roomsWithMultipleModels = 0;
  let latestTimestamp: string | null = null;
  let latestTime = Number.NEGATIVE_INFINITY;

  for (const roomValue of rooms) {
    const room = readPlainObject(roomValue, invalidResponse);
    readPrivateString(readValue(room, "id", invalidResponse), 160);
    readPrivateString(readValue(room, "title", invalidResponse), 120, true);

    const messages = readArray(
      readValue(room, "messages", invalidResponse),
      MAX_MESSAGES_PER_ROOM,
      invalidResponse,
    );
    for (const messageValue of messages) {
      const message = readPlainObject(messageValue, invalidResponse);
      readPrivateString(readValue(message, "id", invalidResponse), 160);
      readPrivateString(
        readValue(message, "content", invalidResponse),
        MAX_MESSAGE_CONTENT_LENGTH,
        true,
      );
      readMessageRole(readValue(message, "role", invalidResponse));
      readTimestamp(readValue(message, "createdAt", invalidResponse));
    }

    const models = readArray(
      readValue(room, "modelIds", invalidResponse),
      MAX_MODELS_PER_ROOM,
      invalidResponse,
    );
    const modelIds = models.map((model) => {
      readPrivateString(model, 160);
      return model as string;
    });
    const modelInstancesDescriptor = room.modelInstances;
    if (modelInstancesDescriptor !== undefined) {
      validateModelInstances(
        readDescriptorValue(modelInstancesDescriptor, invalidResponse),
        modelIds,
      );
    }

    const updatedAt = readTimestamp(
      readValue(room, "updatedAt", invalidResponse),
    );
    const updatedTime = Date.parse(updatedAt);
    if (updatedTime > latestTime) {
      latestTime = updatedTime;
      latestTimestamp = updatedAt;
    }

    totalMessageCount += messages.length;
    if (models.length > 1) roomsWithMultipleModels += 1;
  }

  return Object.freeze({
    object: "chat_room_summary" as const,
    room_count: rooms.length,
    total_message_count: totalMessageCount,
    rooms_with_multiple_models: roomsWithMultipleModels,
    updated_at: latestTimestamp,
    sync_policy: syncPolicy,
  });
}

function validateModelInstances(
  input: unknown,
  modelIds: readonly string[],
): void {
  const instances = readArray(input, MAX_MODELS_PER_ROOM, invalidResponse);
  const instanceIds = new Set<string>();
  const canonicalModelIds: string[] = [];
  const seenModelIds = new Set<string>();

  for (const instanceValue of instances) {
    const instance = readPlainObject(instanceValue, invalidResponse);
    const id = readPrivateStringValue(
      readValue(instance, "id", invalidResponse),
      160,
    );
    const modelId = readPrivateStringValue(
      readValue(instance, "modelId", invalidResponse),
      160,
    );
    if (instanceIds.has(id)) invalidResponse();
    instanceIds.add(id);
    if (!seenModelIds.has(modelId)) {
      seenModelIds.add(modelId);
      canonicalModelIds.push(modelId);
    }
  }

  if (
    canonicalModelIds.length !== modelIds.length ||
    canonicalModelIds.some((modelId, index) => modelId !== modelIds[index])
  ) {
    invalidResponse();
  }
}

function parseSyncPolicy(
  input: unknown,
): GatewayCliChatRoomsSummaryResponse["sync_policy"] {
  const policy = readPlainObject(input, invalidResponse);
  if (
    readValue(policy, "max_messages_per_room", invalidResponse) !==
      MAX_MESSAGES_PER_ROOM ||
    readValue(policy, "max_models_per_room", invalidResponse) !==
      MAX_MODELS_PER_ROOM ||
    readValue(policy, "stores_api_keys", invalidResponse) !== false ||
    readValue(policy, "stores_authorization_headers", invalidResponse) !==
      false ||
    readValue(policy, "stores_messages", invalidResponse) !== true
  ) {
    invalidResponse();
  }

  return Object.freeze({
    max_messages_per_room: MAX_MESSAGES_PER_ROOM,
    max_models_per_room: MAX_MODELS_PER_ROOM,
    stores_api_keys: false as const,
    stores_authorization_headers: false as const,
    stores_messages: true as const,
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
      length > 2 ||
      length % 2 !== 0 ||
      Reflect.ownKeys(tokens).length !== length + 1
    ) {
      invalidArguments();
    }

    const output: string[] = [];
    for (let index = 0; index < length; index += 1) {
      const descriptor = descriptors[index];
      if (!descriptor || !("value" in descriptor)) invalidArguments();
      const value = descriptor.value;
      if (
        typeof value !== "string" ||
        value.length === 0 ||
        value.length > MAX_WORKSPACE_ID_LENGTH ||
        CONTROL_CHARACTER_PATTERN.test(value)
      ) {
        invalidArguments();
      }
      output.push(value);
    }
    return output;
  } catch {
    return invalidArguments();
  }
}

function readPlainObject(
  input: unknown,
  fail: () => never,
): PropertyDescriptorMap {
  if (
    typeof input !== "object" ||
    input === null ||
    Array.isArray(input) ||
    nodeUtilTypes.isProxy(input)
  ) {
    fail();
  }
  try {
    const prototype = Object.getPrototypeOf(input);
    if (prototype !== Object.prototype && prototype !== null) fail();
    rejectAccessorsAndSymbols(input, fail);
    const descriptors = Object.getOwnPropertyDescriptors(input);
    if (Object.keys(descriptors).length > MAX_OBJECT_PROPERTIES) fail();
    return descriptors;
  } catch {
    return fail();
  }
}

function readArray(
  input: unknown,
  maximumLength: number,
  fail: () => never,
): readonly unknown[] {
  if (!Array.isArray(input) || nodeUtilTypes.isProxy(input)) fail();
  try {
    rejectAccessorsAndSymbols(input, fail);
    const descriptors = Object.getOwnPropertyDescriptors(input);
    const length = Object.getOwnPropertyDescriptor(input, "length")?.value;
    if (
      typeof length !== "number" ||
      !Number.isSafeInteger(length) ||
      length < 0 ||
      length > maximumLength ||
      Reflect.ownKeys(input).length !== length + 1
    ) {
      fail();
    }
    const output: unknown[] = [];
    for (let index = 0; index < length; index += 1) {
      const descriptor = descriptors[index];
      if (!descriptor || !("value" in descriptor)) fail();
      output.push(descriptor.value);
    }
    return output;
  } catch {
    return fail();
  }
}

function rejectAccessorsAndSymbols(input: object, fail: () => never): void {
  for (const key of Reflect.ownKeys(input)) {
    if (typeof key !== "string" || key.length > MAX_PROPERTY_KEY_LENGTH) fail();
    const descriptor = Object.getOwnPropertyDescriptor(input, key);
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

function readDescriptorValue(
  descriptor: PropertyDescriptor,
  fail: () => never,
): unknown {
  if (!("value" in descriptor)) fail();
  return descriptor.value;
}

function readWorkspaceId(input: unknown): string {
  if (
    typeof input !== "string" ||
    input.length === 0 ||
    input.length > MAX_WORKSPACE_ID_LENGTH ||
    !WORKSPACE_ID_PATTERN.test(input)
  ) {
    invalidArguments();
  }
  return input;
}

function readPrivateString(
  input: unknown,
  maximumLength: number,
  allowEmpty = false,
): void {
  if (
    typeof input !== "string" ||
    (!allowEmpty && input.length === 0) ||
    input.length > maximumLength
  ) {
    invalidResponse();
  }
}

function readPrivateStringValue(input: unknown, maximumLength: number): string {
  readPrivateString(input, maximumLength);
  return input as string;
}

function readMessageRole(input: unknown): void {
  if (input !== "assistant" && input !== "system" && input !== "user") {
    invalidResponse();
  }
}

function readTimestamp(input: unknown): string {
  if (typeof input !== "string" || input.length > 64) invalidResponse();
  const match = RFC3339_TIMESTAMP_PATTERN.exec(input);
  if (!match || !Number.isFinite(Date.parse(input))) invalidResponse();

  const [, yearText, monthText, dayText, hourText, minuteText, secondText] =
    match;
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
  return input;
}

function invalidArguments(): never {
  throw new GatewayCliChatRoomsSummaryQueryError();
}

function invalidResponse(): never {
  throw new TypeError("Invalid chat rooms response");
}
