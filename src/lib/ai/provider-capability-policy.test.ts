import { describe, expect, it } from 'vitest'

import {
  readRequiredProviderCapabilities,
  supportsRequiredProviderCapabilities,
} from '#/lib/ai/provider-capability-policy'

describe('provider capability policy', () => {
  it('reads capability requirements from OpenAI-compatible request bodies', () => {
    expect(
      readRequiredProviderCapabilities(
        {
          response_format: {
            type: 'json_schema',
          },
          stream: true,
          tools: [{ type: 'function' }],
        },
        {
          requireParameters: true,
        },
      ),
    ).toEqual({
      json: true,
      stream: true,
      tools: true,
    })
  })

  it('does not require JSON-capable routing unless strict parameter support is enabled', () => {
    expect(
      readRequiredProviderCapabilities({
        response_format: {
          type: 'json_object',
        },
      }),
    ).toEqual({
      json: false,
      stream: false,
      tools: false,
    })

    expect(
      readRequiredProviderCapabilities(
        {
          response_format: {
            type: 'json_object',
          },
        },
        {
          requireParameters: true,
        },
      ).json,
    ).toBe(true)
  })

  it('allows structured output routes only when the provider advertises support', () => {
    const required = {
      json: true,
      stream: false,
      tools: false,
    }

    expect(
      supportsRequiredProviderCapabilities(
        {
          provider: 'openai',
          upstreamModel: 'gpt-4.1-mini',
        },
        required,
      ),
    ).toBe(true)

    expect(
      supportsRequiredProviderCapabilities(
        {
          provider: 'anthropic',
          upstreamModel: 'claude-sonnet-4-20250514',
        },
        required,
      ),
    ).toBe(false)
  })

  it('requires tool-capable providers for OpenAI-compatible tool calls', () => {
    const required = readRequiredProviderCapabilities({
      tool_choice: 'auto',
      tools: [
        {
          function: {
            name: 'lookup_account',
            parameters: { type: 'object', properties: {} },
          },
          type: 'function',
        },
      ],
    })

    expect(required.tools).toBe(true)
    expect(
      supportsRequiredProviderCapabilities(
        {
          provider: 'openai',
          upstreamModel: 'gpt-4.1-mini',
        },
        required,
      ),
    ).toBe(true)
    expect(
      supportsRequiredProviderCapabilities(
        {
          provider: 'anthropic',
          upstreamModel: 'claude-sonnet-4-20250514',
        },
        required,
      ),
    ).toBe(true)
  })

  it.each([false, true])(
    'allows the implemented Anthropic tool adapter with stream=%s',
    (stream) => {
      const route = {
        provider: 'anthropic' as const,
        upstreamModel: 'claude-sonnet-5',
      }
      expect(
        supportsRequiredProviderCapabilities(route, {
          json: false,
          stream,
          tools: false,
        }),
      ).toBe(true)
      expect(
        supportsRequiredProviderCapabilities(route, {
          json: false,
          stream,
          tools: true,
        }),
      ).toBe(true)
    },
  )
})
