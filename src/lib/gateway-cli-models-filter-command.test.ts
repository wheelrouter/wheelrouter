import { describe, expect, it, vi } from 'vitest'

import { runGatewayCli } from '../../scripts/ai-gateway-cli'

const apiKey = 'private-model-filter-key-never-print'
const environment = {
  AI_GATEWAY_API_KEY: apiKey,
  AI_GATEWAY_BASE_URL: 'http://127.0.0.1:3000/v1',
}

const upstreamModels = [
  {
    id: 'openai/gpt-safe',
    name: 'GPT Safe',
    context_length: 128_000,
    description: 'private model description',
    pricing: { prompt: 'private-price' },
    provider: { api_key: 'private-upstream-key' },
  },
  {
    id: 'anthropic/claude-safe',
    name: 'Claude Safe',
    context_length: 200_000,
  },
  {
    id: 'gemini/gemini-safe',
    name: 'Gemini Safe',
    context_length: 1_000_000,
  },
]

describe('gateway CLI models filters', () => {
  it.each([
    {
      args: ['models', '--provider', 'openai'],
      expectedUrl: 'http://127.0.0.1:3000/v1/models?provider=openai',
      limit: 20,
    },
    {
      args: ['models', '--input-modality', 'image'],
      expectedUrl: 'http://127.0.0.1:3000/v1/models?input_modalities=image',
      limit: 20,
    },
    {
      args: [
        'models',
        '--provider',
        'anthropic',
        '--input-modality',
        'text',
        '--limit',
        '2',
      ],
      expectedUrl:
        'http://127.0.0.1:3000/v1/models?provider=anthropic&input_modalities=text',
      limit: 2,
    },
    {
      args: [
        'models',
        '--limit',
        '2',
        '--input-modality',
        'text',
        '--provider',
        'anthropic',
      ],
      expectedUrl:
        'http://127.0.0.1:3000/v1/models?provider=anthropic&input_modalities=text',
      limit: 2,
    },
    {
      args: [
        'models',
        '--input-modality',
        'text',
        '--provider',
        'anthropic',
        '--limit',
        '2',
      ],
      expectedUrl:
        'http://127.0.0.1:3000/v1/models?provider=anthropic&input_modalities=text',
      limit: 2,
    },
  ])(
    'requests the exact encoded filtered URL for $args',
    async ({ args, expectedUrl, limit }) => {
      const fetchImpl = vi.fn(
        async (url: string | URL | Request, init?: RequestInit) => {
          expect(String(url)).toBe(expectedUrl)
          expect(init?.method).toBeUndefined()
          expect(init?.headers).toEqual({
            authorization: `Bearer ${apiKey}`,
          })
          expect(init?.redirect).toBe('error')
          expect(init?.signal).toBeInstanceOf(AbortSignal)
          expect(init?.signal?.aborted).toBe(false)

          return Response.json({ data: upstreamModels })
        },
      ) as unknown as typeof fetch

      const result = await runGatewayCli({ args, environment, fetchImpl })

      expect(fetchImpl).toHaveBeenCalledOnce()
      expect(result).toEqual({
        exitCode: 0,
        output: {
          object: 'list',
          data: [
            {
              id: 'openai/gpt-safe',
              object: 'model',
              name: 'GPT Safe',
              context_length: 128_000,
            },
            {
              id: 'anthropic/claude-safe',
              object: 'model',
              name: 'Claude Safe',
              context_length: 200_000,
            },
            {
              id: 'gemini/gemini-safe',
              object: 'model',
              name: 'Gemini Safe',
              context_length: 1_000_000,
            },
          ].slice(0, limit),
        },
      })

      const serialized = JSON.stringify(result)
      expect(serialized).not.toMatch(
        /private-model-filter-key|private model description|private-price|private-upstream-key/,
      )
      expect(serialized).not.toMatch(/description|pricing|provider|api_key/)
    },
  )

  it.each([
    ['missing provider', ['models', '--provider']],
    ['missing input modality', ['models', '--input-modality']],
    ['duplicate provider', ['models', '--provider', 'openai', '--provider', 'anthropic']],
    ['duplicate input modality', ['models', '--input-modality', 'text', '--input-modality', 'image']],
    ['duplicate limit', ['models', '--limit', '2', '--limit', '3']],
    ['unknown flag', ['models', '--output-modality', 'text']],
    ['invalid provider', ['models', '--provider', 'not/a/provider']],
    ['invalid input modality', ['models', '--input-modality', 'binary']],
    ['invalid limit', ['models', '--provider', 'openai', '--limit', '0']],
  ])('rejects %s without making a request', async (_label, args) => {
    const fetchImpl = vi.fn() as unknown as typeof fetch

    const result = await runGatewayCli({ args, environment, fetchImpl })

    expect(result).toEqual({
      exitCode: 1,
      output: { error: { code: 'invalid_arguments' } },
    })
    expect(fetchImpl).not.toHaveBeenCalled()
    expect(JSON.stringify(result)).not.toContain(apiKey)
  })

  it('does not reflect hostile arguments or the API key', async () => {
    const hostileProvider = '<script>hostile-provider-secret</script>'
    const hostileModality = 'text&api_key=hostile-modality-secret'
    const hostileFlag = '--private-flag=hostile-flag-secret'
    const fetchImpl = vi.fn() as unknown as typeof fetch

    const result = await runGatewayCli({
      args: [
        'models',
        '--provider',
        hostileProvider,
        '--input-modality',
        hostileModality,
        hostileFlag,
      ],
      environment,
      fetchImpl,
    })
    const serialized = JSON.stringify(result)

    expect(result).toEqual({
      exitCode: 1,
      output: { error: { code: 'invalid_arguments' } },
    })
    expect(fetchImpl).not.toHaveBeenCalled()
    expect(serialized).not.toContain(apiKey)
    expect(serialized).not.toContain(hostileProvider)
    expect(serialized).not.toContain(hostileModality)
    expect(serialized).not.toContain(hostileFlag)
  })
})
