import { describe, expect, it, vi } from 'vitest'

import { runGatewayCli } from '../../scripts/ai-gateway-cli'

const environment = {
  AI_GATEWAY_API_KEY: 'private-control-cli-key-never-print',
  AI_GATEWAY_BASE_URL: 'http://127.0.0.1:3000/v1',
}

describe('gateway CLI safe control-plane detail commands', () => {
  it('reads one Preset version without prompt or configuration content', async () => {
    const fetchImpl = vi.fn(async (url: string | URL | Request) => {
      expect(String(url)).toBe(
        'http://127.0.0.1:3000/presets/support-assistant/versions/2',
      )
      return Response.json({
        data: {
          config: { temperature: 0.5 },
          created_at: '2026-09-25T01:00:00.000Z',
          creator_id: 'private-user',
          id: 'version_2',
          preset_id: 'private-preset',
          system_prompt: 'private prompt',
          updated_at: '2026-09-25T01:01:00.000Z',
          version: 2,
        },
      })
    }) as unknown as typeof fetch

    const result = await runGatewayCli({
      args: ['preset-version', '--version', '2', '--slug', 'support-assistant'],
      environment,
      fetchImpl,
    })

    expect(result).toEqual({
      exitCode: 0,
      output: {
        data: {
          created_at: '2026-09-25T01:00:00.000Z',
          id: 'version_2',
          updated_at: '2026-09-25T01:01:00.000Z',
          version: 2,
        },
      },
    })
    expect(JSON.stringify(result)).not.toMatch(/private prompt|private-user|private-preset|temperature/)
  })

  it('reads safe Workspace budget limits without Workspace identity', async () => {
    const fetchImpl = vi.fn(async (url: string | URL | Request) => {
      expect(String(url)).toBe('http://127.0.0.1:3000/workspaces/production/budgets')
      return Response.json({
        capability: {
          dashboard_entrypoint: '/dashboard#workspace-budget',
          enforced_intervals: ['daily', 'monthly'],
          object: 'workspace_budget_capability',
          openrouter_reference: { url: 'https://private.example' },
          supported_intervals: ['daily', 'weekly', 'monthly', 'lifetime'],
        },
        data: [{
          created_at: '2026-09-25T01:00:00.000Z',
          id: 'budget_1',
          limit_usd: 25.5,
          reset_interval: 'monthly',
          updated_at: '2026-09-25T01:01:00.000Z',
          workspace_id: 'private-workspace',
        }],
      })
    }) as unknown as typeof fetch

    const result = await runGatewayCli({
      args: ['workspace-budgets', '--workspace', 'production'],
      environment,
      fetchImpl,
    })

    expect(result.exitCode).toBe(0)
    expect(result.output).toEqual(expect.objectContaining({
      data: [expect.objectContaining({ limit_usd: 25.5, reset_interval: 'monthly' })],
    }))
    expect(JSON.stringify(result)).not.toMatch(/private-workspace|private\.example|dashboard_entrypoint/)
  })

  it('reads one Guardrail without returning policy contents', async () => {
    const id = '123e4567-e89b-42d3-a456-426614174000'
    const fetchImpl = vi.fn(async (url: string | URL | Request) => {
      expect(String(url)).toBe(`http://127.0.0.1:3000/guardrails/${id}`)
      return Response.json({
        data: {
          allowed_models: ['openai/gpt-private'],
          allowed_providers: ['private-provider'],
          content_filter_builtins: [{ action: 'block', slug: 'email' }],
          content_filters: [{ action: 'block', pattern: 'private-pattern' }],
          created_at: '2026-09-25T01:00:00.000Z',
          description: 'private-description',
          enforce_zdr_anthropic: false,
          enforce_zdr_google: false,
          enforce_zdr_openai: true,
          enforce_zdr_other: null,
          enforce_zdr_xai: false,
          id,
          ignored_models: null,
          ignored_providers: [],
          limit_usd: 25,
          name: 'Production defaults',
          reset_interval: 'monthly',
          updated_at: null,
          workspace_id: 'private-workspace',
        },
      })
    }) as unknown as typeof fetch

    const result = await runGatewayCli({
      args: ['guardrail', '--id', id],
      environment,
      fetchImpl,
    })

    expect(result.exitCode).toBe(0)
    expect(result.output).toEqual(expect.objectContaining({
      data: expect.objectContaining({
        id,
        policy_counts: expect.objectContaining({
          allowed_models: 1,
          content_filters: 1,
        }),
      }),
    }))
    expect(JSON.stringify(result)).not.toMatch(
      /gpt-private|private-provider|private-pattern|private-description|private-workspace/,
    )
  })

  it('summarizes Workspace member roles without member identities', async () => {
    const fetchImpl = vi.fn(async (url: string | URL | Request) => {
      expect(String(url)).toBe('http://127.0.0.1:3000/workspaces/production/members')
      return Response.json({
        data: [
          { role: 'owner', user_id: 'private-owner', workspace_id: 'private-workspace' },
          { role: 'member', user_id: 'private-member', workspace_id: 'private-workspace' },
        ],
        has_more: false,
        limit: 2,
        offset: 0,
        total_count: 2,
      })
    }) as unknown as typeof fetch

    const result = await runGatewayCli({
      args: ['workspace-members', '--workspace', 'production'],
      environment,
      fetchImpl,
    })

    expect(result).toEqual({
      exitCode: 0,
      output: {
        has_more: false,
        limit: 2,
        offset: 0,
        role_counts: { admin: 0, member: 1, owner: 1, viewer: 0 },
        total_count: 2,
      },
    })
    expect(JSON.stringify(result)).not.toMatch(/private-owner|private-member|private-workspace/)
  })

  it.each([
    ['guardrail-key-assignments', 'keys'],
    ['guardrail-member-assignments', 'members'],
  ] as const)('summarizes %s without assignment identities', async (command, kind) => {
    const id = '123e4567-e89b-42d3-a456-426614174000'
    const data = kind === 'keys'
      ? [{
          assigned_by: 'private-operator',
          created_at: '2026-09-25T01:00:00.000Z',
          guardrail_id: id,
          id: '223e4567-e89b-42d3-a456-426614174001',
          key_hash: 'a'.repeat(64),
          key_label: 'private-key-label',
          key_name: 'private-key-name',
        }]
      : [{
          assigned_by: 'private-operator',
          created_at: '2026-09-25T01:00:00.000Z',
          guardrail_id: id,
          id: '223e4567-e89b-42d3-a456-426614174001',
          organization_id: 'private-organization',
          user_id: 'private-member',
        }]
    const fetchImpl = vi.fn(async (url: string | URL | Request) => {
      expect(String(url)).toBe(
        `http://127.0.0.1:3000/guardrails/${id}/assignments/${kind}?limit=1&offset=0`,
      )
      return Response.json({ data, has_more: true, limit: 1, offset: 0, total_count: 2 })
    }) as unknown as typeof fetch

    const result = await runGatewayCli({
      args: [command, '--id', id],
      environment,
      fetchImpl,
    })

    expect(result).toEqual({
      exitCode: 0,
      output: {
        has_more: true,
        object: kind === 'keys'
          ? 'guardrail_key_assignment_summary'
          : 'guardrail_member_assignment_summary',
        total_count: 2,
      },
    })
    expect(JSON.stringify(result)).not.toMatch(
      /private-operator|private-key-label|private-key-name|private-organization|private-member/,
    )
  })

  it.each([
    ['preset-version', '--slug', '../private', '--version', '1'],
    ['workspace-budgets', '--workspace', '../private'],
    ['workspace-members', '--workspace', '../private'],
    ['guardrail', '--id', 'not-a-uuid'],
    ['guardrail-key-assignments', '--id', 'not-a-uuid'],
    ['guardrail-member-assignments', '--id', 'not-a-uuid'],
  ])('rejects invalid detail arguments before I/O', async (...args) => {
    const fetchImpl = vi.fn() as unknown as typeof fetch
    const result = await runGatewayCli({ args, environment, fetchImpl })

    expect(result).toEqual({
      exitCode: 1,
      output: { error: { code: 'invalid_arguments' } },
    })
    expect(fetchImpl).not.toHaveBeenCalled()
  })
})
