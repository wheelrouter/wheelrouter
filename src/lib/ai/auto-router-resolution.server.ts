import { isAutoRouterModel, parsePlugins } from '#/lib/gateway-core/plugins'
import { runAutoRouterPlugin } from '#/lib/gateway-core/auto-router-plugin'
import { openAIError } from '#/lib/gateway-core/openai-compatible'

// Resolve once, before authorization and price capture. Only server context can
// mark a request resolved; clients cannot skip the final model policy check.
export async function resolveChatAutoRouter(body: Record<string, unknown>, allowedModels?: string[]) {
  const plugin = parsePlugins(body).find((item) => item.id === 'auto-router')
  if (!plugin && !isAutoRouterModel(body.model)) return { body, selectedModel: null }
  const { getProviderOperationalSignals } = await import('#/lib/usage.server')
  const result = runAutoRouterPlugin({
    plugin: plugin ?? { id: 'auto-router' },
    operationalSignals: await getProviderOperationalSignals(),
    policyAllowedModels: allowedModels,
  })
  if (!result) return openAIError('Auto-router could not select an authorized model.', 403, 'model_not_allowed', 'permission_error')
  // A model list must not take precedence over the concrete authorized selection.
  const { models: _models, ...rest } = body
  return { body: { ...rest, model: result.selectedModelId }, selectedModel: result.selectedModelId }
}
