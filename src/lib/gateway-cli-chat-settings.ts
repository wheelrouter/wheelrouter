import { types as nodeUtilTypes } from "node:util";

const MAX_WORKSPACE_ID_LENGTH = 200;
const MAX_SCOPE_ID_LENGTH = 256;
const MAX_OBJECT_PROPERTIES = 16;
const MAX_PROPERTY_KEY_LENGTH = 128;
const MAX_MEMORY_MESSAGES = 80;
const MAX_SERVER_TOOLS = 8;
const CONTROL_CHARACTER_PATTERN = /[\u0000-\u001f\u007f]/;
const WORKSPACE_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:@-]*$/;

const SERVER_TOOL_IDS = [
  "openrouter:web_search",
  "openrouter:web_fetch",
  "openrouter:image_generation",
  "openrouter:datetime",
  "openrouter:fusion",
  "openrouter:advisor",
  "openrouter:subagent",
  "openrouter:shell",
] as const;

const UNAVAILABLE_REASON_BY_ID = {
  "openrouter:advisor": "advisor_model_not_configured",
  "openrouter:fusion": "fusion_models_not_configured",
  "openrouter:image_generation": "image_generation_adapter_not_certified",
  "openrouter:shell": "sandbox_runtime_not_implemented",
  "openrouter:subagent": "subagent_model_not_configured",
  "openrouter:web_search": "search_provider_not_configured",
} as const;

type GatewayCliChatServerToolId = (typeof SERVER_TOOL_IDS)[number];
type GatewayCliChatUnavailableReason =
  (typeof UNAVAILABLE_REASON_BY_ID)[keyof typeof UNAVAILABLE_REASON_BY_ID];
type GatewayCliChatScopeRole = "admin" | "member" | "owner" | "viewer";

export type GatewayCliChatSettingsQuery = Readonly<{
  workspaceId?: string;
}>;

export type GatewayCliChatServerToolSetting = Readonly<{
  enabled: boolean;
  execution_mode: "pre_dispatch_context" | null;
  id: GatewayCliChatServerToolId;
  status: "available" | "unavailable";
  supports_streaming: boolean;
  unavailable_reason: GatewayCliChatUnavailableReason | null;
}>;

export type GatewayCliChatSettingsResponse = Readonly<{
  chat_memory: Readonly<{
    cross_room_recall: false;
    enabled: boolean;
    max_context_messages: number;
    max_stored_messages_per_room: 80;
    persisted_room_history: true;
  }>;
  object: "chat.runtime_settings";
  scope: Readonly<{
    can_write: boolean;
    role: GatewayCliChatScopeRole;
    type: "user" | "workspace";
  }>;
  server_tools: Readonly<{
    data: ReadonlyArray<GatewayCliChatServerToolSetting>;
    object: "chat.server_tool_setting_list";
  }>;
}>;

export class GatewayCliChatSettingsQueryError extends Error {
  override readonly name = "GatewayCliChatSettingsQueryError";
  readonly code = "invalid_arguments" as const;

  constructor() {
    super("Invalid chat-settings arguments.");
  }
}

export function parseGatewayCliChatSettingsQuery(
  tokens: readonly string[],
): GatewayCliChatSettingsQuery {
  const values = readArgumentTokens(tokens);
  if (values.length === 0) return Object.freeze({});
  if (values.length !== 2 || values[0] !== "--workspace-id") {
    invalidArguments();
  }
  return Object.freeze({ workspaceId: readWorkspaceId(values[1]) });
}

export function buildGatewayCliChatSettingsPath(
  query: GatewayCliChatSettingsQuery,
): string {
  const descriptors = readPlainObject(query, invalidArguments);
  const keys = Object.keys(descriptors);
  if (
    keys.length > 1 ||
    keys.some((key) => key !== "workspaceId")
  ) {
    invalidArguments();
  }
  const workspaceDescriptor = descriptors.workspaceId;
  if (workspaceDescriptor === undefined) return "/api/chat/settings";

  const workspaceId = readWorkspaceId(
    readDescriptorValue(workspaceDescriptor, invalidArguments),
  );
  const search = new URLSearchParams();
  search.set("workspace_id", workspaceId);
  return `/api/chat/settings?${search.toString()}`;
}

export function parseGatewayCliChatSettingsResponse(
  input: unknown,
): GatewayCliChatSettingsResponse {
  const response = readPlainObject(input, invalidResponse);
  if (readValue(response, "object", invalidResponse) !== "chat.runtime_settings") {
    invalidResponse();
  }

  const chatMemory = parseChatMemory(
    readValue(response, "chat_memory", invalidResponse),
  );
  const scope = parseScope(readValue(response, "scope", invalidResponse));
  const serverTools = parseServerTools(
    readValue(response, "server_tools", invalidResponse),
  );

  return Object.freeze({
    chat_memory: chatMemory,
    object: "chat.runtime_settings" as const,
    scope,
    server_tools: serverTools,
  });
}

function parseChatMemory(
  input: unknown,
): GatewayCliChatSettingsResponse["chat_memory"] {
  const memory = readPlainObject(input, invalidResponse);
  if (readValue(memory, "cross_room_recall", invalidResponse) !== false) {
    invalidResponse();
  }
  if (
    readValue(memory, "max_stored_messages_per_room", invalidResponse) !==
    MAX_MEMORY_MESSAGES
  ) {
    invalidResponse();
  }
  if (readValue(memory, "persisted_room_history", invalidResponse) !== true) {
    invalidResponse();
  }

  return Object.freeze({
    cross_room_recall: false as const,
    enabled: readBoolean(readValue(memory, "enabled", invalidResponse)),
    max_context_messages: readInteger(
      readValue(memory, "max_context_messages", invalidResponse),
      1,
      MAX_MEMORY_MESSAGES,
    ),
    max_stored_messages_per_room: MAX_MEMORY_MESSAGES,
    persisted_room_history: true as const,
  });
}

function parseScope(input: unknown): GatewayCliChatSettingsResponse["scope"] {
  const scope = readPlainObject(input, invalidResponse);
  readPrivateScopeId(readValue(scope, "id", invalidResponse));
  const type = readScopeType(readValue(scope, "type", invalidResponse));
  const role = readScopeRole(readValue(scope, "role", invalidResponse));
  const canWrite = readBoolean(readValue(scope, "can_write", invalidResponse));

  if (
    (type === "user" && (role !== "owner" || !canWrite)) ||
    (type === "workspace" &&
      canWrite !== (role === "owner" || role === "admin"))
  ) {
    invalidResponse();
  }

  return Object.freeze({ can_write: canWrite, role, type });
}

function parseServerTools(
  input: unknown,
): GatewayCliChatSettingsResponse["server_tools"] {
  const serverTools = readPlainObject(input, invalidResponse);
  if (
    readValue(serverTools, "object", invalidResponse) !==
    "chat.server_tool_setting_list"
  ) {
    invalidResponse();
  }
  return Object.freeze({
    data: readServerToolArray(readValue(serverTools, "data", invalidResponse)),
    object: "chat.server_tool_setting_list" as const,
  });
}

function readServerToolArray(
  input: unknown,
): ReadonlyArray<GatewayCliChatServerToolSetting> {
  const values = readArray(input, MAX_SERVER_TOOLS, invalidResponse);
  if (values.length !== SERVER_TOOL_IDS.length) invalidResponse();

  const seen = new Set<GatewayCliChatServerToolId>();
  const output = values.map((value) => {
    const tool = parseServerTool(value);
    if (seen.has(tool.id)) invalidResponse();
    seen.add(tool.id);
    return tool;
  });
  if (SERVER_TOOL_IDS.some((id) => !seen.has(id))) invalidResponse();
  return Object.freeze(output);
}

function parseServerTool(input: unknown): GatewayCliChatServerToolSetting {
  const tool = readPlainObject(input, invalidResponse);
  const id = readServerToolId(readValue(tool, "id", invalidResponse));
  const status = readStatus(readValue(tool, "status", invalidResponse));
  const executionMode = readExecutionMode(
    readValue(tool, "execution_mode", invalidResponse),
  );
  const supportsStreaming = readBoolean(
    readValue(tool, "supports_streaming", invalidResponse),
  );
  const enabled = readBoolean(readValue(tool, "enabled", invalidResponse));
  const unavailableReason = readUnavailableReason(
    readValue(tool, "unavailable_reason", invalidResponse),
  );

  if (status === "available") {
    if (
      executionMode !== "pre_dispatch_context" ||
      !supportsStreaming ||
      unavailableReason !== null
    ) {
      invalidResponse();
    }
  } else {
    const expectedReason =
      UNAVAILABLE_REASON_BY_ID[id as keyof typeof UNAVAILABLE_REASON_BY_ID];
    if (
      executionMode !== null ||
      supportsStreaming ||
      enabled ||
      expectedReason === undefined ||
      unavailableReason !== expectedReason
    ) {
      invalidResponse();
    }
  }

  return Object.freeze({
    enabled,
    execution_mode: executionMode,
    id,
    status,
    supports_streaming: supportsStreaming,
    unavailable_reason: unavailableReason,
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

function readPrivateScopeId(input: unknown): void {
  if (
    typeof input !== "string" ||
    input.length === 0 ||
    input.length > MAX_SCOPE_ID_LENGTH ||
    input.trim() !== input ||
    CONTROL_CHARACTER_PATTERN.test(input)
  ) {
    invalidResponse();
  }
}

function readBoolean(input: unknown): boolean {
  if (typeof input !== "boolean") invalidResponse();
  return input;
}

function readInteger(input: unknown, minimum: number, maximum: number): number {
  if (
    typeof input !== "number" ||
    !Number.isSafeInteger(input) ||
    input < minimum ||
    input > maximum
  ) {
    invalidResponse();
  }
  return input;
}

function readScopeType(input: unknown): "user" | "workspace" {
  if (input !== "user" && input !== "workspace") invalidResponse();
  return input;
}

function readScopeRole(input: unknown): GatewayCliChatScopeRole {
  if (
    input !== "owner" &&
    input !== "admin" &&
    input !== "member" &&
    input !== "viewer"
  ) {
    invalidResponse();
  }
  return input;
}

function readServerToolId(input: unknown): GatewayCliChatServerToolId {
  if (
    typeof input !== "string" ||
    !SERVER_TOOL_IDS.includes(input as GatewayCliChatServerToolId)
  ) {
    invalidResponse();
  }
  return input as GatewayCliChatServerToolId;
}

function readStatus(input: unknown): "available" | "unavailable" {
  if (input !== "available" && input !== "unavailable") invalidResponse();
  return input;
}

function readExecutionMode(input: unknown): "pre_dispatch_context" | null {
  if (input !== null && input !== "pre_dispatch_context") invalidResponse();
  return input;
}

function readUnavailableReason(
  input: unknown,
): GatewayCliChatUnavailableReason | null {
  if (input === null) return null;
  if (
    typeof input !== "string" ||
    !Object.values(UNAVAILABLE_REASON_BY_ID).includes(
      input as GatewayCliChatUnavailableReason,
    )
  ) {
    invalidResponse();
  }
  return input as GatewayCliChatUnavailableReason;
}

function invalidArguments(): never {
  throw new GatewayCliChatSettingsQueryError();
}

function invalidResponse(): never {
  throw new TypeError("Invalid chat settings response");
}
