/** Unset preserves existing deployments; any configured value except true disables new purchases. */
export function billingPurchasesEnabled() {
  const value = process.env.BILLING_PURCHASES_ENABLED
  return value === undefined || value === 'true'
}

export function assertBillingPurchasesEnabled() {
  if (!billingPurchasesEnabled()) {
    throw Response.json({
      code: 'billing_purchases_disabled',
      error: 'Purchases are disabled. Use granted credits or contact support.',
    }, { status: 403 })
  }
}
