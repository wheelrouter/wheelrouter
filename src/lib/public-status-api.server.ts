import { buildPublicStatusSummary } from '#/lib/public-status-summary'
import {
  listPublicProviderIncidents,
  listPublicProviderStatus,
} from '#/lib/usage.server'

export async function handlePublicStatusRequest(request: Request) {
  const [providers, incidents] = await Promise.all([
    listPublicProviderStatus(),
    listPublicProviderIncidents(),
  ])
  const summary = buildPublicStatusSummary(providers, incidents)
  const baseUrl = new URL(request.url).origin

  return Response.json(
    {
      generated_at: new Date().toISOString(),
      links: publicStatusLinks(baseUrl),
      object: 'status',
      summary,
      providers,
      incidents,
      version: 'v1',
    },
    {
      // Status JSON is meant for monitors and should never be served stale by a
      // shared cache during an active outage or recovery.
      headers: {
        'cache-control': 'no-store',
        link: publicStatusLinkHeader(baseUrl, 'json'),
      },
    },
  )
}

function publicStatusLinks(baseUrl: string) {
  return {
    rss: new URL('/api/status/rss', baseUrl).toString(),
    self: new URL('/api/status', baseUrl).toString(),
    status_page: new URL('/status', baseUrl).toString(),
  }
}

export async function handlePublicStatusRssRequest(request: Request) {
  const [providers, incidents] = await Promise.all([
    listPublicProviderStatus(),
    listPublicProviderIncidents(),
  ])
  const summary = buildPublicStatusSummary(providers, incidents)
  const baseUrl = new URL(request.url).origin

  return new Response(renderPublicStatusRss({ baseUrl, incidents, providers, summary }), {
    headers: {
      'cache-control': 'no-store',
      'content-type': 'application/rss+xml; charset=utf-8',
      link: publicStatusLinkHeader(baseUrl, 'rss'),
    },
  })
}

function publicStatusLinkHeader(baseUrl: string, format: 'json' | 'rss') {
  const links = publicStatusLinks(baseUrl)
  const alternates =
    format === 'json'
      ? [`<${links.rss}>; rel="alternate"; type="application/rss+xml"`]
      : [`<${links.self}>; rel="alternate"; type="application/json"`]

  return [
    ...alternates,
    `<${links.status_page}>; rel="up"; type="text/html"`,
  ].join(', ')
}

function renderPublicStatusRss(input: {
  baseUrl: string
  incidents: Awaited<ReturnType<typeof listPublicProviderIncidents>>
  providers: Awaited<ReturnType<typeof listPublicProviderStatus>>
  summary: ReturnType<typeof buildPublicStatusSummary>
}) {
  const statusUrl = new URL('/status', input.baseUrl).toString()
  const generatedAt = new Date().toISOString()
  const incidentItems = input.incidents
    .slice(0, 20)
    .map((incident) =>
      rssItem({
        category: incident.provider,
        description:
          incident.body ||
          `${incident.provider} status changed to ${incident.severity}.`,
        guid: `incident:${incident.provider}:${incident.startedAt}`,
        link: statusUrl,
        pubDate: incident.startedAt,
        title: `${incident.provider}: ${incident.title}`,
      }),
    )
  const providerItems = input.providers
    .filter((provider) => provider.status !== 'healthy')
    .map((provider) =>
      rssItem({
        category: provider.status,
        description: `${provider.provider} is ${provider.status}. Error rate ${formatPercent(
          provider.errorRate,
        )}, average latency ${
          provider.avgLatencyMs === null
            ? 'has no measured sample'
            : `${provider.avgLatencyMs}ms`
        }.`,
        guid: `provider:${provider.provider}:${provider.status}`,
        link: statusUrl,
        pubDate: provider.lastSeenAt || generatedAt,
        title: `${provider.provider}: ${provider.status}`,
      }),
    )

  const items =
    [...incidentItems, ...providerItems].join('\n') ||
    rssItem({
      category: input.summary.systemStatus,
      description: `All tracked providers are ${input.summary.systemStatus}.`,
      guid: `status:${input.summary.systemStatus}`,
      link: statusUrl,
      pubDate: generatedAt,
      title: `WheelRouter status: ${input.summary.systemStatus}`,
    })

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<rss version="2.0">',
    '<channel>',
    '<title>WheelRouter Status</title>',
    `<link>${escapeXml(statusUrl)}</link>`,
    `<description>${escapeXml(
      `System status: ${input.summary.systemStatus}; tracked providers: ${input.summary.totalProviders}.`,
    )}</description>`,
    `<lastBuildDate>${escapeXml(new Date(generatedAt).toUTCString())}</lastBuildDate>`,
    items,
    '</channel>',
    '</rss>',
  ].join('\n')
}

function rssItem(input: {
  category: string
  description: string
  guid: string
  link: string
  pubDate: string
  title: string
}) {
  return [
    '<item>',
    `  <guid isPermaLink="false">${escapeXml(input.guid)}</guid>`,
    `  <title>${escapeXml(input.title)}</title>`,
    `  <link>${escapeXml(input.link)}</link>`,
    `  <description>${escapeXml(input.description)}</description>`,
    `  <category>${escapeXml(input.category)}</category>`,
    `  <pubDate>${escapeXml(new Date(input.pubDate).toUTCString())}</pubDate>`,
    '</item>',
  ].join('\n')
}

function formatPercent(value: number) {
  return `${(value * 100).toFixed(2)}%`
}

function escapeXml(input: unknown) {
  return String(input)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
}
