import { useState } from 'react'
import { BookOpen, Check, Copy, LayoutDashboard, PlayCircle } from 'lucide-react'

import type { OnboardingReadiness, StepProps } from '#/components/onboarding/types'

/**
 * StepDone — Step 5: "You're all set!" completion screen.
 *
 * Summarizes what was provisioned (workspace, key prefix, starting credits in
 * USD) and surfaces the north-star OpenAI SDK sample. Primary actions:
 *   - "Go to Workspaces"  -> onComplete() (marks wizard complete, navigates)
 *   - "Read the Docs"    -> /docs in a new tab (wizard stays open)
 *   - Playground CTA     -> conditional on readiness.status === 'ready' (M11),
 *                           guards against the no-provider-keys case.
 *
 * Step 5 owns its actions; the shell shows only Back.
 */

const DOCS_URL = '/docs'
const PLAYGROUND_URL = '/playground'
const KEY_PREFIX_FALLBACK = 'sk-agw_'

function readBalanceMicroUsd(readiness: OnboardingReadiness | null): number {
  const fromWallet = (readiness?.credit_wallet as { balance_micro_usd?: number | null } | undefined)
    ?.balance_micro_usd
  const fromCredits = (readiness?.credits as { balance_micro_usd?: number | null } | undefined)
    ?.balance_micro_usd
  return Number(fromWallet ?? fromCredits ?? 0)
}

function formatUsd(microUsd: number): string {
  return new Intl.NumberFormat('en-US', {
    currency: 'USD',
    style: 'currency',
  }).format(microUsd / 1_000_000)
}

function buildSdkSample(baseUrl: string, keyPlaceholder: string): string {
  return [
    "import OpenAI from 'openai'",
    '',
    'const client = new OpenAI({',
    `  apiKey: '${keyPlaceholder}',`,
    `  baseURL: '${baseUrl}/v1',`,
    '})',
    '',
    'const completion = await client.chat.completions.create({',
    "  model: 'openai/gpt-4o-mini',",
    "  messages: [{ role: 'user', content: 'Hello from the WheelRouter!' }],",
    '})',
  ].join('\n')
}

export function StepDone({ readiness, isLoading, t, onComplete }: StepProps) {
  const [copied, setCopied] = useState(false)

  const workspaceName =
    (readiness?.workspace?.name as string | undefined) ??
    ((readiness?.default_workspace as { name?: string } | undefined)?.name ?? '')

  const keyPrefix =
    ((readiness?.api_key_acquisition as { key_prefix?: string | null } | undefined)?.key_prefix ??
      KEY_PREFIX_FALLBACK)

  const balanceMicroUsd = readBalanceMicroUsd(readiness)
  const creditsDisplay = formatUsd(balanceMicroUsd)

  const baseUrl = typeof window !== 'undefined' ? window.location.origin : 'https://your-domain.example'
  const sdkSample = buildSdkSample(baseUrl, `${keyPrefix}your-key-here`)

  const playgroundReady = readiness?.status === 'ready'

  const handleCopySample = async () => {
    try {
      await navigator.clipboard.writeText(sdkSample)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 2000)
    } catch {
      // no-op
    }
  }

  return (
    <div className="onboarding-step onboarding-step-done" data-onboarding-step="done">
      <header className="onboarding-step-header onboarding-step-header-centered">
        <span className="onboarding-done-check" aria-hidden="true">
          <Check size={28} />
        </span>
        <h1 className="onboarding-step-title">{t('onboarding.step5.headline')}</h1>
        <p className="onboarding-step-subhead">{t('onboarding.step5.subhead')}</p>
      </header>

      <dl className="onboarding-summary" data-onboarding-summary="true">
        <div className="onboarding-summary-row">
          <dt className="onboarding-summary-label">{t('onboarding.step5.summaryWorkspace')}</dt>
          <dd className="onboarding-summary-value">{workspaceName}</dd>
        </div>
        <div className="onboarding-summary-row">
          <dt className="onboarding-summary-label">{t('onboarding.step5.summaryKey')}</dt>
          <dd className="onboarding-summary-value">
            <code>{`${keyPrefix}••••`}</code>
          </dd>
        </div>
        <div className="onboarding-summary-row">
          <dt className="onboarding-summary-label">{t('onboarding.step5.summaryCredits')}</dt>
          <dd className="onboarding-summary-value" data-onboarding-summary-credits="true">
            {creditsDisplay}
          </dd>
        </div>
      </dl>

      <section className="onboarding-code-sample">
        <h2 className="onboarding-code-sample-headline">{t('onboarding.step5.sdkHeadline')}</h2>
        <div className="onboarding-code-block-wrap">
          <pre className="onboarding-code-block">
            <code>{sdkSample}</code>
          </pre>
          <button className="onboarding-code-copy-button" onClick={handleCopySample} type="button">
            {copied ? <Check size={14} /> : <Copy size={14} />}
            {copied ? t('onboarding.common.copied') : t('onboarding.common.copy')}
          </button>
        </div>
      </section>

      <footer className="onboarding-step-footer onboarding-done-actions">
        <button
          className="onboarding-primary-button"
          data-onboarding-go-to-dashboard="true"
          data-onboarding-go-to-workspaces="true"
          disabled={isLoading}
          onClick={() => void onComplete()}
          type="button"
        >
          <LayoutDashboard size={16} />
          {t('onboarding.step5.goToWorkspaces')}
        </button>
        <a
          className="onboarding-secondary-button"
          data-onboarding-read-docs="true"
          href={DOCS_URL}
          rel="noopener noreferrer"
          target="_blank"
        >
          <BookOpen size={16} />
          {t('onboarding.step5.readDocs')}
        </a>
        {playgroundReady ? (
          <a
            className="onboarding-tertiary-button"
            data-onboarding-open-playground="true"
            href={PLAYGROUND_URL}
          >
            <PlayCircle size={16} />
            {t('onboarding.step5.openPlayground')}
          </a>
        ) : null}
      </footer>
    </div>
  )
}

export default StepDone
