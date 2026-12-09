import { afterEach, describe, expect, it, vi } from 'vitest'

afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
  vi.resetModules()
})

describe('authentication transport', () => {
  it('aborts a stalled login rather than leaving the form pending forever', async () => {
    vi.useFakeTimers()
    let aborted = false
    vi.stubGlobal('fetch', vi.fn((_input: unknown, options?: RequestInit) =>
      new Promise<Response>((_resolve, reject) => {
        options?.signal?.addEventListener('abort', () => {
          aborted = true
          reject(new DOMException('Timed out', 'AbortError'))
        }, { once: true })
      }),
    ))
    const { authClient } = await import('./auth-client')
    const result = authClient.signIn.email({
      email: 'fixture@example.invalid', password: 'fixture-password',
    }).then(value => ({ value }), error => ({ error }))
    await vi.advanceTimersByTimeAsync(30_001)
    expect(aborted).toBe(true)
    await result
  })
})
