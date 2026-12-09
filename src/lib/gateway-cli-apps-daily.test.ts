import { describe, expect, it } from "vitest";

import { parseGatewayCliAppsDailyResponse } from "./gateway-cli-apps-daily";

const validMeta = {
  as_of: "2026-09-25T00:00:00.000Z",
  citation: "WheelRouter, as of 2026-09-25T00:00:00.000Z",
  end_date: "2026-09-24",
  source: "WheelRouter",
  start_date: "2026-09-01",
  version: "v1",
};

const validRow = {
  app_categories: ["coding", "cli-agent"],
  app_title: "Example App",
  app_url: "https://example.com/app",
  date: "2026-09-24",
  requests: "12",
  total_tokens: "3456",
};

describe("parseGatewayCliAppsDailyResponse", () => {
  it("returns a deeply frozen allowlisted projection", () => {
    const result = parseGatewayCliAppsDailyResponse(
      {
        data: [
          {
            ...validRow,
            app_id: "private-id",
            top_model: "private-model",
            raw_usage: { prompt: "private-prompt" },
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
    expect(Object.isFrozen(result.data[0]?.app_categories)).toBe(true);
    expect(Object.isFrozen(result.meta)).toBe(true);
    expect(JSON.stringify(result)).not.toMatch(
      /private-id|private-model|private-prompt|private-meta|private-envelope|raw_usage|app_id|top_model/,
    );
  });

  it.each([0, 101, 1.5, Number.NaN, Number.POSITIVE_INFINITY])(
    "rejects invalid requested limit %s",
    (limit) => {
      expect(() =>
        parseGatewayCliAppsDailyResponse({ data: [], meta: validMeta }, limit),
      ).toThrow("Apps daily limit must be an integer from 1 to 100");
    },
  );

  it("rejects invalid row fields and out-of-window dates", () => {
    for (const row of [
      { ...validRow, app_categories: ["coding", 3] },
      { ...validRow, app_title: "" },
      { ...validRow, app_url: "" },
      { ...validRow, date: "2026-02-30" },
      { ...validRow, date: "2026-08-31" },
      { ...validRow, requests: "-1" },
      { ...validRow, requests: 1 },
      { ...validRow, total_tokens: "01" },
    ]) {
      expect(() =>
        parseGatewayCliAppsDailyResponse({ data: [row], meta: validMeta }, 20),
      ).toThrow("Invalid apps daily response");
    }
  });

  it("requires safe metadata", () => {
    for (const key of Object.keys(validMeta)) {
      const meta: Record<string, unknown> = { ...validMeta };
      delete meta[key];
      expect(() =>
        parseGatewayCliAppsDailyResponse({ data: [], meta }, 20),
      ).toThrow("Invalid apps daily response");
    }

    expect(() =>
      parseGatewayCliAppsDailyResponse(
        { data: [], meta: { ...validMeta, as_of: "not-a-timestamp" } },
        20,
      ),
    ).toThrow("Invalid apps daily response");
  });

  it("rejects oversized, sparse, and over-limit-per-day arrays", () => {
    expect(() =>
      parseGatewayCliAppsDailyResponse(
        { data: new Array(3_001).fill(validRow), meta: validMeta },
        100,
      ),
    ).toThrow("Invalid apps daily response");
    expect(() =>
      parseGatewayCliAppsDailyResponse(
        { data: new Array(1), meta: validMeta },
        20,
      ),
    ).toThrow("Invalid apps daily response");
    expect(() =>
      parseGatewayCliAppsDailyResponse(
        { data: new Array(2).fill(validRow), meta: validMeta },
        1,
      ),
    ).toThrow("Invalid apps daily response");
    expect(() =>
      parseGatewayCliAppsDailyResponse(
        {
          data: [{ ...validRow, app_categories: new Array(1) }],
          meta: validMeta,
        },
        20,
      ),
    ).toThrow("Invalid apps daily response");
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
      parseGatewayCliAppsDailyResponse({ data: [row], meta: validMeta }, 20),
    ).toThrow("Invalid apps daily response");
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
      parseGatewayCliAppsDailyResponse({ data: [row], meta: validMeta }, 20),
    ).toThrow("Invalid apps daily response");
    expect(trapCalls).toBe(0);
  });

  it("uses a fixed error that cannot reflect hostile values", () => {
    expect(() =>
      parseGatewayCliAppsDailyResponse(
        {
          data: [{ ...validRow, app_title: "private-value".repeat(200) }],
          meta: validMeta,
        },
        20,
      ),
    ).toThrowError(new TypeError("Invalid apps daily response"));
  });
});
