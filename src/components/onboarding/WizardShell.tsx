import { useCallback, useMemo, useState, type ComponentType } from 'react'
import { useNavigate } from '@tanstack/react-router'

import { useI18n } from '#/lib/i18n'
import '#/components/onboarding/wizard-shell.css'
import {
  ONBOARDING_TOTAL_STEPS,
  type AdvancePayload,
  type OnboardingReadiness,
  type OnboardingState,
  type PaymentSetupResult,
  type StepProps,
  type SurveySource,
  type WizardStep,
} from '#/components/onboarding/types'

/**
 * WizardShell — modal-style full-screen container for the onboarding wizard.
 *
 * Ownership (sub-project A):
 *   - This shell owns the modal chrome, the 5 progress dots, the Back/Continue
 *     footer, and the step state machine (architecture §1.3).
 *   - The body of each step is rendered by a Step* component from
 *     @Frontend-Steps. They are injected via the `stepComponents` map so this
 *     file never hard-depends on components that may not exist yet — a missing
 *     step renders a localized placeholder instead of breaking the build.
 *   - Server state + transitions come from @Backend's `useWizardState` hook,
 *     injected via the `wizard` prop. When absent, a self-contained local
 *     fallback drives the UI so /onboarding compiles and renders standalone.
 */

type StepComponent = ComponentType<StepProps>

export type WizardController = {
  state: OnboardingState | null
  readiness: OnboardingReadiness | null
  plaintextKey: string | null
  isLoading: boolean
  advance: (payload?: AdvancePayload) => void | Promise<void>
  back: () => void
  recordSurvey: (source: SurveySource | null) => void | Promise<void>
  complete: () => void | Promise<void>
  triggerPaymentSetup: () => Promise<PaymentSetupResult>
}

export type WizardShellProps = {
  /** Initial step (from the route's ?step search param). Defaults to 1. */
  initialStep?: WizardStep
  /** Stripe re-entry signal from ?stripe=success|cancelled. */
  stripeReturn?: 'success' | 'cancelled'
  /**
   * Step body components keyed by step number. Provided by the route once
   * @Frontend-Steps' components exist. Any missing key renders a placeholder.
   */
  stepComponents?: Partial<Record<WizardStep, StepComponent>>
  /**
   * State/transition controller (@Backend's useWizardState). Optional — a
   * local fallback is used when omitted so the shell is self-sufficient.
   */
  wizard?: WizardController
}

function clampStep(step: number): WizardStep {
  if (step <= 1) return 1
  if (step >= ONBOARDING_TOTAL_STEPS) return ONBOARDING_TOTAL_STEPS as WizardStep
  return step as WizardStep
}

/**
 * Local, self-contained wizard controller used when @Backend's hook is not
 * yet wired. Holds step in memory and no-ops the network mutations so the
 * shell renders and navigates standalone. Replaced by the real hook in prod.
 */
function useLocalWizardFallback(initialStep: WizardStep): WizardController {
  const [currentStep, setCurrentStep] = useState<WizardStep>(initialStep)
  const navigate = useNavigate()

  const state = useMemo<OnboardingState>(
    () => ({
      object: 'user_onboarding_state',
      userId: '',
      accountType: null,
      currentStep,
      onboardingKeyId: null,
      surveySource: null,
      completedAt: null,
    }),
    [currentStep],
  )

  return {
    state,
    readiness: null,
    plaintextKey: null,
    isLoading: false,
    advance: () => setCurrentStep((s) => clampStep(s + 1)),
    back: () => setCurrentStep((s) => clampStep(s - 1)),
    recordSurvey: () => setCurrentStep(() => clampStep(ONBOARDING_TOTAL_STEPS)),
    complete: () => {
      void navigate({ to: '/dashboard', hash: 'workspace-activity' })
    },
    triggerPaymentSetup: async () => ({ skipped: true }),
  }
}

export function WizardShell({
  initialStep = 1,
  stripeReturn,
  stepComponents,
  wizard,
}: WizardShellProps) {
  const { t } = useI18n()
  const fallback = useLocalWizardFallback(initialStep)
  const controller = wizard ?? fallback

  const currentStep: WizardStep = controller.state?.currentStep ?? initialStep

  const handleAdvance = useCallback(
    (payload?: AdvancePayload) => controller.advance(payload),
    [controller],
  )

  const stepProps: StepProps = {
    state: controller.state,
    readiness: controller.readiness,
    plaintextKey: currentStep === 2 ? controller.plaintextKey : null,
    isLoading: controller.isLoading,
    t,
    onAdvance: handleAdvance,
    onBack: controller.back,
    onRecordSurvey: controller.recordSurvey,
    onComplete: controller.complete,
    onTriggerPaymentSetup: controller.triggerPaymentSetup,
  }

  const StepComponent = stepComponents?.[currentStep]

  // Back is available from step 2 onward (architecture §1.3).
  const canGoBack = currentStep >= 2
  // Footer ownership (reconciled with @Frontend-Steps):
  //   - Step 1 owns its own in-body Continue so it can pass onAdvance({ accountType }).
  //   - Steps 2 & 3 use the shell's Continue (plain onAdvance()); step 3 additionally
  //     renders its own in-body "I'll do this later" skip + Save (onTriggerPaymentSetup).
  //   - Steps 4 (survey) & 5 (complete) own their own primary actions entirely.
  // The shell footer always renders Back (disabled on step 1).
  const showShellContinue = currentStep === 2 || currentStep === 3
  const continueDisabled = controller.isLoading

  // Step 2 one-time-key hygiene: `plaintextKey` is only ever passed to the
  // active step when on step 2. The moment we advance away, the shell stops
  // forwarding it (see stepProps below). @Backend's hook also clears it from
  // memory on advance-past-2; this shell-side gate is defence in depth.

  const dots = Array.from({ length: ONBOARDING_TOTAL_STEPS }, (_, i) => (i + 1) as WizardStep)

  return (
    <main
      className="onboarding-shell"
      data-onboarding-shell="ready"
      data-onboarding-step={currentStep}
      data-onboarding-stripe={stripeReturn ?? undefined}
    >
      <div className="onboarding-modal" role="dialog" aria-modal="true" aria-label={t('onboarding.shell.ariaLabel')}>
        <header className="onboarding-header">
          <p className="onboarding-eyebrow">{t('onboarding.shell.eyebrow')}</p>
          <nav
            className="onboarding-stepper"
            data-onboarding-stepper="true"
            aria-label={t('onboarding.shell.stepperLabel')}
          >
            {dots.map((dot) => {
              const dotState =
                dot < currentStep ? 'done' : dot === currentStep ? 'active' : 'upcoming'
              return (
                <span
                  key={dot}
                  className={`onboarding-dot onboarding-dot-${dotState}`}
                  data-onboarding-dot={dot}
                  data-onboarding-dot-state={dotState}
                  aria-current={dot === currentStep ? 'step' : undefined}
                >
                  <span className="onboarding-dot-index">{dot}</span>
                </span>
              )
            })}
          </nav>
          <p className="onboarding-step-label" data-onboarding-step-label="true">
            {t('onboarding.shell.stepLabel')
              .replace('{current}', String(currentStep))
              .replace('{total}', String(ONBOARDING_TOTAL_STEPS))}
          </p>
        </header>

        <section className="onboarding-body" data-onboarding-body="true">
          {StepComponent ? (
            <StepComponent {...stepProps} />
          ) : (
            <div className="onboarding-step-placeholder" data-onboarding-step-placeholder={currentStep}>
              <p className="onboarding-step-placeholder-eyebrow">
                {t('onboarding.shell.stepLabel')
                  .replace('{current}', String(currentStep))
                  .replace('{total}', String(ONBOARDING_TOTAL_STEPS))}
              </p>
              <p className="onboarding-step-placeholder-body">
                {t('onboarding.shell.stepLoading')}
              </p>
            </div>
          )}
        </section>

        <footer className="onboarding-footer" data-onboarding-footer="true">
          <button
            type="button"
            className="onboarding-back"
            data-onboarding-back="true"
            disabled={!canGoBack || controller.isLoading}
            onClick={controller.back}
          >
            {t('onboarding.common.back')}
          </button>
          {showShellContinue ? (
            <button
              type="button"
              className="onboarding-continue"
              data-onboarding-continue="true"
              disabled={continueDisabled}
              onClick={() => void controller.advance()}
            >
              {controller.isLoading ? t('onboarding.shell.working') : t('onboarding.common.continue')}
            </button>
          ) : null}
        </footer>
      </div>
    </main>
  )
}

export default WizardShell
