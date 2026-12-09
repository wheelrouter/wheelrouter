// @vitest-environment jsdom
import { createElement } from 'react'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AUTO_ROUTER_MODEL, gatewayModels } from '#/lib/ai/models'
import {
  chatDashboardHandoffStorageKeyForScope,
  readStoredDashboardHandoff,
  Route as ChatRoute,
} from '#/routes/chat'
import { Route as PlaygroundRoute } from '#/routes/playground'

const fixtures = vi.hoisted(() => ({
  search: {
    model: 'vendor/dynamic:free',
    workspace_id: undefined as string | undefined,
  },
  t: (key: string) => key,
  navigate: vi.fn(),
  session: { data: { user: { id: 'user-1' } } as { user: { id: string } } | null, isPending: false },
}))
vi.mock('#/lib/auth-client', () => ({ authClient: { useSession: () => fixtures.session } }))
vi.mock('#/lib/usage', () => ({ getGenerationPlaygroundRecovery: vi.fn() }))
vi.mock('#/lib/i18n', () => ({ useI18n: () => ({ locale: 'en', t: fixtures.t }) }))
vi.mock('@tanstack/react-router', () => ({
  useNavigate: () => fixtures.navigate,
  useRouterState: <T,>({ select }: { select: (state: { location: { pathname: string } }) => T }) => select({ location: { pathname: '/chat' } }),
  createFileRoute: () => (options: object) => ({ options, useSearch: () => fixtures.search, useLoaderData: () => null }),
  Link: ({ children }: { children: React.ReactNode }) => createElement('a', {}, children),
}))

const dynamic = { ...gatewayModels[0], id: 'vendor/dynamic:free', name: 'Dynamic Model' }

beforeEach(() => {
  vi.stubGlobal('matchMedia', (media: string): MediaQueryList => ({
    matches: false, media, onchange: null,
    addListener: vi.fn(), removeListener: vi.fn(),
    addEventListener: vi.fn(), removeEventListener: vi.fn(), dispatchEvent: vi.fn(() => true),
  }))
  fixtures.navigate.mockReset()
  fixtures.session.data = { user: { id: 'user-1' } }
  fixtures.search.model = 'vendor/dynamic:free'
  fixtures.search.workspace_id = undefined
  const storage = new Map<string, string>()
  vi.stubGlobal('localStorage', { getItem: (key: string) => storage.get(key) ?? null, setItem: (key: string, value: string) => storage.set(key, value), removeItem: (key: string) => storage.delete(key) })
  Element.prototype.scrollIntoView = vi.fn()
})
afterEach(() => { cleanup(); vi.unstubAllGlobals() })

describe('Chat and Playground account model selection', () => {
  it('lets a signed-out Chat visitor choose a preview model while keeping dispatch blocked', () => {
    fixtures.session.data = null
    const fetchMock = vi.fn<typeof fetch>(async () => Response.json({ providers: [] }))
    vi.stubGlobal('fetch', fetchMock)

    const { container } = render(createElement(ChatRoute.options.component!))
    fireEvent.click(screen.getByRole('button', { name: 'Add Model' }))
    const options = container.querySelectorAll('[data-chat-model-picker-option]')
    expect(options.length).toBeGreaterThan(0)
    fireEvent.click(options[0]!)

    expect(container.querySelectorAll('[data-chat-selected-models] .chat-model-tab').length).toBeGreaterThan(0)
    expect(container.querySelector<HTMLButtonElement>('[data-chat-send]')?.disabled).toBe(true)
    expect(fetchMock.mock.calls.some(([url]) => String(url).startsWith('/api/models/callable'))).toBe(false)
  })

  it('rejects a Dashboard handoff whose embedded user or workspace does not match', () => {
    const key = chatDashboardHandoffStorageKeyForScope('user-1', 'workspace-a')
    window.localStorage.setItem(key, JSON.stringify({
      object: 'chat_dashboard_key_handoff', endpoint: '/v1/chat/completions',
      model: dynamic.id, prompt: 'secret prompt', user_id: 'user-2', workspace_id: 'workspace-a',
    }))

    expect(readStoredDashboardHandoff(key, 'user-1', 'workspace-a')).toBeNull()
  })

  it('shows unknown pricing for the server-provided Auto Router in Playground', async () => {
    fixtures.search.model = 'gateway/auto'
    vi.stubGlobal('fetch', vi.fn<typeof fetch>(async (url) => url === '/api/models/callable'
      ? Response.json({ data: [AUTO_ROUTER_MODEL], source: 'local' })
      : Response.json({})))
    const { container } = render(createElement(PlaygroundRoute.options.component!))
    await waitFor(() => expect(screen.queryByText('Auto Router')).not.toBeNull())
    expect(container.querySelector('.playground-model-meta')?.textContent).not.toContain('$0/M')
    expect(screen.getByText('playground.estimatedMaxCost').nextElementSibling?.textContent).toBe('playground.billingRecoveryUnknown')
  })

  it('does not block a BYOK request using upstream prices and an empty platform balance', async () => {
    window.localStorage.setItem('ai-gateway-chat-dashboard-key-handoff:v2:user-1:default', JSON.stringify({
      object: 'chat_dashboard_key_handoff', endpoint: '/v1/chat/completions', model: dynamic.id, prompt: 'hello', user_id: 'user-1', workspace_id: null,
    }))
    const fetchMock = vi.fn<typeof fetch>(async (url) => {
      if (url === '/api/models/callable') return Response.json({ data: [{ ...dynamic, billingMode: 'external_byok', pricing: { inputPerMillionUsd: 100, outputPerMillionUsd: 200 } }], source: 'session_byok' })
      if (url === '/api/chat/balance') return Response.json({ balance_micro_usd: 0, balance: 0 })
      if (url === '/api/chat/completions') return Response.json({}, { status: 503 })
      return Response.json({ providers: [] })
    })
    vi.stubGlobal('fetch', fetchMock)
    const { container } = render(createElement(ChatRoute.options.component!))
    await waitFor(() => expect(container.querySelector('[data-chat-selected-models]')?.textContent).toContain('Dynamic Model'))
    expect(container.querySelector('[data-model-selection-state="loading"]')).toBeNull()
    expect(container.querySelector('[data-chat-insufficient-balance]')).toBeNull()
    expect(container.querySelector('[data-chat-cost-estimate]')).toBeNull()
    fireEvent.click(container.querySelector('[data-chat-send]')!)
    await waitFor(() => expect(fetchMock.mock.calls.some(([url]) => url === '/api/chat/completions')).toBe(true))
  })

  it('preserves historical model columns when one selected model is no longer callable', async () => {
    window.localStorage.setItem('ai-gateway-chat-rooms:v2:user-1:default', JSON.stringify([{
      id: 'history', title: 'History', updatedAt: '2026-09-10T00:00:00Z',
      modelIds: [dynamic.id, 'vendor/revoked'],
      messages: [{ id: 'reply', role: 'assistant', modelId: 'vendor/revoked', content: 'Saved reply', createdAt: '2026-09-10T00:00:00Z', status: 'sent' }],
    }]))
    vi.stubGlobal('fetch', vi.fn<typeof fetch>(async (url) => String(url) === '/api/models/callable'
      ? Response.json({ data: [dynamic], source: 'session_byok' })
      : Response.json({ providers: [] })))
    const { container } = render(createElement(ChatRoute.options.component!))
    await waitFor(() => expect(container.querySelector('[data-model-selection-state="eligible"]')).not.toBeNull())
    expect(screen.getByText('Saved reply')).toBeTruthy()
    fireEvent.change(screen.getByRole('combobox', { name: 'chatReference.viewMode' }), { target: { value: 'columns' } })
    expect(container.querySelector('[data-chat-compare-column="vendor/revoked"]')?.textContent).toContain('Saved reply')
    expect(container.querySelectorAll('[data-chat-compare-column]')).toHaveLength(2)
    expect(container.querySelector<HTMLButtonElement>('[data-chat-send]')?.disabled).toBe(true)
  })

  it.each([
    ['Chat', ChatRoute, 'signed_out', 401],
    ['Chat', ChatRoute, 'error', 503],
    ['Chat', ChatRoute, 'empty', 200],
    ['Playground', PlaygroundRoute, 'signed_out', 401],
    ['Playground', PlaygroundRoute, 'error', 503],
    ['Playground', PlaygroundRoute, 'empty', 200],
  ] as const)('%s exposes the %s catalog state and prevents dispatch', async (name, route, state, status) => {
    vi.stubGlobal('fetch', vi.fn<typeof fetch>(async (url) => String(url) === '/api/models/callable'
      ? Response.json({ data: [], source: 'local' }, { status })
      : Response.json({ providers: [] })))
    const { container } = render(createElement(route.options.component!))
    expect(container.querySelector('[data-model-selection-state="loading"]')).not.toBeNull()
    await waitFor(() => expect(container.querySelector(`[data-model-selection-state="${state}"]`)).not.toBeNull())
    const send = name === 'Chat'
      ? container.querySelector<HTMLButtonElement>('[data-chat-send]')!
      : screen.getByRole<HTMLButtonElement>('button', { name: 'playground.run' })
    expect(send.disabled).toBe(true)
  })

  it('keeps a dynamic Chat handoff and blocks the composer after access is revoked', async () => {
    window.localStorage.setItem('ai-gateway-chat-dashboard-key-handoff:v2:user-1:default', JSON.stringify({
      object: 'chat_dashboard_key_handoff', endpoint: '/v1/chat/completions', model: dynamic.id, prompt: 'hello', user_id: 'user-1', workspace_id: null,
    }))
    let models = [dynamic]
    const fetchMock = vi.fn<typeof fetch>(async (url) => String(url) === '/api/models/callable'
      ? Response.json({ data: models, source: 'session_byok' })
      : Response.json({ providers: [] }))
    vi.stubGlobal('fetch', fetchMock)
    const { container } = render(createElement(ChatRoute.options.component!))
    await waitFor(() => expect(container.querySelector('[data-chat-selected-models]')?.textContent).toContain('Dynamic Model'))
    fireEvent.click(screen.getByRole('button', { name: 'Add Model' }))
    expect(container.querySelector(`[data-chat-model-picker-option="${dynamic.id}"]`)).not.toBeNull()
    expect(container.querySelectorAll('[data-chat-model-picker-option]')).toHaveLength(1)
    fireEvent.mouseEnter(container.querySelector('[data-chat-model-picker-option]')!)
    models = []
    fireEvent.focus(window)
    await waitFor(() => expect(container.querySelector('[data-chat-selected-models]')?.textContent).toContain(dynamic.id))
    expect(container.querySelector('[data-chat-selected-models] .chat-model-chip-unavailable')?.getAttribute('title')).toBe('Unavailable')
    expect(container.querySelector(`[data-chat-model-picker-option="${dynamic.id}"]`)).toBeNull()
    const send = container.querySelector<HTMLButtonElement>('[data-chat-send]')!
    expect(send.disabled).toBe(true)
    expect(container.querySelector('.chat-model-picker-detail-id')).toBeNull()
    fireEvent.click(send)
    fireEvent.keyDown(container.querySelector('textarea')!, { key: 'Enter' })
    expect(fetchMock.mock.calls.some(([url]) => url === '/api/chat/completions')).toBe(false)
  })

  it('loads a dynamic Playground model and retains its exact ID after revocation while blocking Run', async () => {
    let models = [dynamic]
    const fetchMock = vi.fn<typeof fetch>(async (url) => String(url) === '/api/models/callable'
      ? Response.json({ data: models, source: 'session_byok' })
      : Response.json({}))
    vi.stubGlobal('fetch', fetchMock)
    render(createElement(PlaygroundRoute.options.component!))
    await waitFor(() => expect(screen.queryByText('Dynamic Model')).not.toBeNull())
    const select = screen.getByLabelText('playground.model') as HTMLSelectElement
    expect(select.value).toBe('vendor/dynamic:free')
    expect(select.options).toHaveLength(1)
    models = []
    fireEvent.focus(window)
    await waitFor(() => expect(screen.queryByText(/modelSelection.unavailable/)).not.toBeNull())
    expect(select.value).toBe('vendor/dynamic:free')
    const run = screen.getByRole('button', { name: 'playground.run' }) as HTMLButtonElement
    expect(run.disabled).toBe(true)
    fireEvent.click(run)
    expect(fetchMock.mock.calls.some(([url]) => url === '/api/chat/completions')).toBe(false)
  })

  it('uses the same explicit workspace for Playground catalog and inference requests', async () => {
    fixtures.search.workspace_id = 'workspace-b'
    const fetchMock = vi.fn<typeof fetch>(async (url) => {
      if (String(url).startsWith('/api/models/callable')) {
        return Response.json({ data: [dynamic], source: 'session_byok' })
      }
      return Response.json({}, { status: 503 })
    })
    vi.stubGlobal('fetch', fetchMock)
    render(createElement(PlaygroundRoute.options.component!))
    await waitFor(() => expect(screen.queryByText('Dynamic Model')).not.toBeNull())
    fireEvent.click(screen.getByRole<HTMLButtonElement>('button', { name: 'playground.run' }))
    await waitFor(() =>
      expect(fetchMock.mock.calls.map(([url]) => String(url))).toEqual(
        expect.arrayContaining([
          '/api/models/callable?workspace_id=workspace-b',
          '/api/chat/completions?workspace_id=workspace-b',
        ]),
      ),
    )
  })

  it('does not let an older workspace preflight overwrite the current workspace', async () => {
    fixtures.search.workspace_id = 'workspace-a'
    window.localStorage.setItem('ai-gateway-chat-dashboard-key-handoff:v2:user-1:workspace-a', JSON.stringify({
      object: 'chat_dashboard_key_handoff', endpoint: '/v1/chat/completions', model: dynamic.id, prompt: 'hello', user_id: 'user-1', workspace_id: 'workspace-a',
    }))
    window.localStorage.setItem('ai-gateway-chat-rooms:v2:user-1:workspace-a', JSON.stringify([{
      id: 'workspace-a-room', title: 'Workspace A', updatedAt: '2026-09-10T00:00:00Z',
      modelIds: [dynamic.id], messages: [],
    }]))
    window.localStorage.setItem('ai-gateway-chat-rooms:v2:user-1:workspace-b', JSON.stringify([{
      id: 'workspace-b-room', title: 'Workspace B', updatedAt: '2026-09-10T00:00:00Z',
      modelIds: [dynamic.id], messages: [],
    }]))
    let resolveWorkspaceA!: (response: Response) => void
    const fetchMock = vi.fn<typeof fetch>(async (url) => {
      const href = String(url)
      if (href.startsWith('/api/models/callable')) {
        return Response.json({ data: [dynamic], source: 'session_byok' })
      }
      if (href.includes('/api/providers/preflight') && href.includes('workspace_id=workspace-a')) {
        return new Promise<Response>((resolve) => { resolveWorkspaceA = resolve })
      }
      if (href.includes('/api/providers/preflight') && href.includes('workspace_id=workspace-b')) {
        return Response.json(providerPreflight('ready'))
      }
      return Response.json({})
    })
    vi.stubGlobal('fetch', fetchMock)
    const view = render(createElement(ChatRoute.options.component!))
    await waitFor(() => expect(fetchMock.mock.calls.some(([url]) =>
      String(url).includes('/api/providers/preflight') &&
      String(url).includes('workspace_id=workspace-a'),
    )).toBe(true))

    fixtures.search.workspace_id = 'workspace-b'
    view.rerender(createElement(ChatRoute.options.component!))
    await waitFor(() =>
      expect(view.container.querySelector('[data-chat-provider-preflight-status="ready"]')).not.toBeNull(),
    )

    resolveWorkspaceA(Response.json(providerPreflight('provider_not_configured')))
    await Promise.resolve()
    expect(view.container.querySelector('[data-chat-provider-preflight-status="ready"]')).not.toBeNull()
  })
})

function providerPreflight(status: 'provider_not_configured' | 'ready') {
  return {
    generated_at: '2026-09-10T00:00:00.000Z',
    model: dynamic.id,
    next_best_action: { href: '/status', label: 'Status', reason: 'test' },
    object: 'provider_runtime_preflight',
    provider: dynamic.provider,
    providers: [{
      base_url_origin: null,
      blocker_code: status === 'ready' ? null : 'provider_not_configured',
      configured: status === 'ready',
      latency_ms: null,
      message: status,
      model: dynamic.id,
      provider: dynamic.provider,
      reachable: status === 'ready',
      status,
      status_code: null,
    }],
    summary: {
      blocked_count: status === 'ready' ? 0 : 1,
      provider_not_configured_count: status === 'ready' ? 0 : 1,
      ready_count: status === 'ready' ? 1 : 0,
      upstream_unreachable_count: 0,
    },
  }
}
