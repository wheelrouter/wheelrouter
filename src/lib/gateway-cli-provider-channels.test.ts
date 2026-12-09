import { describe, expect, it } from "vitest";

import { parseGatewayCliProviderChannelsResponse } from "./gateway-cli-provider-channels";

const channel = {
  base_url: "https://private-upstream.example/v1",
  created_at: "2026-09-24T00:00:00.000Z",
  data_policy: "zero-data-retention",
  failure_count: 3,
  features: {
    streaming: true,
    structured_outputs: true,
    tools: true,
  },
  id: "channel_openai_primary",
  key_configured: true,
  last_error_code: "provider_request_failed",
  last_healthy_at: "2026-09-24T00:00:00.000Z",
  name: "OpenAI primary",
  next_recovery_probe_at: "2026-09-24T00:01:00.000Z",
  priority: 10,
  provider: "openai",
  recovery_probe_due: true,
  regions: ["us-east"],
  routing_group: "default",
  status: "degraded",
  supported_models: ["openai/gpt-5"],
  updated_at: "2026-09-24T00:00:30.000Z",
  weight: 100,
} as const;

const expectedChannel = {
  created_at: channel.created_at,
  data_policy: channel.data_policy,
  failure_count: channel.failure_count,
  features: channel.features,
  id: channel.id,
  key_configured: channel.key_configured,
  last_error_code: channel.last_error_code,
  last_healthy_at: channel.last_healthy_at,
  name: channel.name,
  next_recovery_probe_at: channel.next_recovery_probe_at,
  priority: channel.priority,
  provider: channel.provider,
  recovery_probe_due: channel.recovery_probe_due,
  regions: channel.regions,
  routing_group: channel.routing_group,
  status: channel.status,
  supported_models: channel.supported_models,
  updated_at: channel.updated_at,
  weight: channel.weight,
};

function response(overrides: Record<string, unknown> = {}) {
  return { data: [channel], object: "list", ...overrides };
}

describe("parseGatewayCliProviderChannelsResponse", () => {
  it("returns a deeply frozen allowlisted operational projection", () => {
    const result = parseGatewayCliProviderChannelsResponse({
      data: [
        {
          ...channel,
          credential_reference: "secret/provider/openai",
          raw_error: "private upstream failure",
          secret: "private-key",
          unknown: "private-metadata",
        },
      ],
      object: "list",
      private_metadata: "private-envelope",
    });

    expect(result).toEqual({ data: [expectedChannel], object: "list" });
    expect(Object.isFrozen(result)).toBe(true);
    expect(Object.isFrozen(result.data)).toBe(true);
    expect(Object.isFrozen(result.data[0])).toBe(true);
    expect(Object.isFrozen(result.data[0].features)).toBe(true);
    expect(Object.isFrozen(result.data[0].regions)).toBe(true);
    expect(Object.isFrozen(result.data[0].supported_models)).toBe(true);
    expect(JSON.stringify(result)).not.toMatch(
      /base_url|credential_reference|private|raw_error|secret|unknown/,
    );
  });

  it("accepts safe nullable health state", () => {
    const result = parseGatewayCliProviderChannelsResponse(
      response({
        data: [
          {
            ...channel,
            failure_count: 0,
            last_error_code: null,
            last_healthy_at: null,
            next_recovery_probe_at: null,
            recovery_probe_due: false,
            status: "enabled",
          },
        ],
      }),
    );

    expect(result.data[0]).toMatchObject({
      last_error_code: null,
      last_healthy_at: null,
      next_recovery_probe_at: null,
      status: "enabled",
    });
  });

  it("rejects invalid envelope, enum, numeric, and timestamp fields", () => {
    for (const input of [
      response({ object: "provider_channels" }),
      response({ data: [{ ...channel, status: "unknown" }] }),
      response({ data: [{ ...channel, data_policy: "private" }] }),
      response({ data: [{ ...channel, failure_count: 1_001 }] }),
      response({ data: [{ ...channel, priority: -1 }] }),
      response({ data: [{ ...channel, updated_at: "not-a-date" }] }),
      response({ data: [{ ...channel, last_error_code: "raw failure" }] }),
    ]) {
      expect(() => parseGatewayCliProviderChannelsResponse(input)).toThrow(
        "Invalid provider-channels response",
      );
    }
  });

  it("bounds nested arrays, items, and the top-level list", () => {
    expect(() =>
      parseGatewayCliProviderChannelsResponse(
        response({ data: [{ ...channel, regions: new Array(51).fill("us") }] }),
      ),
    ).toThrow("Invalid provider-channels response");
    expect(() =>
      parseGatewayCliProviderChannelsResponse(
        response({
          data: [
            { ...channel, supported_models: ["m".repeat(161)] },
          ],
        }),
      ),
    ).toThrow("Invalid provider-channels response");
    expect(() =>
      parseGatewayCliProviderChannelsResponse(
        response({ data: new Array(1_001).fill(channel) }),
      ),
    ).toThrow("Invalid provider-channels response");
    expect(() =>
      parseGatewayCliProviderChannelsResponse(
        response({ data: new Array(1) }),
      ),
    ).toThrow("Invalid provider-channels response");
  });

  it("rejects accessors without executing them", () => {
    let reads = 0;
    const hostile = { ...channel };
    Object.defineProperty(hostile, "raw_error", {
      enumerable: true,
      get() {
        reads += 1;
        return "private";
      },
    });

    expect(() =>
      parseGatewayCliProviderChannelsResponse(response({ data: [hostile] })),
    ).toThrow("Invalid provider-channels response");
    expect(reads).toBe(0);
  });

  it("rejects proxies without invoking traps", () => {
    let trapCalls = 0;
    const hostile = new Proxy(channel, {
      ownKeys() {
        trapCalls += 1;
        return Reflect.ownKeys(channel);
      },
    });

    expect(() =>
      parseGatewayCliProviderChannelsResponse(response({ data: [hostile] })),
    ).toThrow("Invalid provider-channels response");
    expect(trapCalls).toBe(0);
  });
});
