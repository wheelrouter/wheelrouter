import { useEffect, type ComponentType } from 'react'
import { createFileRoute, redirect, useNavigate } from '@tanstack/react-router'

import { WizardShell } from '#/components/onboarding/WizardShell'
import { useWizardState } from '#/components/onboarding/use-wizard-state'
import { StepWelcome } from '#/components/onboarding/StepWelcome'
import { StepApiKey } from '#/components/onboarding/StepApiKey'
import { StepBilling } from '#/components/onboarding/StepBilling'
import { StepSurvey } from '#/components/onboarding/StepSurvey'
import { StepDone } from '#/components/onboarding/StepDone'
import type { StepProps, WizardStep } from '#/components/onboarding/types'
import { getCurrentSession } from '#/lib/session'
import { createLocaleAlternateLinks } from '#/lib/locale-discovery'
import '#/components/onboarding/steps.css'

// Step bodies injected into WizardShell by step number (architecture §1.3).
// The shell renders a localized placeholder for any missing key, so this map is
// the single place the wizard's five steps are bound to their components.
const STEP_COMPONENTS: Partial<Record<WizardStep, ComponentType<StepProps>>> = {
  1: StepWelcome,
  2: StepApiKey,
  3: StepBilling,
  4: StepSurvey,
  5: StepDone,
}

/**
 * /onboarding — the registration onboarding wizard (sub-project A).
 *
 * Route concerns owned here (architecture §1.1):
 *   - `validateSearch` for `?step=1..5` (deep-link / resume) and
 *     `?stripe=success|cancelled` (Stripe re-entry, architecture §2 step 3).
 *   - Rendering the modal `WizardShell`, seeded with the validated search.
 *
 * Auth/onboarded gating is intentionally NOT done here. The Tech Lead adds the
 * canonical `beforeLoad` guard in `src/routes/__root.tsx` during integration
 * (task #4): unauthenticated -> /login, already-onboarded -> /workbench. This
 * file assumes the user landing on /onboarding is authenticated and not yet
 * onboarded. (Single-writer policy on the shared __root.tsx file.)
 */

function validateStep(value: unknown): WizardStep | undefined {
  const n = typeof value === 'string' ? Number(value) : value
  if (typeof n !== 'number' || !Number.isInteger(n)) return undefined
  if (n < 1 || n > 5) return undefined
  return n as WizardStep
}

export const Route = createFileRoute('/onboarding')({
  // Auth guard (scoped to /onboarding, not __root — a root-level redirect would
  // break public routes). Unauthenticated users are sent to /login; the
  // "already-onboarded -> /workbench" redirect is handled client-side in
  // OnboardingPage (it needs the server-authoritative completedAt from the
  // wizard hook, which is fetched on mount rather than in beforeLoad to keep the
  // server-only onboarding module out of the client bundle).
  beforeLoad: async () => {
    const session = await getCurrentSession()
    if (!session) {
      throw redirect({ to: '/login' })
    }
  },
  validateSearch: (search: Record<string, unknown>) => ({
    step: validateStep(search.step),
    stripe:
      search.stripe === 'success' || search.stripe === 'cancelled'
        ? (search.stripe as 'success' | 'cancelled')
        : undefined,
  }),
  head: () => {
    const description =
      'Guided onboarding wizard for new WheelRouter accounts: choose account type, get your API key, optionally add a payment method, and reach the workspaces.'

    return {
      links: [
        { href: '/onboarding', rel: 'canonical' },
        ...createLocaleAlternateLinks('/onboarding'),
        { href: '/workbench', rel: 'related', title: 'WheelRouter Workbench' },
      ],
      meta: [
        { title: 'WheelRouter Onboarding' },
        { name: 'description', content: description },
        { name: 'robots', content: 'noindex' },
        { property: 'og:title', content: 'WheelRouter Onboarding' },
        { property: 'og:description', content: description },
        { property: 'og:type', content: 'website' },
      ],
    }
  },
  component: OnboardingPage,
})

function OnboardingPage() {
  const { step, stripe } = Route.useSearch()

  // When Stripe redirects back with ?step=4&stripe=success we honour the
  // requested step; otherwise default to step 1. The server (@Backend) remains
  // authoritative for the real resume step once the wizard hook is wired — see
  // architecture §1.3 "resume after abandon". The query param is a deep-link
  // hint, never a trusted success signal (architecture §6 R2).
  const initialStep: WizardStep = step ?? 1

  // The real client controller: reads server-authoritative state on mount,
  // resumes at the server's currentStep, and drives all transitions / the
  // one-time key reveal (security R1) against @Backend's endpoints.
  const wizard = useWizardState({ initialStep, stripeReturn: stripe })

  // Already-onboarded users who revisit /onboarding are sent to their account
  // home (/workbench) once the hook has loaded server-authoritative state
  // (completedAt set).
  const navigate = useNavigate()
  const completedAt = wizard.state?.completedAt ?? null
  useEffect(() => {
    if (completedAt) {
      void navigate({ to: '/dashboard', hash: 'workspace-activity' })
    }
  }, [completedAt, navigate])

  return (
    <WizardShell
      initialStep={initialStep}
      stripeReturn={stripe}
      stepComponents={STEP_COMPONENTS}
      wizard={wizard}
    />
  )
}
