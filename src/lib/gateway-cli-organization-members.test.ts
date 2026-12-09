import { describe, expect, it } from 'vitest'

import {
  GatewayCliOrganizationMembersArgumentsError,
  buildGatewayCliOrganizationMembersPath,
  parseGatewayCliOrganizationMembersArguments,
  parseGatewayCliOrganizationMembersResponse,
} from './gateway-cli-organization-members'

const query = Object.freeze({ limit: 3, offset: 0 })
const members = [
  {
    id: 'user_01',
    first_name: 'Ada',
    last_name: 'Lovelace',
    email: 'ada@example.com',
    role: 'org:admin',
  },
  {
    id: 'user_02',
    first_name: null,
    last_name: null,
    email: 'member@example.com',
    role: 'org:member',
  },
  {
    id: 'user_03',
    first_name: '张',
    last_name: '伟',
    email: 'zhang@example.com',
    role: 'org:member',
  },
] as const

function response(overrides: Record<string, unknown> = {}) {
  return {
    data: members,
    total_count: 3,
    has_more: false,
    limit: 3,
    offset: 0,
    ...overrides,
  }
}

describe('gateway CLI organization members arguments', () => {
  it.each([
    [[], { limit: 20, offset: 0 }, '/organization/members?limit=20&offset=0'],
    [
      ['--limit', '1', '--offset', '10000'],
      { limit: 1, offset: 10_000 },
      '/organization/members?limit=1&offset=10000',
    ],
    [
      ['--offset', '25', '--limit', '100'],
      { limit: 100, offset: 25 },
      '/organization/members?limit=100&offset=25',
    ],
  ] as const)(
    'parses %j and builds a deterministic path',
    (tokens, expected, path) => {
      const parsed = parseGatewayCliOrganizationMembersArguments(tokens)
      expect(parsed).toEqual(expected)
      expect(Object.isFrozen(parsed)).toBe(true)
      expect(buildGatewayCliOrganizationMembersPath(parsed)).toBe(path)
    },
  )

  it.each([
    ['missing value', ['--limit']],
    ['unknown flag', ['--email', 'private@example.com']],
    ['positional argument', ['private@example.com']],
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
      parseGatewayCliOrganizationMembersArguments(tokens)
      throw new Error('Expected organization members parsing to fail.')
    } catch (error) {
      expect(error).toBeInstanceOf(
        GatewayCliOrganizationMembersArgumentsError,
      )
      expect((error as GatewayCliOrganizationMembersArgumentsError).code).toBe(
        'invalid_arguments',
      )
      expect((error as Error).message).toBe(
        'Invalid organization-members arguments.',
      )
      expect((error as Error).message).not.toContain(reflected)
    }
  })

  it('rejects proxied and accessor-backed arguments without invoking traps', () => {
    let trapCalls = 0
    const proxied = new Proxy(['--limit', '2'], {
      ownKeys() {
        trapCalls += 1
        return []
      },
    })
    expect(() =>
      parseGatewayCliOrganizationMembersArguments(proxied),
    ).toThrow(GatewayCliOrganizationMembersArgumentsError)
    expect(trapCalls).toBe(0)

    let getterCalls = 0
    const tokens = ['--limit', '2']
    Object.defineProperty(tokens, '1', {
      get() {
        getterCalls += 1
        return '2'
      },
    })
    expect(() => parseGatewayCliOrganizationMembersArguments(tokens)).toThrow(
      GatewayCliOrganizationMembersArgumentsError,
    )
    expect(getterCalls).toBe(0)
  })

  it('revalidates path-builder inputs', () => {
    expect(() =>
      buildGatewayCliOrganizationMembersPath(
        new Proxy({ limit: 20, offset: 0 }, {}),
      ),
    ).toThrow(GatewayCliOrganizationMembersArgumentsError)
    expect(() =>
      buildGatewayCliOrganizationMembersPath({ limit: 101, offset: 0 }),
    ).toThrow(GatewayCliOrganizationMembersArgumentsError)
    expect(() =>
      buildGatewayCliOrganizationMembersPath({
        limit: 20,
        offset: 0,
        unknown: 'private',
      } as { limit: number; offset: number }),
    ).toThrow(GatewayCliOrganizationMembersArgumentsError)
  })
})

describe('gateway CLI organization members response', () => {
  it('returns only frozen pagination metadata and safe role counts', () => {
    const parsed = parseGatewayCliOrganizationMembersResponse(
      response({
        unknown: 'private-envelope',
        data: members.map((member) => ({
          ...member,
          secret: 'private-row',
        })),
      }),
      query,
    )

    expect(parsed).toEqual({
      total_count: 3,
      has_more: false,
      limit: 3,
      offset: 0,
      role_counts: { 'org:admin': 1, 'org:member': 2 },
    })
    expect(Object.isFrozen(parsed)).toBe(true)
    expect(Object.isFrozen(parsed.role_counts)).toBe(true)
    expect(Object.keys(parsed.role_counts)).toEqual(['org:admin', 'org:member'])
    expect(JSON.stringify(parsed)).not.toMatch(
      /user_01|Ada|Lovelace|example\.com|secret|unknown|private/,
    )
  })

  it('accepts null names and a self-consistent partial page', () => {
    const pageQuery = Object.freeze({ limit: 2, offset: 3 })
    expect(
      parseGatewayCliOrganizationMembersResponse(
        response({
          data: [members[1], members[2]],
          total_count: 8,
          has_more: true,
          limit: 2,
          offset: 3,
        }),
        pageQuery,
      ),
    ).toEqual({
      total_count: 8,
      has_more: true,
      limit: 2,
      offset: 3,
      role_counts: { 'org:admin': 0, 'org:member': 2 },
    })
  })

  it('accepts an empty page beyond the total and rejects nonempty rows there', () => {
    expect(
      parseGatewayCliOrganizationMembersResponse(
        response({
          data: [],
          total_count: 2,
          has_more: false,
          limit: 20,
          offset: 10,
        }),
      ),
    ).toEqual({
      total_count: 2,
      has_more: false,
      limit: 20,
      offset: 10,
      role_counts: { 'org:admin': 0, 'org:member': 0 },
    })

    expect(() =>
      parseGatewayCliOrganizationMembersResponse(
        response({ total_count: 2, limit: 20, offset: 10 }),
      ),
    ).toThrow('Invalid organization members response.')
  })

  it.each([
    ['missing id', { first_name: 'A', last_name: null, email: 'a@b.c', role: 'org:member' }],
    ['numeric id', { ...members[0], id: 1 }],
    ['empty id', { ...members[0], id: '' }],
    ['long id', { ...members[0], id: 'x'.repeat(201) }],
    ['controlled id', { ...members[0], id: 'user\nprivate' }],
    ['numeric first name', { ...members[0], first_name: 1 }],
    ['empty first name', { ...members[0], first_name: '' }],
    ['long first name', { ...members[0], first_name: 'x'.repeat(201) }],
    ['controlled last name', { ...members[0], last_name: 'name\u007fprivate' }],
    ['numeric email', { ...members[0], email: 1 }],
    ['empty email', { ...members[0], email: '' }],
    ['long email', { ...members[0], email: 'x'.repeat(321) }],
    ['controlled email', { ...members[0], email: 'a@b.c\nprivate' }],
    ['unknown role', { ...members[0], role: 'org:owner' }],
  ])('rejects invalid member field: %s', (_label, member) => {
    expect(() =>
      parseGatewayCliOrganizationMembersResponse(
        response({ data: [member], total_count: 1, limit: 1 }),
      ),
    ).toThrow('Invalid organization members response.')
  })

  it('validates pagination metadata, relationships, and expected query', () => {
    for (const input of [
      response({ total_count: -1 }),
      response({ total_count: 2 }),
      response({ has_more: true }),
      response({ has_more: 'false' }),
      response({ limit: 0 }),
      response({ limit: 101 }),
      response({ limit: 2 }),
      response({ offset: -1 }),
      response({ offset: 10_001 }),
      response({ data: [], total_count: 3, has_more: false }),
      response({ data: [], total_count: 3, has_more: true }),
    ]) {
      expect(() => parseGatewayCliOrganizationMembersResponse(input)).toThrow(
        'Invalid organization members response.',
      )
    }

    expect(() =>
      parseGatewayCliOrganizationMembersResponse(response(), {
        limit: 4,
        offset: 0,
      }),
    ).toThrow('Invalid organization members response.')
  })

  it('rejects response proxies and getters without invoking traps', () => {
    let trapCalls = 0
    const proxiedRow = new Proxy(members[0], {
      ownKeys() {
        trapCalls += 1
        return []
      },
    })
    expect(() =>
      parseGatewayCliOrganizationMembersResponse(
        response({ data: [proxiedRow], total_count: 1, limit: 1 }),
      ),
    ).toThrow('Invalid organization members response.')
    expect(trapCalls).toBe(0)

    let getterCalls = 0
    const hostileRow = { ...members[0] }
    Object.defineProperty(hostileRow, 'private', {
      enumerable: true,
      get() {
        getterCalls += 1
        return 'secret'
      },
    })
    expect(() =>
      parseGatewayCliOrganizationMembersResponse(
        response({ data: [hostileRow], total_count: 1, limit: 1 }),
      ),
    ).toThrow('Invalid organization members response.')
    expect(getterCalls).toBe(0)
  })
})
