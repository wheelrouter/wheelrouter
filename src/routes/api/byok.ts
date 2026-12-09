import { createFileRoute } from '@tanstack/react-router'

import {
  API_ERROR_CODES,
  apiErrorResponse,
  readJsonObjectBody,
  readRequiredString,
} from '#/lib/http-json'

type ByokRequestBody = {
  id?: unknown
  name?: unknown
  provider?: unknown
  providerKey?: unknown
  workspaceId?: unknown
}

export const Route = createFileRoute('/api/byok')({
  server: {
    handlers: {
      DELETE: async ({ request }) => {
        const { revokeProviderCredentialForCurrentUser } = await import(
          '#/lib/byok.server'
        )
        const parsed = await readJsonObjectBody<ByokRequestBody>(request)

        if (!parsed.ok) {
          return parsed.response
        }

        const credentialId = readCredentialId(parsed.body.id)
        if (!credentialId.ok) return credentialId.response

        return Response.json(
          await revokeProviderCredentialForCurrentUser(credentialId.value),
        )
      },
      POST: async ({ request }) => {
        const { createProviderCredentialForCurrentUser } = await import(
          '#/lib/byok.server'
        )
        const parsed = await readJsonObjectBody<ByokRequestBody>(request)

        if (!parsed.ok) {
          return parsed.response
        }

        const result = await createProviderCredentialForCurrentUser(parsed.body)

	        return 'error' in result
	          ? providerCredentialErrorResponse(
	              result.error ?? 'Invalid BYOK credential.',
	            )
	          : Response.json(result)
      },
    },
  },
})

function providerCredentialErrorResponse(error: string) {
  if (error === 'Unsupported provider.') {
    return apiErrorResponse(API_ERROR_CODES.unsupportedProvider, error, 400)
  }

  if (error === 'Provider key is required.') {
    return apiErrorResponse(API_ERROR_CODES.providerKeyRequired, error, 400)
  }

  if (error === 'Workspace not found.') {
    return apiErrorResponse(
      API_ERROR_CODES.providerCredentialInvalid,
      error,
      404,
    )
  }

  if (error === 'Workspace admin access required.') {
    return apiErrorResponse(
      API_ERROR_CODES.providerCredentialInvalid,
      error,
      403,
    )
  }

  // Keep an explicit fallback so future validation errors still preserve the
  // control-plane `{ code, error }` contract instead of leaking a bare message.
  return apiErrorResponse(API_ERROR_CODES.providerCredentialInvalid, error, 400)
}

function readCredentialId(value: unknown) {
  return readRequiredString(value, {
    code: API_ERROR_CODES.missingCredentialId,
    message: 'Missing credential id',
  })
}
