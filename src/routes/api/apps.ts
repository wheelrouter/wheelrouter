import { createFileRoute } from '@tanstack/react-router'

import {
  API_ERROR_CODES,
  apiErrorResponse,
  readJsonObjectBody,
  readRequiredString,
  requireSameOriginMutation,
} from '#/lib/http-json'

type AppRequestBody = {
  appUrl?: unknown
  categories?: unknown
  description?: unknown
  id?: unknown
  isPublic?: unknown
  name?: unknown
  title?: unknown
}

export const Route = createFileRoute('/api/apps')({
  server: {
    handlers: {
      GET: async () => {
        const { listDeveloperAppsForCurrentUser } = await import(
          '#/lib/apps.server'
        )
        return Response.json(await listDeveloperAppsForCurrentUser())
      },
      POST: async ({ request }) => {
        const originError = requireSameOriginMutation(request)
        if (originError) return originError

        const { createDeveloperAppForCurrentUser } = await import(
          '#/lib/apps.server'
        )
        const parsed = await readJsonObjectBody<AppRequestBody>(request)

        if (!parsed.ok) {
          return parsed.response
        }

        const result = await createDeveloperAppForCurrentUser(parsed.body)

        if ('error' in result) {
          const message =
            result.error === 'missing_app_name'
              ? 'App name is required.'
              : result.error === 'invalid_app_visibility'
                ? 'App visibility must be a boolean.'
                : 'App URL must be a public HTTPS URL on port 443.'

          return apiErrorResponse(
            API_ERROR_CODES.invalidApp,
            message,
            400,
          )
        }

        return Response.json(result)
      },
      PUT: async ({ request }) => {
        const originError = requireSameOriginMutation(request)
        if (originError) return originError

        const { updateDeveloperAppVisibilityForCurrentUser } = await import(
          '#/lib/apps.server'
        )
        const parsed = await readJsonObjectBody<AppRequestBody>(request)

        if (!parsed.ok) {
          return parsed.response
        }

        const appId = readAppId(parsed.body.id)
        if (!appId.ok) return appId.response

        const result = await updateDeveloperAppVisibilityForCurrentUser(
          appId.value,
          parsed.body.isPublic,
        )

        if ('error' in result) {
          return result.error === 'app_not_found'
            ? apiErrorResponse(
                API_ERROR_CODES.appNotFound,
                'App not found.',
                404,
              )
            : apiErrorResponse(
                API_ERROR_CODES.invalidApp,
                'App visibility must be a boolean.',
                400,
              )
        }

        return Response.json(result)
      },
      PATCH: async ({ request }) => {
        const originError = requireSameOriginMutation(request)
        if (originError) return originError

        const { verifyDeveloperAppForCurrentUser } = await import(
          '#/lib/apps.server'
        )
        const parsed = await readJsonObjectBody<AppRequestBody>(request)

        if (!parsed.ok) {
          return parsed.response
        }

        const appId = readAppId(parsed.body.id)
        if (!appId.ok) return appId.response

        const result = await verifyDeveloperAppForCurrentUser(appId.value)

        if ('error' in result) {
          return apiErrorResponse(API_ERROR_CODES.appNotFound, 'App not found.', 404)
        }

        return Response.json(result)
      },
      DELETE: async ({ request }) => {
        const originError = requireSameOriginMutation(request)
        if (originError) return originError

        const { deleteDeveloperAppForCurrentUser } = await import(
          '#/lib/apps.server'
        )
        const parsed = await readJsonObjectBody<AppRequestBody>(request)

        if (!parsed.ok) {
          return parsed.response
        }

        const appId = readAppId(parsed.body.id)
        if (!appId.ok) return appId.response

        return Response.json(await deleteDeveloperAppForCurrentUser(appId.value))
      },
    },
  },
})

function readAppId(value: unknown) {
  return readRequiredString(value, {
    code: API_ERROR_CODES.missingAppId,
    message: 'Missing app id.',
  })
}
