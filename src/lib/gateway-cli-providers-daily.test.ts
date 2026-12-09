import { describe, expect, it } from "vitest";

import { parseGatewayCliProvidersDailyResponse } from "./gateway-cli-providers-daily";

const validMeta = {
  as_of: "2026-09-25T00:00:00.000Z",
  citation: "WheelRouter, as of 2026-09-25T00:00:00.000Z",
  end_date: "2026-09-24",
  source: "WheelRouter",
  start_date: "2026-09-01",
  version: "v1",
};

const validRow = {
  avg_latency_ms: "1200",
  date: "2026-09-24",
  errors: "2",
  provider: "openai",
  requests: "100",
  total_tokens: "123456",
};

describe("parseGatewayCliProvidersDailyResponse", () => {
  it("returns a deeply frozen allowlisted projection", () => {
    const result = parseGatewayCliProvidersDailyResponse(
      {
        data: [
          {
            ...validRow,
            api_key: "private-key",
            user_id: "private-user",
            raw_error: "private-error",
          },
        ],
        meta: { ...validMeta, private_metadata: "private-meta" },
        internal: "private-envelope",
      },
      20,
    );

    expect(result).toEqual({
      object: "list",
      data: [validRow],
      meta: validMeta,
    });
    expect(Object.isFrozen(result)).toBe(true);
    expect(Object.isFrozen(result.data)).toBe(true);
    expect(Object.isFrozen(result.data[0])).toBe(true);
    expect(Object.isFrozen(result.meta)).toBe(true);
    expect(JSON.stringify(result)).not.toMatch(
      /private-key|private-user|private-error|private-meta|private-envelope|api_key|user_id|raw_error/,
    );
  });

  it("accepts null latency and validates count relationships", () => {
    expect(
      parseGatewayCliProvidersDailyResponse(
        {
          data: [{ ...validRow, avg_latency_ms: null, errors: "0" }],
          meta: validMeta,
        },
        20,
      ).data[0]?.avg_latency_ms,
    ).toBeNull();

    expect(() =>
      parseGatewayCliProvidersDailyResponse(
        {
          data: [{ ...validRow, errors: "101" }],
          meta: validMeta,
        },
        20,
      ),
    ).toThrow("Invalid providers daily response");
  });

  it.each([0, 101, 1.5, Number.NaN, Number.POSITIVE_INFINITY])(
    "rejects invalid requested limit %s",
    (limit) => {
      expect(() =>
        parseGatewayCliProvidersDailyResponse(
          {
            data: [],
            meta: validMeta,
          },
          limit,
        ),
      ).toThrow("Providers daily limit must be an integer from 1 to 100");
    },
  );

  it("rejects invalid fields and out-of-window dates", () => {
    for (const row of [
      { ...validRow, avg_latency_ms: "-1" },
      { ...validRow, avg_latency_ms: "1.5" },
      { ...validRow, date: "2026-02-30" },
      { ...validRow, date: "2026-08-31" },
      { ...validRow, errors: "-1" },
      { ...validRow, provider: "" },
      { ...validRow, provider: "x".repeat(513) },
      { ...validRow, requests: 100 },
      { ...validRow, requests: "01" },
      { ...validRow, total_tokens: "-1" },
    ]) {
      expect(() =>
        parseGatewayCliProvidersDailyResponse(
          {
            data: [row],
            meta: validMeta,
          },
          20,
        ),
      ).toThrow("Invalid providers daily response");
    }
  });

  it("requires and validates the fixed metadata projection", () => {
    for (const key of Object.keys(validMeta)) {
      const meta: Record<string, unknown> = { ...validMeta };
      delete meta[key];
      expect(() =>
        parseGatewayCliProvidersDailyResponse(
          {
            data: [],
            meta,
          },
          20,
        ),
      ).toThrow("Invalid providers daily response");
    }

    for (const meta of [
      { ...validMeta, as_of: "not-a-timestamp" },
      { ...validMeta, start_date: "2026-09-25" },
      { ...validMeta, source: "" },
    ]) {
      expect(() =>
        parseGatewayCliProvidersDailyResponse(
          {
            data: [],
            meta,
          },
          20,
        ),
      ).toThrow("Invalid providers daily response");
    }
  });

  it("rejects oversized, sparse, and over-limit-per-day arrays", () => {
    expect(() =>
      parseGatewayCliProvidersDailyResponse(
        {
          data: new Array(3_001).fill(validRow),
          meta: validMeta,
        },
        100,
      ),
    ).toThrow("Invalid providers daily response");

    expect(() =>
      parseGatewayCliProvidersDailyResponse(
        {
          data: new Array(1),
          meta: validMeta,
        },
        20,
      ),
    ).toThrow("Invalid providers daily response");

    expect(() =>
      parseGatewayCliProvidersDailyResponse(
        {
          data: [validRow, { ...validRow, provider: "anthropic" }],
          meta: validMeta,
        },
        1,
      ),
    ).toThrow("Invalid providers daily response");
  });

  it("rejects accessors without executing them", () => {
    let reads = 0;
    const row = { ...validRow };
    Object.defineProperty(row, "private", {
      enumerable: true,
      get() {
        reads += 1;
        return "do-not-read";
      },
    });

    expect(() =>
      parseGatewayCliProvidersDailyResponse(
        {
          data: [row],
          meta: validMeta,
        },
        20,
      ),
    ).toThrow("Invalid providers daily response");
    expect(reads).toBe(0);
  });

  it("rejects proxies without invoking their traps", () => {
    let trapCalls = 0;
    const row = new Proxy(validRow, {
      ownKeys() {
        trapCalls += 1;
        return Reflect.ownKeys(validRow);
      },
    });

    expect(() =>
      parseGatewayCliProvidersDailyResponse(
        {
          data: [row],
          meta: validMeta,
        },
        20,
      ),
    ).toThrow("Invalid providers daily response");
    expect(trapCalls).toBe(0);
  });

  it("uses a fixed error that cannot reflect hostile values", () => {
    expect(() =>
      parseGatewayCliProvidersDailyResponse(
        {
          data: [{ ...validRow, provider: "private-value".repeat(100) }],
          meta: validMeta,
        },
        20,
      ),
    ).toThrowError(new TypeError("Invalid providers daily response"));
  });
});
