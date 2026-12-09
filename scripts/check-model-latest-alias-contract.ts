import {
  parseLatestModelAlias,
  resolveLatestModelAlias,
} from '#/lib/ai/model-latest-alias'
import {
  findGatewayModel,
  gatewayModels,
  listOpenAICompatibleModels,
} from '#/lib/ai/models'

const failures: Array<string> = []

expectEqual(
  parseLatestModelAlias('~openai/gpt-latest'),
  { vendor: 'openai', family: 'gpt' },
  'parse ~openai/gpt-latest',
)
expectEqual(
  resolveLatestModelAlias('~openai/gpt-latest', gatewayModels),
  'openai/gpt-6.1-sol',
  'resolve ~openai/gpt-latest',
)
expectEqual(
  resolveLatestModelAlias('anthropic/claude-latest', gatewayModels),
  'anthropic/claude-sonnet-5',
  'resolve plain anthropic/claude-latest',
)
expectEqual(
  findGatewayModel('~anthropic/claude-opus-latest')?.id,
  'anthropic/claude-opus-4.8',
  'find concrete model from latest alias',
)
expectEqual(
  findGatewayModel('anthropic/claude-opus-4.1')?.id,
  'anthropic/claude-opus-4.8',
  'preserve the Claude Opus 4.1 compatibility alias',
)
expectEqual(
  findGatewayModel('mistral/mistral-medium-latest')?.id,
  'mistral/mistral-medium-latest',
  'preserve concrete model ids ending in latest',
)

const catalog = listOpenAICompatibleModels()
expectAliases('openai/gpt-5.6-sol', [
  '~openai/gpt-5.6-latest',
])
expectAliases('openai/gpt-6.1-sol', ['~openai/gpt-latest', '~openai/gpt-6.1-latest'])
expectAliases('anthropic/claude-sonnet-5', [
  '~anthropic/latest',
  '~anthropic/claude-latest',
  '~anthropic/claude-sonnet-latest',
])
expectAliases('anthropic/claude-opus-4.8', [
  'anthropic/claude-opus-4.1',
  '~anthropic/claude-opus-latest',
])

if (failures.length > 0) {
  console.error('Latest model alias contract failed:')
  for (const failure of failures) {
    console.error(`- ${failure}`)
  }
  process.exit(1)
}

console.log('Latest model alias contract passed (request + catalog aliases).')

function expectAliases(modelId: string, aliases: Array<string>) {
  const model = catalog.data.find((item) => item.id === modelId)
  if (!model) {
    failures.push(`catalog is missing ${modelId}`)
    return
  }

  for (const alias of aliases) {
    if (!model.aliases.includes(alias)) {
      failures.push(`${modelId} is missing alias ${alias}`)
    }
  }
}

function expectEqual<T>(actual: T, expected: T, label: string) {
  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    failures.push(
      `${label}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`,
    )
  }
}
