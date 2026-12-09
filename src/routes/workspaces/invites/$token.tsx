import { createFileRoute, Link } from '@tanstack/react-router'
import { useState } from 'react'

import { respondToWorkspaceInvite } from '#/lib/workspaces'

export const Route = createFileRoute('/workspaces/invites/$token')({
  head: () => ({
    meta: [
      { title: 'Workspace invitation · WheelRouter' },
      { name: 'robots', content: 'noindex,nofollow' },
    ],
  }),
  component: WorkspaceInvitationPage,
})

function WorkspaceInvitationPage() {
  const { token } = Route.useParams()
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<string | null>(null)

  async function decide(decision: 'accept' | 'reject') {
    setBusy(true)
    setMessage(null)
    try {
      const result = await respondToWorkspaceInvite({ data: { decision, token } })
      setMessage(
        result.status === 'accepted'
          ? 'Invitation accepted. The workspace is now available in your dashboard.'
          : 'Invitation declined.',
      )
    } catch {
      setMessage(
        'Sign in with the invited email address. The invitation may also be expired, revoked, or already used.',
      )
    } finally {
      setBusy(false)
    }
  }

  return (
    <main className="auth-page-shell">
      <section className="auth-card" data-workspace-invitation="true">
        <h1>Workspace invitation</h1>
        <p>Sign in with the invited email address, then accept or decline.</p>
        <div className="auth-actions">
          <button disabled={busy} onClick={() => void decide('accept')} type="button">
            Accept invitation
          </button>
          <button disabled={busy} onClick={() => void decide('reject')} type="button">
            Decline
          </button>
        </div>
        {message ? <p role="status">{message}</p> : null}
        <Link to="/login">Sign in</Link>
      </section>
    </main>
  )
}
