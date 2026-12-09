import { describe, expect, it } from "vitest";

import { readResponseCacheEvictionConfig } from "./response-cache-eviction-config";

const secret = "response-cache-eviction-secret-1234567890";

function enabled(overrides: NodeJS.ProcessEnv = {}): NodeJS.ProcessEnv {
  return {
    RESPONSE_CACHE_EVICTION_ENABLED: "true",
    RESPONSE_CACHE_EVICTION_SECRET: secret,
    ...overrides,
  };
}

describe("response cache eviction configuration", () => {
  it("is disabled by default and when explicitly false", () => {
    expect(readResponseCacheEvictionConfig({})).toEqual({ enabled: false });
    expect(
      readResponseCacheEvictionConfig({
        RESPONSE_CACHE_EVICTION_ENABLED: " FALSE ",
      }),
    ).toEqual({ enabled: false });
  });

  it.each(["yes", "1", "on", "false-ish"])(
    "rejects ambiguous enablement %s",
    (value) => {
      expect(() =>
        readResponseCacheEvictionConfig({
          RESPONSE_CACHE_EVICTION_ENABLED: value,
        }),
      ).toThrow("must be true or false");
    },
  );

  it.each([
    "",
    "short",
    "replace-me-with-a-real-secret-that-is-long-enough",
    "placeholder-secret-that-is-definitely-long-enough",
    "example-response-cache-secret-that-is-long-enough",
  ])("rejects unsafe eviction secret %j", (value) => {
    expect(() =>
      readResponseCacheEvictionConfig(
        enabled({
          RESPONSE_CACHE_EVICTION_SECRET: value,
        }),
      ),
    ).toThrow("non-placeholder secret");
  });

  it("uses the default batch limit and trims a valid secret", () => {
    expect(
      readResponseCacheEvictionConfig(
        enabled({
          RESPONSE_CACHE_EVICTION_SECRET: `  ${secret}  `,
        }),
      ),
    ).toEqual({
      batchLimit: 500,
      enabled: true,
      secret,
    });
  });

  it.each([
    ["1", 1],
    ["5000", 5_000],
    [" 250 ", 250],
  ])("accepts bounded integer batch limit %s", (value, expected) => {
    expect(
      readResponseCacheEvictionConfig(
        enabled({
          RESPONSE_CACHE_EVICTION_BATCH_LIMIT: value,
        }),
      ),
    ).toMatchObject({ batchLimit: expected });
  });

  it.each(["0", "5001", "1.5", "-1", "+1", "1e3", "not-a-number"])(
    "rejects unsafe batch limit %s",
    (value) => {
      expect(() =>
        readResponseCacheEvictionConfig(
          enabled({
            RESPONSE_CACHE_EVICTION_BATCH_LIMIT: value,
          }),
        ),
      ).toThrow("RESPONSE_CACHE_EVICTION_BATCH_LIMIT");
    },
  );
});
