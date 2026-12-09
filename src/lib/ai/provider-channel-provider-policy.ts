import type { ProviderId } from '#/lib/ai/models'

/**
 * Providers whose Chat adapters accept an operator-managed credential and
 * base URL. OpenRouter remains intentionally BYOK-only by product policy.
 */
export const managedProviderChannelProviders = Object.freeze([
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
] satisfies ProviderId[])

const providerSet = new Set<string>(managedProviderChannelProviders)

export function isManagedProviderChannelProvider(
  input: unknown,
): input is (typeof managedProviderChannelProviders)[number] {
  return typeof input === 'string' && providerSet.has(input)
}
