import { describe, expect, it } from "vitest";
import { openRouterDiscoverySnapshot } from "./openrouter-discovery-catalog.snapshot";
import {
  isOpenRouterAliasId,
  readOpenRouterAliasFact,
  readOpenRouterEndpointFact,
} from "./openrouter-model-detail";

describe("safe model detail view facts", () => {
  it("does not classify nullable alias metadata on a concrete model as an alias", () => {
    expect(
      readOpenRouterAliasFact("openai/gpt-4.1", { alias_target: null }),
    ).toBeNull();
  });
  it("reads an endpoint result using only allowlisted fields", () => {
    expect(
      readOpenRouterEndpointFact({
        state: "unavailable",
        reason: "rate_limited",
        upstreamStatus: 429,
        rawError: "not exposed",
      }),
    ).toEqual({
      state: "unavailable",
      reason: "rate_limited",
      upstreamStatus: 429,
    });
    expect(
      readOpenRouterEndpointFact({
        state: "available",
        reason: null,
        upstreamStatus: 200,
      }),
    ).toEqual({ state: "available", reason: null, upstreamStatus: 200 });
    expect(
      readOpenRouterEndpointFact({
        state: "not_applicable",
        reason: "alias",
        upstreamStatus: null,
      }),
    ).toEqual({
      state: "not_applicable",
      reason: "alias",
      upstreamStatus: null,
    });
  });
  it.each([
    {
      state: "unavailable",
      reason: "https://private.invalid",
      upstreamStatus: 500,
    },
    { state: "available", reason: null, upstreamStatus: 429 },
    { state: "empty", reason: null, upstreamStatus: null },
    { state: "not_applicable", reason: "alias", upstreamStatus: 200 },
    { state: "unavailable", reason: "timeout", upstreamStatus: "500" },
    null,
  ])("rejects malformed or inconsistent endpoint facts %#", (value) => {
    expect(readOpenRouterEndpointFact(value)).toBeNull();
  });
  it("classifies every snapshot model without treating concrete models as aliases", () => {
    for (const model of openRouterDiscoverySnapshot.models) {
      const fact = readOpenRouterAliasFact(model.id, model);
      if (model.id.startsWith("~")) {
        expect(isOpenRouterAliasId(model.id)).toBe(true);
        expect(fact).toMatchObject({
          kind: "alias",
          id: model.id,
          target: null,
        });
      } else {
        expect(isOpenRouterAliasId(model.id)).toBe(false);
        expect(fact).toBeNull();
      }
    }
    expect(openRouterDiscoverySnapshot.models).toHaveLength(
      openRouterDiscoverySnapshot.sourceCount,
    );
  });
});
