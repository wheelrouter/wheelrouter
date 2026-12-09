import { describe, expect, it, vi } from 'vitest'

import { runGatewayCli } from '../../scripts/ai-gateway-cli'
import { listChatServerToolCapabilities } from './ai/server-tools'

const environment = {
  AI_GATEWAY_API_KEY: 'private-inventory-key',
  AI_GATEWAY_BASE_URL: 'http://127.0.0.1:3000/v1',
}

describe('gateway CLI Chat inventory commands', () => {
  it('reads the fixed server-tool capability catalog', async () => {
    const payload = listChatServerToolCapabilities({})
    const fetchImpl = vi.fn(async (url: string | URL | Request) => {
      expect(String(url)).toBe('http://127.0.0.1:3000/api/chat/server-tools')
      return Response.json(payload)
    }) as unknown as typeof fetch
    const result = await runGatewayCli({ args: ['chat-server-tools'], environment, fetchImpl })
    expect(result).toEqual({ exitCode: 0, output: payload })
  })

  it('reads authenticated Provider health without private fields', async () => {
    const fetchImpl = vi.fn(async (url: string | URL | Request) => {
      expect(String(url)).toBe('http://127.0.0.1:3000/api/providers/health')
      return Response.json({ data: [{ avgLatencyMs: 842, errorRate: 0.1, errors: 1, lastSeenAt: '2026-09-25T00:00:00.000Z', provider: 'openai', requests: 10, status: 'healthy', userId: 'private-user' }] })
    }) as unknown as typeof fetch
    const result = await runGatewayCli({ args: ['provider-health'], environment, fetchImpl })
    expect(result.exitCode).toBe(0)
    expect(JSON.stringify(result)).not.toContain('private-user')
  })

  it('summarizes Workspace rooms without conversation content', async () => {
    const fetchImpl = vi.fn(async (url: string | URL | Request) => {
      expect(String(url)).toBe('http://127.0.0.1:3000/api/chat/rooms?workspace_id=workspace%3Aproduction')
      return Response.json({
        object: 'chat_room_list',
        rooms: [{
          id: 'private-room',
          messages: [{ content: 'private prompt', createdAt: '2026-09-25T00:00:00.000Z', id: 'private-message', role: 'user' }],
          modelIds: ['openai/gpt-5'],
          title: 'Private title',
          updatedAt: '2026-09-25T00:00:00.000Z',
        }],
        sync_policy: { max_messages_per_room: 80, max_models_per_room: 4, stores_api_keys: false, stores_authorization_headers: false, stores_messages: true },
      })
    }) as unknown as typeof fetch
    const result = await runGatewayCli({ args: ['chat-rooms-summary', '--workspace-id', 'workspace:production'], environment, fetchImpl })
    expect(result).toEqual({ exitCode: 0, output: expect.objectContaining({ room_count: 1, total_message_count: 1 }) })
    expect(JSON.stringify(result)).not.toMatch(/private-room|private-message|private prompt|Private title|openai\/gpt-5/)
  })

  it('rejects unsafe room scope before I/O', async () => {
    const fetchImpl = vi.fn() as unknown as typeof fetch
    const result = await runGatewayCli({ args: ['chat-rooms-summary', '--workspace-id', '../private'], environment, fetchImpl })
    expect(result).toEqual({ exitCode: 1, output: { error: { code: 'invalid_arguments' } } })
    expect(fetchImpl).not.toHaveBeenCalled()
  })
})
