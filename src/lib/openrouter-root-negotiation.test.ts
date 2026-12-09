import { describe, expect, it } from 'vitest'

import { wantsOpenRouterJson } from '#/lib/openrouter-root-negotiation'

describe('wantsOpenRouterJson', () => {
  it('keeps normal browser navigation on the public page', () => {
    const request = new Request('https://gateway.example/models', {
      headers: {
        accept: 'text/html,application/xhtml+xml',
      },
    })

    expect(wantsOpenRouterJson(request)).toBe(false)
  })

  it('switches root product paths to API mode for explicit JSON clients', () => {
    expect(
      wantsOpenRouterJson(
        new Request('https://gateway.example/models', {
          headers: { accept: 'application/json' },
        }),
      ),
    ).toBe(true)
    expect(
      wantsOpenRouterJson(
        new Request('https://gateway.example/providers', {
          headers: { authorization: 'Bearer sk-agw_test' },
        }),
      ),
    ).toBe(true)
    expect(
      wantsOpenRouterJson(
        new Request('https://gateway.example/activity?format=json'),
      ),
    ).toBe(true)
  })
})
