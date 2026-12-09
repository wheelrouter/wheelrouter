import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

function source(path: string) {
  return readFileSync(path, "utf8");
}

function between(input: string, start: string, end?: string) {
  const startIndex = input.indexOf(start);
  expect(startIndex, `missing ${start}`).toBeGreaterThanOrEqual(0);
  const endIndex = end ? input.indexOf(end, startIndex + start.length) : input.length;
  expect(endIndex, `missing ${end}`).toBeGreaterThan(startIndex);
  return input.slice(startIndex, endIndex);
}

function scopeCount(input: string) {
  return input.match(/currentUsageLedgerScope\(\)/g)?.length ?? 0;
}

describe("usage display ledger scope contract", () => {
  it("scopes cost history and public app profile reads", () => {
    // Both cost-history queries share the same scoped filter array.
    expect(scopeCount(source("src/lib/cost-simulator.server.ts"))).toBe(1);
    expect(
      scopeCount(
        between(
          source("src/lib/apps.server.ts"),
          "export async function getPublicDeveloperAppProfile",
          "function parseDeveloperAppInput",
        ),
      ),
    ).toBe(2);
    expect(scopeCount(source("src/lib/response-cache.server.ts"))).toBe(2);
  });

  it("scopes every production model-insight aggregate", () => {
    expect(
      scopeCount(
        between(
          source("src/lib/public-model-insights.server.ts"),
          "const productionQueries",
        ),
      ),
    ).toBe(4);
  });

  it("scopes public ranking, app attribution, and dataset aggregates", () => {
    const usage = source("src/lib/usage.server.ts");
    expect(
      scopeCount(
        between(
          usage,
          "async function getProviderOperationalSignalsForWindow",
          "export const PROVIDER_PERFORMANCE_MIN_SAMPLES",
        ),
      ),
    ).toBe(1);
    expect(
      scopeCount(
        between(
          usage,
          "export async function listPublicProviderStatus",
          "export async function listPublicProviderIncidents",
        ),
      ),
    ).toBe(1);
    expect(
      scopeCount(
        between(
          usage,
          "export async function listPublicModelRankings",
          "function isBetterPublicRouteDimension",
        ),
      ),
    ).toBe(7);

    expect(scopeCount(source("src/lib/datasets-api.server.ts"))).toBe(5);
  });

  it("scopes both daily and monthly user quota reads", () => {
    expect(
      scopeCount(
        between(
          source("src/lib/usage.server.ts"),
          "export async function getUsageQuotaForUser",
          "export async function getApiKeyRateLimit",
        ),
      ),
    ).toBe(2);
  });
});
