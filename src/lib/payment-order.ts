import type { BillingEnvironment } from './billing-environment'

export type PaymentOrderStatus = 'pending_payment' | 'pending_credit' | 'credited' | 'payment_failed'
export type PaymentOrder = {
  id: string
  userId: string
  environment: BillingEnvironment
  authority: 'wheelrouter' | 'sub2api'
  amountMicroUsd: number
  chargeAmountCents: number
  stripeCustomerId: string
  stripeCheckoutSessionId: string | null
  stripePaymentIntentId?: string | null
  stripeChargeId?: string | null
  source?: 'checkout' | 'auto_top_up'
  sourceIdempotencyKey?: string | null
  coreUserId: number | null
  coreInstanceId: string | null
  coreRedemptionCode: string | null
  status: PaymentOrderStatus
}

export type PaidCheckout = {
  id: string
  mode: string | null
  payment_status: string
  livemode: boolean
  currency: string | null
  amount_total: number | null
  customer: string | { id: string } | null
  metadata: Record<string, string> | null
}

export type PaidPaymentIntent = {
  id: string
  status: string
  livemode: boolean
  currency: string
  amount: number
  customer: string | { id: string } | null
  metadata: Record<string, string> | null
}

/** Signed Stripe events are necessary but not sufficient: bind the payment to
 * the immutable, server-created order, including its payer and currency. */
export function verifyPaidOrder(order: PaymentOrder, checkout: PaidCheckout) {
  const customerId = typeof checkout.customer === 'string' ? checkout.customer : checkout.customer?.id
  if (checkout.mode !== 'payment' || checkout.payment_status !== 'paid' ||
      checkout.livemode !== (order.environment === 'live') ||
      checkout.currency !== 'usd' || checkout.amount_total !== order.chargeAmountCents ||
      customerId !== order.stripeCustomerId || !checkout.id ||
      (order.stripeCheckoutSessionId !== null && order.stripeCheckoutSessionId !== checkout.id) ||
      checkout.metadata?.wheelrouterOrderId !== order.id ||
      checkout.metadata?.userId !== order.userId ||
      checkout.metadata?.billingEnvironment !== order.environment ||
      checkout.metadata?.creditsMicroUsd !== String(order.amountMicroUsd)) {
    throw new Error('payment_order_mismatch')
  }
}

export function verifyPaidPaymentIntent(order: PaymentOrder, paymentIntent: PaidPaymentIntent) {
  const customerId = typeof paymentIntent.customer === 'string'
    ? paymentIntent.customer
    : paymentIntent.customer?.id
  if (paymentIntent.status !== 'succeeded' ||
      paymentIntent.livemode !== (order.environment === 'live') ||
      paymentIntent.currency !== 'usd' || paymentIntent.amount !== order.chargeAmountCents ||
      customerId !== order.stripeCustomerId || !paymentIntent.id ||
      (order.stripePaymentIntentId && order.stripePaymentIntentId !== paymentIntent.id) ||
      paymentIntent.metadata?.wheelrouterOrderId !== order.id ||
      paymentIntent.metadata?.userId !== order.userId ||
      paymentIntent.metadata?.billingEnvironment !== order.environment ||
      paymentIntent.metadata?.creditsMicroUsd !== String(order.amountMicroUsd) ||
      paymentIntent.metadata?.purpose !== 'auto_top_up') {
    throw new Error('payment_order_mismatch')
  }
}

export type PaymentOrderDependencies = {
  acceptPayment(order: PaymentOrder, checkout: PaidCheckout): Promise<void>
  grant(order: PaymentOrder, checkout: PaidCheckout): Promise<void>
  markCredited(id: string): Promise<void>
  markPending(id: string): Promise<void>
}

/** The grant adapter must be persistently idempotent by order/payment identity.
 * A crash after grant but before markCredited replays that SAME grant. */
export async function fulfillPaidOrder(order: PaymentOrder, checkout: PaidCheckout, dependencies: PaymentOrderDependencies) {
  verifyPaidOrder(order, checkout)
  if (order.status === 'credited') return
  await dependencies.acceptPayment(order, checkout)
  try {
    await dependencies.grant(order, checkout)
    await dependencies.markCredited(order.id)
  } catch {
    await dependencies.markPending(order.id)
    // Retryable failure, never describe a captured payment as payment_failed.
    throw new Error('payment_credit_pending')
  }
}

export type PaymentIntentOrderDependencies = {
  acceptPayment(order: PaymentOrder, paymentIntent: PaidPaymentIntent): Promise<void>
  grant(order: PaymentOrder, paymentIntent: PaidPaymentIntent): Promise<void>
  markCredited(id: string): Promise<void>
  markPending(id: string): Promise<void>
}

export async function fulfillPaidPaymentIntent(
  order: PaymentOrder,
  paymentIntent: PaidPaymentIntent,
  dependencies: PaymentIntentOrderDependencies,
) {
  verifyPaidPaymentIntent(order, paymentIntent)
  if (order.status === 'credited') return
  await dependencies.acceptPayment(order, paymentIntent)
  try {
    await dependencies.grant(order, paymentIntent)
    await dependencies.markCredited(order.id)
  } catch {
    await dependencies.markPending(order.id)
    throw new Error('payment_credit_pending')
  }
}
