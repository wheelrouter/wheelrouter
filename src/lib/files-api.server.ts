import { createOpenAIErrorBody, openAIError } from '#/lib/openai-compatible'
import { authenticateApiRequest } from '#/lib/openai-compatible'

import { deleteStoredFile, listStoredFiles, readStoredFile, storeUploadedFile, type FileOwner, type StoredFileMetadata } from '#/lib/file-storage.server'

export async function handleFilesListRequest(request: Request) {
  const authResult = await authenticateApiRequest(request)

  if (authResult instanceof Response) {
    return authResult
  }

  const url = new URL(request.url)
  const workspaceId = url.searchParams.get('workspace_id')
  if (workspaceId !== null && workspaceId !== authResult.workspaceId) {
    return openAIError('Files can only be listed in the current API key workspace.', 400, 'unsupported_workspace_scope', 'invalid_request_error', 'workspace_id')
  }
  const limit = readLimit(url.searchParams.get('limit'))
  if (limit === null) {
    return openAIError('limit must be an integer between 1 and 1000.', 400, 'invalid_limit', 'invalid_request_error', 'limit')
  }
  const cursor =
    url.searchParams.get('cursor')?.trim() ?? url.searchParams.get('after')?.trim()
  let page
  try {
    page = await listStoredFiles(getOwner(authResult), limit, cursor || undefined)
  } catch {
    return storageError()
  }
  if (!page) {
    return openAIError('cursor does not identify an accessible file.', 400, 'invalid_cursor', 'invalid_request_error', 'cursor')
  }
  const data = page.files.map(toFileMetadata)
  const first = data[0]?.id ?? null
  const last = data.at(-1)?.id ?? null

  return Response.json({
    cursor: last,
    data,
    first_id: first,
    has_more: page.hasMore,
    last_id: last,
  })
}

export async function handleFilesUploadRequest(request: Request) {
  const authResult = await authenticateApiRequest(request)

  if (authResult instanceof Response) {
    return authResult
  }

  let formData: FormData

  try {
    formData = await request.formData()
  } catch {
    return openAIError(
      'Request body must be multipart/form-data.',
      400,
      'invalid_multipart_body',
    )
  }

  const file = formData.get('file')

  if (!(file instanceof File)) {
    return openAIError(
      'file is required.',
      400,
      'missing_file',
      'invalid_request_error',
      'file',
    )
  }

  if (file.size > 100 * 1024 * 1024) {
    return openAIError(
      'file must be 100MB or smaller.',
      413,
      'file_too_large',
      'invalid_request_error',
      'file',
    )
  }

  try {
    const storedFile = await storeUploadedFile({
      ...getOwner(authResult),
      bytes: new Uint8Array(await file.arrayBuffer()),
      filename: file.name || 'upload.bin',
      id: `file_${crypto.randomUUID().replaceAll('-', '')}`,
      mimeType: file.type || 'application/octet-stream',
    })
    return Response.json(toFileMetadata(storedFile))
  } catch {
    return storageError()
  }
}

export async function handleFileMetadataRequest(request: Request, fileId: string) {
  const result = await readAuthorizedFile(request, fileId)

  if (result instanceof Response) {
    return result
  }

  return Response.json(toFileMetadata(result))
}

export async function handleFileDeleteRequest(request: Request, fileId: string) {
  const authResult = await authenticateApiRequest(request)
  if (authResult instanceof Response) return authResult
  try {
    const deleted = await deleteStoredFile(getOwner(authResult), fileId)
    if (!deleted) return fileNotFound(fileId)
    return Response.json({ id: deleted.id, type: 'file_deleted' })
  } catch {
    return storageError()
  }
}

export async function handleFileContentRequest(request: Request, fileId: string) {
  const result = await readAuthorizedFile(request, fileId)

  if (result instanceof Response) {
    return result
  }

  // R35: uploaded workspace inputs are not a download service. Generated sandbox
  // artifacts require their own trusted creation/download path, not a form field.
  return openAIError('User-uploaded files cannot be downloaded directly.', 400, 'file_not_downloadable')
}

async function readAuthorizedFile(request: Request, fileId: string) {
  const authResult = await authenticateApiRequest(request)

  if (authResult instanceof Response) {
    return authResult
  }

  try {
    return await readStoredFile(getOwner(authResult), fileId) ?? fileNotFound(fileId)
  } catch {
    return storageError()
  }
}

function fileNotFound(fileId: string) {
  return Response.json(createOpenAIErrorBody({ code: 'file_not_found', message: `File ${fileId} was not found.` }), { status: 404 })
}

function storageError() {
  return openAIError('File storage is temporarily unavailable.', 500, 'file_storage_unavailable')
}

function toFileMetadata(file: StoredFileMetadata) {
  return {
    created_at: file.createdAt.toISOString(),
    downloadable: false,
    filename: file.filename,
    id: file.id,
    mime_type: file.mimeType,
    size_bytes: file.sizeBytes,
    type: 'file',
  }
}

function getOwner(authResult: Exclude<Awaited<ReturnType<typeof authenticateApiRequest>>, Response>): FileOwner {
  return { userId: authResult.userId, apiKeyId: authResult.apiKeyId, workspaceId: authResult.workspaceId ?? null }
}

function readLimit(input: string | null) {
  if (!input) {
    return 20
  }

  const parsed = Number(input)

  if (!/^\d+$/.test(input) || !Number.isInteger(parsed) || parsed < 1 || parsed > 1000) {
    return null
  }

  return parsed
}
