import { describe, expect, it, vi } from "vitest";

import { createMessagesStreamResponse } from "./messages-stream";
import { attachStreamingUsageFinalizer } from "./chat-completions-api.server";
import { gatewayModels } from "./models";

const encoder = new TextEncoder();

describe("Anthropic Messages streaming protocol", () => {
  it("emits native text and tool events with terminal usage", async () => {
    const response = createMessagesStreamResponse(
      openAIStream([
        chunk({ role: "assistant", content: "" }),
        {
          id: "msg_1",
          model: "anthropic/claude-sonnet",
          choices: [],
          usage: {
            prompt_tokens: 12,
            prompt_tokens_details: { cached_tokens: 5, cache_write_tokens: 2 },
          },
        },
        chunk({ content: "Checking. " }),
        chunk({
          tool_calls: [
            {
              index: 0,
              id: "toolu_1",
              type: "function",
              function: { name: "weather", arguments: "" },
            },
          ],
        }),
        chunk({
          tool_calls: [{ index: 0, function: { arguments: '{"city":"' } }],
        }),
        chunk({
          tool_calls: [{ index: 0, function: { arguments: 'Paris"}' } }],
        }),
        chunk({}, "tool_calls"),
        {
          id: "msg_1",
          model: "anthropic/claude-sonnet",
          choices: [],
          usage: {
            prompt_tokens: 12,
            completion_tokens: 8,
            total_tokens: 20,
            prompt_tokens_details: { cached_tokens: 5, cache_write_tokens: 2 },
          },
        },
        "[DONE]",
      ]),
    );

    const events = await readEvents(response);
    expect(events.map((event) => event.type)).toEqual([
      "message_start",
      "content_block_start",
      "content_block_delta",
      "content_block_stop",
      "content_block_start",
      "content_block_delta",
      "content_block_delta",
      "content_block_stop",
      "message_delta",
      "message_stop",
    ]);
    expect(events[0]?.data).toMatchObject({
      message: {
        id: "msg_1",
        usage: {
          input_tokens: 12,
          output_tokens: 0,
          cache_read_input_tokens: 5,
          cache_creation_input_tokens: 2,
        },
      },
    });
    expect(events[4]?.data).toMatchObject({
      content_block: { type: "tool_use", id: "toolu_1", name: "weather" },
    });
    expect(events.at(-2)?.data).toMatchObject({
      delta: { stop_reason: "tool_use" },
      usage: {
        output_tokens: 8,
        cache_read_input_tokens: 5,
        cache_creation_input_tokens: 2,
      },
    });
  });

  it("sanitizes provider errors and does not emit a successful terminal event", async () => {
    const response = createMessagesStreamResponse(
      openAIStream([
        chunk({ content: "partial secret-safe text" }),
        {
          choices: [{ index: 0, delta: {}, finish_reason: "error" }],
          error: { code: 500, message: "secret upstream host and credential" },
        },
      ]),
    );
    const text = await response.text();
    expect(text).toContain(
      "The provider response stream could not be completed.",
    );
    expect(text).not.toContain("secret upstream host");
    expect(text).not.toContain("event: message_stop");
  });

  it("uses numeric start counters but does not settle missing terminal usage", async () => {
    const finalize = vi.fn().mockResolvedValue(undefined);
    const metered = attachStreamingUsageFinalizer(
      openAIStream([
        chunk({ content: "partial" }),
        chunk({}, "stop"),
        "[DONE]",
      ]),
      {
        apiKeyHash: "fixture-hash",
        generationId: "msg_1",
        isByok: false,
        model: gatewayModels[0]!,
        provider: "anthropic",
        startedAt: Date.now(),
        statusCode: 200,
        userId: "user-1",
      },
      finalize,
    );
    const response = createMessagesStreamResponse(metered);
    const text = await response.text();
    expect(text).toContain("event: error");
    expect(text).not.toContain("event: message_stop");
    expect(text).toContain('"input_tokens":0');
    expect(text).toContain('"output_tokens":0');
    expect(finalize).toHaveBeenCalledOnce();
    const measured = finalize.mock.calls[0]![0];
    expect(measured).not.toHaveProperty("promptTokens");
    expect(measured).not.toHaveProperty("completionTokens");
  });

  it("propagates downstream cancellation to the metered chat stream", async () => {
    const cancel = vi.fn();
    const upstream = new Response(
      new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(
            encoder.encode(frame(chunk({ content: "first" }))),
          );
        },
        cancel,
      }),
      { headers: { "content-type": "text/event-stream" } },
    );
    const response = createMessagesStreamResponse(upstream);
    const reader = response.body!.getReader();
    await reader.read();
    await reader.cancel("client disconnected");
    expect(cancel).toHaveBeenCalledWith("client disconnected");
    expect(upstream.body?.locked).toBe(false);
  });

  it("serializes multiple tool blocks and releases the upstream lock on success", async () => {
    const upstream = openAIStream([
      chunk({
        tool_calls: [
          {
            index: 0,
            id: "toolu_1",
            function: { name: "one", arguments: '{"a":' },
          },
          {
            index: 1,
            id: "toolu_2",
            function: { name: "two", arguments: '{"b":' },
          },
        ],
      }),
      chunk({
        tool_calls: [
          { index: 0, function: { arguments: "1}" } },
          { index: 1, function: { arguments: "2}" } },
        ],
      }),
      chunk({}, "tool_calls"),
      { choices: [], usage: { prompt_tokens: 3, completion_tokens: 4 } },
      "[DONE]",
    ]);
    const events = await readEvents(createMessagesStreamResponse(upstream));
    const blocks = events.filter((event) =>
      event.type.startsWith("content_block"),
    );
    expect(blocks.map((event) => [event.type, event.data.index])).toEqual([
      ["content_block_start", 0],
      ["content_block_delta", 0],
      ["content_block_delta", 0],
      ["content_block_stop", 0],
      ["content_block_start", 1],
      ["content_block_delta", 1],
      ["content_block_delta", 1],
      ["content_block_stop", 1],
    ]);
    expect(upstream.body?.locked).toBe(false);
  });

  it("ends silently and releases the upstream lock when the request aborts", async () => {
    const abort = new AbortController();
    const cancel = vi.fn();
    const upstream = new Response(
      new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(
            encoder.encode(frame(chunk({ content: "partial" }))),
          );
        },
        cancel,
      }),
    );
    const response = createMessagesStreamResponse(upstream, {
      signal: abort.signal,
    });
    const reader = response.body!.getReader();
    const chunks: Uint8Array[] = [];
    chunks.push((await reader.read()).value!);
    abort.abort("request aborted");
    for (;;) {
      const next = await reader.read();
      if (next.done) break;
      chunks.push(next.value);
    }
    const text = new TextDecoder().decode(concat(chunks));
    expect(text).not.toContain("event: error");
    expect(cancel).toHaveBeenCalledWith("request aborted");
    expect(upstream.body?.locked).toBe(false);
  });

  it("immediately cancels an already-aborted request without emitting events", async () => {
    const abort = new AbortController();
    abort.abort("request was already aborted");
    const cancel = vi.fn();
    const upstream = new Response(
      new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(
            encoder.encode(frame(chunk({ content: "must not be emitted" }))),
          );
        },
        cancel,
      }),
    );

    const response = createMessagesStreamResponse(upstream, {
      signal: abort.signal,
    });

    await expect(response.text()).resolves.toBe("");
    expect(cancel).toHaveBeenCalledWith("request was already aborted");
    expect(upstream.body?.locked).toBe(false);
  });

  it("waits for asynchronous upstream cancellation before closing and drops pending events", async () => {
    const abort = new AbortController();
    let releaseCancel!: () => void;
    const cancelGate = new Promise<void>((resolve) => {
      releaseCancel = resolve;
    });
    const upstream = new Response(
      new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(
            encoder.encode(frame(chunk({ content: "pending" }))),
          );
        },
        async cancel() {
          await cancelGate;
        },
      }),
    );
    const reader = createMessagesStreamResponse(upstream, {
      signal: abort.signal,
    }).body!.getReader();
    await reader.read();

    abort.abort("request aborted");
    const nextRead = reader.read();
    await expect(
      Promise.race([
        nextRead.then(() => "closed"),
        new Promise<string>((resolve) =>
          setTimeout(() => resolve("waiting"), 10),
        ),
      ]),
    ).resolves.toBe("waiting");
    releaseCancel();
    await expect(nextRead).resolves.toEqual({ done: true, value: undefined });
    expect(upstream.body?.locked).toBe(false);
  });
});

function concat(chunks: Uint8Array[]) {
  const output = new Uint8Array(
    chunks.reduce((sum, chunk) => sum + chunk.length, 0),
  );
  let offset = 0;
  for (const chunk of chunks) {
    output.set(chunk, offset);
    offset += chunk.length;
  }
  return output;
}

function chunk(
  delta: Record<string, unknown>,
  finishReason: string | null = null,
) {
  return {
    id: "msg_1",
    model: "anthropic/claude-sonnet",
    choices: [{ index: 0, delta, finish_reason: finishReason }],
  };
}

function frame(value: Record<string, unknown> | "[DONE]") {
  return `data: ${value === "[DONE]" ? value : JSON.stringify(value)}\n\n`;
}

function openAIStream(events: Array<Record<string, unknown> | "[DONE]">) {
  return new Response(events.map(frame).join(""), {
    headers: {
      "content-type": "text/event-stream",
      "x-generation-id": "msg_1",
    },
  });
}

async function readEvents(response: Response) {
  return (await response.text())
    .split(/\n\n/)
    .filter(Boolean)
    .map((frame) => {
      const lines = frame.split("\n");
      return {
        type: lines[0]!.slice("event: ".length),
        data: JSON.parse(lines[1]!.slice("data: ".length)) as Record<
          string,
          unknown
        >,
      };
    });
}
