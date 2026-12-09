import { createFileRoute } from '@tanstack/react-router'

export const Route = createFileRoute('/api/billing/ledger')({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const { listCreditLedgerPageForRequest } = await import(
          '#/lib/credits.server'
        )
        const search = new URL(request.url).searchParams
        const format = search.get('format') ?? 'json'
        const result = await listCreditLedgerPageForRequest(request, {
          endDate: search.get('end_date'),
          generation: search.get('generation'),
          limit: search.get('limit'),
          offset: search.get('offset'),
          startDate: search.get('start_date'),
          type: search.get('type'),
        })

        if (result instanceof Response) {
          return result
        }

        if (format === 'csv') {
          const date = new Date().toISOString().slice(0, 10)

          return new Response(serializeBillingLedgerCsv(result.data), {
            headers: {
              'content-disposition': `attachment; filename="ai-gateway-billing-ledger-${date}.csv"`,
              'content-type': 'text/csv; charset=utf-8',
            },
          })
        }

        if (format !== 'json') {
          return Response.json(
            {
              error: {
                code: 'invalid_billing_ledger_format',
                message: 'format must be json or csv.',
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

function serializeBillingLedgerCsv(rows: Array<Record<string, unknown>>) {
  const columns = [
    'id',
    'billing_environment',
    'usage_event_id',
    'type',
    'amount_micro_usd',
    'balance_after_micro_usd',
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
    'receipt_reconciliation_href',
    'resolve_href',
    'created_at',
  ]
  const csvRows = rows.map((row) =>
    columns.map((column) => csvCell(readCsvValue(row[column]))).join(','),
  )

  return [columns.join(','), ...csvRows].join('\n')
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
