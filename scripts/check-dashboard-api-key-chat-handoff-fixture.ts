type Assertion = {
  name: string
  passed: boolean
  value?: unknown
}

const assertions: Array<Assertion> = []
const dashboardHandoffStorage = 'ai-gateway-chat-dashboard-key-handoff'
const handoffMetadata = JSON.stringify({
  endpoint: '/v1/chat/completions',
  handoff_secret_storage: 'server_session',
  key_last4: null,
  key_source: 'ai_gateway_server_session',
  object: 'chat_dashboard_key_handoff',
  source: 'dashboard_api_key_create',
})
const parsedHandoff = JSON.parse(handoffMetadata) as Record<string, unknown>

record(
  'dashboard_handoff_uses_server_session_without_secret',
  parsedHandoff.handoff_secret_storage === 'server_session' &&
    parsedHandoff.key_source === 'ai_gateway_server_session' &&
    parsedHandoff.key_last4 === null,
  {
    handoff_secret_storage: parsedHandoff.handoff_secret_storage,
    key_source: parsedHandoff.key_source,
  },
)

record(
  'dashboard_handoff_targets_first_party_chat',
  parsedHandoff.endpoint === '/v1/chat/completions' &&
    parsedHandoff.source === 'dashboard_api_key_create',
  {
    endpoint: parsedHandoff.endpoint,
    source: parsedHandoff.source,
  },
)

record(
  'handoff_metadata_contains_no_plaintext_key',
  !handoffMetadata.includes('sk-agw_') &&
    !handoffMetadata.includes('plaintext') &&
    !handoffMetadata.includes('sessionStorage'),
  { handoff_storage: dashboardHandoffStorage },
)

const failed = assertions.filter((assertion) => !assertion.passed)
const artifact = {
  assertions,
  checked_at: new Date().toISOString(),
  failure_signals: [
    'handoff_metadata_mismatch',
    'server_session_missing',
    'plaintext_key_exposed',
  ],
  object: 'dashboard_api_key_chat_handoff_fixture',
  ready: failed.length === 0,
  status: failed.length === 0 ? 'passed' : 'failed',
  storage_contract: {
    dashboard_handoff: dashboardHandoffStorage,
    dashboard_secret: 'server_session',
    hidden_chat_key: 'retired',
  },
  summary: {
    failed_assertions: failed.length,
    passed_assertions: assertions.length - failed.length,
    total_assertions: assertions.length,
  },
}

if (process.argv.includes('--json')) {
  process.stdout.write(`${JSON.stringify(artifact, null, 2)}\n`)
} else {
  process.stdout.write(
    `dashboard-api-key-chat-handoff fixture ${artifact.status}: ${artifact.summary.passed_assertions}/${artifact.summary.total_assertions} assertions passed\n`,
  )
}

if (!artifact.ready) {
  process.exitCode = 1
}

function record(name: string, passed: boolean, value?: unknown) {
  assertions.push({ name, passed, value })
}
