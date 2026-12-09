/*
 * eligibility-preview.tsx — the "Eligibility Preview" block on the Privacy page
 * (OpenRouter parity). Lists the provider/model combinations available to the
 * account so users can see what their data-policy + provider settings leave
 * reachable. Sourced from the static gateway catalog (gatewayModels), which
 * holds concrete upstream models (the virtual `gateway/auto` router lives in a
 * separate export and is intentionally not listed). Provider marks reuse the
 * BYOK letter-badge styling.
 */

import { useI18n } from '#/lib/i18n'
import { gatewayModels } from '#/lib/ai/models'

const ELIGIBLE_MODELS = gatewayModels

export function EligibilityPreview() {
  const { t } = useI18n()

  return (
    <div className="or-routing-block" style={{ marginTop: 16 }}>
      <div className="or-routing-label-col">
        <div className="or-routing-icon">◇</div>
        <strong>{t('section.eligibilityTitle')}</strong>
        <p>{t('section.eligibilityDesc')}</p>
      </div>
      <div className="or-routing-content-col">
        <div className="or-eligibility-head">
          <span className="or-field-label">
            {ELIGIBLE_MODELS.length} {t('section.eligibilityAvailable')} · 0{' '}
            {t('section.eligibilityUnavailable')}
          </span>
        </div>
        <div className="or-eligibility-grid">
          {ELIGIBLE_MODELS.map((model) => (
            <div className="or-eligibility-chip" key={model.id}>
              <span className="or-provider-logo">{model.provider[0].toUpperCase()}</span>
              <span className="or-eligibility-name">{model.name}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
