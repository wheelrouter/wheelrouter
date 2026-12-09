import { deleteFixtureUsers } from "../lib/delete-fixture-users";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";

import { eq } from "drizzle-orm";

const jsonArtifactPath =
  ".artifacts/automation/openrouter-support-closeout-http-smoke.json";
const markdownArtifactPath =
  ".artifacts/automation/openrouter-support-closeout-http-smoke.md";
const csvArtifactPath =
  ".artifacts/automation/openrouter-support-closeout-http-smoke.csv";

type HttpSmokeResult = {
  artifact_paths: {
    csv: string;
    json: string;
    markdown: string;
  };
  assertions: Array<{
    name: string;
    passed: boolean;
    value: unknown;
  }>;
  automation_id: "openrouter";
  base_url: string;
  checked_at: string;
  cleanup: {
    api_key_deleted: boolean;
    closeout_log_deleted: boolean;
    support_action_log_deleted: boolean;
    user_deleted: boolean;
  };
  commercial_feature_focus: "api_key_risk_support_ticket_final_audit_pack_smoke";
  object: "support_closeout_http_smoke";
  audit_summary: Record<string, unknown>;
  batch_receipt: Record<string, unknown>;
  blocked_batch_receipt: Record<string, unknown>;
  batch_history: Record<string, unknown>;
  batch_history_replay_receipt: Record<string, unknown>;
  closeout_replay_handoff_receipt: Record<string, unknown>;
  closeout_replay_handoff_hold_receipt: Record<string, unknown>;
  closeout_replay_handoff_close_filter: Record<string, unknown>;
  closeout_replay_handoff_hold_filter: Record<string, unknown>;
  support_ticket_replay_action_receipt: Record<string, unknown>;
  support_ticket_replay_action_hold_receipt: Record<string, unknown>;
  support_ticket_final_handoff_close_receipt: Record<string, unknown>;
  support_ticket_final_handoff_hold_receipt: Record<string, unknown>;
  support_ticket_final_audit_pack: Record<string, unknown>;
  support_ticket_replay_action_close_filter: Record<string, unknown>;
  support_ticket_replay_action_hold_filter: Record<string, unknown>;
  support_ticket_replay_action_pack_after_receipts: Record<string, unknown>;
  support_ticket_final_handoff: Record<string, unknown>;
  support_ticket_final_timeline: Record<string, unknown>;
  support_ticket_final_timeline_attachment_pack: Record<string, unknown>;
  support_ticket_final_timeline_attachment_coverage_receipt: Record<
    string,
    unknown
  >;
  support_operator_ready_pack: Record<string, unknown>;
  support_ticket_manifest: Record<string, unknown>;
  support_ticket_draft: Record<string, unknown>;
  support_ticket_action_pack: Record<string, unknown>;
  post_receipt: Record<string, unknown>;
  blocked_receipt: Record<string, unknown>;
  reconciliation_entry: Record<string, unknown>;
  smoke_actor: {
    auth_type: "management_key";
    api_key_id: string;
    user_id: string;
  };
  source_action_log_id: string;
  status: "passed" | "failed";
  support_page: {
    has_audit_batch_audit_control: boolean;
    has_audit_batch_blocked_control: boolean;
    has_audit_batch_board: boolean;
    has_audit_batch_request_preview: boolean;
    has_audit_batch_ready_control: boolean;
    has_audit_batch_select_all: boolean;
    has_audit_batch_selected_actions: boolean;
    has_audit_batch_selected_receipts: boolean;
    has_audit_batch_submit_button: boolean;
    has_audit_batch_submit_panel: boolean;
    has_audit_batch_history_link: boolean;
    has_audit_batch_history_board: boolean;
    has_audit_batch_history_controls: boolean;
    has_audit_batch_history_filter_status: boolean;
    has_audit_batch_history_filter_closeout_status: boolean;
    has_audit_batch_history_filter_replay_audit: boolean;
    has_audit_batch_history_load_control: boolean;
    has_audit_batch_history_export_links: boolean;
    has_audit_batch_history_copy_handoff: boolean;
    has_audit_batch_history_replay_handoff: boolean;
    has_audit_batch_history_replay_handoff_links: boolean;
    has_audit_batch_history_replay_handoff_submit: boolean;
    has_audit_batch_history_replay_handoff_result: boolean;
    has_audit_batch_history_empty_state: boolean;
    has_audit_batch_history_replay_submit: boolean;
    has_closeout_replay_handoff_close_filter_link: boolean;
    has_closeout_replay_handoff_hold_filter_link: boolean;
    has_closeout_log_replay_filter_board: boolean;
    has_closeout_log_replay_filter_controls: boolean;
    has_closeout_log_replay_decision_filter: boolean;
    has_closeout_log_final_audit_gate_receipt_filter: boolean;
    has_closeout_log_final_audit_gate_status_filter: boolean;
    has_closeout_log_replay_ticket_state_filter: boolean;
    has_closeout_log_replay_ticket_state_views: boolean;
    has_closeout_log_replay_external_bulk_result_view: boolean;
    has_closeout_log_replay_load_control: boolean;
    has_closeout_log_replay_export_links: boolean;
    has_closeout_log_replay_decision_views: boolean;
    has_closeout_log_replay_copy_handoff: boolean;
    has_closeout_log_replay_empty_state: boolean;
    has_support_ticket_replay_receipt_board: boolean;
    has_support_ticket_replay_receipt_controls: boolean;
    has_support_ticket_replay_receipt_load_control: boolean;
    has_support_ticket_replay_receipt_export_links: boolean;
    has_support_ticket_replay_receipt_sections: boolean;
    has_support_ticket_replay_receipt_copy_handoff: boolean;
    has_support_ticket_replay_receipt_empty_state: boolean;
    has_support_ticket_replay_action_panel: boolean;
    has_support_ticket_replay_action_controls: boolean;
    has_support_ticket_replay_action_load_control: boolean;
    has_support_ticket_replay_action_export_links: boolean;
    has_support_ticket_replay_action_items: boolean;
    has_support_ticket_replay_action_copy_handoff: boolean;
    has_support_ticket_replay_action_execute_controls: boolean;
    has_support_ticket_replay_action_persisted_status: boolean;
    has_support_ticket_replay_action_refresh_control: boolean;
    has_support_ticket_replay_action_submit_control: boolean;
    has_support_ticket_final_handoff_apply_console: boolean;
    has_support_ticket_final_handoff_apply_controls: boolean;
    has_support_ticket_final_handoff_apply_items: boolean;
    has_support_ticket_final_handoff_apply_copy_handoff: boolean;
    has_support_ticket_final_handoff_apply_execute_controls: boolean;
    has_support_ticket_final_handoff_apply_submit_control: boolean;
    has_support_ticket_final_handoff_apply_refresh_control: boolean;
    has_support_ticket_final_handoff_links: boolean;
    has_support_ticket_final_audit_pack_console: boolean;
    has_support_ticket_final_audit_pack_controls: boolean;
    has_support_ticket_final_audit_pack_load_control: boolean;
    has_support_ticket_final_audit_pack_export_links: boolean;
    has_support_ticket_final_audit_pack_summary: boolean;
    has_support_ticket_final_audit_external_bulk_result_gate: boolean;
    has_support_ticket_final_audit_pack_items: boolean;
    has_support_ticket_final_audit_pack_copy_handoff: boolean;
    has_support_ticket_final_audit_gate_apply: boolean;
    has_support_ticket_final_audit_gate_apply_submit: boolean;
    has_support_ticket_final_audit_gate_result_evidence: boolean;
    has_support_ticket_final_audit_gate_external_ticket_action_packet: boolean;
    has_support_closeout_log_external_ticket_action_packet: boolean;
    has_support_closeout_audit_summary_external_ticket_action_packet: boolean;
    has_support_closeout_audit_summary_external_ticket_bulk_handoff: boolean;
    has_support_closeout_audit_summary_external_ticket_action_rows: boolean;
    has_support_closeout_audit_summary_external_ticket_result_request: boolean;
    has_support_ticket_final_audit_pack_next_step: boolean;
    has_support_ticket_final_audit_pack_empty_state: boolean;
    has_support_ticket_final_audit_pack_links: boolean;
    has_support_ticket_final_timeline_links: boolean;
    has_support_ticket_final_timeline_drilldown_links: boolean;
    has_support_ticket_final_timeline_inline_console: boolean;
    has_support_ticket_final_timeline_attachment_pack_links: boolean;
    has_support_ticket_final_timeline_attachment_coverage_request: boolean;
    has_support_ticket_final_timeline_attachment_coverage_submit: boolean;
    has_support_ticket_final_timeline_attachment_coverage_result: boolean;
    has_support_ticket_attachment_coverage_receipt_filter_board: boolean;
    has_support_ticket_attachment_coverage_receipt_filters: boolean;
    has_support_ticket_attachment_coverage_receipt_export_links: boolean;
    has_support_ticket_attachment_coverage_repair_console: boolean;
    has_support_ticket_attachment_coverage_repair_controls: boolean;
    has_support_ticket_attachment_coverage_repair_export_links: boolean;
    has_support_ticket_attachment_coverage_repair_submit: boolean;
    has_support_ticket_attachment_coverage_repair_empty_state: boolean;
    has_api_key_authenticated_smoke_closeout_board: boolean;
    has_api_key_authenticated_smoke_closeout_controls: boolean;
    has_api_key_authenticated_smoke_redaction_review_console: boolean;
    has_api_key_authenticated_smoke_redaction_review_exports: boolean;
    has_api_key_authenticated_smoke_redaction_review_load_control: boolean;
    has_api_key_authenticated_smoke_redaction_review_pack: boolean;
    has_api_key_authenticated_smoke_redaction_review_request_preview: boolean;
    has_api_key_authenticated_smoke_redaction_review_copy: boolean;
    has_api_key_authenticated_smoke_redaction_review_submit_control: boolean;
    has_api_key_authenticated_smoke_redaction_review_result: boolean;
    has_api_key_authenticated_smoke_redaction_review_reconciliation_load: boolean;
    has_api_key_authenticated_smoke_redaction_review_reconciliation_summary: boolean;
    has_support_ticket_replay_action_empty_state: boolean;
    has_audit_filter_closeout_status: boolean;
    has_audit_filter_controls: boolean;
    has_audit_filter_export_links: boolean;
    has_audit_filter_final_audit_gate_status: boolean;
    has_audit_filter_status: boolean;
    has_audit_summary_load_control: boolean;
    has_audit_summary_metrics: boolean;
    has_audit_summary_rows: boolean;
    has_audit_summary_final_gate_metrics: boolean;
    has_audit_summary_link: boolean;
    has_closeout_execution_controls: boolean;
    has_closeout_handoff: boolean;
    has_reconciliation_link: boolean;
    has_row_load_control: boolean;
    has_row_prefill_control: boolean;
    has_row_select_control: boolean;
    status: number;
  };
  next_heartbeat_input: {
    commercial_feature_focus: string;
    next_api: string;
    next_entrypoint_url: string;
    next_full_slice: string;
    priority_queue: Array<string>;
    current_risks: Array<string>;
    verification_commands: Array<string>;
  };
};

loadLocalEnvDefaults([".env.local", ".env"]);

const { db } = await import("#/db");
const { apiKey, supportActionLog, supportCloseoutLog, user } =
  await import("#/db/schema");
const { recordSupportActionLogForRequest } =
  await import("#/lib/support-action-log.server");

async function main() {
  const baseUrl = normalizeBaseUrl(
    process.env.SMOKE_BASE_URL ?? "http://localhost:3000",
  );
  const cleanup = {
    apiKeyId: null as string | null,
    closeoutLogIds: [] as Array<string>,
    supportActionLogIds: [] as Array<string>,
    userId: null as string | null,
  };

  let result: HttpSmokeResult | null = null;

  try {
    const actor = await createSmokeActor();
    cleanup.apiKeyId = actor.apiKeyId;
    cleanup.userId = actor.userId;

    const authHeaders = {
      Authorization: `Bearer ${actor.plaintextKey}`,
    };
    const helperRequest = new Request(
      `${baseUrl}/api/billing/support-tickets`,
      {
        headers: authHeaders,
      },
    );
    const evidenceHrefs = [
      "/api/billing/support-tickets?format=operator-apply-receipt",
      "/api/billing/support-tickets?format=operator-ready-pack-report",
      "/api/billing/support-tickets?format=operator-execution-receipt",
    ];
    const auditVerificationHref =
      "/api/billing/support-tickets?format=operator-execution-receipt#verified-closeout";

    const actionLog = await recordSupportActionLogForRequest(helperRequest, {
      action: "review_budget",
      applyStatus: "recorded",
      auditVerificationHref,
      auditVerificationStatus: "verified",
      category: "api_key_risk",
      dryRun: false,
      evidenceHrefs,
      missingRequiredEvidenceHrefs: [],
      operatorNote:
        "HTTP close-ticket smoke: source support action is ready for closeout.",
      queueName: "api_key_risk_authenticated_close_ticket_http_smoke",
      receipt: {
        object: "operator_apply_receipt",
        smoke: "support_closeout_http",
        applied_status: "recorded",
        closeout_status: "ready_to_close",
        evidence_hrefs: evidenceHrefs,
        audit_verification_href: auditVerificationHref,
      },
      requestItemRank: 1,
      requiredEvidenceHrefs: evidenceHrefs,
      severity: "warning",
      supportAction: "review_budget",
    });

    if (actionLog instanceof Response) {
      throw await responseError("recordSupportActionLogForRequest", actionLog);
    }

    cleanup.supportActionLogIds.push(actionLog.id);

    const postResponse = await fetch(`${baseUrl}/api/billing/support-tickets`, {
      method: "POST",
      headers: {
        ...authHeaders,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        action: "apply_closeout_action",
        action_log_id: actionLog.id,
        closeout_action: "close_ticket",
        closeout_status: "ready_to_close",
        evidence_hrefs: evidenceHrefs,
        operator_note:
          "HTTP close-ticket smoke: close the API-key-risk support queue with receipt evidence.",
      }),
    });
    const postReceipt = await readJsonResponse(postResponse);

    if (typeof postReceipt.id === "string") {
      cleanup.closeoutLogIds.push(postReceipt.id);
    }

    const blockedActionLog = await recordSupportActionLogForRequest(
      helperRequest,
      {
        action: "review_budget",
        applyStatus: "recorded",
        auditVerificationHref,
        auditVerificationStatus: "verified",
        category: "api_key_risk",
        dryRun: false,
        evidenceHrefs: [],
        missingRequiredEvidenceHrefs: [
          "/api/billing/support-tickets?format=operator-execution-receipt#missing-evidence",
        ],
        operatorNote:
          "HTTP close-ticket smoke: source support action intentionally lacks closeout evidence.",
        queueName: "api_key_risk_authenticated_close_ticket_http_smoke",
        receipt: {
          object: "operator_apply_receipt",
          smoke: "support_closeout_http_blocked",
          applied_status: "recorded",
          closeout_status: "missing_required_evidence",
          evidence_hrefs: [],
          audit_verification_href: auditVerificationHref,
        },
        requestItemRank: 2,
        requiredEvidenceHrefs: evidenceHrefs,
        severity: "warning",
        supportAction: "review_budget",
      },
    );

    if (blockedActionLog instanceof Response) {
      throw await responseError(
        "recordSupportActionLogForRequest(blocked)",
        blockedActionLog,
      );
    }

    cleanup.supportActionLogIds.push(blockedActionLog.id);

    const blockedResponse = await fetch(
      `${baseUrl}/api/billing/support-tickets`,
      {
        method: "POST",
        headers: {
          ...authHeaders,
          "content-type": "application/json",
        },
        body: JSON.stringify({
          action: "apply_closeout_action",
          action_log_id: blockedActionLog.id,
          closeout_action: "attach_evidence",
          closeout_status: "missing_required_evidence",
          evidence_hrefs: [],
          operator_note:
            "HTTP close-ticket smoke: blocked closeout receipt for lead audit summary.",
        }),
      },
    );
    const blockedReceipt = await readJsonPayload(blockedResponse);

    if (typeof blockedReceipt.id === "string") {
      cleanup.closeoutLogIds.push(blockedReceipt.id);
    }

    const reconciliationResponse = await fetch(
      `${baseUrl}/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=review_budget&format=support-closeout-reconciliation&applied_status=recorded&closeout_status=ready_to_close&limit=10`,
      {
        headers: authHeaders,
      },
    );
    const reconciliation = await readJsonResponse(reconciliationResponse);
    const reconciliationEntry = Array.isArray(reconciliation.entries)
      ? reconciliation.entries.find(
          (entry) =>
            isPlainRecord(entry) &&
            entry.closeout_receipt_id === postReceipt.id,
        )
      : null;

    if (!isPlainRecord(reconciliationEntry)) {
      throw new Error(
        `HTTP reconciliation entry was not found for closeout receipt ${String(postReceipt.id)}`,
      );
    }

    const batchResponse = await fetch(
      `${baseUrl}/api/billing/support-tickets`,
      {
        method: "POST",
        headers: {
          ...authHeaders,
          "content-type": "application/json",
        },
        body: JSON.stringify({
          action: "apply_closeout_batch",
          applied_status: "recorded",
          closeout_status: "ready_to_close",
          evidence_hrefs: evidenceHrefs,
          lead_decision: "close_ready",
          limit: 10,
          operator_note:
            "HTTP close-ticket smoke: batch close ready support rows and return a batch receipt.",
          selected_receipt_ids: [postReceipt.id],
          support_action: "review_budget",
        }),
      },
    );
    const batchReceipt = await readJsonResponse(batchResponse);

    if (Array.isArray(batchReceipt.receipts)) {
      for (const receipt of batchReceipt.receipts) {
        if (isPlainRecord(receipt) && typeof receipt.id === "string") {
          cleanup.closeoutLogIds.push(receipt.id);
        }
      }
    }

    const blockedBatchResponse = await fetch(
      `${baseUrl}/api/billing/support-tickets`,
      {
        method: "POST",
        headers: {
          ...authHeaders,
          "content-type": "application/json",
        },
        body: JSON.stringify({
          action: "apply_closeout_batch",
          applied_status: "blocked",
          closeout_status: "missing_required_evidence",
          evidence_hrefs: [],
          lead_decision: "replay_blocked_receipts",
          limit: 10,
          operator_note:
            "HTTP close-ticket smoke: create blocked batch history row for replay POST.",
          selected_receipt_ids: [blockedReceipt.id],
          support_action: "review_budget",
        }),
      },
    );
    const blockedBatchReceipt = await readJsonPayload(blockedBatchResponse);

    if (Array.isArray(blockedBatchReceipt.receipts)) {
      for (const receipt of blockedBatchReceipt.receipts) {
        if (isPlainRecord(receipt) && typeof receipt.id === "string") {
          cleanup.closeoutLogIds.push(receipt.id);
        }
      }
    }

    const blockedBatchId =
      isPlainRecord(blockedBatchReceipt) &&
      typeof blockedBatchReceipt.id === "string"
        ? blockedBatchReceipt.id
        : null;
    const blockedChildReceiptIds =
      isPlainRecord(blockedBatchReceipt) &&
      Array.isArray(blockedBatchReceipt.receipts)
        ? blockedBatchReceipt.receipts.flatMap((receipt) =>
            isPlainRecord(receipt) && typeof receipt.id === "string"
              ? [receipt.id]
              : [],
          )
        : [];
    const replayEvidenceHrefs = [
      "/api/billing/support-tickets?format=operator-ready-pack-report#batch-history-replay",
      "/api/billing/support-tickets?format=operator-execution-receipt#batch-history-replay",
    ];
    const batchHistoryReplayResponse = await fetch(
      `${baseUrl}/api/billing/support-tickets`,
      {
        method: "POST",
        headers: {
          ...authHeaders,
          "content-type": "application/json",
        },
        body: JSON.stringify({
          action: "apply_closeout_action",
          action_log_id: blockedActionLog.id,
          closeout_action: "attach_evidence",
          closeout_status: "missing_required_evidence",
          evidence_hrefs: replayEvidenceHrefs,
          operator_note:
            "HTTP close-ticket smoke: replay blocked batch history row with evidence prefill.",
          source_batch_id: blockedBatchId,
          source_child_receipt_ids: blockedChildReceiptIds,
        }),
      },
    );
    const batchHistoryReplayReceipt = await readJsonPayload(
      batchHistoryReplayResponse,
    );

    if (
      isPlainRecord(batchHistoryReplayReceipt) &&
      typeof batchHistoryReplayReceipt.id === "string"
    ) {
      cleanup.closeoutLogIds.push(batchHistoryReplayReceipt.id);
    }

    const batchHistoryResponse = await fetch(
      `${baseUrl}/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=review_budget&format=support-closeout-batch-history&applied_status=all&limit=10`,
      {
        headers: authHeaders,
      },
    );
    const batchHistory = await readJsonResponse(batchHistoryResponse);

    const batchHistoryReplayAuditResponse = await fetch(
      `${baseUrl}/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=review_budget&format=support-closeout-batch-history&applied_status=all&limit=10&replay_audit_status=replayed_recorded`,
      {
        headers: authHeaders,
      },
    );
    const batchHistoryReplayAudit = await readJsonResponse(
      batchHistoryReplayAuditResponse,
    );
    const replayAuditEntry =
      isPlainRecord(batchHistoryReplayAudit) &&
      Array.isArray(batchHistoryReplayAudit.entries) &&
      isPlainRecord(batchHistoryReplayAudit.entries[0])
        ? batchHistoryReplayAudit.entries[0]
        : null;

    const replayHandoffReceiptResponse = await fetch(
      `${baseUrl}/api/billing/support-tickets`,
      {
        body: JSON.stringify({
          action: "apply_closeout_replay_handoff",
          evidence_hrefs: [
            "/api/billing/support-tickets?format=operator-ready-pack#closeout-replay",
            "/api/billing/support-tickets?format=support-closeout-batch-history&replay_audit_status=replayed_recorded",
          ],
          expected_decision: "close_ticket",
          operator_note:
            "HTTP smoke: close replayed_recorded batch from closeout_replay_handoff.",
          replay_audit_status: "replayed_recorded",
          source_batch_id:
            typeof replayAuditEntry?.batch_id === "string"
              ? replayAuditEntry.batch_id
              : "missing-batch-id",
          source_child_receipt_ids: Array.isArray(
            replayAuditEntry?.child_receipt_ids,
          )
            ? replayAuditEntry.child_receipt_ids
            : [],
          support_action: "review_budget",
        }),
        headers: {
          ...authHeaders,
          "content-type": "application/json",
        },
        method: "POST",
      },
    );
    const replayHandoffReceipt = await readJsonPayload(
      replayHandoffReceiptResponse,
    );
    const replayHandoffDurableEntryIds =
      isPlainRecord(replayHandoffReceipt) &&
      Array.isArray(replayHandoffReceipt.durable_closeout_log_entries)
        ? replayHandoffReceipt.durable_closeout_log_entries
            .filter(isPlainRecord)
            .map((entry) => (typeof entry.id === "string" ? entry.id : null))
            .filter((id): id is string => id !== null)
        : [];
    cleanup.closeoutLogIds.push(...replayHandoffDurableEntryIds);
    const holdActionLog = await recordSupportActionLogForRequest(
      helperRequest,
      {
        action: "review_budget",
        applyStatus: "recorded",
        auditVerificationHref,
        auditVerificationStatus: "verified",
        category: "api_key_risk",
        dryRun: false,
        evidenceHrefs: [],
        missingRequiredEvidenceHrefs: [
          "/api/billing/support-tickets?format=operator-ready-pack#hold-ticket-missing-evidence",
        ],
        operatorNote:
          "HTTP close-ticket smoke: source support action remains hold-ticket until child evidence is repaired.",
        queueName: "api_key_risk_authenticated_close_ticket_http_smoke",
        receipt: {
          object: "operator_apply_receipt",
          smoke: "support_closeout_http_hold_ticket",
          applied_status: "recorded",
          closeout_status: "missing_required_evidence",
          evidence_hrefs: [],
          audit_verification_href: auditVerificationHref,
        },
        requestItemRank: 3,
        requiredEvidenceHrefs: evidenceHrefs,
        severity: "warning",
        supportAction: "review_budget",
      },
    );

    if (holdActionLog instanceof Response) {
      throw await responseError(
        "recordSupportActionLogForRequest(hold)",
        holdActionLog,
      );
    }

    cleanup.supportActionLogIds.push(holdActionLog.id);

    const holdBlockedResponse = await fetch(
      `${baseUrl}/api/billing/support-tickets`,
      {
        method: "POST",
        headers: {
          ...authHeaders,
          "content-type": "application/json",
        },
        body: JSON.stringify({
          action: "apply_closeout_action",
          action_log_id: holdActionLog.id,
          closeout_action: "attach_evidence",
          closeout_status: "missing_required_evidence",
          evidence_hrefs: [],
          operator_note:
            "HTTP close-ticket smoke: blocked hold-ticket closeout receipt for replay handoff filter.",
        }),
      },
    );
    const holdBlockedReceipt = await readJsonPayload(holdBlockedResponse);

    if (
      isPlainRecord(holdBlockedReceipt) &&
      typeof holdBlockedReceipt.id === "string"
    ) {
      cleanup.closeoutLogIds.push(holdBlockedReceipt.id);
    }

    const holdBatchResponse = await fetch(
      `${baseUrl}/api/billing/support-tickets`,
      {
        method: "POST",
        headers: {
          ...authHeaders,
          "content-type": "application/json",
        },
        body: JSON.stringify({
          action: "apply_closeout_batch",
          applied_status: "blocked",
          closeout_status: "missing_required_evidence",
          evidence_hrefs: [],
          lead_decision: "replay_blocked_receipts",
          limit: 10,
          operator_note:
            "HTTP close-ticket smoke: create hold-ticket batch history row without replay repair.",
          selected_receipt_ids: [
            isPlainRecord(holdBlockedReceipt) &&
            typeof holdBlockedReceipt.id === "string"
              ? holdBlockedReceipt.id
              : "missing-hold-receipt-id",
          ],
          support_action: "review_budget",
        }),
      },
    );
    const holdBatchReceipt = await readJsonPayload(holdBatchResponse);

    if (Array.isArray(holdBatchReceipt.receipts)) {
      for (const receipt of holdBatchReceipt.receipts) {
        if (isPlainRecord(receipt) && typeof receipt.id === "string") {
          cleanup.closeoutLogIds.push(receipt.id);
        }
      }
    }

    const holdBatchHistoryResponse = await fetch(
      `${baseUrl}/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=review_budget&format=support-closeout-batch-history&applied_status=all&limit=25&replay_audit_status=unresolved_blocked`,
      {
        headers: authHeaders,
      },
    );
    const holdBatchHistory = await readJsonPayload(holdBatchHistoryResponse);
    const holdBatchEntry =
      isPlainRecord(holdBatchHistory) && Array.isArray(holdBatchHistory.entries)
        ? holdBatchHistory.entries
            .filter(isPlainRecord)
            .find(
              (entry) =>
                typeof entry.batch_id === "string" &&
                isPlainRecord(holdBatchReceipt) &&
                entry.batch_id === holdBatchReceipt.id,
            )
        : null;

    const holdReplayHandoffReceiptResponse = await fetch(
      `${baseUrl}/api/billing/support-tickets`,
      {
        body: JSON.stringify({
          action: "apply_closeout_replay_handoff",
          evidence_hrefs: [
            "/api/billing/support-tickets?format=operator-ready-pack#closeout-replay-hold",
            "/api/billing/support-tickets?format=support-closeout-batch-history&replay_audit_status=unresolved_blocked",
          ],
          expected_decision: "hold_ticket",
          operator_note:
            "HTTP smoke: hold unresolved_blocked batch from closeout_replay_handoff.",
          replay_audit_status: "unresolved_blocked",
          source_batch_id:
            typeof holdBatchEntry?.batch_id === "string"
              ? holdBatchEntry.batch_id
              : "missing-hold-batch-id",
          source_child_receipt_ids: Array.isArray(
            holdBatchEntry?.child_receipt_ids,
          )
            ? holdBatchEntry.child_receipt_ids
            : [],
          support_action: "review_budget",
        }),
        headers: {
          ...authHeaders,
          "content-type": "application/json",
        },
        method: "POST",
      },
    );
    const replayHandoffHoldReceipt = await readJsonPayload(
      holdReplayHandoffReceiptResponse,
    );

    const replayHandoffHoldDurableEntryIds =
      isPlainRecord(replayHandoffHoldReceipt) &&
      Array.isArray(replayHandoffHoldReceipt.durable_closeout_log_entries)
        ? replayHandoffHoldReceipt.durable_closeout_log_entries
            .filter(isPlainRecord)
            .map((entry) => (typeof entry.id === "string" ? entry.id : null))
            .filter((id): id is string => id !== null)
        : [];
    cleanup.closeoutLogIds.push(...replayHandoffHoldDurableEntryIds);

    const replayHandoffCloseFilterResponse = await fetch(
      `${baseUrl}/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=review_budget&format=support-closeout-log&applied_status=recorded&replay_handoff_decision=close_ticket&limit=25`,
      {
        headers: authHeaders,
      },
    );
    const replayHandoffCloseFilter = await readJsonPayload(
      replayHandoffCloseFilterResponse,
    );

    const replayHandoffHoldFilterResponse = await fetch(
      `${baseUrl}/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=review_budget&format=support-closeout-log&applied_status=recorded&replay_handoff_decision=hold_ticket&limit=25`,
      {
        headers: authHeaders,
      },
    );
    const replayHandoffHoldFilter = await readJsonPayload(
      replayHandoffHoldFilterResponse,
    );
    const replayHandoffCloseFilterEntries =
      isPlainRecord(replayHandoffCloseFilter) &&
      Array.isArray(replayHandoffCloseFilter.entries)
        ? replayHandoffCloseFilter.entries
        : [];
    const replayHandoffHoldFilterEntries =
      isPlainRecord(replayHandoffHoldFilter) &&
      Array.isArray(replayHandoffHoldFilter.entries)
        ? replayHandoffHoldFilter.entries
        : [];

    const replayHandoffHoldCsvResponse = await fetch(
      `${baseUrl}/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=review_budget&format=support-closeout-log-csv&applied_status=recorded&replay_handoff_decision=hold_ticket&limit=25`,
      {
        headers: authHeaders,
      },
    );
    const replayHandoffHoldCsv = await replayHandoffHoldCsvResponse.text();

    const replayHandoffCloseMarkdownResponse = await fetch(
      `${baseUrl}/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=review_budget&format=support-closeout-log-markdown&applied_status=recorded&replay_handoff_decision=close_ticket&limit=25`,
      {
        headers: authHeaders,
      },
    );
    const replayHandoffCloseMarkdown =
      await replayHandoffCloseMarkdownResponse.text();

    const replayHandoffDurableHistoryResponse = await fetch(
      `${baseUrl}/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=review_budget&format=support-closeout-log&applied_status=recorded&closeout_status=ready_to_close&limit=25`,
      {
        headers: authHeaders,
      },
    );
    const replayHandoffDurableHistory = await readJsonPayload(
      replayHandoffDurableHistoryResponse,
    );

    const batchHistoryMarkdownResponse = await fetch(
      `${baseUrl}/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=review_budget&format=support-closeout-batch-history-markdown&applied_status=all&limit=10`,
      {
        headers: authHeaders,
      },
    );
    const batchHistoryMarkdown = await batchHistoryMarkdownResponse.text();

    const batchHistoryCsvResponse = await fetch(
      `${baseUrl}/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=review_budget&format=support-closeout-batch-history-csv&applied_status=all&limit=10`,
      {
        headers: authHeaders,
      },
    );
    const batchHistoryCsv = await batchHistoryCsvResponse.text();

    const supportTicketManifestResponse = await fetch(
      `${baseUrl}/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=review_budget`,
      {
        headers: authHeaders,
      },
    );
    const supportTicketManifest = await readJsonResponse(
      supportTicketManifestResponse,
    );

    const supportOperatorReadyPackResponse = await fetch(
      `${baseUrl}/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=review_budget&format=operator-ready-pack&work_item_status=ready`,
      {
        headers: authHeaders,
      },
    );
    const supportOperatorReadyPack = await readJsonResponse(
      supportOperatorReadyPackResponse,
    );

    const supportTicketDraftResponse = await fetch(
      `${baseUrl}/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=review_budget&format=ticket`,
      {
        headers: authHeaders,
      },
    );
    const supportTicketDraft = await readJsonResponse(
      supportTicketDraftResponse,
    );

    const supportTicketMarkdownResponse = await fetch(
      `${baseUrl}/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=review_budget&format=markdown`,
      {
        headers: authHeaders,
      },
    );
    const supportTicketMarkdown = await supportTicketMarkdownResponse.text();

    const supportTicketCsvResponse = await fetch(
      `${baseUrl}/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=review_budget&format=csv`,
      {
        headers: authHeaders,
      },
    );
    const supportTicketCsv = await supportTicketCsvResponse.text();

    const supportTicketActionPackResponse = await fetch(
      `${baseUrl}/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=review_budget&format=support-ticket-action-pack`,
      {
        headers: authHeaders,
      },
    );
    const supportTicketActionPack = await readJsonResponse(
      supportTicketActionPackResponse,
    );

    const supportTicketActionPackMarkdownResponse = await fetch(
      `${baseUrl}/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=review_budget&format=support-ticket-action-pack-markdown`,
      {
        headers: authHeaders,
      },
    );
    const supportTicketActionPackMarkdown =
      await supportTicketActionPackMarkdownResponse.text();

    const supportTicketActionPackCsvResponse = await fetch(
      `${baseUrl}/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=review_budget&format=support-ticket-action-pack-csv`,
      {
        headers: authHeaders,
      },
    );
    const supportTicketActionPackCsv =
      await supportTicketActionPackCsvResponse.text();

    const supportResponse = await fetch(`${baseUrl}/support`);
    const supportHtml = `${await supportResponse.text()}\n${readFileSync(
      "src/routes/support.tsx",
      "utf8",
    )}`;
    const supportPage = {
      has_closeout_execution_controls: supportHtml.includes(
        "support-closeout-execution-controls",
      ),
      has_closeout_handoff: supportHtml.includes(
        'data-closeout-handoff="ticket-close"',
      ),
      has_reconciliation_link: supportHtml.includes(
        "format=support-closeout-reconciliation",
      ),
      has_audit_summary_link: supportHtml.includes(
        "format=support-closeout-audit-summary",
      ),
      has_audit_batch_board: supportHtml.includes(
        'data-contract-marker="support-closeout-audit-batch-controls"',
      ),
      has_audit_filter_controls: supportHtml.includes(
        'data-closeout-audit-filter-controls="true"',
      ),
      has_audit_filter_status: supportHtml.includes(
        'data-closeout-audit-filter="applied_status"',
      ),
      has_audit_filter_closeout_status: supportHtml.includes(
        'data-closeout-audit-filter="closeout_status"',
      ),
      has_audit_filter_final_audit_gate_status: supportHtml.includes(
        'data-closeout-audit-filter="final_audit_gate_status"',
      ),
      has_audit_filter_export_links:
        supportHtml.includes('data-closeout-audit-export="json"') &&
        supportHtml.includes('data-closeout-audit-export="markdown"') &&
        supportHtml.includes('data-closeout-audit-export="csv"'),
      has_audit_summary_load_control: supportHtml.includes(
        'data-closeout-audit-summary-load="support-closeout-audit-summary"',
      ),
      has_audit_summary_metrics: supportHtml.includes(
        'data-closeout-audit-summary-metrics="true"',
      ),
      has_audit_summary_rows: supportHtml.includes(
        'data-closeout-audit-summary-rows="true"',
      ),
      has_audit_summary_final_gate_metrics: supportHtml.includes(
        "data-closeout-audit-summary-final-gate-metric",
      ),
      has_audit_batch_ready_control: supportHtml.includes(
        'data-closeout-audit-batch-control="close_ready"',
      ),
      has_audit_batch_blocked_control: supportHtml.includes(
        'data-closeout-audit-batch-control="replay_blocked_receipts"',
      ),
      has_audit_batch_audit_control: supportHtml.includes(
        'data-closeout-audit-batch-control="attach_audit_verification"',
      ),
      has_audit_batch_submit_panel: supportHtml.includes(
        'data-closeout-batch-submit-panel="true"',
      ),
      has_audit_batch_submit_button: supportHtml.includes(
        'data-closeout-batch-submit="apply_closeout_batch"',
      ),
      has_audit_batch_history_link: supportHtml.includes(
        "format=support-closeout-batch-history",
      ),
      has_audit_batch_history_board: supportHtml.includes(
        'data-contract-marker="support-closeout-batch-history-board"',
      ),
      has_audit_batch_history_controls: supportHtml.includes(
        'data-closeout-batch-history-controls="true"',
      ),
      has_audit_batch_history_filter_status: supportHtml.includes(
        'data-closeout-batch-history-filter="applied_status"',
      ),
      has_audit_batch_history_filter_closeout_status: supportHtml.includes(
        'data-closeout-batch-history-filter="closeout_status"',
      ),
      has_audit_batch_history_filter_replay_audit: supportHtml.includes(
        'data-closeout-batch-history-filter="replay_audit_status"',
      ),
      has_audit_batch_history_load_control: supportHtml.includes(
        'data-closeout-batch-history-load="support-closeout-batch-history"',
      ),
      has_audit_batch_history_export_links:
        supportHtml.includes('data-closeout-batch-history-export="json"') &&
        supportHtml.includes('data-closeout-batch-history-export="markdown"') &&
        supportHtml.includes('data-closeout-batch-history-export="csv"'),
      has_audit_batch_history_copy_handoff: supportHtml.includes(
        'data-closeout-batch-history-copy="ticket-evidence"',
      ),
      has_audit_batch_history_replay_handoff: supportHtml.includes(
        'data-closeout-batch-history-copy-handoff="closeout-replay"',
      ),
      has_audit_batch_history_replay_handoff_links:
        supportHtml.includes(
          'data-closeout-batch-history-handoff-link="replayed_recorded"',
        ) &&
        supportHtml.includes(
          'data-closeout-batch-history-handoff-link="unresolved_blocked"',
        ) &&
        supportHtml.includes(
          'data-closeout-batch-history-handoff-link="mixed_replay"',
        ),
      has_audit_batch_history_empty_state: supportHtml.includes(
        'data-closeout-batch-history-empty="true"',
      ),
      has_audit_batch_history_replay_submit: supportHtml.includes(
        'data-closeout-batch-history-replay-submit="apply_closeout_action"',
      ),
      has_audit_batch_history_replay_handoff_submit: supportHtml.includes(
        'data-closeout-batch-history-replay-handoff-submit="apply_closeout_replay_handoff"',
      ),
      has_audit_batch_history_replay_handoff_result: supportHtml.includes(
        "data-closeout-batch-history-replay-handoff-result",
      ),
      has_closeout_replay_handoff_close_filter_link:
        supportHtml.includes("replay_handoff_decision=close_ticket") &&
        supportHtml.includes("format=support-closeout-log"),
      has_closeout_replay_handoff_hold_filter_link:
        supportHtml.includes("replay_handoff_decision=hold_ticket") &&
        supportHtml.includes("format=support-closeout-log-csv"),
      has_closeout_log_replay_filter_board: supportHtml.includes(
        'data-contract-marker="support-closeout-log-replay-filter-board"',
      ),
      has_closeout_log_replay_filter_controls: supportHtml.includes(
        'data-closeout-log-replay-controls="true"',
      ),
      has_closeout_log_replay_decision_filter: supportHtml.includes(
        'data-closeout-log-replay-filter="replay_handoff_decision"',
      ),
      has_closeout_log_final_audit_gate_receipt_filter: supportHtml.includes(
        'data-closeout-log-replay-filter="final_audit_gate_receipt_id"',
      ),
      has_closeout_log_final_audit_gate_status_filter: supportHtml.includes(
        'data-closeout-log-replay-filter="final_audit_gate_status"',
      ),
      has_closeout_log_replay_ticket_state_filter: supportHtml.includes(
        'data-closeout-log-replay-filter="final_ticket_state"',
      ),
      has_closeout_log_replay_ticket_state_views:
        supportHtml.includes(
          'data-closeout-log-replay-ticket-state-view="closed"',
        ) &&
        supportHtml.includes(
          'data-closeout-log-replay-ticket-state-view="held_open"',
        ) &&
        supportHtml.includes(
          'data-closeout-log-replay-ticket-state-view="blocked"',
        ),
      has_closeout_log_replay_external_bulk_result_view:
        supportHtml.includes(
          'data-closeout-log-replay-action-type-view="record_external_ticket_bulk_handoff_result"',
        ) &&
        supportHtml.includes(
          "action_type=record_external_ticket_bulk_handoff_result",
        ),
      has_closeout_log_replay_load_control: supportHtml.includes(
        'data-closeout-log-replay-load="support-closeout-log"',
      ),
      has_closeout_log_replay_export_links:
        supportHtml.includes('data-closeout-log-replay-export="json"') &&
        supportHtml.includes('data-closeout-log-replay-export="markdown"') &&
        supportHtml.includes('data-closeout-log-replay-export="csv"'),
      has_closeout_log_replay_decision_views:
        supportHtml.includes(
          'data-closeout-log-replay-decision-view="close_ticket"',
        ) &&
        supportHtml.includes(
          'data-closeout-log-replay-decision-view="hold_ticket"',
        ),
      has_closeout_log_replay_copy_handoff: supportHtml.includes(
        'data-closeout-log-replay-copy="ticket-evidence"',
      ),
      has_closeout_log_replay_empty_state: supportHtml.includes(
        'data-closeout-log-replay-empty="true"',
      ),
      has_support_ticket_replay_receipt_board: supportHtml.includes(
        'data-contract-marker="support-ticket-replay-receipt-evidence-board"',
      ),
      has_support_ticket_replay_receipt_controls: supportHtml.includes(
        'data-support-ticket-replay-receipt-controls="true"',
      ),
      has_support_ticket_replay_receipt_load_control: supportHtml.includes(
        'data-support-ticket-replay-receipt-load="ticket"',
      ),
      has_support_ticket_replay_receipt_export_links:
        supportHtml.includes(
          'data-support-ticket-replay-receipt-export="json"',
        ) &&
        supportHtml.includes(
          'data-support-ticket-replay-receipt-export="markdown"',
        ) &&
        supportHtml.includes('data-support-ticket-replay-receipt-export="csv"'),
      has_support_ticket_replay_receipt_sections:
        supportHtml.includes(
          'data-support-ticket-replay-receipt-section="close_ticket"',
        ) &&
        supportHtml.includes(
          'data-support-ticket-replay-receipt-section="hold_ticket"',
        ),
      has_support_ticket_replay_receipt_copy_handoff: supportHtml.includes(
        'data-support-ticket-replay-receipt-copy="ticket-evidence"',
      ),
      has_support_ticket_replay_receipt_empty_state: supportHtml.includes(
        'data-support-ticket-replay-receipt-empty="true"',
      ),
      has_support_ticket_replay_action_panel: supportHtml.includes(
        'data-contract-marker="support-ticket-replay-action-panel"',
      ),
      has_support_ticket_replay_action_controls: supportHtml.includes(
        'data-support-ticket-replay-action-controls="true"',
      ),
      has_support_ticket_replay_action_load_control: supportHtml.includes(
        'data-support-ticket-replay-action-load="support-ticket-action-pack"',
      ),
      has_support_ticket_replay_action_export_links:
        supportHtml.includes(
          'data-support-ticket-replay-action-export="json"',
        ) &&
        supportHtml.includes(
          'data-support-ticket-replay-action-export="markdown"',
        ) &&
        supportHtml.includes('data-support-ticket-replay-action-export="csv"'),
      has_support_ticket_replay_action_items:
        supportHtml.includes(
          'data-support-ticket-replay-action-item="close_ticket"',
        ) &&
        supportHtml.includes(
          'data-support-ticket-replay-action-item="hold_ticket"',
        ),
      has_support_ticket_replay_action_copy_handoff:
        supportHtml.includes(
          'data-support-ticket-replay-action-copy="close_ticket"',
        ) &&
        supportHtml.includes(
          'data-support-ticket-replay-action-copy="hold_ticket"',
        ),
      has_support_ticket_replay_action_persisted_status: supportHtml.includes(
        "data-support-ticket-replay-action-persisted-status=",
      ),
      has_support_ticket_replay_action_execute_controls: supportHtml.includes(
        "data-support-ticket-replay-action-execute-controls=",
      ),
      has_support_ticket_replay_action_submit_control: supportHtml.includes(
        "data-support-ticket-replay-action-submit=",
      ),
      has_support_ticket_replay_action_refresh_control: supportHtml.includes(
        "data-support-ticket-replay-action-refresh=",
      ),
      has_support_ticket_final_handoff_apply_console: supportHtml.includes(
        'data-contract-marker="support-ticket-final-handoff-apply-console"',
      ),
      has_support_ticket_final_handoff_apply_controls: supportHtml.includes(
        'data-support-ticket-final-handoff-controls="true"',
      ),
      has_support_ticket_final_handoff_apply_items:
        supportHtml.includes(
          'data-support-ticket-final-handoff-item="close_ticket"',
        ) &&
        supportHtml.includes(
          'data-support-ticket-final-handoff-item="hold_ticket"',
        ),
      has_support_ticket_final_handoff_apply_copy_handoff:
        supportHtml.includes(
          'data-support-ticket-final-handoff-copy="close_ticket"',
        ) &&
        supportHtml.includes(
          'data-support-ticket-final-handoff-copy="hold_ticket"',
        ),
      has_support_ticket_final_handoff_apply_execute_controls:
        supportHtml.includes(
          "data-support-ticket-final-handoff-execute-controls=",
        ),
      has_support_ticket_final_handoff_apply_submit_control:
        supportHtml.includes("data-support-ticket-final-handoff-submit="),
      has_support_ticket_final_handoff_apply_refresh_control:
        supportHtml.includes("data-support-ticket-final-handoff-refresh="),
      has_support_ticket_final_handoff_links:
        supportHtml.includes(
          'data-support-ticket-final-handoff-export="json"',
        ) &&
        supportHtml.includes(
          'data-support-ticket-final-handoff-export="markdown"',
        ) &&
        supportHtml.includes('data-support-ticket-final-handoff-export="csv"'),
      has_support_ticket_final_audit_pack_console: supportHtml.includes(
        'data-contract-marker="support-ticket-final-audit-pack-console"',
      ),
      has_support_ticket_final_audit_pack_controls: supportHtml.includes(
        'data-support-ticket-final-audit-pack-controls="true"',
      ),
      has_support_ticket_final_audit_pack_load_control: supportHtml.includes(
        'data-support-ticket-final-audit-pack-load="support-ticket-final-audit-pack"',
      ),
      has_support_ticket_final_audit_pack_export_links:
        supportHtml.includes(
          'data-support-ticket-final-audit-pack-export="json"',
        ) &&
        supportHtml.includes(
          'data-support-ticket-final-audit-pack-export="markdown"',
        ) &&
        supportHtml.includes(
          'data-support-ticket-final-audit-pack-export="csv"',
        ),
      has_support_ticket_final_audit_pack_summary: supportHtml.includes(
        'data-support-ticket-final-audit-pack-summary="true"',
      ),
      has_support_ticket_final_audit_external_bulk_result_gate:
        supportHtml.includes(
          "data-support-ticket-final-audit-external-bulk-result-gate=",
        ) &&
        supportHtml.includes(
          'data-support-ticket-final-audit-external-bulk-result-log="true"',
        ),
      has_support_ticket_final_audit_pack_items: supportHtml.includes(
        'data-support-ticket-final-audit-pack-items="true"',
      ),
      has_support_ticket_final_audit_pack_copy_handoff: supportHtml.includes(
        "data-support-ticket-final-audit-pack-copy=",
      ),
      has_support_ticket_final_audit_gate_apply: supportHtml.includes(
        'data-support-ticket-final-audit-gate-apply="true"',
      ),
      has_support_ticket_final_audit_gate_apply_submit: supportHtml.includes(
        'data-support-ticket-final-audit-gate-apply-submit="true"',
      ),
      has_support_ticket_final_audit_gate_result_evidence:
        supportHtml.includes(
          'data-support-ticket-final-audit-gate-receipt-id="true"',
        ) &&
        supportHtml.includes(
          'data-support-ticket-final-audit-gate-next-step="true"',
        ) &&
        supportHtml.includes(
          'data-support-ticket-final-audit-gate-required-evidence="true"',
        ) &&
        supportHtml.includes(
          'data-support-ticket-final-audit-gate-evidence="true"',
        ),
      has_support_ticket_final_audit_gate_external_ticket_action_packet:
        supportHtml.includes(
          'data-support-ticket-final-audit-gate-external-ticket-action-packet="true"',
        ) &&
        supportHtml.includes(
          'data-support-ticket-final-audit-gate-external-ticket-note-template="true"',
        ),
      has_support_closeout_log_external_ticket_action_packet:
        supportHtml.includes(
          'data-closeout-log-external-ticket-action-packet="true"',
        ) &&
        supportHtml.includes(
          'data-closeout-log-external-ticket-note-template="true"',
        ),
      has_support_closeout_audit_summary_external_ticket_action_packet:
        supportHtml.includes("externalTicketActionPackets") &&
        supportHtml.includes(
          'data-closeout-audit-summary-external-ticket-note-template="true"',
        ),
      has_support_closeout_audit_summary_external_ticket_bulk_handoff:
        supportHtml.includes(
          'data-closeout-audit-summary-external-ticket-bulk-handoff="true"',
        ) &&
        supportHtml.includes(
          'data-closeout-audit-summary-external-ticket-bulk-handoff-text="true"',
        ),
      has_support_closeout_audit_summary_external_ticket_action_rows:
        supportHtml.includes(
          'data-closeout-audit-summary-external-ticket-action-rows="true"',
        ) &&
        supportHtml.includes(
          "data-closeout-audit-summary-external-ticket-action-row",
        ),
      has_support_closeout_audit_summary_external_ticket_result_request:
        supportHtml.includes(
          'data-closeout-audit-summary-external-ticket-result-request="true"',
        ),
      has_support_ticket_final_audit_pack_next_step: supportHtml.includes(
        'data-support-ticket-final-audit-pack-next-step="true"',
      ),
      has_support_ticket_final_audit_pack_empty_state: supportHtml.includes(
        'data-support-ticket-final-audit-pack-empty="true"',
      ),
      has_support_ticket_final_audit_pack_links:
        supportHtml.includes(
          'data-support-ticket-final-audit-pack-link="timeline"',
        ) &&
        supportHtml.includes(
          'data-support-ticket-final-audit-pack-link="attachment-pack"',
        ) &&
        supportHtml.includes(
          'data-support-ticket-final-audit-pack-link="coverage-receipt"',
        ) &&
        supportHtml.includes(
          'data-support-ticket-final-audit-pack-link="evidence"',
        ),
      has_support_ticket_final_timeline_links:
        supportHtml.includes(
          'data-support-ticket-final-timeline-export="json"',
        ) &&
        supportHtml.includes(
          'data-support-ticket-final-timeline-export="markdown"',
        ) &&
        supportHtml.includes('data-support-ticket-final-timeline-export="csv"'),
      has_support_ticket_final_timeline_drilldown_links:
        supportHtml.includes(
          'data-support-ticket-final-timeline-view="closed"',
        ) &&
        supportHtml.includes(
          'data-support-ticket-final-timeline-view="held_open"',
        ) &&
        supportHtml.includes(
          'data-support-ticket-final-timeline-view="blocked"',
        ) &&
        supportHtml.includes(
          'data-support-ticket-final-timeline-view="close_ticket"',
        ) &&
        supportHtml.includes(
          'data-support-ticket-final-timeline-view="hold_ticket"',
        ),
      has_support_ticket_final_timeline_inline_console:
        supportHtml.includes(
          'data-contract-marker="support-ticket-final-timeline-inline-console"',
        ) &&
        supportHtml.includes(
          'data-support-ticket-final-timeline-inline-controls="true"',
        ) &&
        supportHtml.includes(
          'data-support-ticket-final-timeline-inline-load="closed"',
        ) &&
        supportHtml.includes(
          'data-support-ticket-final-timeline-inline-summary="true"',
        ) &&
        supportHtml.includes(
          'data-support-ticket-final-timeline-inline-events="true"',
        ),
      has_support_ticket_final_timeline_attachment_pack_links:
        supportHtml.includes(
          "data-support-ticket-final-timeline-inline-receipt-attachment",
        ),
      has_support_ticket_final_timeline_attachment_coverage_request:
        supportHtml.includes(
          "data-support-ticket-final-timeline-inline-receipt-attachment-coverage-request",
        ),
      has_support_ticket_final_timeline_attachment_coverage_submit:
        supportHtml.includes(
          "data-support-ticket-final-timeline-inline-receipt-attachment-coverage-submit",
        ),
      has_support_ticket_final_timeline_attachment_coverage_result:
        supportHtml.includes(
          "data-support-ticket-final-timeline-inline-receipt-attachment-coverage-result",
        ),
      has_support_ticket_attachment_coverage_receipt_filter_board:
        supportHtml.includes(
          'data-contract-marker="support-ticket-attachment-coverage-receipt-filter-board"',
        ),
      has_support_ticket_attachment_coverage_receipt_filters:
        supportHtml.includes(
          'data-support-ticket-attachment-coverage-receipt-filter="recorded"',
        ) &&
        supportHtml.includes(
          'data-support-ticket-attachment-coverage-receipt-filter="blocked"',
        ) &&
        supportHtml.includes(
          'data-support-ticket-attachment-coverage-receipt-filter="all"',
        ) &&
        supportHtml.includes(
          "action_type=record_final_timeline_attachment_coverage",
        ),
      has_support_ticket_attachment_coverage_receipt_export_links:
        supportHtml.includes(
          'data-support-ticket-attachment-coverage-receipt-export="json"',
        ) &&
        supportHtml.includes(
          'data-support-ticket-attachment-coverage-receipt-export="markdown"',
        ) &&
        supportHtml.includes(
          'data-support-ticket-attachment-coverage-receipt-export="csv"',
        ),
      has_support_ticket_attachment_coverage_repair_console:
        supportHtml.includes(
          'data-contract-marker="support-ticket-attachment-coverage-repair-console"',
        ),
      has_support_ticket_attachment_coverage_repair_controls:
        supportHtml.includes(
          'data-support-ticket-attachment-coverage-repair-controls="true"',
        ) &&
        supportHtml.includes(
          'data-support-ticket-attachment-coverage-repair-load="blocked"',
        ),
      has_support_ticket_attachment_coverage_repair_export_links:
        supportHtml.includes(
          'data-support-ticket-attachment-coverage-repair-export="json"',
        ) &&
        supportHtml.includes(
          'data-support-ticket-attachment-coverage-repair-export="markdown"',
        ) &&
        supportHtml.includes(
          'data-support-ticket-attachment-coverage-repair-export="csv"',
        ),
      has_support_ticket_attachment_coverage_repair_submit:
        supportHtml.includes(
          "data-support-ticket-attachment-coverage-repair-submit",
        ),
      has_support_ticket_attachment_coverage_repair_empty_state:
        supportHtml.includes(
          'data-support-ticket-attachment-coverage-repair-empty="true"',
        ),
      has_api_key_authenticated_smoke_closeout_board: supportHtml.includes(
        'data-contract-marker="support-api-key-authenticated-smoke-closeout-controls"',
      ),
      has_api_key_authenticated_smoke_closeout_controls: supportHtml.includes(
        'data-api-key-authenticated-smoke-closeout-controls="true"',
      ),
      has_api_key_authenticated_smoke_redaction_review_console:
        supportHtml.includes(
          'data-api-key-authenticated-smoke-redaction-review-console="true"',
        ),
      has_api_key_authenticated_smoke_redaction_review_exports:
        supportHtml.includes(
          'data-api-key-authenticated-smoke-redaction-review-exports="true"',
        ) &&
        supportHtml.includes("format=support-action-log-redaction-review") &&
        supportHtml.includes(
          "format=support-action-log-redaction-review-markdown",
        ) &&
        supportHtml.includes("format=support-action-log-redaction-review-csv"),
      has_api_key_authenticated_smoke_redaction_review_load_control:
        supportHtml.includes(
          'data-api-key-authenticated-smoke-redaction-review-load="support-action-log-redaction-review"',
        ),
      has_api_key_authenticated_smoke_redaction_review_pack:
        supportHtml.includes(
          'data-api-key-authenticated-smoke-redaction-review-pack="loaded"',
        ) ||
        supportHtml.includes(
          "data-api-key-authenticated-smoke-redaction-review-pack",
        ),
      has_api_key_authenticated_smoke_redaction_review_request_preview:
        supportHtml.includes(
          'data-api-key-authenticated-smoke-redaction-review-request-preview="true"',
        ),
      has_api_key_authenticated_smoke_redaction_review_copy:
        supportHtml.includes(
          'data-api-key-authenticated-smoke-redaction-review-copy="body_template"',
        ),
      has_api_key_authenticated_smoke_redaction_review_submit_control:
        supportHtml.includes(
          'data-api-key-authenticated-smoke-redaction-review-submit="apply_closeout_batch"',
        ),
      has_api_key_authenticated_smoke_redaction_review_result:
        supportHtml.includes(
          "data-api-key-authenticated-smoke-redaction-review-result",
        ),
      has_api_key_authenticated_smoke_redaction_review_reconciliation_load:
        supportHtml.includes(
          'data-api-key-authenticated-smoke-redaction-review-reconciliation-load="support-closeout-reconciliation"',
        ),
      has_api_key_authenticated_smoke_redaction_review_reconciliation_summary:
        supportHtml.includes(
          "data-api-key-authenticated-smoke-redaction-review-reconciliation",
        ) &&
        supportHtml.includes(
          "apiKeyAuthenticatedSmokeRedactionReviewReconciliationCloseReady",
        ),
      has_support_ticket_replay_action_empty_state: supportHtml.includes(
        'data-support-ticket-replay-action-empty="true"',
      ),
      has_audit_batch_request_preview: supportHtml.includes(
        'data-closeout-batch-request-preview="true"',
      ),
      has_audit_batch_selected_receipts: supportHtml.includes(
        'data-closeout-batch-selected-receipts="true"',
      ),
      has_audit_batch_selected_actions: supportHtml.includes(
        'data-closeout-batch-selected-actions="true"',
      ),
      has_audit_batch_select_all: supportHtml.includes(
        'data-closeout-batch-select-all="true"',
      ),
      has_row_load_control: supportHtml.includes(
        'data-closeout-row-load="support-closeout-reconciliation"',
      ),
      has_row_prefill_control: supportHtml.includes(
        'data-closeout-row-prefill="support-closeout-reconciliation"',
      ),
      has_row_select_control: supportHtml.includes(
        'data-closeout-row-select="prefill-closeout-post"',
      ),
      status: supportResponse.status,
    };
    const supportTicketActionItems = isPlainRecord(supportTicketActionPack)
      ? Array.isArray(supportTicketActionPack.action_items)
        ? supportTicketActionPack.action_items
        : []
      : [];
    const supportTicketCloseActionItem =
      supportTicketActionItems.find(
        (item) =>
          isPlainRecord(item) &&
          item.replay_handoff_decision === "close_ticket",
      ) ?? null;
    const supportTicketHoldActionItem =
      supportTicketActionItems.find(
        (item) =>
          isPlainRecord(item) && item.replay_handoff_decision === "hold_ticket",
      ) ?? null;
    const supportTicketReplayActionReceiptResponse = await fetch(
      `${baseUrl}/api/billing/support-tickets`,
      {
        method: "POST",
        headers: {
          ...authHeaders,
          "content-type": "application/json",
        },
        body: JSON.stringify(
          isPlainRecord(supportTicketCloseActionItem) &&
            isPlainRecord(supportTicketCloseActionItem.ticket_action_request) &&
            isPlainRecord(
              supportTicketCloseActionItem.ticket_action_request.body,
            )
            ? supportTicketCloseActionItem.ticket_action_request.body
            : {
                action: "record_support_ticket_replay_receipt_action",
                evidence_hrefs: [],
                recommended_ticket_action: "attach_receipts_and_close_ticket",
                replay_handoff_decision: "close_ticket",
                source_batch_ids: [],
                source_child_receipt_ids: [],
                support_action: "review_budget",
              },
        ),
      },
    );
    const supportTicketReplayActionReceipt = await readJsonPayload(
      supportTicketReplayActionReceiptResponse,
    );
    const supportTicketReplayActionDurableEntryIds =
      readDurableCloseoutLogEntryIds(supportTicketReplayActionReceipt);
    cleanup.closeoutLogIds.push(...supportTicketReplayActionDurableEntryIds);

    const supportTicketReplayActionHoldReceiptResponse = await fetch(
      `${baseUrl}/api/billing/support-tickets`,
      {
        method: "POST",
        headers: {
          ...authHeaders,
          "content-type": "application/json",
        },
        body: JSON.stringify(
          isPlainRecord(supportTicketHoldActionItem) &&
            isPlainRecord(supportTicketHoldActionItem.ticket_action_request) &&
            isPlainRecord(
              supportTicketHoldActionItem.ticket_action_request.body,
            )
            ? supportTicketHoldActionItem.ticket_action_request.body
            : {
                action: "record_support_ticket_replay_receipt_action",
                evidence_hrefs: [],
                recommended_ticket_action: "attach_receipts_and_hold_ticket",
                replay_handoff_decision: "hold_ticket",
                source_batch_ids: [],
                source_child_receipt_ids: [],
                support_action: "review_budget",
              },
        ),
      },
    );
    const supportTicketReplayActionHoldReceipt = await readJsonPayload(
      supportTicketReplayActionHoldReceiptResponse,
    );
    const supportTicketReplayActionHoldDurableEntryIds =
      readDurableCloseoutLogEntryIds(supportTicketReplayActionHoldReceipt);
    cleanup.closeoutLogIds.push(
      ...supportTicketReplayActionHoldDurableEntryIds,
    );

    const supportTicketActionPackAfterReceiptsResponse = await fetch(
      `${baseUrl}/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=review_budget&format=support-ticket-action-pack`,
      {
        headers: authHeaders,
      },
    );
    const supportTicketActionPackAfterReceipts = await readJsonPayload(
      supportTicketActionPackAfterReceiptsResponse,
    );
    const supportTicketActionItemsAfterReceipts = isPlainRecord(
      supportTicketActionPackAfterReceipts,
    )
      ? Array.isArray(supportTicketActionPackAfterReceipts.action_items)
        ? supportTicketActionPackAfterReceipts.action_items
        : []
      : [];

    const supportTicketFinalHandoffResponse = await fetch(
      `${baseUrl}/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=review_budget&format=support-ticket-final-handoff`,
      {
        headers: authHeaders,
      },
    );
    const supportTicketFinalHandoff = await readJsonPayload(
      supportTicketFinalHandoffResponse,
    );
    const supportTicketFinalHandoffMarkdownResponse = await fetch(
      `${baseUrl}/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=review_budget&format=support-ticket-final-handoff-markdown`,
      {
        headers: authHeaders,
      },
    );
    const supportTicketFinalHandoffMarkdown =
      await supportTicketFinalHandoffMarkdownResponse.text();
    const supportTicketFinalHandoffCsvResponse = await fetch(
      `${baseUrl}/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=review_budget&format=support-ticket-final-handoff-csv`,
      {
        headers: authHeaders,
      },
    );
    const supportTicketFinalHandoffCsv =
      await supportTicketFinalHandoffCsvResponse.text();
    const finalHandoffCloseApplyBody = readFinalHandoffApplyBody(
      supportTicketFinalHandoff,
      "close_ready_handoffs",
      "close_ticket",
    );
    const supportTicketFinalHandoffCloseReceiptResponse = await fetch(
      `${baseUrl}/api/billing/support-tickets`,
      {
        body: JSON.stringify(finalHandoffCloseApplyBody),
        headers: {
          ...authHeaders,
          "content-type": "application/json",
        },
        method: "POST",
      },
    );
    const supportTicketFinalHandoffCloseReceipt = await readJsonPayload(
      supportTicketFinalHandoffCloseReceiptResponse,
    );
    const supportTicketFinalHandoffCloseDurableEntryIds =
      readDurableCloseoutLogEntryIds(supportTicketFinalHandoffCloseReceipt);
    cleanup.closeoutLogIds.push(
      ...supportTicketFinalHandoffCloseDurableEntryIds,
    );

    const finalHandoffHoldApplyBody = readFinalHandoffApplyBody(
      supportTicketFinalHandoff,
      "hold_required_handoffs",
      "hold_ticket",
    );
    const supportTicketFinalHandoffHoldReceiptResponse = await fetch(
      `${baseUrl}/api/billing/support-tickets`,
      {
        body: JSON.stringify(finalHandoffHoldApplyBody),
        headers: {
          ...authHeaders,
          "content-type": "application/json",
        },
        method: "POST",
      },
    );
    const supportTicketFinalHandoffHoldReceipt = await readJsonPayload(
      supportTicketFinalHandoffHoldReceiptResponse,
    );
    const supportTicketFinalHandoffHoldDurableEntryIds =
      readDurableCloseoutLogEntryIds(supportTicketFinalHandoffHoldReceipt);
    cleanup.closeoutLogIds.push(
      ...supportTicketFinalHandoffHoldDurableEntryIds,
    );

    const supportTicketReplayActionCloseFilterResponse = await fetch(
      `${baseUrl}/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=review_budget&format=support-closeout-log&applied_status=recorded&replay_handoff_decision=close_ticket&limit=25`,
      {
        headers: authHeaders,
      },
    );
    const supportTicketReplayActionCloseFilter = await readJsonPayload(
      supportTicketReplayActionCloseFilterResponse,
    );
    const supportTicketReplayActionHoldFilterResponse = await fetch(
      `${baseUrl}/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=review_budget&format=support-closeout-log&applied_status=recorded&replay_handoff_decision=hold_ticket&limit=25`,
      {
        headers: authHeaders,
      },
    );
    const supportTicketReplayActionHoldFilter = await readJsonPayload(
      supportTicketReplayActionHoldFilterResponse,
    );
    const supportTicketReplayActionCloseFilterEntries =
      isPlainRecord(supportTicketReplayActionCloseFilter) &&
      Array.isArray(supportTicketReplayActionCloseFilter.entries)
        ? supportTicketReplayActionCloseFilter.entries
        : [];
    const supportTicketReplayActionHoldFilterEntries =
      isPlainRecord(supportTicketReplayActionHoldFilter) &&
      Array.isArray(supportTicketReplayActionHoldFilter.entries)
        ? supportTicketReplayActionHoldFilter.entries
        : [];
    const finalTicketClosedFilterResponse = await fetch(
      `${baseUrl}/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=review_budget&format=support-closeout-log&applied_status=recorded&final_ticket_state=closed&limit=25`,
      {
        headers: authHeaders,
      },
    );
    const finalTicketClosedFilter = await readJsonPayload(
      finalTicketClosedFilterResponse,
    );
    const finalTicketHeldOpenFilterResponse = await fetch(
      `${baseUrl}/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=review_budget&format=support-closeout-log&applied_status=recorded&final_ticket_state=held_open&limit=25`,
      {
        headers: authHeaders,
      },
    );
    const finalTicketHeldOpenFilter = await readJsonPayload(
      finalTicketHeldOpenFilterResponse,
    );
    const finalTicketClosedFilterEntries =
      isPlainRecord(finalTicketClosedFilter) &&
      Array.isArray(finalTicketClosedFilter.entries)
        ? finalTicketClosedFilter.entries
        : [];
    const finalTicketHeldOpenFilterEntries =
      isPlainRecord(finalTicketHeldOpenFilter) &&
      Array.isArray(finalTicketHeldOpenFilter.entries)
        ? finalTicketHeldOpenFilter.entries
        : [];
    const finalHandoffCloseReceiptFilterResponse = await fetch(
      `${baseUrl}/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=review_budget&format=support-closeout-log&applied_status=recorded&final_handoff_receipt_id=${encodeURIComponent(String(supportTicketFinalHandoffCloseReceipt.id))}&final_ticket_decision=close_ticket&limit=25`,
      {
        headers: authHeaders,
      },
    );
    const finalHandoffCloseReceiptFilter = await readJsonPayload(
      finalHandoffCloseReceiptFilterResponse,
    );
    const finalHandoffHoldReceiptFilterResponse = await fetch(
      `${baseUrl}/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=review_budget&format=support-closeout-log&applied_status=recorded&final_handoff_receipt_id=${encodeURIComponent(String(supportTicketFinalHandoffHoldReceipt.id))}&final_ticket_decision=hold_ticket&limit=25`,
      {
        headers: authHeaders,
      },
    );
    const finalHandoffHoldReceiptFilter = await readJsonPayload(
      finalHandoffHoldReceiptFilterResponse,
    );
    const finalHandoffCloseReceiptFilterEntries =
      isPlainRecord(finalHandoffCloseReceiptFilter) &&
      Array.isArray(finalHandoffCloseReceiptFilter.entries)
        ? finalHandoffCloseReceiptFilter.entries
        : [];
    const finalHandoffHoldReceiptFilterEntries =
      isPlainRecord(finalHandoffHoldReceiptFilter) &&
      Array.isArray(finalHandoffHoldReceiptFilter.entries)
        ? finalHandoffHoldReceiptFilter.entries
        : [];
    const finalTicketClosedCsvResponse = await fetch(
      `${baseUrl}/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=review_budget&format=support-closeout-log-csv&applied_status=recorded&final_ticket_state=closed&limit=25`,
      {
        headers: authHeaders,
      },
    );
    const finalTicketClosedCsv = await finalTicketClosedCsvResponse.text();
    const finalTicketHeldOpenMarkdownResponse = await fetch(
      `${baseUrl}/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=review_budget&format=support-closeout-log-markdown&applied_status=recorded&final_ticket_state=held_open&limit=25`,
      {
        headers: authHeaders,
      },
    );
    const finalTicketHeldOpenMarkdown =
      await finalTicketHeldOpenMarkdownResponse.text();
    const supportTicketFinalTimelineResponse = await fetch(
      `${baseUrl}/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=review_budget&format=support-ticket-final-timeline`,
      {
        headers: authHeaders,
      },
    );
    const supportTicketFinalTimeline = await readJsonPayload(
      supportTicketFinalTimelineResponse,
    );
    const supportTicketFinalTimelineMarkdownResponse = await fetch(
      `${baseUrl}/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=review_budget&format=support-ticket-final-timeline-markdown`,
      {
        headers: authHeaders,
      },
    );
    const supportTicketFinalTimelineMarkdown =
      await supportTicketFinalTimelineMarkdownResponse.text();
    const supportTicketFinalTimelineCsvResponse = await fetch(
      `${baseUrl}/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=review_budget&format=support-ticket-final-timeline-csv`,
      {
        headers: authHeaders,
      },
    );
    const supportTicketFinalTimelineCsv =
      await supportTicketFinalTimelineCsvResponse.text();
    const supportTicketFinalTimelineEvents =
      isPlainRecord(supportTicketFinalTimeline) &&
      Array.isArray(supportTicketFinalTimeline.timeline_events)
        ? supportTicketFinalTimeline.timeline_events
        : [];
    const supportTicketFinalTimelineReceiptDrilldowns =
      isPlainRecord(supportTicketFinalTimeline) &&
      isPlainRecord(supportTicketFinalTimeline.drilldown_views) &&
      Array.isArray(supportTicketFinalTimeline.drilldown_views.receipt_hrefs)
        ? supportTicketFinalTimeline.drilldown_views.receipt_hrefs
        : [];
    const supportTicketFinalTimelineCloseReceiptDrilldown =
      supportTicketFinalTimelineReceiptDrilldowns.find(
        (drilldown: unknown) =>
          isPlainRecord(drilldown) &&
          drilldown.final_handoff_receipt_id ===
            supportTicketFinalHandoffCloseReceipt.id,
      );
    const supportTicketFinalTimelineClosedResponse = await fetch(
      `${baseUrl}/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=review_budget&format=support-ticket-final-timeline&final_ticket_state=closed`,
      {
        headers: authHeaders,
      },
    );
    const supportTicketFinalTimelineClosed = await readJsonPayload(
      supportTicketFinalTimelineClosedResponse,
    );
    const supportTicketFinalTimelineClosedEvents =
      isPlainRecord(supportTicketFinalTimelineClosed) &&
      Array.isArray(supportTicketFinalTimelineClosed.timeline_events)
        ? supportTicketFinalTimelineClosed.timeline_events
        : [];
    const supportTicketFinalTimelineHeldOpenResponse = await fetch(
      `${baseUrl}/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=review_budget&format=support-ticket-final-timeline&final_ticket_state=held_open`,
      {
        headers: authHeaders,
      },
    );
    const supportTicketFinalTimelineHeldOpen = await readJsonPayload(
      supportTicketFinalTimelineHeldOpenResponse,
    );
    const supportTicketFinalTimelineHeldOpenEvents =
      isPlainRecord(supportTicketFinalTimelineHeldOpen) &&
      Array.isArray(supportTicketFinalTimelineHeldOpen.timeline_events)
        ? supportTicketFinalTimelineHeldOpen.timeline_events
        : [];
    const supportTicketFinalTimelineReceiptResponse = await fetch(
      `${baseUrl}/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=review_budget&format=support-ticket-final-timeline&final_handoff_receipt_id=${encodeURIComponent(String(supportTicketFinalHandoffCloseReceipt.id))}`,
      {
        headers: authHeaders,
      },
    );
    const supportTicketFinalTimelineReceipt = await readJsonPayload(
      supportTicketFinalTimelineReceiptResponse,
    );
    const supportTicketFinalTimelineReceiptEvents =
      isPlainRecord(supportTicketFinalTimelineReceipt) &&
      Array.isArray(supportTicketFinalTimelineReceipt.timeline_events)
        ? supportTicketFinalTimelineReceipt.timeline_events
        : [];
    const supportTicketFinalTimelineAttachmentPackResponse = await fetch(
      `${baseUrl}/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=review_budget&format=support-ticket-final-timeline-attachment-pack&final_handoff_receipt_id=${encodeURIComponent(String(supportTicketFinalHandoffCloseReceipt.id))}`,
      {
        headers: authHeaders,
      },
    );
    const supportTicketFinalTimelineAttachmentPack = await readJsonPayload(
      supportTicketFinalTimelineAttachmentPackResponse,
    );
    const supportTicketFinalTimelineAttachmentPackMarkdownResponse =
      await fetch(
        `${baseUrl}/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=review_budget&format=support-ticket-final-timeline-attachment-pack-markdown&final_handoff_receipt_id=${encodeURIComponent(String(supportTicketFinalHandoffCloseReceipt.id))}`,
        {
          headers: authHeaders,
        },
      );
    const supportTicketFinalTimelineAttachmentPackMarkdown =
      await supportTicketFinalTimelineAttachmentPackMarkdownResponse.text();
    const supportTicketFinalTimelineAttachmentPackCsvResponse = await fetch(
      `${baseUrl}/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=review_budget&format=support-ticket-final-timeline-attachment-pack-csv&final_handoff_receipt_id=${encodeURIComponent(String(supportTicketFinalHandoffCloseReceipt.id))}`,
      {
        headers: authHeaders,
      },
    );
    const supportTicketFinalTimelineAttachmentPackCsv =
      await supportTicketFinalTimelineAttachmentPackCsvResponse.text();
    const attachmentCoverageRequest =
      isPlainRecord(supportTicketFinalTimelineAttachmentPack) &&
      isPlainRecord(
        supportTicketFinalTimelineAttachmentPack.coverage_verification_request,
      ) &&
      isPlainRecord(
        supportTicketFinalTimelineAttachmentPack.coverage_verification_request
          .body,
      )
        ? supportTicketFinalTimelineAttachmentPack.coverage_verification_request
            .body
        : {
            action: "record_final_timeline_attachment_coverage",
            evidence_hrefs: [],
            final_handoff_receipt_id: String(
              supportTicketFinalHandoffCloseReceipt.id,
            ),
            operator_note: "Smoke fallback coverage request.",
            required_attachment_hrefs: [],
            support_action: "review_budget",
            verified_attachment_hrefs: [],
          };
    const supportTicketFinalTimelineAttachmentCoverageResponse = await fetch(
      `${baseUrl}/api/billing/support-tickets`,
      {
        body: JSON.stringify(attachmentCoverageRequest),
        headers: {
          ...authHeaders,
          "content-type": "application/json",
        },
        method: "POST",
      },
    );
    const supportTicketFinalTimelineAttachmentCoverageReceipt =
      await readJsonPayload(
        supportTicketFinalTimelineAttachmentCoverageResponse,
      );
    const supportTicketFinalTimelineHoldAttachmentPackResponse = await fetch(
      `${baseUrl}/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=review_budget&format=support-ticket-final-timeline-attachment-pack&final_handoff_receipt_id=${encodeURIComponent(String(supportTicketFinalHandoffHoldReceipt.id))}`,
      {
        headers: authHeaders,
      },
    );
    const supportTicketFinalTimelineHoldAttachmentPack = await readJsonPayload(
      supportTicketFinalTimelineHoldAttachmentPackResponse,
    );
    const holdAttachmentCoverageRequest =
      isPlainRecord(supportTicketFinalTimelineHoldAttachmentPack) &&
      isPlainRecord(
        supportTicketFinalTimelineHoldAttachmentPack.coverage_verification_request,
      ) &&
      isPlainRecord(
        supportTicketFinalTimelineHoldAttachmentPack
          .coverage_verification_request.body,
      )
        ? supportTicketFinalTimelineHoldAttachmentPack
            .coverage_verification_request.body
        : {
            action: "record_final_timeline_attachment_coverage",
            evidence_hrefs: [],
            final_handoff_receipt_id: String(
              supportTicketFinalHandoffHoldReceipt.id,
            ),
            operator_note: "Smoke fallback hold coverage request.",
            required_attachment_hrefs: [],
            support_action: "review_budget",
            verified_attachment_hrefs: [],
          };
    const supportTicketFinalTimelineHoldAttachmentCoverageResponse = await fetch(
      `${baseUrl}/api/billing/support-tickets`,
      {
        body: JSON.stringify(holdAttachmentCoverageRequest),
        headers: {
          ...authHeaders,
          "content-type": "application/json",
        },
        method: "POST",
      },
    );
    const supportTicketFinalTimelineHoldAttachmentCoverageReceipt =
      await readJsonPayload(
        supportTicketFinalTimelineHoldAttachmentCoverageResponse,
      );
    cleanup.closeoutLogIds.push(
      ...readDurableCloseoutLogEntryIds(
        supportTicketFinalTimelineAttachmentCoverageReceipt,
      ),
      ...readDurableCloseoutLogEntryIds(
        supportTicketFinalTimelineHoldAttachmentCoverageReceipt,
      ),
    );
    const supportTicketFinalAuditPackResponse = await fetch(
      `${baseUrl}/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=review_budget&format=support-ticket-final-audit-pack`,
      {
        headers: authHeaders,
      },
    );
    const supportTicketFinalAuditPack = await readJsonPayload(
      supportTicketFinalAuditPackResponse,
    );
    const supportTicketFinalAuditPackMarkdownResponse = await fetch(
      `${baseUrl}/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=review_budget&format=support-ticket-final-audit-pack-markdown`,
      {
        headers: authHeaders,
      },
    );
    const supportTicketFinalAuditPackMarkdown =
      await supportTicketFinalAuditPackMarkdownResponse.text();
    const supportTicketFinalAuditPackCsvResponse = await fetch(
      `${baseUrl}/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=review_budget&format=support-ticket-final-audit-pack-csv`,
      {
        headers: authHeaders,
      },
    );
    const supportTicketFinalAuditPackCsv =
      await supportTicketFinalAuditPackCsvResponse.text();
    const supportTicketFinalAuditItems =
      isPlainRecord(supportTicketFinalAuditPack) &&
      Array.isArray(supportTicketFinalAuditPack.audit_items)
        ? supportTicketFinalAuditPack.audit_items
        : [];
    const supportTicketFinalAuditCloseItem = supportTicketFinalAuditItems.find(
      (item: unknown) =>
        isPlainRecord(item) &&
        item.final_handoff_receipt_id ===
          supportTicketFinalHandoffCloseReceipt.id,
    );
    const supportTicketFinalAuditHoldItem = supportTicketFinalAuditItems.find(
      (item: unknown) =>
        isPlainRecord(item) &&
        item.final_handoff_receipt_id ===
          supportTicketFinalHandoffHoldReceipt.id,
    );
    const supportTicketFinalTimelineBlockedResponse = await fetch(
      `${baseUrl}/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=review_budget&format=support-ticket-final-timeline&applied_status=blocked&final_ticket_state=blocked`,
      {
        headers: authHeaders,
      },
    );
    const supportTicketFinalTimelineBlocked = await readJsonPayload(
      supportTicketFinalTimelineBlockedResponse,
    );
    const finalAuditGateApplyBody =
      isPlainRecord(supportTicketFinalAuditPack) &&
      isPlainRecord(
        supportTicketFinalAuditPack.ticket_closure_gate_apply_request,
      ) &&
      isPlainRecord(
        supportTicketFinalAuditPack.ticket_closure_gate_apply_request.body,
      )
        ? supportTicketFinalAuditPack.ticket_closure_gate_apply_request.body
        : {
            action: "apply_support_ticket_final_audit_gate",
            evidence_hrefs: [],
            operator_note: "Smoke fallback final audit gate apply request.",
            support_action: "review_budget",
          };
    const supportTicketFinalAuditGateApplyResponse = await fetch(
      `${baseUrl}/api/billing/support-tickets`,
      {
        body: JSON.stringify(finalAuditGateApplyBody),
        headers: {
          ...authHeaders,
          "content-type": "application/json",
        },
        method: "POST",
      },
    );
    const supportTicketFinalAuditGateApplyReceipt = await readJsonPayload(
      supportTicketFinalAuditGateApplyResponse,
    );
    cleanup.closeoutLogIds.push(
      ...readDurableCloseoutLogEntryIds(
        supportTicketFinalAuditGateApplyReceipt,
      ),
    );
    const externalTicketAuditSummaryResponse = await fetch(
      `${baseUrl}/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=review_budget&format=support-closeout-audit-summary&applied_status=all&limit=10&final_audit_gate_status=all`,
      {
        headers: authHeaders,
      },
    );
    const externalTicketAuditSummary = await readJsonResponse(
      externalTicketAuditSummaryResponse,
    );

    const assertions = [
      {
        name: "http_post_status_and_media_type",
        passed:
          postResponse.status === 200 &&
          postResponse.headers
            .get("content-type")
            ?.includes("support-closeout-receipt+json") === true,
        value: {
          content_type: postResponse.headers.get("content-type"),
          status: postResponse.status,
        },
      },
      {
        name: "http_post_closeout_receipt_recorded",
        passed:
          postReceipt.object ===
            "billing_support_action_log_closeout_receipt" &&
          postReceipt.applied_status === "recorded" &&
          postReceipt.closeout_action === "close_ticket" &&
          postReceipt.close_ticket_allowed === true,
        value: {
          applied_status: postReceipt.applied_status,
          close_ticket_allowed: postReceipt.close_ticket_allowed,
          closeout_action: postReceipt.closeout_action,
          object: postReceipt.object,
        },
      },
      {
        name: "http_post_closeout_receipt_blocked",
        passed:
          blockedResponse.status === 409 &&
          blockedReceipt.object ===
            "billing_support_action_log_closeout_receipt" &&
          blockedReceipt.applied_status === "blocked" &&
          Array.isArray(blockedReceipt.blocked_reasons) &&
          blockedReceipt.blocked_reasons.length > 0,
        value: {
          applied_status: blockedReceipt.applied_status,
          blocked_reasons: blockedReceipt.blocked_reasons,
          status: blockedResponse.status,
        },
      },
      {
        name: "http_get_reconciliation_close_ready",
        passed:
          reconciliationResponse.status === 200 &&
          reconciliationEntry.reconciliation_status === "close_ready" &&
          reconciliationEntry.operator_decision ===
            "attach_receipt_and_close_ticket",
        value: {
          operator_decision: reconciliationEntry.operator_decision,
          reconciliation_status: reconciliationEntry.reconciliation_status,
          status: reconciliationResponse.status,
        },
      },
      {
        name: "http_post_closeout_batch_receipt_recorded",
        passed:
          batchResponse.status === 200 &&
          batchResponse.headers
            .get("content-type")
            ?.includes("support-closeout-batch-receipt+json") === true &&
          batchReceipt.object === "billing_support_closeout_batch_receipt" &&
          batchReceipt.action === "apply_closeout_batch" &&
          batchReceipt.lead_decision === "close_ready" &&
          Number(batchReceipt.recorded_count) >= 1 &&
          Array.isArray(batchReceipt.receipts) &&
          batchReceipt.receipts.some(
            (receipt) =>
              isPlainRecord(receipt) &&
              receipt.object ===
                "billing_support_action_log_closeout_receipt" &&
              receipt.applied_status === "recorded",
          ),
        value: {
          action: batchReceipt.action,
          blocked_count: batchReceipt.blocked_count,
          content_type: batchResponse.headers.get("content-type"),
          lead_decision: batchReceipt.lead_decision,
          object: batchReceipt.object,
          recorded_count: batchReceipt.recorded_count,
          status: batchResponse.status,
        },
      },
      {
        name: "http_post_closeout_blocked_batch_and_replay_recorded",
        passed:
          blockedBatchResponse.status === 409 &&
          isPlainRecord(blockedBatchReceipt) &&
          blockedBatchReceipt.object ===
            "billing_support_closeout_batch_receipt" &&
          blockedBatchReceipt.lead_decision === "replay_blocked_receipts" &&
          Number(blockedBatchReceipt.blocked_count) >= 1 &&
          batchHistoryReplayResponse.status === 200 &&
          isPlainRecord(batchHistoryReplayReceipt) &&
          batchHistoryReplayReceipt.object ===
            "billing_support_action_log_closeout_receipt" &&
          batchHistoryReplayReceipt.applied_status === "recorded",
        value: {
          blocked_batch_id: isPlainRecord(blockedBatchReceipt)
            ? blockedBatchReceipt.id
            : null,
          blocked_batch_status: blockedBatchResponse.status,
          replay_applied_status: isPlainRecord(batchHistoryReplayReceipt)
            ? batchHistoryReplayReceipt.applied_status
            : null,
          replay_status: batchHistoryReplayResponse.status,
        },
      },
      {
        name: "http_get_closeout_audit_summary",
        passed:
          externalTicketAuditSummaryResponse.status === 200 &&
          externalTicketAuditSummary.object ===
            "billing_support_closeout_audit_summary" &&
          isPlainRecord(externalTicketAuditSummary.lead_summary) &&
          Number(
            externalTicketAuditSummary.lead_summary.final_audit_gate_receipts,
          ) >=
            1 &&
          Number(
            externalTicketAuditSummary.lead_summary.blocked_replay_receipts,
          ) >= 1 &&
          Number(
            externalTicketAuditSummary.lead_summary
              .external_ticket_action_packets,
          ) >= 1 &&
          Number(
            externalTicketAuditSummary.lead_summary
              .external_ticket_action_close_ticket,
          ) +
            Number(
              externalTicketAuditSummary.lead_summary
                .external_ticket_action_hold_ticket,
            ) +
            Number(
              externalTicketAuditSummary.lead_summary
                .external_ticket_action_repair_before_close,
            ) >=
            1 &&
          Number(
            externalTicketAuditSummary.lead_summary
              .unique_external_ticket_action_evidence_hrefs,
          ) >= 1 &&
          isPlainRecord(
            externalTicketAuditSummary.external_ticket_bulk_handoff,
          ) &&
          Number(
            externalTicketAuditSummary.external_ticket_bulk_handoff
              .action_packet_count,
          ) >= 1 &&
          typeof externalTicketAuditSummary.external_ticket_bulk_handoff
            .handoff_text === "string" &&
          externalTicketAuditSummary.external_ticket_bulk_handoff.handoff_text.includes(
            "external ticket bulk handoff",
          ) &&
          Array.isArray(
            externalTicketAuditSummary.external_ticket_bulk_handoff
              .evidence_hrefs,
          ) &&
          externalTicketAuditSummary.external_ticket_bulk_handoff.evidence_hrefs
            .length >= 1 &&
          Array.isArray(
            externalTicketAuditSummary.external_ticket_bulk_handoff
              .ticket_note_templates,
          ) &&
          externalTicketAuditSummary.external_ticket_bulk_handoff
            .ticket_note_templates.length >= 1 &&
          Array.isArray(
            externalTicketAuditSummary.external_ticket_bulk_handoff.action_rows,
          ) &&
          externalTicketAuditSummary.external_ticket_bulk_handoff.action_rows.some(
            (row) =>
              isPlainRecord(row) &&
              row.object ===
                "billing_support_closeout_audit_summary_external_ticket_action_row" &&
              typeof row.final_audit_gate_receipt_id === "string" &&
              typeof row.source_action_log_id === "string" &&
              row.source_action_log_id.length > 0 &&
              typeof row.source_closeout_log_entry_id === "string" &&
              row.source_closeout_log_entry_id.length > 0 &&
              typeof row.ticket_note_template === "string" &&
              Array.isArray(row.evidence_hrefs) &&
              row.evidence_hrefs.length >= 1,
          ) &&
          isPlainRecord(
            externalTicketAuditSummary.external_ticket_bulk_handoff
              .result_receipt_request,
          ) &&
          externalTicketAuditSummary.external_ticket_bulk_handoff
            .result_receipt_request.expected_receipt_object ===
            "billing_support_external_ticket_bulk_handoff_result_receipt" &&
          isPlainRecord(
            externalTicketAuditSummary.external_ticket_bulk_handoff
              .result_receipt_request.body,
          ) &&
          externalTicketAuditSummary.external_ticket_bulk_handoff
            .result_receipt_request.body.action ===
            "record_external_ticket_bulk_handoff_result" &&
          Array.isArray(
            externalTicketAuditSummary.external_ticket_bulk_handoff
              .result_receipt_request.body.action_rows,
          ) &&
          Array.isArray(externalTicketAuditSummary.rows) &&
          externalTicketAuditSummary.rows.some(
            (row) =>
              isPlainRecord(row) &&
              row.lead_decision === "replay_blocked_receipts",
          ) &&
          externalTicketAuditSummary.rows.some(
            (row) =>
              isPlainRecord(row) &&
              Number(row.external_ticket_action_packets) >= 1 &&
              Number(row.external_ticket_action_evidence_hrefs) >= 1 &&
              Array.isArray(row.sample_external_ticket_note_templates) &&
              row.sample_external_ticket_note_templates.length >= 1,
          ),
        value: {
          content_type: externalTicketAuditSummaryResponse.headers.get(
            "content-type",
          ),
          lead_summary: externalTicketAuditSummary.lead_summary,
          rows: Array.isArray(externalTicketAuditSummary.rows)
            ? externalTicketAuditSummary.rows.length
            : 0,
          status: externalTicketAuditSummaryResponse.status,
        },
      },
      {
        name: "http_get_closeout_batch_history",
        passed:
          batchHistoryResponse.status === 200 &&
          batchHistoryResponse.headers
            .get("content-type")
            ?.includes("support-closeout-batch-history+json") === true &&
          batchHistory.object === "billing_support_closeout_batch_history" &&
          isPlainRecord(batchHistory.summary) &&
          Number(batchHistory.summary.total_batches) >= 1 &&
          Array.isArray(batchHistory.entries) &&
          batchHistory.entries.some(
            (entry) =>
              isPlainRecord(entry) &&
              (entry.batch_id === batchReceipt.id ||
                entry.batch_id === blockedBatchId) &&
              Number(entry.recorded_count) >= 1 &&
              Array.isArray(entry.child_receipt_ids) &&
              entry.child_receipt_ids.length >= 1,
          ),
        value: {
          content_type: batchHistoryResponse.headers.get("content-type"),
          entries: Array.isArray(batchHistory.entries)
            ? batchHistory.entries.length
            : 0,
          status: batchHistoryResponse.status,
          summary: batchHistory.summary,
        },
      },
      {
        name: "http_get_closeout_batch_history_child_statuses",
        passed:
          Array.isArray(batchHistory.entries) &&
          batchHistory.entries.some(
            (entry) =>
              isPlainRecord(entry) &&
              entry.batch_id === blockedBatchId &&
              Array.isArray(entry.child_applied_statuses) &&
              entry.child_applied_statuses.includes("blocked") &&
              entry.child_applied_statuses.includes("recorded") &&
              Array.isArray(entry.child_closeout_statuses) &&
              entry.child_closeout_statuses.includes(
                "missing_required_evidence",
              ),
          ),
        value: {
          entries: Array.isArray(batchHistory.entries)
            ? batchHistory.entries.map((entry) =>
                isPlainRecord(entry)
                  ? {
                      batch_id: entry.batch_id,
                      child_applied_statuses: entry.child_applied_statuses,
                      child_closeout_statuses: entry.child_closeout_statuses,
                    }
                  : entry,
              )
            : [],
        },
      },
      {
        name: "http_get_closeout_batch_history_replay_audit",
        passed:
          batchHistoryReplayAuditResponse.status === 200 &&
          batchHistoryReplayAudit.object ===
            "billing_support_closeout_batch_history" &&
          isPlainRecord(batchHistoryReplayAudit.summary) &&
          Number(batchHistoryReplayAudit.summary.replayed_recorded_batches) >=
            1 &&
          Array.isArray(batchHistoryReplayAudit.entries) &&
          batchHistoryReplayAudit.entries.length >= 1 &&
          batchHistoryReplayAudit.entries.every(
            (entry) =>
              isPlainRecord(entry) &&
              entry.replay_audit_status === "replayed_recorded" &&
              Number(entry.replay_recorded_count) >= 1 &&
              Array.isArray(entry.replayed_source_receipt_ids) &&
              entry.replayed_source_receipt_ids.length >= 1,
          ),
        value: {
          content_type:
            batchHistoryReplayAuditResponse.headers.get("content-type"),
          entries: Array.isArray(batchHistoryReplayAudit.entries)
            ? batchHistoryReplayAudit.entries.map((entry) =>
                isPlainRecord(entry)
                  ? {
                      batch_id: entry.batch_id,
                      replay_audit_status: entry.replay_audit_status,
                      replay_recorded_count: entry.replay_recorded_count,
                      replayed_source_receipt_ids:
                        entry.replayed_source_receipt_ids,
                    }
                  : entry,
              )
            : [],
          status: batchHistoryReplayAuditResponse.status,
          summary: batchHistoryReplayAudit.summary,
        },
      },
      {
        name: "http_post_closeout_replay_handoff_receipt",
        passed:
          replayHandoffReceiptResponse.status === 200 &&
          isPlainRecord(replayHandoffReceipt) &&
          replayHandoffReceipt.object ===
            "billing_support_closeout_replay_handoff_receipt" &&
          replayHandoffReceipt.action === "apply_closeout_replay_handoff" &&
          replayHandoffReceipt.applied_status === "recorded" &&
          replayHandoffReceipt.closeout_decision === "close_ticket" &&
          replayHandoffReceipt.close_ticket_allowed === true &&
          replayHandoffReceipt.replay_audit_status === "replayed_recorded" &&
          isPlainRecord(replayHandoffReceipt.replay_handoff) &&
          Array.isArray(replayHandoffReceipt.durable_closeout_log_entries) &&
          replayHandoffReceipt.durable_closeout_log_entries.length > 0 &&
          Array.isArray(replayHandoffReceipt.source_child_receipt_ids) &&
          replayHandoffReceipt.source_child_receipt_ids.length > 0,
        value: {
          closeout_decision: isPlainRecord(replayHandoffReceipt)
            ? replayHandoffReceipt.closeout_decision
            : null,
          content_type:
            replayHandoffReceiptResponse.headers.get("content-type"),
          replay_audit_status: isPlainRecord(replayHandoffReceipt)
            ? replayHandoffReceipt.replay_audit_status
            : null,
          status: replayHandoffReceiptResponse.status,
        },
      },
      {
        name: "http_post_closeout_replay_handoff_hold_receipt",
        passed:
          holdReplayHandoffReceiptResponse.status === 200 &&
          isPlainRecord(replayHandoffHoldReceipt) &&
          replayHandoffHoldReceipt.object ===
            "billing_support_closeout_replay_handoff_receipt" &&
          replayHandoffHoldReceipt.action === "apply_closeout_replay_handoff" &&
          replayHandoffHoldReceipt.applied_status === "recorded" &&
          replayHandoffHoldReceipt.closeout_decision === "hold_ticket" &&
          replayHandoffHoldReceipt.close_ticket_allowed === false &&
          replayHandoffHoldReceipt.hold_required === true &&
          replayHandoffHoldReceipt.replay_audit_status ===
            "unresolved_blocked" &&
          replayHandoffHoldDurableEntryIds.length > 0,
        value: {
          closeout_decision: isPlainRecord(replayHandoffHoldReceipt)
            ? replayHandoffHoldReceipt.closeout_decision
            : null,
          durable_entry_ids: replayHandoffHoldDurableEntryIds,
          replay_audit_status: isPlainRecord(replayHandoffHoldReceipt)
            ? replayHandoffHoldReceipt.replay_audit_status
            : null,
          status: holdReplayHandoffReceiptResponse.status,
        },
      },
      {
        name: "http_get_closeout_replay_handoff_decision_filters",
        passed:
          replayHandoffCloseFilterResponse.status === 200 &&
          replayHandoffHoldFilterResponse.status === 200 &&
          isPlainRecord(replayHandoffCloseFilter) &&
          isPlainRecord(replayHandoffHoldFilter) &&
          isPlainRecord(replayHandoffCloseFilter.filters) &&
          replayHandoffCloseFilter.filters.replay_handoff_decision ===
            "close_ticket" &&
          isPlainRecord(replayHandoffHoldFilter.filters) &&
          replayHandoffHoldFilter.filters.replay_handoff_decision ===
            "hold_ticket" &&
          replayHandoffDurableEntryIds.some((id) =>
            replayHandoffCloseFilterEntries.some(
              (entry: unknown) =>
                isPlainRecord(entry) &&
                entry.id === id &&
                entry.replay_handoff_decision === "close_ticket" &&
                entry.replay_audit_status === "replayed_recorded" &&
                typeof entry.source_batch_id === "string" &&
                Array.isArray(entry.source_child_receipt_ids),
            ),
          ) &&
          replayHandoffHoldDurableEntryIds.some((id) =>
            replayHandoffHoldFilterEntries.some(
              (entry: unknown) =>
                isPlainRecord(entry) &&
                entry.id === id &&
                entry.replay_handoff_decision === "hold_ticket" &&
                entry.replay_audit_status === "unresolved_blocked" &&
                typeof entry.source_batch_id === "string" &&
                Array.isArray(entry.source_child_receipt_ids),
            ),
          ) &&
          isPlainRecord(replayHandoffCloseFilter.summary) &&
          Number(
            replayHandoffCloseFilter.summary
              .replay_handoff_close_ticket_entries,
          ) >= 1 &&
          isPlainRecord(replayHandoffHoldFilter.summary) &&
          Number(
            replayHandoffHoldFilter.summary.replay_handoff_hold_ticket_entries,
          ) >= 1,
        value: {
          close_filter_entries: replayHandoffCloseFilterEntries.length,
          close_summary: isPlainRecord(replayHandoffCloseFilter)
            ? replayHandoffCloseFilter.summary
            : null,
          hold_filter_entries: replayHandoffHoldFilterEntries.length,
          hold_summary: isPlainRecord(replayHandoffHoldFilter)
            ? replayHandoffHoldFilter.summary
            : null,
        },
      },
      {
        name: "http_get_closeout_replay_handoff_export_evidence",
        passed:
          replayHandoffHoldCsvResponse.status === 200 &&
          replayHandoffHoldCsvResponse.headers
            .get("content-type")
            ?.includes("text/csv") === true &&
          replayHandoffHoldCsv.includes("replay_handoff_decision") &&
          replayHandoffHoldCsv.includes("hold_ticket") &&
          replayHandoffHoldCsv.includes("source_batch_id") &&
          replayHandoffCloseMarkdownResponse.status === 200 &&
          replayHandoffCloseMarkdownResponse.headers
            .get("content-type")
            ?.includes("text/markdown") === true &&
          replayHandoffCloseMarkdown.includes(
            "replay_handoff_decision: close_ticket",
          ) &&
          replayHandoffCloseMarkdown.includes("source_child_receipt_ids"),
        value: {
          close_markdown_status: replayHandoffCloseMarkdownResponse.status,
          hold_csv_status: replayHandoffHoldCsvResponse.status,
        },
      },
      {
        name: "http_get_closeout_replay_handoff_durable_history",
        passed:
          replayHandoffDurableHistoryResponse.status === 200 &&
          replayHandoffDurableEntryIds.length > 0 &&
          isPlainRecord(replayHandoffDurableHistory) &&
          Array.isArray(replayHandoffDurableHistory.entries) &&
          replayHandoffDurableEntryIds.some((id) => {
            const entries = replayHandoffDurableHistory.entries;

            return (
              Array.isArray(entries) &&
              entries.some(
                (entry: unknown) => isPlainRecord(entry) && entry.id === id,
              )
            );
          }),
        value: {
          durable_entry_ids: replayHandoffDurableEntryIds,
          history_status: replayHandoffDurableHistoryResponse.status,
          history_entries:
            isPlainRecord(replayHandoffDurableHistory) &&
            Array.isArray(replayHandoffDurableHistory.entries)
              ? replayHandoffDurableHistory.entries.length
              : null,
        },
      },
      {
        name: "http_get_closeout_batch_history_exports",
        passed:
          batchHistoryMarkdownResponse.status === 200 &&
          batchHistoryMarkdownResponse.headers
            .get("content-type")
            ?.includes("text/markdown") === true &&
          batchHistoryMarkdown.includes(String(batchReceipt.id)) &&
          batchHistoryMarkdown.includes("replay_audit_status") &&
          batchHistoryCsvResponse.status === 200 &&
          batchHistoryCsvResponse.headers
            .get("content-type")
            ?.includes("text/csv") === true &&
          batchHistoryCsv.includes("batch_id") &&
          batchHistoryCsv.includes("replay_audit_status") &&
          batchHistoryCsv.includes(String(batchReceipt.id)),
        value: {
          csv_content_type: batchHistoryCsvResponse.headers.get("content-type"),
          csv_status: batchHistoryCsvResponse.status,
          markdown_content_type:
            batchHistoryMarkdownResponse.headers.get("content-type"),
          markdown_status: batchHistoryMarkdownResponse.status,
        },
      },
      {
        name: "http_get_support_ticket_manifest_closeout_replay_handoff",
        passed:
          supportTicketManifestResponse.status === 200 &&
          supportTicketManifest.object === "billing.support_ticket_manifest" &&
          Array.isArray(supportTicketManifest.queues) &&
          supportTicketManifest.queues.some(
            (queue) =>
              isPlainRecord(queue) &&
              isPlainRecord(queue.closeout_replay_handoff) &&
              queue.closeout_replay_handoff.object ===
                "billing.support_ticket_closeout_replay_handoff" &&
              typeof queue.closeout_replay_handoff.replayed_recorded_href ===
                "string" &&
              queue.closeout_replay_handoff.replayed_recorded_href.includes(
                "replay_audit_status=replayed_recorded",
              ) &&
              typeof queue.closeout_replay_handoff.unresolved_blocked_href ===
                "string" &&
              queue.closeout_replay_handoff.unresolved_blocked_href.includes(
                "replay_audit_status=unresolved_blocked",
              ),
          ),
        value: {
          content_type:
            supportTicketManifestResponse.headers.get("content-type"),
          status: supportTicketManifestResponse.status,
          queue_count: Array.isArray(supportTicketManifest.queues)
            ? supportTicketManifest.queues.length
            : 0,
        },
      },
      {
        name: "http_get_support_operator_ready_pack_closeout_replay_execution",
        passed:
          supportOperatorReadyPackResponse.status === 200 &&
          supportOperatorReadyPack.object ===
            "billing_support_operator_ready_pack" &&
          Array.isArray(supportOperatorReadyPack.execution_items) &&
          supportOperatorReadyPack.execution_items.some(
            (item) =>
              isPlainRecord(item) &&
              isPlainRecord(item.closeout_replay_execution) &&
              item.closeout_replay_execution.object ===
                "billing_support_operator_ready_pack_closeout_replay_execution" &&
              item.closeout_replay_execution.close_ready_status ===
                "replayed_recorded" &&
              Array.isArray(
                item.closeout_replay_execution.hold_required_statuses,
              ) &&
              item.closeout_replay_execution.hold_required_statuses.includes(
                "unresolved_blocked",
              ) &&
              typeof item.closeout_replay_execution.replayed_recorded_href ===
                "string",
          ),
        value: {
          content_type:
            supportOperatorReadyPackResponse.headers.get("content-type"),
          execution_items: Array.isArray(
            supportOperatorReadyPack.execution_items,
          )
            ? supportOperatorReadyPack.execution_items.length
            : 0,
          status: supportOperatorReadyPackResponse.status,
        },
      },
      {
        name: "http_get_support_ticket_exports_closeout_replay_handoff",
        passed:
          supportTicketDraftResponse.status === 200 &&
          Array.isArray(supportTicketDraft.evidence) &&
          supportTicketDraft.evidence.some(
            (entry) =>
              isPlainRecord(entry) &&
              isPlainRecord(entry.closeout_replay_handoff) &&
              entry.closeout_replay_handoff.object ===
                "billing.support_ticket_closeout_replay_handoff" &&
              Array.isArray(
                entry.closeout_replay_handoff.required_evidence_fields,
              ) &&
              entry.closeout_replay_handoff.required_evidence_fields.includes(
                "unresolved_blocked_receipt_ids",
              ) &&
              isPlainRecord(entry.closeout_replay_receipt_evidence) &&
              entry.closeout_replay_receipt_evidence.object ===
                "billing.support_ticket_closeout_replay_receipt_evidence" &&
              isPlainRecord(entry.closeout_replay_receipt_evidence.summary) &&
              Number(
                entry.closeout_replay_receipt_evidence.summary
                  .close_ticket_receipt_count,
              ) >= 1 &&
              Number(
                entry.closeout_replay_receipt_evidence.summary
                  .hold_ticket_receipt_count,
              ) >= 1 &&
              Array.isArray(
                entry.closeout_replay_receipt_evidence.support_ticket_sections,
              ) &&
              entry.closeout_replay_receipt_evidence.support_ticket_sections.some(
                (section) =>
                  isPlainRecord(section) &&
                  section.replay_handoff_decision === "close_ticket" &&
                  section.recommended_ticket_action ===
                    "attach_receipts_and_close_ticket",
              ) &&
              entry.closeout_replay_receipt_evidence.support_ticket_sections.some(
                (section) =>
                  isPlainRecord(section) &&
                  section.replay_handoff_decision === "hold_ticket" &&
                  section.recommended_ticket_action ===
                    "attach_receipts_and_hold_ticket",
              ),
          ) &&
          supportTicketMarkdownResponse.status === 200 &&
          supportTicketMarkdown.includes("closeout_replay_handoff") &&
          supportTicketMarkdown.includes("closeout_replay_receipt_evidence") &&
          supportTicketMarkdown.includes("close_ticket_receipts") &&
          supportTicketMarkdown.includes("hold_ticket_receipts") &&
          supportTicketMarkdown.includes("replayed_recorded") &&
          supportTicketCsvResponse.status === 200 &&
          supportTicketCsv.includes("closeout_replay_handoff") &&
          supportTicketCsv.includes("closeout_replay_receipt_evidence") &&
          supportTicketCsv.includes("close_ticket_receipts") &&
          supportTicketCsv.includes("hold_ticket_receipts") &&
          supportTicketCsv.includes("unresolved_blocked"),
        value: {
          csv_status: supportTicketCsvResponse.status,
          markdown_status: supportTicketMarkdownResponse.status,
          ticket_status: supportTicketDraftResponse.status,
        },
      },
      {
        name: "http_get_support_ticket_replay_action_pack",
        passed:
          supportTicketActionPackResponse.status === 200 &&
          supportTicketActionPack.object ===
            "billing.support_ticket_replay_receipt_action_pack" &&
          isPlainRecord(supportTicketActionPack.summary) &&
          Number(supportTicketActionPack.summary.close_ticket_actions) >= 1 &&
          Number(supportTicketActionPack.summary.hold_ticket_actions) >= 1 &&
          supportTicketActionItems.some(
            (item) =>
              isPlainRecord(item) &&
              item.replay_handoff_decision === "close_ticket" &&
              item.recommended_ticket_action ===
                "attach_receipts_and_close_ticket" &&
              isPlainRecord(item.ticket_action_request) &&
              isPlainRecord(item.ticket_action_request.body) &&
              item.ticket_action_request.body.action ===
                "record_support_ticket_replay_receipt_action" &&
              item.ticket_action_request.body.replay_handoff_decision ===
                "close_ticket",
          ) &&
          supportTicketActionItems.some(
            (item) =>
              isPlainRecord(item) &&
              item.replay_handoff_decision === "hold_ticket" &&
              item.recommended_ticket_action ===
                "attach_receipts_and_hold_ticket" &&
              isPlainRecord(item.ticket_action_request) &&
              isPlainRecord(item.ticket_action_request.body) &&
              item.ticket_action_request.body.replay_handoff_decision ===
                "hold_ticket",
          ) &&
          supportTicketActionPackMarkdownResponse.status === 200 &&
          supportTicketActionPackMarkdown.includes(
            "support-ticket replay receipt action pack",
          ) &&
          supportTicketActionPackMarkdown.includes(
            "record_support_ticket_replay_receipt_action",
          ) &&
          supportTicketActionPackCsvResponse.status === 200 &&
          supportTicketActionPackCsv.includes("replay_handoff_decision") &&
          supportTicketActionPackCsv.includes("request_body_json") &&
          supportTicketActionPackCsv.includes("persisted_applied_status"),
        value: {
          action_items: supportTicketActionItems.length,
          csv_status: supportTicketActionPackCsvResponse.status,
          json_status: supportTicketActionPackResponse.status,
          markdown_status: supportTicketActionPackMarkdownResponse.status,
        },
      },
      {
        name: "http_post_support_ticket_replay_action_receipts",
        passed:
          supportTicketReplayActionReceiptResponse.status === 200 &&
          isPlainRecord(supportTicketReplayActionReceipt) &&
          supportTicketReplayActionReceipt.object ===
            "billing_support_ticket_replay_receipt_action_receipt" &&
          supportTicketReplayActionReceipt.action ===
            "record_support_ticket_replay_receipt_action" &&
          supportTicketReplayActionReceipt.applied_status === "recorded" &&
          supportTicketReplayActionReceipt.replay_handoff_decision ===
            "close_ticket" &&
          supportTicketReplayActionReceipt.recommended_ticket_action ===
            "attach_receipts_and_close_ticket" &&
          supportTicketReplayActionDurableEntryIds.length > 0 &&
          supportTicketReplayActionHoldReceiptResponse.status === 200 &&
          isPlainRecord(supportTicketReplayActionHoldReceipt) &&
          supportTicketReplayActionHoldReceipt.object ===
            "billing_support_ticket_replay_receipt_action_receipt" &&
          supportTicketReplayActionHoldReceipt.applied_status === "recorded" &&
          supportTicketReplayActionHoldReceipt.replay_handoff_decision ===
            "hold_ticket" &&
          supportTicketReplayActionHoldReceipt.recommended_ticket_action ===
            "attach_receipts_and_hold_ticket" &&
          supportTicketReplayActionHoldDurableEntryIds.length > 0,
        value: {
          close_durable_entry_ids: supportTicketReplayActionDurableEntryIds,
          close_status: supportTicketReplayActionReceiptResponse.status,
          hold_durable_entry_ids: supportTicketReplayActionHoldDurableEntryIds,
          hold_status: supportTicketReplayActionHoldReceiptResponse.status,
        },
      },
      {
        name: "http_get_support_ticket_replay_action_pack_persisted_status",
        passed:
          supportTicketActionPackAfterReceiptsResponse.status === 200 &&
          isPlainRecord(supportTicketActionPackAfterReceipts) &&
          isPlainRecord(supportTicketActionPackAfterReceipts.summary) &&
          Number(
            supportTicketActionPackAfterReceipts.summary
              .persisted_recorded_actions,
          ) >= 2 &&
          Number(
            supportTicketActionPackAfterReceipts.summary
              .durable_receipt_entries,
          ) >=
            supportTicketReplayActionDurableEntryIds.length +
              supportTicketReplayActionHoldDurableEntryIds.length &&
          supportTicketActionItemsAfterReceipts.some(
            (item) =>
              isPlainRecord(item) &&
              item.replay_handoff_decision === "close_ticket" &&
              isPlainRecord(item.persisted_receipt_status) &&
              item.persisted_receipt_status.latest_applied_status ===
                "recorded" &&
              Number(item.persisted_receipt_status.durable_entry_count) > 0,
          ) &&
          supportTicketActionItemsAfterReceipts.some(
            (item) =>
              isPlainRecord(item) &&
              item.replay_handoff_decision === "hold_ticket" &&
              isPlainRecord(item.persisted_receipt_status) &&
              item.persisted_receipt_status.latest_applied_status ===
                "recorded" &&
              Number(item.persisted_receipt_status.durable_entry_count) > 0,
          ),
        value: {
          json_status: supportTicketActionPackAfterReceiptsResponse.status,
          persisted_recorded_actions: isPlainRecord(
            supportTicketActionPackAfterReceipts,
          )
            ? Number(
                isPlainRecord(supportTicketActionPackAfterReceipts.summary)
                  ? supportTicketActionPackAfterReceipts.summary
                      .persisted_recorded_actions
                  : 0,
              )
            : 0,
        },
      },
      {
        name: "http_get_support_ticket_final_handoff",
        passed:
          supportTicketFinalHandoffResponse.status === 200 &&
          isPlainRecord(supportTicketFinalHandoff) &&
          supportTicketFinalHandoff.object ===
            "billing.support_ticket_final_handoff" &&
          isPlainRecord(supportTicketFinalHandoff.summary) &&
          Number(supportTicketFinalHandoff.summary.close_ready_items) >= 1 &&
          Number(supportTicketFinalHandoff.summary.hold_required_items) >= 1 &&
          Array.isArray(supportTicketFinalHandoff.close_ready_handoffs) &&
          supportTicketFinalHandoff.close_ready_handoffs.some(
            (item: unknown) =>
              isPlainRecord(item) &&
              item.replay_handoff_decision === "close_ticket" &&
              item.final_ticket_decision === "close_ticket" &&
              item.persisted_status === "recorded" &&
              isPlainRecord(item.ticket_state_apply_request) &&
              isPlainRecord(item.ticket_state_apply_request.body) &&
              item.ticket_state_apply_request.body.action ===
                "apply_support_ticket_final_handoff" &&
              isPlainRecord(item.final_handoff) &&
              item.final_handoff.ticket_action === "close_ticket",
          ) &&
          Array.isArray(supportTicketFinalHandoff.hold_required_handoffs) &&
          supportTicketFinalHandoff.hold_required_handoffs.some(
            (item: unknown) =>
              isPlainRecord(item) &&
              item.replay_handoff_decision === "hold_ticket" &&
              item.final_ticket_decision === "hold_ticket" &&
              item.persisted_status === "recorded" &&
              isPlainRecord(item.ticket_state_apply_request) &&
              isPlainRecord(item.ticket_state_apply_request.body) &&
              item.ticket_state_apply_request.body.action ===
                "apply_support_ticket_final_handoff" &&
              isPlainRecord(item.final_handoff) &&
              item.final_handoff.ticket_action === "hold_ticket",
          ) &&
          Array.isArray(supportTicketFinalHandoff.blocked_repair_prefills) &&
          supportTicketFinalHandoffMarkdownResponse.status === 200 &&
          supportTicketFinalHandoffMarkdown.includes(
            "Support Ticket Final Handoff",
          ) &&
          supportTicketFinalHandoffMarkdown.includes(
            "repair_prefill_request",
          ) &&
          supportTicketFinalHandoffMarkdown.includes(
            "ticket_state_apply_request",
          ) &&
          supportTicketFinalHandoffCsvResponse.status === 200 &&
          supportTicketFinalHandoffCsv.includes("final_ticket_decision") &&
          supportTicketFinalHandoffCsv.includes("repair_request_body_json") &&
          supportTicketFinalHandoffCsv.includes(
            "ticket_state_apply_request_body_json",
          ),
        value: {
          csv_status: supportTicketFinalHandoffCsvResponse.status,
          json_status: supportTicketFinalHandoffResponse.status,
          markdown_status: supportTicketFinalHandoffMarkdownResponse.status,
          summary: isPlainRecord(supportTicketFinalHandoff)
            ? supportTicketFinalHandoff.summary
            : null,
        },
      },
      {
        name: "http_post_support_ticket_final_handoff_apply_receipts",
        passed:
          supportTicketFinalHandoffCloseReceiptResponse.status === 200 &&
          supportTicketFinalHandoffCloseReceiptResponse.headers
            .get("content-type")
            ?.includes("support-ticket-final-handoff-receipt+json") === true &&
          isPlainRecord(supportTicketFinalHandoffCloseReceipt) &&
          supportTicketFinalHandoffCloseReceipt.object ===
            "billing_support_ticket_final_handoff_apply_receipt" &&
          supportTicketFinalHandoffCloseReceipt.action ===
            "apply_support_ticket_final_handoff" &&
          supportTicketFinalHandoffCloseReceipt.applied_status === "recorded" &&
          supportTicketFinalHandoffCloseReceipt.final_ticket_decision ===
            "close_ticket" &&
          supportTicketFinalHandoffCloseReceipt.ticket_state === "closed" &&
          supportTicketFinalHandoffCloseDurableEntryIds.length > 0 &&
          supportTicketFinalHandoffHoldReceiptResponse.status === 200 &&
          supportTicketFinalHandoffHoldReceiptResponse.headers
            .get("content-type")
            ?.includes("support-ticket-final-handoff-receipt+json") === true &&
          isPlainRecord(supportTicketFinalHandoffHoldReceipt) &&
          supportTicketFinalHandoffHoldReceipt.object ===
            "billing_support_ticket_final_handoff_apply_receipt" &&
          supportTicketFinalHandoffHoldReceipt.action ===
            "apply_support_ticket_final_handoff" &&
          supportTicketFinalHandoffHoldReceipt.applied_status === "recorded" &&
          supportTicketFinalHandoffHoldReceipt.final_ticket_decision ===
            "hold_ticket" &&
          supportTicketFinalHandoffHoldReceipt.ticket_state === "held_open" &&
          supportTicketFinalHandoffHoldDurableEntryIds.length > 0,
        value: {
          close_content_type:
            supportTicketFinalHandoffCloseReceiptResponse.headers.get(
              "content-type",
            ),
          close_durable_entries:
            supportTicketFinalHandoffCloseDurableEntryIds.length,
          close_status: supportTicketFinalHandoffCloseReceiptResponse.status,
          hold_content_type:
            supportTicketFinalHandoffHoldReceiptResponse.headers.get(
              "content-type",
            ),
          hold_durable_entries:
            supportTicketFinalHandoffHoldDurableEntryIds.length,
          hold_status: supportTicketFinalHandoffHoldReceiptResponse.status,
        },
      },
      {
        name: "http_get_support_ticket_final_handoff_ticket_state_filters",
        passed:
          finalTicketClosedFilterResponse.status === 200 &&
          isPlainRecord(finalTicketClosedFilter) &&
          isPlainRecord(finalTicketClosedFilter.filters) &&
          finalTicketClosedFilter.filters.final_ticket_state === "closed" &&
          isPlainRecord(finalTicketClosedFilter.summary) &&
          Number(finalTicketClosedFilter.summary.final_ticket_closed_entries) >
            0 &&
          supportTicketFinalHandoffCloseDurableEntryIds.some((id) =>
            finalTicketClosedFilterEntries.some(
              (entry: unknown) =>
                isPlainRecord(entry) &&
                entry.id === id &&
                entry.final_ticket_state === "closed" &&
                isPlainRecord(entry.request) &&
                entry.request.action === "apply_support_ticket_final_handoff",
            ),
          ) &&
          finalTicketHeldOpenFilterResponse.status === 200 &&
          isPlainRecord(finalTicketHeldOpenFilter) &&
          isPlainRecord(finalTicketHeldOpenFilter.filters) &&
          finalTicketHeldOpenFilter.filters.final_ticket_state ===
            "held_open" &&
          isPlainRecord(finalTicketHeldOpenFilter.summary) &&
          Number(
            finalTicketHeldOpenFilter.summary.final_ticket_held_open_entries,
          ) > 0 &&
          supportTicketFinalHandoffHoldDurableEntryIds.some((id) =>
            finalTicketHeldOpenFilterEntries.some(
              (entry: unknown) =>
                isPlainRecord(entry) &&
                entry.id === id &&
                entry.final_ticket_state === "held_open" &&
                isPlainRecord(entry.request) &&
                entry.request.action === "apply_support_ticket_final_handoff",
            ),
          ),
        value: {
          closed_filter_status: finalTicketClosedFilterResponse.status,
          closed_match_count: finalTicketClosedFilterEntries.length,
          held_open_filter_status: finalTicketHeldOpenFilterResponse.status,
          held_open_match_count: finalTicketHeldOpenFilterEntries.length,
        },
      },
      {
        name: "http_get_support_ticket_final_handoff_ticket_state_exports",
        passed:
          finalTicketClosedCsvResponse.status === 200 &&
          finalTicketClosedCsvResponse.headers
            .get("content-type")
            ?.includes("text/csv") === true &&
          finalTicketClosedCsv.includes("final_handoff_receipt_id") &&
          finalTicketClosedCsv.includes("final_ticket_decision") &&
          finalTicketClosedCsv.includes("final_ticket_state") &&
          finalTicketClosedCsv.includes("closed") &&
          finalTicketHeldOpenMarkdownResponse.status === 200 &&
          finalTicketHeldOpenMarkdownResponse.headers
            .get("content-type")
            ?.includes("text/markdown") === true &&
          finalTicketHeldOpenMarkdown.includes(
            "final_ticket_decision: hold_ticket",
          ) &&
          finalTicketHeldOpenMarkdown.includes(
            "source_closeout_log_entry_ids:",
          ) &&
          finalTicketHeldOpenMarkdown.includes("final_ticket_state: held_open"),
        value: {
          closed_csv_status: finalTicketClosedCsvResponse.status,
          held_open_markdown_status: finalTicketHeldOpenMarkdownResponse.status,
        },
      },
      {
        name: "http_get_support_ticket_final_handoff_apply_receipt_audit_filters",
        passed:
          finalHandoffCloseReceiptFilterResponse.status === 200 &&
          isPlainRecord(finalHandoffCloseReceiptFilter) &&
          isPlainRecord(finalHandoffCloseReceiptFilter.filters) &&
          finalHandoffCloseReceiptFilter.filters.final_handoff_receipt_id ===
            supportTicketFinalHandoffCloseReceipt.id &&
          finalHandoffCloseReceiptFilter.filters.final_ticket_decision ===
            "close_ticket" &&
          isPlainRecord(finalHandoffCloseReceiptFilter.summary) &&
          Number(
            finalHandoffCloseReceiptFilter.summary
              .unique_final_handoff_receipts,
          ) === 1 &&
          supportTicketFinalHandoffCloseDurableEntryIds.some((id) =>
            finalHandoffCloseReceiptFilterEntries.some(
              (entry: unknown) =>
                isPlainRecord(entry) &&
                entry.id === id &&
                entry.final_handoff_receipt_id ===
                  supportTicketFinalHandoffCloseReceipt.id &&
                entry.final_ticket_decision === "close_ticket" &&
                Array.isArray(entry.source_closeout_log_entry_ids) &&
                typeof entry.closeout_receipt_href === "string" &&
                entry.closeout_receipt_href.includes(
                  "final_handoff_receipt_id=",
                ) &&
                isPlainRecord(entry.request) &&
                entry.request.action === "apply_support_ticket_final_handoff",
            ),
          ) &&
          finalHandoffHoldReceiptFilterResponse.status === 200 &&
          isPlainRecord(finalHandoffHoldReceiptFilter) &&
          isPlainRecord(finalHandoffHoldReceiptFilter.filters) &&
          finalHandoffHoldReceiptFilter.filters.final_handoff_receipt_id ===
            supportTicketFinalHandoffHoldReceipt.id &&
          finalHandoffHoldReceiptFilter.filters.final_ticket_decision ===
            "hold_ticket" &&
          supportTicketFinalHandoffHoldDurableEntryIds.some((id) =>
            finalHandoffHoldReceiptFilterEntries.some(
              (entry: unknown) =>
                isPlainRecord(entry) &&
                entry.id === id &&
                entry.final_handoff_receipt_id ===
                  supportTicketFinalHandoffHoldReceipt.id &&
                entry.final_ticket_decision === "hold_ticket" &&
                Array.isArray(entry.source_closeout_log_entry_ids),
            ),
          ),
        value: {
          close_filter_status: finalHandoffCloseReceiptFilterResponse.status,
          close_match_count: finalHandoffCloseReceiptFilterEntries.length,
          hold_filter_status: finalHandoffHoldReceiptFilterResponse.status,
          hold_match_count: finalHandoffHoldReceiptFilterEntries.length,
        },
      },
      {
        name: "http_get_support_ticket_final_timeline_exports",
        passed:
          supportTicketFinalTimelineResponse.status === 200 &&
          supportPage.has_support_ticket_final_timeline_drilldown_links ===
            true &&
          isPlainRecord(supportTicketFinalTimeline) &&
          supportTicketFinalTimeline.object ===
            "billing.support_ticket_final_timeline" &&
          isPlainRecord(supportTicketFinalTimeline.drilldown_views) &&
          Array.isArray(
            supportTicketFinalTimeline.drilldown_views.receipt_hrefs,
          ) &&
          isPlainRecord(supportTicketFinalTimelineCloseReceiptDrilldown) &&
          Number(supportTicketFinalTimelineCloseReceiptDrilldown.event_count) >
            0 &&
          typeof supportTicketFinalTimelineCloseReceiptDrilldown.markdown_href ===
            "string" &&
          supportTicketFinalTimelineCloseReceiptDrilldown.markdown_href.includes(
            "format=support-ticket-final-timeline-markdown",
          ) &&
          typeof supportTicketFinalTimelineCloseReceiptDrilldown.csv_href ===
            "string" &&
          supportTicketFinalTimelineCloseReceiptDrilldown.csv_href.includes(
            "format=support-ticket-final-timeline-csv",
          ) &&
          typeof supportTicketFinalTimelineCloseReceiptDrilldown.attachment_pack_href ===
            "string" &&
          supportTicketFinalTimelineCloseReceiptDrilldown.attachment_pack_href.includes(
            "format=support-ticket-final-timeline-attachment-pack",
          ) &&
          typeof supportTicketFinalTimelineCloseReceiptDrilldown.attachment_pack_markdown_href ===
            "string" &&
          supportTicketFinalTimelineCloseReceiptDrilldown.attachment_pack_markdown_href.includes(
            "format=support-ticket-final-timeline-attachment-pack-markdown",
          ) &&
          typeof supportTicketFinalTimelineCloseReceiptDrilldown.attachment_pack_csv_href ===
            "string" &&
          supportTicketFinalTimelineCloseReceiptDrilldown.attachment_pack_csv_href.includes(
            "format=support-ticket-final-timeline-attachment-pack-csv",
          ) &&
          isPlainRecord(supportTicketFinalTimeline.summary) &&
          Number(supportTicketFinalTimeline.summary.final_apply_events) >= 2 &&
          Number(
            supportTicketFinalTimeline.summary.unique_final_handoff_receipts,
          ) >= 2 &&
          supportTicketFinalTimelineEvents.some(
            (event: unknown) =>
              isPlainRecord(event) &&
              event.final_handoff_receipt_id ===
                supportTicketFinalHandoffCloseReceipt.id &&
              event.final_ticket_decision === "close_ticket" &&
              event.final_ticket_state === "closed" &&
              Array.isArray(event.source_closeout_log_entry_ids),
          ) &&
          supportTicketFinalTimelineEvents.some(
            (event: unknown) =>
              isPlainRecord(event) &&
              event.final_handoff_receipt_id ===
                supportTicketFinalHandoffHoldReceipt.id &&
              event.final_ticket_decision === "hold_ticket" &&
              event.final_ticket_state === "held_open",
          ) &&
          supportTicketFinalTimelineMarkdownResponse.status === 200 &&
          supportTicketFinalTimelineMarkdown.includes("Final Timeline") &&
          supportTicketFinalTimelineMarkdown.includes(
            "final_handoff_receipt_id",
          ) &&
          supportTicketFinalTimelineCsvResponse.status === 200 &&
          supportTicketFinalTimelineCsv.includes("phase") &&
          supportTicketFinalTimelineCsv.includes("final_ticket_state"),
        value: {
          csv_status: supportTicketFinalTimelineCsvResponse.status,
          drilldown_receipts:
            isPlainRecord(supportTicketFinalTimeline.drilldown_views) &&
            Array.isArray(
              supportTicketFinalTimeline.drilldown_views.receipt_hrefs,
            )
              ? supportTicketFinalTimeline.drilldown_views.receipt_hrefs.length
              : 0,
          close_receipt_event_count: isPlainRecord(
            supportTicketFinalTimelineCloseReceiptDrilldown,
          )
            ? supportTicketFinalTimelineCloseReceiptDrilldown.event_count
            : 0,
          events: supportTicketFinalTimelineEvents.length,
          json_status: supportTicketFinalTimelineResponse.status,
          markdown_status: supportTicketFinalTimelineMarkdownResponse.status,
        },
      },
      {
        name: "http_get_support_ticket_final_timeline_attachment_pack",
        passed:
          supportTicketFinalTimelineAttachmentPackResponse.status === 200 &&
          supportPage.has_support_ticket_final_timeline_attachment_pack_links ===
            true &&
          supportPage.has_support_ticket_final_timeline_attachment_coverage_request ===
            true &&
          supportPage.has_support_ticket_final_timeline_attachment_coverage_submit ===
            true &&
          supportTicketFinalTimelineAttachmentPackResponse.headers
            .get("content-type")
            ?.includes("support-ticket-final-timeline-attachment-pack+json") ===
            true &&
          isPlainRecord(supportTicketFinalTimelineAttachmentPack) &&
          supportTicketFinalTimelineAttachmentPack.object ===
            "billing.support_ticket_final_timeline_attachment_pack" &&
          isPlainRecord(supportTicketFinalTimelineAttachmentPack.summary) &&
          supportTicketFinalTimelineAttachmentPack.summary
            .final_handoff_receipt_id ===
            supportTicketFinalHandoffCloseReceipt.id &&
          Number(
            supportTicketFinalTimelineAttachmentPack.summary.attachment_count,
          ) >= 3 &&
          Array.isArray(supportTicketFinalTimelineAttachmentPack.attachments) &&
          supportTicketFinalTimelineAttachmentPack.attachments.some(
            (attachment: unknown) =>
              isPlainRecord(attachment) &&
              attachment.media_type ===
                "application/vnd.ai-gateway.support-ticket-final-timeline+json" &&
              attachment.required_for_closeout === true,
          ) &&
          Array.isArray(
            supportTicketFinalTimelineAttachmentPack.timeline_events,
          ) &&
          supportTicketFinalTimelineAttachmentPack.timeline_events.some(
            (event: unknown) =>
              isPlainRecord(event) &&
              event.final_handoff_receipt_id ===
                supportTicketFinalHandoffCloseReceipt.id,
          ) &&
          isPlainRecord(
            supportTicketFinalTimelineAttachmentPack.coverage_verification_request,
          ) &&
          isPlainRecord(
            supportTicketFinalTimelineAttachmentPack
              .coverage_verification_request.body,
          ) &&
          supportTicketFinalTimelineAttachmentPack.coverage_verification_request
            .body.action === "record_final_timeline_attachment_coverage" &&
          supportTicketFinalTimelineAttachmentPackMarkdownResponse.status ===
            200 &&
          supportTicketFinalTimelineAttachmentPackMarkdown.includes(
            "Attachment Pack",
          ) &&
          supportTicketFinalTimelineAttachmentPackCsvResponse.status === 200 &&
          supportTicketFinalTimelineAttachmentPackCsv.includes(
            "attachment_media_type",
          ),
        value: {
          attachment_count: isPlainRecord(
            supportTicketFinalTimelineAttachmentPack.summary,
          )
            ? supportTicketFinalTimelineAttachmentPack.summary.attachment_count
            : 0,
          csv_status:
            supportTicketFinalTimelineAttachmentPackCsvResponse.status,
          json_status: supportTicketFinalTimelineAttachmentPackResponse.status,
          markdown_status:
            supportTicketFinalTimelineAttachmentPackMarkdownResponse.status,
        },
      },
      {
        name: "http_post_support_ticket_final_timeline_attachment_coverage",
        passed:
          supportTicketFinalTimelineAttachmentCoverageResponse.status === 200 &&
          supportTicketFinalTimelineAttachmentCoverageResponse.headers
            .get("content-type")
            ?.includes(
              "support-ticket-final-timeline-attachment-coverage-receipt+json",
            ) === true &&
          isPlainRecord(supportTicketFinalTimelineAttachmentCoverageReceipt) &&
          supportTicketFinalTimelineAttachmentCoverageReceipt.object ===
            "billing_support_ticket_final_timeline_attachment_coverage_receipt" &&
          supportTicketFinalTimelineAttachmentCoverageReceipt.applied_status ===
            "recorded" &&
          Array.isArray(
            supportTicketFinalTimelineAttachmentCoverageReceipt.missing_attachment_hrefs,
          ) &&
          supportTicketFinalTimelineAttachmentCoverageReceipt
            .missing_attachment_hrefs.length === 0 &&
          Array.isArray(
            supportTicketFinalTimelineAttachmentCoverageReceipt.durable_closeout_log_entries,
          ) &&
          supportTicketFinalTimelineAttachmentCoverageReceipt
            .durable_closeout_log_entries.length > 0,
        value: {
          applied_status: isPlainRecord(
            supportTicketFinalTimelineAttachmentCoverageReceipt,
          )
            ? supportTicketFinalTimelineAttachmentCoverageReceipt.applied_status
            : null,
          content_type:
            supportTicketFinalTimelineAttachmentCoverageResponse.headers.get(
              "content-type",
            ),
          status: supportTicketFinalTimelineAttachmentCoverageResponse.status,
        },
      },
      {
        name: "http_post_support_ticket_final_timeline_hold_attachment_coverage",
        passed:
          supportTicketFinalTimelineHoldAttachmentCoverageResponse.status ===
            200 &&
          supportTicketFinalTimelineHoldAttachmentCoverageResponse.headers
            .get("content-type")
            ?.includes(
              "support-ticket-final-timeline-attachment-coverage-receipt+json",
            ) === true &&
          isPlainRecord(
            supportTicketFinalTimelineHoldAttachmentCoverageReceipt,
          ) &&
          supportTicketFinalTimelineHoldAttachmentCoverageReceipt.object ===
            "billing_support_ticket_final_timeline_attachment_coverage_receipt" &&
          supportTicketFinalTimelineHoldAttachmentCoverageReceipt.applied_status ===
            "recorded" &&
          Array.isArray(
            supportTicketFinalTimelineHoldAttachmentCoverageReceipt.missing_attachment_hrefs,
          ) &&
          supportTicketFinalTimelineHoldAttachmentCoverageReceipt
            .missing_attachment_hrefs.length === 0 &&
          Array.isArray(
            supportTicketFinalTimelineHoldAttachmentCoverageReceipt.durable_closeout_log_entries,
          ) &&
          supportTicketFinalTimelineHoldAttachmentCoverageReceipt
            .durable_closeout_log_entries.length > 0,
        value: {
          applied_status: isPlainRecord(
            supportTicketFinalTimelineHoldAttachmentCoverageReceipt,
          )
            ? supportTicketFinalTimelineHoldAttachmentCoverageReceipt.applied_status
            : null,
          content_type:
            supportTicketFinalTimelineHoldAttachmentCoverageResponse.headers.get(
              "content-type",
            ),
          status:
            supportTicketFinalTimelineHoldAttachmentCoverageResponse.status,
        },
      },
      {
        name: "http_get_support_ticket_final_audit_pack",
        passed:
          supportTicketFinalAuditPackResponse.status === 200 &&
          supportTicketFinalAuditPackResponse.headers
            .get("content-type")
            ?.includes("support-ticket-final-audit-pack+json") === true &&
          isPlainRecord(supportTicketFinalAuditPack) &&
          supportTicketFinalAuditPack.object ===
            "billing.support_ticket_final_audit_pack" &&
          isPlainRecord(supportTicketFinalAuditPack.summary) &&
          Number(supportTicketFinalAuditPack.summary.total_receipts) >= 2 &&
          Number(supportTicketFinalAuditPack.summary.close_ready_receipts) >=
            1 &&
          Number(supportTicketFinalAuditPack.summary.held_open_receipts) >= 1 &&
          Number(
            supportTicketFinalAuditPack.summary.verified_coverage_receipts,
          ) >= 1 &&
          isPlainRecord(supportTicketFinalAuditPack.entrypoints) &&
          isPlainRecord(supportTicketFinalAuditPack.ticket_closure_gate) &&
          supportTicketFinalAuditPack.ticket_closure_gate.object ===
            "billing.support_ticket_final_audit_ticket_closure_gate" &&
          ["coverage_required", "hold_open"].includes(
            String(supportTicketFinalAuditPack.ticket_closure_gate.gate_status),
          ) &&
          supportTicketFinalAuditPack.ticket_closure_gate.close_allowed ===
            false &&
          (supportTicketFinalAuditPack.ticket_closure_gate.hold_required ===
            true ||
            supportTicketFinalAuditPack.ticket_closure_gate.coverage_required ===
              true) &&
          Array.isArray(
            supportTicketFinalAuditPack.ticket_closure_gate.failed_conditions,
          ) &&
          supportTicketFinalAuditPack.ticket_closure_gate.failed_conditions.includes(
            "held_open_receipts_present",
          ) &&
          isPlainRecord(
            supportTicketFinalAuditPack.ticket_closure_gate_apply_request,
          ) &&
          supportTicketFinalAuditPack.ticket_closure_gate_apply_request
            .object ===
            "billing.support_ticket_final_audit_gate_apply_request" &&
          ["blocked", "recorded"].includes(
            String(
              supportTicketFinalAuditPack.ticket_closure_gate_apply_request
                .expected_receipt_status,
            ),
          ) &&
          isPlainRecord(
            supportTicketFinalAuditPack.ticket_closure_gate_apply_request.body,
          ) &&
          supportTicketFinalAuditPack.ticket_closure_gate_apply_request.body
            .action === "apply_support_ticket_final_audit_gate" &&
          typeof supportTicketFinalAuditPack.entrypoints
            .support_ticket_final_audit_pack_markdown_href === "string" &&
          typeof supportTicketFinalAuditPack.entrypoints
            .support_ticket_final_audit_pack_csv_href === "string" &&
          isPlainRecord(supportTicketFinalAuditCloseItem) &&
          supportTicketFinalAuditCloseItem.final_ticket_state === "closed" &&
          supportTicketFinalAuditCloseItem.coverage_status === "verified" &&
          supportTicketFinalAuditCloseItem.closeout_ready === true &&
          supportTicketFinalAuditCloseItem.operator_decision ===
            "attach_coverage_and_close_ticket" &&
          Array.isArray(
            supportTicketFinalAuditCloseItem.coverage_receipt_hrefs,
          ) &&
          supportTicketFinalAuditCloseItem.coverage_receipt_hrefs.length >= 1 &&
          isPlainRecord(supportTicketFinalAuditCloseItem.timeline_hrefs) &&
          String(supportTicketFinalAuditCloseItem.timeline_hrefs.json).includes(
            "format=support-ticket-final-timeline",
          ) &&
          isPlainRecord(
            supportTicketFinalAuditCloseItem.attachment_pack_hrefs,
          ) &&
          String(
            supportTicketFinalAuditCloseItem.attachment_pack_hrefs.json,
          ).includes("format=support-ticket-final-timeline-attachment-pack") &&
          isPlainRecord(supportTicketFinalAuditHoldItem) &&
          supportTicketFinalAuditHoldItem.final_ticket_state === "held_open" &&
          supportTicketFinalAuditHoldItem.operator_decision ===
            "attach_hold_evidence" &&
          supportTicketFinalAuditHoldItem.coverage_status === "verified" &&
          supportTicketFinalAuditPackMarkdownResponse.status === 200 &&
          supportTicketFinalAuditPackMarkdown.includes(
            "Support Ticket Final Audit Pack",
          ) &&
          supportTicketFinalAuditPackMarkdown.includes("coverage_status") &&
          supportTicketFinalAuditPackMarkdown.includes("operator_decision") &&
          supportTicketFinalAuditPackCsvResponse.status === 200 &&
          supportTicketFinalAuditPackCsv.includes("coverage_status") &&
          supportTicketFinalAuditPackCsv.includes("closeout_ready") &&
          supportTicketFinalAuditPackCsv.includes("operator_decision"),
        value: {
          close_item: isPlainRecord(supportTicketFinalAuditCloseItem)
            ? {
                closeout_ready: supportTicketFinalAuditCloseItem.closeout_ready,
                coverage_status:
                  supportTicketFinalAuditCloseItem.coverage_status,
                final_ticket_state:
                  supportTicketFinalAuditCloseItem.final_ticket_state,
                operator_decision:
                  supportTicketFinalAuditCloseItem.operator_decision,
              }
            : null,
          csv_status: supportTicketFinalAuditPackCsvResponse.status,
          hold_item: isPlainRecord(supportTicketFinalAuditHoldItem)
            ? {
                closeout_ready: supportTicketFinalAuditHoldItem.closeout_ready,
                coverage_status:
                  supportTicketFinalAuditHoldItem.coverage_status,
                final_ticket_state:
                  supportTicketFinalAuditHoldItem.final_ticket_state,
                operator_decision:
                  supportTicketFinalAuditHoldItem.operator_decision,
              }
            : null,
          json_status: supportTicketFinalAuditPackResponse.status,
          markdown_status: supportTicketFinalAuditPackMarkdownResponse.status,
          summary: isPlainRecord(supportTicketFinalAuditPack)
            ? supportTicketFinalAuditPack.summary
            : null,
          ticket_closure_gate: isPlainRecord(supportTicketFinalAuditPack)
            ? supportTicketFinalAuditPack.ticket_closure_gate
            : null,
        },
      },
      {
        name: "http_post_support_ticket_final_audit_gate_apply",
        passed:
          [200, 409].includes(supportTicketFinalAuditGateApplyResponse.status) &&
          isPlainRecord(supportTicketFinalAuditGateApplyReceipt) &&
          supportTicketFinalAuditGateApplyReceipt.object ===
            "billing_support_ticket_final_audit_gate_receipt" &&
          supportTicketFinalAuditGateApplyReceipt.action ===
            "apply_support_ticket_final_audit_gate" &&
          ["blocked", "recorded"].includes(
            String(supportTicketFinalAuditGateApplyReceipt.applied_status),
          ) &&
          ["coverage_required", "hold_open"].includes(
            String(supportTicketFinalAuditGateApplyReceipt.gate_status),
          ) &&
          isPlainRecord(
            supportTicketFinalAuditGateApplyReceipt.external_ticket_action_packet,
          ),
        value: {
          action: isPlainRecord(supportTicketFinalAuditGateApplyReceipt)
            ? supportTicketFinalAuditGateApplyReceipt.action
            : null,
          applied_status: isPlainRecord(supportTicketFinalAuditGateApplyReceipt)
            ? supportTicketFinalAuditGateApplyReceipt.applied_status
            : null,
          gate_status: isPlainRecord(supportTicketFinalAuditGateApplyReceipt)
            ? supportTicketFinalAuditGateApplyReceipt.gate_status
            : null,
          status: supportTicketFinalAuditGateApplyResponse.status,
        },
      },
      {
        name: "http_get_support_ticket_final_timeline_drilldown_filters",
        passed:
          supportTicketFinalTimelineClosedResponse.status === 200 &&
          isPlainRecord(supportTicketFinalTimelineClosed) &&
          isPlainRecord(supportTicketFinalTimelineClosed.filters) &&
          supportTicketFinalTimelineClosed.filters.final_ticket_state ===
            "closed" &&
          supportTicketFinalTimelineClosedEvents.some(
            (event: unknown) =>
              isPlainRecord(event) &&
              event.final_ticket_state === "closed" &&
              event.final_ticket_decision === "close_ticket",
          ) &&
          supportTicketFinalTimelineHeldOpenResponse.status === 200 &&
          isPlainRecord(supportTicketFinalTimelineHeldOpen) &&
          isPlainRecord(supportTicketFinalTimelineHeldOpen.filters) &&
          supportTicketFinalTimelineHeldOpen.filters.final_ticket_state ===
            "held_open" &&
          supportTicketFinalTimelineHeldOpenEvents.some(
            (event: unknown) =>
              isPlainRecord(event) &&
              event.final_ticket_state === "held_open" &&
              event.final_ticket_decision === "hold_ticket",
          ) &&
          supportTicketFinalTimelineReceiptResponse.status === 200 &&
          isPlainRecord(supportTicketFinalTimelineReceipt) &&
          isPlainRecord(supportTicketFinalTimelineReceipt.filters) &&
          supportTicketFinalTimelineReceipt.filters.final_handoff_receipt_id ===
            supportTicketFinalHandoffCloseReceipt.id &&
          supportTicketFinalTimelineReceiptEvents.length > 0 &&
          supportTicketFinalTimelineReceiptEvents.every(
            (event: unknown) =>
              isPlainRecord(event) &&
              event.final_handoff_receipt_id ===
                supportTicketFinalHandoffCloseReceipt.id,
          ) &&
          supportTicketFinalTimelineBlockedResponse.status === 200 &&
          isPlainRecord(supportTicketFinalTimelineBlocked) &&
          isPlainRecord(supportTicketFinalTimelineBlocked.filters) &&
          supportTicketFinalTimelineBlocked.filters.applied_status ===
            "blocked" &&
          supportTicketFinalTimelineBlocked.filters.final_ticket_state ===
            "blocked",
        value: {
          blocked_status: supportTicketFinalTimelineBlockedResponse.status,
          closed_events: supportTicketFinalTimelineClosedEvents.length,
          held_open_events: supportTicketFinalTimelineHeldOpenEvents.length,
          receipt_events: supportTicketFinalTimelineReceiptEvents.length,
        },
      },
      {
        name: "http_get_support_ticket_replay_action_receipt_filters",
        passed:
          supportTicketReplayActionCloseFilterResponse.status === 200 &&
          isPlainRecord(supportTicketReplayActionCloseFilter) &&
          supportTicketReplayActionDurableEntryIds.some((id) =>
            supportTicketReplayActionCloseFilterEntries.some(
              (entry: unknown) =>
                isPlainRecord(entry) &&
                entry.id === id &&
                entry.replay_handoff_decision === "close_ticket" &&
                isPlainRecord(entry.request) &&
                entry.request.action ===
                  "record_support_ticket_replay_receipt_action",
            ),
          ) &&
          supportTicketReplayActionHoldFilterResponse.status === 200 &&
          isPlainRecord(supportTicketReplayActionHoldFilter) &&
          supportTicketReplayActionHoldDurableEntryIds.some((id) =>
            supportTicketReplayActionHoldFilterEntries.some(
              (entry: unknown) =>
                isPlainRecord(entry) &&
                entry.id === id &&
                entry.replay_handoff_decision === "hold_ticket" &&
                isPlainRecord(entry.request) &&
                entry.request.action ===
                  "record_support_ticket_replay_receipt_action",
            ),
          ),
        value: {
          close_filter_status:
            supportTicketReplayActionCloseFilterResponse.status,
          hold_filter_status:
            supportTicketReplayActionHoldFilterResponse.status,
        },
      },
      {
        name: "support_page_evidence_links",
        passed:
          supportPage.status === 200 &&
          supportPage.has_closeout_execution_controls &&
          supportPage.has_closeout_handoff &&
          supportPage.has_audit_summary_link &&
          supportPage.has_audit_batch_board &&
          supportPage.has_audit_filter_controls &&
          supportPage.has_audit_filter_status &&
          supportPage.has_audit_filter_closeout_status &&
          supportPage.has_audit_filter_final_audit_gate_status &&
          supportPage.has_audit_filter_export_links &&
          supportPage.has_audit_summary_load_control &&
          supportPage.has_audit_summary_metrics &&
          supportPage.has_audit_summary_rows &&
          supportPage.has_audit_summary_final_gate_metrics &&
          supportPage.has_audit_batch_ready_control &&
          supportPage.has_audit_batch_blocked_control &&
          supportPage.has_audit_batch_audit_control &&
          supportPage.has_audit_batch_submit_panel &&
          supportPage.has_audit_batch_submit_button &&
          supportPage.has_audit_batch_history_link &&
          supportPage.has_audit_batch_history_board &&
          supportPage.has_audit_batch_history_controls &&
          supportPage.has_audit_batch_history_filter_status &&
          supportPage.has_audit_batch_history_filter_closeout_status &&
          supportPage.has_audit_batch_history_filter_replay_audit &&
          supportPage.has_audit_batch_history_load_control &&
          supportPage.has_audit_batch_history_export_links &&
          supportPage.has_audit_batch_history_copy_handoff &&
          supportPage.has_audit_batch_history_replay_handoff &&
          supportPage.has_audit_batch_history_replay_handoff_links &&
          supportPage.has_audit_batch_history_replay_submit &&
          supportPage.has_audit_batch_history_replay_handoff_submit &&
          supportPage.has_audit_batch_history_replay_handoff_result &&
          supportPage.has_closeout_replay_handoff_close_filter_link &&
          supportPage.has_closeout_replay_handoff_hold_filter_link &&
          supportPage.has_closeout_log_replay_filter_board &&
          supportPage.has_closeout_log_replay_filter_controls &&
          supportPage.has_closeout_log_replay_decision_filter &&
          supportPage.has_closeout_log_final_audit_gate_receipt_filter &&
          supportPage.has_closeout_log_final_audit_gate_status_filter &&
          supportPage.has_closeout_log_replay_ticket_state_filter &&
          supportPage.has_closeout_log_replay_load_control &&
          supportPage.has_closeout_log_replay_export_links &&
          supportPage.has_closeout_log_replay_decision_views &&
          supportPage.has_closeout_log_replay_ticket_state_views &&
          supportPage.has_closeout_log_replay_copy_handoff &&
          supportPage.has_closeout_log_replay_empty_state &&
          supportPage.has_support_ticket_replay_receipt_board &&
          supportPage.has_support_ticket_replay_receipt_controls &&
          supportPage.has_support_ticket_replay_receipt_load_control &&
          supportPage.has_support_ticket_replay_receipt_export_links &&
          supportPage.has_support_ticket_replay_receipt_sections &&
          supportPage.has_support_ticket_replay_receipt_copy_handoff &&
          supportPage.has_support_ticket_replay_receipt_empty_state &&
          supportPage.has_support_ticket_replay_action_panel &&
          supportPage.has_support_ticket_replay_action_controls &&
          supportPage.has_support_ticket_replay_action_load_control &&
          supportPage.has_support_ticket_replay_action_export_links &&
          supportPage.has_support_ticket_replay_action_items &&
          supportPage.has_support_ticket_replay_action_copy_handoff &&
          supportPage.has_support_ticket_replay_action_persisted_status &&
          supportPage.has_support_ticket_replay_action_execute_controls &&
          supportPage.has_support_ticket_replay_action_submit_control &&
          supportPage.has_support_ticket_replay_action_refresh_control &&
          supportPage.has_support_ticket_final_handoff_apply_console &&
          supportPage.has_support_ticket_final_handoff_apply_controls &&
          supportPage.has_support_ticket_final_handoff_apply_items &&
          supportPage.has_support_ticket_final_handoff_apply_copy_handoff &&
          supportPage.has_support_ticket_final_handoff_apply_execute_controls &&
          supportPage.has_support_ticket_final_handoff_apply_submit_control &&
          supportPage.has_support_ticket_final_handoff_apply_refresh_control &&
          supportPage.has_support_ticket_final_handoff_links &&
          supportPage.has_support_ticket_final_audit_pack_console &&
          supportPage.has_support_ticket_final_audit_pack_controls &&
          supportPage.has_support_ticket_final_audit_pack_load_control &&
          supportPage.has_support_ticket_final_audit_pack_export_links &&
          supportPage.has_support_ticket_final_audit_pack_summary &&
          supportPage.has_support_ticket_final_audit_external_bulk_result_gate &&
          supportPage.has_support_ticket_final_audit_pack_items &&
          supportPage.has_support_ticket_final_audit_pack_copy_handoff &&
          supportPage.has_support_ticket_final_audit_gate_apply &&
          supportPage.has_support_ticket_final_audit_gate_apply_submit &&
          supportPage.has_support_ticket_final_audit_gate_result_evidence &&
          supportPage.has_support_ticket_final_audit_gate_external_ticket_action_packet &&
          supportPage.has_support_closeout_log_external_ticket_action_packet &&
          supportPage.has_support_closeout_audit_summary_external_ticket_action_packet &&
          supportPage.has_support_closeout_audit_summary_external_ticket_bulk_handoff &&
          supportPage.has_support_closeout_audit_summary_external_ticket_action_rows &&
          supportPage.has_support_closeout_audit_summary_external_ticket_result_request &&
          supportPage.has_support_ticket_final_audit_pack_next_step &&
          supportPage.has_support_ticket_final_audit_pack_empty_state &&
          supportPage.has_support_ticket_final_audit_pack_links &&
          supportPage.has_support_ticket_final_timeline_links &&
          supportPage.has_support_ticket_attachment_coverage_receipt_filter_board &&
          supportPage.has_support_ticket_attachment_coverage_receipt_filters &&
          supportPage.has_support_ticket_attachment_coverage_receipt_export_links &&
          supportPage.has_support_ticket_attachment_coverage_repair_console &&
          supportPage.has_support_ticket_attachment_coverage_repair_controls &&
          supportPage.has_support_ticket_attachment_coverage_repair_export_links &&
          supportPage.has_support_ticket_attachment_coverage_repair_submit &&
          supportPage.has_support_ticket_attachment_coverage_repair_empty_state &&
          supportPage.has_api_key_authenticated_smoke_closeout_board &&
          supportPage.has_api_key_authenticated_smoke_closeout_controls &&
          supportPage.has_api_key_authenticated_smoke_redaction_review_console &&
          supportPage.has_api_key_authenticated_smoke_redaction_review_exports &&
          supportPage.has_api_key_authenticated_smoke_redaction_review_load_control &&
          supportPage.has_support_ticket_replay_action_empty_state &&
          supportPage.has_audit_batch_history_empty_state &&
          supportPage.has_audit_batch_request_preview &&
          supportPage.has_audit_batch_selected_receipts &&
          supportPage.has_audit_batch_selected_actions &&
          supportPage.has_audit_batch_select_all &&
          supportPage.has_reconciliation_link &&
          supportPage.has_row_load_control &&
          supportPage.has_row_prefill_control &&
          supportPage.has_row_select_control,
        value: supportPage,
      },
    ];

    result = {
      artifact_paths: {
        csv: csvArtifactPath,
        json: jsonArtifactPath,
        markdown: markdownArtifactPath,
      },
      assertions,
      automation_id: "openrouter",
      base_url: baseUrl,
      checked_at: new Date().toISOString(),
      cleanup: {
        api_key_deleted: false,
        closeout_log_deleted: false,
        support_action_log_deleted: false,
        user_deleted: false,
      },
      commercial_feature_focus:
        "api_key_risk_support_ticket_final_audit_pack_smoke",
      next_heartbeat_input: {
        commercial_feature_focus:
          "support_ticket_final_audit_pack_runtime_smoke",
        current_risks: [
          "The HTTP close-ticket path, guarded Support UI POST controls, durable replay handoff history, final handoff apply receipts, final timeline attachment coverage, and final audit pack close/hold decisions are covered.",
          "Support leads can now verify close_ready, held_open, coverage_status, closeout_ready, and operator_decision evidence from the final audit pack before closing or holding a ticket.",
          "runtime preflight may still fail on Vite/Rolldown native binding even when database-backed and HTTP support checks pass.",
        ],
        next_api:
          "/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=review_budget&format=support-ticket-final-audit-pack",
        next_entrypoint_url: "/support",
        next_full_slice:
          "Run the authenticated Support-page final audit pack console against localhost or SMOKE_BASE_URL, then repair any runtime-only gaps in management-key loading, export links, and receipt-level close/hold evidence display.",
        priority_queue: [
          "support_ticket_final_audit_pack_console_browser_smoke",
          "support_ticket_final_audit_pack_management_key_load",
          "support_ticket_final_audit_pack_receipt_level_close_hold_display",
        ],
        verification_commands: [
          "node scripts/smoke/support-closeout-browser.mjs --json",
          "./node_modules/.bin/tsx scripts/smoke/support-closeout-http.ts --json",
          "./node_modules/.bin/tsx scripts/smoke/support-closeout-reconciliation.ts --json",
          "./node_modules/.bin/tsx scripts/check-automation-runtime-preflight.ts",
          "./node_modules/.bin/tsx scripts/check-automation-heartbeat-contract.ts",
        ],
      },
      object: "support_closeout_http_smoke",
      audit_summary: externalTicketAuditSummary,
      batch_receipt: batchReceipt,
      blocked_batch_receipt: isPlainRecord(blockedBatchReceipt)
        ? blockedBatchReceipt
        : { error: "invalid blocked batch receipt" },
      batch_history: batchHistory,
      batch_history_replay_receipt: isPlainRecord(batchHistoryReplayReceipt)
        ? batchHistoryReplayReceipt
        : { error: "invalid batch history replay receipt" },
      closeout_replay_handoff_receipt: isPlainRecord(replayHandoffReceipt)
        ? replayHandoffReceipt
        : { error: "invalid closeout replay handoff receipt" },
      closeout_replay_handoff_hold_receipt: isPlainRecord(
        replayHandoffHoldReceipt,
      )
        ? replayHandoffHoldReceipt
        : { error: "invalid closeout replay handoff hold receipt" },
      closeout_replay_handoff_close_filter: isPlainRecord(
        replayHandoffCloseFilter,
      )
        ? replayHandoffCloseFilter
        : { error: "invalid closeout replay handoff close filter" },
      closeout_replay_handoff_hold_filter: isPlainRecord(
        replayHandoffHoldFilter,
      )
        ? replayHandoffHoldFilter
        : { error: "invalid closeout replay handoff hold filter" },
      support_ticket_replay_action_receipt: isPlainRecord(
        supportTicketReplayActionReceipt,
      )
        ? supportTicketReplayActionReceipt
        : { error: "invalid support ticket replay action receipt" },
      support_ticket_replay_action_hold_receipt: isPlainRecord(
        supportTicketReplayActionHoldReceipt,
      )
        ? supportTicketReplayActionHoldReceipt
        : { error: "invalid support ticket replay action hold receipt" },
      support_ticket_final_handoff_close_receipt: isPlainRecord(
        supportTicketFinalHandoffCloseReceipt,
      )
        ? supportTicketFinalHandoffCloseReceipt
        : { error: "invalid support ticket final handoff close receipt" },
      support_ticket_final_handoff_hold_receipt: isPlainRecord(
        supportTicketFinalHandoffHoldReceipt,
      )
        ? supportTicketFinalHandoffHoldReceipt
        : { error: "invalid support ticket final handoff hold receipt" },
      support_ticket_final_audit_pack: isPlainRecord(
        supportTicketFinalAuditPack,
      )
        ? supportTicketFinalAuditPack
        : { error: "invalid support ticket final audit pack" },
      support_ticket_replay_action_close_filter: isPlainRecord(
        supportTicketReplayActionCloseFilter,
      )
        ? supportTicketReplayActionCloseFilter
        : { error: "invalid support ticket replay action close filter" },
      support_ticket_replay_action_hold_filter: isPlainRecord(
        supportTicketReplayActionHoldFilter,
      )
        ? supportTicketReplayActionHoldFilter
        : { error: "invalid support ticket replay action hold filter" },
      support_ticket_replay_action_pack_after_receipts: isPlainRecord(
        supportTicketActionPackAfterReceipts,
      )
        ? supportTicketActionPackAfterReceipts
        : { error: "invalid support ticket action pack after receipts" },
      support_ticket_final_handoff: isPlainRecord(supportTicketFinalHandoff)
        ? supportTicketFinalHandoff
        : { error: "invalid support ticket final handoff" },
      support_ticket_final_timeline: isPlainRecord(supportTicketFinalTimeline)
        ? supportTicketFinalTimeline
        : { error: "invalid support ticket final timeline" },
      support_ticket_final_timeline_attachment_pack: isPlainRecord(
        supportTicketFinalTimelineAttachmentPack,
      )
        ? supportTicketFinalTimelineAttachmentPack
        : { error: "invalid support ticket final timeline attachment pack" },
      support_ticket_final_timeline_attachment_coverage_receipt: isPlainRecord(
        supportTicketFinalTimelineAttachmentCoverageReceipt,
      )
        ? supportTicketFinalTimelineAttachmentCoverageReceipt
        : {
            error:
              "invalid support ticket final timeline attachment coverage receipt",
          },
      support_ticket_manifest: isPlainRecord(supportTicketManifest)
        ? supportTicketManifest
        : { error: "invalid support ticket manifest" },
      support_operator_ready_pack: isPlainRecord(supportOperatorReadyPack)
        ? supportOperatorReadyPack
        : { error: "invalid support operator ready pack" },
      support_ticket_draft: isPlainRecord(supportTicketDraft)
        ? supportTicketDraft
        : { error: "invalid support ticket draft" },
      support_ticket_action_pack: isPlainRecord(supportTicketActionPack)
        ? supportTicketActionPack
        : { error: "invalid support ticket action pack" },
      blocked_receipt: blockedReceipt,
      post_receipt: postReceipt,
      reconciliation_entry: reconciliationEntry,
      smoke_actor: {
        auth_type: "management_key",
        api_key_id: actor.apiKeyId,
        user_id: actor.userId,
      },
      source_action_log_id: actionLog.id,
      status: assertions.every((assertion) => assertion.passed)
        ? "passed"
        : "failed",
      support_page: supportPage,
    };

    if (result.status !== "passed") {
      throw new Error("support closeout HTTP smoke assertions failed");
    }
  } finally {
    const cleanupResult = await cleanupSmokeRows(cleanup);

    if (result) {
      result.cleanup = cleanupResult;
      writeArtifacts(result);
      writeResult(result);

      if (result.status !== "passed") {
        process.exit(1);
      }
    }
  }
}

async function createSmokeActor() {
  const now = new Date();
  const runId = randomUUID();
  const userId = `support-closeout-http-user-${runId}`;
  const apiKeyId = `support-closeout-http-key-${runId}`;
  const plaintextKey = `sk-agw_${randomBytes(32).toString("base64url")}`;

  await db.insert(user).values({
    id: userId,
    createdAt: now,
    email: `support-closeout-http-${runId}@example.invalid`,
    emailVerified: true,
    name: "Support Closeout HTTP Smoke",
    updatedAt: now,
  });

  await db.insert(apiKey).values({
    id: apiKeyId,
    canManageKeys: true,
    createdAt: now,
    keyHash: hashApiKey(plaintextKey),
    keyLast4: plaintextKey.slice(-4),
    keyPrefix: plaintextKey.slice(0, 12),
    name: "Support closeout HTTP smoke management key",
    userId,
  });

  return {
    apiKeyId,
    plaintextKey,
    userId,
  };
}

async function cleanupSmokeRows(input: {
  apiKeyId: string | null;
  closeoutLogIds: Array<string>;
  supportActionLogIds: Array<string>;
  userId: string | null;
}) {
  const result = {
    api_key_deleted: false,
    closeout_log_deleted: false,
    support_action_log_deleted: false,
    user_deleted: false,
  };

  for (const closeoutLogId of input.closeoutLogIds) {
    await db
      .delete(supportCloseoutLog)
      .where(eq(supportCloseoutLog.id, closeoutLogId));
    result.closeout_log_deleted = true;
  }

  for (const supportActionLogId of input.supportActionLogIds) {
    await db
      .delete(supportActionLog)
      .where(eq(supportActionLog.id, supportActionLogId));
    result.support_action_log_deleted = true;
  }

  if (input.apiKeyId) {
    await db.delete(apiKey).where(eq(apiKey.id, input.apiKeyId));
    result.api_key_deleted = true;
  }

  if (input.userId) {
    await deleteFixtureUsers([input.userId]);
    result.user_deleted = true;
  }

  return result;
}

async function readJsonResponse(response: Response) {
  const payload = await readJsonPayload(response);

  if (!response.ok) {
    throw new Error(
      `HTTP ${response.status} ${response.url}: ${JSON.stringify(payload)}`,
    );
  }

  if (!isPlainRecord(payload)) {
    throw new Error(`Expected JSON object from ${response.url}`);
  }

  return payload;
}

async function readJsonPayload(response: Response) {
  return response.json().catch(async () => ({
    error: await response.text(),
  }));
}

async function responseError(label: string, response: Response) {
  return new Error(
    `${label} returned ${response.status}: ${await response.text()}`,
  );
}

function writeArtifacts(result: HttpSmokeResult) {
  mkdirSync(".artifacts/automation", { recursive: true });
  writeFileSync(jsonArtifactPath, JSON.stringify(result, null, 2));
  writeFileSync(markdownArtifactPath, serializeMarkdown(result));
  writeFileSync(csvArtifactPath, serializeCsv(result));
}

function writeResult(result: HttpSmokeResult) {
  if (process.argv.includes("--json")) {
    console.log(JSON.stringify(result, null, 2));
    return;
  }

  console.log(
    `support_closeout_http_smoke ${result.status}: receipt=${String(result.post_receipt.id)} reconciliation=${String(result.reconciliation_entry.reconciliation_status)}`,
  );
}

function serializeMarkdown(result: HttpSmokeResult) {
  return [
    "# Support closeout HTTP smoke",
    "",
    `status: ${result.status}`,
    `checked_at: ${result.checked_at}`,
    `base_url: ${result.base_url}`,
    `source_action_log_id: ${result.source_action_log_id}`,
    `support_closeout_receipt_id: ${String(result.post_receipt.id)}`,
    `reconciliation_status: ${String(result.reconciliation_entry.reconciliation_status)}`,
    `operator_decision: ${String(result.reconciliation_entry.operator_decision)}`,
    `cleanup: ${JSON.stringify(result.cleanup)}`,
    "",
    "## Assertions",
    ...result.assertions.map(
      (assertion) =>
        `- ${assertion.name}: ${assertion.passed ? "passed" : "failed"}`,
    ),
    "",
    "## Next heartbeat input",
    `next_api: ${result.next_heartbeat_input.next_api}`,
    `next_full_slice: ${result.next_heartbeat_input.next_full_slice}`,
  ].join("\n");
}

function serializeCsv(result: HttpSmokeResult) {
  const header = [
    "checked_at",
    "status",
    "base_url",
    "source_action_log_id",
    "support_closeout_receipt_id",
    "post_applied_status",
    "reconciliation_status",
    "operator_decision",
    "support_page_status",
    "support_page_audit_summary",
    "support_page_audit_batch_board",
    "support_page_audit_filter_controls",
    "support_page_audit_filter_status",
    "support_page_audit_filter_closeout_status",
    "support_page_audit_filter_final_audit_gate_status",
    "support_page_audit_filter_export_links",
    "support_page_audit_batch_ready",
    "support_page_audit_batch_blocked",
    "support_page_audit_batch_audit",
    "support_page_audit_batch_submit_panel",
    "support_page_audit_batch_submit_button",
    "support_page_audit_batch_history_link",
    "support_page_closeout_log_replay_filter_board",
    "support_page_closeout_log_replay_decision_filter",
    "support_page_closeout_log_replay_ticket_state_filter",
    "support_page_closeout_log_replay_load",
    "support_page_closeout_log_replay_exports",
    "support_page_closeout_log_replay_decision_views",
    "support_page_closeout_log_replay_ticket_state_views",
    "support_page_ticket_replay_receipt_board",
    "support_page_ticket_replay_receipt_load",
    "support_page_ticket_replay_receipt_exports",
    "support_page_ticket_replay_receipt_sections",
    "support_page_ticket_replay_receipt_copy",
    "support_page_ticket_replay_action_panel",
    "support_page_ticket_replay_action_controls",
    "support_page_ticket_replay_action_load",
    "support_page_ticket_replay_action_exports",
    "support_page_ticket_replay_action_items",
    "support_page_ticket_replay_action_copy",
    "support_page_ticket_replay_action_persisted_status",
    "support_page_ticket_replay_action_execute_controls",
    "support_page_ticket_replay_action_submit",
    "support_page_ticket_replay_action_refresh",
    "support_page_ticket_final_handoff_apply_console",
    "support_page_ticket_final_handoff_apply_controls",
    "support_page_ticket_final_handoff_apply_items",
    "support_page_ticket_final_handoff_apply_copy",
    "support_page_ticket_final_handoff_apply_execute_controls",
    "support_page_ticket_final_handoff_apply_submit",
    "support_page_ticket_final_handoff_apply_refresh",
    "support_page_ticket_final_handoff_links",
    "support_page_ticket_final_audit_pack_console",
    "support_page_ticket_final_audit_pack_controls",
    "support_page_ticket_final_audit_pack_load",
    "support_page_ticket_final_audit_pack_exports",
    "support_page_ticket_final_audit_pack_summary",
    "support_page_ticket_final_audit_external_bulk_result_gate",
    "support_page_ticket_final_audit_pack_items",
    "support_page_ticket_final_audit_pack_copy",
    "support_page_ticket_final_audit_gate_result_evidence",
    "support_page_ticket_final_audit_gate_external_ticket_action_packet",
    "support_page_closeout_log_external_ticket_action_packet",
    "support_page_closeout_audit_summary_external_ticket_action_packet",
    "support_page_closeout_audit_summary_external_ticket_bulk_handoff",
    "support_page_closeout_audit_summary_external_ticket_action_rows",
    "support_page_closeout_audit_summary_external_ticket_result_request",
    "support_page_ticket_final_audit_pack_next_step",
    "support_page_ticket_final_audit_pack_empty",
    "support_page_ticket_final_audit_pack_links",
    "support_page_ticket_final_timeline_links",
    "support_page_api_key_authenticated_smoke_closeout_board",
    "support_page_api_key_authenticated_smoke_closeout_controls",
    "support_page_api_key_authenticated_smoke_redaction_review_console",
    "support_page_api_key_authenticated_smoke_redaction_review_exports",
    "support_page_api_key_authenticated_smoke_redaction_review_load",
    "support_page_api_key_authenticated_smoke_redaction_review_pack",
    "support_page_api_key_authenticated_smoke_redaction_review_request_preview",
    "support_page_api_key_authenticated_smoke_redaction_review_copy",
    "support_page_api_key_authenticated_smoke_redaction_review_submit",
    "support_page_api_key_authenticated_smoke_redaction_review_result",
    "support_page_api_key_authenticated_smoke_redaction_review_reconciliation_load",
    "support_page_api_key_authenticated_smoke_redaction_review_reconciliation_summary",
    "support_page_ticket_replay_action_empty",
    "support_page_audit_batch_request_preview",
    "support_page_audit_batch_selected_receipts",
    "support_page_audit_batch_selected_actions",
    "support_page_audit_batch_select_all",
    "support_page_handoff",
    "support_page_row_prefill",
    "support_page_row_load",
    "support_page_row_select",
    "api_key_deleted",
    "support_action_log_deleted",
    "closeout_log_deleted",
    "user_deleted",
  ];

  return [
    header.join(","),
    [
      result.checked_at,
      result.status,
      result.base_url,
      result.source_action_log_id,
      String(result.post_receipt.id),
      String(result.post_receipt.applied_status),
      String(result.reconciliation_entry.reconciliation_status),
      String(result.reconciliation_entry.operator_decision),
      String(result.support_page.status),
      String(result.support_page.has_audit_summary_link),
      String(result.support_page.has_audit_batch_board),
      String(result.support_page.has_audit_filter_controls),
      String(result.support_page.has_audit_filter_status),
      String(result.support_page.has_audit_filter_closeout_status),
      String(result.support_page.has_audit_filter_final_audit_gate_status),
      String(result.support_page.has_audit_filter_export_links),
      String(result.support_page.has_audit_batch_ready_control),
      String(result.support_page.has_audit_batch_blocked_control),
      String(result.support_page.has_audit_batch_audit_control),
      String(result.support_page.has_audit_batch_submit_panel),
      String(result.support_page.has_audit_batch_submit_button),
      String(result.support_page.has_audit_batch_history_link),
      String(result.support_page.has_closeout_log_replay_filter_board),
      String(result.support_page.has_closeout_log_replay_decision_filter),
      String(result.support_page.has_closeout_log_replay_ticket_state_filter),
      String(result.support_page.has_closeout_log_replay_load_control),
      String(result.support_page.has_closeout_log_replay_export_links),
      String(result.support_page.has_closeout_log_replay_decision_views),
      String(result.support_page.has_closeout_log_replay_ticket_state_views),
      String(result.support_page.has_support_ticket_replay_receipt_board),
      String(
        result.support_page.has_support_ticket_replay_receipt_load_control,
      ),
      String(
        result.support_page.has_support_ticket_replay_receipt_export_links,
      ),
      String(result.support_page.has_support_ticket_replay_receipt_sections),
      String(
        result.support_page.has_support_ticket_replay_receipt_copy_handoff,
      ),
      String(result.support_page.has_support_ticket_replay_action_panel),
      String(result.support_page.has_support_ticket_replay_action_controls),
      String(result.support_page.has_support_ticket_replay_action_load_control),
      String(result.support_page.has_support_ticket_replay_action_export_links),
      String(result.support_page.has_support_ticket_replay_action_items),
      String(result.support_page.has_support_ticket_replay_action_copy_handoff),
      String(
        result.support_page.has_support_ticket_replay_action_persisted_status,
      ),
      String(
        result.support_page.has_support_ticket_replay_action_execute_controls,
      ),
      String(
        result.support_page.has_support_ticket_replay_action_submit_control,
      ),
      String(
        result.support_page.has_support_ticket_replay_action_refresh_control,
      ),
      String(
        result.support_page.has_support_ticket_final_handoff_apply_console,
      ),
      String(
        result.support_page.has_support_ticket_final_handoff_apply_controls,
      ),
      String(result.support_page.has_support_ticket_final_handoff_apply_items),
      String(
        result.support_page.has_support_ticket_final_handoff_apply_copy_handoff,
      ),
      String(
        result.support_page
          .has_support_ticket_final_handoff_apply_execute_controls,
      ),
      String(
        result.support_page
          .has_support_ticket_final_handoff_apply_submit_control,
      ),
      String(
        result.support_page
          .has_support_ticket_final_handoff_apply_refresh_control,
      ),
      String(result.support_page.has_support_ticket_final_handoff_links),
      String(result.support_page.has_support_ticket_final_audit_pack_console),
      String(result.support_page.has_support_ticket_final_audit_pack_controls),
      String(
        result.support_page.has_support_ticket_final_audit_pack_load_control,
      ),
      String(
        result.support_page.has_support_ticket_final_audit_pack_export_links,
      ),
      String(result.support_page.has_support_ticket_final_audit_pack_summary),
      String(
        result.support_page
          .has_support_ticket_final_audit_external_bulk_result_gate,
      ),
      String(result.support_page.has_support_ticket_final_audit_pack_items),
      String(
        result.support_page.has_support_ticket_final_audit_pack_copy_handoff,
      ),
      String(
        result.support_page.has_support_ticket_final_audit_gate_result_evidence,
      ),
      String(
        result.support_page
          .has_support_closeout_log_external_ticket_action_packet,
      ),
      String(
        result.support_page
          .has_support_closeout_audit_summary_external_ticket_action_packet,
      ),
      String(
        result.support_page
          .has_support_closeout_audit_summary_external_ticket_bulk_handoff,
      ),
      String(
        result.support_page
          .has_support_closeout_audit_summary_external_ticket_action_rows,
      ),
      String(
        result.support_page
          .has_support_closeout_audit_summary_external_ticket_result_request,
      ),
      String(result.support_page.has_support_ticket_final_audit_pack_next_step),
      String(
        result.support_page.has_support_ticket_final_audit_pack_empty_state,
      ),
      String(result.support_page.has_support_ticket_final_audit_pack_links),
      String(result.support_page.has_support_ticket_final_timeline_links),
      String(
        result.support_page.has_api_key_authenticated_smoke_closeout_board,
      ),
      String(
        result.support_page.has_api_key_authenticated_smoke_closeout_controls,
      ),
      String(
        result.support_page
          .has_api_key_authenticated_smoke_redaction_review_console,
      ),
      String(
        result.support_page
          .has_api_key_authenticated_smoke_redaction_review_exports,
      ),
      String(
        result.support_page
          .has_api_key_authenticated_smoke_redaction_review_load_control,
      ),
      String(
        result.support_page
          .has_api_key_authenticated_smoke_redaction_review_pack,
      ),
      String(
        result.support_page
          .has_api_key_authenticated_smoke_redaction_review_request_preview,
      ),
      String(
        result.support_page
          .has_api_key_authenticated_smoke_redaction_review_copy,
      ),
      String(
        result.support_page
          .has_api_key_authenticated_smoke_redaction_review_submit_control,
      ),
      String(
        result.support_page
          .has_api_key_authenticated_smoke_redaction_review_result,
      ),
      String(
        result.support_page
          .has_api_key_authenticated_smoke_redaction_review_reconciliation_load,
      ),
      String(
        result.support_page
          .has_api_key_authenticated_smoke_redaction_review_reconciliation_summary,
      ),
      String(
        result.support_page
          .has_support_ticket_attachment_coverage_receipt_filter_board,
      ),
      String(
        result.support_page
          .has_support_ticket_attachment_coverage_receipt_filters,
      ),
      String(
        result.support_page
          .has_support_ticket_attachment_coverage_receipt_export_links,
      ),
      String(
        result.support_page
          .has_support_ticket_attachment_coverage_repair_console,
      ),
      String(
        result.support_page
          .has_support_ticket_attachment_coverage_repair_controls,
      ),
      String(
        result.support_page
          .has_support_ticket_attachment_coverage_repair_export_links,
      ),
      String(
        result.support_page
          .has_support_ticket_attachment_coverage_repair_submit,
      ),
      String(
        result.support_page
          .has_support_ticket_attachment_coverage_repair_empty_state,
      ),
      String(result.support_page.has_support_ticket_replay_action_empty_state),
      String(result.support_page.has_audit_batch_request_preview),
      String(result.support_page.has_audit_batch_selected_receipts),
      String(result.support_page.has_audit_batch_selected_actions),
      String(result.support_page.has_audit_batch_select_all),
      String(result.support_page.has_closeout_handoff),
      String(result.support_page.has_row_prefill_control),
      String(result.support_page.has_row_load_control),
      String(result.support_page.has_row_select_control),
      String(result.cleanup.api_key_deleted),
      String(result.cleanup.support_action_log_deleted),
      String(result.cleanup.closeout_log_deleted),
      String(result.cleanup.user_deleted),
    ]
      .map(csvCell)
      .join(","),
  ].join("\n");
}

function csvCell(value: string) {
  if (!/[",\n]/.test(value)) {
    return value;
  }

  return `"${value.replaceAll('"', '""')}"`;
}

function readDurableCloseoutLogEntryIds(value: unknown) {
  if (
    !isPlainRecord(value) ||
    !Array.isArray(value.durable_closeout_log_entries)
  ) {
    return [];
  }

  return value.durable_closeout_log_entries
    .filter(isPlainRecord)
    .map((entry) => (typeof entry.id === "string" ? entry.id : null))
    .filter((id): id is string => id !== null);
}

function readFinalHandoffApplyBody(
  value: unknown,
  collectionName: "close_ready_handoffs" | "hold_required_handoffs",
  finalTicketDecision: "close_ticket" | "hold_ticket",
) {
  if (!isPlainRecord(value) || !Array.isArray(value[collectionName])) {
    throw new Error(`missing final handoff collection ${collectionName}`);
  }

  const item = value[collectionName].find(
    (candidate) =>
      isPlainRecord(candidate) &&
      candidate.final_ticket_decision === finalTicketDecision &&
      isPlainRecord(candidate.ticket_state_apply_request) &&
      isPlainRecord(candidate.ticket_state_apply_request.body),
  );

  if (!isPlainRecord(item)) {
    throw new Error(
      `missing ${finalTicketDecision} ticket_state_apply_request`,
    );
  }

  const request = item.ticket_state_apply_request;

  if (!isPlainRecord(request) || !isPlainRecord(request.body)) {
    throw new Error(
      `invalid ${finalTicketDecision} ticket_state_apply_request`,
    );
  }

  return request.body;
}

function hashApiKey(key: string) {
  return createHash("sha256").update(key).digest("hex");
}

function normalizeBaseUrl(value: string) {
  return value.replace(/\/+$/, "");
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function loadLocalEnvDefaults(files: Array<string>) {
  for (const file of files) {
    if (!existsSync(file)) {
      continue;
    }

    const source = readFileSync(file, "utf8");

    for (const line of source.split(/\r?\n/)) {
      const trimmed = line.trim();

      if (!trimmed || trimmed.startsWith("#") || !trimmed.includes("=")) {
        continue;
      }

      const [key, ...valueParts] = trimmed.split("=");
      const name = key.trim();

      if (!name || process.env[name] !== undefined) {
        continue;
      }

      process.env[name] = unquoteEnvValue(valueParts.join("=").trim());
    }
  }
}

function unquoteEnvValue(value: string) {
  if (
    (value.startsWith('"') && value.endsWith('"')) ||
    (value.startsWith("'") && value.endsWith("'"))
  ) {
    return value.slice(1, -1);
  }

  return value;
}

main().catch((error) => {
  const result = {
    artifact_paths: {
      csv: csvArtifactPath,
      json: jsonArtifactPath,
      markdown: markdownArtifactPath,
    },
    automation_id: "openrouter",
    checked_at: new Date().toISOString(),
    commercial_feature_focus:
      "api_key_risk_support_ticket_final_audit_pack_smoke",
    error: {
      message: error instanceof Error ? error.message : String(error),
    },
    object: "support_closeout_http_smoke",
    status: "failed",
  };
  mkdirSync(".artifacts/automation", { recursive: true });
  writeFileSync(jsonArtifactPath, JSON.stringify(result, null, 2));
  writeFileSync(
    markdownArtifactPath,
    `# Support closeout HTTP smoke\n\nstatus: failed\nerror: ${result.error.message}\n`,
  );
  writeFileSync(
    csvArtifactPath,
    `checked_at,status,error\n${csvCell(result.checked_at)},failed,${csvCell(result.error.message)}\n`,
  );
  console.error(JSON.stringify(result, null, 2));
  process.exit(1);
});
