import { describe, expect, it } from "vitest";

import { gatewayModels } from "#/lib/ai/models";
import {
  buildUnifiedModelCatalog,
  formatUnifiedModelCatalogPrice,
} from "#/lib/ai/unified-model-catalog";
import { openRouterDiscoverySnapshot } from "#/lib/openrouter-discovery-catalog.snapshot";

describe("unified model catalog", () => {
  it("unions public discovery with verified callable models without widening routing", () => {
    const catalog = buildUnifiedModelCatalog({
      discoveryModels: openRouterDiscoverySnapshot.models,
      localModels: gatewayModels,
    });
    const overlapCount = gatewayModels.filter((model) =>
      openRouterDiscoverySnapshot.models.some(
        (discovery) => discovery.id === model.id,
      ),
    ).length;

    expect(openRouterDiscoverySnapshot.models.length).toBeGreaterThan(400);
    expect(
      openRouterDiscoverySnapshot.models.some(
        (model) => model.id === "deepgram/aura-2",
      ),
    ).toBe(true);
    expect(gatewayModels.length).toBeGreaterThan(18);
    expect(catalog.totalCount).toBe(
      openRouterDiscoverySnapshot.models.length +
        gatewayModels.length -
        overlapCount,
    );
    expect(catalog.availableCount).toBe(gatewayModels.length);
    expect(catalog.discoveryOnlyCount).toBe(
      openRouterDiscoverySnapshot.models.length - overlapCount,
    );
    expect(catalog.overlapCount).toBe(overlapCount);
    expect(
      catalog.rows
        .filter((model) => model.status === "discovery")
        .every((model) => model.source === "openrouter_discovery"),
    ).toBe(true);
  });

  it("preserves official pricing units instead of treating every rate as tokens", () => {
    const catalog = buildUnifiedModelCatalog({
      discoveryModels: openRouterDiscoverySnapshot.models,
      localModels: gatewayModels,
    });
    const aura = catalog.rows.find((model) => model.id === "deepgram/aura-2");
    const rerank = catalog.rows.find((model) =>
      model.outputModalities.includes("rerank"),
    );
    const transcription = catalog.rows.find((model) =>
      model.outputModalities.includes("transcription"),
    );
    const image = catalog.rows.find(
      (model) => model.id === "black-forest-labs/flux.2-pro",
    );

    expect(aura).toBeDefined();
    expect(formatUnifiedModelCatalogPrice(aura!, "input", "en")).toBe(
      "$30/M characters",
    );
    expect(formatUnifiedModelCatalogPrice(aura!, "output", "en")).toBe(
      "Not applicable",
    );
    expect(aura?.inputPricePerMillionUsd).toBeNull();

    expect(rerank).toBeDefined();
    expect(formatUnifiedModelCatalogPrice(rerank!, "input", "en")).not.toBe(
      "Free",
    );
    expect(formatUnifiedModelCatalogPrice(rerank!, "output", "en")).not.toBe(
      "Free",
    );

    expect(transcription).toBeDefined();
    expect(
      formatUnifiedModelCatalogPrice(transcription!, "input", "en"),
    ).toContain("official unit");
    expect(transcription?.inputPricePerMillionUsd).toBeNull();

    expect(image).toBeDefined();
    expect(formatUnifiedModelCatalogPrice(image!, "input", "en")).toBe(
      "Rate not published",
    );
    expect(formatUnifiedModelCatalogPrice(image!, "input", "en")).not.toBe(
      "Free",
    );
    expect(image?.inputPricePerMillionUsd).toBeNull();
  });

  it("does not carry competitor detail links in directory rows", () => {
    const catalog = buildUnifiedModelCatalog({
      discoveryModels: openRouterDiscoverySnapshot.models,
      localModels: gatewayModels,
    });

    expect(
      catalog.rows.every((model) => !("officialDetailsHref" in model)),
    ).toBe(true);
  });
});
