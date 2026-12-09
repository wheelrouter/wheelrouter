import { readFileSync } from 'node:fs'

import { describe, expect, it } from 'vitest'

const runbook = readFileSync(
  new URL(
    '../../docs/billing/low-balance-reminder-acceptance.md',
    import.meta.url,
  ),
  'utf8',
)
const normalizedRunbook = runbook.replace(/\s+/g, ' ')

describe('low-balance reminder acceptance runbook contract', () => {
  it('separates offline, isolated, and live delivery evidence', () => {
    expect(normalizedRunbook).toContain('Stage 1: offline fixture validation')
    expect(normalizedRunbook).toContain(
      'Stage 2: isolated non-production delivery adapter validation',
    )
    expect(normalizedRunbook).toContain(
      'Stage 3: explicitly authorized live delivery',
    )
    expect(normalizedRunbook).toContain('It is not production acceptance')
    expect(normalizedRunbook).toContain(
      'must never be promoted between stages',
    )
  })

  it('keeps routine checks offline and prevents real recipients', () => {
    expect(normalizedRunbook).toContain(
      'It sends no email or external notification',
    )
    expect(normalizedRunbook).toContain(
      'uses an isolated non-production adapter such as a local capture sink or provider sandbox that cannot reach real recipients',
    )
    expect(normalizedRunbook).toContain(
      'Do not use a production distribution list, real customer address, or a transport capable of forwarding externally.',
    )
  })

  it('requires an existing invited account and explicit opt-in', () => {
    expect(normalizedRunbook).toContain(
      'Use only an existing invited account with an existing, explicit opt-in preference',
    )
    expect(normalizedRunbook).toContain(
      'Do not create an account, enroll a user, or infer consent from account activity.',
    )
    expect(normalizedRunbook).toContain(
      'Missing, stale, revoked, or ambiguous consent must fail closed.',
    )
  })

  it('requires current-task authorization before every real message', () => {
    expect(normalizedRunbook).toContain(
      'Never send a real message unless the user gives explicit authorization in the current task immediately before that exact delivery.',
    )
    expect(normalizedRunbook).toContain(
      'fresh, explicit authorization in the current task immediately before one exact real message',
    )
    expect(normalizedRunbook).toContain(
      'General consent to use the product, run tests, or deploy is not authorization to contact a person.',
    )
  })

  it('requires inclusive threshold, cooldown, and dedupe evidence', () => {
    expect(normalizedRunbook).toContain(
      "inclusive low-balance rule: the current balance is at or below the configured threshold",
    )
    expect(normalizedRunbook).toContain(
      'one stable dedupe identity per account, Workspace, currency, threshold episode, and reminder policy version',
    )
    expect(normalizedRunbook).toContain(
      'suppresses retries and repeated crossings throughout the complete cooldown',
    )
    expect(normalizedRunbook).toContain(
      'permits a later reminder only after cooldown expiry while the account remains eligible and opted in',
    )
  })

  it('isolates delivery failures from financial and request state', () => {
    expect(normalizedRunbook).toContain(
      'delivery failure is isolated from wallet, ledger, checkout, Auto Top-Up, and API request success',
    )
    expect(normalizedRunbook).toContain(
      'must not roll back financial state, and must not fan out duplicate messages',
    )
    expect(normalizedRunbook).toContain(
      'Never create a replacement attempt merely because the adapter timed out.',
    )
  })

  it('enforces unsubscribe and disable before dispatch', () => {
    expect(normalizedRunbook).toContain(
      'opt-out, unsubscribe, account removal, and administrative disable take effect before dispatch',
    )
    expect(normalizedRunbook).toContain(
      'Already queued work must re-check the current preference and feature state',
    )
    expect(normalizedRunbook).toContain(
      'subsequent threshold crossings remain suppressed until the account explicitly opts in again',
    )
  })

  it('limits payloads, history, and evidence to safe metadata', () => {
    expect(normalizedRunbook).toContain(
      'The reminder payload must be metadata-only',
    )
    expect(normalizedRunbook).toContain(
      'must not expose destination URL, authorization headers, transport secret',
    )
    expect(normalizedRunbook).toContain(
      'raw provider payload, raw error, stack trace, model, generation, prompt, completion',
    )
    expect(normalizedRunbook).toContain(
      'Do not place URLs, headers, secrets, model or generation data, or raw errors in template variables, metadata, diagnostic fields, logs, history responses, or operator evidence.',
    )
  })

  it('requires audit, rollback, and reconciliation', () => {
    expect(normalizedRunbook).toContain(
      'Audit the preference revision, policy version, threshold episode, cooldown/dedupe decision',
    )
    expect(normalizedRunbook).toContain(
      'Roll back by disabling reminder dispatch first',
    )
    expect(normalizedRunbook).toContain(
      'Reconcile an uncertain attempt using its existing dedupe identity and redacted receipt status.',
    )
    expect(normalizedRunbook).toContain(
      'without deleting financial history or prior immutable audit records',
    )
  })
})
