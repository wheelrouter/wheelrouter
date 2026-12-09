// BYOK provider catalog.
//
// Single source of truth for the "bring your own key" provider list shown in
// the dashboard and validated server-side. Kept framework-free so it is safe to
// import from both client components and server-only modules.
//
// Adding a provider here makes it selectable in the dashboard AND accepted by
// the server (see `normalizeProvider` in `byok.server.ts`, which validates
// against `byokProviderIds`). Validation stays a strict allowlist; this is not
// an accept-anything list.
//
// Metadata rules (honesty first):
// - `id` is stable and must never change once shipped (it is persisted).
// - `label` is the brand name, rendered as-is (not translated).
// - `baseUrl` is the provider's public API base; omit it when it is
//   deployment/region-specific (Azure, Bedrock, Vertex) or not confidently
//   known. Never invent a base URL.
// - `keyHint` is the well-known key prefix, when the provider uses one.

export type ByokProvider = {
  baseUrl?: string
  id: string
  keyHint?: string
  label: string
}

export const byokProviderCatalog: ReadonlyArray<ByokProvider> = [
  // --- Original supported set (ids must stay identical) ---
  {
    baseUrl: 'https://api.openai.com/v1',
    id: 'openai',
    keyHint: 'sk-',
    label: 'OpenAI',
  },
  {
    baseUrl: 'https://api.anthropic.com',
    id: 'anthropic',
    keyHint: 'sk-ant-',
    label: 'Anthropic',
  },
  {
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
    id: 'gemini',
    keyHint: 'AIza',
    label: 'Google Gemini',
  },
  {
    baseUrl: 'https://api.mistral.ai/v1',
    id: 'mistral',
    label: 'Mistral AI',
  },
  {
    baseUrl: 'https://api.deepseek.com',
    id: 'deepseek',
    keyHint: 'sk-',
    label: 'DeepSeek',
  },
  {
    baseUrl: 'https://api.x.ai/v1',
    id: 'xai',
    keyHint: 'xai-',
    label: 'xAI',
  },
  {
    baseUrl: 'https://api.groq.com/openai/v1',
    id: 'groq',
    keyHint: 'gsk_',
    label: 'Groq',
  },
  {
    baseUrl: 'https://api.together.xyz/v1',
    id: 'together',
    label: 'Together AI',
  },

  // --- OpenRouter-aligned expansion ---
  {
    baseUrl: 'https://api.fireworks.ai/inference/v1',
    id: 'fireworks',
    keyHint: 'fw_',
    label: 'Fireworks AI',
  },
  {
    baseUrl: 'https://api.perplexity.ai',
    id: 'perplexity',
    keyHint: 'pplx-',
    label: 'Perplexity',
  },
  {
    baseUrl: 'https://api.cohere.com/v1',
    id: 'cohere',
    label: 'Cohere',
  },
  {
    baseUrl: 'https://api.deepinfra.com/v1/openai',
    id: 'deepinfra',
    label: 'DeepInfra',
  },
  {
    baseUrl: 'https://api.cerebras.ai/v1',
    id: 'cerebras',
    label: 'Cerebras',
  },
  {
    baseUrl: 'https://api.novita.ai/v3/openai',
    id: 'novita',
    label: 'Novita AI',
  },
  {
    baseUrl: 'https://api.hyperbolic.xyz/v1',
    id: 'hyperbolic',
    label: 'Hyperbolic',
  },
  {
    baseUrl: 'https://api.sambanova.ai/v1',
    id: 'sambanova',
    label: 'SambaNova',
  },
  {
    baseUrl: 'https://integrate.api.nvidia.com/v1',
    id: 'nvidia',
    label: 'NVIDIA',
  },
  {
    baseUrl: 'https://inference.baseten.co/v1',
    id: 'baseten',
    label: 'Baseten',
  },
  {
    baseUrl: 'https://api.featherless.ai/v1',
    id: 'featherless',
    label: 'Featherless',
  },
  {
    baseUrl: 'https://api.lambda.ai/v1',
    id: 'lambda',
    label: 'Lambda',
  },
  {
    baseUrl: 'https://openrouter.ai/api/v1',
    id: 'openrouter',
    keyHint: 'sk-or-',
    label: 'OpenRouter',
  },
  {
    baseUrl: 'https://api.moonshot.ai/v1',
    id: 'moonshot',
    label: 'Moonshot AI',
  },
  {
    baseUrl: 'https://api.ai21.com/studio/v1',
    id: 'ai21',
    label: 'AI21 Labs',
  },
  {
    baseUrl: 'https://api.voyageai.com/v1',
    id: 'voyage',
    keyHint: 'pa-',
    label: 'Voyage AI',
  },
  {
    baseUrl: 'https://dashscope-intl.aliyuncs.com/compatible-mode/v1',
    id: 'alibaba',
    label: 'Alibaba (Qwen)',
  },
  // Base URL intentionally omitted: deployment/region-specific endpoints.
  {
    id: 'azure',
    label: 'Azure OpenAI',
  },
  {
    id: 'bedrock',
    label: 'Amazon Bedrock',
  },
  {
    id: 'vertex',
    label: 'Google Vertex AI',
  },
]

export const byokProviderIds: ReadonlyArray<string> = byokProviderCatalog.map(
  (provider) => provider.id,
)

const byokProviderIdSet = new Set(byokProviderIds)

export function isKnownByokProvider(value: unknown): value is string {
  return typeof value === 'string' && byokProviderIdSet.has(value)
}
