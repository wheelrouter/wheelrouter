// First-cut MCP tool registry + dispatch for the hosted MCP server.
//
// These tools are READ-ONLY and expose only already-public catalog / rankings
// data (the same data our public /models and /rankings pages serve). They are
// intentionally unauthenticated for this first cut.
//
// FOLLOW-UP: per-user auth + an OAuth-minted scoped key (like OpenRouter's
// hosted MCP) belongs here before any tool touches user-scoped, billing, or
// otherwise non-public data. Do not add such tools without that gate.

import {
  findGatewayModel,
  listOpenAICompatibleModels,
} from '#/lib/ai/models'
import { listGatewayModelEndpoints } from '#/lib/ai/model-endpoints'
import { listProviderCatalog } from '#/lib/ai/providers'
import { createLlmsFullTxt } from '#/lib/llms-docs.server'

export type McpToolDefinition = {
  name: string
  description: string
  inputSchema: {
    type: 'object'
    properties: Record<string, unknown>
    required?: Array<string>
    additionalProperties?: boolean
  }
}

type McpToolHandler = (args: Record<string, unknown>) => Promise<unknown> | unknown

type McpTool = McpToolDefinition & { handler: McpToolHandler }

const tools: Array<McpTool> = [
  {
    name: 'models_list',
    description:
      'List the public model catalog (OpenAI-compatible model objects: id, ' +
      'pricing, context window, modalities). Wraps the gateway model catalog.',
    inputSchema: {
      type: 'object',
      properties: {},
      additionalProperties: false,
    },
    // Wraps listOpenAICompatibleModels() from src/lib/ai/models.ts.
    handler: () => listOpenAICompatibleModels(),
  },
  {
    name: 'model_get',
    description:
      'Look up a single catalog model by its id (e.g. "openai/gpt-4.1-mini"). ' +
      'Returns the full gateway model record, or an error if not found.',
    inputSchema: {
      type: 'object',
      properties: {
        id: {
          type: 'string',
          description: 'Model id, e.g. "openai/gpt-4.1-mini".',
        },
      },
      required: ['id'],
      additionalProperties: false,
    },
    // Wraps findGatewayModel(id) from src/lib/ai/models.ts.
    handler: (args) => {
      const id = args.id
      if (typeof id !== 'string' || id.length === 0) {
        throw new McpToolError('model_get requires a string "id" argument')
      }
      const model = findGatewayModel(id)
      if (!model) {
        throw new McpToolError(`Model not found: ${id}`)
      }
      return model
    },
  },
  {
    name: 'rankings_top',
    description:
      'Top models by usage over the public completed window (requests, tokens, ' +
      'cost, latency, error rate). Wraps the public model rankings aggregate.',
    inputSchema: {
      type: 'object',
      properties: {},
      additionalProperties: false,
    },
    // Wraps listPublicModelRankings() from src/lib/usage.server.ts.
    handler: async () => {
      const { listPublicModelRankings } = await import('#/lib/usage.server')
      return listPublicModelRankings()
    },
  },
  {
    name: 'model_endpoints',
    description:
      'List the provider endpoints for a single catalog model by id (e.g. ' +
      '"openai/gpt-4.1-mini"): per-provider pricing, latency, throughput, ' +
      'uptime, data policy, and a derived endpoint summary. Wraps the public ' +
      'model-endpoints surface used by /models/{author}/{slug}/endpoints.',
    inputSchema: {
      type: 'object',
      properties: {
        id: {
          type: 'string',
          description: 'Model id, e.g. "openai/gpt-4.1-mini".',
        },
      },
      required: ['id'],
      additionalProperties: false,
    },
    // Wraps findGatewayModel(id) + listGatewayModelEndpoints(model) from
    // src/lib/ai/model-endpoints.ts.
    handler: (args) => {
      const id = args.id
      if (typeof id !== 'string' || id.length === 0) {
        throw new McpToolError('model_endpoints requires a string "id" argument')
      }
      const model = findGatewayModel(id)
      if (!model) {
        throw new McpToolError(`Model not found: ${id}`)
      }
      return listGatewayModelEndpoints(model)
    },
  },
  {
    name: 'docs_search',
    description:
      'Case-insensitive search over the public developer docs / llms.txt ' +
      'content. Returns matching sections and snippets (with their section ' +
      'heading) for a query string. Wraps the llms-full docs builder.',
    inputSchema: {
      type: 'object',
      properties: {
        query: {
          type: 'string',
          description: 'Search text, e.g. "quickstart" or "byok".',
        },
      },
      required: ['query'],
      additionalProperties: false,
    },
    // Wraps createLlmsFullTxt() from src/lib/llms-docs.server.ts and runs a
    // simple case-insensitive substring search over its lines.
    handler: (args) => {
      const query = args.query
      if (typeof query !== 'string' || query.trim().length === 0) {
        throw new McpToolError('docs_search requires a non-empty string "query"')
      }
      return searchDocs(query)
    },
  },
  {
    name: 'providers_list',
    description:
      'List the public provider catalog: id, name, description, regions, data ' +
      'policy, capability/feature flags, model count, max context window, and ' +
      'price range — merged with each provider’s public operational health ' +
      '(requests, error rate, avg latency ms, and a derived status). Wraps the ' +
      'public provider catalog + provider status surfaces.',
    inputSchema: {
      type: 'object',
      properties: {},
      additionalProperties: false,
    },
    // Wraps listProviderCatalog() from src/lib/ai/providers.ts and merges in
    // listPublicProviderStatus() from src/lib/usage.server.ts by provider id.
    handler: async () => {
      const { listPublicProviderStatus } = await import('#/lib/usage.server')
      const [catalog, status] = await Promise.all([
        Promise.resolve(listProviderCatalog()),
        listPublicProviderStatus(),
      ])
      const statusById = new Map(status.map((entry) => [entry.provider, entry]))
      return {
        providers: catalog.map((provider) => {
          const health = statusById.get(provider.id)
          return {
            ...provider,
            health: health
              ? {
                  avgLatencyMs: health.avgLatencyMs,
                  errorRate: health.errorRate,
                  lastSeenAt: health.lastSeenAt,
                  requests: health.requests,
                  status: health.status,
                }
              : null,
          }
        }),
      }
    },
  },
  {
    name: 'compare_models',
    description:
      'Compare multiple catalog models side by side by their ids (e.g. ' +
      '["openai/gpt-4.1-mini", "anthropic/claude-3.5-sonnet"]). Returns a ' +
      'compact per-model view of provider, pricing (USD per million tokens), ' +
      'context window, input/output modalities, and categories. Unknown ids ' +
      'are reported in "not_found". Wraps the gateway model catalog.',
    inputSchema: {
      type: 'object',
      properties: {
        ids: {
          type: 'array',
          items: { type: 'string' },
          minItems: 1,
          description:
            'Model ids to compare, e.g. ["openai/gpt-4.1-mini", "xai/grok-2"].',
        },
      },
      required: ['ids'],
      additionalProperties: false,
    },
    // Wraps findGatewayModel(id) from src/lib/ai/models.ts for each id.
    handler: (args) => {
      const ids = args.ids
      if (
        !Array.isArray(ids) ||
        ids.length === 0 ||
        !ids.every((id) => typeof id === 'string' && id.length > 0)
      ) {
        throw new McpToolError(
          'compare_models requires a non-empty "ids" array of model id strings',
        )
      }
      const models: Array<unknown> = []
      const notFound: Array<string> = []
      for (const id of ids as Array<string>) {
        const model = findGatewayModel(id)
        if (!model) {
          notFound.push(id)
          continue
        }
        models.push({
          id: model.id,
          name: model.name,
          provider: model.provider,
          contextWindow: model.capabilities.contextWindow,
          input: model.capabilities.input,
          output: model.capabilities.output,
          categories: model.categories,
          pricing: {
            inputPerMillionUsd: model.pricing.inputPerMillionUsd,
            outputPerMillionUsd: model.pricing.outputPerMillionUsd,
          },
        })
      }
      return { models, not_found: notFound }
    },
  },
]

function searchDocs(query: string) {
  const needle = query.trim().toLowerCase()
  // Use a stable, protocol-relative-ish base so returned links are usable;
  // the docs content itself is what we search.
  const docs = createLlmsFullTxt('https://ai-gateway.example')
  const lines = docs.split('\n')

  let currentSection = 'WheelRouter'
  const matches: Array<{ section: string; text: string }> = []
  for (const line of lines) {
    const heading = line.match(/^#{1,3}\s+(.*)$/)
    if (heading) {
      currentSection = heading[1].trim()
    }
    if (line.trim().length === 0) continue
    if (line.toLowerCase().includes(needle)) {
      matches.push({ section: currentSection, text: line.trim() })
    }
  }

  return { query, match_count: matches.length, matches }
}

export class McpToolError extends Error {}

export function listMcpTools(): Array<McpToolDefinition> {
  return tools.map(({ name, description, inputSchema }) => ({
    name,
    description,
    inputSchema,
  }))
}

export async function callMcpTool(
  name: unknown,
  args: unknown,
): Promise<unknown> {
  if (typeof name !== 'string') {
    throw new McpToolError('tools/call requires a string "name"')
  }
  const tool = tools.find((candidate) => candidate.name === name)
  if (!tool) {
    throw new McpToolError(`Unknown tool: ${name}`)
  }
  const normalizedArgs =
    args && typeof args === 'object' && !Array.isArray(args)
      ? (args as Record<string, unknown>)
      : {}
  return tool.handler(normalizedArgs)
}
