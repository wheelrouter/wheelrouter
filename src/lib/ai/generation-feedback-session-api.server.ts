import {
  API_ERROR_CODES,
  apiErrorResponse,
  readJsonObjectBody,
  requireSameOriginMutation,
  unauthorizedResponse,
} from '#/lib/http-json'

type SessionGenerationFeedbackBody = {
  category?: unknown
  comment?: unknown
  generationId?: unknown
}

export async function handleSessionGenerationFeedbackRequest(request: Request) {
  const originError = requireSameOriginMutation(request)
  if (originError) return originError

  const [{ readCurrentSession }, feedbackModule] = await Promise.all([
    import('#/lib/session.server'),
    import('#/lib/generation-feedback.server'),
  ])
  const session = await readCurrentSession()

  if (!session) return unauthorizedResponse()

  const parsed =
    await readJsonObjectBody<SessionGenerationFeedbackBody>(request)
  if (!parsed.ok) return parsed.response

  const generationId =
    typeof parsed.body.generationId === 'string'
      ? parsed.body.generationId.trim()
      : ''
  if (!generationId) {
    return apiErrorResponse(
      API_ERROR_CODES.invalidRequest,
      'generationId must be a non-empty string.',
      400,
    )
  }

  if (!feedbackModule.isGenerationFeedbackCategory(parsed.body.category)) {
    return apiErrorResponse(
      API_ERROR_CODES.invalidRequest,
      'Invalid generation feedback category.',
      400,
    )
  }

  if (
    parsed.body.comment !== undefined &&
    parsed.body.comment !== null &&
    typeof parsed.body.comment !== 'string'
  ) {
    return apiErrorResponse(
      API_ERROR_CODES.invalidRequest,
      'comment must be a string.',
      400,
    )
  }

  const comment =
    typeof parsed.body.comment === 'string'
      ? parsed.body.comment.trim() || null
      : null
  if (comment && comment.length > 1000) {
    return apiErrorResponse(
      API_ERROR_CODES.invalidRequest,
      'comment must be at most 1000 characters.',
      400,
    )
  }

  const feedback = await feedbackModule.createGenerationFeedbackForUser({
    category: parsed.body.category,
    comment,
    generationId,
    userId: session.user.id,
  })

  if (!feedback) {
    return apiErrorResponse(
      API_ERROR_CODES.generationNotFound,
      'Generation not found.',
      404,
    )
  }

  return Response.json({ data: feedback })
}
