import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { WheelRouter, WheelRouterError } from "../src/index.js";

const API_KEY_MARKER = "discovery-request-key-marker";
const RESPONSE_SECRET_MARKER = "discovery-response-secret-marker";

type FetchMock = ReturnType<typeof vi.fn<typeof fetch>>;

function responseFetch(response: Response): FetchMock {
  return vi.fn<typeof fetch>(async () => response);
}

function createClient(fetch: typeof globalThis.fetch): WheelRouter {
  return new WheelRouter({
    apiKey: API_KEY_MARKER,
    baseURL: "https://gateway.example/v1/",
    fetch,
    defaultHeaders: { "x-client-title": "Discovery contract test" },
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
      throw new Error("Global fetch must not be used by discovery tests");
    }),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("model discovery", () => {
  it("serializes model-count filters in stable order and forwards auth, headers, and signal", async () => {
    const response = { data: { count: 7 }, snapshot: "catalog-v2" };
    const fetch = responseFetch(Response.json(response));
    const signal = new AbortController().signal;
    const client = createClient(fetch);

    await expect(
      client.models.count(
        {
          search: "reasoning & code",
          provider: "open ai",
          max_output_price: 2.5,
          min_context: 32_768,
          input_modalities: "text,image",
          supported_parameters: "tools,temperature",
        },
        { signal },
      ),
    ).resolves.toEqual(response);

    const request = requestFrom(fetch);
    expect(request.input).toBe(
      "https://gateway.example/v1/models/count?input_modalities=text%2Cimage&provider=open+ai&max_output_price=2.5&min_context=32768&search=reasoning+%26+code&supported_parameters=tools%2Ctemperature",
    );
    expect(request.init.method).toBe("GET");
    expect(request.init.signal).toBe(signal);
    expect(request.init.body).toBeUndefined();
    const headers = new Headers(request.init.headers);
    expect(headers.get("authorization")).toBe(`Bearer ${API_KEY_MARKER}`);
    expect(headers.get("x-client-title")).toBe("Discovery contract test");
    expect(headers.has("content-type")).toBe(false);
  });

  it("uses the model-count path without a query string when filters are omitted", async () => {
    const fetch = responseFetch(Response.json({ data: { count: 0 } }));
    const client = createClient(fetch);

    await expect(client.models.count()).resolves.toEqual({
      data: { count: 0 },
    });

    expect(requestFrom(fetch).input).toBe(
      "https://gateway.example/v1/models/count",
    );
  });

  it.each([Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY])(
    "rejects non-finite model-count prices before fetch (%s)",
    async (price) => {
      const fetch = responseFetch(Response.json({ data: { count: 1 } }));
      const client = createClient(fetch);

      await expect(
        client.models.count({ max_input_price: price }),
      ).rejects.toThrow(TypeError);
      expect(fetch).not.toHaveBeenCalled();
    },
  );

  it("rejects malformed model-count responses without exposing response data", async () => {
    const fetch = responseFetch(
      Response.json({ data: { count: "7" }, detail: RESPONSE_SECRET_MARKER }),
    );
    const error = await caughtError(() => createClient(fetch).models.count());

    expect(error).toBeInstanceOf(WheelRouterError);
    expect(error).toMatchObject({
      code: "invalid_response_shape",
      status: 200,
    });
    expect(renderedError(error)).not.toContain(RESPONSE_SECRET_MARKER);
    expect(renderedError(error)).not.toContain(API_KEY_MARKER);
  });
});

describe("provider discovery", () => {
  it("lists providers using the public path and forwards auth, headers, and signal", async () => {
    const response = {
      data: [
        {
          slug: "synthetic",
          name: "Synthetic Provider",
          privacy_policy_url: null,
          datacenters: ["us-east"],
          capability_hint: "additive-field",
        },
      ],
      next_cursor: null,
    };
    const fetch = responseFetch(Response.json(response));
    const signal = new AbortController().signal;
    const client = createClient(fetch);

    await expect(client.providers.list({ signal })).resolves.toEqual(response);

    const request = requestFrom(fetch);
    expect(request.input).toBe("https://gateway.example/v1/providers");
    expect(request.init.method).toBe("GET");
    expect(request.init.signal).toBe(signal);
    expect(request.init.body).toBeUndefined();
    const headers = new Headers(request.init.headers);
    expect(headers.get("authorization")).toBe(`Bearer ${API_KEY_MARKER}`);
    expect(headers.get("x-client-title")).toBe("Discovery contract test");
    expect(headers.has("content-type")).toBe(false);
  });

  it.each([
    { data: [{ name: "Missing slug", privacy_policy_url: null }] },
    {
      data: [
        {
          slug: "synthetic",
          name: "Synthetic Provider",
          privacy_policy_url: 42,
        },
      ],
    },
  ])("rejects malformed provider responses safely", async (body) => {
    const fetch = responseFetch(
      Response.json({ ...body, detail: RESPONSE_SECRET_MARKER }),
    );
    const error = await caughtError(() => createClient(fetch).providers.list());

    expect(error).toBeInstanceOf(WheelRouterError);
    expect(error).toMatchObject({
      code: "invalid_response_shape",
      status: 200,
    });
    expect(renderedError(error)).not.toContain(RESPONSE_SECRET_MARKER);
    expect(renderedError(error)).not.toContain(API_KEY_MARKER);
  });
});
