import { describe, expect, it } from "vitest";
import {
  listCostComparisonModels,
  costSimulationCsv,
  readCostPrice,
  simulateModelCost,
  type CostSample,
} from "./cost-simulator";
import { openRouterDiscoverySnapshot } from "./openrouter-discovery-catalog.snapshot";
const model = {
  id: "fixture/text",
  name: "Fixture",
  provider: "fixture",
  input: 0.000001,
  output: 0.000002,
};
const row: CostSample = {
  apiType: "completions",
  promptTokens: 1000,
  completionTokens: 500,
  costMicroUsd: 3000,
  cachedTokens: 0,
  cacheWriteTokens: 0,
  responseCached: false,
};
describe("Cost Simulator evidence", () => {
  it("uses valid endpoint medians only for the exact selected model", () => {
    const payload = {
      modelId: model.id,
      data: {
        endpointFacts: {
          state: "available",
          reason: null,
          upstreamStatus: 200,
        },
        endpoints: [
          { pricing: { prompt: "0.000002", completion: "0.000006" } },
          { pricing: { prompt: "0.000004", completion: "0.000002" } },
          { pricing: { prompt: "invalid", completion: "0.0" } },
        ],
      },
    };
    expect(readCostPrice(model, payload)).toEqual({
      input: 0.000003,
      output: 0.000004,
      source: "endpoint_median",
      endpointCount: 2,
    });
    expect(
      readCostPrice(model, { ...payload, modelId: "other/model" }).source,
    ).toBe("catalog");
  });
  it("does not call unavailable, malformed, or empty endpoint data a median", () => {
    for (const payload of [
      null,
      { data: { endpoints: [] } },
      {
        modelId: model.id,
        data: {
          endpointFacts: {
            state: "unavailable",
            reason: "rate_limited",
            upstreamStatus: 429,
          },
          endpoints: [{ pricing: { prompt: "0", completion: "0" } }],
        },
      },
    ]) {
      expect(readCostPrice(model, payload)).toEqual({
        ...modelPrice(),
        source: "catalog",
        endpointCount: 0,
      });
    }
  });
  it("compares the same eligible token sample and preserves unknown exclusions", () => {
    const rows = [
      row,
      { ...row, costMicroUsd: null },
      { ...row, cachedTokens: 10 },
      { ...row, responseCached: true },
      { ...row, apiType: "embeddings" },
      { ...row, promptTokens: 0, completionTokens: 0 },
    ];
    expect(
      simulateModelCost(rows, model.id, readCostPrice(model, null)),
    ).toMatchObject({
      sampleCount: 1,
      excludedCount: 5,
      actualUsd: 0.003,
      estimatedUsd: 0.002,
      inputTokens: 1000,
      outputTokens: 500,
    });
  });
  it("keeps real zero prices and excludes negative or incomplete usage", () => {
    const result = simulateModelCost(
      [row, { ...row, promptTokens: -1 }, { ...row, cacheWriteTokens: 1 }],
      model.id,
      { input: 0, output: 0, source: "endpoint_median", endpointCount: 1 },
    );
    expect(result).toMatchObject({
      sampleCount: 1,
      excludedCount: 2,
      estimatedUsd: 0,
    });
  });
  it("offers concrete text prices without virtual router or non-token modalities", () => {
    const models = listCostComparisonModels(openRouterDiscoverySnapshot.models);
    expect(models.length).toBeGreaterThan(100);
    for (const model of models) {
      const source = openRouterDiscoverySnapshot.models.find(
        (value) => value.id === model.id,
      )!;
      expect(source.architecture.outputModalities).toEqual(["text"]);
      expect(source.architecture.tokenizer).not.toBe("Router");
      expect(model.id.startsWith("~")).toBe(false);
    }
  });
});
function modelPrice() {
  return { input: model.input, output: model.output };
}

it("exports aggregate comparisons with explicit price source and safe CSV text", () => {
  const csv = costSimulationCsv("=unsafe", [
    simulateModelCost([row], model.id, readCostPrice(model, null)),
  ]);
  expect(csv).toContain("price_source");
  expect(csv).toContain("catalog");
  expect(csv).toContain("'=unsafe");
  expect(csv).not.toContain("promptTokens");
});
