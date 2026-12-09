import { describe, expect, it } from "vitest";

import {
  buildGatewayCliObservabilityTogglePath,
  buildGatewayCliObservabilityToggleRequestInit,
  parseGatewayCliObservabilityToggleArguments,
  parseGatewayCliObservabilityToggleResponse,
} from "./gateway-cli-observability-toggle";

const id = "0199aabc-def0-7123-8abc-0123456789ab";

describe("gateway CLI observability toggle arguments", () => {
  it.each([
    ["true", true],
    ["false", false],
  ] as const)("parses the fixed argument order for %s", (token, enabled) => {
    const result = parseGatewayCliObservabilityToggleArguments([
      "--id",
      id,
      "--enabled",
      token,
    ]);
    expect(result).toEqual({ enabled, id });
    expect(Object.isFrozen(result)).toBe(true);
  });

  it.each([
    [[]],
    [["--id", id]],
    [["--enabled", "true", "--id", id]],
    [["--id", id, "--enabled", "TRUE"]],
    [["--id", "not-a-uuid", "--enabled", "true"]],
    [["--id", id, "--enabled", "true", "--extra"]],
  ] as const)("rejects malformed arguments", (tokens) => {
    expect(() => parseGatewayCliObservabilityToggleArguments(tokens)).toThrow(
      "Invalid observability-toggle arguments.",
    );
  });

  it("rejects sparse, decorated, accessor, and proxied token arrays", () => {
    const sparse = new Array(4) as string[];
    const decorated = ["--id", id, "--enabled", "true"];
    Object.defineProperty(decorated, "extra", { value: "private" });
    const accessor = ["--id", id, "--enabled", "true"];
    let reads = 0;
    Object.defineProperty(accessor, "1", {
      get() {
        reads += 1;
        return id;
      },
    });

    for (const tokens of [sparse, decorated, accessor]) {
      expect(() => parseGatewayCliObservabilityToggleArguments(tokens)).toThrow(
        "Invalid observability-toggle arguments.",
      );
    }
    expect(reads).toBe(0);
    expect(() =>
      parseGatewayCliObservabilityToggleArguments(
        new Proxy(["--id", id, "--enabled", "true"], {}),
      ),
    ).toThrow("Invalid observability-toggle arguments.");
  });
});

describe("gateway CLI observability toggle request", () => {
  const arguments_ = Object.freeze({ enabled: false, id });

  it("builds the bounded destination path and PATCH request", () => {
    expect(buildGatewayCliObservabilityTogglePath(arguments_)).toBe(
      `/observability/destinations/${encodeURIComponent(id)}`,
    );
    const init = buildGatewayCliObservabilityToggleRequestInit(arguments_);
    expect(init).toEqual({
      body: '{"enabled":false}',
      headers: { "content-type": "application/json" },
      method: "PATCH",
    });
    expect(Object.isFrozen(init)).toBe(true);
    expect(Object.isFrozen(init.headers)).toBe(true);
  });

  it("rejects malformed, accessor, and proxied request inputs", () => {
    let reads = 0;
    const accessor = { id } as { enabled?: boolean; id: string };
    Object.defineProperty(accessor, "enabled", {
      get() {
        reads += 1;
        return true;
      },
    });
    const candidates: unknown[] = [
      { enabled: "true", id },
      { enabled: true, id: "bad" },
      { enabled: true, extra: "private", id },
      Object.create({ enabled: true, id }),
      accessor,
      new Proxy({ enabled: true, id }, {}),
    ];

    for (const candidate of candidates) {
      expect(() =>
        buildGatewayCliObservabilityToggleRequestInit(
          candidate as typeof arguments_,
        ),
      ).toThrow("Invalid observability-toggle arguments.");
    }
    expect(reads).toBe(0);
  });
});

describe("parseGatewayCliObservabilityToggleResponse", () => {
  it("returns a frozen minimal receipt without sensitive destination data", () => {
    const result = parseGatewayCliObservabilityToggleResponse({
      data: {
        config: {
          endpoint: "https://private.example/v1/logs",
          headers: { Authorization: "private-secret" },
        },
        enabled: true,
        filter_rules: { generation_id: "gen_private", model: "private/model" },
        id,
        raw_error: "private failure",
      },
    });

    expect(result).toEqual({
      enabled: true,
      id,
      object: "observability_destination_update",
    });
    expect(Object.isFrozen(result)).toBe(true);
    expect(JSON.stringify(result)).not.toMatch(
      /config|endpoint|generation|header|model|raw_error|secret|url/,
    );
  });

  it.each([
    null,
    {},
    { data: null },
    { data: { enabled: "true", id } },
    { data: { enabled: true, id: "not-a-uuid" } },
    { data: { enabled: true, id, value: Number.NaN } },
    { data: { enabled: true, id, value: undefined } },
  ])("rejects malformed responses", (response) => {
    expect(() => parseGatewayCliObservabilityToggleResponse(response)).toThrow(
      "Invalid observability-toggle response.",
    );
  });

  it("rejects accessors and proxies without invoking them", () => {
    let reads = 0;
    const destination = { enabled: true, id };
    Object.defineProperty(destination, "config", {
      enumerable: true,
      get() {
        reads += 1;
        return { secret: "private" };
      },
    });
    expect(() =>
      parseGatewayCliObservabilityToggleResponse({ data: destination }),
    ).toThrow("Invalid observability-toggle response.");
    expect(reads).toBe(0);

    let traps = 0;
    const proxy = new Proxy(
      { enabled: true, id },
      {
        ownKeys(target) {
          traps += 1;
          return Reflect.ownKeys(target);
        },
      },
    );
    expect(() =>
      parseGatewayCliObservabilityToggleResponse({ data: proxy }),
    ).toThrow("Invalid observability-toggle response.");
    expect(traps).toBe(0);
  });
});
