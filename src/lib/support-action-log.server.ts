import { randomUUID } from "node:crypto";

import { and, desc, eq, inArray } from "drizzle-orm";

import { db } from "#/db";
import { supportActionLog, supportCloseoutLog } from "#/db/schema";
import { evaluateApiKeyAuthenticatedSmokeEvidence } from "#/lib/api-key-authenticated-smoke-evidence";
import { buildDashboardGenerationEvidenceHref } from "#/lib/dashboard-first-success-evidence";
import { authenticateApiRequest, openAIError } from "#/lib/openai-compatible";
import { readCurrentSession } from "#/lib/session.server";

type SupportActionLogActor = {
  apiKeyId: string | null;
  authType: "management_key" | "session";
  userId: string;
};

export type ApiKeyProductionProbeEvidence = {
  object: "dashboard_api_key_production_probe_evidence";
  action_log_id: string | null;
  api_key_id: string | null;
  checked_at: string | null;
  evidence_href: string | null;
  first_chat_completion_satisfied: boolean;
  first_chat_evidence: {
    object: "dashboard_api_key_production_first_chat_evidence";
    endpoint: string | null;
    evidence_ready: boolean;
    expected_object: string | null;
    next_operator_step: string;
    status: "blocked" | "failed" | "missing" | "passed" | "not_applicable";
    usage_evidence_present: boolean;
  };
  first_chat_debit_evidence: {
    object: "dashboard_api_key_production_first_chat_debit_evidence";
    billing_ledger_href: string | null;
    credits_balance_after_micro_usd: number | null;
    credits_href: string | null;
    evidence_ready: boolean;
    generation_href: string | null;
    generation_id: string | null;
    next_operator_step: string;
    usage_cost_micro_usd: number | null;
    usage_cost_present: boolean;
    wallet_balance_header_present: boolean;
  };
  key_last4: string | null;
  model_count: number | null;
  next_operator_step: string;
  source:
    | "api_key_authenticated_smoke"
    | "api_key_models_probe_failure"
    | "none";
  status: "passed" | "pending";
};

export type SupportActionLogRecordInput = {
  action: string;
  applyStatus: "blocked" | "dry_run_recorded" | "recorded";
  auditVerificationHref: string | null;
  auditVerificationStatus: string;
  category: string;
  dryRun: boolean;
  evidenceHrefs: Array<string>;
  missingRequiredEvidenceHrefs: Array<string>;
  operatorNote: string | null;
  queueName: string;
  receipt: Record<string, unknown>;
  requestItemRank: number;
  requiredEvidenceHrefs: Array<string>;
  severity: string;
  supportAction: string | null;
};

export type SupportActionLogRow = {
  object: "billing_support_action_log_entry";
  action: string;
  apply_status: string;
  audit_verification_href: string | null;
  audit_verification_status: string;
  auth_type: string;
  category: string;
  created_at: string;
  dry_run: boolean;
  evidence_hrefs: Array<string>;
  id: string;
  missing_required_evidence_hrefs: Array<string>;
  operator_note: string | null;
  queue_name: string;
  receipt: Record<string, unknown>;
  request_item_rank: number;
  required_evidence_hrefs: Array<string>;
  severity: string;
  support_action: string | null;
  redaction_summary: {
    object: "billing_support_action_log_redaction_summary";
    plaintext_key_removed: boolean;
    redacted_field_count: number;
    redacted_field_paths: Array<string>;
    redaction_status: "clean" | "redacted";
  };
  production_launch_evidence: SupportActionLogProductionLaunchEvidence;
  retry_guidance: SupportActionLogRetryGuidanceSummary | null;
  closeout_readiness: {
    object: "billing_support_action_log_closeout_readiness";
    status:
      | "ready_to_close"
      | "dry_run_only"
      | "missing_required_evidence"
      | "missing_audit_verification";
    missing_required_evidence_count: number;
    required_evidence_count: number;
    audit_verification_required: boolean;
    close_ticket_allowed: boolean;
    next_operator_step: string;
  };
  closeout_action: {
    object: "billing_support_action_log_closeout_action";
    action:
      | "attach_audit_verification"
      | "attach_evidence"
      | "close_ticket"
      | "rerun_apply";
    action_log_id: string;
    allowed: boolean;
    href: string;
    method: "GET" | "POST";
    request_body: Record<string, unknown>;
    next_operator_step: string;
  };
};

export type SupportActionLogProductionLaunchEvidence = {
  object: "billing_support_action_log_production_launch_evidence_summary";
  status: "not_applicable" | "not_ready_for_launch" | "ready_for_launch";
  launch_evidence_allowed: boolean;
  blocker_codes: Array<string>;
  required_evidence_hrefs: Array<string>;
  next_operator_step: string;
};

export type SupportActionLogRedactionReviewPack = {
  object: "billing_support_action_log_redaction_review_pack";
  generated_at: string;
  filters: Record<string, unknown>;
  source_action_log_href: string;
  export_hrefs: {
    closeout_batch: string;
    closeout_batch_csv: string;
    closeout_batch_markdown: string;
    csv: string;
    json: string;
    markdown: string;
  };
  summary: {
    total_entries: number;
    redacted_entries: number;
    clean_entries: number;
    close_ready_entries: number;
    production_launch_ready_entries: number;
    production_launch_blocked_entries: number;
    production_launch_not_applicable_entries: number;
    review_required_entries: number;
    redacted_field_count: number;
    unique_redacted_field_paths: Array<string>;
  };
  review_items: Array<SupportActionLogRedactionReviewItem>;
  closeout_batch_request: SupportActionLogRedactionReviewCloseoutBatchRequest;
  post_batch_handoff: SupportActionLogRedactionReviewCloseoutBatchExport["post_batch_handoff"];
  next_heartbeat_input: {
    commercial_feature_focus: string;
    current_risks: Array<string>;
    next_api: string;
    next_entrypoint_url: string;
    next_full_slice: string;
    priority_queue: Array<string>;
    verification_commands: Array<string>;
  };
};

export type SupportActionLogRedactionReviewItem = {
  object: "billing_support_action_log_redaction_review_item";
  action_log_id: string;
  created_at: string;
  queue_name: string;
  support_action: string | null;
  apply_status: string;
  redaction_status: "clean" | "redacted";
  redacted_field_count: number;
  redacted_field_paths: Array<string>;
  plaintext_key_removed: boolean;
  production_launch_evidence: SupportActionLogProductionLaunchEvidence;
  closeout_status: SupportActionLogRow["closeout_readiness"]["status"];
  close_ticket_allowed: boolean;
  closeout_action: SupportActionLogRow["closeout_action"]["action"];
  closeout_action_href: string;
  closeout_reconciliation_href: string;
  closeout_request_body: Record<string, unknown>;
  evidence_hrefs: Array<string>;
  required_evidence_hrefs: Array<string>;
  missing_required_evidence_hrefs: Array<string>;
  operator_decision:
    | "attach_audit_verification"
    | "attach_missing_evidence"
    | "close_ticket"
    | "review_clean_receipt"
    | "rerun_apply";
  next_operator_step: string;
};

export type SupportActionLogRedactionReviewCloseoutBatchRequest = {
  object: "billing_support_action_log_redaction_review_closeout_batch_request";
  method: "POST";
  endpoint: "/api/billing/support-tickets";
  ready: boolean;
  selected_action_log_ids: Array<string>;
  selected_count: number;
  body_template: {
    action: "apply_closeout_batch";
    support_action: string;
    closeout_status: "ready_to_close";
    select_all_matching: false;
    action_log_ids: Array<string>;
    batch_lead_decision: "close_ready";
    operator_note: string;
  };
  required_followup_export_hrefs: {
    closeout_log: string;
    closeout_reconciliation: string;
    support_action_log_redaction_review: string;
  };
  post_batch_reconciliation_expectation: {
    object: "billing_support_action_log_redaction_review_post_batch_reconciliation_expectation";
    expected_reconciliation_status: "close_ready";
    expected_operator_decision: "close_ticket";
    expected_close_ready_count: number;
    expected_replay_blocked_count: 0;
    expected_evidence_gap_count: 0;
    expected_audit_gap_count: 0;
    selected_action_log_ids: Array<string>;
    verification_href: string;
    required_summary_fields: Array<
      | "total"
      | "close_ready"
      | "blocked_needs_replay"
      | "evidence_attachment_required"
      | "audit_attachment_required"
    >;
    next_operator_step: string;
  };
  next_operator_step: string;
};

export type SupportActionLogRedactionReviewCloseoutBatchExport = {
  object: "billing_support_action_log_redaction_review_closeout_batch_export";
  generated_at: string;
  filters: Record<string, unknown>;
  source_redaction_review_href: string;
  export_hrefs: {
    csv: string;
    json: string;
    markdown: string;
  };
  summary: {
    selected_count: number;
    ready: boolean;
    expected_close_ready_count: number;
    expected_replay_blocked_count: 0;
    expected_evidence_gap_count: 0;
    expected_audit_gap_count: 0;
  };
  closeout_batch_request: SupportActionLogRedactionReviewCloseoutBatchRequest;
  post_batch_handoff: {
    object: "billing_support_action_log_redaction_review_post_batch_handoff";
    handoff_text: string;
    selected_action_log_ids: Array<string>;
    expected_close_ready_count: number;
    expected_replay_blocked_count: 0;
    expected_evidence_gap_count: 0;
    expected_audit_gap_count: 0;
    verification_href: string;
    verification_request: {
      method: "GET";
      href: string;
      expected_summary: {
        close_ready: number;
        blocked_needs_replay: 0;
        evidence_attachment_required: 0;
        audit_attachment_required: 0;
      };
    };
    verification_gate: {
      object: "billing_support_action_log_redaction_review_post_batch_verification_gate";
      ready_to_verify: boolean;
      pass_condition: "summary_matches_expected_zero_blockers";
      required_summary_match: {
        close_ready: number;
        blocked_needs_replay: 0;
        evidence_attachment_required: 0;
        audit_attachment_required: 0;
      };
      failure_conditions: Array<
        | "blocked_needs_replay_gt_0"
        | "evidence_attachment_required_gt_0"
        | "audit_attachment_required_gt_0"
        | "close_ready_mismatch"
      >;
      passed_status: "accepted_for_ticket_closeout";
      failed_status: "requires_replay_or_evidence_repair";
    };
    next_operator_step: string;
  };
  next_heartbeat_input: SupportActionLogRedactionReviewPack["next_heartbeat_input"];
};

export type SupportActionLogProductionLaunchReviewPack = {
  object: "billing_support_action_log_production_launch_review_pack";
  generated_at: string;
  filters: Record<string, unknown>;
  source_action_log_href: string;
  export_hrefs: {
    csv: string;
    json: string;
    markdown: string;
    ready_queue: string;
    blocked_queue: string;
    redaction_review: string;
  };
  summary: {
    total_entries: number;
    ready_for_launch_entries: number;
    not_ready_for_launch_entries: number;
    not_applicable_entries: number;
    launch_evidence_allowed_entries: number;
    close_ready_entries: number;
    redacted_secret_blockers: number;
    missing_required_evidence_blockers: number;
    missing_audit_verification_blockers: number;
    unique_blocker_codes: Array<string>;
    unique_required_evidence_hrefs: Array<string>;
  };
  review_items: Array<SupportActionLogProductionLaunchReviewItem>;
  operator_followup: {
    object: "billing_support_action_log_production_launch_operator_followup";
    ready_to_attach_action_log_ids: Array<string>;
    blocked_action_log_ids: Array<string>;
    support_action_log_ready_href: string;
    support_action_log_blocked_href: string;
    redaction_review_href: string;
    next_operator_step: string;
  };
  next_heartbeat_input: {
    commercial_feature_focus: string;
    current_risks: Array<string>;
    next_api: string;
    next_entrypoint_url: string;
    next_full_slice: string;
    priority_queue: Array<string>;
    verification_commands: Array<string>;
  };
};

export type SupportActionLogProductionLaunchReviewItem = {
  object: "billing_support_action_log_production_launch_review_item";
  action_log_id: string;
  created_at: string;
  queue_name: string;
  support_action: string | null;
  apply_status: string;
  production_launch_status: SupportActionLogProductionLaunchEvidence["status"];
  launch_evidence_allowed: boolean;
  blocker_codes: Array<string>;
  required_evidence_hrefs: Array<string>;
  evidence_hrefs: Array<string>;
  missing_required_evidence_hrefs: Array<string>;
  redaction_status: "clean" | "redacted";
  redacted_field_paths: Array<string>;
  closeout_status: SupportActionLogRow["closeout_readiness"]["status"];
  close_ticket_allowed: boolean;
  closeout_action: SupportActionLogRow["closeout_action"]["action"];
  closeout_action_href: string;
  closeout_reconciliation_href: string;
  closeout_request_body: Record<string, unknown>;
  operator_decision:
    | "attach_launch_evidence"
    | "attach_audit_verification"
    | "attach_missing_evidence"
    | "review_diagnostic_only"
    | "rerun_authenticated_smoke";
  next_operator_step: string;
};

export type SupportActionLogLimitReadinessReviewPack = {
  object: "billing_support_action_log_limit_readiness_review_pack";
  generated_at: string;
  filters: Record<string, unknown>;
  source_action_log_href: string;
  export_hrefs: {
    csv: string;
    json: string;
    markdown: string;
    remediation_audit: string;
    remediation_preview: string;
    support_action_log_recorded: string;
  };
  summary: {
    total_entries: number;
    clear_entries: number;
    review_required_entries: number;
    close_ready_entries: number;
    needs_remediation_entries: number;
    unlimited_active_keys: number;
    exhausted_budget_keys: number;
    byok_excluded_from_limits: number;
    unique_risk_codes: Array<string>;
  };
  review_items: Array<SupportActionLogLimitReadinessReviewItem>;
  remediation_request_pack: {
    object: "billing_support_action_log_limit_readiness_remediation_request_pack";
    ready: boolean;
    source_handoff_expectation: {
      object: "billing.key_risk_remediation_source_handoff";
      source: "support_action_log_limit_readiness_review";
      support_action: "api_key_limit_readiness_review";
    };
    preview_request: {
      method: "GET";
      href: string;
      expected_fields: Array<string>;
    };
    dry_run_request_template: {
      method: "POST";
      endpoint: "/api/billing/key-risk-remediation";
      body_template: {
        dry_run: true;
        support_action: "api_key_limit_readiness_review";
        patch_requests_source: "preview.patch_requests";
      };
    };
    reviewed_apply_request_template: {
      method: "POST";
      endpoint: "/api/billing/key-risk-remediation";
      body_template: {
        dry_run: false;
        support_action: "api_key_limit_readiness_review";
        patch_requests_source: "preview.patch_requests";
        operator_approval: {
          approved: false;
          approved_at: null;
          approved_patch_ids_source: "preview.patch_requests[].id";
          approval_note: string;
          reviewer: string;
        };
      };
    };
    audit_verification_request: {
      method: "GET";
      href: string;
      expected_fields: Array<string>;
    };
    next_operator_step: string;
  };
  closeout_request_pack: {
    object: "billing_support_action_log_limit_readiness_closeout_request_pack";
    ready_to_close_action_log_ids: Array<string>;
    needs_remediation_action_log_ids: Array<string>;
    remediation_preview_request: {
      method: "GET";
      href: string;
      expected_fields: Array<string>;
    };
    closeout_batch_request: {
      method: "POST";
      endpoint: "/api/billing/support-tickets";
      ready: boolean;
      body_template: {
        action: "apply_closeout_batch";
        support_action: "api_key_limit_readiness_review";
        closeout_status: "ready_to_close";
        select_all_matching: false;
        selected_action_log_ids: Array<string>;
        lead_decision: "close_ready";
        operator_note: string;
      };
    };
    next_operator_step: string;
  };
  next_heartbeat_input: {
    commercial_feature_focus: string;
    current_risks: Array<string>;
    next_api: string;
    next_entrypoint_url: string;
    next_full_slice: string;
    priority_queue: Array<string>;
    verification_commands: Array<string>;
  };
};

export type SupportActionLogLimitReadinessReviewItem = {
  object: "billing_support_action_log_limit_readiness_review_item";
  action_log_id: string;
  apply_status: string;
  close_ticket_allowed: boolean;
  closeout_action: SupportActionLogRow["closeout_action"]["action"];
  closeout_action_href: string;
  closeout_request_body: Record<string, unknown>;
  closeout_verification: {
    object: "billing_support_action_log_limit_readiness_closeout_verification";
    action_log_id: string;
    closeout_status: SupportActionLogRow["closeout_readiness"]["status"];
    ready_for_external_close: boolean;
    external_ticket_action:
      | "attach_readiness_receipt_and_close"
      | "open_remediation_review";
    required_evidence_hrefs: Array<string>;
    missing_required_evidence_hrefs: Array<string>;
    evidence_hrefs: Array<string>;
    remediation_preview_href: string | null;
    closeout_request_body: Record<string, unknown>;
    verification_status: "close_ready" | "review_required";
    next_operator_step: string;
  };
  closeout_status: SupportActionLogRow["closeout_readiness"]["status"];
  created_at: string;
  evidence_hrefs: Array<string>;
  key_limit_summary: {
    active_keys: number;
    budgeted_keys: number;
    byok_excluded_from_limits: number;
    exhausted_budget_keys: number;
    rate_limited_keys: number;
    total_budget_remaining_micro_usd: number;
    total_budget_used_micro_usd: number;
    total_monthly_budget_micro_usd: number;
    unlimited_active_keys: number;
  };
  key_limit_support: {
    next_operator_step: string;
    risk_codes: Array<string>;
    support_ticket_href: string | null;
  };
  missing_required_evidence_hrefs: Array<string>;
  operator_decision:
    | "attach_readiness_receipt_and_close"
    | "review_budget_rpm_byok_controls";
  queue_name: string;
  required_evidence_hrefs: Array<string>;
  review_status: "clear" | "review_required";
  support_action: string | null;
  support_closeout_recommendation: {
    close_ticket_allowed: boolean;
    recommended_next_action: string;
    required_evidence_hrefs: Array<string>;
  };
  next_operator_step: string;
};

type SupportActionLogRetryGuidanceSummary = {
  object: "billing_support_action_log_retry_guidance_summary";
  recommended_action: string;
  retry_allowed: boolean;
  retry_endpoint: string | null;
  readiness_endpoint: string | null;
  support_ticket_endpoint: string | null;
  user_message: string;
  operator_steps: Array<string>;
};

export type SupportCloseoutActionRequestInput = {
  actionLogId: string;
  closeoutAction:
    | "attach_audit_verification"
    | "attach_evidence"
    | "close_ticket"
    | "rerun_apply"
    | null;
  closeoutStatus:
    | "ready_to_close"
    | "dry_run_only"
    | "missing_required_evidence"
    | "missing_audit_verification"
    | null;
  evidenceHrefs: Array<string>;
  operatorNote: string | null;
  requestBody: Record<string, unknown>;
};

export type SupportCloseoutActionReceipt = {
  object: "billing_support_action_log_closeout_receipt";
  id: string;
  action_log_id: string;
  applied_status: "blocked" | "recorded";
  auth_type: string;
  actor_api_key_id: string | null;
  closeout_action:
    | "attach_audit_verification"
    | "attach_evidence"
    | "close_ticket"
    | "rerun_apply";
  closeout_status:
    | "ready_to_close"
    | "dry_run_only"
    | "missing_required_evidence"
    | "missing_audit_verification";
  close_ticket_allowed: boolean;
  evidence_hrefs: Array<string>;
  operator_note: string | null;
  blocked_reasons: Array<string>;
  action_log_href: string;
  closeout_action_href: string;
  source_action_log: SupportActionLogRow;
  next_operator_step: string;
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

export type SupportCloseoutBatchLeadDecision =
  | "attach_audit_verification"
  | "close_ready"
  | "replay_blocked_receipts";

export type SupportCloseoutBatchReplayAuditStatus =
  | "mixed_replay"
  | "no_replay_needed"
  | "replayed_recorded"
  | "unresolved_blocked";

export type SupportCloseoutReplayHandoffDecision =
  | "close_ticket"
  | "hold_ticket";

export type SupportFinalTicketState = "blocked" | "closed" | "held_open";

export type SupportFinalAuditGateStatus =
  | "coverage_required"
  | "empty"
  | "hold_open"
  | "ready_to_close"
  | "repair_required";
export type SupportFinalTicketDecision = "close_ticket" | "hold_ticket";

export type SupportFinalAuditGateClosureVerification = {
  object: "billing.support_ticket_final_audit_gate_closure_verification";
  closeout_log_filter_href: string;
  external_ticket_action:
    | "attach_blocked_gate_receipt"
    | "attach_hold_receipt"
    | "attach_receipt_and_close_ticket"
    | "repair_gate_before_close";
  final_audit_gate_receipt_id: string;
  gate_status: SupportFinalAuditGateStatus;
  ready_for_external_close: boolean;
  required_evidence_hrefs: Array<string>;
  ticket_state: SupportFinalTicketState;
  verification_status:
    | "blocked"
    | "close_ready"
    | "coverage_required"
    | "held_open"
    | "repair_required";
  next_operator_step: string;
};

export type SupportFinalAuditGateExternalTicketActionPacket = {
  object: "billing.support_ticket_final_audit_gate_external_ticket_action_packet";
  action: SupportFinalAuditGateClosureVerification["external_ticket_action"];
  allowed: boolean;
  closeout_log_filter_href: string;
  closeout_receipt_href: string;
  evidence_hrefs: Array<string>;
  final_audit_gate_receipt_id: string;
  ready_for_external_close: boolean;
  ticket_note_template: string;
  ticket_state: SupportFinalTicketState;
  verification_status: SupportFinalAuditGateClosureVerification["verification_status"];
  next_operator_step: string;
};

export type SupportCloseoutAuditSummaryExternalTicketBulkHandoff = {
  object: "billing_support_closeout_audit_summary_external_ticket_bulk_handoff";
  action_packet_count: number;
  allowed_action_count: number;
  close_ticket_count: number;
  hold_ticket_count: number;
  repair_before_close_count: number;
  attach_blocked_count: number;
  evidence_hrefs: Array<string>;
  final_audit_gate_receipt_ids: Array<string>;
  action_rows: Array<{
    object: "billing_support_closeout_audit_summary_external_ticket_action_row";
    rank: number;
    action: SupportFinalAuditGateExternalTicketActionPacket["action"];
    allowed: boolean;
    closeout_log_filter_href: string;
    closeout_receipt_href: string;
    evidence_hrefs: Array<string>;
    final_audit_gate_receipt_id: string;
    ready_for_external_close: boolean;
    source_action_log_id: string;
    source_closeout_log_entry_id: string;
    ticket_note_template: string;
    ticket_state: SupportFinalTicketState;
    verification_status: SupportFinalAuditGateExternalTicketActionPacket["verification_status"];
    next_operator_step: string;
  }>;
  result_receipt_request: {
    object: "billing_support_closeout_audit_summary_external_ticket_result_receipt_request";
    method: "POST";
    href: "/api/billing/support-tickets";
    content_type: "application/json";
    expected_receipt_object: "billing_support_external_ticket_bulk_handoff_result_receipt";
    body: Record<string, unknown>;
    next_operator_step: string;
  };
  ticket_note_templates: Array<string>;
  handoff_text: string;
  next_operator_step: string;
};

export type SupportCloseoutBatchActionRequestInput = {
  appliedStatus: "all" | "blocked" | "recorded";
  closeoutStatus:
    | "all"
    | "ready_to_close"
    | "dry_run_only"
    | "missing_required_evidence"
    | "missing_audit_verification";
  evidenceHrefs: Array<string>;
  leadDecision: SupportCloseoutBatchLeadDecision;
  limit: number;
  operatorNote: string | null;
  requestBody: Record<string, unknown>;
  selectAllMatching: boolean;
  selectedActionLogIds: Array<string>;
  selectedReceiptIds: Array<string>;
  supportAction: string;
};

export type SupportCloseoutBatchActionReceipt = {
  object: "billing_support_closeout_batch_receipt";
  id: string;
  action: "apply_closeout_batch";
  lead_decision: SupportCloseoutBatchLeadDecision;
  requested_count: number;
  recorded_count: number;
  blocked_count: number;
  skipped_count: number;
  max_batch_items: number;
  auth_type: string;
  actor_api_key_id: string | null;
  filters: Record<string, unknown>;
  selected_receipt_ids: Array<string>;
  selected_action_log_ids: Array<string>;
  receipts: Array<SupportCloseoutActionReceipt>;
  skipped: Array<{
    object: "billing_support_closeout_batch_skip";
    closeout_receipt_id: string;
    action_log_id: string;
    reconciliation_status: SupportCloseoutReconciliationEntry["reconciliation_status"];
    reason: string;
  }>;
  next_operator_step: string;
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

export type SupportCloseoutBatchHistoryEntry = {
  object: "billing_support_closeout_batch_history_entry";
  batch_id: string;
  created_at: string;
  lead_decision: SupportCloseoutBatchLeadDecision | "unknown";
  requested_count: number;
  recorded_count: number;
  blocked_count: number;
  skipped_count: number;
  support_action: string;
  selected_receipt_ids: Array<string>;
  selected_action_log_ids: Array<string>;
  child_applied_statuses: Array<string>;
  child_closeout_statuses: Array<string>;
  child_receipt_ids: Array<string>;
  child_receipt_hrefs: Array<string>;
  replay_audit_status: SupportCloseoutBatchReplayAuditStatus;
  replay_recorded_count: number;
  replay_blocked_count: number;
  replayed_source_receipt_ids: Array<string>;
  unresolved_blocked_receipt_ids: Array<string>;
  action_log_hrefs: Array<string>;
  evidence_hrefs: Array<string>;
  operator_notes: Array<string>;
  close_ticket_allowed_count: number;
  next_operator_step: string;
};

export type SupportCloseoutBatchHistory = {
  object: "billing_support_closeout_batch_history";
  generated_at: string;
  auth_type: string;
  actor_api_key_id: string | null;
  account_user_id: string;
  filters: Record<string, unknown>;
  export_hrefs: {
    json: string;
    markdown: string;
    csv: string;
  };
  entries: Array<SupportCloseoutBatchHistoryEntry>;
  summary: {
    total_batches: number;
    total_child_receipts: number;
    recorded_child_receipts: number;
    blocked_child_receipts: number;
    close_ticket_allowed_receipts: number;
    batches_with_blocked_rows: number;
    replayed_recorded_batches: number;
    unresolved_blocked_batches: number;
    mixed_replay_batches: number;
    no_replay_needed_batches: number;
    replay_recorded_child_receipts: number;
    replay_blocked_child_receipts: number;
    unresolved_blocked_child_receipts: number;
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

export type SupportCloseoutLogRow = {
  object: "billing_support_closeout_log_entry";
  id: string;
  action_type: string;
  action_log_id: string;
  applied_status: "blocked" | "recorded";
  auth_type: string;
  actor_api_key_id: string | null;
  closeout_action:
    | "attach_audit_verification"
    | "attach_evidence"
    | "close_ticket"
    | "rerun_apply";
  closeout_status:
    | "ready_to_close"
    | "dry_run_only"
    | "missing_required_evidence"
    | "missing_audit_verification";
  close_ticket_allowed: boolean;
  blocked_reasons: Array<string>;
  evidence_hrefs: Array<string>;
  operator_note: string | null;
  request: Record<string, unknown>;
  final_handoff_receipt_id: string | null;
  final_audit_gate_receipt_id: string | null;
  final_audit_gate_status: SupportFinalAuditGateStatus | null;
  external_ticket_bulk_handoff_result_receipt_id: string | null;
  external_ticket_result_action: string | null;
  external_ticket_source_closeout_log_entry_id: string | null;
  external_ticket_verification_status: string | null;
  ticket_closure_verification: SupportFinalAuditGateClosureVerification | null;
  external_ticket_action_packet: SupportFinalAuditGateExternalTicketActionPacket | null;
  final_ticket_decision: SupportFinalTicketDecision | null;
  final_ticket_state: SupportFinalTicketState | null;
  replay_handoff_decision: SupportCloseoutReplayHandoffDecision | null;
  replay_audit_status: SupportCloseoutBatchReplayAuditStatus | null;
  source_batch_id: string | null;
  source_child_receipt_ids: Array<string>;
  source_closeout_log_entry_ids: Array<string>;
  readiness: SupportActionLogRow["closeout_readiness"];
  created_at: string;
  action_log_href: string;
  closeout_receipt_href: string;
  coverage_repair_request: {
    object: "billing_support_attachment_coverage_repair_request";
    allowed: boolean;
    href: string;
    method: "POST";
    content_type: "application/json";
    expected_receipt_status: "recorded";
    missing_attachment_hrefs: Array<string>;
    required_attachment_hrefs: Array<string>;
    verified_attachment_hrefs: Array<string>;
    body: Record<string, unknown>;
    next_operator_step: string;
  } | null;
  source_action_log: SupportActionLogRow;
  next_operator_step: string;
};

export type SupportCloseoutReconciliationEntry = {
  object: "billing_support_closeout_reconciliation_entry";
  id: string;
  action_log_id: string;
  closeout_receipt_id: string;
  reconciliation_status:
    | "blocked_needs_replay"
    | "close_ready"
    | "dry_run_requires_apply"
    | "evidence_attachment_required"
    | "audit_attachment_required"
    | "rerun_required";
  operator_decision:
    | "attach_receipt_and_close_ticket"
    | "attach_evidence_then_replay"
    | "attach_audit_verification_then_replay"
    | "rerun_non_dry_apply_then_replay"
    | "rerun_apply_then_replay";
  close_ticket_allowed: boolean;
  source_applied_status: "blocked" | "recorded";
  closeout_action: SupportCloseoutLogRow["closeout_action"];
  closeout_status: SupportCloseoutLogRow["closeout_status"];
  blocked_reasons: Array<string>;
  evidence_hrefs: Array<string>;
  action_log_href: string;
  closeout_receipt_href: string;
  execution_control: {
    object: "billing_support_closeout_execution_control";
    allowed: boolean;
    method: "POST";
    href: string;
    content_type: "application/json";
    request_body: Record<string, unknown>;
    expected_receipt_status: "blocked" | "recorded";
    next_operator_step: string;
  };
  source_closeout_log: SupportCloseoutLogRow;
};

export type SupportCloseoutReconciliationGateEvaluation = {
  object: "billing_support_closeout_reconciliation_post_batch_verification_gate_evaluation";
  ready_to_verify: boolean;
  passed: boolean;
  pass_condition: "summary_matches_expected_zero_blockers";
  actual_summary: {
    close_ready: number;
    blocked_needs_replay: number;
    evidence_attachment_required: number;
    audit_attachment_required: number;
  };
  expected_summary: {
    close_ready: number | null;
    blocked_needs_replay: 0;
    evidence_attachment_required: 0;
    audit_attachment_required: 0;
  };
  failed_conditions: Array<
    | "expected_close_ready_missing"
    | "blocked_needs_replay_gt_0"
    | "evidence_attachment_required_gt_0"
    | "audit_attachment_required_gt_0"
    | "close_ready_mismatch"
  >;
  passed_status: "accepted_for_ticket_closeout";
  failed_status: "requires_replay_or_evidence_repair";
  next_operator_step: string;
};

export type SupportCloseoutAuditSummaryRow = {
  object: "billing_support_closeout_audit_summary_row";
  reconciliation_status: SupportCloseoutReconciliationEntry["reconciliation_status"];
  lead_decision:
    | "close_ready"
    | "replay_blocked_receipts"
    | "attach_missing_evidence"
    | "attach_audit_verification"
    | "rerun_non_dry_apply"
    | "rerun_apply";
  total_entries: number;
  close_ticket_allowed_entries: number;
  executable_controls: number;
  blocked_receipts: number;
  recorded_receipts: number;
  missing_evidence_entries: number;
  audit_gap_entries: number;
  final_audit_gate_receipts: number;
  final_audit_gate_ready_to_close: number;
  final_audit_gate_hold_open: number;
  final_audit_gate_coverage_required: number;
  final_audit_gate_repair_required: number;
  final_audit_gate_empty: number;
  final_audit_gate_blocked: number;
  external_ticket_action_packets: number;
  external_ticket_action_allowed: number;
  external_ticket_action_close_ticket: number;
  external_ticket_action_hold_ticket: number;
  external_ticket_action_repair_before_close: number;
  external_ticket_action_attach_blocked: number;
  external_ticket_action_evidence_hrefs: number;
  sample_final_audit_gate_receipt_ids: Array<string>;
  final_audit_gate_receipt_hrefs: Array<string>;
  sample_external_ticket_note_templates: Array<string>;
  sample_receipt_ids: Array<string>;
  closeout_receipt_hrefs: Array<string>;
  action_log_hrefs: Array<string>;
  next_operator_step: string;
};

export type SupportCloseoutAuditSummary = {
  object: "billing_support_closeout_audit_summary";
  generated_at: string;
  auth_type: string;
  actor_api_key_id: string | null;
  account_user_id: string;
  filters: Record<string, unknown>;
  source_reconciliation_href: string;
  export_hrefs: {
    json: string;
    markdown: string;
    csv: string;
  };
  external_ticket_bulk_handoff: SupportCloseoutAuditSummaryExternalTicketBulkHandoff;
  lead_summary: {
    total_receipts: number;
    close_ready_receipts: number;
    blocked_replay_receipts: number;
    evidence_gap_receipts: number;
    audit_gap_receipts: number;
    dry_run_reapply_receipts: number;
    executable_controls: number;
    close_ticket_allowed_receipts: number;
    final_audit_gate_receipts: number;
    final_audit_gate_ready_to_close: number;
    final_audit_gate_hold_open: number;
    final_audit_gate_coverage_required: number;
    final_audit_gate_repair_required: number;
    final_audit_gate_empty: number;
    final_audit_gate_blocked: number;
    unique_final_audit_gate_receipts: number;
    external_ticket_action_packets: number;
    external_ticket_action_allowed: number;
    external_ticket_action_close_ticket: number;
    external_ticket_action_hold_ticket: number;
    external_ticket_action_repair_before_close: number;
    external_ticket_action_attach_blocked: number;
    unique_external_ticket_action_evidence_hrefs: number;
    support_lead_review_required: boolean;
  };
  rows: Array<SupportCloseoutAuditSummaryRow>;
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

export async function recordSupportActionLogForRequest(
  request: Request,
  input: SupportActionLogRecordInput,
) {
  const actor = await readSupportActionLogActor(request);

  if (actor instanceof Response) {
    return actor;
  }

  const id = randomUUID();
  const closeoutReadiness = buildSupportActionLogCloseoutReadiness({
    auditVerificationHref: input.auditVerificationHref,
    dryRun: input.dryRun,
    missingRequiredEvidenceHrefs: input.missingRequiredEvidenceHrefs,
    requiredEvidenceHrefs: input.requiredEvidenceHrefs,
  });

  await db.insert(supportActionLog).values({
    id,
    action: input.action,
    actorApiKeyId: actor.apiKeyId,
    applyStatus: input.applyStatus,
    auditVerificationHref: input.auditVerificationHref,
    auditVerificationStatus: input.auditVerificationStatus,
    authType: actor.authType,
    category: input.category,
    dryRun: input.dryRun,
    evidenceHrefs: JSON.stringify(input.evidenceHrefs),
    missingRequiredEvidenceHrefs: JSON.stringify(
      input.missingRequiredEvidenceHrefs,
    ),
    operatorNote: input.operatorNote,
    queueName: input.queueName,
    receiptJson: JSON.stringify(input.receipt),
    requestItemRank: input.requestItemRank,
    requiredEvidenceHrefs: JSON.stringify(input.requiredEvidenceHrefs),
    severity: input.severity,
    supportAction: input.supportAction,
    userId: actor.userId,
  });

  return {
    id,
    auth_type: actor.authType,
    actor_api_key_id: actor.apiKeyId,
    closeout_readiness: closeoutReadiness,
    closeout_action: buildSupportActionLogCloseoutAction({
      actionLogId: id,
      closeoutReadiness,
      supportAction: input.supportAction,
    }),
    user_id: actor.userId,
  };
}

export async function recordSupportCloseoutForRequest(
  request: Request,
  input: SupportCloseoutActionRequestInput,
): Promise<SupportCloseoutActionReceipt | Response> {
  const actor = await readSupportActionLogActor(request);

  if (actor instanceof Response) {
    return actor;
  }

  const row = await readSupportActionLogRowById({
    actionLogId: input.actionLogId,
    userId: actor.userId,
  });

  if (!row) {
    return openAIError(
      "support action log entry was not found for this account.",
      404,
      "support_action_log_not_found",
      "invalid_request_error",
    );
  }

  const sourceEntry = formatSupportActionLogRow(row);
  const requestedAction =
    input.closeoutAction ?? sourceEntry.closeout_action.action;
  const requestedStatus =
    input.closeoutStatus ?? sourceEntry.closeout_readiness.status;
  const blockedReasons = buildSupportCloseoutBlockedReasons({
    evidenceHrefs: input.evidenceHrefs,
    requestedAction,
    requestedStatus,
    sourceEntry,
  });
  const appliedStatus = blockedReasons.length > 0 ? "blocked" : "recorded";
  const id = randomUUID();

  await db.insert(supportCloseoutLog).values({
    id,
    actionLogId: sourceEntry.id,
    actorApiKeyId: actor.apiKeyId,
    appliedStatus,
    authType: actor.authType,
    blockedReasons: JSON.stringify(blockedReasons),
    closeTicketAllowed: sourceEntry.closeout_readiness.close_ticket_allowed,
    closeoutAction: requestedAction,
    closeoutStatus: requestedStatus,
    evidenceHrefs: JSON.stringify(input.evidenceHrefs),
    operatorNote: input.operatorNote,
    readinessJson: JSON.stringify(sourceEntry.closeout_readiness),
    requestJson: JSON.stringify(input.requestBody),
    userId: actor.userId,
  });

  const actionLogHref = `/api/billing/support-tickets?category=${sourceEntry.category}&severity=${sourceEntry.severity}&support_action=${sourceEntry.support_action ?? "all"}&format=support-action-log&apply_status=${sourceEntry.apply_status}&closeout_status=${sourceEntry.closeout_readiness.status}#${sourceEntry.id}`;

  return {
    object: "billing_support_action_log_closeout_receipt",
    id,
    action_log_id: sourceEntry.id,
    applied_status: appliedStatus,
    auth_type: actor.authType,
    actor_api_key_id: actor.apiKeyId,
    closeout_action: requestedAction,
    closeout_status: requestedStatus,
    close_ticket_allowed: sourceEntry.closeout_readiness.close_ticket_allowed,
    evidence_hrefs: input.evidenceHrefs,
    operator_note: input.operatorNote,
    blocked_reasons: blockedReasons,
    action_log_href: actionLogHref,
    closeout_action_href: sourceEntry.closeout_action.href,
    source_action_log: sourceEntry,
    next_operator_step:
      appliedStatus === "blocked"
        ? "Resolve blocked_reasons, then repost action=apply_closeout_action using source_action_log.closeout_action.request_body."
        : requestedAction === "close_ticket"
          ? "Attach this billing_support_action_log_closeout_receipt to the support ticket and mark the support queue closed."
          : sourceEntry.closeout_action.next_operator_step,
    next_heartbeat_input: {
      commercial_feature_focus: "api_key_risk_support_closeout_receipts",
      next_api: actionLogHref,
      next_entrypoint_url: "/support",
      next_full_slice:
        "Expose support closeout receipt history and close-ticket/reopen evidence exports so operators can audit every support_action_log closeout decision.",
      priority_queue: [
        `closeout_receipt:${appliedStatus}`,
        `closeout_action:${requestedAction}`,
        `closeout_status:${requestedStatus}`,
        `close_ticket_allowed:${String(sourceEntry.closeout_readiness.close_ticket_allowed)}`,
        `action_log_id:${sourceEntry.id}`,
      ],
      current_risks: [
        "Closeout receipts are now durable, but the UI still shows the payload rather than a one-click authenticated closeout action.",
        "Local authenticated runtime smoke still depends on Better Auth session or management-key context.",
        "runtime preflight may fail when localhost, PostgreSQL, or Vite native bindings are unavailable.",
      ],
      verification_commands: [
        "./node_modules/.bin/tsx scripts/check-openapi-contract.ts",
        "./node_modules/.bin/tsx scripts/check-automation-heartbeat-contract.ts",
        "./node_modules/.bin/tsx scripts/check-automation-work-order-parity.ts",
        "./node_modules/.bin/tsx scripts/check-automation-operator-jsonl.ts",
      ],
    },
  };
}

const supportCloseoutBatchMaxItems = 25;

export async function recordSupportCloseoutBatchForRequest(
  request: Request,
  input: SupportCloseoutBatchActionRequestInput,
): Promise<SupportCloseoutBatchActionReceipt | Response> {
  const actor = await readSupportActionLogActor(request);

  if (actor instanceof Response) {
    return actor;
  }

  if (
    input.selectedReceiptIds.length === 0 &&
    input.selectedActionLogIds.length === 0 &&
    !input.selectAllMatching
  ) {
    return openAIError(
      "apply_closeout_batch requires selected_receipt_ids, selected_action_log_ids, or select_all_matching=true.",
      400,
      "support_closeout_batch_selection_required",
      "invalid_request_error",
    );
  }

  const reconciliation = await buildSupportCloseoutReconciliationForRequest(
    request,
    {
      appliedStatus: input.appliedStatus,
      closeoutStatus: input.closeoutStatus,
      limit: Math.min(Math.max(input.limit, 1), 100),
      supportAction: input.supportAction,
    },
  );

  if (reconciliation instanceof Response) {
    return reconciliation;
  }

  const selectedReceiptIds = new Set(input.selectedReceiptIds);
  const selectedActionLogIds = new Set(input.selectedActionLogIds);
  const selectedEntries = reconciliation.entries
    .filter((entry) => {
      if (input.selectAllMatching) {
        return isSupportCloseoutBatchEntryCompatible(input.leadDecision, entry);
      }

      return (
        selectedReceiptIds.has(entry.closeout_receipt_id) ||
        selectedActionLogIds.has(entry.action_log_id)
      );
    })
    .slice(0, supportCloseoutBatchMaxItems);

  if (selectedEntries.length === 0) {
    return openAIError(
      "No closeout reconciliation rows matched the batch selector and lead decision.",
      404,
      "support_closeout_batch_no_matching_rows",
      "invalid_request_error",
    );
  }

  const receipts: Array<SupportCloseoutActionReceipt> = [];
  const skipped: SupportCloseoutBatchActionReceipt["skipped"] = [];
  const batchId = randomUUID();

  for (const entry of selectedEntries) {
    const planned = readSupportCloseoutBatchReplayPlan(
      input.leadDecision,
      entry,
      input.evidenceHrefs,
    );

    if (!planned) {
      skipped.push({
        object: "billing_support_closeout_batch_skip",
        action_log_id: entry.action_log_id,
        closeout_receipt_id: entry.closeout_receipt_id,
        reconciliation_status: entry.reconciliation_status,
        reason: `lead_decision=${input.leadDecision} is not compatible with reconciliation_status=${entry.reconciliation_status}`,
      });
      continue;
    }

    const receipt = await recordSupportCloseoutForRequest(request, {
      actionLogId: entry.action_log_id,
      closeoutAction: planned.closeoutAction,
      closeoutStatus: planned.closeoutStatus,
      evidenceHrefs: planned.evidenceHrefs,
      operatorNote: input.operatorNote,
      requestBody: {
        ...input.requestBody,
        batch_id: batchId,
        batch_lead_decision: input.leadDecision,
        source_closeout_receipt_id: entry.closeout_receipt_id,
        source_reconciliation_status: entry.reconciliation_status,
      },
    });

    if (receipt instanceof Response) {
      return receipt;
    }

    receipts.push(receipt);
  }

  const recordedCount = receipts.filter(
    (receipt) => receipt.applied_status === "recorded",
  ).length;
  const blockedCount = receipts.filter(
    (receipt) => receipt.applied_status === "blocked",
  ).length;
  const selectedReceiptIdValues = selectedEntries.map(
    (entry) => entry.closeout_receipt_id,
  );
  const selectedActionLogIdValues = selectedEntries.map(
    (entry) => entry.action_log_id,
  );
  const nextApi =
    "/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=review_budget&format=support-closeout-batch-history&applied_status=all";

  return {
    object: "billing_support_closeout_batch_receipt",
    id: batchId,
    action: "apply_closeout_batch",
    actor_api_key_id: actor.apiKeyId,
    auth_type: actor.authType,
    blocked_count: blockedCount,
    filters: {
      applied_status: input.appliedStatus,
      closeout_status: input.closeoutStatus,
      limit: input.limit,
      select_all_matching: input.selectAllMatching,
      support_action: input.supportAction,
    },
    lead_decision: input.leadDecision,
    max_batch_items: supportCloseoutBatchMaxItems,
    next_heartbeat_input: {
      commercial_feature_focus:
        "api_key_risk_support_closeout_batch_history_replay_post",
      current_risks: [
        "Batch closeout apply receipts are now API-backed, Support-page submitted, grouped by persisted batch_id, exportable, and visible from the Support page inline history board.",
        "Support leads can see blocked batch rows, but the history board still needs a direct replay POST path that pre-fills evidence and records replay receipts from a selected batch row.",
        "runtime preflight may fail when localhost, PostgreSQL, or Vite native bindings are unavailable.",
      ],
      next_api: nextApi,
      next_entrypoint_url: "/support",
      next_full_slice:
        "Add a guarded Support-page replay action from each blocked batch-history row that pre-fills evidence, posts the corrected closeout action, and refreshes batch history.",
      priority_queue: [
        `batch_receipt:${batchId}`,
        `lead_decision:${input.leadDecision}`,
        `recorded_count:${recordedCount}`,
        `blocked_count:${blockedCount}`,
        `skipped_count:${skipped.length}`,
        "support_closeout_batch_history_replay_post",
        ...selectedReceiptIdValues.slice(0, 10).map((id) => `receipt:${id}`),
      ],
      verification_commands: [
        "./node_modules/.bin/tsx scripts/smoke/support-closeout-http.ts --json",
        "./node_modules/.bin/tsx scripts/check-openapi-contract.ts",
        "./node_modules/.bin/tsx scripts/check-automation-heartbeat-contract.ts",
        "./node_modules/.bin/tsx scripts/check-automation-work-order-parity.ts",
      ],
    },
    next_operator_step:
      recordedCount > 0
        ? "Attach billing_support_closeout_batch_receipt plus child receipt ids to the support ticket, then close or replay rows according to each child receipt status."
        : "Resolve skipped or blocked rows before closing support tickets from this batch.",
    receipts,
    recorded_count: recordedCount,
    requested_count: selectedEntries.length,
    selected_action_log_ids: selectedActionLogIdValues,
    selected_receipt_ids: selectedReceiptIdValues,
    skipped,
    skipped_count: skipped.length,
  };
}

export async function buildSupportCloseoutBatchHistoryForRequest(
  request: Request,
  input: {
    appliedStatus?: string | null;
    closeoutStatus?: string | null;
    limit?: number;
    replayAuditStatus?: string | null;
    supportAction?: string | null;
  },
): Promise<SupportCloseoutBatchHistory | Response> {
  const closeoutLog = await listSupportCloseoutLogForRequest(request, input);

  if (closeoutLog instanceof Response) {
    return closeoutLog;
  }

  const replayAuditStatus = readSupportCloseoutBatchReplayAuditStatus(
    input.replayAuditStatus,
  );
  const allEntries = buildSupportCloseoutBatchHistoryEntries(
    closeoutLog.entries,
  );
  const entries =
    replayAuditStatus === "all"
      ? allEntries
      : allEntries.filter(
          (entry) => entry.replay_audit_status === replayAuditStatus,
        );
  const limit = Math.min(Math.max(input.limit ?? 50, 1), 100);
  const baseHref = buildSupportCloseoutBatchHistoryHref({
    appliedStatus: String(closeoutLog.filters.applied_status ?? "all"),
    closeoutStatus: String(closeoutLog.filters.closeout_status ?? "all"),
    format: "support-closeout-batch-history",
    limit,
    replayAuditStatus,
    supportAction: String(closeoutLog.filters.support_action ?? "all"),
  });

  return {
    object: "billing_support_closeout_batch_history",
    generated_at: new Date().toISOString(),
    auth_type: closeoutLog.auth_type,
    actor_api_key_id: closeoutLog.actor_api_key_id,
    account_user_id: closeoutLog.account_user_id,
    filters: {
      ...closeoutLog.filters,
      replay_audit_status: replayAuditStatus,
    },
    export_hrefs: {
      json: baseHref,
      markdown: baseHref.replace(
        "format=support-closeout-batch-history",
        "format=support-closeout-batch-history-markdown",
      ),
      csv: baseHref.replace(
        "format=support-closeout-batch-history",
        "format=support-closeout-batch-history-csv",
      ),
    },
    entries,
    summary: {
      total_batches: entries.length,
      total_child_receipts: entries.reduce(
        (sum, entry) => sum + entry.requested_count,
        0,
      ),
      recorded_child_receipts: entries.reduce(
        (sum, entry) => sum + entry.recorded_count,
        0,
      ),
      blocked_child_receipts: entries.reduce(
        (sum, entry) => sum + entry.blocked_count,
        0,
      ),
      close_ticket_allowed_receipts: entries.reduce(
        (sum, entry) => sum + entry.close_ticket_allowed_count,
        0,
      ),
      batches_with_blocked_rows: entries.filter(
        (entry) => entry.blocked_count > 0,
      ).length,
      replayed_recorded_batches: entries.filter(
        (entry) => entry.replay_audit_status === "replayed_recorded",
      ).length,
      unresolved_blocked_batches: entries.filter(
        (entry) => entry.replay_audit_status === "unresolved_blocked",
      ).length,
      mixed_replay_batches: entries.filter(
        (entry) => entry.replay_audit_status === "mixed_replay",
      ).length,
      no_replay_needed_batches: entries.filter(
        (entry) => entry.replay_audit_status === "no_replay_needed",
      ).length,
      replay_recorded_child_receipts: entries.reduce(
        (sum, entry) => sum + entry.replay_recorded_count,
        0,
      ),
      replay_blocked_child_receipts: entries.reduce(
        (sum, entry) => sum + entry.replay_blocked_count,
        0,
      ),
      unresolved_blocked_child_receipts: entries.reduce(
        (sum, entry) => sum + entry.unresolved_blocked_receipt_ids.length,
        0,
      ),
    },
    next_heartbeat_input: {
      commercial_feature_focus:
        "api_key_risk_support_closeout_batch_history_replay_audit",
      next_api: baseHref,
      next_entrypoint_url: "/support",
      next_full_slice:
        "Add replay-audit status to support ticket closeout exports and hosted browser smoke so operators can attach replay outcome evidence before queue closeout.",
      priority_queue: [
        `support_closeout_batch_history_replay_audit:${replayAuditStatus}`,
        `replayed_recorded_batches:${entries.filter((entry) => entry.replay_audit_status === "replayed_recorded").length}`,
        `unresolved_blocked_batches:${entries.filter((entry) => entry.replay_audit_status === "unresolved_blocked" || entry.replay_audit_status === "mixed_replay").length}`,
        "support_closeout_replay_audit_ticket_export",
      ],
      current_risks: [
        "Batch closeout history now groups replay receipts, but operators still need ticket/export templates that put replay_audit_status in the closeout handoff.",
        "Existing batch receipts created before this slice may lack batch_id and will remain visible only in child closeout-log history.",
        "runtime preflight may fail on Vite/Rolldown native binding even when database-backed support smoke passes.",
      ],
      verification_commands: [
        "./node_modules/.bin/tsx scripts/smoke/support-closeout-http.ts --json",
        "./node_modules/.bin/tsx scripts/check-openapi-contract.ts",
        "./node_modules/.bin/tsx scripts/check-automation-heartbeat-contract.ts",
        "./node_modules/.bin/tsx scripts/check-automation-work-order-parity.ts",
      ],
    },
  };
}

export async function listSupportActionLogForRequest(
  request: Request,
  input: {
    actionLogId?: string | null;
    applyStatus?: string | null;
    closeoutStatus?: string | null;
    limit?: number;
    productionLaunchStatus?: string | null;
    redactionStatus?: string | null;
    retryAction?: string | null;
    retryAllowed?: string | null;
    supportAction?: string | null;
  },
) {
  const actor = await readSupportActionLogActor(request);

  if (actor instanceof Response) {
    return actor;
  }

  const conditions = [eq(supportActionLog.userId, actor.userId)];

  if (input.actionLogId && input.actionLogId !== "all") {
    conditions.push(eq(supportActionLog.id, input.actionLogId));
  }

  if (input.supportAction && input.supportAction !== "all") {
    conditions.push(eq(supportActionLog.supportAction, input.supportAction));
  }

  if (input.applyStatus && input.applyStatus !== "all") {
    conditions.push(eq(supportActionLog.applyStatus, input.applyStatus));
  }

  const limit = Math.min(Math.max(input.limit ?? 50, 1), 100);
  const dbLimit =
    (input.closeoutStatus && input.closeoutStatus !== "all") ||
    (input.productionLaunchStatus && input.productionLaunchStatus !== "all") ||
    (input.redactionStatus && input.redactionStatus !== "all") ||
    (input.retryAction && input.retryAction !== "all") ||
    (input.retryAllowed && input.retryAllowed !== "all")
      ? 100
      : limit;

  const rows = await db
    .select({
      action: supportActionLog.action,
      applyStatus: supportActionLog.applyStatus,
      auditVerificationHref: supportActionLog.auditVerificationHref,
      auditVerificationStatus: supportActionLog.auditVerificationStatus,
      authType: supportActionLog.authType,
      category: supportActionLog.category,
      createdAt: supportActionLog.createdAt,
      dryRun: supportActionLog.dryRun,
      evidenceHrefs: supportActionLog.evidenceHrefs,
      id: supportActionLog.id,
      missingRequiredEvidenceHrefs:
        supportActionLog.missingRequiredEvidenceHrefs,
      operatorNote: supportActionLog.operatorNote,
      queueName: supportActionLog.queueName,
      receiptJson: supportActionLog.receiptJson,
      requestItemRank: supportActionLog.requestItemRank,
      requiredEvidenceHrefs: supportActionLog.requiredEvidenceHrefs,
      severity: supportActionLog.severity,
      supportAction: supportActionLog.supportAction,
    })
    .from(supportActionLog)
    .where(and(...conditions))
    .orderBy(desc(supportActionLog.createdAt))
    .limit(dbLimit);

  const entries = filterSupportActionLogEntriesForRequest(
    rows.map(formatSupportActionLogRow),
    {
      closeoutStatus: input.closeoutStatus,
      limit,
      productionLaunchStatus: input.productionLaunchStatus,
      redactionStatus: input.redactionStatus,
      retryAction: input.retryAction,
      retryAllowed: input.retryAllowed,
    },
  );

  return {
    object: "billing_support_action_log",
    generated_at: new Date().toISOString(),
    auth_type: actor.authType,
    actor_api_key_id: actor.apiKeyId,
    account_user_id: actor.userId,
    filters: {
      action_log_id: input.actionLogId ?? "all",
      apply_status: input.applyStatus ?? "all",
      closeout_status: input.closeoutStatus ?? "all",
      limit,
      production_launch_status: input.productionLaunchStatus ?? "all",
      redaction_status: input.redactionStatus ?? "all",
      retry_action: input.retryAction ?? "all",
      retry_allowed: input.retryAllowed ?? "all",
      support_action: input.supportAction ?? "all",
    },
    entries,
    summary: {
      total_entries: entries.length,
      dry_run_entries: entries.filter((entry) => entry.dry_run).length,
      recorded_entries: entries.filter((entry) => !entry.dry_run).length,
      closeout_ready_entries: entries.filter(
        (entry) => entry.closeout_readiness.close_ticket_allowed,
      ).length,
      missing_required_evidence_entries: entries.filter(
        (entry) =>
          entry.closeout_readiness.status === "missing_required_evidence",
      ).length,
      missing_audit_verification_entries: entries.filter(
        (entry) =>
          entry.closeout_readiness.status === "missing_audit_verification",
      ).length,
      redacted_secret_entries: entries.filter(
        (entry) => entry.redaction_summary.redaction_status === "redacted",
      ).length,
      clean_secret_entries: entries.filter(
        (entry) => entry.redaction_summary.redaction_status === "clean",
      ).length,
      retry_guidance_entries: entries.filter((entry) => entry.retry_guidance)
        .length,
      retry_allowed_entries: entries.filter(
        (entry) => entry.retry_guidance?.retry_allowed === true,
      ).length,
      retry_refresh_session_entries: entries.filter(
        (entry) =>
          entry.retry_guidance?.recommended_action === "refresh_session",
      ).length,
      retry_create_key_entries: entries.filter(
        (entry) =>
          entry.retry_guidance?.recommended_action === "retry_create_key",
      ).length,
      retry_check_readiness_entries: entries.filter(
        (entry) =>
          entry.retry_guidance?.recommended_action === "check_readiness",
      ).length,
    },
    next_heartbeat_input: {
      commercial_feature_focus:
        "api_key_create_failure_retry_guidance_action_log",
      next_api:
        "/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=api_key_create_failure&format=support-action-log&apply_status=recorded&retry_allowed=true",
      next_entrypoint_url: "/support",
      next_full_slice:
        "Add operator close/hold apply receipts for API key create failure retry-guidance queues after support confirms retry outcome.",
      verification_commands: [
        "./node_modules/.bin/tsx scripts/check-openapi-contract.ts",
        "./node_modules/.bin/tsx scripts/check-automation-heartbeat-contract.ts",
        "./node_modules/.bin/tsx scripts/check-automation-work-order-parity.ts",
      ],
    },
  };
}

export async function readLatestApiKeyProductionProbeEvidenceForUser(
  userId: string,
): Promise<ApiKeyProductionProbeEvidence> {
  const rows = await db
    .select({
      createdAt: supportActionLog.createdAt,
      evidenceHrefs: supportActionLog.evidenceHrefs,
      id: supportActionLog.id,
      receiptJson: supportActionLog.receiptJson,
      supportAction: supportActionLog.supportAction,
    })
    .from(supportActionLog)
    .where(
      and(
        eq(supportActionLog.userId, userId),
        eq(supportActionLog.applyStatus, "recorded"),
        inArray(supportActionLog.supportAction, [
          "api_key_authenticated_smoke",
          "api_key_models_probe_failure",
        ]),
      ),
    )
    .orderBy(desc(supportActionLog.createdAt))
    .limit(50);

  return buildLatestApiKeyProductionProbeEvidence(rows);
}

export function buildLatestApiKeyProductionProbeEvidence(
  rows: Array<{
    createdAt: Date | string;
    evidenceHrefs: Array<string> | string | null;
    id: string;
    receiptJson: unknown;
    supportAction: string | null;
  }>,
): ApiKeyProductionProbeEvidence {
  for (const row of rows) {
    const receipt = readApiKeyProductionProbeReceipt(row.receiptJson);

    if (!receipt) continue;

    const smokeResult = readApiKeyProductionRecord(receipt.smoke_result);
    const smokeEvidence = evaluateApiKeyAuthenticatedSmokeEvidence(smokeResult);

    if (
      row.supportAction === "api_key_authenticated_smoke" &&
      receipt.smoke_status === "passed" &&
      smokeEvidence.modelsProbeEvidenceReady
    ) {
      const modelsProbeStep = readApiKeyProductionProbeStep(smokeResult);
      const fullLaunchEvidenceReady =
        smokeEvidence.status === "passed" &&
        readApiKeyAuthenticatedSmokeLaunchEvidenceAllowed(receipt);
      const firstChatEvidence = fullLaunchEvidenceReady
        ? readApiKeyProductionFirstChatEvidence(receipt)
        : buildApiKeyProductionDefaultFirstChatEvidence(
            "missing",
            "Record a complete, internally consistent authenticated smoke receipt before production launch.",
          );
      const firstChatDebitEvidence = fullLaunchEvidenceReady
        ? readApiKeyProductionFirstChatDebitEvidence(receipt)
        : buildApiKeyProductionDefaultFirstChatDebitEvidence(
            "Record a complete, internally consistent authenticated smoke receipt with debit evidence before production launch.",
          );
      const evidenceHref =
        readApiKeyProductionFirstString(row.evidenceHrefs) ??
        "/api/billing/support-tickets?format=support-action-log&support_action=api_key_authenticated_smoke&apply_status=recorded";

      return {
        object: "dashboard_api_key_production_probe_evidence",
        action_log_id: row.id,
        api_key_id: readApiKeyProductionString(smokeResult?.api_key_id),
        checked_at:
          readApiKeyProductionString(smokeResult?.checked_at) ??
          readApiKeyProductionCreatedAt(row.createdAt),
        evidence_href: evidenceHref,
        first_chat_completion_satisfied: firstChatEvidence.evidence_ready,
        first_chat_evidence: firstChatEvidence,
        first_chat_debit_evidence: firstChatDebitEvidence,
        key_last4: readApiKeyProductionString(smokeResult?.key_last4),
        model_count: readApiKeyProductionNumber(
          modelsProbeStep?.model_count ?? smokeResult?.model_count,
        ),
        next_operator_step:
          "Authenticated Dashboard create-key smoke passed; /api/keys can treat the /v1/models production probe as satisfied.",
        source: "api_key_authenticated_smoke",
        status: "passed",
      };
    }

    if (row.supportAction === "api_key_models_probe_failure") {
      const probeReceipt = readApiKeyProductionRecord(receipt.probe_receipt);

      if (probeReceipt?.ok !== true) continue;

      const supportHandoff = readApiKeyProductionRecord(
        probeReceipt.support_handoff,
      );
      const evidenceHref =
        readApiKeyProductionFirstString(row.evidenceHrefs) ??
        "/api/billing/support-tickets?format=support-action-log&support_action=api_key_models_probe_failure&apply_status=recorded";

      return {
        object: "dashboard_api_key_production_probe_evidence",
        action_log_id: row.id,
        api_key_id: readApiKeyProductionString(supportHandoff?.api_key_id),
        checked_at:
          readApiKeyProductionString(probeReceipt.checked_at) ??
          readApiKeyProductionCreatedAt(row.createdAt),
        evidence_href: evidenceHref,
        first_chat_completion_satisfied: false,
        first_chat_evidence: buildApiKeyProductionDefaultFirstChatEvidence(
          "not_applicable",
          "A replayed /v1/models probe cannot prove the first /v1/chat/completions response; run the Dashboard first chat smoke before production launch.",
        ),
        first_chat_debit_evidence:
          buildApiKeyProductionDefaultFirstChatDebitEvidence(
            "A replayed /v1/models probe cannot prove the first wallet-impacting chat debit; run the Dashboard first chat smoke before production launch.",
          ),
        key_last4: readApiKeyProductionString(supportHandoff?.key_last4),
        model_count: readApiKeyProductionNumber(probeReceipt.model_count),
        next_operator_step:
          "A replayed /v1/models probe succeeded; attach this action-log receipt as launch evidence.",
        source: "api_key_models_probe_failure",
        status: "passed",
      };
    }
  }

  return {
    object: "dashboard_api_key_production_probe_evidence",
    action_log_id: null,
    api_key_id: null,
    checked_at: null,
    evidence_href: null,
    first_chat_completion_satisfied: false,
    first_chat_evidence: buildApiKeyProductionDefaultFirstChatEvidence(
      "missing",
      "Create a key and run the Dashboard first chat smoke so support can attach /v1/chat/completions evidence.",
    ),
    first_chat_debit_evidence:
      buildApiKeyProductionDefaultFirstChatDebitEvidence(
        "Create a key and run the Dashboard first chat smoke so support can attach generation, usage cost, and post-debit credit evidence.",
      ),
    key_last4: null,
    model_count: null,
    next_operator_step:
      "Create a Dashboard API key, run GET /v1/models with the one-time plaintext key, then record a sanitized support-action-log receipt.",
    source: "none",
    status: "pending",
  };
}

function readApiKeyAuthenticatedSmokeLaunchEvidenceAllowed(
  receipt: Record<string, unknown>,
) {
  const launchEvidence = readApiKeyProductionRecord(
    receipt.production_launch_evidence,
  );

  if (!launchEvidence) {
    return false;
  }

  const smokeResult = readApiKeyProductionRecord(receipt.smoke_result);
  const smokeEvidence = evaluateApiKeyAuthenticatedSmokeEvidence(smokeResult);
  const firstChatEvidence = readApiKeyProductionFirstChatEvidence(receipt);
  const firstChatDebitEvidence =
    readApiKeyProductionFirstChatDebitEvidence(receipt);
  const blockerCodes = launchEvidence.blocker_codes;

  return (
    receipt.object === "billing_support_api_key_authenticated_smoke_receipt" &&
    launchEvidence.object ===
      "billing_support_api_key_authenticated_smoke_launch_evidence" &&
    receipt.smoke_status === "passed" &&
    smokeEvidence.status === "passed" &&
    firstChatEvidence.evidence_ready &&
    firstChatDebitEvidence.evidence_ready &&
    Array.isArray(blockerCodes) &&
    blockerCodes.length === 0 &&
    launchEvidence.status === "ready_for_launch" &&
    launchEvidence.launch_evidence_allowed === true
  );
}

function readApiKeyProductionFirstChatDebitEvidence(
  receipt: Record<string, unknown>,
): ApiKeyProductionProbeEvidence["first_chat_debit_evidence"] {
  const smokeResult = readApiKeyProductionRecord(receipt.smoke_result);
  const firstChatStep = readApiKeyProductionFirstChatStep(smokeResult);
  const debitEvidence = readApiKeyProductionRecord(
    firstChatStep?.debit_evidence,
  );
  const generationId =
    readApiKeyProductionString(firstChatStep?.generation_id) ??
    readApiKeyProductionString(debitEvidence?.generation_id);
  const usageCostMicroUsd =
    readApiKeyProductionNumber(firstChatStep?.usage_cost_micro_usd) ??
    readApiKeyProductionNumber(debitEvidence?.cost_micro_usd);
  const creditsBalanceAfterMicroUsd =
    readApiKeyProductionNumber(
      firstChatStep?.credits_balance_after_micro_usd,
    ) ??
    readApiKeyProductionNumber(
      debitEvidence?.credits_balance_after_micro_usd,
    );
  const usageCostPresent =
    debitEvidence?.usage_cost_present === true ||
    usageCostMicroUsd !== null;
  const walletBalanceHeaderPresent =
    debitEvidence?.wallet_balance_header_present === true ||
    creditsBalanceAfterMicroUsd !== null;
  const generationHref = generationId
    ? buildDashboardGenerationEvidenceHref(generationId)
    : readApiKeyProductionString(firstChatStep?.usage_snapshot_href);
  const creditsHref =
    readApiKeyProductionString(firstChatStep?.credits_snapshot_href) ??
    "/credits";
  const billingLedgerHref =
    readApiKeyProductionString(firstChatStep?.billing_ledger_href) ??
    "/api/billing/ledger?type=debit&limit=10&offset=0";
  const evidenceReady =
    generationId !== null &&
    usageCostMicroUsd !== null &&
    creditsBalanceAfterMicroUsd !== null;

  return {
    object: "dashboard_api_key_production_first_chat_debit_evidence",
    billing_ledger_href: billingLedgerHref,
    credits_balance_after_micro_usd: creditsBalanceAfterMicroUsd,
    credits_href: creditsHref,
    evidence_ready: evidenceReady,
    generation_href: generationHref,
    generation_id: generationId,
    next_operator_step: evidenceReady
      ? "First chat usage and wallet debit evidence is attached to the authenticated smoke receipt."
      : "Run the Dashboard Test first chat action until it records generation id, usage cost, and post-debit credit balance.",
    usage_cost_micro_usd: usageCostMicroUsd,
    usage_cost_present: usageCostPresent,
    wallet_balance_header_present: walletBalanceHeaderPresent,
  };
}

function readApiKeyProductionFirstChatEvidence(
  receipt: Record<string, unknown>,
): ApiKeyProductionProbeEvidence["first_chat_evidence"] {
  const smokeResult = readApiKeyProductionRecord(receipt.smoke_result);
  const firstChatStep = readApiKeyProductionFirstChatStep(smokeResult);
  const status = readApiKeyProductionFirstChatStatus(
    firstChatStep?.status,
  );
  const endpoint = readApiKeyProductionString(firstChatStep?.endpoint);
  const expectedObject = readApiKeyProductionString(
    firstChatStep?.expected_object,
  );
  const statusText =
    readApiKeyProductionString(firstChatStep?.status_text) ?? "";
  const usageEvidencePresent =
    firstChatStep?.usage_present === true ||
    statusText.toLowerCase().includes("usage present");
  const evidenceReady =
    (status === "passed" &&
      endpoint === "/v1/chat/completions" &&
      expectedObject === "chat.completion");

  return {
    object: "dashboard_api_key_production_first_chat_evidence",
    endpoint,
    evidence_ready: evidenceReady,
    expected_object: expectedObject,
    next_operator_step: evidenceReady
      ? "First /v1/chat/completions evidence is attached to the authenticated smoke receipt."
      : "Run the Dashboard Test first chat action and record a sanitized authenticated smoke receipt before production launch.",
    status,
    usage_evidence_present: usageEvidencePresent,
  };
}

function buildApiKeyProductionDefaultFirstChatEvidence(
  status: "missing" | "not_applicable",
  nextOperatorStep: string,
): ApiKeyProductionProbeEvidence["first_chat_evidence"] {
  return {
    object: "dashboard_api_key_production_first_chat_evidence",
    endpoint: null,
    evidence_ready: false,
    expected_object: null,
    next_operator_step: nextOperatorStep,
    status,
    usage_evidence_present: false,
  };
}

function buildApiKeyProductionDefaultFirstChatDebitEvidence(
  nextOperatorStep: string,
): ApiKeyProductionProbeEvidence["first_chat_debit_evidence"] {
  return {
    object: "dashboard_api_key_production_first_chat_debit_evidence",
    billing_ledger_href: null,
    credits_balance_after_micro_usd: null,
    credits_href: null,
    evidence_ready: false,
    generation_href: null,
    generation_id: null,
    next_operator_step: nextOperatorStep,
    usage_cost_micro_usd: null,
    usage_cost_present: false,
    wallet_balance_header_present: false,
  };
}

function readApiKeyProductionFirstChatStatus(value: unknown) {
  return value === "passed" ||
    value === "failed" ||
    value === "blocked" ||
    value === "missing" ||
    value === "not_applicable"
    ? value
    : "missing";
}

function readApiKeyProductionProbeReceipt(value: unknown) {
  if (typeof value === "string") {
    try {
      return readApiKeyProductionRecord(JSON.parse(value));
    } catch {
      return null;
    }
  }

  return readApiKeyProductionRecord(value);
}

function readApiKeyProductionRecord(
  value: unknown,
): Record<string, unknown> | null {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function readApiKeyProductionProbeStep(
  smokeResult: Record<string, unknown> | null,
) {
  const steps = Array.isArray(smokeResult?.steps) ? smokeResult.steps : [];

  return (
    steps
      .map(readApiKeyProductionRecord)
      .find((step) => step?.name === "models_probe") ?? null
  );
}

function readApiKeyProductionFirstChatStep(
  smokeResult: Record<string, unknown> | null,
) {
  const steps = Array.isArray(smokeResult?.steps) ? smokeResult.steps : [];

  return (
    steps
      .map(readApiKeyProductionRecord)
      .find((step) => step?.name === "first_chat_completion") ?? null
  );
}

function readApiKeyProductionFirstString(value: unknown) {
  const values =
    typeof value === "string" || value === null
      ? readJsonStringArray(value)
      : Array.isArray(value)
        ? value.filter((item): item is string => typeof item === "string")
        : [];

  return values[0] ?? null;
}

function readApiKeyProductionString(value: unknown) {
  return typeof value === "string" && value.length > 0 ? value : null;
}

function readApiKeyProductionNumber(value: unknown) {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function readApiKeyProductionCreatedAt(value: Date | string) {
  return value instanceof Date ? value.toISOString() : value;
}

export async function listSupportCloseoutLogForRequest(
  request: Request,
  input: {
    actionType?: string | null;
    appliedStatus?: string | null;
    closeoutStatus?: string | null;
    finalHandoffReceiptId?: string | null;
    finalAuditGateReceiptId?: string | null;
    finalAuditGateStatus?: string | null;
    finalTicketDecision?: string | null;
    finalTicketState?: string | null;
    limit?: number;
    replayHandoffDecision?: string | null;
    supportAction?: string | null;
  },
) {
  const actor = await readSupportActionLogActor(request);

  if (actor instanceof Response) {
    return actor;
  }

  const conditions = [eq(supportCloseoutLog.userId, actor.userId)];

  if (input.appliedStatus && input.appliedStatus !== "all") {
    conditions.push(eq(supportCloseoutLog.appliedStatus, input.appliedStatus));
  }

  if (input.closeoutStatus && input.closeoutStatus !== "all") {
    conditions.push(
      eq(supportCloseoutLog.closeoutStatus, input.closeoutStatus),
    );
  }

  const limit = Math.min(Math.max(input.limit ?? 50, 1), 100);
  const dbLimit =
    (input.actionType && input.actionType !== "all") ||
    (input.supportAction && input.supportAction !== "all") ||
    (input.replayHandoffDecision && input.replayHandoffDecision !== "all") ||
    (input.finalHandoffReceiptId && input.finalHandoffReceiptId !== "all") ||
    (input.finalAuditGateReceiptId &&
      input.finalAuditGateReceiptId !== "all") ||
    (input.finalAuditGateStatus && input.finalAuditGateStatus !== "all") ||
    (input.finalTicketDecision && input.finalTicketDecision !== "all") ||
    (input.finalTicketState && input.finalTicketState !== "all")
      ? 100
      : limit;

  const rows = await db
    .select({
      actionLogId: supportCloseoutLog.actionLogId,
      actorApiKeyId: supportCloseoutLog.actorApiKeyId,
      appliedStatus: supportCloseoutLog.appliedStatus,
      authType: supportCloseoutLog.authType,
      blockedReasons: supportCloseoutLog.blockedReasons,
      closeTicketAllowed: supportCloseoutLog.closeTicketAllowed,
      closeoutAction: supportCloseoutLog.closeoutAction,
      closeoutStatus: supportCloseoutLog.closeoutStatus,
      createdAt: supportCloseoutLog.createdAt,
      evidenceHrefs: supportCloseoutLog.evidenceHrefs,
      id: supportCloseoutLog.id,
      operatorNote: supportCloseoutLog.operatorNote,
      readinessJson: supportCloseoutLog.readinessJson,
      requestJson: supportCloseoutLog.requestJson,
    })
    .from(supportCloseoutLog)
    .where(and(...conditions))
    .orderBy(desc(supportCloseoutLog.createdAt))
    .limit(dbLimit);

  const maybeEntries = await Promise.all(
    rows.map(async (row) => {
      const sourceRow = await readSupportActionLogRowById({
        actionLogId: row.actionLogId,
        userId: actor.userId,
      });

      if (!sourceRow) {
        return null;
      }

      const sourceEntry = formatSupportActionLogRow(sourceRow);

      if (
        input.supportAction &&
        input.supportAction !== "all" &&
        sourceEntry.support_action !== input.supportAction
      ) {
        return null;
      }

      return formatSupportCloseoutLogRow({
        row,
        sourceEntry,
      });
    }),
  );

  const replayHandoffDecision = readSupportCloseoutReplayHandoffDecision(
    input.replayHandoffDecision,
  );
  const actionType = readOptionalFilterString(input.actionType);
  const finalHandoffReceiptId = readOptionalFilterString(
    input.finalHandoffReceiptId,
  );
  const finalAuditGateReceiptId = readOptionalFilterString(
    input.finalAuditGateReceiptId,
  );
  const finalAuditGateStatus = readSupportFinalAuditGateStatus(
    input.finalAuditGateStatus,
  );
  const finalTicketDecision = readSupportFinalTicketDecision(
    input.finalTicketDecision,
  );
  const finalTicketState = readSupportFinalTicketState(input.finalTicketState);
  const entries = maybeEntries
    .filter(isSupportCloseoutLogRow)
    .filter((entry) => actionType === "all" || entry.action_type === actionType)
    .filter(
      (entry) =>
        replayHandoffDecision === "all" ||
        entry.replay_handoff_decision === replayHandoffDecision,
    )
    .filter(
      (entry) =>
        finalTicketDecision === "all" ||
        entry.final_ticket_decision === finalTicketDecision,
    )
    .filter(
      (entry) =>
        finalAuditGateReceiptId === "all" ||
        entry.final_audit_gate_receipt_id === finalAuditGateReceiptId,
    )
    .filter(
      (entry) =>
        finalAuditGateStatus === "all" ||
        entry.final_audit_gate_status === finalAuditGateStatus,
    )
    .filter(
      (entry) =>
        finalHandoffReceiptId === "all" ||
        entry.final_handoff_receipt_id === finalHandoffReceiptId,
    )
    .filter(
      (entry) =>
        finalTicketState === "all" ||
        entry.final_ticket_state === finalTicketState,
    )
    .slice(0, limit);

  return {
    object: "billing_support_closeout_log",
    generated_at: new Date().toISOString(),
    auth_type: actor.authType,
    actor_api_key_id: actor.apiKeyId,
    account_user_id: actor.userId,
    filters: {
      action_type: actionType,
      applied_status: input.appliedStatus ?? "all",
      closeout_status: input.closeoutStatus ?? "all",
      final_audit_gate_receipt_id: finalAuditGateReceiptId,
      final_audit_gate_status: finalAuditGateStatus,
      final_handoff_receipt_id: finalHandoffReceiptId,
      final_ticket_decision: finalTicketDecision,
      final_ticket_state: finalTicketState,
      limit,
      replay_handoff_decision: replayHandoffDecision,
      support_action: input.supportAction ?? "all",
    },
    entries,
    summary: {
      total_entries: entries.length,
      attachment_coverage_entries: entries.filter(
        (entry) =>
          entry.action_type === "record_final_timeline_attachment_coverage",
      ).length,
      attachment_coverage_recorded_entries: entries.filter(
        (entry) =>
          entry.action_type === "record_final_timeline_attachment_coverage" &&
          entry.applied_status === "recorded",
      ).length,
      attachment_coverage_blocked_entries: entries.filter(
        (entry) =>
          entry.action_type === "record_final_timeline_attachment_coverage" &&
          entry.applied_status === "blocked",
      ).length,
      recorded_entries: entries.filter(
        (entry) => entry.applied_status === "recorded",
      ).length,
      blocked_entries: entries.filter(
        (entry) => entry.applied_status === "blocked",
      ).length,
      close_ticket_entries: entries.filter(
        (entry) => entry.closeout_action === "close_ticket",
      ).length,
      evidence_attachment_entries: entries.filter(
        (entry) => entry.closeout_action === "attach_evidence",
      ).length,
      audit_attachment_entries: entries.filter(
        (entry) => entry.closeout_action === "attach_audit_verification",
      ).length,
      rerun_apply_entries: entries.filter(
        (entry) => entry.closeout_action === "rerun_apply",
      ).length,
      replay_handoff_entries: entries.filter(
        (entry) => entry.replay_handoff_decision !== null,
      ).length,
      replay_handoff_close_ticket_entries: entries.filter(
        (entry) => entry.replay_handoff_decision === "close_ticket",
      ).length,
      replay_handoff_hold_ticket_entries: entries.filter(
        (entry) => entry.replay_handoff_decision === "hold_ticket",
      ).length,
      final_handoff_apply_entries: entries.filter(
        (entry) => entry.final_handoff_receipt_id !== null,
      ).length,
      final_audit_gate_apply_entries: entries.filter(
        (entry) =>
          entry.action_type === "apply_support_ticket_final_audit_gate",
      ).length,
      final_audit_gate_recorded_entries: entries.filter(
        (entry) =>
          entry.action_type === "apply_support_ticket_final_audit_gate" &&
          entry.applied_status === "recorded",
      ).length,
      final_audit_gate_blocked_entries: entries.filter(
        (entry) =>
          entry.action_type === "apply_support_ticket_final_audit_gate" &&
          entry.applied_status === "blocked",
      ).length,
      final_audit_gate_ready_to_close_entries: entries.filter(
        (entry) => entry.final_audit_gate_status === "ready_to_close",
      ).length,
      final_audit_gate_hold_open_entries: entries.filter(
        (entry) => entry.final_audit_gate_status === "hold_open",
      ).length,
      final_audit_gate_coverage_required_entries: entries.filter(
        (entry) => entry.final_audit_gate_status === "coverage_required",
      ).length,
      final_audit_gate_repair_required_entries: entries.filter(
        (entry) => entry.final_audit_gate_status === "repair_required",
      ).length,
      final_audit_gate_empty_entries: entries.filter(
        (entry) => entry.final_audit_gate_status === "empty",
      ).length,
      unique_final_audit_gate_receipts: uniqueStrings(
        entries
          .map((entry) => entry.final_audit_gate_receipt_id)
          .filter((id): id is string => id !== null),
      ).length,
      final_handoff_close_ticket_entries: entries.filter(
        (entry) => entry.final_ticket_decision === "close_ticket",
      ).length,
      final_handoff_hold_ticket_entries: entries.filter(
        (entry) => entry.final_ticket_decision === "hold_ticket",
      ).length,
      unique_final_handoff_receipts: uniqueStrings(
        entries
          .map((entry) => entry.final_handoff_receipt_id)
          .filter((id): id is string => id !== null),
      ).length,
      final_ticket_state_entries: entries.filter(
        (entry) => entry.final_ticket_state !== null,
      ).length,
      final_ticket_closed_entries: entries.filter(
        (entry) => entry.final_ticket_state === "closed",
      ).length,
      final_ticket_held_open_entries: entries.filter(
        (entry) => entry.final_ticket_state === "held_open",
      ).length,
      final_ticket_blocked_entries: entries.filter(
        (entry) => entry.final_ticket_state === "blocked",
      ).length,
      external_ticket_bulk_result_entries: entries.filter(
        (entry) =>
          entry.action_type === "record_external_ticket_bulk_handoff_result",
      ).length,
      external_ticket_bulk_result_recorded_entries: entries.filter(
        (entry) =>
          entry.action_type === "record_external_ticket_bulk_handoff_result" &&
          entry.applied_status === "recorded",
      ).length,
      external_ticket_bulk_result_blocked_entries: entries.filter(
        (entry) =>
          entry.action_type === "record_external_ticket_bulk_handoff_result" &&
          entry.applied_status === "blocked",
      ).length,
      external_ticket_bulk_result_closed_entries: entries.filter(
        (entry) =>
          entry.action_type === "record_external_ticket_bulk_handoff_result" &&
          entry.final_ticket_state === "closed",
      ).length,
      external_ticket_bulk_result_held_open_entries: entries.filter(
        (entry) =>
          entry.action_type === "record_external_ticket_bulk_handoff_result" &&
          entry.final_ticket_state === "held_open",
      ).length,
      external_ticket_bulk_result_repair_entries: entries.filter(
        (entry) =>
          entry.action_type === "record_external_ticket_bulk_handoff_result" &&
          (entry.final_ticket_state === "blocked" ||
            entry.external_ticket_verification_status === "repair_required" ||
            entry.external_ticket_verification_status === "coverage_required"),
      ).length,
      unique_external_ticket_bulk_result_receipts: uniqueStrings(
        entries
          .map((entry) => entry.external_ticket_bulk_handoff_result_receipt_id)
          .filter((id): id is string => id !== null),
      ).length,
    },
    next_heartbeat_input: {
      commercial_feature_focus:
        "api_key_risk_support_closeout_replay_handoff_receipt_support_export",
      next_api:
        "/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=review_budget&format=support-closeout-log&applied_status=recorded&replay_handoff_decision=close_ticket",
      next_entrypoint_url: "/support",
      next_full_slice:
        actionType === "record_external_ticket_bulk_handoff_result"
          ? "Use support-closeout-log action_type=record_external_ticket_bulk_handoff_result to verify every external ticket result row is linked to a final audit gate receipt before support closeout."
          : actionType === "record_final_timeline_attachment_coverage"
            ? "Add Support-page attachment coverage repair actions that prefill missing required attachment hrefs and repost record_final_timeline_attachment_coverage."
            : "Add support-ticket draft and export sections that summarize replay_handoff_decision=close_ticket versus hold_ticket receipt evidence, source batches, and child receipt links.",
      priority_queue: [
        `action_type:${actionType}`,
        `attachment_coverage_recorded:${entries.filter((entry) => entry.action_type === "record_final_timeline_attachment_coverage" && entry.applied_status === "recorded").length}`,
        `attachment_coverage_blocked:${entries.filter((entry) => entry.action_type === "record_final_timeline_attachment_coverage" && entry.applied_status === "blocked").length}`,
        `support_closeout_log_replay_handoff_decision:${replayHandoffDecision}`,
        `final_audit_gate_receipt_id:${finalAuditGateReceiptId}`,
        `final_audit_gate_status:${finalAuditGateStatus}`,
        `final_handoff_receipt_id:${finalHandoffReceiptId}`,
        `final_ticket_decision:${finalTicketDecision}`,
        `final_ticket_state:${finalTicketState}`,
        `close_ticket_receipts:${entries.filter((entry) => entry.replay_handoff_decision === "close_ticket").length}`,
        `hold_ticket_receipts:${entries.filter((entry) => entry.replay_handoff_decision === "hold_ticket").length}`,
        `final_handoff_receipts:${
          uniqueStrings(
            entries
              .map((entry) => entry.final_handoff_receipt_id)
              .filter((id): id is string => id !== null),
          ).length
        }`,
        `closed_ticket_receipts:${entries.filter((entry) => entry.final_ticket_state === "closed").length}`,
        `held_open_ticket_receipts:${entries.filter((entry) => entry.final_ticket_state === "held_open").length}`,
        `final_audit_gate_receipts:${
          uniqueStrings(
            entries
              .map((entry) => entry.final_audit_gate_receipt_id)
              .filter((id): id is string => id !== null),
          ).length
        }`,
        `final_audit_gate_ready_to_close:${entries.filter((entry) => entry.final_audit_gate_status === "ready_to_close").length}`,
        `final_audit_gate_hold_open:${entries.filter((entry) => entry.final_audit_gate_status === "hold_open").length}`,
        `external_ticket_bulk_results:${entries.filter((entry) => entry.action_type === "record_external_ticket_bulk_handoff_result").length}`,
        `external_ticket_bulk_recorded:${entries.filter((entry) => entry.action_type === "record_external_ticket_bulk_handoff_result" && entry.applied_status === "recorded").length}`,
        `external_ticket_bulk_blocked:${entries.filter((entry) => entry.action_type === "record_external_ticket_bulk_handoff_result" && entry.applied_status === "blocked").length}`,
        "support_ticket_final_handoff_apply_receipt_filter",
        "support_ticket_final_audit_gate_receipt_filter",
        "support_ticket_external_bulk_result_receipt_filter",
        "support_ticket_final_handoff_apply_receipt_export",
        "support_ticket_final_audit_gate_receipt_export",
        "support_ticket_external_bulk_result_receipt_export",
      ],
      current_risks: [
        "Final handoff apply receipts are now durable and filterable by final_handoff_receipt_id/final_ticket_decision, but older rows keep these fields null and should remain visible under all filters.",
        "Closeout-log final handoff apply receipts are now queryable by final_ticket_state, but older non-final receipts may have final_ticket_state=null and should stay visible under final_ticket_state=all.",
        "Closeout-log final audit gate receipts are queryable by final_audit_gate_status and final_audit_gate_receipt_id, but older rows keep these fields null and should stay visible under all filters.",
        "External-ticket bulk result rows now resolve final_audit_gate_receipt_id from their persisted result body so support leads can verify external close/hold/repair outcomes against the final gate receipt.",
        "Existing closeout receipts created before replay handoff may have replay_handoff_decision=null and should stay visible under replay_handoff_decision=all.",
        "runtime preflight may fail on Vite/Rolldown native binding even when database-backed closeout-log smoke checks pass.",
      ],
      verification_commands: [
        "./node_modules/.bin/tsx scripts/smoke/support-closeout-http.ts --json",
        "node scripts/smoke/support-closeout-browser.mjs --json",
        "./node_modules/.bin/tsx scripts/check-openapi-contract.ts",
        "./node_modules/.bin/tsx scripts/check-automation-heartbeat-contract.ts",
        "./node_modules/.bin/tsx scripts/check-automation-work-order-parity.ts",
        "./node_modules/.bin/tsx scripts/check-automation-runtime-preflight.ts",
      ],
    },
  };
}

export async function buildSupportCloseoutReconciliationForRequest(
  request: Request,
  input: {
    appliedStatus?: string | null;
    closeoutStatus?: string | null;
    expectedCloseReadyCount?: number | null;
    finalAuditGateReceiptId?: string | null;
    finalAuditGateStatus?: string | null;
    limit?: number;
    supportAction?: string | null;
  },
) {
  const closeoutLog = await listSupportCloseoutLogForRequest(request, input);

  if (closeoutLog instanceof Response) {
    return closeoutLog;
  }

  const entries = closeoutLog.entries.map(
    formatSupportCloseoutReconciliationEntry,
  );
  const summary = {
    total_entries: entries.length,
    close_ready_entries: entries.filter(
      (entry) => entry.reconciliation_status === "close_ready",
    ).length,
    blocked_replay_entries: entries.filter(
      (entry) => entry.reconciliation_status === "blocked_needs_replay",
    ).length,
    evidence_attachment_entries: entries.filter(
      (entry) => entry.reconciliation_status === "evidence_attachment_required",
    ).length,
    audit_attachment_entries: entries.filter(
      (entry) => entry.reconciliation_status === "audit_attachment_required",
    ).length,
    dry_run_reapply_entries: entries.filter(
      (entry) => entry.reconciliation_status === "dry_run_requires_apply",
    ).length,
    executable_controls: entries.filter(
      (entry) => entry.execution_control.allowed,
    ).length,
  };
  const verificationGateEvaluation =
    buildSupportCloseoutReconciliationGateEvaluation(
      summary,
      input.expectedCloseReadyCount ?? null,
    );

  return {
    object: "billing_support_closeout_reconciliation",
    generated_at: new Date().toISOString(),
    auth_type: closeoutLog.auth_type,
    actor_api_key_id: closeoutLog.actor_api_key_id,
    account_user_id: closeoutLog.account_user_id,
    filters: {
      ...closeoutLog.filters,
      expected_close_ready_count: input.expectedCloseReadyCount ?? null,
    },
    entries,
    summary,
    verification_gate_evaluation: verificationGateEvaluation,
    next_heartbeat_input: {
      commercial_feature_focus: "api_key_risk_support_closeout_reconciliation",
      next_api:
        "/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=review_budget&format=support-closeout-reconciliation&applied_status=blocked&expected_close_ready_count=0",
      next_entrypoint_url: "/support",
      next_full_slice:
        "Expose support-closeout-reconciliation verification_gate_evaluation in the Support page so operators can accept or replay post-batch closeout from one machine-readable gate.",
      verification_commands: [
        "./node_modules/.bin/tsx scripts/check-openapi-contract.ts",
        "./node_modules/.bin/tsx scripts/check-automation-heartbeat-contract.ts",
        "./node_modules/.bin/tsx scripts/check-automation-work-order-parity.ts",
        "./node_modules/.bin/tsx scripts/check-automation-runtime-preflight.ts",
      ],
    },
  };
}

function buildSupportCloseoutReconciliationGateEvaluation(
  summary: {
    close_ready_entries: number;
    blocked_replay_entries: number;
    evidence_attachment_entries: number;
    audit_attachment_entries: number;
  },
  expectedCloseReadyCount: number | null,
): SupportCloseoutReconciliationGateEvaluation {
  const failedConditions: SupportCloseoutReconciliationGateEvaluation["failed_conditions"] =
    [];

  if (expectedCloseReadyCount === null) {
    failedConditions.push("expected_close_ready_missing");
  }

  if (summary.blocked_replay_entries > 0) {
    failedConditions.push("blocked_needs_replay_gt_0");
  }

  if (summary.evidence_attachment_entries > 0) {
    failedConditions.push("evidence_attachment_required_gt_0");
  }

  if (summary.audit_attachment_entries > 0) {
    failedConditions.push("audit_attachment_required_gt_0");
  }

  if (
    expectedCloseReadyCount !== null &&
    summary.close_ready_entries !== expectedCloseReadyCount
  ) {
    failedConditions.push("close_ready_mismatch");
  }

  const passed = failedConditions.length === 0;

  return {
    object:
      "billing_support_closeout_reconciliation_post_batch_verification_gate_evaluation",
    ready_to_verify: expectedCloseReadyCount !== null,
    passed,
    pass_condition: "summary_matches_expected_zero_blockers",
    actual_summary: {
      close_ready: summary.close_ready_entries,
      blocked_needs_replay: summary.blocked_replay_entries,
      evidence_attachment_required: summary.evidence_attachment_entries,
      audit_attachment_required: summary.audit_attachment_entries,
    },
    expected_summary: {
      close_ready: expectedCloseReadyCount,
      blocked_needs_replay: 0,
      evidence_attachment_required: 0,
      audit_attachment_required: 0,
    },
    failed_conditions: failedConditions,
    passed_status: "accepted_for_ticket_closeout",
    failed_status: "requires_replay_or_evidence_repair",
    next_operator_step: passed
      ? "Attach this reconciliation export and close the post-batch support ticket."
      : "Replay or repair failed reconciliation rows, then refresh this export until the gate passes.",
  };
}

export async function buildSupportCloseoutAuditSummaryForRequest(
  request: Request,
  input: {
    appliedStatus?: string | null;
    closeoutStatus?: string | null;
    finalAuditGateReceiptId?: string | null;
    finalAuditGateStatus?: string | null;
    limit?: number;
    supportAction?: string | null;
  },
): Promise<SupportCloseoutAuditSummary | Response> {
  const reconciliation = await buildSupportCloseoutReconciliationForRequest(
    request,
    input,
  );

  if (reconciliation instanceof Response) {
    return reconciliation;
  }

  const rows = buildSupportCloseoutAuditSummaryRows(reconciliation.entries);
  const finalAuditGateEntries = reconciliation.entries.filter(
    (entry) =>
      entry.source_closeout_log.action_type ===
      "apply_support_ticket_final_audit_gate",
  );
  const externalTicketActionPackets = finalAuditGateEntries.flatMap((entry) =>
    entry.source_closeout_log.external_ticket_action_packet
      ? [entry.source_closeout_log.external_ticket_action_packet]
      : [],
  );
  const externalTicketBulkHandoff =
    buildSupportCloseoutAuditSummaryExternalTicketBulkHandoff(
      finalAuditGateEntries,
      String(reconciliation.filters.support_action ?? "review_budget"),
    );
  const baseHref = buildSupportCloseoutAuditSummaryHref({
    appliedStatus: String(reconciliation.filters.applied_status ?? "all"),
    closeoutStatus: String(reconciliation.filters.closeout_status ?? "all"),
    format: "support-closeout-audit-summary",
    limit: Number(reconciliation.filters.limit ?? 50),
    supportAction: String(reconciliation.filters.support_action ?? "all"),
    finalAuditGateReceiptId: String(
      reconciliation.filters.final_audit_gate_receipt_id ?? "all",
    ),
    finalAuditGateStatus: String(
      reconciliation.filters.final_audit_gate_status ?? "all",
    ),
  });

  return {
    object: "billing_support_closeout_audit_summary",
    generated_at: new Date().toISOString(),
    auth_type: reconciliation.auth_type,
    actor_api_key_id: reconciliation.actor_api_key_id,
    account_user_id: reconciliation.account_user_id,
    filters: reconciliation.filters,
    source_reconciliation_href: buildSupportCloseoutAuditSummaryHref({
      appliedStatus: String(reconciliation.filters.applied_status ?? "all"),
      closeoutStatus: String(reconciliation.filters.closeout_status ?? "all"),
      format: "support-closeout-reconciliation",
      limit: Number(reconciliation.filters.limit ?? 50),
      supportAction: String(reconciliation.filters.support_action ?? "all"),
      finalAuditGateReceiptId: String(
        reconciliation.filters.final_audit_gate_receipt_id ?? "all",
      ),
      finalAuditGateStatus: String(
        reconciliation.filters.final_audit_gate_status ?? "all",
      ),
    }),
    export_hrefs: {
      json: baseHref,
      markdown: baseHref.replace(
        "format=support-closeout-audit-summary",
        "format=support-closeout-audit-summary-markdown",
      ),
      csv: baseHref.replace(
        "format=support-closeout-audit-summary",
        "format=support-closeout-audit-summary-csv",
      ),
    },
    external_ticket_bulk_handoff: externalTicketBulkHandoff,
    lead_summary: {
      total_receipts: reconciliation.summary.total_entries,
      close_ready_receipts: reconciliation.summary.close_ready_entries,
      blocked_replay_receipts: reconciliation.summary.blocked_replay_entries,
      evidence_gap_receipts: reconciliation.summary.evidence_attachment_entries,
      audit_gap_receipts: reconciliation.summary.audit_attachment_entries,
      dry_run_reapply_receipts: reconciliation.summary.dry_run_reapply_entries,
      executable_controls: reconciliation.summary.executable_controls,
      close_ticket_allowed_receipts: reconciliation.entries.filter(
        (entry) => entry.close_ticket_allowed,
      ).length,
      final_audit_gate_receipts: finalAuditGateEntries.length,
      final_audit_gate_ready_to_close: finalAuditGateEntries.filter(
        (entry) =>
          entry.source_closeout_log.final_audit_gate_status ===
          "ready_to_close",
      ).length,
      final_audit_gate_hold_open: finalAuditGateEntries.filter(
        (entry) =>
          entry.source_closeout_log.final_audit_gate_status === "hold_open",
      ).length,
      final_audit_gate_coverage_required: finalAuditGateEntries.filter(
        (entry) =>
          entry.source_closeout_log.final_audit_gate_status ===
          "coverage_required",
      ).length,
      final_audit_gate_repair_required: finalAuditGateEntries.filter(
        (entry) =>
          entry.source_closeout_log.final_audit_gate_status ===
          "repair_required",
      ).length,
      final_audit_gate_empty: finalAuditGateEntries.filter(
        (entry) =>
          entry.source_closeout_log.final_audit_gate_status === "empty",
      ).length,
      final_audit_gate_blocked: finalAuditGateEntries.filter(
        (entry) => entry.source_applied_status === "blocked",
      ).length,
      unique_final_audit_gate_receipts: uniqueStrings(
        finalAuditGateEntries
          .map((entry) => entry.source_closeout_log.final_audit_gate_receipt_id)
          .filter((id): id is string => id !== null),
      ).length,
      external_ticket_action_packets: externalTicketActionPackets.length,
      external_ticket_action_allowed: externalTicketActionPackets.filter(
        (packet) => packet.allowed,
      ).length,
      external_ticket_action_close_ticket: externalTicketActionPackets.filter(
        (packet) => packet.action === "attach_receipt_and_close_ticket",
      ).length,
      external_ticket_action_hold_ticket: externalTicketActionPackets.filter(
        (packet) => packet.action === "attach_hold_receipt",
      ).length,
      external_ticket_action_repair_before_close:
        externalTicketActionPackets.filter(
          (packet) => packet.action === "repair_gate_before_close",
        ).length,
      external_ticket_action_attach_blocked: externalTicketActionPackets.filter(
        (packet) => packet.action === "attach_blocked_gate_receipt",
      ).length,
      unique_external_ticket_action_evidence_hrefs: uniqueStrings(
        externalTicketActionPackets.flatMap((packet) => packet.evidence_hrefs),
      ).length,
      support_lead_review_required: rows.some(
        (row) => row.lead_decision !== "close_ready",
      ),
    },
    rows,
    next_heartbeat_input: {
      commercial_feature_focus:
        "api_key_risk_support_closeout_audit_summary_final_gate_visibility",
      next_api:
        "/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=review_budget&format=support-closeout-audit-summary&applied_status=all",
      next_entrypoint_url: "/support",
      next_full_slice:
        "Expose support-closeout-audit-summary final_audit_gate_* lead metrics in the Support page so support leads can close, hold, or repair tickets from the summary without scanning individual closeout-log rows.",
      priority_queue: [
        `final_audit_gate_receipts:${finalAuditGateEntries.length}`,
        `final_audit_gate_ready_to_close:${finalAuditGateEntries.filter((entry) => entry.source_closeout_log.final_audit_gate_status === "ready_to_close").length}`,
        `final_audit_gate_hold_open:${finalAuditGateEntries.filter((entry) => entry.source_closeout_log.final_audit_gate_status === "hold_open").length}`,
        `final_audit_gate_empty:${finalAuditGateEntries.filter((entry) => entry.source_closeout_log.final_audit_gate_status === "empty").length}`,
        `final_audit_gate_blocked:${finalAuditGateEntries.filter((entry) => entry.source_applied_status === "blocked").length}`,
        `external_ticket_action_packets:${externalTicketActionPackets.length}`,
        `external_ticket_action_close_ticket:${externalTicketActionPackets.filter((packet) => packet.action === "attach_receipt_and_close_ticket").length}`,
        `external_ticket_action_repair_before_close:${externalTicketActionPackets.filter((packet) => packet.action === "repair_gate_before_close").length}`,
        "support_closeout_audit_summary_final_gate_support_page",
        "support_closeout_batch_history_replay_post",
      ],
      current_risks: [
        "Support leads can now see final audit gate counts and external ticket action packet counts in audit-summary exports; the Support page should promote those counts into an at-a-glance close/hold/repair decision panel next.",
        "runtime preflight may still fail on Vite/Rolldown native binding even when support closeout API and HTTP smoke checks pass.",
      ],
      verification_commands: [
        "./node_modules/.bin/tsx scripts/smoke/support-closeout-http.ts --json",
        "./node_modules/.bin/tsx scripts/smoke/support-closeout-reconciliation.ts --json",
        "./node_modules/.bin/tsx scripts/check-openapi-contract.ts",
        "./node_modules/.bin/tsx scripts/check-automation-heartbeat-contract.ts",
      ],
    },
  };
}

export function serializeSupportActionLogMarkdown(input: {
  entries: Array<SupportActionLogRow>;
  filters: Record<string, unknown>;
  summary: Record<string, unknown>;
}) {
  return [
    "# Billing support action log",
    "",
    `filters: ${JSON.stringify(input.filters)}`,
    `summary: ${JSON.stringify(input.summary)}`,
    "",
    ...input.entries.flatMap((entry) => [
      `## ${entry.created_at} ${entry.action}`,
      `- id: ${entry.id}`,
      `- queue: ${entry.category}/${entry.queue_name}`,
      `- support_action: ${entry.support_action ?? "n/a"}`,
      `- apply_status: ${entry.apply_status}`,
      `- dry_run: ${entry.dry_run}`,
      `- closeout_status: ${entry.closeout_readiness.status}`,
      `- closeout_action: ${entry.closeout_action.action}`,
      `- closeout_action_href: ${entry.closeout_action.href}`,
      `- close_ticket_allowed: ${entry.closeout_readiness.close_ticket_allowed}`,
      `- redaction_status: ${entry.redaction_summary.redaction_status}`,
      `- redacted_field_count: ${entry.redaction_summary.redacted_field_count}`,
      `- redacted_field_paths: ${entry.redaction_summary.redacted_field_paths.join(", ") || "n/a"}`,
      `- production_launch_status: ${entry.production_launch_evidence.status}`,
      `- production_launch_allowed: ${entry.production_launch_evidence.launch_evidence_allowed}`,
      `- production_launch_blockers: ${entry.production_launch_evidence.blocker_codes.join(", ") || "n/a"}`,
      `- retry_recommended_action: ${entry.retry_guidance?.recommended_action ?? "n/a"}`,
      `- retry_allowed: ${entry.retry_guidance ? String(entry.retry_guidance.retry_allowed) : "n/a"}`,
      `- retry_endpoint: ${entry.retry_guidance?.retry_endpoint ?? "n/a"}`,
      `- retry_user_message: ${entry.retry_guidance?.user_message ?? "n/a"}`,
      `- audit_verification_status: ${entry.audit_verification_status}`,
      `- audit_verification_href: ${entry.audit_verification_href ?? "n/a"}`,
      `- evidence_hrefs: ${entry.evidence_hrefs.join(", ") || "n/a"}`,
      "",
    ]),
  ].join("\n");
}

export function serializeSupportActionLogCsv(
  entries: Array<SupportActionLogRow>,
) {
  const header = [
    "created_at",
    "id",
    "category",
    "severity",
    "queue_name",
    "support_action",
    "action",
    "apply_status",
    "dry_run",
    "audit_verification_status",
    "audit_verification_href",
    "closeout_status",
    "closeout_action",
    "closeout_action_href",
    "close_ticket_allowed",
    "redaction_status",
    "redacted_field_count",
    "redacted_field_paths",
    "production_launch_status",
    "production_launch_allowed",
    "production_launch_blockers",
    "retry_recommended_action",
    "retry_allowed",
    "retry_endpoint",
    "readiness_endpoint",
    "support_ticket_endpoint",
    "retry_user_message",
    "retry_operator_steps",
    "missing_required_evidence_count",
    "operator_note",
    "evidence_hrefs",
  ];

  return [
    header.join(","),
    ...entries.map((entry) =>
      [
        entry.created_at,
        entry.id,
        entry.category,
        entry.severity,
        entry.queue_name,
        entry.support_action ?? "",
        entry.action,
        entry.apply_status,
        String(entry.dry_run),
        entry.audit_verification_status,
        entry.audit_verification_href ?? "",
        entry.closeout_readiness.status,
        entry.closeout_action.action,
        entry.closeout_action.href,
        String(entry.closeout_readiness.close_ticket_allowed),
        entry.redaction_summary.redaction_status,
        String(entry.redaction_summary.redacted_field_count),
        entry.redaction_summary.redacted_field_paths.join(" | "),
        entry.production_launch_evidence.status,
        String(entry.production_launch_evidence.launch_evidence_allowed),
        entry.production_launch_evidence.blocker_codes.join(" | "),
        entry.retry_guidance?.recommended_action ?? "",
        entry.retry_guidance ? String(entry.retry_guidance.retry_allowed) : "",
        entry.retry_guidance?.retry_endpoint ?? "",
        entry.retry_guidance?.readiness_endpoint ?? "",
        entry.retry_guidance?.support_ticket_endpoint ?? "",
        entry.retry_guidance?.user_message ?? "",
        entry.retry_guidance?.operator_steps.join(" | ") ?? "",
        String(entry.closeout_readiness.missing_required_evidence_count),
        entry.operator_note ?? "",
        entry.evidence_hrefs.join(" "),
      ]
        .map(csvCell)
        .join(","),
    ),
  ].join("\n");
}

export function buildSupportActionLogRedactionReviewPack(input: {
  entries: Array<SupportActionLogRow>;
  filters: Record<string, unknown>;
  generatedAt?: string;
}): SupportActionLogRedactionReviewPack {
  const reviewItems = input.entries.map(
    buildSupportActionLogRedactionReviewItem,
  );
  const uniqueRedactedFieldPaths = uniqueStrings(
    reviewItems.flatMap((item) => item.redacted_field_paths),
  );
  const sourceActionLogHref = buildSupportActionLogRedactionReviewHref({
    filters: input.filters,
    format: "support-action-log",
  });
  const jsonHref = buildSupportActionLogRedactionReviewHref({
    filters: input.filters,
    format: "support-action-log-redaction-review",
  });
  const markdownHref = buildSupportActionLogRedactionReviewHref({
    filters: input.filters,
    format: "support-action-log-redaction-review-markdown",
  });
  const csvHref = buildSupportActionLogRedactionReviewHref({
    filters: input.filters,
    format: "support-action-log-redaction-review-csv",
  });
  const closeoutBatchHref = buildSupportActionLogRedactionReviewHref({
    filters: input.filters,
    format: "support-action-log-redaction-review-closeout-batch",
  });
  const closeoutBatchMarkdownHref = buildSupportActionLogRedactionReviewHref({
    filters: input.filters,
    format: "support-action-log-redaction-review-closeout-batch-markdown",
  });
  const closeoutBatchCsvHref = buildSupportActionLogRedactionReviewHref({
    filters: input.filters,
    format: "support-action-log-redaction-review-closeout-batch-csv",
  });
  const closeReadyItems = reviewItems.filter(
    (item) =>
      item.close_ticket_allowed && item.operator_decision === "close_ticket",
  );
  const closeoutBatchRequest =
    buildSupportActionLogRedactionReviewCloseoutBatchRequest({
      closeReadyItems,
      redactionReviewHref: jsonHref,
      supportAction: readUnknownString(input.filters.support_action) ?? "all",
    });
  const postBatchHandoff =
    buildSupportActionLogRedactionReviewPostBatchHandoff(closeoutBatchRequest);

  return {
    object: "billing_support_action_log_redaction_review_pack",
    generated_at: input.generatedAt ?? new Date().toISOString(),
    filters: input.filters,
    source_action_log_href: sourceActionLogHref,
    export_hrefs: {
      closeout_batch: closeoutBatchHref,
      closeout_batch_csv: closeoutBatchCsvHref,
      closeout_batch_markdown: closeoutBatchMarkdownHref,
      csv: csvHref,
      json: jsonHref,
      markdown: markdownHref,
    },
    summary: {
      total_entries: reviewItems.length,
      redacted_entries: reviewItems.filter(
        (item) => item.redaction_status === "redacted",
      ).length,
      clean_entries: reviewItems.filter(
        (item) => item.redaction_status === "clean",
      ).length,
      close_ready_entries: reviewItems.filter(
        (item) => item.close_ticket_allowed,
      ).length,
      production_launch_ready_entries: reviewItems.filter(
        (item) => item.production_launch_evidence.status === "ready_for_launch",
      ).length,
      production_launch_blocked_entries: reviewItems.filter(
        (item) =>
          item.production_launch_evidence.status === "not_ready_for_launch",
      ).length,
      production_launch_not_applicable_entries: reviewItems.filter(
        (item) => item.production_launch_evidence.status === "not_applicable",
      ).length,
      review_required_entries: reviewItems.filter(
        (item) => item.operator_decision !== "close_ticket",
      ).length,
      redacted_field_count: reviewItems.reduce(
        (total, item) => total + item.redacted_field_count,
        0,
      ),
      unique_redacted_field_paths: uniqueRedactedFieldPaths,
    },
    review_items: reviewItems,
    closeout_batch_request: closeoutBatchRequest,
    post_batch_handoff: postBatchHandoff,
    next_heartbeat_input: {
      commercial_feature_focus:
        "api_key_authenticated_smoke_redaction_review_closeout",
      next_api: closeoutBatchHref,
      next_entrypoint_url: "/support",
      next_full_slice:
        "Consume the direct closeout-batch export, submit body_template for close-ready redacted smoke receipts, verify post_batch_handoff.verification_href returns close_ready rows with zero blockers, and keep clean receipts visible for audit comparison.",
      priority_queue: [
        `redacted_entries:${reviewItems.filter((item) => item.redaction_status === "redacted").length}`,
        `close_ready_entries:${reviewItems.filter((item) => item.close_ticket_allowed).length}`,
        `closeout_batch_selected:${closeoutBatchRequest.selected_count}`,
        `review_required_entries:${reviewItems.filter((item) => item.operator_decision !== "close_ticket").length}`,
        "support_page_redaction_review_controls",
        "support_redaction_review_closeout_batch_request",
        "authenticated_smoke_redaction_closeout_smoke",
      ],
      current_risks: [
        "Closeout batch exports now provide a direct batch request and post-batch reconciliation expectation so operators do not need to extract nested fields from the full redaction review pack.",
        "Runtime smoke remains blocked until localhost and Postgres are available, so this pack is covered by pure route/service tests and offline contracts first.",
        "Clean receipts are exported beside redacted receipts so support can spot unexpected missing sanitization evidence instead of silently closing every row.",
      ],
      verification_commands: [
        "./node_modules/.bin/vitest run src/routes/api/billing/-support-tickets.test.ts --reporter=verbose",
        "./node_modules/.bin/tsx scripts/check-openapi-contract.ts",
        "./node_modules/.bin/tsx scripts/check-automation-heartbeat-contract.ts",
        "./node_modules/.bin/tsx scripts/check-automation-work-order-parity.ts",
      ],
    },
  };
}

export function buildSupportActionLogRedactionReviewCloseoutBatchExport(
  pack: SupportActionLogRedactionReviewPack,
): SupportActionLogRedactionReviewCloseoutBatchExport {
  const expectation =
    pack.closeout_batch_request.post_batch_reconciliation_expectation;
  const postBatchHandoff = buildSupportActionLogRedactionReviewPostBatchHandoff(
    pack.closeout_batch_request,
  );

  return {
    object: "billing_support_action_log_redaction_review_closeout_batch_export",
    generated_at: pack.generated_at,
    filters: pack.filters,
    source_redaction_review_href: pack.export_hrefs.json,
    export_hrefs: {
      csv:
        typeof pack.export_hrefs.closeout_batch_csv === "string"
          ? pack.export_hrefs.closeout_batch_csv
          : "",
      json:
        typeof pack.export_hrefs.closeout_batch === "string"
          ? pack.export_hrefs.closeout_batch
          : "",
      markdown:
        typeof pack.export_hrefs.closeout_batch_markdown === "string"
          ? pack.export_hrefs.closeout_batch_markdown
          : "",
    },
    summary: {
      selected_count: pack.closeout_batch_request.selected_count,
      ready: pack.closeout_batch_request.ready,
      expected_close_ready_count: expectation.expected_close_ready_count,
      expected_replay_blocked_count: expectation.expected_replay_blocked_count,
      expected_evidence_gap_count: expectation.expected_evidence_gap_count,
      expected_audit_gap_count: expectation.expected_audit_gap_count,
    },
    closeout_batch_request: pack.closeout_batch_request,
    post_batch_handoff: postBatchHandoff,
    next_heartbeat_input: {
      ...pack.next_heartbeat_input,
      commercial_feature_focus:
        "api_key_authenticated_smoke_redaction_review_closeout_batch_export",
      next_api:
        typeof pack.export_hrefs.closeout_batch === "string"
          ? pack.export_hrefs.closeout_batch
          : pack.next_heartbeat_input.next_api,
      next_full_slice:
        "Submit the direct closeout batch export body_template, then verify post_batch_reconciliation_expectation.verification_href shows close_ready rows with zero replay, evidence, and audit blockers.",
      priority_queue: [
        "support_redaction_review_direct_closeout_batch_export",
        ...pack.next_heartbeat_input.priority_queue,
      ],
      verification_commands: [
        ...pack.next_heartbeat_input.verification_commands,
        "/api/billing/support-tickets?format=support-action-log-redaction-review-closeout-batch&support_action=api_key_authenticated_smoke&redaction_status=redacted",
      ],
    },
  };
}

export function buildSupportActionLogProductionLaunchReviewPack(input: {
  entries: Array<SupportActionLogRow>;
  filters: Record<string, unknown>;
  generatedAt?: string;
}): SupportActionLogProductionLaunchReviewPack {
  const reviewItems = input.entries.map(
    buildSupportActionLogProductionLaunchReviewItem,
  );
  const sourceActionLogHref = buildSupportActionLogRedactionReviewHref({
    filters: input.filters,
    format: "support-action-log",
  });
  const jsonHref = buildSupportActionLogRedactionReviewHref({
    filters: input.filters,
    format: "support-action-log-production-launch-review",
  });
  const markdownHref = buildSupportActionLogRedactionReviewHref({
    filters: input.filters,
    format: "support-action-log-production-launch-review-markdown",
  });
  const csvHref = buildSupportActionLogRedactionReviewHref({
    filters: input.filters,
    format: "support-action-log-production-launch-review-csv",
  });
  const readyQueueHref = buildSupportActionLogRedactionReviewHref({
    filters: {
      ...input.filters,
      production_launch_status: "ready_for_launch",
    },
    format: "support-action-log",
  });
  const blockedQueueHref = buildSupportActionLogRedactionReviewHref({
    filters: {
      ...input.filters,
      production_launch_status: "not_ready_for_launch",
    },
    format: "support-action-log",
  });
  const redactionReviewHref = buildSupportActionLogRedactionReviewHref({
    filters: input.filters,
    format: "support-action-log-redaction-review",
  });
  const readyItems = reviewItems.filter(
    (item) => item.operator_decision === "attach_launch_evidence",
  );
  const blockedItems = reviewItems.filter(
    (item) =>
      item.operator_decision !== "attach_launch_evidence" &&
      item.operator_decision !== "review_diagnostic_only",
  );

  return {
    object: "billing_support_action_log_production_launch_review_pack",
    generated_at: input.generatedAt ?? new Date().toISOString(),
    filters: input.filters,
    source_action_log_href: sourceActionLogHref,
    export_hrefs: {
      csv: csvHref,
      json: jsonHref,
      markdown: markdownHref,
      ready_queue: readyQueueHref,
      blocked_queue: blockedQueueHref,
      redaction_review: redactionReviewHref,
    },
    summary: {
      total_entries: reviewItems.length,
      ready_for_launch_entries: reviewItems.filter(
        (item) => item.production_launch_status === "ready_for_launch",
      ).length,
      not_ready_for_launch_entries: reviewItems.filter(
        (item) => item.production_launch_status === "not_ready_for_launch",
      ).length,
      not_applicable_entries: reviewItems.filter(
        (item) => item.production_launch_status === "not_applicable",
      ).length,
      launch_evidence_allowed_entries: reviewItems.filter(
        (item) => item.launch_evidence_allowed,
      ).length,
      close_ready_entries: reviewItems.filter(
        (item) => item.close_ticket_allowed,
      ).length,
      redacted_secret_blockers: reviewItems.filter(
        (item) =>
          item.blocker_codes.includes("secret_fields_redacted") ||
          item.redaction_status === "redacted",
      ).length,
      missing_required_evidence_blockers: reviewItems.filter(
        (item) => item.closeout_status === "missing_required_evidence",
      ).length,
      missing_audit_verification_blockers: reviewItems.filter(
        (item) => item.closeout_status === "missing_audit_verification",
      ).length,
      unique_blocker_codes: uniqueStrings(
        reviewItems.flatMap((item) => item.blocker_codes),
      ),
      unique_required_evidence_hrefs: uniqueStrings(
        reviewItems.flatMap((item) => item.required_evidence_hrefs),
      ),
    },
    review_items: reviewItems,
    operator_followup: {
      object: "billing_support_action_log_production_launch_operator_followup",
      ready_to_attach_action_log_ids: readyItems.map(
        (item) => item.action_log_id,
      ),
      blocked_action_log_ids: blockedItems.map((item) => item.action_log_id),
      support_action_log_ready_href: readyQueueHref,
      support_action_log_blocked_href: blockedQueueHref,
      redaction_review_href: redactionReviewHref,
      next_operator_step:
        blockedItems.length > 0
          ? "Repair blocked authenticated smoke rows before treating API-key creation as production-launch ready; attach ready rows as launch evidence only after redaction and evidence checks pass."
          : "Attach ready_to_attach_action_log_ids as production launch evidence, then use closeout exports to close the support ticket.",
    },
    next_heartbeat_input: {
      commercial_feature_focus:
        "api_key_authenticated_smoke_production_launch_review",
      next_api: jsonHref,
      next_entrypoint_url: "/support",
      next_full_slice:
        "Add a Support-page production launch review console that loads the production launch review pack, lets operators copy ready/blocked queues, and submits closeout evidence only for ready authenticated smoke receipts.",
      priority_queue: [
        `ready_for_launch:${readyItems.length}`,
        `not_ready_for_launch:${blockedItems.length}`,
        `redacted_secret_blockers:${reviewItems.filter((item) => item.redaction_status === "redacted").length}`,
        `missing_required_evidence:${reviewItems.filter((item) => item.closeout_status === "missing_required_evidence").length}`,
        `missing_audit_verification:${reviewItems.filter((item) => item.closeout_status === "missing_audit_verification").length}`,
        "support_production_launch_review_console",
        "authenticated_smoke_launch_evidence_closeout",
      ],
      current_risks: [
        "Production launch review exports now separate ready launch evidence from blocked authenticated-smoke receipts, but the Support page still needs an interactive load/copy console for this pack.",
        "Rows with secret redaction blockers should be rerun before launch evidence is attached, even when ordinary ticket closeout is otherwise ready.",
        "runtime preflight may fail when localhost, PostgreSQL, or Vite native bindings are unavailable.",
      ],
      verification_commands: [
        "./node_modules/.bin/vitest run src/routes/api/billing/-support-tickets.test.ts --reporter=verbose",
        "./node_modules/.bin/tsx scripts/check-openapi-contract.ts",
        "./node_modules/.bin/tsx scripts/check-automation-heartbeat-contract.ts",
        "./node_modules/.bin/tsx scripts/check-automation-work-order-parity.ts",
      ],
    },
  };
}

export function buildSupportActionLogLimitReadinessReviewPack(input: {
  entries: Array<SupportActionLogRow>;
  filters: Record<string, unknown>;
  generatedAt?: string;
}): SupportActionLogLimitReadinessReviewPack {
  const filteredEntries = input.entries.filter(
    (entry) => entry.support_action === "api_key_limit_readiness_review",
  );
  const reviewItems = filteredEntries.map(
    buildSupportActionLogLimitReadinessReviewItem,
  );
  const clearItems = reviewItems.filter(
    (item) => item.review_status === "clear",
  );
  const needsRemediationItems = reviewItems.filter(
    (item) => item.review_status === "review_required",
  );
  const sourceActionLogHref = buildSupportActionLogRedactionReviewHref({
    filters: {
      ...input.filters,
      support_action: "api_key_limit_readiness_review",
    },
    format: "support-action-log",
  });
  const jsonHref = buildSupportActionLogRedactionReviewHref({
    filters: {
      ...input.filters,
      support_action: "api_key_limit_readiness_review",
    },
    format: "support-action-log-limit-readiness-review",
  });
  const markdownHref = buildSupportActionLogRedactionReviewHref({
    filters: {
      ...input.filters,
      support_action: "api_key_limit_readiness_review",
    },
    format: "support-action-log-limit-readiness-review-markdown",
  });
  const csvHref = buildSupportActionLogRedactionReviewHref({
    filters: {
      ...input.filters,
      support_action: "api_key_limit_readiness_review",
    },
    format: "support-action-log-limit-readiness-review-csv",
  });
  const remediationPreviewHref =
    "/api/billing/key-risk-remediation?source=support_action_log_limit_readiness_review&support_action=api_key_limit_readiness_review";
  const remediationAuditHref =
    "/api/billing/key-risk-remediation/audit?source=support_action_log_limit_readiness_review&support_action=api_key_limit_readiness_review&limit=25&offset=0";
  const readyToCloseIds = clearItems
    .filter((item) => item.close_ticket_allowed)
    .map((item) => item.action_log_id);
  const needsRemediationIds = needsRemediationItems.map(
    (item) => item.action_log_id,
  );

  return {
    object: "billing_support_action_log_limit_readiness_review_pack",
    generated_at: input.generatedAt ?? new Date().toISOString(),
    filters: {
      ...input.filters,
      support_action: "api_key_limit_readiness_review",
    },
    source_action_log_href: sourceActionLogHref,
    export_hrefs: {
      csv: csvHref,
      json: jsonHref,
      markdown: markdownHref,
      remediation_audit: remediationAuditHref,
      remediation_preview: remediationPreviewHref,
      support_action_log_recorded:
        "/api/billing/support-tickets?format=support-action-log&support_action=api_key_limit_readiness_review&apply_status=recorded",
    },
    summary: {
      total_entries: reviewItems.length,
      clear_entries: clearItems.length,
      review_required_entries: needsRemediationItems.length,
      close_ready_entries: readyToCloseIds.length,
      needs_remediation_entries: needsRemediationIds.length,
      unlimited_active_keys: sumLimitReadinessMetric(
        reviewItems,
        "unlimited_active_keys",
      ),
      exhausted_budget_keys: sumLimitReadinessMetric(
        reviewItems,
        "exhausted_budget_keys",
      ),
      byok_excluded_from_limits: sumLimitReadinessMetric(
        reviewItems,
        "byok_excluded_from_limits",
      ),
      unique_risk_codes: uniqueStrings(
        reviewItems.flatMap((item) => item.key_limit_support.risk_codes),
      ),
    },
    review_items: reviewItems,
    remediation_request_pack: {
      object:
        "billing_support_action_log_limit_readiness_remediation_request_pack",
      ready: needsRemediationIds.length > 0,
      source_handoff_expectation: {
        object: "billing.key_risk_remediation_source_handoff",
        source: "support_action_log_limit_readiness_review",
        support_action: "api_key_limit_readiness_review",
      },
      preview_request: {
        method: "GET",
        href: remediationPreviewHref,
        expected_fields: [
          "source_handoff",
          "review_summary",
          "review_items",
          "patch_requests",
          "dry_run_request",
          "apply_request",
          "automation_next_input",
        ],
      },
      dry_run_request_template: {
        method: "POST",
        endpoint: "/api/billing/key-risk-remediation",
        body_template: {
          dry_run: true,
          support_action: "api_key_limit_readiness_review",
          patch_requests_source: "preview.patch_requests",
        },
      },
      reviewed_apply_request_template: {
        method: "POST",
        endpoint: "/api/billing/key-risk-remediation",
        body_template: {
          dry_run: false,
          support_action: "api_key_limit_readiness_review",
          patch_requests_source: "preview.patch_requests",
          operator_approval: {
            approved: false,
            approved_at: null,
            approved_patch_ids_source: "preview.patch_requests[].id",
            approval_note:
              "Reviewed API key limit readiness receipt risk rows before apply.",
            reviewer: "support_lead",
          },
        },
      },
      audit_verification_request: {
        method: "GET",
        href: remediationAuditHref,
        expected_fields: [
          "receipt_summary",
          "approval_receipt",
          "source_handoff",
          "support_action",
        ],
      },
      next_operator_step:
        needsRemediationIds.length > 0
          ? "Run preview_request, execute dry_run_request_template with preview.patch_requests, fill reviewed_apply_request_template.operator_approval, then verify audit_verification_request before closeout."
          : "No risky readiness receipts require remediation; use closeout_request_pack for clear rows.",
    },
    closeout_request_pack: {
      object:
        "billing_support_action_log_limit_readiness_closeout_request_pack",
      ready_to_close_action_log_ids: readyToCloseIds,
      needs_remediation_action_log_ids: needsRemediationIds,
      remediation_preview_request: {
        method: "GET",
        href: remediationPreviewHref,
        expected_fields: [
          "review_summary",
          "review_items",
          "patch_requests",
          "reviewed_apply_request",
          "source_handoff",
          "approval_receipt",
        ],
      },
      closeout_batch_request: {
        method: "POST",
        endpoint: "/api/billing/support-tickets",
        ready: readyToCloseIds.length > 0,
        body_template: {
          action: "apply_closeout_batch",
          support_action: "api_key_limit_readiness_review",
          closeout_status: "ready_to_close",
          select_all_matching: false,
          selected_action_log_ids: readyToCloseIds,
          lead_decision: "close_ready",
          operator_note:
            "Close only clear API key limit readiness receipts after attaching /api/keys evidence.",
        },
      },
      next_operator_step:
        needsRemediationIds.length > 0
          ? "Open remediation_preview_request.href, generate approved budget/RPM patches for review_required readiness receipts, then attach approval/audit evidence before closeout."
          : "Submit closeout_batch_request.body_template for clear readiness receipts and attach the support closeout receipt to the ticket.",
    },
    next_heartbeat_input: {
      commercial_feature_focus: "api_key_limit_readiness_support_handoff_pack",
      next_api: jsonHref,
      next_entrypoint_url: "/support",
      next_full_slice:
        "Use support-action-log-limit-readiness-review to split clear API key limit receipts from review_required budget/RPM/BYOK risks, run remediation preview for risky rows, and close only rows with durable receipt evidence.",
      priority_queue: [
        `limit_readiness_receipts:${reviewItems.length}`,
        `review_required:${needsRemediationIds.length}`,
        `clear:${clearItems.length}`,
        `close_ready:${readyToCloseIds.length}`,
        "api_key_limit_readiness_remediation_preview",
        "support_action_log_limit_readiness_closeout",
      ],
      current_risks: [
        "Limit-readiness review receipts do not mutate key controls; risky rows still require approved budget/RPM remediation.",
        "The pack keeps clear rows closeable while holding review_required rows open until approval and audit evidence exist.",
        "Runtime preflight may remain blocked without local PostgreSQL and Better Auth session availability.",
      ],
      verification_commands: [
        "./node_modules/.bin/vitest run src/routes/api/billing/-support-tickets.test.ts --reporter=verbose",
        "./node_modules/.bin/tsx scripts/check-openapi-contract.ts",
        "./node_modules/.bin/tsx scripts/check-automation-heartbeat-contract.ts",
        "./node_modules/.bin/tsx scripts/check-automation-work-order-parity.ts",
      ],
    },
  };
}

function buildSupportActionLogLimitReadinessReviewItem(
  entry: SupportActionLogRow,
): SupportActionLogLimitReadinessReviewItem {
  const receipt = entry.receipt;
  const summary = isRecord(receipt.key_limit_summary)
    ? receipt.key_limit_summary
    : {};
  const support = isRecord(receipt.key_limit_support)
    ? receipt.key_limit_support
    : {};
  const recommendation = isRecord(receipt.support_closeout_recommendation)
    ? receipt.support_closeout_recommendation
    : {};
  const reviewStatus =
    receipt.review_status === "clear" ? "clear" : "review_required";
  const operatorDecision =
    reviewStatus === "clear"
      ? "attach_readiness_receipt_and_close"
      : "review_budget_rpm_byok_controls";
  const readyForExternalClose =
    reviewStatus === "clear" && entry.closeout_readiness.close_ticket_allowed;
  const remediationPreviewHref =
    reviewStatus === "review_required"
      ? "/api/billing/key-risk-remediation?source=support_action_log_limit_readiness_review&support_action=api_key_limit_readiness_review"
      : null;
  const closeoutVerificationNextStep = readyForExternalClose
    ? "Attach the readiness receipt, submit closeout_request_body, then close the external ticket."
    : "Open remediation_preview_href, resolve budget/RPM/BYOK risks, and keep the external ticket open until audit evidence is attached.";

  return {
    object: "billing_support_action_log_limit_readiness_review_item",
    action_log_id: entry.id,
    apply_status: entry.apply_status,
    close_ticket_allowed: entry.closeout_readiness.close_ticket_allowed,
    closeout_action: entry.closeout_action.action,
    closeout_action_href: entry.closeout_action.href,
    closeout_request_body: entry.closeout_action.request_body,
    closeout_verification: {
      object:
        "billing_support_action_log_limit_readiness_closeout_verification",
      action_log_id: entry.id,
      closeout_status: entry.closeout_readiness.status,
      ready_for_external_close: readyForExternalClose,
      external_ticket_action: readyForExternalClose
        ? "attach_readiness_receipt_and_close"
        : "open_remediation_review",
      required_evidence_hrefs: entry.required_evidence_hrefs,
      missing_required_evidence_hrefs: entry.missing_required_evidence_hrefs,
      evidence_hrefs: entry.evidence_hrefs,
      remediation_preview_href: remediationPreviewHref,
      closeout_request_body: entry.closeout_action.request_body,
      verification_status: readyForExternalClose
        ? "close_ready"
        : "review_required",
      next_operator_step: closeoutVerificationNextStep,
    },
    closeout_status: entry.closeout_readiness.status,
    created_at: entry.created_at,
    evidence_hrefs: entry.evidence_hrefs,
    key_limit_summary: {
      active_keys: readUnknownNumber(summary.active_keys),
      budgeted_keys: readUnknownNumber(summary.budgeted_keys),
      byok_excluded_from_limits: readUnknownNumber(
        summary.byok_excluded_from_limits,
      ),
      exhausted_budget_keys: readUnknownNumber(summary.exhausted_budget_keys),
      rate_limited_keys: readUnknownNumber(summary.rate_limited_keys),
      total_budget_remaining_micro_usd: readUnknownNumber(
        summary.total_budget_remaining_micro_usd,
      ),
      total_budget_used_micro_usd: readUnknownNumber(
        summary.total_budget_used_micro_usd,
      ),
      total_monthly_budget_micro_usd: readUnknownNumber(
        summary.total_monthly_budget_micro_usd,
      ),
      unlimited_active_keys: readUnknownNumber(summary.unlimited_active_keys),
    },
    key_limit_support: {
      next_operator_step:
        readUnknownString(support.next_operator_step) ??
        "Review API key limit readiness receipt.",
      risk_codes: readUnknownStringArray(support.risk_codes),
      support_ticket_href: readUnknownString(support.support_ticket_href),
    },
    missing_required_evidence_hrefs: entry.missing_required_evidence_hrefs,
    operator_decision: operatorDecision,
    queue_name: entry.queue_name,
    required_evidence_hrefs: entry.required_evidence_hrefs,
    review_status: reviewStatus,
    support_action: entry.support_action,
    support_closeout_recommendation: {
      close_ticket_allowed: recommendation.close_ticket_allowed === true,
      recommended_next_action:
        readUnknownString(recommendation.recommended_next_action) ??
        (reviewStatus === "clear"
          ? "close_ticket"
          : "review_budget_rpm_byok_controls"),
      required_evidence_hrefs: readUnknownStringArray(
        recommendation.required_evidence_hrefs,
      ),
    },
    next_operator_step:
      reviewStatus === "clear"
        ? "Attach /api/keys readiness receipt and close this API key limit review row."
        : "Keep the row open, inspect risk_codes, and run approved budget/RPM remediation before closeout.",
  };
}

function sumLimitReadinessMetric(
  items: Array<SupportActionLogLimitReadinessReviewItem>,
  field: keyof SupportActionLogLimitReadinessReviewItem["key_limit_summary"],
) {
  return items.reduce(
    (total, item) => total + item.key_limit_summary[field],
    0,
  );
}

function buildSupportActionLogRedactionReviewPostBatchHandoff(
  request: SupportActionLogRedactionReviewCloseoutBatchRequest,
): SupportActionLogRedactionReviewCloseoutBatchExport["post_batch_handoff"] {
  const expectation = request.post_batch_reconciliation_expectation;
  const verificationExpectedSummary =
    formatSupportActionLogRedactionReviewPostBatchExpectedSummary({
      closeReady: expectation.expected_close_ready_count,
      blockedNeedsReplay: 0,
      evidenceAttachmentRequired: 0,
      auditAttachmentRequired: 0,
    });
  const handoffText = [
    "WheelRouter authenticated smoke redaction closeout batch handoff",
    `ready=${request.ready}`,
    `selected_count=${request.selected_count}`,
    `selected_action_log_ids=${request.selected_action_log_ids.join(",") || "n/a"}`,
    `expected_reconciliation_status=${expectation.expected_reconciliation_status}`,
    `expected_operator_decision=${expectation.expected_operator_decision}`,
    `expected_close_ready_count=${expectation.expected_close_ready_count}`,
    `expected_replay_blocked_count=${expectation.expected_replay_blocked_count}`,
    `expected_evidence_gap_count=${expectation.expected_evidence_gap_count}`,
    `expected_audit_gap_count=${expectation.expected_audit_gap_count}`,
    `verification_href=${expectation.verification_href}`,
    `verification_method=GET`,
    `verification_expected_summary=${verificationExpectedSummary}`,
    `required_summary_fields=${expectation.required_summary_fields.join(",")}`,
    `next_operator_step=${expectation.next_operator_step}`,
  ].join("\n");

  return {
    object: "billing_support_action_log_redaction_review_post_batch_handoff",
    handoff_text: handoffText,
    selected_action_log_ids: request.selected_action_log_ids,
    expected_close_ready_count: expectation.expected_close_ready_count,
    expected_replay_blocked_count: expectation.expected_replay_blocked_count,
    expected_evidence_gap_count: expectation.expected_evidence_gap_count,
    expected_audit_gap_count: expectation.expected_audit_gap_count,
    verification_href: expectation.verification_href,
    verification_request: {
      method: "GET",
      href: expectation.verification_href,
      expected_summary: {
        close_ready: expectation.expected_close_ready_count,
        blocked_needs_replay: 0,
        evidence_attachment_required: 0,
        audit_attachment_required: 0,
      },
    },
    verification_gate: {
      object:
        "billing_support_action_log_redaction_review_post_batch_verification_gate",
      ready_to_verify: request.ready,
      pass_condition: "summary_matches_expected_zero_blockers",
      required_summary_match: {
        close_ready: expectation.expected_close_ready_count,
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
    next_operator_step: expectation.next_operator_step,
  };
}

function buildSupportActionLogRedactionReviewCloseoutBatchRequest(input: {
  closeReadyItems: Array<SupportActionLogRedactionReviewItem>;
  redactionReviewHref: string;
  supportAction: string;
}): SupportActionLogRedactionReviewCloseoutBatchRequest {
  const selectedActionLogIds = input.closeReadyItems.map(
    (item) => item.action_log_id,
  );
  const supportAction =
    input.supportAction === "all"
      ? "api_key_authenticated_smoke"
      : input.supportAction;

  return {
    object:
      "billing_support_action_log_redaction_review_closeout_batch_request",
    method: "POST",
    endpoint: "/api/billing/support-tickets",
    ready: selectedActionLogIds.length > 0,
    selected_action_log_ids: selectedActionLogIds,
    selected_count: selectedActionLogIds.length,
    body_template: {
      action: "apply_closeout_batch",
      support_action: supportAction,
      closeout_status: "ready_to_close",
      select_all_matching: false,
      action_log_ids: selectedActionLogIds,
      batch_lead_decision: "close_ready",
      operator_note:
        "Close authenticated smoke receipts from the redaction review pack after confirming plaintext key and Authorization fields are absent from support evidence.",
    },
    required_followup_export_hrefs: {
      closeout_log:
        "/api/billing/support-tickets?format=support-closeout-log&support_action=" +
        encodeURIComponent(supportAction) +
        "&applied_status=recorded",
      closeout_reconciliation:
        "/api/billing/support-tickets?format=support-closeout-reconciliation&support_action=" +
        encodeURIComponent(supportAction),
      support_action_log_redaction_review: input.redactionReviewHref,
    },
    post_batch_reconciliation_expectation: {
      object:
        "billing_support_action_log_redaction_review_post_batch_reconciliation_expectation",
      expected_reconciliation_status: "close_ready",
      expected_operator_decision: "close_ticket",
      expected_close_ready_count: selectedActionLogIds.length,
      expected_replay_blocked_count: 0,
      expected_evidence_gap_count: 0,
      expected_audit_gap_count: 0,
      selected_action_log_ids: selectedActionLogIds,
      verification_href:
        "/api/billing/support-tickets?format=support-closeout-reconciliation&support_action=" +
        encodeURIComponent(supportAction) +
        "&applied_status=recorded&closeout_status=ready_to_close&expected_close_ready_count=" +
        encodeURIComponent(String(selectedActionLogIds.length)),
      required_summary_fields: [
        "total",
        "close_ready",
        "blocked_needs_replay",
        "evidence_attachment_required",
        "audit_attachment_required",
      ],
      next_operator_step:
        "After submitting the batch, refresh support-closeout-reconciliation and confirm every selected action_log_id is close_ready with zero replay, evidence, and audit blockers.",
    },
    next_operator_step:
      selectedActionLogIds.length > 0
        ? "Submit body_template to close the selected cleanly redacted, close-ready authenticated smoke receipts, then attach closeout-log and reconciliation exports."
        : "Resolve missing evidence or runtime blockers before submitting a closeout batch from the redaction review pack.",
  };
}

function formatSupportActionLogRedactionReviewPostBatchExpectedSummary(input: {
  closeReady: number;
  blockedNeedsReplay: number;
  evidenceAttachmentRequired: number;
  auditAttachmentRequired: number;
}) {
  return [
    `close_ready:${input.closeReady}`,
    `blocked_needs_replay:${input.blockedNeedsReplay}`,
    `evidence_attachment_required:${input.evidenceAttachmentRequired}`,
    `audit_attachment_required:${input.auditAttachmentRequired}`,
  ].join(",");
}

export function serializeSupportActionLogLimitReadinessReviewMarkdown(
  pack: SupportActionLogLimitReadinessReviewPack,
) {
  return [
    "# Billing support action-log limit readiness review",
    "",
    `generated_at: ${pack.generated_at}`,
    `filters: ${JSON.stringify(pack.filters)}`,
    `source_action_log_href: ${pack.source_action_log_href}`,
    `summary: ${JSON.stringify(pack.summary)}`,
    `remediation_request_pack: ${JSON.stringify(pack.remediation_request_pack)}`,
    `closeout_request_pack: ${JSON.stringify(pack.closeout_request_pack)}`,
    "",
    ...pack.review_items.flatMap((item) => [
      `## ${item.action_log_id} ${item.review_status}`,
      `- support_action: ${item.support_action ?? "n/a"}`,
      `- queue_name: ${item.queue_name}`,
      `- closeout_status: ${item.closeout_status}`,
      `- closeout_verification: ${JSON.stringify(item.closeout_verification)}`,
      `- close_ticket_allowed: ${item.close_ticket_allowed}`,
      `- operator_decision: ${item.operator_decision}`,
      `- risk_codes: ${item.key_limit_support.risk_codes.join(", ") || "n/a"}`,
      `- unlimited_active_keys: ${item.key_limit_summary.unlimited_active_keys}`,
      `- exhausted_budget_keys: ${item.key_limit_summary.exhausted_budget_keys}`,
      `- byok_excluded_from_limits: ${item.key_limit_summary.byok_excluded_from_limits}`,
      `- remediation_preview: ${pack.export_hrefs.remediation_preview}`,
      `- closeout_action_href: ${item.closeout_action_href}`,
      `- next_operator_step: ${item.next_operator_step}`,
      "",
    ]),
  ].join("\n");
}

export function serializeSupportActionLogLimitReadinessReviewCsv(
  pack: SupportActionLogLimitReadinessReviewPack,
) {
  const header = [
    "action_log_id",
    "created_at",
    "support_action",
    "review_status",
    "operator_decision",
    "closeout_status",
    "closeout_verification_status",
    "external_ticket_action",
    "ready_for_external_close",
    "close_ticket_allowed",
    "active_keys",
    "budgeted_keys",
    "rate_limited_keys",
    "unlimited_active_keys",
    "exhausted_budget_keys",
    "byok_excluded_from_limits",
    "total_monthly_budget_micro_usd",
    "total_budget_used_micro_usd",
    "total_budget_remaining_micro_usd",
    "risk_codes",
    "support_ticket_href",
    "remediation_preview_href",
    "remediation_dry_run_template",
    "remediation_reviewed_apply_template",
    "remediation_audit_href",
    "closeout_action_href",
    "required_evidence_hrefs",
    "missing_required_evidence_hrefs",
    "evidence_hrefs",
    "closeout_verification",
    "next_operator_step",
  ];

  return [
    header.join(","),
    ...pack.review_items.map((item) =>
      [
        item.action_log_id,
        item.created_at,
        item.support_action ?? "",
        item.review_status,
        item.operator_decision,
        item.closeout_status,
        item.closeout_verification.verification_status,
        item.closeout_verification.external_ticket_action,
        String(item.closeout_verification.ready_for_external_close),
        String(item.close_ticket_allowed),
        String(item.key_limit_summary.active_keys),
        String(item.key_limit_summary.budgeted_keys),
        String(item.key_limit_summary.rate_limited_keys),
        String(item.key_limit_summary.unlimited_active_keys),
        String(item.key_limit_summary.exhausted_budget_keys),
        String(item.key_limit_summary.byok_excluded_from_limits),
        String(item.key_limit_summary.total_monthly_budget_micro_usd),
        String(item.key_limit_summary.total_budget_used_micro_usd),
        String(item.key_limit_summary.total_budget_remaining_micro_usd),
        item.key_limit_support.risk_codes.join(" | "),
        item.key_limit_support.support_ticket_href ?? "",
        pack.export_hrefs.remediation_preview,
        JSON.stringify(
          pack.remediation_request_pack.dry_run_request_template.body_template,
        ),
        JSON.stringify(
          pack.remediation_request_pack.reviewed_apply_request_template
            .body_template,
        ),
        pack.export_hrefs.remediation_audit,
        item.closeout_action_href,
        item.required_evidence_hrefs.join(" | "),
        item.missing_required_evidence_hrefs.join(" | "),
        item.evidence_hrefs.join(" | "),
        JSON.stringify(item.closeout_verification),
        item.next_operator_step,
      ]
        .map(csvCell)
        .join(","),
    ),
  ].join("\n");
}

export function serializeSupportActionLogRedactionReviewMarkdown(
  pack: SupportActionLogRedactionReviewPack,
) {
  return [
    "# Billing support action-log redaction review",
    "",
    `generated_at: ${pack.generated_at}`,
    `filters: ${JSON.stringify(pack.filters)}`,
    `source_action_log_href: ${pack.source_action_log_href}`,
    `summary: ${JSON.stringify(pack.summary)}`,
    `closeout_batch_request: ${JSON.stringify(pack.closeout_batch_request)}`,
    `post_batch_reconciliation_expectation: ${JSON.stringify(pack.closeout_batch_request.post_batch_reconciliation_expectation)}`,
    `post_batch_handoff: ${JSON.stringify(pack.post_batch_handoff)}`,
    "",
    "## Post-batch handoff",
    "",
    pack.post_batch_handoff.handoff_text,
    "",
    ...pack.review_items.flatMap((item) => [
      `## ${item.action_log_id} ${item.redaction_status}`,
      `- support_action: ${item.support_action ?? "n/a"}`,
      `- queue_name: ${item.queue_name}`,
      `- apply_status: ${item.apply_status}`,
      `- redacted_field_count: ${item.redacted_field_count}`,
      `- redacted_field_paths: ${item.redacted_field_paths.join(", ") || "n/a"}`,
      `- production_launch_status: ${item.production_launch_evidence.status}`,
      `- production_launch_allowed: ${item.production_launch_evidence.launch_evidence_allowed}`,
      `- production_launch_blockers: ${item.production_launch_evidence.blocker_codes.join(", ") || "n/a"}`,
      `- production_launch_required_evidence_hrefs: ${item.production_launch_evidence.required_evidence_hrefs.join(", ") || "n/a"}`,
      `- closeout_status: ${item.closeout_status}`,
      `- close_ticket_allowed: ${item.close_ticket_allowed}`,
      `- operator_decision: ${item.operator_decision}`,
      `- closeout_action: ${item.closeout_action}`,
      `- closeout_action_href: ${item.closeout_action_href}`,
      `- evidence_hrefs: ${item.evidence_hrefs.join(", ") || "n/a"}`,
      `- missing_required_evidence_hrefs: ${item.missing_required_evidence_hrefs.join(", ") || "n/a"}`,
      `- next_operator_step: ${item.next_operator_step}`,
      "",
    ]),
  ].join("\n");
}

export function serializeSupportActionLogRedactionReviewCsv(
  pack: SupportActionLogRedactionReviewPack,
) {
  const verificationRequest = pack.post_batch_handoff.verification_request;
  const verificationExpectedSummary =
    formatSupportActionLogRedactionReviewPostBatchExpectedSummary({
      closeReady: verificationRequest.expected_summary.close_ready,
      blockedNeedsReplay:
        verificationRequest.expected_summary.blocked_needs_replay,
      evidenceAttachmentRequired:
        verificationRequest.expected_summary.evidence_attachment_required,
      auditAttachmentRequired:
        verificationRequest.expected_summary.audit_attachment_required,
    });
  const header = [
    "action_log_id",
    "created_at",
    "support_action",
    "queue_name",
    "apply_status",
    "redaction_status",
    "redacted_field_count",
    "redacted_field_paths",
    "production_launch_status",
    "production_launch_allowed",
    "production_launch_blockers",
    "production_launch_required_evidence_hrefs",
    "closeout_status",
    "close_ticket_allowed",
    "operator_decision",
    "closeout_action",
    "closeout_action_href",
    "closeout_batch_ready",
    "closeout_batch_selected_count",
    "post_batch_expected_close_ready_count",
    "post_batch_expected_replay_blocked_count",
    "post_batch_verification_href",
    "post_batch_verification_method",
    "post_batch_verification_expected_summary",
    "post_batch_verification_expected_close_ready",
    "post_batch_verification_expected_blocked_needs_replay",
    "post_batch_verification_expected_evidence_attachment_required",
    "post_batch_verification_expected_audit_attachment_required",
    "post_batch_verification_gate_ready",
    "post_batch_verification_pass_condition",
    "post_batch_verification_failure_conditions",
    "post_batch_verification_passed_status",
    "post_batch_verification_failed_status",
    "post_batch_handoff",
    "evidence_hrefs",
    "missing_required_evidence_hrefs",
    "next_operator_step",
  ];

  return [
    header.join(","),
    ...pack.review_items.map((item) =>
      [
        item.action_log_id,
        item.created_at,
        item.support_action ?? "",
        item.queue_name,
        item.apply_status,
        item.redaction_status,
        String(item.redacted_field_count),
        item.redacted_field_paths.join(" | "),
        item.production_launch_evidence.status,
        String(item.production_launch_evidence.launch_evidence_allowed),
        item.production_launch_evidence.blocker_codes.join(" | "),
        item.production_launch_evidence.required_evidence_hrefs.join(" | "),
        item.closeout_status,
        String(item.close_ticket_allowed),
        item.operator_decision,
        item.closeout_action,
        item.closeout_action_href,
        String(pack.closeout_batch_request.ready),
        String(pack.closeout_batch_request.selected_count),
        String(
          pack.closeout_batch_request.post_batch_reconciliation_expectation
            .expected_close_ready_count,
        ),
        String(
          pack.closeout_batch_request.post_batch_reconciliation_expectation
            .expected_replay_blocked_count,
        ),
        pack.closeout_batch_request.post_batch_reconciliation_expectation
          .verification_href,
        verificationRequest.method,
        verificationExpectedSummary,
        String(verificationRequest.expected_summary.close_ready),
        String(verificationRequest.expected_summary.blocked_needs_replay),
        String(
          verificationRequest.expected_summary.evidence_attachment_required,
        ),
        String(verificationRequest.expected_summary.audit_attachment_required),
        String(pack.post_batch_handoff.verification_gate.ready_to_verify),
        pack.post_batch_handoff.verification_gate.pass_condition,
        pack.post_batch_handoff.verification_gate.failure_conditions.join(
          " | ",
        ),
        pack.post_batch_handoff.verification_gate.passed_status,
        pack.post_batch_handoff.verification_gate.failed_status,
        pack.post_batch_handoff.handoff_text,
        item.evidence_hrefs.join(" "),
        item.missing_required_evidence_hrefs.join(" "),
        item.next_operator_step,
      ]
        .map(csvCell)
        .join(","),
    ),
  ].join("\n");
}

export function serializeSupportActionLogProductionLaunchReviewMarkdown(
  pack: SupportActionLogProductionLaunchReviewPack,
) {
  return [
    "# Billing support action-log production launch review",
    "",
    `generated_at: ${pack.generated_at}`,
    `filters: ${JSON.stringify(pack.filters)}`,
    `source_action_log_href: ${pack.source_action_log_href}`,
    `summary: ${JSON.stringify(pack.summary)}`,
    `operator_followup: ${JSON.stringify(pack.operator_followup)}`,
    "",
    "## Launch queues",
    "",
    `- ready_queue: ${pack.export_hrefs.ready_queue}`,
    `- blocked_queue: ${pack.export_hrefs.blocked_queue}`,
    `- redaction_review: ${pack.export_hrefs.redaction_review}`,
    "",
    ...pack.review_items.flatMap((item) => [
      `## ${item.action_log_id} ${item.production_launch_status}`,
      `- support_action: ${item.support_action ?? "n/a"}`,
      `- queue_name: ${item.queue_name}`,
      `- apply_status: ${item.apply_status}`,
      `- launch_evidence_allowed: ${item.launch_evidence_allowed}`,
      `- blocker_codes: ${item.blocker_codes.join(", ") || "n/a"}`,
      `- redaction_status: ${item.redaction_status}`,
      `- redacted_field_paths: ${item.redacted_field_paths.join(", ") || "n/a"}`,
      `- closeout_status: ${item.closeout_status}`,
      `- close_ticket_allowed: ${item.close_ticket_allowed}`,
      `- operator_decision: ${item.operator_decision}`,
      `- closeout_request_body: ${JSON.stringify(item.closeout_request_body)}`,
      `- closeout_reconciliation_href: ${item.closeout_reconciliation_href}`,
      `- required_evidence_hrefs: ${item.required_evidence_hrefs.join(", ") || "n/a"}`,
      `- missing_required_evidence_hrefs: ${item.missing_required_evidence_hrefs.join(", ") || "n/a"}`,
      `- evidence_hrefs: ${item.evidence_hrefs.join(", ") || "n/a"}`,
      `- closeout_action_href: ${item.closeout_action_href}`,
      `- next_operator_step: ${item.next_operator_step}`,
      "",
    ]),
  ].join("\n");
}

export function serializeSupportActionLogProductionLaunchReviewCsv(
  pack: SupportActionLogProductionLaunchReviewPack,
) {
  const header = [
    "action_log_id",
    "created_at",
    "support_action",
    "queue_name",
    "apply_status",
    "production_launch_status",
    "launch_evidence_allowed",
    "blocker_codes",
    "redaction_status",
    "redacted_field_paths",
    "closeout_status",
    "close_ticket_allowed",
    "operator_decision",
    "closeout_action",
    "closeout_action_href",
    "closeout_reconciliation_href",
    "closeout_request_body",
    "ready_queue_href",
    "blocked_queue_href",
    "redaction_review_href",
    "required_evidence_hrefs",
    "missing_required_evidence_hrefs",
    "evidence_hrefs",
    "next_operator_step",
  ];

  return [
    header.join(","),
    ...pack.review_items.map((item) =>
      [
        item.action_log_id,
        item.created_at,
        item.support_action ?? "",
        item.queue_name,
        item.apply_status,
        item.production_launch_status,
        String(item.launch_evidence_allowed),
        item.blocker_codes.join(" | "),
        item.redaction_status,
        item.redacted_field_paths.join(" | "),
        item.closeout_status,
        String(item.close_ticket_allowed),
        item.operator_decision,
        item.closeout_action,
        item.closeout_action_href,
        item.closeout_reconciliation_href,
        JSON.stringify(item.closeout_request_body),
        pack.export_hrefs.ready_queue,
        pack.export_hrefs.blocked_queue,
        pack.export_hrefs.redaction_review,
        item.required_evidence_hrefs.join(" | "),
        item.missing_required_evidence_hrefs.join(" | "),
        item.evidence_hrefs.join(" | "),
        item.next_operator_step,
      ]
        .map(csvCell)
        .join(","),
    ),
  ].join("\n");
}

export function serializeSupportActionLogRedactionReviewCloseoutBatchMarkdown(
  batchExport: SupportActionLogRedactionReviewCloseoutBatchExport,
) {
  return [
    "# Billing support action-log redaction review closeout batch",
    "",
    `generated_at: ${batchExport.generated_at}`,
    `filters: ${JSON.stringify(batchExport.filters)}`,
    `source_redaction_review_href: ${batchExport.source_redaction_review_href}`,
    `summary: ${JSON.stringify(batchExport.summary)}`,
    `body_template: ${JSON.stringify(batchExport.closeout_batch_request.body_template)}`,
    `post_batch_reconciliation_expectation: ${JSON.stringify(batchExport.closeout_batch_request.post_batch_reconciliation_expectation)}`,
    `post_batch_handoff: ${JSON.stringify(batchExport.post_batch_handoff)}`,
    "",
    "## Post-batch handoff",
    "",
    batchExport.post_batch_handoff.handoff_text,
    "",
    `verification_href: ${batchExport.closeout_batch_request.post_batch_reconciliation_expectation.verification_href}`,
    `next_operator_step: ${batchExport.closeout_batch_request.next_operator_step}`,
  ].join("\n");
}

export function serializeSupportActionLogRedactionReviewCloseoutBatchCsv(
  batchExport: SupportActionLogRedactionReviewCloseoutBatchExport,
) {
  const expectation =
    batchExport.closeout_batch_request.post_batch_reconciliation_expectation;
  const verificationRequest =
    batchExport.post_batch_handoff.verification_request;
  const verificationExpectedSummary =
    formatSupportActionLogRedactionReviewPostBatchExpectedSummary({
      closeReady: verificationRequest.expected_summary.close_ready,
      blockedNeedsReplay:
        verificationRequest.expected_summary.blocked_needs_replay,
      evidenceAttachmentRequired:
        verificationRequest.expected_summary.evidence_attachment_required,
      auditAttachmentRequired:
        verificationRequest.expected_summary.audit_attachment_required,
    });
  const row = [
    batchExport.closeout_batch_request.ready,
    batchExport.closeout_batch_request.selected_count,
    batchExport.closeout_batch_request.selected_action_log_ids.join(" "),
    batchExport.closeout_batch_request.endpoint,
    batchExport.closeout_batch_request.method,
    JSON.stringify(batchExport.closeout_batch_request.body_template),
    expectation.expected_reconciliation_status,
    expectation.expected_operator_decision,
    expectation.expected_close_ready_count,
    expectation.expected_replay_blocked_count,
    expectation.expected_evidence_gap_count,
    expectation.expected_audit_gap_count,
    expectation.verification_href,
    verificationRequest.method,
    verificationExpectedSummary,
    verificationRequest.expected_summary.close_ready,
    verificationRequest.expected_summary.blocked_needs_replay,
    verificationRequest.expected_summary.evidence_attachment_required,
    verificationRequest.expected_summary.audit_attachment_required,
    batchExport.post_batch_handoff.verification_gate.ready_to_verify,
    batchExport.post_batch_handoff.verification_gate.pass_condition,
    batchExport.post_batch_handoff.verification_gate.failure_conditions.join(
      " | ",
    ),
    batchExport.post_batch_handoff.verification_gate.passed_status,
    batchExport.post_batch_handoff.verification_gate.failed_status,
    batchExport.post_batch_handoff.handoff_text,
    batchExport.closeout_batch_request.next_operator_step,
  ].map((value) => csvCell(String(value)));

  return [
    [
      "ready",
      "selected_count",
      "selected_action_log_ids",
      "endpoint",
      "method",
      "body_template",
      "expected_reconciliation_status",
      "expected_operator_decision",
      "expected_close_ready_count",
      "expected_replay_blocked_count",
      "expected_evidence_gap_count",
      "expected_audit_gap_count",
      "verification_href",
      "verification_method",
      "verification_expected_summary",
      "verification_expected_close_ready",
      "verification_expected_blocked_needs_replay",
      "verification_expected_evidence_attachment_required",
      "verification_expected_audit_attachment_required",
      "verification_gate_ready",
      "verification_pass_condition",
      "verification_failure_conditions",
      "verification_passed_status",
      "verification_failed_status",
      "post_batch_handoff",
      "next_operator_step",
    ].join(","),
    row.join(","),
  ].join("\n");
}

export function serializeSupportCloseoutLogMarkdown(input: {
  entries: Array<SupportCloseoutLogRow>;
  filters: Record<string, unknown>;
  summary: Record<string, unknown>;
}) {
  return [
    "# Billing support closeout log",
    "",
    `filters: ${JSON.stringify(input.filters)}`,
    `summary: ${JSON.stringify(input.summary)}`,
    "",
    ...input.entries.flatMap((entry) => [
      `## ${entry.created_at} ${entry.closeout_action}`,
      `- id: ${entry.id}`,
      `- action_type: ${entry.action_type}`,
      `- action_log_id: ${entry.action_log_id}`,
      `- source_action: ${entry.source_action_log.action}`,
      `- support_action: ${entry.source_action_log.support_action ?? "n/a"}`,
      `- applied_status: ${entry.applied_status}`,
      `- closeout_status: ${entry.closeout_status}`,
      `- close_ticket_allowed: ${entry.close_ticket_allowed}`,
      `- final_audit_gate_receipt_id: ${entry.final_audit_gate_receipt_id ?? "n/a"}`,
      `- final_audit_gate_status: ${entry.final_audit_gate_status ?? "n/a"}`,
      `- external_ticket_bulk_handoff_result_receipt_id: ${entry.external_ticket_bulk_handoff_result_receipt_id ?? "n/a"}`,
      `- external_ticket_result_action: ${entry.external_ticket_result_action ?? "n/a"}`,
      `- external_ticket_source_closeout_log_entry_id: ${entry.external_ticket_source_closeout_log_entry_id ?? "n/a"}`,
      `- external_ticket_verification_status: ${entry.external_ticket_verification_status ?? "n/a"}`,
      `- ticket_closure_verification: ${entry.ticket_closure_verification ? JSON.stringify(entry.ticket_closure_verification) : "n/a"}`,
      `- external_ticket_action_packet: ${entry.external_ticket_action_packet ? JSON.stringify(entry.external_ticket_action_packet) : "n/a"}`,
      `- final_handoff_receipt_id: ${entry.final_handoff_receipt_id ?? "n/a"}`,
      `- final_ticket_decision: ${entry.final_ticket_decision ?? "n/a"}`,
      `- final_ticket_state: ${entry.final_ticket_state ?? "n/a"}`,
      `- replay_handoff_decision: ${entry.replay_handoff_decision ?? "n/a"}`,
      `- replay_audit_status: ${entry.replay_audit_status ?? "n/a"}`,
      `- source_batch_id: ${entry.source_batch_id ?? "n/a"}`,
      `- source_child_receipt_ids: ${entry.source_child_receipt_ids.join(", ") || "n/a"}`,
      `- source_closeout_log_entry_ids: ${entry.source_closeout_log_entry_ids.join(", ") || "n/a"}`,
      `- blocked_reasons: ${entry.blocked_reasons.join("; ") || "n/a"}`,
      `- closeout_receipt_href: ${entry.closeout_receipt_href}`,
      `- coverage_repair_request: ${entry.coverage_repair_request ? JSON.stringify(entry.coverage_repair_request.body) : "n/a"}`,
      `- action_log_href: ${entry.action_log_href}`,
      `- evidence_hrefs: ${entry.evidence_hrefs.join(", ") || "n/a"}`,
      `- next_operator_step: ${entry.next_operator_step}`,
      "",
    ]),
  ].join("\n");
}

export function serializeSupportCloseoutLogCsv(
  entries: Array<SupportCloseoutLogRow>,
) {
  const header = [
    "created_at",
    "id",
    "action_type",
    "action_log_id",
    "support_action",
    "source_action",
    "applied_status",
    "closeout_action",
    "closeout_status",
    "close_ticket_allowed",
    "final_audit_gate_receipt_id",
    "final_audit_gate_status",
    "external_ticket_bulk_handoff_result_receipt_id",
    "external_ticket_result_action",
    "external_ticket_source_closeout_log_entry_id",
    "external_ticket_verification_status",
    "ticket_closure_verification_status",
    "ticket_closure_external_action",
    "ticket_closure_ready_for_external_close",
    "ticket_closure_closeout_log_filter_href",
    "ticket_closure_required_evidence_hrefs",
    "ticket_closure_next_operator_step",
    "external_ticket_action_packet_action",
    "external_ticket_action_packet_allowed",
    "external_ticket_action_packet_note_template",
    "external_ticket_action_packet_evidence_hrefs",
    "final_handoff_receipt_id",
    "final_ticket_decision",
    "final_ticket_state",
    "replay_handoff_decision",
    "replay_audit_status",
    "source_batch_id",
    "source_child_receipt_ids",
    "source_closeout_log_entry_ids",
    "blocked_reasons",
    "operator_note",
    "coverage_repair_allowed",
    "coverage_repair_request_body_json",
    "coverage_repair_missing_attachment_hrefs",
    "coverage_repair_verified_attachment_hrefs",
    "action_log_href",
    "closeout_receipt_href",
    "evidence_hrefs",
  ];

  return [
    header.join(","),
    ...entries.map((entry) =>
      [
        entry.created_at,
        entry.id,
        entry.action_type,
        entry.action_log_id,
        entry.source_action_log.support_action ?? "",
        entry.source_action_log.action,
        entry.applied_status,
        entry.closeout_action,
        entry.closeout_status,
        String(entry.close_ticket_allowed),
        entry.final_audit_gate_receipt_id ?? "",
        entry.final_audit_gate_status ?? "",
        entry.external_ticket_bulk_handoff_result_receipt_id ?? "",
        entry.external_ticket_result_action ?? "",
        entry.external_ticket_source_closeout_log_entry_id ?? "",
        entry.external_ticket_verification_status ?? "",
        entry.ticket_closure_verification?.verification_status ?? "",
        entry.ticket_closure_verification?.external_ticket_action ?? "",
        entry.ticket_closure_verification
          ? String(entry.ticket_closure_verification.ready_for_external_close)
          : "",
        entry.ticket_closure_verification?.closeout_log_filter_href ?? "",
        entry.ticket_closure_verification?.required_evidence_hrefs.join(" ") ??
          "",
        entry.ticket_closure_verification?.next_operator_step ?? "",
        entry.external_ticket_action_packet?.action ?? "",
        entry.external_ticket_action_packet
          ? String(entry.external_ticket_action_packet.allowed)
          : "",
        entry.external_ticket_action_packet?.ticket_note_template ?? "",
        entry.external_ticket_action_packet?.evidence_hrefs.join(" ") ?? "",
        entry.final_handoff_receipt_id ?? "",
        entry.final_ticket_decision ?? "",
        entry.final_ticket_state ?? "",
        entry.replay_handoff_decision ?? "",
        entry.replay_audit_status ?? "",
        entry.source_batch_id ?? "",
        entry.source_child_receipt_ids.join(" "),
        entry.source_closeout_log_entry_ids.join(" "),
        entry.blocked_reasons.join(" | "),
        entry.operator_note ?? "",
        entry.coverage_repair_request
          ? String(entry.coverage_repair_request.allowed)
          : "",
        entry.coverage_repair_request
          ? JSON.stringify(entry.coverage_repair_request.body)
          : "",
        entry.coverage_repair_request
          ? entry.coverage_repair_request.missing_attachment_hrefs.join(" ")
          : "",
        entry.coverage_repair_request
          ? entry.coverage_repair_request.verified_attachment_hrefs.join(" ")
          : "",
        entry.action_log_href,
        entry.closeout_receipt_href,
        entry.evidence_hrefs.join(" "),
      ]
        .map(csvCell)
        .join(","),
    ),
  ].join("\n");
}

export function serializeSupportCloseoutReconciliationMarkdown(input: {
  entries: Array<SupportCloseoutReconciliationEntry>;
  filters: Record<string, unknown>;
  summary: Record<string, unknown>;
  verificationGateEvaluation?: SupportCloseoutReconciliationGateEvaluation;
}) {
  return [
    "# Billing support closeout reconciliation",
    "",
    `filters: ${JSON.stringify(input.filters)}`,
    `summary: ${JSON.stringify(input.summary)}`,
    ...(input.verificationGateEvaluation
      ? [
          `verification_gate_evaluation: ${JSON.stringify(input.verificationGateEvaluation)}`,
          `verification_gate_passed: ${input.verificationGateEvaluation.passed}`,
          `verification_gate_failed_conditions: ${input.verificationGateEvaluation.failed_conditions.join("; ") || "none"}`,
          `verification_gate_next_operator_step: ${input.verificationGateEvaluation.next_operator_step}`,
        ]
      : []),
    "",
    ...input.entries.flatMap((entry) => [
      `## ${entry.reconciliation_status} ${entry.closeout_receipt_id}`,
      `- action_log_id: ${entry.action_log_id}`,
      `- source_applied_status: ${entry.source_applied_status}`,
      `- closeout_action: ${entry.closeout_action}`,
      `- closeout_status: ${entry.closeout_status}`,
      `- operator_decision: ${entry.operator_decision}`,
      `- close_ticket_allowed: ${entry.close_ticket_allowed}`,
      `- execution_allowed: ${entry.execution_control.allowed}`,
      `- execution_href: ${entry.execution_control.href}`,
      `- expected_receipt_status: ${entry.execution_control.expected_receipt_status}`,
      `- blocked_reasons: ${entry.blocked_reasons.join("; ") || "n/a"}`,
      `- closeout_receipt_href: ${entry.closeout_receipt_href}`,
      `- action_log_href: ${entry.action_log_href}`,
      `- next_operator_step: ${entry.execution_control.next_operator_step}`,
      "",
    ]),
  ].join("\n");
}

export function serializeSupportCloseoutReconciliationCsv(
  input:
    | Array<SupportCloseoutReconciliationEntry>
    | {
        entries: Array<SupportCloseoutReconciliationEntry>;
        verification_gate_evaluation?: SupportCloseoutReconciliationGateEvaluation;
      },
) {
  const entries = Array.isArray(input) ? input : input.entries;
  const gate = Array.isArray(input)
    ? undefined
    : input.verification_gate_evaluation;
  const header = [
    "closeout_receipt_id",
    "action_log_id",
    "verification_gate_ready",
    "verification_gate_passed",
    "verification_pass_condition",
    "verification_expected_close_ready",
    "verification_actual_close_ready",
    "verification_failed_conditions",
    "verification_passed_status",
    "verification_failed_status",
    "source_applied_status",
    "reconciliation_status",
    "operator_decision",
    "closeout_action",
    "closeout_status",
    "close_ticket_allowed",
    "execution_allowed",
    "execution_href",
    "expected_receipt_status",
    "blocked_reasons",
    "closeout_receipt_href",
    "action_log_href",
  ];

  return [
    header.join(","),
    ...entries.map((entry) =>
      [
        entry.closeout_receipt_id,
        entry.action_log_id,
        gate ? String(gate.ready_to_verify) : "",
        gate ? String(gate.passed) : "",
        gate?.pass_condition ?? "",
        gate?.expected_summary.close_ready === null ||
        gate?.expected_summary.close_ready === undefined
          ? ""
          : String(gate.expected_summary.close_ready),
        gate ? String(gate.actual_summary.close_ready) : "",
        gate?.failed_conditions.join(" | ") ?? "",
        gate?.passed_status ?? "",
        gate?.failed_status ?? "",
        entry.source_applied_status,
        entry.reconciliation_status,
        entry.operator_decision,
        entry.closeout_action,
        entry.closeout_status,
        String(entry.close_ticket_allowed),
        String(entry.execution_control.allowed),
        entry.execution_control.href,
        entry.execution_control.expected_receipt_status,
        entry.blocked_reasons.join(" | "),
        entry.closeout_receipt_href,
        entry.action_log_href,
      ]
        .map(csvCell)
        .join(","),
    ),
  ].join("\n");
}

export function serializeSupportCloseoutAuditSummaryMarkdown(
  summary: SupportCloseoutAuditSummary,
) {
  return [
    "# Billing support closeout audit summary",
    "",
    `filters: ${JSON.stringify(summary.filters)}`,
    `source_reconciliation_href: ${summary.source_reconciliation_href}`,
    `lead_summary: ${JSON.stringify(summary.lead_summary)}`,
    `external_ticket_bulk_handoff: ${JSON.stringify(summary.external_ticket_bulk_handoff)}`,
    `final_audit_gate_summary: ${JSON.stringify({
      receipts: summary.lead_summary.final_audit_gate_receipts,
      ready_to_close: summary.lead_summary.final_audit_gate_ready_to_close,
      hold_open: summary.lead_summary.final_audit_gate_hold_open,
      coverage_required:
        summary.lead_summary.final_audit_gate_coverage_required,
      repair_required: summary.lead_summary.final_audit_gate_repair_required,
      empty: summary.lead_summary.final_audit_gate_empty,
      blocked: summary.lead_summary.final_audit_gate_blocked,
      unique_receipts: summary.lead_summary.unique_final_audit_gate_receipts,
      external_ticket_action_packets:
        summary.lead_summary.external_ticket_action_packets,
      external_ticket_action_allowed:
        summary.lead_summary.external_ticket_action_allowed,
      external_ticket_action_close_ticket:
        summary.lead_summary.external_ticket_action_close_ticket,
      external_ticket_action_hold_ticket:
        summary.lead_summary.external_ticket_action_hold_ticket,
      external_ticket_action_repair_before_close:
        summary.lead_summary.external_ticket_action_repair_before_close,
      external_ticket_action_attach_blocked:
        summary.lead_summary.external_ticket_action_attach_blocked,
      unique_external_ticket_action_evidence_hrefs:
        summary.lead_summary.unique_external_ticket_action_evidence_hrefs,
    })}`,
    "",
    "## External ticket bulk handoff",
    "",
    "```text",
    summary.external_ticket_bulk_handoff.handoff_text,
    "```",
    "",
    "### Result receipt request",
    "",
    "```json",
    JSON.stringify(
      summary.external_ticket_bulk_handoff.result_receipt_request.body,
      null,
      2,
    ),
    "```",
    "",
    "## External ticket action rows",
    "",
    "| Rank | Action | Allowed | Ticket state | Verification | Final gate receipt | Closeout receipt | Evidence | Next step |",
    "| ---: | --- | --- | --- | --- | --- | --- | --- | --- |",
    ...summary.external_ticket_bulk_handoff.action_rows.map(
      (row) =>
        `| ${row.rank} | ${row.action} | ${row.allowed} | ${row.ticket_state} | ${row.verification_status} | ${row.final_audit_gate_receipt_id} | ${row.closeout_receipt_href} | ${row.evidence_hrefs.join(" ").replaceAll("|", "\\|") || "n/a"} | ${row.next_operator_step.replaceAll("|", "\\|")} |`,
    ),
    "",
    "| Status | Decision | Total | Close allowed | Executable | Blocked | Evidence gaps | Audit gaps | Final gate | Ready gate | Hold gate | Empty gate | Gate blocked | External actions | External close | External hold | External repair | External blocked | Next step |",
    "| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- |",
    ...summary.rows.map(
      (row) =>
        `| ${row.reconciliation_status} | ${row.lead_decision} | ${row.total_entries} | ${row.close_ticket_allowed_entries} | ${row.executable_controls} | ${row.blocked_receipts} | ${row.missing_evidence_entries} | ${row.audit_gap_entries} | ${row.final_audit_gate_receipts} | ${row.final_audit_gate_ready_to_close} | ${row.final_audit_gate_hold_open} | ${row.final_audit_gate_empty} | ${row.final_audit_gate_blocked} | ${row.external_ticket_action_packets} | ${row.external_ticket_action_close_ticket} | ${row.external_ticket_action_hold_ticket} | ${row.external_ticket_action_repair_before_close} | ${row.external_ticket_action_attach_blocked} | ${row.next_operator_step.replaceAll("|", "\\|")} |`,
    ),
    "",
    "## Receipt evidence",
    ...summary.rows.flatMap((row) => [
      `### ${row.reconciliation_status}`,
      `- sample_receipt_ids: ${row.sample_receipt_ids.join(", ") || "n/a"}`,
      `- closeout_receipt_hrefs: ${row.closeout_receipt_hrefs.join(", ") || "n/a"}`,
      `- action_log_hrefs: ${row.action_log_hrefs.join(", ") || "n/a"}`,
      `- sample_final_audit_gate_receipt_ids: ${row.sample_final_audit_gate_receipt_ids.join(", ") || "n/a"}`,
      `- final_audit_gate_receipt_hrefs: ${row.final_audit_gate_receipt_hrefs.join(", ") || "n/a"}`,
      `- sample_external_ticket_note_templates: ${row.sample_external_ticket_note_templates.join(" | ") || "n/a"}`,
      "",
    ]),
  ].join("\n");
}

export function serializeSupportCloseoutAuditSummaryCsv(
  summary: SupportCloseoutAuditSummary,
) {
  const header = [
    "generated_at",
    "reconciliation_status",
    "lead_decision",
    "total_entries",
    "close_ticket_allowed_entries",
    "executable_controls",
    "blocked_receipts",
    "recorded_receipts",
    "missing_evidence_entries",
    "audit_gap_entries",
    "final_audit_gate_receipts",
    "final_audit_gate_ready_to_close",
    "final_audit_gate_hold_open",
    "final_audit_gate_coverage_required",
    "final_audit_gate_repair_required",
    "final_audit_gate_empty",
    "final_audit_gate_blocked",
    "external_ticket_action_packets",
    "external_ticket_action_allowed",
    "external_ticket_action_close_ticket",
    "external_ticket_action_hold_ticket",
    "external_ticket_action_repair_before_close",
    "external_ticket_action_attach_blocked",
    "external_ticket_action_evidence_hrefs",
    "sample_final_audit_gate_receipt_ids",
    "final_audit_gate_receipt_hrefs",
    "sample_external_ticket_note_templates",
    "external_ticket_bulk_handoff_text",
    "external_ticket_bulk_handoff_evidence_hrefs",
    "external_ticket_bulk_handoff_note_templates",
    "external_ticket_bulk_handoff_action_rows_json",
    "external_ticket_bulk_handoff_result_receipt_request_body_json",
    "sample_receipt_ids",
    "closeout_receipt_hrefs",
    "action_log_hrefs",
    "next_operator_step",
  ];

  return [
    header.join(","),
    ...summary.rows.map((row) =>
      [
        summary.generated_at,
        row.reconciliation_status,
        row.lead_decision,
        String(row.total_entries),
        String(row.close_ticket_allowed_entries),
        String(row.executable_controls),
        String(row.blocked_receipts),
        String(row.recorded_receipts),
        String(row.missing_evidence_entries),
        String(row.audit_gap_entries),
        String(row.final_audit_gate_receipts),
        String(row.final_audit_gate_ready_to_close),
        String(row.final_audit_gate_hold_open),
        String(row.final_audit_gate_coverage_required),
        String(row.final_audit_gate_repair_required),
        String(row.final_audit_gate_empty),
        String(row.final_audit_gate_blocked),
        String(row.external_ticket_action_packets),
        String(row.external_ticket_action_allowed),
        String(row.external_ticket_action_close_ticket),
        String(row.external_ticket_action_hold_ticket),
        String(row.external_ticket_action_repair_before_close),
        String(row.external_ticket_action_attach_blocked),
        String(row.external_ticket_action_evidence_hrefs),
        row.sample_final_audit_gate_receipt_ids.join(" "),
        row.final_audit_gate_receipt_hrefs.join(" "),
        row.sample_external_ticket_note_templates.join(" | "),
        summary.external_ticket_bulk_handoff.handoff_text,
        summary.external_ticket_bulk_handoff.evidence_hrefs.join(" "),
        summary.external_ticket_bulk_handoff.ticket_note_templates.join(" | "),
        JSON.stringify(summary.external_ticket_bulk_handoff.action_rows),
        JSON.stringify(
          summary.external_ticket_bulk_handoff.result_receipt_request.body,
        ),
        row.sample_receipt_ids.join(" "),
        row.closeout_receipt_hrefs.join(" "),
        row.action_log_hrefs.join(" "),
        row.next_operator_step,
      ]
        .map(csvCell)
        .join(","),
    ),
  ].join("\n");
}

export function serializeSupportCloseoutBatchHistoryMarkdown(
  history: SupportCloseoutBatchHistory,
) {
  return [
    "# Billing support closeout batch history",
    "",
    `filters: ${JSON.stringify(history.filters)}`,
    `summary: ${JSON.stringify(history.summary)}`,
    "",
    "| Batch | Lead decision | Replay audit | Requested | Recorded | Blocked | Close allowed | Next step |",
    "| --- | --- | --- | ---: | ---: | ---: | ---: | --- |",
    ...history.entries.map(
      (entry) =>
        `| ${entry.batch_id} | ${entry.lead_decision} | ${entry.replay_audit_status} | ${entry.requested_count} | ${entry.recorded_count} | ${entry.blocked_count} | ${entry.close_ticket_allowed_count} | ${entry.next_operator_step.replaceAll("|", "\\|")} |`,
    ),
    "",
    "## Batch evidence",
    ...history.entries.flatMap((entry) => [
      `### ${entry.batch_id}`,
      `- child_receipt_ids: ${entry.child_receipt_ids.join(", ") || "n/a"}`,
      `- child_applied_statuses: ${entry.child_applied_statuses.join(", ") || "n/a"}`,
      `- child_closeout_statuses: ${entry.child_closeout_statuses.join(", ") || "n/a"}`,
      `- replay_audit_status: ${entry.replay_audit_status}`,
      `- replay_recorded_count: ${entry.replay_recorded_count}`,
      `- replay_blocked_count: ${entry.replay_blocked_count}`,
      `- replayed_source_receipt_ids: ${entry.replayed_source_receipt_ids.join(", ") || "n/a"}`,
      `- unresolved_blocked_receipt_ids: ${entry.unresolved_blocked_receipt_ids.join(", ") || "n/a"}`,
      `- child_receipt_hrefs: ${entry.child_receipt_hrefs.join(", ") || "n/a"}`,
      `- action_log_hrefs: ${entry.action_log_hrefs.join(", ") || "n/a"}`,
      `- evidence_hrefs: ${entry.evidence_hrefs.join(", ") || "n/a"}`,
      `- selected_receipt_ids: ${entry.selected_receipt_ids.join(", ") || "n/a"}`,
      `- selected_action_log_ids: ${entry.selected_action_log_ids.join(", ") || "n/a"}`,
      "",
    ]),
  ].join("\n");
}

export function serializeSupportCloseoutBatchHistoryCsv(
  history: SupportCloseoutBatchHistory,
) {
  const header = [
    "generated_at",
    "batch_id",
    "created_at",
    "lead_decision",
    "support_action",
    "requested_count",
    "recorded_count",
    "blocked_count",
    "skipped_count",
    "close_ticket_allowed_count",
    "replay_audit_status",
    "replay_recorded_count",
    "replay_blocked_count",
    "replayed_source_receipt_ids",
    "unresolved_blocked_receipt_ids",
    "child_receipt_ids",
    "child_applied_statuses",
    "child_closeout_statuses",
    "child_receipt_hrefs",
    "action_log_hrefs",
    "evidence_hrefs",
    "operator_notes",
    "next_operator_step",
  ];

  return [
    header.join(","),
    ...history.entries.map((entry) =>
      [
        history.generated_at,
        entry.batch_id,
        entry.created_at,
        entry.lead_decision,
        entry.support_action,
        String(entry.requested_count),
        String(entry.recorded_count),
        String(entry.blocked_count),
        String(entry.skipped_count),
        String(entry.close_ticket_allowed_count),
        entry.replay_audit_status,
        String(entry.replay_recorded_count),
        String(entry.replay_blocked_count),
        entry.replayed_source_receipt_ids.join(" "),
        entry.unresolved_blocked_receipt_ids.join(" "),
        entry.child_receipt_ids.join(" "),
        entry.child_applied_statuses.join(" "),
        entry.child_closeout_statuses.join(" "),
        entry.child_receipt_hrefs.join(" "),
        entry.action_log_hrefs.join(" "),
        entry.evidence_hrefs.join(" "),
        entry.operator_notes.join(" | "),
        entry.next_operator_step,
      ]
        .map(csvCell)
        .join(","),
    ),
  ].join("\n");
}

async function readSupportActionLogActor(
  request: Request,
): Promise<SupportActionLogActor | Response> {
  if (request.headers.has("authorization")) {
    const authResult = await authenticateApiRequest(request);

    if (authResult instanceof Response) {
      return authResult;
    }

    if (!authResult.canManageKeys) {
      return openAIError(
        "Only management keys can record support action logs.",
        403,
        "management_permission_required",
        "permission_error",
      );
    }

    return {
      apiKeyId: authResult.apiKeyId,
      authType: "management_key",
      userId: authResult.userId,
    };
  }

  const session = await readCurrentSession();

  if (!session) {
    throw new Response("Unauthorized", { status: 401 });
  }

  return {
    apiKeyId: null,
    authType: "session",
    userId: session.user.id,
  };
}

function buildSupportCloseoutAuditSummaryExternalTicketBulkHandoff(
  entries: Array<SupportCloseoutReconciliationEntry>,
  supportAction: string,
): SupportCloseoutAuditSummaryExternalTicketBulkHandoff {
  const packetEntries = entries.flatMap((entry) =>
    entry.source_closeout_log.external_ticket_action_packet
      ? [
          {
            entry,
            packet: entry.source_closeout_log.external_ticket_action_packet,
          },
        ]
      : [],
  );
  const packets = packetEntries.map((item) => item.packet);
  const allowedActionCount = packets.filter((packet) => packet.allowed).length;
  const closeTicketCount = packets.filter(
    (packet) => packet.action === "attach_receipt_and_close_ticket",
  ).length;
  const holdTicketCount = packets.filter(
    (packet) => packet.action === "attach_hold_receipt",
  ).length;
  const repairBeforeCloseCount = packets.filter(
    (packet) => packet.action === "repair_gate_before_close",
  ).length;
  const attachBlockedCount = packets.filter(
    (packet) => packet.action === "attach_blocked_gate_receipt",
  ).length;
  const evidenceHrefs = uniqueStrings(
    packets.flatMap((packet) => packet.evidence_hrefs),
  );
  const finalAuditGateReceiptIds = uniqueStrings(
    packets.map((packet) => packet.final_audit_gate_receipt_id),
  );
  const ticketNoteTemplates = uniqueStrings(
    packets.map((packet) => packet.ticket_note_template),
  ).slice(0, 10);
  const actionRows = packetEntries.map(({ entry, packet }, index) => ({
    object:
      "billing_support_closeout_audit_summary_external_ticket_action_row" as const,
    rank: index + 1,
    action: packet.action,
    allowed: packet.allowed,
    closeout_log_filter_href: packet.closeout_log_filter_href,
    closeout_receipt_href: packet.closeout_receipt_href,
    evidence_hrefs: packet.evidence_hrefs,
    final_audit_gate_receipt_id: packet.final_audit_gate_receipt_id,
    ready_for_external_close: packet.ready_for_external_close,
    source_action_log_id: entry.source_closeout_log.action_log_id,
    source_closeout_log_entry_id: entry.source_closeout_log.id,
    ticket_note_template: packet.ticket_note_template,
    ticket_state: packet.ticket_state,
    verification_status: packet.verification_status,
    next_operator_step: packet.next_operator_step,
  }));
  const nextOperatorStep =
    packets.length > 0
      ? "Review the close/hold/repair counts, attach the listed evidence hrefs and note templates to the matching external tickets, then close only the tickets counted under attach_receipt_and_close_ticket."
      : "Run the final audit gate apply flow before external support-ticket bulk closeout; no external ticket action packets are available yet.";
  const handoffLines = [
    "WheelRouter support closeout audit-summary external ticket bulk handoff",
    `action_packet_count: ${packets.length}`,
    `allowed_action_count: ${allowedActionCount}`,
    `close_ticket_count: ${closeTicketCount}`,
    `hold_ticket_count: ${holdTicketCount}`,
    `repair_before_close_count: ${repairBeforeCloseCount}`,
    `attach_blocked_count: ${attachBlockedCount}`,
    `final_audit_gate_receipt_ids: ${finalAuditGateReceiptIds.join(", ") || "n/a"}`,
    `evidence_hrefs: ${evidenceHrefs.join(", ") || "n/a"}`,
    `next_operator_step: ${nextOperatorStep}`,
  ];

  if (ticketNoteTemplates.length > 0) {
    handoffLines.push("ticket_note_templates:");
    handoffLines.push(
      ...ticketNoteTemplates.map((template) => `---\n${template}`),
    );
  }

  if (actionRows.length > 0) {
    handoffLines.push("action_rows:");
    handoffLines.push(
      ...actionRows.map(
        (row) =>
          `${row.rank}. ${row.action} receipt=${row.final_audit_gate_receipt_id} state=${row.ticket_state} allowed=${row.allowed} evidence=${row.evidence_hrefs.join(" ") || "n/a"}`,
      ),
    );
  }

  return {
    object:
      "billing_support_closeout_audit_summary_external_ticket_bulk_handoff",
    action_packet_count: packets.length,
    allowed_action_count: allowedActionCount,
    close_ticket_count: closeTicketCount,
    hold_ticket_count: holdTicketCount,
    repair_before_close_count: repairBeforeCloseCount,
    attach_blocked_count: attachBlockedCount,
    evidence_hrefs: evidenceHrefs,
    final_audit_gate_receipt_ids: finalAuditGateReceiptIds,
    action_rows: actionRows,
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
        action_rows: actionRows,
        evidence_hrefs: evidenceHrefs,
        operator_note:
          "External ticket bulk handoff processed from support-closeout-audit-summary.",
        support_action: supportAction,
      },
      next_operator_step:
        "After processing the listed external ticket action rows, POST this body to record_external_ticket_bulk_handoff_result and attach the returned receipt to the support ticket.",
    },
    ticket_note_templates: ticketNoteTemplates,
    handoff_text: handoffLines.join("\n"),
    next_operator_step: nextOperatorStep,
  };
}

function buildSupportCloseoutAuditSummaryRows(
  entries: Array<SupportCloseoutReconciliationEntry>,
): Array<SupportCloseoutAuditSummaryRow> {
  const statuses: Array<
    SupportCloseoutReconciliationEntry["reconciliation_status"]
  > = [
    "close_ready",
    "blocked_needs_replay",
    "evidence_attachment_required",
    "audit_attachment_required",
    "dry_run_requires_apply",
    "rerun_required",
  ];

  return statuses
    .map((status) => {
      const statusEntries = entries.filter(
        (entry) => entry.reconciliation_status === status,
      );
      const externalTicketActionPackets = statusEntries.flatMap((entry) =>
        entry.source_closeout_log.external_ticket_action_packet
          ? [entry.source_closeout_log.external_ticket_action_packet]
          : [],
      );

      return {
        object: "billing_support_closeout_audit_summary_row" as const,
        reconciliation_status: status,
        lead_decision: readSupportCloseoutLeadDecision(status),
        total_entries: statusEntries.length,
        close_ticket_allowed_entries: statusEntries.filter(
          (entry) => entry.close_ticket_allowed,
        ).length,
        executable_controls: statusEntries.filter(
          (entry) => entry.execution_control.allowed,
        ).length,
        blocked_receipts: statusEntries.filter(
          (entry) => entry.source_applied_status === "blocked",
        ).length,
        recorded_receipts: statusEntries.filter(
          (entry) => entry.source_applied_status === "recorded",
        ).length,
        missing_evidence_entries: statusEntries.filter(
          (entry) =>
            entry.reconciliation_status === "evidence_attachment_required" ||
            entry.blocked_reasons.some((reason) =>
              reason.toLowerCase().includes("evidence"),
            ),
        ).length,
        audit_gap_entries: statusEntries.filter(
          (entry) =>
            entry.reconciliation_status === "audit_attachment_required" ||
            entry.blocked_reasons.some((reason) =>
              reason.toLowerCase().includes("audit"),
            ),
        ).length,
        final_audit_gate_receipts: statusEntries.filter(
          (entry) =>
            entry.source_closeout_log.action_type ===
            "apply_support_ticket_final_audit_gate",
        ).length,
        final_audit_gate_ready_to_close: statusEntries.filter(
          (entry) =>
            entry.source_closeout_log.final_audit_gate_status ===
            "ready_to_close",
        ).length,
        final_audit_gate_hold_open: statusEntries.filter(
          (entry) =>
            entry.source_closeout_log.final_audit_gate_status === "hold_open",
        ).length,
        final_audit_gate_coverage_required: statusEntries.filter(
          (entry) =>
            entry.source_closeout_log.final_audit_gate_status ===
            "coverage_required",
        ).length,
        final_audit_gate_repair_required: statusEntries.filter(
          (entry) =>
            entry.source_closeout_log.final_audit_gate_status ===
            "repair_required",
        ).length,
        final_audit_gate_empty: statusEntries.filter(
          (entry) =>
            entry.source_closeout_log.final_audit_gate_status === "empty",
        ).length,
        final_audit_gate_blocked: statusEntries.filter(
          (entry) =>
            entry.source_closeout_log.action_type ===
              "apply_support_ticket_final_audit_gate" &&
            entry.source_applied_status === "blocked",
        ).length,
        external_ticket_action_packets: externalTicketActionPackets.length,
        external_ticket_action_allowed: externalTicketActionPackets.filter(
          (packet) => packet.allowed,
        ).length,
        external_ticket_action_close_ticket: externalTicketActionPackets.filter(
          (packet) => packet.action === "attach_receipt_and_close_ticket",
        ).length,
        external_ticket_action_hold_ticket: externalTicketActionPackets.filter(
          (packet) => packet.action === "attach_hold_receipt",
        ).length,
        external_ticket_action_repair_before_close:
          externalTicketActionPackets.filter(
            (packet) => packet.action === "repair_gate_before_close",
          ).length,
        external_ticket_action_attach_blocked:
          externalTicketActionPackets.filter(
            (packet) => packet.action === "attach_blocked_gate_receipt",
          ).length,
        external_ticket_action_evidence_hrefs: uniqueStrings(
          externalTicketActionPackets.flatMap(
            (packet) => packet.evidence_hrefs,
          ),
        ).length,
        sample_final_audit_gate_receipt_ids: uniqueStrings(
          statusEntries
            .map(
              (entry) => entry.source_closeout_log.final_audit_gate_receipt_id,
            )
            .filter((id): id is string => id !== null),
        ).slice(0, 5),
        final_audit_gate_receipt_hrefs: uniqueStrings(
          statusEntries
            .filter(
              (entry) =>
                entry.source_closeout_log.action_type ===
                "apply_support_ticket_final_audit_gate",
            )
            .map((entry) => entry.closeout_receipt_href),
        ).slice(0, 5),
        sample_external_ticket_note_templates: uniqueStrings(
          externalTicketActionPackets.map(
            (packet) => packet.ticket_note_template,
          ),
        ).slice(0, 3),
        sample_receipt_ids: statusEntries
          .slice(0, 5)
          .map((entry) => entry.closeout_receipt_id),
        closeout_receipt_hrefs: statusEntries
          .slice(0, 5)
          .map((entry) => entry.closeout_receipt_href),
        action_log_hrefs: statusEntries
          .slice(0, 5)
          .map((entry) => entry.action_log_href),
        next_operator_step: readSupportCloseoutLeadNextStep(status),
      };
    })
    .filter((row) => row.total_entries > 0);
}

function readSupportCloseoutLeadDecision(
  status: SupportCloseoutReconciliationEntry["reconciliation_status"],
): SupportCloseoutAuditSummaryRow["lead_decision"] {
  if (status === "close_ready") {
    return "close_ready";
  }

  if (status === "blocked_needs_replay") {
    return "replay_blocked_receipts";
  }

  if (status === "evidence_attachment_required") {
    return "attach_missing_evidence";
  }

  if (status === "audit_attachment_required") {
    return "attach_audit_verification";
  }

  if (status === "dry_run_requires_apply") {
    return "rerun_non_dry_apply";
  }

  return "rerun_apply";
}

function readSupportCloseoutLeadNextStep(
  status: SupportCloseoutReconciliationEntry["reconciliation_status"],
) {
  if (status === "close_ready") {
    return "Batch close these support tickets after attaching closeout_receipt_hrefs.";
  }

  if (status === "blocked_needs_replay") {
    return "Assign blocked receipts for replay using each row execution_control.request_body.";
  }

  if (status === "evidence_attachment_required") {
    return "Attach missing evidence, then replay the closeout receipt.";
  }

  if (status === "audit_attachment_required") {
    return "Attach audit verification evidence, then replay the closeout receipt.";
  }

  if (status === "dry_run_requires_apply") {
    return "Rerun the underlying apply action with dry_run=false before closeout.";
  }

  return "Rerun apply and closeout after reviewing receipt/action-log evidence.";
}

function buildSupportCloseoutAuditSummaryHref(input: {
  appliedStatus: string;
  closeoutStatus: string;
  finalAuditGateReceiptId?: string | null;
  finalAuditGateStatus?: string | null;
  format: string;
  limit: number;
  supportAction: string;
}) {
  const search = new URLSearchParams({
    applied_status: input.appliedStatus,
    category: "api_key_risk",
    closeout_status: input.closeoutStatus,
    format: input.format,
    limit: String(input.limit),
    severity: "warning",
    support_action: input.supportAction,
  });

  if (input.finalAuditGateStatus && input.finalAuditGateStatus !== "all") {
    search.set("final_audit_gate_status", input.finalAuditGateStatus);
  }

  if (
    input.finalAuditGateReceiptId &&
    input.finalAuditGateReceiptId !== "all"
  ) {
    search.set("final_audit_gate_receipt_id", input.finalAuditGateReceiptId);
  }

  return `/api/billing/support-tickets?${search.toString()}`;
}

function buildSupportCloseoutBatchHistoryEntries(
  entries: Array<SupportCloseoutLogRow>,
): Array<SupportCloseoutBatchHistoryEntry> {
  const groups = new Map<string, Array<SupportCloseoutLogRow>>();

  for (const entry of entries) {
    const batchId =
      readStringField(entry.request, "batch_id") ??
      readStringField(entry.request, "source_batch_id");

    if (!batchId) {
      continue;
    }

    const group = groups.get(batchId) ?? [];
    group.push(entry);
    groups.set(batchId, group);
  }

  return Array.from(groups.entries())
    .map(([batchId, batchEntries]) => {
      const sortedEntries = [...batchEntries].sort((left, right) =>
        left.created_at.localeCompare(right.created_at),
      );
      const newestEntry = sortedEntries.at(-1) ?? sortedEntries[0];
      const leadDecision = readSupportCloseoutBatchLeadDecisionFromRequest(
        newestEntry.request,
      );
      const supportAction =
        newestEntry.source_action_log.support_action ??
        readStringField(newestEntry.request, "support_action") ??
        "all";
      const originalEntries = sortedEntries.filter(
        (entry) => readStringField(entry.request, "batch_id") === batchId,
      );
      const replayEntries = sortedEntries.filter(
        (entry) =>
          readStringField(entry.request, "source_batch_id") === batchId,
      );
      const originalBlockedReceiptIds = uniqueStrings(
        originalEntries
          .filter((entry) => entry.applied_status === "blocked")
          .map((entry) => entry.id),
      );
      const replayedSourceReceiptIds = uniqueStrings(
        replayEntries.flatMap((entry) =>
          readStringFieldArray(entry.request, "source_child_receipt_ids"),
        ),
      );
      const unresolvedBlockedReceiptIds = originalBlockedReceiptIds.filter(
        (id) => !replayedSourceReceiptIds.includes(id),
      );
      const replayRecordedCount = replayEntries.filter(
        (entry) => entry.applied_status === "recorded",
      ).length;
      const replayBlockedCount = replayEntries.filter(
        (entry) => entry.applied_status === "blocked",
      ).length;
      const replayAuditStatus = buildSupportCloseoutBatchReplayAuditStatus({
        originalBlockedCount: originalBlockedReceiptIds.length,
        replayBlockedCount,
        replayRecordedCount,
        unresolvedBlockedCount: unresolvedBlockedReceiptIds.length,
      });
      const sourceReceiptIds = uniqueStrings(
        sortedEntries
          .flatMap((entry) =>
            readStringFieldArray(
              entry.request,
              "source_child_receipt_ids",
            ).concat(
              readStringField(entry.request, "source_closeout_receipt_id") ??
                [],
            ),
          )
          .filter(isNonEmptyString),
      );
      const sourceActionLogIds = uniqueStrings(
        sortedEntries.map((entry) => entry.action_log_id),
      );

      return {
        object: "billing_support_closeout_batch_history_entry" as const,
        batch_id: batchId,
        created_at: newestEntry.created_at,
        lead_decision: leadDecision,
        requested_count: sortedEntries.length,
        recorded_count: sortedEntries.filter(
          (entry) => entry.applied_status === "recorded",
        ).length,
        blocked_count: sortedEntries.filter(
          (entry) => entry.applied_status === "blocked",
        ).length,
        skipped_count: 0,
        support_action: supportAction,
        selected_receipt_ids: sourceReceiptIds,
        selected_action_log_ids: sourceActionLogIds,
        child_applied_statuses: uniqueStrings(
          sortedEntries.map((entry) => entry.applied_status),
        ),
        child_closeout_statuses: uniqueStrings(
          sortedEntries.map((entry) => entry.closeout_status),
        ),
        child_receipt_ids: sortedEntries.map((entry) => entry.id),
        child_receipt_hrefs: sortedEntries.map(
          (entry) => entry.closeout_receipt_href,
        ),
        replay_audit_status: replayAuditStatus,
        replay_recorded_count: replayRecordedCount,
        replay_blocked_count: replayBlockedCount,
        replayed_source_receipt_ids: replayedSourceReceiptIds,
        unresolved_blocked_receipt_ids: unresolvedBlockedReceiptIds,
        action_log_hrefs: uniqueStrings(
          sortedEntries.map((entry) => entry.action_log_href),
        ),
        evidence_hrefs: uniqueStrings(
          sortedEntries.flatMap((entry) => entry.evidence_hrefs),
        ),
        operator_notes: uniqueStrings(
          sortedEntries
            .map((entry) => entry.operator_note)
            .filter(isNonEmptyString),
        ),
        close_ticket_allowed_count: sortedEntries.filter(
          (entry) => entry.close_ticket_allowed,
        ).length,
        next_operator_step: readSupportCloseoutBatchHistoryNextStep({
          leadDecision,
          recordedCount: sortedEntries.filter(
            (entry) => entry.applied_status === "recorded",
          ).length,
          replayAuditStatus,
          unresolvedBlockedCount: unresolvedBlockedReceiptIds.length,
        }),
      };
    })
    .sort((left, right) => right.created_at.localeCompare(left.created_at));
}

function buildSupportCloseoutBatchHistoryHref(input: {
  appliedStatus: string;
  closeoutStatus: string;
  format: string;
  limit: number;
  replayAuditStatus?: string;
  supportAction: string;
}) {
  const search = new URLSearchParams({
    applied_status: input.appliedStatus,
    category: "api_key_risk",
    closeout_status: input.closeoutStatus,
    format: input.format,
    limit: String(input.limit),
    severity: "warning",
    support_action: input.supportAction,
  });

  if (input.replayAuditStatus && input.replayAuditStatus !== "all") {
    search.set("replay_audit_status", input.replayAuditStatus);
  }

  return `/api/billing/support-tickets?${search.toString()}`;
}

function readSupportCloseoutBatchLeadDecisionFromRequest(
  request: Record<string, unknown>,
): SupportCloseoutBatchHistoryEntry["lead_decision"] {
  const value = readStringField(request, "batch_lead_decision");

  if (
    value === "attach_audit_verification" ||
    value === "close_ready" ||
    value === "replay_blocked_receipts"
  ) {
    return value;
  }

  return "unknown";
}

function readSupportCloseoutBatchReplayAuditStatus(
  value: string | null | undefined,
): SupportCloseoutBatchReplayAuditStatus | "all" {
  if (
    value === "mixed_replay" ||
    value === "no_replay_needed" ||
    value === "replayed_recorded" ||
    value === "unresolved_blocked"
  ) {
    return value;
  }

  return "all";
}

function readSupportCloseoutReplayHandoffDecision(
  value: string | null | undefined,
): SupportCloseoutReplayHandoffDecision | "all" {
  if (value === "close_ticket" || value === "hold_ticket") {
    return value;
  }

  return "all";
}

function readSupportFinalTicketState(
  value: string | null | undefined,
): SupportFinalTicketState | "all" {
  if (value === "blocked" || value === "closed" || value === "held_open") {
    return value;
  }

  return "all";
}

function readSupportFinalAuditGateStatus(
  value: string | null | undefined,
): SupportFinalAuditGateStatus | "all" {
  if (
    value === "coverage_required" ||
    value === "empty" ||
    value === "hold_open" ||
    value === "ready_to_close" ||
    value === "repair_required"
  ) {
    return value;
  }

  return "all";
}

function readSupportFinalAuditGateStatusFromExternalVerification(
  value: string | null | undefined,
): SupportFinalAuditGateStatus | null {
  if (value === "close_ready") {
    return "ready_to_close";
  }

  if (value === "held_open") {
    return "hold_open";
  }

  if (value === "coverage_required") {
    return "coverage_required";
  }

  if (value === "repair_required" || value === "blocked") {
    return "repair_required";
  }

  return null;
}

function readSupportFinalTicketDecision(
  value: string | null | undefined,
): SupportFinalTicketDecision | "all" {
  if (value === "close_ticket" || value === "hold_ticket") {
    return value;
  }

  return "all";
}

function readSupportCloseoutReplayHandoffDecisionFromRequest(
  request: Record<string, unknown>,
): SupportCloseoutReplayHandoffDecision | null {
  const actionPanelDecision = readStringField(
    request,
    "replay_handoff_decision",
  );

  if (
    actionPanelDecision === "close_ticket" ||
    actionPanelDecision === "hold_ticket"
  ) {
    return actionPanelDecision;
  }

  const explicitDecision = readStringField(request, "expected_decision");

  if (
    explicitDecision === "close_ticket" ||
    explicitDecision === "hold_ticket"
  ) {
    return explicitDecision;
  }

  const replayAuditStatus = readSupportCloseoutBatchReplayAuditStatus(
    readStringField(request, "replay_audit_status"),
  );

  if (replayAuditStatus === "replayed_recorded") {
    return "close_ticket";
  }

  if (
    replayAuditStatus === "mixed_replay" ||
    replayAuditStatus === "unresolved_blocked"
  ) {
    return "hold_ticket";
  }

  return null;
}

function buildSupportCloseoutBatchReplayAuditStatus(input: {
  originalBlockedCount: number;
  replayBlockedCount: number;
  replayRecordedCount: number;
  unresolvedBlockedCount: number;
}): SupportCloseoutBatchReplayAuditStatus {
  if (input.replayRecordedCount > 0 && input.unresolvedBlockedCount === 0) {
    return input.replayBlockedCount > 0 ? "mixed_replay" : "replayed_recorded";
  }

  if (input.replayRecordedCount > 0 && input.unresolvedBlockedCount > 0) {
    return "mixed_replay";
  }

  if (input.replayBlockedCount > 0 || input.unresolvedBlockedCount > 0) {
    return "unresolved_blocked";
  }

  if (input.originalBlockedCount > 0) {
    return "unresolved_blocked";
  }

  return "no_replay_needed";
}

function readSupportCloseoutBatchHistoryNextStep(input: {
  leadDecision: SupportCloseoutBatchHistoryEntry["lead_decision"];
  recordedCount: number;
  replayAuditStatus: SupportCloseoutBatchReplayAuditStatus;
  unresolvedBlockedCount: number;
}) {
  if (
    input.replayAuditStatus === "unresolved_blocked" ||
    input.replayAuditStatus === "mixed_replay"
  ) {
    return "Attach this batch history export to the ticket, then replay or evidence-fix blocked child receipts before queue closeout.";
  }

  if (input.replayAuditStatus === "replayed_recorded") {
    return "Attach replay_audit_status=replayed_recorded plus child receipt evidence to the support ticket before queue closeout.";
  }

  if (input.leadDecision === "close_ready" && input.recordedCount > 0) {
    return "Attach this batch history export plus child receipt hrefs to the support ticket and close the API-key risk queue.";
  }

  return `Review child receipt outcomes, attach the batch export, and continue the closeout decision from the latest child status; unresolved_blocked_count=${input.unresolvedBlockedCount}.`;
}

function formatSupportCloseoutReconciliationEntry(
  entry: SupportCloseoutLogRow,
): SupportCloseoutReconciliationEntry {
  const reconciliationStatus =
    entry.applied_status === "blocked"
      ? "blocked_needs_replay"
      : entry.closeout_status === "ready_to_close"
        ? "close_ready"
        : entry.closeout_status === "missing_required_evidence"
          ? "evidence_attachment_required"
          : entry.closeout_status === "missing_audit_verification"
            ? "audit_attachment_required"
            : entry.closeout_status === "dry_run_only"
              ? "dry_run_requires_apply"
              : "rerun_required";
  const operatorDecision = readCloseoutOperatorDecision(reconciliationStatus);
  const controlAllowed = reconciliationStatus !== "close_ready";
  const requestBody = controlAllowed
    ? {
        ...entry.source_action_log.closeout_action.request_body,
        action: "apply_closeout_action",
        action_log_id: entry.action_log_id,
        closeout_action: entry.closeout_action,
        closeout_status: entry.closeout_status,
        evidence_hrefs: entry.evidence_hrefs,
        operator_note:
          entry.operator_note ??
          `Reconcile blocked closeout receipt ${entry.id}`,
      }
    : {
        action: "attach_receipt_and_close_ticket",
        action_log_id: entry.action_log_id,
        closeout_receipt_id: entry.id,
        closeout_receipt_href: entry.closeout_receipt_href,
      };

  return {
    object: "billing_support_closeout_reconciliation_entry",
    id: `${entry.id}:reconciliation`,
    action_log_id: entry.action_log_id,
    closeout_receipt_id: entry.id,
    reconciliation_status: reconciliationStatus,
    operator_decision: operatorDecision,
    close_ticket_allowed:
      entry.applied_status === "recorded" && entry.close_ticket_allowed,
    source_applied_status: entry.applied_status,
    closeout_action: entry.closeout_action,
    closeout_status: entry.closeout_status,
    blocked_reasons: entry.blocked_reasons,
    evidence_hrefs: entry.evidence_hrefs,
    action_log_href: entry.action_log_href,
    closeout_receipt_href: entry.closeout_receipt_href,
    execution_control: {
      object: "billing_support_closeout_execution_control",
      allowed: controlAllowed,
      method: "POST",
      href: "/api/billing/support-tickets",
      content_type: "application/json",
      request_body: requestBody,
      expected_receipt_status:
        reconciliationStatus === "close_ready" ? "recorded" : "blocked",
      next_operator_step:
        reconciliationStatus === "close_ready"
          ? "Attach closeout_receipt_href to the support ticket and close the API-key risk queue."
          : entry.next_operator_step,
    },
    source_closeout_log: entry,
  };
}

function readCloseoutOperatorDecision(
  status: SupportCloseoutReconciliationEntry["reconciliation_status"],
): SupportCloseoutReconciliationEntry["operator_decision"] {
  if (status === "close_ready") {
    return "attach_receipt_and_close_ticket";
  }

  if (status === "evidence_attachment_required") {
    return "attach_evidence_then_replay";
  }

  if (status === "audit_attachment_required") {
    return "attach_audit_verification_then_replay";
  }

  if (status === "dry_run_requires_apply") {
    return "rerun_non_dry_apply_then_replay";
  }

  return "rerun_apply_then_replay";
}

function formatSupportCloseoutLogRow(input: {
  row: Pick<
    typeof supportCloseoutLog.$inferSelect,
    | "actionLogId"
    | "actorApiKeyId"
    | "appliedStatus"
    | "authType"
    | "blockedReasons"
    | "closeTicketAllowed"
    | "closeoutAction"
    | "closeoutStatus"
    | "createdAt"
    | "evidenceHrefs"
    | "id"
    | "operatorNote"
    | "readinessJson"
    | "requestJson"
  >;
  sourceEntry: SupportActionLogRow;
}): SupportCloseoutLogRow {
  const readiness = readJsonRecord(input.row.readinessJson);
  const request = readJsonRecord(input.row.requestJson);
  const actionType =
    readStringField(request, "action") ??
    readStringField(request, "source_action_type") ??
    input.sourceEntry.action;
  const finalTicketState = readSupportFinalTicketState(
    readStringField(readiness, "ticket_state"),
  );
  const replayHandoffDecision =
    readSupportCloseoutReplayHandoffDecisionFromRequest(request);
  const replayAuditStatus = readSupportCloseoutBatchReplayAuditStatus(
    readStringField(request, "replay_audit_status"),
  );
  const sourceBatchId = readStringField(request, "source_batch_id");
  const sourceChildReceiptIds = readStringFieldArray(
    request,
    "source_child_receipt_ids",
  );
  const finalHandoffReceiptId = readStringField(
    request,
    "durable_final_handoff_receipt_id",
  );
  const finalAuditGateReceiptId =
    readStringField(request, "durable_final_audit_gate_receipt_id") ??
    readStringField(request, "final_audit_gate_receipt_id");
  const externalTicketBulkHandoffResultReceiptId = readStringField(
    request,
    "durable_external_ticket_bulk_handoff_result_receipt_id",
  );
  const externalTicketResultAction = readStringField(
    readiness,
    "external_ticket_action",
  );
  const externalTicketSourceCloseoutLogEntryId = readStringField(
    request,
    "source_closeout_log_entry_id",
  );
  const externalTicketVerificationStatus =
    readStringField(request, "verification_status") ??
    readStringField(readiness, "verification_status");
  const finalAuditGateStatus = readSupportFinalAuditGateStatus(
    readStringField(request, "gate_status") ??
      readStringField(readiness, "gate_status") ??
      readSupportFinalAuditGateStatusFromExternalVerification(
        externalTicketVerificationStatus,
      ),
  );
  const finalTicketDecision = readSupportFinalTicketDecision(
    readStringField(request, "final_ticket_decision"),
  );
  const sourceCloseoutLogEntryIds = uniqueStrings([
    ...readStringFieldArray(request, "source_closeout_log_entry_ids"),
    ...readStringFieldArray(request, "durable_closeout_log_entry_ids"),
    ...(readStringField(request, "source_closeout_log_entry_id")
      ? [readStringField(request, "source_closeout_log_entry_id") as string]
      : []),
  ]);
  const actionLogHref = `/api/billing/support-tickets?category=${input.sourceEntry.category}&severity=${input.sourceEntry.severity}&support_action=${input.sourceEntry.support_action ?? "all"}&format=support-action-log&apply_status=${input.sourceEntry.apply_status}&closeout_status=${input.sourceEntry.closeout_readiness.status}#${input.sourceEntry.id}`;
  const replayHandoffSearch =
    replayHandoffDecision === null
      ? ""
      : `&replay_handoff_decision=${replayHandoffDecision}`;
  const finalHandoffReceiptSearch =
    finalHandoffReceiptId === null
      ? ""
      : `&final_handoff_receipt_id=${encodeURIComponent(finalHandoffReceiptId)}`;
  const finalTicketDecisionSearch =
    finalTicketDecision === "all"
      ? ""
      : `&final_ticket_decision=${finalTicketDecision}`;
  const finalTicketStateSearch =
    finalTicketState === "all" ? "" : `&final_ticket_state=${finalTicketState}`;
  const finalAuditGateReceiptSearch =
    finalAuditGateReceiptId === null
      ? ""
      : `&final_audit_gate_receipt_id=${encodeURIComponent(finalAuditGateReceiptId)}`;
  const finalAuditGateStatusSearch =
    finalAuditGateStatus === "all"
      ? ""
      : `&final_audit_gate_status=${finalAuditGateStatus}`;
  const actionTypeSearch = `&action_type=${encodeURIComponent(actionType)}`;
  const closeoutReceiptHref = `/api/billing/support-tickets?category=${input.sourceEntry.category}&severity=${input.sourceEntry.severity}&support_action=${input.sourceEntry.support_action ?? "all"}&format=support-closeout-log&applied_status=${input.row.appliedStatus}&closeout_status=${input.row.closeoutStatus}${actionTypeSearch}${replayHandoffSearch}${finalHandoffReceiptSearch}${finalTicketDecisionSearch}${finalTicketStateSearch}${finalAuditGateReceiptSearch}${finalAuditGateStatusSearch}#${input.row.id}`;
  const coverageRepairRequest = buildAttachmentCoverageRepairRequest({
    actionLogEntry: input.sourceEntry,
    actionType,
    appliedStatus:
      input.row.appliedStatus === "recorded" ? "recorded" : "blocked",
    closeoutReceiptId: input.row.id,
    request,
  });
  const ticketClosureVerification =
    buildSupportFinalAuditGateClosureVerification({
      actionType,
      closeoutReceiptHref,
      finalAuditGateReceiptId,
      finalAuditGateStatus:
        finalAuditGateStatus === "all" ? null : finalAuditGateStatus,
      finalTicketState: finalTicketState === "all" ? null : finalTicketState,
      readiness,
      request,
      row: input.row,
    });
  const externalTicketActionPacket =
    buildSupportFinalAuditGateExternalTicketActionPacket({
      closeoutReceiptHref,
      ticketClosureVerification,
    });

  return {
    object: "billing_support_closeout_log_entry",
    id: input.row.id,
    action_type: actionType,
    action_log_id: input.row.actionLogId,
    applied_status:
      input.row.appliedStatus === "recorded" ? "recorded" : "blocked",
    auth_type: input.row.authType,
    actor_api_key_id: input.row.actorApiKeyId,
    closeout_action: readCloseoutAction(input.row.closeoutAction),
    closeout_status: readCloseoutStatus(input.row.closeoutStatus),
    close_ticket_allowed: input.row.closeTicketAllowed,
    blocked_reasons: readJsonStringArray(input.row.blockedReasons),
    evidence_hrefs: readJsonStringArray(input.row.evidenceHrefs),
    operator_note: input.row.operatorNote,
    request,
    final_handoff_receipt_id: finalHandoffReceiptId,
    final_audit_gate_receipt_id: finalAuditGateReceiptId,
    final_audit_gate_status:
      finalAuditGateStatus === "all" ? null : finalAuditGateStatus,
    external_ticket_bulk_handoff_result_receipt_id:
      externalTicketBulkHandoffResultReceiptId,
    external_ticket_result_action: externalTicketResultAction,
    external_ticket_source_closeout_log_entry_id:
      externalTicketSourceCloseoutLogEntryId,
    external_ticket_verification_status: externalTicketVerificationStatus,
    ticket_closure_verification: ticketClosureVerification,
    external_ticket_action_packet: externalTicketActionPacket,
    final_ticket_decision:
      finalTicketDecision === "all" ? null : finalTicketDecision,
    final_ticket_state: finalTicketState === "all" ? null : finalTicketState,
    replay_handoff_decision: replayHandoffDecision,
    replay_audit_status: replayAuditStatus === "all" ? null : replayAuditStatus,
    source_batch_id: sourceBatchId,
    source_child_receipt_ids: sourceChildReceiptIds,
    source_closeout_log_entry_ids: sourceCloseoutLogEntryIds,
    readiness: isCloseoutReadiness(readiness)
      ? readiness
      : input.sourceEntry.closeout_readiness,
    created_at: input.row.createdAt.toISOString(),
    action_log_href: actionLogHref,
    closeout_receipt_href: closeoutReceiptHref,
    coverage_repair_request: coverageRepairRequest,
    source_action_log: input.sourceEntry,
    next_operator_step: coverageRepairRequest
      ? coverageRepairRequest.next_operator_step
      : input.row.appliedStatus === "blocked"
        ? "Resolve blocked_reasons, then repost action=apply_closeout_action using source_action_log.closeout_action.request_body."
        : input.row.closeoutAction === "close_ticket"
          ? "Attach this closeout receipt to the support ticket and mark the queue closed."
          : input.sourceEntry.closeout_action.next_operator_step,
  };
}

function buildSupportFinalAuditGateClosureVerification(input: {
  actionType: string;
  closeoutReceiptHref: string;
  finalAuditGateReceiptId: string | null;
  finalAuditGateStatus: SupportFinalAuditGateStatus | null;
  finalTicketState: SupportFinalTicketState | null;
  readiness: Record<string, unknown>;
  request: Record<string, unknown>;
  row: Pick<
    typeof supportCloseoutLog.$inferSelect,
    "appliedStatus" | "closeTicketAllowed" | "closeoutStatus" | "evidenceHrefs"
  >;
}): SupportCloseoutLogRow["ticket_closure_verification"] {
  if (
    input.actionType !== "apply_support_ticket_final_audit_gate" ||
    !input.finalAuditGateReceiptId ||
    !input.finalAuditGateStatus ||
    !input.finalTicketState
  ) {
    return null;
  }

  const requiredEvidenceHrefs = uniqueStrings([
    ...readJsonStringArray(input.row.evidenceHrefs),
    ...readStringFieldArray(input.request, "evidence_hrefs"),
  ]);
  const readyForExternalClose =
    input.row.appliedStatus === "recorded" &&
    input.row.closeTicketAllowed &&
    input.finalTicketState === "closed";
  const verificationStatus = readyForExternalClose
    ? "close_ready"
    : input.row.appliedStatus === "recorded" &&
        input.finalTicketState === "held_open"
      ? "held_open"
      : input.finalAuditGateStatus === "coverage_required"
        ? "coverage_required"
        : input.finalAuditGateStatus === "repair_required"
          ? "repair_required"
          : "blocked";
  const externalTicketAction = readyForExternalClose
    ? "attach_receipt_and_close_ticket"
    : input.row.appliedStatus === "recorded" &&
        input.finalTicketState === "held_open"
      ? "attach_hold_receipt"
      : input.finalAuditGateStatus === "coverage_required" ||
          input.finalAuditGateStatus === "repair_required"
        ? "repair_gate_before_close"
        : "attach_blocked_gate_receipt";
  const readinessNextStep = readStringField(
    input.readiness,
    "next_operator_step",
  );
  const nextOperatorStep =
    readinessNextStep ??
    (readyForExternalClose
      ? "Attach the final audit gate receipt plus audit pack exports, then close the external support ticket."
      : input.row.appliedStatus === "recorded" &&
          input.finalTicketState === "held_open"
        ? "Attach the final audit gate hold receipt and keep the external support ticket open."
        : "Attach this blocked gate receipt to the ticket, resolve gate blockers, and regenerate support-ticket-final-audit-pack.");

  return {
    object: "billing.support_ticket_final_audit_gate_closure_verification",
    closeout_log_filter_href:
      input.closeoutReceiptHref.split("#")[0] ?? input.closeoutReceiptHref,
    external_ticket_action: externalTicketAction,
    final_audit_gate_receipt_id: input.finalAuditGateReceiptId,
    gate_status: input.finalAuditGateStatus,
    ready_for_external_close: readyForExternalClose,
    required_evidence_hrefs: requiredEvidenceHrefs,
    ticket_state: input.finalTicketState,
    verification_status: verificationStatus,
    next_operator_step: nextOperatorStep,
  };
}

export function buildSupportFinalAuditGateExternalTicketActionPacket(input: {
  closeoutReceiptHref: string;
  ticketClosureVerification: SupportFinalAuditGateClosureVerification | null;
}): SupportFinalAuditGateExternalTicketActionPacket | null {
  if (!input.ticketClosureVerification) {
    return null;
  }

  const verification = input.ticketClosureVerification;
  const evidenceHrefs = uniqueStrings([
    input.closeoutReceiptHref,
    verification.closeout_log_filter_href,
    ...verification.required_evidence_hrefs,
  ]);
  const ticketStateLabel =
    verification.ticket_state === "closed"
      ? "close the external support ticket"
      : verification.ticket_state === "held_open"
        ? "keep the external support ticket open"
        : "keep the external support ticket blocked";

  return {
    object:
      "billing.support_ticket_final_audit_gate_external_ticket_action_packet",
    action: verification.external_ticket_action,
    allowed:
      verification.ready_for_external_close ||
      verification.verification_status === "held_open" ||
      verification.external_ticket_action === "attach_blocked_gate_receipt",
    closeout_log_filter_href: verification.closeout_log_filter_href,
    closeout_receipt_href: input.closeoutReceiptHref,
    evidence_hrefs: evidenceHrefs,
    final_audit_gate_receipt_id: verification.final_audit_gate_receipt_id,
    ready_for_external_close: verification.ready_for_external_close,
    ticket_note_template: [
      `WheelRouter final audit gate receipt: ${verification.final_audit_gate_receipt_id}`,
      `External ticket action: ${verification.external_ticket_action}`,
      `Gate status: ${verification.gate_status}`,
      `Ticket state: ${verification.ticket_state}`,
      `Verification status: ${verification.verification_status}`,
      `Decision: ${ticketStateLabel}.`,
      `Evidence: ${evidenceHrefs.join(", ") || "n/a"}`,
    ].join("\n"),
    ticket_state: verification.ticket_state,
    verification_status: verification.verification_status,
    next_operator_step: verification.next_operator_step,
  };
}

function buildAttachmentCoverageRepairRequest(input: {
  actionLogEntry: SupportActionLogRow;
  actionType: string;
  appliedStatus: "blocked" | "recorded";
  closeoutReceiptId: string;
  request: Record<string, unknown>;
}): SupportCloseoutLogRow["coverage_repair_request"] {
  if (
    input.actionType !== "record_final_timeline_attachment_coverage" ||
    input.appliedStatus !== "blocked"
  ) {
    return null;
  }

  const finalHandoffReceiptId = readStringField(
    input.request,
    "final_handoff_receipt_id",
  );
  const requiredAttachmentHrefs = uniqueStrings([
    ...readStringFieldArray(input.request, "required_attachment_hrefs"),
    ...readStringFieldArray(input.request, "missing_attachment_hrefs"),
  ]);
  const existingVerifiedAttachmentHrefs = readStringFieldArray(
    input.request,
    "verified_attachment_hrefs",
  );
  const existingEvidenceHrefs = readStringFieldArray(
    input.request,
    "evidence_hrefs",
  );
  const verifiedAttachmentHrefs = uniqueStrings([
    ...existingVerifiedAttachmentHrefs,
    ...existingEvidenceHrefs,
    ...requiredAttachmentHrefs,
  ]);
  const missingAttachmentHrefs = readStringFieldArray(
    input.request,
    "missing_attachment_hrefs",
  );
  const supportAction =
    readStringField(input.request, "support_action") ??
    input.actionLogEntry.support_action ??
    "review_budget";

  if (!finalHandoffReceiptId || requiredAttachmentHrefs.length === 0) {
    return null;
  }

  const body = {
    action: "record_final_timeline_attachment_coverage",
    evidence_hrefs: verifiedAttachmentHrefs,
    final_handoff_receipt_id: finalHandoffReceiptId,
    operator_note: `Repair blocked attachment coverage receipt ${input.closeoutReceiptId}: verify missing required attachment hrefs and record coverage.`,
    required_attachment_hrefs: requiredAttachmentHrefs,
    support_action: supportAction,
    verified_attachment_hrefs: verifiedAttachmentHrefs,
  };

  return {
    object: "billing_support_attachment_coverage_repair_request",
    allowed: true,
    href: "/api/billing/support-tickets",
    method: "POST",
    content_type: "application/json",
    expected_receipt_status: "recorded",
    missing_attachment_hrefs: missingAttachmentHrefs,
    required_attachment_hrefs: requiredAttachmentHrefs,
    verified_attachment_hrefs: verifiedAttachmentHrefs,
    body,
    next_operator_step:
      "Review coverage_repair_request.body, confirm the required attachment hrefs are present, then repost record_final_timeline_attachment_coverage.",
  };
}

function formatSupportActionLogRow(
  row: Pick<
    typeof supportActionLog.$inferSelect,
    | "action"
    | "applyStatus"
    | "auditVerificationHref"
    | "auditVerificationStatus"
    | "authType"
    | "category"
    | "createdAt"
    | "dryRun"
    | "evidenceHrefs"
    | "id"
    | "missingRequiredEvidenceHrefs"
    | "operatorNote"
    | "queueName"
    | "receiptJson"
    | "requestItemRank"
    | "requiredEvidenceHrefs"
    | "severity"
    | "supportAction"
  >,
): SupportActionLogRow {
  const evidenceHrefs = readJsonStringArray(row.evidenceHrefs);
  const requiredEvidenceHrefs = readJsonStringArray(row.requiredEvidenceHrefs);
  const missingRequiredEvidenceHrefs = readJsonStringArray(
    row.missingRequiredEvidenceHrefs,
  );
  const receipt = readJsonRecord(row.receiptJson);
  const closeoutReadiness = buildSupportActionLogCloseoutReadiness({
    auditVerificationHref: row.auditVerificationHref,
    dryRun: row.dryRun,
    missingRequiredEvidenceHrefs,
    requiredEvidenceHrefs,
  });

  return {
    object: "billing_support_action_log_entry",
    action: row.action,
    apply_status: row.applyStatus,
    audit_verification_href: row.auditVerificationHref,
    audit_verification_status: row.auditVerificationStatus,
    auth_type: row.authType,
    category: row.category,
    created_at: row.createdAt.toISOString(),
    dry_run: row.dryRun,
    evidence_hrefs: evidenceHrefs,
    id: row.id,
    missing_required_evidence_hrefs: missingRequiredEvidenceHrefs,
    operator_note: row.operatorNote,
    queue_name: row.queueName,
    receipt,
    request_item_rank: row.requestItemRank,
    required_evidence_hrefs: requiredEvidenceHrefs,
    severity: row.severity,
    support_action: row.supportAction,
    redaction_summary: readSupportActionLogRedactionSummary(receipt),
    production_launch_evidence:
      readSupportActionLogProductionLaunchEvidence(receipt),
    retry_guidance: readSupportActionLogRetryGuidanceSummary(receipt),
    closeout_readiness: closeoutReadiness,
    closeout_action: buildSupportActionLogCloseoutAction({
      actionLogId: row.id,
      closeoutReadiness,
      supportAction: row.supportAction,
    }),
  };
}

export function filterSupportActionLogEntriesForRequest(
  entries: Array<SupportActionLogRow>,
  input: {
    closeoutStatus?: string | null;
    limit: number;
    productionLaunchStatus?: string | null;
    redactionStatus?: string | null;
    retryAction?: string | null;
    retryAllowed?: string | null;
  },
) {
  return entries
    .filter(
      (entry) =>
        !input.closeoutStatus ||
        input.closeoutStatus === "all" ||
        entry.closeout_readiness.status === input.closeoutStatus,
    )
    .filter(
      (entry) =>
        !input.productionLaunchStatus ||
        input.productionLaunchStatus === "all" ||
        entry.production_launch_evidence.status ===
          input.productionLaunchStatus,
    )
    .filter(
      (entry) =>
        !input.redactionStatus ||
        input.redactionStatus === "all" ||
        entry.redaction_summary.redaction_status === input.redactionStatus,
    )
    .filter(
      (entry) =>
        !input.retryAction ||
        input.retryAction === "all" ||
        entry.retry_guidance?.recommended_action === input.retryAction,
    )
    .filter((entry) => {
      if (!input.retryAllowed || input.retryAllowed === "all") {
        return true;
      }

      if (input.retryAllowed === "true") {
        return entry.retry_guidance?.retry_allowed === true;
      }

      if (input.retryAllowed === "false") {
        return entry.retry_guidance?.retry_allowed === false;
      }

      return true;
    })
    .slice(0, input.limit);
}

function buildSupportActionLogRedactionReviewItem(
  entry: SupportActionLogRow,
): SupportActionLogRedactionReviewItem {
  return {
    object: "billing_support_action_log_redaction_review_item",
    action_log_id: entry.id,
    created_at: entry.created_at,
    queue_name: entry.queue_name,
    support_action: entry.support_action,
    apply_status: entry.apply_status,
    redaction_status: entry.redaction_summary.redaction_status,
    redacted_field_count: entry.redaction_summary.redacted_field_count,
    redacted_field_paths: entry.redaction_summary.redacted_field_paths,
    plaintext_key_removed: entry.redaction_summary.plaintext_key_removed,
    production_launch_evidence: entry.production_launch_evidence,
    closeout_status: entry.closeout_readiness.status,
    close_ticket_allowed: entry.closeout_readiness.close_ticket_allowed,
    closeout_action: entry.closeout_action.action,
    closeout_action_href: entry.closeout_action.href,
    closeout_reconciliation_href: buildSupportActionLogRedactionReviewHref({
      filters: {
        applied_status: "recorded",
        category: entry.category,
        closeout_status: entry.closeout_readiness.status,
        severity: entry.severity,
        support_action: entry.support_action ?? undefined,
      },
      format: "support-closeout-reconciliation",
    }),
    closeout_request_body: entry.closeout_action.request_body,
    evidence_hrefs: entry.evidence_hrefs,
    required_evidence_hrefs: entry.required_evidence_hrefs,
    missing_required_evidence_hrefs: entry.missing_required_evidence_hrefs,
    operator_decision: readSupportActionLogRedactionOperatorDecision(entry),
    next_operator_step: entry.closeout_action.next_operator_step,
  };
}

function buildSupportActionLogProductionLaunchReviewItem(
  entry: SupportActionLogRow,
): SupportActionLogProductionLaunchReviewItem {
  const operatorDecision =
    readSupportActionLogProductionLaunchOperatorDecision(entry);

  return {
    object: "billing_support_action_log_production_launch_review_item",
    action_log_id: entry.id,
    created_at: entry.created_at,
    queue_name: entry.queue_name,
    support_action: entry.support_action,
    apply_status: entry.apply_status,
    production_launch_status: entry.production_launch_evidence.status,
    launch_evidence_allowed:
      entry.production_launch_evidence.launch_evidence_allowed,
    blocker_codes: entry.production_launch_evidence.blocker_codes,
    required_evidence_hrefs:
      entry.production_launch_evidence.required_evidence_hrefs,
    evidence_hrefs: entry.evidence_hrefs,
    missing_required_evidence_hrefs: entry.missing_required_evidence_hrefs,
    redaction_status: entry.redaction_summary.redaction_status,
    redacted_field_paths: entry.redaction_summary.redacted_field_paths,
    closeout_status: entry.closeout_readiness.status,
    close_ticket_allowed: entry.closeout_readiness.close_ticket_allowed,
    closeout_action: entry.closeout_action.action,
    closeout_action_href: entry.closeout_action.href,
    closeout_reconciliation_href: buildSupportActionLogRedactionReviewHref({
      filters: {
        applied_status: "recorded",
        category: entry.category,
        closeout_status: entry.closeout_readiness.status,
        severity: entry.severity,
        support_action: entry.support_action ?? undefined,
      },
      format: "support-closeout-reconciliation",
    }),
    closeout_request_body: entry.closeout_action.request_body,
    operator_decision: operatorDecision,
    next_operator_step:
      operatorDecision === "attach_launch_evidence"
        ? "Attach this action-log row to the production launch checklist, then close the support ticket after closeout reconciliation passes."
        : entry.production_launch_evidence.next_operator_step,
  };
}

function readSupportActionLogRedactionOperatorDecision(
  entry: SupportActionLogRow,
): SupportActionLogRedactionReviewItem["operator_decision"] {
  if (entry.closeout_readiness.close_ticket_allowed) {
    return "close_ticket";
  }

  if (entry.closeout_readiness.status === "missing_audit_verification") {
    return "attach_audit_verification";
  }

  if (entry.closeout_readiness.status === "missing_required_evidence") {
    return "attach_missing_evidence";
  }

  if (entry.redaction_summary.redaction_status === "clean") {
    return "review_clean_receipt";
  }

  return "rerun_apply";
}

function readSupportActionLogProductionLaunchOperatorDecision(
  entry: SupportActionLogRow,
): SupportActionLogProductionLaunchReviewItem["operator_decision"] {
  if (
    entry.production_launch_evidence.status === "ready_for_launch" &&
    entry.production_launch_evidence.launch_evidence_allowed &&
    entry.redaction_summary.redaction_status === "clean" &&
    entry.closeout_readiness.close_ticket_allowed
  ) {
    return "attach_launch_evidence";
  }

  if (entry.production_launch_evidence.status === "not_applicable") {
    return "review_diagnostic_only";
  }

  if (
    entry.production_launch_evidence.blocker_codes.includes(
      "secret_fields_redacted",
    ) ||
    entry.redaction_summary.redaction_status === "redacted"
  ) {
    return "rerun_authenticated_smoke";
  }

  if (entry.closeout_readiness.status === "missing_audit_verification") {
    return "attach_audit_verification";
  }

  if (entry.closeout_readiness.status === "missing_required_evidence") {
    return "attach_missing_evidence";
  }

  return "rerun_authenticated_smoke";
}

function buildSupportActionLogRedactionReviewHref(input: {
  filters: Record<string, unknown>;
  format: string;
}) {
  const search = new URLSearchParams();
  search.set("format", input.format);

  for (const [key, value] of Object.entries(input.filters)) {
    if (
      value === null ||
      value === undefined ||
      key === "action_log_id" ||
      key === "limit"
    ) {
      continue;
    }

    search.set(key, String(value));
  }

  const limit = input.filters.limit;
  if (typeof limit === "number") {
    search.set("limit", String(limit));
  }

  return `/api/billing/support-tickets?${search.toString()}`;
}

export function readSupportActionLogRedactionSummary(
  receipt: Record<string, unknown>,
) {
  const candidateSanitizations = [
    receipt.probe_receipt_sanitization,
    receipt.smoke_result_sanitization,
  ].filter(isRecord);
  const redactedFieldPaths = uniqueStrings(
    candidateSanitizations.flatMap((sanitization) => [
      ...readUnknownStringArray(sanitization.redacted_fields),
      ...readUnknownStringArray(sanitization.redacted_field_paths),
    ]),
  );
  const plaintextKeyRemoved =
    redactedFieldPaths.length > 0 ||
    candidateSanitizations.some(
      (sanitization) => sanitization.plaintext_key_removed === true,
    );

  return {
    object: "billing_support_action_log_redaction_summary" as const,
    plaintext_key_removed: plaintextKeyRemoved,
    redacted_field_count: redactedFieldPaths.length,
    redacted_field_paths: redactedFieldPaths,
    redaction_status: plaintextKeyRemoved
      ? ("redacted" as const)
      : ("clean" as const),
  };
}

export function readSupportActionLogProductionLaunchEvidence(
  receipt: Record<string, unknown>,
): SupportActionLogProductionLaunchEvidence {
  const evidence = isRecord(receipt.production_launch_evidence)
    ? receipt.production_launch_evidence
    : null;

  if (!evidence) {
    return {
      object: "billing_support_action_log_production_launch_evidence_summary",
      status: "not_applicable",
      launch_evidence_allowed: false,
      blocker_codes: [],
      required_evidence_hrefs: [],
      next_operator_step:
        "This support-action-log row is not an API key production launch evidence receipt.",
    };
  }

  const rawLaunchEvidenceReady =
    readApiKeyAuthenticatedSmokeLaunchEvidenceAllowed(receipt);
  const status =
    rawLaunchEvidenceReady &&
      evidence.status === "ready_for_launch" &&
      evidence.launch_evidence_allowed === true
      ? "ready_for_launch"
      : "not_ready_for_launch";
  const blockerCodes = uniqueStrings([
    ...readUnknownStringArray(evidence.blocker_codes),
    ...(rawLaunchEvidenceReady
      ? []
      : ["authenticated_smoke_evidence_invalid"]),
  ]);

  return {
    object: "billing_support_action_log_production_launch_evidence_summary",
    status,
    launch_evidence_allowed:
      rawLaunchEvidenceReady && status === "ready_for_launch",
    blocker_codes: blockerCodes,
    required_evidence_hrefs: readUnknownStringArray(
      evidence.required_evidence_hrefs,
    ),
    next_operator_step:
      readUnknownString(evidence.next_operator_step) ??
      (status === "ready_for_launch"
        ? "Attach this action-log row as API key production launch evidence."
        : "Repair the authenticated smoke result before using it as launch evidence."),
  };
}

function readSupportActionLogRetryGuidanceSummary(
  receipt: Record<string, unknown>,
): SupportActionLogRetryGuidanceSummary | null {
  const guidance = receipt.retry_guidance;

  if (!isRecord(guidance)) {
    return null;
  }

  if (
    guidance.object !== "billing_support_api_key_create_failure_retry_guidance"
  ) {
    return null;
  }

  const recommendedAction = readUnknownString(guidance.recommended_action);
  const userMessage = readUnknownString(guidance.user_message);

  if (!recommendedAction || !userMessage) {
    return null;
  }

  return {
    object: "billing_support_action_log_retry_guidance_summary",
    recommended_action: recommendedAction,
    retry_allowed: guidance.retry_allowed === true,
    retry_endpoint: readUnknownString(guidance.retry_endpoint),
    readiness_endpoint: readUnknownString(guidance.readiness_endpoint),
    support_ticket_endpoint: readUnknownString(
      guidance.support_ticket_endpoint,
    ),
    user_message: userMessage,
    operator_steps: readUnknownStringArray(guidance.operator_steps),
  };
}

function isSupportCloseoutLogRow(
  value: SupportCloseoutLogRow | null,
): value is SupportCloseoutLogRow {
  return value !== null;
}

function isCloseoutReadiness(
  value: Record<string, unknown>,
): value is SupportActionLogRow["closeout_readiness"] {
  return (
    value.object === "billing_support_action_log_closeout_readiness" &&
    typeof value.status === "string" &&
    typeof value.close_ticket_allowed === "boolean"
  );
}

function readCloseoutAction(
  value: string,
): SupportCloseoutActionReceipt["closeout_action"] {
  if (
    value === "attach_audit_verification" ||
    value === "attach_evidence" ||
    value === "close_ticket" ||
    value === "rerun_apply"
  ) {
    return value;
  }

  return "rerun_apply";
}

function readCloseoutStatus(
  value: string,
): SupportCloseoutActionReceipt["closeout_status"] {
  if (
    value === "ready_to_close" ||
    value === "dry_run_only" ||
    value === "missing_required_evidence" ||
    value === "missing_audit_verification"
  ) {
    return value;
  }

  return "dry_run_only";
}

async function readSupportActionLogRowById(input: {
  actionLogId: string;
  userId: string;
}) {
  const rows = await db
    .select({
      action: supportActionLog.action,
      applyStatus: supportActionLog.applyStatus,
      auditVerificationHref: supportActionLog.auditVerificationHref,
      auditVerificationStatus: supportActionLog.auditVerificationStatus,
      authType: supportActionLog.authType,
      category: supportActionLog.category,
      createdAt: supportActionLog.createdAt,
      dryRun: supportActionLog.dryRun,
      evidenceHrefs: supportActionLog.evidenceHrefs,
      id: supportActionLog.id,
      missingRequiredEvidenceHrefs:
        supportActionLog.missingRequiredEvidenceHrefs,
      operatorNote: supportActionLog.operatorNote,
      queueName: supportActionLog.queueName,
      receiptJson: supportActionLog.receiptJson,
      requestItemRank: supportActionLog.requestItemRank,
      requiredEvidenceHrefs: supportActionLog.requiredEvidenceHrefs,
      severity: supportActionLog.severity,
      supportAction: supportActionLog.supportAction,
    })
    .from(supportActionLog)
    .where(
      and(
        eq(supportActionLog.id, input.actionLogId),
        eq(supportActionLog.userId, input.userId),
      ),
    )
    .limit(1);

  return rows[0] ?? null;
}

function buildSupportCloseoutBlockedReasons(input: {
  evidenceHrefs: Array<string>;
  requestedAction: SupportCloseoutActionReceipt["closeout_action"];
  requestedStatus: SupportCloseoutActionReceipt["closeout_status"];
  sourceEntry: SupportActionLogRow;
}) {
  const reasons: Array<string> = [];

  if (input.requestedAction !== input.sourceEntry.closeout_action.action) {
    reasons.push(
      `requested closeout_action must match source_action_log.closeout_action.action=${input.sourceEntry.closeout_action.action}`,
    );
  }

  if (input.requestedStatus !== input.sourceEntry.closeout_readiness.status) {
    reasons.push(
      `requested closeout_status must match source_action_log.closeout_readiness.status=${input.sourceEntry.closeout_readiness.status}`,
    );
  }

  if (
    input.requestedAction === "close_ticket" &&
    !input.sourceEntry.closeout_readiness.close_ticket_allowed
  ) {
    reasons.push(
      "close_ticket requires source_action_log.closeout_readiness.close_ticket_allowed=true",
    );
  }

  if (
    input.requestedAction === "attach_evidence" &&
    input.evidenceHrefs.length === 0
  ) {
    reasons.push("attach_evidence requires at least one evidence_hrefs item");
  }

  if (
    input.requestedAction === "attach_audit_verification" &&
    input.evidenceHrefs.length === 0
  ) {
    reasons.push(
      "attach_audit_verification requires at least one audit evidence href",
    );
  }

  return reasons;
}

function isSupportCloseoutBatchEntryCompatible(
  leadDecision: SupportCloseoutBatchLeadDecision,
  entry: SupportCloseoutReconciliationEntry,
) {
  if (leadDecision === "close_ready") {
    return entry.reconciliation_status === "close_ready";
  }

  if (leadDecision === "replay_blocked_receipts") {
    return (
      entry.reconciliation_status === "blocked_needs_replay" ||
      entry.reconciliation_status === "evidence_attachment_required"
    );
  }

  return entry.reconciliation_status === "audit_attachment_required";
}

function readSupportCloseoutBatchReplayPlan(
  leadDecision: SupportCloseoutBatchLeadDecision,
  entry: SupportCloseoutReconciliationEntry,
  evidenceHrefs: Array<string>,
): {
  closeoutAction: SupportCloseoutActionReceipt["closeout_action"];
  closeoutStatus: SupportCloseoutActionReceipt["closeout_status"];
  evidenceHrefs: Array<string>;
} | null {
  if (!isSupportCloseoutBatchEntryCompatible(leadDecision, entry)) {
    return null;
  }

  if (leadDecision === "close_ready") {
    return {
      closeoutAction: "close_ticket",
      closeoutStatus: "ready_to_close",
      evidenceHrefs:
        evidenceHrefs.length > 0 ? evidenceHrefs : entry.evidence_hrefs,
    };
  }

  if (leadDecision === "attach_audit_verification") {
    return {
      closeoutAction: "attach_audit_verification",
      closeoutStatus: "missing_audit_verification",
      evidenceHrefs,
    };
  }

  return {
    closeoutAction: "attach_evidence",
    closeoutStatus: "missing_required_evidence",
    evidenceHrefs,
  };
}

function buildSupportActionLogCloseoutAction(input: {
  actionLogId: string;
  closeoutReadiness: SupportActionLogRow["closeout_readiness"];
  supportAction: string | null;
}): SupportActionLogRow["closeout_action"] {
  const href = `/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=${input.supportAction ?? "all"}&format=support-action-log&apply_status=recorded&closeout_status=${input.closeoutReadiness.status}#${input.actionLogId}`;

  const baseRequestBody = {
    action_log_id: input.actionLogId,
    closeout_status: input.closeoutReadiness.status,
    support_action: input.supportAction ?? "all",
  };

  if (input.closeoutReadiness.status === "ready_to_close") {
    return {
      object: "billing_support_action_log_closeout_action",
      action: "close_ticket",
      action_log_id: input.actionLogId,
      allowed: true,
      href,
      method: "POST",
      request_body: {
        ...baseRequestBody,
        action: "apply_closeout_action",
        closeout_action: "close_ticket",
        close_ticket_allowed: true,
      },
      next_operator_step:
        "Use request_body as the support-ticket closeout payload and attach this action-log entry as evidence.",
    };
  }

  if (input.closeoutReadiness.status === "missing_required_evidence") {
    return {
      object: "billing_support_action_log_closeout_action",
      action: "attach_evidence",
      action_log_id: input.actionLogId,
      allowed: false,
      href,
      method: "POST",
      request_body: {
        ...baseRequestBody,
        action: "apply_closeout_action",
        closeout_action: "attach_evidence",
        close_ticket_allowed: false,
      },
      next_operator_step:
        "Attach every missing evidence href, then re-run the operator apply receipt before closing.",
    };
  }

  if (input.closeoutReadiness.status === "missing_audit_verification") {
    return {
      object: "billing_support_action_log_closeout_action",
      action: "attach_audit_verification",
      action_log_id: input.actionLogId,
      allowed: false,
      href,
      method: "POST",
      request_body: {
        ...baseRequestBody,
        action: "apply_closeout_action",
        closeout_action: "attach_audit_verification",
        close_ticket_allowed: false,
      },
      next_operator_step:
        "Attach audit verification evidence before marking the support ticket closed.",
    };
  }

  return {
    object: "billing_support_action_log_closeout_action",
    action: "rerun_apply",
    action_log_id: input.actionLogId,
    allowed: false,
    href,
    method: "POST",
    request_body: {
      ...baseRequestBody,
      action: "apply_closeout_action",
      closeout_action: "rerun_apply",
      close_ticket_allowed: false,
    },
    next_operator_step:
      "Run an approved non-dry-run operator apply request to create a closeable action-log entry.",
  };
}

function buildSupportActionLogCloseoutReadiness(input: {
  auditVerificationHref: string | null;
  dryRun: boolean;
  missingRequiredEvidenceHrefs: Array<string>;
  requiredEvidenceHrefs: Array<string>;
}): SupportActionLogRow["closeout_readiness"] {
  if (input.missingRequiredEvidenceHrefs.length > 0) {
    return {
      object: "billing_support_action_log_closeout_readiness",
      status: "missing_required_evidence",
      missing_required_evidence_count:
        input.missingRequiredEvidenceHrefs.length,
      required_evidence_count: input.requiredEvidenceHrefs.length,
      audit_verification_required: input.auditVerificationHref === null,
      close_ticket_allowed: false,
      next_operator_step:
        "Attach every required evidence href, then re-run the operator apply request before closing the support queue.",
    };
  }

  if (input.auditVerificationHref === null) {
    return {
      object: "billing_support_action_log_closeout_readiness",
      status: "missing_audit_verification",
      missing_required_evidence_count: 0,
      required_evidence_count: input.requiredEvidenceHrefs.length,
      audit_verification_required: true,
      close_ticket_allowed: false,
      next_operator_step:
        "Create or link audit verification evidence before marking this support queue as closed.",
    };
  }

  if (input.dryRun) {
    return {
      object: "billing_support_action_log_closeout_readiness",
      status: "dry_run_only",
      missing_required_evidence_count: 0,
      required_evidence_count: input.requiredEvidenceHrefs.length,
      audit_verification_required: false,
      close_ticket_allowed: false,
      next_operator_step:
        "Run the approved non-dry-run operator request to create a closeable action log receipt.",
    };
  }

  return {
    object: "billing_support_action_log_closeout_readiness",
    status: "ready_to_close",
    missing_required_evidence_count: 0,
    required_evidence_count: input.requiredEvidenceHrefs.length,
    audit_verification_required: false,
    close_ticket_allowed: true,
    next_operator_step:
      "Use this durable log entry as the closeout evidence for the support ticket.",
  };
}

function readJsonRecord(value: string) {
  try {
    const parsed = JSON.parse(value) as unknown;
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function readUnknownString(value: unknown) {
  return typeof value === "string" && value.trim().length > 0
    ? value.trim()
    : null;
}

function readUnknownNumber(value: unknown) {
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
}

function readUnknownStringArray(value: unknown) {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === "string")
    : [];
}

function readJsonStringArray(value: string | null) {
  if (!value) {
    return [];
  }

  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed)
      ? parsed.filter((item): item is string => typeof item === "string")
      : [];
  } catch {
    return [];
  }
}

function readStringField(record: Record<string, unknown>, key: string) {
  const value = record[key];
  return typeof value === "string" && value.trim().length > 0
    ? value.trim()
    : null;
}

function readOptionalFilterString(value: string | null | undefined) {
  return typeof value === "string" && value.trim().length > 0
    ? value.trim()
    : "all";
}

function readStringFieldArray(record: Record<string, unknown>, key: string) {
  const value = record[key];
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === "string")
    : [];
}

function isNonEmptyString(value: string | null): value is string {
  return typeof value === "string" && value.length > 0;
}

function uniqueStrings(values: Array<string>) {
  return Array.from(new Set(values));
}

function csvCell(value: string) {
  if (!/[",\n]/.test(value)) {
    return value;
  }

  return `"${value.replaceAll('"', '""')}"`;
}
