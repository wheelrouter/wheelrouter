import { createFileRoute } from '@tanstack/react-router'

import {
  API_ERROR_CODES,
  apiErrorResponse,
  readJsonObjectBody,
} from '#/lib/http-json'
import {
  applyPresetPatchMutationForUser,
  archivePresetIdsForUser,
  parsePresetAuditQuery,
  parsePresetDeleteIds,
  parsePresetListQuery,
  parsePresetPatchMutation,
  parseRequiredPresetId,
} from '#/lib/preset-control-plane-api.server'
import { authenticatePresetReadRequest } from '#/lib/preset-management-auth.server'

type PresetRequestBody = {
  designatedVersionId?: unknown
  id?: unknown
  status?: unknown
}

type PresetDeleteRequestBody = {
  ids?: unknown
}

type PresetCreateRequestBody = {
  config?: unknown
  description?: unknown
  name?: unknown
  slug?: unknown
  systemPrompt?: unknown
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export const Route = createFileRoute('/api/presets')({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const authResult = await authenticatePresetReadRequest(request)

        if (authResult instanceof Response) {
          return authResult
        }

        const { searchParams } = new URL(request.url)
        const { listPresetAuditEventPageForUser, listPresetPageForUser } = await import(
          '#/lib/presets.server'
        )

        if (searchParams.get('audit') === '1') {
          const auditQuery = parsePresetAuditQuery(searchParams)
          if (auditQuery instanceof Response) {
            return auditQuery
          }

          return Response.json(
            await listPresetAuditEventPageForUser(authResult.userId, {
              action: auditQuery.action,
              limit: auditQuery.limit,
              offset: auditQuery.offset,
              presetId: auditQuery.presetId,
            }),
          )
        }

        const listQuery = parsePresetListQuery(searchParams)
        if (listQuery instanceof Response) {
          return listQuery
        }

        return Response.json(
          await listPresetPageForUser(authResult.userId, listQuery),
        )
      },
      POST: async ({ request }) => {
        const authResult = await authenticatePresetReadRequest(request)

        if (authResult instanceof Response) {
          return authResult
        }

        const parsed = await readJsonObjectBody<PresetCreateRequestBody>(request)

        if (!parsed.ok) {
          return parsed.response
        }

        if (typeof parsed.body.slug !== 'string' || !parsed.body.slug.trim()) {
          return apiErrorResponse(
            API_ERROR_CODES.missingPresetId,
            'A preset slug is required.',
            400,
          )
        }

        const { createPresetForUser } = await import('#/lib/presets.server')
        const result = await createPresetForUser(
          authResult.userId,
          {
            config: isRecord(parsed.body.config) ? parsed.body.config : undefined,
            description:
              typeof parsed.body.description === 'string'
                ? parsed.body.description
                : undefined,
            name:
              typeof parsed.body.name === 'string' ? parsed.body.name : undefined,
            slug: parsed.body.slug,
            systemPrompt:
              typeof parsed.body.systemPrompt === 'string'
                ? parsed.body.systemPrompt
                : undefined,
          },
          { actorApiKeyId: authResult.apiKeyId },
        )

        if ('error' in result && typeof result.error === 'string') {
          return apiErrorResponse(
            API_ERROR_CODES.invalidRequest,
            result.error,
            400,
          )
        }

        return Response.json(result, { status: 201 })
      },
      PATCH: async ({ request }) => {
        const parsed = await readJsonObjectBody<PresetRequestBody>(request)

        if (!parsed.ok) {
          return parsed.response
        }

        const id = parseRequiredPresetId(parsed.body.id)
        if (id instanceof Response) {
          return id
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
          presetId: id,
          userId: authResult.userId,
        })
        if (result instanceof Response) {
          return result
        }

        return Response.json(result)
      },
      DELETE: async ({ request }) => {
        const authResult = await authenticatePresetReadRequest(request)

        if (authResult instanceof Response) {
          return authResult
        }

        const parsed = await readJsonObjectBody<PresetDeleteRequestBody>(request)

        if (!parsed.ok) {
          return parsed.response
        }

        const ids = parsePresetDeleteIds(parsed.body)
        if (ids instanceof Response) {
          return ids
        }

        const result = await archivePresetIdsForUser({
          actorApiKeyId: authResult.apiKeyId,
          ids,
          userId: authResult.userId,
        })

        return result instanceof Response ? result : Response.json(result)
      },
    },
  },
})
