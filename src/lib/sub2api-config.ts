/** Pure server-configuration reader. Never serialize apiKey into public readiness data. */
export type Sub2ApiEnvironment = Readonly<Record<string, string | undefined>>
export type Sub2ApiProviderConfig = {
  enabled: boolean
  configured: boolean
  baseUrl: string | null
  apiKey: string | null
  error: string | null
}
export const SUB2API_SUPPORTED_PROVIDERS = ['openai', 'anthropic', 'gemini'] as const
const disabled = (): Sub2ApiProviderConfig => ({ enabled: false, configured: false, baseUrl: null, apiKey: null, error: null })

export function resolveSub2ApiProvider(provider: string, env: Sub2ApiEnvironment = process.env): Sub2ApiProviderConfig {
  if (env.SUB2API_ENABLED?.trim().toLowerCase() !== 'true') return disabled()
  // Never intercept aggregate routers or platforms whose sub2api protocol has
  // not been verified. In particular an OpenRouter user key must stay direct.
  if (!(SUB2API_SUPPORTED_PROVIDERS as readonly string[]).includes(provider)) return disabled()
  const providers = (env.SUB2API_PROVIDERS ?? SUB2API_SUPPORTED_PROVIDERS.join(','))
    .split(',').map(value => value.trim().toLowerCase()).filter(Boolean)
  if (!providers.includes(provider)) return disabled()
  const invalid = (error: string): Sub2ApiProviderConfig => ({ enabled: true, configured: false, baseUrl: null, apiKey: null, error })
  if (providers.some(value => !(SUB2API_SUPPORTED_PROVIDERS as readonly string[]).includes(value))) {
    return invalid('SUB2API_PROVIDERS contains an unsupported provider.')
  }
  let url: URL
  try {
    url = new URL(env.SUB2API_BASE_URL?.trim() || 'http://127.0.0.1:8088/v1')
  } catch {
    return invalid('SUB2API_BASE_URL must be an absolute HTTP loopback or HTTPS URL ending in /v1.')
  }
  const loopback = url.hostname === 'localhost' || url.hostname === '[::1]' || /^127(?:\.\d{1,3}){3}$/.test(url.hostname)
  if (url.username || url.password || url.search || url.hash || !['/v1', '/v1/'].includes(url.pathname) ||
      !(url.protocol === 'https:' || (url.protocol === 'http:' && loopback))) {
    return invalid('SUB2API_BASE_URL must use HTTPS or HTTP loopback, /v1, and no credentials, query or fragment.')
  }
  const providerKey = env[`SUB2API_${provider.toUpperCase()}_API_KEY`]
  const apiKey = (providerKey ?? env.SUB2API_API_KEY)?.trim()
  if (!apiKey || apiKey === 'xxx' || /[\r\n]/.test(apiKey)) {
    return invalid(`SUB2API_${provider.toUpperCase()}_API_KEY (or SUB2API_API_KEY) is not configured.`)
  }
  return { enabled: true, configured: true, baseUrl: `${url.origin}/v1`, apiKey, error: null }
}
