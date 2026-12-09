import { openAIError } from "#/lib/gateway-core/openai-compatible";

type AnthropicContentBlock =
  | { type: "text"; text: string }
  | { type: "tool_use"; id: string; name: string; input: unknown }
  | {
      type: "tool_result";
      tool_use_id: string;
      content:
        | string
        | Array<
            | { type: "text"; text: string }
            | {
                type: "image";
                source:
                  | { type: "base64"; media_type: string; data: string }
                  | { type: "url"; url: string };
              }
          >;
      is_error?: boolean;
    };

type AnthropicMessage = {
  role: "user" | "assistant";
  content: string | Array<AnthropicContentBlock>;
};

type AnthropicTool = {
  name: string;
  description?: string;
  input_schema: Record<string, unknown>;
};

type AnthropicResponse = {
  id?: string;
  content?: Array<{
    type: string;
    text?: string;
    id?: string;
    name?: string;
    input?: unknown;
  }>;
  stop_reason?: string | null;
  usage?: {
    input_tokens?: number;
    output_tokens?: number;
    cache_read_input_tokens?: number;
    cache_creation_input_tokens?: number;
  };
};

export async function createAnthropicChatCompletion(
  body: Record<string, unknown>,
  gatewayModelId: string,
  options: {
    apiKeyOverride?: string;
    baseUrlOverride?: string;
    signal?: AbortSignal;
  } = {},
) {
  const anthropicKey = options.apiKeyOverride ?? process.env.ANTHROPIC_API_KEY;

  if (!anthropicKey || anthropicKey === "xxx") {
    return openAIError(
      "ANTHROPIC_API_KEY is not configured on this gateway.",
      501,
      "provider_not_configured",
    );
  }

  const payload = toAnthropicPayload(body);

  if (payload instanceof Response) {
    return payload;
  }

  const baseUrl =
    options.baseUrlOverride ??
    process.env.ANTHROPIC_BASE_URL ??
    "https://api.anthropic.com";
  const proxy = process.env.HTTPS_PROXY ?? process.env.HTTP_PROXY;

  if (body.stream === true) {
    return createAnthropicStreamingResponse(
      { ...payload, stream: true },
      gatewayModelId,
      { anthropicKey, baseUrl, proxy },
      options.signal,
    );
  }

  let upstream: Response;

  try {
    const { fetch: undiciFetch, ProxyAgent } = await import("undici");
    const dispatcher = proxy ? new ProxyAgent(proxy) : undefined;
    upstream = (await undiciFetch(toAnthropicMessagesUrl(baseUrl), {
      body: JSON.stringify(payload),
      dispatcher,
      headers: {
        "anthropic-version": "2023-06-01",
        "content-type": "application/json",
        "x-api-key": anthropicKey,
      },
      method: "POST",
      signal: options.signal,
    })) as unknown as Response;
  } catch {
    if (options.signal?.aborted) return requestCancelledResponse();
    console.error("Anthropic upstream request failed.");
    return openAIError(
      "Anthropic upstream request failed.",
      502,
      "upstream_error",
    );
  }

  const responseBody = await upstream.text();

  if (!upstream.ok) {
    return openAIError(
      readAnthropicError(responseBody) ?? "Anthropic upstream request failed.",
      upstream.status,
      "upstream_error",
    );
  }

  let data: AnthropicResponse;

  try {
    data = JSON.parse(responseBody) as AnthropicResponse;
  } catch {
    return openAIError(
      "Anthropic upstream returned invalid JSON.",
      502,
      "upstream_error",
    );
  }

  return Response.json(toOpenAIChatCompletion(data, gatewayModelId));
}

async function createAnthropicStreamingResponse(
  payload: Record<string, unknown>,
  gatewayModelId: string,
  opts: { anthropicKey: string; baseUrl: string; proxy: string | undefined },
  externalSignal?: AbortSignal,
): Promise<Response> {
  let upstream: Response;
  const abortController = new AbortController();
  const abortFromExternalSignal = () =>
    abortController.abort(
      externalSignal?.reason ?? "Client request cancelled.",
    );
  if (externalSignal?.aborted) abortFromExternalSignal();
  else
    externalSignal?.addEventListener("abort", abortFromExternalSignal, {
      once: true,
    });
  const unlinkExternalSignal = () =>
    externalSignal?.removeEventListener("abort", abortFromExternalSignal);
  try {
    const { fetch: undiciFetch, ProxyAgent } = await import("undici");
    const dispatcher = opts.proxy ? new ProxyAgent(opts.proxy) : undefined;
    upstream = (await undiciFetch(toAnthropicMessagesUrl(opts.baseUrl), {
      body: JSON.stringify(payload),
      dispatcher,
      headers: {
        "anthropic-version": "2023-06-01",
        "content-type": "application/json",
        "x-api-key": opts.anthropicKey,
      },
      method: "POST",
      signal: abortController.signal,
    })) as unknown as Response;
  } catch {
    unlinkExternalSignal();
    if (abortController.signal.aborted) return requestCancelledResponse();
    console.error("Anthropic upstream streaming request failed.");
    return openAIError(
      "Anthropic upstream request failed.",
      502,
      "upstream_error",
    );
  }

  if (!upstream.ok || !upstream.body) {
    unlinkExternalSignal();
    const errText = await upstream.text().catch(() => "");
    return openAIError(
      readAnthropicError(errText) ?? "Anthropic upstream request failed.",
      upstream.status,
      "upstream_error",
    );
  }

  const readable = anthropicSseToOpenAiSse(upstream.body, {
    id: `chatcmpl_${crypto.randomUUID()}`,
    created: Math.floor(Date.now() / 1000),
    model: gatewayModelId,
  }, { abortController, externalSignal, unlinkExternalSignal });

  return new Response(readable, {
    headers: {
      "content-type": "text/event-stream",
      "cache-control": "no-cache",
      "x-accel-buffering": "no",
    },
  });
}

export function anthropicSseToOpenAiSse(
  upstreamBody: ReadableStream<Uint8Array>,
  meta: { id: string; created: number; model: string },
  options: {
    abortController?: AbortController;
    externalSignal?: AbortSignal;
    unlinkExternalSignal?: () => void;
  } = {},
): ReadableStream<Uint8Array> {
  const { id, created, model } = meta;
  const { externalSignal, unlinkExternalSignal = () => undefined } = options;
  const abortController = options.abortController ?? new AbortController();
  const streamingState = createAnthropicStreamingState();

  // Transform Anthropic SSE events into OpenAI SSE chunks.
  let buf = "";
  const encoder = new TextEncoder();
  const decoder = new TextDecoder();
  let reader: ReadableStreamDefaultReader<Uint8Array> | undefined;
  let upstreamCancelled = false;

  async function cancelUpstream(reason: unknown) {
    if (upstreamCancelled) return;
    upstreamCancelled = true;
    abortController.abort(reason);
    unlinkExternalSignal();
    await reader?.cancel(reason).catch(() => undefined);
  }

  const readable = new ReadableStream({
    async start(controller) {
      // Emit initial role chunk
      const roleChunk = `data: ${JSON.stringify({ id, object: "chat.completion.chunk", created, model, choices: [{ index: 0, delta: { role: "assistant", content: "" }, finish_reason: null }] })}\n\n`;
      controller.enqueue(encoder.encode(roleChunk));

      reader = upstreamBody.getReader();

      if (streamingState.terminal === "cancelled") {
        await cancelUpstream("Anthropic client stream cancelled.");
        return;
      }

      let readFailed = false;
      try {
        readLoop: while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buf += decoder.decode(value, { stream: true });

          // Process complete SSE lines
          const lines = buf.split("\n");
          buf = lines.pop() ?? "";

          for (const line of lines) {
            if (!line.startsWith("data: ")) continue;
            const raw = line.slice(6).trim();
            if (!raw || raw === "[DONE]") continue;

            let event: Record<string, unknown>;
            try {
              event = JSON.parse(raw) as Record<string, unknown>;
            } catch {
              continue;
            }

            const transformed = transformAnthropicStreamingEvent(event, {
              created,
              id,
              model,
              state: streamingState,
            });
            if (transformed) {
              const chunk = JSON.stringify(transformed);
              controller.enqueue(encoder.encode(`data: ${chunk}\n\n`));
            }
            if (streamingState.terminal !== "open") {
              await cancelUpstream(
                `Anthropic stream ${streamingState.terminal}.`,
              );
              break readLoop;
            }
          }
        }
      } catch {
        if (externalSignal?.aborted) {
          streamingState.terminal = "cancelled";
          await cancelUpstream(externalSignal.reason);
        } else readFailed = true;
      } finally {
        reader.releaseLock();
      }

      if (isAnthropicStreamCancelled(streamingState)) return;

      if (streamingState.terminal === "open") {
        const terminalError = transformAnthropicStreamingEvent(
          {
            error: {
              message: readFailed
                ? "Anthropic stream read failed."
                : "Anthropic stream ended before message_stop.",
              type: "api_error",
            },
            type: "error",
          },
          { created, id, model, state: streamingState },
        );
        if (terminalError) {
          controller.enqueue(
            encoder.encode(`data: ${JSON.stringify(terminalError)}\n\n`),
          );
        }
      }

      if (streamingState.terminal === "completed") {
        controller.enqueue(encoder.encode("data: [DONE]\n\n"));
      }
      unlinkExternalSignal();
      controller.close();
    },
    async cancel(reason) {
      if (streamingState.terminal === "open") {
        streamingState.terminal = "cancelled";
      }
      await cancelUpstream(reason ?? "Anthropic client stream cancelled.");
    },
  });

  return readable;
}

function toAnthropicMessagesUrl(baseUrl: string) {
  const normalized = baseUrl.replace(/\/+$/, "");
  return normalized.endsWith("/v1")
    ? `${normalized}/messages`
    : `${normalized}/v1/messages`;
}

function requestCancelledResponse() {
  return openAIError(
    "Request cancelled.",
    499,
    "request_cancelled",
    "api_error",
  );
}

export type AnthropicStreamingState = {
  cacheWriteTokens: number;
  cachedTokens: number;
  errorMessage?: string;
  inputTokens?: number;
  nextToolIndex: number;
  pendingUsage?: {
    completion_tokens: number;
    prompt_tokens: number;
    prompt_tokens_details: {
      cache_write_tokens: number;
      cached_tokens: number;
    };
    total_tokens: number;
  };
  terminal: "open" | "completed" | "errored" | "cancelled";
  toolsByBlockIndex: Map<
    number,
    { id: string; name: string; toolIndex: number }
  >;
};

export function createAnthropicStreamingState(): AnthropicStreamingState {
  return {
    cacheWriteTokens: 0,
    cachedTokens: 0,
    nextToolIndex: 0,
    terminal: "open",
    toolsByBlockIndex: new Map(),
  };
}

function isAnthropicStreamCancelled(state: AnthropicStreamingState) {
  // Cancellation can happen while start() is suspended in reader.read(). Keep
  // this as a runtime state read instead of relying on synchronous TS narrowing.
  return state.terminal === "cancelled";
}

export function transformAnthropicStreamingEvent(
  event: Record<string, unknown>,
  input: {
    created: number;
    id: string;
    model: string;
    state: AnthropicStreamingState;
  },
) {
  const type = typeof event.type === "string" ? event.type : undefined;

  if (input.state.terminal !== "open") return null;

  if (type === "message_stop") {
    input.state.terminal = "completed";
    return input.state.pendingUsage
      ? {
          choices: [],
          created: input.created,
          id: input.id,
          model: input.model,
          object: "chat.completion.chunk",
          usage: input.state.pendingUsage,
        }
      : null;
  }

  if (type === "error") {
    const error = isRecord(event.error) ? event.error : {};
    const providerErrorType =
      typeof error.type === "string" ? error.type : "api_error";
    const message =
      typeof error.message === "string"
        ? error.message
        : "Anthropic streaming request failed.";
    const mappedError = mapAnthropicStreamingError(providerErrorType, message);
    input.state.errorMessage = message;
    input.state.terminal = "errored";
    return {
      choices: [
        {
          delta: { content: "" },
          finish_reason: "error",
          index: 0,
        },
      ],
      created: input.created,
      error: {
        code: mappedError.code,
        message: mappedError.message,
        metadata: {
          error_type: mappedError.errorType,
          ...(mappedError.code < 500
            ? { provider_code: providerErrorType }
            : {}),
        },
      },
      id: input.id,
      model: input.model,
      object: "chat.completion.chunk",
      provider: "anthropic",
    };
  }

  if (type === "message_start") {
    const message = isRecord(event.message) ? event.message : {};
    const usage = isRecord(message.usage) ? message.usage : {};
    mergeAnthropicStreamingUsage(input.state, usage);
    return input.state.inputTokens === undefined
      ? null
      : {
          choices: [],
          created: input.created,
          id: input.id,
          model: input.model,
          object: "chat.completion.chunk",
          usage: {
            prompt_tokens: input.state.inputTokens,
            prompt_tokens_details: {
              cache_write_tokens: input.state.cacheWriteTokens,
              cached_tokens: input.state.cachedTokens,
            },
          },
        };
  }

  if (type === "content_block_start") {
    const blockIndex = readNumber(event.index);
    const contentBlock = isRecord(event.content_block)
      ? event.content_block
      : {};
    if (
      blockIndex === undefined ||
      contentBlock.type !== "tool_use" ||
      typeof contentBlock.id !== "string" ||
      !contentBlock.id ||
      typeof contentBlock.name !== "string" ||
      !contentBlock.name
    ) {
      return null;
    }

    const tool = {
      id: contentBlock.id,
      name: contentBlock.name,
      toolIndex: input.state.nextToolIndex,
    };
    input.state.nextToolIndex += 1;
    input.state.toolsByBlockIndex.set(blockIndex, tool);

    return {
      choices: [
        {
          delta: {
            tool_calls: [
              {
                function: { arguments: "", name: tool.name },
                id: tool.id,
                index: tool.toolIndex,
                type: "function",
              },
            ],
          },
          finish_reason: null,
          index: 0,
        },
      ],
      created: input.created,
      id: input.id,
      model: input.model,
      object: "chat.completion.chunk",
    };
  }

  if (type === "content_block_delta") {
    const delta = isRecord(event.delta) ? event.delta : {};
    if (delta.type === "input_json_delta") {
      const blockIndex = readNumber(event.index);
      const tool =
        blockIndex === undefined
          ? undefined
          : input.state.toolsByBlockIndex.get(blockIndex);
      if (!tool || typeof delta.partial_json !== "string") {
        return null;
      }

      return {
        choices: [
          {
            delta: {
              tool_calls: [
                {
                  function: { arguments: delta.partial_json },
                  index: tool.toolIndex,
                },
              ],
            },
            finish_reason: null,
            index: 0,
          },
        ],
        created: input.created,
        id: input.id,
        model: input.model,
        object: "chat.completion.chunk",
      };
    }

    if (delta.type !== "text_delta" || typeof delta.text !== "string") {
      return null;
    }
    return {
      choices: [
        {
          delta: { content: delta.text },
          finish_reason: null,
          index: 0,
        },
      ],
      created: input.created,
      id: input.id,
      model: input.model,
      object: "chat.completion.chunk",
    };
  }

  if (type !== "message_delta") return null;

  const delta = isRecord(event.delta) ? event.delta : {};
  const usage = isRecord(event.usage) ? event.usage : {};
  mergeAnthropicStreamingUsage(input.state, usage);
  const completionTokens = readOptionalTokenCount(usage.output_tokens);
  const hasCompleteUsage =
    input.state.inputTokens !== undefined && completionTokens !== undefined;
  const promptTokens =
    (input.state.inputTokens ?? 0) +
    input.state.cachedTokens +
    input.state.cacheWriteTokens;
  input.state.pendingUsage = hasCompleteUsage
    ? {
        completion_tokens: completionTokens,
        prompt_tokens: promptTokens,
        prompt_tokens_details: {
          cache_write_tokens: input.state.cacheWriteTokens,
          cached_tokens: input.state.cachedTokens,
        },
        total_tokens: promptTokens + completionTokens,
      }
    : undefined;
  return {
    choices: [
      {
        delta: {},
        finish_reason: mapStopReason(
          typeof delta.stop_reason === "string" ? delta.stop_reason : null,
        ),
        index: 0,
      },
    ],
    created: input.created,
    id: input.id,
    model: input.model,
    object: "chat.completion.chunk",
  };
}

function mapAnthropicStreamingError(type: string, providerMessage: string) {
  switch (type) {
    case "authentication_error":
      return {
        code: 401,
        errorType: "authentication",
        message: providerMessage,
      };
    case "invalid_request_error":
      return {
        code: 400,
        errorType: "invalid_request",
        message: providerMessage,
      };
    case "overloaded_error":
      return {
        code: 503,
        errorType: "provider_overloaded",
        message: "Provider is temporarily overloaded.",
      };
    case "rate_limit_error":
      return {
        code: 429,
        errorType: "rate_limit_exceeded",
        message: providerMessage,
      };
    default:
      return {
        code: 500,
        errorType: "server",
        message: "Provider streaming request failed.",
      };
  }
}

function mergeAnthropicStreamingUsage(
  state: AnthropicStreamingState,
  usage: Record<string, unknown>,
) {
  const inputTokens = readOptionalTokenCount(usage.input_tokens);
  const cachedTokens = readOptionalTokenCount(usage.cache_read_input_tokens);
  const cacheWriteTokens = readOptionalTokenCount(
    usage.cache_creation_input_tokens,
  );
  if (inputTokens !== undefined) state.inputTokens = inputTokens;
  if (cachedTokens !== undefined) state.cachedTokens = cachedTokens;
  if (cacheWriteTokens !== undefined) state.cacheWriteTokens = cacheWriteTokens;
}

export function toAnthropicPayload(body: Record<string, unknown>) {
  const messages = parseMessages(body.messages);

  if (messages instanceof Response) {
    return messages;
  }

  const tools = toAnthropicTools(body.tools);
  const toolChoice = toAnthropicToolChoice(body.tool_choice);
  // Anthropic expresses the caller's parallelism preference on tool_choice,
  // with inverse polarity; `none` does not accept this option.
  const effectiveToolChoice =
    tools.length > 0 && toolChoice?.type !== "none" &&
    typeof body.parallel_tool_calls === "boolean"
      ? { ...(toolChoice ?? { type: "auto" }), disable_parallel_tool_use: !body.parallel_tool_calls }
      : toolChoice;
  const supportsCustomSampling = !isAdaptiveThinkingClaudeModel(body.model);

  return {
    max_tokens:
      readNumber(body.max_tokens ?? body.max_completion_tokens) ?? 1024,
    messages: messages.messages,
    model: body.model,
    ...(messages.system ? { system: messages.system } : {}),
    // Anthropic does not allow temperature and top_p together; prefer temperature.
    ...(supportsCustomSampling && readNumber(body.temperature) !== undefined
      ? { temperature: readNumber(body.temperature) }
      : supportsCustomSampling && readNumber(body.top_p) !== undefined
        ? { top_p: readNumber(body.top_p) }
        : {}),
    ...(typeof body.stop === "string" || Array.isArray(body.stop)
      ? { stop_sequences: Array.isArray(body.stop) ? body.stop : [body.stop] }
      : {}),
    ...(tools.length > 0 ? { tools } : {}),
    ...(effectiveToolChoice ? { tool_choice: effectiveToolChoice } : {}),
  };
}

function isAdaptiveThinkingClaudeModel(model: unknown) {
  return model === "claude-sonnet-5" || model === "claude-opus-4-8";
}

// Transform OpenAI-style tools[] ({ type: 'function', function: { name,
// description, parameters } }) into Anthropic's flat tool schema ({ name,
// description, input_schema }). Non-function (server) tools are dropped because
// the gateway validation layer already rejects them upstream.
export function toAnthropicTools(input: unknown): Array<AnthropicTool> {
  if (!Array.isArray(input)) {
    return [];
  }

  const tools: Array<AnthropicTool> = [];

  for (const tool of input) {
    if (
      !isRecord(tool) ||
      tool.type !== "function" ||
      !isRecord(tool.function)
    ) {
      continue;
    }

    const fn = tool.function;
    if (typeof fn.name !== "string" || !fn.name) {
      continue;
    }

    tools.push({
      name: fn.name,
      ...(typeof fn.description === "string"
        ? { description: fn.description }
        : {}),
      input_schema: isRecord(fn.parameters)
        ? fn.parameters
        : { type: "object", properties: {} },
    });
  }

  return tools;
}

// Map OpenAI tool_choice to Anthropic's tool_choice object. OpenAI accepts the
// strings 'none' | 'auto' | 'required' or { type: 'function', function: { name } };
// Anthropic uses { type: 'auto' | 'any' | 'tool' | 'none', name? }.
export function toAnthropicToolChoice(input: unknown) {
  if (input === "auto") {
    return { type: "auto" as const };
  }

  if (input === "required") {
    return { type: "any" as const };
  }

  if (input === "none") {
    return { type: "none" as const };
  }

  if (
    isRecord(input) &&
    input.type === "function" &&
    isRecord(input.function) &&
    typeof input.function.name === "string"
  ) {
    return { type: "tool" as const, name: input.function.name };
  }

  return null;
}

function isRecord(input: unknown): input is Record<string, unknown> {
  return Boolean(input) && typeof input === "object" && !Array.isArray(input);
}

function parseMessages(input: unknown) {
  if (!Array.isArray(input)) {
    return openAIError("messages must be an array.", 400, "invalid_messages");
  }

  const messages: Array<AnthropicMessage> = [];
  const systemParts: Array<string> = [];

  for (const message of input) {
    if (!message || typeof message !== "object" || Array.isArray(message)) {
      return openAIError(
        "Each message must be an object.",
        400,
        "invalid_messages",
      );
    }

    const role = "role" in message ? message.role : undefined;
    const content = "content" in message ? message.content : undefined;
    const text = contentToText(content);

    if (role === "system" || role === "developer") {
      if (text) {
        systemParts.push(text);
      }
      continue;
    }

    // OpenAI tool results arrive as role:'tool' messages keyed by
    // tool_call_id. Anthropic carries tool results as a tool_result content
    // block on a user-role message, so fold them into a synthetic user turn.
    if (role === "tool") {
      const toolCallId =
        "tool_call_id" in message && typeof message.tool_call_id === "string"
          ? message.tool_call_id
          : null;

      if (!toolCallId) {
        return openAIError(
          "tool messages must include a tool_call_id.",
          400,
          "invalid_messages",
        );
      }

      messages.push({
        role: "user",
        content: [
          {
            type: "tool_result",
            tool_use_id: toolCallId,
            content: toAnthropicToolResultContent(content),
            ...("is_error" in message && typeof message.is_error === "boolean"
              ? { is_error: message.is_error }
              : {}),
          },
        ],
      });
      continue;
    }

    if (role !== "user" && role !== "assistant") {
      return openAIError("Unsupported message role.", 400, "invalid_messages");
    }

    // Assistant turns may carry tool_calls[] (OpenAI shape) which must become
    // Anthropic tool_use content blocks so a follow-up round-trips correctly.
    if (role === "assistant") {
      const toolUseBlocks = toAnthropicToolUseBlocks(
        (message as Record<string, unknown>).tool_calls,
      );

      if (toolUseBlocks.length > 0) {
        const blocks: Array<AnthropicContentBlock> = [];
        if (text) {
          blocks.push({ type: "text", text });
        }
        blocks.push(...toolUseBlocks);
        messages.push({ role, content: blocks });
        continue;
      }
    }

    if (!text) {
      continue;
    }

    messages.push({ role, content: text });
  }

  if (messages.length === 0) {
    return openAIError(
      "At least one user message is required.",
      400,
      "invalid_messages",
    );
  }

  return {
    messages,
    system: systemParts.length > 0 ? systemParts.join("\n\n") : undefined,
  };
}

// Convert OpenAI assistant tool_calls[] into Anthropic tool_use content blocks.
// OpenAI arguments are a JSON string; Anthropic input is a parsed object.
export function toAnthropicToolUseBlocks(
  input: unknown,
): Array<Extract<AnthropicContentBlock, { type: "tool_use" }>> {
  if (!Array.isArray(input)) {
    return [];
  }

  const blocks: Array<Extract<AnthropicContentBlock, { type: "tool_use" }>> =
    [];

  for (const call of input) {
    if (!isRecord(call) || !isRecord(call.function)) {
      continue;
    }

    const fn = call.function;
    if (typeof fn.name !== "string" || !fn.name) {
      continue;
    }

    let parsedInput: unknown = {};
    if (typeof fn.arguments === "string" && fn.arguments.trim()) {
      try {
        parsedInput = JSON.parse(fn.arguments);
      } catch {
        parsedInput = {};
      }
    } else if (isRecord(fn.arguments)) {
      parsedInput = fn.arguments;
    }

    blocks.push({
      type: "tool_use",
      id:
        typeof call.id === "string" && call.id
          ? call.id
          : `call_${crypto.randomUUID()}`,
      name: fn.name,
      input: parsedInput,
    });
  }

  return blocks;
}

function contentToText(content: unknown) {
  if (typeof content === "string") {
    return content;
  }

  if (!Array.isArray(content)) {
    return null;
  }

  const parts = content
    .map((part) => {
      if (!part || typeof part !== "object" || Array.isArray(part)) {
        return null;
      }

      if ("type" in part && part.type === "text" && "text" in part) {
        return typeof part.text === "string" ? part.text : null;
      }

      return null;
    })
    .filter((part): part is string => Boolean(part));

  return parts.length > 0 ? parts.join("\n") : null;
}

function toAnthropicToolResultContent(
  content: unknown,
): Extract<AnthropicContentBlock, { type: "tool_result" }>["content"] {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  const result: Array<
    | { type: "text"; text: string }
    | {
        type: "image";
        source:
          | { type: "base64"; media_type: string; data: string }
          | { type: "url"; url: string };
      }
  > = [];
  for (const part of content) {
    if (!isRecord(part)) continue;
    if (part.type === "text" && typeof part.text === "string") {
      result.push({ type: "text", text: part.text });
      continue;
    }
    if (part.type !== "image_url" || !isRecord(part.image_url)) continue;
    const url = part.image_url.url;
    if (typeof url !== "string") continue;
    const dataUrl = /^data:([^;,]+);base64,(.*)$/s.exec(url);
    result.push(
      dataUrl
        ? {
            type: "image",
            source: {
              type: "base64",
              media_type: dataUrl[1]!,
              data: dataUrl[2]!,
            },
          }
        : { type: "image", source: { type: "url", url } },
    );
  }
  return result;
}

export function toOpenAIChatCompletion(data: AnthropicResponse, model: string) {
  const text =
    data.content
      ?.map((part) => (part.type === "text" ? part.text : null))
      .filter((part): part is string => Boolean(part))
      .join("") ?? "";

  // Anthropic returns tool calls as tool_use content blocks; normalize each
  // into an OpenAI tool_calls entry with JSON-stringified arguments.
  const toolCalls = (data.content ?? [])
    .filter((part) => part.type === "tool_use")
    .map((part) => ({
      id: part.id ?? `call_${crypto.randomUUID()}`,
      type: "function" as const,
      function: {
        name: part.name ?? "",
        arguments: JSON.stringify(part.input ?? {}),
      },
    }));

  const cachedTokens = data.usage?.cache_read_input_tokens ?? 0;
  const cacheWriteTokens = data.usage?.cache_creation_input_tokens ?? 0;
  const promptTokens =
    (data.usage?.input_tokens ?? 0) + cachedTokens + cacheWriteTokens;
  const completionTokens = data.usage?.output_tokens ?? 0;

  const message: Record<string, unknown> = {
    role: "assistant",
    // OpenAI uses null content when the assistant only returns tool calls.
    content: toolCalls.length > 0 && !text ? null : text,
  };

  if (toolCalls.length > 0) {
    message.tool_calls = toolCalls;
  }

  return {
    id: data.id ?? `chatcmpl_${crypto.randomUUID()}`,
    object: "chat.completion",
    created: Math.floor(Date.now() / 1000),
    model,
    choices: [
      {
        index: 0,
        message,
        finish_reason: mapStopReason(data.stop_reason),
      },
    ],
    usage: {
      prompt_tokens: promptTokens,
      completion_tokens: completionTokens,
      ...(data.usage?.cache_read_input_tokens !== undefined ||
      data.usage?.cache_creation_input_tokens !== undefined
        ? {
            prompt_tokens_details: {
              cached_tokens: cachedTokens,
              cache_write_tokens: cacheWriteTokens,
            },
          }
        : {}),
      total_tokens: promptTokens + completionTokens,
    },
  };
}

function mapStopReason(reason: string | null | undefined) {
  switch (reason) {
    case "max_tokens":
      return "length";
    case "stop_sequence":
    case "end_turn":
      return "stop";
    case "tool_use":
      return "tool_calls";
    default:
      return reason ?? null;
  }
}

function readNumber(input: unknown) {
  return typeof input === "number" && Number.isFinite(input)
    ? input
    : undefined;
}

function readOptionalTokenCount(input: unknown) {
  return typeof input === "number" && Number.isFinite(input)
    ? Math.max(0, Math.round(input))
    : undefined;
}

function readAnthropicError(body: string) {
  try {
    const parsed = JSON.parse(body) as { error?: { message?: string } };
    return parsed.error?.message;
  } catch {
    return body || null;
  }
}
