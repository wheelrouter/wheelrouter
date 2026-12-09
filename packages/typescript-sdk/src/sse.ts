function eventData(block: string): string | undefined {
  const values: string[] = [];
  for (const line of block.split(/\r\n|\r|\n/u)) {
    if (line.startsWith("data:")) {
      const value = line.slice(5);
      values.push(value.startsWith(" ") ? value.slice(1) : value);
    }
  }
  return values.length === 0 ? undefined : values.join("\n");
}

export async function* parseServerSentEvents<T>(
  body: ReadableStream<Uint8Array>,
  validate?: (value: unknown) => value is T,
): AsyncGenerator<T, void, undefined> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let completed = false;

  function parseEvent(data: string): T {
    let value: unknown;
    try {
      value = JSON.parse(data);
    } catch {
      throw new Error("Invalid SSE event data");
    }
    if (validate !== undefined && !validate(value)) {
      throw new Error("SSE event does not match the expected schema");
    }
    return value as T;
  }

  try {
    while (true) {
      const result = await reader.read();
      buffer += decoder.decode(result.value, { stream: !result.done });

      let boundary = /(?:\r\n|\r|\n){2}/u.exec(buffer);
      while (boundary !== null) {
        const block = buffer.slice(0, boundary.index);
        buffer = buffer.slice(boundary.index + boundary[0].length);
        const data = eventData(block);
        if (data === "[DONE]") {
          return;
        }
        if (data !== undefined) yield parseEvent(data);
        boundary = /(?:\r\n|\r|\n){2}/u.exec(buffer);
      }

      if (result.done) {
        const data = eventData(buffer);
        if (data !== undefined && data !== "[DONE]") yield parseEvent(data);
        completed = true;
        return;
      }
    }
  } finally {
    if (!completed) {
      try {
        await reader.cancel();
      } catch {
        // The consumer has already stopped; cancellation errors are not useful.
      }
    }
    reader.releaseLock();
  }
}
