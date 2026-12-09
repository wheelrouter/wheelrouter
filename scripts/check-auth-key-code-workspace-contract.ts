import { containsSourceFragment } from './lib/source-contract'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'

const failures: Array<string> = []
const jsonArtifactPath =
  '.artifacts/automation/openrouter-auth-key-code-workspace-contract.json'
const markdownArtifactPath =
  '.artifacts/automation/openrouter-auth-key-code-workspace-contract.md'

const openapi = read('src/lib/openapi-contract.server.ts')
const server = read('src/lib/api-keys.server.ts')
const schema = read('src/db/schema.ts')
const rootRoute = read('src/routes/auth/keys/code.ts')
const apiRoute = read('src/routes/api/v1/auth/keys/code.ts')
const openapiTest = read('src/lib/openapi-contract.server.test.ts')
const compare = read('scripts/compare-openrouter-openapi.ts')
const migration = read('drizzle/0058_api_key_auth_code_workspace_id.sql')
const migrationTs = read('scripts/apply-sql-migrations.ts')
const migrationMjs = read('scripts/apply-sql-migrations.mjs')

requireIncludes(openapi, [
  '"post /auth/keys/code": [200, 400, 401, 403, 409, 500]',
])
requireIncludes(section(openapi, '"/api/v1/auth/keys/code": {', '"/api/v1/auth/keys": {'), [
  'workspace_id: {',
  'Workspace id to associate with the API key created after code exchange.',
  'example: "workspace_abc123"',
])
requireIncludes(section(openapi, 'const openRouterAuthKeyCodeRequestSchema = {', 'const byokCredentialSchema = {'), [
  'http is accepted only for loopback development hosts',
  'localhost, 127.0.0.1, and ::1',
  'workspace_id: {',
  'Workspace id to associate with the API key created after code exchange.',
  'enum: ["S256", "plain"]',
  'example: "S256"',
  'http://localhost:3000/auth/callback',
  'workspace_id: "workspace_abc123"',
])

requireIncludes(server, [
  'workspace_id?: unknown',
  "url.protocol === 'https:'",
  "url.protocol === 'http:' && isLoopbackCallbackHost(url.hostname)",
  'function isLoopbackCallbackHost(hostname: string)',
  "hostname === 'localhost'",
  "hostname === '127.0.0.1'",
  "hostname === '[::1]'",
  "hostname === '::1'",
  "return input === 'plain' ? 'plain' : 'S256'",
  'createHash',
  "'invalid_code_verifier'",
  'workspaceId: apiKeyAuthCode.workspaceId',
  'workspaceId: authCode.workspaceId ?? undefined',
  'workspaceId: created.workspaceId',
])
requireIncludes(schema, [
  'workspaceId: text("workspace_id")',
  'index("api_key_auth_code_workspace_id_idx").on(table.workspaceId)',
])
if (!/readOptionalNonEmptyString\(\s*input\.workspace_id,\s*120,?\s*\)/.test(server)) {
  failures.push('workspace_id must retain its 120-character auth-code validation')
}
requireIncludes(rootRoute, [
  'workspace_id?: unknown',
  'error instanceof Response && error.status === 404',
  "'workspace_not_found'",
  "'invalid_request_error'",
])
requireIncludes(apiRoute, [
  'workspace_id?: unknown',
  'error instanceof Response && error.status === 404',
  "'workspace_not_found'",
  "'invalid_request_error'",
])
requireIncludes(openapiTest, ['"workspace_id",'])
requireIncludes(compare, ['"workspace_id",'])
requireIncludes(migration, [
  'ALTER TABLE "api_key_auth_code" ADD COLUMN IF NOT EXISTS "workspace_id" text;',
  'CREATE INDEX IF NOT EXISTS "api_key_auth_code_workspace_id_idx"',
])
requireIncludes(migrationTs, ['0058_api_key_auth_code_workspace_id.sql'])
requireIncludes(migrationMjs, ['0058_api_key_auth_code_workspace_id.sql'])

if (failures.length > 0) {
  writeArtifacts('failed')
  console.error('Auth key code workspace contract failed:')
  for (const failure of failures) {
    console.error(`- ${failure}`)
  }
  process.exit(1)
}

writeArtifacts('passed')
console.log('Auth key code workspace contract passed.')

function read(path: string) {
  if (!existsSync(path)) {
    failures.push(`${path} is missing`)
    return ''
  }

  return readFileSync(path, 'utf8')
}

function requireIncludes(contents: string, needles: Array<string>) {
  for (const needle of needles) {
    if (!containsSourceFragment(contents, needle)) {
      failures.push(`missing ${JSON.stringify(needle)}`)
    }
  }
}

function section(contents: string, startNeedle: string, endNeedle: string) {
  const start = contents.indexOf(startNeedle)
  if (start === -1) {
    failures.push(`missing section start ${JSON.stringify(startNeedle)}`)
    return ''
  }

  const end = contents.indexOf(endNeedle, start + startNeedle.length)
  if (end === -1) {
    failures.push(`missing section end ${JSON.stringify(endNeedle)}`)
    return contents.slice(start)
  }

  return contents.slice(start, end)
}

function writeArtifacts(status: 'failed' | 'passed') {
  const artifact = {
    artifact_paths: {
      json: jsonArtifactPath,
      markdown: markdownArtifactPath,
    },
    checked_at: new Date().toISOString(),
    failures,
    object: 'auth_key_code_workspace_contract',
    openrouter_reference: {
      facts: [
        'OAuth apps create user-controlled API keys after a code exchange.',
        'PKCE code_challenge/code_verifier fields are part of the exchange contract; S256 is the default challenge method and plain is accepted for compatibility.',
        'Loopback http callback URLs are accepted for local development on localhost, 127.0.0.1, and ::1.',
        'Created API keys are scoped to the selected workspace when workspace_id is provided.',
      ],
      recovery_matrix: [
        {
          code: 'missing_code',
          status: 400,
          user_action: 'Retry the exchange with the authorization code returned to the callback URL.',
        },
        {
          code: 'invalid_code_verifier',
          status: 404,
          user_action: 'Regenerate the PKCE verifier/challenge pair and restart the OAuth flow.',
        },
        {
          code: 'invalid_or_expired_code',
          status: 404,
          user_action: 'Request a fresh authorization code; codes are one-time use.',
        },
        {
          code: 'workspace_not_found',
          status: 404,
          user_action: 'Choose an existing workspace before requesting the key authorization code.',
        },
      ],
      surface: 'OpenRouter OAuth/API Keys',
      url: 'https://openrouter.ai/docs/use-cases/oauth-pkce',
    },
    status,
    summary: {
      failure_count: failures.length,
      root_alias: '/auth/keys/code',
      stable_api_path: '/api/v1/auth/keys/code',
      workspace_scoped_key_exchange: status === 'passed',
    },
  }

  writeText(jsonArtifactPath, `${JSON.stringify(artifact, null, 2)}\n`)
  writeText(markdownArtifactPath, renderMarkdown(artifact))
}

function writeText(path: string, contents: string) {
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, contents)
}

function renderMarkdown(artifact: {
  openrouter_reference: {
    facts: Array<string>
    recovery_matrix: Array<{ code: string; status: number; user_action: string }>
    url: string
  }
  status: 'failed' | 'passed'
  summary: {
    failure_count: number
    root_alias: string
    stable_api_path: string
    workspace_scoped_key_exchange: boolean
  }
}) {
  return [
    '# Auth Key Code Workspace Contract',
    '',
    `- Status: ${artifact.status}`,
    `- Workspace-scoped key exchange: ${artifact.summary.workspace_scoped_key_exchange}`,
    `- Root alias: ${artifact.summary.root_alias}`,
    `- Stable API path: ${artifact.summary.stable_api_path}`,
    `- OpenRouter reference: ${artifact.openrouter_reference.url}`,
    '',
    ...artifact.openrouter_reference.facts.map((fact) => `- ${fact}`),
    '',
    '| Error | Status | User action |',
    '| --- | ---: | --- |',
    ...artifact.openrouter_reference.recovery_matrix.map(
      (row) => `| ${row.code} | ${row.status} | ${row.user_action} |`,
    ),
    '',
  ].join('\n')
}
