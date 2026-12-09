import { readFileSync } from 'node:fs'

const docs = readFileSync('src/routes/docs.tsx', 'utf8')
const lifecycle = readFileSync('src/lib/api-key-lifecycle.ts', 'utf8')
const authentication = readFileSync('src/lib/openai-compatible.ts', 'utf8')
const management = readFileSync(
  'src/lib/api-key-management-api.server.ts',
  'utf8',
)
const storage = readFileSync('src/lib/api-keys.server.ts', 'utf8')
const failures: Array<string> = []

requireIncludes(docs, [
  'data-docs-api-key-lifecycle="true"',
  'id="api-key-lifecycle"',
  'API key lifecycle and recovery',
  '<strong>active</strong>',
  '<strong>disabled</strong>',
  '<strong>expired</strong>',
  '<strong>revoked</strong>',
  'Re-enabling only clears the disabled state and does not restore an expired credential',
  'permanent and not returned by key list or item APIs',
  'PATCH /v1/keys/',
  'AI_GATEWAY_BASE_URL',
  'AI_GATEWAY_MANAGEMENT_API_KEY',
  '/keys/{keyId}',
  'Never put plaintext keys or Authorization headers in logs, URLs, or tickets.',
])

for (const code of [
  'missing_api_key',
  'invalid_api_key',
  'expired_api_key',
  'disabled_api_key',
  'management_permission_required',
  'key_not_found',
  'cannot_revoke_current_key',
]) {
  requireIncludes(docs, [code])
}

requireIncludes(lifecycle, [
  '"active" | "disabled" | "expired"',
  'if (key.disabledAt)',
  'new Date(key.expiresAt).getTime() <= now',
])
requireIncludes(authentication, [
  "'missing_api_key'",
  "'invalid_api_key'",
  "'disabled_api_key'",
  "'expired_api_key'",
])
requireIncludes(management, [
  "'management_permission_required'",
  "'key_not_found'",
  "'cannot_revoke_current_key'",
  "action: body.disabled ? 'disable' : 'enable'",
])
requireIncludes(storage, [
  '.set({ revokedAt: new Date() })',
  '.set({ disabledAt: disabled ? new Date() : null })',
  'isNull(apiKey.revokedAt)',
])

if (docs.includes('revoked_api_key')) {
  failures.push(
    'docs must not invent revoked_api_key; revoked credentials return invalid_api_key',
  )
}

if (failures.length > 0) {
  console.error('API key lifecycle docs contract failed:')
  for (const failure of failures) console.error(`- ${failure}`)
  process.exit(1)
}

console.log('API key lifecycle docs contract passed.')

function requireIncludes(contents: string, needles: Array<string>) {
  for (const needle of needles) {
    if (!contents.includes(needle)) {
      failures.push(`missing ${JSON.stringify(needle)}`)
    }
  }
}
