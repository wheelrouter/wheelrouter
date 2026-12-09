import { createHash } from 'node:crypto'

import { gatewayModels, type GatewayModel, type ModelSupportedParameter } from '#/lib/ai/models'
import { openRouterDiscoverySnapshot } from '#/lib/openrouter-discovery-catalog.snapshot'
import type { OpenRouterDiscoveryModel } from '#/lib/openrouter-discovery-catalog'

type Environment = Readonly<Record<string, string | undefined>>
type NativeModel = GatewayModel & { catalogObservedAt: string }

const cache = new Map<string, { expiresAt: number; models: NativeModel[] }>()
const supportedParameters = new Set<ModelSupportedParameter>(
  gatewayModels.flatMap(model => model.supportedParameters),
)

export function resetNativeOpenAIModelCatalogCache() {
  cache.clear()
}

/** Provider visibility is necessary but not proof of an inference succeeding.
 * Only implemented Chat routes with known token pricing enter this catalog. */
export function buildNativeOpenAIChatModels(
  payload: unknown,
  observedAt: string,
  discovery: readonly OpenRouterDiscoveryModel[] = openRouterDiscoverySnapshot.models,
): NativeModel[] {
  if (!payload || typeof payload !== 'object' || !('data' in payload) ||
    !Array.isArray(payload.data) || payload.data.length > 2_000) {
    throw new Error('native_openai_catalog_invalid')
  }
  const ids = new Set<string>()
  for (const row of payload.data) {
    if (!row || typeof row !== 'object' || !('id' in row) ||
      typeof row.id !== 'string' || !/^[a-zA-Z0-9._-]{1,256}$/.test(row.id)) {
      throw new Error('native_openai_catalog_invalid')
    }
    if ('shutdown_date' in row && row.shutdown_date !== null &&
      (typeof row.shutdown_date !== 'string' ||
        !/^\d{4}-\d{2}-\d{2}$/.test(row.shutdown_date) ||
        Number.isNaN(Date.parse(`${row.shutdown_date}T00:00:00Z`)))) {
      throw new Error('native_openai_catalog_invalid')
    }
    if ('shutdown_date' in row && typeof row.shutdown_date === 'string' &&
      Date.parse(`${row.shutdown_date}T00:00:00Z`) <= Date.parse(observedAt)) continue
    ids.add(row.id)
  }
  if (!Number.isFinite(Date.parse(observedAt))) throw new Error('native_openai_catalog_invalid')

  const models = new Map<string, NativeModel>()
  for (const model of gatewayModels) {
    if (model.provider !== 'openai' || !ids.has(model.upstreamModel) ||
      !model.capabilities.output.includes('text')) continue
    // Never inherit a static fallback to a model absent from this account's catalog.
    const { fallbacks: _fallbacks, ...native } = model
    models.set(model.id, {
      ...native,
      capabilities: { ...native.capabilities, input: ['text'], output: ['text'] },
      categories: native.categories.filter(category => category !== 'multimodal'),
      catalogObservedAt: observedAt,
    })
  }

  for (const model of discovery) {
    const upstreamModel = model.id.replace(/^openai\//, '')
    // Additional reasoning / Codex / Responses-only families require their own
    // adapter certification; listing them at /models does not certify Chat.
    if (!model.id.startsWith('openai/') || !ids.has(upstreamModel) ||
      !/^gpt-(?:3\.5-turbo(?:-16k|-0125|-1106)?|4\.1(?:-mini|-nano)?|4o(?:-mini)?)(?:-\d{4}-\d{2}-\d{2})?$/.test(upstreamModel) ||
      model.architecture.outputModalities.length !== 1 ||
      !model.architecture.outputModalities.includes('text') ||
      !model.architecture.inputModalities.includes('text') ||
      (model.expirationDate && Date.parse(model.expirationDate) <= Date.now()) ||
      models.has(model.id)) continue
    const input = readTokenPrice(model.pricing.prompt)
    const output = readTokenPrice(model.pricing.completion)
    if (input === null || output === null || !Number.isFinite(model.contextLength) ||
      model.contextLength <= 0) continue
    models.set(model.id, {
      id: model.id,
      name: model.name,
      ownedBy: 'openai',
      provider: 'openai',
      upstreamModel,
      categories: ['text', ...(upstreamModel.includes('mini') || upstreamModel.includes('nano') ? ['fast' as const] : [])],
      // This expansion certifies the text path, not image-token accounting.
      capabilities: { contextWindow: model.contextLength, input: ['text'], output: ['text'] },
      supportedParameters: model.supportedParameters.filter(
        (parameter): parameter is ModelSupportedParameter =>
          supportedParameters.has(parameter as ModelSupportedParameter),
      ),
      pricing: { inputPerMillionUsd: input, outputPerMillionUsd: output },
      catalogObservedAt: observedAt,
    })
  }
  return Array.from(models.values())
}

export async function listNativeOpenAIChatModels(
  env: Environment = process.env,
  transport?: typeof fetch,
): Promise<NativeModel[]> {
  if (env.LOCAL_NATIVE_OPENAI_CATALOG_ENABLED !== 'true') return []
  const key = env.OPENAI_API_KEY?.trim()
  if (env.NODE_ENV !== 'development' || !key || key === 'xxx' ||
    /fixture|replace-with|synthetic/i.test(key) ||
    env.SUB2API_ENABLED === 'true' || env.SUB2API_MANAGED_ENABLED === 'true' ||
    !isOfficialBaseUrl(env.OPENAI_BASE_URL)) {
    throw new Error('native_openai_catalog_configuration_invalid')
  }
  const cacheKey = createHash('sha256').update(key).digest('hex')
  const cached = cache.get(cacheKey)
  if (cached && cached.expiresAt > Date.now()) return cached.models
  try {
    const init: RequestInit = {
      headers: { accept: 'application/json', 'accept-encoding': 'identity', authorization: `Bearer ${key}` },
      redirect: 'error',
      signal: AbortSignal.timeout(10_000),
    }
    let response: Response
    if (transport) {
      response = await transport('https://api.openai.com/v1/models', init)
    } else {
      const { fetch: upstreamFetch, ProxyAgent } = await import('undici')
      const proxy = env.HTTPS_PROXY || env.HTTP_PROXY
      const dispatcher = proxy ? new ProxyAgent(proxy) : undefined
      try {
        // Undici and DOM Response types differ at this transport boundary.
        response = await upstreamFetch('https://api.openai.com/v1/models', {
          headers: init.headers as Record<string, string>,
          redirect: 'error',
          signal: init.signal,
          dispatcher,
        }) as unknown as Response
        return await consumeCatalog(response, cacheKey)
      } finally {
        await dispatcher?.close()
      }
    }
    return await consumeCatalog(response, cacheKey)
  } catch {
    // An expired catalog is never reused after an upstream or validation failure.
    cache.delete(cacheKey)
    return []
  }
}

async function consumeCatalog(response: Response, cacheKey: string) {
  if (!response.ok || !response.body) {
    await response.body?.cancel()
    throw new Error('native_openai_catalog_unavailable')
  }
  const reader = response.body.getReader()
  const chunks: Uint8Array[] = []
  let size = 0
  try {
    while (true) {
      const chunk = await reader.read()
      if (chunk.done) break
      size += chunk.value.byteLength
      if (size > 2 * 1024 * 1024) {
        await reader.cancel()
        throw new Error('native_openai_catalog_invalid')
      }
      chunks.push(chunk.value)
    }
  } finally {
    reader.releaseLock()
  }
  const bytes = new Uint8Array(size)
  let offset = 0
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength }
  const models = buildNativeOpenAIChatModels(
    JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes)),
    new Date().toISOString(),
  )
  cache.set(cacheKey, { expiresAt: Date.now() + 60_000, models })
  return models
}

function isOfficialBaseUrl(value: string | undefined) {
  try {
    const url = new URL(value || 'https://api.openai.com/v1')
    return url.origin === 'https://api.openai.com' && url.pathname.replace(/\/+$/, '') === '/v1' &&
      !url.username && !url.password && !url.search && !url.hash
  } catch { return false }
}

function readTokenPrice(value: unknown) {
  if (typeof value !== 'string' || !value.trim()) return null
  const rate = Number(value) * 1_000_000
  return Number.isFinite(rate) && rate >= 0 ? rate : null
}
