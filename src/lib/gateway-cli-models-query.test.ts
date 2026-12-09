import { describe, expect, it } from 'vitest'
import {
  GatewayCliModelsQueryError,
  buildGatewayCliModelsPath,
  parseGatewayCliModelsQuery,
} from './gateway-cli-models-query'

describe('gateway CLI models query', () => {
  it.each([
    [[], { limit: 20 }, 'models'],
    [['--limit', '1'], { limit: 1 }, 'models'],
    [
      ['--provider', 'openai'],
      { limit: 20, provider: 'openai' },
      'models?provider=openai',
    ],
    [
      ['--input-modality', 'image'],
      { limit: 20, inputModality: 'image' },
      'models?input_modalities=image',
    ],
    [
      [
        '--input-modality',
        'video',
        '--limit',
        '100',
        '--provider',
        'provider.v2_test-1',
      ],
      {
        limit: 100,
        provider: 'provider.v2_test-1',
        inputModality: 'video',
      },
      'models?provider=provider.v2_test-1&input_modalities=video',
    ],
  ] as const)('parses %j and builds a deterministic path', (tokens, expected, path) => {
    const query = parseGatewayCliModelsQuery(tokens)

    expect(query).toEqual(expected)
    expect(Object.isFrozen(query)).toBe(true)
    expect(buildGatewayCliModelsPath(query)).toBe(path)
  })

  it.each(['text', 'image', 'file', 'audio', 'video'] as const)(
    'accepts the %s input modality',
    (inputModality) => {
      const query = parseGatewayCliModelsQuery([
        '--input-modality',
        inputModality,
      ])

      expect(query.inputModality).toBe(inputModality)
    },
  )

  it('encodes query values when building the path', () => {
    expect(
      buildGatewayCliModelsPath({
        limit: 20,
        provider: 'provider.test',
        inputModality: 'text',
      }),
    ).toBe('models?provider=provider.test&input_modalities=text')
  })

  it.each([
    ['missing limit value', ['--limit']],
    ['missing provider value', ['--provider']],
    ['missing modality value', ['--input-modality']],
    ['unknown flag', ['--page', '2']],
    ['extra positional token', ['unexpected']],
    ['duplicate limit', ['--limit', '2', '--limit', '3']],
    ['duplicate provider', ['--provider', 'openai', '--provider', 'anthropic']],
    [
      'duplicate modality',
      ['--input-modality', 'text', '--input-modality', 'image'],
    ],
    ['zero limit', ['--limit', '0']],
    ['oversized limit', ['--limit', '101']],
    ['fractional limit', ['--limit', '1.5']],
    ['signed limit', ['--limit', '+1']],
    ['empty provider', ['--provider', '']],
    ['uppercase provider', ['--provider', 'OpenAI']],
    ['provider slash', ['--provider', 'openai/gpt']],
    ['provider space', ['--provider', 'open ai']],
    ['provider control', ['--provider', 'openai\nsecret']],
    ['provider too long', ['--provider', 'a'.repeat(101)]],
    ['unsupported modality', ['--input-modality', 'speech']],
    ['uppercase modality', ['--input-modality', 'Text']],
    ['modality control', ['--input-modality', 'text\u0000secret']],
  ])('rejects $0 with a fixed non-reflective error', (_label, tokens) => {
    const reflectedInput = tokens.join(' ')

    try {
      parseGatewayCliModelsQuery(tokens)
      throw new Error('Expected models query parsing to fail.')
    } catch (error) {
      expect(error).toBeInstanceOf(GatewayCliModelsQueryError)
      expect((error as GatewayCliModelsQueryError).code).toBe(
        'invalid_arguments',
      )
      expect((error as Error).message).toBe('Invalid models arguments.')
      expect((error as Error).message).not.toContain(reflectedInput)
    }
  })
})
