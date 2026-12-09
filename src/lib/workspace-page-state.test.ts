import { describe, expect, it } from 'vitest'
import { WORKSPACE_SECTION_ORDER, isWorkspaceSection, matchesWorkspaceKeySearch, resolveDashboardSection } from './workspace-page-state'
import { workspacePages } from '../components/workspace-navigation'

describe('workspace navigation', () => {
  it('preserves the reference order and keeps members outside the primary navigation', () => {
    expect(WORKSPACE_SECTION_ORDER).toEqual(['workspace-activity','workspace-logs','api-keys','files','guardrails','byok','router-sim','presets','plugins','observability','classifiers','settings'])
    expect(new Set(WORKSPACE_SECTION_ORDER).size).toBe(12)
    expect(workspacePages.map(page => page.id)).toEqual(WORKSPACE_SECTION_ORDER)
  })
  it('keeps activity and logs in workspace context while preserving account entry points', () => {
    expect(resolveDashboardSection('api-keys','usage')).toBe('workspace-activity')
    expect(resolveDashboardSection('workspace-activity','logs')).toBe('workspace-logs')
    expect(resolveDashboardSection('profile','usage')).toBe('usage')
    expect(resolveDashboardSection('api-keys','workspaces')).toBe('workspaces')
    expect(isWorkspaceSection('workspace-logs')).toBe(true)
    expect(isWorkspaceSection('workspace-overview')).toBe(true)
    expect(resolveDashboardSection('profile', 'workspace-overview')).toBe('workspace-activity')
  })
})
describe('key search', () => {
  const key = {name:'Production',keyPrefix:'sk-agw_abcdef',keyLast4:'z123'}
  it('matches names, masked keys, and pasted keys without needing stored plaintext', () => {
    for (const query of ['prod',' ABCDEF ','sk-agw_abcdef...z123','sk-agw_abcdef-secret-z123','']) expect(matchesWorkspaceKeySearch(key,query)).toBe(true)
    expect(matchesWorkspaceKeySearch(key,'sk-agw_abcdef-secret-other')).toBe(false)
  })
})
