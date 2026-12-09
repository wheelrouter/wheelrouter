import { gatewayModels } from '#/lib/ai/models'
import { authenticateApiRequest, openAIError } from '#/lib/openai-compatible'

type BenchmarkSource = 'artificial-analysis' | 'design-arena'
type BenchmarkTaskType = 'agentic' | 'coding' | 'intelligence'
type BenchmarkArena = 'agents' | 'builders' | 'models'

const SOURCES = new Set<BenchmarkSource>(['artificial-analysis', 'design-arena'])
const TASK_TYPES = new Set<BenchmarkTaskType>(['agentic', 'coding', 'intelligence'])
const ARENAS = new Set<BenchmarkArena>(['agents', 'builders', 'models'])

export async function handleBenchmarksListRequest(request: Request) {
  const authResult = await authenticateApiRequest(request)

  if (authResult instanceof Response) {
    return authResult
  }

  const url = new URL(request.url)
  const source = readSource(url.searchParams.get('source'))
  const taskType = readTaskType(url.searchParams.get('task_type'))
  const arena = readArena(url.searchParams.get('arena'))
  const category = url.searchParams.get('category')?.trim().toLowerCase()
  const maxResults = readMaxResults(url.searchParams.get('max_results'))

  if (source instanceof Response) return source
  if (taskType instanceof Response) return taskType
  if (arena instanceof Response) return arena

  const selectedSource = source ?? 'artificial-analysis'
  const selectedTaskType = taskType ?? 'intelligence'
  const selectedArena = arena ?? 'models'
  const matchingModels = gatewayModels
    .filter(
      (model) =>
        !category ||
        (model.categories as ReadonlyArray<string>).includes(category),
    )
    .slice(0, maxResults)
  const rows =
    selectedSource === 'design-arena'
      ? matchingModels.map((model, index) =>
          toDesignArenaBenchmark(model, index, selectedArena, category),
        )
      : matchingModels.map(toArtificialAnalysisBenchmark)

  return Response.json({
    data: rows,
    meta: {
      as_of: new Date(0).toISOString(),
      citation:
        'Local WheelRouter catalog-derived benchmark preview; not an external benchmark claim.',
      model_count: rows.length,
      source: selectedSource,
      source_url: 'http://localhost:3000/models',
      task_type: selectedTaskType,
      version: 'local-catalog-v1',
    },
  })
}

function toArtificialAnalysisBenchmark(model: (typeof gatewayModels)[number]) {
  const categories = model.categories as ReadonlyArray<string>
  const supportedParameters = model.supportedParameters as ReadonlyArray<string>
  const coding = categories.includes('coding') ? 72 : 48
  const agentic = supportedParameters.includes('tools') ? 68 : 42
  const intelligence = Math.min(95, Math.round(Math.log10(model.capabilities.contextWindow) * 12))

  return {
    agentic_index: agentic,
    coding_index: coding,
    display_name: model.name,
    intelligence_index: intelligence,
    model_permaslug: model.id,
    pricing: toBenchmarkPricing(model),
    source: 'artificial-analysis' as const,
  }
}

function toDesignArenaBenchmark(
  model: (typeof gatewayModels)[number],
  index: number,
  arena: BenchmarkArena,
  category: string | undefined,
) {
  const winRate = Math.max(0.5, 0.75 - index * 0.015)

  return {
    arena,
    avg_generation_time_ms: 900 + index * 70,
    category: category ?? model.categories[0] ?? 'general',
    display_name: model.name,
    elo: Math.round(1200 + (winRate - 0.5) * 1000),
    model_permaslug: model.id,
    pricing: toBenchmarkPricing(model),
    source: 'design-arena' as const,
    tournament_stats: {
      losses: index,
      matches: 20 + index,
      wins: Math.round((20 + index) * winRate),
    },
    win_rate: Number(winRate.toFixed(3)),
  }
}

function toBenchmarkPricing(model: (typeof gatewayModels)[number]) {
  return {
    completion: pricePerTokenString(model.pricing.outputPerMillionUsd),
    prompt: pricePerTokenString(model.pricing.inputPerMillionUsd),
  }
}

function pricePerTokenString(perMillionUsd: number) {
  return (perMillionUsd / 1_000_000).toFixed(10).replace(/0+$/, '').replace(/\.$/, '.0')
}

function readSource(input: string | null) {
  if (!input) return undefined
  const value = input.trim().toLowerCase()
  if (SOURCES.has(value as BenchmarkSource)) return value as BenchmarkSource
  return openAIError('Unsupported source value.', 400, 'invalid_source')
}

function readTaskType(input: string | null) {
  if (!input) return undefined
  const value = input.trim().toLowerCase()
  if (TASK_TYPES.has(value as BenchmarkTaskType)) return value as BenchmarkTaskType
  return openAIError('Unsupported task_type value.', 400, 'invalid_task_type')
}

function readArena(input: string | null) {
  if (!input) return undefined
  const value = input.trim().toLowerCase()
  if (ARENAS.has(value as BenchmarkArena)) return value as BenchmarkArena
  return openAIError('Unsupported arena value.', 400, 'invalid_arena')
}

function readMaxResults(input: string | null) {
  if (!input) {
    return 50
  }

  const parsed = Number(input)

  if (!Number.isInteger(parsed) || parsed < 1) {
    return 50
  }

  return Math.min(parsed, 100)
}
