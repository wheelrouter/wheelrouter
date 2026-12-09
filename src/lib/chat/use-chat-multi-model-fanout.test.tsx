// @vitest-environment jsdom
import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { gatewayModels } from '#/lib/ai/models'
import { useChatCompletion, type UseChatCompletionOptions } from './use-chat-completion'

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('Chat multi-model fan-out', () => {
  it('keeps sending until both selected models settle their own assistant replies', async () => {
    const models = [
      { ...gatewayModels[0], id: 'provider/first' },
      { ...gatewayModels[0], id: 'provider/second' },
    ]
    const room = {
      id: 'room-fan-out',
      messages: [],
      modelIds: models.map((model) => model.id),
      title: 'Comparison',
      updatedAt: '',
    }
    const input: UseChatCompletionOptions = {
      activeRoom: room,
      appendMessages: vi.fn(),
      primaryModel: models[0],
      primaryProviderPreflight: null,
      prompt: 'Compare these',
      replaceMessage: vi.fn(),
      rooms: [room],
      selectedModels: models,
      setActiveRoomId: vi.fn(),
      setPrompt: vi.fn(),
      setStatus: vi.fn(),
      t: (key) => key,
    }
    const respond = new Map<string, (response: Response) => void>()
    const fetchMock = vi.fn<typeof fetch>().mockImplementation((url, init) => {
      if (url !== '/api/chat/completions') {
        throw new Error(`Unexpected request: ${url}`)
      }
      const { model } = JSON.parse(String(init?.body)) as { model: string }
      return new Promise<Response>((resolve) => {
        respond.set(model, resolve)
      })
    })
    vi.stubGlobal('fetch', fetchMock)
    const { result } = renderHook(() => useChatCompletion(input))

    let send!: Promise<void>
    await act(async () => {
      send = result.current.sendPrompt()
    })

    const requests = fetchMock.mock.calls.map(([, init]) =>
      JSON.parse(String(init?.body)) as { model: string },
    )
    expect(requests.map((request) => request.model)).toEqual(models.map((model) => model.id))
    expect(input.appendMessages).toHaveBeenCalledTimes(1)
    const appended = vi.mocked(input.appendMessages).mock.calls[0]![1]
    expect(appended.map((message) => message.role)).toEqual(['user', 'assistant', 'assistant'])
    expect(appended.slice(1).map((message) => message.modelId)).toEqual(models.map((model) => model.id))
    expect(result.current.isSending).toBe(true)

    await act(async () => {
      respond.get(models[0].id)!(Response.json({
        choices: [{ message: { content: 'First answer' } }],
      }))
    })
    expect(input.replaceMessage).toHaveBeenCalledWith(room.id, appended[1]!.id, expect.objectContaining({
      content: 'First answer',
      modelId: models[0].id,
      status: 'sent',
    }))
    expect(input.replaceMessage).not.toHaveBeenCalledWith(room.id, appended[2]!.id, expect.objectContaining({
      status: 'sent',
    }))
    expect(result.current.isSending).toBe(true)

    await act(async () => {
      respond.get(models[1].id)!(Response.json({
        choices: [{ message: { content: 'Second answer' } }],
      }))
      await send
    })
    expect(input.replaceMessage).toHaveBeenCalledWith(room.id, appended[2]!.id, expect.objectContaining({
      content: 'Second answer',
      modelId: models[1].id,
      status: 'sent',
    }))
    expect(result.current.isSending).toBe(false)
  })
})
