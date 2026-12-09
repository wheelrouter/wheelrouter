import { afterEach, describe, expect, it, vi } from 'vitest'

const routeBoundary = vi.hoisted(() => ({
  get: undefined as
    | undefined
    | ((input: { request: Request }) => Promise<Response>),
}))

vi.mock('@tanstack/react-router', () => ({
  createFileRoute: () =>
    (options: {
      server: { handlers: { GET: NonNullable<typeof routeBoundary.get> } }
    }) => {
      routeBoundary.get = options.server.handlers.GET
      return options
    },
}))

import {
  handleChatRoomRetentionSchedulerRequest,
  type ChatRoomRetentionSchedulerApiDependencies,
} from './chat-room-retention-scheduler-api.server'

import '#/routes/api/internal/chat-room-retention'

const secret = 'chat-room-retention-secret-1234567890'
const summary = {
  completed_scopes: 2,
  disabled_scopes: 0,
  object: 'chat_room_retention_scheduler_receipt' as const,
  purged_tombstones: 3,
  scrubbed_rooms: 4,
  total_scopes: 2,
}
const preview = {
  batch_full: false,
  batch_limit: 25,
  due_scopes: 2,
  object: 'chat_room_retention_scheduler_preview' as const,
}

afterEach(() => vi.unstubAllEnvs())

function enable(overrides: Record<string, string> = {}) {
  vi.stubEnv('CHAT_ROOM_RETENTION_DAYS', '30')
  vi.stubEnv('CHAT_ROOM_RETENTION_SCHEDULER_ENABLED', 'true')
  vi.stubEnv('CHAT_ROOM_RETENTION_SCHEDULER_SECRET', secret)
  for (const [name, value] of Object.entries(overrides)) vi.stubEnv(name, value)
}

function request(authorization = `Bearer ${secret}`, method = 'POST') {
  return new Request('https://gateway.example/api/internal/chat-room-retention', {
    headers: authorization ? { authorization } : {},
    method,
  })
}

function dependencies(
  run: ChatRoomRetentionSchedulerApiDependencies['run'] = vi.fn(async () => summary),
): ChatRoomRetentionSchedulerApiDependencies {
  return {
    preview: vi.fn(async () => preview),
    run,
    withLock: async work => ({ acquired: true, value: await work() }),
  }
}

describe('chat room retention scheduler handler', () => {
  it('is unreachable by default and fails closed for invalid configuration', async () => {
    const run = vi.fn(async () => summary)
    const disabled = await handleChatRoomRetentionSchedulerRequest(
      request(),
      dependencies(run),
    )
    expect(disabled.status).toBe(404)

    enable({ CHAT_ROOM_RETENTION_DAYS: 'invalid' })
    const invalid = await handleChatRoomRetentionSchedulerRequest(
      request(),
      dependencies(run),
    )
    expect(invalid.status).toBe(503)
    expect(await invalid.json()).toEqual({ error: 'chat_room_retention_unavailable' })
    expect(run).not.toHaveBeenCalled()
  })

  it('requires an exact bearer secret and never runs unauthorized work', async () => {
    enable()
    const run = vi.fn(async () => summary)
    for (const authorization of ['', secret, 'Bearer wrong', `bearer ${secret}`]) {
      const response = await handleChatRoomRetentionSchedulerRequest(
        request(authorization),
        dependencies(run),
      )
      expect(response.status).toBe(401)
      expect(response.headers.get('cache-control')).toBe('private, no-store')
    }
    expect(run).not.toHaveBeenCalled()
  })

  it('runs under the lock and exposes aggregate counts only', async () => {
    enable({ CHAT_ROOM_RETENTION_SCHEDULER_BATCH_LIMIT: '12' })
    const privateResult = {
      ...summary,
      privateScope: 'user-and-workspace-must-not-leak',
    }
    const run = vi.fn(async () => privateResult)
    const response = await handleChatRoomRetentionSchedulerRequest(
      request(),
      dependencies(run),
    )
    expect(response.status).toBe(200)
    expect(response.headers.get('cache-control')).toBe('private, no-store')
    expect(run).toHaveBeenCalledWith({ batchLimit: 12 })
    const body = await response.json()
    expect(body).toEqual(summary)
    expect(JSON.stringify(body)).not.toContain('user-and-workspace-must-not-leak')
  })

  it('returns 409 on lock conflict and 503 on private failures', async () => {
    enable()
    const conflict = await handleChatRoomRetentionSchedulerRequest(request(), {
      run: vi.fn(async () => summary),
      withLock: async () => ({ acquired: false }),
    })
    expect(conflict.status).toBe(409)
    expect(await conflict.json()).toEqual({
      error: 'chat_room_retention_already_running',
    })

    const failed = await handleChatRoomRetentionSchedulerRequest(
      request(),
      dependencies(async () => { throw new Error('private scope detail') }),
    )
    expect(failed.status).toBe(503)
    expect(await failed.json()).toEqual({ error: 'chat_room_retention_failed' })
  })

  it('accepts POST only', async () => {
    enable()
    const run = vi.fn(async () => summary)
    const response = await handleChatRoomRetentionSchedulerRequest(
      request(`Bearer ${secret}`, 'PUT'),
      dependencies(run),
    )
    expect(response.status).toBe(405)
    expect(await response.json()).toEqual({ error: 'method_not_allowed' })
    expect(run).not.toHaveBeenCalled()
  })

  it('keeps GET disabled by default and rejects unauthorized previews', async () => {
    const previewWork = vi.fn(async () => preview)
    const run = vi.fn(async () => summary)
    const withLock = vi.fn(async () => ({ acquired: false as const }))
    const disabled = await handleChatRoomRetentionSchedulerRequest(
      request(`Bearer ${secret}`, 'GET'),
      { preview: previewWork, run, withLock },
    )
    expect(disabled.status).toBe(404)

    enable()
    const unauthorized = await handleChatRoomRetentionSchedulerRequest(
      request('Bearer wrong', 'GET'),
      { preview: previewWork, run, withLock },
    )
    expect(unauthorized.status).toBe(401)
    expect(previewWork).not.toHaveBeenCalled()
    expect(run).not.toHaveBeenCalled()
    expect(withLock).not.toHaveBeenCalled()
  })

  it('returns a validated aggregate-only GET preview without locking or running', async () => {
    enable({ CHAT_ROOM_RETENTION_SCHEDULER_BATCH_LIMIT: '25' })
    const privatePreview = {
      ...preview,
      privateScope: 'must-not-leak',
    }
    const previewWork = vi.fn(async () => privatePreview)
    const run = vi.fn(async () => summary)
    const withLock = vi.fn(async () => ({ acquired: false as const }))
    const response = await handleChatRoomRetentionSchedulerRequest(
      request(`Bearer ${secret}`, 'GET'),
      { preview: previewWork, run, withLock },
    )

    expect(response.status).toBe(200)
    expect(response.headers.get('cache-control')).toBe('private, no-store')
    expect(previewWork).toHaveBeenCalledWith({ batchLimit: 25 })
    expect(run).not.toHaveBeenCalled()
    expect(withLock).not.toHaveBeenCalled()
    expect(await response.json()).toEqual(preview)
  })

  it('rejects an invalid GET preview without exposing its contents', async () => {
    enable()
    const invalidPreview = {
      ...preview,
      batch_full: true,
      privateScope: 'must-not-leak',
    }
    const response = await handleChatRoomRetentionSchedulerRequest(
      request(`Bearer ${secret}`, 'GET'),
      {
        ...dependencies(),
        preview: vi.fn(async () => invalidPreview),
      },
    )
    expect(response.status).toBe(503)
    expect(response.headers.get('cache-control')).toBe('private, no-store')
    expect(await response.json()).toEqual({ error: 'chat_room_retention_failed' })
  })

  it('wires GET through the internal route', async () => {
    const response = await routeBoundary.get!({
      request: request(`Bearer ${secret}`, 'GET'),
    })
    expect(response.status).toBe(404)
  })
})
