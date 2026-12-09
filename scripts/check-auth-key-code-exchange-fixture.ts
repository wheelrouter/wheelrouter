import { deleteFixtureUsers } from "./lib/delete-fixture-users";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'

import { eq } from 'drizzle-orm'

loadLocalEnvDefaults(['.env.local', '.env'])

const { db } = await import('#/db')
const {
  apiKey,
  apiKeyAuditEvent,
  apiKeyAuthCode,
  user,
  workspace,
  workspaceMember,
} = await import('#/db/schema')
const { exchangeApiKeyAuthCode } = await import('#/lib/api-keys.server')

type Assertion = {
  name: string
  passed: boolean
  value?: unknown
}

const args = new Set(process.argv.slice(2))
const emitJson = args.has('--json')
const checkedAt = new Date().toISOString()
const jsonArtifactPath =
  '.artifacts/automation/openrouter-auth-key-code-exchange-fixture.json'
const markdownArtifactPath =
  '.artifacts/automation/openrouter-auth-key-code-exchange-fixture.md'
const csvArtifactPath =
  '.artifacts/automation/openrouter-auth-key-code-exchange-fixture.csv'

const fixture = {
  authCode: 'agw_code_fixture_exchange',
  authCodeId: 'akc_fixture_exchange',
  callbackUrl: 'http://localhost:3000/auth/callback',
  email: 'auth-code-exchange-fixture@example.com',
  userId: 'usr_auth_code_exchange_fixture',
  workspaceId: 'ws_auth_code_exchange_fixture',
  workspaceMemberId: 'wsm_auth_code_exchange_fixture',
  workspaceSlug: 'auth-code-exchange-fixture',
}
const assertions: Array<Assertion> = []
let createdApiKeyId: string | null = null

await cleanupFixture()

try {
  await seedFixture()

  const [storedCodeBeforeExchange] = await db
    .select({
      callbackUrl: apiKeyAuthCode.callbackUrl,
      usedAt: apiKeyAuthCode.usedAt,
      workspaceId: apiKeyAuthCode.workspaceId,
    })
    .from(apiKeyAuthCode)
    .where(eq(apiKeyAuthCode.id, fixture.authCodeId))
    .limit(1)

  record('fixture_auth_code_stores_loopback_callback_and_workspace', Boolean(
    storedCodeBeforeExchange &&
      storedCodeBeforeExchange.callbackUrl === fixture.callbackUrl &&
      storedCodeBeforeExchange.usedAt === null &&
      storedCodeBeforeExchange.workspaceId === fixture.workspaceId,
  ), storedCodeBeforeExchange)

  const exchanged = await exchangeApiKeyAuthCode({ code: fixture.authCode })

  if (!('error' in exchanged)) {
    createdApiKeyId = exchanged.id
  }

  record('exchange_returns_gateway_plaintext_key', Boolean(
    !('error' in exchanged) &&
      exchanged.plaintextKey.startsWith('sk-agw_') &&
      exchanged.userId === fixture.userId,
  ), redactExchange(exchanged))

  record('exchange_preserves_workspace_scope_and_limits', Boolean(
    !('error' in exchanged) &&
      exchanged.workspaceId === fixture.workspaceId &&
      exchanged.monthlyBudgetMicroUsd === 2_500_000 &&
      exchanged.requestsPerMinute === 42 &&
      exchanged.includeByokUsageInLimits === true,
  ), redactExchange(exchanged))

  const [storedKey] = createdApiKeyId
    ? await db
        .select({
          allowedModels: apiKey.allowedModels,
          canManageKeys: apiKey.canManageKeys,
          id: apiKey.id,
          keyLast4: apiKey.keyLast4,
          keyPrefix: apiKey.keyPrefix,
          monthlyBudgetMicroUsd: apiKey.monthlyBudgetMicroUsd,
          requestsPerMinute: apiKey.requestsPerMinute,
          userId: apiKey.userId,
          workspaceId: apiKey.workspaceId,
        })
        .from(apiKey)
        .where(eq(apiKey.id, createdApiKeyId))
        .limit(1)
    : []

  record('database_api_key_row_matches_exchange_result', Boolean(
    storedKey &&
      storedKey.userId === fixture.userId &&
      storedKey.workspaceId === fixture.workspaceId &&
      storedKey.canManageKeys === false &&
      storedKey.allowedModels === 'openai/gpt-4o' &&
      storedKey.keyPrefix.startsWith('sk-agw_'),
  ), storedKey)

  const [storedCodeAfterExchange] = await db
    .select({
      id: apiKeyAuthCode.id,
      usedAt: apiKeyAuthCode.usedAt,
    })
    .from(apiKeyAuthCode)
    .where(eq(apiKeyAuthCode.id, fixture.authCodeId))
    .limit(1)

  record('auth_code_is_marked_single_use_after_exchange', Boolean(
    storedCodeAfterExchange?.usedAt instanceof Date,
  ), storedCodeAfterExchange)

  const replay = await exchangeApiKeyAuthCode({ code: fixture.authCode })
  record('auth_code_replay_is_rejected', Boolean(
    'error' in replay && replay.error === 'invalid_or_expired_code',
  ), replay)

  const [auditEvent] = createdApiKeyId
    ? await db
        .select({
          action: apiKeyAuditEvent.action,
          metadata: apiKeyAuditEvent.metadata,
          targetApiKeyId: apiKeyAuditEvent.targetApiKeyId,
          userId: apiKeyAuditEvent.userId,
        })
        .from(apiKeyAuditEvent)
        .where(eq(apiKeyAuditEvent.targetApiKeyId, createdApiKeyId))
        .limit(1)
    : []
  const auditMetadata = parseJsonObject(auditEvent?.metadata)

  record('audit_event_records_exchange_workspace_and_limits', Boolean(
    auditEvent &&
      auditEvent.action === 'auth_code_exchange' &&
      auditEvent.userId === fixture.userId &&
      auditMetadata?.workspaceId === fixture.workspaceId &&
      auditMetadata.monthlyBudgetMicroUsd === 2_500_000 &&
      auditMetadata.requestsPerMinute === 42,
  ), {
    audit_event: auditEvent,
    audit_metadata: auditMetadata,
  })
} finally {
  await cleanupFixture()
}

const failedAssertions = assertions.filter((assertion) => !assertion.passed)
const artifact = {
  artifact_paths: {
    csv: csvArtifactPath,
    json: jsonArtifactPath,
    markdown: markdownArtifactPath,
  },
  assertions,
  checked_at: checkedAt,
  fixture: {
    callback_url: fixture.callbackUrl,
    code_id: fixture.authCodeId,
    user_id: fixture.userId,
    workspace_id: fixture.workspaceId,
    workspace_slug: fixture.workspaceSlug,
  },
  object: 'auth_key_code_exchange_fixture',
  openrouter_reference: {
    surface: 'API Keys / Authentication',
    expected_operation:
      'Connected apps exchange a short-lived code for a Bearer gateway API key scoped to the selected workspace.',
  },
  status: failedAssertions.length === 0 ? 'passed' : 'failed',
  summary: {
    failed_assertions: failedAssertions.length,
    passed_assertions: assertions.length - failedAssertions.length,
    total_assertions: assertions.length,
  },
}

writeJson(jsonArtifactPath, artifact)
writeText(markdownArtifactPath, renderMarkdown(artifact))
writeText(csvArtifactPath, renderCsv(assertions))

if (emitJson) {
  process.stdout.write(`${JSON.stringify(artifact, null, 2)}\n`)
} else {
  process.stdout.write(
    `auth-key-code-exchange fixture ${artifact.status}: ${artifact.summary.passed_assertions}/${artifact.summary.total_assertions} assertions passed\n`,
  )
}

if (failedAssertions.length > 0) {
  process.exitCode = 1
}

async function seedFixture() {
  const now = new Date()
  await db.insert(user).values({
    createdAt: now,
    email: fixture.email,
    emailVerified: true,
    id: fixture.userId,
    image: null,
    name: 'Auth Code Exchange Fixture',
    updatedAt: now,
  })
  await db.insert(workspace).values({
    createdAt: now,
    createdBy: fixture.userId,
    id: fixture.workspaceId,
    name: 'Auth Code Exchange Fixture',
    slug: fixture.workspaceSlug,
    updatedAt: now,
    userId: fixture.userId,
  })
  await db.insert(workspaceMember).values({
    createdAt: now,
    id: fixture.workspaceMemberId,
    role: 'owner',
    userId: fixture.userId,
    workspaceId: fixture.workspaceId,
  })
  await db.insert(apiKeyAuthCode).values({
    allowedModels: 'openai/gpt-4o',
    budgetResetInterval: 'monthly',
    callbackUrl: fixture.callbackUrl,
    code: fixture.authCode,
    codeChallenge: null,
    codeChallengeMethod: null,
    expiresAt: new Date(Date.now() + 10 * 60_000),
    id: fixture.authCodeId,
    includeByokUsageInLimits: true,
    monthlyBudgetMicroUsd: 2_500_000,
    name: 'Connected app fixture key',
    requestsPerMinute: 42,
    userId: fixture.userId,
    workspaceId: fixture.workspaceId,
  })
}

async function cleanupFixture() {
  await deleteFixtureUsers([fixture.userId])
}

function record(name: string, passed: boolean, value?: unknown) {
  assertions.push({ name, passed, value })
}

function redactExchange(value: Awaited<ReturnType<typeof exchangeApiKeyAuthCode>>) {
  if ('error' in value) {
    return value
  }

  return {
    ...value,
    plaintextKey: `${value.plaintextKey.slice(0, 12)}...${value.plaintextKey.slice(-4)}`,
  }
}

function parseJsonObject(value: string | null | undefined) {
  if (!value) return null

  try {
    const parsed = JSON.parse(value) as unknown
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : null
  } catch {
    return null
  }
}

function writeJson(path: string, value: unknown) {
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`)
}

function writeText(path: string, value: string) {
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, value.endsWith('\n') ? value : `${value}\n`)
}

function renderMarkdown(value: typeof artifact) {
  return [
    '# Auth Key Code Exchange Fixture',
    '',
    `- Status: ${value.status}`,
    `- Checked at: ${value.checked_at}`,
    `- Assertions: ${value.summary.passed_assertions}/${value.summary.total_assertions}`,
    `- Workspace: \`${value.fixture.workspace_id}\``,
    '',
    '| Assertion | Passed |',
    '| --- | --- |',
    ...value.assertions.map((assertion) => `| ${assertion.name} | ${assertion.passed ? 'yes' : 'no'} |`),
    '',
  ].join('\n')
}

function renderCsv(value: Array<Assertion>) {
  return [
    'assertion,passed',
    ...value.map((assertion) => `${csv(assertion.name)},${assertion.passed}`),
    '',
  ].join('\n')
}

function csv(value: string) {
  return `"${value.replaceAll('"', '""')}"`
}

function loadLocalEnvDefaults(files: Array<string>) {
  for (const file of files) {
    if (!existsSync(file)) {
      continue
    }

    const source = readFileSync(file, 'utf8')

    for (const line of source.split(/\r?\n/)) {
      const trimmed = line.trim()

      if (!trimmed || trimmed.startsWith('#') || !trimmed.includes('=')) {
        continue
      }

      const [key, ...valueParts] = trimmed.split('=')
      const name = key.trim()

      if (!name || process.env[name] !== undefined) {
        continue
      }

      process.env[name] = unquoteEnvValue(valueParts.join('=').trim())
    }
  }
}

function unquoteEnvValue(value: string) {
  if (
    (value.startsWith('"') && value.endsWith('"')) ||
    (value.startsWith("'") && value.endsWith("'"))
  ) {
    return value.slice(1, -1)
  }

  return value
}
