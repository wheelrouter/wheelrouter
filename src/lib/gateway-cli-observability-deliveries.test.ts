import { describe, expect, it } from "vitest";

import {
  GatewayCliObservabilityDeliveriesArgumentsError,
  buildGatewayCliObservabilityDeliveriesPath,
  parseGatewayCliObservabilityDeliveriesArguments,
  parseGatewayCliObservabilityDeliveriesResponse,
} from "./gateway-cli-observability-deliveries";

const DESTINATION_ID = "dest_1";

const failedDelivery = {
  attempt_count: 3,
  error_code: "timeout",
  occurred_at: "2026-09-25T01:30:00.000Z",
  status: "failed",
  payload: { prompt: "private prompt" },
  url: "https://private.invalid/hook",
  headers: { authorization: "private" },
  secret: "private-secret",
  model: "private-model",
  generation_id: "private-generation",
  raw_error: "private upstream error",
  unknown: "private unknown field",
};

function query() {
  return parseGatewayCliObservabilityDeliveriesArguments([
    "--destination-id",
    DESTINATION_ID,
    "--limit",
    "2",
    "--offset",
    "1",
  ]);
}

function validResponse(overrides: Record<string, unknown> = {}) {
  return {
    data: [
      failedDelivery,
      {
        attempt_count: 1,
        error_code: null,
        occurred_at: "2026-09-25T01:29:00Z",
        status: "delivered",
      },
    ],
    has_more: true,
    limit: 2,
    object: "observability_delivery_history",
    offset: 1,
    total_count: 4,
    payload: "private envelope payload",
    destination_url: "https://private.invalid",
    unknown: "private envelope field",
    ...overrides,
  };
}

describe("gateway CLI observability deliveries arguments", () => {
  it("accepts the API's opaque destination id and applies pagination defaults", () => {
    expect(
      parseGatewayCliObservabilityDeliveriesArguments([
        "--destination-id",
        DESTINATION_ID,
      ]),
    ).toEqual({ destinationId: DESTINATION_ID, limit: 50, offset: 0 });
  });

  it("accepts flags in any order and builds a locally encoded path", () => {
    const parsed = parseGatewayCliObservabilityDeliveriesArguments([
      "--offset",
      "10000",
      "--destination-id",
      DESTINATION_ID,
      "--limit",
      "100",
    ]);

    expect(Object.isFrozen(parsed)).toBe(true);
    expect(buildGatewayCliObservabilityDeliveriesPath(parsed)).toBe(
      `/observability/destinations/${DESTINATION_ID}/deliveries?limit=100&offset=10000`,
    );
    expect(
      buildGatewayCliObservabilityDeliveriesPath(
        parseGatewayCliObservabilityDeliveriesArguments([
          "--destination-id",
          "destination:alpha/beta",
        ]),
      ),
    ).toBe(
      "/observability/destinations/destination%3Aalpha%2Fbeta/deliveries?limit=50&offset=0",
    );
  });

  it.each(
    [
      [],
      ["--destination-id"],
      ["--destination-id", ""],
      ["--destination-id", " dest_1"],
      ["--destination-id", "dest_1 "],
      ["--destination-id", "x".repeat(201)],
      ["--destination-id", DESTINATION_ID, "--destination-id", DESTINATION_ID],
      ["--destination-id", DESTINATION_ID, "--limit", "0"],
      ["--destination-id", DESTINATION_ID, "--limit", "101"],
      ["--destination-id", DESTINATION_ID, "--limit", "1.5"],
      ["--destination-id", DESTINATION_ID, "--offset", "10001"],
      ["--destination-id", DESTINATION_ID, "--offset", "-1"],
      ["--destination-id", DESTINATION_ID, "--unknown", "1"],
      ["--destination-id", `${DESTINATION_ID}\u0000`],
    ].map((tokens) => [tokens] as const),
  )("rejects invalid or duplicate arguments %#", (tokens) => {
    expect(() =>
      parseGatewayCliObservabilityDeliveriesArguments(tokens),
    ).toThrow(GatewayCliObservabilityDeliveriesArgumentsError);
  });

  it("revalidates manually constructed query objects before path building", () => {
    expect(() =>
      buildGatewayCliObservabilityDeliveriesPath({
        destinationId: " padded-id ",
        limit: 50,
        offset: 0,
      }),
    ).toThrow(GatewayCliObservabilityDeliveriesArgumentsError);
  });
});

describe("gateway CLI observability deliveries response", () => {
  it("returns only a deeply frozen safe delivery projection", () => {
    const result = parseGatewayCliObservabilityDeliveriesResponse(
      validResponse(),
      query(),
    );

    expect(result).toEqual({
      data: [
        {
          attempt_count: 3,
          error_code: "timeout",
          occurred_at: "2026-09-25T01:30:00.000Z",
          status: "failed",
        },
        {
          attempt_count: 1,
          error_code: null,
          occurred_at: "2026-09-25T01:29:00Z",
          status: "delivered",
        },
      ],
      destination_id: DESTINATION_ID,
      has_more: true,
      limit: 2,
      object: "observability_delivery_history",
      offset: 1,
      total_count: 4,
    });
    expect(Object.isFrozen(result)).toBe(true);
    expect(Object.isFrozen(result.data)).toBe(true);
    expect(Object.isFrozen(result.data[0])).toBe(true);
    expect(JSON.stringify(result)).not.toMatch(
      /payload|url|headers|secret|model|generation|raw_error|unknown|private/i,
    );
  });

  it("accepts each bounded error classification", () => {
    for (const errorCode of ["network", "rejected", "timeout", "unknown"]) {
      const result = parseGatewayCliObservabilityDeliveriesResponse(
        validResponse({
          data: [{ ...failedDelivery, error_code: errorCode }],
          total_count: 3,
        }),
        query(),
      );
      expect(result.data[0]?.error_code).toBe(errorCode);
    }
  });

  it("accepts an empty terminal page", () => {
    expect(
      parseGatewayCliObservabilityDeliveriesResponse(
        validResponse({ data: [], has_more: false, total_count: 1 }),
        query(),
      ).data,
    ).toEqual([]);
  });

  it.each([
    { object: "list" },
    { limit: 3 },
    { offset: 2 },
    { total_count: 101 },
    { total_count: 1 },
    { has_more: false },
    { data: [{ ...failedDelivery, attempt_count: 0 }] },
    { data: [{ ...failedDelivery, attempt_count: 4 }] },
    { data: [{ ...failedDelivery, attempt_count: 1.5 }] },
    { data: [{ ...failedDelivery, error_code: "database-secret" }] },
    { data: [{ ...failedDelivery, error_code: null }] },
    {
      data: [
        {
          ...failedDelivery,
          status: "delivered",
          error_code: "timeout",
        },
      ],
    },
    { data: [{ ...failedDelivery, status: "pending" }] },
    { data: [{ ...failedDelivery, occurred_at: "2026-02-30T00:00:00Z" }] },
  ])("rejects malformed or inconsistent responses %#", (override) => {
    expect(() =>
      parseGatewayCliObservabilityDeliveriesResponse(
        validResponse(override),
        query(),
      ),
    ).toThrow("Invalid observability deliveries response");
  });

  it("rejects oversized, sparse, proxied, and accessor-backed data", () => {
    const sparse = new Array(2);
    const accessor = Object.defineProperty({}, "object", {
      get: () => "observability_delivery_history",
    });

    for (const input of [
      validResponse({ data: new Array(3).fill(failedDelivery) }),
      validResponse({ data: sparse }),
      validResponse({ data: new Proxy([], {}) }),
      accessor,
    ]) {
      expect(() =>
        parseGatewayCliObservabilityDeliveriesResponse(input, query()),
      ).toThrow("Invalid observability deliveries response");
    }
  });
});
