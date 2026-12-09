import { beforeEach, describe, expect, it, vi } from 'vitest'

type Handler = () => Promise<Response>

const boundary = vi.hoisted(() => ({
  exportHistory: vi.fn(),
  handler: undefined as Handler | undefined,
}))

vi.mock('@tanstack/react-router', () => ({
  createFileRoute:
    () =>
    (options: { server: { handlers: { GET: Handler } } }) => {
      boundary.handler = options.server.handlers.GET
      return options
    },
}))

vi.mock('#/lib/chat-history-export.server', () => ({
  exportChatHistoryForCurrentAccount: boundary.exportHistory,
}))

await import('./export')

beforeEach(() => {
  vi.clearAllMocks()
  boundary.exportHistory.mockResolvedValue({
    object: 'chat_history_export',
    scopes: [],
    version: 1,
  })
})

describe('Chat history export HTTP boundary', () => {
  it('returns the JSON attachment with private cookie-varying headers', async () => {
    const response = await boundary.handler!()

    expect(response.status).toBe(200)
    expect(await response.json()).toMatchObject({
      object: 'chat_history_export',
      version: 1,
    })
    expect(response.headers.get('content-disposition')).toBe(
      'attachment; filename="ai-gateway-chat-history.json"',
    )
    expectPrivate(response)
  })

  it('preserves authentication errors while enforcing private headers', async () => {
    boundary.exportHistory.mockResolvedValueOnce(
      Response.json(
        { code: 'unauthorized', error: 'Unauthorized' },
        { status: 401 },
      ),
    )

    const response = await boundary.handler!()

    expect(response.status).toBe(401)
    expect(await response.json()).toEqual({
      code: 'unauthorized',
      error: 'Unauthorized',
    })
    expectPrivate(response)
  })

  it('returns a fixed private error when account export fails internally', async () => {
    boundary.exportHistory.mockRejectedValueOnce(new Error('database details'))
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})

    const response = await boundary.handler!()

    expect(response.status).toBe(503)
    expect(await response.json()).toEqual({
      code: 'chat_history_export_unavailable',
      error: 'Chat history export is temporarily unavailable.',
    })
    expectPrivate(response)
    consoleError.mockRestore()
  })
})

function expectPrivate(response: Response) {
  expect(response.headers.get('cache-control')).toBe('private, no-store')
  expect(response.headers.get('vary')).toBe('Cookie')
}
