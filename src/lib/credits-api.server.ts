import { authenticateApiRequest, openAIError } from '#/lib/openai-compatible'

export async function handleCreditsSummaryRequest(request: Request) {
  const authResult = await authenticateApiRequest(request)

  if (authResult instanceof Response) {
    return authResult
  }

  if (!authResult.canManageKeys) {
    return openAIError(
      'This API key cannot read account credits.',
      403,
      'management_permission_required',
      'permission_error',
    )
  }

  const { getCreditSummaryForUser } = await import('#/lib/credits.server')

  return Response.json(await getCreditSummaryForUser(authResult.userId))
}
