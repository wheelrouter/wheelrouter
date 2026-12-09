import { describe, expect, it, vi } from 'vitest'

import {
  listDueChatRoomRetentionScopes,
  type ChatRoomRetentionScope,
  type ChatRoomRetentionScopeStore,
} from './chat-room-retention-scopes.server'

function createStore(rows: ReadonlyArray<ChatRoomRetentionScope>) {
  return {
    listDueScopes: vi.fn(async () => rows),
  } satisfies ChatRoomRetentionScopeStore
}

describe('chat room retention scope enumeration', () => {
  it('passes bounded cutoffs to the store and freezes deterministic unique scopes', async () => {
    const activeCutoff = new Date('2026-08-25T12:00:00.000Z')
    const tombstoneCutoff = new Date('2025-09-24T12:00:00.000Z')
    const store = createStore([
      { userId: 'user-b', workspaceId: null },
      { userId: 'user-a', workspaceId: null },
      { userId: 'user-a', workspaceId: 'workspace-b' },
      { userId: 'user-a', workspaceId: 'workspace-a' },
      { userId: 'user-a', workspaceId: 'workspace-a' },
    ])

    const result = await listDueChatRoomRetentionScopes({
      activeCutoff,
      limit: 100,
      store,
      tombstoneCutoff,
    })

    expect(store.listDueScopes).toHaveBeenCalledWith({
      activeCutoff: new Date('2026-08-25T12:00:00.000Z'),
      limit: 100,
      tombstoneCutoff: new Date('2025-09-24T12:00:00.000Z'),
    })
    expect(result).toEqual([
      { userId: 'user-a', workspaceId: 'workspace-a' },
      { userId: 'user-a', workspaceId: 'workspace-b' },
      { userId: 'user-a', workspaceId: null },
      { userId: 'user-b', workspaceId: null },
    ])
    expect(Object.isFrozen(result)).toBe(true)
    expect(result.every(Object.isFrozen)).toBe(true)
  })

  it('does not invent scopes when no room is due', async () => {
    const store = createStore([])

    await expect(
      listDueChatRoomRetentionScopes({
        activeCutoff: new Date('2026-08-25T12:00:00.000Z'),
        limit: 10,
        store,
      }),
    ).resolves.toEqual([])
    expect(store.listDueScopes).toHaveBeenCalledWith({
      activeCutoff: new Date('2026-08-25T12:00:00.000Z'),
      limit: 10,
      tombstoneCutoff: undefined,
    })
  })

  it('enforces the requested bound even if an injected store over-returns', async () => {
    const store = createStore([
      { userId: 'user-c', workspaceId: null },
      { userId: 'user-a', workspaceId: null },
      { userId: 'user-b', workspaceId: null },
    ])

    await expect(
      listDueChatRoomRetentionScopes({
        activeCutoff: new Date('2026-08-25T12:00:00.000Z'),
        limit: 2,
        store,
      }),
    ).resolves.toEqual([
      { userId: 'user-a', workspaceId: null },
      { userId: 'user-b', workspaceId: null },
    ])
  })

  it.each([0, 1.5, 101, Number.NaN, Number.POSITIVE_INFINITY])(
    'rejects invalid limit %s before reading storage',
    async (limit) => {
      const store = createStore([])

      await expect(
        listDueChatRoomRetentionScopes({
          activeCutoff: new Date('2026-08-25T12:00:00.000Z'),
          limit,
          store,
        }),
      ).rejects.toThrow('integer from 1 to 100')
      expect(store.listDueScopes).not.toHaveBeenCalled()
    },
  )

  it.each([
    { activeCutoff: new Date('invalid'), label: 'active' },
    {
      activeCutoff: new Date('2026-08-25T12:00:00.000Z'),
      label: 'tombstone',
      tombstoneCutoff: new Date('invalid'),
    },
  ])('rejects an invalid $label cutoff before reading storage', async (cutoffs) => {
    const store = createStore([])

    await expect(
      listDueChatRoomRetentionScopes({
        ...cutoffs,
        limit: 10,
        store,
      }),
    ).rejects.toThrow(`valid ${cutoffs.label} cutoff`)
    expect(store.listDueScopes).not.toHaveBeenCalled()
  })

  it.each([
    { userId: '', workspaceId: null },
    { userId: '   ', workspaceId: null },
    { userId: 'user-a', workspaceId: '   ' },
  ])('fails closed on invalid store output %#', async row => {
    const store = createStore([row])

    await expect(
      listDueChatRoomRetentionScopes({
        activeCutoff: new Date('2026-08-25T12:00:00.000Z'),
        limit: 10,
        store,
      }),
    ).rejects.toThrow('invalid scope')
  })
})
