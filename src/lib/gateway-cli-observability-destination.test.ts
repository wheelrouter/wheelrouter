import { describe, expect, it } from "vitest";

import {
  GatewayCliObservabilityDestinationArgumentsError,
  GatewayCliObservabilityDestinationResponseError,
  buildGatewayCliObservabilityDestinationPath,
  parseGatewayCliObservabilityDestinationArguments,
  parseGatewayCliObservabilityDestinationResponse,
} from "./gateway-cli-observability-destination";

const id = "123e4567-e89b-42d3-a456-426614174000";
const destination = {
  api_key_hashes: ["private-hash"],
  config: {
    endpoint: "https://private.example/v1/logs",
    headers: { Authorization: "secret" },
  },
  created_at: "2026-09-25T00:00:00.000Z",
  enabled: true,
  filter_rules: { generation_id: "gen_private", model: "private/model" },
  id,
  last_delivery_at: "2026-09-25T00:01:00.000Z",
  last_delivery_error_code: "timeout",
  last_delivery_status: "failed",
  name: "Production OTLP",
  payload: { prompt: "private" },
  privacy_mode: true,
  raw_error: "private upstream failure",
  sampling_rate: 0.25,
  secret: "private",
  type: "otel-collector",
  updated_at: "2026-09-25T00:02:00.000Z",
  unknown: "private",
  url: "https://private.example",
} as const;

describe("gateway CLI observability destination arguments", () => {
  it("accepts exactly one UUID id and builds its encoded detail path", () => {
    const parsed = parseGatewayCliObservabilityDestinationArguments([
      "--id",
      id,
    ]);

    expect(parsed).toEqual({ id });
    expect(Object.isFrozen(parsed)).toBe(true);
    expect(buildGatewayCliObservabilityDestinationPath(parsed)).toBe(
      `/observability/destinations/${encodeURIComponent(id)}`,
    );
  });

  it.each([
    [],
    ["--id"],
    ["--id", ""],
    ["--id", "destination-1"],
    ["--id", "123e4567-e89b-02d3-a456-426614174000"],
    ["--destination", id],
    ["--id", id, "--id", id],
  ].map((tokens) => [tokens] as const))("rejects malformed, unknown, or duplicate arguments %#", (tokens) => {
    expect(() =>
      parseGatewayCliObservabilityDestinationArguments(tokens),
    ).toThrow(GatewayCliObservabilityDestinationArgumentsError);
  });

  it("rejects hostile argument arrays and path objects without traps", () => {
    let trapCalls = 0;
    const proxied = new Proxy(["--id", id], {
      ownKeys() {
        trapCalls += 1;
        return [];
      },
    });
    expect(() =>
      parseGatewayCliObservabilityDestinationArguments(proxied),
    ).toThrow(GatewayCliObservabilityDestinationArgumentsError);
    expect(trapCalls).toBe(0);

    let getterCalls = 0;
    const hostile = ["--id", id];
    Object.defineProperty(hostile, "1", {
      get() {
        getterCalls += 1;
        return id;
      },
    });
    expect(() =>
      parseGatewayCliObservabilityDestinationArguments(hostile),
    ).toThrow(GatewayCliObservabilityDestinationArgumentsError);
    expect(getterCalls).toBe(0);

    expect(() =>
      buildGatewayCliObservabilityDestinationPath(
        new Proxy({ id }, {}) as { id: string },
      ),
    ).toThrow(GatewayCliObservabilityDestinationArgumentsError);
    expect(() =>
      buildGatewayCliObservabilityDestinationPath({ id, extra: true } as {
        id: string;
      }),
    ).toThrow(GatewayCliObservabilityDestinationArgumentsError);
  });
});

describe("gateway CLI observability destination response", () => {
  it("returns only a frozen allowlisted operational projection", () => {
    const parsed = parseGatewayCliObservabilityDestinationResponse({
      data: destination,
      unknown_envelope: "private",
    });

    expect(parsed).toEqual({
      data: {
        created_at: destination.created_at,
        enabled: destination.enabled,
        id,
        last_delivery_at: destination.last_delivery_at,
        last_delivery_error_code: destination.last_delivery_error_code,
        last_delivery_status: destination.last_delivery_status,
        name: destination.name,
        privacy_mode: destination.privacy_mode,
        sampling_rate: destination.sampling_rate,
        type: destination.type,
        updated_at: destination.updated_at,
      },
    });
    expect(Object.isFrozen(parsed)).toBe(true);
    expect(Object.isFrozen(parsed.data)).toBe(true);
    expect(JSON.stringify(parsed)).not.toMatch(
      /api_key|config|endpoint|filter_rules|generation|header|model|payload|raw_error|secret|unknown|url|private/,
    );
  });

  it("accepts nullable health fields and all supported destination types", () => {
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
      expect(
        parseGatewayCliObservabilityDestinationResponse({
          data: {
            ...destination,
            last_delivery_at: null,
            last_delivery_error_code: null,
            last_delivery_status: null,
            name: null,
            sampling_rate: 1,
            type,
          },
        }).data,
      ).toMatchObject({ name: null, type });
    }
  });

  it("rejects malformed fields and inconsistent health state", () => {
    for (const data of [
      { ...destination, id: "destination-1" },
      { ...destination, name: "bad\nname" },
      { ...destination, name: "x".repeat(201) },
      { ...destination, type: "custom" },
      { ...destination, enabled: 1 },
      { ...destination, privacy_mode: "true" },
      { ...destination, sampling_rate: -0.1 },
      { ...destination, sampling_rate: 1.1 },
      { ...destination, sampling_rate: Number.NaN },
      { ...destination, created_at: "not-a-date" },
      { ...destination, updated_at: "2026-02-31T00:00:00Z" },
      { ...destination, last_delivery_status: "pending" },
      { ...destination, last_delivery_error_code: "private failure" },
      {
        ...destination,
        last_delivery_error_code: "timeout",
        last_delivery_status: "delivered",
      },
      {
        ...destination,
        last_delivery_error_code: "timeout",
        last_delivery_status: null,
      },
      {
        ...destination,
        last_delivery_at: destination.last_delivery_at,
        last_delivery_error_code: null,
        last_delivery_status: null,
      },
    ]) {
      expect(() =>
        parseGatewayCliObservabilityDestinationResponse({ data }),
      ).toThrow(GatewayCliObservabilityDestinationResponseError);
    }
  });

  it("rejects missing fields, non-plain objects, accessors, and proxies", () => {
    expect(() =>
      parseGatewayCliObservabilityDestinationResponse({
        data: Object.fromEntries(
          Object.entries(destination).filter(([key]) => key !== "enabled"),
        ),
      }),
    ).toThrow(GatewayCliObservabilityDestinationResponseError);
    expect(() =>
      parseGatewayCliObservabilityDestinationResponse({
        data: Object.create(destination),
      }),
    ).toThrow(GatewayCliObservabilityDestinationResponseError);

    let getterCalls = 0;
    const accessor = { ...destination };
    Object.defineProperty(accessor, "unknown", {
      enumerable: true,
      get() {
        getterCalls += 1;
        return "private";
      },
    });
    expect(() =>
      parseGatewayCliObservabilityDestinationResponse({ data: accessor }),
    ).toThrow(GatewayCliObservabilityDestinationResponseError);
    expect(getterCalls).toBe(0);

    let trapCalls = 0;
    const proxied = new Proxy(destination, {
      ownKeys() {
        trapCalls += 1;
        return Reflect.ownKeys(destination);
      },
    });
    expect(() =>
      parseGatewayCliObservabilityDestinationResponse({ data: proxied }),
    ).toThrow(GatewayCliObservabilityDestinationResponseError);
    expect(trapCalls).toBe(0);
  });

  it("rejects hostile nested unknown data instead of traversing it", () => {
    let getterCalls = 0;
    const privateConfig = Object.defineProperty({}, "secret", {
      enumerable: true,
      get() {
        getterCalls += 1;
        return "private";
      },
    });
    expect(() =>
      parseGatewayCliObservabilityDestinationResponse({
        data: { ...destination, config: privateConfig },
      }),
    ).toThrow(GatewayCliObservabilityDestinationResponseError);
    expect(getterCalls).toBe(0);
  });
});
