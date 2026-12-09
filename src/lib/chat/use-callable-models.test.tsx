// @vitest-environment jsdom
import { act, cleanup, renderHook, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { gatewayModels } from '#/lib/ai/models'
import { openRouterDiscoverySnapshot } from '#/lib/openrouter-discovery-catalog.snapshot'
import { useCallableModels } from '#/lib/chat/use-callable-models'

const session = vi.hoisted((): { data: { user: { id: string } } | null; isPending: boolean } => ({ data: { user: { id: 'user-1' } }, isPending: false }))
vi.mock('#/lib/auth-client', () => ({ authClient: { useSession: () => session } }))

beforeEach(() => { session.isPending = false; session.data = { user: { id: 'user-1' } } })
afterEach(() => { cleanup(); vi.unstubAllGlobals() })

const discoveryResponse = () => Response.json(openRouterDiscoverySnapshot)

describe('account callable model selection', () => {
  it('offers signed-out users a static preview and public discovery without account eligibility', async () => {
    session.data = null
    const fetchMock = vi.fn<typeof fetch>((url) =>
      Promise.resolve(String(url) === '/api/discovery/models'
        ? discoveryResponse()
        : new Response(null, { status: 404 })),
    )
    vi.stubGlobal('fetch', fetchMock)

    const { result } = renderHook(() => useCallableModels())

    expect(result.current.status).toBe('signed_out')
    expect(result.current.models.length).toBeGreaterThan(0)
    expect(result.current.models.every((model) => model.capabilities.input.includes('text') && model.capabilities.output.includes('text'))).toBe(true)
    await waitFor(() => expect(result.current.discoveryModels.length).toBeGreaterThan(400))
    expect(fetchMock).toHaveBeenCalledWith('/api/discovery/models', expect.objectContaining({ credentials: 'omit' }))
  })

  it('starts closed and exposes only authenticated text models with exact IDs', async () => {
    const dynamic = { ...gatewayModels[0], id: 'vendor/new-model:free', provider: 'openrouter' }
    const embedding = { ...gatewayModels[0], id: 'vendor/embedding', capabilities: { ...gatewayModels[0].capabilities, output: ['embeddings'] } }
    let respond!: (response: Response) => void
    const fetchMock = vi.fn<typeof fetch>((url) => String(url) === '/api/discovery/models'
      ? Promise.resolve(discoveryResponse())
      : new Promise<Response>((resolve) => { respond = resolve }))
    vi.stubGlobal('fetch', fetchMock)
    const { result } = renderHook(() => useCallableModels())
    expect(result.current.status).toBe('loading')
    expect(result.current.models).toEqual([])
    await act(async () => respond(Response.json({ data: [dynamic, embedding], source: 'session_byok' })))
    await waitFor(() => expect(result.current.status).toBe('ready'))
    expect(fetchMock).toHaveBeenCalledWith('/api/models/callable', expect.objectContaining({
      credentials: 'same-origin',
      cache: 'no-store',
    }))
    expect(result.current.models.map((model) => model.id)).toEqual(['vendor/new-model:free'])
  })

  it('scopes the catalog to the requested workspace and ignores an older response after switching', async () => {
    const workspaceA = { ...gatewayModels[0], id: 'vendor/workspace-a' }
    const workspaceB = { ...gatewayModels[0], id: 'vendor/workspace-b' }
    const responses = new Map<string, (response: Response) => void>()
    const fetchMock = vi.fn<typeof fetch>((url) => String(url) === '/api/discovery/models'
      ? Promise.resolve(discoveryResponse())
      : new Promise<Response>((resolve) => {
          responses.set(String(url), resolve)
        }))
    vi.stubGlobal('fetch', fetchMock)
    const { result, rerender } = renderHook(
      ({ workspaceId }) => useCallableModels(workspaceId),
      { initialProps: { workspaceId: 'workspace-a' } },
    )
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/models/callable?workspace_id=workspace-a',
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    )

    rerender({ workspaceId: 'workspace-b' })
    expect(result.current.status).toBe('loading')
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/models/callable?workspace_id=workspace-b',
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    )

    await act(async () =>
      responses.get('/api/models/callable?workspace_id=workspace-b')!(
        Response.json({ data: [workspaceB], source: 'session_byok' }),
      ),
    )
    await waitFor(() => expect(result.current.models.map((model) => model.id)).toEqual(['vendor/workspace-b']))
    await act(async () =>
      responses.get('/api/models/callable?workspace_id=workspace-a')!(
        Response.json({ data: [workspaceA], source: 'session_byok' }),
      ),
    )
    expect(result.current.models.map((model) => model.id)).toEqual(['vendor/workspace-b'])
  })

  it('clears revoked eligibility when returning to the page and accepts an empty catalog', async () => {
    const catalogResponses = [
      Response.json({ data: [gatewayModels[0]], source: 'local' }),
      Response.json({ data: [], source: 'local' }),
    ]
    const fetchMock = vi.fn<typeof fetch>((url) => String(url) === '/api/discovery/models'
      ? Promise.resolve(discoveryResponse())
      : Promise.resolve(catalogResponses.shift()!))
    vi.stubGlobal('fetch', fetchMock)
    const { result } = renderHook(() => useCallableModels())
    await waitFor(() => expect(result.current.models).toHaveLength(1))
    await act(async () => window.dispatchEvent(new Event('focus')))
    await waitFor(() => expect(result.current.models).toEqual([]))
    expect(result.current.status).toBe('ready')
  })

  it('closes selection while session identity is being rechecked', async () => {
    vi.stubGlobal('fetch', vi.fn<typeof fetch>((url) => Promise.resolve(
      String(url) === '/api/discovery/models'
        ? discoveryResponse()
        : Response.json({ data: [gatewayModels[0]], source: 'local' }),
    )))
    const { result, rerender } = renderHook(() => useCallableModels())
    await waitFor(() => expect(result.current.models).toHaveLength(1))
    session.isPending = true
    rerender()
    expect(result.current.status).toBe('loading')
    expect(result.current.models).toEqual([])
  })

  it.each([401, 403, 500])('clears eligibility on HTTP %s instead of falling back to static models', async (status) => {
    const catalogResponses = [
      Response.json({ data: [gatewayModels[0]], source: 'local' }),
      Response.json({}, { status }),
    ]
    const fetchMock = vi.fn<typeof fetch>((url) => String(url) === '/api/discovery/models'
      ? Promise.resolve(discoveryResponse())
      : Promise.resolve(catalogResponses.shift()!))
    vi.stubGlobal('fetch', fetchMock)
    const { result } = renderHook(() => useCallableModels())
    await waitFor(() => expect(result.current.models).toHaveLength(1))
    act(() => result.current.refresh())
    await waitFor(() => expect(result.current.status).toBe(status === 401 ? 'signed_out' : 'error'))
    expect(result.current.models).toEqual([])
  })
})
