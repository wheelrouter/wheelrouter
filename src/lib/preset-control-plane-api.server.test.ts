import { describe, expect, it } from 'vitest'

import {
  parsePresetDeleteIds,
  parsePresetAuditQuery,
  parsePresetListQuery,
  parsePresetListStatus,
  parsePresetPatchMutation,
  parseRequiredPresetId,
} from '#/lib/preset-control-plane-api.server'

describe('preset control-plane API parsing', () => {
  it('parses and trims required preset ids', () => {
    expect(parseRequiredPresetId(' preset_123 ')).toBe('preset_123')
  })

  it('parses and trims bulk delete ids', () => {
    expect(parsePresetDeleteIds({ ids: [' preset_1 ', 'preset_2'] })).toEqual([
      'preset_1',
      'preset_2',
    ])
  })

  it('parses bounded list pagination and search inputs', () => {
    const searchParams = new URLSearchParams({
      limit: '25',
      offset: '50',
      q: `  ${'preset-search-'.repeat(12)}  `,
      status: 'disabled',
    })

    const query = parsePresetListQuery(searchParams)

    expect(query).toMatchObject({
      limit: 25,
      offset: 50,
      status: 'disabled',
    })
    expect(query).not.toBeInstanceOf(Response)

    if (!(query instanceof Response)) {
      expect(query.q).toHaveLength(100)
      expect(query.q?.startsWith('preset-search-')).toBe(true)
    }
  })

  it('parses and bounds audit list filters', () => {
    const searchParams = new URLSearchParams({
      action: `  ${'status.update.'.repeat(10)}  `,
      id: `  ${'preset_'.repeat(30)}  `,
      limit: '10',
      offset: '20',
    })

    const query = parsePresetAuditQuery(searchParams)

    expect(query).toMatchObject({
      limit: 10,
      offset: 20,
    })
    expect(query).not.toBeInstanceOf(Response)

    if (!(query instanceof Response)) {
      expect(query.action).toHaveLength(80)
      expect(query.action?.startsWith('status.update.')).toBe(true)
      expect(query.presetId).toHaveLength(128)
      expect(query.presetId?.startsWith('preset_')).toBe(true)
    }
  })

  it('drops blank audit filters before they reach SQL equality checks', () => {
    const query = parsePresetAuditQuery(
      new URLSearchParams({
        action: '   ',
        id: '   ',
      }),
    )

    expect(query).toMatchObject({
      action: undefined,
      presetId: undefined,
    })
  })

  it('parses lifecycle list filters with the legacy inactive alias', () => {
    expect(parsePresetListStatus(null)).toBeUndefined()
    expect(parsePresetListStatus('active')).toBe('active')
    expect(parsePresetListStatus(' inactive ')).toBe('disabled')
    expect(parsePresetListStatus('archived')).toBe('archived')
  })

  it('parses the lifecycle update variant', () => {
    expect(parsePresetPatchMutation({ status: 'active' })).toEqual({
      kind: 'status',
      status: 'active',
    })
    expect(parsePresetPatchMutation({ status: ' inactive ' })).toEqual({
      kind: 'status',
      status: 'disabled',
    })
  })

  it('parses the designated version update variant', () => {
    expect(
      parsePresetPatchMutation({ designatedVersionId: ' preset_version_123 ' }),
    ).toEqual({
      kind: 'version',
      versionId: 'preset_version_123',
    })
  })

  it('rejects ambiguous PATCH bodies with stable control-plane codes', async () => {
    const response = parsePresetPatchMutation({
      designatedVersionId: 'preset_version_123',
      status: 'disabled',
    })

    expect(response).toBeInstanceOf(Response)

    if (response instanceof Response) {
      expect(response.status).toBe(400)
      await expect(response.json()).resolves.toMatchObject({
        code: 'preset_invalid_patch',
      })
    }
  })

  it('rejects malformed fields with stable control-plane codes', async () => {
    const missingId = parseRequiredPresetId('   ')
    const badStatus = parsePresetPatchMutation({ status: 'paused' })
    const badVersion = parsePresetPatchMutation({ designatedVersionId: 123 })
    const emptyVersion = parsePresetPatchMutation({ designatedVersionId: '   ' })

    expect(missingId).toBeInstanceOf(Response)
    expect(badStatus).toBeInstanceOf(Response)
    expect(badVersion).toBeInstanceOf(Response)
    expect(emptyVersion).toBeInstanceOf(Response)

    if (missingId instanceof Response) {
      expect(missingId.status).toBe(400)
      await expect(missingId.json()).resolves.toMatchObject({
        code: 'missing_preset_id',
      })
    }

    if (badStatus instanceof Response) {
      expect(badStatus.status).toBe(400)
      await expect(badStatus.json()).resolves.toMatchObject({
        code: 'preset_invalid_status',
      })
    }

    if (badVersion instanceof Response) {
      expect(badVersion.status).toBe(400)
      await expect(badVersion.json()).resolves.toMatchObject({
        code: 'missing_preset_version_id',
      })
    }

    if (emptyVersion instanceof Response) {
      expect(emptyVersion.status).toBe(400)
      await expect(emptyVersion.json()).resolves.toMatchObject({
        code: 'missing_preset_version_id',
      })
    }
  })

  it('rejects unsupported lifecycle list filters with stable query codes', async () => {
    const response = parsePresetListStatus('sleeping')

    expect(response).toBeInstanceOf(Response)

    if (response instanceof Response) {
      expect(response.status).toBe(400)
      await expect(response.json()).resolves.toMatchObject({
        code: 'invalid_query',
      })
    }
  })

  it('rejects malformed list pagination with stable query codes', async () => {
    const responses = [
      parsePresetListQuery(new URLSearchParams({ limit: '0' })),
      parsePresetListQuery(new URLSearchParams({ limit: '101' })),
      parsePresetListQuery(new URLSearchParams({ offset: '-1' })),
      parsePresetListQuery(new URLSearchParams({ offset: '1.5' })),
    ]

    for (const response of responses) {
      expect(response).toBeInstanceOf(Response)

      if (response instanceof Response) {
        expect(response.status).toBe(400)
        await expect(response.json()).resolves.toMatchObject({
          code: 'invalid_query',
        })
      }
    }
  })

  it('rejects malformed bulk delete ids with stable control-plane codes', async () => {
    const responses = [
      parsePresetDeleteIds({ ids: [] }),
      parsePresetDeleteIds({ ids: ['preset_1', '   '] }),
      parsePresetDeleteIds({ ids: ['preset_1', 123] }),
      parsePresetDeleteIds({ ids: Array.from({ length: 101 }, (_, index) => `preset_${index}`) }),
    ]

    for (const response of responses) {
      expect(response).toBeInstanceOf(Response)

      if (response instanceof Response) {
        expect(response.status).toBe(400)
        await expect(response.json()).resolves.toMatchObject({
          code: 'preset_invalid_patch',
        })
      }
    }
  })
})
