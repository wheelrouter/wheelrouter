// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { EmailNotice } from './email-notice'

vi.mock('#/lib/i18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }))
afterEach(() => {
  cleanup()
  window.history.replaceState({}, '', '/')
})

describe('account email link feedback', () => {
  it('defers invitation-required feedback to the parent auth dialog', () => {
    window.history.replaceState({}, '', '/login?error=An_invitation_is_required_to_create_an_account.')
    render(<EmailNotice />)
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('explains a missing OAuth state as a login restart, not an invalid email link', () => {
    window.history.replaceState({}, '', '/login?error=state_not_found')
    render(<EmailNotice />)
    expect(screen.getByRole('alert').textContent).toBe('authEmail.restartLogin')
  })
  it('explains cancelled provider authorization', () => {
    window.history.replaceState({}, '', '/login?error=access_denied')
    render(<EmailNotice />)
    expect(screen.getByRole('alert').textContent).toBe('authEmail.oauthDenied')
  })
  it('prioritizes an expired-token error over a success callback flag', () => {
    window.history.replaceState({}, '', '/login?verified=1&error=TOKEN_EXPIRED')
    render(<EmailNotice />)
    expect(screen.getByRole('alert').textContent).toBe('authEmail.expired')
    expect(screen.queryByRole('status')).toBeNull()
  })
})
