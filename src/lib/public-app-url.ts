const LOCAL_APP_URL = 'http://localhost:3000'

export function resolvePublicAppUrl(
  env: NodeJS.ProcessEnv = process.env,
): string {
  const isRender = env.RENDER === 'true'
  const isProduction = env.NODE_ENV === 'production' || isRender
  const configuredUrl = readNonEmpty(env.BETTER_AUTH_URL)

  if (isProduction && !configuredUrl) {
    throw new Error('BETTER_AUTH_URL must be configured in production.')
  }

  const rawUrl = configuredUrl ?? LOCAL_APP_URL
  let url: URL

  try {
    url = new URL(rawUrl)
  } catch {
    throw new Error('BETTER_AUTH_URL must be an absolute HTTP(S) URL.')
  }

  if (!['http:', 'https:'].includes(url.protocol)) {
    throw new Error('BETTER_AUTH_URL must use HTTP(S).')
  }

  if (
    url.username ||
    url.password ||
    url.pathname !== '/' ||
    url.search ||
    url.hash
  ) {
    throw new Error(
      'BETTER_AUTH_URL must be an origin without credentials or a path.',
    )
  }

  if (
    isProduction &&
    (url.protocol !== 'https:' || isPrivateHostname(url.hostname))
  ) {
    throw new Error(
      'BETTER_AUTH_URL must be a public HTTPS origin in production.',
    )
  }

  return url.origin
}

function readNonEmpty(value: string | undefined) {
  const normalized = value?.trim()
  return normalized ? normalized : undefined
}

function isPrivateHostname(hostname: string) {
  const normalized = hostname.toLowerCase().replace(/^\[|\]$/g, '')

  if (
    normalized === 'localhost' ||
    normalized.endsWith('.localhost') ||
    normalized === '::1' ||
    normalized === '0.0.0.0'
  ) {
    return true
  }

  const octets = normalized.split('.').map(Number)
  if (
    octets.length !== 4 ||
    octets.some(
      (octet) => !Number.isInteger(octet) || octet < 0 || octet > 255,
    )
  ) {
    return false
  }

  return (
    octets[0] === 10 ||
    octets[0] === 127 ||
    (octets[0] === 169 && octets[1] === 254) ||
    (octets[0] === 172 && octets[1]! >= 16 && octets[1]! <= 31) ||
    (octets[0] === 192 && octets[1] === 168)
  )
}
