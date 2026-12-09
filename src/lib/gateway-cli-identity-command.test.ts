import { describe, expect, it, vi } from 'vitest'

import { runGatewayCli } from '../../scripts/ai-gateway-cli'

const environment = {
  AI_GATEWAY_API_KEY: 'private-identity-cli-key-never-print',
  AI_GATEWAY_BASE_URL: 'http://127.0.0.1:3000/v1',
}

describe('gateway CLI safe identity and credential inventory commands', () => {
  it('reads safe Workspace configuration without creator or key identities', async () => {
    const fetchImpl = vi.fn(async (url: string | URL | Request) => {
      expect(String(url)).toBe('http://127.0.0.1:3000/workspaces/production')
      return Response.json({
        data: {
          created_at: '2026-09-25T01:00:00.000Z',
          created_by: 'private-user',
          default_image_model: null,
          default_provider_sort: 'latency',
          default_text_model: 'openai/gpt-5',
          description: 'Production inference',
          id: 'workspace_1',
          io_logging_api_key_ids: [42],
          io_logging_sampling_rate: 0.25,
          is_data_discount_logging_enabled: false,
          is_observability_broadcast_enabled: true,
          is_observability_io_logging_enabled: true,
          name: 'Production',
          slug: 'production',
          updated_at: null,
        },
      })
    }) as unknown as typeof fetch

    const result = await runGatewayCli({
      args: ['workspace', '--workspace', 'production'],
      environment,
      fetchImpl,
    })

    expect(result.exitCode).toBe(0)
    expect(result.output).toEqual({
      data: expect.objectContaining({ id: 'workspace_1', slug: 'production' }),
    })
    expect(JSON.stringify(result)).not.toMatch(/private-user|io_logging_api_key_ids/)
  })

  it('summarizes organization roles without PII', async () => {
    const fetchImpl = vi.fn(async (url: string | URL | Request) => {
      expect(String(url)).toBe('http://127.0.0.1:3000/organization/members?limit=2&offset=0')
      return Response.json({
        data: [
          { email: 'private-admin@example.com', first_name: 'Private', id: 'user_1', last_name: 'Admin', role: 'org:admin' },
          { email: 'private-member@example.com', first_name: null, id: 'user_2', last_name: null, role: 'org:member' },
        ],
        has_more: false,
        limit: 2,
        offset: 0,
        total_count: 2,
      })
    }) as unknown as typeof fetch

    const result = await runGatewayCli({
      args: ['organization-members', '--limit', '2'],
      environment,
      fetchImpl,
    })

    expect(result).toEqual({
      exitCode: 0,
      output: {
        has_more: false,
        limit: 2,
        offset: 0,
        role_counts: { 'org:admin': 1, 'org:member': 1 },
        total_count: 2,
      },
    })
    expect(JSON.stringify(result)).not.toMatch(/private-admin|private-member|user_[12]/)
  })

  it('lists BYOK routing state without credential identity or material', async () => {
    const fetchImpl = vi.fn(async (url: string | URL | Request) => {
      expect(String(url)).toBe(
        'http://127.0.0.1:3000/byok?limit=1&offset=0&provider=openai&workspace_id=production',
      )
      return Response.json({
        data: [{
          allowed_api_key_hashes: ['hash_1'],
          allowed_models: ['openai/gpt-5'],
          allowed_user_ids: null,
          created_at: '2026-09-25T01:00:00.000Z',
          disabled: false,
          id: 'private-credential-id',
          is_fallback: true,
          label: 'sk-private',
          name: 'private credential',
          provider: 'openai',
          sort_order: 10,
          workspace_id: 'private-workspace',
        }],
        has_more: false,
        limit: 1,
        offset: 0,
        total_count: 1,
      })
    }) as unknown as typeof fetch

    const result = await runGatewayCli({
      args: ['byok', '--workspace-id', 'production', '--provider', 'openai', '--limit', '1'],
      environment,
      fetchImpl,
    })

    expect(result.exitCode).toBe(0)
    expect(result.output).toEqual(expect.objectContaining({
      data: [expect.objectContaining({ provider: 'openai', allowed_models_count: 1 })],
      object: 'byok_credential_list',
    }))
    expect(JSON.stringify(result)).not.toMatch(
      /private-credential-id|sk-private|private credential|private-workspace|openai\/gpt-5|hash_1/,
    )
  })

  it.each([
    ['workspace', '--workspace', '../private'],
    ['organization-members', '--limit', '0'],
    ['byok', '--provider', '../private'],
  ])('rejects unsafe inventory arguments before I/O', async (...args) => {
    const fetchImpl = vi.fn() as unknown as typeof fetch
    const result = await runGatewayCli({ args, environment, fetchImpl })

    expect(result).toEqual({
      exitCode: 1,
      output: { error: { code: 'invalid_arguments' } },
    })
    expect(fetchImpl).not.toHaveBeenCalled()
  })
})
