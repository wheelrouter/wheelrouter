import { createFileRoute } from '@tanstack/react-router'
import { ProviderComparison } from '#/components/providers/ProviderComparison'
import providerDirectoryStyles from '#/components/providers/provider-directory.css?url'
import { listProviderStatus } from '#/lib/usage'

export const Route = createFileRoute('/providers_/compare')({
  head: () => ({ links: [{ rel: 'stylesheet', href: providerDirectoryStyles }], meta: [{ title: 'Compare providers | WheelRouter' }] }),
  validateSearch: (search: Record<string, unknown>) => ({
    source: search.source === 'gateway' ? 'gateway' as const : 'openrouter' as const,
    providers: typeof search.providers === 'string' ? search.providers : '',
  }),
  beforeLoad: async () => ({ providerStatus: await listProviderStatus() }),
  component: ProviderComparisonPage,
})
function ProviderComparisonPage() {
  const search = Route.useSearch()
  const { providerStatus } = Route.useRouteContext()
  return <ProviderComparison status={providerStatus} source={search.source} initialSelected={search.providers.split(',').filter(Boolean)}/>
}
