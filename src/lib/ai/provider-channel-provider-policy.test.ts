import { describe, expect, it } from 'vitest'

import {
  isManagedProviderChannelProvider,
  managedProviderChannelProviders,
} from '#/lib/ai/provider-channel-provider-policy'

describe('managed provider channel provider policy', () => {
  it('includes only adapters with managed key and base URL support', () => {
    expect(managedProviderChannelProviders).toEqual([
      'anthropic',
      'baidu',
      'bytedance-seed',
      'deepseek',
      'gemini',
      'groq',
      'mistral',
      'moonshotai',
      'openai',
      'qwen',
      'tencent',
      'together',
      'xai',
      'z-ai',
    ])
    expect(Object.isFrozen(managedProviderChannelProviders)).toBe(true)
  })

  it('keeps the explicit OpenRouter BYOK-only boundary out of managed channels', () => {
    expect(isManagedProviderChannelProvider('openrouter')).toBe(false)
    expect(isManagedProviderChannelProvider('gateway')).toBe(false)
    expect(isManagedProviderChannelProvider('openai')).toBe(true)
  })

  it.each(['bytedance-seed', 'tencent', 'qwen', 'baidu', 'z-ai'])(
    'accepts managed provider %s',
    (provider) => {
      expect(isManagedProviderChannelProvider(provider)).toBe(true)
    },
  )
})
