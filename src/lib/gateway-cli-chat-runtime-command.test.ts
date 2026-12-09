import { describe, expect, it, vi } from 'vitest'

import { runGatewayCli } from '../../scripts/ai-gateway-cli'
import {
  routeDiagnosticHeaders,
  routeFilterReasonCatalog,
} from './routing-policy/route-filter-reasons'

const environment = {
  AI_GATEWAY_API_KEY: 'private-chat-runtime-cli-key-never-print',
  AI_GATEWAY_BASE_URL: 'http://127.0.0.1:3000/v1',
}

describe('gateway CLI Chat runtime inspection commands', () => {
  it('reads the authenticated balance without reflecting private fields', async () => {
    const fetchImpl = vi.fn(async (url: string | URL | Request) => {
      expect(String(url)).toBe('http://127.0.0.1:3000/api/chat/balance')
      return Response.json({ balance: 1.25, balance_micro_usd: 1_250_000, user_id: 'private-user' })
    }) as unknown as typeof fetch

    const result = await runGatewayCli({ args: ['chat-balance'], environment, fetchImpl })

    expect(result).toEqual({
      exitCode: 0,
      output: { balance: 1.25, balance_micro_usd: 1_250_000 },
    })
    expect(JSON.stringify(result)).not.toContain('private-user')
  })

  it('reads Workspace Chat settings without returning scope identity', async () => {
    const fetchImpl = vi.fn(async (url: string | URL | Request) => {
      expect(String(url)).toBe(
        'http://127.0.0.1:3000/api/chat/settings?workspace_id=workspace%3Aproduction',
      )
      return Response.json({
        chat_memory: {
          cross_room_recall: false,
          enabled: true,
          max_context_messages: 8,
          max_stored_messages_per_room: 80,
          persisted_room_history: true,
        },
        object: 'chat.runtime_settings',
        scope: { can_write: false, id: 'private-workspace', role: 'member', type: 'workspace' },
        server_tools: {
          data: [
            { enabled: false, execution_mode: null, id: 'openrouter:web_search', status: 'unavailable', supports_streaming: false, unavailable_reason: 'search_provider_not_configured' },
            { enabled: true, execution_mode: 'pre_dispatch_context', id: 'openrouter:web_fetch', status: 'available', supports_streaming: true, unavailable_reason: null },
            { enabled: false, execution_mode: null, id: 'openrouter:image_generation', status: 'unavailable', supports_streaming: false, unavailable_reason: 'image_generation_adapter_not_certified' },
            { enabled: false, execution_mode: 'pre_dispatch_context', id: 'openrouter:datetime', status: 'available', supports_streaming: true, unavailable_reason: null },
            { enabled: false, execution_mode: null, id: 'openrouter:fusion', status: 'unavailable', supports_streaming: false, unavailable_reason: 'fusion_models_not_configured' },
            { enabled: false, execution_mode: null, id: 'openrouter:advisor', status: 'unavailable', supports_streaming: false, unavailable_reason: 'advisor_model_not_configured' },
            { enabled: false, execution_mode: null, id: 'openrouter:subagent', status: 'unavailable', supports_streaming: false, unavailable_reason: 'subagent_model_not_configured' },
            { enabled: false, execution_mode: null, id: 'openrouter:shell', status: 'unavailable', supports_streaming: false, unavailable_reason: 'sandbox_runtime_not_implemented' },
          ],
          object: 'chat.server_tool_setting_list',
        },
      })
    }) as unknown as typeof fetch

    const result = await runGatewayCli({
      args: ['chat-settings', '--workspace-id', 'workspace:production'],
      environment,
      fetchImpl,
    })

    expect(result.exitCode).toBe(0)
    expect(JSON.stringify(result)).not.toContain('private-workspace')
  })

  it('reads the exact public routing reason catalog', async () => {
    const fetchImpl = vi.fn(async (url: string | URL | Request) => {
      expect(String(url)).toBe('http://127.0.0.1:3000/api/routing/filter-reasons')
      return Response.json({
        data: routeFilterReasonCatalog,
        object: 'list',
        response_headers: routeDiagnosticHeaders,
      })
    }) as unknown as typeof fetch

    const result = await runGatewayCli({ args: ['routing-filter-reasons'], environment, fetchImpl })

    expect(result).toEqual({
      exitCode: 0,
      output: { data: routeFilterReasonCatalog, object: 'list', response_headers: routeDiagnosticHeaders },
    })
  })

  it('rejects unsafe Chat settings arguments before I/O', async () => {
    const fetchImpl = vi.fn() as unknown as typeof fetch
    const result = await runGatewayCli({
      args: ['chat-settings', '--workspace-id', '../private'],
      environment,
      fetchImpl,
    })
    expect(result).toEqual({ exitCode: 1, output: { error: { code: 'invalid_arguments' } } })
    expect(fetchImpl).not.toHaveBeenCalled()
  })
})
