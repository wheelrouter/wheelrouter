type JsonRecord = Record<string, unknown>;

export function createMessagesStreamResponse(
  upstream: Response,
  options: { signal?: AbortSignal } = {},
) {
  const reader = upstream.body?.getReader();
  const decoder = new TextDecoder("utf-8", { fatal: true });
  const encoder = new TextEncoder();
  const pending: Uint8Array[] = [];
  const trailingTextFragments: string[] = [];
  const toolBlocks = new Map<
    number,
    { id?: string; name?: string; argumentFragments: string[] }
  >();
  let buffer = "";
  let messageStarted = false;
  let terminal = false;
  let completed = false;
  let closeSourcePromise: Promise<void> | null = null;
  let aborted = false;
  let lockReleased = false;
  let textBlock: number | undefined;
  let activeToolIndex: number | undefined;
  let activeToolBlock: number | undefined;
  let nextBlock = 0;
  let stopReason: string | null = null;
  let inputTokens: number | null = null;
  let usage: MessagesUsage | null = null;
  let messageId =
    upstream.headers.get("x-generation-id") ?? `msg_${crypto.randomUUID()}`;
  let model: string | null = null;

  const emit = (type: string, value: JsonRecord) => {
    pending.push(
      encoder.encode(`event: ${type}\ndata: ${JSON.stringify(value)}\n\n`),
    );
  };
  const startMessage = (
    inputTokens: number | null,
    cacheUsage: Partial<MessagesUsage> = {},
  ) => {
    if (messageStarted) return;
    messageStarted = true;
    emit("message_start", {
      type: "message_start",
      message: {
        id: messageId,
        type: "message",
        role: "assistant",
        content: [],
        model,
        stop_reason: null,
        stop_sequence: null,
        // Anthropic requires numeric counters here. The terminal message_delta
        // carries the authoritative output count once the provider reports it.
        usage: {
          input_tokens: inputTokens ?? 0,
          output_tokens: 0,
          ...(cacheUsage.cache_read_input_tokens !== undefined
            ? { cache_read_input_tokens: cacheUsage.cache_read_input_tokens }
            : {}),
          ...(cacheUsage.cache_creation_input_tokens !== undefined
            ? {
                cache_creation_input_tokens:
                  cacheUsage.cache_creation_input_tokens,
              }
            : {}),
        },
      },
    });
  };
  const closeTextBlock = () => {
    if (textBlock === undefined) return;
    emit("content_block_stop", {
      type: "content_block_stop",
      index: textBlock,
    });
    textBlock = undefined;
  };
  const flushToolBlocks = () => {
    if (activeToolBlock !== undefined) {
      emit("content_block_stop", {
        type: "content_block_stop",
        index: activeToolBlock,
      });
    }
    for (const [toolIndex, tool] of [...toolBlocks].sort(
      ([a], [b]) => a - b,
    )) {
      if (toolIndex === activeToolIndex) continue;
      if (!tool.id || !tool.name) throw new Error("incomplete_tool_call");
      const index = nextBlock++;
      emit("content_block_start", {
        type: "content_block_start",
        index,
        content_block: {
          type: "tool_use",
          id: tool.id,
          name: tool.name,
          input: {},
        },
      });
      for (const partialJson of tool.argumentFragments) {
        if (!partialJson) continue;
        emit("content_block_delta", {
          type: "content_block_delta",
          index,
          delta: { type: "input_json_delta", partial_json: partialJson },
        });
      }
      emit("content_block_stop", { type: "content_block_stop", index });
    }
  };
  const flushTrailingText = () => {
    if (trailingTextFragments.length === 0) return;
    const index = nextBlock++;
    emit("content_block_start", {
      type: "content_block_start",
      index,
      content_block: { type: "text", text: "" },
    });
    for (const text of trailingTextFragments) {
      emit("content_block_delta", {
        type: "content_block_delta",
        index,
        delta: { type: "text_delta", text },
      });
    }
    emit("content_block_stop", { type: "content_block_stop", index });
  };
  const activateFirstTool = () => {
    if (activeToolIndex !== undefined) return;
    const candidate = [...toolBlocks]
      .sort(([a], [b]) => a - b)
      .find(([, tool]) => tool.id && tool.name);
    if (!candidate) return;
    const [toolIndex, tool] = candidate;
    startMessage(inputTokens);
    activeToolIndex = toolIndex;
    activeToolBlock = nextBlock++;
    emit("content_block_start", {
      type: "content_block_start",
      index: activeToolBlock,
      content_block: {
        type: "tool_use",
        id: tool.id,
        name: tool.name,
        input: {},
      },
    });
    for (const partialJson of tool.argumentFragments) {
      if (!partialJson) continue;
      emit("content_block_delta", {
        type: "content_block_delta",
        index: activeToolBlock,
        delta: { type: "input_json_delta", partial_json: partialJson },
      });
    }
    tool.argumentFragments = [];
  };
  const fail = () => {
    if (terminal) return;
    terminal = true;
    emit("error", {
      type: "error",
      error: {
        type: "api_error",
        message: "The provider response stream could not be completed.",
      },
    });
  };
  const finish = () => {
    if (terminal) return;
    if (!usage || stopReason === null) {
      fail();
      return;
    }
    startMessage(usage.input_tokens);
    closeTextBlock();
    flushToolBlocks();
    flushTrailingText();
    emit("message_delta", {
      type: "message_delta",
      delta: { stop_reason: mapStopReason(stopReason), stop_sequence: null },
      usage: {
        output_tokens: usage.output_tokens,
        ...(usage.cache_read_input_tokens !== undefined
          ? { cache_read_input_tokens: usage.cache_read_input_tokens }
          : {}),
        ...(usage.cache_creation_input_tokens !== undefined
          ? { cache_creation_input_tokens: usage.cache_creation_input_tokens }
          : {}),
      },
    });
    emit("message_stop", { type: "message_stop" });
    terminal = true;
    completed = true;
  };

  const process = (record: JsonRecord | "[DONE]") => {
    if (terminal) return;
    if (record === "[DONE]") {
      finish();
      return;
    }
    if (typeof record.id === "string") messageId = record.id;
    if (typeof record.model === "string") model = record.model;
    const usageRecord = isRecord(record.usage) ? record.usage : null;
    const promptTokens = readCount(usageRecord?.prompt_tokens);
    if (promptTokens !== null) {
      inputTokens = promptTokens;
      startMessage(promptTokens, readCacheUsage(usageRecord));
    }
    const parsedUsage = readUsage(usageRecord);
    if (parsedUsage) {
      usage = parsedUsage;
      startMessage(parsedUsage.input_tokens);
    }
    if (isRecord(record.error)) {
      fail();
      return;
    }
    const choice =
      Array.isArray(record.choices) && isRecord(record.choices[0])
        ? record.choices[0]
        : null;
    if (!choice) return;
    if (typeof choice.finish_reason === "string") {
      stopReason = choice.finish_reason;
    }
    const delta = isRecord(choice.delta) ? choice.delta : {};
    if (typeof delta.content === "string" && delta.content) {
      startMessage(inputTokens);
      if (activeToolIndex !== undefined || toolBlocks.size > 0) {
        trailingTextFragments.push(delta.content);
      } else if (textBlock === undefined) {
        textBlock = nextBlock++;
        emit("content_block_start", {
          type: "content_block_start",
          index: textBlock,
          content_block: { type: "text", text: "" },
        });
      }
      if (textBlock !== undefined) {
        emit("content_block_delta", {
          type: "content_block_delta",
          index: textBlock,
          delta: { type: "text_delta", text: delta.content },
        });
      }
    }
    if (!Array.isArray(delta.tool_calls)) return;
    closeTextBlock();
    for (const rawCall of delta.tool_calls) {
      if (!isRecord(rawCall)) continue;
      const toolIndex = readCount(rawCall.index);
      if (toolIndex === null) continue;
      const fn = isRecord(rawCall.function) ? rawCall.function : {};
      const tool = toolBlocks.get(toolIndex) ?? { argumentFragments: [] };
      if (typeof rawCall.id === "string") tool.id = rawCall.id;
      if (typeof fn.name === "string") tool.name = fn.name;
      if (typeof fn.arguments === "string") {
        if (toolIndex === activeToolIndex && activeToolBlock !== undefined) {
          if (fn.arguments) {
            emit("content_block_delta", {
              type: "content_block_delta",
              index: activeToolBlock,
              delta: {
                type: "input_json_delta",
                partial_json: fn.arguments,
              },
            });
          }
        } else {
          tool.argumentFragments.push(fn.arguments);
        }
      }
      toolBlocks.set(toolIndex, tool);
    }
    activateFirstTool();
  };

  const releaseLock = () => {
    if (lockReleased || !reader) return;
    lockReleased = true;
    reader.releaseLock();
  };

  const closeSource = (reason?: unknown, drain = false) => {
    if (closeSourcePromise) return closeSourcePromise;
    closeSourcePromise = (async () => {
      try {
        if (drain) {
          for (;;) {
            const tail = await reader?.read();
            if (!tail || tail.done) break;
          }
        } else {
          await reader?.cancel(reason).catch(() => undefined);
        }
      } finally {
        releaseLock();
      }
    })();
    return closeSourcePromise;
  };

  const body = new ReadableStream<Uint8Array>({
    async cancel(reason) {
      terminal = true;
      pending.length = 0;
      options.signal?.removeEventListener("abort", onAbort);
      await closeSource(reason);
    },
    async pull(controller) {
      try {
        while (pending.length === 0 && !terminal) {
          const delimiter = /(?:\r\n|\n|\r){2}/.exec(buffer);
          const frameEnd = delimiter?.index ?? buffer.length;
          if (encoder.encode(buffer.slice(0, frameEnd)).byteLength > 1_048_576)
            throw new Error("stream_frame_too_large");
          if (!delimiter) {
            const chunk = await reader?.read();
            if (!chunk || chunk.done) {
              fail();
              break;
            }
            buffer += decoder.decode(chunk.value, { stream: true });
            continue;
          }
          const frame = buffer.slice(0, delimiter.index);
          buffer = buffer.slice(delimiter.index + delimiter[0].length);
          const data = frame
            .split(/\r\n|\n|\r/)
            .filter((line) => line.startsWith("data:"))
            .map((line) => line.slice(5).replace(/^ /, ""))
            .join("\n");
          if (!data) continue;
          process(data.trim() === "[DONE]" ? "[DONE]" : parseRecord(data));
        }
        const next = pending.shift();
        if (next) controller.enqueue(next);
        if (terminal && pending.length === 0) {
          if (completed) {
            await closeSource(undefined, true);
          } else {
            await closeSource("messages_stream_failed");
          }
          options.signal?.removeEventListener("abort", onAbort);
          controller.close();
        }
      } catch {
        if (!aborted) fail();
        const next = pending.shift();
        if (next) controller.enqueue(next);
        if (pending.length === 0) controller.close();
        await closeSource("messages_stream_failed");
        options.signal?.removeEventListener("abort", onAbort);
      }
    },
  });

  const onAbort = () => {
    aborted = true;
    terminal = true;
    pending.length = 0;
    options.signal?.removeEventListener("abort", onAbort);
    void closeSource(options.signal?.reason);
  };
  options.signal?.addEventListener("abort", onAbort, { once: true });
  if (options.signal?.aborted) onAbort();
  const headers = new Headers(upstream.headers);
  headers.delete("content-length");
  headers.delete("content-encoding");
  headers.set("content-type", "text/event-stream; charset=utf-8");
  headers.set("cache-control", "no-cache, no-transform");
  return new Response(body, {
    headers,
    status: upstream.status,
    statusText: upstream.statusText,
  });
}

function parseRecord(value: string): JsonRecord {
  const parsed: unknown = JSON.parse(value);
  if (!isRecord(parsed)) throw new Error("invalid_stream_event");
  return parsed;
}

function readUsage(value: unknown) {
  if (!isRecord(value)) return null;
  const input = readCount(value.prompt_tokens);
  const output = readCount(value.completion_tokens);
  if (input === null || output === null) return null;
  return {
    input_tokens: input,
    output_tokens: output,
    ...readCacheUsage(value),
  };
}

function readCacheUsage(value: unknown): Partial<MessagesUsage> {
  if (!isRecord(value)) return {};
  const details = isRecord(value.prompt_tokens_details)
    ? value.prompt_tokens_details
    : null;
  const cacheRead = readCount(details?.cached_tokens);
  const cacheWrite = readCount(details?.cache_write_tokens);
  return {
    ...(cacheRead !== null ? { cache_read_input_tokens: cacheRead } : {}),
    ...(cacheWrite !== null ? { cache_creation_input_tokens: cacheWrite } : {}),
  };
}

type MessagesUsage = {
  input_tokens: number;
  output_tokens: number;
  cache_read_input_tokens?: number;
  cache_creation_input_tokens?: number;
};

function readCount(value: unknown) {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0
    ? value
    : null;
}

function mapStopReason(reason: string) {
  if (reason === "stop") return "end_turn";
  if (reason === "length") return "max_tokens";
  if (reason === "tool_calls") return "tool_use";
  return reason;
}

function isRecord(value: unknown): value is JsonRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
