import { readFileSync } from 'node:fs'

import { beforeEach, describe, expect, it, vi } from 'vitest'

const serverFnMocks = vi.hoisted(() => ({
  options: [] as unknown[],
}))

const sessionMocks = vi.hoisted(() => ({
  readCurrentSession: vi.fn(),
}))

const headerMocks = vi.hoisted(() => ({
  setResponseHeader: vi.fn(),
}))

const usageMocks = vi.hoisted(() => ({
  getBillingUsageAttributionForCurrentUser: vi.fn(),
  getGenerationForUser: vi.fn(),
  getWorkspaceBillingAggregateForUser: vi.fn(),
  getWorkspaceUsageAggregateForUser: vi.fn(),
  listUsageEventsForCurrentUser: vi.fn(),
}))

vi.mock('@tanstack/react-start', () => ({
  createServerFn: (options: unknown) => {
    serverFnMocks.options.push(options)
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

vi.mock('@tanstack/react-start/server', () => headerMocks)
vi.mock('#/lib/session.server', () => sessionMocks)
vi.mock('#/lib/usage.server', () => usageMocks)

const { getWorkspaceUsageAggregate } = await import('#/lib/workspace-usage')

type WorkspaceUsageServerFunction = (options: {
  data: unknown
}) => Promise<unknown>

const invoke = (data: unknown) =>
  (getWorkspaceUsageAggregate as WorkspaceUsageServerFunction)({ data })

const expectPrivateResponse = (response: unknown, status: number) => {
  expect(response).toBeInstanceOf(Response)
  const privateResponse = response as Response
  expect(privateResponse).toMatchObject({ status })
  expect(privateResponse.headers.get('Cache-Control')).toBe('private, no-store')
}

describe('Workspace usage aggregate server-function facade', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    sessionMocks.readCurrentSession.mockResolvedValue({
      user: { id: 'user-123' },
    })
    usageMocks.getWorkspaceUsageAggregateForUser.mockResolvedValue({
      requests30d: 12,
      totalCostMicroUsd30d: 34,
      totalTokens30d: 56,
      unknownCostRequests: 2,
      workspaceId: 'workspace-1',
      workspaceName: 'Workspace One',
    })
  })

  it('exports one GET createServerFn facade', () => {
    expect(serverFnMocks.options).toEqual([{ method: 'GET' }])
  })

  it('rejects unauthenticated callers with a private 401 before the core read', async () => {
    sessionMocks.readCurrentSession.mockResolvedValueOnce(null)

    const error = await invoke({ workspaceId: 'workspace-1' }).catch(
      (caught) => caught as Response,
    )

    expectPrivateResponse(error, 401)
    expect(
      usageMocks.getWorkspaceUsageAggregateForUser,
    ).not.toHaveBeenCalled()
  })

  it('trims the closed workspace id input and returns the exact core DTO', async () => {
    const result = await invoke({ workspaceId: ' workspace-1 ' })

    expect(result).toEqual({
      requests30d: 12,
      totalCostMicroUsd30d: 34,
      totalTokens30d: 56,
      unknownCostRequests: 2,
      workspaceId: 'workspace-1',
      workspaceName: 'Workspace One',
    })
    expect(usageMocks.getWorkspaceUsageAggregateForUser).toHaveBeenCalledOnce()
    expect(usageMocks.getWorkspaceUsageAggregateForUser).toHaveBeenCalledWith(
      'user-123',
      'workspace-1',
    )
    expect(headerMocks.setResponseHeader).toHaveBeenCalledWith(
      'Cache-Control',
      'private, no-store',
    )
  })

  it('rejects extra input fields as the same private 404 without calling the core', async () => {
    const error = await invoke({
      ignored: 'must-not-be-ignored',
      workspaceId: 'workspace-1',
    }).catch((caught) => caught as Response)

    expectPrivateResponse(error, 404)
    expect(
      usageMocks.getWorkspaceUsageAggregateForUser,
    ).not.toHaveBeenCalled()
  })

  it.each([
    null,
    [],
    {},
    { workspaceId: 1 },
    { workspaceId: '' },
    { workspaceId: '   ' },
    { workspaceId: 'x'.repeat(121) },
  ])('maps malformed input %# to the same private 404 without a core read', async (input) => {
    const error = await invoke(input).catch((caught) => caught as Response)

    expectPrivateResponse(error, 404)
    expect(
      usageMocks.getWorkspaceUsageAggregateForUser,
    ).not.toHaveBeenCalled()
  })

  it('maps a hidden core result to the same private 404', async () => {
    usageMocks.getWorkspaceUsageAggregateForUser.mockResolvedValueOnce({
      error: 'not_found',
    })

    const error = await invoke({ workspaceId: 'workspace-hidden' }).catch(
      (caught) => caught as Response,
    )

    expectPrivateResponse(error, 404)
    expect(usageMocks.getWorkspaceUsageAggregateForUser).toHaveBeenCalledWith(
      'user-123',
      'workspace-hidden',
    )
  })

  it('depends only on the narrow aggregate core and no broader usage or Workspace readers', async () => {
    const source = readFileSync(
      new URL('./workspace-usage.ts', import.meta.url),
      'utf8',
    )

    expect(source).toContain('getWorkspaceUsageAggregateForUser')
    expect(source).not.toContain('getWorkspaceBillingAggregateForUser')
    expect(source).not.toContain('getBillingUsageAttributionForCurrentUser')
    expect(source).not.toContain('listUsageEventsForCurrentUser')
    expect(source).not.toContain('getGenerationForUser')
    expect(source).not.toContain('ensureDefaultWorkspaceForUser')

    await invoke({ workspaceId: 'workspace-1' })

    expect(
      usageMocks.getWorkspaceUsageAggregateForUser,
    ).toHaveBeenCalledOnce()
    expect(
      usageMocks.getWorkspaceBillingAggregateForUser,
    ).not.toHaveBeenCalled()
    expect(
      usageMocks.getBillingUsageAttributionForCurrentUser,
    ).not.toHaveBeenCalled()
    expect(usageMocks.listUsageEventsForCurrentUser).not.toHaveBeenCalled()
    expect(usageMocks.getGenerationForUser).not.toHaveBeenCalled()
  })
})
