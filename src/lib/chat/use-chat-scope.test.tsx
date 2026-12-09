// @vitest-environment jsdom
import { act, cleanup, renderHook, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { gatewayModels } from '#/lib/ai/models'
import {
  chatCompletionStorageKeyForScope,
  useChatCompletion,
} from '#/lib/chat/use-chat-completion'

const model = gatewayModels[0]!
const room = {
  id: 'room-1',
  messages: [],
  modelIds: [model.id],
  title: 'Room',
  updatedAt: '2026-09-10T00:00:00.000Z',
}

beforeEach(() => {
  const values = new Map<string, string>()
  Object.defineProperty(window, 'localStorage', {
    configurable: true,
    value: {
      clear: () => values.clear(),
      getItem: (key: string) => values.get(key) ?? null,
      removeItem: (key: string) => values.delete(key),
      setItem: (key: string, value: string) => values.set(key, value),
    },
  })
})

afterEach(() => {
  cleanup()
  window.localStorage.clear()
  vi.unstubAllGlobals()
})

function options(userId: string) {
  return {
    activeRoom: room,
    appendMessages: vi.fn(),
    availableModels: [model],
    primaryModel: model,
    primaryProviderPreflight: null,
    prompt: 'hello',
    replaceMessage: vi.fn(),
    rooms: [room],
    setActiveRoomId: vi.fn(),
    setPrompt: vi.fn(),
    setStatus: vi.fn(),
    t: (key: string) => key,
    userId,
    workspaceId: 'shared-workspace',
  }
}

describe('Chat request and evidence scope', () => {
  it('uses distinct evidence storage for two users in the same workspace', async () => {
    const evidence = (responseId: string) => ({
      endpoint: '/v1/chat/completions',
      model: model.id,
      response_id: responseId,
      room_id: 'room-1',
      usage: null,
    })
    window.localStorage.setItem(
      chatCompletionStorageKeyForScope('evidence', 'user-a', 'shared-workspace'),
      JSON.stringify(evidence('generation-a')),
    )
    window.localStorage.setItem(
      chatCompletionStorageKeyForScope('evidence', 'user-b', 'shared-workspace'),
      JSON.stringify(evidence('generation-b')),
    )
    const { result, rerender } = renderHook(
      ({ userId }) => useChatCompletion(options(userId)),
      { initialProps: { userId: 'user-a' } },
    )

    await waitFor(() => expect(result.current.lastEvidence?.response_id).toBe('generation-a'))
    rerender({ userId: 'user-b' })
    await waitFor(() => expect(result.current.lastEvidence?.response_id).toBe('generation-b'))
  })

  it('aborts an old request and ignores its callbacks when the user changes', async () => {
    let requestSignal: AbortSignal | undefined
    vi.stubGlobal(
      'fetch',
      vi.fn((_url: RequestInfo | URL, init?: RequestInit) => {
        requestSignal = init?.signal ?? undefined
        return new Promise<Response>((_resolve, reject) => {
          requestSignal?.addEventListener('abort', () =>
            reject(new DOMException('aborted', 'AbortError')),
          )
        })
      }),
    )
    const userA = options('user-a')
    const userB = options('user-b')
    const { result, rerender } = renderHook(
      ({ input }) => useChatCompletion(input),
      { initialProps: { input: userA } },
    )

    act(() => {
      void result.current.sendPrompt()
    })
    await waitFor(() => expect(requestSignal).toBeDefined())
    rerender({ input: userB })

    await waitFor(() => expect(requestSignal?.aborted).toBe(true))
    await act(async () => Promise.resolve())
    expect(userA.replaceMessage).not.toHaveBeenCalled()
    expect(userB.replaceMessage).not.toHaveBeenCalled()
  })
})
