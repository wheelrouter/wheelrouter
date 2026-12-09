export const INDEPENDENT_CANDIDATE_EQUIVALENCE_STATUSES = [
  'implemented',
  'blocked',
  'not_applicable',
] as const

export type IndependentCandidateEquivalenceStatus =
  (typeof INDEPENDENT_CANDIDATE_EQUIVALENCE_STATUSES)[number]

export const INDEPENDENT_CANDIDATE_REQUIRED_CAPABILITIES = [
  'account.lifecycle',
  'api_keys.lifecycle',
  'models.catalog',
  'inference.chat_completions',
  'inference.responses',
  'inference.images',
  'commerce.balance',
  'commerce.usage',
  'commerce.top_up',
  'commerce.refund',
  'commerce.auto_top_up',
  'operations.recovery',
  'operations.audit',
] as const

export type IndependentCandidateCapability = {
  id: string
  area: 'account' | 'api_keys' | 'models' | 'inference' | 'commerce' | 'operations' | 'integration'
  title: string
  required: boolean
  status: IndependentCandidateEquivalenceStatus
  reference_interfaces: string[]
  candidate_interfaces: string[]
  reusable_input_paths: string[]
  pinned_external_source_paths?: string[]
  verification_paths: string[]
  blocker: string | null
  acceptance_required: string[]
  notes: string
}

export type IndependentCandidateEquivalenceManifest = {
  object: 'independent_candidate_equivalence_manifest'
  schema_version: 1
  assessed_at: string
  reference: {
    product: 'Sub2API'
    source_lock: string
  }
  candidate: {
    id: 'wheelrouter-independent'
    track: 'R'
    isolation: 'separate_candidate_not_native_fallback'
  }
  capabilities: IndependentCandidateCapability[]
  side_effects: {
    accesses_network: false
    accesses_database: false
    calls_payment_provider: false
    calls_inference_provider: false
    mutates_state: false
  }
}

export const INDEPENDENT_CANDIDATE_EQUIVALENCE_SCHEMA = {
  type: 'object',
  required: ['object', 'schema_version', 'assessed_at', 'reference', 'candidate', 'capabilities', 'side_effects'],
  status_enum: INDEPENDENT_CANDIDATE_EQUIVALENCE_STATUSES,
  capability_required: [
    'id',
    'area',
    'title',
    'required',
    'status',
    'reference_interfaces',
    'candidate_interfaces',
    'reusable_input_paths',
    'verification_paths',
    'blocker',
    'acceptance_required',
    'notes',
  ],
} as const

const PLAN = 'docs/architecture/2026-09-18-wheelrouter-dual-track-development-plan.md'
const REASSESSMENT = 'docs/architecture/2026-09-18-wheelrouter-independent-reassessment.md'

function blocked(
  value: Omit<IndependentCandidateCapability, 'required' | 'status' | 'verification_paths'>,
): IndependentCandidateCapability {
  const external = value.reusable_input_paths.filter(path => path.startsWith('integrations/sub2api/.source/'))
  return {
    ...value,
    reusable_input_paths: [...new Set(value.reusable_input_paths.map(path =>
      path.startsWith('integrations/sub2api/.source/') ? 'integrations/sub2api/source.lock.json' : path,
    ))],
    ...(external.length ? { pinned_external_source_paths: external } : {}),
    required: true, status: 'blocked', verification_paths: [],
  }
}

export const independentCandidateEquivalenceManifest: IndependentCandidateEquivalenceManifest = {
  object: 'independent_candidate_equivalence_manifest',
  schema_version: 1,
  assessed_at: '2026-09-22',
  reference: {
    product: 'Sub2API',
    source_lock: 'integrations/sub2api/source.lock.json',
  },
  candidate: {
    id: 'wheelrouter-independent',
    track: 'R',
    isolation: 'separate_candidate_not_native_fallback',
  },
  capabilities: [
    blocked({
      id: 'account.lifecycle', area: 'account', title: 'Account and authentication lifecycle',
      reference_interfaces: ['session registration/login/logout/recovery/revocation'],
      candidate_interfaces: ['single WheelRouter identity authority'],
      reusable_input_paths: ['integrations/sub2api/.source/backend/internal/handler/auth_handler.go', 'src/lib/account-password-reset.server.ts', REASSESSMENT],
      blocker: 'Subject, one-time registration, multi-device session revocation, and atomic recovery-to-session exchange pass isolated PostgreSQL acceptance. The opt-in recovery HTTP route requires trusted partitioning and rate limiting, but the default runtime does not mount it and public login/recovery delivery plus authenticated inference acceptance are incomplete.',
      acceptance_required: ['single-subject registration and recovery', 'cross-user rejection', 'multi-device revocation'],
      notes: 'Existing native and Better Auth implementations are inputs; neither proves the isolated R candidate.',
    }),
    blocked({
      id: 'api_keys.lifecycle', area: 'api_keys', title: 'Customer API key lifecycle',
      reference_interfaces: ['create/list/update/revoke API keys'],
      candidate_interfaces: ['/v1/keys', '/v1/keys/{keyId}'],
      reusable_input_paths: ['integrations/sub2api/.source/backend/internal/handler/api_key_handler.go', 'src/lib/api-keys.server.ts', PLAN],
      blocker: 'Digest-only key lifecycle passes isolated PostgreSQL acceptance and strict owner-scoped HTTP seams are available through the opt-in session-authenticated composition, but the default runtime does not mount it and authenticated lifecycle-to-dispatch acceptance is incomplete.',
      acceptance_required: ['create-once secret disclosure', 'scope and limit enforcement', 'revocation before dispatch'],
      notes: 'Current WheelRouter and native keys remain separate authorities.',
    }),
    blocked({
      id: 'models.catalog', area: 'models', title: 'Authorized model catalog',
      reference_interfaces: ['GET /v1/models'], candidate_interfaces: ['GET /v1/models'],
      reusable_input_paths: ['integrations/sub2api/.source/backend/internal/handler/openai_models_handler.go', 'src/routes/v1/models.ts', PLAN],
      blocker: 'The explicit PostgreSQL configured composition mounts an API-key-authenticated, disabled-model-aware and allowlist-filtered catalog. Private endpoint and integer token-rate terms now feed a fail-closed estimator without leaking through GET /v1/models, but no isolated candidate build proves live account-qualified provider availability or full catalog parity.',
      acceptance_required: ['account-qualified catalog', 'stable IDs and capabilities', 'disabled-model exclusion'],
      notes: 'A public or fixture catalog is not provider availability evidence.',
    }),
    blocked({
      id: 'inference.chat_completions', area: 'inference', title: 'Chat Completions',
      reference_interfaces: ['POST /v1/chat/completions'], candidate_interfaces: ['POST /v1/chat/completions'],
      reusable_input_paths: ['integrations/sub2api/.source/backend/internal/handler/gateway_handler_chat_completions.go', 'src/routes/v1/chat/completions.ts', REASSESSMENT],
      blocker: 'The explicit PostgreSQL configured composition can mount funded non-streaming Chat with trusted replay-stable request identity, credit reservation, durable usage dispatch, one provider attempt, receipt settlement and partial actual-cost capture. Real PostgreSQL acceptance covers concurrent replay and Pending plus Reserved ambiguity, but credit and usage are separate transactions; streaming is not funded and no real provider, recovery scheduler or default-runtime activation exists.',
      acceptance_required: ['non-streaming and streaming', 'cancellation and upstream ambiguity', 'single debit and recovery'],
      notes: 'Native managed acceptance does not certify the R candidate.',
    }),
    blocked({
      id: 'inference.responses', area: 'inference', title: 'Responses API',
      reference_interfaces: ['POST /v1/responses'], candidate_interfaces: ['POST /v1/responses'],
      reusable_input_paths: ['integrations/sub2api/.source/backend/internal/handler/gateway_handler_responses.go', 'src/routes/v1/responses.ts', REASSESSMENT],
      blocker: 'The explicit PostgreSQL configured composition can mount catalog-priced, durable metered non-streaming Responses for bounded text input, including pending outcomes after post-dispatch ambiguity. Tools, streaming, customer-credit coupling, a real provider, recovery scheduling, and default-runtime activation remain unverified.',
      acceptance_required: ['input/output compatibility', 'tool-call streaming', 'usage settlement and recovery'],
      notes: 'Source compatibility tests are reusable evidence inputs, not candidate acceptance.',
    }),
    blocked({
      id: 'inference.images', area: 'inference', title: 'Image generation',
      reference_interfaces: ['POST /v1/images/generations'], candidate_interfaces: ['POST /v1/images/generations'],
      reusable_input_paths: ['integrations/sub2api/.source/backend/internal/handler/openai_images.go', 'src/lib/ai/image-api.server.ts', REASSESSMENT],
      blocker: 'The explicit PostgreSQL configured composition can mount strict single-dispatch image execution with separate per-size private pricing, API-key scope, allowlist and max-cost admission. Real provider availability, result persistence, provider receipts, exact settlement and default-runtime activation remain unverified.',
      acceptance_required: ['model and size policy', 'provider result persistence', 'exact non-zero cost settlement'],
      notes: 'Configured managed image allowlists do not establish independent-candidate equivalence.',
    }),
    blocked({
      id: 'commerce.balance', area: 'commerce', title: 'Customer balance',
      reference_interfaces: ['authenticated balance and credit summary'], candidate_interfaces: ['/v1/credits/balance'],
      reusable_input_paths: ['integrations/sub2api/.source/backend/internal/handler/user_handler.go', 'src/lib/credits-api.server.ts', REASSESSMENT],
      blocker: 'An isolated append-only PostgreSQL customer-credit ledger supports subject-scoped integer micro-USD grants/debits, immutable history, exact idempotency and concurrent no-overdraft acceptance. Funded Chat now reserves and partially captures actual cost with real PostgreSQL acceptance, but credit and usage are separate transactions, no real payment authority funds the ledger, and the default runtime is unchanged.',
      acceptance_required: ['single balance authority', 'cross-user isolation', 'rebuild from immutable ledger'],
      notes: 'Two readable balances are not one authoritative balance.',
    }),
    blocked({
      id: 'commerce.usage', area: 'commerce', title: 'Usage and generations',
      reference_interfaces: ['authenticated usage list and detail'], candidate_interfaces: ['/api/v1/usage', '/api/v1/generations/{id}'],
      reusable_input_paths: ['integrations/sub2api/.source/backend/internal/handler/usage_handler.go', 'src/lib/usage.server.ts', REASSESSMENT],
      blocker: 'The durable PostgreSQL usage ledger has concurrent transition acceptance, funded Chat, metered Responses, bounded owner reads and authenticated operator settle/release without provider replay. Automated recovery scheduling, cross-store atomicity, production operator identity and default-runtime activation remain absent.',
      acceptance_required: ['owner-scoped list/detail', 'provider and customer amount evidence', 'crash recovery without replay'],
      notes: 'Current read models remain outside an isolated R runtime.',
    }),
    blocked({
      id: 'commerce.top_up', area: 'commerce', title: 'Top-up and payment order lifecycle',
      reference_interfaces: ['create/query payment order and webhook fulfillment'], candidate_interfaces: ['/api/billing/checkout', '/api/billing/receipts'],
      reusable_input_paths: ['integrations/sub2api/.source/backend/internal/handler/payment_handler.go', 'src/lib/billing.server.ts', REASSESSMENT],
      blocker: 'A durable payment-order service and strict unmounted owner-scoped HTTP boundary now prove authenticated webhook replay and one fulfilled order to one credit grant. No real payment-provider adapter, checkout redirect, production webhook verification or default-runtime activation exists.',
      acceptance_required: ['test-mode order lifecycle', 'duplicate webhook idempotency', 'one order to one grant'],
      notes: 'No payment provider call is performed by this manifest.',
    }),
    blocked({
      id: 'commerce.refund', area: 'commerce', title: 'Refund and dispute lifecycle',
      reference_interfaces: ['refund eligibility and fulfillment'], candidate_interfaces: ['/api/billing/refunds'],
      reusable_input_paths: ['integrations/sub2api/.source/backend/migrations/103_add_allow_user_refund.sql', 'src/lib/billing.server.ts', REASSESSMENT],
      blocker: 'The candidate lacks an isolated refund authority and replay-safe cash/credit/debt reconciliation.',
      acceptance_required: ['partial and full refund', 'duplicate event replay', 'insufficient-balance debt handling'],
      notes: 'A migration or UI setting alone is not refund equivalence.',
    }),
    blocked({
      id: 'commerce.auto_top_up', area: 'commerce', title: 'Automatic top-up',
      reference_interfaces: ['threshold and saved-payment-method automation'], candidate_interfaces: ['/api/billing/settings', '/api/billing/auto-top-up/attempt'],
      reusable_input_paths: ['src/lib/off-session-auto-top-up-config.server.ts', 'src/routes/api/billing/auto-top-up/attempt.ts', PLAN],
      blocker: 'Current default-off WheelRouter guard is not an isolated R scheduler and fulfillment proof.',
      acceptance_required: ['threshold concurrency', 'saved-card consent', 'one charge and one grant', 'failure recovery'],
      notes: 'Readiness configuration is not functional equivalence.',
    }),
    blocked({
      id: 'operations.recovery', area: 'operations', title: 'Operational recovery',
      reference_interfaces: ['durable jobs, reconciliation, backup and restore'], candidate_interfaces: ['operator recovery command and scheduler'],
      reusable_input_paths: ['src/lib/sub2api-managed-usage-recovery.server.ts', 'src/lib/managed-recovery-lock.server.ts', PLAN],
      blocker: 'An isolated operator runtime can idempotently settle or release Pending usage with attributed decisions and no provider replay. No scheduler, single-writer lease, crash/restart loop, credit-reservation reconciliation, backup/restore acceptance or default-runtime activation exists.',
      acceptance_required: ['single-writer recovery lock', 'no inference replay', 'backup restore in isolated storage'],
      notes: 'Managed native recovery remains an N-track capability.',
    }),
    blocked({
      id: 'operations.audit', area: 'operations', title: 'Operational and financial audit',
      reference_interfaces: ['owner-scoped audit and operator investigation'], candidate_interfaces: ['read-only audit export'],
      reusable_input_paths: ['integrations/sub2api/.source/backend/internal/handler/admin/audit_log_handler.go', 'src/lib/managed-reconciliation-audit.ts', PLAN],
      blocker: 'A separate opt-in PostgreSQL operator composition serves authenticated redacted pending-usage reads plus attributed idempotent settle/release decisions, with real HTTP and PostgreSQL acceptance and no provider replay. A complete immutable audit store, retention proof, production operator identity and default-runtime activation remain unresolved.',
      acceptance_required: ['immutable event attribution', 'role and tenant isolation', 'redacted read-only export'],
      notes: 'The managed reconciliation audit intentionally covers N-track pending usage only.',
    }),
    {
      id: 'integration.customer_connect', area: 'integration', title: 'Customer-facing Sub2API Connect',
      required: false, status: 'not_applicable',
      reference_interfaces: ['external account binding'], candidate_interfaces: [],
      reusable_input_paths: [PLAN, REASSESSMENT], verification_paths: [], blocker: null,
      acceptance_required: [],
      notes: 'The approved R target has one product identity and explicitly excludes customer Connect; the separate N fallback is preserved.',
    },
  ],
  side_effects: {
    accesses_network: false,
    accesses_database: false,
    calls_payment_provider: false,
    calls_inference_provider: false,
    mutates_state: false,
  },
}

export type IndependentCandidateEquivalenceValidation = {
  valid: boolean
  ready: boolean
  counts: Record<IndependentCandidateEquivalenceStatus, number>
  errors: string[]
  blockers: Array<{ id: string; reason: string }>
}

export function validateIndependentCandidateEquivalenceManifest(
  manifest: IndependentCandidateEquivalenceManifest,
): IndependentCandidateEquivalenceValidation {
  const errors: string[] = []
  const ids = new Set<string>()
  const counts = { implemented: 0, blocked: 0, not_applicable: 0 }

  for (const capability of manifest.capabilities) {
    if (ids.has(capability.id)) errors.push(`duplicate_capability:${capability.id}`)
    ids.add(capability.id)
    counts[capability.status] += 1
    if (capability.pinned_external_source_paths?.length &&
      (!capability.reusable_input_paths.includes(manifest.reference.source_lock) ||
        capability.pinned_external_source_paths.some(path =>
          !path.startsWith('integrations/sub2api/.source/') || path.split('/').includes('..'),
        ))) {
      errors.push(`external_source_not_pinned:${capability.id}`)
    }
    if (capability.required && capability.status === 'not_applicable') {
      errors.push(`required_capability_not_applicable:${capability.id}`)
    }
    if (capability.status === 'implemented' && capability.verification_paths.length === 0) {
      errors.push(`implemented_without_verification:${capability.id}`)
    }
    if (capability.status === 'blocked' && !capability.blocker?.trim()) {
      errors.push(`blocked_without_reason:${capability.id}`)
    }
    if (capability.status === 'not_applicable' && capability.required) {
      errors.push(`not_applicable_marked_required:${capability.id}`)
    }
  }

  for (const id of INDEPENDENT_CANDIDATE_REQUIRED_CAPABILITIES) {
    if (!ids.has(id)) errors.push(`missing_required_capability:${id}`)
  }

  const blockers = manifest.capabilities
    .filter((item) => item.required && item.status !== 'implemented')
    .map((item) => ({ id: item.id, reason: item.blocker ?? 'not_implemented' }))

  return { valid: errors.length === 0, ready: errors.length === 0 && blockers.length === 0, counts, errors, blockers }
}
