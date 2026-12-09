import { spawnSync } from 'node:child_process'
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { tmpdir } from 'node:os'

import { afterAll, describe, expect, it } from 'vitest'

const rootDir = resolve(import.meta.dirname, '../..')
const releaseDeployScript = resolve(rootDir, 'scripts/release-deploy.sh')
const isolatedGitDirectory = mkdtempSync(resolve(tmpdir(), 'release-preflight-git-'))
const isolatedGit = resolve(isolatedGitDirectory, 'git')
writeFileSync(isolatedGit, '#!/bin/sh\nprintf "isolated-preflight-branch\\n"\n')
chmodSync(isolatedGit, 0o700)
const registryNodeDirectory = mkdtempSync(resolve(tmpdir(), 'release-registry-node-'))
const registryNode = resolve(registryNodeDirectory, 'node')
writeFileSync(registryNode, `#!/bin/sh
if [ "$1" = "scripts/run-package-script.mjs" ] && [ "$2" = "--list" ]; then
  printf 'release:check command\\nsmoke:hosted-deployment command\\nsmoke:hosted command\\ncloudflare:dry-run command\\nproduction-release-base-url:check command\\n'
  awk 'BEGIN { for (i=0; i<60000; i++) print "synthetic-script-" i "\\tcommand-for-large-registry" }'
else
  exec '${process.execPath.replaceAll("'", "'\\''")}' "$@"
fi
`)
chmodSync(registryNode, 0o700)
afterAll(() => rmSync(isolatedGitDirectory, { recursive: true, force: true }))
afterAll(() => rmSync(registryNodeDirectory, { recursive: true, force: true }))

function runReleaseDeploy(args: string[], overrides: NodeJS.ProcessEnv = {}) {
  return spawnSync('/bin/bash', ['scripts/release-deploy.sh', ...args], {
    cwd: rootDir,
    encoding: 'utf8',
    env: {
      ...process.env,
      PATH: `${dirname(process.execPath)}:/usr/bin:/bin`,
      RELEASE_DEPLOY_BASE_URL: '',
      SLACK_WEBHOOK_URL: '',
      ...overrides,
    },
  })
}

describe('release deploy runtime preflight', () => {
  it.each([
    ['plain HTTP', 'http://gateway.example'],
    ['credentials', 'https://user:password@gateway.example'],
    ['query string', 'https://gateway.example?target=preview'],
    ['fragment', 'https://gateway.example#preview'],
    ['non-origin path', 'https://gateway.example/api'],
    ['localhost', 'https://localhost'],
    ['IP literal', 'https://203.0.113.10'],
    ['non-443 port', 'https://gateway.example:8443'],
  ])(
    'rejects a production base URL with %s before preflight or fetch',
    (_name, baseUrl) => {
      const result = runReleaseDeploy([
        '--dry-run',
        `--base-url=${baseUrl}`,
      ])
      const output = result.stdout + result.stderr

      expect(result.status).not.toBe(0)
      expect(output).toContain('base-url-invalid')
      expect(output).not.toContain('1/9 Preflight')
      expect(output).not.toContain('fetching origin')
    },
  )

  it('accepts a canonical HTTPS production origin before later preflight checks', () => {
    const result = runReleaseDeploy([
      '--dry-run',
      '--base-url=https://gateway.example',
    ], { PATH: `${isolatedGitDirectory}:${dirname(process.execPath)}:/usr/bin:/bin` })
    const output = result.stdout + result.stderr

    expect(output).not.toContain('base-url-invalid')
    expect(output).toContain('1/9 Preflight')
    expect(output).not.toContain('fetching origin')
  })

  it('rejects ordinary invocation before any release work without explicit production authorization', () => {
    const result = runReleaseDeploy([])
    const output = result.stdout + result.stderr

    expect(result.status).not.toBe(0)
    expect(output).toContain('--authorize-production-release')
    expect(output).not.toContain('1/9 Preflight')
    expect(output).not.toContain('fetching origin')
    expect(output).not.toContain('running full gate')
  })

  it('rejects an authorized release before preflight when production migrations were not confirmed', () => {
    const result = runReleaseDeploy(['--authorize-production-release'])
    const output = result.stdout + result.stderr

    expect(result.status).not.toBe(0)
    expect(output).toMatch(/production migration/i)
    expect(output).not.toContain('1/9 Preflight')
    expect(output).not.toContain('fetching origin')
    expect(output).not.toContain('running full gate')
  })

  it.each([
    {
      name: 'evidence file',
      args: [
        '--authorize-production-release',
        '--confirm-production-migrations-applied',
        `--migration-evidence-sha256=${'a'.repeat(64)}`,
      ],
      expected: '--migration-evidence-file=PATH',
    },
    {
      name: 'evidence SHA-256',
      args: [
        '--authorize-production-release',
        '--confirm-production-migrations-applied',
        '--migration-evidence-file=/secure/migration-evidence.json',
      ],
      expected: '--migration-evidence-sha256=64hex',
    },
  ])('rejects a real release missing the migration $name before preflight', ({ args, expected }) => {
    const result = runReleaseDeploy(args)
    const output = result.stdout + result.stderr

    expect(result.status).not.toBe(0)
    expect(output).toContain(expected)
    expect(output).not.toContain('1/9 Preflight')
    expect(output).not.toContain('fetching origin')
    expect(output).not.toContain('running full gate')
  })

  it('does not treat --yes as production release authorization', () => {
    const result = runReleaseDeploy(['--yes'])
    const output = result.stdout + result.stderr

    expect(result.status).not.toBe(0)
    expect(output).toContain('--authorize-production-release')
    expect(output).not.toContain('1/9 Preflight')
    expect(output).not.toContain('fetching origin')
    expect(output).not.toContain('running full gate')
  })

  it('rejects malformed migration evidence SHA-256 before preflight', () => {
    const result = runReleaseDeploy([
      '--authorize-production-release',
      '--confirm-production-migrations-applied',
      '--migration-evidence-file=/secure/migration-evidence.json',
      '--migration-evidence-sha256=not-a-sha256',
    ])
    const output = result.stdout + result.stderr

    expect(result.status).not.toBe(0)
    expect(output).toContain('--migration-evidence-sha256=64hex')
    expect(output).not.toContain('1/9 Preflight')
    expect(output).not.toContain('fetching origin')
    expect(output).not.toContain('running full gate')
  })

  it.each([
    ['--skip-gate', '--skip-gate is unavailable for production releases.'],
    ['--no-smoke', '--no-smoke is unavailable for production releases.'],
  ])('rejects the production verification bypass %s before preflight', (flag, expected) => {
    const result = runReleaseDeploy([
      '--authorize-production-release',
      '--confirm-production-migrations-applied',
      '--migration-evidence-file=/secure/migration-evidence.json',
      `--migration-evidence-sha256=${'a'.repeat(64)}`,
      flag,
    ])
    const output = result.stdout + result.stderr

    expect(result.status).not.toBe(0)
    expect(output).toContain(expected)
    expect(output).not.toContain('1/9 Preflight')
    expect(output).not.toContain('fetching origin')
    expect(output).not.toContain('running full gate')
  })

  it('defaults hosted smoke to failed until both hosted checks pass', () => {
    const source = readFileSync(releaseDeployScript, 'utf8')
    const smokeDefaultIndex = source.indexOf('SMOKE_OK=0')
    const smokeSuccessIndex = source.indexOf('SMOKE_OK=1', smokeDefaultIndex)
    const smokePassedIndex = source.indexOf('ok "hosted smoke passed"')
    const successNotificationIndex = source.indexOf('deployed and smoke-passed')

    expect(smokeDefaultIndex).toBeGreaterThan(-1)
    expect(smokeSuccessIndex).toBeGreaterThan(smokeDefaultIndex)
    expect(smokeSuccessIndex).toBeLessThan(smokePassedIndex)
    expect(successNotificationIndex).toBeGreaterThan(smokePassedIndex)
    expect(source).toContain(
      'die "hosted smoke verification is required for production releases."',
    )
  })

  it('finds the release gate with bundled Node and no npm binary', () => {
    const result = spawnSync(
      '/bin/bash',
      ['scripts/release-deploy.sh', '--runtime-check'],
      {
        cwd: rootDir,
        encoding: 'utf8',
        env: {
          ...process.env,
          PATH: `${dirname(process.execPath)}:/usr/bin:/bin`,
        },
      },
    )

    expect(result.status, result.stderr).toBe(0)
    expect(result.stdout).toContain(
      'release gate runner available: node scripts/run-package-script.mjs release:check',
    )
    expect(result.stdout).toContain(
      'hosted smoke runner available: node scripts/run-package-script.mjs smoke:hosted-deployment',
    )
    expect(result.stdout).toContain(
      'Cloudflare runner available: node_modules/.bin/wrangler',
    )
    expect(result.stdout).toContain(
      'Cloudflare dry-run script available: node scripts/run-package-script.mjs cloudflare:dry-run',
    )
    expect(result.stdout + result.stderr).not.toContain('npm not found')
    expect(result.stdout + result.stderr).not.toContain('railway CLI')
  })

  it('consumes a large script registry without a pipefail false negative', () => {
    const result = runReleaseDeploy(['--runtime-check'], {
      PATH: `${registryNodeDirectory}:${dirname(process.execPath)}:/usr/bin:/bin`,
    })
    expect(result.status, result.stderr).toBe(0)
    expect(result.stdout).toContain('release gate runner available')
    expect(result.stderr).not.toContain('package script not found')
  })

  it('places the production authorization gate before release-note writes and commits', () => {
    const source = readFileSync(releaseDeployScript, 'utf8')
    const authorizationGateIndex = source.indexOf(
      'production release authorization is required',
    )
    const confirmationIndex = source.indexOf(
      'Proceed with the authorized production release?',
    )
    const notesWriteIndex = source.indexOf('> "$NOTES_FILE"')
    const commitIndex = source.indexOf('run git commit')

    expect(authorizationGateIndex).toBeGreaterThan(-1)
    expect(confirmationIndex).toBeGreaterThan(-1)
    expect(notesWriteIndex).toBeGreaterThan(-1)
    expect(commitIndex).toBeGreaterThan(-1)
    expect(authorizationGateIndex).toBeLessThan(notesWriteIndex)
    expect(authorizationGateIndex).toBeLessThan(commitIndex)
    expect(confirmationIndex).toBeLessThan(notesWriteIndex)
    expect(confirmationIndex).toBeLessThan(commitIndex)
  })

  it('captures the final release commit after notes and the final gate but before push', () => {
    const source = readFileSync(releaseDeployScript, 'utf8')
    const notesCommitIndex = source.indexOf(
      'run git commit -q -m "docs(release): notes for $VERSION"',
    )
    const finalGatePassedIndex = source.indexOf(
      'ok "final release commit gate passed"',
    )
    const releaseCommitCaptureIndex = source.indexOf(
      'RELEASE_COMMIT="$(git rev-parse HEAD)"',
    )
    const branchPushIndex = source.indexOf(
      'run git push origin "$RELEASE_COMMIT:refs/heads/$BRANCH"',
    )

    expect(notesCommitIndex).toBeGreaterThan(-1)
    expect(finalGatePassedIndex).toBeGreaterThan(-1)
    expect(releaseCommitCaptureIndex).toBeGreaterThan(-1)
    expect(branchPushIndex).toBeGreaterThan(-1)
    expect(releaseCommitCaptureIndex).toBeGreaterThan(notesCommitIndex)
    expect(releaseCommitCaptureIndex).toBeGreaterThan(finalGatePassedIndex)
    expect(releaseCommitCaptureIndex).toBeLessThan(branchPushIndex)
  })

  it('checks migration evidence against the reviewed application commit before release-note mutation', () => {
    const source = readFileSync(releaseDeployScript, 'utf8')
    const confirmationIndex = source.indexOf(
      'Proceed with the authorized production release?',
    )
    const notesWriteIndex = source.indexOf('> "$NOTES_FILE"')
    const evidenceCheckIndex = source.indexOf(
      'node scripts/run-package-script.mjs production-migration-evidence:check --',
    )
    const slackIndex = source.indexOf(
      'notify_slack "🚀 Deploying',
    )
    const branchPushIndex = source.indexOf(
      'run git push origin "$RELEASE_COMMIT:refs/heads/$BRANCH"',
    )

    expect(source).toContain('--file "$MIGRATION_EVIDENCE_FILE"')
    expect(source).toContain('--expected-sha256 "$MIGRATION_EVIDENCE_SHA256"')
    expect(source).toContain('--expected-commit "$PREFLIGHT_HEAD"')
    expect(source).toContain('--require-accepted')
    expect(evidenceCheckIndex).toBeGreaterThan(confirmationIndex)
    expect(evidenceCheckIndex).toBeLessThan(notesWriteIndex)
    expect(evidenceCheckIndex).toBeLessThan(slackIndex)
    expect(evidenceCheckIndex).toBeLessThan(branchPushIndex)
  })

  it('keeps dry-run evidence validation read-only', () => {
    const source = readFileSync(releaseDeployScript, 'utf8')
    const dryRunNoticeIndex = source.indexOf(
      '[dry-run] would validate accepted migration evidence against the reviewed application commit; no evidence file will be read',
    )
    const dryRunExitIndex = source.indexOf(
      'step "Dry run complete — re-run without --dry-run to execute."',
    )
    const evidenceCheckIndex = source.indexOf(
      'node scripts/run-package-script.mjs production-migration-evidence:check --',
    )
    const realOnlyGuardIndex = source.lastIndexOf(
      'if [ "$DRY_RUN" -eq 0 ]; then',
      evidenceCheckIndex,
    )

    expect(dryRunNoticeIndex).toBeGreaterThan(-1)
    expect(dryRunExitIndex).toBeGreaterThan(dryRunNoticeIndex)
    expect(realOnlyGuardIndex).toBeGreaterThan(dryRunNoticeIndex)
    expect(evidenceCheckIndex).toBeGreaterThan(realOnlyGuardIndex)
    expect(dryRunExitIndex).toBeGreaterThan(evidenceCheckIndex)
  })

  it('permits only the generated release-note files after migration evidence is accepted', () => {
    const source = readFileSync(releaseDeployScript, 'utf8')

    expect(source).toContain('git diff --name-only "$PREFLIGHT_HEAD..$RELEASE_COMMIT"')
    expect(source).toContain('"$NOTES_FILE" ROADMAP.md')
    expect(source).toContain(
      'final release commit contains changes outside the approved release notes.',
    )
    expect(source).toContain(
      'final release commit changed after migration evidence was accepted.',
    )
  })

  it('deploys the pushed final commit to Cloudflare and verifies and tags that same commit', () => {
    const source = readFileSync(releaseDeployScript, 'utf8')
    const branchPushIndex = source.indexOf(
      'run git push origin "$RELEASE_COMMIT:refs/heads/$BRANCH"',
    )
    const wranglerDeployIndex = source.indexOf('run deploy_release_snapshot')
    const deploymentCommitBindingIndex = source.indexOf(
      '--var "DEPLOYMENT_GIT_COMMIT:$RELEASE_COMMIT"',
    )
    const hostedSmokeIndex = source.indexOf(
      'HOSTED_DEPLOYMENT_EXPECT_COMMIT="$RELEASE_COMMIT"',
    )
    const tagIndex = source.indexOf(
      'git tag -a "$VERSION" "$RELEASE_COMMIT" -m "Release $VERSION"',
    )

    expect(branchPushIndex).toBeGreaterThan(-1)
    expect(wranglerDeployIndex).toBeGreaterThan(branchPushIndex)
    expect(deploymentCommitBindingIndex).toBeGreaterThan(-1)
    expect(hostedSmokeIndex).toBeGreaterThan(wranglerDeployIndex)
    expect(tagIndex).toBeGreaterThan(hostedSmokeIndex)
    expect(source).toContain(
      'HOSTED_DEPLOYMENT_EXPECT_COMMIT="$RELEASE_COMMIT"',
    )
    expect(source).not.toContain('HOSTED_DEPLOYMENT_EXPECT_COMMIT="$LOCAL"')
  })

  it('revalidates the exact clean release checkout before push and Cloudflare deploy', () => {
    const source = readFileSync(releaseDeployScript, 'utf8')
    const releaseCommitCaptureIndex = source.indexOf(
      'RELEASE_COMMIT="$(git rev-parse HEAD)"',
    )
    const firstCheckoutCheckIndex = source.indexOf(
      'assert_release_checkout_matches',
      releaseCommitCaptureIndex,
    )
    const branchPushIndex = source.indexOf(
      'run git push origin "$RELEASE_COMMIT:refs/heads/$BRANCH"',
    )
    const secondCheckoutCheckIndex = source.indexOf(
      'assert_release_checkout_matches',
      branchPushIndex,
    )
    const wranglerDeployIndex = source.indexOf('run deploy_release_snapshot')

    expect(source).toContain('[ "$current_commit" = "$RELEASE_COMMIT" ]')
    expect(source).toContain(
      'git status --porcelain --untracked-files=all',
    )
    expect(firstCheckoutCheckIndex).toBeGreaterThan(releaseCommitCaptureIndex)
    expect(firstCheckoutCheckIndex).toBeLessThan(branchPushIndex)
    expect(secondCheckoutCheckIndex).toBeGreaterThan(branchPushIndex)
    expect(secondCheckoutCheckIndex).toBeLessThan(wranglerDeployIndex)
  })

  it('runs Wrangler from a private RELEASE_COMMIT snapshot instead of the mutable checkout', () => {
    const source = readFileSync(releaseDeployScript, 'utf8')
    const snapshotCreateIndex = source.indexOf(
      'git archive --format=tar "$RELEASE_COMMIT"',
    )
    const snapshotCwdIndex = source.indexOf(
      'cd "$RELEASE_DEPLOY_SNAPSHOT_DIR"',
    )
    const wranglerDeployIndex = source.indexOf('wrangler deploy')

    expect(source).toContain('RELEASE_DEPLOY_SNAPSHOT_DIR')
    expect(source).toContain('chmod 700 "$RELEASE_DEPLOY_SNAPSHOT_DIR"')
    expect(source).toContain('rm -rf -- "$RELEASE_DEPLOY_SNAPSHOT_DIR"')
    expect(snapshotCreateIndex).toBeGreaterThan(-1)
    expect(snapshotCwdIndex).toBeGreaterThan(snapshotCreateIndex)
    expect(wranglerDeployIndex).toBeGreaterThan(snapshotCwdIndex)
  })

  it('does not retain Render auto-deploy or git deploy-mode declarations', () => {
    const source = readFileSync(releaseDeployScript, 'utf8')

    expect(source).not.toMatch(/Render/i)
    expect(source).not.toContain('#   --deploy-via=git')
    expect(source).not.toContain('DEPLOY_VIA="git"')
    expect(source).not.toMatch(/auto-deploy/i)
  })
})
