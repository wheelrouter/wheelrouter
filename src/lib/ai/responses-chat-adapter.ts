import { openAIError } from "#/lib/openai-compatible";

type JsonRecord = Record<string, unknown>;

const MAX_RESPONSES_IMAGE_URL_LENGTH = 8_192;
const MAX_RESPONSES_IMAGE_BYTES = 20 * 1024 * 1024;
const RESPONSES_IMAGE_MEDIA_TYPES = new Set([
  "image/gif",
  "image/jpeg",
  "image/png",
  "image/webp",
]);

const CHAT_COMPATIBLE_FIELDS = [
  "cache_control",
  "debug",
  "frequency_penalty",
  "metadata",
  "models",
  "parallel_tool_calls",
  "plugins",
  "presence_penalty",
  "prompt_cache_key",
  "prompt_cache_options",
  "provider",
  "reasoning",
  "route",
  "safety_identifier",
  "service_tier",
  "session_id",
  "stop_server_tools_when",
  "temperature",
  "top_k",
  "top_logprobs",
  "top_p",
  "trace",
  "user",
] as const;

const RESPONSES_COMPATIBILITY_FIELDS = new Set([
  ...CHAT_COMPATIBLE_FIELDS,
  "background",
  "conversation",
  "image_config",
  "include",
  "input",
  "instructions",
  "max_output_tokens",
  "max_tool_calls",
  "modalities",
  "model",
  "previous_response_id",
  "prompt",
  "store",
  "stream",
  "text",
  "tool_choice",
  "tools",
  "truncation",
]);

export function isResponsesChatCompatibilityRequest(body: JsonRecord) {
  if (body.stream === true) return false;
  if (
    body.tools !== undefined ||
    body.tool_choice !== undefined ||
    body.image_config !== undefined ||
    body.modalities !== undefined
  )
    return true;
  const items = Array.isArray(body.input) ? body.input : [body.input];
  return items.some(
    (item) =>
      isRecord(item) &&
      (item.type === "function_call" ||
        item.type === "function_call_output" ||
        Array.isArray(item.content)),
  );
}

// Kept for callers added with the original function-tool slice.
export const isResponsesChatToolRequest = isResponsesChatCompatibilityRequest;

export function toChatBodyFromResponses(
  body: JsonRecord,
): JsonRecord | Response {
  const unknownField = Object.keys(body).find(
    (field) => !RESPONSES_COMPATIBILITY_FIELDS.has(field),
  );
  if (unknownField) return unsupportedField(unknownField, unknownField);
  if (typeof body.model !== "string" || body.model.trim().length === 0) {
    return invalid(
      "model must be a non-empty string.",
      "invalid_model",
      "model",
    );
  }
  if (body.stream !== undefined && typeof body.stream !== "boolean") {
    return invalid(
      "stream must be a boolean when provided.",
      "invalid_stream",
      "stream",
    );
  }
  if (body.stream === true) {
    return invalid(
      "Streaming tool requests use the native Responses streaming path.",
      "invalid_stream",
      "stream",
    );
  }

  const controlsError = validateResponsesOnlyControls(body);
  if (controlsError) return controlsError;

  const messages = toChatMessages(body.input, body.instructions);
  if (messages instanceof Response) return messages;
  const tools = toChatTools(body.tools);
  if (tools instanceof Response) return tools;
  const toolChoice = toChatToolChoice(body.tool_choice);
  if (toolChoice instanceof Response) return toolChoice;

  const result: JsonRecord = { model: body.model, messages };
  for (const field of CHAT_COMPATIBLE_FIELDS) {
    if (body[field] !== undefined) result[field] = body[field];
  }
  if (body.max_output_tokens !== undefined) {
    result.max_completion_tokens = body.max_output_tokens;
  }
  if (tools !== undefined) result.tools = tools;
  if (toolChoice !== undefined) result.tool_choice = toolChoice;
  return result;
}

function toChatMessages(input: unknown, instructions: unknown) {
  const messages: Array<JsonRecord> = [];
  if (instructions !== undefined && instructions !== null) {
    if (typeof instructions !== "string") {
      return invalid(
        "instructions must be a string or null.",
        "invalid_instructions",
        "instructions",
      );
    }
    if (instructions.length > 0)
      messages.push({ role: "system", content: instructions });
  }

  if (typeof input === "string") {
    messages.push({ role: "user", content: input });
    return messages;
  }
  const items = Array.isArray(input) ? input : isRecord(input) ? [input] : null;
  if (!items || items.length === 0) {
    return invalid(
      "input must be a string, input item, or non-empty input item array.",
      "invalid_input",
      "input",
    );
  }

  const pendingCallIds = new Set<string>();
  const seenCallIds = new Set<string>();
  let pendingAssistantCalls: Array<JsonRecord> = [];
  const flushAssistantCalls = () => {
    if (pendingAssistantCalls.length === 0) return;
    messages.push({
      role: "assistant",
      content: null,
      tool_calls: pendingAssistantCalls,
    });
    pendingAssistantCalls = [];
  };

  for (const [index, item] of items.entries()) {
    if (!isRecord(item)) {
      return invalid(
        `input[${index}] must be an object.`,
        "invalid_input_item",
        `input.${index}`,
      );
    }
    if (item.type === "function_call") {
      const unsupported = validateFunctionItemFields(item, index, [
        "type",
        "call_id",
        "name",
        "arguments",
        "status",
      ]);
      if (unsupported) return unsupported;
      if (
        !nonEmptyString(item.call_id) ||
        !nonEmptyString(item.name) ||
        typeof item.arguments !== "string"
      ) {
        return invalid(
          "function_call items require non-empty call_id/name and string arguments.",
          "invalid_function_call",
          `input.${index}`,
        );
      }
      if (pendingCallIds.size > 0 && pendingAssistantCalls.length === 0) {
        return invalid(
          "A new function_call cannot begin before every pending call has an output.",
          "invalid_function_call_order",
          `input.${index}`,
        );
      }
      if (seenCallIds.has(item.call_id)) {
        return invalid(
          "function_call call_id values must be unique.",
          "duplicate_function_call",
          `input.${index}.call_id`,
        );
      }
      seenCallIds.add(item.call_id);
      pendingCallIds.add(item.call_id);
      pendingAssistantCalls.push({
        id: item.call_id,
        type: "function",
        function: { name: item.name, arguments: item.arguments },
      });
      continue;
    }
    if (item.type === "function_call_output") {
      flushAssistantCalls();
      const unsupported = validateFunctionItemFields(item, index, [
        "type",
        "call_id",
        "output",
        "status",
      ]);
      if (unsupported) return unsupported;
      const output = toChatFunctionOutput(item.output, `input.${index}.output`);
      if (output instanceof Response) return output;
      if (!nonEmptyString(item.call_id) || output === null) {
        return invalid(
          "function_call_output items require a non-empty call_id and text output.",
          "invalid_function_call_output",
          `input.${index}`,
        );
      }
      if (!pendingCallIds.has(item.call_id)) {
        return invalid(
          "function_call_output must match one pending, non-repeated call_id.",
          "invalid_function_call_output_order",
          `input.${index}.call_id`,
        );
      }
      pendingCallIds.delete(item.call_id);
      messages.push({
        role: "tool",
        tool_call_id: item.call_id,
        content: output,
      });
      continue;
    }

    flushAssistantCalls();
    if (pendingCallIds.size > 0) {
      return invalid(
        "Every pending function_call requires an output before the next message.",
        "missing_function_call_output",
        `input.${index}`,
      );
    }

    const role = item.role;
    if (
      role !== "user" &&
      role !== "assistant" &&
      role !== "system" &&
      role !== "developer"
    ) {
      return invalid(
        "Input messages require a user, assistant, system, or developer role.",
        "invalid_input_role",
        `input.${index}.role`,
      );
    }
    if (item.type !== undefined && item.type !== "message") {
      return invalid(
        'Input message type must be "message" when provided.',
        "invalid_input_item",
        `input.${index}.type`,
      );
    }
    const extraMessageField = firstUnexpectedField(item, [
      "type",
      "role",
      "content",
    ]);
    if (extraMessageField) {
      return openAIError(
        `Responses input message field ${extraMessageField} is not supported.`,
        501,
        "unsupported_responses_input_field",
        "invalid_request_error",
        `input.${index}.${extraMessageField}`,
      );
    }
    const content = toChatMessageContent(item.content, role);
    if (content instanceof Response) return content;
    messages.push({ role, content });
  }
  flushAssistantCalls();
  if (pendingCallIds.size > 0) {
    return invalid(
      "Every function_call input item requires a matching function_call_output.",
      "missing_function_call_output",
      "input",
    );
  }
  return messages;
}

function validateResponsesOnlyControls(body: JsonRecord) {
  if (
    body.background !== undefined &&
    body.background !== false &&
    body.background !== null
  ) {
    return unsupportedControl("background");
  }
  if (body.store !== undefined && body.store !== false) {
    return unsupportedControl("store");
  }
  if (
    body.previous_response_id !== undefined &&
    body.previous_response_id !== null
  ) {
    return unsupportedControl("previous_response_id");
  }
  for (const field of [
    "conversation",
    "image_config",
    "include",
    "max_tool_calls",
    "modalities",
    "prompt",
    "text",
    "truncation",
  ]) {
    if (body[field] !== undefined && body[field] !== null) {
      return unsupportedControl(field);
    }
  }
  return null;
}

function unsupportedControl(field: string) {
  return openAIError(
    `${field} is not supported on the Responses function-tool compatibility path.`,
    501,
    "unsupported_responses_control",
    "invalid_request_error",
    field,
  );
}

function toChatMessageContent(input: unknown, role: string) {
  if (typeof input === "string") return input;
  if (!Array.isArray(input) || input.length === 0) {
    return invalid(
      "Input message content must be a string or non-empty content block array.",
      "invalid_input_content",
      "input.content",
    );
  }
  const content: Array<JsonRecord> = [];
  for (const [index, part] of input.entries()) {
    const param = `input.content.${index}`;
    if (!isRecord(part)) {
      return invalid(
        "Input content blocks must be objects.",
        "invalid_input_content",
        param,
      );
    }
    if (typeof part.type !== "string") {
      return invalid(
        "Input content blocks require a string type field.",
        "invalid_input_content",
        `${param}.type`,
      );
    }
    const expectedType = role === "assistant" ? "output_text" : "input_text";
    if (part.type === expectedType) {
      if (typeof part.text !== "string") {
        return invalid(
          `${expectedType} content blocks require a string text field.`,
          "invalid_input_content",
          `${param}.text`,
        );
      }
      const extraField = firstUnexpectedField(part, ["type", "text"]);
      if (extraField) return unsupportedContentField(param, extraField);
      content.push({ type: "text", text: part.text });
      continue;
    }
    if (part.type === "input_image") {
      if (role !== "user") {
        return invalid(
          "input_image content blocks are only allowed in user messages.",
          "invalid_input_image_role",
          `${param}.type`,
        );
      }
      const image = toChatImageContent(part, param);
      if (image instanceof Response) return image;
      content.push(image);
      continue;
    }
    if (part.type === "input_file" || part.type === "input_audio") {
      return openAIError(
        `Responses content block type ${String(part.type)} is not supported.`,
        501,
        "unsupported_responses_content_block",
        "invalid_request_error",
        `${param}.type`,
      );
    }
    return openAIError(
      `Responses content block type ${String(part.type)} is not supported.`,
      501,
      "unsupported_responses_content_block",
      "invalid_request_error",
      `${param}.type`,
    );
  }
  return content;
}

function toChatImageContent(part: JsonRecord, param: string) {
  if (part.file_id !== undefined) {
    return openAIError(
      "input_image file_id references are not supported.",
      501,
      "unsupported_responses_image_reference",
      "invalid_request_error",
      `${param}.file_id`,
    );
  }
  if (typeof part.image_url !== "string" || part.image_url.length === 0) {
    return invalid(
      "input_image content blocks require a non-empty image_url string.",
      "invalid_input_image",
      `${param}.image_url`,
    );
  }
  if (
    part.detail !== undefined &&
    part.detail !== "auto" &&
    part.detail !== "low" &&
    part.detail !== "high"
  ) {
    return invalid(
      "input_image detail must be auto, low, or high.",
      "invalid_input_image",
      `${param}.detail`,
    );
  }
  const extraField = firstUnexpectedField(part, [
    "type",
    "image_url",
    "detail",
  ]);
  if (extraField) return unsupportedContentField(param, extraField);
  const imageUrlError = validateResponsesImageUrl(part.image_url, param);
  if (imageUrlError) return imageUrlError;
  return {
    type: "image_url",
    image_url: {
      url: part.image_url,
      ...(typeof part.detail === "string" ? { detail: part.detail } : {}),
    },
  };
}

function validateResponsesImageUrl(value: string, param: string) {
  if (value.startsWith("data:")) {
    const match = /^data:([^;,]+);base64,([A-Za-z0-9+/]*={0,2})$/.exec(value);
    if (!match || !RESPONSES_IMAGE_MEDIA_TYPES.has(match[1]!.toLowerCase())) {
      return invalid(
        "input_image data URLs must contain base64 PNG, JPEG, WEBP, or GIF data.",
        "invalid_input_image",
        `${param}.image_url`,
      );
    }
    const encoded = match[2]!;
    if (
      encoded.length === 0 ||
      encoded.length % 4 !== 0 ||
      (encoded.length / 4) * 3 -
        (encoded.endsWith("==") ? 2 : encoded.endsWith("=") ? 1 : 0) >
        MAX_RESPONSES_IMAGE_BYTES
    ) {
      return invalid(
        `input_image data must be non-empty and no larger than ${MAX_RESPONSES_IMAGE_BYTES} bytes.`,
        "invalid_input_image",
        `${param}.image_url`,
      );
    }
    return null;
  }
  if (value.length > MAX_RESPONSES_IMAGE_URL_LENGTH) {
    return invalid(
      `input_image URLs must be ${MAX_RESPONSES_IMAGE_URL_LENGTH} characters or fewer.`,
      "invalid_input_image",
      `${param}.image_url`,
    );
  }
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return invalid(
      "input_image image_url must be an HTTPS URL or a supported data URL.",
      "invalid_input_image",
      `${param}.image_url`,
    );
  }
  return url.protocol === "https:"
    ? null
    : invalid(
        "input_image image_url must be an HTTPS URL or a supported data URL.",
        "invalid_input_image",
        `${param}.image_url`,
      );
}

function firstUnexpectedField(input: JsonRecord, allowed: Array<string>) {
  const allowedFields = new Set(allowed);
  return Object.keys(input).find((field) => !allowedFields.has(field)) ?? null;
}

function unsupportedContentField(param: string, field: string) {
  return openAIError(
    `Responses content field ${field} is not supported.`,
    501,
    "unsupported_responses_content_field",
    "invalid_request_error",
    `${param}.${field}`,
  );
}

function unsupportedField(param: string, field: string) {
  return openAIError(
    `Responses field ${field} is not supported.`,
    501,
    "unsupported_responses_field",
    "invalid_request_error",
    param,
  );
}

function validateFunctionItemFields(
  item: JsonRecord,
  index: number,
  allowed: Array<string>,
) {
  const extraField = firstUnexpectedField(item, allowed);
  if (extraField)
    return unsupportedField(`input.${index}.${extraField}`, extraField);
  if (
    item.status !== undefined &&
    item.status !== "in_progress" &&
    item.status !== "completed" &&
    item.status !== "incomplete"
  ) {
    return invalid(
      "Function item status must be in_progress, completed, or incomplete.",
      "invalid_function_status",
      `input.${index}.status`,
    );
  }
  return null;
}

function toChatTools(input: unknown): Array<JsonRecord> | undefined | Response {
  if (input === undefined) return undefined;
  if (!Array.isArray(input) || input.length === 0) {
    return invalid(
      "tools must be a non-empty array.",
      "invalid_tools",
      "tools",
    );
  }
  const tools: Array<JsonRecord> = [];
  for (const [index, tool] of input.entries()) {
    if (!isRecord(tool) || tool.type !== "function") {
      return openAIError(
        "Only client-executed function tools are supported on this Responses path.",
        501,
        "unsupported_responses_tool",
        "invalid_request_error",
        `tools.${index}`,
      );
    }
    const extraField = firstUnexpectedField(tool, [
      "type",
      "name",
      "description",
      "parameters",
      "strict",
    ]);
    if (extraField)
      return unsupportedField(`tools.${index}.${extraField}`, extraField);
    if (!nonEmptyString(tool.name)) {
      return invalid(
        "Function tools require a non-empty name.",
        "invalid_tool",
        `tools.${index}.name`,
      );
    }
    if (tool.parameters !== undefined && !isRecord(tool.parameters)) {
      return invalid(
        "Function tool parameters must be a JSON Schema object.",
        "invalid_tool",
        `tools.${index}.parameters`,
      );
    }
    if (
      tool.description !== undefined &&
      typeof tool.description !== "string"
    ) {
      return invalid(
        "Function tool description must be a string.",
        "invalid_tool",
        `tools.${index}.description`,
      );
    }
    if (tool.strict !== undefined && typeof tool.strict !== "boolean") {
      return invalid(
        "Function tool strict must be a boolean.",
        "invalid_tool",
        `tools.${index}.strict`,
      );
    }
    tools.push({
      type: "function",
      function: {
        name: tool.name,
        ...(typeof tool.description === "string"
          ? { description: tool.description }
          : {}),
        ...(tool.parameters ? { parameters: tool.parameters } : {}),
        ...(typeof tool.strict === "boolean" ? { strict: tool.strict } : {}),
      },
    });
  }
  return tools;
}

function toChatToolChoice(input: unknown): unknown | Response {
  if (input === undefined) return undefined;
  if (input === "auto" || input === "none" || input === "required")
    return input;
  if (
    isRecord(input) &&
    input.type === "function" &&
    nonEmptyString(input.name)
  ) {
    const extraField = firstUnexpectedField(input, ["type", "name"]);
    if (extraField)
      return unsupportedField(`tool_choice.${extraField}`, extraField);
    return { type: "function", function: { name: input.name } };
  }
  return invalid(
    "tool_choice must be auto, none, required, or a named function choice.",
    "invalid_tool_choice",
    "tool_choice",
  );
}

export async function toResponsesResponse(response: Response) {
  if (!response.ok) return redactChatFailure(response);
  if (!response.headers.get("content-type")?.includes("application/json")) {
    return malformedChatSuccess(response);
  }
  let json: JsonRecord;
  try {
    const parsed = await response.json();
    if (!isRecord(parsed)) return malformedChatSuccess(response);
    json = parsed;
  } catch {
    return malformedChatSuccess(response);
  }
  const choice = Array.isArray(json.choices) ? json.choices[0] : undefined;
  if (!isRecord(choice) || !isRecord(choice.message)) {
    return malformedChatSuccess(response);
  }
  const message = choice.message;
  if (
    message.images !== undefined ||
    message.image !== undefined ||
    message.audio !== undefined
  ) {
    return malformedChatSuccess(response);
  }
  const isIncomplete =
    choice.finish_reason === "length" ||
    choice.finish_reason === "content_filter";
  const outputStatus = isIncomplete ? "incomplete" : "completed";
  const output: Array<JsonRecord> = [];
  const outputText = readAssistantText(message.content);
  if (outputText === null) return malformedChatSuccess(response);
  if (outputText.length > 0) {
    output.push({
      id: `msg_${safeId(json.id)}`,
      type: "message",
      role: "assistant",
      status: outputStatus,
      content: [{ type: "output_text", text: outputText, annotations: [] }],
    });
  }
  if (message.tool_calls !== undefined) {
    if (!Array.isArray(message.tool_calls))
      return malformedChatSuccess(response);
    for (const call of message.tool_calls) {
      if (
        !isRecord(call) ||
        !nonEmptyString(call.id) ||
        !isRecord(call.function) ||
        !nonEmptyString(call.function.name) ||
        typeof call.function.arguments !== "string"
      ) {
        return malformedChatSuccess(response);
      }
      output.push({
        id: `fc_${call.id}`,
        type: "function_call",
        call_id: call.id,
        name: call.function.name,
        arguments: call.function.arguments,
        status: outputStatus,
      });
    }
  }
  if (output.length === 0) return malformedChatSuccess(response);

  const headers = responseHeaders(response);
  const usage = readReliableUsage(json.usage);
  if (!usage) headers.set("x-gateway-accounting-state", "pending");
  return Response.json(
    {
      id: nonEmptyString(json.id) ? json.id : `resp_${crypto.randomUUID()}`,
      object: "response",
      created_at:
        typeof json.created === "number"
          ? json.created
          : Math.floor(Date.now() / 1000),
      model: typeof json.model === "string" ? json.model : null,
      status: outputStatus,
      ...(response.headers.get("x-generation-id")
        ? {
            gateway_generation_id: response.headers.get("x-generation-id"),
          }
        : {}),
      ...(typeof json.upstream_model === "string"
        ? { upstream_model: json.upstream_model }
        : {}),
      output,
      output_text: outputText,
      ...(isIncomplete
        ? { incomplete_details: { reason: choice.finish_reason } }
        : {}),
      ...(usage
        ? { usage }
        : { gateway_accounting_status: "pending_reconciliation" }),
    },
    { headers, status: response.status, statusText: response.statusText },
  );
}

function toChatFunctionOutput(
  input: unknown,
  param: string,
): string | null | Response {
  if (typeof input === "string") return input;
  if (!Array.isArray(input) || input.length === 0) return null;
  const texts: Array<string> = [];
  for (const [index, part] of input.entries()) {
    if (
      !isRecord(part) ||
      part.type !== "input_text" ||
      typeof part.text !== "string"
    ) {
      return null;
    }
    const extraField = firstUnexpectedField(part, ["type", "text"]);
    if (extraField)
      return unsupportedField(`${param}.${index}.${extraField}`, extraField);
    texts.push(part.text);
  }
  return texts.join("");
}

function readAssistantText(input: unknown): string | null {
  if (input === null || input === undefined) return "";
  if (typeof input === "string") return input;
  if (!Array.isArray(input)) return null;
  const texts: Array<string> = [];
  for (const part of input) {
    if (
      !isRecord(part) ||
      part.type !== "text" ||
      typeof part.text !== "string"
    ) {
      return null;
    }
    texts.push(part.text);
  }
  return texts.join("");
}

function redactChatFailure(response: Response) {
  if (response.status < 500) return response;
  return Response.json(
    {
      error: {
        code: "provider_error",
        message: "Upstream provider request failed.",
        type: "api_error",
      },
    },
    {
      headers: responseHeaders(response),
      status: response.status,
      statusText: response.statusText,
    },
  );
}

function malformedChatSuccess(response: Response) {
  return Response.json(
    {
      error: {
        code: "invalid_provider_response",
        message: "Upstream provider returned an invalid response.",
        type: "api_error",
      },
    },
    { headers: responseHeaders(response), status: 502 },
  );
}

function responseHeaders(response: Response) {
  const headers = new Headers(response.headers);
  headers.delete("content-length");
  headers.delete("content-encoding");
  headers.set("content-type", "application/json; charset=utf-8");
  return headers;
}

function invalid(message: string, code: string, param: string) {
  return openAIError(message, 400, code, "invalid_request_error", param);
}

function readReliableUsage(input: unknown) {
  if (!isRecord(input)) return null;
  const inputTokens = readTokenCount(input.prompt_tokens);
  const outputTokens = readTokenCount(input.completion_tokens);
  const suppliedTotalTokens = readTokenCount(input.total_tokens);
  if (
    inputTokens === null ||
    outputTokens === null ||
    (input.total_tokens !== undefined && suppliedTotalTokens === null)
  ) {
    return null;
  }
  const totalTokens = suppliedTotalTokens ?? inputTokens + outputTokens;
  if (totalTokens < inputTokens + outputTokens) return null;
  return {
    input_tokens: inputTokens,
    output_tokens: outputTokens,
    total_tokens: totalTokens,
    ...(typeof input.cost === "number" ? { cost: input.cost } : {}),
    ...(typeof input.cost_micro_usd === "number"
      ? { cost_micro_usd: input.cost_micro_usd }
      : {}),
    ...(isRecord(input.cost_details)
      ? { cost_details: input.cost_details }
      : {}),
  };
}

function readTokenCount(input: unknown) {
  return typeof input === "number" && Number.isSafeInteger(input) && input >= 0
    ? input
    : null;
}

function safeId(input: unknown) {
  return nonEmptyString(input) ? input : crypto.randomUUID();
}

function nonEmptyString(input: unknown): input is string {
  return typeof input === "string" && input.trim().length > 0;
}

function isRecord(input: unknown): input is JsonRecord {
  return Boolean(input && typeof input === "object" && !Array.isArray(input));
}
