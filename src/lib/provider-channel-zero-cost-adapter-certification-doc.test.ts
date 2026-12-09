import { readFileSync } from 'node:fs'

import { describe, expect, it } from 'vitest'

const certification = readFileSync(
  new URL(
    '../../docs/providers/provider-channel-zero-cost-adapter-certification.md',
    import.meta.url,
  ),
  'utf8',
)
const normalizedCertification = certification.replace(/\s+/g, ' ')

describe('Provider Channel zero-cost adapter certification contract', () => {
  it('keeps the registry empty and multiple attempts disabled by default', () => {
    expect(normalizedCertification).toContain(
      'The trusted zero-cost adapter registry stays empty until a real adapter',
    )
    expect(normalizedCertification).toContain(
      'Multiple Provider attempts remain disabled while the registry is empty.',
    )
    expect(normalizedCertification).toContain(
      'the registry stays empty and multiple attempts remain disabled',
    )
  })

  it('rejects generic HTTP and transport observations as zero-cost evidence', () => {
    expect(normalizedCertification).toContain(
      'HTTP status, response headers, an error body, and transport errors are insufficient',
    )
    expect(normalizedCertification).toContain(
      'Absence of a usage field is unknown, not zero.',
    )
    expect(normalizedCertification).toContain(
      'Ambiguity is never coerced to zero.',
    )
  })

  it('requires an authoritative versioned Provider contract with exact scope', () => {
    expect(normalizedCertification).toContain(
      'one authoritative Provider contract, one exact contract/API version',
    )
    expect(normalizedCertification).toContain(
      'endpoint family, product, account/tier, region, request mode, and billing scope',
    )
    expect(normalizedCertification).toContain(
      'expiry and recertification triggers',
    )
  })

  it('requires an injected fixture matrix with negative and ambiguous cases', () => {
    expect(normalizedCertification).toContain(
      'All routine certification work uses injected transports and synthetic fixtures',
    )
    expect(normalizedCertification).toContain(
      'duplicate delivery, replay, reordering, process restart, and concurrent finalization',
    )
    expect(normalizedCertification).toContain('Negative and ambiguous cases')
    expect(normalizedCertification).toContain(
      'missing, delayed, partial, estimated, sampled, conflicting, malformed, or version-unknown evidence',
    )
    expect(normalizedCertification).toContain(
      'A mock that directly manufactures an accepted receipt does not certify the adapter.',
    )
  })

  it('requires durable attempt and reservation finalization before retry selection', () => {
    expect(normalizedCertification).toContain(
      'failed attempt, zero-cost accounting receipt, and reservation settlement to finalize durably',
    )
    expect(normalizedCertification).toContain(
      'before routing can select another attempt',
    )
    expect(normalizedCertification).toContain(
      'the failed attempt is finalized before retry authorization',
    )
    expect(normalizedCertification).toContain(
      'zero remaining reservation',
    )
  })

  it('requires isolated PostgreSQL persistence and replay evidence', () => {
    expect(normalizedCertification).toContain(
      'against an isolated local PostgreSQL database',
    )
    expect(normalizedCertification).toContain(
      'replay after restart produces the same decision without another Provider operation',
    )
    expect(normalizedCertification).toContain(
      'isolated PostgreSQL replay evidence',
    )
    expect(normalizedCertification).toContain(
      'It is not evidence that a running application database or production database was migrated or accepted.',
    )
  })

  it('requires explicit current-task authorization before live certification', () => {
    expect(normalizedCertification).toContain(
      'No live certification may run from routine automation.',
    )
    expect(normalizedCertification).toContain(
      'the user must give explicit authorization in the current task',
    )
    expect(normalizedCertification).toContain(
      'Do not enable fallback, hedging, or multiple attempts during certification.',
    )
  })

  it('defines a fail-closed rollback', () => {
    expect(normalizedCertification).toContain(
      'keep or restore single-attempt routing',
    )
    expect(normalizedCertification).toContain(
      'never rewrite unknown usage or cost as zero',
    )
    expect(normalizedCertification).toContain(
      'remove/disable the adapter\'s certification entry',
    )
  })

  it('enforces a metadata-only evidence boundary', () => {
    expect(normalizedCertification).toContain(
      'Evidence MUST exclude URLs, headers, credentials, request/response payloads',
    )
    expect(normalizedCertification).toContain(
      'model or generation data',
    )
    expect(normalizedCertification).toContain(
      'identifiers and IDs, and raw errors',
    )
    expect(normalizedCertification).toContain(
      'assert the redacted shape rather than collecting a sensitive value and masking it later',
    )
  })
})
