import { describe, expect, it } from 'vitest'

import { parseGatewayCliWorkspacesResponse } from './gateway-cli-workspaces'

const workspace = {
  created_at: '2026-09-24T23:55:00.000Z',
  created_by: 'private-user-id',
  daily_budget: 10,
  daily_budget_micro_usd: 10_000_000,
  default_image_model: null,
  default_provider_sort: 'price',
  default_text_model: 'openai/gpt-5',
  description: 'Production inference',
  id: 'workspace_01',
  io_logging_api_key_ids: [42],
  io_logging_sampling_rate: 1,
  is_data_discount_logging_enabled: false,
  is_observability_broadcast_enabled: true,
  is_observability_io_logging_enabled: true,
  lifetime_budget: null,
  lifetime_budget_micro_usd: null,
  monthly_budget: 100,
  monthly_budget_micro_usd: 100_000_000,
  name: 'Production',
  slug: 'production',
  updated_at: null,
  weekly_budget: 30,
  weekly_budget_micro_usd: 30_000_000,
} as const

const projectedWorkspace = {
  created_at: workspace.created_at,
  default_image_model: null,
  default_provider_sort: 'price',
  default_text_model: 'openai/gpt-5',
  description: 'Production inference',
  id: 'workspace_01',
  name: 'Production',
  slug: 'production',
  updated_at: null,
} as const

function response(overrides: Record<string, unknown> = {}) {
  return {
    data: [workspace],
    has_more: false,
    limit: 50,
    offset: 0,
    total_count: 1,
    ...overrides,
  }
}

describe('parseGatewayCliWorkspacesResponse', () => {
  it('returns a deeply frozen allowlisted projection', () => {
    const result = parseGatewayCliWorkspacesResponse(
      response({
        data: [
          {
            ...workspace,
            member_email: 'private@example.com',
            invitations: [{ email: 'invite@example.com' }],
            api_key: 'sk-private',
            secret: 'private-secret',
            unknown: 'private-unknown',
          },
        ],
        private_metadata: 'private-envelope',
      }),
      50,
    )

    expect(result).toEqual({
      data: [projectedWorkspace],
      has_more: false,
      limit: 50,
      offset: 0,
      total_count: 1,
    })
    expect(Object.isFrozen(result)).toBe(true)
    expect(Object.isFrozen(result.data)).toBe(true)
    expect(Object.isFrozen(result.data[0])).toBe(true)
    expect(JSON.stringify(result)).not.toMatch(
      /private|email|invite|api_key|secret|budget|logging|created_by|unknown/,
    )
  })

  it('accepts nullable public metadata and supported provider sorts', () => {
    for (const providerSort of [
      null,
      'price',
      'throughput',
      'latency',
      'exacto',
    ] as const) {
      const result = parseGatewayCliWorkspacesResponse(
        response({
          data: [
            {
              ...workspace,
              default_image_model: 'openai/gpt-image-1',
              default_provider_sort: providerSort,
              default_text_model: null,
              description: null,
              updated_at: '2026-09-25T00:00:00.000Z',
            },
          ],
        }),
        50,
      )
      expect(result.data[0]?.default_provider_sort).toBe(providerSort)
    }
  })

  it.each([0, 101, 1.5, Number.NaN, Number.POSITIVE_INFINITY])(
    'rejects invalid requested limit %s',
    (limit) => {
      expect(() =>
        parseGatewayCliWorkspacesResponse(response(), limit),
      ).toThrow('Workspaces limit must be an integer from 1 to 100')
    },
  )

  it('validates pagination metadata and relationships', () => {
    for (const input of [
      response({ limit: 49 }),
      response({ limit: 101 }),
      response({ offset: -1 }),
      response({ offset: 10_001 }),
      response({ total_count: -1 }),
      response({ has_more: true }),
      response({ data: [workspace, workspace], limit: 1, total_count: 2 }),
    ]) {
      expect(() => parseGatewayCliWorkspacesResponse(input, 50)).toThrow(
        'Invalid workspaces response',
      )
    }
  })

  it('rejects invalid public fields', () => {
    for (const row of [
      { ...workspace, id: '' },
      { ...workspace, name: '' },
      { ...workspace, slug: 'Production Workspace' },
      { ...workspace, description: 'x'.repeat(501) },
      { ...workspace, default_text_model: 'x'.repeat(201) },
      { ...workspace, default_provider_sort: 'cost' },
      { ...workspace, created_at: 'not-a-date' },
      { ...workspace, updated_at: '2026-09-25' },
    ]) {
      expect(() =>
        parseGatewayCliWorkspacesResponse(response({ data: [row] }), 50),
      ).toThrow('Invalid workspaces response')
    }
  })

  it('rejects sparse and oversized arrays', () => {
    expect(() =>
      parseGatewayCliWorkspacesResponse(response({ data: new Array(1) }), 50),
    ).toThrow('Invalid workspaces response')
    expect(() =>
      parseGatewayCliWorkspacesResponse(
        response({ data: new Array(101).fill(workspace), limit: 100 }),
        100,
      ),
    ).toThrow('Invalid workspaces response')
  })

  it('rejects accessors without executing them', () => {
    let reads = 0
    const row = { ...workspace }
    Object.defineProperty(row, 'member_email', {
      enumerable: true,
      get() {
        reads += 1
        return 'private@example.com'
      },
    })
    expect(() =>
      parseGatewayCliWorkspacesResponse(response({ data: [row] }), 50),
    ).toThrow('Invalid workspaces response')
    expect(reads).toBe(0)
  })

  it('rejects proxies without invoking their traps', () => {
    let trapCalls = 0
    const row = new Proxy(workspace, {
      ownKeys() {
        trapCalls += 1
        return Reflect.ownKeys(workspace)
      },
    })
    expect(() =>
      parseGatewayCliWorkspacesResponse(response({ data: [row] }), 50),
    ).toThrow('Invalid workspaces response')
    expect(trapCalls).toBe(0)
  })
})
