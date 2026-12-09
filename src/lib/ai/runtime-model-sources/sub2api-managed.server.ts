import { and, eq, isNull } from 'drizzle-orm';
import { db } from '#/db';
import { apiKey } from '#/db/schema';
import { gatewayModels, type GatewayModel } from '#/lib/ai/models';
import type { RuntimeModelCatalogContext } from '#/lib/ai/runtime-model-catalog';
import { resolveManagedCoreKey } from '#/lib/sub2api-managed-account.server';
import { readManagedCoreConfig, type ManagedCoreConfig } from '#/lib/sub2api-managed-client.server';

const MAX_CATALOG_BYTES = 2 * 1024 * 1024;

type NativeModelsEnvelope = {
  data?: Array<{ id?: unknown }>;
  models?: Array<{ id?: unknown; slug?: unknown }>;
};

export async function assertManagedCoreModelAdvertised(input: {
  apiKey: string;
  config: ManagedCoreConfig;
  fetch?: typeof fetch;
  upstreamModel: string;
}) {
  const ids = await fetchManagedCoreModelIds(
    input.apiKey,
    input.config,
    input.fetch ?? fetch,
  );
  if (!ids.has(input.upstreamModel)) {
    throw new Error('managed_core_model_not_allowed');
  }
}

/** Managed mode publishes only the intersection of WheelRouter's implemented
 * adapters and the models advertised to this exact native user/key/group. */
export async function listManagedCoreCallableModels(
  context: RuntimeModelCatalogContext,
  dependencies: {
    fetch?: typeof fetch;
    config?: ManagedCoreConfig;
    resolveKey?: typeof resolveManagedCoreKey;
    resolveLocalApiKeyId?: typeof resolveLocalApiKeyId;
  } = {},
): Promise<Array<GatewayModel & { catalogObservedAt: string }>> {
  const config = dependencies.config ?? readManagedCoreConfig();
  if (!config) throw new Error('managed_core_disabled');
  const apiKeyId = context.apiKeyId ?? await (dependencies.resolveLocalApiKeyId ?? resolveLocalApiKeyId)(context);
  if (!apiKeyId) throw new Error('managed_core_api_key_required');

  const key = await (dependencies.resolveKey ?? resolveManagedCoreKey)({
    apiKeyId,
    userId: context.userId,
  }, config);
  const ids = await fetchManagedCoreModelIds(
    key.apiKey,
    config,
    dependencies.fetch ?? fetch,
  );
  const observedAt = new Date().toISOString();
  return gatewayModels
    .filter(model =>
      model.provider === 'openai' &&
      (model.capabilities.output as readonly string[]).includes('text') &&
      ids.has(model.upstreamModel))
    .map(model => ({ ...model, catalogObservedAt: observedAt }));
}

async function fetchManagedCoreModelIds(
  apiKey: string,
  config: ManagedCoreConfig,
  transport: typeof fetch,
) {
  let response: Response;
  try {
    response = await transport(`${config.origin}/v1/models`, {
      headers: { accept: 'application/json', authorization: `Bearer ${apiKey}` },
      redirect: 'error',
      signal: AbortSignal.timeout(10_000),
    });
  } catch {
    throw new Error('managed_core_model_catalog_unavailable');
  }
  if (!response.ok) {
    // Native v0.2.18 applies its balance gate to /v1/models as well as inference.
    // Preserve only this explicit machine code; a generic 403 is not proof of debt.
    if (response.status === 403) {
      const failure = await response.json().catch(() => null) as { code?: unknown } | null;
      if (failure?.code === 'INSUFFICIENT_BALANCE') {
        throw new Error('managed_core_insufficient_balance');
      }
    } else {
      await response.body?.cancel();
    }
    throw new Error('managed_core_model_catalog_unavailable');
  }
  const length = Number(response.headers.get('content-length'));
  if (Number.isFinite(length) && length > MAX_CATALOG_BYTES) {
    await response.body?.cancel();
    throw new Error('managed_core_model_catalog_invalid');
  }
  const raw = await response.text();
  if (Buffer.byteLength(raw, 'utf8') > MAX_CATALOG_BYTES) throw new Error('managed_core_model_catalog_invalid');

  let parsed: NativeModelsEnvelope;
  try { parsed = JSON.parse(raw) as NativeModelsEnvelope; }
  catch { throw new Error('managed_core_model_catalog_invalid'); }
  const rows: Array<{ id?: unknown; slug?: unknown }> | undefined =
    Array.isArray(parsed.data) ? parsed.data : parsed.models;
  if (!Array.isArray(rows)) throw new Error('managed_core_model_catalog_invalid');
  const ids = new Set<string>();
  for (const row of rows) {
    const candidate = row?.id ?? row?.slug;
    if (typeof candidate !== 'string' || !candidate.trim() || candidate.length > 200) {
      throw new Error('managed_core_model_catalog_invalid');
    }
    ids.add(candidate.trim());
  }
  return ids;
}

async function resolveLocalApiKeyId(context: RuntimeModelCatalogContext) {
  if (!context.apiKeyHash) return null;
  const [row] = await db.select({ id: apiKey.id }).from(apiKey).where(and(
    eq(apiKey.keyHash, context.apiKeyHash),
    eq(apiKey.userId, context.userId),
    context.workspaceId ? eq(apiKey.workspaceId, context.workspaceId) : isNull(apiKey.workspaceId),
    isNull(apiKey.revokedAt),
  )).limit(1);
  return row?.id ?? null;
}
