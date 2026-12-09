import {
  API_ERROR_CODES,
  readJsonObjectBody,
  requireSameOriginMutation,
} from '#/lib/http-json'
import {
  normalizeProviderChannelMutationInput,
  toProviderChannelApiRecord,
  type PublicProviderChannelMutationInput,
} from '#/lib/provider-channels-api.server'
import type {
  ProviderChannelMutationInput,
  ProviderChannelSafeRecord,
  ProviderChannelValidationError,
} from '#/lib/provider-channels.server'

type DashboardSession = { user: { id: string } } | null

type ManagementKeySummary = {
  canManageKeys: boolean
  disabledAt: Date | string | null
  expiresAt: Date | string | null
}

type DashboardProviderChannelDependencies = {
  listApiKeysForUser(userId: string): Promise<Array<ManagementKeySummary>>
  listProviderChannelsForOperator(): Promise<Array<ProviderChannelSafeRecord>>
  readCurrentSession(): Promise<DashboardSession>
  updateProviderChannelForOperator(
    id: string,
    input: ProviderChannelMutationInput,
  ): Promise<ProviderChannelSafeRecord | { error: ProviderChannelValidationError } | null>
}

const privateResponseHeaders = {
  'cache-control': 'private, no-store',
  vary: 'Cookie',
}

export function createProviderChannelDashboardApi(
  dependencies: DashboardProviderChannelDependencies,
) {
  return {
    async list(request: Request) {
      void request
      try {
        const access = await requireDashboardManagementAccess(dependencies)
        if (access) return access

        const channels = await dependencies.listProviderChannelsForOperator()
        return privateJson({
          data: channels.map(toProviderChannelApiRecord),
          object: 'list',
        })
      } catch {
        return privateError(
          503,
          'provider_channel_store_failed',
          'Provider channels are temporarily unavailable.',
        )
      }
    },

    async update(request: Request, id: string) {
      const originError = requireSameOriginMutation(request)
      if (originError) return privateResponse(originError)

      try {
        const access = await requireDashboardManagementAccess(dependencies)
        if (access) return access

        const parsed =
          await readJsonObjectBody<PublicProviderChannelMutationInput>(request)
        if (!parsed.ok) return privateResponse(parsed.response)

        const input = normalizeProviderChannelMutationInput(parsed.body)
        if (!input) {
          return privateError(
            400,
            'unknown_provider_channel_field',
            'Provider channel request contains an unsupported field.',
          )
        }

        const result = await dependencies.updateProviderChannelForOperator(id, input)
        if (!result) {
          return privateError(
            404,
            'provider_channel_not_found',
            'Provider channel not found.',
          )
        }
        if ('error' in result) {
          return privateError(
            400,
            result.error,
            `Provider channel is invalid: ${result.error}.`,
          )
        }
        return privateJson(toProviderChannelApiRecord(result))
      } catch {
        return privateError(
          503,
          'provider_channel_store_failed',
          'Provider channels are temporarily unavailable.',
        )
      }
    },
  }
}

export async function handleProviderChannelDashboardListRequest(request: Request) {
  return defaultDashboardApi.list(request)
}

export async function handleProviderChannelDashboardUpdateRequest(
  request: Request,
  id: string,
) {
  return defaultDashboardApi.update(request, id)
}

const defaultDashboardApi = createProviderChannelDashboardApi({
  async listApiKeysForUser(userId) {
    const { listApiKeysForUser } = await import('#/lib/api-keys.server')
    return listApiKeysForUser(userId)
  },
  async listProviderChannelsForOperator() {
    const { listProviderChannelsForOperator } = await import(
      '#/lib/provider-channels.server'
    )
    return listProviderChannelsForOperator()
  },
  async readCurrentSession() {
    const { readCurrentSession } = await import('#/lib/session.server')
    return readCurrentSession()
  },
  async updateProviderChannelForOperator(id, input) {
    const { updateProviderChannelForOperator } = await import(
      '#/lib/provider-channels.server'
    )
    return updateProviderChannelForOperator(id, input)
  },
})

async function requireDashboardManagementAccess(
  dependencies: Pick<
    DashboardProviderChannelDependencies,
    'listApiKeysForUser' | 'readCurrentSession'
  >,
) {
  const session = await dependencies.readCurrentSession()
  if (!session) {
    return privateError(401, API_ERROR_CODES.unauthorized, 'Unauthorized')
  }

  const keys = await dependencies.listApiKeysForUser(session.user.id)
  const now = Date.now()
  const hasActiveManagementKey = keys.some(
    (key) =>
      key.canManageKeys &&
      !key.disabledAt &&
      !isExpired(key.expiresAt, now),
  )
  if (!hasActiveManagementKey) {
    return privateError(
      403,
      'management_permission_required',
      'An active management key is required.',
    )
  }

  return null
}

function isExpired(value: Date | string | null, now: number) {
  if (!value) return false
  const timestamp = value instanceof Date ? value.getTime() : Date.parse(value)
  return !Number.isFinite(timestamp) || timestamp <= now
}

function privateJson(body: unknown, status = 200) {
  return Response.json(body, { headers: privateResponseHeaders, status })
}

function privateError(status: number, code: string, error: string) {
  return privateJson({ code, error }, status)
}

function privateResponse(response: Response) {
  const headers = new Headers(response.headers)
  headers.set('cache-control', privateResponseHeaders['cache-control'])
  headers.set('vary', privateResponseHeaders.vary)
  return new Response(response.body, {
    headers,
    status: response.status,
    statusText: response.statusText,
  })
}
