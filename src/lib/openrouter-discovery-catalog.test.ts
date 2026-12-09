import { mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, describe, expect, it } from "vitest";

import {
  findGatewayModel,
  gatewayModels,
  listOpenAICompatibleModels,
} from "#/lib/ai/models";
import { handleOpenRouterDiscoveryCatalogRequest } from "#/lib/openrouter-discovery-catalog-api.server";
import {
  buildOpenRouterDiscoverySnapshot,
  buildOpenRouterDiscoverySnapshotFromLists,
  findOpenRouterDiscoveryModel,
  OPENROUTER_DISCOVERY_COUNT_URL,
  OPENROUTER_DISCOVERY_LIST_URL,
  OPENROUTER_DISCOVERY_LIST_URLS,
  parseOpenRouterDiscoverySnapshot,
  readOpenRouterDiscoveryModels,
} from "#/lib/openrouter-discovery-catalog";
import { syncOpenRouterDiscoveryCatalog } from "#/lib/openrouter-discovery-catalog.server";
import { openRouterDiscoverySnapshot } from "#/lib/openrouter-discovery-catalog.snapshot";

const temporaryDirectories: Array<string> = [];

afterEach(async () => {
  await Promise.all(
    temporaryDirectories
      .splice(0)
      .map((directory) => rm(directory, { force: true, recursive: true })),
  );
});

describe("OpenRouter discovery catalog", () => {
  it("parses the current discovery snapshot", () => {
    expect(
      parseOpenRouterDiscoverySnapshot(openRouterDiscoverySnapshot),
    ).toEqual(openRouterDiscoverySnapshot);
  });

  it.each([
    ["the legacy data envelope", () => ({ data: fixtureSnapshot().models })],
    ["null models", () => ({ ...fixtureSnapshot(), models: null })],
    [
      "an unsupported schema version",
      () => ({ ...fixtureSnapshot(), schemaVersion: 2 }),
    ],
    [
      "a model without architecture",
      () => fixtureSnapshotMissing("architecture"),
    ],
    [
      "a model without architecture.outputModalities",
      () =>
        fixtureSnapshotWithModel((model) => {
          const architecture = model.architecture as Record<string, unknown>;
          delete architecture.outputModalities;
        }),
    ],
    ["a model without pricing", () => fixtureSnapshotMissing("pricing")],
    ["a model without links", () => fixtureSnapshotMissing("links")],
    [
      "a model without links.details",
      () =>
        fixtureSnapshotWithModel((model) => {
          const links = model.links as Record<string, unknown>;
          delete links.details;
        }),
    ],
  ])("rejects %s", (_case, payload) => {
    expect(() => parseOpenRouterDiscoverySnapshot(payload())).toThrow();
  });

  it("preserves decimal pricing and marks every model discovery-only", () => {
    const snapshot = buildOpenRouterDiscoverySnapshot({
      countPayload: { data: { count: 2 } },
      fetchedAt: "2026-07-16T00:00:00.000Z",
      listPayload: {
        data: [fixtureModel("vendor/zeta"), fixtureModel("vendor/alpha")],
      },
    });

    expect(snapshot.sourceCount).toBe(2);
    expect(snapshot.models.map((model) => model.id)).toEqual([
      "vendor/alpha",
      "vendor/zeta",
    ]);
    expect(snapshot.models[0]?.availability).toBe("discovery_only");
    expect(snapshot.models[0]?.pricing).toEqual({
      completion: "0.000002",
      overrides: [{ min_prompt_tokens: 100_000, prompt: "0.000002" }],
      prompt: "0.000001",
    });
  });

  it("preserves optional detail fields using their official API shapes", () => {
    const model = readOpenRouterDiscoveryModels({
      data: [
        {
          ...fixtureModel("moonshotai/kimi-k3"),
          benchmarks: {
            artificial_analysis: {
              agentic_index: 50.1,
              coding_index: 76.2,
              intelligence_index: 57.1,
            },
            design_arena: [],
          },
          default_parameters: {
            frequency_penalty: null,
            temperature: null,
            top_p: 0.95,
          },
          hugging_face_id: "moonshotai/Kimi-K3",
          knowledge_cutoff: "2025-12-31",
          reasoning: {
            default_enabled: true,
            mandatory: true,
            supported_efforts: ["max"],
          },
          supported_voices: ["voice-alpha", "voice-beta"],
        },
      ],
    })[0]!;

    expect(model.benchmarks).toEqual({
      artificial_analysis: {
        agentic_index: 50.1,
        coding_index: 76.2,
        intelligence_index: 57.1,
      },
      design_arena: [],
    });
    expect(model.reasoning).toEqual({
      default_enabled: true,
      mandatory: true,
      supported_efforts: ["max"],
    });
    expect(model.knowledgeCutoff).toBe("2025-12-31");
    expect(model.huggingFaceId).toBe("moonshotai/Kimi-K3");
    expect(model.defaultParameters).toEqual({
      frequency_penalty: null,
      temperature: null,
      top_p: 0.95,
    });
    expect(model.supportedVoices).toEqual(["voice-alpha", "voice-beta"]);

    const parsed = parseOpenRouterDiscoverySnapshot({
      availability: "discovery_only",
      fetchedAt: "2026-07-16T00:00:00.000Z",
      models: [model],
      schemaVersion: 1,
      source: {
        countUrl: OPENROUTER_DISCOVERY_COUNT_URL,
        listUrl: OPENROUTER_DISCOVERY_LIST_URL,
      },
      sourceCount: 1,
    });
    expect(parsed.models[0]).toEqual(model);
  });

  it("distinguishes missing detail fields from official null and empty values", () => {
    const missing = readOpenRouterDiscoveryModels({
      data: [fixtureModel("vendor/missing")],
    })[0]!;
    expect(missing).not.toHaveProperty("benchmarks");
    expect(missing).not.toHaveProperty("reasoning");
    expect(missing).not.toHaveProperty("knowledgeCutoff");
    expect(missing).not.toHaveProperty("huggingFaceId");
    expect(missing).not.toHaveProperty("defaultParameters");
    expect(missing).not.toHaveProperty("supportedVoices");

    const explicitEmpty = readOpenRouterDiscoveryModels({
      data: [
        {
          ...fixtureModel("vendor/empty"),
          benchmarks: {},
          default_parameters: {},
          hugging_face_id: null,
          knowledge_cutoff: null,
          reasoning: null,
          supported_voices: [],
        },
      ],
    })[0]!;
    expect(explicitEmpty.benchmarks).toEqual({});
    expect(explicitEmpty.reasoning).toBeNull();
    expect(explicitEmpty.knowledgeCutoff).toBeNull();
    expect(explicitEmpty.huggingFaceId).toBeNull();
    expect(explicitEmpty.defaultParameters).toEqual({});
    expect(explicitEmpty.supportedVoices).toEqual([]);
  });

  it("merges every official output-modality catalog without duplicate models", () => {
    const snapshot = buildOpenRouterDiscoverySnapshotFromLists({
      fetchedAt: "2026-07-16T00:00:00.000Z",
      listPayloads: [
        {
          data: [fixtureModel("vendor/text"), fixtureModel("vendor/shared")],
        },
        {
          data: [fixtureModel("vendor/speech"), fixtureModel("vendor/shared")],
        },
      ],
    });

    expect(snapshot.sourceCount).toBe(3);
    expect(snapshot.models.map((model) => model.id)).toEqual([
      "vendor/shared",
      "vendor/speech",
      "vendor/text",
    ]);
    expect(findOpenRouterDiscoveryModel(snapshot, "vendor/speech")?.name).toBe(
      "vendor/speech",
    );
    expect(findOpenRouterDiscoveryModel(snapshot, "vendor/missing")).toBeNull();
  });

  it("merges complementary detail facts for the same model", () => {
    const first = {
      ...fixtureModel("vendor/shared-details"),
      architecture: {
        ...fixtureModel("vendor/shared-details").architecture,
        output_modalities: ["text"],
      },
      benchmarks: {
        artificial_analysis: { coding_index: 71.4 },
        design_arena: [],
      },
      default_parameters: {
        temperature: null,
        top_p: 0.9,
      },
      hugging_face_id: null,
      knowledge_cutoff: null,
      reasoning: {
        mandatory: true,
      },
      supported_voices: ["voice-alpha"],
    };
    const second = {
      ...fixtureModel("vendor/shared-details"),
      architecture: {
        ...fixtureModel("vendor/shared-details").architecture,
        output_modalities: ["speech"],
      },
      benchmarks: {
        artificial_analysis: {
          agentic_index: 45.6,
          coding_index: 71.4,
        },
      },
      default_parameters: {
        temperature: 0.7,
        top_k: 40,
      },
      hugging_face_id: "vendor/shared-details",
      knowledge_cutoff: "2026-01-01",
      reasoning: {
        default_enabled: true,
        supported_efforts: ["high", "medium"],
      },
      supported_voices: ["voice-beta", "voice-alpha"],
    };

    const model = buildOpenRouterDiscoverySnapshotFromLists({
      fetchedAt: "2026-07-16T00:00:00.000Z",
      listPayloads: [{ data: [first] }, { data: [second] }],
    }).models[0]!;

    expect(model.architecture.outputModalities).toEqual(["text", "speech"]);
    expect(model.benchmarks).toEqual({
      artificial_analysis: {
        agentic_index: 45.6,
        coding_index: 71.4,
      },
      design_arena: [],
    });
    expect(model.reasoning).toEqual({
      default_enabled: true,
      mandatory: true,
      supported_efforts: ["high", "medium"],
    });
    expect(model.knowledgeCutoff).toBe("2026-01-01");
    expect(model.huggingFaceId).toBe("vendor/shared-details");
    expect(model.defaultParameters).toEqual({
      temperature: 0.7,
      top_k: 40,
      top_p: 0.9,
    });
    expect(model.supportedVoices).toEqual(["voice-alpha", "voice-beta"]);
  });

  it("rejects invalid optional detail shapes", () => {
    for (const [field, value] of [
      ["benchmarks", []],
      ["reasoning", "mandatory"],
      ["knowledge_cutoff", 2025],
      ["hugging_face_id", false],
      ["default_parameters", Number.NaN],
      ["supported_voices", ["voice-alpha", 2]],
    ] as const) {
      expect(() =>
        readOpenRouterDiscoveryModels({
          data: [
            { ...fixtureModel(`vendor/invalid-${field}`), [field]: value },
          ],
        }),
      ).toThrow();
    }
  });

  it("rejects list/count drift and duplicate IDs", () => {
    expect(() =>
      buildOpenRouterDiscoverySnapshot({
        countPayload: { data: { count: 2 } },
        fetchedAt: "2026-07-16T00:00:00.000Z",
        listPayload: { data: [fixtureModel("vendor/only")] },
      }),
    ).toThrow("list/count mismatch");

    expect(() =>
      buildOpenRouterDiscoverySnapshot({
        countPayload: { data: { count: 2 } },
        fetchedAt: "2026-07-16T00:00:00.000Z",
        listPayload: {
          data: [fixtureModel("vendor/same"), fixtureModel("vendor/same")],
        },
      }),
    ).toThrow("IDs must be unique");
  });

  it("keeps last-known-good output when validation fails", async () => {
    const directory = await mkdtemp(join(tmpdir(), "openrouter-discovery-"));
    temporaryDirectories.push(directory);
    const outputPath = join(directory, "snapshot.ts");
    await writeFile(outputPath, "last-known-good", "utf8");

    await expect(
      syncOpenRouterDiscoveryCatalog({
        fetchImpl: fixtureFetch({
          count: 2,
          failUrl: OPENROUTER_DISCOVERY_LIST_URLS[3],
          models: [fixtureModel("vendor/one")],
        }),
        fetchedAt: "2026-07-16T00:00:00.000Z",
        outputPath,
      }),
    ).rejects.toThrow("discovery sync failed");

    await expect(readFile(outputPath, "utf8")).resolves.toBe("last-known-good");
    await expect(readdir(directory)).resolves.toEqual(["snapshot.ts"]);
  });

  it("atomically writes valid output without changing routability", async () => {
    const directory = await mkdtemp(join(tmpdir(), "openrouter-discovery-"));
    temporaryDirectories.push(directory);
    const outputPath = join(directory, "snapshot.ts");
    const discoveryOnlyId = "vendor/discovery-only";

    const result = await syncOpenRouterDiscoveryCatalog({
      fetchImpl: fixtureFetch({
        count: 1,
        models: [fixtureModel(discoveryOnlyId)],
      }),
      fetchedAt: "2026-07-16T00:00:00.000Z",
      outputPath,
    });

    expect(result.wrote).toBe(true);
    expect(await readFile(outputPath, "utf8")).toContain(discoveryOnlyId);
    expect(await readdir(directory)).toEqual(["snapshot.ts"]);
    expect(findGatewayModel(discoveryOnlyId)).toBeNull();
  });

  it("publishes 300+ reference rows without widening the routable inventory", async () => {
    const referenceIds = openRouterDiscoverySnapshot.models.map(
      (model) => model.id,
    );
    const routableIds = listOpenAICompatibleModels().data.map(
      (model) => model.id,
    );
    const discoveryOnlyId = referenceIds.find((id) => !findGatewayModel(id));

    expect(openRouterDiscoverySnapshot.availability).toBe("discovery_only");
    expect(openRouterDiscoverySnapshot.sourceCount).toBe(referenceIds.length);
    expect(new Set(referenceIds).size).toBe(referenceIds.length);
    expect(referenceIds.length).toBeGreaterThan(300);
    expect(routableIds).toEqual(gatewayModels.map((model) => model.id));
    expect(discoveryOnlyId).toBeDefined();
    expect(routableIds).not.toContain(discoveryOnlyId);
    expect(findGatewayModel(discoveryOnlyId)).toBeNull();

    const response = handleOpenRouterDiscoveryCatalogRequest();
    expect(response.headers.get("x-model-availability")).toBe("discovery_only");
    expect(response.headers.get("x-model-catalog-tier")).toBe("discovered");
    expect(response.headers.get("x-model-live-verification")).toBe("unknown");
    await expect(response.json()).resolves.toMatchObject({
      availability: "discovery_only",
      catalog_contract: {
        count: {
          basis: "public_discovery_snapshot",
          returned: referenceIds.length,
          input_rows: null,
          rows_deduplicated: null,
        },
        tier: "discovered",
      },
      models: expect.arrayContaining([
        expect.objectContaining({
          catalog_evidence: {
            discovered: expect.objectContaining({
              source: "openrouter_public_catalog",
            }),
            eligible: null,
            live_verified: null,
            scope: { kind: "public" },
            tier: "discovered",
          },
        }),
      ]),
      sourceCount: referenceIds.length,
    });
  });
});

function fixtureFetch(input: {
  count: number;
  failUrl?: string;
  models: Array<unknown>;
}) {
  return (async (request: RequestInfo | URL) => {
    const url = String(request);
    if (url === input.failUrl) {
      return new Response(null, { status: 503 });
    }
    if (
      url === OPENROUTER_DISCOVERY_LIST_URL ||
      OPENROUTER_DISCOVERY_LIST_URLS.includes(url)
    ) {
      return Response.json({ data: input.models });
    }
    if (url === OPENROUTER_DISCOVERY_COUNT_URL) {
      return Response.json({ data: { count: input.count } });
    }
    return new Response(null, { status: 404 });
  }) as typeof fetch;
}

function fixtureSnapshot() {
  return buildOpenRouterDiscoverySnapshot({
    countPayload: { data: { count: 1 } },
    fetchedAt: "2026-07-16T00:00:00.000Z",
    listPayload: { data: [fixtureModel("vendor/fixture")] },
  });
}

function fixtureSnapshotMissing(field: string) {
  return fixtureSnapshotWithModel((model) => {
    delete model[field];
  });
}

function fixtureSnapshotWithModel(
  mutate: (model: Record<string, unknown>) => void,
) {
  const snapshot = structuredClone(fixtureSnapshot()) as unknown as Record<
    string,
    unknown
  >;
  const models = snapshot.models as Array<Record<string, unknown>>;
  mutate(models[0]!);
  return snapshot;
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
    canonical_slug: `${id}-20260716`,
    context_length: 128_000,
    created: 1_784_000_000,
    description: `${id} reference model`,
    expiration_date: null,
    id,
    links: { details: `/api/v1/models/${id}-20260716/endpoints` },
    name: id,
    pricing: {
      completion: "0.000002",
      overrides: [{ min_prompt_tokens: 100_000, prompt: "0.000002" }],
      prompt: "0.000001",
    },
    supported_parameters: ["max_tokens", "tools"],
    top_provider: {
      context_length: 128_000,
      is_moderated: false,
      max_completion_tokens: 32_000,
    },
  };
}
