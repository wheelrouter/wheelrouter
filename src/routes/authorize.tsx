import { createFileRoute, redirect } from '@tanstack/react-router'
import { useState } from 'react'

import { useI18n } from '#/lib/i18n'
import { getCurrentSession } from '#/lib/session'

// OAuth PKCE consent / authorize page (front door for the third-party app
// authorization flow). An app opens
//   /authorize?callback_url=https://app.example/cb&code_challenge=…&code_challenge_method=S256
// the signed-in user approves, we mint a short-lived authorization code via the
// existing POST /auth/keys/code endpoint (session-auth →
// createApiKeyAuthCodeForCurrentUser), then redirect back to the app's
// callback_url with ?code=<code>. The app later exchanges the code (with its
// PKCE verifier) for a real sk-agw_ key at POST /api/v1/auth/keys/code.
export const Route = createFileRoute('/authorize')({
  // Scoped session guard (not __root — that would break public routes).
  beforeLoad: async () => {
    const session = await getCurrentSession()
    if (!session) {
      throw redirect({ to: '/login' })
    }
  },
  validateSearch: (search: Record<string, unknown>) => ({
    callback_url:
      typeof search.callback_url === 'string' ? search.callback_url : '',
    code_challenge:
      typeof search.code_challenge === 'string' ? search.code_challenge : '',
    code_challenge_method:
      search.code_challenge_method === 'S256' ||
      search.code_challenge_method === 'plain'
        ? search.code_challenge_method
        : undefined,
  }),
  component: AuthorizePage,
})

function callbackWith(callbackUrl: string, params: Record<string, string>) {
  const url = new URL(callbackUrl)
  for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value)
  return url.toString()
}

function AuthorizePage() {
  const { t } = useI18n()
  const { callback_url, code_challenge, code_challenge_method } =
    Route.useSearch()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  let host = ''
  try {
    const url = new URL(callback_url)
    const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
    if ((url.protocol === 'https:' || (url.protocol === 'http:' && loopback)) && !url.username && !url.password) {
      host = url.host
    }
  } catch {
    host = ''
  }

  const invalid = !callback_url || !host

  async function approve() {
    setBusy(true)
    setError(null)
    try {
      const response = await fetch('/auth/keys/code', {
        body: JSON.stringify({
          callback_url,
          code_challenge: code_challenge || undefined,
          code_challenge_method,
        }),
        credentials: 'include',
        headers: { 'content-type': 'application/json' },
        method: 'POST',
      })
      if (!response.ok) {
        setError(t('auth.consentError'))
        setBusy(false)
        return
      }
      const json = (await response.json()) as { data?: { id?: string } }
      const code = json.data?.id
      if (!code) {
        setError(t('auth.consentError'))
        setBusy(false)
        return
      }
      window.location.href = callbackWith(callback_url, { code })
    } catch {
      setError(t('auth.consentError'))
      setBusy(false)
    }
  }

  function deny() {
    if (!invalid) {
      window.location.href = callbackWith(callback_url, {
        error: 'access_denied',
      })
    }
  }

  return (
    <main className="authorize-page">
      <section className="authorize-card">
        <h1 className="authorize-title">{t('auth.consentTitle')}</h1>
        {invalid ? (
          <p className="authorize-invalid" role="alert">
            {t('auth.consentInvalid')}
          </p>
        ) : (
          <>
            <p className="authorize-desc">{t('auth.consentDescription')}</p>
            <div className="authorize-app">
              <span className="authorize-app-label">
                {t('auth.consentApp')}
              </span>
              <span className="authorize-app-host">{host}</span>
            </div>
            <p className="authorize-scope">{t('auth.consentScope')}</p>
            {error ? (
              <p className="authorize-error" role="alert">
                {error}
              </p>
            ) : null}
            <div className="authorize-actions">
              <button
                className="authorize-deny"
                disabled={busy}
                onClick={deny}
                type="button"
              >
                {t('auth.consentDeny')}
              </button>
              <button
                className="authorize-approve"
                disabled={busy}
                onClick={approve}
                type="button"
              >
                {busy ? t('auth.consentApproving') : t('auth.consentApprove')}
              </button>
            </div>
          </>
        )}
      </section>
    </main>
  )
}
