import { describe, expect, it, vi } from 'vitest'
import { gatewayModels } from '#/lib/ai/models'
import { gatewayProviders } from '#/lib/ai/providers'
import { buildUnifiedModelCatalog } from '#/lib/ai/unified-model-catalog'
import { openRouterDiscoverySnapshot } from '#/lib/openrouter-discovery-catalog.snapshot'
import { homeCopy } from '#/components/home/home-copy'

vi.mock('#/lib/usage', () => ({ listAppRankings: vi.fn() }))
import { buildHomeStats, getHomeFeatureDestination } from './index'

describe('homepage catalog statistics', () => {
  it('matches the public model directory including discovery-only and local-only models without duplicates', () => {
    const stats = buildHomeStats(homeCopy.en.stats)
    const catalog = buildUnifiedModelCatalog({ discoveryModels: openRouterDiscoverySnapshot.models, localModels: gatewayModels })
    expect(stats.find(stat => stat.label === 'Catalog models')?.value).toBe(String(catalog.rows.length))
    expect(catalog.rows.some(row => row.source === 'openrouter_discovery')).toBe(true)
    expect(catalog.rows.some(row => row.source === 'local_verified')).toBe(true)
    expect(catalog.rows.length).toBeLessThan(openRouterDiscoverySnapshot.models.length + gatewayModels.length)
    expect(catalog.rows.length).toBeGreaterThan(gatewayModels.length)
  })

  it('keeps wired providers scoped to the runtime registry', () => {
    const stats = buildHomeStats(homeCopy.en.stats)
    expect(stats.find(stat => stat.label === 'Providers in registry')?.value).toBe(String(gatewayProviders.length))
  })

})

describe('homepage feature destinations', () => {
  it('sends the API key feature to API Keys instead of provider credentials', () => {
    expect(getHomeFeatureDestination('keys')).toEqual({
      hash: 'api-keys',
      to: '/dashboard',
    })
  })

  it('keeps model, routing, and usage cards on their intended surfaces', () => {
    expect(getHomeFeatureDestination('models')).toEqual({
      hash: undefined,
      to: '/models',
    })
    expect(getHomeFeatureDestination('routing')).toEqual({
      hash: undefined,
      to: '/docs',
    })
    expect(getHomeFeatureDestination('usage')).toEqual({
      hash: 'workspace-activity',
      to: '/dashboard',
    })
  })
})
