export const WORKSPACE_SECTION_ORDER = ['workspace-activity','workspace-logs','api-keys','files','guardrails','byok','router-sim','presets','plugins','observability','classifiers','settings'] as const

export function isWorkspaceSection(section: string) {
  return section === 'workspace-overview' || WORKSPACE_SECTION_ORDER.some((id) => id === section) || section === 'members' || section === 'routing-simulator'
}

export function resolveDashboardSection(current: string, requested: string) {
  if (requested === 'workspace-overview') return 'workspace-activity'
  if (isWorkspaceSection(current)) {
    if (requested === 'usage') return 'workspace-activity'
    if (requested === 'logs') return 'workspace-logs'
  }
  return requested
}

export function matchesWorkspaceKeySearch(key: { name: string; keyPrefix: string; keyLast4: string }, input: string) {
  const query = input.trim().toLowerCase()
  if (!query) return true
  if ([key.name,key.keyPrefix,key.keyLast4].some(value => value.toLowerCase().includes(query))) return true
  return query.startsWith(key.keyPrefix.toLowerCase()) && query.endsWith(key.keyLast4.toLowerCase())
}
