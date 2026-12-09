import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => {
  const workspaceQuery = {
    from: vi.fn(),
    leftJoin: vi.fn(),
    where: vi.fn(),
  }
  workspaceQuery.from.mockReturnValue(workspaceQuery)
  workspaceQuery.leftJoin.mockReturnValue(workspaceQuery)

  const roomQuery = {
    from: vi.fn(),
    orderBy: vi.fn(),
    where: vi.fn(),
  }
  roomQuery.from.mockReturnValue(roomQuery)
  roomQuery.where.mockReturnValue(roomQuery)

  return {
    readCurrentSession: vi.fn(),
    roomQuery,
    select: vi.fn(),
    workspaceQuery,
  }
})

vi.mock('#/db', () => ({
  db: { select: mocks.select },
}))
vi.mock('#/lib/session.server', () => ({
  readCurrentSession: mocks.readCurrentSession,
}))

import { exportChatHistoryForCurrentAccount } from './chat-history-export.server'

const now = new Date('2026-09-24T03:30:00.000Z')

beforeEach(() => {
  vi.clearAllMocks()
  mocks.readCurrentSession.mockResolvedValue({ user: { id: 'user-1' } })
  mocks.select
    .mockReturnValueOnce(mocks.workspaceQuery)
    .mockReturnValueOnce(mocks.roomQuery)
  mocks.workspaceQuery.where.mockResolvedValue([
    { id: 'workspace-b' },
    { id: 'workspace-a' },
    { id: 'workspace-a' },
  ])
  mocks.roomQuery.orderBy.mockResolvedValue([])
})

describe('account Chat history export', () => {
  it('requires a Better Auth session before querying account storage', async () => {
    mocks.readCurrentSession.mockResolvedValue(null)

    const result = await exportChatHistoryForCurrentAccount(now)

    expect(result).toBeInstanceOf(Response)
    expect((result as Response).status).toBe(401)
    expect(await (result as Response).json()).toEqual({
      code: 'unauthorized',
      error: 'Unauthorized',
    })
    expect(mocks.select).not.toHaveBeenCalled()
  })

  it('exports personal and every accessible Workspace scope in stable order', async () => {
    mocks.roomQuery.orderBy.mockResolvedValue([
      room({ id: 'personal-old', updatedAt: '2026-09-20T00:00:00.000Z' }),
      room({
        id: 'workspace-new',
        updatedAt: '2026-09-23T00:00:00.000Z',
        workspaceId: 'workspace-a',
      }),
      room({
        id: 'personal-new',
        updatedAt: '2026-09-22T00:00:00.000Z',
      }),
    ])

    const result = await exportChatHistoryForCurrentAccount(now)

    expect(result).not.toBeInstanceOf(Response)
    expect(result).toMatchObject({
      account: { user_id: 'user-1' },
      exported_at: now.toISOString(),
      object: 'chat_history_export',
      scopes: [
        {
          rooms: [{ id: 'personal-new' }, { id: 'personal-old' }],
          scope: { id: 'personal', type: 'personal' },
        },
        {
          rooms: [{ id: 'workspace-new' }],
          scope: { id: 'workspace-a', type: 'workspace' },
        },
        {
          rooms: [],
          scope: { id: 'workspace-b', type: 'workspace' },
        },
      ],
      summary: { room_count: 3, scope_count: 3 },
      version: 1,
    })
  })

  it('defensively excludes deleted, other-user, and unavailable-Workspace rows', async () => {
    mocks.roomQuery.orderBy.mockResolvedValue([
      room({ deletedAt: new Date(), id: 'deleted' }),
      room({ id: 'other-user', userId: 'user-2' }),
      room({ id: 'private-workspace', workspaceId: 'workspace-private' }),
      room({ id: 'allowed', workspaceId: 'workspace-a' }),
    ])

    const result = await exportChatHistoryForCurrentAccount(now)

    expect(result).not.toBeInstanceOf(Response)
    const exported = result as Exclude<typeof result, Response>
    expect(exported.scopes.flatMap((scope) => scope.rooms.map(({ id }) => id))).toEqual([
      'allowed',
    ])
  })

  it('allowlists stored content fields and never exports credential-shaped columns', async () => {
    mocks.roomQuery.orderBy.mockResolvedValue([
      room({
        messagesJson: JSON.stringify([
          {
            authorization: 'Bearer secret',
            content: 'Hello',
            createdAt: '2026-09-23T00:00:00.000Z',
            id: 'message-1',
            modelId: 'openai/gpt-4.1-mini',
            providerApiKey: 'sk-secret',
            role: 'user',
            status: 'sent',
            totalTokens: 4,
          },
        ]),
        modelIds: JSON.stringify({
          apiKey: 'sk-secret',
          modelIds: ['openai/gpt-4.1-mini'],
          modelInstances: [
            {
              id: 'primary',
              modelId: 'openai/gpt-4.1-mini',
              token: 'secret',
            },
          ],
          version: 1,
        }),
      }),
    ])

    const result = await exportChatHistoryForCurrentAccount(now)
    const serialized = JSON.stringify(result)

    expect(serialized).not.toContain('Bearer secret')
    expect(serialized).not.toContain('sk-secret')
    expect(serialized).not.toContain('providerApiKey')
    expect(result).toMatchObject({
      storage_policy: {
        includes_api_keys: false,
        includes_authorization_headers: false,
        includes_deleted_rooms: false,
      },
    })
  })

  it('uses empty safe values for corrupt stored JSON', async () => {
    mocks.workspaceQuery.where.mockResolvedValue([])
    mocks.roomQuery.orderBy.mockResolvedValue([
      room({ messagesJson: '{bad', modelIds: '{bad' }),
    ])

    const result = await exportChatHistoryForCurrentAccount(now)

    expect(result).toMatchObject({
      scopes: [{ rooms: [{ messages: [], model_ids: [] }] }],
    })
  })
})

function room(
  overrides: Partial<{
    createdAt: Date
    deletedAt: Date | null
    id: string
    messagesJson: string
    modelIds: string
    title: string
    updatedAt: Date | string
    userId: string
    workspaceId: string | null
  }> = {},
) {
  return {
    createdAt: overrides.createdAt ?? new Date('2026-09-20T00:00:00.000Z'),
    deletedAt: overrides.deletedAt ?? null,
    id: overrides.id ?? 'room-1',
    messagesJson:
      overrides.messagesJson ??
      JSON.stringify([
        {
          content: 'Hello',
          createdAt: '2026-09-20T00:00:00.000Z',
          id: 'message-1',
          role: 'user',
        },
      ]),
    modelIds:
      overrides.modelIds ?? JSON.stringify(['openai/gpt-4.1-mini']),
    title: overrides.title ?? 'Room',
    updatedAt:
      typeof overrides.updatedAt === 'string'
        ? new Date(overrides.updatedAt)
        : (overrides.updatedAt ?? new Date('2026-09-20T00:00:00.000Z')),
    userId: overrides.userId ?? 'user-1',
    workspaceId: overrides.workspaceId ?? null,
  }
}
