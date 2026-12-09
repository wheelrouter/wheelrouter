import { readFileSync } from 'node:fs'

const openRouterTopNavRoutes = [
  '/models',
  '/benchmarks',
  '/chat',
  '/rankings',
  '/apps',
  '/ori',
  '/enterprise',
  '/pricing',
  '/docs',
] as const

const topNavSources = [
  'src/components/site-header.tsx',
] as const

const missing: Array<string> = []
const unexpected: Array<string> = []

const rootRoute = readFileSync('src/routes/__root.tsx', 'utf8')
if (!rootRoute.includes('<SiteHeader compactMobile />')) {
  missing.push('src/routes/__root.tsx must use the compact mobile header on public routes')
}

const globalStyles = readFileSync('src/styles.css', 'utf8')
for (const rule of [
  '.site-header-compact-mobile nav { display: none; }',
  '.site-header-compact-mobile nav[data-mobile-open=true]',
  '.site-header-compact-mobile .site-mobile-menu-toggle { display: grid;',
]) {
  if (!globalStyles.includes(rule)) {
    missing.push(`src/styles.css is missing compact public navigation rule: ${rule}`)
  }
}

for (const source of topNavSources) {
  const contents = readFileSync(source, 'utf8')
  const topNav = readPublicNavBlock(contents, source)

  for (const route of openRouterTopNavRoutes) {
    if (!topNav.includes(`to="${route}"`) && !topNav.includes(`href="${route}"`)) {
      missing.push(`${source} is missing ${route}`)
    }
  }

  if (topNav.includes('to="/providers"') || topNav.includes('href="/providers"')) {
    unexpected.push(`${source} should not expose /providers in the OpenRouter-style top nav`)
  }
}

const footer = readFileSync('src/components/site-footer.tsx', 'utf8')
for (const route of ['/models', '/providers', '/chat', '/rankings', '/apps', '/ori', '/enterprise', '/pricing']) {
  if (!footer.includes(`to="${route}"`) && !footer.includes(`href="${route}"`)) {
    missing.push(`src/components/site-footer.tsx is missing ${route}`)
  }
}

if (missing.length > 0 || unexpected.length > 0) {
  console.error('Public navigation contract failed:')
  for (const item of [...missing, ...unexpected]) {
    console.error(`- ${item}`)
  }
  process.exit(1)
}

console.log(
  `Public navigation contract passed (${openRouterTopNavRoutes.length} OpenRouter-style top routes plus footer provider entry).`,
)

function readPublicNavBlock(contents: string, source: string) {
  const match = contents.match(
    /<nav\b[^>]*aria-label="Public navigation"[\s\S]*?<\/nav>/,
  )

  if (!match) {
    missing.push(`${source} is missing the Public navigation block`)
    return ''
  }

  return match[0]
}
