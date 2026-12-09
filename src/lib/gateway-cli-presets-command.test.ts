import { describe, expect, it, vi } from 'vitest'

import { runGatewayCli } from '../../scripts/ai-gateway-cli'

const environment = {
  AI_GATEWAY_API_KEY: 'private-preset-cli-key-never-print',
  AI_GATEWAY_BASE_URL: 'http://127.0.0.1:3000/v1',
}

const preset = {
  created_at: '2026-09-25T01:00:00.000Z',
  creator_user_id: 'private-user',
  description: 'Reusable support preset',
  designated_version_id: 'version-private',
  id: 'preset_1',
  name: 'Support assistant',
  slug: 'support-assistant',
  status: 'active',
  status_updated_at: null,
  updated_at: '2026-09-25T01:01:00.000Z',
  workspace_id: 'workspace-private',
}

describe('gateway CLI Preset read commands', () => {
  it('lists bounded safe Preset metadata', async () => {
    const fetchImpl = vi.fn(async (url: string | URL | Request) => {
      expect(String(url)).toBe(
        'http://127.0.0.1:3000/presets?limit=5&offset=0&status=active&q=support',
      )
      return Response.json({ data: [preset], total_count: 1 })
    }) as unknown as typeof fetch

    const result = await runGatewayCli({
      args: ['presets', '--limit', '5', '--status', 'active', '--query', 'support'],
      environment,
      fetchImpl,
    })

    expect(result.exitCode).toBe(0)
    expect(result.output).toEqual({
      data: [expect.objectContaining({ id: 'preset_1', slug: 'support-assistant', status: 'active' })],
      total_count: 1,
    })
    expect(JSON.stringify(result)).not.toMatch(/private-user|workspace-private|version-private/)
  })

  it('reads one Preset without prompt or config content', async () => {
    const fetchMock = vi.fn<
      (url: string | URL | Request) => Promise<Response>
    >(async () => {
      return Response.json({
        data: {
          ...preset,
          designated_version: {
            config: { temperature: 0.5 },
            created_at: '2026-09-25T01:00:00.000Z',
            creator_id: 'private-user',
            system_prompt: 'private prompt',
            updated_at: '2026-09-25T01:01:00.000Z',
            version: 2,
          },
        },
      })
    })
    const fetchImpl = fetchMock as unknown as typeof fetch

    const result = await runGatewayCli({
      args: ['preset', '--slug', 'support-assistant'],
      environment,
      fetchImpl,
    })

    expect(String(fetchMock.mock.calls[0]?.[0])).toBe(
      'http://127.0.0.1:3000/presets/support-assistant',
    )
    expect(result.exitCode).toBe(0)
    expect(result.output).toEqual({
      data: expect.objectContaining({
        designated_version: expect.objectContaining({ version: 2 }),
        slug: 'support-assistant',
      }),
    })
    expect(JSON.stringify(result)).not.toMatch(/private prompt|private-user|workspace-private|temperature/)
  })

  it('lists bounded Preset version metadata', async () => {
    const fetchImpl = vi.fn(async (url: string | URL | Request) => {
      expect(String(url)).toBe(
        'http://127.0.0.1:3000/presets/support-assistant/versions?limit=10&offset=0',
      )
      return Response.json({
        data: [{
          config: { temperature: 0.5 },
          created_at: '2026-09-25T01:00:00.000Z',
          creator_id: 'private-user',
          id: 'version_1',
          preset_id: 'preset_1',
          system_prompt: 'private prompt',
          updated_at: '2026-09-25T01:01:00.000Z',
          version: 1,
        }],
        total_count: 1,
      })
    }) as unknown as typeof fetch

    const result = await runGatewayCli({
      args: ['preset-versions', '--slug', 'support-assistant', '--limit', '10'],
      environment,
      fetchImpl,
    })

    expect(result.exitCode).toBe(0)
    expect(result.output).toEqual({
      data: [{
        created_at: '2026-09-25T01:00:00.000Z',
        id: 'version_1',
        updated_at: '2026-09-25T01:01:00.000Z',
        version: 1,
      }],
      limit: 10,
      offset: 0,
      total_count: 1,
    })
    expect(JSON.stringify(result)).not.toMatch(/private prompt|private-user|temperature|preset_1/)
  })

  it.each([
    ['presets', '--status', 'unknown'],
    ['preset', '--slug', '../private'],
    ['preset-versions', '--slug', 'support-assistant', '--limit', '0'],
  ])('rejects invalid arguments before I/O', async (...args) => {
    const fetchImpl = vi.fn() as unknown as typeof fetch
    const result = await runGatewayCli({ args, environment, fetchImpl })

    expect(result).toEqual({ exitCode: 1, output: { error: { code: 'invalid_arguments' } } })
    expect(fetchImpl).not.toHaveBeenCalled()
  })
})
