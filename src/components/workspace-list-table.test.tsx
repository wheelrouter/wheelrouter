// @vitest-environment jsdom
import { fireEvent, render, screen, cleanup } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { WorkspaceListTable } from './workspace-list-table'
vi.mock('#/lib/i18n', () => ({ useI18n: () => ({ locale: 'en', t: (key: string) => key }) }))
afterEach(cleanup)
describe('workspace list', () => {
  it('counts keys per workspace, assigns legacy keys to default, and preserves zero budgets', () => {
    const open = vi.fn(), keys = vi.fn(), settings = vi.fn()
    const base = { description: null, daily_budget: null, weekly_budget: null, lifetime_budget: null }
    render(<WorkspaceListTable workspaces={[{ ...base, id: 'default', name: 'Default', monthly_budget: 0 }, { ...base, id: 'team', name: 'Team', monthly_budget: null }]} keys={[{workspaceId:null},{workspaceId:'default'},{workspaceId:'team'}]} defaultWorkspaceId="default" onOpen={open} onKeys={keys} onSettings={settings} />)
    expect(screen.getByRole('button',{name:'Default: workspaceList.keys'}).textContent).toBe('2')
    expect(screen.getByRole('button',{name:'Team: workspaceList.keys'}).textContent).toBe('1')
    expect(screen.getByText('$0.00 workspaceList.monthly')).toBeTruthy()
    fireEvent.click(screen.getByRole('button',{name:'Team'})); expect(open).toHaveBeenCalledWith('team')
    fireEvent.click(screen.getByRole('button',{name:'Team: workspaceList.keys'})); expect(keys).toHaveBeenCalledWith('team')
  })
  it('does not invent a workspace for an empty response', () => {
    render(<WorkspaceListTable workspaces={[]} keys={[]} defaultWorkspaceId={undefined} onOpen={vi.fn()} onKeys={vi.fn()} onSettings={vi.fn()} />)
    expect(screen.getByText('workspaceList.empty')).toBeTruthy()
    expect(screen.queryByRole('button',{name:'Default Workspace'})).toBeNull()
  })
})
