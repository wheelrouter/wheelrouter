import { afterEach, expect, it, vi } from 'vitest'

const boundary = vi.hoisted(() => ({ io: vi.fn(() => { throw new Error('Unexpected payment I/O') }), session: vi.fn(async () => ({ user: { id: 'gifted-user' } })) }))
vi.mock('#/db', () => ({ db: { select: boundary.io, insert: boundary.io, update: boundary.io } }))
vi.mock('stripe', () => ({ default: class {
  constructor() { boundary.io() }
  static createFetchHttpClient() { return {} }
} }))
vi.mock('#/lib/session.server', () => ({ readCurrentSession: boundary.session }))
vi.mock('#/lib/openai-compatible', () => ({ authenticateApiRequest: boundary.io, openAIError: boundary.io }))

import { createCheckoutSessionForCurrentUser } from './billing.server'

afterEach(() => { vi.unstubAllEnvs(); vi.clearAllMocks() })
it('rejects new paid checkout before payment or database I/O when purchases are disabled', async () => {
  vi.stubEnv('BILLING_PURCHASES_ENABLED', 'false')
  vi.stubEnv('BILLING_ENVIRONMENT', 'live')
  vi.stubEnv('STRIPE_SECRET_KEY', 'sk_live_fixture_never_used')
  const result = await createCheckoutSessionForCurrentUser(5).catch(error => error)
  expect(result).toBeInstanceOf(Response)
  expect(result.status).toBe(403)
  expect(await result.json()).toMatchObject({ code: 'billing_purchases_disabled' })
  expect(boundary.io).not.toHaveBeenCalled()
})

it('blocks embedded/setup checkout and skips wizard and background charging even with a saved-card environment', async () => {
  vi.stubEnv('BILLING_PURCHASES_ENABLED', 'false')
  vi.stubEnv('BILLING_ENVIRONMENT', 'live')
  vi.stubEnv('STRIPE_SECRET_KEY', 'sk_live_fixture_never_used')
  const billing = await import('./billing.server')
  for (const action of [
    () => billing.createPaymentMethodSetupSessionForCurrentUser(),
    () => billing.createEmbeddedCreditsCheckoutForCurrentUser({ mode: 'payment', amountUsd: 5, crypto: false }),
    () => billing.createEmbeddedCreditsCheckoutForCurrentUser({ mode: 'setup', amountUsd: 5, crypto: false }),
  ]) {
    const result = await action().catch(error => error)
    expect(result).toBeInstanceOf(Response)
    expect(result.status).toBe(403)
  }
  await expect(billing.createPaymentMethodSetupSessionForWizard()).resolves.toEqual({ skipped: true })
  await expect(billing.attemptAutoTopUpForUser({ userId: 'gifted-user' })).resolves.toEqual({ status: 'skipped', reason: 'billing_purchases_disabled' })
  expect(boundary.io).not.toHaveBeenCalled()
})


it.each(['', 'TRUE', 'invalid'])('fails closed for configured value %j', async (value) => {
  vi.stubEnv('BILLING_PURCHASES_ENABLED', value)
  const result = await createCheckoutSessionForCurrentUser(5).catch(error => error)
  expect(result.status).toBe(403)
  expect(boundary.io).not.toHaveBeenCalled()
})

it('retains legacy configuration errors when the purchase switch is unset', async () => {
  vi.stubEnv('BILLING_PURCHASES_ENABLED', undefined)
  vi.stubEnv('STRIPE_SECRET_KEY', '')
  vi.stubEnv('BILLING_ENVIRONMENT', '')
  await expect(createCheckoutSessionForCurrentUser(5)).resolves.toMatchObject({ error: 'Stripe is not configured.' })
})
