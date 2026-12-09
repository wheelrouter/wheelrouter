import { useRef, useState } from 'react'
import { AlertTriangle, Check, Copy } from 'lucide-react'

import type { OnboardingReadiness, StepProps } from '#/components/onboarding/types'

/**
 * StepApiKey — Step 2: workspace ready + one-time API key reveal.
 *
 * SECURITY (A-security.md R1): the plaintext `sk-agw_` key is shown EXACTLY once.
 * - The plaintext is produced by @Backend's one-time POST /api/onboarding/key-reveal
 *   endpoint and surfaced to this component through `plaintextKey` (StepProps),
 *   which the wizard hook gates to step 2 only and clears on advance. This step
 *   therefore NEVER fetches the key itself — it only renders what it's handed.
 * - The plaintext is held ONLY in component memory (mirrored in a useRef so the
 *   copy handler reads the live value), NEVER written to
 *   localStorage/sessionStorage/URL, and NEVER logged (no console.* of the key).
 * - When `plaintextKey` is null we show the masked prefix…last4 with an
 *   "already revealed" note (the key-reveal endpoint returns {revealed:false}
 *   on subsequent calls; plaintext can never be recovered from the hash).
 *
 * Footer: the shell owns the Continue button for step 2 (calls onAdvance()).
 * Advancing clears `plaintextKey` upstream, so no manual scrub is required here.
 */

const KEY_PREFIX_FALLBACK = 'sk-agw_'

function readKeyDisplayHints(readiness: OnboardingReadiness | null): {
  prefix: string
  last4: string
} {
  const acquisition = (readiness?.api_key_acquisition ?? null) as
    | { key_prefix?: string | null; key_last4?: string | null }
    | null
  return {
    last4: acquisition?.key_last4 ?? '',
    prefix: acquisition?.key_prefix ?? KEY_PREFIX_FALLBACK,
  }
}

function buildTypescriptSample(baseUrl: string, keyPlaceholder: string): string {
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
    '',
    'console.log(completion.choices[0].message.content)',
  ].join('\n')
}

function buildRestSample(
  baseUrl: string,
  keyPlaceholder: string,
  curlFromReadiness?: string | null,
): string {
  if (curlFromReadiness && curlFromReadiness.trim().length > 0) {
    return curlFromReadiness
  }
  return [
    `curl ${baseUrl}/v1/chat/completions \\`,
    `  -H "Authorization: Bearer ${keyPlaceholder}" \\`,
    '  -H "Content-Type: application/json" \\',
    `  -d '{"model":"openai/gpt-4o-mini","messages":[{"role":"user","content":"Hello"}]}'`,
  ].join('\n')
}

export function StepApiKey({ readiness, plaintextKey, t }: StepProps) {
  // Mirror the plaintext in a ref so the copy handler always reads the live
  // value without re-subscribing. Never persisted anywhere else.
  const plaintextRef = useRef<string | null>(plaintextKey)
  plaintextRef.current = plaintextKey

  const [copied, setCopied] = useState(false)
  const [activeTab, setActiveTab] = useState<'ts' | 'rest'>('ts')

  const workspaceName =
    (readiness?.workspace?.name as string | undefined) ??
    ((readiness?.default_workspace as { name?: string } | undefined)?.name ?? '')

  const { last4, prefix } = readKeyDisplayHints(readiness)
  const maskedKey = `${prefix}${'•'.repeat(8)}${last4}`

  const baseUrl = typeof window !== 'undefined' ? window.location.origin : 'https://your-domain.example'
  const keyPlaceholder = `${prefix}your-key-here`
  const curlFromReadiness =
    (readiness?.first_success_smoke as { curl_command?: string | null } | undefined)?.curl_command ??
    ((readiness?.first_success_smoke as { operator_packet?: { curl_command?: string | null } } | undefined)
      ?.operator_packet?.curl_command ??
      null)

  const tsSample = buildTypescriptSample(baseUrl, keyPlaceholder)
  const restSample = buildRestSample(baseUrl, keyPlaceholder, curlFromReadiness)

  const revealed = Boolean(plaintextKey)

  const handleCopyKey = async () => {
    const value = plaintextRef.current
    if (!value) return
    try {
      await navigator.clipboard.writeText(value)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 2000)
    } catch {
      // Clipboard denied; the value is still visible for manual selection.
      // Never log the key.
    }
  }

  const handleCopySample = async (sample: string) => {
    try {
      await navigator.clipboard.writeText(sample)
    } catch {
      // no-op
    }
  }

  return (
    <div className="onboarding-step onboarding-step-apikey" data-onboarding-step="apikey">
      <header className="onboarding-step-header">
        <h1 className="onboarding-step-title">{t('onboarding.step2.headline')}</h1>
      </header>

      <div className="onboarding-key-panel">
        <div className="onboarding-key-row">
          <span className="onboarding-key-field-label">{t('onboarding.step2.workspaceLabel')}</span>
          <span className="onboarding-workspace-name" data-onboarding-workspace="true">
            {workspaceName}
          </span>
        </div>

        <div className="onboarding-key-row">
          <span className="onboarding-key-field-label">{t('onboarding.step2.keyLabel')}</span>
          <div className="onboarding-key-value-wrap">
            <code
              className="onboarding-key-value"
              data-onboarding-key-display="true"
              data-onboarding-key-revealed={revealed ? 'true' : 'false'}
            >
              {revealed ? plaintextKey : maskedKey}
            </code>

            {revealed ? (
              <button
                className="onboarding-key-copy-button"
                data-onboarding-copy-key="true"
                onClick={handleCopyKey}
                type="button"
              >
                {copied ? <Check size={14} /> : <Copy size={14} />}
                {copied ? t('onboarding.common.copied') : t('onboarding.step2.copyKey')}
              </button>
            ) : null}
          </div>
        </div>

        {revealed ? (
          <p className="onboarding-key-warning" data-onboarding-key-warning="true">
            <AlertTriangle size={14} />
            {t('onboarding.step2.warnOnce')}
          </p>
        ) : (
          <p className="onboarding-key-note" data-onboarding-key-already-shown="true">
            {t('onboarding.step2.alreadyShown')}
          </p>
        )}
      </div>

      <section className="onboarding-code-sample">
        <h2 className="onboarding-code-sample-headline">{t('onboarding.step2.sampleHeadline')}</h2>
        <div className="onboarding-code-tabs" role="tablist">
          <button
            aria-selected={activeTab === 'ts'}
            className="onboarding-code-tab"
            data-active={activeTab === 'ts' ? 'true' : 'false'}
            data-onboarding-code-tab="ts"
            onClick={() => setActiveTab('ts')}
            role="tab"
            type="button"
          >
            {t('onboarding.step2.tabTypescript')}
          </button>
          <button
            aria-selected={activeTab === 'rest'}
            className="onboarding-code-tab"
            data-active={activeTab === 'rest' ? 'true' : 'false'}
            data-onboarding-code-tab="rest"
            onClick={() => setActiveTab('rest')}
            role="tab"
            type="button"
          >
            {t('onboarding.step2.tabRest')}
          </button>
        </div>
        <div className="onboarding-code-block-wrap">
          <pre className="onboarding-code-block" data-onboarding-code-active={activeTab}>
            <code>{activeTab === 'ts' ? tsSample : restSample}</code>
          </pre>
          <button
            className="onboarding-code-copy-button"
            onClick={() => handleCopySample(activeTab === 'ts' ? tsSample : restSample)}
            type="button"
          >
            <Copy size={14} />
            {t('onboarding.common.copy')}
          </button>
        </div>
        <p className="onboarding-code-note">{t('onboarding.step2.keyPlaceholderNote')}</p>
      </section>
    </div>
  )
}

export default StepApiKey
