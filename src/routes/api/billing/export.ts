import { createFileRoute } from '@tanstack/react-router'

export const Route = createFileRoute('/api/billing/export')({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const search = new URL(request.url).searchParams
        const format = search.get('format') ?? 'csv'
        const date = new Date().toISOString().slice(0, 10)
        const input = {
          endDate: search.get('end_date'),
          startDate: search.get('start_date'),
          type: search.get('type'),
        }

        if (format === 'json') {
          const { exportCreditLedgerJsonForRequest } = await import(
            '#/lib/credits.server'
          )
          const exportBody = await exportCreditLedgerJsonForRequest(request, input)

          if (exportBody instanceof Response) {
            return exportBody
          }

          return Response.json(exportBody, {
            headers: {
              'content-disposition': `attachment; filename="ai-gateway-billing-${date}.json"`,
            },
          })
        }

        if (format !== 'csv') {
          return Response.json(
            {
              error: {
                code: 'invalid_billing_export_format',
                message: 'format must be csv or json.',
              },
            },
            { status: 400 },
          )
        }

        const { exportCreditLedgerCsvForRequest } = await import(
          '#/lib/credits.server'
        )
        const csv = await exportCreditLedgerCsvForRequest(request, input)

        if (csv instanceof Response) {
          return csv
        }

        return new Response(csv, {
          headers: {
            'content-disposition': `attachment; filename="ai-gateway-billing-${date}.csv"`,
            'content-type': 'text/csv; charset=utf-8',
          },
        })
      },
    },
  },
})
