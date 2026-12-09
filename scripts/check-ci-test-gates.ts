import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

// Source guard for this repository's workflow layout; not a remote CI run or
// a general YAML parser. No external account, network or deployment is used.
export function checkCiTestGates(ci: string, contracts: string, packageScripts: Record<string, string>): number {
  let checks = 0
  function check(value: boolean, message: string) {
    assert.ok(value, message)
    checks++
  }
  function step(name: string) {
    const marker = `      - name: ${name}\n`
    const start = ci.indexOf(marker)
    assert.ok(start >= 0, `Missing CI step: ${name}`)
    const next = ci.indexOf('\n      - name:', start + marker.length)
    const nextJob = ci.slice(start).search(/\n  [a-zA-Z][\w-]*:\n/)
    const end = Math.min(next < 0 ? ci.length : next, nextJob < 0 ? ci.length : start + nextJob)
    return ci.slice(start, end)
  }
  function before(first: string, second: string) {
    step(first)
    step(second)
    return ci.indexOf(`      - name: ${first}\n`) < ci.indexOf(`      - name: ${second}\n`)
  }
  function blocking(name: string, command: string) {
    const block = step(name)
    return block.includes(`run: ${command}\n`) && !/^\s+(?:if|continue-on-error):/m.test(block)
  }
  check(!/continue-on-error:\s*(?:true|\$\{\{)/.test(ci), 'Required CI jobs/steps must not tolerate errors')
  check(before('Apply migrations to CI PostgreSQL', 'Run unit tests'), 'Migrate before tests clone public invitation tables')
  check(step('Run unit tests').includes('WORKSPACE_INVITATION_TEST_DATABASE_URL: postgresql://postgres:postgres@127.0.0.1:5432/wheelrouter'), 'Invitation PostgreSQL tests must be explicitly enabled on the migrated service')
  check(blocking('Run unit tests', 'pnpm test'), 'Full unit/integration test run must block')
  check(blocking('Verify workspace role schema migration and rollback', 'node scripts/check-workspace-role-schema-migration.mjs'), 'Role schema migration, preserved rows and rollback acceptance must block')
  check(blocking('Typecheck application and scripts', 'pnpm typecheck:all'), 'App and script type errors must block')
  check(blocking('Build', 'pnpm build') && before('Build', 'Smoke production server against CI PostgreSQL'), 'Build Node artifacts before production smoke')
  check(blocking('Smoke production server against CI PostgreSQL', 'pnpm production-server:smoke'), 'Production smoke must block')
  check(blocking('Smoke cookie-only Chat against controlled provider', 'pnpm runtime-smokes:first-success-controlled-provider'), 'Controlled provider smoke must block')
  check(blocking('Build Cloudflare Worker', 'pnpm build:cloudflare'), 'Worker compilation must block')
  check(blocking('Validate Cloudflare Worker package without deploying', 'pnpm cloudflare:dry-run') && before('Build Cloudflare Worker', 'Validate Cloudflare Worker package without deploying'), 'Package the compiled Worker with dry-run only')
  check(blocking('Enforce compressed Worker code budget', 'node --import tsx scripts/check-cloudflare-worker-size.ts'), 'Compressed Worker packaging budget must block CI')
  check(blocking('Check deterministic compatibility contracts', 'pnpm contracts:check') && before('Validate Cloudflare Worker package without deploying', 'Check deterministic compatibility contracts'), 'Complete contracts must block after both builds')
  check(blocking('Verify Node artifacts remain intact after Worker build', 'pnpm production-build-artifacts:check') && before('Validate Cloudflare Worker package without deploying', 'Verify Node artifacts remain intact after Worker build'), 'Preserve both Node and Worker artifact validation')
  check(packageScripts['openapi:compare:openrouter'] === 'tsx scripts/compare-openrouter-openapi.ts' && packageScripts['automation:operator-execution-archive'] === 'tsx scripts/check-automation-execution-archive.ts', 'Retain the dedicated live parity and execution archive audit commands')
  check(contracts.includes('readiness/audit commands, not deterministic source contracts') && contracts.includes('available as dedicated package scripts'), 'Document the operational audit boundary without claiming pending evidence is complete')
  check(!ci.includes('  hosted-smoke:'), 'Source CI must not assert that an undeployed source commit is live; CD owns hosted verification')
  check(!/\brun:\s*(?:pnpm|npm run)\s+(?:deploy|release:deploy|release-deploy)\b/.test(ci) && !/\brun:.*wrangler\s+deploy(?!.*--dry-run)/.test(ci), 'This CI workflow verifies but does not deploy')
  return checks
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const packageJson: { scripts: Record<string, string> } = JSON.parse(readFileSync('package.json', 'utf8'))
  const checks = checkCiTestGates(
    readFileSync('.github/workflows/ci.yml', 'utf8'),
    readFileSync('scripts/check-contracts.ts', 'utf8'),
    packageJson.scripts,
  )
  console.log(`CI test gates source check passed: ${checks}/${checks}`)
}
