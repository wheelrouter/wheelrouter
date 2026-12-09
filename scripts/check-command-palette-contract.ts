import { readFileSync } from 'node:fs'

const commandPaletteRoutes = [
  '/models',
  '/providers',
  '/fusion',
  '/spawn',
  '/labs/simulate-price',
  '/chat',
  '/playground',
  '/rankings',
  '/apps',
  '/enterprise',
  '/pricing',
  '/docs',
  '/api-reference',
  '/dashboard',
] as const

const sourcePath = 'src/components/command-palette.tsx'
const source = readFileSync(sourcePath, 'utf8')
const missing: Array<string> = []

const recoverySources = [
  'chat_failure_recovery',
  'playground_failure_recovery',
  'fusion_failure_route_handoff',
  'docs_first_success_recovery',
] as const

const recoveryHints = [
  '/docs#first-success',
] as const

const recoveryKeywords = [
  'next fix',
  'handoff',
  'recovery',
] as const

for (const route of commandPaletteRoutes) {
  if (!source.includes(`hint: '${route}'`) && !source.includes(`hint: "${route}"`) &&
    !(route === '/dashboard' && source.includes("hint: '/dashboard#workspace-activity'"))) {
    missing.push(`${sourcePath} is missing command palette hint ${route}`)
  }

  if (!source.includes(`to: '${route}'`) && !source.includes(`to: "${route}"`)) {
    missing.push(`${sourcePath} is missing command palette navigation target ${route}`)
  }
}

if (!source.includes('ai-gateway:open-command-palette')) {
  missing.push(`${sourcePath} is missing the public open event`)
}

if (!source.includes("id: 'nav-dashboard'")) {
  missing.push(`${sourcePath} is missing the workspace home command`)
}

if (!source.includes('data-command-recovery-source')) {
  missing.push(`${sourcePath} is missing command recovery source markers`)
}

for (const recoverySource of recoverySources) {
  if (!source.includes(recoverySource)) {
    missing.push(`${sourcePath} is missing command recovery source ${recoverySource}`)
  }
}

for (const recoveryHint of recoveryHints) {
  if (!source.includes(recoveryHint)) {
    missing.push(`${sourcePath} is missing command recovery hint ${recoveryHint}`)
  }
}

for (const keyword of recoveryKeywords) {
  if (!source.includes(keyword)) {
    missing.push(`${sourcePath} is missing recovery search keyword "${keyword}"`)
  }
}

if (!source.includes('gatewayModels') || !source.includes('getModelPath')) {
  missing.push(`${sourcePath} is missing model catalog search integration`)
}

if (missing.length > 0) {
  console.error('Command palette contract failed:')
  for (const item of missing) {
    console.error(`- ${item}`)
  }
  process.exit(1)
}

console.log(
  `Command palette contract passed (${commandPaletteRoutes.length} navigation targets, recovery sources, plus model search).`,
)
