import { readFileSync } from 'node:fs'

type Check = {
  name: string
  passed: boolean
}

const packageJson = readFileSync('package.json', 'utf8')
const packageScripts = (JSON.parse(packageJson) as {
  scripts?: Record<string, string>
}).scripts ?? {}
const runner = readFileSync('scripts/run-typecheck.mjs', 'utf8')
const checks: Array<Check> = []

record(
  'package_exposes_typecheck_entrypoints',
  packageScripts.typecheck ===
      'node scripts/run-typecheck.mjs --project tsconfig.json' &&
    packageScripts['typecheck:scripts'] ===
      'node scripts/run-typecheck.mjs --project tsconfig.scripts.json' &&
    packageScripts['typecheck:all'] ===
      'node scripts/run-typecheck.mjs --project tsconfig.json && node scripts/run-typecheck.mjs --project tsconfig.scripts.json' &&
    packageScripts['typecheck-runner:check'] ===
      'tsx scripts/check-typecheck-runner-contract.ts',
)

const appTsconfig = readFileSync('tsconfig.json', 'utf8')
const scriptsTsconfig = readFileSync('tsconfig.scripts.json', 'utf8')

record(
  'typecheck_projects_have_disjoint_owned_entrypoints',
  includesAll(appTsconfig, [
    '"src/**/*.ts"',
    '"src/**/*.tsx"',
    '"vite.config.ts"',
  ]) &&
    !appTsconfig.includes('"**/*.ts"') &&
    includesAll(scriptsTsconfig, [
      '"extends": "./tsconfig.json"',
      '"scripts/**/*.ts"',
    ]),
)

record(
  'runner_uses_current_node_and_local_typescript',
  includesAll(runner, [
    'process.execPath',
    'node_modules", "typescript", "bin", "tsc',
    '`--max-old-space-size=${heapMb}`',
    '"--noEmit"',
    '"--pretty"',
    '"false"',
  ]),
)

record(
  'runner_reports_progress_and_has_a_hard_timeout',
  includesAll(runner, [
    'TYPECHECK_TIMEOUT_MS',
    '600_000',
    'TYPECHECK_PROGRESS_MS',
    '[typecheck] still running',
    '[typecheck] timed out',
    'process.exitCode = 124',
  ]),
)

record(
  'runner_forwards_signals_and_escalates_cleanup',
  includesAll(runner, [
    '["SIGINT", "SIGTERM"]',
    'child.kill(signal)',
    'child.kill("SIGTERM")',
    'child.kill("SIGKILL")',
  ]),
)

record(
  'runner_preserves_tsc_arguments_and_exit_status',
  includesAll(runner, [
    '...process.argv.slice(2)',
    'child.on("close"',
    'process.exitCode = code ?? 1',
  ]),
)

record(
  'runner_prevents_overlapping_typechecks_and_cleans_its_lock',
  includesAll(runner, [
    'ai-gateway-typecheck.lock',
    'openSync(lockPath, "wx")',
    'another check is already running',
    'process.exit(75)',
    'isProcessRunning(owner.pid)',
    'process.on("exit", releaseLock)',
    'owner?.pid !== process.pid',
  ]),
)

const failed = checks.filter((check) => !check.passed)

if (failed.length > 0) {
  console.error('Typecheck runner contract failed:')
  for (const check of failed) {
    console.error(`- ${check.name}`)
  }
  process.exit(1)
}

console.log(`Typecheck runner contract passed: ${checks.length}/${checks.length}`)

function includesAll(source: string, needles: Array<string>) {
  return needles.every((needle) => source.includes(needle))
}

function record(name: string, passed: boolean) {
  checks.push({ name, passed })
}
