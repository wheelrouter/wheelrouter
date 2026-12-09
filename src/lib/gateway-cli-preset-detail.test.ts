import { describe, expect, it } from 'vitest'

import {
  GatewayCliPresetDetailArgumentsError,
  buildGatewayCliPresetDetailPath,
  parseGatewayCliPresetDetailArguments,
  parseGatewayCliPresetDetailResponse,
} from './gateway-cli-preset-detail'

const designatedVersion = {
  config: { model: 'secret-model', api_key: 'secret' },
  created_at: '2026-09-25T01:00:00.000Z',
  creator_id: 'user_secret',
  id: 'preset_version_secret',
  preset_id: 'preset_secret',
  system_prompt: 'Do not expose this.',
  updated_at: '2026-09-25T01:05:00.000Z',
  version: 7,
  raw_error: 'private failure',
}

const response = {
  data: {
    created_at: '2026-09-25T00:00:00.000Z',
    creator_user_id: 'user_secret',
    description: 'Production-safe routing defaults',
    designated_version: designatedVersion,
    designated_version_id: 'preset_version_secret',
    id: 'preset_secret',
    name: 'Safe preset',
    slug: 'safe-preset.v2',
    status: 'active',
    status_updated_at: null,
    updated_at: '2026-09-25T01:05:00.000Z',
    workspace_id: 'workspace_secret',
    secret: 'never expose',
    unknown: 'ignored',
  },
  raw_error: 'never expose',
  unknown: true,
}

describe('gateway CLI preset detail arguments', () => {
  it('requires one URL-safe slug argument', () => {
    const parsed = parseGatewayCliPresetDetailArguments([
      '--slug',
      'safe-preset.v2',
    ])

    expect(parsed).toEqual({ slug: 'safe-preset.v2' })
    expect(Object.isFrozen(parsed)).toBe(true)
    expect(buildGatewayCliPresetDetailPath(parsed)).toBe(
      '/presets/safe-preset.v2',
    )
  })

  it.each([
    { tokens: [] },
    { tokens: ['--slug'] },
    { tokens: ['--slug', ''] },
    { tokens: ['--slug', ' leading'] },
    { tokens: ['--slug', 'trailing '] },
    { tokens: ['--slug', 'slash/value'] },
    { tokens: ['--slug', 'bad\nslug'] },
    { tokens: ['--id', 'safe-preset'] },
    { tokens: ['--slug', 'safe-preset', '--slug', 'other'] },
    { tokens: ['--slug', 'x'.repeat(129)] },
  ])('rejects malformed arguments %#', ({ tokens }) => {
    expect(() => parseGatewayCliPresetDetailArguments(tokens)).toThrow(
      GatewayCliPresetDetailArgumentsError,
    )
  })

  it('rejects proxied and accessor-backed argument arrays', () => {
    expect(() =>
      parseGatewayCliPresetDetailArguments(
        new Proxy(['--slug', 'safe-preset'], {}),
      ),
    ).toThrow(GatewayCliPresetDetailArgumentsError)

    const tokens = ['--slug', 'safe-preset']
    Object.defineProperty(tokens, '1', { get: () => 'safe-preset' })
    expect(() => parseGatewayCliPresetDetailArguments(tokens)).toThrow(
      GatewayCliPresetDetailArgumentsError,
    )
  })

  it('revalidates path-builder input and encodes the slug', () => {
    expect(() =>
      buildGatewayCliPresetDetailPath(
        new Proxy({ slug: 'safe-preset' }, {}) as { slug: string },
      ),
    ).toThrow(GatewayCliPresetDetailArgumentsError)

    const query = Object.create(null) as { slug: string }
    query.slug = 'safe_preset-1'
    expect(buildGatewayCliPresetDetailPath(query)).toBe(
      '/presets/safe_preset-1',
    )
  })
})

describe('gateway CLI preset detail response', () => {
  it('returns only safe metadata and designated version facts', () => {
    const parsed = parseGatewayCliPresetDetailResponse(response)

    expect(parsed).toEqual({
      data: {
        created_at: '2026-09-25T00:00:00.000Z',
        description: 'Production-safe routing defaults',
        designated_version: {
          created_at: '2026-09-25T01:00:00.000Z',
          updated_at: '2026-09-25T01:05:00.000Z',
          version: 7,
        },
        name: 'Safe preset',
        slug: 'safe-preset.v2',
        status: 'active',
        status_updated_at: null,
        updated_at: '2026-09-25T01:05:00.000Z',
      },
    })
    expect(JSON.stringify(parsed)).not.toMatch(
      /creator|workspace|system_prompt|config|secret|raw_error|unknown|\bid\b/,
    )
    expect(Object.isFrozen(parsed)).toBe(true)
    expect(Object.isFrozen(parsed.data)).toBe(true)
    expect(Object.isFrozen(parsed.data.designated_version)).toBe(true)
  })

  it('supports nullable description, status timestamp, and designated version', () => {
    expect(
      parseGatewayCliPresetDetailResponse({
        data: {
          ...response.data,
          description: null,
          designated_version: null,
          status: 'disabled',
          status_updated_at: '2026-09-25T02:00:00+00:00',
        },
      }),
    ).toMatchObject({
      data: {
        description: null,
        designated_version: null,
        status: 'disabled',
        status_updated_at: '2026-09-25T02:00:00+00:00',
      },
    })
  })

  it.each(['active', 'disabled', 'archived'])('accepts status %s', (status) => {
    expect(
      parseGatewayCliPresetDetailResponse({
        data: { ...response.data, status },
      }).data.status,
    ).toBe(status)
  })

  it.each([
    null,
    [],
    {},
    { data: null },
    { data: { ...response.data, name: '' } },
    { data: { ...response.data, name: 'x'.repeat(257) } },
    { data: { ...response.data, description: 'x'.repeat(4_097) } },
    { data: { ...response.data, slug: '../unsafe' } },
    { data: { ...response.data, status: 'inactive' } },
    { data: { ...response.data, created_at: '2026-02-30T00:00:00Z' } },
    { data: { ...response.data, updated_at: 'not-a-date' } },
    { data: { ...response.data, status_updated_at: 1 } },
    {
      data: {
        ...response.data,
        designated_version: { ...designatedVersion, version: 0 },
      },
    },
    {
      data: {
        ...response.data,
        designated_version: {
          ...designatedVersion,
          version: 1_000_001,
        },
      },
    },
    {
      data: {
        ...response.data,
        designated_version: {
          ...designatedVersion,
          created_at: '2026-13-01T00:00:00Z',
        },
      },
    },
    {
      data: Object.fromEntries(
        Array.from({ length: 33 }, (_, index) => [`field_${index}`, index]),
      ),
    },
  ])('rejects malformed or oversized payload %#', (payload) => {
    expect(() => parseGatewayCliPresetDetailResponse(payload)).toThrow(
      TypeError,
    )
  })

  it('rejects proxies and getters before reading values', () => {
    expect(() =>
      parseGatewayCliPresetDetailResponse(new Proxy(response, {})),
    ).toThrow(TypeError)
    expect(() =>
      parseGatewayCliPresetDetailResponse({
        data: new Proxy(response.data, {}),
      }),
    ).toThrow(TypeError)

    const data = { ...response.data }
    Object.defineProperty(data, 'secret', {
      enumerable: true,
      get: () => {
        throw new Error('must not execute')
      },
    })
    expect(() => parseGatewayCliPresetDetailResponse({ data })).toThrow(
      TypeError,
    )
  })
})
