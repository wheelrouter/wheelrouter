import type { PublicPlaygroundSearchOptions } from '#/lib/public-route-search'

export type RoutingPresetId = 'balanced' | 'cheapest' | 'fastest' | 'privacy'

export type RoutingPreset = {
  bodyKey: string
  id: RoutingPresetId
  labelKey: string
  search: PublicPlaygroundSearchOptions
}

export const routingPresets: Array<RoutingPreset> = [
  {
    bodyKey: 'routingPreset.balancedBody',
    id: 'balanced',
    labelKey: 'routingPreset.balanced',
    search: {
      allowFallbacks: true,
      dataCollection: 'allow',
      providerSort: 'price',
      zeroDataRetention: false,
    },
  },
  {
    bodyKey: 'routingPreset.cheapestBody',
    id: 'cheapest',
    labelKey: 'routingPreset.cheapest',
    search: {
      allowFallbacks: true,
      maxInputPrice: 1,
      maxOutputPrice: 5,
      providerSort: 'price',
    },
  },
  {
    bodyKey: 'routingPreset.fastestBody',
    id: 'fastest',
    labelKey: 'routingPreset.fastest',
    search: {
      allowFallbacks: true,
      preferredMaxLatency: { p50: 0.6, p90: 1.2 },
      preferredMinThroughput: { p50: 80, p90: 40 },
      providerSort: { by: 'latency', partition: 'none' },
    },
  },
  {
    bodyKey: 'routingPreset.privacyBody',
    id: 'privacy',
    labelKey: 'routingPreset.privacy',
    search: {
      allowFallbacks: false,
      dataCollection: 'deny',
      providerSort: 'latency',
      zeroDataRetention: true,
    },
  },
]

export function getRoutingPreset(id: RoutingPresetId | undefined) {
  return routingPresets.find((preset) => preset.id === id)
}
