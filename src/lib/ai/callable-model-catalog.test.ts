import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  parseCallableModelCatalogSnapshot,
  readEvidenceBackedEligibleModels,
} from "#/lib/ai/callable-model-catalog";
import { gatewayModels } from "#/lib/ai/models";

describe("parseCallableModelCatalogSnapshot", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-09-10T01:00:00.000Z"));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it.each(["bytedance-seed", "tencent", "qwen", "baidu", "z-ai"])(
    "accepts callable model provider %s",
    (provider) => {
      const snapshot = parseCallableModelCatalogSnapshot({
        data: [
          {
            capabilities: {
              contextWindow: 32_768,
              input: ["text"],
              output: ["text"],
            },
            categories: ["text"],
            id: `${provider}/model`,
            name: "Provider model",
            ownedBy: provider,
            pricing: {
              inputPerMillionUsd: 0.25,
              outputPerMillionUsd: 0.5,
            },
            provider,
            supportedParameters: ["stream"],
            upstreamModel: `${provider}/model`,
          },
        ],
        source: "session_byok",
      });

      expect(snapshot.data[0]?.provider).toBe(provider);
    },
  );

  it("accepts a server-authenticated callable catalog", () => {
    const observedAt = "2026-09-10T01:00:00.000Z";
    const snapshot = parseCallableModelCatalogSnapshot({
      catalog_contract: {
        count: {
          basis: "workspace_eligible_catalog",
          filters_applied: [],
          input_rows_basis:
            "after_source_eligibility_before_exact_model_id_deduplication",
          returned: gatewayModels.length + 1,
          input_rows: gatewayModels.length + 1,
          rows_deduplicated: 0,
        },
        observed_at: observedAt,
        schema_version: 1,
        tier: "eligible",
      },
      data: [
        ...gatewayModels.map((model) => ({
          ...model,
          catalog_evidence: eligibleEvidence(observedAt, false),
        })),
        {
          billingMode: "external_byok",
          catalogCreatedAt: 1788998400000,
          capabilities: {
            contextWindow: 32_768,
            input: ["text"],
            output: ["text"],
          },
          categories: ["text"],
          id: "fixture/runtime-model",
          name: "Runtime model",
          ownedBy: "fixture",
          pricing: {
            inputPerMillionUsd: 0.25,
            outputPerMillionUsd: 0.5,
          },
          provider: "openrouter",
          supportedParameters: ["stream", "tools"],
          upstreamModel: "fixture/runtime-model",
          catalog_evidence: eligibleEvidence(observedAt, true),
        },
      ],
      source: "session_byok",
      workspace_id: "workspace-1",
    });

    expect(snapshot.source).toBe("session_byok");
    expect(snapshot.catalogContract?.count.returned).toBe(
      gatewayModels.length + 1,
    );
    expect(snapshot.data).toHaveLength(gatewayModels.length + 1);
    expect(snapshot.data.at(-1)?.catalogCreatedAt).toBe(1788998400000);
    expect(snapshot.data.at(-1)?.billingMode).toBe("external_byok");
    expect(snapshot.data.at(-1)?.catalogEvidence).toMatchObject({
      eligible: { source: "openrouter_user_catalog" },
      live_verified: null,
      scope: { kind: "workspace", workspace_id: "workspace-1" },
    });
    expect(readEvidenceBackedEligibleModels(snapshot)).toHaveLength(
      gatewayModels.length + 1,
    );
  });

  it("does not promote legacy or evidence-less rows to eligible", () => {
    const legacy = parseCallableModelCatalogSnapshot({
      data: gatewayModels,
      source: "local",
    });
    expect(readEvidenceBackedEligibleModels(legacy)).toBeNull();
  });

  it("accepts managed-account evidence and rejects managed rows labeled as static", () => {
    const observedAt = "2026-09-10T01:00:00.000Z";
    const contract = {
      count: {
        basis: "workspace_eligible_catalog",
        filters_applied: ["native_models_endpoint_visibility"],
        input_rows_basis:
          "after_source_eligibility_before_exact_model_id_deduplication",
        input_rows: 1,
        rows_deduplicated: 0,
        returned: 1,
      },
      observed_at: observedAt,
      schema_version: 1,
      tier: "eligible",
    };
    const managedEvidence = {
      discovered: {
        observed_at: observedAt,
        source: "sub2api_user_catalog",
      },
      eligible: {
        observed_at: observedAt,
        source: "sub2api_user_catalog",
      },
      live_verified: null,
      scope: { kind: "workspace", workspace_id: "workspace-1" },
      tier: "eligible",
    };
    const snapshot = parseCallableModelCatalogSnapshot({
      catalog_contract: contract,
      data: [{ ...gatewayModels[0], catalog_evidence: managedEvidence }],
      source: "managed_account",
      workspace_id: "workspace-1",
    });

    expect(snapshot.source).toBe("managed_account");
    expect(snapshot.data[0].catalogEvidence?.eligible?.source).toBe(
      "sub2api_user_catalog",
    );
    expect(() =>
      parseCallableModelCatalogSnapshot({
        catalog_contract: contract,
        data: [
          {
            ...gatewayModels[0],
            catalog_evidence: eligibleEvidence(observedAt, false),
          },
        ],
        source: "managed_account",
        workspace_id: "workspace-1",
      }),
    ).toThrow(/source does not match/);
  });

  it("rejects duplicate, malformed, or public-discovery rows", () => {
    expect(() =>
      parseCallableModelCatalogSnapshot({
        data: [gatewayModels[0], gatewayModels[0]],
        source: "session_byok",
      }),
    ).toThrow(/unique/);
    expect(() =>
      parseCallableModelCatalogSnapshot({
        data: [{ id: "public/discovery-only" }],
        source: "session_byok",
      }),
    ).toThrow();
    expect(() =>
      parseCallableModelCatalogSnapshot({
        data: gatewayModels,
        source: "public_discovery",
      }),
    ).toThrow(/source/);
  });

  it("rejects invented live verification and misleading counts", () => {
    const observedAt = "2026-09-10T01:00:00.000Z";
    const model = {
      ...gatewayModels[0],
      catalog_evidence: {
        ...eligibleEvidence(observedAt, false),
        live_verified: {
          freshness: "fresh",
          max_age_seconds: 86_400,
          source: "provider_registry",
          verified_at: observedAt,
        },
      },
    };
    const contract = {
      count: {
        basis: "workspace_eligible_catalog",
        filters_applied: [],
        input_rows_basis:
          "after_source_eligibility_before_exact_model_id_deduplication",
        returned: 1,
        input_rows: 1,
        rows_deduplicated: 0,
      },
      observed_at: observedAt,
      schema_version: 1,
      tier: "eligible",
    };
    expect(() =>
      parseCallableModelCatalogSnapshot({
        catalog_contract: contract,
        data: [model],
        source: "local",
        workspace_id: "workspace-1",
      }),
    ).toThrow(/successful gateway request/);
    expect(() =>
      parseCallableModelCatalogSnapshot({
        catalog_contract: {
          ...contract,
          count: { ...contract.count, returned: 2 },
        },
        data: [
          { ...model, catalog_evidence: eligibleEvidence(observedAt, false) },
        ],
        source: "local",
        workspace_id: "workspace-1",
      }),
    ).toThrow(/contract|count/);
  });

  it("rejects workspace drift and unsupported contract fields", () => {
    const observedAt = "2026-09-10T01:00:00.000Z";
    const base = {
      catalog_contract: {
        count: {
          basis: "workspace_eligible_catalog",
          filters_applied: [],
          input_rows_basis:
            "after_source_eligibility_before_exact_model_id_deduplication",
          input_rows: 1,
          rows_deduplicated: 0,
          returned: 1,
        },
        observed_at: observedAt,
        schema_version: 1,
        tier: "eligible",
      },
      data: [
        {
          ...gatewayModels[0],
          catalog_evidence: eligibleEvidence(observedAt, false),
        },
      ],
      source: "local",
      workspace_id: "workspace-1",
    };
    expect(() =>
      parseCallableModelCatalogSnapshot(base, {
        expectedWorkspaceId: "workspace-2",
      }),
    ).toThrow(/workspace/);
    expect(() =>
      parseCallableModelCatalogSnapshot({ ...base, unexpected: true }),
    ).toThrow(/unsupported/);
    expect(() =>
      parseCallableModelCatalogSnapshot({
        ...base,
        data: [
          {
            ...gatewayModels[0],
            catalog_evidence: {
              ...eligibleEvidence(observedAt, false),
              scope: { kind: "workspace", workspace_id: "workspace-2" },
            },
          },
        ],
      }),
    ).toThrow(/workspace/);
    expect(() =>
      parseCallableModelCatalogSnapshot({
        ...base,
        data: [
          {
            ...gatewayModels[0],
            catalog_evidence: {
              ...eligibleEvidence(observedAt, false),
              live_verified: {
                freshness: "fresh",
                generation_id: "generation-1",
                max_age_seconds: 86_400,
                model_id: "different/model",
                provider: gatewayModels[0].provider,
                provider_request_id: "provider-request-1",
                source: "successful_gateway_request",
                usage_event_id: "generation-1",
                verified_at: observedAt,
              },
            },
          },
        ],
      }),
    ).toThrow(/model row/);
  });
});

function eligibleEvidence(observedAt: string, isByok: boolean) {
  const source = isByok ? "openrouter_user_catalog" : "gateway_static_registry";
  return {
    discovered: { observed_at: observedAt, source },
    eligible: { observed_at: observedAt, source },
    live_verified: null,
    scope: { kind: "workspace", workspace_id: "workspace-1" },
    tier: "eligible",
  };
}
