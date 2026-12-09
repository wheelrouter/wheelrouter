import { useState } from 'react'

import type { StepProps, SurveySource } from '#/components/onboarding/types'

/**
 * StepSurvey — Step 4: "Where did you first hear about us?" (optional).
 *
 * Single-choice of 9 sources. Always advanceable: Continue with no selection
 * records null, and a Skip link does the same. Step 4 owns its primary action
 * (the shell renders only Back here). The selection is persisted via
 * onRecordSurvey(source), which also advances to step 5.
 */

const OPTIONS: Array<{ id: SurveySource; labelKey: string }> = [
  { id: 'twitter_x', labelKey: 'onboarding.step4.optTwitter' },
  { id: 'linkedin', labelKey: 'onboarding.step4.optLinkedin' },
  { id: 'youtube', labelKey: 'onboarding.step4.optYoutube' },
  { id: 'newsletter', labelKey: 'onboarding.step4.optNewsletter' },
  { id: 'conference', labelKey: 'onboarding.step4.optConference' },
  { id: 'friend_or_colleague', labelKey: 'onboarding.step4.optFriend' },
  { id: 'google', labelKey: 'onboarding.step4.optGoogle' },
  { id: 'chatgpt_perplexity_claude', labelKey: 'onboarding.step4.optAi' },
  { id: 'other', labelKey: 'onboarding.step4.optOther' },
]

export function StepSurvey({ state, isLoading, t, onRecordSurvey }: StepProps) {
  const [selected, setSelected] = useState<SurveySource | null>(state?.surveySource ?? null)

  return (
    <div className="onboarding-step onboarding-step-survey" data-onboarding-step="survey">
      <header className="onboarding-step-header">
        <h1 className="onboarding-step-title">{t('onboarding.step4.headline')}</h1>
        <p className="onboarding-step-subhead">{t('onboarding.step4.subhead')}</p>
      </header>

      <div className="onboarding-survey-grid" role="radiogroup">
        {OPTIONS.map((option) => (
          <button
            aria-checked={selected === option.id}
            className="onboarding-survey-option"
            data-onboarding-survey-option={option.id}
            data-selected={selected === option.id ? 'true' : 'false'}
            key={option.id}
            onClick={() => setSelected(option.id)}
            role="radio"
            type="button"
          >
            {t(option.labelKey)}
          </button>
        ))}
      </div>

      <footer className="onboarding-step-footer onboarding-step-footer-split">
        <button
          className="onboarding-skip-link"
          data-onboarding-survey-skip="true"
          disabled={isLoading}
          onClick={() => void onRecordSurvey(null)}
          type="button"
        >
          {t('onboarding.common.skip')}
        </button>
        <button
          className="onboarding-primary-button"
          data-onboarding-survey-continue="true"
          disabled={isLoading}
          onClick={() => void onRecordSurvey(selected)}
          type="button"
        >
          {isLoading ? t('onboarding.common.loading') : t('onboarding.common.continue')}
        </button>
      </footer>
    </div>
  )
}

export default StepSurvey
