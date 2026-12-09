import { existsSync, readFileSync } from "node:fs";

const liveArtifactPath =
  ".artifacts/automation/openrouter-personal-first-success-live-smoke.json";
const selfTest = process.argv.includes("--self-test");

if (selfTest) {
  runSelfTest();
} else {
  verifyArtifact(liveArtifactPath);
}

function verifyArtifact(path: string) {
  if (!existsSync(path)) {
    fail([`live artifact is missing: ${path}`]);
  }

  const artifact = JSON.parse(readFileSync(path, "utf8")) as unknown;
  const errors = validateLiveEvidence(artifact);
  if (errors.length > 0) {
    fail(errors);
  }

  console.log("Personal first-success live evidence passed.");
}

function validateLiveEvidence(value: unknown) {
  const errors: Array<string> = [];
  const artifact = asRecord(value);
  const evidence = asRecord(artifact.post_success_evidence);
  const fixture = asRecord(artifact.controlled_provider_fixture);
  const generationId = readString(evidence.generation_id);
  const providerRequestId = readString(evidence.provider_request_id);
  const generationProviderRequestId = readString(
    evidence.generation_provider_request_id,
  );
  const responseTotalTokens = readNumber(evidence.response_total_tokens);
  const generationTotalTokens = readNumber(evidence.generation_total_tokens);
  const usageCost = readNumber(evidence.usage_cost_micro_usd);
  const creditsBalanceDelta = readNumber(
    evidence.credits_balance_delta_micro_usd,
  );
  const creditsUsageDelta = readNumber(
    evidence.credits_total_usage_delta_micro_usd,
  );
  const totalCreditsBefore = readNumber(
    evidence.credits_total_credits_before_micro_usd,
  );
  const totalCreditsAfter = readNumber(
    evidence.credits_total_credits_after_micro_usd,
  );
  const createdKeyId = readString(evidence.created_api_key_id);
  const workspaceId = readString(evidence.expected_workspace_id);

  expect(errors, artifact.status === "passed", "smoke status must be passed");
  expect(errors, artifact.ready === true, "smoke must be ready");
  expect(
    errors,
    Array.isArray(artifact.runtime_blockers) &&
      artifact.runtime_blockers.length === 0,
    "runtime blockers must be empty",
  );
  expect(
    errors,
    fixture.enabled === false,
    "controlled provider fixture must be disabled",
  );
  expect(
    errors,
    evidence.source === "live_provider",
    "evidence source must be live_provider",
  );
  expect(
    errors,
    evidence.status === "verified",
    "post-success evidence must be verified",
  );
  expect(errors, Boolean(generationId), "generation id is required");
  expect(
    errors,
    Boolean(providerRequestId) &&
      !providerRequestId?.startsWith("fixture-openai-"),
    "a non-fixture provider request id is required",
  );
  expect(
    errors,
    generationProviderRequestId === providerRequestId,
    "response and generation provider request ids must match",
  );
  expect(
    errors,
    Boolean(readString(evidence.generation_provider_name)) &&
      Boolean(readString(evidence.generation_model)),
    "generation provider and model are required",
  );
  expect(
    errors,
    readString(evidence.generation_error) === null,
    "generation must not carry an accounting error",
  );
  expect(
    errors,
    (responseTotalTokens ?? 0) > 0 &&
      generationTotalTokens === responseTotalTokens,
    "response and generation token totals must match and be positive",
  );
  expect(
    errors,
    usageCost !== null && usageCost >= 0,
    "usage cost must be present",
  );
  expect(
    errors,
    Boolean(generationId) &&
      evidence.activity_event_generation_id === generationId,
    "activity event must reference the generation",
  );
  expect(
    errors,
    usageCost === 0 || evidence.billing_ledger_usage_event_id === generationId,
    "positive-cost usage must reference the generation ledger entry",
  );
  expect(
    errors,
    evidence.credits_reconciled === true &&
      evidence.credits_delta_reconciled === true,
    "credits totals and first-success delta must be reconciled",
  );
  expect(
    errors,
    usageCost !== null &&
      creditsBalanceDelta === usageCost &&
      creditsUsageDelta === usageCost,
    "credits balance and usage deltas must match generation cost",
  );
  expect(
    errors,
    totalCreditsBefore !== null && totalCreditsAfter === totalCreditsBefore,
    "total credits must remain unchanged after inference",
  );
  expect(
    errors,
    usageCost !== null &&
      (usageCost === 0
        ? evidence.generation_debit_row_count === 0 &&
          evidence.billing_ledger_found === false
        : evidence.generation_debit_row_count === 1 &&
          evidence.generation_debit_type === "debit" &&
          evidence.generation_debit_amount_micro_usd === -usageCost),
    "generation debit must match positive cost or be absent for zero cost",
  );
  expect(
    errors,
    Boolean(createdKeyId) &&
      evidence.generation_api_key_id === createdKeyId &&
      evidence.key_status_id === createdKeyId,
    "generation and key status must reference the created key",
  );
  expect(
    errors,
    Boolean(workspaceId) &&
      evidence.create_receipt_workspace_id === workspaceId &&
      evidence.generation_workspace_id === workspaceId &&
      evidence.key_status_workspace_id === workspaceId,
    "key, generation, and receipt must share one workspace",
  );

  return errors;
}

function runSelfTest() {
  const valid = buildValidArtifact();
  const validErrors = validateLiveEvidence(valid);
  const fixtureErrors = validateLiveEvidence({
    ...valid,
    controlled_provider_fixture: { enabled: true },
    post_success_evidence: {
      ...asRecord(valid.post_success_evidence),
      provider_request_id: "fixture-openai-request",
      source: "controlled_provider_fixture",
    },
  });
  const blockedErrors = validateLiveEvidence({
    ...valid,
    ready: false,
    runtime_blockers: ["provider_unavailable"],
    status: "blocked",
  });
  const mismatchedGenerationErrors = validateLiveEvidence({
    ...valid,
    post_success_evidence: {
      ...asRecord(valid.post_success_evidence),
      activity_event_generation_id: "gen-other",
    },
  });
  const missingCreditsErrors = validateLiveEvidence({
    ...valid,
    post_success_evidence: {
      ...asRecord(valid.post_success_evidence),
      credits_delta_reconciled: false,
      credits_reconciled: false,
    },
  });
  const accountingErrorErrors = validateLiveEvidence({
    ...valid,
    post_success_evidence: {
      ...asRecord(valid.post_success_evidence),
      generation_error: "stream_usage_unavailable",
    },
  });

  if (
    validErrors.length > 0 ||
    fixtureErrors.length === 0 ||
    blockedErrors.length === 0 ||
    mismatchedGenerationErrors.length === 0 ||
    missingCreditsErrors.length === 0 ||
    accountingErrorErrors.length === 0
  ) {
    fail([
      `valid=${validErrors.length}`,
      `fixture=${fixtureErrors.length}`,
      `blocked=${blockedErrors.length}`,
      `generation_mismatch=${mismatchedGenerationErrors.length}`,
      `missing_credits=${missingCreditsErrors.length}`,
      `accounting_error=${accountingErrorErrors.length}`,
    ]);
  }

  console.log("Personal first-success live evidence self-test passed.");
}

function buildValidArtifact() {
  return {
    controlled_provider_fixture: { enabled: false },
    post_success_evidence: {
      activity_event_generation_id: "gen-live",
      billing_ledger_usage_event_id: "gen-live",
      billing_ledger_found: true,
      credits_balance_delta_micro_usd: 1,
      credits_delta_reconciled: true,
      credits_reconciled: true,
      credits_total_credits_after_micro_usd: 5_000_000,
      credits_total_credits_before_micro_usd: 5_000_000,
      credits_total_usage_delta_micro_usd: 1,
      create_receipt_workspace_id: "workspace-live",
      created_api_key_id: "key-live",
      expected_workspace_id: "workspace-live",
      generation_api_key_id: "key-live",
      generation_debit_amount_micro_usd: -1,
      generation_debit_row_count: 1,
      generation_debit_type: "debit",
      generation_error: null,
      generation_id: "gen-live",
      generation_model: "provider/model-live",
      generation_provider_name: "provider-live",
      generation_provider_request_id: "provider-request-live",
      generation_total_tokens: 3,
      generation_workspace_id: "workspace-live",
      key_status_id: "key-live",
      key_status_workspace_id: "workspace-live",
      provider_request_id: "provider-request-live",
      response_total_tokens: 3,
      source: "live_provider",
      status: "verified",
      usage_cost_micro_usd: 1,
    },
    ready: true,
    runtime_blockers: [],
    status: "passed",
  };
}

function expect(errors: Array<string>, condition: boolean, message: string) {
  if (!condition) {
    errors.push(message);
  }
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object"
    ? value as Record<string, unknown>
    : {};
}

function readString(value: unknown) {
  return typeof value === "string" && value.length > 0 ? value : null;
}

function readNumber(value: unknown) {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function fail(errors: Array<string>): never {
  console.error("Personal first-success live evidence failed:");
  for (const error of errors) {
    console.error(`- ${error}`);
  }
  process.exit(1);
}
