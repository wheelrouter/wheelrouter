import { describe, expect, it, vi } from 'vitest'

import { withChatRoomRetentionLock } from './chat-room-retention-lock.server'

function fakeClient(acquired: boolean, release = true) {
  const query = vi.fn(async (text: string) => text.includes('try_')
    ? { rows: [{ acquired }] }
    : { rows: [{ released: release }] })
  return {
    client: {
      connect: vi.fn(async () => undefined),
      end: vi.fn(async () => undefined),
      query,
    },
    query,
  }
}

describe('chat room retention distributed lock', () => {
  it('holds a dedicated PostgreSQL session around work and releases it', async () => {
    const events: string[] = []
    const { client, query } = fakeClient(true)
    query.mockImplementation(async text => {
      events.push(text.includes('try_') ? 'acquire' : 'release')
      return text.includes('try_')
        ? { rows: [{ acquired: true }] }
        : { rows: [{ released: true }] }
    })

    await expect(withChatRoomRetentionLock(
      async () => {
        events.push('work')
        return 'done'
      },
      {
        connectionString: 'postgresql://test.invalid/db',
        createClient: () => client,
      },
    )).resolves.toEqual({ acquired: true, value: 'done' })
    expect(events).toEqual(['acquire', 'work', 'release'])
    expect(query).toHaveBeenNthCalledWith(
      1,
      expect.stringContaining('pg_try_advisory_lock'),
      ['ai-gateway:chat-room-retention-scheduler:v1'],
    )
    expect(client.end).toHaveBeenCalledOnce()
  })

  it('does not run work when another scheduler owns the lock', async () => {
    const { client } = fakeClient(false)
    const work = vi.fn()
    await expect(withChatRoomRetentionLock(work, {
      connectionString: 'postgresql://test.invalid/db',
      createClient: () => client,
    })).resolves.toEqual({ acquired: false })
    expect(work).not.toHaveBeenCalled()
    expect(client.end).toHaveBeenCalledOnce()
  })

  it('releases and closes the session when work fails', async () => {
    const { client, query } = fakeClient(true)
    await expect(withChatRoomRetentionLock(
      async () => { throw new Error('private failure') },
      {
        connectionString: 'postgresql://test.invalid/db',
        createClient: () => client,
      },
    )).rejects.toThrow('private failure')
    expect(query).toHaveBeenCalledTimes(2)
    expect(client.end).toHaveBeenCalledOnce()
  })

  it('fails closed if lock release is not confirmed', async () => {
    const { client } = fakeClient(true, false)
    await expect(withChatRoomRetentionLock(async () => 'done', {
      connectionString: 'postgresql://test.invalid/db',
      createClient: () => client,
    })).rejects.toThrow('chat_room_retention_lock_release_failed')
    expect(client.end).toHaveBeenCalledOnce()
  })
})
