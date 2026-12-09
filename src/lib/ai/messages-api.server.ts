import { openAIError, readOpenAIJsonObjectBody } from "#/lib/openai-compatible";
import { createMessagesStreamResponse } from "#/lib/ai/messages-stream";

type MessagesRequestBody = Record<string, unknown>;

export async function handleMessagesApiPost(request: Request) {
  const parsed = await readOpenAIJsonObjectBody<MessagesRequestBody>(request);

  if (!parsed.ok) {
    return parsed.response;
  }

  const chatBody = toChatCompletionBody(parsed.body);

  if (chatBody instanceof Response) {
    return toMessagesErrorResponse(chatBody);
  }

  const { handleChatCompletionsApiPost } =
    await import("#/lib/ai/chat-completions-api.server");
  const chatResponse = await handleChatCompletionsApiPost(
    new Request(request.url, {
      body: JSON.stringify(chatBody),
      headers: request.headers,
      method: "POST",
      signal: request.signal,
    }),
  );

  if (!chatResponse.ok) {
    return toMessagesErrorResponse(chatResponse);
  }

  return parsed.body.stream === true
    ? createMessagesStreamResponse(chatResponse, { signal: request.signal })
    : toMessagesResponse(chatResponse);
}

async function toMessagesErrorResponse(response: Response) {
  const status = response.status;
  const headers = new Headers(response.headers);
  headers.delete("content-length");
  headers.delete("content-encoding");
  headers.set("content-type", "application/json; charset=utf-8");
  const type =
    status === 400
      ? "invalid_request_error"
      : status === 401 || status === 403
        ? "authentication_error"
        : status === 429
          ? "rate_limit_error"
          : status === 503
            ? "overloaded_error"
            : "api_error";
  const message =
    status < 500
      ? status === 429
        ? "Rate limit exceeded."
        : status === 400
          ? "The request is invalid."
          : "Authentication failed."
      : "Upstream provider request failed.";
  return Response.json(
    { type: "error", error: { type, message } },
    {
      status,
      statusText: response.statusText,
      headers,
    },
  );
}

export function toChatCompletionBodyForTest(body: MessagesRequestBody) {
  return toChatCompletionBody(body);
}

export async function toMessagesResponseForTest(response: Response) {
  return toMessagesResponse(response);
}

function toChatCompletionBody(body: MessagesRequestBody) {
  if (
    typeof body.max_tokens !== "number" ||
    !Number.isInteger(body.max_tokens) ||
    body.max_tokens < 1
  ) {
    return openAIError(
      "max_tokens must be a positive integer.",
      400,
      "invalid_max_tokens",
      "invalid_request_error",
      "max_tokens",
    );
  }
  const messages = normalizeMessages(body);
  if (messages instanceof Response) {
    return messages;
  }

  return {
    ...copyChatCompatibleFields(body),
    max_tokens: body.max_tokens,
    messages,
    model: body.model,
    ...(body.stream === true ? { stream: true } : {}),
    ...(Array.isArray(body.models) ? { models: body.models } : {}),
    ...(Array.isArray(body.stop_sequences)
      ? { stop: body.stop_sequences }
      : {}),
    ...(body.tools !== undefined ? { tools: normalizeTools(body.tools) } : {}),
    ...(body.tool_choice !== undefined
      ? { tool_choice: normalizeToolChoice(body.tool_choice) }
      : {}),
    ...(typeof body.session_id === "string"
      ? { session_id: body.session_id }
      : {}),
  };
}

function normalizeMessages(body: MessagesRequestBody) {
  if (!Array.isArray(body.messages) || body.messages.length === 0) {
    return openAIError(
      "messages must be a non-empty array.",
      400,
      "invalid_messages",
    );
  }

  const messages: Array<Record<string, unknown>> = [];
  const systemContent = normalizeSystemContent(body.system);

  if (systemContent instanceof Response) {
    return systemContent;
  }

  if (systemContent) {
    messages.push({ content: systemContent, role: "system" });
  }

  for (const message of body.messages) {
    if (!isRecord(message)) {
      return openAIError(
        "Each message must be an object.",
        400,
        "invalid_messages",
      );
    }

    const role = message.role;
    if (role !== "user" && role !== "assistant") {
      return openAIError(
        "Messages API roles must be user or assistant.",
        400,
        "invalid_messages",
      );
    }

    const normalized = normalizeMessage(message, role);
    if (normalized instanceof Response) {
      return normalized;
    }
    messages.push(...normalized);
  }

  return messages;
}

function normalizeSystemContent(input: unknown) {
  if (input === undefined || input === null) {
    return null;
  }

  if (typeof input === "string") {
    return input;
  }

  if (Array.isArray(input)) {
    const parts = input.flatMap((part) =>
      isRecord(part) && part.type === "text" && typeof part.text === "string"
        ? [part.text]
        : [],
    );
    return parts.length > 0 ? parts.join("\n") : null;
  }

  return openAIError(
    "system must be a string or text block array.",
    400,
    "invalid_system",
  );
}

function normalizeMessage(
  message: Record<string, unknown>,
  role: "user" | "assistant",
) {
  const input = message.content;
  if (typeof input === "string" || input === null) {
    return [{ content: input, role }];
  }

  if (!Array.isArray(input)) {
    return openAIError(
      "message content must be a string, null, or content block array.",
      400,
      "invalid_message_content",
    );
  }

  const parts: Array<Record<string, unknown>> = [];
  const toolCalls: Array<Record<string, unknown>> = [];
  const result: Array<Record<string, unknown>> = [];
  const flushUserParts = () => {
    if (parts.length > 0)
      result.push({ content: parts.splice(0), role: "user" });
  };
  for (const part of input) {
    if (!isRecord(part) || typeof part.type !== "string") {
      return openAIError(
        "message content blocks must include a type.",
        400,
        "invalid_message_content",
      );
    }

    if (part.type === "text" && typeof part.text === "string") {
      parts.push({ text: part.text, type: "text" });
      continue;
    }

    // Accept OpenRouter/OpenAI-style image_url blocks when callers already send
    // that shape. Native Anthropic image source conversion will be added with
    // multimodal provider conformance tests.
    if (part.type === "image_url" && isRecord(part.image_url)) {
      parts.push({ image_url: part.image_url, type: "image_url" });
      continue;
    }

    if (
      role === "assistant" &&
      part.type === "tool_use" &&
      typeof part.id === "string" &&
      typeof part.name === "string"
    ) {
      toolCalls.push({
        id: part.id,
        type: "function",
        function: {
          name: part.name,
          arguments: JSON.stringify(part.input ?? {}),
        },
      });
      continue;
    }

    if (
      role === "user" &&
      part.type === "tool_result" &&
      typeof part.tool_use_id === "string"
    ) {
      flushUserParts();
      result.push({
        role: "tool",
        tool_call_id: part.tool_use_id,
        content: readToolResultContent(part.content),
        ...(typeof part.is_error === "boolean"
          ? { is_error: part.is_error }
          : {}),
      });
      continue;
    }

    return openAIError(
      `Messages content block type ${part.type} is not supported yet.`,
      501,
      "unsupported_messages_content_block",
      "invalid_request_error",
      "messages.content",
    );
  }

  if (role === "assistant") {
    return [
      {
        role,
        content: parts.length > 0 ? parts : null,
        ...(toolCalls.length > 0 ? { tool_calls: toolCalls } : {}),
      },
    ];
  }
  flushUserParts();
  return result;
}

function normalizeTools(input: unknown) {
  if (!Array.isArray(input)) return input;
  return input.map((tool) =>
    isRecord(tool) &&
    typeof tool.name === "string" &&
    isRecord(tool.input_schema)
      ? {
          type: "function",
          function: {
            name: tool.name,
            ...(typeof tool.description === "string"
              ? { description: tool.description }
              : {}),
            parameters: tool.input_schema,
          },
        }
      : tool,
  );
}

function normalizeToolChoice(input: unknown) {
  if (!isRecord(input) || typeof input.type !== "string") return input;
  if (input.type === "any") return "required";
  if (input.type === "auto" || input.type === "none") return input.type;
  return input.type === "tool" && typeof input.name === "string"
    ? { type: "function", function: { name: input.name } }
    : input;
}

function readToolResultContent(input: unknown) {
  if (typeof input === "string") return input;
  if (!Array.isArray(input)) return "";
  const content: Array<Record<string, unknown>> = [];
  let hasImage = false;
  for (const part of input) {
    if (!isRecord(part)) continue;
    if (part.type === "text" && typeof part.text === "string") {
      content.push({ type: "text", text: part.text });
      continue;
    }
    if (part.type !== "image" || !isRecord(part.source)) continue;
    const source = part.source;
    let url: string | null = null;
    if (source.type === "url" && typeof source.url === "string") {
      url = source.url;
    } else if (
      source.type === "base64" &&
      typeof source.media_type === "string" &&
      typeof source.data === "string"
    ) {
      url = `data:${source.media_type};base64,${source.data}`;
    }
    if (url) {
      hasImage = true;
      content.push({ type: "image_url", image_url: { url } });
    }
  }
  return hasImage
    ? content
    : content
        .flatMap((part) => (typeof part.text === "string" ? [part.text] : []))
        .join("");
}

function copyChatCompatibleFields(body: MessagesRequestBody) {
  const copy: Record<string, unknown> = {};
  const fields = [
    "cache_control",
    "metadata",
    "models",
    "plugins",
    "provider",
    "reasoning",
    "route",
    "service_tier",
    "stop_server_tools_when",
    "temperature",
    "thinking",
    "top_k",
    "top_p",
    "trace",
    "user",
  ];

  for (const field of fields) {
    if (body[field] !== undefined) {
      copy[field] = body[field];
    }
  }

  return copy;
}

async function toMessagesResponse(response: Response) {
  if (!response.headers.get("content-type")?.includes("application/json")) {
    return response;
  }

  const json = (await response.json()) as Record<string, unknown>;
  const choice =
    Array.isArray(json.choices) && isRecord(json.choices[0])
      ? json.choices[0]
      : {};
  const message = isRecord(choice.message) ? choice.message : {};
  const content = readAssistantContent(message);
  const usage = isRecord(json.usage) ? json.usage : {};
  const promptDetails = isRecord(usage.prompt_tokens_details)
    ? usage.prompt_tokens_details
    : {};
  const cacheCreationInputTokens = readOptionalInteger(
    promptDetails.cache_write_tokens,
  );
  const cacheReadInputTokens = readOptionalInteger(promptDetails.cached_tokens);
  const normalizedInputTokens = readInteger(usage.prompt_tokens);
  const inputTokens =
    response.headers.get("x-gateway-provider") === "anthropic"
      ? Math.max(
          0,
          normalizedInputTokens -
            (cacheCreationInputTokens ?? 0) -
            (cacheReadInputTokens ?? 0),
        )
      : normalizedInputTokens;
  const headers = new Headers(response.headers);
  headers.delete("content-length");
  headers.delete("content-encoding");
  headers.set("content-type", "application/json; charset=utf-8");

  // Keep gateway headers such as x-generation-id, rate-limit, credits, routing,
  // and BYOK metadata intact while translating only the JSON body shape.
  return Response.json(
    {
      content,
      id: typeof json.id === "string" ? json.id : `msg_${crypto.randomUUID()}`,
      model: typeof json.model === "string" ? json.model : null,
      role: "assistant",
      stop_reason: mapFinishReason(choice.finish_reason),
      stop_sequence: null,
      type: "message",
      usage: {
        cache_creation: null,
        cache_creation_input_tokens: cacheCreationInputTokens,
        cache_read_input_tokens: cacheReadInputTokens,
        cost: readNumber(usage.cost),
        input_tokens: inputTokens,
        is_byok: response.headers.get("x-gateway-byok") === "true",
        output_tokens: readInteger(usage.completion_tokens),
        server_tool_use: null,
        service_tier: null,
      },
      ...(isRecord(json.openrouter_metadata)
        ? { openrouter_metadata: json.openrouter_metadata }
        : {}),
      ...(response.headers.get("x-gateway-provider")
        ? { provider: response.headers.get("x-gateway-provider") }
        : {}),
    },
    {
      headers,
      status: response.status,
      statusText: response.statusText,
    },
  );
}

function readAssistantText(input: unknown) {
  if (typeof input === "string") {
    return input;
  }

  if (!Array.isArray(input)) {
    return "";
  }

  return input
    .flatMap((part) =>
      isRecord(part) && part.type === "text" && typeof part.text === "string"
        ? [part.text]
        : [],
    )
    .join("");
}

function readAssistantContent(message: Record<string, unknown>) {
  const text = readAssistantText(message.content);
  const content: Array<Record<string, unknown>> = text
    ? [{ text, type: "text" }]
    : [];
  if (Array.isArray(message.tool_calls)) {
    for (const call of message.tool_calls) {
      if (!isRecord(call) || !isRecord(call.function)) continue;
      if (typeof call.id !== "string" || typeof call.function.name !== "string")
        continue;
      let parsedInput: unknown = {};
      if (typeof call.function.arguments === "string") {
        try {
          parsedInput = JSON.parse(call.function.arguments);
        } catch {
          parsedInput = {};
        }
      }
      content.push({
        type: "tool_use",
        id: call.id,
        name: call.function.name,
        input: parsedInput,
      });
    }
  }
  return content;
}

function mapFinishReason(input: unknown) {
  switch (input) {
    case "stop":
      return "end_turn";
    case "length":
      return "max_tokens";
    case "tool_calls":
      return "tool_use";
    default:
      return typeof input === "string" ? input : null;
  }
}

function readInteger(input: unknown) {
  return typeof input === "number" && Number.isFinite(input)
    ? Math.max(0, Math.round(input))
    : 0;
}

function readOptionalInteger(input: unknown) {
  return typeof input === "number" && Number.isFinite(input)
    ? Math.max(0, Math.round(input))
    : null;
}

function readNumber(input: unknown) {
  return typeof input === "number" && Number.isFinite(input) ? input : null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
