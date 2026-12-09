import { describe, expect, it } from 'vitest'

import { gatewayModels } from '#/lib/ai/models'
import { createRoutingPresetProviderPayload } from '#/lib/routing-preset-request'
import { getRoutingPreset, routingPresets } from '#/lib/routing-presets'
import {
  describeProviderRouteForSimulation,
  explainProviderRouteCandidates,
  readProviderOptions,
  resolveProviderRoutes,
} from '#/lib/routing-policy/provider-routing'

describe('resolveProviderRoutes', () => {
  const model = gatewayModels[0]!

  it('applies maximum long-context pricing to provider max_price policy', () => {
    const sol = gatewayModels.find(
      (candidate) => candidate.id === 'openai/gpt-5.6-sol',
    )!

    expect(
      explainProviderRouteCandidates({
        body: {
          provider: {
            max_price: { prompt: 6, completion: 35 },
          },
        },
        configuredFallbacks: null,
        model: sol,
      })[0],
    ).toMatchObject({
      eligible: false,
      reasons: ['max_price_exceeded'],
    })
  })

  it('filters routes with provider only', () => {
    const routes = resolveProviderRoutes({
      body: {
        provider: {
          only: ['anthropic'],
        },
      },
      configuredFallbacks: [
        {
          provider: 'anthropic',
          upstreamModel: 'claude-sonnet-4-20250514',
        },
      ],
      model,
    })

    expect(routes).toEqual([
      {
        provider: 'anthropic',
        upstreamModel: 'claude-sonnet-4-20250514',
      },
    ])
  })

  it('explains filtered routes with stable reason codes', () => {
    const diagnostics = explainProviderRouteCandidates({
      body: {
        provider: {
          ignore: ['anthropic'],
          only: ['anthropic'],
        },
      },
      configuredFallbacks: [
        {
          provider: 'anthropic',
          upstreamModel: 'claude-sonnet-4-20250514',
        },
      ],
      model,
    })

    expect(diagnostics).toEqual([
      {
        eligible: false,
        provider: 'openai',
        reasons: ['provider_not_in_only'],
        upstreamModel: model.upstreamModel,
      },
      {
        eligible: false,
        provider: 'anthropic',
        reasons: ['provider_ignored'],
        upstreamModel: 'claude-sonnet-4-20250514',
      },
    ])
  })

  it('normalizes OpenRouter-style provider display names in route lists', () => {
    const routes = resolveProviderRoutes({
      body: {
        provider: {
          only: ['Google Vertex', 'GROQ'],
          order: ['groq', 'Google AI Studio'],
        },
      },
      configuredFallbacks: [
        {
          provider: 'gemini',
          upstreamModel: 'gemini-2.5-flash',
        },
        {
          provider: 'groq',
          upstreamModel: 'openai/gpt-oss-120b',
        },
        {
          provider: 'anthropic',
          upstreamModel: 'claude-sonnet-4-20250514',
        },
      ],
      model,
    })

    expect(routes.map((route) => route.provider)).toEqual(['groq', 'gemini'])
  })

  it('normalizes Kimi and Moonshot provider aliases', () => {
    expect(
      readProviderOptions({
        only: ['kimi', 'moonshot', 'moonshotai'],
      }).only,
    ).toEqual(['moonshotai', 'moonshotai', 'moonshotai'])
  })

  it('normalizes domestic provider names and accepts their route slugs', () => {
    expect(
      readProviderOptions({
        only: [
          'doubao',
          'ByteDance Seed',
          'seed',
          'deepseek',
          'hunyuan',
          'Tencent Hunyuan',
          'yuanbao',
          'qwen',
          'Alibaba Qwen',
          'ernie',
          'zhipu',
          'glm',
          'Z.ai (Zhipu)',
        ],
      }).only,
    ).toEqual([
      'bytedance-seed',
      'bytedance-seed',
      'bytedance-seed',
      'deepseek',
      'tencent',
      'tencent',
      'tencent',
      'qwen',
      'qwen',
      'baidu',
      'z-ai',
      'z-ai',
      'z-ai',
    ])
  })

  it('treats provider order as the explicit custom provider subset', () => {
    const routes = resolveProviderRoutes({
      body: {
        provider: {
          order: ['groq'],
        },
      },
      configuredFallbacks: [
        {
          provider: 'groq',
          upstreamModel: 'openai/gpt-oss-120b',
        },
        {
          provider: 'together',
          upstreamModel: 'meta-llama/Llama-3.3-70B-Instruct-Turbo',
        },
      ],
      model,
    })

    expect(routes).toEqual([
      {
        provider: 'groq',
        upstreamModel: 'openai/gpt-oss-120b',
      },
    ])
  })

  it('uses only the first custom ordered provider when fallbacks are disabled', () => {
    const routes = resolveProviderRoutes({
      body: {
        provider: {
          allow_fallbacks: false,
          order: ['groq', 'together'],
        },
      },
      configuredFallbacks: [
        {
          provider: 'together',
          upstreamModel: 'meta-llama/Llama-3.3-70B-Instruct-Turbo',
        },
        {
          provider: 'groq',
          upstreamModel: 'openai/gpt-oss-120b',
        },
      ],
      model,
    })

    expect(routes).toEqual([
      {
        provider: 'groq',
        upstreamModel: 'openai/gpt-oss-120b',
      },
    ])
  })

  it('disables fallbacks with allow_fallbacks false', () => {
    const routes = resolveProviderRoutes({
      body: {
        provider: {
          allow_fallbacks: false,
        },
      },
      configuredFallbacks: [
        {
          provider: 'anthropic',
          upstreamModel: 'claude-sonnet-4-20250514',
        },
      ],
      model,
    })

    expect(routes).toHaveLength(1)
    expect(routes[0]?.provider).toBe('openai')
  })

  it('routes top-level cache_control requests only to Anthropic', () => {
    const routes = resolveProviderRoutes({
      body: {
        cache_control: {
          enabled: true,
        },
      },
      configuredFallbacks: [
        {
          provider: 'anthropic',
          upstreamModel: 'claude-sonnet-4-20250514',
        },
        {
          provider: 'groq',
          upstreamModel: 'openai/gpt-oss-120b',
        },
        {
          provider: 'gemini',
          upstreamModel: 'gemini-2.5-flash',
        },
      ],
      model,
    })

    expect(routes.map((route) => route.provider)).toEqual(['anthropic'])
  })

  it('sorts routes by catalog price', () => {
    const routes = resolveProviderRoutes({
      body: {
        provider: {
          sort: 'price',
        },
      },
      configuredFallbacks: [
        {
          provider: 'openai',
          upstreamModel: 'gpt-4o-mini',
        },
      ],
      model,
    })

    expect(routes[0]?.upstreamModel).toBe('gpt-4o-mini')
  })

  it('keeps fallback models behind the requested model when sort partition is model', () => {
    const partitionedRoutes = resolveProviderRoutes({
      body: {
        provider: {
          sort: {
            by: 'price',
            partition: 'model',
          },
        },
      },
      configuredFallbacks: [
        {
          provider: 'groq',
          upstreamModel: 'openai/gpt-oss-120b',
        },
      ],
      model,
    })
    const unpartitionedRoutes = resolveProviderRoutes({
      body: {
        provider: {
          sort: {
            by: 'price',
            partition: 'none',
          },
        },
      },
      configuredFallbacks: [
        {
          provider: 'groq',
          upstreamModel: 'openai/gpt-oss-120b',
        },
      ],
      model,
    })

    expect(partitionedRoutes[0]?.upstreamModel).toBe(model.upstreamModel)
    expect(unpartitionedRoutes[0]?.provider).toBe('groq')
  })

  it('preserves route order when latency telemetry is unavailable', () => {
    const routes = resolveProviderRoutes({
      body: {
        provider: {
          sort: 'latency',
        },
      },
      configuredFallbacks: [
        {
          provider: 'groq',
          upstreamModel: 'openai/gpt-oss-120b',
        },
        {
          provider: 'together',
          upstreamModel: 'meta-llama/Llama-3.3-70B-Instruct-Turbo',
        },
      ],
      model,
    })

    expect(routes[0]?.provider).toBe('openai')
  })

  it('uses recent latency telemetry when it exists', () => {
    const routes = resolveProviderRoutes({
      body: {
        provider: {
          sort: 'latency',
        },
      },
      configuredFallbacks: [
        {
          provider: 'groq',
          upstreamModel: 'openai/gpt-oss-120b',
        },
        {
          provider: 'together',
          upstreamModel: 'meta-llama/Llama-3.3-70B-Instruct-Turbo',
        },
      ],
      model,
      operationalSignals: {
        groq: {
          latencyLast30m: {
            p50: 0.8,
            p75: 1,
            p90: 1.2,
            p99: 1.5,
          },
          status: 0,
          throughputLast30m: {
            p50: 90,
            p75: 110,
            p90: 120,
            p99: 130,
          },
          uptimeLast30m: 100,
        },
        together: {
          latencyLast30m: {
            p50: 0.12,
            p75: 0.2,
            p90: 0.3,
            p99: 0.4,
          },
          status: 0,
          throughputLast30m: {
            p50: 40,
            p75: 50,
            p90: 60,
            p99: 70,
          },
          uptimeLast30m: 100,
        },
      },
    })

    expect(routes[0]?.provider).toBe('together')
  })

  it('skips providers marked unavailable by recent telemetry', () => {
    const routes = resolveProviderRoutes({
      body: {
        provider: {
          sort: 'latency',
        },
      },
      configuredFallbacks: [
        {
          provider: 'groq',
          upstreamModel: 'openai/gpt-oss-120b',
        },
        {
          provider: 'together',
          upstreamModel: 'meta-llama/Llama-3.3-70B-Instruct-Turbo',
        },
      ],
      model,
      operationalSignals: {
        groq: {
          latencyLast30m: {
            p50: 0.08,
            p75: 0.1,
            p90: 0.2,
            p99: 0.3,
          },
          status: -1,
          throughputLast30m: {
            p50: 200,
            p75: 220,
            p90: 240,
            p99: 260,
          },
          uptimeLast30m: 20,
        },
        together: {
          latencyLast30m: {
            p50: 0.6,
            p75: 0.8,
            p90: 1,
            p99: 1.2,
          },
          status: 0,
          throughputLast30m: {
            p50: 40,
            p75: 50,
            p90: 60,
            p99: 70,
          },
          uptimeLast30m: 100,
        },
      },
    })

    expect(routes.map((route) => route.provider)).toEqual(['together', 'openai'])
  })

  it('keeps providers routable before telemetry exists', () => {
    const routes = resolveProviderRoutes({
      body: {
        provider: {
          only: ['groq'],
        },
      },
      configuredFallbacks: [
        {
          provider: 'groq',
          upstreamModel: 'openai/gpt-oss-120b',
        },
      ],
      model,
      operationalSignals: {},
    })

    expect(routes).toEqual([
      {
        provider: 'groq',
        upstreamModel: 'openai/gpt-oss-120b',
      },
    ])
  })

  it('preserves route order when throughput telemetry is unavailable', () => {
    const routes = resolveProviderRoutes({
      body: {
        provider: {
          sort: 'throughput',
        },
      },
      configuredFallbacks: [
        {
          provider: 'groq',
          upstreamModel: 'openai/gpt-oss-120b',
        },
        {
          provider: 'together',
          upstreamModel: 'meta-llama/Llama-3.3-70B-Instruct-Turbo',
        },
      ],
      model,
    })

    expect(routes[0]?.provider).toBe('openai')
  })

  it('does not invent latency or throughput inputs for exacto sorting', () => {
    const routes = resolveProviderRoutes({
      body: {
        provider: {
          sort: 'exacto',
        },
      },
      configuredFallbacks: [
        {
          provider: 'openai',
          upstreamModel: 'gpt-4o-mini',
        },
        {
          provider: 'groq',
          upstreamModel: 'openai/gpt-oss-120b',
        },
        {
          provider: 'together',
          upstreamModel: 'meta-llama/Llama-3.3-70B-Instruct-Turbo',
        },
      ],
      model,
    })

    expect(routes[0]?.provider).toBe('openai')
  })

  it('uses recent throughput telemetry when it exists', () => {
    const routes = resolveProviderRoutes({
      body: {
        provider: {
          sort: 'throughput',
        },
      },
      configuredFallbacks: [
        {
          provider: 'groq',
          upstreamModel: 'openai/gpt-oss-120b',
        },
        {
          provider: 'together',
          upstreamModel: 'meta-llama/Llama-3.3-70B-Instruct-Turbo',
        },
      ],
      model,
      operationalSignals: {
        groq: {
          latencyLast30m: {
            p50: 0.2,
            p75: 0.3,
            p90: 0.4,
            p99: 0.5,
          },
          status: 0,
          throughputLast30m: {
            p50: 30,
            p75: 45,
            p90: 55,
            p99: 65,
          },
          uptimeLast30m: 100,
        },
        together: {
          latencyLast30m: {
            p50: 0.5,
            p75: 0.6,
            p90: 0.7,
            p99: 0.8,
          },
          status: 0,
          throughputLast30m: {
            p50: 140,
            p75: 150,
            p90: 160,
            p99: 170,
          },
          uptimeLast30m: 100,
        },
      },
    })

    expect(routes[0]?.provider).toBe('together')
  })

  it('filters routes by max price', () => {
    const routes = resolveProviderRoutes({
      body: {
        provider: {
          max_price: {
            prompt: '0.2',
            completion: '0.7',
            request: '0.001',
            image: '0.01',
            audio: '0.0001',
          },
        },
      },
      configuredFallbacks: [
        {
          provider: 'openai',
          upstreamModel: 'gpt-4o-mini',
        },
      ],
      model,
    })

    expect(routes).toEqual([
      {
        provider: 'openai',
        upstreamModel: 'gpt-4o-mini',
      },
    ])
  })

  it('describes route pricing and max price exceedance for simulation', () => {
    const snapshot = describeProviderRouteForSimulation(
      {
        provider: 'openai',
        upstreamModel: 'gpt-4.1-mini',
      },
      {
        body: {
          provider: {
            max_price: {
              completion: '0.7',
              prompt: '0.2',
            },
          },
        },
      },
    )

    expect(snapshot.pricing).toMatchObject({
      audio_usd: null,
      image_usd: null,
      input_per_million_usd: 0.4,
      max_price_exceeded: true,
      output_per_million_usd: 1.6,
      pricing_available: true,
      request_usd: null,
    })
    expect(snapshot.pricing.exceeded).toEqual([
      {
        actual: 0.4,
        dimension: 'prompt',
        max: 0.2,
      },
      {
        actual: 1.6,
        dimension: 'completion',
        max: 0.7,
      },
    ])
  })

  it('keeps routing signals empty until measured telemetry exists', () => {
    const snapshot = describeProviderRouteForSimulation(
      {
        provider: 'openai',
        upstreamModel: 'gpt-4.1-mini',
      },
      {
        body: {},
        operationalSignals: {},
      },
    )

    expect(snapshot.routing_signals).toEqual({
      latency_ms: null,
      source: 'none',
      throughput_tokens_per_second: null,
      uptime_last_30m: null,
    })
  })

  it('describes live routing signals for simulation', () => {
    const snapshot = describeProviderRouteForSimulation(
      {
        provider: 'openai',
        upstreamModel: 'gpt-4.1-mini',
      },
      {
        body: {},
        operationalSignals: {
          openai: {
            latencyLast30m: {
              p50: 0.123,
              p75: 0.2,
              p90: 0.3,
              p99: 0.4,
            },
            status: 0,
            throughputLast30m: {
              p50: 91,
              p75: 100,
              p90: 110,
              p99: 120,
            },
            uptimeLast30m: 99.5,
          },
        },
      },
    )

    expect(snapshot.routing_signals).toEqual({
      latency_ms: 123,
      source: 'live',
      throughput_tokens_per_second: 91,
      uptime_last_30m: 99.5,
    })
  })

  it('parses OpenRouter exacto sorting and multimodal price caps for routing policy', () => {
    const options = readProviderOptions({
      max_price: {
        prompt: '1.25',
        completion: 2,
        request: '0.001',
        image: '0.02',
        audio: '0.0003',
      },
      sort: {
        by: 'exacto',
        partition: 'model',
      },
    })

    expect(options.sort).toBe('exacto')
    expect(options.sortPartition).toBe('model')
    expect(options.maxPrice).toEqual({
      inputPerMillionUsd: 1.25,
      outputPerMillionUsd: 2,
      requestUsd: 0.001,
      imageUsd: 0.02,
      audioUsd: 0.0003,
    })
  })

  it('keeps shared routing presets compatible with backend provider parsing', () => {
    const parsedPresets = Object.fromEntries(
      routingPresets.map((preset) => [
        preset.id,
        readProviderOptions(createRoutingPresetProviderPayload(preset.search)),
      ]),
    )

    // These presets are published in public docs, Playground snippets, and
    // OpenAPI extension metadata. Parse them through the production routing
    // reader so a future field rename cannot silently break copied requests.
    expect(parsedPresets.balanced).toMatchObject({
      allowFallbacks: true,
      dataCollection: 'allow',
      sort: 'price',
      zdr: false,
    })
    expect(parsedPresets.cheapest).toMatchObject({
      allowFallbacks: true,
      maxPrice: {
        inputPerMillionUsd: 1,
        outputPerMillionUsd: 5,
      },
      sort: 'price',
    })
    expect(parsedPresets.fastest).toMatchObject({
      allowFallbacks: true,
      preferredMaxLatencyMs: 1200,
      preferredMinThroughput: 80,
      sort: 'latency',
      sortPartition: 'none',
    })
    expect(parsedPresets.privacy).toMatchObject({
      allowFallbacks: false,
      dataCollection: 'deny',
      sort: 'latency',
      zdr: true,
    })
  })

  it('routes with the cheapest preset provider payload exactly like copied requests', () => {
    const preset = getRoutingPreset('cheapest')
    const routes = resolveProviderRoutes({
      body: {
        provider: createRoutingPresetProviderPayload(preset?.search ?? {}),
      },
      configuredFallbacks: [
        {
          provider: 'openai',
          upstreamModel: 'gpt-4o-mini',
        },
      ],
      model,
    })

    expect(routes[0]?.upstreamModel).toBe('gpt-4o-mini')
  })

  it('keeps legacy per-million max price aliases available for internal callers', () => {
    const routes = resolveProviderRoutes({
      body: {
        provider: {
          max_price: {
            input_per_million_usd: 0.2,
            output_per_million_usd: 0.7,
          },
        },
      },
      configuredFallbacks: [
        {
          provider: 'openai',
          upstreamModel: 'gpt-4o-mini',
        },
      ],
      model,
    })

    expect(routes).toEqual([
      {
        provider: 'openai',
        upstreamModel: 'gpt-4o-mini',
      },
    ])
  })

  it('filters routes by streaming capability', () => {
    const routes = resolveProviderRoutes({
      body: {
        stream: true,
      },
      configuredFallbacks: [
        {
          provider: 'anthropic',
          upstreamModel: 'claude-sonnet-4-20250514',
        },
      ],
      model,
    })

    expect(routes.every((route) => route.provider === 'openai')).toBe(true)
  })

  it('filters routes by structured output capability when parameters are required', () => {
    const routes = resolveProviderRoutes({
      body: {
        provider: {
          require_parameters: true,
        },
        response_format: {
          type: 'json_object',
        },
      },
      configuredFallbacks: [
        {
          provider: 'anthropic',
          upstreamModel: 'claude-sonnet-4-20250514',
        },
      ],
      model,
    })

    expect(routes).toEqual([
      {
        provider: 'openai',
        upstreamModel: model.upstreamModel,
      },
    ])
  })

  it('filters fallback routes that do not explicitly support requested parameters', () => {
    const routes = resolveProviderRoutes({
      body: {
        frequency_penalty: 0.2,
        provider: {
          require_parameters: true,
        },
      },
      configuredFallbacks: [
        {
          provider: 'anthropic',
          upstreamModel: 'claude-sonnet-4-20250514',
        },
        {
          provider: 'openai',
          upstreamModel: 'gpt-4o-mini',
        },
      ],
      model,
    })

    expect(routes).toEqual([
      {
        provider: 'openai',
        upstreamModel: model.upstreamModel,
      },
      {
        provider: 'openai',
        upstreamModel: 'gpt-4o-mini',
      },
    ])
  })

  it('does not treat nullable omitted controls as required route parameters', () => {
    const routes = resolveProviderRoutes({
      body: {
        logprobs: null,
        provider: {
          require_parameters: true,
        },
        stream: null,
        top_logprobs: null,
      },
      configuredFallbacks: [
        {
          provider: 'anthropic',
          upstreamModel: 'claude-sonnet-4-20250514',
        },
      ],
      model,
    })

    expect(routes.map((route) => route.provider)).toEqual([
      'openai',
      'anthropic',
    ])
  })

  it('keeps fallback routes for JSON mode when strict parameter support is not required', () => {
    const routes = resolveProviderRoutes({
      body: {
        response_format: {
          type: 'json_object',
        },
      },
      configuredFallbacks: [
        {
          provider: 'anthropic',
          upstreamModel: 'claude-sonnet-4-20250514',
        },
      ],
      model,
    })

    expect(routes.map((route) => route.provider)).toEqual([
      'openai',
      'anthropic',
    ])
  })

  it('filters routes by strict data policy requests', () => {
    const routes = resolveProviderRoutes({
      body: {
        provider: {
          data_collection: 'deny',
        },
      },
      configuredFallbacks: [
        {
          provider: 'anthropic',
          upstreamModel: 'claude-sonnet-4-20250514',
        },
      ],
      model,
    })

    expect(routes).toHaveLength(0)
  })

  it('filters routes by quantization preference', () => {
    const routes = resolveProviderRoutes({
      body: {
        provider: {
          only: ['openai', 'groq'],
          quantizations: ['fp16'],
        },
      },
      configuredFallbacks: [
        {
          provider: 'groq',
          upstreamModel: 'openai/gpt-oss-120b',
        },
      ],
      model,
    })

    expect(routes).toEqual([
      {
        provider: 'groq',
        upstreamModel: 'openai/gpt-oss-120b',
      },
    ])
  })

  it('prefers routes that match latency and throughput operational hints', () => {
    const routes = resolveProviderRoutes({
      body: {
        provider: {
          preferred_max_latency: 0.4,
          preferred_min_throughput: 85,
        },
      },
      configuredFallbacks: [
        {
          provider: 'anthropic',
          upstreamModel: 'claude-sonnet-4-20250514',
        },
        {
          provider: 'groq',
          upstreamModel: 'openai/gpt-oss-120b',
        },
        {
          provider: 'together',
          upstreamModel: 'meta-llama/Llama-3.3-70B-Instruct-Turbo',
        },
      ],
      model,
    })

    expect(routes.map((route) => route.provider)).toEqual([
      'openai',
      'anthropic',
      'groq',
      'together',
    ])
  })

  it('accepts OpenRouter-style percentile latency and throughput preferences', () => {
    const routes = resolveProviderRoutes({
      body: {
        provider: {
          preferred_max_latency: { p50: 0.2, p90: 0.4 },
          preferred_min_throughput: { p50: 80, p90: 85 },
        },
      },
      configuredFallbacks: [
        {
          provider: 'anthropic',
          upstreamModel: 'claude-sonnet-4-20250514',
        },
        {
          provider: 'groq',
          upstreamModel: 'openai/gpt-oss-120b',
        },
        {
          provider: 'together',
          upstreamModel: 'meta-llama/Llama-3.3-70B-Instruct-Turbo',
        },
      ],
      model,
    })

    expect(routes.map((route) => route.provider)).toEqual([
      'openai',
      'anthropic',
      'groq',
      'together',
    ])
  })

  it('prefers latency and throughput matches against recent telemetry', () => {
    const routes = resolveProviderRoutes({
      body: {
        provider: {
          preferred_max_latency: 0.3,
          preferred_min_throughput: 100,
        },
      },
      configuredFallbacks: [
        {
          provider: 'groq',
          upstreamModel: 'openai/gpt-oss-120b',
        },
        {
          provider: 'together',
          upstreamModel: 'meta-llama/Llama-3.3-70B-Instruct-Turbo',
        },
      ],
      model,
      operationalSignals: {
        groq: {
          latencyLast30m: {
            p50: 0.12,
            p75: 0.2,
            p90: 0.3,
            p99: 0.4,
          },
          status: 0,
          throughputLast30m: {
            p50: 110,
            p75: 120,
            p90: 130,
            p99: 140,
          },
          uptimeLast30m: 100,
        },
        together: {
          latencyLast30m: {
            p50: 0.1,
            p75: 0.2,
            p90: 0.3,
            p99: 0.4,
          },
          status: 0,
          throughputLast30m: {
            p50: 40,
            p75: 50,
            p90: 60,
            p99: 70,
          },
          uptimeLast30m: 100,
        },
      },
    })

    expect(routes.map((route) => route.provider)).toEqual([
      'groq',
      'openai',
      'together',
    ])
  })

  it('keeps legacy millisecond latency preferences available for internal callers', () => {
    const routes = resolveProviderRoutes({
      body: {
        provider: {
          preferred_max_latency_ms: 400,
          preferred_min_throughput: 85,
        },
      },
      configuredFallbacks: [
        {
          provider: 'groq',
          upstreamModel: 'openai/gpt-oss-120b',
        },
        {
          provider: 'together',
          upstreamModel: 'meta-llama/Llama-3.3-70B-Instruct-Turbo',
        },
      ],
      model,
    })

    expect(routes.map((route) => route.provider)).toEqual([
      'openai',
      'groq',
      'together',
    ])
  })

  it('filters routes by distillable text policy when explicitly enforced', () => {
    const routes = resolveProviderRoutes({
      body: {
        provider: {
          enforce_distillable_text: true,
        },
      },
      configuredFallbacks: [
        {
          provider: 'mistral',
          upstreamModel: 'mistral-medium-latest',
        },
        {
          provider: 'openai',
          upstreamModel: 'gpt-4o-mini',
        },
      ],
      model,
    })

    expect(routes).toEqual([
      {
        provider: 'mistral',
        upstreamModel: 'mistral-medium-latest',
      },
    ])
  })

  it('supports OpenAI-compatible provider routes', () => {
    const routes = resolveProviderRoutes({
      body: {
        provider: {
          only: ['gemini', 'groq'],
          order: ['groq', 'gemini'],
        },
      },
      configuredFallbacks: [
        {
          provider: 'gemini',
          upstreamModel: 'gemini-2.5-flash',
        },
        {
          provider: 'groq',
          upstreamModel: 'openai/gpt-oss-120b',
        },
      ],
      model,
    })

    expect(routes).toEqual([
      {
        provider: 'groq',
        upstreamModel: 'openai/gpt-oss-120b',
      },
      {
        provider: 'gemini',
        upstreamModel: 'gemini-2.5-flash',
      },
    ])
  })

  it('routes tool calls only to providers with OpenAI-compatible tool support', () => {
    const routes = resolveProviderRoutes({
      body: {
        tools: [{ type: 'function' }],
      },
      configuredFallbacks: [
        {
          provider: 'anthropic',
          upstreamModel: 'claude-sonnet-4-20250514',
        },
        {
          provider: 'groq',
          upstreamModel: 'openai/gpt-oss-120b',
        },
      ],
      model,
    })

    expect(routes).toEqual([
      {
        provider: 'openai',
        upstreamModel: model.upstreamModel,
      },
      {
        provider: 'anthropic',
        upstreamModel: 'claude-sonnet-4-20250514',
      },
    ])
  })
})
