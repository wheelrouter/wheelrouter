export type GatewayCliConfig = Readonly<{
  baseUrl: string
  apiKey: string
}>

export type GatewayCliConfigErrorCode =
  | 'base_url_required'
  | 'base_url_invalid'
  | 'base_url_protocol_not_allowed'
  | 'base_url_http_not_loopback'
  | 'base_url_credentials_not_allowed'
  | 'base_url_query_not_allowed'
  | 'base_url_fragment_not_allowed'
  | 'api_key_required'
  | 'api_key_too_long'

const ERROR_MESSAGES: Readonly<Record<GatewayCliConfigErrorCode, string>> =
  Object.freeze({
    base_url_required: 'AI_GATEWAY_BASE_URL is required.',
    base_url_invalid: 'AI_GATEWAY_BASE_URL must be a valid absolute URL.',
    base_url_protocol_not_allowed:
      'AI_GATEWAY_BASE_URL must use HTTPS or loopback HTTP.',
    base_url_http_not_loopback:
      'AI_GATEWAY_BASE_URL may use HTTP only for a loopback host.',
    base_url_credentials_not_allowed:
      'AI_GATEWAY_BASE_URL must not include credentials.',
    base_url_query_not_allowed:
      'AI_GATEWAY_BASE_URL must not include a query string.',
    base_url_fragment_not_allowed:
      'AI_GATEWAY_BASE_URL must not include a fragment.',
    api_key_required: 'AI_GATEWAY_API_KEY is required.',
    api_key_too_long: 'AI_GATEWAY_API_KEY must be at most 512 characters.',
  })

export class GatewayCliConfigError extends Error {
  override readonly name = 'GatewayCliConfigError'

  constructor(readonly code: GatewayCliConfigErrorCode) {
    super(ERROR_MESSAGES[code])
  }
}

type GatewayCliEnvironment = Readonly<{
  AI_GATEWAY_BASE_URL?: string
  AI_GATEWAY_API_KEY?: string
}>

export function readGatewayCliConfig(
  environment: GatewayCliEnvironment,
): GatewayCliConfig {
  const baseUrl = readBaseUrl(environment.AI_GATEWAY_BASE_URL)
  const apiKey = readApiKey(environment.AI_GATEWAY_API_KEY)

  return Object.freeze({ baseUrl, apiKey })
}

function readBaseUrl(value: string | undefined): string {
  const input = value?.trim() ?? ''
  if (input === '') throw new GatewayCliConfigError('base_url_required')

  let url: URL
  try {
    url = new URL(input)
  } catch {
    throw new GatewayCliConfigError('base_url_invalid')
  }

  if (url.protocol !== 'https:' && url.protocol !== 'http:') {
    throw new GatewayCliConfigError('base_url_protocol_not_allowed')
  }
  if (url.username !== '' || url.password !== '') {
    throw new GatewayCliConfigError('base_url_credentials_not_allowed')
  }
  if (url.search !== '') {
    throw new GatewayCliConfigError('base_url_query_not_allowed')
  }
  if (url.hash !== '') {
    throw new GatewayCliConfigError('base_url_fragment_not_allowed')
  }
  if (url.protocol === 'http:' && !isLoopbackHostname(url.hostname)) {
    throw new GatewayCliConfigError('base_url_http_not_loopback')
  }

  const pathWithoutTrailingSlashes = url.pathname.replace(/\/+$/, '')
  url.pathname = pathWithoutTrailingSlashes.endsWith('/v1')
    ? pathWithoutTrailingSlashes
    : `${pathWithoutTrailingSlashes}/v1`

  return url.toString().replace(/\/$/, '')
}

function readApiKey(value: string | undefined): string {
  const apiKey = value?.trim() ?? ''
  if (apiKey === '') throw new GatewayCliConfigError('api_key_required')
  if (apiKey.length > 512) {
    throw new GatewayCliConfigError('api_key_too_long')
  }
  return apiKey
}

function isLoopbackHostname(hostname: string): boolean {
  const normalized = hostname.toLowerCase()
  if (normalized === 'localhost' || normalized === '[::1]') return true

  const octets = normalized.split('.')
  return (
    octets.length === 4 &&
    octets[0] === '127' &&
    octets.every((octet) => /^\d{1,3}$/.test(octet) && Number(octet) <= 255)
  )
}
