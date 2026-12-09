import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { PgDialect } from 'drizzle-orm/pg-core'
const state = vi.hoisted(() => ({ session: vi.fn(), select: vi.fn(), where: vi.fn(), limit: vi.fn() }))
vi.mock('#/db', () => ({ db: { select: state.select } }))
vi.mock('./session.server', () => ({ readCurrentSession: state.session }))
import { listCurrentUserCreditOrders } from './payment-order.server'

beforeEach(() => {
  vi.stubEnv('BILLING_ENVIRONMENT', 'test')
  vi.stubEnv('STRIPE_SECRET_KEY', 'sk_test_fixture_only')
  state.session.mockResolvedValue({ user: { id: 'alice' } })
  state.select.mockReturnValue({ from: () => ({ where: state.where }) })
  state.where.mockReturnValue({ orderBy: () => ({ limit: state.limit }) })
  state.limit.mockResolvedValue([])
})
afterEach(() => { vi.resetAllMocks(); vi.unstubAllEnvs() })

it('requires a real product session before reading orders', async () => {
  state.session.mockResolvedValue(null)
  await expect(listCurrentUserCreditOrders()).rejects.toMatchObject({ status: 401 })
  expect(state.select).not.toHaveBeenCalled()
})
it('scopes the query to the session user AND configured payment environment', async () => {
  await listCurrentUserCreditOrders()
  const query = new PgDialect().sqlToQuery(state.where.mock.calls[0][0])
  expect(query.params).toEqual(['alice', 'test'])
  expect(query.sql).toContain(' and ')
  expect(state.limit).toHaveBeenCalledWith(10)
})
it('never requests native identities, customer ids or redemption codes for the public view', async () => {
  await listCurrentUserCreditOrders()
  expect(Object.keys(state.select.mock.calls[0][0]).sort()).toEqual([
    'amountMicroUsd', 'chargeAmountCents', 'createdAt', 'creditedAt', 'environment', 'id', 'paidAt', 'status',
  ])
})
it('does not silently fall back to live orders when billing identity is unavailable', async () => {
  vi.stubEnv('STRIPE_SECRET_KEY', '')
  vi.stubEnv('BILLING_ENVIRONMENT', '')
  expect(await listCurrentUserCreditOrders()).toEqual([])
  expect(state.select).not.toHaveBeenCalled()
})
it('fails closed on partial or mismatched configuration before reading orders', async () => {
  vi.stubEnv('STRIPE_SECRET_KEY', '')
  await expect(listCurrentUserCreditOrders()).rejects.toThrow('must be configured together')
  expect(state.select).not.toHaveBeenCalled()
})
