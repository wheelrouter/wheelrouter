import { createFileRoute } from '@tanstack/react-router'

export const Route = createFileRoute('/api/billing/investigation')({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const { getBillingInvestigationForRequest } =
          await import('#/lib/credits.server')
        const search = new URL(request.url).searchParams
        const format = search.get('format') ?? 'json'
        const result = await getBillingInvestigationForRequest(request, {
          escalation: search.get('escalation'),
          limit: search.get('limit'),
          receiptEvidenceStatus: search.get('receipt_evidence_status'),
          receiptSupportAction: search.get('receipt_support_action'),
          severity: search.get('severity'),
          supportAction: search.get('support_action'),
        })

        if (result instanceof Response) {
          return result
        }

        if (format === 'markdown') {
          const date = new Date().toISOString().slice(0, 10)

          return new Response(serializeBillingInvestigationMarkdown(result), {
            headers: {
              'content-disposition': `attachment; filename="ai-gateway-billing-investigation-${date}.md"`,
              'content-type': 'text/markdown; charset=utf-8',
            },
          })
        }

        if (format !== 'json') {
          return Response.json(
            {
              error: {
                code: 'invalid_billing_investigation_format',
                message: 'format must be json or markdown.',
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

export function serializeBillingInvestigationMarkdown(
  snapshot: Record<string, unknown>,
) {
  const summary = readRecord(snapshot.summary)
  const wallet = readRecord(summary.wallet)
  const autoTopUp = readRecord(summary.auto_top_up)
  const paidUsageReadiness = readRecord(summary.paid_usage_readiness)
  const usage30d = readRecord(summary.usage_30d)
  const keyRisk = readRecord(summary.key_risk)
  const keyRiskQueue = readRecord(summary.key_risk_queue)
  const keyRiskRemediationPlan = readRecord(keyRiskQueue.remediation_plan)
  const keyRiskRemediationPatches = readArray(
    keyRiskRemediationPlan.patch_requests,
  )
    .map(readRecord)
    .slice(0, 25)
  const blockedBudgetKeys = readArray(summary.blocked_budget_keys)
    .map(readRecord)
    .slice(0, 10)
  const keySupportQueues = readArray(summary.key_support_queues).map(readRecord)
  const escalation = readRecord(summary.escalation)
  const guardrailBlocks = readRecord(summary.guardrail_rejections_30d)
  const guardrailModelRows = readArray(guardrailBlocks.by_model)
    .map(readRecord)
    .slice(0, 10)
  const guardrailProviderRows = readArray(guardrailBlocks.by_provider)
    .map(readRecord)
    .slice(0, 10)
  const guardrailKeyRows = readArray(guardrailBlocks.by_key)
    .map(readRecord)
    .slice(0, 10)
  const guardrailWorkspaceRows = readArray(guardrailBlocks.by_workspace)
    .map(readRecord)
    .slice(0, 10)
  const guardrailRecentRows = readArray(guardrailBlocks.recent)
    .map(readRecord)
    .slice(0, 10)
  const activeRuntimeGuardrailQueueSelected =
    readText(snapshot.alert_support_action_filter, 'all') ===
    'review_guardrail_activity'
  const receiptEvidence = readRecord(summary.receipt_evidence)
  const links = readRecord(snapshot.links)
  const alerts = readRecord(snapshot.alerts)
  const alertRows = readArray(alerts.data).map(readRecord).slice(0, 10)
  const paidUsageSupportQueues = readArray(
    summary.paid_usage_support_queues,
  ).map(readRecord)
  const nextActions = readArray(snapshot.next_actions)
    .map(readRecord)
    .slice(0, 10)
  const ledgerRows = readArray(readRecord(snapshot.recent_ledger).data)
    .map(readRecord)
    .slice(0, 10)
  const receiptRows = readArray(readRecord(snapshot.recent_receipts).data)
    .map(readRecord)
    .slice(0, 10)
  const receiptSupportQueueManifest = readArray(
    summary.receipt_support_queue_manifest,
  ).map(readRecord)
  const receiptSupportQueue = readRecord(snapshot.receipt_support_queue)
  const paidUsageSupportQueue = readRecord(snapshot.paid_usage_support_queue)

  // Keep the API markdown report intentionally compact: support tools can use
  // the structured JSON format for full detail and this format for tickets.
  return [
    '# WheelRouter billing investigation',
    `generated_at: ${readText(snapshot.generated_at)}`,
    `auth_type: ${readText(snapshot.auth_type)}`,
    `account_user_id: ${readText(snapshot.account_user_id)}`,
    `actor_api_key_id: ${readText(snapshot.actor_api_key_id, 'dashboard-session')}`,
    `alert_severity_filter: ${readText(snapshot.alert_severity_filter)}`,
    `alert_support_action_filter: ${readText(snapshot.alert_support_action_filter, 'all')}`,
    `receipt_evidence_status_filter: ${readText(snapshot.receipt_evidence_status_filter, 'all')}`,
    `receipt_support_action_filter: ${readText(snapshot.receipt_support_action_filter, 'all')}`,
    `active_receipt_queue: ${readText(receiptSupportQueue.name, 'all_receipts')}`,
    `active_receipt_queue_selected: ${readText(receiptSupportQueue.selected, 'false')}`,
    `active_receipt_queue_next_action: ${readText(receiptSupportQueue.suggested_next_action)}`,
    `active_receipt_queue_href: ${readText(receiptSupportQueue.queue_href)}`,
    `active_receipt_queue_report: ${readText(receiptSupportQueue.report_href)}`,
    `active_paid_usage_queue: ${readText(paidUsageSupportQueue.name, 'all_paid_usage_support_queues')}`,
    `active_paid_usage_queue_selected: ${readText(paidUsageSupportQueue.selected, 'false')}`,
    `active_paid_usage_queue_action: ${readText(paidUsageSupportQueue.support_action, 'all')}`,
    `active_paid_usage_queue_reason: ${readText(paidUsageSupportQueue.reason, 'all')}`,
    `active_paid_usage_queue_next_action: ${readText(paidUsageSupportQueue.suggested_next_action)}`,
    `active_paid_usage_queue_href: ${readText(paidUsageSupportQueue.queue_href)}`,
    `active_paid_usage_queue_report: ${readText(paidUsageSupportQueue.report_href)}`,
    `active_runtime_guardrail_queue: review_guardrail_activity`,
    `active_runtime_guardrail_queue_selected: ${activeRuntimeGuardrailQueueSelected}`,
    `active_runtime_guardrail_queue_href: /api/billing/alerts?severity=warning&follow_up=true&support_action=review_guardrail_activity&limit=50&offset=0`,
    `active_runtime_guardrail_queue_report: /api/billing/investigation?severity=warning&escalation=follow_up&support_action=review_guardrail_activity&limit=10&format=markdown`,
    `escalation_filter: ${readText(snapshot.escalation_filter)}`,
    `matches_escalation_filter: ${readText(snapshot.matches_escalation_filter)}`,
    `requires_support_follow_up: ${readText(snapshot.requires_support_follow_up)}`,
    `support_follow_up_alerts: ${readText(summary.support_follow_up_alerts, '0')}`,
    `warning_alerts: ${readText(summary.warning_alerts, '0')}`,
    '',
    '## Wallet',
    `balance_micro_usd: ${readText(wallet.balance_micro_usd, '0')}`,
    `runway_days: ${readText(wallet.runway_days, 'unknown')}`,
    `low_balance: ${readText(wallet.is_low_balance)}`,
    `auto_top_up_enabled: ${readText(wallet.auto_top_up_enabled)}`,
    `auto_top_up_status: ${readText(autoTopUp.current_status)}`,
    `auto_top_up_blocker: ${readText(autoTopUp.blocker_reason, 'none')}`,
    `auto_top_up_last_attempt_reason: ${readText(autoTopUp.last_attempt_reason, 'none')}`,
    `auto_top_up_last_attempt_error_code: ${readText(autoTopUp.last_attempt_error_code, 'none')}`,
    `auto_top_up_requires_support_follow_up: ${readText(autoTopUp.requires_support_follow_up)}`,
    `auto_top_up_support_action: ${readText(autoTopUp.support_action)}`,
    `auto_top_up_support_action_href: ${readText(autoTopUp.support_action_href)}`,
    `paid_usage_readiness_code: ${readText(paidUsageReadiness.code)}`,
    `paid_usage_readiness_tone: ${readText(paidUsageReadiness.tone)}`,
    `paid_usage_readiness_blockers: ${JSON.stringify(
      readArray(paidUsageReadiness.blockers),
    )}`,
    `paid_usage_readiness_action_href: ${readText(paidUsageReadiness.actionHref)}`,
    `paid_usage_support_queues: ${JSON.stringify(
      paidUsageSupportQueues.map((queue) => ({
        action: queue.action,
        action_href: queue.action_href,
        count: queue.count,
        reason: queue.reason,
        queue_href: queue.queue_href,
        report_href: queue.report_href,
        resolve_href: queue.resolve_href,
      })),
    )}`,
    `receipt_evidence_total: ${readText(receiptEvidence.total, '0')}`,
    `receipt_evidence_pending_support_action_count: ${readText(
      receiptEvidence.pending_support_action_count,
      '0',
    )}`,
    `receipt_evidence_by_status: ${JSON.stringify(
      readRecord(receiptEvidence.by_status),
    )}`,
    `receipt_evidence_by_support_action: ${JSON.stringify(
      readRecord(receiptEvidence.by_support_action),
    )}`,
    `receipt_evidence_link_all: ${readText(readRecord(receiptEvidence.links).all)}`,
    `receipt_evidence_links_by_status: ${JSON.stringify(
      readRecord(readRecord(receiptEvidence.links).by_status),
    )}`,
    `receipt_evidence_links_by_support_action: ${JSON.stringify(
      readRecord(readRecord(receiptEvidence.links).by_support_action),
    )}`,
    '',
    '## Receipt support queue manifest',
    ...(receiptSupportQueueManifest.length
      ? receiptSupportQueueManifest.map(
          (queue) =>
            `- ${readText(queue.name)} action=${readText(
              queue.receipt_support_action,
            )} evidence=${readText(queue.receipt_evidence_status)} json=${readText(
              queue.queue_href,
            )} csv=${readText(queue.csv_href)} report=${readText(queue.report_href)}`,
        )
      : ['- none']),
    '',
    '## Paid usage queues',
    ...paidUsageSupportQueues.map(
      (queue) =>
        `- ${readText(queue.reason)} action=${readText(queue.action)} open_alerts=${readText(queue.count, '0')} json=${readText(queue.queue_href)} csv=${readText(queue.csv_href)} report=${readText(queue.report_href)}`,
    ),
    '',
    `escalation_level: ${readText(escalation.level)}`,
    `escalation_reason: ${readText(escalation.reason)}`,
    `escalation_href: ${readText(escalation.href)}`,
    '',
    '## 30 day usage',
    `requests: ${readText(usage30d.requests, '0')}`,
    `tokens: ${readText(usage30d.tokens, '0')}`,
    `cost_micro_usd: ${readText(usage30d.cost_micro_usd, 'unknown')}`,
    `daily_burn_micro_usd: ${readText(usage30d.daily_burn_micro_usd, 'unknown')}`,
    '',
    `unknown_cost_requests: ${readText(usage30d.unknown_cost_requests, '0')}`,
    '',
    '## Key risk',
    `total_keys: ${readText(keyRisk.total, '0')}`,
    `unlimited_active_keys: ${readText(keyRisk.unlimited, '0')}`,
    `exhausted_budget_keys: ${readText(keyRisk.exhausted_budget, '0')}`,
    `exhausted_rate_limit_keys: ${readText(keyRisk.exhausted_rate_limit, '0')}`,
    `blocked_budget_key_count: ${blockedBudgetKeys.length}`,
    ...formatMarkdownRecords(
      blockedBudgetKeys,
      (key) =>
        `- budget_blocked_key=${readText(key.name)} id=${readText(key.id)} used_micro_usd=${readText(key.monthly_cost_used_micro_usd, 'unknown')} budget_micro_usd=${readText(key.monthly_budget_micro_usd, '0')} reset=${readText(key.budget_reset_interval)} href=${readText(key.href)}`,
    ),
    '',
    '## Key support queues',
    ...formatMarkdownRecords(
      keySupportQueues,
      (queue) =>
        `- ${readText(queue.reason)}: action=${readText(queue.action)} open_alerts=${readText(queue.count, '0')} resolve=${readText(queue.resolve_href)} queue=${readText(queue.queue_href)} csv=${readText(queue.csv_href)} report=${readText(queue.report_href)}`,
    ),
    '',
    '## Key remediation evidence',
    `queue: ${readText(keyRiskQueue.queue_href)}`,
    `report: ${readText(keyRiskQueue.report_href)}`,
    `management_patch_href: ${readText(keyRiskRemediationPlan.management_patch_href)}`,
    `dashboard_patch_href: ${readText(keyRiskRemediationPlan.dashboard_patch_href)}`,
    `dry_run: ${readText(keyRiskRemediationPlan.dry_run, 'true')}`,
    `patch_request_count: ${keyRiskRemediationPatches.length}`,
    `audit_evidence_hrefs: ${JSON.stringify(
      keyRiskRemediationPatches.map((patch) =>
        buildApiKeyAuditHref(readText(patch.id)),
      ),
    )}`,
    ...formatMarkdownRecords(keyRiskRemediationPatches, (patch) =>
      [
        `- remediation_patch id=${readText(patch.id)}`,
        `monthlyBudgetUsd=${readText(patch.monthlyBudgetUsd, 'unchanged')}`,
        `requestsPerMinute=${readText(patch.requestsPerMinute, 'unchanged')}`,
        `audit=${buildApiKeyAuditHref(readText(patch.id))}`,
        `apply_audit=${buildApiKeyAuditHref(
          readText(patch.id),
          'billing.key_risk_remediation.apply',
        )}`,
      ].join(' '),
    ),
    '',
    '## Guardrail blocks',
    `total_30d: ${readText(guardrailBlocks.total, '0')}`,
    `by_code: ${JSON.stringify(readRecord(guardrailBlocks.by_code))}`,
    `by_model: ${JSON.stringify(
      guardrailModelRows.map((row) => ({
        activity_href: row.activity_href,
        count: row.count,
        model: row.model,
      })),
    )}`,
    `by_provider: ${JSON.stringify(
      guardrailProviderRows.map((row) => ({
        activity_href: row.activity_href,
        count: row.count,
        provider: row.provider,
      })),
    )}`,
    `top_keys: ${JSON.stringify(
      guardrailKeyRows.map((row) => ({
        activity_href: row.activity_href,
        api_key_name: row.api_key_name,
        count: row.count,
      })),
    )}`,
    `top_workspaces: ${JSON.stringify(
      guardrailWorkspaceRows.map((row) => ({
        activity_href: row.activity_href,
        count: row.count,
        workspace_name: row.workspace_name,
      })),
    )}`,
    '',
    '### Recent guardrail rejections',
    ...formatMarkdownRecords(guardrailRecentRows, (rejection) =>
      [
        `- ${readText(rejection.created_at)} ${readText(rejection.code)}`,
        `model=${readText(rejection.model, 'unknown')}`,
        `provider=${readText(rejection.provider, 'unknown')}`,
        `key=${readText(rejection.api_key_name, 'unknown')}`,
        `status=${readText(rejection.status_code, 'unknown')}`,
        `generation=${readText(rejection.generation_href)}`,
        `activity=${readText(rejection.activity_href)}`,
      ].join(' '),
    ),
    '',
    '### Runtime guardrail ticket handoff',
    ...formatMarkdownRecords(guardrailRecentRows, (rejection) =>
      [
        `- support_action=review_guardrail_activity code=${readText(rejection.code)}`,
        `created_at=${readText(rejection.created_at)}`,
        `model=${readText(rejection.model, 'unknown')}`,
        `provider=${readText(rejection.provider, 'unknown')}`,
        `api_key=${readText(rejection.api_key_name, 'unknown')}`,
        `status=${readText(rejection.status_code, 'unknown')}`,
        `generation_href=${readText(rejection.generation_href)}`,
        `activity_href=${readText(rejection.activity_href)}`,
        `alert_href=${buildRuntimeGuardrailAlertHref(rejection)}`,
      ].join(' '),
    ),
    '',
    '## Alerts',
    ...formatMarkdownRecords(alertRows, (alert) =>
      [
        `- [${readText(alert.severity)}] ${readText(alert.code)}: ${readText(alert.message)}`,
        `Action: ${readText(alert.action)}`,
        `Resolve: ${readText(alert.resolve_href)}`,
        `Link: ${readText(alert.href)}`,
        `Generation: ${readText(alert.generation_href, 'none')}`,
        `Model: ${readText(alert.model, 'none')}`,
        `Provider: ${readText(alert.provider, 'none')}`,
        `Alert API: ${readText(alert.alert_href)}`,
      ].join(' '),
    ),
    '',
    '## Next actions',
    ...formatMarkdownRecords(nextActions, (action) =>
      [
        `- [${readText(action.severity)}] ${readText(action.code)}: ${readText(action.action)}`,
        `Link: ${readText(action.href)}`,
        `Generation: ${readText(action.generation_href, 'none')}`,
        `Model: ${readText(action.model, 'none')}`,
        `Provider: ${readText(action.provider, 'none')}`,
        `Alert API: ${readText(action.alert_href)}`,
      ].join(' '),
    ),
    '',
    '## Recent ledger',
    ...formatMarkdownRecords(
      ledgerRows,
      (entry) =>
        `- ${readText(entry.created_at)} ${readText(entry.type)} amount_micro_usd=${readText(
          entry.amount_micro_usd,
          '0',
        )} balance_after_micro_usd=${readText(entry.balance_after_micro_usd, '0')} id=${readText(
          entry.id,
        )} ledger_status=${readText(entry.receipt_evidence_status)} ledger_action=${readText(
          entry.receipt_support_action,
        )} ledger_action_href=${readText(
          entry.receipt_support_action_href,
        )} ledger_report=${readText(
          entry.receipt_support_report_href,
        )} resolve=${readText(entry.resolve_href)} reconcile=${readText(
          entry.receipt_reconciliation_href,
        )}`,
    ),
    '',
    '## Recent receipts',
    ...formatMarkdownRecords(receiptRows, (receipt) =>
      [
        `- ${readText(receipt.created_at)} ${readText(receipt.type)} amount_micro_usd=${readText(
          receipt.amount_micro_usd,
          '0',
        )}`,
        `ledger=${readText(receipt.ledger_id)}`,
        `receipt_status=${readText(receipt.receipt_evidence_status)}`,
        `receipt_action=${readText(receipt.receipt_support_action)}`,
        `detail=${readText(receipt.receipt_detail_href)}`,
        `action_href=${readText(receipt.receipt_support_action_href)}`,
        `report=${readText(receipt.receipt_support_report_href)}`,
        `resolve=${readText(receipt.resolve_href)}`,
        `reconcile=${readText(receipt.receipt_reconciliation_href)}`,
      ].join(' '),
    ),
    '',
    '## Follow-up links',
    `self: ${readText(links.self)}`,
    `billing_console: ${readText(links.billing_console)}`,
    `ledger: ${readText(links.ledger)}`,
    `ledger_csv: ${readText(links.ledger_csv)}`,
    `receipts: ${readText(links.receipts)}`,
    `receipts_csv: ${readText(links.receipts_csv)}`,
    `receipt_all_queue: ${readText(links.receipt_all_queue)}`,
    `receipt_reconciliation_queue: ${readText(links.receipt_reconciliation_queue)}`,
    `receipt_ledger_review_queue: ${readText(links.receipt_ledger_review_queue)}`,
    `receipt_linked_queue: ${readText(links.receipt_linked_queue)}`,
    `guardrails: ${readText(links.guardrails)}`,
    `alerts: ${readText(links.alerts)}`,
    `alerts_csv: ${readText(links.alerts_csv)}`,
    `alert_follow_up_queue: ${readText(links.alert_follow_up_queue)}`,
    `alert_follow_up_csv: ${readText(links.alert_follow_up_csv)}`,
    `activity_guardrails: ${readText(links.activity_guardrails)}`,
    `follow_up_queue: ${readText(links.follow_up_queue)}`,
    `export_csv: ${readText(links.export_csv)}`,
    `export_json: ${readText(links.export_json)}`,
  ].join('\n')
}

function formatMarkdownRecords(
  rows: Array<Record<string, unknown>>,
  formatter: (row: Record<string, unknown>) => string,
) {
  return rows.length > 0 ? rows.map(formatter) : ['- none']
}

function readArray(value: unknown) {
  return Array.isArray(value) ? value : []
}

function readRecord(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return {}
  }

  return Object.fromEntries(Object.entries(value))
}

function buildApiKeyAuditHref(targetApiKeyId: string, action?: string) {
  if (!targetApiKeyId) {
    return ''
  }

  const params = new URLSearchParams({
    audit: '1',
    limit: '25',
    offset: '0',
    target_api_key_id: targetApiKeyId,
  })

  if (action) {
    params.set('action', action)
  }

  return `/api/v1/keys?${params.toString()}`
}

function buildRuntimeGuardrailAlertHref(rejection: Record<string, unknown>) {
  const params = new URLSearchParams({
    code: readText(rejection.code, 'guardrail_rejections_30d'),
    follow_up: 'true',
    limit: '50',
    offset: '0',
    severity: 'warning',
    support_action: 'review_guardrail_activity',
  })
  const apiKeyId = readText(rejection.api_key_id)

  if (apiKeyId) {
    params.set('api_key_id', apiKeyId)
  }

  return `/api/billing/alerts?${params.toString()}`
}

function readText(value: unknown, fallback = '') {
  if (typeof value === 'string' || typeof value === 'number') {
    return String(value)
  }

  if (typeof value === 'boolean') {
    return String(value)
  }

  return fallback
}
