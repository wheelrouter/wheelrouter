import { filterPlatformCallableModels } from '#/lib/platform-model-policy.server';
import {
  AUTO_ROUTER_MODEL,
  findGatewayModel,
  findGatewayModelInCatalog,
  gatewayModels,
  type GatewayModel,
} from "#/lib/ai/models";
import type { RuntimeModelCatalogContext } from "#/lib/ai/runtime-model-catalog";
import { readManagedCoreConfig } from "#/lib/sub2api-managed-client.server";

export type CallableGatewayCatalog = {
  count: {
    deduplicated: number;
    filtersApplied: Array<string>;
    inputRowsBasis: "after_source_eligibility_before_exact_model_id_deduplication";
    local: number;
    preDedupe: number;
    runtime: number;
  };
  models: Array<GatewayModel & { catalogObservedAt: string }>;
  source: "local" | "native_account" | "sub2api_account" | "managed_account" | "session_byok";
};

export type CallableGatewayCatalogSourcePolicy =
  | "exclude_workspace_byok"
  | "legacy_full";

export type CallableGatewayCatalogExternalSource =
  | "platform_account"
  | "managed_account"
  | "workspace_byok";

export type CallableGatewayCatalogExternalWorkDecision =
  | "allow"
  | "deny"
  | "exclude_workspace_byok";

export class CallableGatewayCatalogAuthorizationError extends Error {
  constructor() {
    super("Callable model catalog authorization failed.");
    this.name = "CallableGatewayCatalogAuthorizationError";
  }
}

export type CallableGatewayCatalogOptions = {
  authorizeBeforeExternalWork?: (
    source: CallableGatewayCatalogExternalSource,
  ) => Promise<CallableGatewayCatalogExternalWorkDecision>;
  sourcePolicy?: CallableGatewayCatalogSourcePolicy;
};

export const GATEWAY_STATIC_MODEL_CATALOG_OBSERVED_AT =
  "2026-09-10T00:00:00.000Z";

export async function listCallableGatewayModels(
  context?: RuntimeModelCatalogContext | null,
  options: CallableGatewayCatalogOptions = {},
) {
  return (await listCallableGatewayModelCatalog(context, options)).models;
}

export async function listCallableGatewayModelCatalog(
  context?: RuntimeModelCatalogContext | null,
  options: CallableGatewayCatalogOptions = {},
): Promise<CallableGatewayCatalog> {
  const catalog = await listSourceFilteredCallableGatewayModelCatalog(context, options);
  const filters = [
    ...(process.env.LOCAL_NATIVE_OPENAI_CATALOG_ENABLED === 'true' && catalog.source !== 'managed_account'
      ? ['native_openai_account_visibility', 'implemented_native_chat_endpoint', 'known_text_token_pricing']
      : []),
    ...(process.env.LOCAL_SUB2API_CATALOG_ENABLED === 'true' && catalog.source !== 'managed_account'
      ? ['sub2api_user_key_model_visibility', 'implemented_text_chat_adapter']
      : []),
    ...(process.env.PLATFORM_ALLOWED_MODELS !== undefined ? ['platform_model_allowlist'] : []),
  ];
  if (!filters.length) return catalog;
  return {
    ...catalog,
    count: { ...catalog.count, filtersApplied: [...catalog.count.filtersApplied, ...filters] },
  };
}

async function listSourceFilteredCallableGatewayModelCatalog(
  context?: RuntimeModelCatalogContext | null,
  options: CallableGatewayCatalogOptions = {},
): Promise<CallableGatewayCatalog> {
  // Chat's plugin pipeline resolves this virtual ID before provider dispatch.
  const nativeCatalogEnabled = process.env.LOCAL_NATIVE_OPENAI_CATALOG_ENABLED === 'true';
  const sub2ApiCatalogEnabled = process.env.LOCAL_SUB2API_CATALOG_ENABLED === 'true';
  if (nativeCatalogEnabled && sub2ApiCatalogEnabled) throw new Error('local_provider_catalog_configuration_invalid');
  if (nativeCatalogEnabled || sub2ApiCatalogEnabled) await requireCatalogExternalWorkAuthorization(options, 'platform_account');
  const localModels = sub2ApiCatalogEnabled
    ? filterPlatformCallableModels(await (await import('./runtime-model-sources/sub2api-key.server')).listSub2ApiKeyCallableModels())
    : nativeCatalogEnabled
      ? filterPlatformCallableModels(await (await import('./runtime-model-sources/openai-native.server')).listNativeOpenAIChatModels())
      : filterPlatformCallableModels([...gatewayModels, AUTO_ROUTER_MODEL]).map((model) => ({
        ...model,
        catalogObservedAt: GATEWAY_STATIC_MODEL_CATALOG_OBSERVED_AT,
      }));
  const localSource = nativeCatalogEnabled ? 'native_account' : sub2ApiCatalogEnabled ? 'sub2api_account' : 'local';
  const managedConfig = readManagedCoreConfig();
  if (managedConfig && context) {
    await requireCatalogExternalWorkAuthorization(
      options,
      "managed_account",
    );
    const { listManagedCoreCallableModels } = await import('./runtime-model-sources/sub2api-managed.server');
    const models = filterPlatformCallableModels(await listManagedCoreCallableModels(context, { config: managedConfig }));
    return {
      count: {
        deduplicated: 0,
        filtersApplied: [
          'managed_core_instance_environment',
          'managed_core_user_key_group',
          'native_models_endpoint_visibility',
          'implemented_adapter_intersection',
          'text_output_only_until_media_billing_is_certified',
        ],
        inputRowsBasis: 'after_source_eligibility_before_exact_model_id_deduplication',
        local: localModels.length,
        preDedupe: models.length,
        runtime: models.length,
      },
      models,
      source: "managed_account",
    };
  }
  if (!context) {
    return {
      count: {
        deduplicated: 0,
        filtersApplied: [],
        inputRowsBasis:
          "after_source_eligibility_before_exact_model_id_deduplication",
        local: localModels.length,
        preDedupe: localModels.length,
        runtime: 0,
      },
      models: localModels,
      source: localSource,
    };
  }

  if (options.sourcePolicy === "exclude_workspace_byok") {
    return {
      count: {
        deduplicated: 0,
        filtersApplied: ["workspace_byok_excluded_by_source_policy"],
        inputRowsBasis:
          "after_source_eligibility_before_exact_model_id_deduplication",
        local: localModels.length,
        preDedupe: localModels.length,
        runtime: 0,
      },
      models: localModels,
      source: localSource,
    };
  }

  const externalWorkDecision = await requireCatalogExternalWorkAuthorization(
    options,
    "workspace_byok",
  );
  if (externalWorkDecision === "exclude_workspace_byok") {
    return {
      count: {
        deduplicated: 0,
        filtersApplied: ["workspace_byok_excluded_by_fresh_authorization"],
        inputRowsBasis:
          "after_source_eligibility_before_exact_model_id_deduplication",
        local: localModels.length,
        preDedupe: localModels.length,
        runtime: 0,
      },
      models: localModels,
      source: localSource,
    };
  }

  const { listOpenRouterByokModelCatalog } =
    await import("#/lib/ai/runtime-model-sources/openrouter.server");
  const runtimeCatalog = await listOpenRouterByokModelCatalog(context);
  const runtimeModels = runtimeCatalog.models;
  const models = new Map<string, GatewayModel & { catalogObservedAt: string }>(
    localModels.map((model) => [model.id, model]),
  );

  for (const model of runtimeModels) {
    if (!models.has(model.id)) models.set(model.id, model);
  }

  return {
    count: {
      deduplicated:
        runtimeCatalog.rowsDeduplicated +
        localModels.length +
        runtimeModels.length -
        models.size,
      filtersApplied: [
        "workspace_byok_credential_scope",
        "byok_credential_allowed_models",
        "openrouter_user_catalog_visibility",
        "supported_capability_and_pricing",
        "exact_model_id_deduplication",
      ],
      inputRowsBasis:
        "after_source_eligibility_before_exact_model_id_deduplication",
      local: localModels.length,
      preDedupe: localModels.length + runtimeCatalog.inputRows,
      runtime: runtimeModels.length,
    },
    models: Array.from(models.values()),
    source:
      runtimeModels.length > 0
        ? "session_byok"
        : nativeCatalogEnabled
          ? "native_account"
          : "local",
  };
}

async function requireCatalogExternalWorkAuthorization(
  options: CallableGatewayCatalogOptions,
  source: CallableGatewayCatalogExternalSource,
) {
  if (!options.authorizeBeforeExternalWork) return "allow" as const;

  try {
    const decision = await options.authorizeBeforeExternalWork(source);
    if (
      decision === "allow" ||
      (source === "workspace_byok" &&
        decision === "exclude_workspace_byok")
    ) {
      return decision;
    }
  } catch {
    // Authorization failures are intentionally normalized below.
  }

  throw new CallableGatewayCatalogAuthorizationError();
}

export async function findCallableGatewayModel(
  modelId: unknown,
  context?: RuntimeModelCatalogContext | null,
) {
  if (!context) {
    return findGatewayModel(modelId);
  }

  const models = await listCallableGatewayModels(context);
  return findGatewayModelInCatalog(modelId, models);
}
