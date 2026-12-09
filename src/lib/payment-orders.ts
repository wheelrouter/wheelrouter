import { createServerFn } from '@tanstack/react-start'

export const listCreditOrders = createServerFn({ method: 'GET' }).handler(async () => {
  const { listCurrentUserCreditOrders } = await import('./payment-order.server')
  return listCurrentUserCreditOrders()
})
