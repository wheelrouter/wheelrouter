const publicSitemapPaths = [
  '/',
  '/models',
  '/discover',
  '/collections',
  '/developers',
  '/providers',
  '/rankings',
  '/apps',
  '/ori',
  '/compare',
  '/chat',
  '/playground',
  '/pricing',
  '/docs',
  '/api-reference',
  '/examples',
  '/sdk',
  '/datasets',
  '/status',
  '/about',
  '/brand',
  '/blog',
  '/careers',
  '/trust',
  '/works-with-wheelrouter',
  '/announcements',
  '/roadmap',
  '/enterprise',
  '/fusion',
  '/spawn',
  '/data',
  '/labs',
  '/state-of-ai',
  '/support',
  '/terms',
  '/privacy',
  '/model-terms',
  '/openapi.json',
  '/openapi.yaml',
  '/llms.txt',
  '/llms-full.txt',
  '/api/status',
  '/api/status/rss',
] as const

export function createPublicSitemapXml(baseUrl: string) {
  const origin = baseUrl.replace(/\/$/, '')
  const generatedAt = new Date().toISOString()
  const urls = publicSitemapPaths
    .map((path) => {
      const loc = new URL(path, origin).toString()
      const priority = path === '/' ? '1.0' : path === '/status' ? '0.8' : '0.6'

      return [
        '  <url>',
        `    <loc>${escapeXml(loc)}</loc>`,
        `    <lastmod>${generatedAt}</lastmod>`,
        `    <priority>${priority}</priority>`,
        '  </url>',
      ].join('\n')
    })
    .join('\n')

  // Keep the discovery list explicit. These are public product and developer
  // surfaces, not authenticated API endpoints or dashboard internals.
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    urls,
    '</urlset>',
  ].join('\n')
}

function escapeXml(input: string) {
  return input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
}
