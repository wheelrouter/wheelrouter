import { describe, expect, it } from 'vitest'

import { parseGatewayCliModelsResponse } from './gateway-cli-models'

describe('parseGatewayCliModelsResponse', () => {
  it('projects and freezes only safe model fields up to the requested limit', () => {
    const result = parseGatewayCliModelsResponse(
      {
        data: [
          {
            id: 'openai/gpt-safe',
            name: 'GPT Safe',
            context_length: 128_000,
            description: 'private description',
            pricing: { prompt: '1' },
            provider: { routes: ['private'] },
          },
          { id: 'second', name: 'Second' },
        ],
      },
      1,
    )

    expect(result).toEqual({
      object: 'list',
      data: [
        {
          id: 'openai/gpt-safe',
          object: 'model',
          name: 'GPT Safe',
          context_length: 128_000,
        },
      ],
    })
    expect(Object.isFrozen(result)).toBe(true)
    expect(Object.isFrozen(result.data)).toBe(true)
    expect(Object.isFrozen(result.data[0])).toBe(true)
  })

  it('omits invalid optional fields', () => {
    expect(
      parseGatewayCliModelsResponse(
        {
          data: [
            { id: 'one', name: 123, context_length: Number.POSITIVE_INFINITY },
            { id: 'two', name: 'x'.repeat(513), context_length: 1.5 },
          ],
        },
        100,
      ),
    ).toEqual({
      object: 'list',
      data: [
        { id: 'one', object: 'model' },
        { id: 'two', object: 'model' },
      ],
    })
  })

  it.each([0, 101, 1.5, Number.NaN])('rejects invalid limit %s', (limit) => {
    expect(() => parseGatewayCliModelsResponse({ data: [] }, limit)).toThrow(
      'Model limit must be an integer from 1 to 100',
    )
  })

  it('requires an exact top-level data array', () => {
    expect(() => parseGatewayCliModelsResponse([], 1)).toThrow(
      'Invalid models response',
    )
    expect(() => parseGatewayCliModelsResponse({ data: [], object: 'list' }, 1)).toThrow(
      'Invalid models response',
    )
    expect(() => parseGatewayCliModelsResponse({ data: 'nope' }, 1)).toThrow(
      'Invalid models response',
    )
  })

  it('rejects oversized and sparse arrays', () => {
    expect(() =>
      parseGatewayCliModelsResponse({ data: new Array(10_001) }, 1),
    ).toThrow('Invalid models response')
    expect(() => parseGatewayCliModelsResponse({ data: new Array(1) }, 1)).toThrow(
      'Invalid models response',
    )
  })

  it('rejects accessors without executing them or reflecting their values', () => {
    let reads = 0
    const model = { id: 'safe' }
    Object.defineProperty(model, 'description', {
      enumerable: true,
      get() {
        reads += 1
        return 'do-not-leak'
      },
    })

    expect(() => parseGatewayCliModelsResponse({ data: [model] }, 1)).toThrow(
      'Invalid models response',
    )
    expect(reads).toBe(0)
  })

  it('rejects proxies without invoking their traps', () => {
    let trapCalls = 0
    const proxy = new Proxy(
      { id: 'do-not-leak' },
      {
        ownKeys() {
          trapCalls += 1
          return ['id']
        },
      },
    )

    expect(() => parseGatewayCliModelsResponse({ data: [proxy] }, 1)).toThrow(
      'Invalid models response',
    )
    expect(trapCalls).toBe(0)
  })

  it('rejects malformed model entries using a fixed error', () => {
    for (const entry of [null, {}, { id: '' }, { id: 'x'.repeat(513) }]) {
      expect(() => parseGatewayCliModelsResponse({ data: [entry] }, 1)).toThrow(
        'Invalid models response',
      )
    }
  })
})
