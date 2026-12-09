import type {
  PlaygroundProviderHealthCutoffs,
  PlaygroundProviderSort,
  PlaygroundProviderSortObject,
  PublicPlaygroundSearchOptions,
} from '#/lib/public-route-search'

export type RoutingPresetProviderPayload = {
  allow_fallbacks?: boolean
  data_collection?: 'allow' | 'deny'
  max_price?: {
    completion?: string
    prompt?: string
  }
  only?: Array<string>
  preferred_max_latency?: number | PlaygroundProviderHealthCutoffs
  preferred_min_throughput?: number | PlaygroundProviderHealthCutoffs
  sort?: PlaygroundProviderSort | PlaygroundProviderSortObject
  zdr?: boolean
}

export function createRoutingPresetProviderPayload(
  search: PublicPlaygroundSearchOptions,
): RoutingPresetProviderPayload {
  const provider: RoutingPresetProviderPayload = {}

  if (search.providerSort !== undefined) {
    provider.sort = search.providerSort
  }

  if (search.preferredMinThroughput !== undefined) {
    provider.preferred_min_throughput = search.preferredMinThroughput
  }

  if (search.preferredMaxLatency !== undefined) {
    provider.preferred_max_latency = search.preferredMaxLatency
  }

  if (search.allowFallbacks !== undefined) {
    provider.allow_fallbacks = search.allowFallbacks
  }

  if (search.dataCollection !== undefined) {
    provider.data_collection = search.dataCollection
  }

  if (search.providerOnly !== undefined) {
    provider.only = [String(search.providerOnly)]
  }

  if (search.zeroDataRetention !== undefined) {
    provider.zdr = search.zeroDataRetention
  }

  const maxPrice = createMaxPricePayload(search)
  if (maxPrice !== undefined) {
    provider.max_price = maxPrice
  }

  return provider
}

function createMaxPricePayload(search: PublicPlaygroundSearchOptions) {
  const maxPrice: NonNullable<RoutingPresetProviderPayload['max_price']> = {}

  // OpenRouter documents provider.max_price as BigNumber-compatible strings.
  // Preserve that request shape even when public pages store numeric filters.
  if (search.maxInputPrice !== undefined) {
    maxPrice.prompt = String(search.maxInputPrice)
  }

  if (search.maxOutputPrice !== undefined) {
    maxPrice.completion = String(search.maxOutputPrice)
  }

  return Object.keys(maxPrice).length > 0 ? maxPrice : undefined
}
