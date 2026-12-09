/**
 * auto-router-plugin.ts — model-selection logic for the auto-router plugin.
 *
 * Scoring model (mirrors OpenRouter's Pareto-router heuristic):
 *
 *   costQualityTradeoff 0–10
 *     0–3  → "fast" tier   (prefer fast+cheap: flash / mini / groq)
 *     4–7  → "balanced"    (prefer text+coding: standard workhorses)
 *     8–10 → "quality"     (prefer reasoning: sonnet / gpt-4.1 / grok)
 *
 * Within a tier, models are sorted by price (ascending) so the cheapest
 * healthy option wins. Provider health from operational signals (status = -1
 * means circuit-breaker open) eliminates unavailable candidates before scoring.
 *
 * allowedModels patterns: "anthropic/claude-sonnet-4" (exact) or "anthropic/*"
 * (vendor prefix glob). When absent all chat-capable catalog models are eligible.
 */

import {
  gatewayModels,
  isModelAllowedByPolicy,
  supportsGatewayModelOutput,
  type GatewayModel,
} from '#/lib/ai/models'
import type { GatewayProviderOperationalSignals } from '#/lib/ai/model-endpoints'
import { matchesModelPattern, type AutoRouterPlugin } from '#/lib/gateway-core/plugins'

type Tier = 'fast' | 'balanced' | 'quality'

function tradeoffToTier(score: number): Tier {
  if (score <= 3) return 'fast'
  if (score <= 7) return 'balanced'
  return 'quality'
}

// Each tier has a priority-ordered list of preferred categories. Models that
// match an earlier category in the list rank higher within the tier.
const TIER_PREFERRED_CATEGORIES: Record<Tier, string[]> = {
  fast:     ['fast'],
  balanced: ['text', 'coding'],
  quality:  ['reasoning', 'coding'],
}

/**
 * Score a model for the given tier. Higher = preferred.
 *
 * Scoring components:
 *   - Category match bonus (0–3)
 *   - Price penalty (lower price → higher score)
 *
 * The category bonus dominates so tier affinity determines ranking, with
 * price as a tiebreaker within the same category bucket.
 */
function scoreModel(model: GatewayModel, tier: Tier): number {
  const preferredCats = TIER_PREFERRED_CATEGORIES[tier]
  let categoryBonus = 0

  for (let i = 0; i < preferredCats.length; i++) {
    if (model.categories.includes(preferredCats[i] as GatewayModel['categories'][number])) {
      // Earlier in preference list = higher bonus
      categoryBonus = preferredCats.length - i
      break
    }
  }

  // Normalise price to 0–1 scale relative to $20/M (rough ceiling for our catalog)
  const MAX_PRICE = 20
  const priceScore = 1 - Math.min(model.pricing.inputPerMillionUsd / MAX_PRICE, 1)

  return categoryBonus + priceScore * 0.5
}

export type AutoRouterResult = {
  selectedModelId: string
  tier: Tier
  candidateCount: number
  rejectedCount: number
  score: number
}

export function runAutoRouterPlugin(opts: {
  plugin: AutoRouterPlugin
  policyAllowedModels?: string[]
  operationalSignals: GatewayProviderOperationalSignals
}): AutoRouterResult | null {
  const { plugin, operationalSignals } = opts
  const tradeoff = plugin.costQualityTradeoff ?? 7
  const tier = tradeoffToTier(tradeoff)

  // 1. Build candidate pool from the full catalog
  const allCandidates = gatewayModels.filter((model) =>
    supportsGatewayModelOutput(model, 'text') &&
    (!opts.policyAllowedModels?.length || isModelAllowedByPolicy(model.id, opts.policyAllowedModels)),
  )

  // 2. Apply allowedModels filter
  const patternFiltered =
    plugin.allowedModels && plugin.allowedModels.length > 0
      ? allCandidates.filter((model) =>
          plugin.allowedModels!.some((pattern) => matchesModelPattern(model.id, pattern)),
        )
      : allCandidates

  const rejectedByHealth: string[] = []

  // 3. Only status 0 is eligible. Missing signals remain eligible because the
  // endpoint catalog reports those providers as sample_insufficient, not down.
  const healthFiltered = patternFiltered.filter((model) => {
    const signal = operationalSignals[model.provider]
    if (signal && signal.status !== 0) {
      rejectedByHealth.push(model.id)
      return false
    }
    return true
  })

  if (healthFiltered.length === 0) {
    return null
  }

  // 4. Score + sort
  const scored = healthFiltered
    .map((model) => ({ model, score: scoreModel(model, tier) }))
    .sort((a, b) => b.score - a.score)

  const winner = scored[0]

  return {
    selectedModelId: winner.model.id,
    tier,
    candidateCount: patternFiltered.length,
    rejectedCount: rejectedByHealth.length,
    score: winner.score,
  }
}
