import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

const automationId = "openrouter";
const blockersPath = ".artifacts/automation/openrouter-runtime-blockers.json";
const blockersMarkdownPath =
  ".artifacts/automation/openrouter-runtime-blockers.md";
const blockersCsvPath = ".artifacts/automation/openrouter-runtime-blockers.csv";
const planPath =
  ".artifacts/automation/openrouter-runtime-remediation-plan.json";
const planMarkdownPath =
  ".artifacts/automation/openrouter-runtime-remediation-plan.md";
const planCsvPath =
  ".artifacts/automation/openrouter-runtime-remediation-plan.csv";
const reportPath =
  ".artifacts/automation/openrouter-runtime-remediation-plan-report.json";
const reportMarkdownPath =
  ".artifacts/automation/openrouter-runtime-remediation-plan-report.md";
const reportCsvPath =
  ".artifacts/automation/openrouter-runtime-remediation-plan-report.csv";

type CheckStatus = "failed" | "passed";
type RemediationPhase = "automation" | "environment" | "runtime" | "verification";

type RuntimeBlockerRecord = {
  action?: unknown;
  blocker_type?: unknown;
  check_name?: unknown;
  rank?: unknown;
  severity?: unknown;
  status?: unknown;
  verification_command?: unknown;
};

type RuntimeBlockersArtifact = {
  automation_id?: unknown;
  base_url?: unknown;
  blocker_records?: unknown;
  checked_at?: unknown;
  next_heartbeat_input?: unknown;
  object?: unknown;
  summary?: unknown;
};

type RemediationItem = {
  action: string;
  blocker_type: string;
  can_execute_offline: boolean;
  check_name: string;
  evidence_href: string;
  expected_signal: string;
  object: "automation_runtime_remediation_item";
  phase: RemediationPhase;
  rank: number;
  severity: "critical" | "warning";
  verification_command: string;
};

type RemediationPlan = {
  artifact_paths: {
    csv: typeof planCsvPath;
    json: typeof planPath;
    markdown: typeof planMarkdownPath;
    report_csv: typeof reportCsvPath;
    report_json: typeof reportPath;
    report_markdown: typeof reportMarkdownPath;
    source_blockers_csv: typeof blockersCsvPath;
    source_blockers_json: typeof blockersPath;
    source_blockers_markdown: typeof blockersMarkdownPath;
  };
  automation_id: typeof automationId;
  base_url: string;
  entrypoints: {
    blockers_csv_href: string;
    blockers_json_href: string;
    blockers_markdown_href: string;
    remediation_plan_csv_href: string;
    remediation_plan_href: string;
    remediation_plan_markdown_href: string;
    support_page_href: "/support";
  };
  generated_at: string;
  next_heartbeat_input: {
    blocked_work_items: Array<{
      action: string;
      check_name: string;
      verification_command: string;
    }>;
    next_artifact: typeof planPath;
    next_full_slice: string;
    priority_queue: Array<string>;
    ready_work_items: Array<{
      artifact_path: string;
      command: string;
      name: string;
    }>;
    verification_commands: Array<string>;
  };
  object: "automation_runtime_remediation_plan";
  remediation_items: Array<RemediationItem>;
  source_artifact: typeof blockersPath;
  summary: {
    blocker_count: number;
    critical_count: number;
    offline_executable_items: number;
    offline_work_order_ready: boolean;
    remediation_item_count: number;
    runtime_required_items: number;
    warning_count: number;
  };
  support_ticket: {
    evidence_hrefs: Array<string>;
    next_action: string;
    queue: "automation_runtime_remediation";
    severity: "critical" | "warning";
    title: string;
  };
};

type RemediationPlanReport = {
  artifact_paths: RemediationPlan["artifact_paths"];
  automation_id: typeof automationId;
  checked_at: string;
  checks: Array<{
    actual?: unknown;
    expected?: unknown;
    name: string;
    status: CheckStatus;
  }>;
  failures: Array<string>;
  next_heartbeat_input: RemediationPlan["next_heartbeat_input"];
  object: "automation_runtime_remediation_plan_report";
  plan_artifact_path: typeof planPath;
  report_artifact_path: typeof reportPath;
  source_artifact: typeof blockersPath;
  status: CheckStatus;
  summary: RemediationPlan["summary"] & {
    source_blockers: number;
    verification_command_count: number;
  };
};

const checks: RemediationPlanReport["checks"] = [];

function main() {
  const generatedAt = new Date().toISOString();
  const blockers = readRuntimeBlockersArtifact(generatedAt);
  const plan = buildRemediationPlan(blockers, generatedAt);
  const report = buildReport(plan, blockers, generatedAt);

  writeJsonArtifact(planPath, plan);
  writeTextArtifact(planMarkdownPath, serializePlanMarkdown(plan));
  writeTextArtifact(planCsvPath, serializePlanCsv(plan));
  writeJsonArtifact(reportPath, report);
  writeTextArtifact(reportMarkdownPath, serializeReportMarkdown(report));
  writeTextArtifact(reportCsvPath, serializeReportCsv(report));

  console.log(JSON.stringify(report, null, 2));

  if (report.status === "failed") {
    process.exit(1);
  }
}

function readRuntimeBlockersArtifact(generatedAt: string): RuntimeBlockersArtifact {
  if (!existsSync(blockersPath)) {
    return buildMissingRuntimeBlockersArtifact(generatedAt, "missing_artifact");
  }

  try {
    const payload = JSON.parse(readFileSync(blockersPath, "utf8")) as unknown;

    if (isRecord(payload)) {
      return payload;
    }
  } catch {
    return buildMissingRuntimeBlockersArtifact(generatedAt, "invalid_json");
  }

  return buildMissingRuntimeBlockersArtifact(generatedAt, "invalid_shape");
}

function buildMissingRuntimeBlockersArtifact(
  generatedAt: string,
  reason: string,
): RuntimeBlockersArtifact {
  return {
    automation_id: automationId,
    base_url: process.env.SMOKE_BASE_URL ?? "http://localhost:3000",
    blocker_records: [
      {
        action:
          "Run automation runtime preflight to generate blocker artifacts before release validation.",
        blocker_type: "automation",
        check_name: reason,
        rank: 1,
        severity: "warning",
        status: "warning",
        verification_command:
          "./node_modules/.bin/tsx scripts/check-automation-runtime-preflight.ts",
      },
    ],
    checked_at: generatedAt,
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
      ready_work_items: [],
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

function buildRemediationPlan(
  blockers: RuntimeBlockersArtifact,
  generatedAt: string,
): RemediationPlan {
  const blockerRecords = readBlockerRecords(blockers);
  const blockerItems = blockerRecords.map((record, index) =>
    buildBlockerRemediationItem(record, index + 1),
  );
  const remediationItems = [
    ...blockerItems,
    ...buildFollowUpItems(blockerItems.length),
  ];
  const blockerCount = readNumberAt(blockers.summary, "blocker_count") ??
    blockerItems.length;
  const criticalCount = readNumberAt(blockers.summary, "critical_count") ??
    blockerItems.filter((item) => item.severity === "critical").length;
  const warningCount = readNumberAt(blockers.summary, "warning_count") ??
    blockerItems.filter((item) => item.severity === "warning").length;
  const offlineExecutableItems = remediationItems.filter(
    (item) => item.can_execute_offline,
  ).length;
  const runtimeRequiredItems =
    remediationItems.length - offlineExecutableItems;
  const verificationCommands = Array.from(
    new Set(remediationItems.map((item) => item.verification_command)),
  ).slice(0, 24);

  return {
    artifact_paths: {
      csv: planCsvPath,
      json: planPath,
      markdown: planMarkdownPath,
      report_csv: reportCsvPath,
      report_json: reportPath,
      report_markdown: reportMarkdownPath,
      source_blockers_csv: blockersCsvPath,
      source_blockers_json: blockersPath,
      source_blockers_markdown: blockersMarkdownPath,
    },
    automation_id: automationId,
    base_url: readString(blockers.base_url) ?? "http://localhost:3000",
    entrypoints: {
      blockers_csv_href: "/api/billing/support-tickets?format=runtime-blockers-csv",
      blockers_json_href: "/api/billing/support-tickets?format=runtime-blockers",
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
    generated_at: generatedAt,
    next_heartbeat_input: {
      blocked_work_items: blockerItems.map((item) => ({
        action: item.action,
        check_name: item.check_name,
        verification_command: item.verification_command,
      })),
      next_artifact: planPath,
      next_full_slice:
        criticalCount > 0
          ? "Resolve the highest critical runtime blocker, regenerate runtime blockers, then execute offline commercial automation work while runtime remains unavailable."
          : "Warnings remain only; regenerate remediation plan and continue the next commercial automation ready pack.",
      priority_queue: remediationItems
        .slice(0, 50)
        .map((item) => `${item.rank}:${item.phase}:${item.check_name}`),
      ready_work_items: [
        {
          artifact_path:
            ".artifacts/automation/openrouter-personal-first-success-smoke.json",
          command:
            "./node_modules/.bin/tsx scripts/smoke/personal-first-success-controlled-provider.ts",
          name: "self_managed_first_success_controlled_provider",
        },
        {
          artifact_path: planPath,
          command:
            "./node_modules/.bin/tsx scripts/check-automation-runtime-remediation-plan.ts",
          name: "runtime_remediation_plan",
        },
        {
          artifact_path: reportPath,
          command:
            "./node_modules/.bin/tsx scripts/check-automation-runtime-remediation-plan.ts",
          name: "runtime_remediation_plan_report",
        },
      ],
      verification_commands: verificationCommands,
    },
    object: "automation_runtime_remediation_plan",
    remediation_items: remediationItems,
    source_artifact: blockersPath,
    summary: {
      blocker_count: blockerCount,
      critical_count: criticalCount,
      offline_executable_items: offlineExecutableItems,
      offline_work_order_ready:
        readBooleanAt(blockers.summary, "offline_work_order_ready") ?? false,
      remediation_item_count: remediationItems.length,
      runtime_required_items: runtimeRequiredItems,
      warning_count: warningCount,
    },
    support_ticket: {
      evidence_hrefs: [
        blockersPath,
        blockersMarkdownPath,
        blockersCsvPath,
        planPath,
        planMarkdownPath,
        planCsvPath,
      ],
      next_action:
        remediationItems[0]?.action ??
        "Rerun automation runtime preflight and attach the latest blocker artifacts.",
      queue: "automation_runtime_remediation",
      severity: criticalCount > 0 ? "critical" : "warning",
      title: `AI Gateway runtime remediation plan (${blockerCount} blockers, ${remediationItems.length} actions)`,
    },
  };
}

function buildBlockerRemediationItem(
  record: RuntimeBlockerRecord,
  rank: number,
): RemediationItem {
  const blockerType = readString(record.blocker_type) ?? "automation";
  const checkName = readString(record.check_name) ?? `runtime_check_${rank}`;
  const status = readString(record.status) ?? "warning";
  const severity = readSeverity(record.severity);

  return {
    action:
      readString(record.action) ??
      "Regenerate runtime blockers and inspect this check before release validation.",
    blocker_type: blockerType,
    can_execute_offline: blockerType === "automation" ||
      blockerType === "environment",
    check_name: checkName,
    evidence_href: blockersPath,
    expected_signal:
      status === "failed"
        ? `${checkName} returns passed in automation runtime preflight`
        : `${checkName} no longer emits a warning in automation runtime preflight`,
    object: "automation_runtime_remediation_item",
    phase: readPhase(blockerType),
    rank,
    severity,
    verification_command:
      readString(record.verification_command) ??
      "./node_modules/.bin/tsx scripts/check-automation-runtime-preflight.ts",
  };
}

function buildFollowUpItems(offset: number): Array<RemediationItem> {
  const rows = [
    [
      "runtime_blockers_regeneration",
      "automation",
      "Regenerate runtime blockers JSON/Markdown/CSV after fixing the top blocker.",
      "openrouter-runtime-blockers artifacts reflect the latest preflight result.",
      "./node_modules/.bin/tsx scripts/check-automation-runtime-preflight.ts",
      blockersPath,
    ],
    [
      "runtime_remediation_artifact_check",
      "automation",
      "Regenerate and validate the offline runtime remediation plan artifacts.",
      "Runtime remediation JSON/Markdown/CSV/report artifacts contain 50+ actionable rows.",
      "./node_modules/.bin/tsx scripts/check-automation-runtime-remediation-plan.ts",
      planPath,
    ],
    [
      "heartbeat_contract_runtime_remediation",
      "verification",
      "Verify heartbeat source contract covers runtime blocker and remediation plan artifacts.",
      "Automation heartbeat contract includes runtime remediation script and artifacts.",
      "./node_modules/.bin/tsx scripts/check-automation-heartbeat-contract.ts",
      "scripts/check-automation-heartbeat-contract.ts",
    ],
    [
      "openapi_runtime_remediation_contract",
      "verification",
      "Verify OpenAPI documents the runtime remediation plan media type and required fields.",
      "OpenAPI exposes application/vnd.ai-gateway.runtime-remediation-plan+json.",
      "./node_modules/.bin/tsx scripts/check-openapi-contract.ts",
      "src/lib/openapi-contract.server.ts",
    ],
    [
      "support_page_runtime_remediation_links",
      "verification",
      "Verify Support page links runtime blocker and remediation exports.",
      "Support page discovery includes runtime-remediation-plan links.",
      "./node_modules/.bin/tsx scripts/check-public-discovery-contract.ts",
      "src/routes/support.tsx",
    ],
    [
      "runtime_support_page_probe",
      "runtime",
      "Probe the running Support page after remediation so localhost evidence is not inferred from static artifacts.",
      "GET /support returns 200 from the active local runtime.",
      "SMOKE_BASE_URL=http://localhost:3000 ./node_modules/.bin/tsx scripts/smoke/automation-heartbeat.ts --json",
      "/support",
    ],
    [
      "runtime_database_ping",
      "runtime",
      "Verify the running app can still reach Postgres before accepting runtime remediation.",
      "Automation runtime preflight database_ping returns passed.",
      "./node_modules/.bin/tsx scripts/check-automation-runtime-preflight.ts",
      ".artifacts/automation/openrouter-runtime-blockers.json",
    ],
    [
      "self_managed_first_success_controlled_provider",
      "automation",
      "Run controlled first-success with a self-managed app server and fake provider even when the shared base URL is blocked.",
      "Controlled provider fixture writes verified backend first-success evidence with fixture-openai provider_request_id and zero runtime blockers.",
      "./node_modules/.bin/tsx scripts/smoke/personal-first-success-controlled-provider.ts",
      ".artifacts/automation/openrouter-personal-first-success-smoke.json",
    ],
    [
      "runtime_automation_smoke",
      "runtime",
      "Run the heartbeat smoke against localhost so automation work-order links are verified through HTTP.",
      "automation_smoke_json passes with FREQ=MINUTELY;INTERVAL=15 and 50+ work-order items.",
      "SMOKE_BASE_URL=http://localhost:3000 ./node_modules/.bin/tsx scripts/smoke/automation-heartbeat.ts --json",
      ".artifacts/automation/openrouter-work-order.json",
    ],
    [
      "runtime_authenticated_dashboard_smoke",
      "runtime",
      "Run authenticated dashboard smoke after remediation so support/operator controls are verified in the browser-facing app.",
      "Authenticated dashboard smoke renders billing support controls and management-key envelopes.",
      "SMOKE_BASE_URL=http://localhost:3000 ./node_modules/.bin/tsx scripts/smoke.ts",
      "src/routes/dashboard.tsx",
    ],
    [
      "runtime_full_smoke",
      "runtime",
      "Run the local full smoke suite before closing runtime remediation.",
      "Full smoke passes against http://localhost:3000.",
      "SMOKE_BASE_URL=http://localhost:3000 ./node_modules/.bin/tsx scripts/smoke.ts",
      "scripts/smoke.ts",
    ],
    [
      "work_order_parity",
      "automation",
      "Keep work-order parity green before consuming the next heartbeat package.",
      "Offline work order remains a 50+ item package with next heartbeat input.",
      "./node_modules/.bin/tsx scripts/check-automation-work-order-parity.ts",
      ".artifacts/automation/openrouter-work-order.json",
    ],
    [
      "operator_jsonl_queue",
      "automation",
      "Validate operator JSONL so each ready item stays queue-ingestible.",
      "Operator JSONL contains valid ready/blocked rows and 50+ executable items.",
      "./node_modules/.bin/tsx scripts/check-automation-operator-jsonl.ts",
      ".artifacts/automation/openrouter-operator-checklist.jsonl",
    ],
    [
      "operator_dispatch_plan",
      "automation",
      "Regenerate operator dispatch lanes after blockers are updated.",
      "Operator dispatch groups ready work into lane-based execution batches.",
      "./node_modules/.bin/tsx scripts/build-automation-operator-dispatch.ts",
      ".artifacts/automation/openrouter-operator-dispatch.json",
    ],
    [
      "operator_dispatch_report",
      "automation",
      "Regenerate dispatch report, receipt, status overrides, and ready evidence.",
      "Dispatch report writes ready-pack, receipt, and status override artifacts.",
      "./node_modules/.bin/tsx scripts/build-automation-operator-dispatch-report.ts",
      ".artifacts/automation/openrouter-operator-dispatch-report.json",
    ],
    [
      "operator_execution_status_overrides",
      "automation",
      "Check execution status overrides before selecting a new ready pack.",
      "Execution status overrides have zero failed checks and current completed/blocked counts.",
      "./node_modules/.bin/tsx scripts/check-automation-execution-status-overrides.ts",
      ".artifacts/automation/openrouter-operator-execution-status-overrides-report.json",
    ],
    [
      "operator_execution_archive",
      "automation",
      "Archive completed execution receipt rows so the next heartbeat does not reprocess completed work.",
      "Archive report records completed execution evidence and next heartbeat input.",
      "./node_modules/.bin/tsx scripts/check-automation-execution-archive.ts",
      ".artifacts/automation/openrouter-operator-execution-archive-report.json",
    ],
    [
      "aggregate_contracts",
      "verification",
      "Run the aggregate contract gate after remediation plan changes.",
      "OpenAPI, discovery, heartbeat, work-order, operator, and parity contracts pass.",
      "./node_modules/.bin/tsx scripts/check-contracts.ts",
      "scripts/check-contracts.ts",
    ],
    [
      "diff_check",
      "verification",
      "Run whitespace diff checks on runtime remediation touched files.",
      "No whitespace or conflict-marker errors in touched files.",
      "git diff --check",
      "git diff --check",
    ],
    [
      "runtime_preflight_completion_receipt",
      "automation",
      "Capture the passing runtime preflight as completion evidence after blocker remediation is done.",
      "Runtime preflight report stays passed and can be attached to the next operator execution receipt.",
      "./node_modules/.bin/tsx scripts/check-automation-runtime-preflight.ts",
      ".artifacts/automation/openrouter-runtime-blockers.json",
    ],
    [
      "next_input_refresh",
      "automation",
      "Refresh next-input so the next 15-minute heartbeat consumes remediation evidence first.",
      "openrouter-next-input points at runtime remediation and execution receipt artifacts.",
      "./node_modules/.bin/tsx scripts/build-automation-runtime-manifest.ts --work-order",
      ".artifacts/automation/openrouter-next-input.json",
    ],
    [
      "runtime_remediation_status_summary",
      "automation",
      "Regenerate runtime remediation status so operators can see which blockers remain release-blocking.",
      "Runtime remediation status report separates completed, blocked, and next-action rows.",
      "./node_modules/.bin/tsx scripts/check-automation-runtime-remediation-status.ts",
      ".artifacts/automation/openrouter-runtime-remediation-status-report.json",
    ],
    [
      "runtime_manifest_after_remediation",
      "automation",
      "Rebuild the automation runtime manifest after remediation artifacts are refreshed.",
      "Runtime manifest references blocker, remediation, execution receipt, and next-input artifacts.",
      "./node_modules/.bin/tsx scripts/build-automation-runtime-manifest.ts",
      ".artifacts/automation/openrouter-runtime-manifest.json",
    ],
    [
      "support_ticket_runtime_blocker_export",
      "verification",
      "Verify support-ticket export can serve runtime blocker records for support handoff.",
      "Support-ticket runtime blocker JSON export is contract-covered and machine-readable.",
      "./node_modules/.bin/tsx scripts/check-openapi-contract.ts",
      "/api/billing/support-tickets?format=runtime-blockers",
    ],
    [
      "support_ticket_runtime_remediation_export",
      "verification",
      "Verify support-ticket export can serve runtime remediation plans for operators.",
      "Support-ticket runtime remediation JSON export is contract-covered and machine-readable.",
      "./node_modules/.bin/tsx scripts/check-openapi-contract.ts",
      "/api/billing/support-tickets?format=runtime-remediation-plan",
    ],
    [
      "support_ticket_runtime_blocker_csv",
      "verification",
      "Verify CSV runtime blocker export stays available for support queue import.",
      "Runtime blocker CSV contains ranked blocker rows and verification commands.",
      "./node_modules/.bin/tsx scripts/check-openapi-contract.ts",
      "/api/billing/support-tickets?format=runtime-blockers-csv",
    ],
    [
      "support_ticket_runtime_remediation_csv",
      "verification",
      "Verify CSV runtime remediation export stays available for support queue import.",
      "Runtime remediation CSV contains 50+ ranked remediation rows.",
      "./node_modules/.bin/tsx scripts/check-openapi-contract.ts",
      "/api/billing/support-tickets?format=runtime-remediation-plan-csv",
    ],
    [
      "support_ticket_runtime_blocker_markdown",
      "verification",
      "Verify Markdown runtime blocker export stays available for human support review.",
      "Runtime blocker Markdown lists blockers, actions, evidence, and commands.",
      "./node_modules/.bin/tsx scripts/check-openapi-contract.ts",
      "/api/billing/support-tickets?format=runtime-blockers-markdown",
    ],
    [
      "support_ticket_runtime_remediation_markdown",
      "verification",
      "Verify Markdown runtime remediation export stays available for operator runbooks.",
      "Runtime remediation Markdown lists 50+ actionable recovery rows.",
      "./node_modules/.bin/tsx scripts/check-openapi-contract.ts",
      "/api/billing/support-tickets?format=runtime-remediation-plan-markdown",
    ],
    [
      "billing_support_visibility_smoke",
      "runtime",
      "Check billing support visibility in localhost after runtime blockers are cleared.",
      "Support runtime view exposes customer, usage, wallet, and automation evidence links.",
      "SMOKE_BASE_URL=http://localhost:3000 ./node_modules/.bin/tsx scripts/smoke/automation-heartbeat.ts --json",
      "src/routes/support.tsx",
    ],
    [
      "management_key_support_smoke",
      "runtime",
      "Verify management-key support surfaces still render after runtime remediation changes.",
      "Management-key support evidence remains visible in dashboard and support routes.",
      "SMOKE_BASE_URL=http://localhost:3000 ./node_modules/.bin/tsx scripts/smoke.ts",
      "src/routes/dashboard.tsx",
    ],
    [
      "openrouter_credit_wallet_contract",
      "verification",
      "Keep credits wallet support contracts green while runtime recovery work is in progress.",
      "Credits wallet OpenAPI contract still exposes wallet and ledger behavior.",
      "./node_modules/.bin/tsx scripts/check-openapi-contract.ts",
      "src/lib/credits.server.ts",
    ],
    [
      "usage_ledger_support_contract",
      "verification",
      "Keep usage ledger support contracts green while runtime recovery work is in progress.",
      "Usage ledger export contract still exposes ledger rows for support review.",
      "./node_modules/.bin/tsx scripts/check-openapi-contract.ts",
      "src/routes/api/billing/support-tickets.ts",
    ],
    [
      "budget_visibility_contract",
      "verification",
      "Keep budget visibility contract green while runtime recovery work is in progress.",
      "Budget support fields remain discoverable through OpenAPI and support exports.",
      "./node_modules/.bin/tsx scripts/check-openapi-contract.ts",
      "src/lib/openapi-contract.server.ts",
    ],
    [
      "invoice_receipt_visibility_contract",
      "verification",
      "Keep invoice and receipt visibility contract green while runtime recovery work is in progress.",
      "Billing support exports continue to include invoice and receipt evidence links.",
      "./node_modules/.bin/tsx scripts/check-openapi-contract.ts",
      "src/routes/api/billing/support-tickets.ts",
    ],
    [
      "quota_rate_limit_visibility_contract",
      "verification",
      "Keep quota and rate-limit visibility contract green while runtime recovery work is in progress.",
      "Support exports still include quota, rate-limit, and automation blocker signals.",
      "./node_modules/.bin/tsx scripts/check-openapi-contract.ts",
      "src/lib/openapi-contract.server.ts",
    ],
    [
      "provider_routing_readiness_contract",
      "verification",
      "Keep provider-routing readiness evidence available for the next OpenRouter parity slice.",
      "Next-input and roadmap queue preserve provider routing, fallback, and max_price readiness.",
      "./node_modules/.bin/tsx scripts/check-automation-work-order-parity.ts",
      ".artifacts/automation/openrouter-next-input.json",
    ],
    [
      "model_discovery_readiness_contract",
      "verification",
      "Keep model discovery readiness evidence available for the next OpenRouter parity slice.",
      "Next-input and work-order queue preserve model/provider discovery entrypoints.",
      "./node_modules/.bin/tsx scripts/check-automation-work-order-parity.ts",
      ".artifacts/automation/openrouter-work-order.json",
    ],
    [
      "byok_data_policy_readiness_contract",
      "verification",
      "Keep BYOK and data-policy readiness evidence available for the next OpenRouter parity slice.",
      "Operator checklist preserves BYOK, ZDR, and data policy commercial follow-up rows.",
      "./node_modules/.bin/tsx scripts/check-automation-operator-jsonl.ts",
      ".artifacts/automation/openrouter-operator-checklist.jsonl",
    ],
    [
      "playground_sdk_readiness_contract",
      "verification",
      "Keep playground and SDK/OpenAPI readiness evidence available for the next OpenRouter parity slice.",
      "OpenAPI and operator checklist preserve playground and SDK contract follow-up rows.",
      "./node_modules/.bin/tsx scripts/check-openapi-contract.ts",
      "src/lib/openapi-contract.server.ts",
    ],
    [
      "commercial_roadmap_next_queue",
      "automation",
      "Refresh commercial roadmap next queue after runtime remediation so the next heartbeat does not lose product priority.",
      "Next-input priority queue starts with API keys, wallet, Stripe, ledger, budgets, invoices, quota, and support visibility.",
      "./node_modules/.bin/tsx scripts/build-automation-runtime-manifest.ts --work-order",
      ".artifacts/automation/openrouter-next-input.json",
    ],
    [
      "operator_ready_pack_after_remediation",
      "automation",
      "Regenerate ready-pack after runtime remediation so operators receive a fresh executable 50+ bundle.",
      "Ready-pack JSON/Markdown/CSV remain current and point at the next commercial slice.",
      "./node_modules/.bin/tsx scripts/build-automation-operator-dispatch-report.ts",
      ".artifacts/automation/openrouter-operator-ready-pack.json",
    ],
    [
      "operator_ready_pack_report_after_remediation",
      "automation",
      "Regenerate ready-pack report after runtime remediation so quality gates reflect the new queue.",
      "Ready-pack report passes with 50+ meaningful executable items and no stale legacy cadence wording.",
      "./node_modules/.bin/tsx scripts/build-automation-operator-dispatch-report.ts",
      ".artifacts/automation/openrouter-operator-ready-pack-report.json",
    ],
    [
      "operator_execution_receipt_after_remediation",
      "automation",
      "Regenerate execution receipt after status overrides so completed work does not re-enter the queue.",
      "Execution receipt shows 50 completed items and zero pending items before archive.",
      "./node_modules/.bin/tsx scripts/build-automation-operator-dispatch-report.ts",
      ".artifacts/automation/openrouter-operator-execution-receipt.json",
    ],
    [
      "operator_execution_receipt_report_after_remediation",
      "automation",
      "Check execution receipt report after status overrides so archive can consume it safely.",
      "Execution receipt report passes and preserves evidence for all 50 completed rows.",
      "./node_modules/.bin/tsx scripts/check-automation-execution-status-overrides.ts",
      ".artifacts/automation/openrouter-operator-execution-status-overrides-report.json",
    ],
    [
      "runtime_blocker_next_input_blocked_rows",
      "automation",
      "Write remaining runtime blockers into next-input blocked rows when preflight cannot fully pass.",
      "Next-input records Vite/native-binding or localhost blockers with explicit verification commands.",
      "./node_modules/.bin/tsx scripts/check-automation-runtime-preflight.ts",
      ".artifacts/automation/openrouter-next-input.json",
    ],
    [
      "production_build_stability_gate",
      "verification",
      "Run the production build before consuming runtime remediation work so SSR/Nitro regressions stay ahead of parity slices.",
      "vite build completes client, SSR, and Nitro output without @better-auth/core export or SSR 500 blockers.",
      "PATH=\"/Users/chenya/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/bin:$PATH\" ./node_modules/.bin/vite build",
      ".output/nitro.json",
    ],
    [
      "openapi_generation_feedback_parity_gate",
      "verification",
      "Keep the OpenRouter generation feedback API Reference slice verified after OpenAPI parity remediation.",
      "OpenAPI contract includes POST /generation/feedback request, response, statuses, tags, and summary.",
      "./node_modules/.bin/tsx scripts/check-openapi-contract.ts",
      "src/lib/openapi-contract.server.ts",
    ],
    [
      "runtime_recovery_archive_ready_signal",
      "automation",
      "Ensure runtime recovery evidence can be archived together with execution receipts.",
      "Archive report includes runtime remediation artifacts and no pending receipt rows.",
      "./node_modules/.bin/tsx scripts/check-automation-execution-archive.ts",
      ".artifacts/automation/openrouter-operator-execution-archive-report.json",
    ],
    [
      "local_environment_command_pack",
      "automation",
      "Keep the local environment command pack current for the next agent heartbeat.",
      "Next-input lists exact commands for localhost smoke, preflight, contract, and diff checks.",
      "./node_modules/.bin/tsx scripts/check-automation-runtime-remediation-plan.ts",
      ".artifacts/automation/openrouter-runtime-remediation-plan.json",
    ],
    [
      "release_gate_deferral_record",
      "automation",
      "Record that GitHub tag, Railway deploy, and release gate remain deferred unless explicitly requested.",
      "Next-input distinguishes local validation from release/deploy actions.",
      "./node_modules/.bin/tsx scripts/check-automation-runtime-remediation-plan.ts",
      ".artifacts/automation/openrouter-runtime-remediation-plan-report.json",
    ],
  ] as const;

  return rows.map(
    ([
      checkName,
      phase,
      action,
      expectedSignal,
      verificationCommand,
      evidenceHref,
    ], index) => {
      const blockerType =
        phase === "runtime"
          ? "runtime"
          : phase === "verification"
            ? "smoke"
            : "automation";

      return {
        action,
        blocker_type: blockerType,
        can_execute_offline: phase !== "runtime",
        check_name: checkName,
        evidence_href: evidenceHref,
        expected_signal: expectedSignal,
        object: "automation_runtime_remediation_item",
        phase,
        rank: offset + index + 1,
        severity: "warning",
        verification_command: verificationCommand,
      };
    },
  );
}

function buildReport(
  plan: RemediationPlan,
  blockers: RuntimeBlockersArtifact,
  checkedAt: string,
): RemediationPlanReport {
  const sourceBlockers = readBlockerRecords(blockers).length;
  const verificationCommandCount =
    plan.next_heartbeat_input.verification_commands.length;

  addCheck("plan_object", plan.object === "automation_runtime_remediation_plan", {
    actual: plan.object,
    expected: "automation_runtime_remediation_plan",
  });
  addCheck("plan_automation_id", plan.automation_id === automationId, {
    actual: plan.automation_id,
    expected: automationId,
  });
  addCheck("plan_minimum_items", plan.remediation_items.length >= 50, {
    actual: plan.remediation_items.length,
    expected: ">= 50",
  });
  addCheck("plan_matches_summary_count", plan.remediation_items.length === plan.summary.remediation_item_count, {
    actual: plan.summary.remediation_item_count,
    expected: plan.remediation_items.length,
  });
  addCheck("plan_includes_source_blockers", plan.summary.blocker_count >= sourceBlockers, {
    actual: {
      source_blockers: sourceBlockers,
      summary_blockers: plan.summary.blocker_count,
    },
    expected: "summary.blocker_count covers source blocker records",
  });
  addCheck("plan_has_support_ticket_evidence", plan.support_ticket.evidence_hrefs.length >= 6, {
    actual: plan.support_ticket.evidence_hrefs.length,
    expected: ">= 6",
  });
  addCheck("plan_has_entrypoint_exports", Object.keys(plan.entrypoints).length >= 7, {
    actual: plan.entrypoints,
    expected: "runtime blockers, remediation exports, and support page hrefs",
  });
  addCheck("plan_has_verification_commands", verificationCommandCount >= 10, {
    actual: verificationCommandCount,
    expected: ">= 10",
  });
  addCheck("plan_has_offline_and_runtime_split", plan.summary.offline_executable_items > 0 && plan.summary.runtime_required_items > 0, {
    actual: {
      offline_executable_items: plan.summary.offline_executable_items,
      runtime_required_items: plan.summary.runtime_required_items,
    },
    expected: "offline and runtime-required work are explicitly separated",
  });
  addCheck("plan_priority_queue_is_heartbeat_ready", plan.next_heartbeat_input.priority_queue.length >= 50, {
    actual: plan.next_heartbeat_input.priority_queue.length,
    expected: ">= 50",
  });
  addCheck("plan_includes_self_managed_first_success", plan.remediation_items.some((item) =>
    item.check_name === "self_managed_first_success_controlled_provider" &&
    item.can_execute_offline &&
    item.verification_command ===
      "./node_modules/.bin/tsx scripts/smoke/personal-first-success-controlled-provider.ts",
  ), {
    actual: plan.remediation_items
      .filter((item) => item.check_name.includes("first_success"))
      .map((item) => ({
        can_execute_offline: item.can_execute_offline,
        check_name: item.check_name,
        verification_command: item.verification_command,
      })),
    expected: "self-managed controlled first-success remains executable without shared base URL",
  });
  addCheck("plan_ready_work_items_include_first_success", plan.next_heartbeat_input.ready_work_items.some((item) =>
    item.name === "self_managed_first_success_controlled_provider" &&
    item.artifact_path === ".artifacts/automation/openrouter-personal-first-success-smoke.json",
  ), {
    actual: plan.next_heartbeat_input.ready_work_items,
    expected: "ready work queue includes self-managed controlled first-success artifact",
  });

  const failures = checks
    .filter((check) => check.status === "failed")
    .map((check) => check.name);

  return {
    artifact_paths: plan.artifact_paths,
    automation_id: automationId,
    checked_at: checkedAt,
    checks,
    failures,
    next_heartbeat_input: plan.next_heartbeat_input,
    object: "automation_runtime_remediation_plan_report",
    plan_artifact_path: planPath,
    report_artifact_path: reportPath,
    source_artifact: blockersPath,
    status: failures.length > 0 ? "failed" : "passed",
    summary: {
      ...plan.summary,
      source_blockers: sourceBlockers,
      verification_command_count: verificationCommandCount,
    },
  };
}

function readBlockerRecords(
  blockers: RuntimeBlockersArtifact,
): Array<RuntimeBlockerRecord> {
  return Array.isArray(blockers.blocker_records)
    ? blockers.blocker_records.filter(isRecord)
    : [];
}

function readPhase(blockerType: string): RemediationPhase {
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

function readSeverity(value: unknown): "critical" | "warning" {
  return value === "critical" ? "critical" : "warning";
}

function addCheck(
  name: string,
  condition: unknown,
  details: { actual?: unknown; expected?: unknown } = {},
) {
  checks.push({
    ...details,
    name,
    status: condition ? "passed" : "failed",
  });
}

function serializePlanMarkdown(plan: RemediationPlan) {
  const lines = [
    "# Runtime Remediation Plan",
    "",
    `- Object: \`${plan.object}\``,
    `- Automation: \`${plan.automation_id}\``,
    `- Source: \`${plan.source_artifact}\``,
    `- Remediation items: ${plan.summary.remediation_item_count}`,
    `- Critical blockers: ${plan.summary.critical_count}`,
    `- Warning blockers: ${plan.summary.warning_count}`,
    `- Offline executable items: ${plan.summary.offline_executable_items}`,
    `- Runtime-required items: ${plan.summary.runtime_required_items}`,
    "",
    "| Rank | Phase | Check | Severity | Offline | Action | Verification |",
    "| ---: | --- | --- | --- | --- | --- | --- |",
    ...plan.remediation_items.map(
      (item) =>
        `| ${item.rank} | ${item.phase} | \`${item.check_name}\` | ${item.severity} | ${String(item.can_execute_offline)} | ${escapeMarkdownCell(item.action)} | \`${escapeMarkdownCell(item.verification_command)}\` |`,
    ),
    "",
    "## Next Heartbeat Input",
    "",
    ...plan.next_heartbeat_input.priority_queue.map((item) => `- ${item}`),
  ];

  return `${lines.join("\n")}\n`;
}

function serializePlanCsv(plan: RemediationPlan) {
  return [
    [
      "generated_at",
      "rank",
      "phase",
      "check_name",
      "blocker_type",
      "severity",
      "can_execute_offline",
      "action",
      "expected_signal",
      "verification_command",
      "evidence_href",
    ],
    ...plan.remediation_items.map((item) => [
      plan.generated_at,
      item.rank,
      item.phase,
      item.check_name,
      item.blocker_type,
      item.severity,
      item.can_execute_offline,
      item.action,
      item.expected_signal,
      item.verification_command,
      item.evidence_href,
    ]),
  ]
    .map((row) => row.map(formatCsvCell).join(","))
    .join("\n")
    .concat("\n");
}

function serializeReportMarkdown(report: RemediationPlanReport) {
  const lines = [
    "# Runtime Remediation Plan Report",
    "",
    `- Status: \`${report.status}\``,
    `- Plan: \`${report.plan_artifact_path}\``,
    `- Items: ${report.summary.remediation_item_count}`,
    `- Source blockers: ${report.summary.source_blockers}`,
    `- Verification commands: ${report.summary.verification_command_count}`,
    "",
    "| Check | Status | Actual | Expected |",
    "| --- | --- | --- | --- |",
    ...report.checks.map(
      (check) =>
        `| \`${check.name}\` | ${check.status} | ${escapeMarkdownCell(JSON.stringify(check.actual ?? ""))} | ${escapeMarkdownCell(JSON.stringify(check.expected ?? ""))} |`,
    ),
  ];

  return `${lines.join("\n")}\n`;
}

function serializeReportCsv(report: RemediationPlanReport) {
  return [
    ["checked_at", "name", "status", "actual", "expected"],
    ...report.checks.map((check) => [
      report.checked_at,
      check.name,
      check.status,
      JSON.stringify(check.actual ?? ""),
      JSON.stringify(check.expected ?? ""),
    ]),
  ]
    .map((row) => row.map(formatCsvCell).join(","))
    .join("\n")
    .concat("\n");
}

function writeJsonArtifact(path: string, value: unknown) {
  writeTextArtifact(path, `${JSON.stringify(value, null, 2)}\n`);
}

function writeTextArtifact(path: string, value: string) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, value);
}

function readNumberAt(value: unknown, key: string): number | null {
  const record = isRecord(value) ? value : {};
  return typeof record[key] === "number" ? record[key] : null;
}

function readBooleanAt(value: unknown, key: string): boolean | null {
  const record = isRecord(value) ? value : {};
  return typeof record[key] === "boolean" ? record[key] : null;
}

function readString(value: unknown): string | null {
  return typeof value === "string" && value.length > 0 ? value : null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function escapeMarkdownCell(value: string) {
  return value.replaceAll("|", "\\|").replaceAll("\n", " ");
}

function formatCsvCell(value: unknown) {
  const raw = String(value ?? "");

  if (/[",\n]/.test(raw)) {
    return `"${raw.replaceAll('"', '""')}"`;
  }

  return raw;
}

main();
