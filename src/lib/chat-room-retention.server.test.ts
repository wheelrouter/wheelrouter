import { describe, expect, it, vi } from 'vitest'

import {
  createChatRoomRetentionScrubPatch,
  readChatRoomRetentionConfig,
  runChatRoomRetention,
  type ChatRoomRetentionStore,
} from './chat-room-retention.server'

function createStore(): ChatRoomRetentionStore {
  return {
    purgeExpiredTombstones: vi.fn(async () => 2),
    scrubExpiredActiveRooms: vi.fn(async () => 3),
  }
}

describe('chat room timed retention', () => {
  it('scrubs all persisted conversation fields while retaining a tombstone', () => {
    const scrubbedAt = new Date('2026-09-24T12:00:00.000Z')

    expect(createChatRoomRetentionScrubPatch(scrubbedAt)).toEqual({
      deletedAt: scrubbedAt,
      messagesJson: '[]',
      modelIds: '[]',
      title: '',
      updatedAt: scrubbedAt,
    })
  })

  it.each([
    [{}, { enabled: false, reason: 'not_configured' }],
    [
      { CHAT_ROOM_RETENTION_DAYS: '' },
      { enabled: false, reason: 'not_configured' },
    ],
    [
      { CHAT_ROOM_RETENTION_DAYS: '0' },
      { enabled: false, reason: 'invalid' },
    ],
    [
      { CHAT_ROOM_RETENTION_DAYS: '30.5' },
      { enabled: false, reason: 'invalid' },
    ],
    [
      {
        CHAT_ROOM_RETENTION_DAYS: '30',
        CHAT_ROOM_TOMBSTONE_RETENTION_DAYS: 'invalid',
      },
      { enabled: false, reason: 'invalid' },
    ],
  ])('fails closed for absent or invalid configuration', (environment, expected) => {
    expect(readChatRoomRetentionConfig(environment)).toEqual(expected)
  })

  it('does not touch storage while retention is disabled', async () => {
    const store = createStore()

    await expect(
      runChatRoomRetention({
        environment: {},
        scope: { userId: 'user-a', workspaceId: null },
        store,
      }),
    ).resolves.toEqual({
      object: 'chat_room_retention_receipt',
      reason: 'not_configured',
      status: 'disabled',
    })
    expect(store.scrubExpiredActiveRooms).not.toHaveBeenCalled()
    expect(store.purgeExpiredTombstones).not.toHaveBeenCalled()
  })

  it('scrubs expired active rooms only inside the explicit personal scope', async () => {
    const store = createStore()
    const now = new Date('2026-09-24T12:00:00.000Z')

    await expect(
      runChatRoomRetention({
        environment: { CHAT_ROOM_RETENTION_DAYS: '30' },
        now,
        scope: { userId: 'user-a', workspaceId: null },
        store,
      }),
    ).resolves.toEqual({
      object: 'chat_room_retention_receipt',
      purged_tombstones: 0,
      scrubbed_rooms: 3,
      status: 'completed',
    })
    expect(store.scrubExpiredActiveRooms).toHaveBeenCalledWith({
      cutoff: new Date('2026-08-25T12:00:00.000Z'),
      scope: { userId: 'user-a', workspaceId: null },
      scrubbedAt: now,
    })
    expect(store.purgeExpiredTombstones).not.toHaveBeenCalled()
  })

  it('optionally purges old scrubbed tombstones in the same workspace scope', async () => {
    const store = createStore()
    const now = new Date('2026-09-24T12:00:00.000Z')

    await runChatRoomRetention({
      environment: {
        CHAT_ROOM_RETENTION_DAYS: '30',
        CHAT_ROOM_TOMBSTONE_RETENTION_DAYS: '365',
      },
      now,
      scope: { userId: 'user-a', workspaceId: 'workspace-a' },
      store,
    })

    expect(store.purgeExpiredTombstones).toHaveBeenCalledWith({
      cutoff: new Date('2025-09-24T12:00:00.000Z'),
      scope: { userId: 'user-a', workspaceId: 'workspace-a' },
    })
  })

  it.each([
    { userId: '', workspaceId: null },
    { userId: 'user-a', workspaceId: '' },
  ])('rejects a missing scope before storage access', async (scope) => {
    const store = createStore()

    await expect(
      runChatRoomRetention({
        environment: { CHAT_ROOM_RETENTION_DAYS: '30' },
        scope,
        store,
      }),
    ).rejects.toThrow(/explicit (user|workspace) scope/)
    expect(store.scrubExpiredActiveRooms).not.toHaveBeenCalled()
    expect(store.purgeExpiredTombstones).not.toHaveBeenCalled()
  })
})
