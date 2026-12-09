import { readFileSync } from 'node:fs'

import { describe, expect, it } from 'vitest'

const runbook = readFileSync(
  new URL(
    '../../docs/providers/provider-channel-production-acceptance.md',
    import.meta.url,
  ),
  'utf8',
)
const normalizedRunbook = runbook.replace(/\s+/g, ' ')

describe('Provider Channel production acceptance runbook contract', () => {
  it('keeps the four acceptance stages separate', () => {
    expect(normalizedRunbook).toContain('Stage 1: offline readiness')
    expect(normalizedRunbook).toContain('Stage 2: single-dispatch enablement')
    expect(normalizedRunbook).toContain('Stage 3: recovery probe acceptance')
    expect(normalizedRunbook).toContain('Stage 4: future multi-attempt enablement')
    expect(normalizedRunbook).toContain(
      'Never promote `accepted_offline` to `accepted_live`',
    )
  })

  it('prohibits routine Provider traffic and requires explicit live authorization', () => {
    expect(normalizedRunbook).toContain(
      'Routine checks MUST NOT send real Provider traffic.',
    )
    expect(normalizedRunbook).toContain(
      'Production or live acceptance requires explicit user authorization in the current task',
    )
    expect(normalizedRunbook).toContain(
      'do not infer it from single-dispatch authorization',
    )
  })

  it('requires operator-supplied Cloudflare mapping and bindings without recording identifiers or secrets', () => {
    expect(normalizedRunbook).toContain(
      'an operator must supply and verify the Cloudflare Secrets Store mapping and Worker bindings out of band',
    )
    expect(normalizedRunbook).toContain(
      'MUST NOT record secret values, Secrets Store IDs, account IDs, resource IDs, credential references',
    )
    expect(normalizedRunbook).toContain(
      'without exposing its value',
    )
  })

  it('keeps recovery default-off and controlled', () => {
    expect(normalizedRunbook).toContain('Recovery is default-off.')
    expect(normalizedRunbook).toContain(
      'an injected transport or a controlled probe that cannot reach a real Provider',
    )
    expect(normalizedRunbook).toContain(
      'must not carry customer prompts, customer API keys, model generations, or billable inference input',
    )
  })

  it('labels isolated database evidence without claiming production acceptance', () => {
    expect(normalizedRunbook).toContain(
      'capture evidence from an isolated local PostgreSQL database only',
    )
    expect(normalizedRunbook).toContain(
      'isolated local database evidence',
    )
    expect(normalizedRunbook).toContain(
      'never production migration evidence',
    )
  })

  it('keeps multiple attempts disabled without exact durable zero-cost evidence', () => {
    expect(normalizedRunbook).toContain('Multiple Provider attempts remain disabled.')
    expect(normalizedRunbook).toContain(
      'a trusted Provider adapter to emit durable evidence for the exact failed attempt and exact reservation',
    )
    expect(normalizedRunbook).toContain('zero prompt tokens')
    expect(normalizedRunbook).toContain('zero completion tokens')
    expect(normalizedRunbook).toContain('zero total tokens')
    expect(normalizedRunbook).toContain('zero upstream cost')
    expect(normalizedRunbook).toContain(
      'the reservation is settled/released with zero reserved tokens remaining',
    )
    expect(normalizedRunbook).toContain(
      'A transport error alone is never zero-cost evidence.',
    )
  })

  it('requires fail-closed rollback and cost reconciliation', () => {
    expect(normalizedRunbook).toContain(
      'restore the previous routing revision and keep multiple attempts disabled',
    )
    expect(normalizedRunbook).toContain(
      'never coerce unknown cost to zero',
    )
    expect(normalizedRunbook).toContain(
      'ask the authorized operator to rotate/revoke it in Cloudflare',
    )
  })

  it('defines a metadata-only redaction boundary', () => {
    expect(normalizedRunbook).toContain(
      'It MUST NOT contain secret values, binding values, Secrets Store IDs',
    )
    expect(normalizedRunbook).toContain(
      'request/response payloads, prompts, model generations',
    )
    expect(normalizedRunbook).toContain(
      'reservation/attempt IDs, raw Provider errors, stack traces, or unredacted logs',
    )
    expect(normalizedRunbook).toContain(
      'retain only a fixed safe code',
    )
  })
})
