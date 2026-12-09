#!/usr/bin/env bash
#
# One-click release + deploy orchestrator for the AI Gateway.
#
# Runs the full milestone flow in order, stopping on the first failure:
#
#   1. Preflight     — clean tree, correct branch, tools present, git in sync
#   2. Release gate  — repository runner (build + tests + contracts + smoke)
#   3. Version tag   — compute the next vX.Y.Z-alpha.N (or use an explicit arg)
#   4. Confirm       — show the plan, require explicit production authorization
#   5. Release notes — generate docs/release-notes/<VERSION>.md + ROADMAP entry
#   6. Deploy        — push exact commit; deploy Cloudflare Workers artifact
#   7. Tag           — deferred until the hosted deployment is verified
#   8. Post-deploy   — hosted smoke against the production URL
#   9. Result        — tag only a verified deployment; preserve failed history
#
# Deploy model: Cloudflare Workers is the only supported production target.
# Production migrations are a separate, explicitly confirmed prerequisite;
# this script never runs them. The exact release commit is pushed first and is
# then injected into the Workers deployment for hosted identity verification.
#
# Usage:
#   scripts/release-deploy.sh [VERSION] [flags]
#
#   VERSION            Explicit tag, e.g. v0.11.0-alpha.4 or v0.12.0.
#                      Omit to auto-bump the latest -alpha.N tag.
#
# Flags:
#   --authorize-production-release
#                           Required for every real release invocation.
#   --confirm-production-migrations-applied
#                           Required for every real release invocation. This
#                           only confirms migrations; it never runs them.
#   --migration-evidence-file=PATH
#                           Accepted production migration evidence to verify.
#   --migration-evidence-sha256=64hex
#                           Exact SHA-256 of the accepted evidence file.
#   --dry-run               Print every step; read-only checks; make NO changes.
#   --yes, -y               Skip confirmation after explicit authorization;
#                           this flag never authorizes a production release.
#   --skip-gate             Dry-run planning only. Real releases always run
#                           both release gates.
#   --runtime-check         Verify deploy tools and release-gate entrypoint only.
#   --deploy-via=cloudflare Deploy with the repository-local Wrangler binary.
#   --no-notes              Skip release-notes / ROADMAP generation.
#   --no-tag                Do not create or push a git tag.
#   --no-smoke              Dry-run planning only. Real releases always run
#                           the post-deploy hosted smoke.
#   --base-url=URL          Production base URL for the post-deploy smoke.
#   -h, --help              Show this help.
#
# Environment:
#   RELEASE_DEPLOY_BASE_URL   Required production URL for hosted verification.
#   RELEASE_DEPLOY_BRANCH     Git branch; defaults to codex.
#   SLACK_WEBHOOK_URL         If set, deploy start/success/failure events are
#                             posted to this Slack incoming-webhook URL.
#   SMOKE_API_KEY             If set, the hosted smoke also runs authenticated
#                             (management-key) checks. Never commit this.
#
set -euo pipefail

# --- defaults --------------------------------------------------------------
BRANCH="${RELEASE_DEPLOY_BRANCH:-codex}"

VERSION=""
DRY_RUN=0
ASSUME_YES=0
PRODUCTION_RELEASE_AUTHORIZED=0
PRODUCTION_MIGRATIONS_CONFIRMED=0
MIGRATION_EVIDENCE_FILE=""
MIGRATION_EVIDENCE_SHA256=""
RELEASE_SIDE_EFFECTS_ENABLED=0
RELEASE_DEPLOY_SNAPSHOT_DIR=""
REPOSITORY_ROOT=""
SKIP_GATE=0
DEPLOY_VIA="cloudflare"
DO_NOTES=1
DO_TAG=1
DO_SMOKE=1
RUNTIME_CHECK=0
BASE_URL="${RELEASE_DEPLOY_BASE_URL:-}"

# --- colors ----------------------------------------------------------------
if [ -t 1 ]; then
  C_BOLD=$'\033[1m'; C_DIM=$'\033[2m'; C_RED=$'\033[31m'; C_GRN=$'\033[32m'
  C_YEL=$'\033[33m'; C_BLU=$'\033[34m'; C_RST=$'\033[0m'
else
  C_BOLD=""; C_DIM=""; C_RED=""; C_GRN=""; C_YEL=""; C_BLU=""; C_RST=""
fi

step() { printf '\n%s==>%s %s%s%s\n' "$C_BLU" "$C_RST" "$C_BOLD" "$1" "$C_RST"; }
info() { printf '    %s\n' "$1"; }
ok()   { printf '    %s✓%s %s\n' "$C_GRN" "$C_RST" "$1"; }
warn() { printf '    %s!%s %s\n' "$C_YEL" "$C_RST" "$1"; }
die()  {
  printf '\n%serror:%s %s\n' "$C_RED" "$C_RST" "$1" >&2
  if [ "${RELEASE_SIDE_EFFECTS_ENABLED:-0}" -eq 1 ]; then
    notify_slack "❌ Release aborted: $1"
  fi
  exit 1
}

# Wrangler builds from the current checkout, not directly from a Git object.
# Re-pin both HEAD and the complete tracked/untracked worktree immediately
# before release mutations that assume RELEASE_COMMIT describes those bytes.
assert_release_checkout_matches() {
  local current_commit
  local worktree_status
  current_commit="$(git rev-parse HEAD 2>/dev/null)" \
    || die "could not resolve the release checkout commit."
  [ "$current_commit" = "$RELEASE_COMMIT" ] \
    || die "release checkout HEAD changed after the final gate."
  worktree_status="$(git status --porcelain --untracked-files=all)" \
    || die "could not verify the release checkout state."
  if [ -n "$worktree_status" ]; then
    die "release checkout changed after the final gate."
  fi
}

cleanup_release_snapshot() {
  [ -n "${RELEASE_DEPLOY_SNAPSHOT_DIR:-}" ] || return 0
  case "$RELEASE_DEPLOY_SNAPSHOT_DIR" in
    "$REPOSITORY_ROOT"/node_modules/.release-deploy/release-source.*)
      chmod -R u+w -- "$RELEASE_DEPLOY_SNAPSHOT_DIR" 2>/dev/null || true
      rm -rf -- "$RELEASE_DEPLOY_SNAPSHOT_DIR"
      ;;
  esac
  RELEASE_DEPLOY_SNAPSHOT_DIR=""
}

# Materialize only regular files from the reviewed commit. The snapshot lives
# below node_modules so package resolution can reuse the release-gated install
# without falling back to mutable application source in the working checkout.
prepare_release_snapshot() {
  local snapshot_root="$REPOSITORY_ROOT/node_modules/.release-deploy"
  local entry metadata path mode expected_blob actual_blob
  local expected_files=0
  local actual_file_markers=""

  if [ -L "$snapshot_root" ] || { [ -e "$snapshot_root" ] && [ ! -d "$snapshot_root" ]; }; then
    die "release snapshot root is not a private directory."
  fi
  mkdir -p -- "$snapshot_root"
  chmod 700 "$snapshot_root"
  RELEASE_DEPLOY_SNAPSHOT_DIR="$(mktemp -d "$snapshot_root/release-source.XXXXXX")" \
    || die "could not create the release snapshot."
  chmod 700 "$RELEASE_DEPLOY_SNAPSHOT_DIR"

  # Reject symlinks, submodules, and any future special Git tree modes before
  # extracting. `pipefail` makes archive or tar errors fatal.
  while IFS= read -r -d '' entry; do
    metadata="${entry%%$'\t'*}"
    path="${entry#*$'\t'}"
    mode="${metadata%% *}"
    expected_blob="${metadata##* }"
    case "$mode" in
      100644|100755) ;;
      *) die "release commit contains unsupported deploy entries." ;;
    esac
    expected_files=$((expected_files + 1))
  done < <(git ls-tree -rz "$RELEASE_COMMIT")

  git archive --format=tar "$RELEASE_COMMIT" \
    | tar -xf - -C "$RELEASE_DEPLOY_SNAPSHOT_DIR" \
    || die "could not materialize the release snapshot."

  # Detect export-ignore/export-subst drift and verify every extracted byte is
  # still the exact Git blob reviewed by the final gate.
  while IFS= read -r -d '' entry; do
    metadata="${entry%%$'\t'*}"
    path="${entry#*$'\t'}"
    expected_blob="${metadata##* }"
    [ -f "$RELEASE_DEPLOY_SNAPSHOT_DIR/$path" ] \
      && [ ! -L "$RELEASE_DEPLOY_SNAPSHOT_DIR/$path" ] \
      || die "release snapshot file set differs from the reviewed commit."
    actual_blob="$(git hash-object -- "$RELEASE_DEPLOY_SNAPSHOT_DIR/$path")" \
      || die "could not verify release snapshot bytes."
    [ "$actual_blob" = "$expected_blob" ] \
      || die "release snapshot bytes differ from the reviewed commit."
  done < <(git ls-tree -rz "$RELEASE_COMMIT")

  actual_file_markers="$(
    find "$RELEASE_DEPLOY_SNAPSHOT_DIR" -type f -exec printf . \;
  )" || die "could not enumerate the release snapshot."
  [ "${#actual_file_markers}" -eq "$expected_files" ] \
    || die "release snapshot contains unexpected files."
  [ -f "$RELEASE_DEPLOY_SNAPSHOT_DIR/wrangler.jsonc" ] \
    || die "release snapshot is missing wrangler.jsonc."

  chmod -R go-rwx -- "$RELEASE_DEPLOY_SNAPSHOT_DIR"
}

deploy_release_snapshot() (
  cd "$RELEASE_DEPLOY_SNAPSHOT_DIR" \
    || die "could not enter the release snapshot."
  env CLOUDFLARE_LOAD_DEV_VARS_FROM_DOT_ENV=false \
    "$REPOSITORY_ROOT"/node_modules/.bin/wrangler deploy \
    --cwd "$RELEASE_DEPLOY_SNAPSHOT_DIR" \
    --config "$RELEASE_DEPLOY_SNAPSHOT_DIR/wrangler.jsonc" \
    --var "DEPLOYMENT_GIT_COMMIT:$RELEASE_COMMIT"
)

# run a mutating command, or just print it under --dry-run
run() {
  if [ "$DRY_RUN" -eq 1 ]; then
    printf '    %s[dry-run]%s %s\n' "$C_DIM" "$C_RST" "$*"
  else
    printf '    %s$%s %s\n' "$C_DIM" "$C_RST" "$*"
    "$@"
  fi
}

# Post a message to Slack if SLACK_WEBHOOK_URL is set. Never fatal, never in
# dry-run. Payload is a minimal { "text": ... } incoming-webhook body.
notify_slack() {
  local text="$1"
  [ -z "${SLACK_WEBHOOK_URL:-}" ] && return 0
  [ "$DRY_RUN" -eq 1 ] && { printf '    %s[dry-run]%s slack: %s\n' "$C_DIM" "$C_RST" "$text"; return 0; }
  local payload
  payload=$(printf '{"text":%s}' "$(json_string "$text")")
  curl -fsS -m 10 -X POST -H 'Content-Type: application/json' \
    --data "$payload" "$SLACK_WEBHOOK_URL" >/dev/null 2>&1 \
    || warn "slack notification failed (non-fatal)"
}

# Minimal JSON string escaper for the Slack payload (quotes, backslashes, newlines).
json_string() {
  local s="$1"
  s="${s//\\/\\\\}"
  s="${s//\"/\\\"}"
  s="${s//$'\n'/\\n}"
  printf '"%s"' "$s"
}

usage() { sed -n '2,61p' "$0" | sed 's/^# \{0,1\}//'; exit 0; }

# --- arg parsing -----------------------------------------------------------
for arg in "$@"; do
  case "$arg" in
    --dry-run)             DRY_RUN=1 ;;
    --authorize-production-release) PRODUCTION_RELEASE_AUTHORIZED=1 ;;
    --confirm-production-migrations-applied) PRODUCTION_MIGRATIONS_CONFIRMED=1 ;;
    --migration-evidence-file=*) MIGRATION_EVIDENCE_FILE="${arg#*=}" ;;
    --migration-evidence-sha256=*) MIGRATION_EVIDENCE_SHA256="${arg#*=}" ;;
    -y|--yes)              ASSUME_YES=1 ;;
    --skip-gate)           SKIP_GATE=1 ;;
    --runtime-check)       RUNTIME_CHECK=1 ;;
    --deploy-via=cloudflare) DEPLOY_VIA="cloudflare" ;;
    --deploy-via=git)      die "--deploy-via=git is unsupported; use --deploy-via=cloudflare" ;;
    --deploy-via=cli)      die "--deploy-via=cli is unsupported; use --deploy-via=cloudflare" ;;
    --deploy-via=*)        die "unsupported deploy target; use --deploy-via=cloudflare" ;;
    --rollback-on-failure) die "--rollback-on-failure is unsupported; use a normal revert commit" ;;
    --no-notes)            DO_NOTES=0 ;;
    --no-tag)              DO_TAG=0 ;;
    --no-smoke)            DO_SMOKE=0 ;;
    --base-url=*)          BASE_URL="${arg#*=}" ;;
    -h|--help)             usage ;;
    v[0-9]*)               VERSION="$arg" ;;
    *) die "unknown argument: $arg (use --help)" ;;
  esac
done

# Authorization is checked before repository preflight, network access, or any
# mutation. --yes only suppresses the later interactive confirmation.
if [ "$DRY_RUN" -eq 0 ] \
  && [ "$RUNTIME_CHECK" -eq 0 ] \
  && [ "$PRODUCTION_RELEASE_AUTHORIZED" -eq 0 ]; then
  printf '\n%serror:%s production release authorization is required.\n' "$C_RED" "$C_RST" >&2
  printf 'Re-run with --authorize-production-release after approving this exact release.\n' >&2
  exit 1
fi
if [ "$DRY_RUN" -eq 0 ] \
  && [ "$RUNTIME_CHECK" -eq 0 ] \
  && [ "$PRODUCTION_MIGRATIONS_CONFIRMED" -eq 0 ]; then
  printf '\n%serror:%s production migration completion confirmation is required.\n' "$C_RED" "$C_RST" >&2
  printf 'Re-run with --confirm-production-migrations-applied only after the approved production migrations have completed.\n' >&2
  exit 1
fi
if [ "$DRY_RUN" -eq 0 ] && [ "$RUNTIME_CHECK" -eq 0 ]; then
  if [ "$SKIP_GATE" -eq 1 ]; then
    printf '\n%serror:%s --skip-gate is unavailable for production releases.\n' "$C_RED" "$C_RST" >&2
    exit 1
  fi
  if [ "$DO_SMOKE" -eq 0 ]; then
    printf '\n%serror:%s --no-smoke is unavailable for production releases.\n' "$C_RED" "$C_RST" >&2
    exit 1
  fi
fi
if [ "$DRY_RUN" -eq 0 ] && [ "$RUNTIME_CHECK" -eq 0 ]; then
  if [ -z "$MIGRATION_EVIDENCE_FILE" ]; then
    printf '\n%serror:%s production migration evidence file is required.\n' "$C_RED" "$C_RST" >&2
    printf 'Pass --migration-evidence-file=PATH for the accepted evidence artifact.\n' >&2
    exit 1
  fi
  if [[ ! "$MIGRATION_EVIDENCE_SHA256" =~ ^[0-9a-fA-F]{64}$ ]]; then
    printf '\n%serror:%s production migration evidence SHA-256 is required.\n' "$C_RED" "$C_RST" >&2
    printf 'Pass --migration-evidence-sha256=64hex for the exact evidence bytes.\n' >&2
    exit 1
  fi
fi
cd "$(dirname "$0")/.."   # repo root (scripts/ is one level down)
readonly REPOSITORY_ROOT="$PWD"
trap cleanup_release_snapshot EXIT

# Validate the hosted target before enabling notifications or entering a
# preflight that can fetch from Git. The validator is pure and never resolves
# DNS or echoes the rejected URL.
if [ "$RUNTIME_CHECK" -eq 0 ]; then
  if ! node scripts/run-package-script.mjs production-release-base-url:check -- \
    --url "$BASE_URL"; then
    printf '\n%serror:%s base-url-invalid\n' "$C_RED" "$C_RST" >&2
    exit 1
  fi
fi

if [ "$DRY_RUN" -eq 0 ] && [ "$RUNTIME_CHECK" -eq 0 ]; then
  RELEASE_SIDE_EFFECTS_ENABLED=1
fi

printf '%s%s AI Gateway — release + deploy %s\n' "$C_BOLD" "$C_BLU" "$C_RST"
[ "$DRY_RUN" -eq 1 ] && warn "DRY RUN — no changes will be made"

if [ "$RUNTIME_CHECK" -eq 1 ]; then
  step "Runtime check"
  command -v git  >/dev/null || die "git not found"
  command -v node >/dev/null || die "node not found"
  command -v tar  >/dev/null || die "tar not found"
  [ -x node_modules/.bin/wrangler ] || die "local wrangler binary not found"
  PACKAGE_SCRIPT_LIST="$(node scripts/run-package-script.mjs --list)" \
    || die "could not read package scripts"
  # Consume the entire registry: grep -q can close the pipe early and make
  # printf's SIGPIPE look like a missing script under pipefail.
  printf '%s\n' "$PACKAGE_SCRIPT_LIST" \
    | grep '^release:check[[:space:]]' >/dev/null \
    || die "release:check package script not found"
  printf '%s\n' "$PACKAGE_SCRIPT_LIST" \
    | grep '^smoke:hosted-deployment[[:space:]]' >/dev/null \
    || die "smoke:hosted-deployment package script not found"
  printf '%s\n' "$PACKAGE_SCRIPT_LIST" \
    | grep '^smoke:hosted[[:space:]]' >/dev/null \
    || die "smoke:hosted package script not found"
  printf '%s\n' "$PACKAGE_SCRIPT_LIST" \
    | grep '^cloudflare:dry-run[[:space:]]' >/dev/null \
    || die "cloudflare:dry-run package script not found"
  printf '%s\n' "$PACKAGE_SCRIPT_LIST" \
    | grep '^production-release-base-url:check[[:space:]]' >/dev/null \
    || die "production-release-base-url:check package script not found"
  ok "release gate runner available: node scripts/run-package-script.mjs release:check"
  ok "hosted smoke runner available: node scripts/run-package-script.mjs smoke:hosted-deployment"
  ok "Cloudflare runner available: node_modules/.bin/wrangler"
  ok "Cloudflare dry-run script available: node scripts/run-package-script.mjs cloudflare:dry-run"
  ok "production base URL validator available: node scripts/run-package-script.mjs production-release-base-url:check"
  exit 0
fi

# --- 1. preflight ----------------------------------------------------------
step "1/9 Preflight"

command -v git  >/dev/null || die "git not found"
command -v node >/dev/null || die "node not found"
command -v tar  >/dev/null || die "tar not found"
[ -x node_modules/.bin/wrangler ] || die "local wrangler binary not found"
[ -n "$BASE_URL" ] || die "set RELEASE_DEPLOY_BASE_URL or pass --base-url=URL"
[ -n "${SLACK_WEBHOOK_URL:-}" ] && ok "slack notifications enabled" || info "slack: off (set SLACK_WEBHOOK_URL to enable)"
ok "required tools present"

CURRENT_BRANCH="$(git rev-parse --abbrev-ref HEAD)"
[ "$CURRENT_BRANCH" = "$BRANCH" ] || die "on branch '$CURRENT_BRANCH', expected '$BRANCH'. Checkout $BRANCH first."
ok "on branch $BRANCH"

if [ -n "$(git status --porcelain)" ]; then
  git status --short | sed 's/^/      /'
  die "working tree is dirty. Commit or stash before releasing."
fi
ok "working tree clean"

info "fetching origin..."
run git fetch --quiet origin "$BRANCH"
REMOTE="$(git rev-parse "origin/$BRANCH" 2>/dev/null || echo none)"
if [ "$REMOTE" = "none" ]; then
  warn "origin/$BRANCH not found — first push will create it"
elif [ "$(git rev-parse HEAD)" = "$REMOTE" ]; then
  ok "local $BRANCH is in sync with origin"
else
  BEHIND="$(git rev-list --count "HEAD..origin/$BRANCH" 2>/dev/null || echo '?')"
  [ "$BEHIND" != "0" ] && die "local is behind origin by $BEHIND commit(s). Pull/rebase first."
  ok "local is ahead of origin by $(git rev-list --count "origin/$BRANCH..HEAD") commit(s)"
fi

# --- 2. release gate -------------------------------------------------------
step "2/9 Release gate"
if [ "$SKIP_GATE" -eq 1 ]; then
  warn "SKIPPED (--skip-gate). You are deploying unverified code."
elif [ "$DRY_RUN" -eq 1 ]; then
  info "[dry-run] would run: node scripts/run-package-script.mjs release:check"
else
  info "running full gate (build + tests + contracts + dashboard smoke)..."
  node scripts/run-package-script.mjs release:check
  ok "release gate passed"
fi

# --- 3. version tag --------------------------------------------------------
step "3/9 Version tag"
LATEST_TAG="$(git tag --list 'v*' --sort=-v:refname | head -1 || true)"
info "latest tag: ${LATEST_TAG:-<none>}"
if [ "$DO_TAG" -eq 0 ]; then
  warn "tagging disabled (--no-tag)"
  VERSION=""
elif [ -n "$VERSION" ]; then
  ok "using explicit version: $VERSION"
else
  if [[ "$LATEST_TAG" =~ ^(v[0-9]+\.[0-9]+\.[0-9]+-alpha\.)([0-9]+)$ ]]; then
    VERSION="${BASH_REMATCH[1]}$(( BASH_REMATCH[2] + 1 ))"
    ok "auto-bumped alpha: $LATEST_TAG -> $VERSION"
  else
    die "cannot auto-bump from '$LATEST_TAG'. Pass an explicit VERSION (e.g. v0.11.0-alpha.4)."
  fi
fi
if [ -n "$VERSION" ] && git rev-parse "$VERSION" >/dev/null 2>&1; then
  die "tag $VERSION already exists."
fi

# Determine the planned notes path without writing anything so confirmation
# can happen before release notes, ROADMAP changes, or a release-notes commit.
NOTES_FILE=""
if [ "$DO_NOTES" -eq 1 ] && [ -n "$VERSION" ]; then
  NOTES_FILE="docs/release-notes/${VERSION}.md"
fi

# --- 4. plan / confirmation ------------------------------------------------
step "4/9 Plan and confirmation"
PREFLIGHT_HEAD="$(git rev-parse HEAD)"
info "branch      : $BRANCH ($PREFLIGHT_HEAD)"
info "deploy via  : cloudflare (push exact ref, then local wrangler deploy)"
info "migrations  : confirmed already applied; this script will not run them"
[ "$DRY_RUN" -eq 1 ] && info "[dry-run] would validate accepted migration evidence against the reviewed application commit; no evidence file will be read"
info "tag         : ${VERSION:-<none>}"
info "notes       : ${NOTES_FILE:-skipped}"
info "post-smoke  : $([ "$DO_SMOKE" -eq 1 ] && echo "yes -> $BASE_URL" || echo no)"
info "rollback    : normal revert commit or Cloudflare deployment rollback"
info "gate        : $([ "$SKIP_GATE" -eq 1 ] && echo SKIPPED || echo preliminary-pass-required)"

if [ "$DRY_RUN" -eq 0 ] && [ "$ASSUME_YES" -eq 0 ]; then
  printf '\n%sProceed with the authorized production release?%s [y/N] ' "$C_BOLD" "$C_RST"
  read -r reply
  case "$reply" in [yY]|[yY][eE][sS]) ;; *) die "aborted by user." ;; esac
fi

# Migration evidence is produced for the reviewed application/schema commit.
# Validate it before the only permitted follow-up mutation: a documentation-only
# release-notes commit.
if [ "$DRY_RUN" -eq 0 ]; then
  node scripts/run-package-script.mjs production-migration-evidence:check -- \
    --file "$MIGRATION_EVIDENCE_FILE" \
    --expected-sha256 "$MIGRATION_EVIDENCE_SHA256" \
    --expected-commit "$PREFLIGHT_HEAD" \
    --require-accepted
  ok "production migration evidence accepted for $PREFLIGHT_HEAD"
fi

# --- 5. release notes / ROADMAP --------------------------------------------
step "5/9 Release notes"
if [ -z "$NOTES_FILE" ]; then
  warn "skipped ($([ "$DO_NOTES" -eq 0 ] && echo --no-notes || echo 'no version'))"
else
  RANGE="${LATEST_TAG:+$LATEST_TAG..}HEAD"
  TODAY="$(date -u +%Y-%m-%d)"
  info "changes since ${LATEST_TAG:-repo start}:"
  git log "$RANGE" --pretty='      - %s (%h)' | sed -n '1,20p'
  if [ "$DRY_RUN" -eq 1 ]; then
    info "[dry-run] would write $NOTES_FILE and prepend a ROADMAP.md entry, then commit"
  else
    mkdir -p docs/release-notes
    {
      printf '# %s — %s\n\n' "$VERSION" "$TODAY"
      printf 'Deployed to %s\n\n' "$BASE_URL"
      printf '## Changes\n\n'
      git log "$RANGE" --pretty='- %s (%h)'
      printf '\n'
    } > "$NOTES_FILE"
    # Prepend a dated entry under a "## Releases" area at the top of ROADMAP.md.
    if [ -f ROADMAP.md ]; then
      TMP="$(mktemp)"
      {
        printf -- '- %s (%s) — see [release notes](%s)\n' "$VERSION" "$TODAY" "$NOTES_FILE"
        cat ROADMAP.md
      } > "$TMP"
      mv "$TMP" ROADMAP.md
    fi
    run git add "$NOTES_FILE" ROADMAP.md
    run git commit -q -m "docs(release): notes for $VERSION"
    ok "wrote $NOTES_FILE + ROADMAP entry (committed)"
  fi
fi

# Release notes may create the commit that Cloudflare deploys, so verify the final
# local commit after notes are generated.
if [ "$SKIP_GATE" -eq 0 ] && [ "$DRY_RUN" -eq 0 ]; then
  step "5b/9 Final release commit gate"
  node scripts/run-package-script.mjs release:check
  ok "final release commit gate passed"
fi

if [ "$DRY_RUN" -eq 1 ]; then
  step "Dry run complete — re-run without --dry-run to execute."
  exit 0
fi

# Release notes may have advanced HEAD after the plan was displayed. Capture
# the immutable deployment identity only after the final gate and before any
# push or deploy notification.
readonly RELEASE_COMMIT="$(git rev-parse HEAD)"

# The final commit may differ from the reviewed application commit only by the
# release notes generated above. Reject concurrent or unexpected source edits.
if [ -n "$NOTES_FILE" ]; then
  EXPECTED_RELEASE_DELTA="$(printf '%s\n%s\n' "$NOTES_FILE" ROADMAP.md | sort)"
  ACTUAL_RELEASE_DELTA="$(git diff --name-only "$PREFLIGHT_HEAD..$RELEASE_COMMIT" | sort)"
  [ "$ACTUAL_RELEASE_DELTA" = "$EXPECTED_RELEASE_DELTA" ] \
    || die "final release commit contains changes outside the approved release notes."
elif [ "$RELEASE_COMMIT" != "$PREFLIGHT_HEAD" ]; then
  die "final release commit changed after migration evidence was accepted."
fi

# Fail before the remote branch is updated if another process changed HEAD or
# any tracked/untracked deploy input after the final gate.
assert_release_checkout_matches
prepare_release_snapshot

notify_slack "🚀 Deploying ${VERSION:-(untagged)} commit $RELEASE_COMMIT to $BASE_URL (via $DEPLOY_VIA)"

# --- 6. deploy -------------------------------------------------------------
step "6/9 Deploy"
# Push the immutable release ref so GitHub remains the source of truth, then
# deploy with the repository-local Wrangler. Explicitly disable Wrangler's
# .env loading and inject the same commit used by hosted identity verification.
run git push origin "$RELEASE_COMMIT:refs/heads/$BRANCH"
ok "pushed $RELEASE_COMMIT to $BRANCH"
# Git hooks may mutate the checkout during push. Refuse to let Wrangler label
# those bytes with RELEASE_COMMIT even though the remote branch is now pinned.
assert_release_checkout_matches
run deploy_release_snapshot
ok "deployed $RELEASE_COMMIT to Cloudflare Workers"

# --- 7. tag ----------------------------------------------------------------
step "7/9 Tag"
if [ -n "$VERSION" ]; then
  info "deferred until hosted deployment verification passes"
else
  warn "no tag created"
fi

# --- 8. post-deploy smoke --------------------------------------------------
step "8/9 Post-deploy smoke"
SMOKE_OK=0
if [ "$DO_SMOKE" -eq 0 ]; then
  die "hosted smoke verification is required for production releases."
else
  info "waiting for Cloudflare Workers to expose commit $RELEASE_COMMIT at $BASE_URL"
  if HOSTED_DEPLOYMENT_EXPECT_COMMIT="$RELEASE_COMMIT" \
    HOSTED_DEPLOYMENT_TIMEOUT_MS="${HOSTED_DEPLOYMENT_TIMEOUT_MS:-900000}" \
    SMOKE_BASE_URL="$BASE_URL" \
    node scripts/run-package-script.mjs smoke:hosted-deployment \
    && SMOKE_BASE_URL="$BASE_URL" node scripts/run-package-script.mjs smoke:hosted; then
    SMOKE_OK=1
    ok "hosted smoke passed"
  else
    warn "hosted smoke reported failures"
  fi
fi

# --- 9. rollback / finish --------------------------------------------------
step "9/9 Result"
if [ "$SMOKE_OK" -eq 1 ]; then
  if [ -n "$VERSION" ] && [ "$DO_SMOKE" -eq 1 ]; then
    run git tag -a "$VERSION" "$RELEASE_COMMIT" -m "Release $VERSION"
    run git push origin "$VERSION"
    ok "tagged and pushed verified deployment as $VERSION"
  elif [ -n "$VERSION" ]; then
    warn "not tagging $VERSION because hosted verification was skipped"
  fi
  notify_slack "✅ Release ${VERSION:-(untagged)} commit $RELEASE_COMMIT deployed and smoke-passed — $BASE_URL"
  printf '%s✓ Release %s deployed.%s  Dashboard: %s/dashboard\n' \
    "$C_GRN" "${VERSION:-(untagged)}" "$C_RST" "$BASE_URL"
  exit 0
fi

# Smoke failed. Preserve local and remote history; use an ordinary revert or
# Cloudflare's deployment rollback so the failed commit remains auditable.
notify_slack "⚠️ Post-deploy smoke FAILED for ${VERSION:-(untagged)} commit $RELEASE_COMMIT on $BASE_URL"
warn "deployment was not tagged. Revert $RELEASE_COMMIT normally or roll back in Cloudflare."
info "  re-run deploy identity:  HOSTED_DEPLOYMENT_EXPECT_COMMIT=$RELEASE_COMMIT SMOKE_BASE_URL=$BASE_URL node scripts/run-package-script.mjs smoke:hosted-deployment"
info "  re-run product smoke:   SMOKE_BASE_URL=$BASE_URL node scripts/run-package-script.mjs smoke:hosted"
die "post-deploy smoke failed for commit $RELEASE_COMMIT (history preserved for diagnosis)."
