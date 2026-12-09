import { describe, expect, it } from "vitest";

import {
  buildGatewayCliStatusPath,
  parseGatewayCliStatusResponse,
} from "./gateway-cli-status";

function validResponse() {
  return {
    generated_at: "2026-09-25T00:00:00.000Z",
    incidents: [
      {
        body: "Provider requests are recovering.",
        provider: "openai",
        resolvedAt: null,
        severity: "degraded",
        source: "manual",
        startedAt: "2026-09-24T23:30:00.000Z",
        title: "Elevated error rate",
        internal_notes: "do not expose",
      },
    ],
    links: {
      rss: "https://gateway.example/api/status/rss",
      self: "https://gateway.example/api/status",
      status_page: "https://gateway.example/status",
      admin: "https://private.example/admin",
    },
    object: "status",
    providers: [
      {
        avgLatencyMs: 842,
        errorRate: 0.25,
        lastSeenAt: "2026-09-24T23:59:00.000Z",
        provider: "openai",
        requests: 42,
        status: "degraded",
        totalTokens: 99_999,
        credentials: "secret",
      },
    ],
    summary: {
      avgLatencyMs: 842,
      completedDayRequests: 42,
      errorRate: 0.25,
      systemStatus: "degraded",
      totalProviders: 1,
      internal: "omit",
    },
    version: "v1",
    database: "private-host",
    arbitrary: { secret: true },
  };
}

describe("gateway CLI status", () => {
  it("builds the public status path without a /v1 prefix", () => {
    expect(buildGatewayCliStatusPath()).toBe("/api/status");
  });

  it("returns only a deeply frozen allowlisted public projection", () => {
    const result = parseGatewayCliStatusResponse(validResponse());

    expect(result).toEqual({
      generated_at: "2026-09-25T00:00:00.000Z",
      incidents: [
        {
          body: "Provider requests are recovering.",
          provider: "openai",
          resolvedAt: null,
          severity: "degraded",
          source: "manual",
          startedAt: "2026-09-24T23:30:00.000Z",
          title: "Elevated error rate",
        },
      ],
      links: {
        rss: "https://gateway.example/api/status/rss",
        self: "https://gateway.example/api/status",
        status_page: "https://gateway.example/status",
      },
      object: "status",
      providers: [
        {
          avgLatencyMs: 842,
          errorRate: 0.25,
          lastSeenAt: "2026-09-24T23:59:00.000Z",
          provider: "openai",
          requests: 42,
          status: "degraded",
        },
      ],
      summary: {
        avgLatencyMs: 842,
        completedDayRequests: 42,
        errorRate: 0.25,
        systemStatus: "degraded",
        totalProviders: 1,
      },
      version: "v1",
    });
    expect(Object.isFrozen(result)).toBe(true);
    expect(Object.isFrozen(result.incidents)).toBe(true);
    expect(Object.isFrozen(result.incidents[0])).toBe(true);
    expect(Object.isFrozen(result.links)).toBe(true);
    expect(Object.isFrozen(result.providers)).toBe(true);
    expect(Object.isFrozen(result.providers[0])).toBe(true);
    expect(Object.isFrozen(result.summary)).toBe(true);
    expect(JSON.stringify(result)).not.toMatch(
      /internal_notes|admin|totalTokens|credentials|database|arbitrary|secret|private/,
    );
  });

  it("accepts empty collections and nullable public values", () => {
    const input = validResponse();
    input.incidents = [];
    input.providers = [];
    (input.summary as { avgLatencyMs: number | null }).avgLatencyMs = null;
    input.summary.completedDayRequests = 0;
    input.summary.errorRate = 0;
    input.summary.systemStatus = "ready";
    input.summary.totalProviders = 0;

    expect(parseGatewayCliStatusResponse(input)).toMatchObject({
      incidents: [],
      providers: [],
      summary: {
        avgLatencyMs: null,
        completedDayRequests: 0,
        errorRate: 0,
        systemStatus: "ready",
        totalProviders: 0,
      },
    });
  });

  it.each(["healthy", "degraded", "slow", "ready"] as const)(
    "accepts the %s public status severity",
    (status) => {
      const input = validResponse();
      input.summary.systemStatus = status;
      input.providers[0]!.status = status;
      input.incidents[0]!.severity = status;
      expect(parseGatewayCliStatusResponse(input).summary.systemStatus).toBe(
        status,
      );
    },
  );

  it("rejects oversized and sparse arrays", () => {
    const providers = validResponse();
    providers.providers = new Array(1_001).fill(providers.providers[0]);
    expect(() => parseGatewayCliStatusResponse(providers)).toThrow(
      "Invalid status response",
    );

    const incidents = validResponse();
    incidents.incidents = new Array(101).fill(incidents.incidents[0]);
    expect(() => parseGatewayCliStatusResponse(incidents)).toThrow(
      "Invalid status response",
    );

    for (const field of ["providers", "incidents"] as const) {
      const sparse = validResponse();
      Reflect.set(sparse, field, new Array(1));
      expect(() => parseGatewayCliStatusResponse(sparse)).toThrow(
        "Invalid status response",
      );
    }
  });

  it("rejects proxies at every structured boundary", () => {
    expect(() =>
      parseGatewayCliStatusResponse(new Proxy(validResponse(), {})),
    ).toThrow("Invalid status response");

    for (const field of [
      "incidents",
      "links",
      "providers",
      "summary",
    ] as const) {
      const input = validResponse();
      Reflect.set(input, field, new Proxy(input[field], {}));
      expect(() => parseGatewayCliStatusResponse(input)).toThrow(
        "Invalid status response",
      );
    }

    for (const field of ["incidents", "providers"] as const) {
      const input = validResponse();
      input[field][0] = new Proxy(input[field][0]!, {});
      expect(() => parseGatewayCliStatusResponse(input)).toThrow(
        "Invalid status response",
      );
    }
  });

  it("rejects accessors without invoking them", () => {
    for (const location of [
      "envelope",
      "summary",
      "links",
      "provider",
      "incident",
    ] as const) {
      const input = validResponse();
      const target =
        location === "envelope"
          ? input
          : location === "summary"
            ? input.summary
            : location === "links"
              ? input.links
              : location === "provider"
                ? input.providers[0]!
                : input.incidents[0]!;
      let reads = 0;
      Object.defineProperty(target, "hostile", {
        enumerable: true,
        get() {
          reads += 1;
          return "secret";
        },
      });

      expect(() => parseGatewayCliStatusResponse(input)).toThrow(
        "Invalid status response",
      );
      expect(reads).toBe(0);
    }
  });

  it("rejects symbol accessors without invoking them", () => {
    const input = validResponse();
    let reads = 0;
    Object.defineProperty(input.providers[0]!, Symbol("hostile"), {
      get() {
        reads += 1;
        return "secret";
      },
    });

    expect(() => parseGatewayCliStatusResponse(input)).toThrow(
      "Invalid status response",
    );
    expect(reads).toBe(0);
  });

  it.each([
    ["object", "list"],
    ["version", "v2"],
    ["generated_at", "2026-02-30T00:00:00Z"],
  ])("rejects invalid top-level %s", (field, value) => {
    const input = validResponse();
    Reflect.set(input, field, value);
    expect(() => parseGatewayCliStatusResponse(input)).toThrowError(
      new TypeError("Invalid status response"),
    );
  });

  it("bounds all projected text and validates URLs", () => {
    for (const mutate of [
      (input: ReturnType<typeof validResponse>) => {
        input.providers[0]!.provider = "x".repeat(513);
      },
      (input: ReturnType<typeof validResponse>) => {
        input.incidents[0]!.body = "x".repeat(4_097);
      },
      (input: ReturnType<typeof validResponse>) => {
        input.incidents[0]!.title = "";
      },
      (input: ReturnType<typeof validResponse>) => {
        input.links.self = "file:///private/status";
      },
      (input: ReturnType<typeof validResponse>) => {
        input.links.rss = `https://user:password@gateway.example/status`;
      },
    ]) {
      const input = validResponse();
      mutate(input);
      expect(() => parseGatewayCliStatusResponse(input)).toThrow(
        "Invalid status response",
      );
    }
  });

  it("validates finite ranges, integers, enums, and timestamps", () => {
    for (const mutate of [
      (input: ReturnType<typeof validResponse>) => {
        input.summary.errorRate = 1.01;
      },
      (input: ReturnType<typeof validResponse>) => {
        input.summary.completedDayRequests = 1.5;
      },
      (input: ReturnType<typeof validResponse>) => {
        input.providers[0]!.avgLatencyMs = Number.POSITIVE_INFINITY;
      },
      (input: ReturnType<typeof validResponse>) => {
        input.providers[0]!.requests = -1;
      },
      (input: ReturnType<typeof validResponse>) => {
        input.providers[0]!.lastSeenAt = "not-a-date";
      },
      (input: ReturnType<typeof validResponse>) => {
        input.incidents[0]!.source = "private";
      },
      (input: ReturnType<typeof validResponse>) => {
        input.incidents[0]!.startedAt = "2026-09-31T00:00:00Z";
      },
    ]) {
      const input = validResponse();
      mutate(input);
      expect(() => parseGatewayCliStatusResponse(input)).toThrow(
        "Invalid status response",
      );
    }
  });
});
