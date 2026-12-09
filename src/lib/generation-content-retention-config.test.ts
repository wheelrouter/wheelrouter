import { describe, expect, it } from 'vitest'

import { readGenerationContentRetentionConfig } from './generation-content-retention-config'

describe('generation content retention configuration', () => {
  it('enables retention only for the literal true value', () => {
    expect(readGenerationContentRetentionConfig({}).enabled).toBe(false)
    expect(readGenerationContentRetentionConfig({
      GENERATION_CONTENT_RETENTION_ENABLED: 'true',
    }).enabled).toBe(true)

    for (const value of ['TRUE', ' true ', '1', 'yes', 'false']) {
      expect(readGenerationContentRetentionConfig({
        GENERATION_CONTENT_RETENTION_ENABLED: value,
      }).enabled).toBe(false)
    }
  })

  it.each([undefined, '', '   '])(
    'uses the safe default when days are not configured (%j)',
    value => {
      expect(readGenerationContentRetentionConfig({
        GENERATION_CONTENT_RETENTION_DAYS: value,
      })).toEqual({
        enabled: false,
        retentionDays: 7,
        retentionDaysReason: 'not_configured',
        retentionDaysStatus: 'defaulted',
      })
    },
  )

  it.each(['0', '-1', '+1', '1.5', '1e2', 'NaN', 'Infinity'])(
    'defaults an invalid day value without exposing it (%s)',
    value => {
      const status = readGenerationContentRetentionConfig({
        GENERATION_CONTENT_RETENTION_DAYS: value,
      })

      expect(status).toEqual({
        enabled: false,
        retentionDays: 7,
        retentionDaysReason: 'invalid',
        retentionDaysStatus: 'defaulted',
      })
      expect(JSON.stringify(status)).not.toContain(value)
    },
  )

  it.each([
    ['1', 1],
    ['007', 7],
    [' 30 ', 30],
    ['365', 365],
  ])('accepts a positive integer day value %j', (value, retentionDays) => {
    expect(readGenerationContentRetentionConfig({
      GENERATION_CONTENT_RETENTION_ENABLED: 'true',
      GENERATION_CONTENT_RETENTION_DAYS: value,
    })).toEqual({
      enabled: true,
      retentionDays,
      retentionDaysReason: null,
      retentionDaysStatus: 'configured',
    })
  })

  it.each(['366', '999999999999999999999999999999999999999999'])(
    'clamps a valid positive integer above the maximum (%s)',
    value => {
      expect(readGenerationContentRetentionConfig({
        GENERATION_CONTENT_RETENTION_DAYS: value,
      })).toEqual({
        enabled: false,
        retentionDays: 365,
        retentionDaysReason: 'above_maximum',
        retentionDaysStatus: 'clamped',
      })
    },
  )
})
