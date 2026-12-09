# Public CI and optional operations references

The active `.github/workflows/ci.yml` only validates source. It retains blocking
full unit/integration tests with an ephemeral PostgreSQL service, migrations and
rollback acceptance, application/script typechecks, Node and Worker builds,
Worker dry-run packaging and size checks, Node artifact checks, local server
smokes and a controlled loopback provider fixture. It uses no production Secrets,
Environment or hosted target. It does not publish or revalidate production evidence.
The hosted smoke workflow is also removed; hosted checks require separate manual
operator setup and are not evidence that an undeployed source commit is live.

## Source contracts

`node --import tsx scripts/ci/check-source-contracts.ts` runs an explicit audited
subset of the original aggregate. Missing scripts, assertion failures, process
errors and timeouts remain failures; there is no automatic missing-file exclusion.
The original `pnpm contracts:check` is retained, but cannot all be used as the
public gate once operator documents/workflows/evidence are removed. Exclusions:

- `scripts/check-deployment-readiness-contract.ts`: Requires removed automatic production workflow and private deployment checklist.
- `scripts/check-release-deploy-contract.ts`: Requires private deployment checklist and managed release operations.
- `scripts/check-usage-unknown-cost-audit-contract.ts`: Requires private deployment checklist.
- `scripts/check-workspaces-home-contract.ts`: Requires private team parity plan.
- `scripts/check-auth-google-contract.ts`: Requires private deployment and Railway operations guides.
- `scripts/check-package-script-runner-contract.ts`: Asserts historical root README operator instructions; root README is being replaced for source publication.
- `scripts/check-automation-heartbeat-contract.ts`: Requires private automation configuration or generated operator evidence; not a source-only gate.
- `scripts/check-automation-work-order-parity.ts`: Requires private automation configuration or generated operator evidence; not a source-only gate.
- `scripts/check-automation-operator-jsonl.ts`: Requires private automation configuration or generated operator evidence; not a source-only gate.
- `scripts/build-automation-operator-dispatch.ts`: Requires private automation configuration or generated operator evidence; not a source-only gate.
- `scripts/build-automation-operator-dispatch-report.ts`: Requires private automation configuration or generated operator evidence; not a source-only gate.
- `scripts/check-automation-runtime-remediation-plan.ts`: Requires private automation configuration or generated operator evidence; not a source-only gate.
- `scripts/check-automation-runtime-remediation-status.ts`: Requires private automation configuration or generated operator evidence; not a source-only gate.
- `scripts/check-automation-runtime-blocker-resolution-receipt.ts`: Requires private automation configuration or generated operator evidence; not a source-only gate.
- `scripts/check-automation-execution-status-overrides.ts`: Requires private automation configuration or generated operator evidence; not a source-only gate.

The remaining contracts include source/API, OpenAPI, accounting, SDK, product
navigation and deterministic jsdom/fixture checks. Generated fixture artifacts
are local test outputs, not production acceptance evidence.

## Optional preflight / revalidation source

`production-preflight.ts` and `revalidate-production-evidence.ts` are retained
for operators to adapt, not invoked by any shipped workflow. Their network paths
fail closed unless `ENABLE_PRODUCTION_OPERATIONS=true` and **all** explicit
`OPERATIONS_*` targets below are configured. Reserved examples cannot enable
operations. No cloud tokens are provided here and no secrets are changed by these
scripts. The database check retains exact target pinning, verify-full TLS and a
read-only transaction; migration receipts retain checksum/commit binding and
actual acceptance timestamps. Worker name, account, auth origin and Hyperdrive
must match explicitly selected resources before any provider request.

Configuration inventory (examples only; do not execute against them):

```text
ENABLE_PRODUCTION_OPERATIONS=false
OPERATIONS_REPOSITORY=wheelrouter/wheelrouter
OPERATIONS_ACCOUNT_ID=00000000000000000000000000000000
OPERATIONS_DATABASE_HOST=postgres.example.com
OPERATIONS_DATABASE_NAME=wheelrouter
OPERATIONS_PREVIOUS_DATABASE_NAME=legacy_wheelrouter
OPERATIONS_WORKER_NAME=wheelrouter-example
OPERATIONS_AUTH_ORIGIN=https://wheelrouter.example.com
OPERATIONS_HYPERDRIVE_ID=00000000000000000000000000000000
```

An operator would additionally supply their own GitHub event/commit and tokens,
readonly database URL, accepted migration evidence and (for explicit rename
preparation only) Environment public key. CLI event trust checks still apply.
No deploy workflow template is executable by default; configure your own manual
release procedure and target `wrangler.jsonc` only after reviewing these checks.

## Known integration boundary

`scripts/check-ci-test-gates.ts` and `src/lib/ci-test-gates.test.ts` describe the
old private aggregate command and must be updated by the owner of those paths.
Do not skip that unit test: until updated, the full unit gate correctly fails.
The new public guard supplements security checks; it does not waive full tests.

- `scripts/check-personal-first-success-runtime-resolution-contract.ts` mixes
  source checks with latest private live-smoke artifact assertions; it remains
  an operator command, not a public source-only CI gate.
