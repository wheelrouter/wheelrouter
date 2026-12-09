import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { WheelRouter, WheelRouterError } from "../src/index.js";

const API_KEY_MARKER = "credits-request-key-marker";
const RESPONSE_SECRET_MARKER = "credits-response-secret-marker";

type FetchMock = ReturnType<typeof vi.fn<typeof fetch>>;

function responseFetch(response: Response): FetchMock {
  return vi.fn<typeof fetch>(async () => response);
}

function createClient(fetch: typeof globalThis.fetch): WheelRouter {
  return new WheelRouter({
    apiKey: API_KEY_MARKER,
    baseURL: "https://gateway.example/v1/",
    fetch,
    defaultHeaders: { "x-client-title": "Credits contract test" },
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
      throw new Error("Global fetch must not be used by credits tests");
    }),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("credits", () => {
  it("gets wallet data from the read-only path with auth, headers, and signal", async () => {
    const response = {
      data: {
        total_credits: 25.5,
        total_usage: 7.25,
        balance: 18.25,
        balance_micro_usd: 18_250_000,
        total_credits_micro_usd: 25_500_000,
        total_usage_micro_usd: 7_250_000,
        currency: "USD",
        is_low_balance: false,
        low_balance_alert: 5,
        low_balance_alert_micro_usd: 5_000_000,
        auto_top_up_enabled: true,
        auto_top_up_amount: 20,
        auto_top_up_amount_micro_usd: 20_000_000,
        top_up_required_to_threshold: 0,
        top_up_required_to_threshold_micro_usd: 0,
        wallet_revision: "additive-field",
      },
      snapshot: "additive-envelope-field",
    };
    const fetch = responseFetch(Response.json(response));
    const signal = new AbortController().signal;
    const client = createClient(fetch);

    await expect(client.credits.get({ signal })).resolves.toEqual(response);

    const request = requestFrom(fetch);
    expect(request.input).toBe("https://gateway.example/v1/credits");
    expect(request.init.method).toBe("GET");
    expect(request.init.signal).toBe(signal);
    expect(request.init.body).toBeUndefined();
    const headers = new Headers(request.init.headers);
    expect(headers.get("authorization")).toBe(`Bearer ${API_KEY_MARKER}`);
    expect(headers.get("x-client-title")).toBe("Credits contract test");
    expect(headers.has("content-type")).toBe(false);
  });

  it.each([
    { data: { total_credits: "25.5", total_usage: 7.25 } },
    { data: { total_credits: 25.5, total_usage: 7.25, currency: "EUR" } },
    {
      data: {
        total_credits: 25.5,
        total_usage: 7.25,
        balance_micro_usd: 1.5,
      },
    },
  ])("rejects malformed wallet responses safely", async (body) => {
    const fetch = responseFetch(
      Response.json({ ...body, detail: RESPONSE_SECRET_MARKER }),
    );
    const error = await caughtError(() => createClient(fetch).credits.get());

    expect(error).toBeInstanceOf(WheelRouterError);
    expect(error).toMatchObject({
      code: "invalid_response_shape",
      status: 200,
    });
    expect(renderedError(error)).not.toContain(RESPONSE_SECRET_MARKER);
    expect(renderedError(error)).not.toContain(API_KEY_MARKER);
  });
});
