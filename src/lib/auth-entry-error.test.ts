import { describe, expect, it } from 'vitest'
import { parseAuthEntryErrorFromUrl } from './auth-entry-error'

describe('auth entry callback error parser', () => {
  it.each([
    '/login?error=An_invitation_is_required_to_create_an_account.',
    '/login?error=An%20invitation%20is%20required%20to%20create%20an%20account.',
    '/login?error=An+invitation+is+required+to+create+an+account.',
    '/login?error=AN_INVITATION_IS_REQUIRED_TO_CREATE_AN_ACCOUNT',
    'http://127.0.0.1:3000/login?error=An_invitation_is_required_to_create_an_account.',
  ])('maps the Better Auth invitation message to a stable code: %s', url => {
    expect(parseAuthEntryErrorFromUrl(url)).toBe('invitation_required')
  })

  it('accepts URL instances', () => {
    expect(parseAuthEntryErrorFromUrl(
      new URL('https://gateway.example/login?error=An_invitation_is_required_to_create_an_account.'),
    )).toBe('invitation_required')
  })

  it.each([
    '/login?error=access_denied',
    '/login?error=account%40example.com',
    '/login?error=',
    '/login?error=%E0%A4%A',
  ])('maps unknown callback errors to generic without returning their contents: %s', url => {
    expect(parseAuthEntryErrorFromUrl(url)).toBe('generic')
  })

  it('returns null when the callback has no error parameter', () => {
    expect(parseAuthEntryErrorFromUrl('/login?verified=1')).toBeNull()
  })

  it('never includes account, email, or provider values in its result', () => {
    const result = parseAuthEntryErrorFromUrl(
      '/login?error=unknown&email=private%40example.com&account=secret&provider=google',
    )

    expect(result).toBe('generic')
    expect(JSON.stringify(result)).not.toMatch(/private|example|secret|google/i)
  })
})
