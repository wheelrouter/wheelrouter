import { createServerFn } from '@tanstack/react-start'

const PRIVATE_RESPONSE_HEADERS = { 'Cache-Control': 'private, no-store' }

function privateError(message: string, status: number) {
  return new Response(message, { headers: PRIVATE_RESPONSE_HEADERS, status })
}

function normalizeWorkspaceUsageInput(input: unknown) {
  if (
    input === null ||
    typeof input !== 'object' ||
    Array.isArray(input) ||
    Object.keys(input).some((key) => key !== 'workspaceId')
  ) {
    return { workspaceId: '' }
  }

  const value = (input as Record<string, unknown>).workspaceId
  const workspaceId = typeof value === 'string' ? value.trim() : ''
  return {
    workspaceId:
      workspaceId.length >= 1 && workspaceId.length <= 120 ? workspaceId : '',
  }
}

async function requirePrivateSession() {
  const [{ setResponseHeader }, { readCurrentSession }] = await Promise.all([
    import('@tanstack/react-start/server'),
    import('#/lib/session.server'),
  ])

  setResponseHeader('Cache-Control', 'private, no-store')
  const session = await readCurrentSession()
  if (!session) throw privateError('Unauthorized', 401)
  return session
}

export const getWorkspaceUsageAggregate = createServerFn({ method: 'GET' })
  .validator(normalizeWorkspaceUsageInput)
  .handler(async ({ data }) => {
    const session = await requirePrivateSession()
    if (!data.workspaceId) {
      throw privateError('Workspace not found', 404)
    }

    const { getWorkspaceUsageAggregateForUser } = await import(
      '#/lib/usage.server'
    )
    const result = await getWorkspaceUsageAggregateForUser(
      session.user.id,
      data.workspaceId,
    )
    if ('error' in result) {
      throw privateError('Workspace not found', 404)
    }

    return {
      requests30d: result.requests30d,
      totalCostMicroUsd30d: result.totalCostMicroUsd30d,
      totalTokens30d: result.totalTokens30d,
      unknownCostRequests: result.unknownCostRequests,
      workspaceId: result.workspaceId,
      workspaceName: result.workspaceName,
    }
  })
