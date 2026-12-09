import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

// A source guard for the checked-in layout, not a remote CI result.
export function checkPublicCi(ci: string): void {
  assert.ok(ci.includes('permissions:\n  contents: read\n'), 'CI must use read-only permissions')
  assert.ok(ci.includes('pull_request:') && ci.includes('push:'), 'CI must verify source changes')
  assert.ok(!/continue-on-error:|secrets\.|workflow_run:|pull_request_target:|environment:/.test(ci),
    'Public CI cannot tolerate failures or use production privileges')
  assert.ok(!/production-preflight|revalidate-production-evidence|smoke:hosted|wrangler deploy(?![^\n]*--dry-run)/.test(ci),
    'Public CI must not contact or publish a hosted deployment')
  assert.ok(ci.includes('ENABLE_PRODUCTION_OPERATIONS: "false"') &&
    ci.includes('CLOUDFLARE_LOAD_DEV_VARS_FROM_DOT_ENV: "false"') &&
    ci.includes('WRANGLER_SEND_METRICS: "false"'), 'Disable optional cloud operations and credential discovery')
  const required = [
    ['Validate CI test gates', 'node --import tsx scripts/ci/check-public-ci.ts'],
    ['Apply migrations to CI PostgreSQL', 'node scripts/apply-sql-migrations.mjs'],
    ['Run unit tests', 'pnpm test'],
    ['Typecheck application and scripts', 'pnpm typecheck:all'],
    ['Build', 'pnpm build'],
    ['Smoke production server against CI PostgreSQL', 'pnpm production-server:smoke'],
    ['Smoke cookie-only Chat against controlled provider', 'pnpm runtime-smokes:first-success-controlled-provider'],
    ['Verify workspace role schema migration and rollback', 'node scripts/check-workspace-role-schema-migration.mjs'],
    ['Build Cloudflare Worker', 'pnpm build:cloudflare'],
    ['Validate Cloudflare Worker package without deploying', 'pnpm cloudflare:dry-run'],
    ['Enforce compressed Worker code budget', 'node --import tsx scripts/check-cloudflare-worker-size.ts'],
    ['Verify Node artifacts remain intact after Worker build', 'pnpm production-build-artifacts:check'],
    ['Check deterministic compatibility contracts', 'node --import tsx scripts/ci/check-source-contracts.ts'],
  ] as const
  for (const [name, command] of required) {
    const marker = `      - name: ${name}\n`
    const start = ci.indexOf(marker)
    assert.ok(start >= 0, `Missing blocking step: ${name}`)
    const next = ci.indexOf('\n      - name:', start + marker.length)
    const block = ci.slice(start, next < 0 ? undefined : next)
    assert.ok(block.includes(`run: ${command}\n`) && !/^\s+(?:if|continue-on-error):/m.test(block),
      `Required step must block: ${name}`)
  }
  for (const [first, second] of [
    ['Apply migrations to CI PostgreSQL', 'Run unit tests'],
    ['Build', 'Smoke production server against CI PostgreSQL'],
    ['Build Cloudflare Worker', 'Validate Cloudflare Worker package without deploying'],
    ['Validate Cloudflare Worker package without deploying', 'Verify Node artifacts remain intact after Worker build'],
    ['Verify Node artifacts remain intact after Worker build', 'Check deterministic compatibility contracts'],
  ]) {
    assert.ok(ci.indexOf(`- name: ${first}\n`) < ci.indexOf(`- name: ${second}\n`),
      `Required ordering: ${first} before ${second}`)
  }
  assert.ok(ci.includes('WORKSPACE_INVITATION_TEST_DATABASE_URL: postgresql://postgres:postgres@127.0.0.1:5432/wheelrouter'),
    'Enable invitation integration tests against the migrated ephemeral database')
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  checkPublicCi(readFileSync('.github/workflows/ci.yml', 'utf8'))
  assert.deepEqual(readdirSync('.github/workflows').sort(), ['ci.yml'],
    'Only source CI is enabled by default; hosted workflows require separate manual setup')
  console.log('Public CI source gates passed')
}
