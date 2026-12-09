import { describe, expect, it } from 'vitest'

import {
  buildGatewayCliActivityPath,
  GatewayCliActivityQueryError,
  parseGatewayCliActivityQuery,
} from './gateway-cli-activity-query'

describe('gateway CLI activity query', () => {
  it.each([
    [[], { limit: 20 }, 'activity?limit=20&page=1'],
    [['--limit', '7'], { limit: 7 }, 'activity?limit=7&page=1'],
    [
      ['--date', '2024-02-29'],
      { limit: 20, date: '2024-02-29' },
      'activity?limit=20&page=1&date=2024-02-29',
    ],
    [
      ['--limit', '100', '--date', '2026-09-24'],
      { limit: 100, date: '2026-09-24' },
      'activity?limit=100&page=1&date=2026-09-24',
    ],
    [
      ['--date', '2000-02-29', '--limit', '1'],
      { limit: 1, date: '2000-02-29' },
      'activity?limit=1&page=1&date=2000-02-29',
    ],
  ] as const)('parses %j and builds a deterministic path', (tokens, expected, path) => {
    const query = parseGatewayCliActivityQuery(tokens)

    expect(query).toEqual(expected)
    expect(Object.isFrozen(query)).toBe(true)
    expect(buildGatewayCliActivityPath(query)).toBe(path)
  })

  it.each([
    ['missing limit value', ['--limit']],
    ['missing date value', ['--date']],
    ['unknown flag', ['--page', '2']],
    ['extra positional token', ['unexpected']],
    ['duplicate limit', ['--limit', '2', '--limit', '3']],
    ['duplicate date', ['--date', '2026-09-24', '--date', '2026-09-25']],
    ['zero limit', ['--limit', '0']],
    ['oversized limit', ['--limit', '101']],
    ['fractional limit', ['--limit', '1.5']],
    ['signed limit', ['--limit', '+1']],
    ['empty limit', ['--limit', '']],
    ['invalid date shape', ['--date', '2026-9-24']],
    ['non-leap date', ['--date', '2023-02-29']],
    ['century non-leap date', ['--date', '1900-02-29']],
    ['invalid month', ['--date', '2026-13-01']],
    ['invalid day', ['--date', '2026-04-31']],
    ['zero day', ['--date', '2026-01-00']],
    ['control in flag', ['--date\n', '2026-09-24']],
    ['control in value', ['--date', '2026-09-24\u0000secret']],
  ])('rejects $0 with a fixed non-reflective error', (_label, tokens) => {
    const reflectedInput = tokens.join(' ')

    try {
      parseGatewayCliActivityQuery(tokens)
      throw new Error('Expected activity query parsing to fail.')
    } catch (error) {
      expect(error).toBeInstanceOf(GatewayCliActivityQueryError)
      expect((error as GatewayCliActivityQueryError).code).toBe(
        'invalid_arguments',
      )
      expect((error as Error).message).toBe('Invalid activity arguments.')
      expect((error as Error).message).not.toContain(reflectedInput)
    }
  })
})
