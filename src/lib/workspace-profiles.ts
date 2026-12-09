import { createServerFn } from '@tanstack/react-start'

const PRIVATE_RESPONSE_HEADERS = { 'Cache-Control': 'private, no-store' }

function privateError(message: string, status: number) {
  return new Response(message, { headers: PRIVATE_RESPONSE_HEADERS, status })
}

function readInputRecord(input: unknown): Record<string, unknown> {
  return input !== null && typeof input === 'object' && !Array.isArray(input)
    ? (input as Record<string, unknown>)
    : {}
}

function normalizeWorkspaceLookup(input: unknown) {
  const value = readInputRecord(input).workspaceId
  const workspaceId = typeof value === 'string' ? value.trim() : ''
  return {
    workspaceId:
      workspaceId.length >= 1 && workspaceId.length <= 120 ? workspaceId : '',
  }
}

function normalizeProfilePageInput(input: unknown) {
  const record = readInputRecord(input)
  const limit = record.limit
  const offset = record.offset
  return {
    limit: Number.isSafeInteger(limit)
      ? Math.min(100, Math.max(1, limit as number))
      : 50,
    offset: Number.isSafeInteger(offset) ? Math.max(0, offset as number) : 0,
  }
}

async function requirePrivateSession() {
  const [{ setResponseHeader }, { readCurrentSession }] = await Promise.all([
    import('@tanstack/react-start/server'),
    import('#/lib/session.server'),
  ])

  setResponseHeader('Cache-Control', 'private, no-store')
  const session = await readCurrentSession()
  if (!session) {
    throw privateError('Unauthorized', 401)
  }
  return session
}

export const getWorkspaceProfile = createServerFn({ method: 'GET' })
  .validator(normalizeWorkspaceLookup)
  .handler(async ({ data }) => {
    const session = await requirePrivateSession()
    if (!data.workspaceId) {
      throw privateError('Workspace not found', 404)
    }
    const { getOpenRouterWorkspaceProfileForUser } = await import(
      '#/lib/workspaces.server'
    )
    const result = await getOpenRouterWorkspaceProfileForUser(
      session.user.id,
      data.workspaceId,
    )

    if (!result) {
      throw privateError('Workspace not found', 404)
    }

    return result
  })

export const listWorkspaceProfiles = createServerFn({ method: 'GET' })
  .validator(normalizeProfilePageInput)
  .handler(async ({ data }) => {
    const session = await requirePrivateSession()
    const { listOpenRouterWorkspaceProfilesForUser } = await import(
      '#/lib/workspaces.server'
    )

    return listOpenRouterWorkspaceProfilesForUser(session.user.id, data)
  })
