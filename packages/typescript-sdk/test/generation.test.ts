import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { WheelRouter, WheelRouterError } from "../src/index.js";
import type { GenerationResponse } from "../src/index.js";

const API_KEY_MARKER = "generation-request-key-marker";
const RESPONSE_SECRET_MARKER = "generation-response-secret-marker";

type FetchMock = ReturnType<typeof vi.fn<typeof fetch>>;

function responseFetch(response: Response): FetchMock {
  return vi.fn<typeof fetch>(async () => response);
}

function createClient(fetch: typeof globalThis.fetch): WheelRouter {
  return new WheelRouter({
    apiKey: API_KEY_MARKER,
    baseURL: "https://gateway.example/v1/",
    fetch,
    defaultHeaders: { "x-client-title": "Generation contract test" },
  });
}

function requestFrom(fetch: FetchMock): {
  input: RequestInfo | URL;
  init: RequestInit;
} {
  expect(fetch).toHaveBeenCalledOnce();
  const call = fetch.mock.calls[0];
  expect(call).toBeDefined();
  const [input, init] = call!;
  expect(init).toBeDefined();
  return { input, init: init! };
}

function validResponse(): GenerationResponse {
  return {
    data: {
      id: "gen_test",
      upstream_id: null,
      total_cost: 0.001,
      cache_discount: null,
      upstream_inference_cost: 0.0005,
      created_at: "2026-09-25T14:00:00.000Z",
      data_region: null,
      model: "synthetic/model",
      app_id: null,
      streamed: false,
      cancelled: false,
      provider_name: "Synthetic Provider",
      latency: 0.2,
      moderation_latency: null,
      generation_time: 1.25,
      finish_reason: "stop",
      service_tier: null,
      tokens_prompt: 12,
      tokens_completion: 8,
      native_tokens_prompt: 12,
      native_tokens_completion: 8,
      native_tokens_completion_images: 0,
      native_tokens_reasoning: 0,
      native_tokens_cached: 0,
      num_media_prompt: 0,
      num_input_audio_prompt: 0,
      num_media_completion: 0,
      num_search_results: 0,
      num_fetches: 0,
      web_search_engine: null,
      origin: null,
      usage: 0.001,
      is_byok: false,
      native_finish_reason: "stop",
      external_user: null,
      api_type: "completions",
      preset_id: null,
      router: null,
      provider_responses: [{ status: 200, additive_nested_field: true }],
      user_agent: null,
      http_referer: null,
      request_id: "req_test",
      additive_data_field: { retained: true },
    },
    additive_envelope_field: "retained",
  };
}

async function caughtError(
  operation: () => Promise<unknown>,
): Promise<unknown> {
  try {
    await operation();
  } catch (error) {
    return error;
  }
  throw new Error("Expected operation to reject");
}

function renderedError(error: unknown): string {
  const stack = error instanceof Error ? (error.stack ?? "") : "";
  let serialized = "";
  try {
    serialized = JSON.stringify(error);
  } catch {
    serialized = "<unserializable>";
  }
  return `${String(error)}\n${stack}\n${serialized}`;
}

beforeEach(() => {
  vi.stubGlobal(
    "fetch",
    vi.fn(() => {
      throw new Error("Global fetch must not be used by generation tests");
    }),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("generations.get", () => {
  it("encodes the id in the exact generation URL and sends an authenticated GET", async () => {
    const response = validResponse();
    const fetch = responseFetch(Response.json(response));
    const signal = new AbortController().signal;

    await expect(
      createClient(fetch).generations.get("gen /?&✓", { signal }),
    ).resolves.toEqual(response);

    const request = requestFrom(fetch);
    expect(request.input).toBe(
      "https://gateway.example/v1/generation?id=gen+%2F%3F%26%E2%9C%93",
    );
    expect(request.init.method).toBe("GET");
    expect(request.init.signal).toBe(signal);
    expect(request.init.body).toBeUndefined();
    const headers = new Headers(request.init.headers);
    expect(headers.get("authorization")).toBe(`Bearer ${API_KEY_MARKER}`);
    expect(headers.get("x-client-title")).toBe("Generation contract test");
    expect(headers.has("content-type")).toBe(false);
  });

  it.each([
    ["missing", undefined],
    ["empty", ""],
    ["whitespace-only", "   "],
    ["surrounding whitespace", " gen_test "],
    ["control character", "gen\nsecret"],
    ["overlong", "g".repeat(257)],
    ["non-string", 42],
  ])("rejects a %s id before fetching", async (_case, id) => {
    const fetch = responseFetch(Response.json(validResponse()));

    await expect(
      createClient(fetch).generations.get(
        id as unknown as Parameters<WheelRouter["generations"]["get"]>[0],
      ),
    ).rejects.toThrow(new TypeError("Invalid generation id"));
    expect(fetch).not.toHaveBeenCalled();
  });

  it.each([
    ["missing envelope data", { metadata: validResponse().data }],
    [
      "missing required field",
      (() => {
        const { model: _model, ...data } = validResponse().data;
        return { data };
      })(),
    ],
    [
      "invalid required field type",
      { data: { ...validResponse().data, tokens_prompt: "12" } },
    ],
  ])("rejects %s with a fixed safe error", async (_case, body) => {
    const fetch = responseFetch(
      Response.json({ ...body, response_secret: RESPONSE_SECRET_MARKER }),
    );
    const error = await caughtError(() =>
      createClient(fetch).generations.get("gen_test"),
    );

    expect(error).toBeInstanceOf(WheelRouterError);
    expect(error).toMatchObject({
      status: 200,
      code: "invalid_response_shape",
      message: "Response body does not match the expected schema",
    });
    expect(renderedError(error)).not.toContain(RESPONSE_SECRET_MARKER);
    expect(renderedError(error)).not.toContain(API_KEY_MARKER);
  });
});
