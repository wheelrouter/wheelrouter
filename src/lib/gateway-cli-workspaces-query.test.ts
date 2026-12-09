import { describe, expect, it } from 'vitest'

import {
  buildGatewayCliWorkspacesPath,
  GatewayCliWorkspacesQueryError,
  parseGatewayCliWorkspacesQuery,
} from './gateway-cli-workspaces-query'

describe('gateway CLI workspaces query', () => {
  it.each([
    [[], { limit: 50, offset: 0 }, '/api/v1/workspaces?limit=50&offset=0'],
    [
      ['--limit', '1', '--offset', '10000'],
      { limit: 1, offset: 10_000 },
      '/api/v1/workspaces?limit=1&offset=10000',
    ],
    [
      ['--offset', '25', '--limit', '100'],
      { limit: 100, offset: 25 },
      '/api/v1/workspaces?limit=100&offset=25',
    ],
  ] as const)(
    'parses %j and builds a deterministic path',
    (tokens, expected, path) => {
      const query = parseGatewayCliWorkspacesQuery(tokens)
      expect(query).toEqual(expected)
      expect(Object.isFrozen(query)).toBe(true)
      expect(buildGatewayCliWorkspacesPath(query)).toBe(path)
    },
  )

  it.each([
    ['missing value', ['--limit']],
    ['unknown flag', ['--name', 'private-workspace']],
    ['positional argument', ['private-workspace']],
    ['duplicate limit', ['--limit', '1', '--limit', '2']],
    ['duplicate offset', ['--offset', '1', '--offset', '2']],
    ['zero limit', ['--limit', '0']],
    ['oversized limit', ['--limit', '101']],
    ['negative offset', ['--offset', '-1']],
    ['oversized offset', ['--offset', '10001']],
    ['fractional number', ['--limit', '1.5']],
    ['signed number', ['--offset', '+1']],
    ['control character', ['--limit', '1\u0000private']],
  ])('rejects %s without reflecting input', (_label, tokens) => {
    const reflected = tokens.join(' ')
    try {
      parseGatewayCliWorkspacesQuery(tokens)
      throw new Error('Expected workspaces query parsing to fail.')
    } catch (error) {
      expect(error).toBeInstanceOf(GatewayCliWorkspacesQueryError)
      expect((error as GatewayCliWorkspacesQueryError).code).toBe(
        'invalid_arguments',
      )
      expect((error as Error).message).toBe('Invalid workspaces arguments.')
      expect((error as Error).message).not.toContain(reflected)
    }
  })
})
