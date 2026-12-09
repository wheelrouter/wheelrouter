import { existsSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { describe, expect, it } from 'vitest'
import {
  INDEPENDENT_CANDIDATE_REQUIRED_CAPABILITIES,
  independentCandidateEquivalenceManifest,
  validateIndependentCandidateEquivalenceManifest,
  type IndependentCandidateEquivalenceManifest,
} from './independent-candidate-equivalence-manifest'

describe('independent candidate equivalence manifest', () => {
  it('covers every required high-risk capability exactly once', () => {
    const ids = independentCandidateEquivalenceManifest.capabilities.map((item) => item.id)
    expect(new Set(ids).size).toBe(ids.length)
    expect(INDEPENDENT_CANDIDATE_REQUIRED_CAPABILITIES.every((id) => ids.includes(id))).toBe(true)
  })

  it('truthfully remains blocked until isolated candidate evidence exists', () => {
    const result = validateIndependentCandidateEquivalenceManifest(independentCandidateEquivalenceManifest)
    expect(result.valid).toBe(true)
    expect(result.ready).toBe(false)
    expect(result.counts).toEqual({ implemented: 0, blocked: 13, not_applicable: 1 })
  })

  it('references only checked-in reusable inputs', () => {
    const paths = independentCandidateEquivalenceManifest.capabilities.flatMap((item) => item.reusable_input_paths)
    expect(paths.length).toBeGreaterThan(0)
    expect(paths.every((path) => existsSync(path))).toBe(true)
    for (const path of paths) {
      expect(() => execFileSync('git', ['ls-files', '--error-unmatch', path], { stdio: 'ignore' })).not.toThrow()
    }
  })

  it('keeps ignored vendor sources external and pinned without claiming implementation', () => {
    const capabilities = independentCandidateEquivalenceManifest.capabilities.filter(item => item.pinned_external_source_paths?.length)
    expect(capabilities.length).toBeGreaterThan(0)
    for (const item of capabilities) {
      expect(item.reusable_input_paths).toContain(independentCandidateEquivalenceManifest.reference.source_lock)
      expect(item.reusable_input_paths.some(path => path.includes('/.source/'))).toBe(false)
      expect(item.status).toBe('blocked')
    }
  })

  it('rejects an implemented claim without verification evidence', () => {
    const manifest = structuredClone(independentCandidateEquivalenceManifest) as IndependentCandidateEquivalenceManifest
    manifest.capabilities[0] = { ...manifest.capabilities[0], status: 'implemented', blocker: null }
    expect(validateIndependentCandidateEquivalenceManifest(manifest).errors).toContain(
      'implemented_without_verification:account.lifecycle',
    )
  })

  it('keeps customer Connect out of the independent candidate without removing the native fallback', () => {
    const connect = independentCandidateEquivalenceManifest.capabilities.find((item) => item.id === 'integration.customer_connect')
    expect(connect).toMatchObject({ required: false, status: 'not_applicable' })
    expect(connect?.notes).toContain('separate N fallback is preserved')
  })

  it('declares a side-effect-free audit surface', () => {
    expect(Object.values(independentCandidateEquivalenceManifest.side_effects).every((value) => value === false)).toBe(true)
  })
})
