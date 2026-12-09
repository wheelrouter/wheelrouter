import { createServerFn } from '@tanstack/react-start'

export const getCreditWallet = createServerFn({ method: 'GET' }).handler(
  async () => {
    const { getCreditWalletForCurrentUser } = await import('#/lib/credits.server')
    return getCreditWalletForCurrentUser()
  },
)

export const updateCreditWalletControls = createServerFn({ method: 'POST' })
  .validator(
    (input: {
      autoTopUpAmountUsd: string
      autoTopUpEnabled: boolean
      lowBalanceAlertUsd: string
    }) => input,
  )
  .handler(async ({ data }) => {
    const { updateCreditWalletControlsForCurrentUser } = await import(
      '#/lib/credits.server'
    )

    return updateCreditWalletControlsForCurrentUser(data)
  })

export const listCreditLedger = createServerFn({ method: 'GET' }).handler(
  async () => {
    const { listCreditLedgerForCurrentUser } = await import('#/lib/credits.server')
    return listCreditLedgerForCurrentUser()
  },
)

export const listCreditLedgerPage = createServerFn({ method: 'GET' })
  .validator(
    (input: {
      generation?: string | null
      limit?: number
      offset?: number
      type?: string
    }) => input,
  )
  .handler(async ({ data }) => {
    const { listCreditLedgerPageForCurrentUser } = await import(
      '#/lib/credits.server'
    )
    const result = await listCreditLedgerPageForCurrentUser(data)

    if (result instanceof Response) {
      throw result
    }

    return result
  })

export const getBillingGuardrails = createServerFn({ method: 'GET' }).handler(
  async () => {
    const { getBillingGuardrailsForCurrentUser } = await import(
      '#/lib/credits.server'
    )
    return getBillingGuardrailsForCurrentUser()
  },
)

export const getBillingInvestigation = createServerFn({ method: 'GET' }).handler(
  async () => {
    const { getBillingInvestigationForCurrentUser } = await import(
      '#/lib/credits.server'
    )
    const result = await getBillingInvestigationForCurrentUser({
      limit: 5,
      severity: 'warning',
    })

    if (result instanceof Response) {
      throw result
    }

    return result
  },
)
