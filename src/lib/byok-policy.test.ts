import { describe, expect, it } from 'vitest'

import { parseByokPolicyList } from '#/lib/byok-policy'

describe('BYOK policy list parsing', () => {
  it.each([undefined, null])('maps %s to an unrestricted policy', (input) => {
    expect(parseByokPolicyList(input, 'allowed_models')).toEqual({
      ok: true,
      value: null,
    })
  })

  it('preserves an empty list as a deny-all policy', () => {
    expect(parseByokPolicyList([], 'allowed_models')).toEqual({
      ok: true,
      value: '[]',
    })
  })

  it('trims and serializes valid values', () => {
    expect(
      parseByokPolicyList(
        [' openai/gpt-4.1-mini ', 'anthropic/claude-sonnet-4'],
        'allowed_models',
      ),
    ).toEqual({
      ok: true,
      value: '["openai/gpt-4.1-mini","anthropic/claude-sonnet-4"]',
    })
  })

  it.each([
    'openai/gpt-4.1-mini',
    ['openai/gpt-4.1-mini', 42],
    ['openai/gpt-4.1-mini', '   '],
  ])('rejects invalid policy input %#', (input) => {
    expect(parseByokPolicyList(input, 'allowed_models')).toEqual({
      error:
        'allowed_models must be an array of non-empty strings or null.',
      ok: false,
    })
  })

  it('rejects lists above the storage limit instead of truncating them', () => {
    expect(
      parseByokPolicyList(
        Array.from({ length: 101 }, (_, index) => `model-${index}`),
        'allowed_models',
      ),
    ).toEqual({
      error: 'allowed_models must contain at most 100 items.',
      ok: false,
    })
  })
})
