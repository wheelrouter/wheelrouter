import { createFileRoute } from '@tanstack/react-router'

export const Route = createFileRoute('/api/billing/alerts')({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const { getBillingAlertsForRequest } =
          await import('#/lib/credits.server')
        const search = new URL(request.url).searchParams
        const format = search.get('format') ?? 'json'
        const result = await getBillingAlertsForRequest(request, {
          apiKeyId: search.get('api_key_id'),
          code: search.get('code'),
          followUp: search.get('follow_up'),
          limit: search.get('limit'),
          offset: search.get('offset'),
          severity: search.get('severity'),
          supportAction: search.get('support_action'),
        })

        if (result instanceof Response) {
          return result
        }

        if (format === 'csv') {
          const date = new Date().toISOString().slice(0, 10)

          return new Response(serializeBillingAlertsCsv(result.data), {
            headers: {
              'content-disposition': `attachment; filename="ai-gateway-billing-alerts-${date}.csv"`,
              'content-type': 'text/csv; charset=utf-8',
            },
          })
        }

        if (format === 'ticket') {
          return new Response(
            JSON.stringify(buildBillingSupportTicketDraft(result), null, 2),
            {
              headers: {
                'content-type':
                  'application/vnd.ai-gateway.billing-ticket+json; charset=utf-8',
              },
            },
          )
        }

        if (format !== 'json') {
          return Response.json(
            {
              error: {
                code: 'invalid_billing_alerts_format',
                message: 'format must be json, csv, or ticket.',
              },
            },
            { status: 400 },
          )
        }

        return Response.json(result)
      },
    },
  },
})

function buildBillingSupportTicketDraft(result: {
  account_user_id: string
  auth_type: string
  data: Array<Record<string, unknown>>
  generated_at: string
  links: Record<string, unknown>
  summary: Record<string, unknown>
  support_action_filter: string | null
  support_follow_up_total: number
}) {
  const supportAction = result.support_action_filter ?? 'all'
  const evidence = result.data.slice(0, 10).map((alert) => ({
    action: readString(alert.action),
    activity_href: readString(alert.activity_href),
    alert_href: readString(alert.alert_href),
    api_key_id: readString(alert.api_key_id),
    api_key_name: readString(alert.api_key_name),
    code: readString(alert.code),
    created_at: readString(alert.created_at),
    generation_href: readString(alert.generation_href),
    message: readString(alert.message),
    model: readString(alert.model),
    provider: readString(alert.provider),
    resolve_href: readString(alert.resolve_href),
    severity: readString(alert.severity),
    status_code: readString(alert.status_code),
    support_action: readString(alert.support_action),
    support_action_href: readString(alert.support_action_href),
  }))
  const title =
    supportAction === 'all'
      ? `Billing support follow-up queue (${evidence.length} sample alerts)`
      : `Billing support action: ${supportAction} (${evidence.length} sample alerts)`

  return {
    object: 'billing_support_ticket_draft',
    generated_at: result.generated_at,
    auth_type: result.auth_type,
    account_user_id: result.account_user_id,
    support_action: supportAction,
    title,
    severity: result.support_follow_up_total > 0 ? 'warning' : 'info',
    summary: {
      returned_alerts: readNumber(result.summary.returned_alerts),
      support_follow_up_alerts: readNumber(
        result.summary.support_follow_up_alerts,
      ),
      total_alerts: readNumber(result.summary.total_alerts),
      warning_alerts: readNumber(result.summary.warning_alerts),
    },
    links: {
      queue_href: readString(result.links.self),
      csv_href: readString(result.links.csv),
      report_href: readString(result.links.markdown_report),
      next_href: readString(result.links.next),
      previous_href: readString(result.links.previous),
    },
    suggested_next_action:
      supportAction === 'all'
        ? 'Review evidence, choose a support_action-specific queue, then attach the Markdown report to the customer ticket.'
        : `Review the ${supportAction} queue, attach the Markdown report, and resolve each alert through resolve_href.`,
    evidence,
    handoff_markdown: [
      `# ${title}`,
      `generated_at: ${result.generated_at}`,
      `account_user_id: ${result.account_user_id}`,
      `support_action: ${supportAction}`,
      `queue: ${readString(result.links.self)}`,
      `csv: ${readString(result.links.csv)}`,
      `report: ${readString(result.links.markdown_report)}`,
      '',
      '## Evidence',
      ...(evidence.length
        ? evidence.map((alert) =>
            [
              `- code=${alert.code}`,
              `severity=${alert.severity}`,
              `action=${alert.support_action}`,
              `api_key=${alert.api_key_name}`,
              `model=${alert.model}`,
              `provider=${alert.provider}`,
              `generation=${alert.generation_href}`,
              `activity=${alert.activity_href}`,
              `resolve=${alert.resolve_href}`,
            ].join(' '),
          )
        : ['- none']),
    ].join('\n'),
  }
}

function serializeBillingAlertsCsv(alerts: Array<Record<string, unknown>>) {
  const columns = [
    'id',
    'type',
    'code',
    'severity',
    'requires_support_follow_up',
    'message',
    'action',
    'href',
    'support_action',
    'support_action_href',
    'resolve_href',
    'alert_href',
    'api_key_id',
    'api_key_name',
    'activity_href',
    'generation_href',
    'model',
    'provider',
    'status_code',
    'created_at',
  ]
  const rows = alerts.map((alert) =>
    columns.map((column) => csvCell(readCsvValue(alert[column]))).join(','),
  )

  return [columns.join(','), ...rows].join('\n')
}

function readString(value: unknown) {
  return typeof value === 'string' ? value : null
}

function readNumber(value: unknown) {
  return typeof value === 'number' ? value : 0
}

function readCsvValue(value: unknown) {
  if (typeof value === 'string' || typeof value === 'number') {
    return value
  }

  if (typeof value === 'boolean') {
    return String(value)
  }

  return ''
}

function csvCell(value: string | number) {
  const text = String(value)
  if (!/[",\n]/.test(text)) {
    return text
  }

  return `"${text.replaceAll('"', '""')}"`
}
