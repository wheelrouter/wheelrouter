import { describe, expect, it, vi } from "vitest";

import {
  createPublicModelInsightsReader,
  getPublicModelInsightsWindow,
  type PublicModelInsightsQueryPort,
} from "#/lib/public-model-insights.server";

const NOW = new Date("2026-07-17T15:24:40.000Z");

function createQueries(
  overrides: Partial<PublicModelInsightsQueryPort> = {},
): PublicModelInsightsQueryPort {
  return {
    getActivity: vi.fn(async () => null),
    getDaily: vi.fn(async () => []),
    getRankings: vi.fn(async () => []),
    getApps: vi.fn(async () => []),
    ...overrides,
  };
}

describe("getPublicModelInsightsWindow", () => {
  it("uses exactly 30 completed UTC days and excludes the current day", () => {
    const window = getPublicModelInsightsWindow(NOW);

    expect(window).toMatchObject({
      startDate: "2026-06-17",
      endDate: "2026-07-16",
      completed: true,
    });
    expect(window.start.toISOString()).toBe("2026-06-17T00:00:00.000Z");
    expect(window.endExclusive.toISOString()).toBe("2026-07-17T00:00:00.000Z");
  });
});

describe("createPublicModelInsightsReader", () => {
  it("returns a valid empty state instead of treating an empty database as unavailable", async () => {
    const read = createPublicModelInsightsReader(createQueries());
    const result = await read("openai/empty-model", NOW);

    expect(result.status).toBe("available");
    expect(result.activity).toMatchObject({
      requests: 0,
      successes: 0,
      errors: 0,
      totalTokens: 0,
      avgLatencyMs: null,
    });
    expect(result.effectivePricing).toEqual({
      status: "no_usage",
      observedCostPerMillionTotalTokensUsd: null,
    });
    expect(result.activity.daily).toHaveLength(30);
    expect(result.activity.daily[0].date).toBe("2026-06-17");
    expect(result.activity.daily[29].date).toBe("2026-07-16");
    expect(result.ranking).toEqual({
      rank: null,
      rankedModelCount: 0,
      trend7dPercent: null,
    });
    expect(result.apps).toEqual([]);
  });

  it("keeps discovery-only model history and computes exact full-list ranking context", async () => {
    const modelId = "archive/discovery-only";
    const queries = createQueries({
      getActivity: vi.fn(async () => ({
        requests: 3,
        successes: 2,
        errors: 1,
        totalTokens: 900,
        totalCostMicroUsd: 42,
        avgLatencyMs: 1250,
      })),
      getDaily: vi.fn(async () => [
        { date: "2026-07-09", requests: 1, tokens: 300 },
        { date: "2026-07-16", requests: 2, tokens: 600 },
      ]),
      getRankings: vi.fn(async () => [
        { model: "popular/model", requests: 20, totalTokens: 100 },
        { model: modelId, requests: 3, totalTokens: 900 },
        { model: "other/model", requests: 3, totalTokens: 400 },
      ]),
    });
    const read = createPublicModelInsightsReader(queries);
    const result = await read(modelId, NOW);

    expect(result.status).toBe("available");
    expect(result.modelId).toBe(modelId);
    expect(result.activity).toMatchObject({
      requests: 3,
      successes: 2,
      errors: 1,
      totalTokens: 900,
      avgLatencyMs: 1250,
    });
    expect(result.effectivePricing).toEqual({
      status: "available",
      observedCostPerMillionTotalTokensUsd: 42 / 900,
    });
    expect(result.activity.daily).toContainEqual({
      date: "2026-07-16",
      requests: 2,
      tokens: 600,
    });
    expect(result.ranking).toEqual({
      rank: 2,
      rankedModelCount: 3,
      trend7dPercent: 100,
    });
  });

  it("passes completed-day bounds to every query so current-day rows cannot enter", async () => {
    const queries = createQueries();
    const read = createPublicModelInsightsReader(queries);

    await read("openai/gpt-4.1-mini", NOW);

    for (const method of [
      queries.getActivity,
      queries.getDaily,
      queries.getApps,
    ]) {
      expect(method).toHaveBeenCalledWith(
        expect.objectContaining({
          modelId: "openai/gpt-4.1-mini",
          start: new Date("2026-06-17T00:00:00.000Z"),
          endExclusive: new Date("2026-07-17T00:00:00.000Z"),
        }),
      );
    }
    expect(queries.getRankings).toHaveBeenCalledWith({
      start: new Date("2026-06-17T00:00:00.000Z"),
      endExclusive: new Date("2026-07-17T00:00:00.000Z"),
    });
  });

  it("excludes private, unverified, and header-only app attribution", async () => {
    const queries = createQueries({
      getApps: vi.fn(async () => [
        {
          id: "verified-app",
          name: "Verified public app",
          url: "https://app.example",
          categories: '["Productivity","Search"]',
          isPublic: true,
          verificationStatus: "verified",
          requests: 8,
          totalTokens: 1600,
        },
        {
          id: "private-app",
          name: "Private app",
          url: "https://private.example",
          categories: null,
          isPublic: false,
          verificationStatus: "verified",
          requests: 5,
          totalTokens: 500,
        },
        {
          id: "pending-app",
          name: "Pending app",
          url: "https://pending.example",
          categories: null,
          isPublic: true,
          verificationStatus: "pending",
          requests: 4,
          totalTokens: 400,
        },
        {
          id: null,
          name: "Header-only attribution",
          url: "https://header-only.example",
          categories: null,
          isPublic: true,
          verificationStatus: "verified",
          requests: 3,
          totalTokens: 300,
        },
        {
          id: "unsafe-app",
          name: "Unsafe public app",
          url: "javascript:alert(1)",
          categories: null,
          isPublic: true,
          verificationStatus: "verified",
          requests: 9,
          totalTokens: 900,
        },
      ]),
    });
    const read = createPublicModelInsightsReader(queries);
    const result = await read("openai/gpt-4.1-mini", NOW);

    expect(result.apps).toEqual([
      {
        id: "verified-app",
        name: "Verified public app",
        url: "https://app.example",
        categories: ["Productivity", "Search"],
        requests: 8,
        totalTokens: 1600,
      },
    ]);
    expect(Object.keys(result.apps[0]).sort()).toEqual([
      "categories",
      "id",
      "name",
      "requests",
      "totalTokens",
      "url",
    ]);
    expect(JSON.stringify(result)).not.toMatch(
      /userId|apiKey|generation|prompt|providerRequest|routeAttempts/,
    );
  });

  it("returns unavailable, not an empty available result, when any query fails", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const queries = createQueries({
      getApps: vi.fn(async () => {
        throw new Error("database unavailable");
      }),
    });
    const read = createPublicModelInsightsReader(queries);
    const result = await read("openai/gpt-4.1-mini", NOW);

    expect(result.status).toBe("unavailable");
    expect(result.activity.requests).toBe(0);
    expect(result.effectivePricing).toEqual({
      status: "unavailable",
      observedCostPerMillionTotalTokensUsd: null,
    });
    expect(result.activity.daily).toHaveLength(30);
    expect(result.ranking.rank).toBeNull();
    expect(result.apps).toEqual([]);
    expect(warn).toHaveBeenCalledOnce();
    warn.mockRestore();
  });

  it("does not infer effective pricing when persisted usage has no persisted cost", async () => {
    const read = createPublicModelInsightsReader(
      createQueries({
        getActivity: vi.fn(async () => ({
          requests: 2,
          successes: 2,
          errors: 0,
          totalTokens: 2_000,
          totalCostMicroUsd: null,
          avgLatencyMs: 700,
        })),
      }),
    );

    const result = await read("acme/uncosted-model", NOW);

    expect(result.status).toBe("available");
    expect(result.activity.totalTokens).toBe(2_000);
    expect(result.effectivePricing).toEqual({
      status: "cost_unavailable",
      observedCostPerMillionTotalTokensUsd: null,
    });
  });

  it("derives blended pricing without exposing aggregate platform spend", async () => {
    const read = createPublicModelInsightsReader(
      createQueries({
        getActivity: vi.fn(async () => ({
          requests: 1,
          successes: 1,
          errors: 0,
          totalTokens: 500,
          totalCostMicroUsd: 1_000,
          avgLatencyMs: 200,
        })),
      }),
    );

    const result = await read("acme/private-spend", NOW);

    expect(result.effectivePricing).toEqual({
      status: "available",
      observedCostPerMillionTotalTokensUsd: 2,
    });
    expect(result.activity).not.toHaveProperty("totalCostMicroUsd");
  });

  it("does not claim free observed pricing when persisted zero may be a missing-cost fallback", async () => {
    const read = createPublicModelInsightsReader(
      createQueries({
        getActivity: vi.fn(async () => ({
          requests: 1,
          successes: 1,
          errors: 0,
          totalTokens: 500,
          totalCostMicroUsd: 0,
          avgLatencyMs: 200,
        })),
      }),
    );

    const result = await read("acme/free-model", NOW);

    expect(result.effectivePricing).toEqual({
      status: "cost_unavailable",
      observedCostPerMillionTotalTokensUsd: null,
    });
  });

  it("rejects a blank model id without querying the database", async () => {
    const queries = createQueries();
    const read = createPublicModelInsightsReader(queries);
    const result = await read("   ", NOW);

    expect(result.status).toBe("unavailable");
    expect(queries.getActivity).not.toHaveBeenCalled();
    expect(queries.getDaily).not.toHaveBeenCalled();
    expect(queries.getRankings).not.toHaveBeenCalled();
    expect(queries.getApps).not.toHaveBeenCalled();
  });
});
