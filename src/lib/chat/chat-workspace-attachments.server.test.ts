import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('#/lib/workspace-files.server', () => ({
  readWorkspaceFileContentForChatInference: vi.fn(),
}))

import { readWorkspaceFileContentForChatInference } from '#/lib/workspace-files.server'
import {
  materializeWorkspaceChatAttachments,
  WorkspaceChatAttachmentError,
} from './chat-workspace-attachments.server'

beforeEach(() => vi.clearAllMocks())

const marker = (fileId = 'file_1') => ({
  file: {
    file_id: fileId,
    filename: 'client-name.png',
    wheelrouter_key_id: 'key_1',
    wheelrouter_source: 'workspace',
  },
  type: 'file',
})

describe('workspace Chat attachment materialization', () => {
  it('rechecks ownership and materializes an image without returning bytes to the browser', async () => {
    vi.mocked(readWorkspaceFileContentForChatInference).mockResolvedValue({
      bytes: new Uint8Array([120]),
      createdAt: new Date(),
      filename: 'server-name.png',
      id: 'file_1',
      mimeType: 'image/png',
      sizeBytes: 1,
      source: 'user_upload',
    })
    const result = await materializeWorkspaceChatAttachments({
      body: { messages: [{ role: 'user', content: [{ text: 'describe', type: 'text' }, marker()] }] },
      userId: 'user_1',
      workspaceId: 'workspace_1',
    })
    expect(readWorkspaceFileContentForChatInference).toHaveBeenCalledWith('user_1', 'workspace_1', 'key_1', 'file_1')
    expect(result).toEqual({ messages: [{ role: 'user', content: [
      { text: 'describe', type: 'text' },
      { image_url: { url: 'data:image/png;base64,eA==' }, type: 'image_url' },
    ] }] })
  })

  it('materializes text as a delimited text part', async () => {
    vi.mocked(readWorkspaceFileContentForChatInference).mockResolvedValue({
      bytes: new TextEncoder().encode('hello'), createdAt: new Date(), filename: 'notes.md', id: 'file_2',
      mimeType: 'text/markdown', sizeBytes: 5, source: 'user_upload',
    })
    const result = await materializeWorkspaceChatAttachments({
      body: { messages: [{ role: 'user', content: [marker('file_2')] }] },
      userId: 'user_1', workspaceId: 'workspace_1',
    }) as { messages: Array<{ content: Array<{ text: string }> }> }
    expect(result.messages[0]?.content[0]?.text).toContain('notes.md')
    expect(result.messages[0]?.content[0]?.text).toContain('hello')
  })

  it('fails closed when the file cannot be read for this owner', async () => {
    vi.mocked(readWorkspaceFileContentForChatInference).mockRejectedValue({ code: 'file_not_found', status: 404 })
    const body = { messages: [{ role: 'user', content: [marker()] }] }
    await expect(materializeWorkspaceChatAttachments({
      body,
      userId: 'user_1', workspaceId: 'workspace_1',
    })).rejects.toEqual(expect.objectContaining<Partial<WorkspaceChatAttachmentError>>({ code: 'file_not_found', status: 404 }))
    expect(body).toEqual({ messages: [{ role: 'user', content: [marker()] }] })
  })
})
