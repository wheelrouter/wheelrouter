// Shared type contracts for the onboarding wizard (sub-project A).
//
// Ownership:
//   - @Frontend-Shell owns this file + WizardShell + the /onboarding route.
//   - @Frontend-Steps owns Step1Welcome..Step5Complete and consumes StepProps.
//   - @Backend owns the server fns / API endpoints that produce OnboardingState.
//
// These mirror the architecture doc (`docs/team/onboarding-wizard/A-architecture.md`
// §3) so all three sides agree on one prop/return contract.

export type AccountType = 'individual' | 'organization'

export type WizardStep = 1 | 2 | 3 | 4 | 5

export type SurveySource =
  | 'twitter_x'
  | 'linkedin'
  | 'youtube'
  | 'newsletter'
  | 'conference'
  | 'friend_or_colleague'
  | 'google'
  | 'chatgpt_perplexity_claude'
  | 'other'

/**
 * Server-authoritative wizard state. Returned by every onboarding server fn.
 * Mirrors architecture doc §3.1 `OnboardingState`.
 */
export type OnboardingState = {
  object: 'user_onboarding_state'
  userId: string
  accountType: AccountType | null
  currentStep: WizardStep
  onboardingKeyId: string | null
  surveySource: SurveySource | null
  completedAt: string | null // ISO timestamp; null = wizard not finished
}

/**
 * Readiness snapshot surfaced into the wizard at step 2 / step 5.
 * The full shape is produced by `getPersonalOnboardingReadinessForUser`
 * (`src/lib/personal-onboarding-readiness.server.ts`). The wizard only needs
 * the fields below; the object is otherwise passed through opaquely. Kept
 * permissive (optional) so @Backend can evolve the readiness payload without
 * breaking the step components.
 */
export type OnboardingReadiness = {
  // Overall gate: 'ready' enables the step-5 Playground CTA.
  status?: 'ready' | 'blocked' | string
  workspace?: {
    id?: string
    name?: string | null
  } | null
  credit_wallet?: {
    balance_micro_usd?: number | null
  } | null
  api_key_acquisition?: {
    status?: 'key_ready' | 'key_missing' | string
    key_prefix?: string | null
    key_last4?: string | null
  } | null
  first_success_smoke?: {
    curl_command?: string | null
    base_url?: string | null
  } | null
  // Allow additional fields without widening the contract surface.
  [key: string]: unknown
}

/**
 * The single prop contract every Step* component receives from WizardShell.
 *
 * WizardShell renders exactly one active step and passes this object. Steps
 * call `onAdvance` / `onBack` to drive transitions; they do NOT own the
 * stepper, the modal chrome, or navigation buttons (WizardShell owns those).
 *
 * Steps that need the next/back footer to live in the shell can leave the
 * footer to WizardShell and just wire `onAdvance`/`onBack`. Steps that own an
 * in-body primary action (e.g. step 3 "I'll do this later", step 5 CTAs)
 * call the relevant callback directly.
 */
export type StepProps = {
  /** Current server state (null while the first GET is in flight). */
  state: OnboardingState | null

  /** Readiness snapshot; populated by step 2+. Null before first load. */
  readiness: OnboardingReadiness | null

  /**
   * Plaintext `sk-agw_...` key. Non-null ONLY on the first render after the
   * key is freshly created (step 2). Lives in client memory only; cleared by
   * the shell after the user advances past step 2. Steps MUST NOT persist it.
   */
  plaintextKey: string | null

  /** True while any wizard network call is in flight. Disable nav while true. */
  isLoading: boolean

  /** Localization accessor (same `t` as the rest of the app). */
  t: (key: string) => string

  /**
   * Advance to the next step. Optional payload is merged into server state
   * (e.g. `{ accountType }` from step 1). Resolves once the server confirms.
   */
  onAdvance: (payload?: AdvancePayload) => void | Promise<void>

  /** Go back one step. No-op on step 1. */
  onBack: () => void

  /** Record the survey answer (null = skipped) and advance to step 5. */
  onRecordSurvey: (source: SurveySource | null) => void | Promise<void>

  /** Mark the wizard complete and navigate to the consumer /workbench home. */
  onComplete: () => void | Promise<void>

  /**
   * Kick off the Stripe payment-method setup. Resolves to a redirect URL, or
   * `{ skipped: true }` when Stripe is not configured (caller auto-advances).
   */
  onTriggerPaymentSetup: () => Promise<PaymentSetupResult>
}

/** Partial state payload sent on advance (only the fields a step owns). */
export type AdvancePayload = {
  accountType?: AccountType
}

export type PaymentSetupResult =
  | { url: string }
  | { skipped: true }
  | { error: string }

// --- Wire response shapes (HTTP contract with @Backend's endpoints) ---------
// These describe exactly what the /api/onboarding/* endpoints return. They are
// declared client-side here (not imported from `*.server.ts`) to keep the
// client/server boundary clean — server modules pull in DB/session code that
// must never reach the browser bundle.

/**
 * GET /api/onboarding/state response. The server-authoritative wizard state
 * plus a readiness snapshot and the authoritative payment-method flag.
 * NEVER contains the plaintext key (security R1) — that is isolated to the
 * POST /api/onboarding/key-reveal endpoint.
 */
export type OnboardingStateResponse = OnboardingState & {
  readiness: OnboardingReadiness | null
  /**
   * Authoritative "step 3 done" signal. The wizard trusts THIS, not the
   * `?stripe=success` query param (architecture §6 R2).
   */
  paymentMethodConfigured: boolean
}

/**
 * POST /api/onboarding/key-reveal response — discriminated union.
 * `revealed: true` only on the first reveal; the plaintext is returned once and
 * never again (a second call returns `revealed: false`). Plaintext lives in
 * client memory only and is never persisted, logged, or put in a URL.
 */
export type KeyRevealResult =
  | {
      revealed: true
      plaintextKey: string
      keyPrefix: string
      keyLast4: string
      keyId: string
    }
  | { revealed: false; keyId: string | null }

/** Search params accepted by the /onboarding route (architecture §1.1). */
export type OnboardingSearch = {
  step?: WizardStep
  stripe?: 'success' | 'cancelled'
}

export const ONBOARDING_TOTAL_STEPS = 5 as const
