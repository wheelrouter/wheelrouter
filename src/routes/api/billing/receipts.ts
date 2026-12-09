import { createFileRoute } from '@tanstack/react-router'

export const Route = createFileRoute('/api/billing/receipts')({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const { listBillingReceiptsForRequest } =
          await import('#/lib/credits.server')
        const search = new URL(request.url).searchParams
        const format = search.get('format') ?? 'json'
        const result = await listBillingReceiptsForRequest(request, {
          endDate: search.get('end_date'),
          ledgerId: search.get('ledger_id'),
          limit: search.get('limit'),
          offset: search.get('offset'),
          receiptEvidenceStatus: search.get('receipt_evidence_status'),
          receiptSupportAction: search.get('receipt_support_action'),
          startDate: search.get('start_date'),
          stripeInvoiceId: search.get('stripe_invoice_id'),
          stripePaymentIntentId: search.get('stripe_payment_intent_id'),
          stripeReceiptUrl: search.get('stripe_receipt_url'),
          type: search.get('type'),
        })

        if (result instanceof Response) {
          return result
        }

        if (format === 'csv') {
          const date = new Date().toISOString().slice(0, 10)

          return new Response(serializeBillingReceiptsCsv(result.data), {
            headers: {
              'content-disposition': `attachment; filename="ai-gateway-billing-receipts-${date}.csv"`,
              'content-type': 'text/csv; charset=utf-8',
            },
          })
        }

        if (format === 'ticket') {
          return new Response(
            JSON.stringify(buildReceiptSupportTicketDraft(result), null, 2),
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
                code: 'invalid_billing_receipts_format',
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

function buildReceiptSupportTicketDraft(result: {
  account_user_id: string
  auth_type: string
  data: Array<Record<string, unknown>>
  generated_at?: string
  links: Record<string, unknown>
  receipt_evidence_status: string | null
  receipt_support_action: string | null
  summary: Record<string, unknown>
  support_queue: Record<string, unknown>
}) {
  const supportAction = result.receipt_support_action ?? 'all'
  const evidenceStatus = result.receipt_evidence_status ?? 'all'
  const generatedAt = result.generated_at ?? new Date().toISOString()
  const evidence = result.data.slice(0, 10).map((receipt) => ({
    amount_micro_usd: readNumber(receipt.amount_micro_usd),
    created_at: readString(receipt.created_at),
    ledger_id: readString(receipt.ledger_id),
    receipt_detail_href: readString(receipt.receipt_detail_href),
    receipt_evidence_status: readString(receipt.receipt_evidence_status),
    receipt_reconciliation_href: readString(
      receipt.receipt_reconciliation_href,
    ),
    receipt_support_action: readString(receipt.receipt_support_action),
    receipt_support_action_href: readString(
      receipt.receipt_support_action_href,
    ),
    receipt_support_report_href: readString(
      receipt.receipt_support_report_href,
    ),
    resolve_href: readString(receipt.resolve_href),
    stripe_invoice_id: readString(receipt.stripe_invoice_id),
    stripe_payment_intent_id: readString(receipt.stripe_payment_intent_id),
    stripe_receipt_url: readString(receipt.stripe_receipt_url),
    type: readString(receipt.type),
  }))
  const title =
    supportAction === 'all'
      ? `Receipt support queue (${evidence.length} sample receipts)`
      : `Receipt support action: ${supportAction} (${evidence.length} sample receipts)`

  return {
    object: 'billing_receipt_support_ticket_draft',
    generated_at: generatedAt,
    auth_type: result.auth_type,
    account_user_id: result.account_user_id,
    receipt_evidence_status: evidenceStatus,
    receipt_support_action: supportAction,
    title,
    severity: readBoolean(result.support_queue.requires_support_follow_up)
      ? 'warning'
      : 'info',
    summary: {
      filtered_receipts: readNumber(result.summary.filtered_receipts),
      pending_receipt_link_count: readNumber(
        result.summary.pending_receipt_link_count,
      ),
      receipt_link_count: readNumber(result.summary.receipt_link_count),
    },
    links: {
      queue_href: readString(result.links.self),
      csv_href: readString(result.links.csv),
      report_href: readString(result.links.markdown_report),
      next_href: readString(result.links.next),
      previous_href: readString(result.links.previous),
      investigation_href: readString(result.support_queue.investigation_href),
    },
    suggested_next_action:
      supportAction === 'all'
        ? 'Review receipt evidence, choose a receipt_support_action-specific queue, then attach the Markdown report to the customer ticket.'
        : `Review the ${supportAction} receipt queue, reconcile evidence, and resolve each row through resolve_href.`,
    evidence,
    handoff_markdown: [
      `# ${title}`,
      `generated_at: ${generatedAt}`,
      `account_user_id: ${result.account_user_id}`,
      `receipt_evidence_status: ${evidenceStatus}`,
      `receipt_support_action: ${supportAction}`,
      `queue: ${readString(result.links.self)}`,
      `csv: ${readString(result.links.csv)}`,
      `report: ${readString(result.links.markdown_report)}`,
      '',
      '## Evidence',
      ...(evidence.length
        ? evidence.map((receipt) =>
            [
              `- ledger=${receipt.ledger_id}`,
              `type=${receipt.type}`,
              `amount_micro_usd=${receipt.amount_micro_usd}`,
              `status=${receipt.receipt_evidence_status}`,
              `action=${receipt.receipt_support_action}`,
              `stripe_invoice=${receipt.stripe_invoice_id}`,
              `stripe_payment_intent=${receipt.stripe_payment_intent_id}`,
              `receipt_url=${receipt.stripe_receipt_url}`,
              `resolve=${receipt.resolve_href}`,
            ].join(' '),
          )
        : ['- none']),
    ].join('\n'),
  }
}

function serializeBillingReceiptsCsv(receipts: Array<Record<string, unknown>>) {
  const columns = [
    'id',
    'ledger_id',
    'billing_environment',
    'type',
    'amount_micro_usd',
    'balance_after_micro_usd',
    'currency',
    'description',
    'external_id',
    'stripe_checkout_session_id',
    'stripe_invoice_id',
    'stripe_payment_intent_id',
    'stripe_receipt_url',
    'receipt_evidence_status',
    'receipt_support_action',
    'receipt_support_action_href',
    'receipt_support_report_href',
    'receipt_detail_href',
    'receipt_reconciliation_href',
    'resolve_href',
    'created_at',
  ]
  const rows = receipts.map((receipt) =>
    columns.map((column) => csvCell(readCsvValue(receipt[column]))).join(','),
  )

  return [columns.join(','), ...rows].join('\n')
}

function readString(value: unknown) {
  return typeof value === 'string' ? value : null
}

function readNumber(value: unknown) {
  return typeof value === 'number' ? value : 0
}

function readBoolean(value: unknown) {
  return value === true
}

function readCsvValue(value: unknown) {
  if (typeof value === 'string' || typeof value === 'number') {
    return value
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
