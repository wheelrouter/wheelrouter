import { useState } from 'react'
import { CreditCard, Lock } from 'lucide-react'

import type { StepProps } from '#/components/onboarding/types'

/**
 * StepBilling — Step 3: add a payment method (skippable).
 *
 * SECURITY (A-security.md §3): card data is collected ONLY on Stripe's hosted
 * page. The form fields here (full name / country / postal code) are a cosmetic
 * pre-flight per requirements R6 — the actual PAN/CVC are never entered in our
 * UI and never reach our server. "Save payment method" calls
 * onTriggerPaymentSetup() which returns a Stripe Checkout URL; the browser is
 * redirected there. When Stripe is not configured the call returns
 * { skipped: true } and we auto-advance to step 4.
 *
 * Footer: the shell owns the main Continue for step 3. This component renders
 * the in-body Save (Stripe) action + an always-available "I'll do this later"
 * skip link (onAdvance()).
 *
 * `stripe=cancelled` re-entry: surfaced as a soft note only (no error state) so
 * the user can skip again. Whether a method was actually saved is authoritative
 * via the server's paymentMethodConfigured flag, not the URL param (R2) — that
 * gating lives in the wizard hook / shell, not here.
 */

// Minimal country list for the cosmetic pre-flight form. Stripe's hosted page
// collects the authoritative billing country.
const COUNTRIES = [
  'United States',
  'United Kingdom',
  'Canada',
  'Australia',
  'Germany',
  'France',
  'Singapore',
  'Japan',
  'China',
  'India',
  'Brazil',
  'Other',
]

export function StepBilling({ readiness, state, isLoading, t, onAdvance, onTriggerPaymentSetup }: StepProps) {
  const [fullName, setFullName] = useState('')
  const [country, setCountry] = useState('')
  const [postalCode, setPostalCode] = useState('')
  const [submitting, setSubmitting] = useState(false)

  // Soft re-entry note after a cancelled Stripe redirect. Derived from state if
  // the shell threaded the stripe return into it; otherwise read the URL param.
  const cancelled =
    ((state as { stripeReturn?: string } | null)?.stripeReturn === 'cancelled') ||
    (typeof window !== 'undefined' &&
      new URLSearchParams(window.location.search).get('stripe') === 'cancelled')

  // If a method is already configured (e.g. returned from a successful setup),
  // the step has nothing left to do — the shell's Continue moves on.
  const alreadyConfigured = Boolean(
    (readiness as { paymentMethodConfigured?: boolean } | null)?.paymentMethodConfigured ||
      (state as { paymentMethodConfigured?: boolean } | null)?.paymentMethodConfigured,
  )

  const handleSave = async () => {
    setSubmitting(true)
    try {
      const result = await onTriggerPaymentSetup()
      if ('url' in result && result.url) {
        // Redirect to Stripe's hosted Checkout (returns to ?step=4&stripe=success).
        window.location.assign(result.url)
        return
      }
      // { skipped: true } (Stripe not configured) or { error } — advance gracefully.
      void onAdvance()
    } finally {
      setSubmitting(false)
    }
  }

  const busy = submitting || isLoading

  if (readiness?.purchasesEnabled === false) return (
    <div className="onboarding-step onboarding-step-billing" data-onboarding-step="billing">
      <h1>{t('billing.purchasesDisabledTitle')}</h1>
      <p>{t('billing.purchasesDisabledBody')}</p>
    </div>
  )

  return (
    <div className="onboarding-step onboarding-step-billing" data-onboarding-step="billing">
      <header className="onboarding-step-header">
        <h1 className="onboarding-step-title">{t('onboarding.step3.headline')}</h1>
        <p className="onboarding-step-subhead">{t('onboarding.step3.subhead')}</p>
      </header>

      {cancelled ? (
        <p className="onboarding-billing-cancelled-note" data-onboarding-billing-cancelled="true">
          {t('onboarding.step3.cancelledNote')}
        </p>
      ) : null}

      <form
        className="onboarding-billing-form"
        data-onboarding-billing-form="true"
        onSubmit={(event) => {
          event.preventDefault()
          void handleSave()
        }}
      >
        <label className="onboarding-field">
          <span className="onboarding-field-label">{t('onboarding.step3.fullName')}</span>
          <input
            autoComplete="name"
            className="onboarding-field-input"
            name="fullName"
            onChange={(event) => setFullName(event.target.value)}
            type="text"
            value={fullName}
          />
        </label>

        <label className="onboarding-field">
          <span className="onboarding-field-label">{t('onboarding.step3.country')}</span>
          <select
            className="onboarding-field-input"
            name="country"
            onChange={(event) => setCountry(event.target.value)}
            value={country}
          >
            <option value="">{t('onboarding.step3.countryPlaceholder')}</option>
            {COUNTRIES.map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </select>
        </label>

        <label className="onboarding-field">
          <span className="onboarding-field-label">{t('onboarding.step3.postalCode')}</span>
          <input
            autoComplete="postal-code"
            className="onboarding-field-input"
            name="postalCode"
            onChange={(event) => setPostalCode(event.target.value)}
            type="text"
            value={postalCode}
          />
        </label>

        <p className="onboarding-billing-stripe-note">
          <Lock size={13} />
          {t('onboarding.step3.stripeNote')}
        </p>

        <div className="onboarding-billing-actions">
          <button
            className="onboarding-primary-button"
            data-onboarding-billing-save="true"
            disabled={busy || alreadyConfigured}
            type="submit"
          >
            <CreditCard size={15} />
            {busy ? t('onboarding.step3.redirecting') : t('onboarding.step3.save')}
          </button>
          <button
            className="onboarding-skip-link"
            data-onboarding-billing-skip="true"
            disabled={busy}
            onClick={() => void onAdvance()}
            type="button"
          >
            {t('onboarding.common.skip')}
          </button>
        </div>
      </form>
    </div>
  )
}

export default StepBilling
