import { describe, expect, it } from "vitest";

import {
  buildGatewayCliObservabilityDestinationsPath,
  parseGatewayCliObservabilityDestinationsResponse,
} from "./gateway-cli-observability-destinations";

const destination = {
  api_key_hashes: ["private-api-key-hash"],
  config: {
    endpoint: "https://private.example/v1/logs",
    headers: { Authorization: "****" },
    signing_secret: "****",
  },
  created_at: "2026-09-25T00:00:00.000Z",
  enabled: true,
  filter_rules: {
    generation_id: "gen_private",
    model: "private/model",
  },
  id: "destination-1",
  last_delivery_at: "2026-09-25T00:01:00.000Z",
  last_delivery_error_code: "timeout",
  last_delivery_status: "failed",
  name: "Production OTLP",
  privacy_mode: true,
  sampling_rate: 0.25,
  type: "otel-collector",
  updated_at: "2026-09-25T00:02:00.000Z",
  user_id: "user-private",
  workspace_id: "workspace-private",
} as const;

const expectedDestination = {
  created_at: destination.created_at,
  enabled: destination.enabled,
  id: destination.id,
  last_delivery_at: destination.last_delivery_at,
  last_delivery_error_code: destination.last_delivery_error_code,
  last_delivery_status: destination.last_delivery_status,
  name: destination.name,
  privacy_mode: destination.privacy_mode,
  sampling_rate: destination.sampling_rate,
  type: destination.type,
  updated_at: destination.updated_at,
};

function response(overrides: Record<string, unknown> = {}) {
  return {
    data: [destination],
    has_more: false,
    limit: 50,
    offset: 0,
    total_count: 1,
    ...overrides,
  };
}

describe("buildGatewayCliObservabilityDestinationsPath", () => {
  it("requests a fixed conservative first page", () => {
    expect(buildGatewayCliObservabilityDestinationsPath()).toBe(
      "/observability/destinations?limit=50&offset=0",
    );
  });
});

describe("parseGatewayCliObservabilityDestinationsResponse", () => {
  it("returns a frozen allowlisted operational projection", () => {
    const result = parseGatewayCliObservabilityDestinationsResponse({
      ...response(),
      account_id: "account-private",
      raw_error: "private failure",
      unknown_envelope: "private",
    });

    expect(result).toEqual({
      data: [expectedDestination],
      has_more: false,
      limit: 50,
      offset: 0,
      total_count: 1,
    });
    expect(Object.isFrozen(result)).toBe(true);
    expect(Object.isFrozen(result.data)).toBe(true);
    expect(Object.isFrozen(result.data[0])).toBe(true);
    expect(JSON.stringify(result)).not.toMatch(
      /account|api_key|config|endpoint|filter_rules|generation|header|model|payload|raw_error|secret|unknown|user|url|workspace/,
    );
  });

  it("accepts safe nullable metadata and valid destination types", () => {
    for (const type of [
      "arize",
      "braintrust",
      "clickhouse",
      "datadog",
      "grafana",
      "langfuse",
      "langsmith",
      "newrelic",
      "opik",
      "otel-collector",
      "posthog",
      "ramp",
      "s3",
      "sentry",
      "snowflake",
      "weave",
      "webhook",
    ] as const) {
      const result = parseGatewayCliObservabilityDestinationsResponse(
        response({
          data: [
            {
              ...destination,
              last_delivery_at: null,
              last_delivery_error_code: null,
              last_delivery_status: null,
              name: null,
              sampling_rate: 1,
              type,
            },
          ],
        }),
      );
      expect(result.data[0]).toMatchObject({ name: null, type });
    }
  });

  it("accepts delivered and failed delivery health combinations", () => {
    expect(
      parseGatewayCliObservabilityDestinationsResponse(
        response({
          data: [
            {
              ...destination,
              last_delivery_error_code: null,
              last_delivery_status: "delivered",
            },
          ],
        }),
      ).data[0],
    ).toMatchObject({
      last_delivery_error_code: null,
      last_delivery_status: "delivered",
    });

    for (const code of ["network", "rejected", "timeout", "unknown"] as const) {
      expect(
        parseGatewayCliObservabilityDestinationsResponse(
          response({
            data: [{ ...destination, last_delivery_error_code: code }],
          }),
        ).data[0].last_delivery_error_code,
      ).toBe(code);
    }
  });

  it("enforces first-page pagination and consistency", () => {
    const second = { ...destination, id: "destination-2" };
    const result = parseGatewayCliObservabilityDestinationsResponse(
      response({ data: [destination, second], has_more: true, total_count: 3 }),
    );
    expect(result).toMatchObject({ has_more: true, total_count: 3 });

    for (const input of [
      response({ limit: 51 }),
      response({ offset: 1 }),
      response({ total_count: 0 }),
      response({ total_count: 2, has_more: false }),
      response({ total_count: 1, has_more: true }),
      response({ total_count: -1 }),
      response({ total_count: 1.5 }),
    ]) {
      expect(() =>
        parseGatewayCliObservabilityDestinationsResponse(input),
      ).toThrow("Invalid observability-destinations response");
    }
  });

  it("rejects malformed, invalid, and oversized operational values", () => {
    for (const data of [
      [{ ...destination, id: "bad id" }],
      [{ ...destination, name: "n".repeat(201) }],
      [{ ...destination, name: "bad\nname" }],
      [{ ...destination, type: "custom" }],
      [{ ...destination, enabled: 1 }],
      [{ ...destination, privacy_mode: "true" }],
      [{ ...destination, sampling_rate: -0.1 }],
      [{ ...destination, sampling_rate: 1.1 }],
      [{ ...destination, sampling_rate: Number.NaN }],
      [{ ...destination, created_at: "not-a-date" }],
      [{ ...destination, updated_at: "2026-02-31T00:00:00Z" }],
      [{ ...destination, last_delivery_status: "pending" }],
      [{ ...destination, last_delivery_error_code: "raw failure" }],
      [
        {
          ...destination,
          last_delivery_error_code: "timeout",
          last_delivery_status: "delivered",
        },
      ],
      [
        {
          ...destination,
          last_delivery_error_code: "timeout",
          last_delivery_status: null,
        },
      ],
      [
        {
          ...destination,
          last_delivery_at: destination.last_delivery_at,
          last_delivery_error_code: null,
          last_delivery_status: null,
        },
      ],
    ]) {
      expect(() =>
        parseGatewayCliObservabilityDestinationsResponse(response({ data })),
      ).toThrow("Invalid observability-destinations response");
    }

    expect(() =>
      parseGatewayCliObservabilityDestinationsResponse(
        response({
          data: new Array(51).fill(destination),
          has_more: true,
          total_count: 51,
        }),
      ),
    ).toThrow("Invalid observability-destinations response");
  });

  it("rejects sparse arrays, non-plain objects, and missing fields", () => {
    for (const input of [
      response({ data: new Array(1) }),
      response({ data: [Object.create(destination)] }),
      response({ data: [{ ...destination, id: undefined }] }),
      Object.create(response()),
      null,
    ]) {
      expect(() =>
        parseGatewayCliObservabilityDestinationsResponse(input),
      ).toThrow("Invalid observability-destinations response");
    }
  });

  it("rejects accessors without executing them", () => {
    let reads = 0;
    const hostile = { ...destination };
    Object.defineProperty(hostile, "payload", {
      enumerable: true,
      get() {
        reads += 1;
        return "private";
      },
    });

    expect(() =>
      parseGatewayCliObservabilityDestinationsResponse(
        response({ data: [hostile] }),
      ),
    ).toThrow("Invalid observability-destinations response");
    expect(reads).toBe(0);
  });

  it("rejects proxies without invoking traps", () => {
    let trapCalls = 0;
    const hostile = new Proxy(destination, {
      ownKeys() {
        trapCalls += 1;
        return Reflect.ownKeys(destination);
      },
    });

    expect(() =>
      parseGatewayCliObservabilityDestinationsResponse(
        response({ data: [hostile] }),
      ),
    ).toThrow("Invalid observability-destinations response");
    expect(trapCalls).toBe(0);
  });
});
