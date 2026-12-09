import { describe, expect, it } from 'vitest'

import { buildAppRankingActionLabels } from '#/routes/apps'

describe('app ranking attribution link labels', () => {
  it('names real model and provider destinations with their source dimensions', () => {
    const labels = buildAppRankingActionLabels({
      appTitle: 'Research Agent',
      locale: 'en',
      topModel: 'openai/gpt-4.1-mini',
      topProvider: 'openai',
    })

    expect(labels.topModel).toBe(
      'Research Agent top model: openai/gpt-4.1-mini',
    )
    expect(labels.topProvider).toBe('Research Agent top provider: openai')
  })

  it('states unknown attribution without inventing a model or provider', () => {
    const labels = buildAppRankingActionLabels({
      appTitle: 'Unattributed App',
      locale: 'en',
      topModel: null,
      topProvider: null,
    })

    expect(labels.modelUnknown).toBe('Model attribution unknown.')
    expect(labels.providerUnknown).toBe('Provider attribution unknown.')
    expect(labels.modelSearch).not.toContain('top model')
    expect(labels.providerSearch).not.toContain('top provider')
  })

  it('localizes accessible attribution labels for Chinese users', () => {
    const labels = buildAppRankingActionLabels({
      appTitle: '研究助手',
      locale: 'zh-CN',
      topModel: 'anthropic/claude-sonnet',
      topProvider: 'anthropic',
    })

    expect(labels.topModel).toContain('研究助手的 Top 模型')
    expect(labels.topProvider).toContain('anthropic')
    expect(labels.modelUnknown).toBe('模型归因未知。')
  })
})
