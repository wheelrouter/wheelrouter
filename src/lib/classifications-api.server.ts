import { gatewayModels, type GatewayModel } from '#/lib/ai/models'
import { authenticateApiRequest } from '#/lib/openai-compatible'

const TASKS = [
  {
    tag: 'agentic',
    displayName: 'Agentic',
    macroCategory: 'automation',
    matches: (model: GatewayModel) => model.supportedParameters.includes('tools'),
  },
  {
    tag: 'coding',
    displayName: 'Coding',
    macroCategory: 'developer',
    matches: (model: GatewayModel) => model.categories.includes('coding'),
  },
  {
    tag: 'intelligence',
    displayName: 'Intelligence',
    macroCategory: 'reasoning',
    matches: (model: GatewayModel) => model.categories.includes('reasoning'),
  },
] as const

export async function handleTaskClassificationsRequest(request: Request) {
  const authResult = await authenticateApiRequest(request)

  if (authResult instanceof Response) {
    return authResult
  }

  const url = new URL(request.url)
  const window = url.searchParams.get('window') ?? '7d'

  if (window !== '7d') {
    return Response.json(
      {
        error: {
          code: 'invalid_window',
          message: 'Only window=7d is supported for task classifications.',
        },
      },
      { status: 400 },
    )
  }

  const taggedModels = TASKS.map((task) => ({
    ...task,
    models: gatewayModels.filter(task.matches),
  }))
  const totalAssignments = taggedModels.reduce(
    (sum, task) => sum + task.models.length,
    0,
  )

  const classifications = taggedModels.map((task) => {
    const usageShare = share(task.models.length, totalAssignments)

    return {
      tag: task.tag,
      display_name: task.displayName,
      macro_category: task.macroCategory,
      usage_share: usageShare,
      token_share: usageShare,
      category_usage_share: usageShare,
      category_token_share: usageShare,
      models: task.models.map((model) => ({
        id: model.id,
        tag_usage_share: share(1, task.models.length),
        tag_token_share: share(1, task.models.length),
      })),
    }
  })

  const macroCategories = Array.from(
    new Map(
      TASKS.map((task) => [
        task.macroCategory,
        {
          key: task.macroCategory,
          label: toTitleCase(task.macroCategory),
          modelCount: 0,
        },
      ]),
    ).values(),
  ).map((macroCategory) => {
    const modelIds = new Set<string>()

    for (const task of taggedModels) {
      if (task.macroCategory !== macroCategory.key) {
        continue
      }

      for (const model of task.models) {
        modelIds.add(model.id)
      }
    }

    macroCategory.modelCount = modelIds.size
    const usageShare = share(modelIds.size, gatewayModels.length)

    return {
      key: macroCategory.key,
      label: macroCategory.label,
      usage_share: usageShare,
      token_share: usageShare,
    }
  })

  return Response.json({
    data: {
      as_of: new Date(0).toISOString(),
      classifications,
      macro_categories: macroCategories,
      window_days: 7,
    },
  })
}

function share(value: number, total: number) {
  return total > 0 ? Number((value / total).toFixed(6)) : 0
}

function toTitleCase(value: string) {
  return value.replace(/(^|[-_\s])\w/g, (match) => match.toUpperCase())
}
