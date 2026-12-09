import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const read = (path: string) => readFileSync(path, 'utf8')

describe('consumer home navigation boundary', () => {
  it('lands authentication and completed onboarding on workspace Activity', () => {
    const sources = [
      read('src/components/command-palette.tsx'),
      read('src/components/auth/auth-page.tsx'),
      read('src/components/auth/auth-entry-dialog.tsx'),
      read('src/routes/onboarding.tsx'),
      read('src/components/onboarding/WizardShell.tsx'),
      read('src/components/onboarding/use-wizard-state.ts'),
    ]

    for (const source of sources) {
      expect(source).toContain('/dashboard')
      expect(source).toContain('workspace-activity')
    }
  })

  it('routes the restored Dashboard entry to workspace Activity while preserving the brand and account menu', () => {
    const source = read('src/components/site-header.tsx')
    expect(source).not.toContain('/workbench')
    expect(source).toContain('to="/dashboard"')
    expect(source).toContain('hash="workspace-activity"')
    expect(source).toContain("{t('dashboard.title')}")
    expect(source).toContain('{loggedIn ? <DashboardLink workspaceId={workspaceId} /> : null}')
    expect(source).toContain('className="home-brand" to="/"')
    expect(source).toContain('<HeaderAccountMenu />')
    expect(source).toContain('to="/models"')
  })

  it('retains Workbench only as a session-protected compatibility redirect', () => {
    const source = read('src/routes/workbench.tsx')
    expect(source).toContain("createFileRoute('/workbench')")
    expect(source).toContain("redirect({ to: '/login' })")
    expect(source).toContain("to: '/dashboard'")
    expect(source).toContain("hash: 'workspace-activity'")
    expect(source).not.toContain('WorkbenchPage')
    expect(source).not.toContain('getCreditWallet')
  })
})
