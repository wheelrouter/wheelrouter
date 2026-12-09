import { afterEach, describe, expect, it, vi } from 'vitest'
import { buildProviderRuntimeReadiness } from './personal-onboarding-readiness.server'
import { createProviderRuntimePreflight } from './provider-runtime-preflight.server'

afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals() })

const configuration = {
  SUB2API_ENABLED: 'true',
  SUB2API_PROVIDERS: 'openai',
  SUB2API_BASE_URL: 'http://127.0.0.1:8088/v1',
  SUB2API_OPENAI_API_KEY: 'sub2api-test-group-key',
}
function configure(overrides: Record<string, string | undefined> = {}) {
  for (const [key, value] of Object.entries({ ...configuration, ...overrides })) vi.stubEnv(key, value)
}

describe('sub2api platform readiness', () => {
  it('recognizes configured core credentials without a direct vendor key', () => {
    expect(buildProviderRuntimeReadiness(configuration).configured_providers).toEqual(['openai'])
  })
  it('does not advertise an invalid selected core using an unrelated direct key', () => {
    expect(buildProviderRuntimeReadiness({ ...configuration, SUB2API_BASE_URL: 'https://example.com/v1?key=secret', OPENAI_API_KEY: 'valid-direct-key' }).configured_providers).toEqual([])
  })
  it('keeps other vendors and disabled mode on the existing configuration', () => {
    expect(buildProviderRuntimeReadiness({ ...configuration, SUB2API_ENABLED: 'false', ANTHROPIC_API_KEY: 'direct-anthropic-key' }).configured_providers).toEqual(['anthropic'])
  })
  it('probes the selected core with its group credential and rejects redirects', async () => {
    configure()
    vi.stubEnv('OPENAI_API_KEY', 'never-send-direct-key')
    const fetchMock = vi.fn(async () => Response.json({ data: [] }))
    vi.stubGlobal('fetch', fetchMock)
    const result = await createProviderRuntimePreflight({ provider: 'openai' })
    expect(fetchMock).toHaveBeenCalledWith('http://127.0.0.1:8088/v1/models', expect.objectContaining({ headers: { authorization: 'Bearer sub2api-test-group-key' }, redirect: 'error' }))
    expect(result.providers[0]).toMatchObject({ configured: true, status: 'ready', base_url_origin: 'http://127.0.0.1:8088' })
    expect(JSON.stringify(result)).not.toContain('sub2api-test-group-key')
  })
  it('does not contact any upstream if selected core configuration is broken', async () => {
    configure({ SUB2API_BASE_URL: 'http://untrusted.example/v1' })
    vi.stubEnv('OPENAI_API_KEY', 'valid-direct-key')
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    const result = await createProviderRuntimePreflight({ provider: 'openai' })
    expect(result.providers[0]).toMatchObject({ status: 'provider_not_configured', configured: false })
    expect(fetchMock).not.toHaveBeenCalled()
  })
  it('keeps a user BYOK route eligible without sending that key to the core', async () => {
    configure({ SUB2API_OPENAI_API_KEY: undefined, SUB2API_API_KEY: undefined })
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    const result = await createProviderRuntimePreflight({ provider: 'openai', configuredByokProviders: ['openai'] })
    expect(result.providers[0]).toMatchObject({ status: 'checking_skipped', configured: true, reachable: false })
    expect(fetchMock).not.toHaveBeenCalled()
  })
  it('does not expose errors returned by the core in user-facing diagnostics', async () => {
    configure()
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ error: { message: 'private-upstream-secret' } }, { status: 401 })))
    const result = await createProviderRuntimePreflight({ provider: 'openai' })
    expect(result.providers[0].status).toBe('upstream_auth_failed')
    expect(JSON.stringify(result)).not.toContain('private-upstream-secret')
  })
})
