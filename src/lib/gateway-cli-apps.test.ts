import { describe, expect, it } from "vitest";

import { parseGatewayCliAppsResponse } from "./gateway-cli-apps";

const validRow = {
  app_id: 784,
  app_name: "Public Coding App",
  rank: 1,
  top_model: "openai/gpt-4.1-mini",
  top_model_tokens: "1250",
  top_provider: "OpenAI",
  top_provider_tokens: "1200",
  total_requests: 18,
  total_tokens: "2500",
};

const projectedRow = {
  app_name: "Public Coding App",
  rank: 1,
  top_model: "openai/gpt-4.1-mini",
  top_model_tokens: "1250",
  top_provider: "OpenAI",
  top_provider_tokens: "1200",
  total_requests: 18,
  total_tokens: "2500",
};

describe("parseGatewayCliAppsResponse", () => {
  it("returns a deeply frozen allowlisted projection", () => {
    const result = parseGatewayCliAppsResponse(
      {
        data: [
          {
            ...validRow,
            user_id: "private-user",
            workspace_id: "private-workspace",
            email: "private@example.test",
            arbitrary: { secret: "private-value" },
          },
        ],
        meta: { internal_cursor: "private-cursor" },
        identity: "private-identity",
      },
      20,
    );

    expect(result).toEqual({ object: "list", data: [projectedRow] });
    expect(Object.isFrozen(result)).toBe(true);
    expect(Object.isFrozen(result.data)).toBe(true);
    expect(Object.isFrozen(result.data[0])).toBe(true);
    expect(JSON.stringify(result)).not.toMatch(
      /app_id|user_id|workspace_id|email|arbitrary|meta|identity|private/,
    );
  });

  it("supports nullable public model and provider attribution", () => {
    const result = parseGatewayCliAppsResponse(
      {
        data: [
          {
            ...validRow,
            top_model: null,
            top_model_tokens: "0",
            top_provider: null,
            top_provider_tokens: "0",
          },
        ],
      },
      1,
    );
    expect(result.data[0]?.top_model).toBeNull();
    expect(result.data[0]?.top_provider).toBeNull();
  });

  it("caps output at limit while validating every received row", () => {
    const rows = Array.from({ length: 4 }, (_, index) => ({
      ...validRow,
      app_name: `App ${index}`,
      rank: index + 1,
    }));
    expect(parseGatewayCliAppsResponse({ data: rows }, 2).data).toHaveLength(2);
    expect(() =>
      parseGatewayCliAppsResponse(
        {
          data: [...rows, { ...validRow, total_requests: -1 }],
        },
        2,
      ),
    ).toThrow("Invalid app rankings response");
  });

  it.each([0, 101, 1.5, Number.NaN, Number.POSITIVE_INFINITY])(
    "rejects invalid requested limit %s",
    (limit) => {
      expect(() => parseGatewayCliAppsResponse({ data: [] }, limit)).toThrow(
        "App rankings limit must be an integer from 1 to 100",
      );
    },
  );

  it.each(["app_name", "top_model", "top_provider"] as const)(
    "validates bounded text field %s",
    (key) => {
      for (const value of ["", "x".repeat(513), 3]) {
        expect(() =>
          parseGatewayCliAppsResponse(
            {
              data: [{ ...validRow, [key]: value }],
            },
            1,
          ),
        ).toThrow("Invalid app rankings response");
      }
    },
  );

  it.each(["rank", "total_requests"] as const)(
    "validates integer field %s",
    (key) => {
      for (const value of [
        -1,
        1.5,
        Number.NaN,
        Number.POSITIVE_INFINITY,
        "1",
      ]) {
        expect(() =>
          parseGatewayCliAppsResponse(
            {
              data: [{ ...validRow, [key]: value }],
            },
            1,
          ),
        ).toThrow("Invalid app rankings response");
      }
    },
  );

  it.each(["top_model_tokens", "top_provider_tokens", "total_tokens"] as const)(
    "requires canonical nonnegative token text for %s",
    (key) => {
      for (const value of ["-1", "+1", "01", "1.0", "", "9".repeat(101), 1]) {
        expect(() =>
          parseGatewayCliAppsResponse(
            {
              data: [{ ...validRow, [key]: value }],
            },
            1,
          ),
        ).toThrow("Invalid app rankings response");
      }
    },
  );

  it("rejects malformed, oversized, and sparse response arrays", () => {
    for (const input of [null, [], {}, { data: null }, { data: {} }]) {
      expect(() => parseGatewayCliAppsResponse(input, 1)).toThrow(
        "Invalid app rankings response",
      );
    }
    expect(() =>
      parseGatewayCliAppsResponse(
        {
          data: new Array(10_001).fill(validRow),
        },
        1,
      ),
    ).toThrow("Invalid app rankings response");

    expect(() =>
      parseGatewayCliAppsResponse({ data: new Array(1) }, 1),
    ).toThrow("Invalid app rankings response");
  });

  it("rejects accessors and proxies without reading hostile values", () => {
    let accessorReads = 0;
    const row = { ...validRow };
    Object.defineProperty(row, "private", {
      enumerable: true,
      get() {
        accessorReads += 1;
        return "secret";
      },
    });
    expect(() => parseGatewayCliAppsResponse({ data: [row] }, 1)).toThrow(
      "Invalid app rankings response",
    );
    expect(accessorReads).toBe(0);

    let trapCalls = 0;
    const proxy = new Proxy(validRow, {
      ownKeys() {
        trapCalls += 1;
        return Reflect.ownKeys(validRow);
      },
    });
    expect(() => parseGatewayCliAppsResponse({ data: [proxy] }, 1)).toThrow(
      "Invalid app rankings response",
    );
    expect(trapCalls).toBe(0);
  });

  it("uses a fixed response error that does not reflect hostile input", () => {
    expect(() =>
      parseGatewayCliAppsResponse(
        {
          data: [{ ...validRow, app_name: "private-hostile-value".repeat(40) }],
        },
        1,
      ),
    ).toThrowError(new TypeError("Invalid app rankings response"));
  });
});
