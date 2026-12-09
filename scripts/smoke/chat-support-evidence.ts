import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'

import { getAuthCookie } from './auth.ts'
import { baseUrl, configureFetchProxy } from './http.ts'

type Assertion = {
  name: string
  passed: boolean
  value?: unknown
}

const args = new Set(process.argv.slice(2))
const emitJson = args.has('--json')
const checkedAt = new Date().toISOString()
const jsonArtifactPath =
  '.artifacts/automation/openrouter-chat-support-evidence-smoke.json'
const markdownArtifactPath =
  '.artifacts/automation/openrouter-chat-support-evidence-smoke.md'
const csvArtifactPath =
  '.artifacts/automation/openrouter-chat-support-evidence-smoke.csv'

configureFetchProxy()

const assertions: Array<Assertion> = []
const receiptIds: Array<string> = []

try {
  const cookie = await getAuthCookie({})
  await verifyForgedFirstSuccessIsRejected(cookie)

  const verifiedGenerationId = process.env.CHAT_SUPPORT_EVIDENCE_GENERATION_ID?.trim()
  const successReceipt = verifiedGenerationId
    ? await recordEvidence(cookie, {
        endpoint: '/v1/chat/completions',
        has_usage: true,
        model:
          process.env.CHAT_SUPPORT_EVIDENCE_MODEL?.trim() ||
          'openai/gpt-4.1-mini',
        object: 'chat.completion',
        response_id: verifiedGenerationId,
        room_id: `room-success-${Date.now()}`,
        support_kind: 'first_success',
      })
    : null
  const failureReceipt = await recordEvidence(cookie, {
    endpoint: '/v1/chat/completions',
    error_code: 'provider_route_unavailable',
    error_message: 'Provider route unavailable during smoke.',
    http_status: 502,
    model: 'openai/gpt-4.1-mini',
    next_actions: [
      {
        href: '/api/providers/preflight',
        label: 'Check provider runtime',
      },
    ],
    object: 'chat_failure_recovery',
    room_id: `room-failure-${Date.now()}`,
    support_kind: 'failure',
  })

  if (typeof successReceipt?.action_log_id === 'string') {
    receiptIds.push(successReceipt.action_log_id)
  }
  if (typeof failureReceipt?.action_log_id === 'string') {
    receiptIds.push(failureReceipt.action_log_id)
  }

  await verifySupportExport(cookie)
} catch (error) {
  record('chat_support_evidence_unhandled_error', false, {
    message: error instanceof Error ? error.message : String(error),
  })
}

async function verifyForgedFirstSuccessIsRejected(cookie: string) {
  const response = await fetch(`${baseUrl}/api/chat/support-evidence`, {
    body: JSON.stringify({
      endpoint: '/v1/chat/completions',
      has_usage: true,
      model: 'openai/gpt-4.1-mini',
      object: 'chat.completion',
      response_id: `chatcmpl-forged-${Date.now()}`,
      room_id: `room-forged-${Date.now()}`,
      support_kind: 'first_success',
    }),
    headers: {
      cookie,
      'content-type': 'application/json',
    },
    method: 'POST',
  })
  const body = (await readJsonOrText(response)) as Record<string, unknown>

  record('forged_first_success_rejected_status', response.status === 404, {
    status: response.status,
  })
  record(
    'forged_first_success_rejected_code',
    body.code === 'invalid_request',
    body,
  )
  record(
    'forged_first_success_has_no_verified_receipt',
    body.object !== 'chat_support_evidence_receipt' &&
      typeof body.action_log_id !== 'string',
    body,
  )
}

const failedAssertions = assertions.filter((assertion) => !assertion.passed)
const artifact = {
  artifact_paths: {
    csv: csvArtifactPath,
    json: jsonArtifactPath,
    markdown: markdownArtifactPath,
  },
  assertions,
  automation_id: 'openrouter',
  checked_at: checkedAt,
  entry_urls: ['/chat', '/support'],
  object: 'chat_support_evidence_smoke',
  ready: failedAssertions.length === 0,
  receipt_ids: receiptIds,
  status: failedAssertions.length === 0 ? 'passed' : 'failed',
  summary: {
    failed_assertions: failedAssertions.length,
    passed_assertions: assertions.length - failedAssertions.length,
    total_assertions: assertions.length,
  },
}

writeArtifacts(artifact)

if (emitJson) {
  process.stdout.write(`${JSON.stringify(artifact, null, 2)}\n`)
} else {
  process.stdout.write(
    `chat-support-evidence smoke ${artifact.status}: ${artifact.summary.passed_assertions}/${artifact.summary.total_assertions} assertions passed\n`,
  )
}

if (!artifact.ready) {
  process.exitCode = 1
}

async function recordEvidence(
  cookie: string,
  payload: Record<string, unknown>,
) {
  const response = await fetch(`${baseUrl}/api/chat/support-evidence`, {
    body: JSON.stringify(payload),
    headers: {
      cookie,
      'content-type': 'application/json',
    },
    method: 'POST',
  })
  const body = (await readJsonOrText(response)) as Record<string, unknown>
  const supportKind = String(payload.support_kind)

  record(`record_${supportKind}_support_evidence_status`, response.ok, {
    status: response.status,
  })
  record(
    `record_${supportKind}_support_evidence_object`,
    body.object === 'chat_support_evidence_receipt',
    body,
  )
  record(
    `record_${supportKind}_support_evidence_log_href`,
    typeof body.action_log_href === 'string' &&
      body.action_log_href.includes('/api/billing/support-tickets'),
    { action_log_href: body.action_log_href },
  )
  record(
    `record_${supportKind}_support_evidence_redaction`,
    isRedactedSupportReceipt(body.redaction_summary),
    body.redaction_summary,
  )

  return body
}

async function verifySupportExport(cookie: string) {
  const response = await fetch(
    `${baseUrl}/api/billing/support-tickets?format=support-action-log&support_action=record_chat_failure_recovery`,
    {
      headers: { cookie },
    },
  )
  const body = (await readJsonOrText(response)) as Record<string, unknown>

  record('support_action_log_export_status', response.ok, {
    status: response.status,
  })
  record(
    'support_action_log_export_object',
    body.object === 'billing_support_action_log_response' ||
      body.object === 'billing_support_action_log',
    { object: body.object },
  )
}

function record(name: string, passed: boolean, value?: unknown) {
  assertions.push({ name, passed, value })
}

function isRedactedSupportReceipt(value: unknown) {
  return (
    value !== null &&
    typeof value === 'object' &&
    !Array.isArray(value) &&
    (value as Record<string, unknown>).plaintext_key_removed === true &&
    (value as Record<string, unknown>).stores_prompt_or_response_content === false
  )
}

async function readJsonOrText(response: Response) {
  const text = await response.text()
  if (!text) return {}

  try {
    return JSON.parse(text) as unknown
  } catch {
    return { text }
  }
}

function writeArtifacts(payload: typeof artifact) {
  writeJson(jsonArtifactPath, payload)
  writeText(markdownArtifactPath, renderMarkdown(payload))
  writeText(csvArtifactPath, renderCsv(payload.assertions))
}

function writeJson(path: string, value: unknown) {
  writeText(path, `${JSON.stringify(value, null, 2)}\n`)
}

function writeText(path: string, value: string) {
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, value)
}

function renderMarkdown(payload: typeof artifact) {
  return [
    '# Chat Support Evidence Smoke',
    '',
    `- Status: ${payload.status}`,
    `- Ready: ${payload.ready}`,
    `- Receipt ids: ${payload.receipt_ids.join(', ') || 'none'}`,
    '',
    '| Assertion | Passed |',
    '| --- | --- |',
    ...payload.assertions.map(
      (assertion) => `| ${assertion.name} | ${assertion.passed ? 'yes' : 'no'} |`,
    ),
    '',
  ].join('\n')
}

function renderCsv(rows: Array<Assertion>) {
  return [
    'name,passed,value',
    ...rows.map((row) =>
      [
        csvEscape(row.name),
        row.passed ? 'true' : 'false',
        csvEscape(row.value === undefined ? '' : JSON.stringify(row.value)),
      ].join(','),
    ),
    '',
  ].join('\n')
}

function csvEscape(value: string) {
  return `"${value.replaceAll('"', '""')}"`
}
