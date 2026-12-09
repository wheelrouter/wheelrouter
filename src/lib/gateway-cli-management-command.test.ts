import { describe, expect, it, vi } from 'vitest'

import { runGatewayCli } from '../../scripts/ai-gateway-cli'

const apiKey = 'private-management-cli-key-never-print'
const environment = {
  AI_GATEWAY_API_KEY: apiKey,
  AI_GATEWAY_BASE_URL: 'http://127.0.0.1:3000/v1',
}

describe('gateway CLI management read commands', () => {
  it('reads a bounded Workspace page from the API root', async () => {
    const fetchImpl = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      expect(String(url)).toBe('http://127.0.0.1:3000/api/v1/workspaces?limit=5&offset=10')
      expect(init?.headers).toEqual({ authorization: `Bearer ${apiKey}` })
      return Response.json({
        data: [{
          created_at: '2026-09-24T23:55:00.000Z',
          default_image_model: null,
          default_provider_sort: 'price',
          default_text_model: 'openai/gpt-5',
          description: 'Production inference',
          id: 'workspace_01',
          member_email: 'private@example.com',
          name: 'Production',
          slug: 'production',
          updated_at: null,
        }],
        has_more: false,
        limit: 5,
        offset: 10,
        total_count: 11,
      })
    }) as unknown as typeof fetch

    const result = await runGatewayCli({
      args: ['workspaces', '--limit', '5', '--offset', '10'],
      environment,
      fetchImpl,
    })

    expect(result.exitCode).toBe(0)
    expect(JSON.stringify(result)).not.toMatch(/private-management-cli-key|private@example.com|member_email/)
  })

  it('reads safe Provider Channel operational state from the API root', async () => {
    const fetchImpl = vi.fn(async (url: string | URL | Request) => {
      expect(String(url)).toBe('http://127.0.0.1:3000/api/v1/provider-channels')
      return Response.json({
        data: [{
          base_url: 'https://private-upstream.example/v1',
          created_at: '2026-09-24T00:00:00.000Z',
          credential_reference: 'secret/provider/openai',
          data_policy: 'zero-data-retention',
          failure_count: 0,
          features: { streaming: true, structured_outputs: true, tools: true },
          id: 'channel_openai_primary',
          key_configured: true,
          last_error_code: null,
          last_healthy_at: null,
          name: 'OpenAI primary',
          next_recovery_probe_at: null,
          priority: 10,
          provider: 'openai',
          recovery_probe_due: false,
          regions: ['us-east'],
          routing_group: 'default',
          status: 'enabled',
          supported_models: ['openai/gpt-5'],
          updated_at: '2026-09-24T00:00:30.000Z',
          weight: 100,
        }],
        object: 'list',
      })
    }) as unknown as typeof fetch

    const result = await runGatewayCli({
      args: ['provider-channels'],
      environment,
      fetchImpl,
    })

    expect(result.exitCode).toBe(0)
    expect(JSON.stringify(result)).not.toMatch(/private-upstream|credential_reference|private-management-cli-key/)
  })

  it('reads Guardrail summaries without returning rule internals', async () => {
    const fetchImpl = vi.fn(async (url: string | URL | Request) => {
      expect(String(url)).toBe(
        'http://127.0.0.1:3000/guardrails?limit=5&offset=0&workspace_id=workspace_01',
      )
      return Response.json({
        data: [{
          allowed_models: ['openai/gpt-5'],
          allowed_providers: ['openai'],
          content_filter_builtins: [],
          content_filters: [{ action: 'block', pattern: 'private-pattern' }],
          created_at: '2026-09-25T00:00:00.000Z',
          enforce_zdr_anthropic: false,
          enforce_zdr_google: false,
          enforce_zdr_openai: true,
          enforce_zdr_other: false,
          enforce_zdr_xai: false,
          id: 'guardrail_01',
          ignored_models: null,
          ignored_providers: null,
          limit_usd: 25,
          name: 'Production defaults',
          reset_interval: 'monthly',
          updated_at: null,
          workspace_id: 'workspace_01',
        }],
        has_more: false,
        limit: 5,
        offset: 0,
        total_count: 1,
      })
    }) as unknown as typeof fetch

    const result = await runGatewayCli({
      args: ['guardrails', '--limit', '5', '--workspace-id', 'workspace_01'],
      environment,
      fetchImpl,
    })

    expect(result.exitCode).toBe(0)
    expect(result.output).toEqual(expect.objectContaining({
      data: [expect.objectContaining({
        enforces_zdr: true,
        id: 'guardrail_01',
        policy_counts: expect.objectContaining({ content_filters: 1 }),
      })],
      object: 'list',
    }))
    expect(JSON.stringify(result)).not.toMatch(/private-pattern|workspace_id|private-management-cli-key/)
  })

  it.each([
    ['workspaces', '--limit', '0'],
    ['provider-channels', '--extra'],
    ['guardrails', '--workspace-id', 'invalid workspace'],
  ])('rejects invalid arguments before I/O', async (...args) => {
    const fetchImpl = vi.fn() as unknown as typeof fetch
    const result = await runGatewayCli({ args, environment, fetchImpl })

    expect(result).toEqual({
      exitCode: 1,
      output: { error: { code: 'invalid_arguments' } },
    })
    expect(fetchImpl).not.toHaveBeenCalled()
  })
})
