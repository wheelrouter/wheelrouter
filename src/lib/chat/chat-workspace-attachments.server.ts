import {
  CHAT_ATTACHMENT_MAX_COUNT,
  CHAT_ATTACHMENT_MAX_FILE_BYTES,
  CHAT_ATTACHMENT_MAX_TOTAL_BYTES,
  createWorkspaceChatAttachment,
} from '#/lib/chat/chat-attachments'
import { readWorkspaceFileContentForChatInference } from '#/lib/workspace-files.server'
import { readCurrentSession } from '#/lib/session.server'

export class WorkspaceChatAttachmentError extends Error {
  constructor(readonly code: string, readonly status: number) {
    super(code)
    this.name = 'WorkspaceChatAttachmentError'
  }
}

export async function materializeWorkspaceChatAttachmentsForCurrentUser(input: {
  body: unknown
  workspaceId: string
}) {
  const session = await readCurrentSession()
  if (!session) throw new WorkspaceChatAttachmentError('invalid_session', 401)
  return materializeWorkspaceChatAttachments({
    ...input,
    userId: session.user.id,
  })
}

/**
 * Resolves Dashboard-only workspace file references inside a Chat request.
 * Raw bytes never cross back to the browser: ownership is rechecked here and
 * the reference is replaced immediately before the normal gateway validator.
 */
export async function materializeWorkspaceChatAttachments(input: {
  body: unknown
  userId: string
  workspaceId: string
}) {
  if (!isRecord(input.body) || !Array.isArray(input.body.messages)) return input.body

  let count = 0
  let totalBytes = 0
  const messages = await Promise.all(input.body.messages.map(async (message) => {
    if (!isRecord(message) || !Array.isArray(message.content)) return message
    const content = await Promise.all(message.content.map(async (part) => {
      const reference = readWorkspaceReference(part)
      if (!reference) return part
      count += 1
      if (count > CHAT_ATTACHMENT_MAX_COUNT) {
        throw new WorkspaceChatAttachmentError('attachment_count_exceeded', 400)
      }

      let stored
      try {
        stored = await readWorkspaceFileContentForChatInference(
          input.userId,
          input.workspaceId,
          reference.keyId,
          reference.fileId,
        )
      } catch (error) {
        const code = isRecord(error) && typeof error.code === 'string'
          ? error.code
          : 'file_storage_unavailable'
        const status = isRecord(error) && typeof error.status === 'number'
          ? error.status
          : 500
        throw new WorkspaceChatAttachmentError(code, status)
      }

      if (stored.sizeBytes > CHAT_ATTACHMENT_MAX_FILE_BYTES) {
        throw new WorkspaceChatAttachmentError('attachment_file_too_large', 413)
      }
      totalBytes += stored.sizeBytes
      if (totalBytes > CHAT_ATTACHMENT_MAX_TOTAL_BYTES) {
        throw new WorkspaceChatAttachmentError('attachment_total_too_large', 413)
      }

      let attachment
      try {
        attachment = createWorkspaceChatAttachment({
          fileId: stored.id,
          filename: stored.filename,
          keyId: reference.keyId,
          mediaType: stored.mimeType,
          sizeBytes: stored.sizeBytes,
        })
      } catch {
        throw new WorkspaceChatAttachmentError('attachment_type_unsupported', 400)
      }

      if (attachment.kind === 'text') {
        return {
          text: formatTextFile(stored.filename, stored.mimeType, stored.bytes),
          type: 'text',
        }
      }
      const dataUrl = `data:${stored.mimeType};base64,${bytesToBase64(stored.bytes)}`
      return attachment.kind === 'image'
        ? { image_url: { url: dataUrl }, type: 'image_url' }
        : { file: { file_data: dataUrl, filename: stored.filename }, type: 'file' }
    }))
    return { ...message, content }
  }))

  return { ...input.body, messages }
}

function readWorkspaceReference(input: unknown) {
  if (!isRecord(input) || input.type !== 'file' || !isRecord(input.file)) return null
  if (input.file.wheelrouter_source !== 'workspace') return null
  const fileId = input.file.file_id
  const keyId = input.file.wheelrouter_key_id
  return typeof fileId === 'string' && typeof keyId === 'string' && fileId && keyId
    ? { fileId, keyId }
    : null
}

function formatTextFile(filename: string, mediaType: string, bytes: Uint8Array) {
  let content: string
  try {
    content = new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  } catch {
    throw new WorkspaceChatAttachmentError('attachment_read_failed', 400)
  }
  return [
    `<attached_file name=${JSON.stringify(filename)} media_type=${JSON.stringify(mediaType)}>`,
    content,
    '</attached_file>',
  ].join('\n')
}

function bytesToBase64(bytes: Uint8Array) {
  let binary = ''
  const chunkSize = 0x8000
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + chunkSize))
  }
  return btoa(binary)
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}
