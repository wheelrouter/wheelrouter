// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'

import { gatewayModels } from '#/lib/ai/models'
import {
  acceptedChatAttachmentKinds,
  buildChatUserContent,
  ChatAttachmentError,
  readChatAttachments,
  validateChatAttachmentsForModel,
  type ChatAttachment,
} from './chat-attachments'

describe('chat attachments', () => {
  it('only accepts modalities supported by every selected model', () => {
    const imageModel = gatewayModels[0]
    expect(acceptedChatAttachmentKinds([imageModel])).toEqual(['image', 'text'])
    expect(acceptedChatAttachmentKinds([
      imageModel,
      { ...imageModel, capabilities: { ...imageModel.capabilities, input: ['text'] } },
    ])).toEqual(['text'])
  })

  it('reads supported files as bounded data URLs', async () => {
    vi.stubGlobal('crypto', { randomUUID: () => '1234-5678' })
    const result = await readChatAttachments(
      [new File(['hello'], 'diagram.png', { type: 'image/png' })],
      { existing: [] },
    )
    expect(result[0]).toMatchObject({
      filename: 'diagram.png',
      id: 'attachment_12345678',
      kind: 'image',
      mediaType: 'image/png',
      sizeBytes: 5,
    })
    expect(result[0]?.kind).toBe('image')
    if (result[0]?.kind === 'image') {
      expect(result[0].dataUrl).toBe('data:image/png;base64,aGVsbG8=')
    }
  })

  it('rejects unsupported files before dispatch', async () => {
    await expect(readChatAttachments(
      [new File([new Uint8Array([0, 1, 2, 255])], 'program.bin', { type: 'application/octet-stream' })],
      { existing: [] },
    )).rejects.toMatchObject({ code: 'attachment_type_unsupported' })
  })

  it('accepts common text documents even when macOS reports an empty MIME type', async () => {
    vi.stubGlobal('crypto', { randomUUID: () => '1234-5678' })
    const result = await readChatAttachments(
      [new File(['# Release notes'], 'RELEASE_NOTES.md', { type: '' })],
      { existing: [] },
    )

    expect(result[0]).toMatchObject({
      content: '# Release notes',
      filename: 'RELEASE_NOTES.md',
      kind: 'text',
      mediaType: 'text/markdown',
    })
  })

  it.each(['application/octet-stream', ''])(
    'sniffs an extensionless UTF-8 Markdown document with MIME type %j',
    async (type) => {
      vi.stubGlobal('crypto', { randomUUID: () => '1234-5678' })
      const result = await readChatAttachments(
        [new File(['# Resume\n\nContinue from the previous conversation.'], '方式一（推荐）接着现在这段对话', {
          type,
        })],
        { existing: [] },
      )

      expect(result[0]).toMatchObject({
        content: '# Resume\n\nContinue from the previous conversation.',
        filename: '方式一（推荐）接着现在这段对话',
        kind: 'text',
        mediaType: 'text/plain',
      })
    },
  )

  it('sniffs extensionless text even when the browser supplies an unfamiliar MIME type', async () => {
    vi.stubGlobal('crypto', { randomUUID: () => '1234-5678' })
    const result = await readChatAttachments(
      [new File(['# Resume\n\nContinue from here.'], '方式一（推荐）接着现在这段对话', {
        type: 'application/x-markdown',
      })],
      { existing: [] },
    )

    expect(result[0]).toMatchObject({
      content: '# Resume\n\nContinue from here.',
      kind: 'text',
      mediaType: 'text/plain',
    })
  })

  it('does not treat an extensionless binary file as text', async () => {
    await expect(readChatAttachments(
      [new File([new Uint8Array([0, 1, 2, 3, 255])], 'binary-payload', {
        type: 'application/octet-stream',
      })],
      { existing: [] },
    )).rejects.toMatchObject({ code: 'attachment_type_unsupported' })
  })

  it('does not reject a readable document while model capabilities are still changing', async () => {
    vi.stubGlobal('crypto', { randomUUID: () => '1234-5678' })
    const result = await readChatAttachments(
      [new File(['# Design\n\nArchitecture notes.'], 'DESIGN.md', { type: 'text/markdown' })],
      { existing: [] },
    )

    expect(result[0]).toMatchObject({
      content: '# Design\n\nArchitecture notes.',
      filename: 'DESIGN.md',
      kind: 'text',
      mediaType: 'text/markdown',
    })
  })

  it('builds OpenAI-compatible image and file content parts', () => {
    const attachments: ChatAttachment[] = [
      { dataUrl: 'data:image/png;base64,eA==', filename: 'x.png', id: 'a', kind: 'image', mediaType: 'image/png', sizeBytes: 1 },
      { dataUrl: 'data:application/pdf;base64,eA==', filename: 'x.pdf', id: 'b', kind: 'file', mediaType: 'application/pdf', sizeBytes: 1 },
    ]
    expect(buildChatUserContent('Review these', attachments)).toEqual([
      { text: 'Review these', type: 'text' },
      { image_url: { url: 'data:image/png;base64,eA==' }, type: 'image_url' },
      { file: { file_data: 'data:application/pdf;base64,eA==', filename: 'x.pdf' }, type: 'file' },
    ])
  })

  it('inlines text documents as user text instead of unsupported upstream file blocks', () => {
    const attachment: ChatAttachment = {
      content: 'hello world',
      filename: 'notes.txt',
      id: 'text-1',
      kind: 'text',
      mediaType: 'text/plain',
      sizeBytes: 11,
    }

    expect(buildChatUserContent('Summarize this', [attachment])).toEqual([
      { text: 'Summarize this', type: 'text' },
      {
        text: '<attached_file name="notes.txt" media_type="text/plain">\nhello world\n</attached_file>',
        type: 'text',
      },
    ])
  })

  it('refuses to dispatch an attachment to an incompatible model', () => {
    expect(() => validateChatAttachmentsForModel([
      { dataUrl: 'data:application/pdf;base64,eA==', filename: 'x.pdf', id: 'b', kind: 'file', mediaType: 'application/pdf', sizeBytes: 1 },
    ], gatewayModels[0])).toThrowError(ChatAttachmentError)
  })
})
