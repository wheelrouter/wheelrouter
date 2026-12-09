import { describe, expect, it, vi } from "vitest";

import { transformChatStreamToTextCompletion } from "#/lib/gateway-core/text-completion-stream";

const encoder = new TextEncoder();

function sse(...payloads: Array<string | Record<string, unknown>>) {
  return new Response(
    payloads
      .map(
        (payload) =>
          `data: ${typeof payload === "string" ? payload : JSON.stringify(payload)}\n\n`,
      )
      .join(""),
    { headers: { "content-type": "text/event-stream" } },
  );
}

function readEvents(body: string) {
  return body
    .split("\n\n")
    .filter(Boolean)
    .map((event) => event.replace(/^data: /, ""));
}

describe("transformChatStreamToTextCompletion", () => {
  it("maps content, indexes, finish reasons, usage, and DONE in wire order", async () => {
    const releaseLock = vi.spyOn(
      ReadableStreamDefaultReader.prototype,
      "releaseLock",
    );
    const releasesBeforeStream = releaseLock.mock.calls.length;
    const response = transformChatStreamToTextCompletion(
      sse(
        {
          id: "chatcmpl_1",
          object: "chat.completion.chunk",
          created: 123,
          model: "openai/gpt-test",
          choices: [
            { index: 1, delta: { content: "second" }, finish_reason: null },
            { index: 0, delta: { content: "first" }, finish_reason: null },
          ],
        },
        {
          id: "chatcmpl_1",
          object: "chat.completion.chunk",
          created: 123,
          model: "openai/gpt-test",
          choices: [{ index: 0, delta: {}, finish_reason: "stop" }],
        },
        {
          id: "chatcmpl_1",
          object: "chat.completion.chunk",
          created: 123,
          model: "openai/gpt-test",
          choices: [],
          usage: { prompt_tokens: 3, completion_tokens: 2, total_tokens: 5 },
        },
        "[DONE]",
      ),
    );

    const events = readEvents(await response.text());
    expect(events.at(-1)).toBe("[DONE]");
    expect(events.slice(0, -1).map((event) => JSON.parse(event))).toEqual([
      {
        id: "chatcmpl_1",
        object: "text_completion",
        created: 123,
        model: "openai/gpt-test",
        choices: [
          { text: "second", index: 1, logprobs: null, finish_reason: null },
          { text: "first", index: 0, logprobs: null, finish_reason: null },
        ],
      },
      {
        id: "chatcmpl_1",
        object: "text_completion",
        created: 123,
        model: "openai/gpt-test",
        choices: [
          { text: "", index: 0, logprobs: null, finish_reason: "stop" },
        ],
      },
      {
        id: "chatcmpl_1",
        object: "text_completion",
        created: 123,
        model: "openai/gpt-test",
        choices: [],
        usage: { prompt_tokens: 3, completion_tokens: 2, total_tokens: 5 },
      },
    ]);
    expect(releaseLock.mock.calls.length).toBe(releasesBeforeStream + 1);
    releaseLock.mockRestore();
  });

  it("parses frames split across transport chunks without buffering the stream", async () => {
    let pulls = 0;
    const source = new ReadableStream<Uint8Array>({
      pull(controller) {
        pulls += 1;
        if (pulls === 1) {
          controller.enqueue(
            encoder.encode(
              'data: {"id":"x","choices":[{"index":0,"delta":{"content":"hel',
            ),
          );
        } else if (pulls === 2) {
          controller.enqueue(
            encoder.encode('lo"},"finish_reason":null}]}\n\n'),
          );
        } else {
          return new Promise<void>(() => undefined);
        }
      },
    });
    const response = transformChatStreamToTextCompletion(
      new Response(source, {
        headers: { "content-type": "text/event-stream" },
      }),
    );
    const reader = response.body!.getReader();

    const first = await reader.read();
    expect(new TextDecoder().decode(first.value)).toContain('"text":"hello"');
    await reader.cancel();
  });

  it("redacts upstream stream errors and terminates with DONE", async () => {
    const response = transformChatStreamToTextCompletion(
      sse({
        error: { message: "secret provider detail sk-live", code: "internal" },
      }),
    );
    const events = readEvents(await response.text());

    expect(JSON.parse(events[0]!)).toEqual({
      error: {
        code: "provider_stream_error",
        message: "The upstream provider failed while streaming the response.",
        param: null,
        status: 502,
        type: "api_error",
      },
    });
    expect(events[1]).toBe("[DONE]");
    expect(events.join(" ")).not.toContain("secret");
  });

  it("does not present a truncated upstream stream as successful completion", async () => {
    const response = transformChatStreamToTextCompletion(
      sse({
        id: "chatcmpl_truncated",
        choices: [
          { index: 0, delta: { content: "partial" }, finish_reason: null },
        ],
      }),
    );
    const events = readEvents(await response.text());

    expect(JSON.parse(events[0]!)).toMatchObject({
      choices: [{ text: "partial", finish_reason: null }],
    });
    expect(JSON.parse(events[1]!)).toEqual(SAFE_EXPECTED_ERROR);
    expect(events[2]).toBe("[DONE]");
  });

  it("rejects malformed choices even when the same frame claims billable usage", async () => {
    const response = transformChatStreamToTextCompletion(
      sse(
        {
          id: "chatcmpl_bad",
          choices: [
            { index: 0, delta: "not-an-object", finish_reason: "stop" },
          ],
          usage: {
            prompt_tokens: 99,
            completion_tokens: 99,
            total_tokens: 198,
          },
        },
        "[DONE]",
      ),
    );
    const text = await response.text();

    expect(text).toContain("provider_stream_error");
    expect(text).not.toContain("prompt_tokens");
  });

  it("uses one stable fallback identity for every event in a stream", async () => {
    const response = transformChatStreamToTextCompletion(
      sse(
        {
          choices: [{ index: 0, delta: { content: "a" }, finish_reason: null }],
        },
        {
          choices: [
            { index: 0, delta: { content: "b" }, finish_reason: "stop" },
          ],
        },
        {
          choices: [],
          usage: { prompt_tokens: 1, completion_tokens: 2, total_tokens: 3 },
        },
        "[DONE]",
      ),
    );
    const records = readEvents(await response.text())
      .slice(0, -1)
      .map((event) => JSON.parse(event));

    expect(new Set(records.map((record) => record.id)).size).toBe(1);
    expect(new Set(records.map((record) => record.created)).size).toBe(1);
  });

  it("cancels and releases the upstream reader when the client cancels", async () => {
    const cancel = vi.fn();
    const releaseLock = vi.spyOn(
      ReadableStreamDefaultReader.prototype,
      "releaseLock",
    );
    const source = new ReadableStream<Uint8Array>({
      cancel,
      start(controller) {
        controller.enqueue(
          encoder.encode(
            'data: {"choices":[{"index":0,"delta":{"content":"partial"},"finish_reason":null}]}\n\n',
          ),
        );
      },
    });
    const response = transformChatStreamToTextCompletion(
      new Response(source, {
        headers: { "content-type": "text/event-stream" },
      }),
    );
    const reader = response.body!.getReader();
    const releasesBeforeCancel = releaseLock.mock.calls.length;
    await reader.read();
    await reader.cancel("client disconnected");

    expect(cancel).toHaveBeenCalledWith("client disconnected");
    expect(releaseLock.mock.calls.length).toBe(releasesBeforeCancel + 1);
    releaseLock.mockRestore();
  });

  it("awaits asynchronous upstream cancellation before releasing the reader", async () => {
    let resolveCancel!: () => void;
    const cancel = vi.fn(
      () => new Promise<void>((resolve) => (resolveCancel = resolve)),
    );
    const releaseLock = vi.spyOn(
      ReadableStreamDefaultReader.prototype,
      "releaseLock",
    );
    const response = transformChatStreamToTextCompletion(
      new Response(new ReadableStream<Uint8Array>({ cancel }), {
        headers: { "content-type": "text/event-stream" },
      }),
    );
    const reader = response.body!.getReader();
    const releasesBeforeCancel = releaseLock.mock.calls.length;
    const cancelling = reader.cancel("stop");

    await Promise.resolve();
    expect(releaseLock.mock.calls.length).toBe(releasesBeforeCancel);
    resolveCancel();
    await cancelling;
    expect(releaseLock.mock.calls.length).toBe(releasesBeforeCancel + 1);
    releaseLock.mockRestore();
  });

  it("cancels upstream when malformed SSE makes the transformer fail safely", async () => {
    const cancel = vi.fn();
    const releaseLock = vi.spyOn(
      ReadableStreamDefaultReader.prototype,
      "releaseLock",
    );
    const source = new ReadableStream<Uint8Array>({
      cancel,
      start(controller) {
        controller.enqueue(encoder.encode("data: {not-json}\n\n"));
      },
    });
    const response = transformChatStreamToTextCompletion(
      new Response(source, {
        headers: { "content-type": "text/event-stream" },
      }),
    );
    const releasesBeforeRead = releaseLock.mock.calls.length;

    const text = await response.text();
    expect(text).toContain("provider_stream_error");
    expect(text).not.toContain("not-json");
    expect(cancel).toHaveBeenCalledTimes(1);
    expect(releaseLock.mock.calls.length).toBe(releasesBeforeRead + 1);
    releaseLock.mockRestore();
  });

  it("propagates an abort signal to the upstream reader", async () => {
    const cancel = vi.fn();
    const controller = new AbortController();
    const source = new ReadableStream<Uint8Array>({
      cancel,
      start(streamController) {
        streamController.enqueue(encoder.encode('data: {"choices":[]}\n\n'));
      },
    });
    const response = transformChatStreamToTextCompletion(
      new Response(source, {
        headers: { "content-type": "text/event-stream" },
      }),
      controller.signal,
    );
    const reader = response.body!.getReader();
    await reader.read();
    controller.abort("request aborted");

    await vi.waitFor(() => expect(cancel).toHaveBeenCalledTimes(1));
    await reader.cancel();
  });

  it("cancels and releases immediately when the signal is already aborted", async () => {
    const cancel = vi.fn();
    const releaseLock = vi.spyOn(
      ReadableStreamDefaultReader.prototype,
      "releaseLock",
    );
    const controller = new AbortController();
    controller.abort("already gone");
    const releasesBeforeTransform = releaseLock.mock.calls.length;

    transformChatStreamToTextCompletion(
      new Response(new ReadableStream<Uint8Array>({ cancel }), {
        headers: { "content-type": "text/event-stream" },
      }),
      controller.signal,
    );

    await vi.waitFor(() =>
      expect(releaseLock.mock.calls.length).toBe(releasesBeforeTransform + 1),
    );
    expect(cancel).toHaveBeenCalledWith("already gone");
    releaseLock.mockRestore();
  });

  it("cancels non-SSE and failed bodies instead of exposing provider details", async () => {
    const nonSseCancel = vi.fn();
    const failedCancel = vi.fn();
    const nonSse = transformChatStreamToTextCompletion(
      new Response(new ReadableStream<Uint8Array>({ cancel: nonSseCancel })),
    );
    const failed = transformChatStreamToTextCompletion(
      new Response(new ReadableStream<Uint8Array>({ cancel: failedCancel }), {
        status: 500,
        headers: { "content-type": "text/event-stream", "x-secret": "no" },
      }),
    );

    expect(nonSse.status).toBe(502);
    expect(failed.status).toBe(500);
    expect(await failed.text()).not.toContain("secret");
    await vi.waitFor(() => {
      expect(nonSseCancel).toHaveBeenCalledTimes(1);
      expect(failedCancel).toHaveBeenCalledTimes(1);
    });
  });
});

const SAFE_EXPECTED_ERROR = {
  error: {
    code: "provider_stream_error",
    message: "The upstream provider failed while streaming the response.",
    param: null,
    status: 502,
    type: "api_error",
  },
};
