import { types as nodeUtilTypes } from "node:util";

const MAX_OBJECT_PROPERTIES = 16;
const MAX_PROPERTY_KEY_LENGTH = 128;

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

const AVAILABILITY_BY_ID = {
  "openrouter:advisor": "conditional",
  "openrouter:datetime": "always",
  "openrouter:fusion": "conditional",
  "openrouter:image_generation": "never",
  "openrouter:shell": "never",
  "openrouter:subagent": "conditional",
  "openrouter:web_fetch": "always",
  "openrouter:web_search": "conditional",
} as const;

const UNAVAILABLE_REASON_BY_ID = {
  "openrouter:advisor": "advisor_model_not_configured",
  "openrouter:fusion": "fusion_models_not_configured",
  "openrouter:image_generation": "image_generation_adapter_not_certified",
  "openrouter:shell": "sandbox_runtime_not_implemented",
  "openrouter:subagent": "subagent_model_not_configured",
  "openrouter:web_search": "search_provider_not_configured",
} as const;

type GatewayCliChatServerToolId = (typeof SERVER_TOOL_IDS)[number];
type GatewayCliChatServerToolUnavailableReason =
  (typeof UNAVAILABLE_REASON_BY_ID)[keyof typeof UNAVAILABLE_REASON_BY_ID];

export type GatewayCliChatServerTool = Readonly<{
  execution_mode: "pre_dispatch_context" | null;
  id: GatewayCliChatServerToolId;
  status: "available" | "unavailable";
  supports_streaming: boolean;
  unavailable_reason: GatewayCliChatServerToolUnavailableReason | null;
}>;

export type GatewayCliChatServerToolsResponse = Readonly<{
  data: ReadonlyArray<GatewayCliChatServerTool>;
  object: "chat.server_tool_capability_list";
}>;

export function buildGatewayCliChatServerToolsPath(): "/api/chat/server-tools" {
  return "/api/chat/server-tools";
}

export function parseGatewayCliChatServerToolsResponse(
  input: unknown,
): GatewayCliChatServerToolsResponse {
  const response = readPlainObject(input);
  if (
    readValue(response, "object") !== "chat.server_tool_capability_list"
  ) {
    invalidResponse();
  }

  return Object.freeze({
    data: readServerTools(readValue(response, "data")),
    object: "chat.server_tool_capability_list" as const,
  });
}

function readServerTools(input: unknown): ReadonlyArray<GatewayCliChatServerTool> {
  const values = readArray(input);
  if (values.length !== SERVER_TOOL_IDS.length) invalidResponse();

  const seen = new Set<GatewayCliChatServerToolId>();
  const tools = values.map((value) => {
    const tool = readServerTool(value);
    if (seen.has(tool.id)) invalidResponse();
    seen.add(tool.id);
    return tool;
  });
  if (SERVER_TOOL_IDS.some((id) => !seen.has(id))) invalidResponse();
  return Object.freeze(tools);
}

function readServerTool(input: unknown): GatewayCliChatServerTool {
  const descriptors = readPlainObject(input);
  const id = readServerToolId(readValue(descriptors, "id"));
  const status = readStatus(readValue(descriptors, "status"));
  const executionMode = readExecutionMode(
    readValue(descriptors, "execution_mode"),
  );
  const supportsStreaming = readBoolean(
    readValue(descriptors, "supports_streaming"),
  );
  const unavailableReason = readUnavailableReason(
    readValue(descriptors, "unavailable_reason"),
  );
  const availability = AVAILABILITY_BY_ID[id];

  if (status === "available") {
    if (
      availability === "never" ||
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
      availability === "always" ||
      executionMode !== null ||
      supportsStreaming ||
      expectedReason === undefined ||
      unavailableReason !== expectedReason
    ) {
      invalidResponse();
    }
  }

  return Object.freeze({
    execution_mode: executionMode,
    id,
    status,
    supports_streaming: supportsStreaming,
    unavailable_reason: unavailableReason,
  });
}

function readPlainObject(input: unknown): PropertyDescriptorMap {
  if (
    typeof input !== "object" ||
    input === null ||
    Array.isArray(input) ||
    nodeUtilTypes.isProxy(input)
  ) {
    invalidResponse();
  }

  try {
    const prototype = Object.getPrototypeOf(input);
    if (prototype !== Object.prototype && prototype !== null) invalidResponse();
    rejectAccessorsAndSymbols(input);
    const descriptors = Object.getOwnPropertyDescriptors(input);
    if (Object.keys(descriptors).length > MAX_OBJECT_PROPERTIES) {
      invalidResponse();
    }
    return descriptors;
  } catch {
    return invalidResponse();
  }
}

function readArray(input: unknown): readonly unknown[] {
  if (!Array.isArray(input) || nodeUtilTypes.isProxy(input)) invalidResponse();

  try {
    if (Object.getPrototypeOf(input) !== Array.prototype) invalidResponse();
    rejectAccessorsAndSymbols(input);
    const descriptors = Object.getOwnPropertyDescriptors(input);
    const length = Object.getOwnPropertyDescriptor(input, "length")?.value;
    if (
      length !== SERVER_TOOL_IDS.length ||
      Reflect.ownKeys(input).length !== length + 1
    ) {
      invalidResponse();
    }

    const output: unknown[] = [];
    for (let index = 0; index < length; index += 1) {
      const descriptor = descriptors[index];
      if (!descriptor || !("value" in descriptor)) invalidResponse();
      output.push(descriptor.value);
    }
    return output;
  } catch {
    return invalidResponse();
  }
}

function rejectAccessorsAndSymbols(input: object): void {
  for (const key of Reflect.ownKeys(input)) {
    if (typeof key !== "string" || key.length > MAX_PROPERTY_KEY_LENGTH) {
      invalidResponse();
    }
    const descriptor = Object.getOwnPropertyDescriptor(input, key);
    if (!descriptor || "get" in descriptor || "set" in descriptor) {
      invalidResponse();
    }
  }
}

function readValue(descriptors: PropertyDescriptorMap, key: string): unknown {
  const descriptor = descriptors[key];
  if (!descriptor || !("value" in descriptor)) invalidResponse();
  return descriptor.value;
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
  if (input !== "pre_dispatch_context" && input !== null) invalidResponse();
  return input;
}

function readBoolean(input: unknown): boolean {
  if (typeof input !== "boolean") invalidResponse();
  return input;
}

function readUnavailableReason(
  input: unknown,
): GatewayCliChatServerToolUnavailableReason | null {
  if (input === null) return null;
  if (
    typeof input !== "string" ||
    !Object.values(UNAVAILABLE_REASON_BY_ID).includes(
      input as GatewayCliChatServerToolUnavailableReason,
    )
  ) {
    invalidResponse();
  }
  return input as GatewayCliChatServerToolUnavailableReason;
}

function invalidResponse(): never {
  throw new TypeError("Invalid chat server-tools response");
}
