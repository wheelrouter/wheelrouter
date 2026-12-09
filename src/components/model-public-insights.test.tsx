// @vitest-environment jsdom

import {
  cleanup,
  render,
  renderHook,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { PublicModelInsights } from "#/lib/public-model-insights";

import {
  ModelActivitySection,
  ModelAppsSection,
  ModelEffectivePricingSection,
  ModelPublicInsightsPanel,
  parsePublicModelInsightsPayload,
  useModelPublicInsights,
} from "./model-public-insights";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function makeInsights(
  overrides: Partial<PublicModelInsights> = {},
): PublicModelInsights {
  return {
    status: "available",
    modelId: "acme/model",
    window: {
      startDate: "2026-06-17",
      endDate: "2026-07-16",
      completed: true,
    },
    activity: {
      requests: 0,
      successes: 0,
      errors: 0,
      totalTokens: 0,
      avgLatencyMs: null,
      daily: Array.from({ length: 30 }, (_, index) => ({
        date: `2026-07-${String(index + 1).padStart(2, "0")}`,
        requests: 0,
        tokens: 0,
      })),
    },
    effectivePricing: {
      status: "no_usage",
      observedCostPerMillionTotalTokensUsd: null,
    },
    ranking: {
      rank: null,
      rankedModelCount: 0,
      trend7dPercent: null,
    },
    apps: [],
    ...overrides,
  };
}

describe("ModelPublicInsightsPanel", () => {
  it("fetches and parses insights once for all sections", async () => {
    const nestedInsights = makeInsights({ modelId: "acme/nested/model" });
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ data: nestedInsights }), {
        headers: { "content-type": "application/json" },
        status: 200,
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const { result } = renderHook(() =>
      useModelPublicInsights("acme/nested/model"),
    );

    expect(result.current).toEqual({
      failed: false,
      insights: null,
      loading: true,
    });
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.insights?.modelId).toBe("acme/nested/model");
    expect(result.current.failed).toBe(false);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/models/acme/nested%2Fmodel/insights",
      expect.objectContaining({
        headers: { accept: "application/json" },
      }),
    );
  });

  it("rejects malformed API payloads before they can crash the public page", () => {
    expect(() =>
      parsePublicModelInsightsPayload({
        data: {
          ...makeInsights(),
          activity: {
            ...makeInsights().activity,
            daily: null,
          },
        },
      }),
    ).toThrow("Invalid model insights payload.");

    expect(
      parsePublicModelInsightsPayload({ data: makeInsights() }).modelId,
    ).toBe("acme/model");
    expect(() =>
      parsePublicModelInsightsPayload(
        { data: makeInsights({ modelId: "other/model" }) },
        "acme/model",
      ),
    ).toThrow("Invalid model insights payload.");
  });

  it("distinguishes a valid empty window from an unavailable database", () => {
    const { rerender } = render(
      <ModelPublicInsightsPanel
        failed={false}
        insights={makeInsights()}
        locale="en"
      />,
    );

    expect(
      screen.getByText("No persisted requests in this completed window."),
    ).toBeTruthy();
    expect(
      screen.getByText(
        "No verified public app traffic in this completed window.",
      ),
    ).toBeTruthy();
    expect(screen.queryByRole("img")).toBeNull();
    expect(
      screen.getByText(
        "No persisted token usage is available for effective pricing in this completed window.",
      ),
    ).toBeTruthy();

    rerender(
      <ModelPublicInsightsPanel
        failed={false}
        insights={makeInsights({ status: "unavailable" })}
        locale="en"
      />,
    );
    expect(
      screen.getAllByText("Public model insights are temporarily unavailable."),
    ).toHaveLength(3);
  });

  it("renders real aggregates and filters unsafe app URLs", () => {
    const insights = makeInsights({
      activity: {
        ...makeInsights().activity,
        requests: 4,
        successes: 3,
        errors: 1,
        totalTokens: 1_250,
        avgLatencyMs: 825,
        daily: [
          { date: "2026-07-15", requests: 1, tokens: 250 },
          { date: "2026-07-16", requests: 3, tokens: 1_000 },
        ],
      },
      effectivePricing: {
        status: "available",
        observedCostPerMillionTotalTokensUsd: 2,
      },
      ranking: {
        rank: 2,
        rankedModelCount: 7,
        trend7dPercent: null,
      },
      apps: [
        {
          id: "public-app",
          name: "Public App",
          url: "https://app.example/product",
          categories: [],
          requests: 4,
          totalTokens: 1_250,
        },
        {
          id: "unsafe-app",
          name: "Unsafe App",
          url: "javascript:alert(1)",
          categories: [],
          requests: 1,
          totalTokens: 1,
        },
      ],
    });

    render(
      <ModelPublicInsightsPanel
        failed={false}
        insights={insights}
        locale="en"
      />,
    );

    expect(screen.getByText("Public App")).toBeTruthy();
    expect(screen.queryByText("Unsafe App")).toBeNull();
    expect(screen.getByText("75.00%")).toBeTruthy();
    expect(screen.getByText("825 ms")).toBeTruthy();
    expect(screen.getByText("2 / 7")).toBeTruthy();
    expect(screen.getByText("$2.00")).toBeTruthy();
    expect(screen.queryByText("$0.0025")).toBeNull();
    expect(
      screen.getByRole("img", { name: "Daily model requests" }),
    ).toBeTruthy();
  });

  it("distinguishes missing persisted cost from no token usage without drawing a pricing chart", () => {
    const { container } = render(
      <ModelPublicInsightsPanel
        failed={false}
        insights={makeInsights({
          activity: {
            ...makeInsights().activity,
            requests: 2,
            successes: 2,
            totalTokens: 2_000,
          },
          effectivePricing: {
            status: "cost_unavailable",
            observedCostPerMillionTotalTokensUsd: null,
          },
        })}
        locale="en"
      />,
    );

    expect(
      screen.getByText(
        "Persisted usage exists, but no positive persisted cost evidence is available for this completed window.",
      ),
    ).toBeTruthy();
    expect(
      screen.queryByText("Observed blended cost / 1M total tokens"),
    ).toBeNull();
    expect(
      container
        .querySelector("#effective-pricing")
        ?.querySelector(".model-public-insights-chart"),
    ).toBeNull();
  });

  it("lets split sections share one state and customize the pricing anchor", () => {
    const state = {
      failed: false,
      insights: makeInsights(),
      loading: false,
    };

    const { container } = render(
      <>
        <ModelEffectivePricingSection id="pricing" locale="en" state={state} />
        <ModelAppsSection locale="en" state={state} />
        <ModelActivitySection locale="en" state={state} />
      </>,
    );

    expect(container.querySelectorAll("#pricing")).toHaveLength(1);
    expect(container.querySelector("#effective-pricing")).toBeNull();
    expect(container.querySelectorAll("#apps")).toHaveLength(1);
    expect(container.querySelectorAll("#activity")).toHaveLength(1);
  });

  it("publishes blended pricing without exposing aggregate platform spend", () => {
    render(
      <ModelEffectivePricingSection
        locale="en"
        state={{
          failed: false,
          insights: makeInsights({
            activity: {
              ...makeInsights().activity,
              requests: 1,
              successes: 1,
              totalTokens: 1_000,
            },
            effectivePricing: {
              status: "available",
              observedCostPerMillionTotalTokensUsd: 2,
            },
          }),
          loading: false,
        }}
      />,
    );

    expect(screen.getByText("$2.00")).toBeTruthy();
    expect(screen.queryByText("Observed total cost")).toBeNull();
  });

  it.each([
    {
      activity: { ...makeInsights().activity, requests: -1 },
      label: "negative activity",
    },
    {
      activity: {
        ...makeInsights().activity,
        requests: 2,
        successes: 2,
        errors: 1,
      },
      label: "inconsistent outcome totals",
    },
    {
      label: "out-of-range rank",
      ranking: { rank: 3, rankedModelCount: 2, trend7dPercent: null },
    },
    {
      apps: [
        {
          id: "unsafe",
          name: "Unsafe",
          url: "javascript:alert(1)",
          categories: [],
          requests: 1,
          totalTokens: 1,
        },
      ],
      label: "unsafe app URL",
    },
  ])("rejects $label instead of rendering misleading facts", (override) => {
    expect(() =>
      parsePublicModelInsightsPayload({
        data: makeInsights(override),
      }),
    ).toThrow("Invalid model insights payload.");
  });
});
