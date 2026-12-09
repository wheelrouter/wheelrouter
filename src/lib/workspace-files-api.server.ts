import { readCurrentSession } from '#/lib/session.server'
import { requireSameOriginMutation, unauthorizedResponse } from '#/lib/http-json'
import { deleteWorkspaceFileForUser, readWorkspaceFilesForUser, uploadWorkspaceFileForUser, WorkspaceFilesError } from '#/lib/workspace-files.server'

export async function handleWorkspaceFilesRequest(request: Request) {
  if (request.method !== 'GET') {
    const originError = requireSameOriginMutation(request)
    if (originError) return originError
  }
  try {
    const session = await readCurrentSession()
    if (!session) return unauthorizedResponse()
    if (request.method === 'GET') {
      const query = new URL(request.url).searchParams
      return Response.json(await readWorkspaceFilesForUser(session.user.id, query.get('workspace_id') ?? '', query.get('key_id') || undefined, query.get('cursor') || undefined))
    }
    if (request.method === 'POST') {
      let form: FormData
      try { form = await request.formData() } catch { throw new WorkspaceFilesError('invalid_multipart_body', 400) }
      const file = form.get('file')
      if (!(file instanceof File)) throw new WorkspaceFilesError('missing_file', 400)
      return Response.json(await uploadWorkspaceFileForUser(session.user.id, field(form.get('workspace_id')), field(form.get('key_id')), file))
    }
    if (request.method === 'DELETE') {
      let body: unknown
      try { body = await request.json() } catch { throw new WorkspaceFilesError('invalid_json', 400) }
      if (!body || typeof body !== 'object' || Array.isArray(body)) throw new WorkspaceFilesError('invalid_request', 400)
      const input = body as Record<string, unknown>
      return Response.json(await deleteWorkspaceFileForUser(session.user.id, field(input.workspace_id), field(input.key_id), field(input.file_id)))
    }
    return Response.json({ code: 'method_not_allowed' }, { status: 405 })
  } catch (error) {
    return error instanceof WorkspaceFilesError
      ? Response.json({ code: error.code }, { status: error.status })
      : Response.json({ code: 'file_storage_unavailable' }, { status: 500 })
  }
}

function field(value: unknown) { return typeof value === 'string' ? value.trim() : '' }
