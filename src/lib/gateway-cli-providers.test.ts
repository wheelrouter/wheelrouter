import { describe, expect, it } from 'vitest'

import { parseGatewayCliProvidersResponse } from './gateway-cli-providers'

function provider(overrides: Record<string, unknown> = {}) {
  return {
    slug: 'openai',
    name: 'OpenAI',
    datacenters: ['US', 'Global'],
    headquarters: 'US',
    data_policy: 'configurable',
    model_count: 12,
    may_log_prompts: true,
    may_train_on_data: false,
    ...overrides,
  }
}

describe('parseGatewayCliProvidersResponse', () => {
  it('projects, caps, and deeply freezes only safe catalog metadata', () => {
    const result = parseGatewayCliProvidersResponse(
      {
        data: [
          provider({
            description: 'excluded',
            privacy_policy_url: 'https://private.example/policy',
            terms_of_service_url: 'https://private.example/terms',
            status_page_url: 'https://private.example/status',
            prices: { prompt: 1 },
            capabilities: ['tools'],
            credentials: 'secret',
            arbitrary: { nested: true },
            runtime_ready: true,
          }),
          provider({ slug: 'second', name: 'Second' }),
        ],
      },
      1,
    )

    expect(result).toEqual({
      object: 'list',
      data: [
        {
          slug: 'openai',
          name: 'OpenAI',
          datacenters: ['US', 'Global'],
          headquarters: 'US',
          data_policy: 'configurable',
          model_count: 12,
          may_log_prompts: true,
          may_train_on_data: false,
          runtime_ready: null,
        },
      ],
    })
    expect(Object.isFrozen(result)).toBe(true)
    expect(Object.isFrozen(result.data)).toBe(true)
    expect(Object.isFrozen(result.data[0])).toBe(true)
    expect(Object.isFrozen(result.data[0]?.datacenters)).toBe(true)
  })

  it.each([0, 101, 1.5, Number.NaN, Number.POSITIVE_INFINITY])(
    'rejects invalid limit %s',
    (limit) => {
      expect(() => parseGatewayCliProvidersResponse({ data: [] }, limit)).toThrow(
        'Provider limit must be an integer from 1 to 100',
      )
    },
  )

  it('requires a top-level data array while ignoring safe extra fields', () => {
    for (const input of [[], {}, { data: 'nope' }]) {
      expect(() => parseGatewayCliProvidersResponse(input, 1)).toThrow(
        'Invalid providers response',
      )
    }
    expect(
      parseGatewayCliProvidersResponse({ data: [], extra: true }, 1),
    ).toEqual({ object: 'list', data: [] })
  })

  it('validates every row even after the requested limit', () => {
    expect(() =>
      parseGatewayCliProvidersResponse(
        { data: [provider(), provider({ model_count: -1 })] },
        1,
      ),
    ).toThrow('Invalid providers response')
  })

  it('accepts only bounded required strings and approved location values', () => {
    for (const row of [
      provider({ slug: '' }),
      provider({ name: 'x'.repeat(513) }),
      provider({ datacenters: ['USA'] }),
      provider({ datacenters: ['us'] }),
      provider({ headquarters: 'Worldwide' }),
    ]) {
      expect(() => parseGatewayCliProvidersResponse({ data: [row] }, 1)).toThrow(
        'Invalid providers response',
      )
    }
  })

  it('accepts only supported policies, booleans, and model counts', () => {
    for (const row of [
      provider({ data_policy: 'private' }),
      provider({ may_log_prompts: 1 }),
      provider({ may_train_on_data: null }),
      provider({ model_count: -1 }),
      provider({ model_count: 1.5 }),
      provider({ model_count: Number.MAX_VALUE }),
    ]) {
      expect(() => parseGatewayCliProvidersResponse({ data: [row] }, 1)).toThrow(
        'Invalid providers response',
      )
    }
  })

  it('rejects oversized and sparse arrays', () => {
    expect(() =>
      parseGatewayCliProvidersResponse({ data: new Array(10_001) }, 1),
    ).toThrow('Invalid providers response')
    expect(() =>
      parseGatewayCliProvidersResponse({ data: new Array(1) }, 1),
    ).toThrow('Invalid providers response')
    expect(() =>
      parseGatewayCliProvidersResponse(
        { data: [provider({ datacenters: new Array(101).fill('US') })] },
        1,
      ),
    ).toThrow('Invalid providers response')
    expect(() =>
      parseGatewayCliProvidersResponse(
        { data: [provider({ datacenters: new Array(1) })] },
        1,
      ),
    ).toThrow('Invalid providers response')
  })

  it('rejects accessors without executing them', () => {
    let reads = 0
    const row = provider()
    Object.defineProperty(row, 'description', {
      enumerable: true,
      get() {
        reads += 1
        return 'do-not-read'
      },
    })

    expect(() => parseGatewayCliProvidersResponse({ data: [row] }, 1)).toThrow(
      'Invalid providers response',
    )
    expect(reads).toBe(0)
  })

  it('rejects proxies without invoking their traps', () => {
    let trapCalls = 0
    const row = new Proxy(provider(), {
      ownKeys() {
        trapCalls += 1
        return []
      },
    })

    expect(() => parseGatewayCliProvidersResponse({ data: [row] }, 1)).toThrow(
      'Invalid providers response',
    )
    expect(trapCalls).toBe(0)
  })

  it('rejects missing and malformed rows with a fixed error', () => {
    for (const row of [null, {}, provider({ datacenters: null })]) {
      expect(() => parseGatewayCliProvidersResponse({ data: [row] }, 1)).toThrow(
        'Invalid providers response',
      )
    }
  })
})
