const sensitivePages = new Set([
  '/login', '/register', '/forgot-password', '/reset-password', '/dashboard',
])

/** Wrap responses without consuming streams or coalescing Set-Cookie headers. */
export async function handleSecureHttpRequest(
  request: Request,
  next: () => Promise<Response>,
  canonicalOrigin = 'https://wheelrouter.com',
): Promise<Response> {
  const url = new URL(request.url)
  const canonical = new URL(canonicalOrigin)
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
  if (url.protocol === 'http:' && !local) {
    if (![canonical.hostname, `www.${canonical.hostname}`].includes(url.hostname)) {
      return new Response('Invalid host', { status: 400 })
    }
    url.protocol = 'https:'
    url.port = ''
    return new Response(null, {
      status: 308,
      headers: { location: url.href, 'cache-control': 'no-store' },
    })
  }
  const response = await next()
  const headers = new Headers(response.headers)
  if (url.protocol === 'https:') {
    // Start with one day, without includeSubDomains/preload. Increase only
    // after verifying every supported origin and independent subdomain policy.
    headers.set('strict-transport-security', 'max-age=86400')
  }
  headers.set('x-content-type-options', 'nosniff')
  headers.set('x-frame-options', 'DENY')
  headers.set('referrer-policy', 'strict-origin-when-cross-origin')
  headers.set('permissions-policy', 'camera=(), microphone=(), geolocation=()')
  // An enforced baseline protects framing/plugins/base URL without breaking
  // TanStack inline hydration, SDK providers or injected extension wallets.
  // Strict script-src requires nonce plumbing, not unsafe-inline or a guessed
  // policy that silently breaks OAuth and page hydration.
  if (!headers.has('content-security-policy')) {
    headers.set('content-security-policy', "base-uri 'self'; object-src 'none'; frame-ancestors 'none'")
  }
  const path = url.pathname.replace(/\/+$/, '') || '/'
  if (path === '/api/auth' || path.startsWith('/api/auth/')
      || sensitivePages.has(path) || path.startsWith('/dashboard/')
      || headers.has('set-cookie')) {
    headers.set('cache-control', 'private, no-store')
  }
  return new Response(response.body, {
    status: response.status, statusText: response.statusText, headers,
  })
}
