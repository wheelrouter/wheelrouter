import { describe, expect, it } from 'vitest'

import {
  findGatewayModelByPath,
  listGatewayModelEndpointRows,
  listGatewayModelEndpoints,
} from '#/lib/ai/model-endpoints'

describe('model endpoint catalog', () => {
  it('finds a model by OpenRouter-style author and slug path parts', () => {
    expect(findGatewayModelByPath('openai', 'gpt-4.1-mini')?.id).toBe(
      'openai/gpt-4.1-mini',
    )
  })

  it('returns primary and fallback endpoints in router order', () => {
    const model = findGatewayModelByPath('openai', 'gpt-4.1-mini')
    expect(model).not.toBeNull()

    const endpointRows = listGatewayModelEndpointRows(model!)
    const endpoints = listGatewayModelEndpoints(model!)

    expect(endpointRows.map((endpoint) => endpoint.provider_id)).toEqual([
      'openai',
    ])
    expect(endpointRows[0]).toMatchObject({
      model_id: 'openai/gpt-4.1-mini',
      upstream_model: 'gpt-4.1-mini',
      provider_name: 'OpenAI',
      context_length: 1_047_576,
      max_prompt_tokens: 1_047_576,
      status: 0,
      tag: 'openai',
      sample_count: 0,
      telemetry_status: 'sample_insufficient',
    })
    expect(endpointRows[0]?.pricing.prompt).toBe('0.0000004')
    expect(endpointRows[0]?.pricing).toMatchObject({
      audio: '0',
      audio_output: '0',
      discount: 0,
      image_output: '0',
      image_token: '0',
      input_audio_cache: '0',
      input_cache_read: '0',
      input_cache_write: '0',
      internal_reasoning: '0',
      web_search: '0',
    })
    expect(endpointRows[0]?.supported_parameters).toContain('response_format')
    expect(endpointRows[0]?.latency_last_30m).toEqual({
      p50: null,
      p75: null,
      p90: null,
      p99: null,
    })
    expect(endpointRows[0]?.throughput_last_30m).toEqual({
      p50: null,
      p75: null,
      p90: null,
      p99: null,
    })
    expect(endpointRows[0]?.uptime_last_5m).toBeNull()
    expect(endpointRows[0]?.uptime_last_1d).toBeNull()
    expect(endpointRows[0]?.uptime_last_30m).toBeNull()
    expect(endpoints.data.id).toBe('openai/gpt-4.1-mini')
    expect(endpoints.data.summary).toMatchObject({
      total_endpoints: 1,
      available_endpoints: 1,
      unavailable_endpoints: 0,
      observed_available_endpoints: 0,
      observed_unavailable_endpoints: 0,
      sample_insufficient_endpoints: 1,
      providers: ['openai'],
    })
    expect(endpoints.data.summary.best_latency_p50).toBeNull()
    expect(endpoints.data.endpoints).toHaveLength(1)
  })

  it('filters endpoint rows by provider tag', () => {
    const model = findGatewayModelByPath('openai', 'gpt-4.1-mini')
    expect(model).not.toBeNull()

    const endpoints = listGatewayModelEndpointRows(model!, {
      provider: 'openai',
    })

    expect(endpoints).toHaveLength(1)
    expect(endpoints.every((endpoint) => endpoint.tag === 'openai')).toBe(true)
  })

  it('filters endpoint rows by OpenRouter-style readiness and policy flags', () => {
    const model = findGatewayModelByPath('openai', 'gpt-4.1-mini')
    expect(model).not.toBeNull()

    expect(
      listGatewayModelEndpointRows(model!, {
        status: 0,
        sharedCredits: true,
        dataPolicy: 'configurable',
      }),
    ).toHaveLength(1)
    expect(
      listGatewayModelEndpointRows(model!, {
        zeroDataRetention: true,
      }),
    ).toHaveLength(0)
  })

  it('overlays recent provider operational signals on endpoint rows', () => {
    const model = findGatewayModelByPath('openai', 'gpt-4.1-mini')
    expect(model).not.toBeNull()

    const endpoints = listGatewayModelEndpointRows(model!, {}, {
      openai: {
        latencyLast30m: {
          p50: 0.8,
          p75: 1.1,
          p90: 1.8,
          p99: 3.2,
        },
        sampleCount: 10,
        status: -1,
        throughputLast30m: {
          p50: 24,
          p75: 32,
          p90: 48,
          p99: 64,
        },
        uptimeLast30m: 42.5,
      },
    })

    expect(endpoints[0]).toMatchObject({
      latency_last_30m: {
        p50: 0.8,
      },
      status: -1,
      sample_count: 10,
      telemetry_status: 'observed',
      throughput_last_30m: {
        p90: 48,
      },
      uptime_last_30m: 42.5,
    })
  })

  it('does not publish provider metrics below the sample threshold', () => {
    const model = findGatewayModelByPath('openai', 'gpt-4.1-mini')
    expect(model).not.toBeNull()

    const endpoints = listGatewayModelEndpointRows(model!, {}, {
      openai: {
        latencyLast30m: { p50: null, p75: null, p90: null, p99: null },
        sampleCount: 9,
        status: 0,
        throughputLast30m: { p50: null, p75: null, p90: null, p99: null },
        uptimeLast30m: null,
      },
    })

    expect(endpoints[0]).toMatchObject({
      latency_last_30m: { p50: null },
      sample_count: 9,
      telemetry_status: 'sample_insufficient',
      throughput_last_30m: { p50: null },
      uptime_last_30m: null,
    })
  })
})
