import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => {
  const chain = {
    onConflictDoUpdate: vi.fn(),
    returning: vi.fn(),
    values: vi.fn(),
  }
  chain.values.mockReturnValue(chain)
  chain.onConflictDoUpdate.mockReturnValue(chain)
  const selectChain = {
    from: vi.fn(),
    limit: vi.fn(),
    orderBy: vi.fn(),
    where: vi.fn(),
  }
  selectChain.from.mockReturnValue(selectChain)
  selectChain.where.mockReturnValue(selectChain)
  selectChain.orderBy.mockReturnValue(selectChain)
  const deleteChain = { where: vi.fn() }
  const updateChain = {
    returning: vi.fn(),
    set: vi.fn(),
    where: vi.fn(),
  }
  updateChain.set.mockReturnValue(updateChain)
  updateChain.where.mockReturnValue(updateChain)
  return {
    chain,
    delete: vi.fn(() => deleteChain),
    deleteChain,
    insert: vi.fn(() => chain),
    readCurrentSession: vi.fn(),
    resolveWorkspaceRoleForUser: vi.fn(),
    select: vi.fn(() => selectChain),
    selectChain,
    update: vi.fn(() => updateChain),
    updateChain,
  }
})

vi.mock('#/db', () => ({
  db: {
    delete: mocks.delete,
    insert: mocks.insert,
    select: mocks.select,
    update: mocks.update,
  },
}))
vi.mock('#/lib/session.server', () => ({
  readCurrentSession: mocks.readCurrentSession,
}))
vi.mock('#/lib/workspaces.server', () => ({
  resolveWorkspaceRoleForUser: mocks.resolveWorkspaceRoleForUser,
}))

import {
  deleteChatRoomForRequest,
  listChatRoomsForRequest,
  syncChatRoomsForRequest,
} from '#/lib/chat-rooms.server'

const inputRoom = (updatedAt: string) => ({
  id: 'room-1',
  messages: [],
  modelIds: ['openai/gpt-4.1-mini'],
  title: 'Room',
  updatedAt,
})

beforeEach(() => {
  mocks.insert.mockClear()
  mocks.chain.values.mockClear()
  mocks.chain.onConflictDoUpdate.mockClear()
  mocks.chain.returning.mockReset()
  mocks.delete.mockClear()
  mocks.deleteChain.where.mockReset().mockResolvedValue(undefined)
  mocks.readCurrentSession.mockResolvedValue({ user: { id: 'user-1' } })
  mocks.resolveWorkspaceRoleForUser.mockClear()
  mocks.select.mockClear()
  mocks.selectChain.from.mockClear()
  mocks.selectChain.where.mockClear()
  mocks.selectChain.orderBy.mockClear()
  mocks.selectChain.limit.mockReset().mockResolvedValue([])
  mocks.update.mockClear()
  mocks.updateChain.set.mockClear()
  mocks.updateChain.where.mockClear()
  mocks.updateChain.returning.mockReset().mockResolvedValue([])
  mocks.resolveWorkspaceRoleForUser.mockImplementation(
    async (userId: string, workspaceId: string) =>
      workspaceId === `${userId}-workspace`
        ? { role: 'member', workspaceId }
        : null,
  )
})

describe('Chat room monotonic sync receipts', () => {
  it('round-trips duplicate instance identities and their historical messages in existing JSON storage', async () => {
    const modelId = 'openai/gpt-4.1-mini'
    const room = {
      ...inputRoom('2026-09-10T00:00:01.000Z'),
      modelInstances: [{ id: modelId, modelId }, { id: 'duplicate-1', modelId }],
      messages: [{ id: 'reply-1', role: 'assistant', content: 'Second instance', modelId, modelInstanceId: 'duplicate-1', createdAt: '2026-09-10T00:00:01.000Z', totalTokens: 37, generationId: 'gen/real-reply' }],
    }
    mocks.chain.returning.mockResolvedValue([{ id: room.id }])
    const synced = await syncChatRoomsForRequest({ rooms: [room] })
    expect(synced).toMatchObject({ rooms: [room] })
    const stored = mocks.chain.values.mock.calls[0]?.[0] as { modelIds: string; messagesJson: string; updatedAt: Date }
    expect(JSON.parse(stored.modelIds)).toMatchObject({ version: 1, modelInstances: room.modelInstances })
    mocks.selectChain.limit.mockResolvedValue([{ ...stored, id: room.id, title: room.title }])
    expect(await listChatRoomsForRequest()).toMatchObject({ rooms: [room] })
  })

  it('rejects mismatched or repeated instance IDs before writing', async () => {
    for (const modelInstances of [
      [{ id: 'one', modelId: 'unselected/model' }],
      [{ id: 'same', modelId: 'openai/gpt-4.1-mini' }, { id: 'same', modelId: 'openai/gpt-4.1-mini' }],
    ]) {
      const result = await syncChatRoomsForRequest({ rooms: [{ ...inputRoom('2026-09-10T00:00:01.000Z'), modelInstances }] })
      expect(result).toBeInstanceOf(Response)
      expect((result as Response).status).toBe(400)
    }
    expect(mocks.insert).not.toHaveBeenCalled()
  })

  it('syncs and reads back an explicitly empty selection without deleting its history', async () => {
    const history = [{ id: 'message-1', content: 'Keep this conversation', role: 'user', status: 'sent', createdAt: '2026-09-10T00:00:00.000Z' }]
    const room = { ...inputRoom('2026-09-10T00:00:01.000Z'), modelIds: [], messages: history }
    mocks.chain.returning.mockResolvedValue([{ id: room.id }])
    const synced = await syncChatRoomsForRequest({ rooms: [room] }, { workspaceId: 'user-1-workspace' })
    expect(synced).toMatchObject({ rooms: [room], summary: { synced_rooms: 1 } })
    expect(mocks.chain.values).toHaveBeenCalledWith(expect.objectContaining({ modelIds: '[]' }))
    const stored = mocks.chain.values.mock.calls[0]?.[0] as { messagesJson: string }
    expect(JSON.parse(stored.messagesJson)).toEqual(history)

    mocks.selectChain.limit.mockResolvedValue([{
      id: room.id, title: room.title, modelIds: '[]', messagesJson: JSON.stringify(history),
      userId: 'user-1', workspaceId: 'user-1-workspace', deletedAt: null,
      updatedAt: new Date(room.updatedAt), createdAt: new Date(room.updatedAt),
    }])
    const listed = await listChatRoomsForRequest({ workspaceId: 'user-1-workspace' })
    expect(listed).toMatchObject({ rooms: [room] })
  })

  it.each([undefined, null, 'vendor/model', {}, [false], [' ']])('rejects malformed model selection %j before writing', async (modelIds) => {
    const result = await syncChatRoomsForRequest({
      rooms: [{ ...inputRoom('2026-09-10T00:00:00.000Z'), modelIds }],
    })
    expect(result).toBeInstanceOf(Response)
    expect((result as Response).status).toBe(400)
    expect(mocks.insert).not.toHaveBeenCalled()
  })

  it.each([
    ['missing', undefined],
    ['invalid', 'not-a-date'],
  ])('rejects a room with %s updatedAt before touching stored data', async (_label, updatedAt) => {
    const room = inputRoom('2026-09-10T00:00:00.000Z') as Record<string, unknown>
    room.updatedAt = updatedAt

    const result = await syncChatRoomsForRequest({ rooms: [room] })

    expect(result).toBeInstanceOf(Response)
    expect((result as Response).status).toBe(400)
    expect(mocks.insert).not.toHaveBeenCalled()
  })

  it.each([
    ['missing', undefined],
    ['invalid', 'not-a-date'],
  ])('rejects a mixed batch with %s updatedAt atomically', async (_label, updatedAt) => {
    const invalid = inputRoom('2026-09-10T00:00:00.000Z') as Record<string, unknown>
    invalid.id = 'room-invalid'
    invalid.updatedAt = updatedAt

    const result = await syncChatRoomsForRequest({
      rooms: [inputRoom('2026-09-10T00:00:01.000Z'), invalid],
    })

    expect(result).toBeInstanceOf(Response)
    expect((result as Response).status).toBe(400)
    expect(mocks.insert).not.toHaveBeenCalled()
  })

  it('does not report an equal-or-older no-op as synced', async () => {
    mocks.chain.returning.mockResolvedValue([])

    const result = await syncChatRoomsForRequest({
      rooms: [inputRoom('2026-09-10T00:00:00.000Z')],
    })

    expect(result).not.toBeInstanceOf(Response)
    expect(result).toMatchObject({
      rooms: [],
      summary: { requested_rooms: 1, synced_rooms: 0 },
    })
  })

  it('rejects an oversized batch before parsing or writing any room', async () => {
    const rooms = Array.from({ length: 21 }, (_, index) => ({
      ...inputRoom('2026-09-10T00:00:00.000Z'),
      id: `room-${index}`,
    }))

    const result = await syncChatRoomsForRequest({ rooms })

    expect(result).toBeInstanceOf(Response)
    expect((result as Response).status).toBe(400)
    expect(mocks.insert).not.toHaveBeenCalled()
  })

  it('clamps a future client timestamp and reports only the row actually written', async () => {
    mocks.chain.returning.mockResolvedValue([{ id: 'room-1' }])
    const before = Date.now()

    const result = await syncChatRoomsForRequest({
      rooms: [inputRoom('2999-01-01T00:00:00.000Z')],
    })
    const writtenValues = mocks.chain.values.mock.calls[0]?.[0] as {
      updatedAt: Date
    }

    expect(writtenValues.updatedAt.getTime()).toBeGreaterThanOrEqual(before)
    expect(writtenValues.updatedAt.getTime()).toBeLessThanOrEqual(Date.now())
    expect(result).not.toBeInstanceOf(Response)
    expect(result).toMatchObject({ summary: { synced_rooms: 1 } })
  })

  it.each([
    ['user-1', 'user-1-workspace'],
    ['user-2', 'user-2-workspace'],
  ])('writes only the validated user/workspace scope for %s', async (userId, workspaceId) => {
    mocks.readCurrentSession.mockResolvedValue({ user: { id: userId } })
    mocks.chain.returning.mockResolvedValue([{ id: 'room-1' }])

    const result = await syncChatRoomsForRequest(
      { rooms: [inputRoom('2026-09-10T00:00:00.000Z')] },
      { workspaceId },
    )

    expect(result).not.toBeInstanceOf(Response)
    expect(mocks.resolveWorkspaceRoleForUser).toHaveBeenCalledWith(
      userId,
      workspaceId,
    )
    expect(mocks.chain.values).toHaveBeenCalledWith(
      expect.objectContaining({ userId, workspaceId }),
    )
  })

  it('fails closed after workspace access is revoked', async () => {
    mocks.resolveWorkspaceRoleForUser.mockResolvedValue(null)

    const result = await syncChatRoomsForRequest(
      { rooms: [inputRoom('2026-09-10T00:00:00.000Z')] },
      { workspaceId: 'revoked-workspace' },
    )

    expect(result).toBeInstanceOf(Response)
    expect((result as Response).status).toBe(404)
    expect(mocks.insert).not.toHaveBeenCalled()
  })

  it('rejects an explicitly blank workspace instead of using default scope', async () => {
    const result = await syncChatRoomsForRequest(
      { rooms: [inputRoom('2026-09-10T00:00:00.000Z')] },
      { workspaceId: ' ' },
    )

    expect(result).toBeInstanceOf(Response)
    expect((result as Response).status).toBe(400)
    expect(mocks.insert).not.toHaveBeenCalled()
  })

  it('validates workspace access before list and delete queries', async () => {
    mocks.resolveWorkspaceRoleForUser.mockResolvedValue(null)

    const listed = await listChatRoomsForRequest({ workspaceId: 'workspace-x' })
    const deleted = await deleteChatRoomForRequest(
      { id: 'room-1' },
      { workspaceId: 'workspace-x' },
    )

    expect(listed).toBeInstanceOf(Response)
    expect(deleted).toBeInstanceOf(Response)
    expect((listed as Response).status).toBe(404)
    expect((deleted as Response).status).toBe(404)
    expect(mocks.select).not.toHaveBeenCalled()
    expect(mocks.insert).not.toHaveBeenCalled()
  })

  it('keeps legacy rows in the default null workspace scope', async () => {
    const listed = await listChatRoomsForRequest()

    expect(listed).not.toBeInstanceOf(Response)
    expect(mocks.resolveWorkspaceRoleForUser).not.toHaveBeenCalled()
    expect(mocks.select).toHaveBeenCalledOnce()
    expect(mocks.selectChain.where).toHaveBeenCalledOnce()
  })

  it('writes a scoped tombstone so a delayed older POST cannot revive a room', async () => {
    mocks.chain.returning.mockResolvedValue([{ id: 'room-1' }])
    const receipt = await deleteChatRoomForRequest(
      { id: 'room-1' },
      { workspaceId: 'user-1-workspace' },
    )

    expect(mocks.chain.values).toHaveBeenCalledWith(
      expect.objectContaining({
        deletedAt: expect.any(Date),
        id: 'room-1',
        userId: 'user-1',
        workspaceId: 'user-1-workspace',
      }),
    )
    expect(mocks.chain.onConflictDoUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        set: expect.objectContaining({ deletedAt: expect.any(Date) }),
      }),
    )
    expect(receipt).toMatchObject({ deleted: true, id: 'room-1' })
  })

  it('scrubs an existing room payload when writing its tombstone', async () => {
    mocks.chain.returning.mockResolvedValue([{ id: 'room-1' }])

    const receipt = await deleteChatRoomForRequest({ id: 'room-1' })

    expect(mocks.chain.onConflictDoUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        set: expect.objectContaining({
          deletedAt: expect.any(Date),
          messagesJson: '[]',
          modelIds: '[]',
          title: '',
          updatedAt: expect.any(Date),
        }),
      }),
    )
    expect(receipt).toMatchObject({ deleted: true, id: 'room-1' })
  })

  it('tombstones and scrubs every active room in only the resolved user/workspace scope', async () => {
    mocks.updateChain.returning.mockResolvedValue([
      { id: 'room-1' },
      { id: 'room-2' },
    ])

    const receipt = await deleteChatRoomForRequest(
      { all: true },
      { workspaceId: 'user-1-workspace' },
    )

    expect(mocks.resolveWorkspaceRoleForUser).toHaveBeenCalledWith(
      'user-1',
      'user-1-workspace',
    )
    expect(mocks.update).toHaveBeenCalledWith(expect.anything())
    expect(mocks.updateChain.set).toHaveBeenCalledWith({
      deletedAt: expect.any(Date),
      messagesJson: '[]',
      modelIds: '[]',
      title: '',
      updatedAt: expect.any(Date),
    })
    expect(mocks.updateChain.where).toHaveBeenCalledWith(expect.anything())
    expect(receipt).toEqual({
      deleted_count: 2,
      object: 'chat_room_delete_all_receipt',
    })
    expect(mocks.insert).not.toHaveBeenCalled()
  })

  it('returns a stable zero-count receipt when the resolved scope has no active rooms', async () => {
    const receipt = await deleteChatRoomForRequest({ all: true })

    expect(receipt).toEqual({
      deleted_count: 0,
      object: 'chat_room_delete_all_receipt',
    })
  })

  it.each([
    {},
    { all: false },
    { all: 'true' },
    { all: true, id: 'room-1' },
    { all: true, unexpected: true },
    { id: 'room-1', unexpected: true },
  ])('rejects unsupported delete shape %j without writing', async (body) => {
    const receipt = await deleteChatRoomForRequest(body)

    expect(receipt).toBeInstanceOf(Response)
    expect((receipt as Response).status).toBe(400)
    expect(mocks.insert).not.toHaveBeenCalled()
    expect(mocks.update).not.toHaveBeenCalled()
  })

  it('tombstones an active room even when its historical timestamp is in the future', async () => {
    mocks.chain.returning.mockResolvedValue([{ id: 'future-room' }])

    const receipt = await deleteChatRoomForRequest({ id: 'future-room' })

    expect(receipt).toMatchObject({ deleted: true, id: 'future-room' })
    const conflict = mocks.chain.onConflictDoUpdate.mock.calls[0]?.[0] as {
      set: { deletedAt: Date; updatedAt: Date }
    }
    expect(conflict.set.deletedAt).toEqual(conflict.set.updatedAt)
  })

  it('reports false when a same-id row outside the validated scope prevents the tombstone', async () => {
    mocks.chain.returning.mockResolvedValue([])

    const receipt = await deleteChatRoomForRequest(
      { id: 'other-scope-room' },
      { workspaceId: 'user-1-workspace' },
    )

    expect(receipt).toMatchObject({ deleted: false, id: 'other-scope-room' })
  })

  it('does not report a slightly later stale POST as synced after DELETE tombstones the id', async () => {
    mocks.chain.returning
      .mockResolvedValueOnce([{ id: 'room-1' }])
      .mockResolvedValueOnce([])

    const deleted = await deleteChatRoomForRequest({ id: 'room-1' })
    const synced = await syncChatRoomsForRequest({
      rooms: [inputRoom('2999-01-01T00:00:00.000Z')],
    })

    expect(deleted).toMatchObject({ deleted: true })
    expect(synced).toMatchObject({ summary: { synced_rooms: 0 } })
  })

  it('defensively omits tombstones from GET results', async () => {
    mocks.selectChain.limit.mockResolvedValue([
      {
        createdAt: new Date('2026-09-10T00:00:00.000Z'),
        deletedAt: new Date('2026-09-10T00:00:02.000Z'),
        id: 'deleted-room',
        messagesJson: '[]',
        modelIds: '["vendor/model"]',
        title: 'Deleted',
        updatedAt: new Date('2026-09-10T00:00:02.000Z'),
        userId: 'user-1',
        workspaceId: null,
      },
    ])

    const listed = await listChatRoomsForRequest()

    expect(listed).not.toBeInstanceOf(Response)
    expect(listed).toMatchObject({ rooms: [] })
  })
})
