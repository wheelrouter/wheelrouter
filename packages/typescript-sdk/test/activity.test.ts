import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { WheelRouter, WheelRouterError } from "../src/index.js";

const API_KEY_MARKER = "activity-request-key-marker";
const RESPONSE_SECRET_MARKER = "activity-response-secret-marker";

type FetchMock = ReturnType<typeof vi.fn<typeof fetch>>;

function responseFetch(response: Response): FetchMock {
  return vi.fn<typeof fetch>(async () => response);
}

function createClient(fetch: typeof globalThis.fetch): WheelRouter {
  return new WheelRouter({
    apiKey: API_KEY_MARKER,
    baseURL: "https://gateway.example/v1/",
    fetch,
    defaultHeaders: { "x-client-title": "Activity contract test" },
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
      throw new Error("Global fetch must not be used by activity tests");
    }),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("activity.list", () => {
  it("serializes only allowlisted query fields in stable order and sends an authenticated GET", async () => {
    const response = {
      data: [
        {
          date: "2026-09-25",
          model: "synthetic/model",
          model_permaslug: "synthetic/model-20260925",
          endpoint_id: "chat.completions",
          provider_name: "Synthetic Provider",
          usage: 0.001,
          byok_usage_inference: null,
          requests: 3,
          prompt_tokens: 20,
          completion_tokens: 10,
          reasoning_tokens: 2,
          unknown_cost_requests: 0,
          additive_field: "preserved",
        },
      ],
      next_page: null,
    };
    const fetch = responseFetch(Response.json(response));
    const signal = new AbortController().signal;
    const client = createClient(fetch);
    const query = {
      page: "2",
      endpoint: "chat/completions & responses",
      date: "2026-09-25",
      limit: "25",
      user_id: "user 42",
      api_key_hash: "hash/value",
      ignored: "must-not-leak",
    };

    await expect(client.activity.list(query, { signal })).resolves.toEqual(
      response,
    );

    const request = requestFrom(fetch);
    expect(request.input).toBe(
      "https://gateway.example/v1/activity?date=2026-09-25&api_key_hash=hash%2Fvalue&user_id=user+42&endpoint=chat%2Fcompletions+%26+responses&limit=25&page=2",
    );
    expect(String(request.input)).not.toContain("ignored");
    expect(request.init.method).toBe("GET");
    expect(request.init.signal).toBe(signal);
    expect(request.init.body).toBeUndefined();
    const headers = new Headers(request.init.headers);
    expect(headers.get("authorization")).toBe(`Bearer ${API_KEY_MARKER}`);
    expect(headers.get("x-client-title")).toBe("Activity contract test");
    expect(headers.has("content-type")).toBe(false);
  });

  it("uses the exact activity path without a query string when filters are omitted", async () => {
    const fetch = responseFetch(Response.json({ data: [] }));

    await expect(createClient(fetch).activity.list()).resolves.toEqual({
      data: [],
    });

    expect(requestFrom(fetch).input).toBe(
      "https://gateway.example/v1/activity",
    );
  });

  it("rejects non-string values for known filters before fetching", async () => {
    const fetch = responseFetch(Response.json({ data: [] }));
    const query = { limit: 25 } as unknown as Parameters<
      WheelRouter["activity"]["list"]
    >[0];

    await expect(createClient(fetch).activity.list(query)).rejects.toThrow(
      new TypeError("Invalid activity query"),
    );
    expect(fetch).not.toHaveBeenCalled();
  });

  it.each([
    { data: "not-an-array" },
    {
      data: [
        {
          date: "2026-09-25",
          model: "synthetic/model",
          model_permaslug: "synthetic/model-20260925",
          endpoint_id: "chat.completions",
          provider_name: "Synthetic Provider",
          usage: 0.001,
          byok_usage_inference: null,
          requests: "3",
          prompt_tokens: 20,
          completion_tokens: 10,
          reasoning_tokens: 2,
        },
      ],
    },
  ])("rejects malformed activity responses safely", async (body) => {
    const fetch = responseFetch(
      Response.json({ ...body, detail: RESPONSE_SECRET_MARKER }),
    );
    const error = await caughtError(() => createClient(fetch).activity.list());

    expect(error).toBeInstanceOf(WheelRouterError);
    expect(error).toMatchObject({
      code: "invalid_response_shape",
      status: 200,
    });
    expect(renderedError(error)).not.toContain(RESPONSE_SECRET_MARKER);
    expect(renderedError(error)).not.toContain(API_KEY_MARKER);
  });
});
