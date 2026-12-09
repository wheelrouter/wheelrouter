import type { GatewayModel, ModelInputModality } from '#/lib/ai/models'

export const CHAT_ATTACHMENT_MAX_COUNT = 4
export const CHAT_ATTACHMENT_MAX_FILE_BYTES = 5 * 1024 * 1024
export const CHAT_ATTACHMENT_MAX_TOTAL_BYTES = 10 * 1024 * 1024
const CHAT_ATTACHMENT_TEXT_SNIFF_BYTES = 64 * 1024

export type ChatAttachmentKind = 'file' | 'image' | 'text'

type ChatAttachmentBase = {
  filename: string
  id: string
  mediaType: string
  sizeBytes: number
}

export type ChatAttachment = ChatAttachmentBase & {
  content?: string
  dataUrl?: string
  kind: ChatAttachmentKind
  workspaceFile?: { fileId: string; keyId: string }
}

export type ChatAttachmentErrorCode =
  | 'attachment_count_exceeded'
  | 'attachment_file_too_large'
  | 'attachment_total_too_large'
  | 'attachment_type_unsupported'
  | 'attachment_read_failed'
  | 'attachment_model_unsupported'

export class ChatAttachmentError extends Error {
  constructor(readonly code: ChatAttachmentErrorCode) {
    super(code)
    this.name = 'ChatAttachmentError'
  }
}

const imageTypes = new Set(['image/gif', 'image/jpeg', 'image/png', 'image/webp'])
const textTypes = new Set([
  'application/javascript',
  'application/json',
  'application/sql',
  'application/toml',
  'application/xml',
  'application/x-httpd-php',
  'application/x-javascript',
  'application/x-ndjson',
  'application/x-sh',
  'application/x-yaml',
  'application/yaml',
])
const textExtensions = new Map([
  ['.c', 'text/x-c'],
  ['.cc', 'text/x-c++'],
  ['.conf', 'text/plain'],
  ['.cpp', 'text/x-c++'],
  ['.css', 'text/css'],
  ['.csv', 'text/csv'],
  ['.go', 'text/x-go'],
  ['.h', 'text/x-c'],
  ['.hpp', 'text/x-c++'],
  ['.htm', 'text/html'],
  ['.html', 'text/html'],
  ['.ini', 'text/plain'],
  ['.java', 'text/x-java-source'],
  ['.js', 'text/javascript'],
  ['.json', 'application/json'],
  ['.jsonl', 'application/x-ndjson'],
  ['.jsx', 'text/jsx'],
  ['.log', 'text/plain'],
  ['.md', 'text/markdown'],
  ['.markdown', 'text/markdown'],
  ['.php', 'text/x-php'],
  ['.py', 'text/x-python'],
  ['.rb', 'text/x-ruby'],
  ['.rs', 'text/x-rust'],
  ['.scss', 'text/x-scss'],
  ['.sh', 'text/x-shellscript'],
  ['.sql', 'application/sql'],
  ['.toml', 'application/toml'],
  ['.ts', 'text/typescript'],
  ['.tsx', 'text/tsx'],
  ['.tsv', 'text/tab-separated-values'],
  ['.txt', 'text/plain'],
  ['.xml', 'application/xml'],
  ['.yaml', 'application/yaml'],
  ['.yml', 'application/yaml'],
])

export function acceptedChatAttachmentKinds(
  models: ReadonlyArray<Pick<GatewayModel, 'capabilities'>>,
): ChatAttachmentKind[] {
  const kinds: ChatAttachmentKind[] = []
  if (models.length > 0 && models.every((model) => model.capabilities.input.includes('image'))) {
    kinds.push('image')
  }
  if (models.length > 0 && models.every((model) => model.capabilities.input.includes('file'))) {
    kinds.push('file')
  }
  if (models.length > 0 && models.every((model) => model.capabilities.input.includes('text'))) {
    kinds.push('text')
  }
  return kinds
}

export function chatAttachmentAccept(kinds: ReadonlyArray<ChatAttachmentKind>) {
  return [
    ...(kinds.includes('image') ? [...imageTypes] : []),
    ...(kinds.includes('file') ? ['application/pdf'] : []),
    ...(kinds.includes('text')
      ? ['text/*', ...textTypes, ...textExtensions.keys()]
      : []),
  ].join(',')
}

export async function readChatAttachments(
  files: ReadonlyArray<File>,
  input: {
    existing: ReadonlyArray<ChatAttachment>
  },
): Promise<ChatAttachment[]> {
  if (files.length + input.existing.length > CHAT_ATTACHMENT_MAX_COUNT) {
    throw new ChatAttachmentError('attachment_count_exceeded')
  }

  const pendingBytes = files.reduce((sum, file) => sum + file.size, 0)
  const existingBytes = input.existing.reduce((sum, file) => sum + file.sizeBytes, 0)
  if (pendingBytes + existingBytes > CHAT_ATTACHMENT_MAX_TOTAL_BYTES) {
    throw new ChatAttachmentError('attachment_total_too_large')
  }

  return Promise.all(files.map(async (file) => {
    if (file.size > CHAT_ATTACHMENT_MAX_FILE_BYTES) {
      throw new ChatAttachmentError('attachment_file_too_large')
    }
    const detected = detectAttachment(file) ?? await sniffTextAttachment(file)
    const kind = detected?.kind
    if (!kind) {
      throw new ChatAttachmentError('attachment_type_unsupported')
    }
    const base = {
      filename: file.name || (kind === 'image' ? 'image' : 'document'),
      id: `attachment_${crypto.randomUUID().replaceAll('-', '')}`,
      kind,
      mediaType: detected.mediaType,
      sizeBytes: file.size,
    }
    return kind === 'text'
      ? { ...base, content: await readFileAsText(file), kind }
      : { ...base, dataUrl: await readFileAsDataUrl(file), kind }
  }))
}

export function validateChatAttachmentsForModel(
  attachments: ReadonlyArray<ChatAttachment>,
  model: Pick<GatewayModel, 'capabilities'>,
) {
  for (const attachment of attachments) {
    const modality: ModelInputModality = attachment.kind
    if (!model.capabilities.input.includes(modality)) {
      throw new ChatAttachmentError('attachment_model_unsupported')
    }
  }
}

export function buildChatUserContent(
  text: string,
  attachments: ReadonlyArray<ChatAttachment>,
) {
  if (attachments.length === 0) return text
  return [
    { text, type: 'text' as const },
    ...attachments.map((attachment) => {
      if (attachment.workspaceFile) {
        return {
          file: {
            file_id: attachment.workspaceFile.fileId,
            filename: attachment.filename,
            wheelrouter_key_id: attachment.workspaceFile.keyId,
            wheelrouter_source: 'workspace',
          },
          type: 'file' as const,
        }
      }
      if (attachment.kind === 'image') {
        return {
          image_url: { url: requireAttachmentData(attachment.dataUrl) },
          type: 'image_url' as const,
        }
      }
      if (attachment.kind === 'file') {
        return {
          file: {
            file_data: requireAttachmentData(attachment.dataUrl),
            filename: attachment.filename,
          },
          type: 'file' as const,
        }
      }
      return {
        text: formatTextAttachment(attachment),
        type: 'text' as const,
      }
    }),
  ]
}

export function createWorkspaceChatAttachment(input: {
  fileId: string
  filename: string
  keyId: string
  mediaType: string
  sizeBytes: number
}): ChatAttachment {
  const detected = detectAttachment({ name: input.filename, type: input.mediaType })
  if (!detected) throw new ChatAttachmentError('attachment_type_unsupported')
  if (input.sizeBytes > CHAT_ATTACHMENT_MAX_FILE_BYTES) {
    throw new ChatAttachmentError('attachment_file_too_large')
  }
  return {
    filename: input.filename,
    id: `workspace_${input.fileId}`,
    kind: detected.kind,
    mediaType: detected.mediaType,
    sizeBytes: input.sizeBytes,
    workspaceFile: { fileId: input.fileId, keyId: input.keyId },
  }
}

function detectAttachment(file: Pick<File, 'name' | 'type'>): {
  kind: ChatAttachmentKind
  mediaType: string
} | null {
  const mediaType = file.type.toLowerCase().split(';', 1)[0]?.trim() ?? ''
  if (imageTypes.has(mediaType)) return { kind: 'image', mediaType }
  if (mediaType === 'application/pdf') return { kind: 'file', mediaType }
  if (mediaType.startsWith('text/') || textTypes.has(mediaType)) {
    return { kind: 'text', mediaType }
  }
  const extension = file.name.toLowerCase().match(/\.[^.]+$/)?.[0]
  const inferredType = extension ? textExtensions.get(extension) : undefined
  if (inferredType) return { kind: 'text', mediaType: inferredType }
  return null
}

async function sniffTextAttachment(file: File): Promise<{
  kind: 'text'
  mediaType: 'text/plain'
} | null> {
  // Browsers and operating systems disagree on MIME values for Markdown,
  // source files and extensionless documents. When the declared type and
  // extension are unknown, inspect a bounded sample instead of rejecting the
  // file solely because its MIME value is unfamiliar.
  const sample = await readBlobAsText(file.slice(0, CHAT_ATTACHMENT_TEXT_SNIFF_BYTES))
  if (!isProbablyUtf8Text(sample)) return null
  return { kind: 'text', mediaType: 'text/plain' }
}

function isProbablyUtf8Text(value: string) {
  if (value.length === 0 || value.includes('\0')) return false

  let suspiciousCharacters = 0
  for (const character of value) {
    const codePoint = character.codePointAt(0) ?? 0
    const isAllowedWhitespace = codePoint === 9 || codePoint === 10 || codePoint === 13
    if (character === '\uFFFD' || (codePoint < 32 && !isAllowedWhitespace)) {
      suspiciousCharacters += 1
    }
  }
  return suspiciousCharacters === 0
}

function formatTextAttachment(attachment: ChatAttachment) {
  return [
    `<attached_file name=${JSON.stringify(attachment.filename)} media_type=${JSON.stringify(attachment.mediaType)}>`,
    requireAttachmentData(attachment.content),
    '</attached_file>',
  ].join('\n')
}

function requireAttachmentData(value: string | undefined) {
  if (typeof value !== 'string') throw new ChatAttachmentError('attachment_read_failed')
  return value
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onerror = () => reject(new ChatAttachmentError('attachment_read_failed'))
    reader.onload = () => typeof reader.result === 'string'
      ? resolve(reader.result)
      : reject(new ChatAttachmentError('attachment_read_failed'))
    reader.readAsDataURL(file)
  })
}

function readFileAsText(file: File): Promise<string> {
  return readBlobAsText(file)
}

function readBlobAsText(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onerror = () => reject(new ChatAttachmentError('attachment_read_failed'))
    reader.onload = () => typeof reader.result === 'string'
      ? resolve(reader.result)
      : reject(new ChatAttachmentError('attachment_read_failed'))
    reader.readAsText(blob)
  })
}
