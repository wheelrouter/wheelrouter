export type BillingAutoTopUpReadiness = {
  actionHref: string
  actionKey: string
  bodyKey: string
  code:
    | 'amount_missing'
    | 'disabled'
    | 'payment_method_missing'
    | 'ready_for_off_session'
    | 'stripe_not_configured'
  titleKey: string
  tone: 'ready' | 'warning'
}

export type BillingStatusReadiness = {
  actionHref: string
  blockers: Array<
    | 'payment_method_missing'
    | 'stripe_checkout_missing'
    | 'stripe_customer_missing'
  >
  code:
    | 'checkout_not_configured'
    | 'customer_not_configured'
    | 'payment_method_missing'
    | 'ready_for_paid_usage'
  tone: 'ready' | 'warning'
}

export type BillingPaidUsageSupportAction =
  | 'configure_stripe'
  | 'setup_payment_method'
  | 'top_up_credits'

export type BillingPaidUsageSupportReason =
  | 'paid_usage_payment_method_missing'
  | 'paid_usage_stripe_checkout_missing'
  | 'paid_usage_stripe_customer_missing'

export type BillingPaidUsageSupportQueue = {
  action: BillingPaidUsageSupportAction
  actionHref: string
  count: number
  csvHref: string
  dashboardBodyKey: string
  dashboardTitleKey: string
  queueHref: string
  reason: BillingPaidUsageSupportReason
  reportHref: string
  supportBodyKey: string
  supportLabelKey: string
  supportTitleKey: string
}

const billingPaidUsageSupportQueueDefinitions: Array<
  Omit<BillingPaidUsageSupportQueue, 'count'>
> = [
  {
    action: 'configure_stripe',
    actionHref: '/billing#top-up-credits',
    csvHref:
      '/api/billing/alerts?severity=warning&follow_up=true&support_action=configure_stripe&limit=50&offset=0&format=csv',
    dashboardBodyKey: 'dashboard.billingOpsPaidUsageConfigureStripeBody',
    dashboardTitleKey: 'dashboard.billingOpsPaidUsageConfigureStripe',
    queueHref:
      '/api/billing/alerts?severity=warning&follow_up=true&support_action=configure_stripe&limit=50&offset=0',
    reason: 'paid_usage_stripe_checkout_missing',
    reportHref:
      '/api/billing/investigation?severity=warning&escalation=follow_up&support_action=configure_stripe&limit=10&format=markdown',
    supportBodyKey: 'support.paidUsageQueueConfigureStripeBody',
    supportLabelKey: 'support.paidUsageQueueConfigureStripeLabel',
    supportTitleKey: 'support.paidUsageQueueConfigureStripe',
  },
  {
    action: 'top_up_credits',
    actionHref: '/billing#top-up-credits',
    csvHref:
      '/api/billing/alerts?severity=warning&follow_up=true&support_action=top_up_credits&limit=50&offset=0&format=csv',
    dashboardBodyKey: 'dashboard.billingOpsPaidUsageCustomerBody',
    dashboardTitleKey: 'dashboard.billingOpsPaidUsageCustomer',
    queueHref:
      '/api/billing/alerts?severity=warning&follow_up=true&support_action=top_up_credits&limit=50&offset=0',
    reason: 'paid_usage_stripe_customer_missing',
    reportHref:
      '/api/billing/investigation?severity=warning&escalation=follow_up&support_action=top_up_credits&limit=10&format=markdown',
    supportBodyKey: 'support.paidUsageQueueCustomerBody',
    supportLabelKey: 'support.paidUsageQueueCustomerLabel',
    supportTitleKey: 'support.paidUsageQueueCustomer',
  },
  {
    action: 'setup_payment_method',
    actionHref: '/billing#auto-top-up-ops',
    csvHref:
      '/api/billing/alerts?severity=warning&follow_up=true&support_action=setup_payment_method&limit=50&offset=0&format=csv',
    dashboardBodyKey: 'dashboard.billingOpsPaidUsagePaymentMethodBody',
    dashboardTitleKey: 'dashboard.billingOpsPaidUsagePaymentMethod',
    queueHref:
      '/api/billing/alerts?severity=warning&follow_up=true&support_action=setup_payment_method&limit=50&offset=0',
    reason: 'paid_usage_payment_method_missing',
    reportHref:
      '/api/billing/investigation?severity=warning&escalation=follow_up&support_action=setup_payment_method&limit=10&format=markdown',
    supportBodyKey: 'support.paidUsageQueuePaymentMethodBody',
    supportLabelKey: 'support.paidUsageQueuePaymentMethodLabel',
    supportTitleKey: 'support.paidUsageQueuePaymentMethod',
  },
]

export function buildBillingPaidUsageSupportQueues(input?: {
  countsByAction?: Partial<Record<BillingPaidUsageSupportAction, number>>
}): Array<BillingPaidUsageSupportQueue> {
  return billingPaidUsageSupportQueueDefinitions.map((queue) => ({
    ...queue,
    count: input?.countsByAction?.[queue.action] ?? 0,
  }))
}

export function getBillingStatusReadiness(input: {
  paymentMethodConfigured: boolean
  stripeCheckoutConfigured: boolean
  stripeCustomerConfigured: boolean
}): BillingStatusReadiness {
  if (!input.stripeCheckoutConfigured) {
    return {
      actionHref: '/api/billing/status',
      blockers: ['stripe_checkout_missing'],
      code: 'checkout_not_configured',
      tone: 'warning',
    }
  }

  if (!input.stripeCustomerConfigured) {
    return {
      actionHref: '/api/billing/checkout',
      blockers: ['stripe_customer_missing'],
      code: 'customer_not_configured',
      tone: 'warning',
    }
  }

  if (!input.paymentMethodConfigured) {
    return {
      actionHref: '/api/billing/payment-method/setup',
      blockers: ['payment_method_missing'],
      code: 'payment_method_missing',
      tone: 'warning',
    }
  }

  return {
    actionHref: '/api/billing/checkout',
    blockers: [],
    code: 'ready_for_paid_usage',
    tone: 'ready',
  }
}

export function getBillingAutoTopUpReadiness(input: {
  autoTopUpAmountMicroUsd: number
  autoTopUpEnabled: boolean
  paymentMethodConfigured?: boolean
  stripeConfigured: boolean
}): BillingAutoTopUpReadiness {
  if (!input.stripeConfigured) {
    return {
      actionHref: '/api/billing/status',
      actionKey: 'billing.statusApi',
      bodyKey: 'billing.autoTopUpStripeMissingBody',
      code: 'stripe_not_configured',
      titleKey: 'billing.autoTopUpStripeMissing',
      tone: 'warning',
    }
  }

  if (!input.autoTopUpEnabled) {
    return {
      actionHref: '/billing#budget-controls',
      actionKey: 'billing.configureAutoTopUp',
      bodyKey: 'billing.autoTopUpDisabledBody',
      code: 'disabled',
      titleKey: 'billing.autoTopUpDisabled',
      tone: 'warning',
    }
  }

  if (input.autoTopUpAmountMicroUsd <= 0) {
    return {
      actionHref: '/billing#budget-controls',
      actionKey: 'billing.configureAutoTopUp',
      bodyKey: 'billing.autoTopUpAmountMissingBody',
      code: 'amount_missing',
      titleKey: 'billing.autoTopUpAmountMissing',
      tone: 'warning',
    }
  }

  if (!input.paymentMethodConfigured) {
    return {
      actionHref: '/api/billing/payment-method/setup',
      actionKey: 'billing.paymentMethodSetup',
      bodyKey: 'billing.autoTopUpPaymentMethodMissingBody',
      code: 'payment_method_missing',
      titleKey: 'billing.autoTopUpPaymentMethodMissing',
      tone: 'warning',
    }
  }

  return {
    actionHref: '/api/billing/settings',
    actionKey: 'billing.settingsApi',
    bodyKey: 'billing.autoTopUpReadyBody',
    code: 'ready_for_off_session',
    titleKey: 'billing.autoTopUpReady',
    tone: 'ready',
  }
}
