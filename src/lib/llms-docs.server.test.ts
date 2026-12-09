import { describe, expect, it } from 'vitest'

import { createLlmsFullTxt, createLlmsTxt } from '#/lib/llms-docs.server'
import { createOpenApiDocument } from '#/lib/openapi-contract.server'

describe('llms docs', () => {
  it('publishes agent-readable documentation links', () => {
    const text = createLlmsTxt('https://gateway.example/')

    expect(text).toContain('# WheelRouter')
    expect(text).toContain('https://gateway.example/openapi.json')
    expect(text).toContain('https://gateway.example/api/v1/chat/completions')
    expect(text).toContain('https://gateway.example/v1/chat/completions')
    expect(text).toContain('https://gateway.example/api/status')
    expect(text).toContain('https://gateway.example/api/routing/simulate')
    expect(text).toContain('https://gateway.example/sitemap.xml')
    expect(text).toContain('https://gateway.example/datasets')
  })

  it('publishes compatibility notes for coding agents', () => {
    const text = createLlmsFullTxt('https://gateway.example')

    expect(text).toContain('OpenAI SDK compatibility')
    expect(text).toContain('{ error: { message, type, param, code } }')
    expect(text).toContain('billing_error')
    expect(text).toContain('permission_error')
    expect(text).toContain('provider.max_price')
    expect(text).toContain('/datasets/providers-daily')
    expect(text).toContain('/datasets/apps-daily')
    expect(text).toContain('format=json|csv|jsonl')
    expect(text).toContain('x-dataset-citation')
    expect(text).toContain('per-day `limit`')
    expect(text).toContain(
      'error.param` to `format`, `limit`, `start_date`, or `end_date`',
    )
    expect(text).toContain('dataset_rate_limit_exceeded')
    expect(text).toContain('dataset_daily_quota_exceeded')
    expect(text).toContain('x-dataset-daily-*')
    expect(text).toContain('20% 5xx errors')
    expect(text).toContain('15s average latency')
    expect(text).toContain('/api/status')
    expect(text).toContain('/sitemap.xml')
    expect(text).toContain('machine-readable JSON')
    expect(text).toContain('/api/v1/status/incidents/{id}/resolve')
    expect(text).toContain('GET|PATCH|DELETE /api/v1/status/incidents/{id}')
    expect(text).toContain('status=active|resolved')
    expect(text).toContain(
      'active incidents are ordered before resolved history',
    )
    expect(text).toContain('limit` defaults to 50 and is capped at 100')
    expect(text).toContain('responses include `total` plus `has_more`')
    expect(text).toContain(
      'responses include derived `status=active|resolved`',
    )
    expect(text).toContain('configured provider id')
    expect(text).toContain('partial updates that change only one side')
    expect(text).toContain('30 requests/minute')
    expect(text).toContain('x-generation-id')
    expect(text).toContain('workspace I/O logging toggle')
    expect(text).toContain('deterministic sampling, and API-key scope')
    expect(text).toContain('Gateway `io_logging_id` extension')
    expect(text).toContain('successful non-streaming Chat or Chat-backed Messages')
    expect(text).toContain('metadata-only `gateway.usage` envelope')
    expect(text).toContain('workspace Broadcast toggle is on')
    expect(text).toContain('Delivery is best-effort and fail-open')
    expect(text).toContain('webhook, OTLP/HTTP, and Datadog HTTP Logs destinations')
    expect(text).toContain('/api/routing/simulate')
    expect(text).toContain(
      'Better Auth session-protected Dashboard/debug endpoint',
    )
    expect(text).toContain('router.simulation')
    expect(text).toContain('routing_policy')
    expect(text).toContain('https://gateway.example/datasets/app-rankings')
    expect(text).toContain('sort=trending&category=productivity&limit=20')
    expect(text).toContain('Authorization: Bearer sk-agw_...')
    expect(text).toContain('Gateway extensions: `format=json|csv|jsonl`')
    for (const parameter of [
      'category',
      'subcategory',
      'sort',
      'start_date',
      'end_date',
      'limit',
      'offset',
    ]) {
      expect(text).toContain(`\`${parameter}\``)
    }
    expect(text).toContain('`q` performs case-insensitive public app search')
    expect(text).toContain(
      '`app_url` performs normalized exact public-app scoping',
    )
    expect(text).toContain(
      "OpenRouter's public contract only guarantees the JSON response",
    )
    expect(text).toContain(
      'https://gateway.example/api-reference#endpoint-map',
    )

    const operation = createOpenApiDocument('https://gateway.example').paths[
      '/datasets/app-rankings'
    ]?.get
    const parameters = operation?.parameters as
      | Array<{ description?: string; name?: string }>
      | undefined
    const success = operation?.responses?.['200'] as
      | { content?: Record<string, unknown> }
      | undefined

    expect(operation?.operationId).toBe('getAppRankings')
    for (const parameter of ['format', 'q', 'app_url']) {
      expect(parameters?.find((entry) => entry.name === parameter)?.description)
        .toMatch(/^Gateway extension:/)
    }
    expect(Object.keys(success?.content ?? {}).sort()).toEqual([
      'application/json',
      'application/x-ndjson',
      'text/csv',
    ])
  })
})
