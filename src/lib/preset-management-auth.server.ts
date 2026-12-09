import { authenticateApiRequest, openAIError } from '#/lib/openai-compatible'
import { readCurrentSession } from '#/lib/session.server'

export async function authenticatePresetManagementRequest(request: Request) {
  const authResult = await authenticateApiRequest(request)

  if (authResult instanceof Response) {
    return authResult
  }

  if (!authResult.canManageKeys) {
    return openAIError(
      'Only management keys can manage presets.',
      403,
      'management_permission_required',
      'permission_error',
    )
  }

  return authResult
}

export async function authenticatePresetReadRequest(request: Request) {
  if (request.headers.has('authorization')) {
    return authenticatePresetManagementRequest(request)
  }

  const session = await readCurrentSession()

  if (!session) {
    return openAIError(
      'Authentication required.',
      401,
      'authentication_required',
      'authentication_error',
    )
  }

  return {
    apiKeyId: null,
    userId: session.user.id,
  }
}
