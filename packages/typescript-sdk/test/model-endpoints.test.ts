import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { WheelRouter, WheelRouterError } from "../src/index.js";
import type { ModelEndpointsResponse } from "../src/index.js";

const API_KEY_MARKER = "model-endpoints-request-key-marker";
const RESPONSE_SECRET_MARKER = "model-endpoints-response-secret-marker";

type FetchMock = ReturnType<typeof vi.fn<typeof fetch>>;

function responseFetch(response: Response): FetchMock {
  return vi.fn<typeof fetch>(async () => response);
}

function createClient(fetch: typeof globalThis.fetch): WheelRouter {
  return new WheelRouter({
    apiKey: API_KEY_MARKER,
    baseURL: "https://gateway.example/v1/",
    fetch,
    defaultHeaders: { "x-client-title": "Model endpoints contract test" },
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

function validResponse(): ModelEndpointsResponse {
  return {
    data: {
      id: "acme/reasoner",
      name: "Reasoner",
      created: 1_725_000_000,
      description: "Catalog metadata, not a configured-route guarantee.",
      architecture: {
        tokenizer: "SyntheticTokenizer",
        instruct_type: null,
        modality: "text->text",
        input_modalities: ["text"],
        output_modalities: ["text"],
        future_architecture_field: true,
      },
      summary: {
        total_endpoints: 1,
        available_endpoints: 1,
        providers: ["Synthetic Provider"],
        future_summary_field: "retained",
      },
      endpoints: [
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
          status: 0,
          telemetry_status: "observed",
          data_policy: "zero-data-retention",
          byok: true,
          shared_credits: false,
          zero_data_retention: true,
          future_endpoint_field: { retained: true },
        },
      ],
      future_data_field: "retained",
    },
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
      throw new Error("Global fetch must not be used by model endpoint tests");
    }),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("models.endpoints.list", () => {
  it("encodes path segments and serializes allowlisted filters in stable order", async () => {
    const response = validResponse();
    const fetch = responseFetch(Response.json(response));
    const signal = new AbortController().signal;

    await expect(
      createClient(fetch).models.endpoints.list(
        "author name/合作",
        "model name/β",
        {
          data_policy: "zero-data-retention",
          shared_credits: false,
          byok: true,
          zdr: false,
          status: -1,
          provider: "provider & partner",
        },
        { signal },
      ),
    ).resolves.toEqual(response);

    const request = requestFrom(fetch);
    expect(request.input).toBe(
      "https://gateway.example/v1/models/author%20name%2F%E5%90%88%E4%BD%9C/model%20name%2F%CE%B2/endpoints?provider=provider+%26+partner&status=-1&zdr=false&byok=true&shared_credits=false&data_policy=zero-data-retention",
    );
    expect(request.init.method).toBe("GET");
    expect(request.init.signal).toBe(signal);
    expect(request.init.body).toBeUndefined();
    const headers = new Headers(request.init.headers);
    // The route permits anonymous discovery, while the current SDK constructor
    // requires a key and therefore sends it when one is available.
    expect(headers.get("authorization")).toBe(`Bearer ${API_KEY_MARKER}`);
    expect(headers.get("x-client-title")).toBe("Model endpoints contract test");
    expect(headers.has("content-type")).toBe(false);
  });

  it("uses the endpoint path without a query string when filters are omitted", async () => {
    const response = validResponse();
    const fetch = responseFetch(Response.json(response));

    await expect(
      createClient(fetch).models.endpoints.list("acme", "reasoner"),
    ).resolves.toEqual(response);

    expect(requestFrom(fetch).input).toBe(
      "https://gateway.example/v1/models/acme/reasoner/endpoints",
    );
  });

  it.each([
    ["empty author", "", "model"],
    ["empty slug", "author", ""],
    ["surrounding whitespace", " author", "model"],
    ["control character", "author", "model\nname"],
    ["overlong segment", "a".repeat(257), "model"],
    ["unencodable surrogate", "author", "\ud800"],
  ])("rejects an invalid %s before fetch", async (_case, author, slug) => {
    const fetch = responseFetch(Response.json(validResponse()));

    await expect(
      createClient(fetch).models.endpoints.list(author, slug),
    ).rejects.toThrow(TypeError);
    expect(fetch).not.toHaveBeenCalled();
  });

  it.each([
    ["provider", 1],
    ["status", "degraded"],
    ["status", -2],
    ["zdr", "true"],
    ["byok", 1],
    ["shared_credits", null],
    ["data_policy", "private"],
  ])("rejects invalid %s filter values before fetch", async (key, value) => {
    const fetch = responseFetch(Response.json(validResponse()));
    const filters = { [key]: value } as never;

    await expect(
      createClient(fetch).models.endpoints.list("acme", "reasoner", filters),
    ).rejects.toThrow(TypeError);
    expect(fetch).not.toHaveBeenCalled();
  });

  it("accepts additive response fields without treating catalog endpoints as configured routes", async () => {
    const response = validResponse();
    const fetch = responseFetch(Response.json(response));

    await expect(
      createClient(fetch).models.endpoints.list("acme", "reasoner"),
    ).resolves.toEqual(response);
  });

  it.each([
    ["missing envelope", { endpoints: [] }],
    [
      "missing architecture field",
      (() => {
        const response = validResponse();
        const { tokenizer: _tokenizer, ...architecture } =
          response.data.architecture;
        return { ...response, data: { ...response.data, architecture } };
      })(),
    ],
    [
      "invalid endpoint field",
      (() => {
        const response = validResponse();
        return {
          ...response,
          data: {
            ...response.data,
            endpoints: [
              { ...response.data.endpoints[0], context_length: "32768" },
            ],
          },
        };
      })(),
    ],
    [
      "invalid optional capability",
      (() => {
        const response = validResponse();
        return {
          ...response,
          data: {
            ...response.data,
            endpoints: [
              { ...response.data.endpoints[0], shared_credits: "yes" },
            ],
          },
        };
      })(),
    ],
  ])("rejects a malformed %s with a fixed safe error", async (_case, body) => {
    const fetch = responseFetch(
      Response.json({ ...body, response_secret: RESPONSE_SECRET_MARKER }),
    );
    const error = await caughtError(() =>
      createClient(fetch).models.endpoints.list("acme", "reasoner"),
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
