import { describe, expect, it, vi } from 'vitest'

import { runGatewayCli } from '../../scripts/ai-gateway-cli'

const apiKey = 'private-keys-cli-key-never-print'
const environment = {
  AI_GATEWAY_API_KEY: apiKey,
  AI_GATEWAY_BASE_URL: 'http://127.0.0.1:3000/v1',
}

const upstreamKey = {
  hash: 'key_hash_123',
  name: 'Production key',
  status: 'active',
  disabled: false,
  expires_at: null,
  created_at: '2026-09-24T12:00:00.000Z',
  updated_at: '2026-09-24T12:30:00.000Z',
  workspace_id: 'workspace_123',
  is_management_key: true,
}

const safeKey = {
  hash: upstreamKey.hash,
  name: upstreamKey.name,
  status: upstreamKey.status,
  disabled: upstreamKey.disabled,
  expires_at: upstreamKey.expires_at,
  is_management_key: upstreamKey.is_management_key,
}

describe('gateway CLI keys command', () => {
  it.each([
    { args: ['keys'], limit: 20 },
    { args: ['keys', '--limit', '7'], limit: 7 },
  ])(
    'requests a bounded first page for $args',
    async ({ args, limit }) => {
      const fetchImpl = vi.fn(
        async (url: string | URL | Request, init?: RequestInit) => {
          expect(String(url)).toBe(
            `http://127.0.0.1:3000/v1/keys?limit=${limit}&offset=0`,
          )
          expect(init?.method).toBeUndefined()
          expect(init?.headers).toEqual({
            authorization: `Bearer ${apiKey}`,
          })
          expect(init?.redirect).toBe('error')
          expect(init?.signal).toBeInstanceOf(AbortSignal)
          expect(init?.signal?.aborted).toBe(false)
          return Response.json({
            object: 'list',
            data: [upstreamKey],
            has_more: false,
            limit,
            offset: 0,
            total: 1,
          })
        },
      ) as unknown as typeof fetch

      const result = await runGatewayCli({ args, environment, fetchImpl })

      expect(fetchImpl).toHaveBeenCalledOnce()
      expect(result).toEqual({
        exitCode: 0,
        output: {
          object: 'list',
          data: [safeKey],
          has_more: false,
          limit,
          offset: 0,
          total: 1,
        },
      })
      expect(JSON.stringify(result)).not.toContain(apiKey)
    },
  )

  it('returns only the safe key projection', async () => {
    const fetchImpl = vi.fn(async () =>
      Response.json({
        object: 'list',
        data: [
          {
            ...upstreamKey,
            key: 'sk-agw-upstream-private-key',
            plaintextKey: 'sk-agw-upstream-private-camel',
            plaintext_key: 'sk-agw-upstream-private-snake',
            key_prefix: 'sk-agw-private-prefix',
            key_last4: '9876',
            creator_user_id: 'private-user-id',
            arbitrary_private_field: 'private-extra-value',
          },
        ],
        has_more: false,
        limit: 20,
        offset: 0,
        total: 1,
        private_metadata: 'private-list-metadata',
      }),
    ) as unknown as typeof fetch

    const result = await runGatewayCli({
      args: ['keys'],
      environment,
      fetchImpl,
    })

    expect(result).toEqual({
      exitCode: 0,
      output: {
        object: 'list',
        data: [safeKey],
        has_more: false,
        limit: 20,
        offset: 0,
        total: 1,
      },
    })
    expect(JSON.stringify(result)).not.toMatch(
      /sk-agw-upstream|9876|private-user-id|private-extra-value|private-list-metadata|private-keys-cli-key/,
    )
  })

  it('uses a fixed HTTP failure without reading or reflecting the upstream body', async () => {
    const text = vi.fn(async () => 'upstream-private-key-body')
    const fetchImpl = vi.fn(
      async () => ({ ok: false, status: 503, text }),
    ) as unknown as typeof fetch

    const result = await runGatewayCli({
      args: ['keys'],
      environment,
      fetchImpl,
    })

    expect(result).toEqual({
      exitCode: 1,
      output: { error: { code: 'gateway_response_error', status: 503 } },
    })
    expect(text).not.toHaveBeenCalled()
    expect(JSON.stringify(result)).not.toMatch(
      /upstream-private-key-body|private-keys-cli-key/,
    )
  })

  it.each([
    ['invalid JSON', 'not-json'],
    [
      'malformed key payload',
      JSON.stringify({
        object: 'list',
        data: [{ plaintextKey: 'response-private-key' }],
        has_more: false,
        limit: 20,
        offset: 0,
        total: 1,
      }),
    ],
  ])('uses a fixed invalid-response failure for %s', async (_label, body) => {
    const fetchImpl = vi.fn(async () => new Response(body)) as unknown as typeof fetch

    const result = await runGatewayCli({
      args: ['keys'],
      environment,
      fetchImpl,
    })

    expect(result).toEqual({
      exitCode: 1,
      output: { error: { code: 'invalid_gateway_response' } },
    })
    expect(JSON.stringify(result)).not.toMatch(
      /not-json|response-private-key|private-keys-cli-key/,
    )
  })

  it.each([
    { args: ['keys', '--limit'] },
    { args: ['keys', '--limit', '0'] },
    { args: ['keys', '--limit', '101'] },
    { args: ['keys', '--limit', '1.5'] },
    { args: ['keys', '--offset', '1'] },
    { args: ['keys', '--limit', '2', 'extra'] },
  ])('rejects invalid arguments without making a request: $args', async ({ args }) => {
    const fetchImpl = vi.fn() as unknown as typeof fetch

    const result = await runGatewayCli({ args, environment, fetchImpl })

    expect(result).toEqual({
      exitCode: 1,
      output: {
        error: { code: 'invalid_arguments' },
      },
    })
    expect(fetchImpl).not.toHaveBeenCalled()
    expect(JSON.stringify(result)).not.toContain(apiKey)
  })
})
