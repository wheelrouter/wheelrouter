import { readFileSync } from "node:fs";

// Cloudflare Workers is the live deployment path. railway.json and render.yaml
// are retained as historical Node/Nitro manifests (see the headers in those
// files); their assertions below stay so the retired shape cannot silently rot.
const wranglerText = readFileSync("wrangler.jsonc", "utf8");
const productionWorkflow = readFileSync(".github/workflows/deploy.yml", "utf8");
const wrangler = parseJsonc(wranglerText) as {
  compatibility_date?: unknown;
  compatibility_flags?: unknown;
  hyperdrive?: unknown;
  main?: unknown;
  name?: unknown;
  observability?: { enabled?: unknown };
  vars?: Record<string, unknown>;
};
const cloudflareWorker = readFileSync("src/cloudflare-worker.ts", "utf8");
const railway = JSON.parse(readFileSync("railway.json", "utf8")) as {
  deploy?: Record<string, unknown>;
};
const render = readFileSync("render.yaml", "utf8");
const ci = readFileSync(".github/workflows/ci.yml", "utf8");
const packageJson = JSON.parse(readFileSync("package.json", "utf8")) as {
  scripts?: Record<string, string>;
};
const healthRoute = readFileSync("src/routes/api/health.ts", "utf8");
const readinessRoute = readFileSync("src/routes/api/readiness.ts", "utf8");
const healthHandler = readFileSync(
  "src/lib/deployment-health.server.ts",
  "utf8",
);
const productionSmoke = readFileSync(
  "scripts/smoke/production-server.ts",
  "utf8",
);
const releaseGate = readFileSync("scripts/check-release-gate.ts", "utf8");
const hostedDeploymentSmoke = readFileSync(
  "scripts/smoke/hosted-deployment.ts",
  "utf8",
);
const migrationRunner = readFileSync(
  "scripts/apply-sql-migrations.mjs",
  "utf8",
);
const migrationRunnerTypeScript = readFileSync(
  "scripts/apply-sql-migrations.ts",
  "utf8",
);
const productionEnvExample = readFileSync(".env.production.example", "utf8");
const deploymentChecklist = readFileSync(
  "docs/deployment-checklist.md",
  "utf8",
);

const failures: Array<string> = [];
const deploy = railway.deploy ?? {};
const hyperdriveBindings = Array.isArray(wrangler.hyperdrive)
  ? (wrangler.hyperdrive as Array<Record<string, unknown>>)
  : [];
const hyperdrive = hyperdriveBindings.find(
  (binding) => binding.binding === "HYPERDRIVE",
);
const compatibilityFlags = Array.isArray(wrangler.compatibility_flags)
  ? (wrangler.compatibility_flags as Array<unknown>)
  : [];
const workerAuthUrl = readWorkerAuthOrigin(wrangler.vars?.BETTER_AUTH_URL);
const buildStep = readCiStep("Build");
const migrationStep = readCiStep("Apply migrations to CI PostgreSQL");
const productionSmokeStep = readCiStep(
  "Smoke production server against CI PostgreSQL",
);

expect(
  wrangler.name === "wheelrouter" &&
    wrangler.main === "src/cloudflare-worker.ts",
  "The Cloudflare Worker must keep its published name and the request-scoped database entrypoint.",
);
expect(
  compatibilityFlags.includes("nodejs_compat"),
  "The Worker needs nodejs_compat: cloudflare-worker.ts uses node:async_hooks and the pg driver.",
);
expect(
  typeof wrangler.compatibility_date === "string" &&
    /^\d{4}-\d{2}-\d{2}$/.test(wrangler.compatibility_date),
  "The Worker must pin an explicit compatibility_date so runtime behavior is reproducible.",
);
expect(
  Boolean(hyperdrive) &&
    typeof hyperdrive?.id === "string" &&
    hyperdrive.id.trim().length > 0,
  "The Worker must bind a Hyperdrive instance as HYPERDRIVE; it is the only database path in the Workers runtime.",
);
expect(
  cloudflareWorker.includes("environment.HYPERDRIVE.connectionString") &&
    cloudflareWorker.includes("runWithRequestDatabase"),
  "The Worker entrypoint must open a request-scoped connection from the HYPERDRIVE binding.",
);
expect(
  cloudflareWorker.includes(
    "createCloudflareProviderChannelSecretStoreReader(environment)",
  ) &&
    cloudflareWorker.includes("runWithProviderChannelSecretStoreReader(") &&
    cloudflareWorker.includes(
      "runWithProviderChannelSecretStoreReader(\n        providerChannelSecretStoreReader,",
    ) &&
    cloudflareWorker.includes("PROVIDER_CHANNEL_SECRET_BINDINGS?: string") &&
    cloudflareWorker.includes("[binding: string]: unknown"),
  "The Worker must make optional dynamic Provider Channel secret bindings available through a request-scoped reader.",
);
expect(
    cloudflareWorker.indexOf("return runWithBackgroundTasks(") <
      cloudflareWorker.indexOf("() => runWithRequestDatabase(") &&
    cloudflareWorker.includes(
      "() => runWithRequestDatabase(\n      environment.HYPERDRIVE.connectionString,\n      async () => runWithProviderChannelSecretStoreReader(",
    ),
  "The Provider Channel secret reader must preserve the existing background-task and request-database contexts.",
);
expect(
  wrangler.vars?.PROVIDER_CHANNEL_SECRET_BINDINGS === undefined &&
    !wranglerText.includes("PROVIDER_CHANNEL_SECRET_BINDINGS") &&
    !cloudflareWorker.includes("PROVIDER_CHANNEL_SECRET_BINDINGS:") &&
    !cloudflareWorker.includes("secretStoreId"),
  "Provider Channel secret bindings must remain optional and must not embed a store id or secret value in source or wrangler.jsonc; missing or malformed runtime configuration is delegated unchanged to the fail-closed reader factory.",
);
expect(
  packageJson.scripts?.["provider-channel-secret-store:check"] ===
      "tsx scripts/check-provider-channel-secret-store-config.ts" &&
    deploymentChecklist.includes("provider-channel-secret-store:check") &&
    deploymentChecklist.includes("--require-configured") &&
    deploymentChecklist.includes("secrets_store_secrets"),
  "Provider Channel Secrets Store configuration must have a documented, offline, fail-closed preflight.",
);
expect(
  packageJson.scripts?.["chat-room-retention-scheduler:check"] ===
      "tsx scripts/check-chat-room-retention-scheduler-config.ts" &&
    deploymentChecklist.includes("chat-room-retention-scheduler:check") &&
    deploymentChecklist.includes("--require-enabled") &&
    deploymentChecklist.includes("dotenv -e .env.production") &&
    deploymentChecklist.includes("policy owners") &&
    deploymentChecklist.includes("performs no cleanup, network") &&
    deploymentChecklist.includes(
      "never prints\n`CHAT_ROOM_RETENTION_SCHEDULER_SECRET`",
    ),
  "Chat room retention scheduler configuration must have a documented, offline, secret-safe preflight.",
);
expect(
  workerAuthUrl !== null &&
    workerAuthUrl.protocol === "https:" &&
    workerAuthUrl.origin === String(wrangler.vars?.BETTER_AUTH_URL ?? ""),
  "wrangler vars.BETTER_AUTH_URL must be a bare public HTTPS origin; resolvePublicAppUrl throws on a path, query, or credentials and Better Auth would fail to boot.",
);
expect(
  wrangler.observability !== undefined &&
    wrangler.observability.enabled === true,
  "Worker observability must stay enabled so deployed-commit and error triage remain possible.",
);
expect(
  typeof packageJson.scripts?.["build:cloudflare"] === "string" &&
    packageJson.scripts["build:cloudflare"].includes(
      "vite.cloudflare.config.ts",
    ) &&
    typeof packageJson.scripts["cloudflare:dry-run"] === "string" &&
    packageJson.scripts["cloudflare:dry-run"].includes("--dry-run"),
  "The Cloudflare build and a deploy dry-run must remain runnable package scripts.",
);
expect(
  healthHandler.includes("DEPLOYMENT_GIT_COMMIT"),
  "Cloudflare has no platform-injected commit variable, so the health handler must accept the platform-neutral DEPLOYMENT_GIT_COMMIT.",
);

expect(
  deploy.healthcheckPath === "/api/readiness",
  "Railway should switch traffic only after /api/readiness succeeds.",
);
expect(
  typeof deploy.healthcheckTimeout === "number" &&
    deploy.healthcheckTimeout >= 60,
  "Railway healthcheck timeout should allow the production server to start.",
);
expect(
  deploy.restartPolicyType === "ON_FAILURE",
  "Railway should restart crashed deployments.",
);
expect(
  typeof deploy.restartPolicyMaxRetries === "number" &&
    deploy.restartPolicyMaxRetries >= 1,
  "Railway should retry failed processes at least once.",
);
expect(
  render.includes("plan: free") &&
    render.includes("region: singapore") &&
    render.includes("branch: codex") &&
    render.includes("autoDeployTrigger: checksPass") &&
    !render.includes("maxShutdownDelaySeconds"),
  "Render free tier should deploy the codex branch only after GitHub checks pass without unsupported shutdown-delay settings.",
);
expect(
  render.includes("healthCheckPath: /api/readiness") &&
    render.includes("DATABASE_URL") &&
    render.includes("MIGRATION_DATABASE_URL") &&
    render.includes("sync: false"),
  "Render should use readiness plus separate platform-managed app and migration database secrets.",
);
expect(
  render.includes(
    "startCommand: node scripts/apply-sql-migrations.mjs && node .output/server/index.mjs",
  ),
  "Render free services should apply migrations before starting Nitro.",
);
expect(
  productionEnvExample.includes("DATABASE_URL=") &&
    productionEnvExample.includes("MIGRATION_DATABASE_URL=") &&
    productionEnvExample.includes("pooled-host") &&
    productionEnvExample.includes("direct-host") &&
    productionEnvExample.includes("sslmode=verify-full"),
  "The production environment template should distinguish pooled runtime and direct migration connections with verified TLS.",
);
expect(
  deploymentChecklist.includes("MIGRATION_DATABASE_URL") &&
    deploymentChecklist.includes(
      "NODE_ENV=production node scripts/apply-sql-migrations.mjs",
    ) &&
    !deploymentChecklist.includes("npm run db:migrate"),
  "The deployment checklist should require the direct migration URL and the production migration runner.",
);
expect(
  deploymentChecklist.includes(
    "wrangler secret put WORKSPACE_INVITATION_ENCRYPTION_KEY",
  ) && productionEnvExample.includes("WORKSPACE_INVITATION_ENCRYPTION_KEY="),
  "Workspace invitation encryption must use a dedicated deployment secret.",
);
expect(
  productionEnvExample.includes('MANAGED_RECOVERY_ENABLED="false"') &&
    productionEnvExample.includes('MANAGED_RECOVERY_BATCH_LIMIT="50"') &&
    packageJson.scripts?.["managed-recovery-scheduler:check"] ===
      "tsx scripts/check-managed-recovery-scheduler-config.ts" &&
    deploymentChecklist.includes("pnpm managed-recovery-scheduler:check") &&
    deploymentChecklist.includes("Authorization: Bearer") &&
    deploymentChecklist.includes("production schedule automatically"),
  "Managed recovery scheduling must stay default-off, bounded, secret-header authenticated, and preflightable without installing a schedule.",
);
expect(
  productionEnvExample.includes(
    'SUB2API_MANAGED_NATIVE_POLICY_EVIDENCE_ENABLED="false"',
  ) &&
    productionEnvExample.includes(
      'SUB2API_MANAGED_NATIVE_POLICY_SNAPSHOT_SHA256=""',
    ) &&
    packageJson.scripts?.["managed-native-policy-evidence:check"] ===
      "tsx scripts/check-managed-native-policy-evidence.ts" &&
    deploymentChecklist.includes("pnpm managed-native-policy-evidence:check") &&
    deploymentChecklist.includes("blocks managed text inference before token reservation"),
  "Managed native price/limit evidence must stay default-off, checksum-pinned, exact-binding, and secret-free preflightable.",
);
expect(
  productionEnvExample.includes(
    'MANAGED_NATIVE_CHECKOUT_ENABLED="false"',
  ) &&
    productionEnvExample.includes(
      'MANAGED_NATIVE_CHECKOUT_ACCEPTANCE_REF=""',
    ) &&
    productionEnvExample.includes('MANAGED_SAVED_CARD_ACCEPTANCE_REF=""') &&
    packageJson.scripts?.["managed-native-checkout:check"] ===
      "tsx scripts/check-managed-native-checkout-config.ts" &&
    deploymentChecklist.includes("pnpm managed-native-checkout:check") &&
    deploymentChecklist.includes(
      "Enabling only\n`SUB2API_MANAGED_ENABLED` leaves ordinary Checkout on the WheelRouter ledger",
    ),
  "Managed native Checkout must stay independent, default-off, acceptance-gated, environment-bound, and secret-free preflightable.",
);
expect(
  productionEnvExample.includes('OFF_SESSION_AUTO_TOP_UP_ENABLED="false"') &&
    productionEnvExample.includes(
      'OFF_SESSION_AUTO_TOP_UP_LIVE_ENABLED="false"',
    ) &&
    productionEnvExample.includes(
      'OFF_SESSION_AUTO_TOP_UP_ENVIRONMENT="live"',
    ) &&
    productionEnvExample.includes(
      'OFF_SESSION_AUTO_TOP_UP_ACCEPTANCE_REF=""',
    ) &&
    packageJson.scripts?.["off-session-auto-top-up:check"] ===
      "tsx scripts/check-off-session-auto-top-up-config.ts" &&
    deploymentChecklist.includes("pnpm off-session-auto-top-up:check"),
  "Off-session auto top-up must stay independently default-off, acceptance-gated, environment-bound, and secret-free preflightable.",
);
expect(
  productionEnvExample.includes('MANAGED_SANDBOX_ACCEPTANCE_REF=""') &&
    productionEnvExample.includes('MANAGED_AUTHENTICATED_ACCEPTANCE_REF=""') &&
    productionEnvExample.includes('MANAGED_IMAGE_ACCEPTANCE_REF=""') &&
    productionEnvExample.includes('MANAGED_SANDBOX_ACCEPTANCE_ARTIFACT_JSON=""') &&
    productionEnvExample.includes('MANAGED_AUTHENTICATED_ACCEPTANCE_ARTIFACT_JSON=""') &&
    productionEnvExample.includes('MANAGED_IMAGE_ACCEPTANCE_ARTIFACT_JSON=""') &&
    productionEnvExample.includes('MANAGED_ACCEPTANCE_EVIDENCE_MANIFEST_JSON=""') &&
    productionEnvExample.includes('MANAGED_ACCEPTANCE_EVIDENCE_MANIFEST_SHA256=""') &&
    packageJson.scripts?.["managed-acceptance-evidence:check"] ===
      "tsx scripts/check-managed-acceptance-evidence.ts" &&
    packageJson.scripts?.["managed-release:check"] ===
      "tsx scripts/check-managed-release-readiness.ts" &&
    deploymentChecklist.includes("pnpm managed-release:check") &&
    deploymentChecklist.includes("reference string is not") &&
    deploymentChecklist.includes("wheelrouter.managed-acceptance-evidence.v1") &&
    deploymentChecklist.includes("--authenticated-file") &&
    deploymentChecklist.includes("performs no network, database"),
  "Aggregate managed release readiness must require all independent gates and remain secret-free, read-only, and acceptance-evidence-bound.",
);
expect(
  productionEnvExample.includes('MANAGED_COMMERCIAL_POLICY_ENABLED="false"') &&
    productionEnvExample.includes('MANAGED_COMMERCIAL_POLICY_JSON=""') &&
    packageJson.scripts?.["managed-commercial-policy:check"] ===
      "tsx scripts/check-managed-commercial-policy.ts" &&
    packageJson.scripts?.["managed-acceptance-artifact:check"] ===
      "tsx scripts/check-managed-acceptance-artifact.ts" &&
    packageJson.scripts?.["managed-acceptance-evidence:build"] ===
      "tsx scripts/build-managed-acceptance-evidence.ts" &&
    deploymentChecklist.includes("pnpm managed-commercial-policy:check") &&
    deploymentChecklist.includes("pnpm managed-acceptance-artifact:check") &&
    deploymentChecklist.includes("pnpm managed-acceptance-evidence:build"),
  "Managed commercial policy and acceptance artifact import must remain explicit, default-off, and operator-checkable.",
);
expect(
  productionEnvExample.includes('INDEPENDENT_CANDIDATE_ID="wheelrouter-independent"') &&
    productionEnvExample.includes('INDEPENDENT_CANDIDATE_TRACK="R"') &&
    productionEnvExample.includes('INDEPENDENT_CANDIDATE_DATABASE_URL=""') &&
    productionEnvExample.includes('INDEPENDENT_CANDIDATE_REDIS_URL=""') &&
    productionEnvExample.includes('INDEPENDENT_CANDIDATE_SESSION_SECRET=""') &&
    packageJson.scripts?.["independent-candidate:isolation"] ===
      "tsx scripts/check-independent-candidate-isolation.ts" &&
    packageJson.scripts?.["independent-candidate:bootstrap"] ===
      "tsx scripts/check-independent-candidate-runtime-bootstrap.ts" &&
    packageJson.scripts?.["independent-candidate:go:check"] ===
      "cd services/independent-candidate && go test ./... && go vet ./..." &&
    packageJson.scripts?.["independent-candidate:web:check"] ===
      "tsc -p services/independent-candidate/web/tsconfig.json && vitest run --config services/independent-candidate/web/vitest.config.ts && vitest run src/lib/independent-candidate-web-shell-contract.test.ts && vite build --config services/independent-candidate/web/vite.config.ts" &&
    packageJson.scripts?.["independent-candidate:go:readiness:check"] ===
      "cd services/independent-candidate && go test ./internal/runtime -run 'Readiness|BootstrapObservation'" &&
    deploymentChecklist.includes("pnpm independent-candidate:isolation") &&
    deploymentChecklist.includes("pnpm independent-candidate:bootstrap -- --file") &&
    deploymentChecklist.includes("pnpm independent-candidate:go:readiness:check") &&
    deploymentChecklist.includes("pnpm independent-candidate:go:check") &&
    deploymentChecklist.includes("pnpm independent-candidate:web:check") &&
    deploymentChecklist.includes("HTTP 503 `not_ready`"),
  "The R-track candidate must stay blocked until its isolated resource boundary and read-only bootstrap contract pass.",
);
expect(
  packageJson.scripts?.["usage-unknown-cost:audit"] ===
      "tsx scripts/audit-usage-unknown-cost.ts" &&
    packageJson.scripts?.["usage-unknown-cost:repair-plan"] ===
      "tsx scripts/build-usage-unknown-cost-repair-plan.ts" &&
    deploymentChecklist.includes("pnpm usage-unknown-cost:audit") &&
    deploymentChecklist.includes("pnpm usage-unknown-cost:repair-plan") &&
    deploymentChecklist.includes("--evidence-sha256=<exact-file-sha256>") &&
    deploymentChecklist.includes("never rewrites cost evidence"),
  "Historical false-zero and unknown-cost evidence must have a bounded, read-only operator audit and checksum-pinned repair proposal.",
);
expect(
  migrationRunner.includes("process.env.NODE_ENV === 'production'") &&
    migrationRunner.includes(
      "MIGRATION_DATABASE_URL is required in production",
    ),
  "Production migrations should require a direct URL instead of falling back to the pooled runtime URL.",
);
expect(
  [migrationRunner, migrationRunnerTypeScript].every(
    (runner) =>
      runner.indexOf("'0099_fusion_runs.sql'") <
        runner.indexOf("'0100_provider_channel_billing_attribution.sql'") &&
      runner.indexOf("'0100_provider_channel_billing_attribution.sql'") <
        runner.indexOf("'0101_observability_delivery_events.sql'") &&
      runner.indexOf("'0101_observability_delivery_events.sql'") <
        runner.indexOf(
          "'0102_observability_destination_audit_events.sql'",
        ) &&
      runner.indexOf("'0102_observability_destination_audit_events.sql'") <
        runner.indexOf("'0103_usage_guardrail_audit_counts.sql'"),
  ) &&
    packageJson.scripts?.["observability-destination-audit-schema:check"] ===
      "tsx scripts/check-observability-destination-audit-events-schema-contract.ts" &&
    packageJson.scripts?.["usage-guardrail-audit-schema:check"] ===
      "tsx scripts/check-usage-guardrail-audit-schema-contract.ts",
  "Both SQL migration runners must append the Observability destination audit and aggregate guardrail audit migrations after 0099-0101, with both static schema contracts available to readiness checks.",
);
expect(
  migrationRunner.includes("rejectUnauthorized: true") &&
    migrationRunner.includes("set('sslmode', 'verify-full')") &&
    migrationRunner.includes("delete('uselibpqcompat')") &&
    migrationRunner.includes(
      "if (transactional) await client.query('begin')",
    ) &&
    migrationRunner.includes(
      "await client.query('savepoint migration_statement')",
    ) &&
    migrationRunner.includes(
      "if (transactional) await client.query('commit')",
    ) &&
    migrationRunner.includes(
      "if (transactional) await client.query('rollback')",
    ) &&
    migrationRunner.includes("isTransactionCompatibleMigration") &&
    migrationRunner.includes("nonTransactionalMigrations") &&
    migrationRunner.includes("is not explicitly allowlisted"),
  "Remote migrations should verify TLS and atomically commit compatible migration files with their ledger record.",
);
expect(
  healthRoute.includes("createFileRoute('/api/health')") &&
    healthHandler.includes("object: 'deployment_liveness'") &&
    healthHandler.includes("RENDER_GIT_COMMIT") &&
    healthHandler.includes("RAILWAY_GIT_COMMIT_SHA"),
  "The liveness endpoint should remain public, database-independent, and identify the deployed commit.",
);
expect(
  readinessRoute.includes("createFileRoute('/api/readiness')") &&
    healthHandler.includes("'0087_responses_unknown_cost.sql'") &&
    healthHandler.includes('from "_ai_gateway_migrations"') &&
    healthHandler.includes("schemaReady") &&
    healthHandler.includes("status: 503"),
  "The readiness endpoint should verify the required schema migration and fail closed.",
);
expect(
  productionSmoke.includes("probe(`${baseUrl}/api/health`)") &&
    productionSmoke.includes("probe(`${baseUrl}/api/readiness`)") &&
    productionSmoke.includes("production_readiness_verifies_database") &&
    productionSmoke.includes(
      "production_readiness_fails_closed_without_database",
    ) &&
    productionSmoke.includes("unavailableReadiness.status === 503"),
  "The production server smoke should exercise healthy and unavailable database readiness.",
);
expect(
  releaseGate.includes("label: 'Application TypeScript'") &&
    releaseGate.includes("label: 'Scripts TypeScript'") &&
    releaseGate.includes("label: 'Production server smoke'") &&
    releaseGate.includes("label: 'Hosted deployment readiness'") &&
    releaseGate.includes("script: 'scripts/smoke/hosted-deployment.ts'"),
  "The release gate should typecheck both projects and verify local plus hosted readiness.",
);
expect(
  hostedDeploymentSmoke.includes("waitForProbe('/api/health'") &&
    hostedDeploymentSmoke.includes("waitForProbe('/api/readiness'") &&
    hostedDeploymentSmoke.includes("checks.database === 'ready'") &&
    hostedDeploymentSmoke.includes("checks.server === 'ready'") &&
    hostedDeploymentSmoke.includes("'/api/auth/get-session'") &&
    hostedDeploymentSmoke.includes("'/api/chat/completions'") &&
    hostedDeploymentSmoke.includes(
      "'hosted_first_party_chat_rejects_missing_session'",
    ) &&
    hostedDeploymentSmoke.includes("firstPartyChat.status === 401") &&
    hostedDeploymentSmoke.includes(
      "firstPartyChat.cacheControl.includes('no-store')",
    ) &&
    hostedDeploymentSmoke.includes("HOSTED_DEPLOYMENT_EXPECT_GOOGLE_OAUTH") &&
    hostedDeploymentSmoke.includes("HOSTED_DEPLOYMENT_EXPECT_COMMIT") &&
    hostedDeploymentSmoke.includes("readExpectedDeploymentCommit") &&
    hostedDeploymentSmoke.includes("matchesExpectedDeploymentCommit") &&
    hostedDeploymentSmoke.includes("'/api/auth/callback/google'"),
  "The hosted deployment smoke should require liveness, database-backed readiness, the auth handler, the first-party Chat session boundary, the expected commit, and an optional Google callback-origin probe.",
);
expect(
  ci.includes("run: pnpm typecheck:all") &&
    ci.includes("run: pnpm deployment-readiness:check") &&
    ci.includes("services:\n      postgres:") &&
    ci.includes("image: postgres:16") &&
    ci.includes("POSTGRES_DB: wheelrouter") &&
    ci.includes("pg_isready -U postgres -d wheelrouter") &&
    ci.includes("permissions:\n  contents: read") &&
    ci.includes("timeout-minutes: 25") &&
    ci.includes("      - codex") &&
    ci.includes("Check deterministic compatibility contracts") &&
    !ci.includes("continue-on-error: true") &&
    ci.indexOf("run: pnpm build") < ci.indexOf("run: pnpm contracts:check"),
  "CI must require healthy PostgreSQL and block on deterministic compatibility contracts.",
);
expect(
  buildStep.includes("run: pnpm build") &&
    !buildStep.includes("continue-on-error: true"),
  "The CI production build must remain a blocking step.",
);
expect(
  migrationStep.includes("run: node scripts/apply-sql-migrations.mjs") &&
    migrationStep.includes(
      "DATABASE_URL: postgresql://postgres:postgres@127.0.0.1:5432/wheelrouter",
    ) &&
    migrationStep.includes(
      "MIGRATION_DATABASE_URL: postgresql://postgres:postgres@127.0.0.1:5432/wheelrouter",
    ) &&
    !migrationStep.includes("continue-on-error: true"),
  "CI migrations must block on the same PostgreSQL service used by the runtime smoke.",
);
expect(
  productionSmokeStep.includes("run: pnpm production-server:smoke") &&
    productionSmokeStep.includes(
      "DATABASE_URL: postgresql://postgres:postgres@127.0.0.1:5432/wheelrouter",
    ) &&
    productionSmokeStep.includes("BETTER_AUTH_SECRET:") &&
    productionSmokeStep.includes("BYOK_ENCRYPTION_KEY:") &&
    productionSmokeStep.includes("OBSERVABILITY_ENCRYPTION_KEY:") &&
    productionSmokeStep.includes("WORKSPACE_INVITATION_ENCRYPTION_KEY:") &&
    !productionSmokeStep.includes("continue-on-error: true"),
  "The production smoke must block on migrated PostgreSQL with required runtime secrets.",
);
expect(
  ci.indexOf("      - name: Apply migrations to CI PostgreSQL") <
    ci.indexOf("      - name: Run unit tests") &&
    readCiStep("Run unit tests").includes(
      "WORKSPACE_INVITATION_TEST_DATABASE_URL: postgresql://postgres:postgres@127.0.0.1:5432/wheelrouter",
    ) &&
    ci.indexOf("      - name: Run unit tests") <
      ci.indexOf("      - name: Build") &&
    ci.indexOf("      - name: Build") <
      ci.indexOf("      - name: Smoke production server against CI PostgreSQL"),
  "CI must migrate before the opt-in PostgreSQL invitation tests, then build and smoke the production server.",
);
expect(
  readCiStep("Build Cloudflare Worker").includes(
    "run: pnpm build:cloudflare",
  ) &&
    readCiStep("Validate Cloudflare Worker package without deploying").includes(
      "run: pnpm cloudflare:dry-run",
    ) &&
    ci.indexOf("run: pnpm build:cloudflare") <
      ci.indexOf("run: pnpm cloudflare:dry-run") &&
    productionWorkflow.includes("workflow_run:") &&
    productionWorkflow.includes("workflows: [CI]") &&
    productionWorkflow.includes("branches: [main]") &&
    productionWorkflow.includes("github.event.workflow_run.conclusion == 'success'") &&
    productionWorkflow.includes("HOSTED_DEPLOYMENT_EXPECT_COMMIT: ${{ github.event.workflow_run.head_sha }}") &&
    productionWorkflow.includes("run: pnpm smoke:hosted-deployment") &&
    ci.includes("run: node --import tsx scripts/check-ci-test-gates.ts"),
  "CI must validate Worker build/package and gate hosted verification on successful local acceptance.",
);
expect(
  packageJson.scripts?.["production-server:smoke"] ===
    "tsx scripts/smoke/production-server.ts --json",
  "The production-server smoke package script must execute the runtime smoke.",
);

if (failures.length > 0) {
  console.error("Deployment readiness contract failed:");
  for (const failure of failures) console.error(`- ${failure}`);
  process.exit(1);
}

console.log(
  JSON.stringify(
    {
      cloudflare: {
        auth_origin: workerAuthUrl?.origin ?? null,
        compatibility_date: wrangler.compatibility_date ?? null,
        hyperdrive_binding: hyperdrive?.binding ?? null,
        main: wrangler.main ?? null,
        worker: wrangler.name ?? null,
      },
      healthcheck_path: deploy.healthcheckPath,
      historical_targets: ["railway", "render"],
      object: "deployment_readiness_contract",
      render_region: "singapore",
      restart_policy: deploy.restartPolicyType,
      status: "passed",
    },
    null,
    2,
  ),
);

function expect(condition: boolean, message: string) {
  if (!condition) failures.push(message);
}

// wrangler.jsonc may legally carry comments. Strip them string-aware: a naive
// regex would corrupt the `https://` inside vars.BETTER_AUTH_URL.
function parseJsonc(text: string): unknown {
  let output = "";
  let inString = false;
  let inLineComment = false;
  let inBlockComment = false;

  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    const next = text[index + 1];

    if (inLineComment) {
      if (char === "\n") {
        inLineComment = false;
        output += char;
      }
      continue;
    }

    if (inBlockComment) {
      if (char === "*" && next === "/") {
        inBlockComment = false;
        index += 1;
      }
      continue;
    }

    if (inString) {
      output += char;
      if (char === "\\") {
        output += next ?? "";
        index += 1;
      } else if (char === '"') {
        inString = false;
      }
      continue;
    }

    if (char === '"') {
      inString = true;
      output += char;
      continue;
    }

    if (char === "/" && next === "/") {
      inLineComment = true;
      index += 1;
      continue;
    }

    if (char === "/" && next === "*") {
      inBlockComment = true;
      index += 1;
      continue;
    }

    output += char;
  }

  // Trailing commas are also legal in JSONC but not in JSON.
  return JSON.parse(output.replace(/,(\s*[}\]])/g, "$1"));
}

function readWorkerAuthOrigin(value: unknown) {
  if (typeof value !== "string" || !value.trim()) return null;

  try {
    return new URL(value);
  } catch {
    return null;
  }
}

function readCiStep(name: string) {
  const marker = `      - name: ${name}`;
  const start = ci.indexOf(marker);
  if (start < 0) return "";

  const next = ci.indexOf("\n      - name:", start + marker.length);
  return ci.slice(start, next < 0 ? ci.length : next);
}
