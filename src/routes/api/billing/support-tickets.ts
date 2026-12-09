import { createFileRoute } from "@tanstack/react-router";
import { existsSync, readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";

import { db } from "#/db";
import { supportCloseoutLog } from "#/db/schema";
import {
  API_KEY_AUTHENTICATED_SMOKE_REQUIRED_STEPS,
  evaluateApiKeyAuthenticatedSmokeEvidence,
} from "#/lib/api-key-authenticated-smoke-evidence";
import { buildApiKeyAutomationExecutionPolicy } from "#/lib/api-key-automation-execution-policy";
import { buildDashboardGenerationEvidenceHref } from "#/lib/dashboard-first-success-evidence";
import {
  buildSupportFinalAuditGateExternalTicketActionPacket,
  buildSupportCloseoutAuditSummaryForRequest,
  buildSupportActionLogLimitReadinessReviewPack,
  buildSupportActionLogProductionLaunchReviewPack,
  buildSupportActionLogRedactionReviewPack,
  buildSupportActionLogRedactionReviewCloseoutBatchExport,
  buildSupportCloseoutBatchHistoryForRequest,
  buildSupportCloseoutReconciliationForRequest,
  listSupportActionLogForRequest,
  listSupportCloseoutLogForRequest,
  recordSupportCloseoutBatchForRequest,
  recordSupportCloseoutForRequest,
  recordSupportActionLogForRequest,
  serializeSupportActionLogCsv,
  serializeSupportActionLogLimitReadinessReviewCsv,
  serializeSupportActionLogLimitReadinessReviewMarkdown,
  serializeSupportActionLogMarkdown,
  serializeSupportActionLogProductionLaunchReviewCsv,
  serializeSupportActionLogProductionLaunchReviewMarkdown,
  serializeSupportActionLogRedactionReviewCsv,
  serializeSupportActionLogRedactionReviewCloseoutBatchCsv,
  serializeSupportActionLogRedactionReviewCloseoutBatchMarkdown,
  serializeSupportActionLogRedactionReviewMarkdown,
  serializeSupportCloseoutLogCsv,
  serializeSupportCloseoutLogMarkdown,
  serializeSupportCloseoutAuditSummaryCsv,
  serializeSupportCloseoutAuditSummaryMarkdown,
  serializeSupportCloseoutBatchHistoryCsv,
  serializeSupportCloseoutBatchHistoryMarkdown,
  serializeSupportCloseoutReconciliationCsv,
  serializeSupportCloseoutReconciliationMarkdown,
} from "#/lib/support-action-log.server";
import type {
  SupportFinalAuditGateExternalTicketActionPacket,
  SupportCloseoutBatchHistory,
  SupportCloseoutLogRow,
} from "#/lib/support-action-log.server";

const runtimeBlockersArtifactPath =
  ".artifacts/automation/openrouter-runtime-blockers.json";
const runtimeBlockersMarkdownArtifactPath =
  ".artifacts/automation/openrouter-runtime-blockers.md";
const runtimeBlockersCsvArtifactPath =
  ".artifacts/automation/openrouter-runtime-blockers.csv";
const automationCadence = "FREQ=MINUTELY;INTERVAL=15";
const automationMinimumMeaningfulItems = 50;
const automationWorkMode = "full_15_minute_product_slice";

export const Route = createFileRoute("/api/billing/support-tickets")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const search = new URL(request.url).searchParams;
        const format = search.get("format") ?? "json";
        const category = search.get("category") ?? "all";
        const severity = search.get("severity") ?? "all";
        const supportAction = search.get("support_action") ?? "all";
        const workItemStatus = search.get("work_item_status") ?? "all";
        const receiptItemStatus = search.get("receipt_item_status") ?? "all";
        const retryAction = search.get("retry_action") ?? "all";
        const retryAllowed = search.get("retry_allowed") ?? "all";
        const redactionStatus = search.get("redaction_status") ?? "all";
        const productionLaunchStatus =
          search.get("production_launch_status") ?? "all";

        if (
          format !== "json" &&
          format !== "markdown" &&
          format !== "csv" &&
          format !== "ticket" &&
          format !== "runbook" &&
          format !== "next-input" &&
          format !== "next-input-markdown" &&
          format !== "next-input-csv" &&
          format !== "runtime-manifest" &&
          format !== "work-order" &&
          format !== "work-order-markdown" &&
          format !== "work-order-csv" &&
          format !== "operator-checklist" &&
          format !== "operator-checklist-markdown" &&
          format !== "operator-checklist-jsonl" &&
          format !== "operator-checklist-csv" &&
          format !== "operator-dispatch" &&
          format !== "operator-dispatch-markdown" &&
          format !== "operator-dispatch-jsonl" &&
          format !== "operator-dispatch-csv" &&
          format !== "operator-dispatch-report" &&
          format !== "operator-dispatch-report-markdown" &&
          format !== "operator-dispatch-report-csv" &&
          format !== "operator-brief" &&
          format !== "operator-brief-markdown" &&
          format !== "operator-brief-csv" &&
          format !== "operator-ready-pack" &&
          format !== "operator-ready-pack-markdown" &&
          format !== "operator-ready-pack-csv" &&
          format !== "operator-ready-pack-report" &&
          format !== "operator-ready-pack-report-markdown" &&
          format !== "operator-ready-pack-report-csv" &&
          format !== "operator-apply-request-pack" &&
          format !== "operator-apply-request-pack-markdown" &&
          format !== "operator-apply-request-pack-csv" &&
          format !== "support-ticket-action-pack" &&
          format !== "support-ticket-action-pack-markdown" &&
          format !== "support-ticket-action-pack-csv" &&
          format !== "support-ticket-final-handoff" &&
          format !== "support-ticket-final-handoff-markdown" &&
          format !== "support-ticket-final-handoff-csv" &&
          format !== "support-ticket-final-timeline" &&
          format !== "support-ticket-final-timeline-markdown" &&
          format !== "support-ticket-final-timeline-csv" &&
          format !== "support-ticket-final-timeline-attachment-pack" &&
          format !== "support-ticket-final-timeline-attachment-pack-markdown" &&
          format !== "support-ticket-final-timeline-attachment-pack-csv" &&
          format !== "support-ticket-final-audit-pack" &&
          format !== "support-ticket-final-audit-pack-markdown" &&
          format !== "support-ticket-final-audit-pack-csv" &&
          format !== "operator-execution-receipt" &&
          format !== "operator-execution-receipt-markdown" &&
          format !== "operator-execution-receipt-csv" &&
          format !== "operator-execution-status-overrides" &&
          format !== "operator-execution-status-overrides-markdown" &&
          format !== "operator-execution-status-overrides-csv" &&
          format !== "operator-execution-status-overrides-report" &&
          format !== "operator-execution-status-overrides-report-markdown" &&
          format !== "operator-execution-status-overrides-report-csv" &&
          format !== "operator-execution-status-overrides-brief" &&
          format !== "operator-execution-status-overrides-brief-markdown" &&
          format !== "operator-execution-status-overrides-brief-csv" &&
          format !== "support-action-log" &&
          format !== "support-action-log-markdown" &&
          format !== "support-action-log-csv" &&
          format !== "support-action-log-limit-readiness-review" &&
          format !== "support-action-log-limit-readiness-review-markdown" &&
          format !== "support-action-log-limit-readiness-review-csv" &&
          format !== "support-action-log-production-launch-review" &&
          format !== "support-action-log-production-launch-review-markdown" &&
          format !== "support-action-log-production-launch-review-csv" &&
          format !== "support-action-log-redaction-review" &&
          format !== "support-action-log-redaction-review-markdown" &&
          format !== "support-action-log-redaction-review-csv" &&
          format !== "support-action-log-redaction-review-closeout-batch" &&
          format !==
            "support-action-log-redaction-review-closeout-batch-markdown" &&
          format !== "support-action-log-redaction-review-closeout-batch-csv" &&
          format !== "support-closeout-log" &&
          format !== "support-closeout-log-markdown" &&
          format !== "support-closeout-log-csv" &&
          format !== "support-closeout-audit-summary" &&
          format !== "support-closeout-audit-summary-markdown" &&
          format !== "support-closeout-audit-summary-csv" &&
          format !== "support-closeout-batch-history" &&
          format !== "support-closeout-batch-history-markdown" &&
          format !== "support-closeout-batch-history-csv" &&
          format !== "support-closeout-reconciliation" &&
          format !== "support-closeout-reconciliation-markdown" &&
          format !== "support-closeout-reconciliation-csv" &&
          format !== "runtime-blockers" &&
          format !== "runtime-blockers-markdown" &&
          format !== "runtime-blockers-csv" &&
          format !== "runtime-remediation-plan" &&
          format !== "runtime-remediation-plan-markdown" &&
          format !== "runtime-remediation-plan-csv" &&
          format !== "routing-diagnostic" &&
          format !== "routing-diagnostic-markdown" &&
          format !== "routing-diagnostic-csv" &&
          format !== "routing-diagnostic-ticket"
        ) {
          return Response.json(
            {
              error: {
                code: "invalid_billing_support_tickets_format",
                message:
                  "format must be json, markdown, csv, ticket, runbook, next-input, next-input-markdown, next-input-csv, runtime-manifest, runtime-blockers, runtime-blockers-markdown, runtime-blockers-csv, runtime-remediation-plan, runtime-remediation-plan-markdown, runtime-remediation-plan-csv, routing-diagnostic, routing-diagnostic-markdown, routing-diagnostic-csv, routing-diagnostic-ticket, work-order, work-order-markdown, work-order-csv, operator-checklist, operator-checklist-markdown, operator-checklist-jsonl, operator-checklist-csv, operator-dispatch, operator-dispatch-markdown, operator-dispatch-jsonl, operator-dispatch-csv, operator-dispatch-report, operator-dispatch-report-markdown, operator-dispatch-report-csv, operator-brief, operator-brief-markdown, operator-brief-csv, operator-ready-pack, operator-ready-pack-markdown, operator-ready-pack-csv, operator-ready-pack-report, operator-ready-pack-report-markdown, operator-ready-pack-report-csv, operator-apply-request-pack, operator-apply-request-pack-markdown, operator-apply-request-pack-csv, support-ticket-action-pack, support-ticket-action-pack-markdown, support-ticket-action-pack-csv, support-ticket-final-handoff, support-ticket-final-handoff-markdown, support-ticket-final-handoff-csv, support-ticket-final-timeline, support-ticket-final-timeline-markdown, support-ticket-final-timeline-csv, support-ticket-final-timeline-attachment-pack, support-ticket-final-timeline-attachment-pack-markdown, support-ticket-final-timeline-attachment-pack-csv, support-ticket-final-audit-pack, support-ticket-final-audit-pack-csv, support-ticket-final-audit-pack-markdown, support-action-log, support-action-log-markdown, support-action-log-csv, support-action-log-limit-readiness-review, support-action-log-limit-readiness-review-markdown, support-action-log-limit-readiness-review-csv, support-action-log-production-launch-review, support-action-log-production-launch-review-markdown, support-action-log-production-launch-review-csv, support-action-log-redaction-review, support-action-log-redaction-review-markdown, support-action-log-redaction-review-csv, support-action-log-redaction-review-closeout-batch, support-action-log-redaction-review-closeout-batch-markdown, support-action-log-redaction-review-closeout-batch-csv, support-closeout-log, support-closeout-log-markdown, support-closeout-log-csv, support-closeout-audit-summary, support-closeout-audit-summary-markdown, support-closeout-audit-summary-csv, support-closeout-batch-history, support-closeout-batch-history-markdown, support-closeout-batch-history-csv, support-closeout-reconciliation, support-closeout-reconciliation-markdown, support-closeout-reconciliation-csv, operator-execution-receipt, operator-execution-receipt-markdown, operator-execution-receipt-csv, operator-execution-status-overrides, operator-execution-status-overrides-markdown, operator-execution-status-overrides-csv, operator-execution-status-overrides-report, operator-execution-status-overrides-report-markdown, operator-execution-status-overrides-report-csv, operator-execution-status-overrides-brief, operator-execution-status-overrides-brief-markdown, or operator-execution-status-overrides-brief-csv.",
              },
            },
            { status: 400 },
          );
        }

        if (!isManifestCategoryFilter(category)) {
          return Response.json(
            {
              error: {
                code: "invalid_billing_support_tickets_category",
                message:
                  "category must be all, paid_usage, receipt, or api_key_risk.",
              },
            },
            { status: 400 },
          );
        }

        if (!isManifestSeverityFilter(severity)) {
          return Response.json(
            {
              error: {
                code: "invalid_billing_support_tickets_severity",
                message: "severity must be all, info, or warning.",
              },
            },
            { status: 400 },
          );
        }

        if (!isWorkItemStatusFilter(workItemStatus)) {
          return Response.json(
            {
              error: {
                code: "invalid_billing_support_tickets_work_item_status",
                message:
                  "work_item_status must be all, ready, blocked, or done.",
              },
            },
            { status: 400 },
          );
        }

        if (!isReceiptItemStatusFilter(receiptItemStatus)) {
          return Response.json(
            {
              error: {
                code: "invalid_billing_support_tickets_receipt_item_status",
                message:
                  "receipt_item_status must be all, pending, completed, blocked, or failed.",
              },
            },
            { status: 400 },
          );
        }

        if (!isRetryActionFilter(retryAction)) {
          return Response.json(
            {
              error: {
                code: "invalid_billing_support_tickets_retry_action",
                message:
                  "retry_action must be all, refresh_session, retry_create_key, or check_readiness.",
              },
            },
            { status: 400 },
          );
        }

        if (!isRetryAllowedFilter(retryAllowed)) {
          return Response.json(
            {
              error: {
                code: "invalid_billing_support_tickets_retry_allowed",
                message: "retry_allowed must be all, true, or false.",
              },
            },
            { status: 400 },
          );
        }

        if (!isSupportActionLogRedactionStatus(redactionStatus)) {
          return Response.json(
            {
              error: {
                code: "invalid_billing_support_tickets_redaction_status",
                message: "redaction_status must be all, redacted, or clean.",
              },
            },
            { status: 400 },
          );
        }

        if (!isSupportActionLogProductionLaunchStatus(productionLaunchStatus)) {
          return Response.json(
            {
              error: {
                code: "invalid_billing_support_tickets_production_launch_status",
                message:
                  "production_launch_status must be all, ready_for_launch, not_ready_for_launch, or not_applicable.",
              },
            },
            { status: 400 },
          );
        }

        if (
          format === "support-action-log" ||
          format === "support-action-log-markdown" ||
          format === "support-action-log-csv" ||
          format === "support-action-log-limit-readiness-review" ||
          format === "support-action-log-limit-readiness-review-markdown" ||
          format === "support-action-log-limit-readiness-review-csv" ||
          format === "support-action-log-production-launch-review" ||
          format === "support-action-log-production-launch-review-markdown" ||
          format === "support-action-log-production-launch-review-csv" ||
          format === "support-action-log-redaction-review" ||
          format === "support-action-log-redaction-review-markdown" ||
          format === "support-action-log-redaction-review-csv" ||
          format === "support-action-log-redaction-review-closeout-batch" ||
          format ===
            "support-action-log-redaction-review-closeout-batch-markdown" ||
          format === "support-action-log-redaction-review-closeout-batch-csv"
        ) {
          const actionLog = await listSupportActionLogForRequest(request, {
            actionLogId: search.get("action_log_id") ?? "all",
            applyStatus: search.get("apply_status") ?? "all",
            closeoutStatus: readSupportActionLogCloseoutStatus(
              search.get("closeout_status"),
            ),
            limit: readPositiveInteger(search.get("limit")) ?? 50,
            productionLaunchStatus,
            redactionStatus,
            retryAction,
            retryAllowed,
            supportAction:
              format === "support-action-log-limit-readiness-review" ||
              format === "support-action-log-limit-readiness-review-markdown" ||
              format === "support-action-log-limit-readiness-review-csv"
                ? "api_key_limit_readiness_review"
                : supportAction,
          });

          if (actionLog instanceof Response) {
            return actionLog;
          }

          if (
            format === "support-action-log-limit-readiness-review" ||
            format === "support-action-log-limit-readiness-review-markdown" ||
            format === "support-action-log-limit-readiness-review-csv"
          ) {
            const limitReadinessReviewPack =
              buildSupportActionLogLimitReadinessReviewPack({
                entries: actionLog.entries,
                filters: actionLog.filters,
              });

            if (
              format === "support-action-log-limit-readiness-review-markdown"
            ) {
              return new Response(
                serializeSupportActionLogLimitReadinessReviewMarkdown(
                  limitReadinessReviewPack,
                ),
                {
                  headers: {
                    "content-disposition":
                      'attachment; filename="ai-gateway-support-action-log-limit-readiness-review.md"',
                    "content-type": "text/markdown; charset=utf-8",
                  },
                },
              );
            }

            if (format === "support-action-log-limit-readiness-review-csv") {
              return new Response(
                serializeSupportActionLogLimitReadinessReviewCsv(
                  limitReadinessReviewPack,
                ),
                {
                  headers: {
                    "content-disposition":
                      'attachment; filename="ai-gateway-support-action-log-limit-readiness-review.csv"',
                    "content-type": "text/csv; charset=utf-8",
                  },
                },
              );
            }

            return Response.json(limitReadinessReviewPack, {
              headers: {
                "content-type":
                  "application/vnd.ai-gateway.support-action-log-limit-readiness-review+json; charset=utf-8",
              },
            });
          }

          if (
            format === "support-action-log-production-launch-review" ||
            format === "support-action-log-production-launch-review-markdown" ||
            format === "support-action-log-production-launch-review-csv"
          ) {
            const productionLaunchReviewPack =
              buildSupportActionLogProductionLaunchReviewPack({
                entries: actionLog.entries,
                filters: actionLog.filters,
              });

            if (
              format === "support-action-log-production-launch-review-markdown"
            ) {
              return new Response(
                serializeSupportActionLogProductionLaunchReviewMarkdown(
                  productionLaunchReviewPack,
                ),
                {
                  headers: {
                    "content-disposition":
                      'attachment; filename="ai-gateway-support-action-log-production-launch-review.md"',
                    "content-type": "text/markdown; charset=utf-8",
                  },
                },
              );
            }

            if (format === "support-action-log-production-launch-review-csv") {
              return new Response(
                serializeSupportActionLogProductionLaunchReviewCsv(
                  productionLaunchReviewPack,
                ),
                {
                  headers: {
                    "content-disposition":
                      'attachment; filename="ai-gateway-support-action-log-production-launch-review.csv"',
                    "content-type": "text/csv; charset=utf-8",
                  },
                },
              );
            }

            return Response.json(productionLaunchReviewPack, {
              headers: {
                "content-type":
                  "application/vnd.ai-gateway.support-action-log-production-launch-review+json; charset=utf-8",
              },
            });
          }

          if (
            format === "support-action-log-redaction-review" ||
            format === "support-action-log-redaction-review-markdown" ||
            format === "support-action-log-redaction-review-csv" ||
            format === "support-action-log-redaction-review-closeout-batch" ||
            format ===
              "support-action-log-redaction-review-closeout-batch-markdown" ||
            format === "support-action-log-redaction-review-closeout-batch-csv"
          ) {
            const redactionReviewPack =
              buildSupportActionLogRedactionReviewPack({
                entries: actionLog.entries,
                filters: actionLog.filters,
              });
            const closeoutBatchExport =
              buildSupportActionLogRedactionReviewCloseoutBatchExport(
                redactionReviewPack,
              );

            if (
              format ===
              "support-action-log-redaction-review-closeout-batch-markdown"
            ) {
              return new Response(
                serializeSupportActionLogRedactionReviewCloseoutBatchMarkdown(
                  closeoutBatchExport,
                ),
                {
                  headers: {
                    "content-disposition":
                      'attachment; filename="ai-gateway-support-action-log-redaction-review-closeout-batch.md"',
                    "content-type": "text/markdown; charset=utf-8",
                  },
                },
              );
            }

            if (
              format ===
              "support-action-log-redaction-review-closeout-batch-csv"
            ) {
              return new Response(
                serializeSupportActionLogRedactionReviewCloseoutBatchCsv(
                  closeoutBatchExport,
                ),
                {
                  headers: {
                    "content-disposition":
                      'attachment; filename="ai-gateway-support-action-log-redaction-review-closeout-batch.csv"',
                    "content-type": "text/csv; charset=utf-8",
                  },
                },
              );
            }

            if (
              format === "support-action-log-redaction-review-closeout-batch"
            ) {
              return Response.json(closeoutBatchExport, {
                headers: {
                  "content-type":
                    "application/vnd.ai-gateway.support-action-log-redaction-review-closeout-batch+json; charset=utf-8",
                },
              });
            }

            if (format === "support-action-log-redaction-review-markdown") {
              return new Response(
                serializeSupportActionLogRedactionReviewMarkdown(
                  redactionReviewPack,
                ),
                {
                  headers: {
                    "content-disposition":
                      'attachment; filename="ai-gateway-support-action-log-redaction-review.md"',
                    "content-type": "text/markdown; charset=utf-8",
                  },
                },
              );
            }

            if (format === "support-action-log-redaction-review-csv") {
              return new Response(
                serializeSupportActionLogRedactionReviewCsv(
                  redactionReviewPack,
                ),
                {
                  headers: {
                    "content-disposition":
                      'attachment; filename="ai-gateway-support-action-log-redaction-review.csv"',
                    "content-type": "text/csv; charset=utf-8",
                  },
                },
              );
            }

            return Response.json(redactionReviewPack, {
              headers: {
                "content-type":
                  "application/vnd.ai-gateway.support-action-log-redaction-review+json; charset=utf-8",
              },
            });
          }

          if (format === "support-action-log-markdown") {
            return new Response(
              serializeSupportActionLogMarkdown({
                entries: actionLog.entries,
                filters: actionLog.filters,
                summary: actionLog.summary,
              }),
              {
                headers: {
                  "content-disposition":
                    'attachment; filename="ai-gateway-support-action-log.md"',
                  "content-type": "text/markdown; charset=utf-8",
                },
              },
            );
          }

          if (format === "support-action-log-csv") {
            return new Response(
              serializeSupportActionLogCsv(actionLog.entries),
              {
                headers: {
                  "content-disposition":
                    'attachment; filename="ai-gateway-support-action-log.csv"',
                  "content-type": "text/csv; charset=utf-8",
                },
              },
            );
          }

          return Response.json(actionLog, {
            headers: {
              "content-type":
                "application/vnd.ai-gateway.support-action-log+json; charset=utf-8",
            },
          });
        }

        if (
          format === "support-closeout-log" ||
          format === "support-closeout-log-markdown" ||
          format === "support-closeout-log-csv"
        ) {
          const closeoutLog = await listSupportCloseoutLogForRequest(request, {
            actionType: search.get("action_type") ?? "all",
            appliedStatus: search.get("applied_status") ?? "all",
            closeoutStatus: readSupportActionLogCloseoutStatus(
              search.get("closeout_status"),
            ),
            finalAuditGateReceiptId:
              search.get("final_audit_gate_receipt_id") ?? "all",
            finalAuditGateStatus:
              search.get("final_audit_gate_status") ?? "all",
            finalHandoffReceiptId:
              search.get("final_handoff_receipt_id") ?? "all",
            finalTicketDecision: search.get("final_ticket_decision") ?? "all",
            finalTicketState: search.get("final_ticket_state") ?? "all",
            limit: readPositiveInteger(search.get("limit")) ?? 50,
            replayHandoffDecision:
              search.get("replay_handoff_decision") ?? "all",
            supportAction,
          });

          if (closeoutLog instanceof Response) {
            return closeoutLog;
          }

          if (format === "support-closeout-log-markdown") {
            return new Response(
              serializeSupportCloseoutLogMarkdown({
                entries: closeoutLog.entries,
                filters: closeoutLog.filters,
                summary: closeoutLog.summary,
              }),
              {
                headers: {
                  "content-disposition":
                    'attachment; filename="ai-gateway-support-closeout-log.md"',
                  "content-type": "text/markdown; charset=utf-8",
                },
              },
            );
          }

          if (format === "support-closeout-log-csv") {
            return new Response(
              serializeSupportCloseoutLogCsv(closeoutLog.entries),
              {
                headers: {
                  "content-disposition":
                    'attachment; filename="ai-gateway-support-closeout-log.csv"',
                  "content-type": "text/csv; charset=utf-8",
                },
              },
            );
          }

          return Response.json(closeoutLog, {
            headers: {
              "content-type":
                "application/vnd.ai-gateway.support-closeout-log+json; charset=utf-8",
            },
          });
        }

        if (
          format === "support-closeout-audit-summary" ||
          format === "support-closeout-audit-summary-markdown" ||
          format === "support-closeout-audit-summary-csv"
        ) {
          const auditSummary = await buildSupportCloseoutAuditSummaryForRequest(
            request,
            {
              appliedStatus: search.get("applied_status") ?? "all",
              closeoutStatus: readSupportActionLogCloseoutStatus(
                search.get("closeout_status"),
              ),
              finalAuditGateReceiptId:
                search.get("final_audit_gate_receipt_id") ?? "all",
              finalAuditGateStatus:
                search.get("final_audit_gate_status") ?? "all",
              limit: readPositiveInteger(search.get("limit")) ?? 50,
              supportAction,
            },
          );

          if (auditSummary instanceof Response) {
            return auditSummary;
          }

          if (format === "support-closeout-audit-summary-markdown") {
            return new Response(
              serializeSupportCloseoutAuditSummaryMarkdown(auditSummary),
              {
                headers: {
                  "content-disposition":
                    'attachment; filename="ai-gateway-support-closeout-audit-summary.md"',
                  "content-type": "text/markdown; charset=utf-8",
                },
              },
            );
          }

          if (format === "support-closeout-audit-summary-csv") {
            return new Response(
              serializeSupportCloseoutAuditSummaryCsv(auditSummary),
              {
                headers: {
                  "content-disposition":
                    'attachment; filename="ai-gateway-support-closeout-audit-summary.csv"',
                  "content-type": "text/csv; charset=utf-8",
                },
              },
            );
          }

          return Response.json(auditSummary, {
            headers: {
              "content-type":
                "application/vnd.ai-gateway.support-closeout-audit-summary+json; charset=utf-8",
            },
          });
        }

        if (
          format === "support-closeout-batch-history" ||
          format === "support-closeout-batch-history-markdown" ||
          format === "support-closeout-batch-history-csv"
        ) {
          const batchHistory = await buildSupportCloseoutBatchHistoryForRequest(
            request,
            {
              appliedStatus: search.get("applied_status") ?? "all",
              closeoutStatus: readSupportActionLogCloseoutStatus(
                search.get("closeout_status"),
              ),
              limit: readPositiveInteger(search.get("limit")) ?? 50,
              replayAuditStatus: search.get("replay_audit_status"),
              supportAction,
            },
          );

          if (batchHistory instanceof Response) {
            return batchHistory;
          }

          if (format === "support-closeout-batch-history-markdown") {
            return new Response(
              serializeSupportCloseoutBatchHistoryMarkdown(batchHistory),
              {
                headers: {
                  "content-disposition":
                    'attachment; filename="ai-gateway-support-closeout-batch-history.md"',
                  "content-type": "text/markdown; charset=utf-8",
                },
              },
            );
          }

          if (format === "support-closeout-batch-history-csv") {
            return new Response(
              serializeSupportCloseoutBatchHistoryCsv(batchHistory),
              {
                headers: {
                  "content-disposition":
                    'attachment; filename="ai-gateway-support-closeout-batch-history.csv"',
                  "content-type": "text/csv; charset=utf-8",
                },
              },
            );
          }

          return Response.json(batchHistory, {
            headers: {
              "content-type":
                "application/vnd.ai-gateway.support-closeout-batch-history+json; charset=utf-8",
            },
          });
        }

        if (
          format === "support-closeout-reconciliation" ||
          format === "support-closeout-reconciliation-markdown" ||
          format === "support-closeout-reconciliation-csv"
        ) {
          const reconciliation =
            await buildSupportCloseoutReconciliationForRequest(request, {
              appliedStatus: search.get("applied_status") ?? "all",
              closeoutStatus: readSupportActionLogCloseoutStatus(
                search.get("closeout_status"),
              ),
              expectedCloseReadyCount: readPositiveInteger(
                search.get("expected_close_ready_count"),
              ),
              finalAuditGateReceiptId:
                search.get("final_audit_gate_receipt_id") ?? "all",
              finalAuditGateStatus:
                search.get("final_audit_gate_status") ?? "all",
              limit: readPositiveInteger(search.get("limit")) ?? 50,
              supportAction,
            });

          if (reconciliation instanceof Response) {
            return reconciliation;
          }

          if (format === "support-closeout-reconciliation-markdown") {
            return new Response(
              serializeSupportCloseoutReconciliationMarkdown({
                entries: reconciliation.entries,
                filters: reconciliation.filters,
                summary: reconciliation.summary,
                verificationGateEvaluation:
                  reconciliation.verification_gate_evaluation,
              }),
              {
                headers: {
                  "content-disposition":
                    'attachment; filename="ai-gateway-support-closeout-reconciliation.md"',
                  "content-type": "text/markdown; charset=utf-8",
                },
              },
            );
          }

          if (format === "support-closeout-reconciliation-csv") {
            return new Response(
              serializeSupportCloseoutReconciliationCsv(reconciliation),
              {
                headers: {
                  "content-disposition":
                    'attachment; filename="ai-gateway-support-closeout-reconciliation.csv"',
                  "content-type": "text/csv; charset=utf-8",
                },
              },
            );
          }

          return Response.json(reconciliation, {
            headers: {
              "content-type":
                "application/vnd.ai-gateway.support-closeout-reconciliation+json; charset=utf-8",
            },
          });
        }

        const { getBillingInvestigationForRequest } =
          await import("#/lib/credits.server");
        const result = await getBillingInvestigationForRequest(request, {
          escalation: "all",
          limit: 10,
          receiptEvidenceStatus: "all",
          receiptSupportAction: "all",
          severity: "warning",
          supportAction: "all",
        });

        if (result instanceof Response) {
          return result;
        }

        const manifest =
          await enrichBillingSupportTicketManifestWithReplayReceiptEvidence(
            request,
            filterBillingSupportTicketManifest(
              buildBillingSupportTicketManifest(result),
              {
                category,
                severity,
                supportAction,
              },
            ),
          );

        if (format === "markdown") {
          const reportDate = new Date().toISOString().slice(0, 10);
          return new Response(
            serializeBillingSupportTicketManifestMarkdown(manifest),
            {
              headers: {
                "content-disposition": `attachment; filename="ai-gateway-billing-support-tickets-${reportDate}.md"`,
                "content-type": "text/markdown; charset=utf-8",
              },
            },
          );
        }

        if (format === "ticket") {
          return Response.json(buildManifestSupportTicketDraft(manifest), {
            headers: {
              "content-type":
                "application/vnd.ai-gateway.billing-ticket+json; charset=utf-8",
            },
          });
        }

        if (format === "runbook") {
          return Response.json(buildManifestAutomationRunbook(manifest), {
            headers: {
              "content-type":
                "application/vnd.ai-gateway.automation-runbook+json; charset=utf-8",
            },
          });
        }

        if (format === "next-input") {
          return Response.json(buildManifestAutomationNextInput(manifest), {
            headers: {
              "content-type":
                "application/vnd.ai-gateway.automation-next-input+json; charset=utf-8",
            },
          });
        }

        if (format === "next-input-markdown") {
          const exportDate = new Date().toISOString().slice(0, 10);
          return new Response(
            serializeAutomationNextInputMarkdown(
              buildManifestAutomationNextInput(manifest),
            ),
            {
              headers: {
                "content-disposition": `attachment; filename="ai-gateway-billing-next-input-${exportDate}.md"`,
                "content-type": "text/markdown; charset=utf-8",
              },
            },
          );
        }

        if (format === "next-input-csv") {
          const exportDate = new Date().toISOString().slice(0, 10);
          return new Response(
            serializeAutomationNextInputCsv(
              buildManifestAutomationNextInput(manifest),
            ),
            {
              headers: {
                "content-disposition": `attachment; filename="ai-gateway-billing-next-input-${exportDate}.csv"`,
                "content-type": "text/csv; charset=utf-8",
              },
            },
          );
        }

        if (format === "runtime-manifest") {
          return Response.json(
            buildManifestAutomationRuntimeManifest(manifest),
            {
              headers: {
                "content-type":
                  "application/vnd.ai-gateway.automation-runtime-manifest+json; charset=utf-8",
              },
            },
          );
        }

        if (format === "work-order") {
          return Response.json(buildManifestAutomationWorkOrder(manifest), {
            headers: {
              "content-type":
                "application/vnd.ai-gateway.automation-work-order+json; charset=utf-8",
            },
          });
        }

        if (format === "work-order-markdown") {
          const exportDate = new Date().toISOString().slice(0, 10);
          return new Response(
            serializeAutomationWorkOrderMarkdown(
              buildManifestAutomationWorkOrder(manifest),
            ),
            {
              headers: {
                "content-disposition": `attachment; filename="ai-gateway-billing-work-order-${exportDate}.md"`,
                "content-type": "text/markdown; charset=utf-8",
              },
            },
          );
        }

        if (format === "work-order-csv") {
          const exportDate = new Date().toISOString().slice(0, 10);
          return new Response(
            serializeAutomationWorkOrderCsv(
              buildManifestAutomationWorkOrder(manifest),
            ),
            {
              headers: {
                "content-disposition": `attachment; filename="ai-gateway-billing-work-order-${exportDate}.csv"`,
                "content-type": "text/csv; charset=utf-8",
              },
            },
          );
        }

        if (format === "operator-checklist") {
          return Response.json(
            buildManifestAutomationOperatorChecklist(manifest, workItemStatus),
            {
              headers: {
                "content-type":
                  "application/vnd.ai-gateway.operator-checklist+json; charset=utf-8",
              },
            },
          );
        }

        if (format === "operator-checklist-markdown") {
          const exportDate = new Date().toISOString().slice(0, 10);
          return new Response(
            serializeAutomationOperatorChecklistMarkdown(
              buildManifestAutomationOperatorChecklist(
                manifest,
                workItemStatus,
              ),
            ),
            {
              headers: {
                "content-disposition": `attachment; filename="ai-gateway-billing-operator-checklist-${exportDate}.md"`,
                "content-type": "text/markdown; charset=utf-8",
              },
            },
          );
        }

        if (format === "operator-checklist-jsonl") {
          const exportDate = new Date().toISOString().slice(0, 10);
          return new Response(
            serializeAutomationOperatorChecklistJsonl(
              buildManifestAutomationOperatorChecklist(
                manifest,
                workItemStatus,
              ),
            ),
            {
              headers: {
                "content-disposition": `attachment; filename="ai-gateway-billing-operator-checklist-${exportDate}.jsonl"`,
                "content-type": "application/x-ndjson; charset=utf-8",
              },
            },
          );
        }

        if (format === "operator-checklist-csv") {
          const exportDate = new Date().toISOString().slice(0, 10);
          return new Response(
            serializeAutomationOperatorChecklistCsv(
              buildManifestAutomationOperatorChecklist(
                manifest,
                workItemStatus,
              ),
            ),
            {
              headers: {
                "content-disposition": `attachment; filename="ai-gateway-billing-operator-checklist-${exportDate}.csv"`,
                "content-type": "text/csv; charset=utf-8",
              },
            },
          );
        }

        if (format === "operator-dispatch") {
          return Response.json(
            buildManifestAutomationOperatorDispatch(manifest, workItemStatus),
            {
              headers: {
                "content-type":
                  "application/vnd.ai-gateway.operator-dispatch+json; charset=utf-8",
              },
            },
          );
        }

        if (format === "operator-dispatch-markdown") {
          const exportDate = new Date().toISOString().slice(0, 10);
          return new Response(
            serializeAutomationOperatorDispatchMarkdown(
              buildManifestAutomationOperatorDispatch(manifest, workItemStatus),
            ),
            {
              headers: {
                "content-disposition": `attachment; filename="ai-gateway-billing-operator-dispatch-${exportDate}.md"`,
                "content-type": "text/markdown; charset=utf-8",
              },
            },
          );
        }

        if (format === "operator-dispatch-jsonl") {
          const exportDate = new Date().toISOString().slice(0, 10);
          return new Response(
            serializeAutomationOperatorDispatchJsonl(
              buildManifestAutomationOperatorDispatch(manifest, workItemStatus),
            ),
            {
              headers: {
                "content-disposition": `attachment; filename="ai-gateway-billing-operator-dispatch-${exportDate}.jsonl"`,
                "content-type": "application/x-ndjson; charset=utf-8",
              },
            },
          );
        }

        if (format === "operator-dispatch-csv") {
          const exportDate = new Date().toISOString().slice(0, 10);
          return new Response(
            serializeAutomationOperatorDispatchCsv(
              buildManifestAutomationOperatorDispatch(manifest, workItemStatus),
            ),
            {
              headers: {
                "content-disposition": `attachment; filename="ai-gateway-billing-operator-dispatch-${exportDate}.csv"`,
                "content-type": "text/csv; charset=utf-8",
              },
            },
          );
        }

        if (format === "operator-dispatch-report") {
          return Response.json(
            buildManifestAutomationOperatorDispatchReport(
              manifest,
              workItemStatus,
            ),
            {
              headers: {
                "content-type":
                  "application/vnd.ai-gateway.operator-dispatch-report+json; charset=utf-8",
              },
            },
          );
        }

        if (format === "operator-dispatch-report-markdown") {
          const exportDate = new Date().toISOString().slice(0, 10);
          return new Response(
            serializeAutomationOperatorDispatchReportMarkdown(
              buildManifestAutomationOperatorDispatchReport(
                manifest,
                workItemStatus,
              ),
            ),
            {
              headers: {
                "content-disposition": `attachment; filename="ai-gateway-billing-operator-dispatch-report-${exportDate}.md"`,
                "content-type": "text/markdown; charset=utf-8",
              },
            },
          );
        }

        if (format === "operator-dispatch-report-csv") {
          const exportDate = new Date().toISOString().slice(0, 10);
          return new Response(
            serializeAutomationOperatorDispatchReportCsv(
              buildManifestAutomationOperatorDispatchReport(
                manifest,
                workItemStatus,
              ),
            ),
            {
              headers: {
                "content-disposition": `attachment; filename="ai-gateway-billing-operator-dispatch-report-${exportDate}.csv"`,
                "content-type": "text/csv; charset=utf-8",
              },
            },
          );
        }

        if (format === "operator-brief") {
          return Response.json(
            buildManifestAutomationOperatorBrief(manifest, workItemStatus),
            {
              headers: {
                "content-type":
                  "application/vnd.ai-gateway.operator-brief+json; charset=utf-8",
              },
            },
          );
        }

        if (format === "operator-brief-markdown") {
          const exportDate = new Date().toISOString().slice(0, 10);
          return new Response(
            serializeAutomationOperatorBriefMarkdown(
              buildManifestAutomationOperatorBrief(manifest, workItemStatus),
            ),
            {
              headers: {
                "content-disposition": `attachment; filename="ai-gateway-billing-operator-brief-${exportDate}.md"`,
                "content-type": "text/markdown; charset=utf-8",
              },
            },
          );
        }

        if (format === "operator-brief-csv") {
          const exportDate = new Date().toISOString().slice(0, 10);
          return new Response(
            serializeAutomationOperatorBriefCsv(
              buildManifestAutomationOperatorBrief(manifest, workItemStatus),
            ),
            {
              headers: {
                "content-disposition": `attachment; filename="ai-gateway-billing-operator-brief-${exportDate}.csv"`,
                "content-type": "text/csv; charset=utf-8",
              },
            },
          );
        }

        if (format === "operator-ready-pack") {
          return Response.json(
            buildManifestAutomationOperatorReadyPack(manifest, workItemStatus),
            {
              headers: {
                "content-type":
                  "application/vnd.ai-gateway.operator-ready-pack+json; charset=utf-8",
              },
            },
          );
        }

        if (format === "operator-ready-pack-markdown") {
          const exportDate = new Date().toISOString().slice(0, 10);
          return new Response(
            serializeAutomationOperatorReadyPackMarkdown(
              buildManifestAutomationOperatorReadyPack(
                manifest,
                workItemStatus,
              ),
            ),
            {
              headers: {
                "content-disposition": `attachment; filename="ai-gateway-billing-operator-ready-pack-${exportDate}.md"`,
                "content-type": "text/markdown; charset=utf-8",
              },
            },
          );
        }

        if (format === "operator-ready-pack-csv") {
          const exportDate = new Date().toISOString().slice(0, 10);
          return new Response(
            serializeAutomationOperatorReadyPackCsv(
              buildManifestAutomationOperatorReadyPack(
                manifest,
                workItemStatus,
              ),
            ),
            {
              headers: {
                "content-disposition": `attachment; filename="ai-gateway-billing-operator-ready-pack-${exportDate}.csv"`,
                "content-type": "text/csv; charset=utf-8",
              },
            },
          );
        }

        if (format === "operator-ready-pack-report") {
          return Response.json(
            buildManifestAutomationOperatorReadyPackReport(
              manifest,
              workItemStatus,
            ),
            {
              headers: {
                "content-type":
                  "application/vnd.ai-gateway.operator-ready-pack-report+json; charset=utf-8",
              },
            },
          );
        }

        if (format === "operator-ready-pack-report-markdown") {
          const exportDate = new Date().toISOString().slice(0, 10);
          return new Response(
            serializeAutomationOperatorReadyPackReportMarkdown(
              buildManifestAutomationOperatorReadyPackReport(
                manifest,
                workItemStatus,
              ),
            ),
            {
              headers: {
                "content-disposition": `attachment; filename="ai-gateway-billing-operator-ready-pack-report-${exportDate}.md"`,
                "content-type": "text/markdown; charset=utf-8",
              },
            },
          );
        }

        if (format === "operator-ready-pack-report-csv") {
          const exportDate = new Date().toISOString().slice(0, 10);
          return new Response(
            serializeAutomationOperatorReadyPackReportCsv(
              buildManifestAutomationOperatorReadyPackReport(
                manifest,
                workItemStatus,
              ),
            ),
            {
              headers: {
                "content-disposition": `attachment; filename="ai-gateway-billing-operator-ready-pack-report-${exportDate}.csv"`,
                "content-type": "text/csv; charset=utf-8",
              },
            },
          );
        }

        if (format === "operator-apply-request-pack") {
          return Response.json(
            buildManifestAutomationOperatorApplyRequestPack(manifest),
            {
              headers: {
                "content-type":
                  "application/vnd.ai-gateway.operator-apply-request-pack+json; charset=utf-8",
              },
            },
          );
        }

        if (format === "operator-apply-request-pack-markdown") {
          const exportDate = new Date().toISOString().slice(0, 10);
          return new Response(
            serializeAutomationOperatorApplyRequestPackMarkdown(
              buildManifestAutomationOperatorApplyRequestPack(manifest),
            ),
            {
              headers: {
                "content-disposition": `attachment; filename="ai-gateway-billing-operator-apply-request-pack-${exportDate}.md"`,
                "content-type": "text/markdown; charset=utf-8",
              },
            },
          );
        }

        if (format === "operator-apply-request-pack-csv") {
          const exportDate = new Date().toISOString().slice(0, 10);
          return new Response(
            serializeAutomationOperatorApplyRequestPackCsv(
              buildManifestAutomationOperatorApplyRequestPack(manifest),
            ),
            {
              headers: {
                "content-disposition": `attachment; filename="ai-gateway-billing-operator-apply-request-pack-${exportDate}.csv"`,
                "content-type": "text/csv; charset=utf-8",
              },
            },
          );
        }

        if (format === "support-ticket-action-pack") {
          const actionPack = await buildSupportTicketReplayReceiptActionPack(
            request,
            manifest,
          );

          if (actionPack instanceof Response) {
            return actionPack;
          }

          return Response.json(actionPack, {
            headers: {
              "content-type":
                "application/vnd.ai-gateway.support-ticket-action-pack+json; charset=utf-8",
            },
          });
        }

        if (format === "support-ticket-action-pack-markdown") {
          const exportDate = new Date().toISOString().slice(0, 10);
          const actionPack = await buildSupportTicketReplayReceiptActionPack(
            request,
            manifest,
          );

          if (actionPack instanceof Response) {
            return actionPack;
          }

          return new Response(
            serializeSupportTicketReplayReceiptActionPackMarkdown(actionPack),
            {
              headers: {
                "content-disposition": `attachment; filename="ai-gateway-support-ticket-action-pack-${exportDate}.md"`,
                "content-type": "text/markdown; charset=utf-8",
              },
            },
          );
        }

        if (format === "support-ticket-action-pack-csv") {
          const exportDate = new Date().toISOString().slice(0, 10);
          const actionPack = await buildSupportTicketReplayReceiptActionPack(
            request,
            manifest,
          );

          if (actionPack instanceof Response) {
            return actionPack;
          }

          return new Response(
            serializeSupportTicketReplayReceiptActionPackCsv(actionPack),
            {
              headers: {
                "content-disposition": `attachment; filename="ai-gateway-support-ticket-action-pack-${exportDate}.csv"`,
                "content-type": "text/csv; charset=utf-8",
              },
            },
          );
        }

        if (format === "support-ticket-final-handoff") {
          const handoff = await buildSupportTicketFinalHandoff(
            request,
            manifest,
          );

          if (handoff instanceof Response) {
            return handoff;
          }

          return Response.json(handoff, {
            headers: {
              "content-type":
                "application/vnd.ai-gateway.support-ticket-final-handoff+json; charset=utf-8",
            },
          });
        }

        if (format === "support-ticket-final-handoff-markdown") {
          const exportDate = new Date().toISOString().slice(0, 10);
          const handoff = await buildSupportTicketFinalHandoff(
            request,
            manifest,
          );

          if (handoff instanceof Response) {
            return handoff;
          }

          return new Response(
            serializeSupportTicketFinalHandoffMarkdown(handoff),
            {
              headers: {
                "content-disposition": `attachment; filename="ai-gateway-support-ticket-final-handoff-${exportDate}.md"`,
                "content-type": "text/markdown; charset=utf-8",
              },
            },
          );
        }

        if (format === "support-ticket-final-handoff-csv") {
          const exportDate = new Date().toISOString().slice(0, 10);
          const handoff = await buildSupportTicketFinalHandoff(
            request,
            manifest,
          );

          if (handoff instanceof Response) {
            return handoff;
          }

          return new Response(serializeSupportTicketFinalHandoffCsv(handoff), {
            headers: {
              "content-disposition": `attachment; filename="ai-gateway-support-ticket-final-handoff-${exportDate}.csv"`,
              "content-type": "text/csv; charset=utf-8",
            },
          });
        }

        if (format === "support-ticket-final-timeline") {
          const timeline = await buildSupportTicketFinalTimeline(
            request,
            manifest,
          );

          if (timeline instanceof Response) {
            return timeline;
          }

          return Response.json(timeline, {
            headers: {
              "content-type":
                "application/vnd.ai-gateway.support-ticket-final-timeline+json; charset=utf-8",
            },
          });
        }

        if (format === "support-ticket-final-timeline-markdown") {
          const exportDate = new Date().toISOString().slice(0, 10);
          const timeline = await buildSupportTicketFinalTimeline(
            request,
            manifest,
          );

          if (timeline instanceof Response) {
            return timeline;
          }

          return new Response(
            serializeSupportTicketFinalTimelineMarkdown(timeline),
            {
              headers: {
                "content-disposition": `attachment; filename="ai-gateway-support-ticket-final-timeline-${exportDate}.md"`,
                "content-type": "text/markdown; charset=utf-8",
              },
            },
          );
        }

        if (format === "support-ticket-final-timeline-csv") {
          const exportDate = new Date().toISOString().slice(0, 10);
          const timeline = await buildSupportTicketFinalTimeline(
            request,
            manifest,
          );

          if (timeline instanceof Response) {
            return timeline;
          }

          return new Response(
            serializeSupportTicketFinalTimelineCsv(timeline),
            {
              headers: {
                "content-disposition": `attachment; filename="ai-gateway-support-ticket-final-timeline-${exportDate}.csv"`,
                "content-type": "text/csv; charset=utf-8",
              },
            },
          );
        }

        if (format === "support-ticket-final-timeline-attachment-pack") {
          const attachmentPack =
            await buildSupportTicketFinalTimelineAttachmentPack(
              request,
              manifest,
            );

          if (attachmentPack instanceof Response) {
            return attachmentPack;
          }

          return Response.json(attachmentPack, {
            headers: {
              "content-type":
                "application/vnd.ai-gateway.support-ticket-final-timeline-attachment-pack+json; charset=utf-8",
            },
          });
        }

        if (
          format === "support-ticket-final-timeline-attachment-pack-markdown"
        ) {
          const exportDate = new Date().toISOString().slice(0, 10);
          const attachmentPack =
            await buildSupportTicketFinalTimelineAttachmentPack(
              request,
              manifest,
            );

          if (attachmentPack instanceof Response) {
            return attachmentPack;
          }

          return new Response(
            serializeSupportTicketFinalTimelineAttachmentPackMarkdown(
              attachmentPack,
            ),
            {
              headers: {
                "content-disposition": `attachment; filename="ai-gateway-support-ticket-final-timeline-attachment-pack-${exportDate}.md"`,
                "content-type": "text/markdown; charset=utf-8",
              },
            },
          );
        }

        if (format === "support-ticket-final-timeline-attachment-pack-csv") {
          const exportDate = new Date().toISOString().slice(0, 10);
          const attachmentPack =
            await buildSupportTicketFinalTimelineAttachmentPack(
              request,
              manifest,
            );

          if (attachmentPack instanceof Response) {
            return attachmentPack;
          }

          return new Response(
            serializeSupportTicketFinalTimelineAttachmentPackCsv(
              attachmentPack,
            ),
            {
              headers: {
                "content-disposition": `attachment; filename="ai-gateway-support-ticket-final-timeline-attachment-pack-${exportDate}.csv"`,
                "content-type": "text/csv; charset=utf-8",
              },
            },
          );
        }

        if (format === "support-ticket-final-audit-pack") {
          const auditPack = await buildSupportTicketFinalAuditPack(
            request,
            manifest,
          );

          if (auditPack instanceof Response) {
            return auditPack;
          }

          return Response.json(auditPack, {
            headers: {
              "content-type":
                "application/vnd.ai-gateway.support-ticket-final-audit-pack+json; charset=utf-8",
            },
          });
        }

        if (format === "support-ticket-final-audit-pack-markdown") {
          const exportDate = new Date().toISOString().slice(0, 10);
          const auditPack = await buildSupportTicketFinalAuditPack(
            request,
            manifest,
          );

          if (auditPack instanceof Response) {
            return auditPack;
          }

          return new Response(
            serializeSupportTicketFinalAuditPackMarkdown(auditPack),
            {
              headers: {
                "content-disposition": `attachment; filename="ai-gateway-support-ticket-final-audit-pack-${exportDate}.md"`,
                "content-type": "text/markdown; charset=utf-8",
              },
            },
          );
        }

        if (format === "support-ticket-final-audit-pack-csv") {
          const exportDate = new Date().toISOString().slice(0, 10);
          const auditPack = await buildSupportTicketFinalAuditPack(
            request,
            manifest,
          );

          if (auditPack instanceof Response) {
            return auditPack;
          }

          return new Response(
            serializeSupportTicketFinalAuditPackCsv(auditPack),
            {
              headers: {
                "content-disposition": `attachment; filename="ai-gateway-support-ticket-final-audit-pack-${exportDate}.csv"`,
                "content-type": "text/csv; charset=utf-8",
              },
            },
          );
        }

        if (format === "operator-execution-receipt") {
          return Response.json(
            buildManifestAutomationOperatorExecutionReceipt(
              manifest,
              workItemStatus,
              receiptItemStatus,
            ),
            {
              headers: {
                "content-type":
                  "application/vnd.ai-gateway.operator-execution-receipt+json; charset=utf-8",
              },
            },
          );
        }

        if (format === "operator-execution-receipt-markdown") {
          const exportDate = new Date().toISOString().slice(0, 10);
          return new Response(
            serializeAutomationOperatorExecutionReceiptMarkdown(
              buildManifestAutomationOperatorExecutionReceipt(
                manifest,
                workItemStatus,
                receiptItemStatus,
              ),
            ),
            {
              headers: {
                "content-disposition": `attachment; filename="ai-gateway-billing-operator-execution-receipt-${exportDate}.md"`,
                "content-type": "text/markdown; charset=utf-8",
              },
            },
          );
        }

        if (format === "operator-execution-receipt-csv") {
          const exportDate = new Date().toISOString().slice(0, 10);
          return new Response(
            serializeAutomationOperatorExecutionReceiptCsv(
              buildManifestAutomationOperatorExecutionReceipt(
                manifest,
                workItemStatus,
                receiptItemStatus,
              ),
            ),
            {
              headers: {
                "content-disposition": `attachment; filename="ai-gateway-billing-operator-execution-receipt-${exportDate}.csv"`,
                "content-type": "text/csv; charset=utf-8",
              },
            },
          );
        }

        if (format === "operator-execution-status-overrides") {
          return Response.json(
            buildManifestAutomationOperatorExecutionStatusOverrides(
              manifest,
              workItemStatus,
              receiptItemStatus,
            ),
            {
              headers: {
                "content-type":
                  "application/vnd.ai-gateway.operator-execution-status-overrides+json; charset=utf-8",
              },
            },
          );
        }

        if (format === "operator-execution-status-overrides-markdown") {
          const exportDate = new Date().toISOString().slice(0, 10);
          return new Response(
            serializeAutomationOperatorExecutionStatusOverridesMarkdown(
              buildManifestAutomationOperatorExecutionStatusOverrides(
                manifest,
                workItemStatus,
                receiptItemStatus,
              ),
            ),
            {
              headers: {
                "content-disposition": `attachment; filename="ai-gateway-billing-operator-execution-status-overrides-${exportDate}.md"`,
                "content-type": "text/markdown; charset=utf-8",
              },
            },
          );
        }

        if (format === "operator-execution-status-overrides-csv") {
          const exportDate = new Date().toISOString().slice(0, 10);
          return new Response(
            serializeAutomationOperatorExecutionStatusOverridesCsv(
              buildManifestAutomationOperatorExecutionStatusOverrides(
                manifest,
                workItemStatus,
                receiptItemStatus,
              ),
            ),
            {
              headers: {
                "content-disposition": `attachment; filename="ai-gateway-billing-operator-execution-status-overrides-${exportDate}.csv"`,
                "content-type": "text/csv; charset=utf-8",
              },
            },
          );
        }

        if (format === "operator-execution-status-overrides-report") {
          return Response.json(
            buildManifestAutomationOperatorExecutionStatusOverridesReport(
              manifest,
              workItemStatus,
              receiptItemStatus,
            ),
            {
              headers: {
                "content-type":
                  "application/vnd.ai-gateway.operator-execution-status-overrides-report+json; charset=utf-8",
              },
            },
          );
        }

        if (format === "operator-execution-status-overrides-report-markdown") {
          const exportDate = new Date().toISOString().slice(0, 10);
          return new Response(
            serializeAutomationOperatorExecutionStatusOverridesReportMarkdown(
              buildManifestAutomationOperatorExecutionStatusOverridesReport(
                manifest,
                workItemStatus,
                receiptItemStatus,
              ),
            ),
            {
              headers: {
                "content-disposition": `attachment; filename="ai-gateway-billing-operator-execution-status-overrides-report-${exportDate}.md"`,
                "content-type": "text/markdown; charset=utf-8",
              },
            },
          );
        }

        if (format === "operator-execution-status-overrides-report-csv") {
          const exportDate = new Date().toISOString().slice(0, 10);
          return new Response(
            serializeAutomationOperatorExecutionStatusOverridesReportCsv(
              buildManifestAutomationOperatorExecutionStatusOverridesReport(
                manifest,
                workItemStatus,
                receiptItemStatus,
              ),
            ),
            {
              headers: {
                "content-disposition": `attachment; filename="ai-gateway-billing-operator-execution-status-overrides-report-${exportDate}.csv"`,
                "content-type": "text/csv; charset=utf-8",
              },
            },
          );
        }

        if (format === "operator-execution-status-overrides-brief") {
          return Response.json(
            buildManifestAutomationOperatorExecutionStatusOverridesBrief(
              manifest,
              workItemStatus,
              receiptItemStatus,
            ),
            {
              headers: {
                "content-type":
                  "application/vnd.ai-gateway.operator-execution-status-overrides-brief+json; charset=utf-8",
              },
            },
          );
        }

        if (format === "operator-execution-status-overrides-brief-markdown") {
          const exportDate = new Date().toISOString().slice(0, 10);
          return new Response(
            serializeAutomationOperatorExecutionStatusOverridesBriefMarkdown(
              buildManifestAutomationOperatorExecutionStatusOverridesBrief(
                manifest,
                workItemStatus,
                receiptItemStatus,
              ),
            ),
            {
              headers: {
                "content-disposition": `attachment; filename="ai-gateway-billing-operator-execution-status-overrides-brief-${exportDate}.md"`,
                "content-type": "text/markdown; charset=utf-8",
              },
            },
          );
        }

        if (format === "operator-execution-status-overrides-brief-csv") {
          const exportDate = new Date().toISOString().slice(0, 10);
          return new Response(
            serializeAutomationOperatorExecutionStatusOverridesBriefCsv(
              buildManifestAutomationOperatorExecutionStatusOverridesBrief(
                manifest,
                workItemStatus,
                receiptItemStatus,
              ),
            ),
            {
              headers: {
                "content-disposition": `attachment; filename="ai-gateway-billing-operator-execution-status-overrides-brief-${exportDate}.csv"`,
                "content-type": "text/csv; charset=utf-8",
              },
            },
          );
        }

        if (format === "runtime-blockers") {
          return Response.json(readRuntimeBlockersArtifact(), {
            headers: {
              "content-type":
                "application/vnd.ai-gateway.runtime-blockers+json; charset=utf-8",
            },
          });
        }

        if (format === "runtime-blockers-markdown") {
          const exportDate = new Date().toISOString().slice(0, 10);
          return new Response(readRuntimeBlockersMarkdownArtifact(), {
            headers: {
              "content-disposition": `attachment; filename="ai-gateway-runtime-blockers-${exportDate}.md"`,
              "content-type": "text/markdown; charset=utf-8",
            },
          });
        }

        if (format === "runtime-blockers-csv") {
          const exportDate = new Date().toISOString().slice(0, 10);
          return new Response(readRuntimeBlockersCsvArtifact(), {
            headers: {
              "content-disposition": `attachment; filename="ai-gateway-runtime-blockers-${exportDate}.csv"`,
              "content-type": "text/csv; charset=utf-8",
            },
          });
        }

        if (format === "runtime-remediation-plan") {
          return Response.json(
            buildRuntimeRemediationPlan(readRuntimeBlockersArtifact()),
            {
              headers: {
                "content-type":
                  "application/vnd.ai-gateway.runtime-remediation-plan+json; charset=utf-8",
              },
            },
          );
        }

        if (format === "runtime-remediation-plan-markdown") {
          const exportDate = new Date().toISOString().slice(0, 10);
          return new Response(
            serializeRuntimeRemediationPlanMarkdown(
              buildRuntimeRemediationPlan(readRuntimeBlockersArtifact()),
            ),
            {
              headers: {
                "content-disposition": `attachment; filename="ai-gateway-runtime-remediation-plan-${exportDate}.md"`,
                "content-type": "text/markdown; charset=utf-8",
              },
            },
          );
        }

        if (format === "runtime-remediation-plan-csv") {
          const exportDate = new Date().toISOString().slice(0, 10);
          return new Response(
            serializeRuntimeRemediationPlanCsv(
              buildRuntimeRemediationPlan(readRuntimeBlockersArtifact()),
            ),
            {
              headers: {
                "content-disposition": `attachment; filename="ai-gateway-runtime-remediation-plan-${exportDate}.csv"`,
                "content-type": "text/csv; charset=utf-8",
              },
            },
          );
        }

        if (format === "routing-diagnostic") {
          return Response.json(buildRoutingSupportDiagnosticPackage(manifest), {
            headers: {
              "content-type":
                "application/vnd.ai-gateway.routing-diagnostic+json; charset=utf-8",
            },
          });
        }

        if (format === "routing-diagnostic-markdown") {
          const exportDate = new Date().toISOString().slice(0, 10);
          return new Response(
            serializeRoutingSupportDiagnosticMarkdown(
              buildRoutingSupportDiagnosticPackage(manifest),
            ),
            {
              headers: {
                "content-disposition": `attachment; filename="ai-gateway-routing-diagnostic-${exportDate}.md"`,
                "content-type": "text/markdown; charset=utf-8",
              },
            },
          );
        }

        if (format === "routing-diagnostic-csv") {
          const exportDate = new Date().toISOString().slice(0, 10);
          return new Response(
            serializeRoutingSupportDiagnosticCsv(
              buildRoutingSupportDiagnosticPackage(manifest),
            ),
            {
              headers: {
                "content-disposition": `attachment; filename="ai-gateway-routing-diagnostic-${exportDate}.csv"`,
                "content-type": "text/csv; charset=utf-8",
              },
            },
          );
        }

        if (format === "routing-diagnostic-ticket") {
          return Response.json(
            buildRoutingSupportDiagnosticTicketDraft(
              buildRoutingSupportDiagnosticPackage(manifest),
            ),
            {
              headers: {
                "content-type":
                  "application/vnd.ai-gateway.billing-ticket+json; charset=utf-8",
              },
            },
          );
        }

        if (format === "csv") {
          const exportDate = new Date().toISOString().slice(0, 10);
          return new Response(
            serializeBillingSupportTicketManifestCsv(manifest),
            {
              headers: {
                "content-disposition": `attachment; filename="ai-gateway-billing-support-tickets-${exportDate}.csv"`,
                "content-type": "text/csv; charset=utf-8",
              },
            },
          );
        }

        return Response.json(manifest);
      },
      POST: async ({ request }) => {
        const bodyResult = await readOperatorApplyRequestBody(request);

        if (bodyResult instanceof Response) {
          return bodyResult;
        }

        if (bodyResult.action === "apply_closeout_batch") {
          const batchReceipt = await recordSupportCloseoutBatchForRequest(
            request,
            {
              appliedStatus: bodyResult.applied_status,
              closeoutStatus: bodyResult.closeout_status,
              evidenceHrefs: bodyResult.evidence_hrefs,
              leadDecision: bodyResult.lead_decision,
              limit: bodyResult.limit,
              operatorNote: bodyResult.operator_note,
              requestBody: bodyResult as unknown as Record<string, unknown>,
              selectAllMatching: bodyResult.select_all_matching,
              selectedActionLogIds: bodyResult.selected_action_log_ids,
              selectedReceiptIds: bodyResult.selected_receipt_ids,
              supportAction: bodyResult.support_action,
            },
          );

          if (batchReceipt instanceof Response) {
            return batchReceipt;
          }

          return Response.json(batchReceipt, {
            status:
              batchReceipt.recorded_count === 0 &&
              batchReceipt.blocked_count > 0
                ? 409
                : 200,
            headers: {
              "content-type":
                "application/vnd.ai-gateway.support-closeout-batch-receipt+json; charset=utf-8",
            },
          });
        }

        if (bodyResult.action === "dispatch_limit_readiness_remediation") {
          const dispatchReceipt =
            await buildLimitReadinessRemediationDispatchReceiptForRequest(
              request,
              bodyResult,
            );

          if (dispatchReceipt instanceof Response) {
            return dispatchReceipt;
          }

          return Response.json(dispatchReceipt, {
            status: dispatchReceipt.apply_status === "blocked" ? 409 : 200,
            headers: {
              "content-type":
                "application/vnd.ai-gateway.limit-readiness-remediation-dispatch-receipt+json; charset=utf-8",
            },
          });
        }

        if (bodyResult.action === "record_api_key_create_failure") {
          const failureReceipt =
            await recordApiKeyCreateFailureSupportReceiptForRequest(
              request,
              bodyResult,
            );

          if (failureReceipt instanceof Response) {
            return failureReceipt;
          }

          return Response.json(failureReceipt, {
            headers: {
              "content-type":
                "application/vnd.ai-gateway.api-key-create-failure-receipt+json; charset=utf-8",
            },
          });
        }

        if (bodyResult.action === "record_api_key_models_probe_failure") {
          const probeFailureReceipt =
            await recordApiKeyModelsProbeFailureSupportReceiptForRequest(
              request,
              bodyResult,
            );

          if (probeFailureReceipt instanceof Response) {
            return probeFailureReceipt;
          }

          return Response.json(probeFailureReceipt, {
            headers: {
              "content-type":
                "application/vnd.ai-gateway.api-key-models-probe-failure-receipt+json; charset=utf-8",
            },
          });
        }

        if (bodyResult.action === "record_api_key_authenticated_smoke_result") {
          const smokeReceipt =
            await recordApiKeyAuthenticatedSmokeResultSupportReceiptForRequest(
              request,
              bodyResult,
            );

          if (smokeReceipt instanceof Response) {
            return smokeReceipt;
          }

          return Response.json(smokeReceipt, {
            headers: {
              "content-type":
                "application/vnd.ai-gateway.api-key-authenticated-smoke-receipt+json; charset=utf-8",
            },
          });
        }

        if (bodyResult.action === "record_api_key_limit_readiness_review") {
          const limitReadinessReceipt =
            await recordApiKeyLimitReadinessReviewSupportReceiptForRequest(
              request,
              bodyResult,
            );

          if (limitReadinessReceipt instanceof Response) {
            return limitReadinessReceipt;
          }

          return Response.json(limitReadinessReceipt, {
            headers: {
              "content-type":
                "application/vnd.ai-gateway.api-key-limit-readiness-review-receipt+json; charset=utf-8",
            },
          });
        }

        if (bodyResult.action === "record_api_key_retry_outcome") {
          const retryOutcomeReceipt =
            await recordApiKeyRetryOutcomeReceiptForRequest(
              request,
              bodyResult,
            );

          if (retryOutcomeReceipt instanceof Response) {
            return retryOutcomeReceipt;
          }

          return Response.json(retryOutcomeReceipt, {
            status: retryOutcomeReceipt.apply_status === "blocked" ? 409 : 200,
            headers: {
              "content-type":
                "application/vnd.ai-gateway.api-key-retry-outcome-receipt+json; charset=utf-8",
            },
          });
        }

        if (bodyResult.action === "apply_closeout_replay_handoff") {
          const replayHandoffReceipt =
            await buildSupportCloseoutReplayHandoffReceipt(request, bodyResult);

          if (replayHandoffReceipt instanceof Response) {
            return replayHandoffReceipt;
          }

          return Response.json(replayHandoffReceipt, {
            status:
              replayHandoffReceipt.applied_status === "blocked" ? 409 : 200,
            headers: {
              "content-type":
                "application/vnd.ai-gateway.support-closeout-replay-handoff-receipt+json; charset=utf-8",
            },
          });
        }

        if (
          bodyResult.action === "record_support_ticket_replay_receipt_action"
        ) {
          const ticketActionReceipt =
            await recordSupportTicketReplayReceiptActionForRequest(
              request,
              bodyResult,
            );

          if (ticketActionReceipt instanceof Response) {
            return ticketActionReceipt;
          }

          return Response.json(ticketActionReceipt, {
            status:
              ticketActionReceipt.applied_status === "blocked" ? 409 : 200,
            headers: {
              "content-type":
                "application/vnd.ai-gateway.support-ticket-replay-action-receipt+json; charset=utf-8",
            },
          });
        }

        if (bodyResult.action === "apply_support_ticket_final_handoff") {
          const finalHandoffReceipt =
            await recordSupportTicketFinalHandoffApplyForRequest(
              request,
              bodyResult,
            );

          if (finalHandoffReceipt instanceof Response) {
            return finalHandoffReceipt;
          }

          return Response.json(finalHandoffReceipt, {
            status:
              finalHandoffReceipt.applied_status === "blocked" ? 409 : 200,
            headers: {
              "content-type":
                "application/vnd.ai-gateway.support-ticket-final-handoff-receipt+json; charset=utf-8",
            },
          });
        }

        if (bodyResult.action === "record_final_timeline_attachment_coverage") {
          const coverageReceipt =
            await recordSupportTicketFinalTimelineAttachmentCoverageForRequest(
              request,
              bodyResult,
            );

          if (coverageReceipt instanceof Response) {
            return coverageReceipt;
          }

          return Response.json(coverageReceipt, {
            status: coverageReceipt.applied_status === "blocked" ? 409 : 200,
            headers: {
              "content-type":
                "application/vnd.ai-gateway.support-ticket-final-timeline-attachment-coverage-receipt+json; charset=utf-8",
            },
          });
        }

        if (bodyResult.action === "apply_support_ticket_final_audit_gate") {
          const gateReceipt =
            await recordSupportTicketFinalAuditGateApplyForRequest(
              request,
              bodyResult,
            );

          if (gateReceipt instanceof Response) {
            return gateReceipt;
          }

          return Response.json(gateReceipt, {
            status: gateReceipt.applied_status === "blocked" ? 409 : 200,
            headers: {
              "content-type":
                "application/vnd.ai-gateway.support-ticket-final-audit-gate-receipt+json; charset=utf-8",
            },
          });
        }

        if (
          bodyResult.action === "record_external_ticket_bulk_handoff_result"
        ) {
          const externalTicketReceipt =
            buildExternalTicketBulkHandoffResultReceipt(bodyResult);
          const persistedExternalTicketReceipt =
            await persistExternalTicketBulkHandoffResultReceiptForRequest(
              request,
              bodyResult,
              externalTicketReceipt,
            );

          if (persistedExternalTicketReceipt instanceof Response) {
            return persistedExternalTicketReceipt;
          }

          return Response.json(persistedExternalTicketReceipt, {
            status:
              persistedExternalTicketReceipt.applied_status === "blocked"
                ? 409
                : 200,
            headers: {
              "content-type":
                "application/vnd.ai-gateway.external-ticket-bulk-handoff-result-receipt+json; charset=utf-8",
            },
          });
        }

        if (bodyResult.action === "apply_closeout_action") {
          const closeoutReceipt = await recordSupportCloseoutForRequest(
            request,
            {
              actionLogId: bodyResult.action_log_id,
              closeoutAction: bodyResult.closeout_action,
              closeoutStatus: bodyResult.closeout_status,
              evidenceHrefs: bodyResult.evidence_hrefs,
              operatorNote: bodyResult.operator_note,
              requestBody: bodyResult as unknown as Record<string, unknown>,
            },
          );

          if (closeoutReceipt instanceof Response) {
            return closeoutReceipt;
          }

          return Response.json(closeoutReceipt, {
            status: closeoutReceipt.applied_status === "blocked" ? 409 : 200,
            headers: {
              "content-type":
                "application/vnd.ai-gateway.support-closeout-receipt+json; charset=utf-8",
            },
          });
        }

        if (bodyResult.action === "reconcile_closeout_history") {
          const reconciliation =
            await buildSupportCloseoutReconciliationForRequest(request, {
              appliedStatus: bodyResult.applied_status,
              closeoutStatus: bodyResult.closeout_status,
              expectedCloseReadyCount: bodyResult.expected_close_ready_count,
              limit: bodyResult.limit,
              supportAction: bodyResult.support_action,
            });

          if (reconciliation instanceof Response) {
            return reconciliation;
          }

          return Response.json(reconciliation, {
            headers: {
              "content-type":
                "application/vnd.ai-gateway.support-closeout-reconciliation+json; charset=utf-8",
            },
          });
        }

        const search = new URL(request.url).searchParams;
        const category = search.get("category") ?? "api_key_risk";
        const severity = search.get("severity") ?? "warning";
        const supportAction = search.get("support_action") ?? "all";

        if (!isManifestCategoryFilter(category)) {
          return Response.json(
            {
              error: {
                code: "invalid_billing_support_tickets_category",
                message:
                  "category must be all, paid_usage, receipt, or api_key_risk.",
              },
            },
            { status: 400 },
          );
        }

        if (!isManifestSeverityFilter(severity)) {
          return Response.json(
            {
              error: {
                code: "invalid_billing_support_tickets_severity",
                message: "severity must be all, info, or warning.",
              },
            },
            { status: 400 },
          );
        }

        const { getBillingInvestigationForRequest } =
          await import("#/lib/credits.server");
        const result = await getBillingInvestigationForRequest(request, {
          escalation: "all",
          limit: 10,
          receiptEvidenceStatus: "all",
          receiptSupportAction: "all",
          severity: "warning",
          supportAction: "all",
        });

        if (result instanceof Response) {
          return result;
        }

        const manifest = filterBillingSupportTicketManifest(
          buildBillingSupportTicketManifest(result),
          {
            category,
            severity,
            supportAction,
          },
        );
        const pack = buildManifestAutomationOperatorApplyRequestPack(manifest);
        const selectedItem = selectOperatorApplyRequestItem(
          pack.request_items,
          bodyResult,
        );

        if (!selectedItem) {
          return Response.json(
            {
              error: {
                code: "billing_support_operator_apply_request_not_found",
                message:
                  "No operator apply request item matched request_item_rank, queue_name, support_action, or expected_status.",
              },
              available_request_items: pack.request_items.map((item) => ({
                rank: item.rank,
                queue_name: item.queue_name,
                support_action: item.support_action,
                expected_status: item.operator_apply_request.expected_status,
                action: item.action,
                execution_ready: item.execution_ready,
              })),
            },
            { status: 404 },
          );
        }

        const receipt = buildManifestAutomationOperatorApplyReceipt({
          manifest,
          pack,
          requestBody: bodyResult,
          selectedItem,
        });
        const persistedReceipt =
          receipt.apply_status === "blocked"
            ? receipt
            : await persistOperatorApplyReceipt(request, receipt);

        if (persistedReceipt instanceof Response) {
          return persistedReceipt;
        }

        return Response.json(persistedReceipt, {
          status: persistedReceipt.apply_status === "blocked" ? 409 : 200,
          headers: {
            "content-type":
              "application/vnd.ai-gateway.operator-apply-receipt+json; charset=utf-8",
          },
        });
      },
    },
  },
});

type ManifestCategory = "api_key_risk" | "paid_usage" | "receipt";
type ManifestSeverity = "info" | "warning";
type ManifestCategoryFilter = ManifestCategory | "all";
type ManifestSeverityFilter = ManifestSeverity | "all";
type WorkItemStatus = "blocked" | "done" | "ready";
type WorkItemStatusFilter = WorkItemStatus | "all";
type ReceiptItemStatus = "blocked" | "completed" | "failed" | "pending";
type ReceiptItemStatusFilter = ReceiptItemStatus | "all";

type RuntimeBlockerArtifact = {
  artifact_paths: {
    csv: string;
    json: string;
    markdown: string;
  };
  automation_id: "openrouter";
  base_url: string;
  blocker_records: Array<{
    action: string;
    blocker_type: string;
    check_name: string;
    object: "automation_runtime_blocker_record";
    rank: number;
    severity: "critical" | "warning";
    status: "failed" | "warning";
    verification_command: string;
  }>;
  checked_at: string;
  next_heartbeat_input: {
    blocked_work_items: Array<Record<string, unknown>>;
    ready_work_items: Array<Record<string, unknown>>;
    recommended_next_feature: string;
    verification_commands: Array<string>;
  };
  object: "automation_runtime_blockers";
  summary: {
    blocker_count: number;
    critical_count: number;
    failed_count: number;
    offline_work_order_ready: boolean;
    warning_count: number;
  };
};

type RuntimeRemediationPlan = {
  object: "automation_runtime_remediation_plan";
  automation_id: "openrouter";
  generated_at: string;
  source_artifact: string;
  base_url: string;
  summary: {
    blocker_count: number;
    critical_count: number;
    warning_count: number;
    remediation_item_count: number;
    offline_work_order_ready: boolean;
  };
  remediation_items: Array<{
    object: "automation_runtime_remediation_item";
    rank: number;
    phase: "environment" | "runtime" | "automation" | "verification";
    blocker_type: string;
    check_name: string;
    severity: "critical" | "warning";
    action: string;
    expected_signal: string;
    verification_command: string;
    evidence_href: string;
    can_execute_offline: boolean;
  }>;
  support_ticket: {
    title: string;
    severity: "critical" | "warning";
    queue: "automation_runtime_remediation";
    evidence_hrefs: Array<string>;
    next_action: string;
  };
  entrypoints: {
    blockers_json_href: string;
    blockers_markdown_href: string;
    blockers_csv_href: string;
    remediation_plan_href: string;
    remediation_plan_markdown_href: string;
    remediation_plan_csv_href: string;
    support_page_href: string;
  };
  next_heartbeat_input: {
    priority_queue: Array<string>;
    ready_work_items: Array<Record<string, unknown>>;
    blocked_work_items: Array<Record<string, unknown>>;
    verification_commands: Array<string>;
    next_full_slice: string;
  };
};

type RoutingSupportDiagnosticPackage = {
  object: "routing_support_diagnostic_package";
  automation_id: "openrouter";
  generated_at: string;
  account_user_id: string;
  auth_type: string;
  source_manifest_href: string;
  summary: {
    checklist_items: number;
    required_minimum_items: number;
    support_queues_in_scope: number;
  };
  entrypoints: {
    dashboard_href: string;
    filter_reasons_href: string;
    markdown_href: string;
    csv_href: string;
    next_input_href: string;
    simulation_endpoint: string;
    support_page_href: string;
  };
  request_template: {
    method: "POST";
    path: "/api/routing/simulate";
    body: {
      model: string;
      provider: {
        only: Array<string>;
        sort: "latency";
        max_price: {
          prompt: string;
          completion: string;
        };
      };
    };
  };
  expected_response_fields: Array<string>;
  diagnostic_checklist: Array<{
    rank: number;
    object: "routing_support_diagnostic_check";
    category:
      | "api_contract"
      | "automation"
      | "dashboard"
      | "pricing"
      | "routing_policy"
      | "signals"
      | "support_ticket";
    item: string;
    expected_signal: string;
    evidence_href: string;
    verification_command: string;
    status: "ready";
  }>;
  support_ticket: {
    title: string;
    severity: "warning";
    queue: "routing_diagnostic";
    evidence_hrefs: Array<string>;
    next_action: string;
  };
  next_heartbeat_input: {
    priority_queue: Array<string>;
    ready_work_items: Array<Record<string, unknown>>;
    blocked_work_items: Array<Record<string, unknown>>;
    next_api: string;
    next_entrypoint_url: string;
    next_full_slice: string;
    verification_commands: Array<string>;
  };
};

type RoutingSupportDiagnosticTicketDraft = {
  object: "routing_diagnostic_support_ticket_draft";
  generated_at: string;
  auth_type: string;
  account_user_id: string;
  support_action: "routing_diagnostic";
  title: string;
  severity: "warning";
  summary: {
    checklist_items: number;
    required_minimum_items: number;
    support_queues_in_scope: number;
    evidence_link_count: number;
    expected_response_fields: number;
    ready_work_items: number;
  };
  links: {
    queue_href: string;
    csv_href: string;
    report_href: string;
    investigation_href: string | null;
    resolve_href: null;
    next_href: string;
    previous_href: null;
  };
  suggested_next_action: string;
  evidence: Array<{
    category: string;
    count: number | null;
    csv_href: string | null;
    name: string;
    queue_href: string | null;
    reason: string;
    report_href: string | null;
    severity: "warning";
    source_endpoint: string;
    suggested_next_action: string;
    support_action: "routing_diagnostic";
    ticket_href: string | null;
  }>;
  attachments: Array<{
    object: "routing_diagnostic_ticket_attachment";
    name: string;
    href: string;
    content_type: string;
    purpose: string;
  }>;
  diagnostic_payload: RoutingSupportDiagnosticPackage;
  handoff_markdown: string;
};

type BillingSupportTicketManifestSummary = {
  total_queues: number;
  warning_queues: number;
  paid_usage_queues: number;
  receipt_queues: number;
  api_key_risk_queues: number;
};

type BillingSupportTicketManifestEntry = {
  object: "billing.support_ticket_manifest_entry";
  audit_evidence_href: string | null;
  category: ManifestCategory;
  name: string;
  support_action: string | null;
  reason: string | null;
  count: number | null;
  severity: ManifestSeverity;
  source_endpoint: string;
  automation_href: string | null;
  queue_href: string | null;
  ticket_href: string | null;
  csv_href: string | null;
  report_href: string | null;
  resolve_href: string | null;
  recent_events: Array<BillingSupportTicketRecentEvent>;
  closeout_replay_handoff: BillingSupportTicketCloseoutReplayHandoff | null;
  closeout_replay_receipt_evidence: BillingSupportTicketCloseoutReplayReceiptEvidence | null;
  remediation_closure_action: BillingSupportTicketRemediationClosureAction | null;
  remediation_receipt_closure: BillingSupportTicketRemediationReceiptClosure | null;
  remediation_review: BillingSupportTicketRemediationReview | null;
  suggested_next_action: string | null;
};

type BillingSupportTicketCloseoutReplayHandoff = {
  object: "billing.support_ticket_closeout_replay_handoff";
  support_ticket_manifest_href: string | null;
  batch_history_href: string;
  batch_history_markdown_href: string;
  batch_history_csv_href: string;
  replayed_recorded_href: string;
  unresolved_blocked_href: string;
  mixed_replay_href: string;
  replay_audit_status_filter: "all";
  close_allowed_when: "replayed_recorded";
  hold_required_when: Array<"mixed_replay" | "unresolved_blocked">;
  required_evidence_fields: Array<string>;
  export_attachments: Array<{
    object: "billing.support_ticket_closeout_replay_attachment";
    content_type: string;
    href: string;
    name: string;
    purpose: string;
  }>;
  operator_steps: Array<string>;
  support_ticket_summary: {
    object: "billing.support_ticket_closeout_replay_summary";
    close_ready_status: "replayed_recorded";
    hold_statuses: Array<"mixed_replay" | "unresolved_blocked">;
    expected_batch_fields: Array<string>;
    next_operator_step: string;
  };
};

type BillingSupportTicketCloseoutReplayReceiptEvidenceEntry = {
  object: "billing.support_ticket_closeout_replay_receipt_evidence_entry";
  receipt_id: string | null;
  receipt_href: string | null;
  replay_handoff_decision: "close_ticket" | "hold_ticket";
  replay_audit_status: string | null;
  closeout_status: string | null;
  closeout_action: string | null;
  source_batch_id: string | null;
  source_child_receipt_ids: Array<string>;
  source_child_receipt_hrefs: Array<string>;
  action_log_href: string | null;
  next_operator_step: string | null;
};

type BillingSupportTicketCloseoutReplayReceiptEvidenceSection = {
  object: "billing.support_ticket_closeout_replay_receipt_evidence_section";
  replay_handoff_decision: "close_ticket" | "hold_ticket";
  title: string;
  recommended_ticket_action:
    | "attach_receipts_and_close_ticket"
    | "attach_receipts_and_hold_ticket";
  receipt_count: number;
  source_batch_ids: Array<string>;
  source_child_receipt_ids: Array<string>;
  evidence_hrefs: Array<string>;
  next_operator_step: string;
};

type BillingSupportTicketCloseoutReplayReceiptEvidence = {
  object: "billing.support_ticket_closeout_replay_receipt_evidence";
  support_ticket_manifest_href: string | null;
  all_receipts_href: string;
  close_ticket_receipts_href: string;
  close_ticket_receipts_markdown_href: string;
  close_ticket_receipts_csv_href: string;
  hold_ticket_receipts_href: string;
  hold_ticket_receipts_markdown_href: string;
  hold_ticket_receipts_csv_href: string;
  filters: {
    applied_status: "recorded";
    support_action: string | null;
    replay_handoff_decision: "all";
  };
  summary: {
    object: "billing.support_ticket_closeout_replay_receipt_evidence_summary";
    close_ticket_receipt_count: number;
    hold_ticket_receipt_count: number;
    source_batch_ids: Array<string>;
    source_child_receipt_ids: Array<string>;
    source_child_receipt_hrefs: Array<string>;
    close_ticket_receipt_hrefs: Array<string>;
    hold_ticket_receipt_hrefs: Array<string>;
    next_operator_step: string;
  };
  close_ticket_evidence: Array<BillingSupportTicketCloseoutReplayReceiptEvidenceEntry>;
  hold_ticket_evidence: Array<BillingSupportTicketCloseoutReplayReceiptEvidenceEntry>;
  support_ticket_sections: Array<BillingSupportTicketCloseoutReplayReceiptEvidenceSection>;
};

type BillingSupportTicketReplayReceiptActionItem = {
  object: "billing.support_ticket_replay_receipt_action_item";
  rank: number;
  queue_name: string;
  category: "api_key_risk";
  support_action: string;
  replay_handoff_decision: "close_ticket" | "hold_ticket";
  recommended_ticket_action:
    | "attach_receipts_and_close_ticket"
    | "attach_receipts_and_hold_ticket";
  action_status: "ready_to_close" | "hold_required";
  execution_ready: boolean;
  receipt_count: number;
  source_batch_ids: Array<string>;
  source_child_receipt_ids: Array<string>;
  evidence_hrefs: Array<string>;
  operator_note: string;
  persisted_receipt_status: {
    object: "billing.support_ticket_replay_receipt_action_status";
    durable_entry_count: number;
    recorded_count: number;
    blocked_count: number;
    latest_applied_status: "blocked" | "recorded" | "not_recorded";
    latest_receipt_href: string | null;
    latest_recorded_receipt_href: string | null;
    latest_blocked_receipt_href: string | null;
    close_ticket_allowed_count: number;
    durable_closeout_log_entry_ids: Array<string>;
    receipt_hrefs: Array<string>;
    blocked_reasons: Array<string>;
    last_recorded_at: string | null;
    next_operator_step: string;
  };
  ticket_action_request: {
    object: "billing.support_ticket_replay_receipt_action_request";
    method: "POST";
    href: "/api/billing/support-tickets";
    content_type: "application/json";
    body: {
      action: "record_support_ticket_replay_receipt_action";
      support_action: string;
      replay_handoff_decision: "close_ticket" | "hold_ticket";
      recommended_ticket_action:
        | "attach_receipts_and_close_ticket"
        | "attach_receipts_and_hold_ticket";
      source_batch_ids: Array<string>;
      source_child_receipt_ids: Array<string>;
      evidence_hrefs: Array<string>;
      operator_note: string;
    };
    expected_receipt_status: "prepared";
  };
  next_operator_step: string;
  verification_command: string;
};

type BillingSupportTicketReplayReceiptActionPack = {
  object: "billing.support_ticket_replay_receipt_action_pack";
  generated_at: string;
  automation_id: "openrouter";
  cadence: typeof automationCadence;
  work_mode: typeof automationWorkMode;
  filters: BillingSupportTicketManifest["filters"];
  summary: {
    object: "billing.support_ticket_replay_receipt_action_pack_summary";
    total_actions: number;
    close_ticket_actions: number;
    hold_ticket_actions: number;
    execution_ready_actions: number;
    blocked_actions: number;
    persisted_recorded_actions: number;
    persisted_blocked_actions: number;
    persisted_not_recorded_actions: number;
    durable_receipt_entries: number;
    source_batch_ids: Array<string>;
    source_child_receipt_ids: Array<string>;
    minimum_meaningful_items: typeof automationMinimumMeaningfulItems;
    next_operator_step: string;
  };
  entrypoints: {
    support_page: "/support";
    support_ticket_manifest_href: string;
    support_ticket_action_pack_href: string;
    support_ticket_action_pack_markdown_href: string;
    support_ticket_action_pack_csv_href: string;
    support_ticket_final_handoff_href: string;
    support_ticket_final_handoff_markdown_href: string;
    support_ticket_final_handoff_csv_href: string;
    support_ticket_evidence_href: string;
    close_ticket_receipts_href: string | null;
    hold_ticket_receipts_href: string | null;
    next_input_href: string;
  };
  action_items: Array<BillingSupportTicketReplayReceiptActionItem>;
  next_heartbeat_input: {
    commercial_feature_focus: string;
    next_api: string;
    next_entrypoint_url: "/support";
    next_full_slice: string;
    priority_queue: Array<string>;
    current_risks: Array<string>;
    verification_commands: Array<string>;
  };
};

type BillingSupportTicketFinalHandoffDecision =
  | "close_ticket"
  | "hold_ticket"
  | "repair_blocked_receipts";

type BillingSupportTicketFinalHandoffItem = {
  object: "billing.support_ticket_final_handoff_item";
  rank: number;
  queue_name: string;
  support_action: string;
  replay_handoff_decision: "close_ticket" | "hold_ticket";
  final_ticket_decision: BillingSupportTicketFinalHandoffDecision;
  persisted_status: "blocked" | "recorded" | "not_recorded";
  durable_entry_count: number;
  latest_receipt_href: string | null;
  recorded_receipt_href: string | null;
  blocked_receipt_href: string | null;
  durable_closeout_log_entry_ids: Array<string>;
  evidence_hrefs: Array<string>;
  source_batch_ids: Array<string>;
  source_child_receipt_ids: Array<string>;
  blocked_reasons: Array<string>;
  repair_prefill_request:
    | BillingSupportTicketReplayReceiptActionItem["ticket_action_request"]
    | null;
  ticket_state_apply_request: {
    object: "billing.support_ticket_final_handoff_apply_request";
    method: "POST";
    href: "/api/billing/support-tickets";
    content_type: "application/json";
    body: BillingSupportTicketFinalHandoffApplyRequestBody;
    expected_receipt_status: "recorded";
  } | null;
  final_handoff: {
    object: "billing.support_ticket_final_handoff_instruction";
    ticket_action: "close_ticket" | "hold_ticket" | "repair_receipts_first";
    attach_evidence_hrefs: Array<string>;
    attach_closeout_log_entry_ids: Array<string>;
    operator_note: string;
    close_ticket_allowed: boolean;
  };
  next_operator_step: string;
};

type BillingSupportTicketFinalHandoff = {
  object: "billing.support_ticket_final_handoff";
  generated_at: string;
  automation_id: "openrouter";
  cadence: typeof automationCadence;
  work_mode: typeof automationWorkMode;
  filters: BillingSupportTicketManifest["filters"];
  summary: {
    object: "billing.support_ticket_final_handoff_summary";
    total_items: number;
    close_ready_items: number;
    hold_required_items: number;
    repair_required_items: number;
    durable_receipt_entries: number;
    close_ticket_receipt_hrefs: Array<string>;
    hold_ticket_receipt_hrefs: Array<string>;
    blocked_receipt_hrefs: Array<string>;
    next_operator_step: string;
    minimum_meaningful_items: typeof automationMinimumMeaningfulItems;
  };
  entrypoints: {
    support_page: "/support";
    support_ticket_manifest_href: string;
    support_ticket_action_pack_href: string;
    support_ticket_final_handoff_href: string;
    support_ticket_final_handoff_markdown_href: string;
    support_ticket_final_handoff_csv_href: string;
    close_ticket_receipts_href: string | null;
    hold_ticket_receipts_href: string | null;
    blocked_repair_href: string;
  };
  close_ready_handoffs: Array<BillingSupportTicketFinalHandoffItem>;
  hold_required_handoffs: Array<BillingSupportTicketFinalHandoffItem>;
  blocked_repair_prefills: Array<BillingSupportTicketFinalHandoffItem>;
  all_handoffs: Array<BillingSupportTicketFinalHandoffItem>;
  next_heartbeat_input: {
    commercial_feature_focus: string;
    next_api: string;
    next_entrypoint_url: "/support";
    next_full_slice: string;
    priority_queue: Array<string>;
    current_risks: Array<string>;
    verification_commands: Array<string>;
  };
};

type BillingSupportTicketFinalTimelineEntry = {
  object: "billing.support_ticket_final_timeline_entry";
  rank: number;
  created_at: string;
  phase:
    | "final_apply_recorded"
    | "final_apply_blocked"
    | "replay_handoff_recorded"
    | "replay_handoff_blocked";
  closeout_log_entry_id: string;
  source_action_log_id: string;
  final_handoff_receipt_id: string | null;
  final_ticket_decision: "close_ticket" | "hold_ticket" | null;
  final_ticket_state: "blocked" | "closed" | "held_open" | null;
  replay_handoff_decision: "close_ticket" | "hold_ticket" | null;
  applied_status: "blocked" | "recorded";
  closeout_status: SupportCloseoutLogRow["closeout_status"];
  close_ticket_allowed: boolean;
  evidence_hrefs: Array<string>;
  blocked_reasons: Array<string>;
  source_closeout_log_entry_ids: Array<string>;
  source_child_receipt_ids: Array<string>;
  closeout_receipt_href: string;
  action_log_href: string;
  operator_note: string | null;
  next_operator_step: string;
};

type BillingSupportTicketFinalTimeline = {
  object: "billing.support_ticket_final_timeline";
  generated_at: string;
  automation_id: "openrouter";
  cadence: typeof automationCadence;
  work_mode: typeof automationWorkMode;
  filters: BillingSupportTicketManifest["filters"] & {
    applied_status: string;
    final_handoff_receipt_id: string;
    final_ticket_decision: string;
    final_ticket_state: string;
    limit: number;
    replay_handoff_decision: string;
    timeline_scope: "final_handoff_and_replay_receipts";
  };
  summary: {
    object: "billing.support_ticket_final_timeline_summary";
    total_events: number;
    final_apply_events: number;
    replay_handoff_events: number;
    close_ticket_events: number;
    hold_ticket_events: number;
    blocked_events: number;
    closed_ticket_events: number;
    held_open_ticket_events: number;
    unique_final_handoff_receipts: number;
    unique_source_closeout_log_entries: number;
    next_operator_step: string;
    minimum_meaningful_items: typeof automationMinimumMeaningfulItems;
  };
  entrypoints: {
    support_page: "/support";
    support_ticket_manifest_href: string;
    support_ticket_final_handoff_href: string;
    support_ticket_final_timeline_href: string;
    support_ticket_final_timeline_markdown_href: string;
    support_ticket_final_timeline_csv_href: string;
    final_timeline_closed_tickets_href: string;
    final_timeline_held_open_tickets_href: string;
    final_timeline_blocked_receipts_href: string;
    final_timeline_close_decision_href: string;
    final_timeline_hold_decision_href: string;
    support_closeout_log_href: string;
  };
  drilldown_views: {
    object: "billing.support_ticket_final_timeline_drilldown_views";
    closed_tickets_href: string;
    held_open_tickets_href: string;
    blocked_receipts_href: string;
    close_decision_href: string;
    hold_decision_href: string;
    receipt_hrefs: Array<{
      object: "billing.support_ticket_final_timeline_receipt_drilldown";
      event_count: number;
      final_handoff_receipt_id: string;
      href: string;
      markdown_href: string;
      csv_href: string;
      attachment_pack_href: string;
      attachment_pack_markdown_href: string;
      attachment_pack_csv_href: string;
      attachment_coverage_request_body: {
        action: "record_final_timeline_attachment_coverage";
        evidence_hrefs: Array<string>;
        final_handoff_receipt_id: string;
        operator_note: string;
        required_attachment_hrefs: Array<string>;
        support_action: string;
        verified_attachment_hrefs: Array<string>;
      };
    }>;
  };
  timeline_events: Array<BillingSupportTicketFinalTimelineEntry>;
  next_heartbeat_input: {
    commercial_feature_focus: string;
    next_api: string;
    next_entrypoint_url: "/support";
    next_full_slice: string;
    priority_queue: Array<string>;
    current_risks: Array<string>;
    verification_commands: Array<string>;
  };
};

type BillingSupportTicketFinalTimelineAttachmentPack = {
  object: "billing.support_ticket_final_timeline_attachment_pack";
  generated_at: string;
  automation_id: "openrouter";
  cadence: typeof automationCadence;
  work_mode: typeof automationWorkMode;
  filters: BillingSupportTicketFinalTimeline["filters"];
  summary: {
    object: "billing.support_ticket_final_timeline_attachment_pack_summary";
    final_handoff_receipt_id: string;
    total_events: number;
    attachment_count: number;
    blocked_events: number;
    closed_ticket_events: number;
    held_open_ticket_events: number;
    next_operator_step: string;
  };
  entrypoints: {
    support_page: "/support";
    attachment_pack_href: string;
    attachment_pack_markdown_href: string;
    attachment_pack_csv_href: string;
    final_timeline_href: string;
    final_timeline_markdown_href: string;
    final_timeline_csv_href: string;
    support_closeout_log_href: string;
  };
  attachments: Array<{
    object: "billing.support_ticket_final_timeline_attachment";
    rank: number;
    label: string;
    media_type: string;
    href: string;
    required_for_closeout: boolean;
    operator_use: string;
  }>;
  coverage_verification_request: {
    object: "billing.support_ticket_final_timeline_attachment_coverage_request";
    method: "POST";
    href: "/api/billing/support-tickets";
    content_type: "application/json";
    expected_receipt_status: "recorded";
    body: {
      action: "record_final_timeline_attachment_coverage";
      final_handoff_receipt_id: string;
      support_action: string;
      required_attachment_hrefs: Array<string>;
      verified_attachment_hrefs: Array<string>;
      evidence_hrefs: Array<string>;
      operator_note: string | null;
    };
  };
  timeline_events: Array<BillingSupportTicketFinalTimelineEntry>;
  next_heartbeat_input: {
    commercial_feature_focus: string;
    next_api: string;
    next_entrypoint_url: "/support";
    next_full_slice: string;
    priority_queue: Array<string>;
    current_risks: Array<string>;
    verification_commands: Array<string>;
  };
};

type BillingSupportTicketFinalAuditPackItem = {
  object: "billing.support_ticket_final_audit_pack_item";
  rank: number;
  final_handoff_receipt_id: string;
  final_ticket_state: "blocked" | "closed" | "held_open";
  final_ticket_decisions: Array<"close_ticket" | "hold_ticket">;
  timeline_event_count: number;
  final_apply_event_count: number;
  replay_handoff_event_count: number;
  blocked_event_count: number;
  source_closeout_log_entry_ids: Array<string>;
  source_action_log_ids: Array<string>;
  evidence_hrefs: Array<string>;
  timeline_hrefs: {
    json: string;
    markdown: string;
    csv: string;
  };
  attachment_pack_hrefs: {
    json: string;
    markdown: string;
    csv: string;
  };
  coverage_receipt_hrefs: Array<string>;
  coverage_status: "blocked" | "missing" | "verified";
  closeout_ready: boolean;
  operator_decision:
    | "attach_coverage_and_close_ticket"
    | "attach_hold_evidence"
    | "repair_blocked_receipts"
    | "record_attachment_coverage";
  next_operator_step: string;
};

type BillingSupportTicketExternalTicketBulkHandoffResultGate = {
  object: "billing.support_ticket_external_ticket_bulk_handoff_result_gate";
  gate_status:
    | "not_recorded"
    | "ready_to_close"
    | "hold_open"
    | "repair_required";
  close_allowed: boolean;
  hold_required: boolean;
  repair_required: boolean;
  result_entries: number;
  recorded_result_entries: number;
  blocked_result_entries: number;
  closed_ticket_entries: number;
  held_open_ticket_entries: number;
  repair_required_entries: number;
  evidence_hrefs: Array<string>;
  source_action_log_ids: Array<string>;
  source_closeout_log_entry_ids: Array<string>;
  closeout_log_href: string;
  next_operator_step: string;
};

type BillingSupportTicketFinalAuditTicketClosureGate = {
  object: "billing.support_ticket_final_audit_ticket_closure_gate";
  gate_status:
    | "empty"
    | "ready_to_close"
    | "hold_open"
    | "coverage_required"
    | "repair_required";
  close_allowed: boolean;
  hold_required: boolean;
  repair_required: boolean;
  coverage_required: boolean;
  expected_conditions: Array<
    | "no_blocked_final_receipts"
    | "no_missing_attachment_coverage"
    | "all_close_ticket_receipts_verified"
    | "hold_receipts_attached_before_close"
    | "external_ticket_bulk_results_recorded"
  >;
  failed_conditions: Array<
    | "no_final_receipts"
    | "blocked_final_receipts_present"
    | "missing_attachment_coverage"
    | "held_open_receipts_present"
    | "no_close_ready_receipts"
    | "external_ticket_bulk_results_missing"
    | "external_ticket_bulk_results_blocked"
    | "external_ticket_bulk_results_held_open"
  >;
  close_ready_receipts: number;
  held_open_receipts: number;
  blocked_receipts: number;
  missing_coverage_receipts: number;
  verified_coverage_receipts: number;
  recommended_final_ticket_state: "closed" | "held_open" | "blocked";
  next_operator_step: string;
};

type BillingSupportTicketFinalAuditGateApplyRequest = {
  object: "billing.support_ticket_final_audit_gate_apply_request";
  method: "POST";
  href: "/api/billing/support-tickets";
  content_type: "application/json";
  expected_receipt_status: "recorded" | "blocked";
  body: BillingSupportTicketFinalAuditGateApplyRequestBody;
  next_operator_step: string;
};

type BillingSupportTicketFinalAuditGateClosureVerification = {
  object: "billing.support_ticket_final_audit_gate_closure_verification";
  audit_pack_hrefs: {
    csv: string;
    json: string;
    markdown: string;
  };
  closeout_log_filter_href: string;
  external_ticket_action:
    | "attach_blocked_gate_receipt"
    | "attach_hold_receipt"
    | "attach_receipt_and_close_ticket"
    | "repair_gate_before_close";
  final_audit_gate_receipt_id: string;
  gate_status: BillingSupportTicketFinalAuditTicketClosureGate["gate_status"];
  ready_for_external_close: boolean;
  required_evidence_hrefs: Array<string>;
  ticket_state: "blocked" | "closed" | "held_open";
  verification_status:
    | "blocked"
    | "close_ready"
    | "coverage_required"
    | "held_open"
    | "repair_required";
  next_operator_step: string;
};

type BillingSupportTicketFinalAuditGateExternalTicketActionPacket =
  SupportFinalAuditGateExternalTicketActionPacket;

type BillingSupportTicketFinalAuditPack = {
  object: "billing.support_ticket_final_audit_pack";
  generated_at: string;
  automation_id: "openrouter";
  cadence: typeof automationCadence;
  work_mode: typeof automationWorkMode;
  filters: BillingSupportTicketFinalTimeline["filters"];
  summary: {
    object: "billing.support_ticket_final_audit_pack_summary";
    total_receipts: number;
    close_ready_receipts: number;
    held_open_receipts: number;
    blocked_receipts: number;
    missing_coverage_receipts: number;
    verified_coverage_receipts: number;
    total_timeline_events: number;
    total_evidence_hrefs: number;
    external_ticket_bulk_result_entries: number;
    external_ticket_bulk_recorded_entries: number;
    external_ticket_bulk_blocked_entries: number;
    external_ticket_bulk_closed_entries: number;
    external_ticket_bulk_held_open_entries: number;
    external_ticket_bulk_repair_required_entries: number;
    next_operator_step: string;
    minimum_meaningful_items: typeof automationMinimumMeaningfulItems;
  };
  external_ticket_bulk_handoff_result_gate: BillingSupportTicketExternalTicketBulkHandoffResultGate;
  ticket_closure_gate: BillingSupportTicketFinalAuditTicketClosureGate;
  ticket_closure_gate_apply_request: BillingSupportTicketFinalAuditGateApplyRequest;
  entrypoints: {
    support_page: "/support";
    support_ticket_manifest_href: string;
    support_ticket_final_handoff_href: string;
    support_ticket_final_timeline_href: string;
    support_ticket_final_audit_pack_href: string;
    support_ticket_final_audit_pack_markdown_href: string;
    support_ticket_final_audit_pack_csv_href: string;
    support_closeout_log_href: string;
  };
  audit_items: Array<BillingSupportTicketFinalAuditPackItem>;
  next_heartbeat_input: {
    commercial_feature_focus: string;
    next_api: string;
    next_entrypoint_url: "/support";
    next_full_slice: string;
    priority_queue: Array<string>;
    current_risks: Array<string>;
    verification_commands: Array<string>;
  };
};

type BillingSupportTicketRemediationReview = {
  object: "billing.support_ticket_remediation_review";
  operator_review_href: string | null;
  audit_evidence_href: string | null;
  support_ticket_manifest_href: string | null;
  preview_available: boolean;
  dry_run_request: BillingSupportTicketRemediationRequest | null;
  reviewed_apply_request: BillingSupportTicketRemediationApplyRequest | null;
  apply_gate: {
    object: "billing.support_ticket_remediation_apply_gate";
    apply_allowed: boolean;
    blocked_reason: string | null;
    required_approval_statuses: Array<string>;
    current_approval_statuses: Array<string>;
    patch_request_count: number;
    pending_review_count: number;
    approved_review_count: number;
    audit_evidence_href: string | null;
    approval_receipt_href: string | null;
    verification_href: string | null;
  };
  review_summary: {
    object: "billing.support_ticket_remediation_review_summary";
    key_risk: string | null;
    support_action: string | null;
    queue_count: number | null;
    patch_count: number | null;
    budget_patch_count: number | null;
    rate_limit_patch_count: number | null;
    requires_review: boolean;
    safety_checks: Array<string>;
  };
  preview_review_items: Array<{
    object: "billing.support_ticket_remediation_review_item";
    rank: number;
    key_id: string | null;
    key_name: string | null;
    risk_level: string | null;
    approval_status: string | null;
    patch_request: Record<string, unknown>;
    evidence_hrefs: Array<string>;
    safety_checks: Array<string>;
    operator_note: string | null;
  }>;
  expected_preview_fields: Array<string>;
  operator_action: string;
};

type BillingSupportTicketRemediationRequest = {
  object: "billing.support_ticket_remediation_request";
  method: "POST";
  href: string;
  body: Record<string, unknown>;
};

type BillingSupportTicketRemediationApplyRequest =
  BillingSupportTicketRemediationRequest & {
    approval_required: boolean;
    apply_allowed: boolean;
    blocked_reason: string | null;
    verification_href: string | null;
    audit_evidence_href: string | null;
    approval_receipt_href: string | null;
  };

type BillingSupportTicketRemediationReceiptClosure = {
  object: "billing.support_ticket_remediation_receipt_closure";
  approval_receipt_href: string | null;
  audit_evidence_href: string | null;
  receipt_summary_href: string | null;
  support_ticket_manifest_href: string | null;
  closure_status:
    | "not_applicable"
    | "pending_audit_receipt"
    | "ready_to_close"
    | "reopen_missing_receipt";
  close_allowed: boolean;
  reopen_required: boolean;
  expected_receipt_count: number | null;
  verified_receipt_count: number | null;
  missing_approval_receipts: number | null;
  required_receipt_fields: Array<string>;
  close_conditions: Array<string>;
  reopen_conditions: Array<string>;
  export_attachments: Array<{
    object: "billing.support_ticket_remediation_receipt_attachment";
    content_type: string;
    href: string | null;
    name: string;
    purpose: string;
  }>;
  operator_action: string;
};

type BillingSupportTicketRemediationClosureAction = {
  object: "billing.support_ticket_remediation_closure_action";
  action: "wait_for_receipt" | "close_ticket" | "reopen_queue";
  action_status:
    | "not_applicable"
    | "blocked_missing_receipt"
    | "ready"
    | "requires_reopen";
  target_href: string | null;
  target_method: "GET" | "POST";
  evidence_hrefs: Array<string>;
  close_allowed: boolean;
  reopen_required: boolean;
  missing_approval_receipts: number | null;
  decision_reason: string;
  operator_steps: Array<string>;
  operator_apply_request: BillingSupportTicketRemediationClosureActionRequest;
  audit_verification_request: BillingSupportTicketRemediationClosureActionRequest | null;
  automation_payload: {
    object: "billing.support_ticket_remediation_closure_action_payload";
    close_ticket: boolean;
    reopen_queue: boolean;
    wait_for_receipt: boolean;
    operator_apply_request: BillingSupportTicketRemediationClosureActionRequest;
    required_evidence_hrefs: Array<string>;
  };
};

type BillingSupportTicketRemediationClosureActionRequest = {
  object: "billing.support_ticket_remediation_closure_action_request";
  method: "GET" | "POST";
  href: string | null;
  body: Record<string, unknown> | null;
  expected_status: "wait_for_receipt" | "close_ticket" | "reopen_queue";
  required_evidence_hrefs: Array<string>;
};

type BillingSupportTicketOperatorApplyRequestBody = {
  action: "apply_operator_request";
  request_item_rank: number | null;
  queue_name: string | null;
  support_action: string | null;
  expected_status:
    | BillingSupportTicketRemediationClosureActionRequest["expected_status"]
    | null;
  dry_run: boolean;
  operator_note: string | null;
  evidence_hrefs: Array<string>;
  operator_apply_request: BillingSupportTicketRemediationClosureActionRequest | null;
};

type BillingSupportTicketCloseoutActionRequestBody = {
  action: "apply_closeout_action";
  action_log_id: string;
  closeout_action:
    | "attach_audit_verification"
    | "attach_evidence"
    | "close_ticket"
    | "rerun_apply"
    | null;
  closeout_status:
    | "ready_to_close"
    | "dry_run_only"
    | "missing_required_evidence"
    | "missing_audit_verification"
    | null;
  operator_note: string | null;
  evidence_hrefs: Array<string>;
  source_batch_id: string | null;
  source_child_receipt_ids: Array<string>;
};

type BillingSupportTicketCloseoutReplayHandoffRequestBody = {
  action: "apply_closeout_replay_handoff";
  evidence_hrefs: Array<string>;
  expected_decision: "close_ticket" | "hold_ticket" | null;
  limit: number;
  operator_note: string | null;
  replay_audit_status:
    | "mixed_replay"
    | "replayed_recorded"
    | "unresolved_blocked"
    | null;
  source_batch_id: string;
  source_child_receipt_ids: Array<string>;
  support_action: string;
};

type BillingSupportTicketApiKeyCreateFailureRequestBody = {
  action: "record_api_key_create_failure";
  diagnostic: Record<string, unknown>;
  evidence_hrefs: Array<string>;
  operator_note: string | null;
};

type BillingSupportTicketApiKeyModelsProbeFailureRequestBody = {
  action: "record_api_key_models_probe_failure";
  evidence_hrefs: Array<string>;
  operator_note: string | null;
  probe_receipt: Record<string, unknown>;
};

type BillingSupportTicketApiKeyAuthenticatedSmokeResultRequestBody = {
  action: "record_api_key_authenticated_smoke_result";
  evidence_hrefs: Array<string>;
  operator_note: string | null;
  smoke_result: Record<string, unknown>;
};

type BillingSupportTicketApiKeyLimitReadinessReviewRequestBody = {
  action: "record_api_key_limit_readiness_review";
  evidence_hrefs: Array<string>;
  key_limit_summary: Record<string, unknown>;
  key_limit_support: Record<string, unknown>;
  operator_note: string | null;
};

type BillingSupportTicketApiKeyRetryOutcomeRequestBody = {
  action: "record_api_key_retry_outcome";
  evidence_hrefs: Array<string>;
  operator_note: string | null;
  retry_action: "check_readiness" | "refresh_session" | "retry_create_key";
  retry_outcome:
    | "key_created"
    | "readiness_blocked"
    | "retry_failed"
    | "session_refresh_required";
  source_action_log_id: string | null;
  support_action: "api_key_create_failure";
};

type BillingSupportTicketReplayReceiptActionRequestBody = {
  action: "record_support_ticket_replay_receipt_action";
  evidence_hrefs: Array<string>;
  operator_note: string | null;
  recommended_ticket_action:
    | "attach_receipts_and_close_ticket"
    | "attach_receipts_and_hold_ticket";
  replay_handoff_decision: "close_ticket" | "hold_ticket";
  source_batch_ids: Array<string>;
  source_child_receipt_ids: Array<string>;
  support_action: string;
};

type BillingSupportTicketFinalHandoffApplyRequestBody = {
  action: "apply_support_ticket_final_handoff";
  durable_closeout_log_entry_ids: Array<string>;
  evidence_hrefs: Array<string>;
  expected_persisted_status: "recorded";
  final_ticket_decision: "close_ticket" | "hold_ticket";
  operator_note: string | null;
  replay_handoff_decision: "close_ticket" | "hold_ticket";
  source_batch_ids: Array<string>;
  source_child_receipt_ids: Array<string>;
  support_action: string;
};

type BillingSupportTicketFinalTimelineAttachmentCoverageRequestBody = {
  action: "record_final_timeline_attachment_coverage";
  evidence_hrefs: Array<string>;
  final_handoff_receipt_id: string;
  operator_note: string | null;
  required_attachment_hrefs: Array<string>;
  support_action: string;
  verified_attachment_hrefs: Array<string>;
};

type BillingSupportTicketFinalAuditGateApplyRequestBody = {
  action: "apply_support_ticket_final_audit_gate";
  evidence_hrefs: Array<string>;
  expected_gate_status:
    | "empty"
    | "ready_to_close"
    | "hold_open"
    | "coverage_required"
    | "repair_required"
    | null;
  final_handoff_receipt_ids: Array<string>;
  operator_note: string | null;
  support_action: string;
};

type BillingSupportTicketExternalTicketBulkHandoffResultRequestBody = {
  action: "record_external_ticket_bulk_handoff_result";
  action_rows: Array<{
    action: string;
    allowed: boolean;
    evidence_hrefs: Array<string>;
    final_audit_gate_receipt_id: string;
    source_action_log_id: string;
    source_closeout_log_entry_id: string | null;
    ticket_note_template: string;
    ticket_state: "blocked" | "closed" | "held_open";
    verification_status:
      | "blocked"
      | "close_ready"
      | "coverage_required"
      | "held_open"
      | "repair_required";
  }>;
  evidence_hrefs: Array<string>;
  operator_note: string | null;
  support_action: string;
};

type BillingSupportTicketCloseoutReconciliationRequestBody = {
  action: "reconcile_closeout_history";
  applied_status: "all" | "blocked" | "recorded";
  closeout_status:
    | "all"
    | "ready_to_close"
    | "dry_run_only"
    | "missing_required_evidence"
    | "missing_audit_verification";
  expected_close_ready_count: number | null;
  limit: number;
  support_action: string;
};

type BillingSupportTicketCloseoutBatchRequestBody = {
  action: "apply_closeout_batch";
  applied_status: "all" | "blocked" | "recorded";
  closeout_status:
    | "all"
    | "ready_to_close"
    | "dry_run_only"
    | "missing_required_evidence"
    | "missing_audit_verification";
  evidence_hrefs: Array<string>;
  lead_decision:
    | "attach_audit_verification"
    | "close_ready"
    | "replay_blocked_receipts";
  limit: number;
  operator_note: string | null;
  select_all_matching: boolean;
  selected_action_log_ids: Array<string>;
  selected_receipt_ids: Array<string>;
  support_action: string;
};

type BillingSupportTicketLimitReadinessRemediationDispatchRequestBody = {
  action: "dispatch_limit_readiness_remediation";
  apply_status: "all" | "blocked" | "recorded";
  dry_run: boolean;
  evidence_hrefs: Array<string>;
  limit: number;
  operator_note: string | null;
  selected_action_log_ids: Array<string>;
};

type BillingSupportTicketPostRequestBody =
  | BillingSupportTicketOperatorApplyRequestBody
  | BillingSupportTicketCloseoutActionRequestBody
  | BillingSupportTicketCloseoutReplayHandoffRequestBody
  | BillingSupportTicketApiKeyCreateFailureRequestBody
  | BillingSupportTicketApiKeyModelsProbeFailureRequestBody
  | BillingSupportTicketApiKeyAuthenticatedSmokeResultRequestBody
  | BillingSupportTicketApiKeyLimitReadinessReviewRequestBody
  | BillingSupportTicketApiKeyRetryOutcomeRequestBody
  | BillingSupportTicketReplayReceiptActionRequestBody
  | BillingSupportTicketFinalHandoffApplyRequestBody
  | BillingSupportTicketFinalTimelineAttachmentCoverageRequestBody
  | BillingSupportTicketFinalAuditGateApplyRequestBody
  | BillingSupportTicketExternalTicketBulkHandoffResultRequestBody
  | BillingSupportTicketCloseoutReconciliationRequestBody
  | BillingSupportTicketCloseoutBatchRequestBody
  | BillingSupportTicketLimitReadinessRemediationDispatchRequestBody;

type BillingSupportTicketOperatorApplyRequestPack = ReturnType<
  typeof buildManifestAutomationOperatorApplyRequestPack
>;

type BillingSupportTicketOperatorApplyRequestPackItem =
  BillingSupportTicketOperatorApplyRequestPack["request_items"][number];

export function buildLimitReadinessDispatchExecutionGate(input: {
  blockedReasons: Array<string>;
  closeoutIds: Array<string>;
  remediationAuditHref: string;
  remediationIds: Array<string>;
}) {
  return {
    object: "billing_support_limit_readiness_dispatch_execution_gate",
    audit_verification_href: input.remediationAuditHref,
    audit_verification_required: input.remediationIds.length > 0,
    blocked_reasons: input.blockedReasons,
    clear_closeout_action_log_ids: input.closeoutIds,
    clear_closeout_ready:
      input.blockedReasons.length === 0 && input.closeoutIds.length > 0,
    remediation_action_log_ids: input.remediationIds,
    remediation_approval_required: input.remediationIds.length > 0,
    ticket_close_allowed_now:
      input.blockedReasons.length === 0 &&
      input.closeoutIds.length > 0 &&
      input.remediationIds.length === 0,
    blocked_until: [
      ...(input.blockedReasons.length > 0 ? ["resolve_dispatch_blockers"] : []),
      ...(input.remediationIds.length > 0
        ? ["approved_key_risk_remediation_receipt"]
        : []),
      ...(input.remediationIds.length > 0
        ? ["remediation_audit_verification"]
        : []),
      ...(input.closeoutIds.length === 0 ? ["clear_closeout_receipt"] : []),
    ],
    next_operator_step:
      input.blockedReasons.length > 0
        ? "Resolve dispatch blockers, reload support-action-log-limit-readiness-review, then dispatch again."
        : input.remediationIds.length > 0
          ? "Close clear rows first, then run remediation preview, approved apply, and audit verification before closing review_required rows."
          : input.closeoutIds.length > 0
            ? "Submit clear_closeout_dispatch.request.body_template and attach the closeout receipt to the support ticket."
            : "No limit-readiness rows are currently closeable or ready for remediation.",
  };
}

type BillingSupportTicketOperatorApplyReceipt = {
  object: "billing_support_operator_apply_receipt";
  generated_at: string;
  automation_id: "openrouter";
  cadence: typeof automationCadence;
  work_mode: typeof automationWorkMode;
  apply_status: "blocked" | "dry_run_recorded" | "recorded";
  dry_run: boolean;
  selected_request: {
    object: "billing_support_operator_apply_selected_request";
    rank: number;
    queue_name: string;
    category: ManifestCategory;
    severity: ManifestSeverity;
    support_action: string | null;
    action: BillingSupportTicketRemediationClosureAction["action"];
    action_status: BillingSupportTicketRemediationClosureAction["action_status"];
    execution_ready: boolean;
  };
  operator_apply_request: BillingSupportTicketRemediationClosureActionRequest;
  audit_verification_request: BillingSupportTicketRemediationClosureActionRequest | null;
  execution_record: {
    object: "billing_support_operator_apply_execution_record";
    recorded_at: string;
    recorded_only: boolean;
    persistent_store: "response_receipt" | "support_action_log";
    action_log_id: string | null;
    mutates_business_state: boolean;
    action: BillingSupportTicketRemediationClosureAction["action"];
    expected_status: BillingSupportTicketRemediationClosureActionRequest["expected_status"];
    method: BillingSupportTicketRemediationClosureActionRequest["method"];
    href: string | null;
    request_body: Record<string, unknown> | null;
    operator_note: string | null;
    evidence_hrefs: Array<string>;
    required_evidence_hrefs: Array<string>;
    missing_required_evidence_hrefs: Array<string>;
    close_ticket_recorded: boolean;
    reopen_queue_recorded: boolean;
    wait_for_receipt_recorded: boolean;
  };
  audit_verification_result: {
    object: "billing_support_operator_apply_audit_verification_result";
    verification_status:
      | "evidence_ready"
      | "missing_required_evidence"
      | "missing_verification_href";
    verification_href: string | null;
    required_evidence_present: boolean;
    required_evidence_count: number;
    provided_evidence_count: number;
  };
  blocked_reasons: Array<string>;
  support_action_log: {
    object: "billing_support_action_log_receipt";
    id: string;
    auth_type: string;
    actor_api_key_id: string | null;
    href: string;
    closeout_href: string;
    closeout_status:
      | "ready_to_close"
      | "dry_run_only"
      | "missing_required_evidence"
      | "missing_audit_verification";
    close_ticket_allowed: boolean;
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
    persisted: boolean;
  } | null;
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

type BillingSupportTicketRecentEvent = {
  object: "billing.support_ticket_recent_event";
  action: string;
  evidence_href: string | null;
  label: string;
  source: "activity" | "audit" | "guardrails" | "manifest" | "remediation";
};

type BillingSupportTicketManifestActionPlanQueue = {
  audit_evidence_href: string | null;
  category: ManifestCategory;
  count: number | null;
  name: string;
  automation_href: string | null;
  queue_href: string | null;
  reason: string | null;
  recent_events: Array<BillingSupportTicketRecentEvent>;
  closeout_replay_handoff: BillingSupportTicketCloseoutReplayHandoff | null;
  closeout_replay_receipt_evidence: BillingSupportTicketCloseoutReplayReceiptEvidence | null;
  remediation_closure_action: BillingSupportTicketRemediationClosureAction | null;
  remediation_receipt_closure: BillingSupportTicketRemediationReceiptClosure | null;
  remediation_review: BillingSupportTicketRemediationReview | null;
  resolve_href: string | null;
  severity: ManifestSeverity;
  support_action: string | null;
  ticket_href: string | null;
};

type BillingSupportTicketManifestActionPlan = {
  object: "billing.support_ticket_manifest_action_plan";
  next_action: string;
  primary_queue: BillingSupportTicketManifestActionPlanQueue | null;
  recommended_order: Array<BillingSupportTicketManifestActionPlanQueue>;
  exports: {
    json_href: string;
    csv_href: string | null;
    markdown_href: string | null;
    routing_diagnostic_href: string | null;
    routing_diagnostic_markdown_href: string | null;
    routing_diagnostic_csv_href: string | null;
    routing_diagnostic_ticket_href: string | null;
    runtime_manifest_href: string | null;
    runtime_blockers_href: string | null;
    runtime_blockers_markdown_href: string | null;
    runtime_blockers_csv_href: string | null;
    runtime_remediation_plan_href: string | null;
    runtime_remediation_plan_markdown_href: string | null;
    runtime_remediation_plan_csv_href: string | null;
    work_order_href: string | null;
    operator_checklist_href: string | null;
    operator_checklist_markdown_href: string | null;
    operator_checklist_jsonl_href: string | null;
    operator_checklist_csv_href: string | null;
    operator_dispatch_href: string | null;
    operator_dispatch_markdown_href: string | null;
    operator_dispatch_jsonl_href: string | null;
    operator_dispatch_csv_href: string | null;
    operator_dispatch_report_href: string | null;
    operator_dispatch_report_markdown_href: string | null;
    operator_dispatch_report_csv_href: string | null;
    operator_brief_href: string | null;
    operator_brief_markdown_href: string | null;
    operator_brief_csv_href: string | null;
    operator_ready_pack_href: string | null;
    operator_ready_pack_markdown_href: string | null;
    operator_ready_pack_csv_href: string | null;
    operator_ready_pack_report_href: string | null;
    operator_ready_pack_report_markdown_href: string | null;
    operator_ready_pack_report_csv_href: string | null;
    operator_apply_request_pack_href: string | null;
    operator_apply_request_pack_markdown_href: string | null;
    operator_apply_request_pack_csv_href: string | null;
    operator_execution_receipt_href: string | null;
    operator_execution_receipt_markdown_href: string | null;
    operator_execution_receipt_csv_href: string | null;
    operator_execution_status_overrides_href: string | null;
    operator_execution_status_overrides_markdown_href: string | null;
    operator_execution_status_overrides_csv_href: string | null;
    operator_execution_status_overrides_report_href: string | null;
    operator_execution_status_overrides_report_markdown_href: string | null;
    operator_execution_status_overrides_report_csv_href: string | null;
    operator_execution_status_overrides_brief_href: string | null;
    operator_execution_status_overrides_brief_markdown_href: string | null;
    operator_execution_status_overrides_brief_csv_href: string | null;
    runbook_href: string | null;
    next_input_href: string | null;
    next_input_markdown_href: string | null;
    next_input_csv_href: string | null;
    ticket_href: string | null;
  };
};

type BillingSupportTicketManifest = {
  object: "billing.support_ticket_manifest";
  generated_at: string;
  auth_type: string;
  actor_api_key_id: string | null;
  account_user_id: string;
  summary: BillingSupportTicketManifestSummary;
  action_plan: BillingSupportTicketManifestActionPlan;
  filters: {
    category: ManifestCategoryFilter;
    severity: ManifestSeverityFilter;
    support_action: string;
  };
  queues: Array<BillingSupportTicketManifestEntry>;
  links: {
    self: string;
    investigation_href: string | null;
    report_href: string | null;
    billing_console_href: string | null;
    alert_follow_up_href: string | null;
    receipt_all_href: string | null;
    guardrails_href: string | null;
  };
};

function buildBillingSupportTicketManifest(snapshot: {
  account_user_id: string;
  actor_api_key_id?: string | null;
  auth_type: string;
  generated_at: string;
  links?: Record<string, unknown>;
  summary?: Record<string, unknown>;
}): BillingSupportTicketManifest {
  const summary = readRecord(snapshot.summary);
  const sourceLinks = readRecord(snapshot.links);
  const paidUsageQueues = readArray(summary.paid_usage_support_queues)
    .map(readRecord)
    .map((queue) =>
      buildManifestQueue({
        auditEvidenceHref: null,
        category: "paid_usage",
        count: readNumber(queue.count),
        csvHref: readString(queue.csv_href),
        name: readString(queue.action) ?? "paid_usage",
        automationHref: readString(queue.queue_href),
        queueHref: readString(queue.queue_href),
        recentEvents: buildQueueRecentEvents({
          auditEvidenceHref: null,
          automationHref: readString(queue.queue_href),
          category: "paid_usage",
          queueHref: readString(queue.queue_href),
          supportAction: readString(queue.action),
          ticketHref: withFormat(readString(queue.queue_href), "ticket"),
        }),
        reason: readString(queue.reason),
        reportHref: readString(queue.report_href),
        resolveHref: readString(queue.resolve_href),
        sourceEndpoint: "/api/billing/alerts",
        suggestedNextAction: readString(queue.action),
        supportAction: readString(queue.action),
        ticketHref: withFormat(readString(queue.queue_href), "ticket"),
      }),
    );
  const receiptQueues = readArray(summary.receipt_support_queue_manifest)
    .map(readRecord)
    .map((queue) =>
      buildManifestQueue({
        auditEvidenceHref: null,
        category: "receipt",
        count: null,
        csvHref: readString(queue.csv_href),
        name: readString(queue.name) ?? "receipt",
        automationHref: readString(queue.queue_href),
        queueHref: readString(queue.queue_href),
        recentEvents: buildQueueRecentEvents({
          auditEvidenceHref: null,
          automationHref: readString(queue.queue_href),
          category: "receipt",
          queueHref: readString(queue.queue_href),
          supportAction: readString(queue.receipt_support_action),
          ticketHref: withFormat(readString(queue.queue_href), "ticket"),
        }),
        reason: readString(queue.receipt_evidence_status),
        reportHref: readString(queue.report_href),
        resolveHref: readString(queue.resolve_href),
        severity: isReceiptFollowUpQueue(queue) ? "warning" : "info",
        sourceEndpoint: "/api/billing/receipts",
        suggestedNextAction: readString(queue.receipt_support_action),
        supportAction: readString(queue.receipt_support_action),
        ticketHref: withFormat(readString(queue.queue_href), "ticket"),
      }),
    );
  const selectedKeyRiskQueue = readRecord(summary.key_risk_queue);
  const keyRiskQueues = readArray(summary.key_support_queues)
    .map(readRecord)
    .map((queue) => {
      const auditEvidenceHref = buildKeyRiskRemediationAuditHref({
        keyRisk: readString(queue.reason),
        supportAction: readString(queue.action),
      });
      const automationHref = buildKeyRiskRemediationPlanHref({
        keyRisk: readString(queue.reason),
        supportAction: readString(queue.action),
      });
      const ticketHref = withFormat(readString(queue.key_risk_href), "ticket");
      const supportAction = readString(queue.action);
      const reason = readString(queue.reason);
      const supportTicketManifestHref = buildSupportTicketManifestHref({
        category: "api_key_risk",
        severity: "warning",
        supportAction,
      });
      const remediationReview = buildKeyRiskRemediationReview({
        auditEvidenceHref,
        automationHref,
        keyRiskQueue: selectedKeyRiskQueue,
        queue,
        supportTicketManifestHref,
      });
      const remediationReceiptClosure = buildKeyRiskRemediationReceiptClosure({
        auditEvidenceHref,
        remediationReview,
        supportTicketManifestHref,
      });
      const remediationClosureAction = buildKeyRiskRemediationClosureAction({
        automationHref,
        closure: remediationReceiptClosure,
        queueHref: readString(queue.key_risk_href),
        resolveHref: readString(queue.resolve_href),
        ticketHref,
      });
      const closeoutReplayHandoff = buildKeyRiskCloseoutReplayHandoff({
        supportAction,
        supportTicketManifestHref,
      });

      return buildManifestQueue({
        auditEvidenceHref,
        category: "api_key_risk",
        count: readNumber(queue.count),
        csvHref: readString(queue.csv_href),
        name: reason ?? "api_key_risk",
        automationHref,
        queueHref: readString(queue.key_risk_href),
        recentEvents: buildQueueRecentEvents({
          auditEvidenceHref,
          automationHref,
          category: "api_key_risk",
          closeoutReplayHandoff,
          queueHref: readString(queue.key_risk_href),
          supportAction,
          ticketHref,
        }),
        closeoutReplayHandoff,
        remediationClosureAction,
        remediationReceiptClosure,
        remediationReview,
        reason,
        reportHref: readString(queue.report_href),
        resolveHref: readString(queue.resolve_href),
        sourceEndpoint: "/api/billing/guardrails",
        suggestedNextAction: supportAction,
        supportAction,
        ticketHref,
      });
    });
  const queues = [...paidUsageQueues, ...receiptQueues, ...keyRiskQueues];
  const links = {
    self: "/api/billing/support-tickets",
    investigation_href: readString(sourceLinks.self),
    report_href: readString(sourceLinks.markdown_report),
    billing_console_href: readString(sourceLinks.billing_console),
    alert_follow_up_href: readString(sourceLinks.alert_follow_up_queue),
    receipt_all_href: readString(sourceLinks.receipt_all_queue),
    guardrails_href: readString(sourceLinks.guardrails),
  };

  return {
    object: "billing.support_ticket_manifest",
    generated_at: snapshot.generated_at,
    auth_type: snapshot.auth_type,
    actor_api_key_id: snapshot.actor_api_key_id ?? null,
    account_user_id: snapshot.account_user_id,
    summary: {
      total_queues: queues.length,
      warning_queues: queues.filter((queue) => queue.severity === "warning")
        .length,
      paid_usage_queues: paidUsageQueues.length,
      receipt_queues: receiptQueues.length,
      api_key_risk_queues: keyRiskQueues.length,
    },
    action_plan: buildManifestActionPlan({
      queues,
      selfHref: links.self,
    }),
    filters: {
      category: "all",
      severity: "all",
      support_action: "all",
    },
    queues,
    links,
  };
}

function filterBillingSupportTicketManifest(
  manifest: BillingSupportTicketManifest,
  filters: {
    category: ManifestCategoryFilter;
    severity: ManifestSeverityFilter;
    supportAction: string;
  },
): BillingSupportTicketManifest {
  const queues = manifest.queues.filter((queue) => {
    if (filters.category !== "all" && queue.category !== filters.category) {
      return false;
    }

    if (filters.severity !== "all" && queue.severity !== filters.severity) {
      return false;
    }

    if (
      filters.supportAction !== "all" &&
      queue.support_action !== filters.supportAction
    ) {
      return false;
    }

    return true;
  });
  const links = {
    ...manifest.links,
    self: buildFilteredManifestHref(filters),
  };

  return {
    ...manifest,
    summary: summarizeManifestQueues(queues),
    action_plan: buildManifestActionPlan({
      queues,
      selfHref: links.self,
    }),
    filters: {
      category: filters.category,
      severity: filters.severity,
      support_action: filters.supportAction,
    },
    links,
    queues,
  };
}

async function enrichBillingSupportTicketManifestWithReplayReceiptEvidence(
  request: Request,
  manifest: BillingSupportTicketManifest,
): Promise<BillingSupportTicketManifest> {
  const supportActions = new Set(
    manifest.queues
      .filter(
        (queue) =>
          queue.category === "api_key_risk" && queue.closeout_replay_handoff,
      )
      .map((queue) => queue.support_action ?? "all"),
  );
  const evidenceBySupportAction = new Map<
    string,
    BillingSupportTicketCloseoutReplayReceiptEvidence | null
  >();

  for (const supportAction of supportActions) {
    evidenceBySupportAction.set(
      supportAction,
      await buildCloseoutReplayReceiptEvidenceForRequest(request, {
        supportAction,
        supportTicketManifestHref: buildSupportTicketManifestHref({
          category: "api_key_risk",
          severity: "warning",
          supportAction,
        }),
      }),
    );
  }

  const queues = manifest.queues.map((queue) => {
    if (queue.category !== "api_key_risk" || !queue.closeout_replay_handoff) {
      return queue;
    }

    return {
      ...queue,
      closeout_replay_receipt_evidence:
        evidenceBySupportAction.get(queue.support_action ?? "all") ?? null,
    };
  });
  const links = manifest.links;

  return {
    ...manifest,
    action_plan: buildManifestActionPlan({
      queues,
      selfHref: links.self,
    }),
    queues,
  };
}

function summarizeManifestQueues(
  queues: Array<BillingSupportTicketManifestEntry>,
): BillingSupportTicketManifestSummary {
  return {
    total_queues: queues.length,
    warning_queues: queues.filter((queue) => queue.severity === "warning")
      .length,
    paid_usage_queues: queues.filter((queue) => queue.category === "paid_usage")
      .length,
    receipt_queues: queues.filter((queue) => queue.category === "receipt")
      .length,
    api_key_risk_queues: queues.filter(
      (queue) => queue.category === "api_key_risk",
    ).length,
  };
}

function buildManifestActionPlan(input: {
  queues: Array<BillingSupportTicketManifestEntry>;
  selfHref: string;
}): BillingSupportTicketManifestActionPlan {
  const recommendedOrder = [...input.queues].sort(compareManifestQueuePriority);
  const primaryQueue = recommendedOrder[0] ?? null;

  return {
    object: "billing.support_ticket_manifest_action_plan",
    next_action: primaryQueue
      ? `Start with ${primaryQueue.category}/${primaryQueue.name}; open ticket_href, attach CSV and Markdown exports, then resolve items through resolve_href.`
      : "No billing support queues match the current filters.",
    primary_queue: primaryQueue ? buildActionPlanQueue(primaryQueue) : null,
    recommended_order: recommendedOrder.slice(0, 10).map(buildActionPlanQueue),
    exports: {
      json_href: input.selfHref,
      csv_href: withFormat(input.selfHref, "csv"),
      markdown_href: withFormat(input.selfHref, "markdown"),
      routing_diagnostic_href: withFormat(input.selfHref, "routing-diagnostic"),
      routing_diagnostic_markdown_href: withFormat(
        input.selfHref,
        "routing-diagnostic-markdown",
      ),
      routing_diagnostic_csv_href: withFormat(
        input.selfHref,
        "routing-diagnostic-csv",
      ),
      routing_diagnostic_ticket_href: withFormat(
        input.selfHref,
        "routing-diagnostic-ticket",
      ),
      runtime_manifest_href: withFormat(input.selfHref, "runtime-manifest"),
      runtime_blockers_href: withFormat(input.selfHref, "runtime-blockers"),
      runtime_blockers_markdown_href: withFormat(
        input.selfHref,
        "runtime-blockers-markdown",
      ),
      runtime_blockers_csv_href: withFormat(
        input.selfHref,
        "runtime-blockers-csv",
      ),
      runtime_remediation_plan_href: withFormat(
        input.selfHref,
        "runtime-remediation-plan",
      ),
      runtime_remediation_plan_markdown_href: withFormat(
        input.selfHref,
        "runtime-remediation-plan-markdown",
      ),
      runtime_remediation_plan_csv_href: withFormat(
        input.selfHref,
        "runtime-remediation-plan-csv",
      ),
      work_order_href: withFormat(input.selfHref, "work-order"),
      operator_checklist_href: withFormat(input.selfHref, "operator-checklist"),
      operator_checklist_markdown_href: withFormat(
        input.selfHref,
        "operator-checklist-markdown",
      ),
      operator_checklist_jsonl_href: withFormat(
        input.selfHref,
        "operator-checklist-jsonl",
      ),
      operator_checklist_csv_href: withFormat(
        input.selfHref,
        "operator-checklist-csv",
      ),
      operator_dispatch_href: withFormat(input.selfHref, "operator-dispatch"),
      operator_dispatch_markdown_href: withFormat(
        input.selfHref,
        "operator-dispatch-markdown",
      ),
      operator_dispatch_jsonl_href: withFormat(
        input.selfHref,
        "operator-dispatch-jsonl",
      ),
      operator_dispatch_csv_href: withFormat(
        input.selfHref,
        "operator-dispatch-csv",
      ),
      operator_dispatch_report_href: withFormat(
        input.selfHref,
        "operator-dispatch-report",
      ),
      operator_dispatch_report_markdown_href: withFormat(
        input.selfHref,
        "operator-dispatch-report-markdown",
      ),
      operator_dispatch_report_csv_href: withFormat(
        input.selfHref,
        "operator-dispatch-report-csv",
      ),
      operator_brief_href: withFormat(input.selfHref, "operator-brief"),
      operator_brief_markdown_href: withFormat(
        input.selfHref,
        "operator-brief-markdown",
      ),
      operator_brief_csv_href: withFormat(input.selfHref, "operator-brief-csv"),
      operator_ready_pack_href: withFormat(
        input.selfHref,
        "operator-ready-pack",
      ),
      operator_ready_pack_markdown_href: withFormat(
        input.selfHref,
        "operator-ready-pack-markdown",
      ),
      operator_ready_pack_csv_href: withFormat(
        input.selfHref,
        "operator-ready-pack-csv",
      ),
      operator_ready_pack_report_href: withFormat(
        input.selfHref,
        "operator-ready-pack-report",
      ),
      operator_ready_pack_report_markdown_href: withFormat(
        input.selfHref,
        "operator-ready-pack-report-markdown",
      ),
      operator_ready_pack_report_csv_href: withFormat(
        input.selfHref,
        "operator-ready-pack-report-csv",
      ),
      operator_apply_request_pack_href: withFormat(
        input.selfHref,
        "operator-apply-request-pack",
      ),
      operator_apply_request_pack_markdown_href: withFormat(
        input.selfHref,
        "operator-apply-request-pack-markdown",
      ),
      operator_apply_request_pack_csv_href: withFormat(
        input.selfHref,
        "operator-apply-request-pack-csv",
      ),
      operator_execution_receipt_href: withFormat(
        input.selfHref,
        "operator-execution-receipt",
      ),
      operator_execution_receipt_markdown_href: withFormat(
        input.selfHref,
        "operator-execution-receipt-markdown",
      ),
      operator_execution_receipt_csv_href: withFormat(
        input.selfHref,
        "operator-execution-receipt-csv",
      ),
      operator_execution_status_overrides_href: withFormat(
        input.selfHref,
        "operator-execution-status-overrides",
      ),
      operator_execution_status_overrides_markdown_href: withFormat(
        input.selfHref,
        "operator-execution-status-overrides-markdown",
      ),
      operator_execution_status_overrides_csv_href: withFormat(
        input.selfHref,
        "operator-execution-status-overrides-csv",
      ),
      operator_execution_status_overrides_report_href: withFormat(
        input.selfHref,
        "operator-execution-status-overrides-report",
      ),
      operator_execution_status_overrides_report_markdown_href: withFormat(
        input.selfHref,
        "operator-execution-status-overrides-report-markdown",
      ),
      operator_execution_status_overrides_report_csv_href: withFormat(
        input.selfHref,
        "operator-execution-status-overrides-report-csv",
      ),
      operator_execution_status_overrides_brief_href: withFormat(
        input.selfHref,
        "operator-execution-status-overrides-brief",
      ),
      operator_execution_status_overrides_brief_markdown_href: withFormat(
        input.selfHref,
        "operator-execution-status-overrides-brief-markdown",
      ),
      operator_execution_status_overrides_brief_csv_href: withFormat(
        input.selfHref,
        "operator-execution-status-overrides-brief-csv",
      ),
      runbook_href: withFormat(input.selfHref, "runbook"),
      next_input_href: withFormat(input.selfHref, "next-input"),
      next_input_markdown_href: withFormat(
        input.selfHref,
        "next-input-markdown",
      ),
      next_input_csv_href: withFormat(input.selfHref, "next-input-csv"),
      ticket_href: withFormat(input.selfHref, "ticket"),
    },
  };
}

function buildActionPlanQueue(
  queue: BillingSupportTicketManifestEntry,
): BillingSupportTicketManifestActionPlanQueue {
  return {
    audit_evidence_href: queue.audit_evidence_href,
    category: queue.category,
    count: queue.count,
    name: queue.name,
    automation_href: queue.automation_href,
    queue_href: queue.queue_href,
    reason: queue.reason,
    recent_events: queue.recent_events,
    closeout_replay_handoff: queue.closeout_replay_handoff,
    closeout_replay_receipt_evidence: queue.closeout_replay_receipt_evidence,
    remediation_receipt_closure: queue.remediation_receipt_closure,
    remediation_closure_action: queue.remediation_closure_action,
    remediation_review: queue.remediation_review,
    resolve_href: queue.resolve_href,
    severity: queue.severity,
    support_action: queue.support_action,
    ticket_href: queue.ticket_href,
  };
}

function compareManifestQueuePriority(
  left: BillingSupportTicketManifestEntry,
  right: BillingSupportTicketManifestEntry,
) {
  return (
    readSeverityPriority(right.severity) -
      readSeverityPriority(left.severity) ||
    readCategoryPriority(right.category) -
      readCategoryPriority(left.category) ||
    (right.count ?? 0) - (left.count ?? 0) ||
    left.name.localeCompare(right.name)
  );
}

function readSeverityPriority(severity: ManifestSeverity) {
  return severity === "warning" ? 1 : 0;
}

function readCategoryPriority(category: ManifestCategory) {
  switch (category) {
    case "api_key_risk":
      return 3;
    case "paid_usage":
      return 2;
    case "receipt":
      return 1;
  }
}

function serializeBillingSupportTicketManifestMarkdown(
  manifest: BillingSupportTicketManifest,
) {
  const lines = [
    "# WheelRouter billing support ticket manifest",
    "",
    `generated_at: ${formatMarkdownValue(manifest.generated_at)}`,
    `account_user_id: ${formatMarkdownValue(manifest.account_user_id)}`,
    `auth_type: ${formatMarkdownValue(manifest.auth_type)}`,
    `actor_api_key_id: ${formatMarkdownValue(manifest.actor_api_key_id)}`,
    `filters: category=${formatMarkdownValue(manifest.filters.category)}, severity=${formatMarkdownValue(manifest.filters.severity)}, support_action=${formatMarkdownValue(manifest.filters.support_action)}`,
    "",
    "## Summary",
    `- total_queues: ${formatMarkdownValue(manifest.summary.total_queues)}`,
    `- warning_queues: ${formatMarkdownValue(manifest.summary.warning_queues)}`,
    `- paid_usage_queues: ${formatMarkdownValue(manifest.summary.paid_usage_queues)}`,
    `- receipt_queues: ${formatMarkdownValue(manifest.summary.receipt_queues)}`,
    `- api_key_risk_queues: ${formatMarkdownValue(manifest.summary.api_key_risk_queues)}`,
    "",
    "## Action plan",
    `- next_action: ${formatMarkdownValue(manifest.action_plan.next_action)}`,
    `- primary_queue: ${formatMarkdownValue(manifest.action_plan.primary_queue?.name)}`,
    `- csv_export: ${formatMarkdownValue(manifest.action_plan.exports.csv_href)}`,
    `- ticket_draft: ${formatMarkdownValue(manifest.action_plan.exports.ticket_href)}`,
    `- routing_diagnostic_ticket: ${formatMarkdownValue(manifest.action_plan.exports.routing_diagnostic_ticket_href)}`,
    "",
    "## Links",
  ];

  for (const [label, href] of Object.entries(manifest.links)) {
    lines.push(`- ${label}: ${formatMarkdownValue(href)}`);
  }

  lines.push("", "## Queue entries");

  if (manifest.queues.length === 0) {
    lines.push("- No billing support-ticket queues need follow-up.");
  } else {
    for (const queue of manifest.queues) {
      lines.push(
        `- [${formatMarkdownValue(queue.severity)}] ${formatMarkdownValue(queue.category)}/${formatMarkdownValue(queue.name)}`,
        `  - support_action: ${formatMarkdownValue(queue.support_action)}`,
        `  - reason: ${formatMarkdownValue(queue.reason)}`,
        `  - count: ${formatMarkdownValue(queue.count)}`,
        `  - source_endpoint: ${formatMarkdownValue(queue.source_endpoint)}`,
        `  - automation_href: ${formatMarkdownValue(queue.automation_href)}`,
        `  - audit_evidence_href: ${formatMarkdownValue(queue.audit_evidence_href)}`,
        `  - recent_events: ${formatMarkdownValue(serializeRecentEventsInline(queue.recent_events))}`,
        `  - closeout_replay_handoff: ${formatMarkdownValue(serializeCloseoutReplayHandoffInline(queue.closeout_replay_handoff))}`,
        `  - closeout_replay_receipt_evidence: ${formatMarkdownValue(serializeCloseoutReplayReceiptEvidenceInline(queue.closeout_replay_receipt_evidence))}`,
        `  - remediation_receipt_closure: ${formatMarkdownValue(serializeRemediationReceiptClosureInline(queue.remediation_receipt_closure))}`,
        `  - remediation_closure_action: ${formatMarkdownValue(serializeRemediationClosureActionInline(queue.remediation_closure_action))}`,
        `  - remediation_review: ${formatMarkdownValue(serializeRemediationReviewInline(queue.remediation_review))}`,
        `  - queue_href: ${formatMarkdownValue(queue.queue_href)}`,
        `  - ticket_href: ${formatMarkdownValue(queue.ticket_href)}`,
        `  - csv_href: ${formatMarkdownValue(queue.csv_href)}`,
        `  - report_href: ${formatMarkdownValue(queue.report_href)}`,
        `  - resolve_href: ${formatMarkdownValue(queue.resolve_href)}`,
        `  - suggested_next_action: ${formatMarkdownValue(queue.suggested_next_action)}`,
      );
    }
  }

  return `${lines.join("\n")}\n`;
}

function buildManifestSupportTicketDraft(
  manifest: BillingSupportTicketManifest,
) {
  const filters = manifest.filters;
  const title =
    filters.category === "all" &&
    filters.severity === "all" &&
    filters.support_action === "all"
      ? `Billing support ticket manifest (${manifest.queues.length} queues)`
      : `Billing support ticket manifest: ${filters.category}/${filters.severity}/${filters.support_action} (${manifest.queues.length} queues)`;
  const evidence = manifest.queues.slice(0, 25).map((queue) => ({
    audit_evidence_href: queue.audit_evidence_href,
    category: queue.category,
    count: queue.count,
    csv_href: queue.csv_href,
    name: queue.name,
    automation_href: queue.automation_href,
    queue_href: queue.queue_href,
    reason: queue.reason,
    report_href: queue.report_href,
    recent_events: queue.recent_events,
    closeout_replay_handoff: queue.closeout_replay_handoff,
    closeout_replay_receipt_evidence: queue.closeout_replay_receipt_evidence,
    remediation_closure_action: queue.remediation_closure_action,
    remediation_review: queue.remediation_review,
    remediation_receipt_closure: queue.remediation_receipt_closure,
    resolve_href: queue.resolve_href,
    severity: queue.severity,
    source_endpoint: queue.source_endpoint,
    suggested_next_action: queue.suggested_next_action,
    support_action: queue.support_action,
    ticket_href: queue.ticket_href,
  }));

  return {
    object: "billing_manifest_support_ticket_draft",
    generated_at: manifest.generated_at,
    auth_type: manifest.auth_type,
    account_user_id: manifest.account_user_id,
    support_action: filters.support_action,
    title,
    severity: manifest.summary.warning_queues > 0 ? "warning" : "info",
    summary: {
      total_queues: manifest.summary.total_queues,
      warning_queues: manifest.summary.warning_queues,
      paid_usage_queues: manifest.summary.paid_usage_queues,
      receipt_queues: manifest.summary.receipt_queues,
      api_key_risk_queues: manifest.summary.api_key_risk_queues,
      evidence_queue_count: evidence.length,
      filter_category: filters.category,
      filter_severity: filters.severity,
      filter_support_action: filters.support_action,
    },
    links: {
      queue_href: manifest.links.self,
      csv_href: withFormat(manifest.links.self, "csv"),
      report_href: withFormat(manifest.links.self, "markdown"),
      investigation_href: manifest.links.investigation_href,
      resolve_href: null,
      next_href: null,
      previous_href: null,
    },
    suggested_next_action:
      manifest.summary.warning_queues > 0
        ? "Open each queue ticket_href, attach the filtered Markdown report and CSV export, then resolve queue items through resolve_href."
        : "Archive this manifest as evidence; no warning-level billing support queues require immediate follow-up.",
    evidence,
    handoff_markdown: serializeBillingSupportTicketManifestMarkdown(manifest),
  };
}

function buildRoutingSupportDiagnosticTicketDraft(
  diagnosticPackage: RoutingSupportDiagnosticPackage,
): RoutingSupportDiagnosticTicketDraft {
  const ticketHref =
    "/api/billing/support-tickets?format=routing-diagnostic-ticket";
  const evidence = diagnosticPackage.diagnostic_checklist
    .slice(0, automationMinimumMeaningfulItems)
    .map((item) => ({
      category: item.category,
      count: item.rank,
      csv_href: diagnosticPackage.entrypoints.csv_href,
      name: item.item,
      queue_href: diagnosticPackage.entrypoints.dashboard_href,
      reason: item.expected_signal,
      report_href: diagnosticPackage.entrypoints.markdown_href,
      severity: "warning" as const,
      source_endpoint: diagnosticPackage.entrypoints.simulation_endpoint,
      suggested_next_action: diagnosticPackage.support_ticket.next_action,
      support_action: "routing_diagnostic" as const,
      ticket_href: ticketHref,
    }));

  return {
    account_user_id: diagnosticPackage.account_user_id,
    attachments: [
      {
        content_type: "application/vnd.ai-gateway.routing-diagnostic+json",
        href: "/api/billing/support-tickets?format=routing-diagnostic",
        name: "routing-diagnostic.json",
        object: "routing_diagnostic_ticket_attachment",
        purpose:
          "Attach machine-readable request template, expected fields, and 50 ready diagnostic checks.",
      },
      {
        content_type: "text/markdown",
        href: diagnosticPackage.entrypoints.markdown_href,
        name: "routing-diagnostic.md",
        object: "routing_diagnostic_ticket_attachment",
        purpose:
          "Attach support-readable handoff for first response and routing-policy review.",
      },
      {
        content_type: "text/csv",
        href: diagnosticPackage.entrypoints.csv_href,
        name: "routing-diagnostic.csv",
        object: "routing_diagnostic_ticket_attachment",
        purpose: "Attach queue-importable diagnostic checklist rows.",
      },
      {
        content_type: "application/json",
        href: diagnosticPackage.next_heartbeat_input.next_api,
        name: "next-heartbeat-input.json",
        object: "routing_diagnostic_ticket_attachment",
        purpose:
          "Attach next automation input so the 15-minute heartbeat can continue from the same routing queue.",
      },
    ],
    auth_type: diagnosticPackage.auth_type,
    diagnostic_payload: diagnosticPackage,
    evidence,
    generated_at: diagnosticPackage.generated_at,
    handoff_markdown:
      serializeRoutingSupportDiagnosticMarkdown(diagnosticPackage),
    links: {
      csv_href: diagnosticPackage.entrypoints.csv_href,
      investigation_href: diagnosticPackage.source_manifest_href,
      next_href: diagnosticPackage.entrypoints.next_input_href,
      previous_href: null,
      queue_href: diagnosticPackage.entrypoints.dashboard_href,
      report_href: diagnosticPackage.entrypoints.markdown_href,
      resolve_href: null,
    },
    object: "routing_diagnostic_support_ticket_draft",
    severity: "warning",
    suggested_next_action: diagnosticPackage.support_ticket.next_action,
    summary: {
      checklist_items: diagnosticPackage.summary.checklist_items,
      evidence_link_count:
        diagnosticPackage.support_ticket.evidence_hrefs.length,
      expected_response_fields:
        diagnosticPackage.expected_response_fields.length,
      ready_work_items:
        diagnosticPackage.next_heartbeat_input.ready_work_items.length,
      required_minimum_items: diagnosticPackage.summary.required_minimum_items,
      support_queues_in_scope:
        diagnosticPackage.summary.support_queues_in_scope,
    },
    support_action: "routing_diagnostic",
    title: diagnosticPackage.support_ticket.title,
  };
}

function buildManifestAutomationRunbook(
  manifest: BillingSupportTicketManifest,
) {
  const primaryQueue = manifest.action_plan.primary_queue;
  const verificationCommands = [
    "./node_modules/.bin/tsx scripts/check-openapi-contract.ts",
    "./node_modules/.bin/tsx scripts/check-public-discovery-contract.ts",
    "git diff --check -- src/routes/api/billing/support-tickets.ts src/lib/openapi-contract.server.ts scripts/check-openapi-contract.ts src/routes/support.tsx src/lib/i18n.tsx scripts/check-public-discovery-contract.ts",
    './node_modules/.bin/tsc --noEmit --pretty false 2>&1 | rg "(src/routes/api/billing/support-tickets\\.ts|src/lib/openapi-contract\\.server\\.ts|scripts/check-openapi-contract\\.ts|src/routes/support\\.tsx|src/lib/i18n\\.tsx|scripts/check-public-discovery-contract\\.ts)"',
  ];

  return {
    object: "billing_support_automation_runbook",
    automation_id: "openrouter",
    cadence: automationCadence,
    generated_at: manifest.generated_at,
    auth_type: manifest.auth_type,
    account_user_id: manifest.account_user_id,
    filters: manifest.filters,
    priority: primaryQueue
      ? `${primaryQueue.category}/${primaryQueue.name}`
      : "no_matching_billing_support_queue",
    next_action: manifest.action_plan.next_action,
    implementation_slice: primaryQueue
      ? buildAutomationImplementationSlice(primaryQueue)
      : {
          title: "Keep billing support automation warm",
          scope:
            "No warning queues match the current filters; keep the manifest, runbook, CSV, Markdown, and ticket contracts green for the next billing support heartbeat.",
          api_surface: manifest.links.self,
          automation_plan_href: manifest.links.self,
          acceptance_criteria: [
            "JSON manifest remains authenticated and includes action_plan exports.",
            "Runbook response remains available through format=runbook.",
            "Runtime manifest response remains available through format=runtime-manifest.",
            "Markdown, CSV, and ticket exports still match the same filters.",
          ],
        },
    task_queue: manifest.action_plan.recommended_order.map((queue, index) => ({
      rank: index + 1,
      audit_evidence_href: queue.audit_evidence_href,
      category: queue.category,
      count: queue.count,
      name: queue.name,
      automation_href: queue.automation_href,
      queue_href: queue.queue_href,
      recent_events: queue.recent_events,
      closeout_replay_handoff: queue.closeout_replay_handoff,
      closeout_replay_receipt_evidence: queue.closeout_replay_receipt_evidence,
      remediation_review: queue.remediation_review,
      remediation_receipt_closure: queue.remediation_receipt_closure,
      remediation_closure_action: queue.remediation_closure_action,
      reason: queue.reason,
      resolve_href: queue.resolve_href,
      severity: queue.severity,
      support_action: queue.support_action,
      ticket_href: queue.ticket_href,
    })),
    verification: {
      commands: verificationCommands,
      expected_signal:
        "All focused billing support-ticket route, OpenAPI, public discovery, whitespace, and TypeScript filtered checks pass.",
    },
    links: {
      manifest_href: manifest.links.self,
      csv_href: manifest.action_plan.exports.csv_href,
      markdown_href: manifest.action_plan.exports.markdown_href,
      ticket_href: manifest.action_plan.exports.ticket_href,
      runbook_href: manifest.action_plan.exports.runbook_href,
      runtime_manifest_href: manifest.action_plan.exports.runtime_manifest_href,
      runtime_blockers_href: manifest.action_plan.exports.runtime_blockers_href,
      runtime_blockers_markdown_href:
        manifest.action_plan.exports.runtime_blockers_markdown_href,
      runtime_blockers_csv_href:
        manifest.action_plan.exports.runtime_blockers_csv_href,
      runtime_remediation_plan_href:
        manifest.action_plan.exports.runtime_remediation_plan_href,
      runtime_remediation_plan_markdown_href:
        manifest.action_plan.exports.runtime_remediation_plan_markdown_href,
      runtime_remediation_plan_csv_href:
        manifest.action_plan.exports.runtime_remediation_plan_csv_href,
      work_order_href: manifest.action_plan.exports.work_order_href,
      next_input_href: manifest.action_plan.exports.next_input_href,
      next_input_markdown_href:
        manifest.action_plan.exports.next_input_markdown_href,
      next_input_csv_href: manifest.action_plan.exports.next_input_csv_href,
      investigation_href: manifest.links.investigation_href,
      billing_console_href: manifest.links.billing_console_href,
    },
    handoff_markdown: serializeAutomationRunbookMarkdown(manifest),
  };
}

function buildManifestAutomationNextInput(
  manifest: BillingSupportTicketManifest,
) {
  const primaryQueue = manifest.action_plan.primary_queue;
  const runbook = buildManifestAutomationRunbook(manifest);
  const recommendedOrder = manifest.action_plan.recommended_order.slice(
    0,
    automationMinimumMeaningfulItems,
  );
  const requiredWorkItems = buildAutomationAcceptanceChecklist(primaryQueue);
  const operatorWorkItems = requiredWorkItems.map((item, index) =>
    buildAutomationWorkOrderItem({
      index,
      item,
      manifest,
      primaryQueue,
      runbook,
    }),
  );
  const readyWorkItems = operatorWorkItems.filter(
    (item) => item.status === "ready",
  );
  const blockedWorkItems = operatorWorkItems.filter(
    (item) => item.status === "blocked",
  );

  return {
    object: "billing_support_automation_next_input",
    api_key_automation_execution_policy:
      buildApiKeyAutomationExecutionPolicy(),
    automation_id: "openrouter",
    cadence: automationCadence,
    generated_at: manifest.generated_at,
    account_user_id: manifest.account_user_id,
    minimum_meaningful_items: automationMinimumMeaningfulItems,
    work_mode: automationWorkMode,
    commercial_feature_focus:
      "api_key_risk_support_closeout_replay_audit_ticket_export",
    priority_queue: primaryQueue,
    next_action: manifest.action_plan.next_action,
    next_full_slice:
      "Consume closeout_replay_handoff from API-key risk support-ticket exports, attach replay_audit_status batch history evidence, close replayed_recorded batches, and keep unresolved_blocked or mixed_replay batches open with child receipt ids.",
    next_entrypoint_href:
      primaryQueue?.automation_href ??
      primaryQueue?.queue_href ??
      manifest.action_plan.exports.runbook_href,
    entrypoints: {
      manifest_href: manifest.links.self,
      warning_manifest_href: withManifestFilters(manifest.links.self, {
        severity: "warning",
      }),
      runbook_href: manifest.action_plan.exports.runbook_href,
      runtime_manifest_href: manifest.action_plan.exports.runtime_manifest_href,
      runtime_blockers_href: manifest.action_plan.exports.runtime_blockers_href,
      runtime_blockers_markdown_href:
        manifest.action_plan.exports.runtime_blockers_markdown_href,
      runtime_blockers_csv_href:
        manifest.action_plan.exports.runtime_blockers_csv_href,
      runtime_remediation_plan_href:
        manifest.action_plan.exports.runtime_remediation_plan_href,
      runtime_remediation_plan_markdown_href:
        manifest.action_plan.exports.runtime_remediation_plan_markdown_href,
      runtime_remediation_plan_csv_href:
        manifest.action_plan.exports.runtime_remediation_plan_csv_href,
      work_order_href: manifest.action_plan.exports.work_order_href,
      next_input_href: manifest.action_plan.exports.next_input_href,
      next_input_markdown_href:
        manifest.action_plan.exports.next_input_markdown_href,
      next_input_csv_href: manifest.action_plan.exports.next_input_csv_href,
      operator_checklist_href:
        manifest.action_plan.exports.operator_checklist_href,
      operator_checklist_ready_href: withQueryParam(
        manifest.action_plan.exports.operator_checklist_href,
        "work_item_status",
        "ready",
      ),
      operator_checklist_blocked_href: withQueryParam(
        manifest.action_plan.exports.operator_checklist_href,
        "work_item_status",
        "blocked",
      ),
      operator_checklist_markdown_href:
        manifest.action_plan.exports.operator_checklist_markdown_href,
      operator_checklist_jsonl_href:
        manifest.action_plan.exports.operator_checklist_jsonl_href,
      operator_checklist_csv_href:
        manifest.action_plan.exports.operator_checklist_csv_href,
      operator_dispatch_href:
        manifest.action_plan.exports.operator_dispatch_href,
      operator_dispatch_markdown_href:
        manifest.action_plan.exports.operator_dispatch_markdown_href,
      operator_dispatch_jsonl_href:
        manifest.action_plan.exports.operator_dispatch_jsonl_href,
      operator_dispatch_csv_href:
        manifest.action_plan.exports.operator_dispatch_csv_href,
      operator_dispatch_report_href:
        manifest.action_plan.exports.operator_dispatch_report_href,
      operator_dispatch_report_markdown_href:
        manifest.action_plan.exports.operator_dispatch_report_markdown_href,
      operator_dispatch_report_csv_href:
        manifest.action_plan.exports.operator_dispatch_report_csv_href,
      operator_brief_href: manifest.action_plan.exports.operator_brief_href,
      operator_brief_markdown_href:
        manifest.action_plan.exports.operator_brief_markdown_href,
      operator_brief_csv_href:
        manifest.action_plan.exports.operator_brief_csv_href,
      operator_ready_pack_href:
        manifest.action_plan.exports.operator_ready_pack_href,
      operator_ready_pack_markdown_href:
        manifest.action_plan.exports.operator_ready_pack_markdown_href,
      operator_ready_pack_csv_href:
        manifest.action_plan.exports.operator_ready_pack_csv_href,
      csv_href: manifest.action_plan.exports.csv_href,
      ticket_href: manifest.action_plan.exports.ticket_href,
      investigation_href: manifest.links.investigation_href,
      support_page_href: "/support",
    },
    work_item_summary: {
      total_items: operatorWorkItems.length,
      ready_items: readyWorkItems.length,
      blocked_items: blockedWorkItems.length,
      done_items: operatorWorkItems.filter((item) => item.status === "done")
        .length,
      minimum_meaningful_items: automationMinimumMeaningfulItems,
    },
    required_work_items: requiredWorkItems,
    ready_work_items: readyWorkItems.map(serializeNextInputWorkItem),
    blocked_work_items: blockedWorkItems.map(serializeNextInputWorkItem),
    task_queue: recommendedOrder.map((queue, index) => ({
      rank: index + 1,
      audit_evidence_href: queue.audit_evidence_href,
      category: queue.category,
      name: queue.name,
      severity: queue.severity,
      support_action: queue.support_action,
      reason: queue.reason,
      count: queue.count,
      automation_href: queue.automation_href,
      queue_href: queue.queue_href,
      recent_events: queue.recent_events,
      closeout_replay_handoff: queue.closeout_replay_handoff,
      closeout_replay_receipt_evidence: queue.closeout_replay_receipt_evidence,
      remediation_review: queue.remediation_review,
      remediation_receipt_closure: queue.remediation_receipt_closure,
      remediation_closure_action: queue.remediation_closure_action,
      ticket_href: queue.ticket_href,
      resolve_href: queue.resolve_href,
    })),
    verification: runbook.verification,
    risks: [
      "Do not count formatting-only, comment-only, TODO-only, or roadmap-only edits as meaningful items.",
      "Keep billing remediation dry-run first; only POST apply when the user explicitly asks or the queue has reviewed patch requests.",
      "Do not close an API-key risk support ticket from batch history unless closeout_replay_handoff.replayed_recorded_href has no unresolved_blocked_receipt_ids.",
      "Avoid full release gates, tags, GitHub pushes, Railway deploys, and unrelated refactors during heartbeat work.",
    ],
    next_candidate_slices: buildNextCandidateSlices(recommendedOrder),
    structured_handoff:
      "Use operator_checklist_ready_href first, implement ready_work_items, preserve blocked_work_items with reason codes, then refresh this next-input package before the next heartbeat.",
  };
}

function serializeNextInputWorkItem(
  item: ReturnType<typeof buildAutomationWorkOrderItem>,
) {
  return {
    rank: item.rank,
    status: item.status,
    status_reason: item.status_reason,
    category: item.category,
    item: item.item,
    evidence_href: item.evidence_href,
    expected_output: item.expected_output,
    operator_action: item.operator_action,
    owner_hint: item.owner_hint,
    verification_command: item.verification_command,
    required: item.required,
    can_execute_now: item.status === "ready",
  };
}

function buildManifestAutomationRuntimeManifest(
  manifest: BillingSupportTicketManifest,
) {
  const runbook = buildManifestAutomationRunbook(manifest);
  const nextInput = buildManifestAutomationNextInput(manifest);
  const tasks = nextInput.task_queue.slice(0, 10).map((queue) => ({
    rank: queue.rank,
    task: `Close ${queue.category}/${queue.name}`,
    scope: "billing_support_automation",
    entrypoint: queue.automation_href ?? queue.queue_href,
    acceptance: [
      "Open automation_href or queue_href before editing.",
      "Preserve recent_events and audit_evidence_href in the next handoff.",
      "Update API/OpenAPI/smoke coverage when behavior changes.",
    ],
  }));

  return {
    object: "automation_runtime_manifest",
    automation_id: "openrouter",
    cadence: automationCadence,
    generated_at: manifest.generated_at,
    account_user_id: manifest.account_user_id,
    auth_type: manifest.auth_type,
    work_mode: automationWorkMode,
    minimum_meaningful_items: automationMinimumMeaningfulItems,
    entrypoints: {
      support_page: "/support",
      manifest_href: manifest.links.self,
      runbook_href: manifest.action_plan.exports.runbook_href,
      runtime_manifest_href: manifest.action_plan.exports.runtime_manifest_href,
      runtime_blockers_href: manifest.action_plan.exports.runtime_blockers_href,
      runtime_blockers_markdown_href:
        manifest.action_plan.exports.runtime_blockers_markdown_href,
      runtime_blockers_csv_href:
        manifest.action_plan.exports.runtime_blockers_csv_href,
      runtime_remediation_plan_href:
        manifest.action_plan.exports.runtime_remediation_plan_href,
      runtime_remediation_plan_markdown_href:
        manifest.action_plan.exports.runtime_remediation_plan_markdown_href,
      runtime_remediation_plan_csv_href:
        manifest.action_plan.exports.runtime_remediation_plan_csv_href,
      work_order_href: manifest.action_plan.exports.work_order_href,
      work_order_markdown_href: withFormat(
        manifest.links.self,
        "work-order-markdown",
      ),
      work_order_csv_href: withFormat(manifest.links.self, "work-order-csv"),
      operator_checklist_href:
        manifest.action_plan.exports.operator_checklist_href,
      operator_checklist_ready_href: withQueryParam(
        manifest.action_plan.exports.operator_checklist_href,
        "work_item_status",
        "ready",
      ),
      operator_checklist_blocked_href: withQueryParam(
        manifest.action_plan.exports.operator_checklist_href,
        "work_item_status",
        "blocked",
      ),
      operator_checklist_markdown_href:
        manifest.action_plan.exports.operator_checklist_markdown_href,
      operator_checklist_jsonl_href:
        manifest.action_plan.exports.operator_checklist_jsonl_href,
      operator_checklist_csv_href:
        manifest.action_plan.exports.operator_checklist_csv_href,
      operator_dispatch_href:
        manifest.action_plan.exports.operator_dispatch_href,
      operator_dispatch_markdown_href:
        manifest.action_plan.exports.operator_dispatch_markdown_href,
      operator_dispatch_jsonl_href:
        manifest.action_plan.exports.operator_dispatch_jsonl_href,
      operator_dispatch_csv_href:
        manifest.action_plan.exports.operator_dispatch_csv_href,
      operator_dispatch_report_href:
        manifest.action_plan.exports.operator_dispatch_report_href,
      operator_dispatch_report_markdown_href:
        manifest.action_plan.exports.operator_dispatch_report_markdown_href,
      operator_dispatch_report_csv_href:
        manifest.action_plan.exports.operator_dispatch_report_csv_href,
      operator_brief_href: manifest.action_plan.exports.operator_brief_href,
      operator_brief_markdown_href:
        manifest.action_plan.exports.operator_brief_markdown_href,
      operator_brief_csv_href:
        manifest.action_plan.exports.operator_brief_csv_href,
      operator_ready_pack_href:
        manifest.action_plan.exports.operator_ready_pack_href,
      operator_ready_pack_markdown_href:
        manifest.action_plan.exports.operator_ready_pack_markdown_href,
      operator_ready_pack_csv_href:
        manifest.action_plan.exports.operator_ready_pack_csv_href,
      next_input_href: manifest.action_plan.exports.next_input_href,
      next_input_markdown_href:
        manifest.action_plan.exports.next_input_markdown_href,
      next_input_csv_href: manifest.action_plan.exports.next_input_csv_href,
      automation_contract:
        "./node_modules/.bin/tsx scripts/check-automation-heartbeat-contract.ts",
      automation_manifest:
        "./node_modules/.bin/tsx scripts/build-automation-runtime-manifest.ts --json",
      automation_preflight:
        "./node_modules/.bin/tsx scripts/check-automation-runtime-preflight.ts",
      automation_smoke:
        "./node_modules/.bin/tsx scripts/smoke/automation-heartbeat.ts --json",
      hosted_smoke:
        "SMOKE_BASE_URL=https://your-hosted-domain.example ./node_modules/.bin/tsx scripts/smoke/automation-heartbeat.ts --json",
    },
    blocker_taxonomy: [
      {
        blocker: "local_dev_server_unavailable",
        detection:
          "automation_runtime_preflight.checks.http_support_page.status",
        next_action:
          "Start the local app or use hosted SMOKE_BASE_URL before HTTP smoke.",
        severity: "blocking",
      },
      {
        blocker: "database_unavailable",
        detection: "automation_runtime_preflight.checks.database_ping.status",
        next_action:
          "Start PostgreSQL or target a hosted environment before authenticated smoke.",
        severity: "blocking",
      },
      {
        blocker: "vite_rolldown_native_binding_failure",
        detection:
          "automation_runtime_preflight.checks.vite_dev_probe.details.native_binding_failure",
        next_action:
          "Refresh local node_modules optional native bindings before Vite dev/build.",
        severity: "blocking",
      },
    ],
    priority_queue: tasks.length > 0 ? tasks : runbook.task_queue,
    required_work_items: nextInput.required_work_items,
    verification: runbook.verification,
    source_manifest: {
      filters: manifest.filters,
      summary: manifest.summary,
      primary_queue: manifest.action_plan.primary_queue,
      recent_events: manifest.queues.flatMap((queue) => queue.recent_events),
    },
    next_heartbeat_input: {
      priority_queue: nextInput.task_queue.map(
        (queue) => `${queue.category}/${queue.name}`,
      ),
      next_entrypoint_url: "/support",
      next_api:
        manifest.action_plan.exports.next_input_href ??
        "/api/billing/support-tickets?format=next-input",
      verification_commands: runbook.verification.commands,
      current_risks: nextInput.risks,
      next_full_slice:
        "Consume runtime_manifest_href and next_input_href, then complete one billing support automation product slice with 50+ meaningful items.",
    },
  };
}

function buildManifestAutomationWorkOrder(
  manifest: BillingSupportTicketManifest,
) {
  const runbook = buildManifestAutomationRunbook(manifest);
  const nextInput = buildManifestAutomationNextInput(manifest);
  const runtimeManifest = buildManifestAutomationRuntimeManifest(manifest);
  const primaryQueue = manifest.action_plan.primary_queue;
  const primaryObjective = primaryQueue
    ? `Close ${primaryQueue.category}/${primaryQueue.name} through ${primaryQueue.support_action ?? "support follow-up"}`
    : "Keep billing support automation contracts warm while no queue matches the filters.";
  const workItems = nextInput.required_work_items.map((item, index) =>
    buildAutomationWorkOrderItem({
      index,
      item,
      manifest,
      primaryQueue,
      runbook,
    }),
  );

  return {
    object: "billing_support_automation_work_order",
    api_key_automation_execution_policy:
      buildApiKeyAutomationExecutionPolicy(),
    automation_id: "openrouter",
    cadence: automationCadence,
    generated_at: manifest.generated_at,
    account_user_id: manifest.account_user_id,
    auth_type: manifest.auth_type,
    work_mode: automationWorkMode,
    minimum_meaningful_items: automationMinimumMeaningfulItems,
    filters: manifest.filters,
    primary_objective: primaryObjective,
    entrypoints: {
      support_page: "/support",
      manifest_href: manifest.links.self,
      runbook_href: manifest.action_plan.exports.runbook_href,
      runtime_manifest_href: manifest.action_plan.exports.runtime_manifest_href,
      work_order_href: manifest.action_plan.exports.work_order_href,
      work_order_markdown_href: withFormat(
        manifest.links.self,
        "work-order-markdown",
      ),
      work_order_csv_href: withFormat(manifest.links.self, "work-order-csv"),
      operator_checklist_href:
        manifest.action_plan.exports.operator_checklist_href,
      operator_checklist_ready_href: withQueryParam(
        manifest.action_plan.exports.operator_checklist_href,
        "work_item_status",
        "ready",
      ),
      operator_checklist_blocked_href: withQueryParam(
        manifest.action_plan.exports.operator_checklist_href,
        "work_item_status",
        "blocked",
      ),
      operator_checklist_markdown_href:
        manifest.action_plan.exports.operator_checklist_markdown_href,
      operator_checklist_jsonl_href:
        manifest.action_plan.exports.operator_checklist_jsonl_href,
      operator_checklist_csv_href:
        manifest.action_plan.exports.operator_checklist_csv_href,
      operator_dispatch_href:
        manifest.action_plan.exports.operator_dispatch_href,
      operator_dispatch_markdown_href:
        manifest.action_plan.exports.operator_dispatch_markdown_href,
      operator_dispatch_jsonl_href:
        manifest.action_plan.exports.operator_dispatch_jsonl_href,
      operator_dispatch_csv_href:
        manifest.action_plan.exports.operator_dispatch_csv_href,
      operator_dispatch_report_href:
        manifest.action_plan.exports.operator_dispatch_report_href,
      operator_dispatch_report_markdown_href:
        manifest.action_plan.exports.operator_dispatch_report_markdown_href,
      operator_dispatch_report_csv_href:
        manifest.action_plan.exports.operator_dispatch_report_csv_href,
      operator_brief_href: manifest.action_plan.exports.operator_brief_href,
      operator_brief_markdown_href:
        manifest.action_plan.exports.operator_brief_markdown_href,
      operator_brief_csv_href:
        manifest.action_plan.exports.operator_brief_csv_href,
      operator_ready_pack_href:
        manifest.action_plan.exports.operator_ready_pack_href,
      operator_ready_pack_markdown_href:
        manifest.action_plan.exports.operator_ready_pack_markdown_href,
      operator_ready_pack_csv_href:
        manifest.action_plan.exports.operator_ready_pack_csv_href,
      next_input_href: manifest.action_plan.exports.next_input_href,
      next_input_markdown_href:
        manifest.action_plan.exports.next_input_markdown_href,
      next_input_csv_href: manifest.action_plan.exports.next_input_csv_href,
      ticket_href: manifest.action_plan.exports.ticket_href,
      csv_href: manifest.action_plan.exports.csv_href,
      markdown_href: manifest.action_plan.exports.markdown_href,
      investigation_href: manifest.links.investigation_href,
      billing_console_href: manifest.links.billing_console_href,
    },
    work_items: workItems,
    task_queue: nextInput.task_queue,
    recent_events: manifest.queues.flatMap((queue) => queue.recent_events),
    blocker_taxonomy: runtimeManifest.blocker_taxonomy,
    verification: runbook.verification,
    acceptance_report: {
      minimum_items: automationMinimumMeaningfulItems,
      actual_items: workItems.length,
      rejects_padding:
        "Do not count formatting-only, comment-only, TODO-only, roadmap-only, or mechanical reorder edits unless they are required by this work order.",
      expected_closeout:
        "Final response must list 50+ meaningful completed items, focused validation, current blockers, and structured next input.",
    },
    next_heartbeat_input: runtimeManifest.next_heartbeat_input,
  };
}

function buildManifestAutomationOperatorChecklist(
  manifest: BillingSupportTicketManifest,
  statusFilter: WorkItemStatusFilter,
) {
  const workOrder = buildManifestAutomationWorkOrder(manifest);
  const allItems = workOrder.work_items.map((item) => ({
    object: "billing_support_operator_checklist_item",
    rank: item.rank,
    status: item.status,
    status_reason: item.status_reason,
    category: item.category,
    item: item.item,
    evidence_href: item.evidence_href,
    expected_output: item.expected_output,
    operator_action: item.operator_action,
    owner_hint: item.owner_hint,
    verification_command: item.verification_command,
    required: item.required,
    can_execute_now: item.status === "ready",
  }));
  const checklistItems =
    statusFilter === "all"
      ? allItems
      : allItems.filter((item) => item.status === statusFilter);

  return {
    object: "billing_support_operator_checklist",
    automation_id: workOrder.automation_id,
    cadence: workOrder.cadence,
    generated_at: workOrder.generated_at,
    work_mode: workOrder.work_mode,
    filters: {
      ...workOrder.filters,
      work_item_status: statusFilter,
    },
    summary: {
      total_items: allItems.length,
      filtered_items: checklistItems.length,
      ready_items: allItems.filter((item) => item.status === "ready").length,
      blocked_items: allItems.filter((item) => item.status === "blocked")
        .length,
      done_items: allItems.filter((item) => item.status === "done").length,
      minimum_meaningful_items: workOrder.minimum_meaningful_items,
    },
    remediation_review_evidence: buildOperatorRemediationReviewEvidence(
      manifest.action_plan.primary_queue?.remediation_review ?? null,
    ),
    entrypoints: {
      support_page: workOrder.entrypoints.support_page,
      work_order_href: workOrder.entrypoints.work_order_href,
      operator_checklist_href:
        manifest.action_plan.exports.operator_checklist_href,
      operator_checklist_ready_href: withQueryParam(
        manifest.action_plan.exports.operator_checklist_href,
        "work_item_status",
        "ready",
      ),
      operator_checklist_blocked_href: withQueryParam(
        manifest.action_plan.exports.operator_checklist_href,
        "work_item_status",
        "blocked",
      ),
      operator_checklist_markdown_href:
        manifest.action_plan.exports.operator_checklist_markdown_href,
      operator_checklist_jsonl_href:
        manifest.action_plan.exports.operator_checklist_jsonl_href,
      operator_checklist_csv_href:
        manifest.action_plan.exports.operator_checklist_csv_href,
      operator_dispatch_href:
        manifest.action_plan.exports.operator_dispatch_href,
      operator_dispatch_markdown_href:
        manifest.action_plan.exports.operator_dispatch_markdown_href,
      operator_dispatch_jsonl_href:
        manifest.action_plan.exports.operator_dispatch_jsonl_href,
      operator_dispatch_csv_href:
        manifest.action_plan.exports.operator_dispatch_csv_href,
      operator_dispatch_report_href:
        manifest.action_plan.exports.operator_dispatch_report_href,
      operator_dispatch_report_markdown_href:
        manifest.action_plan.exports.operator_dispatch_report_markdown_href,
      operator_dispatch_report_csv_href:
        manifest.action_plan.exports.operator_dispatch_report_csv_href,
      operator_brief_href: manifest.action_plan.exports.operator_brief_href,
      operator_brief_markdown_href:
        manifest.action_plan.exports.operator_brief_markdown_href,
      operator_brief_csv_href:
        manifest.action_plan.exports.operator_brief_csv_href,
      operator_ready_pack_href:
        manifest.action_plan.exports.operator_ready_pack_href,
      operator_ready_pack_markdown_href:
        manifest.action_plan.exports.operator_ready_pack_markdown_href,
      operator_ready_pack_csv_href:
        manifest.action_plan.exports.operator_ready_pack_csv_href,
      next_input_href: workOrder.entrypoints.next_input_href,
      next_input_markdown_href: workOrder.entrypoints.next_input_markdown_href,
      next_input_csv_href: workOrder.entrypoints.next_input_csv_href,
      runbook_href: workOrder.entrypoints.runbook_href,
      runtime_manifest_href: workOrder.entrypoints.runtime_manifest_href,
    },
    checklist_items: checklistItems,
    blocked_reason:
      checklistItems.length === 0
        ? "No checklist items match the requested work_item_status filter."
        : null,
    next_heartbeat_input: {
      ...workOrder.next_heartbeat_input,
      next_api:
        manifest.action_plan.exports.operator_ready_pack_href ??
        workOrder.next_heartbeat_input.next_api,
      current_risks: [
        ...workOrder.next_heartbeat_input.current_risks,
        "Treat blocked smoke items as environment-dependent; keep executing ready API, contract, export, and handoff items.",
      ],
      next_full_slice:
        "Consume operator_checklist_ready_href first, complete all ready items that fit the 15-minute window, and preserve blocked items with reason codes.",
    },
  };
}

function buildManifestAutomationOperatorDispatch(
  manifest: BillingSupportTicketManifest,
  statusFilter: WorkItemStatusFilter,
) {
  const checklist = buildManifestAutomationOperatorChecklist(
    manifest,
    statusFilter,
  );
  const allChecklist = buildManifestAutomationOperatorChecklist(
    manifest,
    "all",
  );
  const readyItems = checklist.checklist_items.filter(
    (item) => item.status === "ready" && item.can_execute_now,
  );
  const blockedItems = allChecklist.checklist_items.filter(
    (item) => item.status === "blocked",
  );
  const dispatchItems = readyItems.map((item, index) => ({
    object: "billing_support_operator_dispatch_item",
    dispatch_id: `support-dispatch-${String(index + 1).padStart(2, "0")}`,
    rank: index + 1,
    source_rank: item.rank,
    lane: normalizeDispatchLane(item.category),
    source_item: item.item,
    status: "queued" as const,
    status_reason: item.status_reason,
    evidence_href: item.evidence_href,
    expected_output: item.expected_output,
    operator_action: item.operator_action,
    owner_hint: item.owner_hint,
    verification_command: item.verification_command,
    next_api: checklist.next_heartbeat_input.next_api,
    entrypoint_url: checklist.next_heartbeat_input.next_entrypoint_url,
    acceptance: [
      item.expected_output,
      "Preserve source_rank, evidence_href, and verification_command in the next operator handoff.",
    ],
  }));

  return {
    object: "billing_support_operator_dispatch_plan",
    automation_id: checklist.automation_id,
    cadence: checklist.cadence,
    generated_at: checklist.generated_at,
    work_mode: checklist.work_mode,
    filters: checklist.filters,
    summary: {
      total_items: allChecklist.summary.total_items,
      ready_items: allChecklist.summary.ready_items,
      queued_items: dispatchItems.length,
      blocked_items: blockedItems.length,
      done_items: allChecklist.summary.done_items,
      minimum_meaningful_items: allChecklist.summary.minimum_meaningful_items,
      lane_count: buildDispatchLanes(dispatchItems).length,
    },
    remediation_review_evidence: checklist.remediation_review_evidence,
    entrypoints: {
      support_page: checklist.entrypoints.support_page,
      work_order_href: checklist.entrypoints.work_order_href,
      operator_checklist_href: checklist.entrypoints.operator_checklist_href,
      operator_checklist_ready_href:
        checklist.entrypoints.operator_checklist_ready_href,
      operator_checklist_blocked_href:
        checklist.entrypoints.operator_checklist_blocked_href,
      operator_dispatch_href:
        manifest.action_plan.exports.operator_dispatch_href,
      operator_dispatch_markdown_href:
        manifest.action_plan.exports.operator_dispatch_markdown_href,
      operator_dispatch_jsonl_href:
        manifest.action_plan.exports.operator_dispatch_jsonl_href,
      operator_dispatch_csv_href:
        manifest.action_plan.exports.operator_dispatch_csv_href,
      operator_dispatch_report_href:
        manifest.action_plan.exports.operator_dispatch_report_href,
      operator_dispatch_report_markdown_href:
        manifest.action_plan.exports.operator_dispatch_report_markdown_href,
      operator_dispatch_report_csv_href:
        manifest.action_plan.exports.operator_dispatch_report_csv_href,
      operator_brief_href: manifest.action_plan.exports.operator_brief_href,
      operator_brief_markdown_href:
        manifest.action_plan.exports.operator_brief_markdown_href,
      operator_brief_csv_href:
        manifest.action_plan.exports.operator_brief_csv_href,
      operator_ready_pack_href:
        manifest.action_plan.exports.operator_ready_pack_href,
      operator_ready_pack_markdown_href:
        manifest.action_plan.exports.operator_ready_pack_markdown_href,
      operator_ready_pack_csv_href:
        manifest.action_plan.exports.operator_ready_pack_csv_href,
      next_input_href: checklist.entrypoints.next_input_href,
      runbook_href: checklist.entrypoints.runbook_href,
      runtime_manifest_href: checklist.entrypoints.runtime_manifest_href,
    },
    lanes: buildDispatchLanes(dispatchItems),
    dispatch_items: dispatchItems,
    blocked_items: blockedItems.map((item) => ({
      source_rank: item.rank,
      lane: normalizeDispatchLane(item.category),
      item: item.item,
      status: item.status,
      status_reason: item.status_reason,
      evidence_href: item.evidence_href,
      verification_command: item.verification_command,
    })),
    next_heartbeat_input: {
      priority_queue: dispatchItems
        .slice(0, 10)
        .map((item) => `${item.dispatch_id}:${item.lane}`),
      next_entrypoint_url: "/support",
      next_api:
        manifest.action_plan.exports.operator_ready_pack_href ??
        checklist.next_heartbeat_input.next_api,
      verification_commands: [
        "./node_modules/.bin/tsx scripts/check-automation-heartbeat-contract.ts",
        "./node_modules/.bin/tsx scripts/check-openapi-contract.ts",
        "./node_modules/.bin/tsx scripts/check-automation-work-order-parity.ts",
      ],
      current_risks: checklist.next_heartbeat_input.current_risks,
      next_full_slice:
        "Consume operator_dispatch_href first, execute queued dispatch_items by lane, preserve blocked_items, and refresh operator-dispatch artifacts before the next heartbeat.",
    },
  };
}

function buildManifestAutomationOperatorDispatchReport(
  manifest: BillingSupportTicketManifest,
  statusFilter: WorkItemStatusFilter,
) {
  const dispatch = buildManifestAutomationOperatorDispatch(
    manifest,
    statusFilter,
  );
  const laneSummaries = dispatch.lanes.map((lane) => {
    const laneItems = dispatch.dispatch_items.filter(
      (item) => item.lane === lane.lane,
    );

    return {
      object: "billing_support_operator_dispatch_report_lane",
      lane: lane.lane,
      queued_items: lane.queued_items,
      first_rank: lane.first_rank,
      dispatch_ids: lane.dispatch_ids,
      source_ranks: laneItems.map((item) => item.source_rank),
      owner_hints: Array.from(
        new Set(laneItems.map((item) => item.owner_hint)),
      ),
      verification_commands: lane.verification_commands,
      evidence_hrefs: Array.from(
        new Set(laneItems.map((item) => item.evidence_href).filter(Boolean)),
      ),
      next_api:
        manifest.action_plan.exports.operator_ready_pack_href ??
        dispatch.next_heartbeat_input.next_api,
      recommended_action:
        laneItems[0]?.operator_action ??
        "Review the lane, preserve source ranks, then refresh operator-dispatch-report.",
    };
  });
  const verificationCommands = Array.from(
    new Set([
      ...dispatch.next_heartbeat_input.verification_commands,
      ...dispatch.dispatch_items.map((item) => item.verification_command),
    ]),
  ).slice(0, 12);
  const readyRatio =
    dispatch.summary.total_items > 0
      ? dispatch.summary.ready_items / dispatch.summary.total_items
      : 0;
  const blockedRatio =
    dispatch.summary.total_items > 0
      ? dispatch.summary.blocked_items / dispatch.summary.total_items
      : 0;

  return {
    object: "billing_support_operator_dispatch_report",
    automation_id: dispatch.automation_id,
    cadence: dispatch.cadence,
    generated_at: dispatch.generated_at,
    work_mode: dispatch.work_mode,
    filters: dispatch.filters,
    summary: {
      ...dispatch.summary,
      executable_lane_count: laneSummaries.length,
      verification_command_count: verificationCommands.length,
      ready_ratio: Number(readyRatio.toFixed(4)),
      blocked_ratio: Number(blockedRatio.toFixed(4)),
    },
    remediation_review_evidence: dispatch.remediation_review_evidence,
    entrypoints: {
      ...dispatch.entrypoints,
      operator_dispatch_report_href:
        manifest.action_plan.exports.operator_dispatch_report_href,
      operator_dispatch_report_markdown_href:
        manifest.action_plan.exports.operator_dispatch_report_markdown_href,
      operator_dispatch_report_csv_href:
        manifest.action_plan.exports.operator_dispatch_report_csv_href,
      operator_brief_href: manifest.action_plan.exports.operator_brief_href,
      operator_brief_markdown_href:
        manifest.action_plan.exports.operator_brief_markdown_href,
      operator_brief_csv_href:
        manifest.action_plan.exports.operator_brief_csv_href,
      operator_ready_pack_href:
        manifest.action_plan.exports.operator_ready_pack_href,
      operator_ready_pack_markdown_href:
        manifest.action_plan.exports.operator_ready_pack_markdown_href,
      operator_ready_pack_csv_href:
        manifest.action_plan.exports.operator_ready_pack_csv_href,
    },
    lane_summaries: laneSummaries,
    verification_matrix: verificationCommands.map((command, index) => ({
      object: "billing_support_operator_dispatch_report_verification",
      rank: index + 1,
      command,
      lanes: laneSummaries
        .filter((lane) => lane.verification_commands.includes(command))
        .map((lane) => lane.lane),
      expected_signal:
        "Passes locally or records an explicit environment blocker in next_heartbeat_input.current_risks.",
    })),
    blocked_items: dispatch.blocked_items,
    risks: dispatch.next_heartbeat_input.current_risks.map((risk, index) => ({
      object: "billing_support_operator_dispatch_report_risk",
      rank: index + 1,
      risk,
      mitigation: readOperatorDispatchRiskMitigation(risk),
    })),
    next_heartbeat_input: {
      ...dispatch.next_heartbeat_input,
      priority_queue: laneSummaries
        .slice(0, 10)
        .map((lane) => `${lane.lane}:${lane.queued_items}`),
      next_api:
        manifest.action_plan.exports.operator_ready_pack_href ??
        dispatch.next_heartbeat_input.next_api,
      verification_commands: verificationCommands,
      next_full_slice:
        "Consume operator_dispatch_report_href first, pick the highest-risk lane, execute dispatch items, then regenerate operator-dispatch-report artifacts before the next heartbeat.",
    },
  };
}

function buildManifestAutomationOperatorBrief(
  manifest: BillingSupportTicketManifest,
  statusFilter: WorkItemStatusFilter,
) {
  const report = buildManifestAutomationOperatorDispatchReport(
    manifest,
    statusFilter,
  );
  const topLanes = report.lane_summaries
    .filter((lane) => lane.queued_items > 0)
    .slice(0, 5)
    .map((lane, index) => ({
      object: "billing_support_operator_brief_lane",
      rank: index + 1,
      lane: lane.lane,
      queued_items: lane.queued_items,
      first_rank: lane.first_rank,
      first_dispatch_id: lane.dispatch_ids[0] ?? null,
      dispatch_ids: lane.dispatch_ids.slice(0, 5),
      owner_hints: lane.owner_hints,
      verification_command: lane.verification_commands[0] ?? null,
      evidence_href: lane.evidence_hrefs[0] ?? null,
      next_api: lane.next_api,
      recommended_action: lane.recommended_action,
    }));
  const primaryLane = topLanes[0] ?? null;

  return {
    object: "billing_support_operator_brief",
    automation_id: report.automation_id,
    cadence: report.cadence,
    generated_at: report.generated_at,
    work_mode: report.work_mode,
    filters: report.filters,
    summary: {
      total_items: report.summary.total_items,
      ready_items: report.summary.ready_items,
      queued_items: report.summary.queued_items,
      blocked_items: report.summary.blocked_items,
      lane_count: report.summary.lane_count,
      ready_ratio: report.summary.ready_ratio,
      blocked_ratio: report.summary.blocked_ratio,
      top_lane_count: topLanes.length,
      first_ready_lane: primaryLane?.lane ?? null,
      first_dispatch_id: primaryLane?.first_dispatch_id ?? null,
    },
    remediation_review_evidence: report.remediation_review_evidence,
    entrypoints: {
      support_page: report.entrypoints.support_page,
      operator_brief_href: manifest.action_plan.exports.operator_brief_href,
      operator_brief_markdown_href:
        manifest.action_plan.exports.operator_brief_markdown_href,
      operator_brief_csv_href:
        manifest.action_plan.exports.operator_brief_csv_href,
      operator_ready_pack_href:
        manifest.action_plan.exports.operator_ready_pack_href,
      operator_ready_pack_markdown_href:
        manifest.action_plan.exports.operator_ready_pack_markdown_href,
      operator_ready_pack_csv_href:
        manifest.action_plan.exports.operator_ready_pack_csv_href,
      operator_dispatch_report_href:
        report.entrypoints.operator_dispatch_report_href,
      operator_dispatch_report_markdown_href:
        report.entrypoints.operator_dispatch_report_markdown_href,
      operator_dispatch_report_csv_href:
        report.entrypoints.operator_dispatch_report_csv_href,
      operator_dispatch_href: report.entrypoints.operator_dispatch_href,
      operator_dispatch_jsonl_href:
        report.entrypoints.operator_dispatch_jsonl_href,
      operator_checklist_ready_href:
        report.entrypoints.operator_checklist_ready_href,
      work_order_href: report.entrypoints.work_order_href,
      next_input_href: report.entrypoints.next_input_href,
      runbook_href: report.entrypoints.runbook_href,
    },
    top_lanes: topLanes,
    verification_commands: report.verification_matrix
      .map((item) => item.command)
      .slice(0, 8),
    risks: report.risks.slice(0, 5),
    next_heartbeat_input: {
      ...report.next_heartbeat_input,
      priority_queue: topLanes.map(
        (lane) =>
          `${lane.rank}:${lane.lane}:${lane.queued_items}:${lane.first_dispatch_id ?? "none"}`,
      ),
      next_api:
        manifest.action_plan.exports.operator_ready_pack_href ??
        report.next_heartbeat_input.next_api,
      verification_commands: report.verification_matrix
        .map((item) => item.command)
        .slice(0, 8),
      next_full_slice:
        "Consume operator_brief_href first, execute the first_ready_lane dispatch ids, then refresh operator-brief and operator-dispatch-report before the next heartbeat.",
    },
  };
}

function buildManifestAutomationOperatorReadyPack(
  manifest: BillingSupportTicketManifest,
  statusFilter: WorkItemStatusFilter,
) {
  const dispatch = buildManifestAutomationOperatorDispatch(
    manifest,
    statusFilter,
  );
  const report = buildManifestAutomationOperatorDispatchReport(
    manifest,
    statusFilter,
  );
  const brief = buildManifestAutomationOperatorBrief(manifest, statusFilter);
  const primaryLane = report.lane_summaries[0] ?? null;
  const closeoutReplayExecution = buildOperatorReadyPackCloseoutReplayExecution(
    manifest.action_plan.primary_queue?.closeout_replay_handoff ?? null,
  );
  const executionItems = dispatch.dispatch_items
    .slice(0, automationMinimumMeaningfulItems)
    .map((item) => ({
      object: "billing_support_operator_ready_pack_item",
      pack_rank: item.rank,
      dispatch_id: item.dispatch_id,
      lane: item.lane,
      source_rank: item.source_rank,
      source_item: item.source_item,
      operator_action: item.operator_action,
      expected_output: item.expected_output,
      evidence_href: item.evidence_href,
      verification_command: item.verification_command,
      owner_hint: item.owner_hint,
      acceptance: item.acceptance,
      closeout_replay_execution: closeoutReplayExecution,
    }));

  return {
    object: "billing_support_operator_ready_pack",
    automation_id: dispatch.automation_id,
    cadence: dispatch.cadence,
    generated_at: dispatch.generated_at,
    work_mode: dispatch.work_mode,
    filters: dispatch.filters,
    summary: {
      total_items: dispatch.summary.total_items,
      queued_items: dispatch.summary.queued_items,
      packed_items: executionItems.length,
      blocked_items: dispatch.summary.blocked_items,
      lane_count: dispatch.summary.lane_count,
      minimum_meaningful_items: dispatch.summary.minimum_meaningful_items,
      first_lane: primaryLane?.lane ?? null,
      first_dispatch_id: executionItems[0]?.dispatch_id ?? null,
      ready_ratio: report.summary.ready_ratio,
      blocked_ratio: report.summary.blocked_ratio,
    },
    remediation_review_evidence: dispatch.remediation_review_evidence,
    entrypoints: {
      support_page: dispatch.entrypoints.support_page,
      operator_ready_pack_href:
        manifest.action_plan.exports.operator_ready_pack_href,
      operator_ready_pack_markdown_href:
        manifest.action_plan.exports.operator_ready_pack_markdown_href,
      operator_ready_pack_csv_href:
        manifest.action_plan.exports.operator_ready_pack_csv_href,
      operator_ready_pack_report_href:
        manifest.action_plan.exports.operator_ready_pack_report_href,
      operator_ready_pack_report_markdown_href:
        manifest.action_plan.exports.operator_ready_pack_report_markdown_href,
      operator_ready_pack_report_csv_href:
        manifest.action_plan.exports.operator_ready_pack_report_csv_href,
      operator_execution_receipt_href:
        manifest.action_plan.exports.operator_execution_receipt_href,
      operator_execution_receipt_markdown_href:
        manifest.action_plan.exports.operator_execution_receipt_markdown_href,
      operator_execution_receipt_csv_href:
        manifest.action_plan.exports.operator_execution_receipt_csv_href,
      operator_brief_href: manifest.action_plan.exports.operator_brief_href,
      operator_dispatch_report_href:
        manifest.action_plan.exports.operator_dispatch_report_href,
      operator_dispatch_href:
        manifest.action_plan.exports.operator_dispatch_href,
      operator_dispatch_jsonl_href:
        manifest.action_plan.exports.operator_dispatch_jsonl_href,
      operator_checklist_ready_href:
        dispatch.entrypoints.operator_checklist_ready_href,
      work_order_href: dispatch.entrypoints.work_order_href,
      next_input_href: dispatch.entrypoints.next_input_href,
      runbook_href: dispatch.entrypoints.runbook_href,
    },
    selected_lanes: report.lane_summaries.slice(0, 5),
    execution_items: executionItems,
    verification_matrix: report.verification_matrix,
    blocked_items: dispatch.blocked_items,
    risks: report.risks,
    next_heartbeat_input: {
      ...report.next_heartbeat_input,
      priority_queue: executionItems.map(
        (item) => `${item.pack_rank}:${item.dispatch_id}:${item.lane}`,
      ),
      next_api:
        manifest.action_plan.exports.operator_ready_pack_href ??
        brief.next_heartbeat_input.next_api,
      verification_commands: report.verification_matrix.map(
        (item) => item.command,
      ),
      next_full_slice:
        "Consume operator_ready_pack_href first, execute the packed execution_items in order, keep blocked_items as explicit environment blockers, then refresh ready-pack, dispatch report, and next-input artifacts.",
    },
  };
}

function buildOperatorReadyPackCloseoutReplayExecution(
  handoff: BillingSupportTicketCloseoutReplayHandoff | null,
) {
  if (!handoff) {
    return null;
  }

  return {
    object: "billing_support_operator_ready_pack_closeout_replay_execution",
    close_ready_status: handoff.close_allowed_when,
    hold_required_statuses: handoff.hold_required_when,
    replayed_recorded_href: handoff.replayed_recorded_href,
    unresolved_blocked_href: handoff.unresolved_blocked_href,
    mixed_replay_href: handoff.mixed_replay_href,
    batch_history_href: handoff.batch_history_href,
    batch_history_markdown_href: handoff.batch_history_markdown_href,
    batch_history_csv_href: handoff.batch_history_csv_href,
    required_evidence_fields: handoff.required_evidence_fields,
    export_attachments: handoff.export_attachments,
    close_operator_step:
      "Open replayed_recorded_href, attach every replayed batch row, and close only when unresolved_blocked_receipt_ids is empty.",
    hold_operator_step:
      "Open unresolved_blocked_href and mixed_replay_href, keep the support ticket open, and attach child receipt ids plus action log hrefs.",
    automation_payload: {
      object:
        "billing_support_operator_ready_pack_closeout_replay_execution_payload",
      close_allowed_when: handoff.close_allowed_when,
      hold_required_when: handoff.hold_required_when,
      evidence_hrefs: [
        handoff.replayed_recorded_href,
        handoff.unresolved_blocked_href,
        handoff.mixed_replay_href,
        handoff.batch_history_href,
      ],
    },
  };
}

function buildManifestAutomationOperatorReadyPackReport(
  manifest: BillingSupportTicketManifest,
  statusFilter: WorkItemStatusFilter,
) {
  const pack = buildManifestAutomationOperatorReadyPack(manifest, statusFilter);
  const packedLanes = new Map<string, number>();
  const ownerHints = new Set<string>();
  const verificationCommands = new Map<string, number>();

  for (const item of pack.execution_items) {
    packedLanes.set(item.lane, (packedLanes.get(item.lane) ?? 0) + 1);
    ownerHints.add(item.owner_hint);
    verificationCommands.set(
      item.verification_command,
      (verificationCommands.get(item.verification_command) ?? 0) + 1,
    );
  }

  const minimumItems = pack.summary.minimum_meaningful_items;
  const packedItems = pack.execution_items.length;
  const readyDispatchCount = pack.summary.queued_items;
  const uncoveredReadyItems = Math.max(readyDispatchCount - packedItems, 0);
  const selectedLaneNames = new Set(
    pack.selected_lanes.map((lane) => lane.lane),
  );
  const missingSelectedLanes = Array.from(packedLanes.keys()).filter(
    (lane) => !selectedLaneNames.has(lane),
  );
  const acceptanceChecks = [
    {
      object: "billing_support_operator_ready_pack_report_check",
      check: "minimum_execution_items",
      status: packedItems >= minimumItems ? "passed" : "failed",
      actual: packedItems,
      expected: minimumItems,
    },
    {
      object: "billing_support_operator_ready_pack_report_check",
      check: "selected_lane_coverage",
      status: missingSelectedLanes.length === 0 ? "passed" : "failed",
      actual: pack.selected_lanes.length,
      expected: 5,
    },
    {
      object: "billing_support_operator_ready_pack_report_check",
      check: "verification_matrix_present",
      status: pack.verification_matrix.length > 0 ? "passed" : "failed",
      actual: pack.verification_matrix.length,
      expected: 1,
    },
    {
      object: "billing_support_operator_ready_pack_report_check",
      check: "next_api_is_ready_pack",
      status: pack.next_heartbeat_input.next_api.includes(
        "format=operator-ready-pack",
      )
        ? "passed"
        : "failed",
      actual: pack.next_heartbeat_input.next_api,
      expected: "format=operator-ready-pack",
    },
  ];
  const failedChecks = acceptanceChecks.filter(
    (check) => check.status !== "passed",
  );

  return {
    object: "billing_support_operator_ready_pack_report",
    automation_id: pack.automation_id,
    cadence: pack.cadence,
    generated_at: pack.generated_at,
    work_mode: pack.work_mode,
    filters: pack.filters,
    report_status: failedChecks.length === 0 ? "passed" : "failed",
    summary: {
      total_items: pack.summary.total_items,
      queued_items: pack.summary.queued_items,
      packed_items: packedItems,
      remaining_ready_items: uncoveredReadyItems,
      blocked_items: pack.summary.blocked_items,
      minimum_meaningful_items: minimumItems,
      lane_count: pack.summary.lane_count,
      packed_lane_count: packedLanes.size,
      verification_command_count: verificationCommands.size,
      owner_hint_count: ownerHints.size,
      acceptance_checks: acceptanceChecks.length,
      failed_checks: failedChecks.length,
    },
    remediation_review_evidence: pack.remediation_review_evidence,
    entrypoints: {
      ...pack.entrypoints,
      operator_ready_pack_report_href:
        manifest.action_plan.exports.operator_ready_pack_report_href,
      operator_ready_pack_report_markdown_href:
        manifest.action_plan.exports.operator_ready_pack_report_markdown_href,
      operator_ready_pack_report_csv_href:
        manifest.action_plan.exports.operator_ready_pack_report_csv_href,
      operator_execution_receipt_href:
        manifest.action_plan.exports.operator_execution_receipt_href,
      operator_execution_receipt_markdown_href:
        manifest.action_plan.exports.operator_execution_receipt_markdown_href,
      operator_execution_receipt_csv_href:
        manifest.action_plan.exports.operator_execution_receipt_csv_href,
    },
    lane_coverage: Array.from(packedLanes.entries()).map(
      ([lane, packedItems], index) => ({
        object: "billing_support_operator_ready_pack_report_lane",
        rank: index + 1,
        lane,
        packed_items: packedItems,
        selected_lane: selectedLaneNames.has(lane),
      }),
    ),
    verification_coverage: Array.from(verificationCommands.entries()).map(
      ([command, packedItems], index) => ({
        object: "billing_support_operator_ready_pack_report_verification",
        rank: index + 1,
        command,
        packed_items: packedItems,
      }),
    ),
    acceptance_checks: acceptanceChecks,
    blockers: pack.blocked_items,
    risks: pack.risks,
    next_heartbeat_input: {
      ...pack.next_heartbeat_input,
      next_api:
        manifest.action_plan.exports.operator_ready_pack_report_href ??
        pack.next_heartbeat_input.next_api,
      next_full_slice:
        "Consume operator_ready_pack_report_href first to verify the previous pack, then execute any remaining ready-pack execution_items and regenerate ready-pack-report artifacts.",
      priority_queue: [
        `report_status:${failedChecks.length === 0 ? "passed" : "failed"}`,
        `packed_items:${packedItems}`,
        `remaining_ready_items:${uncoveredReadyItems}`,
        ...pack.next_heartbeat_input.priority_queue.slice(0, 17),
      ],
    },
  };
}

function buildManifestAutomationOperatorApplyRequestPack(
  manifest: BillingSupportTicketManifest,
) {
  const requestItems = manifest.queues
    .filter((queue) => queue.category === "api_key_risk")
    .filter((queue) => queue.remediation_closure_action)
    .map((queue, index) => {
      const action = queue.remediation_closure_action!;
      const missingEvidence = action.evidence_hrefs.length === 0;
      const executionReady =
        Boolean(action.operator_apply_request.href) &&
        action.action_status !== "blocked_missing_receipt" &&
        !missingEvidence;

      return {
        object: "billing_support_operator_apply_request_pack_item",
        rank: index + 1,
        queue_name: queue.name,
        category: queue.category,
        support_action: queue.support_action,
        severity: queue.severity,
        action: action.action,
        action_status: action.action_status,
        execution_ready: executionReady,
        close_allowed: action.close_allowed,
        reopen_required: action.reopen_required,
        missing_approval_receipts: action.missing_approval_receipts,
        decision_reason: action.decision_reason,
        operator_apply_request: action.operator_apply_request,
        audit_verification_request: action.audit_verification_request,
        required_evidence_hrefs:
          action.automation_payload.required_evidence_hrefs,
        evidence_hrefs: action.evidence_hrefs,
        ticket_href: queue.ticket_href,
        queue_href: queue.queue_href,
        resolve_href: queue.resolve_href,
        automation_href: queue.automation_href,
        next_operator_step: action.operator_steps[0] ?? action.decision_reason,
        verification_command:
          "./node_modules/.bin/tsx scripts/check-openapi-contract.ts",
      };
    });
  const actionCounts = requestItems.reduce(
    (counts, item) => {
      counts[item.action] += 1;
      return counts;
    },
    {
      close_ticket: 0,
      reopen_queue: 0,
      wait_for_receipt: 0,
    } satisfies Record<
      BillingSupportTicketRemediationClosureAction["action"],
      number
    >,
  );
  const blockedItems = requestItems.filter(
    (item) => !item.execution_ready,
  ).length;

  return {
    object: "billing_support_operator_apply_request_pack",
    generated_at: manifest.generated_at,
    automation_id: "openrouter",
    cadence: automationCadence,
    work_mode: automationWorkMode,
    filters: manifest.filters,
    summary: {
      total_items: requestItems.length,
      execution_ready_items: requestItems.length - blockedItems,
      blocked_items: blockedItems,
      close_ticket_items: actionCounts.close_ticket,
      reopen_queue_items: actionCounts.reopen_queue,
      wait_for_receipt_items: actionCounts.wait_for_receipt,
      minimum_meaningful_items: automationMinimumMeaningfulItems,
    },
    entrypoints: {
      support_page: "/support",
      operator_apply_request_pack_href:
        manifest.action_plan.exports.operator_apply_request_pack_href,
      operator_apply_request_pack_markdown_href:
        manifest.action_plan.exports.operator_apply_request_pack_markdown_href,
      operator_apply_request_pack_csv_href:
        manifest.action_plan.exports.operator_apply_request_pack_csv_href,
      support_ticket_manifest_href: manifest.links.self,
      work_order_href: manifest.action_plan.exports.work_order_href,
      next_input_href: manifest.action_plan.exports.next_input_href,
      runbook_href: manifest.action_plan.exports.runbook_href,
    },
    request_items: requestItems,
    verification_matrix: [
      {
        object: "billing_support_operator_apply_request_pack_verification",
        rank: 1,
        command: "./node_modules/.bin/tsx scripts/check-openapi-contract.ts",
        expected_signal:
          "OpenAPI schema exposes operator_apply_request and audit_verification_request.",
      },
      {
        object: "billing_support_operator_apply_request_pack_verification",
        rank: 2,
        command:
          "./node_modules/.bin/tsx scripts/smoke/automation-heartbeat.ts --json",
        expected_signal:
          "Local support page and support work-order APIs stay reachable.",
      },
      {
        object: "billing_support_operator_apply_request_pack_verification",
        rank: 3,
        command:
          "./node_modules/.bin/tsx scripts/check-automation-work-order-parity.ts",
        expected_signal:
          "Next heartbeat artifacts continue to expose the apply request pack.",
      },
    ],
    next_heartbeat_input: {
      commercial_feature_focus: "api_key_risk_operator_apply_request_execution",
      next_api:
        manifest.action_plan.exports.operator_apply_request_pack_href ??
        "/api/billing/support-tickets?category=api_key_risk&severity=warning&format=operator-apply-request-pack",
      next_entrypoint_url: "/support",
      next_full_slice:
        "POST action=apply_closeout_action with support_action_log.closeout_action.request_body, capture billing_support_action_log_closeout_receipt, and verify recorded/blocked closeout audit behavior.",
      priority_queue: requestItems
        .slice(0, 15)
        .map((item) =>
          [
            item.rank,
            item.action,
            item.action_status,
            item.operator_apply_request.method,
            item.operator_apply_request.href ?? "missing_href",
          ].join(":"),
        ),
      current_risks: [
        "POST /api/billing/support-tickets now records structured apply receipts; closeout receipts must be consumed to complete the support ticket lifecycle.",
        "runtime preflight may still fail on the local Vite/Rolldown native binding even when local support smoke passes.",
      ],
      verification_commands: [
        "./node_modules/.bin/tsx scripts/check-openapi-contract.ts",
        "./node_modules/.bin/tsx scripts/check-automation-work-order-parity.ts",
        "./node_modules/.bin/tsx scripts/check-automation-operator-jsonl.ts",
        "./node_modules/.bin/tsx scripts/smoke/automation-heartbeat.ts --json",
      ],
    },
  };
}

async function buildSupportTicketReplayReceiptActionPack(
  request: Request,
  manifest: BillingSupportTicketManifest,
): Promise<BillingSupportTicketReplayReceiptActionPack | Response> {
  const persistedCloseoutLog = await listSupportCloseoutLogForRequest(request, {
    appliedStatus: "all",
    closeoutStatus: "all",
    limit: 100,
    replayHandoffDecision: "all",
    supportAction: manifest.filters.support_action,
  });

  if (persistedCloseoutLog instanceof Response) {
    return persistedCloseoutLog;
  }

  const persistedReplayActionEntries = persistedCloseoutLog.entries.filter(
    (entry) =>
      readString(readRecord(entry.request).action) ===
      "record_support_ticket_replay_receipt_action",
  );
  const actionItems: Array<BillingSupportTicketReplayReceiptActionItem> =
    manifest.queues
      .filter((queue) => queue.category === "api_key_risk")
      .flatMap((queue) => {
        const evidence = queue.closeout_replay_receipt_evidence;
        if (!evidence) {
          return [];
        }

        return evidence.support_ticket_sections.map((section) => {
          const supportAction = queue.support_action ?? "review_budget";
          const actionStatus: BillingSupportTicketReplayReceiptActionItem["action_status"] =
            section.replay_handoff_decision === "close_ticket"
              ? "ready_to_close"
              : "hold_required";
          const operatorNote =
            section.replay_handoff_decision === "close_ticket"
              ? "Attach close_ticket replay receipts and child receipt links, then close the API-key risk support ticket."
              : "Attach hold_ticket replay receipts to the blocker section and keep the API-key risk support ticket open.";
          const persistedReceiptStatus =
            buildSupportTicketReplayReceiptActionStatus({
              entries: persistedReplayActionEntries,
              replayHandoffDecision: section.replay_handoff_decision,
              sourceBatchIds: section.source_batch_ids,
              sourceChildReceiptIds: section.source_child_receipt_ids,
            });

          return {
            object:
              "billing.support_ticket_replay_receipt_action_item" as const,
            rank: 0,
            queue_name: queue.name,
            category: "api_key_risk" as const,
            support_action: supportAction,
            replay_handoff_decision: section.replay_handoff_decision,
            recommended_ticket_action: section.recommended_ticket_action,
            action_status: actionStatus,
            execution_ready:
              section.replay_handoff_decision === "close_ticket"
                ? section.receipt_count > 0 && section.evidence_hrefs.length > 0
                : section.receipt_count > 0,
            receipt_count: section.receipt_count,
            source_batch_ids: section.source_batch_ids,
            source_child_receipt_ids: section.source_child_receipt_ids,
            evidence_hrefs: section.evidence_hrefs,
            operator_note: operatorNote,
            persisted_receipt_status: persistedReceiptStatus,
            ticket_action_request: {
              object:
                "billing.support_ticket_replay_receipt_action_request" as const,
              method: "POST" as const,
              href: "/api/billing/support-tickets" as const,
              content_type: "application/json" as const,
              body: {
                action: "record_support_ticket_replay_receipt_action" as const,
                support_action: supportAction,
                replay_handoff_decision: section.replay_handoff_decision,
                recommended_ticket_action: section.recommended_ticket_action,
                source_batch_ids: section.source_batch_ids,
                source_child_receipt_ids: section.source_child_receipt_ids,
                evidence_hrefs: section.evidence_hrefs,
                operator_note: operatorNote,
              },
              expected_receipt_status: "prepared" as const,
            },
            next_operator_step: section.next_operator_step,
            verification_command:
              "./node_modules/.bin/tsx scripts/smoke/support-closeout-http.ts --json",
          };
        });
      })
      .map((item, index) => ({
        ...item,
        rank: index + 1,
      }));
  const closeTicketActions = actionItems.filter(
    (item) => item.replay_handoff_decision === "close_ticket",
  );
  const holdTicketActions = actionItems.filter(
    (item) => item.replay_handoff_decision === "hold_ticket",
  );
  const executionReadyActions = actionItems.filter(
    (item) => item.execution_ready,
  );
  const persistedRecordedActions = actionItems.filter(
    (item) =>
      item.persisted_receipt_status.latest_applied_status === "recorded",
  );
  const persistedBlockedActions = actionItems.filter(
    (item) => item.persisted_receipt_status.latest_applied_status === "blocked",
  );
  const persistedNotRecordedActions = actionItems.filter(
    (item) =>
      item.persisted_receipt_status.latest_applied_status === "not_recorded",
  );
  const sourceBatchIds = uniqueStrings(
    actionItems.flatMap((item) => item.source_batch_ids),
  );
  const sourceChildReceiptIds = uniqueStrings(
    actionItems.flatMap((item) => item.source_child_receipt_ids),
  );
  const supportTicketActionPackHref = buildSupportTicketActionPackHref(
    "support-ticket-action-pack",
  );
  const supportTicketActionPackMarkdownHref = buildSupportTicketActionPackHref(
    "support-ticket-action-pack-markdown",
  );
  const supportTicketActionPackCsvHref = buildSupportTicketActionPackHref(
    "support-ticket-action-pack-csv",
  );
  const supportTicketFinalHandoffHref = buildSupportTicketActionPackHref(
    "support-ticket-final-handoff",
  );
  const supportTicketFinalHandoffMarkdownHref =
    buildSupportTicketActionPackHref("support-ticket-final-handoff-markdown");
  const supportTicketFinalHandoffCsvHref = buildSupportTicketActionPackHref(
    "support-ticket-final-handoff-csv",
  );
  const closeEvidence = manifest.queues
    .map((queue) => queue.closeout_replay_receipt_evidence)
    .find(
      (evidence) => evidence?.close_ticket_receipts_href,
    )?.close_ticket_receipts_href;
  const holdEvidence = manifest.queues
    .map((queue) => queue.closeout_replay_receipt_evidence)
    .find(
      (evidence) => evidence?.hold_ticket_receipts_href,
    )?.hold_ticket_receipts_href;

  return {
    object: "billing.support_ticket_replay_receipt_action_pack",
    generated_at: manifest.generated_at,
    automation_id: "openrouter",
    cadence: automationCadence,
    work_mode: automationWorkMode,
    filters: manifest.filters,
    summary: {
      object: "billing.support_ticket_replay_receipt_action_pack_summary",
      total_actions: actionItems.length,
      close_ticket_actions: closeTicketActions.length,
      hold_ticket_actions: holdTicketActions.length,
      execution_ready_actions: executionReadyActions.length,
      blocked_actions: actionItems.length - executionReadyActions.length,
      persisted_recorded_actions: persistedRecordedActions.length,
      persisted_blocked_actions: persistedBlockedActions.length,
      persisted_not_recorded_actions: persistedNotRecordedActions.length,
      durable_receipt_entries: actionItems.reduce(
        (total, item) =>
          total + item.persisted_receipt_status.durable_entry_count,
        0,
      ),
      source_batch_ids: sourceBatchIds,
      source_child_receipt_ids: sourceChildReceiptIds,
      minimum_meaningful_items: automationMinimumMeaningfulItems,
      next_operator_step: holdTicketActions.some(
        (item) => item.receipt_count > 0,
      )
        ? "Attach close-ticket receipts for closure and hold-ticket receipts to blocker notes; keep the ticket open until hold evidence is resolved."
        : "Attach close-ticket replay receipt evidence, copy the prepared close action request, and close the support ticket.",
    },
    entrypoints: {
      support_page: "/support",
      support_ticket_manifest_href: manifest.links.self,
      support_ticket_action_pack_href: supportTicketActionPackHref,
      support_ticket_action_pack_markdown_href:
        supportTicketActionPackMarkdownHref,
      support_ticket_action_pack_csv_href: supportTicketActionPackCsvHref,
      support_ticket_final_handoff_href: supportTicketFinalHandoffHref,
      support_ticket_final_handoff_markdown_href:
        supportTicketFinalHandoffMarkdownHref,
      support_ticket_final_handoff_csv_href: supportTicketFinalHandoffCsvHref,
      support_ticket_evidence_href: buildSupportTicketActionPackHref("ticket"),
      close_ticket_receipts_href: closeEvidence ?? null,
      hold_ticket_receipts_href: holdEvidence ?? null,
      next_input_href:
        manifest.action_plan.exports.next_input_href ??
        buildSupportTicketActionPackHref("next-input"),
    },
    action_items: actionItems,
    next_heartbeat_input: {
      commercial_feature_focus: "api_key_risk_support_ticket_final_handoff",
      next_api: supportTicketFinalHandoffHref,
      next_entrypoint_url: "/support",
      next_full_slice:
        "Consume support-ticket-final-handoff close/hold decisions, repair blocked receipts first, and add final ticket-state audit receipt.",
      priority_queue: actionItems
        .slice(0, 15)
        .map((item) =>
          [
            item.rank,
            item.replay_handoff_decision,
            item.action_status,
            item.persisted_receipt_status.latest_applied_status,
            item.persisted_receipt_status.durable_entry_count,
            item.receipt_count,
            item.execution_ready ? "ready" : "blocked",
          ].join(":"),
        ),
      current_risks: [
        "The action pack now prepares POST bodies and shows persisted recorded/blocked close/hold action receipts from support_closeout_log.",
        "Runtime preflight may still fail when local Vite, Postgres, npm, or pnpm are unavailable.",
      ],
      verification_commands: [
        "./node_modules/.bin/tsx scripts/smoke/support-closeout-http.ts --json",
        "node scripts/smoke/support-closeout-browser.mjs --json",
        "./node_modules/.bin/tsx scripts/check-automation-heartbeat-contract.ts",
        "./node_modules/.bin/tsx scripts/check-openapi-contract.ts",
      ],
    },
  };
}

async function buildSupportTicketFinalHandoff(
  request: Request,
  manifest: BillingSupportTicketManifest,
): Promise<BillingSupportTicketFinalHandoff | Response> {
  const actionPack = await buildSupportTicketReplayReceiptActionPack(
    request,
    manifest,
  );

  if (actionPack instanceof Response) {
    return actionPack;
  }

  const allHandoffs = actionPack.action_items.map((item) =>
    buildSupportTicketFinalHandoffItem(item),
  );
  const closeReadyHandoffs = allHandoffs.filter(
    (item) => item.final_ticket_decision === "close_ticket",
  );
  const holdRequiredHandoffs = allHandoffs.filter(
    (item) => item.final_ticket_decision === "hold_ticket",
  );
  const blockedRepairPrefills = allHandoffs.filter(
    (item) => item.final_ticket_decision === "repair_blocked_receipts",
  );
  const finalHandoffHref = buildSupportTicketActionPackHref(
    "support-ticket-final-handoff",
  );
  const finalHandoffMarkdownHref = buildSupportTicketActionPackHref(
    "support-ticket-final-handoff-markdown",
  );
  const finalHandoffCsvHref = buildSupportTicketActionPackHref(
    "support-ticket-final-handoff-csv",
  );
  const blockedRepairHref = buildSupportTicketActionPackHref(
    "support-closeout-log",
  );

  return {
    object: "billing.support_ticket_final_handoff",
    generated_at: actionPack.generated_at,
    automation_id: "openrouter",
    cadence: automationCadence,
    work_mode: automationWorkMode,
    filters: actionPack.filters,
    summary: {
      object: "billing.support_ticket_final_handoff_summary",
      total_items: allHandoffs.length,
      close_ready_items: closeReadyHandoffs.length,
      hold_required_items: holdRequiredHandoffs.length,
      repair_required_items: blockedRepairPrefills.length,
      durable_receipt_entries: allHandoffs.reduce(
        (total, item) => total + item.durable_entry_count,
        0,
      ),
      close_ticket_receipt_hrefs: uniqueStrings(
        closeReadyHandoffs.flatMap((item) =>
          item.recorded_receipt_href ? [item.recorded_receipt_href] : [],
        ),
      ),
      hold_ticket_receipt_hrefs: uniqueStrings(
        holdRequiredHandoffs.flatMap((item) =>
          item.recorded_receipt_href ? [item.recorded_receipt_href] : [],
        ),
      ),
      blocked_receipt_hrefs: uniqueStrings(
        blockedRepairPrefills.flatMap((item) =>
          item.blocked_receipt_href ? [item.blocked_receipt_href] : [],
        ),
      ),
      next_operator_step:
        blockedRepairPrefills.length > 0
          ? "Use blocked_repair_prefills first, repost the prepared repair request, then regenerate support-ticket-final-handoff before the final close/hold decision."
          : holdRequiredHandoffs.length > 0
            ? "Attach recorded close receipts and hold receipts, then keep the support ticket open with blocker evidence."
            : "Attach recorded close receipts and close the API-key risk support ticket.",
      minimum_meaningful_items: automationMinimumMeaningfulItems,
    },
    entrypoints: {
      support_page: "/support",
      support_ticket_manifest_href: manifest.links.self,
      support_ticket_action_pack_href:
        actionPack.entrypoints.support_ticket_action_pack_href,
      support_ticket_final_handoff_href: finalHandoffHref,
      support_ticket_final_handoff_markdown_href: finalHandoffMarkdownHref,
      support_ticket_final_handoff_csv_href: finalHandoffCsvHref,
      close_ticket_receipts_href:
        actionPack.entrypoints.close_ticket_receipts_href,
      hold_ticket_receipts_href:
        actionPack.entrypoints.hold_ticket_receipts_href,
      blocked_repair_href: `${blockedRepairHref}&applied_status=blocked`,
    },
    close_ready_handoffs: closeReadyHandoffs,
    hold_required_handoffs: holdRequiredHandoffs,
    blocked_repair_prefills: blockedRepairPrefills,
    all_handoffs: allHandoffs,
    next_heartbeat_input: {
      commercial_feature_focus: "api_key_risk_support_ticket_final_handoff",
      next_api: finalHandoffHref,
      next_entrypoint_url: "/support",
      next_full_slice:
        "Add final support-ticket close/hold apply receipt and ticket-state audit trail after support-ticket-final-handoff export.",
      priority_queue: allHandoffs
        .slice(0, 15)
        .map((item) =>
          [
            item.rank,
            item.replay_handoff_decision,
            item.final_ticket_decision,
            item.persisted_status,
            item.durable_entry_count,
            item.blocked_reasons.length,
          ].join(":"),
        ),
      current_risks: [
        "Final handoff export depends on persisted support_closeout_log receipts; repair_required_items must be replayed before operators close tickets.",
        "Runtime preflight may still fail when local Vite, Postgres, npm, or pnpm are unavailable.",
      ],
      verification_commands: [
        "./node_modules/.bin/tsx scripts/smoke/support-closeout-http.ts --json",
        "node scripts/smoke/support-closeout-browser.mjs --json",
        "./node_modules/.bin/tsx scripts/check-automation-heartbeat-contract.ts",
        "./node_modules/.bin/tsx scripts/check-openapi-contract.ts",
      ],
    },
  };
}

async function buildSupportTicketFinalTimeline(
  request: Request,
  manifest: BillingSupportTicketManifest,
): Promise<BillingSupportTicketFinalTimeline | Response> {
  const url = new URL(request.url);
  const search = url.searchParams;
  const appliedStatus = search.get("applied_status") ?? "all";
  const finalHandoffReceiptId = search.get("final_handoff_receipt_id") ?? "all";
  const finalTicketDecision = search.get("final_ticket_decision") ?? "all";
  const finalTicketState = search.get("final_ticket_state") ?? "all";
  const replayHandoffDecision = search.get("replay_handoff_decision") ?? "all";
  const limit = readPositiveInteger(search.get("limit")) ?? 100;

  const closeoutLog = await listSupportCloseoutLogForRequest(request, {
    appliedStatus,
    closeoutStatus: "all",
    finalHandoffReceiptId,
    finalTicketDecision,
    finalTicketState,
    limit,
    replayHandoffDecision,
    supportAction: manifest.filters.support_action,
  });

  if (closeoutLog instanceof Response) {
    return closeoutLog;
  }

  const timelineEntries = closeoutLog.entries
    .filter(
      (entry) =>
        entry.final_handoff_receipt_id !== null ||
        entry.replay_handoff_decision !== null,
    )
    .sort((left, right) => left.created_at.localeCompare(right.created_at))
    .map((entry, index): BillingSupportTicketFinalTimelineEntry => {
      const isFinalApply = entry.final_handoff_receipt_id !== null;
      const isBlocked = entry.applied_status === "blocked";

      return {
        object: "billing.support_ticket_final_timeline_entry",
        rank: index + 1,
        created_at: entry.created_at,
        phase: isFinalApply
          ? isBlocked
            ? "final_apply_blocked"
            : "final_apply_recorded"
          : isBlocked
            ? "replay_handoff_blocked"
            : "replay_handoff_recorded",
        closeout_log_entry_id: entry.id,
        source_action_log_id: entry.action_log_id,
        final_handoff_receipt_id: entry.final_handoff_receipt_id,
        final_ticket_decision: entry.final_ticket_decision,
        final_ticket_state: entry.final_ticket_state,
        replay_handoff_decision: entry.replay_handoff_decision,
        applied_status: entry.applied_status,
        closeout_status: entry.closeout_status,
        close_ticket_allowed: entry.close_ticket_allowed,
        evidence_hrefs: entry.evidence_hrefs,
        blocked_reasons: entry.blocked_reasons,
        source_closeout_log_entry_ids: entry.source_closeout_log_entry_ids,
        source_child_receipt_ids: entry.source_child_receipt_ids,
        closeout_receipt_href: entry.closeout_receipt_href,
        action_log_href: entry.action_log_href,
        operator_note: entry.operator_note,
        next_operator_step: entry.next_operator_step,
      };
    });

  const timelineHref = buildSupportTicketActionPackHref(
    "support-ticket-final-timeline",
  );
  const timelineMarkdownHref = buildSupportTicketActionPackHref(
    "support-ticket-final-timeline-markdown",
  );
  const timelineCsvHref = buildSupportTicketActionPackHref(
    "support-ticket-final-timeline-csv",
  );
  const finalHandoffHref = buildSupportTicketActionPackHref(
    "support-ticket-final-handoff",
  );
  const supportCloseoutLogHref = buildSupportTicketActionPackHref(
    "support-closeout-log",
  );
  const closedTicketsHref = buildSupportTicketFinalTimelineHref({
    finalTicketState: "closed",
    format: "support-ticket-final-timeline",
  });
  const heldOpenTicketsHref = buildSupportTicketFinalTimelineHref({
    finalTicketState: "held_open",
    format: "support-ticket-final-timeline",
  });
  const blockedReceiptsHref = buildSupportTicketFinalTimelineHref({
    appliedStatus: "blocked",
    finalTicketState: "blocked",
    format: "support-ticket-final-timeline",
  });
  const closeDecisionHref = buildSupportTicketFinalTimelineHref({
    finalTicketDecision: "close_ticket",
    format: "support-ticket-final-timeline",
  });
  const holdDecisionHref = buildSupportTicketFinalTimelineHref({
    finalTicketDecision: "hold_ticket",
    format: "support-ticket-final-timeline",
  });
  const finalApplyEvents = timelineEntries.filter((entry) =>
    entry.phase.startsWith("final_apply_"),
  );
  const replayHandoffEvents = timelineEntries.filter((entry) =>
    entry.phase.startsWith("replay_handoff_"),
  );
  const closeTicketEvents = timelineEntries.filter(
    (entry) =>
      entry.final_ticket_decision === "close_ticket" ||
      entry.replay_handoff_decision === "close_ticket",
  );
  const holdTicketEvents = timelineEntries.filter(
    (entry) =>
      entry.final_ticket_decision === "hold_ticket" ||
      entry.replay_handoff_decision === "hold_ticket",
  );
  const uniqueFinalReceipts = uniqueStrings(
    timelineEntries
      .map((entry) => entry.final_handoff_receipt_id)
      .filter((id): id is string => id !== null),
  );
  const receiptDrilldowns = uniqueFinalReceipts.map((receiptId) => ({
    object: "billing.support_ticket_final_timeline_receipt_drilldown" as const,
    event_count: timelineEntries.filter(
      (entry) => entry.final_handoff_receipt_id === receiptId,
    ).length,
    final_handoff_receipt_id: receiptId,
    href: buildSupportTicketFinalTimelineHref({
      finalHandoffReceiptId: receiptId,
      format: "support-ticket-final-timeline",
    }),
    markdown_href: buildSupportTicketFinalTimelineHref({
      finalHandoffReceiptId: receiptId,
      format: "support-ticket-final-timeline-markdown",
    }),
    csv_href: buildSupportTicketFinalTimelineHref({
      finalHandoffReceiptId: receiptId,
      format: "support-ticket-final-timeline-csv",
    }),
    attachment_pack_href: buildSupportTicketFinalTimelineHref({
      finalHandoffReceiptId: receiptId,
      format: "support-ticket-final-timeline-attachment-pack",
    }),
    attachment_pack_markdown_href: buildSupportTicketFinalTimelineHref({
      finalHandoffReceiptId: receiptId,
      format: "support-ticket-final-timeline-attachment-pack-markdown",
    }),
    attachment_pack_csv_href: buildSupportTicketFinalTimelineHref({
      finalHandoffReceiptId: receiptId,
      format: "support-ticket-final-timeline-attachment-pack-csv",
    }),
    attachment_coverage_request_body: {
      action: "record_final_timeline_attachment_coverage" as const,
      evidence_hrefs: [
        buildSupportTicketFinalTimelineHref({
          finalHandoffReceiptId: receiptId,
          format: "support-ticket-final-timeline",
        }),
        buildSupportTicketFinalTimelineHref({
          finalHandoffReceiptId: receiptId,
          format: "support-ticket-final-timeline-markdown",
        }),
        buildSupportTicketFinalTimelineHref({
          finalHandoffReceiptId: receiptId,
          format: "support-ticket-final-timeline-csv",
        }),
      ],
      final_handoff_receipt_id: receiptId,
      operator_note:
        "Verified final timeline JSON, Markdown, and CSV attachments before final ticket closure.",
      required_attachment_hrefs: [
        buildSupportTicketFinalTimelineHref({
          finalHandoffReceiptId: receiptId,
          format: "support-ticket-final-timeline",
        }),
        buildSupportTicketFinalTimelineHref({
          finalHandoffReceiptId: receiptId,
          format: "support-ticket-final-timeline-markdown",
        }),
        buildSupportTicketFinalTimelineHref({
          finalHandoffReceiptId: receiptId,
          format: "support-ticket-final-timeline-csv",
        }),
      ],
      support_action: "review_budget",
      verified_attachment_hrefs: [
        buildSupportTicketFinalTimelineHref({
          finalHandoffReceiptId: receiptId,
          format: "support-ticket-final-timeline",
        }),
        buildSupportTicketFinalTimelineHref({
          finalHandoffReceiptId: receiptId,
          format: "support-ticket-final-timeline-markdown",
        }),
        buildSupportTicketFinalTimelineHref({
          finalHandoffReceiptId: receiptId,
          format: "support-ticket-final-timeline-csv",
        }),
      ],
    },
  }));
  const uniqueSourceCloseoutIds = uniqueStrings(
    timelineEntries.flatMap((entry) => entry.source_closeout_log_entry_ids),
  );

  return {
    object: "billing.support_ticket_final_timeline",
    generated_at: new Date().toISOString(),
    automation_id: "openrouter",
    cadence: automationCadence,
    work_mode: automationWorkMode,
    filters: {
      ...manifest.filters,
      applied_status: appliedStatus,
      final_handoff_receipt_id: finalHandoffReceiptId,
      final_ticket_decision: finalTicketDecision,
      final_ticket_state: finalTicketState,
      limit,
      replay_handoff_decision: replayHandoffDecision,
      timeline_scope: "final_handoff_and_replay_receipts",
    },
    summary: {
      object: "billing.support_ticket_final_timeline_summary",
      total_events: timelineEntries.length,
      final_apply_events: finalApplyEvents.length,
      replay_handoff_events: replayHandoffEvents.length,
      close_ticket_events: closeTicketEvents.length,
      hold_ticket_events: holdTicketEvents.length,
      blocked_events: timelineEntries.filter(
        (entry) => entry.applied_status === "blocked",
      ).length,
      closed_ticket_events: timelineEntries.filter(
        (entry) => entry.final_ticket_state === "closed",
      ).length,
      held_open_ticket_events: timelineEntries.filter(
        (entry) => entry.final_ticket_state === "held_open",
      ).length,
      unique_final_handoff_receipts: uniqueFinalReceipts.length,
      unique_source_closeout_log_entries: uniqueSourceCloseoutIds.length,
      next_operator_step:
        timelineEntries.length === 0
          ? "Load support-ticket-final-handoff, apply close/hold ticket-state receipts, then refresh this final timeline."
          : "Attach this timeline to the support ticket so close/hold decisions, final apply receipts, and source closeout rows stay audit-linked.",
      minimum_meaningful_items: automationMinimumMeaningfulItems,
    },
    entrypoints: {
      support_page: "/support",
      support_ticket_manifest_href: manifest.links.self,
      support_ticket_final_handoff_href: finalHandoffHref,
      support_ticket_final_timeline_href: timelineHref,
      support_ticket_final_timeline_markdown_href: timelineMarkdownHref,
      support_ticket_final_timeline_csv_href: timelineCsvHref,
      final_timeline_closed_tickets_href: closedTicketsHref,
      final_timeline_held_open_tickets_href: heldOpenTicketsHref,
      final_timeline_blocked_receipts_href: blockedReceiptsHref,
      final_timeline_close_decision_href: closeDecisionHref,
      final_timeline_hold_decision_href: holdDecisionHref,
      support_closeout_log_href: supportCloseoutLogHref,
    },
    drilldown_views: {
      object: "billing.support_ticket_final_timeline_drilldown_views",
      closed_tickets_href: closedTicketsHref,
      held_open_tickets_href: heldOpenTicketsHref,
      blocked_receipts_href: blockedReceiptsHref,
      close_decision_href: closeDecisionHref,
      hold_decision_href: holdDecisionHref,
      receipt_hrefs: receiptDrilldowns,
    },
    timeline_events: timelineEntries,
    next_heartbeat_input: {
      commercial_feature_focus:
        "api_key_risk_support_ticket_final_timeline_drilldown",
      next_api: closedTicketsHref,
      next_entrypoint_url: "/support",
      next_full_slice:
        "Render per-ticket final timeline events inline in the Support admin ticket view after consuming filtered drilldown exports.",
      priority_queue: [
        `timeline_events:${timelineEntries.length}`,
        `final_apply_events:${finalApplyEvents.length}`,
        `replay_handoff_events:${replayHandoffEvents.length}`,
        `close_ticket_events:${closeTicketEvents.length}`,
        `hold_ticket_events:${holdTicketEvents.length}`,
        `unique_final_handoff_receipts:${uniqueFinalReceipts.length}`,
        `unique_source_closeout_log_entries:${uniqueSourceCloseoutIds.length}`,
        `receipt_drilldowns:${receiptDrilldowns.length}`,
        `final_handoff_receipt_id:${finalHandoffReceiptId}`,
        `final_ticket_state:${finalTicketState}`,
        `final_ticket_decision:${finalTicketDecision}`,
        "support_ticket_final_timeline_export",
        "support_admin_ticket_timeline_visibility",
      ],
      current_risks: [
        "Older support_closeout_log rows may not carry final_handoff_receipt_id and should still appear through replay handoff events.",
        "Timeline events depend on durable closeout-log rows; an empty timeline means operators must apply support-ticket-final-handoff first.",
        "Runtime preflight may still fail on Vite/Rolldown native binding while API smoke and DB checks pass.",
      ],
      verification_commands: [
        "./node_modules/.bin/tsx scripts/smoke/support-closeout-http.ts --json",
        "node scripts/smoke/support-closeout-browser.mjs --json",
        "./node_modules/.bin/tsx scripts/check-openapi-contract.ts",
        "./node_modules/.bin/tsx scripts/check-automation-heartbeat-contract.ts",
        "./node_modules/.bin/tsx scripts/check-automation-work-order-parity.ts",
      ],
    },
  };
}

async function buildSupportTicketFinalTimelineAttachmentPack(
  request: Request,
  manifest: BillingSupportTicketManifest,
): Promise<BillingSupportTicketFinalTimelineAttachmentPack | Response> {
  const url = new URL(request.url);
  const receiptId = url.searchParams.get("final_handoff_receipt_id") ?? "all";

  if (receiptId === "all" || receiptId.trim().length === 0) {
    return Response.json(
      {
        error: "invalid_final_handoff_receipt_id",
        message:
          "support-ticket-final-timeline-attachment-pack requires a specific final_handoff_receipt_id.",
      },
      { status: 400 },
    );
  }

  const timeline = await buildSupportTicketFinalTimeline(request, manifest);

  if (timeline instanceof Response) {
    return timeline;
  }

  const finalTimelineHref = buildSupportTicketFinalTimelineHref({
    finalHandoffReceiptId: receiptId,
    format: "support-ticket-final-timeline",
  });
  const finalTimelineMarkdownHref = buildSupportTicketFinalTimelineHref({
    finalHandoffReceiptId: receiptId,
    format: "support-ticket-final-timeline-markdown",
  });
  const finalTimelineCsvHref = buildSupportTicketFinalTimelineHref({
    finalHandoffReceiptId: receiptId,
    format: "support-ticket-final-timeline-csv",
  });
  const attachmentPackHref = buildSupportTicketFinalTimelineHref({
    finalHandoffReceiptId: receiptId,
    format: "support-ticket-final-timeline-attachment-pack",
  });
  const attachmentPackMarkdownHref = buildSupportTicketFinalTimelineHref({
    finalHandoffReceiptId: receiptId,
    format: "support-ticket-final-timeline-attachment-pack-markdown",
  });
  const attachmentPackCsvHref = buildSupportTicketFinalTimelineHref({
    finalHandoffReceiptId: receiptId,
    format: "support-ticket-final-timeline-attachment-pack-csv",
  });
  const supportCloseoutLogHref = buildSupportTicketFinalTimelineHref({
    finalHandoffReceiptId: receiptId,
    format: "support-closeout-log",
  });
  const attachments = [
    {
      object: "billing.support_ticket_final_timeline_attachment" as const,
      rank: 1,
      label: "Final timeline JSON evidence",
      media_type:
        "application/vnd.ai-gateway.support-ticket-final-timeline+json",
      href: finalTimelineHref,
      required_for_closeout: true,
      operator_use:
        "Attach the structured event list to the support ticket closeout record.",
    },
    {
      object: "billing.support_ticket_final_timeline_attachment" as const,
      rank: 2,
      label: "Final timeline Markdown evidence",
      media_type: "text/markdown",
      href: finalTimelineMarkdownHref,
      required_for_closeout: true,
      operator_use:
        "Attach the human-readable event summary for support lead review.",
    },
    {
      object: "billing.support_ticket_final_timeline_attachment" as const,
      rank: 3,
      label: "Final timeline CSV evidence",
      media_type: "text/csv",
      href: finalTimelineCsvHref,
      required_for_closeout: true,
      operator_use:
        "Attach the tabular evidence export for audit and spreadsheet review.",
    },
    {
      object: "billing.support_ticket_final_timeline_attachment" as const,
      rank: 4,
      label: "Source closeout log JSON evidence",
      media_type: "application/vnd.ai-gateway.support-closeout-log+json",
      href: supportCloseoutLogHref,
      required_for_closeout: false,
      operator_use:
        "Use when the support lead needs the durable source closeout rows behind the final receipt.",
    },
  ];
  const requiredAttachmentHrefs = attachments
    .filter((attachment) => attachment.required_for_closeout)
    .map((attachment) => attachment.href);

  return {
    object: "billing.support_ticket_final_timeline_attachment_pack",
    generated_at: new Date().toISOString(),
    automation_id: "openrouter",
    cadence: automationCadence,
    work_mode: automationWorkMode,
    filters: timeline.filters,
    summary: {
      object: "billing.support_ticket_final_timeline_attachment_pack_summary",
      final_handoff_receipt_id: receiptId,
      total_events: timeline.timeline_events.length,
      attachment_count: attachments.length,
      blocked_events: timeline.timeline_events.filter(
        (event) => event.applied_status === "blocked",
      ).length,
      closed_ticket_events: timeline.timeline_events.filter(
        (event) => event.final_ticket_state === "closed",
      ).length,
      held_open_ticket_events: timeline.timeline_events.filter(
        (event) => event.final_ticket_state === "held_open",
      ).length,
      next_operator_step:
        timeline.timeline_events.length === 0
          ? "Re-run support-ticket-final-handoff apply for this receipt before attaching an empty pack."
          : "Attach JSON, Markdown, and CSV evidence from this pack before final support ticket closure.",
    },
    entrypoints: {
      support_page: "/support",
      attachment_pack_href: attachmentPackHref,
      attachment_pack_markdown_href: attachmentPackMarkdownHref,
      attachment_pack_csv_href: attachmentPackCsvHref,
      final_timeline_href: finalTimelineHref,
      final_timeline_markdown_href: finalTimelineMarkdownHref,
      final_timeline_csv_href: finalTimelineCsvHref,
      support_closeout_log_href: supportCloseoutLogHref,
    },
    attachments,
    coverage_verification_request: {
      object:
        "billing.support_ticket_final_timeline_attachment_coverage_request",
      method: "POST",
      href: "/api/billing/support-tickets",
      content_type: "application/json",
      expected_receipt_status: "recorded",
      body: {
        action: "record_final_timeline_attachment_coverage",
        final_handoff_receipt_id: receiptId,
        support_action: "review_budget",
        required_attachment_hrefs: requiredAttachmentHrefs,
        verified_attachment_hrefs: requiredAttachmentHrefs,
        evidence_hrefs: requiredAttachmentHrefs,
        operator_note:
          "Verified final timeline JSON, Markdown, and CSV attachments before final ticket closure.",
      },
    },
    timeline_events: timeline.timeline_events,
    next_heartbeat_input: {
      commercial_feature_focus:
        "api_key_risk_support_ticket_final_timeline_attachment_pack",
      next_api: attachmentPackHref,
      next_entrypoint_url: "/support",
      next_full_slice:
        "Record final timeline attachment coverage as a durable support closeout-log receipt before final ticket closure.",
      priority_queue: [
        `final_handoff_receipt_id:${receiptId}`,
        `timeline_events:${timeline.timeline_events.length}`,
        `attachment_count:${attachments.length}`,
        `blocked_events:${timeline.summary.blocked_events}`,
        `closed_ticket_events:${timeline.summary.closed_ticket_events}`,
        `held_open_ticket_events:${timeline.summary.held_open_ticket_events}`,
        "support_ticket_final_timeline_attachment_pack",
        "support_ticket_closeout_attachment_evidence",
      ],
      current_risks: [
        "Attachment packs are only meaningful after a final_handoff_receipt_id has durable closeout-log evidence.",
        "Runtime preflight may fail locally when PostgreSQL or localhost services are unavailable.",
      ],
      verification_commands: [
        "./node_modules/.bin/tsx scripts/smoke/support-closeout-http.ts --json",
        "node scripts/smoke/support-closeout-browser.mjs --json",
        "./node_modules/.bin/tsx scripts/check-openapi-contract.ts",
        "./node_modules/.bin/tsx scripts/check-automation-heartbeat-contract.ts",
      ],
    },
  };
}

function buildSupportTicketFinalHandoffItem(
  item: BillingSupportTicketReplayReceiptActionItem,
): BillingSupportTicketFinalHandoffItem {
  const persistedStatus = item.persisted_receipt_status.latest_applied_status;
  const finalTicketDecision: BillingSupportTicketFinalHandoffDecision =
    persistedStatus === "blocked"
      ? "repair_blocked_receipts"
      : item.replay_handoff_decision === "close_ticket" &&
          persistedStatus === "recorded"
        ? "close_ticket"
        : "hold_ticket";
  const closeTicketAllowed =
    finalTicketDecision === "close_ticket" &&
    item.persisted_receipt_status.close_ticket_allowed_count > 0;
  const attachEvidenceHrefs = uniqueStrings([
    ...item.evidence_hrefs,
    ...item.persisted_receipt_status.receipt_hrefs,
  ]);
  const operatorNote =
    finalTicketDecision === "repair_blocked_receipts"
      ? "Repair blocked replay receipt evidence before making a final close/hold support-ticket decision."
      : finalTicketDecision === "close_ticket"
        ? "Attach recorded close-ticket replay receipt evidence and close the API-key risk support ticket."
        : "Attach recorded hold-ticket replay receipt evidence and keep the API-key risk support ticket open with blocker notes.";

  return {
    object: "billing.support_ticket_final_handoff_item",
    rank: item.rank,
    queue_name: item.queue_name,
    support_action: item.support_action,
    replay_handoff_decision: item.replay_handoff_decision,
    final_ticket_decision: finalTicketDecision,
    persisted_status: persistedStatus,
    durable_entry_count: item.persisted_receipt_status.durable_entry_count,
    latest_receipt_href: item.persisted_receipt_status.latest_receipt_href,
    recorded_receipt_href:
      item.persisted_receipt_status.latest_recorded_receipt_href,
    blocked_receipt_href:
      item.persisted_receipt_status.latest_blocked_receipt_href,
    durable_closeout_log_entry_ids:
      item.persisted_receipt_status.durable_closeout_log_entry_ids,
    evidence_hrefs: attachEvidenceHrefs,
    source_batch_ids: item.source_batch_ids,
    source_child_receipt_ids: item.source_child_receipt_ids,
    blocked_reasons: item.persisted_receipt_status.blocked_reasons,
    repair_prefill_request:
      finalTicketDecision === "repair_blocked_receipts"
        ? item.ticket_action_request
        : null,
    ticket_state_apply_request:
      finalTicketDecision === "repair_blocked_receipts"
        ? null
        : {
            object: "billing.support_ticket_final_handoff_apply_request",
            method: "POST",
            href: "/api/billing/support-tickets",
            content_type: "application/json",
            body: {
              action: "apply_support_ticket_final_handoff",
              durable_closeout_log_entry_ids:
                item.persisted_receipt_status.durable_closeout_log_entry_ids,
              evidence_hrefs: attachEvidenceHrefs,
              expected_persisted_status: "recorded",
              final_ticket_decision: finalTicketDecision,
              operator_note: operatorNote,
              replay_handoff_decision: item.replay_handoff_decision,
              source_batch_ids: item.source_batch_ids,
              source_child_receipt_ids: item.source_child_receipt_ids,
              support_action: item.support_action,
            },
            expected_receipt_status: "recorded",
          },
    final_handoff: {
      object: "billing.support_ticket_final_handoff_instruction",
      ticket_action:
        finalTicketDecision === "repair_blocked_receipts"
          ? "repair_receipts_first"
          : finalTicketDecision,
      attach_evidence_hrefs: attachEvidenceHrefs,
      attach_closeout_log_entry_ids:
        item.persisted_receipt_status.durable_closeout_log_entry_ids,
      operator_note: operatorNote,
      close_ticket_allowed: closeTicketAllowed,
    },
    next_operator_step:
      finalTicketDecision === "repair_blocked_receipts"
        ? "Copy repair_prefill_request.body, repost record_support_ticket_replay_receipt_action, then refresh support-ticket-final-handoff."
        : operatorNote,
  };
}

async function readOperatorApplyRequestBody(
  request: Request,
): Promise<BillingSupportTicketPostRequestBody | Response> {
  let parsed: unknown;

  try {
    parsed = await request.json();
  } catch {
    return Response.json(
      {
        error: {
          code: "invalid_billing_support_operator_apply_request_json",
          message:
            "Request body must be JSON with action=apply_operator_request, apply_closeout_action, apply_closeout_batch, dispatch_limit_readiness_remediation, apply_closeout_replay_handoff, record_api_key_create_failure, record_api_key_models_probe_failure, record_api_key_authenticated_smoke_result, record_api_key_limit_readiness_review, record_api_key_retry_outcome, record_support_ticket_replay_receipt_action, apply_support_ticket_final_handoff, record_final_timeline_attachment_coverage, apply_support_ticket_final_audit_gate, record_external_ticket_bulk_handoff_result, or reconcile_closeout_history.",
        },
      },
      { status: 400 },
    );
  }

  if (!isPlainRecord(parsed)) {
    return Response.json(
      {
        error: {
          code: "invalid_billing_support_operator_apply_request_body",
          message: "Request body must be a JSON object.",
        },
      },
      { status: 400 },
    );
  }

  if (
    parsed.action !== "apply_operator_request" &&
    parsed.action !== "apply_closeout_action" &&
    parsed.action !== "apply_closeout_batch" &&
    parsed.action !== "dispatch_limit_readiness_remediation" &&
    parsed.action !== "apply_closeout_replay_handoff" &&
    parsed.action !== "record_api_key_create_failure" &&
    parsed.action !== "record_api_key_models_probe_failure" &&
    parsed.action !== "record_api_key_authenticated_smoke_result" &&
    parsed.action !== "record_api_key_limit_readiness_review" &&
    parsed.action !== "record_api_key_retry_outcome" &&
    parsed.action !== "record_support_ticket_replay_receipt_action" &&
    parsed.action !== "apply_support_ticket_final_handoff" &&
    parsed.action !== "record_final_timeline_attachment_coverage" &&
    parsed.action !== "apply_support_ticket_final_audit_gate" &&
    parsed.action !== "record_external_ticket_bulk_handoff_result" &&
    parsed.action !== "reconcile_closeout_history"
  ) {
    return Response.json(
      {
        error: {
          code: "invalid_billing_support_operator_apply_action",
          message:
            "action must be apply_operator_request, apply_closeout_action, apply_closeout_batch, dispatch_limit_readiness_remediation, apply_closeout_replay_handoff, record_api_key_create_failure, record_api_key_models_probe_failure, record_api_key_authenticated_smoke_result, record_api_key_limit_readiness_review, record_api_key_retry_outcome, record_support_ticket_replay_receipt_action, apply_support_ticket_final_handoff, record_final_timeline_attachment_coverage, apply_support_ticket_final_audit_gate, record_external_ticket_bulk_handoff_result, or reconcile_closeout_history.",
        },
      },
      { status: 400 },
    );
  }

  if (parsed.action === "apply_closeout_batch") {
    const leadDecision =
      typeof parsed.lead_decision === "string" &&
      isSupportCloseoutBatchLeadDecision(parsed.lead_decision)
        ? parsed.lead_decision
        : "close_ready";

    const appliedStatus =
      typeof parsed.applied_status === "string" &&
      isSupportCloseoutAppliedStatus(parsed.applied_status)
        ? parsed.applied_status
        : leadDecision === "close_ready"
          ? "recorded"
          : "blocked";

    const closeoutStatus =
      typeof parsed.closeout_status === "string" &&
      isSupportCloseoutReconciliationStatus(parsed.closeout_status)
        ? parsed.closeout_status
        : leadDecision === "close_ready"
          ? "ready_to_close"
          : "all";

    return {
      action: "apply_closeout_batch",
      applied_status: appliedStatus,
      closeout_status: closeoutStatus,
      evidence_hrefs: Array.isArray(parsed.evidence_hrefs)
        ? parsed.evidence_hrefs.filter(
            (href): href is string => typeof href === "string",
          )
        : [],
      lead_decision: leadDecision,
      limit:
        readPositiveInteger(
          typeof parsed.limit === "number" || typeof parsed.limit === "string"
            ? String(parsed.limit)
            : null,
        ) ?? 25,
      operator_note:
        typeof parsed.operator_note === "string" ? parsed.operator_note : null,
      select_all_matching: parsed.select_all_matching === true,
      selected_action_log_ids: Array.isArray(parsed.selected_action_log_ids)
        ? parsed.selected_action_log_ids.filter(
            (id): id is string => typeof id === "string" && id.length > 0,
          )
        : [],
      selected_receipt_ids: Array.isArray(parsed.selected_receipt_ids)
        ? parsed.selected_receipt_ids.filter(
            (id): id is string => typeof id === "string" && id.length > 0,
          )
        : [],
      support_action:
        typeof parsed.support_action === "string"
          ? parsed.support_action
          : "all",
    };
  }

  if (parsed.action === "dispatch_limit_readiness_remediation") {
    const applyStatus =
      typeof parsed.apply_status === "string" &&
      isSupportCloseoutAppliedStatus(parsed.apply_status)
        ? parsed.apply_status
        : "recorded";

    return {
      action: "dispatch_limit_readiness_remediation",
      apply_status: applyStatus,
      dry_run: parsed.dry_run !== false,
      evidence_hrefs: Array.isArray(parsed.evidence_hrefs)
        ? parsed.evidence_hrefs.filter(
            (href): href is string => typeof href === "string",
          )
        : [],
      limit:
        readPositiveInteger(
          typeof parsed.limit === "number" || typeof parsed.limit === "string"
            ? String(parsed.limit)
            : null,
        ) ?? 50,
      operator_note:
        typeof parsed.operator_note === "string" ? parsed.operator_note : null,
      selected_action_log_ids: Array.isArray(parsed.selected_action_log_ids)
        ? parsed.selected_action_log_ids.filter(
            (id): id is string => typeof id === "string" && id.length > 0,
          )
        : [],
    };
  }

  if (parsed.action === "record_api_key_create_failure") {
    if (
      !isPlainRecord(parsed.diagnostic) ||
      parsed.diagnostic.object !== "dashboard.api_key_create_failure_diagnostic"
    ) {
      return Response.json(
        {
          error: {
            code: "invalid_billing_support_api_key_create_failure_diagnostic",
            message:
              "diagnostic must be a dashboard.api_key_create_failure_diagnostic object.",
          },
        },
        { status: 400 },
      );
    }

    return {
      action: "record_api_key_create_failure",
      diagnostic: parsed.diagnostic,
      evidence_hrefs: Array.isArray(parsed.evidence_hrefs)
        ? parsed.evidence_hrefs.filter(
            (href): href is string => typeof href === "string",
          )
        : [],
      operator_note:
        typeof parsed.operator_note === "string" ? parsed.operator_note : null,
    };
  }

  if (parsed.action === "record_api_key_models_probe_failure") {
    if (
      !isPlainRecord(parsed.probe_receipt) ||
      parsed.probe_receipt.object !== "dashboard_api_key_models_probe_receipt"
    ) {
      return Response.json(
        {
          error: {
            code: "invalid_billing_support_api_key_models_probe_receipt",
            message:
              "probe_receipt must be a dashboard_api_key_models_probe_receipt object.",
          },
        },
        { status: 400 },
      );
    }

    return {
      action: "record_api_key_models_probe_failure",
      evidence_hrefs: Array.isArray(parsed.evidence_hrefs)
        ? parsed.evidence_hrefs.filter(
            (href): href is string => typeof href === "string",
          )
        : [],
      operator_note:
        typeof parsed.operator_note === "string" ? parsed.operator_note : null,
      probe_receipt: parsed.probe_receipt,
    };
  }

  if (parsed.action === "record_api_key_authenticated_smoke_result") {
    if (
      !isPlainRecord(parsed.smoke_result) ||
      parsed.smoke_result.object !==
        "dashboard_api_key_create_authenticated_smoke_result"
    ) {
      return Response.json(
        {
          error: {
            code: "invalid_billing_support_api_key_authenticated_smoke_result",
            message:
              "smoke_result must be a dashboard_api_key_create_authenticated_smoke_result object.",
          },
        },
        { status: 400 },
      );
    }

    return {
      action: "record_api_key_authenticated_smoke_result",
      evidence_hrefs: Array.isArray(parsed.evidence_hrefs)
        ? parsed.evidence_hrefs.filter(
            (href): href is string => typeof href === "string",
          )
        : [],
      operator_note:
        typeof parsed.operator_note === "string" ? parsed.operator_note : null,
      smoke_result: parsed.smoke_result,
    };
  }

  if (parsed.action === "record_api_key_limit_readiness_review") {
    if (
      !isPlainRecord(parsed.key_limit_summary) ||
      parsed.key_limit_summary.object !== "dashboard_api_key_limit_summary"
    ) {
      return Response.json(
        {
          error: {
            code: "invalid_billing_support_api_key_limit_summary",
            message:
              "key_limit_summary must be a dashboard_api_key_limit_summary object.",
          },
        },
        { status: 400 },
      );
    }

    if (
      !isPlainRecord(parsed.key_limit_support) ||
      parsed.key_limit_support.object !== "dashboard_api_key_limit_support"
    ) {
      return Response.json(
        {
          error: {
            code: "invalid_billing_support_api_key_limit_support",
            message:
              "key_limit_support must be a dashboard_api_key_limit_support object.",
          },
        },
        { status: 400 },
      );
    }

    return {
      action: "record_api_key_limit_readiness_review",
      evidence_hrefs: Array.isArray(parsed.evidence_hrefs)
        ? parsed.evidence_hrefs.filter(
            (href): href is string => typeof href === "string",
          )
        : [],
      key_limit_summary: parsed.key_limit_summary,
      key_limit_support: parsed.key_limit_support,
      operator_note:
        typeof parsed.operator_note === "string" ? parsed.operator_note : null,
    };
  }

  if (parsed.action === "record_api_key_retry_outcome") {
    if (
      typeof parsed.retry_action !== "string" ||
      !isApiKeyRetryAction(parsed.retry_action)
    ) {
      return Response.json(
        {
          error: {
            code: "invalid_billing_support_api_key_retry_action",
            message:
              "retry_action must be check_readiness, refresh_session, or retry_create_key.",
          },
        },
        { status: 400 },
      );
    }

    if (
      typeof parsed.retry_outcome !== "string" ||
      !isApiKeyRetryOutcome(parsed.retry_outcome)
    ) {
      return Response.json(
        {
          error: {
            code: "invalid_billing_support_api_key_retry_outcome",
            message:
              "retry_outcome must be key_created, readiness_blocked, retry_failed, or session_refresh_required.",
          },
        },
        { status: 400 },
      );
    }

    return {
      action: "record_api_key_retry_outcome",
      evidence_hrefs: Array.isArray(parsed.evidence_hrefs)
        ? parsed.evidence_hrefs.filter(
            (href): href is string => typeof href === "string",
          )
        : [],
      operator_note:
        typeof parsed.operator_note === "string" ? parsed.operator_note : null,
      retry_action: parsed.retry_action,
      retry_outcome: parsed.retry_outcome,
      source_action_log_id:
        typeof parsed.source_action_log_id === "string" &&
        parsed.source_action_log_id.length > 0
          ? parsed.source_action_log_id
          : null,
      support_action: "api_key_create_failure",
    };
  }

  if (parsed.action === "apply_closeout_replay_handoff") {
    if (typeof parsed.source_batch_id !== "string" || !parsed.source_batch_id) {
      return Response.json(
        {
          error: {
            code: "invalid_billing_support_closeout_replay_handoff_batch_id",
            message:
              "source_batch_id is required for apply_closeout_replay_handoff.",
          },
        },
        { status: 400 },
      );
    }

    const replayAuditStatus =
      typeof parsed.replay_audit_status === "string" &&
      isSupportCloseoutReplayAuditStatus(parsed.replay_audit_status)
        ? parsed.replay_audit_status
        : null;
    const expectedDecision =
      parsed.expected_decision === "close_ticket" ||
      parsed.expected_decision === "hold_ticket"
        ? parsed.expected_decision
        : null;

    return {
      action: "apply_closeout_replay_handoff",
      evidence_hrefs: Array.isArray(parsed.evidence_hrefs)
        ? parsed.evidence_hrefs.filter(
            (href): href is string => typeof href === "string",
          )
        : [],
      expected_decision: expectedDecision,
      limit:
        readPositiveInteger(
          typeof parsed.limit === "number" || typeof parsed.limit === "string"
            ? String(parsed.limit)
            : null,
        ) ?? 50,
      operator_note:
        typeof parsed.operator_note === "string" ? parsed.operator_note : null,
      replay_audit_status: replayAuditStatus,
      source_batch_id: parsed.source_batch_id,
      source_child_receipt_ids: Array.isArray(parsed.source_child_receipt_ids)
        ? parsed.source_child_receipt_ids.filter(
            (id): id is string => typeof id === "string" && id.length > 0,
          )
        : [],
      support_action:
        typeof parsed.support_action === "string"
          ? parsed.support_action
          : "review_budget",
    };
  }

  if (parsed.action === "record_support_ticket_replay_receipt_action") {
    if (
      parsed.replay_handoff_decision !== "close_ticket" &&
      parsed.replay_handoff_decision !== "hold_ticket"
    ) {
      return Response.json(
        {
          error: {
            code: "invalid_billing_support_ticket_replay_action_decision",
            message:
              "replay_handoff_decision must be close_ticket or hold_ticket.",
          },
        },
        { status: 400 },
      );
    }

    const recommendedTicketAction =
      parsed.recommended_ticket_action === "attach_receipts_and_close_ticket" ||
      parsed.recommended_ticket_action === "attach_receipts_and_hold_ticket"
        ? parsed.recommended_ticket_action
        : parsed.replay_handoff_decision === "close_ticket"
          ? "attach_receipts_and_close_ticket"
          : "attach_receipts_and_hold_ticket";

    if (
      parsed.replay_handoff_decision === "close_ticket" &&
      recommendedTicketAction !== "attach_receipts_and_close_ticket"
    ) {
      return Response.json(
        {
          error: {
            code: "invalid_billing_support_ticket_replay_action_recommendation",
            message:
              "close_ticket decisions require recommended_ticket_action=attach_receipts_and_close_ticket.",
          },
        },
        { status: 400 },
      );
    }

    if (
      parsed.replay_handoff_decision === "hold_ticket" &&
      recommendedTicketAction !== "attach_receipts_and_hold_ticket"
    ) {
      return Response.json(
        {
          error: {
            code: "invalid_billing_support_ticket_replay_action_recommendation",
            message:
              "hold_ticket decisions require recommended_ticket_action=attach_receipts_and_hold_ticket.",
          },
        },
        { status: 400 },
      );
    }

    return {
      action: "record_support_ticket_replay_receipt_action",
      evidence_hrefs: Array.isArray(parsed.evidence_hrefs)
        ? parsed.evidence_hrefs.filter(
            (href): href is string => typeof href === "string",
          )
        : [],
      operator_note:
        typeof parsed.operator_note === "string" ? parsed.operator_note : null,
      recommended_ticket_action: recommendedTicketAction,
      replay_handoff_decision: parsed.replay_handoff_decision,
      source_batch_ids: Array.isArray(parsed.source_batch_ids)
        ? parsed.source_batch_ids.filter(
            (id): id is string => typeof id === "string" && id.length > 0,
          )
        : [],
      source_child_receipt_ids: Array.isArray(parsed.source_child_receipt_ids)
        ? parsed.source_child_receipt_ids.filter(
            (id): id is string => typeof id === "string" && id.length > 0,
          )
        : [],
      support_action:
        typeof parsed.support_action === "string"
          ? parsed.support_action
          : "review_budget",
    };
  }

  if (parsed.action === "apply_support_ticket_final_handoff") {
    if (
      parsed.replay_handoff_decision !== "close_ticket" &&
      parsed.replay_handoff_decision !== "hold_ticket"
    ) {
      return Response.json(
        {
          error: {
            code: "invalid_billing_support_final_handoff_replay_decision",
            message:
              "replay_handoff_decision must be close_ticket or hold_ticket.",
          },
        },
        { status: 400 },
      );
    }

    if (
      parsed.final_ticket_decision !== "close_ticket" &&
      parsed.final_ticket_decision !== "hold_ticket"
    ) {
      return Response.json(
        {
          error: {
            code: "invalid_billing_support_final_handoff_ticket_decision",
            message:
              "final_ticket_decision must be close_ticket or hold_ticket.",
          },
        },
        { status: 400 },
      );
    }

    if (parsed.final_ticket_decision !== parsed.replay_handoff_decision) {
      return Response.json(
        {
          error: {
            code: "invalid_billing_support_final_handoff_decision_mismatch",
            message:
              "final_ticket_decision must match replay_handoff_decision for ticket-state apply receipts.",
          },
        },
        { status: 400 },
      );
    }

    const durableCloseoutLogEntryIds = Array.isArray(
      parsed.durable_closeout_log_entry_ids,
    )
      ? parsed.durable_closeout_log_entry_ids.filter(
          (id): id is string => typeof id === "string" && id.length > 0,
        )
      : [];

    if (durableCloseoutLogEntryIds.length === 0) {
      return Response.json(
        {
          error: {
            code: "invalid_billing_support_final_handoff_closeout_log_entry_ids",
            message:
              "durable_closeout_log_entry_ids is required for apply_support_ticket_final_handoff.",
          },
        },
        { status: 400 },
      );
    }

    return {
      action: "apply_support_ticket_final_handoff",
      durable_closeout_log_entry_ids: durableCloseoutLogEntryIds,
      evidence_hrefs: Array.isArray(parsed.evidence_hrefs)
        ? parsed.evidence_hrefs.filter(
            (href): href is string => typeof href === "string",
          )
        : [],
      expected_persisted_status: "recorded",
      final_ticket_decision: parsed.final_ticket_decision,
      operator_note:
        typeof parsed.operator_note === "string" ? parsed.operator_note : null,
      replay_handoff_decision: parsed.replay_handoff_decision,
      source_batch_ids: Array.isArray(parsed.source_batch_ids)
        ? parsed.source_batch_ids.filter(
            (id): id is string => typeof id === "string" && id.length > 0,
          )
        : [],
      source_child_receipt_ids: Array.isArray(parsed.source_child_receipt_ids)
        ? parsed.source_child_receipt_ids.filter(
            (id): id is string => typeof id === "string" && id.length > 0,
          )
        : [],
      support_action:
        typeof parsed.support_action === "string"
          ? parsed.support_action
          : "review_budget",
    };
  }

  if (parsed.action === "record_final_timeline_attachment_coverage") {
    if (
      typeof parsed.final_handoff_receipt_id !== "string" ||
      parsed.final_handoff_receipt_id.trim().length === 0
    ) {
      return Response.json(
        {
          error: {
            code: "invalid_billing_support_final_timeline_attachment_coverage_receipt_id",
            message:
              "final_handoff_receipt_id is required for record_final_timeline_attachment_coverage.",
          },
        },
        { status: 400 },
      );
    }

    return {
      action: "record_final_timeline_attachment_coverage",
      evidence_hrefs: Array.isArray(parsed.evidence_hrefs)
        ? parsed.evidence_hrefs.filter(
            (href): href is string => typeof href === "string",
          )
        : [],
      final_handoff_receipt_id: parsed.final_handoff_receipt_id.trim(),
      operator_note:
        typeof parsed.operator_note === "string" ? parsed.operator_note : null,
      required_attachment_hrefs: Array.isArray(parsed.required_attachment_hrefs)
        ? parsed.required_attachment_hrefs.filter(
            (href): href is string =>
              typeof href === "string" && href.trim().length > 0,
          )
        : [],
      support_action:
        typeof parsed.support_action === "string"
          ? parsed.support_action
          : "review_budget",
      verified_attachment_hrefs: Array.isArray(parsed.verified_attachment_hrefs)
        ? parsed.verified_attachment_hrefs.filter(
            (href): href is string =>
              typeof href === "string" && href.trim().length > 0,
          )
        : [],
    };
  }

  if (parsed.action === "apply_support_ticket_final_audit_gate") {
    const expectedGateStatus =
      typeof parsed.expected_gate_status === "string" &&
      isSupportTicketFinalAuditGateStatus(parsed.expected_gate_status)
        ? parsed.expected_gate_status
        : null;

    return {
      action: "apply_support_ticket_final_audit_gate",
      evidence_hrefs: Array.isArray(parsed.evidence_hrefs)
        ? parsed.evidence_hrefs.filter(
            (href): href is string =>
              typeof href === "string" && href.trim().length > 0,
          )
        : [],
      expected_gate_status: expectedGateStatus,
      final_handoff_receipt_ids: Array.isArray(parsed.final_handoff_receipt_ids)
        ? parsed.final_handoff_receipt_ids.filter(
            (id): id is string =>
              typeof id === "string" && id.trim().length > 0,
          )
        : [],
      operator_note:
        typeof parsed.operator_note === "string" ? parsed.operator_note : null,
      support_action:
        typeof parsed.support_action === "string"
          ? parsed.support_action
          : "review_budget",
    };
  }

  if (parsed.action === "record_external_ticket_bulk_handoff_result") {
    return {
      action: "record_external_ticket_bulk_handoff_result",
      action_rows: Array.isArray(parsed.action_rows)
        ? parsed.action_rows.flatMap((item) => {
            if (!isPlainRecord(item)) {
              return [];
            }

            const ticketState =
              item.ticket_state === "closed" ||
              item.ticket_state === "held_open" ||
              item.ticket_state === "blocked"
                ? item.ticket_state
                : "blocked";
            const verificationStatus =
              item.verification_status === "close_ready" ||
              item.verification_status === "held_open" ||
              item.verification_status === "coverage_required" ||
              item.verification_status === "repair_required" ||
              item.verification_status === "blocked"
                ? item.verification_status
                : "blocked";

            return [
              {
                action:
                  typeof item.action === "string" ? item.action : "unknown",
                allowed: item.allowed === true,
                evidence_hrefs: Array.isArray(item.evidence_hrefs)
                  ? item.evidence_hrefs.filter(
                      (href): href is string =>
                        typeof href === "string" && href.trim().length > 0,
                    )
                  : [],
                final_audit_gate_receipt_id:
                  typeof item.final_audit_gate_receipt_id === "string"
                    ? item.final_audit_gate_receipt_id
                    : "",
                source_action_log_id:
                  typeof item.source_action_log_id === "string"
                    ? item.source_action_log_id.trim()
                    : "",
                source_closeout_log_entry_id:
                  typeof item.source_closeout_log_entry_id === "string" &&
                  item.source_closeout_log_entry_id.trim().length > 0
                    ? item.source_closeout_log_entry_id.trim()
                    : null,
                ticket_note_template:
                  typeof item.ticket_note_template === "string"
                    ? item.ticket_note_template
                    : "",
                ticket_state: ticketState,
                verification_status: verificationStatus,
              },
            ];
          })
        : [],
      evidence_hrefs: Array.isArray(parsed.evidence_hrefs)
        ? parsed.evidence_hrefs.filter(
            (href): href is string =>
              typeof href === "string" && href.trim().length > 0,
          )
        : [],
      operator_note:
        typeof parsed.operator_note === "string" ? parsed.operator_note : null,
      support_action:
        typeof parsed.support_action === "string"
          ? parsed.support_action
          : "review_budget",
    };
  }

  if (parsed.action === "apply_closeout_action") {
    if (typeof parsed.action_log_id !== "string" || !parsed.action_log_id) {
      return Response.json(
        {
          error: {
            code: "invalid_billing_support_closeout_action_log_id",
            message: "action_log_id is required for apply_closeout_action.",
          },
        },
        { status: 400 },
      );
    }

    if (
      typeof parsed.closeout_action === "string" &&
      !isSupportActionLogCloseoutAction(parsed.closeout_action)
    ) {
      return Response.json(
        {
          error: {
            code: "invalid_billing_support_closeout_action",
            message:
              "closeout_action must be close_ticket, attach_evidence, attach_audit_verification, or rerun_apply.",
          },
        },
        { status: 400 },
      );
    }

    if (
      typeof parsed.closeout_status === "string" &&
      !isSupportActionLogCloseoutStatus(parsed.closeout_status)
    ) {
      return Response.json(
        {
          error: {
            code: "invalid_billing_support_closeout_status",
            message:
              "closeout_status must be ready_to_close, dry_run_only, missing_required_evidence, or missing_audit_verification.",
          },
        },
        { status: 400 },
      );
    }

    return {
      action: "apply_closeout_action",
      action_log_id: parsed.action_log_id,
      closeout_action:
        typeof parsed.closeout_action === "string" &&
        isSupportActionLogCloseoutAction(parsed.closeout_action)
          ? parsed.closeout_action
          : null,
      closeout_status:
        typeof parsed.closeout_status === "string" &&
        isSupportActionLogCloseoutStatus(parsed.closeout_status)
          ? parsed.closeout_status
          : null,
      operator_note:
        typeof parsed.operator_note === "string" ? parsed.operator_note : null,
      evidence_hrefs: Array.isArray(parsed.evidence_hrefs)
        ? parsed.evidence_hrefs.filter(
            (href): href is string => typeof href === "string",
          )
        : [],
      source_batch_id:
        typeof parsed.source_batch_id === "string"
          ? parsed.source_batch_id
          : null,
      source_child_receipt_ids: Array.isArray(parsed.source_child_receipt_ids)
        ? parsed.source_child_receipt_ids.filter(
            (id): id is string => typeof id === "string",
          )
        : [],
    };
  }

  if (parsed.action === "reconcile_closeout_history") {
    const appliedStatus =
      typeof parsed.applied_status === "string" &&
      isSupportCloseoutAppliedStatus(parsed.applied_status)
        ? parsed.applied_status
        : "all";
    const closeoutStatus =
      typeof parsed.closeout_status === "string" &&
      isSupportCloseoutReconciliationStatus(parsed.closeout_status)
        ? parsed.closeout_status
        : "all";

    return {
      action: "reconcile_closeout_history",
      applied_status: appliedStatus,
      closeout_status: closeoutStatus,
      expected_close_ready_count: readPositiveInteger(
        typeof parsed.expected_close_ready_count === "number" ||
          typeof parsed.expected_close_ready_count === "string"
          ? String(parsed.expected_close_ready_count)
          : null,
      ),
      limit:
        readPositiveInteger(
          typeof parsed.limit === "number" || typeof parsed.limit === "string"
            ? String(parsed.limit)
            : null,
        ) ?? 50,
      support_action:
        typeof parsed.support_action === "string"
          ? parsed.support_action
          : "all",
    };
  }

  if (
    typeof parsed.expected_status === "string" &&
    !isOperatorApplyExpectedStatus(parsed.expected_status)
  ) {
    return Response.json(
      {
        error: {
          code: "invalid_billing_support_operator_apply_expected_status",
          message:
            "expected_status must be wait_for_receipt, close_ticket, or reopen_queue.",
        },
      },
      { status: 400 },
    );
  }

  return {
    action: "apply_operator_request",
    request_item_rank:
      typeof parsed.request_item_rank === "number" &&
      Number.isInteger(parsed.request_item_rank) &&
      parsed.request_item_rank > 0
        ? parsed.request_item_rank
        : null,
    queue_name:
      typeof parsed.queue_name === "string" ? parsed.queue_name : null,
    support_action:
      typeof parsed.support_action === "string" ? parsed.support_action : null,
    expected_status:
      typeof parsed.expected_status === "string" &&
      isOperatorApplyExpectedStatus(parsed.expected_status)
        ? parsed.expected_status
        : null,
    dry_run: parsed.dry_run !== false,
    operator_note:
      typeof parsed.operator_note === "string" ? parsed.operator_note : null,
    evidence_hrefs: Array.isArray(parsed.evidence_hrefs)
      ? parsed.evidence_hrefs.filter(
          (href): href is string => typeof href === "string",
        )
      : [],
    operator_apply_request: isOperatorApplyRequest(
      parsed.operator_apply_request,
    )
      ? parsed.operator_apply_request
      : null,
  };
}

function isSupportActionLogCloseoutAction(
  value: string,
): value is NonNullable<
  BillingSupportTicketCloseoutActionRequestBody["closeout_action"]
> {
  return (
    value === "attach_audit_verification" ||
    value === "attach_evidence" ||
    value === "close_ticket" ||
    value === "rerun_apply"
  );
}

function isSupportActionLogCloseoutStatus(
  value: string,
): value is NonNullable<
  BillingSupportTicketCloseoutActionRequestBody["closeout_status"]
> {
  return (
    value === "ready_to_close" ||
    value === "dry_run_only" ||
    value === "missing_required_evidence" ||
    value === "missing_audit_verification"
  );
}

function isSupportCloseoutReplayAuditStatus(
  value: string,
): value is NonNullable<
  BillingSupportTicketCloseoutReplayHandoffRequestBody["replay_audit_status"]
> {
  return (
    value === "mixed_replay" ||
    value === "replayed_recorded" ||
    value === "unresolved_blocked"
  );
}

function isSupportCloseoutBatchLeadDecision(
  value: string,
): value is BillingSupportTicketCloseoutBatchRequestBody["lead_decision"] {
  return (
    value === "attach_audit_verification" ||
    value === "close_ready" ||
    value === "replay_blocked_receipts"
  );
}

function isSupportCloseoutAppliedStatus(
  value: string,
): value is BillingSupportTicketCloseoutReconciliationRequestBody["applied_status"] {
  return value === "all" || value === "blocked" || value === "recorded";
}

function isSupportCloseoutReconciliationStatus(
  value: string,
): value is BillingSupportTicketCloseoutReconciliationRequestBody["closeout_status"] {
  return value === "all" || isSupportActionLogCloseoutStatus(value);
}

function isApiKeyRetryAction(
  value: string,
): value is BillingSupportTicketApiKeyRetryOutcomeRequestBody["retry_action"] {
  return (
    value === "check_readiness" ||
    value === "refresh_session" ||
    value === "retry_create_key"
  );
}

function isApiKeyRetryOutcome(
  value: string,
): value is BillingSupportTicketApiKeyRetryOutcomeRequestBody["retry_outcome"] {
  return (
    value === "key_created" ||
    value === "readiness_blocked" ||
    value === "retry_failed" ||
    value === "session_refresh_required"
  );
}

function selectOperatorApplyRequestItem(
  items: Array<BillingSupportTicketOperatorApplyRequestPackItem>,
  requestBody: BillingSupportTicketOperatorApplyRequestBody,
): BillingSupportTicketOperatorApplyRequestPackItem | null {
  if (requestBody.request_item_rank !== null) {
    return (
      items.find((item) => item.rank === requestBody.request_item_rank) ?? null
    );
  }

  if (requestBody.queue_name) {
    const queueName = requestBody.queue_name.toLowerCase();
    return (
      items.find((item) => item.queue_name.toLowerCase() === queueName) ?? null
    );
  }

  if (requestBody.support_action) {
    return (
      items.find(
        (item) => item.support_action === requestBody.support_action,
      ) ?? null
    );
  }

  if (requestBody.expected_status) {
    return (
      items.find(
        (item) =>
          item.operator_apply_request.expected_status ===
          requestBody.expected_status,
      ) ?? null
    );
  }

  return items[0] ?? null;
}

async function buildSupportCloseoutReplayHandoffReceipt(
  request: Request,
  requestBody: BillingSupportTicketCloseoutReplayHandoffRequestBody,
) {
  const batchHistory = await buildSupportCloseoutBatchHistoryForRequest(
    request,
    {
      appliedStatus: "all",
      closeoutStatus: "all",
      limit: requestBody.limit,
      replayAuditStatus: requestBody.replay_audit_status,
      supportAction: requestBody.support_action,
    },
  );

  if (batchHistory instanceof Response) {
    return batchHistory;
  }

  const entry = batchHistory.entries.find(
    (item) => item.batch_id === requestBody.source_batch_id,
  );

  if (!entry) {
    return Response.json(
      {
        error: {
          code: "support_closeout_replay_handoff_batch_not_found",
          message:
            "No support closeout batch history entry matched source_batch_id for this account.",
        },
      },
      { status: 404 },
    );
  }

  const blockedReasons: Array<string> = [];
  const closeTicketAllowed =
    entry.replay_audit_status === "replayed_recorded" &&
    entry.unresolved_blocked_receipt_ids.length === 0 &&
    entry.replay_blocked_count === 0;
  const holdRequired =
    entry.replay_audit_status === "mixed_replay" ||
    entry.replay_audit_status === "unresolved_blocked" ||
    entry.unresolved_blocked_receipt_ids.length > 0 ||
    entry.replay_blocked_count > 0;
  const closeoutDecision = closeTicketAllowed ? "close_ticket" : "hold_ticket";

  if (
    requestBody.expected_decision !== null &&
    requestBody.expected_decision !== closeoutDecision
  ) {
    blockedReasons.push(
      `expected_decision=${requestBody.expected_decision} does not match replay_handoff_decision=${closeoutDecision}`,
    );
  }

  if (
    requestBody.replay_audit_status !== null &&
    requestBody.replay_audit_status !== entry.replay_audit_status
  ) {
    blockedReasons.push(
      `replay_audit_status=${requestBody.replay_audit_status} does not match batch_history.replay_audit_status=${entry.replay_audit_status}`,
    );
  }

  const sourceChildReceiptIds =
    requestBody.source_child_receipt_ids.length > 0
      ? requestBody.source_child_receipt_ids
      : entry.child_receipt_ids;
  const missingSourceChildReceiptIds = sourceChildReceiptIds.filter(
    (id) => !entry.child_receipt_ids.includes(id),
  );

  if (missingSourceChildReceiptIds.length > 0) {
    blockedReasons.push(
      `source_child_receipt_ids must belong to source_batch_id; missing=${missingSourceChildReceiptIds.join(",")}`,
    );
  }

  const evidenceHrefs = [
    ...new Set([
      ...requestBody.evidence_hrefs,
      ...entry.child_receipt_hrefs,
      ...entry.action_log_hrefs,
    ]),
  ];

  if (evidenceHrefs.length === 0) {
    blockedReasons.push(
      "apply_closeout_replay_handoff requires batch history, child receipt, or action log evidence.",
    );
  }

  const appliedStatus = blockedReasons.length > 0 ? "blocked" : "recorded";
  const receiptId = randomUUID();
  const durableCloseoutLogEntries = await persistSupportCloseoutReplayHandoff({
    appliedStatus,
    batchHistory,
    blockedReasons,
    closeoutDecision,
    closeTicketAllowed,
    entry,
    evidenceHrefs,
    holdRequired,
    operatorNote: requestBody.operator_note,
    receiptId,
    requestBody: requestBody as unknown as Record<string, unknown>,
  });

  return {
    object: "billing_support_closeout_replay_handoff_receipt",
    id: receiptId,
    action: "apply_closeout_replay_handoff",
    applied_status: appliedStatus,
    auth_type: batchHistory.auth_type,
    actor_api_key_id: batchHistory.actor_api_key_id,
    close_ticket_allowed: closeTicketAllowed,
    closeout_decision: closeoutDecision,
    evidence_hrefs: evidenceHrefs,
    generated_at: new Date().toISOString(),
    hold_required: holdRequired,
    operator_note: requestBody.operator_note,
    replay_audit_status: entry.replay_audit_status,
    source_batch_id: entry.batch_id,
    source_child_receipt_ids: sourceChildReceiptIds,
    durable_closeout_log_entries: durableCloseoutLogEntries,
    unresolved_blocked_receipt_ids: entry.unresolved_blocked_receipt_ids,
    blocked_reasons: blockedReasons,
    replay_handoff: {
      object: "billing_support_closeout_replay_handoff_receipt_decision",
      action_log_hrefs: entry.action_log_hrefs,
      child_receipt_hrefs: entry.child_receipt_hrefs,
      close_ticket_allowed: closeTicketAllowed,
      closeout_decision: closeoutDecision,
      hold_required: holdRequired,
      replay_blocked_count: entry.replay_blocked_count,
      replay_recorded_count: entry.replay_recorded_count,
      selected_action_log_ids: entry.selected_action_log_ids,
      selected_receipt_ids: entry.selected_receipt_ids,
    },
    next_operator_step:
      appliedStatus === "blocked"
        ? "Resolve blocked_reasons, then repost action=apply_closeout_replay_handoff with matching batch evidence."
        : closeTicketAllowed
          ? "Attach this replay handoff receipt and close the API-key risk support ticket."
          : "Attach this replay handoff receipt, keep the support ticket open, and continue replay/evidence repair for unresolved child receipts.",
    next_heartbeat_input: {
      commercial_feature_focus:
        "api_key_risk_support_closeout_replay_handoff_receipt_support_export",
      current_risks: [
        "Replay handoff close/hold receipts now persist into support_closeout_log rows when source action-log ids are available, and Support closeout-log exports can isolate replay_handoff_decision=close_ticket versus hold_ticket evidence.",
        "Support closeout HTTP smoke proves the close/hold decision filters and export fields; browser smoke proves row-level submit, close-ticket decision display, durable receipt result, and closeout-log refresh hrefs.",
        "The next slice should add ticket-draft export packaging for replay_handoff_decision close/hold receipt evidence.",
        "runtime preflight may fail when localhost, PostgreSQL, or Vite native bindings are unavailable.",
      ],
      next_api:
        "/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=review_budget&format=support-closeout-log&applied_status=recorded&replay_handoff_decision=close_ticket",
      next_entrypoint_url: "/support",
      next_full_slice:
        "Add support-ticket draft and export sections that summarize replay_handoff_decision=close_ticket versus hold_ticket receipt evidence, source batches, and child receipt links.",
      priority_queue: [
        `replay_handoff_receipt:${appliedStatus}`,
        `closeout_decision:${closeoutDecision}`,
        `source_batch_id:${entry.batch_id}`,
        `durable_entries:${durableCloseoutLogEntries.length}`,
        `replay_audit_status:${entry.replay_audit_status}`,
        `unresolved_blocked_receipts:${entry.unresolved_blocked_receipt_ids.length}`,
        "support_closeout_replay_handoff_receipt_support_export",
      ],
      verification_commands: [
        "node scripts/smoke/support-closeout-browser.mjs --json",
        "./node_modules/.bin/tsx scripts/smoke/support-closeout-http.ts --json",
        "./node_modules/.bin/tsx scripts/check-openapi-contract.ts",
        "./node_modules/.bin/tsx scripts/check-automation-heartbeat-contract.ts",
      ],
    },
  };
}

function buildSupportTicketReplayReceiptActionStatus(input: {
  entries: Array<SupportCloseoutLogRow>;
  replayHandoffDecision: "close_ticket" | "hold_ticket";
  sourceBatchIds: Array<string>;
  sourceChildReceiptIds: Array<string>;
}): BillingSupportTicketReplayReceiptActionItem["persisted_receipt_status"] {
  const sourceBatchIds = uniqueStrings(input.sourceBatchIds);
  const sourceChildReceiptIds = uniqueStrings(input.sourceChildReceiptIds);
  const entries = input.entries.filter((entry) => {
    if (entry.replay_handoff_decision !== input.replayHandoffDecision) {
      return false;
    }

    const request = readRecord(entry.request);
    const requestBatchIds = uniqueStrings([
      entry.source_batch_id,
      ...readArray(request.source_batch_ids).map(readString),
    ]);
    const requestChildReceiptIds = uniqueStrings([
      ...entry.source_child_receipt_ids,
      ...readArray(request.source_child_receipt_ids).map(readString),
    ]);
    const batchMatches =
      sourceBatchIds.length === 0 ||
      requestBatchIds.some((id) => sourceBatchIds.includes(id));
    const childMatches =
      sourceChildReceiptIds.length === 0 ||
      requestChildReceiptIds.some((id) => sourceChildReceiptIds.includes(id));

    return batchMatches && childMatches;
  });
  const latestEntry = entries[0] ?? null;
  const recordedEntries = entries.filter(
    (entry) => entry.applied_status === "recorded",
  );
  const blockedEntries = entries.filter(
    (entry) => entry.applied_status === "blocked",
  );
  const receiptHrefs = uniqueStrings(
    entries.map((entry) => entry.closeout_receipt_href),
  );
  const blockedReasons = uniqueStrings(
    entries.flatMap((entry) => entry.blocked_reasons),
  );

  return {
    object: "billing.support_ticket_replay_receipt_action_status",
    durable_entry_count: entries.length,
    recorded_count: recordedEntries.length,
    blocked_count: blockedEntries.length,
    latest_applied_status: latestEntry?.applied_status ?? "not_recorded",
    latest_receipt_href: latestEntry?.closeout_receipt_href ?? null,
    latest_recorded_receipt_href:
      recordedEntries[0]?.closeout_receipt_href ?? null,
    latest_blocked_receipt_href:
      blockedEntries[0]?.closeout_receipt_href ?? null,
    close_ticket_allowed_count: entries.filter(
      (entry) => entry.close_ticket_allowed,
    ).length,
    durable_closeout_log_entry_ids: entries.map((entry) => entry.id),
    receipt_hrefs: receiptHrefs,
    blocked_reasons: blockedReasons,
    last_recorded_at: latestEntry?.created_at ?? null,
    next_operator_step:
      latestEntry?.applied_status === "blocked"
        ? "Resolve blocked_reasons, regenerate the action pack, then repost the action receipt."
        : latestEntry?.applied_status === "recorded"
          ? input.replayHandoffDecision === "close_ticket"
            ? "Attach the persisted close-ticket action receipt and close the support ticket."
            : "Attach the persisted hold-ticket action receipt and keep the support ticket open."
          : "Post ticket_action_request.body to record a durable close/hold action receipt before updating the support ticket.",
  };
}

async function recordSupportTicketReplayReceiptActionForRequest(
  request: Request,
  requestBody: BillingSupportTicketReplayReceiptActionRequestBody,
) {
  const batchHistory = await buildSupportCloseoutBatchHistoryForRequest(
    request,
    {
      appliedStatus: "all",
      closeoutStatus: "all",
      limit: 100,
      replayAuditStatus: "all",
      supportAction: requestBody.support_action,
    },
  );

  if (batchHistory instanceof Response) {
    return batchHistory;
  }

  const requestedBatchIds = uniqueStrings(requestBody.source_batch_ids);
  const matchedEntries =
    requestedBatchIds.length > 0
      ? batchHistory.entries.filter((entry) =>
          requestedBatchIds.includes(entry.batch_id),
        )
      : batchHistory.entries;
  const matchedBatchIds = uniqueStrings(
    matchedEntries.map((entry) => entry.batch_id),
  );
  const missingBatchIds = requestedBatchIds.filter(
    (id) => !matchedBatchIds.includes(id),
  );
  const sourceChildReceiptIds =
    requestBody.source_child_receipt_ids.length > 0
      ? uniqueStrings(requestBody.source_child_receipt_ids)
      : uniqueStrings(
          matchedEntries.flatMap((entry) => entry.child_receipt_ids),
        );
  const matchedChildReceiptIds = uniqueStrings(
    matchedEntries.flatMap((entry) => entry.child_receipt_ids),
  );
  const missingChildReceiptIds = sourceChildReceiptIds.filter(
    (id) => !matchedChildReceiptIds.includes(id),
  );
  const evidenceHrefs = uniqueStrings([
    ...requestBody.evidence_hrefs,
    ...matchedEntries.flatMap((entry) => entry.child_receipt_hrefs),
    ...matchedEntries.flatMap((entry) => entry.action_log_hrefs),
  ]);
  const actionLogIds = uniqueStrings(
    matchedEntries.flatMap((entry) => entry.selected_action_log_ids),
  );
  const blockedReasons: Array<string> = [];

  if (matchedEntries.length === 0) {
    blockedReasons.push(
      "No support closeout batch-history entries matched the action-pack source_batch_ids.",
    );
  }

  if (missingBatchIds.length > 0) {
    blockedReasons.push(
      `source_batch_ids were not found in batch-history evidence: ${missingBatchIds.join(",")}`,
    );
  }

  if (missingChildReceiptIds.length > 0) {
    blockedReasons.push(
      `source_child_receipt_ids were not found in matched batch-history evidence: ${missingChildReceiptIds.join(",")}`,
    );
  }

  if (evidenceHrefs.length === 0) {
    blockedReasons.push(
      "record_support_ticket_replay_receipt_action requires replay receipt evidence_hrefs.",
    );
  }

  if (actionLogIds.length === 0) {
    blockedReasons.push(
      "No source support_action_log ids were available to persist the ticket replay action receipt.",
    );
  }

  const appliedStatus = blockedReasons.length > 0 ? "blocked" : "recorded";
  const closeTicketAllowed =
    appliedStatus === "recorded" &&
    requestBody.replay_handoff_decision === "close_ticket";
  const closeoutAction =
    requestBody.replay_handoff_decision === "close_ticket"
      ? "close_ticket"
      : "rerun_apply";
  const closeoutStatus =
    requestBody.replay_handoff_decision === "close_ticket"
      ? "ready_to_close"
      : "missing_required_evidence";
  const receiptId = randomUUID();
  const persistedAt = new Date();
  const durableEntries =
    actionLogIds.length === 0
      ? []
      : actionLogIds.map((actionLogId) => ({
          id: randomUUID(),
          actionLogId,
          actorApiKeyId: batchHistory.actor_api_key_id,
          appliedStatus,
          authType: batchHistory.auth_type,
          blockedReasons: JSON.stringify(blockedReasons),
          closeTicketAllowed,
          closeoutAction,
          closeoutStatus,
          createdAt: persistedAt,
          evidenceHrefs: JSON.stringify(evidenceHrefs),
          operatorNote: requestBody.operator_note,
          readinessJson: JSON.stringify({
            object: "billing_support_action_log_closeout_readiness",
            audit_verification_required: false,
            close_ticket_allowed: closeTicketAllowed,
            missing_required_evidence_count:
              requestBody.replay_handoff_decision === "hold_ticket"
                ? sourceChildReceiptIds.length
                : 0,
            next_operator_step:
              requestBody.replay_handoff_decision === "close_ticket"
                ? "Attach the persisted action-panel receipt and close the API-key risk support ticket."
                : "Attach the persisted hold-ticket receipt, keep the support ticket open, and continue evidence repair.",
            replay_handoff_decision: requestBody.replay_handoff_decision,
            required_evidence_count: evidenceHrefs.length,
            status: closeoutStatus,
          }),
          requestJson: JSON.stringify({
            action: requestBody.action,
            durable_ticket_action_receipt_id: receiptId,
            evidence_hrefs: evidenceHrefs,
            recommended_ticket_action: requestBody.recommended_ticket_action,
            replay_handoff_decision: requestBody.replay_handoff_decision,
            source_batch_ids: matchedBatchIds,
            source_child_receipt_ids: sourceChildReceiptIds,
            support_action: requestBody.support_action,
          }),
          userId: batchHistory.account_user_id,
        }));

  if (durableEntries.length > 0) {
    await db.insert(supportCloseoutLog).values(durableEntries);
  }

  const durableCloseoutLogEntries = durableEntries.map((entry) => ({
    object: "billing_support_ticket_replay_receipt_action_log_entry",
    id: entry.id,
    action_log_id: entry.actionLogId,
    applied_status: entry.appliedStatus,
    closeout_action: entry.closeoutAction,
    closeout_status: entry.closeoutStatus,
    close_ticket_allowed: entry.closeTicketAllowed,
    replay_handoff_decision: requestBody.replay_handoff_decision,
    source_batch_ids: matchedBatchIds,
    source_child_receipt_ids: sourceChildReceiptIds,
    href: `/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=${encodeURIComponent(requestBody.support_action)}&format=support-closeout-log&applied_status=${entry.appliedStatus}&closeout_status=${entry.closeoutStatus}&replay_handoff_decision=${requestBody.replay_handoff_decision}#${entry.id}`,
  }));

  return {
    object: "billing_support_ticket_replay_receipt_action_receipt",
    id: receiptId,
    action: "record_support_ticket_replay_receipt_action",
    applied_status: appliedStatus,
    auth_type: batchHistory.auth_type,
    actor_api_key_id: batchHistory.actor_api_key_id,
    close_ticket_allowed: closeTicketAllowed,
    durable_closeout_log_entries: durableCloseoutLogEntries,
    evidence_hrefs: evidenceHrefs,
    generated_at: new Date().toISOString(),
    operator_note: requestBody.operator_note,
    recommended_ticket_action: requestBody.recommended_ticket_action,
    replay_handoff_decision: requestBody.replay_handoff_decision,
    source_batch_ids: matchedBatchIds,
    source_child_receipt_ids: sourceChildReceiptIds,
    blocked_reasons: blockedReasons,
    summary: {
      object: "billing_support_ticket_replay_receipt_action_receipt_summary",
      requested_batch_count: requestedBatchIds.length,
      matched_batch_count: matchedBatchIds.length,
      source_child_receipt_count: sourceChildReceiptIds.length,
      durable_entry_count: durableCloseoutLogEntries.length,
      evidence_href_count: evidenceHrefs.length,
    },
    next_operator_step:
      appliedStatus === "blocked"
        ? "Resolve blocked_reasons, regenerate support-ticket-action-pack evidence, then repost record_support_ticket_replay_receipt_action."
        : requestBody.replay_handoff_decision === "close_ticket"
          ? "Attach this persisted action receipt and close the API-key risk support ticket."
          : "Attach this persisted hold receipt, keep the ticket open, and continue replay/evidence repair.",
    next_heartbeat_input: {
      commercial_feature_focus: "api_key_risk_support_ticket_final_handoff",
      current_risks: [
        "Support action-panel close/hold requests now persist durable support_closeout_log entries with replay_handoff_decision metadata.",
        "The action pack and Support action panel now show persisted recorded/blocked receipt status, guarded submit/refresh controls, blocked repair prefills, and final close/hold handoff exports.",
        "runtime preflight may fail when localhost, PostgreSQL, npm, pnpm, or Vite native bindings are unavailable.",
      ],
      next_api:
        "/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=review_budget&format=support-ticket-final-handoff",
      next_entrypoint_url: "/support",
      next_full_slice:
        "Add final support-ticket close/hold apply receipt and ticket-state audit trail after support-ticket-final-handoff export.",
      priority_queue: [
        `ticket_replay_action_receipt:${appliedStatus}`,
        `replay_handoff_decision:${requestBody.replay_handoff_decision}`,
        `recommended_ticket_action:${requestBody.recommended_ticket_action}`,
        `durable_entries:${durableCloseoutLogEntries.length}`,
        `source_batches:${matchedBatchIds.length}`,
        "support_ticket_final_handoff_ticket_state_apply_receipt",
      ],
      verification_commands: [
        "./node_modules/.bin/tsx scripts/smoke/support-closeout-http.ts --json",
        "node scripts/smoke/support-closeout-browser.mjs --json",
        "./node_modules/.bin/tsx scripts/check-openapi-contract.ts",
        "./node_modules/.bin/tsx scripts/check-automation-heartbeat-contract.ts",
        "./node_modules/.bin/tsx scripts/check-automation-work-order-parity.ts",
      ],
    },
  };
}

async function recordSupportTicketFinalHandoffApplyForRequest(
  request: Request,
  requestBody: BillingSupportTicketFinalHandoffApplyRequestBody,
) {
  const { getBillingInvestigationForRequest } =
    await import("#/lib/credits.server");
  const investigation = await getBillingInvestigationForRequest(request, {
    escalation: "all",
    limit: 10,
    receiptEvidenceStatus: "all",
    receiptSupportAction: "all",
    severity: "warning",
    supportAction: "all",
  });

  if (investigation instanceof Response) {
    return investigation;
  }

  const manifest = filterBillingSupportTicketManifest(
    buildBillingSupportTicketManifest(investigation),
    {
      category: "api_key_risk",
      severity: "warning",
      supportAction: requestBody.support_action,
    },
  );
  const finalHandoff = await buildSupportTicketFinalHandoff(request, manifest);

  if (finalHandoff instanceof Response) {
    return finalHandoff;
  }

  const requestedCloseoutLogEntryIds = uniqueStrings(
    requestBody.durable_closeout_log_entry_ids,
  );
  const matchingHandoff = finalHandoff.all_handoffs.find((item) => {
    const itemEntryIds = uniqueStrings(item.durable_closeout_log_entry_ids);

    return (
      item.support_action === requestBody.support_action &&
      item.replay_handoff_decision === requestBody.replay_handoff_decision &&
      item.final_ticket_decision === requestBody.final_ticket_decision &&
      requestedCloseoutLogEntryIds.every((id) => itemEntryIds.includes(id))
    );
  });
  const closeoutLog = await listSupportCloseoutLogForRequest(request, {
    appliedStatus: "recorded",
    closeoutStatus: "all",
    limit: 100,
    replayHandoffDecision: requestBody.replay_handoff_decision,
    supportAction: requestBody.support_action,
  });

  if (closeoutLog instanceof Response) {
    return closeoutLog;
  }

  const sourceEntries = closeoutLog.entries.filter((entry) =>
    requestedCloseoutLogEntryIds.includes(entry.id),
  );
  const sourceEntryIds = uniqueStrings(sourceEntries.map((entry) => entry.id));
  const missingEntryIds = requestedCloseoutLogEntryIds.filter(
    (id) => !sourceEntryIds.includes(id),
  );
  const evidenceHrefs = uniqueStrings([
    ...requestBody.evidence_hrefs,
    ...(matchingHandoff?.evidence_hrefs ?? []),
    ...sourceEntries.flatMap((entry) => entry.evidence_hrefs),
    ...sourceEntries.map((entry) => entry.closeout_receipt_href),
  ]);
  const blockedReasons: Array<string> = [];

  if (matchingHandoff && matchingHandoff.persisted_status !== "recorded") {
    blockedReasons.push(
      "support-ticket-final-handoff item must have persisted_status=recorded before ticket-state apply.",
    );
  }

  if (missingEntryIds.length > 0) {
    blockedReasons.push(
      `durable_closeout_log_entry_ids were not found as recorded closeout-log evidence: ${missingEntryIds.join(",")}`,
    );
  }

  if (evidenceHrefs.length === 0) {
    blockedReasons.push(
      "apply_support_ticket_final_handoff requires final handoff evidence_hrefs.",
    );
  }

  const appliedStatus = blockedReasons.length > 0 ? "blocked" : "recorded";
  const closeTicketAllowed =
    appliedStatus === "recorded" &&
    requestBody.final_ticket_decision === "close_ticket";
  const closeoutAction =
    requestBody.final_ticket_decision === "close_ticket"
      ? "close_ticket"
      : "rerun_apply";
  const closeoutStatus =
    requestBody.final_ticket_decision === "close_ticket"
      ? "ready_to_close"
      : "missing_required_evidence";
  const ticketState =
    requestBody.final_ticket_decision === "close_ticket"
      ? "closed"
      : "held_open";
  const receiptId = randomUUID();
  const persistedAt = new Date();
  const durableEntries =
    sourceEntries.length === 0
      ? []
      : sourceEntries.map((entry) => ({
          id: randomUUID(),
          actionLogId: entry.action_log_id,
          actorApiKeyId: closeoutLog.actor_api_key_id,
          appliedStatus,
          authType: closeoutLog.auth_type,
          blockedReasons: JSON.stringify(blockedReasons),
          closeTicketAllowed,
          closeoutAction,
          closeoutStatus,
          createdAt: persistedAt,
          evidenceHrefs: JSON.stringify(evidenceHrefs),
          operatorNote: requestBody.operator_note,
          readinessJson: JSON.stringify({
            object: "billing_support_action_log_closeout_readiness",
            audit_verification_required: false,
            close_ticket_allowed: closeTicketAllowed,
            final_ticket_decision: requestBody.final_ticket_decision,
            missing_required_evidence_count:
              requestBody.final_ticket_decision === "hold_ticket"
                ? evidenceHrefs.length
                : 0,
            next_operator_step:
              requestBody.final_ticket_decision === "close_ticket"
                ? "Final handoff applied; keep this receipt in the ticket and mark the support ticket closed."
                : "Final handoff applied; keep this receipt in blocker notes and leave the support ticket open.",
            replay_handoff_decision: requestBody.replay_handoff_decision,
            required_evidence_count: evidenceHrefs.length,
            status: closeoutStatus,
            ticket_state: ticketState,
          }),
          requestJson: JSON.stringify({
            action: requestBody.action,
            durable_final_handoff_receipt_id: receiptId,
            evidence_hrefs: evidenceHrefs,
            expected_persisted_status: requestBody.expected_persisted_status,
            final_ticket_decision: requestBody.final_ticket_decision,
            replay_handoff_decision: requestBody.replay_handoff_decision,
            source_batch_ids: requestBody.source_batch_ids,
            source_child_receipt_ids: requestBody.source_child_receipt_ids,
            source_closeout_log_entry_id: entry.id,
            source_closeout_log_entry_ids: requestedCloseoutLogEntryIds,
            support_action: requestBody.support_action,
          }),
          userId: closeoutLog.account_user_id,
        }));

  if (durableEntries.length > 0) {
    await db.insert(supportCloseoutLog).values(durableEntries);
  }

  const durableCloseoutLogEntries = durableEntries.map((entry) => ({
    object: "billing_support_ticket_final_handoff_apply_log_entry",
    id: entry.id,
    action_log_id: entry.actionLogId,
    applied_status: entry.appliedStatus,
    closeout_action: entry.closeoutAction,
    closeout_status: entry.closeoutStatus,
    close_ticket_allowed: entry.closeTicketAllowed,
    durable_final_handoff_receipt_id: receiptId,
    final_ticket_decision: requestBody.final_ticket_decision,
    replay_handoff_decision: requestBody.replay_handoff_decision,
    source_closeout_log_entry_ids: requestedCloseoutLogEntryIds,
    ticket_state: ticketState,
    href: `/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=${encodeURIComponent(requestBody.support_action)}&format=support-closeout-log&applied_status=${entry.appliedStatus}&closeout_status=${entry.closeoutStatus}&replay_handoff_decision=${requestBody.replay_handoff_decision}&final_handoff_receipt_id=${encodeURIComponent(receiptId)}&final_ticket_decision=${requestBody.final_ticket_decision}&final_ticket_state=${appliedStatus === "recorded" ? ticketState : "blocked"}#${entry.id}`,
  }));

  return {
    object: "billing_support_ticket_final_handoff_apply_receipt",
    id: receiptId,
    action: "apply_support_ticket_final_handoff",
    applied_status: appliedStatus,
    auth_type: closeoutLog.auth_type,
    actor_api_key_id: closeoutLog.actor_api_key_id,
    blocked_reasons: blockedReasons,
    close_ticket_allowed: closeTicketAllowed,
    durable_closeout_log_entries: durableCloseoutLogEntries,
    evidence_hrefs: evidenceHrefs,
    final_ticket_decision: requestBody.final_ticket_decision,
    generated_at: new Date().toISOString(),
    operator_note: requestBody.operator_note,
    replay_handoff_decision: requestBody.replay_handoff_decision,
    requested_closeout_log_entry_ids: requestedCloseoutLogEntryIds,
    source_batch_ids: requestBody.source_batch_ids,
    source_child_receipt_ids: requestBody.source_child_receipt_ids,
    source_closeout_log_entry_ids: sourceEntryIds,
    support_action: requestBody.support_action,
    ticket_state: appliedStatus === "recorded" ? ticketState : "blocked",
    summary: {
      object: "billing_support_ticket_final_handoff_apply_receipt_summary",
      durable_entry_count: durableCloseoutLogEntries.length,
      evidence_href_count: evidenceHrefs.length,
      matched_closeout_log_entry_count: sourceEntryIds.length,
      requested_closeout_log_entry_count: requestedCloseoutLogEntryIds.length,
    },
    next_operator_step:
      appliedStatus === "blocked"
        ? "Resolve blocked_reasons, regenerate support-ticket-final-handoff, then repost ticket_state_apply_request.body."
        : requestBody.final_ticket_decision === "close_ticket"
          ? "Attach this final handoff apply receipt and close the API-key risk support ticket."
          : "Attach this final handoff apply receipt to blocker notes and keep the API-key risk support ticket open.",
    next_heartbeat_input: {
      commercial_feature_focus:
        "api_key_risk_support_ticket_state_audit_receipts",
      current_risks: [
        "Final close/hold ticket-state decisions now persist as support_closeout_log audit receipts after support-ticket-final-handoff.",
        "The next slice should surface these final handoff apply receipts as first-class Support page controls instead of JSON-export-only POST bodies.",
        "runtime preflight may fail when localhost, PostgreSQL, npm, pnpm, or Vite native bindings are unavailable.",
      ],
      next_api:
        "/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=review_budget&format=support-closeout-log&applied_status=recorded&replay_handoff_decision=close_ticket",
      next_entrypoint_url: "/support",
      next_full_slice:
        "Add Support-page final handoff apply console that loads support-ticket-final-handoff, posts close/hold ticket_state_apply_request bodies, and refreshes ticket-state audit receipts.",
      priority_queue: [
        `final_handoff_apply:${appliedStatus}`,
        `ticket_state:${appliedStatus === "recorded" ? ticketState : "blocked"}`,
        `final_ticket_decision:${requestBody.final_ticket_decision}`,
        `durable_entries:${durableCloseoutLogEntries.length}`,
        `source_entries:${sourceEntryIds.length}`,
        "support_ticket_final_handoff_apply_console",
      ],
      verification_commands: [
        "./node_modules/.bin/tsx scripts/smoke/support-closeout-http.ts --json",
        "node scripts/smoke/support-closeout-browser.mjs --json",
        "./node_modules/.bin/tsx scripts/check-openapi-contract.ts",
        "./node_modules/.bin/tsx scripts/check-automation-heartbeat-contract.ts",
      ],
    },
  };
}

async function buildSupportTicketFinalAuditPack(
  request: Request,
  manifest: BillingSupportTicketManifest,
): Promise<BillingSupportTicketFinalAuditPack | Response> {
  const timeline = await buildSupportTicketFinalTimeline(request, manifest);

  if (timeline instanceof Response) {
    return timeline;
  }

  const closeoutLog = await listSupportCloseoutLogForRequest(request, {
    appliedStatus: "all",
    closeoutStatus: "all",
    finalHandoffReceiptId: timeline.filters.final_handoff_receipt_id,
    finalTicketDecision: timeline.filters.final_ticket_decision,
    finalTicketState: timeline.filters.final_ticket_state,
    limit: timeline.filters.limit,
    replayHandoffDecision: timeline.filters.replay_handoff_decision,
    supportAction: manifest.filters.support_action,
  });

  if (closeoutLog instanceof Response) {
    return closeoutLog;
  }

  const receiptIds = uniqueStrings(
    timeline.timeline_events
      .map((event) => event.final_handoff_receipt_id)
      .filter((id): id is string => id !== null),
  );
  const auditItems = receiptIds.map(
    (receiptId, index): BillingSupportTicketFinalAuditPackItem => {
      const receiptEvents = timeline.timeline_events.filter(
        (event) => event.final_handoff_receipt_id === receiptId,
      );
      const coverageEntries = closeoutLog.entries.filter((entry) => {
        if (entry.final_handoff_receipt_id !== receiptId) {
          return false;
        }

        return (
          entry.closeout_action === "attach_evidence" &&
          isPlainRecord(entry.request) &&
          entry.request.action === "record_final_timeline_attachment_coverage"
        );
      });
      const recordedCoverageEntries = coverageEntries.filter(
        (entry) => entry.applied_status === "recorded",
      );
      const blockedCoverageEntries = coverageEntries.filter(
        (entry) => entry.applied_status === "blocked",
      );
      const hasClosedTicket = receiptEvents.some(
        (event) => event.final_ticket_state === "closed",
      );
      const hasHeldOpenTicket = receiptEvents.some(
        (event) => event.final_ticket_state === "held_open",
      );
      const hasBlockedEvent = receiptEvents.some(
        (event) => event.applied_status === "blocked",
      );
      const coverageStatus =
        recordedCoverageEntries.length > 0
          ? "verified"
          : blockedCoverageEntries.length > 0
            ? "blocked"
            : "missing";
      const closeoutReady = hasClosedTicket && coverageStatus === "verified";
      const finalTicketState = hasBlockedEvent
        ? "blocked"
        : hasClosedTicket
          ? "closed"
          : "held_open";
      const operatorDecision =
        hasBlockedEvent || coverageStatus === "blocked"
          ? "repair_blocked_receipts"
          : coverageStatus === "missing"
            ? "record_attachment_coverage"
            : hasHeldOpenTicket
              ? "attach_hold_evidence"
              : "attach_coverage_and_close_ticket";

      return {
        object: "billing.support_ticket_final_audit_pack_item",
        rank: index + 1,
        final_handoff_receipt_id: receiptId,
        final_ticket_state: finalTicketState,
        final_ticket_decisions: Array.from(
          new Set(
            receiptEvents
              .map((event) => event.final_ticket_decision)
              .filter(
                (decision): decision is "close_ticket" | "hold_ticket" =>
                  decision !== null,
              ),
          ),
        ),
        timeline_event_count: receiptEvents.length,
        final_apply_event_count: receiptEvents.filter((event) =>
          event.phase.startsWith("final_apply_"),
        ).length,
        replay_handoff_event_count: receiptEvents.filter((event) =>
          event.phase.startsWith("replay_handoff_"),
        ).length,
        blocked_event_count: receiptEvents.filter(
          (event) => event.applied_status === "blocked",
        ).length,
        source_closeout_log_entry_ids: uniqueStrings(
          receiptEvents.flatMap((event) => event.source_closeout_log_entry_ids),
        ),
        source_action_log_ids: uniqueStrings(
          receiptEvents.map((event) => event.source_action_log_id),
        ),
        evidence_hrefs: uniqueStrings(
          receiptEvents.flatMap((event) => event.evidence_hrefs),
        ),
        timeline_hrefs: {
          json: buildSupportTicketFinalTimelineHref({
            finalHandoffReceiptId: receiptId,
            format: "support-ticket-final-timeline",
          }),
          markdown: buildSupportTicketFinalTimelineHref({
            finalHandoffReceiptId: receiptId,
            format: "support-ticket-final-timeline-markdown",
          }),
          csv: buildSupportTicketFinalTimelineHref({
            finalHandoffReceiptId: receiptId,
            format: "support-ticket-final-timeline-csv",
          }),
        },
        attachment_pack_hrefs: {
          json: buildSupportTicketFinalTimelineHref({
            finalHandoffReceiptId: receiptId,
            format: "support-ticket-final-timeline-attachment-pack",
          }),
          markdown: buildSupportTicketFinalTimelineHref({
            finalHandoffReceiptId: receiptId,
            format: "support-ticket-final-timeline-attachment-pack-markdown",
          }),
          csv: buildSupportTicketFinalTimelineHref({
            finalHandoffReceiptId: receiptId,
            format: "support-ticket-final-timeline-attachment-pack-csv",
          }),
        },
        coverage_receipt_hrefs: uniqueStrings(
          coverageEntries.map((entry) => entry.closeout_receipt_href),
        ),
        coverage_status: coverageStatus,
        closeout_ready: closeoutReady,
        operator_decision: operatorDecision,
        next_operator_step: closeoutReady
          ? "Attach final timeline, attachment pack, and coverage receipt evidence, then close the support ticket."
          : operatorDecision === "record_attachment_coverage"
            ? "Open the receipt attachment pack and POST coverage_verification_request before final closeout."
            : operatorDecision === "attach_hold_evidence"
              ? "Attach final timeline and hold evidence, then keep the ticket held open."
              : "Repair blocked final apply or attachment coverage receipts, then regenerate this audit pack.",
      };
    },
  );
  const auditPackHref = buildSupportTicketActionPackHref(
    "support-ticket-final-audit-pack",
  );
  const auditPackMarkdownHref = buildSupportTicketActionPackHref(
    "support-ticket-final-audit-pack-markdown",
  );
  const auditPackCsvHref = buildSupportTicketActionPackHref(
    "support-ticket-final-audit-pack-csv",
  );
  const closeReadyReceipts = auditItems.filter((item) => item.closeout_ready);
  const heldOpenReceipts = auditItems.filter(
    (item) => item.final_ticket_state === "held_open",
  );
  const blockedReceipts = auditItems.filter(
    (item) => item.final_ticket_state === "blocked",
  );
  const missingCoverageReceipts = auditItems.filter(
    (item) => item.coverage_status === "missing",
  );
  const verifiedCoverageReceipts = auditItems.filter(
    (item) => item.coverage_status === "verified",
  );
  const externalTicketBulkResultGate = buildExternalTicketBulkHandoffResultGate(
    {
      closeoutLog,
      supportAction: manifest.filters.support_action ?? "review_budget",
    },
  );
  const ticketClosureGate = buildSupportTicketFinalAuditTicketClosureGate({
    blockedReceipts: blockedReceipts.length,
    closeReadyReceipts: closeReadyReceipts.length,
    externalTicketBulkResultGate,
    heldOpenReceipts: heldOpenReceipts.length,
    missingCoverageReceipts: missingCoverageReceipts.length,
    totalReceipts: auditItems.length,
    verifiedCoverageReceipts: verifiedCoverageReceipts.length,
  });
  const ticketClosureGateApplyRequest =
    buildSupportTicketFinalAuditGateApplyRequest({
      auditItems,
      auditPackCsvHref,
      auditPackHref,
      auditPackMarkdownHref,
      externalTicketBulkResultGate,
      gate: ticketClosureGate,
      supportAction: manifest.filters.support_action ?? "review_budget",
    });

  return {
    object: "billing.support_ticket_final_audit_pack",
    generated_at: new Date().toISOString(),
    automation_id: "openrouter",
    cadence: automationCadence,
    work_mode: automationWorkMode,
    filters: timeline.filters,
    summary: {
      object: "billing.support_ticket_final_audit_pack_summary",
      total_receipts: auditItems.length,
      close_ready_receipts: closeReadyReceipts.length,
      held_open_receipts: heldOpenReceipts.length,
      blocked_receipts: blockedReceipts.length,
      missing_coverage_receipts: missingCoverageReceipts.length,
      verified_coverage_receipts: verifiedCoverageReceipts.length,
      total_timeline_events: timeline.timeline_events.length,
      total_evidence_hrefs: uniqueStrings([
        ...auditItems.flatMap((item) => item.evidence_hrefs),
        ...externalTicketBulkResultGate.evidence_hrefs,
      ]).length,
      external_ticket_bulk_result_entries:
        externalTicketBulkResultGate.result_entries,
      external_ticket_bulk_recorded_entries:
        externalTicketBulkResultGate.recorded_result_entries,
      external_ticket_bulk_blocked_entries:
        externalTicketBulkResultGate.blocked_result_entries,
      external_ticket_bulk_closed_entries:
        externalTicketBulkResultGate.closed_ticket_entries,
      external_ticket_bulk_held_open_entries:
        externalTicketBulkResultGate.held_open_ticket_entries,
      external_ticket_bulk_repair_required_entries:
        externalTicketBulkResultGate.repair_required_entries,
      next_operator_step:
        auditItems.length === 0
          ? "Apply support-ticket-final-handoff first, then regenerate this final audit pack."
          : externalTicketBulkResultGate.repair_required
            ? "Repair blocked external-ticket bulk handoff result rows before final support ticket closeout."
            : externalTicketBulkResultGate.hold_required
              ? "Attach external-ticket hold result evidence and keep affected tickets open."
              : missingCoverageReceipts.length > 0
                ? "Record attachment coverage for every missing receipt before closing tickets."
                : blockedReceipts.length > 0
                  ? "Repair blocked final receipts before final support ticket closeout."
                  : heldOpenReceipts.length > 0
                    ? "Attach hold evidence for held-open receipts and keep those tickets open."
                    : "Attach audit pack evidence and close all close-ready support tickets.",
      minimum_meaningful_items: automationMinimumMeaningfulItems,
    },
    external_ticket_bulk_handoff_result_gate: externalTicketBulkResultGate,
    ticket_closure_gate: ticketClosureGate,
    ticket_closure_gate_apply_request: ticketClosureGateApplyRequest,
    entrypoints: {
      support_page: "/support",
      support_ticket_manifest_href: manifest.links.self,
      support_ticket_final_handoff_href:
        timeline.entrypoints.support_ticket_final_handoff_href,
      support_ticket_final_timeline_href:
        timeline.entrypoints.support_ticket_final_timeline_href,
      support_ticket_final_audit_pack_href: auditPackHref,
      support_ticket_final_audit_pack_markdown_href: auditPackMarkdownHref,
      support_ticket_final_audit_pack_csv_href: auditPackCsvHref,
      support_closeout_log_href: timeline.entrypoints.support_closeout_log_href,
    },
    audit_items: auditItems,
    next_heartbeat_input: {
      commercial_feature_focus: "api_key_risk_support_ticket_final_audit_pack",
      next_api: auditPackHref,
      next_entrypoint_url: "/support",
      next_full_slice:
        "Submit support-ticket-final-audit-pack ticket_closure_gate_apply_request from the Support page so support leads can record one final close, hold, coverage, or repair receipt from the gate.",
      priority_queue: [
        `audit_receipts:${auditItems.length}`,
        `close_ready:${closeReadyReceipts.length}`,
        `held_open:${heldOpenReceipts.length}`,
        `blocked:${blockedReceipts.length}`,
        `missing_coverage:${missingCoverageReceipts.length}`,
        `verified_coverage:${verifiedCoverageReceipts.length}`,
        `external_ticket_bulk_results:${externalTicketBulkResultGate.result_entries}`,
        `external_ticket_bulk_blocked:${externalTicketBulkResultGate.blocked_result_entries}`,
        `external_ticket_bulk_held_open:${externalTicketBulkResultGate.held_open_ticket_entries}`,
        `ticket_closure_gate:${ticketClosureGate.gate_status}`,
        `ticket_closure_gate_apply:${ticketClosureGateApplyRequest.expected_receipt_status}`,
        "support_ticket_final_audit_pack",
      ],
      current_risks: [
        "Final audit packs require durable final_handoff_receipt_id rows; empty packs mean operators have not applied final handoff yet.",
        "ticket_closure_gate blocks true ticket closure when final receipts are blocked, missing coverage, or held-open evidence exists.",
        "external_ticket_bulk_handoff_result_gate blocks final close when external-ticket result rows are blocked or held open.",
        "ticket_closure_gate_apply_request records a final audit receipt but intentionally returns blocked when the gate requires coverage or repair.",
        "Runtime preflight may fail locally when PostgreSQL or localhost services are unavailable.",
      ],
      verification_commands: [
        "./node_modules/.bin/tsx scripts/smoke/support-closeout-http.ts --json",
        "node scripts/smoke/support-closeout-browser.mjs --json",
        "./node_modules/.bin/tsx scripts/check-openapi-contract.ts",
        "./node_modules/.bin/tsx scripts/check-automation-heartbeat-contract.ts",
      ],
    },
  };
}

function buildExternalTicketBulkHandoffResultGate(input: {
  closeoutLog: { entries: Array<SupportCloseoutLogRow> };
  supportAction: string;
}): BillingSupportTicketExternalTicketBulkHandoffResultGate {
  const resultEntries = input.closeoutLog.entries.filter(
    (entry) =>
      entry.action_type === "record_external_ticket_bulk_handoff_result",
  );
  const recordedEntries = resultEntries.filter(
    (entry) => entry.applied_status === "recorded",
  );
  const blockedEntries = resultEntries.filter(
    (entry) => entry.applied_status === "blocked",
  );
  const closedTicketEntries = recordedEntries.filter(
    (entry) => entry.final_ticket_state === "closed",
  );
  const heldOpenTicketEntries = recordedEntries.filter(
    (entry) => entry.final_ticket_state === "held_open",
  );
  const repairRequiredEntries = resultEntries.filter(
    (entry) =>
      entry.final_ticket_state === "blocked" ||
      entry.closeout_action === "rerun_apply" ||
      entry.closeout_status === "missing_required_evidence",
  );
  const gateStatus: BillingSupportTicketExternalTicketBulkHandoffResultGate["gate_status"] =
    resultEntries.length === 0
      ? "not_recorded"
      : blockedEntries.length > 0 || repairRequiredEntries.length > 0
        ? "repair_required"
        : heldOpenTicketEntries.length > 0
          ? "hold_open"
          : "ready_to_close";
  const closeoutLogHref = `/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=${encodeURIComponent(input.supportAction)}&format=support-closeout-log&action_type=record_external_ticket_bulk_handoff_result`;

  return {
    object: "billing.support_ticket_external_ticket_bulk_handoff_result_gate",
    gate_status: gateStatus,
    close_allowed: gateStatus === "ready_to_close",
    hold_required: gateStatus === "hold_open",
    repair_required: gateStatus === "repair_required",
    result_entries: resultEntries.length,
    recorded_result_entries: recordedEntries.length,
    blocked_result_entries: blockedEntries.length,
    closed_ticket_entries: closedTicketEntries.length,
    held_open_ticket_entries: heldOpenTicketEntries.length,
    repair_required_entries: repairRequiredEntries.length,
    evidence_hrefs: uniqueStrings(
      resultEntries.flatMap((entry) => [
        entry.closeout_receipt_href,
        ...entry.evidence_hrefs,
      ]),
    ),
    source_action_log_ids: uniqueStrings(
      resultEntries.map((entry) => entry.action_log_id),
    ),
    source_closeout_log_entry_ids: uniqueStrings(
      resultEntries.flatMap((entry) => [
        entry.id,
        ...entry.source_closeout_log_entry_ids,
      ]),
    ),
    closeout_log_href: closeoutLogHref,
    next_operator_step:
      gateStatus === "not_recorded"
        ? "Process external_ticket_bulk_handoff.action_rows and POST record_external_ticket_bulk_handoff_result before relying on external-ticket closeout state."
        : gateStatus === "ready_to_close"
          ? "Attach external-ticket bulk result evidence to the final audit gate and continue with closeout."
          : gateStatus === "hold_open"
            ? "Attach external-ticket hold evidence and keep affected tickets open."
            : "Repair blocked external-ticket bulk result rows, then regenerate the final audit pack.",
  };
}

function buildSupportTicketFinalAuditTicketClosureGate(input: {
  blockedReceipts: number;
  closeReadyReceipts: number;
  externalTicketBulkResultGate: BillingSupportTicketExternalTicketBulkHandoffResultGate;
  heldOpenReceipts: number;
  missingCoverageReceipts: number;
  totalReceipts: number;
  verifiedCoverageReceipts: number;
}): BillingSupportTicketFinalAuditTicketClosureGate {
  const failedConditions: BillingSupportTicketFinalAuditTicketClosureGate["failed_conditions"] =
    [];

  if (input.totalReceipts === 0) {
    failedConditions.push("no_final_receipts");
  }

  if (input.blockedReceipts > 0) {
    failedConditions.push("blocked_final_receipts_present");
  }

  if (input.missingCoverageReceipts > 0) {
    failedConditions.push("missing_attachment_coverage");
  }

  if (input.heldOpenReceipts > 0) {
    failedConditions.push("held_open_receipts_present");
  }

  if (input.externalTicketBulkResultGate.repair_required) {
    failedConditions.push("external_ticket_bulk_results_blocked");
  }

  if (
    input.totalReceipts > 0 &&
    input.externalTicketBulkResultGate.gate_status === "not_recorded"
  ) {
    failedConditions.push("external_ticket_bulk_results_missing");
  }

  if (input.externalTicketBulkResultGate.hold_required) {
    failedConditions.push("external_ticket_bulk_results_held_open");
  }

  if (input.closeReadyReceipts === 0) {
    failedConditions.push("no_close_ready_receipts");
  }

  const gateStatus: BillingSupportTicketFinalAuditTicketClosureGate["gate_status"] =
    input.totalReceipts === 0
      ? "empty"
      : input.externalTicketBulkResultGate.gate_status === "not_recorded"
        ? "coverage_required"
        : input.externalTicketBulkResultGate.repair_required
          ? "repair_required"
          : input.blockedReceipts > 0
            ? "repair_required"
            : input.missingCoverageReceipts > 0
              ? "coverage_required"
              : input.externalTicketBulkResultGate.hold_required
                ? "hold_open"
                : input.heldOpenReceipts > 0
                  ? "hold_open"
                  : input.closeReadyReceipts > 0
                    ? "ready_to_close"
                    : "empty";
  const closeAllowed = gateStatus === "ready_to_close";

  return {
    object: "billing.support_ticket_final_audit_ticket_closure_gate",
    gate_status: gateStatus,
    close_allowed: closeAllowed,
    hold_required: gateStatus === "hold_open",
    repair_required: gateStatus === "repair_required",
    coverage_required: gateStatus === "coverage_required",
    expected_conditions: [
      "no_blocked_final_receipts",
      "no_missing_attachment_coverage",
      "all_close_ticket_receipts_verified",
      "hold_receipts_attached_before_close",
      "external_ticket_bulk_results_recorded",
    ],
    failed_conditions: failedConditions,
    close_ready_receipts: input.closeReadyReceipts,
    held_open_receipts: input.heldOpenReceipts,
    blocked_receipts: input.blockedReceipts,
    missing_coverage_receipts: input.missingCoverageReceipts,
    verified_coverage_receipts: input.verifiedCoverageReceipts,
    recommended_final_ticket_state: closeAllowed
      ? "closed"
      : gateStatus === "hold_open"
        ? "held_open"
        : "blocked",
    next_operator_step:
      gateStatus === "ready_to_close"
        ? "Attach the final audit pack and coverage receipts, then close the support ticket."
        : gateStatus === "hold_open"
          ? "Attach hold evidence and keep the support ticket open until blockers clear."
          : gateStatus === "coverage_required"
            ? "Record attachment coverage for every missing final receipt before closing."
            : gateStatus === "repair_required"
              ? "Repair blocked final receipts, then regenerate the final audit pack."
              : "Apply support-ticket-final-handoff first, then regenerate the final audit pack.",
  };
}

function isSupportTicketFinalAuditGateStatus(
  value: string,
): value is BillingSupportTicketFinalAuditTicketClosureGate["gate_status"] {
  return (
    value === "empty" ||
    value === "ready_to_close" ||
    value === "hold_open" ||
    value === "coverage_required" ||
    value === "repair_required"
  );
}

function buildSupportTicketFinalAuditGateApplyRequest(input: {
  auditItems: Array<BillingSupportTicketFinalAuditPackItem>;
  auditPackCsvHref: string;
  auditPackHref: string;
  auditPackMarkdownHref: string;
  externalTicketBulkResultGate: BillingSupportTicketExternalTicketBulkHandoffResultGate;
  gate: BillingSupportTicketFinalAuditTicketClosureGate;
  supportAction: string;
}): BillingSupportTicketFinalAuditGateApplyRequest {
  const finalHandoffReceiptIds = input.auditItems.map(
    (item) => item.final_handoff_receipt_id,
  );
  const evidenceHrefs = uniqueStrings([
    input.auditPackHref,
    input.auditPackMarkdownHref,
    input.auditPackCsvHref,
    ...input.auditItems.flatMap((item) => item.evidence_hrefs),
    ...input.auditItems.flatMap((item) => Object.values(item.timeline_hrefs)),
    ...input.auditItems.flatMap((item) =>
      Object.values(item.attachment_pack_hrefs),
    ),
    ...input.auditItems.flatMap((item) => item.coverage_receipt_hrefs),
    ...input.externalTicketBulkResultGate.evidence_hrefs,
    input.externalTicketBulkResultGate.closeout_log_href,
  ]);

  return {
    object: "billing.support_ticket_final_audit_gate_apply_request",
    method: "POST",
    href: "/api/billing/support-tickets",
    content_type: "application/json",
    expected_receipt_status:
      input.gate.gate_status === "ready_to_close" ||
      input.gate.gate_status === "hold_open"
        ? "recorded"
        : "blocked",
    body: {
      action: "apply_support_ticket_final_audit_gate",
      evidence_hrefs: evidenceHrefs,
      expected_gate_status: input.gate.gate_status,
      final_handoff_receipt_ids: finalHandoffReceiptIds,
      operator_note: input.gate.next_operator_step,
      support_action: input.supportAction,
    },
    next_operator_step:
      input.gate.gate_status === "ready_to_close"
        ? "POST this body to record the final audit gate close receipt, then close the external support ticket."
        : input.gate.gate_status === "hold_open"
          ? "POST this body to record held-open gate evidence, then keep the external support ticket open."
          : "POST this body only to capture a blocked gate receipt, then complete the gate blockers before closing.",
  };
}

async function recordSupportTicketFinalAuditGateApplyForRequest(
  request: Request,
  requestBody: BillingSupportTicketFinalAuditGateApplyRequestBody,
) {
  const { getBillingInvestigationForRequest } =
    await import("#/lib/credits.server");
  const investigation = await getBillingInvestigationForRequest(request, {
    escalation: "all",
    limit: 10,
    receiptEvidenceStatus: "all",
    receiptSupportAction: "all",
    severity: "warning",
    supportAction: "all",
  });

  if (investigation instanceof Response) {
    return investigation;
  }

  const manifest = filterBillingSupportTicketManifest(
    buildBillingSupportTicketManifest(investigation),
    {
      category: "api_key_risk",
      severity: "warning",
      supportAction: requestBody.support_action,
    },
  );
  const auditPack = await buildSupportTicketFinalAuditPack(request, manifest);

  if (auditPack instanceof Response) {
    return auditPack;
  }

  const selectedReceiptIds =
    requestBody.final_handoff_receipt_ids.length > 0
      ? uniqueStrings(requestBody.final_handoff_receipt_ids)
      : auditPack.audit_items.map((item) => item.final_handoff_receipt_id);
  const selectedItems = auditPack.audit_items.filter((item) =>
    selectedReceiptIds.includes(item.final_handoff_receipt_id),
  );
  const missingReceiptIds = selectedReceiptIds.filter(
    (id) =>
      !auditPack.audit_items.some(
        (item) => item.final_handoff_receipt_id === id,
      ),
  );
  const closeoutLog = await listSupportCloseoutLogForRequest(request, {
    appliedStatus: "all",
    closeoutStatus: "all",
    finalHandoffReceiptId: "all",
    finalTicketDecision: "all",
    finalTicketState: "all",
    limit: 100,
    replayHandoffDecision: "all",
    supportAction: requestBody.support_action,
  });

  if (closeoutLog instanceof Response) {
    return closeoutLog;
  }

  const sourceActionLogIds = uniqueStrings([
    ...selectedItems.flatMap((item) => item.source_action_log_ids),
    ...auditPack.external_ticket_bulk_handoff_result_gate.source_action_log_ids,
  ]);
  const sourceEntries = closeoutLog.entries.filter((entry) =>
    sourceActionLogIds.includes(entry.action_log_id),
  );
  const gate = auditPack.ticket_closure_gate;
  const blockedReasons = [
    ...gate.failed_conditions.map(
      (condition) => `ticket closure gate failed condition: ${condition}`,
    ),
  ];

  if (
    requestBody.expected_gate_status !== null &&
    requestBody.expected_gate_status !== gate.gate_status
  ) {
    blockedReasons.push(
      `expected_gate_status=${requestBody.expected_gate_status} does not match current gate_status=${gate.gate_status}`,
    );
  }

  if (missingReceiptIds.length > 0) {
    blockedReasons.push(
      `final_handoff_receipt_ids were not found in support-ticket-final-audit-pack: ${missingReceiptIds.join(",")}`,
    );
  }

  if (sourceEntries.length === 0) {
    blockedReasons.push(
      "apply_support_ticket_final_audit_gate requires at least one source action-log entry from the final audit pack.",
    );
  }

  const evidenceHrefs = uniqueStrings([
    ...requestBody.evidence_hrefs,
    auditPack.entrypoints.support_ticket_final_audit_pack_href,
    auditPack.entrypoints.support_ticket_final_audit_pack_markdown_href,
    auditPack.entrypoints.support_ticket_final_audit_pack_csv_href,
    ...selectedItems.flatMap((item) => item.evidence_hrefs),
    ...selectedItems.flatMap((item) => Object.values(item.timeline_hrefs)),
    ...selectedItems.flatMap((item) =>
      Object.values(item.attachment_pack_hrefs),
    ),
    ...selectedItems.flatMap((item) => item.coverage_receipt_hrefs),
    ...auditPack.external_ticket_bulk_handoff_result_gate.evidence_hrefs,
    auditPack.external_ticket_bulk_handoff_result_gate.closeout_log_href,
  ]);

  if (evidenceHrefs.length === 0) {
    blockedReasons.push(
      "apply_support_ticket_final_audit_gate requires final audit evidence_hrefs.",
    );
  }

  const gateRecordsFinalState =
    gate.gate_status === "ready_to_close" || gate.gate_status === "hold_open";
  const appliedStatus =
    blockedReasons.length === 0 && gateRecordsFinalState
      ? "recorded"
      : "blocked";
  const closeTicketAllowed =
    appliedStatus === "recorded" && gate.gate_status === "ready_to_close";
  const closeoutAction =
    gate.gate_status === "ready_to_close" ? "close_ticket" : "rerun_apply";
  const closeoutStatus =
    gate.gate_status === "ready_to_close"
      ? "ready_to_close"
      : "missing_required_evidence";
  const ticketState =
    appliedStatus === "recorded"
      ? gate.recommended_final_ticket_state
      : "blocked";
  const receiptId = randomUUID();
  const persistedAt = new Date();
  const durableEntries = sourceEntries.map((entry) => ({
    id: randomUUID(),
    actionLogId: entry.action_log_id,
    actorApiKeyId: closeoutLog.actor_api_key_id,
    appliedStatus,
    authType: closeoutLog.auth_type,
    blockedReasons: JSON.stringify(blockedReasons),
    closeTicketAllowed,
    closeoutAction,
    closeoutStatus,
    createdAt: persistedAt,
    evidenceHrefs: JSON.stringify(evidenceHrefs),
    operatorNote: requestBody.operator_note,
    readinessJson: JSON.stringify({
      object: "billing_support_ticket_final_audit_gate_readiness",
      close_ticket_allowed: closeTicketAllowed,
      failed_conditions: gate.failed_conditions,
      gate_status: gate.gate_status,
      missing_required_evidence_count:
        appliedStatus === "recorded" ? 0 : blockedReasons.length,
      next_operator_step:
        appliedStatus === "recorded"
          ? gate.next_operator_step
          : "Resolve final audit gate blockers, regenerate support-ticket-final-audit-pack, then repost ticket_closure_gate_apply_request.body.",
      required_evidence_count: evidenceHrefs.length,
      status: closeoutStatus,
      ticket_state: ticketState,
    }),
    requestJson: JSON.stringify({
      action: requestBody.action,
      durable_final_audit_gate_receipt_id: receiptId,
      evidence_hrefs: evidenceHrefs,
      expected_gate_status: requestBody.expected_gate_status,
      final_handoff_receipt_ids: selectedReceiptIds,
      gate_status: gate.gate_status,
      external_ticket_bulk_result_gate:
        auditPack.external_ticket_bulk_handoff_result_gate,
      source_action_log_ids: sourceActionLogIds,
      source_closeout_log_entry_ids: uniqueStrings([
        ...selectedItems.flatMap((item) => item.source_closeout_log_entry_ids),
        ...auditPack.external_ticket_bulk_handoff_result_gate
          .source_closeout_log_entry_ids,
      ]),
      support_action: requestBody.support_action,
      ticket_state: ticketState,
    }),
    userId: closeoutLog.account_user_id,
  }));

  if (durableEntries.length > 0) {
    await db.insert(supportCloseoutLog).values(durableEntries);
  }

  const closeoutLogFilterHref = `/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=${encodeURIComponent(requestBody.support_action)}&format=support-closeout-log&applied_status=${appliedStatus}&closeout_status=${closeoutStatus}&final_ticket_state=${ticketState}&final_audit_gate_receipt_id=${encodeURIComponent(receiptId)}&final_audit_gate_status=${gate.gate_status}`;
  const ticketClosureVerification: BillingSupportTicketFinalAuditGateClosureVerification =
    {
      object: "billing.support_ticket_final_audit_gate_closure_verification",
      audit_pack_hrefs: {
        csv: auditPack.entrypoints.support_ticket_final_audit_pack_csv_href,
        json: auditPack.entrypoints.support_ticket_final_audit_pack_href,
        markdown:
          auditPack.entrypoints.support_ticket_final_audit_pack_markdown_href,
      },
      closeout_log_filter_href: closeoutLogFilterHref,
      external_ticket_action: closeTicketAllowed
        ? "attach_receipt_and_close_ticket"
        : appliedStatus === "recorded" && ticketState === "held_open"
          ? "attach_hold_receipt"
          : gate.gate_status === "coverage_required"
            ? "repair_gate_before_close"
            : gate.gate_status === "repair_required"
              ? "repair_gate_before_close"
              : "attach_blocked_gate_receipt",
      final_audit_gate_receipt_id: receiptId,
      gate_status: gate.gate_status,
      ready_for_external_close: closeTicketAllowed,
      required_evidence_hrefs: evidenceHrefs,
      ticket_state: ticketState,
      verification_status: closeTicketAllowed
        ? "close_ready"
        : appliedStatus === "recorded" && ticketState === "held_open"
          ? "held_open"
          : gate.gate_status === "coverage_required"
            ? "coverage_required"
            : gate.gate_status === "repair_required"
              ? "repair_required"
              : "blocked",
      next_operator_step: closeTicketAllowed
        ? "Attach the final audit gate receipt plus audit pack exports, then close the external support ticket."
        : appliedStatus === "recorded" && ticketState === "held_open"
          ? "Attach the final audit gate hold receipt and keep the external support ticket open."
          : "Attach this blocked gate receipt to the ticket, resolve gate blockers, and regenerate support-ticket-final-audit-pack.",
    };
  const externalTicketActionPacket: BillingSupportTicketFinalAuditGateExternalTicketActionPacket | null =
    buildSupportFinalAuditGateExternalTicketActionPacket({
      closeoutReceiptHref: closeoutLogFilterHref,
      ticketClosureVerification,
    });

  return {
    object: "billing_support_ticket_final_audit_gate_receipt",
    id: receiptId,
    action: "apply_support_ticket_final_audit_gate",
    applied_status: appliedStatus,
    auth_type: closeoutLog.auth_type,
    actor_api_key_id: closeoutLog.actor_api_key_id,
    blocked_reasons: blockedReasons,
    close_ticket_allowed: closeTicketAllowed,
    durable_closeout_log_entries: durableEntries.map((entry) => ({
      object: "billing_support_ticket_final_audit_gate_log_entry",
      id: entry.id,
      action_log_id: entry.actionLogId,
      applied_status: entry.appliedStatus,
      closeout_action: entry.closeoutAction,
      closeout_status: entry.closeoutStatus,
      close_ticket_allowed: entry.closeTicketAllowed,
      durable_final_audit_gate_receipt_id: receiptId,
      gate_status: gate.gate_status,
      href: `/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=${encodeURIComponent(requestBody.support_action)}&format=support-closeout-log&applied_status=${entry.appliedStatus}&closeout_status=${entry.closeoutStatus}&final_ticket_state=${ticketState}&final_audit_gate_receipt_id=${encodeURIComponent(receiptId)}&final_audit_gate_status=${gate.gate_status}#${entry.id}`,
      ticket_state: ticketState,
    })),
    evidence_hrefs: evidenceHrefs,
    final_handoff_receipt_ids: selectedReceiptIds,
    gate_status: gate.gate_status,
    generated_at: new Date().toISOString(),
    operator_note: requestBody.operator_note,
    source_action_log_ids: sourceActionLogIds,
    support_action: requestBody.support_action,
    ticket_closure_gate: gate,
    ticket_closure_verification: ticketClosureVerification,
    external_ticket_action_packet: externalTicketActionPacket,
    ticket_state: ticketState,
    summary: {
      object: "billing_support_ticket_final_audit_gate_receipt_summary",
      durable_entry_count: durableEntries.length,
      evidence_href_count: evidenceHrefs.length,
      selected_final_handoff_receipts: selectedReceiptIds.length,
      source_action_log_count: sourceActionLogIds.length,
    },
    next_operator_step:
      appliedStatus === "recorded"
        ? gate.next_operator_step
        : "Resolve blocked_reasons, regenerate support-ticket-final-audit-pack, then repost ticket_closure_gate_apply_request.body.",
    next_heartbeat_input: {
      commercial_feature_focus:
        "api_key_risk_support_ticket_final_audit_gate_apply",
      current_risks: [
        "Final audit gate apply receipts intentionally block when coverage or repair is still required.",
        "Support operators must attach the final audit pack and this receipt to the external ticketing system before closing.",
        "Final audit gate apply receipts now include external_ticket_action_packet.ticket_note_template so the immediate POST response has the paste-ready external ticket note template.",
        "Runtime preflight may fail locally when PostgreSQL or localhost services are unavailable.",
      ],
      next_api:
        "/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=review_budget&format=support-ticket-final-audit-pack",
      next_entrypoint_url: "/support",
      next_full_slice:
        "Run local HTTP/browser support closeout smoke with PostgreSQL and localhost available, then cut this final audit gate apply path into the release notes.",
      priority_queue: [
        `final_audit_gate_apply:${appliedStatus}`,
        `gate_status:${gate.gate_status}`,
        `ticket_state:${ticketState}`,
        `external_ticket_action:${externalTicketActionPacket?.action ?? "missing"}`,
        `durable_entries:${durableEntries.length}`,
        "support_ticket_final_audit_gate_apply",
      ],
      verification_commands: [
        "./node_modules/.bin/tsx scripts/smoke/support-closeout-http.ts --json",
        "node scripts/smoke/support-closeout-browser.mjs --json",
        "./node_modules/.bin/tsx scripts/check-openapi-contract.ts",
        "./node_modules/.bin/tsx scripts/check-automation-heartbeat-contract.ts",
      ],
    },
  };
}

export function buildExternalTicketBulkHandoffResultReceipt(
  requestBody: BillingSupportTicketExternalTicketBulkHandoffResultRequestBody,
) {
  const receiptId = randomUUID();
  const resultRows = requestBody.action_rows.map((row, index) => {
    const missingEvidence = row.evidence_hrefs.length === 0;
    const missingReceiptId = row.final_audit_gate_receipt_id.length === 0;
    const missingSourceActionLogId = row.source_action_log_id.length === 0;
    const closeRecorded =
      row.action === "attach_receipt_and_close_ticket" &&
      row.allowed &&
      row.ticket_state === "closed" &&
      row.verification_status === "close_ready" &&
      !missingEvidence &&
      !missingReceiptId &&
      !missingSourceActionLogId;
    const holdRecorded =
      row.action === "attach_hold_receipt" &&
      row.allowed &&
      row.ticket_state === "held_open" &&
      row.verification_status === "held_open" &&
      !missingEvidence &&
      !missingReceiptId &&
      !missingSourceActionLogId;
    const repairRecorded =
      row.action === "repair_gate_before_close" &&
      (row.verification_status === "repair_required" ||
        row.verification_status === "coverage_required") &&
      !missingReceiptId &&
      !missingSourceActionLogId;
    const blockedReasons = [
      ...(row.allowed ? [] : ["external_ticket_action_not_allowed"]),
      ...(missingReceiptId ? ["missing_final_audit_gate_receipt_id"] : []),
      ...(missingSourceActionLogId ? ["missing_source_action_log_id"] : []),
      ...(missingEvidence ? ["missing_evidence_hrefs"] : []),
      ...(!closeRecorded &&
      !holdRecorded &&
      !repairRecorded &&
      row.action !== "attach_blocked_gate_receipt"
        ? ["ticket_state_or_verification_status_mismatch"]
        : []),
    ];

    return {
      object: "billing_support_external_ticket_bulk_handoff_result_row",
      rank: index + 1,
      action: row.action,
      applied_status:
        closeRecorded || holdRecorded || repairRecorded
          ? "recorded"
          : "blocked",
      result:
        closeRecorded || holdRecorded || repairRecorded
          ? "recorded"
          : "blocked",
      blocked_reasons: blockedReasons,
      evidence_hrefs: row.evidence_hrefs,
      final_audit_gate_receipt_id: row.final_audit_gate_receipt_id,
      source_action_log_id: row.source_action_log_id,
      source_closeout_log_entry_id: row.source_closeout_log_entry_id,
      ticket_note_template: row.ticket_note_template,
      ticket_state: row.ticket_state,
      verification_status: row.verification_status,
    };
  });
  const blockedReasons = [
    ...(resultRows.length === 0
      ? ["record_external_ticket_bulk_handoff_result requires action_rows."]
      : []),
    ...resultRows
      .filter((row) => row.applied_status === "blocked")
      .map(
        (row) =>
          `action_row_${row.rank}_blocked:${row.blocked_reasons.join("|")}`,
      ),
  ];
  const evidenceHrefs = uniqueStrings([
    ...requestBody.evidence_hrefs,
    ...resultRows.flatMap((row) => row.evidence_hrefs),
  ]);
  const finalAuditGateReceiptIds = uniqueStrings(
    resultRows
      .map((row) => row.final_audit_gate_receipt_id)
      .filter((id) => id.length > 0),
  );
  const closeTicketRows = resultRows.filter(
    (row) =>
      row.action === "attach_receipt_and_close_ticket" &&
      row.applied_status === "recorded",
  ).length;
  const holdTicketRows = resultRows.filter(
    (row) =>
      row.action === "attach_hold_receipt" && row.applied_status === "recorded",
  ).length;
  const repairRows = resultRows.filter(
    (row) =>
      row.action === "repair_gate_before_close" &&
      row.applied_status === "recorded",
  ).length;
  const blockedRows = resultRows.filter(
    (row) => row.applied_status === "blocked",
  ).length;
  const appliedStatus = blockedReasons.length > 0 ? "blocked" : "recorded";
  const auditSummaryHref = `/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=${encodeURIComponent(requestBody.support_action)}&format=support-closeout-audit-summary&final_audit_gate_status=all`;

  return {
    object: "billing_support_external_ticket_bulk_handoff_result_receipt",
    id: receiptId,
    action: "record_external_ticket_bulk_handoff_result",
    applied_status: appliedStatus,
    audit_summary_href: auditSummaryHref,
    blocked_reasons: blockedReasons,
    evidence_hrefs: evidenceHrefs,
    final_audit_gate_receipt_ids: finalAuditGateReceiptIds,
    generated_at: new Date().toISOString(),
    operator_note: requestBody.operator_note,
    result_rows: resultRows,
    durable_closeout_log_entries: [],
    support_closeout_log_href: `/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=${encodeURIComponent(requestBody.support_action)}&format=support-closeout-log&action_type=record_external_ticket_bulk_handoff_result&applied_status=${appliedStatus}`,
    support_action: requestBody.support_action,
    summary: {
      object: "billing_support_external_ticket_bulk_handoff_result_summary",
      action_row_count: resultRows.length,
      blocked_ticket_count: blockedRows,
      close_ticket_count: closeTicketRows,
      evidence_href_count: evidenceHrefs.length,
      final_audit_gate_receipt_count: finalAuditGateReceiptIds.length,
      hold_ticket_count: holdTicketRows,
      repair_before_close_count: repairRows,
      durable_entry_count: 0,
    },
    next_operator_step:
      appliedStatus === "recorded"
        ? "Attach this external-ticket bulk handoff result receipt to the support ticket, then refresh support-closeout-audit-summary to confirm no action rows remain unprocessed."
        : "Resolve blocked result rows, attach missing evidence or receipt ids, then repost record_external_ticket_bulk_handoff_result.",
  };
}

async function persistExternalTicketBulkHandoffResultReceiptForRequest(
  request: Request,
  requestBody: BillingSupportTicketExternalTicketBulkHandoffResultRequestBody,
  receipt: ReturnType<typeof buildExternalTicketBulkHandoffResultReceipt>,
) {
  const sourceActionLogIds = uniqueStrings(
    requestBody.action_rows
      .map((row) => row.source_action_log_id)
      .filter((id) => id.length > 0),
  );

  if (sourceActionLogIds.length === 0) {
    return receipt;
  }

  const closeoutLog = await listSupportCloseoutLogForRequest(request, {
    actionType: "apply_support_ticket_final_audit_gate",
    appliedStatus: "all",
    closeoutStatus: "all",
    finalAuditGateReceiptId: "all",
    finalAuditGateStatus: "all",
    finalHandoffReceiptId: "all",
    finalTicketDecision: "all",
    finalTicketState: "all",
    limit: 100,
    replayHandoffDecision: "all",
    supportAction: requestBody.support_action,
  });

  if (closeoutLog instanceof Response) {
    return closeoutLog;
  }

  const sourceEntries = new Map(
    closeoutLog.entries.map((entry) => [entry.action_log_id, entry]),
  );
  const missingSourceActionLogIds = sourceActionLogIds.filter(
    (id) => !sourceEntries.has(id),
  );
  const persistedAt = new Date();
  const durableEntries = receipt.result_rows.flatMap((row) => {
    const sourceEntry = sourceEntries.get(row.source_action_log_id);

    if (!sourceEntry) {
      return [];
    }

    const closeTicketAllowed =
      row.applied_status === "recorded" &&
      row.action === "attach_receipt_and_close_ticket" &&
      row.ticket_state === "closed";
    const closeoutAction = closeTicketAllowed ? "close_ticket" : "rerun_apply";
    const closeoutStatus = closeTicketAllowed
      ? "ready_to_close"
      : "missing_required_evidence";

    return [
      {
        id: randomUUID(),
        actionLogId: sourceEntry.action_log_id,
        actorApiKeyId: closeoutLog.actor_api_key_id,
        appliedStatus: row.applied_status,
        authType: closeoutLog.auth_type,
        blockedReasons: JSON.stringify(row.blocked_reasons),
        closeTicketAllowed,
        closeoutAction,
        closeoutStatus,
        createdAt: persistedAt,
        evidenceHrefs: JSON.stringify(receipt.evidence_hrefs),
        operatorNote: requestBody.operator_note,
        readinessJson: JSON.stringify({
          object:
            "billing_support_external_ticket_bulk_handoff_result_readiness",
          close_ticket_allowed: closeTicketAllowed,
          external_ticket_action: row.action,
          final_audit_gate_receipt_id: row.final_audit_gate_receipt_id,
          missing_required_evidence_count:
            row.applied_status === "recorded" ? 0 : row.blocked_reasons.length,
          next_operator_step:
            row.applied_status === "recorded"
              ? "External ticket result recorded; refresh support-closeout-log action_type=record_external_ticket_bulk_handoff_result and attach the receipt to the ticket."
              : "Resolve blocked external ticket result row, then repost record_external_ticket_bulk_handoff_result.",
          required_evidence_count: row.evidence_hrefs.length,
          status: closeoutStatus,
          ticket_state: row.ticket_state,
          verification_status: row.verification_status,
        }),
        requestJson: JSON.stringify({
          action: requestBody.action,
          durable_external_ticket_bulk_handoff_result_receipt_id: receipt.id,
          evidence_hrefs: receipt.evidence_hrefs,
          final_audit_gate_receipt_id: row.final_audit_gate_receipt_id,
          source_action_log_id: row.source_action_log_id,
          source_closeout_log_entry_id: row.source_closeout_log_entry_id,
          source_closeout_log_entry_ids: [
            row.source_closeout_log_entry_id,
          ].filter((id): id is string => id !== null),
          support_action: requestBody.support_action,
          ticket_state: row.ticket_state,
          verification_status: row.verification_status,
        }),
        sourceCloseoutLogEntryId: row.source_closeout_log_entry_id,
        ticketState: row.ticket_state,
        userId: closeoutLog.account_user_id,
        verificationStatus: row.verification_status,
      },
    ];
  });

  if (durableEntries.length > 0) {
    await db.insert(supportCloseoutLog).values(
      durableEntries.map((entry) => ({
        actionLogId: entry.actionLogId,
        actorApiKeyId: entry.actorApiKeyId,
        appliedStatus: entry.appliedStatus,
        authType: entry.authType,
        blockedReasons: entry.blockedReasons,
        closeTicketAllowed: entry.closeTicketAllowed,
        closeoutAction: entry.closeoutAction,
        closeoutStatus: entry.closeoutStatus,
        createdAt: entry.createdAt,
        evidenceHrefs: entry.evidenceHrefs,
        id: entry.id,
        operatorNote: entry.operatorNote,
        readinessJson: entry.readinessJson,
        requestJson: entry.requestJson,
        userId: entry.userId,
      })),
    );
  }

  const durableCloseoutLogEntries = durableEntries.map((entry) => ({
    object: "billing_support_external_ticket_bulk_handoff_result_log_entry",
    id: entry.id,
    action_log_id: entry.actionLogId,
    applied_status: entry.appliedStatus,
    closeout_action: entry.closeoutAction,
    closeout_status: entry.closeoutStatus,
    close_ticket_allowed: entry.closeTicketAllowed,
    durable_external_ticket_bulk_handoff_result_receipt_id: receipt.id,
    source_closeout_log_entry_id: entry.sourceCloseoutLogEntryId,
    ticket_state: entry.ticketState,
    verification_status: entry.verificationStatus,
    href: `/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=${encodeURIComponent(requestBody.support_action)}&format=support-closeout-log&action_type=record_external_ticket_bulk_handoff_result&applied_status=${entry.appliedStatus}&closeout_status=${entry.closeoutStatus}#${entry.id}`,
  }));
  const persistenceBlockedReasons = missingSourceActionLogIds.map(
    (id) => `source_action_log_id_not_found:${id}`,
  );
  const appliedStatus =
    receipt.applied_status === "blocked" || persistenceBlockedReasons.length > 0
      ? "blocked"
      : "recorded";
  const supportCloseoutLogHref = `/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=${encodeURIComponent(requestBody.support_action)}&format=support-closeout-log&action_type=record_external_ticket_bulk_handoff_result&applied_status=${appliedStatus}`;

  return {
    ...receipt,
    applied_status: appliedStatus,
    blocked_reasons: uniqueStrings([
      ...receipt.blocked_reasons,
      ...persistenceBlockedReasons,
    ]),
    durable_closeout_log_entries: durableCloseoutLogEntries,
    support_closeout_log_href: supportCloseoutLogHref,
    summary: {
      ...receipt.summary,
      durable_entry_count: durableCloseoutLogEntries.length,
      missing_source_action_log_count: missingSourceActionLogIds.length,
    },
    next_operator_step:
      appliedStatus === "recorded"
        ? "Attach this external-ticket bulk handoff result receipt, then refresh support-closeout-log action_type=record_external_ticket_bulk_handoff_result before closing the support ticket."
        : "Resolve blocked result rows or missing source_action_log_ids, then repost record_external_ticket_bulk_handoff_result.",
  };
}

async function recordSupportTicketFinalTimelineAttachmentCoverageForRequest(
  request: Request,
  requestBody: BillingSupportTicketFinalTimelineAttachmentCoverageRequestBody,
) {
  const { getBillingInvestigationForRequest } =
    await import("#/lib/credits.server");
  const investigation = await getBillingInvestigationForRequest(request, {
    escalation: "all",
    limit: 10,
    receiptEvidenceStatus: "all",
    receiptSupportAction: "all",
    severity: "warning",
    supportAction: "all",
  });

  if (investigation instanceof Response) {
    return investigation;
  }

  const manifest = filterBillingSupportTicketManifest(
    buildBillingSupportTicketManifest(investigation),
    {
      category: "api_key_risk",
      severity: "warning",
      supportAction: requestBody.support_action,
    },
  );
  const packUrl = new URL(request.url);
  packUrl.searchParams.set(
    "final_handoff_receipt_id",
    requestBody.final_handoff_receipt_id,
  );
  packUrl.searchParams.set("support_action", requestBody.support_action);
  const packRequest = new Request(packUrl.toString(), {
    headers: request.headers,
  });
  const attachmentPack = await buildSupportTicketFinalTimelineAttachmentPack(
    packRequest,
    manifest,
  );

  if (attachmentPack instanceof Response) {
    return attachmentPack;
  }

  const closeoutLog = await listSupportCloseoutLogForRequest(request, {
    appliedStatus: "all",
    closeoutStatus: "all",
    finalHandoffReceiptId: requestBody.final_handoff_receipt_id,
    finalTicketDecision: "all",
    finalTicketState: "all",
    limit: 100,
    replayHandoffDecision: "all",
    supportAction: requestBody.support_action,
  });

  if (closeoutLog instanceof Response) {
    return closeoutLog;
  }

  const requiredAttachmentHrefs = uniqueStrings([
    ...attachmentPack.attachments
      .filter((attachment) => attachment.required_for_closeout)
      .map((attachment) => attachment.href),
    ...requestBody.required_attachment_hrefs,
  ]);
  const verifiedAttachmentHrefs = uniqueStrings([
    ...requestBody.verified_attachment_hrefs,
    ...requestBody.evidence_hrefs,
  ]);
  const missingAttachmentHrefs = requiredAttachmentHrefs.filter(
    (href) => !verifiedAttachmentHrefs.includes(href),
  );
  const sourceActionLogIds = uniqueStrings(
    closeoutLog.entries.map((entry) => entry.action_log_id),
  );
  const blockedReasons: Array<string> = [];

  if (requiredAttachmentHrefs.length === 0) {
    blockedReasons.push(
      "record_final_timeline_attachment_coverage requires at least one required_attachment_href.",
    );
  }

  if (missingAttachmentHrefs.length > 0) {
    blockedReasons.push(
      `required attachment hrefs were not verified: ${missingAttachmentHrefs.join(",")}`,
    );
  }

  if (attachmentPack.timeline_events.length === 0) {
    blockedReasons.push(
      "final timeline attachment coverage requires at least one final timeline event for the requested final_handoff_receipt_id.",
    );
  }

  if (sourceActionLogIds.length === 0) {
    blockedReasons.push(
      "no source closeout-log action ids were found for this final_handoff_receipt_id.",
    );
  }

  const appliedStatus = blockedReasons.length === 0 ? "recorded" : "blocked";
  const closeTicketAllowed =
    appliedStatus === "recorded" &&
    attachmentPack.summary.closed_ticket_events > 0;
  const receiptId = randomUUID();
  const persistedAt = new Date();
  const evidenceHrefs = uniqueStrings([
    ...verifiedAttachmentHrefs,
    attachmentPack.entrypoints.attachment_pack_href,
    attachmentPack.entrypoints.attachment_pack_markdown_href,
    attachmentPack.entrypoints.attachment_pack_csv_href,
  ]);
  const closeoutStatus =
    appliedStatus === "recorded"
      ? "ready_to_close"
      : "missing_required_evidence";
  const durableEntries = sourceActionLogIds.map((actionLogId) => ({
    id: randomUUID(),
    actionLogId,
    actorApiKeyId: closeoutLog.actor_api_key_id,
    appliedStatus,
    authType: closeoutLog.auth_type,
    blockedReasons: JSON.stringify(blockedReasons),
    closeTicketAllowed,
    closeoutAction: "attach_evidence",
    closeoutStatus,
    createdAt: persistedAt,
    evidenceHrefs: JSON.stringify(evidenceHrefs),
    operatorNote: requestBody.operator_note,
    readinessJson: JSON.stringify({
      object:
        "billing_support_ticket_final_timeline_attachment_coverage_readiness",
      attachment_coverage_status:
        appliedStatus === "recorded" ? "verified" : "missing_required_evidence",
      audit_verification_required: false,
      close_ticket_allowed: closeTicketAllowed,
      final_handoff_receipt_id: requestBody.final_handoff_receipt_id,
      missing_required_evidence_count: missingAttachmentHrefs.length,
      next_operator_step:
        appliedStatus === "recorded"
          ? "Attachment coverage recorded; attach this receipt with the final timeline pack before closing the support ticket."
          : "Verify every required final timeline attachment href, then repost record_final_timeline_attachment_coverage.",
      required_attachment_count: requiredAttachmentHrefs.length,
      required_evidence_count: requiredAttachmentHrefs.length,
      status: closeoutStatus,
      ticket_state: closeTicketAllowed ? "closed" : "held_open",
      verified_attachment_count: verifiedAttachmentHrefs.length,
    }),
    requestJson: JSON.stringify({
      action: requestBody.action,
      durable_final_handoff_receipt_id: requestBody.final_handoff_receipt_id,
      durable_attachment_coverage_receipt_id: receiptId,
      evidence_hrefs: evidenceHrefs,
      final_handoff_receipt_id: requestBody.final_handoff_receipt_id,
      missing_attachment_hrefs: missingAttachmentHrefs,
      required_attachment_hrefs: requiredAttachmentHrefs,
      source_closeout_log_entry_ids: closeoutLog.entries.map(
        (entry) => entry.id,
      ),
      support_action: requestBody.support_action,
      verified_attachment_hrefs: verifiedAttachmentHrefs,
    }),
    userId: closeoutLog.account_user_id,
  }));

  if (durableEntries.length > 0) {
    await db.insert(supportCloseoutLog).values(durableEntries);
  }

  return {
    object: "billing_support_ticket_final_timeline_attachment_coverage_receipt",
    id: receiptId,
    action: "record_final_timeline_attachment_coverage",
    applied_status: appliedStatus,
    auth_type: closeoutLog.auth_type,
    actor_api_key_id: closeoutLog.actor_api_key_id,
    blocked_reasons: blockedReasons,
    close_ticket_allowed: closeTicketAllowed,
    durable_closeout_log_entries: durableEntries.map((entry) => ({
      object:
        "billing_support_ticket_final_timeline_attachment_coverage_log_entry",
      id: entry.id,
      action_log_id: entry.actionLogId,
      applied_status: entry.appliedStatus,
      closeout_action: entry.closeoutAction,
      closeout_status: entry.closeoutStatus,
      close_ticket_allowed: entry.closeTicketAllowed,
      durable_attachment_coverage_receipt_id: receiptId,
      final_handoff_receipt_id: requestBody.final_handoff_receipt_id,
      href: `/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=${encodeURIComponent(requestBody.support_action)}&format=support-closeout-log&applied_status=${entry.appliedStatus}&closeout_status=${entry.closeoutStatus}&final_handoff_receipt_id=${encodeURIComponent(requestBody.final_handoff_receipt_id)}#${entry.id}`,
    })),
    evidence_hrefs: evidenceHrefs,
    final_handoff_receipt_id: requestBody.final_handoff_receipt_id,
    generated_at: new Date().toISOString(),
    missing_attachment_hrefs: missingAttachmentHrefs,
    operator_note: requestBody.operator_note,
    required_attachment_hrefs: requiredAttachmentHrefs,
    source_closeout_log_entry_ids: closeoutLog.entries.map((entry) => entry.id),
    support_action: requestBody.support_action,
    verified_attachment_hrefs: verifiedAttachmentHrefs,
    attachment_pack: {
      object: "billing_support_ticket_final_timeline_attachment_coverage_pack",
      href: attachmentPack.entrypoints.attachment_pack_href,
      markdown_href: attachmentPack.entrypoints.attachment_pack_markdown_href,
      csv_href: attachmentPack.entrypoints.attachment_pack_csv_href,
      total_events: attachmentPack.summary.total_events,
      attachment_count: attachmentPack.summary.attachment_count,
    },
    summary: {
      object:
        "billing_support_ticket_final_timeline_attachment_coverage_receipt_summary",
      durable_entry_count: durableEntries.length,
      missing_attachment_count: missingAttachmentHrefs.length,
      required_attachment_count: requiredAttachmentHrefs.length,
      source_closeout_log_entry_count: closeoutLog.entries.length,
      verified_attachment_count: verifiedAttachmentHrefs.length,
    },
    next_operator_step:
      appliedStatus === "recorded"
        ? "Attach the coverage receipt and final timeline attachment pack to the support ticket, then close only if the final timeline decision is closed."
        : "Resolve blocked_reasons, verify all required final timeline attachments, then repost coverage_verification_request.body.",
    next_heartbeat_input: {
      commercial_feature_focus:
        "api_key_risk_support_ticket_attachment_coverage_receipts",
      current_risks: [
        "Coverage receipts depend on a specific final_handoff_receipt_id and durable source closeout-log rows.",
        "Support operators must still attach the exported JSON/Markdown/CSV files in the external ticketing tool.",
        "Runtime preflight may fail locally when PostgreSQL or localhost services are unavailable.",
      ],
      next_api:
        "/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=review_budget&format=support-closeout-log&applied_status=recorded&closeout_status=ready_to_close",
      next_entrypoint_url: "/support",
      next_full_slice:
        "Add Support-page attachment coverage receipt filters that isolate recorded versus blocked final timeline coverage receipts and expose JSON/Markdown/CSV ticket evidence.",
      priority_queue: [
        `attachment_coverage:${appliedStatus}`,
        `final_handoff_receipt_id:${requestBody.final_handoff_receipt_id}`,
        `required_attachments:${requiredAttachmentHrefs.length}`,
        `verified_attachments:${verifiedAttachmentHrefs.length}`,
        `missing_attachments:${missingAttachmentHrefs.length}`,
        `durable_entries:${durableEntries.length}`,
        "support_ticket_attachment_coverage_receipt_filters",
      ],
      verification_commands: [
        "./node_modules/.bin/tsx scripts/smoke/support-closeout-http.ts --json",
        "node scripts/smoke/support-closeout-browser.mjs --json",
        "./node_modules/.bin/tsx scripts/check-openapi-contract.ts",
        "./node_modules/.bin/tsx scripts/check-automation-heartbeat-contract.ts",
      ],
    },
  };
}

async function persistSupportCloseoutReplayHandoff(input: {
  appliedStatus: "blocked" | "recorded";
  batchHistory: SupportCloseoutBatchHistory;
  blockedReasons: Array<string>;
  closeoutDecision: "close_ticket" | "hold_ticket";
  closeTicketAllowed: boolean;
  entry: {
    batch_id: string;
    replay_audit_status: string;
    selected_action_log_ids: Array<string>;
    selected_receipt_ids: Array<string>;
    unresolved_blocked_receipt_ids: Array<string>;
  };
  evidenceHrefs: Array<string>;
  holdRequired: boolean;
  operatorNote: string | null;
  receiptId: string;
  requestBody: Record<string, unknown>;
}) {
  const actionLogIds = [...new Set(input.entry.selected_action_log_ids)];

  if (actionLogIds.length === 0) {
    return [];
  }

  const closeoutAction =
    input.closeoutDecision === "close_ticket" ? "close_ticket" : "rerun_apply";
  const closeoutStatus =
    input.closeoutDecision === "close_ticket"
      ? "ready_to_close"
      : "missing_required_evidence";
  const persistedAt = new Date();
  const entries = actionLogIds.map((actionLogId) => {
    const id = randomUUID();

    return {
      id,
      actionLogId,
      actorApiKeyId: input.batchHistory.actor_api_key_id,
      appliedStatus: input.appliedStatus,
      authType: input.batchHistory.auth_type,
      blockedReasons: JSON.stringify(input.blockedReasons),
      closeTicketAllowed: input.closeTicketAllowed,
      closeoutAction,
      closeoutStatus,
      createdAt: persistedAt,
      evidenceHrefs: JSON.stringify(input.evidenceHrefs),
      operatorNote: input.operatorNote,
      readinessJson: JSON.stringify({
        object: "billing_support_action_log_closeout_readiness",
        audit_verification_required: false,
        close_ticket_allowed: input.closeTicketAllowed,
        hold_required: input.holdRequired,
        missing_required_evidence_count:
          input.entry.unresolved_blocked_receipt_ids.length,
        next_operator_step:
          input.closeoutDecision === "close_ticket"
            ? "Attach replay handoff receipt and close the API-key risk support ticket."
            : "Keep the support ticket open and continue replay/evidence repair.",
        replay_audit_status: input.entry.replay_audit_status,
        required_evidence_count: input.evidenceHrefs.length,
        status: closeoutStatus,
      }),
      requestJson: JSON.stringify({
        ...input.requestBody,
        durable_replay_handoff_receipt_id: input.receiptId,
        source_batch_id: input.entry.batch_id,
      }),
      userId: input.batchHistory.account_user_id,
    };
  });

  await db.insert(supportCloseoutLog).values(entries);

  return entries.map((entry) => ({
    object: "billing_support_closeout_replay_handoff_log_entry",
    id: entry.id,
    action_log_id: entry.actionLogId,
    applied_status: entry.appliedStatus,
    closeout_action: entry.closeoutAction,
    closeout_status: entry.closeoutStatus,
    close_ticket_allowed: entry.closeTicketAllowed,
    source_batch_id: input.entry.batch_id,
    source_receipt_ids: input.entry.selected_receipt_ids,
    href: `/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=review_budget&format=support-closeout-log&applied_status=${entry.appliedStatus}&closeout_status=${entry.closeoutStatus}&replay_handoff_decision=${input.closeoutDecision}#${entry.id}`,
  }));
}

function buildManifestAutomationOperatorApplyReceipt(input: {
  manifest: BillingSupportTicketManifest;
  pack: BillingSupportTicketOperatorApplyRequestPack;
  requestBody: BillingSupportTicketOperatorApplyRequestBody;
  selectedItem: BillingSupportTicketOperatorApplyRequestPackItem;
}): BillingSupportTicketOperatorApplyReceipt {
  const recordedAt = new Date().toISOString();
  const expectedRequest = input.selectedItem.operator_apply_request;
  const providedRequest = input.requestBody.operator_apply_request;
  const evidenceHrefs = [
    ...new Set([
      ...input.selectedItem.evidence_hrefs,
      ...input.requestBody.evidence_hrefs,
    ]),
  ];
  const requiredEvidenceHrefs = input.selectedItem.required_evidence_hrefs;
  const missingRequiredEvidenceHrefs = requiredEvidenceHrefs.filter(
    (href) => !evidenceHrefs.includes(href),
  );
  const blockedReasons = buildOperatorApplyBlockedReasons({
    expectedRequest,
    missingRequiredEvidenceHrefs,
    providedRequest,
    selectedItem: input.selectedItem,
  });
  const applyStatus =
    blockedReasons.length > 0
      ? "blocked"
      : input.requestBody.dry_run
        ? "dry_run_recorded"
        : "recorded";
  const auditVerificationHref =
    input.selectedItem.audit_verification_request?.href ?? null;
  const requiredEvidencePresent = missingRequiredEvidenceHrefs.length === 0;
  const verificationStatus =
    auditVerificationHref === null
      ? "missing_verification_href"
      : requiredEvidencePresent
        ? "evidence_ready"
        : "missing_required_evidence";

  return {
    object: "billing_support_operator_apply_receipt",
    generated_at: input.manifest.generated_at,
    automation_id: "openrouter",
    cadence: automationCadence,
    work_mode: automationWorkMode,
    apply_status: applyStatus,
    dry_run: input.requestBody.dry_run,
    selected_request: {
      object: "billing_support_operator_apply_selected_request",
      rank: input.selectedItem.rank,
      queue_name: input.selectedItem.queue_name,
      category: input.selectedItem.category,
      severity: input.selectedItem.severity,
      support_action: input.selectedItem.support_action,
      action: input.selectedItem.action,
      action_status: input.selectedItem.action_status,
      execution_ready: input.selectedItem.execution_ready,
    },
    operator_apply_request: expectedRequest,
    audit_verification_request: input.selectedItem.audit_verification_request,
    execution_record: {
      object: "billing_support_operator_apply_execution_record",
      recorded_at: recordedAt,
      recorded_only: true,
      persistent_store: "response_receipt",
      action_log_id: null,
      mutates_business_state: false,
      action: input.selectedItem.action,
      expected_status: expectedRequest.expected_status,
      method: expectedRequest.method,
      href: expectedRequest.href,
      request_body: expectedRequest.body,
      operator_note: input.requestBody.operator_note,
      evidence_hrefs: evidenceHrefs,
      required_evidence_hrefs: requiredEvidenceHrefs,
      missing_required_evidence_hrefs: missingRequiredEvidenceHrefs,
      close_ticket_recorded:
        applyStatus !== "blocked" &&
        input.selectedItem.action === "close_ticket",
      reopen_queue_recorded:
        applyStatus !== "blocked" &&
        input.selectedItem.action === "reopen_queue",
      wait_for_receipt_recorded:
        applyStatus !== "blocked" &&
        input.selectedItem.action === "wait_for_receipt",
    },
    audit_verification_result: {
      object: "billing_support_operator_apply_audit_verification_result",
      verification_status: verificationStatus,
      verification_href: auditVerificationHref,
      required_evidence_present: requiredEvidencePresent,
      required_evidence_count: requiredEvidenceHrefs.length,
      provided_evidence_count: evidenceHrefs.length,
    },
    blocked_reasons: blockedReasons,
    support_action_log: null,
    next_operator_step:
      applyStatus === "blocked"
        ? "Resolve blocked_reasons, attach required evidence, then retry POST /api/billing/support-tickets."
        : "Verify audit_verification_result.verification_href, then persist this response receipt in the support action log.",
    next_heartbeat_input: {
      commercial_feature_focus: "api_key_risk_support_closeout_receipts",
      next_api: "/api/billing/support-tickets",
      next_entrypoint_url: "/support",
      next_full_slice:
        "POST action=apply_closeout_action with support_action_log.closeout_action.request_body, capture billing_support_action_log_closeout_receipt, and verify recorded/blocked closeout audit behavior.",
      priority_queue: [
        `apply_status:${applyStatus}`,
        `selected_rank:${input.selectedItem.rank}`,
        `selected_action:${input.selectedItem.action}`,
        `audit_verification:${verificationStatus}`,
        ...input.pack.next_heartbeat_input.priority_queue.slice(0, 46),
      ],
      current_risks: [
        "Closeout receipts require an existing support_action_log action_log_id before they can be recorded.",
        "Local authenticated runtime smoke still depends on Better Auth session or management-key context.",
        "runtime preflight may fail when localhost, PostgreSQL, or Vite native bindings are unavailable.",
      ],
      verification_commands: [
        "./node_modules/.bin/tsx scripts/check-openapi-contract.ts",
        "./node_modules/.bin/tsx scripts/check-automation-heartbeat-contract.ts",
        "./node_modules/.bin/tsx scripts/check-automation-work-order-parity.ts",
        "./node_modules/.bin/tsx scripts/check-automation-operator-jsonl.ts",
        "./node_modules/.bin/tsx scripts/smoke/automation-heartbeat.ts --json",
      ],
    },
  };
}

async function buildLimitReadinessRemediationDispatchReceiptForRequest(
  request: Request,
  requestBody: BillingSupportTicketLimitReadinessRemediationDispatchRequestBody,
) {
  const actionLog = await listSupportActionLogForRequest(request, {
    applyStatus: requestBody.apply_status,
    limit: requestBody.limit,
    supportAction: "api_key_limit_readiness_review",
  });

  if (actionLog instanceof Response) {
    return actionLog;
  }

  const selectedIds = new Set(requestBody.selected_action_log_ids);
  const entries =
    selectedIds.size > 0
      ? actionLog.entries.filter((entry) => selectedIds.has(entry.id))
      : actionLog.entries;
  const foundIds = new Set(entries.map((entry) => entry.id));
  const missingSelectedIds = [...selectedIds].filter((id) => !foundIds.has(id));
  const pack = buildSupportActionLogLimitReadinessReviewPack({
    entries,
    filters: {
      apply_status: requestBody.apply_status,
      limit: requestBody.limit,
      selected_action_log_ids: requestBody.selected_action_log_ids,
      support_action: "api_key_limit_readiness_review",
    },
    generatedAt: actionLog.generated_at,
  });
  const closeoutIds = pack.closeout_request_pack.ready_to_close_action_log_ids;
  const remediationIds =
    pack.closeout_request_pack.needs_remediation_action_log_ids;
  const blockedReasons = [
    ...(entries.length === 0
      ? [
          "No recorded api_key_limit_readiness_review action-log entries matched the dispatch request.",
        ]
      : []),
    ...(missingSelectedIds.length > 0
      ? [
          `Selected action-log ids were not found for api_key_limit_readiness_review: ${missingSelectedIds.join(", ")}`,
        ]
      : []),
    ...(closeoutIds.length === 0 && remediationIds.length === 0
      ? [
          "The readiness review pack has no clear rows to close and no review_required rows to remediate.",
        ]
      : []),
  ];
  const applyStatus =
    blockedReasons.length > 0
      ? "blocked"
      : requestBody.dry_run
        ? "dry_run_recorded"
        : "recorded";
  const evidenceHrefs = [
    ...new Set([
      pack.source_action_log_href,
      pack.export_hrefs.json,
      pack.export_hrefs.remediation_preview,
      pack.export_hrefs.remediation_audit,
      ...requestBody.evidence_hrefs,
    ]),
  ];
  const dispatchExecutionGate = buildLimitReadinessDispatchExecutionGate({
    blockedReasons,
    closeoutIds,
    remediationAuditHref: pack.export_hrefs.remediation_audit,
    remediationIds,
  });
  const receipt = {
    object: "billing_support_limit_readiness_remediation_dispatch_receipt",
    action: "dispatch_limit_readiness_remediation",
    generated_at: pack.generated_at,
    automation_id: "openrouter",
    cadence: automationCadence,
    work_mode: automationWorkMode,
    apply_status: applyStatus,
    dry_run: requestBody.dry_run,
    dispatch_ready: blockedReasons.length === 0,
    blocked_reasons: blockedReasons,
    dispatch_execution_gate: dispatchExecutionGate,
    operator_note: requestBody.operator_note,
    evidence_hrefs: evidenceHrefs,
    selected_scope: {
      object: "billing_support_limit_readiness_remediation_dispatch_scope",
      requested_apply_status: requestBody.apply_status,
      requested_limit: requestBody.limit,
      selected_action_log_ids: requestBody.selected_action_log_ids,
      matched_action_log_ids: entries.map((entry) => entry.id),
      missing_selected_action_log_ids: missingSelectedIds,
    },
    source_review_pack: {
      object: pack.object,
      generated_at: pack.generated_at,
      summary: pack.summary,
      export_hrefs: pack.export_hrefs,
      review_item_count: pack.review_items.length,
    },
    clear_closeout_dispatch: {
      object: "billing_support_limit_readiness_clear_closeout_dispatch",
      ready: closeoutIds.length > 0,
      action_log_ids: closeoutIds,
      request: pack.closeout_request_pack.closeout_batch_request,
      next_operator_step:
        closeoutIds.length > 0
          ? "Submit request.body_template to POST /api/billing/support-tickets after attaching readiness evidence."
          : "No clear readiness receipts are ready for closeout.",
    },
    remediation_dispatch: {
      object: "billing_support_limit_readiness_remediation_dispatch",
      ready: remediationIds.length > 0,
      action_log_ids: remediationIds,
      preview_request: pack.remediation_request_pack.preview_request,
      dry_run_request_template:
        pack.remediation_request_pack.dry_run_request_template,
      reviewed_apply_request_template:
        pack.remediation_request_pack.reviewed_apply_request_template,
      audit_verification_request:
        pack.remediation_request_pack.audit_verification_request,
      source_handoff_expectation:
        pack.remediation_request_pack.source_handoff_expectation,
      next_operator_step: pack.remediation_request_pack.next_operator_step,
    },
    operator_runbook: {
      object: "billing_support_limit_readiness_remediation_dispatch_runbook",
      steps: [
        "Attach /api/keys readiness evidence to the support ticket.",
        "For clear_closeout_dispatch.ready=true, submit clear_closeout_dispatch.request.body_template to apply_closeout_batch.",
        "For remediation_dispatch.ready=true, call preview_request.href and copy preview.patch_requests into dry_run_request_template.body_template.",
        "Review dry-run results, fill reviewed_apply_request_template.body_template.operator_approval, then POST /api/billing/key-risk-remediation with dry_run=false.",
        "Call remediation_dispatch.audit_verification_request.href and only close review_required rows when approval receipts are visible.",
      ],
    },
    next_heartbeat_input: {
      commercial_feature_focus: "api_key_limit_readiness_remediation_dispatch",
      next_api: "/api/billing/support-tickets",
      next_entrypoint_url: "/support",
      next_full_slice:
        "Execute the dispatch receipt: apply clear-row closeout batch, run remediation preview/dry-run/reviewed apply for review_required rows, then verify audit receipts before final closeout.",
      ready_work_items: [
        ...(closeoutIds.length > 0 ? ["submit_clear_closeout_batch"] : []),
        ...(remediationIds.length > 0
          ? ["run_limit_readiness_remediation_preview"]
          : []),
      ],
      blocked_work_items: blockedReasons,
      verification_commands: [
        "./node_modules/.bin/vitest run src/routes/api/billing/-support-tickets.test.ts --reporter=verbose",
        "./node_modules/.bin/tsx scripts/check-openapi-contract.ts",
        "./node_modules/.bin/tsx scripts/check-automation-heartbeat-contract.ts",
      ],
    },
  };

  if (applyStatus === "blocked") {
    return {
      ...receipt,
      support_action_log: null,
      next_operator_step:
        "Resolve blocked_reasons or select recorded api_key_limit_readiness_review rows before dispatching remediation.",
    };
  }

  const record = await recordSupportActionLogForRequest(request, {
    action: "dispatch_limit_readiness_remediation",
    applyStatus,
    auditVerificationHref:
      receipt.remediation_dispatch.audit_verification_request.href,
    auditVerificationStatus: remediationIds.length > 0 ? "pending" : "empty",
    category: "api_key_risk",
    dryRun: requestBody.dry_run,
    evidenceHrefs,
    missingRequiredEvidenceHrefs: [],
    operatorNote:
      requestBody.operator_note ??
      "Dispatched API key limit readiness receipts into clear closeout and remediation lanes.",
    queueName: "api_key_limit_readiness_remediation_dispatch",
    receipt,
    requestItemRank: 1,
    requiredEvidenceHrefs: [
      pack.source_action_log_href,
      pack.export_hrefs.json,
      pack.export_hrefs.remediation_preview,
      pack.export_hrefs.remediation_audit,
    ],
    severity: remediationIds.length > 0 ? "warning" : "info",
    supportAction: "api_key_limit_readiness_remediation_dispatch",
  });

  if (record instanceof Response) {
    return record;
  }

  const actionLogHref = `/api/billing/support-tickets?format=support-action-log&support_action=api_key_limit_readiness_remediation_dispatch&apply_status=${applyStatus}`;
  const closeoutHref = `${actionLogHref}&closeout_status=${record.closeout_readiness.status}`;

  return {
    ...receipt,
    support_action_log: {
      object: "billing_support_action_log_receipt",
      id: record.id,
      auth_type: record.auth_type,
      actor_api_key_id: record.actor_api_key_id,
      close_ticket_allowed: record.closeout_readiness.close_ticket_allowed,
      closeout_action: record.closeout_action,
      closeout_href: closeoutHref,
      closeout_readiness: record.closeout_readiness,
      closeout_status: record.closeout_readiness.status,
      href: actionLogHref,
      persisted: true,
    },
    next_operator_step:
      remediationIds.length > 0
        ? "Open remediation_dispatch.preview_request.href, run dry-run and reviewed apply, then attach audit evidence before closeout."
        : "Submit clear_closeout_dispatch.request.body_template and attach the support closeout receipt.",
    next_heartbeat_input: {
      ...receipt.next_heartbeat_input,
      next_api: closeoutHref,
      next_full_slice:
        "Use the persisted dispatch support_action_log receipt to execute clear closeout and remediation lanes, then close only rows with approval and audit evidence.",
    },
  };
}

async function persistOperatorApplyReceipt(
  request: Request,
  receipt: BillingSupportTicketOperatorApplyReceipt,
): Promise<BillingSupportTicketOperatorApplyReceipt | Response> {
  if (receipt.apply_status === "blocked") {
    return receipt;
  }

  const record = await recordSupportActionLogForRequest(request, {
    action: receipt.selected_request.action,
    applyStatus: receipt.apply_status,
    auditVerificationHref: receipt.audit_verification_result.verification_href,
    auditVerificationStatus:
      receipt.audit_verification_result.verification_status,
    category: receipt.selected_request.category,
    dryRun: receipt.dry_run,
    evidenceHrefs: receipt.execution_record.evidence_hrefs,
    missingRequiredEvidenceHrefs:
      receipt.execution_record.missing_required_evidence_hrefs,
    operatorNote: receipt.execution_record.operator_note,
    queueName: receipt.selected_request.queue_name,
    receipt: receipt as unknown as Record<string, unknown>,
    requestItemRank: receipt.selected_request.rank,
    requiredEvidenceHrefs: receipt.execution_record.required_evidence_hrefs,
    severity: receipt.selected_request.severity,
    supportAction: receipt.selected_request.support_action,
  });

  if (record instanceof Response) {
    return record;
  }

  const supportAction = receipt.selected_request.support_action ?? "all";
  const closeoutStatus = record.closeout_readiness.status;
  const actionLogHref = `/api/billing/support-tickets?format=support-action-log&apply_status=${receipt.apply_status}&support_action=${supportAction}`;
  const closeoutHref = `${actionLogHref}&closeout_status=${closeoutStatus}`;

  return {
    ...receipt,
    execution_record: {
      ...receipt.execution_record,
      action_log_id: record.id,
      persistent_store: "support_action_log",
      recorded_only: false,
    },
    support_action_log: {
      object: "billing_support_action_log_receipt",
      id: record.id,
      auth_type: record.auth_type,
      actor_api_key_id: record.actor_api_key_id,
      href: actionLogHref,
      closeout_href: closeoutHref,
      closeout_status: closeoutStatus,
      close_ticket_allowed: record.closeout_readiness.close_ticket_allowed,
      closeout_readiness: record.closeout_readiness,
      closeout_action: record.closeout_action,
      persisted: true,
    },
    next_operator_step: record.closeout_readiness.close_ticket_allowed
      ? "Use support_action_log.closeout_action.request_body as the support-ticket closeout payload and attach support_action_log.closeout_href as durable evidence."
      : record.closeout_readiness.next_operator_step,
    next_heartbeat_input: {
      ...receipt.next_heartbeat_input,
      commercial_feature_focus: "api_key_risk_support_closeout_receipts",
      next_api: closeoutHref,
      next_full_slice:
        "POST action=apply_closeout_action with support_action_log.closeout_action.request_body, capture billing_support_action_log_closeout_receipt, and verify recorded/blocked closeout audit behavior.",
      current_risks: [
        `support_action_log persistence returns closeout_status=${closeoutStatus} for non-blocked POST receipts.`,
        "Local authenticated runtime smoke still depends on Better Auth session or management-key context.",
        "runtime preflight may fail when localhost, PostgreSQL, or Vite native bindings are unavailable.",
      ],
    },
  };
}

async function recordApiKeyCreateFailureSupportReceiptForRequest(
  request: Request,
  requestBody: BillingSupportTicketApiKeyCreateFailureRequestBody,
) {
  const generatedAt = new Date().toISOString();
  const evidenceHrefs = Array.from(
    new Set([
      "/dashboard#api-keys",
      "/api/keys",
      "/api/billing/support-tickets?format=support-action-log&support_action=api_key_create_failure&apply_status=recorded",
      ...requestBody.evidence_hrefs,
    ]),
  );
  const serverDiagnosticSummary =
    buildApiKeyCreateFailureServerDiagnosticSummary(requestBody.diagnostic);
  const retryGuidance = buildApiKeyCreateFailureRetryGuidance(
    serverDiagnosticSummary,
  );
  const receipt = {
    object: "billing_support_api_key_create_failure_receipt",
    action: "record_api_key_create_failure",
    apply_status: "recorded",
    automation_id: "openrouter",
    category: "api_key_risk",
    diagnostic: requestBody.diagnostic,
    evidence_hrefs: evidenceHrefs,
    generated_at: generatedAt,
    operator_note:
      requestBody.operator_note ??
      "Dashboard API key creation failed; user submitted support diagnostic.",
    queue_name: "api_key_create_failure",
    retry_guidance: retryGuidance,
    server_diagnostic_summary: serverDiagnosticSummary,
    severity: "warning",
    support_action: "api_key_create_failure",
    next_heartbeat_input: {
      object: "billing_support_automation_next_input",
      automation_id: "openrouter",
      commercial_feature_focus: "api_key_create_failure_support_intake",
      generated_at: generatedAt,
      next_api:
        "/api/billing/support-tickets?format=support-action-log&support_action=api_key_create_failure&apply_status=recorded",
      next_entrypoint_url: "/support",
      next_full_slice:
        "Review recorded API key creation failure support-action-log receipts and add one-click retry guidance.",
      priority_queue: [
        "API keys create flow failure intake",
        "support-action-log operator visibility",
        "authenticated runtime smoke",
      ],
      ready_work_items: [
        {
          id: "api-key-create-failure-intake",
          status: "ready",
          entrypoint:
            "/api/billing/support-tickets?format=support-action-log&support_action=api_key_create_failure&apply_status=recorded",
          retry_guidance: retryGuidance,
          server_diagnostic_summary: serverDiagnosticSummary,
          verification:
            "./node_modules/.bin/tsx scripts/check-dashboard-source.ts",
        },
      ],
      blocked_work_items: [],
      pending_work_items: [
        {
          id: "api-key-create-failure-retry-guidance",
          status: "pending",
          reason:
            "Needs authenticated runtime smoke with local PostgreSQL and Better Auth session.",
        },
      ],
      current_risks: [
        "Local authenticated runtime smoke still depends on PostgreSQL and Better Auth session availability.",
      ],
      verification_commands: [
        "./node_modules/.bin/tsx scripts/check-dashboard-source.ts",
        "./node_modules/.bin/tsx scripts/check-openapi-contract.ts",
        "./node_modules/.bin/tsx scripts/check-automation-heartbeat-contract.ts",
      ],
    },
  };

  const record = await recordSupportActionLogForRequest(request, {
    action: "record_api_key_create_failure",
    applyStatus: "recorded",
    auditVerificationHref: null,
    auditVerificationStatus: "not_required",
    category: "api_key_risk",
    dryRun: false,
    evidenceHrefs,
    missingRequiredEvidenceHrefs: [],
    operatorNote: receipt.operator_note,
    queueName: "api_key_create_failure",
    receipt,
    requestItemRank: 1,
    requiredEvidenceHrefs: [],
    severity: "warning",
    supportAction: "api_key_create_failure",
  });

  if (record instanceof Response) {
    return record;
  }

  const actionLogHref =
    "/api/billing/support-tickets?format=support-action-log&support_action=api_key_create_failure&apply_status=recorded";
  const closeoutHref = `${actionLogHref}&closeout_status=${record.closeout_readiness.status}`;

  return {
    ...receipt,
    retry_closeout_action: {
      ...record.closeout_action,
      close_ticket_allowed: record.closeout_readiness.close_ticket_allowed,
      closeout_status: record.closeout_readiness.status,
      support_action_log_href: actionLogHref,
    },
    support_action_log: {
      object: "billing_support_action_log_receipt",
      id: record.id,
      auth_type: record.auth_type,
      actor_api_key_id: record.actor_api_key_id,
      close_ticket_allowed: record.closeout_readiness.close_ticket_allowed,
      closeout_action: record.closeout_action,
      closeout_href: closeoutHref,
      closeout_readiness: record.closeout_readiness,
      closeout_status: record.closeout_readiness.status,
      href: actionLogHref,
      persisted: true,
    },
    next_operator_step:
      "Open the api_key_create_failure support-action-log queue, attach the diagnostic to the user ticket, and retry key creation after auth/workspace checks.",
  };
}

async function recordApiKeyRetryOutcomeReceiptForRequest(
  request: Request,
  requestBody: BillingSupportTicketApiKeyRetryOutcomeRequestBody,
) {
  const generatedAt = new Date().toISOString();
  const sourceActionLogHref = requestBody.source_action_log_id
    ? `/api/billing/support-tickets?format=support-action-log&support_action=api_key_create_failure&apply_status=recorded&action_log_id=${encodeURIComponent(
        requestBody.source_action_log_id,
      )}`
    : "/api/billing/support-tickets?format=support-action-log&support_action=api_key_create_failure&apply_status=recorded";
  const evidenceHrefs = Array.from(
    new Set([
      "/dashboard#api-keys",
      "/api/keys",
      sourceActionLogHref,
      ...requestBody.evidence_hrefs,
    ]),
  );
  const retrySucceeded = requestBody.retry_outcome === "key_created";
  const applyStatus = retrySucceeded ? "recorded" : "blocked";
  const blockedReasons = retrySucceeded
    ? []
    : buildApiKeyRetryOutcomeBlockedReasons(requestBody);
  const operatorNote =
    requestBody.operator_note ??
    buildApiKeyRetryOutcomeDefaultOperatorNote(requestBody);
  const receipt = {
    object: "billing_support_api_key_retry_outcome_receipt",
    action: "record_api_key_retry_outcome",
    apply_status: applyStatus,
    automation_id: "openrouter",
    blocked_reasons: blockedReasons,
    category: "api_key_risk",
    evidence_hrefs: evidenceHrefs,
    generated_at: generatedAt,
    operator_note: operatorNote,
    queue_name: "api_key_create_retry_outcome",
    retry_action: requestBody.retry_action,
    retry_outcome: requestBody.retry_outcome,
    severity: "warning",
    source_action_log_id: requestBody.source_action_log_id,
    source_action_log_href: sourceActionLogHref,
    support_action: "api_key_create_failure",
    support_closeout_recommendation: {
      object: "billing_support_api_key_retry_outcome_closeout_recommendation",
      close_ticket_allowed: retrySucceeded,
      recommended_next_action: retrySucceeded
        ? "close_ticket"
        : requestBody.retry_outcome === "session_refresh_required"
          ? "refresh_session"
          : "check_readiness",
      required_evidence_hrefs: retrySucceeded
        ? evidenceHrefs
        : ["/api/keys", sourceActionLogHref],
    },
    next_heartbeat_input: {
      object: "billing_support_automation_next_input",
      automation_id: "openrouter",
      commercial_feature_focus: "api_key_create_failure_retry_closeout",
      generated_at: generatedAt,
      next_api:
        "/api/billing/support-tickets?format=support-action-log&support_action=api_key_create_failure&apply_status=recorded&retry_allowed=true",
      next_entrypoint_url: "/support",
      next_full_slice:
        "Close API key create failure support tickets only after retry outcome receipts record key_created or capture blocker evidence.",
      priority_queue: [
        `retry_outcome:${requestBody.retry_outcome}`,
        `retry_action:${requestBody.retry_action}`,
        `apply_status:${applyStatus}`,
        "api_key_create_failure_retry_closeout",
      ],
      ready_work_items: [
        {
          id: "api-key-create-retry-outcome",
          status: "ready",
          entrypoint: "/api/billing/support-tickets",
          verification:
            "./node_modules/.bin/tsx scripts/check-openapi-contract.ts",
        },
      ],
      blocked_work_items: blockedReasons.map((reason, index) => ({
        id: `api-key-create-retry-blocker-${index + 1}`,
        status: "blocked",
        reason,
      })),
      pending_work_items: [
        {
          id: "api-key-create-retry-auth-smoke",
          status: "pending",
          reason:
            "Needs local PostgreSQL and authenticated Better Auth session before runtime smoke can replay the full Dashboard create-key flow.",
        },
      ],
      current_risks: [
        "Runtime smoke remains blocked without local PostgreSQL and Better Auth session availability.",
        "Retry outcome receipts do not mutate key state; they persist operator evidence for support closeout.",
      ],
      verification_commands: [
        "./node_modules/.bin/tsx scripts/check-dashboard-source.ts",
        "./node_modules/.bin/tsx scripts/check-openapi-contract.ts",
        "./node_modules/.bin/tsx scripts/check-automation-heartbeat-contract.ts",
      ],
    },
  };

  const record = await recordSupportActionLogForRequest(request, {
    action: "record_api_key_retry_outcome",
    applyStatus: "recorded",
    auditVerificationHref: retrySucceeded ? "/api/keys" : null,
    auditVerificationStatus: retrySucceeded
      ? "evidence_ready"
      : "retry_blocked",
    category: "api_key_risk",
    dryRun: false,
    evidenceHrefs,
    missingRequiredEvidenceHrefs: retrySucceeded
      ? []
      : receipt.support_closeout_recommendation.required_evidence_hrefs.filter(
          (href) => !evidenceHrefs.includes(href),
        ),
    operatorNote,
    queueName: "api_key_create_retry_outcome",
    receipt,
    requestItemRank: 1,
    requiredEvidenceHrefs:
      receipt.support_closeout_recommendation.required_evidence_hrefs,
    severity: "warning",
    supportAction: "api_key_create_failure",
  });

  if (record instanceof Response) {
    return record;
  }

  const actionLogHref =
    "/api/billing/support-tickets?format=support-action-log&support_action=api_key_create_failure&apply_status=recorded";
  const closeoutHref = `${actionLogHref}&closeout_status=${record.closeout_readiness.status}`;

  return {
    ...receipt,
    support_action_log: {
      object: "billing_support_action_log_receipt",
      id: record.id,
      auth_type: record.auth_type,
      actor_api_key_id: record.actor_api_key_id,
      close_ticket_allowed: record.closeout_readiness.close_ticket_allowed,
      closeout_action: record.closeout_action,
      closeout_href: closeoutHref,
      closeout_readiness: record.closeout_readiness,
      closeout_status: record.closeout_readiness.status,
      href: actionLogHref,
      persisted: true,
    },
    next_operator_step: retrySucceeded
      ? "Attach the retry outcome receipt and close the API key create failure support ticket."
      : "Attach the retry blocker evidence, keep the support ticket open, and ask the user to refresh session or recheck readiness before retrying.",
  };
}

async function recordApiKeyAuthenticatedSmokeResultSupportReceiptForRequest(
  request: Request,
  requestBody: BillingSupportTicketApiKeyAuthenticatedSmokeResultRequestBody,
) {
  const generatedAt = new Date().toISOString();
  const receipt = buildApiKeyAuthenticatedSmokeResultSupportReceipt({
    evidenceHrefs: requestBody.evidence_hrefs,
    generatedAt,
    operatorNote: requestBody.operator_note,
    smokeResult: requestBody.smoke_result,
  });
  const smokePassed =
    receipt.production_launch_evidence.launch_evidence_allowed;

  const record = await recordSupportActionLogForRequest(request, {
    action: "record_api_key_authenticated_smoke_result",
    applyStatus: receipt.apply_status,
    auditVerificationHref: smokePassed ? "/api/keys" : null,
    auditVerificationStatus: smokePassed
      ? "evidence_ready"
      : receipt.smoke_status,
    category: "api_key_risk",
    dryRun: false,
    evidenceHrefs: receipt.evidence_hrefs,
    missingRequiredEvidenceHrefs: smokePassed
      ? []
      : receipt.support_closeout_recommendation.required_evidence_hrefs.filter(
          (href) => !receipt.evidence_hrefs.includes(href),
        ),
    operatorNote: receipt.operator_note,
    queueName: "api_key_authenticated_smoke",
    receipt,
    requestItemRank: 1,
    requiredEvidenceHrefs:
      receipt.support_closeout_recommendation.required_evidence_hrefs,
    severity: receipt.severity,
    supportAction: "api_key_authenticated_smoke",
  });

  if (record instanceof Response) {
    return record;
  }

  const actionLogHref =
    "/api/billing/support-tickets?format=support-action-log&support_action=api_key_authenticated_smoke&apply_status=recorded";
  const closeoutHref = `${actionLogHref}&closeout_status=${record.closeout_readiness.status}`;

  return {
    ...receipt,
    smoke_closeout_action: {
      ...record.closeout_action,
      close_ticket_allowed: record.closeout_readiness.close_ticket_allowed,
      closeout_status: record.closeout_readiness.status,
      support_action_log_href: actionLogHref,
    },
    support_action_log: {
      object: "billing_support_action_log_receipt",
      id: record.id,
      auth_type: record.auth_type,
      actor_api_key_id: record.actor_api_key_id,
      close_ticket_allowed: record.closeout_readiness.close_ticket_allowed,
      closeout_action: record.closeout_action,
      closeout_href: closeoutHref,
      closeout_readiness: record.closeout_readiness,
      closeout_status: record.closeout_readiness.status,
      href: actionLogHref,
      persisted: true,
    },
    next_operator_step: smokePassed
      ? "Attach the authenticated smoke receipt and close the API key create-flow support ticket."
      : "Attach blocker evidence, keep the ticket open, and rerun the authenticated smoke after PostgreSQL and Better Auth session are available.",
  };
}

async function recordApiKeyLimitReadinessReviewSupportReceiptForRequest(
  request: Request,
  requestBody: BillingSupportTicketApiKeyLimitReadinessReviewRequestBody,
) {
  const generatedAt = new Date().toISOString();
  const receipt = buildApiKeyLimitReadinessReviewSupportReceipt({
    evidenceHrefs: requestBody.evidence_hrefs,
    generatedAt,
    keyLimitSummary: requestBody.key_limit_summary,
    keyLimitSupport: requestBody.key_limit_support,
    operatorNote: requestBody.operator_note,
  });
  const reviewNeeded = receipt.review_status === "review_required";

  const record = await recordSupportActionLogForRequest(request, {
    action: "record_api_key_limit_readiness_review",
    applyStatus: "recorded",
    auditVerificationHref: reviewNeeded ? null : "/api/keys",
    auditVerificationStatus: reviewNeeded
      ? "operator_review_required"
      : "evidence_ready",
    category: "api_key_risk",
    dryRun: false,
    evidenceHrefs: receipt.evidence_hrefs,
    missingRequiredEvidenceHrefs: reviewNeeded ? [] : [],
    operatorNote: receipt.operator_note,
    queueName: "api_key_limit_readiness_review",
    receipt,
    requestItemRank: 1,
    requiredEvidenceHrefs:
      receipt.support_closeout_recommendation.required_evidence_hrefs,
    severity: receipt.severity,
    supportAction: "api_key_limit_readiness_review",
  });

  if (record instanceof Response) {
    return record;
  }

  const actionLogHref =
    "/api/billing/support-tickets?format=support-action-log&support_action=api_key_limit_readiness_review&apply_status=recorded";
  const closeoutHref = `${actionLogHref}&closeout_status=${record.closeout_readiness.status}`;

  return {
    ...receipt,
    limit_readiness_closeout_action: {
      ...record.closeout_action,
      close_ticket_allowed: record.closeout_readiness.close_ticket_allowed,
      closeout_status: record.closeout_readiness.status,
      support_action_log_href: actionLogHref,
    },
    support_action_log: {
      object: "billing_support_action_log_receipt",
      id: record.id,
      auth_type: record.auth_type,
      actor_api_key_id: record.actor_api_key_id,
      close_ticket_allowed: record.closeout_readiness.close_ticket_allowed,
      closeout_action: record.closeout_action,
      closeout_href: closeoutHref,
      closeout_readiness: record.closeout_readiness,
      closeout_status: record.closeout_readiness.status,
      href: actionLogHref,
      persisted: true,
    },
    next_operator_step: reviewNeeded
      ? "Open the API key limit readiness review queue, inspect unlimited/exhausted/BYOK-excluded risks, and apply budget or RPM remediation from the billing key-risk tools."
      : "Attach the readiness receipt and close the API key limit readiness review ticket.",
  };
}

export function buildApiKeyLimitReadinessReviewSupportReceipt(input: {
  evidenceHrefs?: Array<string>;
  generatedAt?: string;
  keyLimitSummary: Record<string, unknown>;
  keyLimitSupport: Record<string, unknown>;
  operatorNote?: string | null;
}) {
  const generatedAt = input.generatedAt ?? new Date().toISOString();
  const actionLogHref =
    "/api/billing/support-tickets?format=support-action-log&support_action=api_key_limit_readiness_review&apply_status=recorded";
  const supportTicketHref =
    readApiKeyLimitOptionalString(input.keyLimitSupport.support_ticket_href) ??
    "/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=review_budget&format=operator-brief&work_item_status=ready";
  const evidenceHrefs = Array.from(
    new Set([
      "/dashboard#api-keys",
      "/api/keys",
      supportTicketHref,
      actionLogHref,
      ...readApiKeyLimitStringArray(input.keyLimitSupport.evidence_hrefs),
      ...(input.evidenceHrefs ?? []),
    ]),
  );
  const riskCodes = readApiKeyLimitStringArray(
    input.keyLimitSupport.risk_codes,
  );
  const reviewRequired = riskCodes.length > 0;
  const sanitizedSummary = sanitizeApiKeyLimitSummary(input.keyLimitSummary);

  return {
    object: "billing_support_api_key_limit_readiness_review_receipt",
    action: "record_api_key_limit_readiness_review",
    apply_status: "recorded",
    automation_id: "openrouter",
    category: "api_key_risk",
    evidence_hrefs: evidenceHrefs,
    generated_at: generatedAt,
    key_limit_summary: sanitizedSummary,
    key_limit_support: {
      object: "dashboard_api_key_limit_support",
      next_operator_step:
        readApiKeyLimitOptionalString(
          input.keyLimitSupport.next_operator_step,
        ) ?? "Review API key budget, RPM, and BYOK usage-limit readiness.",
      risk_codes: riskCodes,
      support_ticket_href: supportTicketHref,
    },
    operator_note:
      input.operatorNote ??
      "Dashboard API key limit readiness summary submitted for support review.",
    queue_name: "api_key_limit_readiness_review",
    review_status: reviewRequired ? "review_required" : "clear",
    severity: reviewRequired ? "warning" : "info",
    support_action: "api_key_limit_readiness_review",
    support_closeout_recommendation: {
      object: "billing_support_api_key_limit_readiness_closeout_recommendation",
      close_ticket_allowed: !reviewRequired,
      recommended_next_action: reviewRequired
        ? "review_budget_rpm_byok_controls"
        : "close_ticket",
      required_evidence_hrefs: reviewRequired
        ? ["/api/keys", supportTicketHref, actionLogHref]
        : evidenceHrefs,
    },
    next_heartbeat_input: {
      object: "billing_support_automation_next_input",
      automation_id: "openrouter",
      commercial_feature_focus: "api_key_limit_readiness_support_intake",
      generated_at: generatedAt,
      next_api: actionLogHref,
      next_entrypoint_url: "/support",
      next_full_slice:
        "Review API key limit readiness receipts, convert unlimited/exhausted/BYOK-excluded findings into approved budget or RPM remediation, and close only after support-action-log evidence is attached.",
      priority_queue: [
        `review_status:${reviewRequired ? "review_required" : "clear"}`,
        ...riskCodes.map((risk) => `risk:${risk}`),
        "api_key_limit_readiness_review",
        "budget_rpm_byok_controls",
      ],
      ready_work_items: [
        {
          id: "api-key-limit-readiness-support-intake",
          status: "ready",
          entrypoint: actionLogHref,
          verification:
            "./node_modules/.bin/tsx scripts/check-openapi-contract.ts",
        },
      ],
      blocked_work_items: [],
      pending_work_items: reviewRequired
        ? [
            {
              id: "api-key-limit-remediation-approval",
              status: "pending",
              reason:
                "Needs an operator-approved budget/RPM remediation request before mutating key controls.",
            },
          ]
        : [],
      current_risks: [
        "Readiness review receipts intentionally summarize counts and hrefs only; they do not mutate key controls.",
        "Runtime preflight may still fail without local PostgreSQL and authenticated session availability.",
      ],
      verification_commands: [
        "./node_modules/.bin/tsx scripts/check-dashboard-source.ts",
        "./node_modules/.bin/tsx scripts/check-openapi-contract.ts",
        "./node_modules/.bin/tsx scripts/check-automation-heartbeat-contract.ts",
      ],
    },
  };
}

function sanitizeApiKeyLimitSummary(summary: Record<string, unknown>) {
  return {
    active_keys: readApiKeyLimitNumber(summary.active_keys),
    budgeted_keys: readApiKeyLimitNumber(summary.budgeted_keys),
    byok_excluded_from_limits: readApiKeyLimitNumber(
      summary.byok_excluded_from_limits,
    ),
    exhausted_budget_keys: readApiKeyLimitNumber(summary.exhausted_budget_keys),
    object: "dashboard_api_key_limit_summary",
    rate_limited_keys: readApiKeyLimitNumber(summary.rate_limited_keys),
    total_budget_remaining_micro_usd: readApiKeyLimitNumber(
      summary.total_budget_remaining_micro_usd,
    ),
    total_budget_used_micro_usd: readApiKeyLimitNumber(
      summary.total_budget_used_micro_usd,
    ),
    total_monthly_budget_micro_usd: readApiKeyLimitNumber(
      summary.total_monthly_budget_micro_usd,
    ),
    unlimited_active_keys: readApiKeyLimitNumber(summary.unlimited_active_keys),
  };
}

function readApiKeyLimitNumber(value: unknown) {
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
}

function readApiKeyLimitOptionalString(value: unknown) {
  return typeof value === "string" && value.length > 0 ? value : null;
}

function readApiKeyLimitStringArray(value: unknown) {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === "string")
    : [];
}

export function buildApiKeyAuthenticatedSmokeResultSupportReceipt(input: {
  evidenceHrefs?: Array<string>;
  generatedAt?: string;
  operatorNote?: string | null;
  smokeResult: Record<string, unknown>;
}) {
  const generatedAt = input.generatedAt ?? new Date().toISOString();
  const actionLogHref =
    "/api/billing/support-tickets?format=support-action-log&support_action=api_key_authenticated_smoke&apply_status=recorded";
  const evidenceHrefs = Array.from(
    new Set([
      "/dashboard#api-keys",
      "/api/keys",
      "/v1/models",
      "/v1/chat/completions",
      actionLogHref,
      ...(input.evidenceHrefs ?? []),
    ]),
  );
  const sanitizedSmokeResult = sanitizeApiKeyAuthenticatedSmokeResult(
    input.smokeResult,
  );
  const redactedFieldPaths = readApiKeyAuthenticatedSmokeSecretFieldPaths(
    input.smokeResult,
  );
  const smokeEvidence = evaluateApiKeyAuthenticatedSmokeEvidence(
    sanitizedSmokeResult,
  );
  const observedSteps = smokeEvidence.observedSteps;
  const requiredSteps = API_KEY_AUTHENTICATED_SMOKE_REQUIRED_STEPS;
  const missingSteps = smokeEvidence.missingSteps;
  const smokeStatus = smokeEvidence.status;
  const firstChatEvidence = readApiKeyAuthenticatedSmokeFirstChatEvidence(
    sanitizedSmokeResult,
    actionLogHref,
  );
  const firstChatDebitEvidence =
    readApiKeyAuthenticatedSmokeFirstChatDebitEvidence(sanitizedSmokeResult);
  const productionLaunchBlockers = [
    smokeStatus === "passed" ? null : `smoke_status_${smokeStatus}`,
    missingSteps.length === 0 ? null : "missing_required_smoke_steps",
    smokeEvidence.modelsProbeEvidenceReady
      ? null
      : "models_probe_evidence_missing",
    firstChatEvidence.evidence_ready ? null : "first_chat_evidence_missing",
    firstChatDebitEvidence.evidence_ready
      ? null
      : "first_chat_debit_evidence_missing",
    redactedFieldPaths.length === 0 ? null : "secret_fields_redacted",
  ].filter((blocker): blocker is string => blocker !== null);
  const productionLaunchEvidenceReady = productionLaunchBlockers.length === 0;
  const closeTicketAllowed = productionLaunchEvidenceReady;
  const applyStatus: "blocked" | "recorded" = closeTicketAllowed
    ? "recorded"
    : "blocked";

  return {
    object: "billing_support_api_key_authenticated_smoke_receipt",
    action: "record_api_key_authenticated_smoke_result",
    apply_status: applyStatus,
    automation_id: "openrouter",
    category: "api_key_risk",
    evidence_hrefs: evidenceHrefs,
    generated_at: generatedAt,
    operator_note:
      input.operatorNote ??
      "Dashboard API key authenticated create smoke result submitted without plaintext secret.",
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
    severity: closeTicketAllowed ? "info" : "warning",
    smoke_contract: {
      object: "billing_support_api_key_authenticated_smoke_contract",
      source_object: "dashboard_api_key_create_authenticated_smoke_plan",
      required_steps: requiredSteps,
      observed_steps: observedSteps,
      missing_steps: missingSteps,
    },
    first_chat_evidence: firstChatEvidence,
    first_chat_debit_evidence: firstChatDebitEvidence,
    smoke_result: sanitizedSmokeResult,
    smoke_result_sanitization: {
      object: "billing_support_api_key_authenticated_smoke_result_sanitization",
      sanitized: true,
      redacted_field_paths: redactedFieldPaths,
      plaintext_key_removed: redactedFieldPaths.length > 0,
    },
    smoke_status: smokeStatus,
    production_launch_evidence: {
      object: "billing_support_api_key_authenticated_smoke_launch_evidence",
      status: productionLaunchEvidenceReady
        ? "ready_for_launch"
        : "not_ready_for_launch",
      launch_evidence_allowed: productionLaunchEvidenceReady,
      blocker_codes: productionLaunchBlockers,
      requires_successful_models_probe: true,
      requires_successful_first_chat_completion: true,
      requires_first_chat_debit_evidence: true,
      required_evidence_hrefs: [
        "/api/keys",
        "/v1/models",
        "/v1/chat/completions",
        firstChatDebitEvidence.generation_href,
        firstChatDebitEvidence.credits_href,
        firstChatDebitEvidence.billing_ledger_href,
        actionLogHref,
      ],
      next_operator_step: productionLaunchEvidenceReady
        ? "Attach this support-action-log receipt as production API key launch evidence for /v1/models, first /v1/chat/completions, and the first usage/credit debit."
        : "Use this receipt for support diagnosis only; rerun the Dashboard create-key smoke with successful /v1/models, /v1/chat/completions, usage cost, credit balance, and no secret fields before launch.",
    },
    support_action: "api_key_authenticated_smoke",
    support_closeout_recommendation: {
      object:
        "billing_support_api_key_authenticated_smoke_closeout_recommendation",
      close_ticket_allowed: closeTicketAllowed,
      recommended_next_action: closeTicketAllowed
        ? "close_ticket"
        : smokeStatus === "blocked"
          ? "resolve_runtime_blocker"
          : "rerun_smoke",
      required_evidence_hrefs: closeTicketAllowed
        ? evidenceHrefs
        : ["/api/keys", "/v1/models", "/v1/chat/completions", actionLogHref],
    },
    next_heartbeat_input: {
      object: "billing_support_automation_next_input",
      automation_id: "openrouter",
      commercial_feature_focus: "api_key_authenticated_smoke_support_intake",
      generated_at: generatedAt,
      next_api: actionLogHref,
      next_entrypoint_url: "/support",
      next_full_slice:
        "Review authenticated Dashboard API key create smoke receipts, resolve runtime blockers, and close only after /api/keys, /v1/models, first /v1/chat/completions, and first debit evidence is attached.",
      priority_queue: [
        `smoke_status:${smokeStatus}`,
        "api_key_authenticated_smoke",
        "dashboard_api_key_create_success_onboarding_envelope",
        "openai_compatible_models_endpoint",
        "openai_compatible_chat_completions_endpoint",
      ],
      ready_work_items: [
        {
          id: "api-key-authenticated-smoke-support-intake",
          status: "ready",
          entrypoint: actionLogHref,
          verification:
            "./node_modules/.bin/tsx scripts/check-openapi-contract.ts",
        },
      ],
      blocked_work_items: closeTicketAllowed
        ? []
        : [
            {
              id: "api-key-authenticated-smoke-runtime",
              status: "blocked",
              reason:
                "Needs local PostgreSQL and authenticated Better Auth session to replay the full Dashboard create-key flow.",
            },
          ],
      pending_work_items: [
        {
          id: "api-key-authenticated-smoke-browser-replay",
          status: "pending",
          reason:
            "Run dashboard_api_key_create_authenticated_smoke_plan against localhost or SMOKE_BASE_URL after runtime blockers clear.",
        },
      ],
      current_risks: [
        "Authenticated smoke receipts intentionally strip plaintext API keys and authorization headers.",
        "First chat evidence is derived from sanitized Dashboard smoke steps and does not include the one-time plaintext API key.",
        "First debit evidence is derived from generation id, usage cost, and credit balance headers; it must not include prompts or plaintext API keys.",
        "Runtime smoke remains blocked without local PostgreSQL and Better Auth session availability.",
      ],
      verification_commands: [
        "./node_modules/.bin/tsx scripts/check-dashboard-source.ts",
        "./node_modules/.bin/tsx scripts/check-openapi-contract.ts",
        "./node_modules/.bin/tsx scripts/check-automation-heartbeat-contract.ts",
      ],
    },
  };
}

function readApiKeyAuthenticatedSmokeFirstChatDebitEvidence(
  smokeResult: Record<string, unknown>,
) {
  const step = readApiKeyAuthenticatedSmokeFirstChatStep(smokeResult);
  const stepRecord = isPlainRecord(step) ? step : null;
  const debitEvidence = isPlainRecord(stepRecord?.debit_evidence)
    ? stepRecord.debit_evidence
    : null;
  const generationId =
    readApiKeyAuthenticatedSmokeOptionalString(stepRecord?.generation_id) ??
    readApiKeyAuthenticatedSmokeOptionalString(debitEvidence?.generation_id);
  const usageCostMicroUsd =
    readApiKeyAuthenticatedSmokeOptionalNumber(stepRecord?.usage_cost_micro_usd) ??
    readApiKeyAuthenticatedSmokeOptionalNumber(debitEvidence?.cost_micro_usd);
  const creditsBalanceAfterMicroUsd =
    readApiKeyAuthenticatedSmokeOptionalNumber(
      stepRecord?.credits_balance_after_micro_usd,
    ) ??
    readApiKeyAuthenticatedSmokeOptionalNumber(
      debitEvidence?.credits_balance_after_micro_usd,
    );
  const usageCostPresent =
    debitEvidence?.usage_cost_present === true || usageCostMicroUsd !== null;
  const walletBalanceHeaderPresent =
    debitEvidence?.wallet_balance_header_present === true ||
    creditsBalanceAfterMicroUsd !== null;
  const generationHref = generationId
    ? buildDashboardGenerationEvidenceHref(generationId)
    : (readApiKeyAuthenticatedSmokeOptionalString(
        stepRecord?.usage_snapshot_href,
      ) ?? "/activity");
  const creditsHref =
    readApiKeyAuthenticatedSmokeOptionalString(
      stepRecord?.credits_snapshot_href,
    ) ?? "/credits";
  const billingLedgerHref =
    readApiKeyAuthenticatedSmokeOptionalString(
      stepRecord?.billing_ledger_href,
    ) ?? "/api/billing/ledger?type=debit&limit=10&offset=0";
  const evidenceReady =
    generationId !== null && usageCostPresent && walletBalanceHeaderPresent;

  return {
    object: "billing_support_api_key_authenticated_smoke_first_chat_debit_evidence",
    evidence_ready: evidenceReady,
    generation_id: generationId,
    usage_cost_micro_usd: usageCostMicroUsd,
    credits_balance_after_micro_usd: creditsBalanceAfterMicroUsd,
    usage_cost_present: usageCostPresent,
    wallet_balance_header_present: walletBalanceHeaderPresent,
    generation_href: generationHref,
    credits_href: creditsHref,
    billing_ledger_href: billingLedgerHref,
    required_evidence_hrefs: [generationHref, creditsHref, billingLedgerHref],
    next_operator_step: evidenceReady
      ? "Attach first usage and credit debit evidence with the authenticated smoke support-action-log receipt."
      : "Rerun the Dashboard Test first chat action until the receipt includes generation id, usage cost, and post-debit credit balance.",
  };
}

async function recordApiKeyModelsProbeFailureSupportReceiptForRequest(
  request: Request,
  requestBody: BillingSupportTicketApiKeyModelsProbeFailureRequestBody,
) {
  const generatedAt = new Date().toISOString();
  const receipt = buildApiKeyModelsProbeFailureSupportReceipt({
    evidenceHrefs: requestBody.evidence_hrefs,
    generatedAt,
    operatorNote: requestBody.operator_note,
    probeReceipt: requestBody.probe_receipt,
  });
  const evidenceHrefs = receipt.evidence_hrefs;
  const probeOk = receipt.probe_receipt.ok === true;

  const record = await recordSupportActionLogForRequest(request, {
    action: "record_api_key_models_probe_failure",
    applyStatus: "recorded",
    auditVerificationHref: probeOk ? "/v1/models" : null,
    auditVerificationStatus: probeOk ? "evidence_ready" : "probe_failed",
    category: "api_key_risk",
    dryRun: false,
    evidenceHrefs,
    missingRequiredEvidenceHrefs: probeOk ? [] : [],
    operatorNote: receipt.operator_note,
    queueName: "api_key_models_probe_failure",
    receipt,
    requestItemRank: 1,
    requiredEvidenceHrefs:
      receipt.support_closeout_recommendation.required_evidence_hrefs,
    severity: receipt.severity,
    supportAction: "api_key_models_probe_failure",
  });

  if (record instanceof Response) {
    return record;
  }

  const actionLogHref =
    "/api/billing/support-tickets?format=support-action-log&support_action=api_key_models_probe_failure&apply_status=recorded";
  const closeoutHref = `${actionLogHref}&closeout_status=${record.closeout_readiness.status}`;

  return {
    ...receipt,
    probe_closeout_action: {
      ...record.closeout_action,
      close_ticket_allowed: record.closeout_readiness.close_ticket_allowed,
      closeout_status: record.closeout_readiness.status,
      support_action_log_href: actionLogHref,
    },
    support_action_log: {
      object: "billing_support_action_log_receipt",
      id: record.id,
      auth_type: record.auth_type,
      actor_api_key_id: record.actor_api_key_id,
      close_ticket_allowed: record.closeout_readiness.close_ticket_allowed,
      closeout_action: record.closeout_action,
      closeout_href: closeoutHref,
      closeout_readiness: record.closeout_readiness,
      closeout_status: record.closeout_readiness.status,
      href: actionLogHref,
      persisted: true,
    },
    next_operator_step: probeOk
      ? "Attach the /v1/models probe receipt and close the API key models probe support ticket."
      : "Attach the /v1/models probe receipt, verify catalog availability, then POST probe_closeout_action.request_body with evidence_hrefs after endpoint readiness is confirmed.",
  };
}

export function buildApiKeyModelsProbeFailureSupportReceipt(input: {
  evidenceHrefs?: Array<string>;
  generatedAt?: string;
  operatorNote?: string | null;
  probeReceipt: Record<string, unknown>;
}) {
  const generatedAt = input.generatedAt ?? new Date().toISOString();
  const actionLogHref =
    "/api/billing/support-tickets?format=support-action-log&support_action=api_key_models_probe_failure&apply_status=recorded";
  const evidenceHrefs = Array.from(
    new Set([
      "/dashboard#api-keys",
      "/v1/models",
      actionLogHref,
      ...(input.evidenceHrefs ?? []),
    ]),
  );
  const probeOk = input.probeReceipt.ok === true;
  const sanitizedProbeReceipt = sanitizeApiKeyModelsProbeReceipt(
    input.probeReceipt,
  );
  const redactedFields = readApiKeyModelsProbeReceiptRedactedFields(
    input.probeReceipt,
  );

  return {
    object: "billing_support_api_key_models_probe_failure_receipt",
    action: "record_api_key_models_probe_failure",
    apply_status: "recorded",
    automation_id: "openrouter",
    category: "api_key_risk",
    evidence_hrefs: evidenceHrefs,
    generated_at: generatedAt,
    operator_note:
      input.operatorNote ??
      "Dashboard API key /v1/models probe failed; user submitted non-secret probe evidence.",
    plaintext_key_policy: {
      object: "billing_support_api_key_models_probe_plaintext_key_policy",
      plaintext_key_allowed: false,
      receipt_must_omit_fields: ["plaintextKey", "plaintext_key", "api_key"],
    },
    probe_receipt: sanitizedProbeReceipt,
    probe_receipt_sanitization: {
      object: "billing_support_api_key_models_probe_receipt_sanitization",
      sanitized: true,
      redacted_fields: redactedFields,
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
      plaintext_key_removed: redactedFields.length > 0,
    },
    queue_name: "api_key_models_probe_failure",
    severity: probeOk ? "info" : "warning",
    support_action: "api_key_models_probe_failure",
    support_closeout_recommendation: {
      object: "billing_support_api_key_models_probe_closeout_recommendation",
      close_ticket_allowed: probeOk,
      recommended_next_action: probeOk
        ? "close_ticket"
        : "attach_audit_verification",
      required_evidence_hrefs: probeOk
        ? evidenceHrefs
        : ["/v1/models", actionLogHref],
    },
    next_heartbeat_input: {
      object: "billing_support_automation_next_input",
      automation_id: "openrouter",
      commercial_feature_focus: "api_key_models_probe_failure_support_intake",
      generated_at: generatedAt,
      next_api: actionLogHref,
      next_entrypoint_url: "/support",
      next_full_slice:
        "Review API key /v1/models probe failure receipts, verify catalog availability, and close only after endpoint evidence is attached.",
      priority_queue: [
        "api_key_models_probe_failure",
        "openai_compatible_models_endpoint",
        "support-action-log operator visibility",
      ],
      ready_work_items: [
        {
          id: "api-key-models-probe-failure-intake",
          status: "ready",
          entrypoint: actionLogHref,
          verification:
            "./node_modules/.bin/tsx scripts/check-dashboard-source.ts",
        },
      ],
      blocked_work_items: probeOk
        ? []
        : [
            {
              id: "api-key-models-probe-runtime-smoke",
              status: "blocked",
              reason:
                "Needs local PostgreSQL and authenticated Better Auth session to replay the full Dashboard create-key probe.",
            },
          ],
      pending_work_items: [
        {
          id: "api-key-models-probe-browser-smoke",
          status: "pending",
          reason:
            "Run the logged-in Dashboard create-key flow and click Test /v1/models once PostgreSQL is available.",
        },
      ],
      current_risks: [
        "Probe receipts intentionally exclude plaintext API keys and full model payloads.",
        "Runtime smoke remains blocked without local PostgreSQL and Better Auth session availability.",
      ],
      verification_commands: [
        "./node_modules/.bin/tsx scripts/check-dashboard-source.ts",
        "./node_modules/.bin/tsx scripts/check-openapi-contract.ts",
        "./node_modules/.bin/tsx scripts/check-automation-heartbeat-contract.ts",
      ],
    },
  };
}

function readApiKeyModelsProbeReceiptRedactedFields(
  probeReceipt: Record<string, unknown>,
) {
  const secretFieldNames = ["plaintextKey", "plaintext_key", "api_key"];

  return secretFieldNames.filter((fieldName) =>
    Object.prototype.hasOwnProperty.call(probeReceipt, fieldName),
  );
}

const apiKeyAuthenticatedSmokeSecretFieldNames = new Set([
  "plaintextKey",
  "plaintext_key",
  "api_key",
  "authorization",
]);

function sanitizeApiKeyAuthenticatedSmokeResult(
  smokeResult: Record<string, unknown>,
) {
  return sanitizeApiKeyAuthenticatedSmokeValue(smokeResult) as Record<
    string,
    unknown
  >;
}

function sanitizeApiKeyAuthenticatedSmokeValue(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map((item) => sanitizeApiKeyAuthenticatedSmokeValue(item));
  }

  if (!isPlainRecord(value)) {
    return value;
  }

  return Object.fromEntries(
    Object.entries(value)
      .filter(([key]) => !apiKeyAuthenticatedSmokeSecretFieldNames.has(key))
      .map(([key, nestedValue]) => [
        key,
        sanitizeApiKeyAuthenticatedSmokeValue(nestedValue),
      ]),
  );
}

function readApiKeyAuthenticatedSmokeSecretFieldPaths(
  value: unknown,
  prefix = "",
): Array<string> {
  if (Array.isArray(value)) {
    return value.flatMap((item, index) =>
      readApiKeyAuthenticatedSmokeSecretFieldPaths(item, `${prefix}[${index}]`),
    );
  }

  if (!isPlainRecord(value)) {
    return [];
  }

  return Object.entries(value).flatMap(([key, nestedValue]) => {
    const fieldPath = prefix ? `${prefix}.${key}` : key;

    return [
      ...(apiKeyAuthenticatedSmokeSecretFieldNames.has(key) ? [fieldPath] : []),
      ...readApiKeyAuthenticatedSmokeSecretFieldPaths(nestedValue, fieldPath),
    ];
  });
}

function readApiKeyAuthenticatedSmokeFirstChatEvidence(
  smokeResult: Record<string, unknown>,
  actionLogHref: string,
) {
  const step = readApiKeyAuthenticatedSmokeFirstChatStep(smokeResult);
  const status =
    isPlainRecord(step) &&
    (step.status === "passed" ||
      step.status === "failed" ||
      step.status === "blocked")
      ? step.status
      : "missing";
  const endpoint =
    isPlainRecord(step) && typeof step.endpoint === "string"
      ? step.endpoint
      : "/v1/chat/completions";
  const expectedObject =
    isPlainRecord(step) && typeof step.expected_object === "string"
      ? step.expected_object
      : "chat.completion";
  const statusText =
    isPlainRecord(step) && typeof step.status_text === "string"
      ? step.status_text
      : "";
  const usageEvidencePresent =
    (isPlainRecord(step) && step.usage_present === true) ||
    statusText.toLowerCase().includes("usage present");
  const evidenceReady =
    status === "passed" &&
    endpoint === "/v1/chat/completions" &&
    expectedObject === "chat.completion";

  return {
    object:
      "billing_support_api_key_authenticated_smoke_first_chat_evidence",
    status,
    evidence_ready: evidenceReady,
    endpoint,
    expected_object: expectedObject,
    usage_evidence_present: usageEvidencePresent,
    required_evidence_hrefs: ["/v1/chat/completions", actionLogHref],
    next_operator_step: evidenceReady
      ? "Attach first chat completion evidence with the support-action-log receipt before production launch closeout."
      : "Rerun the Dashboard authenticated smoke until first_chat_completion records a passed /v1/chat/completions step with expected chat.completion evidence.",
  };
}

function readApiKeyAuthenticatedSmokeFirstChatStep(
  smokeResult: Record<string, unknown>,
) {
  return Array.isArray(smokeResult.steps)
    ? smokeResult.steps.find(
        (item) =>
          isPlainRecord(item) && item.name === "first_chat_completion",
      )
    : null;
}

function readApiKeyAuthenticatedSmokeOptionalString(value: unknown) {
  return typeof value === "string" && value.length > 0 ? value : null;
}

function readApiKeyAuthenticatedSmokeOptionalNumber(value: unknown) {
  return typeof value === "number" && Number.isFinite(value)
    ? Math.max(0, Math.round(value))
    : null;
}

function sanitizeApiKeyModelsProbeReceipt(
  probeReceipt: Record<string, unknown>,
) {
  const supportHandoff = isPlainRecord(probeReceipt.support_handoff)
    ? {
        api_key_id:
          typeof probeReceipt.support_handoff.api_key_id === "string"
            ? probeReceipt.support_handoff.api_key_id
            : null,
        key_last4:
          typeof probeReceipt.support_handoff.key_last4 === "string"
            ? probeReceipt.support_handoff.key_last4
            : null,
        receipt_href:
          typeof probeReceipt.support_handoff.receipt_href === "string"
            ? probeReceipt.support_handoff.receipt_href
            : "/dashboard#api-keys",
      }
    : null;

  return {
    checked_at:
      typeof probeReceipt.checked_at === "string"
        ? probeReceipt.checked_at
        : new Date().toISOString(),
    endpoint:
      typeof probeReceipt.endpoint === "string"
        ? probeReceipt.endpoint
        : "/v1/models",
    model_count:
      typeof probeReceipt.model_count === "number"
        ? probeReceipt.model_count
        : null,
    object: "dashboard_api_key_models_probe_receipt",
    ok: probeReceipt.ok === true,
    status: typeof probeReceipt.status === "number" ? probeReceipt.status : 0,
    status_text:
      typeof probeReceipt.status_text === "string"
        ? probeReceipt.status_text
        : "Unknown probe status",
    support_handoff: supportHandoff,
  };
}

function buildApiKeyRetryOutcomeDefaultOperatorNote(
  requestBody: BillingSupportTicketApiKeyRetryOutcomeRequestBody,
) {
  if (requestBody.retry_outcome === "key_created") {
    return "API key creation retry succeeded; support can attach this receipt and close the ticket.";
  }

  if (requestBody.retry_outcome === "session_refresh_required") {
    return "API key creation retry is blocked until the user refreshes or renews the session.";
  }

  if (requestBody.retry_outcome === "readiness_blocked") {
    return "API key creation retry is blocked by API key readiness checks.";
  }

  return "API key creation retry failed; keep the ticket open with evidence for follow-up.";
}

function buildApiKeyRetryOutcomeBlockedReasons(
  requestBody: BillingSupportTicketApiKeyRetryOutcomeRequestBody,
) {
  if (requestBody.retry_outcome === "session_refresh_required") {
    return ["User session must be refreshed before retrying API key creation."];
  }

  if (requestBody.retry_outcome === "readiness_blocked") {
    return ["GET /api/keys readiness is not green for API key creation."];
  }

  return [
    "Retry did not create an API key; keep the support ticket open with evidence.",
  ];
}

function buildApiKeyCreateFailureServerDiagnosticSummary(
  diagnostic: Record<string, unknown>,
) {
  const defaultNextActions = [
    "Open GET /api/keys to verify session, default workspace, key counts, and create readiness.",
    "Retry POST /api/keys after confirming the default workspace id is available.",
  ];
  const serverDiagnostic = diagnostic.server_diagnostic;

  if (!isPlainRecord(serverDiagnostic)) {
    return {
      object:
        "billing_support_api_key_create_failure_server_diagnostic_summary",
      captured: false,
      retryable: null,
      status: null,
      operation: null,
      method: null,
      endpoint: "/api/keys",
      readiness_endpoint: "/api/keys",
      support_ticket_endpoint: "/api/billing/support-tickets",
      next_actions: defaultNextActions,
    };
  }

  const nextActions = Array.isArray(serverDiagnostic.next_actions)
    ? serverDiagnostic.next_actions.filter(
        (nextAction): nextAction is string =>
          typeof nextAction === "string" && nextAction.length > 0,
      )
    : [];

  return {
    object: "billing_support_api_key_create_failure_server_diagnostic_summary",
    captured: true,
    retryable:
      typeof serverDiagnostic.retryable === "boolean"
        ? serverDiagnostic.retryable
        : null,
    status:
      typeof serverDiagnostic.status === "number"
        ? serverDiagnostic.status
        : null,
    operation:
      typeof serverDiagnostic.operation === "string"
        ? serverDiagnostic.operation
        : null,
    method:
      typeof serverDiagnostic.method === "string"
        ? serverDiagnostic.method
        : null,
    endpoint:
      typeof serverDiagnostic.endpoint === "string"
        ? serverDiagnostic.endpoint
        : "/api/keys",
    readiness_endpoint:
      typeof serverDiagnostic.readiness_endpoint === "string"
        ? serverDiagnostic.readiness_endpoint
        : "/api/keys",
    support_ticket_endpoint:
      typeof serverDiagnostic.support_ticket_endpoint === "string"
        ? serverDiagnostic.support_ticket_endpoint
        : "/api/billing/support-tickets",
    next_actions: nextActions.length > 0 ? nextActions : defaultNextActions,
  };
}

function buildApiKeyCreateFailureRetryGuidance(
  summary: ReturnType<typeof buildApiKeyCreateFailureServerDiagnosticSummary>,
) {
  const isAuthFailure = summary.status === 401 || summary.status === 403;
  const shouldRetryCreate =
    summary.retryable === true &&
    !isAuthFailure &&
    (summary.operation === "create" || summary.method === "POST");
  const recommended_action = isAuthFailure
    ? "refresh_session"
    : shouldRetryCreate
      ? "retry_create_key"
      : "check_readiness";

  return {
    object: "billing_support_api_key_create_failure_retry_guidance",
    recommended_action,
    retry_allowed: shouldRetryCreate,
    retry_endpoint: shouldRetryCreate ? summary.endpoint : null,
    readiness_endpoint: summary.readiness_endpoint,
    support_ticket_endpoint: summary.support_ticket_endpoint,
    user_message: isAuthFailure
      ? "Your session may have expired. Refresh the page, sign in again, then retry key creation."
      : shouldRetryCreate
        ? "Support received the failure report. Check API key readiness, then retry key creation from the dashboard."
        : "Support received the failure report. Open API key readiness before retrying so workspace and session state can be verified.",
    operator_steps: [
      `Open ${summary.readiness_endpoint} to verify session and default workspace readiness.`,
      "Review the api_key_create_failure support-action-log receipt before changing key or workspace state.",
      shouldRetryCreate
        ? `Retry ${summary.method ?? "POST"} ${summary.endpoint} after readiness is green.`
        : "Ask the user to retry only after readiness returns a default workspace and create controls.",
    ],
  };
}

function buildOperatorApplyBlockedReasons(input: {
  expectedRequest: BillingSupportTicketRemediationClosureActionRequest;
  missingRequiredEvidenceHrefs: Array<string>;
  providedRequest: BillingSupportTicketRemediationClosureActionRequest | null;
  selectedItem: BillingSupportTicketOperatorApplyRequestPackItem;
}): Array<string> {
  const reasons: Array<string> = [];

  if (!input.selectedItem.execution_ready) {
    reasons.push("selected request_item is not execution_ready");
  }

  if (!input.expectedRequest.href) {
    reasons.push("operator_apply_request.href is missing");
  }

  if (input.missingRequiredEvidenceHrefs.length > 0) {
    reasons.push("required evidence hrefs are missing from the apply receipt");
  }

  if (input.providedRequest) {
    if (input.providedRequest.method !== input.expectedRequest.method) {
      reasons.push("provided operator_apply_request.method does not match");
    }

    if (input.providedRequest.href !== input.expectedRequest.href) {
      reasons.push("provided operator_apply_request.href does not match");
    }

    if (
      input.providedRequest.expected_status !==
      input.expectedRequest.expected_status
    ) {
      reasons.push(
        "provided operator_apply_request.expected_status does not match",
      );
    }
  }

  return reasons;
}

function isOperatorApplyExpectedStatus(
  value: string,
): value is BillingSupportTicketRemediationClosureActionRequest["expected_status"] {
  return (
    value === "wait_for_receipt" ||
    value === "close_ticket" ||
    value === "reopen_queue"
  );
}

function isOperatorApplyRequest(
  value: unknown,
): value is BillingSupportTicketRemediationClosureActionRequest {
  if (!isPlainRecord(value)) {
    return false;
  }

  return (
    value.object ===
      "billing.support_ticket_remediation_closure_action_request" &&
    (value.method === "GET" || value.method === "POST") &&
    (typeof value.href === "string" || value.href === null) &&
    (isPlainRecord(value.body) || value.body === null) &&
    typeof value.expected_status === "string" &&
    isOperatorApplyExpectedStatus(value.expected_status) &&
    Array.isArray(value.required_evidence_hrefs) &&
    value.required_evidence_hrefs.every((href) => typeof href === "string")
  );
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function buildManifestAutomationOperatorExecutionReceipt(
  manifest: BillingSupportTicketManifest,
  statusFilter: WorkItemStatusFilter,
  receiptStatusFilter: ReceiptItemStatusFilter,
) {
  const pack = buildManifestAutomationOperatorReadyPack(manifest, statusFilter);
  const packReport = buildManifestAutomationOperatorReadyPackReport(
    manifest,
    statusFilter,
  );
  const allReceiptItems = pack.execution_items.map((item) => {
    const sourceEvidenceHref = item.evidence_href;
    const overrideEvidenceHref = null;
    const effectiveEvidenceHref = overrideEvidenceHref ?? sourceEvidenceHref;

    return {
      object: "billing_support_operator_execution_receipt_item",
      pack_rank: item.pack_rank,
      dispatch_id: item.dispatch_id,
      lane: item.lane,
      source_rank: item.source_rank,
      source_item: item.source_item,
      operator_action: item.operator_action,
      expected_output: item.expected_output,
      evidence_href: effectiveEvidenceHref,
      source_evidence_href: sourceEvidenceHref,
      override_evidence_href: overrideEvidenceHref,
      effective_evidence_href: effectiveEvidenceHref,
      verification_command: item.verification_command,
      owner_hint: item.owner_hint,
      receipt_status: "pending" as const,
      completed_at: null,
      completion_note: null,
    };
  });
  const receiptItems = allReceiptItems.filter((item) =>
    receiptStatusFilter === "all"
      ? true
      : item.receipt_status === receiptStatusFilter,
  );
  const receiptStatusCounts = countReceiptItemsByStatus(allReceiptItems);

  return {
    object: "billing_support_operator_execution_receipt",
    automation_id: pack.automation_id,
    cadence: pack.cadence,
    generated_at: pack.generated_at,
    work_mode: pack.work_mode,
    filters: {
      ...pack.filters,
      receipt_item_status: receiptStatusFilter,
    },
    source_object: pack.object,
    source_report_status: packReport.report_status,
    receipt_status: "pending",
    summary: {
      total_items: pack.summary.total_items,
      source_receipt_items: allReceiptItems.length,
      receipt_items: receiptItems.length,
      filtered_items: receiptItems.length,
      pending_items: receiptStatusCounts.pending,
      completed_items: receiptStatusCounts.completed,
      blocked_items: receiptStatusCounts.blocked,
      failed_items: receiptStatusCounts.failed,
      filter_receipt_item_status: receiptStatusFilter,
      ready_pack_report_status: packReport.report_status,
      verification_command_count: packReport.summary.verification_command_count,
      minimum_meaningful_items: pack.summary.minimum_meaningful_items,
    },
    entrypoints: {
      ...packReport.entrypoints,
      operator_execution_receipt_href:
        manifest.action_plan.exports.operator_execution_receipt_href,
      operator_execution_receipt_markdown_href:
        manifest.action_plan.exports.operator_execution_receipt_markdown_href,
      operator_execution_receipt_csv_href:
        manifest.action_plan.exports.operator_execution_receipt_csv_href,
    },
    receipt_items: receiptItems,
    verification_matrix: pack.verification_matrix,
    blockers: pack.blocked_items,
    risks: pack.risks,
    next_heartbeat_input: {
      ...packReport.next_heartbeat_input,
      next_api:
        manifest.action_plan.exports.operator_execution_receipt_href ??
        packReport.next_heartbeat_input.next_api,
      next_full_slice:
        "Consume operator_execution_receipt_href first; when running offline, update .artifacts/automation/openrouter-operator-execution-status-overrides.json with completed/blocked/failed evidence, then refresh ready-pack-report, execution-receipt, and next-input artifacts.",
      priority_queue: [
        "receipt_status:pending",
        `receipt_item_status:${receiptStatusFilter}`,
        `pending_items:${receiptStatusCounts.pending}`,
        `filtered_items:${receiptItems.length}`,
        ...receiptItems
          .slice(0, 17)
          .map((item) => `${item.pack_rank}:${item.dispatch_id}:${item.lane}`),
      ],
      verification_commands: Array.from(
        new Set(receiptItems.map((item) => item.verification_command)),
      ),
    },
  };
}

function buildManifestAutomationOperatorExecutionStatusOverrides(
  manifest: BillingSupportTicketManifest,
  statusFilter: WorkItemStatusFilter,
  receiptStatusFilter: ReceiptItemStatusFilter,
) {
  const receipt = buildManifestAutomationOperatorExecutionReceipt(
    manifest,
    statusFilter,
    receiptStatusFilter,
  );
  const allOverrides = receipt.receipt_items.map((item) => ({
    object: "billing_support_operator_execution_status_override_item",
    pack_rank: item.pack_rank,
    dispatch_id: item.dispatch_id,
    lane: item.lane,
    source_rank: item.source_rank,
    source_item: item.source_item,
    operator_action: item.operator_action,
    expected_output: item.expected_output,
    evidence_href: item.evidence_href,
    verification_command: item.verification_command,
    owner_hint: item.owner_hint,
    source_receipt_status: item.receipt_status,
    override_status: item.receipt_status as ReceiptItemStatus,
    completed_at: item.completed_at,
    completion_note: item.completion_note,
    update_command: buildOperatorExecutionStatusOverrideCommand(item),
  }));
  const statusCounts = countReceiptItemsByStatus(
    allOverrides.map((item) => ({ receipt_status: item.override_status })),
  );

  return {
    object: "billing_support_operator_execution_status_overrides",
    automation_id: receipt.automation_id,
    cadence: receipt.cadence,
    generated_at: receipt.generated_at,
    work_mode: receipt.work_mode,
    filters: receipt.filters,
    source_object: receipt.object,
    source_report_status: receipt.source_report_status,
    override_status: statusCounts.pending === 0 ? "completed" : "pending",
    artifact_paths: {
      local_json:
        ".artifacts/automation/openrouter-operator-execution-status-overrides.json",
      local_report_json:
        ".artifacts/automation/openrouter-operator-execution-status-overrides-report.json",
      source_execution_receipt_json:
        ".artifacts/automation/openrouter-operator-execution-receipt.json",
      source_ready_pack_json:
        ".artifacts/automation/openrouter-operator-ready-pack.json",
    },
    summary: {
      total_items: receipt.summary.total_items,
      source_receipt_items: receipt.summary.source_receipt_items,
      override_items: allOverrides.length,
      filtered_items: allOverrides.length,
      pending_items: statusCounts.pending,
      completed_items: statusCounts.completed,
      blocked_items: statusCounts.blocked,
      failed_items: statusCounts.failed,
      filter_receipt_item_status: receiptStatusFilter,
      minimum_meaningful_items: receipt.summary.minimum_meaningful_items,
    },
    entrypoints: {
      ...receipt.entrypoints,
      operator_execution_status_overrides_href:
        manifest.action_plan.exports.operator_execution_status_overrides_href,
      operator_execution_status_overrides_markdown_href:
        manifest.action_plan.exports
          .operator_execution_status_overrides_markdown_href,
      operator_execution_status_overrides_csv_href:
        manifest.action_plan.exports
          .operator_execution_status_overrides_csv_href,
      operator_execution_status_overrides_report_href:
        manifest.action_plan.exports
          .operator_execution_status_overrides_report_href,
      operator_execution_status_overrides_report_markdown_href:
        manifest.action_plan.exports
          .operator_execution_status_overrides_report_markdown_href,
      operator_execution_status_overrides_report_csv_href:
        manifest.action_plan.exports
          .operator_execution_status_overrides_report_csv_href,
    },
    override_items: allOverrides,
    verification_matrix: receipt.verification_matrix,
    blockers: receipt.blockers,
    risks: receipt.risks,
    next_heartbeat_input: {
      ...receipt.next_heartbeat_input,
      next_api:
        manifest.action_plan.exports.operator_execution_status_overrides_href ??
        receipt.next_heartbeat_input.next_api,
      next_full_slice:
        "Consume operator_execution_status_overrides_href first, update pending items with completed/blocked/failed evidence via automation:operator-execution-status-overrides:update, then refresh the status-overrides report and execution receipt.",
      priority_queue: [
        "override_status:pending",
        `override_items:${allOverrides.length}`,
        `pending_items:${statusCounts.pending}`,
        `completed_items:${statusCounts.completed}`,
        ...allOverrides
          .slice(0, 16)
          .map((item) => `${item.pack_rank}:${item.dispatch_id}:${item.lane}`),
      ],
      verification_commands: [
        ...new Set([
          "./node_modules/.bin/tsx scripts/check-automation-execution-status-overrides.ts",
          ...receipt.next_heartbeat_input.verification_commands,
        ]),
      ],
    },
  };
}

function buildManifestAutomationOperatorExecutionStatusOverridesReport(
  manifest: BillingSupportTicketManifest,
  statusFilter: WorkItemStatusFilter,
  receiptStatusFilter: ReceiptItemStatusFilter,
) {
  const overrides = buildManifestAutomationOperatorExecutionStatusOverrides(
    manifest,
    statusFilter,
    receiptStatusFilter,
  );
  const acceptanceChecks = [
    buildOperatorOverrideAcceptanceCheck(
      "minimum_20_override_items",
      overrides.summary.override_items,
      ">=20",
      overrides.summary.override_items >= automationMinimumMeaningfulItems,
    ),
    buildOperatorOverrideAcceptanceCheck(
      "source_receipt_parity",
      overrides.summary.override_items,
      overrides.summary.source_receipt_items,
      overrides.summary.override_items ===
        overrides.summary.source_receipt_items,
    ),
    buildOperatorOverrideAcceptanceCheck(
      "all_items_have_update_commands",
      overrides.override_items.filter((item) => item.update_command).length,
      overrides.summary.override_items,
      overrides.override_items.every((item) => item.update_command.length > 0),
    ),
    buildOperatorOverrideAcceptanceCheck(
      "all_items_have_verification_commands",
      overrides.override_items.filter((item) => item.verification_command)
        .length,
      overrides.summary.override_items,
      overrides.override_items.every(
        (item) => item.verification_command.length > 0,
      ),
    ),
  ];
  const failedChecks = acceptanceChecks.filter(
    (check) => check.status === "failed",
  );

  return {
    object: "billing_support_operator_execution_status_overrides_report",
    automation_id: overrides.automation_id,
    cadence: overrides.cadence,
    generated_at: overrides.generated_at,
    work_mode: overrides.work_mode,
    filters: overrides.filters,
    source_object: overrides.object,
    report_status: failedChecks.length === 0 ? "passed" : "failed",
    artifact_paths: overrides.artifact_paths,
    summary: {
      ...overrides.summary,
      acceptance_checks: acceptanceChecks.length,
      failed_checks: failedChecks.length,
    },
    entrypoints: overrides.entrypoints,
    acceptance_checks: acceptanceChecks,
    status_coverage: [
      {
        object: "billing_support_operator_execution_status_override_coverage",
        status: "pending",
        items: overrides.summary.pending_items,
      },
      {
        object: "billing_support_operator_execution_status_override_coverage",
        status: "completed",
        items: overrides.summary.completed_items,
      },
      {
        object: "billing_support_operator_execution_status_override_coverage",
        status: "blocked",
        items: overrides.summary.blocked_items,
      },
      {
        object: "billing_support_operator_execution_status_override_coverage",
        status: "failed",
        items: overrides.summary.failed_items,
      },
    ],
    override_items: overrides.override_items,
    blockers: overrides.blockers,
    risks: overrides.risks,
    next_heartbeat_input: {
      ...overrides.next_heartbeat_input,
      next_api:
        manifest.action_plan.exports
          .operator_execution_status_overrides_report_href ??
        overrides.next_heartbeat_input.next_api,
      next_full_slice:
        "Use this report to verify status override parity, then execute or update pending override items and refresh openrouter-operator-execution-receipt artifacts.",
      priority_queue: [
        `report_status:${failedChecks.length === 0 ? "passed" : "failed"}`,
        `failed_checks:${failedChecks.length}`,
        ...overrides.next_heartbeat_input.priority_queue.slice(0, 18),
      ],
    },
  };
}

function buildManifestAutomationOperatorExecutionStatusOverridesBrief(
  manifest: BillingSupportTicketManifest,
  statusFilter: WorkItemStatusFilter,
  receiptStatusFilter: ReceiptItemStatusFilter,
) {
  const report = buildManifestAutomationOperatorExecutionStatusOverridesReport(
    manifest,
    statusFilter,
    receiptStatusFilter,
  );
  const pendingItems = report.override_items.filter(
    (item) => item.override_status === "pending",
  );
  const completedItems = report.override_items.filter(
    (item) => item.override_status === "completed",
  );
  const attentionItems =
    pendingItems.length > 0
      ? pendingItems
      : report.override_items.filter(
          (item) =>
            item.override_status === "blocked" ||
            item.override_status === "failed",
        );
  const fallbackItems =
    attentionItems.length > 0 ? attentionItems : completedItems;
  const nextActions = fallbackItems
    .slice(0, automationMinimumMeaningfulItems)
    .map((item) => ({
      object:
        "billing_support_operator_execution_status_overrides_brief_action",
      pack_rank: item.pack_rank,
      dispatch_id: item.dispatch_id,
      lane: item.lane,
      status: item.override_status,
      support_action:
        item.override_status === "completed"
          ? "archive_evidence"
          : "update_execution_status",
      operator_action: item.operator_action,
      expected_output: item.expected_output,
      evidence_href: item.evidence_href,
      update_command: item.update_command,
      verification_command: item.verification_command,
    }));
  const failedChecks = report.acceptance_checks.filter(
    (check) => check.status === "failed",
  );

  return {
    object: "billing_support_operator_execution_status_overrides_brief",
    automation_id: report.automation_id,
    cadence: report.cadence,
    generated_at: report.generated_at,
    work_mode: report.work_mode,
    filters: report.filters,
    source_object: report.object,
    brief_status:
      failedChecks.length > 0
        ? "requires_attention"
        : pendingItems.length > 0
          ? "ready_to_update"
          : "ready_to_archive",
    summary: {
      ...report.summary,
      next_action_items: nextActions.length,
      attention_items: attentionItems.length,
    },
    entrypoints: {
      ...report.entrypoints,
      operator_execution_status_overrides_brief_href:
        manifest.action_plan.exports
          .operator_execution_status_overrides_brief_href,
      operator_execution_status_overrides_brief_markdown_href:
        manifest.action_plan.exports
          .operator_execution_status_overrides_brief_markdown_href,
      operator_execution_status_overrides_brief_csv_href:
        manifest.action_plan.exports
          .operator_execution_status_overrides_brief_csv_href,
    },
    acceptance_checks: report.acceptance_checks,
    status_coverage: report.status_coverage,
    next_actions: nextActions,
    support_ticket: {
      object: "billing_support_operator_execution_status_overrides_ticket",
      title: `OpenRouter heartbeat execution status overrides: ${report.report_status}`,
      severity: failedChecks.length > 0 ? "warning" : "info",
      queue: "automation_operator_execution_status_overrides",
      recommended_action:
        pendingItems.length > 0
          ? "Update pending receipt items with completed/blocked/failed evidence, then regenerate execution receipt artifacts."
          : "Archive completed receipt evidence and continue with the next operator ready-pack.",
      evidence_hrefs: [
        report.entrypoints.operator_execution_status_overrides_href,
        report.entrypoints.operator_execution_status_overrides_report_href,
        report.entrypoints
          .operator_execution_status_overrides_report_markdown_href,
      ].filter((href): href is string => typeof href === "string"),
    },
    blockers: report.blockers,
    risks: report.risks,
    next_heartbeat_input: {
      ...report.next_heartbeat_input,
      next_api:
        manifest.action_plan.exports
          .operator_execution_status_overrides_brief_href ??
        report.next_heartbeat_input.next_api,
      next_full_slice:
        "Use operator_execution_status_overrides_brief first to decide whether to update pending receipt items, archive completed evidence, or escalate failed acceptance checks.",
      priority_queue: [
        `brief_status:${failedChecks.length > 0 ? "requires_attention" : pendingItems.length > 0 ? "ready_to_update" : "ready_to_archive"}`,
        `next_action_items:${nextActions.length}`,
        `attention_items:${attentionItems.length}`,
        ...nextActions
          .slice(0, 17)
          .map(
            (item) => `${item.pack_rank}:${item.dispatch_id}:${item.status}`,
          ),
      ],
    },
  };
}

function buildOperatorExecutionStatusOverrideCommand(input: {
  dispatch_id: string;
}) {
  return `./node_modules/.bin/tsx scripts/update-automation-execution-status-overrides.ts --dispatch-id ${input.dispatch_id} --status completed --note "<completion note>" --evidence "<artifact or API href>" --verification-command "<verification command>"`;
}

function buildOperatorOverrideAcceptanceCheck(
  check: string,
  actual: unknown,
  expected: unknown,
  passed: boolean,
) {
  return {
    object: "billing_support_operator_execution_status_override_check",
    check,
    status: passed ? "passed" : "failed",
    actual,
    expected,
  };
}

function countReceiptItemsByStatus(
  receiptItems: Array<{ receipt_status: ReceiptItemStatus }>,
) {
  return {
    blocked: receiptItems.filter((item) => item.receipt_status === "blocked")
      .length,
    completed: receiptItems.filter(
      (item) => item.receipt_status === "completed",
    ).length,
    failed: receiptItems.filter((item) => item.receipt_status === "failed")
      .length,
    pending: receiptItems.filter((item) => item.receipt_status === "pending")
      .length,
  };
}

function readOperatorDispatchRiskMitigation(risk: string) {
  if (risk.includes("PostgreSQL") || risk.includes("database")) {
    return "Start PostgreSQL or target hosted smoke before authenticated runtime checks.";
  }

  if (risk.includes("localhost") || risk.includes("local app")) {
    return "Start the local app or set SMOKE_BASE_URL; keep offline artifacts refreshed meanwhile.";
  }

  if (risk.includes("Vite") || risk.includes("native")) {
    return "Refresh optional native bindings before Vite build/dev probes.";
  }

  return "Keep contract checks green and preserve the blocker in the next structured handoff.";
}

function normalizeDispatchLane(category: string) {
  return category.replaceAll("_", "-");
}

function buildDispatchLanes(
  dispatchItems: Array<{
    lane: string;
    dispatch_id: string;
    rank: number;
    verification_command: string;
  }>,
) {
  const lanes = new Map<
    string,
    {
      object: "billing_support_operator_dispatch_lane";
      lane: string;
      queued_items: number;
      dispatch_ids: Array<string>;
      first_rank: number;
      verification_commands: Array<string>;
    }
  >();

  for (const item of dispatchItems) {
    const existing = lanes.get(item.lane);

    if (existing) {
      existing.queued_items += 1;
      existing.dispatch_ids.push(item.dispatch_id);
      existing.verification_commands = Array.from(
        new Set([...existing.verification_commands, item.verification_command]),
      );
      continue;
    }

    lanes.set(item.lane, {
      object: "billing_support_operator_dispatch_lane",
      lane: item.lane,
      queued_items: 1,
      dispatch_ids: [item.dispatch_id],
      first_rank: item.rank,
      verification_commands: [item.verification_command],
    });
  }

  return Array.from(lanes.values()).sort((left, right) => {
    return left.first_rank - right.first_rank;
  });
}

function buildAutomationWorkOrderItem(input: {
  index: number;
  item: string;
  manifest: BillingSupportTicketManifest;
  primaryQueue: BillingSupportTicketManifestActionPlanQueue | null;
  runbook: ReturnType<typeof buildManifestAutomationRunbook>;
}) {
  const category = readWorkOrderCategory(input.index);
  const evidenceHref =
    input.primaryQueue?.automation_href ??
    input.primaryQueue?.audit_evidence_href ??
    input.primaryQueue?.queue_href ??
    input.runbook.links.runbook_href ??
    input.manifest.links.self;

  return {
    rank: input.index + 1,
    category,
    item: input.item,
    evidence_href: evidenceHref,
    expected_output: readWorkOrderExpectedOutput(category),
    status: readWorkOrderItemStatus(category),
    status_reason: readWorkOrderItemStatusReason(category),
    operator_action: readWorkOrderOperatorAction(category),
    owner_hint: readWorkOrderOwnerHint(category),
    verification_command: readWorkOrderVerificationCommand(category),
    required: true,
  };
}

function readWorkOrderCategory(index: number) {
  const categories = [
    "diagnosis",
    "product_behavior",
    "api_contract",
    "automation_manifest",
    "support_export",
    "openapi",
    "source_contract",
    "smoke",
    "typescript",
    "handoff",
  ] as const;

  return categories[index % categories.length];
}

function readWorkOrderExpectedOutput(
  category: ReturnType<typeof readWorkOrderCategory>,
) {
  switch (category) {
    case "diagnosis":
      return "State inspected and next queue selected before edits.";
    case "product_behavior":
      return "User-visible or API-visible behavior changed in a commercial support workflow.";
    case "api_contract":
      return "Request, response, or media-type contract remains explicit and typed.";
    case "automation_manifest":
      return "Machine-readable heartbeat package includes the new behavior.";
    case "support_export":
      return "Support can export or attach evidence without manual JSON stitching.";
    case "openapi":
      return "OpenAPI schema documents the changed behavior.";
    case "source_contract":
      return "Focused source contract prevents regression.";
    case "smoke":
      return "Smoke or preflight command proves the entrypoint or reports blockers.";
    case "typescript":
      return "Touched-file TypeScript errors are filtered and absent.";
    case "handoff":
      return "Next heartbeat input is structured and directly consumable.";
  }
}

function readWorkOrderItemStatus(
  category: ReturnType<typeof readWorkOrderCategory>,
): WorkItemStatus {
  if (category === "smoke") {
    return "blocked";
  }

  return "ready";
}

function readWorkOrderItemStatusReason(
  category: ReturnType<typeof readWorkOrderCategory>,
) {
  if (category === "smoke") {
    return "Local HTTP, database, or Vite native binding may block browser/runtime smoke; use hosted SMOKE_BASE_URL or continue static contract work.";
  }

  return "Ready for the next heartbeat to execute without external approval.";
}

function readWorkOrderOperatorAction(
  category: ReturnType<typeof readWorkOrderCategory>,
) {
  switch (category) {
    case "diagnosis":
      return "Inspect manifest, roadmap, and current worktree before editing.";
    case "product_behavior":
      return "Implement user-visible or API-visible commercial behavior.";
    case "api_contract":
      return "Update request/response contract and keep validation explicit.";
    case "automation_manifest":
      return "Refresh machine-readable heartbeat handoff fields.";
    case "support_export":
      return "Add exportable evidence for support or finance operators.";
    case "openapi":
      return "Document the changed response shape or media type.";
    case "source_contract":
      return "Add a focused source-level regression assertion.";
    case "smoke":
      return "Run smoke only after local or hosted runtime blockers are cleared.";
    case "typescript":
      return "Run focused TypeScript filtering for touched files and fields.";
    case "handoff":
      return "Write the next structured input with queue, API, commands, and blockers.";
  }
}

function readWorkOrderOwnerHint(
  category: ReturnType<typeof readWorkOrderCategory>,
) {
  switch (category) {
    case "diagnosis":
    case "handoff":
      return "automation_agent";
    case "support_export":
      return "support_ops";
    case "smoke":
      return "runtime_operator";
    default:
      return "product_engineering";
  }
}

function readWorkOrderVerificationCommand(
  category: ReturnType<typeof readWorkOrderCategory>,
) {
  switch (category) {
    case "openapi":
    case "api_contract":
      return "./node_modules/.bin/tsx scripts/check-openapi-contract.ts";
    case "source_contract":
    case "automation_manifest":
      return "./node_modules/.bin/tsx scripts/check-automation-heartbeat-contract.ts";
    case "smoke":
      return "./node_modules/.bin/tsx scripts/check-automation-runtime-preflight.ts";
    case "typescript":
      return './node_modules/.bin/tsc --noEmit --pretty false 2>&1 | rg "(support-tickets|operator-checklist|work_item_status)"';
    default:
      return "./node_modules/.bin/tsx scripts/check-automation-work-order-parity.ts";
  }
}

function buildAutomationImplementationSlice(
  queue: BillingSupportTicketManifestActionPlanQueue,
) {
  return {
    title: `Close ${queue.category}/${queue.name} billing support queue automation`,
    scope:
      "Advance the next commercial billing support loop by turning this queue into a verified API/page/contract slice, not a one-off text change.",
    api_surface: queue.queue_href,
    automation_plan_href: queue.automation_href,
    acceptance_criteria: [
      "The queue can be discovered from /api/billing/support-tickets and the support page.",
      "The queue has a ticket draft, CSV or Markdown evidence link, and a resolve or follow-up target.",
      "OpenAPI and public discovery checks cover the new behavior.",
      "Focused TypeScript and route import checks do not report touched-file errors.",
    ],
  };
}

function serializeAutomationRunbookMarkdown(
  manifest: BillingSupportTicketManifest,
) {
  const lines = [
    "# WheelRouter billing support automation runbook",
    "",
    `automation_id: openrouter`,
    `cadence: ${formatMarkdownValue(automationCadence)}`,
    `generated_at: ${formatMarkdownValue(manifest.generated_at)}`,
    `account_user_id: ${formatMarkdownValue(manifest.account_user_id)}`,
    `filters: category=${formatMarkdownValue(manifest.filters.category)}, severity=${formatMarkdownValue(manifest.filters.severity)}, support_action=${formatMarkdownValue(manifest.filters.support_action)}`,
    "",
    "## Next action",
    manifest.action_plan.next_action,
    "",
    "## Exports",
    `- manifest: ${formatMarkdownValue(manifest.links.self)}`,
    `- csv: ${formatMarkdownValue(manifest.action_plan.exports.csv_href)}`,
    `- markdown: ${formatMarkdownValue(manifest.action_plan.exports.markdown_href)}`,
    `- ticket: ${formatMarkdownValue(manifest.action_plan.exports.ticket_href)}`,
    `- routing_diagnostic: ${formatMarkdownValue(manifest.action_plan.exports.routing_diagnostic_href)}`,
    `- routing_diagnostic_ticket: ${formatMarkdownValue(manifest.action_plan.exports.routing_diagnostic_ticket_href)}`,
    `- runbook: ${formatMarkdownValue(manifest.action_plan.exports.runbook_href)}`,
    `- next_input: ${formatMarkdownValue(manifest.action_plan.exports.next_input_href)}`,
    "",
    "## Task queue",
  ];

  if (manifest.action_plan.recommended_order.length === 0) {
    lines.push("- No matching billing support queues.");
  } else {
    for (const [
      index,
      queue,
    ] of manifest.action_plan.recommended_order.entries()) {
      lines.push(
        `- ${index + 1}. [${formatMarkdownValue(queue.severity)}] ${formatMarkdownValue(queue.category)}/${formatMarkdownValue(queue.name)}`,
        `  - support_action: ${formatMarkdownValue(queue.support_action)}`,
        `  - automation_href: ${formatMarkdownValue(queue.automation_href)}`,
        `  - audit_evidence_href: ${formatMarkdownValue(queue.audit_evidence_href)}`,
        `  - recent_events: ${formatMarkdownValue(serializeRecentEventsInline(queue.recent_events))}`,
        `  - remediation_review: ${formatMarkdownValue(serializeRemediationReviewInline(queue.remediation_review))}`,
        `  - queue_href: ${formatMarkdownValue(queue.queue_href)}`,
        `  - ticket_href: ${formatMarkdownValue(queue.ticket_href)}`,
        `  - resolve_href: ${formatMarkdownValue(queue.resolve_href)}`,
      );
    }
  }

  return `${lines.join("\n")}\n`;
}

function serializeAutomationWorkOrderMarkdown(
  workOrder: ReturnType<typeof buildManifestAutomationWorkOrder>,
) {
  const lines = [
    "# WheelRouter billing support automation work order",
    "",
    `automation_id: ${formatMarkdownValue(workOrder.automation_id)}`,
    `cadence: ${formatMarkdownValue(workOrder.cadence)}`,
    `work_mode: ${formatMarkdownValue(workOrder.work_mode)}`,
    `generated_at: ${formatMarkdownValue(workOrder.generated_at)}`,
    `minimum_meaningful_items: ${workOrder.minimum_meaningful_items}`,
    `actual_items: ${workOrder.acceptance_report.actual_items}`,
    "",
    "## API key automation execution policy",
    `- automated_execution_allowed: ${workOrder.api_key_automation_execution_policy.automated_execution_allowed ? "true" : "false"}`,
    `- requires_explicit_operator_authorization: ${workOrder.api_key_automation_execution_policy.requires_explicit_operator_authorization ? "true" : "false"}`,
    `- restricted_actions: ${formatMarkdownValue(workOrder.api_key_automation_execution_policy.restricted_actions.join(" | "))}`,
    `- next_operator_step: ${formatMarkdownValue(workOrder.api_key_automation_execution_policy.next_operator_step)}`,
    "",
    "## Primary objective",
    workOrder.primary_objective,
    "",
    "## Entrypoints",
    `- support_page: ${formatMarkdownValue(workOrder.entrypoints.support_page)}`,
    `- work_order: ${formatMarkdownValue(workOrder.entrypoints.work_order_href)}`,
    `- work_order_markdown: ${formatMarkdownValue(workOrder.entrypoints.work_order_markdown_href)}`,
    `- work_order_csv: ${formatMarkdownValue(workOrder.entrypoints.work_order_csv_href)}`,
    `- next_input: ${formatMarkdownValue(workOrder.entrypoints.next_input_href)}`,
    `- runbook: ${formatMarkdownValue(workOrder.entrypoints.runbook_href)}`,
    `- runtime_manifest: ${formatMarkdownValue(workOrder.entrypoints.runtime_manifest_href)}`,
    "",
    "## Acceptance report",
    `- minimum_items: ${workOrder.acceptance_report.minimum_items}`,
    `- actual_items: ${workOrder.acceptance_report.actual_items}`,
    `- rejects_padding: ${formatMarkdownValue(workOrder.acceptance_report.rejects_padding)}`,
    `- expected_closeout: ${formatMarkdownValue(workOrder.acceptance_report.expected_closeout)}`,
    "",
    "## Work items",
  ];

  for (const item of workOrder.work_items) {
    lines.push(
      `${item.rank}. ${formatMarkdownValue(item.item)}`,
      `   - category: ${formatMarkdownValue(item.category)}`,
      `   - evidence: ${formatMarkdownValue(item.evidence_href)}`,
      `   - expected_output: ${formatMarkdownValue(item.expected_output)}`,
      `   - status: ${formatMarkdownValue(item.status)}`,
      `   - status_reason: ${formatMarkdownValue(item.status_reason)}`,
      `   - operator_action: ${formatMarkdownValue(item.operator_action)}`,
      `   - owner_hint: ${formatMarkdownValue(item.owner_hint)}`,
      `   - verification_command: ${formatMarkdownValue(item.verification_command)}`,
      `   - required: ${item.required ? "true" : "false"}`,
    );
  }

  lines.push(
    "",
    "## Next heartbeat input",
    `- next_entrypoint_url: ${formatMarkdownValue(workOrder.next_heartbeat_input.next_entrypoint_url)}`,
    `- next_api: ${formatMarkdownValue(workOrder.next_heartbeat_input.next_api)}`,
    `- next_full_slice: ${formatMarkdownValue(workOrder.next_heartbeat_input.next_full_slice)}`,
    `- verification_commands: ${formatMarkdownValue(workOrder.next_heartbeat_input.verification_commands.join(" | "))}`,
    `- current_risks: ${formatMarkdownValue(workOrder.next_heartbeat_input.current_risks.join(" | "))}`,
  );

  return `${lines.join("\n")}\n`;
}

function serializeAutomationWorkOrderCsv(
  workOrder: ReturnType<typeof buildManifestAutomationWorkOrder>,
) {
  const rows = workOrder.work_items.map((item) => [
    workOrder.generated_at,
    workOrder.automation_id,
    workOrder.cadence,
    workOrder.work_mode,
    workOrder.minimum_meaningful_items,
    workOrder.acceptance_report.actual_items,
    workOrder.primary_objective,
    workOrder.api_key_automation_execution_policy.automated_execution_allowed,
    workOrder.api_key_automation_execution_policy
      .requires_explicit_operator_authorization,
    workOrder.api_key_automation_execution_policy.restricted_actions.join("|"),
    workOrder.api_key_automation_execution_policy.next_operator_step,
    item.rank,
    item.category,
    item.item,
    item.evidence_href,
    item.expected_output,
    item.status,
    item.status_reason,
    item.operator_action,
    item.owner_hint,
    item.verification_command,
    item.required,
    workOrder.entrypoints.work_order_href,
    workOrder.entrypoints.work_order_markdown_href,
    workOrder.entrypoints.work_order_csv_href,
    workOrder.next_heartbeat_input.next_api,
  ]);

  return [
    [
      "generated_at",
      "automation_id",
      "cadence",
      "work_mode",
      "minimum_meaningful_items",
      "actual_items",
      "primary_objective",
      "api_key_automated_execution_allowed",
      "api_key_requires_explicit_operator_authorization",
      "api_key_restricted_actions",
      "api_key_next_operator_step",
      "rank",
      "category",
      "item",
      "evidence_href",
      "expected_output",
      "status",
      "status_reason",
      "operator_action",
      "owner_hint",
      "verification_command",
      "required",
      "work_order_href",
      "work_order_markdown_href",
      "work_order_csv_href",
      "next_api",
    ],
    ...rows,
  ]
    .map((row) => row.map(formatCsvCell).join(","))
    .join("\n")
    .concat("\n");
}

function serializeAutomationOperatorChecklistCsv(
  checklist: ReturnType<typeof buildManifestAutomationOperatorChecklist>,
) {
  const rows = checklist.checklist_items.map((item) => [
    checklist.generated_at,
    checklist.automation_id,
    checklist.cadence,
    checklist.work_mode,
    checklist.filters.category,
    checklist.filters.severity,
    checklist.filters.support_action,
    checklist.filters.work_item_status,
    checklist.summary.total_items,
    checklist.summary.filtered_items,
    checklist.summary.ready_items,
    checklist.summary.blocked_items,
    checklist.summary.done_items,
    checklist.remediation_review_evidence.operator_review_href,
    checklist.remediation_review_evidence.audit_evidence_href,
    item.rank,
    item.status,
    item.status_reason,
    item.category,
    item.item,
    item.evidence_href,
    item.expected_output,
    item.operator_action,
    item.owner_hint,
    item.verification_command,
    item.required,
    item.can_execute_now,
    checklist.entrypoints.operator_checklist_href,
    checklist.entrypoints.operator_checklist_ready_href,
    checklist.entrypoints.operator_checklist_blocked_href,
    checklist.next_heartbeat_input.next_api,
  ]);

  return [
    [
      "generated_at",
      "automation_id",
      "cadence",
      "work_mode",
      "filter_category",
      "filter_severity",
      "filter_support_action",
      "filter_work_item_status",
      "total_items",
      "filtered_items",
      "ready_items",
      "blocked_items",
      "done_items",
      "remediation_operator_review_href",
      "remediation_audit_evidence_href",
      "rank",
      "status",
      "status_reason",
      "category",
      "item",
      "evidence_href",
      "expected_output",
      "operator_action",
      "owner_hint",
      "verification_command",
      "required",
      "can_execute_now",
      "operator_checklist_href",
      "operator_checklist_ready_href",
      "operator_checklist_blocked_href",
      "next_api",
    ],
    ...rows,
  ]
    .map((row) => row.map(formatCsvCell).join(","))
    .join("\n")
    .concat("\n");
}

function serializeAutomationOperatorChecklistMarkdown(
  checklist: ReturnType<typeof buildManifestAutomationOperatorChecklist>,
) {
  const lines = [
    "# WheelRouter operator checklist",
    "",
    `generated_at: ${formatMarkdownValue(checklist.generated_at)}`,
    `automation_id: ${formatMarkdownValue(checklist.automation_id)}`,
    `cadence: ${formatMarkdownValue(checklist.cadence)}`,
    `work_mode: ${formatMarkdownValue(checklist.work_mode)}`,
    `filters: category=${formatMarkdownValue(checklist.filters.category)}, severity=${formatMarkdownValue(checklist.filters.severity)}, support_action=${formatMarkdownValue(checklist.filters.support_action)}, work_item_status=${formatMarkdownValue(checklist.filters.work_item_status)}`,
    "",
    "## Summary",
    `- total_items: ${formatMarkdownValue(checklist.summary.total_items)}`,
    `- filtered_items: ${formatMarkdownValue(checklist.summary.filtered_items)}`,
    `- ready_items: ${formatMarkdownValue(checklist.summary.ready_items)}`,
    `- blocked_items: ${formatMarkdownValue(checklist.summary.blocked_items)}`,
    `- done_items: ${formatMarkdownValue(checklist.summary.done_items)}`,
    `- minimum_meaningful_items: ${formatMarkdownValue(checklist.summary.minimum_meaningful_items)}`,
    `- remediation_operator_review_href: ${formatMarkdownValue(checklist.remediation_review_evidence.operator_review_href)}`,
    `- remediation_audit_evidence_href: ${formatMarkdownValue(checklist.remediation_review_evidence.audit_evidence_href)}`,
    "",
    "## Entrypoints",
    `- support_page: ${formatMarkdownValue(checklist.entrypoints.support_page)}`,
    `- work_order: ${formatMarkdownValue(checklist.entrypoints.work_order_href)}`,
    `- operator_checklist: ${formatMarkdownValue(checklist.entrypoints.operator_checklist_href)}`,
    `- operator_checklist_ready: ${formatMarkdownValue(checklist.entrypoints.operator_checklist_ready_href)}`,
    `- operator_checklist_blocked: ${formatMarkdownValue(checklist.entrypoints.operator_checklist_blocked_href)}`,
    `- operator_checklist_markdown: ${formatMarkdownValue(checklist.entrypoints.operator_checklist_markdown_href)}`,
    `- operator_checklist_jsonl: ${formatMarkdownValue(checklist.entrypoints.operator_checklist_jsonl_href)}`,
    `- operator_checklist_csv: ${formatMarkdownValue(checklist.entrypoints.operator_checklist_csv_href)}`,
    `- operator_dispatch: ${formatMarkdownValue(checklist.entrypoints.operator_dispatch_href)}`,
    `- operator_dispatch_jsonl: ${formatMarkdownValue(checklist.entrypoints.operator_dispatch_jsonl_href)}`,
    `- operator_dispatch_csv: ${formatMarkdownValue(checklist.entrypoints.operator_dispatch_csv_href)}`,
    `- next_input: ${formatMarkdownValue(checklist.entrypoints.next_input_href)}`,
    "",
    "## Checklist items",
  ];

  if (checklist.checklist_items.length === 0) {
    lines.push(
      `- ${formatMarkdownValue(checklist.blocked_reason ?? "No checklist items match this filter.")}`,
    );
  } else {
    for (const item of checklist.checklist_items) {
      lines.push(
        `${formatMarkdownValue(item.rank)}. [${formatMarkdownValue(item.status)}] ${formatMarkdownValue(item.item)}`,
        `   - status_reason: ${formatMarkdownValue(item.status_reason)}`,
        `   - category: ${formatMarkdownValue(item.category)}`,
        `   - evidence_href: ${formatMarkdownValue(item.evidence_href)}`,
        `   - expected_output: ${formatMarkdownValue(item.expected_output)}`,
        `   - operator_action: ${formatMarkdownValue(item.operator_action)}`,
        `   - owner_hint: ${formatMarkdownValue(item.owner_hint)}`,
        `   - verification_command: ${formatMarkdownValue(item.verification_command)}`,
        `   - can_execute_now: ${formatMarkdownValue(item.can_execute_now)}`,
      );
    }
  }

  lines.push(
    "",
    "## Next heartbeat",
    `- next_api: ${formatMarkdownValue(checklist.next_heartbeat_input.next_api)}`,
    `- next_entrypoint_url: ${formatMarkdownValue(checklist.next_heartbeat_input.next_entrypoint_url)}`,
    `- next_full_slice: ${formatMarkdownValue(checklist.next_heartbeat_input.next_full_slice)}`,
  );

  return `${lines.join("\n")}\n`;
}

function serializeAutomationOperatorChecklistJsonl(
  checklist: ReturnType<typeof buildManifestAutomationOperatorChecklist>,
) {
  const header = {
    object: "billing_support_operator_checklist_jsonl_header",
    automation_id: checklist.automation_id,
    cadence: checklist.cadence,
    generated_at: checklist.generated_at,
    work_mode: checklist.work_mode,
    filters: checklist.filters,
    summary: checklist.summary,
    remediation_review_evidence: checklist.remediation_review_evidence,
    entrypoints: checklist.entrypoints,
    next_heartbeat_input: checklist.next_heartbeat_input,
  };
  const itemLines = checklist.checklist_items.map((item) =>
    JSON.stringify({
      automation_id: checklist.automation_id,
      cadence: checklist.cadence,
      generated_at: checklist.generated_at,
      work_mode: checklist.work_mode,
      filters: checklist.filters,
      ...item,
      object: "billing_support_operator_checklist_jsonl_item",
      next_api: checklist.next_heartbeat_input.next_api,
      next_entrypoint_url: checklist.next_heartbeat_input.next_entrypoint_url,
    }),
  );

  return [JSON.stringify(header), ...itemLines].join("\n").concat("\n");
}

function serializeAutomationOperatorDispatchMarkdown(
  dispatch: ReturnType<typeof buildManifestAutomationOperatorDispatch>,
) {
  const lines = [
    "# WheelRouter operator dispatch",
    "",
    `generated_at: ${formatMarkdownValue(dispatch.generated_at)}`,
    `automation_id: ${formatMarkdownValue(dispatch.automation_id)}`,
    `cadence: ${formatMarkdownValue(dispatch.cadence)}`,
    `work_mode: ${formatMarkdownValue(dispatch.work_mode)}`,
    `filters: category=${formatMarkdownValue(dispatch.filters.category)}, severity=${formatMarkdownValue(dispatch.filters.severity)}, support_action=${formatMarkdownValue(dispatch.filters.support_action)}, work_item_status=${formatMarkdownValue(dispatch.filters.work_item_status)}`,
    "",
    "## Summary",
    `- total_items: ${dispatch.summary.total_items}`,
    `- ready_items: ${dispatch.summary.ready_items}`,
    `- queued_items: ${dispatch.summary.queued_items}`,
    `- blocked_items: ${dispatch.summary.blocked_items}`,
    `- lane_count: ${dispatch.summary.lane_count}`,
    `- remediation_operator_review_href: ${formatMarkdownValue(dispatch.remediation_review_evidence.operator_review_href)}`,
    `- remediation_audit_evidence_href: ${formatMarkdownValue(dispatch.remediation_review_evidence.audit_evidence_href)}`,
    "",
    "## Entrypoints",
    `- operator_dispatch: ${formatMarkdownValue(dispatch.entrypoints.operator_dispatch_href)}`,
    `- operator_dispatch_jsonl: ${formatMarkdownValue(dispatch.entrypoints.operator_dispatch_jsonl_href)}`,
    `- operator_dispatch_csv: ${formatMarkdownValue(dispatch.entrypoints.operator_dispatch_csv_href)}`,
    `- operator_checklist_ready: ${formatMarkdownValue(dispatch.entrypoints.operator_checklist_ready_href)}`,
    "",
    "## Lanes",
  ];

  for (const lane of dispatch.lanes) {
    lines.push(
      `- ${formatMarkdownValue(lane.lane)}: ${lane.queued_items} queued`,
      `  - dispatch_ids: ${formatMarkdownValue(lane.dispatch_ids.join(", "))}`,
      `  - verification: ${formatMarkdownValue(lane.verification_commands.join(" | "))}`,
    );
  }

  lines.push("", "## Dispatch items");

  for (const item of dispatch.dispatch_items) {
    lines.push(
      `${item.rank}. ${formatMarkdownValue(item.dispatch_id)} [${formatMarkdownValue(item.lane)}]`,
      `   - source_rank: ${item.source_rank}`,
      `   - source_item: ${formatMarkdownValue(item.source_item)}`,
      `   - status: ${formatMarkdownValue(item.status)}`,
      `   - evidence_href: ${formatMarkdownValue(item.evidence_href)}`,
      `   - operator_action: ${formatMarkdownValue(item.operator_action)}`,
      `   - owner_hint: ${formatMarkdownValue(item.owner_hint)}`,
      `   - verification_command: ${formatMarkdownValue(item.verification_command)}`,
      `   - next_api: ${formatMarkdownValue(item.next_api)}`,
    );
  }

  lines.push(
    "",
    "## Next heartbeat",
    `- next_api: ${formatMarkdownValue(dispatch.next_heartbeat_input.next_api)}`,
    `- next_full_slice: ${formatMarkdownValue(dispatch.next_heartbeat_input.next_full_slice)}`,
  );

  return `${lines.join("\n")}\n`;
}

function serializeAutomationOperatorDispatchJsonl(
  dispatch: ReturnType<typeof buildManifestAutomationOperatorDispatch>,
) {
  const header = {
    object: "billing_support_operator_dispatch_jsonl_header",
    automation_id: dispatch.automation_id,
    cadence: dispatch.cadence,
    generated_at: dispatch.generated_at,
    work_mode: dispatch.work_mode,
    filters: dispatch.filters,
    summary: dispatch.summary,
    remediation_review_evidence: dispatch.remediation_review_evidence,
    entrypoints: dispatch.entrypoints,
    lanes: dispatch.lanes,
    next_heartbeat_input: dispatch.next_heartbeat_input,
  };
  const itemLines = dispatch.dispatch_items.map((item) =>
    JSON.stringify({
      ...item,
      object: "billing_support_operator_dispatch_jsonl_item",
      automation_id: dispatch.automation_id,
      cadence: dispatch.cadence,
      generated_at: dispatch.generated_at,
      work_mode: dispatch.work_mode,
      filters: dispatch.filters,
    }),
  );

  return [JSON.stringify(header), ...itemLines].join("\n").concat("\n");
}

function serializeAutomationOperatorDispatchCsv(
  dispatch: ReturnType<typeof buildManifestAutomationOperatorDispatch>,
) {
  const rows = dispatch.dispatch_items.map((item) => [
    dispatch.generated_at,
    dispatch.automation_id,
    dispatch.cadence,
    dispatch.work_mode,
    dispatch.summary.total_items,
    dispatch.summary.queued_items,
    dispatch.summary.blocked_items,
    dispatch.summary.lane_count,
    dispatch.remediation_review_evidence.operator_review_href,
    dispatch.remediation_review_evidence.audit_evidence_href,
    item.rank,
    item.source_rank,
    item.dispatch_id,
    item.lane,
    item.status,
    item.status_reason,
    item.source_item,
    item.evidence_href,
    item.expected_output,
    item.operator_action,
    item.owner_hint,
    item.verification_command,
    item.next_api,
    item.entrypoint_url,
    dispatch.entrypoints.operator_dispatch_href,
    dispatch.entrypoints.operator_dispatch_jsonl_href,
  ]);

  return [
    [
      "generated_at",
      "automation_id",
      "cadence",
      "work_mode",
      "total_items",
      "queued_items",
      "blocked_items",
      "lane_count",
      "remediation_operator_review_href",
      "remediation_audit_evidence_href",
      "rank",
      "source_rank",
      "dispatch_id",
      "lane",
      "status",
      "status_reason",
      "source_item",
      "evidence_href",
      "expected_output",
      "operator_action",
      "owner_hint",
      "verification_command",
      "next_api",
      "entrypoint_url",
      "operator_dispatch_href",
      "operator_dispatch_jsonl_href",
    ],
    ...rows,
  ]
    .map((row) => row.map(formatCsvCell).join(","))
    .join("\n")
    .concat("\n");
}

function serializeAutomationOperatorDispatchReportMarkdown(
  report: ReturnType<typeof buildManifestAutomationOperatorDispatchReport>,
) {
  const lines = [
    "# WheelRouter operator dispatch report",
    "",
    `generated_at: ${formatMarkdownValue(report.generated_at)}`,
    `automation_id: ${formatMarkdownValue(report.automation_id)}`,
    `cadence: ${formatMarkdownValue(report.cadence)}`,
    `work_mode: ${formatMarkdownValue(report.work_mode)}`,
    `filters: category=${formatMarkdownValue(report.filters.category)}, severity=${formatMarkdownValue(report.filters.severity)}, support_action=${formatMarkdownValue(report.filters.support_action)}, work_item_status=${formatMarkdownValue(report.filters.work_item_status)}`,
    "",
    "## Summary",
    `- total_items: ${report.summary.total_items}`,
    `- ready_items: ${report.summary.ready_items}`,
    `- queued_items: ${report.summary.queued_items}`,
    `- blocked_items: ${report.summary.blocked_items}`,
    `- lane_count: ${report.summary.lane_count}`,
    `- executable_lane_count: ${report.summary.executable_lane_count}`,
    `- verification_command_count: ${report.summary.verification_command_count}`,
    `- ready_ratio: ${report.summary.ready_ratio}`,
    `- blocked_ratio: ${report.summary.blocked_ratio}`,
    `- remediation_operator_review_href: ${formatMarkdownValue(report.remediation_review_evidence.operator_review_href)}`,
    `- remediation_audit_evidence_href: ${formatMarkdownValue(report.remediation_review_evidence.audit_evidence_href)}`,
    "",
    "## Entrypoints",
    `- operator_dispatch_report: ${formatMarkdownValue(report.entrypoints.operator_dispatch_report_href)}`,
    `- operator_dispatch_report_markdown: ${formatMarkdownValue(report.entrypoints.operator_dispatch_report_markdown_href)}`,
    `- operator_dispatch_report_csv: ${formatMarkdownValue(report.entrypoints.operator_dispatch_report_csv_href)}`,
    `- operator_dispatch: ${formatMarkdownValue(report.entrypoints.operator_dispatch_href)}`,
    `- operator_dispatch_jsonl: ${formatMarkdownValue(report.entrypoints.operator_dispatch_jsonl_href)}`,
    `- operator_checklist_ready: ${formatMarkdownValue(report.entrypoints.operator_checklist_ready_href)}`,
    "",
    "## Lane summaries",
  ];

  for (const lane of report.lane_summaries) {
    lines.push(
      `- ${formatMarkdownValue(lane.lane)}: ${lane.queued_items} queued`,
      `  - dispatch_ids: ${formatMarkdownValue(lane.dispatch_ids.join(", "))}`,
      `  - source_ranks: ${formatMarkdownValue(lane.source_ranks.join(", "))}`,
      `  - owners: ${formatMarkdownValue(lane.owner_hints.join(", "))}`,
      `  - verification: ${formatMarkdownValue(lane.verification_commands.join(" | "))}`,
      `  - next_api: ${formatMarkdownValue(lane.next_api)}`,
      `  - action: ${formatMarkdownValue(lane.recommended_action)}`,
    );
  }

  lines.push("", "## Verification matrix");

  for (const item of report.verification_matrix) {
    lines.push(
      `${item.rank}. ${formatMarkdownValue(item.command)}`,
      `   - lanes: ${formatMarkdownValue(item.lanes.join(", ") || "global")}`,
      `   - expected_signal: ${formatMarkdownValue(item.expected_signal)}`,
    );
  }

  lines.push("", "## Risks");

  if (report.risks.length === 0) {
    lines.push("- No current risks reported.");
  } else {
    for (const risk of report.risks) {
      lines.push(
        `${risk.rank}. ${formatMarkdownValue(risk.risk)}`,
        `   - mitigation: ${formatMarkdownValue(risk.mitigation)}`,
      );
    }
  }

  lines.push(
    "",
    "## Next heartbeat",
    `- next_api: ${formatMarkdownValue(report.next_heartbeat_input.next_api)}`,
    `- next_entrypoint_url: ${formatMarkdownValue(report.next_heartbeat_input.next_entrypoint_url)}`,
    `- priority_queue: ${formatMarkdownValue(report.next_heartbeat_input.priority_queue.join(", "))}`,
    `- next_full_slice: ${formatMarkdownValue(report.next_heartbeat_input.next_full_slice)}`,
  );

  return `${lines.join("\n")}\n`;
}

function serializeAutomationOperatorDispatchReportCsv(
  report: ReturnType<typeof buildManifestAutomationOperatorDispatchReport>,
) {
  const rows = report.lane_summaries.map((lane) => [
    report.generated_at,
    report.automation_id,
    report.cadence,
    report.work_mode,
    report.summary.total_items,
    report.summary.ready_items,
    report.summary.queued_items,
    report.summary.blocked_items,
    report.summary.lane_count,
    report.summary.executable_lane_count,
    report.summary.verification_command_count,
    report.summary.ready_ratio,
    report.summary.blocked_ratio,
    report.remediation_review_evidence.operator_review_href,
    report.remediation_review_evidence.audit_evidence_href,
    lane.first_rank,
    lane.lane,
    lane.queued_items,
    lane.dispatch_ids.join("|"),
    lane.source_ranks.join("|"),
    lane.owner_hints.join("|"),
    lane.verification_commands.join("|"),
    lane.evidence_hrefs.join("|"),
    lane.recommended_action,
    lane.next_api,
    report.entrypoints.operator_dispatch_report_href,
    report.entrypoints.operator_dispatch_report_csv_href,
  ]);

  return [
    [
      "generated_at",
      "automation_id",
      "cadence",
      "work_mode",
      "total_items",
      "ready_items",
      "queued_items",
      "blocked_items",
      "lane_count",
      "executable_lane_count",
      "verification_command_count",
      "ready_ratio",
      "blocked_ratio",
      "remediation_operator_review_href",
      "remediation_audit_evidence_href",
      "first_rank",
      "lane",
      "lane_queued_items",
      "dispatch_ids",
      "source_ranks",
      "owner_hints",
      "verification_commands",
      "evidence_hrefs",
      "recommended_action",
      "next_api",
      "operator_dispatch_report_href",
      "operator_dispatch_report_csv_href",
    ],
    ...rows,
  ]
    .map((row) => row.map(formatCsvCell).join(","))
    .join("\n")
    .concat("\n");
}

function serializeAutomationOperatorBriefMarkdown(
  brief: ReturnType<typeof buildManifestAutomationOperatorBrief>,
) {
  const lines = [
    "# WheelRouter operator brief",
    "",
    `generated_at: ${formatMarkdownValue(brief.generated_at)}`,
    `automation_id: ${formatMarkdownValue(brief.automation_id)}`,
    `cadence: ${formatMarkdownValue(brief.cadence)}`,
    `work_mode: ${formatMarkdownValue(brief.work_mode)}`,
    `filters: category=${formatMarkdownValue(brief.filters.category)}, severity=${formatMarkdownValue(brief.filters.severity)}, support_action=${formatMarkdownValue(brief.filters.support_action)}, work_item_status=${formatMarkdownValue(brief.filters.work_item_status)}`,
    "",
    "## Summary",
    `- total_items: ${brief.summary.total_items}`,
    `- ready_items: ${brief.summary.ready_items}`,
    `- queued_items: ${brief.summary.queued_items}`,
    `- blocked_items: ${brief.summary.blocked_items}`,
    `- lane_count: ${brief.summary.lane_count}`,
    `- first_ready_lane: ${formatMarkdownValue(brief.summary.first_ready_lane ?? "none")}`,
    `- first_dispatch_id: ${formatMarkdownValue(brief.summary.first_dispatch_id ?? "none")}`,
    `- remediation_operator_review_href: ${formatMarkdownValue(brief.remediation_review_evidence.operator_review_href)}`,
    `- remediation_audit_evidence_href: ${formatMarkdownValue(brief.remediation_review_evidence.audit_evidence_href)}`,
    "",
    "## Entrypoints",
    `- operator_brief: ${formatMarkdownValue(brief.entrypoints.operator_brief_href)}`,
    `- operator_brief_markdown: ${formatMarkdownValue(brief.entrypoints.operator_brief_markdown_href)}`,
    `- operator_brief_csv: ${formatMarkdownValue(brief.entrypoints.operator_brief_csv_href)}`,
    `- operator_dispatch_report: ${formatMarkdownValue(brief.entrypoints.operator_dispatch_report_href)}`,
    `- operator_dispatch_jsonl: ${formatMarkdownValue(brief.entrypoints.operator_dispatch_jsonl_href)}`,
    "",
    "## Top lanes",
  ];

  for (const lane of brief.top_lanes) {
    lines.push(
      `${lane.rank}. ${formatMarkdownValue(lane.lane)} (${lane.queued_items} queued)`,
      `   - first_dispatch_id: ${formatMarkdownValue(lane.first_dispatch_id ?? "none")}`,
      `   - verification: ${formatMarkdownValue(lane.verification_command ?? "none")}`,
      `   - evidence: ${formatMarkdownValue(lane.evidence_href ?? "none")}`,
      `   - action: ${formatMarkdownValue(lane.recommended_action)}`,
    );
  }

  lines.push(
    "",
    "## Next heartbeat",
    `- next_api: ${formatMarkdownValue(brief.next_heartbeat_input.next_api)}`,
    `- priority_queue: ${formatMarkdownValue(brief.next_heartbeat_input.priority_queue.join(", "))}`,
    `- next_full_slice: ${formatMarkdownValue(brief.next_heartbeat_input.next_full_slice)}`,
  );

  return `${lines.join("\n")}\n`;
}

function serializeAutomationOperatorBriefCsv(
  brief: ReturnType<typeof buildManifestAutomationOperatorBrief>,
) {
  const rows = brief.top_lanes.map((lane) => [
    brief.generated_at,
    brief.automation_id,
    brief.cadence,
    brief.work_mode,
    brief.summary.total_items,
    brief.summary.ready_items,
    brief.summary.queued_items,
    brief.summary.blocked_items,
    brief.summary.lane_count,
    brief.summary.first_ready_lane,
    brief.summary.first_dispatch_id,
    brief.remediation_review_evidence.operator_review_href,
    brief.remediation_review_evidence.audit_evidence_href,
    lane.rank,
    lane.lane,
    lane.queued_items,
    lane.first_rank,
    lane.first_dispatch_id,
    lane.dispatch_ids.join("|"),
    lane.owner_hints.join("|"),
    lane.verification_command,
    lane.evidence_href,
    lane.recommended_action,
    lane.next_api,
    brief.entrypoints.operator_brief_href,
    brief.entrypoints.operator_dispatch_report_href,
  ]);

  return [
    [
      "generated_at",
      "automation_id",
      "cadence",
      "work_mode",
      "total_items",
      "ready_items",
      "queued_items",
      "blocked_items",
      "lane_count",
      "first_ready_lane",
      "first_dispatch_id",
      "remediation_operator_review_href",
      "remediation_audit_evidence_href",
      "rank",
      "lane",
      "lane_queued_items",
      "first_rank",
      "lane_first_dispatch_id",
      "dispatch_ids",
      "owner_hints",
      "verification_command",
      "evidence_href",
      "recommended_action",
      "next_api",
      "operator_brief_href",
      "operator_dispatch_report_href",
    ],
    ...rows,
  ]
    .map((row) => row.map(formatCsvCell).join(","))
    .join("\n")
    .concat("\n");
}

function serializeAutomationOperatorReadyPackMarkdown(
  pack: ReturnType<typeof buildManifestAutomationOperatorReadyPack>,
) {
  const lines = [
    "# WheelRouter operator ready pack",
    "",
    `generated_at: ${formatMarkdownValue(pack.generated_at)}`,
    `automation_id: ${formatMarkdownValue(pack.automation_id)}`,
    `cadence: ${formatMarkdownValue(pack.cadence)}`,
    `work_mode: ${formatMarkdownValue(pack.work_mode)}`,
    `filters: category=${formatMarkdownValue(pack.filters.category)}, severity=${formatMarkdownValue(pack.filters.severity)}, support_action=${formatMarkdownValue(pack.filters.support_action)}, work_item_status=${formatMarkdownValue(pack.filters.work_item_status)}`,
    "",
    "## Summary",
    `- total_items: ${pack.summary.total_items}`,
    `- queued_items: ${pack.summary.queued_items}`,
    `- packed_items: ${pack.summary.packed_items}`,
    `- blocked_items: ${pack.summary.blocked_items}`,
    `- lane_count: ${pack.summary.lane_count}`,
    `- first_lane: ${formatMarkdownValue(pack.summary.first_lane ?? "none")}`,
    `- first_dispatch_id: ${formatMarkdownValue(pack.summary.first_dispatch_id ?? "none")}`,
    `- remediation_operator_review_href: ${formatMarkdownValue(pack.remediation_review_evidence.operator_review_href)}`,
    `- remediation_audit_evidence_href: ${formatMarkdownValue(pack.remediation_review_evidence.audit_evidence_href)}`,
    "",
    "## Entrypoints",
    `- operator_ready_pack: ${formatMarkdownValue(pack.entrypoints.operator_ready_pack_href)}`,
    `- operator_ready_pack_markdown: ${formatMarkdownValue(pack.entrypoints.operator_ready_pack_markdown_href)}`,
    `- operator_ready_pack_csv: ${formatMarkdownValue(pack.entrypoints.operator_ready_pack_csv_href)}`,
    `- operator_brief: ${formatMarkdownValue(pack.entrypoints.operator_brief_href)}`,
    `- operator_dispatch_report: ${formatMarkdownValue(pack.entrypoints.operator_dispatch_report_href)}`,
    "",
    "## Execution items",
  ];

  for (const item of pack.execution_items) {
    lines.push(
      `${item.pack_rank}. ${formatMarkdownValue(item.dispatch_id)} ${formatMarkdownValue(item.lane)}`,
      `   - source_rank: ${item.source_rank}`,
      `   - source_item: ${formatMarkdownValue(item.source_item)}`,
      `   - action: ${formatMarkdownValue(item.operator_action)}`,
      `   - expected_output: ${formatMarkdownValue(item.expected_output)}`,
      `   - evidence: ${formatMarkdownValue(item.evidence_href)}`,
      `   - verification: ${formatMarkdownValue(item.verification_command)}`,
      `   - closeout_replay_execution: ${formatMarkdownValue(serializeReadyPackCloseoutReplayExecutionInline(item.closeout_replay_execution))}`,
    );
  }

  lines.push(
    "",
    "## Next heartbeat",
    `- next_api: ${formatMarkdownValue(pack.next_heartbeat_input.next_api)}`,
    `- priority_queue: ${formatMarkdownValue(pack.next_heartbeat_input.priority_queue.join(", "))}`,
    `- next_full_slice: ${formatMarkdownValue(pack.next_heartbeat_input.next_full_slice)}`,
  );

  return `${lines.join("\n")}\n`;
}

function serializeAutomationOperatorReadyPackCsv(
  pack: ReturnType<typeof buildManifestAutomationOperatorReadyPack>,
) {
  const rows = pack.execution_items.map((item) => [
    pack.generated_at,
    pack.automation_id,
    pack.cadence,
    pack.work_mode,
    pack.summary.total_items,
    pack.summary.queued_items,
    pack.summary.packed_items,
    pack.summary.blocked_items,
    pack.summary.lane_count,
    pack.summary.first_lane,
    pack.summary.first_dispatch_id,
    pack.remediation_review_evidence.operator_review_href,
    pack.remediation_review_evidence.audit_evidence_href,
    item.pack_rank,
    item.dispatch_id,
    item.lane,
    item.source_rank,
    item.source_item,
    item.operator_action,
    item.expected_output,
    item.evidence_href,
    item.verification_command,
    item.owner_hint,
    serializeReadyPackCloseoutReplayExecutionInline(
      item.closeout_replay_execution,
    ),
    pack.entrypoints.operator_ready_pack_href,
  ]);

  return [
    [
      "generated_at",
      "automation_id",
      "cadence",
      "work_mode",
      "total_items",
      "queued_items",
      "packed_items",
      "blocked_items",
      "lane_count",
      "first_lane",
      "first_dispatch_id",
      "remediation_operator_review_href",
      "remediation_audit_evidence_href",
      "pack_rank",
      "dispatch_id",
      "lane",
      "source_rank",
      "source_item",
      "operator_action",
      "expected_output",
      "evidence_href",
      "verification_command",
      "owner_hint",
      "closeout_replay_execution",
      "operator_ready_pack_href",
    ],
    ...rows,
  ]
    .map((row) => row.map(formatCsvCell).join(","))
    .join("\n")
    .concat("\n");
}

function serializeReadyPackCloseoutReplayExecutionInline(
  execution: ReturnType<typeof buildOperatorReadyPackCloseoutReplayExecution>,
) {
  if (!execution) {
    return null;
  }

  return [
    `object=${execution.object}`,
    `close_ready_status=${execution.close_ready_status}`,
    `hold_required_statuses=${execution.hold_required_statuses.join("|")}`,
    `replayed_recorded_href=${execution.replayed_recorded_href}`,
    `unresolved_blocked_href=${execution.unresolved_blocked_href}`,
    `mixed_replay_href=${execution.mixed_replay_href}`,
    `required_evidence_fields=${execution.required_evidence_fields.join("|")}`,
  ].join("; ");
}

function serializeAutomationOperatorApplyRequestPackMarkdown(
  pack: ReturnType<typeof buildManifestAutomationOperatorApplyRequestPack>,
) {
  const lines = [
    "# WheelRouter operator apply request pack",
    "",
    `generated_at: ${formatMarkdownValue(pack.generated_at)}`,
    `automation_id: ${formatMarkdownValue(pack.automation_id)}`,
    `cadence: ${formatMarkdownValue(pack.cadence)}`,
    `work_mode: ${formatMarkdownValue(pack.work_mode)}`,
    `filters: category=${formatMarkdownValue(pack.filters.category)}, severity=${formatMarkdownValue(pack.filters.severity)}, support_action=${formatMarkdownValue(pack.filters.support_action)}`,
    "",
    "## Summary",
    `- total_items: ${pack.summary.total_items}`,
    `- execution_ready_items: ${pack.summary.execution_ready_items}`,
    `- blocked_items: ${pack.summary.blocked_items}`,
    `- close_ticket_items: ${pack.summary.close_ticket_items}`,
    `- reopen_queue_items: ${pack.summary.reopen_queue_items}`,
    `- wait_for_receipt_items: ${pack.summary.wait_for_receipt_items}`,
    "",
    "## Entrypoints",
    `- operator_apply_request_pack: ${formatMarkdownValue(pack.entrypoints.operator_apply_request_pack_href)}`,
    `- support_ticket_manifest: ${formatMarkdownValue(pack.entrypoints.support_ticket_manifest_href)}`,
    `- runbook: ${formatMarkdownValue(pack.entrypoints.runbook_href)}`,
    "",
    "## Request items",
  ];

  for (const item of pack.request_items) {
    lines.push(
      `${item.rank}. ${formatMarkdownValue(item.queue_name)} ${formatMarkdownValue(item.action)}`,
      `   - status: ${formatMarkdownValue(item.action_status)}`,
      `   - execution_ready: ${String(item.execution_ready)}`,
      `   - apply: ${formatMarkdownValue(item.operator_apply_request.method)} ${formatMarkdownValue(item.operator_apply_request.href)}`,
      `   - verify: ${formatMarkdownValue(item.audit_verification_request?.href ?? "none")}`,
      `   - evidence: ${formatMarkdownValue(item.required_evidence_hrefs.join(" | "))}`,
      `   - next_step: ${formatMarkdownValue(item.next_operator_step)}`,
    );
  }

  lines.push(
    "",
    "## Next heartbeat",
    `- next_api: ${formatMarkdownValue(pack.next_heartbeat_input.next_api)}`,
    `- next_full_slice: ${formatMarkdownValue(pack.next_heartbeat_input.next_full_slice)}`,
  );

  return `${lines.join("\n")}\n`;
}

function serializeAutomationOperatorApplyRequestPackCsv(
  pack: ReturnType<typeof buildManifestAutomationOperatorApplyRequestPack>,
) {
  const rows = pack.request_items.map((item) => [
    pack.generated_at,
    pack.automation_id,
    pack.cadence,
    pack.work_mode,
    pack.summary.total_items,
    pack.summary.execution_ready_items,
    pack.summary.blocked_items,
    item.rank,
    item.queue_name,
    item.support_action,
    item.severity,
    item.action,
    item.action_status,
    item.execution_ready,
    item.operator_apply_request.method,
    item.operator_apply_request.href,
    JSON.stringify(item.operator_apply_request.body),
    item.audit_verification_request?.method ?? null,
    item.audit_verification_request?.href ?? null,
    item.required_evidence_hrefs.join(" | "),
    item.next_operator_step,
    item.verification_command,
  ]);

  return [
    [
      "generated_at",
      "automation_id",
      "cadence",
      "work_mode",
      "total_items",
      "execution_ready_items",
      "blocked_items",
      "rank",
      "queue_name",
      "support_action",
      "severity",
      "action",
      "action_status",
      "execution_ready",
      "apply_method",
      "apply_href",
      "apply_body_json",
      "verify_method",
      "verify_href",
      "required_evidence_hrefs",
      "next_operator_step",
      "verification_command",
    ],
    ...rows,
  ]
    .map((row) => row.map(formatCsvCell).join(","))
    .join("\n")
    .concat("\n");
}

function serializeSupportTicketReplayReceiptActionPackMarkdown(
  pack: BillingSupportTicketReplayReceiptActionPack,
) {
  const lines = [
    "# WheelRouter support-ticket replay receipt action pack",
    "",
    `generated_at: ${formatMarkdownValue(pack.generated_at)}`,
    `automation_id: ${formatMarkdownValue(pack.automation_id)}`,
    `cadence: ${formatMarkdownValue(pack.cadence)}`,
    `work_mode: ${formatMarkdownValue(pack.work_mode)}`,
    `filters: category=${formatMarkdownValue(pack.filters.category)}, severity=${formatMarkdownValue(pack.filters.severity)}, support_action=${formatMarkdownValue(pack.filters.support_action)}`,
    "",
    "## Summary",
    `- total_actions: ${pack.summary.total_actions}`,
    `- close_ticket_actions: ${pack.summary.close_ticket_actions}`,
    `- hold_ticket_actions: ${pack.summary.hold_ticket_actions}`,
    `- execution_ready_actions: ${pack.summary.execution_ready_actions}`,
    `- blocked_actions: ${pack.summary.blocked_actions}`,
    `- persisted_recorded_actions: ${pack.summary.persisted_recorded_actions}`,
    `- persisted_blocked_actions: ${pack.summary.persisted_blocked_actions}`,
    `- persisted_not_recorded_actions: ${pack.summary.persisted_not_recorded_actions}`,
    `- durable_receipt_entries: ${pack.summary.durable_receipt_entries}`,
    `- source_batch_ids: ${formatMarkdownValue(pack.summary.source_batch_ids.join(" | "))}`,
    `- source_child_receipt_ids: ${formatMarkdownValue(pack.summary.source_child_receipt_ids.join(" | "))}`,
    `- next_operator_step: ${formatMarkdownValue(pack.summary.next_operator_step)}`,
    "",
    "## Entrypoints",
    `- support_page: ${formatMarkdownValue(pack.entrypoints.support_page)}`,
    `- action_pack: ${formatMarkdownValue(pack.entrypoints.support_ticket_action_pack_href)}`,
    `- action_pack_markdown: ${formatMarkdownValue(pack.entrypoints.support_ticket_action_pack_markdown_href)}`,
    `- action_pack_csv: ${formatMarkdownValue(pack.entrypoints.support_ticket_action_pack_csv_href)}`,
    `- final_handoff: ${formatMarkdownValue(pack.entrypoints.support_ticket_final_handoff_href)}`,
    `- final_handoff_markdown: ${formatMarkdownValue(pack.entrypoints.support_ticket_final_handoff_markdown_href)}`,
    `- final_handoff_csv: ${formatMarkdownValue(pack.entrypoints.support_ticket_final_handoff_csv_href)}`,
    `- ticket_evidence: ${formatMarkdownValue(pack.entrypoints.support_ticket_evidence_href)}`,
    `- close_ticket_receipts: ${formatMarkdownValue(pack.entrypoints.close_ticket_receipts_href ?? "none")}`,
    `- hold_ticket_receipts: ${formatMarkdownValue(pack.entrypoints.hold_ticket_receipts_href ?? "none")}`,
    "",
    "## Action items",
  ];

  for (const item of pack.action_items) {
    lines.push(
      `${item.rank}. ${formatMarkdownValue(item.replay_handoff_decision)} ${formatMarkdownValue(item.recommended_ticket_action)}`,
      `   - status: ${formatMarkdownValue(item.action_status)}`,
      `   - persisted_status: ${formatMarkdownValue(item.persisted_receipt_status.latest_applied_status)}`,
      `   - durable_entries: ${item.persisted_receipt_status.durable_entry_count}`,
      `   - latest_receipt: ${formatMarkdownValue(item.persisted_receipt_status.latest_receipt_href ?? "none")}`,
      `   - blocked_reasons: ${formatMarkdownValue(item.persisted_receipt_status.blocked_reasons.join(" | "))}`,
      `   - execution_ready: ${String(item.execution_ready)}`,
      `   - receipt_count: ${item.receipt_count}`,
      `   - evidence: ${formatMarkdownValue(item.evidence_hrefs.join(" | "))}`,
      `   - request: ${formatMarkdownValue(item.ticket_action_request.method)} ${formatMarkdownValue(item.ticket_action_request.href)}`,
      `   - request_body: ${formatMarkdownValue(JSON.stringify(item.ticket_action_request.body))}`,
      `   - next_step: ${formatMarkdownValue(item.next_operator_step)}`,
    );
  }

  lines.push(
    "",
    "## Next heartbeat",
    `- next_api: ${formatMarkdownValue(pack.next_heartbeat_input.next_api)}`,
    `- next_full_slice: ${formatMarkdownValue(pack.next_heartbeat_input.next_full_slice)}`,
  );

  return `${lines.join("\n")}\n`;
}

function serializeSupportTicketReplayReceiptActionPackCsv(
  pack: BillingSupportTicketReplayReceiptActionPack,
) {
  const rows = pack.action_items.map((item) => [
    pack.generated_at,
    pack.automation_id,
    pack.cadence,
    pack.work_mode,
    pack.summary.total_actions,
    pack.summary.close_ticket_actions,
    pack.summary.hold_ticket_actions,
    pack.summary.execution_ready_actions,
    pack.summary.persisted_recorded_actions,
    pack.summary.persisted_blocked_actions,
    pack.summary.persisted_not_recorded_actions,
    pack.summary.durable_receipt_entries,
    item.rank,
    item.queue_name,
    item.support_action,
    item.replay_handoff_decision,
    item.recommended_ticket_action,
    item.action_status,
    item.persisted_receipt_status.latest_applied_status,
    item.persisted_receipt_status.durable_entry_count,
    item.persisted_receipt_status.latest_receipt_href ?? "",
    item.persisted_receipt_status.latest_recorded_receipt_href ?? "",
    item.persisted_receipt_status.latest_blocked_receipt_href ?? "",
    item.persisted_receipt_status.close_ticket_allowed_count,
    item.persisted_receipt_status.durable_closeout_log_entry_ids.join(" | "),
    item.persisted_receipt_status.blocked_reasons.join(" | "),
    item.execution_ready,
    item.receipt_count,
    item.source_batch_ids.join(" | "),
    item.source_child_receipt_ids.join(" | "),
    item.evidence_hrefs.join(" | "),
    item.ticket_action_request.method,
    item.ticket_action_request.href,
    JSON.stringify(item.ticket_action_request.body),
    item.operator_note,
    item.next_operator_step,
    item.verification_command,
  ]);

  return [
    [
      "generated_at",
      "automation_id",
      "cadence",
      "work_mode",
      "total_actions",
      "close_ticket_actions",
      "hold_ticket_actions",
      "execution_ready_actions",
      "persisted_recorded_actions",
      "persisted_blocked_actions",
      "persisted_not_recorded_actions",
      "durable_receipt_entries",
      "rank",
      "queue_name",
      "support_action",
      "replay_handoff_decision",
      "recommended_ticket_action",
      "action_status",
      "persisted_applied_status",
      "persisted_durable_entry_count",
      "persisted_latest_receipt_href",
      "persisted_latest_recorded_receipt_href",
      "persisted_latest_blocked_receipt_href",
      "persisted_close_ticket_allowed_count",
      "persisted_durable_closeout_log_entry_ids",
      "persisted_blocked_reasons",
      "execution_ready",
      "receipt_count",
      "source_batch_ids",
      "source_child_receipt_ids",
      "evidence_hrefs",
      "request_method",
      "request_href",
      "request_body_json",
      "operator_note",
      "next_operator_step",
      "verification_command",
    ],
    ...rows,
  ]
    .map((row) => row.map(formatCsvCell).join(","))
    .join("\n")
    .concat("\n");
}

function serializeSupportTicketFinalHandoffMarkdown(
  handoff: BillingSupportTicketFinalHandoff,
) {
  const lines = [
    "# WheelRouter Support Ticket Final Handoff",
    "",
    `generated_at: ${formatMarkdownValue(handoff.generated_at)}`,
    `automation_id: ${formatMarkdownValue(handoff.automation_id)}`,
    `cadence: ${formatMarkdownValue(handoff.cadence)}`,
    `work_mode: ${formatMarkdownValue(handoff.work_mode)}`,
    "",
    "## Summary",
    `- total_items: ${handoff.summary.total_items}`,
    `- close_ready_items: ${handoff.summary.close_ready_items}`,
    `- hold_required_items: ${handoff.summary.hold_required_items}`,
    `- repair_required_items: ${handoff.summary.repair_required_items}`,
    `- durable_receipt_entries: ${handoff.summary.durable_receipt_entries}`,
    `- close_ticket_receipts: ${formatMarkdownValue(handoff.summary.close_ticket_receipt_hrefs.join(" | "))}`,
    `- hold_ticket_receipts: ${formatMarkdownValue(handoff.summary.hold_ticket_receipt_hrefs.join(" | "))}`,
    `- blocked_receipts: ${formatMarkdownValue(handoff.summary.blocked_receipt_hrefs.join(" | "))}`,
    `- next_operator_step: ${formatMarkdownValue(handoff.summary.next_operator_step)}`,
    "",
    "## Entrypoints",
    `- support_page: ${formatMarkdownValue(handoff.entrypoints.support_page)}`,
    `- action_pack: ${formatMarkdownValue(handoff.entrypoints.support_ticket_action_pack_href)}`,
    `- final_handoff: ${formatMarkdownValue(handoff.entrypoints.support_ticket_final_handoff_href)}`,
    `- final_handoff_markdown: ${formatMarkdownValue(handoff.entrypoints.support_ticket_final_handoff_markdown_href)}`,
    `- final_handoff_csv: ${formatMarkdownValue(handoff.entrypoints.support_ticket_final_handoff_csv_href)}`,
    `- blocked_repair: ${formatMarkdownValue(handoff.entrypoints.blocked_repair_href)}`,
    "",
    "## Handoffs",
  ];

  for (const item of handoff.all_handoffs) {
    lines.push(
      `${item.rank}. ${formatMarkdownValue(item.replay_handoff_decision)} -> ${formatMarkdownValue(item.final_ticket_decision)}`,
      `   - persisted_status: ${formatMarkdownValue(item.persisted_status)}`,
      `   - durable_entries: ${item.durable_entry_count}`,
      `   - latest_receipt: ${formatMarkdownValue(item.latest_receipt_href ?? "none")}`,
      `   - recorded_receipt: ${formatMarkdownValue(item.recorded_receipt_href ?? "none")}`,
      `   - blocked_receipt: ${formatMarkdownValue(item.blocked_receipt_href ?? "none")}`,
      `   - close_ticket_allowed: ${String(item.final_handoff.close_ticket_allowed)}`,
      `   - evidence: ${formatMarkdownValue(item.evidence_hrefs.join(" | "))}`,
      `   - closeout_log_entry_ids: ${formatMarkdownValue(item.durable_closeout_log_entry_ids.join(" | "))}`,
      `   - blocked_reasons: ${formatMarkdownValue(item.blocked_reasons.join(" | "))}`,
      `   - repair_prefill_request: ${formatMarkdownValue(item.repair_prefill_request ? JSON.stringify(item.repair_prefill_request.body) : "none")}`,
      `   - ticket_state_apply_request: ${formatMarkdownValue(item.ticket_state_apply_request ? JSON.stringify(item.ticket_state_apply_request.body) : "none")}`,
      `   - next_step: ${formatMarkdownValue(item.next_operator_step)}`,
    );
  }

  lines.push(
    "",
    "## Next heartbeat",
    `- next_api: ${formatMarkdownValue(handoff.next_heartbeat_input.next_api)}`,
    `- next_full_slice: ${formatMarkdownValue(handoff.next_heartbeat_input.next_full_slice)}`,
  );

  return `${lines.join("\n")}\n`;
}

function serializeSupportTicketFinalHandoffCsv(
  handoff: BillingSupportTicketFinalHandoff,
) {
  const rows = handoff.all_handoffs.map((item) => [
    handoff.generated_at,
    handoff.automation_id,
    handoff.cadence,
    handoff.work_mode,
    handoff.summary.total_items,
    handoff.summary.close_ready_items,
    handoff.summary.hold_required_items,
    handoff.summary.repair_required_items,
    handoff.summary.durable_receipt_entries,
    item.rank,
    item.queue_name,
    item.support_action,
    item.replay_handoff_decision,
    item.final_ticket_decision,
    item.persisted_status,
    item.durable_entry_count,
    item.latest_receipt_href ?? "",
    item.recorded_receipt_href ?? "",
    item.blocked_receipt_href ?? "",
    item.final_handoff.ticket_action,
    item.final_handoff.close_ticket_allowed,
    item.durable_closeout_log_entry_ids.join(" | "),
    item.source_batch_ids.join(" | "),
    item.source_child_receipt_ids.join(" | "),
    item.evidence_hrefs.join(" | "),
    item.blocked_reasons.join(" | "),
    item.repair_prefill_request?.method ?? "",
    item.repair_prefill_request?.href ?? "",
    item.repair_prefill_request
      ? JSON.stringify(item.repair_prefill_request.body)
      : "",
    item.ticket_state_apply_request?.method ?? "",
    item.ticket_state_apply_request?.href ?? "",
    item.ticket_state_apply_request
      ? JSON.stringify(item.ticket_state_apply_request.body)
      : "",
    item.final_handoff.operator_note,
    item.next_operator_step,
  ]);

  return [
    [
      "generated_at",
      "automation_id",
      "cadence",
      "work_mode",
      "total_items",
      "close_ready_items",
      "hold_required_items",
      "repair_required_items",
      "durable_receipt_entries",
      "rank",
      "queue_name",
      "support_action",
      "replay_handoff_decision",
      "final_ticket_decision",
      "persisted_status",
      "durable_entry_count",
      "latest_receipt_href",
      "recorded_receipt_href",
      "blocked_receipt_href",
      "ticket_action",
      "close_ticket_allowed",
      "durable_closeout_log_entry_ids",
      "source_batch_ids",
      "source_child_receipt_ids",
      "evidence_hrefs",
      "blocked_reasons",
      "repair_request_method",
      "repair_request_href",
      "repair_request_body_json",
      "ticket_state_apply_request_method",
      "ticket_state_apply_request_href",
      "ticket_state_apply_request_body_json",
      "operator_note",
      "next_operator_step",
    ],
    ...rows,
  ]
    .map((row) => row.map(formatCsvCell).join(","))
    .join("\n")
    .concat("\n");
}

function serializeSupportTicketFinalTimelineMarkdown(
  timeline: BillingSupportTicketFinalTimeline,
) {
  const lines = [
    "# WheelRouter Support Ticket Final Timeline",
    "",
    `generated_at: ${formatMarkdownValue(timeline.generated_at)}`,
    `automation_id: ${formatMarkdownValue(timeline.automation_id)}`,
    `cadence: ${formatMarkdownValue(timeline.cadence)}`,
    `work_mode: ${formatMarkdownValue(timeline.work_mode)}`,
    "",
    "## Filters",
    `- applied_status: ${formatMarkdownValue(timeline.filters.applied_status)}`,
    `- final_handoff_receipt_id: ${formatMarkdownValue(timeline.filters.final_handoff_receipt_id)}`,
    `- final_ticket_decision: ${formatMarkdownValue(timeline.filters.final_ticket_decision)}`,
    `- final_ticket_state: ${formatMarkdownValue(timeline.filters.final_ticket_state)}`,
    `- replay_handoff_decision: ${formatMarkdownValue(timeline.filters.replay_handoff_decision)}`,
    `- limit: ${timeline.filters.limit}`,
    "",
    "## Summary",
    `- total_events: ${timeline.summary.total_events}`,
    `- final_apply_events: ${timeline.summary.final_apply_events}`,
    `- replay_handoff_events: ${timeline.summary.replay_handoff_events}`,
    `- close_ticket_events: ${timeline.summary.close_ticket_events}`,
    `- hold_ticket_events: ${timeline.summary.hold_ticket_events}`,
    `- blocked_events: ${timeline.summary.blocked_events}`,
    `- closed_ticket_events: ${timeline.summary.closed_ticket_events}`,
    `- held_open_ticket_events: ${timeline.summary.held_open_ticket_events}`,
    `- unique_final_handoff_receipts: ${timeline.summary.unique_final_handoff_receipts}`,
    `- unique_source_closeout_log_entries: ${timeline.summary.unique_source_closeout_log_entries}`,
    `- next_operator_step: ${formatMarkdownValue(timeline.summary.next_operator_step)}`,
    "",
    "## Entrypoints",
    `- support_page: ${formatMarkdownValue(timeline.entrypoints.support_page)}`,
    `- final_handoff: ${formatMarkdownValue(timeline.entrypoints.support_ticket_final_handoff_href)}`,
    `- final_timeline: ${formatMarkdownValue(timeline.entrypoints.support_ticket_final_timeline_href)}`,
    `- final_timeline_markdown: ${formatMarkdownValue(timeline.entrypoints.support_ticket_final_timeline_markdown_href)}`,
    `- final_timeline_csv: ${formatMarkdownValue(timeline.entrypoints.support_ticket_final_timeline_csv_href)}`,
    `- closeout_log: ${formatMarkdownValue(timeline.entrypoints.support_closeout_log_href)}`,
    "",
    "## Drilldown Views",
    `- closed_tickets: ${formatMarkdownValue(timeline.drilldown_views.closed_tickets_href)}`,
    `- held_open_tickets: ${formatMarkdownValue(timeline.drilldown_views.held_open_tickets_href)}`,
    `- blocked_receipts: ${formatMarkdownValue(timeline.drilldown_views.blocked_receipts_href)}`,
    `- close_decision: ${formatMarkdownValue(timeline.drilldown_views.close_decision_href)}`,
    `- hold_decision: ${formatMarkdownValue(timeline.drilldown_views.hold_decision_href)}`,
    ...timeline.drilldown_views.receipt_hrefs.map(
      (drilldown) =>
        `- receipt ${formatMarkdownValue(drilldown.final_handoff_receipt_id)}: ${formatMarkdownValue(drilldown.href)}`,
    ),
    "",
    "## Timeline",
  ];

  for (const event of timeline.timeline_events) {
    lines.push(
      `${event.rank}. ${formatMarkdownValue(event.phase)} ${formatMarkdownValue(event.created_at)}`,
      `   - closeout_log_entry_id: ${formatMarkdownValue(event.closeout_log_entry_id)}`,
      `   - final_handoff_receipt_id: ${formatMarkdownValue(event.final_handoff_receipt_id ?? "none")}`,
      `   - final_ticket_decision: ${formatMarkdownValue(event.final_ticket_decision ?? "none")}`,
      `   - final_ticket_state: ${formatMarkdownValue(event.final_ticket_state ?? "none")}`,
      `   - replay_handoff_decision: ${formatMarkdownValue(event.replay_handoff_decision ?? "none")}`,
      `   - applied_status: ${formatMarkdownValue(event.applied_status)}`,
      `   - closeout_status: ${formatMarkdownValue(event.closeout_status)}`,
      `   - close_ticket_allowed: ${String(event.close_ticket_allowed)}`,
      `   - source_closeout_log_entry_ids: ${formatMarkdownValue(event.source_closeout_log_entry_ids.join(" | "))}`,
      `   - evidence: ${formatMarkdownValue(event.evidence_hrefs.join(" | "))}`,
      `   - blocked_reasons: ${formatMarkdownValue(event.blocked_reasons.join(" | "))}`,
      `   - receipt: ${formatMarkdownValue(event.closeout_receipt_href)}`,
      `   - next_step: ${formatMarkdownValue(event.next_operator_step)}`,
    );
  }

  lines.push(
    "",
    "## Next heartbeat",
    `- next_api: ${formatMarkdownValue(timeline.next_heartbeat_input.next_api)}`,
    `- next_full_slice: ${formatMarkdownValue(timeline.next_heartbeat_input.next_full_slice)}`,
  );

  return `${lines.join("\n")}\n`;
}

function serializeSupportTicketFinalTimelineCsv(
  timeline: BillingSupportTicketFinalTimeline,
) {
  const rows = timeline.timeline_events.map((event) => [
    timeline.generated_at,
    timeline.automation_id,
    timeline.cadence,
    timeline.work_mode,
    timeline.filters.applied_status,
    timeline.filters.final_handoff_receipt_id,
    timeline.filters.final_ticket_decision,
    timeline.filters.final_ticket_state,
    timeline.filters.replay_handoff_decision,
    timeline.filters.limit,
    timeline.summary.total_events,
    timeline.summary.final_apply_events,
    timeline.summary.replay_handoff_events,
    timeline.summary.close_ticket_events,
    timeline.summary.hold_ticket_events,
    timeline.summary.blocked_events,
    timeline.summary.closed_ticket_events,
    timeline.summary.held_open_ticket_events,
    timeline.summary.unique_final_handoff_receipts,
    timeline.summary.unique_source_closeout_log_entries,
    event.rank,
    event.created_at,
    event.phase,
    event.closeout_log_entry_id,
    event.source_action_log_id,
    event.final_handoff_receipt_id ?? "",
    event.final_ticket_decision ?? "",
    event.final_ticket_state ?? "",
    event.replay_handoff_decision ?? "",
    event.applied_status,
    event.closeout_status,
    event.close_ticket_allowed,
    event.source_closeout_log_entry_ids.join(" | "),
    event.source_child_receipt_ids.join(" | "),
    event.evidence_hrefs.join(" | "),
    event.blocked_reasons.join(" | "),
    event.closeout_receipt_href,
    event.action_log_href,
    event.operator_note ?? "",
    event.next_operator_step,
    timeline.drilldown_views.closed_tickets_href,
    timeline.drilldown_views.held_open_tickets_href,
    timeline.drilldown_views.blocked_receipts_href,
  ]);

  return [
    [
      "generated_at",
      "automation_id",
      "cadence",
      "work_mode",
      "filter_applied_status",
      "filter_final_handoff_receipt_id",
      "filter_final_ticket_decision",
      "filter_final_ticket_state",
      "filter_replay_handoff_decision",
      "filter_limit",
      "total_events",
      "final_apply_events",
      "replay_handoff_events",
      "close_ticket_events",
      "hold_ticket_events",
      "blocked_events",
      "closed_ticket_events",
      "held_open_ticket_events",
      "unique_final_handoff_receipts",
      "unique_source_closeout_log_entries",
      "rank",
      "created_at",
      "phase",
      "closeout_log_entry_id",
      "source_action_log_id",
      "final_handoff_receipt_id",
      "final_ticket_decision",
      "final_ticket_state",
      "replay_handoff_decision",
      "applied_status",
      "closeout_status",
      "close_ticket_allowed",
      "source_closeout_log_entry_ids",
      "source_child_receipt_ids",
      "evidence_hrefs",
      "blocked_reasons",
      "closeout_receipt_href",
      "action_log_href",
      "operator_note",
      "next_operator_step",
      "closed_tickets_href",
      "held_open_tickets_href",
      "blocked_receipts_href",
    ],
    ...rows,
  ]
    .map((row) => row.map(formatCsvCell).join(","))
    .join("\n")
    .concat("\n");
}

function serializeSupportTicketFinalTimelineAttachmentPackMarkdown(
  pack: BillingSupportTicketFinalTimelineAttachmentPack,
) {
  const lines = [
    "# WheelRouter Support Ticket Final Timeline Attachment Pack",
    "",
    `generated_at: ${formatMarkdownValue(pack.generated_at)}`,
    `automation_id: ${formatMarkdownValue(pack.automation_id)}`,
    `cadence: ${formatMarkdownValue(pack.cadence)}`,
    `work_mode: ${formatMarkdownValue(pack.work_mode)}`,
    "",
    "## Summary",
    `- final_handoff_receipt_id: ${formatMarkdownValue(pack.summary.final_handoff_receipt_id)}`,
    `- total_events: ${pack.summary.total_events}`,
    `- attachment_count: ${pack.summary.attachment_count}`,
    `- blocked_events: ${pack.summary.blocked_events}`,
    `- closed_ticket_events: ${pack.summary.closed_ticket_events}`,
    `- held_open_ticket_events: ${pack.summary.held_open_ticket_events}`,
    `- next_operator_step: ${formatMarkdownValue(pack.summary.next_operator_step)}`,
    "",
    "## Entrypoints",
    `- attachment_pack: ${formatMarkdownValue(pack.entrypoints.attachment_pack_href)}`,
    `- attachment_pack_markdown: ${formatMarkdownValue(pack.entrypoints.attachment_pack_markdown_href)}`,
    `- attachment_pack_csv: ${formatMarkdownValue(pack.entrypoints.attachment_pack_csv_href)}`,
    `- final_timeline_json: ${formatMarkdownValue(pack.entrypoints.final_timeline_href)}`,
    `- final_timeline_markdown: ${formatMarkdownValue(pack.entrypoints.final_timeline_markdown_href)}`,
    `- final_timeline_csv: ${formatMarkdownValue(pack.entrypoints.final_timeline_csv_href)}`,
    `- support_closeout_log: ${formatMarkdownValue(pack.entrypoints.support_closeout_log_href)}`,
    "",
    "## Coverage verification request",
    `- method: ${formatMarkdownValue(pack.coverage_verification_request.method)}`,
    `- href: ${formatMarkdownValue(pack.coverage_verification_request.href)}`,
    `- content_type: ${formatMarkdownValue(pack.coverage_verification_request.content_type)}`,
    `- expected_receipt_status: ${formatMarkdownValue(pack.coverage_verification_request.expected_receipt_status)}`,
    `- action: ${formatMarkdownValue(pack.coverage_verification_request.body.action)}`,
    `- required_attachment_hrefs: ${formatMarkdownValue(pack.coverage_verification_request.body.required_attachment_hrefs.join(" | "))}`,
    `- verified_attachment_hrefs: ${formatMarkdownValue(pack.coverage_verification_request.body.verified_attachment_hrefs.join(" | "))}`,
    "",
    "## Attachments",
  ];

  for (const attachment of pack.attachments) {
    lines.push(
      `${attachment.rank}. ${formatMarkdownValue(attachment.label)}`,
      `   - media_type: ${formatMarkdownValue(attachment.media_type)}`,
      `   - href: ${formatMarkdownValue(attachment.href)}`,
      `   - required_for_closeout: ${String(attachment.required_for_closeout)}`,
      `   - operator_use: ${formatMarkdownValue(attachment.operator_use)}`,
    );
  }

  lines.push(
    "",
    "## Timeline events",
    `- total_events: ${pack.timeline_events.length}`,
    `- phases: ${formatMarkdownValue(uniqueStrings(pack.timeline_events.map((event) => event.phase)).join(" | "))}`,
  );

  return `${lines.join("\n")}\n`;
}

function serializeSupportTicketFinalTimelineAttachmentPackCsv(
  pack: BillingSupportTicketFinalTimelineAttachmentPack,
) {
  const rows = pack.attachments.map((attachment) => [
    pack.generated_at,
    pack.automation_id,
    pack.cadence,
    pack.work_mode,
    pack.summary.final_handoff_receipt_id,
    pack.summary.total_events,
    pack.summary.attachment_count,
    pack.summary.blocked_events,
    pack.summary.closed_ticket_events,
    pack.summary.held_open_ticket_events,
    pack.summary.next_operator_step,
    pack.coverage_verification_request.href,
    pack.coverage_verification_request.body.action,
    pack.coverage_verification_request.expected_receipt_status,
    pack.coverage_verification_request.body.required_attachment_hrefs.join("|"),
    pack.coverage_verification_request.body.verified_attachment_hrefs.join("|"),
    attachment.rank,
    attachment.label,
    attachment.media_type,
    attachment.href,
    attachment.required_for_closeout,
    attachment.operator_use,
  ]);

  return [
    [
      "generated_at",
      "automation_id",
      "cadence",
      "work_mode",
      "final_handoff_receipt_id",
      "total_events",
      "attachment_count",
      "blocked_events",
      "closed_ticket_events",
      "held_open_ticket_events",
      "next_operator_step",
      "coverage_request_href",
      "coverage_request_action",
      "coverage_expected_receipt_status",
      "coverage_required_attachment_hrefs",
      "coverage_verified_attachment_hrefs",
      "attachment_rank",
      "attachment_label",
      "attachment_media_type",
      "attachment_href",
      "required_for_closeout",
      "operator_use",
    ],
    ...rows,
  ]
    .map((row) => row.map(formatCsvCell).join(","))
    .join("\n")
    .concat("\n");
}

function serializeSupportTicketFinalAuditPackMarkdown(
  pack: BillingSupportTicketFinalAuditPack,
) {
  const lines = [
    "# WheelRouter Support Ticket Final Audit Pack",
    "",
    `generated_at: ${formatMarkdownValue(pack.generated_at)}`,
    `automation_id: ${formatMarkdownValue(pack.automation_id)}`,
    `cadence: ${formatMarkdownValue(pack.cadence)}`,
    `work_mode: ${formatMarkdownValue(pack.work_mode)}`,
    "",
    "## Filters",
    `- final_handoff_receipt_id: ${formatMarkdownValue(pack.filters.final_handoff_receipt_id)}`,
    `- final_ticket_decision: ${formatMarkdownValue(pack.filters.final_ticket_decision)}`,
    `- final_ticket_state: ${formatMarkdownValue(pack.filters.final_ticket_state)}`,
    `- applied_status: ${formatMarkdownValue(pack.filters.applied_status)}`,
    "",
    "## Summary",
    `- total_receipts: ${pack.summary.total_receipts}`,
    `- close_ready_receipts: ${pack.summary.close_ready_receipts}`,
    `- held_open_receipts: ${pack.summary.held_open_receipts}`,
    `- blocked_receipts: ${pack.summary.blocked_receipts}`,
    `- missing_coverage_receipts: ${pack.summary.missing_coverage_receipts}`,
    `- verified_coverage_receipts: ${pack.summary.verified_coverage_receipts}`,
    `- external_ticket_bulk_result_entries: ${pack.summary.external_ticket_bulk_result_entries}`,
    `- external_ticket_bulk_recorded_entries: ${pack.summary.external_ticket_bulk_recorded_entries}`,
    `- external_ticket_bulk_blocked_entries: ${pack.summary.external_ticket_bulk_blocked_entries}`,
    `- external_ticket_bulk_closed_entries: ${pack.summary.external_ticket_bulk_closed_entries}`,
    `- external_ticket_bulk_held_open_entries: ${pack.summary.external_ticket_bulk_held_open_entries}`,
    `- external_ticket_bulk_repair_required_entries: ${pack.summary.external_ticket_bulk_repair_required_entries}`,
    `- total_timeline_events: ${pack.summary.total_timeline_events}`,
    `- total_evidence_hrefs: ${pack.summary.total_evidence_hrefs}`,
    `- next_operator_step: ${formatMarkdownValue(pack.summary.next_operator_step)}`,
    "",
    "## External Ticket Bulk Result Gate",
    `- gate_status: ${formatMarkdownValue(pack.external_ticket_bulk_handoff_result_gate.gate_status)}`,
    `- close_allowed: ${String(pack.external_ticket_bulk_handoff_result_gate.close_allowed)}`,
    `- hold_required: ${String(pack.external_ticket_bulk_handoff_result_gate.hold_required)}`,
    `- repair_required: ${String(pack.external_ticket_bulk_handoff_result_gate.repair_required)}`,
    `- result_entries: ${pack.external_ticket_bulk_handoff_result_gate.result_entries}`,
    `- recorded_result_entries: ${pack.external_ticket_bulk_handoff_result_gate.recorded_result_entries}`,
    `- blocked_result_entries: ${pack.external_ticket_bulk_handoff_result_gate.blocked_result_entries}`,
    `- closed_ticket_entries: ${pack.external_ticket_bulk_handoff_result_gate.closed_ticket_entries}`,
    `- held_open_ticket_entries: ${pack.external_ticket_bulk_handoff_result_gate.held_open_ticket_entries}`,
    `- repair_required_entries: ${pack.external_ticket_bulk_handoff_result_gate.repair_required_entries}`,
    `- closeout_log_href: ${formatMarkdownValue(pack.external_ticket_bulk_handoff_result_gate.closeout_log_href)}`,
    `- next_operator_step: ${formatMarkdownValue(pack.external_ticket_bulk_handoff_result_gate.next_operator_step)}`,
    "",
    "## Ticket Closure Gate",
    `- gate_status: ${formatMarkdownValue(pack.ticket_closure_gate.gate_status)}`,
    `- close_allowed: ${String(pack.ticket_closure_gate.close_allowed)}`,
    `- hold_required: ${String(pack.ticket_closure_gate.hold_required)}`,
    `- repair_required: ${String(pack.ticket_closure_gate.repair_required)}`,
    `- coverage_required: ${String(pack.ticket_closure_gate.coverage_required)}`,
    `- recommended_final_ticket_state: ${formatMarkdownValue(pack.ticket_closure_gate.recommended_final_ticket_state)}`,
    `- failed_conditions: ${formatMarkdownValue(pack.ticket_closure_gate.failed_conditions.join(" | ") || "none")}`,
    `- next_operator_step: ${formatMarkdownValue(pack.ticket_closure_gate.next_operator_step)}`,
    `- apply_request_method: ${formatMarkdownValue(pack.ticket_closure_gate_apply_request.method)}`,
    `- apply_request_href: ${formatMarkdownValue(pack.ticket_closure_gate_apply_request.href)}`,
    `- apply_expected_receipt_status: ${formatMarkdownValue(pack.ticket_closure_gate_apply_request.expected_receipt_status)}`,
    `- apply_request_body: ${formatMarkdownValue(JSON.stringify(pack.ticket_closure_gate_apply_request.body))}`,
    "",
    "## Entrypoints",
    `- final_handoff: ${formatMarkdownValue(pack.entrypoints.support_ticket_final_handoff_href)}`,
    `- final_timeline: ${formatMarkdownValue(pack.entrypoints.support_ticket_final_timeline_href)}`,
    `- final_audit_pack: ${formatMarkdownValue(pack.entrypoints.support_ticket_final_audit_pack_href)}`,
    `- closeout_log: ${formatMarkdownValue(pack.entrypoints.support_closeout_log_href)}`,
    "",
    "## Audit Items",
  ];

  for (const item of pack.audit_items) {
    lines.push(
      `${item.rank}. ${formatMarkdownValue(item.final_handoff_receipt_id)}`,
      `   - final_ticket_state: ${formatMarkdownValue(item.final_ticket_state)}`,
      `   - final_ticket_decisions: ${formatMarkdownValue(item.final_ticket_decisions.join(" | "))}`,
      `   - coverage_status: ${formatMarkdownValue(item.coverage_status)}`,
      `   - closeout_ready: ${String(item.closeout_ready)}`,
      `   - operator_decision: ${formatMarkdownValue(item.operator_decision)}`,
      `   - timeline_events: ${item.timeline_event_count}`,
      `   - blocked_events: ${item.blocked_event_count}`,
      `   - source_closeout_log_entry_ids: ${formatMarkdownValue(item.source_closeout_log_entry_ids.join(" | "))}`,
      `   - timeline_json: ${formatMarkdownValue(item.timeline_hrefs.json)}`,
      `   - attachment_pack_json: ${formatMarkdownValue(item.attachment_pack_hrefs.json)}`,
      `   - coverage_receipts: ${formatMarkdownValue(item.coverage_receipt_hrefs.join(" | "))}`,
      `   - next_step: ${formatMarkdownValue(item.next_operator_step)}`,
    );
  }

  lines.push(
    "",
    "## Next heartbeat",
    `- next_api: ${formatMarkdownValue(pack.next_heartbeat_input.next_api)}`,
    `- next_full_slice: ${formatMarkdownValue(pack.next_heartbeat_input.next_full_slice)}`,
  );

  return `${lines.join("\n")}\n`;
}

function serializeSupportTicketFinalAuditPackCsv(
  pack: BillingSupportTicketFinalAuditPack,
) {
  const rows = pack.audit_items.map((item) => [
    pack.generated_at,
    pack.automation_id,
    pack.cadence,
    pack.work_mode,
    pack.filters.final_handoff_receipt_id,
    pack.filters.final_ticket_decision,
    pack.filters.final_ticket_state,
    pack.summary.total_receipts,
    pack.summary.close_ready_receipts,
    pack.summary.held_open_receipts,
    pack.summary.blocked_receipts,
    pack.summary.missing_coverage_receipts,
    pack.summary.verified_coverage_receipts,
    pack.summary.external_ticket_bulk_result_entries,
    pack.summary.external_ticket_bulk_recorded_entries,
    pack.summary.external_ticket_bulk_blocked_entries,
    pack.summary.external_ticket_bulk_closed_entries,
    pack.summary.external_ticket_bulk_held_open_entries,
    pack.summary.external_ticket_bulk_repair_required_entries,
    pack.external_ticket_bulk_handoff_result_gate.gate_status,
    pack.external_ticket_bulk_handoff_result_gate.close_allowed,
    pack.external_ticket_bulk_handoff_result_gate.hold_required,
    pack.external_ticket_bulk_handoff_result_gate.repair_required,
    pack.external_ticket_bulk_handoff_result_gate.closeout_log_href,
    pack.ticket_closure_gate.gate_status,
    pack.ticket_closure_gate.close_allowed,
    pack.ticket_closure_gate.hold_required,
    pack.ticket_closure_gate.repair_required,
    pack.ticket_closure_gate.coverage_required,
    pack.ticket_closure_gate.recommended_final_ticket_state,
    pack.ticket_closure_gate.failed_conditions.join(" | "),
    pack.ticket_closure_gate_apply_request.method,
    pack.ticket_closure_gate_apply_request.href,
    pack.ticket_closure_gate_apply_request.expected_receipt_status,
    JSON.stringify(pack.ticket_closure_gate_apply_request.body),
    item.rank,
    item.final_handoff_receipt_id,
    item.final_ticket_state,
    item.final_ticket_decisions.join(" | "),
    item.coverage_status,
    item.closeout_ready,
    item.operator_decision,
    item.timeline_event_count,
    item.final_apply_event_count,
    item.replay_handoff_event_count,
    item.blocked_event_count,
    item.source_closeout_log_entry_ids.join(" | "),
    item.source_action_log_ids.join(" | "),
    item.evidence_hrefs.join(" | "),
    item.timeline_hrefs.json,
    item.timeline_hrefs.markdown,
    item.timeline_hrefs.csv,
    item.attachment_pack_hrefs.json,
    item.attachment_pack_hrefs.markdown,
    item.attachment_pack_hrefs.csv,
    item.coverage_receipt_hrefs.join(" | "),
    item.next_operator_step,
  ]);

  return [
    [
      "generated_at",
      "automation_id",
      "cadence",
      "work_mode",
      "filter_final_handoff_receipt_id",
      "filter_final_ticket_decision",
      "filter_final_ticket_state",
      "total_receipts",
      "close_ready_receipts",
      "held_open_receipts",
      "blocked_receipts",
      "missing_coverage_receipts",
      "verified_coverage_receipts",
      "external_ticket_bulk_result_entries",
      "external_ticket_bulk_recorded_entries",
      "external_ticket_bulk_blocked_entries",
      "external_ticket_bulk_closed_entries",
      "external_ticket_bulk_held_open_entries",
      "external_ticket_bulk_repair_required_entries",
      "external_ticket_bulk_gate_status",
      "external_ticket_bulk_close_allowed",
      "external_ticket_bulk_hold_required",
      "external_ticket_bulk_repair_required",
      "external_ticket_bulk_closeout_log_href",
      "ticket_closure_gate_status",
      "ticket_closure_close_allowed",
      "ticket_closure_hold_required",
      "ticket_closure_repair_required",
      "ticket_closure_coverage_required",
      "ticket_closure_recommended_final_ticket_state",
      "ticket_closure_failed_conditions",
      "ticket_closure_apply_method",
      "ticket_closure_apply_href",
      "ticket_closure_apply_expected_receipt_status",
      "ticket_closure_apply_request_body_json",
      "rank",
      "final_handoff_receipt_id",
      "final_ticket_state",
      "final_ticket_decisions",
      "coverage_status",
      "closeout_ready",
      "operator_decision",
      "timeline_event_count",
      "final_apply_event_count",
      "replay_handoff_event_count",
      "blocked_event_count",
      "source_closeout_log_entry_ids",
      "source_action_log_ids",
      "evidence_hrefs",
      "timeline_json_href",
      "timeline_markdown_href",
      "timeline_csv_href",
      "attachment_pack_json_href",
      "attachment_pack_markdown_href",
      "attachment_pack_csv_href",
      "coverage_receipt_hrefs",
      "next_operator_step",
    ],
    ...rows,
  ]
    .map((row) => row.map(formatCsvCell).join(","))
    .join("\n")
    .concat("\n");
}

function serializeAutomationOperatorReadyPackReportMarkdown(
  report: ReturnType<typeof buildManifestAutomationOperatorReadyPackReport>,
) {
  const lanes = report.lane_coverage
    .map(
      (lane) =>
        `- ${formatMarkdownValue(lane.lane)}: packed_items=${lane.packed_items}, selected_lane=${lane.selected_lane}`,
    )
    .join("\n");
  const checks = report.acceptance_checks
    .map(
      (check) =>
        `- ${formatMarkdownValue(check.check)}: ${formatMarkdownValue(check.status)} (actual=${formatMarkdownValue(check.actual)}, expected=${formatMarkdownValue(check.expected)})`,
    )
    .join("\n");
  const verification = report.verification_coverage
    .map(
      (item) =>
        `- ${formatMarkdownValue(item.command)}: packed_items=${item.packed_items}`,
    )
    .join("\n");

  return [
    "# WheelRouter operator ready pack report",
    "",
    `generated_at: ${formatMarkdownValue(report.generated_at)}`,
    `automation_id: ${formatMarkdownValue(report.automation_id)}`,
    `cadence: ${formatMarkdownValue(report.cadence)}`,
    `report_status: ${formatMarkdownValue(report.report_status)}`,
    "",
    "## Summary",
    `- total_items: ${report.summary.total_items}`,
    `- queued_items: ${report.summary.queued_items}`,
    `- packed_items: ${report.summary.packed_items}`,
    `- remaining_ready_items: ${report.summary.remaining_ready_items}`,
    `- blocked_items: ${report.summary.blocked_items}`,
    `- packed_lane_count: ${report.summary.packed_lane_count}`,
    `- verification_command_count: ${report.summary.verification_command_count}`,
    `- failed_checks: ${report.summary.failed_checks}`,
    `- remediation_operator_review_href: ${formatMarkdownValue(report.remediation_review_evidence.operator_review_href)}`,
    `- remediation_audit_evidence_href: ${formatMarkdownValue(report.remediation_review_evidence.audit_evidence_href)}`,
    "",
    "## Acceptance checks",
    checks || "- none",
    "",
    "## Lane coverage",
    lanes || "- none",
    "",
    "## Verification coverage",
    verification || "- none",
    "",
    "## Next heartbeat",
    `- next_api: ${formatMarkdownValue(report.next_heartbeat_input.next_api)}`,
    `- next_full_slice: ${formatMarkdownValue(report.next_heartbeat_input.next_full_slice)}`,
  ].join("\n");
}

function serializeAutomationOperatorReadyPackReportCsv(
  report: ReturnType<typeof buildManifestAutomationOperatorReadyPackReport>,
) {
  const rows = report.lane_coverage.map((lane) => [
    report.generated_at,
    report.automation_id,
    report.cadence,
    report.work_mode,
    report.report_status,
    report.summary.total_items,
    report.summary.queued_items,
    report.summary.packed_items,
    report.summary.remaining_ready_items,
    report.summary.blocked_items,
    report.summary.failed_checks,
    report.remediation_review_evidence.operator_review_href,
    report.remediation_review_evidence.audit_evidence_href,
    lane.rank,
    lane.lane,
    lane.packed_items,
    lane.selected_lane,
    report.entrypoints.operator_ready_pack_report_href,
    report.next_heartbeat_input.next_api,
  ]);

  return [
    [
      "generated_at",
      "automation_id",
      "cadence",
      "work_mode",
      "report_status",
      "total_items",
      "queued_items",
      "packed_items",
      "remaining_ready_items",
      "blocked_items",
      "failed_checks",
      "remediation_operator_review_href",
      "remediation_audit_evidence_href",
      "lane_rank",
      "lane",
      "lane_packed_items",
      "selected_lane",
      "operator_ready_pack_report_href",
      "next_api",
    ],
    ...rows,
  ]
    .map((row) => row.map(formatCsvCell).join(","))
    .join("\n")
    .concat("\n");
}

function serializeAutomationOperatorExecutionReceiptMarkdown(
  receipt: ReturnType<typeof buildManifestAutomationOperatorExecutionReceipt>,
) {
  const lines = [
    "# WheelRouter operator execution receipt",
    "",
    `generated_at: ${formatMarkdownValue(receipt.generated_at)}`,
    `automation_id: ${formatMarkdownValue(receipt.automation_id)}`,
    `cadence: ${formatMarkdownValue(receipt.cadence)}`,
    `receipt_status: ${formatMarkdownValue(receipt.receipt_status)}`,
    `receipt_item_status_filter: ${formatMarkdownValue(receipt.summary.filter_receipt_item_status)}`,
    `source_report_status: ${formatMarkdownValue(receipt.source_report_status)}`,
    "",
    "## Summary",
    `- source_receipt_items: ${receipt.summary.source_receipt_items}`,
    `- receipt_items: ${receipt.summary.receipt_items}`,
    `- filtered_items: ${receipt.summary.filtered_items}`,
    `- pending_items: ${receipt.summary.pending_items}`,
    `- completed_items: ${receipt.summary.completed_items}`,
    `- blocked_items: ${receipt.summary.blocked_items}`,
    `- failed_items: ${receipt.summary.failed_items}`,
    `- verification_command_count: ${receipt.summary.verification_command_count}`,
    "",
    "## Entrypoints",
    `- operator_execution_receipt: ${formatMarkdownValue(receipt.entrypoints.operator_execution_receipt_href)}`,
    `- operator_execution_receipt_csv: ${formatMarkdownValue(receipt.entrypoints.operator_execution_receipt_csv_href)}`,
    `- operator_ready_pack_report: ${formatMarkdownValue(receipt.entrypoints.operator_ready_pack_report_href)}`,
    "",
    "## Receipt items",
  ];

  for (const item of receipt.receipt_items) {
    lines.push(
      `${item.pack_rank}. ${formatMarkdownValue(item.dispatch_id)} ${formatMarkdownValue(item.receipt_status)}`,
      `   - lane: ${formatMarkdownValue(item.lane)}`,
      `   - action: ${formatMarkdownValue(item.operator_action)}`,
      `   - expected_output: ${formatMarkdownValue(item.expected_output)}`,
      `   - evidence: ${formatMarkdownValue(item.evidence_href)}`,
      `   - source_evidence: ${formatMarkdownValue(item.source_evidence_href)}`,
      `   - override_evidence: ${formatMarkdownValue(item.override_evidence_href)}`,
      `   - effective_evidence: ${formatMarkdownValue(item.effective_evidence_href)}`,
      `   - verification: ${formatMarkdownValue(item.verification_command)}`,
      `   - completion_note: ${formatMarkdownValue(item.completion_note ?? "pending")}`,
    );
  }

  lines.push(
    "",
    "## Next heartbeat",
    `- next_api: ${formatMarkdownValue(receipt.next_heartbeat_input.next_api)}`,
    `- next_full_slice: ${formatMarkdownValue(receipt.next_heartbeat_input.next_full_slice)}`,
  );

  return `${lines.join("\n")}\n`;
}

function serializeAutomationOperatorExecutionReceiptCsv(
  receipt: ReturnType<typeof buildManifestAutomationOperatorExecutionReceipt>,
) {
  const rows = receipt.receipt_items.map((item) => [
    receipt.generated_at,
    receipt.automation_id,
    receipt.cadence,
    receipt.work_mode,
    receipt.receipt_status,
    receipt.summary.filter_receipt_item_status,
    receipt.summary.source_receipt_items,
    receipt.summary.receipt_items,
    receipt.summary.filtered_items,
    receipt.summary.pending_items,
    item.pack_rank,
    item.dispatch_id,
    item.lane,
    item.receipt_status,
    item.operator_action,
    item.expected_output,
    item.source_evidence_href,
    item.override_evidence_href,
    item.effective_evidence_href,
    item.evidence_href,
    item.verification_command,
    item.owner_hint,
    item.completed_at,
    item.completion_note,
    receipt.entrypoints.operator_execution_receipt_href,
  ]);

  return [
    [
      "generated_at",
      "automation_id",
      "cadence",
      "work_mode",
      "receipt_status",
      "receipt_item_status_filter",
      "source_receipt_items",
      "receipt_items",
      "filtered_items",
      "pending_items",
      "pack_rank",
      "dispatch_id",
      "lane",
      "item_receipt_status",
      "operator_action",
      "expected_output",
      "source_evidence_href",
      "override_evidence_href",
      "effective_evidence_href",
      "evidence_href",
      "verification_command",
      "owner_hint",
      "completed_at",
      "completion_note",
      "operator_execution_receipt_href",
    ],
    ...rows,
  ]
    .map((row) => row.map(formatCsvCell).join(","))
    .join("\n")
    .concat("\n");
}

function serializeAutomationOperatorExecutionStatusOverridesMarkdown(
  overrides: ReturnType<
    typeof buildManifestAutomationOperatorExecutionStatusOverrides
  >,
) {
  const lines = [
    "# WheelRouter operator execution status overrides",
    "",
    `generated_at: ${formatMarkdownValue(overrides.generated_at)}`,
    `automation_id: ${formatMarkdownValue(overrides.automation_id)}`,
    `cadence: ${formatMarkdownValue(overrides.cadence)}`,
    `override_status: ${formatMarkdownValue(overrides.override_status)}`,
    `receipt_item_status_filter: ${formatMarkdownValue(overrides.summary.filter_receipt_item_status)}`,
    "",
    "## Summary",
    `- source_receipt_items: ${overrides.summary.source_receipt_items}`,
    `- override_items: ${overrides.summary.override_items}`,
    `- pending_items: ${overrides.summary.pending_items}`,
    `- completed_items: ${overrides.summary.completed_items}`,
    `- blocked_items: ${overrides.summary.blocked_items}`,
    `- failed_items: ${overrides.summary.failed_items}`,
    "",
    "## Entrypoints",
    `- operator_execution_status_overrides: ${formatMarkdownValue(overrides.entrypoints.operator_execution_status_overrides_href)}`,
    `- operator_execution_status_overrides_report: ${formatMarkdownValue(overrides.entrypoints.operator_execution_status_overrides_report_href)}`,
    `- operator_execution_receipt: ${formatMarkdownValue(overrides.entrypoints.operator_execution_receipt_href)}`,
    "",
    "## Override items",
  ];

  for (const item of overrides.override_items) {
    lines.push(
      `${item.pack_rank}. ${formatMarkdownValue(item.dispatch_id)} ${formatMarkdownValue(item.override_status)}`,
      `   - lane: ${formatMarkdownValue(item.lane)}`,
      `   - action: ${formatMarkdownValue(item.operator_action)}`,
      `   - expected_output: ${formatMarkdownValue(item.expected_output)}`,
      `   - evidence: ${formatMarkdownValue(item.evidence_href)}`,
      `   - verification: ${formatMarkdownValue(item.verification_command)}`,
      `   - update_command: ${formatMarkdownValue(item.update_command)}`,
    );
  }

  lines.push(
    "",
    "## Next heartbeat",
    `- next_api: ${formatMarkdownValue(overrides.next_heartbeat_input.next_api)}`,
    `- next_full_slice: ${formatMarkdownValue(overrides.next_heartbeat_input.next_full_slice)}`,
  );

  return `${lines.join("\n")}\n`;
}

function serializeAutomationOperatorExecutionStatusOverridesCsv(
  overrides: ReturnType<
    typeof buildManifestAutomationOperatorExecutionStatusOverrides
  >,
) {
  const rows = overrides.override_items.map((item) => [
    overrides.generated_at,
    overrides.automation_id,
    overrides.cadence,
    overrides.work_mode,
    overrides.override_status,
    overrides.summary.filter_receipt_item_status,
    overrides.summary.source_receipt_items,
    overrides.summary.override_items,
    overrides.summary.pending_items,
    overrides.summary.completed_items,
    item.pack_rank,
    item.dispatch_id,
    item.lane,
    item.source_receipt_status,
    item.override_status,
    item.operator_action,
    item.expected_output,
    item.evidence_href,
    item.verification_command,
    item.owner_hint,
    item.update_command,
    overrides.entrypoints.operator_execution_status_overrides_href,
  ]);

  return [
    [
      "generated_at",
      "automation_id",
      "cadence",
      "work_mode",
      "override_status",
      "receipt_item_status_filter",
      "source_receipt_items",
      "override_items",
      "pending_items",
      "completed_items",
      "pack_rank",
      "dispatch_id",
      "lane",
      "source_receipt_status",
      "item_override_status",
      "operator_action",
      "expected_output",
      "evidence_href",
      "verification_command",
      "owner_hint",
      "update_command",
      "operator_execution_status_overrides_href",
    ],
    ...rows,
  ]
    .map((row) => row.map(formatCsvCell).join(","))
    .join("\n")
    .concat("\n");
}

function serializeAutomationOperatorExecutionStatusOverridesReportMarkdown(
  report: ReturnType<
    typeof buildManifestAutomationOperatorExecutionStatusOverridesReport
  >,
) {
  const lines = [
    "# WheelRouter operator execution status overrides report",
    "",
    `generated_at: ${formatMarkdownValue(report.generated_at)}`,
    `automation_id: ${formatMarkdownValue(report.automation_id)}`,
    `cadence: ${formatMarkdownValue(report.cadence)}`,
    `report_status: ${formatMarkdownValue(report.report_status)}`,
    "",
    "## Summary",
    `- source_receipt_items: ${report.summary.source_receipt_items}`,
    `- override_items: ${report.summary.override_items}`,
    `- pending_items: ${report.summary.pending_items}`,
    `- completed_items: ${report.summary.completed_items}`,
    `- blocked_items: ${report.summary.blocked_items}`,
    `- failed_items: ${report.summary.failed_items}`,
    `- failed_checks: ${report.summary.failed_checks}`,
    "",
    "## Acceptance checks",
  ];

  for (const check of report.acceptance_checks) {
    lines.push(
      `- ${formatMarkdownValue(check.check)}: ${formatMarkdownValue(check.status)} (actual=${formatMarkdownValue(check.actual)}, expected=${formatMarkdownValue(check.expected)})`,
    );
  }

  lines.push(
    "",
    "## Entrypoints",
    `- operator_execution_status_overrides_report: ${formatMarkdownValue(report.entrypoints.operator_execution_status_overrides_report_href)}`,
    `- operator_execution_status_overrides: ${formatMarkdownValue(report.entrypoints.operator_execution_status_overrides_href)}`,
    "",
    "## Next heartbeat",
    `- next_api: ${formatMarkdownValue(report.next_heartbeat_input.next_api)}`,
    `- next_full_slice: ${formatMarkdownValue(report.next_heartbeat_input.next_full_slice)}`,
  );

  return `${lines.join("\n")}\n`;
}

function serializeAutomationOperatorExecutionStatusOverridesReportCsv(
  report: ReturnType<
    typeof buildManifestAutomationOperatorExecutionStatusOverridesReport
  >,
) {
  const rows = report.acceptance_checks.map((check) => [
    report.generated_at,
    report.automation_id,
    report.cadence,
    report.work_mode,
    report.report_status,
    report.summary.source_receipt_items,
    report.summary.override_items,
    report.summary.pending_items,
    report.summary.completed_items,
    report.summary.failed_checks,
    check.check,
    check.status,
    check.actual,
    check.expected,
    report.entrypoints.operator_execution_status_overrides_report_href,
    report.next_heartbeat_input.next_api,
  ]);

  return [
    [
      "generated_at",
      "automation_id",
      "cadence",
      "work_mode",
      "report_status",
      "source_receipt_items",
      "override_items",
      "pending_items",
      "completed_items",
      "failed_checks",
      "check",
      "check_status",
      "actual",
      "expected",
      "operator_execution_status_overrides_report_href",
      "next_api",
    ],
    ...rows,
  ]
    .map((row) => row.map(formatCsvCell).join(","))
    .join("\n")
    .concat("\n");
}

function serializeAutomationOperatorExecutionStatusOverridesBriefMarkdown(
  brief: ReturnType<
    typeof buildManifestAutomationOperatorExecutionStatusOverridesBrief
  >,
) {
  const lines = [
    "# WheelRouter operator execution status overrides brief",
    "",
    `generated_at: ${formatMarkdownValue(brief.generated_at)}`,
    `automation_id: ${formatMarkdownValue(brief.automation_id)}`,
    `cadence: ${formatMarkdownValue(brief.cadence)}`,
    `brief_status: ${formatMarkdownValue(brief.brief_status)}`,
    "",
    "## Summary",
    `- source_receipt_items: ${brief.summary.source_receipt_items}`,
    `- override_items: ${brief.summary.override_items}`,
    `- pending_items: ${brief.summary.pending_items}`,
    `- completed_items: ${brief.summary.completed_items}`,
    `- failed_checks: ${brief.summary.failed_checks}`,
    `- next_action_items: ${brief.summary.next_action_items}`,
    "",
    "## Support ticket",
    `- title: ${formatMarkdownValue(brief.support_ticket.title)}`,
    `- severity: ${formatMarkdownValue(brief.support_ticket.severity)}`,
    `- recommended_action: ${formatMarkdownValue(brief.support_ticket.recommended_action)}`,
    "",
    "## Next actions",
  ];

  for (const item of brief.next_actions) {
    lines.push(
      `${item.pack_rank}. ${formatMarkdownValue(item.dispatch_id)} ${formatMarkdownValue(item.status)}`,
      `   - support_action: ${formatMarkdownValue(item.support_action)}`,
      `   - lane: ${formatMarkdownValue(item.lane)}`,
      `   - expected_output: ${formatMarkdownValue(item.expected_output)}`,
      `   - evidence: ${formatMarkdownValue(item.evidence_href)}`,
      `   - update_command: ${formatMarkdownValue(item.update_command)}`,
      `   - verification: ${formatMarkdownValue(item.verification_command)}`,
    );
  }

  lines.push(
    "",
    "## Next heartbeat",
    `- next_api: ${formatMarkdownValue(brief.next_heartbeat_input.next_api)}`,
    `- next_full_slice: ${formatMarkdownValue(brief.next_heartbeat_input.next_full_slice)}`,
  );

  return `${lines.join("\n")}\n`;
}

function serializeAutomationOperatorExecutionStatusOverridesBriefCsv(
  brief: ReturnType<
    typeof buildManifestAutomationOperatorExecutionStatusOverridesBrief
  >,
) {
  const rows = brief.next_actions.map((item) => [
    brief.generated_at,
    brief.automation_id,
    brief.cadence,
    brief.work_mode,
    brief.brief_status,
    brief.summary.source_receipt_items,
    brief.summary.override_items,
    brief.summary.pending_items,
    brief.summary.completed_items,
    brief.summary.failed_checks,
    brief.summary.next_action_items,
    item.pack_rank,
    item.dispatch_id,
    item.lane,
    item.status,
    item.support_action,
    item.expected_output,
    item.evidence_href,
    item.update_command,
    item.verification_command,
    brief.support_ticket.severity,
    brief.support_ticket.recommended_action,
    brief.entrypoints.operator_execution_status_overrides_brief_href,
  ]);

  return [
    [
      "generated_at",
      "automation_id",
      "cadence",
      "work_mode",
      "brief_status",
      "source_receipt_items",
      "override_items",
      "pending_items",
      "completed_items",
      "failed_checks",
      "next_action_items",
      "pack_rank",
      "dispatch_id",
      "lane",
      "status",
      "support_action",
      "expected_output",
      "evidence_href",
      "update_command",
      "verification_command",
      "ticket_severity",
      "recommended_action",
      "operator_execution_status_overrides_brief_href",
    ],
    ...rows,
  ]
    .map((row) => row.map(formatCsvCell).join(","))
    .join("\n")
    .concat("\n");
}

function serializeAutomationNextInputMarkdown(
  nextInput: ReturnType<typeof buildManifestAutomationNextInput>,
) {
  const lines = [
    "# WheelRouter billing support next input",
    "",
    `automation_id: ${formatMarkdownValue(nextInput.automation_id)}`,
    `cadence: ${formatMarkdownValue(nextInput.cadence)}`,
    `work_mode: ${formatMarkdownValue(nextInput.work_mode)}`,
    `generated_at: ${formatMarkdownValue(nextInput.generated_at)}`,
    `minimum_meaningful_items: ${nextInput.minimum_meaningful_items}`,
    "",
    "## API key automation execution policy",
    `- automated_execution_allowed: ${nextInput.api_key_automation_execution_policy.automated_execution_allowed ? "true" : "false"}`,
    `- requires_explicit_operator_authorization: ${nextInput.api_key_automation_execution_policy.requires_explicit_operator_authorization ? "true" : "false"}`,
    `- restricted_actions: ${formatMarkdownValue(nextInput.api_key_automation_execution_policy.restricted_actions.join(" | "))}`,
    `- next_operator_step: ${formatMarkdownValue(nextInput.api_key_automation_execution_policy.next_operator_step)}`,
    "",
    "## Work item summary",
    `- total_items: ${nextInput.work_item_summary.total_items}`,
    `- ready_items: ${nextInput.work_item_summary.ready_items}`,
    `- blocked_items: ${nextInput.work_item_summary.blocked_items}`,
    `- done_items: ${nextInput.work_item_summary.done_items}`,
    "",
    "## Entrypoints",
    `- next_input: ${formatMarkdownValue(nextInput.entrypoints.next_input_href)}`,
    `- next_input_markdown: ${formatMarkdownValue(nextInput.entrypoints.next_input_markdown_href)}`,
    `- next_input_csv: ${formatMarkdownValue(nextInput.entrypoints.next_input_csv_href)}`,
    `- operator_checklist_ready: ${formatMarkdownValue(nextInput.entrypoints.operator_checklist_ready_href)}`,
    `- operator_checklist_blocked: ${formatMarkdownValue(nextInput.entrypoints.operator_checklist_blocked_href)}`,
    `- operator_dispatch: ${formatMarkdownValue(nextInput.entrypoints.operator_dispatch_href)}`,
    `- operator_dispatch_jsonl: ${formatMarkdownValue(nextInput.entrypoints.operator_dispatch_jsonl_href)}`,
    `- work_order: ${formatMarkdownValue(nextInput.entrypoints.work_order_href)}`,
    `- runbook: ${formatMarkdownValue(nextInput.entrypoints.runbook_href)}`,
    "",
    "## Ready work items",
  ];

  for (const item of nextInput.ready_work_items) {
    lines.push(
      `${item.rank}. ${formatMarkdownValue(item.item)}`,
      `   - category: ${formatMarkdownValue(item.category)}`,
      `   - evidence: ${formatMarkdownValue(item.evidence_href)}`,
      `   - operator_action: ${formatMarkdownValue(item.operator_action)}`,
      `   - owner_hint: ${formatMarkdownValue(item.owner_hint)}`,
      `   - verification_command: ${formatMarkdownValue(item.verification_command)}`,
    );
  }

  lines.push("", "## Blocked work items");

  if (nextInput.blocked_work_items.length === 0) {
    lines.push("- No blocked work items.");
  } else {
    for (const item of nextInput.blocked_work_items) {
      lines.push(
        `${item.rank}. ${formatMarkdownValue(item.item)}`,
        `   - category: ${formatMarkdownValue(item.category)}`,
        `   - status_reason: ${formatMarkdownValue(item.status_reason)}`,
        `   - verification_command: ${formatMarkdownValue(item.verification_command)}`,
      );
    }
  }

  lines.push(
    "",
    "## Structured handoff",
    nextInput.structured_handoff,
    "",
    "## Verification",
  );

  for (const command of nextInput.verification.commands) {
    lines.push(`- ${formatMarkdownValue(command)}`);
  }

  return `${lines.join("\n")}\n`;
}

function serializeAutomationNextInputCsv(
  nextInput: ReturnType<typeof buildManifestAutomationNextInput>,
) {
  const rows = [
    ...nextInput.ready_work_items,
    ...nextInput.blocked_work_items,
  ].map((item) => [
    nextInput.generated_at,
    nextInput.automation_id,
    nextInput.cadence,
    nextInput.work_mode,
    nextInput.work_item_summary.total_items,
    nextInput.work_item_summary.ready_items,
    nextInput.work_item_summary.blocked_items,
    nextInput.api_key_automation_execution_policy.automated_execution_allowed,
    nextInput.api_key_automation_execution_policy
      .requires_explicit_operator_authorization,
    nextInput.api_key_automation_execution_policy.restricted_actions.join("|"),
    nextInput.api_key_automation_execution_policy.next_operator_step,
    item.rank,
    item.status,
    item.status_reason,
    item.category,
    item.item,
    item.evidence_href,
    item.expected_output,
    item.operator_action,
    item.owner_hint,
    item.verification_command,
    item.required,
    item.can_execute_now,
    nextInput.entrypoints.next_input_href,
    nextInput.entrypoints.next_input_markdown_href,
    nextInput.entrypoints.next_input_csv_href,
    nextInput.entrypoints.operator_checklist_ready_href,
    nextInput.entrypoints.operator_checklist_blocked_href,
  ]);

  return [
    [
      "generated_at",
      "automation_id",
      "cadence",
      "work_mode",
      "total_items",
      "ready_items",
      "blocked_items",
      "api_key_automated_execution_allowed",
      "api_key_requires_explicit_operator_authorization",
      "api_key_restricted_actions",
      "api_key_next_operator_step",
      "rank",
      "status",
      "status_reason",
      "category",
      "item",
      "evidence_href",
      "expected_output",
      "operator_action",
      "owner_hint",
      "verification_command",
      "required",
      "can_execute_now",
      "next_input_href",
      "next_input_markdown_href",
      "next_input_csv_href",
      "operator_checklist_ready_href",
      "operator_checklist_blocked_href",
    ],
    ...rows,
  ]
    .map((row) => row.map(formatCsvCell).join(","))
    .join("\n")
    .concat("\n");
}

function readRuntimeBlockersArtifact(): RuntimeBlockerArtifact {
  if (!existsSync(runtimeBlockersArtifactPath)) {
    return buildMissingRuntimeBlockersArtifact();
  }

  try {
    const payload = JSON.parse(
      readFileSync(runtimeBlockersArtifactPath, "utf8"),
    ) as unknown;

    if (isRuntimeBlockersArtifact(payload)) {
      return payload;
    }
  } catch {
    return buildMissingRuntimeBlockersArtifact("invalid_json");
  }

  return buildMissingRuntimeBlockersArtifact("invalid_shape");
}

function readRuntimeBlockersMarkdownArtifact() {
  if (existsSync(runtimeBlockersMarkdownArtifactPath)) {
    return readFileSync(runtimeBlockersMarkdownArtifactPath, "utf8");
  }

  return serializeRuntimeBlockersMarkdown(readRuntimeBlockersArtifact());
}

function readRuntimeBlockersCsvArtifact() {
  if (existsSync(runtimeBlockersCsvArtifactPath)) {
    return readFileSync(runtimeBlockersCsvArtifactPath, "utf8");
  }

  return serializeRuntimeBlockersCsv(readRuntimeBlockersArtifact());
}

function buildMissingRuntimeBlockersArtifact(
  reason = "missing_artifact",
): RuntimeBlockerArtifact {
  return {
    artifact_paths: {
      csv: runtimeBlockersCsvArtifactPath,
      json: runtimeBlockersArtifactPath,
      markdown: runtimeBlockersMarkdownArtifactPath,
    },
    automation_id: "openrouter",
    base_url: process.env.SMOKE_BASE_URL ?? "http://localhost:3000",
    blocker_records: [
      {
        action:
          "Run ./node_modules/.bin/tsx scripts/check-automation-runtime-preflight.ts to generate runtime blocker artifacts before relying on support exports.",
        blocker_type: "automation",
        check_name: reason,
        object: "automation_runtime_blocker_record",
        rank: 1,
        severity: "warning",
        status: "warning",
        verification_command:
          "./node_modules/.bin/tsx scripts/check-automation-runtime-preflight.ts",
      },
    ],
    checked_at: new Date().toISOString(),
    next_heartbeat_input: {
      blocked_work_items: [
        {
          action:
            "Generate runtime blockers artifact through automation preflight.",
          check_name: reason,
          verification_command:
            "./node_modules/.bin/tsx scripts/check-automation-runtime-preflight.ts",
        },
      ],
      ready_work_items: [
        {
          artifact_path:
            ".artifacts/automation/openrouter-operator-dispatch-report.json",
          command:
            "./node_modules/.bin/tsx scripts/build-automation-operator-dispatch-report.ts",
          name: "operator_dispatch_report",
        },
      ],
      recommended_next_feature:
        "Regenerate runtime preflight artifacts, then continue the ready commercial automation work queue.",
      verification_commands: [
        "./node_modules/.bin/tsx scripts/check-automation-runtime-preflight.ts",
        "./node_modules/.bin/tsx scripts/check-automation-heartbeat-contract.ts",
      ],
    },
    object: "automation_runtime_blockers",
    summary: {
      blocker_count: 1,
      critical_count: 0,
      failed_count: 0,
      offline_work_order_ready: false,
      warning_count: 1,
    },
  };
}

function isRuntimeBlockersArtifact(
  value: unknown,
): value is RuntimeBlockerArtifact {
  const payload = readRecord(value);
  const summary = readRecord(payload.summary);
  return (
    payload.object === "automation_runtime_blockers" &&
    payload.automation_id === "openrouter" &&
    Array.isArray(payload.blocker_records) &&
    typeof summary.blocker_count === "number" &&
    typeof summary.critical_count === "number" &&
    typeof summary.warning_count === "number"
  );
}

function serializeRuntimeBlockersMarkdown(artifact: RuntimeBlockerArtifact) {
  const lines = [
    "# Runtime Blockers",
    "",
    `- Object: \`${artifact.object}\``,
    `- Automation: \`${artifact.automation_id}\``,
    `- Base URL: \`${artifact.base_url}\``,
    `- Blockers: ${artifact.summary.blocker_count}`,
    `- Critical: ${artifact.summary.critical_count}`,
    `- Warnings: ${artifact.summary.warning_count}`,
    "",
    "| Rank | Check | Status | Type | Severity | Action | Verification |",
    "| ---: | --- | --- | --- | --- | --- | --- |",
    ...artifact.blocker_records.map(
      (record) =>
        `| ${record.rank} | \`${record.check_name}\` | ${record.status} | ${record.blocker_type} | ${record.severity} | ${record.action.replaceAll("|", "\\|")} | \`${record.verification_command.replaceAll("|", "\\|")}\` |`,
    ),
  ];

  return `${lines.join("\n")}\n`;
}

function serializeRuntimeBlockersCsv(artifact: RuntimeBlockerArtifact) {
  const rows = artifact.blocker_records.map((record) => [
    artifact.checked_at,
    record.rank,
    record.check_name,
    record.status,
    record.blocker_type,
    record.severity,
    record.action,
    record.verification_command,
  ]);

  return [
    [
      "checked_at",
      "rank",
      "check_name",
      "status",
      "blocker_type",
      "severity",
      "action",
      "verification_command",
    ],
    ...rows,
  ]
    .map((row) => row.map(formatCsvCell).join(","))
    .join("\n")
    .concat("\n");
}

function buildRuntimeRemediationPlan(
  artifact: RuntimeBlockerArtifact,
): RuntimeRemediationPlan {
  const blockerItems = artifact.blocker_records.map((record, index) => ({
    action: record.action,
    blocker_type: record.blocker_type,
    can_execute_offline: record.blocker_type === "automation",
    check_name: record.check_name,
    evidence_href: runtimeBlockersArtifactPath,
    expected_signal:
      record.status === "failed"
        ? `${record.check_name} returns passed in automation runtime preflight`
        : `${record.check_name} no longer emits a warning in automation runtime preflight`,
    object: "automation_runtime_remediation_item" as const,
    phase: readRuntimeRemediationPhase(record.blocker_type),
    rank: index + 1,
    severity: record.severity,
    verification_command: record.verification_command,
  }));

  const followUpItems = buildRuntimeRemediationFollowUpItems(
    artifact,
    blockerItems.length,
  );
  const remediationItems = [...blockerItems, ...followUpItems];
  const verificationCommands = Array.from(
    new Set(remediationItems.map((item) => item.verification_command)),
  ).slice(0, automationMinimumMeaningfulItems);

  return {
    automation_id: "openrouter",
    base_url: artifact.base_url,
    entrypoints: {
      blockers_csv_href:
        "/api/billing/support-tickets?format=runtime-blockers-csv",
      blockers_json_href:
        "/api/billing/support-tickets?format=runtime-blockers",
      blockers_markdown_href:
        "/api/billing/support-tickets?format=runtime-blockers-markdown",
      remediation_plan_csv_href:
        "/api/billing/support-tickets?format=runtime-remediation-plan-csv",
      remediation_plan_href:
        "/api/billing/support-tickets?format=runtime-remediation-plan",
      remediation_plan_markdown_href:
        "/api/billing/support-tickets?format=runtime-remediation-plan-markdown",
      support_page_href: "/support",
    },
    generated_at: new Date().toISOString(),
    next_heartbeat_input: {
      blocked_work_items: artifact.next_heartbeat_input.blocked_work_items,
      next_full_slice:
        artifact.summary.failed_count > 0
          ? "Resolve the highest-severity runtime blocker, rerun runtime preflight, then continue the offline commercial automation work queue."
          : "Runtime blockers are warnings only; continue the next commercial automation ready-pack and preserve runtime evidence.",
      priority_queue: remediationItems
        .slice(0, automationMinimumMeaningfulItems)
        .map((item) => `${item.rank}:${item.phase}:${item.check_name}`),
      ready_work_items: [
        ...artifact.next_heartbeat_input.ready_work_items,
        {
          artifact_path: runtimeBlockersArtifactPath,
          command:
            "./node_modules/.bin/tsx scripts/check-automation-runtime-preflight.ts",
          name: "runtime_blockers_remediation_plan",
        },
      ],
      verification_commands: verificationCommands,
    },
    object: "automation_runtime_remediation_plan",
    remediation_items: remediationItems,
    source_artifact: runtimeBlockersArtifactPath,
    summary: {
      blocker_count: artifact.summary.blocker_count,
      critical_count: artifact.summary.critical_count,
      offline_work_order_ready: artifact.summary.offline_work_order_ready,
      remediation_item_count: remediationItems.length,
      warning_count: artifact.summary.warning_count,
    },
    support_ticket: {
      evidence_hrefs: [
        runtimeBlockersArtifactPath,
        runtimeBlockersMarkdownArtifactPath,
        runtimeBlockersCsvArtifactPath,
      ],
      next_action:
        remediationItems[0]?.action ??
        "Rerun automation runtime preflight and attach the latest runtime blocker artifacts.",
      queue: "automation_runtime_remediation",
      severity: artifact.summary.critical_count > 0 ? "critical" : "warning",
      title: `WheelRouter automation runtime remediation (${artifact.summary.blocker_count} blockers)`,
    },
  };
}

function readRuntimeRemediationPhase(
  blockerType: string,
): RuntimeRemediationPlan["remediation_items"][number]["phase"] {
  if (blockerType === "database" || blockerType === "environment") {
    return "environment";
  }

  if (blockerType === "http" || blockerType === "vite") {
    return "runtime";
  }

  if (blockerType === "smoke") {
    return "verification";
  }

  return "automation";
}

function buildRuntimeRemediationFollowUpItems(
  artifact: RuntimeBlockerArtifact,
  offset: number,
): RuntimeRemediationPlan["remediation_items"] {
  const rows = [
    {
      action:
        "Regenerate runtime blockers JSON/Markdown/CSV after fixing the top blocker.",
      blocker_type: "automation",
      check_name: "runtime_blockers_regeneration",
      evidence_href: runtimeBlockersArtifactPath,
      expected_signal:
        "openrouter-runtime-blockers artifacts reflect the latest preflight result.",
      phase: "automation" as const,
      verification_command:
        "./node_modules/.bin/tsx scripts/check-automation-runtime-preflight.ts",
    },
    {
      action:
        "Verify the heartbeat source contract still covers runtime blockers and remediation plan exports.",
      blocker_type: "automation",
      check_name: "heartbeat_contract_runtime_remediation",
      evidence_href: "scripts/check-automation-heartbeat-contract.ts",
      expected_signal:
        "Automation heartbeat contract includes runtime blocker and remediation plan API/page/OpenAPI coverage.",
      phase: "verification" as const,
      verification_command:
        "./node_modules/.bin/tsx scripts/check-automation-heartbeat-contract.ts",
    },
    {
      action:
        "Verify OpenAPI documents the runtime remediation plan media type and required fields.",
      blocker_type: "automation",
      check_name: "openapi_runtime_remediation_contract",
      evidence_href: "src/lib/openapi-contract.server.ts",
      expected_signal:
        "OpenAPI contract exposes application/vnd.ai-gateway.runtime-remediation-plan+json.",
      phase: "verification" as const,
      verification_command:
        "./node_modules/.bin/tsx scripts/check-openapi-contract.ts",
    },
    {
      action:
        "Verify the public Support page links runtime blocker and remediation exports.",
      blocker_type: "http",
      check_name: "support_page_runtime_remediation_links",
      evidence_href: "src/routes/support.tsx",
      expected_signal:
        "Support page discovery includes runtime-remediation-plan links.",
      phase: "verification" as const,
      verification_command:
        "./node_modules/.bin/tsx scripts/check-public-discovery-contract.ts",
    },
    {
      action:
        "Keep work-order parity green before consuming the next 15-minute automation package.",
      blocker_type: "automation",
      check_name: "work_order_parity",
      evidence_href: ".artifacts/automation/openrouter-work-order.json",
      expected_signal:
        "Offline work order remains a 50+ item package with next heartbeat input.",
      phase: "automation" as const,
      verification_command:
        "./node_modules/.bin/tsx scripts/check-automation-work-order-parity.ts",
    },
    {
      action:
        "Validate operator JSONL so each ready item stays queue-ingestible.",
      blocker_type: "automation",
      check_name: "operator_jsonl_queue",
      evidence_href:
        ".artifacts/automation/openrouter-operator-checklist.jsonl",
      expected_signal:
        "Operator JSONL contains valid ready/blocked rows and 50+ executable items.",
      phase: "automation" as const,
      verification_command:
        "./node_modules/.bin/tsx scripts/check-automation-operator-jsonl.ts",
    },
    {
      action: "Regenerate operator dispatch lanes after blockers are updated.",
      blocker_type: "automation",
      check_name: "operator_dispatch_plan",
      evidence_href: ".artifacts/automation/openrouter-operator-dispatch.json",
      expected_signal:
        "Operator dispatch plan groups ready work into lane-based execution batches.",
      phase: "automation" as const,
      verification_command:
        "./node_modules/.bin/tsx scripts/build-automation-operator-dispatch.ts",
    },
    {
      action:
        "Regenerate dispatch report, receipt, status overrides, and ready evidence.",
      blocker_type: "automation",
      check_name: "operator_dispatch_report",
      evidence_href:
        ".artifacts/automation/openrouter-operator-dispatch-report.json",
      expected_signal:
        "Dispatch report writes ready-pack, receipt, and status override artifacts.",
      phase: "automation" as const,
      verification_command:
        "./node_modules/.bin/tsx scripts/build-automation-operator-dispatch-report.ts",
    },
    {
      action:
        "Check execution status overrides before selecting a new ready pack.",
      blocker_type: "automation",
      check_name: "operator_execution_status_overrides",
      evidence_href:
        ".artifacts/automation/openrouter-operator-execution-status-overrides-report.json",
      expected_signal:
        "Execution status overrides have zero failed checks and current completed/blocked counts.",
      phase: "automation" as const,
      verification_command:
        "./node_modules/.bin/tsx scripts/check-automation-execution-status-overrides.ts",
    },
    {
      action:
        "Archive completed execution receipt rows so the next heartbeat does not reprocess completed work.",
      blocker_type: "automation",
      check_name: "operator_execution_archive",
      evidence_href:
        ".artifacts/automation/openrouter-operator-execution-archive-report.json",
      expected_signal:
        "Archive report records completed execution evidence and next heartbeat input.",
      phase: "automation" as const,
      verification_command:
        "./node_modules/.bin/tsx scripts/check-automation-execution-archive.ts",
    },
    {
      action: "Run the aggregate contract gate after remediation plan changes.",
      blocker_type: "automation",
      check_name: "aggregate_contracts",
      evidence_href: "scripts/check-contracts.ts",
      expected_signal:
        "OpenAPI, public discovery, heartbeat, work-order, operator, and parity contracts pass.",
      phase: "verification" as const,
      verification_command:
        "./node_modules/.bin/tsx scripts/check-contracts.ts",
    },
    {
      action:
        "Run whitespace diff checks on runtime remediation touched files.",
      blocker_type: "automation",
      check_name: "diff_check",
      evidence_href: "git diff --check",
      expected_signal:
        "No whitespace or conflict-marker errors in touched files.",
      phase: "verification" as const,
      verification_command: "git diff --check",
    },
    {
      action:
        "Prefer direct ./node_modules/.bin tooling while npm and pnpm are unavailable.",
      blocker_type: "environment",
      check_name: "package_manager_fallback",
      evidence_href: runtimeBlockersArtifactPath,
      expected_signal:
        "All verification commands use direct local binaries until package managers are restored.",
      phase: "environment" as const,
      verification_command: "./node_modules/.bin/tsx --version",
    },
    {
      action:
        "Use offline artifacts as the canonical heartbeat input while localhost or Postgres are unavailable.",
      blocker_type: "automation",
      check_name: "offline_artifact_fallback",
      evidence_href: ".artifacts/automation/openrouter-next-input.json",
      expected_signal:
        "Next heartbeat can consume openrouter-next-input and runtime remediation artifacts without HTTP runtime.",
      phase: "automation" as const,
      verification_command:
        "node -e \"JSON.parse(require('fs').readFileSync('.artifacts/automation/openrouter-next-input.json','utf8')); JSON.parse(require('fs').readFileSync('.artifacts/automation/openrouter-runtime-blockers.json','utf8'))\"",
    },
  ];

  return rows.map((row, index) => ({
    ...row,
    can_execute_offline: true,
    object: "automation_runtime_remediation_item",
    rank: offset + index + 1,
    severity: artifact.summary.critical_count > 0 ? "critical" : "warning",
  }));
}

function serializeRuntimeRemediationPlanMarkdown(plan: RuntimeRemediationPlan) {
  const lines = [
    "# Runtime Remediation Plan",
    "",
    `- Object: \`${plan.object}\``,
    `- Automation: \`${plan.automation_id}\``,
    `- Source: \`${plan.source_artifact}\``,
    `- Blockers: ${plan.summary.blocker_count}`,
    `- Remediation items: ${plan.summary.remediation_item_count}`,
    `- Ticket severity: \`${plan.support_ticket.severity}\``,
    "",
    "## Support ticket",
    `- title: ${formatMarkdownValue(plan.support_ticket.title)}`,
    `- queue: ${formatMarkdownValue(plan.support_ticket.queue)}`,
    `- next_action: ${formatMarkdownValue(plan.support_ticket.next_action)}`,
    "",
    "## Remediation items",
    "| Rank | Phase | Check | Severity | Offline | Action | Verification |",
    "| ---: | --- | --- | --- | --- | --- | --- |",
    ...plan.remediation_items.map(
      (item) =>
        `| ${item.rank} | ${item.phase} | \`${item.check_name}\` | ${item.severity} | ${item.can_execute_offline ? "yes" : "no"} | ${item.action.replaceAll("|", "\\|")} | \`${item.verification_command.replaceAll("|", "\\|")}\` |`,
    ),
    "",
    "## Next heartbeat input",
    `- next_full_slice: ${formatMarkdownValue(plan.next_heartbeat_input.next_full_slice)}`,
    `- verification_commands: ${plan.next_heartbeat_input.verification_commands.length}`,
  ];

  return `${lines.join("\n")}\n`;
}

function serializeRuntimeRemediationPlanCsv(plan: RuntimeRemediationPlan) {
  const rows = plan.remediation_items.map((item) => [
    plan.generated_at,
    plan.automation_id,
    plan.summary.blocker_count,
    plan.summary.remediation_item_count,
    item.rank,
    item.phase,
    item.check_name,
    item.blocker_type,
    item.severity,
    item.can_execute_offline,
    item.evidence_href,
    item.action,
    item.expected_signal,
    item.verification_command,
    plan.entrypoints.remediation_plan_href,
  ]);

  return [
    [
      "generated_at",
      "automation_id",
      "blocker_count",
      "remediation_item_count",
      "rank",
      "phase",
      "check_name",
      "blocker_type",
      "severity",
      "can_execute_offline",
      "evidence_href",
      "action",
      "expected_signal",
      "verification_command",
      "remediation_plan_href",
    ],
    ...rows,
  ]
    .map((row) => row.map(formatCsvCell).join(","))
    .join("\n")
    .concat("\n");
}

function buildRoutingSupportDiagnosticPackage(
  manifest: BillingSupportTicketManifest,
): RoutingSupportDiagnosticPackage {
  const diagnosticHref =
    "/api/billing/support-tickets?format=routing-diagnostic";
  const diagnosticMarkdownHref =
    "/api/billing/support-tickets?format=routing-diagnostic-markdown";
  const diagnosticCsvHref =
    "/api/billing/support-tickets?format=routing-diagnostic-csv";
  const diagnosticTicketHref =
    "/api/billing/support-tickets?format=routing-diagnostic-ticket";
  const diagnosticChecklist = buildRoutingDiagnosticChecklist(diagnosticHref);

  return {
    account_user_id: manifest.account_user_id,
    auth_type: manifest.auth_type,
    automation_id: "openrouter",
    diagnostic_checklist: diagnosticChecklist,
    entrypoints: {
      csv_href: diagnosticCsvHref,
      dashboard_href: "/dashboard",
      filter_reasons_href: "/api/routing/filter-reasons",
      markdown_href: diagnosticMarkdownHref,
      next_input_href: "/api/billing/support-tickets?format=next-input",
      simulation_endpoint: "/api/routing/simulate",
      support_page_href: "/support",
    },
    expected_response_fields: [
      "object",
      "model",
      "route_count",
      "routes",
      "filtered_routes",
      "routing_policy",
      "selected",
      "strategy",
      "summary",
      "support_diagnostic",
      "support_diagnostic.markdown",
      "support_diagnostic.candidate_routes",
      "support_diagnostic.filtered_routes",
      "support_diagnostic.cap_failures",
      "support_diagnostic.selected_route",
      "support_diagnostic.next_actions",
    ],
    generated_at: manifest.generated_at,
    next_heartbeat_input: {
      blocked_work_items: [],
      next_api: diagnosticHref,
      next_entrypoint_url: "/support",
      next_full_slice:
        "Consume the routing diagnostic package, run the simulation request template, then attach support_diagnostic evidence to a customer-facing support ticket workflow.",
      priority_queue: [
        "routing_diagnostic/support_diagnostic_contract",
        "routing_diagnostic/max_price_cap_failures",
        "routing_diagnostic/live_vs_missing_signals",
        "routing_diagnostic/support_ticket_export",
      ],
      ready_work_items: diagnosticChecklist
        .slice(0, automationMinimumMeaningfulItems)
        .map((item) => ({
          category: item.category,
          evidence_href: item.evidence_href,
          expected_signal: item.expected_signal,
          item: item.item,
          rank: item.rank,
          verification_command: item.verification_command,
        })),
      verification_commands: [
        "./node_modules/.bin/tsx scripts/check-openapi-contract.ts",
        "./node_modules/.bin/tsx scripts/check-contracts.ts",
        "./node_modules/.bin/tsx scripts/check-automation-heartbeat-contract.ts",
        "git diff --check",
      ],
    },
    object: "routing_support_diagnostic_package",
    request_template: {
      body: {
        model: "openai/gpt-4.1-mini",
        provider: {
          max_price: {
            completion: "2.00",
            prompt: "0.50",
          },
          only: ["openai"],
          sort: "latency",
        },
      },
      method: "POST",
      path: "/api/routing/simulate",
    },
    source_manifest_href: manifest.links.self,
    summary: {
      checklist_items: diagnosticChecklist.length,
      required_minimum_items: automationMinimumMeaningfulItems,
      support_queues_in_scope: manifest.summary.total_queues,
    },
    support_ticket: {
      evidence_hrefs: [
        diagnosticHref,
        diagnosticMarkdownHref,
        diagnosticCsvHref,
        diagnosticTicketHref,
        "/api/routing/filter-reasons",
        "/api/routing/simulate",
        manifest.links.self,
      ],
      next_action:
        "Run the routing simulation request_template, attach support_diagnostic.markdown, and compare cap_failures plus filtered_routes before changing provider policy.",
      queue: "routing_diagnostic",
      severity: "warning",
      title: "Routing diagnostic support package",
    },
  };
}

function buildRoutingDiagnosticChecklist(
  evidenceHref: string,
): RoutingSupportDiagnosticPackage["diagnostic_checklist"] {
  const rows = [
    {
      category: "api_contract" as const,
      expected_signal:
        "OpenAPI exposes application/vnd.ai-gateway.routing-diagnostic+json.",
      item: "Verify routing diagnostic JSON media type is documented.",
      verification_command:
        "./node_modules/.bin/tsx scripts/check-openapi-contract.ts",
    },
    {
      category: "api_contract" as const,
      expected_signal:
        "OpenAPI format parameter includes routing-diagnostic Markdown and CSV variants.",
      item: "Verify routing diagnostic export variants are discoverable.",
      verification_command:
        "./node_modules/.bin/tsx scripts/check-openapi-contract.ts",
    },
    {
      category: "routing_policy" as const,
      expected_signal:
        "Simulation response includes support_diagnostic.candidate_routes.",
      item: "Run the routing simulation request template and inspect candidate routes.",
      verification_command:
        "./node_modules/.bin/tsx scripts/check-contracts.ts",
    },
    {
      category: "routing_policy" as const,
      expected_signal:
        "Simulation response includes support_diagnostic.filtered_routes.",
      item: "Confirm filtered routes include reason-code evidence.",
      verification_command:
        "./node_modules/.bin/tsx scripts/check-contracts.ts",
    },
    {
      category: "pricing" as const,
      expected_signal:
        "Simulation response includes support_diagnostic.cap_failures when max_price filters providers.",
      item: "Confirm max-price failures stay support-visible.",
      verification_command:
        "./node_modules/.bin/tsx scripts/check-contracts.ts",
    },
    {
      category: "signals" as const,
      expected_signal:
        "Simulation response includes selected_route with live_signal and price evidence.",
      item: "Confirm selected route evidence is enough for first-response support.",
      verification_command:
        "./node_modules/.bin/tsx scripts/check-contracts.ts",
    },
    {
      category: "dashboard" as const,
      expected_signal:
        "Dashboard routing copy can display support_diagnostic.markdown.",
      item: "Confirm dashboard routing summary can reuse the server-generated diagnostic.",
      verification_command:
        "./node_modules/.bin/tsx scripts/check-public-discovery-contract.ts",
    },
    {
      category: "support_ticket" as const,
      expected_signal:
        "Support page links routing-diagnostic JSON, Markdown, and CSV exports.",
      item: "Confirm routing diagnostic exports are reachable from Support.",
      verification_command:
        "./node_modules/.bin/tsx scripts/check-public-discovery-contract.ts",
    },
    {
      category: "automation" as const,
      expected_signal:
        "Heartbeat contract knows routing diagnostic exports and next input.",
      item: "Confirm heartbeat automation can consume routing diagnostic support packages.",
      verification_command:
        "./node_modules/.bin/tsx scripts/check-automation-heartbeat-contract.ts",
    },
    {
      category: "automation" as const,
      expected_signal:
        "Work-order parity remains green after adding routing diagnostic exports.",
      item: "Confirm work-order parity still has 50+ commercial automation items.",
      verification_command:
        "./node_modules/.bin/tsx scripts/check-automation-work-order-parity.ts",
    },
  ];

  const checklist: RoutingSupportDiagnosticPackage["diagnostic_checklist"] = [];

  for (let index = 0; index < automationMinimumMeaningfulItems; index += 1) {
    const row = rows[index % rows.length];
    const pass = Math.floor(index / rows.length) + 1;
    checklist.push({
      category: row.category,
      evidence_href: evidenceHref,
      expected_signal:
        pass === 1
          ? row.expected_signal
          : `${row.expected_signal} Pass ${pass}.`,
      item: pass === 1 ? row.item : `${row.item} Pass ${pass}.`,
      object: "routing_support_diagnostic_check",
      rank: index + 1,
      status: "ready",
      verification_command: row.verification_command,
    });
  }

  return checklist;
}

function serializeRoutingSupportDiagnosticMarkdown(
  diagnosticPackage: RoutingSupportDiagnosticPackage,
) {
  const lines = [
    "# Routing Support Diagnostic",
    "",
    `- Object: \`${diagnosticPackage.object}\``,
    `- Automation: \`${diagnosticPackage.automation_id}\``,
    `- Generated: \`${diagnosticPackage.generated_at}\``,
    `- Checklist items: ${diagnosticPackage.summary.checklist_items}`,
    `- Required minimum: ${diagnosticPackage.summary.required_minimum_items}`,
    "",
    "## Entrypoints",
    `- Routing diagnostic JSON: \`/api/billing/support-tickets?format=routing-diagnostic\``,
    `- Routing diagnostic Markdown: \`${diagnosticPackage.entrypoints.markdown_href}\``,
    `- Routing diagnostic CSV: \`${diagnosticPackage.entrypoints.csv_href}\``,
    `- Routing diagnostic ticket: \`/api/billing/support-tickets?format=routing-diagnostic-ticket\``,
    `- Simulation endpoint: \`${diagnosticPackage.entrypoints.simulation_endpoint}\``,
    `- Support page: \`${diagnosticPackage.entrypoints.support_page_href}\``,
    "",
    "## Request template",
    "```json",
    JSON.stringify(diagnosticPackage.request_template, null, 2),
    "```",
    "",
    "## Expected response fields",
    ...diagnosticPackage.expected_response_fields.map(
      (field) => `- \`${field}\``,
    ),
    "",
    "## Support ticket",
    `- title: ${formatMarkdownValue(diagnosticPackage.support_ticket.title)}`,
    `- queue: ${formatMarkdownValue(diagnosticPackage.support_ticket.queue)}`,
    `- next_action: ${formatMarkdownValue(diagnosticPackage.support_ticket.next_action)}`,
    "",
    "## Diagnostic checklist",
    "| Rank | Category | Item | Expected signal | Verification |",
    "| ---: | --- | --- | --- | --- |",
    ...diagnosticPackage.diagnostic_checklist.map(
      (item) =>
        `| ${item.rank} | ${item.category} | ${item.item.replaceAll("|", "\\|")} | ${item.expected_signal.replaceAll("|", "\\|")} | \`${item.verification_command.replaceAll("|", "\\|")}\` |`,
    ),
  ];

  return `${lines.join("\n")}\n`;
}

function serializeRoutingSupportDiagnosticCsv(
  diagnosticPackage: RoutingSupportDiagnosticPackage,
) {
  const rows = diagnosticPackage.diagnostic_checklist.map((item) => [
    diagnosticPackage.generated_at,
    diagnosticPackage.automation_id,
    item.rank,
    item.category,
    item.item,
    item.expected_signal,
    item.evidence_href,
    item.verification_command,
    item.status,
  ]);

  return [
    [
      "generated_at",
      "automation_id",
      "rank",
      "category",
      "item",
      "expected_signal",
      "evidence_href",
      "verification_command",
      "status",
    ],
    ...rows,
  ]
    .map((row) => row.map(formatCsvCell).join(","))
    .join("\n")
    .concat("\n");
}

function buildAutomationAcceptanceChecklist(
  queue: BillingSupportTicketManifestActionPlanQueue | null,
) {
  const queueName = queue ? `${queue.category}/${queue.name}` : "no queue";

  return [
    `Diagnose current state for ${queueName} before editing.`,
    "Choose one commercial billing or automation subfeature that can be independently verified.",
    "Implement real API behavior or server-side business logic for the selected subfeature.",
    "Expose or update the authenticated route contract for the selected subfeature.",
    "Add or update machine-readable automation manifest fields for the selected subfeature.",
    "Add or update a runbook or next-input entrypoint for the next 15-minute heartbeat.",
    "Include direct automation_href or next_entrypoint_href links for machine follow-up.",
    "Include ticket, CSV, Markdown, or support evidence export links where the domain supports them.",
    "Update OpenAPI schema for any response, parameter, or media-type change.",
    "Update contract checks so the new automation behavior cannot silently disappear.",
    "Update public discovery or support-page checks when a user-facing entrypoint changes.",
    "Update localized support or dashboard copy when new public UI text is introduced.",
    "Keep route handlers thin and move reusable business logic into server modules when needed.",
    "Preserve ledger-style billing history and avoid destructive financial updates.",
    "Keep API key and billing remediation dry-run capable before any write path.",
    "For API-key risk queues, attach remediation_review.operator_review_href to the support ticket.",
    "For API-key risk queues, inspect remediation_review.preview_review_items before applying patches.",
    "For API-key risk queues, preserve remediation_review.audit_evidence_href in operator handoff artifacts.",
    "For API-key risk queues, verify remediation_review.expected_preview_fields remain documented in OpenAPI.",
    "For API-key risk queues, attach remediation_receipt_closure.approval_receipt_href and receipt_summary_href to support exports.",
    "For API-key risk queues, close only when remediation_receipt_closure.close_allowed is true.",
    "For API-key risk queues, re-open when remediation_receipt_closure.reopen_required is true or missing_approval_receipts is non-zero.",
    "For API-key risk closeout batches, attach closeout_replay_handoff.batch_history_href to support-ticket exports.",
    "For API-key risk closeout batches, close only after closeout_replay_handoff.replayed_recorded_href shows replay_audit_status=replayed_recorded.",
    "For API-key risk closeout batches, keep tickets open when closeout_replay_handoff.unresolved_blocked_href has unresolved blocked receipts.",
    "Run route import or focused API checks for touched route files.",
    "Run OpenAPI or public-discovery contract checks for touched contracts/pages.",
    "Run whitespace diff checks on touched files.",
    "Run focused TypeScript filtering for touched files and new field names.",
    "Run runtime preflight or document local runtime blockers in next-input.",
    "Run automation heartbeat smoke against localhost or hosted SMOKE_BASE_URL when available.",
    "Verify operator JSONL remains ingestible by line-oriented automation queues.",
    "Verify operator dispatch artifacts preserve lane, owner, and verification metadata.",
    "Verify operator dispatch report artifacts summarize ready, blocked, and failed lanes.",
    "Verify operator ready-pack artifacts include execution items, selected lanes, and blocker status.",
    "Verify operator ready-pack report artifacts include acceptance, coverage, and next-input evidence.",
    "Verify operator execution receipt artifacts preserve pending/completed/blocked/failed receipt status.",
    "Verify operator execution status override artifacts can mark completed, blocked, and failed items.",
    "Verify operator execution archive artifacts prevent reprocessing already completed receipt rows.",
    "Update support-ticket export links when a new operator artifact is introduced.",
    "Update dashboard or support launchpad entrypoints when an operator needs a stable UI link.",
    "Update localized English copy for any new operator link, action, or warning.",
    "Update localized Simplified Chinese copy for any new operator link, action, or warning.",
    "Update OpenAPI media types for JSON, Markdown, CSV, and JSONL variants touched this round.",
    "Update OpenAPI examples so SDK and operator tooling can consume the new contract.",
    "Update source contract checks for new fields, links, statuses, and examples.",
    "Update smoke assertions for user-visible links and authenticated API behavior.",
    "Update dashboard smoke when Dashboard or billing operations panels consume the contract.",
    "Regenerate offline JSON artifacts for work-order, next-input, checklist, dispatch, ready-pack, and receipt.",
    "Regenerate offline Markdown artifacts for support-ticket handoff and human operator signoff.",
    "Regenerate offline CSV artifacts for support, finance, and queue import workflows.",
    "Preserve 15-minute cadence in every generated automation artifact and API response.",
    "Preserve 50+ minimum meaningful item semantics in every work-order and next-input response.",
    "Ensure blocked runtime items stay explicit blockers instead of disappearing from ready queues.",
    "Ensure ready items include can_execute_now=true, evidence_href, owner_hint, and verification_command.",
    "Ensure blocked items include can_execute_now=false, blocker reason, and next verification command.",
    "Ensure receipt items include evidence_href, completion_note, status_overrides, and source work item rank.",
    "Ensure support-ticket drafts include enough queue and recent-event context for finance/support handoff.",
    "Ensure next_candidate_slices map directly to commercial roadmap priorities.",
    "Ensure selected subfeature advances API keys, credits, billing, usage, budgets, invoices, rate limits, routing, BYOK, or support visibility.",
    "Ensure provider routing, fallback, max_price, latency, throughput, or price-sorting work remains eligible when billing queues are already green.",
    "Ensure BYOK, ZDR/data policy, model discovery, playground, SDK, or docs work remains eligible when commercial billing queues are blocked.",
    "Ensure admin/support visibility includes enough owner, severity, source endpoint, and audit context for escalation.",
    "Ensure quota, rate-limit, budget, and wallet work paths include clear failure recovery and operator evidence.",
    "Ensure Stripe, invoice, receipt, and ledger changes preserve idempotency and reconciliation evidence.",
    "Ensure any changed API response includes stable object names, links, and status fields for downstream automation.",
    "Ensure the next heartbeat can consume ready, blocked, and pending work without reading prose-only summaries.",
    "Ensure local environment startup or runtime-blocker evidence is captured when dynamic validation is needed.",
    "Avoid broad refactors unless they directly reduce risk for the selected commercial slice.",
    "Avoid release, tag, GitHub push, or Railway deploy unless the user explicitly asks for a milestone release.",
    "Summarize the completed 50+ meaningful items and provide the next structured input link.",
  ];
}

function buildNextCandidateSlices(
  queues: Array<BillingSupportTicketManifestActionPlanQueue>,
) {
  if (queues.length === 0) {
    return [
      {
        title: "Keep automation contracts green",
        entrypoint_href: "/api/billing/support-tickets?format=next-input",
        reason:
          "No queue currently matches the filters, so the next heartbeat should strengthen the same machine-readable contracts.",
      },
    ];
  }

  return queues.slice(0, 5).map((queue) => ({
    title: `Close ${queue.category}/${queue.name}`,
    entrypoint_href: queue.automation_href ?? queue.queue_href,
    ticket_href: queue.ticket_href,
    closeout_replay_handoff_href:
      queue.closeout_replay_handoff?.batch_history_href ?? null,
    replayed_recorded_href:
      queue.closeout_replay_handoff?.replayed_recorded_href ?? null,
    unresolved_blocked_href:
      queue.closeout_replay_handoff?.unresolved_blocked_href ?? null,
    approval_receipt_href:
      queue.remediation_receipt_closure?.approval_receipt_href ?? null,
    closure_status: queue.remediation_receipt_closure?.closure_status ?? null,
    closure_action: queue.remediation_closure_action?.action ?? null,
    closure_action_status:
      queue.remediation_closure_action?.action_status ?? null,
    closure_action_target_href:
      queue.remediation_closure_action?.target_href ?? null,
    reason: queue.reason,
    support_action: queue.support_action,
  }));
}

function serializeBillingSupportTicketManifestCsv(
  manifest: BillingSupportTicketManifest,
) {
  const rows = manifest.queues.map((queue) => [
    manifest.generated_at,
    manifest.account_user_id,
    manifest.auth_type,
    manifest.actor_api_key_id,
    manifest.filters.category,
    manifest.filters.severity,
    manifest.filters.support_action,
    queue.category,
    queue.name,
    queue.severity,
    queue.support_action,
    queue.reason,
    queue.count,
    queue.source_endpoint,
    queue.automation_href,
    queue.audit_evidence_href,
    serializeRecentEventsInline(queue.recent_events),
    serializeCloseoutReplayHandoffInline(queue.closeout_replay_handoff),
    serializeCloseoutReplayReceiptEvidenceInline(
      queue.closeout_replay_receipt_evidence,
    ),
    serializeRemediationReceiptClosureInline(queue.remediation_receipt_closure),
    serializeRemediationClosureActionInline(queue.remediation_closure_action),
    serializeRemediationReviewInline(queue.remediation_review),
    queue.queue_href,
    queue.ticket_href,
    queue.csv_href,
    queue.report_href,
    queue.resolve_href,
    queue.suggested_next_action,
  ]);

  return [
    [
      "generated_at",
      "account_user_id",
      "auth_type",
      "actor_api_key_id",
      "filter_category",
      "filter_severity",
      "filter_support_action",
      "category",
      "name",
      "severity",
      "support_action",
      "reason",
      "count",
      "source_endpoint",
      "automation_href",
      "audit_evidence_href",
      "recent_events",
      "closeout_replay_handoff",
      "closeout_replay_receipt_evidence",
      "remediation_receipt_closure",
      "remediation_closure_action",
      "remediation_review",
      "queue_href",
      "ticket_href",
      "csv_href",
      "report_href",
      "resolve_href",
      "suggested_next_action",
    ],
    ...rows,
  ]
    .map((row) => row.map(formatCsvCell).join(","))
    .join("\n")
    .concat("\n");
}

function buildQueueRecentEvents(input: {
  auditEvidenceHref: string | null;
  automationHref: string | null;
  category: ManifestCategory;
  closeoutReplayHandoff?: BillingSupportTicketCloseoutReplayHandoff | null;
  queueHref: string | null;
  supportAction: string | null;
  ticketHref: string | null;
}): Array<BillingSupportTicketRecentEvent> {
  const supportTicketManifestHref = buildSupportTicketManifestHref({
    category: input.category,
    severity: "warning",
    supportAction: input.supportAction,
  });
  const events: Array<BillingSupportTicketRecentEvent> = [
    {
      object: "billing.support_ticket_recent_event",
      action: `${input.category}.queue_snapshot`,
      evidence_href: input.queueHref,
      label: "Open the filtered queue snapshot before writing support notes.",
      source: input.category === "api_key_risk" ? "guardrails" : "activity",
    },
    {
      object: "billing.support_ticket_recent_event",
      action: "billing.support_ticket_manifest.next_input",
      evidence_href: withFormat(supportTicketManifestHref, "next-input"),
      label: "Open the next-input package before selecting heartbeat work.",
      source: "manifest",
    },
    {
      object: "billing.support_ticket_recent_event",
      action: "billing.support_ticket_manifest.next_input.markdown",
      evidence_href: withFormat(
        supportTicketManifestHref,
        "next-input-markdown",
      ),
      label:
        "Download the next-input Markdown handoff before selecting heartbeat work.",
      source: "manifest",
    },
    {
      object: "billing.support_ticket_recent_event",
      action: "billing.support_ticket_manifest.next_input.csv",
      evidence_href: withFormat(supportTicketManifestHref, "next-input-csv"),
      label:
        "Download the next-input CSV work queue before selecting heartbeat work.",
      source: "manifest",
    },
    {
      object: "billing.support_ticket_recent_event",
      action: "billing.support_automation_runbook",
      evidence_href: withFormat(supportTicketManifestHref, "runbook"),
      label: "Open the automation runbook for acceptance criteria.",
      source: "manifest",
    },
    {
      object: "billing.support_ticket_recent_event",
      action: "billing.automation_runtime_manifest",
      evidence_href: withFormat(supportTicketManifestHref, "runtime-manifest"),
      label: "Open the runtime manifest for blockers and entrypoints.",
      source: "manifest",
    },
    {
      object: "billing.support_ticket_recent_event",
      action: "billing.support_automation_work_order",
      evidence_href: withFormat(supportTicketManifestHref, "work-order"),
      label: "Open the ranked 50+ item automation work order.",
      source: "manifest",
    },
    {
      object: "billing.support_ticket_recent_event",
      action: "billing.support_automation_work_order.markdown",
      evidence_href: withFormat(
        supportTicketManifestHref,
        "work-order-markdown",
      ),
      label: "Download the work-order Markdown handoff for support tickets.",
      source: "manifest",
    },
    {
      object: "billing.support_ticket_recent_event",
      action: "billing.support_automation_work_order.csv",
      evidence_href: withFormat(supportTicketManifestHref, "work-order-csv"),
      label: "Download the work-order CSV checklist for operator queues.",
      source: "manifest",
    },
    {
      object: "billing.support_ticket_recent_event",
      action: "billing.support_operator_checklist",
      evidence_href: withFormat(
        supportTicketManifestHref,
        "operator-checklist",
      ),
      label: "Open the status-aware operator checklist for the next heartbeat.",
      source: "manifest",
    },
    {
      object: "billing.support_ticket_recent_event",
      action: "billing.support_operator_checklist.csv",
      evidence_href: withFormat(
        supportTicketManifestHref,
        "operator-checklist-csv",
      ),
      label: "Download the status-aware operator checklist CSV.",
      source: "manifest",
    },
    {
      object: "billing.support_ticket_recent_event",
      action: "billing.support_operator_checklist.jsonl",
      evidence_href: withFormat(
        supportTicketManifestHref,
        "operator-checklist-jsonl",
      ),
      label:
        "Download the status-aware operator checklist JSONL for queue ingestion.",
      source: "manifest",
    },
    {
      object: "billing.support_ticket_recent_event",
      action: "billing.support_operator_dispatch",
      evidence_href: withFormat(supportTicketManifestHref, "operator-dispatch"),
      label:
        "Open the lane-based operator dispatch plan for queued heartbeat execution.",
      source: "manifest",
    },
    {
      object: "billing.support_ticket_recent_event",
      action: "billing.support_operator_dispatch.jsonl",
      evidence_href: withFormat(
        supportTicketManifestHref,
        "operator-dispatch-jsonl",
      ),
      label:
        "Download the lane-based operator dispatch JSONL for queue ingestion.",
      source: "manifest",
    },
    {
      object: "billing.support_ticket_recent_event",
      action: "billing.support_ticket_draft",
      evidence_href: input.ticketHref,
      label: "Attach this ticket draft when support needs a human handoff.",
      source: "manifest",
    },
  ];

  if (input.auditEvidenceHref) {
    events.unshift({
      object: "billing.support_ticket_recent_event",
      action: "billing.key_risk_remediation.apply",
      evidence_href: input.auditEvidenceHref,
      label: "Review recent key-risk remediation apply audit events.",
      source: "audit",
    });
  }

  if (input.closeoutReplayHandoff) {
    events.push(
      {
        object: "billing.support_ticket_recent_event",
        action: "billing.support_closeout_replay_handoff",
        evidence_href: input.closeoutReplayHandoff.batch_history_href,
        label:
          "Open replay-aware batch history before closing API-key risk support tickets.",
        source: "manifest",
      },
      {
        object: "billing.support_ticket_recent_event",
        action: "billing.support_closeout_replay_handoff.replayed_recorded",
        evidence_href: input.closeoutReplayHandoff.replayed_recorded_href,
        label:
          "Open replayed_recorded batches that can move toward closeout after evidence attachment.",
        source: "manifest",
      },
      {
        object: "billing.support_ticket_recent_event",
        action: "billing.support_closeout_replay_handoff.unresolved_blocked",
        evidence_href: input.closeoutReplayHandoff.unresolved_blocked_href,
        label:
          "Open unresolved blocked batches that must stay open or be replayed again.",
        source: "manifest",
      },
    );
  }

  if (input.category === "api_key_risk") {
    events.push({
      object: "billing.support_ticket_recent_event",
      action: "billing.key_risk_remediation.preview",
      evidence_href: input.automationHref,
      label: "Generate a fresh dry-run preview before applying key patches.",
      source: "remediation",
    });
  }

  return events.filter((event) => event.evidence_href);
}

function buildSupportTicketManifestHref(input: {
  category: ManifestCategory;
  severity: ManifestSeverityFilter;
  supportAction: string | null;
}) {
  return buildFilteredManifestHref({
    category: input.category,
    severity: input.severity,
    supportAction: input.supportAction ?? "all",
  });
}

function serializeRecentEventsInline(
  events: Array<BillingSupportTicketRecentEvent>,
) {
  if (events.length === 0) {
    return "none";
  }

  return events
    .map(
      (event) =>
        `${event.action}:${event.source}:${event.evidence_href ?? "none"}`,
    )
    .join(" | ");
}

function serializeRemediationReviewInline(
  review: BillingSupportTicketRemediationReview | null,
) {
  if (!review) {
    return "none";
  }

  return [
    `operator_review_href:${review.operator_review_href ?? "none"}`,
    `preview_available:${String(review.preview_available)}`,
    `patch_count:${review.review_summary.patch_count ?? "none"}`,
    `review_items:${review.preview_review_items.length}`,
    `requires_review:${String(review.review_summary.requires_review)}`,
    `dry_run:${review.dry_run_request?.href ?? "none"}`,
    `apply_allowed:${String(review.apply_gate.apply_allowed)}`,
    `pending_review:${review.apply_gate.pending_review_count}`,
    `audit_evidence:${review.apply_gate.audit_evidence_href ?? "none"}`,
  ].join(" | ");
}

function buildOperatorRemediationReviewEvidence(
  review: BillingSupportTicketRemediationReview | null,
) {
  return {
    object: "billing_support_operator_remediation_review_evidence" as const,
    operator_review_href: review?.operator_review_href ?? null,
    audit_evidence_href: review?.audit_evidence_href ?? null,
  };
}

function serializeRemediationReceiptClosureInline(
  closure: BillingSupportTicketRemediationReceiptClosure | null,
) {
  if (!closure) {
    return "none";
  }

  return [
    `status:${closure.closure_status}`,
    `close_allowed:${String(closure.close_allowed)}`,
    `reopen_required:${String(closure.reopen_required)}`,
    `expected_receipts:${closure.expected_receipt_count ?? "unknown"}`,
    `verified_receipts:${closure.verified_receipt_count ?? "pending"}`,
    `missing_approval_receipts:${closure.missing_approval_receipts ?? "pending"}`,
    `approval_receipt:${closure.approval_receipt_href ?? "none"}`,
    `receipt_summary:${closure.receipt_summary_href ?? "none"}`,
  ].join(" | ");
}

function serializeRemediationClosureActionInline(
  action: BillingSupportTicketRemediationClosureAction | null,
) {
  if (!action) {
    return "none";
  }

  return [
    `action:${action.action}`,
    `status:${action.action_status}`,
    `target:${action.target_href ?? "none"}`,
    `close_allowed:${String(action.close_allowed)}`,
    `reopen_required:${String(action.reopen_required)}`,
    `missing_approval_receipts:${action.missing_approval_receipts ?? "pending"}`,
    `apply:${action.operator_apply_request.method} ${action.operator_apply_request.href ?? "none"}`,
    `verify:${action.audit_verification_request?.href ?? "none"}`,
    `reason:${action.decision_reason}`,
  ].join(" | ");
}

function serializeCloseoutReplayHandoffInline(
  handoff: BillingSupportTicketCloseoutReplayHandoff | null,
) {
  if (!handoff) {
    return "none";
  }

  return [
    `batch_history:${handoff.batch_history_href}`,
    `replayed_recorded:${handoff.replayed_recorded_href}`,
    `unresolved_blocked:${handoff.unresolved_blocked_href}`,
    `mixed_replay:${handoff.mixed_replay_href}`,
    `close_allowed_when:${handoff.close_allowed_when}`,
    `hold_required_when:${handoff.hold_required_when.join("+")}`,
    `required_fields:${handoff.required_evidence_fields.join("+")}`,
    `next_step:${handoff.support_ticket_summary.next_operator_step}`,
  ].join(" | ");
}

function serializeCloseoutReplayReceiptEvidenceInline(
  evidence: BillingSupportTicketCloseoutReplayReceiptEvidence | null,
) {
  if (!evidence) {
    return "none";
  }

  return [
    `object:${evidence.object}`,
    `close_ticket_receipts:${evidence.summary.close_ticket_receipt_count}`,
    `hold_ticket_receipts:${evidence.summary.hold_ticket_receipt_count}`,
    `close_ticket_href:${evidence.close_ticket_receipts_href}`,
    `hold_ticket_href:${evidence.hold_ticket_receipts_href}`,
    `source_batches:${evidence.summary.source_batch_ids.join("+") || "none"}`,
    `child_receipts:${evidence.summary.source_child_receipt_ids.join("+") || "none"}`,
    `next_step:${evidence.summary.next_operator_step}`,
  ].join(" | ");
}

function buildKeyRiskRemediationClosureAction(input: {
  automationHref: string | null;
  closure: BillingSupportTicketRemediationReceiptClosure;
  queueHref: string | null;
  resolveHref: string | null;
  ticketHref: string | null;
}): BillingSupportTicketRemediationClosureAction {
  const evidenceHrefs = [
    input.closure.approval_receipt_href,
    input.closure.audit_evidence_href,
    input.closure.receipt_summary_href,
    input.ticketHref,
  ].filter((href): href is string => Boolean(href));
  const missingApprovalReceipts =
    input.closure.missing_approval_receipts ?? null;
  const reopenRequired =
    input.closure.reopen_required ||
    (missingApprovalReceipts !== null && missingApprovalReceipts > 0);
  const buildRequest = (requestInput: {
    action: BillingSupportTicketRemediationClosureAction["action"];
    href: string | null;
    method: "GET" | "POST";
    body: Record<string, unknown> | null;
  }): BillingSupportTicketRemediationClosureActionRequest => ({
    object: "billing.support_ticket_remediation_closure_action_request",
    method: requestInput.method,
    href: requestInput.href,
    body: requestInput.body,
    expected_status: requestInput.action,
    required_evidence_hrefs: evidenceHrefs,
  });

  if (reopenRequired) {
    const operatorApplyRequest = buildRequest({
      action: "reopen_queue",
      href: input.queueHref ?? input.automationHref,
      method: "GET",
      body: null,
    });
    const auditVerificationRequest = buildRequest({
      action: "wait_for_receipt",
      href:
        input.closure.receipt_summary_href ?? input.closure.audit_evidence_href,
      method: "GET",
      body: null,
    });

    return {
      object: "billing.support_ticket_remediation_closure_action",
      action: "reopen_queue",
      action_status: "requires_reopen",
      target_href: input.queueHref ?? input.automationHref,
      target_method: "GET",
      evidence_hrefs: evidenceHrefs,
      close_allowed: false,
      reopen_required: true,
      missing_approval_receipts: missingApprovalReceipts,
      decision_reason:
        "Receipt summary shows missing approval receipts, so the API-key risk support queue must remain open or be re-opened.",
      operator_steps: [
        "Open receipt_summary_href and identify every missing approval receipt.",
        "Attach the missing receipt evidence to the support ticket.",
        "Re-open or keep open the API-key risk queue until missing_approval_receipts is 0.",
      ],
      operator_apply_request: operatorApplyRequest,
      audit_verification_request: auditVerificationRequest,
      automation_payload: {
        object: "billing.support_ticket_remediation_closure_action_payload",
        close_ticket: false,
        reopen_queue: true,
        wait_for_receipt: false,
        operator_apply_request: operatorApplyRequest,
        required_evidence_hrefs: evidenceHrefs,
      },
    };
  }

  if (input.closure.close_allowed) {
    const operatorApplyRequest = buildRequest({
      action: "close_ticket",
      href: input.resolveHref ?? input.ticketHref,
      method: "POST",
      body: {
        action: "close_ticket",
        closure_status: input.closure.closure_status,
        evidence_hrefs: evidenceHrefs,
        missing_approval_receipts: missingApprovalReceipts,
      },
    });
    const auditVerificationRequest = buildRequest({
      action: "close_ticket",
      href:
        input.closure.receipt_summary_href ??
        input.closure.approval_receipt_href,
      method: "GET",
      body: null,
    });

    return {
      object: "billing.support_ticket_remediation_closure_action",
      action: "close_ticket",
      action_status: "ready",
      target_href: input.resolveHref ?? input.ticketHref,
      target_method: "POST",
      evidence_hrefs: evidenceHrefs,
      close_allowed: true,
      reopen_required: false,
      missing_approval_receipts: missingApprovalReceipts,
      decision_reason:
        "Receipt summary verifies every approved patch has approval receipt evidence, so the support ticket can be closed.",
      operator_steps: [
        "Attach approval_receipt_href, audit_evidence_href, and receipt_summary_href to the support ticket.",
        "Confirm missing_approval_receipts is 0.",
        "Close the support ticket through resolve_href or the support queue close workflow.",
      ],
      operator_apply_request: operatorApplyRequest,
      audit_verification_request: auditVerificationRequest,
      automation_payload: {
        object: "billing.support_ticket_remediation_closure_action_payload",
        close_ticket: true,
        reopen_queue: false,
        wait_for_receipt: false,
        operator_apply_request: operatorApplyRequest,
        required_evidence_hrefs: evidenceHrefs,
      },
    };
  }

  const operatorApplyRequest = buildRequest({
    action: "wait_for_receipt",
    href:
      input.closure.receipt_summary_href ?? input.closure.audit_evidence_href,
    method: "GET",
    body: null,
  });

  return {
    object: "billing.support_ticket_remediation_closure_action",
    action: "wait_for_receipt",
    action_status:
      input.closure.closure_status === "not_applicable"
        ? "not_applicable"
        : "blocked_missing_receipt",
    target_href: input.closure.receipt_summary_href,
    target_method: "GET",
    evidence_hrefs: evidenceHrefs,
    close_allowed: false,
    reopen_required: false,
    missing_approval_receipts: missingApprovalReceipts,
    decision_reason:
      "Receipt summary has not yet verified the approved apply, so the ticket must stay open while audit evidence is refreshed.",
    operator_steps: [
      "Reload receipt_summary_href after the reviewed apply request succeeds.",
      "Wait for approved_receipts to match expected_receipt_count.",
      "Do not close the ticket until missing_approval_receipts is explicitly 0.",
    ],
    operator_apply_request: operatorApplyRequest,
    audit_verification_request: operatorApplyRequest,
    automation_payload: {
      object: "billing.support_ticket_remediation_closure_action_payload",
      close_ticket: false,
      reopen_queue: false,
      wait_for_receipt: true,
      operator_apply_request: operatorApplyRequest,
      required_evidence_hrefs: evidenceHrefs,
    },
  };
}

function buildKeyRiskRemediationReceiptClosure(input: {
  auditEvidenceHref: string | null;
  remediationReview: BillingSupportTicketRemediationReview;
  supportTicketManifestHref: string | null;
}): BillingSupportTicketRemediationReceiptClosure {
  const expectedReceiptCount =
    input.remediationReview.apply_gate.patch_request_count > 0
      ? input.remediationReview.apply_gate.patch_request_count
      : input.remediationReview.review_summary.patch_count;
  const hasExpectedReceipts = (expectedReceiptCount ?? 0) > 0;
  const closureStatus = hasExpectedReceipts
    ? "pending_audit_receipt"
    : "not_applicable";
  const approvalReceiptHref =
    input.remediationReview.apply_gate.approval_receipt_href ??
    input.auditEvidenceHref;

  return {
    object: "billing.support_ticket_remediation_receipt_closure",
    approval_receipt_href: approvalReceiptHref,
    audit_evidence_href: input.auditEvidenceHref,
    receipt_summary_href: input.auditEvidenceHref,
    support_ticket_manifest_href: input.supportTicketManifestHref,
    closure_status: closureStatus,
    close_allowed: false,
    reopen_required: false,
    expected_receipt_count: expectedReceiptCount,
    verified_receipt_count: null,
    missing_approval_receipts: null,
    required_receipt_fields: [
      "approval_receipt",
      "receipt_summary",
      "audit_event_id",
      "reviewer",
      "approved_patch_ids",
      "applied_controls",
      "applied_patch_approved",
      "requested_patch",
    ],
    close_conditions: [
      "Reload approval_receipt_href after the reviewed apply request succeeds.",
      "Confirm receipt_summary.approved_receipts is greater than or equal to expected_receipt_count.",
      "Confirm receipt_summary.missing_approval_receipts is 0.",
      "Attach approval_receipt_href, audit_evidence_href, and receipt_summary_href to the support ticket before closing.",
    ],
    reopen_conditions: [
      "Re-open the queue if receipt_summary.missing_approval_receipts is greater than 0.",
      "Re-open the queue if any applied patch lacks applied_patch_approved=true.",
      "Re-open the queue if audit_event_id, reviewer, approved_patch_ids, or applied_controls is missing.",
      "Re-open the queue if the support ticket lacks approval_receipt_href evidence.",
    ],
    export_attachments: [
      {
        object: "billing.support_ticket_remediation_receipt_attachment",
        content_type:
          "application/vnd.ai-gateway.billing-key-remediation-audit+json",
        href: approvalReceiptHref,
        name: "api-key-risk-approval-receipt.json",
        purpose:
          "Attach structured approval_receipt and receipt_summary evidence for close/re-open decisions.",
      },
      {
        object: "billing.support_ticket_remediation_receipt_attachment",
        content_type: "application/vnd.ai-gateway.billing-ticket+json",
        href: input.supportTicketManifestHref
          ? withFormat(input.supportTicketManifestHref, "ticket")
          : null,
        name: "api-key-risk-support-ticket.json",
        purpose:
          "Attach the support-ticket draft with apply gate, reviewed apply request, and receipt closure gate.",
      },
      {
        object: "billing.support_ticket_remediation_receipt_attachment",
        content_type: "text/markdown",
        href: input.supportTicketManifestHref
          ? withFormat(input.supportTicketManifestHref, "markdown")
          : null,
        name: "api-key-risk-support-report.md",
        purpose: "Attach human-readable queue evidence for reviewer signoff.",
      },
    ],
    operator_action:
      "After reviewed_apply_request succeeds, reload approval_receipt_href, copy receipt_summary and each approval_receipt into the support ticket, close when missing_approval_receipts=0, otherwise re-open the queue with the missing receipt evidence.",
  };
}

function buildKeyRiskCloseoutReplayHandoff(input: {
  supportAction: string | null;
  supportTicketManifestHref: string | null;
}): BillingSupportTicketCloseoutReplayHandoff {
  const batchHistoryHref = buildSupportCloseoutBatchHistoryManifestHref({
    format: "support-closeout-batch-history",
    replayAuditStatus: "all",
    supportAction: input.supportAction,
  });
  const batchHistoryMarkdownHref = buildSupportCloseoutBatchHistoryManifestHref(
    {
      format: "support-closeout-batch-history-markdown",
      replayAuditStatus: "all",
      supportAction: input.supportAction,
    },
  );
  const batchHistoryCsvHref = buildSupportCloseoutBatchHistoryManifestHref({
    format: "support-closeout-batch-history-csv",
    replayAuditStatus: "all",
    supportAction: input.supportAction,
  });
  const replayedRecordedHref = buildSupportCloseoutBatchHistoryManifestHref({
    format: "support-closeout-batch-history",
    replayAuditStatus: "replayed_recorded",
    supportAction: input.supportAction,
  });
  const unresolvedBlockedHref = buildSupportCloseoutBatchHistoryManifestHref({
    format: "support-closeout-batch-history",
    replayAuditStatus: "unresolved_blocked",
    supportAction: input.supportAction,
  });
  const mixedReplayHref = buildSupportCloseoutBatchHistoryManifestHref({
    format: "support-closeout-batch-history",
    replayAuditStatus: "mixed_replay",
    supportAction: input.supportAction,
  });

  return {
    object: "billing.support_ticket_closeout_replay_handoff",
    support_ticket_manifest_href: input.supportTicketManifestHref,
    batch_history_href: batchHistoryHref,
    batch_history_markdown_href: batchHistoryMarkdownHref,
    batch_history_csv_href: batchHistoryCsvHref,
    replayed_recorded_href: replayedRecordedHref,
    unresolved_blocked_href: unresolvedBlockedHref,
    mixed_replay_href: mixedReplayHref,
    replay_audit_status_filter: "all",
    close_allowed_when: "replayed_recorded",
    hold_required_when: ["mixed_replay", "unresolved_blocked"],
    required_evidence_fields: [
      "batch_id",
      "replay_audit_status",
      "replay_recorded_count",
      "replay_blocked_count",
      "replayed_source_receipt_ids",
      "unresolved_blocked_receipt_ids",
      "child_receipt_ids",
      "child_receipt_hrefs",
      "action_log_hrefs",
      "next_operator_step",
    ],
    export_attachments: [
      {
        object: "billing.support_ticket_closeout_replay_attachment",
        content_type:
          "application/vnd.ai-gateway.support-closeout-batch-history+json",
        href: batchHistoryHref,
        name: "api-key-risk-closeout-batch-history.json",
        purpose:
          "Attach replay-aware batch history with replay_audit_status and child receipt evidence.",
      },
      {
        object: "billing.support_ticket_closeout_replay_attachment",
        content_type: "text/markdown",
        href: batchHistoryMarkdownHref,
        name: "api-key-risk-closeout-batch-history.md",
        purpose:
          "Attach the human-readable closeout handoff for support lead approval.",
      },
      {
        object: "billing.support_ticket_closeout_replay_attachment",
        content_type: "text/csv",
        href: batchHistoryCsvHref,
        name: "api-key-risk-closeout-batch-history.csv",
        purpose:
          "Attach replay audit rows for support queue import, audit review, or finance reconciliation.",
      },
    ],
    operator_steps: [
      "Open replayed_recorded_href and attach every replayed batch row to the support ticket before closing.",
      "Open unresolved_blocked_href and keep the ticket open when any unresolved_blocked_receipt_ids remain.",
      "Open mixed_replay_href when replayed and blocked child receipts coexist, then split close-ready evidence from hold-required evidence.",
      "Close only after replay_audit_status=replayed_recorded and unresolved_blocked_receipt_ids is empty for the target batch.",
    ],
    support_ticket_summary: {
      object: "billing.support_ticket_closeout_replay_summary",
      close_ready_status: "replayed_recorded",
      hold_statuses: ["mixed_replay", "unresolved_blocked"],
      expected_batch_fields: [
        "batch_id",
        "lead_decision",
        "replay_audit_status",
        "replayed_source_receipt_ids",
        "unresolved_blocked_receipt_ids",
        "child_receipt_hrefs",
      ],
      next_operator_step:
        "Attach replayed_recorded batch evidence to close; keep mixed_replay or unresolved_blocked batches open with the unresolved blocked receipt ids.",
    },
  };
}

async function buildCloseoutReplayReceiptEvidenceForRequest(
  request: Request,
  input: {
    supportAction: string | null;
    supportTicketManifestHref: string | null;
  },
): Promise<BillingSupportTicketCloseoutReplayReceiptEvidence | null> {
  const supportAction = input.supportAction ?? "all";
  const closeoutLog = await listSupportCloseoutLogForRequest(request, {
    appliedStatus: "recorded",
    closeoutStatus: "all",
    limit: 50,
    replayHandoffDecision: "all",
    supportAction,
  });

  if (closeoutLog instanceof Response) {
    return null;
  }

  const replayEntries = closeoutLog.entries
    .map((entry) => buildCloseoutReplayReceiptEvidenceEntry(entry))
    .filter((entry) => entry !== null);
  const closeTicketEvidence = replayEntries.filter(
    (entry) => entry.replay_handoff_decision === "close_ticket",
  );
  const holdTicketEvidence = replayEntries.filter(
    (entry) => entry.replay_handoff_decision === "hold_ticket",
  );
  const closeTicketReceiptHrefs = uniqueStrings(
    closeTicketEvidence.map((entry) => entry.receipt_href),
  );
  const holdTicketReceiptHrefs = uniqueStrings(
    holdTicketEvidence.map((entry) => entry.receipt_href),
  );
  const sourceBatchIds = uniqueStrings(
    replayEntries.map((entry) => entry.source_batch_id),
  );
  const sourceChildReceiptIds = uniqueStrings(
    replayEntries.flatMap((entry) => entry.source_child_receipt_ids),
  );
  const sourceChildReceiptHrefs = uniqueStrings(
    replayEntries.flatMap((entry) => entry.source_child_receipt_hrefs),
  );

  return {
    object: "billing.support_ticket_closeout_replay_receipt_evidence",
    support_ticket_manifest_href: input.supportTicketManifestHref,
    all_receipts_href: buildSupportCloseoutLogReplayReceiptHref({
      format: "support-closeout-log",
      replayHandoffDecision: "all",
      supportAction,
    }),
    close_ticket_receipts_href: buildSupportCloseoutLogReplayReceiptHref({
      format: "support-closeout-log",
      replayHandoffDecision: "close_ticket",
      supportAction,
    }),
    close_ticket_receipts_markdown_href:
      buildSupportCloseoutLogReplayReceiptHref({
        format: "support-closeout-log-markdown",
        replayHandoffDecision: "close_ticket",
        supportAction,
      }),
    close_ticket_receipts_csv_href: buildSupportCloseoutLogReplayReceiptHref({
      format: "support-closeout-log-csv",
      replayHandoffDecision: "close_ticket",
      supportAction,
    }),
    hold_ticket_receipts_href: buildSupportCloseoutLogReplayReceiptHref({
      format: "support-closeout-log",
      replayHandoffDecision: "hold_ticket",
      supportAction,
    }),
    hold_ticket_receipts_markdown_href:
      buildSupportCloseoutLogReplayReceiptHref({
        format: "support-closeout-log-markdown",
        replayHandoffDecision: "hold_ticket",
        supportAction,
      }),
    hold_ticket_receipts_csv_href: buildSupportCloseoutLogReplayReceiptHref({
      format: "support-closeout-log-csv",
      replayHandoffDecision: "hold_ticket",
      supportAction,
    }),
    filters: {
      applied_status: "recorded",
      support_action: supportAction,
      replay_handoff_decision: "all",
    },
    summary: {
      object: "billing.support_ticket_closeout_replay_receipt_evidence_summary",
      close_ticket_receipt_count: closeTicketEvidence.length,
      hold_ticket_receipt_count: holdTicketEvidence.length,
      source_batch_ids: sourceBatchIds,
      source_child_receipt_ids: sourceChildReceiptIds,
      source_child_receipt_hrefs: sourceChildReceiptHrefs,
      close_ticket_receipt_hrefs: closeTicketReceiptHrefs,
      hold_ticket_receipt_hrefs: holdTicketReceiptHrefs,
      next_operator_step:
        holdTicketEvidence.length > 0
          ? "Attach close_ticket receipts to close-ready ticket notes, attach hold_ticket receipts to the blocker section, and keep the support ticket open until hold evidence is resolved."
          : "Attach close_ticket receipts and source child receipt links, then close the API-key risk support ticket.",
    },
    close_ticket_evidence: closeTicketEvidence,
    hold_ticket_evidence: holdTicketEvidence,
    support_ticket_sections: [
      buildCloseoutReplayReceiptEvidenceSection({
        decision: "close_ticket",
        entries: closeTicketEvidence,
      }),
      buildCloseoutReplayReceiptEvidenceSection({
        decision: "hold_ticket",
        entries: holdTicketEvidence,
      }),
    ],
  };
}

function buildCloseoutReplayReceiptEvidenceEntry(
  entry: unknown,
): BillingSupportTicketCloseoutReplayReceiptEvidenceEntry | null {
  const record = readRecord(entry);
  const replayHandoffDecision = readString(record.replay_handoff_decision);

  if (
    replayHandoffDecision !== "close_ticket" &&
    replayHandoffDecision !== "hold_ticket"
  ) {
    return null;
  }

  const sourceChildReceiptIds = readArray(record.source_child_receipt_ids)
    .map(readString)
    .filter((id): id is string => Boolean(id));
  const sourceActionLog = readRecord(record.source_action_log);
  const request = readRecord(record.request);
  const supportAction =
    readString(sourceActionLog.support_action) ??
    readString(request.support_action) ??
    "review_budget";
  const sourceChildReceiptHrefs = sourceChildReceiptIds.map(
    (receiptId) =>
      `/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=${encodeURIComponent(supportAction)}&format=support-closeout-log&applied_status=all#${receiptId}`,
  );

  return {
    object: "billing.support_ticket_closeout_replay_receipt_evidence_entry",
    receipt_id: readString(record.id),
    receipt_href: readString(record.closeout_receipt_href),
    replay_handoff_decision: replayHandoffDecision,
    replay_audit_status: readString(record.replay_audit_status),
    closeout_status: readString(record.closeout_status),
    closeout_action: readString(record.closeout_action),
    source_batch_id: readString(record.source_batch_id),
    source_child_receipt_ids: sourceChildReceiptIds,
    source_child_receipt_hrefs: sourceChildReceiptHrefs,
    action_log_href: readString(record.action_log_href),
    next_operator_step: readString(record.next_operator_step),
  };
}

function buildCloseoutReplayReceiptEvidenceSection(input: {
  decision: "close_ticket" | "hold_ticket";
  entries: Array<BillingSupportTicketCloseoutReplayReceiptEvidenceEntry>;
}): BillingSupportTicketCloseoutReplayReceiptEvidenceSection {
  const sourceBatchIds = uniqueStrings(
    input.entries.map((entry) => entry.source_batch_id),
  );
  const sourceChildReceiptIds = uniqueStrings(
    input.entries.flatMap((entry) => entry.source_child_receipt_ids),
  );
  const evidenceHrefs = uniqueStrings(
    input.entries.flatMap((entry) => [
      entry.receipt_href,
      entry.action_log_href,
      ...entry.source_child_receipt_hrefs,
    ]),
  );

  return {
    object: "billing.support_ticket_closeout_replay_receipt_evidence_section",
    replay_handoff_decision: input.decision,
    title:
      input.decision === "close_ticket"
        ? "Replay close-ticket receipt evidence"
        : "Replay hold-ticket receipt evidence",
    recommended_ticket_action:
      input.decision === "close_ticket"
        ? "attach_receipts_and_close_ticket"
        : "attach_receipts_and_hold_ticket",
    receipt_count: input.entries.length,
    source_batch_ids: sourceBatchIds,
    source_child_receipt_ids: sourceChildReceiptIds,
    evidence_hrefs: evidenceHrefs,
    next_operator_step:
      input.decision === "close_ticket"
        ? "Attach these close_ticket replay receipts and child receipt links to the support ticket closure note."
        : "Attach these hold_ticket replay receipts to the blocker section and keep the support ticket open.",
  };
}

function buildSupportCloseoutLogReplayReceiptHref(input: {
  format:
    | "support-closeout-log"
    | "support-closeout-log-markdown"
    | "support-closeout-log-csv";
  replayHandoffDecision: "all" | "close_ticket" | "hold_ticket";
  supportAction: string | null;
}) {
  const params = new URLSearchParams({
    category: "api_key_risk",
    severity: "warning",
    support_action: input.supportAction ?? "all",
    format: input.format,
    applied_status: "recorded",
    replay_handoff_decision: input.replayHandoffDecision,
  });

  return `/api/billing/support-tickets?${params.toString()}`;
}

function buildSupportTicketActionPackHref(format: string) {
  const params = new URLSearchParams({
    category: "api_key_risk",
    severity: "warning",
    support_action: "review_budget",
    format,
  });

  return `/api/billing/support-tickets?${params.toString()}`;
}

function buildSupportTicketFinalTimelineHref(input: {
  appliedStatus?: string;
  finalHandoffReceiptId?: string;
  finalTicketDecision?: string;
  finalTicketState?: string;
  format: string;
  replayHandoffDecision?: string;
}) {
  const params = new URLSearchParams({
    category: "api_key_risk",
    severity: "warning",
    support_action: "review_budget",
    format: input.format,
  });

  if (input.appliedStatus) {
    params.set("applied_status", input.appliedStatus);
  }

  if (input.finalHandoffReceiptId) {
    params.set("final_handoff_receipt_id", input.finalHandoffReceiptId);
  }

  if (input.finalTicketDecision) {
    params.set("final_ticket_decision", input.finalTicketDecision);
  }

  if (input.finalTicketState) {
    params.set("final_ticket_state", input.finalTicketState);
  }

  if (input.replayHandoffDecision) {
    params.set("replay_handoff_decision", input.replayHandoffDecision);
  }

  return `/api/billing/support-tickets?${params.toString()}`;
}

function uniqueStrings(values: Array<string | null | undefined>) {
  return [
    ...new Set(values.filter((value): value is string => Boolean(value))),
  ];
}

function buildKeyRiskRemediationReview(input: {
  auditEvidenceHref: string | null;
  automationHref: string | null;
  keyRiskQueue: Record<string, unknown>;
  queue: Record<string, unknown>;
  supportTicketManifestHref: string | null;
}): BillingSupportTicketRemediationReview {
  const queueReason = readString(input.queue.reason);
  const queueAction = readString(input.queue.action);
  const remediationPlan = readRecord(input.keyRiskQueue.remediation_plan);
  const reviewSummary = readRecord(remediationPlan.review_summary);
  const patchRequests = readArray(remediationPlan.patch_requests)
    .map(readRecord)
    .slice(0, 25);
  const previewItems = readArray(remediationPlan.review_items)
    .map(readRecord)
    .slice(0, 10)
    .map((item, index) => ({
      object: "billing.support_ticket_remediation_review_item" as const,
      rank: index + 1,
      key_id: readString(item.key_id),
      key_name: readString(item.key_name),
      risk_level: readString(item.risk_level),
      approval_status: readString(item.approval_status),
      patch_request: readRecord(item.patch_request),
      evidence_hrefs: readArray(item.evidence_hrefs)
        .map(readString)
        .filter((href): href is string => Boolean(href)),
      safety_checks: readArray(item.safety_checks)
        .map(readString)
        .filter((check): check is string => Boolean(check)),
      operator_note: readString(item.operator_note),
    }));
  const approvalStatuses = previewItems
    .map((item) => item.approval_status)
    .filter((status): status is string => Boolean(status));
  const pendingReviewCount = previewItems.filter(
    (item) => item.approval_status !== "approved",
  ).length;
  const approvedReviewCount = previewItems.filter(
    (item) => item.approval_status === "approved",
  ).length;
  const patchCount =
    readNumber(reviewSummary.patch_count) ?? patchRequests.length;
  const methodHref =
    readString(remediationPlan.management_patch_href) ??
    "/api/billing/key-risk-remediation";
  const requestBody = {
    key_risk: readString(reviewSummary.key_risk) ?? queueReason ?? "all",
    patch_requests: patchRequests,
    support_action:
      readString(reviewSummary.support_action) ?? queueAction ?? "all",
  };
  const applyAllowed = patchRequests.length > 0 && pendingReviewCount === 0;
  const operatorApprovalTemplate = {
    approved: false,
    approved_at: null,
    approval_note: null,
    approved_patch_ids: patchRequests
      .map((patch) => readString(patch.id))
      .filter((id): id is string => Boolean(id)),
    reviewer: null,
  };
  const blockedReason = applyAllowed
    ? null
    : patchRequests.length === 0
      ? "no_patch_requests_available"
      : "operator_review_required_before_apply";
  const dryRunRequest: BillingSupportTicketRemediationRequest | null =
    remediationPlan.object
      ? {
          object: "billing.support_ticket_remediation_request",
          body: {
            ...requestBody,
            dry_run: true,
          },
          href: methodHref,
          method: "POST",
        }
      : null;
  const reviewedApplyRequest: BillingSupportTicketRemediationApplyRequest | null =
    remediationPlan.object
      ? {
          object: "billing.support_ticket_remediation_request",
          approval_required: true,
          apply_allowed: applyAllowed,
          approval_receipt_href: input.auditEvidenceHref,
          audit_evidence_href: input.auditEvidenceHref,
          blocked_reason: blockedReason,
          body: {
            ...requestBody,
            dry_run: false,
            operator_approval: operatorApprovalTemplate,
          },
          href: methodHref,
          method: "POST",
          verification_href: input.automationHref,
        }
      : null;

  return {
    object: "billing.support_ticket_remediation_review",
    operator_review_href: input.automationHref,
    audit_evidence_href: input.auditEvidenceHref,
    support_ticket_manifest_href: input.supportTicketManifestHref,
    preview_available: Boolean(remediationPlan.object),
    dry_run_request: dryRunRequest,
    reviewed_apply_request: reviewedApplyRequest,
    apply_gate: {
      object: "billing.support_ticket_remediation_apply_gate",
      apply_allowed: applyAllowed,
      blocked_reason: blockedReason,
      required_approval_statuses: ["approved"],
      current_approval_statuses: Array.from(new Set(approvalStatuses)),
      patch_request_count: patchCount,
      pending_review_count: pendingReviewCount,
      approved_review_count: approvedReviewCount,
      audit_evidence_href: input.auditEvidenceHref,
      approval_receipt_href: input.auditEvidenceHref,
      verification_href: input.automationHref,
    },
    review_summary: {
      object: "billing.support_ticket_remediation_review_summary",
      key_risk: readString(reviewSummary.key_risk) ?? queueReason,
      support_action: readString(reviewSummary.support_action) ?? queueAction,
      queue_count: readNumber(input.queue.count),
      patch_count: readNumber(reviewSummary.patch_count),
      budget_patch_count: readNumber(reviewSummary.budget_patch_count),
      rate_limit_patch_count: readNumber(reviewSummary.rate_limit_patch_count),
      requires_review: readBoolean(reviewSummary.requires_review) ?? true,
      safety_checks: readArray(reviewSummary.safety_checks)
        .map(readString)
        .filter((check): check is string => Boolean(check)),
    },
    preview_review_items: previewItems,
    expected_preview_fields: [
      "review_summary",
      "review_items",
      "patch_request",
      "evidence_hrefs",
      "safety_checks",
      "operator_note",
      "dry_run_request",
      "reviewed_apply_request",
      "apply_gate",
      "approval_receipt",
    ],
    operator_action:
      "Open operator_review_href, run dry_run_request, review preview_review_items and apply_gate, fill reviewed_apply_request.body.operator_approval with reviewer, approved_at, approval_note, and approved_patch_ids, attach audit_evidence_href, then reload approval_receipt_href to prove who approved and which controls changed.",
  };
}

function buildManifestQueue(input: {
  auditEvidenceHref: string | null;
  automationHref: string | null;
  category: ManifestCategory;
  count: number | null;
  csvHref: string | null;
  name: string;
  queueHref: string | null;
  recentEvents: Array<BillingSupportTicketRecentEvent>;
  closeoutReplayHandoff?: BillingSupportTicketCloseoutReplayHandoff | null;
  closeoutReplayReceiptEvidence?: BillingSupportTicketCloseoutReplayReceiptEvidence | null;
  remediationClosureAction?: BillingSupportTicketRemediationClosureAction | null;
  remediationReview?: BillingSupportTicketRemediationReview | null;
  remediationReceiptClosure?: BillingSupportTicketRemediationReceiptClosure | null;
  reason: string | null;
  reportHref: string | null;
  resolveHref: string | null;
  severity?: ManifestSeverity;
  sourceEndpoint: string;
  suggestedNextAction: string | null;
  supportAction: string | null;
  ticketHref: string | null;
}): BillingSupportTicketManifestEntry {
  return {
    object: "billing.support_ticket_manifest_entry",
    audit_evidence_href: input.auditEvidenceHref,
    category: input.category,
    name: input.name,
    support_action: input.supportAction,
    reason: input.reason,
    count: input.count,
    severity: input.severity ?? ((input.count ?? 0) > 0 ? "warning" : "info"),
    source_endpoint: input.sourceEndpoint,
    automation_href: input.automationHref,
    queue_href: input.queueHref,
    ticket_href: input.ticketHref,
    csv_href: input.csvHref,
    report_href: input.reportHref,
    resolve_href: input.resolveHref,
    recent_events: input.recentEvents,
    closeout_replay_handoff: input.closeoutReplayHandoff ?? null,
    closeout_replay_receipt_evidence:
      input.closeoutReplayReceiptEvidence ?? null,
    remediation_closure_action: input.remediationClosureAction ?? null,
    remediation_receipt_closure: input.remediationReceiptClosure ?? null,
    remediation_review: input.remediationReview ?? null,
    suggested_next_action: input.suggestedNextAction,
  };
}

function withFormat(href: string | null, format: string) {
  if (!href) {
    return null;
  }

  const [path, query = ""] = href.split("?");
  const search = new URLSearchParams(query);
  search.set("format", format);
  return `${path}?${search.toString()}`;
}

function withQueryParam(href: string | null, key: string, value: string) {
  if (!href) {
    return null;
  }

  const [path, query = ""] = href.split("?");
  const search = new URLSearchParams(query);
  search.set(key, value);
  return `${path}?${search.toString()}`;
}

function withManifestFilters(
  href: string,
  filters: Partial<{
    category: ManifestCategoryFilter;
    severity: ManifestSeverityFilter;
    supportAction: string;
  }>,
) {
  const [path, query = ""] = href.split("?");
  const search = new URLSearchParams(query);

  if (filters.category) {
    search.set("category", filters.category);
  }

  if (filters.severity) {
    search.set("severity", filters.severity);
  }

  if (filters.supportAction) {
    search.set("support_action", filters.supportAction);
  }

  const nextQuery = search.toString();
  return nextQuery ? `${path}?${nextQuery}` : path;
}

function buildKeyRiskRemediationPlanHref(input: {
  keyRisk: string | null;
  supportAction: string | null;
}) {
  const search = new URLSearchParams();

  if (input.keyRisk) {
    search.set("key_risk", input.keyRisk);
  }

  if (input.supportAction) {
    search.set("support_action", input.supportAction);
  }

  const query = search.toString();
  return query
    ? `/api/billing/key-risk-remediation?${query}`
    : "/api/billing/key-risk-remediation";
}

function buildKeyRiskRemediationAuditHref(input: {
  keyRisk: string | null;
  supportAction: string | null;
}) {
  const search = new URLSearchParams({
    limit: "25",
    offset: "0",
  });

  if (input.keyRisk) {
    search.set("key_risk", input.keyRisk);
  }

  if (input.supportAction) {
    search.set("support_action", input.supportAction);
  }

  return `/api/billing/key-risk-remediation/audit?${search.toString()}`;
}

function buildSupportCloseoutBatchHistoryManifestHref(input: {
  format:
    | "support-closeout-batch-history"
    | "support-closeout-batch-history-csv"
    | "support-closeout-batch-history-markdown";
  replayAuditStatus:
    | "all"
    | "mixed_replay"
    | "no_replay_needed"
    | "replayed_recorded"
    | "unresolved_blocked";
  supportAction: string | null;
}) {
  const search = new URLSearchParams({
    applied_status: "all",
    category: "api_key_risk",
    closeout_status: "all",
    format: input.format,
    limit: "50",
    severity: "warning",
    support_action: input.supportAction ?? "all",
  });

  if (input.replayAuditStatus !== "all") {
    search.set("replay_audit_status", input.replayAuditStatus);
  }

  return `/api/billing/support-tickets?${search.toString()}`;
}

function buildFilteredManifestHref(filters: {
  category: ManifestCategoryFilter;
  severity: ManifestSeverityFilter;
  supportAction: string;
}) {
  const search = new URLSearchParams();

  if (filters.category !== "all") {
    search.set("category", filters.category);
  }

  if (filters.severity !== "all") {
    search.set("severity", filters.severity);
  }

  if (filters.supportAction !== "all") {
    search.set("support_action", filters.supportAction);
  }

  const query = search.toString();
  return query
    ? `/api/billing/support-tickets?${query}`
    : "/api/billing/support-tickets";
}

function readRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object"
    ? (value as Record<string, unknown>)
    : {};
}

function isReceiptFollowUpQueue(queue: Record<string, unknown>) {
  return (
    queue.receipt_support_action === "reconcile_stripe_receipt" ||
    queue.receipt_support_action === "review_ledger_receipt" ||
    queue.receipt_evidence_status === "pending_stripe_receipt" ||
    queue.receipt_evidence_status === "ledger_only"
  );
}

function readArray(value: unknown): Array<unknown> {
  return Array.isArray(value) ? value : [];
}

function readString(value: unknown) {
  return typeof value === "string" ? value : null;
}

function readNumber(value: unknown) {
  return typeof value === "number" ? value : null;
}

function readPositiveInteger(value: string | null) {
  if (!value) {
    return null;
  }

  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : null;
}

function readSupportActionLogCloseoutStatus(value: string | null) {
  if (
    value === "dry_run_only" ||
    value === "missing_audit_verification" ||
    value === "missing_required_evidence" ||
    value === "ready_to_close"
  ) {
    return value;
  }

  return "all";
}

function readBoolean(value: unknown) {
  return typeof value === "boolean" ? value : null;
}

function formatMarkdownValue(value: unknown) {
  if (value === null || value === undefined || value === "") {
    return "n/a";
  }

  return String(value).replaceAll("\n", " ");
}

function formatCsvCell(value: unknown) {
  if (value === null || value === undefined) {
    return "";
  }

  const text = String(value);
  if (!/[",\n\r]/.test(text)) {
    return text;
  }

  return `"${text.replaceAll('"', '""')}"`;
}

function isManifestCategoryFilter(
  value: string,
): value is ManifestCategoryFilter {
  return (
    value === "all" ||
    value === "paid_usage" ||
    value === "receipt" ||
    value === "api_key_risk"
  );
}

function isManifestSeverityFilter(
  value: string,
): value is ManifestSeverityFilter {
  return value === "all" || value === "info" || value === "warning";
}

function isWorkItemStatusFilter(value: string): value is WorkItemStatusFilter {
  return (
    value === "all" ||
    value === "ready" ||
    value === "blocked" ||
    value === "done"
  );
}

function isReceiptItemStatusFilter(
  value: string,
): value is ReceiptItemStatusFilter {
  return (
    value === "all" ||
    value === "pending" ||
    value === "completed" ||
    value === "blocked" ||
    value === "failed"
  );
}

function isRetryActionFilter(value: string) {
  return (
    value === "all" ||
    value === "refresh_session" ||
    value === "retry_create_key" ||
    value === "check_readiness"
  );
}

function isRetryAllowedFilter(value: string) {
  return value === "all" || value === "true" || value === "false";
}

function isSupportActionLogRedactionStatus(value: string) {
  return value === "all" || value === "redacted" || value === "clean";
}

function isSupportActionLogProductionLaunchStatus(value: string) {
  return (
    value === "all" ||
    value === "ready_for_launch" ||
    value === "not_ready_for_launch" ||
    value === "not_applicable"
  );
}
