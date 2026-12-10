import { describe, expect, it, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import { handleSecureHttpRequest } from './http-security'

describe('HTTP security boundary', () => {
  it('also declares headers for assets served without Worker execution', () => {
    const assetHeaders = readFileSync('public/_headers', 'utf8')
    expect(assetHeaders).toContain('Strict-Transport-Security: max-age=86400')
    expect(assetHeaders).toContain('X-Content-Type-Options: nosniff')
    expect(assetHeaders).toContain("frame-ancestors 'none'")
  })
  it('redirects plaintext requests before application/database access, preserving method/path/query', async () => {
    const next = vi.fn().mockResolvedValue(new Response('private'))
    const result = await handleSecureHttpRequest(
      new Request('http://wheelrouter.com/login?next=%2Fdashboard', { method: 'POST' }), next,
    )
    expect(result.status).toBe(308)
    expect(result.headers.get('location')).toBe('https://wheelrouter.com/login?next=%2Fdashboard')
    expect(next).not.toHaveBeenCalled()
  })

  it('adds browser defenses without blocking inline hydration or wallet providers', async () => {
    const result = await handleSecureHttpRequest(new Request('https://wheelrouter.com/login'),
      async () => new Response('<script>hydrate()</script>', { headers: { 'content-type': 'text/html' } }))
    expect(result.headers.get('strict-transport-security')).toBe('max-age=86400')
    expect(result.headers.get('content-security-policy')).toContain("frame-ancestors 'none'")
    expect(result.headers.get('content-security-policy')).not.toContain('script-src')
    expect(result.headers.get('x-content-type-options')).toBe('nosniff')
    expect(result.headers.get('referrer-policy')).toBe('strict-origin-when-cross-origin')
    expect(result.headers.get('permissions-policy')).toContain('camera=()')
  })

  it.each(['/api/auth/get-session', '/api/auth/callback/github', '/dashboard', '/login', '/register'])(
    'prevents sensitive caching: %s', async path => {
      const result = await handleSecureHttpRequest(new Request(`https://wheelrouter.com${path}`),
        async () => new Response('{}', { headers: { 'cache-control': 'public, max-age=600' } }))
      expect(result.headers.get('cache-control')).toBe('private, no-store')
    },
  )

  it('preserves OAuth redirects, separate cookies and response status', async () => {
    const headers = new Headers({ location: 'https://github.com/login/oauth/authorize' })
    headers.append('set-cookie', 'session=fixture; Secure; HttpOnly; Path=/')
    headers.append('set-cookie', 'state=fixture; Secure; HttpOnly; Path=/')
    const result = await handleSecureHttpRequest(new Request('https://wheelrouter.com/api/auth/callback/github'),
      async () => new Response(null, { status: 302, headers }))
    expect(result.status).toBe(302)
    expect(result.headers.get('location')).toBe('https://github.com/login/oauth/authorize')
    expect(result.headers.getSetCookie()).toHaveLength(2)
  })

  it('does not buffer SSE or replace public asset caching', async () => {
    const body = new ReadableStream({ start(controller) { controller.enqueue(new TextEncoder().encode('data: fixture\n\n')); controller.close() } })
    const response = new Response(body, { headers: { 'content-type': 'text/event-stream', 'cache-control': 'no-cache' } })
    const result = await handleSecureHttpRequest(new Request('https://wheelrouter.com/v1/chat/completions'), async () => response)
    expect(result.body).toBe(body)
    expect(await result.text()).toBe('data: fixture\n\n')
    expect(result.headers.get('cache-control')).toBe('no-cache')
  })

  it('forces no-store on any cookie-setting response', async () => {
    const result = await handleSecureHttpRequest(new Request('https://wheelrouter.com/'),
      async () => new Response('ok', { headers: { 'set-cookie': 'fixture=value' } }))
    expect(result.headers.get('cache-control')).toBe('private, no-store')
  })

  it('rejects reflected unknown hosts rather than constructing an open redirect', async () => {
    const next = vi.fn()
    const result = await handleSecureHttpRequest(new Request('http://attacker.invalid/login'), next)
    expect(result.status).toBe(400)
    expect(next).not.toHaveBeenCalled()
    expect(result.headers.get('location')).toBeNull()
  })
})
