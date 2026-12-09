import { describe, expect, it } from "vitest";

import { evaluateApiKeyAuthenticatedSmokeEvidence } from "#/lib/api-key-authenticated-smoke-evidence";

function validSmokeResult(): {
  object: string;
  status: string;
  steps: Array<Record<string, unknown>>;
} {
  return {
    object: "dashboard_api_key_create_authenticated_smoke_result",
    status: "passed",
    steps: [
      { name: "readiness", status: "passed" },
      { name: "create_key", status: "passed" },
      {
        endpoint: "/v1/models",
        expected_object: "list",
        model_count: 3,
        name: "models_probe",
        response_object: "list",
        status: "passed",
      },
      { name: "first_chat_completion", status: "passed" },
      { name: "support_probe_failure_handoff", status: "passed" },
    ],
  };
}

describe("evaluateApiKeyAuthenticatedSmokeEvidence", () => {
  it("accepts one complete internally consistent result", () => {
    expect(evaluateApiKeyAuthenticatedSmokeEvidence(validSmokeResult())).toEqual(
      expect.objectContaining({
        missingSteps: [],
        modelsProbeEvidenceReady: true,
        status: "passed",
      }),
    );
  });

  it.each(["failed", "blocked"] as const)(
    "does not let a top-level passed status override a %s required step",
    (status) => {
      const result = validSmokeResult();
      result.steps[1] = { name: "create_key", status };

      expect(evaluateApiKeyAuthenticatedSmokeEvidence(result).status).toBe(
        status,
      );
    },
  );

  it("fails closed for missing or duplicate required steps", () => {
    const missing = validSmokeResult();
    missing.steps = missing.steps.filter((step) => step.name !== "readiness");
    const duplicate = validSmokeResult();
    duplicate.steps.push({ name: "readiness", status: "passed" });

    expect(evaluateApiKeyAuthenticatedSmokeEvidence(missing)).toMatchObject({
      missingSteps: ["readiness"],
      status: "blocked",
    });
    expect(evaluateApiKeyAuthenticatedSmokeEvidence(duplicate)).toMatchObject({
      missingSteps: ["readiness"],
      status: "blocked",
    });
  });

  it.each([
    { endpoint: "/api/models" },
    { expected_object: "model.list" },
    { response_object: "model.list" },
    { model_count: 0 },
    { model_count: 1.5 },
  ])("rejects invalid models probe evidence %#", (override) => {
    const result = validSmokeResult();
    result.steps[2] = { ...result.steps[2], ...override };

    expect(evaluateApiKeyAuthenticatedSmokeEvidence(result)).toMatchObject({
      modelsProbeEvidenceReady: false,
      status: "blocked",
    });
  });

  it("allows additive future steps without trusting them as required evidence", () => {
    const result = validSmokeResult();
    result.steps.push({ name: "future_optional_step", status: "failed" });

    expect(evaluateApiKeyAuthenticatedSmokeEvidence(result)).toMatchObject({
      missingSteps: [],
      modelsProbeEvidenceReady: true,
      status: "passed",
    });
  });
});
