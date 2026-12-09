import { describe, expect, it } from 'vitest'

import {
  buildWorkspacePlaygroundHref,
  INVALID_WORKSPACE_SCOPE,
  parseWorkspaceSearchId,
  withWorkspaceId,
} from '#/lib/workspace-navigation'

describe('workspace-aware navigation', () => {
  it('keeps model and recovery parameters while adding the selected workspace', () => {
    expect(
      withWorkspaceId(
        '/playground?model=vendor%2Fmodel&scope_repair_status=saved',
        'workspace-b',
      ),
    ).toBe(
      '/playground?model=vendor%2Fmodel&scope_repair_status=saved&workspace_id=workspace-b',
    )
  })

  it('builds a Playground model handoff in the selected workspace', () => {
    expect(buildWorkspacePlaygroundHref('vendor/model:free', 'workspace-b')).toBe(
      '/playground?model=vendor%2Fmodel%3Afree&workspace_id=workspace-b',
    )
  })

  it('distinguishes an omitted workspace from an explicitly invalid scope', () => {
    expect(parseWorkspaceSearchId(undefined)).toBeUndefined()
    expect(parseWorkspaceSearchId('   ')).toBe(INVALID_WORKSPACE_SCOPE)
    expect(parseWorkspaceSearchId('x'.repeat(121))).toBe(INVALID_WORKSPACE_SCOPE)
    expect(parseWorkspaceSearchId(' workspace-b ')).toBe('workspace-b')
  })
})
