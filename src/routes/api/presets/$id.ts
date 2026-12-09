import { createFileRoute } from '@tanstack/react-router'

import {
  API_ERROR_CODES,
  apiErrorResponse,
  readJsonObjectBody,
} from '#/lib/http-json'
import {
  applyPresetPatchMutationForUser,
  archivePresetIdsForUser,
  parsePresetPatchMutation,
  parseRequiredPresetId,
} from '#/lib/preset-control-plane-api.server'
import { authenticatePresetReadRequest } from '#/lib/preset-management-auth.server'

type PresetPathPatchRequestBody = {
  designatedVersionId?: unknown
  status?: unknown
}

export const Route = createFileRoute('/api/presets/$id')({
  server: {
    handlers: {
      GET: async ({ params, request }) => {
        const presetId = parseRequiredPresetId(params.id)
        if (presetId instanceof Response) {
          return presetId
        }

        const authResult = await authenticatePresetReadRequest(request)

        if (authResult instanceof Response) {
          return authResult
        }

        const { getPresetDetailForUser } = await import('#/lib/presets.server')
        const preset = await getPresetDetailForUser(authResult.userId, presetId)

        if (!preset) {
          return apiErrorResponse(
            API_ERROR_CODES.presetNotFound,
            'Preset not found.',
            404,
          )
        }

        return Response.json({
          data: preset,
          object: 'preset',
        })
      },
      PATCH: async ({ params, request }) => {
        const presetId = parseRequiredPresetId(params.id)
        if (presetId instanceof Response) {
          return presetId
        }

        const parsed = await readJsonObjectBody<PresetPathPatchRequestBody>(
          request,
        )

        if (!parsed.ok) {
          return parsed.response
        }

        const mutation = parsePresetPatchMutation(parsed.body)
        if (mutation instanceof Response) {
          return mutation
        }

        const authResult = await authenticatePresetReadRequest(request)

        if (authResult instanceof Response) {
          return authResult
        }

        const result = await applyPresetPatchMutationForUser({
          actorApiKeyId: authResult.apiKeyId,
          mutation,
          presetId,
          userId: authResult.userId,
        })
        if (result instanceof Response) {
          return result
        }

        return Response.json(result)
      },
      DELETE: async ({ params, request }) => {
        const presetId = parseRequiredPresetId(params.id)
        if (presetId instanceof Response) {
          return presetId
        }

        const authResult = await authenticatePresetReadRequest(request)

        if (authResult instanceof Response) {
          return authResult
        }

        const result = await archivePresetIdsForUser({
          actorApiKeyId: authResult.apiKeyId,
          ids: [presetId],
          requireAll: true,
          userId: authResult.userId,
        })
        if (result instanceof Response) {
          return result
        }

        return Response.json(result)
      },
    },
  },
})
