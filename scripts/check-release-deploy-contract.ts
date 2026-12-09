import { readFileSync } from 'node:fs'

const releaseDeploy = readFileSync('scripts/release-deploy.sh', 'utf8')
const releaseDeployTest = readFileSync(
  'src/lib/release-deploy-script.test.ts',
  'utf8',
)
const deploymentChecklist = readFileSync(
  'docs/deployment-checklist.md',
  'utf8',
)
const packageJson = readFileSync('package.json', 'utf8')
const contractRunner = readFileSync('scripts/check-contracts.ts', 'utf8')

const failures: Array<string> = []

check(
  'release_gate_uses_repository_runner',
  releaseDeploy.includes(
    'node scripts/run-package-script.mjs release:check',
  ) &&
    releaseDeploy.includes(
      'node scripts/run-package-script.mjs smoke:hosted-deployment',
    ) &&
    releaseDeploy.includes(
      'HOSTED_DEPLOYMENT_EXPECT_COMMIT="$RELEASE_COMMIT"',
    ) &&
    releaseDeploy.includes(
      'SMOKE_BASE_URL="$BASE_URL" node scripts/run-package-script.mjs smoke:hosted',
    ) &&
    !releaseDeploy.includes('command -v npm') &&
    !releaseDeploy.includes('npm run'),
)
check(
  'release_deploy_targets_cloudflare_workers_safely',
  includesAll(releaseDeploy, [
    'BRANCH="${RELEASE_DEPLOY_BRANCH:-codex}"',
    'DEPLOY_VIA="cloudflare"',
    '[ -x node_modules/.bin/wrangler ]',
    'run git push origin "$RELEASE_COMMIT:refs/heads/$BRANCH"',
    'run deploy_release_snapshot',
    'env CLOUDFLARE_LOAD_DEV_VARS_FROM_DOT_ENV=false',
    'node_modules/.bin/wrangler deploy',
    '--var "DEPLOYMENT_GIT_COMMIT:$RELEASE_COMMIT"',
    'deployed $RELEASE_COMMIT to Cloudflare Workers',
    'HOSTED_DEPLOYMENT_EXPECT_COMMIT="$RELEASE_COMMIT"',
    'HOSTED_DEPLOYMENT_TIMEOUT_MS="${HOSTED_DEPLOYMENT_TIMEOUT_MS:-900000}"',
    'deferred until hosted deployment verification passes',
    'tagged and pushed verified deployment',
    'not tagging $VERSION because hosted verification was skipped',
  ]) &&
    appearsBefore(
      releaseDeploy,
      'run git push origin "$RELEASE_COMMIT:refs/heads/$BRANCH"',
      'run deploy_release_snapshot',
    ) &&
    !releaseDeploy.includes('Render') &&
    !releaseDeploy.includes('source .env') &&
    !releaseDeploy.includes('dotenv') &&
    !releaseDeploy.includes('--env-file') &&
    !releaseDeploy.includes('CLOUDFLARE_LOAD_DEV_VARS_FROM_DOT_ENV=true') &&
    !releaseDeploy.includes('railway up') &&
    !releaseDeploy.includes('railway down') &&
    !releaseDeploy.includes('git push --force') &&
    !releaseDeploy.includes('git reset --hard'),
)
check(
  'runtime_check_is_executable_without_npm',
  includesAll(`${releaseDeploy}\n${releaseDeployTest}`, [
    '--runtime-check',
    "PATH: `${dirname(process.execPath)}:/usr/bin:/bin`",
    'hosted smoke runner available:',
    "not.toContain('npm not found')",
  ]),
)
check(
  'production_release_requires_explicit_authorization',
  includesAll(releaseDeploy, [
    '--authorize-production-release',
    'PRODUCTION_RELEASE_AUTHORIZED=0',
    '--authorize-production-release) PRODUCTION_RELEASE_AUTHORIZED=1',
    'production release authorization is required',
    'Re-run with --authorize-production-release after approving this exact release.',
  ]) &&
    /if \[ "\$DRY_RUN" -eq 0 \] \\\n\s*&& \[ "\$RUNTIME_CHECK" -eq 0 \] \\\n\s*&& \[ "\$PRODUCTION_RELEASE_AUTHORIZED" -eq 0 \]; then/.test(
      releaseDeploy,
    ),
)
check(
  'production_release_base_url_validator_is_exposed',
  packageJson.includes(
    '"production-release-base-url:check": "tsx scripts/check-production-release-base-url.ts"',
  ),
)
check(
  'production_release_base_url_is_validated_before_side_effects',
  includesAll(releaseDeploy, [
    'node scripts/run-package-script.mjs production-release-base-url:check --',
    '--url "$BASE_URL"',
    "printf '\\n%serror:%s base-url-invalid\\n'",
  ]) &&
    appearsBefore(
      releaseDeploy,
      'node scripts/run-package-script.mjs production-release-base-url:check --',
      'RELEASE_SIDE_EFFECTS_ENABLED=1',
    ) &&
    appearsBefore(
      releaseDeploy,
      'node scripts/run-package-script.mjs production-release-base-url:check --',
      '# --- 1. preflight',
    ) &&
    appearsBefore(
      releaseDeploy,
      'node scripts/run-package-script.mjs production-release-base-url:check --',
      'info "fetching origin..."',
    ) &&
    appearsBefore(
      releaseDeploy,
      'node scripts/run-package-script.mjs production-release-base-url:check --',
      'notify_slack "🚀 Deploying',
    ),
)
check(
  'production_release_requires_completed_migration_confirmation',
  includesAll(releaseDeploy, [
    '--confirm-production-migrations-applied',
    'PRODUCTION_MIGRATIONS_CONFIRMED=0',
    '--confirm-production-migrations-applied) PRODUCTION_MIGRATIONS_CONFIRMED=1',
    'production migration completion confirmation is required',
    'only after the approved production migrations have completed',
    'this script will not run them',
  ]) &&
    /if \[ "\$DRY_RUN" -eq 0 \] \\\n\s*&& \[ "\$RUNTIME_CHECK" -eq 0 \] \\\n\s*&& \[ "\$PRODUCTION_MIGRATIONS_CONFIRMED" -eq 0 \]; then/.test(
      releaseDeploy,
    ) &&
    appearsBefore(
      releaseDeploy,
      'production migration completion confirmation is required',
      '# --- 1. preflight',
    ),
)
check(
  'production_release_requires_bound_migration_evidence',
  includesAll(releaseDeploy, [
    '--migration-evidence-file=PATH',
    '--migration-evidence-sha256=64hex',
    'MIGRATION_EVIDENCE_FILE="${arg#*=}"',
    'MIGRATION_EVIDENCE_SHA256="${arg#*=}"',
    'production migration evidence file is required',
    'production migration evidence SHA-256 is required',
    'node scripts/run-package-script.mjs production-migration-evidence:check --',
    '--file "$MIGRATION_EVIDENCE_FILE"',
    '--expected-sha256 "$MIGRATION_EVIDENCE_SHA256"',
    '--expected-commit "$PREFLIGHT_HEAD"',
    '--require-accepted',
    'no evidence file will be read',
  ]) &&
    appearsBefore(
      releaseDeploy,
      'production migration evidence file is required',
      '# --- 1. preflight',
    ) &&
    appearsAfter(
      releaseDeploy,
      'Proceed with the authorized production release?',
      'node scripts/run-package-script.mjs production-migration-evidence:check --',
    ) &&
    appearsBefore(
      releaseDeploy,
      'node scripts/run-package-script.mjs production-migration-evidence:check --',
      '> "$NOTES_FILE"',
    ) &&
    appearsBefore(
      releaseDeploy,
      'node scripts/run-package-script.mjs production-migration-evidence:check --',
      'run git push origin "$RELEASE_COMMIT:refs/heads/$BRANCH"',
    ),
)
check(
  'post_evidence_release_delta_is_docs_only',
  includesAll(releaseDeploy, [
    'git diff --name-only "$PREFLIGHT_HEAD..$RELEASE_COMMIT"',
    '"$NOTES_FILE" ROADMAP.md',
    'final release commit contains changes outside the approved release notes.',
    'final release commit changed after migration evidence was accepted.',
  ]) &&
    appearsBefore(
      releaseDeploy,
      'git diff --name-only "$PREFLIGHT_HEAD..$RELEASE_COMMIT"',
      'run git push origin "$RELEASE_COMMIT:refs/heads/$BRANCH"',
    ),
)
check(
  'read_only_modes_precede_production_authorization',
  includesAll(releaseDeploy, [
    '[ "$DRY_RUN" -eq 0 ]',
    '&& [ "$RUNTIME_CHECK" -eq 0 ]',
  ]) &&
    appearsBefore(
      releaseDeploy,
      'production release authorization is required',
      '# --- 1. preflight',
    ),
)
check(
  'confirmation_precedes_release_writes_and_commit',
  appearsBefore(
    releaseDeploy,
    'if [ "$DRY_RUN" -eq 0 ] && [ "$ASSUME_YES" -eq 0 ]; then',
    'mkdir -p docs/release-notes',
  ) &&
    appearsBefore(
      releaseDeploy,
      'if [ "$DRY_RUN" -eq 0 ] && [ "$ASSUME_YES" -eq 0 ]; then',
      'run git commit -q -m "docs(release): notes for $VERSION"',
  ),
)
check(
  'final_deploy_commit_is_repinned_after_release_notes_commit',
  appearsAfter(
    releaseDeploy,
    'run git commit -q -m "docs(release): notes for $VERSION"',
    'readonly RELEASE_COMMIT="$(git rev-parse HEAD)"',
  ) &&
    appearsBeforeLast(
      releaseDeploy,
      'readonly RELEASE_COMMIT="$(git rev-parse HEAD)"',
      'run git push origin "$RELEASE_COMMIT:refs/heads/$BRANCH"',
    ),
)
check(
  'release_checkout_is_revalidated_before_push_and_deploy',
  includesAll(releaseDeploy, [
    'assert_release_checkout_matches() {',
    'current_commit="$(git rev-parse HEAD 2>/dev/null)"',
    '[ "$current_commit" = "$RELEASE_COMMIT" ]',
    'worktree_status="$(git status --porcelain --untracked-files=all)"',
  ]) &&
    countOccurrences(releaseDeploy, '\nassert_release_checkout_matches\n') ===
      2 &&
    appearsBetween(
      releaseDeploy,
      'readonly RELEASE_COMMIT="$(git rev-parse HEAD)"',
      '\nassert_release_checkout_matches\n',
      'run git push origin "$RELEASE_COMMIT:refs/heads/$BRANCH"',
    ) &&
    appearsBetween(
      releaseDeploy,
      'run git push origin "$RELEASE_COMMIT:refs/heads/$BRANCH"',
      '\nassert_release_checkout_matches\n',
      'run deploy_release_snapshot',
    ),
)
check(
  'cloudflare_deploy_uses_a_reviewed_commit_snapshot',
  includesAll(releaseDeploy, [
    'prepare_release_snapshot() {',
    'git archive --format=tar "$RELEASE_COMMIT"',
    'git ls-tree -rz "$RELEASE_COMMIT"',
    'git hash-object -- "$RELEASE_DEPLOY_SNAPSHOT_DIR/$path"',
    'chmod 700 "$RELEASE_DEPLOY_SNAPSHOT_DIR"',
    'cd "$RELEASE_DEPLOY_SNAPSHOT_DIR"',
    '--cwd "$RELEASE_DEPLOY_SNAPSHOT_DIR"',
    '--config "$RELEASE_DEPLOY_SNAPSHOT_DIR/wrangler.jsonc"',
    'rm -rf -- "$RELEASE_DEPLOY_SNAPSHOT_DIR"',
  ]) &&
    appearsBetween(
      releaseDeploy,
      'readonly RELEASE_COMMIT="$(git rev-parse HEAD)"',
      '\nprepare_release_snapshot\n',
      'run git push origin "$RELEASE_COMMIT:refs/heads/$BRANCH"',
    ) &&
    appearsAfter(
      releaseDeploy,
      'run git push origin "$RELEASE_COMMIT:refs/heads/$BRANCH"',
      'run deploy_release_snapshot',
    ),
)
check(
  'hosted_identity_diagnostics_and_tag_use_final_deploy_commit',
  includesAll(releaseDeploy, [
    'waiting for Cloudflare Workers to expose commit $RELEASE_COMMIT at $BASE_URL',
    'HOSTED_DEPLOYMENT_EXPECT_COMMIT="$RELEASE_COMMIT"',
    'Revert $RELEASE_COMMIT normally or roll back in Cloudflare.',
    'HOSTED_DEPLOYMENT_EXPECT_COMMIT=$RELEASE_COMMIT SMOKE_BASE_URL=$BASE_URL',
    'git tag -a "$VERSION" "$RELEASE_COMMIT" -m "Release $VERSION"',
  ]),
)
check(
  'deployment_docs_explain_release_authorization_boundary',
  includesAll(deploymentChecklist, [
    'scripts/release-deploy.sh --dry-run',
    'scripts/release-deploy.sh --runtime-check',
    '--authorize-production-release',
    '--confirm-production-migrations-applied',
    '--migration-evidence-file',
    '--migration-evidence-sha256',
    'production-migration-evidence:check',
    'expected commit',
    '`--yes` is only a noninteractive confirmation',
    'does not substitute for explicit',
    'authorization from the user in the current task',
    'does not run migrations',
    'backup/restore evidence',
    'operator confirmation must occur before',
    'writing release notes, modifying `ROADMAP.md`, or creating a commit',
    're-pin the final deploy',
    'commit after the release-notes commit and before pushing the branch',
    'pushes that exact commit before invoking the repository-local Wrangler',
    '`CLOUDFLARE_LOAD_DEV_VARS_FROM_DOT_ENV=false`',
    '`DEPLOYMENT_GIT_COMMIT`',
    'Hosted identity smoke, failure diagnostics, and any subsequent tag',
    'same final deploy commit',
    'must not use the pre-notes',
  ]),
)
check(
  'deployment_docs_use_current_cloudflare_gates',
  includesAll(deploymentChecklist, [
    'pnpm install --frozen-lockfile',
    'pnpm typecheck:all',
    'pnpm deployment-readiness:check',
    'pnpm build:cloudflare',
    'pnpm cloudflare:dry-run',
    'pnpm release:check',
    'pnpm release:check:hosted',
    'node scripts/run-package-script.mjs typecheck:all',
    'node scripts/run-package-script.mjs build:cloudflare',
    'node scripts/run-package-script.mjs release:check',
    'node scripts/run-package-script.mjs release:check:hosted',
  ]),
)
check(
  'package_exposes_release_deploy_gates',
  includesAll(packageJson, [
    '"release-deploy:check": "tsx scripts/check-release-deploy-contract.ts"',
    '"release-deploy:test": "vitest run src/lib/release-deploy-script.test.ts"',
  ]),
)
check(
  'release_gate_runs_release_deploy_contract',
  contractRunner.includes(
    '["Release deploy contract", "scripts/check-release-deploy-contract.ts"]',
  ),
)

if (failures.length > 0) {
  console.error('Release deploy contract failed:')
  for (const failure of failures) console.error(`- ${failure}`)
  process.exit(1)
}

console.log('Release deploy contract passed.')

function check(name: string, passed: boolean) {
  if (!passed) failures.push(name)
}

function includesAll(source: string, needles: Array<string>) {
  return needles.every((needle) => source.includes(needle))
}

function appearsBefore(source: string, earlier: string, later: string) {
  const earlierIndex = source.indexOf(earlier)
  const laterIndex = source.indexOf(later)
  return earlierIndex >= 0 && laterIndex >= 0 && earlierIndex < laterIndex
}

function appearsAfter(source: string, earlier: string, later: string) {
  const earlierIndex = source.indexOf(earlier)
  const laterIndex = source.indexOf(later, earlierIndex + earlier.length)
  return earlierIndex >= 0 && laterIndex > earlierIndex
}

function appearsBeforeLast(source: string, earlier: string, later: string) {
  const earlierIndex = source.lastIndexOf(earlier)
  const laterIndex = source.indexOf(later, earlierIndex + earlier.length)
  return earlierIndex >= 0 && laterIndex > earlierIndex
}

function appearsBetween(
  source: string,
  earlier: string,
  middle: string,
  later: string,
) {
  const earlierIndex = source.indexOf(earlier)
  const middleIndex = source.indexOf(middle, earlierIndex + earlier.length)
  const laterIndex = source.indexOf(later, middleIndex + middle.length)
  return earlierIndex >= 0 && middleIndex > earlierIndex && laterIndex > middleIndex
}

function countOccurrences(source: string, needle: string) {
  return source.split(needle).length - 1
}
