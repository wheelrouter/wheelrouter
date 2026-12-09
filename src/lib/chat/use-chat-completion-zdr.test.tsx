// @vitest-environment jsdom
import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { gatewayModels } from '#/lib/ai/models'
import {
  useChatCompletion,
  type UseChatCompletionOptions,
} from '#/lib/chat/use-chat-completion'

beforeEach(() => {
  vi.stubGlobal('localStorage', {
    getItem: () => null,
    removeItem: vi.fn(),
    setItem: vi.fn(),
  })
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

const models = [
  { ...gatewayModels[0], id: 'vendor/model-a' },
  { ...gatewayModels[0], id: 'vendor/model-b' },
]

function options(sessionZdrEnabled?: boolean): UseChatCompletionOptions {
  const room = {
    id: 'room-1',
    messages: [],
    modelIds: models.map((model) => model.id),
    title: 'Room',
    updatedAt: '',
  }

  return {
    activeRoom: room,
    appendMessages: vi.fn(),
    availableModels: models,
    primaryModel: models[0],
    primaryProviderPreflight: null,
    prompt: 'hello',
    replaceMessage: vi.fn(),
    rooms: [room],
    selectedModels: [models[0]],
    sessionZdrEnabled,
    setActiveRoomId: vi.fn(),
    setPrompt: vi.fn(),
    setStatus: vi.fn(),
    t: (key) => key,
  }
}

function mockGateway() {
  const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
    Response.json({ choices: [{ message: { content: 'Answer' } }] }),
  )
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

function completionBodies(fetchMock: ReturnType<typeof mockGateway>) {
  return fetchMock.mock.calls
    .filter(([url]) => String(url).startsWith('/api/chat/completions'))
    .map(([, init]) => JSON.parse(String(init?.body)) as Record<string, unknown>)
}

describe('Chat session zero-data-retention requests', () => {
  it('adds the provider ZDR policy to every selected model request', async () => {
    const fetchMock = mockGateway()
    const input = options(true)
    input.selectedModels = models

    const { result } = renderHook(() => useChatCompletion(input))
    await act(async () => result.current.sendPrompt())

    expect(completionBodies(fetchMock)).toHaveLength(2)
    for (const body of completionBodies(fetchMock)) {
      expect(body.provider).toEqual({ data_collection: 'deny', zdr: true })
    }
  })

  it('omits provider when session ZDR is disabled', async () => {
    const fetchMock = mockGateway()
    const { result } = renderHook(() => useChatCompletion(options(false)))

    await act(async () => result.current.sendPrompt())

    expect(completionBodies(fetchMock)).toHaveLength(1)
    expect(completionBodies(fetchMock)[0]).not.toHaveProperty('provider')
  })

  it('uses the latest session setting for an explicit retry', async () => {
    const fetchMock = mockGateway()
    const initial = options(false)
    const { result, rerender } = renderHook(
      ({ input }) => useChatCompletion(input),
      { initialProps: { input: initial } },
    )

    rerender({ input: { ...initial, sessionZdrEnabled: true } })
    await act(async () =>
      result.current.sendPrompt('retry', { modelId: models[0].id }),
    )

    expect(completionBodies(fetchMock)).toHaveLength(1)
    expect(completionBodies(fetchMock)[0]?.provider).toEqual({
      data_collection: 'deny',
      zdr: true,
    })
  })
})
