import { describe, expect, it } from 'vitest'

import { detectGuardrailPersonName } from '#/lib/guardrail-person-name-detector'

describe('detectGuardrailPersonName', () => {
  it.each([
    'Full name: Jane Doe',
    'name = María José Carreño Quiñones',
    "Customer: Anne-Marie O'Neill",
    'patient is John Paul Smith',
    'Employee - Sarah Connor',
    'CUSTOMER NAME: Alice Johnson',
  ])('detects an explicit contextual label in %j', (input) => {
    const result = detectGuardrailPersonName(input)

    expect(result).toBe(true)
    expect(typeof result).toBe('boolean')
  })

  it.each([
    'Jordan met Taylor after lunch.',
    'The Quick Brown Fox jumps over the fence.',
    'Name the Best Model for this request.',
    'Name Jane Doe',
    'Name: Jane',
    'Name: jane doe',
    'Name: Jane Doe123',
    'Name: Jane Doe_identifier',
    'Name: Jane Doe Smith Jones Brown',
    'Name: The Quick Brown Fox',
    'Model name: Claude Sonnet',
    'Name: Claude Sonnet',
    'Full name: GPT Four',
    'Patient: 李 雷',
  ])('rejects ambiguous prose or an implausible candidate in %j', (input) => {
    expect(detectGuardrailPersonName(input)).toBe(false)
  })

  it.each([null, undefined, 42, {}, [], Symbol('name')])(
    'fails safely for malformed input %#',
    (input) => {
      expect(() => detectGuardrailPersonName(input)).not.toThrow()
      expect(detectGuardrailPersonName(input)).toBe(false)
    },
  )

  it('bounds scanning of huge input', () => {
    const hugeInput = `Full name: Jane Doe ${'x'.repeat(70_000)}`

    expect(detectGuardrailPersonName(hugeInput)).toBe(false)
  })
})
