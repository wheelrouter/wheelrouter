import { existsSync, readFileSync } from 'node:fs'

const server = readFileSync('src/lib/chat-key.server.ts', 'utf8')
const apiKeys = readFileSync('src/lib/api-keys.server.ts', 'utf8')
const migration = readFileSync(
  'drizzle/0070_retire_legacy_chat_platform_keys.sql',
  'utf8',
)
const routeTree = readFileSync('src/routeTree.gen.ts', 'utf8')

const checks: Array<[string, boolean]> = [
  [
    'plaintext_route_removed',
    !existsSync('src/routes/api/chat/session-key.ts'),
  ],
  [
    'plaintext_client_hook_removed',
    !existsSync('src/lib/chat/use-session-chat-key.ts'),
  ],
  [
    'route_tree_has_no_plaintext_route',
    !routeTree.includes('/api/chat/session-key'),
  ],
  [
    'server_keeps_retired_name_for_rejection',
    /RETIRED_CHAT_PLATFORM_KEY_NAME\s*=\s*(["'])__chat_platform__\1/.test(
      server,
    ),
  ],
  [
    'server_no_longer_issues_plaintext_key',
    !server.includes('ensureChatPlatformKeyForCurrentUser') &&
      !server.includes('created.plaintextKey'),
  ],
  [
    'authentication_rejects_retired_key',
    apiKeys.includes('isRetiredChatPlatformKeyName(row.name)'),
  ],
  [
    'migration_revokes_active_retired_keys',
    migration.includes(`WHERE "name" = '__chat_platform__'`) &&
      migration.includes(`"revoked_at" IS NULL`) &&
      migration.includes(`SET "revoked_at" = NOW()`),
  ],
]

const failed = checks.filter(([, ok]) => !ok)
for (const [name, ok] of checks) console.log(`${ok ? 'PASS' : 'FAIL'} ${name}`)
if (failed.length) {
  console.error(`\n${failed.length} assertion(s) failed`)
  process.exit(1)
}
console.log('\nretired chat session-key contract OK')
