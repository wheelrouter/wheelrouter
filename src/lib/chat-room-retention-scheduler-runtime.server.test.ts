import { describe, expect, it, vi } from 'vitest'

import {
  previewScheduledChatRoomRetention,
  runScheduledChatRoomRetention,
} from './chat-room-retention-scheduler-runtime.server'

describe('scheduled chat room retention runtime', () => {
  describe('preview', () => {
    it('returns bounded aggregate scope counts and uses the run path cutoffs without mutation', async () => {
      const listDueScopes = vi.fn(async () => [
        { userId: 'private-user-a', workspaceId: null },
        { userId: 'private-user-b', workspaceId: 'private-workspace' },
      ])
      const runRetention = vi.fn()

      const result = await previewScheduledChatRoomRetention(
        { batchLimit: 2 },
        {
          environment: {
            CHAT_ROOM_RETENTION_DAYS: '30',
            CHAT_ROOM_TOMBSTONE_RETENTION_DAYS: '365',
          },
          listDueScopes,
          now: new Date('2026-09-24T12:00:00.000Z'),
          // Prove that preview ignores mutation dependencies even from untyped callers.
          ...({ runRetention } as object),
        },
      )

      expect(listDueScopes).toHaveBeenCalledWith({
        activeCutoff: new Date('2026-08-25T12:00:00.000Z'),
        limit: 2,
        tombstoneCutoff: new Date('2025-09-24T12:00:00.000Z'),
      })
      expect(runRetention).not.toHaveBeenCalled()
      expect(result).toEqual({
        batch_full: true,
        batch_limit: 2,
        due_scopes: 2,
        object: 'chat_room_retention_scheduler_preview',
      })
      expect(Object.keys(result).sort()).toEqual([
        'batch_full',
        'batch_limit',
        'due_scopes',
        'object',
      ])
      expect(JSON.stringify(result)).not.toMatch(/private-user|private-workspace/)
    })

    it('reports a non-full batch without a tombstone cutoff', async () => {
      const listDueScopes = vi.fn(async () => [
        { userId: 'user-a', workspaceId: null },
      ])

      await expect(previewScheduledChatRoomRetention(
        { batchLimit: 10 },
        {
          environment: { CHAT_ROOM_RETENTION_DAYS: '7' },
          listDueScopes,
          now: new Date('2026-09-24T12:00:00.000Z'),
        },
      )).resolves.toEqual({
        batch_full: false,
        batch_limit: 10,
        due_scopes: 1,
        object: 'chat_room_retention_scheduler_preview',
      })
      expect(listDueScopes).toHaveBeenCalledWith({
        activeCutoff: new Date('2026-09-17T12:00:00.000Z'),
        limit: 10,
        tombstoneCutoff: undefined,
      })
    })

    it('fails closed when enumeration exceeds the requested limit', async () => {
      await expect(previewScheduledChatRoomRetention(
        { batchLimit: 1 },
        {
          environment: { CHAT_ROOM_RETENTION_DAYS: '30' },
          listDueScopes: async () => [
            { userId: 'user-a', workspaceId: null },
            { userId: 'user-b', workspaceId: null },
          ],
        },
      )).rejects.toThrow('exceeded its limit')
    })

    it('fails closed before enumeration for invalid policy and clock values', async () => {
      const listDueScopes = vi.fn()

      for (const environment of [
        {},
        { CHAT_ROOM_RETENTION_DAYS: 'invalid' },
      ]) {
        await expect(previewScheduledChatRoomRetention(
          { batchLimit: 10 },
          { environment, listDueScopes },
        )).rejects.toThrow('retention policy is unavailable')
      }
      await expect(previewScheduledChatRoomRetention(
        { batchLimit: 10 },
        {
          environment: { CHAT_ROOM_RETENTION_DAYS: '30' },
          listDueScopes,
          now: new Date(Number.NaN),
        },
      )).rejects.toThrow('valid clock value')
      expect(listDueScopes).not.toHaveBeenCalled()
    })

    it.each([0, 101, 1.5, Number.NaN])(
      'fails closed for invalid preview batch limit %s',
      async batchLimit => {
        const listDueScopes = vi.fn()
        await expect(previewScheduledChatRoomRetention(
          { batchLimit },
          {
            environment: { CHAT_ROOM_RETENTION_DAYS: '30' },
            listDueScopes,
          },
        )).rejects.toThrow('batch limit')
        expect(listDueScopes).not.toHaveBeenCalled()
      },
    )
  })

  it('runs each bounded due scope and returns aggregate counts only', async () => {
    const scopes = [
      { userId: 'private-user-a', workspaceId: null },
      { userId: 'private-user-b', workspaceId: 'private-workspace' },
    ]
    const listDueScopes = vi.fn(async () => scopes)
    const runRetention = vi.fn(async ({ scope }: { scope: typeof scopes[number] }) =>
      scope.workspaceId === null
        ? {
            object: 'chat_room_retention_receipt' as const,
            purged_tombstones: 2,
            scrubbed_rooms: 3,
            status: 'completed' as const,
          }
        : {
            object: 'chat_room_retention_receipt' as const,
            purged_tombstones: 5,
            scrubbed_rooms: 7,
            status: 'completed' as const,
          })

    const result = await runScheduledChatRoomRetention(
      { batchLimit: 12 },
      {
        environment: {
          CHAT_ROOM_RETENTION_DAYS: '30',
          CHAT_ROOM_TOMBSTONE_RETENTION_DAYS: '365',
        },
        listDueScopes,
        now: new Date('2026-09-24T12:00:00.000Z'),
        runRetention,
      },
    )

    expect(listDueScopes).toHaveBeenCalledWith({
      activeCutoff: new Date('2026-08-25T12:00:00.000Z'),
      limit: 12,
      tombstoneCutoff: new Date('2025-09-24T12:00:00.000Z'),
    })
    expect(runRetention).toHaveBeenCalledTimes(2)
    expect(result).toEqual({
      completed_scopes: 2,
      disabled_scopes: 0,
      object: 'chat_room_retention_scheduler_receipt',
      purged_tombstones: 7,
      scrubbed_rooms: 10,
      total_scopes: 2,
    })
    expect(JSON.stringify(result)).not.toMatch(/private-user|private-workspace/)
  })

  it('counts disabled scopes without treating them as completed', async () => {
    await expect(runScheduledChatRoomRetention(
      { batchLimit: 1 },
      {
        environment: { CHAT_ROOM_RETENTION_DAYS: '30' },
        listDueScopes: async () => [{ userId: 'user-a', workspaceId: null }],
        runRetention: async () => ({
          object: 'chat_room_retention_receipt',
          reason: 'not_configured',
          status: 'disabled',
        }),
      },
    )).resolves.toMatchObject({
      completed_scopes: 0,
      disabled_scopes: 1,
      total_scopes: 1,
    })
  })

  it('fails closed when a scope enumerator violates its batch bound', async () => {
    const runRetention = vi.fn()
    await expect(runScheduledChatRoomRetention(
      { batchLimit: 1 },
      {
        environment: { CHAT_ROOM_RETENTION_DAYS: '30' },
        listDueScopes: async () => [
          { userId: 'user-a', workspaceId: null },
          { userId: 'user-b', workspaceId: null },
        ],
        runRetention,
      },
    )).rejects.toThrow('exceeded its limit')
    expect(runRetention).not.toHaveBeenCalled()
  })

  it('does not enumerate scopes without a valid retention policy', async () => {
    const listDueScopes = vi.fn()
    await expect(runScheduledChatRoomRetention(
      { batchLimit: 10 },
      { environment: {}, listDueScopes },
    )).rejects.toThrow('retention policy is unavailable')
    expect(listDueScopes).not.toHaveBeenCalled()
  })

  it.each([0, 101, 1.5, Number.NaN])('rejects invalid runtime batch limit %s', async batchLimit => {
    const listDueScopes = vi.fn()
    await expect(runScheduledChatRoomRetention(
      { batchLimit },
      { environment: { CHAT_ROOM_RETENTION_DAYS: '30' }, listDueScopes },
    )).rejects.toThrow('batch limit')
    expect(listDueScopes).not.toHaveBeenCalled()
  })
})
