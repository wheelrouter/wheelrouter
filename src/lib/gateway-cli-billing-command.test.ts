import { describe, expect, it, vi } from 'vitest'

import { runGatewayCli } from '../../scripts/ai-gateway-cli'

const apiKey = 'private-billing-cli-key-never-print'
const environment = {
  AI_GATEWAY_API_KEY: apiKey,
  AI_GATEWAY_BASE_URL: 'http://127.0.0.1:3000/v1',
}

describe('gateway CLI billing read commands', () => {
  it('reads safe billing readiness from the API root', async () => {
    const fetchImpl = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      expect(String(url)).toBe('http://127.0.0.1:3000/api/billing/status')
      expect(init?.headers).toEqual({ authorization: `Bearer ${apiKey}` })
      return Response.json({
        accountUserId: 'private-user',
        actorApiKeyId: 'private-key-id',
        authType: 'management_key',
        billingEnvironment: null,
        configured: false,
        paymentMethodConfigured: false,
        paymentMethodConfiguredAt: null,
        readiness: {
          actionHref: '/api/billing/status',
          blockers: ['stripe_checkout_missing'],
          code: 'checkout_not_configured',
          tone: 'warning',
        },
        status: 'inactive',
        stripeCheckoutConfigured: false,
        stripeCustomerConfigured: false,
        stripeSubscriptionConfigured: false,
      })
    }) as unknown as typeof fetch

    const result = await runGatewayCli({ args: ['billing-status'], environment, fetchImpl })

    expect(result.exitCode).toBe(0)
    expect(result.output).toEqual(expect.objectContaining({
      configured: false,
      readiness: expect.objectContaining({ code: 'checkout_not_configured' }),
      status: 'inactive',
    }))
    expect(JSON.stringify(result)).not.toMatch(/private-user|private-key-id|private-billing-cli-key/)
  })

  it('reads safe wallet controls without enabling a mutation', async () => {
    const fetchImpl = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      expect(String(url)).toBe('http://127.0.0.1:3000/api/billing/settings')
      expect(init?.method).toBeUndefined()
      return Response.json({
        accountUserId: 'private-user',
        autoTopUpAmountMicroUsd: 10_000_000,
        autoTopUpConfigured: true,
        autoTopUpEnabled: true,
        autoTopUpReadiness: 'payment_method_missing',
        autoTopUpRecoveryRequired: true,
        billingEnvironment: 'test',
        isLowBalance: true,
        lowBalanceAlertMicroUsd: 5_000_000,
        paymentMethodConfigured: false,
        stripeCheckoutConfigured: true,
        stripeDefaultPaymentMethodId: 'pm_private',
        topUpRequiredToThresholdMicroUsd: 2_000_000,
      })
    }) as unknown as typeof fetch

    const result = await runGatewayCli({ args: ['billing-settings'], environment, fetchImpl })

    expect(result.exitCode).toBe(0)
    expect(result.output).toEqual(expect.objectContaining({
      auto_top_up_enabled: true,
      auto_top_up_readiness: 'payment_method_missing',
      payment_method_configured: false,
    }))
    expect(JSON.stringify(result)).not.toMatch(/private-user|pm_private/)
  })

  it('reads only the bounded warning follow-up alert queue', async () => {
    const fetchImpl = vi.fn(async (url: string | URL | Request) => {
      expect(String(url)).toBe(
        'http://127.0.0.1:3000/api/billing/alerts?severity=warning&follow_up=true&limit=50&offset=0',
      )
      return Response.json({
        account_user_id: 'private-user',
        actor_api_key_id: 'private-key-id',
        api_key_id_filter: null,
        code_filter: null,
        data: [{
          code: 'low_balance',
          message: 'private account message',
          requires_support_follow_up: true,
          severity: 'warning',
          support_action: 'top_up_credits',
        }],
        follow_up_filter: true,
        generated_at: '2026-09-25T01:00:00.000Z',
        has_more: false,
        limit: 50,
        object: 'list',
        offset: 0,
        page_info: { current_page: 1, range_end: 1, range_start: 1, remaining: 0, total_pages: 1 },
        severity_filter: 'warning',
        summary: {
          filtered_alerts: 1,
          page_remaining: 0,
          returned_alerts: 1,
          support_follow_up_alerts: 1,
          total_alerts: 1,
          warning_alerts: 1,
        },
        support_action_filter: null,
        total: 1,
      })
    }) as unknown as typeof fetch

    const result = await runGatewayCli({ args: ['billing-alerts'], environment, fetchImpl })

    expect(result.exitCode).toBe(0)
    expect(result.output).toEqual(expect.objectContaining({
      data: [{
        code: 'low_balance',
        requires_support_follow_up: true,
        severity: 'warning',
        support_action: 'top_up_credits',
      }],
      object: 'list',
    }))
    expect(JSON.stringify(result)).not.toMatch(/private-user|private-key-id|private account message/)
  })

  it('reads a bounded ledger page without payment references', async () => {
    const fetchImpl = vi.fn(async (url: string | URL | Request) => {
      expect(String(url)).toBe('http://127.0.0.1:3000/api/billing/ledger?limit=20&offset=0')
      return Response.json({
        account_user_id: 'private-user',
        actor_api_key_id: 'private-key-id',
        data: [{
          amount: -1.25,
          amount_micro_usd: -1_250_000,
          balance_after: 8.75,
          balance_after_micro_usd: 8_750_000,
          billing_environment: 'test',
          created_at: '2026-09-25T01:00:00.000Z',
          description: 'private ledger text',
          receipt_evidence_status: 'non_receipt_ledger',
          receipt_support_action: 'review_ledger_receipt',
          stripe_payment_intent_id: 'pi_private',
          type: 'debit',
        }],
        end_date: null,
        generation_filter: null,
        has_more: false,
        limit: 20,
        object: 'list',
        offset: 0,
        start_date: null,
        total: 1,
        type_filter: 'all',
      })
    }) as unknown as typeof fetch

    const result = await runGatewayCli({ args: ['billing-ledger'], environment, fetchImpl })

    expect(result.exitCode).toBe(0)
    expect(result.output).toEqual(expect.objectContaining({ object: 'list', total: 1 }))
    expect(JSON.stringify(result)).not.toMatch(/private-user|private-key-id|private ledger text|pi_private/)
  })

  it('reads bounded receipt reconciliation without external references', async () => {
    const fetchImpl = vi.fn(async (url: string | URL | Request) => {
      expect(String(url)).toBe('http://127.0.0.1:3000/api/billing/receipts?limit=20&offset=0')
      return Response.json({
        account_user_id: 'private-user',
        actor_api_key_id: 'private-key-id',
        data: [{
          amount_micro_usd: 25_000_000,
          balance_after_micro_usd: 30_000_000,
          billing_environment: 'test',
          created_at: '2026-09-25T01:00:00.000Z',
          currency: 'USD',
          receipt_evidence_status: 'linked',
          receipt_support_action: 'view_stripe_receipt',
          stripe_invoice_id: 'in_private',
          type: 'topup',
        }],
        end_date: null,
        has_more: false,
        ledger_id: null,
        limit: 20,
        object: 'list',
        offset: 0,
        receipt_evidence_status: null,
        receipt_support_action: null,
        start_date: null,
        stripe_invoice_id: null,
        stripe_payment_intent_id: null,
        stripe_receipt_url: null,
        summary: {
          credits_micro_usd: 25_000_000,
          debits_micro_usd: 0,
          filtered_receipts: 1,
          invoice_reference_count: 1,
          net_micro_usd: 25_000_000,
          payment_intent_reference_count: 0,
          pending_receipt_link_count: 0,
          receipt_link_count: 1,
        },
        total: 1,
        type_filter: 'all',
      })
    }) as unknown as typeof fetch

    const result = await runGatewayCli({ args: ['billing-receipts'], environment, fetchImpl })

    expect(result.exitCode).toBe(0)
    expect(result.output).toEqual(expect.objectContaining({ object: 'list', total: 1 }))
    expect(JSON.stringify(result)).not.toMatch(/private-user|private-key-id|in_private/)
  })

  it('reads a bounded billing investigation without detailed evidence', async () => {
    const fetchImpl = vi.fn(async (url: string | URL | Request) => {
      expect(String(url)).toBe(
        'http://127.0.0.1:3000/api/billing/investigation?severity=warning&escalation=follow_up&limit=10',
      )
      return Response.json({
        account_user_id: 'private-user',
        actor_api_key_id: 'private-key-id',
        alert_severity_filter: 'warning',
        escalation_filter: 'follow_up',
        escalation_level: 'high',
        generated_at: '2026-09-25T01:00:00.000Z',
        limit: 10,
        links: { stripe: 'https://private.example' },
        matches_escalation_filter: true,
        next_actions: [{ code: 'low_balance', message: 'private support prose' }],
        object: 'billing.investigation',
        requires_support_follow_up: true,
        summary: {
          guardrail_rejections_30d: { total: 2 },
          key_risk: { exhausted_budget: 1, exhausted_rate_limit: 0, limited: 2, total: 3, unlimited: 1 },
          paid_usage_readiness: {
            blockers: ['stripe_checkout_missing'],
            code: 'checkout_not_configured',
            tone: 'warning',
          },
          support_follow_up_alerts: 1,
          usage_30d: {
            cost_micro_usd: 250_000,
            daily_burn_micro_usd: 8_333,
            known_cost_micro_usd: 250_000,
            requests: 20,
            tokens: 1_000,
            unknown_cost_requests: 0,
          },
          wallet: {
            auto_top_up_enabled: false,
            balance_micro_usd: 5_000_000,
            billing_environment: 'test',
            is_low_balance: true,
            runway_days: 12,
          },
          warning_alerts: 2,
        },
      })
    }) as unknown as typeof fetch

    const result = await runGatewayCli({ args: ['billing-investigation'], environment, fetchImpl })

    expect(result.exitCode).toBe(0)
    expect(result.output).toEqual(expect.objectContaining({
      escalationLevel: 'high',
      nextActionCodes: ['low_balance'],
      object: 'billing.investigation',
    }))
    expect(JSON.stringify(result)).not.toMatch(/private-user|private-key-id|private support prose|private\.example/)
  })

  it.each([
    'billing-status',
    'billing-settings',
    'billing-alerts',
    'billing-ledger',
    'billing-receipts',
    'billing-investigation',
  ])(
    'rejects extra %s arguments before I/O',
    async (command) => {
      const fetchImpl = vi.fn() as unknown as typeof fetch
      const result = await runGatewayCli({
        args: [command, '--extra'],
        environment,
        fetchImpl,
      })

      expect(result).toEqual({
        exitCode: 1,
        output: { error: { code: 'invalid_arguments' } },
      })
      expect(fetchImpl).not.toHaveBeenCalled()
    },
  )
})
