import { describe, expect, it } from "vitest";
import { parseRankingsSearch } from "./rankings";

describe("Rankings search state", () => {
  it("keeps supported shareable filters and drops stale query fields", () => {
    expect(
      parseRankingsSearch({
        modality: "image",
        q: "  flux  ",
        openness: "open",
        metric: "requests",
        period: "month",
        facet: "legacy",
        provider: "invented",
        sort: "descending",
      }),
    ).toEqual({
      modality: "image",
      source: undefined,
      q: "flux",
      openness: "open",
      metric: undefined,
      period: "month",
    });
  });

  it("drops public-only filters from local gateway views", () => {
    expect(
      parseRankingsSearch({
        source: "gateway",
        openness: "closed",
        period: "day",
        metric: "requests",
      }),
    ).toEqual({
      modality: undefined,
      source: "gateway",
      q: undefined,
      openness: undefined,
      metric: "requests",
      period: undefined,
    });
  });

  it("canonicalizes defaults and invalid values out of the URL", () => {
    expect(
      parseRankingsSearch({
        modality: "unknown",
        source: "openrouter",
        q: "   ",
        openness: "all",
        metric: "tokens",
        period: "week",
      }),
    ).toEqual({
      modality: undefined,
      source: undefined,
      q: undefined,
      openness: undefined,
      metric: undefined,
      period: undefined,
    });
  });
});
