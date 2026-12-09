import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  fetch: vi.fn(),
  listManagedCoreCallableModels: vi.fn(),
  listNativeOpenAIChatModels: vi.fn(),
  listSub2ApiKeyCallableModels: vi.fn(),
  listOpenRouterByokModelCatalog: vi.fn(),
  managedConfig: null as null | Record<string, unknown>,
}));

vi.mock("#/lib/sub2api-managed-client.server", () => ({
  readManagedCoreConfig: () => mocks.managedConfig,
}));

vi.mock("#/lib/ai/runtime-model-sources/sub2api-managed.server", () => ({
  listManagedCoreCallableModels: mocks.listManagedCoreCallableModels,
}));

vi.mock("#/lib/ai/runtime-model-sources/openrouter.server", () => ({
  listOpenRouterByokModelCatalog: mocks.listOpenRouterByokModelCatalog,
}));

vi.mock("#/lib/ai/runtime-model-sources/openai-native.server", () => ({
  listNativeOpenAIChatModels: mocks.listNativeOpenAIChatModels,
}));

vi.mock("#/lib/ai/runtime-model-sources/sub2api-key.server", () => ({
  listSub2ApiKeyCallableModels: mocks.listSub2ApiKeyCallableModels,
}));

import {
  AUTO_ROUTER_MODEL,
  gatewayModels,
} from "#/lib/ai/models";
import {
  CallableGatewayCatalogAuthorizationError,
  GATEWAY_STATIC_MODEL_CATALOG_OBSERVED_AT,
  listCallableGatewayModelCatalog,
} from "#/lib/ai/runtime-model-catalog.server";

const context = {
  apiKeyHash: "gateway_key_hash",
  userId: "user_1",
  workspaceId: "workspace_1",
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal("fetch", mocks.fetch);
  mocks.managedConfig = null;
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("callable gateway catalog source policy", () => {
  it('uses the native account intersection instead of widening to the static registry', async () => {
    vi.stubEnv('LOCAL_NATIVE_OPENAI_CATALOG_ENABLED', 'true')
    const native = [{ ...gatewayModels[0], catalogObservedAt: '2026-10-31T00:00:00.000Z' }]
    mocks.listNativeOpenAIChatModels.mockResolvedValue(native)
    const catalog = await listCallableGatewayModelCatalog(context, { sourcePolicy: 'exclude_workspace_byok' })
    expect(catalog.models).toEqual(native)
    expect(catalog.source).toBe('native_account')
    expect(catalog.count.filtersApplied).toContain('native_openai_account_visibility')
    expect(mocks.listOpenRouterByokModelCatalog).not.toHaveBeenCalled()
  })

  it('rechecks authorization before contacting the native account catalog', async () => {
    vi.stubEnv('LOCAL_NATIVE_OPENAI_CATALOG_ENABLED', 'true')
    const authorize = vi.fn().mockResolvedValue('deny')
    await expect(listCallableGatewayModelCatalog(context, { authorizeBeforeExternalWork: authorize }))
      .rejects.toBeInstanceOf(CallableGatewayCatalogAuthorizationError)
    expect(authorize).toHaveBeenCalledWith('platform_account')
    expect(mocks.listNativeOpenAIChatModels).not.toHaveBeenCalled()
  })

  it('uses the exact configured Sub2API key inventory instead of the native or public catalog', async () => {
    vi.stubEnv('LOCAL_SUB2API_CATALOG_ENABLED', 'true')
    const sub2api = [{ ...gatewayModels.find(model => model.id === 'openai/gpt-6-astra')!, catalogObservedAt: '2026-10-31T00:00:00.000Z' }]
    mocks.listSub2ApiKeyCallableModels.mockResolvedValue(sub2api)
    const catalog = await listCallableGatewayModelCatalog(context, { sourcePolicy: 'exclude_workspace_byok' })
    expect(catalog.models).toEqual(sub2api)
    expect(catalog.source).toBe('sub2api_account')
    expect(catalog.count.filtersApplied).toContain('sub2api_user_key_model_visibility')
    expect(mocks.listNativeOpenAIChatModels).not.toHaveBeenCalled()
    expect(mocks.listOpenRouterByokModelCatalog).not.toHaveBeenCalled()
  })

  it("excludes Workspace BYOK loading and network access when managed mode is unavailable", async () => {
    const catalog = await listCallableGatewayModelCatalog(context, {
      sourcePolicy: "exclude_workspace_byok",
    });

    expect(catalog).toEqual({
      count: {
        deduplicated: 0,
        filtersApplied: ["workspace_byok_excluded_by_source_policy"],
        inputRowsBasis:
          "after_source_eligibility_before_exact_model_id_deduplication",
        local: gatewayModels.length + 1,
        preDedupe: gatewayModels.length + 1,
        runtime: 0,
      },
      models: [...gatewayModels, AUTO_ROUTER_MODEL].map((model) => ({
        ...model,
        catalogObservedAt: GATEWAY_STATIC_MODEL_CATALOG_OBSERVED_AT,
      })),
      source: "local",
    });
    expect(mocks.listOpenRouterByokModelCatalog).not.toHaveBeenCalled();
    expect(mocks.fetch).not.toHaveBeenCalled();
  });

  it("continues to use the managed source when managed mode is configured", async () => {
    mocks.managedConfig = { instanceId: "managed_fixture" };
    const managedModels = [
      {
        ...gatewayModels[0],
        catalogObservedAt: "2026-09-27T00:00:00.000Z",
      },
    ];
    mocks.listManagedCoreCallableModels.mockResolvedValue(managedModels);

    const catalog = await listCallableGatewayModelCatalog(context, {
      sourcePolicy: "exclude_workspace_byok",
    });

    expect(catalog.source).toBe("managed_account");
    expect(catalog.models).toEqual(managedModels);
    expect(mocks.listManagedCoreCallableModels).toHaveBeenCalledWith(context, {
      config: mocks.managedConfig,
    });
    expect(mocks.listOpenRouterByokModelCatalog).not.toHaveBeenCalled();
    expect(mocks.fetch).not.toHaveBeenCalled();
  });

  it("defaults to the legacy Workspace BYOK catalog behavior", async () => {
    const runtimeModel = {
      ...gatewayModels[0],
      id: "openrouter/runtime-only",
      upstreamModel: "runtime-only",
      catalogObservedAt: "2026-09-27T00:00:00.000Z",
    };
    mocks.listOpenRouterByokModelCatalog.mockResolvedValue({
      inputRows: 1,
      models: [runtimeModel],
      rowsDeduplicated: 0,
    });

    const catalog = await listCallableGatewayModelCatalog(context);

    expect(mocks.listOpenRouterByokModelCatalog).toHaveBeenCalledOnce();
    expect(mocks.listOpenRouterByokModelCatalog).toHaveBeenCalledWith(context);
    expect(catalog.source).toBe("session_byok");
    expect(catalog.models).toContainEqual(runtimeModel);
  });

  it("authorizes immediately before managed credential and network work", async () => {
    mocks.managedConfig = { instanceId: "managed_fixture" };
    const authorizeBeforeExternalWork = vi.fn().mockResolvedValue("deny");

    await expect(
      listCallableGatewayModelCatalog(context, {
        authorizeBeforeExternalWork,
      }),
    ).rejects.toBeInstanceOf(CallableGatewayCatalogAuthorizationError);
    expect(authorizeBeforeExternalWork).toHaveBeenCalledWith(
      "managed_account",
    );
    expect(mocks.listManagedCoreCallableModels).not.toHaveBeenCalled();
    expect(mocks.listOpenRouterByokModelCatalog).not.toHaveBeenCalled();
    expect(mocks.fetch).not.toHaveBeenCalled();
  });

  it("does not treat a Workspace-BYOK exclusion as managed authorization", async () => {
    mocks.managedConfig = { instanceId: "managed_fixture" };

    await expect(
      listCallableGatewayModelCatalog(context, {
        authorizeBeforeExternalWork: async () => "exclude_workspace_byok",
      }),
    ).rejects.toBeInstanceOf(CallableGatewayCatalogAuthorizationError);
    expect(mocks.listManagedCoreCallableModels).not.toHaveBeenCalled();
    expect(mocks.fetch).not.toHaveBeenCalled();
  });

  it("turns a fresh developer decision into a local-only catalog", async () => {
    const authorizeBeforeExternalWork = vi
      .fn()
      .mockResolvedValue("exclude_workspace_byok");

    const catalog = await listCallableGatewayModelCatalog(context, {
      authorizeBeforeExternalWork,
    });

    expect(authorizeBeforeExternalWork).toHaveBeenCalledWith("workspace_byok");
    expect(catalog.source).toBe("local");
    expect(catalog.count.filtersApplied).toEqual([
      "workspace_byok_excluded_by_fresh_authorization",
    ]);
    expect(mocks.listOpenRouterByokModelCatalog).not.toHaveBeenCalled();
    expect(mocks.fetch).not.toHaveBeenCalled();
  });

  it("fails closed when the external authorization callback throws", async () => {
    await expect(
      listCallableGatewayModelCatalog(context, {
        authorizeBeforeExternalWork: async () => {
          throw new Error("sensitive authorization failure");
        },
      }),
    ).rejects.toBeInstanceOf(CallableGatewayCatalogAuthorizationError);
    expect(mocks.listOpenRouterByokModelCatalog).not.toHaveBeenCalled();
  });
});


it("limits callable model discovery for a signed-in user independently of key scope", async () => {
  vi.stubEnv("PLATFORM_ALLOWED_MODELS", "openai/gpt-4.1-mini,openai/gpt-4.1");
  const catalog = await listCallableGatewayModelCatalog(context, { sourcePolicy: "exclude_workspace_byok" });
  expect(catalog.models.map(model => model.id).sort()).toEqual(["openai/gpt-4.1", "openai/gpt-4.1-mini"]);
  expect(catalog.count.filtersApplied).toContain("platform_model_allowlist");
  expect(catalog.count.preDedupe).toBe(catalog.models.length + catalog.count.deduplicated);
});
