import type { OpenRouterDiscoveryModel } from "./openrouter-discovery-catalog";
import { readOpenRouterEndpointFact } from "./openrouter-model-detail";

export type CostSample = {
  apiType: string;
  promptTokens: number;
  completionTokens: number;
  cachedTokens: number;
  cacheWriteTokens: number;
  responseCached: boolean;
  costMicroUsd: number | null;
};
export type CostComparisonModel = {
  id: string;
  name: string;
  provider: string;
  input: number;
  output: number;
};
export type CostPrice = {
  input: number;
  output: number;
  source: "endpoint_median" | "catalog";
  endpointCount: number;
};
export type CostHistory = {
  workspaceId: string;
  model: string;
  rows: CostSample[];
};
export type CostSimulationResult = {
  sampleCount: number;
  excludedCount: number;
  actualUsd: number;
  estimatedUsd: number;
  inputTokens: number;
  outputTokens: number;
  price: CostPrice;
  modelId: string;
};

function rate(value: unknown): number | null {
  if (typeof value !== "number" && typeof value !== "string") return null;
  if (
    typeof value === "string" &&
    !/^\d+(?:\.\d+)?(?:e[-+]?\d+)?$/i.test(value.trim())
  )
    return null;
  const result = Number(value);
  return Number.isFinite(result) && result >= 0 ? result : null;
}
function record(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}
export function listCostComparisonModels(
  models: OpenRouterDiscoveryModel[],
): CostComparisonModel[] {
  return models.flatMap((model) => {
    const input = rate(model.pricing.prompt),
      output = rate(model.pricing.completion);
    if (
      model.id.startsWith("~") ||
      model.architecture.tokenizer === "Router" ||
      model.architecture.outputModalities.length !== 1 ||
      model.architecture.outputModalities[0] !== "text" ||
      input === null ||
      output === null
    )
      return [];
    return [
      {
        id: model.id,
        name: model.name,
        provider: model.id.split("/")[0],
        input,
        output,
      },
    ];
  });
}
const median = (values: number[]) => {
  const sorted = [...values].sort((a, b) => a - b),
    mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
};
export function readCostPrice(
  model: CostComparisonModel,
  payload: unknown,
): CostPrice {
  const root = record(payload),
    data = record(root.data);
  const fact = readOpenRouterEndpointFact(data.endpointFacts);
  const pairs =
    root.modelId === model.id &&
    fact?.state === "available" &&
    Array.isArray(data.endpoints)
      ? data.endpoints.flatMap((value) => {
          const endpoint = record(value),
            pricing = record(endpoint.pricing);
          const input = rate(pricing.prompt),
            output = rate(pricing.completion);
          return input !== null && output !== null ? [{ input, output }] : [];
        })
      : [];
  return pairs.length
    ? {
        input: median(pairs.map((p) => p.input)),
        output: median(pairs.map((p) => p.output)),
        endpointCount: pairs.length,
        source: "endpoint_median",
      }
    : {
        input: model.input,
        output: model.output,
        endpointCount: 0,
        source: "catalog",
      };
}
export function simulateModelCost(
  rows: CostSample[],
  modelId: string,
  price: CostPrice,
): CostSimulationResult {
  const eligible = rows.filter(
    (row) =>
      row.apiType === "completions" &&
      row.costMicroUsd !== null &&
      Number.isSafeInteger(row.costMicroUsd) &&
      row.costMicroUsd >= 0 &&
      !row.responseCached &&
      row.cachedTokens === 0 &&
      row.cacheWriteTokens === 0 &&
      Number.isSafeInteger(row.promptTokens) &&
      row.promptTokens >= 0 &&
      Number.isSafeInteger(row.completionTokens) &&
      row.completionTokens >= 0 &&
      row.promptTokens + row.completionTokens > 0,
  );
  const inputTokens = eligible.reduce((sum, row) => sum + row.promptTokens, 0),
    outputTokens = eligible.reduce((sum, row) => sum + row.completionTokens, 0);
  return {
    sampleCount: eligible.length,
    excludedCount: rows.length - eligible.length,
    actualUsd:
      eligible.reduce((sum, row) => sum + (row.costMicroUsd ?? 0), 0) / 1e6,
    estimatedUsd: inputTokens * price.input + outputTokens * price.output,
    inputTokens,
    outputTokens,
    modelId,
    price,
  };
}

/** User-triggered aggregate export; never includes request identifiers or bodies. */
export function costSimulationCsv(
  sourceModel: string,
  results: CostSimulationResult[],
): string {
  const cell = (value: string | number) => {
    const text = String(value),
      safe =
        /^[=+@\-\t\r]/.test(text) && typeof value === "string"
          ? `'${text}`
          : text;
    return `"${safe.replaceAll('"', '""')}"`;
  };
  return [
    [
      "source_model",
      "comparison_model",
      "sample_count",
      "excluded_count",
      "recorded_source_usd",
      "estimated_usd",
      "difference_usd",
      "price_source",
      "endpoint_count",
    ],
    ...results.map((row) => [
      sourceModel,
      row.modelId,
      row.sampleCount,
      row.excludedCount,
      row.actualUsd,
      row.estimatedUsd,
      row.estimatedUsd - row.actualUsd,
      row.price.source,
      row.price.endpointCount,
    ]),
  ]
    .map((row) => row.map(cell).join(","))
    .join("\n");
}
