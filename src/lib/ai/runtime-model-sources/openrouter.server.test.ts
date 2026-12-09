import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  fetch: vi.fn(),
  findByokCatalogCredentials: vi.fn(),
}));

vi.mock("#/lib/byok.server", () => ({
  findByokCatalogCredentials: mocks.findByokCatalogCredentials,
}));

import {
  AUTO_ROUTER_MODEL,
  estimateModelCostMicroUsd,
  gatewayModels,
} from "#/lib/ai/models";
import {
  listCallableGatewayModelCatalog,
  listCallableGatewayModels,
} from "#/lib/ai/runtime-model-catalog.server";
import {
  listOpenRouterByokModelCatalog,
  openRouterRuntimeModelCatalogSource,
  resetOpenRouterRuntimeModelCatalogCache,
  toOpenRouterByokGatewayModel,
} from "#/lib/ai/runtime-model-sources/openrouter.server";
import type { OpenRouterDiscoveryModel } from "#/lib/openrouter-discovery-catalog";

const context = {
  apiKeyHash: "gateway_key_hash",
  userId: "user_1",
  workspaceId: "workspace_1",
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("OPENROUTER_BASE_URL", "http://127.0.0.1:41999/api/v1");
  vi.stubGlobal("fetch", mocks.fetch);
  resetOpenRouterRuntimeModelCatalogCache();
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("OpenRouter runtime model catalog source", () => {
  it("applies the platform allowlist before count/deduplication, including cached credentials", async () => {
    mocks.findByokCatalogCredentials.mockResolvedValue([
      credential("credential_1", null), credential("credential_2", null),
    ]);
    mocks.fetch.mockImplementation(async () => Response.json({
      data: [fixtureModel("vendor/allowed"), fixtureModel("vendor/denied")],
    }));
    await listOpenRouterByokModelCatalog(context);
    vi.stubEnv("PLATFORM_ALLOWED_MODELS", "openai/gpt-4.1-mini,vendor/allowed");
    const catalog = await listCallableGatewayModelCatalog(context);
    expect(catalog.models.map(model => model.id).sort()).toEqual([
      "openai/gpt-4.1-mini", "vendor/allowed",
    ]);
    expect(catalog.count.preDedupe).toBe(3);
    expect(catalog.count.deduplicated).toBe(1);
    expect(mocks.fetch).toHaveBeenCalledTimes(2);
  });

  it("maps priced text embeddings without inventing output-token billing or live verification", () => {
    const source = fixtureDiscoveryModel("vendor/embed-exact:v2");
    const model = toOpenRouterByokGatewayModel({
      ...source,
      architecture: {
        ...source.architecture,
        outputModalities: ["embeddings"],
      },
      pricing: { prompt: "0.0000002" },
      supportedParameters: ["dimensions", "encoding_format"],
    });
    expect(model).toMatchObject({
      id: "vendor/embed-exact:v2",
      upstreamModel: "vendor/embed-exact:v2",
      billingMode: "external_byok",
      provider: "openrouter",
      capabilities: { output: ["embeddings"] },
      pricing: { outputPerMillionUsd: 0 },
      supportedParameters: ["dimensions", "encoding_format"],
    });
    expect(model?.catalogCreatedAt).toBe(source.created * 1000);
    expect(model).not.toHaveProperty("live_verified");
    expect(model?.pricing.inputPerMillionUsd).toBeCloseTo(0.2);
    expect(source.availability).toBe("discovery_only");
  });
  it("publishes the implemented virtual auto-router once from the server catalog", async () => {
    mocks.findByokCatalogCredentials.mockResolvedValue([]);
    for (const models of [
      await listCallableGatewayModels(),
      await listCallableGatewayModels(context),
    ]) {
      expect(models.filter((model) => model.id === "gateway/auto")).toEqual([
        expect.objectContaining(AUTO_ROUTER_MODEL),
      ]);
    }
    expect(mocks.fetch).not.toHaveBeenCalled();
  });

  it("does not widen the callable catalog or make a network request without BYOK", async () => {
    mocks.findByokCatalogCredentials.mockResolvedValue([]);

    await expect(listCallableGatewayModels(context)).resolves.toHaveLength(
      gatewayModels.length + 1,
    );
    expect(mocks.fetch).not.toHaveBeenCalled();
  });

  it("keeps the static catalog when an unused base URL is invalid", async () => {
    vi.stubEnv("OPENROUTER_BASE_URL", "not-a-valid-url");
    mocks.findByokCatalogCredentials.mockResolvedValue([]);

    await expect(listCallableGatewayModels(context)).resolves.toHaveLength(
      gatewayModels.length + 1,
    );
    expect(mocks.fetch).not.toHaveBeenCalled();
  });

  it("expands from a scoped /models/user response and preserves exact model ids", async () => {
    mocks.findByokCatalogCredentials.mockResolvedValue([
      credential("credential_1", null),
    ]);
    mocks.fetch.mockResolvedValue(
      Response.json({
        data: Array.from({ length: 305 }, (_, index) =>
          fixtureModel(`vendor/model-${index}`),
        ),
      }),
    );

    const models =
      await openRouterRuntimeModelCatalogSource.listModels(context);

    expect(models).toHaveLength(305);
    expect(models[304]).toMatchObject({
      billingMode: "external_byok",
      id: "vendor/model-99",
      provider: "openrouter",
      upstreamModel: "vendor/model-99",
    });
    expect(mocks.fetch).toHaveBeenCalledWith(
      "http://127.0.0.1:41999/api/v1/models/user",
      expect.objectContaining({
        headers: {
          accept: "application/json",
          "accept-encoding": "identity",
          authorization: "Bearer openrouter-user-key",
        },
      }),
    );
  });

  it("unions multiple credential scopes and enforces each local model allow-list", async () => {
    mocks.findByokCatalogCredentials.mockResolvedValue([
      credential("credential_1", ["vendor/alpha"]),
      credential("credential_2", ["vendor/beta"]),
    ]);
    mocks.fetch
      .mockResolvedValueOnce(
        Response.json({
          data: [fixtureModel("vendor/alpha"), fixtureModel("vendor/hidden")],
        }),
      )
      .mockResolvedValueOnce(
        Response.json({
          data: [fixtureModel("vendor/beta"), fixtureModel("vendor/hidden")],
        }),
      );

    const models =
      await openRouterRuntimeModelCatalogSource.listModels(context);

    expect(models.map((model) => model.id).sort()).toEqual([
      "vendor/alpha",
      "vendor/beta",
    ]);
  });

  it("counts credential-union duplicates before exact-ID deduplication", async () => {
    mocks.findByokCatalogCredentials.mockResolvedValue([
      credential("credential_1", null),
      credential("credential_2", null),
    ]);
    mocks.fetch
      .mockResolvedValueOnce(
        Response.json({ data: [fixtureModel("vendor/shared")] }),
      )
      .mockResolvedValueOnce(
        Response.json({ data: [fixtureModel("vendor/shared")] }),
      );

    await expect(
      listOpenRouterByokModelCatalog(context),
    ).resolves.toMatchObject({
      inputRows: 2,
      models: [{ id: "vendor/shared" }],
      rowsDeduplicated: 1,
    });
  });

  it("reports exact pre-union and exact-ID deduplication counts", async () => {
    mocks.findByokCatalogCredentials.mockResolvedValue([
      credential("credential_1", null),
    ]);
    mocks.fetch.mockResolvedValue(
      Response.json({
        data: [
          fixtureModel(gatewayModels[0].id),
          fixtureModel("vendor/runtime-only"),
        ],
      }),
    );

    const catalog = await listCallableGatewayModelCatalog(context);
    expect(catalog.count).toEqual({
      deduplicated: 1,
      filtersApplied: [
        "workspace_byok_credential_scope",
        "byok_credential_allowed_models",
        "openrouter_user_catalog_visibility",
        "supported_capability_and_pricing",
        "exact_model_id_deduplication",
      ],
      inputRowsBasis:
        "after_source_eligibility_before_exact_model_id_deduplication",
      local: gatewayModels.length + 1,
      preDedupe: gatewayModels.length + 3,
      runtime: 2,
    });
    expect(catalog.models).toHaveLength(gatewayModels.length + 2);
  });

  it("does not reuse a catalog after the credential secret is rotated in place", async () => {
    mocks.findByokCatalogCredentials
      .mockResolvedValueOnce([
        credential("credential_1", null, "openrouter-old-key"),
      ])
      .mockResolvedValueOnce([
        credential("credential_1", null, "openrouter-new-key"),
      ]);
    mocks.fetch
      .mockResolvedValueOnce(
        Response.json({ data: [fixtureModel("vendor/old-account-model")] }),
      )
      .mockResolvedValueOnce(
        Response.json({ data: [fixtureModel("vendor/new-account-model")] }),
      );

    await expect(
      openRouterRuntimeModelCatalogSource.listModels(context),
    ).resolves.toMatchObject([{ id: "vendor/old-account-model" }]);
    await expect(
      openRouterRuntimeModelCatalogSource.listModels(context),
    ).resolves.toMatchObject([{ id: "vendor/new-account-model" }]);

    expect(mocks.fetch).toHaveBeenCalledTimes(2);
    expect(
      mocks.fetch.mock.calls.map(([, init]) => init.headers.authorization),
    ).toEqual(["Bearer openrouter-old-key", "Bearer openrouter-new-key"]);
  });

  it("preserves the upstream observation time on cache hits", async () => {
    vi.useFakeTimers();
    try {
      vi.setSystemTime(new Date("2026-09-10T00:00:00Z"));
      mocks.findByokCatalogCredentials.mockResolvedValue([
        credential("credential_1", null),
      ]);
      mocks.fetch.mockResolvedValue(
        Response.json({ data: [fixtureModel("vendor/cached-model")] }),
      );

      const first =
        await openRouterRuntimeModelCatalogSource.listModels(context);
      vi.setSystemTime(new Date("2026-09-10T00:01:00Z"));
      const cached =
        await openRouterRuntimeModelCatalogSource.listModels(context);

      expect(first[0].catalogObservedAt).toBe("2026-09-10T00:00:00.000Z");
      expect(cached[0].catalogObservedAt).toBe(first[0].catalogObservedAt);
      expect(mocks.fetch).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it("rejects expired, non-text, and unpriced rows while retaining usage cost facts", () => {
    const valid = fixtureDiscoveryModel("vendor/valid");
    const mapped = toOpenRouterByokGatewayModel(valid);

    expect(mapped).not.toBeNull();
    expect(
      estimateModelCostMicroUsd({
        completionTokens: 3,
        model: mapped!,
        promptTokens: 2,
      }),
    ).toBe(8);
    expect(
      toOpenRouterByokGatewayModel({
        ...valid,
        expirationDate: "2020-01-01T00:00:00.000Z",
      }),
    ).toBeNull();
    expect(
      toOpenRouterByokGatewayModel({
        ...valid,
        architecture: { ...valid.architecture, outputModalities: ["image"] },
      }),
    ).toBeNull();
    expect(
      toOpenRouterByokGatewayModel({
        ...valid,
        pricing: { ...valid.pricing, prompt: "not-a-price" },
      }),
    ).toBeNull();
  });
});

function credential(
  id: string,
  allowedModels: Array<string> | null,
  apiKey = "openrouter-user-key",
) {
  return {
    allowedModels,
    apiKey,
    id,
    isFallback: false,
    label: "sk-or...test",
    sortOrder: 0,
  };
}

function fixtureModel(id: string) {
  return {
    architecture: {
      input_modalities: ["text"],
      instruct_type: null,
      modality: "text->text",
      output_modalities: ["text"],
      tokenizer: "Other",
    },
    canonical_slug: id,
    context_length: 128_000,
    created: 1_784_000_000,
    description: `${id} runtime model`,
    expiration_date: null,
    id,
    links: { details: `/models/${id}` },
    name: id,
    pricing: { completion: "0.000002", prompt: "0.000001" },
    supported_parameters: ["max_tokens", "stream", "tools"],
    top_provider: {
      context_length: 128_000,
      is_moderated: false,
      max_completion_tokens: 16_384,
    },
  };
}

function fixtureDiscoveryModel(id: string): OpenRouterDiscoveryModel {
  return {
    architecture: {
      inputModalities: ["text"],
      instructType: null,
      modality: "text->text",
      outputModalities: ["text"],
      tokenizer: "Other",
    },
    availability: "discovery_only",
    canonicalSlug: id,
    contextLength: 128_000,
    created: 1_784_000_000,
    description: `${id} runtime model`,
    expirationDate: null,
    id,
    links: { details: `/models/${id}` },
    name: id,
    pricing: { completion: "0.000002", prompt: "0.000001" },
    supportedParameters: ["max_tokens", "stream", "tools"],
    topProvider: {
      contextLength: 128_000,
      isModerated: false,
      maxCompletionTokens: 16_384,
    },
  };
}
