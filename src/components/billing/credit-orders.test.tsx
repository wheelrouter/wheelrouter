// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
const api = vi.hoisted(() => ({ list: vi.fn(), locale: 'en' }))
vi.mock('#/lib/payment-orders', () => ({ listCreditOrders: api.list }))
vi.mock('#/lib/i18n', () => ({ useI18n: () => ({ locale: api.locale }) }))
import { CreditOrders } from './credit-orders'
afterEach(() => { cleanup(); vi.clearAllMocks(); api.locale = 'en' })
const order = { id: 'order-test', environment: 'test', amountMicroUsd: 5_000_000, chargeAmountCents: 500,
  status: 'pending_credit', createdAt: '2026-09-19T00:00:00Z', paidAt: '2026-09-19T00:00:00Z', creditedAt: null }
it('shows paid/pending separately, labels test money and refreshes authoritative status', async () => {
  api.list.mockResolvedValueOnce([order]).mockResolvedValueOnce([{ ...order, status: 'credited' }])
  render(<CreditOrders />)
  await screen.findByText('Payment received. Credit delivery pending; do not pay again.')
  expect(screen.getByText(/Test order \(not real funds\)/)).toBeTruthy()
  expect(screen.queryByText('Credits delivered')).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Refresh order status' }))
  await screen.findByText('Credits delivered')
})
it('does not present a query failure as zero paid orders or ask for a new payment', async () => {
  api.list.mockRejectedValue(new Error('private detail'))
  render(<CreditOrders />)
  expect((await screen.findByRole('alert')).textContent).toContain('do not pay again')
  expect(screen.queryByText(/No new credit orders/)).toBeNull()
  expect(screen.queryByText('private detail')).toBeNull()
})
it('supports Chinese and keeps incomplete/cancelled states distinct from paid', async () => {
  api.locale = 'zh'
  api.list.mockResolvedValue([{ ...order, status: 'pending_payment' }])
  render(<CreditOrders />)
  await screen.findByText('尚未确认付款（可能未完成或已取消）')
  expect(screen.queryByText('已入账')).toBeNull()
})
