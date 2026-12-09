import { deleteFixtureUsers } from "../lib/delete-fixture-users";
import { seedControlledVerifiedAccount } from "./controlled-account";
import "./load-env.ts";

import { randomUUID } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { spawn } from "node:child_process";
import { setTimeout as delay } from "node:timers/promises";

import { and, count, eq, isNull, or } from "drizzle-orm";

import { findGatewayModel } from "#/lib/ai/models";
import { FIRST_PARTY_CHAT_KEY_NAME } from "#/lib/chat-key.server";
import {
  getAuthCookie,
  isAuthRuntimeUnavailableError,
  type AuthSmokeError,
} from "./auth.ts";
import { createSmokeManagementKeyRecord } from "./api-keys.ts";
import { baseUrl, configureFetchProxy } from "./http.ts";
import { smokeWorkspaceManagementApi } from "./workspaces.ts";

const { db } = await import("#/db");
const {
  account,
  apiKey,
  apiKeyAuditEvent,
  creditLedger,
  creditWallet,
  inferenceBillingRequest,
  inferenceBillingAttempt,
  userDataPolicy,
  session,
  usageEvent,
  user,
  verification,
  workspace,
} = await import("#/db/schema");

type Assertion = {
  name: string;
  passed: boolean;
  value?: unknown;
};

type SmokeStatus = "blocked" | "failed" | "passed";

type CreditsSnapshot = {
  balanceMicroUsd: number | null;
  ok: boolean;
  totalCreditsMicroUsd: number | null;
  totalUsageMicroUsd: number | null;
};

const args = new Set(process.argv.slice(2));
const emitJson = args.has("--json");
const streamOutcomesOnly = args.has("--stream-outcomes-only");
if (streamOutcomesOnly && !args.has("--controlled-provider-fixture")) throw new Error("Stream outcome smoke requires the controlled provider fixture.");
const allowRuntimeBlockers = args.has("--allow-runtime-blockers");
const writeArtifacts = !args.has("--no-artifacts") && !streamOutcomesOnly;
const controlledProviderFixture = args.has("--controlled-provider-fixture");
const externallyManagedControlledProviderFixture =
  process.env.SMOKE_CONTROLLED_PROVIDER_APP_MANAGED === "1";
const checkedAt = new Date().toISOString();
const artifactStem = controlledProviderFixture
  ? "openrouter-personal-first-success-smoke"
  : "openrouter-personal-first-success-live-smoke";
const jsonArtifactPath = `.artifacts/automation/${artifactStem}.json`;
const markdownArtifactPath = `.artifacts/automation/${artifactStem}.md`;
const csvArtifactPath = `.artifacts/automation/${artifactStem}.csv`;
const viteDevCommand = [
  process.execPath,
  "node_modules/vite/bin/vite.js",
] as const;
const managedViteProbePath = "/api/auth/get-session";
const fakeProviderCommand = [
  process.execPath,
  "node_modules/tsx/dist/cli.mjs",
  "scripts/smoke/fake-openai-provider.ts",
] as const;

configureFetchProxy();

const assertions: Array<Assertion> = [];
const runtimeBlockers: Array<string> = [];
const postSuccessEvidence = {
  activity_aggregate_found: false,
  activity_event_found: false,
  activity_event_generation_id: null as string | null,
  activity_events_href: null as string | null,
  activity_href: null as string | null,
  activity_evidence_found: false,
  activity_model: null as string | null,
  billing_ledger_found: false,
  billing_ledger_href: null as string | null,
  billing_ledger_usage_event_id: null as string | null,
  credits_debit_total_micro_usd: null as number | null,
  credits_balance_after_micro_usd: null as number | null,
  credits_balance_before_micro_usd: null as number | null,
  credits_balance_delta_micro_usd: null as number | null,
  credits_delta_reconciled: false,
  credits_href: null as string | null,
  credits_total_credits_after_micro_usd: null as number | null,
  credits_total_credits_before_micro_usd: null as number | null,
  credits_total_usage_after_micro_usd: null as number | null,
  credits_total_usage_before_micro_usd: null as number | null,
  credits_total_usage_delta_micro_usd: null as number | null,
  credits_reconciled: false,
  credits_total_usage_micro_usd: null as number | null,
  created_api_key_id: null as string | null,
  create_receipt_workspace_id: null as string | null,
  current_key_href: null as string | null,
  current_key_usage_daily_micro_usd: null as number | null,
  current_key_usage_matches_generation: false,
  current_key_usage_micro_usd: null as number | null,
  expected_workspace_id: null as string | null,
  generation_id: null as string | null,
  generation_api_key_id: null as string | null,
  generation_debit_amount_micro_usd: null as number | null,
  generation_debit_balance_after_micro_usd: null as number | null,
  generation_debit_row_count: null as number | null,
  generation_debit_type: null as string | null,
  generation_error: null as string | null,
  generation_model: null as string | null,
  generation_metadata_href: null as string | null,
  generation_provider_name: null as string | null,
  generation_provider_request_id: null as string | null,
  generation_total_tokens: null as number | null,
  generation_workspace_id: null as string | null,
  dashboard_billing_href: null as string | null,
  dashboard_usage_href: null as string | null,
  key_status_workspace_id: null as string | null,
  key_status_id: null as string | null,
  key_status_found: false,
  provider_request_id: null as string | null,
  response_total_tokens: null as number | null,
  source: controlledProviderFixture
    ? "controlled_provider_fixture"
    : "live_provider",
  status: "pending" as "blocked" | "pending" | "verified",
  usage_cost_micro_usd: null as number | null,
};
let createdKeyId: string | null = null;
let createdManagementKeyId: string | null = null;
let createdManagementPlaintextKey: string | null = null;
let managementCreditsBefore: CreditsSnapshot | null = null;
let plaintextKey: string | null = null;
let selectedModel = "openai/gpt-4.1-mini";
let cookie = "";
let fixtureOpenAiBaseUrl: string | null = null;
let managedFixtureServer: ReturnType<typeof spawn> | null = null;
let managedViteServer: ReturnType<typeof spawn> | null = null;
const smokeAuth = {
  authEmail: `smoke-dashboard-${Date.now()}-${Math.random().toString(36).slice(2)}@example.com`,
  authPassword: "!QAZ2wsx-Smoke",
};

try {
  const requestedSmokeModel = readSmokeModelOverride();
  managedFixtureServer = await ensureControlledProviderFixture();
  managedViteServer = await ensureLocalViteDevServer();
  if (streamOutcomesOnly) {
    await withIsolatedStreamingAccount(selectedModel, verifyControlledStreamingError);
    await withIsolatedStreamingAccount(selectedModel, verifyControlledStreamingCancellation);
  } else {
  if (controlledProviderFixture) {
    await seedControlledVerifiedAccount({
      email: smokeAuth.authEmail,
      password: smokeAuth.authPassword,
      target: {
        appBaseUrl: baseUrl,
        databaseUrl: process.env.DATABASE_URL ?? '',
        providerBaseUrl: process.env.OPENAI_BASE_URL ?? '',
        expectedProviderOrigin: process.env.SMOKE_FAKE_PROVIDER_ORIGIN ?? '',
        appManaged: process.env.SMOKE_CONTROLLED_PROVIDER_APP_MANAGED,
      },
    });
    record("controlled_fixture_account_preverified", true, {
      registration_email_acceptance: false,
    });
  }
  cookie = await getAuthCookie(smokeAuth);
  await verifyManagementCreditsReadiness(cookie);
  await verifyApiKeyMutationOriginGuard(cookie);
  if (controlledProviderFixture) {
    await verifyControlledWorkspaceManagement();
  }
  await verifyDashboardGuide(cookie);
  const readiness = await verifyReadiness(cookie);
  selectedModel =
    requestedSmokeModel ?? readRecommendedModel(readiness) ?? selectedModel;
  record("smoke_model_selection", Boolean(findGatewayModel(selectedModel)), {
    model: selectedModel,
    source: requestedSmokeModel ? "SMOKE_MODEL" : "readiness",
  });
  const keyReadiness = await verifyApiKeysReadiness(cookie);
  const defaultWorkspaceId = readDefaultWorkspaceId(keyReadiness);
  const created = await createPlatformKey(
    cookie,
    selectedModel,
    defaultWorkspaceId,
  );
  createdKeyId = created.id;
  postSuccessEvidence.created_api_key_id = created.id;
  plaintextKey = created.plaintextKey;
  await verifyModelsEndpoint(plaintextKey);
  const postSuccessCookie = await verifyChatCompletion({
    authEmail: smokeAuth.authEmail,
    authCookie: cookie,
    authPassword: smokeAuth.authPassword,
    key: plaintextKey,
    keyId: createdKeyId,
    model: selectedModel,
    workspaceId: created.workspaceId,
  });
  if (postSuccessCookie) {
    cookie = postSuccessCookie;
  }
  if (controlledProviderFixture) {
    await verifyFirstPartyChatSessionCompletion({
      authCookie: cookie,
      authEmail: smokeAuth.authEmail,
      model: selectedModel,
      workspaceId: created.workspaceId,
    });
  }
  }
} catch (error) {
  if (isAuthRuntimeUnavailableError(error)) {
    recordRuntimeBlocker("auth_session_runtime_unavailable", {
      diagnostics: (error as AuthSmokeError).diagnostics,
      message: readErrorMessage(error),
      next_action:
        "Start the configured DATABASE_URL and apply auth migrations, then rerun the controlled first-success smoke.",
      status: (error as AuthSmokeError).status,
    });
  } else if (isAuthRequestUnavailableError(error)) {
    recordRuntimeBlocker("auth_session_runtime_unavailable", {
      diagnostics: {
        error: readErrorMessage(error),
        set_cookie_names: [],
      },
      message: readErrorMessage(error),
      next_action:
        "Start the configured DATABASE_URL and apply auth migrations, then rerun the controlled first-success smoke.",
      status: null,
    });
  } else if (isSmokeBaseUrlUnavailableError(error)) {
    recordRuntimeBlocker("smoke_base_url_unavailable", {
      base_url: baseUrl,
      message: readErrorMessage(error),
      next_action:
        "Start the local app or set SMOKE_BASE_URL to a reachable hosted environment before rerunning the personal first-success smoke.",
    });
  } else {
    assertions.push({
      name: "personal_first_success_unhandled_error",
      passed: false,
      value: readErrorMessage(error),
    });
  }
} finally {
  if (cookie && createdKeyId) {
    await cleanupPlatformKey(cookie, createdKeyId);
  }
  if (plaintextKey) {
    await verifyRevokedApiKey(
      plaintextKey,
      "cleanup_platform_key_bearer_revoked",
    );
  }
  if (cookie && createdManagementKeyId) {
    await cleanupPlatformKey(
      cookie,
      createdManagementKeyId,
      "cleanup_management_key",
    );
  }
  if (createdManagementPlaintextKey) {
    await verifyRevokedApiKey(
      createdManagementPlaintextKey,
      "cleanup_management_key_bearer_revoked",
    );
  }
  await stopManagedViteServer(managedViteServer);
  await stopManagedViteServer(managedFixtureServer);
  await cleanupSmokeUser(smokeAuth.authEmail);
}

const failedAssertions = assertions.filter((assertion) => !assertion.passed);
const hardFailures = failedAssertions.filter(
  (assertion) => !runtimeBlockers.includes(assertion.name),
);
const status: SmokeStatus =
  hardFailures.length === 0 && runtimeBlockers.length > 0
    ? "blocked"
    : failedAssertions.length === 0
      ? "passed"
      : "failed";
const ready =
  status === "passed" || (status === "blocked" && allowRuntimeBlockers);
const artifact = {
  artifact_paths: {
    csv: csvArtifactPath,
    json: jsonArtifactPath,
    markdown: markdownArtifactPath,
  },
  assertions,
  automation_id: "openrouter",
  checked_at: checkedAt,
  controlled_provider_fixture: buildControlledProviderFixtureMetadata(),
  entry_urls: ["/dashboard", "/dashboard#api-key-create", "/chat"],
  model: selectedModel,
  object: streamOutcomesOnly ? "controlled_stream_outcomes_smoke" : "personal_first_success_smoke",
  post_success_evidence: streamOutcomesOnly ? undefined : postSuccessEvidence,
  ready,
  runtime_resolution: buildRuntimeResolution(),
  runtime_blockers: runtimeBlockers,
  server_preflight_evidence: buildServerPreflightEvidence(),
  status,
  summary: {
    failed_assertions: failedAssertions.length,
    hard_failures: hardFailures.length,
    passed_assertions: assertions.length - failedAssertions.length,
    runtime_blockers: runtimeBlockers.length,
    total_assertions: assertions.length,
  },
};

if (writeArtifacts) {
  persistArtifacts(artifact);
}

if (emitJson) {
  process.stdout.write(`${JSON.stringify(artifact, null, 2)}\n`);
} else {
  process.stdout.write(
    `personal-first-success smoke ${status}: ${artifact.summary.passed_assertions}/${artifact.summary.total_assertions} assertions passed\n`,
  );
}

if (!ready) {
  process.exitCode = 1;
}

async function verifyDashboardGuide(authCookie: string) {
  const response = await fetch(`${baseUrl}/dashboard`, {
    headers: { cookie: authCookie },
    redirect: "manual",
  });
  record("dashboard_authenticated_status", response.status === 200, {
    status: response.status,
  });
  if (response.status !== 200) return;

  const html = await response.text();
  record(
    "dashboard_api_key_acquisition_guide_selector",
    html.includes("data-dashboard-api-key-acquisition-guide"),
  );
  record(
    "dashboard_api_key_acquisition_primary_action_selector",
    html.includes("data-dashboard-api-key-acquisition-primary-action"),
  );
  record(
    "dashboard_api_key_create_target_selector",
    includesHtmlOrSerializedSelector(
      html,
      'data-dashboard-api-key-create-target="true"',
    ),
  );
  record(
    "dashboard_api_key_copy_secret_selector",
    html.includes("data-dashboard-api-key-copy-secret"),
  );
  record(
    "dashboard_api_key_open_chat_selector",
    html.includes("data-dashboard-api-key-open-chat-with-key"),
  );
  record(
    "dashboard_mentions_gateway_platform_key_prefix",
    html.includes("sk-agw"),
  );
}

async function verifyControlledWorkspaceManagement() {
  try {
    if (!createdManagementPlaintextKey) {
      throw new Error("management key was not created before workspace checks");
    }
    await smokeWorkspaceManagementApi(createdManagementPlaintextKey);
    record("controlled_workspace_management_round_trip", true, {
      authentication: "management_key",
      create_patch_get_delete: true,
    });
  } catch (error) {
    record("controlled_workspace_management_round_trip", false, {
      message: readErrorMessage(error),
    });
  }
}

async function verifyManagementCreditsReadiness(authCookie: string) {
  let readinessRecorded = false;

  try {
    const managementKey = await createSmokeManagementKeyRecord(authCookie);
    createdManagementKeyId = managementKey.id;
    createdManagementPlaintextKey = managementKey.plaintextKey;
    await verifyManagementKeyDescriptor(
      managementKey.plaintextKey,
      managementKey.id,
    );
    await verifyManagementKeyCannotInfer(managementKey.plaintextKey);
    managementCreditsBefore = await readManagementCreditsSnapshot(
      managementKey.plaintextKey,
    );
    const creditsReady =
      managementCreditsBefore.ok &&
      managementCreditsBefore.balanceMicroUsd !== null &&
      managementCreditsBefore.totalCreditsMicroUsd !== null &&
      managementCreditsBefore.totalUsageMicroUsd !== null;
    record("management_credits_before_first_success_status", creditsReady, {
      balance_micro_usd: managementCreditsBefore.balanceMicroUsd,
      total_credits_micro_usd: managementCreditsBefore.totalCreditsMicroUsd,
      total_usage_micro_usd: managementCreditsBefore.totalUsageMicroUsd,
    });
    readinessRecorded = true;

    if (!creditsReady) {
      throw new Error("management credits baseline is incomplete");
    }
  } catch (error) {
    if (!readinessRecorded) {
      record("management_credits_before_first_success_status", false, {
        message: readErrorMessage(error),
      });
    }
    throw error;
  }
}

async function readManagementCreditsSnapshot(
  managementKey: string,
): Promise<CreditsSnapshot> {
  const response = await fetch(`${baseUrl}/api/v1/credits`, {
    headers: { authorization: `Bearer ${managementKey}` },
  });
  const body = asRecord(await readJsonOrText(response));
  const data = asRecord(body.data);

  return {
    balanceMicroUsd: readNumber(data.balance_micro_usd),
    ok: response.ok,
    totalCreditsMicroUsd: readNumber(data.total_credits_micro_usd),
    totalUsageMicroUsd: readNumber(data.total_usage_micro_usd),
  };
}

async function verifyProviderBlockerCreditsUnchanged() {
  if (!createdManagementPlaintextKey || !managementCreditsBefore) {
    record("provider_blocker_credits_unchanged", false, {
      message: "management credits baseline is unavailable",
    });
    return;
  }

  const creditsAfter = await readManagementCreditsSnapshot(
    createdManagementPlaintextKey,
  );
  record(
    "provider_blocker_credits_unchanged",
    creditsAfter.ok &&
      creditsAfter.balanceMicroUsd ===
        managementCreditsBefore.balanceMicroUsd &&
      creditsAfter.totalCreditsMicroUsd ===
        managementCreditsBefore.totalCreditsMicroUsd &&
      creditsAfter.totalUsageMicroUsd ===
        managementCreditsBefore.totalUsageMicroUsd,
    {
      balance_after_micro_usd: creditsAfter.balanceMicroUsd,
      balance_before_micro_usd: managementCreditsBefore.balanceMicroUsd,
      total_credits_after_micro_usd: creditsAfter.totalCreditsMicroUsd,
      total_credits_before_micro_usd:
        managementCreditsBefore.totalCreditsMicroUsd,
      total_usage_after_micro_usd: creditsAfter.totalUsageMicroUsd,
      total_usage_before_micro_usd: managementCreditsBefore.totalUsageMicroUsd,
    },
  );
}

async function verifyManagementKeyDescriptor(
  plaintextKey: string,
  keyId: string,
) {
  const response = await fetch(`${baseUrl}/api/v1/keys/${keyId}`, {
    headers: { authorization: `Bearer ${plaintextKey}` },
  });
  const body = (await readJsonOrText(response)) as Record<string, unknown>;
  const data = asRecord(body.data);
  record(
    "management_key_descriptor",
    response.ok &&
      data.is_management_key === true &&
      data.is_provisioning_key === true,
    {
      is_management_key: data.is_management_key ?? null,
      is_provisioning_key: data.is_provisioning_key ?? null,
      status: response.status,
    },
  );
}

async function verifyManagementKeyCannotInfer(plaintextKey: string) {
  const dispatchesBefore = controlledProviderFixture
    ? await readControlledProviderDispatches()
    : null;
  const response = await fetch(`${baseUrl}/v1/chat/completions`, {
    body: JSON.stringify({
      messages: [{ content: "This request must be rejected.", role: "user" }],
      model: "openai/gpt-4.1-mini",
    }),
    headers: {
      authorization: `Bearer ${plaintextKey}`,
      "content-type": "application/json",
    },
    method: "POST",
  });
  const body = (await readJsonOrText(response)) as Record<string, unknown>;
  const error = asRecord(body.error);
  const dispatchesAfter = controlledProviderFixture
    ? await readControlledProviderDispatches()
    : null;
  record(
    "management_key_rejected_from_inference",
    response.status === 403 && error.code === "permission_denied",
    { code: error.code ?? null, status: response.status },
  );
  if (controlledProviderFixture) {
    record(
      "controlled_management_key_provider_dispatch_unchanged",
      dispatchesBefore !== null && dispatchesAfter === dispatchesBefore,
      {
        dispatches_after: dispatchesAfter,
        dispatches_before: dispatchesBefore,
      },
    );
  }
}

async function verifyReadiness(authCookie: string) {
  const response = await fetch(`${baseUrl}/api/onboarding/readiness`, {
    headers: { cookie: authCookie },
  });
  record("readiness_status", response.status === 200, {
    status: response.status,
  });
  if (response.status !== 200) return null;

  const body = (await response.json()) as Record<string, unknown>;
  const guide = asRecord(body.api_key_acquisition);
  const primaryAction = asRecord(guide.primary_action);
  const selectors = Array.isArray(guide.required_dashboard_selectors)
    ? guide.required_dashboard_selectors
    : [];

  record(
    "readiness_api_key_acquisition_object",
    guide.object === "personal_onboarding_api_key_acquisition_guide",
    guide,
  );
  if (controlledProviderFixture && createdManagementKeyId) {
    record(
      "controlled_management_key_excluded_from_inference_readiness",
      guide.active_key_count === 0 && guide.status === "key_missing",
      {
        active_key_count: guide.active_key_count ?? null,
        status: guide.status ?? null,
      },
    );
  }
  record(
    "readiness_api_key_acquisition_create_href",
    guide.create_href === "/dashboard#api-key-create",
  );
  record(
    "readiness_api_key_acquisition_primary_action",
    primaryAction.kind === "focus_create_key_form" ||
      primaryAction.kind === "open_chat",
    primaryAction,
  );
  record(
    "readiness_explains_platform_key_not_raw_provider_token",
    guide.key_kind === "gateway_platform_key" &&
      asRecord(guide.provider_token_boundary)
        .raw_provider_tokens_accepted_here === false,
    guide.provider_token_boundary,
  );
  record(
    "readiness_api_key_acquisition_required_selectors",
    selectors.includes("[data-dashboard-api-key-acquisition-guide]") &&
      selectors.includes("[data-dashboard-api-key-copy-secret]") &&
      selectors.includes("[data-dashboard-api-key-open-chat-with-key]"),
    selectors,
  );

  return body;
}

async function verifyApiKeysReadiness(authCookie: string) {
  const response = await fetch(`${baseUrl}/api/keys`, {
    headers: { cookie: authCookie },
  });
  record("api_keys_readiness_status", response.status === 200, {
    status: response.status,
  });
  if (response.status !== 200) return null;

  const body = (await readJsonOrText(response)) as Record<string, unknown>;
  if (controlledProviderFixture && createdManagementKeyId) {
    const keyCounts = asRecord(body.key_counts);
    record(
      "controlled_management_key_excluded_from_api_keys_readiness",
      keyCounts.active === 0,
      { active_key_count: keyCounts.active ?? null },
    );
  }
  const defaultWorkspace = asRecord(body.default_workspace);
  const workspaceId =
    typeof defaultWorkspace.id === "string" ? defaultWorkspace.id : null;
  postSuccessEvidence.expected_workspace_id = workspaceId;
  record("api_keys_readiness_default_workspace_id", Boolean(workspaceId), {
    workspace_id: workspaceId,
    workspace_name: defaultWorkspace.name ?? null,
    workspace_slug: defaultWorkspace.slug ?? null,
  });

  return body;
}

async function verifyApiKeyMutationOriginGuard(authCookie: string) {
  const [fixtureUser] = await db
    .select({ id: user.id })
    .from(user)
    .where(eq(user.email, smokeAuth.authEmail))
    .limit(1);

  if (!fixtureUser) {
    record("api_key_mutation_origin_guard_no_side_effects", false, {
      message: "smoke user was not persisted",
    });
    return;
  }

  const before = await readApiKeyMutationFactCounts(fixtureUser.id);
  const [foreignCreateResponse, missingUpdateResponse, foreignDeleteResponse] =
    await Promise.all([
      fetch(`${baseUrl}/api/keys`, {
        body: JSON.stringify({ name: "Cross-origin key must not exist" }),
        headers: {
          cookie: authCookie,
          "content-type": "application/json",
          origin: "https://attacker.example",
        },
        method: "POST",
      }),
      fetch(`${baseUrl}/api/keys`, {
        body: JSON.stringify({ disabled: true, id: createdManagementKeyId }),
        headers: {
          cookie: authCookie,
          "content-type": "application/json",
        },
        method: "PATCH",
      }),
      fetch(`${baseUrl}/api/keys`, {
        body: JSON.stringify({ id: createdManagementKeyId }),
        headers: {
          cookie: authCookie,
          "content-type": "application/json",
          origin: "https://attacker.example",
        },
        method: "DELETE",
      }),
    ]);
  const [foreignCreateBody, missingUpdateBody, foreignDeleteBody] =
    await Promise.all([
      readJsonOrText(foreignCreateResponse),
      readJsonOrText(missingUpdateResponse),
      readJsonOrText(foreignDeleteResponse),
    ]);
  const after = await readApiKeyMutationFactCounts(fixtureUser.id);

  record(
    "api_key_create_rejects_foreign_origin",
    foreignCreateResponse.status === 403 &&
      asRecord(foreignCreateBody).code === "invalid_origin",
    {
      code: asRecord(foreignCreateBody).code ?? null,
      status: foreignCreateResponse.status,
    },
  );
  record(
    "api_key_update_rejects_missing_origin",
    missingUpdateResponse.status === 403 &&
      asRecord(missingUpdateBody).code === "invalid_origin",
    {
      code: asRecord(missingUpdateBody).code ?? null,
      status: missingUpdateResponse.status,
    },
  );
  record(
    "api_key_delete_rejects_foreign_origin",
    foreignDeleteResponse.status === 403 &&
      asRecord(foreignDeleteBody).code === "invalid_origin",
    {
      code: asRecord(foreignDeleteBody).code ?? null,
      status: foreignDeleteResponse.status,
    },
  );
  record(
    "api_key_mutation_origin_guard_no_side_effects",
    after.keys === before.keys && after.auditEvents === before.auditEvents,
    { after, before },
  );
}

async function readApiKeyMutationFactCounts(userId: string) {
  const [[keys], [auditEvents]] = await Promise.all([
    db.select({ value: count() }).from(apiKey).where(eq(apiKey.userId, userId)),
    db
      .select({ value: count() })
      .from(apiKeyAuditEvent)
      .where(eq(apiKeyAuditEvent.userId, userId)),
  ]);

  return {
    auditEvents: auditEvents?.value ?? 0,
    keys: keys?.value ?? 0,
  };
}

function readDefaultWorkspaceId(body: Record<string, unknown> | null) {
  const defaultWorkspace = asRecord(body?.default_workspace);
  return typeof defaultWorkspace.id === "string" ? defaultWorkspace.id : null;
}

async function createPlatformKey(
  authCookie: string,
  model: string,
  workspaceId: string | null,
) {
  const response = await fetch(`${baseUrl}/api/keys`, {
    body: JSON.stringify({
      allowedModels: model,
      name: `Personal first success ${Date.now()}`,
      requestsPerMinute: 20,
      workspaceId,
    }),
    headers: {
      cookie: authCookie,
      "content-type": "application/json",
      origin: new URL(baseUrl).origin,
    },
    method: "POST",
  });
  record("create_platform_key_status", response.ok, {
    status: response.status,
  });
  if (!response.ok) {
    return { id: null, plaintextKey: null, workspaceId: null };
  }

  const body = (await response.json()) as Record<string, unknown>;
  const createdKey = asRecord(body.created_key);
  const createReceipt = asRecord(body.create_receipt);
  const candidatePlaintext = String(body.plaintextKey ?? "");
  const id = String(createdKey.id ?? body.id ?? "");
  const createdWorkspaceId =
    typeof createdKey.workspace_id === "string"
      ? createdKey.workspace_id
      : null;
  const createReceiptWorkspaceId =
    typeof createReceipt.workspace_id === "string"
      ? createReceipt.workspace_id
      : null;
  postSuccessEvidence.create_receipt_workspace_id = createReceiptWorkspaceId;

  record(
    "create_platform_key_returns_hash_locator",
    /^[a-f0-9]{64}$/.test(id),
    {
      hash: id,
    },
  );
  record(
    "create_platform_key_uses_default_workspace_scope",
    Boolean(workspaceId) &&
      createdWorkspaceId === workspaceId &&
      createReceiptWorkspaceId === workspaceId,
    {
      created_key_workspace_id: createdWorkspaceId,
      default_workspace_id: workspaceId,
      receipt_workspace_id: createReceiptWorkspaceId,
    },
  );
  record(
    "create_platform_key_returns_one_time_sk_agw_secret",
    candidatePlaintext.startsWith("sk-agw"),
    { key_prefix: candidatePlaintext.slice(0, 6) },
  );
  record(
    "create_platform_key_success_actions_contract",
    asRecord(body.create_receipt).object === "dashboard_api_key_create_receipt",
  );

  return {
    id: id || null,
    plaintextKey: candidatePlaintext || null,
    workspaceId: createdWorkspaceId,
  };
}

async function verifyModelsEndpoint(key: string | null) {
  if (!key) {
    record("models_endpoint_with_platform_key", false, "missing platform key");
    return;
  }

  const response = await fetch(`${baseUrl}/v1/models`, {
    headers: { authorization: `Bearer ${key}` },
  });
  record("models_endpoint_with_platform_key_status", response.ok, {
    status: response.status,
  });
  if (!response.ok) return;

  const body = (await response.json()) as { data?: unknown; object?: unknown };
  record(
    "models_endpoint_with_platform_key_object",
    body.object === "list" && Array.isArray(body.data),
    {
      count: Array.isArray(body.data) ? body.data.length : 0,
      object: body.object,
    },
  );
}

async function verifyChatCompletion(input: {
  authEmail: string;
  authCookie: string;
  authPassword: string;
  key: string | null;
  keyId: string | null;
  model: string;
  workspaceId: string | null;
}) {
  const {
    authCookie,
    authEmail,
    authPassword,
    key,
    keyId,
    model,
    workspaceId,
  } = input;

  if (!key) {
    record("chat_completion_with_platform_key", false, "missing platform key");
    return;
  }

  const dispatchesBefore = controlledProviderFixture
    ? await readControlledProviderDispatches()
    : null;
  let response: Response;
  try {
    response = await fetch(`${baseUrl}/v1/chat/completions`, {
      body: JSON.stringify({
        max_tokens: 32,
        messages: [
          {
            content: "Say hi in one short sentence.",
            role: "user",
          },
        ],
        model,
      }),
      headers: {
        authorization: `Bearer ${key}`,
        "content-type": "application/json",
      },
      method: "POST",
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    runtimeBlockers.push("chat_completion_runtime_provider_blocker");
    record("chat_completion_runtime_provider_blocker", false, {
      code: "request_timeout_or_network_error",
      message,
    });
    await verifyProviderBlockerCreditsUnchanged();
    return;
  }

  const body = (await readJsonOrText(response)) as Record<string, unknown>;
  const dispatchesAfter = controlledProviderFixture
    ? await readControlledProviderDispatches()
    : null;
  const error = asRecord(body.error);
  const errorCode = String(error.code ?? body.code ?? "");

  if (!response.ok && isRuntimeBlockerCode(errorCode, response.status)) {
    runtimeBlockers.push("chat_completion_runtime_provider_blocker");
    postSuccessEvidence.status = "blocked";
    record("chat_completion_runtime_provider_blocker", false, {
      code: errorCode || null,
      provider_request_id: response.headers.get("x-request-id"),
      retry_after: response.headers.get("retry-after"),
      status: response.status,
    });
    await verifyProviderBlockerCreditsUnchanged();
    return;
  }

  record("chat_completion_with_platform_key_status", response.ok, {
    code: errorCode || null,
    status: response.status,
  });
  if (!response.ok) return;

  if (controlledProviderFixture) {
    record(
      "controlled_platform_key_provider_dispatch_incremented",
      dispatchesBefore !== null && dispatchesAfter === dispatchesBefore + 1,
      {
        dispatches_after: dispatchesAfter,
        dispatches_before: dispatchesBefore,
      },
    );
  }

  record(
    "chat_completion_with_platform_key_object",
    body.object === "chat.completion",
    {
      object: body.object,
    },
  );
  record("chat_completion_with_platform_key_usage", Boolean(body.usage), {
    has_usage: Boolean(body.usage),
  });
  const responseUsage = asRecord(body.usage);
  if (controlledProviderFixture) {
    record(
      "controlled_chat_completion_exact_usage",
      readNumber(responseUsage.prompt_tokens) === 11 &&
        readNumber(responseUsage.completion_tokens) === 7 &&
        readNumber(responseUsage.total_tokens) === 18,
      {
        completion_tokens: readNumber(responseUsage.completion_tokens),
        prompt_tokens: readNumber(responseUsage.prompt_tokens),
        total_tokens: readNumber(responseUsage.total_tokens),
      },
    );
  }
  postSuccessEvidence.response_total_tokens = readNumber(
    responseUsage.total_tokens,
  );
  const providerRequestId = response.headers.get("x-request-id");
  postSuccessEvidence.provider_request_id = providerRequestId;
  if (controlledProviderFixture) {
    record(
      "controlled_provider_fixture_request_id",
      Boolean(providerRequestId?.startsWith("fixture-openai-")),
      {
        provider_request_id: providerRequestId,
        expected_prefix: "fixture-openai-",
      },
    );
  }
  const generationId = readGenerationId(response, body);
  postSuccessEvidence.generation_id = generationId;
  record("chat_completion_returns_generation_id", Boolean(generationId), {
    generation_id: generationId,
  });

  if (!generationId) return;

  const refreshedAuthCookie = await getAuthCookie({
    authEmail,
    authPassword,
  });
  record(
    "post_success_new_session_cookie_rotated",
    refreshedAuthCookie !== authCookie,
    { cookie_rotated: refreshedAuthCookie !== authCookie },
  );
  const refreshedDashboardResponse = await fetch(`${baseUrl}/dashboard`, {
    headers: { cookie: refreshedAuthCookie },
    redirect: "manual",
  });
  await refreshedDashboardResponse.text();
  record(
    "post_success_new_session_dashboard_status",
    refreshedDashboardResponse.status === 200,
    { status: refreshedDashboardResponse.status },
  );
  // The current activity view loads its authoritative rows through the session
  // API; obsolete inline Workspaces DOM markers are not verification evidence.
  const refreshedActivity = await fetch(
    `${baseUrl}/api/activity/events?generation=${encodeURIComponent(generationId)}&limit=5&page=1`,
    { headers: { cookie: refreshedAuthCookie } },
  );
  const refreshedActivityBody = asRecord(await readJsonOrText(refreshedActivity));
  const refreshedActivityRows = Array.isArray(refreshedActivityBody.rows) ? refreshedActivityBody.rows : [];
  record(
    "post_success_new_session_dashboard_server_evidence",
    refreshedActivity.ok &&
      refreshedActivityRows.some(row => asRecord(row).generationId === generationId),
    {
      generation_id: generationId,
      authority: "authenticated_session_activity_api",
      status: refreshedActivity.status,
    },
  );

  await verifyPostSuccessServerEvidence({
    authCookie: refreshedAuthCookie,
    generationId,
    key,
    keyId,
    model,
    workspaceId,
  });

  if (controlledProviderFixture) {
    await verifyControlledStreamingCompletion({
      authCookie: refreshedAuthCookie,
      key,
      keyId,
      model,
      workspaceId,
    });
    await verifyControlledStreamingToolCalls({
      authCookie: refreshedAuthCookie,
      key,
      keyId,
      model,
      workspaceId,
    });
    await withIsolatedStreamingAccount(model, verifyControlledStreamingError);
    await withIsolatedStreamingAccount(model, verifyControlledStreamingCancellation);
    await verifyControlledProviderRecoveryResponses({ key, model });
  }

  return refreshedAuthCookie;
}

async function verifyControlledProviderRecoveryResponses(input: {
  key: string;
  model: string;
}) {
  await withIsolatedStreamingAccount(input.model, isolated => verifyControlledProviderRecoveryResponse({
    assertionPrefix: "controlled_provider_quota",
    expected: {
      code: "insufficient_quota",
      kind: "provider_quota",
      providerRequestIdPrefix: "fixture-openai-quota-",
      retryAfterHeader: "120",
      retryAfterRecovery: "120",
      retryable: false,
    },
    key: isolated.key,
    model: input.model,
    prompt: "Trigger controlled provider quota failure.",
  }));
  await withIsolatedStreamingAccount(input.model, isolated => verifyControlledProviderRecoveryResponse({
    assertionPrefix: "controlled_provider_rate_limit",
    expected: {
      code: "rate_limit_exceeded",
      kind: "rate_limit",
      providerRequestIdPrefix: "fixture-openai-rate-limit-",
      retryAfterHeader: "3",
      retryAfterRecovery: "3",
      retryable: true,
    },
    key: isolated.key,
    model: input.model,
    prompt: "Trigger controlled provider rate limit.",
  }));
}

async function verifyControlledProviderRecoveryResponse(input: {
  assertionPrefix: string;
  expected: {
    code: string;
    kind: string;
    providerRequestIdPrefix: string;
    retryAfterHeader: string;
    retryAfterRecovery: string | null;
    retryable: boolean;
  };
  key: string;
  model: string;
  prompt: string;
}) {
  let response: Response;
  try {
    response = await fetch(`${baseUrl}/v1/chat/completions`, {
      body: JSON.stringify({
        max_tokens: 8,
        messages: [{ content: input.prompt, role: "user" }],
        model: input.model,
        // Probe this provider's wire error, not a second platform-funded
        // fallback that must remain blocked after an unknown-cost attempt.
        provider: { only: ["openai"], allow_fallbacks: false },
      }),
      headers: {
        authorization: `Bearer ${input.key}`,
        "content-type": "application/json",
      },
      method: "POST",
    });
  } catch (error) {
    record(`${input.assertionPrefix}_status`, false, readErrorMessage(error));
    return;
  }

  const body = asRecord(await readJsonOrText(response));
  const error = asRecord(body.error);
  const code = readString(error.code);
  const providerRequestId = response.headers.get("x-request-id");
  const retryAfter = response.headers.get("retry-after");
  const recovery = classifyProviderRecovery(
    code ?? "",
    response.status,
    retryAfter,
  );

  record(`${input.assertionPrefix}_status`, response.status === 429, {
    status: response.status,
  });
  record(`${input.assertionPrefix}_code`, code === input.expected.code, {
    code,
  });
  record(
    `${input.assertionPrefix}_provider_request_id`,
    Boolean(
      providerRequestId?.startsWith(input.expected.providerRequestIdPrefix),
    ),
    { provider_request_id: providerRequestId },
  );
  record(
    `${input.assertionPrefix}_retry_after_header`,
    retryAfter === input.expected.retryAfterHeader,
    { retry_after: retryAfter },
  );
  record(
    `${input.assertionPrefix}_recovery_classification`,
    recovery.kind === input.expected.kind &&
      recovery.retryable === input.expected.retryable &&
      recovery.retry_after === input.expected.retryAfterRecovery,
    recovery,
  );
}

async function verifyControlledStreamingCompletion(input: {
  authCookie: string;
  key: string;
  keyId: string | null;
  model: string;
  workspaceId: string | null;
}) {
  let creditsBefore: CreditsSnapshot | null = null;
  let creditsBeforeError: string | null = null;
  if (createdManagementPlaintextKey) {
    try {
      creditsBefore = await readManagementCreditsSnapshot(
        createdManagementPlaintextKey,
      );
    } catch (error) {
      creditsBeforeError = readErrorMessage(error);
    }
  }
  record(
    "controlled_chat_stream_credits_before_status",
    creditsBefore?.ok === true,
    {
      balance_micro_usd: creditsBefore?.balanceMicroUsd ?? null,
      error: creditsBeforeError,
      total_usage_micro_usd: creditsBefore?.totalUsageMicroUsd ?? null,
    },
  );

  let response: Response;
  try {
    response = await fetch(`${baseUrl}/v1/chat/completions`, {
      body: JSON.stringify({
        max_tokens: 32,
        messages: [{ content: "Say hi in one short sentence.", role: "user" }],
        model: input.model,
        stream: true,
        stream_options: { include_usage: true },
      }),
      headers: {
        authorization: `Bearer ${input.key}`,
        "content-type": "application/json",
      },
      method: "POST",
    });
  } catch (error) {
    record("controlled_chat_stream_status", false, readErrorMessage(error));
    return;
  }

  const contentType = response.headers.get("content-type") ?? "";
  const generationId = response.headers.get("x-generation-id");
  const providerRequestId = response.headers.get("x-request-id");
  const text = await response.text();
  let content = "";
  let usage: Record<string, unknown> | null = null;
  let usageChunkBeforeDone = false;
  let usageChunkChoicesLength: number | null = null;
  let usageChunkCount = 0;
  let lastJsonChunkHadUsage = false;
  let doneCount = 0;

  for (const line of text.split(/\r?\n/)) {
    if (!line.startsWith("data:")) continue;
    const payload = line.slice("data:".length).trim();
    if (!payload) continue;
    if (payload === "[DONE]") {
      doneCount += 1;
      usageChunkBeforeDone = lastJsonChunkHadUsage;
      continue;
    }
    try {
      const chunk = JSON.parse(payload) as Record<string, unknown>;
      const choices = Array.isArray(chunk.choices) ? chunk.choices : [];
      lastJsonChunkHadUsage = false;
      for (const choice of choices) {
        const delta = asRecord(asRecord(choice).delta);
        if (typeof delta.content === "string") content += delta.content;
      }
      if (asRecord(chunk.usage).total_tokens !== undefined) {
        usage = asRecord(chunk.usage);
        usageChunkChoicesLength = choices.length;
        usageChunkCount += 1;
        lastJsonChunkHadUsage = true;
      }
    } catch {
      // SSE comments and malformed diagnostics are not completion frames.
    }
  }

  record("controlled_chat_stream_status", response.ok, {
    status: response.status,
  });
  record(
    "controlled_chat_stream_content_type",
    contentType.includes("text/event-stream"),
    { content_type: contentType },
  );
  record("controlled_chat_stream_completed", text.includes("data: [DONE]"));
  record("controlled_chat_stream_content", content.trim().length > 0, {
    content,
  });
  record(
    "controlled_chat_stream_usage",
    usage?.prompt_tokens === 11 &&
      usage.completion_tokens === 7 &&
      usage.total_tokens === 18,
    { usage },
  );
  record(
    "controlled_chat_stream_terminal_usage_chunk",
    usageChunkCount === 1 &&
      usageChunkChoicesLength === 0 &&
      usageChunkBeforeDone &&
      doneCount === 1,
    {
      choices: usageChunkChoicesLength,
      done_count: doneCount,
      usage_before_done: usageChunkBeforeDone,
      usage_chunks: usageChunkCount,
    },
  );
  record("controlled_chat_stream_generation_id", Boolean(generationId), {
    generation_id: generationId,
  });
  record(
    "controlled_chat_stream_provider_request_id",
    Boolean(providerRequestId?.startsWith("fixture-openai-")),
    { provider_request_id: providerRequestId },
  );

  if (generationId && providerRequestId) {
    await verifyControlledStreamingServerEvidence({
      authCookie: input.authCookie,
      creditsBefore,
      generationId,
      key: input.key,
      keyId: input.keyId,
      model: input.model,
      providerRequestId,
      workspaceId: input.workspaceId,
    });
  }
}

async function verifyControlledStreamingServerEvidence(input: {
  authCookie: string;
  creditsBefore: CreditsSnapshot | null;
  generationId: string;
  key: string;
  keyId: string | null;
  model: string;
  providerRequestId: string;
  workspaceId: string | null;
}) {
  const generationResponse = await fetch(
    `${baseUrl}/api/v1/generation?id=${encodeURIComponent(input.generationId)}`,
    { headers: { authorization: `Bearer ${input.key}` } },
  );
  const generationBody = asRecord(await readJsonOrText(generationResponse));
  const generation = asRecord(generationBody.data);
  const costMicroUsd = readNumber(generation.total_cost_micro_usd);

  record(
    "controlled_chat_stream_generation_persisted",
    generationResponse.ok &&
      generation.id === input.generationId &&
      generation.streamed === true,
    {
      generation_id: generation.id ?? null,
      status: generationResponse.status,
      streamed: generation.streamed ?? null,
    },
  );
  record(
    "controlled_chat_stream_generation_usage_and_cost",
    readNumber(generation.tokens_prompt) === 11 &&
      readNumber(generation.tokens_completion) === 7 &&
      readNumber(generation.tokens_total) === 18 &&
      costMicroUsd === 16,
    {
      completion_tokens: readNumber(generation.tokens_completion),
      cost_micro_usd: costMicroUsd,
      prompt_tokens: readNumber(generation.tokens_prompt),
      total_tokens: readNumber(generation.tokens_total),
    },
  );
  record(
    "controlled_chat_stream_generation_scope_and_provider",
    Boolean(input.keyId) &&
      Boolean(input.workspaceId) &&
      generation.api_key_id === input.keyId &&
      generation.model === input.model &&
      generation.workspace_id === input.workspaceId &&
      generation.provider_request_id === input.providerRequestId,
    {
      api_key_id: generation.api_key_id ?? null,
      model: generation.model ?? null,
      provider_request_id: generation.provider_request_id ?? null,
      workspace_id: generation.workspace_id ?? null,
    },
  );

  const activityResponse = await fetch(
    `${baseUrl}/api/activity/events?generation=${encodeURIComponent(input.generationId)}&limit=5&page=1`,
    { headers: { cookie: input.authCookie } },
  );
  const activityBody = asRecord(await readJsonOrText(activityResponse));
  const activityRows = Array.isArray(activityBody.rows)
    ? activityBody.rows
    : [];
  record(
    "controlled_chat_stream_activity_links_generation",
    activityResponse.ok &&
      activityRows.some(
        (row) => asRecord(row).generationId === input.generationId,
      ),
    {
      generation_id: input.generationId,
      rows: activityRows.length,
      status: activityResponse.status,
    },
  );

  const ledgerResponse = await fetch(
    `${baseUrl}/api/billing/ledger?type=debit&generation=${encodeURIComponent(input.generationId)}`,
    { headers: { cookie: input.authCookie } },
  );
  const ledgerBody = asRecord(await readJsonOrText(ledgerResponse));
  const ledgerRows = Array.isArray(ledgerBody.data) ? ledgerBody.data : [];
  const ledgerRow = asRecord(ledgerRows[0]);
  record(
    "controlled_chat_stream_ledger_single_debit",
    ledgerResponse.ok &&
      ledgerRows.length === 1 &&
      ledgerRow.usage_event_id === input.generationId &&
      ledgerRow.type === "debit" &&
      readNumber(ledgerRow.amount_micro_usd) === -16,
    {
      amount_micro_usd: readNumber(ledgerRow.amount_micro_usd),
      generation_id: ledgerRow.usage_event_id ?? null,
      rows: ledgerRows.length,
      status: ledgerResponse.status,
      type: ledgerRow.type ?? null,
    },
  );

  const creditsAfter = createdManagementPlaintextKey
    ? await readManagementCreditsSnapshot(createdManagementPlaintextKey)
    : null;
  const balanceDelta =
    input.creditsBefore?.balanceMicroUsd !== null &&
    input.creditsBefore?.balanceMicroUsd !== undefined &&
    creditsAfter?.balanceMicroUsd !== null &&
    creditsAfter?.balanceMicroUsd !== undefined
      ? input.creditsBefore.balanceMicroUsd - creditsAfter.balanceMicroUsd
      : null;
  const usageDelta =
    input.creditsBefore?.totalUsageMicroUsd !== null &&
    input.creditsBefore?.totalUsageMicroUsd !== undefined &&
    creditsAfter?.totalUsageMicroUsd !== null &&
    creditsAfter?.totalUsageMicroUsd !== undefined
      ? creditsAfter.totalUsageMicroUsd - input.creditsBefore.totalUsageMicroUsd
      : null;
  record(
    "controlled_chat_stream_credits_delta_matches_generation",
    input.creditsBefore?.ok === true &&
      creditsAfter?.ok === true &&
      input.creditsBefore.totalCreditsMicroUsd ===
        creditsAfter.totalCreditsMicroUsd &&
      costMicroUsd === 16 &&
      balanceDelta === costMicroUsd &&
      usageDelta === costMicroUsd &&
      readNumber(ledgerRow.balance_after_micro_usd) ===
        creditsAfter.balanceMicroUsd,
    {
      balance_after_micro_usd: creditsAfter?.balanceMicroUsd ?? null,
      balance_delta_micro_usd: balanceDelta,
      cost_micro_usd: costMicroUsd,
      total_credits_after_micro_usd: creditsAfter?.totalCreditsMicroUsd ?? null,
      total_credits_before_micro_usd:
        input.creditsBefore?.totalCreditsMicroUsd ?? null,
      total_usage_after_micro_usd: creditsAfter?.totalUsageMicroUsd ?? null,
      total_usage_delta_micro_usd: usageDelta,
    },
  );
}

async function verifyControlledStreamingToolCalls(input: {
  authCookie: string;
  key: string;
  keyId: string | null;
  model: string;
  workspaceId: string | null;
}) {
  const creditsBefore = createdManagementPlaintextKey
    ? await readManagementCreditsSnapshot(createdManagementPlaintextKey)
    : null;
  const response = await fetch(`${baseUrl}/v1/chat/completions`, {
    body: JSON.stringify({
      max_tokens: 32,
      messages: [
        {
          content: "Trigger controlled streaming tool calls.",
          role: "user",
        },
      ],
      model: input.model,
      parallel_tool_calls: true,
      stream: true,
      stream_options: { include_usage: true },
      tool_choice: "required",
      tools: [
        {
          function: {
            description: "Read the current weather for a city.",
            name: "get_weather",
            parameters: {
              additionalProperties: false,
              properties: { city: { type: "string" } },
              required: ["city"],
              type: "object",
            },
          },
          type: "function",
        },
        {
          function: {
            description: "Read the current time in a timezone.",
            name: "get_time",
            parameters: {
              additionalProperties: false,
              properties: { timezone: { type: "string" } },
              required: ["timezone"],
              type: "object",
            },
          },
          type: "function",
        },
      ],
    }),
    headers: {
      authorization: `Bearer ${input.key}`,
      "content-type": "application/json",
    },
    method: "POST",
  });
  const contentType = response.headers.get("content-type") ?? "";
  const generationId = response.headers.get("x-generation-id")?.trim() ?? "";
  const providerRequestId = response.headers.get("x-request-id")?.trim() ?? "";
  const text = await response.text();
  const toolCalls = new Map<
    number,
    { arguments: string; id: string; name: string }
  >();
  let content = "";
  let finishReason: unknown = null;
  let usage: Record<string, unknown> | null = null;
  let usageChunkBeforeDone = false;
  let usageChunkChoicesLength: number | null = null;
  let usageChunkCount = 0;
  let lastJsonChunkHadUsage = false;
  let doneCount = 0;

  for (const line of text.split(/\r?\n/)) {
    if (!line.startsWith("data:")) continue;
    const payload = line.slice("data:".length).trim();
    if (!payload) continue;
    if (payload === "[DONE]") {
      doneCount += 1;
      usageChunkBeforeDone = lastJsonChunkHadUsage;
      continue;
    }

    try {
      const chunk = asRecord(JSON.parse(payload) as unknown);
      const choices = Array.isArray(chunk.choices) ? chunk.choices : [];
      lastJsonChunkHadUsage = false;
      for (const choiceValue of choices) {
        const choice = asRecord(choiceValue);
        finishReason = choice.finish_reason ?? finishReason;
        const delta = asRecord(choice.delta);
        if (typeof delta.content === "string") content += delta.content;
        const deltas = Array.isArray(delta.tool_calls)
          ? delta.tool_calls
          : [];
        for (const [position, toolValue] of deltas.entries()) {
          const tool = asRecord(toolValue);
          const fn = asRecord(tool.function);
          const index = readNumber(tool.index) ?? position;
          const current = toolCalls.get(index) ?? {
            arguments: "",
            id: "",
            name: "",
          };
          toolCalls.set(index, {
            arguments:
              current.arguments +
              (typeof fn.arguments === "string" ? fn.arguments : ""),
            id: readString(tool.id) ?? current.id,
            name: readString(fn.name) ?? current.name,
          });
        }
      }
      if (asRecord(chunk.usage).total_tokens !== undefined) {
        usage = asRecord(chunk.usage);
        usageChunkChoicesLength = choices.length;
        usageChunkCount += 1;
        lastJsonChunkHadUsage = true;
      }
    } catch {
      // SSE comments and malformed diagnostics are not completion frames.
    }
  }

  const calls = [...toolCalls.entries()].sort(
    ([left], [right]) => left - right,
  );
  const parsedArguments = calls.map(([, call]) => {
    try {
      return JSON.parse(call.arguments) as unknown;
    } catch {
      return null;
    }
  });

  record("controlled_tool_stream_status", response.ok, {
    status: response.status,
  });
  record(
    "controlled_tool_stream_content_type",
    contentType.includes("text/event-stream"),
    { content_type: contentType },
  );
  record(
    "controlled_tool_stream_completed_once",
    doneCount === 1 && text.includes("data: [DONE]"),
    { done_count: doneCount },
  );
  record("controlled_tool_stream_has_no_text_content", content === "", {
    content,
  });
  record(
    "controlled_tool_stream_finish_reason",
    finishReason === "tool_calls",
    { finish_reason: finishReason },
  );
  record("controlled_tool_stream_single_parallel_batch", calls.length === 2, {
    calls: calls.length,
  });
  record(
    "controlled_tool_stream_call_identity",
    calls[0]?.[1].id === "call_controlled_weather" &&
      calls[0]?.[1].name === "get_weather" &&
      calls[1]?.[1].id === "call_controlled_time" &&
      calls[1]?.[1].name === "get_time",
    { calls: calls.map(([index, call]) => ({ ...call, index })) },
  );
  record(
    "controlled_tool_stream_arguments_reassembled",
    calls[0]?.[1].arguments === '{"city":"Paris"}' &&
      calls[1]?.[1].arguments === '{"timezone":"UTC"}',
    { arguments: calls.map(([, call]) => call.arguments) },
  );
  record(
    "controlled_tool_stream_arguments_valid_json",
    asRecord(parsedArguments[0]).city === "Paris" &&
      asRecord(parsedArguments[1]).timezone === "UTC",
    { parsed_arguments: parsedArguments },
  );
  record(
    "controlled_tool_stream_usage",
    usage?.prompt_tokens === 11 &&
      usage.completion_tokens === 7 &&
      usage.total_tokens === 18,
    { usage },
  );
  record(
    "controlled_tool_stream_terminal_usage_chunk",
    usageChunkCount === 1 &&
      usageChunkChoicesLength === 0 &&
      usageChunkBeforeDone,
    {
      choices: usageChunkChoicesLength,
      usage_before_done: usageChunkBeforeDone,
      usage_chunks: usageChunkCount,
    },
  );
  record("controlled_tool_stream_generation_id", Boolean(generationId), {
    generation_id: generationId || null,
  });
  record(
    "controlled_tool_stream_provider_request_id",
    providerRequestId.startsWith("fixture-openai-"),
    { provider_request_id: providerRequestId || null },
  );

  if (generationId && providerRequestId) {
    await verifyControlledToolCallServerEvidence({
      ...input,
      creditsBefore,
      generationId,
      providerRequestId,
    });
  }
}

async function verifyControlledToolCallServerEvidence(input: {
  authCookie: string;
  creditsBefore: CreditsSnapshot | null;
  generationId: string;
  key: string;
  keyId: string | null;
  model: string;
  providerRequestId: string;
  workspaceId: string | null;
}) {
  const generationResponse = await fetch(
    `${baseUrl}/api/v1/generation?id=${encodeURIComponent(input.generationId)}`,
    { headers: { authorization: `Bearer ${input.key}` } },
  );
  const generationBody = asRecord(await readJsonOrText(generationResponse));
  const generation = asRecord(generationBody.data);
  const costMicroUsd = readNumber(generation.total_cost_micro_usd);
  record(
    "controlled_tool_stream_generation_persisted",
    generationResponse.ok &&
      generation.id === input.generationId &&
      generation.streamed === true &&
      generation.finish_reason === "tool_calls" &&
      readNumber(generation.tokens_prompt) === 11 &&
      readNumber(generation.tokens_completion) === 7 &&
      readNumber(generation.tokens_total) === 18 &&
      costMicroUsd === 16 &&
      generation.api_key_id === input.keyId &&
      generation.workspace_id === input.workspaceId &&
      generation.model === input.model &&
      generation.provider_request_id === input.providerRequestId,
    {
      cost_micro_usd: costMicroUsd,
      finish_reason: generation.finish_reason ?? null,
      generation_id: generation.id ?? null,
      streamed: generation.streamed ?? null,
    },
  );

  const activityResponse = await fetch(
    `${baseUrl}/api/activity/events?generation=${encodeURIComponent(input.generationId)}&limit=5&page=1`,
    { headers: { cookie: input.authCookie } },
  );
  const activityBody = asRecord(await readJsonOrText(activityResponse));
  const activityRows = Array.isArray(activityBody.rows)
    ? activityBody.rows
    : [];
  record(
    "controlled_tool_stream_activity_links_generation",
    activityResponse.ok &&
      activityRows.some(
        (row) => asRecord(row).generationId === input.generationId,
      ),
    { rows: activityRows.length, status: activityResponse.status },
  );

  const ledgerResponse = await fetch(
    `${baseUrl}/api/billing/ledger?type=debit&generation=${encodeURIComponent(input.generationId)}`,
    { headers: { cookie: input.authCookie } },
  );
  const ledgerBody = asRecord(await readJsonOrText(ledgerResponse));
  const ledgerRows = Array.isArray(ledgerBody.data) ? ledgerBody.data : [];
  const ledgerRow = asRecord(ledgerRows[0]);
  record(
    "controlled_tool_stream_ledger_single_debit",
    ledgerResponse.ok &&
      ledgerRows.length === 1 &&
      ledgerRow.usage_event_id === input.generationId &&
      ledgerRow.type === "debit" &&
      readNumber(ledgerRow.amount_micro_usd) === -16,
    {
      amount_micro_usd: readNumber(ledgerRow.amount_micro_usd),
      rows: ledgerRows.length,
      usage_event_id: ledgerRow.usage_event_id ?? null,
    },
  );

  const creditsAfter = createdManagementPlaintextKey
    ? await readManagementCreditsSnapshot(createdManagementPlaintextKey)
    : null;
  const balanceDelta =
    input.creditsBefore?.balanceMicroUsd !== null &&
    input.creditsBefore?.balanceMicroUsd !== undefined &&
    creditsAfter?.balanceMicroUsd !== null &&
    creditsAfter?.balanceMicroUsd !== undefined
      ? input.creditsBefore.balanceMicroUsd - creditsAfter.balanceMicroUsd
      : null;
  const usageDelta =
    input.creditsBefore?.totalUsageMicroUsd !== null &&
    input.creditsBefore?.totalUsageMicroUsd !== undefined &&
    creditsAfter?.totalUsageMicroUsd !== null &&
    creditsAfter?.totalUsageMicroUsd !== undefined
      ? creditsAfter.totalUsageMicroUsd - input.creditsBefore.totalUsageMicroUsd
      : null;
  record(
    "controlled_tool_stream_credits_delta_matches_generation",
    input.creditsBefore?.ok === true &&
      creditsAfter?.ok === true &&
      costMicroUsd === 16 &&
      balanceDelta === costMicroUsd &&
      usageDelta === costMicroUsd &&
      readNumber(ledgerRow.balance_after_micro_usd) ===
        creditsAfter.balanceMicroUsd,
    {
      balance_delta_micro_usd: balanceDelta,
      cost_micro_usd: costMicroUsd,
      usage_delta_micro_usd: usageDelta,
    },
  );
}

async function verifyFirstPartyChatSessionCompletion(input: {
  authCookie: string;
  authEmail: string;
  model: string;
  workspaceId: string | null;
}) {
  const creditsBefore = createdManagementPlaintextKey
    ? await readManagementCreditsSnapshot(createdManagementPlaintextKey)
    : null;
  const dispatchesBefore = await readControlledProviderDispatches();
  const response = await fetch(`${baseUrl}/api/chat/completions`, {
    body: JSON.stringify({
      max_tokens: 32,
      messages: [
        {
          content: "Verify first-party Chat session accounting.",
          role: "user",
        },
      ],
      model: input.model,
      stream: true,
      stream_options: { include_usage: true },
    }),
    headers: {
      cookie: input.authCookie,
      "content-type": "application/json",
    },
    method: "POST",
  });
  const contentType = response.headers.get("content-type") ?? "";
  const generationId = response.headers.get("x-generation-id");
  const providerRequestId = response.headers.get("x-request-id");
  const streamText = await response.text();
  const dispatchesAfter = await readControlledProviderDispatches();
  const usage = readTerminalSseUsage(streamText);

  record("controlled_first_party_chat_session_status", response.ok, {
    error_body: response.ok ? null : streamText.slice(0, 500),
    status: response.status,
  });
  record(
    "controlled_first_party_chat_session_stream",
    contentType.includes("text/event-stream") &&
      streamText.includes("data: [DONE]"),
    { content_type: contentType },
  );
  record(
    "controlled_first_party_chat_session_provider_dispatch",
    dispatchesAfter === dispatchesBefore + 1,
    {
      dispatches_after: dispatchesAfter,
      dispatches_before: dispatchesBefore,
    },
  );
  record(
    "controlled_first_party_chat_session_usage",
    readNumber(usage.prompt_tokens) === 11 &&
      readNumber(usage.completion_tokens) === 7 &&
      readNumber(usage.total_tokens) === 18,
    usage,
  );
  record(
    "controlled_first_party_chat_session_generation_headers",
    Boolean(generationId) &&
      Boolean(providerRequestId?.startsWith("fixture-openai-")),
    {
      generation_id: generationId,
      provider_request_id: providerRequestId,
    },
  );

  if (!generationId) return;

  const [fixtureUser] = await db
    .select({ id: user.id })
    .from(user)
    .where(eq(user.email, input.authEmail))
    .limit(1);
  const internalKeys = fixtureUser
    ? await db
        .select({
          id: apiKey.id,
          userId: apiKey.userId,
          workspaceId: apiKey.workspaceId,
        })
        .from(apiKey)
        .where(
          and(
            eq(apiKey.userId, fixtureUser.id),
            eq(apiKey.name, FIRST_PARTY_CHAT_KEY_NAME),
            isNull(apiKey.disabledAt),
            isNull(apiKey.revokedAt),
          ),
        )
    : [];
  const internalKey = internalKeys[0];
  const [generation] = await db
    .select({
      apiKeyId: usageEvent.apiKeyId,
      completionTokens: usageEvent.completionTokens,
      costMicroUsd: usageEvent.costMicroUsd,
      model: usageEvent.model,
      promptTokens: usageEvent.promptTokens,
      provider: usageEvent.provider,
      providerRequestId: usageEvent.providerRequestId,
      statusCode: usageEvent.statusCode,
      streamed: usageEvent.streamed,
      totalTokens: usageEvent.totalTokens,
      userId: usageEvent.userId,
      workspaceId: usageEvent.workspaceId,
    })
    .from(usageEvent)
    .where(eq(usageEvent.id, generationId))
    .limit(1);
  const ledgers = await db
    .select({
      amountMicroUsd: creditLedger.amountMicroUsd,
      balanceAfterMicroUsd: creditLedger.balanceAfterMicroUsd,
      type: creditLedger.type,
      usageEventId: creditLedger.usageEventId,
    })
    .from(creditLedger)
    .where(
      and(
        eq(creditLedger.usageEventId, generationId),
        eq(creditLedger.type, "debit"),
      ),
    );
  const ledger = ledgers[0];

  record(
    "controlled_first_party_chat_internal_key_unique_and_scoped",
    internalKeys.length === 1 &&
      Boolean(internalKey) &&
      internalKey.userId === fixtureUser?.id &&
      Boolean(input.workspaceId) &&
      internalKey.workspaceId === input.workspaceId,
    {
      active_internal_key_count: internalKeys.length,
      internal_key_id: internalKey?.id ?? null,
      internal_key_user_id: internalKey?.userId ?? null,
      internal_key_workspace_id: internalKey?.workspaceId ?? null,
      user_id: fixtureUser?.id ?? null,
      workspace_id: input.workspaceId,
    },
  );
  record(
    "controlled_first_party_chat_generation_chain",
    Boolean(internalKey) &&
      generation?.userId === fixtureUser?.id &&
      generation?.apiKeyId === internalKey.id &&
      generation.workspaceId === input.workspaceId &&
      generation.model === input.model &&
      generation.provider === "openai" &&
      generation.providerRequestId === providerRequestId &&
      generation.statusCode === "200" &&
      generation.streamed === true &&
      generation.promptTokens === 11 &&
      generation.completionTokens === 7 &&
      generation.totalTokens === 18 &&
      generation.costMicroUsd === 16,
    {
      api_key_id: generation?.apiKeyId ?? null,
      completion_tokens: generation?.completionTokens ?? null,
      cost_micro_usd: generation?.costMicroUsd ?? null,
      model: generation?.model ?? null,
      prompt_tokens: generation?.promptTokens ?? null,
      provider: generation?.provider ?? null,
      provider_request_id: generation?.providerRequestId ?? null,
      status_code: generation?.statusCode ?? null,
      streamed: generation?.streamed ?? null,
      total_tokens: generation?.totalTokens ?? null,
      user_id: generation?.userId ?? null,
      workspace_id: generation?.workspaceId ?? null,
    },
  );
  record(
    "controlled_first_party_chat_ledger_chain",
    ledgers.length === 1 &&
      ledger?.usageEventId === generationId &&
      ledger.type === "debit" &&
      ledger.amountMicroUsd === -16,
    {
      amount_micro_usd: ledger?.amountMicroUsd ?? null,
      debit_count: ledgers.length,
      generation_id: ledger?.usageEventId ?? null,
      type: ledger?.type ?? null,
    },
  );

  const creditsAfter = createdManagementPlaintextKey
    ? await readManagementCreditsSnapshot(createdManagementPlaintextKey)
    : null;
  const balanceDelta =
    creditsBefore?.balanceMicroUsd !== null &&
    creditsBefore?.balanceMicroUsd !== undefined &&
    creditsAfter?.balanceMicroUsd !== null &&
    creditsAfter?.balanceMicroUsd !== undefined
      ? creditsBefore.balanceMicroUsd - creditsAfter.balanceMicroUsd
      : null;
  const usageDelta =
    creditsBefore?.totalUsageMicroUsd !== null &&
    creditsBefore?.totalUsageMicroUsd !== undefined &&
    creditsAfter?.totalUsageMicroUsd !== null &&
    creditsAfter?.totalUsageMicroUsd !== undefined
      ? creditsAfter.totalUsageMicroUsd - creditsBefore.totalUsageMicroUsd
      : null;
  record(
    "controlled_first_party_chat_credits_reconciled",
    creditsBefore?.ok === true &&
      creditsAfter?.ok === true &&
      creditsBefore.totalCreditsMicroUsd ===
        creditsAfter.totalCreditsMicroUsd &&
      balanceDelta === 16 &&
      usageDelta === 16 &&
      ledger?.balanceAfterMicroUsd === creditsAfter.balanceMicroUsd,
    {
      balance_after_micro_usd: creditsAfter?.balanceMicroUsd ?? null,
      balance_delta_micro_usd: balanceDelta,
      total_credits_after_micro_usd: creditsAfter?.totalCreditsMicroUsd ?? null,
      total_credits_before_micro_usd:
        creditsBefore?.totalCreditsMicroUsd ?? null,
      total_usage_delta_micro_usd: usageDelta,
    },
  );

  const visibleKeysResponse = await fetch(`${baseUrl}/api/keys`, {
    headers: { cookie: input.authCookie },
  });
  const visibleKeysBody = await readJsonOrText(visibleKeysResponse);
  record(
    "controlled_first_party_chat_internal_key_hidden",
    visibleKeysResponse.ok &&
      !JSON.stringify(visibleKeysBody).includes(FIRST_PARTY_CHAT_KEY_NAME) &&
      !JSON.stringify(visibleKeysBody).includes(internalKey?.id ?? generationId),
    {
      status: visibleKeysResponse.status,
    },
  );
}

function readTerminalSseUsage(streamText: string) {
  let usage: Record<string, unknown> = {};

  for (const line of streamText.split(/\r?\n/)) {
    if (!line.startsWith("data:")) continue;
    const payload = line.slice("data:".length).trim();
    if (!payload || payload === "[DONE]") continue;

    try {
      const chunk = asRecord(JSON.parse(payload));
      if (asRecord(chunk.usage).total_tokens !== undefined) {
        usage = asRecord(chunk.usage);
      }
    } catch {
      // Ignore SSE comments and non-JSON diagnostics.
    }
  }

  return usage;
}

type IsolatedStreamingAccount = {
  authCookie: string;
  managementKey: string;
  userId: string;
  key: string;
  keyId: string | null;
  model: string;
  workspaceId: string | null;
};

async function withIsolatedStreamingAccount(
  model: string,
  verify: (input: IsolatedStreamingAccount) => Promise<void>,
) {
  // Unknown costs deliberately block the owner's finite budget. Each failure
  // case needs its own account; never clear pending money to enable the next.
  const id = randomUUID();
  const authEmail = `smoke-stream-${id}@example.invalid`;
  const { hashPassword } = await import("better-auth/crypto");
  try {
    await db.transaction(async (tx) => {
      await tx.insert(user).values({ id, name: "Stream fixture", email: authEmail, emailVerified: true, createdAt: new Date(), updatedAt: new Date() });
      await tx.insert(account).values({ id: randomUUID(), userId: id, accountId: id, providerId: "credential", password: await hashPassword(smokeAuth.authPassword), createdAt: new Date(), updatedAt: new Date() });
      await tx.insert(userDataPolicy).values({ id: randomUUID(), userId: id, paidTrain: true });
      await tx.insert(creditWallet).values({ id: randomUUID(), userId: id, balanceMicroUsd: 10_000_000 });
      await tx.insert(creditLedger).values({ id: randomUUID(), userId: id, type: "grant", amountMicroUsd: 10_000_000, balanceAfterMicroUsd: 10_000_000 });
    });
    const authCookie = await getAuthCookie({ authEmail, authPassword: smokeAuth.authPassword });
    const management = await createSmokeManagementKeyRecord(authCookie);
    const readiness = await fetch(`${baseUrl}/api/keys`, { headers: { cookie: authCookie } });
    if (!readiness.ok) throw new Error(`Stream fixture readiness failed: ${readiness.status}`);
    const workspaceId = readDefaultWorkspaceId(asRecord(await readiness.json()));
    if (!workspaceId) throw new Error("Stream fixture has no default workspace.");
    const response = await fetch(`${baseUrl}/api/keys`, {
      method: "POST", headers: { cookie: authCookie, "content-type": "application/json", origin: new URL(baseUrl).origin },
      body: JSON.stringify({ name: "Isolated stream", allowedModels: model, workspaceId }),
    });
    const created = asRecord(await response.json());
    if (!response.ok || typeof created.plaintextKey !== "string" || typeof created.id !== "string") throw new Error("Stream fixture key creation failed.");
    await verify({ authCookie, managementKey: management.plaintextKey, userId: id, key: created.plaintextKey, keyId: created.id, workspaceId, model });
  } finally {
    await deleteFixtureUsers([id]);
  }
}

async function verifyPendingStreamingBilling(
  input: { generationId: string; userId: string },
  prefix: string,
) {
  const [request] = await db.select().from(inferenceBillingRequest).where(and(
    eq(inferenceBillingRequest.generationId, input.generationId),
    eq(inferenceBillingRequest.userId, input.userId),
  ));
  if (!request) {
    record(`${prefix}_pending_reservation`, false, { request_found: false });
    return null;
  }
  const attempts = await db.select().from(inferenceBillingAttempt).where(eq(inferenceBillingAttempt.billingRequestId, request.id));
  const entries = await db.select().from(creditLedger).where(and(
    eq(creditLedger.userId, input.userId),
    or(eq(creditLedger.usageEventId, input.generationId),
      eq(creditLedger.externalId, `inference:${request.id}:reservation`),
      eq(creditLedger.externalId, `inference:${request.id}:reservation-release`)),
  ));
  const held = request.state === "pending_reconciliation" && request.settledPlatformChargeMicroUsd === null &&
    attempts.length === 1 && attempts[0].state === "unknown" && attempts[0].upstreamCostMicroUsd === null &&
    entries.length === 1 && entries[0].type === "reservation" &&
    entries[0].amountMicroUsd === -request.authorizedPlatformChargeMicroUsd;
  record(`${prefix}_pending_reservation`, held, {
    billing_state: request.state, settled_charge: request.settledPlatformChargeMicroUsd,
    reservation_rows: entries.length, held_micro_usd: held ? request.authorizedPlatformChargeMicroUsd : null,
  });
  return held ? request.authorizedPlatformChargeMicroUsd : null;
}

async function verifyControlledStreamingError(input: {
  authCookie: string;
  managementKey: string;
  userId: string;
  key: string;
  keyId: string | null;
  model: string;
  workspaceId: string | null;
}) {
  let creditsBefore: CreditsSnapshot | null = null;
  let creditsBeforeError: string | null = null;
  if (input.managementKey) {
    try {
      creditsBefore = await readManagementCreditsSnapshot(
        input.managementKey,
      );
    } catch (error) {
      creditsBeforeError = readErrorMessage(error);
    }
  }
  record(
    "controlled_chat_mid_stream_error_credits_before_status",
    creditsBefore?.ok === true,
    {
      balance_micro_usd: creditsBefore?.balanceMicroUsd ?? null,
      error: creditsBeforeError,
      total_usage_micro_usd: creditsBefore?.totalUsageMicroUsd ?? null,
    },
  );

  let response: Response;
  try {
    response = await fetch(`${baseUrl}/v1/chat/completions`, {
      body: JSON.stringify({
        messages: [
          { content: "Trigger controlled mid-stream error.", role: "user" },
        ],
        model: input.model,
        stream: true,
      }),
      headers: {
        authorization: `Bearer ${input.key}`,
        "content-type": "application/json",
      },
      method: "POST",
    });
  } catch (error) {
    record(
      "controlled_chat_mid_stream_error_status",
      false,
      readErrorMessage(error),
    );
    return;
  }

  const text = await response.text();
  let streamError: Record<string, unknown> | null = null;
  let finishReason: unknown = null;
  for (const line of text.split(/\r?\n/)) {
    if (!line.startsWith("data:")) continue;
    try {
      const chunk = JSON.parse(line.slice("data:".length).trim()) as Record<
        string,
        unknown
      >;
      if (Object.keys(asRecord(chunk.error)).length > 0) {
        streamError = asRecord(chunk.error);
      }
      const choices = Array.isArray(chunk.choices) ? chunk.choices : [];
      finishReason = asRecord(choices[0]).finish_reason ?? finishReason;
    } catch {
      // A terminal OpenRouter-style error stream does not require [DONE].
    }
  }

  const metadata = asRecord(streamError?.metadata);
  const generationId = response.headers.get("x-generation-id")?.trim() ?? "";
  const providerRequestId = response.headers.get("x-request-id")?.trim() ?? "";
  record("controlled_chat_mid_stream_error_status", response.status === 200, {
    status: response.status,
  });
  record(
    "controlled_chat_mid_stream_error_type",
    readNumber(streamError?.code) === 502 &&
      metadata.error_type === "provider_unavailable",
    {
      code: readNumber(streamError?.code),
      error_type: metadata.error_type ?? null,
    },
  );
  record(
    "controlled_chat_mid_stream_error_finish_reason",
    finishReason === "error",
    { finish_reason: finishReason },
  );
  record(
    "controlled_chat_mid_stream_error_terminal",
    !text.includes("data: [DONE]"),
    { includes_done: text.includes("data: [DONE]") },
  );
  record(
    "controlled_chat_mid_stream_error_generation_id",
    Boolean(generationId),
    { generation_id: generationId || null },
  );
  record(
    "controlled_chat_mid_stream_error_provider_request_id",
    providerRequestId.startsWith("fixture-openai-"),
    { provider_request_id: providerRequestId || null },
  );

  if (generationId && providerRequestId) {
    await verifyControlledStreamingErrorServerEvidence({
      authCookie: input.authCookie,
      managementKey: input.managementKey,
      userId: input.userId,
      creditsBefore,
      generationId,
      key: input.key,
      keyId: input.keyId,
      model: input.model,
      providerRequestId,
      workspaceId: input.workspaceId,
    });
  }
}

async function verifyControlledStreamingErrorServerEvidence(input: {
  authCookie: string;
  managementKey: string;
  userId: string;
  creditsBefore: CreditsSnapshot | null;
  generationId: string;
  key: string;
  keyId: string | null;
  model: string;
  providerRequestId: string;
  workspaceId: string | null;
}) {
  const generationResponse = await fetch(
    `${baseUrl}/api/v1/generation?id=${encodeURIComponent(input.generationId)}`,
    { headers: { authorization: `Bearer ${input.key}` } },
  );
  const generationBody = asRecord(await readJsonOrText(generationResponse));
  const generation = asRecord(generationBody.data);
  record(
    "controlled_chat_mid_stream_error_generation_persisted",
    generationResponse.ok &&
      generation.id === input.generationId &&
      generation.status === "error" &&
      readNumber(generation.status_code) === 502 &&
      generation.streamed === true &&
      generation.finish_reason === "error" &&
      generation.error === "Controlled provider disconnected mid-stream.",
    {
      error: generation.error ?? null,
      finish_reason: generation.finish_reason ?? null,
      generation_id: generation.id ?? null,
      status: generation.status ?? null,
      status_code: readNumber(generation.status_code),
      streamed: generation.streamed ?? null,
    },
  );
  record(
    "controlled_chat_mid_stream_error_generation_unknown_cost",
    readNumber(generation.tokens_prompt) === 0 &&
      readNumber(generation.tokens_completion) === 0 &&
      readNumber(generation.tokens_total) === 0 &&
      generation.total_cost_micro_usd === null,
    {
      completion_tokens: readNumber(generation.tokens_completion),
      cost_micro_usd: readNumber(generation.total_cost_micro_usd),
      prompt_tokens: readNumber(generation.tokens_prompt),
      total_tokens: readNumber(generation.tokens_total),
    },
  );
  record(
    "controlled_chat_mid_stream_error_generation_scope_and_provider",
    Boolean(input.keyId) &&
      Boolean(input.workspaceId) &&
      generation.api_key_id === input.keyId &&
      generation.model === input.model &&
      generation.workspace_id === input.workspaceId &&
      generation.provider_request_id === input.providerRequestId,
    {
      api_key_id: generation.api_key_id ?? null,
      model: generation.model ?? null,
      provider_request_id: generation.provider_request_id ?? null,
      workspace_id: generation.workspace_id ?? null,
    },
  );

  const activityResponse = await fetch(
    `${baseUrl}/api/activity/events?generation=${encodeURIComponent(input.generationId)}&limit=5&page=1`,
    { headers: { cookie: input.authCookie } },
  );
  const activityBody = asRecord(await readJsonOrText(activityResponse));
  const activityRows = Array.isArray(activityBody.rows)
    ? activityBody.rows
    : [];
  const activityRow = asRecord(activityRows[0]);
  record(
    "controlled_chat_mid_stream_error_activity_links_failure",
    activityResponse.ok &&
      activityRows.length === 1 &&
      activityRow.generationId === input.generationId &&
      readNumber(activityRow.statusCode) === 502 &&
      readNumber(activityRow.totalTokens) === 0 &&
      activityRow.costMicroUsd === null &&
      activityRow.errorMessage ===
        "Controlled provider disconnected mid-stream.",
    {
      cost_micro_usd: readNumber(activityRow.costMicroUsd),
      error: activityRow.errorMessage ?? null,
      generation_id: activityRow.generationId ?? null,
      rows: activityRows.length,
      status: activityResponse.status,
      status_code: readNumber(activityRow.statusCode),
      total_tokens: readNumber(activityRow.totalTokens),
    },
  );

  const ledgerResponse = await fetch(
    `${baseUrl}/api/billing/ledger?type=debit&generation=${encodeURIComponent(input.generationId)}&limit=1&offset=0`,
    { headers: { cookie: input.authCookie } },
  );
  const ledgerBody = asRecord(await readJsonOrText(ledgerResponse));
  const ledgerRows = Array.isArray(ledgerBody.data) ? ledgerBody.data : [];
  record(
    "controlled_chat_mid_stream_error_has_no_debit",
    ledgerResponse.ok &&
      ledgerRows.length === 0 &&
      readNumber(ledgerBody.total) === 0 &&
      ledgerBody.generation_filter === input.generationId,
    {
      generation_filter: ledgerBody.generation_filter ?? null,
      rows: ledgerRows.length,
      status: ledgerResponse.status,
      total: readNumber(ledgerBody.total),
    },
  );

  const heldMicroUsd = await verifyPendingStreamingBilling(input, "controlled_chat_mid_stream_error");

  const creditsAfter = input.managementKey
    ? await readManagementCreditsSnapshot(input.managementKey)
    : null;
  record(
    "controlled_chat_mid_stream_error_credits_match_reservation",
    input.creditsBefore?.ok === true &&
      creditsAfter?.ok === true &&
      heldMicroUsd !== null &&
      input.creditsBefore.balanceMicroUsd !== null && creditsAfter.balanceMicroUsd !== null &&
      input.creditsBefore.balanceMicroUsd - creditsAfter.balanceMicroUsd === heldMicroUsd &&
      input.creditsBefore.totalCreditsMicroUsd ===
        creditsAfter.totalCreditsMicroUsd &&
      input.creditsBefore.totalUsageMicroUsd ===
        creditsAfter.totalUsageMicroUsd,
    {
      balance_after_micro_usd: creditsAfter?.balanceMicroUsd ?? null,
      balance_before_micro_usd: input.creditsBefore?.balanceMicroUsd ?? null,
      total_usage_after_micro_usd: creditsAfter?.totalUsageMicroUsd ?? null,
      total_usage_before_micro_usd:
        input.creditsBefore?.totalUsageMicroUsd ?? null,
    },
  );
}

async function verifyControlledStreamingCancellation(input: {
  authCookie: string;
  managementKey: string;
  userId: string;
  key: string;
  keyId: string | null;
  model: string;
  workspaceId: string | null;
}) {
  const providerStatsBefore = await readControlledProviderStats();
  const creditsBefore = input.managementKey
    ? await readManagementCreditsSnapshot(input.managementKey)
    : null;
  let response: Response;
  try {
    response = await fetch(`${baseUrl}/v1/chat/completions`, {
      body: JSON.stringify({
        messages: [
          { content: "Trigger controlled client cancellation.", role: "user" },
        ],
        model: input.model,
        stream: true,
      }),
      headers: {
        authorization: `Bearer ${input.key}`,
        "content-type": "application/json",
      },
      method: "POST",
    });
  } catch (error) {
    record(
      "controlled_chat_stream_cancellation_status",
      false,
      readErrorMessage(error),
    );
    return;
  }

  const generationId = response.headers.get("x-generation-id")?.trim() ?? "";
  const providerRequestId = response.headers.get("x-request-id")?.trim() ?? "";
  const reader = response.body?.getReader();
  const firstChunk = reader ? await reader.read() : null;
  const partialText = firstChunk?.value
    ? new TextDecoder().decode(firstChunk.value)
    : "";
  if (reader) await reader.cancel("controlled client cancellation");

  let providerStatsAfter = await readControlledProviderStats();
  const providerDeadline = Date.now() + 4_000;
  while (
    Date.now() < providerDeadline &&
    (readNumber(providerStatsAfter.cancellation_streams_disconnected) ?? 0) ===
      (readNumber(providerStatsBefore.cancellation_streams_disconnected) ?? 0)
  ) {
    await delay(100);
    providerStatsAfter = await readControlledProviderStats();
  }

  record(
    "controlled_chat_stream_cancellation_status",
    response.status === 200 && Boolean(reader) && firstChunk?.done === false,
    {
      first_chunk_done: firstChunk?.done ?? null,
      response_body: Boolean(reader),
      status: response.status,
    },
  );
  record(
    "controlled_chat_stream_cancellation_partial_content",
    partialText.includes("Partial response before cancellation.") &&
      !partialText.includes("data: [DONE]"),
    { partial_text: partialText },
  );
  record(
    "controlled_chat_stream_cancellation_generation_headers",
    Boolean(generationId) && providerRequestId.startsWith("fixture-openai-"),
    {
      generation_id: generationId || null,
      provider_request_id: providerRequestId || null,
    },
  );
  record(
    "controlled_chat_stream_cancellation_reaches_provider",
    (readNumber(providerStatsAfter.cancellation_streams_opened) ?? 0) -
      (readNumber(providerStatsBefore.cancellation_streams_opened) ?? 0) ===
      1 &&
      (readNumber(providerStatsAfter.cancellation_streams_disconnected) ?? 0) -
        (readNumber(providerStatsBefore.cancellation_streams_disconnected) ??
          0) ===
        1 &&
      (readNumber(providerStatsAfter.cancellation_streams_failsafe_completed) ??
        0) -
        (readNumber(
          providerStatsBefore.cancellation_streams_failsafe_completed,
        ) ?? 0) ===
        0,
    {
      disconnected_after: readNumber(
        providerStatsAfter.cancellation_streams_disconnected,
      ),
      disconnected_before: readNumber(
        providerStatsBefore.cancellation_streams_disconnected,
      ),
      failsafe_after: readNumber(
        providerStatsAfter.cancellation_streams_failsafe_completed,
      ),
      failsafe_before: readNumber(
        providerStatsBefore.cancellation_streams_failsafe_completed,
      ),
      opened_after: readNumber(providerStatsAfter.cancellation_streams_opened),
      opened_before: readNumber(
        providerStatsBefore.cancellation_streams_opened,
      ),
    },
  );

  if (generationId && providerRequestId) {
    await verifyControlledStreamingCancellationServerEvidence({
      authCookie: input.authCookie,
      managementKey: input.managementKey,
      userId: input.userId,
      creditsBefore,
      generationId,
      key: input.key,
      keyId: input.keyId,
      model: input.model,
      providerRequestId,
      workspaceId: input.workspaceId,
    });
  }
}

async function verifyControlledStreamingCancellationServerEvidence(input: {
  authCookie: string;
  managementKey: string;
  userId: string;
  creditsBefore: CreditsSnapshot | null;
  generationId: string;
  key: string;
  keyId: string | null;
  model: string;
  providerRequestId: string;
  workspaceId: string | null;
}) {
  let generationResponse: Response | null = null;
  let generation: Record<string, unknown> = {};
  const deadline = Date.now() + 5_000;
  while (Date.now() < deadline) {
    generationResponse = await fetch(
      `${baseUrl}/api/v1/generation?id=${encodeURIComponent(input.generationId)}`,
      { headers: { authorization: `Bearer ${input.key}` } },
    );
    const generationBody = asRecord(await readJsonOrText(generationResponse));
    generation = asRecord(generationBody.data);
    if (
      readNumber(generation.status_code) === 499 &&
      generation.cancelled === true
    ) {
      break;
    }
    await delay(100);
  }

  record(
    "controlled_chat_stream_cancellation_generation_persisted",
    generationResponse?.ok === true &&
      generation.id === input.generationId &&
      generation.status === "error" &&
      readNumber(generation.status_code) === 499 &&
      generation.streamed === true &&
      generation.cancelled === true &&
      generation.finish_reason === "cancelled" &&
      generation.error === "client_cancelled",
    {
      cancelled: generation.cancelled ?? null,
      error: generation.error ?? null,
      finish_reason: generation.finish_reason ?? null,
      generation_id: generation.id ?? null,
      status: generation.status ?? null,
      status_code: readNumber(generation.status_code),
      streamed: generation.streamed ?? null,
    },
  );
  record(
    "controlled_chat_stream_cancellation_generation_unknown_cost",
    readNumber(generation.tokens_prompt) === 0 &&
      readNumber(generation.tokens_completion) === 0 &&
      readNumber(generation.tokens_total) === 0 &&
      generation.total_cost_micro_usd === null,
    {
      completion_tokens: readNumber(generation.tokens_completion),
      cost_micro_usd: readNumber(generation.total_cost_micro_usd),
      prompt_tokens: readNumber(generation.tokens_prompt),
      total_tokens: readNumber(generation.tokens_total),
    },
  );
  record(
    "controlled_chat_stream_cancellation_scope_and_provider",
    Boolean(input.keyId) &&
      Boolean(input.workspaceId) &&
      generation.api_key_id === input.keyId &&
      generation.model === input.model &&
      generation.workspace_id === input.workspaceId &&
      generation.provider_request_id === input.providerRequestId,
    {
      api_key_id: generation.api_key_id ?? null,
      model: generation.model ?? null,
      provider_request_id: generation.provider_request_id ?? null,
      workspace_id: generation.workspace_id ?? null,
    },
  );

  const activityResponse = await fetch(
    `${baseUrl}/api/activity/events?generation=${encodeURIComponent(input.generationId)}&limit=1&page=1`,
    { headers: { cookie: input.authCookie } },
  );
  const activityBody = asRecord(await readJsonOrText(activityResponse));
  const activityRows = Array.isArray(activityBody.rows)
    ? activityBody.rows
    : [];
  const activityRow = asRecord(activityRows[0]);
  record(
    "controlled_chat_stream_cancellation_activity_links_generation",
    activityResponse.ok &&
      readNumber(activityBody.total) === 1 &&
      activityRows.length === 1 &&
      activityRow.generationId === input.generationId &&
      readNumber(activityRow.statusCode) === 499 &&
      activityRow.errorMessage === "client_cancelled",
    {
      error: activityRow.errorMessage ?? null,
      generation_id: activityRow.generationId ?? null,
      rows: activityRows.length,
      status_code: readNumber(activityRow.statusCode),
      total: readNumber(activityBody.total),
    },
  );

  const ledgerResponse = await fetch(
    `${baseUrl}/api/billing/ledger?type=debit&generation=${encodeURIComponent(input.generationId)}&limit=1&offset=0`,
    { headers: { cookie: input.authCookie } },
  );
  const ledgerBody = asRecord(await readJsonOrText(ledgerResponse));
  const ledgerRows = Array.isArray(ledgerBody.data) ? ledgerBody.data : [];
  record(
    "controlled_chat_stream_cancellation_has_no_debit",
    ledgerResponse.ok &&
      ledgerRows.length === 0 &&
      readNumber(ledgerBody.total) === 0 &&
      ledgerBody.generation_filter === input.generationId,
    {
      generation_filter: ledgerBody.generation_filter ?? null,
      rows: ledgerRows.length,
      total: readNumber(ledgerBody.total),
    },
  );

  const heldMicroUsd = await verifyPendingStreamingBilling(input, "controlled_chat_stream_cancellation");

  const creditsAfter = input.managementKey
    ? await readManagementCreditsSnapshot(input.managementKey)
    : null;
  record(
    "controlled_chat_stream_cancellation_credits_match_reservation",
    input.creditsBefore?.ok === true &&
      creditsAfter?.ok === true &&
      heldMicroUsd !== null &&
      input.creditsBefore.balanceMicroUsd !== null && creditsAfter.balanceMicroUsd !== null &&
      input.creditsBefore.balanceMicroUsd - creditsAfter.balanceMicroUsd === heldMicroUsd &&
      input.creditsBefore.totalCreditsMicroUsd ===
        creditsAfter.totalCreditsMicroUsd &&
      input.creditsBefore.totalUsageMicroUsd ===
        creditsAfter.totalUsageMicroUsd,
    {
      balance_after_micro_usd: creditsAfter?.balanceMicroUsd ?? null,
      balance_before_micro_usd: input.creditsBefore?.balanceMicroUsd ?? null,
      total_usage_after_micro_usd: creditsAfter?.totalUsageMicroUsd ?? null,
      total_usage_before_micro_usd:
        input.creditsBefore?.totalUsageMicroUsd ?? null,
    },
  );
}

async function verifyPostSuccessServerEvidence(input: {
  authCookie: string;
  generationId: string;
  key: string;
  keyId: string | null;
  model: string;
  workspaceId: string | null;
}) {
  const expectedProvider = findGatewayModel(input.model)?.provider ?? null;
  const managementKey = createdManagementPlaintextKey;

  if (!managementKey) {
    throw new Error("management key is required for post-success evidence");
  }

  const generationHref = `/api/v1/generation?id=${encodeURIComponent(
    input.generationId,
  )}`;
  postSuccessEvidence.generation_metadata_href = generationHref;
  postSuccessEvidence.dashboard_usage_href = `/dashboard?generation=${encodeURIComponent(input.generationId)}#usage`;
  postSuccessEvidence.dashboard_billing_href = `/dashboard?generation=${encodeURIComponent(input.generationId)}#billing`;

  const generationResponse = await fetch(`${baseUrl}${generationHref}`, {
    headers: { authorization: `Bearer ${input.key}` },
  });
  const generationBody = (await readJsonOrText(generationResponse)) as Record<
    string,
    unknown
  >;
  const generationData = asRecord(generationBody.data);
  const usageCostMicroUsd = readNumber(generationData.total_cost_micro_usd);
  postSuccessEvidence.generation_error = readString(generationData.error);
  postSuccessEvidence.generation_model = readString(generationData.model);
  postSuccessEvidence.generation_provider_name = readString(
    generationData.provider_name,
  );
  postSuccessEvidence.generation_provider_request_id = readString(
    generationData.provider_request_id,
  );
  postSuccessEvidence.generation_total_tokens = readNumber(
    generationData.tokens_total,
  );
  postSuccessEvidence.activity_evidence_found = generationResponse.ok;
  postSuccessEvidence.usage_cost_micro_usd = usageCostMicroUsd;
  record(
    "generation_metadata_with_platform_key_status",
    generationResponse.ok,
    {
      generation_id: input.generationId,
      status: generationResponse.status,
    },
  );
  record(
    "generation_metadata_matches_chat_completion",
    generationData.id === input.generationId,
    {
      generation_id: generationData.id ?? null,
      status: generationData.status ?? null,
    },
  );
  record(
    "generation_metadata_has_no_accounting_error",
    postSuccessEvidence.generation_error === null,
    { generation_error: postSuccessEvidence.generation_error },
  );
  record(
    "generation_provider_matches_selected_model",
    Boolean(expectedProvider) &&
      postSuccessEvidence.generation_provider_name === expectedProvider,
    {
      expected_provider: expectedProvider,
      generation_provider: postSuccessEvidence.generation_provider_name,
      model: input.model,
    },
  );
  if (controlledProviderFixture) {
    record(
      "controlled_provider_request_id_persisted",
      Boolean(postSuccessEvidence.provider_request_id) &&
        generationData.provider_request_id ===
          postSuccessEvidence.provider_request_id,
      {
        generation_provider_request_id:
          generationData.provider_request_id ?? null,
        response_provider_request_id: postSuccessEvidence.provider_request_id,
      },
    );
  }
  record(
    "provider_request_id_persisted",
    Boolean(postSuccessEvidence.provider_request_id) &&
      postSuccessEvidence.generation_provider_request_id ===
        postSuccessEvidence.provider_request_id,
    {
      generation_provider_request_id:
        postSuccessEvidence.generation_provider_request_id,
      response_provider_request_id: postSuccessEvidence.provider_request_id,
    },
  );
  record(
    "generation_usage_matches_response",
    (postSuccessEvidence.response_total_tokens ?? 0) > 0 &&
      postSuccessEvidence.generation_total_tokens ===
        postSuccessEvidence.response_total_tokens,
    {
      generation_total_tokens: postSuccessEvidence.generation_total_tokens,
      response_total_tokens: postSuccessEvidence.response_total_tokens,
    },
  );
  if (controlledProviderFixture) {
    record("controlled_generation_exact_cost", usageCostMicroUsd === 16, {
      total_cost_micro_usd: usageCostMicroUsd,
    });
  }
  postSuccessEvidence.generation_api_key_id =
    typeof generationData.api_key_id === "string"
      ? generationData.api_key_id
      : null;
  postSuccessEvidence.generation_workspace_id =
    typeof generationData.workspace_id === "string"
      ? generationData.workspace_id
      : generationData.workspace_id === null
        ? null
        : null;
  record(
    "generation_metadata_links_created_api_key",
    Boolean(input.keyId) && generationData.api_key_id === input.keyId,
    {
      created_api_key_id: input.keyId,
      generation_api_key_id: generationData.api_key_id ?? null,
      workspace_id: generationData.workspace_id ?? null,
    },
  );

  const currentKeyHref = "/api/v1/key";
  postSuccessEvidence.current_key_href = currentKeyHref;
  const currentKeyResponse = await fetch(`${baseUrl}${currentKeyHref}`, {
    headers: { authorization: `Bearer ${input.key}` },
  });
  const currentKeyBody = asRecord(await readJsonOrText(currentKeyResponse));
  const currentKeyData = asRecord(currentKeyBody.data);
  const currentKeyUsageMicroUsd = usdToMicroUsd(currentKeyData.usage);
  const currentKeyUsageDailyMicroUsd = usdToMicroUsd(
    currentKeyData.usage_daily,
  );
  postSuccessEvidence.current_key_usage_micro_usd = currentKeyUsageMicroUsd;
  postSuccessEvidence.current_key_usage_daily_micro_usd =
    currentKeyUsageDailyMicroUsd;
  postSuccessEvidence.current_key_usage_matches_generation =
    usageCostMicroUsd !== null &&
    currentKeyUsageMicroUsd === usageCostMicroUsd &&
    currentKeyUsageDailyMicroUsd === usageCostMicroUsd;
  record(
    "current_key_usage_matches_first_success_generation",
    currentKeyResponse.ok &&
      currentKeyBody.object === "key" &&
      currentKeyBody.status === "active" &&
      postSuccessEvidence.current_key_usage_matches_generation,
    {
      generation_cost_micro_usd: usageCostMicroUsd,
      status: currentKeyResponse.status,
      usage_daily_micro_usd: currentKeyUsageDailyMicroUsd,
      usage_micro_usd: currentKeyUsageMicroUsd,
    },
  );

  const activityHref = `/api/v1/activity?limit=25&page=1`;
  postSuccessEvidence.activity_href = activityHref;
  const activityResponse = await fetch(`${baseUrl}${activityHref}`, {
    headers: { authorization: `Bearer ${input.key}` },
  });
  const activityBody = (await readJsonOrText(activityResponse)) as Record<
    string,
    unknown
  >;
  const activityRows = Array.isArray(activityBody.data)
    ? activityBody.data
    : [];
  postSuccessEvidence.activity_aggregate_found = activityRows.some((row) => {
    const activity = asRecord(row);
    return (
      activity.model === input.model && readNumber(activity.requests) !== 0
    );
  });
  if (postSuccessEvidence.activity_aggregate_found) {
    postSuccessEvidence.activity_model = input.model;
  }
  record("activity_summary_with_platform_key_status", activityResponse.ok, {
    rows: activityRows.length,
    status: activityResponse.status,
  });
  record(
    "activity_summary_links_first_request_model",
    postSuccessEvidence.activity_aggregate_found,
    {
      model: input.model,
      rows: activityRows.length,
    },
  );
  const activityEventsHref = `/api/activity/events?generation=${encodeURIComponent(
    input.generationId,
  )}&limit=5&page=1`;
  postSuccessEvidence.activity_events_href = activityEventsHref;
  const activityEventsResponse = await fetch(
    `${baseUrl}${activityEventsHref}`,
    {
      headers: { cookie: input.authCookie },
    },
  );
  const activityEventsBody = (await readJsonOrText(
    activityEventsResponse,
  )) as Record<string, unknown>;
  const activityEventRows = Array.isArray(activityEventsBody.rows)
    ? activityEventsBody.rows
    : [];
  const activityEventRow = activityEventRows.find(
    (row) => asRecord(row).generationId === input.generationId,
  );
  const activityEvent = asRecord(activityEventRow);
  postSuccessEvidence.activity_event_found = Boolean(activityEventRow);
  postSuccessEvidence.activity_event_generation_id =
    typeof activityEvent.generationId === "string"
      ? String(activityEvent.generationId)
      : null;
  record(
    "activity_events_generation_filter_status",
    activityEventsResponse.ok,
    {
      generation_id: input.generationId,
      rows: activityEventRows.length,
      status: activityEventsResponse.status,
    },
  );
  record(
    "activity_events_links_first_request_generation",
    postSuccessEvidence.activity_event_generation_id === input.generationId,
    {
      activity_event_generation_id:
        postSuccessEvidence.activity_event_generation_id,
      generation_id: input.generationId,
    },
  );
  record(
    "activity_event_matches_generation_facts",
    Boolean(activityEventRow) &&
      activityEvent.model === input.model &&
      activityEvent.provider === expectedProvider &&
      activityEvent.providerRequestId ===
        postSuccessEvidence.generation_provider_request_id &&
      readNumber(activityEvent.totalTokens) ===
        postSuccessEvidence.generation_total_tokens &&
      readNumber(activityEvent.costMicroUsd) === usageCostMicroUsd,
    {
      activity_cost_micro_usd: readNumber(activityEvent.costMicroUsd),
      activity_model: activityEvent.model ?? null,
      activity_provider: activityEvent.provider ?? null,
      activity_provider_request_id: activityEvent.providerRequestId ?? null,
      activity_total_tokens: readNumber(activityEvent.totalTokens),
      generation_cost_micro_usd: usageCostMicroUsd,
      generation_provider: postSuccessEvidence.generation_provider_name,
      generation_provider_request_id:
        postSuccessEvidence.generation_provider_request_id,
      generation_total_tokens: postSuccessEvidence.generation_total_tokens,
    },
  );

  const ledgerHref = `/api/billing/ledger?type=debit&generation=${encodeURIComponent(
    input.generationId,
  )}`;
  postSuccessEvidence.billing_ledger_href = ledgerHref;
  const ledgerResponse = await fetch(`${baseUrl}${ledgerHref}`, {
    headers: { authorization: `Bearer ${managementKey}` },
  });
  const ledgerBody = (await readJsonOrText(ledgerResponse)) as Record<
    string,
    unknown
  >;
  const ledgerRows = Array.isArray(ledgerBody.data) ? ledgerBody.data : [];
  const expectsDebit = (usageCostMicroUsd ?? 0) > 0;
  postSuccessEvidence.billing_ledger_found = ledgerRows.some(
    (row) => asRecord(row).usage_event_id === input.generationId,
  );
  const ledgerRow = ledgerRows.find(
    (row) => asRecord(row).usage_event_id === input.generationId,
  );
  postSuccessEvidence.generation_debit_row_count = ledgerRows.length;
  postSuccessEvidence.generation_debit_type = readString(
    asRecord(ledgerRow).type,
  );
  postSuccessEvidence.generation_debit_amount_micro_usd = readNumber(
    asRecord(ledgerRow).amount_micro_usd,
  );
  postSuccessEvidence.generation_debit_balance_after_micro_usd = readNumber(
    asRecord(ledgerRow).balance_after_micro_usd,
  );
  postSuccessEvidence.billing_ledger_usage_event_id =
    typeof asRecord(ledgerRow).usage_event_id === "string"
      ? String(asRecord(ledgerRow).usage_event_id)
      : null;
  record(
    "billing_ledger_generation_filter_status",
    ledgerResponse.ok &&
      ledgerBody.auth_type === "management_key" &&
      typeof ledgerBody.actor_api_key_id === "string" &&
      ledgerBody.generation_filter === input.generationId,
    {
      actor_api_key_id: ledgerBody.actor_api_key_id ?? null,
      auth_type: ledgerBody.auth_type ?? null,
      generation_id: input.generationId,
      status: ledgerResponse.status,
    },
  );
  record(
    "billing_ledger_links_generation_when_cost_positive",
    !expectsDebit || postSuccessEvidence.billing_ledger_found,
    {
      generation_id: input.generationId,
      rows: ledgerRows.length,
      usage_cost_micro_usd: usageCostMicroUsd,
    },
  );

  if (managementCreditsBefore) {
    const creditsHref = "/api/v1/credits";
    postSuccessEvidence.credits_href = creditsHref;
    const creditsResponse = await fetch(`${baseUrl}${creditsHref}`, {
      headers: {
        authorization: `Bearer ${managementKey}`,
      },
    });
    const creditsBody = asRecord(await readJsonOrText(creditsResponse));
    const creditsData = asRecord(creditsBody.data);
    const totalCreditsMicroUsd = readNumber(
      creditsData.total_credits_micro_usd,
    );
    const totalUsageMicroUsd = readNumber(creditsData.total_usage_micro_usd);
    const balanceAfterMicroUsd = readNumber(creditsData.balance_micro_usd);
    postSuccessEvidence.credits_total_usage_micro_usd = totalUsageMicroUsd;
    postSuccessEvidence.credits_total_credits_before_micro_usd =
      managementCreditsBefore.totalCreditsMicroUsd;
    postSuccessEvidence.credits_total_credits_after_micro_usd =
      totalCreditsMicroUsd;
    postSuccessEvidence.credits_balance_before_micro_usd =
      managementCreditsBefore?.balanceMicroUsd ?? null;
    postSuccessEvidence.credits_balance_after_micro_usd = balanceAfterMicroUsd;
    postSuccessEvidence.credits_total_usage_before_micro_usd =
      managementCreditsBefore?.totalUsageMicroUsd ?? null;
    postSuccessEvidence.credits_total_usage_after_micro_usd =
      totalUsageMicroUsd;
    postSuccessEvidence.credits_balance_delta_micro_usd =
      managementCreditsBefore?.balanceMicroUsd !== null &&
      managementCreditsBefore?.balanceMicroUsd !== undefined &&
      balanceAfterMicroUsd !== null
        ? managementCreditsBefore.balanceMicroUsd - balanceAfterMicroUsd
        : null;
    postSuccessEvidence.credits_total_usage_delta_micro_usd =
      managementCreditsBefore?.totalUsageMicroUsd !== null &&
      managementCreditsBefore?.totalUsageMicroUsd !== undefined &&
      totalUsageMicroUsd !== null
        ? totalUsageMicroUsd - managementCreditsBefore.totalUsageMicroUsd
        : null;
    postSuccessEvidence.credits_delta_reconciled =
      usageCostMicroUsd !== null &&
      totalCreditsMicroUsd === managementCreditsBefore.totalCreditsMicroUsd &&
      postSuccessEvidence.credits_balance_delta_micro_usd ===
        usageCostMicroUsd &&
      postSuccessEvidence.credits_total_usage_delta_micro_usd ===
        usageCostMicroUsd &&
      (expectsDebit
        ? postSuccessEvidence.generation_debit_amount_micro_usd ===
            -usageCostMicroUsd &&
          postSuccessEvidence.generation_debit_row_count === 1 &&
          postSuccessEvidence.generation_debit_type === "debit" &&
          ledgerBody.generation_filter === input.generationId &&
          postSuccessEvidence.generation_debit_balance_after_micro_usd ===
            balanceAfterMicroUsd
        : postSuccessEvidence.generation_debit_row_count === 0 &&
          !postSuccessEvidence.billing_ledger_found);
    record(
      "management_credits_summary_after_first_success_status",
      creditsResponse.ok &&
        totalCreditsMicroUsd !== null &&
        totalUsageMicroUsd !== null &&
        balanceAfterMicroUsd !== null,
      {
        balance_micro_usd: balanceAfterMicroUsd,
        status: creditsResponse.status,
        total_credits_micro_usd: totalCreditsMicroUsd,
        total_usage_micro_usd: totalUsageMicroUsd,
      },
    );
    record(
      "management_credits_total_credits_unchanged",
      totalCreditsMicroUsd === managementCreditsBefore.totalCreditsMicroUsd,
      {
        total_credits_after_micro_usd: totalCreditsMicroUsd,
        total_credits_before_micro_usd:
          managementCreditsBefore.totalCreditsMicroUsd,
      },
    );

    const debitLedgerResponse = await fetch(
      `${baseUrl}/api/billing/ledger?type=debit&limit=100`,
      { headers: { authorization: `Bearer ${managementKey}` } },
    );
    const debitLedgerBody = asRecord(await readJsonOrText(debitLedgerResponse));
    const debitLedgerRows = Array.isArray(debitLedgerBody.data)
      ? debitLedgerBody.data
      : [];
    const debitTotalMicroUsd = debitLedgerRows.reduce((total, row) => {
      const amount = readNumber(asRecord(row).amount_micro_usd) ?? 0;
      return amount < 0 ? total + Math.abs(amount) : total;
    }, 0);
    postSuccessEvidence.credits_debit_total_micro_usd = debitTotalMicroUsd;
    postSuccessEvidence.credits_reconciled =
      creditsResponse.ok &&
      debitLedgerResponse.ok &&
      debitLedgerBody.auth_type === "management_key" &&
      typeof debitLedgerBody.actor_api_key_id === "string" &&
      debitLedgerBody.has_more === false &&
      totalUsageMicroUsd === debitTotalMicroUsd;
    record(
      "management_credits_total_usage_reconciles_debit_ledger",
      postSuccessEvidence.credits_reconciled,
      {
        debit_rows: debitLedgerRows.length,
        debit_total_micro_usd: debitTotalMicroUsd,
        has_more: debitLedgerBody.has_more ?? null,
        total_usage_micro_usd: totalUsageMicroUsd,
      },
    );
    record(
      "management_credits_first_success_delta_matches_generation",
      postSuccessEvidence.credits_delta_reconciled,
      {
        balance_after_micro_usd: balanceAfterMicroUsd,
        balance_before_micro_usd:
          managementCreditsBefore?.balanceMicroUsd ?? null,
        balance_delta_micro_usd:
          postSuccessEvidence.credits_balance_delta_micro_usd,
        generation_cost_micro_usd: usageCostMicroUsd,
        generation_debit_amount_micro_usd:
          postSuccessEvidence.generation_debit_amount_micro_usd,
        generation_debit_row_count:
          postSuccessEvidence.generation_debit_row_count,
        generation_debit_type: postSuccessEvidence.generation_debit_type,
        generation_filter: ledgerBody.generation_filter ?? null,
        total_usage_delta_micro_usd:
          postSuccessEvidence.credits_total_usage_delta_micro_usd,
      },
    );
    record(
      "first_success_dashboard_usage_and_billing_hrefs_share_generation",
      postSuccessEvidence.dashboard_usage_href.includes(input.generationId) &&
        postSuccessEvidence.dashboard_billing_href.includes(input.generationId),
      {
        dashboard_billing_href: postSuccessEvidence.dashboard_billing_href,
        dashboard_usage_href: postSuccessEvidence.dashboard_usage_href,
      },
    );
  }

  const keysResponse = await fetch(`${baseUrl}/api/keys`, {
    headers: { cookie: input.authCookie },
  });
  const keysBody = (await readJsonOrText(keysResponse)) as Record<
    string,
    unknown
  >;
  const keys = Array.isArray(keysBody.keys) ? keysBody.keys : [];
  const keyRow = keys.find((key) => asRecord(key).id === input.keyId);
  postSuccessEvidence.key_status_found =
    Boolean(input.keyId) && Boolean(keyRow);
  postSuccessEvidence.created_api_key_id = input.keyId;
  postSuccessEvidence.key_status_id = postSuccessEvidence.key_status_found
    ? input.keyId
    : null;
  postSuccessEvidence.key_status_workspace_id =
    typeof asRecord(keyRow).workspace_id === "string"
      ? String(asRecord(keyRow).workspace_id)
      : null;
  record(
    "api_key_status_remains_visible_after_first_request",
    keysResponse.ok,
    {
      key_found: postSuccessEvidence.key_status_found,
      key_id: input.keyId,
      status: keysResponse.status,
    },
  );
  record(
    "first_success_backend_facts_link_same_api_key",
    Boolean(input.keyId) &&
      postSuccessEvidence.generation_api_key_id === input.keyId &&
      postSuccessEvidence.key_status_id === input.keyId,
    {
      created_api_key_id: input.keyId,
      generation_api_key_id: postSuccessEvidence.generation_api_key_id,
      key_status_id: postSuccessEvidence.key_status_id,
      workspace_id: postSuccessEvidence.generation_workspace_id,
    },
  );
  record(
    "first_success_backend_facts_link_same_workspace",
    Boolean(input.workspaceId) &&
      postSuccessEvidence.create_receipt_workspace_id === input.workspaceId &&
      postSuccessEvidence.generation_workspace_id === input.workspaceId &&
      postSuccessEvidence.key_status_workspace_id === input.workspaceId,
    {
      create_receipt_workspace_id:
        postSuccessEvidence.create_receipt_workspace_id,
      expected_workspace_id: input.workspaceId,
      generation_workspace_id: postSuccessEvidence.generation_workspace_id,
      key_status_workspace_id: postSuccessEvidence.key_status_workspace_id,
    },
  );
  record(
    "first_success_backend_facts_link_same_generation",
    postSuccessEvidence.generation_id === input.generationId &&
      postSuccessEvidence.activity_event_generation_id === input.generationId &&
      (!expectsDebit ||
        postSuccessEvidence.billing_ledger_usage_event_id ===
          input.generationId),
    {
      billing_ledger_usage_event_id:
        postSuccessEvidence.billing_ledger_usage_event_id,
      activity_event_generation_id:
        postSuccessEvidence.activity_event_generation_id,
      generation_id: input.generationId,
      usage_cost_micro_usd: usageCostMicroUsd,
    },
  );

  postSuccessEvidence.status =
    postSuccessEvidence.activity_evidence_found &&
    postSuccessEvidence.activity_aggregate_found &&
    postSuccessEvidence.activity_event_generation_id === input.generationId &&
    (!expectsDebit || postSuccessEvidence.billing_ledger_found) &&
    postSuccessEvidence.credits_reconciled &&
    postSuccessEvidence.credits_delta_reconciled &&
    postSuccessEvidence.current_key_usage_matches_generation &&
    postSuccessEvidence.key_status_found &&
    postSuccessEvidence.generation_api_key_id === input.keyId &&
    postSuccessEvidence.generation_provider_request_id ===
      postSuccessEvidence.provider_request_id &&
    (postSuccessEvidence.response_total_tokens ?? 0) > 0 &&
    postSuccessEvidence.generation_total_tokens ===
      postSuccessEvidence.response_total_tokens &&
    postSuccessEvidence.generation_error === null &&
    Boolean(postSuccessEvidence.generation_model) &&
    Boolean(postSuccessEvidence.generation_provider_name) &&
    postSuccessEvidence.create_receipt_workspace_id === input.workspaceId &&
    postSuccessEvidence.generation_workspace_id === input.workspaceId &&
    postSuccessEvidence.key_status_workspace_id === input.workspaceId &&
    (!expectsDebit ||
      postSuccessEvidence.billing_ledger_usage_event_id === input.generationId)
      ? "verified"
      : "pending";
}

async function cleanupPlatformKey(
  authCookie: string,
  id: string,
  assertionName = "cleanup_platform_key",
) {
  try {
    const [key] = await db.select({ hash: apiKey.keyHash, workspaceId: apiKey.workspaceId })
      .from(apiKey).where(or(eq(apiKey.id, id), eq(apiKey.keyHash, id))).limit(1);
    if (!key?.workspaceId) throw new Error("Smoke cleanup requires its explicit workspace key scope.");
    const response = await fetch(`${baseUrl}/api/keys`, {
      body: JSON.stringify({ id: key.hash, workspaceId: key.workspaceId }),
      headers: {
        cookie: authCookie,
        "content-type": "application/json",
        origin: new URL(baseUrl).origin,
      },
      method: "DELETE",
    });
    record(assertionName, response.ok, { status: response.status });
  } catch (error) {
    record(assertionName, false, { message: readErrorMessage(error) });
  }
}

async function cleanupSmokeUser(email: string) {
  const assertionName = controlledProviderFixture
    ? "controlled_fixture_database_rows_removed"
    : "live_smoke_database_rows_removed";

  try {
    const [fixtureUser] = await db
      .select({ id: user.id })
      .from(user)
      .where(eq(user.email, email))
      .limit(1);
    const userId = fixtureUser?.id ?? null;

    await db.delete(verification).where(eq(verification.identifier, email));
    if (userId) {
      await deleteFixtureUsers([userId]);
    }

    const zero = { value: 0 };
    const [
      [remainingUser = zero],
      [remainingSessions = zero],
      [remainingAccounts = zero],
      [remainingWorkspaces = zero],
      [remainingKeys = zero],
      [remainingUsage = zero],
      [remainingWallets = zero],
      [remainingLedger = zero],
      [remainingVerification = zero],
    ] = await Promise.all([
      db.select({ value: count() }).from(user).where(eq(user.email, email)),
      userId
        ? db
            .select({ value: count() })
            .from(session)
            .where(eq(session.userId, userId))
        : Promise.resolve([zero]),
      userId
        ? db
            .select({ value: count() })
            .from(account)
            .where(eq(account.userId, userId))
        : Promise.resolve([zero]),
      userId
        ? db
            .select({ value: count() })
            .from(workspace)
            .where(eq(workspace.userId, userId))
        : Promise.resolve([zero]),
      userId
        ? db
            .select({ value: count() })
            .from(apiKey)
            .where(eq(apiKey.userId, userId))
        : Promise.resolve([zero]),
      userId
        ? db
            .select({ value: count() })
            .from(usageEvent)
            .where(eq(usageEvent.userId, userId))
        : Promise.resolve([zero]),
      userId
        ? db
            .select({ value: count() })
            .from(creditWallet)
            .where(eq(creditWallet.userId, userId))
        : Promise.resolve([zero]),
      userId
        ? db
            .select({ value: count() })
            .from(creditLedger)
            .where(eq(creditLedger.userId, userId))
        : Promise.resolve([zero]),
      db
        .select({ value: count() })
        .from(verification)
        .where(eq(verification.identifier, email)),
    ]);
    const remaining = {
      accounts: remainingAccounts.value,
      api_keys: remainingKeys.value,
      credit_ledger: remainingLedger.value,
      credit_wallets: remainingWallets.value,
      sessions: remainingSessions.value,
      usage_events: remainingUsage.value,
      users: remainingUser.value,
      verifications: remainingVerification.value,
      workspaces: remainingWorkspaces.value,
    };

    record(
      assertionName,
      Object.values(remaining).every((value) => value === 0),
      remaining,
    );
  } catch (error) {
    record(assertionName, false, {
      message: readErrorMessage(error),
    });
  }
}

async function verifyRevokedApiKey(
  plaintextKey: string,
  assertionName: string,
) {
  try {
    const response = await fetch(`${baseUrl}/api/v1/key`, {
      headers: { authorization: `Bearer ${plaintextKey}` },
    });
    const body = (await readJsonOrText(response)) as Record<string, unknown>;
    const error = asRecord(body.error);
    record(
      assertionName,
      response.status === 401 && error.code === "invalid_api_key",
      { code: error.code ?? null, status: response.status },
    );
  } catch (error) {
    record(assertionName, false, { message: readErrorMessage(error) });
  }
}

function readRecommendedModel(body: Record<string, unknown> | null) {
  const model = asRecord(body?.recommended_model);
  const id = model.id;
  return typeof id === "string" && id ? id : null;
}

function readSmokeModelOverride() {
  const requested = process.env.SMOKE_MODEL?.trim();

  if (!requested) return null;

  const model = findGatewayModel(requested);

  if (!model) {
    throw new Error(
      `SMOKE_MODEL does not resolve to a gateway model: ${requested}`,
    );
  }

  if (controlledProviderFixture && model.provider !== "openai") {
    throw new Error(
      `SMOKE_MODEL must resolve to an OpenAI model for the controlled provider fixture: ${requested}`,
    );
  }

  return model.id;
}

function buildServerPreflightEvidence() {
  const dashboardStatus = asRecord(
    readAssertionValue("dashboard_authenticated_status"),
  );
  const readinessStatus = asRecord(readAssertionValue("readiness_status"));
  const createKeyStatus = asRecord(
    readAssertionValue("create_platform_key_status"),
  );
  const createdKey = asRecord(
    readAssertionValue("create_platform_key_returns_hash_locator"),
  );
  const keyPrefix = asRecord(
    readAssertionValue("create_platform_key_returns_one_time_sk_agw_secret"),
  );
  const modelsStatus = asRecord(
    readAssertionValue("models_endpoint_with_platform_key_status"),
  );
  const modelsObject = asRecord(
    readAssertionValue("models_endpoint_with_platform_key_object"),
  );
  const providerBlocker = asRecord(
    readAssertionValue("chat_completion_runtime_provider_blocker"),
  );

  return {
    api_key: {
      created: hasPassedAssertion("create_platform_key_status"),
      id: typeof createdKey.id === "string" ? createdKey.id : createdKeyId,
      key_prefix:
        typeof keyPrefix.key_prefix === "string" ? keyPrefix.key_prefix : null,
      status:
        typeof createKeyStatus.status === "number"
          ? createKeyStatus.status
          : null,
    },
    base_url: baseUrl,
    chat_provider_blocker: runtimeBlockers.includes(
      "chat_completion_runtime_provider_blocker",
    )
      ? {
          code:
            typeof providerBlocker.code === "string"
              ? providerBlocker.code
              : null,
          status:
            typeof providerBlocker.status === "number"
              ? providerBlocker.status
              : null,
        }
      : null,
    dashboard: {
      authenticated: hasPassedAssertion("dashboard_authenticated_status"),
      status:
        typeof dashboardStatus.status === "number"
          ? dashboardStatus.status
          : null,
    },
    dashboard_entrypoints: [
      "/dashboard#billing",
      "/dashboard#byok",
      "/dashboard#api-keys",
      "/dashboard#usage",
    ],
    model: selectedModel,
    models_probe: {
      count: typeof modelsObject.count === "number" ? modelsObject.count : null,
      object:
        typeof modelsObject.object === "string" ? modelsObject.object : null,
      passed: hasPassedAssertion("models_endpoint_with_platform_key_status"),
      status:
        typeof modelsStatus.status === "number" ? modelsStatus.status : null,
    },
    object: "personal_first_success_server_preflight_evidence",
    readiness: {
      loaded: hasPassedAssertion("readiness_status"),
      status:
        typeof readinessStatus.status === "number"
          ? readinessStatus.status
          : null,
    },
    source: controlledProviderFixture
      ? "controlled_provider_fixture"
      : "live_provider",
  };
}

function record(name: string, passed: boolean, value?: unknown) {
  assertions.push({ name, passed, value });
}

function recordRuntimeBlocker(name: string, value?: unknown) {
  if (!runtimeBlockers.includes(name)) {
    runtimeBlockers.push(name);
  }

  record(name, false, value);
}

async function ensureLocalViteDevServer() {
  if (!isLocalSmokeTarget(baseUrl)) {
    return null;
  }

  if (externallyManagedControlledProviderFixture) {
    return null;
  }

  const existing = await probePath(managedViteProbePath, 3_000);
  if (existing.ok) {
    if (
      controlledProviderFixture &&
      !externallyManagedControlledProviderFixture
    ) {
      recordRuntimeBlocker("controlled_provider_fixture_existing_server", {
        base_url: baseUrl,
        next_action:
          "Run the controlled fixture smoke against an unused SMOKE_BASE_URL port so the smoke can launch Vite with fixture provider env.",
      });
    }
    return null;
  }

  const url = new URL(baseUrl);
  const port = url.port || "3000";
  const child = spawn(
    viteDevCommand[0],
    [
      viteDevCommand[1],
      "dev",
      "--port",
      port,
      "--strictPort",
      "--host",
      url.hostname,
    ],
    {
      env: buildManagedViteEnv(),
      stdio: ["ignore", "pipe", "pipe"],
    },
  );
  let output = "";
  let exitCode: number | null = null;

  const appendOutput = (chunk: Buffer | string) => {
    output += String(chunk);
    if (output.length > 6000) {
      output = output.slice(-6000);
    }
  };

  child.stdout.on("data", appendOutput);
  child.stderr.on("data", appendOutput);
  child.on("exit", (code) => {
    exitCode = code;
  });

  const deadline = Date.now() + 180_000;
  while (Date.now() < deadline) {
    const probe = await probePath(managedViteProbePath, 15_000);
    if (probe.ok) {
      record("managed_vite_dev_server_ready", true, {
        base_url: baseUrl,
        command: viteDevCommand.join(" "),
        probe_path: managedViteProbePath,
        status: probe.status,
      });
      return child;
    }

    if (exitCode !== null) {
      break;
    }

    await delay(1_000);
  }

  child.kill("SIGTERM");
  throw new Error(
    `managed vite dev server did not become ready for ${baseUrl}: ${output.trim()}`,
  );
}

async function ensureControlledProviderFixture() {
  if (!controlledProviderFixture) {
    return null;
  }

  if (externallyManagedControlledProviderFixture) {
    fixtureOpenAiBaseUrl = process.env.OPENAI_BASE_URL ?? null;
    record("controlled_provider_fixture_ready", Boolean(fixtureOpenAiBaseUrl), {
      command: "external controlled-provider orchestrator",
      openai_base_url: fixtureOpenAiBaseUrl,
    });
    return null;
  }

  const child = spawn(fakeProviderCommand[0], fakeProviderCommand.slice(1), {
    env: process.env,
    stdio: ["ignore", "pipe", "pipe"],
  });
  let output = "";
  let exitCode: number | null = null;

  const appendOutput = (chunk: Buffer | string) => {
    output += String(chunk);
    if (output.length > 6000) {
      output = output.slice(-6000);
    }
  };

  child.stderr.on("data", appendOutput);
  child.on("exit", (code) => {
    exitCode = code;
  });

  const ready = new Promise<string>((resolve, reject) => {
    child.stdout.on("data", (chunk: Buffer | string) => {
      appendOutput(chunk);
      for (const line of String(chunk).split("\n")) {
        const parsed = parseFixtureReadyLine(line);
        if (parsed) {
          resolve(parsed);
          return;
        }
      }
    });

    child.once("error", reject);
  });

  try {
    fixtureOpenAiBaseUrl = await Promise.race([
      ready,
      delay(10_000).then(() => {
        throw new Error("controlled provider fixture did not become ready");
      }),
    ]);
  } catch (error) {
    child.kill("SIGTERM");
    throw new Error(
      `${readErrorMessage(error)}: ${output.trim() || `exit=${exitCode ?? "running"}`}`,
    );
  }

  record("controlled_provider_fixture_ready", true, {
    command: fakeProviderCommand.join(" "),
    openai_base_url: fixtureOpenAiBaseUrl,
  });

  return child;
}

function buildManagedViteEnv() {
  const managedEnv = {
    ...process.env,
    BETTER_AUTH_URL: baseUrl,
  };

  if (!controlledProviderFixture || !fixtureOpenAiBaseUrl) {
    return managedEnv;
  }

  return {
    ...managedEnv,
    OPENAI_API_KEY: process.env.OPENAI_API_KEY || "sk-fixture-openai",
    OPENAI_BASE_URL: fixtureOpenAiBaseUrl,
  };
}

function parseFixtureReadyLine(line: string) {
  if (!line.trim()) return null;

  try {
    const parsed = JSON.parse(line) as Record<string, unknown>;
    return parsed.object === "fake_openai_provider" &&
      parsed.status === "ready" &&
      typeof parsed.base_url === "string"
      ? parsed.base_url
      : null;
  } catch {
    return null;
  }
}

async function stopManagedViteServer(child: ReturnType<typeof spawn> | null) {
  if (!child || child.exitCode !== null || child.signalCode !== null) {
    return;
  }

  child.kill("SIGTERM");
  await Promise.race([
    new Promise<void>((resolve) => child.once("exit", () => resolve())),
    delay(2_000).then(() => undefined),
  ]);

  if (child.exitCode === null && child.signalCode === null) {
    child.kill("SIGKILL");
  }
}

async function probePath(path: string, timeoutMs: number) {
  try {
    const response = await fetch(`${baseUrl}${path}`, {
      signal: AbortSignal.timeout(timeoutMs),
    });
    const body = await response.text();

    return {
      ok: response.status === 200 && body.trim() === "null",
      status: response.status,
    };
  } catch {
    return {
      ok: false,
      status: null,
    };
  }
}

function isLocalSmokeTarget(target: string) {
  try {
    const url = new URL(target);
    return ["localhost", "127.0.0.1", "::1"].includes(url.hostname);
  } catch {
    return false;
  }
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function readGenerationId(response: Response, body: Record<string, unknown>) {
  const header = response.headers.get("x-generation-id");
  const metadata = asRecord(body.openrouter_metadata);
  const candidates = [header, body.id, metadata.generation_id];

  for (const candidate of candidates) {
    if (typeof candidate === "string" && candidate.trim()) {
      return candidate.trim();
    }
  }

  return null;
}

function readNumber(value: unknown) {
  const number = typeof value === "number" ? value : Number(value);
  return Number.isFinite(number) ? number : null;
}

function usdToMicroUsd(value: unknown) {
  const usd = readNumber(value);
  return usd === null ? null : Math.round(usd * 1_000_000);
}

function readString(value: unknown) {
  return typeof value === "string" && value.length > 0 ? value : null;
}

async function readJsonOrText(response: Response) {
  const text = await response.text();
  if (!text) return {};

  try {
    return JSON.parse(text) as unknown;
  } catch {
    return { text };
  }
}

function isRuntimeBlockerCode(code: string, status: number) {
  return (
    status === 429 ||
    status >= 500 ||
    [
      "provider_runtime_not_configured",
      "provider_route_unavailable",
      "provider_unavailable",
      "insufficient_quota",
      "rate_limit_error",
      "rate_limit_exceeded",
      "upstream_rate_limited",
      "upstream_error",
      "upstream_request_failed",
      "upstream_timeout",
    ].includes(code)
  );
}

function buildRuntimeResolution() {
  const hasProviderBlocker = runtimeBlockers.includes(
    "chat_completion_runtime_provider_blocker",
  );
  const hasSmokeBaseUrlBlocker = runtimeBlockers.includes(
    "smoke_base_url_unavailable",
  );
  const hasAuthRuntimeBlocker = runtimeBlockers.includes(
    "auth_session_runtime_unavailable",
  );
  const providerRecovery = hasProviderBlocker ? buildProviderRecovery() : null;

  return {
    dashboard_entrypoints: [
      "/dashboard#billing",
      "/dashboard#byok",
      "/dashboard#api-keys",
      "/dashboard#usage",
    ],
    model: selectedModel,
    next_action: hasAuthRuntimeBlocker
      ? "start_database_and_verify_auth_session"
      : hasSmokeBaseUrlBlocker
        ? "start_local_server_or_set_smoke_base_url"
        : hasProviderBlocker
          ? (providerRecovery?.support_packet.next_action ??
            "resolve_provider_quota_or_byok_before_live_first_success")
          : "none",
    object: "personal_first_success_runtime_resolution",
    pre_provider_checks: {
      api_key_created: hasPassedAssertion("create_platform_key_status"),
      dashboard_authenticated: hasPassedAssertion(
        "dashboard_authenticated_status",
      ),
      models_probe_passed: hasPassedAssertion(
        "models_endpoint_with_platform_key_status",
      ),
      readiness_loaded: hasPassedAssertion("readiness_status"),
    },
    provider_blocker: hasProviderBlocker,
    provider_recovery: providerRecovery,
    auth_runtime_blocker: hasAuthRuntimeBlocker,
    smoke_base_url_blocker: hasSmokeBaseUrlBlocker,
    support_copy: hasAuthRuntimeBlocker
      ? [
          "The app process is reachable, but Better Auth could not create and verify a server session.",
          "Start the configured PostgreSQL DATABASE_URL and apply auth migrations.",
          "Rerun the controlled first-success smoke before evaluating API key, billing, usage, or Chat behavior.",
        ]
      : hasSmokeBaseUrlBlocker
        ? [
            `The personal first-success smoke could not reach ${baseUrl}.`,
            "Start the local app, or set SMOKE_BASE_URL to a reachable hosted/staging app.",
            "Rerun the smoke before judging API key, billing, usage, or Chat first-success behavior.",
          ]
        : hasProviderBlocker
          ? [
              "The gateway platform key, Dashboard readiness, and /v1/models probe passed.",
              "The first Chat request reached provider execution but the provider returned a runtime blocker.",
              "Check billing credits, provider quota, BYOK credentials, and model routing before rerunning this smoke.",
              "Open /dashboard#billing to check shared credits and ledger rows.",
              "Open /dashboard#byok to check BYOK credentials and upstream provider quota.",
              "Open /dashboard#api-keys to confirm key scope, limits, and workspace membership.",
              "Open /dashboard#usage to confirm whether server-side usage evidence was written.",
            ]
          : [],
  };
}

function buildProviderRecovery() {
  const providerBlocker = asRecord(
    assertions.find(
      (assertion) =>
        assertion.name === "chat_completion_runtime_provider_blocker",
    )?.value,
  );
  const blockerCode =
    typeof providerBlocker.code === "string" && providerBlocker.code
      ? providerBlocker.code
      : null;
  const blockerStatus =
    typeof providerBlocker.status === "number" ? providerBlocker.status : null;
  const retryAfter = readString(providerBlocker.retry_after);
  const classification = classifyProviderRecovery(
    blockerCode ?? "",
    blockerStatus ?? 0,
    retryAfter,
  );

  return {
    blocker_code: blockerCode,
    blocker_status: blockerStatus,
    kind: classification.kind,
    provider_request_id: readString(providerBlocker.provider_request_id),
    retry_after: classification.retry_after,
    retryable: classification.retryable,
    dashboard_actions: [
      {
        href: "/dashboard#billing",
        key: "check_billing_credits",
        label: "Check billing credits and ledger rows",
      },
      {
        href: "/dashboard#byok",
        key: "check_byok_provider_quota",
        label: "Check BYOK credentials and upstream provider quota",
      },
      {
        href: "/dashboard#api-keys",
        key: "check_api_key_scope",
        label: "Check API key scope, limits, and workspace membership",
      },
      {
        href: "/dashboard#usage",
        key: "check_usage_evidence",
        label: "Check server-side usage evidence",
      },
    ],
    object: "personal_first_success_provider_recovery",
    openrouter_reference: {
      facts: [
        "API requests authenticate with Bearer API keys.",
        "API keys can have credit limits, so credit readiness is part of first-success recovery.",
        "402 means the account or API key has insufficient credits.",
        "429 means the request is rate limited and should honor Retry-After when present.",
        "BYOK lets a workspace route through provider keys while keeping provider quota recovery separate from gateway key creation.",
      ],
      related_urls: [
        "https://openrouter.ai/docs/api-reference/authentication",
        "https://openrouter.ai/docs/api/reference/errors-and-debugging",
        "https://openrouter.ai/docs/api/reference/limits",
        "https://openrouter.ai/docs/guides/overview/auth/byok",
      ],
      surface: "OpenRouter Authentication/API Keys",
      url: "https://openrouter.ai/docs/api-reference/authentication",
    },
    support_packet: {
      dashboard_entrypoints: [
        "/dashboard#billing",
        "/dashboard#byok",
        "/dashboard#api-keys",
        "/dashboard#usage",
      ],
      model: selectedModel,
      next_action: classification.next_action,
      pre_provider_checks_passed:
        hasPassedAssertion("dashboard_authenticated_status") &&
        hasPassedAssertion("readiness_status") &&
        hasPassedAssertion("create_platform_key_status") &&
        hasPassedAssertion("models_endpoint_with_platform_key_status"),
      recovery_action_count: 4,
      smoke: "personal-first-success",
      source: controlledProviderFixture
        ? "controlled_provider_fixture"
        : "live_provider",
    },
  };
}

function classifyProviderRecovery(
  code: string,
  status: number,
  retryAfter: string | null,
) {
  const normalizedCode = code.toLowerCase();
  const quotaBlocked =
    normalizedCode.includes("insufficient_quota") ||
    normalizedCode.includes("insufficient_credit") ||
    normalizedCode.includes("payment_required");

  if (quotaBlocked) {
    return {
      kind: "provider_quota",
      next_action: "resolve_provider_quota_or_byok_before_live_first_success",
      retry_after: retryAfter,
      retryable: false,
    };
  }

  const rateLimited =
    status === 429 ||
    normalizedCode.includes("rate_limit") ||
    normalizedCode.includes("rate_limited");
  if (rateLimited) {
    return {
      kind: "rate_limit",
      next_action: "wait_for_retry_window_then_retry_first_success",
      retry_after: retryAfter,
      retryable: true,
    };
  }

  return {
    kind: "provider_unavailable",
    next_action: retryAfter
      ? "wait_for_retry_window_then_retry_first_success"
      : "check_provider_route_then_retry_first_success",
    retry_after: retryAfter,
    retryable: Boolean(retryAfter) || status >= 500,
  };
}

function buildControlledProviderFixtureMetadata() {
  return {
    enabled: controlledProviderFixture,
    expected_openai_base_url:
      fixtureOpenAiBaseUrl ?? process.env.OPENAI_BASE_URL ?? null,
    expected_script: "scripts/smoke/fake-openai-provider.ts",
    object: "personal_first_success_controlled_provider_fixture",
    required_response_header: "x-request-id: fixture-openai-*",
  };
}

async function readControlledProviderDispatches() {
  const body = await readControlledProviderStats();
  return body.chat_completion_dispatches as number;
}

async function readControlledProviderStats() {
  const configuredOrigin = process.env.SMOKE_FAKE_PROVIDER_ORIGIN;
  const origin =
    configuredOrigin ??
    (fixtureOpenAiBaseUrl ? new URL(fixtureOpenAiBaseUrl).origin : null);

  if (!origin) {
    throw new Error("controlled provider origin is unavailable");
  }

  const response = await fetch(`${origin}/__fixture/stats`);
  const body = (await readJsonOrText(response)) as Record<string, unknown>;

  if (!response.ok || typeof body.chat_completion_dispatches !== "number") {
    throw new Error(
      `controlled provider stats unavailable: status=${response.status}`,
    );
  }

  return body;
}

function isSmokeBaseUrlUnavailableError(error: unknown) {
  const message = readErrorMessage(error);
  return (
    message === "fetch failed" ||
    message.includes("Smoke fetch timed out") ||
    message.includes("ECONNREFUSED") ||
    message.includes("ENOTFOUND") ||
    message.includes("EAI_AGAIN")
  );
}

function isAuthRequestUnavailableError(error: unknown) {
  const message = readErrorMessage(error);
  return (
    message.includes("/api/auth/") &&
    (message.includes("Smoke fetch timed out") ||
      message.includes("ECONNREFUSED") ||
      message.includes("fetch failed"))
  );
}

function hasPassedAssertion(name: string) {
  return assertions.some(
    (assertion) => assertion.name === name && assertion.passed,
  );
}

function readAssertionValue(name: string) {
  return assertions.find((assertion) => assertion.name === name)?.value;
}

function readErrorMessage(error: unknown) {
  return error instanceof Error ? error.message : String(error);
}

function includesHtmlOrSerializedSelector(html: string, selector: string) {
  return (
    html.includes(selector) ||
    html.includes(selector.replaceAll('"', '\\"')) ||
    html.includes(selector.replaceAll('"', "&quot;"))
  );
}

function persistArtifacts(payload: typeof artifact) {
  writeJson(jsonArtifactPath, payload);
  writeText(markdownArtifactPath, renderMarkdown(payload));
  writeText(csvArtifactPath, renderCsv(payload.assertions));
}

function writeJson(path: string, value: unknown) {
  writeText(path, `${JSON.stringify(value, null, 2)}\n`);
}

function writeText(path: string, value: string) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, value);
}

function renderMarkdown(payload: typeof artifact) {
  return [
    `# Personal First Success Smoke`,
    ``,
    `- Status: ${payload.status}`,
    `- Ready: ${payload.ready}`,
    `- Model: ${payload.model}`,
    `- Runtime blockers: ${payload.runtime_blockers.join(", ") || "none"}`,
    `- Next action: ${payload.runtime_resolution.next_action}`,
    `- Server preflight evidence: ${payload.server_preflight_evidence.object}`,
    ``,
    `| Assertion | Passed |`,
    `| --- | --- |`,
    ...payload.assertions.map(
      (assertion) =>
        `| ${assertion.name} | ${assertion.passed ? "yes" : "no"} |`,
    ),
    ``,
  ].join("\n");
}

function renderCsv(rows: Array<Assertion>) {
  return [
    "name,passed,value",
    ...rows.map((row) =>
      [
        csvEscape(row.name),
        row.passed ? "true" : "false",
        csvEscape(row.value === undefined ? "" : JSON.stringify(row.value)),
      ].join(","),
    ),
    "",
  ].join("\n");
}

function csvEscape(value: string) {
  return `"${value.replaceAll('"', '""')}"`;
}
