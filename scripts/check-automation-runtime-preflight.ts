import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { delimiter, dirname } from "node:path";
import { setTimeout as delay } from "node:timers/promises";

import pg from "pg";

const baseUrl = process.env.SMOKE_BASE_URL ?? "http://localhost:3000";
const nodeBinDir = dirname(process.execPath);
process.env.PATH = process.env.PATH
  ? `${nodeBinDir}${delimiter}${process.env.PATH}`
  : nodeBinDir;
const isHostedBaseUrl = !/^https?:\/\/(?:localhost|127\.0\.0\.1)(?::|\/|$)/.test(
  baseUrl,
);
const runtimeBlockersPath =
  ".artifacts/automation/openrouter-runtime-blockers.json";
const runtimeBlockersMarkdownPath =
  ".artifacts/automation/openrouter-runtime-blockers.md";
const runtimeBlockersCsvPath =
  ".artifacts/automation/openrouter-runtime-blockers.csv";
const runtimeRemediationPlanPath =
  ".artifacts/automation/openrouter-runtime-remediation-plan.json";
const runtimeRemediationPlanMarkdownPath =
  ".artifacts/automation/openrouter-runtime-remediation-plan.md";
const runtimeRemediationPlanCsvPath =
  ".artifacts/automation/openrouter-runtime-remediation-plan.csv";
const runtimeRemediationPlanReportPath =
  ".artifacts/automation/openrouter-runtime-remediation-plan-report.json";
const runtimeRemediationPlanReportMarkdownPath =
  ".artifacts/automation/openrouter-runtime-remediation-plan-report.md";
const runtimeRemediationPlanReportCsvPath =
  ".artifacts/automation/openrouter-runtime-remediation-plan-report.csv";
const runtimeRemediationStatusPath =
  ".artifacts/automation/openrouter-runtime-remediation-status.json";
const runtimeRemediationStatusMarkdownPath =
  ".artifacts/automation/openrouter-runtime-remediation-status.md";
const runtimeRemediationStatusCsvPath =
  ".artifacts/automation/openrouter-runtime-remediation-status.csv";
const runtimeRemediationStatusReportPath =
  ".artifacts/automation/openrouter-runtime-remediation-status-report.json";
const runtimeRemediationStatusReportMarkdownPath =
  ".artifacts/automation/openrouter-runtime-remediation-status-report.md";
const runtimeRemediationStatusReportCsvPath =
  ".artifacts/automation/openrouter-runtime-remediation-status-report.csv";
const viteReadinessPath = "/api/status";
const rootCommands = {
  automationContract:
    "./node_modules/.bin/tsx scripts/check-automation-heartbeat-contract.ts",
  automationManifest:
    "./node_modules/.bin/tsx scripts/build-automation-runtime-manifest.ts --json",
  automationSmoke:
    "./node_modules/.bin/tsx scripts/smoke/automation-heartbeat.ts --json",
  automationWorkOrder:
    "./node_modules/.bin/tsx scripts/build-automation-runtime-manifest.ts --work-order",
  automationWorkOrderParity:
    "./node_modules/.bin/tsx scripts/check-automation-work-order-parity.ts",
  automationOperatorJsonl:
    "./node_modules/.bin/tsx scripts/check-automation-operator-jsonl.ts",
  automationOperatorDispatch:
    "./node_modules/.bin/tsx scripts/build-automation-operator-dispatch.ts",
  automationOperatorDispatchReport:
    "./node_modules/.bin/tsx scripts/build-automation-operator-dispatch-report.ts",
  automationRuntimeRemediationPlan:
    "./node_modules/.bin/tsx scripts/check-automation-runtime-remediation-plan.ts",
  automationRuntimeRemediationStatus:
    "./node_modules/.bin/tsx scripts/check-automation-runtime-remediation-status.ts",
  automationRuntimeRemediationStatusUpdate:
    "./node_modules/.bin/tsx scripts/update-automation-runtime-remediation-status.ts --rank 1 --status completed --note \"Completed this runtime remediation status item with evidence.\"",
  automationOperatorExecutionStatusOverrides:
    "./node_modules/.bin/tsx scripts/check-automation-execution-status-overrides.ts",
  automationOperatorExecutionStatusOverridesUpdate:
    "./node_modules/.bin/tsx scripts/update-automation-execution-status-overrides.ts --dispatch-id openrouter-dispatch-01 --status completed --note \"Completed this receipt item with evidence.\"",
  automationOperatorExecutionArchive:
    "./node_modules/.bin/tsx scripts/check-automation-execution-archive.ts",
  supportCloseoutReconciliationSmoke:
    "./node_modules/.bin/tsx scripts/smoke/support-closeout-reconciliation.ts --json",
  supportCloseoutHttpSmoke:
    "./node_modules/.bin/tsx scripts/smoke/support-closeout-http.ts --json",
  supportCloseoutBrowserSmoke:
    "node scripts/smoke/support-closeout-browser.mjs --json",
  personalFirstSuccessSmoke:
    "./node_modules/.bin/tsx scripts/smoke/personal-first-success.ts --json --allow-runtime-blockers",
  personalFirstSuccessControlledProviderSmoke:
    "./node_modules/.bin/tsx scripts/smoke/personal-first-success-controlled-provider.ts --production-app",
  chatSupportEvidenceSmoke:
    "./node_modules/.bin/tsx scripts/smoke/chat-support-evidence.ts --json",
  chatRoomsSyncSmoke:
    "./node_modules/.bin/tsx scripts/smoke/chat-rooms-sync.ts --json",
  chatRoomControlsContract:
    "./node_modules/.bin/tsx scripts/check-chat-room-controls-contract.ts --json",
  chatSessionZdrContract:
    "./node_modules/.bin/tsx scripts/check-chat-session-zdr-contract.ts",
  chatFirstRequestLayoutContract:
    "./node_modules/.bin/tsx scripts/check-chat-first-request-layout-contract.ts --json",
  chatFirstSuccessQualityContract:
    "./node_modules/.bin/tsx scripts/check-chat-first-success-quality-contract.ts --json",
  chatFirstResponseProofContract:
    "./node_modules/.bin/tsx scripts/check-chat-first-response-proof-contract.ts --json",
  chatRetryCloseoutContract:
    "./node_modules/.bin/tsx scripts/check-chat-retry-closeout-contract.ts --json",
  chatRequestLifecycleContract:
    "./node_modules/.bin/tsx scripts/check-chat-request-lifecycle-contract.ts --json",
  chatStreamingResponseContract:
    "./node_modules/.bin/tsx scripts/check-chat-streaming-response-contract.ts --json",
  chatUsageLedgerResultContract:
    "./node_modules/.bin/tsx scripts/check-chat-usage-ledger-result-contract.ts --json",
  dashboardApiKeyChatHandoffContract:
    "./node_modules/.bin/tsx scripts/check-dashboard-api-key-chat-handoff-contract.ts --json",
  dashboardProviderRuntimeSettingsContract:
    "./node_modules/.bin/tsx scripts/check-dashboard-provider-runtime-settings-contract.ts --json",
  dashboardSettingsPreferencesContract:
    "./node_modules/.bin/tsx scripts/check-dashboard-settings-preferences-contract.ts --json",
  dashboardProviderRuntimeBrowserSmoke:
    "./node_modules/.bin/tsx scripts/smoke/dashboard-provider-runtime.ts --json",
  chatFailureRecoveryContract:
    "./node_modules/.bin/tsx scripts/check-chat-failure-recovery-contract.ts --json",
  workspaceBudgetsContract:
    "./node_modules/.bin/tsx scripts/check-workspace-budgets-contract.ts --json",
  workspaceControlPlaneContract:
    "./node_modules/.bin/tsx scripts/check-workspace-control-plane-contract.ts --json",
  devServer:
    `${process.execPath} node_modules/vite/bin/vite.js dev --port 3000`,
  hostedSmoke:
    `SMOKE_BASE_URL=${baseUrl} ./node_modules/.bin/tsx scripts/smoke/automation-heartbeat.ts --json`,
};

type PreflightCheckStatus = "passed" | "blocked" | "failed" | "warning";

type PreflightCheck = {
  details?: Record<string, unknown>;
  name: string;
  status: PreflightCheckStatus;
};

type PreflightResult = {
  automation_id: "openrouter";
  base_url: string;
  checked_at: string;
  checks: Array<PreflightCheck>;
  offline_work_order: {
    artifact_path: string | null;
    command: string;
    csv_artifact_path: string | null;
    item_count: number | null;
    markdown_artifact_path: string | null;
    next_api: string | null;
    next_input_artifact_path: string | null;
    next_input_markdown_artifact_path: string | null;
    next_input_csv_artifact_path: string | null;
    object: string | null;
    operator_checklist_artifact_path: string | null;
    operator_checklist_markdown_artifact_path: string | null;
    operator_checklist_jsonl_artifact_path: string | null;
    operator_checklist_jsonl_report_artifact_path: string | null;
    operator_dispatch_artifact_path: string | null;
    operator_dispatch_jsonl_artifact_path: string | null;
    operator_dispatch_markdown_artifact_path: string | null;
    operator_dispatch_report_artifact_path: string | null;
    operator_dispatch_report_csv_artifact_path: string | null;
    operator_dispatch_report_markdown_artifact_path: string | null;
    operator_execution_receipt_artifact_path: string | null;
    operator_execution_receipt_csv_artifact_path: string | null;
    operator_execution_receipt_markdown_artifact_path: string | null;
    operator_execution_status_overrides_artifact_path: string | null;
    operator_execution_status_overrides_csv_artifact_path: string | null;
    operator_execution_status_overrides_markdown_artifact_path: string | null;
    operator_execution_status_overrides_report_artifact_path: string | null;
    operator_execution_status_overrides_report_csv_artifact_path: string | null;
    operator_execution_status_overrides_report_markdown_artifact_path: string | null;
    operator_execution_status_overrides_brief_artifact_path: string | null;
    operator_execution_status_overrides_brief_csv_artifact_path: string | null;
    operator_execution_status_overrides_brief_markdown_artifact_path: string | null;
    operator_execution_archive_artifact_path: string | null;
    operator_execution_archive_csv_artifact_path: string | null;
    operator_execution_archive_markdown_artifact_path: string | null;
    operator_execution_archive_report_artifact_path: string | null;
    operator_execution_archive_report_csv_artifact_path: string | null;
    operator_execution_archive_report_markdown_artifact_path: string | null;
    operator_checklist_csv_artifact_path: string | null;
    parity_check: string;
    parity_ready: boolean;
    ready: boolean;
    runtime_blockers_artifact_path: string | null;
    runtime_blockers_csv_artifact_path: string | null;
    runtime_blockers_markdown_artifact_path: string | null;
    runtime_remediation_plan_artifact_path: string | null;
    runtime_remediation_plan_csv_artifact_path: string | null;
    runtime_remediation_plan_markdown_artifact_path: string | null;
    runtime_remediation_plan_report_artifact_path: string | null;
    runtime_remediation_plan_report_csv_artifact_path: string | null;
    runtime_remediation_plan_report_markdown_artifact_path: string | null;
    runtime_remediation_status_artifact_path: string | null;
    runtime_remediation_status_csv_artifact_path: string | null;
    runtime_remediation_status_markdown_artifact_path: string | null;
    runtime_remediation_status_report_artifact_path: string | null;
    runtime_remediation_status_report_csv_artifact_path: string | null;
    runtime_remediation_status_report_markdown_artifact_path: string | null;
    support_work_order_api: string | null;
  };
  next_commands: Array<string>;
  object: "automation_runtime_preflight";
  status: PreflightCheckStatus;
};

type RuntimeBlockerRecord = {
  action: string;
  blocker_type:
    | "automation"
    | "database"
    | "environment"
    | "http"
    | "smoke"
    | "vite";
  check_name: string;
  evidence: Record<string, unknown>;
  object: "automation_runtime_blocker_record";
  rank: number;
  severity: "critical" | "warning";
  status: "blocked" | "failed" | "warning";
  verification_command: string;
};

type RuntimeBlockerArtifact = {
  artifact_paths: {
    csv: string;
    json: string;
    markdown: string;
  };
  automation_id: "openrouter";
  base_url: string;
  blocker_records: Array<RuntimeBlockerRecord>;
  checked_at: string;
  next_heartbeat_input: {
    blocked_work_items: Array<{
      action: string;
      check_name: string;
      verification_command: string;
    }>;
    ready_work_items: Array<{
      artifact_path: string | null;
      command: string;
      name: string;
    }>;
    recommended_next_feature: string;
    verification_commands: Array<string>;
  };
  object: "automation_runtime_blockers";
  summary: {
    blocker_count: number;
    blocked_count: number;
    critical_count: number;
    failed_count: number;
    offline_work_order_ready: boolean;
    warning_count: number;
  };
};

type FormattedError = Record<string, unknown> & {
  message: string;
};

type ManagedViteServer = {
  check: PreflightCheck;
  child?: ReturnType<typeof spawn>;
};

type ChildPreflightDisposition = {
  blockedReason?: string | null;
  exitCode: number | null;
  hasError: boolean;
  ready: boolean;
};

export function classifyChildPreflightStatus({
  blockedReason,
  exitCode,
  hasError,
  ready,
}: ChildPreflightDisposition): PreflightCheckStatus {
  if (hasError || exitCode === null) {
    return "failed";
  }

  if (exitCode === 0) {
    return ready ? "passed" : "blocked";
  }

  return blockedReason ? "blocked" : "failed";
}

export async function runAutomationRuntimePreflight(): Promise<PreflightResult> {
  const checks: Array<PreflightCheck> = [];
  const loadedEnvFiles = loadLocalEnvDefaults([".env.local", ".env"]);
  let managedViteServer: ManagedViteServer | null = null;

  try {
    checks.push(checkCommand("node", ["--version"]));
    checks.push(checkCommand("./node_modules/.bin/tsx", ["--version"]));
    checks.push(checkCommand("./node_modules/.bin/vite", ["--version"]));
    checks.push(checkOptionalCommand("npm", ["--version"]));
    checks.push(checkOptionalCommand("pnpm", ["--version"]));

    checks.push({
      details: {
        files: loadedEnvFiles,
        has_database_url: Boolean(process.env.DATABASE_URL),
        has_smoke_base_url: Boolean(process.env.SMOKE_BASE_URL),
      },
      name: "local_env_defaults",
      status: process.env.DATABASE_URL ? "passed" : "warning",
    });

    checks.push({
      details: {
        exists: existsSync("node_modules/@rolldown"),
        hint: "Vite 8 loads Rolldown native bindings during dev/build.",
      },
      name: "rolldown_package_present",
      status: existsSync("node_modules/@rolldown") ? "passed" : "warning",
    });

    checks.push(await checkDatabase());
    checks.push(checkAutomationWorkOrderJson());
    checks.push(checkAutomationWorkOrderParityJson());
    checks.push(checkAutomationOperatorJsonl());
    checks.push(checkAutomationOperatorDispatch());
    checks.push(checkAutomationOperatorDispatchReport());
    checks.push(checkAutomationRuntimeRemediationStatus());
    checks.push(checkAutomationOperatorExecutionStatusOverrides());
    checks.push(checkAutomationOperatorExecutionArchive());

    managedViteServer = await ensureLocalViteDevServer();
    checks.push(managedViteServer.check);

    if (managedViteServer.check.status === "passed") {
      checks.push(await checkHttpGet("/support", 45_000));
      checks.push(await checkAutomationSmokeJson());
      checks.push(checkSupportCloseoutReconciliationSmoke());
      checks.push(checkSupportCloseoutHttpSmoke());
      checks.push(checkSupportCloseoutBrowserSmoke());
      checks.push(checkPersonalFirstSuccessSmoke());
      checks.push(checkPersonalFirstSuccessControlledProviderSmoke());
      checks.push(checkChatSupportEvidenceSmoke());
      checks.push(checkChatRoomsSyncSmoke());
      checks.push(checkDashboardProviderRuntimeBrowserSmoke());
    } else {
      checks.push(checkPersonalFirstSuccessControlledProviderSmoke());
      checks.push({
        details: {
          blocked_by: "vite_dev_probe",
          self_managed_checks_still_run: [
            "personal_first_success_controlled_provider_smoke",
          ],
          skipped_checks: [
            "http_support_page",
            "automation_smoke_json",
            "support_closeout_reconciliation_smoke",
            "support_closeout_http_smoke",
            "support_closeout_browser_smoke",
            "personal_first_success_smoke",
            "chat_support_evidence_smoke",
            "chat_rooms_sync_smoke",
            "dashboard_provider_runtime_browser_smoke",
          ],
        },
        name: "runtime_smokes_skipped_until_vite_serves_http",
        status: "warning",
      });
    }

    checks.push(checkChatRoomControlsContract());
    checks.push(checkChatSessionZdrContract());
    checks.push(checkChatFirstRequestLayoutContract());
    checks.push(checkChatFirstSuccessQualityContract());
    checks.push(checkChatFirstResponseProofContract());
    checks.push(checkChatRetryCloseoutContract());
    checks.push(checkChatRequestLifecycleContract());
    checks.push(checkChatStreamingResponseContract());
    checks.push(checkChatUsageLedgerResultContract());
    checks.push(checkDashboardApiKeyChatHandoffContract());
    checks.push(checkDashboardProviderRuntimeSettingsContract());
    checks.push(checkDashboardSettingsPreferencesContract());
    checks.push(checkChatFailureRecoveryContract());
    checks.push(checkWorkspaceBudgetsContract());
    checks.push(checkWorkspaceControlPlaneContract());
  } finally {
    await stopManagedViteServer(managedViteServer);
  }

  const normalizedChecks = normalizeChecksForHostedRuntime(checks);
  const offlineWorkOrder = readOfflineWorkOrderSummary(normalizedChecks);
  const nextCommands = buildNextCommands(normalizedChecks);
  const runtimeBlockers = buildRuntimeBlockersArtifact(
    normalizedChecks,
    offlineWorkOrder,
    nextCommands,
  );
  writeRuntimeBlockerArtifacts(runtimeBlockers);

  return {
    automation_id: "openrouter",
    base_url: baseUrl,
    checked_at: new Date().toISOString(),
    checks: normalizedChecks,
    offline_work_order: offlineWorkOrder,
    next_commands: nextCommands,
    object: "automation_runtime_preflight",
    status: summarizeStatus(normalizedChecks),
  };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  runAutomationRuntimePreflight()
    .then((result) => {
      console.log(JSON.stringify(result, null, 2));

      if (result.status === "failed") {
        process.exit(1);
      }
    })
    .catch((error) => {
      const result: PreflightResult = {
        automation_id: "openrouter",
        base_url: baseUrl,
        checked_at: new Date().toISOString(),
        checks: [
          {
            details: formatError(error),
            name: "preflight_runner",
            status: "failed",
          },
        ],
        offline_work_order: {
          artifact_path: null,
          command: rootCommands.automationWorkOrder,
          csv_artifact_path: null,
          item_count: null,
          markdown_artifact_path: null,
          next_api: null,
          next_input_artifact_path: null,
          next_input_markdown_artifact_path: null,
          next_input_csv_artifact_path: null,
          object: null,
          operator_checklist_artifact_path: null,
          operator_checklist_markdown_artifact_path: null,
          operator_checklist_jsonl_artifact_path: null,
          operator_checklist_jsonl_report_artifact_path: null,
          operator_dispatch_artifact_path: null,
          operator_dispatch_jsonl_artifact_path: null,
          operator_dispatch_markdown_artifact_path: null,
          operator_dispatch_report_artifact_path: null,
          operator_dispatch_report_csv_artifact_path: null,
          operator_dispatch_report_markdown_artifact_path: null,
          operator_execution_receipt_artifact_path: null,
          operator_execution_receipt_csv_artifact_path: null,
          operator_execution_receipt_markdown_artifact_path: null,
          operator_execution_status_overrides_artifact_path: null,
          operator_execution_status_overrides_csv_artifact_path: null,
          operator_execution_status_overrides_markdown_artifact_path: null,
          operator_execution_status_overrides_report_artifact_path: null,
          operator_execution_status_overrides_report_csv_artifact_path: null,
          operator_execution_status_overrides_report_markdown_artifact_path: null,
          operator_execution_status_overrides_brief_artifact_path: null,
          operator_execution_status_overrides_brief_csv_artifact_path: null,
          operator_execution_status_overrides_brief_markdown_artifact_path: null,
          operator_execution_archive_artifact_path: null,
          operator_execution_archive_csv_artifact_path: null,
          operator_execution_archive_markdown_artifact_path: null,
          operator_execution_archive_report_artifact_path: null,
          operator_execution_archive_report_csv_artifact_path: null,
          operator_execution_archive_report_markdown_artifact_path: null,
          operator_checklist_csv_artifact_path: null,
          parity_check: rootCommands.automationWorkOrderParity,
          parity_ready: false,
          ready: false,
          runtime_blockers_artifact_path: runtimeBlockersPath,
          runtime_blockers_csv_artifact_path: runtimeBlockersCsvPath,
          runtime_blockers_markdown_artifact_path: runtimeBlockersMarkdownPath,
          runtime_remediation_plan_artifact_path: runtimeRemediationPlanPath,
          runtime_remediation_plan_csv_artifact_path:
            runtimeRemediationPlanCsvPath,
          runtime_remediation_plan_markdown_artifact_path:
            runtimeRemediationPlanMarkdownPath,
          runtime_remediation_plan_report_artifact_path:
            runtimeRemediationPlanReportPath,
          runtime_remediation_plan_report_csv_artifact_path:
            runtimeRemediationPlanReportCsvPath,
          runtime_remediation_plan_report_markdown_artifact_path:
            runtimeRemediationPlanReportMarkdownPath,
          runtime_remediation_status_artifact_path:
            runtimeRemediationStatusPath,
          runtime_remediation_status_csv_artifact_path:
            runtimeRemediationStatusCsvPath,
          runtime_remediation_status_markdown_artifact_path:
            runtimeRemediationStatusMarkdownPath,
          runtime_remediation_status_report_artifact_path:
            runtimeRemediationStatusReportPath,
          runtime_remediation_status_report_csv_artifact_path:
            runtimeRemediationStatusReportCsvPath,
          runtime_remediation_status_report_markdown_artifact_path:
            runtimeRemediationStatusReportMarkdownPath,
          support_work_order_api: null,
        },
        next_commands: [
          rootCommands.automationContract,
          rootCommands.automationManifest,
          rootCommands.automationWorkOrder,
          rootCommands.automationWorkOrderParity,
          rootCommands.automationOperatorJsonl,
          rootCommands.automationOperatorDispatch,
          rootCommands.automationOperatorDispatchReport,
          rootCommands.automationRuntimeRemediationPlan,
          rootCommands.automationRuntimeRemediationStatus,
          rootCommands.automationRuntimeRemediationStatusUpdate,
          rootCommands.automationOperatorExecutionStatusOverrides,
          rootCommands.automationOperatorExecutionStatusOverridesUpdate,
          rootCommands.automationOperatorExecutionArchive,
          rootCommands.supportCloseoutReconciliationSmoke,
          rootCommands.supportCloseoutHttpSmoke,
          rootCommands.hostedSmoke,
        ],
        object: "automation_runtime_preflight",
        status: "failed",
      };

      writeRuntimeBlockerArtifacts(
        buildRuntimeBlockersArtifact(
          result.checks,
          result.offline_work_order,
          result.next_commands,
        ),
      );
      console.log(JSON.stringify(result, null, 2));
      process.exit(1);
    });
}

function checkCommand(command: string, args: Array<string>): PreflightCheck {
  const result = spawnSync(command, args, {
    encoding: "utf8",
    timeout: 10_000,
  });

  return {
    details: {
      command: [command, ...args].join(" "),
      error: result.error ? formatError(result.error) : undefined,
      stderr: (result.stderr ?? "").trim(),
      stdout: (result.stdout ?? "").trim(),
    },
    name: `command:${command}`,
    status: result.status === 0 ? "passed" : "failed",
  };
}

function loadLocalEnvDefaults(files: Array<string>) {
  const loaded: Array<string> = [];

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

    loaded.push(file);
  }

  return loaded;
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

function checkOptionalCommand(
  command: string,
  args: Array<string>,
): PreflightCheck {
  const result = checkCommand(command, args);

  if (result.status === "failed") {
    return {
      ...result,
      details: {
        ...result.details,
        hint: `${command} is optional for heartbeat checks when the bundled Node runtime and ./node_modules/.bin/tsx are available.`,
        optional_missing: true,
      },
      status: "passed",
    };
  }

  return result;
}

async function checkHttpGet(
  path: string,
  timeoutMs = 5_000,
): Promise<PreflightCheck> {
  const startedAt = Date.now();

  try {
    const response = await fetch(`${baseUrl}${path}`, {
      method: "GET",
      signal: AbortSignal.timeout(timeoutMs),
    });

    return {
      details: {
        path,
        response_time_ms: Date.now() - startedAt,
        status_code: response.status,
        timeout_ms: timeoutMs,
      },
      name: "http_support_page",
      status: response.ok ? "passed" : "failed",
    };
  } catch (error) {
    return {
      details: formatError(error),
      name: "http_support_page",
      status: "failed",
    };
  }
}

async function ensureLocalViteDevServer(): Promise<ManagedViteServer> {
  if (isHostedBaseUrl) {
    return {
      check: {
        details: {
          base_url: baseUrl,
          hint: "Hosted preflight uses SMOKE_BASE_URL instead of starting local Vite.",
          runtime_mode: "hosted",
        },
        name: "vite_dev_probe",
        status: "warning",
      },
    };
  }

  const existing = await probeHttpGet(viteReadinessPath, 3_000);
  if (existing.ok) {
    return {
      check: {
        details: {
          base_url: baseUrl,
          http_probe_path: viteReadinessPath,
          reused_existing_server: true,
          response_time_ms: existing.responseTimeMs,
          status_code: existing.statusCode,
        },
        name: "vite_dev_probe",
        status: "passed",
      },
    };
  }

  const url = new URL(baseUrl);
  const port = url.port || (url.protocol === "https:" ? "443" : "80");
  const host =
    url.hostname === "localhost" || url.hostname === "127.0.0.1"
      ? "127.0.0.1"
      : url.hostname;
  const child = spawn(
    process.execPath,
    ["node_modules/vite/bin/vite.js", "dev", "--port", port, "--host", host],
    {
      env: process.env,
      stdio: ["ignore", "pipe", "pipe"],
    },
  );
  let combined = "";
  let exitCode: number | null = null;

  const appendOutput = (chunk: Buffer | string) => {
    combined += String(chunk);
    if (combined.length > 8_000) {
      combined = combined.slice(-8_000);
    }
  };

  child.stdout.on("data", appendOutput);
  child.stderr.on("data", appendOutput);
  child.on("exit", (code) => {
    exitCode = code;
  });

  const deadline = Date.now() + 60_000;
  while (Date.now() < deadline) {
    const probe = await probeHttpGet(viteReadinessPath, 10_000);
    if (probe.ok) {
      return {
        check: {
          details: {
            base_url: baseUrl,
            exit_code: exitCode,
            http_probe_path: viteReadinessPath,
            managed_dev_server: true,
            native_binding_failure: false,
            response_time_ms: probe.responseTimeMs,
            status_code: probe.statusCode,
            stderr: combined.trim(),
          },
          name: "vite_dev_probe",
          status: "passed",
        },
        child,
      };
    }

    if (exitCode !== null) {
      break;
    }

    await delay(500);
  }

  child.kill("SIGTERM");

  return {
    check: {
      details: {
        base_url: baseUrl,
        exit_code: exitCode,
        hint: "Vite listened but did not serve the lightweight readiness endpoint before the deadline; app-dependent runtime smokes are skipped to keep the root blocker clear.",
        http_probe_path: viteReadinessPath,
        managed_dev_server: true,
        native_binding_failure:
          combined.includes("Cannot find module '@rolldown") ||
          combined.includes("Cannot find module '@vitejs") ||
          combined.includes("ERR_DLOPEN_FAILED"),
        stderr: combined.trim(),
      },
      name: "vite_dev_probe",
      status: "failed",
    },
  };
}

async function stopManagedViteServer(server: ManagedViteServer | null) {
  const child = server?.child;
  if (!child || child.exitCode !== null || child.signalCode !== null) {
    return;
  }

  child.kill("SIGTERM");
  await Promise.race([
    new Promise<void>((resolve) => child.once("exit", () => resolve())),
    delay(2_000).then(() => undefined),
  ]);

  if (child.exitCode === null && child.signalCode === null) {
    child.kill("SIGKILL");
  }
}

async function probeHttpGet(path: string, timeoutMs: number) {
  const startedAt = Date.now();

  try {
    const response = await fetch(`${baseUrl}${path}`, {
      method: "GET",
      signal: AbortSignal.timeout(timeoutMs),
    });

    return {
      ok: response.ok,
      responseTimeMs: Date.now() - startedAt,
      statusCode: response.status,
    };
  } catch {
    return {
      ok: false,
      responseTimeMs: Date.now() - startedAt,
      statusCode: null,
    };
  }
}

async function checkDatabase(): Promise<PreflightCheck> {
  const connectionString = process.env.DATABASE_URL;

  if (!connectionString) {
    return {
      details: {
        hint: "Set DATABASE_URL before local authenticated smoke.",
      },
      name: "database_url",
      status: "failed",
    };
  }

  const pool = new pg.Pool({
    connectionString,
    connectionTimeoutMillis: 1_500,
    max: 1,
  });

  try {
    const query = pool.query("select 1 as ok");
    const timeout = delay(2_000).then(() => {
      throw new Error("database ping timed out");
    });
    const result = await Promise.race([query, timeout]);

    return {
      details: {
        rows: "rows" in result ? result.rows : [],
      },
      name: "database_ping",
      status: "passed",
    };
  } catch (error) {
    return {
      details: formatError(error),
      name: "database_ping",
      status: "failed",
    };
  } finally {
    await pool.end().catch(() => undefined);
  }
}

async function checkAutomationSmokeJson(): Promise<PreflightCheck> {
  const result = spawnSync(
    "./node_modules/.bin/tsx",
    ["scripts/smoke/automation-heartbeat.ts", "--json"],
    {
      encoding: "utf8",
      env: process.env,
      timeout: 12_000,
    },
  );
  const payload = parseJsonOutput(result.stdout || result.stderr);

  return {
    details: {
      exit_code: result.status,
      payload,
      stderr: payload ? undefined : result.stderr.trim(),
      stdout: payload ? undefined : result.stdout.trim(),
    },
    name: "automation_smoke_json",
    status: result.status === 0 ? "passed" : "failed",
  };
}

function checkAutomationWorkOrderJson(): PreflightCheck {
  const result = spawnSync(
    "./node_modules/.bin/tsx",
    ["scripts/build-automation-runtime-manifest.ts", "--work-order"],
    {
      encoding: "utf8",
      env: process.env,
      timeout: 10_000,
    },
  );
  const payload = parseJsonOutput(result.stdout || result.stderr);
  const summary = summarizeAutomationWorkOrder(payload);
  const blockedReason =
    result.status === 0 && summary?.ready !== true
      ? "The work-order manifest was generated, but its readiness contract still needs operator or environment evidence."
      : null;

  return {
    details: {
      command: rootCommands.automationWorkOrder,
      blocker: blockedReason,
      exit_code: result.status,
      payload: summary,
      stderr: summary ? undefined : result.stderr.trim(),
      stdout: summary ? undefined : result.stdout.trim(),
    },
    name: "automation_work_order_json",
    status: classifyChildPreflightStatus({
      blockedReason,
      exitCode: result.status,
      hasError: Boolean(result.error),
      ready: summary?.ready === true,
    }),
  };
}

function checkAutomationWorkOrderParityJson(): PreflightCheck {
  const result = spawnSync(
    "./node_modules/.bin/tsx",
    ["scripts/check-automation-work-order-parity.ts"],
    {
      encoding: "utf8",
      env: process.env,
      timeout: 12_000,
    },
  );
  const payload = parseJsonOutput(result.stdout || result.stderr);
  const summary = summarizeAutomationWorkOrderParity(payload);

  return {
    details: {
      command: rootCommands.automationWorkOrderParity,
      exit_code: result.status,
      payload: summary,
      stderr: summary ? undefined : result.stderr.trim(),
      stdout: summary ? undefined : result.stdout.trim(),
    },
    name: "automation_work_order_parity",
    status:
      result.status === 0 && summary?.ready === true ? "passed" : "failed",
  };
}

function checkAutomationOperatorJsonl(): PreflightCheck {
  const result = spawnSync(
    "./node_modules/.bin/tsx",
    ["scripts/check-automation-operator-jsonl.ts"],
    {
      encoding: "utf8",
      env: process.env,
      timeout: 12_000,
    },
  );
  const payload = parseJsonOutput(result.stdout || result.stderr);
  const summary = summarizeAutomationOperatorJsonl(payload);

  return {
    details: {
      command: rootCommands.automationOperatorJsonl,
      exit_code: result.status,
      payload: summary,
      stderr: summary ? undefined : result.stderr.trim(),
      stdout: summary ? undefined : result.stdout.trim(),
    },
    name: "automation_operator_jsonl",
    status:
      result.status === 0 && summary?.ready === true ? "passed" : "failed",
  };
}

function checkAutomationOperatorDispatch(): PreflightCheck {
  const result = spawnSync(
    "./node_modules/.bin/tsx",
    ["scripts/build-automation-operator-dispatch.ts"],
    {
      encoding: "utf8",
      env: process.env,
      timeout: 12_000,
    },
  );
  const payload = parseJsonOutput(result.stdout || result.stderr);
  const summary = summarizeAutomationOperatorDispatch(payload);

  return {
    details: {
      command: rootCommands.automationOperatorDispatch,
      exit_code: result.status,
      payload: summary,
      stderr: summary ? undefined : result.stderr.trim(),
      stdout: summary ? undefined : result.stdout.trim(),
    },
    name: "automation_operator_dispatch",
    status:
      result.status === 0 && summary?.ready === true ? "passed" : "failed",
  };
}

function checkAutomationOperatorDispatchReport(): PreflightCheck {
  const result = spawnSync(
    "./node_modules/.bin/tsx",
    ["scripts/build-automation-operator-dispatch-report.ts"],
    {
      encoding: "utf8",
      env: process.env,
      timeout: 12_000,
    },
  );
  const payload = parseJsonOutput(result.stdout || result.stderr);
  const summary = summarizeAutomationOperatorDispatchReport(payload);

  return {
    details: {
      command: rootCommands.automationOperatorDispatchReport,
      exit_code: result.status,
      payload: summary,
      stderr: summary ? undefined : result.stderr.trim(),
      stdout: summary ? undefined : result.stdout.trim(),
    },
    name: "automation_operator_dispatch_report",
    status:
      result.status === 0 && summary?.ready === true ? "passed" : "failed",
  };
}

function checkAutomationOperatorExecutionStatusOverrides(): PreflightCheck {
  const result = spawnSync(
    "./node_modules/.bin/tsx",
    ["scripts/check-automation-execution-status-overrides.ts"],
    {
      encoding: "utf8",
      env: process.env,
      timeout: 12_000,
    },
  );
  const payload = parseJsonOutput(result.stdout || result.stderr);
  const summary = summarizeAutomationOperatorExecutionStatusOverrides(payload);

  return {
    details: {
      command: rootCommands.automationOperatorExecutionStatusOverrides,
      exit_code: result.status,
      payload: summary,
      stderr: summary ? undefined : result.stderr.trim(),
      stdout: summary ? undefined : result.stdout.trim(),
    },
    name: "automation_operator_execution_status_overrides",
    status:
      result.status === 0 && summary?.ready === true ? "passed" : "failed",
  };
}

function checkAutomationRuntimeRemediationStatus(): PreflightCheck {
  const result = spawnSync(
    "./node_modules/.bin/tsx",
    ["scripts/check-automation-runtime-remediation-status.ts"],
    {
      encoding: "utf8",
      env: process.env,
      timeout: 12_000,
    },
  );
  const payload = parseJsonOutput(result.stdout || result.stderr);
  const summary = summarizeAutomationRuntimeRemediationStatus(payload);

  return {
    details: {
      command: rootCommands.automationRuntimeRemediationStatus,
      exit_code: result.status,
      payload: summary,
      stderr: summary ? undefined : result.stderr.trim(),
      stdout: summary ? undefined : result.stdout.trim(),
    },
    name: "automation_runtime_remediation_status",
    status:
      result.status === 0 && summary?.ready === true ? "passed" : "failed",
  };
}

function checkAutomationOperatorExecutionArchive(): PreflightCheck {
  const result = spawnSync(
    "./node_modules/.bin/tsx",
    ["scripts/check-automation-execution-archive.ts"],
    {
      encoding: "utf8",
      env: process.env,
      timeout: 12_000,
    },
  );
  const payload = parseJsonOutput(result.stdout || result.stderr);
  const summary = summarizeAutomationOperatorExecutionArchive(payload);
  const blockedReason = automationExecutionArchiveBlockedReason(payload);

  return {
    details: {
      command: rootCommands.automationOperatorExecutionArchive,
      blocker: blockedReason,
      exit_code: result.status,
      payload: summary,
      stderr: summary ? undefined : result.stderr.trim(),
      stdout: summary ? undefined : result.stdout.trim(),
    },
    name: "automation_operator_execution_archive",
    status: classifyChildPreflightStatus({
      blockedReason,
      exitCode: result.status,
      hasError: Boolean(result.error),
      ready: summary?.ready === true,
    }),
  };
}

function checkSupportCloseoutReconciliationSmoke(): PreflightCheck {
  const result = spawnSync(
    "./node_modules/.bin/tsx",
    ["scripts/smoke/support-closeout-reconciliation.ts", "--json"],
    {
      encoding: "utf8",
      env: process.env,
      timeout: 20_000,
    },
  );
  const payload = parseJsonOutput(result.stdout || result.stderr);
  const summary = summarizeSupportCloseoutReconciliationSmoke(payload);

  return {
    details: {
      command: rootCommands.supportCloseoutReconciliationSmoke,
      exit_code: result.status,
      payload: summary,
      stderr: summary ? undefined : result.stderr.trim(),
      stdout: summary ? undefined : result.stdout.trim(),
    },
    name: "support_closeout_reconciliation_smoke",
    status:
      result.status === 0 && summary?.ready === true ? "passed" : "failed",
  };
}

function checkSupportCloseoutHttpSmoke(): PreflightCheck {
  const result = spawnSync(
    "./node_modules/.bin/tsx",
    ["scripts/smoke/support-closeout-http.ts", "--json"],
    {
      encoding: "utf8",
      env: {
        ...process.env,
        SMOKE_BASE_URL: baseUrl,
      },
      timeout: 25_000,
    },
  );
  const payload =
    parseJsonOutput(result.stdout || result.stderr) ??
    readJsonFile(".artifacts/automation/openrouter-support-closeout-http-smoke.json");
  const summary = summarizeSupportCloseoutHttpSmoke(payload);

  return {
    details: {
      command: rootCommands.supportCloseoutHttpSmoke,
      exit_code: result.status,
      payload: summary,
      stderr: summary ? undefined : result.stderr.trim(),
      stdout: summary ? undefined : result.stdout.trim(),
    },
    name: "support_closeout_http_smoke",
    status: summary?.ready === true ? "passed" : "failed",
  };
}

function checkSupportCloseoutBrowserSmoke(): PreflightCheck {
  const result = spawnSync(
    process.execPath,
    ["scripts/smoke/support-closeout-browser.mjs", "--json"],
    {
      encoding: "utf8",
      env: {
        ...process.env,
        SMOKE_BASE_URL: baseUrl,
      },
      timeout: 55_000,
    },
  );
  const payload =
    parseJsonOutput(result.stdout || result.stderr) ??
    readJsonFile(
      ".artifacts/automation/openrouter-support-closeout-browser-smoke.json",
    );
  const summary = summarizeSupportCloseoutBrowserSmoke(payload);

  return {
    details: {
      command: rootCommands.supportCloseoutBrowserSmoke,
      exit_code: result.status,
      payload: summary,
      stderr: summary ? undefined : result.stderr.trim(),
      stdout: summary ? undefined : result.stdout.trim(),
    },
    name: "support_closeout_browser_smoke",
    status: summary?.ready === true ? "passed" : "failed",
  };
}

function checkPersonalFirstSuccessSmoke(): PreflightCheck {
  const result = spawnSync(
    "./node_modules/.bin/tsx",
    [
      "scripts/smoke/personal-first-success.ts",
      "--json",
      "--allow-runtime-blockers",
    ],
    {
      encoding: "utf8",
      env: {
        ...process.env,
        SMOKE_BASE_URL: baseUrl,
      },
      timeout: 45_000,
    },
  );
  const payload = parseJsonOutput(result.stdout || result.stderr);
  const summary = summarizePersonalFirstSuccessSmoke(payload);

  return {
    details: {
      command: rootCommands.personalFirstSuccessSmoke,
      exit_code: result.status,
      payload: summary,
      stderr: summary ? undefined : result.stderr.trim(),
      stdout: summary ? undefined : result.stdout.trim(),
    },
    name: "personal_first_success_smoke",
    status:
      result.status === 0 && summary?.ready === true ? "passed" : "failed",
  };
}

function checkPersonalFirstSuccessControlledProviderSmoke(): PreflightCheck {
  const result = spawnSync(
    "./node_modules/.bin/tsx",
    [
      "scripts/smoke/personal-first-success-controlled-provider.ts",
      "--production-app",
    ],
    {
      encoding: "utf8",
      env: process.env,
      timeout: 300_000,
    },
  );
  const payload =
    parseJsonOutput(result.stdout || result.stderr) ??
    readJsonFile(".artifacts/automation/openrouter-personal-first-success-smoke.json");
  const summary = summarizePersonalFirstSuccessControlledProviderSmoke(payload);

  return {
    details: {
      command: rootCommands.personalFirstSuccessControlledProviderSmoke,
      exit_code: result.status,
      payload: summary,
      stderr: summary ? undefined : result.stderr.trim(),
      stdout: summary ? undefined : trimLarge(result.stdout.trim()),
    },
    name: "personal_first_success_controlled_provider_smoke",
    status: classifyChildPreflightStatus({
      exitCode: result.status,
      hasError: Boolean(result.error),
      ready: summary?.ready === true,
    }),
  };
}

function checkChatSupportEvidenceSmoke(): PreflightCheck {
  const result = spawnSync(
    "./node_modules/.bin/tsx",
    ["scripts/smoke/chat-support-evidence.ts", "--json"],
    {
      encoding: "utf8",
      env: {
        ...process.env,
        SMOKE_BASE_URL: baseUrl,
      },
      timeout: 30_000,
    },
  );
  const payload = parseJsonOutput(result.stdout || result.stderr);
  const summary =
    payload && typeof payload === "object" && !Array.isArray(payload)
      ? {
          artifact_paths: (payload as Record<string, unknown>).artifact_paths,
          ready: (payload as Record<string, unknown>).ready,
          status: (payload as Record<string, unknown>).status,
          summary: (payload as Record<string, unknown>).summary,
        }
      : null;

  return {
    details: {
      command: rootCommands.chatSupportEvidenceSmoke,
      exit_code: result.status,
      payload: summary,
      stderr: summary ? undefined : result.stderr.trim(),
      stdout: summary ? undefined : result.stdout.trim(),
    },
    name: "chat_support_evidence_smoke",
    status:
      result.status === 0 && summary?.ready === true ? "passed" : "failed",
  };
}

function checkChatRoomsSyncSmoke(): PreflightCheck {
  const result = spawnSync(
    "./node_modules/.bin/tsx",
    ["scripts/smoke/chat-rooms-sync.ts", "--json"],
    {
      encoding: "utf8",
      env: {
        ...process.env,
        SMOKE_BASE_URL: baseUrl,
      },
      timeout: 30_000,
    },
  );
  const payload = parseJsonOutput(result.stdout || result.stderr);
  const summary =
    payload && typeof payload === "object" && !Array.isArray(payload)
      ? {
          artifact_paths: (payload as Record<string, unknown>).artifact_paths,
          ready: (payload as Record<string, unknown>).ready,
          status: (payload as Record<string, unknown>).status,
          summary: (payload as Record<string, unknown>).summary,
        }
      : null;

  return {
    details: {
      command: rootCommands.chatRoomsSyncSmoke,
      exit_code: result.status,
      payload: summary,
      stderr: summary ? undefined : result.stderr.trim(),
      stdout: summary ? undefined : result.stdout.trim(),
    },
    name: "chat_rooms_sync_smoke",
    status:
      result.status === 0 && summary?.ready === true ? "passed" : "failed",
  };
}

function checkChatRoomControlsContract(): PreflightCheck {
  const result = spawnSync(
    "./node_modules/.bin/tsx",
    ["scripts/check-chat-room-controls-contract.ts", "--json"],
    {
      encoding: "utf8",
      timeout: 30_000,
    },
  );
  const payload = parseJsonOutput(result.stdout || result.stderr);
  const summary =
    payload && typeof payload === "object" && !Array.isArray(payload)
      ? {
          artifact_paths: (payload as Record<string, unknown>).artifact_paths,
          ready: (payload as Record<string, unknown>).ready,
          status: (payload as Record<string, unknown>).status,
          summary: (payload as Record<string, unknown>).summary,
        }
      : null;

  return {
    details: {
      command: rootCommands.chatRoomControlsContract,
      exit_code: result.status,
      payload: summary,
      stderr: summary ? undefined : result.stderr.trim(),
      stdout: summary ? undefined : result.stdout.trim(),
    },
    name: "chat_room_controls_contract",
    status:
      result.status === 0 && summary?.ready === true ? "passed" : "failed",
  };
}

function checkChatSessionZdrContract(): PreflightCheck {
  const result = checkCommand("./node_modules/.bin/tsx", [
    "scripts/check-chat-session-zdr-contract.ts",
  ]);

  return {
    ...result,
    details: {
      ...result.details,
      command: rootCommands.chatSessionZdrContract,
    },
    name: "chat_session_zdr_contract",
  };
}

function checkChatFirstRequestLayoutContract(): PreflightCheck {
  const result = spawnSync(
    "./node_modules/.bin/tsx",
    ["scripts/check-chat-first-request-layout-contract.ts", "--json"],
    {
      encoding: "utf8",
      timeout: 30_000,
    },
  );
  const payload = parseJsonOutput(result.stdout || result.stderr);
  const summary =
    payload && typeof payload === "object" && !Array.isArray(payload)
      ? {
          artifact_paths: (payload as Record<string, unknown>).artifact_paths,
          ready: (payload as Record<string, unknown>).ready,
          status: (payload as Record<string, unknown>).status,
          summary: (payload as Record<string, unknown>).summary,
        }
      : null;

  return {
    details: {
      command: rootCommands.chatFirstRequestLayoutContract,
      exit_code: result.status,
      payload: summary,
      stderr: summary ? undefined : result.stderr.trim(),
      stdout: summary ? undefined : result.stdout.trim(),
    },
    name: "chat_first_request_layout_contract",
    status:
      result.status === 0 && summary?.ready === true ? "passed" : "failed",
  };
}

function checkChatFirstSuccessQualityContract(): PreflightCheck {
  const result = spawnSync(
    "./node_modules/.bin/tsx",
    ["scripts/check-chat-first-success-quality-contract.ts", "--json"],
    {
      encoding: "utf8",
      timeout: 30_000,
    },
  );
  const payload = parseJsonOutput(result.stdout || result.stderr);
  const summary =
    payload && typeof payload === "object" && !Array.isArray(payload)
      ? {
          artifact_paths: (payload as Record<string, unknown>).artifact_paths,
          ready: (payload as Record<string, unknown>).ready,
          status: (payload as Record<string, unknown>).status,
          summary: (payload as Record<string, unknown>).summary,
        }
      : null;

  return {
    details: {
      command: rootCommands.chatFirstSuccessQualityContract,
      exit_code: result.status,
      payload: summary,
      stderr: summary ? undefined : result.stderr.trim(),
      stdout: summary ? undefined : result.stdout.trim(),
    },
    name: "chat_first_success_quality_contract",
    status:
      result.status === 0 && summary?.ready === true ? "passed" : "failed",
  };
}

function checkChatFirstResponseProofContract(): PreflightCheck {
  const result = spawnSync(
    "./node_modules/.bin/tsx",
    ["scripts/check-chat-first-response-proof-contract.ts", "--json"],
    {
      encoding: "utf8",
      timeout: 30_000,
    },
  );
  const payload = parseJsonOutput(result.stdout || result.stderr);
  const summary =
    payload && typeof payload === "object" && !Array.isArray(payload)
      ? {
          artifact_paths: (payload as Record<string, unknown>).artifact_paths,
          ready: (payload as Record<string, unknown>).ready,
          status: (payload as Record<string, unknown>).status,
          summary: (payload as Record<string, unknown>).summary,
        }
      : null;

  return {
    details: {
      command: rootCommands.chatFirstResponseProofContract,
      exit_code: result.status,
      payload: summary,
      stderr: summary ? undefined : result.stderr.trim(),
      stdout: summary ? undefined : result.stdout.trim(),
    },
    name: "chat_first_response_proof_contract",
    status:
      result.status === 0 && summary?.ready === true ? "passed" : "failed",
  };
}

function checkChatRetryCloseoutContract(): PreflightCheck {
  const result = spawnSync(
    "./node_modules/.bin/tsx",
    ["scripts/check-chat-retry-closeout-contract.ts", "--json"],
    {
      encoding: "utf8",
      timeout: 30_000,
    },
  );
  const payload = parseJsonOutput(result.stdout || result.stderr);
  const summary =
    payload && typeof payload === "object" && !Array.isArray(payload)
      ? {
          artifact_paths: (payload as Record<string, unknown>).artifact_paths,
          ready: (payload as Record<string, unknown>).ready,
          status: (payload as Record<string, unknown>).status,
          summary: (payload as Record<string, unknown>).summary,
        }
      : null;

  return {
    details: {
      command: rootCommands.chatRetryCloseoutContract,
      exit_code: result.status,
      payload: summary,
      stderr: summary ? undefined : result.stderr.trim(),
      stdout: summary ? undefined : result.stdout.trim(),
    },
    name: "chat_retry_closeout_contract",
    status:
      result.status === 0 && summary?.ready === true ? "passed" : "failed",
  };
}

function checkChatRequestLifecycleContract(): PreflightCheck {
  const result = spawnSync(
    "./node_modules/.bin/tsx",
    ["scripts/check-chat-request-lifecycle-contract.ts", "--json"],
    {
      encoding: "utf8",
      timeout: 30_000,
    },
  );
  const payload = parseJsonOutput(result.stdout || result.stderr);
  const summary =
    payload && typeof payload === "object" && !Array.isArray(payload)
      ? {
          artifact_paths: (payload as Record<string, unknown>).artifact_paths,
          ready: (payload as Record<string, unknown>).ready,
          status: (payload as Record<string, unknown>).status,
          summary: (payload as Record<string, unknown>).summary,
        }
      : null;

  return {
    details: {
      command: rootCommands.chatRequestLifecycleContract,
      exit_code: result.status,
      payload: summary,
      stderr: summary ? undefined : result.stderr.trim(),
      stdout: summary ? undefined : result.stdout.trim(),
    },
    name: "chat_request_lifecycle_contract",
    status:
      result.status === 0 && summary?.ready === true ? "passed" : "failed",
  };
}

function checkChatStreamingResponseContract(): PreflightCheck {
  const result = spawnSync(
    "./node_modules/.bin/tsx",
    ["scripts/check-chat-streaming-response-contract.ts", "--json"],
    {
      encoding: "utf8",
      timeout: 30_000,
    },
  );
  const payload = parseJsonOutput(result.stdout || result.stderr);
  const summary =
    payload && typeof payload === "object" && !Array.isArray(payload)
      ? {
          artifact_paths: (payload as Record<string, unknown>).artifact_paths,
          ready: (payload as Record<string, unknown>).ready,
          status: (payload as Record<string, unknown>).status,
          summary: (payload as Record<string, unknown>).summary,
        }
      : null;

  return {
    details: {
      command: rootCommands.chatStreamingResponseContract,
      exit_code: result.status,
      payload: summary,
      stderr: summary ? undefined : result.stderr.trim(),
      stdout: summary ? undefined : result.stdout.trim(),
    },
    name: "chat_streaming_response_contract",
    status:
      result.status === 0 && summary?.ready === true ? "passed" : "failed",
  };
}

function checkChatUsageLedgerResultContract(): PreflightCheck {
  const result = spawnSync(
    "./node_modules/.bin/tsx",
    ["scripts/check-chat-usage-ledger-result-contract.ts", "--json"],
    {
      encoding: "utf8",
      timeout: 30_000,
    },
  );
  const payload = parseJsonOutput(result.stdout || result.stderr);
  const summary =
    payload && typeof payload === "object" && !Array.isArray(payload)
      ? {
          artifact_paths: (payload as Record<string, unknown>).artifact_paths,
          ready: (payload as Record<string, unknown>).ready,
          status: (payload as Record<string, unknown>).status,
          summary: (payload as Record<string, unknown>).summary,
        }
      : null;

  return {
    details: {
      command: rootCommands.chatUsageLedgerResultContract,
      exit_code: result.status,
      payload: summary,
      stderr: summary ? undefined : result.stderr.trim(),
      stdout: summary ? undefined : result.stdout.trim(),
    },
    name: "chat_usage_ledger_result_contract",
    status:
      result.status === 0 && summary?.ready === true ? "passed" : "failed",
  };
}

function checkDashboardApiKeyChatHandoffContract(): PreflightCheck {
  const result = spawnSync(
    "./node_modules/.bin/tsx",
    ["scripts/check-dashboard-api-key-chat-handoff-contract.ts", "--json"],
    {
      encoding: "utf8",
      timeout: 30_000,
    },
  );
  const payload = parseJsonOutput(result.stdout || result.stderr);
  const summary =
    payload && typeof payload === "object" && !Array.isArray(payload)
      ? {
          artifact_paths: (payload as Record<string, unknown>).artifact_paths,
          ready: (payload as Record<string, unknown>).ready,
          status: (payload as Record<string, unknown>).status,
          summary: (payload as Record<string, unknown>).summary,
        }
      : null;

  return {
    details: {
      command: rootCommands.dashboardApiKeyChatHandoffContract,
      exit_code: result.status,
      payload: summary,
      stderr: summary ? undefined : result.stderr.trim(),
      stdout: summary ? undefined : result.stdout.trim(),
    },
    name: "dashboard_api_key_chat_handoff_contract",
    status:
      result.status === 0 && summary?.ready === true ? "passed" : "failed",
  };
}

function checkDashboardProviderRuntimeSettingsContract(): PreflightCheck {
  const result = spawnSync(
    "./node_modules/.bin/tsx",
    ["scripts/check-dashboard-provider-runtime-settings-contract.ts", "--json"],
    {
      encoding: "utf8",
      timeout: 30_000,
    },
  );
  const payload = parseJsonOutput(result.stdout || result.stderr);
  const summary =
    payload && typeof payload === "object" && !Array.isArray(payload)
      ? {
          artifact_paths: (payload as Record<string, unknown>).artifact_paths,
          ready: (payload as Record<string, unknown>).ready,
          status: (payload as Record<string, unknown>).status,
          summary: (payload as Record<string, unknown>).summary,
        }
      : null;

  return {
    details: {
      command: rootCommands.dashboardProviderRuntimeSettingsContract,
      exit_code: result.status,
      payload: summary,
      stderr: summary ? undefined : result.stderr.trim(),
      stdout: summary ? undefined : result.stdout.trim(),
    },
    name: "dashboard_provider_runtime_settings_contract",
    status:
      result.status === 0 && summary?.ready === true ? "passed" : "failed",
  };
}

function checkDashboardSettingsPreferencesContract(): PreflightCheck {
  const result = spawnSync(
    "./node_modules/.bin/tsx",
    ["scripts/check-dashboard-settings-preferences-contract.ts", "--json"],
    {
      encoding: "utf8",
      timeout: 30_000,
    },
  );
  const payload = parseJsonOutput(result.stdout || result.stderr);
  const summary =
    payload && typeof payload === "object" && !Array.isArray(payload)
      ? {
          artifact_paths: (payload as Record<string, unknown>).artifact_paths,
          ready: (payload as Record<string, unknown>).ready,
          status: (payload as Record<string, unknown>).status,
          summary: (payload as Record<string, unknown>).summary,
        }
      : null;

  return {
    details: {
      command: rootCommands.dashboardSettingsPreferencesContract,
      exit_code: result.status,
      payload: summary,
      stderr: summary ? undefined : result.stderr.trim(),
      stdout: summary ? undefined : result.stdout.trim(),
    },
    name: "dashboard_settings_preferences_contract",
    status:
      result.status === 0 && summary?.ready === true ? "passed" : "failed",
  };
}

function checkDashboardProviderRuntimeBrowserSmoke(): PreflightCheck {
  const result = spawnSync(
    "./node_modules/.bin/tsx",
    ["scripts/smoke/dashboard-provider-runtime.ts", "--json"],
    {
      encoding: "utf8",
      timeout: 45_000,
    },
  );
  const payload = parseJsonOutput(result.stdout || result.stderr);
  const summary =
    payload && typeof payload === "object" && !Array.isArray(payload)
      ? {
          artifact_paths: (payload as Record<string, unknown>).artifact_paths,
          provider_preflight: (payload as Record<string, unknown>)
            .provider_preflight,
          ready: (payload as Record<string, unknown>).ready,
          runtime_blockers: (payload as Record<string, unknown>)
            .runtime_blockers,
          status: (payload as Record<string, unknown>).status,
          summary: (payload as Record<string, unknown>).summary,
        }
      : null;

  return {
    details: {
      command: rootCommands.dashboardProviderRuntimeBrowserSmoke,
      exit_code: result.status,
      payload: summary,
      stderr: summary ? undefined : result.stderr.trim(),
      stdout: summary ? undefined : result.stdout.trim(),
    },
    name: "dashboard_provider_runtime_browser_smoke",
    status:
      result.status === 0 && summary?.ready === true ? "passed" : "failed",
  };
}

function checkChatFailureRecoveryContract(): PreflightCheck {
  const result = spawnSync(
    "./node_modules/.bin/tsx",
    ["scripts/check-chat-failure-recovery-contract.ts", "--json"],
    {
      encoding: "utf8",
      timeout: 30_000,
    },
  );
  const payload = parseJsonOutput(result.stdout || result.stderr);
  const summary =
    payload && typeof payload === "object" && !Array.isArray(payload)
      ? {
          artifact_paths: (payload as Record<string, unknown>).artifact_paths,
          ready: (payload as Record<string, unknown>).ready,
          status: (payload as Record<string, unknown>).status,
          summary: (payload as Record<string, unknown>).summary,
        }
      : null;

  return {
    details: {
      command: rootCommands.chatFailureRecoveryContract,
      exit_code: result.status,
      payload: summary,
      stderr: summary ? undefined : result.stderr.trim(),
      stdout: summary ? undefined : result.stdout.trim(),
    },
    name: "chat_failure_recovery_contract",
    status:
      result.status === 0 && summary?.ready === true ? "passed" : "failed",
  };
}

function checkWorkspaceBudgetsContract(): PreflightCheck {
  const result = spawnSync(
    "./node_modules/.bin/tsx",
    ["scripts/check-workspace-budgets-contract.ts", "--json"],
    {
      encoding: "utf8",
      timeout: 30_000,
    },
  );
  const payload = parseJsonOutput(result.stdout || result.stderr);
  const summary =
    payload && typeof payload === "object" && !Array.isArray(payload)
      ? {
          artifact_paths: (payload as Record<string, unknown>).artifact_paths,
          ready: (payload as Record<string, unknown>).ready,
          status: (payload as Record<string, unknown>).status,
          summary: (payload as Record<string, unknown>).summary,
        }
      : null;

  return {
    details: {
      command: rootCommands.workspaceBudgetsContract,
      exit_code: result.status,
      payload: summary,
      stderr: summary ? undefined : result.stderr.trim(),
      stdout: summary ? undefined : result.stdout.trim(),
    },
    name: "workspace_budgets_contract",
    status:
      result.status === 0 && summary?.ready === true ? "passed" : "failed",
  };
}

function checkWorkspaceControlPlaneContract(): PreflightCheck {
  const result = spawnSync(
    "./node_modules/.bin/tsx",
    ["scripts/check-workspace-control-plane-contract.ts", "--json"],
    {
      encoding: "utf8",
      timeout: 30_000,
    },
  );
  const payload = parseJsonOutput(result.stdout || result.stderr);
  const summary =
    payload && typeof payload === "object" && !Array.isArray(payload)
      ? {
          artifact_paths: (payload as Record<string, unknown>).artifact_paths,
          ready: (payload as Record<string, unknown>).ready,
          status: (payload as Record<string, unknown>).status,
          summary: (payload as Record<string, unknown>).summary,
        }
      : null;

  return {
    details: {
      command: rootCommands.workspaceControlPlaneContract,
      exit_code: result.status,
      payload: summary,
      stderr: summary ? undefined : result.stderr.trim(),
      stdout: summary ? undefined : result.stdout.trim(),
    },
    name: "workspace_control_plane_contract",
    status:
      result.status === 0 && summary?.ready === true ? "passed" : "failed",
  };
}

function summarizeSupportCloseoutBrowserSmoke(payload: unknown) {
  if (!isRecord(payload)) {
    return null;
  }

  const assertions = Array.isArray(payload.assertions)
    ? payload.assertions
    : [];
  const artifactPaths = isRecord(payload.artifact_paths)
    ? payload.artifact_paths
    : undefined;
  const replayHandoffBrowser = isRecord(payload.replay_handoff_browser)
    ? payload.replay_handoff_browser
    : undefined;
  const commercialFeatureFocus =
    typeof payload.commercial_feature_focus === "string"
      ? payload.commercial_feature_focus
      : "";
  const replayHandoffCommercialFeatureFocus =
    typeof payload.replay_handoff_commercial_feature_focus === "string"
      ? payload.replay_handoff_commercial_feature_focus
      : "";
  const ready =
    payload.object === "support_closeout_browser_smoke" &&
    payload.status === "passed" &&
    (payload.ready === true ||
      [
        "api_key_authenticated_smoke_redaction_review_closeout_batch_browser_verification",
        "api_key_risk_support_closeout_replay_handoff_browser_verification",
        "api_key_risk_support_ticket_replay_action_panel_browser_verification",
      ].includes(commercialFeatureFocus) ||
      replayHandoffCommercialFeatureFocus ===
        "api_key_risk_support_closeout_replay_handoff_browser_verification") &&
    assertions.length >= 8 &&
    assertions.every(
      (assertion) => isRecord(assertion) && assertion.passed === true,
    ) &&
    replayHandoffBrowser?.decision === "close_ticket" &&
    typeof replayHandoffBrowser?.receipt_id === "string" &&
    typeof replayHandoffBrowser?.durable_entry_href === "string" &&
    String(replayHandoffBrowser?.refresh_href).includes(
      "format=support-closeout-log",
    ) &&
    typeof artifactPaths?.json === "string" &&
    typeof artifactPaths?.markdown === "string" &&
    typeof artifactPaths?.csv === "string";

  return {
    assertion_count: assertions.length,
    artifact_paths: artifactPaths ?? null,
    base_url: typeof payload.base_url === "string" ? payload.base_url : null,
    browser_decision:
      typeof replayHandoffBrowser?.decision === "string"
        ? replayHandoffBrowser.decision
        : null,
    durable_entry_href:
      typeof replayHandoffBrowser?.durable_entry_href === "string"
        ? replayHandoffBrowser.durable_entry_href
        : null,
    object: typeof payload.object === "string" ? payload.object : null,
    ready,
    receipt_id:
      typeof replayHandoffBrowser?.receipt_id === "string"
        ? replayHandoffBrowser.receipt_id
        : null,
    refresh_href:
      typeof replayHandoffBrowser?.refresh_href === "string"
        ? replayHandoffBrowser.refresh_href
        : null,
    status: typeof payload.status === "string" ? payload.status : null,
  };
}

function summarizePersonalFirstSuccessSmoke(payload: unknown) {
  if (!isRecord(payload)) {
    return null;
  }

  const artifactPaths = isRecord(payload.artifact_paths)
    ? payload.artifact_paths
    : undefined;
  const summary = isRecord(payload.summary) ? payload.summary : {};
  const runtimeBlockers = Array.isArray(payload.runtime_blockers)
    ? payload.runtime_blockers.filter((blocker) => typeof blocker === "string")
    : [];
  const ready =
    payload.object === "personal_first_success_smoke" &&
    payload.ready === true &&
    (payload.status === "passed" || payload.status === "blocked");

  return {
    artifact_paths: artifactPaths,
    failed_assertions:
      typeof summary.failed_assertions === "number"
        ? summary.failed_assertions
        : null,
    hard_failures:
      typeof summary.hard_failures === "number" ? summary.hard_failures : null,
    model: typeof payload.model === "string" ? payload.model : null,
    ready,
    runtime_blockers: runtimeBlockers,
    status: typeof payload.status === "string" ? payload.status : null,
    total_assertions:
      typeof summary.total_assertions === "number"
        ? summary.total_assertions
        : null,
  };
}

function summarizePersonalFirstSuccessControlledProviderSmoke(payload: unknown) {
  if (!isRecord(payload)) {
    return null;
  }

  const artifactPaths = isRecord(payload.artifact_paths)
    ? payload.artifact_paths
    : undefined;
  const controlledProvider = isRecord(payload.controlled_provider_fixture)
    ? payload.controlled_provider_fixture
    : {};
  const postSuccessEvidence = isRecord(payload.post_success_evidence)
    ? payload.post_success_evidence
    : {};
  const runtimeBlockers = Array.isArray(payload.runtime_blockers)
    ? payload.runtime_blockers.filter((blocker) => typeof blocker === "string")
    : [];
  const providerRequestId =
    typeof postSuccessEvidence.provider_request_id === "string"
      ? postSuccessEvidence.provider_request_id
      : null;
  const ready =
    payload.object === "personal_first_success_smoke" &&
    payload.ready === true &&
    payload.status === "passed" &&
    controlledProvider.enabled === true &&
    postSuccessEvidence.status === "verified" &&
    providerRequestId?.startsWith("fixture-openai-") === true &&
    runtimeBlockers.length === 0;

  return {
    artifact_paths: artifactPaths,
    billing_ledger_found: postSuccessEvidence.billing_ledger_found === true,
    generation_id:
      typeof postSuccessEvidence.generation_id === "string"
        ? postSuccessEvidence.generation_id
        : null,
    provider_request_id: providerRequestId,
    ready,
    runtime_blockers: runtimeBlockers,
    status: typeof payload.status === "string" ? payload.status : null,
    usage_cost_micro_usd:
      typeof postSuccessEvidence.usage_cost_micro_usd === "number"
        ? postSuccessEvidence.usage_cost_micro_usd
        : null,
  };
}

function summarizeSupportCloseoutHttpSmoke(payload: unknown) {
  if (!isRecord(payload)) {
    return null;
  }

  const assertions = Array.isArray(payload.assertions)
    ? payload.assertions
    : [];
  const cleanup = isRecord(payload.cleanup) ? payload.cleanup : undefined;
  const postReceipt = isRecord(payload.post_receipt)
    ? payload.post_receipt
    : undefined;
  const reconciliationEntry = isRecord(payload.reconciliation_entry)
    ? payload.reconciliation_entry
    : undefined;
  const supportPage = isRecord(payload.support_page)
    ? payload.support_page
    : undefined;
  const artifactPaths = isRecord(payload.artifact_paths)
    ? payload.artifact_paths
    : undefined;
  const ready =
    payload.object === "support_closeout_http_smoke" &&
    payload.status === "passed" &&
    [
      "api_key_risk_authenticated_close_ticket_http_smoke",
      "api_key_risk_support_ticket_final_audit_pack_smoke",
    ].includes(String(payload.commercial_feature_focus ?? "")) &&
    assertions.length >= 4 &&
    assertions.every(
      (assertion) => isRecord(assertion) && assertion.passed === true,
    ) &&
    postReceipt?.applied_status === "recorded" &&
    postReceipt?.close_ticket_allowed === true &&
    reconciliationEntry?.reconciliation_status === "close_ready" &&
    reconciliationEntry?.operator_decision ===
      "attach_receipt_and_close_ticket" &&
    supportPage?.has_closeout_execution_controls === true &&
    supportPage?.has_reconciliation_link === true &&
    cleanup?.api_key_deleted === true &&
    cleanup?.closeout_log_deleted === true &&
    cleanup?.support_action_log_deleted === true &&
    cleanup?.user_deleted === true &&
    typeof artifactPaths?.json === "string" &&
    typeof artifactPaths?.markdown === "string" &&
    typeof artifactPaths?.csv === "string";

  return {
    assertion_count: assertions.length,
    artifact_paths: artifactPaths ?? null,
    base_url: typeof payload.base_url === "string" ? payload.base_url : null,
    cleanup: cleanup ?? null,
    closeout_receipt_id:
      typeof postReceipt?.id === "string" ? postReceipt.id : null,
    object: typeof payload.object === "string" ? payload.object : null,
    post_applied_status:
      typeof postReceipt?.applied_status === "string"
        ? postReceipt.applied_status
        : null,
    ready,
    reconciliation_status:
      typeof reconciliationEntry?.reconciliation_status === "string"
        ? reconciliationEntry.reconciliation_status
        : null,
    status: typeof payload.status === "string" ? payload.status : null,
    support_page: supportPage ?? null,
  };
}

function summarizeSupportCloseoutReconciliationSmoke(payload: unknown) {
  if (!isRecord(payload)) {
    return null;
  }

  const assertions = Array.isArray(payload.assertions)
    ? payload.assertions
    : [];
  const cleanup = isRecord(payload.cleanup) ? payload.cleanup : undefined;
  const reconciliationEntry = isRecord(payload.reconciliation_entry)
    ? payload.reconciliation_entry
    : undefined;
  const artifactPaths = isRecord(payload.artifact_paths)
    ? payload.artifact_paths
    : undefined;
  const ready =
    payload.object === "support_closeout_reconciliation_smoke" &&
    payload.status === "passed" &&
    payload.commercial_feature_focus ===
      "api_key_risk_support_closeout_reconciliation_smoke" &&
    assertions.length >= 4 &&
    assertions.every(
      (assertion) => isRecord(assertion) && assertion.passed === true,
    ) &&
    reconciliationEntry?.reconciliation_status === "close_ready" &&
    reconciliationEntry?.operator_decision ===
      "attach_receipt_and_close_ticket" &&
    cleanup?.api_key_deleted === true &&
    cleanup?.closeout_log_deleted === true &&
    cleanup?.support_action_log_deleted === true &&
    cleanup?.user_deleted === true &&
    typeof artifactPaths?.json === "string" &&
    typeof artifactPaths?.markdown === "string" &&
    typeof artifactPaths?.csv === "string";

  return {
    assertion_count: assertions.length,
    artifact_paths: artifactPaths ?? null,
    cleanup: cleanup ?? null,
    closeout_receipt_id:
      typeof payload.support_closeout_receipt_id === "string"
        ? payload.support_closeout_receipt_id
        : null,
    object: typeof payload.object === "string" ? payload.object : null,
    ready,
    reconciliation_status:
      typeof reconciliationEntry?.reconciliation_status === "string"
        ? reconciliationEntry.reconciliation_status
        : null,
    status: typeof payload.status === "string" ? payload.status : null,
  };
}

function summarizeAutomationWorkOrder(payload: unknown) {
  if (!isRecord(payload)) {
    return null;
  }

  const entrypoints = isRecord(payload.entrypoints)
    ? payload.entrypoints
    : undefined;
  const acceptanceReport = isRecord(payload.acceptance_report)
    ? payload.acceptance_report
    : undefined;
  const workItems = Array.isArray(payload.work_items) ? payload.work_items : [];
  const nextHeartbeatInput = isRecord(payload.next_heartbeat_input)
    ? payload.next_heartbeat_input
    : undefined;
  const object = typeof payload.object === "string" ? payload.object : null;
  const supportWorkOrderApi =
    typeof entrypoints?.support_work_order_api === "string"
      ? entrypoints.support_work_order_api
      : null;
  const nextApi =
    typeof nextHeartbeatInput?.next_api === "string"
      ? nextHeartbeatInput.next_api
      : null;
  const itemCount = workItems.length;
  const ready =
    object === "automation_work_order" &&
    payload.automation_id === "openrouter" &&
    payload.cadence === "FREQ=HOURLY;INTERVAL=1" &&
    payload.work_mode === "full_30_minute_product_slice" &&
    acceptanceReport?.minimum_items === 50 &&
    itemCount >= 50 &&
    typeof supportWorkOrderApi === "string" &&
    typeof nextApi === "string";

  return {
    acceptance_minimum_items: acceptanceReport?.minimum_items ?? null,
    command: rootCommands.automationWorkOrder,
    item_count: itemCount,
    next_api: nextApi,
    object,
    ready,
    support_work_order_api: supportWorkOrderApi,
  };
}

function readOfflineWorkOrderSummary(inputChecks: Array<PreflightCheck>) {
  const check = inputChecks.find(
    (item) => item.name === "automation_work_order_json",
  );
  const parityCheck = inputChecks.find(
    (item) => item.name === "automation_work_order_parity",
  );
  const operatorJsonlCheck = inputChecks.find(
    (item) => item.name === "automation_operator_jsonl",
  );
  const operatorDispatchCheck = inputChecks.find(
    (item) => item.name === "automation_operator_dispatch",
  );
  const operatorDispatchReportCheck = inputChecks.find(
    (item) => item.name === "automation_operator_dispatch_report",
  );
  const runtimeRemediationStatusCheck = inputChecks.find(
    (item) => item.name === "automation_runtime_remediation_status",
  );
  const operatorExecutionStatusOverridesCheck = inputChecks.find(
    (item) => item.name === "automation_operator_execution_status_overrides",
  );
  const operatorExecutionArchiveCheck = inputChecks.find(
    (item) => item.name === "automation_operator_execution_archive",
  );
  const payload = isRecord(check?.details?.payload)
    ? check.details.payload
    : undefined;
  const parityPayload = isRecord(parityCheck?.details?.payload)
    ? parityCheck.details.payload
    : undefined;
  const operatorJsonlPayload = isRecord(operatorJsonlCheck?.details?.payload)
    ? operatorJsonlCheck.details.payload
    : undefined;
  const operatorDispatchPayload = isRecord(
    operatorDispatchCheck?.details?.payload,
  )
    ? operatorDispatchCheck.details.payload
    : undefined;
  const operatorDispatchReportPayload = isRecord(
    operatorDispatchReportCheck?.details?.payload,
  )
    ? operatorDispatchReportCheck.details.payload
    : undefined;
  const runtimeRemediationStatusPayload = isRecord(
    runtimeRemediationStatusCheck?.details?.payload,
  )
    ? runtimeRemediationStatusCheck.details.payload
    : undefined;
  const operatorExecutionStatusOverridesPayload = isRecord(
    operatorExecutionStatusOverridesCheck?.details?.payload,
  )
    ? operatorExecutionStatusOverridesCheck.details.payload
    : undefined;
  const operatorExecutionArchivePayload = isRecord(
    operatorExecutionArchiveCheck?.details?.payload,
  )
    ? operatorExecutionArchiveCheck.details.payload
    : undefined;

  return {
    artifact_path:
      typeof parityPayload?.work_order_artifact_path === "string"
        ? parityPayload.work_order_artifact_path
        : null,
    command: rootCommands.automationWorkOrder,
    csv_artifact_path:
      typeof parityPayload?.work_order_csv_artifact_path === "string"
        ? parityPayload.work_order_csv_artifact_path
        : null,
    item_count:
      typeof payload?.item_count === "number" ? payload.item_count : null,
    markdown_artifact_path:
      typeof parityPayload?.work_order_markdown_artifact_path === "string"
        ? parityPayload.work_order_markdown_artifact_path
        : null,
    next_api: typeof payload?.next_api === "string" ? payload.next_api : null,
    next_input_artifact_path:
      typeof parityPayload?.next_input_artifact_path === "string"
        ? parityPayload.next_input_artifact_path
        : null,
    next_input_markdown_artifact_path:
      typeof parityPayload?.next_input_markdown_artifact_path === "string"
        ? parityPayload.next_input_markdown_artifact_path
        : null,
    next_input_csv_artifact_path:
      typeof parityPayload?.next_input_csv_artifact_path === "string"
        ? parityPayload.next_input_csv_artifact_path
        : null,
    object: typeof payload?.object === "string" ? payload.object : null,
    operator_checklist_artifact_path:
      typeof parityPayload?.operator_checklist_artifact_path === "string"
        ? parityPayload.operator_checklist_artifact_path
        : null,
    operator_checklist_markdown_artifact_path:
      typeof parityPayload?.operator_checklist_markdown_artifact_path ===
      "string"
        ? parityPayload.operator_checklist_markdown_artifact_path
        : null,
    operator_checklist_jsonl_artifact_path:
      typeof parityPayload?.operator_checklist_jsonl_artifact_path === "string"
        ? parityPayload.operator_checklist_jsonl_artifact_path
        : null,
    operator_checklist_jsonl_report_artifact_path:
      typeof operatorJsonlPayload?.report_artifact_path === "string"
        ? operatorJsonlPayload.report_artifact_path
        : null,
    operator_dispatch_artifact_path:
      typeof operatorDispatchPayload?.artifact_path === "string"
        ? operatorDispatchPayload.artifact_path
        : null,
    operator_dispatch_jsonl_artifact_path:
      typeof operatorDispatchPayload?.jsonl_artifact_path === "string"
        ? operatorDispatchPayload.jsonl_artifact_path
        : null,
    operator_dispatch_markdown_artifact_path:
      typeof operatorDispatchPayload?.markdown_artifact_path === "string"
        ? operatorDispatchPayload.markdown_artifact_path
        : null,
    operator_dispatch_report_artifact_path:
      typeof operatorDispatchReportPayload?.artifact_path === "string"
        ? operatorDispatchReportPayload.artifact_path
        : null,
    operator_dispatch_report_csv_artifact_path:
      typeof operatorDispatchReportPayload?.csv_artifact_path === "string"
        ? operatorDispatchReportPayload.csv_artifact_path
        : null,
    operator_dispatch_report_markdown_artifact_path:
      typeof operatorDispatchReportPayload?.markdown_artifact_path === "string"
        ? operatorDispatchReportPayload.markdown_artifact_path
        : null,
    operator_execution_receipt_artifact_path:
      typeof operatorDispatchReportPayload?.execution_receipt_artifact_path ===
      "string"
        ? operatorDispatchReportPayload.execution_receipt_artifact_path
        : null,
    operator_execution_receipt_csv_artifact_path:
      typeof operatorDispatchReportPayload?.execution_receipt_csv_artifact_path ===
      "string"
        ? operatorDispatchReportPayload.execution_receipt_csv_artifact_path
        : null,
    operator_execution_receipt_markdown_artifact_path:
      typeof operatorDispatchReportPayload?.execution_receipt_markdown_artifact_path ===
      "string"
        ? operatorDispatchReportPayload.execution_receipt_markdown_artifact_path
        : null,
    operator_execution_status_overrides_artifact_path:
      typeof operatorExecutionStatusOverridesPayload?.artifact_path === "string"
        ? operatorExecutionStatusOverridesPayload.artifact_path
        : typeof operatorDispatchReportPayload?.execution_status_overrides_artifact_path ===
      "string"
        ? operatorDispatchReportPayload.execution_status_overrides_artifact_path
        : null,
    operator_execution_status_overrides_csv_artifact_path:
      typeof operatorExecutionStatusOverridesPayload?.csv_artifact_path === "string"
        ? operatorExecutionStatusOverridesPayload.csv_artifact_path
        : typeof operatorDispatchReportPayload?.execution_status_overrides_csv_artifact_path ===
      "string"
        ? operatorDispatchReportPayload.execution_status_overrides_csv_artifact_path
        : null,
    operator_execution_status_overrides_markdown_artifact_path:
      typeof operatorExecutionStatusOverridesPayload?.markdown_artifact_path ===
      "string"
        ? operatorExecutionStatusOverridesPayload.markdown_artifact_path
        : typeof operatorDispatchReportPayload?.execution_status_overrides_markdown_artifact_path ===
      "string"
        ? operatorDispatchReportPayload.execution_status_overrides_markdown_artifact_path
        : null,
    operator_execution_status_overrides_report_artifact_path:
      typeof operatorExecutionStatusOverridesPayload?.report_artifact_path ===
      "string"
        ? operatorExecutionStatusOverridesPayload.report_artifact_path
        : null,
    operator_execution_status_overrides_report_csv_artifact_path:
      typeof operatorExecutionStatusOverridesPayload?.report_csv_artifact_path ===
      "string"
        ? operatorExecutionStatusOverridesPayload.report_csv_artifact_path
        : null,
    operator_execution_status_overrides_report_markdown_artifact_path:
      typeof operatorExecutionStatusOverridesPayload?.report_markdown_artifact_path ===
      "string"
        ? operatorExecutionStatusOverridesPayload.report_markdown_artifact_path
        : null,
    operator_execution_status_overrides_brief_artifact_path:
      typeof operatorExecutionStatusOverridesPayload?.brief_artifact_path ===
      "string"
        ? operatorExecutionStatusOverridesPayload.brief_artifact_path
        : typeof operatorDispatchReportPayload?.execution_status_overrides_brief_artifact_path ===
      "string"
        ? operatorDispatchReportPayload.execution_status_overrides_brief_artifact_path
        : null,
    operator_execution_status_overrides_brief_csv_artifact_path:
      typeof operatorExecutionStatusOverridesPayload?.brief_csv_artifact_path ===
      "string"
        ? operatorExecutionStatusOverridesPayload.brief_csv_artifact_path
        : typeof operatorDispatchReportPayload?.execution_status_overrides_brief_csv_artifact_path ===
      "string"
        ? operatorDispatchReportPayload.execution_status_overrides_brief_csv_artifact_path
        : null,
    operator_execution_status_overrides_brief_markdown_artifact_path:
      typeof operatorExecutionStatusOverridesPayload?.brief_markdown_artifact_path ===
      "string"
        ? operatorExecutionStatusOverridesPayload.brief_markdown_artifact_path
        : typeof operatorDispatchReportPayload?.execution_status_overrides_brief_markdown_artifact_path ===
      "string"
        ? operatorDispatchReportPayload.execution_status_overrides_brief_markdown_artifact_path
        : null,
    operator_execution_archive_artifact_path:
      typeof operatorExecutionArchivePayload?.archive_artifact_path === "string"
        ? operatorExecutionArchivePayload.archive_artifact_path
        : null,
    operator_execution_archive_csv_artifact_path:
      typeof operatorExecutionArchivePayload?.csv_artifact_path === "string"
        ? operatorExecutionArchivePayload.csv_artifact_path
        : null,
    operator_execution_archive_markdown_artifact_path:
      typeof operatorExecutionArchivePayload?.markdown_artifact_path === "string"
        ? operatorExecutionArchivePayload.markdown_artifact_path
        : null,
    operator_execution_archive_report_artifact_path:
      typeof operatorExecutionArchivePayload?.report_artifact_path === "string"
        ? operatorExecutionArchivePayload.report_artifact_path
        : null,
    operator_execution_archive_report_csv_artifact_path:
      typeof operatorExecutionArchivePayload?.report_csv_artifact_path === "string"
        ? operatorExecutionArchivePayload.report_csv_artifact_path
        : null,
    operator_execution_archive_report_markdown_artifact_path:
      typeof operatorExecutionArchivePayload?.report_markdown_artifact_path ===
      "string"
        ? operatorExecutionArchivePayload.report_markdown_artifact_path
        : null,
    operator_checklist_csv_artifact_path:
      typeof parityPayload?.operator_checklist_csv_artifact_path === "string"
        ? parityPayload.operator_checklist_csv_artifact_path
        : null,
    parity_check: rootCommands.automationWorkOrderParity,
    parity_ready:
      parityPayload?.ready === true &&
      operatorJsonlPayload?.ready === true &&
      operatorDispatchPayload?.ready === true &&
      operatorDispatchReportPayload?.ready === true &&
      runtimeRemediationStatusPayload?.ready === true &&
      operatorExecutionStatusOverridesPayload?.ready === true &&
      operatorExecutionArchivePayload?.ready === true,
    ready:
      payload?.ready === true &&
      operatorJsonlPayload?.ready === true &&
      operatorDispatchPayload?.ready === true &&
      operatorDispatchReportPayload?.ready === true &&
      runtimeRemediationStatusPayload?.ready === true &&
      operatorExecutionStatusOverridesPayload?.ready === true &&
      operatorExecutionArchivePayload?.ready === true,
    runtime_blockers_artifact_path: runtimeBlockersPath,
    runtime_blockers_csv_artifact_path: runtimeBlockersCsvPath,
    runtime_blockers_markdown_artifact_path: runtimeBlockersMarkdownPath,
    runtime_remediation_plan_artifact_path: runtimeRemediationPlanPath,
    runtime_remediation_plan_csv_artifact_path: runtimeRemediationPlanCsvPath,
    runtime_remediation_plan_markdown_artifact_path:
      runtimeRemediationPlanMarkdownPath,
    runtime_remediation_plan_report_artifact_path:
      runtimeRemediationPlanReportPath,
    runtime_remediation_plan_report_csv_artifact_path:
      runtimeRemediationPlanReportCsvPath,
    runtime_remediation_plan_report_markdown_artifact_path:
      runtimeRemediationPlanReportMarkdownPath,
    runtime_remediation_status_artifact_path:
      typeof runtimeRemediationStatusPayload?.artifact_path === "string"
        ? runtimeRemediationStatusPayload.artifact_path
        : runtimeRemediationStatusPath,
    runtime_remediation_status_csv_artifact_path:
      typeof runtimeRemediationStatusPayload?.csv_artifact_path === "string"
        ? runtimeRemediationStatusPayload.csv_artifact_path
        : runtimeRemediationStatusCsvPath,
    runtime_remediation_status_markdown_artifact_path:
      typeof runtimeRemediationStatusPayload?.markdown_artifact_path ===
      "string"
        ? runtimeRemediationStatusPayload.markdown_artifact_path
        : runtimeRemediationStatusMarkdownPath,
    runtime_remediation_status_report_artifact_path:
      typeof runtimeRemediationStatusPayload?.report_artifact_path === "string"
        ? runtimeRemediationStatusPayload.report_artifact_path
        : runtimeRemediationStatusReportPath,
    runtime_remediation_status_report_csv_artifact_path:
      typeof runtimeRemediationStatusPayload?.report_csv_artifact_path ===
      "string"
        ? runtimeRemediationStatusPayload.report_csv_artifact_path
        : runtimeRemediationStatusReportCsvPath,
    runtime_remediation_status_report_markdown_artifact_path:
      typeof runtimeRemediationStatusPayload?.report_markdown_artifact_path ===
      "string"
        ? runtimeRemediationStatusPayload.report_markdown_artifact_path
        : runtimeRemediationStatusReportMarkdownPath,
    support_work_order_api:
      typeof payload?.support_work_order_api === "string"
        ? payload.support_work_order_api
        : null,
  };
}

function summarizeAutomationOperatorJsonl(payload: unknown) {
  if (!isRecord(payload)) {
    return null;
  }

  const summary = isRecord(payload.summary) ? payload.summary : {};
  const checks = Array.isArray(payload.checks) ? payload.checks : [];
  const failedChecks = checks
    .filter((check) => isRecord(check) && check.status !== "passed")
    .map((check) => (typeof check.name === "string" ? check.name : "unknown"));
  const ready =
    payload.object === "automation_operator_jsonl_report" &&
    payload.automation_id === "openrouter" &&
    payload.status === "passed" &&
    failedChecks.length === 0 &&
    typeof payload.artifact_path === "string" &&
    typeof payload.report_artifact_path === "string" &&
    typeof summary.total_items === "number" &&
    summary.total_items >= 50 &&
    typeof summary.ready_items === "number" &&
    summary.ready_items >= 50 &&
    summary.executable_items === summary.ready_items;

  return {
    artifact_path:
      typeof payload.artifact_path === "string" ? payload.artifact_path : null,
    executable_items:
      typeof summary.executable_items === "number"
        ? summary.executable_items
        : null,
    failed_checks: failedChecks,
    object: typeof payload.object === "string" ? payload.object : null,
    ready,
    ready_items:
      typeof summary.ready_items === "number" ? summary.ready_items : null,
    report_artifact_path:
      typeof payload.report_artifact_path === "string"
        ? payload.report_artifact_path
        : null,
    total_items:
      typeof summary.total_items === "number" ? summary.total_items : null,
  };
}

function summarizeAutomationOperatorDispatch(payload: unknown) {
  if (!isRecord(payload)) {
    return null;
  }

  const summary = isRecord(payload.summary) ? payload.summary : {};
  const artifactPaths = isRecord(payload.artifact_paths)
    ? payload.artifact_paths
    : {};
  const lanes = Array.isArray(payload.lanes) ? payload.lanes : [];
  const ready =
    payload.object === "automation_operator_dispatch_plan" &&
    payload.automation_id === "openrouter" &&
    payload.report_status === "passed" &&
    typeof summary.queued_items === "number" &&
    summary.queued_items >= 50 &&
    typeof summary.ready_items === "number" &&
    summary.queued_items === summary.ready_items &&
    lanes.length >= 5 &&
    typeof artifactPaths.json === "string" &&
    typeof artifactPaths.jsonl === "string" &&
    typeof artifactPaths.markdown === "string";

  return {
    artifact_path:
      typeof artifactPaths.json === "string" ? artifactPaths.json : null,
    jsonl_artifact_path:
      typeof artifactPaths.jsonl === "string" ? artifactPaths.jsonl : null,
    lane_count: lanes.length,
    markdown_artifact_path:
      typeof artifactPaths.markdown === "string"
        ? artifactPaths.markdown
        : null,
    object: typeof payload.object === "string" ? payload.object : null,
    queued_items:
      typeof summary.queued_items === "number" ? summary.queued_items : null,
    ready,
    ready_items:
      typeof summary.ready_items === "number" ? summary.ready_items : null,
  };
}

function summarizeAutomationOperatorDispatchReport(payload: unknown) {
  if (!isRecord(payload)) {
    return null;
  }

  const summary = isRecord(payload.summary) ? payload.summary : {};
  const artifactPaths = isRecord(payload.artifact_paths)
    ? payload.artifact_paths
    : {};
  const laneSummaries = Array.isArray(payload.lane_summaries)
    ? payload.lane_summaries
    : [];
  const verificationMatrix = Array.isArray(payload.verification_matrix)
    ? payload.verification_matrix
    : [];
  const ready =
    payload.object === "automation_operator_dispatch_report" &&
    payload.automation_id === "openrouter" &&
    payload.report_status === "passed" &&
    typeof summary.queued_items === "number" &&
    summary.queued_items >= 50 &&
    typeof summary.lane_count === "number" &&
    summary.lane_count >= 5 &&
    laneSummaries.length === summary.lane_count &&
    verificationMatrix.length >= 3 &&
    typeof artifactPaths.json === "string" &&
    typeof artifactPaths.markdown === "string" &&
    typeof artifactPaths.csv === "string" &&
    typeof artifactPaths.execution_receipt === "string" &&
    typeof artifactPaths.execution_receipt_markdown === "string" &&
    typeof artifactPaths.execution_receipt_csv === "string" &&
    typeof artifactPaths.execution_status_overrides === "string" &&
    typeof artifactPaths.execution_status_overrides_markdown === "string" &&
    typeof artifactPaths.execution_status_overrides_csv === "string" &&
    typeof artifactPaths.execution_status_overrides_brief === "string" &&
    typeof artifactPaths.execution_status_overrides_brief_markdown ===
      "string" &&
    typeof artifactPaths.execution_status_overrides_brief_csv === "string";

  return {
    artifact_path:
      typeof artifactPaths.json === "string" ? artifactPaths.json : null,
    csv_artifact_path:
      typeof artifactPaths.csv === "string" ? artifactPaths.csv : null,
    lane_count:
      typeof summary.lane_count === "number" ? summary.lane_count : null,
    markdown_artifact_path:
      typeof artifactPaths.markdown === "string"
        ? artifactPaths.markdown
        : null,
    execution_receipt_artifact_path:
      typeof artifactPaths.execution_receipt === "string"
        ? artifactPaths.execution_receipt
        : null,
    execution_receipt_csv_artifact_path:
      typeof artifactPaths.execution_receipt_csv === "string"
        ? artifactPaths.execution_receipt_csv
        : null,
    execution_receipt_markdown_artifact_path:
      typeof artifactPaths.execution_receipt_markdown === "string"
        ? artifactPaths.execution_receipt_markdown
        : null,
    execution_status_overrides_artifact_path:
      typeof artifactPaths.execution_status_overrides === "string"
        ? artifactPaths.execution_status_overrides
        : null,
    execution_status_overrides_csv_artifact_path:
      typeof artifactPaths.execution_status_overrides_csv === "string"
        ? artifactPaths.execution_status_overrides_csv
        : null,
    execution_status_overrides_markdown_artifact_path:
      typeof artifactPaths.execution_status_overrides_markdown === "string"
        ? artifactPaths.execution_status_overrides_markdown
        : null,
    execution_status_overrides_brief_artifact_path:
      typeof artifactPaths.execution_status_overrides_brief === "string"
        ? artifactPaths.execution_status_overrides_brief
        : null,
    execution_status_overrides_brief_csv_artifact_path:
      typeof artifactPaths.execution_status_overrides_brief_csv === "string"
        ? artifactPaths.execution_status_overrides_brief_csv
        : null,
    execution_status_overrides_brief_markdown_artifact_path:
      typeof artifactPaths.execution_status_overrides_brief_markdown ===
      "string"
        ? artifactPaths.execution_status_overrides_brief_markdown
        : null,
    object: typeof payload.object === "string" ? payload.object : null,
    queued_items:
      typeof summary.queued_items === "number" ? summary.queued_items : null,
    ready,
    verification_command_count: verificationMatrix.length,
  };
}

function summarizeAutomationOperatorExecutionStatusOverrides(payload: unknown) {
  if (!isRecord(payload)) {
    return null;
  }

  const summary = isRecord(payload.summary) ? payload.summary : {};
  const checks = Array.isArray(payload.checks) ? payload.checks : [];
  const failedChecks = checks
    .filter((check) => isRecord(check) && check.status !== "passed")
    .map((check) => (typeof check.name === "string" ? check.name : "unknown"));
  const ready =
    payload.object === "automation_operator_execution_status_overrides_report" &&
    payload.automation_id === "openrouter" &&
    payload.status === "passed" &&
    failedChecks.length === 0 &&
    typeof payload.artifact_path === "string" &&
    typeof payload.report_artifact_path === "string" &&
    isRecord(payload.artifact_paths) &&
    typeof payload.artifact_paths.csv === "string" &&
    typeof payload.artifact_paths.markdown === "string" &&
    typeof payload.artifact_paths.report_csv === "string" &&
    typeof payload.artifact_paths.report_markdown === "string" &&
    typeof payload.artifact_paths.brief_json === "string" &&
    typeof payload.artifact_paths.brief_csv === "string" &&
    typeof payload.artifact_paths.brief_markdown === "string" &&
    typeof summary.override_items === "number" &&
    summary.override_items >= 50 &&
    typeof summary.pending_items === "number" &&
    typeof summary.completed_items === "number" &&
    typeof summary.blocked_items === "number" &&
    typeof summary.failed_items === "number" &&
    summary.override_items ===
      summary.pending_items +
        summary.completed_items +
        summary.blocked_items +
        summary.failed_items;

  return {
    artifact_path:
      typeof payload.artifact_path === "string" ? payload.artifact_path : null,
    csv_artifact_path:
      isRecord(payload.artifact_paths) &&
      typeof payload.artifact_paths.csv === "string"
        ? payload.artifact_paths.csv
        : null,
    blocked_items:
      typeof summary.blocked_items === "number" ? summary.blocked_items : null,
    completed_items:
      typeof summary.completed_items === "number"
        ? summary.completed_items
        : null,
    failed_checks: failedChecks,
    failed_items:
      typeof summary.failed_items === "number" ? summary.failed_items : null,
    object: typeof payload.object === "string" ? payload.object : null,
    override_items:
      typeof summary.override_items === "number" ? summary.override_items : null,
    pending_items:
      typeof summary.pending_items === "number" ? summary.pending_items : null,
    ready,
    report_artifact_path:
      typeof payload.report_artifact_path === "string"
        ? payload.report_artifact_path
        : null,
    report_csv_artifact_path:
      isRecord(payload.artifact_paths) &&
      typeof payload.artifact_paths.report_csv === "string"
        ? payload.artifact_paths.report_csv
        : null,
    report_markdown_artifact_path:
      isRecord(payload.artifact_paths) &&
      typeof payload.artifact_paths.report_markdown === "string"
        ? payload.artifact_paths.report_markdown
        : null,
    brief_artifact_path:
      isRecord(payload.artifact_paths) &&
      typeof payload.artifact_paths.brief_json === "string"
        ? payload.artifact_paths.brief_json
        : null,
    brief_csv_artifact_path:
      isRecord(payload.artifact_paths) &&
      typeof payload.artifact_paths.brief_csv === "string"
        ? payload.artifact_paths.brief_csv
        : null,
    brief_markdown_artifact_path:
      isRecord(payload.artifact_paths) &&
      typeof payload.artifact_paths.brief_markdown === "string"
        ? payload.artifact_paths.brief_markdown
        : null,
    markdown_artifact_path:
      isRecord(payload.artifact_paths) &&
      typeof payload.artifact_paths.markdown === "string"
        ? payload.artifact_paths.markdown
        : null,
  };
}

function summarizeAutomationRuntimeRemediationStatus(payload: unknown) {
  if (!isRecord(payload)) {
    return null;
  }

  const summary = isRecord(payload.summary) ? payload.summary : {};
  const checks = Array.isArray(payload.checks) ? payload.checks : [];
  const failedChecks = checks
    .filter((check) => isRecord(check) && check.status === "failed")
    .map((check) => String(isRecord(check) ? check.name : "unknown"));
  const artifactPaths = isRecord(payload.artifact_paths)
    ? payload.artifact_paths
    : {};
  const ready =
    payload.object === "automation_runtime_remediation_status_report" &&
    payload.status === "passed" &&
    failedChecks.length === 0 &&
    typeof summary.status_items === "number" &&
    summary.status_items >= 50;

  return {
    artifact_path:
      typeof payload.status_artifact_path === "string"
        ? payload.status_artifact_path
        : typeof artifactPaths.json === "string"
        ? artifactPaths.json
        : null,
    csv_artifact_path:
      typeof artifactPaths.csv === "string" ? artifactPaths.csv : null,
    failed_checks: failedChecks,
    markdown_artifact_path:
      typeof artifactPaths.markdown === "string"
        ? artifactPaths.markdown
        : null,
    object: payload.object,
    pending_items:
      typeof summary.pending_items === "number" ? summary.pending_items : null,
    ready,
    report_artifact_path:
      typeof payload.report_artifact_path === "string"
        ? payload.report_artifact_path
        : null,
    report_csv_artifact_path:
      typeof artifactPaths.report_csv === "string"
        ? artifactPaths.report_csv
        : null,
    report_markdown_artifact_path:
      typeof artifactPaths.report_markdown === "string"
        ? artifactPaths.report_markdown
        : null,
    status_items:
      typeof summary.status_items === "number" ? summary.status_items : null,
  };
}

function summarizeAutomationOperatorExecutionArchive(payload: unknown) {
  if (!isRecord(payload)) {
    return null;
  }

  const summary = isRecord(payload.summary) ? payload.summary : {};
  const artifactPaths = isRecord(payload.artifact_paths)
    ? payload.artifact_paths
    : {};
  const checks = Array.isArray(payload.checks) ? payload.checks : [];
  const failedChecks = checks
    .filter((check) => isRecord(check) && check.status !== "passed")
    .map((check) => (typeof check.name === "string" ? check.name : "unknown"));
  const ready =
    payload.object === "automation_operator_execution_archive_report" &&
    payload.automation_id === "openrouter" &&
    payload.status === "passed" &&
    failedChecks.length === 0 &&
    typeof payload.archive_artifact_path === "string" &&
    typeof payload.report_artifact_path === "string" &&
    typeof artifactPaths.csv === "string" &&
    typeof artifactPaths.markdown === "string" &&
    typeof artifactPaths.report_csv === "string" &&
    typeof artifactPaths.report_markdown === "string" &&
    typeof summary.archived_items === "number" &&
    summary.archived_items >= 50 &&
    typeof summary.completed_items === "number" &&
    summary.completed_items === summary.archived_items &&
    summary.pending_items === 0 &&
    summary.blocked_items === 0 &&
    summary.failed_items === 0;

  return {
    archive_artifact_path:
      typeof payload.archive_artifact_path === "string"
        ? payload.archive_artifact_path
        : null,
    archived_items:
      typeof summary.archived_items === "number"
        ? summary.archived_items
        : null,
    csv_artifact_path:
      typeof artifactPaths.csv === "string" ? artifactPaths.csv : null,
    failed_checks: failedChecks,
    markdown_artifact_path:
      typeof artifactPaths.markdown === "string"
        ? artifactPaths.markdown
        : null,
    object: typeof payload.object === "string" ? payload.object : null,
    ready,
    report_artifact_path:
      typeof payload.report_artifact_path === "string"
        ? payload.report_artifact_path
        : null,
    report_csv_artifact_path:
      typeof artifactPaths.report_csv === "string"
        ? artifactPaths.report_csv
        : null,
    report_markdown_artifact_path:
      typeof artifactPaths.report_markdown === "string"
        ? artifactPaths.report_markdown
        : null,
  };
}

export function automationExecutionArchiveBlockedReason(
  payload: unknown,
): string | null {
  if (!isRecord(payload) || !isRecord(payload.summary)) {
    return null;
  }

  const { summary } = payload;
  const pendingItems =
    typeof summary.pending_items === "number" ? summary.pending_items : 0;
  const blockedItems =
    typeof summary.blocked_items === "number" ? summary.blocked_items : 0;
  const failedItems =
    typeof summary.failed_items === "number" ? summary.failed_items : null;
  const expectedEvidenceGates = new Set([
    "source_brief_ready_to_archive",
    "archive_all_completed",
    "archive_completed_evidence_present",
  ]);
  const unexpectedFailedChecks = Array.isArray(payload.checks)
    ? payload.checks.filter(
        (check) =>
          isRecord(check) &&
          check.status !== "passed" &&
          (typeof check.name !== "string" ||
            !expectedEvidenceGates.has(check.name)),
      )
    : ["missing_checks"];

  if (
    payload.object !== "automation_operator_execution_archive_report" ||
    failedItems !== 0 ||
    pendingItems + blockedItems === 0 ||
    unexpectedFailedChecks.length > 0
  ) {
    return null;
  }

  return `Archive evidence is not complete yet (${pendingItems} pending, ${blockedItems} blocked); record completion evidence or resolve the operator-held items, then rerun the archive check.`;
}

function summarizeAutomationWorkOrderParity(payload: unknown) {
  if (!isRecord(payload)) {
    return null;
  }

  const artifactPaths = isRecord(payload.artifact_paths)
    ? payload.artifact_paths
    : undefined;
  const checks = Array.isArray(payload.checks) ? payload.checks : [];
  const failedChecks = checks
    .filter((check) => isRecord(check) && check.status !== "passed")
    .map((check) => (typeof check.name === "string" ? check.name : "unknown"));
  const ready =
    payload.object === "automation_work_order_parity_report" &&
    payload.automation_id === "openrouter" &&
    payload.status === "passed" &&
    failedChecks.length === 0 &&
    typeof artifactPaths?.work_order === "string" &&
    typeof artifactPaths?.next_input === "string" &&
    typeof artifactPaths?.operator_checklist === "string" &&
    typeof artifactPaths?.operator_checklist_markdown === "string" &&
    typeof artifactPaths?.operator_checklist_jsonl === "string" &&
    typeof artifactPaths?.operator_checklist_csv === "string";

  return {
    failed_checks: failedChecks,
    next_input_artifact_path:
      typeof artifactPaths?.next_input === "string"
        ? artifactPaths.next_input
        : null,
    next_input_markdown_artifact_path:
      typeof artifactPaths?.next_input_markdown === "string"
        ? artifactPaths.next_input_markdown
        : null,
    next_input_csv_artifact_path:
      typeof artifactPaths?.next_input_csv === "string"
        ? artifactPaths.next_input_csv
        : null,
    object: typeof payload.object === "string" ? payload.object : null,
    operator_checklist_artifact_path:
      typeof artifactPaths?.operator_checklist === "string"
        ? artifactPaths.operator_checklist
        : null,
    operator_checklist_markdown_artifact_path:
      typeof artifactPaths?.operator_checklist_markdown === "string"
        ? artifactPaths.operator_checklist_markdown
        : null,
    operator_checklist_jsonl_artifact_path:
      typeof artifactPaths?.operator_checklist_jsonl === "string"
        ? artifactPaths.operator_checklist_jsonl
        : null,
    operator_checklist_csv_artifact_path:
      typeof artifactPaths?.operator_checklist_csv === "string"
        ? artifactPaths.operator_checklist_csv
        : null,
    ready,
    work_order_artifact_path:
      typeof artifactPaths?.work_order === "string"
        ? artifactPaths.work_order
        : null,
    work_order_csv_artifact_path:
      typeof artifactPaths?.csv === "string" ? artifactPaths.csv : null,
    work_order_markdown_artifact_path:
      typeof artifactPaths?.markdown === "string"
        ? artifactPaths.markdown
        : null,
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function buildRuntimeBlockersArtifact(
  inputChecks: Array<PreflightCheck>,
  offlineWorkOrder: PreflightResult["offline_work_order"],
  nextCommands: Array<string>,
): RuntimeBlockerArtifact {
  const blockerRecords = inputChecks
    .filter(
      (check) =>
        check.status === "blocked" ||
        check.status === "failed" ||
        check.status === "warning",
    )
    .map((check, index): RuntimeBlockerRecord => {
      const status =
        check.status === "failed"
          ? "failed"
          : check.status === "blocked"
            ? "blocked"
            : "warning";

      return {
        action: runtimeBlockerAction(check),
        blocker_type: runtimeBlockerType(check.name),
        check_name: check.name,
        evidence: check.details ?? {},
        object: "automation_runtime_blocker_record",
        rank: index + 1,
        severity: status === "failed" ? "critical" : "warning",
        status,
        verification_command: runtimeBlockerVerificationCommand(check.name),
      };
    });
  const failedCount = blockerRecords.filter(
    (record) => record.status === "failed",
  ).length;
  const blockedCount = blockerRecords.filter(
    (record) => record.status === "blocked",
  ).length;
  const warningCount = blockerRecords.filter(
    (record) => record.status === "warning",
  ).length;
  const readyArtifacts = [
    {
      artifact_path: offlineWorkOrder.artifact_path,
      command: rootCommands.automationWorkOrder,
      name: "offline_work_order",
    },
    {
      artifact_path: offlineWorkOrder.operator_dispatch_report_artifact_path,
      command: rootCommands.automationOperatorDispatchReport,
      name: "operator_dispatch_report",
    },
    {
      artifact_path: offlineWorkOrder.operator_execution_archive_report_artifact_path,
      command: rootCommands.automationOperatorExecutionArchive,
      name: "operator_execution_archive_report",
    },
    {
      artifact_path: offlineWorkOrder.runtime_remediation_plan_report_artifact_path,
      command: rootCommands.automationRuntimeRemediationPlan,
      name: "runtime_remediation_plan_report",
    },
    {
      artifact_path:
        offlineWorkOrder.runtime_remediation_status_report_artifact_path,
      command: rootCommands.automationRuntimeRemediationStatus,
      name: "runtime_remediation_status_report",
    },
  ];

  return {
    artifact_paths: {
      csv: runtimeBlockersCsvPath,
      json: runtimeBlockersPath,
      markdown: runtimeBlockersMarkdownPath,
    },
    automation_id: "openrouter",
    base_url: baseUrl,
    blocker_records: blockerRecords,
    checked_at: new Date().toISOString(),
    next_heartbeat_input: {
      blocked_work_items: blockerRecords.map((record) => ({
        action: record.action,
        check_name: record.check_name,
        verification_command: record.verification_command,
      })),
      ready_work_items: readyArtifacts,
      recommended_next_feature:
        failedCount > 0 || blockedCount > 0
          ? "Resolve runtime blockers before hosted release validation; continue offline commercial automation artifacts when environment is unavailable."
          : "Continue the next ready commercial automation work item and keep runtime blockers under warning-only state.",
      verification_commands: [
        rootCommands.automationContract,
        rootCommands.automationWorkOrderParity,
        rootCommands.automationOperatorJsonl,
        rootCommands.automationOperatorDispatch,
        rootCommands.automationOperatorDispatchReport,
        rootCommands.automationRuntimeRemediationPlan,
        rootCommands.automationRuntimeRemediationStatus,
        rootCommands.automationRuntimeRemediationStatusUpdate,
        rootCommands.automationOperatorExecutionStatusOverrides,
        rootCommands.automationOperatorExecutionArchive,
        ...nextCommands.filter(
          (command) =>
            command === rootCommands.devServer ||
            command.includes("SMOKE_BASE_URL") ||
            command.includes("automation:preflight"),
        ),
      ],
    },
    object: "automation_runtime_blockers",
    summary: {
      blocker_count: blockerRecords.length,
      blocked_count: blockedCount,
      critical_count: failedCount,
      failed_count: failedCount,
      offline_work_order_ready: offlineWorkOrder.ready,
      warning_count: warningCount,
    },
  };
}

function runtimeBlockerType(
  name: string,
): RuntimeBlockerRecord["blocker_type"] {
  if (name.startsWith("command:") || name === "rolldown_package_present") {
    return "environment";
  }

  if (
    name.startsWith("automation_operator") ||
    name.startsWith("automation_work_order") ||
    name.startsWith("automation_runtime_remediation")
  ) {
    return "automation";
  }

  if (name.includes("database")) {
    return "database";
  }

  if (name.includes("http")) {
    return "http";
  }

  if (name.includes("smoke")) {
    return "smoke";
  }

  if (name.includes("vite") || name.includes("rolldown")) {
    return "vite";
  }

  return "environment";
}

function runtimeBlockerAction(check: PreflightCheck) {
  const details = check.details ?? {};

  switch (check.name) {
    case "http_support_page":
      return `Start or fix the app server for ${baseUrl}/support, then rerun automation runtime preflight.`;
    case "database_url":
      return "Set DATABASE_URL from a reachable local or hosted Postgres instance before authenticated smoke checks.";
    case "database_ping":
      return "Verify DATABASE_URL credentials, network reachability, and migrations, then rerun the database ping.";
    case "automation_smoke_json":
      return "Run the automation heartbeat smoke with JSON output and inspect the payload/stderr captured in this blocker.";
    case "support_closeout_reconciliation_smoke":
      return "Apply local SQL migrations, verify DATABASE_URL, then rerun the authenticated support closeout reconciliation smoke.";
    case "support_closeout_http_smoke":
      return "Start the local app server, apply support closeout migrations, verify DATABASE_URL and SMOKE_BASE_URL, then rerun the authenticated support closeout HTTP smoke.";
    case "support_closeout_browser_smoke":
      return "Start the local app server or provide SMOKE_BASE_URL, verify DATABASE_URL, then rerun the Support closeout browser smoke for replay handoff submit/result/history proof.";
    case "personal_first_success_smoke":
      return "Start the local app server, verify DATABASE_URL and provider runtime credentials, then rerun the personal first-success smoke for Dashboard key acquisition and Chat proof.";
    case "personal_first_success_controlled_provider_smoke":
      return "Run the controlled provider fixture, verify generation metadata, activity, billing ledger, API key status, and Playground evidence are all written from server facts.";
    case "automation_work_order_json":
      return "Inspect the generated work-order payload for missing operator or environment readiness evidence, complete that evidence, then rerun the work-order builder.";
    case "automation_operator_execution_archive":
      return "Record completion evidence for pending operator items or resolve explicitly blocked items, then rerun the execution archive check.";
    case "chat_support_evidence_smoke":
      return "Start the local app server, verify DATABASE_URL and Better Auth session support, then rerun the Chat support evidence smoke for server-side first-success/failure receipts.";
    case "chat_rooms_sync_smoke":
      return "Start the local app server, apply 0049_chat_rooms.sql, verify DATABASE_URL and Better Auth session support, then rerun the Chat rooms sync smoke for account-persisted conversations.";
    case "chat_room_controls_contract":
      return "Restore Chat room rename/delete selectors, localized control copy, /api/chat/rooms DELETE wiring, and rerun the Chat room controls contract.";
    case "chat_session_zdr_contract":
      return "Restore the controlled Chat session ZDR switch, request-only provider privacy flags, localized copy, and rerun the Chat session ZDR contract.";
    case "chat_first_request_layout_contract":
      return "Restore Chat first-request launch selectors, platform-key create path, composer request strip, localized copy, and rerun the Chat first-request layout contract.";
    case "chat_first_success_quality_contract":
      return "Restore Chat session readiness, visible first-request steps, platform-key guidance, readable message bubbles, localized copy, and rerun the Chat first-success quality contract.";
    case "chat_first_response_proof_contract":
      return "Restore Chat first-response proof diagnostics, provider runtime blocker fields, support evidence receipt fields, localized copy, and rerun the Chat first-response proof contract.";
    case "chat_retry_closeout_contract":
      return "Restore Chat retry-first-request controls, same-room retry context, no-duplicate user prompt behavior, retry support evidence fields, localized copy, and rerun the Chat retry closeout contract.";
    case "chat_streaming_response_contract":
      return "Restore Chat stream:true request body, SSE incremental message updates, streaming lifecycle phase, streaming support evidence fields, localized copy, and rerun the Chat streaming response contract.";
    case "chat_usage_ledger_result_contract":
      return "Restore Chat usage ledger result card, usage token summary, Activity/Billing/Support links, redacted copy packet, localized copy, and rerun the Chat usage ledger result contract.";
    case "dashboard_api_key_chat_handoff_contract":
      return "Restore Dashboard post-create Chat handoff confirmation, server-session authentication without a browser API-key secret, Chat handoff readiness details, localized copy, and rerun the Dashboard API key Chat handoff contract.";
    case "dashboard_provider_runtime_browser_smoke":
      return "Start the local app server, verify DATABASE_URL and Better Auth session support, then rerun the Dashboard provider runtime browser smoke for /dashboard#providers and provider preflight proof.";
    case "chat_failure_recovery_contract":
      return "Restore Chat failure diagnostics, provider preflight refresh, support receipt evidence, localized recovery copy, and rerun the Chat failure recovery contract.";
    case "vite_dev_probe":
      return Boolean(details.native_binding_failure)
        ? "Refresh local node_modules optional native bindings for Vite/Rolldown, then rerun the Vite dev probe."
        : "Start or repair the Vite dev server on port 3000, then rerun preflight.";
    case "local_env_defaults":
      return "Populate local .env.local or .env with DATABASE_URL and any required smoke settings.";
    case "rolldown_package_present":
      return "Install dependencies so Vite/Rolldown optional packages are present before local runtime checks.";
    default:
      if (check.name.startsWith("command:")) {
        return `Install or repair ${check.name.replace("command:", "")}, then rerun automation preflight.`;
      }

      return `Resolve ${check.name} using the evidence payload, then rerun automation preflight.`;
  }
}

function runtimeBlockerVerificationCommand(name: string) {
  if (name.startsWith("command:")) {
    return `${name.replace("command:", "")} --version`;
  }

  switch (name) {
    case "http_support_page":
      return `curl -I ${baseUrl}/support`;
    case "database_url":
    case "database_ping":
      return `DATABASE_URL="$DATABASE_URL" ./node_modules/.bin/tsx scripts/check-automation-runtime-preflight.ts`;
    case "automation_smoke_json":
      return rootCommands.automationSmoke;
    case "support_closeout_reconciliation_smoke":
      return rootCommands.supportCloseoutReconciliationSmoke;
    case "support_closeout_http_smoke":
      return rootCommands.supportCloseoutHttpSmoke;
    case "support_closeout_browser_smoke":
      return rootCommands.supportCloseoutBrowserSmoke;
    case "personal_first_success_smoke":
      return rootCommands.personalFirstSuccessSmoke;
    case "personal_first_success_controlled_provider_smoke":
      return rootCommands.personalFirstSuccessControlledProviderSmoke;
    case "chat_support_evidence_smoke":
      return rootCommands.chatSupportEvidenceSmoke;
    case "chat_rooms_sync_smoke":
      return rootCommands.chatRoomsSyncSmoke;
    case "chat_room_controls_contract":
      return rootCommands.chatRoomControlsContract;
    case "chat_session_zdr_contract":
      return rootCommands.chatSessionZdrContract;
    case "chat_first_request_layout_contract":
      return rootCommands.chatFirstRequestLayoutContract;
    case "chat_first_success_quality_contract":
      return rootCommands.chatFirstSuccessQualityContract;
    case "chat_first_response_proof_contract":
      return rootCommands.chatFirstResponseProofContract;
    case "chat_retry_closeout_contract":
      return rootCommands.chatRetryCloseoutContract;
    case "chat_request_lifecycle_contract":
      return rootCommands.chatRequestLifecycleContract;
    case "chat_streaming_response_contract":
      return rootCommands.chatStreamingResponseContract;
    case "chat_usage_ledger_result_contract":
      return rootCommands.chatUsageLedgerResultContract;
    case "dashboard_api_key_chat_handoff_contract":
      return rootCommands.dashboardApiKeyChatHandoffContract;
    case "dashboard_provider_runtime_settings_contract":
      return rootCommands.dashboardProviderRuntimeSettingsContract;
    case "dashboard_settings_preferences_contract":
      return rootCommands.dashboardSettingsPreferencesContract;
    case "dashboard_provider_runtime_browser_smoke":
      return rootCommands.dashboardProviderRuntimeBrowserSmoke;
    case "chat_failure_recovery_contract":
      return rootCommands.chatFailureRecoveryContract;
    case "workspace_budgets_contract":
      return rootCommands.workspaceBudgetsContract;
    case "workspace_control_plane_contract":
      return rootCommands.workspaceControlPlaneContract;
    case "vite_dev_probe":
      return rootCommands.devServer;
    case "automation_work_order_json":
      return rootCommands.automationWorkOrder;
    case "automation_work_order_parity":
      return rootCommands.automationWorkOrderParity;
    case "automation_operator_jsonl":
      return rootCommands.automationOperatorJsonl;
    case "automation_operator_dispatch":
      return rootCommands.automationOperatorDispatch;
    case "automation_operator_dispatch_report":
      return rootCommands.automationOperatorDispatchReport;
    case "automation_runtime_remediation_status":
      return rootCommands.automationRuntimeRemediationStatus;
    case "automation_operator_execution_status_overrides":
      return rootCommands.automationOperatorExecutionStatusOverrides;
    case "automation_operator_execution_archive":
      return rootCommands.automationOperatorExecutionArchive;
    default:
      return rootCommands.automationContract;
  }
}

function writeRuntimeBlockerArtifacts(artifact: RuntimeBlockerArtifact) {
  writeJsonArtifact(runtimeBlockersPath, artifact);
  writeTextArtifact(
    runtimeBlockersMarkdownPath,
    serializeRuntimeBlockersMarkdown(artifact),
  );
  writeTextArtifact(runtimeBlockersCsvPath, serializeRuntimeBlockersCsv(artifact));
}

function writeJsonArtifact(path: string, value: unknown) {
  writeTextArtifact(path, `${JSON.stringify(value, null, 2)}\n`);
}

function writeTextArtifact(path: string, value: string) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, value);
}

function serializeRuntimeBlockersMarkdown(artifact: RuntimeBlockerArtifact) {
  const lines = [
    "# OpenRouter Runtime Blockers",
    "",
    `- Object: \`${artifact.object}\``,
    `- Automation: \`${artifact.automation_id}\``,
    `- Base URL: \`${artifact.base_url}\``,
    `- Checked at: \`${artifact.checked_at}\``,
    `- Blockers: ${artifact.summary.blocker_count}`,
    `- Blocked: ${artifact.summary.blocked_count}`,
    `- Critical: ${artifact.summary.critical_count}`,
    `- Warnings: ${artifact.summary.warning_count}`,
    `- Offline work order ready: ${artifact.summary.offline_work_order_ready}`,
    "",
    "| Rank | Check | Status | Type | Severity | Action | Verification |",
    "| ---: | --- | --- | --- | --- | --- | --- |",
  ];

  for (const record of artifact.blocker_records) {
    lines.push(
      `| ${record.rank} | \`${record.check_name}\` | ${record.status} | ${record.blocker_type} | ${record.severity} | ${record.action.replaceAll("|", "\\|")} | \`${record.verification_command.replaceAll("|", "\\|")}\` |`,
    );
  }

  lines.push(
    "",
    "## Next Heartbeat",
    "",
    artifact.next_heartbeat_input.recommended_next_feature,
    "",
    "## Ready Artifacts",
    "",
  );

  for (const item of artifact.next_heartbeat_input.ready_work_items) {
    lines.push(
      `- ${item.name}: ${item.artifact_path ?? "missing"} (${item.command})`,
    );
  }

  return `${lines.join("\n")}\n`;
}

function serializeRuntimeBlockersCsv(artifact: RuntimeBlockerArtifact) {
  const rows = [
    [
      "rank",
      "check_name",
      "status",
      "blocker_type",
      "severity",
      "action",
      "verification_command",
    ],
    ...artifact.blocker_records.map((record) => [
      String(record.rank),
      record.check_name,
      record.status,
      record.blocker_type,
      record.severity,
      record.action,
      record.verification_command,
    ]),
  ];

  return `${rows.map((row) => row.map(csvCell).join(",")).join("\n")}\n`;
}

function csvCell(value: string) {
  return `"${value.replaceAll('"', '""')}"`;
}

function buildNextCommands(inputChecks: Array<PreflightCheck>) {
  const commands = [rootCommands.automationContract];
  const hasDevServer = inputChecks.some(
    (check) => check.name === "http_support_page" && check.status === "passed",
  );
  const viteProbe = inputChecks.find(
    (check) => check.name === "vite_dev_probe",
  );
  const nativeBindingFailure = Boolean(
    viteProbe?.details?.native_binding_failure,
  );

  if (!hasDevServer && !nativeBindingFailure) {
    commands.push(rootCommands.devServer);
  }

  if (nativeBindingFailure) {
    commands.push(
      "refresh local node_modules optional native bindings, then rerun automation:preflight",
    );
  }

  commands.push(rootCommands.automationManifest);
  commands.push(rootCommands.automationWorkOrder);
  commands.push(rootCommands.automationWorkOrderParity);
  commands.push(rootCommands.automationOperatorJsonl);
  commands.push(rootCommands.automationOperatorDispatch);
  commands.push(rootCommands.automationOperatorDispatchReport);
  commands.push(rootCommands.automationRuntimeRemediationPlan);
  commands.push(rootCommands.automationRuntimeRemediationStatus);
  commands.push(rootCommands.automationRuntimeRemediationStatusUpdate);
  commands.push(rootCommands.automationOperatorExecutionStatusOverrides);
  commands.push(rootCommands.automationOperatorExecutionStatusOverridesUpdate);
  commands.push(rootCommands.automationOperatorExecutionArchive);
  commands.push(rootCommands.automationSmoke);
  commands.push(rootCommands.supportCloseoutReconciliationSmoke);
  commands.push(rootCommands.supportCloseoutHttpSmoke);
  commands.push(rootCommands.supportCloseoutBrowserSmoke);
  commands.push(rootCommands.hostedSmoke);

  return commands;
}

function normalizeChecksForHostedRuntime(
  inputChecks: Array<PreflightCheck>,
): Array<PreflightCheck> {
  if (!isHostedBaseUrl) {
    return inputChecks;
  }

  const hostedSmokePassed = inputChecks.some(
    (check) => check.name === "automation_smoke_json" && check.status === "passed",
  );
  if (!hostedSmokePassed) {
    return inputChecks;
  }

  const localOnlyChecks = new Set([
    "database_ping",
    "database_url",
    "vite_dev_probe",
  ]);

  return inputChecks.map((check) => {
    if (check.name === "http_support_page") {
      return {
        ...check,
        details: {
          ...check.details,
          runtime_mode: "hosted",
        },
      };
    }

    if (check.status !== "failed" || !localOnlyChecks.has(check.name)) {
      return check;
    }

    return {
      ...check,
      details: {
        ...check.details,
        hosted_base_url: baseUrl,
        hosted_smoke: "passed",
        hint: `${check.name} is local-only when SMOKE_BASE_URL points at a hosted deployment.`,
        runtime_mode: "hosted",
      },
      status: "warning",
    };
  });
}

export function summarizeStatus(inputChecks: Array<PreflightCheck>) {
  if (inputChecks.some((check) => check.status === "failed")) {
    return "failed";
  }

  if (inputChecks.some((check) => check.status === "blocked")) {
    return "blocked";
  }

  if (inputChecks.some((check) => check.status === "warning")) {
    return "warning";
  }

  return "passed";
}

function parseJsonOutput(output: string): unknown | null {
  const trimmed = output.trim();

  if (!trimmed) {
    return null;
  }

  try {
    return JSON.parse(trimmed) as unknown;
  } catch {
    return null;
  }
}

function readJsonFile(path: string): unknown | null {
  if (!existsSync(path)) {
    return null;
  }

  try {
    return JSON.parse(readFileSync(path, "utf8")) as unknown;
  } catch {
    return null;
  }
}

function formatError(error: unknown): FormattedError {
  if (!(error instanceof Error)) {
    return { message: String(error) } satisfies FormattedError;
  }

  const cause = error.cause;
  const nestedErrors: Array<FormattedError> | undefined =
    "errors" in error && Array.isArray(error.errors)
      ? error.errors.map((nested) => formatError(nested))
      : undefined;
  const message = error.message || String(error);

  const formatted: FormattedError = {
    constructor: error.constructor.name,
    message,
    name: error.name,
  };

  if (cause instanceof Error) {
    formatted.cause = cause.message;
  }

  if (
    cause instanceof Error &&
    "code" in cause &&
    typeof cause.code === "string"
  ) {
    formatted.code = cause.code;
  } else if ("code" in error && typeof error.code === "string") {
    formatted.code = error.code;
  }

  if (nestedErrors) {
    formatted.errors = nestedErrors;
  }

  if (error.stack) {
    formatted.stack = trimLarge(error.stack);
  }

  return formatted;
}

function trimLarge(value: string) {
  const trimmed = value.trim();

  if (trimmed.length <= 2_000) {
    return trimmed;
  }

  return `${trimmed.slice(0, 2_000)}...`;
}
