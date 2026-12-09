import { handleChatCompletionsApiPost } from "#/lib/ai/chat-completions-api.server";
import type {
  AccountedModelCall,
  AccountedModelDispatcher,
} from "#/lib/ai/multi-model-server-tools.server";

type GatewayDispatch = typeof handleChatCompletionsApiPost;

/**
 * Adapts the ordinary authenticated Chat gateway into the only dispatcher
 * accepted by multi-model tools. Each nested call therefore crosses the same
 * policy, quota, reservation, usage and settlement path as a customer call.
 */
export function createAccountedModelDispatcher(input: {
  authorization: string;
  dispatch?: GatewayDispatch;
  parentRequest: Request;
}): AccountedModelDispatcher {
  if (!input.authorization.startsWith("Bearer ")) {
    throw new Error("An authenticated gateway bearer token is required.");
  }
  const dispatch = input.dispatch ?? handleChatCompletionsApiPost;

  return async (call) => {
    const headers = copyAttributionHeaders(input.parentRequest.headers);
    headers.set("authorization", input.authorization);
    headers.set("content-type", "application/json");
    headers.set("idempotency-key", call.idempotencyKey);
    headers.set("x-openrouter-title", `WheelRouter ${call.purpose}`);
    const request = new Request(input.parentRequest.url, {
      body: JSON.stringify({
        max_completion_tokens: call.maxCompletionTokens,
        messages: call.messages,
        model: call.model,
        stream: false,
      }),
      headers,
      method: "POST",
      signal: call.signal,
    });
    let response: Response;
    try {
      response = await dispatch(request);
    } catch (error) {
      return failed(
        "nested_gateway_dispatch_failed",
        error instanceof Error ? error.message : "Nested gateway dispatch failed.",
        502,
      );
    }
    const value = await readJson(response);
    if (!response.ok) {
      return failed(
        readErrorCode(value) ?? "nested_gateway_error",
        readErrorMessage(value) ?? `Nested gateway call failed with HTTP ${response.status}.`,
        response.status,
      );
    }
    const generationId = response.headers.get("x-generation-id")?.trim();
    const content = readContent(value);
    if (!generationId || !content) {
      return failed(
        "nested_gateway_missing_evidence",
        "Nested gateway response is missing durable generation evidence or content.",
        502,
      );
    }
    return {
      content,
      generationId,
      model: readModel(value) ?? call.model,
      ok: true,
    };
  };
}

function copyAttributionHeaders(source: Headers) {
  const headers = new Headers();
  for (const name of [
    "x-openrouter-http-referer",
    "x-title",
    "x-openrouter-user-id",
  ]) {
    const value = source.get(name);
    if (value) headers.set(name, value);
  }
  return headers;
}

async function readJson(response: Response) {
  try {
    return (await response.json()) as unknown;
  } catch {
    return null;
  }
}

function readContent(value: unknown) {
  const record = readRecord(value);
  const choices = record?.choices;
  if (!Array.isArray(choices)) return null;
  const message = readRecord(readRecord(choices[0])?.message);
  return typeof message?.content === "string" && message.content.trim()
    ? message.content
    : null;
}

function readModel(value: unknown) {
  const model = readRecord(value)?.model;
  return typeof model === "string" && model.trim() ? model : null;
}

function readErrorCode(value: unknown) {
  const code = readRecord(readRecord(value)?.error)?.code;
  return typeof code === "string" ? code : null;
}

function readErrorMessage(value: unknown) {
  const message = readRecord(readRecord(value)?.error)?.message;
  return typeof message === "string" ? message : null;
}

function readRecord(value: unknown) {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function failed(code: string, message: string, status: number): AccountedModelCall {
  return { code, message, ok: false, status };
}
