import { existsSync, readFileSync } from 'node:fs'
import { pricingCopy } from '../src/components/pricing/pricing-copy'

const failures: Array<string> = []

const pricingRoute = read('src/routes/pricing.tsx')
const pricingComponent = read('src/components/pricing/PricingPage.tsx')
const styles = read('src/components/pricing/pricing-reference.css')

requireIncludes(pricingRoute, ['component: PricingPage', 'pricing-reference.css?url'])
requireIncludes(pricingComponent, [
  'copy.groups.map', 'group.items.map', '<details key={question}>', '<summary>',
  'aria-labelledby={`price-group-${group.id}`}', 'BYOK_PLATFORM_FEE_RATE',
  'BYOK_FREE_MONTHLY_REQUESTS', 'CREDIT_TOPUP_PRESETS_USD',
])
requireIncludes(styles, ['.price-faq-group', '.price-faq-group details[open]', '@media (max-width: 640px)'])
for (const [locale, copy] of Object.entries(pricingCopy)) {
  const groups: ReadonlyArray<{ id: string; items: ReadonlyArray<readonly [string, string]> }> = copy.groups
  const groupIds = groups.map(group => group.id)
  for (const id of ['billing', 'usage', 'routing', 'privacy', 'models', 'reliability']) {
    if (!groupIds.includes(id)) failures.push(`${locale}: missing FAQ section ${id}`)
  }
  const questions = groups.flatMap(group => group.items)
  if (questions.length !== 24) failures.push(`${locale}: expected 24 pricing answers`)
  if (questions.some(([question, answer]) => !question.trim() || !answer.trim())) failures.push(`${locale}: empty FAQ question or answer`)
  if (new Set(questions.map(([question]) => question)).size !== questions.length) failures.push(`${locale}: duplicate FAQ questions`)
  for (const token of ['{count}', '{fee}', '{packs}']) {
    if (!questions.some(([, answer]) => answer.includes(token))) failures.push(`${locale}: missing dynamic policy token ${token}`)
  }
}

requireNotIncludes(pricingComponent, [
  'className="price-model-list"',
  'pricing.modelRates',
  'pricing.modelRatesBody',
  'pricing.usage',
])

if (failures.length > 0) {
  console.error('Pricing FAQ contract failed:')
  for (const failure of failures) {
    console.error(`- ${failure}`)
  }
  process.exit(1)
}

console.log('Pricing FAQ contract passed.')

function read(path: string) {
  if (!existsSync(path)) {
    failures.push(`${path} is missing`)
    return ''
  }

  return readFileSync(path, 'utf8')
}

function requireIncludes(contents: string, needles: Array<string>) {
  for (const needle of needles) {
    if (!contents.includes(needle)) {
      failures.push(`missing ${JSON.stringify(needle)}`)
    }
  }
}

function requireNotIncludes(contents: string, needles: Array<string>) {
  for (const needle of needles) {
    if (contents.includes(needle)) {
      failures.push(`source should not include ${JSON.stringify(needle)}`)
    }
  }
}
