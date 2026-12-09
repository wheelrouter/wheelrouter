import { describe, expect, it } from 'vitest'

import {
  GatewayCliWorkspaceMembersArgumentsError,
  buildGatewayCliWorkspaceMembersPath,
  parseGatewayCliWorkspaceMembersArguments,
  parseGatewayCliWorkspaceMembersResponse,
} from './gateway-cli-workspace-members'

const members = [
  {
    id: 'member_01',
    role: 'owner',
    user_id: 'user_01',
    workspace_id: 'workspace_01',
    created_at: '2026-09-25T01:00:00.000Z',
  },
  { id: 'member_02', role: 'admin', user_id: 'user_02' },
  { id: 'member_03', role: 'member', user_id: 'user_03' },
  { id: 'member_04', role: 'member', user_id: 'user_04' },
  { id: 'member_05', role: 'viewer', user_id: 'user_05' },
] as const

function response(overrides: Record<string, unknown> = {}) {
  return {
    data: members,
    total_count: 5,
    has_more: false,
    limit: 50,
    offset: 0,
    ...overrides,
  }
}

describe('gateway CLI workspace members arguments', () => {
  it('accepts one workspace id or slug and builds an encoded path', () => {
    const parsed = parseGatewayCliWorkspaceMembersArguments([
      '--workspace',
      'team@example:prod',
    ])

    expect(parsed).toEqual({ workspace: 'team@example:prod' })
    expect(Object.isFrozen(parsed)).toBe(true)
    expect(buildGatewayCliWorkspaceMembersPath(parsed)).toBe(
      '/workspaces/team%40example%3Aprod/members',
    )
  })

  it.each(
    [
      [],
      ['--workspace'],
      ['--workspace', ''],
      ['--workspace', '../admin'],
      ['--workspace', 'workspace/other'],
      ['--workspace', 'workspace\\other'],
      ['--workspace', '%2fadmin'],
      ['--workspace', '.'],
      ['--workspace', '..'],
      ['--workspace', 'bad\nworkspace'],
      ['--workspace-id', 'workspace_01'],
      ['--unknown', 'workspace_01'],
      ['--workspace', 'workspace_01', '--workspace', 'workspace_02'],
      ['--workspace', 'x'.repeat(201)],
    ].map((tokens) => ({ tokens })),
  )('rejects malformed, duplicate, or unknown arguments %#', ({ tokens }) => {
    expect(() => parseGatewayCliWorkspaceMembersArguments(tokens)).toThrow(
      GatewayCliWorkspaceMembersArgumentsError,
    )
  })

  it('rejects proxied and accessor-backed arguments without invoking traps', () => {
    let trapCalls = 0
    const proxied = new Proxy(['--workspace', 'workspace_01'], {
      ownKeys() {
        trapCalls += 1
        return []
      },
    })
    expect(() => parseGatewayCliWorkspaceMembersArguments(proxied)).toThrow(
      GatewayCliWorkspaceMembersArgumentsError,
    )
    expect(trapCalls).toBe(0)

    let getterCalls = 0
    const tokens = ['--workspace', 'workspace_01']
    Object.defineProperty(tokens, '1', {
      get() {
        getterCalls += 1
        return 'workspace_01'
      },
    })
    expect(() => parseGatewayCliWorkspaceMembersArguments(tokens)).toThrow(
      GatewayCliWorkspaceMembersArgumentsError,
    )
    expect(getterCalls).toBe(0)
  })

  it('revalidates path-builder input', () => {
    expect(() =>
      buildGatewayCliWorkspaceMembersPath(
        new Proxy({ workspace: 'workspace_01' }, {}),
      ),
    ).toThrow(GatewayCliWorkspaceMembersArgumentsError)
    expect(() =>
      buildGatewayCliWorkspaceMembersPath({ workspace: '../admin' }),
    ).toThrow(GatewayCliWorkspaceMembersArgumentsError)
    expect(() =>
      buildGatewayCliWorkspaceMembersPath({
        workspace: 'workspace_01',
        extra: true,
      } as { workspace: string }),
    ).toThrow(GatewayCliWorkspaceMembersArgumentsError)
  })
})

describe('gateway CLI workspace members response', () => {
  it('returns only frozen pagination metadata and four role counts', () => {
    const parsed = parseGatewayCliWorkspaceMembersResponse(
      response({
        unknown: 'private-envelope',
        data: members.map((member) => ({
          ...member,
          timestamp: '2026-09-25T02:00:00.000Z',
          unknown: 'private-row',
        })),
      }),
    )

    expect(parsed).toEqual({
      total_count: 5,
      has_more: false,
      limit: 50,
      offset: 0,
      role_counts: { owner: 1, admin: 1, member: 2, viewer: 1 },
    })
    expect(Object.isFrozen(parsed)).toBe(true)
    expect(Object.isFrozen(parsed.role_counts)).toBe(true)
    expect(JSON.stringify(parsed)).not.toMatch(
      /member_01|user_01|workspace_01|created_at|timestamp|unknown|private/,
    )
    expect(Object.keys(parsed.role_counts)).toEqual([
      'owner',
      'admin',
      'member',
      'viewer',
    ])
  })

  it('accepts a self-consistent partial page and counts absent roles as zero', () => {
    expect(
      parseGatewayCliWorkspaceMembersResponse(
        response({
          data: [{ role: 'member' }, { role: 'viewer' }],
          total_count: 8,
          has_more: true,
          limit: 2,
          offset: 4,
        }),
      ),
    ).toEqual({
      total_count: 8,
      has_more: true,
      limit: 2,
      offset: 4,
      role_counts: { owner: 0, admin: 0, member: 1, viewer: 1 },
    })
  })

  it('rejects unsupported roles, including developer and billing', () => {
    for (const role of ['developer', 'billing', 'Owner', '', null, 1]) {
      expect(() =>
        parseGatewayCliWorkspaceMembersResponse(
          response({ data: [{ role }], total_count: 1 }),
        ),
      ).toThrow('Invalid workspace members response.')
    }
  })

  it('validates pagination metadata and relationships', () => {
    for (const input of [
      response({ total_count: -1 }),
      response({ total_count: 4 }),
      response({ has_more: true }),
      response({ has_more: 'false' }),
      response({ limit: 0 }),
      response({ limit: 1_001 }),
      response({ limit: 4 }),
      response({ offset: -1 }),
      response({ offset: 6 }),
      response({ data: [], offset: 5, has_more: true }),
      response({ data: [], offset: 4, has_more: false }),
      response({ total_count: Number.MAX_SAFE_INTEGER, offset: 1 }),
    ]) {
      expect(() => parseGatewayCliWorkspaceMembersResponse(input)).toThrow(
        'Invalid workspace members response.',
      )
    }
  })

  it('accepts at most 1000 dense member rows', () => {
    const data = new Array(1_000).fill(undefined).map(() => ({ role: 'member' }))
    expect(
      parseGatewayCliWorkspaceMembersResponse(
        response({ data, total_count: 1_000, limit: 1_000 }),
      ).role_counts.member,
    ).toBe(1_000)

    expect(() =>
      parseGatewayCliWorkspaceMembersResponse(
        response({
          data: [...data, { role: 'member' }],
          total_count: 1_001,
          limit: 1_000,
        }),
      ),
    ).toThrow('Invalid workspace members response.')
    expect(() =>
      parseGatewayCliWorkspaceMembersResponse(
        response({ data: new Array(1), total_count: 1 }),
      ),
    ).toThrow('Invalid workspace members response.')
  })

  it('rejects response proxies and getters without invoking them', () => {
    let trapCalls = 0
    const proxiedRow = new Proxy({ role: 'owner' }, {
      ownKeys() {
        trapCalls += 1
        return ['role']
      },
    })
    expect(() =>
      parseGatewayCliWorkspaceMembersResponse(
        response({ data: [proxiedRow], total_count: 1 }),
      ),
    ).toThrow('Invalid workspace members response.')
    expect(trapCalls).toBe(0)

    let getterCalls = 0
    const hostileRow = { role: 'owner' }
    Object.defineProperty(hostileRow, 'user_id', {
      enumerable: true,
      get() {
        getterCalls += 1
        return 'private-user'
      },
    })
    expect(() =>
      parseGatewayCliWorkspaceMembersResponse(
        response({ data: [hostileRow], total_count: 1 }),
      ),
    ).toThrow('Invalid workspace members response.')
    expect(getterCalls).toBe(0)
  })
})
