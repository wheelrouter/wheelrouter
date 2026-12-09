import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'

import { sub2ApiUserAuthClient } from '#/lib/sub2api-user-auth'
import { useI18n } from '#/lib/i18n'

type LinkStatus =
  | { linked: false }
  | { linked: true; coreUser: { id: number; email: string }; lastVerifiedAt: string }

export function Sub2ApiAccountLinker({ email }: { email: string }) {
  const { t } = useI18n()
  const dialogRef = useRef<HTMLDialogElement>(null)
  const [open, setOpen] = useState(false)
  const [status, setStatus] = useState<LinkStatus | null>(null)
  const [password, setPassword] = useState('')
  const [twoFactorCode, setTwoFactorCode] = useState('')
  const [needsTwoFactor, setNeedsTwoFactor] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!open) return
    dialogRef.current?.showModal()
    let cancelled = false
    void sub2ApiUserAuthClient.getLinkStatus()
      .then((nextStatus) => {
        if (!cancelled) setStatus(nextStatus)
      })
      .catch(() => {
        if (!cancelled) setError(t('sub2apiLink.statusError'))
      })
    return () => { cancelled = true }
  }, [open, t])

  function close() {
    dialogRef.current?.close()
    setOpen(false)
    setPassword('')
    setTwoFactorCode('')
    setNeedsTwoFactor(false)
    setError('')
  }

  async function finishLink() {
    const result = await sub2ApiUserAuthClient.linkCurrentUser()
    setStatus({
      linked: true,
      coreUser: result.coreUser,
      lastVerifiedAt: new Date().toISOString(),
    })
    setPassword('')
    setTwoFactorCode('')
    setNeedsTwoFactor(false)
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setBusy(true)
    setError('')
    try {
      if (needsTwoFactor) {
        await sub2ApiUserAuthClient.completeTwoFactor(twoFactorCode)
        await finishLink()
        return
      }
      const result = await sub2ApiUserAuthClient.login(email, password)
      if (!result.authenticated) {
        setNeedsTwoFactor(true)
        return
      }
      await finishLink()
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : t('sub2apiLink.connectError'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <button className="or-outline-btn" type="button" onClick={() => setOpen(true)}>
        {t('sub2apiLink.manage')}
      </button>
      {open && (
        <dialog
          ref={dialogRef}
          className="account-profile-dialog"
          aria-label={t('sub2apiLink.title')}
          onCancel={close}
        >
          <button
            className="profile-dialog-close"
            type="button"
            aria-label={t('profileSummary.close')}
            onClick={close}
          >
            ×
          </button>
          <h2>{t('sub2apiLink.title')}</h2>
          {status?.linked ? (
            <div className="account-profile-form" data-sub2api-linked="true">
              <p>{t('sub2apiLink.linked')}</p>
              <label>
                {t('profileSummary.email')}
                <input value={status.coreUser.email} readOnly type="email" />
              </label>
              <button type="button" onClick={close}>{t('sub2apiLink.done')}</button>
            </div>
          ) : (
            <form className="account-profile-form" onSubmit={submit}>
              <p>{t('sub2apiLink.description')}</p>
              <label>
                {t('profileSummary.email')}
                <input value={email} readOnly type="email" />
              </label>
              {needsTwoFactor ? (
                <label>
                  {t('sub2apiLink.twoFactor')}
                  <input
                    value={twoFactorCode}
                    onChange={(event) => setTwoFactorCode(event.target.value)}
                    autoComplete="one-time-code"
                    inputMode="numeric"
                    required
                  />
                </label>
              ) : (
                <label>
                  {t('sub2apiLink.password')}
                  <input
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    autoComplete="current-password"
                    type="password"
                    required
                  />
                </label>
              )}
              {error && <p role="alert">{error}</p>}
              <button
                type="submit"
                disabled={busy || (needsTwoFactor ? !twoFactorCode.trim() : !password)}
              >
                {busy ? t('sub2apiLink.connecting') : needsTwoFactor
                  ? t('sub2apiLink.verifyAndLink')
                  : t('sub2apiLink.loginAndLink')}
              </button>
            </form>
          )}
        </dialog>
      )}
    </>
  )
}
