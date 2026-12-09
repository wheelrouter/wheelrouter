import { beforeEach, describe, expect, it, vi } from 'vitest'

import { ApiKeyWorkspaceNotFoundError } from '#/lib/api-key-errors'

const apiKeyMocks = vi.hoisted(() => ({
  resolveApiKeyIdByHashForCurrentUser: vi.fn(),
  revokeApiKeyForCurrentUser: vi.fn(),
  setApiKeyDisabledForCurrentUser: vi.fn(),
  setApiKeyMonthlyCapForCurrentUser: vi.fn(),
}))

vi.mock('@tanstack/react-start', () => ({
  createServerFn: () => {
    let validate = (input: unknown) => input
    const builder = {
      handler: (
        handler: (options: { data: unknown }) => Promise<unknown>,
      ) =>
        async (options: { data: unknown }) =>
          handler({ data: validate(options.data) }),
      validator: (validator: (input: unknown) => unknown) => {
        validate = validator
        return builder
      },
    }
    return builder
  },
}))

vi.mock('#/lib/api-keys.server', () => apiKeyMocks)

const { revokeApiKey, setApiKeyDisabled, setApiKeyMonthlyCap } = await import(
  '#/lib/api-keys'
)

type DashboardServerFunction = (options: {
  data: unknown
}) => Promise<unknown>

const cases = [
  {
    data: { id: 'hash-1', workspaceId: 'workspace-1' },
    mutation: apiKeyMocks.revokeApiKeyForCurrentUser,
    name: 'revokeApiKey',
    serverFunction: revokeApiKey,
  },
  {
    data: { disabled: true, id: 'hash-1', workspaceId: 'workspace-1' },
    mutation: apiKeyMocks.setApiKeyDisabledForCurrentUser,
    name: 'setApiKeyDisabled',
    serverFunction: setApiKeyDisabled,
  },
  {
    data: {
      id: 'hash-1',
      monthlyBudgetUsd: '25',
      workspaceId: 'workspace-1',
    },
    mutation: apiKeyMocks.setApiKeyMonthlyCapForCurrentUser,
    name: 'setApiKeyMonthlyCap',
    serverFunction: setApiKeyMonthlyCap,
  },
] as const

const invoke = (serverFunction: unknown, data: unknown) =>
  (serverFunction as DashboardServerFunction)({ data })

describe('Dashboard API-key mutation non-enumeration', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    apiKeyMocks.resolveApiKeyIdByHashForCurrentUser.mockResolvedValue(
      'internal-key-1',
    )
  })

  it.each(cases)(
    '$name maps resolver misses and final workspace misses to the same error',
    async ({ data, mutation, serverFunction }) => {
      apiKeyMocks.resolveApiKeyIdByHashForCurrentUser.mockResolvedValueOnce(
        undefined,
      )

      const resolverMiss = await invoke(serverFunction, data)
      expect(mutation).not.toHaveBeenCalled()

      mutation.mockRejectedValueOnce(new ApiKeyWorkspaceNotFoundError())
      const finalMutationMiss = await invoke(serverFunction, data)

      expect(resolverMiss).toEqual({ error: 'API key not found.' })
      expect(finalMutationMiss).toEqual(resolverMiss)
    },
  )

  it.each(cases)(
    '$name propagates unrelated resolver and final-mutation errors',
    async ({ data, mutation, serverFunction }) => {
      const resolverError = new Error('resolver failed')
      apiKeyMocks.resolveApiKeyIdByHashForCurrentUser.mockRejectedValueOnce(
        resolverError,
      )
      await expect(invoke(serverFunction, data)).rejects.toBe(resolverError)

      const mutationError = new Error('mutation failed')
      mutation.mockRejectedValueOnce(mutationError)
      await expect(invoke(serverFunction, data)).rejects.toBe(mutationError)
    },
  )

  it.each(cases)(
    '$name preserves malformed identity-validator behavior',
    async ({ mutation, serverFunction }) => {
      await expect(invoke(serverFunction, undefined)).rejects.toBeInstanceOf(
        TypeError,
      )
      expect(apiKeyMocks.resolveApiKeyIdByHashForCurrentUser).not.toHaveBeenCalled()
      expect(mutation).not.toHaveBeenCalled()
    },
  )
})
