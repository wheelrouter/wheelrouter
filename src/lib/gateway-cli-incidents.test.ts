import { describe, expect, it } from "vitest";

import { parseGatewayCliIncidentsResponse } from "./gateway-cli-incidents";

const activeIncident = {
  body: "Elevated upstream latency is under investigation.",
  created_at: "2026-09-25T00:00:00.000Z",
  id: "2ef0dc6a-6c3a-41d5-a113-fd8fd0aadc1b",
  provider: "openai",
  resolved_at: null,
  severity: "slow",
  source: "system",
  started_at: "2026-09-24T23:55:00.000Z",
  status: "active",
  title: "Elevated latency",
  updated_at: "2026-09-25T00:01:00.000Z",
} as const;

function response(overrides: Record<string, unknown> = {}) {
  return {
    data: [activeIncident],
    filters: { provider: "openai", severity: null, status: "active" },
    has_more: false,
    limit: 50,
    object: "list",
    offset: 0,
    total: 1,
    ...overrides,
  };
}

describe("parseGatewayCliIncidentsResponse", () => {
  it("returns a deeply frozen allowlisted projection", () => {
    const result = parseGatewayCliIncidentsResponse(
      response({
        data: [
          {
            ...activeIncident,
            raw_error: "private upstream failure",
            provider_config: { secret: "private-secret" },
            api_key: "private-key",
          },
        ],
        private_metadata: "private-envelope",
      }),
      50,
    );

    expect(result).toEqual(response());
    expect(Object.isFrozen(result)).toBe(true);
    expect(Object.isFrozen(result.data)).toBe(true);
    expect(Object.isFrozen(result.data[0])).toBe(true);
    expect(Object.isFrozen(result.filters)).toBe(true);
    expect(JSON.stringify(result)).not.toMatch(
      /private|raw_error|provider_config|api_key/,
    );
  });

  it("accepts resolved incidents and nullable public body", () => {
    const resolved = {
      ...activeIncident,
      body: null,
      resolved_at: "2026-09-25T00:05:00.000Z",
      severity: "healthy",
      status: "resolved",
    };
    expect(
      parseGatewayCliIncidentsResponse(
        response({
          data: [resolved],
          filters: { provider: null, severity: "healthy", status: "resolved" },
        }),
        50,
      ).data[0],
    ).toEqual(resolved);
  });

  it.each([0, 101, 1.5, Number.NaN, Number.POSITIVE_INFINITY])(
    "rejects invalid requested limit %s",
    (limit) => {
      expect(() => parseGatewayCliIncidentsResponse(response(), limit)).toThrow(
        "Incidents limit must be an integer from 1 to 100",
      );
    },
  );

  it("validates pagination metadata and relationships", () => {
    for (const input of [
      response({ object: "incidents" }),
      response({ limit: 51 }),
      response({ limit: 49 }),
      response({ offset: -1 }),
      response({ offset: 10_001 }),
      response({ total: -1 }),
      response({ has_more: true }),
      response({ data: [activeIncident, activeIncident], limit: 1, total: 2 }),
    ]) {
      expect(() => parseGatewayCliIncidentsResponse(input, 50)).toThrow(
        "Invalid incidents response",
      );
    }

    expect(
      parseGatewayCliIncidentsResponse(
        response({ data: [], has_more: false, offset: 100, total: 1 }),
        50,
      ).offset,
    ).toBe(100);
  });

  it("rejects invalid incident fields and impossible timelines", () => {
    for (const incident of [
      { ...activeIncident, body: "" },
      { ...activeIncident, id: "" },
      { ...activeIncident, provider: "Open AI" },
      { ...activeIncident, severity: "offline" },
      { ...activeIncident, source: "private" },
      { ...activeIncident, status: "pending" },
      { ...activeIncident, created_at: "not-a-date" },
      { ...activeIncident, status: "resolved", resolved_at: null },
      {
        ...activeIncident,
        status: "resolved",
        resolved_at: "2026-09-24T23:00:00.000Z",
      },
      {
        ...activeIncident,
        status: "active",
        resolved_at: "2026-09-25T00:05:00.000Z",
      },
    ]) {
      expect(() =>
        parseGatewayCliIncidentsResponse(response({ data: [incident] }), 50),
      ).toThrow("Invalid incidents response");
    }
  });

  it("validates filter values without exposing unknown fields", () => {
    for (const filters of [
      { provider: "Open AI", severity: null, status: null },
      { provider: null, severity: "offline", status: null },
      { provider: null, severity: null, status: "pending" },
    ]) {
      expect(() =>
        parseGatewayCliIncidentsResponse(response({ filters }), 50),
      ).toThrow("Invalid incidents response");
    }
  });

  it("rejects sparse and oversized response arrays", () => {
    expect(() =>
      parseGatewayCliIncidentsResponse(response({ data: new Array(1) }), 50),
    ).toThrow("Invalid incidents response");
    expect(() =>
      parseGatewayCliIncidentsResponse(
        response({ data: new Array(101).fill(activeIncident), limit: 100 }),
        100,
      ),
    ).toThrow("Invalid incidents response");
  });

  it("rejects accessors without executing them", () => {
    let reads = 0;
    const incident = { ...activeIncident };
    Object.defineProperty(incident, "raw_error", {
      enumerable: true,
      get() {
        reads += 1;
        return "private-error";
      },
    });
    expect(() =>
      parseGatewayCliIncidentsResponse(response({ data: [incident] }), 50),
    ).toThrow("Invalid incidents response");
    expect(reads).toBe(0);
  });

  it("rejects proxies without invoking their traps", () => {
    let trapCalls = 0;
    const incident = new Proxy(activeIncident, {
      ownKeys() {
        trapCalls += 1;
        return Reflect.ownKeys(activeIncident);
      },
    });
    expect(() =>
      parseGatewayCliIncidentsResponse(response({ data: [incident] }), 50),
    ).toThrow("Invalid incidents response");
    expect(trapCalls).toBe(0);
  });

  it("uses a fixed error that does not reflect hostile values", () => {
    expect(() =>
      parseGatewayCliIncidentsResponse(
        response({
          data: [{ ...activeIncident, title: "private".repeat(100) }],
        }),
        50,
      ),
    ).toThrowError(new TypeError("Invalid incidents response"));
  });
});
