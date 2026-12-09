import { createFileRoute } from '@tanstack/react-router'
import { SpawnPage } from '#/components/spawn/SpawnPage'
import { parseSpawnSearch } from '#/components/spawn/spawn-data'
import { createLocaleAlternateLinks } from '#/lib/locale-discovery'
import spawnStylesUrl from '#/components/spawn/spawn.css?url'

export const Route = createFileRoute('/spawn')({
  validateSearch: parseSpawnSearch,
  head: () => ({
    links: [{ rel: 'stylesheet', href: spawnStylesUrl }, { rel: 'canonical', href: '/spawn' }, ...createLocaleAlternateLinks('/spawn')],
    meta: [
      { title: 'Spawn — Any Agent, on Any Cloud | WheelRouter' },
      { name: 'description', content: 'Pick an agent and a cloud, then get the official OpenRouter Spawn CLI command to launch your own environment.' },
    ],
  }),
  component: SpawnRoute,
})

function SpawnRoute() {
  const { agent, cloud } = Route.useSearch()
  const navigate = Route.useNavigate()
  return <SpawnPage agentId={agent} cloudId={cloud} onSelect={(nextAgent, nextCloud) => {
    void navigate({ search: previous => ({ ...previous, agent: nextAgent, cloud: nextCloud }), resetScroll: false })
  }} />
}
