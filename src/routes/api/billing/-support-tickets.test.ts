import { describe, expect, it } from "vitest";

import {
  buildSupportActionLogLimitReadinessReviewPack,
  buildSupportActionLogProductionLaunchReviewPack,
  buildSupportActionLogRedactionReviewCloseoutBatchExport,
  buildSupportActionLogRedactionReviewPack,
  buildSupportFinalAuditGateExternalTicketActionPacket,
  filterSupportActionLogEntriesForRequest,
  readSupportActionLogProductionLaunchEvidence,
  readSupportActionLogRedactionSummary,
  serializeSupportActionLogRedactionReviewCsv,
  serializeSupportActionLogRedactionReviewCloseoutBatchCsv,
  serializeSupportActionLogRedactionReviewCloseoutBatchMarkdown,
  serializeSupportActionLogRedactionReviewMarkdown,
  serializeSupportActionLogCsv,
  serializeSupportActionLogLimitReadinessReviewCsv,
  serializeSupportActionLogLimitReadinessReviewMarkdown,
  serializeSupportActionLogMarkdown,
  serializeSupportActionLogProductionLaunchReviewCsv,
  serializeSupportActionLogProductionLaunchReviewMarkdown,
  serializeSupportCloseoutAuditSummaryCsv,
  serializeSupportCloseoutAuditSummaryMarkdown,
  serializeSupportCloseoutLogCsv,
  serializeSupportCloseoutLogMarkdown,
  type SupportActionLogRow,
  type SupportCloseoutAuditSummary,
  type SupportCloseoutLogRow,
} from "#/lib/support-action-log.server";
import {
  buildExternalTicketBulkHandoffResultReceipt,
  buildApiKeyAuthenticatedSmokeResultSupportReceipt,
  buildApiKeyLimitReadinessReviewSupportReceipt,
  buildApiKeyModelsProbeFailureSupportReceipt,
  buildLimitReadinessDispatchExecutionGate,
} from "#/routes/api/billing/support-tickets";

const twoItemPostBatchVerificationHref =
  "/api/billing/support-tickets?format=support-closeout-reconciliation&support_action=api_key_authenticated_smoke&applied_status=recorded&closeout_status=ready_to_close&expected_close_ready_count=2";
const oneItemPostBatchVerificationHref =
  "/api/billing/support-tickets?format=support-closeout-reconciliation&support_action=api_key_authenticated_smoke&applied_status=recorded&closeout_status=ready_to_close&expected_close_ready_count=1";

describe("buildApiKeyModelsProbeFailureSupportReceipt", () => {
  it("records failed /v1/models probe evidence without retaining plaintext keys", () => {
    const receipt = buildApiKeyModelsProbeFailureSupportReceipt({
      evidenceHrefs: ["/dashboard#api-keys", "/custom-evidence"],
      generatedAt: "2026-06-15T16:51:48.528Z",
      operatorNote: null,
      probeReceipt: {
        api_key: "sk-agw_secret",
        checked_at: "2026-06-15T16:50:00.000Z",
        endpoint: "/v1/models",
        model_count: null,
        object: "dashboard_api_key_models_probe_receipt",
        ok: false,
        plaintextKey: "sk-agw_secret",
        plaintext_key: "sk-agw_secret",
        status: 503,
        status_text: "Service unavailable",
        support_handoff: {
          api_key_id: "key_123",
          key_last4: "abcd",
          receipt_href: "/dashboard#api-keys",
        },
      },
    });

    expect(receipt).toMatchObject({
      object: "billing_support_api_key_models_probe_failure_receipt",
      action: "record_api_key_models_probe_failure",
      apply_status: "recorded",
      plaintext_key_policy: {
        plaintext_key_allowed: false,
        receipt_must_omit_fields: ["plaintextKey", "plaintext_key", "api_key"],
      },
      probe_receipt_sanitization: {
        object: "billing_support_api_key_models_probe_receipt_sanitization",
        plaintext_key_removed: true,
        redacted_fields: ["plaintextKey", "plaintext_key", "api_key"],
        retained_fields: [
          "checked_at",
          "endpoint",
          "model_count",
          "object",
          "ok",
          "status",
          "status_text",
          "support_handoff",
        ],
        sanitized: true,
      },
      probe_receipt: {
        object: "dashboard_api_key_models_probe_receipt",
        ok: false,
        status: 503,
        support_handoff: {
          api_key_id: "key_123",
          key_last4: "abcd",
        },
      },
      severity: "warning",
      support_closeout_recommendation: {
        close_ticket_allowed: false,
        recommended_next_action: "attach_audit_verification",
      },
    });
    expect(receipt.evidence_hrefs).toEqual([
      "/dashboard#api-keys",
      "/v1/models",
      "/api/billing/support-tickets?format=support-action-log&support_action=api_key_models_probe_failure&apply_status=recorded",
      "/custom-evidence",
    ]);
    expect(JSON.stringify(receipt)).not.toContain("sk-agw_secret");
  });

  it("allows closeout when a replayed /v1/models probe succeeds", () => {
    const receipt = buildApiKeyModelsProbeFailureSupportReceipt({
      generatedAt: "2026-06-15T16:51:48.528Z",
      probeReceipt: {
        checked_at: "2026-06-15T16:50:00.000Z",
        endpoint: "/v1/models",
        model_count: 8,
        object: "dashboard_api_key_models_probe_receipt",
        ok: true,
        status: 200,
        status_text: "OK",
        support_handoff: null,
      },
    });

    expect(receipt).toMatchObject({
      severity: "info",
      probe_receipt_sanitization: {
        plaintext_key_removed: false,
        redacted_fields: [],
        sanitized: true,
      },
      support_closeout_recommendation: {
        close_ticket_allowed: true,
        recommended_next_action: "close_ticket",
      },
      next_heartbeat_input: {
        commercial_feature_focus: "api_key_models_probe_failure_support_intake",
        blocked_work_items: [],
      },
    });
    expect(
      receipt.support_closeout_recommendation.required_evidence_hrefs,
    ).toContain("/v1/models");
  });
});

describe("buildApiKeyAuthenticatedSmokeResultSupportReceipt", () => {
  it("records blocked authenticated create-key smoke without retaining secrets", () => {
    const receipt = buildApiKeyAuthenticatedSmokeResultSupportReceipt({
      evidenceHrefs: ["/custom-smoke-evidence"],
      generatedAt: "2026-06-15T19:53:49.662Z",
      operatorNote: null,
      smokeResult: {
        object: "dashboard_api_key_create_authenticated_smoke_result",
        status: "blocked",
        plaintextKey: "sk-agw_secret",
        steps: [
          {
            name: "readiness",
            status: "passed",
          },
          {
            authorization: "Bearer sk-agw_secret",
            name: "create_key",
            status: "blocked",
          },
        ],
      },
    });

    expect(receipt).toMatchObject({
      object: "billing_support_api_key_authenticated_smoke_receipt",
      action: "record_api_key_authenticated_smoke_result",
      apply_status: "blocked",
      category: "api_key_risk",
      plaintext_key_policy: {
        object:
          "billing_support_api_key_authenticated_smoke_plaintext_key_policy",
        plaintext_key_allowed: false,
        receipt_must_omit_fields: [
          "plaintextKey",
          "plaintext_key",
          "api_key",
          "authorization",
        ],
      },
      queue_name: "api_key_authenticated_smoke",
      severity: "warning",
      smoke_contract: {
        object: "billing_support_api_key_authenticated_smoke_contract",
        source_object: "dashboard_api_key_create_authenticated_smoke_plan",
        observed_steps: ["readiness", "create_key"],
        missing_steps: [
          "models_probe",
          "first_chat_completion",
          "support_probe_failure_handoff",
        ],
      },
      smoke_result: {
        object: "dashboard_api_key_create_authenticated_smoke_result",
        status: "blocked",
        steps: [
          { name: "readiness", status: "passed" },
          { name: "create_key", status: "blocked" },
        ],
      },
      smoke_result_sanitization: {
        object:
          "billing_support_api_key_authenticated_smoke_result_sanitization",
        plaintext_key_removed: true,
        redacted_field_paths: ["plaintextKey", "steps[1].authorization"],
        sanitized: true,
      },
      smoke_status: "blocked",
      production_launch_evidence: {
        object: "billing_support_api_key_authenticated_smoke_launch_evidence",
        blocker_codes: expect.arrayContaining([
          "smoke_status_blocked",
          "missing_required_smoke_steps",
          "secret_fields_redacted",
        ]),
        launch_evidence_allowed: false,
        requires_successful_models_probe: true,
        status: "not_ready_for_launch",
      },
      support_action: "api_key_authenticated_smoke",
      support_closeout_recommendation: {
        object:
          "billing_support_api_key_authenticated_smoke_closeout_recommendation",
        close_ticket_allowed: false,
        recommended_next_action: "resolve_runtime_blocker",
      },
      next_heartbeat_input: {
        commercial_feature_focus: "api_key_authenticated_smoke_support_intake",
      },
    });
    expect(receipt.evidence_hrefs).toEqual([
      "/dashboard#api-keys",
      "/api/keys",
      "/v1/models",
      "/v1/chat/completions",
      "/api/billing/support-tickets?format=support-action-log&support_action=api_key_authenticated_smoke&apply_status=recorded",
      "/custom-smoke-evidence",
    ]);
    expect(JSON.stringify(receipt)).not.toContain("sk-agw_secret");
  });

  it("allows support closeout when the authenticated create-key smoke passes", () => {
    const receipt = buildApiKeyAuthenticatedSmokeResultSupportReceipt({
      generatedAt: "2026-06-15T19:53:49.662Z",
      smokeResult: {
        object: "dashboard_api_key_create_authenticated_smoke_result",
        status: "passed",
        steps: [
          { name: "readiness", status: "passed" },
          { name: "create_key", status: "passed" },
          {
            endpoint: "/v1/models",
            expected_object: "list",
            model_count: 8,
            name: "models_probe",
            response_object: "list",
            status: "passed",
          },
          {
            name: "first_chat_completion",
            status: "passed",
            endpoint: "/v1/chat/completions",
            expected_object: "chat.completion",
            generation_id: "gen_test_123",
            usage_cost_micro_usd: 25,
            credits_balance_after_micro_usd: 999_975,
          },
          { name: "support_probe_failure_handoff", status: "passed" },
        ],
      },
    });

    expect(receipt).toMatchObject({
      apply_status: "recorded",
      severity: "info",
      smoke_contract: {
        missing_steps: [],
        observed_steps: [
          "readiness",
          "create_key",
          "models_probe",
          "first_chat_completion",
          "support_probe_failure_handoff",
        ],
      },
      smoke_result_sanitization: {
        plaintext_key_removed: false,
        redacted_field_paths: [],
      },
      smoke_status: "passed",
      production_launch_evidence: {
        blocker_codes: [],
        launch_evidence_allowed: true,
        requires_successful_models_probe: true,
        status: "ready_for_launch",
      },
      support_closeout_recommendation: {
        close_ticket_allowed: true,
        recommended_next_action: "close_ticket",
      },
      next_heartbeat_input: {
        blocked_work_items: [],
      },
    });
    expect(
      receipt.support_closeout_recommendation.required_evidence_hrefs,
    ).toContain("/api/keys");
    expect(
      receipt.support_closeout_recommendation.required_evidence_hrefs,
    ).toContain("/v1/models");
  });

  it.each([
    ["failed", "readiness", "failed"],
    ["blocked", "create_key", "blocked"],
  ])(
    "blocks a top-level passed receipt when a required step is %s",
    (_label, stepName, stepStatus) => {
      const receipt = buildApiKeyAuthenticatedSmokeResultSupportReceipt({
        smokeResult: buildPassedApiKeyAuthenticatedSmokeResult({
          [stepName]: { status: stepStatus },
        }),
      });

      expect(receipt).toMatchObject({
        apply_status: "blocked",
        production_launch_evidence: {
          launch_evidence_allowed: false,
          status: "not_ready_for_launch",
        },
        support_closeout_recommendation: {
          close_ticket_allowed: false,
        },
      });
      expect(receipt.smoke_status).not.toBe("passed");
      expect(receipt.production_launch_evidence.blocker_codes).not.toEqual([]);
      expect(receipt.next_heartbeat_input.blocked_work_items).not.toEqual([]);
    },
  );

  it.each([
    ["wrong endpoint", { endpoint: "/api/models" }],
    ["wrong object", { expected_object: "model.list" }],
    ["wrong response object", { response_object: "model.list" }],
    ["zero returned models", { model_count: 0 }],
    ["non-passed status", { status: "failed" }],
  ])(
    "blocks contradictory models_probe evidence with a %s",
    (_label, modelsProbeOverride) => {
      const receipt = buildApiKeyAuthenticatedSmokeResultSupportReceipt({
        smokeResult: buildPassedApiKeyAuthenticatedSmokeResult({
          models_probe: modelsProbeOverride,
        }),
      });

      expect(receipt).toMatchObject({
        apply_status: "blocked",
        production_launch_evidence: {
          launch_evidence_allowed: false,
          status: "not_ready_for_launch",
        },
        support_closeout_recommendation: {
          close_ticket_allowed: false,
        },
      });
      expect(receipt.smoke_status).not.toBe("passed");
      expect(receipt.production_launch_evidence.blocker_codes).not.toEqual([]);
      expect(receipt.next_heartbeat_input.blocked_work_items).not.toEqual([]);
    },
  );
});

function buildPassedApiKeyAuthenticatedSmokeResult(
  stepOverrides: Record<string, Record<string, unknown>> = {},
) {
  const steps = [
    {
      endpoint: "/api/keys",
      expected_object: "dashboard_api_keys_readiness",
      name: "readiness",
      status: "passed",
    },
    {
      endpoint: "/api/keys",
      expected_object: "dashboard_api_key_create_success",
      name: "create_key",
      status: "passed",
    },
    {
      endpoint: "/v1/models",
      expected_object: "list",
      model_count: 8,
      name: "models_probe",
      response_object: "list",
      status: "passed",
    },
    {
      credits_balance_after_micro_usd: 999_975,
      endpoint: "/v1/chat/completions",
      expected_object: "chat.completion",
      generation_id: "gen_test_123",
      name: "first_chat_completion",
      status: "passed",
      usage_cost_micro_usd: 25,
    },
    {
      endpoint: "/api/billing/support-tickets",
      expected_object: "billing_support_api_key_models_probe_failure_receipt",
      name: "support_probe_failure_handoff",
      status: "passed",
    },
  ].map((step) => ({ ...step, ...stepOverrides[step.name] }));

  return {
    object: "dashboard_api_key_create_authenticated_smoke_result",
    status: "passed",
    steps,
  };
}

describe("persisted API key production launch evidence", () => {
  it("accepts a complete receipt only after recomputing its raw evidence", () => {
    const receipt = buildApiKeyAuthenticatedSmokeResultSupportReceipt({
      smokeResult: buildPassedApiKeyAuthenticatedSmokeResult(),
    });

    expect(
      readSupportActionLogProductionLaunchEvidence(
        receipt as unknown as Record<string, unknown>,
      ),
    ).toMatchObject({
      blocker_codes: [],
      launch_evidence_allowed: true,
      status: "ready_for_launch",
    });
  });

  it.each([
    [
      "a derived launch boolean without raw smoke evidence",
      {
        object: "billing_support_api_key_authenticated_smoke_receipt",
        production_launch_evidence: {
          object:
            "billing_support_api_key_authenticated_smoke_launch_evidence",
          blocker_codes: [],
          launch_evidence_allowed: true,
          status: "ready_for_launch",
        },
        smoke_status: "passed",
      },
    ],
    [
      "a contradictory required smoke step",
      {
        ...buildApiKeyAuthenticatedSmokeResultSupportReceipt({
          smokeResult: buildPassedApiKeyAuthenticatedSmokeResult({
            models_probe: { status: "failed" },
          }),
        }),
        production_launch_evidence: {
          object:
            "billing_support_api_key_authenticated_smoke_launch_evidence",
          blocker_codes: [],
          launch_evidence_allowed: true,
          status: "ready_for_launch",
        },
        smoke_status: "passed",
      },
    ],
    [
      "forged derived first-chat and debit summaries",
      {
        ...buildApiKeyAuthenticatedSmokeResultSupportReceipt({
          smokeResult: buildPassedApiKeyAuthenticatedSmokeResult({
            first_chat_completion: {
              credits_balance_after_micro_usd: undefined,
              debit_evidence: {
                generation_id: "gen_forged_boolean_only",
                usage_cost_present: true,
                wallet_balance_header_present: true,
              },
              generation_id: "gen_forged_boolean_only",
              usage_cost_micro_usd: undefined,
            },
          }),
        }),
        first_chat_debit_evidence: { evidence_ready: true },
        first_chat_evidence: { evidence_ready: true },
        production_launch_evidence: {
          object:
            "billing_support_api_key_authenticated_smoke_launch_evidence",
          blocker_codes: [],
          launch_evidence_allowed: true,
          status: "ready_for_launch",
        },
        smoke_status: "passed",
      },
    ],
  ])("rejects %s", (_scenario, receipt) => {
    const evidence = readSupportActionLogProductionLaunchEvidence(
      receipt as unknown as Record<string, unknown>,
    );

    expect(evidence).toMatchObject({
      launch_evidence_allowed: false,
      status: "not_ready_for_launch",
    });
    expect(evidence.blocker_codes).toContain(
      "authenticated_smoke_evidence_invalid",
    );
  });
});

describe("buildApiKeyLimitReadinessReviewSupportReceipt", () => {
  it("records risky limit readiness summaries for operator review", () => {
    const receipt = buildApiKeyLimitReadinessReviewSupportReceipt({
      evidenceHrefs: ["/custom-limit-evidence"],
      generatedAt: "2026-06-17T11:20:54.567Z",
      keyLimitSummary: {
        active_keys: 3,
        budgeted_keys: 1,
        byok_excluded_from_limits: 1,
        exhausted_budget_keys: 1,
        object: "dashboard_api_key_limit_summary",
        rate_limited_keys: 1,
        total_budget_remaining_micro_usd: 0,
        total_budget_used_micro_usd: 1250000,
        total_monthly_budget_micro_usd: 1000000,
        unlimited_active_keys: 1,
      },
      keyLimitSupport: {
        evidence_hrefs: ["/dashboard#api-keys", "/api/keys"],
        next_operator_step: "Review budget and RPM controls.",
        object: "dashboard_api_key_limit_support",
        risk_codes: [
          "unlimited_active_keys",
          "budget_exhausted",
          "byok_excluded_from_limits",
        ],
        support_ticket_href:
          "/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=review_budget&format=operator-brief&work_item_status=ready",
      },
    });

    expect(receipt).toMatchObject({
      object: "billing_support_api_key_limit_readiness_review_receipt",
      action: "record_api_key_limit_readiness_review",
      apply_status: "recorded",
      category: "api_key_risk",
      queue_name: "api_key_limit_readiness_review",
      review_status: "review_required",
      severity: "warning",
      support_action: "api_key_limit_readiness_review",
      key_limit_summary: {
        active_keys: 3,
        exhausted_budget_keys: 1,
        object: "dashboard_api_key_limit_summary",
        unlimited_active_keys: 1,
      },
      key_limit_support: {
        object: "dashboard_api_key_limit_support",
        risk_codes: [
          "unlimited_active_keys",
          "budget_exhausted",
          "byok_excluded_from_limits",
        ],
      },
      support_closeout_recommendation: {
        object:
          "billing_support_api_key_limit_readiness_closeout_recommendation",
        close_ticket_allowed: false,
        recommended_next_action: "review_budget_rpm_byok_controls",
      },
      next_heartbeat_input: {
        commercial_feature_focus: "api_key_limit_readiness_support_intake",
      },
    });
    expect(receipt.evidence_hrefs).toContain("/custom-limit-evidence");
    expect(
      receipt.support_closeout_recommendation.required_evidence_hrefs,
    ).toContain("/api/keys");
    expect(JSON.stringify(receipt)).not.toContain("sk-agw");
  });

  it("allows closeout when limit readiness has no risk codes", () => {
    const receipt = buildApiKeyLimitReadinessReviewSupportReceipt({
      generatedAt: "2026-06-17T11:20:54.567Z",
      keyLimitSummary: {
        active_keys: 1,
        budgeted_keys: 1,
        byok_excluded_from_limits: 0,
        exhausted_budget_keys: 0,
        object: "dashboard_api_key_limit_summary",
        rate_limited_keys: 1,
        total_budget_remaining_micro_usd: 500000,
        total_budget_used_micro_usd: 500000,
        total_monthly_budget_micro_usd: 1000000,
        unlimited_active_keys: 0,
      },
      keyLimitSupport: {
        evidence_hrefs: ["/dashboard#api-keys", "/api/keys"],
        next_operator_step: "No API-key limit risk is visible.",
        object: "dashboard_api_key_limit_support",
        risk_codes: [],
        support_ticket_href:
          "/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=review_budget&format=operator-brief&work_item_status=ready",
      },
    });

    expect(receipt).toMatchObject({
      review_status: "clear",
      severity: "info",
      support_closeout_recommendation: {
        close_ticket_allowed: true,
        recommended_next_action: "close_ticket",
      },
      next_heartbeat_input: {
        pending_work_items: [],
      },
    });
  });
});

describe("support action-log API key limit readiness review pack", () => {
  it("builds a dispatch execution gate for close-now versus approval-required rows", () => {
    const closeNowGate = buildLimitReadinessDispatchExecutionGate({
      blockedReasons: [],
      closeoutIds: ["log_clear"],
      remediationAuditHref: "/api/billing/key-risk-remediation/audit",
      remediationIds: [],
    });

    expect(closeNowGate).toMatchObject({
      object: "billing_support_limit_readiness_dispatch_execution_gate",
      audit_verification_required: false,
      blocked_until: [],
      clear_closeout_ready: true,
      remediation_approval_required: false,
      ticket_close_allowed_now: true,
    });

    const approvalGate = buildLimitReadinessDispatchExecutionGate({
      blockedReasons: [],
      closeoutIds: ["log_clear"],
      remediationAuditHref: "/api/billing/key-risk-remediation/audit",
      remediationIds: ["log_review"],
    });

    expect(approvalGate).toMatchObject({
      audit_verification_required: true,
      blocked_until: [
        "approved_key_risk_remediation_receipt",
        "remediation_audit_verification",
      ],
      clear_closeout_ready: true,
      remediation_approval_required: true,
      ticket_close_allowed_now: false,
    });
  });

  it("splits clear receipts from budget/RPM/BYOK remediation candidates", () => {
    const risky = buildSupportActionLogTestRow({
      id: "limit_risky",
      receipt: buildApiKeyLimitReadinessReviewSupportReceipt({
        generatedAt: "2026-06-17T12:21:24.829Z",
        keyLimitSummary: {
          active_keys: 3,
          budgeted_keys: 1,
          byok_excluded_from_limits: 1,
          exhausted_budget_keys: 1,
          rate_limited_keys: 1,
          total_budget_remaining_micro_usd: 0,
          total_budget_used_micro_usd: 1250000,
          total_monthly_budget_micro_usd: 1000000,
          unlimited_active_keys: 1,
        },
        keyLimitSupport: {
          risk_codes: ["unlimited_active_keys", "budget_exhausted"],
          support_ticket_href: "/support/api-key-limit",
        },
      }),
      supportAction: "api_key_limit_readiness_review",
    });
    const clear = buildSupportActionLogTestRow({
      id: "limit_clear",
      receipt: buildApiKeyLimitReadinessReviewSupportReceipt({
        generatedAt: "2026-06-17T12:21:24.829Z",
        keyLimitSummary: {
          active_keys: 1,
          budgeted_keys: 1,
          byok_excluded_from_limits: 0,
          exhausted_budget_keys: 0,
          rate_limited_keys: 1,
          total_budget_remaining_micro_usd: 500000,
          total_budget_used_micro_usd: 500000,
          total_monthly_budget_micro_usd: 1000000,
          unlimited_active_keys: 0,
        },
        keyLimitSupport: {
          risk_codes: [],
          support_ticket_href: "/support/api-key-limit",
        },
      }),
      supportAction: "api_key_limit_readiness_review",
    });

    const pack = buildSupportActionLogLimitReadinessReviewPack({
      entries: [risky, clear],
      filters: {
        apply_status: "recorded",
        limit: 50,
        support_action: "api_key_limit_readiness_review",
      },
      generatedAt: "2026-06-17T12:21:24.829Z",
    });
    const markdown =
      serializeSupportActionLogLimitReadinessReviewMarkdown(pack);
    const csv = serializeSupportActionLogLimitReadinessReviewCsv(pack);

    expect(pack).toMatchObject({
      object: "billing_support_action_log_limit_readiness_review_pack",
      export_hrefs: {
        json: "/api/billing/support-tickets?format=support-action-log-limit-readiness-review&apply_status=recorded&support_action=api_key_limit_readiness_review&limit=50",
        remediation_preview:
          "/api/billing/key-risk-remediation?source=support_action_log_limit_readiness_review&support_action=api_key_limit_readiness_review",
      },
      summary: {
        total_entries: 2,
        clear_entries: 1,
        review_required_entries: 1,
        needs_remediation_entries: 1,
        unlimited_active_keys: 1,
        exhausted_budget_keys: 1,
        unique_risk_codes: ["unlimited_active_keys", "budget_exhausted"],
      },
      remediation_request_pack: {
        ready: true,
        source_handoff_expectation: {
          source: "support_action_log_limit_readiness_review",
          support_action: "api_key_limit_readiness_review",
        },
        dry_run_request_template: {
          body_template: {
            dry_run: true,
            support_action: "api_key_limit_readiness_review",
            patch_requests_source: "preview.patch_requests",
          },
        },
        reviewed_apply_request_template: {
          body_template: {
            dry_run: false,
            support_action: "api_key_limit_readiness_review",
            patch_requests_source: "preview.patch_requests",
            operator_approval: {
              approved_patch_ids_source: "preview.patch_requests[].id",
            },
          },
        },
      },
      closeout_request_pack: {
        ready_to_close_action_log_ids: ["limit_clear"],
        needs_remediation_action_log_ids: ["limit_risky"],
        closeout_batch_request: {
          body_template: {
            action: "apply_closeout_batch",
            lead_decision: "close_ready",
            selected_action_log_ids: ["limit_clear"],
            support_action: "api_key_limit_readiness_review",
          },
        },
      },
      next_heartbeat_input: {
        commercial_feature_focus:
          "api_key_limit_readiness_support_handoff_pack",
      },
    });
    expect(pack.review_items.map((item) => item.operator_decision)).toEqual([
      "review_budget_rpm_byok_controls",
      "attach_readiness_receipt_and_close",
    ]);
    expect(markdown).toContain("## limit_risky review_required");
    expect(markdown).toContain("remediation_request_pack");
    expect(markdown).toContain(
      "- risk_codes: unlimited_active_keys, budget_exhausted",
    );
    expect(csv.split("\n")[0]).toContain(
      "action_log_id,created_at,support_action,review_status,operator_decision",
    );
    expect(csv.split("\n")[0]).toContain("remediation_dry_run_template");
    expect(csv).toContain("preview.patch_requests");
    expect(csv).toContain("limit_clear");
    expect(csv).toContain("attach_readiness_receipt_and_close");
  });
});

describe("support action-log redaction evidence", () => {
  it("summarizes redacted probe and smoke receipt sanitization fields", () => {
    expect(
      readSupportActionLogRedactionSummary({
        probe_receipt_sanitization: {
          plaintext_key_removed: true,
          redacted_fields: ["plaintextKey", "api_key"],
        },
        smoke_result_sanitization: {
          plaintext_key_removed: true,
          redacted_field_paths: ["steps[1].authorization", "api_key"],
        },
      }),
    ).toEqual({
      object: "billing_support_action_log_redaction_summary",
      plaintext_key_removed: true,
      redacted_field_count: 3,
      redacted_field_paths: [
        "plaintextKey",
        "api_key",
        "steps[1].authorization",
      ],
      redaction_status: "redacted",
    });

    expect(readSupportActionLogRedactionSummary({})).toMatchObject({
      plaintext_key_removed: false,
      redacted_field_count: 0,
      redacted_field_paths: [],
      redaction_status: "clean",
    });
  });

  it("filters support action-log rows into redacted and clean receipt queues", () => {
    const redacted = buildSupportActionLogTestRow({
      id: "log_redacted",
      redactionStatus: "redacted",
    });
    const clean = buildSupportActionLogTestRow({
      id: "log_clean",
      redactionStatus: "clean",
    });
    const diagnostic = buildSupportActionLogTestRow({
      id: "log_diagnostic",
      launchEvidenceStatus: "not_applicable",
      redactionStatus: "clean",
    });
    const entries = [redacted, clean, diagnostic];

    expect(
      filterSupportActionLogEntriesForRequest(entries, {
        limit: 50,
        redactionStatus: "redacted",
      }).map((entry) => entry.id),
    ).toEqual(["log_redacted"]);
    expect(
      filterSupportActionLogEntriesForRequest(entries, {
        limit: 50,
        redactionStatus: "clean",
      }).map((entry) => entry.id),
    ).toEqual(["log_clean", "log_diagnostic"]);
    expect(
      filterSupportActionLogEntriesForRequest(entries, {
        limit: 50,
        productionLaunchStatus: "ready_for_launch",
      }).map((entry) => entry.id),
    ).toEqual(["log_clean"]);
    expect(
      filterSupportActionLogEntriesForRequest(entries, {
        limit: 50,
        productionLaunchStatus: "not_ready_for_launch",
      }).map((entry) => entry.id),
    ).toEqual(["log_redacted"]);
    expect(
      filterSupportActionLogEntriesForRequest(entries, {
        limit: 50,
        productionLaunchStatus: "not_applicable",
      }).map((entry) => entry.id),
    ).toEqual(["log_diagnostic"]);
    expect(
      filterSupportActionLogEntriesForRequest(entries, {
        limit: 50,
        productionLaunchStatus: "ready_for_launch",
        redactionStatus: "redacted",
      }).map((entry) => entry.id),
    ).toEqual([]);
    expect(
      filterSupportActionLogEntriesForRequest(entries, {
        limit: 1,
        redactionStatus: "all",
      }).map((entry) => entry.id),
    ).toEqual(["log_redacted"]);
  });

  it("includes redaction evidence in support action-log Markdown and CSV exports", () => {
    const row = buildSupportActionLogTestRow({
      id: "log_redacted",
      redactionStatus: "redacted",
    });
    const markdown = serializeSupportActionLogMarkdown({
      entries: [row],
      filters: { redaction_status: "redacted" },
      summary: { redacted_secret_entries: 1 },
    });
    const csv = serializeSupportActionLogCsv([row]);

    expect(markdown).toContain("- redaction_status: redacted");
    expect(markdown).toContain("- redacted_field_count: 1");
    expect(markdown).toContain(
      "- redacted_field_paths: steps[1].authorization",
    );
    expect(markdown).toContain(
      "- production_launch_status: not_ready_for_launch",
    );
    expect(markdown).toContain(
      "- production_launch_blockers: secret_fields_redacted",
    );
    expect(csv.split("\n")[0]).toContain(
      "redaction_status,redacted_field_count,redacted_field_paths",
    );
    expect(csv.split("\n")[0]).toContain(
      "production_launch_status,production_launch_allowed,production_launch_blockers",
    );
    expect(csv).toContain("redacted,1,steps[1].authorization");
    expect(csv).toContain("not_ready_for_launch,false,secret_fields_redacted");
  });

  it("builds an operator review pack for redacted and clean receipt queues", () => {
    const redacted = buildSupportActionLogTestRow({
      id: "log_redacted",
      redactionStatus: "redacted",
    });
    const clean = buildSupportActionLogTestRow({
      id: "log_clean",
      redactionStatus: "clean",
    });
    const pack = buildSupportActionLogRedactionReviewPack({
      entries: [redacted, clean],
      filters: {
        limit: 50,
        redaction_status: "all",
        support_action: "api_key_authenticated_smoke",
      },
      generatedAt: "2026-06-16T00:02:17.325Z",
    });

    expect(pack).toMatchObject({
      object: "billing_support_action_log_redaction_review_pack",
      export_hrefs: {
        closeout_batch:
          "/api/billing/support-tickets?format=support-action-log-redaction-review-closeout-batch&redaction_status=all&support_action=api_key_authenticated_smoke&limit=50",
        closeout_batch_csv:
          "/api/billing/support-tickets?format=support-action-log-redaction-review-closeout-batch-csv&redaction_status=all&support_action=api_key_authenticated_smoke&limit=50",
        closeout_batch_markdown:
          "/api/billing/support-tickets?format=support-action-log-redaction-review-closeout-batch-markdown&redaction_status=all&support_action=api_key_authenticated_smoke&limit=50",
        json: "/api/billing/support-tickets?format=support-action-log-redaction-review&redaction_status=all&support_action=api_key_authenticated_smoke&limit=50",
        markdown:
          "/api/billing/support-tickets?format=support-action-log-redaction-review-markdown&redaction_status=all&support_action=api_key_authenticated_smoke&limit=50",
        csv: "/api/billing/support-tickets?format=support-action-log-redaction-review-csv&redaction_status=all&support_action=api_key_authenticated_smoke&limit=50",
      },
      summary: {
        total_entries: 2,
        redacted_entries: 1,
        clean_entries: 1,
        close_ready_entries: 2,
        production_launch_ready_entries: 1,
        production_launch_blocked_entries: 1,
        production_launch_not_applicable_entries: 0,
        review_required_entries: 0,
        redacted_field_count: 1,
        unique_redacted_field_paths: ["steps[1].authorization"],
      },
      review_items: [
        {
          action_log_id: "log_redacted",
          operator_decision: "close_ticket",
          production_launch_evidence: {
            launch_evidence_allowed: false,
            status: "not_ready_for_launch",
          },
          redaction_status: "redacted",
          closeout_request_body: {
            action: "apply_closeout_action",
            action_log_id: "log_redacted",
          },
        },
        {
          action_log_id: "log_clean",
          operator_decision: "close_ticket",
          production_launch_evidence: {
            launch_evidence_allowed: true,
            status: "ready_for_launch",
          },
          redaction_status: "clean",
        },
      ],
      closeout_batch_request: {
        object:
          "billing_support_action_log_redaction_review_closeout_batch_request",
        body_template: {
          action: "apply_closeout_batch",
          action_log_ids: ["log_redacted", "log_clean"],
          batch_lead_decision: "close_ready",
          closeout_status: "ready_to_close",
          select_all_matching: false,
          support_action: "api_key_authenticated_smoke",
        },
        endpoint: "/api/billing/support-tickets",
        method: "POST",
        post_batch_reconciliation_expectation: {
          expected_audit_gap_count: 0,
          expected_close_ready_count: 2,
          expected_evidence_gap_count: 0,
          expected_operator_decision: "close_ticket",
          expected_reconciliation_status: "close_ready",
          expected_replay_blocked_count: 0,
          object:
            "billing_support_action_log_redaction_review_post_batch_reconciliation_expectation",
          required_summary_fields: [
            "total",
            "close_ready",
            "blocked_needs_replay",
            "evidence_attachment_required",
            "audit_attachment_required",
          ],
          selected_action_log_ids: ["log_redacted", "log_clean"],
          verification_href: twoItemPostBatchVerificationHref,
          next_operator_step:
            "After submitting the batch, refresh support-closeout-reconciliation and confirm every selected action_log_id is close_ready with zero replay, evidence, and audit blockers.",
        },
        ready: true,
        selected_action_log_ids: ["log_redacted", "log_clean"],
        selected_count: 2,
      },
      post_batch_handoff: {
        object:
          "billing_support_action_log_redaction_review_post_batch_handoff",
        expected_close_ready_count: 2,
        expected_replay_blocked_count: 0,
        expected_evidence_gap_count: 0,
        expected_audit_gap_count: 0,
        selected_action_log_ids: ["log_redacted", "log_clean"],
        verification_href: twoItemPostBatchVerificationHref,
        verification_request: {
          method: "GET",
          href: twoItemPostBatchVerificationHref,
          expected_summary: {
            close_ready: 2,
            blocked_needs_replay: 0,
            evidence_attachment_required: 0,
            audit_attachment_required: 0,
          },
        },
        verification_gate: {
          object:
            "billing_support_action_log_redaction_review_post_batch_verification_gate",
          ready_to_verify: true,
          pass_condition: "summary_matches_expected_zero_blockers",
          required_summary_match: {
            close_ready: 2,
            blocked_needs_replay: 0,
            evidence_attachment_required: 0,
            audit_attachment_required: 0,
          },
          failure_conditions: [
            "blocked_needs_replay_gt_0",
            "evidence_attachment_required_gt_0",
            "audit_attachment_required_gt_0",
            "close_ready_mismatch",
          ],
          passed_status: "accepted_for_ticket_closeout",
          failed_status: "requires_replay_or_evidence_repair",
        },
      },
      next_heartbeat_input: {
        commercial_feature_focus:
          "api_key_authenticated_smoke_redaction_review_closeout",
      },
    });
    expect(pack.post_batch_handoff.handoff_text).toContain(
      "expected_close_ready_count=2",
    );
    expect(pack.post_batch_handoff.handoff_text).toContain(
      "selected_action_log_ids=log_redacted,log_clean",
    );
    expect(pack.post_batch_handoff.handoff_text).toContain(
      "verification_method=GET",
    );
    expect(pack.post_batch_handoff.handoff_text).toContain(
      "verification_expected_summary=close_ready:2,blocked_needs_replay:0,evidence_attachment_required:0,audit_attachment_required:0",
    );
  });

  it("preserves production launch filters in redaction review exports", () => {
    const ready = buildSupportActionLogTestRow({
      id: "log_ready",
      launchEvidenceStatus: "ready_for_launch",
      redactionStatus: "clean",
    });
    const pack = buildSupportActionLogRedactionReviewPack({
      entries: [ready],
      filters: {
        limit: 25,
        production_launch_status: "ready_for_launch",
        redaction_status: "all",
        support_action: "api_key_authenticated_smoke",
      },
      generatedAt: "2026-06-18T19:45:21.188Z",
    });

    expect(pack.filters).toMatchObject({
      production_launch_status: "ready_for_launch",
    });
    expect(pack.source_action_log_href).toContain(
      "production_launch_status=ready_for_launch",
    );
    expect(pack.export_hrefs.json).toContain(
      "production_launch_status=ready_for_launch",
    );
    expect(pack.export_hrefs.markdown).toContain(
      "production_launch_status=ready_for_launch",
    );
    expect(pack.export_hrefs.csv).toContain(
      "production_launch_status=ready_for_launch",
    );
    expect(pack.export_hrefs.closeout_batch).toContain(
      "production_launch_status=ready_for_launch",
    );
    expect(pack.summary).toMatchObject({
      production_launch_blocked_entries: 0,
      production_launch_ready_entries: 1,
      total_entries: 1,
    });
  });

  it("exports redaction review packs as Markdown and CSV operator evidence", () => {
    const pack = buildSupportActionLogRedactionReviewPack({
      entries: [
        buildSupportActionLogTestRow({
          id: "log_redacted",
          redactionStatus: "redacted",
        }),
      ],
      filters: {
        redaction_status: "redacted",
        support_action: "api_key_authenticated_smoke",
      },
      generatedAt: "2026-06-16T00:02:17.325Z",
    });
    const markdown = serializeSupportActionLogRedactionReviewMarkdown(pack);
    const csv = serializeSupportActionLogRedactionReviewCsv(pack);

    expect(markdown).toContain("# Billing support action-log redaction review");
    expect(markdown).toContain("- operator_decision: close_ticket");
    expect(markdown).toContain(
      "- redacted_field_paths: steps[1].authorization",
    );
    expect(markdown).toContain(
      "- production_launch_status: not_ready_for_launch",
    );
    expect(markdown).toContain(
      "- production_launch_required_evidence_hrefs: /api/keys, /v1/models",
    );
    expect(markdown).toContain(
      "billing_support_action_log_redaction_review_closeout_batch_request",
    );
    expect(markdown).toContain(
      "billing_support_action_log_redaction_review_post_batch_reconciliation_expectation",
    );
    expect(markdown).toContain(
      "billing_support_action_log_redaction_review_post_batch_handoff",
    );
    expect(markdown).toContain("## Post-batch handoff");
    expect(csv.split("\n")[0]).toContain(
      "action_log_id,created_at,support_action,queue_name,apply_status,redaction_status",
    );
    expect(csv.split("\n")[0]).toContain(
      "production_launch_status,production_launch_allowed,production_launch_blockers,production_launch_required_evidence_hrefs",
    );
    expect(csv.split("\n")[0]).toContain(
      "closeout_batch_ready,closeout_batch_selected_count",
    );
    expect(csv.split("\n")[0]).toContain(
      "post_batch_expected_close_ready_count,post_batch_expected_replay_blocked_count,post_batch_verification_href",
    );
    expect(csv.split("\n")[0]).toContain(
      "post_batch_verification_method,post_batch_verification_expected_summary",
    );
    expect(csv.split("\n")[0]).toContain(
      "post_batch_verification_expected_close_ready,post_batch_verification_expected_blocked_needs_replay,post_batch_verification_expected_evidence_attachment_required,post_batch_verification_expected_audit_attachment_required",
    );
    expect(csv.split("\n")[0]).toContain(
      "post_batch_verification_gate_ready,post_batch_verification_pass_condition,post_batch_verification_failure_conditions,post_batch_verification_passed_status,post_batch_verification_failed_status",
    );
    expect(csv.split("\n")[0]).toContain("post_batch_handoff");
    expect(csv).toContain("expected_close_ready_count=1");
    expect(csv).toContain(
      'GET,"close_ready:1,blocked_needs_replay:0,evidence_attachment_required:0,audit_attachment_required:0",1,0,0,0',
    );
    expect(csv).toContain(
      "true,summary_matches_expected_zero_blockers,blocked_needs_replay_gt_0 | evidence_attachment_required_gt_0 | audit_attachment_required_gt_0 | close_ready_mismatch,accepted_for_ticket_closeout,requires_replay_or_evidence_repair",
    );
    expect(csv).toContain(
      "log_redacted,2026-06-15T23:00:00.000Z,api_key_authenticated_smoke,api_key_authenticated_smoke,recorded,redacted,1",
    );
    expect(csv).toContain(
      "not_ready_for_launch,false,secret_fields_redacted,/api/keys | /v1/models",
    );
    expect(csv).toContain(
      "close_ticket,/api/billing/support-tickets,true,1,1,0",
    );
    expect(csv).toContain("");
  });

  it("exports production launch review packs with ready and blocked operator queues", () => {
    const ready = buildSupportActionLogTestRow({
      id: "log_launch_ready",
      launchEvidenceStatus: "ready_for_launch",
      redactionStatus: "clean",
    });
    const redactedBlocked = buildSupportActionLogTestRow({
      id: "log_launch_redacted",
      launchEvidenceStatus: "not_ready_for_launch",
      redactionStatus: "redacted",
    });
    const diagnostic = buildSupportActionLogTestRow({
      id: "log_launch_diagnostic",
      launchEvidenceStatus: "not_applicable",
      redactionStatus: "clean",
    });
    const pack = buildSupportActionLogProductionLaunchReviewPack({
      entries: [ready, redactedBlocked, diagnostic],
      filters: {
        limit: 50,
        production_launch_status: "all",
        redaction_status: "all",
        support_action: "api_key_authenticated_smoke",
      },
      generatedAt: "2026-06-18T20:45:51.453Z",
    });
    const markdown =
      serializeSupportActionLogProductionLaunchReviewMarkdown(pack);
    const csv = serializeSupportActionLogProductionLaunchReviewCsv(pack);

    expect(pack).toMatchObject({
      object: "billing_support_action_log_production_launch_review_pack",
      summary: {
        close_ready_entries: 3,
        launch_evidence_allowed_entries: 1,
        not_applicable_entries: 1,
        not_ready_for_launch_entries: 1,
        ready_for_launch_entries: 1,
        redacted_secret_blockers: 2,
        total_entries: 3,
      },
      operator_followup: {
        blocked_action_log_ids: ["log_launch_redacted"],
        ready_to_attach_action_log_ids: ["log_launch_ready"],
      },
    });
    expect(pack.export_hrefs.json).toContain(
      "format=support-action-log-production-launch-review",
    );
    expect(pack.export_hrefs.ready_queue).toContain(
      "production_launch_status=ready_for_launch",
    );
    expect(pack.export_hrefs.blocked_queue).toContain(
      "production_launch_status=not_ready_for_launch",
    );
    expect(
      pack.review_items.map((item) => [
        item.action_log_id,
        item.operator_decision,
      ]),
    ).toEqual([
      ["log_launch_ready", "attach_launch_evidence"],
      ["log_launch_redacted", "rerun_authenticated_smoke"],
      ["log_launch_diagnostic", "review_diagnostic_only"],
    ]);
    expect(pack.review_items[0]?.closeout_request_body).toMatchObject({
      action: "apply_closeout_action",
      action_log_id: "log_launch_ready",
    });
    expect(pack.review_items[0]?.closeout_reconciliation_href).toContain(
      "format=support-closeout-reconciliation",
    );
    expect(pack.review_items[0]?.closeout_reconciliation_href).toContain(
      "closeout_status=ready_to_close",
    );
    expect(markdown).toContain(
      "# Billing support action-log production launch review",
    );
    expect(markdown).toContain("- operator_decision: attach_launch_evidence");
    expect(markdown).toContain("- closeout_request_body:");
    expect(markdown).toContain("- closeout_reconciliation_href:");
    expect(markdown).toContain(
      "- operator_decision: rerun_authenticated_smoke",
    );
    expect(csv.split("\n")[0]).toContain(
      "production_launch_status,launch_evidence_allowed,blocker_codes",
    );
    expect(csv.split("\n")[0]).toContain(
      "ready_queue_href,blocked_queue_href,redaction_review_href",
    );
    expect(csv.split("\n")[0]).toContain("closeout_request_body");
    expect(csv.split("\n")[0]).toContain("closeout_reconciliation_href");
    expect(csv).toContain(
      "log_launch_ready,2026-06-15T23:00:00.000Z,api_key_authenticated_smoke,api_key_authenticated_smoke,recorded,ready_for_launch,true",
    );
    expect(csv).toContain("apply_closeout_action");
    expect(csv).toContain("support-closeout-reconciliation");
    expect(csv).toContain(
      "log_launch_redacted,2026-06-15T23:00:00.000Z,api_key_authenticated_smoke,api_key_authenticated_smoke,recorded,not_ready_for_launch,false",
    );
  });

  it("exports the direct redaction closeout batch request for operators", () => {
    const pack = buildSupportActionLogRedactionReviewPack({
      entries: [
        buildSupportActionLogTestRow({
          id: "log_redacted",
          redactionStatus: "redacted",
        }),
      ],
      filters: {
        redaction_status: "redacted",
        support_action: "api_key_authenticated_smoke",
      },
      generatedAt: "2026-06-16T09:10:49.663Z",
    });
    const batchExport =
      buildSupportActionLogRedactionReviewCloseoutBatchExport(pack);
    const markdown =
      serializeSupportActionLogRedactionReviewCloseoutBatchMarkdown(
        batchExport,
      );
    const csv =
      serializeSupportActionLogRedactionReviewCloseoutBatchCsv(batchExport);

    expect(batchExport).toMatchObject({
      object:
        "billing_support_action_log_redaction_review_closeout_batch_export",
      source_redaction_review_href:
        "/api/billing/support-tickets?format=support-action-log-redaction-review&redaction_status=redacted&support_action=api_key_authenticated_smoke",
      summary: {
        expected_audit_gap_count: 0,
        expected_close_ready_count: 1,
        expected_evidence_gap_count: 0,
        expected_replay_blocked_count: 0,
        ready: true,
        selected_count: 1,
      },
      closeout_batch_request: {
        body_template: {
          action: "apply_closeout_batch",
          action_log_ids: ["log_redacted"],
        },
        post_batch_reconciliation_expectation: {
          expected_close_ready_count: 1,
          verification_href: oneItemPostBatchVerificationHref,
        },
      },
      post_batch_handoff: {
        object:
          "billing_support_action_log_redaction_review_post_batch_handoff",
        selected_action_log_ids: ["log_redacted"],
        expected_close_ready_count: 1,
        expected_replay_blocked_count: 0,
        expected_evidence_gap_count: 0,
        expected_audit_gap_count: 0,
        verification_href: oneItemPostBatchVerificationHref,
        verification_request: {
          method: "GET",
          href: oneItemPostBatchVerificationHref,
          expected_summary: {
            close_ready: 1,
            blocked_needs_replay: 0,
            evidence_attachment_required: 0,
            audit_attachment_required: 0,
          },
        },
        verification_gate: {
          object:
            "billing_support_action_log_redaction_review_post_batch_verification_gate",
          ready_to_verify: true,
          pass_condition: "summary_matches_expected_zero_blockers",
          required_summary_match: {
            close_ready: 1,
            blocked_needs_replay: 0,
            evidence_attachment_required: 0,
            audit_attachment_required: 0,
          },
          passed_status: "accepted_for_ticket_closeout",
          failed_status: "requires_replay_or_evidence_repair",
        },
      },
      next_heartbeat_input: {
        commercial_feature_focus:
          "api_key_authenticated_smoke_redaction_review_closeout_batch_export",
      },
    });
    expect(batchExport.post_batch_handoff.handoff_text).toContain(
      "expected_close_ready_count=1",
    );
    expect(batchExport.post_batch_handoff.handoff_text).toContain(
      `verification_href=${oneItemPostBatchVerificationHref}`,
    );
    expect(batchExport.post_batch_handoff.handoff_text).toContain(
      "verification_expected_summary=close_ready:1,blocked_needs_replay:0,evidence_attachment_required:0,audit_attachment_required:0",
    );
    expect(markdown).toContain(
      "# Billing support action-log redaction review closeout batch",
    );
    expect(markdown).toContain("body_template:");
    expect(markdown).toContain("post_batch_reconciliation_expectation:");
    expect(markdown).toContain("post_batch_handoff:");
    expect(markdown).toContain("## Post-batch handoff");
    expect(csv.split("\n")[0]).toContain(
      "ready,selected_count,selected_action_log_ids,endpoint,method,body_template",
    );
    expect(csv.split("\n")[0]).toContain(
      "verification_href,verification_method,verification_expected_summary",
    );
    expect(csv.split("\n")[0]).toContain(
      "verification_expected_close_ready,verification_expected_blocked_needs_replay,verification_expected_evidence_attachment_required,verification_expected_audit_attachment_required",
    );
    expect(csv.split("\n")[0]).toContain(
      "verification_gate_ready,verification_pass_condition,verification_failure_conditions,verification_passed_status,verification_failed_status",
    );
    expect(csv.split("\n")[0]).toContain("post_batch_handoff");
    expect(csv).toContain("log_redacted");
    expect(csv).toContain("expected_close_ready_count=1");
    expect(csv).toContain(
      'GET,"close_ready:1,blocked_needs_replay:0,evidence_attachment_required:0,audit_attachment_required:0",1,0,0,0',
    );
    expect(csv).toContain(
      "true,summary_matches_expected_zero_blockers,blocked_needs_replay_gt_0 | evidence_attachment_required_gt_0 | audit_attachment_required_gt_0 | close_ready_mismatch,accepted_for_ticket_closeout,requires_replay_or_evidence_repair",
    );
    expect(csv).toContain("");
  });
});

describe("support closeout-log external ticket action packet exports", () => {
  it("builds a paste-ready external ticket action packet for the immediate final audit gate receipt", () => {
    const packet = buildSupportFinalAuditGateExternalTicketActionPacket({
      closeoutReceiptHref:
        "/api/billing/support-tickets?format=support-closeout-log&final_audit_gate_receipt_id=gate_123",
      ticketClosureVerification: {
        object: "billing.support_ticket_final_audit_gate_closure_verification",
        closeout_log_filter_href:
          "/api/billing/support-tickets?format=support-closeout-log&final_audit_gate_receipt_id=gate_123",
        external_ticket_action: "attach_receipt_and_close_ticket",
        final_audit_gate_receipt_id: "gate_123",
        gate_status: "ready_to_close",
        ready_for_external_close: true,
        required_evidence_hrefs: ["/support-final-audit-pack.json"],
        ticket_state: "closed",
        verification_status: "close_ready",
        next_operator_step:
          "Attach the final audit gate receipt plus audit pack exports, then close the external support ticket.",
      },
    });

    expect(packet).toMatchObject({
      object:
        "billing.support_ticket_final_audit_gate_external_ticket_action_packet",
      action: "attach_receipt_and_close_ticket",
      allowed: true,
      final_audit_gate_receipt_id: "gate_123",
      ready_for_external_close: true,
      ticket_state: "closed",
      verification_status: "close_ready",
    });
    expect(packet?.ticket_note_template).toContain(
      "WheelRouter final audit gate receipt: gate_123",
    );
    expect(packet?.ticket_note_template).toContain(
      "External ticket action: attach_receipt_and_close_ticket",
    );
    expect(packet?.evidence_hrefs).toContain("/support-final-audit-pack.json");
  });

  it("serializes final audit gate external ticket action packets in Markdown and CSV", () => {
    const row = buildSupportCloseoutLogTestRow();
    const markdown = serializeSupportCloseoutLogMarkdown({
      entries: [row],
      filters: {
        applied_status: "recorded",
        final_audit_gate_status: "ready_to_close",
      },
      summary: {
        final_audit_gate_apply_entries: 1,
      },
    });
    const csv = serializeSupportCloseoutLogCsv([row]);

    expect(markdown).toContain("external_ticket_action_packet");
    expect(markdown).toContain(
      "billing.support_ticket_final_audit_gate_external_ticket_action_packet",
    );
    expect(markdown).toContain("attach_receipt_and_close_ticket");
    expect(markdown).toContain("WheelRouter final audit gate receipt: gate_123");
    expect(csv.split("\n")[0]).toContain(
      "external_ticket_action_packet_action,external_ticket_action_packet_allowed,external_ticket_action_packet_note_template,external_ticket_action_packet_evidence_hrefs",
    );
    expect(csv).toContain("attach_receipt_and_close_ticket,true");
    expect(csv).toContain("WheelRouter final audit gate receipt: gate_123");
    expect(csv).toContain("/support-final-audit-pack.json /support-log");
  });

  it("serializes durable external ticket bulk result linkage in Markdown and CSV", () => {
    const row: SupportCloseoutLogRow = {
      ...buildSupportCloseoutLogTestRow(),
      action_type: "record_external_ticket_bulk_handoff_result",
      closeout_receipt_href: "/support-log#external_bulk_result_123",
      external_ticket_action_packet: null,
      external_ticket_bulk_handoff_result_receipt_id: "bulk_result_123",
      external_ticket_result_action: "attach_hold_receipt",
      external_ticket_source_closeout_log_entry_id: "closeout_source_123",
      external_ticket_verification_status: "held_open",
      final_audit_gate_receipt_id: "gate_hold",
      final_audit_gate_status: "hold_open",
      final_ticket_state: "held_open",
      id: "external_bulk_result_123",
      request: {
        action: "record_external_ticket_bulk_handoff_result",
        durable_external_ticket_bulk_handoff_result_receipt_id:
          "bulk_result_123",
        final_audit_gate_receipt_id: "gate_hold",
        source_closeout_log_entry_id: "closeout_source_123",
        verification_status: "held_open",
      },
      ticket_closure_verification: null,
    };

    const markdown = serializeSupportCloseoutLogMarkdown({
      entries: [row],
      filters: {
        action_type: "record_external_ticket_bulk_handoff_result",
        applied_status: "recorded",
        final_audit_gate_status: "hold_open",
      },
      summary: {
        external_ticket_bulk_result_entries: 1,
        external_ticket_bulk_result_held_open_entries: 1,
        unique_external_ticket_bulk_result_receipts: 1,
      },
    });
    const csv = serializeSupportCloseoutLogCsv([row]);

    expect(markdown).toContain(
      "external_ticket_bulk_handoff_result_receipt_id: bulk_result_123",
    );
    expect(markdown).toContain(
      "external_ticket_source_closeout_log_entry_id: closeout_source_123",
    );
    expect(markdown).toContain(
      "external_ticket_verification_status: held_open",
    );
    expect(markdown).toContain("final_audit_gate_receipt_id: gate_hold");
    expect(csv.split("\n")[0]).toContain(
      "external_ticket_bulk_handoff_result_receipt_id,external_ticket_result_action,external_ticket_source_closeout_log_entry_id,external_ticket_verification_status",
    );
    expect(csv).toContain(
      "bulk_result_123,attach_hold_receipt,closeout_source_123,held_open",
    );
    expect(csv).toContain("gate_hold,hold_open");
  });
});

describe("support closeout audit-summary external ticket action packet exports", () => {
  it("aggregates paste-ready external ticket actions in Markdown and CSV", () => {
    const summary: SupportCloseoutAuditSummary = {
      object: "billing_support_closeout_audit_summary",
      generated_at: "2026-06-18T05:35:45.055Z",
      auth_type: "management_key",
      actor_api_key_id: "key_123",
      account_user_id: "user_123",
      filters: {
        final_audit_gate_status: "all",
        support_action: "review_budget",
      },
      source_reconciliation_href:
        "/api/billing/support-tickets?format=support-closeout-reconciliation",
      export_hrefs: {
        json: "/api/billing/support-tickets?format=support-closeout-audit-summary",
        markdown:
          "/api/billing/support-tickets?format=support-closeout-audit-summary-markdown",
        csv: "/api/billing/support-tickets?format=support-closeout-audit-summary-csv",
      },
      external_ticket_bulk_handoff: {
        object:
          "billing_support_closeout_audit_summary_external_ticket_bulk_handoff",
        action_packet_count: 1,
        allowed_action_count: 1,
        close_ticket_count: 1,
        hold_ticket_count: 0,
        repair_before_close_count: 0,
        attach_blocked_count: 0,
        evidence_hrefs: ["/support-final-audit-pack.json", "/support-log"],
        final_audit_gate_receipt_ids: ["gate_123"],
        action_rows: [
          {
            object:
              "billing_support_closeout_audit_summary_external_ticket_action_row",
            rank: 1,
            action: "attach_receipt_and_close_ticket",
            allowed: true,
            closeout_log_filter_href: "/support-log?final_audit_gate=gate_123",
            closeout_receipt_href: "/support-log#closeout_123",
            evidence_hrefs: ["/support-final-audit-pack.json", "/support-log"],
            final_audit_gate_receipt_id: "gate_123",
            ready_for_external_close: true,
            ticket_note_template:
              "WheelRouter final audit gate receipt: gate_123\nExternal ticket action: attach_receipt_and_close_ticket",
            ticket_state: "closed",
            verification_status: "close_ready",
            next_operator_step:
              "Attach the final audit gate receipt plus audit pack exports, then close the external support ticket.",
          },
        ],
        result_receipt_request: {
          object:
            "billing_support_closeout_audit_summary_external_ticket_result_receipt_request",
          method: "POST",
          href: "/api/billing/support-tickets",
          content_type: "application/json",
          expected_receipt_object:
            "billing_support_external_ticket_bulk_handoff_result_receipt",
          body: {
            action: "record_external_ticket_bulk_handoff_result",
            action_rows: [
              {
                object:
                  "billing_support_closeout_audit_summary_external_ticket_action_row",
                rank: 1,
                action: "attach_receipt_and_close_ticket",
                allowed: true,
                closeout_log_filter_href:
                  "/support-log?final_audit_gate=gate_123",
                closeout_receipt_href: "/support-log#closeout_123",
                evidence_hrefs: [
                  "/support-final-audit-pack.json",
                  "/support-log",
                ],
                final_audit_gate_receipt_id: "gate_123",
                ready_for_external_close: true,
                ticket_note_template:
                  "WheelRouter final audit gate receipt: gate_123\nExternal ticket action: attach_receipt_and_close_ticket",
                ticket_state: "closed",
                verification_status: "close_ready",
                next_operator_step:
                  "Attach the final audit gate receipt plus audit pack exports, then close the external support ticket.",
              },
            ],
            evidence_hrefs: ["/support-final-audit-pack.json", "/support-log"],
            operator_note:
              "External ticket bulk handoff processed from support-closeout-audit-summary.",
            support_action: "review_budget",
          },
          next_operator_step:
            "After processing the listed external ticket action rows, POST this body to record_external_ticket_bulk_handoff_result and attach the returned receipt to the support ticket.",
        },
        ticket_note_templates: [
          "WheelRouter final audit gate receipt: gate_123\nExternal ticket action: attach_receipt_and_close_ticket",
        ],
        handoff_text:
          "WheelRouter support closeout audit-summary external ticket bulk handoff\naction_packet_count: 1\nclose_ticket_count: 1",
        next_operator_step:
          "Attach the listed evidence hrefs and close the external ticket.",
      },
      lead_summary: {
        total_receipts: 2,
        close_ready_receipts: 1,
        blocked_replay_receipts: 1,
        evidence_gap_receipts: 0,
        audit_gap_receipts: 0,
        dry_run_reapply_receipts: 0,
        executable_controls: 1,
        close_ticket_allowed_receipts: 1,
        final_audit_gate_receipts: 1,
        final_audit_gate_ready_to_close: 1,
        final_audit_gate_hold_open: 0,
        final_audit_gate_coverage_required: 0,
        final_audit_gate_repair_required: 0,
        final_audit_gate_empty: 1,
        final_audit_gate_blocked: 0,
        unique_final_audit_gate_receipts: 1,
        external_ticket_action_packets: 1,
        external_ticket_action_allowed: 1,
        external_ticket_action_close_ticket: 1,
        external_ticket_action_hold_ticket: 0,
        external_ticket_action_repair_before_close: 0,
        external_ticket_action_attach_blocked: 0,
        unique_external_ticket_action_evidence_hrefs: 2,
        support_lead_review_required: true,
      },
      rows: [
        {
          object: "billing_support_closeout_audit_summary_row",
          reconciliation_status: "close_ready",
          lead_decision: "close_ready",
          total_entries: 1,
          close_ticket_allowed_entries: 1,
          executable_controls: 1,
          blocked_receipts: 0,
          recorded_receipts: 1,
          missing_evidence_entries: 0,
          audit_gap_entries: 0,
          final_audit_gate_receipts: 1,
          final_audit_gate_ready_to_close: 1,
          final_audit_gate_hold_open: 0,
          final_audit_gate_coverage_required: 0,
          final_audit_gate_repair_required: 0,
          final_audit_gate_empty: 0,
          final_audit_gate_blocked: 0,
          external_ticket_action_packets: 1,
          external_ticket_action_allowed: 1,
          external_ticket_action_close_ticket: 1,
          external_ticket_action_hold_ticket: 0,
          external_ticket_action_repair_before_close: 0,
          external_ticket_action_attach_blocked: 0,
          external_ticket_action_evidence_hrefs: 2,
          sample_final_audit_gate_receipt_ids: ["gate_123"],
          final_audit_gate_receipt_hrefs: ["/support-log#gate_123"],
          sample_external_ticket_note_templates: [
            "WheelRouter final audit gate receipt: gate_123\nExternal ticket action: attach_receipt_and_close_ticket",
          ],
          sample_receipt_ids: ["closeout_123"],
          closeout_receipt_hrefs: ["/support-log#closeout_123"],
          action_log_hrefs: ["/support-action-log#action_log_123"],
          next_operator_step:
            "Attach the final audit gate receipt plus audit pack exports, then close the external support ticket.",
        },
      ],
      next_heartbeat_input: {
        object: "automation_runtime_next_input",
      },
    } as unknown as SupportCloseoutAuditSummary;

    const markdown = serializeSupportCloseoutAuditSummaryMarkdown(summary);
    const csv = serializeSupportCloseoutAuditSummaryCsv(summary);

    expect(markdown).toContain("external_ticket_action_packets");
    expect(markdown).toContain("external_ticket_bulk_handoff");
    expect(markdown).toContain(
      "WheelRouter support closeout audit-summary external ticket bulk handoff",
    );
    expect(markdown).toContain("## External ticket action rows");
    expect(markdown).toContain("record_external_ticket_bulk_handoff_result");
    expect(markdown).toContain("gate_123 | /support-log#closeout_123");
    expect(markdown).toContain("external_ticket_action_close_ticket");
    expect(markdown).toContain(
      "sample_external_ticket_note_templates: WheelRouter final audit gate receipt: gate_123",
    );
    expect(markdown).toContain("attach_receipt_and_close_ticket");
    expect(csv.split("\n")[0]).toContain(
      "external_ticket_action_packets,external_ticket_action_allowed,external_ticket_action_close_ticket,external_ticket_action_hold_ticket,external_ticket_action_repair_before_close,external_ticket_action_attach_blocked,external_ticket_action_evidence_hrefs",
    );
    expect(csv.split("\n")[0]).toContain(
      "sample_external_ticket_note_templates",
    );
    expect(csv.split("\n")[0]).toContain(
      "external_ticket_bulk_handoff_text,external_ticket_bulk_handoff_evidence_hrefs,external_ticket_bulk_handoff_note_templates",
    );
    expect(csv.split("\n")[0]).toContain(
      "external_ticket_bulk_handoff_action_rows_json",
    );
    expect(csv.split("\n")[0]).toContain(
      "external_ticket_bulk_handoff_result_receipt_request_body_json",
    );
    expect(csv).toContain("WheelRouter final audit gate receipt: gate_123");
    expect(csv).toContain("record_external_ticket_bulk_handoff_result");
    expect(csv).toContain(
      "billing_support_closeout_audit_summary_external_ticket_action_row",
    );
    expect(csv).toContain(
      "support closeout audit-summary external ticket bulk handoff",
    );
    expect(csv).toContain("attach_receipt_and_close_ticket");
  });
});

describe("buildExternalTicketBulkHandoffResultReceipt", () => {
  it("records processed external ticket action rows for close, hold, and repair outcomes", () => {
    const receipt = buildExternalTicketBulkHandoffResultReceipt({
      action: "record_external_ticket_bulk_handoff_result",
      action_rows: [
        {
          action: "attach_receipt_and_close_ticket",
          allowed: true,
          evidence_hrefs: ["/audit-pack", "/closeout-log"],
          final_audit_gate_receipt_id: "gate_close",
          source_action_log_id: "action_log_close",
          source_closeout_log_entry_id: "closeout_log_close",
          ticket_note_template: "close note",
          ticket_state: "closed",
          verification_status: "close_ready",
        },
        {
          action: "attach_hold_receipt",
          allowed: true,
          evidence_hrefs: ["/hold-pack"],
          final_audit_gate_receipt_id: "gate_hold",
          source_action_log_id: "action_log_hold",
          source_closeout_log_entry_id: "closeout_log_hold",
          ticket_note_template: "hold note",
          ticket_state: "held_open",
          verification_status: "held_open",
        },
        {
          action: "repair_gate_before_close",
          allowed: true,
          evidence_hrefs: [],
          final_audit_gate_receipt_id: "gate_repair",
          source_action_log_id: "action_log_repair",
          source_closeout_log_entry_id: "closeout_log_repair",
          ticket_note_template: "repair note",
          ticket_state: "blocked",
          verification_status: "repair_required",
        },
      ],
      evidence_hrefs: ["/bulk-handoff"],
      operator_note: "Processed external tickets.",
      support_action: "review_budget",
    });

    expect(receipt.object).toBe(
      "billing_support_external_ticket_bulk_handoff_result_receipt",
    );
    expect(receipt.action).toBe("record_external_ticket_bulk_handoff_result");
    expect(receipt.applied_status).toBe("recorded");
    expect(receipt.summary).toMatchObject({
      action_row_count: 3,
      blocked_ticket_count: 0,
      close_ticket_count: 1,
      hold_ticket_count: 1,
      repair_before_close_count: 1,
    });
    expect(receipt.result_rows).toHaveLength(3);
    expect(receipt.result_rows.every((row) => row.result === "recorded")).toBe(
      true,
    );
    expect(receipt.result_rows[0]?.source_action_log_id).toBe(
      "action_log_close",
    );
    expect(receipt.support_closeout_log_href).toContain(
      "action_type=record_external_ticket_bulk_handoff_result",
    );
    expect(receipt.summary.durable_entry_count).toBe(0);
    expect(receipt.audit_summary_href).toContain(
      "format=support-closeout-audit-summary",
    );
  });

  it("blocks malformed external ticket result rows before ticket closeout", () => {
    const receipt = buildExternalTicketBulkHandoffResultReceipt({
      action: "record_external_ticket_bulk_handoff_result",
      action_rows: [
        {
          action: "attach_receipt_and_close_ticket",
          allowed: true,
          evidence_hrefs: [],
          final_audit_gate_receipt_id: "",
          source_action_log_id: "",
          source_closeout_log_entry_id: null,
          ticket_note_template: "missing evidence",
          ticket_state: "held_open",
          verification_status: "blocked",
        },
      ],
      evidence_hrefs: [],
      operator_note: null,
      support_action: "review_budget",
    });

    expect(receipt.applied_status).toBe("blocked");
    expect(receipt.result_rows[0]?.result).toBe("blocked");
    expect(receipt.summary.blocked_ticket_count).toBe(1);
    expect(receipt.blocked_reasons.join(" ")).toContain(
      "missing_final_audit_gate_receipt_id",
    );
    expect(receipt.blocked_reasons.join(" ")).toContain(
      "missing_evidence_hrefs",
    );
    expect(receipt.blocked_reasons.join(" ")).toContain(
      "missing_source_action_log_id",
    );
  });
});

function buildSupportActionLogTestRow(input: {
  id: string;
  launchEvidenceStatus?:
    | "not_applicable"
    | "not_ready_for_launch"
    | "ready_for_launch";
  receipt?: Record<string, unknown>;
  redactionStatus?: "clean" | "redacted";
  supportAction?: string;
}): SupportActionLogRow {
  const supportAction = input.supportAction ?? "api_key_authenticated_smoke";
  const redactionStatus = input.redactionStatus ?? "clean";
  const launchEvidenceStatus =
    input.launchEvidenceStatus ??
    (redactionStatus === "redacted"
      ? "not_ready_for_launch"
      : "ready_for_launch");

  return {
    object: "billing_support_action_log_entry",
    action: "apply_operator_request",
    apply_status: "recorded",
    audit_verification_href: "/api/keys",
    audit_verification_status: "verified",
    auth_type: "management_key",
    category: "api_key_risk",
    closeout_action: {
      object: "billing_support_action_log_closeout_action",
      action: "close_ticket",
      action_log_id: input.id,
      allowed: true,
      href: "/api/billing/support-tickets",
      method: "POST",
      next_operator_step: "Close the support ticket.",
      request_body: {
        action: "apply_closeout_action",
        action_log_id: input.id,
      },
    },
    closeout_readiness: {
      object: "billing_support_action_log_closeout_readiness",
      audit_verification_required: true,
      close_ticket_allowed: true,
      missing_required_evidence_count: 0,
      next_operator_step: "Close the support ticket.",
      required_evidence_count: 2,
      status: "ready_to_close",
    },
    created_at: "2026-06-15T23:00:00.000Z",
    dry_run: false,
    evidence_hrefs: ["/api/keys", "/v1/models"],
    id: input.id,
    missing_required_evidence_hrefs: [],
    operator_note: null,
    queue_name: supportAction,
    receipt: input.receipt ?? {
      object: "billing_support_api_key_authenticated_smoke_receipt",
      production_launch_evidence: {
        object: "billing_support_api_key_authenticated_smoke_launch_evidence",
        blocker_codes:
          launchEvidenceStatus === "ready_for_launch"
            ? []
            : ["secret_fields_redacted"],
        launch_evidence_allowed: launchEvidenceStatus === "ready_for_launch",
        next_operator_step:
          launchEvidenceStatus === "ready_for_launch"
            ? "Attach this support-action-log receipt as production API key launch evidence."
            : "Rerun the authenticated smoke with no secret fields before launch.",
        required_evidence_hrefs: ["/api/keys", "/v1/models"],
        status: launchEvidenceStatus,
      },
    },
    redaction_summary: {
      object: "billing_support_action_log_redaction_summary",
      plaintext_key_removed: redactionStatus === "redacted",
      redacted_field_count: redactionStatus === "redacted" ? 1 : 0,
      redacted_field_paths:
        redactionStatus === "redacted" ? ["steps[1].authorization"] : [],
      redaction_status: redactionStatus,
    },
    production_launch_evidence: {
      object: "billing_support_action_log_production_launch_evidence_summary",
      blocker_codes:
        launchEvidenceStatus === "ready_for_launch"
          ? []
          : ["secret_fields_redacted"],
      launch_evidence_allowed: launchEvidenceStatus === "ready_for_launch",
      next_operator_step:
        launchEvidenceStatus === "ready_for_launch"
          ? "Attach this action-log row as API key production launch evidence."
          : "Repair the authenticated smoke result before using it as launch evidence.",
      required_evidence_hrefs: ["/api/keys", "/v1/models"],
      status: launchEvidenceStatus,
    },
    request_item_rank: 1,
    required_evidence_hrefs: ["/api/keys", "/v1/models"],
    retry_guidance: null,
    severity: "warning",
    support_action: supportAction,
  };
}

function buildSupportCloseoutLogTestRow(): SupportCloseoutLogRow {
  const sourceActionLog = buildSupportActionLogTestRow({
    id: "action_log_123",
    supportAction: "review_budget",
  });

  return {
    object: "billing_support_closeout_log_entry",
    action_log_href: "/support-action-log#action_log_123",
    action_log_id: "action_log_123",
    action_type: "apply_support_ticket_final_audit_gate",
    actor_api_key_id: "key_123",
    applied_status: "recorded",
    auth_type: "management_key",
    blocked_reasons: [],
    close_ticket_allowed: true,
    closeout_action: "close_ticket",
    closeout_receipt_href: "/support-log#closeout_123",
    closeout_status: "ready_to_close",
    coverage_repair_request: null,
    created_at: "2026-06-18T03:34:44.968Z",
    evidence_hrefs: ["/support-final-audit-pack.json", "/support-log"],
    external_ticket_action_packet: {
      object:
        "billing.support_ticket_final_audit_gate_external_ticket_action_packet",
      action: "attach_receipt_and_close_ticket",
      allowed: true,
      closeout_log_filter_href: "/support-log",
      closeout_receipt_href: "/support-log#closeout_123",
      evidence_hrefs: ["/support-final-audit-pack.json", "/support-log"],
      final_audit_gate_receipt_id: "gate_123",
      next_operator_step:
        "Attach the final audit gate receipt plus audit pack exports, then close the external support ticket.",
      ready_for_external_close: true,
      ticket_note_template:
        "WheelRouter final audit gate receipt: gate_123\nExternal ticket action: attach_receipt_and_close_ticket",
      ticket_state: "closed",
      verification_status: "close_ready",
    },
    external_ticket_bulk_handoff_result_receipt_id: null,
    external_ticket_result_action: null,
    external_ticket_source_closeout_log_entry_id: null,
    external_ticket_verification_status: null,
    final_audit_gate_receipt_id: "gate_123",
    final_audit_gate_status: "ready_to_close",
    final_handoff_receipt_id: "handoff_123",
    final_ticket_decision: "close_ticket",
    final_ticket_state: "closed",
    id: "closeout_123",
    next_operator_step:
      "Attach the final audit gate receipt plus audit pack exports, then close the external support ticket.",
    operator_note: "final audit close",
    readiness: sourceActionLog.closeout_readiness,
    replay_audit_status: null,
    replay_handoff_decision: null,
    request: {
      action: "apply_support_ticket_final_audit_gate",
      durable_final_audit_gate_receipt_id: "gate_123",
    },
    source_action_log: sourceActionLog,
    source_batch_id: null,
    source_child_receipt_ids: [],
    source_closeout_log_entry_ids: [],
    ticket_closure_verification: {
      object: "billing.support_ticket_final_audit_gate_closure_verification",
      closeout_log_filter_href: "/support-log",
      external_ticket_action: "attach_receipt_and_close_ticket",
      final_audit_gate_receipt_id: "gate_123",
      gate_status: "ready_to_close",
      next_operator_step:
        "Attach the final audit gate receipt plus audit pack exports, then close the external support ticket.",
      ready_for_external_close: true,
      required_evidence_hrefs: ["/support-final-audit-pack.json"],
      ticket_state: "closed",
      verification_status: "close_ready",
    },
  };
}
