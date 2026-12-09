import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { WheelRouter, WheelRouterError } from "../src/index.js";

const API_KEY_MARKER = "zdr-endpoints-request-key-marker";
const RESPONSE_SECRET_MARKER = "zdr-endpoints-response-secret-marker";
const RESPONSE_BODY_MARKER = "zdr-endpoints-response-body-marker";

type FetchMock = ReturnType<typeof vi.fn<typeof fetch>>;

function responseFetch(response: Response): FetchMock {
  return vi.fn<typeof fetch>(async () => response);
}

function createClient(fetch: typeof globalThis.fetch): WheelRouter {
  return new WheelRouter({
    apiKey: API_KEY_MARKER,
    baseURL: "https://gateway.example/v1/",
    fetch,
    defaultHeaders: { "x-client-title": "ZDR endpoints contract test" },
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

function validResponse() {
  return {
    data: [
      {
        name: "Synthetic Provider",
        model_id: "acme/reasoner",
        model_name: "Reasoner",
        context_length: 32_768,
        pricing: {
          prompt: "0.000001",
          completion: 0.000002,
          future_pricing_field: "retained",
        },
        provider_name: "Synthetic Provider",
        tag: "synthetic/reasoner",
        quantization: null,
        max_completion_tokens: 8_192,
        max_prompt_tokens: null,
        supported_parameters: ["temperature", "tools"],
        uptime_last_30m: 99.9,
        uptime_last_5m: null,
        uptime_last_1d: 99.5,
        supports_implicit_caching: false,
        latency_last_30m: { p50: 120, p75: 160, p90: 220, p99: null },
        throughput_last_30m: null,
        sample_count: 12,
        status: 0,
        telemetry_status: "observed",
        id: "endpoint_synthetic",
        provider_id: "synthetic",
        upstream_model: "reasoner-v1",
        data_policy: "zero-data-retention",
        regions: ["us-east"],
        byok: true,
        shared_credits: false,
        zero_data_retention: true,
        future_endpoint_field: { retained: true },
      },
    ],
    future_envelope_field: { retained: true },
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
      throw new Error("Global fetch must not be used by ZDR endpoint tests");
    }),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("endpoints.zdr.list", () => {
  it("uses the exact authenticated GET path, signal, and no request body", async () => {
    const response = validResponse();
    const fetch = responseFetch(Response.json(response));
    const signal = new AbortController().signal;

    await expect(
      createClient(fetch).endpoints.zdr.list({ signal }),
    ).resolves.toEqual(response);

    const request = requestFrom(fetch);
    expect(request.input).toBe("https://gateway.example/v1/endpoints/zdr");
    expect(request.init.method).toBe("GET");
    expect(request.init.signal).toBe(signal);
    expect(request.init.body).toBeUndefined();
    const headers = new Headers(request.init.headers);
    expect(headers.get("authorization")).toBe(`Bearer ${API_KEY_MARKER}`);
    expect(headers.get("x-client-title")).toBe("ZDR endpoints contract test");
    expect(headers.has("content-type")).toBe(false);
  });

  it("accepts additive response fields", async () => {
    const response = validResponse();
    const fetch = responseFetch(Response.json(response));

    await expect(createClient(fetch).endpoints.zdr.list()).resolves.toEqual(
      response,
    );
  });

  it.each([
    ["missing envelope", { endpoints: [] }],
    [
      "invalid endpoint field",
      {
        ...validResponse(),
        data: [
          { ...validResponse().data[0], context_length: RESPONSE_BODY_MARKER },
        ],
      },
    ],
  ])("rejects a malformed %s with a fixed safe error", async (_case, body) => {
    const fetch = responseFetch(
      Response.json({ ...body, response_secret: RESPONSE_SECRET_MARKER }),
    );
    const error = await caughtError(() =>
      createClient(fetch).endpoints.zdr.list(),
    );

    expect(error).toBeInstanceOf(WheelRouterError);
    expect(error).toMatchObject({
      status: 200,
      code: "invalid_response_shape",
      message: "Response body does not match the expected schema",
    });
    expect(renderedError(error)).not.toContain(RESPONSE_SECRET_MARKER);
    expect(renderedError(error)).not.toContain(RESPONSE_BODY_MARKER);
    expect(renderedError(error)).not.toContain(API_KEY_MARKER);
  });

  it("propagates cancellation through the injected fetch", async () => {
    const controller = new AbortController();
    const fetch = vi.fn<typeof globalThis.fetch>(
      (_input, init) =>
        new Promise<Response>((_resolve, reject) => {
          const signal = init?.signal;
          if (signal?.aborted) {
            reject(signal.reason);
            return;
          }
          signal?.addEventListener("abort", () => reject(signal.reason), {
            once: true,
          });
        }),
    );

    const request = createClient(fetch).endpoints.zdr.list({
      signal: controller.signal,
    });
    controller.abort();

    await expect(request).rejects.toMatchObject({ name: "AbortError" });
    expect(requestFrom(fetch).init.signal).toBe(controller.signal);
  });
});
