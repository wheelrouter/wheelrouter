import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'

type Assertion = {
  name: string
  passed: boolean
  value?: unknown
}

const jsonArtifactPath =
  '.artifacts/automation/openrouter-first-success-server-facts-fixture.json'
const markdownArtifactPath =
  '.artifacts/automation/openrouter-first-success-server-facts-fixture.md'
const csvArtifactPath =
  '.artifacts/automation/openrouter-first-success-server-facts-fixture.csv'
const generationId = 'usage_fixture_first_success'
const model = 'openai/gpt-4.1-mini'
const keyId = 'api_key_fixture_first_success'
const assertions: Array<Assertion> = []

const openRouterStyleResponse = {
  id: generationId,
  object: 'chat.completion',
  model,
  usage: {
    completion_tokens: 7,
    prompt_tokens: 11,
    total_tokens: 18,
  },
}

const generation = {
  data: {
    id: generationId,
    api_key_id: keyId,
    model,
    provider: 'openai',
    status: 'success',
    total_cost_micro_usd: 42,
    tokens_completion: 7,
    tokens_prompt: 11,
    tokens_total: 18,
    workspace_id: 'workspace_fixture_first_success',
  },
}

const activity = {
  data: [
    {
      endpoint_id: `/v1/chat/completions:${model}`,
      model,
      provider_name: 'OpenAI',
      requests: 1,
      usage: 0.000042,
    },
  ],
}

const ledger = {
  data: [
    {
      amount_micro_usd: -42,
      balance_after_micro_usd: 4_999_958,
      type: 'debit',
      usage_event_id: generationId,
    },
  ],
}

const postSuccessEvidence = {
  activity_model: model,
  activity_href: `/api/v1/activity?generation_id=${generationId}`,
  api_keys_href: `/api/v1/auth/keys?key_id=${keyId}`,
  billing_ledger_href: `/api/billing/ledger?generation=${generationId}`,
  billing_ledger_usage_event_id: generationId,
  chat_completion_object: openRouterStyleResponse.object,
  created_api_key_id: keyId,
  dashboard_usage_href: `/dashboard#usage:${generationId}`,
  generation_metadata_href: `/api/v1/generation?id=${generationId}`,
  generation_api_key_id: keyId,
  generation_workspace_id: generation.data.workspace_id,
  source: 'controlled_fixture',
  status: 'verified',
  usage: openRouterStyleResponse.usage,
  usage_cost_micro_usd: 42,
}

const keys = {
  keys: [
    {
      id: keyId,
      key_prefix: 'sk-agw',
      name: 'Fixture first-success key',
    },
  ],
}

const generationData = asRecord(generation.data)
const activityRows = Array.isArray(activity.data) ? activity.data : []
const ledgerRows = Array.isArray(ledger.data) ? ledger.data : []
const keyRows = Array.isArray(keys.keys) ? keys.keys : []
const usageCostMicroUsd = readNumber(generationData.total_cost_micro_usd)
const postSuccessEvidenceData = asRecord(postSuccessEvidence)
const postSuccessUsage = asRecord(postSuccessEvidence.usage)

record(
  'fixture_openrouter_chat_completion_shape_carries_usage',
  openRouterStyleResponse.id === generationId &&
    openRouterStyleResponse.object === 'chat.completion' &&
    readNumber(openRouterStyleResponse.usage.total_tokens) === 18,
  {
    generation_id: openRouterStyleResponse.id,
    object: openRouterStyleResponse.object,
    total_tokens: openRouterStyleResponse.usage.total_tokens,
  },
)

record('fixture_generation_metadata_matches_first_success_id', generationData.id === generationId, {
  generation_id: generationData.id,
})
record('fixture_generation_metadata_links_api_key', generationData.api_key_id === keyId, {
  api_key_id: generationData.api_key_id,
})
record('fixture_generation_metadata_carries_workspace_scope', generationData.workspace_id === generation.data.workspace_id, {
  workspace_id: generationData.workspace_id,
})
record('fixture_activity_aggregate_links_model', activityRows.some((row) => {
  const activityRow = asRecord(row)
  return activityRow.model === model && readNumber(activityRow.requests) !== 0
}), {
  model,
  rows: activityRows.length,
})
record('fixture_billing_ledger_links_generation_debit', ledgerRows.some((row) => {
  const ledgerRow = asRecord(row)
  return (
    ledgerRow.usage_event_id === generationId &&
    ledgerRow.type === 'debit' &&
    (readNumber(ledgerRow.amount_micro_usd) ?? 0) < 0
  )
}), {
  generation_id: generationId,
  usage_cost_micro_usd: usageCostMicroUsd,
})
record('fixture_api_key_status_links_created_key', keyRows.some((row) => asRecord(row).id === keyId), {
  key_id: keyId,
})
record(
  'fixture_post_success_evidence_links_dashboard_usage_and_generation',
  postSuccessEvidenceData.status === 'verified' &&
    postSuccessEvidenceData.source === 'controlled_fixture' &&
    String(postSuccessEvidenceData.dashboard_usage_href ?? '').includes(generationId) &&
    String(postSuccessEvidenceData.generation_metadata_href ?? '').includes(generationId),
  {
    dashboard_usage_href: postSuccessEvidence.dashboard_usage_href,
    generation_metadata_href: postSuccessEvidence.generation_metadata_href,
  },
)
record(
  'fixture_post_success_evidence_links_billing_activity_and_key',
  String(postSuccessEvidenceData.billing_ledger_href ?? '').includes(generationId) &&
    String(postSuccessEvidenceData.activity_href ?? '').includes(generationId) &&
    String(postSuccessEvidenceData.api_keys_href ?? '').includes(keyId),
  {
    activity_href: postSuccessEvidence.activity_href,
    api_keys_href: postSuccessEvidence.api_keys_href,
    billing_ledger_href: postSuccessEvidence.billing_ledger_href,
  },
)
record(
  'fixture_post_success_backend_facts_link_same_api_key',
  postSuccessEvidenceData.created_api_key_id === keyId &&
    postSuccessEvidenceData.generation_api_key_id === keyId &&
    postSuccessEvidenceData.generation_workspace_id === generationData.workspace_id,
  {
    created_api_key_id: postSuccessEvidence.created_api_key_id,
    generation_api_key_id: postSuccessEvidence.generation_api_key_id,
    generation_workspace_id: postSuccessEvidence.generation_workspace_id,
  },
)
record(
  'fixture_post_success_backend_facts_link_same_generation',
  postSuccessEvidenceData.billing_ledger_usage_event_id === generationId &&
    String(postSuccessEvidenceData.generation_metadata_href ?? '').includes(generationId),
  {
    billing_ledger_usage_event_id: postSuccessEvidence.billing_ledger_usage_event_id,
    generation_id: generationId,
  },
)
record(
  'fixture_post_success_evidence_cost_matches_ledger_debit',
  readNumber(postSuccessEvidenceData.usage_cost_micro_usd) === usageCostMicroUsd &&
    readNumber(postSuccessUsage.total_tokens) === readNumber(generationData.tokens_total),
  {
    ledger_cost_micro_usd: usageCostMicroUsd,
    evidence_cost_micro_usd: postSuccessEvidence.usage_cost_micro_usd,
    total_tokens: postSuccessUsage.total_tokens,
  },
)

const failedAssertions = assertions.filter((assertion) => !assertion.passed)
const artifact = {
  artifact_paths: {
    csv: csvArtifactPath,
    json: jsonArtifactPath,
    markdown: markdownArtifactPath,
  },
  assertions,
  checked_at: new Date().toISOString(),
  object: 'first_success_server_facts_fixture',
  openrouter_reference: {
    chat_completion_object: 'chat.completion',
    required_usage_fields: ['prompt_tokens', 'completion_tokens', 'total_tokens'],
  },
  post_success_evidence: postSuccessEvidence,
  status: failedAssertions.length === 0 ? 'passed' : 'failed',
  summary: {
    failed_assertions: failedAssertions.length,
    passed_assertions: assertions.length - failedAssertions.length,
    total_assertions: assertions.length,
  },
}

writeJson(jsonArtifactPath, artifact)
writeText(markdownArtifactPath, renderMarkdown())
writeText(csvArtifactPath, renderCsv())

process.stdout.write(
  `first-success server facts fixture ${artifact.status}: ${artifact.summary.passed_assertions}/${artifact.summary.total_assertions} assertions passed\n`,
)

if (failedAssertions.length > 0) {
  process.exitCode = 1
}

function record(name: string, passed: boolean, value?: unknown) {
  assertions.push({ name, passed, value })
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {}
}

function readNumber(value: unknown) {
  const number = typeof value === 'number' ? value : Number(value)
  return Number.isFinite(number) ? number : null
}

function writeJson(path: string, value: unknown) {
  writeText(path, `${JSON.stringify(value, null, 2)}\n`)
}

function writeText(path: string, value: string) {
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, value)
}

function renderMarkdown() {
  return [
    '# First Success Server Facts Fixture',
    '',
    `- Status: ${artifact.status}`,
    `- Generation: ${generationId}`,
    `- Model: ${model}`,
    `- Post-success evidence: ${postSuccessEvidence.status}`,
    `- Usage cost: ${postSuccessEvidence.usage_cost_micro_usd} micro USD`,
    '',
    '## Evidence Links',
    '',
    `- Generation metadata: ${postSuccessEvidence.generation_metadata_href}`,
    `- Activity: ${postSuccessEvidence.activity_href}`,
    `- Billing ledger: ${postSuccessEvidence.billing_ledger_href}`,
    `- API key: ${postSuccessEvidence.api_keys_href}`,
    '',
    '| Assertion | Passed |',
    '| --- | --- |',
    ...assertions.map(
      (assertion) => `| ${assertion.name} | ${assertion.passed ? 'yes' : 'no'} |`,
    ),
    '',
  ].join('\n')
}

function renderCsv() {
  return [
    'name,passed,value',
    ...assertions.map((assertion) => {
      const value = assertion.value === undefined ? '' : JSON.stringify(assertion.value)
      return [
        csvCell(assertion.name),
        assertion.passed ? 'true' : 'false',
        csvCell(value),
      ].join(',')
    }),
    '',
  ].join('\n')
}

function csvCell(value: string) {
  return `"${value.replaceAll('"', '""')}"`
}
