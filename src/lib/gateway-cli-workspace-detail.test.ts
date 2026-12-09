import { describe, expect, it } from 'vitest'

import {
  GatewayCliWorkspaceDetailArgumentsError,
  buildGatewayCliWorkspaceDetailPath,
  parseGatewayCliWorkspaceDetailArguments,
  parseGatewayCliWorkspaceDetailResponse,
} from './gateway-cli-workspace-detail'

const workspace = {
  created_at: '2026-09-25T00:00:00.000Z',
  created_by: 'user_private',
  default_image_model: 'openai/gpt-image-1',
  default_provider_sort: 'latency',
  default_text_model: 'openai/gpt-5',
  description: 'Production inference',
  id: 'workspace_01',
  io_logging_api_key_ids: [42, 84],
  io_logging_sampling_rate: 0.25,
  is_data_discount_logging_enabled: false,
  is_observability_broadcast_enabled: true,
  is_observability_io_logging_enabled: true,
  name: 'Production',
  slug: 'production',
  updated_at: null,
  secret: 'never expose',
  unknown: 'private',
} as const

describe('gateway CLI workspace detail arguments', () => {
  it('accepts one workspace id or slug and builds an encoded path', () => {
    const parsed = parseGatewayCliWorkspaceDetailArguments([
      '--workspace',
      'team@example:prod',
    ])

    expect(parsed).toEqual({ workspace: 'team@example:prod' })
    expect(Object.isFrozen(parsed)).toBe(true)
    expect(buildGatewayCliWorkspaceDetailPath(parsed)).toBe(
      '/workspaces/team%40example%3Aprod',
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
    expect(() => parseGatewayCliWorkspaceDetailArguments(tokens)).toThrow(
      GatewayCliWorkspaceDetailArgumentsError,
    )
  })

  it('rejects argument proxies and getters without invoking traps', () => {
    let trapCalls = 0
    const proxied = new Proxy(['--workspace', 'workspace_01'], {
      ownKeys() {
        trapCalls += 1
        return []
      },
    })
    expect(() => parseGatewayCliWorkspaceDetailArguments(proxied)).toThrow(
      GatewayCliWorkspaceDetailArgumentsError,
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
    expect(() => parseGatewayCliWorkspaceDetailArguments(tokens)).toThrow(
      GatewayCliWorkspaceDetailArgumentsError,
    )
    expect(getterCalls).toBe(0)
  })

  it('revalidates path-builder input', () => {
    expect(() =>
      buildGatewayCliWorkspaceDetailPath(
        new Proxy({ workspace: 'workspace_01' }, {}),
      ),
    ).toThrow(GatewayCliWorkspaceDetailArgumentsError)
    expect(() =>
      buildGatewayCliWorkspaceDetailPath({ workspace: '../admin' }),
    ).toThrow(GatewayCliWorkspaceDetailArgumentsError)
    expect(() =>
      buildGatewayCliWorkspaceDetailPath({
        workspace: 'workspace_01',
        extra: true,
      } as { workspace: string }),
    ).toThrow(GatewayCliWorkspaceDetailArgumentsError)
  })
})

describe('gateway CLI workspace detail response', () => {
  it('returns a frozen allowlisted projection without private fields', () => {
    const parsed = parseGatewayCliWorkspaceDetailResponse({
      data: workspace,
      unknown: 'private-envelope',
    })

    expect(parsed).toEqual({
      data: {
        created_at: '2026-09-25T00:00:00.000Z',
        default_image_model: 'openai/gpt-image-1',
        default_provider_sort: 'latency',
        default_text_model: 'openai/gpt-5',
        description: 'Production inference',
        id: 'workspace_01',
        io_logging_sampling_rate: 0.25,
        is_data_discount_logging_enabled: false,
        is_observability_broadcast_enabled: true,
        is_observability_io_logging_enabled: true,
        name: 'Production',
        slug: 'production',
        updated_at: null,
      },
    })
    expect(Object.isFrozen(parsed)).toBe(true)
    expect(Object.isFrozen(parsed.data)).toBe(true)
    expect(JSON.stringify(parsed)).not.toMatch(
      /created_by|io_logging_api_key_ids|secret|unknown|private/,
    )
  })

  it('accepts nullable metadata, all provider sorts, and sampling endpoints', () => {
    for (const defaultProviderSort of [
      null,
      'price',
      'throughput',
      'latency',
      'exacto',
    ] as const) {
      for (const samplingRate of [0, 1]) {
        expect(
          parseGatewayCliWorkspaceDetailResponse({
            data: {
              ...workspace,
              default_image_model: null,
              default_provider_sort: defaultProviderSort,
              default_text_model: null,
              description: null,
              io_logging_sampling_rate: samplingRate,
              updated_at: '2026-09-25T08:00:00+08:00',
            },
          }).data,
        ).toMatchObject({
          default_image_model: null,
          default_provider_sort: defaultProviderSort,
          default_text_model: null,
          description: null,
          io_logging_sampling_rate: samplingRate,
          updated_at: '2026-09-25T08:00:00+08:00',
        })
      }
    }
  })

  it('rejects missing, malformed, or oversized public fields', () => {
    for (const data of [
      { ...workspace, id: '' },
      { ...workspace, id: 'x'.repeat(201) },
      { ...workspace, name: 'bad\nname' },
      { ...workspace, name: 'x'.repeat(101) },
      { ...workspace, slug: 'Production Workspace' },
      { ...workspace, slug: 'x'.repeat(51) },
      { ...workspace, description: '' },
      { ...workspace, description: 'x'.repeat(501) },
      { ...workspace, default_text_model: 'bad\u0000model' },
      { ...workspace, default_image_model: 'x'.repeat(201) },
      { ...workspace, default_provider_sort: 'cost' },
      { ...workspace, is_data_discount_logging_enabled: 1 },
      { ...workspace, is_observability_broadcast_enabled: null },
      { ...workspace, is_observability_io_logging_enabled: 'true' },
      { ...workspace, io_logging_sampling_rate: -0.1 },
      { ...workspace, io_logging_sampling_rate: 1.1 },
      { ...workspace, io_logging_sampling_rate: Number.NaN },
      { ...workspace, io_logging_sampling_rate: Number.POSITIVE_INFINITY },
      { ...workspace, created_at: '2026-02-30T00:00:00Z' },
      { ...workspace, updated_at: '2026-09-25' },
      Object.fromEntries(
        Array.from({ length: 33 }, (_, index) => [`field_${index}`, index]),
      ),
    ]) {
      expect(() =>
        parseGatewayCliWorkspaceDetailResponse({ data }),
      ).toThrow('Invalid workspace detail response.')
    }

    expect(() =>
      parseGatewayCliWorkspaceDetailResponse({
        data: Object.fromEntries(
          Object.entries(workspace).filter(([key]) => key !== 'name'),
        ),
      }),
    ).toThrow('Invalid workspace detail response.')
  })

  it('rejects response proxies and getters without invoking them', () => {
    let trapCalls = 0
    const proxied = new Proxy({ data: workspace }, {
      ownKeys() {
        trapCalls += 1
        return ['data']
      },
    })
    expect(() => parseGatewayCliWorkspaceDetailResponse(proxied)).toThrow(
      TypeError,
    )
    expect(trapCalls).toBe(0)

    let getterCalls = 0
    const hostile = { ...workspace }
    Object.defineProperty(hostile, 'created_by', {
      enumerable: true,
      get() {
        getterCalls += 1
        return 'user_private'
      },
    })
    expect(() =>
      parseGatewayCliWorkspaceDetailResponse({ data: hostile }),
    ).toThrow(TypeError)
    expect(getterCalls).toBe(0)
  })
})
