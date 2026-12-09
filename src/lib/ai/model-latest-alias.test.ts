import { describe, expect, it } from 'vitest'

import {
  listLatestModelAliasesForModel,
  parseLatestModelAlias,
  resolveLatestModelAlias,
} from './model-latest-alias'
import { findGatewayModel, findGatewayModelInCatalog, gatewayModels, listOpenAICompatibleModels } from './models'

describe('parseLatestModelAlias', () => {
  it('parses the OpenRouter tilde-prefixed latest syntax', () => {
    expect(parseLatestModelAlias('~anthropic/claude-latest')).toEqual({
      vendor: 'anthropic',
      family: 'claude',
    })
    expect(parseLatestModelAlias('~openai/latest')).toEqual({
      vendor: 'openai',
      family: '',
    })
  })

  it('parses the plain latest syntax', () => {
    expect(parseLatestModelAlias('anthropic/claude-opus-latest')).toEqual({
      vendor: 'anthropic',
      family: 'claude-opus',
    })
    expect(parseLatestModelAlias('gemini/latest')).toEqual({
      vendor: 'gemini',
      family: '',
    })
  })

  it('returns null for non-latest ids and bad input', () => {
    expect(parseLatestModelAlias('openai/gpt-4.1-mini')).toBeNull()
    expect(parseLatestModelAlias('latest')).toBeNull()
    expect(parseLatestModelAlias('')).toBeNull()
    expect(parseLatestModelAlias(null)).toBeNull()
    expect(parseLatestModelAlias(42)).toBeNull()
  })
})

describe('resolveLatestModelAlias', () => {
  it('resolves a vendor latest alias to the newest concrete model', () => {
    expect(resolveLatestModelAlias('~anthropic/latest', gatewayModels)).toBe(
      'anthropic/claude-sonnet-5',
    )
    expect(resolveLatestModelAlias('anthropic/latest', gatewayModels)).toBe(
      'anthropic/claude-sonnet-5',
    )
  })

  it('resolves a family-scoped latest alias within the same vendor', () => {
    expect(
      resolveLatestModelAlias('~anthropic/claude-sonnet-latest', gatewayModels),
    ).toBe('anthropic/claude-sonnet-5')
    expect(resolveLatestModelAlias('~anthropic/claude-latest', gatewayModels)).toBe(
      'anthropic/claude-sonnet-5',
    )
    expect(resolveLatestModelAlias('~openai/gpt-latest', gatewayModels)).toBe(
      'openai/gpt-6.1-sol',
    )
    expect(
      resolveLatestModelAlias('~openai/gpt-4.1-latest', gatewayModels),
    ).toBe('openai/gpt-4.1')
  })

  it('passes through unknown vendor/family aliases as null', () => {
    expect(
      resolveLatestModelAlias('~nonexistent/latest', gatewayModels),
    ).toBeNull()
    expect(
      resolveLatestModelAlias('~anthropic/gpt-latest', gatewayModels),
    ).toBeNull()
    expect(resolveLatestModelAlias('openai/gpt-4.1-mini', gatewayModels)).toBeNull()
  })
})

describe('findGatewayModel latest-alias integration', () => {
  it('resolves tilde latest aliases to concrete models before routing', () => {
    expect(findGatewayModel('~anthropic/latest')?.id).toBe(
      'anthropic/claude-sonnet-5',
    )
    expect(findGatewayModel('anthropic/claude-opus-4.1')?.id).toBe(
      'anthropic/claude-opus-4.8',
    )
    expect(findGatewayModel('~openai/gpt-4.1-latest')?.id).toBe('openai/gpt-4.1')
    expect(findGatewayModel('xai/latest')?.id).toBe('xai/grok-4.3')
  })

  it('preserves concrete ids whose slug ends in -latest', () => {
    // mistral-medium-latest is a real upstream model id, not an alias.
    expect(findGatewayModel('mistral/mistral-medium-latest')?.id).toBe(
      'mistral/mistral-medium-latest',
    )
  })

  it('resolves only within the supplied callable catalog and prefers concrete latest ids', () => {
    const olderOpenAi = gatewayModels.find((model) => model.id === 'openai/gpt-4.1')!
    const concreteLatest = gatewayModels.find((model) => model.id === 'mistral/mistral-medium-latest')!

    expect(findGatewayModelInCatalog('~openai/gpt-latest', [olderOpenAi])?.id).toBe(
      olderOpenAi.id,
    )
    expect(findGatewayModelInCatalog('openai/latest', [olderOpenAi])).toBeNull()
    expect(findGatewayModelInCatalog(concreteLatest.id, [concreteLatest])).toBe(
      concreteLatest,
    )
  })

  it('returns null for unknown latest aliases so callers can 404', () => {
    expect(findGatewayModel('~nonexistent/latest')).toBeNull()
    expect(findGatewayModel('anthropic/gpt-latest')).toBeNull()
  })

  it('exposes the tilde latest alias in the OpenAI-compatible catalog', () => {
    const catalog = listOpenAICompatibleModels()
    const newestAnthropic = catalog.data.find(
      (model) => model.id === 'anthropic/claude-sonnet-5',
    )
    expect(newestAnthropic?.aliases).toContain('~anthropic/latest')
    expect(newestAnthropic?.aliases).toContain('~anthropic/claude-latest')
    expect(newestAnthropic?.aliases).toContain('~anthropic/claude-sonnet-latest')

    const newestOpus = catalog.data.find(
      (model) => model.id === 'anthropic/claude-opus-4.8',
    )
    expect(newestOpus?.aliases).toContain('anthropic/claude-opus-4.1')
    expect(newestOpus?.aliases).toContain('~anthropic/claude-opus-latest')

    const olderAnthropic = catalog.data.find(
      (model) => model.id === 'anthropic/claude-sonnet-4',
    )
    expect(olderAnthropic?.aliases).not.toContain('~anthropic/latest')
  })

  it('lists only latest aliases that resolve to the concrete model', () => {
    const gpt56Sol = gatewayModels.find(
      (model) => model.id === 'openai/gpt-5.6-sol',
    )!
    const gpt41 = gatewayModels.find((model) => model.id === 'openai/gpt-4.1')!
    const gpt41Mini = gatewayModels.find(
      (model) => model.id === 'openai/gpt-4.1-mini',
    )!

    expect(listLatestModelAliasesForModel(gpt56Sol, gatewayModels)).toEqual(
      ['~openai/gpt-5.6-latest'],
    )
    const gpt61Sol = gatewayModels.find(model => model.id === 'openai/gpt-6.1-sol')!
    expect(listLatestModelAliasesForModel(gpt61Sol, gatewayModels)).toEqual(
      expect.arrayContaining(['~openai/gpt-latest', '~openai/gpt-6.1-latest']),
    )
    expect(listLatestModelAliasesForModel(gpt41, gatewayModels)).toEqual([
      '~openai/gpt-4.1-latest',
    ])
    expect(listLatestModelAliasesForModel(gpt41Mini, gatewayModels)).not.toContain(
      '~openai/gpt-latest',
    )
  })
})
