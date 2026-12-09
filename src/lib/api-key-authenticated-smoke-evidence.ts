export const API_KEY_AUTHENTICATED_SMOKE_REQUIRED_STEPS = Object.freeze([
  "readiness",
  "create_key",
  "models_probe",
  "first_chat_completion",
  "support_probe_failure_handoff",
] as const);

type SmokeStatus = "blocked" | "failed" | "passed";
type SafeRecord = Record<string, unknown>;

export type ApiKeyAuthenticatedSmokeEvidenceEvaluation = Readonly<{
  missingSteps: readonly string[];
  modelsProbeEvidenceReady: boolean;
  observedSteps: readonly string[];
  status: SmokeStatus;
}>;

export function evaluateApiKeyAuthenticatedSmokeEvidence(
  input: unknown,
): ApiKeyAuthenticatedSmokeEvidenceEvaluation {
  const smokeResult = readRecord(input);
  const steps = Array.isArray(smokeResult?.steps)
    ? smokeResult.steps.map(readRecord)
    : [];
  const observedSteps = steps.flatMap((step) =>
    typeof step?.name === "string" ? [step.name] : [],
  );
  const missingSteps = API_KEY_AUTHENTICATED_SMOKE_REQUIRED_STEPS.filter(
    (requiredName) =>
      steps.filter((step) => step?.name === requiredName).length !== 1,
  );
  const modelsProbe =
    steps.find((step) => step?.name === "models_probe") ?? null;
  const modelsProbeEvidenceReady =
    steps.filter((step) => step?.name === "models_probe").length === 1 &&
    modelsProbe?.status === "passed" &&
    modelsProbe.endpoint === "/v1/models" &&
    modelsProbe.expected_object === "list" &&
    modelsProbe.response_object === "list" &&
    typeof modelsProbe.model_count === "number" &&
    Number.isSafeInteger(modelsProbe.model_count) &&
    modelsProbe.model_count > 0;
  const requiredStepStatuses = steps
    .filter((step) =>
      API_KEY_AUTHENTICATED_SMOKE_REQUIRED_STEPS.some(
        (requiredName) => step?.name === requiredName,
      ),
    )
    .map((step) => step?.status);
  const topLevelStatus = smokeResult?.status;
  let status: SmokeStatus = "blocked";

  if (
    topLevelStatus === "blocked" ||
    requiredStepStatuses.includes("blocked")
  ) {
    status = "blocked";
  } else if (
    topLevelStatus === "failed" ||
    requiredStepStatuses.includes("failed")
  ) {
    status = "failed";
  } else if (
    smokeResult?.object ===
      "dashboard_api_key_create_authenticated_smoke_result" &&
    topLevelStatus === "passed" &&
    missingSteps.length === 0 &&
    API_KEY_AUTHENTICATED_SMOKE_REQUIRED_STEPS.every((requiredName) =>
      steps.some(
        (step) => step?.name === requiredName && step.status === "passed",
      ),
    ) &&
    modelsProbeEvidenceReady
  ) {
    status = "passed";
  }

  return Object.freeze({
    missingSteps: Object.freeze([...missingSteps]),
    modelsProbeEvidenceReady,
    observedSteps: Object.freeze([...observedSteps]),
    status,
  });
}

function readRecord(value: unknown): SafeRecord | null {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as SafeRecord)
    : null;
}
