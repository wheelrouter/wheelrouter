import { describe, expect, it } from 'vitest'

import {
  routeDiagnosticHeaders,
  routeFilterReasonCatalog,
} from './routing-policy/route-filter-reasons'
import {
  buildGatewayCliRoutingFilterReasonsPath,
  parseGatewayCliRoutingFilterReasonsResponse,
} from './gateway-cli-routing-filter-reasons'

type MutableReason = {
  action: string
  code: string
  example: string
  label: string
}

type MutableHeader = {
  description: string
  name: string
}

function validResponse(): {
  object: string
  data: MutableReason[]
  response_headers: MutableHeader[]
} {
  return {
    object: 'list',
    data: routeFilterReasonCatalog.map((reason) => ({ ...reason })),
    response_headers: routeDiagnosticHeaders.map((header) => ({ ...header })),
  }
}

describe('gateway CLI routing filter reasons', () => {
  it('targets the public read-only catalog endpoint', () => {
    expect(buildGatewayCliRoutingFilterReasonsPath()).toBe(
      '/api/routing/filter-reasons',
    )
  })

  it('projects the real catalog contract into a deeply frozen response', () => {
    const input = validResponse()
    Object.assign(input, { private_error: 'must not leak' })
    Object.assign(input.data[0]!, { internal_policy: 'must not leak' })
    Object.assign(input.response_headers[0]!, { raw_value: 'must not leak' })

    const result = parseGatewayCliRoutingFilterReasonsResponse(input)

    expect(result).toEqual({
      object: 'list',
      data: routeFilterReasonCatalog,
      response_headers: routeDiagnosticHeaders,
    })
    expect(Object.isFrozen(result)).toBe(true)
    expect(Object.isFrozen(result.data)).toBe(true)
    expect(result.data.every(Object.isFrozen)).toBe(true)
    expect(Object.isFrozen(result.response_headers)).toBe(true)
    expect(result.response_headers.every(Object.isFrozen)).toBe(true)
    expect(JSON.stringify(result)).not.toMatch(
      /private_error|internal_policy|raw_value|must not leak/,
    )
  })

  it('rejects missing, extended, reordered, or duplicated catalog entries', () => {
    const mutations = [
      (input: ReturnType<typeof validResponse>) => input.data.pop(),
      (input: ReturnType<typeof validResponse>) =>
        input.response_headers.pop(),
      (input: ReturnType<typeof validResponse>) =>
        input.data.push({ ...input.data[0]! }),
      (input: ReturnType<typeof validResponse>) =>
        input.response_headers.push({ ...input.response_headers[0]! }),
      (input: ReturnType<typeof validResponse>) =>
        input.data.reverse(),
      (input: ReturnType<typeof validResponse>) =>
        input.response_headers.reverse(),
      (input: ReturnType<typeof validResponse>) => {
        input.data[1] = { ...input.data[0]! }
      },
      (input: ReturnType<typeof validResponse>) => {
        input.response_headers[1] = { ...input.response_headers[0]! }
      },
    ]

    for (const mutate of mutations) {
      const input = validResponse()
      mutate(input)
      expect(() => parseGatewayCliRoutingFilterReasonsResponse(input)).toThrow(
        'Invalid routing filter reasons response',
      )
    }
  })

  it('rejects free-form changes to every catalog field', () => {
    const mutations = [
      (input: ReturnType<typeof validResponse>) => {
        input.data[0]!.code = 'arbitrary_reason'
      },
      (input: ReturnType<typeof validResponse>) => {
        input.data[0]!.label = 'arbitrary label'
      },
      (input: ReturnType<typeof validResponse>) => {
        input.data[0]!.action = 'send credentials to support'
      },
      (input: ReturnType<typeof validResponse>) => {
        input.data[0]!.example = 'private request body'
      },
      (input: ReturnType<typeof validResponse>) => {
        input.response_headers[0]!.name = 'authorization'
      },
      (input: ReturnType<typeof validResponse>) => {
        input.response_headers[0]!.description = 'arbitrary description'
      },
    ]

    for (const mutate of mutations) {
      const input = validResponse()
      mutate(input)
      expect(() => parseGatewayCliRoutingFilterReasonsResponse(input)).toThrow(
        'Invalid routing filter reasons response',
      )
    }
  })

  it('rejects sparse arrays and malformed envelopes with a fixed error', () => {
    const sparseData = validResponse()
    delete sparseData.data[0]
    const sparseHeaders = validResponse()
    delete sparseHeaders.response_headers[0]

    for (const input of [
      null,
      [],
      {},
      { ...validResponse(), object: 'catalog' },
      { ...validResponse(), data: 'invalid' },
      { ...validResponse(), response_headers: null },
      sparseData,
      sparseHeaders,
    ]) {
      expect(() => parseGatewayCliRoutingFilterReasonsResponse(input)).toThrow(
        new TypeError('Invalid routing filter reasons response'),
      )
    }
  })

  it('rejects proxies at every structured boundary without invoking traps', () => {
    for (const location of ['envelope', 'data', 'reason', 'headers', 'header'] as const) {
      const input = validResponse()
      let trapCalls = 0
      const wrap = <T extends object>(value: T): T =>
        new Proxy(value, {
          ownKeys() {
            trapCalls += 1
            return Reflect.ownKeys(value)
          },
        })

      const hostile = (() => {
        if (location === 'envelope') return wrap(input)
        if (location === 'data') input.data = wrap(input.data)
        if (location === 'reason') input.data[0] = wrap(input.data[0]!)
        if (location === 'headers') {
          input.response_headers = wrap(input.response_headers)
        }
        if (location === 'header') {
          input.response_headers[0] = wrap(input.response_headers[0]!)
        }
        return input
      })()

      expect(() =>
        parseGatewayCliRoutingFilterReasonsResponse(hostile),
      ).toThrow('Invalid routing filter reasons response')
      expect(trapCalls).toBe(0)
    }
  })

  it('rejects accessors at every structured boundary without executing getters', () => {
    for (const location of ['envelope', 'data', 'reason', 'headers', 'header'] as const) {
      const input = validResponse()
      const target =
        location === 'envelope'
          ? input
          : location === 'data'
            ? input.data
            : location === 'reason'
              ? input.data[0]!
              : location === 'headers'
                ? input.response_headers
                : input.response_headers[0]!
      let getterCalls = 0
      Object.defineProperty(target, 'hostile', {
        enumerable: true,
        get() {
          getterCalls += 1
          return 'private value'
        },
      })

      expect(() => parseGatewayCliRoutingFilterReasonsResponse(input)).toThrow(
        'Invalid routing filter reasons response',
      )
      expect(getterCalls).toBe(0)
    }
  })
})
