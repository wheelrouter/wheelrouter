import { createFileRoute } from '@tanstack/react-router'

import { openAIError, readOpenAIJsonObjectBody } from '#/lib/openai-compatible'

type ExchangeAuthCodeBody = {
  code?: unknown
  code_challenge_method?: unknown
  code_verifier?: unknown
}

export const Route = createFileRoute('/api/v1/auth/keys')({
  server: {
    handlers: {
      POST: handlePost,
    },
  },
})

async function handlePost({ request }: { request: Request }) {
  const parsed = await readOpenAIJsonObjectBody<ExchangeAuthCodeBody>(request)

  if (!parsed.ok) {
    return parsed.response
  }

  const { exchangeApiKeyAuthCode } = await import('#/lib/api-keys.server')
  const result = await exchangeApiKeyAuthCode(parsed.body)

  if ('error' in result) {
    const errorCode = result.error ?? 'invalid_or_expired_code'

    if (result.error === 'auth_code_store_unavailable') {
      return openAIError(
        'Authorization code store is unavailable. Run the latest database migration.',
        503,
        errorCode,
        'api_error',
      )
    }

    if (result.error === 'workspace_not_found') {
      return openAIError(
        'Workspace not found.',
        404,
        errorCode,
        'invalid_request_error',
      )
    }

    return openAIError(
      errorCode === 'missing_code'
        ? 'Missing authorization code.'
        : 'Authorization code is invalid, expired, or already used.',
      errorCode === 'missing_code' ? 400 : 404,
      errorCode,
      'invalid_request_error',
    )
  }

  return Response.json({
    data: {
      id: result.id,
      name: result.name,
      key: result.plaintextKey,
      keyPrefix: result.keyPrefix,
      keyLast4: result.keyLast4,
      allowedModels: result.allowedModels,
      budgetResetInterval: result.budgetResetInterval,
      includeByokUsageInLimits: result.includeByokUsageInLimits,
      monthlyBudgetMicroUsd: result.monthlyBudgetMicroUsd,
      requestsPerMinute: result.requestsPerMinute,
      createdAt: result.createdAt,
    },
  })
}
