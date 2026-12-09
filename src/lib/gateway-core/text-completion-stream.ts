const encoder = new TextEncoder();
const MAX_BUFFER_BYTES = 1024 * 1024;

const safeStreamError = (status = 502) => ({
  error: {
    code: "provider_stream_error",
    message: "The upstream provider failed while streaming the response.",
    param: null,
    status,
    type: "api_error",
  },
});

export function transformChatStreamToTextCompletion(
  upstream: Response,
  signal?: AbortSignal,
) {
  if (!upstream.body) return upstream;
  if (!upstream.ok) {
    void cancelAndReleaseBody(upstream.body, "redacted_provider_error");
    return Response.json(safeStreamError(upstream.status), {
      status: upstream.status,
    });
  }
  if (!upstream.headers.get("content-type")?.includes("text/event-stream")) {
    void cancelAndReleaseBody(
      upstream.body,
      "invalid_provider_stream_protocol",
    );
    return Response.json(safeStreamError(), { status: 502 });
  }

  const reader = upstream.body.getReader();
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let buffer = "";
  let stopped = false;
  let aborted = signal?.aborted ?? false;
  let readerReleased = false;
  let downstreamController:
    | ReadableStreamDefaultController<Uint8Array>
    | undefined;
  const fallbackId = `cmpl_${crypto.randomUUID()}`;
  const fallbackCreated = Math.floor(Date.now() / 1000);

  const releaseReader = async (cancelReason?: unknown) => {
    if (readerReleased) return;
    readerReleased = true;
    try {
      if (cancelReason !== undefined) await reader.cancel(cancelReason);
    } catch {
      // The downstream response has already been terminated safely.
    } finally {
      reader.releaseLock();
    }
  };

  const abort = () => {
    aborted = true;
    stopped = true;
    cleanup();
    downstreamController?.close();
    void releaseReader(signal?.reason ?? "request_aborted");
  };
  signal?.addEventListener("abort", abort, { once: true });

  const cleanup = () => signal?.removeEventListener("abort", abort);
  const enqueue = (
    controller: ReadableStreamDefaultController<Uint8Array>,
    payload: unknown,
  ) => {
    const text =
      typeof payload === "string" ? payload : JSON.stringify(payload);
    controller.enqueue(encoder.encode(`data: ${text}\n\n`));
  };
  const stopWithError = async (
    controller: ReadableStreamDefaultController<Uint8Array>,
    reason: string,
  ) => {
    if (stopped) return;
    stopped = true;
    enqueue(controller, safeStreamError());
    enqueue(controller, "[DONE]");
    cleanup();
    await releaseReader(reason);
    controller.close();
  };

  const processFrame = (
    frame: string,
    controller: ReadableStreamDefaultController<Uint8Array>,
  ) => {
    const payload = frame
      .split(/\r\n|\n|\r/)
      .map((line) => /^data:\s?(.*)$/.exec(line)?.[1])
      .filter((line): line is string => line !== undefined)
      .join("\n");
    if (!payload) return true;
    if (payload.trim() === "[DONE]") {
      enqueue(controller, "[DONE]");
      stopped = true;
      return true;
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(payload);
    } catch {
      return false;
    }
    if (
      !isRecord(parsed) ||
      parsed.error !== undefined ||
      !Array.isArray(parsed.choices) ||
      (parsed.usage !== undefined && !isRecord(parsed.usage)) ||
      (parsed.choices.length === 0 && !isRecord(parsed.usage))
    ) {
      return false;
    }

    const choices: Array<{
      finish_reason: string | null;
      index: number;
      logprobs: null;
      text: string;
    }> = [];
    for (const choice of parsed.choices) {
      if (
        !isRecord(choice) ||
        !isRecord(choice.delta) ||
        typeof choice.index !== "number" ||
        !Number.isInteger(choice.index) ||
        (choice.delta.content !== undefined &&
          typeof choice.delta.content !== "string") ||
        (choice.finish_reason !== null &&
          choice.finish_reason !== undefined &&
          typeof choice.finish_reason !== "string")
      ) {
        return false;
      }
      choices.push({
        text:
          typeof choice.delta.content === "string" ? choice.delta.content : "",
        index: choice.index,
        logprobs: null,
        finish_reason:
          typeof choice.finish_reason === "string"
            ? choice.finish_reason
            : null,
      });
    }
    const result: Record<string, unknown> = {
      id: typeof parsed.id === "string" ? parsed.id : fallbackId,
      object: "text_completion",
      created:
        typeof parsed.created === "number" ? parsed.created : fallbackCreated,
      model: typeof parsed.model === "string" ? parsed.model : undefined,
      choices,
    };
    if (isRecord(parsed.usage)) result.usage = parsed.usage;
    enqueue(controller, result);
    return true;
  };

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      downstreamController = controller;
    },
    async cancel(reason) {
      stopped = true;
      cleanup();
      await releaseReader(reason);
    },
    async pull(controller) {
      if (stopped) return;
      try {
        while (!stopped) {
          const { done, value } = await reader.read();
          if (stopped) return;
          if (done) {
            if (!aborted) {
              buffer += decoder.decode();
              if (buffer.trim() && !processFrame(buffer, controller)) {
                await stopWithError(controller, "malformed_provider_stream");
                return;
              }
              if (!stopped) {
                await stopWithError(controller, "incomplete_provider_stream");
                return;
              }
            }
            stopped = true;
            cleanup();
            await releaseReader();
            controller.close();
            return;
          }
          buffer += decoder.decode(value, { stream: true });
          if (buffer.length > MAX_BUFFER_BYTES) {
            await stopWithError(controller, "provider_stream_frame_too_large");
            return;
          }
          const separator = /(?:\r\n|\n|\r){2}/;
          let match = separator.exec(buffer);
          let emitted = false;
          while (match?.index !== undefined) {
            const frame = buffer.slice(0, match.index);
            buffer = buffer.slice(match.index + match[0].length);
            if (!processFrame(frame, controller)) {
              await stopWithError(controller, "malformed_provider_stream");
              return;
            }
            emitted = true;
            if (stopped) {
              cleanup();
              await releaseReader("provider_stream_completed");
              controller.close();
              return;
            }
            match = separator.exec(buffer);
          }
          if (emitted) return;
        }
      } catch {
        await stopWithError(controller, "provider_stream_read_failed");
      }
    },
  });
  if (signal?.aborted) abort();

  const headers = new Headers(upstream.headers);
  headers.delete("content-encoding");
  headers.delete("content-length");
  headers.set("content-type", "text/event-stream; charset=utf-8");
  headers.set("cache-control", "no-cache");
  return new Response(stream, {
    headers,
    status: upstream.status,
    statusText: upstream.statusText,
  });
}

function isRecord(input: unknown): input is Record<string, unknown> {
  return Boolean(input) && typeof input === "object" && !Array.isArray(input);
}

async function cancelAndReleaseBody(
  body: ReadableStream<Uint8Array>,
  reason: string,
) {
  const reader = body.getReader();
  try {
    await reader.cancel(reason);
  } catch {
    // The replacement response is already safe and independent of this body.
  } finally {
    reader.releaseLock();
  }
}
