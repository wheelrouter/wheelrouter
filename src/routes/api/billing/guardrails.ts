import { createFileRoute } from '@tanstack/react-router'

export const Route = createFileRoute('/api/billing/guardrails')({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const search = new URL(request.url).searchParams
        const format = search.get('format') ?? 'json'
        if (format !== 'json' && format !== 'ticket') {
          return Response.json(
            {
              code: 'invalid_billing_guardrails_format',
              error: 'format must be json or ticket.',
            },
            { status: 400 },
          )
        }

        const { getBillingGuardrailsForRequest } =
          await import('#/lib/credits.server')
        const result = await getBillingGuardrailsForRequest(request)

        if (result instanceof Response) {
          return result
        }

        if (format === 'ticket') {
          return Response.json(buildKeyRiskSupportTicketDraft(result), {
            headers: {
              'content-type':
                'application/vnd.ai-gateway.billing-ticket+json; charset=utf-8',
            },
          })
        }

        return Response.json(result)
      },
    },
  },
})

function buildKeyRiskSupportTicketDraft(result: {
  account_user_id: string
  auth_type: string
  generated_at?: string
  key_risk_queue?: {
    alerts_href?: string
    count?: number
    csv_href?: string
    key_risk?: string
    keys?: Array<{
      dashboard_href?: string
      id?: string
      monthly_budget_micro_usd?: number | null
      monthly_budget_remaining_micro_usd?: number | null
      monthly_cost_used_micro_usd?: number | null
      known_monthly_cost_used_micro_usd?: number
      unknown_cost_requests?: number
      name?: string
      remediation?: {
        action?: string
        management_patch_href?: string
      }
      requests_per_minute?: number
      requests_remaining_this_minute?: number
      risk_codes?: Array<string>
    }>
    queue_href?: string
    remediation_plan?: {
      dashboard_patch_href?: string
      management_patch_href?: string
      patch_requests?: Array<Record<string, unknown>>
    }
    report_href?: string
    resolve_href?: string
    selected?: boolean
    suggested_next_action?: string
    support_action?: string
  }
  keys?: {
    exhausted_budget?: number
    exhausted_rate_limit?: number
    total?: number
    unlimited?: number
  }
  links?: {
    support_report?: string
  }
}) {
  const queue = result.key_risk_queue ?? {}
  const keys = queue.keys ?? []
  const generatedAt = result.generated_at ?? new Date().toISOString()
  const supportAction = queue.support_action ?? 'all'
  const keyRisk = queue.key_risk ?? 'all'
  const title =
    keyRisk === 'all'
      ? 'Review API key budget and quota guardrails'
      : `Review API key risk: ${keyRisk}`
  const evidence = keys.slice(0, 10).map((key) => ({
    api_key_id: key.id ?? null,
    api_key_name: key.name ?? null,
    key_risk: key.risk_codes?.join(',') ?? keyRisk,
    monthly_budget_micro_usd: key.monthly_budget_micro_usd ?? null,
    monthly_budget_remaining_micro_usd:
      key.monthly_budget_remaining_micro_usd ?? null,
    monthly_cost_used_micro_usd: key.monthly_cost_used_micro_usd ?? null,
    known_monthly_cost_used_micro_usd: key.known_monthly_cost_used_micro_usd ?? null,
    unknown_cost_requests: key.unknown_cost_requests ?? 0,
    requests_per_minute: key.requests_per_minute ?? null,
    requests_remaining_this_minute: key.requests_remaining_this_minute ?? null,
    resolve_href: key.dashboard_href ?? queue.resolve_href ?? null,
    remediation_href:
      key.remediation?.management_patch_href ??
      queue.remediation_plan?.management_patch_href ??
      null,
    support_action: key.remediation?.action ?? supportAction,
  }))

  return {
    object: 'billing_key_risk_support_ticket_draft',
    generated_at: generatedAt,
    auth_type: result.auth_type,
    account_user_id: result.account_user_id,
    key_risk: keyRisk,
    support_action: supportAction,
    title,
    severity: (queue.count ?? 0) > 0 ? 'warning' : 'info',
    summary: {
      returned_keys: queue.count ?? keys.length,
      total_keys: result.keys?.total ?? null,
      unlimited_active_keys: result.keys?.unlimited ?? null,
      exhausted_budget_keys: result.keys?.exhausted_budget ?? null,
      exhausted_rate_limit_keys: result.keys?.exhausted_rate_limit ?? null,
      remediation_patch_count:
        queue.remediation_plan?.patch_requests?.length ?? keys.length,
      selected_queue: queue.selected ?? false,
    },
    links: {
      queue_href: queue.queue_href ?? null,
      alerts_href: queue.alerts_href ?? null,
      csv_href: queue.csv_href ?? null,
      investigation_href: result.links?.support_report ?? null,
      report_href: queue.report_href ?? result.links?.support_report ?? null,
      resolve_href: queue.resolve_href ?? null,
      remediation_href: queue.remediation_plan?.management_patch_href ?? null,
      dashboard_patch_href:
        queue.remediation_plan?.dashboard_patch_href ?? null,
      next_href: null,
      previous_href: null,
    },
    suggested_next_action: queue.suggested_next_action ?? supportAction,
    evidence,
    remediation_plan: queue.remediation_plan ?? null,
    handoff_markdown: [
      `# ${title}`,
      '',
      `- Account user: ${result.account_user_id}`,
      `- Queue: ${keyRisk} / ${supportAction}`,
      `- Returned keys: ${queue.count ?? keys.length}`,
      `- Report: ${queue.report_href ?? result.links?.support_report ?? 'n/a'}`,
      `- Remediation dry-run: ${
        queue.remediation_plan?.management_patch_href ?? 'n/a'
      }`,
      '',
      '## Evidence sample',
      ...evidence.map((item) => {
        return `- ${item.api_key_name ?? item.api_key_id ?? 'key'}: ${
          item.key_risk
        } (${item.resolve_href ?? 'no dashboard link'})`
      }),
    ].join('\n'),
  }
}
