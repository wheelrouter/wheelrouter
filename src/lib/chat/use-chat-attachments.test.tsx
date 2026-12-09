// @vitest-environment jsdom
import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { gatewayModels, type GatewayModel } from '#/lib/ai/models'
import type { ChatAttachment } from './chat-attachments'
import { useChatCompletion, type UseChatCompletionOptions } from './use-chat-completion'

beforeEach(() => {
  vi.stubGlobal('localStorage', { getItem: () => null, setItem: vi.fn(), removeItem: vi.fn() })
})
afterEach(() => { cleanup(); vi.unstubAllGlobals() })

const image: ChatAttachment = {
  dataUrl: 'data:image/png;base64,eA==',
  filename: 'diagram.png',
  id: 'image-1',
  kind: 'image',
  mediaType: 'image/png',
  sizeBytes: 1,
}

function options(model: GatewayModel, attachment: ChatAttachment): UseChatCompletionOptions {
  const room = { id: 'room-1', messages: [], modelIds: [model.id], title: 'Room', updatedAt: '' }
  return {
    activeRoom: room,
    appendMessages: vi.fn(),
    attachments: [attachment],
    clearAttachments: vi.fn(),
    primaryModel: model,
    primaryProviderPreflight: null,
    prompt: 'What is shown?',
    replaceMessage: vi.fn(),
    rooms: [room],
    selectedModels: [model],
    setActiveRoomId: vi.fn(),
    setPrompt: vi.fn(),
    setStatus: vi.fn(),
    t: (key) => key,
  }
}

describe('chat attachment dispatch', () => {
  it('includes an enabled Datetime server tool in the gateway request', async () => {
    const input = {
      ...options(gatewayModels[0], image),
      attachments: [],
      serverTools: [{ type: 'openrouter:datetime' as const }],
    }
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(Response.json({}, { status: 503 }))
    vi.stubGlobal('fetch', fetchMock)
    const { result } = renderHook(() => useChatCompletion(input))

    await act(async () => result.current.sendPrompt())

    const dispatch = fetchMock.mock.calls.find(([url]) => url === '/api/chat/completions')
    const body = JSON.parse(String(dispatch?.[1]?.body))
    expect(body.tools).toEqual([{ type: 'openrouter:datetime' }])
  })

  it('sends image data as an OpenAI-compatible content part and clears the composer', async () => {
    const model = gatewayModels[0]
    const input = options(model, image)
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(Response.json({}, { status: 503 }))
    vi.stubGlobal('fetch', fetchMock)
    const { result } = renderHook(() => useChatCompletion(input))

    await act(async () => result.current.sendPrompt())

    const dispatch = fetchMock.mock.calls.find(([url]) => url === '/api/chat/completions')
    const body = JSON.parse(String(dispatch?.[1]?.body))
    expect(body.messages.at(-1)).toEqual({
      content: [
        { text: 'What is shown?', type: 'text' },
        { image_url: { url: image.dataUrl }, type: 'image_url' },
      ],
      role: 'user',
    })
    expect(input.clearAttachments).toHaveBeenCalledTimes(1)
  })

  it('sends text documents as inline user text for text-capable models', async () => {
    const model = gatewayModels[0]
    const document: ChatAttachment = {
      content: '# Notes',
      filename: 'NOTES.md',
      id: 'text-1',
      kind: 'text',
      mediaType: 'text/markdown',
      sizeBytes: 7,
    }
    const input = options(model, document)
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(Response.json({}, { status: 503 }))
    vi.stubGlobal('fetch', fetchMock)
    const { result } = renderHook(() => useChatCompletion(input))

    await act(async () => result.current.sendPrompt())

    const dispatch = fetchMock.mock.calls.find(([url]) => url === '/api/chat/completions')
    const body = JSON.parse(String(dispatch?.[1]?.body))
    expect(body.messages.at(-1).content).toEqual([
      { text: 'What is shown?', type: 'text' },
      {
        text: '<attached_file name="NOTES.md" media_type="text/markdown">\n# Notes\n</attached_file>',
        type: 'text',
      },
    ])
  })

  it('blocks a file before dispatch when the selected model lacks file input', async () => {
    const file: ChatAttachment = {
      dataUrl: 'data:application/pdf;base64,eA==',
      filename: 'spec.pdf',
      id: 'file-1',
      kind: 'file',
      mediaType: 'application/pdf',
      sizeBytes: 1,
    }
    const input = options(gatewayModels[0], file)
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    const { result } = renderHook(() => useChatCompletion(input))

    await act(async () => result.current.sendPrompt())

    expect(fetchMock).not.toHaveBeenCalled()
    expect(input.clearAttachments).not.toHaveBeenCalled()
    expect(input.setStatus).toHaveBeenCalledWith('chat.attachment_model_unsupported')
  })
})
