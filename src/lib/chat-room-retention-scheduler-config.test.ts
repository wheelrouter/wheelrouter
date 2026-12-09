import { describe, expect, it } from 'vitest'

import { readChatRoomRetentionSchedulerConfig } from './chat-room-retention-scheduler-config'

const secret = 'chat-room-retention-secret-1234567890'

function enabled(overrides: NodeJS.ProcessEnv = {}): NodeJS.ProcessEnv {
  return {
    CHAT_ROOM_RETENTION_DAYS: '30',
    CHAT_ROOM_RETENTION_SCHEDULER_ENABLED: 'true',
    CHAT_ROOM_RETENTION_SCHEDULER_SECRET: secret,
    ...overrides,
  }
}

describe('chat room retention scheduler configuration', () => {
  it('is disabled by default and rejects ambiguous enablement', () => {
    expect(readChatRoomRetentionSchedulerConfig({})).toEqual({ enabled: false })
    expect(() => readChatRoomRetentionSchedulerConfig({
      CHAT_ROOM_RETENTION_SCHEDULER_ENABLED: 'yes',
    })).toThrow('must be true or false')
  })

  it('requires the existing retention policy to be valid when enabled', () => {
    expect(() => readChatRoomRetentionSchedulerConfig(enabled({
      CHAT_ROOM_RETENTION_DAYS: '',
    }))).toThrow('requires a valid chat room retention policy')
    expect(() => readChatRoomRetentionSchedulerConfig(enabled({
      CHAT_ROOM_TOMBSTONE_RETENTION_DAYS: 'invalid',
    }))).toThrow('requires a valid chat room retention policy')
  })

  it.each([
    '',
    'short',
    'replace-me-with-a-real-secret-that-is-long-enough',
    'placeholder-secret-that-is-definitely-long-enough',
  ])('rejects unsafe scheduler secret %j', value => {
    expect(() => readChatRoomRetentionSchedulerConfig(enabled({
      CHAT_ROOM_RETENTION_SCHEDULER_SECRET: value,
    }))).toThrow('non-placeholder secret')
  })

  it('uses a bounded default and accepts a bounded override', () => {
    expect(readChatRoomRetentionSchedulerConfig(enabled())).toEqual({
      batchLimit: 50,
      enabled: true,
      secret,
    })
    expect(readChatRoomRetentionSchedulerConfig(enabled({
      CHAT_ROOM_RETENTION_SCHEDULER_BATCH_LIMIT: '100',
    }))).toMatchObject({ batchLimit: 100 })
  })

  it.each(['0', '101', '1.5', '-1', 'not-a-number'])(
    'rejects unsafe batch limit %s',
    value => {
      expect(() => readChatRoomRetentionSchedulerConfig(enabled({
        CHAT_ROOM_RETENTION_SCHEDULER_BATCH_LIMIT: value,
      }))).toThrow('CHAT_ROOM_RETENTION_SCHEDULER_BATCH_LIMIT')
    },
  )
})
