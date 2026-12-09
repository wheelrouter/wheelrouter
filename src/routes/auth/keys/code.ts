import { createFileRoute } from '@tanstack/react-router'

import { openAIError, readOpenAIJsonObjectBody } from '#/lib/openai-compatible'

type AuthCodeBody = {
  allowedModels?: unknown
  budgetResetInterval?: unknown
  callback_url?: unknown
  code_challenge?: unknown
  code_challenge_method?: unknown
  expires_at?: unknown
  includeByokUsageInLimits?: unknown
  key_label?: unknown
  limit?: unknown
  monthlyBudgetUsd?: unknown
  name?: unknown
  requestsPerMinute?: unknown
  usage_limit_type?: unknown
  workspace_id?: unknown
}

export const Route = createFileRoute('/auth/keys/code')({
  server: {
    handlers: {
      POST: handlePost,
    },
  },
})

async function handlePost({ request }: { request: Request }) {
  const parsed = await readOpenAIJsonObjectBody<AuthCodeBody>(request)

  if (!parsed.ok) {
    return parsed.response
  }

  const { createApiKeyAuthCodeForCurrentUser } = await import(
    '#/lib/api-keys.server'
  )
  let result: Awaited<ReturnType<typeof createApiKeyAuthCodeForCurrentUser>>

  try {
    result = await createApiKeyAuthCodeForCurrentUser(parsed.body)
  } catch (error) {
    if (error instanceof Response && error.status === 404) {
      return openAIError(
        'Workspace not found.',
        404,
        'workspace_not_found',
        'invalid_request_error',
      )
    }

    throw error
  }

  if ('error' in result) {
    return openAIError(
      'Authorization code store is unavailable. Run the latest database migration.',
      503,
      'auth_code_store_unavailable',
      'api_error',
    )
  }

  return Response.json({
    data: {
      // OpenRouter's exchange step uses this id as the `code` value. The
      // gateway keeps the opaque auth-code prefix so existing clients can still
      // recognize the short-lived credential type.
      id: result.code,
      app_id: 0,
      created_at: result.createdAt,
    },
  })
}
