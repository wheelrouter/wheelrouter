import { useState } from 'react'
import { Layers, Route, Wallet } from 'lucide-react'

import type { AccountType, StepProps } from '#/components/onboarding/types'

/**
 * StepWelcome — Step 1: welcome + account-type selection.
 *
 * Owns its own in-body Continue. Per the shell contract, step 1 does NOT get a
 * shell Continue button so the chosen accountType can flow through
 * onAdvance({ accountType }). Back is handled by the shell (disabled on step 1).
 */
export function StepWelcome({ state, isLoading, t, onAdvance }: StepProps) {
  const [selected, setSelected] = useState<AccountType | null>(state?.accountType ?? null)

  const cards = [
    {
      body: t('onboarding.step1.cardUnifiedBody'),
      icon: <Layers size={18} />,
      title: t('onboarding.step1.cardUnifiedTitle'),
    },
    {
      body: t('onboarding.step1.cardRoutingBody'),
      icon: <Route size={18} />,
      title: t('onboarding.step1.cardRoutingTitle'),
    },
    {
      body: t('onboarding.step1.cardPayBody'),
      icon: <Wallet size={18} />,
      title: t('onboarding.step1.cardPayTitle'),
    },
  ]

  const options: Array<{ id: AccountType; hint: string; label: string }> = [
    {
      hint: t('onboarding.step1.individualHint'),
      id: 'individual',
      label: t('onboarding.step1.individual'),
    },
    {
      hint: t('onboarding.step1.organizationHint'),
      id: 'organization',
      label: t('onboarding.step1.organization'),
    },
  ]

  const handleContinue = () => {
    if (!selected) return
    void onAdvance({ accountType: selected })
  }

  return (
    <div className="onboarding-step onboarding-step-welcome" data-onboarding-step="welcome">
      <header className="onboarding-step-header">
        <h1 className="onboarding-step-title">{t('onboarding.step1.headline')}</h1>
        <p className="onboarding-step-subhead">{t('onboarding.step1.subhead')}</p>
      </header>

      <div className="onboarding-value-cards">
        {cards.map((card) => (
          <div className="onboarding-value-card" key={card.title}>
            <span className="onboarding-value-card-icon">{card.icon}</span>
            <strong className="onboarding-value-card-title">{card.title}</strong>
            <span className="onboarding-value-card-body">{card.body}</span>
          </div>
        ))}
      </div>

      <fieldset className="onboarding-account-type">
        <legend className="onboarding-account-type-prompt">
          {t('onboarding.step1.usagePrompt')}
        </legend>
        <div className="onboarding-account-type-options" role="radiogroup">
          {options.map((option) => (
            <button
              aria-checked={selected === option.id}
              className="onboarding-account-type-option"
              data-onboarding-account-type={option.id}
              data-selected={selected === option.id ? 'true' : 'false'}
              key={option.id}
              onClick={() => setSelected(option.id)}
              role="radio"
              type="button"
            >
              <span className="onboarding-account-type-label">{option.label}</span>
              <span className="onboarding-account-type-hint">{option.hint}</span>
            </button>
          ))}
        </div>
      </fieldset>

      <footer className="onboarding-step-footer onboarding-step-footer-end">
        {!selected ? (
          <span className="onboarding-inline-hint" data-onboarding-validation="true">
            {t('onboarding.step1.selectToContinue')}
          </span>
        ) : null}
        <button
          className="onboarding-primary-button"
          data-onboarding-step1-continue="true"
          disabled={!selected || isLoading}
          onClick={handleContinue}
          type="button"
        >
          {isLoading ? t('onboarding.common.loading') : t('onboarding.common.continue')}
        </button>
      </footer>
    </div>
  )
}

export default StepWelcome
