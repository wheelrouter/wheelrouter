import type { GatewayModel } from "#/lib/ai/models";
import type { OpenRouterDiscoveryModel } from "#/lib/openrouter-discovery-catalog";
import {
  formatOpenRouterModelPrice,
  type OpenRouterPricingLocale,
} from "#/lib/openrouter-model-pricing";

export type UnifiedModelCatalogRow = {
  author: string;
  contextLength: number;
  created: number | null;
  description: string;
  id: string;
  inputModalities: Array<string>;
  inputPriceRate: unknown;
  inputPricePerMillionUsd: number | null;
  name: string;
  outputModalities: Array<string>;
  outputPriceRate: unknown;
  outputPricePerMillionUsd: number | null;
  source: "both" | "local_verified" | "openrouter_discovery";
  status: "available" | "discovery";
  supportedParameters: Array<string>;
};

export function buildUnifiedModelCatalog(input: {
  discoveryModels: Array<OpenRouterDiscoveryModel>;
  localModels: ReadonlyArray<GatewayModel>;
}) {
  const rows = new Map<string, UnifiedModelCatalogRow>();

  for (const model of input.discoveryModels) {
    rows.set(model.id, {
      author: readAuthor(model.id),
      contextLength: model.contextLength,
      created: model.created,
      description: normalizeDescription(model.description),
      id: model.id,
      inputModalities: model.architecture.inputModalities,
      inputPriceRate: model.pricing.prompt,
      inputPricePerMillionUsd: readPerMillionTokenPrice({
        outputModalities: model.architecture.outputModalities,
        value: model.pricing.prompt,
      }),
      name: model.name,
      outputModalities: model.architecture.outputModalities,
      outputPriceRate: model.pricing.completion,
      outputPricePerMillionUsd: readPerMillionTokenPrice({
        key: "completion",
        outputModalities: model.architecture.outputModalities,
        value: model.pricing.completion,
      }),
      source: "openrouter_discovery",
      status: "discovery",
      supportedParameters: model.supportedParameters,
    });
  }

  let overlapCount = 0;
  for (const model of input.localModels) {
    const discovery = rows.get(model.id);
    if (discovery) overlapCount += 1;
    rows.set(model.id, {
      author: model.ownedBy,
      contextLength: model.capabilities.contextWindow,
      created: discovery?.created ?? null,
      description:
        discovery?.description ??
        `${model.name} is available through the WheelRouter.`,
      id: model.id,
      inputModalities: model.capabilities.input,
      inputPriceRate: model.pricing.inputPerMillionUsd / 1_000_000,
      inputPricePerMillionUsd: model.pricing.inputPerMillionUsd,
      name: model.name,
      outputModalities: model.capabilities.output,
      outputPriceRate: model.pricing.outputPerMillionUsd / 1_000_000,
      outputPricePerMillionUsd: model.pricing.outputPerMillionUsd,
      source: discovery ? "both" : "local_verified",
      status: "available",
      supportedParameters: model.supportedParameters,
    });
  }

  const catalog = Array.from(rows.values());
  return {
    availableCount: catalog.filter((model) => model.status === "available")
      .length,
    discoveryOnlyCount: catalog.filter((model) => model.status === "discovery")
      .length,
    overlapCount,
    rows: catalog,
    totalCount: catalog.length,
  };
}

export function formatUnifiedModelCatalogPrice(
  model: UnifiedModelCatalogRow,
  direction: "input" | "output",
  locale: OpenRouterPricingLocale,
) {
  const price = formatOpenRouterModelPrice({
    key: direction === "input" ? "prompt" : "completion",
    locale,
    modelId: model.id,
    outputModalities: model.outputModalities,
    value: direction === "input" ? model.inputPriceRate : model.outputPriceRate,
  });

  return price.display.replace(" / ", "/");
}

function readAuthor(modelId: string) {
  return modelId.split("/", 1)[0].replace(/^~/, "") || "unknown";
}

function normalizeDescription(value: string) {
  return value
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/\s+/g, " ")
    .trim();
}

function readPerMillionTokenPrice(input: {
  key?: "completion" | "prompt";
  outputModalities: ReadonlyArray<string>;
  value: unknown;
}) {
  const price = formatOpenRouterModelPrice({
    key: input.key ?? "prompt",
    outputModalities: input.outputModalities,
    value: input.value,
  });

  return price.unit === "million_tokens" ? price.amountUsd : null;
}
