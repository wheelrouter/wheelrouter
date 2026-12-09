import { describe, expect, it } from 'vitest'

import {
  createGenerationContentSnapshot,
  type GenerationContentSnapshotLimit,
} from '#/lib/generation-content-snapshot'

describe('createGenerationContentSnapshot', () => {
  it('clones and freezes nested JSON values in deterministic key order', () => {
    const source = {
      z: ['hello', { enabled: true }],
      a: { count: 2, empty: null },
      negativeZero: -0,
    }

    const result = createGenerationContentSnapshot(source)

    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(JSON.stringify(result.value)).toBe(
      '{"a":{"count":2,"empty":null},"negativeZero":0,"z":["hello",{"enabled":true}]}',
    )
    expect(result.serializedBytes).toBe(new TextEncoder().encode(JSON.stringify(result.value)).byteLength)
    expect(result.value).not.toBe(source)
    expect(Object.isFrozen(result.value)).toBe(true)
    expect(Object.isFrozen((result.value as { z: readonly unknown[] }).z)).toBe(true)
  })

  it('clones repeated references but rejects cycles with the failing path', () => {
    const shared = { text: 'same' }
    const repeated = createGenerationContentSnapshot({ first: shared, second: shared })
    expect(repeated.ok).toBe(true)
    if (repeated.ok) {
      const value = repeated.value as { first: object; second: object }
      expect(value.first).toEqual(value.second)
      expect(value.first).not.toBe(value.second)
    }

    const cyclic: { child?: unknown } = {}
    cyclic.child = { parent: cyclic }
    expect(createGenerationContentSnapshot(cyclic)).toEqual({
      error: { code: 'cycle', path: ['child', 'parent'] },
      ok: false,
    })
  })

  it('rejects accessors without invoking their getters', () => {
    let reads = 0
    const input = { safe: true }
    Object.defineProperty(input, 'secret', {
      enumerable: true,
      get() {
        reads += 1
        throw new Error('must not run')
      },
    })

    expect(createGenerationContentSnapshot(input)).toEqual({
      error: { code: 'accessor', path: ['secret'] },
      ok: false,
    })
    expect(reads).toBe(0)
  })

  it.each([
    ['maxDepth', { child: { value: true } }, { maxDepth: 1 }],
    ['maxNodes', [1, 2], { maxNodes: 2 }],
    ['maxStringLength', 'long', { maxStringLength: 3 }],
    ['maxArrayLength', [1, 2], { maxArrayLength: 1 }],
    ['maxObjectProperties', { a: 1, b: 2 }, { maxObjectProperties: 1 }],
    ['maxSerializedBytes', 'é', { maxSerializedBytes: 3 }],
  ] satisfies Array<[
    GenerationContentSnapshotLimit,
    unknown,
    Parameters<typeof createGenerationContentSnapshot>[1],
  ]>)('enforces the %s limit', (limit, input, overrides) => {
    const result = createGenerationContentSnapshot(input, overrides)
    expect(result).toMatchObject({
      error: { code: 'limit_exceeded', limit },
      ok: false,
    })
  })

  it.each([
    ['undefined', undefined, 'unsupported_type'],
    ['non-finite number', Number.POSITIVE_INFINITY, 'unsupported_type'],
    ['date', new Date(), 'unsupported_object'],
    ['map', new Map(), 'unsupported_object'],
    ['sparse array', Array(1), 'unsupported_object'],
    ['symbol property', { [Symbol('hidden')]: true }, 'unsupported_object'],
  ])('rejects hostile or non-JSON input: %s', (_name, input, code) => {
    expect(createGenerationContentSnapshot(input)).toMatchObject({
      error: { code },
      ok: false,
    })
  })

  it('rejects proxies before invoking their traps', () => {
    let trapCalls = 0
    const proxy = new Proxy({ safe: true }, {
      getOwnPropertyDescriptor() {
        trapCalls += 1
        throw new Error('must not run')
      },
      getPrototypeOf() {
        trapCalls += 1
        throw new Error('must not run')
      },
      ownKeys() {
        trapCalls += 1
        throw new Error('must not run')
      },
    })

    expect(createGenerationContentSnapshot(proxy)).toEqual({
      error: { code: 'unsupported_object', path: [] },
      ok: false,
    })
    expect(trapCalls).toBe(0)
  })

  it('fails safely for hostile limit options without invoking traps', () => {
    let trapCalls = 0
    const limits = new Proxy({}, {
      getPrototypeOf() {
        trapCalls += 1
        throw new Error('must not run')
      },
    })

    expect(createGenerationContentSnapshot('safe', limits)).toEqual({
      error: { code: 'invalid_limits', path: [] },
      ok: false,
    })
    expect(trapCalls).toBe(0)
  })
})
