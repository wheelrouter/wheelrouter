import { getGenerationContentForUser } from '#/lib/generation-content.server'
import { authenticateApiRequest, openAIError } from '#/lib/openai-compatible'

export async function handleGenerationContentRequest(request: Request) {
  const authResult = await authenticateApiRequest(request)

  if (authResult instanceof Response) {
    return authResult
  }

  if (!authResult.canManageKeys) {
    return openAIError(
      'Only management keys can read generation content.',
      403,
      'management_permission_required',
      'permission_error',
    )
  }

  const generationId = new URL(request.url).searchParams.get('id')?.trim()

  if (!generationId) {
    return openAIError('Missing generation id.', 400, 'missing_generation_id')
  }

  const content = await getGenerationContentForUser({
    generationId,
    userId: authResult.userId,
  })

  if (!content) {
    return openAIError(
      'Generation content not found.',
      404,
      'generation_content_not_found',
    )
  }

  return Response.json(content)
}
