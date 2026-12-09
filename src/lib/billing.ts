import { createServerFn } from '@tanstack/react-start'

export const getBillingStatus = createServerFn({ method: 'GET' }).handler(
  async () => {
    const { getBillingStatusForCurrentUser } = await import(
      '#/lib/billing.server'
    )
    return getBillingStatusForCurrentUser()
  },
)

export const createCreditsCheckout = createServerFn({ method: 'POST' })
  .validator((input: unknown) => {
    if (!input || typeof input !== 'object') throw new Error('Invalid checkout request')
    const value = input as Record<string, unknown>
    if ((value.mode !== 'setup' && value.mode !== 'payment') || typeof value.amountUsd !== 'number' || !Number.isSafeInteger(value.amountUsd) || value.amountUsd < 5 || value.amountUsd > 10000 || typeof value.crypto !== 'boolean') throw new Error('Invalid checkout request')
    if (value.hosted !== undefined && typeof value.hosted !== 'boolean') throw new Error('Invalid checkout request')
    return { mode: value.mode, amountUsd: value.amountUsd, crypto: value.crypto, ...(value.hosted === undefined ? {} : { hosted: value.hosted }) } as const
  })
  .handler(async ({ data }) => {
    const { createEmbeddedCreditsCheckoutForCurrentUser } = await import('#/lib/billing.server')
    return createEmbeddedCreditsCheckoutForCurrentUser(data)
  })
