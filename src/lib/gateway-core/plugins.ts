/**
 * Gateway plugin system — mirrors OpenRouter's plugin/provider-preferences
 * surface. Plugins are request-level extensions that run before provider
 * routing and can rewrite the target model, merge provider constraints, or
 * alter the request body.
 *
 * Current plugins: auto-router
 * Planned:         pareto-router, fusion
 */

// ── Plugin type definitions ──────────────────────────────────────────────────

/**
 * Auto-router plugin: dynamically selects the best model from the catalog
 * based on a cost/quality tradeoff score and live provider health signals.
 *
 * Equivalent to OpenRouter's `{ id: "auto-router", costQualityTradeoff: 7 }`.
 */
export type AutoRouterPlugin = {
  id: 'auto-router'
  /**
   * 0 = cheapest possible, 10 = highest quality possible.
   * Default 7 leans toward quality while controlling cost.
   */
  costQualityTradeoff?: number
  /**
   * Optional allowlist of model id patterns. Supports exact ids
   * ("anthropic/claude-sonnet-4") and vendor-prefix globs ("anthropic/*").
   * When omitted, all catalog models are considered.
   */
  allowedModels?: string[]
}

export type Plugin = AutoRouterPlugin
// Future: ParetoRouterPlugin | FusionPlugin

// ── Provider preferences ─────────────────────────────────────────────────────

/**
 * Per-request provider constraints — equivalent to OpenRouter's
 * `provider` field in the request body. Layered on top of the existing
 * ProviderRoutingOptions in routing-policy/provider-routing.ts.
 */
export type ProviderPreferences = {
  /** Try the next provider on upstream errors. Default true. */
  allowFallbacks?: boolean
  /** Explicit provider priority order. */
  order?: string[]
  /** Only use these providers. */
  only?: string[]
  /** Exclude these providers. */
  ignore?: string[]
  /** Deterministic sort (disables load balancing). */
  sort?: 'price' | 'throughput' | 'latency'
  /** Hard price cap per million tokens (USD). */
  maxPrice?: {
    input?: number
    output?: number
  }
  /** Soft latency ceiling in ms — deprioritises, does not exclude. */
  preferredMaxLatencyMs?: number
  /** Soft throughput floor in tokens/sec. */
  preferredMinThroughput?: number
}

// ── Routing strategy ─────────────────────────────────────────────────────────

export type RoutingStrategy = 'auto' | 'direct' | 'fallback'

// ── Parsers ──────────────────────────────────────────────────────────────────

export function parsePlugins(body: Record<string, unknown>): Plugin[] {
  if (!Array.isArray(body.plugins)) return []
  return body.plugins.flatMap((raw) => {
    const plugin = parsePlugin(raw)
    return plugin ? [plugin] : []
  })
}

function parsePlugin(raw: unknown): Plugin | null {
  if (!raw || typeof raw !== 'object') return null
  const obj = raw as Record<string, unknown>

  if (obj.id === 'auto-router') {
    const plugin: AutoRouterPlugin = { id: 'auto-router' }

    if (typeof obj.costQualityTradeoff === 'number') {
      plugin.costQualityTradeoff = Math.max(0, Math.min(10, obj.costQualityTradeoff))
    }

    if (Array.isArray(obj.allowedModels)) {
      plugin.allowedModels = obj.allowedModels.filter(
        (m): m is string => typeof m === 'string' && m.length > 0,
      )
    }

    return plugin
  }

  return null
}

export function parseProviderPreferences(
  body: Record<string, unknown>,
): ProviderPreferences | null {
  const raw = body.provider
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
  const obj = raw as Record<string, unknown>

  const prefs: ProviderPreferences = {}

  if (typeof obj.allowFallbacks === 'boolean') prefs.allowFallbacks = obj.allowFallbacks
  if (Array.isArray(obj.order)) prefs.order = obj.order.filter((s): s is string => typeof s === 'string')
  if (Array.isArray(obj.only)) prefs.only = obj.only.filter((s): s is string => typeof s === 'string')
  if (Array.isArray(obj.ignore)) prefs.ignore = obj.ignore.filter((s): s is string => typeof s === 'string')
  if (obj.sort === 'price' || obj.sort === 'throughput' || obj.sort === 'latency') prefs.sort = obj.sort
  if (typeof obj.preferredMaxLatencyMs === 'number') prefs.preferredMaxLatencyMs = obj.preferredMaxLatencyMs
  if (typeof obj.preferredMinThroughput === 'number') prefs.preferredMinThroughput = obj.preferredMinThroughput

  if (obj.maxPrice && typeof obj.maxPrice === 'object' && !Array.isArray(obj.maxPrice)) {
    const mp = obj.maxPrice as Record<string, unknown>
    prefs.maxPrice = {}
    if (typeof mp.input === 'number') prefs.maxPrice.input = mp.input
    if (typeof mp.output === 'number') prefs.maxPrice.output = mp.output
  }

  return Object.keys(prefs).length > 0 ? prefs : null
}

// ── Helpers ───────────────────────────────────────────────────────────────────

/** True when the model id signals auto-routing (not provider-scoped). */
export function isAutoRouterModel(modelId: unknown): boolean {
  return (
    modelId === 'gateway/auto' ||
    modelId === 'auto' ||
    modelId === 'openrouter/auto'
  )
}

/** Whether a model id matches an allowedModels pattern. */
export function matchesModelPattern(modelId: string, pattern: string): boolean {
  if (pattern.endsWith('/*')) {
    const prefix = pattern.slice(0, -1) // keep trailing slash
    return modelId.startsWith(prefix)
  }
  return modelId === pattern
}
