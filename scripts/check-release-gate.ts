import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { createProductionBuildEnvironment } from './lib/production-build-env'

const rootDir = fileURLToPath(new URL('..', import.meta.url))
const tsxCli = fileURLToPath(
  new URL('../node_modules/tsx/dist/cli.mjs', import.meta.url),
)

const skipContracts = process.env.RELEASE_GATE_SKIP_CONTRACTS === '1'
const skipBuild = process.env.RELEASE_GATE_SKIP_BUILD === '1'
const skipSmoke = process.env.RELEASE_GATE_SKIP_SMOKE === '1'
const skipTests = process.env.RELEASE_GATE_SKIP_TESTS === '1'
const skipTypecheck = process.env.RELEASE_GATE_SKIP_TYPECHECK === '1'
const hostedBaseUrl = process.env.RELEASE_GATE_BASE_URL

const checks: Array<ReleaseCheck> = [
  ...(!skipTypecheck
    ? [
        {
          args: ['--project', 'tsconfig.json'],
          label: 'Application TypeScript',
          script: 'scripts/run-typecheck.mjs',
        },
        {
          args: ['--project', 'tsconfig.scripts.json'],
          label: 'Scripts TypeScript',
          script: 'scripts/run-typecheck.mjs',
        },
      ]
    : []),
  {
    label: 'Structured data head safety',
    script: 'scripts/check-structured-data-head.ts',
  },
  {
    label: 'SQL migration runner coverage',
    script: 'scripts/check-sql-migration-runner.ts',
  },
  {
    label: 'Dashboard source regressions',
    script: 'scripts/check-dashboard-source.ts',
  },
  {
    label: 'Workspace invitation encryption key',
    script: 'scripts/check-workspace-invitation-encryption-key.ts',
  },
]

if (!skipContracts) {
  checks.push({
    label: 'OpenRouter compatibility contracts',
    script: 'scripts/check-contracts.ts',
  })
}

if (!skipTests) {
  checks.push({
    args: ['run'],
    label: 'Unit tests',
    script: 'node_modules/vitest/vitest.mjs',
  })
}

if (!skipBuild) {
  checks.push({
    label: 'Production build',
    script: 'node_modules/vite/bin/vite.js',
    args: ['build'],
    env: createProductionBuildEnvironment({}),
  })
}

if (!skipSmoke) {
  if (!skipBuild && !hostedBaseUrl) {
    checks.push({
      label: 'Production server smoke',
      script: 'scripts/smoke/production-server.ts',
      args: ['--json'],
    })
  }

  if (hostedBaseUrl) {
    checks.push({
      args: ['--json'],
      env: {
        SMOKE_BASE_URL: hostedBaseUrl,
      },
      label: 'Hosted deployment readiness',
      script: 'scripts/smoke/hosted-deployment.ts',
    })
    checks.push({
      env: {
        SMOKE_BASE_URL: hostedBaseUrl,
        SMOKE_DASHBOARD: '1',
      },
      label: 'Hosted smoke',
      script: 'scripts/smoke.ts',
    })
  }
}

const failures: Array<string> = []

for (const check of checks) {
  console.log(`\n> ${check.label}`)

  const commandArgs = check.script.endsWith('.ts')
    ? [tsxCli, check.script, ...(check.args ?? [])]
    : [check.script, ...(check.args ?? [])]
  const result = spawnSync(process.execPath, commandArgs, {
    cwd: rootDir,
    env: {
      ...process.env,
      ...check.env,
    },
    stdio: 'inherit',
  })

  if (result.status !== 0) {
    failures.push(check.label)
  }
}

if (failures.length > 0) {
  console.error('\nRelease gate failed:')

  for (const failure of failures) {
    console.error(`- ${failure}`)
  }

  process.exit(1)
}

console.log('\nRelease gate passed.')

type ReleaseCheck = {
  args?: Array<string>
  env?: NodeJS.ProcessEnv
  label: string
  script: string
}
