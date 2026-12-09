import { describe, expect, it } from 'vitest'

import {
  GatewayCliPresetsQueryError,
  buildGatewayCliPresetsPath,
  parseGatewayCliPresetsQuery,
  parseGatewayCliPresetsResponse,
} from './gateway-cli-presets'

const query = parseGatewayCliPresetsQuery([])
const preset = {
  config: { model: 'private/model' },
  created_at: '2026-09-25T01:00:00.000Z',
  creator_user_id: 'user_private',
  description: 'private description',
  designated_version_id: 'version_private',
  id: 'preset_1',
  name: 'Production routing',
  prompt: 'private prompt',
  raw_error: 'private error',
  slug: 'production-routing',
  status: 'active',
  status_updated_at: null,
  updated_at: '2026-09-25T01:01:00.000Z',
  version_contents: { secret: 'private' },
  workspace_id: 'workspace_private',
} as const

describe('parseGatewayCliPresetsQuery', () => {
  it('uses a conservative bounded default page', () => {
    expect(parseGatewayCliPresetsQuery([])).toEqual({ limit: 50, offset: 0 })
  })

  it('parses the list filters supported by GET /presets', () => {
    expect(
      parseGatewayCliPresetsQuery([
        '--limit',
        '25',
        '--offset',
        '50',
        '--status',
        'disabled',
        '--query',
        'production routing',
      ]),
    ).toEqual({
      limit: 25,
      offset: 50,
      query: 'production routing',
      status: 'disabled',
    })
  })

  it('accepts every supported lifecycle status', () => {
    for (const status of ['active', 'disabled', 'archived']) {
      expect(parseGatewayCliPresetsQuery(['--status', status])).toMatchObject({ status })
    }
  })

  it('rejects malformed, duplicate, unsupported, and oversized arguments', () => {
    for (const tokens of [
      ['--limit'],
      ['--limit', '0'],
      ['--limit', '101'],
      ['--limit', '01'],
      ['--offset', '-1'],
      ['--offset', '100001'],
      ['--status', 'inactive'],
      ['--query', ''],
      ['--query', ' padded '],
      ['--query', 'x'.repeat(101)],
      ['--query', 'bad\nquery'],
      ['--limit', '10', '--limit', '20'],
      ['--unknown', 'value'],
    ]) {
      expect(() => parseGatewayCliPresetsQuery(tokens)).toThrow(GatewayCliPresetsQueryError)
    }
  })
})

describe('buildGatewayCliPresetsPath', () => {
  it('builds the documented GET /presets query without leaking CLI names', () => {
    expect(
      buildGatewayCliPresetsPath(
        parseGatewayCliPresetsQuery([
          '--limit',
          '20',
          '--offset',
          '40',
          '--status',
          'archived',
          '--query',
          'team preset',
        ]),
      ),
    ).toBe('/presets?limit=20&offset=40&status=archived&q=team+preset')
  })

  it('rejects an invalid hand-built query', () => {
    expect(() =>
      buildGatewayCliPresetsPath({ limit: 101, offset: 0 }),
    ).toThrow(GatewayCliPresetsQueryError)
  })
})

describe('parseGatewayCliPresetsResponse', () => {
  it('returns a frozen safe projection and drops sensitive and unknown fields', () => {
    const result = parseGatewayCliPresetsResponse(
      {
        data: [preset],
        raw_error: 'private envelope failure',
        total_count: 1,
        unknown: 'private',
      },
      query,
    )

    expect(result).toEqual({
      data: [
        {
          created_at: preset.created_at,
          id: preset.id,
          name: preset.name,
          slug: preset.slug,
          status: preset.status,
          status_updated_at: null,
          updated_at: preset.updated_at,
        },
      ],
      total_count: 1,
    })
    expect(Object.isFrozen(result)).toBe(true)
    expect(Object.isFrozen(result.data)).toBe(true)
    expect(Object.isFrozen(result.data[0])).toBe(true)
    expect(JSON.stringify(result)).not.toMatch(
      /config|creator|description|prompt|raw_error|secret|unknown|user|version|workspace/,
    )
  })

  it('accepts all statuses and nullable or present status timestamps', () => {
    for (const status of ['active', 'disabled', 'archived'] as const) {
      const result = parseGatewayCliPresetsResponse(
        {
          data: [
            {
              ...preset,
              status,
              status_updated_at: '2026-09-25T01:00:30+08:00',
            },
          ],
          total_count: 1,
        },
        query,
      )
      expect(result.data[0]).toMatchObject({
        status,
        status_updated_at: '2026-09-25T01:00:30+08:00',
      })
    }
  })

  it('enforces requested page size and count consistency', () => {
    const one = parseGatewayCliPresetsQuery(['--limit', '1'])
    expect(() =>
      parseGatewayCliPresetsResponse({ data: [preset, preset], total_count: 2 }, one),
    ).toThrow('Invalid presets response')
    expect(() =>
      parseGatewayCliPresetsResponse({ data: [preset], total_count: 0 }, query),
    ).toThrow('Invalid presets response')
    expect(() =>
      parseGatewayCliPresetsResponse(
        { data: [], total_count: 2 },
        parseGatewayCliPresetsQuery(['--limit', '1']),
      ),
    ).toThrow('Invalid presets response')
    expect(
      parseGatewayCliPresetsResponse(
        { data: [], total_count: 1 },
        parseGatewayCliPresetsQuery(['--offset', '10']),
      ),
    ).toEqual({ data: [], total_count: 1 })
  })

  it('rejects malformed, missing, and oversized fields', () => {
    for (const input of [
      null,
      {},
      { data: [], total_count: -1 },
      { data: [], total_count: 1.5 },
      { data: [{ ...preset, id: 'bad id' }], total_count: 1 },
      { data: [{ ...preset, slug: 'bad slug' }], total_count: 1 },
      { data: [{ ...preset, name: 'x'.repeat(201) }], total_count: 1 },
      { data: [{ ...preset, name: 'bad\nname' }], total_count: 1 },
      { data: [{ ...preset, status: 'inactive' }], total_count: 1 },
      { data: [{ ...preset, created_at: 'not-a-date' }], total_count: 1 },
      { data: [{ ...preset, updated_at: '2026-02-31T00:00:00Z' }], total_count: 1 },
      { data: [{ ...preset, status_updated_at: 123 }], total_count: 1 },
      { data: [{ ...preset, id: undefined }], total_count: 1 },
      { data: new Array(51).fill(preset), total_count: 51 },
      { data: new Array(1), total_count: 1 },
      { data: [Object.create(preset)], total_count: 1 },
    ]) {
      expect(() => parseGatewayCliPresetsResponse(input, query)).toThrow(
        'Invalid presets response',
      )
    }
  })

  it('rejects proxies and accessors without executing getters', () => {
    let reads = 0
    const hostile = { ...preset }
    Object.defineProperty(hostile, 'description', {
      enumerable: true,
      get() {
        reads += 1
        return 'private'
      },
    })

    for (const input of [
      new Proxy({ data: [preset], total_count: 1 }, {}),
      { data: new Proxy([preset], {}), total_count: 1 },
      { data: [new Proxy(preset, {})], total_count: 1 },
      { data: [hostile], total_count: 1 },
    ]) {
      expect(() => parseGatewayCliPresetsResponse(input, query)).toThrow(
        'Invalid presets response',
      )
    }
    expect(reads).toBe(0)
  })
})
