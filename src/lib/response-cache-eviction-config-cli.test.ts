import { spawnSync } from "node:child_process";
import { join, resolve } from "node:path";

import { describe, expect, it } from "vitest";

const root = resolve(import.meta.dirname, "../..");
const script = join(root, "scripts/check-response-cache-eviction-config.ts");
const tsx = join(root, "node_modules/tsx/dist/cli.mjs");
const sentinelSecret = "sentinel-response-cache-secret-1234567890";

describe("response cache eviction readiness CLI", () => {
  it("reports a clean environment as disabled without leaking secrets", () => {
    const result = run({}, [], {
      DATABASE_URL: `postgresql://invalid:${sentinelSecret}@127.0.0.1:1/unused`,
    });

    expect(result.status).toBe(0);
    expect(readOutput(result)).toEqual({
      batch_limit: null,
      eviction_enabled: false,
      object: "response_cache_eviction_readiness",
      secret_configured: false,
      status: "disabled",
    });
    expect(result.stdout).not.toContain(sentinelSecret);
    expect(result.stderr).not.toContain(sentinelSecret);
  });

  it("fails required mode when eviction is disabled", () => {
    const result = run({}, ["--require-enabled"]);

    expect(result.status).toBe(1);
    expect(readOutput(result)).toMatchObject({
      eviction_enabled: false,
      status: "disabled",
    });
  });

  it("reports valid enabled configuration without exposing its secret", () => {
    const result = run({
      RESPONSE_CACHE_EVICTION_BATCH_LIMIT: "750",
      RESPONSE_CACHE_EVICTION_ENABLED: "true",
      RESPONSE_CACHE_EVICTION_SECRET: sentinelSecret,
    });

    expect(result.status).toBe(0);
    expect(readOutput(result)).toEqual({
      batch_limit: 750,
      eviction_enabled: true,
      object: "response_cache_eviction_readiness",
      secret_configured: true,
      status: "enabled",
    });
    expect(result.stdout).not.toContain(sentinelSecret);
    expect(result.stderr).not.toContain(sentinelSecret);
  });

  it.each([
    [
      "ambiguous enabled value",
      {
        RESPONSE_CACHE_EVICTION_ENABLED: "yes",
      },
    ],
    [
      "invalid batch limit",
      {
        RESPONSE_CACHE_EVICTION_BATCH_LIMIT: "5001",
      },
    ],
    [
      "placeholder secret",
      {
        RESPONSE_CACHE_EVICTION_SECRET:
          "replace-me-with-a-real-secret-that-is-long-enough",
      },
    ],
  ])(
    "reports %s as invalid without leaking configuration",
    (_name, overrides) => {
      const environment: NodeJS.ProcessEnv = {
        RESPONSE_CACHE_EVICTION_ENABLED: "true",
        RESPONSE_CACHE_EVICTION_SECRET: sentinelSecret,
        ...overrides,
      };
      const result = run(environment);

      expect(result.status).toBe(1);
      expect(readOutput(result)).toMatchObject({
        object: "response_cache_eviction_readiness",
        status: "invalid",
      });
      expect(result.stdout).not.toContain(sentinelSecret);
      expect(result.stderr).not.toContain(sentinelSecret);
    },
  );

  it("rejects unknown arguments with an invalid readiness result", () => {
    const result = run({}, ["--unknown"]);

    expect(result.status).toBe(1);
    expect(readOutput(result)).toMatchObject({
      object: "response_cache_eviction_readiness",
      status: "invalid",
    });
  });
});

function run(
  environment: NodeJS.ProcessEnv,
  arguments_: string[] = [],
  ambientEnvironment: NodeJS.ProcessEnv = {},
) {
  const env = Object.fromEntries(
    Object.entries(process.env).filter(
      ([name]) => !name.startsWith("RESPONSE_CACHE_EVICTION_"),
    ),
  );

  return spawnSync(process.execPath, [tsx, script, ...arguments_], {
    cwd: root,
    encoding: "utf8",
    env: { ...env, ...ambientEnvironment, ...environment },
  });
}

function readOutput(result: ReturnType<typeof run>): Record<string, unknown> {
  expect(result.error).toBeUndefined();
  expect(result.signal).toBeNull();
  expect(result.stdout.trim()).not.toBe("");
  return JSON.parse(result.stdout) as Record<string, unknown>;
}
