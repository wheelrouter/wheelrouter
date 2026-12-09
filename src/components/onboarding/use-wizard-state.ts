import { useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate } from '@tanstack/react-router'

import type { WizardController } from '#/components/onboarding/WizardShell'
import {
  ONBOARDING_TOTAL_STEPS,
  type AdvancePayload,
  type KeyRevealResult,
  type OnboardingReadiness,
  type OnboardingState,
  type OnboardingStateResponse,
  type PaymentSetupResult,
  type SurveySource,
  type WizardStep,
} from '#/components/onboarding/types'

/**
 * useWizardState — the real client controller for the onboarding wizard.
 *
 * Frontend territory (client-side only): @Backend correctly declined this as a
 * browser concern. It is a thin `fetch` wrapper over @Backend's verified
 * /api/onboarding/* endpoints that produces exactly the `WizardController`
 * shape `WizardShell` consumes, so wiring it in is one line:
 *
 *   const wizard = useWizardState({ initialStep, stripeReturn })
 *   <WizardShell wizard={wizard} stepComponents={...} ... />
 *
 * Endpoint contract (all session-gated, see src/routes/api/onboarding/*):
 *   GET  /api/onboarding/state                 -> OnboardingStateResponse
 *   POST /api/onboarding/state {step,accountType?} -> OnboardingState
 *   POST /api/onboarding/key-reveal            -> KeyRevealResult (one-time)
 *   POST /api/onboarding/survey {source}       -> { ok: true }
 *   POST /api/onboarding/payment-method-setup  -> { url }|{ skipped }|{ error }
 *   POST /api/onboarding/complete              -> OnboardingState
 *
 * SECURITY (R1): the plaintext `sk-agw_` key only ever arrives from the
 * dedicated key-reveal endpoint, only once, only when entering step 2. It is
 * held in component memory and never written to localStorage/sessionStorage,
 * the URL, or logs. It is scrubbed on advance-past-step-2 and on unmount.
 */

export type UseWizardStateOptions = {
  /** Deep-link / Stripe-return step hint from the route's ?step param. */
  initialStep?: WizardStep
  /** Stripe re-entry signal from ?stripe — used only as a UX hint, never trusted. */
  stripeReturn?: 'success' | 'cancelled'
}

function clampStep(step: number): WizardStep {
  if (!Number.isFinite(step) || step <= 1) return 1
  if (step >= ONBOARDING_TOTAL_STEPS) return ONBOARDING_TOTAL_STEPS as WizardStep
  return Math.round(step) as WizardStep
}

async function postJson<T>(path: string, body?: unknown): Promise<T> {
  const response = await fetch(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  if (!response.ok) {
    throw new Error(`${path} failed (${response.status})`)
  }
  return (await response.json()) as T
}

function toOnboardingState(response: OnboardingStateResponse): OnboardingState {
  return {
    object: 'user_onboarding_state',
    userId: response.userId,
    accountType: response.accountType,
    currentStep: response.currentStep,
    onboardingKeyId: response.onboardingKeyId,
    surveySource: response.surveySource,
    completedAt: response.completedAt,
  }
}

export function useWizardState(options: UseWizardStateOptions = {}): WizardController {
  // `stripeReturn` is intentionally accepted but NOT destructured/used as truth:
  // the authoritative step-3-done signal is `paymentMethodConfigured` from the
  // /state endpoint (architecture §6 R2). The query param is a deep-link hint
  // only, already reflected in `initialStep` by the route.
  const { initialStep = 1 } = options
  const navigate = useNavigate()

  const [state, setState] = useState<OnboardingState | null>(null)
  const [readiness, setReadiness] = useState<OnboardingReadiness | null>(null)
  const [paymentMethodConfigured, setPaymentMethodConfigured] = useState(false)
  const [isLoading, setIsLoading] = useState(true)

  // Plaintext key: memory only. A ref mirrors state so we can scrub on unmount
  // without depending on a stale closure.
  const [plaintextKey, setPlaintextKey] = useState<string | null>(null)
  const plaintextRef = useRef<string | null>(null)
  const setPlaintext = useCallback((value: string | null) => {
    plaintextRef.current = value
    setPlaintextKey(value)
  }, [])

  // Track which step we've already revealed the key for, so re-entering step 2
  // (e.g. via Back) does not re-hit the one-time reveal endpoint.
  const keyRevealAttemptedRef = useRef(false)

  // Reveal the one-time plaintext key. Safe to call repeatedly; only the first
  // server response carries plaintext, and we guard against duplicate attempts.
  const revealKeyIfNeeded = useCallback(async () => {
    if (keyRevealAttemptedRef.current) return
    keyRevealAttemptedRef.current = true
    try {
      const result = await postJson<KeyRevealResult>('/api/onboarding/key-reveal')
      if (result.revealed) {
        setPlaintext(result.plaintextKey)
      }
    } catch {
      // Non-fatal: the step-2 UI falls back to the "key was shown at creation"
      // path when no plaintext is available. Allow a later retry.
      keyRevealAttemptedRef.current = false
    }
  }, [setPlaintext])

  const applyStateResponse = useCallback((response: OnboardingStateResponse) => {
    setState(toOnboardingState(response))
    setReadiness(response.readiness)
    setPaymentMethodConfigured(response.paymentMethodConfigured)
  }, [])

  // Initial load: read server-authoritative state and resume at its step.
  useEffect(() => {
    let cancelled = false
    void (async () => {
      setIsLoading(true)
      try {
        const response = await fetch('/api/onboarding/state')
        if (!response.ok) throw new Error(`state failed (${response.status})`)
        const json = (await response.json()) as OnboardingStateResponse
        if (cancelled) return
        applyStateResponse(json)
        // If the server already has us at (or past) step 2, ensure the key is
        // revealed so the step-2 UI can show it on resume.
        if (json.currentStep >= 2) {
          void revealKeyIfNeeded()
        }
      } catch {
        if (cancelled) return
        // Fall back to a minimal local state seeded by the route's step hint so
        // the shell still renders; the next mutation will re-sync with server.
        setState({
          object: 'user_onboarding_state',
          userId: '',
          accountType: null,
          currentStep: initialStep,
          onboardingKeyId: null,
          surveySource: null,
          completedAt: null,
        })
      } finally {
        if (!cancelled) setIsLoading(false)
      }
    })()
    return () => {
      cancelled = true
    }
    // Run once on mount; initialStep is a stable route value.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Scrub the plaintext key on unmount (defence in depth).
  useEffect(() => {
    return () => {
      plaintextRef.current = null
    }
  }, [])

  const currentStep: WizardStep = state?.currentStep ?? initialStep

  const advance = useCallback(
    async (payload?: AdvancePayload) => {
      const target = clampStep(currentStep + 1)
      setIsLoading(true)
      try {
        const next = await postJson<OnboardingState>('/api/onboarding/state', {
          step: target,
          accountType: payload?.accountType,
        })
        setState(next)

        // Entering step 2 → reveal the one-time key.
        if (next.currentStep === 2) {
          await revealKeyIfNeeded()
        }
        // Advancing past step 2 → scrub the plaintext (it must not outlive step 2).
        if (next.currentStep > 2 && plaintextRef.current) {
          setPlaintext(null)
        }

        // Refresh readiness / payment flag after a transition (cheap, keeps the
        // step-3 "done" check and step-5 summary authoritative).
        try {
          const stateResponse = await fetch('/api/onboarding/state')
          if (stateResponse.ok) {
            applyStateResponse(
              (await stateResponse.json()) as OnboardingStateResponse,
            )
          }
        } catch {
          // Non-fatal; keep the optimistic `next` state.
        }
      } finally {
        setIsLoading(false)
      }
    },
    [applyStateResponse, currentStep, revealKeyIfNeeded, setPlaintext],
  )

  const back = useCallback(() => {
    const target = clampStep(currentStep - 1)
    if (target === currentStep) return
    // Optimistic local move; persist server-side (server stays authoritative).
    setState((prev) => (prev ? { ...prev, currentStep: target } : prev))
    void postJson<OnboardingState>('/api/onboarding/state', { step: target })
      .then((next) => setState(next))
      .catch(() => {
        // Keep the optimistic move; the next load re-syncs.
      })
  }, [currentStep])

  const recordSurvey = useCallback(async (source: SurveySource | null) => {
    setIsLoading(true)
    try {
      await postJson<{ ok: true }>('/api/onboarding/survey', { source })
      // Survey advances the server to step 5; re-read authoritative state.
      const response = await fetch('/api/onboarding/state')
      if (response.ok) {
        const json = (await response.json()) as OnboardingStateResponse
        setState(toOnboardingState(json))
        setReadiness(json.readiness)
        setPaymentMethodConfigured(json.paymentMethodConfigured)
      } else {
        setState((prev) =>
          prev ? { ...prev, surveySource: source, currentStep: 5 } : prev,
        )
      }
    } finally {
      setIsLoading(false)
    }
  }, [])

  const complete = useCallback(async () => {
    setIsLoading(true)
    try {
      const next = await postJson<OnboardingState>('/api/onboarding/complete')
      setState(next)
      setPlaintext(null)
      // Land freshly onboarded users on their personal workspaces.
      void navigate({ to: '/dashboard', hash: 'workspace-activity' })
    } finally {
      setIsLoading(false)
    }
  }, [navigate, setPlaintext])

  const triggerPaymentSetup = useCallback(async (): Promise<PaymentSetupResult> => {
    // Authoritative step-3-done check: if the server already has a payment
    // method configured, treat setup as a no-op skip (do not re-charge the UX).
    if (paymentMethodConfigured) {
      return { skipped: true }
    }
    try {
      return await postJson<PaymentSetupResult>(
        '/api/onboarding/payment-method-setup',
      )
    } catch (error) {
      return { error: error instanceof Error ? error.message : 'payment_setup_failed' }
    }
  }, [paymentMethodConfigured])

  return {
    state,
    readiness,
    plaintextKey,
    isLoading,
    advance,
    back,
    recordSurvey,
    complete,
    triggerPaymentSetup,
  }
}
