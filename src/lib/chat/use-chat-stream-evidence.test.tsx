// @vitest-environment jsdom
import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { gatewayModels } from '#/lib/ai/models'
import {
  useChatCompletion,
  type UseChatCompletionOptions,
} from './use-chat-completion'

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('Chat stream evidence recovery lifecycle', () => {
  it.each(['truncated', 'read_failed', 'aborted', 'missing_body'])(
    'keeps %s evidence in local recovery and omits it from automatic support uploads',
    async (mode) => {
      const storage = new Map<string, string>()
      vi.stubGlobal('localStorage', {
        getItem: (key: string) => storage.get(key) ?? null,
        setItem: (key: string, value: string) => storage.set(key, value),
        removeItem: (key: string) => storage.delete(key),
      })
      const room = {
        id: 'room-evidence',
        title: 'Evidence',
        messages: [],
        modelIds: [gatewayModels[0].id],
        updatedAt: '',
      }
      const input: UseChatCompletionOptions = {
        activeRoom: room,
        rooms: [room],
        primaryModel: gatewayModels[0],
        selectedModels: [gatewayModels[0]],
        availableModels: gatewayModels,
        userId: 'local-evidence-user',
        primaryProviderPreflight: null,
        prompt: 'Private prompt',
        t: (key) => key,
        setPrompt: vi.fn(),
        appendMessages: vi.fn(),
        replaceMessage: vi.fn(),
        setActiveRoomId: vi.fn(),
        setStatus: vi.fn(),
      }
      let pulls = 0
      const wire =
        'data: {"choices":[{"delta":{"content":"Private answer"}}]}\n\n'
      const fetchMock = vi
        .fn<typeof fetch>()
        .mockImplementation(async (url) => {
          if (url === '/api/chat/support-evidence') return Response.json({})
          return new Response(
            mode === 'missing_body'
              ? null
              : new ReadableStream<Uint8Array>({
                  pull(controller) {
                    if (pulls++ === 0)
                      controller.enqueue(new TextEncoder().encode(wire))
                    else if (mode === 'truncated') controller.close()
                    else
                      controller.error(
                        mode === 'aborted'
                          ? new DOMException('secret-url-abort', 'AbortError')
                          : new Error(
                              'https://secret-url.invalid/?token=private',
                            ),
                      )
                  },
                }),
            {
              headers: {
                'content-type': 'text/event-stream',
                'x-generation-id': 'generation-evidence',
              },
            },
          )
        })
      vi.stubGlobal('fetch', fetchMock)
      const first = renderHook(() => useChatCompletion(input))
      await act(async () => first.result.current.sendPrompt())
      const recovery = first.result.current.lastFailure
      expect(recovery).toMatchObject({
        response_id: 'generation-evidence',
        error_code:
          mode === 'aborted'
            ? 'request_cancelled'
            : mode === 'read_failed'
              ? 'network_error'
              : 'incomplete_stream_response',
        http_status:
          mode === 'aborted' ? 499 : mode === 'read_failed' ? 0 : 502,
        stream_diagnostics: {
          received_bytes:
            mode === 'missing_body'
              ? 0
              : new TextEncoder().encode(wire).byteLength,
          transport_error: ['aborted', 'read_failed'].includes(mode)
            ? mode
            : null,
        },
      })
      expect(first.result.current.requestLifecycle?.status).toBe(
        mode === 'aborted' ? 'cancelled' : 'blocked',
      )
      const localPacket = JSON.stringify({ chat_failure_recovery: recovery })
      expect(localPacket).not.toMatch(
        /Private prompt|Private answer|secret-url/,
      )
      const uploads = fetchMock.mock.calls.filter(
        ([url]) => url === '/api/chat/support-evidence',
      )
      expect(uploads).toHaveLength(1)
      expect(String(uploads[0][1]?.body)).not.toContain('stream_diagnostics')
      expect(String(uploads[0][1]?.body)).not.toMatch(
        /Private prompt|Private answer|secret-url/,
      )
      expect(
        fetchMock.mock.calls.filter(([url]) => url === '/api/chat/completions'),
      ).toHaveLength(1)
      expect([...storage.values()].join('')).toContain('stream_diagnostics')
      first.unmount()
      const restored = renderHook(() => useChatCompletion(input))
      expect(restored.result.current.lastFailure?.stream_diagnostics).toEqual(
        recovery?.stream_diagnostics,
      )
    },
  )
})
