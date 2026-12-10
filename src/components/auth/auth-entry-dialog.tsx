import { Link, useNavigate } from '@tanstack/react-router'
import { createClientOnlyFn } from '@tanstack/react-start'
import { providerIcons } from '@better-auth-ui/react'
import { Eye, EyeOff, X } from 'lucide-react'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { authClient } from '#/lib/auth-client'
import { parseAuthEntryErrorFromUrl } from '#/lib/auth-entry-error'
import { useI18n } from '#/lib/i18n'
import { getRuntimeSocialProviders } from '#/lib/social-provider-status'
import { EmailNotice } from './email-notice'
import './auth-entry-dialog.css'

type AuthView = 'signUp' | 'signIn'

type WalletSignInFailure = Error & {
  reason: 'missing' | 'rejected' | 'pending' | 'failed'
}

const signInWithMetaMask = createClientOnlyFn(async () => {
  const walletAuth = await import('#/lib/wallet-auth.client')
  await walletAuth.signInWithMetaMask()
})

function isWalletSignInFailure(error: unknown): error is WalletSignInFailure {
  return error instanceof Error
    && 'reason' in error
    && ['missing', 'rejected', 'pending', 'failed'].includes(String(error.reason))
}

// A route-backed native dialog keeps direct auth links, browser history, focus
// containment, Escape, and background inertness working without a second router.
export function AuthEntryDialog({ initialView }: { initialView: AuthView }) {
  const { t, locale } = useI18n()
  const navigate = useNavigate()
  const dialogRef = useRef<HTMLDialogElement>(null)
  const [view, setView] = useState(initialView)
  const [visiblePassword, setVisiblePassword] = useState(false)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const signUp = view === 'signUp'
  const [configuredProviders, setConfiguredProviders] = useState<Array<'google' | 'github' | 'wechat' | 'slack'>>([])
  const legalUrls = { terms: '/terms', privacy: '/privacy', models: '/model-terms' } as const

  useEffect(() => {
    let active = true
    void getRuntimeSocialProviders()
      .then(providers => { if (active) setConfiguredProviders(providers) })
      .catch(() => { if (active) setConfiguredProviders([]) })
    return () => { active = false }
  }, [])

  useEffect(() => {
    const dialog = dialogRef.current
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    dialog?.showModal()
    return () => {
      dialog?.close()
      document.body.style.overflow = previousOverflow
    }
  }, [])

  useEffect(() => {
    const callbackError = parseAuthEntryErrorFromUrl(window.location.href)
    if (callbackError !== 'invitation_required') return
    setError(t('authEntry.invitationRequired'))
  }, [t])

  function close() {
    void navigate({ to: '/' }).then(() => {
      requestAnimationFrame(() => document.querySelector<HTMLElement>('.home-signup')?.focus())
    })
  }

  function switchView(nextView: AuthView) {
    setView(nextView)
    setVisiblePassword(false)
    setError('')
    setNotice('')
    void navigate({ to: nextView === 'signIn' ? '/login' : '/register' })
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending) return
    const data = new FormData(event.currentTarget)
    if (signUp && data.get('legalAccepted') !== 'on') {
      setError(t('authEntry.acceptTerms'))
      return
    }
    const email = String(data.get('email') ?? '').trim()
    const password = String(data.get('password') ?? '')
    const name = [data.get('firstName'), data.get('lastName')]
      .map(value => String(value ?? '').trim()).filter(Boolean).join(' ') || email.split('@')[0]
    setError('')
    setNotice('')
    setPending(true)
    try {
      const result = signUp
        ? await authClient.signUp.email({ name, email, password, callbackURL: '/login?verified=1' })
        : await authClient.signIn.email({ email, password })
      if (result.error) {
        setError(result.error.message || t('authEntry.error'))
        return
      }
      if (signUp) {
        setView('signIn')
        setVisiblePassword(false)
        setNotice(t('authEntry.verifyEmail'))
      } else {
        await navigate({ to: '/dashboard', hash: 'workspace-activity' })
      }
    } catch {
      setError(t('authEntry.error'))
    } finally {
      setPending(false)
    }
  }

  async function socialSignIn(provider: 'github' | 'google' | 'wechat' | 'slack') {
    if (pending) return
    setError('')
    setNotice('')
    setPending(true)
    try {
      const result = await authClient.signIn.social({
        provider,
        callbackURL: new URL('/dashboard#workspace-activity', window.location.origin).href,
      })
      if (result.error) setError(result.error.message || t('authEntry.error'))
    } catch {
      setError(t('authEntry.error'))
    } finally {
      setPending(false)
    }
  }

  async function walletSignIn() {
    if (pending) return
    setError('')
    setNotice('')
    setPending(true)
    try {
      await signInWithMetaMask()
      await navigate({ to: '/dashboard', hash: 'workspace-activity' })
    } catch (error) {
      if (isWalletSignInFailure(error) && error.reason === 'pending') {
        setNotice(t('authEntry.wallet.pending'))
      } else {
        setError(isWalletSignInFailure(error)
          ? error.reason === 'failed' && error.message !== 'failed' ? error.message : t(`authEntry.wallet.${error.reason}`)
          : t('authEntry.error'))
      }
    } finally {
      setPending(false)
    }
  }

  function legalLink(key: keyof typeof legalUrls) {
    return <a href={`${legalUrls[key]}?locale=${locale}`} target="_blank" rel="noopener noreferrer">{t(`authEntry.${key}`)}</a>
  }

  return (
    <dialog ref={dialogRef} className="auth-entry-dialog" aria-labelledby="auth-entry-title"
      onCancel={event => { event.preventDefault(); close() }}
      onClick={event => {
        if (event.target !== event.currentTarget) return
        const bounds = event.currentTarget.getBoundingClientRect()
        if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) close()
      }}>
      <button data-slot="auth-entry-button" type="button" className="auth-entry-close" onClick={close} aria-label={t('authEntry.close')}><X size={16} /></button>
      <div className="auth-entry-body">
        <h1 id="auth-entry-title" tabIndex={-1} autoFocus>{t(signUp ? 'authEntry.signUp' : 'authEntry.signIn')}</h1>
        <div className="auth-entry-social" aria-label={t('authEntry.social')}>
          {(['github', 'google'] as const).map(provider => {
            const Icon = providerIcons[provider]
            const enabled = configuredProviders.includes(provider)
            const name = provider === 'github' ? 'GitHub' : 'Google'
            return <button data-slot="auth-entry-button" key={provider} type="button" disabled={!enabled || pending}
              aria-label={`${t('authEntry.with')} ${name}${enabled ? '' : ` (${t('authEntry.unavailable')})`}`}
              title={enabled ? name : `${name}: ${t('authEntry.unavailable')}`}
              onClick={() => void socialSignIn(provider)}><Icon /></button>
          })}
          <button data-slot="auth-entry-button" type="button" disabled={pending} title="MetaMask"
            aria-label={`${t('authEntry.with')} MetaMask`} onClick={() => void walletSignIn()}>
            <svg viewBox="0 0 32 32" aria-hidden="true"><path fill="#e2761b" d="m29 3-11 8 2-5zM3 3l11 8-2-5z"/><path fill="#f6851b" d="m5 24 5-2 4 3h4l4-3 5 2-2 5-7-2h-4l-7 2zM3 3l11 8-4 11-5 2-2-8zm26 0-11 8 4 11 5 2 2-8z"/><path fill="#763d16" d="m3 3 2 12 5-3 4-1zm26 0-2 12-5-3-4-1z"/><path fill="#e4761b" d="m10 12 4-1-1 8-4-2zm12 0-4-1 1 8 4-2z"/><path fill="#233447" d="m10 16 3 1-2 2zm12 0-3 1 2 2z"/><path fill="#cd6116" d="m14 11 4 0 1 8-1 6h-4l-1-6z"/><path fill="#c0ad9e" d="m10 22 4 1 4 0 4-1-4 5h-4z"/><path fill="#161616" d="m13 21 6 0-1 3h-4z"/></svg>
          </button>
          {(['wechat', 'slack'] as const).filter(provider => configuredProviders.includes(provider)).map(provider => {
            const Icon = providerIcons[provider]
            return <button data-slot="auth-entry-button" key={provider} type="button" disabled={pending} aria-label={`${t('authEntry.with')} ${provider}`} onClick={() => void socialSignIn(provider)}><Icon /></button>
          })}
        </div>
        <div className="auth-entry-divider"><span>{t('authEntry.or')}</span></div>
        <EmailNotice />
        {error && <p className="auth-entry-message auth-entry-error" role="alert">{error}</p>}
        {notice && <p className="auth-entry-message" role="status">{notice}</p>}
        <form key={view} className="auth-entry-form" onSubmit={submit}>
          {signUp && <div className="auth-entry-names">
            {(['firstName', 'lastName'] as const).map(field => <label key={field}>
              <span className="auth-entry-label">{t(`authEntry.${field}`)}<span>{t('authEntry.optional')}</span></span>
              <input name={field} autoComplete={field === 'firstName' ? 'given-name' : 'family-name'} placeholder={t(`authEntry.${field}`)} disabled={pending} maxLength={100} />
            </label>)}
          </div>}
          <label><span className="auth-entry-label">{t('authEntry.email')}</span>
            <input name="email" type="email" autoComplete="email" placeholder={t('authEntry.emailPlaceholder')} required disabled={pending} />
          </label>
          <label><span className="auth-entry-label">{t('authEntry.password')}</span>
            <span className="auth-entry-password">
              <input aria-label={t('authEntry.password')} name="password" type={visiblePassword ? 'text' : 'password'} autoComplete={signUp ? 'new-password' : 'current-password'} minLength={signUp ? 8 : undefined} maxLength={signUp ? 128 : undefined} placeholder={t(signUp ? 'authEntry.passwordPlaceholder' : 'authEntry.signInPasswordPlaceholder')} required disabled={pending} />
              <button data-slot="auth-entry-button" type="button" aria-label={t(visiblePassword ? 'authEntry.hidePassword' : 'authEntry.showPassword')} aria-pressed={visiblePassword} onClick={() => setVisiblePassword(value => !value)}>{visiblePassword ? <EyeOff size={16} /> : <Eye size={16} />}</button>
            </span>
          </label>
          {signUp ? <label className="auth-entry-consent">
            <input type="checkbox" name="legalAccepted" required disabled={pending} />
            <span>{t('authEntry.agree')} {legalLink('terms')}, {legalLink('privacy')}, {t('authEntry.and')} {legalLink('models')}.</span>
          </label> : <Link className="auth-entry-forgot" to="/forgot-password">{t('authEntry.forgot')}</Link>}
          <button data-slot="auth-entry-button" type="submit" className="auth-entry-submit" disabled={pending}>{t(pending ? 'authEntry.pending' : 'authEntry.continue')}</button>
        </form>
      </div>
      <footer className="auth-entry-footer">
        <span>{t(signUp ? 'authEntry.haveAccount' : 'authEntry.needAccount')}</span>{' '}
        <button data-slot="auth-entry-button" type="button" disabled={pending} onClick={() => switchView(signUp ? 'signIn' : 'signUp')}>{t(signUp ? 'common.signIn' : 'common.signUp')}</button>
      </footer>
    </dialog>
  )
}
