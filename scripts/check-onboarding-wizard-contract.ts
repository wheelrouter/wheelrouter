import { containsSourceFragment } from './lib/source-contract'
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

// Onboarding wizard contract (sub-project A).
//
// Source string-match guard over the 5-step registration wizard. It encodes the
// security hardening checklist from docs/team/onboarding-wizard/A-security.md §7
// (one-time plaintext key isolated to POST /key-reveal, no-store, idempotent
// anti key-spray lock, least-privilege key, client memory only, session gate on
// every endpoint) plus the reachability/wiring the wizard depends on (register
// redirect, /onboarding auth guard, schema table, migration, i18n en+zh).
//
// It does NOT check visuals or runtime behavior — that is covered by the manual
// end-to-end verification. This contract protects the security-relevant string
// surface from silent regression.

type Assertion = {
  name: string;
  passed: boolean;
  value?: unknown;
};

const args = new Set(process.argv.slice(2));
const emitJson = args.has("--json");
const checkedAt = new Date().toISOString();
const jsonArtifactPath =
  ".artifacts/automation/openrouter-onboarding-wizard-contract.json";
const markdownArtifactPath =
  ".artifacts/automation/openrouter-onboarding-wizard-contract.md";
const csvArtifactPath =
  ".artifacts/automation/openrouter-onboarding-wizard-contract.csv";

const source = {
  stateRoute: readFileSync("src/routes/api/onboarding/state.ts", "utf8"),
  keyRevealRoute: readFileSync(
    "src/routes/api/onboarding/key-reveal.ts",
    "utf8",
  ),
  surveyRoute: readFileSync("src/routes/api/onboarding/survey.ts", "utf8"),
  completeRoute: readFileSync("src/routes/api/onboarding/complete.ts", "utf8"),
  paymentRoute: readFileSync(
    "src/routes/api/onboarding/payment-method-setup.ts",
    "utf8",
  ),
  onboardingServer: readFileSync("src/lib/onboarding.server.ts", "utf8"),
  wizardHook: readFileSync(
    "src/components/onboarding/use-wizard-state.ts",
    "utf8",
  ),
  stepApiKey: readFileSync("src/components/onboarding/StepApiKey.tsx", "utf8"),
  onboardingRoute: readFileSync("src/routes/onboarding.tsx", "utf8"),
  registerRoute: readFileSync("src/routes/register.tsx", "utf8"),
  authEntry: readFileSync("src/components/auth/auth-entry-dialog.tsx", "utf8"),
  billingServer: readFileSync("src/lib/billing.server.ts", "utf8"),
  schema: readFileSync("src/db/schema.ts", "utf8"),
  migration: readFileSync("drizzle/0050_onboarding_wizard.sql", "utf8"),
  i18n: readFileSync("src/lib/i18n.tsx", "utf8"),
  packageJson: readFileSync("package.json", "utf8"),
  checkContracts: readFileSync("scripts/check-contracts.ts", "utf8"),
};

const assertions: Array<Assertion> = [];

// --- R1: one-time plaintext key isolated to POST /key-reveal ---------------

// The generic state endpoint must never carry the plaintext key.
record(
  "state_endpoint_excludes_plaintext_key",
  includesAll(source.stateRoute, ["getOnboardingState", "NEVER contains"]) &&
    excludesAll(source.stateRoute, ["plaintextKey"]) &&
    includesAll(source.onboardingServer, ["NEVER contains the plaintext"]) &&
    excludesAll(pluckFn(source.onboardingServer, "getOnboardingState"), [
      "plaintextKey",
    ]),
  pick(source.stateRoute, "NEVER contains"),
);

record(
  "key_reveal_is_post_and_no_store",
  includesAll(source.keyRevealRoute, [
    "/api/onboarding/key-reveal",
    "POST: async",
    "revealOnboardingKey",
    "'Cache-Control': 'no-store'",
  ]),
  pick(source.keyRevealRoute, "no-store"),
);

// --- R5: idempotent / anti key-spray + least privilege ---------------------

record(
  "key_reveal_idempotent_row_lock",
  includesAll(source.onboardingServer, [
    "revealOnboardingKey",
    "db.transaction",
    ".for('update')",
    "locked?.onboardingKeyId",
    "revealed: false as const",
  ]),
  pick(source.onboardingServer, ".for('update')"),
);

record(
  "onboarding_key_is_least_privilege",
  includesAll(source.onboardingServer, [
    "createApiKeyForUserWithExecutor(",
    "tx,",
    "user.id,",
    "name: 'Onboarding key'",
    "canManageKeys is",
  ]) && excludesAll(source.onboardingServer, ["canManageKeys: true"]),
  pick(source.onboardingServer, "Onboarding key"),
);

// --- Client: plaintext held in memory only ---------------------------------

record(
  "client_holds_plaintext_in_memory_only",
  includesAll(source.wizardHook, [
    "useRef",
    "never written to localStorage/sessionStorage",
    "/api/onboarding/key-reveal",
  ]) &&
    includesAll(source.stepApiKey, ["useRef"]) &&
    excludesAll(source.wizardHook, ["localStorage.setItem", "sessionStorage.setItem"]) &&
    excludesAll(source.stepApiKey, ["localStorage.setItem", "sessionStorage.setItem"]),
  pick(source.wizardHook, "never written to localStorage"),
);

// --- Session gate on every endpoint ----------------------------------------

record(
  "all_endpoints_session_gated",
  includesAll(source.stateRoute, ["unauthorizedResponse"]) &&
    includesAll(source.keyRevealRoute, ["unauthorizedResponse"]) &&
    includesAll(source.surveyRoute, ["unauthorizedResponse"]) &&
    includesAll(source.completeRoute, ["unauthorizedResponse"]) &&
    includesAll(source.paymentRoute, ["unauthorizedResponse"]) &&
    includesAll(source.onboardingServer, [
      "requireSessionUser",
      "readCurrentSession",
      "status: 401",
    ]),
  pick(source.onboardingServer, "requireSessionUser"),
);

// --- Survey optional; complete idempotent ----------------------------------

record(
  "survey_is_optional_and_nullable",
  includesAll(source.surveyRoute, ["recordOnboardingSurvey", "optional"]) &&
    includesAll(source.onboardingServer, [
      "recordOnboardingSurvey",
      "normalizeSurveySource",
      "means the user",
    ]),
  pick(source.onboardingServer, "recordOnboardingSurvey"),
);

record(
  "complete_onboarding_is_idempotent",
  includesAll(source.onboardingServer, [
    "completeOnboarding",
    "Idempotent",
    "if (existing.completedAt)",
  ]),
  pick(source.onboardingServer, "if (existing.completedAt)"),
);

// --- Payment: Stripe-only + graceful skip + wizard redirect URLs -----------

record(
  "payment_step_skips_when_stripe_absent",
  includesAll(source.paymentRoute, [
    "createPaymentMethodSetupSessionForWizard",
    "skipped: true",
  ]) &&
    includesAll(source.billingServer, [
      "createPaymentMethodSetupSessionForWizard",
      "return { skipped: true }",
      "/onboarding?step=4&stripe=success",
      "/onboarding?step=3&stripe=cancelled",
    ]),
  pick(source.billingServer, "/onboarding?step=4&stripe=success"),
);

// --- Registration verification + current post-login home + wizard guard ---

record(
  "register_preserves_email_verification_and_post_login_home",
  includesAll(source.registerRoute, ['<AuthEntryDialog initialView="signUp"']) &&
    includesAll(source.authEntry, [
      "authClient.signIn.social({",
      "callbackURL: new URL('/dashboard#workspace-activity', window.location.origin).href",
      "await navigate({ to: '/dashboard', hash: 'workspace-activity' })",
      "callbackURL: '/login?verified=1'",
      "setNotice(t('authEntry.verifyEmail'))",
    ]),
  pick(source.authEntry, "callbackURL: '/login?verified=1'"),
);

record(
  "onboarding_route_guards_unauthenticated",
  includesAll(source.onboardingRoute, [
    "beforeLoad",
    "redirect",
    "to: '/login'",
  ]),
  pick(source.onboardingRoute, "to: '/login'"),
);

// --- Data model: table + migration -----------------------------------------

record(
  "schema_defines_user_onboarding_table",
  includesAll(source.schema, [
    "userOnboarding",
    '"user_onboarding"',
    "onboardingKeyId",
    "completedAt",
    "user_onboarding_user_id_idx",
  ]),
  pick(source.schema, "userOnboarding"),
);

record(
  "migration_creates_user_onboarding_table",
  includesAll(source.migration, [
    'CREATE TABLE IF NOT EXISTS "user_onboarding"',
    '"onboarding_key_id" text',
    '"completed_at" timestamp',
    'UNIQUE ("user_id")',
  ]),
  pick(source.migration, "user_onboarding"),
);

// --- i18n: en + zh-CN parity for wizard copy -------------------------------

record(
  "wizard_copy_is_localized_en_and_zh",
  includesAll(source.i18n, [
    '"onboarding.step5.headline": "You\'re all set!"',
    '"onboarding.step5.headline": "全部就绪！"',
    '"onboarding.step1.individual"',
    '"onboarding.common.skip"',
  ]),
  pick(source.i18n, '"onboarding.step5.headline"'),
);

// --- Registration into the contract suite -----------------------------------

record(
  "package_exposes_onboarding_contract",
  includesAll(source.packageJson, [
    '"onboarding-wizard:check"',
    "scripts/check-onboarding-wizard-contract.ts --json",
  ]),
  pick(source.packageJson, "onboarding-wizard:check"),
);

record(
  "contract_aggregator_runs_onboarding_contract",
  includesAll(source.checkContracts, [
    "Onboarding wizard contract",
    "scripts/check-onboarding-wizard-contract.ts",
  ]),
  pick(source.checkContracts, "Onboarding wizard contract"),
);

const failedAssertions = assertions.filter((assertion) => !assertion.passed);
const artifact = {
  artifact_paths: {
    csv: csvArtifactPath,
    json: jsonArtifactPath,
    markdown: markdownArtifactPath,
  },
  assertions,
  automation_id: "openrouter",
  checked_at: checkedAt,
  entry_urls: [
    "/onboarding",
    "/api/onboarding/state",
    "/api/onboarding/key-reveal",
  ],
  object: "onboarding_wizard_contract",
  ready: failedAssertions.length === 0,
  status: failedAssertions.length === 0 ? "passed" : "failed",
  summary: {
    failed_assertions: failedAssertions.length,
    passed_assertions: assertions.length - failedAssertions.length,
    total_assertions: assertions.length,
  },
};

if (!args.has("--no-artifacts")) writeArtifacts(artifact);

if (emitJson) {
  process.stdout.write(`${JSON.stringify(artifact, null, 2)}\n`);
} else {
  process.stdout.write(
    `onboarding-wizard contract ${artifact.status}: ${artifact.summary.passed_assertions}/${artifact.summary.total_assertions} assertions passed\n`,
  );
}

if (!artifact.ready) {
  process.exitCode = 1;
}

function record(name: string, passed: boolean, value?: unknown) {
  assertions.push({ name, passed, value });
}

function includesAll(sourceText: string, needles: Array<string>) {
  return needles.every((needle) => containsSourceFragment(sourceText, needle));
}

function excludesAll(sourceText: string, needles: Array<string>) {
  return needles.every((needle) => !sourceText.includes(needle));
}

function pick(sourceText: string, needle: string) {
  const index = sourceText.indexOf(needle);

  if (index === -1) {
    return null;
  }

  return sourceText.slice(Math.max(0, index - 80), index + needle.length + 160);
}

// Extract a single named function/const block so a negative assertion can be
// scoped to just that function instead of the whole file.
function pluckFn(sourceText: string, fnName: string) {
  const index = sourceText.indexOf(fnName);
  if (index === -1) return "";
  return sourceText.slice(index, index + 1200);
}

function writeArtifacts(value: typeof artifact) {
  writeJson(jsonArtifactPath, value);
  writeMarkdown(markdownArtifactPath, value);
  writeCsv(csvArtifactPath, value.assertions);
}

function writeJson(path: string, value: unknown) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`);
}

function writeMarkdown(path: string, value: typeof artifact) {
  const lines = [
    "# Onboarding Wizard Contract",
    "",
    `- Status: ${value.status}`,
    `- Checked at: ${value.checked_at}`,
    `- Assertions: ${value.summary.passed_assertions}/${value.summary.total_assertions}`,
    "",
    "| Assertion | Passed |",
    "| --- | --- |",
    ...value.assertions.map(
      (assertion) => `| ${assertion.name} | ${assertion.passed ? "yes" : "no"} |`,
    ),
    "",
  ];

  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, `${lines.join("\n")}\n`);
}

function writeCsv(path: string, value: Array<Assertion>) {
  const rows = [
    "name,passed",
    ...value.map(
      (assertion) => `${escapeCsv(assertion.name)},${assertion.passed}`,
    ),
  ];

  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, `${rows.join("\n")}\n`);
}

function escapeCsv(value: string) {
  return `"${value.replaceAll('"', '""')}"`;
}
