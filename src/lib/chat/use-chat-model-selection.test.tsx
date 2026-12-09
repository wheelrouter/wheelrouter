// @vitest-environment jsdom
import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AUTO_ROUTER_MODEL, gatewayModels } from '#/lib/ai/models'
import { useChatCompletion, type UseChatCompletionOptions } from '#/lib/chat/use-chat-completion'

beforeEach(() => { vi.stubGlobal('localStorage', { getItem: () => null, setItem: vi.fn(), removeItem: vi.fn() }) })
afterEach(() => { cleanup(); vi.unstubAllGlobals() })

function options(): UseChatCompletionOptions {
  const model = { ...gatewayModels[0], id: 'vendor/current:free' }
  const room = { id: 'room-1', messages: [], modelIds: [model.id], title: 'Room', updatedAt: '' }
  return { activeRoom: room, rooms: [room], primaryModel: model, selectedModels: [model], primaryProviderPreflight: null,
    prompt: 'hello', t: (key) => key, setPrompt: vi.fn(), appendMessages: vi.fn(), replaceMessage: vi.fn(), setActiveRoomId: vi.fn(), setStatus: vi.fn() }
}

describe('Chat model dispatch selection', () => {
  it('does not send or append messages after the last selected model is removed', async () => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    const input = options()
    input.activeRoom = { ...input.activeRoom!, modelIds: [] }
    input.rooms = [input.activeRoom]
    input.primaryModel = undefined
    input.selectedModels = []
    input.modelSelectionReady = true
    const { result } = renderHook(() => useChatCompletion(input))
    await act(async () => result.current.sendPrompt())
    expect(fetchMock).not.toHaveBeenCalled()
    expect(input.appendMessages).not.toHaveBeenCalled()
    expect(input.setPrompt).not.toHaveBeenCalled()
    expect(input.setStatus).toHaveBeenCalledWith('modelSelection.unavailable')
  })

  it('preserves the server-provided virtual ID and dispatches the existing auto-router plugin', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockImplementation(async () => Response.json({}, { status: 503 }))
    vi.stubGlobal('fetch', fetchMock)
    const input = options()
    input.availableModels = [AUTO_ROUTER_MODEL]
    const { result } = renderHook(() => useChatCompletion(input))
    await act(async () => result.current.sendPrompt('hello', { modelId: 'gateway/auto' }))
    const dispatch = fetchMock.mock.calls.find(([url]) => url === '/api/chat/completions')
    expect(JSON.parse(String(dispatch?.[1]?.body))).toMatchObject({ model: 'gateway/auto', plugins: [{ id: 'auto-router', costQualityTradeoff: 7 }] })
  })

  it('sends the exact dynamic ID for an explicit retry instead of the primary model', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockImplementation(async () => Response.json({}, { status: 503 }))
    vi.stubGlobal('fetch', fetchMock)
    const input = options()
    input.availableModels = [{ ...gatewayModels[0], id: 'vendor/retry-model:free' }]
    const { result } = renderHook(() => useChatCompletion(input))
    await act(async () => result.current.sendPrompt('retry', { modelId: 'vendor/retry-model:free' }))
    const dispatch = fetchMock.mock.calls.find(([url]) => url === '/api/chat/completions')
    expect(JSON.parse(String(dispatch?.[1]?.body)).model).toBe('vendor/retry-model:free')
  })

  it('dispatches through the same explicit workspace used by the callable catalog', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockImplementation(async () => Response.json({}, { status: 503 }))
    vi.stubGlobal('fetch', fetchMock)
    const input = { ...options(), workspaceId: 'workspace/team-a' }
    const { result } = renderHook(() => useChatCompletion(input))
    await act(async () => result.current.sendPrompt())
    const dispatch = fetchMock.mock.calls.find(([url]) =>
      String(url).startsWith('/api/chat/completions'),
    )
    expect(dispatch?.[0]).toBe(
      '/api/chat/completions?workspace_id=workspace%2Fteam-a',
    )
  })

  it('blocks dispatch when the selection has not been confirmed', async () => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    const input = { ...options(), modelSelectionReady: false }
    const { result } = renderHook(() => useChatCompletion(input))
    await act(async () => result.current.sendPrompt())
    expect(fetchMock).not.toHaveBeenCalled()
    expect(input.appendMessages).not.toHaveBeenCalled()
  })

  it('does not substitute the primary model for a revoked retry model', async () => {
    const fetchMock = vi.fn().mockResolvedValue(Response.json({}, { status: 503 }))
    vi.stubGlobal('fetch', fetchMock)
    const input = options()
    const { result } = renderHook(() => useChatCompletion(input))
    await act(async () => result.current.sendPrompt('retry', { modelId: 'vendor/revoked:free' }))
    expect(fetchMock).not.toHaveBeenCalled()
    expect(input.setStatus).toHaveBeenCalledWith('modelSelection.unavailable')
    expect(input.appendMessages).not.toHaveBeenCalled()
  })
})
