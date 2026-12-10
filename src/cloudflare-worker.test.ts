import { beforeEach, describe, expect, it, vi } from 'vitest'
const mocks = vi.hoisted(() => ({
  fetch: vi.fn(), database: vi.fn(), background: vi.fn(), secretStore: vi.fn(),
}))
vi.mock('@tanstack/react-start/server-entry', () => ({ default: { fetch: mocks.fetch } }))
vi.mock('./db', () => ({
  runWithRequestDatabase: mocks.database,
}))
vi.mock('./lib/background-tasks.server', () => ({
  runWithBackgroundTasks: mocks.background,
}))
vi.mock('#/lib/provider-channel-cloudflare-secret-store.server', () => ({
  createCloudflareProviderChannelSecretStoreReader: mocks.secretStore,
}))
vi.mock('#/lib/provider-channel-secret-store-context.server', () => ({
  runWithProviderChannelSecretStoreReader: (_reader: unknown, next: () => Promise<Response>) => next(),
}))
import worker from './cloudflare-worker'

beforeEach(() => {
  vi.clearAllMocks()
  mocks.database.mockImplementation((_url: string, next: () => Promise<Response>) => next())
  mocks.background.mockImplementation((_context: unknown, next: () => Promise<Response>) => next())
  mocks.fetch.mockImplementation(async () => new Response('fixture', { headers: { 'content-type': 'text/html' } }))
})

describe('deployed Worker security boundary', () => {
  const env = { HYPERDRIVE: { connectionString: 'fixture-only' }, BETTER_AUTH_URL: 'https://wheelrouter.com' }
  const context = { waitUntil: vi.fn() }
  it('redirects HTTP without creating a database/secret-store context', async () => {
    const response = await worker.fetch(new Request('http://wheelrouter.com/login'), env, context)
    expect(response.status).toBe(308)
    expect(mocks.database).not.toHaveBeenCalled()
    expect(mocks.secretStore).not.toHaveBeenCalled()
    expect(mocks.fetch).not.toHaveBeenCalled()
  })
  it('secures the actual authenticated route response without losing the body', async () => {
    const response = await worker.fetch(new Request('https://wheelrouter.com/dashboard'), env, context)
    expect(await response.text()).toBe('fixture')
    expect(response.headers.get('cache-control')).toBe('private, no-store')
    expect(response.headers.get('content-security-policy')).toContain("frame-ancestors 'none'")
    expect(mocks.database).toHaveBeenCalledOnce()
  })
})
