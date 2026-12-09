import { existsSync, readFileSync } from 'node:fs'

const failures: Array<string> = []
let totalAssertions = 0

const helper = read('src/lib/first-call-recovery.ts')
const chat = read('src/routes/chat.tsx')
const playground = read('src/routes/playground.tsx')
const workspacesHome = read('src/routes/dashboard.tsx')
const contracts = read('scripts/check-contracts.ts')
const packageJson = read('package.json')

requireIncludes(helper, [
  'export type FirstCallRecoveryKind',
  'export type FirstCallRecoveryItemKey',
  'export type FirstCallRecoveryCopy',
  'export function classifyFirstCallFailure',
  'export function buildFirstCallRecoveryItems',
  '402 insufficient_credits',
  'low_balance auto_top_up',
  '429 quota_exceeded',
  '404 model_not_found',
  '/dashboard#billing',
  '/dashboard#workspaces',
  '/models',
  'formatNullableMicroUsd',
  'replaceRecoveryTemplate',
])

requireIncludes(chat, [
  /from\s+(['"])#\/lib\/first-call-recovery\1/,
  'buildFirstCallRecoveryItems',
  'classifyFirstCallFailure',
  'type FirstCallRecoveryItem',
  'data-chat-billing-recovery-item={item.key}',
])

requireIncludes(playground, [
  /from\s+(['"])#\/lib\/first-call-recovery\1/,
  'buildFirstCallRecoveryItems',
  'classifyFirstCallFailure',
  'type FirstCallRecoveryItem',
  'data-playground-billing-recovery-item={item.key}',
])

requireIncludes(workspacesHome, [
  'id="workspaces"',
  'id="api-keys"',
  'id="billing"',
])

requireIncludes(packageJson, [
  '"first-call-recovery:check"',
  'scripts/check-first-call-recovery-contract.ts',
])

requireIncludes(contracts, [
  'First call recovery shared contract',
  'scripts/check-first-call-recovery-contract.ts',
])

if (failures.length > 0) {
  console.error('First call recovery shared contract failed:')
  for (const failure of failures) {
    console.error(`- ${failure}`)
  }
  process.exit(1)
}

console.log(`First call recovery shared contract passed: ${totalAssertions}/${totalAssertions} assertions passed.`)

function read(path: string) {
  if (!existsSync(path)) {
    failures.push(`${path} is missing`)
    return ''
  }

  return readFileSync(path, 'utf8')
}

function requireIncludes(contents: string, needles: Array<string | RegExp>) {
  for (const needle of needles) {
    totalAssertions += 1
    if (!(typeof needle === 'string' ? contents.includes(needle) : needle.test(contents))) {
      failures.push(`missing ${typeof needle === 'string' ? JSON.stringify(needle) : needle.toString()}`)
    }
  }
}
