const cadence = "FREQ=MINUTELY;INTERVAL=15";
const generatedAt = new Date().toISOString();
const bundledNodeCommand =
  "/Users/chenya/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/bin/node";
const tsxCliPath = "node_modules/tsx/dist/cli.mjs";
const tscCliPath = "node_modules/typescript/bin/tsc";
const nextInputWorkItemFieldMarkers = [
  "ready_work_items",
  "blocked_work_items",
  "pending_work_items",
];

function tsxCommand(scriptPath: string, args = "") {
  return `${bundledNodeCommand} ${tsxCliPath} ${scriptPath}${args ? ` ${args}` : ""}`;
}

function nodeCommand(scriptPath: string, args = "") {
  return `${bundledNodeCommand} ${scriptPath}${args ? ` ${args}` : ""}`;
}

function tscCommand(args = "") {
  return `${bundledNodeCommand} ${tscCliPath}${args ? ` ${args}` : ""}`;
}

type AutomationRuntimeManifest = {
  acceptance_signals: Array<string>;
  automation_id: "openrouter";
  blocker_taxonomy: Array<AutomationRuntimeBlocker>;
  cadence: typeof cadence;
  entrypoints: AutomationRuntimeEntrypoints;
  generated_at: string;
  next_heartbeat_input: {
    commercial_feature_focus: string;
    current_risks: Array<string>;
    next_api: string;
    next_entrypoint_url: string;
    next_full_slice: string;
    priority_queue: Array<string>;
    verification_commands: Array<string>;
  };
  object: "automation_runtime_manifest";
  priority_queue: Array<AutomationRuntimeTask>;
  required_work_items: Array<string>;
  verification: {
    commands: Array<string>;
    expected_signal: string;
  };
  work_mode: "full_15_minute_product_slice";
};

type AutomationRuntimeWorkOrder = {
  acceptance_report: {
    actual_items: number;
    expected_closeout: string;
    minimum_items: 50;
    rejects_padding: string;
  };
  automation_id: "openrouter";
  cadence: typeof cadence;
  entrypoints: AutomationRuntimeEntrypoints;
  generated_at: string;
  next_heartbeat_input: AutomationRuntimeManifest["next_heartbeat_input"];
  object: "automation_work_order";
  primary_objective: string;
  source_manifest: Pick<
    AutomationRuntimeManifest,
    "blocker_taxonomy" | "priority_queue" | "verification"
  >;
  work_items: Array<AutomationRuntimeWorkItem>;
  work_mode: "full_15_minute_product_slice";
};

type AutomationRuntimeBlocker = {
  blocker: string;
  detection: string;
  next_action: string;
  severity: "blocking" | "warning";
};

type AutomationRuntimeWorkItem = {
  acceptance: Array<string>;
  category:
    | "api_contract"
    | "automation_manifest"
    | "diagnosis"
    | "handoff"
    | "openapi"
    | "product_behavior"
    | "smoke"
    | "source_contract"
    | "support_export"
    | "typescript";
  evidence: string;
  item: string;
  operator_action: string;
  owner_hint: string;
  rank: number;
  required: true;
  status: "blocked" | "done" | "ready";
  status_reason: string;
  verification_command: string;
};

type AutomationRuntimeEntrypoints = {
  automation_contract: string;
  automation_manifest: string;
  automation_preflight: string;
  automation_operator_jsonl: string;
  automation_operator_dispatch: string;
  automation_operator_dispatch_report: string;
  automation_operator_execution_status_overrides: string;
  automation_operator_execution_status_overrides_update: string;
  operator_execution_receipt_artifact: string;
  operator_execution_receipt_csv_artifact: string;
  operator_execution_receipt_markdown_artifact: string;
  operator_execution_status_overrides_artifact: string;
  automation_smoke: string;
  dashboard_onboarding_readiness_api: string;
  dashboard_api_keys_create_api: string;
  dashboard_api_keys_readiness_api: string;
  support_closeout_reconciliation_smoke: string;
  automation_work_order: string;
  automation_work_order_artifact: string;
  hosted_smoke: string;
  support_next_input_artifact: string;
  support_next_input_api: string;
  support_operator_checklist_jsonl_artifact: string;
  support_operator_checklist_api: string;
  support_operator_checklist_markdown_api: string;
  support_operator_checklist_jsonl_api: string;
  support_operator_checklist_csv_api: string;
  support_operator_dispatch_api: string;
  support_operator_dispatch_markdown_api: string;
  support_operator_dispatch_jsonl_api: string;
  support_operator_dispatch_csv_api: string;
  support_operator_dispatch_report_api: string;
  support_operator_dispatch_report_markdown_api: string;
  support_operator_dispatch_report_csv_api: string;
  support_operator_brief_api: string;
  support_operator_brief_markdown_api: string;
  support_operator_brief_csv_api: string;
  support_operator_ready_pack_api: string;
  support_operator_ready_pack_markdown_api: string;
  support_operator_ready_pack_csv_api: string;
  support_operator_ready_pack_report_api: string;
  support_operator_ready_pack_report_markdown_api: string;
  support_operator_ready_pack_report_csv_api: string;
  support_operator_apply_request_pack_api: string;
  support_operator_apply_request_pack_markdown_api: string;
  support_operator_apply_request_pack_csv_api: string;
  support_operator_apply_receipt_api: string;
  support_action_log_api: string;
  support_action_log_markdown_api: string;
  support_action_log_csv_api: string;
  support_api_key_limit_readiness_review_api: string;
  support_api_key_limit_readiness_review_markdown_api: string;
  support_api_key_limit_readiness_review_csv_api: string;
  support_api_key_limit_readiness_dispatch_api: string;
  support_api_key_authenticated_smoke_redacted_log_api: string;
  support_api_key_authenticated_smoke_clean_log_api: string;
  support_api_key_authenticated_smoke_launch_ready_log_api: string;
  support_api_key_authenticated_smoke_launch_blocked_log_api: string;
  support_api_key_authenticated_smoke_redaction_review_api: string;
  support_api_key_authenticated_smoke_launch_ready_redaction_review_api: string;
  support_api_key_authenticated_smoke_launch_blocked_redaction_review_api: string;
  support_api_key_authenticated_smoke_production_launch_review_api: string;
  support_api_key_authenticated_smoke_production_launch_review_markdown_api: string;
  support_api_key_authenticated_smoke_production_launch_review_csv_api: string;
  support_api_key_authenticated_smoke_redaction_review_markdown_api: string;
  support_api_key_authenticated_smoke_redaction_review_csv_api: string;
  support_api_key_authenticated_smoke_redaction_review_closeout_batch_api: string;
  support_api_key_authenticated_smoke_redaction_review_closeout_batch_markdown_api: string;
  support_api_key_authenticated_smoke_redaction_review_closeout_batch_csv_api: string;
  support_closeout_log_api: string;
  support_closeout_log_markdown_api: string;
  support_closeout_log_csv_api: string;
  support_closeout_replay_handoff_support_export: string;
  support_closeout_log_replay_close_api: string;
  support_closeout_log_replay_hold_csv_api: string;
  support_closeout_http_smoke: string;
  support_closeout_browser_smoke: string;
  support_closeout_batch_history_api: string;
  support_closeout_batch_history_markdown_api: string;
  support_closeout_batch_history_csv_api: string;
  support_closeout_batch_history_replayed_recorded_api: string;
  support_closeout_batch_history_unresolved_blocked_api: string;
  support_closeout_ticket_api: string;
  support_ticket_action_pack_api: string;
  support_ticket_action_pack_markdown_api: string;
  support_ticket_action_pack_csv_api: string;
  support_ticket_final_handoff_api: string;
  support_ticket_final_handoff_markdown_api: string;
  support_ticket_final_handoff_csv_api: string;
  support_ticket_final_timeline_api: string;
  support_ticket_final_timeline_markdown_api: string;
  support_ticket_final_timeline_csv_api: string;
  support_ticket_final_timeline_attachment_pack_api: string;
  support_ticket_final_timeline_attachment_pack_markdown_api: string;
  support_ticket_final_timeline_attachment_pack_csv_api: string;
  support_ticket_final_audit_pack_api: string;
  support_ticket_final_audit_pack_markdown_api: string;
  support_ticket_final_audit_pack_csv_api: string;
  support_attachment_coverage_recorded_log_api: string;
  support_attachment_coverage_blocked_log_api: string;
  support_attachment_coverage_repair_log_api: string;
  support_closeout_reconciliation_api: string;
  support_closeout_reconciliation_markdown_api: string;
  support_closeout_reconciliation_csv_api: string;
  support_page: string;
  support_runbook_api: string;
  support_work_order_api: string;
};

type AutomationRuntimeTask = {
  acceptance: Array<string>;
  entrypoint: string;
  rank: number;
  scope: string;
  task: string;
};

const entrypoints: AutomationRuntimeEntrypoints = {
  automation_contract: tsxCommand(
    "scripts/check-automation-heartbeat-contract.ts",
  ),
  automation_manifest: tsxCommand(
    "scripts/build-automation-runtime-manifest.ts",
    "--json",
  ),
  automation_preflight: tsxCommand(
    "scripts/check-automation-runtime-preflight.ts",
  ),
  automation_operator_jsonl: tsxCommand(
    "scripts/check-automation-operator-jsonl.ts",
  ),
  automation_operator_dispatch: tsxCommand(
    "scripts/build-automation-operator-dispatch.ts",
  ),
  automation_operator_dispatch_report: tsxCommand(
    "scripts/build-automation-operator-dispatch-report.ts",
  ),
  automation_operator_execution_status_overrides: tsxCommand(
    "scripts/check-automation-execution-status-overrides.ts",
  ),
  automation_operator_execution_status_overrides_update: tsxCommand(
    "scripts/update-automation-execution-status-overrides.ts",
    '--dispatch-id openrouter-dispatch-01 --status completed --note "Completed this receipt item with evidence."',
  ),
  operator_execution_receipt_artifact:
    ".artifacts/automation/openrouter-operator-execution-receipt.json",
  operator_execution_receipt_csv_artifact:
    ".artifacts/automation/openrouter-operator-execution-receipt.csv",
  operator_execution_receipt_markdown_artifact:
    ".artifacts/automation/openrouter-operator-execution-receipt.md",
  operator_execution_status_overrides_artifact:
    ".artifacts/automation/openrouter-operator-execution-status-overrides.json",
  automation_smoke: tsxCommand("scripts/smoke/automation-heartbeat.ts", "--json"),
  dashboard_onboarding_readiness_api: "/api/onboarding/readiness",
  dashboard_api_keys_create_api: "/api/keys",
  dashboard_api_keys_readiness_api: "/api/keys",
  support_closeout_reconciliation_smoke: tsxCommand(
    "scripts/smoke/support-closeout-reconciliation.ts",
    "--json",
  ),
  support_closeout_http_smoke: tsxCommand(
    "scripts/smoke/support-closeout-http.ts",
    "--json",
  ),
  support_closeout_browser_smoke:
    nodeCommand("scripts/smoke/support-closeout-browser.mjs", "--json"),
  automation_work_order: tsxCommand(
    "scripts/build-automation-runtime-manifest.ts",
    "--work-order",
  ),
  automation_work_order_artifact:
    ".artifacts/automation/openrouter-work-order.json",
  hosted_smoke: `SMOKE_BASE_URL=https://your-hosted-domain.example ${tsxCommand(
    "scripts/smoke/automation-heartbeat.ts",
    "--json",
  )}`,
  support_next_input_artifact:
    ".artifacts/automation/openrouter-next-input.json",
  support_next_input_api:
    "/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=review_budget&format=next-input",
  support_operator_checklist_jsonl_artifact:
    ".artifacts/automation/openrouter-operator-checklist.jsonl",
  support_operator_checklist_api:
    "/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=review_budget&format=operator-checklist&work_item_status=ready",
  support_operator_checklist_markdown_api:
    "/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=review_budget&format=operator-checklist-markdown&work_item_status=ready",
  support_operator_checklist_jsonl_api:
    "/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=review_budget&format=operator-checklist-jsonl&work_item_status=ready",
  support_operator_checklist_csv_api:
    "/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=review_budget&format=operator-checklist-csv&work_item_status=ready",
  support_operator_dispatch_api:
    "/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=review_budget&format=operator-dispatch&work_item_status=ready",
  support_operator_dispatch_markdown_api:
    "/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=review_budget&format=operator-dispatch-markdown&work_item_status=ready",
  support_operator_dispatch_jsonl_api:
    "/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=review_budget&format=operator-dispatch-jsonl&work_item_status=ready",
  support_operator_dispatch_csv_api:
    "/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=review_budget&format=operator-dispatch-csv&work_item_status=ready",
  support_operator_dispatch_report_api:
    "/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=review_budget&format=operator-dispatch-report&work_item_status=ready",
  support_operator_dispatch_report_markdown_api:
    "/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=review_budget&format=operator-dispatch-report-markdown&work_item_status=ready",
  support_operator_dispatch_report_csv_api:
    "/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=review_budget&format=operator-dispatch-report-csv&work_item_status=ready",
  support_operator_brief_api:
    "/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=review_budget&format=operator-brief&work_item_status=ready",
  support_operator_brief_markdown_api:
    "/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=review_budget&format=operator-brief-markdown&work_item_status=ready",
  support_operator_brief_csv_api:
    "/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=review_budget&format=operator-brief-csv&work_item_status=ready",
  support_operator_ready_pack_api:
    "/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=review_budget&format=operator-ready-pack&work_item_status=ready",
  support_operator_ready_pack_markdown_api:
    "/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=review_budget&format=operator-ready-pack-markdown&work_item_status=ready",
  support_operator_ready_pack_csv_api:
    "/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=review_budget&format=operator-ready-pack-csv&work_item_status=ready",
  support_operator_ready_pack_report_api:
    "/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=review_budget&format=operator-ready-pack-report&work_item_status=ready",
  support_operator_ready_pack_report_markdown_api:
    "/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=review_budget&format=operator-ready-pack-report-markdown&work_item_status=ready",
  support_operator_ready_pack_report_csv_api:
    "/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=review_budget&format=operator-ready-pack-report-csv&work_item_status=ready",
  support_operator_apply_request_pack_api:
    "/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=review_budget&format=operator-apply-request-pack",
  support_operator_apply_request_pack_markdown_api:
    "/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=review_budget&format=operator-apply-request-pack-markdown",
  support_operator_apply_request_pack_csv_api:
    "/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=review_budget&format=operator-apply-request-pack-csv",
  support_operator_apply_receipt_api:
    "/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=review_budget",
  support_action_log_api:
    "/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=review_budget&format=support-action-log",
  support_action_log_markdown_api:
    "/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=review_budget&format=support-action-log-markdown",
  support_action_log_csv_api:
    "/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=review_budget&format=support-action-log-csv",
  support_api_key_limit_readiness_review_api:
    "/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=api_key_limit_readiness_review&apply_status=recorded&format=support-action-log-limit-readiness-review",
  support_api_key_limit_readiness_review_markdown_api:
    "/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=api_key_limit_readiness_review&apply_status=recorded&format=support-action-log-limit-readiness-review-markdown",
  support_api_key_limit_readiness_review_csv_api:
    "/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=api_key_limit_readiness_review&apply_status=recorded&format=support-action-log-limit-readiness-review-csv",
  support_api_key_limit_readiness_dispatch_api:
    "/api/billing/support-tickets action=dispatch_limit_readiness_remediation",
  support_api_key_authenticated_smoke_redacted_log_api:
    "/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=api_key_authenticated_smoke&apply_status=recorded&redaction_status=redacted&format=support-action-log",
  support_api_key_authenticated_smoke_clean_log_api:
    "/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=api_key_authenticated_smoke&apply_status=recorded&redaction_status=clean&format=support-action-log",
  support_api_key_authenticated_smoke_launch_ready_log_api:
    "/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=api_key_authenticated_smoke&apply_status=recorded&production_launch_status=ready_for_launch&format=support-action-log",
  support_api_key_authenticated_smoke_launch_blocked_log_api:
    "/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=api_key_authenticated_smoke&apply_status=recorded&production_launch_status=not_ready_for_launch&format=support-action-log",
  support_api_key_authenticated_smoke_redaction_review_api:
    "/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=api_key_authenticated_smoke&apply_status=recorded&redaction_status=redacted&format=support-action-log-redaction-review",
  support_api_key_authenticated_smoke_launch_ready_redaction_review_api:
    "/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=api_key_authenticated_smoke&apply_status=recorded&redaction_status=redacted&production_launch_status=ready_for_launch&format=support-action-log-redaction-review",
  support_api_key_authenticated_smoke_launch_blocked_redaction_review_api:
    "/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=api_key_authenticated_smoke&apply_status=recorded&redaction_status=redacted&production_launch_status=not_ready_for_launch&format=support-action-log-redaction-review",
  support_api_key_authenticated_smoke_production_launch_review_api:
    "/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=api_key_authenticated_smoke&apply_status=recorded&format=support-action-log-production-launch-review",
  support_api_key_authenticated_smoke_production_launch_review_markdown_api:
    "/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=api_key_authenticated_smoke&apply_status=recorded&format=support-action-log-production-launch-review-markdown",
  support_api_key_authenticated_smoke_production_launch_review_csv_api:
    "/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=api_key_authenticated_smoke&apply_status=recorded&format=support-action-log-production-launch-review-csv",
  support_api_key_authenticated_smoke_redaction_review_markdown_api:
    "/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=api_key_authenticated_smoke&apply_status=recorded&redaction_status=redacted&format=support-action-log-redaction-review-markdown",
  support_api_key_authenticated_smoke_redaction_review_csv_api:
    "/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=api_key_authenticated_smoke&apply_status=recorded&redaction_status=redacted&format=support-action-log-redaction-review-csv",
  support_api_key_authenticated_smoke_redaction_review_closeout_batch_api:
    "/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=api_key_authenticated_smoke&apply_status=recorded&redaction_status=redacted&format=support-action-log-redaction-review-closeout-batch",
  support_api_key_authenticated_smoke_redaction_review_closeout_batch_markdown_api:
    "/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=api_key_authenticated_smoke&apply_status=recorded&redaction_status=redacted&format=support-action-log-redaction-review-closeout-batch-markdown",
  support_api_key_authenticated_smoke_redaction_review_closeout_batch_csv_api:
    "/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=api_key_authenticated_smoke&apply_status=recorded&redaction_status=redacted&format=support-action-log-redaction-review-closeout-batch-csv",
  support_closeout_log_api:
    "/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=review_budget&format=support-closeout-log&applied_status=recorded",
  support_closeout_log_markdown_api:
    "/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=review_budget&format=support-closeout-log-markdown&applied_status=recorded",
  support_closeout_log_csv_api:
    "/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=review_budget&format=support-closeout-log-csv&applied_status=blocked",
  support_closeout_replay_handoff_support_export:
    "/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=review_budget&format=support-closeout-log&applied_status=recorded&replay_handoff_decision=close_ticket",
  support_closeout_log_replay_close_api:
    "/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=review_budget&format=support-closeout-log&applied_status=recorded&replay_handoff_decision=close_ticket",
  support_closeout_log_replay_hold_csv_api:
    "/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=review_budget&format=support-closeout-log-csv&applied_status=recorded&replay_handoff_decision=hold_ticket",
  support_closeout_batch_history_api:
    "/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=review_budget&format=support-closeout-batch-history&applied_status=all&closeout_status=all&limit=50",
  support_closeout_batch_history_markdown_api:
    "/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=review_budget&format=support-closeout-batch-history-markdown&applied_status=all&closeout_status=all&limit=50",
  support_closeout_batch_history_csv_api:
    "/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=review_budget&format=support-closeout-batch-history-csv&applied_status=all&closeout_status=all&limit=50",
  support_closeout_batch_history_replayed_recorded_api:
    "/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=review_budget&format=support-closeout-batch-history&applied_status=all&closeout_status=all&limit=50&replay_audit_status=replayed_recorded",
  support_closeout_batch_history_unresolved_blocked_api:
    "/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=review_budget&format=support-closeout-batch-history&applied_status=all&closeout_status=all&limit=50&replay_audit_status=unresolved_blocked",
  support_closeout_ticket_api:
    "/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=review_budget&format=ticket",
  support_ticket_action_pack_api:
    "/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=review_budget&format=support-ticket-action-pack",
  support_ticket_action_pack_markdown_api:
    "/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=review_budget&format=support-ticket-action-pack-markdown",
  support_ticket_action_pack_csv_api:
    "/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=review_budget&format=support-ticket-action-pack-csv",
  support_ticket_final_handoff_api:
    "/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=review_budget&format=support-ticket-final-handoff",
  support_ticket_final_handoff_markdown_api:
    "/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=review_budget&format=support-ticket-final-handoff-markdown",
  support_ticket_final_handoff_csv_api:
    "/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=review_budget&format=support-ticket-final-handoff-csv",
  support_ticket_final_timeline_api:
    "/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=review_budget&format=support-ticket-final-timeline",
  support_ticket_final_timeline_markdown_api:
    "/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=review_budget&format=support-ticket-final-timeline-markdown",
  support_ticket_final_timeline_csv_api:
    "/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=review_budget&format=support-ticket-final-timeline-csv",
  support_ticket_final_timeline_attachment_pack_api:
    "/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=review_budget&format=support-ticket-final-timeline-attachment-pack",
  support_ticket_final_timeline_attachment_pack_markdown_api:
    "/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=review_budget&format=support-ticket-final-timeline-attachment-pack-markdown",
  support_ticket_final_timeline_attachment_pack_csv_api:
    "/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=review_budget&format=support-ticket-final-timeline-attachment-pack-csv",
  support_ticket_final_audit_pack_api:
    "/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=review_budget&format=support-ticket-final-audit-pack",
  support_ticket_final_audit_pack_markdown_api:
    "/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=review_budget&format=support-ticket-final-audit-pack-markdown",
  support_ticket_final_audit_pack_csv_api:
    "/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=review_budget&format=support-ticket-final-audit-pack-csv",
  support_attachment_coverage_recorded_log_api:
    "/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=review_budget&format=support-closeout-log&applied_status=recorded&action_type=record_final_timeline_attachment_coverage",
  support_attachment_coverage_blocked_log_api:
    "/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=review_budget&format=support-closeout-log&applied_status=blocked&action_type=record_final_timeline_attachment_coverage",
  support_attachment_coverage_repair_log_api:
    "/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=review_budget&format=support-closeout-log&applied_status=blocked&action_type=record_final_timeline_attachment_coverage&closeout_status=missing_required_evidence",
  support_closeout_reconciliation_api:
    "/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=review_budget&format=support-closeout-reconciliation&applied_status=blocked",
  support_closeout_reconciliation_markdown_api:
    "/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=review_budget&format=support-closeout-reconciliation-markdown&applied_status=recorded",
  support_closeout_reconciliation_csv_api:
    "/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=review_budget&format=support-closeout-reconciliation-csv&applied_status=all",
  support_page: "/support",
  support_runbook_api:
    "/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=review_budget&format=runbook",
  support_work_order_api:
    "/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=review_budget&format=work-order",
};

const blockerTaxonomy: Array<AutomationRuntimeBlocker> = [
  {
    blocker: "local_dev_server_unavailable",
    detection: "automation_runtime_preflight.checks.http_support_page.status",
    next_action:
      "Start the app when Vite can load native bindings, or use hosted SMOKE_BASE_URL.",
    severity: "blocking",
  },
  {
    blocker: "database_unavailable",
    detection: "automation_runtime_preflight.checks.database_ping.status",
    next_action:
      "Start PostgreSQL for authenticated local smoke, or target a hosted environment with DATABASE_URL configured.",
    severity: "blocking",
  },
  {
    blocker: "vite_rolldown_native_binding_failure",
    detection:
      "automation_runtime_preflight.checks.vite_dev_probe.details.native_binding_failure",
    next_action:
      "Refresh local node_modules optional native bindings before relying on local Vite dev/build.",
    severity: "blocking",
  },
  {
    blocker: "package_manager_unavailable",
    detection: "automation_runtime_preflight.checks.command:npm|pnpm.status",
    next_action:
      "Use the bundled Node command with node_modules/tsx/dist/cli.mjs and checked-in scripts until npm or pnpm is restored.",
    severity: "warning",
  },
  {
    blocker: "hosted_smoke_missing",
    detection: "SMOKE_BASE_URL",
    next_action:
      "Set SMOKE_BASE_URL to staging/production and rerun the automation smoke when local dev is blocked.",
    severity: "warning",
  },
];

const priorityQueue: Array<AutomationRuntimeTask> = [
  {
    acceptance: [
      "GET /api/onboarding/readiness returns personal_user_onboarding_readiness for an authenticated personal user.",
      "The readiness response covers default workspace, credits, active API keys, provider runtime configuration, recommended model, first_success_smoke.operator_packet, and next_best_action.",
      "first_success_smoke.operator_packet contains curl_command, blocked_until, evidence_hrefs, acceptance_checks, and GET/POST steps for /v1/models, Playground, /v1/chat/completions, and Dashboard activity.",
      "Dashboard first-run panel consumes getPersonalOnboardingReadiness, renders data-personal-onboarding-readiness, shows ready/blocked checks, and points the primary CTA at next_best_action.",
      "The api_key_missing next_best_action points at /dashboard#api-key-create, the real create-key control, not the API Keys summary card.",
      "The api_key_missing next_best_action and matching readiness step expose ui_action.kind=focus_create_key_form with target_id=api-key-create so SDKs, support tools, and Dashboard agree this is an in-page form focus action.",
      "The Dashboard first-run api_key_missing CTA uses data-dashboard-first-run-create-key-action to scroll to the create-key target, update the URL hash, show a create-form notice, and focus the API-key name input.",
      "The API-key creation area renders labeled name, allowed-models, RPM, budget, reset interval, expiration, and workspace fields before the final Create key action.",
      "After Dashboard stores the one-time plaintext key in Playground localStorage, Playground renders data-playground-dashboard-first-run with the selected model, /v1/chat/completions endpoint, one-click first-request action, and copyable request body.",
      "After the first Playground request succeeds, Playground renders data-playground-first-success-evidence with a sanitized playground_first_success_evidence receipt containing generation id, provider, route summary, usage, and estimated cost without exposing the API key.",
      "After first-success evidence renders, Playground also renders data-playground-first-success-support-handoff and copies a redacted playground_first_success_support_handoff with request body, route/cost evidence, and Dashboard activity/Credits/API Keys verification links.",
      "After a successful Playground request, Playground writes the latest redacted playground_first_success_support_handoff to ai-gateway-playground-first-success-support-handoff browser storage, and Dashboard renders data-dashboard-playground-first-success-record with model, generation, provider, source, cost, and direct usage/Credits/API Keys links.",
      "Dashboard first-success record now renders data-dashboard-playground-first-success-post-success-verification, matching the saved Playground generation id to server usage activity and a nearby wallet ledger debit when available.",
      "Dashboard first-success record now renders data-dashboard-playground-first-success-next-actions with copy-generation, continue-Playground, try-next-model, and create-scoped-key actions so a normal user can keep using multiple models after the first successful request.",
      "/api/onboarding/readiness now exposes first_success_smoke.post_success_next_actions with Dashboard selectors, href templates, and the continue_multi_model_usage_after_first_success goal so the post-success multi-model path is API-owned instead of a local-only Dashboard convention.",
      "Dashboard first-success record now renders data-dashboard-playground-first-success-next-readiness with the next recommended model, estimated 128-token smoke cost, wallet coverage, and active-key scope status before the user clicks try-next-model.",
      "Dashboard post-success next actions now copy dashboard_playground_first_success_next_model_preflight with current generation id, next model, 32+128 token smoke cost, wallet coverage, key-scope status, and redacted next-action links.",
      "Dashboard carries next-model scoped-key context into data-dashboard-api-key-next-model-create-context and preserves the created key plus Playground retry link in data-dashboard-api-key-next-model-create-receipt.",
      "Dashboard next-model scoped-key receipts now expose data-dashboard-api-key-next-model-open-playground-with-key so the one-time plaintext key is handed to Playground localStorage for the second-model test without leaking it in the URL.",
      "Playground now recognizes handoff=second_model, renders data-playground-dashboard-second-model, and tags first-success evidence with source.second_model_handoff for the second-model smoke path.",
      "Dashboard now renders data-dashboard-playground-second-model-success-record from source.second_model_handoff so users can confirm a second model worked and jump to exact Activity/Billing evidence.",
      "/api/onboarding/readiness now exposes first_success_smoke.second_model_success_verification with the handoff=second_model Playground template, required Dashboard/Playground selectors, and evidence.source.second_model_handoff fields for API-owned multi-model proof.",
      "Dashboard now renders data-dashboard-multi-model-readiness with no_model/single_model/second_model/multi_model statuses so normal users can see whether usage or wallet-ledger evidence is still pending.",
      "/api/onboarding/readiness now returns multi_model_readiness with the 0/1/2-model status enum, evidence policy, target count, and Dashboard selector so the multi-model summary is a shared API contract with Dashboard evidence overlay.",
      "First-success Dashboard and Playground links now carry generation-focused Activity and Billing hrefs so /activity?generation=... highlights the usage row and /billing?generation=...#ledger highlights the linked wallet debit row.",
      "Generation-focused Activity and Billing panels now include copy-generation, cross-evidence, generation-detail, receipt-detail, and Playground retry actions so ordinary users can continue debugging the first successful model request.",
      "When /v1/chat/completions returns model_not_allowed for a scoped key, Playground renders data-playground-model-scope-failure-recovery with requested model, endpoint, status, Dashboard API Keys links, scoped key creation link, and a copyable playground_model_scope_failure_recovery packet that excludes the API key and raw prompt.",
      "When Dashboard API key controls are saved after editing allowed_models, PATCH /api/keys returns dashboard_api_key_scope_update_receipt and Dashboard renders data-dashboard-api-key-scope-update-receipt with effective scope, allowed models, the next /v1/chat/completions test model, and a Playground recovery href.",
      "The Playground model_not_allowed recovery action now links to /dashboard?scope_repair_model=...#api-keys, and Dashboard consumes it as dashboard_api_key_scope_repair_prefill to append the failed model to the highlighted key allowlist without auto-saving.",
      "After the repaired key controls are saved, Dashboard keeps the scope repair panel in saved state and exposes a model-specific /playground?model=... retry link for the failed model.",
      "When that retry link returns to /playground?model=...&scope_repair_status=saved, Playground renders data-playground-scope-repair-return with the repaired model, /v1/chat/completions endpoint, one-click retry action, and copyable retry request body.",
      "After the scope-repair retry succeeds, Playground first-success evidence includes evidence.source.scope_repair_retry=true and /api/onboarding/readiness exposes first_success_smoke.scope_repair_retry_verification for Dashboard and support verification.",
      "/api/onboarding/readiness now returns first_success_smoke.support_handoff_contract with the copy object, UI selector, required fields, redacted authorization policy, and Dashboard activity/Credits/API Keys verification hrefs.",
      "Dashboard first-run smoke pack now renders data-personal-onboarding-support-handoff-contract so operators can inspect the server-owned support handoff contract before running the first model request.",
      "/api/onboarding/readiness now returns first_success_smoke.post_success_verification with Dashboard activity, Credits ledger, and API key status checks for the first successful model request.",
      "Dashboard first-run smoke pack now renders data-personal-onboarding-post-success-verification so normal users and support operators can verify usage, wallet, and key evidence after Playground success.",
      "/api/onboarding/readiness now returns recommended_models with Playground hrefs, provider-diverse choices, trial reasons, and context windows while preserving recommended_model as the first choice.",
      "Dashboard first-run panel now renders data-personal-onboarding-recommended-models so personal users can try multiple models directly from onboarding.",
      "Dashboard recommended model cards now expose data-personal-onboarding-recommended-model-create-key, fill the create-key allowed_models field, and focus /dashboard#api-key-create with a model-specific notice.",
      "/api/onboarding/readiness now returns recommended_model_key_creation with allowed_models field mapping, recommended_models[].id source mapping, required Dashboard selectors, and the Playground browser-local key handoff selector.",
      "recommended_model_key_creation now includes confirmation_panel with data-dashboard-api-key-create-confirmation, empty_allowed_models_behavior=all_models_allowed, and fields for allowed_models, model_name, provider, and next_step.",
      "recommended_model_key_creation now includes create_form_preflight object=personal_onboarding_create_key_preflight with data-dashboard-api-key-create-preflight and checks for name, model scope, limits, expiration, and workspace selection before creation.",
      "Dashboard first-run panel now renders data-personal-onboarding-recommended-model-key-creation so support and automation can verify recommended model -> scoped API key -> Playground handoff without guessing DOM behavior.",
      "Dashboard API-key create form now renders data-dashboard-api-key-create-confirmation so normal users can preview whether the key is scoped to one model, multiple models, or all models before creating it.",
      "Dashboard API-key create form now renders data-dashboard-api-key-create-preflight so normal users can see which create-key defaults are ready versus still worth reviewing before clicking Create key.",
      "POST /api/keys create_receipt now includes dashboard_api_key_post_create_checklist with data-dashboard-api-key-post-create-checklist, required_before_leaving_page, and steps for copy_secret, test_models, run_first_chat, open_playground, and verify_usage.",
      "POST /api/keys create_receipt now includes dashboard_api_key_create_scope_receipt with data-dashboard-api-key-create-scope-receipt, allowed_models, empty_allowed_models_behavior=all_models_allowed, mode, and recovery_hint so the user sees the actual key scope after creation.",
      "Dashboard renders data-dashboard-api-key-create-scope-receipt in the one-time key receipt so the pre-create model-scope preview is confirmed after the key is created.",
      "/api/onboarding/readiness now returns multi_model_smoke_matrix with one /v1/chat/completions request body, curl command, Playground href, and allowed_models scope value per recommended model.",
      "Dashboard first-run panel now renders data-personal-onboarding-multi-model-smoke-matrix and per-model data-personal-onboarding-multi-model-smoke-row entries so a normal user or operator can validate more than one recommended model.",
      "/api/onboarding/readiness now returns multi_model_quickstart with primary_goal=create_scoped_key_then_run_playground and user-facing cards for creating scoped keys, opening Playground, copying request bodies, and verifying usage for every recommended model.",
      "Dashboard first-run panel now renders data-personal-onboarding-multi-model-quickstart cards with create-key, open-Playground, and copy-request actions so a normal personal user does not need to read the operator smoke matrix.",
      "Dashboard renders data-personal-onboarding-first-success-smoke plus the operator_packet curl and acceptance checks for the personal user's first model call.",
      "Dashboard Open Playground link uses first_success_smoke.playground_href so the recommended available model carries into the first browser run.",
      "Dashboard source contract fails if readiness UI stops rendering blocker codes, next action, or recommended model handoff.",
      "OpenAPI documents /api/onboarding/readiness for downstream SDK, operator, and support tooling.",
    ],
    entrypoint: entrypoints.dashboard_onboarding_readiness_api,
    rank: 1,
    scope: "personal_user_first_success_readiness",
    task: "Turn the personal user onboarding readiness API into a Dashboard first-success guide and verify the next run can continue from the UI.",
  },
  {
    acceptance: [
      "GET /api/keys returns production_readiness_gate.preflight_items with default workspace, limit controls, create-success contract, and post-create /v1/models probe checks.",
      "POST /api/keys returns create_receipt.first_chat_request with /v1/chat/completions endpoint, request_body, curl_command, Python OpenAI SDK snippet, and Playground model handoff.",
      "create_receipt.first_chat_request chooses the first allowlisted model when a key has allowed_models, otherwise it falls back to openai/gpt-4.1-mini.",
      "Dashboard one-time key panel renders data-dashboard-api-key-first-chat-request with model, expected object, curl, Python SDK snippet, and Playground link.",
      "Dashboard one-time key panel can execute the first_chat_request and render dashboard_api_key_first_chat_receipt with HTTP status, response object, expected chat.completion verification, usage-presence evidence, generation id, usage cost, post-debit credit balance, and usage/credits/ledger links.",
      "Dashboard first-chat receipts include dashboard_api_key_first_chat_debit_evidence so a normal user can verify that the first successful model response wrote usage and exposed wallet debit evidence before leaving the key creation panel.",
      "dashboard_api_key_create_authenticated_smoke_plan includes first_chat_completion so first model response evidence is tracked beside /v1/models probe evidence.",
      "record_api_key_authenticated_smoke_result support receipts persist first_chat_evidence, require first_chat_completion, and include /v1/chat/completions in production launch evidence.",
      "GET /api/keys returns models_probe_evidence.first_chat_evidence and first_chat_completion_satisfied so production readiness can distinguish first model response proof from model catalog proof.",
      "GET /api/keys returns launch_blocker_codes including models_probe_pending until authenticated /v1/models evidence is attached after key creation.",
      "GET /api/keys returns launch_blocker_codes including first_chat_pending until authenticated /v1/chat/completions evidence is attached after key creation.",
      "GET /api/keys returns models_probe_evidence from recorded api_key_authenticated_smoke or replayed api_key_models_probe_failure action-log receipts.",
      "GET /api/keys returns models_probe_evidence_request with a ready-to-submit record_api_key_authenticated_smoke_result support action template.",
      "GET /api/keys returns models_probe_operator_packet with the /v1/models test request, Support submit template, blocker code, and launch acceptance checks.",
      "models_probe_evidence_request requires a successful /v1/models probe so production evidence cannot be submitted from a blocked or untested smoke result.",
      "record_api_key_authenticated_smoke_result receipts expose production_launch_evidence, and /api/keys only clears models_probe_pending when that verdict is ready_for_launch.",
      "support-action-log and support-action-log-redaction-review JSON/Markdown/CSV exports expose production_launch_evidence summaries so operators can separate launch-ready evidence from diagnostic-only smoke rows.",
      "support-action-log and support-action-log-redaction-review accept production_launch_status=ready_for_launch|not_ready_for_launch|not_applicable so support leads can open launch-ready and launch-blocked authenticated-smoke queues without hand-filtering JSON.",
      "Support authenticated-smoke redaction review summary shows production_launch_ready_entries and production_launch_blocked_entries for support leads before batch closeout.",
      "Dashboard renders the production preflight summary, launch blockers, per-item status, probe evidence status/source, and evidence links in the API key panel.",
      "Dashboard can submit production probe evidence from the readiness gate, then refresh /api/keys so production_launch_allowed_now updates without leaving the page.",
      "OpenAPI documents preflight_items, preflight_summary, launch_blocker_codes, models_probe_evidence.first_chat_evidence, models_probe_evidence_request, models_probe_operator_packet, and production_launch_allowed_now for downstream operator tooling.",
    ],
    entrypoint: entrypoints.dashboard_api_keys_create_api,
    rank: 1,
    scope: "dashboard_api_key_production_preflight_gate",
    task: "Runtime-verify the Dashboard API key production preflight gate by recording post-create /v1/models evidence and confirming models_probe_pending clears.",
  },
  {
    acceptance: [
      "GET support-ticket-final-audit-pack returns receipt-level audit_items with coverage_status, closeout_ready, and operator_decision.",
      "Markdown and CSV final audit exports give support leads one close/hold/repair evidence packet after final handoff apply.",
      "Each audit item links timeline JSON/Markdown/CSV, attachment-pack JSON/Markdown/CSV, coverage receipts, and source closeout-log ids.",
      "OpenAPI and heartbeat contracts document support-ticket-final-audit-pack JSON, Markdown, and CSV formats.",
    ],
    entrypoint: entrypoints.support_ticket_final_audit_pack_api,
    rank: 2,
    scope: "support_ticket_final_audit_pack",
    task: "Verify final audit pack closes the support ticket handoff loop with receipt-level coverage and operator decisions.",
  },
  {
    acceptance: [
      "GET /api/keys returns key_limit_summary with active, budgeted, rate-limited, unlimited, exhausted, and BYOK-excluded counters.",
      "GET /api/keys returns key_limit_support with risk_codes, evidence_hrefs, and a support_ticket_href operator brief.",
      "POST /api/billing/support-tickets action=record_api_key_limit_readiness_review records dashboard_api_key_limit_summary/support into support_action_log without mutating key controls.",
      "Each readiness key row includes monthly_budget_micro_usd, requests_per_minute, budget usage, and BYOK limit inclusion fields.",
      "The next heartbeat input points at /api/keys before runtime smoke is attempted.",
    ],
    entrypoint: entrypoints.dashboard_api_keys_readiness_api,
    rank: 3,
    scope: "api_key_limit_readiness_support_handoff",
    task: "Verify API key limit readiness summarizes budget, RPM, BYOK, and exhausted-key risk for support handoff.",
  },
  {
    acceptance: [
      "Dashboard renders data-dashboard-api-key-limit-readiness inside the API key panel.",
      "Dashboard uses server-returned key_limit_summary/key_limit_support after readiness fetch and local fallback before create.",
      "The panel links directly to the API-key risk operator brief for support review.",
      "The panel can submit record_api_key_limit_readiness_review so support gets a durable API-key limit readiness receipt.",
    ],
    entrypoint: "/dashboard#api-keys",
    rank: 4,
    scope: "dashboard_api_key_limit_readiness_panel",
    task: "Verify Dashboard API key panel exposes limit-readiness risk counters and support brief entrypoint.",
  },
  {
    acceptance: [
      "OpenAPI documents key_limit_summary and key_limit_support as required /api/keys readiness fields.",
      "OpenAPI documents per-key budget, usage, RPM, and BYOK inclusion fields.",
      "Source contracts and focused API key tests fail if the readiness handoff loses support_ticket_href or risk_codes.",
    ],
    entrypoint: entrypoints.automation_contract,
    rank: 5,
    scope: "api_key_limit_readiness_contracts",
    task: "Lock API key limit readiness support handoff in OpenAPI, Dashboard source, heartbeat contract, and focused tests.",
  },
  {
    acceptance: [
      "operator execution receipt artifact exists with automation_operator_execution_receipt JSON.",
      "receipt contains 50 receipt_items with evidence_href, verification_command, completion_note, and status_overrides fields for next-heartbeat updates.",
      "operator_execution_status_overrides_artifact exists so completed/blocked/failed receipt status can be applied before regenerating artifacts.",
    ],
    entrypoint: entrypoints.operator_execution_receipt_artifact,
    rank: 3,
    scope: "automation_operator_execution_receipt",
    task: "Consume the operator execution receipt first and record completed or blocked evidence for each packed work item.",
  },
  {
    acceptance: [
      "support operator-ready-pack-report API returns billing_support_operator_ready_pack_report JSON.",
      "report summarizes 50-item acceptance, lane coverage, verification coverage, blockers, and next_heartbeat_input.",
    ],
    entrypoint: entrypoints.support_operator_ready_pack_report_api,
    rank: 4,
    scope: "support_operator_ready_pack_report",
    task: "Verify the previous ready pack before consuming the next executable 15-minute work package.",
  },
  {
    acceptance: [
      "support operator-ready-pack API returns billing_support_operator_ready_pack JSON.",
      "ready pack includes 50 execution_items, selected_lanes, verification_matrix, blockers, and next_heartbeat_input.",
    ],
    entrypoint: entrypoints.support_operator_ready_pack_api,
    rank: 4,
    scope: "support_operator_ready_pack",
    task: "Consume the ready pack as the first executable 15-minute work package.",
  },
  {
    acceptance: [
      "support operator-brief API returns billing_support_operator_brief JSON.",
      "brief top_lanes names first_dispatch_id, verification_command, evidence_href, and next_api for the next 15-minute heartbeat.",
    ],
    entrypoint: entrypoints.support_operator_brief_api,
    rank: 5,
    scope: "support_operator_brief",
    task: "Use the compact operator brief when the full ready pack is unavailable.",
  },
  {
    acceptance: [
      "operator dispatch prints automation_operator_dispatch_plan JSON.",
      "dispatch artifacts include JSON, Markdown, and JSONL queue rows grouped by lane.",
    ],
    entrypoint: entrypoints.automation_operator_dispatch,
    rank: 6,
    scope: "automation_operator_dispatch",
    task: "Build a lane-based dispatch plan from the ready operator JSONL queue.",
  },
  {
    acceptance: [
      "operator dispatch report prints automation_operator_dispatch_report JSON.",
      "report artifacts include JSON, Markdown, and CSV lane summaries for offline next-heartbeat consumption.",
    ],
    entrypoint: entrypoints.automation_operator_dispatch_report,
    rank: 7,
    scope: "automation_operator_dispatch_report",
    task: "Summarize the lane dispatch plan into an offline report before selecting the next execution lane.",
  },
  {
    acceptance: [
      "operator JSONL check prints automation_operator_jsonl_report JSON.",
      "report confirms ready/executable item counts, contiguous ranks, and per-line next_api handoff.",
    ],
    entrypoint: entrypoints.automation_operator_jsonl,
    rank: 8,
    scope: "automation_operator_jsonl",
    task: "Validate the operator-checklist JSONL queue before the next heartbeat consumes it.",
  },
  {
    acceptance: [
      "support operator-dispatch API returns billing_support_operator_dispatch_plan JSON.",
      "dispatch_items are grouped by lane with source_rank, next_api, and verification_command.",
    ],
    entrypoint: entrypoints.support_operator_dispatch_api,
    rank: 9,
    scope: "support_operator_dispatch",
    task: "Prefer the authenticated support operator-dispatch API when runtime is available.",
  },
  {
    acceptance: [
      "automation:preflight prints automation_runtime_preflight JSON.",
      "native_binding_failure, database_ping, and http_support_page blockers are classified.",
    ],
    entrypoint: entrypoints.automation_preflight,
    rank: 10,
    scope: "automation_runtime",
    task: "Keep runtime preflight import-safe and machine-readable.",
  },
  {
    acceptance: [
      "offline automation:work-order prints automation_work_order JSON.",
      "work_items length is at least 50 with evidence and acceptance signals.",
    ],
    entrypoint: entrypoints.automation_work_order,
    rank: 11,
    scope: "automation_work_order",
    task: "Generate the offline work-order before editing when runtime is blocked.",
  },
  {
    acceptance: [
      "support work-order returns 50+ ranked work_items when an authenticated server is available.",
      "entrypoints include support page, runbook, runtime manifest, next-input, and ticket exports.",
    ],
    entrypoint: entrypoints.support_work_order_api,
    rank: 12,
    scope: "support_work_order",
    task: "Prefer the support work-order API as the canonical 15-minute task package.",
  },
  {
    acceptance: [
      "support next-input returns 50+ required_work_items.",
      "task_queue entries include automation_href, audit_evidence_href, and recent_events.",
    ],
    entrypoint: entrypoints.support_next_input_api,
    rank: 13,
    scope: "support_automation",
    task: "Consume the API-key-risk support next-input before choosing code edits.",
  },
  {
    acceptance: [
      "runbook includes implementation_slice and verification commands.",
      "handoff_markdown names the next API or page entrypoint.",
    ],
    entrypoint: entrypoints.support_runbook_api,
    rank: 14,
    scope: "support_runbook",
    task: "Use the support runbook as the heartbeat work package.",
  },
  {
    acceptance: [
      "automation smoke verifies /support and support-ticket next-input.",
      "hosted smoke fallback remains documented when localhost is blocked.",
    ],
    entrypoint: entrypoints.automation_smoke,
    rank: 15,
    scope: "smoke_verification",
    task: "Run automation smoke locally or against SMOKE_BASE_URL.",
  },
  {
    acceptance: [
      "OpenAPI contract documents runbook and next-input media types.",
      "automation heartbeat contract checks package scripts and recent_events links.",
    ],
    entrypoint: entrypoints.automation_contract,
    rank: 16,
    scope: "contract",
    task: "Keep automation API, OpenAPI, and source contracts aligned.",
  },
];

const requiredWorkItems = [
  "Read AGENTS.md and ROADMAP.md before edits.",
  "Inspect git status and avoid reverting unrelated work.",
  "Open /api/onboarding/readiness and inspect personal_user_onboarding_readiness before changing first-run UX.",
  "Open /dashboard and verify data-personal-onboarding-readiness renders ready/blocked status, blocker codes, next_best_action, and recommended Playground handoff.",
  "Run scripts/check-dashboard-source.ts so the personal first-success guide cannot regress to static copy.",
  "Run scripts/check-openapi-contract.ts after touching /api/onboarding/readiness response shape.",
  "Open /api/keys readiness and inspect key_limit_summary before creating a production key.",
  "Open /dashboard#api-keys and verify data-dashboard-api-key-limit-readiness renders support risk counters.",
  "Open key_limit_support.support_ticket_href for the API-key risk operator brief.",
  "Run automation:manifest or this script to consume current heartbeat package.",
  "Run automation:work-order to consume an offline 50+ item work order when runtime is blocked.",
  "Run automation:operator-jsonl to validate line-by-line queue consumption before the next heartbeat.",
  "Run automation:operator-dispatch to convert ready JSONL work items into lane-based execution batches.",
  "Run automation:operator-dispatch-report to convert dispatch lanes into offline JSON, Markdown, and CSV report artifacts.",
  "Use .artifacts/automation/openrouter-operator-dispatch-report.json when selecting the next offline lane batch.",
  "Open operator_execution_receipt_artifact first when runtime is blocked and update pending receipt_items with completed or blocked evidence.",
  "Edit operator_execution_status_overrides_artifact with completed/blocked/failed status evidence, then regenerate operator dispatch report artifacts.",
  "Export operator_execution_receipt_markdown_artifact or operator_execution_receipt_csv_artifact for human operator signoff.",
  "Open support_operator_ready_pack_report_api first when an authenticated server is available.",
  "Export support_operator_ready_pack_report_markdown_api or support_operator_ready_pack_report_csv_api for acceptance coverage handoff.",
  "Open support_operator_ready_pack_api first when an authenticated server is available.",
  "Export support_operator_ready_pack_markdown_api or support_operator_ready_pack_csv_api for the 50-item operator handoff.",
  "Open support_operator_brief_api first when an authenticated server is available.",
  "Export support_operator_brief_markdown_api or support_operator_brief_csv_api for compact operator handoff.",
  "Open support_operator_dispatch_report_api before selecting the next execution lane.",
  "Export support_operator_dispatch_report_csv_api for lane-level support handoff when runtime is available.",
  "Open support_operator_dispatch_api when an authenticated server is available.",
  "Export support_operator_dispatch_jsonl_api for queue ingestion when runtime is available.",
  "Run automation:preflight to classify runtime blockers.",
  "If localhost is blocked, use hosted SMOKE_BASE_URL or stay on static contract work.",
  "Open support_next_input_api when an authenticated server is available.",
  "Open support_work_order_api when an authenticated server is available.",
  "Open support_runbook_api when an authenticated server is available.",
  "Pick one commercial product slice from priority_queue.",
  "Touch API behavior when the slice requires server contract changes.",
  "Touch UI/page entrypoints when the slice requires operator visibility.",
  "Touch OpenAPI schemas when response shape or media type changes.",
  "Touch smoke or source contract checks when automation behavior changes.",
  "Preserve cadence FREQ=MINUTELY;INTERVAL=15 in machine-readable outputs.",
  "Preserve minimum_meaningful_items >= 50 in next-input outputs.",
  "Keep task_queue entries linked to direct automation or evidence hrefs.",
  "Keep recent_events evidence links in support outputs.",
  "Prefer bundled Node plus node_modules/tsx/dist/cli.mjs because npm and pnpm may be unavailable.",
  "Avoid full release gates unless this turn reaches a release milestone.",
  "Summarize blocker status with exact command output signals.",
  "Emit structured next_heartbeat_input in the final response.",
  "Run the focused contract that covers the touched files.",
  "Run TypeScript filtering for newly touched automation files.",
  "Run git diff --check for the touched files.",
  "Regenerate work-order, next-input, checklist, dispatch, ready-pack, receipt, and status override artifacts.",
  "Verify OpenAPI examples expose 50+ work-order items for downstream SDK/operator tooling.",
  "Verify authenticated support-ticket exports preserve 50+ package semantics across JSON, Markdown, CSV, and JSONL variants.",
  "Verify ready-pack and receipt filters keep completed, pending, blocked, and failed items machine-readable.",
  "Verify API-key risk support exports include remediation_receipt_closure with approval_receipt_href and receipt_summary_href.",
  "Verify support tickets close only when remediation_receipt_closure.close_allowed is true.",
  "Verify support tickets re-open when remediation_receipt_closure.reopen_required is true or missing_approval_receipts is non-zero.",
  "Verify runbook and next-input task queues expose remediation_receipt_closure for machine operators.",
  "Verify Support page exposes the remediation_receipt_closure close/re-open gate to human operators.",
  "Verify API-key risk support exports include remediation_closure_action with action, action_status, target_href, target_method, and evidence_hrefs.",
  "Verify remediation_closure_action includes operator_apply_request and audit_verification_request for close/re-open execution.",
  "Verify remediation_closure_action.automation_payload includes operator_apply_request for downstream queue consumers.",
  "Verify operator-apply-request-pack returns API-key closure request_items with operator_apply_request and audit_verification_request.",
  "Verify operator-apply-request-pack Markdown and CSV exports preserve action, status, apply href, verify href, evidence, and next step.",
  "Verify Support page exposes operator-apply-request-pack as the focused API-key support execution entrypoint.",
  "Verify remediation_closure_action.action is close_ticket only when close_allowed is true and missing_approval_receipts is zero.",
  "Verify remediation_closure_action.action is reopen_queue when missing_approval_receipts is non-zero or receipt closure requires re-open.",
  "Verify remediation_closure_action.action is wait_for_receipt while receipt evidence remains incomplete.",
  "Verify remediation_closure_action.automation_payload carries required_evidence_hrefs for downstream operator execution.",
  "Verify remediation_closure_action appears in JSON, Markdown, CSV, ticket draft, runbook, and next-input exports.",
  "Verify Support page exposes remediation_closure_action so human operators see the same close/re-open decision as automation.",
  "Keep commercial roadmap priority explicit: API keys, credits wallet, billing, usage ledger, budgets, invoices, quota, routing, BYOK, support visibility.",
  "Promote the next highest-value roadmap slice into structured next_heartbeat_input rather than a prose-only handoff.",
  "Preserve local runtime evidence when Postgres, Vite, or hosted smoke blocks dynamic checks.",
  "Update i18n/support-page copy when operator-facing labels change.",
  "Keep provider routing, fallback, max_price, latency, throughput, or price-sorting work eligible when billing queues are green.",
  "Keep BYOK, ZDR/data policy, model discovery, playground, SDK, or docs work eligible when billing queues are blocked.",
  "Include owner, severity, source endpoint, and audit context for admin/support escalation.",
  "Preserve failure recovery and operator evidence for quota, rate-limit, budget, and wallet paths.",
  "Preserve idempotency and reconciliation evidence for Stripe, invoice, receipt, and ledger changes.",
  "Keep API object names, links, and status fields stable for downstream automation consumers.",
  "Let the next heartbeat consume ready, blocked, and pending work without prose-only summaries.",
  "Capture local environment startup or runtime-blocker evidence when dynamic validation is needed.",
  "List 50+ meaningful completed items without padding.",
];

const rankedPriorityQueue = priorityQueue.map((task, index) => ({
  ...task,
  rank: index + 1,
}));

const manifest: AutomationRuntimeManifest = {
  acceptance_signals: [
    "automation manifest is import-safe and deterministic",
    "automation work-order is available without a running web server",
    "automation preflight reports runtime blockers as JSON",
    "support next-input remains the canonical 50+ work API",
    "focused contracts pass for touched automation surfaces",
    "dashboard_api_key_create_success_onboarding_envelope",
    "api_key_limit_readiness_support_handoff_pack",
    "dashboard_api_key_production_readiness_gate",
    "dashboard_api_key_production_preflight_item",
    "dashboard_api_key_production_preflight_summary",
    "production_readiness_gate launch_blocker_codes",
    "production_readiness_gate preflight_items",
    "production_readiness_gate preflight_summary",
    "models_probe_pending launch blocker",
    "dashboard_api_key_models_probe_operator_packet",
    "dashboard_api_key_first_chat_receipt",
    "first_chat_completion authenticated smoke step",
    "api_key_missing CTA /dashboard#api-key-create",
    "production_readiness_gate models_probe_operator_packet",
    "production_launch_allowed_now",
    "dashboard production_readiness_gate UI support handoff",
    "production_readiness_gate record_api_key_limit_readiness_review",
    "dashboard_api_key_limit_summary",
    "dashboard_api_key_limit_support",
    "open key_limit_support.support_ticket_href",
    "api_key_limit_readiness_support_intake",
    "support-action-log-limit-readiness-review",
    "billing_support_action_log_limit_readiness_review_pack",
    "billing_support_action_log_limit_readiness_closeout_verification",
    "limit_readiness ready_for_external_close",
    "limit_readiness open_remediation_review",
    "record_api_key_limit_readiness_review",
    "dispatch_limit_readiness_remediation",
    "billing_support_limit_readiness_remediation_dispatch_receipt",
    "dispatch_limit_readiness_remediation support_action_log receipt",
    "api_key_limit_readiness_remediation_dispatch closeout_href",
    "billing_support_limit_readiness_dispatch_execution_gate",
    "dispatch_execution_gate ticket_close_allowed_now",
    "billing.support_ticket_final_audit_gate_closure_verification",
    "ticket_closure_verification closeout_log_filter_href",
    "billing.support_ticket_final_audit_gate_external_ticket_action_packet",
    "external_ticket_action_packet ticket_note_template",
    "data-support-ticket-final-audit-gate-external-ticket-action-packet",
    "data-support-ticket-final-audit-gate-external-ticket-note-template",
    "support final audit gate result evidence panel",
    "support-closeout-log ticket_closure_verification export",
    "data-closeout-log-final-audit-gate-closure-verification",
    "support closeout audit-summary external ticket action metrics",
    "external_ticket_action_packets",
    "unique_external_ticket_action_evidence_hrefs",
    "sample_external_ticket_note_templates",
    "data-closeout-audit-summary-external-ticket-note-template",
    "external_ticket_bulk_handoff",
    "billing_support_closeout_audit_summary_external_ticket_bulk_handoff",
    "billing_support_closeout_audit_summary_external_ticket_action_row",
    "external_ticket_bulk_handoff_action_rows_json",
    "result_receipt_request",
    "record_external_ticket_bulk_handoff_result",
    "billing_support_external_ticket_bulk_handoff_result_receipt",
    "billing_support_external_ticket_bulk_handoff_result_log_entry",
    "billing.support_ticket_external_ticket_bulk_handoff_result_gate",
    "external_ticket_bulk_handoff_result_gate",
    "external_ticket_bulk_results_blocked",
    "external_ticket_bulk_handoff_result_receipt_id",
    "external_ticket_bulk_result_entries",
    "unique_external_ticket_bulk_result_receipts",
    "support_ticket_external_bulk_result_receipt_filter",
    "support_ticket_external_bulk_result_receipt_export",
    "data-support-ticket-final-audit-external-bulk-result-gate",
    "data-support-ticket-final-audit-external-bulk-result-log",
    "support_closeout_log_href",
    "source_closeout_log_entry_id",
    "external-ticket-bulk-handoff-result-receipt+json",
    "data-closeout-audit-summary-external-ticket-bulk-handoff",
    "data-closeout-audit-summary-external-ticket-bulk-handoff-text",
    "data-closeout-audit-summary-external-ticket-action-rows",
    "data-closeout-audit-summary-external-ticket-action-row",
    "data-closeout-audit-summary-external-ticket-result-request",
    "api_key_authenticated_smoke_redaction_review_closeout_batch_request",
    "billing_support_action_log_production_launch_evidence_summary",
    "production_launch_ready_entries",
    "production_launch_blocked_entries",
    "data-api-key-authenticated-smoke-production-launch-review-console",
    "data-api-key-authenticated-smoke-production-launch-review-copy",
    "data-api-key-authenticated-smoke-production-launch-review-submit",
    "data-api-key-authenticated-smoke-production-launch-review-result",
    "closeout_request_body",
    "closeout_reconciliation_href",
    "data-api-key-authenticated-smoke-production-launch-review-reconciliation-load",
    "data-api-key-authenticated-smoke-production-launch-review-reconciliation",
    "support.apiKeyAuthenticatedSmokeRedactionReviewLaunchReady",
    ...nextInputWorkItemFieldMarkers,
  ],
  automation_id: "openrouter",
  blocker_taxonomy: blockerTaxonomy,
  cadence,
  entrypoints,
  generated_at: generatedAt,
  next_heartbeat_input: {
    commercial_feature_focus: "personal_user_first_success_readiness",
    current_risks: [
      "GET /api/onboarding/readiness now returns personal_user_onboarding_readiness with workspace, credits, API key, provider runtime, recommended model, first_success_smoke, and next_best_action for a logged-in personal user.",
      "Dashboard first-run panel now consumes personal onboarding readiness, renders ready/blocked checks, shows blocker codes, points the next CTA at next_best_action, and uses first_success_smoke.playground_href for the recommended model handoff.",
      "The api_key_missing readiness step and next_best_action now include ui_action.kind=focus_create_key_form plus target_id=api-key-create, making the create CTA behavior explicit in the API and OpenAPI contract instead of inferred from a hash.",
      "Dashboard first-run api_key_missing now points at /dashboard#api-key-create, and the create-key CTA uses focusApiKeyCreateTarget to scroll to the real create-key control, update the URL hash, show data-dashboard-api-key-create-target-notice, and focus the API-key name input instead of acting like a dead link.",
      "Dashboard API-key creation now renders a labeled create form with data-dashboard-api-key-create-fields before dashboard-api-key-create-actions, so the final Create key button follows the controls a normal user must review.",
      "Playground now renders data-playground-dashboard-first-run after Dashboard key handoff, showing the selected model and /v1/chat/completions endpoint plus Run first request and Copy request body actions.",
      "Playground now renders data-playground-first-success-evidence after a successful model call and lets users copy a sanitized playground_first_success_evidence JSON receipt with generation id, provider, route summary, usage, and estimated cost.",
      "Playground now renders data-playground-first-success-support-handoff after first-success evidence and lets users copy a redacted playground_first_success_support_handoff containing request_body, route/cost evidence, and Dashboard activity/Credits/API Keys verification links.",
      "Dashboard now reads ai-gateway-playground-first-success-support-handoff and renders data-dashboard-playground-first-success-record so a normal user can see the latest successful Playground model, generation id, provider, source, estimated cost, and verification links without opening raw JSON.",
      "Dashboard first-success record now renders data-dashboard-playground-first-success-post-success-verification so a normal user can see whether that generation id has matching server usage activity and wallet ledger evidence.",
      "Dashboard first-success record now renders data-dashboard-playground-first-success-next-actions so a user can copy the generation id, continue the same model in Playground, try the next recommended model, and create a scoped key for that next model.",
      "/api/onboarding/readiness now documents first_success_smoke.post_success_next_actions so OpenAPI, Dashboard source contracts, and operator artifacts can verify copy-generation, continue-Playground, try-next-model, and create-scoped-key behavior.",
      "Dashboard post-success next actions now include data-dashboard-playground-first-success-next-readiness so users see next-model cost, wallet coverage, and key-scope readiness before continuing into another model.",
      "Dashboard post-success next actions now include data-dashboard-playground-first-success-copy-next-preflight and copy dashboard_playground_first_success_next_model_preflight for support-ready multi-model preflight evidence.",
      "Dashboard next-model scoped key creation now renders data-dashboard-api-key-next-model-create-context before create and data-dashboard-api-key-next-model-create-receipt after create so users can verify the second-model key and retry href.",
      "Dashboard next-model scoped key receipts now open the next model Playground through the authenticated server session without persisting the one-time plaintext key in browser storage.",
      "Playground second-model handoffs now render data-playground-dashboard-second-model and mark playground_first_success_evidence.source.second_model_handoff=true after a successful next-model smoke.",
      "Dashboard second-model successes now render data-dashboard-playground-second-model-success-record with source=second_model_handoff and generation-focused Activity/Billing evidence links.",
      "first_success_smoke.second_model_success_verification now documents the second-model handoff URL template, Dashboard success record selectors, Playground selectors, and required handoff evidence fields.",
      "Dashboard multi-model readiness now renders data-dashboard-multi-model-readiness, verified model count, latest source, and usage/ledger evidence status from the latest Playground handoff plus server usage/credit matches.",
      "multi_model_readiness now documents the server-owned status enum, 2-model target, evidence policy, and Dashboard overlay selector for support and automation consumers of /api/onboarding/readiness.",
      "Activity and Billing now expose generation-focus panels and highlighted evidence rows from first-success hrefs, replacing broad Dashboard/Credits links with exact request and wallet-debit destinations.",
      "Activity and Billing generation-focus panels now expose copyable generation ids plus direct usage, billing, receipt, generation-detail, and Playground retry actions for first-success troubleshooting.",
      "Playground now renders data-playground-model-scope-failure-recovery after model_not_allowed failures and lets users copy a redacted playground_model_scope_failure_recovery packet with next actions to select an allowed model, edit key scope, or create a new scoped key.",
      "Dashboard now renders data-dashboard-api-key-scope-update-receipt after saving API key controls, so users can see the effective allowed_models scope, the next test_updated_scope action, and a Playground href for the chosen test model.",
      "Dashboard now renders data-dashboard-api-key-scope-repair when it opens from Playground scope recovery, prefills the failed model into the target key allowlist, highlights the target row, and requires the user to save controls before retrying.",
      "Dashboard now switches the scope repair panel to saved after Save controls succeeds and exposes a retry_playground_href so users can return to the same failed model in Playground.",
      "Playground now consumes scope_repair_status=saved and renders data-playground-scope-repair-return so users see the repaired model, copy the retry body, or run the same /v1/chat/completions request again.",
      "Dashboard now renders data-personal-onboarding-scope-repair-retry-verification from first_success_smoke.scope_repair_retry_verification so operators can confirm the repaired Playground retry exposes source evidence and support handoff selectors.",
      "first_success_smoke.support_handoff_contract now documents the expected Playground support handoff object, DOM selector, required fields, redaction policy, and verification hrefs for OpenAPI, Dashboard, and operator automation.",
      "first_success_smoke.post_success_verification now documents the Dashboard activity, Credits ledger, and API key status panels that must be checked after the first successful Playground model call.",
      "recommended_models now gives personal users multiple Playground-ready model choices with fast_text, low_cost, large_context, and provider-diverse reasons so the signup path is not pinned to one default model.",
      "Dashboard first-run panel now exposes data-personal-onboarding-recommended-models and model-specific Playground links for trying several models after API key creation.",
      "Dashboard recommended model cards now expose data-personal-onboarding-recommended-model-create-key and populate allowed_models before key creation so the normal user path can create a scoped key from first-run recommendations.",
      "recommended_model_key_creation now exposes the create-key target, allowed_models mapping, required Dashboard selectors, and data-dashboard-api-key-first-chat-open-playground-with-key handoff selector for the selected-model key path.",
      "recommended_model_key_creation now exposes confirmation_panel with data-dashboard-api-key-create-confirmation and all_models_allowed empty-scope behavior so key creation explains scope before the one-time secret appears.",
      "recommended_model_key_creation now exposes create_form_preflight object=personal_onboarding_create_key_preflight with data-dashboard-api-key-create-preflight and required checks for key name, model scope, limits, expiration, and workspace.",
      "Dashboard renders data-personal-onboarding-recommended-model-key-creation so a normal user or support operator can inspect the selected-model key creation contract from the first-run panel.",
      "Dashboard renders data-dashboard-api-key-create-confirmation inside the create-key form, showing allowed model ids, provider, and next step for scoped and all-model keys.",
      "Dashboard renders data-dashboard-api-key-create-preflight inside the create-key form, showing ready/review status for name, scope, limits, expiration, and workspace before the key is created.",
      "Dashboard renders data-dashboard-api-key-post-create-checklist in the create receipt so users follow copy secret -> /v1/models -> first chat -> Playground -> usage verification in order.",
      "Dashboard renders data-dashboard-api-key-create-scope-receipt in the create receipt so users can verify whether the created key is scoped to selected models or allows all models before the first Playground/SDK request.",
      "multi_model_smoke_matrix now provides an executable /v1/chat/completions request and scoped-key allowed_models value for every recommended model, so first-success readiness can prove multiple models rather than a single default.",
      "Dashboard renders data-personal-onboarding-multi-model-smoke-matrix and per-row model smoke entries, including request_body.model and allowed_models scope evidence for each recommended model.",
      "multi_model_quickstart now provides primary_goal=create_scoped_key_then_run_playground, user-facing per-model cards with create_scoped_key, open_playground, copy_request_body actions, and a four-step choose -> key -> Playground -> usage verification guide.",
      "Dashboard renders data-personal-onboarding-multi-model-quickstart with per-card create-key and copy-request controls so ordinary users can follow the same multi-model path without decoding JSON.",
      "first_success_smoke now carries an operator_packet with curl_command, blocked_until, evidence_hrefs, acceptance_checks, and the exact /v1/models -> Playground -> /v1/chat/completions -> Dashboard activity sequence for first-success verification.",
      "Dashboard first-run panel now renders data-personal-onboarding-first-success-smoke, the curl smoke command, and acceptance checks so a normal user or operator can execute the same first model call path.",
      "The next product slice should run that operator_packet against localhost or SMOKE_BASE_URL and persist a sanitized first-success receipt that proves signup-to-first-model-call succeeds when Postgres, localhost, and provider keys are available.",
      "Dashboard API key readiness now returns key_limit_summary and key_limit_support so users and support can see budget, RPM, BYOK, and exhausted-key risk before production traffic.",
      "Dashboard API key readiness now returns dashboard_api_key_production_readiness_gate with create-key allowance, models probe requirement, limit-risk review status, support ticket href, and a ready-to-submit record_api_key_limit_readiness_review request body.",
      "Dashboard API key production_readiness_gate now exposes executable preflight_items, a preflight_summary, launch_blocker_codes, models_probe_evidence, and production_launch_allowed_now=true only when limit controls are clean and recorded /v1/models plus first /v1/chat/completions evidence exists.",
      "Dashboard API key production_readiness_gate now exposes models_probe_evidence_request so operators can submit record_api_key_authenticated_smoke_result directly from the readiness contract.",
      "Dashboard API key production_readiness_gate now exposes models_probe_operator_packet so operators can execute GET /v1/models, submit the support evidence body, and verify models_probe_pending clears without inventing request details.",
      "Dashboard API key creation receipts now include dashboard_api_key_first_chat_request with /v1/chat/completions curl, Python SDK snippet, request_body, expected chat.completion object, and a model-specific Playground href so normal users can run their first real model call immediately after key creation.",
      "Dashboard one-time key panel now renders data-dashboard-api-key-first-chat-request, replacing the placeholder with the one-time key locally while keeping persisted create_receipt metadata free of plaintext secrets.",
      "Dashboard one-time key panel can now execute first_chat_request from the browser and render dashboard_api_key_first_chat_receipt with status, response object, expected chat.completion verification, usage presence, generation id, usage cost, and post-debit credit balance.",
      "dashboard_api_key_first_chat_receipt now carries dashboard_api_key_first_chat_debit_evidence plus /generation, /credits, and debit-ledger links so the normal user path proves the first response and the first wallet-impacting evidence together.",
      "dashboard_api_key_create_authenticated_smoke_plan now includes first_chat_completion so support and automation can distinguish first model response evidence from /v1/models discovery evidence.",
      "Support record_api_key_authenticated_smoke_result receipts now derive billing_support_api_key_authenticated_smoke_first_chat_evidence from sanitized first_chat_completion steps and block production launch with first_chat_evidence_missing when that proof is absent.",
      "/api/keys now derives dashboard_api_key_production_first_chat_evidence from support-action-log receipts, adds first_chat_after_create to the production preflight, and keeps first_chat_pending until the first chat proof is ready.",
      "Support record_api_key_authenticated_smoke_result receipts now persist billing_support_api_key_authenticated_smoke_first_chat_debit_evidence from sanitized first_chat_completion usage/debit fields and block production launch with first_chat_debit_evidence_missing when generation, usage cost, or wallet balance evidence is absent.",
      "/api/keys now derives dashboard_api_key_production_first_chat_debit_evidence from support-action-log receipts, adds first_chat_debit_after_create to the production preflight, and keeps first_chat_debit_pending until first usage and credit debit evidence is attached.",
      "Dashboard API Keys production readiness now renders dashboard_api_key_production_first_chat_debit_evidence with generation id, first usage cost, post-debit credit balance, and session-backed Dashboard usage, /credits, and debit-ledger links so users and operators can inspect the first wallet-impacting model call without raw support JSON.",
      "Dashboard now includes an OpenRouter-style authenticated model discovery panel backed by gatewayModels, with search, provider/capability/price/context filters, cheapest-output and largest-context summaries, selected-model Playground handoff, model detail links, and a Use for new key action that fills allowed_models before key creation.",
      "Dashboard API-key creation receipts now expose a model-specific first-chat Playground handoff backed by the authenticated server session, so personal users can move from key creation to Playground without placing the secret in the URL, localStorage, or sessionStorage.",
      "Playground now removes retired browser key storage and sends first-party requests through /api/chat/completions with same-origin session credentials.",
      "Dashboard API key production evidence submission now stays disabled until the one-time key has successfully probed /v1/models, keeping launch evidence stricter than support diagnostics.",
      "Support authenticated-smoke receipts now distinguish production_launch_evidence.ready_for_launch from support diagnosis, and /api/keys ignores passed-but-redacted smoke rows for launch unlock.",
      "Support action-log rows and authenticated-smoke redaction review packs now expose billing_support_action_log_production_launch_evidence_summary with status, launch_evidence_allowed, blocker_codes, required_evidence_hrefs, and next_operator_step.",
      "Support action-log Markdown/CSV and redaction review Markdown/CSV now include production_launch_status, production_launch_allowed, production_launch_blockers, and production_launch_required_evidence_hrefs so operators can filter launch-ready evidence without parsing raw receipts.",
      "Support page authenticated-smoke redaction review summary now shows launch-ready and launch-blocked receipt counts next to close-ready/selected counts.",
      "Dashboard API key panel now submits production probe evidence through the readiness gate template and refreshes /api/keys after support-action-log persistence.",
      "Dashboard API key panel now renders the production_readiness_gate, shows create-key/model-probe/closeout status, and submits Support reviews from the gate's readiness_review_request template instead of a hard-coded body.",
      "Dashboard API key panel now renders the models_probe_operator_packet body template and compact acceptance checks for the blocked production probe handoff.",
      "Dashboard API key limit readiness can now be submitted through record_api_key_limit_readiness_review, producing billing_support_api_key_limit_readiness_review_receipt and durable support_action_log evidence.",
      "Support action-log limit readiness review packs now split api_key_limit_readiness_review receipts into clear closeout rows versus review_required budget/RPM/BYOK remediation candidates, with JSON/Markdown/CSV exports and executable closeout batch templates for clear rows.",
      "Every support-action-log-limit-readiness-review item now includes billing_support_action_log_limit_readiness_closeout_verification so operators can see ready_for_external_close, external_ticket_action, required evidence, remediation preview, and closeout_request_body without reinterpreting risk rows.",
      "Support operators can now POST action=dispatch_limit_readiness_remediation to transform recorded readiness-review action-log rows into one dispatch receipt with clear closeout batch, remediation preview, dry-run, reviewed apply, audit verification, and blocked-selection evidence.",
      "Keep POST action=dispatch_limit_readiness_remediation for api_key_limit_readiness_review receipts as the prior commercial support dispatch path while the current heartbeat verifies final audit gate closeout.",
      "Non-blocked dispatch_limit_readiness_remediation receipts now persist a support_action_log receipt with closeout_href, closeout_action, closeout_readiness, and next_operator_step so the remediation dispatch decision can be audited and closed from durable evidence.",
      "dispatch_limit_readiness_remediation receipts now include billing_support_limit_readiness_dispatch_execution_gate with ticket_close_allowed_now, remediation_approval_required, audit_verification_required, and blocked_until so operators know whether to close, approve, audit, or hold.",
      "Support page now exposes an API-key limit readiness dispatch console that loads support-action-log-limit-readiness-review packs, preselects clear/remediation action_log ids, POSTs dispatch_limit_readiness_remediation, and displays the persisted support_action_log.closeout_href plus remediation preview/audit handoff.",
      "Support closeout audit-summary JSON, Markdown, CSV, and /support metrics now expose final_audit_gate_empty so support leads can distinguish no-final-receipt blockers from ready, hold, coverage, repair, or blocked final audit gate receipts.",
      "Dashboard API key readiness now returns create_contract with the expected dashboard_api_key_create_success envelope, safe created_key field list, plaintext-key policy, /v1/models verification endpoint, and support-ticket handoff.",
      "Dashboard API key readiness and creation now return dashboard_api_key_create_authenticated_smoke_plan so the authenticated create-key smoke has a server-owned four-step contract.",
      "Dashboard API key creation now returns dashboard_api_key_create_success with safe created_key metadata, create_receipt, authenticated_smoke, /v1/models verification readiness, Playground href, and support-ticket handoff.",
      "Dashboard API key create_receipt now includes models_probe_failure_request, and the Dashboard submit button uses that server-returned template when recording failed /v1/models probes.",
      "Support API key models probe failure intake now sanitizes probe receipts, enforces plaintext_key_policy, exposes redacted/retained field evidence, and returns closeout-ready support evidence for /v1/models failures.",
      "Support API now accepts record_api_key_authenticated_smoke_result so operators can attach the whole Dashboard create-key smoke outcome, recursive secret/header redaction evidence, smoke contract gaps, closeout recommendation, and durable support-action-log proof.",
      "Dashboard Key ready now exposes a Submit full smoke to support action that builds dashboard_api_key_create_authenticated_smoke_result from the create receipt plus /v1/models probe receipt and sends it through record_api_key_authenticated_smoke_result without plaintextKey or Authorization evidence.",
      "Support page now has a dedicated authenticated smoke closeout console for api_key_authenticated_smoke support-action-log rows, including management-key loading, row selection, redaction path display, missing evidence/audit/ready exports, prefilled evidence hrefs, and guarded apply_closeout_action submit.",
      "Support action-log entries now include redaction_summary, redacted_secret_entries, clean_secret_entries, and redaction_status filters, with Support page links plus Markdown/CSV redaction evidence for the redacted and clean authenticated-smoke queues.",
      "Support action-log redaction review packs now group redacted authenticated-smoke receipts into operator_decision rows with closeout_request_body, redacted_field_paths, and JSON/Markdown/CSV export links.",
      "Support action-log redaction review packs now include billing_support_action_log_redaction_review_closeout_batch_request with apply_closeout_batch body_template, selected close-ready action_log_ids, follow-up closeout-log/reconciliation/redaction-review export hrefs, and next_operator_step for support leads.",
      "Support action-log redaction review closeout batch exports now expose only the executable apply_closeout_batch request plus post_batch_reconciliation_expectation across JSON, Markdown, and CSV so operators can submit and verify without unpacking the full review payload.",
      "Support action-log production launch review packs now split authenticated-smoke receipts into attachable launch evidence, blocked launch rows, and diagnostic-only rows, with JSON/Markdown/CSV exports and ready/blocked followup queues.",
      "Support page now exposes a production launch review console that loads the authenticated-smoke launch review pack, displays ready and blocked operator queues, and produces a copyable launch-evidence handoff.",
      "Support page production launch review now submits ready attach_launch_evidence rows through apply_closeout_action, preserving closeout_request_body and returning durable closeout receipt evidence inline.",
      "Support action-log production launch review items now expose closeout_reconciliation_href, and the Support page can refresh the matching support-closeout-reconciliation row after attach_launch_evidence submit so operators see close_ready versus replay/evidence blockers inline.",
      "Support action-log redaction review CSV exports now split post_batch_handoff.verification_request into method, expected summary, close-ready count, and zero-blocker columns so spreadsheet operators can filter the post-batch acceptance gate without parsing JSON.",
      "Support action-log redaction review handoffs now include post_batch_handoff.verification_gate with pass/fail conditions, required summary matches, accepted closeout status, and replay/evidence repair failure status for machine-verifiable post-batch closeout.",
      "Support page now parses and displays post_batch_handoff.verification_gate inside the authenticated-smoke redaction review handoff block, including pass condition and accepted-or-repair status for human operators.",
      "Support page now consumes the redaction review closeout batch request, submits apply_closeout_batch, and refreshes the matching support-closeout-reconciliation rows inline so operators can see close_ready, replay, evidence-gap, and audit-gap outcomes before closing tickets.",
      "Support-ticket final audit packs now group final_handoff_receipt_id rows into coverage_status, closeout_ready, and operator_decision evidence with timeline, attachment-pack, and coverage receipt links.",
      "Support page now exposes a support-ticket-final-audit-pack console with management-key loading, JSON/Markdown/CSV exports, receipt-level closeout_ready/coverage_status/operator_decision summary, and copyable ticket handoff evidence.",
      "Final audit gate apply receipts now return ticket_closure_verification with closeout_log_filter_href, external_ticket_action, ready_for_external_close, required evidence hrefs, and verification_status so Support can decide external close, hold, or repair from the POST response.",
      "Final audit gate apply receipts now also return external_ticket_action_packet with action, allowed, evidence_hrefs, and ticket_note_template so the immediate POST response is enough to update the external ticket before closeout-log replay.",
      "Support final audit gate results now surface the durable gate receipt id, next operator step, required evidence links, and evidence hrefs directly in the Support console so recorded or blocked receipts can be attached without opening raw JSON.",
      "Support closeout-log JSON, Markdown, CSV, and /support replay rows now surface ticket_closure_verification for apply_support_ticket_final_audit_gate receipts so post-apply audit exports preserve the same external_ticket_action and ready_for_external_close decision.",
      "Support closeout-log JSON, Markdown, CSV, and /support replay rows now also expose external_ticket_action_packet with action, allowed, evidence_hrefs, and a ticket_note_template so support operators can paste the final close/hold/repair proof into the external ticket system.",
      "Support closeout audit-summary JSON, Markdown, CSV, and /support metrics now aggregate external_ticket_action_packet counts, close/hold/repair/blocked actions, evidence href totals, and sample ticket_note_template text so support leads can audit external-ticket readiness without scanning individual closeout-log rows.",
      "Support closeout audit-summary JSON, Markdown, CSV, and /support now include external_ticket_bulk_handoff with counts, evidence hrefs, final audit gate receipt ids, sample ticket note templates, copyable handoff_text, and per-ticket action_rows so support leads can process external-ticket close/hold/repair batches from one summary.",
      "Support closeout audit-summary now includes source_action_log_id and source_closeout_log_entry_id on every external_ticket_bulk_handoff.action_row, and POST action=record_external_ticket_bulk_handoff_result persists billing_support_external_ticket_bulk_handoff_result_log_entry rows into support_closeout_log for durable operator audit.",
      "Support-ticket final audit packs now include external_ticket_bulk_handoff_result_gate, folding recorded, blocked, held-open, and repair-required external-ticket bulk result rows into the final ticket closure gate and Support page.",
      "Support closeout-log JSON, Markdown, CSV, OpenAPI, and automation contracts now expose external_ticket_bulk_handoff_result_receipt_id, external_ticket_result_action, external_ticket_source_closeout_log_entry_id, external_ticket_verification_status, and summary counts so support leads can verify external bulk ticket outcomes against final audit gate receipts.",
      "Support closeout HTTP smoke now creates close and hold final handoff receipts, records final timeline attachment coverage, loads support-ticket-final-audit-pack JSON/Markdown/CSV, and asserts close_ready versus held_open operator decisions.",
      "Previous focus api_key_risk_support_ticket_attachment_coverage_receipts remains available as the second priority work item for Support closeout evidence follow-up.",
      "Previous scope support_ticket_attachment_coverage_receipt_filters remains available if final audit pack consumption needs recorded versus blocked attachment coverage isolation first.",
      "Support UI, operator-ready-pack, OpenAPI, HTTP smoke, and browser smoke now cover final handoff apply receipts, final timeline drilldowns, attachment packs, attachment coverage receipts, coverage receipt filters, and repair-prefill controls.",
      "The created_key object intentionally excludes plaintextKey/plaintext_key; the root one-time plaintextKey remains Dashboard-only for copy-once display.",
      "localhost may be unavailable until Vite/Rolldown native binding is refreshed",
      "PostgreSQL may be unavailable for authenticated local HTTP smoke",
      "npm and pnpm may be unavailable; prefer direct ./node_modules/.bin tools",
      "Smoke-class work items require either local localhost or hosted SMOKE_BASE_URL.",
    ],
    next_api: "/api/onboarding/readiness",
    next_entrypoint_url: "/dashboard",
    next_full_slice:
      "Runtime-verify Dashboard -> Playground uses the authenticated same-origin server session without plaintext key storage, then prove provider response -> generation -> usage -> exact ledger debit. The next core slice must make non-stream usage persistence and wallet debit atomic with an idempotent settlement helper plus fault-injection coverage; separately fix Gemini native preflight authentication/error parsing and re-run formal first-success when a provider account has quota.",
    priority_queue: rankedPriorityQueue.map((task) => task.task),
    verification_commands: [
      entrypoints.automation_contract,
      entrypoints.automation_manifest,
      entrypoints.automation_work_order,
      entrypoints.automation_operator_jsonl,
      entrypoints.automation_operator_dispatch,
      entrypoints.automation_operator_dispatch_report,
      entrypoints.dashboard_api_keys_readiness_api,
      entrypoints.dashboard_api_keys_create_api,
      "/api/billing/support-tickets action=record_api_key_authenticated_smoke_result",
      "./node_modules/.bin/vitest run src/routes/api/-keys.test.ts --reporter=verbose",
      entrypoints.support_operator_apply_request_pack_api,
      entrypoints.support_operator_apply_request_pack_markdown_api,
      entrypoints.support_operator_apply_request_pack_csv_api,
      entrypoints.support_operator_apply_receipt_api,
      entrypoints.support_action_log_api,
      entrypoints.support_api_key_limit_readiness_review_api,
      entrypoints.support_api_key_limit_readiness_review_markdown_api,
      entrypoints.support_api_key_limit_readiness_review_csv_api,
      entrypoints.support_api_key_limit_readiness_dispatch_api,
      entrypoints.support_api_key_authenticated_smoke_redacted_log_api,
      entrypoints.support_api_key_authenticated_smoke_clean_log_api,
      entrypoints.support_api_key_authenticated_smoke_launch_ready_log_api,
      entrypoints.support_api_key_authenticated_smoke_launch_blocked_log_api,
      entrypoints.support_api_key_authenticated_smoke_redaction_review_api,
      entrypoints.support_api_key_authenticated_smoke_launch_ready_redaction_review_api,
      entrypoints.support_api_key_authenticated_smoke_launch_blocked_redaction_review_api,
      entrypoints.support_api_key_authenticated_smoke_redaction_review_markdown_api,
      entrypoints.support_api_key_authenticated_smoke_redaction_review_csv_api,
      entrypoints.support_api_key_authenticated_smoke_redaction_review_closeout_batch_api,
      entrypoints.support_api_key_authenticated_smoke_redaction_review_closeout_batch_markdown_api,
      entrypoints.support_api_key_authenticated_smoke_redaction_review_closeout_batch_csv_api,
      entrypoints.support_api_key_authenticated_smoke_production_launch_review_api,
      entrypoints.support_api_key_authenticated_smoke_production_launch_review_markdown_api,
      entrypoints.support_api_key_authenticated_smoke_production_launch_review_csv_api,
      "/api/billing/support-tickets action=apply_closeout_batch from closeout_batch_request.body_template",
      "/api/billing/support-tickets action=record_external_ticket_bulk_handoff_result from external_ticket_bulk_handoff.result_receipt_request.body",
      "/api/billing/support-tickets action=dispatch_limit_readiness_remediation",
      "/api/billing/key-risk-remediation?source=support_action_log_limit_readiness_review&support_action=api_key_limit_readiness_review",
      "/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=review_budget&format=support-action-log&apply_status=recorded&closeout_status=ready_to_close",
      "/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=review_budget&format=support-action-log&apply_status=recorded&closeout_status=missing_required_evidence",
      entrypoints.support_action_log_markdown_api,
      entrypoints.support_action_log_csv_api,
      entrypoints.support_closeout_log_api,
      entrypoints.support_closeout_log_markdown_api,
      entrypoints.support_closeout_log_csv_api,
      entrypoints.support_ticket_final_handoff_api,
      entrypoints.support_ticket_final_handoff_markdown_api,
      entrypoints.support_ticket_final_handoff_csv_api,
      entrypoints.support_ticket_final_timeline_api,
      entrypoints.support_ticket_final_timeline_markdown_api,
      entrypoints.support_ticket_final_timeline_csv_api,
      entrypoints.support_ticket_final_timeline_attachment_pack_api,
      entrypoints.support_ticket_final_timeline_attachment_pack_markdown_api,
      entrypoints.support_ticket_final_timeline_attachment_pack_csv_api,
      entrypoints.support_attachment_coverage_recorded_log_api,
      entrypoints.support_attachment_coverage_blocked_log_api,
      entrypoints.support_attachment_coverage_repair_log_api,
      entrypoints.support_closeout_batch_history_api,
      entrypoints.support_closeout_batch_history_markdown_api,
      entrypoints.support_closeout_batch_history_csv_api,
      entrypoints.support_closeout_batch_history_replayed_recorded_api,
      entrypoints.support_closeout_batch_history_unresolved_blocked_api,
      entrypoints.support_closeout_ticket_api,
      entrypoints.support_closeout_reconciliation_api,
      entrypoints.support_closeout_reconciliation_markdown_api,
      entrypoints.support_closeout_reconciliation_csv_api,
      entrypoints.automation_operator_execution_status_overrides,
      entrypoints.automation_operator_execution_status_overrides_update,
      entrypoints.operator_execution_receipt_artifact,
      entrypoints.operator_execution_receipt_markdown_artifact,
      entrypoints.operator_execution_receipt_csv_artifact,
      entrypoints.operator_execution_status_overrides_artifact,
      entrypoints.support_operator_ready_pack_report_api,
      entrypoints.support_operator_ready_pack_report_markdown_api,
      entrypoints.support_operator_ready_pack_report_csv_api,
      entrypoints.support_operator_ready_pack_api,
      entrypoints.support_operator_ready_pack_markdown_api,
      entrypoints.support_operator_ready_pack_csv_api,
      entrypoints.support_operator_brief_api,
      entrypoints.support_operator_brief_markdown_api,
      entrypoints.support_operator_brief_csv_api,
      entrypoints.support_operator_dispatch_api,
      entrypoints.support_operator_dispatch_report_api,
      entrypoints.support_operator_dispatch_report_csv_api,
      entrypoints.support_operator_dispatch_jsonl_api,
      entrypoints.support_operator_checklist_api,
      entrypoints.support_operator_checklist_csv_api,
      entrypoints.automation_preflight,
      entrypoints.automation_smoke,
      entrypoints.support_closeout_reconciliation_smoke,
      entrypoints.support_closeout_http_smoke,
      entrypoints.support_closeout_browser_smoke,
      entrypoints.hosted_smoke,
    ],
  },
  object: "automation_runtime_manifest",
  priority_queue: rankedPriorityQueue,
  required_work_items: requiredWorkItems,
  verification: {
    commands: [
      entrypoints.automation_contract,
      entrypoints.automation_manifest,
      entrypoints.automation_work_order,
      entrypoints.automation_operator_jsonl,
      entrypoints.automation_operator_dispatch,
      entrypoints.automation_operator_dispatch_report,
      entrypoints.automation_operator_execution_status_overrides,
      entrypoints.automation_operator_execution_status_overrides_update,
      entrypoints.operator_execution_receipt_artifact,
      entrypoints.operator_execution_status_overrides_artifact,
      entrypoints.support_closeout_reconciliation_smoke,
      entrypoints.support_closeout_http_smoke,
      entrypoints.support_closeout_browser_smoke,
      entrypoints.support_operator_brief_api,
      entrypoints.support_operator_dispatch_api,
      tsxCommand("scripts/check-openapi-contract.ts"),
      tsxCommand("scripts/check-dashboard-source.ts"),
      tsxCommand("scripts/check-public-discovery-contract.ts"),
    ],
    expected_signal:
      "Contracts pass, or automation_runtime_preflight returns structured blocker JSON for environmental failures.",
  },
  work_mode: "full_15_minute_product_slice",
};

if (process.argv.includes("--work-order")) {
  console.log(
    JSON.stringify(buildAutomationRuntimeWorkOrder(manifest), null, 2),
  );
} else if (process.argv.includes("--markdown")) {
  console.log(serializeManifestMarkdown(manifest));
} else {
  console.log(JSON.stringify(manifest, null, 2));
}

function buildAutomationRuntimeWorkOrder(
  input: AutomationRuntimeManifest,
): AutomationRuntimeWorkOrder {
  const workItems = input.required_work_items.map((item, index) => ({
    acceptance: readWorkItemAcceptance(input, index),
    category: readWorkItemCategory(index),
    evidence: readWorkItemEvidence(input, index),
    item,
    operator_action: readWorkItemOperatorAction(readWorkItemCategory(index)),
    owner_hint: readWorkItemOwnerHint(readWorkItemCategory(index)),
    rank: index + 1,
    required: true as const,
    status: readWorkItemStatus(readWorkItemCategory(index)),
    status_reason: readWorkItemStatusReason(readWorkItemCategory(index)),
    verification_command: readWorkItemVerificationCommand(
      readWorkItemCategory(index),
    ),
  }));

  return {
    acceptance_report: {
      actual_items: workItems.length,
      expected_closeout:
        "Final heartbeat response lists 50+ meaningful completed items, focused validation, blockers, and structured next input.",
      minimum_items: 50,
      rejects_padding:
        "Do not count formatting-only, comment-only, TODO-only, roadmap-only, or mechanical reorder edits unless required by the selected product slice.",
    },
    automation_id: input.automation_id,
    cadence: input.cadence,
    entrypoints: input.entrypoints,
    generated_at: input.generated_at,
    next_heartbeat_input: input.next_heartbeat_input,
    object: "automation_work_order",
    primary_objective:
      "Complete one commercial AI Gateway product slice with API/server/UI/contract/smoke coverage or produce a machine-consumable blocker package when runtime is unavailable.",
    source_manifest: {
      blocker_taxonomy: input.blocker_taxonomy,
      priority_queue: input.priority_queue,
      verification: input.verification,
    },
    work_items: workItems,
    work_mode: input.work_mode,
  };
}

function readWorkItemCategory(
  index: number,
): AutomationRuntimeWorkItem["category"] {
  const categories: Array<AutomationRuntimeWorkItem["category"]> = [
    "diagnosis",
    "automation_manifest",
    "product_behavior",
    "api_contract",
    "support_export",
    "openapi",
    "source_contract",
    "smoke",
    "typescript",
    "handoff",
  ];

  return categories[index % categories.length] ?? "diagnosis";
}

function readWorkItemEvidence(input: AutomationRuntimeManifest, index: number) {
  const task = input.priority_queue[index % input.priority_queue.length];

  if (task) {
    return task.entrypoint;
  }

  return input.entrypoints.automation_work_order;
}

function readWorkItemAcceptance(
  input: AutomationRuntimeManifest,
  index: number,
) {
  const task = input.priority_queue[index % input.priority_queue.length];

  if (task) {
    return task.acceptance;
  }

  return input.verification.commands;
}

function readWorkItemStatus(
  category: AutomationRuntimeWorkItem["category"],
): AutomationRuntimeWorkItem["status"] {
  return category === "smoke" ? "blocked" : "ready";
}

function readWorkItemStatusReason(
  category: AutomationRuntimeWorkItem["category"],
) {
  if (category === "smoke") {
    return "Runtime smoke depends on local Vite, database, or hosted SMOKE_BASE_URL availability.";
  }

  return "Ready for heartbeat execution without waiting on external runtime blockers.";
}

function readWorkItemOperatorAction(
  category: AutomationRuntimeWorkItem["category"],
) {
  switch (category) {
    case "diagnosis":
      return "Inspect AGENTS.md, ROADMAP.md, worktree status, and generated artifacts before editing.";
    case "automation_manifest":
      return "Refresh machine-readable manifest, work-order, or checklist handoff fields.";
    case "product_behavior":
      return "Implement a real commercial product behavior in API, page, or service logic.";
    case "api_contract":
      return "Keep request parameters, response fields, and media types explicit.";
    case "support_export":
      return "Produce operator-consumable support evidence or ticket export output.";
    case "openapi":
      return "Document the new behavior in OpenAPI and examples.";
    case "source_contract":
      return "Add source-level contract assertions for the automation behavior.";
    case "smoke":
      return "Defer runtime smoke until local or hosted blockers are cleared, then verify.";
    case "typescript":
      return "Run focused TypeScript filtering for touched files and new field names.";
    case "handoff":
      return "Emit structured next input with queue, API, verification, and blocker status.";
  }
}

function readWorkItemOwnerHint(
  category: AutomationRuntimeWorkItem["category"],
) {
  switch (category) {
    case "support_export":
      return "support_ops";
    case "smoke":
      return "runtime_operator";
    case "diagnosis":
    case "handoff":
      return "automation_agent";
    default:
      return "product_engineering";
  }
}

function readWorkItemVerificationCommand(
  category: AutomationRuntimeWorkItem["category"],
) {
  switch (category) {
    case "api_contract":
    case "openapi":
      return tsxCommand("scripts/check-openapi-contract.ts");
    case "automation_manifest":
    case "source_contract":
      return tsxCommand("scripts/check-automation-heartbeat-contract.ts");
    case "smoke":
      return tsxCommand("scripts/check-automation-runtime-preflight.ts");
    case "typescript":
      return `${tscCommand(
        "--noEmit --pretty false",
      )} 2>&1 | rg "(build-automation-runtime-manifest|check-automation-work-order-parity|operator-checklist)"`;
    default:
      return tsxCommand("scripts/check-automation-work-order-parity.ts");
  }
}

function serializeManifestMarkdown(input: AutomationRuntimeManifest) {
  const workItems = input.required_work_items
    .map((item, index) => `${index + 1}. ${item}`)
    .join("\n");
  const queueItems = input.priority_queue
    .map(
      (task) =>
        `${task.rank}. ${task.task}\n   - scope: ${task.scope}\n   - entrypoint: ${task.entrypoint}`,
    )
    .join("\n");
  const blockers = input.blocker_taxonomy
    .map(
      (blocker) =>
        `- ${blocker.blocker} (${blocker.severity}): ${blocker.next_action}`,
    )
    .join("\n");

  return [
    "# Automation runtime manifest",
    "",
    `- automation_id: ${input.automation_id}`,
    `- cadence: ${input.cadence}`,
    `- work_mode: ${input.work_mode}`,
    "",
    "## Priority queue",
    queueItems,
    "",
    "## Blockers",
    blockers,
    "",
    "## Required work items",
    workItems,
  ].join("\n");
}
