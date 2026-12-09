import { describe, expect, it } from 'vitest'

import {
  GatewayCliWorkspaceBudgetsArgumentsError,
  buildGatewayCliWorkspaceBudgetsPath,
  parseGatewayCliWorkspaceBudgetsArguments,
  parseGatewayCliWorkspaceBudgetsResponse,
} from './gateway-cli-workspace-budgets'

const budget = {
  created_at: '2026-09-25T01:00:00.000Z',
  id: 'workspace_01:monthly',
  limit_usd: 125.123456,
  reset_interval: 'monthly',
  updated_at: '2026-09-25T02:00:00.000Z',
  workspace_id: 'workspace_01',
  unknown: 'must-not-leak',
} as const

const capability = {
  dashboard_entrypoint: '/dashboard#workspace-budget',
  enforced_intervals: ['daily', 'weekly', 'monthly', 'lifetime'],
  object: 'workspace_budget_capability',
  openrouter_reference: {
    url: 'https://openrouter.ai/settings/credits',
  },
  supported_intervals: ['daily', 'weekly', 'monthly', 'lifetime'],
} as const

describe('gateway CLI workspace budgets arguments', () => {
  it('accepts exactly one workspace id or slug and builds its encoded path', () => {
    const parsed = parseGatewayCliWorkspaceBudgetsArguments([
      '--workspace',
      'team@example:prod',
    ])

    expect(parsed).toEqual({ workspace: 'team@example:prod' })
    expect(Object.isFrozen(parsed)).toBe(true)
    expect(buildGatewayCliWorkspaceBudgetsPath(parsed)).toBe(
      '/workspaces/team%40example%3Aprod/budgets',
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
      ['--workspace', '%2e%2e'],
      ['--workspace', 'bad\nworkspace'],
      ['--workspace-id', 'workspace_01'],
      ['--unknown', 'workspace_01'],
      ['--workspace', 'workspace_01', '--workspace', 'workspace_02'],
      ['--workspace', 'x'.repeat(201)],
    ].map((tokens) => ({ tokens })),
  )('rejects malformed, duplicate, or unknown arguments %#', ({ tokens }) => {
    expect(() => parseGatewayCliWorkspaceBudgetsArguments(tokens)).toThrow(
      GatewayCliWorkspaceBudgetsArgumentsError,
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
    expect(() => parseGatewayCliWorkspaceBudgetsArguments(proxied)).toThrow(
      GatewayCliWorkspaceBudgetsArgumentsError,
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
    expect(() => parseGatewayCliWorkspaceBudgetsArguments(tokens)).toThrow(
      GatewayCliWorkspaceBudgetsArgumentsError,
    )
    expect(getterCalls).toBe(0)
  })

  it('revalidates path-builder input', () => {
    expect(() =>
      buildGatewayCliWorkspaceBudgetsPath(
        new Proxy({ workspace: 'workspace_01' }, {}),
      ),
    ).toThrow(GatewayCliWorkspaceBudgetsArgumentsError)
    expect(() =>
      buildGatewayCliWorkspaceBudgetsPath({ workspace: '../admin' }),
    ).toThrow(GatewayCliWorkspaceBudgetsArgumentsError)
    expect(() =>
      buildGatewayCliWorkspaceBudgetsPath({
        workspace: 'workspace_01',
        extra: true,
      } as { workspace: string }),
    ).toThrow(GatewayCliWorkspaceBudgetsArgumentsError)
  })
})

describe('gateway CLI workspace budgets response', () => {
  it('returns a deeply frozen allowlisted projection', () => {
    const parsed = parseGatewayCliWorkspaceBudgetsResponse({
      capability,
      data: [budget],
      object: 'list',
      unknown: 'private',
    })

    expect(parsed).toEqual({
      capability: {
        enforced_intervals: ['daily', 'weekly', 'monthly', 'lifetime'],
        supported_intervals: ['daily', 'weekly', 'monthly', 'lifetime'],
      },
      data: [
        {
          created_at: budget.created_at,
          id: budget.id,
          limit_usd: budget.limit_usd,
          reset_interval: budget.reset_interval,
          updated_at: budget.updated_at,
        },
      ],
    })
    expect(Object.isFrozen(parsed)).toBe(true)
    expect(Object.isFrozen(parsed.capability)).toBe(true)
    expect(Object.isFrozen(parsed.capability?.enforced_intervals)).toBe(true)
    expect(Object.isFrozen(parsed.data)).toBe(true)
    expect(Object.isFrozen(parsed.data[0])).toBe(true)
    expect(JSON.stringify(parsed)).not.toMatch(
      /workspace_id|dashboard|openrouter|reference|object|unknown|private/,
    )
  })

  it('supports an absent capability and null or bounded decimal limits', () => {
    expect(
      parseGatewayCliWorkspaceBudgetsResponse({
        data: [
          { ...budget, limit_usd: null, reset_interval: 'daily' },
          { ...budget, id: 'weekly', limit_usd: 0, reset_interval: 'weekly' },
          {
            ...budget,
            id: 'lifetime',
            limit_usd: 1_000_000,
            reset_interval: 'lifetime',
          },
        ],
      }),
    ).toEqual({
      data: [
        {
          created_at: budget.created_at,
          id: budget.id,
          limit_usd: null,
          reset_interval: 'daily',
          updated_at: budget.updated_at,
        },
        {
          created_at: budget.created_at,
          id: 'weekly',
          limit_usd: 0,
          reset_interval: 'weekly',
          updated_at: budget.updated_at,
        },
        {
          created_at: budget.created_at,
          id: 'lifetime',
          limit_usd: 1_000_000,
          reset_interval: 'lifetime',
          updated_at: budget.updated_at,
        },
      ],
    })
  })

  it.each([
    Number.NaN,
    Number.POSITIVE_INFINITY,
    -0.01,
    1_000_000.000001,
    0.0000001,
    '10',
  ])('rejects an invalid limit_usd value %s', (limitUsd) => {
    expect(() =>
      parseGatewayCliWorkspaceBudgetsResponse({
        data: [{ ...budget, limit_usd: limitUsd }],
      }),
    ).toThrow(TypeError)
  })

  it('strictly validates intervals, timestamps, text, and containers', () => {
    for (const input of [
      null,
      [],
      {},
      { data: null },
      { data: [{ ...budget, id: '' }] },
      { data: [{ ...budget, id: 'bad\nid' }] },
      { data: [{ ...budget, id: 'x'.repeat(257) }] },
      { data: [{ ...budget, reset_interval: 'yearly' }] },
      { data: [{ ...budget, created_at: '2026-02-30T00:00:00.000Z' }] },
      { data: [{ ...budget, updated_at: '2026-09-25T02:00:00Z' }] },
      { data: new Array(5).fill(budget) },
      { data: new Array(1) },
      { data: [budget, { ...budget, id: 'duplicate' }] },
      {
        capability: {
          ...capability,
          enforced_intervals: ['daily', 'daily'],
        },
        data: [],
      },
      {
        capability: {
          ...capability,
          supported_intervals: ['monthly', 'yearly'],
        },
        data: [],
      },
    ]) {
      expect(() => parseGatewayCliWorkspaceBudgetsResponse(input)).toThrow(
        'Invalid workspace budgets response.',
      )
    }
  })

  it('rejects proxies and getters without invoking them', () => {
    let trapCalls = 0
    const proxied = new Proxy(budget, {
      ownKeys() {
        trapCalls += 1
        return Reflect.ownKeys(budget)
      },
    })
    expect(() =>
      parseGatewayCliWorkspaceBudgetsResponse({ data: [proxied] }),
    ).toThrow(TypeError)
    expect(trapCalls).toBe(0)

    let getterCalls = 0
    const hostile = { ...budget }
    Object.defineProperty(hostile, 'workspace_id', {
      enumerable: true,
      get() {
        getterCalls += 1
        return 'private'
      },
    })
    expect(() =>
      parseGatewayCliWorkspaceBudgetsResponse({ data: [hostile] }),
    ).toThrow(TypeError)
    expect(getterCalls).toBe(0)
  })
})
