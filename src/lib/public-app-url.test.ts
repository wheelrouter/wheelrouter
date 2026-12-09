import { describe, expect, it } from 'vitest'

import { resolvePublicAppUrl } from './public-app-url'

describe('public app URL', () => {
  it('keeps the localhost fallback in development', () => {
    expect(resolvePublicAppUrl({ NODE_ENV: 'development' })).toBe(
      'http://localhost:3000',
    )
  })

  it('fails closed when production has no explicit canonical origin', () => {
    expect(() => resolvePublicAppUrl({ NODE_ENV: 'production' })).toThrow(
      'must be configured in production',
    )
  })

  it('normalizes an explicitly configured origin', () => {
    expect(
      resolvePublicAppUrl({
        BETTER_AUTH_URL: '  https://gateway.example.com/  ',
      }),
    ).toBe('https://gateway.example.com')
  })

  it('accepts an explicit public Render origin', () => {
    expect(
      resolvePublicAppUrl({
        BETTER_AUTH_URL: 'https://gateway.example.com/',
        RENDER: 'true',
      }),
    ).toBe('https://gateway.example.com')
  })

  it('uses the explicit canonical origin instead of the Render service URL', () => {
    expect(
      resolvePublicAppUrl({
        BETTER_AUTH_URL: 'https://gateway.example.com',
        RENDER: 'true',
        RENDER_EXTERNAL_URL: 'https://ai-gateway.onrender.com',
      }),
    ).toBe('https://gateway.example.com')
  })

  it('allows a dynamic loopback origin outside Render', () => {
    expect(
      resolvePublicAppUrl({
        BETTER_AUTH_URL: 'http://127.0.0.1:43127',
      }),
    ).toBe('http://127.0.0.1:43127')
  })

  it.each([
    {},
    { RENDER_EXTERNAL_URL: 'https://ai-gateway.onrender.com' },
    { BETTER_AUTH_URL: '   ' },
  ])('fails closed when Render has no explicit canonical origin', (env) => {
    expect(() => resolvePublicAppUrl({ ...env, RENDER: 'true' })).toThrow(
      'must be configured in production',
    )
  })

  it.each([
    'http://ai-gateway.onrender.com',
    'https://localhost:3000',
    'https://127.0.0.1:3000',
    'https://10.0.0.8',
    'https://192.168.1.8',
  ])('rejects a non-public Render origin: %s', (url) => {
    expect(() =>
      resolvePublicAppUrl({
        BETTER_AUTH_URL: url,
        RENDER: 'true',
      }),
    ).toThrow('public HTTPS origin in production')
  })

  it.each([
    'https://user:secret@gateway.example.com',
    'https://gateway.example.com/auth',
    'https://gateway.example.com?source=render',
    'https://gateway.example.com/#callback',
  ])('rejects a configured URL that is not an origin: %s', (url) => {
    expect(() => resolvePublicAppUrl({ BETTER_AUTH_URL: url })).toThrow(
      'origin without credentials or a path',
    )
  })
})
