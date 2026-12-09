import { spawnSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { delimiter, dirname } from "node:path";

import { createOpenApiDocument } from "#/lib/openapi-contract.server";

const workOrderArtifactPath =
  ".artifacts/automation/openrouter-work-order.json";
const nextInputArtifactPath =
  ".artifacts/automation/openrouter-next-input.json";
const nextInputMarkdownArtifactPath =
  ".artifacts/automation/openrouter-next-input.md";
const nextInputCsvArtifactPath =
  ".artifacts/automation/openrouter-next-input.csv";
const workOrderMarkdownArtifactPath =
  ".artifacts/automation/openrouter-work-order.md";
const workOrderCsvArtifactPath =
  ".artifacts/automation/openrouter-work-order.csv";
const operatorChecklistArtifactPath =
  ".artifacts/automation/openrouter-operator-checklist.json";
const operatorChecklistMarkdownArtifactPath =
  ".artifacts/automation/openrouter-operator-checklist.md";
const operatorChecklistJsonlArtifactPath =
  ".artifacts/automation/openrouter-operator-checklist.jsonl";
const operatorChecklistCsvArtifactPath =
  ".artifacts/automation/openrouter-operator-checklist.csv";
const operatorDispatchArtifactPath =
  ".artifacts/automation/openrouter-operator-dispatch.json";
const operatorDispatchMarkdownArtifactPath =
  ".artifacts/automation/openrouter-operator-dispatch.md";
const operatorDispatchJsonlArtifactPath =
  ".artifacts/automation/openrouter-operator-dispatch.jsonl";
const operatorDispatchReportArtifactPath =
  ".artifacts/automation/openrouter-operator-dispatch-report.json";
const operatorDispatchReportMarkdownArtifactPath =
  ".artifacts/automation/openrouter-operator-dispatch-report.md";
const operatorDispatchReportCsvArtifactPath =
  ".artifacts/automation/openrouter-operator-dispatch-report.csv";
const expectedCadence = "FREQ=MINUTELY;INTERVAL=15";
const expectedWorkMode = "full_15_minute_product_slice";
const minimumItems = 50;
const nodeBinDir = dirname(process.execPath);
const childPath = process.env.PATH
  ? `${nodeBinDir}${delimiter}${process.env.PATH}`
  : nodeBinDir;

type AutomationWorkOrder = {
  acceptance_report?: {
    actual_items?: number;
    minimum_items?: number;
  };
  automation_id?: string;
  cadence?: string;
  entrypoints?: Record<string, unknown>;
  next_heartbeat_input?: Record<string, unknown>;
  object?: string;
  work_items?: Array<Record<string, unknown>>;
  work_mode?: string;
};

type AutomationOperatorChecklist = {
  automation_id?: string;
  cadence?: string;
  checklist_items?: Array<Record<string, unknown>>;
  entrypoints?: Record<string, unknown>;
  next_heartbeat_input?: Record<string, unknown>;
  object?: string;
  summary?: {
    blocked_items?: number;
    done_items?: number;
    filtered_items?: number;
    minimum_meaningful_items?: number;
    ready_items?: number;
    total_items?: number;
  };
  work_mode?: string;
};

type AutomationNextInputPackage = {
  artifact_paths: {
    operator_checklist: string;
    operator_checklist_markdown: string;
    operator_checklist_jsonl: string;
    operator_checklist_csv: string;
    operator_dispatch: string;
    operator_dispatch_markdown: string;
    operator_dispatch_jsonl: string;
    operator_dispatch_report: string;
    operator_dispatch_report_markdown: string;
    operator_dispatch_report_csv: string;
    work_order: string;
    work_order_csv: string;
    work_order_markdown: string;
    next_input_markdown: string;
    next_input_csv: string;
  };
  automation_id?: string;
  blocked_work_items: Array<Record<string, unknown>>;
  cadence?: string;
  entrypoints?: Record<string, unknown>;
  generated_at: string;
  next_heartbeat_input?: Record<string, unknown>;
  object: "billing_support_automation_next_input";
  ready_work_items: Array<Record<string, unknown>>;
  required_work_items: Array<string>;
  work_item_summary: {
    blocked_items: number;
    done_items: number;
    minimum_meaningful_items: number;
    ready_items: number;
    total_items: number;
  };
  work_mode?: string;
};

type WorkOrderParityReport = {
  artifact_paths: {
    csv: string;
    markdown: string;
    next_input: string;
    next_input_markdown: string;
    next_input_csv: string;
    operator_checklist: string;
    operator_checklist_markdown: string;
    operator_checklist_jsonl: string;
    operator_checklist_csv: string;
    operator_dispatch: string;
    operator_dispatch_markdown: string;
    operator_dispatch_jsonl: string;
    operator_dispatch_report: string;
    operator_dispatch_report_markdown: string;
    operator_dispatch_report_csv: string;
    work_order: string;
  };
  automation_id: "openrouter";
  checked_at: string;
  checks: Array<{
    actual?: unknown;
    expected?: unknown;
    name: string;
    status: "passed" | "failed";
  }>;
  object: "automation_work_order_parity_report";
  offline_work_order: {
    item_count: number;
    object: string | null;
  };
  openapi_example: {
    item_count: number;
    media_type: string;
    object: string | null;
  };
  status: "passed" | "failed";
};

const offlineWorkOrder = readOfflineWorkOrder();
const offlineOperatorChecklist =
  buildOfflineOperatorChecklist(offlineWorkOrder);
const offlineNextInputPackage = buildOfflineNextInputPackage(
  offlineWorkOrder,
  offlineOperatorChecklist,
);
const openApiWorkOrderExample = readOpenApiWorkOrderExample();
const checks = buildParityChecks(
  offlineWorkOrder,
  offlineOperatorChecklist,
  offlineNextInputPackage,
  openApiWorkOrderExample,
);
const report: WorkOrderParityReport = {
  artifact_paths: {
    csv: workOrderCsvArtifactPath,
    markdown: workOrderMarkdownArtifactPath,
    next_input: nextInputArtifactPath,
    next_input_markdown: nextInputMarkdownArtifactPath,
    next_input_csv: nextInputCsvArtifactPath,
    operator_checklist: operatorChecklistArtifactPath,
    operator_checklist_markdown: operatorChecklistMarkdownArtifactPath,
    operator_checklist_jsonl: operatorChecklistJsonlArtifactPath,
    operator_checklist_csv: operatorChecklistCsvArtifactPath,
    operator_dispatch: operatorDispatchArtifactPath,
    operator_dispatch_markdown: operatorDispatchMarkdownArtifactPath,
    operator_dispatch_jsonl: operatorDispatchJsonlArtifactPath,
    operator_dispatch_report: operatorDispatchReportArtifactPath,
    operator_dispatch_report_markdown:
      operatorDispatchReportMarkdownArtifactPath,
    operator_dispatch_report_csv: operatorDispatchReportCsvArtifactPath,
    work_order: workOrderArtifactPath,
  },
  automation_id: "openrouter",
  checked_at: new Date().toISOString(),
  checks,
  object: "automation_work_order_parity_report",
  offline_work_order: {
    item_count: offlineWorkOrder.work_items?.length ?? 0,
    object: offlineWorkOrder.object ?? null,
  },
  openapi_example: {
    item_count: openApiWorkOrderExample.work_items?.length ?? 0,
    media_type: "application/vnd.ai-gateway.automation-work-order+json",
    object: openApiWorkOrderExample.object ?? null,
  },
  status: checks.every((check) => check.status === "passed")
    ? "passed"
    : "failed",
};

writeJsonArtifact(workOrderArtifactPath, offlineWorkOrder);
writeJsonArtifact(nextInputArtifactPath, offlineNextInputPackage);
writeTextArtifact(
  nextInputMarkdownArtifactPath,
  serializeNextInputMarkdown(offlineNextInputPackage),
);
writeTextArtifact(
  nextInputCsvArtifactPath,
  serializeNextInputCsv(offlineNextInputPackage),
);
writeJsonArtifact(operatorChecklistArtifactPath, offlineOperatorChecklist);
writeTextArtifact(
  operatorChecklistMarkdownArtifactPath,
  serializeOperatorChecklistMarkdown(offlineOperatorChecklist),
);
writeTextArtifact(
  operatorChecklistJsonlArtifactPath,
  serializeOperatorChecklistJsonl(offlineOperatorChecklist),
);
writeTextArtifact(
  workOrderMarkdownArtifactPath,
  serializeWorkOrderMarkdown(offlineWorkOrder),
);
writeTextArtifact(
  workOrderCsvArtifactPath,
  serializeWorkOrderCsv(offlineWorkOrder),
);
writeTextArtifact(
  operatorChecklistCsvArtifactPath,
  serializeOperatorChecklistCsv(offlineOperatorChecklist),
);
console.log(JSON.stringify(report, null, 2));

if (report.status !== "passed") {
  process.exit(1);
}

function readOfflineWorkOrder(): AutomationWorkOrder {
  const result = spawnSync(
    process.execPath,
    [
      "node_modules/tsx/dist/cli.mjs",
      "scripts/build-automation-runtime-manifest.ts",
      "--work-order",
    ],
    {
      encoding: "utf8",
      env: {
        ...process.env,
        PATH: childPath,
      },
      timeout: 10_000,
    },
  );

  if (result.status !== 0) {
    throw new Error(
      `automation work-order generation failed: ${result.stderr.trim()}`,
    );
  }

  return parseWorkOrder(result.stdout, "offline automation work-order");
}

function readOpenApiWorkOrderExample(): AutomationWorkOrder {
  const document = createOpenApiDocument("http://localhost:3000");
  const content = document.paths["/api/billing/support-tickets"]?.get
    ?.responses?.["200"]?.content as Record<string, unknown> | undefined;
  const media = content?.[
    "application/vnd.ai-gateway.automation-work-order+json"
  ] as
    | {
        examples?: Record<string, { value?: AutomationWorkOrder }>;
      }
    | undefined;
  const example = media?.examples?.fiftyItemWorkOrder?.value;

  if (!example) {
    throw new Error("OpenAPI work-order example is missing.");
  }

  return example;
}

function buildParityChecks(
  offlineWorkOrder: AutomationWorkOrder,
  offlineOperatorChecklist: AutomationOperatorChecklist,
  offlineNextInputPackage: AutomationNextInputPackage,
  openApiWorkOrderExample: AutomationWorkOrder,
): WorkOrderParityReport["checks"] {
  const offlineEntryPoints = offlineWorkOrder.entrypoints ?? {};
  const openApiEntryPoints = openApiWorkOrderExample.entrypoints ?? {};
  const offlineNextInput = offlineWorkOrder.next_heartbeat_input ?? {};
  const openApiNextInput = openApiWorkOrderExample.next_heartbeat_input ?? {};
  const offlineItemCount = offlineWorkOrder.work_items?.length ?? 0;
  const openApiItemCount = openApiWorkOrderExample.work_items?.length ?? 0;

  return [
    expectEqual(
      "offline automation id",
      offlineWorkOrder.automation_id,
      "openrouter",
    ),
    expectEqual("offline cadence", offlineWorkOrder.cadence, expectedCadence),
    expectEqual(
      "offline work mode",
      offlineWorkOrder.work_mode,
      expectedWorkMode,
    ),
    expectAtLeast("offline item count", offlineItemCount, minimumItems),
    expectAtLeast("OpenAPI example item count", openApiItemCount, minimumItems),
    expectEqual(
      "offline acceptance minimum",
      offlineWorkOrder.acceptance_report?.minimum_items,
      minimumItems,
    ),
    expectEqual(
      "OpenAPI example acceptance minimum",
      openApiWorkOrderExample.acceptance_report?.minimum_items,
      minimumItems,
    ),
    expectEqual(
      "offline acceptance actual",
      offlineWorkOrder.acceptance_report?.actual_items,
      offlineItemCount,
    ),
    expectEqual(
      "OpenAPI example acceptance actual",
      openApiWorkOrderExample.acceptance_report?.actual_items,
      openApiItemCount,
    ),
    expectStringIncludes(
      "offline support work-order API",
      offlineEntryPoints.support_work_order_api,
      "format=work-order",
    ),
    expectStringIncludes(
      "OpenAPI work-order href",
      openApiEntryPoints.work_order_href,
      "format=work-order",
    ),
    expectStringIncludes(
      "offline next API",
      offlineNextInput.next_api,
      "/api/",
    ),
    expectStringIncludesAny(
      "offline next API commercial route",
      offlineNextInput.next_api,
      [
        "/api/onboarding/readiness",
        "/api/keys",
        "/api/billing/support-tickets",
      ],
    ),
    expectStringIncludes(
      "OpenAPI next API",
      openApiNextInput.next_api,
      "format=work-order",
    ),
    expectStringIncludes(
      "OpenAPI work-order Markdown href",
      openApiEntryPoints.work_order_markdown_href,
      "format=work-order-markdown",
    ),
    expectStringIncludes(
      "OpenAPI work-order CSV href",
      openApiEntryPoints.work_order_csv_href,
      "format=work-order-csv",
    ),
    expectStringIncludes(
      "offline operator checklist href",
      offlineEntryPoints.operator_checklist_href ??
        offlineEntryPoints.support_operator_checklist_api,
      "format=operator-checklist",
    ),
    expectStringIncludes(
      "OpenAPI operator checklist href",
      openApiEntryPoints.operator_checklist_href,
      "format=operator-checklist",
    ),
    expectStringIncludes(
      "OpenAPI operator checklist CSV href",
      openApiEntryPoints.operator_checklist_csv_href,
      "format=operator-checklist-csv",
    ),
    expectStringIncludes(
      "OpenAPI operator checklist Markdown href",
      openApiEntryPoints.operator_checklist_markdown_href,
      "format=operator-checklist-markdown",
    ),
    expectStringIncludes(
      "OpenAPI operator checklist JSONL href",
      openApiEntryPoints.operator_checklist_jsonl_href,
      "format=operator-checklist-jsonl",
    ),
    expectStringIncludes(
      "offline operator dispatch href",
      offlineEntryPoints.operator_dispatch_href ??
        offlineEntryPoints.support_operator_dispatch_api,
      "format=operator-dispatch",
    ),
    expectStringIncludes(
      "offline operator dispatch Markdown href",
      offlineEntryPoints.operator_dispatch_markdown_href ??
        offlineEntryPoints.support_operator_dispatch_markdown_api,
      "format=operator-dispatch-markdown",
    ),
    expectStringIncludes(
      "offline operator dispatch JSONL href",
      offlineEntryPoints.operator_dispatch_jsonl_href ??
        offlineEntryPoints.support_operator_dispatch_jsonl_api,
      "format=operator-dispatch-jsonl",
    ),
    expectStringIncludes(
      "offline operator dispatch report href",
      offlineEntryPoints.operator_dispatch_report_href ??
        offlineEntryPoints.support_operator_dispatch_report_api,
      "format=operator-dispatch-report",
    ),
    expectStringIncludes(
      "offline operator dispatch report CSV href",
      offlineEntryPoints.operator_dispatch_report_csv_href ??
        offlineEntryPoints.support_operator_dispatch_report_csv_api,
      "format=operator-dispatch-report-csv",
    ),
    expectStringIncludes(
      "offline operator brief href",
      offlineEntryPoints.operator_brief_href ??
        offlineEntryPoints.support_operator_brief_api,
      "format=operator-brief",
    ),
    expectStringIncludes(
      "offline operator brief Markdown href",
      offlineEntryPoints.operator_brief_markdown_href ??
        offlineEntryPoints.support_operator_brief_markdown_api,
      "format=operator-brief-markdown",
    ),
    expectStringIncludes(
      "offline operator brief CSV href",
      offlineEntryPoints.operator_brief_csv_href ??
        offlineEntryPoints.support_operator_brief_csv_api,
      "format=operator-brief-csv",
    ),
    expectStringIncludes(
      "offline operator ready pack href",
      offlineEntryPoints.operator_ready_pack_href ??
        offlineEntryPoints.support_operator_ready_pack_api,
      "format=operator-ready-pack",
    ),
    expectStringIncludes(
      "offline operator ready pack CSV href",
      offlineEntryPoints.operator_ready_pack_csv_href ??
        offlineEntryPoints.support_operator_ready_pack_csv_api,
      "format=operator-ready-pack-csv",
    ),
    expectStringIncludes(
      "offline operator ready pack report href",
      offlineEntryPoints.operator_ready_pack_report_href ??
        offlineEntryPoints.support_operator_ready_pack_report_api,
      "format=operator-ready-pack-report",
    ),
    expectStringIncludes(
      "offline operator ready pack report CSV href",
      offlineEntryPoints.operator_ready_pack_report_csv_href ??
        offlineEntryPoints.support_operator_ready_pack_report_csv_api,
      "format=operator-ready-pack-report-csv",
    ),
    expectStringIncludes(
      "offline operator apply request pack href",
      offlineEntryPoints.operator_apply_request_pack_href ??
        offlineEntryPoints.support_operator_apply_request_pack_api,
      "format=operator-apply-request-pack",
    ),
    expectStringIncludes(
      "offline operator apply request pack Markdown href",
      offlineEntryPoints.operator_apply_request_pack_markdown_href ??
        offlineEntryPoints.support_operator_apply_request_pack_markdown_api,
      "format=operator-apply-request-pack-markdown",
    ),
    expectStringIncludes(
      "offline operator apply request pack CSV href",
      offlineEntryPoints.operator_apply_request_pack_csv_href ??
        offlineEntryPoints.support_operator_apply_request_pack_csv_api,
      "format=operator-apply-request-pack-csv",
    ),
    expectStringIncludes(
      "offline operator apply receipt API",
      offlineEntryPoints.support_operator_apply_receipt_api,
      "/api/billing/support-tickets",
    ),
    expectStringIncludes(
      "offline operator apply receipt action",
      offlineEntryPoints.support_operator_apply_receipt_api,
      "support_action=review_budget",
    ),
    expectStringIncludes(
      "OpenAPI operator dispatch href",
      openApiEntryPoints.operator_dispatch_href,
      "format=operator-dispatch",
    ),
    expectStringIncludes(
      "OpenAPI operator dispatch JSONL href",
      openApiEntryPoints.operator_dispatch_jsonl_href,
      "format=operator-dispatch-jsonl",
    ),
    expectStringIncludes(
      "OpenAPI operator dispatch report href",
      openApiEntryPoints.operator_dispatch_report_href,
      "format=operator-dispatch-report",
    ),
    expectStringIncludes(
      "OpenAPI operator dispatch report CSV href",
      openApiEntryPoints.operator_dispatch_report_csv_href,
      "format=operator-dispatch-report-csv",
    ),
    expectStringIncludes(
      "OpenAPI operator brief href",
      openApiEntryPoints.operator_brief_href,
      "format=operator-brief",
    ),
    expectStringIncludes(
      "OpenAPI operator brief CSV href",
      openApiEntryPoints.operator_brief_csv_href,
      "format=operator-brief-csv",
    ),
    expectStringIncludes(
      "OpenAPI operator ready pack href",
      openApiEntryPoints.operator_ready_pack_href,
      "format=operator-ready-pack",
    ),
    expectStringIncludes(
      "OpenAPI operator ready pack CSV href",
      openApiEntryPoints.operator_ready_pack_csv_href,
      "format=operator-ready-pack-csv",
    ),
    expectStringIncludes(
      "OpenAPI operator ready pack report href",
      openApiEntryPoints.operator_ready_pack_report_href,
      "format=operator-ready-pack-report",
    ),
    expectStringIncludes(
      "OpenAPI operator ready pack report CSV href",
      openApiEntryPoints.operator_ready_pack_report_csv_href,
      "format=operator-ready-pack-report-csv",
    ),
    expectStringIncludes(
      "OpenAPI operator apply request pack href",
      openApiEntryPoints.operator_apply_request_pack_href,
      "format=operator-apply-request-pack",
    ),
    expectStringIncludes(
      "OpenAPI operator apply request pack Markdown href",
      openApiEntryPoints.operator_apply_request_pack_markdown_href,
      "format=operator-apply-request-pack-markdown",
    ),
    expectStringIncludes(
      "OpenAPI operator apply request pack CSV href",
      openApiEntryPoints.operator_apply_request_pack_csv_href,
      "format=operator-apply-request-pack-csv",
    ),
    expectEqual(
      "offline operator checklist object",
      offlineOperatorChecklist.object,
      "billing_support_operator_checklist",
    ),
    expectStringIncludes(
      "offline operator checklist next API",
      offlineOperatorChecklist.next_heartbeat_input?.next_api,
      "/api/",
    ),
    expectStringIncludesAny(
      "offline operator checklist next commercial route",
      offlineOperatorChecklist.next_heartbeat_input?.next_api,
      [
        "/api/onboarding/readiness",
        "/api/keys",
        "/api/billing/support-tickets",
      ],
    ),
    expectStringIncludes(
      "offline operator checklist ready entrypoint",
      offlineOperatorChecklist.entrypoints?.operator_checklist_ready_href,
      "work_item_status=ready",
    ),
    expectStringIncludes(
      "offline operator checklist blocked entrypoint",
      offlineOperatorChecklist.entrypoints?.operator_checklist_blocked_href,
      "work_item_status=blocked",
    ),
    expectAtLeast(
      "offline operator checklist total",
      offlineOperatorChecklist.summary?.total_items ?? 0,
      minimumItems,
    ),
    expectAtLeast(
      "offline operator checklist ready",
      offlineOperatorChecklist.summary?.ready_items ?? 0,
      1,
    ),
    expectItemShape("offline item shape", offlineWorkOrder.work_items ?? []),
    expectStringIncludes(
      "offline work-order includes API-key limit readiness work item",
      JSON.stringify(offlineWorkOrder.work_items ?? []),
      "key_limit_summary",
    ),
    expectItemShape(
      "OpenAPI example item shape",
      openApiWorkOrderExample.work_items ?? [],
    ),
    expectStringIncludes(
      "OpenAPI example includes API-key limit readiness work item",
      JSON.stringify(openApiWorkOrderExample.work_items ?? []),
      "key_limit_support",
    ),
    expectOperatorChecklistShape(
      "offline operator checklist item shape",
      offlineOperatorChecklist.checklist_items ?? [],
    ),
    expectStringIncludes(
      "offline operator checklist includes API-key limit readiness work item",
      JSON.stringify(offlineOperatorChecklist.checklist_items ?? []),
      "data-dashboard-api-key-limit-readiness",
    ),
    expectEqual(
      "offline next-input package object",
      offlineNextInputPackage.object,
      "billing_support_automation_next_input",
    ),
    expectAtLeast(
      "offline next-input ready work items",
      offlineNextInputPackage.ready_work_items.length,
      1,
    ),
    expectAtLeast(
      "offline next-input required work items",
      offlineNextInputPackage.required_work_items.length,
      minimumItems,
    ),
    expectStringIncludes(
      "offline next-input includes API-key limit readiness work item",
      JSON.stringify(offlineNextInputPackage.ready_work_items),
      "key_limit_summary",
    ),
    expectStringIncludes(
      "offline next-input ready checklist href",
      offlineNextInputPackage.entrypoints?.operator_checklist_ready_href,
      "work_item_status=ready",
    ),
    expectStringIncludes(
      "offline next-input Markdown artifact path",
      offlineNextInputPackage.artifact_paths.next_input_markdown,
      "openrouter-next-input.md",
    ),
    expectStringIncludes(
      "offline next-input CSV artifact path",
      offlineNextInputPackage.artifact_paths.next_input_csv,
      "openrouter-next-input.csv",
    ),
    expectStringIncludes(
      "offline operator checklist Markdown artifact path",
      offlineNextInputPackage.artifact_paths.operator_checklist_markdown,
      "openrouter-operator-checklist.md",
    ),
    expectStringIncludes(
      "offline operator checklist JSONL artifact path",
      offlineNextInputPackage.artifact_paths.operator_checklist_jsonl,
      "openrouter-operator-checklist.jsonl",
    ),
    expectNextInputPackageShape(
      "offline next-input work item shape",
      offlineNextInputPackage,
    ),
  ];
}

function buildOfflineNextInputPackage(
  workOrder: AutomationWorkOrder,
  checklist: AutomationOperatorChecklist,
): AutomationNextInputPackage {
  const checklistItems = checklist.checklist_items ?? [];
  const readyWorkItems = checklistItems.filter(
    (item) => item.status === "ready",
  );
  const blockedWorkItems = checklistItems.filter(
    (item) => item.status === "blocked",
  );
  const workItems = workOrder.work_items ?? [];

  return {
    artifact_paths: {
      operator_checklist: operatorChecklistArtifactPath,
      operator_checklist_markdown: operatorChecklistMarkdownArtifactPath,
      operator_checklist_jsonl: operatorChecklistJsonlArtifactPath,
      operator_checklist_csv: operatorChecklistCsvArtifactPath,
      operator_dispatch: operatorDispatchArtifactPath,
      operator_dispatch_markdown: operatorDispatchMarkdownArtifactPath,
      operator_dispatch_jsonl: operatorDispatchJsonlArtifactPath,
      operator_dispatch_report: operatorDispatchReportArtifactPath,
      operator_dispatch_report_markdown:
        operatorDispatchReportMarkdownArtifactPath,
      operator_dispatch_report_csv: operatorDispatchReportCsvArtifactPath,
      work_order: workOrderArtifactPath,
      work_order_csv: workOrderCsvArtifactPath,
      work_order_markdown: workOrderMarkdownArtifactPath,
      next_input_markdown: nextInputMarkdownArtifactPath,
      next_input_csv: nextInputCsvArtifactPath,
    },
    automation_id: workOrder.automation_id,
    blocked_work_items: blockedWorkItems,
    cadence: workOrder.cadence,
    entrypoints: checklist.entrypoints,
    generated_at: new Date().toISOString(),
    next_heartbeat_input: checklist.next_heartbeat_input,
    object: "billing_support_automation_next_input",
    ready_work_items: readyWorkItems,
    required_work_items: workItems
      .map((item) => item.item)
      .filter((item): item is string => typeof item === "string"),
    work_item_summary: {
      blocked_items: blockedWorkItems.length,
      done_items: checklistItems.filter((item) => item.status === "done")
        .length,
      minimum_meaningful_items: minimumItems,
      ready_items: readyWorkItems.length,
      total_items: checklistItems.length,
    },
    work_mode: workOrder.work_mode,
  };
}

function buildOfflineOperatorChecklist(
  workOrder: AutomationWorkOrder,
): AutomationOperatorChecklist {
  const entrypoints = workOrder.entrypoints ?? {};
  const operatorChecklistHref =
    entrypoints.operator_checklist_href ??
    entrypoints.support_operator_checklist_api;
  const operatorChecklistReadyHref =
    entrypoints.operator_checklist_ready_href ??
    entrypoints.support_operator_checklist_api;
  const operatorChecklistBlockedHref =
    entrypoints.operator_checklist_blocked_href ??
    (typeof operatorChecklistReadyHref === "string"
      ? operatorChecklistReadyHref.replace(
          "work_item_status=ready",
          "work_item_status=blocked",
        )
      : undefined);
  const items = (workOrder.work_items ?? []).map((item) => ({
    object: "billing_support_operator_checklist_item",
    rank: item.rank,
    status: item.status,
    status_reason: item.status_reason,
    category: item.category,
    item: item.item,
    evidence_href: item.evidence_href ?? item.evidence,
    expected_output: item.expected_output ?? item.acceptance,
    operator_action: item.operator_action,
    owner_hint: item.owner_hint,
    verification_command: item.verification_command,
    required: item.required,
    can_execute_now: item.status === "ready",
  }));

  return {
    automation_id: workOrder.automation_id,
    cadence: workOrder.cadence,
    checklist_items: items,
    entrypoints: {
      support_page: entrypoints.support_page ?? "/support",
      work_order_href:
        entrypoints.work_order_href ?? entrypoints.support_work_order_api,
      operator_checklist_href: operatorChecklistHref,
      operator_checklist_ready_href: operatorChecklistReadyHref,
      operator_checklist_blocked_href: operatorChecklistBlockedHref,
      operator_checklist_markdown_href:
        entrypoints.operator_checklist_markdown_href ??
        entrypoints.support_operator_checklist_markdown_api,
      operator_checklist_jsonl_href:
        entrypoints.operator_checklist_jsonl_href ??
        entrypoints.support_operator_checklist_jsonl_api,
      operator_checklist_csv_href:
        entrypoints.operator_checklist_csv_href ??
        entrypoints.support_operator_checklist_csv_api,
      operator_brief_href:
        entrypoints.operator_brief_href ??
        entrypoints.support_operator_brief_api,
      operator_brief_markdown_href:
        entrypoints.operator_brief_markdown_href ??
        entrypoints.support_operator_brief_markdown_api,
      operator_brief_csv_href:
        entrypoints.operator_brief_csv_href ??
        entrypoints.support_operator_brief_csv_api,
      operator_ready_pack_href:
        entrypoints.operator_ready_pack_href ??
        entrypoints.support_operator_ready_pack_api,
      operator_ready_pack_markdown_href:
        entrypoints.operator_ready_pack_markdown_href ??
        entrypoints.support_operator_ready_pack_markdown_api,
      operator_ready_pack_csv_href:
        entrypoints.operator_ready_pack_csv_href ??
        entrypoints.support_operator_ready_pack_csv_api,
      operator_ready_pack_report_href:
        entrypoints.operator_ready_pack_report_href ??
        entrypoints.support_operator_ready_pack_report_api,
      operator_ready_pack_report_markdown_href:
        entrypoints.operator_ready_pack_report_markdown_href ??
        entrypoints.support_operator_ready_pack_report_markdown_api,
      operator_ready_pack_report_csv_href:
        entrypoints.operator_ready_pack_report_csv_href ??
        entrypoints.support_operator_ready_pack_report_csv_api,
      next_input_href:
        entrypoints.next_input_href ?? entrypoints.support_next_input_api,
      runbook_href: entrypoints.runbook_href ?? entrypoints.support_runbook_api,
      runtime_manifest_href: entrypoints.runtime_manifest_href,
    },
    next_heartbeat_input: workOrder.next_heartbeat_input,
    object: "billing_support_operator_checklist",
    summary: {
      blocked_items: items.filter((item) => item.status === "blocked").length,
      done_items: items.filter((item) => item.status === "done").length,
      filtered_items: items.length,
      minimum_meaningful_items:
        workOrder.acceptance_report?.minimum_items ?? minimumItems,
      ready_items: items.filter((item) => item.status === "ready").length,
      total_items: items.length,
    },
    work_mode: workOrder.work_mode,
  };
}

function parseWorkOrder(source: string, label: string): AutomationWorkOrder {
  try {
    const parsed = JSON.parse(source) as unknown;

    if (!isRecord(parsed)) {
      throw new Error(`${label} is not an object.`);
    }

    return parsed as AutomationWorkOrder;
  } catch (error) {
    throw new Error(`${label} is not valid JSON: ${formatError(error)}`);
  }
}

function writeJsonArtifact(path: string, value: unknown) {
  writeTextArtifact(path, `${JSON.stringify(value, null, 2)}\n`);
}

function writeTextArtifact(path: string, value: string) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, value);
}

function serializeWorkOrderMarkdown(workOrder: AutomationWorkOrder) {
  const items = workOrder.work_items ?? [];
  const entrypoints = workOrder.entrypoints ?? {};
  const nextInput = workOrder.next_heartbeat_input ?? {};
  const lines = [
    "# AI Gateway automation work order",
    "",
    `automation_id: ${formatText(workOrder.automation_id)}`,
    `cadence: ${formatText(workOrder.cadence)}`,
    `work_mode: ${formatText(workOrder.work_mode)}`,
    `minimum_items: ${formatText(workOrder.acceptance_report?.minimum_items)}`,
    `actual_items: ${formatText(workOrder.acceptance_report?.actual_items)}`,
    "",
    "## Entrypoints",
    `- work_order: ${formatText(entrypoints.support_work_order_api ?? entrypoints.work_order_href)}`,
    `- next_api: ${formatText(nextInput.next_api)}`,
    "",
    "## Work items",
  ];

  for (const item of items) {
    lines.push(
      `${formatText(item.rank)}. ${formatText(item.item)}`,
      `   - category: ${formatText(item.category)}`,
      `   - evidence: ${formatText(item.evidence ?? item.evidence_href)}`,
      `   - acceptance: ${formatText(item.acceptance ?? item.expected_output)}`,
      `   - status: ${formatText(item.status)}`,
      `   - operator_action: ${formatText(item.operator_action)}`,
      `   - verification_command: ${formatText(item.verification_command)}`,
    );
  }

  return `${lines.join("\n")}\n`;
}

function serializeWorkOrderCsv(workOrder: AutomationWorkOrder) {
  const rows = (workOrder.work_items ?? []).map((item) => [
    workOrder.automation_id,
    workOrder.cadence,
    workOrder.work_mode,
    workOrder.acceptance_report?.minimum_items,
    workOrder.acceptance_report?.actual_items,
    item.rank,
    item.category,
    item.item,
    item.evidence ?? item.evidence_href,
    item.acceptance ?? item.expected_output,
    item.status,
    item.status_reason,
    item.operator_action,
    item.owner_hint,
    item.verification_command,
    workOrder.next_heartbeat_input?.next_api,
  ]);

  return [
    [
      "automation_id",
      "cadence",
      "work_mode",
      "minimum_items",
      "actual_items",
      "rank",
      "category",
      "item",
      "evidence",
      "acceptance",
      "status",
      "status_reason",
      "operator_action",
      "owner_hint",
      "verification_command",
      "next_api",
    ],
    ...rows,
  ]
    .map((row) => row.map(formatCsvCell).join(","))
    .join("\n")
    .concat("\n");
}

function serializeOperatorChecklistCsv(checklist: AutomationOperatorChecklist) {
  const rows = (checklist.checklist_items ?? []).map((item) => [
    checklist.automation_id,
    checklist.cadence,
    checklist.work_mode,
    checklist.summary?.total_items,
    checklist.summary?.ready_items,
    checklist.summary?.blocked_items,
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
  ]);

  return [
    [
      "automation_id",
      "cadence",
      "work_mode",
      "total_items",
      "ready_items",
      "blocked_items",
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
    ],
    ...rows,
  ]
    .map((row) => row.map(formatCsvCell).join(","))
    .join("\n")
    .concat("\n");
}

function serializeOperatorChecklistMarkdown(
  checklist: AutomationOperatorChecklist,
) {
  const lines = [
    "# AI Gateway operator checklist",
    "",
    `automation_id: ${formatText(checklist.automation_id)}`,
    `cadence: ${formatText(checklist.cadence)}`,
    `work_mode: ${formatText(checklist.work_mode)}`,
    `total_items: ${formatText(checklist.summary?.total_items)}`,
    `ready_items: ${formatText(checklist.summary?.ready_items)}`,
    `blocked_items: ${formatText(checklist.summary?.blocked_items)}`,
    "",
    "## Entrypoints",
    `- operator_checklist: ${formatText(checklist.entrypoints?.operator_checklist_href)}`,
    `- operator_checklist_ready: ${formatText(checklist.entrypoints?.operator_checklist_ready_href)}`,
    `- operator_checklist_blocked: ${formatText(checklist.entrypoints?.operator_checklist_blocked_href)}`,
    `- operator_checklist_markdown: ${formatText(checklist.entrypoints?.operator_checklist_markdown_href)}`,
    `- operator_checklist_jsonl: ${formatText(checklist.entrypoints?.operator_checklist_jsonl_href)}`,
    `- operator_checklist_csv: ${formatText(checklist.entrypoints?.operator_checklist_csv_href)}`,
    `- next_api: ${formatText(checklist.next_heartbeat_input?.next_api)}`,
    "",
    "## Checklist items",
  ];

  for (const item of checklist.checklist_items ?? []) {
    lines.push(
      `${formatText(item.rank)}. [${formatText(item.status)}] ${formatText(item.item)}`,
      `   - category: ${formatText(item.category)}`,
      `   - status_reason: ${formatText(item.status_reason)}`,
      `   - evidence_href: ${formatText(item.evidence_href)}`,
      `   - expected_output: ${formatText(item.expected_output)}`,
      `   - operator_action: ${formatText(item.operator_action)}`,
      `   - owner_hint: ${formatText(item.owner_hint)}`,
      `   - verification_command: ${formatText(item.verification_command)}`,
      `   - can_execute_now: ${formatText(item.can_execute_now)}`,
    );
  }

  return `${lines.join("\n")}\n`;
}

function serializeOperatorChecklistJsonl(
  checklist: AutomationOperatorChecklist,
) {
  const header = {
    object: "billing_support_operator_checklist_jsonl_header",
    automation_id: checklist.automation_id,
    cadence: checklist.cadence,
    work_mode: checklist.work_mode,
    summary: checklist.summary,
    entrypoints: checklist.entrypoints,
    next_heartbeat_input: checklist.next_heartbeat_input,
  };
  const itemLines = (checklist.checklist_items ?? []).map((item) =>
    JSON.stringify({
      automation_id: checklist.automation_id,
      cadence: checklist.cadence,
      work_mode: checklist.work_mode,
      ...item,
      object: "billing_support_operator_checklist_jsonl_item",
      next_api: checklist.next_heartbeat_input?.next_api,
      next_entrypoint_url: checklist.next_heartbeat_input?.next_entrypoint_url,
    }),
  );

  return [JSON.stringify(header), ...itemLines].join("\n").concat("\n");
}

function serializeNextInputMarkdown(input: AutomationNextInputPackage) {
  const lines = [
    "# AI Gateway automation next input",
    "",
    `automation_id: ${formatText(input.automation_id)}`,
    `cadence: ${formatText(input.cadence)}`,
    `work_mode: ${formatText(input.work_mode)}`,
    `generated_at: ${formatText(input.generated_at)}`,
    `total_items: ${formatText(input.work_item_summary.total_items)}`,
    `ready_items: ${formatText(input.work_item_summary.ready_items)}`,
    `blocked_items: ${formatText(input.work_item_summary.blocked_items)}`,
    "",
    "## Artifact paths",
    `- next_input_markdown: ${formatText(input.artifact_paths.next_input_markdown)}`,
    `- next_input_csv: ${formatText(input.artifact_paths.next_input_csv)}`,
    `- operator_checklist: ${formatText(input.artifact_paths.operator_checklist)}`,
    `- operator_checklist_markdown: ${formatText(input.artifact_paths.operator_checklist_markdown)}`,
    `- operator_checklist_jsonl: ${formatText(input.artifact_paths.operator_checklist_jsonl)}`,
    `- operator_dispatch: ${formatText(input.artifact_paths.operator_dispatch)}`,
    `- operator_dispatch_markdown: ${formatText(input.artifact_paths.operator_dispatch_markdown)}`,
    `- operator_dispatch_jsonl: ${formatText(input.artifact_paths.operator_dispatch_jsonl)}`,
    `- operator_dispatch_report: ${formatText(input.artifact_paths.operator_dispatch_report)}`,
    `- operator_dispatch_report_markdown: ${formatText(input.artifact_paths.operator_dispatch_report_markdown)}`,
    `- operator_dispatch_report_csv: ${formatText(input.artifact_paths.operator_dispatch_report_csv)}`,
    `- work_order: ${formatText(input.artifact_paths.work_order)}`,
    "",
    "## Ready work items",
  ];

  for (const item of input.ready_work_items) {
    lines.push(
      `${formatText(item.rank)}. ${formatText(item.item)}`,
      `   - category: ${formatText(item.category)}`,
      `   - operator_action: ${formatText(item.operator_action)}`,
      `   - verification_command: ${formatText(item.verification_command)}`,
    );
  }

  lines.push("", "## Blocked work items");

  if (input.blocked_work_items.length === 0) {
    lines.push("- none");
  } else {
    for (const item of input.blocked_work_items) {
      lines.push(
        `${formatText(item.rank)}. ${formatText(item.item)}`,
        `   - status_reason: ${formatText(item.status_reason)}`,
        `   - verification_command: ${formatText(item.verification_command)}`,
      );
    }
  }

  return `${lines.join("\n")}\n`;
}

function serializeNextInputCsv(input: AutomationNextInputPackage) {
  const rows = [...input.ready_work_items, ...input.blocked_work_items].map(
    (item) => [
      input.automation_id,
      input.cadence,
      input.work_mode,
      input.work_item_summary.total_items,
      input.work_item_summary.ready_items,
      input.work_item_summary.blocked_items,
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
      input.next_heartbeat_input?.next_api,
    ],
  );

  return [
    [
      "automation_id",
      "cadence",
      "work_mode",
      "total_items",
      "ready_items",
      "blocked_items",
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
      "next_api",
    ],
    ...rows,
  ]
    .map((row) => row.map(formatCsvCell).join(","))
    .join("\n")
    .concat("\n");
}

function expectEqual(name: string, actual: unknown, expected: unknown) {
  return {
    actual,
    expected,
    name,
    status: Object.is(actual, expected) ? "passed" : "failed",
  } as const;
}

function expectAtLeast(name: string, actual: number, expected: number) {
  return {
    actual,
    expected,
    name,
    status: actual >= expected ? "passed" : "failed",
  } as const;
}

function expectStringIncludes(name: string, actual: unknown, expected: string) {
  return {
    actual,
    expected,
    name,
    status:
      typeof actual === "string" && actual.includes(expected)
        ? "passed"
        : "failed",
  } as const;
}

function expectStringIncludesAny(
  name: string,
  actual: unknown,
  expected: Array<string>,
) {
  return {
    actual,
    expected,
    name,
    status:
      typeof actual === "string" &&
      expected.some((value) => actual.includes(value))
        ? "passed"
        : "failed",
  } as const;
}

function expectItemShape(name: string, items: Array<Record<string, unknown>>) {
  const invalidItem = items.find(
    (item) =>
      typeof item.rank !== "number" ||
      typeof item.item !== "string" ||
      typeof item.category !== "string" ||
      typeof item.status !== "string" ||
      typeof item.operator_action !== "string" ||
      typeof item.verification_command !== "string" ||
      typeof item.required !== "boolean" ||
      (!("evidence" in item) && !("evidence_href" in item)) ||
      (!("acceptance" in item) && !("expected_output" in item)),
  );

  return {
    actual: invalidItem ?? "all items valid",
    expected:
      "rank, item, category, evidence/evidence_href, and acceptance/expected_output",
    name,
    status: invalidItem ? "failed" : "passed",
  } as const;
}

function expectOperatorChecklistShape(
  name: string,
  items: Array<Record<string, unknown>>,
) {
  const invalidItem = items.find(
    (item) =>
      item.object !== "billing_support_operator_checklist_item" ||
      typeof item.rank !== "number" ||
      typeof item.status !== "string" ||
      typeof item.status_reason !== "string" ||
      typeof item.operator_action !== "string" ||
      typeof item.owner_hint !== "string" ||
      typeof item.verification_command !== "string" ||
      typeof item.required !== "boolean" ||
      typeof item.can_execute_now !== "boolean",
  );

  return {
    actual: invalidItem ?? "all checklist items valid",
    expected:
      "operator checklist items include rank, status, reason, action, owner, verification, required, and executable flag",
    name,
    status: invalidItem ? "failed" : "passed",
  } as const;
}

function expectNextInputPackageShape(
  name: string,
  input: AutomationNextInputPackage,
) {
  const invalidReadyItem = input.ready_work_items.find(
    (item) =>
      item.status !== "ready" ||
      item.can_execute_now !== true ||
      typeof item.operator_action !== "string" ||
      typeof item.verification_command !== "string",
  );
  const invalidBlockedItem = input.blocked_work_items.find(
    (item) =>
      item.status !== "blocked" ||
      item.can_execute_now !== false ||
      typeof item.status_reason !== "string" ||
      typeof item.verification_command !== "string",
  );
  const valid =
    input.object === "billing_support_automation_next_input" &&
    input.work_item_summary.total_items >= minimumItems &&
    input.work_item_summary.ready_items === input.ready_work_items.length &&
    input.work_item_summary.blocked_items === input.blocked_work_items.length &&
    typeof input.artifact_paths.operator_checklist === "string" &&
    typeof input.artifact_paths.operator_checklist_markdown === "string" &&
    typeof input.artifact_paths.operator_checklist_jsonl === "string" &&
    typeof input.artifact_paths.operator_dispatch === "string" &&
    typeof input.artifact_paths.operator_dispatch_markdown === "string" &&
    typeof input.artifact_paths.operator_dispatch_jsonl === "string" &&
    typeof input.artifact_paths.operator_dispatch_report === "string" &&
    typeof input.artifact_paths.operator_dispatch_report_markdown ===
      "string" &&
    typeof input.artifact_paths.operator_dispatch_report_csv === "string" &&
    typeof input.artifact_paths.work_order === "string" &&
    typeof input.artifact_paths.next_input_markdown === "string" &&
    typeof input.artifact_paths.next_input_csv === "string" &&
    typeof input.next_heartbeat_input?.next_api === "string" &&
    !invalidReadyItem &&
    !invalidBlockedItem;

  return {
    actual: valid
      ? "next-input package valid"
      : {
          invalidBlockedItem,
          invalidReadyItem,
          input,
        },
    expected:
      "next-input package includes artifact paths, ready/blocked work items, summary counts, and next API",
    name,
    status: valid ? "passed" : "failed",
  } as const;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function formatText(value: unknown): string {
  if (Array.isArray(value)) {
    return value.map(formatText).join(" | ");
  }

  if (value === null || value === undefined) {
    return "none";
  }

  return String(value);
}

function formatCsvCell(value: unknown): string {
  const normalized = formatText(value);

  if (
    normalized.includes(",") ||
    normalized.includes('"') ||
    normalized.includes("\n")
  ) {
    return `"${normalized.replaceAll('"', '""')}"`;
  }

  return normalized;
}

function formatError(error: unknown) {
  return error instanceof Error ? error.message : String(error);
}
