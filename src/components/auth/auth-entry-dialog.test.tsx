// @vitest-environment jsdom
import React, { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ signUp: vi.fn(), signIn: vi.fn(), social: vi.fn(), wallet: vi.fn(), runtimeProviders: vi.fn(), providers: [] as Array<'github' | 'google'>, navigate: vi.fn() }))
vi.mock('#/lib/wallet-auth.client', () => ({ signInWithMetaMask: mocks.wallet, WalletSignInError: class extends Error {} }))
vi.mock('@tanstack/react-router', () => ({
  Link: ({ to, children, ...props }: React.PropsWithChildren<{ to: string }>) => <a href={to} {...props}>{children}</a>,
  useNavigate: () => mocks.navigate,
}))
vi.mock('#/lib/auth-client', () => ({ authClient: { signUp: { email: mocks.signUp }, signIn: { email: mocks.signIn, social: mocks.social } } }))
vi.mock('#/lib/i18n', () => ({ useI18n: () => ({ t: (key: string) => key, locale: 'en' }) }))
vi.mock('#/lib/social-providers', () => ({ getConfiguredSocialProviders: () => mocks.providers }))
vi.mock('#/lib/social-provider-status', () => ({ getRuntimeSocialProviders: mocks.runtimeProviders }))
vi.mock('./email-notice', () => ({ EmailNotice: () => null }))
import { AuthEntryDialog } from './auth-entry-dialog'

let root: Root
let container: HTMLDivElement
beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })
  vi.clearAllMocks()
  window.history.replaceState({}, '', '/')
  mocks.providers = []
  mocks.runtimeProviders.mockImplementation(async () => mocks.providers)
  mocks.social.mockResolvedValue({ error: null })
  mocks.navigate.mockResolvedValue(undefined)
  mocks.signUp.mockResolvedValue({ data: {}, error: null })
  mocks.signIn.mockResolvedValue({ data: {}, error: null })
  mocks.wallet.mockResolvedValue(undefined)
  HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', '') }
  HTMLDialogElement.prototype.close = function () { this.removeAttribute('open') }
  container = document.createElement('div')
  document.body.append(container)
  root = createRoot(container)
})
afterEach(async () => {
  await act(async () => root.unmount())
  container.remove()
})
async function render(view: 'signUp' | 'signIn' = 'signUp') {
  await act(async () => root.render(<AuthEntryDialog initialView={view} />))
}
function input(name: string) {
  const element = container.querySelector<HTMLInputElement>(`input[name="${name}"]`)
  if (!element) throw new Error(`Missing input ${name}`)
  return element
}
async function submit() {
  await act(async () => { container.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })) })
}
function credentials() {
  input('email').value = 'preview@example.invalid'
  input('password').value = 'LocalPreview2026!'
}

describe('auth entry dialog', () => {
  it('explains an invitation-required OAuth callback without echoing the URL error', async () => {
    window.history.replaceState({}, '', '/login?error=An_invitation_is_required_to_create_an_account.')
    await render('signIn')

    expect(container.querySelector('[role=alert]')?.textContent).toBe('authEntry.invitationRequired')
    expect(container.textContent).not.toContain('An_invitation_is_required')
  })

  it('leaves generic OAuth callback errors to the email notice', async () => {
    window.history.replaceState({}, '', '/login?error=invalid_code')
    await render('signIn')

    expect(container.querySelector('[role=alert]')).toBeNull()
  })

  it('requires explicit agreement before registering', async () => {
    await render()
    credentials()
    await submit()
    expect(mocks.signUp).not.toHaveBeenCalled()
    expect(container.querySelector('[role=alert]')?.textContent).toContain('authEntry.acceptTerms')
  })
  it('supports optional names and sends the existing email registration contract', async () => {
    await render()
    credentials()
    input('legalAccepted').checked = true
    await submit()
    expect(mocks.signUp).toHaveBeenCalledWith({ name: 'preview', email: 'preview@example.invalid', password: 'LocalPreview2026!', callbackURL: '/login?verified=1' })
    expect(container.querySelector('[role=status]')?.textContent).toContain('authEntry.verifyEmail')
    expect(input('password').value).toBe('')
    expect(input('password').autocomplete).toBe('current-password')
    expect(mocks.navigate).not.toHaveBeenCalled()
  })
  it('combines supplied first and last names', async () => {
    await render()
    credentials()
    input('firstName').value = ' Ada '
    input('lastName').value = ' Lovelace '
    input('legalAccepted').checked = true
    await submit()
    expect(mocks.signUp.mock.calls[0][0].name).toBe('Ada Lovelace')
  })
  it('displays server rejection without claiming registration succeeded', async () => {
    mocks.signUp.mockResolvedValue({ error: { message: 'Invitation required' } })
    await render()
    credentials()
    input('legalAccepted').checked = true
    await submit()
    expect(container.querySelector('[role=alert]')?.textContent).toBe('Invitation required')
    expect(container.querySelector('[role=status]')).toBeNull()
    expect(input('password').autocomplete).toBe('new-password')
  })
  it('signs in through the real client contract and navigates home', async () => {
    await render('signIn')
    credentials()
    await submit()
    expect(mocks.signIn).toHaveBeenCalledWith({ email: 'preview@example.invalid', password: 'LocalPreview2026!' })
    expect(mocks.navigate).toHaveBeenCalledWith({ to: '/dashboard', hash: 'workspace-activity' })
  })
  it('keeps unconfigured social sign-in entrances visible but disabled', async () => {
    await render()
    const socialButtons = [...container.querySelectorAll<HTMLButtonElement>('.auth-entry-social button')]
    expect(socialButtons).toHaveLength(3)
    expect(socialButtons.slice(0, 2).every(button => button.disabled)).toBe(true)
    expect(socialButtons[2].disabled).toBe(false)
    expect(socialButtons[0].getAttribute('aria-label')).toMatch(/GitHub.*unavailable/i)
    expect(socialButtons[1].getAttribute('aria-label')).toMatch(/Google.*unavailable/i)
    expect(mocks.social).not.toHaveBeenCalled()
    expect([...container.querySelectorAll('.auth-entry-consent a')].map(a => a.getAttribute('href'))).toEqual(['/terms?locale=en', '/privacy?locale=en', '/model-terms?locale=en'])
  })
  it('navigates home only after the wallet is verified', async () => {
    await render()
    await act(async () => container.querySelector<HTMLButtonElement>('[aria-label*="MetaMask"]')!.click())
    expect(mocks.wallet).toHaveBeenCalledOnce()
    expect(mocks.navigate).toHaveBeenCalledWith({ to: '/dashboard', hash: 'workspace-activity' })
    mocks.wallet.mockRejectedValue(new Error('Invalid signature'))
    mocks.navigate.mockClear()
    await act(async () => container.querySelector<HTMLButtonElement>('[aria-label*="MetaMask"]')!.click())
    expect(mocks.navigate).not.toHaveBeenCalled()
    expect(container.querySelector('[role=alert]')).not.toBeNull()
  })
  it('shows pending wallet approval as recoverable guidance and permits explicit retry', async () => {
    mocks.wallet.mockRejectedValueOnce(Object.assign(new Error('pending'), { reason: 'pending' }))
    await render('signIn')
    const wallet = () => container.querySelector<HTMLButtonElement>('[aria-label*="MetaMask"]')!
    await act(async () => wallet().click())
    expect(container.querySelector('[role=status]')?.textContent).toBe('authEntry.wallet.pending')
    expect(container.querySelector('[role=alert]')).toBeNull()
    expect(wallet().disabled).toBe(false)
    expect(mocks.navigate).not.toHaveBeenCalled()
    await act(async () => wallet().click())
    expect(container.querySelector('[role=status]')).toBeNull()
    expect(mocks.navigate).toHaveBeenCalledWith({ to: '/dashboard', hash: 'workspace-activity' })
  })
  it('enables Google from runtime configuration even when the build-time list is empty', async () => {
    mocks.runtimeProviders.mockResolvedValue(['google'])
    await render()
    const google = container.querySelector<HTMLButtonElement>('[aria-label*="Google"]')!
    expect(google.disabled).toBe(false)
    expect(container.querySelector<HTMLButtonElement>('[aria-label*="GitHub"]')!.disabled).toBe(true)
    await act(async () => google.click())
    expect(mocks.social).toHaveBeenCalledWith({
      provider: 'google',
      callbackURL: new URL('/dashboard#workspace-activity', window.location.origin).href,
    })
  })
  it('disables stale build-time providers when runtime configuration removes them', async () => {
    mocks.providers = ['google']
    mocks.runtimeProviders.mockResolvedValue([])
    await render()
    expect(container.querySelector<HTMLButtonElement>('[aria-label*="Google"]')!.disabled).toBe(true)
  })
  it('fails closed when runtime provider discovery fails', async () => {
    mocks.providers = ['google']
    mocks.runtimeProviders.mockRejectedValue(new Error('Unavailable'))
    await render()
    expect(container.querySelector<HTMLButtonElement>('[aria-label*="Google"]')!.disabled).toBe(true)
  })
  it('returns both configured social registration and sign-in to the consumer home', async () => {
    mocks.providers = ['google']
    await render()
    const google = () => container.querySelector<HTMLButtonElement>('.auth-entry-social button[aria-label*="Google"]')!
    expect(google().disabled).toBe(false)
    await act(async () => google().click())
    expect(mocks.social).toHaveBeenLastCalledWith({ provider: 'google', callbackURL: new URL('/dashboard#workspace-activity', window.location.origin).href })
    await act(async () => container.querySelector<HTMLButtonElement>('.auth-entry-footer button')!.click())
    expect(mocks.navigate).toHaveBeenCalledWith({ to: '/login' })
    await act(async () => google().click())
    expect(mocks.social).toHaveBeenLastCalledWith({ provider: 'google', callbackURL: new URL('/dashboard#workspace-activity', window.location.origin).href })
  })
  it('clears password on view changes and restores scrolling on unmount', async () => {
    document.body.style.overflow = 'auto'
    await render()
    credentials()
    expect(document.body.style.overflow).toBe('hidden')
    await act(async () => container.querySelector<HTMLButtonElement>('.auth-entry-footer button')!.click())
    expect(mocks.navigate).toHaveBeenCalledWith({ to: '/login' })
    expect(input('password').value).toBe('')
    expect(input('password').autocomplete).toBe('current-password')
    await act(async () => root.render(null))
    expect(document.body.style.overflow).toBe('auto')
    document.body.style.overflow = ''
  })
})
