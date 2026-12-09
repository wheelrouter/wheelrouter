import { readFileSync } from 'node:fs'

import { describe, expect, it } from 'vitest'

const runbook = readFileSync(
  new URL(
    '../../docs/billing/saved-card-off-session-acceptance.md',
    import.meta.url,
  ),
  'utf8',
)
const normalizedRunbook = runbook.replace(/\s+/g, ' ')

describe('saved-card off-session acceptance runbook contract', () => {
  it('keeps offline, Stripe test-mode, and live acceptance separate', () => {
    expect(normalizedRunbook).toContain('Stage 1: offline contract checks')
    expect(normalizedRunbook).toContain(
      'Stage 2: authorized Stripe test-mode acceptance',
    )
    expect(normalizedRunbook).toContain('Stage 3: authorized live acceptance')
    expect(normalizedRunbook).toContain(
      'Never promote offline or test-mode evidence to live acceptance.',
    )
  })

  it('requires fresh current-task authorization for every Stripe operation', () => {
    expect(normalizedRunbook).toContain(
      'Any Stripe operation requires explicit user authorization in the current task immediately before that operation.',
    )
    expect(normalizedRunbook).toContain(
      'requires fresh, explicit user authorization in the current task immediately before every Stripe operation',
    )
    expect(normalizedRunbook).toContain(
      'Test-mode approval does not carry over.',
    )
  })

  it('uses only existing invited accounts and payment methods', () => {
    expect(normalizedRunbook).toContain(
      'Use only an existing invited test account and an existing payment method supplied by the user.',
    )
    expect(normalizedRunbook).toContain(
      'The agent MUST NOT create an account, card, payment method, or synthetic saved-card consent record.',
    )
    expect(normalizedRunbook).toContain(
      'the agent MUST NOT create or save a real card or payment method',
    )
  })

  it('keeps routine checks offline and missing Stripe configuration blocked', () => {
    expect(normalizedRunbook).toContain(
      'Routine checks exercise no real card, charge, saved payment method, email, or production configuration.',
    )
    expect(normalizedRunbook).toContain(
      'They make no Stripe or other network request.',
    )
    expect(normalizedRunbook).toContain(
      'If `STRIPE_SECRET_KEY` is absent, Stripe acceptance remains blocked.',
    )
  })

  it('binds acceptance to the exact environment and attribution chain', () => {
    expect(normalizedRunbook).toContain(
      'confirm the exact billing environment is `test`, `livemode=false`',
    )
    expect(normalizedRunbook).toContain(
      'exact attribution across the Stripe PaymentIntent, internal payment order, wallet ledger entry, billing environment, Workspace, currency, and amount',
    )
    expect(normalizedRunbook).toContain(
      'exact production billing environment, `livemode=true`',
    )
  })

  it('requires bounded threshold and amount checks', () => {
    expect(normalizedRunbook).toContain(
      'low-balance threshold and Auto Top-Up amount are integer values in the canonical unit',
    )
    expect(normalizedRunbook).toContain(
      'strictly within approved minimum and maximum boundaries',
    )
    expect(normalizedRunbook).toContain(
      'Reject zero, negative, fractional, overflow, cross-currency, and environment-mismatched values.',
    )
  })

  it('requires idempotent replay, concurrency, persistence, and recovery', () => {
    expect(normalizedRunbook).toContain(
      'one order, one PaymentIntent, one charge outcome, and one wallet grant',
    )
    expect(normalizedRunbook).toContain(
      'A persisted PaymentIntent is retrieved instead of creating a second one',
    )
    expect(normalizedRunbook).toContain(
      'Verify recovery from timeout, process interruption, webhook replay, and credit-delivery failure.',
    )
    expect(normalizedRunbook).toContain('isolated local PostgreSQL evidence')
  })

  it('requires disable-first rollback and no blind retry', () => {
    expect(normalizedRunbook).toContain('Disable Auto Top-Up first.')
    expect(normalizedRunbook).toContain(
      'must not be retried blindly',
    )
    expect(normalizedRunbook).toContain(
      'Resume fulfillment for an already captured PaymentIntent rather than creating another charge.',
    )
  })

  it('limits evidence to metadata and rejects sensitive billing data', () => {
    expect(normalizedRunbook).toContain('Metadata-only evidence')
    expect(normalizedRunbook).toContain(
      'Evidence MUST NOT include `STRIPE_SECRET_KEY`',
    )
    expect(normalizedRunbook).toContain(
      'card number, expiry, CVC, payment-method fingerprint, customer email, billing address, receipt URL',
    )
    expect(normalizedRunbook).toContain(
      'record only fixed match/mismatch status and approved redacted references',
    )
  })
})
