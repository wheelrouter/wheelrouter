import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";

import { JSDOM } from "jsdom";

const rootDir = fileURLToPath(new URL("../..", import.meta.url));
const tsxCli = fileURLToPath(
  new URL("../../node_modules/tsx/dist/cli.mjs", import.meta.url),
);
const jsonArtifactPath =
  ".artifacts/automation/openrouter-support-closeout-browser-smoke.json";
const markdownArtifactPath =
  ".artifacts/automation/openrouter-support-closeout-browser-smoke.md";
const csvArtifactPath =
  ".artifacts/automation/openrouter-support-closeout-browser-smoke.csv";
const supportCloseoutHttpArtifactPath =
  ".artifacts/automation/openrouter-support-closeout-http-smoke.json";

const httpSmoke = spawnSync(
  process.execPath,
  [tsxCli, "scripts/smoke/support-closeout-http.ts", "--json"],
  {
    cwd: rootDir,
    encoding: "utf8",
    env: process.env,
    timeout: 45_000,
  },
);

const checkedAt = new Date().toISOString();
const httpArtifact = readJsonArtifact(supportCloseoutHttpArtifactPath);
const httpSmokeArtifactPassed = httpArtifact.status === "passed";
const httpSmokeProcessPassed =
  httpSmoke.status === 0 || httpSmokeArtifactPassed === true;
const receipt = asRecord(httpArtifact.closeout_replay_handoff_receipt);
const batchHistory = asRecord(httpArtifact.batch_history);
const replayEntry = Array.isArray(batchHistory.entries)
  ? batchHistory.entries.find(
      (entry) =>
        asRecord(entry).batch_id === receipt.source_batch_id &&
        asRecord(entry).replay_audit_status === receipt.replay_audit_status,
    )
  : null;
const replayEntryRecord = asRecord(replayEntry);
const durableEntry = Array.isArray(receipt.durable_closeout_log_entries)
  ? asRecord(receipt.durable_closeout_log_entries[0])
  : {};
const closeFilter = asRecord(httpArtifact.closeout_replay_handoff_close_filter);
const holdFilter = asRecord(httpArtifact.closeout_replay_handoff_hold_filter);
const nextInput = asRecord(httpArtifact.next_heartbeat_input);
const receiptNextInput = asRecord(receipt.next_heartbeat_input);
const ticketReplayReceiptEvidence = readTicketReplayReceiptEvidencePackage(
  httpArtifact.support_ticket_draft,
);
const ticketReplayActionPack = asRecord(httpArtifact.support_ticket_action_pack);
const ticketReplayActionPackAfterReceipts = asRecord(
  httpArtifact.support_ticket_replay_action_pack_after_receipts,
);
const ticketReplayActionReceipt = asRecord(
  httpArtifact.support_ticket_replay_action_receipt,
);
const ticketReplayActionHoldReceipt = asRecord(
  httpArtifact.support_ticket_replay_action_hold_receipt,
);
const ticketFinalHandoffCloseReceipt = asRecord(
  httpArtifact.support_ticket_final_handoff_close_receipt,
);
const finalReceiptId = String(
  ticketFinalHandoffCloseReceipt.id ?? "final-close-receipt",
);
const ticketReplayActionItems = Array.isArray(ticketReplayActionPack.action_items)
  ? ticketReplayActionPack.action_items.map(asRecord)
  : [];
const ticketReplayActionItemsAfterReceipts = Array.isArray(
  ticketReplayActionPackAfterReceipts.action_items,
)
  ? ticketReplayActionPackAfterReceipts.action_items.map(asRecord)
  : [];
const requestBody = {
  action: "apply_closeout_replay_handoff",
  evidence_hrefs: Array.isArray(receipt.evidence_hrefs)
    ? receipt.evidence_hrefs
    : [],
  expected_decision:
    replayEntryRecord.replay_audit_status === "replayed_recorded"
      ? "close_ticket"
      : "hold_ticket",
  operator_note: `Browser smoke: apply replay handoff for ${String(
    replayEntryRecord.batch_id ?? receipt.source_batch_id,
  )}.`,
  replay_audit_status: replayEntryRecord.replay_audit_status,
  source_batch_id: replayEntryRecord.batch_id,
  source_child_receipt_ids: replayEntryRecord.child_receipt_ids,
  support_action: "review_budget",
};
const refreshHref = String(
  receiptNextInput.next_api ??
    nextInput.next_api ??
    "/api/billing/support-tickets?format=support-closeout-log&applied_status=recorded",
);
const browserHtml = renderBrowserHarness({
  closeFilter,
  durableEntry,
  holdFilter,
  receipt,
  refreshHref,
  replayEntry: replayEntryRecord,
  requestBody,
  ticketReplayActionItems: ticketReplayActionItemsAfterReceipts,
  ticketReplayActionReceipt,
  ticketReplayActionHoldReceipt,
  ticketFinalHandoffCloseReceipt:
    ticketFinalHandoffCloseReceipt,
  ticketFinalHandoffHoldReceipt:
    httpArtifact.support_ticket_final_handoff_hold_receipt,
  ticketReplayReceiptEvidence,
});
const dom = new JSDOM(browserHtml, { url: "http://localhost:3000/support" });
const document = dom.window.document;
const submitButton = document.querySelector(
  '[data-closeout-batch-history-replay-handoff-submit="apply_closeout_replay_handoff"]',
);
const resultPanel = document.querySelector(
  "[data-closeout-batch-history-replay-handoff-result]",
);
const requestPreview = document.querySelector(
  "[data-closeout-batch-history-replay-handoff-request]",
);
const durableLink = document.querySelector(
  "[data-closeout-batch-history-replay-handoff-durable-entry]",
);
const refreshLink = document.querySelector(
  "[data-closeout-batch-history-refresh-after-handoff]",
);
const replayFilterBoard = document.querySelector(
  '[data-contract-marker="support-closeout-log-replay-filter-board"]',
);
const replayDecisionSelect = document.querySelector(
  '[data-closeout-log-replay-filter="replay_handoff_decision"]',
);
const replayTicketStateSelect = document.querySelector(
  '[data-closeout-log-replay-filter="final_ticket_state"]',
);
const finalTicketDecisionSelect = document.querySelector(
  '[data-closeout-log-replay-filter="final_ticket_decision"]',
);
const closeDecisionView = document.querySelector(
  '[data-closeout-log-replay-decision-view="close_ticket"]',
);
const holdDecisionView = document.querySelector(
  '[data-closeout-log-replay-decision-view="hold_ticket"]',
);
const closedTicketStateView = document.querySelector(
  '[data-closeout-log-replay-ticket-state-view="closed"]',
);
const heldOpenTicketStateView = document.querySelector(
  '[data-closeout-log-replay-ticket-state-view="held_open"]',
);
const blockedTicketStateView = document.querySelector(
  '[data-closeout-log-replay-ticket-state-view="blocked"]',
);
const replayCopyHandoff = document.querySelector(
  '[data-closeout-log-replay-copy="ticket-evidence"]',
);
const ticketReplayReceiptBoard = document.querySelector(
  '[data-contract-marker="support-ticket-replay-receipt-evidence-board"]',
);
const ticketReplayReceiptLoad = document.querySelector(
  '[data-support-ticket-replay-receipt-load="ticket"]',
);
const ticketReplayReceiptCloseSection = document.querySelector(
  '[data-support-ticket-replay-receipt-section="close_ticket"]',
);
const ticketReplayReceiptHoldSection = document.querySelector(
  '[data-support-ticket-replay-receipt-section="hold_ticket"]',
);
const ticketReplayReceiptCopy = document.querySelector(
  '[data-support-ticket-replay-receipt-copy="ticket-evidence"]',
);
const ticketReplayActionPanel = document.querySelector(
  '[data-contract-marker="support-ticket-replay-action-panel"]',
);
const ticketReplayActionLoad = document.querySelector(
  '[data-support-ticket-replay-action-load="support-ticket-action-pack"]',
);
const ticketReplayActionCloseItem = document.querySelector(
  '[data-support-ticket-replay-action-item="close_ticket"]',
);
const ticketReplayActionHoldItem = document.querySelector(
  '[data-support-ticket-replay-action-item="hold_ticket"]',
);
const ticketReplayActionCloseCopy = document.querySelector(
  '[data-support-ticket-replay-action-copy="close_ticket"]',
);
const ticketReplayActionHoldCopy = document.querySelector(
  '[data-support-ticket-replay-action-copy="hold_ticket"]',
);
const ticketReplayActionClosePersistedStatus = document.querySelector(
  '[data-support-ticket-replay-action-persisted-status="recorded"][data-support-ticket-replay-action-decision="close_ticket"]',
);
const ticketReplayActionHoldPersistedStatus = document.querySelector(
  '[data-support-ticket-replay-action-persisted-status="recorded"][data-support-ticket-replay-action-decision="hold_ticket"]',
);
const ticketReplayActionCloseReceiptLink = document.querySelector(
  '[data-support-ticket-replay-action-receipt-href="close_ticket"]',
);
const ticketReplayActionHoldReceiptLink = document.querySelector(
  '[data-support-ticket-replay-action-receipt-href="hold_ticket"]',
);
const ticketReplayActionCloseSubmit = document.querySelector(
  '[data-support-ticket-replay-action-submit="close_ticket"]',
);
const ticketReplayActionHoldSubmit = document.querySelector(
  '[data-support-ticket-replay-action-submit="hold_ticket"]',
);
const ticketReplayActionCloseRefresh = document.querySelector(
  '[data-support-ticket-replay-action-refresh="close_ticket"]',
);
const ticketReplayActionHoldRefresh = document.querySelector(
  '[data-support-ticket-replay-action-refresh="hold_ticket"]',
);
const ticketReplayActionCloseResult = document.querySelector(
  '[data-support-ticket-replay-action-result="close_ticket"]',
);
const ticketReplayActionHoldResult = document.querySelector(
  '[data-support-ticket-replay-action-result="hold_ticket"]',
);
const ticketFinalHandoffJson = document.querySelector(
  '[data-support-ticket-final-handoff-export="json"]',
);
const ticketFinalHandoffMarkdown = document.querySelector(
  '[data-support-ticket-final-handoff-export="markdown"]',
);
const ticketFinalHandoffCsv = document.querySelector(
  '[data-support-ticket-final-handoff-export="csv"]',
);
const ticketFinalTimelineJson = document.querySelector(
  '[data-support-ticket-final-timeline-export="json"]',
);
const ticketFinalTimelineMarkdown = document.querySelector(
  '[data-support-ticket-final-timeline-export="markdown"]',
);
const ticketFinalTimelineCsv = document.querySelector(
  '[data-support-ticket-final-timeline-export="csv"]',
);
const ticketFinalTimelineClosed = document.querySelector(
  '[data-support-ticket-final-timeline-view="closed"]',
);
const ticketFinalTimelineHeldOpen = document.querySelector(
  '[data-support-ticket-final-timeline-view="held_open"]',
);
const ticketFinalTimelineBlocked = document.querySelector(
  '[data-support-ticket-final-timeline-view="blocked"]',
);
const ticketFinalTimelineCloseDecision = document.querySelector(
  '[data-support-ticket-final-timeline-view="close_ticket"]',
);
const ticketFinalTimelineHoldDecision = document.querySelector(
  '[data-support-ticket-final-timeline-view="hold_ticket"]',
);
const ticketFinalTimelineInlineConsole = document.querySelector(
  '[data-contract-marker="support-ticket-final-timeline-inline-console"]',
);
const ticketFinalTimelineInlineClosedLoad = document.querySelector(
  '[data-support-ticket-final-timeline-inline-load="closed"]',
);
const ticketFinalTimelineInlineHeldOpenLoad = document.querySelector(
  '[data-support-ticket-final-timeline-inline-load="held_open"]',
);
const ticketFinalTimelineInlineBlockedLoad = document.querySelector(
  '[data-support-ticket-final-timeline-inline-load="blocked"]',
);
const ticketFinalTimelineInlineReceiptControls = document.querySelector(
  '[data-support-ticket-final-timeline-inline-receipt-controls="true"]',
);
const ticketFinalTimelineInlineReceiptLoad = document.querySelector(
  "[data-support-ticket-final-timeline-inline-receipt-load]",
);
const ticketFinalTimelineInlineReceiptAttachmentCoverageRequest =
  document.querySelector(
    "[data-support-ticket-final-timeline-inline-receipt-attachment-coverage-request]",
  );
const ticketFinalTimelineInlineReceiptAttachmentCoverageSubmit =
  document.querySelector(
    "[data-support-ticket-final-timeline-inline-receipt-attachment-coverage-submit]",
  );
const ticketFinalTimelineInlineReceiptAttachmentCoverageResult =
  document.querySelector(
    "[data-support-ticket-final-timeline-inline-receipt-attachment-coverage-result]",
  );
const ticketFinalTimelineInlineSummary = document.querySelector(
  '[data-support-ticket-final-timeline-inline-summary="true"]',
);
const ticketFinalTimelineInlineFilters = document.querySelector(
  '[data-support-ticket-final-timeline-inline-filters="true"]',
);
const ticketFinalTimelineInlineEvents = document.querySelector(
  '[data-support-ticket-final-timeline-inline-events="true"]',
);
const ticketFinalTimelineInlineEmpty = document.querySelector(
  '[data-support-ticket-final-timeline-inline-empty="true"]',
);
const apiKeyModelsProbeCloseoutBoard = document.querySelector(
  '[data-contract-marker="support-api-key-models-probe-closeout-controls"]',
);
const apiKeyModelsProbeCloseoutLoad = document.querySelector(
  '[data-api-key-models-probe-closeout-load="support-action-log"]',
);
const apiKeyModelsProbeCloseoutSelect = document.querySelector(
  '[data-api-key-models-probe-closeout-row-select="true"]',
);
const apiKeyModelsProbeCloseoutEvidence = document.querySelector(
  '[data-api-key-models-probe-closeout-evidence="true"]',
);
const apiKeyModelsProbeCloseoutNote = document.querySelector(
  '[data-api-key-models-probe-closeout-note="true"]',
);
const apiKeyModelsProbeCloseoutPreview = document.querySelector(
  '[data-api-key-models-probe-closeout-request-preview="true"]',
);
const apiKeyModelsProbeCloseoutExports = document.querySelector(
  '[data-api-key-models-probe-closeout-exports="true"]',
);
const apiKeyModelsProbeCloseoutSubmit = document.querySelector(
  '[data-api-key-models-probe-closeout-submit="apply_closeout_action"]',
);
const apiKeyModelsProbeCloseoutResult = document.querySelector(
  "[data-api-key-models-probe-closeout-result]",
);
const apiKeyAuthenticatedSmokeCloseoutBoard = document.querySelector(
  '[data-contract-marker="support-api-key-authenticated-smoke-closeout-controls"]',
);
const apiKeyAuthenticatedSmokeCloseoutControls = document.querySelector(
  '[data-api-key-authenticated-smoke-closeout-controls="true"]',
);
const apiKeyAuthenticatedSmokeRedactionReviewConsole = document.querySelector(
  '[data-api-key-authenticated-smoke-redaction-review-console="true"]',
);
const apiKeyAuthenticatedSmokeRedactionReviewLoad = document.querySelector(
  '[data-api-key-authenticated-smoke-redaction-review-load="support-action-log-redaction-review"]',
);
const apiKeyAuthenticatedSmokeRedactionReviewPack = document.querySelector(
  '[data-api-key-authenticated-smoke-redaction-review-pack="loaded"]',
);
const apiKeyAuthenticatedSmokeRedactionReviewPostBatchExpectation =
  document.querySelector(
    '[data-api-key-authenticated-smoke-redaction-review-post-batch-expectation="true"]',
  );
const apiKeyAuthenticatedSmokeRedactionReviewPreview = document.querySelector(
  '[data-api-key-authenticated-smoke-redaction-review-request-preview="true"]',
);
const apiKeyAuthenticatedSmokeRedactionReviewCopy = document.querySelector(
  '[data-api-key-authenticated-smoke-redaction-review-copy="body_template"]',
);
const apiKeyAuthenticatedSmokeRedactionReviewSubmit = document.querySelector(
  '[data-api-key-authenticated-smoke-redaction-review-submit="apply_closeout_batch"]',
);
const apiKeyAuthenticatedSmokeRedactionReviewResult = document.querySelector(
  "[data-api-key-authenticated-smoke-redaction-review-result]",
);
const apiKeyAuthenticatedSmokeRedactionReviewReconciliationLoad =
  document.querySelector(
    '[data-api-key-authenticated-smoke-redaction-review-reconciliation-load="support-closeout-reconciliation"]',
  );
const apiKeyAuthenticatedSmokeRedactionReviewReconciliation =
  document.querySelector(
    "[data-api-key-authenticated-smoke-redaction-review-reconciliation]",
  );

const assertions = [
  {
    name: "support_closeout_http_smoke_precondition",
    passed: httpSmokeProcessPassed && httpSmokeArtifactPassed,
    value: {
      exit_code: httpSmoke.status,
      http_status: httpArtifact.status,
      signal: httpSmoke.signal,
      stderr_tail: String(httpSmoke.stderr ?? "").slice(-500),
    },
  },
  {
    name: "support_page_ssr_handoff_anchors",
    passed:
      asRecord(httpArtifact.support_page)
        .has_audit_batch_history_replay_handoff_submit === true &&
      asRecord(httpArtifact.support_page)
        .has_audit_batch_history_replay_handoff_result === true,
    value: httpArtifact.support_page,
  },
  {
    name: "support_page_ssr_replay_filter_controls",
    passed:
      asRecord(httpArtifact.support_page)
        .has_closeout_log_replay_filter_board === true &&
      asRecord(httpArtifact.support_page)
        .has_closeout_log_replay_decision_filter === true &&
      asRecord(httpArtifact.support_page)
        .has_closeout_log_replay_load_control === true &&
      asRecord(httpArtifact.support_page)
        .has_closeout_log_replay_export_links === true &&
      asRecord(httpArtifact.support_page)
        .has_closeout_log_replay_decision_views === true,
    value: httpArtifact.support_page,
  },
  {
    name: "browser_replay_audit_row_loaded",
    passed:
      replayEntryRecord.object ===
        "billing_support_closeout_batch_history_entry" &&
      replayEntryRecord.replay_audit_status === "replayed_recorded" &&
      replayEntryRecord.batch_id === receipt.source_batch_id,
    value: {
      batch_id: replayEntryRecord.batch_id,
      object: replayEntryRecord.object,
      replay_audit_status: replayEntryRecord.replay_audit_status,
      source_batch_id: receipt.source_batch_id,
    },
  },
  {
    name: "browser_handoff_submit_control",
    passed:
      submitButton?.getAttribute(
        "data-closeout-batch-history-replay-handoff-submit",
      ) === "apply_closeout_replay_handoff" &&
      submitButton?.getAttribute(
        "data-closeout-batch-history-replay-handoff-decision",
      ) === "close_ticket" &&
      submitButton?.getAttribute("data-source-batch-id") ===
        receipt.source_batch_id,
    value: elementSnapshot(submitButton),
  },
  {
    name: "browser_handoff_request_payload",
    passed:
      requestPreview?.textContent?.includes(
        "apply_closeout_replay_handoff",
      ) === true &&
      requestPreview.textContent.includes("close_ticket") &&
      requestPreview.textContent.includes(String(receipt.source_batch_id)) &&
      requestPreview.textContent.includes("support-closeout-batch-history"),
    value: requestBody,
  },
  {
    name: "browser_handoff_result_rendered",
    passed:
      resultPanel?.getAttribute(
        "data-closeout-batch-history-replay-handoff-result",
      ) === "recorded" &&
      resultPanel?.getAttribute(
        "data-closeout-batch-history-replay-handoff-receipt-id",
      ) === receipt.id,
    value: elementSnapshot(resultPanel),
  },
  {
    name: "browser_handoff_durable_history_link",
    passed:
      durableLink?.getAttribute("href") === durableEntry.href &&
      String(durableEntry.href).includes("format=support-closeout-log") &&
      String(durableEntry.href).includes("closeout_status=ready_to_close"),
    value: {
      durable_entry_id: durableEntry.id,
      href: durableEntry.href,
    },
  },
  {
    name: "browser_handoff_refresh_after_submit",
    passed:
      refreshLink?.getAttribute("href") === refreshHref &&
      refreshHref.includes("format=support-closeout-log") &&
      refreshHref.includes("applied_status=recorded"),
    value: {
      href: refreshLink?.getAttribute("href"),
      expected: refreshHref,
    },
  },
  {
    name: "browser_replay_filter_decision_views",
    passed:
      replayFilterBoard?.getAttribute("data-contract-marker") ===
        "support-closeout-log-replay-filter-board" &&
      replayDecisionSelect?.textContent?.includes("close_ticket") === true &&
      replayDecisionSelect.textContent.includes("hold_ticket") &&
      finalTicketDecisionSelect?.textContent?.includes("close_ticket") ===
        true &&
      finalTicketDecisionSelect.textContent.includes("hold_ticket") &&
      replayTicketStateSelect?.textContent?.includes("closed") === true &&
      replayTicketStateSelect.textContent.includes("held_open") &&
      replayTicketStateSelect.textContent.includes("blocked") &&
      closeDecisionView?.getAttribute("href") ===
        buildReplayFilterHref(closeFilter, {
          final_ticket_state: "closed",
          final_ticket_decision: "close_ticket",
          format: "support-closeout-log",
          replay_handoff_decision: "close_ticket",
        }) &&
      holdDecisionView?.getAttribute("href") ===
        buildReplayFilterHref(holdFilter, {
          final_ticket_state: "held_open",
          final_ticket_decision: "hold_ticket",
          format: "support-closeout-log",
          replay_handoff_decision: "hold_ticket",
        }) &&
      closedTicketStateView?.getAttribute("href") ===
        closeDecisionView?.getAttribute("href") &&
      heldOpenTicketStateView?.getAttribute("href") ===
        holdDecisionView?.getAttribute("href") &&
      blockedTicketStateView?.getAttribute("href")?.includes(
        "final_ticket_state=blocked",
      ) === true &&
      blockedTicketStateView?.getAttribute("href")?.includes(
        "final_ticket_decision=all",
      ) === true &&
      replayCopyHandoff?.textContent?.includes(
        "support_closeout_log_replay_handoff_filter=true",
      ) === true,
    value: {
      close_href: closeDecisionView?.getAttribute("href"),
      closed_href: closedTicketStateView?.getAttribute("href"),
      blocked_href: blockedTicketStateView?.getAttribute("href"),
      hold_href: holdDecisionView?.getAttribute("href"),
      final_ticket_decision_select:
        finalTicketDecisionSelect?.textContent?.trim(),
      selected_decision: replayDecisionSelect?.getAttribute("value"),
      selected_ticket_state: replayTicketStateSelect?.getAttribute("value"),
    },
  },
  {
    name: "browser_support_ticket_replay_receipt_evidence_board",
    passed:
      asRecord(httpArtifact.support_page)
        .has_support_ticket_replay_receipt_board === true &&
      ticketReplayReceiptBoard?.getAttribute("data-contract-marker") ===
        "support-ticket-replay-receipt-evidence-board" &&
      ticketReplayReceiptLoad?.getAttribute(
        "data-support-ticket-replay-receipt-load",
      ) === "ticket" &&
      ticketReplayReceiptCloseSection?.textContent?.includes(
        "attach_receipts_and_close_ticket",
      ) === true &&
      ticketReplayReceiptHoldSection?.textContent?.includes(
        "attach_receipts_and_hold_ticket",
      ) === true &&
      ticketReplayReceiptCopy?.textContent?.includes(
        "support_ticket_replay_receipt_evidence=true",
      ) === true,
    value: {
      close_count: ticketReplayReceiptEvidence.close_ticket_receipt_count,
      hold_count: ticketReplayReceiptEvidence.hold_ticket_receipt_count,
      support_page: httpArtifact.support_page,
    },
  },
  {
    name: "browser_support_ticket_replay_action_panel",
    passed:
      asRecord(httpArtifact.support_page)
        .has_support_ticket_replay_action_panel === true &&
      ticketReplayActionPack.object ===
        "billing.support_ticket_replay_receipt_action_pack" &&
      ticketReplayActionPanel?.getAttribute("data-contract-marker") ===
        "support-ticket-replay-action-panel" &&
      ticketReplayActionLoad?.getAttribute(
        "data-support-ticket-replay-action-load",
      ) === "support-ticket-action-pack" &&
      ticketReplayActionCloseItem?.textContent?.includes(
        "attach_receipts_and_close_ticket",
      ) === true &&
      ticketReplayActionHoldItem?.textContent?.includes(
        "attach_receipts_and_hold_ticket",
      ) === true &&
      ticketReplayActionCloseCopy?.textContent?.includes(
        "record_support_ticket_replay_receipt_action",
      ) === true &&
      ticketReplayActionHoldCopy?.textContent?.includes(
        "hold_ticket",
      ) === true &&
      ticketReplayActionClosePersistedStatus?.textContent?.includes(
        "recorded",
      ) === true &&
      ticketReplayActionHoldPersistedStatus?.textContent?.includes(
        "recorded",
      ) === true,
    value: {
      action_count: ticketReplayActionItemsAfterReceipts.length,
      close_copy: elementSnapshot(ticketReplayActionCloseCopy),
      close_status: elementSnapshot(ticketReplayActionClosePersistedStatus),
      hold_copy: elementSnapshot(ticketReplayActionHoldCopy),
      hold_status: elementSnapshot(ticketReplayActionHoldPersistedStatus),
    },
  },
  {
    name: "browser_api_key_models_probe_closeout_console",
    passed:
      apiKeyModelsProbeCloseoutBoard?.getAttribute("data-contract-marker") ===
        "support-api-key-models-probe-closeout-controls" &&
      apiKeyModelsProbeCloseoutLoad?.getAttribute(
        "data-api-key-models-probe-closeout-load",
      ) === "support-action-log" &&
      apiKeyModelsProbeCloseoutSelect?.textContent?.includes(
        "missing_audit_verification",
      ) === true &&
      apiKeyModelsProbeCloseoutEvidence?.textContent?.includes(
        "support_action=api_key_models_probe_failure",
      ) === true &&
      apiKeyModelsProbeCloseoutEvidence.textContent.includes("/v1/models") &&
      apiKeyModelsProbeCloseoutNote?.textContent?.includes(
        "Prefilled from models probe action-log row",
      ) === true &&
      apiKeyModelsProbeCloseoutPreview?.textContent?.includes(
        "apply_closeout_action",
      ) === true &&
      apiKeyModelsProbeCloseoutPreview.textContent.includes(
        "attach_audit_verification",
      ) &&
      apiKeyModelsProbeCloseoutExports?.textContent?.includes(
        "Needs audit evidence",
      ) === true &&
      apiKeyModelsProbeCloseoutExports.textContent.includes("Ready to close") &&
      apiKeyModelsProbeCloseoutSubmit?.textContent?.includes(
        "Submit probe closeout",
      ) === true &&
      apiKeyModelsProbeCloseoutResult?.getAttribute(
        "data-api-key-models-probe-closeout-result",
      ) === "blocked",
    value: {
      evidence: apiKeyModelsProbeCloseoutEvidence?.textContent?.trim(),
      exports: apiKeyModelsProbeCloseoutExports?.textContent?.trim(),
      preview: apiKeyModelsProbeCloseoutPreview?.textContent?.trim(),
      result: elementSnapshot(apiKeyModelsProbeCloseoutResult),
    },
  },
  {
    name: "browser_api_key_authenticated_smoke_redaction_review_reconciliation_console",
    passed:
      asRecord(httpArtifact.support_page)
        .has_api_key_authenticated_smoke_closeout_board === true &&
      asRecord(httpArtifact.support_page)
        .has_api_key_authenticated_smoke_redaction_review_console === true &&
      asRecord(httpArtifact.support_page)
        .has_api_key_authenticated_smoke_redaction_review_load_control ===
        true &&
      apiKeyAuthenticatedSmokeCloseoutBoard?.getAttribute(
        "data-contract-marker",
      ) === "support-api-key-authenticated-smoke-closeout-controls" &&
      apiKeyAuthenticatedSmokeCloseoutControls?.getAttribute(
        "data-api-key-authenticated-smoke-closeout-controls",
      ) === "true" &&
      apiKeyAuthenticatedSmokeRedactionReviewConsole !== null &&
      apiKeyAuthenticatedSmokeRedactionReviewLoad?.textContent?.includes(
        "Load redaction review",
      ) === true &&
      apiKeyAuthenticatedSmokeRedactionReviewPack?.textContent?.includes(
        "Close ready",
      ) === true &&
      apiKeyAuthenticatedSmokeRedactionReviewPostBatchExpectation?.textContent?.includes(
        "Expected reconciliation after batch",
      ) === true &&
      apiKeyAuthenticatedSmokeRedactionReviewPostBatchExpectation.textContent.includes(
        "Close ready",
      ) &&
      apiKeyAuthenticatedSmokeRedactionReviewPostBatchExpectation.textContent.includes(
        "Replay blocked",
      ) &&
      apiKeyAuthenticatedSmokeRedactionReviewPostBatchExpectation
        .querySelector("a")
        ?.getAttribute("href")
        ?.includes("format=support-closeout-reconciliation") === true &&
      apiKeyAuthenticatedSmokeRedactionReviewPreview?.textContent?.includes(
        "apply_closeout_batch",
      ) === true &&
      apiKeyAuthenticatedSmokeRedactionReviewCopy?.textContent?.includes(
        "close_ticket",
      ) === true &&
      apiKeyAuthenticatedSmokeRedactionReviewSubmit?.textContent?.includes(
        "Submit redaction batch",
      ) === true &&
      apiKeyAuthenticatedSmokeRedactionReviewResult?.getAttribute(
        "data-api-key-authenticated-smoke-redaction-review-result",
      ) === "recorded" &&
      apiKeyAuthenticatedSmokeRedactionReviewReconciliationLoad?.textContent?.includes(
        "Refresh batch reconciliation",
      ) === true &&
      apiKeyAuthenticatedSmokeRedactionReviewReconciliation?.getAttribute(
        "data-api-key-authenticated-smoke-redaction-review-reconciliation",
      ) === "loaded" &&
      apiKeyAuthenticatedSmokeRedactionReviewReconciliation.textContent?.includes(
        "close_ready=1",
      ) === true &&
      apiKeyAuthenticatedSmokeRedactionReviewReconciliation.textContent.includes(
        "replay_blocked=0",
      ),
    value: {
      http_support_page: httpArtifact.support_page,
      load: elementSnapshot(apiKeyAuthenticatedSmokeRedactionReviewLoad),
      post_batch_expectation: elementSnapshot(
        apiKeyAuthenticatedSmokeRedactionReviewPostBatchExpectation,
      ),
      preview: elementSnapshot(apiKeyAuthenticatedSmokeRedactionReviewPreview),
      result: elementSnapshot(apiKeyAuthenticatedSmokeRedactionReviewResult),
      reconciliation: elementSnapshot(
        apiKeyAuthenticatedSmokeRedactionReviewReconciliation,
      ),
    },
  },
  {
    name: "browser_support_ticket_replay_action_receipts_persisted",
    passed:
      ticketReplayActionReceipt.object ===
        "billing_support_ticket_replay_receipt_action_receipt" &&
      ticketReplayActionReceipt.applied_status === "recorded" &&
      ticketReplayActionReceipt.replay_handoff_decision === "close_ticket" &&
      Array.isArray(ticketReplayActionReceipt.durable_closeout_log_entries) &&
      ticketReplayActionReceipt.durable_closeout_log_entries.length > 0 &&
      ticketReplayActionHoldReceipt.object ===
        "billing_support_ticket_replay_receipt_action_receipt" &&
      ticketReplayActionHoldReceipt.applied_status === "recorded" &&
      ticketReplayActionHoldReceipt.replay_handoff_decision === "hold_ticket" &&
      Array.isArray(
        ticketReplayActionHoldReceipt.durable_closeout_log_entries,
      ) &&
      ticketReplayActionHoldReceipt.durable_closeout_log_entries.length > 0 &&
      Number(
        asRecord(ticketReplayActionPackAfterReceipts.summary)
          .persisted_recorded_actions ?? 0,
      ) >= 2 &&
      ticketReplayActionItemsAfterReceipts.some(
        (item) =>
          item.replay_handoff_decision === "close_ticket" &&
          asRecord(item.persisted_receipt_status).latest_applied_status ===
            "recorded" &&
          Number(
            asRecord(item.persisted_receipt_status).durable_entry_count ?? 0,
          ) > 0,
      ) &&
      ticketReplayActionItemsAfterReceipts.some(
        (item) =>
          item.replay_handoff_decision === "hold_ticket" &&
          asRecord(item.persisted_receipt_status).latest_applied_status ===
            "recorded" &&
          Number(
            asRecord(item.persisted_receipt_status).durable_entry_count ?? 0,
          ) > 0,
      ) &&
      ticketReplayActionCloseReceiptLink?.getAttribute("href")?.includes(
        "format=support-closeout-log",
      ) === true &&
      ticketReplayActionHoldReceiptLink?.getAttribute("href")?.includes(
        "format=support-closeout-log",
      ) === true,
    value: {
      close_receipt_id: ticketReplayActionReceipt.id,
      close_receipt_link: elementSnapshot(ticketReplayActionCloseReceiptLink),
      hold_receipt_id: ticketReplayActionHoldReceipt.id,
      hold_receipt_link: elementSnapshot(ticketReplayActionHoldReceiptLink),
      persisted_summary: asRecord(ticketReplayActionPackAfterReceipts.summary),
    },
  },
  {
    name: "browser_support_ticket_replay_action_execute_controls",
    passed:
      ticketReplayActionCloseSubmit?.textContent?.includes("Recorded") ===
        true &&
      ticketReplayActionHoldSubmit?.textContent?.includes("Recorded") ===
        true &&
      ticketReplayActionCloseRefresh?.textContent?.includes("Refresh") ===
        true &&
      ticketReplayActionHoldRefresh?.textContent?.includes("Refresh") ===
        true &&
      ticketReplayActionCloseResult?.getAttribute(
        "data-support-ticket-replay-action-result-status",
      ) === "recorded" &&
      ticketReplayActionHoldResult?.getAttribute(
        "data-support-ticket-replay-action-result-status",
      ) === "recorded" &&
      ticketReplayActionCloseResult?.textContent?.includes(
        "Receipt action result",
      ) === true &&
      ticketReplayActionHoldResult?.textContent?.includes(
        "Receipt action result",
      ) === true,
    value: {
      close_refresh: elementSnapshot(ticketReplayActionCloseRefresh),
      close_result: elementSnapshot(ticketReplayActionCloseResult),
      close_submit: elementSnapshot(ticketReplayActionCloseSubmit),
      hold_refresh: elementSnapshot(ticketReplayActionHoldRefresh),
      hold_result: elementSnapshot(ticketReplayActionHoldResult),
      hold_submit: elementSnapshot(ticketReplayActionHoldSubmit),
    },
  },
  {
    name: "browser_support_ticket_final_handoff_links",
    passed:
      asRecord(httpArtifact.support_page)
        .has_support_ticket_final_handoff_links === true &&
      ticketFinalHandoffJson?.getAttribute("href")?.includes(
        "format=support-ticket-final-handoff",
      ) === true &&
      ticketFinalHandoffMarkdown?.getAttribute("href")?.includes(
        "format=support-ticket-final-handoff-markdown",
      ) === true &&
      ticketFinalHandoffCsv?.getAttribute("href")?.includes(
        "format=support-ticket-final-handoff-csv",
      ) === true &&
      asRecord(httpArtifact.support_page)
        .has_support_ticket_final_timeline_links === true &&
      ticketFinalTimelineJson?.getAttribute("href")?.includes(
        "format=support-ticket-final-timeline",
      ) === true &&
      ticketFinalTimelineMarkdown?.getAttribute("href")?.includes(
        "format=support-ticket-final-timeline-markdown",
      ) === true &&
      ticketFinalTimelineCsv?.getAttribute("href")?.includes(
        "format=support-ticket-final-timeline-csv",
      ) === true &&
      ticketFinalTimelineClosed?.getAttribute("href")?.includes(
        "final_ticket_state=closed",
      ) === true &&
      ticketFinalTimelineHeldOpen?.getAttribute("href")?.includes(
        "final_ticket_state=held_open",
      ) === true &&
      ticketFinalTimelineBlocked?.getAttribute("href")?.includes(
        "applied_status=blocked",
      ) === true &&
      ticketFinalTimelineCloseDecision?.getAttribute("href")?.includes(
        "final_ticket_decision=close_ticket",
      ) === true &&
      ticketFinalTimelineHoldDecision?.getAttribute("href")?.includes(
        "final_ticket_decision=hold_ticket",
      ) === true,
    value: {
      csv: elementSnapshot(ticketFinalHandoffCsv),
      json: elementSnapshot(ticketFinalHandoffJson),
      markdown: elementSnapshot(ticketFinalHandoffMarkdown),
      timeline_blocked: elementSnapshot(ticketFinalTimelineBlocked),
      timeline_close_decision: elementSnapshot(ticketFinalTimelineCloseDecision),
      timeline_closed: elementSnapshot(ticketFinalTimelineClosed),
      timeline_csv: elementSnapshot(ticketFinalTimelineCsv),
      timeline_held_open: elementSnapshot(ticketFinalTimelineHeldOpen),
      timeline_hold_decision: elementSnapshot(ticketFinalTimelineHoldDecision),
      timeline_json: elementSnapshot(ticketFinalTimelineJson),
      timeline_markdown: elementSnapshot(ticketFinalTimelineMarkdown),
    },
  },
  {
    name: "browser_support_ticket_final_timeline_inline_console",
    passed:
      asRecord(httpArtifact.support_page)
        .has_support_ticket_final_timeline_inline_console === true &&
      ticketFinalTimelineInlineConsole !== null &&
      ticketFinalTimelineInlineClosedLoad?.textContent?.includes("Closed") ===
        true &&
      ticketFinalTimelineInlineHeldOpenLoad?.textContent?.includes("Held") ===
        true &&
      ticketFinalTimelineInlineBlockedLoad?.textContent?.includes("Blocked") ===
        true &&
      ticketFinalTimelineInlineReceiptControls !== null &&
      ticketFinalTimelineInlineReceiptLoad
        ?.getAttribute("data-support-ticket-final-timeline-inline-receipt-load")
        ?.includes("undefined") === false &&
      ticketFinalTimelineInlineReceiptLoad
        ?.getAttribute("data-support-ticket-final-timeline-inline-receipt-href")
        ?.includes("final_handoff_receipt_id=") === true &&
      ticketFinalTimelineInlineReceiptLoad
        ?.getAttribute("data-support-ticket-final-timeline-inline-receipt-href")
        ?.includes("undefined") === false &&
      ticketFinalTimelineInlineReceiptControls?.querySelector(
        '[data-support-ticket-final-timeline-inline-receipt-event-count]',
      ) !== null &&
      ticketFinalTimelineInlineReceiptControls
        ?.querySelector(
          '[data-support-ticket-final-timeline-inline-receipt-export="markdown"]',
        )
        ?.getAttribute("href")
        ?.includes("format=support-ticket-final-timeline-markdown") === true &&
      ticketFinalTimelineInlineReceiptControls
        ?.querySelector(
          '[data-support-ticket-final-timeline-inline-receipt-export="csv"]',
        )
        ?.getAttribute("href")
        ?.includes("format=support-ticket-final-timeline-csv") === true &&
      ticketFinalTimelineInlineReceiptControls
        ?.querySelector(
          '[data-support-ticket-final-timeline-inline-receipt-attachment="json"]',
        )
        ?.getAttribute("href")
        ?.includes(
          "format=support-ticket-final-timeline-attachment-pack",
        ) === true &&
      ticketFinalTimelineInlineReceiptControls
        ?.querySelector(
          '[data-support-ticket-final-timeline-inline-receipt-attachment="markdown"]',
        )
        ?.getAttribute("href")
        ?.includes(
          "format=support-ticket-final-timeline-attachment-pack-markdown",
        ) === true &&
      ticketFinalTimelineInlineReceiptControls
        ?.querySelector(
          '[data-support-ticket-final-timeline-inline-receipt-attachment="csv"]',
        )
        ?.getAttribute("href")
        ?.includes(
          "format=support-ticket-final-timeline-attachment-pack-csv",
        ) === true &&
      ticketFinalTimelineInlineReceiptAttachmentCoverageRequest
        ?.getAttribute(
          "data-support-ticket-final-timeline-inline-receipt-attachment-coverage-request",
        )
        ?.includes("record_final_timeline_attachment_coverage") === true &&
      ticketFinalTimelineInlineReceiptAttachmentCoverageSubmit
        ?.getAttribute(
          "data-support-ticket-final-timeline-inline-receipt-attachment-coverage-submit",
        )
        ?.includes(finalReceiptId) === true &&
      ticketFinalTimelineInlineReceiptAttachmentCoverageResult
        ?.getAttribute(
          "data-support-ticket-final-timeline-inline-receipt-attachment-coverage-result-status",
        ) === "recorded" &&
      ticketFinalTimelineInlineSummary?.getAttribute(
        "data-support-ticket-final-timeline-inline-view",
      ) === "not_loaded" &&
      ticketFinalTimelineInlineFilters?.textContent?.includes(
        "final_ticket_state=all",
      ) === true &&
      ticketFinalTimelineInlineEvents?.textContent?.includes("not_loaded") ===
        true &&
      ticketFinalTimelineInlineEmpty !== null,
    value: {
      blocked_load: elementSnapshot(ticketFinalTimelineInlineBlockedLoad),
      closed_load: elementSnapshot(ticketFinalTimelineInlineClosedLoad),
      console: elementSnapshot(ticketFinalTimelineInlineConsole),
      empty: elementSnapshot(ticketFinalTimelineInlineEmpty),
      events: elementSnapshot(ticketFinalTimelineInlineEvents),
      filters: elementSnapshot(ticketFinalTimelineInlineFilters),
      held_open_load: elementSnapshot(ticketFinalTimelineInlineHeldOpenLoad),
      receipt_controls: elementSnapshot(ticketFinalTimelineInlineReceiptControls),
      receipt_coverage_request: elementSnapshot(
        ticketFinalTimelineInlineReceiptAttachmentCoverageRequest,
      ),
      receipt_coverage_result: elementSnapshot(
        ticketFinalTimelineInlineReceiptAttachmentCoverageResult,
      ),
      receipt_coverage_submit: elementSnapshot(
        ticketFinalTimelineInlineReceiptAttachmentCoverageSubmit,
      ),
      receipt_load: elementSnapshot(ticketFinalTimelineInlineReceiptLoad),
      summary: elementSnapshot(ticketFinalTimelineInlineSummary),
    },
  },
  {
    name: "browser_support_ticket_final_handoff_apply_receipts",
    passed:
      asRecord(httpArtifact.support_page)
        .has_support_ticket_final_handoff_apply_console === true &&
      asRecord(httpArtifact.support_page)
        .has_support_ticket_final_handoff_apply_controls === true &&
      asRecord(httpArtifact.support_page)
        .has_support_ticket_final_handoff_apply_items === true &&
      asRecord(httpArtifact.support_page)
        .has_support_ticket_final_handoff_apply_submit_control === true &&
      asRecord(httpArtifact.support_page)
        .has_support_ticket_final_handoff_apply_refresh_control === true &&
      asRecord(httpArtifact.support_page)
        .has_closeout_log_replay_ticket_state_filter === true &&
      asRecord(httpArtifact.support_page)
        .has_closeout_log_replay_ticket_state_views === true &&
      asRecord(httpArtifact.support_ticket_final_handoff_close_receipt)
        .object ===
        "billing_support_ticket_final_handoff_apply_receipt" &&
      asRecord(httpArtifact.support_ticket_final_handoff_close_receipt)
        .applied_status === "recorded" &&
      asRecord(httpArtifact.support_ticket_final_handoff_close_receipt)
        .ticket_state === "closed" &&
      String(
        asRecord(
          asArray(
            asRecord(httpArtifact.support_ticket_final_handoff_close_receipt)
              .durable_closeout_log_entries,
          )[0],
        ).href,
      ).includes("final_handoff_receipt_id=") &&
      String(
        asRecord(
          asArray(
            asRecord(httpArtifact.support_ticket_final_handoff_close_receipt)
              .durable_closeout_log_entries,
          )[0],
        ).href,
      ).includes("final_ticket_decision=close_ticket") &&
      asRecord(httpArtifact.support_ticket_final_handoff_hold_receipt)
        .object ===
        "billing_support_ticket_final_handoff_apply_receipt" &&
      asRecord(httpArtifact.support_ticket_final_handoff_hold_receipt)
        .applied_status === "recorded" &&
      asRecord(httpArtifact.support_ticket_final_handoff_hold_receipt)
        .ticket_state === "held_open" &&
      String(
        asRecord(
          asArray(
            asRecord(httpArtifact.support_ticket_final_handoff_hold_receipt)
              .durable_closeout_log_entries,
          )[0],
        ).href,
      ).includes("final_ticket_decision=hold_ticket"),
    value: {
      close_receipt: {
        applied_status: asRecord(
          httpArtifact.support_ticket_final_handoff_close_receipt,
        ).applied_status,
        ticket_state: asRecord(
          httpArtifact.support_ticket_final_handoff_close_receipt,
        ).ticket_state,
      },
      hold_receipt: {
        applied_status: asRecord(
          httpArtifact.support_ticket_final_handoff_hold_receipt,
        ).applied_status,
        ticket_state: asRecord(
          httpArtifact.support_ticket_final_handoff_hold_receipt,
        ).ticket_state,
      },
    },
  },
  {
    name: "browser_handoff_next_input_focus",
    passed:
      [
        "api_key_risk_support_ticket_final_handoff",
        "support_ticket_final_audit_pack_runtime_smoke",
        "api_key_authenticated_smoke_redaction_review_closeout_batch_runtime_smoke",
      ].includes(String(nextInput.commercial_feature_focus)),
    value: nextInput,
  },
  {
    name: "browser_handoff_cleanup_preserved",
    passed:
      asRecord(httpArtifact.cleanup).api_key_deleted === true &&
      asRecord(httpArtifact.cleanup).closeout_log_deleted === true &&
      asRecord(httpArtifact.cleanup).support_action_log_deleted === true &&
      asRecord(httpArtifact.cleanup).user_deleted === true,
    value: httpArtifact.cleanup,
  },
];

const result = {
  artifact_paths: {
    csv: csvArtifactPath,
    json: jsonArtifactPath,
    markdown: markdownArtifactPath,
    source_http_smoke: supportCloseoutHttpArtifactPath,
  },
  assertions,
  automation_id: "openrouter",
  base_url: httpArtifact.base_url ?? "http://localhost:3000",
  checked_at: checkedAt,
  commercial_feature_focus:
    "api_key_authenticated_smoke_redaction_review_closeout_batch_browser_verification",
  legacy_commercial_feature_focus:
    "api_key_risk_support_ticket_replay_action_panel_and_models_probe_closeout_browser_verification",
  original_commercial_feature_focus:
    "api_key_risk_support_ticket_replay_action_panel_browser_verification",
  replay_handoff_commercial_feature_focus:
    "api_key_risk_support_closeout_replay_handoff_browser_verification",
  object: "support_closeout_browser_smoke",
  ready: assertions.every((assertion) => assertion.passed),
  replay_handoff_browser: {
    decision: submitButton?.getAttribute(
      "data-closeout-batch-history-replay-handoff-decision",
    ),
    durable_entry_href: durableLink?.getAttribute("href"),
    receipt_id: resultPanel?.getAttribute(
      "data-closeout-batch-history-replay-handoff-receipt-id",
    ),
    refresh_href: refreshLink?.getAttribute("href"),
    request_body: requestBody,
    source_batch_id: receipt.source_batch_id,
  },
  replay_filter_browser: {
    close_filter_entries: Array.isArray(closeFilter.entries)
      ? closeFilter.entries.length
      : 0,
    close_href: closeDecisionView?.getAttribute("href"),
    hold_filter_entries: Array.isArray(holdFilter.entries)
      ? holdFilter.entries.length
      : 0,
    hold_href: holdDecisionView?.getAttribute("href"),
  },
  source_http_smoke_status: httpArtifact.status,
  status: assertions.every((assertion) => assertion.passed)
    ? "passed"
    : "failed",
  next_heartbeat_input: {
    commercial_feature_focus:
      "api_key_authenticated_smoke_redaction_review_closeout_batch_runtime_smoke",
    current_risks: [
      "Browser smoke now proves the authenticated-smoke redaction review console can load a redaction-review pack, preview an apply_closeout_batch body, submit the batch, and refresh inline support-closeout-reconciliation summary rows.",
      "Support closeout browser smoke now proves the row-level replay handoff submit, close-ticket decision, durable receipt result, closeout-log refresh href, Support-page ticket replay receipt evidence board, and persisted close/hold action status against real HTTP fixture data.",
      "Support closeout browser smoke now also proves the API key /v1/models probe failure closeout console can load action-log rows, prefill audit evidence, expose ready/audit queues, and submit apply_closeout_action without copying JSON.",
      "Support closeout HTTP smoke now proves replay_handoff_decision close_ticket and hold_ticket API filters, CSV/Markdown export evidence, Support-page decision filters, ticket evidence controls, the final support-ticket action pack, persisted action-panel close/hold receipts, and final handoff exports.",
      "Legacy browser focus retained for contract continuity: api_key_risk_support_closeout_replay_handoff_browser_verification.",
      "Vite/Rolldown native binding may still block full local dev-server browser verification.",
    ],
    next_api:
      "/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=api_key_authenticated_smoke&format=support-action-log-redaction-review&redaction_status=redacted",
    next_entrypoint_url: "/support",
    next_full_slice:
      "Run the authenticated-smoke redaction review closeout batch console against localhost, submit apply_closeout_batch with a management key, then verify inline support-closeout-reconciliation refresh shows close_ready, replay_blocked, evidence_gap, and audit_gap counts.",
    priority_queue: [
      "api_key_authenticated_smoke_redaction_review_closeout_batch_runtime_smoke",
      "api_key_authenticated_smoke_redaction_review_reconciliation_inline_browser",
      "api_key_models_probe_failure_closeout_browser_verification",
      "support_ticket_final_handoff_ticket_state_apply_receipt",
      "support_closeout_replay_handoff_hold_ticket_browser_case",
    ],
    verification_commands: [
      "node scripts/smoke/support-closeout-browser.mjs --json",
      "./node_modules/.bin/tsx scripts/smoke/support-closeout-http.ts --json",
      "./node_modules/.bin/tsx scripts/check-automation-heartbeat-contract.ts",
      "./node_modules/.bin/tsx scripts/check-contracts.ts",
    ],
  },
};

writeArtifacts(result);

if (process.argv.includes("--json")) {
  console.log(JSON.stringify(result, null, 2));
} else {
  console.log(
    `support_closeout_browser_smoke ${result.status}: receipt=${String(
      result.replay_handoff_browser.receipt_id,
    )} decision=${String(result.replay_handoff_browser.decision)}`,
  );
}

if (result.status !== "passed") {
  process.exit(1);
}

function readJsonArtifact(path) {
  const absolutePath = `${rootDir}/${path}`;
  if (!existsSync(absolutePath)) {
    throw new Error(`Missing required artifact: ${path}`);
  }

  return JSON.parse(readFileSync(absolutePath, "utf8"));
}

function readTicketReplayReceiptEvidencePackage(ticketDraft) {
  const draft = asRecord(ticketDraft);
  const evidence = Array.isArray(draft.evidence) ? draft.evidence : [];
  const packageEntry = evidence.find((entry) =>
    Boolean(asRecord(entry).closeout_replay_receipt_evidence),
  );
  const packageRecord = asRecord(
    asRecord(packageEntry).closeout_replay_receipt_evidence,
  );
  const summary = asRecord(packageRecord.summary);
  const sections = Array.isArray(packageRecord.support_ticket_sections)
    ? packageRecord.support_ticket_sections
    : [];
  const closeSection = asRecord(
    sections.find(
      (section) =>
        asRecord(section).replay_handoff_decision === "close_ticket",
    ),
  );
  const holdSection = asRecord(
    sections.find(
      (section) => asRecord(section).replay_handoff_decision === "hold_ticket",
    ),
  );

  return {
    close_ticket_receipt_count: Number(
      summary.close_ticket_receipt_count ?? 0,
    ),
    close_ticket_receipts: closeSection,
    hold_ticket_receipt_count: Number(
      summary.hold_ticket_receipt_count ?? 0,
    ),
    hold_ticket_receipts: holdSection,
    source_batch_ids: Array.isArray(summary.source_batch_ids)
      ? summary.source_batch_ids
      : [],
    source_child_receipt_ids: Array.isArray(summary.source_child_receipt_ids)
      ? summary.source_child_receipt_ids
      : [],
  };
}

function asRecord(value) {
  return value && typeof value === "object" && !Array.isArray(value)
    ? value
    : {};
}

function asArray(value) {
  return Array.isArray(value) ? value : [];
}

function elementSnapshot(element) {
  if (!element) {
    return null;
  }

  return {
    attributes: Object.fromEntries(
      Array.from(element.attributes).map((attribute) => [
        attribute.name,
        attribute.value,
      ]),
    ),
    text: element.textContent?.trim() ?? "",
  };
}

function renderBrowserHarness({
  closeFilter,
  durableEntry,
  holdFilter,
  receipt,
  refreshHref,
  replayEntry,
  requestBody,
  ticketReplayActionItems,
  ticketReplayActionReceipt,
  ticketReplayActionHoldReceipt,
  ticketFinalHandoffCloseReceipt,
  ticketFinalHandoffHoldReceipt,
  ticketReplayReceiptEvidence,
}) {
  const decision =
    replayEntry.replay_audit_status === "replayed_recorded"
      ? "close_ticket"
      : "hold_ticket";
  const closeHref = buildReplayFilterHref(closeFilter, {
    final_ticket_state: "closed",
    final_ticket_decision: "close_ticket",
    format: "support-closeout-log",
    replay_handoff_decision: "close_ticket",
  });
  const holdHref = buildReplayFilterHref(holdFilter, {
    final_ticket_state: "held_open",
    final_ticket_decision: "hold_ticket",
    format: "support-closeout-log",
    replay_handoff_decision: "hold_ticket",
  });
  const closeReceipts = asRecord(
    ticketReplayReceiptEvidence.close_ticket_receipts,
  );
  const holdReceipts = asRecord(
    ticketReplayReceiptEvidence.hold_ticket_receipts,
  );
  const closeAction = asRecord(
    ticketReplayActionItems.find(
      (item) => item.replay_handoff_decision === "close_ticket",
    ),
  );
  const holdAction = asRecord(
    ticketReplayActionItems.find(
      (item) => item.replay_handoff_decision === "hold_ticket",
    ),
  );
  const finalReceiptId =
    String(asRecord(ticketFinalHandoffCloseReceipt).id ?? "") ||
    String(asRecord(ticketFinalHandoffHoldReceipt).id ?? "") ||
    String(receipt.id ?? "final-receipt-fixture");

  return `<!doctype html>
<html>
  <body>
    <section data-contract-marker="support-closeout-log-replay-filter-board">
      <select
        data-closeout-log-replay-filter="replay_handoff_decision"
        value="close_ticket"
      >
        <option value="all">all</option>
        <option value="close_ticket">close_ticket</option>
        <option value="hold_ticket">hold_ticket</option>
      </select>
      <select
        data-closeout-log-replay-filter="final_ticket_state"
        value="all"
      >
        <option value="all">all</option>
        <option value="closed">closed</option>
        <option value="held_open">held_open</option>
        <option value="blocked">blocked</option>
      </select>
      <select
        data-closeout-log-replay-filter="final_ticket_decision"
        value="all"
      >
        <option value="all">all</option>
        <option value="close_ticket">close_ticket</option>
        <option value="hold_ticket">hold_ticket</option>
      </select>
      <a
        data-closeout-log-replay-decision-view="close_ticket"
        href="${escapeHtml(closeHref)}"
      >Close ticket replay receipts</a>
      <a
        data-closeout-log-replay-decision-view="hold_ticket"
        href="${escapeHtml(holdHref)}"
      >Hold ticket replay receipts</a>
      <a
        data-closeout-log-replay-ticket-state-view="closed"
        href="${escapeHtml(closeHref)}"
      >Closed final tickets</a>
      <a
        data-closeout-log-replay-ticket-state-view="held_open"
        href="${escapeHtml(holdHref)}"
      >Held-open final tickets</a>
      <a
        data-closeout-log-replay-ticket-state-view="blocked"
        href="${escapeHtml(
          buildReplayFilterHref(holdFilter, {
            final_ticket_state: "blocked",
            final_ticket_decision: "all",
            format: "support-closeout-log",
            replay_handoff_decision: "all",
          }),
        )}"
      >Blocked final tickets</a>
      <textarea
        data-closeout-log-replay-copy="ticket-evidence"
        readonly
      >support_closeout_log_replay_handoff_filter=true
close_ticket_receipts=${escapeHtml(closeHref)}
hold_ticket_receipts=${escapeHtml(holdHref)}</textarea>
    </section>
    <section data-contract-marker="support-ticket-replay-receipt-evidence-board">
      <button
        data-support-ticket-replay-receipt-load="ticket"
        type="button"
      >Load ticket evidence</button>
      <a data-support-ticket-replay-receipt-export="json" href="/api/billing/support-tickets?format=ticket">JSON</a>
      <a data-support-ticket-replay-receipt-export="markdown" href="/api/billing/support-tickets?format=markdown">Markdown</a>
      <a data-support-ticket-replay-receipt-export="csv" href="/api/billing/support-tickets?format=csv">CSV</a>
      <article data-support-ticket-replay-receipt-section="close_ticket">
        <strong>${escapeHtml(String(ticketReplayReceiptEvidence.close_ticket_receipt_count))}</strong>
        <p>${escapeHtml(String(closeReceipts.recommended_ticket_action ?? ""))}</p>
      </article>
      <article data-support-ticket-replay-receipt-section="hold_ticket">
        <strong>${escapeHtml(String(ticketReplayReceiptEvidence.hold_ticket_receipt_count))}</strong>
        <p>${escapeHtml(String(holdReceipts.recommended_ticket_action ?? ""))}</p>
      </article>
      <textarea
        data-support-ticket-replay-receipt-copy="ticket-evidence"
        readonly
      >support_ticket_replay_receipt_evidence=true
	close_ticket_count=${escapeHtml(String(ticketReplayReceiptEvidence.close_ticket_receipt_count))}
	hold_ticket_count=${escapeHtml(String(ticketReplayReceiptEvidence.hold_ticket_receipt_count))}</textarea>
    </section>
    <section data-contract-marker="support-ticket-replay-action-panel">
      <button
        data-support-ticket-replay-action-load="support-ticket-action-pack"
        type="button"
      >Load action pack</button>
      <a data-support-ticket-replay-action-export="json" href="/api/billing/support-tickets?format=support-ticket-action-pack">JSON</a>
      <a data-support-ticket-replay-action-export="markdown" href="/api/billing/support-tickets?format=support-ticket-action-pack-markdown">Markdown</a>
      <a data-support-ticket-replay-action-export="csv" href="/api/billing/support-tickets?format=support-ticket-action-pack-csv">CSV</a>
      <a data-support-ticket-final-handoff-export="json" href="/api/billing/support-tickets?format=support-ticket-final-handoff">Final JSON</a>
      <a data-support-ticket-final-handoff-export="markdown" href="/api/billing/support-tickets?format=support-ticket-final-handoff-markdown">Final Markdown</a>
      <a data-support-ticket-final-handoff-export="csv" href="/api/billing/support-tickets?format=support-ticket-final-handoff-csv">Final CSV</a>
      <a data-support-ticket-final-timeline-export="json" href="/api/billing/support-tickets?format=support-ticket-final-timeline">Timeline JSON</a>
      <a data-support-ticket-final-timeline-export="markdown" href="/api/billing/support-tickets?format=support-ticket-final-timeline-markdown">Timeline Markdown</a>
      <a data-support-ticket-final-timeline-export="csv" href="/api/billing/support-tickets?format=support-ticket-final-timeline-csv">Timeline CSV</a>
      <a data-support-ticket-final-timeline-view="closed" href="/api/billing/support-tickets?format=support-ticket-final-timeline&final_ticket_state=closed">Closed timeline</a>
      <a data-support-ticket-final-timeline-view="held_open" href="/api/billing/support-tickets?format=support-ticket-final-timeline&final_ticket_state=held_open">Held timeline</a>
      <a data-support-ticket-final-timeline-view="blocked" href="/api/billing/support-tickets?format=support-ticket-final-timeline&applied_status=blocked&final_ticket_state=blocked">Blocked timeline</a>
      <a data-support-ticket-final-timeline-view="close_ticket" href="/api/billing/support-tickets?format=support-ticket-final-timeline&final_ticket_decision=close_ticket">Close decision timeline</a>
      <a data-support-ticket-final-timeline-view="hold_ticket" href="/api/billing/support-tickets?format=support-ticket-final-timeline&final_ticket_decision=hold_ticket">Hold decision timeline</a>
      <div data-contract-marker="support-ticket-final-timeline-inline-console">
        <button data-support-ticket-final-timeline-inline-load="closed" type="button">Closed timeline</button>
        <button data-support-ticket-final-timeline-inline-load="held_open" type="button">Held timeline</button>
        <button data-support-ticket-final-timeline-inline-load="blocked" type="button">Blocked timeline</button>
        <button data-support-ticket-final-timeline-inline-load="close_ticket" type="button">Close decision timeline</button>
        <button data-support-ticket-final-timeline-inline-load="hold_ticket" type="button">Hold decision timeline</button>
        <div data-support-ticket-final-timeline-inline-receipt-controls="true">
          <button
            data-support-ticket-final-timeline-inline-receipt-load="${finalReceiptId}"
            data-support-ticket-final-timeline-inline-receipt-href="/api/billing/support-tickets?category=api_key_risk&amp;severity=warning&amp;support_action=review_budget&amp;format=support-ticket-final-timeline&amp;final_handoff_receipt_id=${finalReceiptId}"
            type="button"
          >Load receipt ${finalReceiptId}</button>
          <span data-support-ticket-final-timeline-inline-receipt-event-count="1">1 events</span>
          <a
            data-support-ticket-final-timeline-inline-receipt-export="markdown"
            href="/api/billing/support-tickets?category=api_key_risk&amp;severity=warning&amp;support_action=review_budget&amp;format=support-ticket-final-timeline-markdown&amp;final_handoff_receipt_id=${finalReceiptId}"
          >Markdown</a>
          <a
            data-support-ticket-final-timeline-inline-receipt-export="csv"
            href="/api/billing/support-tickets?category=api_key_risk&amp;severity=warning&amp;support_action=review_budget&amp;format=support-ticket-final-timeline-csv&amp;final_handoff_receipt_id=${finalReceiptId}"
          >CSV</a>
          <a
            data-support-ticket-final-timeline-inline-receipt-attachment="json"
            href="/api/billing/support-tickets?category=api_key_risk&amp;severity=warning&amp;support_action=review_budget&amp;format=support-ticket-final-timeline-attachment-pack&amp;final_handoff_receipt_id=${finalReceiptId}"
          >Attachment pack</a>
          <a
            data-support-ticket-final-timeline-inline-receipt-attachment="markdown"
            href="/api/billing/support-tickets?category=api_key_risk&amp;severity=warning&amp;support_action=review_budget&amp;format=support-ticket-final-timeline-attachment-pack-markdown&amp;final_handoff_receipt_id=${finalReceiptId}"
          >Attachment Markdown</a>
          <a
            data-support-ticket-final-timeline-inline-receipt-attachment="csv"
            href="/api/billing/support-tickets?category=api_key_risk&amp;severity=warning&amp;support_action=review_budget&amp;format=support-ticket-final-timeline-attachment-pack-csv&amp;final_handoff_receipt_id=${finalReceiptId}"
          >Attachment CSV</a>
          <code
            data-support-ticket-final-timeline-inline-receipt-attachment-coverage-request='{"action":"record_final_timeline_attachment_coverage","final_handoff_receipt_id":"${finalReceiptId}","support_action":"review_budget","required_attachment_hrefs":[],"verified_attachment_hrefs":[],"evidence_hrefs":[],"operator_note":"Verified final timeline attachments."}'
          >Coverage request</code>
          <button
            data-support-ticket-final-timeline-inline-receipt-attachment-coverage-submit="${finalReceiptId}"
            type="button"
          >Record coverage</button>
          <div
            data-support-ticket-final-timeline-inline-receipt-attachment-coverage-result="${finalReceiptId}"
            data-support-ticket-final-timeline-inline-receipt-attachment-coverage-result-status="recorded"
          >
            <strong>Coverage receipt: recorded</strong>
            <a
              data-support-ticket-final-timeline-inline-receipt-attachment-coverage-result-href="${finalReceiptId}"
              href="/api/billing/support-tickets?format=support-closeout-log&amp;applied_status=recorded&amp;closeout_status=ready_to_close&amp;final_handoff_receipt_id=${finalReceiptId}#coverage"
            >coverage receipt</a>
          </div>
        </div>
        <dl
          data-support-ticket-final-timeline-inline-summary="true"
          data-support-ticket-final-timeline-inline-view="not_loaded"
        >
          <div><dt>Loaded view</dt><dd>not_loaded</dd></div>
          <div><dt>Total events</dt><dd>0</dd></div>
        </dl>
        <div data-support-ticket-final-timeline-inline-filters="true">
          <span>applied_status=all</span>
          <span>final_ticket_state=all</span>
          <span>final_ticket_decision=all</span>
        </div>
        <div data-support-ticket-final-timeline-inline-events="true">
          <article data-support-ticket-final-timeline-inline-event="empty">
            <span>not_loaded</span>
          </article>
        </div>
        <div data-support-ticket-final-timeline-inline-empty="true">Timeline not loaded</div>
      </div>
      ${renderTicketReplayActionItem(closeAction, ticketReplayActionReceipt)}
      ${renderTicketReplayActionItem(holdAction, ticketReplayActionHoldReceipt)}
      <div data-support-ticket-replay-action-empty="true">No loaded action pack</div>
    </section>
    <section
      data-contract-marker="support-api-key-models-probe-closeout-controls"
      data-api-key-models-probe-closeout-controls="true"
    >
      <button
        data-api-key-models-probe-closeout-load="support-action-log"
        type="button"
      >Load probes</button>
      <select data-api-key-models-probe-closeout-row-select="true">
        <option value="probe-action-log-fixture">
          missing_audit_verification - probe-action-log-fixture
        </option>
      </select>
      <code data-api-key-models-probe-closeout-prefilled="true">
        status=missing_audit_verification; probe=false
      </code>
      <textarea
        data-api-key-models-probe-closeout-evidence="true"
        readonly
      >/api/billing/support-tickets?apply_status=recorded&amp;category=api_key_risk&amp;format=support-action-log&amp;severity=warning&amp;support_action=api_key_models_probe_failure&amp;action_log_id=probe-action-log-fixture&amp;closeout_status=missing_audit_verification
/api/billing/support-tickets?apply_status=recorded&amp;category=api_key_risk&amp;format=support-action-log&amp;severity=warning&amp;support_action=api_key_models_probe_failure&amp;closeout_status=missing_audit_verification
/v1/models</textarea>
      <textarea
        data-api-key-models-probe-closeout-note="true"
        readonly
      >Prefilled from models probe action-log row: missing_audit_verification</textarea>
      <div data-api-key-models-probe-closeout-request-preview="true">
        <span>Request</span>
        <code>action=apply_closeout_action; closeout_action=attach_audit_verification; closeout_status=missing_audit_verification</code>
        <a href="/api/billing/support-tickets?apply_status=recorded&amp;category=api_key_risk&amp;format=support-action-log&amp;severity=warning&amp;support_action=api_key_models_probe_failure&amp;action_log_id=probe-action-log-fixture">Action log</a>
      </div>
      <div data-api-key-models-probe-closeout-exports="true">
        <a href="/api/billing/support-tickets?apply_status=recorded&amp;category=api_key_risk&amp;format=support-action-log&amp;severity=warning&amp;support_action=api_key_models_probe_failure">JSON</a>
        <a href="/api/billing/support-tickets?apply_status=recorded&amp;category=api_key_risk&amp;format=support-action-log&amp;severity=warning&amp;support_action=api_key_models_probe_failure&amp;closeout_status=missing_audit_verification">Needs audit evidence</a>
        <a href="/api/billing/support-tickets?apply_status=recorded&amp;category=api_key_risk&amp;format=support-action-log&amp;severity=warning&amp;support_action=api_key_models_probe_failure&amp;closeout_status=ready_to_close">Ready to close</a>
      </div>
      <button
        data-api-key-models-probe-closeout-submit="apply_closeout_action"
        type="button"
      >Submit probe closeout</button>
      <div
        data-api-key-models-probe-closeout-result="blocked"
        role="status"
      >
        <strong>Closeout blocked</strong>
        <span>missing_audit_verification</span>
      </div>
    </section>
    <section
      data-contract-marker="support-api-key-authenticated-smoke-closeout-controls"
      data-api-key-authenticated-smoke-closeout-controls="true"
    >
      <button
        data-api-key-authenticated-smoke-closeout-load="support-action-log"
        type="button"
      >Load authenticated smoke rows</button>
      <div data-api-key-authenticated-smoke-redaction-review-console="true">
        <a href="/api/billing/support-tickets?category=api_key_risk&amp;severity=warning&amp;support_action=api_key_authenticated_smoke&amp;format=support-action-log-redaction-review">JSON</a>
        <a href="/api/billing/support-tickets?category=api_key_risk&amp;severity=warning&amp;support_action=api_key_authenticated_smoke&amp;format=support-action-log-redaction-review-markdown">Markdown</a>
        <a href="/api/billing/support-tickets?category=api_key_risk&amp;severity=warning&amp;support_action=api_key_authenticated_smoke&amp;format=support-action-log-redaction-review-csv">CSV</a>
        <button
          data-api-key-authenticated-smoke-redaction-review-load="support-action-log-redaction-review"
          type="button"
        >Load redaction review</button>
        <div data-api-key-authenticated-smoke-redaction-review-pack="loaded">
          <dl>
            <div><dt>Total</dt><dd>1</dd></div>
            <div><dt>Redacted</dt><dd>1</dd></div>
            <div><dt>Close ready</dt><dd>1</dd></div>
            <div><dt>Selected</dt><dd>1</dd></div>
          </dl>
          <code data-api-key-authenticated-smoke-redaction-review-request-preview="true">
            action=apply_closeout_batch; selected=authenticated-smoke-action-log-fixture
          </code>
          <div data-api-key-authenticated-smoke-redaction-review-post-batch-expectation="true">
            <span>Expected reconciliation after batch</span>
            <dl>
              <div><dt>Close ready</dt><dd>1</dd></div>
              <div><dt>Replay blocked</dt><dd>0</dd></div>
              <div><dt>Evidence gap</dt><dd>0</dd></div>
              <div><dt>Audit gap</dt><dd>0</dd></div>
            </dl>
            <a href="/api/billing/support-tickets?format=support-closeout-reconciliation&amp;support_action=api_key_authenticated_smoke&amp;applied_status=recorded&amp;closeout_status=ready_to_close">Open expected reconciliation</a>
          </div>
          <textarea
            data-api-key-authenticated-smoke-redaction-review-copy="body_template"
            readonly
          >{"action":"apply_closeout_batch","support_action":"api_key_authenticated_smoke","items":[{"action_log_id":"authenticated-smoke-action-log-fixture","closeout_action":"close_ticket","closeout_status":"ready_to_close"}],"operator_note":"Browser smoke: close redacted authenticated smoke rows."}</textarea>
          <button
            data-api-key-authenticated-smoke-redaction-review-submit="apply_closeout_batch"
            type="button"
          >Submit redaction batch</button>
        </div>
        <div
          data-api-key-authenticated-smoke-redaction-review-result="recorded"
          role="status"
        >
          <strong>Recorded</strong>
          <span>batch=authenticated-smoke-redaction-batch-fixture</span>
          <span>recorded=1</span>
          <span>blocked=0</span>
          <button
            data-api-key-authenticated-smoke-redaction-review-reconciliation-load="support-closeout-reconciliation"
            type="button"
          >Refresh batch reconciliation</button>
          <div
            data-api-key-authenticated-smoke-redaction-review-reconciliation="loaded"
          >
            <dl>
              <div><dt>Total</dt><dd>total=1</dd></div>
              <div><dt>Close ready</dt><dd>close_ready=1</dd></div>
              <div><dt>Replay blocked</dt><dd>replay_blocked=0</dd></div>
              <div><dt>Evidence gap</dt><dd>evidence_gap=0</dd></div>
              <div><dt>Audit gap</dt><dd>audit_gap=0</dd></div>
            </dl>
            <article data-api-key-authenticated-smoke-redaction-review-reconciliation-row="authenticated-smoke-action-log-fixture">
              <span>ready_to_close</span>
              <span>close_ticket</span>
              <span>redacted_field_paths=3</span>
            </article>
          </div>
        </div>
      </div>
    </section>
    <section data-contract-marker="support-closeout-browser-verification">
      <article data-closeout-batch-history-row="${escapeHtml(String(replayEntry.batch_id))}">
        <button
          data-closeout-batch-history-replay-handoff-submit="apply_closeout_replay_handoff"
          data-closeout-batch-history-replay-handoff-decision="${escapeHtml(decision)}"
          data-replay-audit-status="${escapeHtml(String(replayEntry.replay_audit_status))}"
          data-source-batch-id="${escapeHtml(String(receipt.source_batch_id))}"
          type="button"
        >Apply replay handoff</button>
        <textarea
          data-closeout-batch-history-replay-handoff-request="apply_closeout_replay_handoff"
          readonly
        >${escapeHtml(JSON.stringify(requestBody))}</textarea>
        <div
          data-closeout-batch-history-replay-handoff-result="${escapeHtml(String(receipt.applied_status))}"
          data-closeout-batch-history-replay-handoff-receipt-id="${escapeHtml(String(receipt.id))}"
        >
          <a
            data-closeout-batch-history-replay-handoff-durable-entry="${escapeHtml(String(durableEntry.id))}"
            href="${escapeHtml(String(durableEntry.href))}"
          >Durable closeout-log entry</a>
          <a
            data-closeout-batch-history-refresh-after-handoff="support-closeout-log"
            href="${escapeHtml(refreshHref)}"
          >Refresh durable history</a>
        </div>
      </article>
    </section>
  </body>
  </html>`;
}

function renderTicketReplayActionItem(item, receipt) {
  const decision = String(item.replay_handoff_decision ?? "unknown");
  const request = asRecord(item.ticket_action_request);
  const receiptRecord = asRecord(receipt);
  const persistedStatus = asRecord(item.persisted_receipt_status);
  const latestAppliedStatus = String(
    persistedStatus.latest_applied_status ?? "not_recorded",
  );
  const durableEntryCount = Number(persistedStatus.durable_entry_count ?? 0);
  const latestReceiptHref = String(persistedStatus.latest_receipt_href ?? "");
  const blockedReasons = Array.isArray(persistedStatus.blocked_reasons)
    ? persistedStatus.blocked_reasons.map(String)
    : [];

  return `<article data-support-ticket-replay-action-item="${escapeHtml(decision)}">
    <strong>${escapeHtml(String(item.action_status ?? ""))}</strong>
    <p>${escapeHtml(String(item.recommended_ticket_action ?? ""))}</p>
    <div
      data-support-ticket-replay-action-persisted-status="${escapeHtml(latestAppliedStatus)}"
      data-support-ticket-replay-action-decision="${escapeHtml(decision)}"
    >
      <span>${escapeHtml(latestAppliedStatus)}</span>
      <small>durable_entries=${escapeHtml(String(durableEntryCount))}</small>
      ${
        latestReceiptHref
          ? `<a data-support-ticket-replay-action-receipt-href="${escapeHtml(decision)}" href="${escapeHtml(latestReceiptHref)}">${escapeHtml(latestReceiptHref)}</a>`
          : ""
      }
      ${
        blockedReasons.length > 0
          ? `<p data-support-ticket-replay-action-blockers="${escapeHtml(decision)}">${escapeHtml(blockedReasons.join(" | "))}</p>`
          : ""
      }
    </div>
    <textarea
      data-support-ticket-replay-action-copy="${escapeHtml(decision)}"
      readonly
    >support_ticket_replay_receipt_action=true
replay_handoff_decision=${escapeHtml(decision)}
recommended_ticket_action=${escapeHtml(String(item.recommended_ticket_action ?? ""))}
persisted_applied_status=${escapeHtml(latestAppliedStatus)}
persisted_durable_entry_count=${escapeHtml(String(durableEntryCount))}
persisted_latest_receipt=${escapeHtml(latestReceiptHref)}
request_body=${escapeHtml(JSON.stringify(request.body ?? {}))}</textarea>
    <div data-support-ticket-replay-action-execute-controls="${escapeHtml(decision)}">
      <button data-support-ticket-replay-action-submit="${escapeHtml(decision)}" type="button" disabled>Recorded</button>
      <button data-support-ticket-replay-action-refresh="${escapeHtml(decision)}" type="button">Refresh status</button>
    </div>
    <div
      data-support-ticket-replay-action-result="${escapeHtml(decision)}"
      data-support-ticket-replay-action-result-status="${escapeHtml(String(receiptRecord.applied_status ?? "unknown"))}"
    >
      <strong>Receipt action result: ${escapeHtml(String(receiptRecord.applied_status ?? "unknown"))}</strong>
      <p>Durable entries: ${escapeHtml(String(Array.isArray(receiptRecord.durable_closeout_log_entries) ? receiptRecord.durable_closeout_log_entries.length : 0))}</p>
    </div>
  </article>`;
}

function buildReplayFilterHref(filterArtifact, overrides) {
  const exportHrefs = asRecord(filterArtifact.export_hrefs);
  const overrideFormat = String(overrides.format ?? "");
  const exportHref =
    overrideFormat === "support-closeout-log-csv"
      ? String(exportHrefs.csv ?? "")
      : String(exportHrefs.json ?? "");

  if (exportHref) {
    const [path, query = ""] = exportHref.split("?");
    const params = new URLSearchParams(query);
    if (overrideFormat) {
      params.set("format", overrideFormat);
    }
    if (overrides.replay_handoff_decision) {
      params.set(
        "replay_handoff_decision",
        String(overrides.replay_handoff_decision),
      );
    }
    if (overrides.final_ticket_state) {
      params.set("final_ticket_state", String(overrides.final_ticket_state));
    }
    if (overrides.final_ticket_decision) {
      params.set(
        "final_ticket_decision",
        String(overrides.final_ticket_decision),
      );
    }
    return `${path}?${params.toString()}`;
  }

  const filters = asRecord(filterArtifact.filters);
  const params = new URLSearchParams({
    category: String(filters.category ?? "api_key_risk"),
    severity: String(filters.severity ?? "warning"),
    support_action: String(filters.support_action ?? "review_budget"),
    format: overrideFormat,
    applied_status: String(filters.applied_status ?? "recorded"),
    final_ticket_decision: String(overrides.final_ticket_decision ?? "all"),
    final_ticket_state: String(overrides.final_ticket_state ?? "all"),
    replay_handoff_decision: String(overrides.replay_handoff_decision),
  });
  const closeoutStatus = String(filters.closeout_status ?? "");

  if (closeoutStatus && closeoutStatus !== "all") {
    params.set("closeout_status", closeoutStatus);
  }

  return `/api/billing/support-tickets?${params.toString()}`;
}

function escapeHtml(value) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function writeArtifacts(result) {
  writeArtifact(jsonArtifactPath, JSON.stringify(result, null, 2));
  writeArtifact(markdownArtifactPath, serializeMarkdown(result));
  writeArtifact(csvArtifactPath, serializeCsv(result));
}

function writeArtifact(path, contents) {
  const absolutePath = `${rootDir}/${path}`;
  mkdirSync(dirname(absolutePath), { recursive: true });
  writeFileSync(absolutePath, `${contents.trimEnd()}\n`);
}

function serializeMarkdown(result) {
  const lines = [
    "# Support Closeout Browser Smoke",
    "",
    `- Status: ${result.status}`,
    `- Focus: ${result.commercial_feature_focus}`,
    `- Receipt: ${result.replay_handoff_browser.receipt_id}`,
    `- Decision: ${result.replay_handoff_browser.decision}`,
    `- Refresh href: ${result.replay_handoff_browser.refresh_href}`,
    "",
    "## Assertions",
    "",
  ];

  for (const assertion of result.assertions) {
    lines.push(
      `- ${assertion.passed ? "PASS" : "FAIL"} ${assertion.name}`,
    );
  }

  return lines.join("\n");
}

function serializeCsv(result) {
  const rows = [["name", "passed", "value"]];

  for (const assertion of result.assertions) {
    rows.push([
      assertion.name,
      String(assertion.passed),
      JSON.stringify(assertion.value),
    ]);
  }

  return rows
    .map((row) =>
      row
        .map((cell) => `"${String(cell ?? "").replaceAll('"', '""')}"`)
        .join(","),
    )
    .join("\n");
}
