import { existsSync, readFileSync } from 'node:fs'

type Check = {
  name: string
  passed: boolean
}

const runner = readFileSync('scripts/run-package-script.mjs', 'utf8')
const runnerTest = readFileSync('src/lib/run-package-script.test.ts', 'utf8')
const runnerProbe = readFileSync('scripts/package-script-runner-probe.ts', 'utf8')
const packageJson = readFileSync('package.json', 'utf8')
const packageScripts = (JSON.parse(packageJson) as {
  scripts?: Record<string, string>
}).scripts ?? {}
const pnpmWorkspace = readFileSync('pnpm-workspace.yaml', 'utf8')
const ciWorkflow = readFileSync('.github/workflows/ci.yml', 'utf8')
const readme = readFileSync('README.md', 'utf8')
const releaseDeploy = readFileSync('scripts/release-deploy.sh', 'utf8')
const checks: Array<Check> = []

record('package_exposes_scripts_run_entrypoint', includesAll(packageJson, [
  '"packageManager": "pnpm@11.7.0"',
  '"node": ">=22.19.0"',
  '"scripts:run": "node scripts/run-package-script.mjs"',
  '"package-script-runner:check": "tsx scripts/check-package-script-runner-contract.ts"',
  '"package-script-runner:test": "vitest run src/lib/run-package-script.test.ts"',
  '"package-script-runner:probe": "tsx scripts/package-script-runner-probe.ts"',
]))

record('production_prestart_uses_node_only_migration_runner',
  packageScripts.prestart === 'node scripts/apply-sql-migrations.mjs')

record('pnpm_injects_its_node_into_lifecycle_path',
  pnpmWorkspace.includes('scriptsPrependNodePath: true'))

record('repository_uses_one_canonical_lockfile',
  existsSync('pnpm-lock.yaml') &&
  !existsSync('package-lock.json') &&
  !existsSync('yarn.lock'))

record('ci_uses_declared_pnpm_toolchain', includesAll(ciWorkflow, [
  'uses: pnpm/action-setup@v6',
  'cache: pnpm',
  'run: pnpm install --frozen-lockfile',
  'run: pnpm test',
  'run: pnpm contracts:check',
  'run: pnpm build',
]))

record('readme_bootstraps_the_frozen_pnpm_lockfile', includesAll(readme, [
  'Use pnpm `11.7.0`',
  'pnpm install --frozen-lockfile',
  'node scripts/run-package-script.mjs <script>',
  'pnpm build',
  'pnpm contracts:check',
]))

record('runner_uses_current_node_for_node_tsx_and_vite', includesAll(runner, [
  'process.execPath',
  'node_modules/tsx/dist/cli.mjs',
  'node_modules/vite/bin/vite.js',
]))

record('runner_injects_codex_safe_path', includesAll(runner, [
  'const nodeBinDir = dirname(process.execPath)',
  'const packageBinDir = join(rootDir, "node_modules", ".bin")',
  'PATH:',
  '.join(delimiter)',
  '[...new Set(pathEntries)]',
]))

record('runner_guards_recursive_invocations', includesAll(`${runner}\n${runnerTest}`, [
  'AI_GATEWAY_PACKAGE_SCRIPT_STACK',
  'Recursive package script chain:',
  "rejects a recursive package script chain before spawning",
  "reports a recursive chain in a real subprocess",
]))

record('runner_has_real_subprocess_coverage', includesAll(runnerTest, [
  'spawnSync(process.execPath',
  "{ PATH: '' }",
  "'package-script-runner:probe'",
  "runs a pinned dependency with an empty system PATH",
]))

record('runner_recursion_probe_is_process_bounded', includesAll(runnerProbe, [
  'mode === "recurse"',
  'AI_GATEWAY_PACKAGE_SCRIPT_PROBE_DEPTH',
  '[runnerPath, "package-script-runner:probe", "--", "recurse"]',
  'timeout: 10_000',
  'process.exit(97)',
]))

record('runner_resolves_local_package_binaries', includesAll(runner, [
  'existsSync(localBinary)',
  'return { command: localBinary, args: binaryArgs }',
]))

record('runner_supports_sequential_scripts_and_extra_args', includesAll(runner, [
  'splitShellSequence(scriptCommand)',
  'parseRunnerArgs(args)',
  'inputArgs.indexOf("--")',
  'runnerArgs.length === 1 && runnerArgs[0] === "--list"',
  'lifecycleName === scriptName && index === commands.length - 1',
]))

record('runner_preserves_package_lifecycle_hooks', includesAll(
  `${runner}\n${runnerTest}`,
  [
    'getLifecycleScriptNames',
    '`pre${scriptName}`',
    '`post${scriptName}`',
    'npm_lifecycle_event: lifecycleName',
    'npm_lifecycle_script: scriptCommand',
    'options.env.npm_lifecycle_script',
    "keeps --list as a script argument after the separator",
    "stops before the main script when prestart fails",
    "stops before poststart when the main script fails",
    "keeps the real start migration ahead of the server process",
  ],
))

record('release_deploy_uses_the_same_runner_without_system_npm',
  includesAll(`${releaseDeploy}\n${readme}`, [
    'PACKAGE_SCRIPT_LIST="$(node scripts/run-package-script.mjs --list)"',
    'node scripts/run-package-script.mjs release:check',
    'node scripts/run-package-script.mjs smoke:hosted-deployment',
    'Release deploy uses the same runner',
    'does not require a system `npm` binary',
  ]))

const failed = checks.filter((check) => !check.passed)

if (failed.length > 0) {
  console.error('Package script runner contract failed:')
  for (const check of failed) {
    console.error(`- ${check.name}`)
  }
  process.exit(1)
}

console.log('Package script runner contract passed.')

function includesAll(source: string, needles: Array<string>) {
  return needles.every((needle) => source.includes(needle))
}

function record(name: string, passed: boolean) {
  checks.push({ name, passed })
}
