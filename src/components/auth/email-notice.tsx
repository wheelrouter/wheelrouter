import { useEffect, useState } from 'react'
import { parseAuthEntryErrorFromUrl } from '#/lib/auth-entry-error'
import { useI18n } from '#/lib/i18n'

export function EmailNotice() {
  const { t } = useI18n()
  const [notice, setNotice] = useState<
    'expired' | 'invalid' | 'verified' | 'restartLogin' | 'oauthDenied' | 'oauthFailed' | null
  >(null)
  useEffect(() => {
    const search = new URLSearchParams(window.location.search)
    if (search.has('error')) {
      // The parent auth dialog owns invitation-policy feedback so it can show
      // one actionable message instead of pairing it with this generic notice.
      if (parseAuthEntryErrorFromUrl(window.location.href) === 'invitation_required') return
      const error = search.get('error')?.toLowerCase()
      if (['state_not_found', 'state_mismatch', 'state_expired'].includes(error ?? '')) setNotice('restartLogin')
      else if (error === 'access_denied') setNotice('oauthDenied')
      else if (error === 'token_expired') setNotice('expired')
      else if (['invalid_token', 'token_invalid'].includes(error ?? '')) setNotice('invalid')
      else setNotice('oauthFailed')
    }
    else if (search.get('verified') === '1') setNotice('verified')
  }, [])
  return notice ? (
    <p role={notice === 'verified' ? 'status' : 'alert'}>
      {t(`authEmail.${notice}`)}
    </p>
  ) : null
}
