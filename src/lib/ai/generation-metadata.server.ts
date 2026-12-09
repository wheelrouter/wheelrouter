import { authenticateApiRequest, openAIError } from '#/lib/openai-compatible'

export async function handleGenerationMetadataRequest(request: Request) {
  const authResult = await authenticateApiRequest(request)

  if (authResult instanceof Response) {
    return authResult
  }

  const generationId = new URL(request.url).searchParams.get('id')?.trim()

  if (!generationId) {
    return openAIError('Missing generation id.', 400, 'missing_generation_id')
  }

  const { getGenerationForApiKey } = await import('#/lib/usage.server')
  const generation = await getGenerationForApiKey({
    apiKeyId: authResult.apiKeyId,
    generationId,
    userId: authResult.userId,
  })

  if (!generation) {
    return openAIError('Generation not found.', 404, 'generation_not_found')
  }

  return Response.json(generation)
}
