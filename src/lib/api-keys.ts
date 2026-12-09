import { createServerFn } from '@tanstack/react-start'

import { isApiKeyWorkspaceNotFoundError } from '#/lib/api-key-errors'

export const listApiKeys = createServerFn({ method: 'GET' }).handler(
  async () => {
    const { listApiKeysForCurrentUser } = await import('#/lib/api-keys.server')
    const keys = await listApiKeysForCurrentUser()
    return keys.map(({ id: _internalId, ...key }) => ({ ...key, id: key.hash }))
  },
)

export const listApiKeyAuditEvents = createServerFn({ method: 'GET' }).handler(
  async () => {
    const { listApiKeyAuditEventsForCurrentUser } =
      await import('#/lib/api-keys.server')
    return listApiKeyAuditEventsForCurrentUser()
  },
)

export const createApiKey = createServerFn({ method: 'POST' })
  .validator(
    (
      input: {
        allowedModels?: string
        monthlyBudgetUsd?: string | null
        name?: string
        requestsPerMinute?: number | null
        tokensPerMinute?: number | null
        workspaceId?: string | null
      } = {},
    ) => input,
  )
  .handler(async ({ data }) => {
    const { createApiKeyForCurrentUser } = await import('#/lib/api-keys.server')
    const created = await createApiKeyForCurrentUser({
      allowedModels: data?.allowedModels,
      monthlyBudgetUsd: data?.monthlyBudgetUsd,
      name: data?.name,
      requestsPerMinute: data?.requestsPerMinute,
      tokensPerMinute: data?.tokensPerMinute,
      workspaceId: data?.workspaceId,
    })
    const { id: _internalId, ...publicCreated } = created
    return { ...publicCreated, id: created.hash }
  })

export const revokeApiKey = createServerFn({ method: 'POST' })
  .validator((input: { id: string; workspaceId: string | null }) => input)
  .handler(async ({ data }) => {
    const { resolveApiKeyIdByHashForCurrentUser, revokeApiKeyForCurrentUser } =
      await import('#/lib/api-keys.server')
    const internalId = await resolveApiKeyIdByHashForCurrentUser(
      data.id,
      data.workspaceId,
    )
    if (!internalId) return { error: 'API key not found.' }
    try {
      return await revokeApiKeyForCurrentUser(internalId, data.workspaceId)
    } catch (error) {
      if (isApiKeyWorkspaceNotFoundError(error)) {
        return { error: 'API key not found.' }
      }
      throw error
    }
  })

export const setApiKeyDisabled = createServerFn({ method: 'POST' })
  .validator(
    (input: { id: string; disabled: boolean; workspaceId: string | null }) =>
      input,
  )
  .handler(async ({ data }) => {
    const {
      resolveApiKeyIdByHashForCurrentUser,
      setApiKeyDisabledForCurrentUser,
    } = await import('#/lib/api-keys.server')
    const internalId = await resolveApiKeyIdByHashForCurrentUser(
      data.id,
      data.workspaceId,
    )
    if (!internalId) return { error: 'API key not found.' }
    let result
    try {
      result = await setApiKeyDisabledForCurrentUser(
        internalId,
        data.disabled,
        data.workspaceId,
      )
    } catch (error) {
      if (isApiKeyWorkspaceNotFoundError(error)) {
        return { error: 'API key not found.' }
      }
      throw error
    }
    return 'error' in result ? result : { ...result, id: data.id }
  })

export const setApiKeyMonthlyCap = createServerFn({ method: 'POST' })
  .validator(
    (input: {
      id: string
      monthlyBudgetUsd: string | null
      workspaceId: string | null
    }) => input,
  )
  .handler(async ({ data }) => {
    const {
      resolveApiKeyIdByHashForCurrentUser,
      setApiKeyMonthlyCapForCurrentUser,
    } = await import('#/lib/api-keys.server')
    const internalId = await resolveApiKeyIdByHashForCurrentUser(
      data.id,
      data.workspaceId,
    )
    if (!internalId) return { error: 'API key not found.' }
    let result
    try {
      result = await setApiKeyMonthlyCapForCurrentUser(
        internalId,
        data.monthlyBudgetUsd,
        data.workspaceId,
      )
    } catch (error) {
      if (isApiKeyWorkspaceNotFoundError(error)) {
        return { error: 'API key not found.' }
      }
      throw error
    }
    return 'error' in result ? result : { ...result, id: data.id }
  })
