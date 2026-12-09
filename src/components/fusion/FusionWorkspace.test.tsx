// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { FusionPage, FusionWorkspace } from '#/routes/fusion'
const scope = vi.hoisted(() => ({ user: 'first-user', search: '' }))
vi.mock('#/lib/auth-client', () => ({ authClient: { useSession: () => ({ data: { user: { id: scope.user } } }) } }))
vi.mock('#/lib/i18n', () => ({ useI18n: () => ({ locale: 'en', t: (key: string) => key }) }))
vi.mock('@tanstack/react-router', () => ({ createFileRoute: () => () => ({}), Link: ({ children, to }: { children: React.ReactNode; to: string }) => <a href={to}>{children}</a>, useRouterState: () => scope.search }))
beforeEach(() => { scope.user = 'first-user'; scope.search = ''; vi.stubGlobal('matchMedia', () => ({ matches: false })) })
afterEach(() => { cleanup(); vi.unstubAllGlobals() })
describe('Fusion workspace', () => {
  it.each(['', 'invalid/workspace'])('forwards explicit invalid workspace %j for backend rejection instead of using default', async (workspaceId) => {
    const fetchMock = vi.fn(async (_url: string, _init: RequestInit) => new Response(JSON.stringify({ error: { message: 'Invalid workspace' } }), { status: 400 }))
    vi.stubGlobal('fetch', fetchMock)
    render(<FusionWorkspace workspaceId={workspaceId} />)
    fireEvent.change(screen.getByRole('textbox', { name: 'Prompt' }), { target: { value: 'Scope test' } })
    fireEvent.click(screen.getByRole('button', { name: 'Run fusion' }))
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(3))
    expect(fetchMock.mock.calls.every(call => String(call[0]) === `/api/chat/completions?workspace_id=${encodeURIComponent(workspaceId)}`)).toBe(true)
  })
  it('keeps the synthesizer independent of candidates and preserves it when choosing Custom', () => {
    render(<FusionWorkspace />)
    expect(screen.queryByRole('option', { name: /Text Embedding/ })).toBeNull()
    const synthesizer = screen.getByRole('combobox', { name: 'Synthesizer' })
    fireEvent.change(synthesizer, { target: { value: 'anthropic/claude-sonnet-5' } })
    fireEvent.change(screen.getByRole('textbox', { name: 'Prompt' }), { target: { value: 'A local test prompt' } })
    expect(screen.getByRole('button', { name: 'Run fusion' }).hasAttribute('disabled')).toBe(false)
    expect(screen.queryByRole('button', { name: 'Remove Claude Sonnet 5' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Custom' }))
    expect((synthesizer as HTMLSelectElement).value).toBe('anthropic/claude-sonnet-5')
    expect(screen.getByRole('button', { name: 'Run fusion' }).hasAttribute('disabled')).toBe(true)
    fireEvent.click(screen.getByRole('button', { name: 'Budget' }))
    expect((synthesizer as HTMLSelectElement).value).toBe('anthropic/claude-sonnet-5')
    expect(screen.getByRole('button', { name: 'Run fusion' }).hasAttribute('disabled')).toBe(false)
  })
  it('keeps actual mocked run results in page history and restores them without replaying requests', async () => {
    const fetchMock = vi.fn(async (url: string, init: RequestInit = {}) => {
      if (url.startsWith('/api/fusion/runs')) {
        if (init.method === 'POST') {
          const body = JSON.parse(String(init.body))
          return Response.json({
            data: {
              ...body,
              createdAt: '2026-09-24T00:00:00.000Z',
              id: 'fusion-persisted-1',
              updatedAt: '2026-09-24T00:00:00.000Z',
              userId: scope.user,
              workspaceId: 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee',
            },
            object: 'fusion_run',
          }, { status: 201 })
        }
        return Response.json({ data: [], object: 'fusion_run_list' })
      }
      const body = JSON.parse(String(init.body))
      return new Response(JSON.stringify({ choices: [{ message: { content: body.model === 'anthropic/claude-sonnet-5' ? 'Synthesized answer' : `Candidate ${body.model}` } }] }), { status: 200, headers: { 'content-type': 'application/json' } })
    })
    vi.stubGlobal('fetch', fetchMock)
    scope.search = '?workspace_id=aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee'
    const view = render(<FusionPage />)
    fireEvent.change(screen.getByRole('combobox', { name: 'Synthesizer' }), { target: { value: 'anthropic/claude-sonnet-5' } })
    fireEvent.change(screen.getByRole('textbox', { name: 'Prompt' }), { target: { value: 'History test prompt' } })
    fireEvent.click(screen.getByRole('button', { name: 'Run fusion' }))
    await screen.findByText('Synthesized answer')
    await screen.findByText('Runs are saved to this workspace.')
    const completionCalls = fetchMock.mock.calls.filter(([url]) =>
      url.startsWith('/api/chat/completions'),
    )
    expect(completionCalls).toHaveLength(4)
    expect(completionCalls.every(([url]) => url === '/api/chat/completions?workspace_id=aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee')).toBe(true)
    const fuserCall = completionCalls.at(-1)
    expect(fuserCall).toBeDefined()
    expect(JSON.parse(String(fuserCall?.[1]?.body)).model).toBe('anthropic/claude-sonnet-5')
    expect(fetchMock.mock.calls.some(([url, init]) =>
      url.startsWith('/api/fusion/runs') && init?.method === 'POST',
    )).toBe(true)
    fireEvent.click(screen.getByRole('button', { name: 'New fusion' }))
    expect(screen.queryByText('Synthesized answer')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'History test prompt' }))
    expect(screen.getByText('Synthesized answer')).toBeTruthy()
    expect(fetchMock.mock.calls.filter(([url]) => url.startsWith('/api/chat/completions'))).toHaveLength(4)
    scope.search = '?workspace_id=another-workspace'
    view.rerender(<FusionPage />)
    expect(screen.queryByText('Synthesized answer')).toBeNull()
    expect(screen.queryByRole('button', { name: 'History test prompt' })).toBeNull()
    fireEvent.change(screen.getByRole('textbox', { name: 'Prompt' }), { target: { value: 'Private draft' } })
    scope.user = 'second-user'
    view.rerender(<FusionPage />)
    expect((screen.getByRole('textbox', { name: 'Prompt' }) as HTMLTextAreaElement).value).toBe('')
    expect(fetchMock.mock.calls.filter(([url]) => url.startsWith('/api/chat/completions'))).toHaveLength(4)
  })

  it('rehydrates a signed-in workspace run without replaying model requests', async () => {
    const result = (model: string, content: string) => ({
      content,
      evidence: null,
      error: null,
      model,
      pending: false,
      recovery: null,
    })
    const fetchMock = vi.fn(async (_url: string, _init?: RequestInit) => Response.json({
      data: [{
        candidates: [
          result('openai/gpt-4.1-mini', 'Stored candidate A'),
          result('anthropic/claude-sonnet-5', 'Stored candidate B'),
        ],
        createdAt: '2026-09-24T00:00:00.000Z',
        degradationReason: null,
        fused: result('anthropic/claude-sonnet-5', 'Stored fused answer'),
        fuserModel: 'anthropic/claude-sonnet-5',
        id: 'fusion-stored-1',
        preset: 'quality',
        prompt: 'Persisted prompt',
        selectedModels: ['openai/gpt-4.1-mini', 'anthropic/claude-sonnet-5'],
        status: 'completed',
        updatedAt: '2026-09-24T00:00:01.000Z',
        userId: scope.user,
        workspaceId: 'workspace-stored',
      }],
      object: 'fusion_run_list',
    }))
    vi.stubGlobal('fetch', fetchMock)
    scope.search = '?workspace_id=workspace-stored'

    render(<FusionPage />)

    fireEvent.click(await screen.findByRole('button', { name: 'Persisted prompt' }))
    expect(screen.getByText('Stored fused answer')).toBeTruthy()
    expect(screen.getByText('Runs are saved to this workspace.')).toBeTruthy()
    expect(fetchMock).toHaveBeenCalledOnce()
    expect(fetchMock.mock.calls[0][0]).toBe(
      '/api/fusion/runs?workspace_id=workspace-stored',
    )
  })

  it('keeps guest history local without requesting the private history API', async () => {
    scope.user = ''
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)

    render(<FusionPage />)

    expect(screen.getByText('Runs from this page session only.')).toBeTruthy()
    expect(fetchMock).not.toHaveBeenCalled()
  })
})
