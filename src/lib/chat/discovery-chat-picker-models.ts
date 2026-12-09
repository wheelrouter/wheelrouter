import type { GatewayModel, ModelSupportedParameter } from '#/lib/ai/models'
import type { OpenRouterDiscoveryModel } from '#/lib/openrouter-discovery-catalog'

export type DiscoveryChatPickerModel = GatewayModel & {
  discoveryOnly: true
}

const supportedParameters = new Set<ModelSupportedParameter>([
  'dimensions',
  'encoding_format',
  'frequency_penalty',
  'logit_bias',
  'logprobs',
  'max_completion_tokens',
  'max_tokens',
  'min_p',
  'parallel_tool_calls',
  'presence_penalty',
  'prediction',
  'reasoning',
  'response_format',
  'repetition_penalty',
  'seed',
  'service_tier',
  'stop',
  'stream',
  'stream_options',
  'structured_outputs',
  'temperature',
  'tool_choice',
  'tools',
  'top_a',
  'top_k',
  'top_logprobs',
  'top_p',
  'verbosity',
])

/** Public discovery is deliberately picker-visible but never a callable route. */
export function toDiscoveryChatPickerModels(
  models: readonly OpenRouterDiscoveryModel[],
): DiscoveryChatPickerModel[] {
  return models.flatMap((model) => {
    if (
      !model.architecture.inputModalities.includes('text') ||
      !model.architecture.outputModalities.includes('text') ||
      (model.expirationDate && Date.parse(model.expirationDate) <= Date.now())
    ) {
      return []
    }
    const [inputPrice, outputPrice] = [
      readTokenPrice(model.pricing.prompt),
      readTokenPrice(model.pricing.completion),
    ]
    const provider = model.id.split('/')[0]?.replace(/^~/, '') || 'openrouter'
    const categories: GatewayModel['categories'] = ['text']
    if (/code|coder|devstral|codestral/.test(`${model.id} ${model.name}`.toLowerCase())) {
      categories.push('coding')
    }
    if (/mini|nano|flash|haiku|turbo|instant/.test(`${model.id} ${model.name}`.toLowerCase())) {
      categories.push('fast')
    }
    if (/reason|thinking|deepseek|o[1-9](?:-|$)/.test(`${model.id} ${model.name}`.toLowerCase())) {
      categories.push('reasoning')
    }

    return [{
      billingMode: 'external_byok',
      catalogCreatedAt: model.created * 1000,
      capabilities: {
        contextWindow: model.contextLength,
        input: ['text'],
        output: ['text'],
        quantization: 'unknown',
      },
      categories,
      discoveryOnly: true as const,
      id: model.id,
      name: model.name,
      ownedBy: provider,
      pricing: {
        inputPerMillionUsd: inputPrice,
        outputPerMillionUsd: outputPrice,
      },
      provider: 'openrouter' as const,
      supportedParameters: model.supportedParameters.filter(
        (parameter): parameter is ModelSupportedParameter =>
          supportedParameters.has(parameter as ModelSupportedParameter),
      ),
      upstreamModel: model.id,
    }]
  })
}

function readTokenPrice(value: unknown) {
  if (typeof value !== 'string' || !value.trim()) return Number.NaN
  const price = Number(value) * 1_000_000
  return Number.isFinite(price) && price >= 0 ? price : Number.NaN
}
