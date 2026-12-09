export function withWorkspaceId(href: string, workspaceId: string) {
  const [pathAndQuery, hash] = href.split('#', 2)
  const [path, query = ''] = pathAndQuery.split('?', 2)
  const params = new URLSearchParams(query)
  params.set('workspace_id', workspaceId)
  const suffix = hash === undefined ? '' : `#${hash}`

  return `${path}?${params.toString()}${suffix}`
}

export function buildWorkspacePlaygroundHref(
  model: string,
  workspaceId: string,
) {
  return withWorkspaceId(
    `/playground?model=${encodeURIComponent(model)}`,
    workspaceId,
  )
}

export const INVALID_WORKSPACE_SCOPE = '__invalid_workspace_scope__'

export function parseWorkspaceSearchId(value: unknown) {
  if (value === undefined) return undefined
  if (typeof value !== 'string') return INVALID_WORKSPACE_SCOPE
  const workspaceId = value.trim()
  return workspaceId.length > 0 && workspaceId.length <= 120
    ? workspaceId
    : INVALID_WORKSPACE_SCOPE
}
