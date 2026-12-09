import { describe, expect, it } from 'vitest'

import {
  countOpenAICompatibleModels,
  estimateModelCostMicroUsd,
  findGatewayModel,
  gatewayModels,
  isModelAllowedByPolicy,
  listOpenAICompatibleModels,
} from './models'

describe('gateway model catalog', () => {
  it('finds models by gateway id and upstream id', () => {
    expect(findGatewayModel('openai/gpt-4.1-mini')?.upstreamModel).toBe(
      'gpt-4.1-mini',
    )
    expect(findGatewayModel('gpt-4o-mini')?.id).toBe('openai/gpt-4o-mini')
    expect(findGatewayModel(null)).toBeNull()
  })

  it('resolves stable model aliases', () => {
    expect(findGatewayModel('auto')?.id).toBe('openai/gpt-4.1-mini')
    expect(findGatewayModel('openai/latest')?.id).toBe('openai/gpt-6.1-sol')
    expect(findGatewayModel('openai/nitro')?.id).toBe('openai/gpt-6.1-terra')
    expect(findGatewayModel('gpt-5.6')?.id).toBe('openai/gpt-5.6-sol')
    expect(findGatewayModel('openai/gpt-4.1-mini:nitro')?.id).toBe(
      'openai/gpt-4.1-mini',
    )
    expect(findGatewayModel('openai/gpt-4.1-mini:floor')?.id).toBe(
      'openai/gpt-4.1-mini',
    )
    expect(findGatewayModel('anthropic/latest')?.id).toBe(
      'anthropic/claude-sonnet-5',
    )
    expect(findGatewayModel('anthropic/claude-opus-4.1')?.id).toBe(
      'anthropic/claude-opus-4.8',
    )
    expect(findGatewayModel('gemini/latest')?.id).toBe(
      'gemini/gemini-2.5-flash',
    )
    expect(findGatewayModel('groq/latest')?.id).toBe(
      'groq/openai-gpt-oss-120b',
    )
    expect(findGatewayModel('moonshotai/latest')?.id).toBe(
      'moonshotai/kimi-k3',
    )
    expect(findGatewayModel('qwen/latest')?.id).toBe(
      'qwen/qwen3.8-2.4t-a95b',
    )
    expect(findGatewayModel('tencent/latest')?.id).toBe('tencent/hy3')
    expect(findGatewayModel('z-ai/latest')?.id).toBe('z-ai/glm-5.3-flash')
  })

  it('canonicalizes immutable rename aliases for persisted model policies only', () => {
    expect(
      isModelAllowedByPolicy('anthropic/claude-opus-4.8', [
        'anthropic/claude-opus-4.1',
      ]),
    ).toBe(true)
    expect(
      isModelAllowedByPolicy('openai/gpt-5.6-sol', ['openai/latest']),
    ).toBe(false)
  })

  it('publishes current OpenAI and Anthropic catalog facts', () => {
    expect(findGatewayModel('openai/gpt-5.6-sol')).toMatchObject({
      capabilities: { contextWindow: 1_050_000 },
      pricing: {
        inputPerMillionUsd: 5,
        longContext: {
          inputMultiplier: 2,
          outputMultiplier: 1.5,
          promptTokenThreshold: 272_000,
        },
        outputPerMillionUsd: 30,
      },
      upstreamModel: 'gpt-5.6-sol',
    })
    expect(findGatewayModel('openai/gpt-5.6-terra')).toMatchObject({
      capabilities: { contextWindow: 1_050_000 },
      pricing: { inputPerMillionUsd: 2.5, outputPerMillionUsd: 15 },
      upstreamModel: 'gpt-5.6-terra',
    })
    expect(findGatewayModel('anthropic/claude-sonnet-5')).toMatchObject({
      capabilities: { contextWindow: 1_000_000 },
      pricing: { inputPerMillionUsd: 2, outputPerMillionUsd: 10 },
      upstreamModel: 'claude-sonnet-5',
    })
    expect(findGatewayModel('anthropic/claude-opus-4.8')).toMatchObject({
      capabilities: { contextWindow: 1_000_000 },
      pricing: { inputPerMillionUsd: 5, outputPerMillionUsd: 25 },
      upstreamModel: 'claude-opus-4-8',
    })
  })

  it('publishes current DeepSeek Flash tariff and preserves retired model IDs', () => {
    expect(findGatewayModel('deepseek/latest')).toMatchObject({
      id: 'deepseek/deepseek-v4.1-flash-1017',
      upstreamModel: 'deepseek-flash',
      billingMode: 'external_byok',
      capabilities: { contextWindow: 1_048_576 },
      pricing: {
        inputPerMillionUsd: 0.3,
        outputPerMillionUsd: 1.2,
      },
    })
    expect(findGatewayModel('deepseek/deepseek-v4-flash')?.id).toBe(
      'deepseek/deepseek-v4.1-flash-1017',
    )
    expect(findGatewayModel('deepseek/deepseek-v4-pro')?.id).toBe(
      'deepseek/deepseek-v4.1-flash-1017',
    )
    expect(
      isModelAllowedByPolicy('deepseek/deepseek-v4.1-flash-1017', [
        'deepseek/deepseek-v4-pro',
      ]),
    ).toBe(true)
  })

  it('publishes exact Moonshot K3 and legacy Kimi catalog facts', () => {
    expect(findGatewayModel('moonshotai/kimi-k3')).toMatchObject({
      id: 'moonshotai/kimi-k3',
      upstreamModel: 'kimi-k3',
      billingMode: 'external_byok',
      capabilities: { contextWindow: 262_144 },
      pricing: {
        inputPerMillionUsd: 3,
        outputPerMillionUsd: 15,
      },
    })

    for (const id of [
      'moonshotai/kimi-k2.7-code',
      'moonshotai/kimi-k2.6',
    ]) {
      expect(findGatewayModel(id)).toMatchObject({
        id,
        provider: 'moonshotai',
        billingMode: 'external_byok',
        capabilities: { contextWindow: 262_144 },
        pricing: {
          inputPerMillionUsd: 0.95,
          outputPerMillionUsd: 4,
        },
      })
    }
  })

  it('publishes the hosted open-weight Tencent, Qwen, and GLM model routes', () => {
    expect(findGatewayModel('tencent/hy3')).toMatchObject({
      provider: 'tencent',
      upstreamModel: 'hy3',
      billingMode: 'external_byok',
      pricing: {
        inputPerMillionUsd: 0.132,
        outputPerMillionUsd: 0.528,
      },
    })
    expect(findGatewayModel('qwen/qwen3.8-2.4t-a95b')).toMatchObject({
      provider: 'qwen',
      upstreamModel: 'qwen3.8-2.4t-a95b',
      billingMode: 'external_byok',
      pricing: {
        inputPerMillionUsd: 2.5,
        outputPerMillionUsd: 7.5,
      },
    })
    expect(findGatewayModel('z-ai/glm-5.3-flash')).toMatchObject({
      provider: 'z-ai',
      upstreamModel: 'glm-5.3-flash',
      billingMode: 'external_byok',
      pricing: {
        inputPerMillionUsd: 0.15,
        outputPerMillionUsd: 0.5,
      },
    })
  })

  it('lists OpenAI-compatible models with allowlist filtering', () => {
    const allModels = listOpenAICompatibleModels()
    expect(allModels.object).toBe('list')
    expect(allModels.data.length).toBe(gatewayModels.length)
    expect(allModels.data.some((model) => model.aliases.length > 0)).toBe(true)
    expect(allModels.data[0]).toMatchObject({
      default_parameters: null,
      expiration_date: null,
      knowledge_cutoff: null,
      supported_voices: null,
    })
    expect(allModels.data[0]?.links.details).toMatch(
      /^\/api\/v1\/models\/.+\/endpoints$/,
    )

    const filtered = listOpenAICompatibleModels({
      allowedModels: ['openai/gpt-4o-mini'],
    })
    expect(filtered.data).toHaveLength(1)
    expect(filtered.data[0]?.id).toBe('openai/gpt-4o-mini')
    expect(filtered.data[0]?.architecture.output_modalities).toEqual(['text'])
    expect(filtered.data[0]?.categories).toContain('fast')
    expect(filtered.data[0]?.supported_parameters).toContain('response_format')
    expect(filtered.data[0]?.supported_parameters).toContain('stream_options')
    expect(filtered.data[0]?.supported_parameters).toContain('tools')
    expect(filtered.data[0]?.pricing.prompt).toBe('0.00000015')
    expect(filtered.data[0]?.top_provider.max_completion_tokens).toBe(16_384)
    expect(filtered.data[0]?.per_request_limits).toEqual({
      completion_tokens: 16_384,
      prompt_tokens: filtered.data[0]?.context_length,
      total_tokens: filtered.data[0]?.context_length,
    })
  })

  it('counts OpenAI-compatible models with allowlist filtering', () => {
    const allModels = countOpenAICompatibleModels()

    expect(allModels.data.count).toBe(gatewayModels.length)
    expect(allModels.data.total).toBe(gatewayModels.length)
    expect(allModels.data.filtered).toBe(false)
    expect(allModels.data.providers).toBeGreaterThan(1)
    expect(allModels.data.aliases).toBeGreaterThan(0)

    const filtered = countOpenAICompatibleModels({
      allowedModels: ['openai/gpt-4o-mini'],
    })
    expect(filtered.data.count).toBe(1)
    expect(filtered.data.total).toBe(gatewayModels.length)
    expect(filtered.data.filtered).toBe(true)
  })

  it('filters models by output modality', () => {
    const textModels = countOpenAICompatibleModels({ outputModalities: ['text'] })
    const embeddingModels = countOpenAICompatibleModels({
      outputModalities: ['embeddings'],
    })
    const imageModels = countOpenAICompatibleModels({ outputModalities: ['image'] })

    expect(textModels.data.count).toBeLessThan(gatewayModels.length)
    expect(embeddingModels.data.count).toBe(1)
    expect(imageModels.data.count).toBe(0)
  })

  it('filters models by input modality', () => {
    const textInputModels = countOpenAICompatibleModels({ inputModalities: ['text'] })
    const imageInputModels = listOpenAICompatibleModels({ inputModalities: ['image'] })
    const fileInputModels = countOpenAICompatibleModels({ inputModalities: ['file'] })

    expect(textInputModels.data.count).toBe(gatewayModels.length)
    expect(fileInputModels.data.count).toBe(0)
    expect(imageInputModels.data.length).toBeGreaterThan(0)
    expect(
      imageInputModels.data.every((model) =>
        model.architecture.input_modalities.includes('image'),
      ),
    ).toBe(true)
  })

  it('filters models by category and supported parameters', () => {
    const codingModels = listOpenAICompatibleModels({ categories: ['coding'] })
    const structuredOutputModels = listOpenAICompatibleModels({
      supportedParameters: ['response_format'],
    })
    const strictModels = countOpenAICompatibleModels({
      categories: ['fast'],
      supportedParameters: ['response_format', 'tools'],
    })
    const maxCompletionModels = listOpenAICompatibleModels({
      supportedParameters: ['max_completion_tokens'],
    })

    expect(codingModels.data.length).toBeGreaterThan(1)
    expect(
      codingModels.data.every((model) => model.categories.includes('coding')),
    ).toBe(true)
    expect(
      structuredOutputModels.data.every((model) =>
        model.supported_parameters.includes('response_format'),
      ),
    ).toBe(true)
    expect(
      strictModels.data.count,
    ).toBeGreaterThan(0)
    expect(maxCompletionModels.data.length).toBeLessThan(gatewayModels.length)
    expect(strictModels.data.filtered).toBe(true)
  })

  it('filters models by provider and search query for catalog discovery', () => {
    const openAiGptModels = listOpenAICompatibleModels({
      providers: ['openai'],
      query: 'gpt',
    })
    const anthropicSearch = countOpenAICompatibleModels({
      providers: ['anthropic'],
      query: 'sonnet',
    })

    expect(openAiGptModels.data.length).toBeGreaterThan(0)
    expect(openAiGptModels.data.every((model) => model.id.includes('gpt'))).toBe(
      true,
    )
    expect(anthropicSearch.data.count).toBeGreaterThan(0)
    expect(anthropicSearch.data.filtered).toBe(true)
  })

  it('filters models by price ceilings and minimum context window', () => {
    const budgetLongContextModels = listOpenAICompatibleModels({
      maxInputPricePerMillionUsd: 2,
      maxOutputPricePerMillionUsd: 8,
      minContextWindow: 128_000,
    })
    const constrainedCount = countOpenAICompatibleModels({
      maxInputPricePerMillionUsd: 0.5,
      maxOutputPricePerMillionUsd: 2,
    })

    expect(budgetLongContextModels.data.length).toBeGreaterThan(0)
    expect(
      budgetLongContextModels.data.every(
        (model) =>
          model.pricing.input_per_million_usd <= 2 &&
          model.pricing.output_per_million_usd <= 8 &&
          model.context_length >= 128_000,
      ),
    ).toBe(true)
    expect(constrainedCount.data.count).toBeLessThan(gatewayModels.length)
    expect(constrainedCount.data.filtered).toBe(true)
  })

  it('includes v0.6 provider network models', () => {
    const providerIds = new Set(gatewayModels.map((model) => model.provider))

    expect(providerIds).toEqual(
      new Set([
        'anthropic',
        'deepseek',
        'gemini',
        'groq',
        'mistral',
        'moonshotai',
        'openai',
        'qwen',
        'tencent',
        'together',
        'z-ai',
        'xai',
      ]),
    )
  })

  it('estimates micro-dollar cost from per-million token pricing', () => {
    const model = findGatewayModel('openai/gpt-4.1-mini')
    expect(model).not.toBeNull()

    expect(
      estimateModelCostMicroUsd({
        completionTokens: 500,
        model: model!,
        promptTokens: 1000,
      }),
    ).toBe(1200)
  })

  it('applies GPT-5.6 long-context pricing to the full request above 272K input tokens', () => {
    const model = findGatewayModel('openai/gpt-5.6-sol')
    expect(model).not.toBeNull()

    expect(
      estimateModelCostMicroUsd({
        completionTokens: 1_000,
        model: model!,
        promptTokens: 272_000,
      }),
    ).toBe(1_390_000)
    expect(
      estimateModelCostMicroUsd({
        completionTokens: 1_000,
        model: model!,
        promptTokens: 272_001,
      }),
    ).toBe(2_765_010)
  })

  it('publishes long-context tiers and filters against maximum effective pricing', () => {
    const sol = listOpenAICompatibleModels({
      allowedModels: ['openai/gpt-5.6-sol'],
    }).data[0]

    expect(sol?.pricing.long_context).toEqual({
      prompt_token_threshold: 272_000,
      input_per_million_usd: 10,
      output_per_million_usd: 45,
    })
    expect(
      listOpenAICompatibleModels({
        allowedModels: ['openai/gpt-5.6-sol'],
        maxInputPricePerMillionUsd: 6,
      }).data,
    ).toEqual([])
  })
})
