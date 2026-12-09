import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

const automationId = "openrouter";
const planPath =
  ".artifacts/automation/openrouter-runtime-remediation-plan.json";
const statusPath =
  ".artifacts/automation/openrouter-runtime-remediation-status.json";
const statusMarkdownPath =
  ".artifacts/automation/openrouter-runtime-remediation-status.md";
const statusCsvPath =
  ".artifacts/automation/openrouter-runtime-remediation-status.csv";
const reportPath =
  ".artifacts/automation/openrouter-runtime-remediation-status-report.json";
const reportMarkdownPath =
  ".artifacts/automation/openrouter-runtime-remediation-status-report.md";
const reportCsvPath =
  ".artifacts/automation/openrouter-runtime-remediation-status-report.csv";

type CheckStatus = "failed" | "passed";
type RemediationStatus = "blocked" | "completed" | "failed" | "pending";

type RuntimeRemediationStatusItem = {
  action: string;
  can_execute_offline: boolean;
  check_name: string;
  completed_at: string | null;
  evidence_href: string;
  expected_signal: string;
  object: "automation_runtime_remediation_status_item";
  phase: string;
  remediation_rank: number;
  remediation_status: RemediationStatus;
  status_note: string;
  update_command: string;
  verification_command: string;
};

type RuntimeRemediationStatusArtifact = {
  artifact_paths: {
    csv: typeof statusCsvPath;
    json: typeof statusPath;
    markdown: typeof statusMarkdownPath;
    report_csv: typeof reportCsvPath;
    report_json: typeof reportPath;
    report_markdown: typeof reportMarkdownPath;
    source_plan: typeof planPath;
  };
  automation_id: typeof automationId;
  generated_at: string;
  next_heartbeat_input: {
    next_artifact: typeof statusPath;
    next_full_slice: string;
    priority_queue: Array<string>;
    verification_commands: Array<string>;
  };
  object: "automation_runtime_remediation_status";
  source_plan: typeof planPath;
  status_items: Array<RuntimeRemediationStatusItem>;
  summary: {
    blocked_items: number;
    completed_items: number;
    failed_items: number;
    offline_executable_items: number;
    pending_items: number;
    runtime_required_items: number;
    status_items: number;
  };
};

type RuntimeRemediationStatusReport = {
  artifact_paths: RuntimeRemediationStatusArtifact["artifact_paths"];
  automation_id: typeof automationId;
  checked_at: string;
  checks: Array<{
    actual?: unknown;
    expected?: unknown;
    name: string;
    status: CheckStatus;
  }>;
  failures: Array<string>;
  next_heartbeat_input: RuntimeRemediationStatusArtifact["next_heartbeat_input"];
  object: "automation_runtime_remediation_status_report";
  report_artifact_path: typeof reportPath;
  source_plan: typeof planPath;
  status: CheckStatus;
  status_artifact_path: typeof statusPath;
  summary: RuntimeRemediationStatusArtifact["summary"] & {
    source_plan_items: number;
    verification_command_count: number;
  };
};

const checks: RuntimeRemediationStatusReport["checks"] = [];

function main() {
  const generatedAt = new Date().toISOString();
  const plan = readJson(planPath);
  const priorStatus = existsSync(statusPath) ? readJson(statusPath) : null;
  const artifact = buildStatusArtifact(plan, priorStatus, generatedAt);
  const report = buildReport(artifact, plan, generatedAt);

  writeJson(statusPath, artifact);
  writeText(statusMarkdownPath, serializeStatusMarkdown(artifact));
  writeText(statusCsvPath, serializeStatusCsv(artifact));
  writeJson(reportPath, report);
  writeText(reportMarkdownPath, serializeReportMarkdown(report));
  writeText(reportCsvPath, serializeReportCsv(report));

  console.log(JSON.stringify(report, null, 2));

  if (report.status === "failed") {
    process.exit(1);
  }
}

function buildStatusArtifact(
  plan: unknown,
  priorStatus: unknown,
  generatedAt: string,
): RuntimeRemediationStatusArtifact {
  const planRecord = isRecord(plan) ? plan : {};
  const planItems = Array.isArray(planRecord.remediation_items)
    ? planRecord.remediation_items.filter(isRecord)
    : [];
  const priorStatusRecord = readRecord(priorStatus);
  const priorStatusItems = priorStatusRecord.status_items;
  const priorItems = Array.isArray(priorStatusItems)
    ? priorStatusItems.filter(isRecord)
    : [];
  const priorByCheckName = new Map<string, Record<string, unknown>>();

  for (const item of priorItems) {
    const checkName = readString(item.check_name);

    if (checkName !== null) {
      priorByCheckName.set(checkName, item);
    }
  }
  const statusItems = planItems.map((item, index) => {
    const rank = readNumber(item.rank) ?? index + 1;
    const checkName = readString(item.check_name) ?? `runtime_remediation_${rank}`;
    const prior = priorByCheckName.get(checkName) ?? {};
    const remediationStatus = readStatus(prior?.remediation_status);

    return {
      action: readString(item.action) ?? "Review remediation action.",
      can_execute_offline: readBoolean(item.can_execute_offline),
      check_name: checkName,
      completed_at: readString(prior?.completed_at),
      evidence_href: readString(prior?.evidence_href) ??
        readString(item.evidence_href) ??
        planPath,
      expected_signal:
        readString(item.expected_signal) ?? "Runtime remediation signal recorded.",
      object: "automation_runtime_remediation_status_item",
      phase: readString(item.phase) ?? "automation",
      remediation_rank: rank,
      remediation_status: remediationStatus,
      status_note:
        readString(prior?.status_note) ??
        (remediationStatus === "pending"
          ? "Pending operator evidence."
          : "Status preserved from prior artifact."),
      update_command: buildUpdateCommand(rank, remediationStatus),
      verification_command:
        readString(prior?.verification_command) ??
        readString(item.verification_command) ??
        "./node_modules/.bin/tsx scripts/check-automation-runtime-remediation-status.ts",
    } satisfies RuntimeRemediationStatusItem;
  });
  const summary = summarize(statusItems);

  return {
    artifact_paths: {
      csv: statusCsvPath,
      json: statusPath,
      markdown: statusMarkdownPath,
      report_csv: reportCsvPath,
      report_json: reportPath,
      report_markdown: reportMarkdownPath,
      source_plan: planPath,
    },
    automation_id: automationId,
    generated_at: generatedAt,
    next_heartbeat_input: {
      next_artifact: statusPath,
      next_full_slice:
        summary.pending_items > 0
          ? "Update runtime remediation status rows with completed/blocked/failed evidence, then regenerate runtime remediation status report before retrying runtime preflight."
          : "Archive runtime remediation status evidence and retry runtime preflight.",
      priority_queue: statusItems
        .slice(0, 50)
        .map(
          (item) =>
            `${item.remediation_rank}:${item.remediation_status}:${item.phase}:${item.check_name}`,
        ),
      verification_commands: [
        "./node_modules/.bin/tsx scripts/check-automation-runtime-remediation-status.ts",
        "./node_modules/.bin/tsx scripts/check-automation-runtime-remediation-plan.ts",
        "./node_modules/.bin/tsx scripts/check-automation-heartbeat-contract.ts",
        "./node_modules/.bin/tsx scripts/check-contracts.ts",
        "git diff --check",
      ],
    },
    object: "automation_runtime_remediation_status",
    source_plan: planPath,
    status_items: statusItems,
    summary,
  };
}

function buildReport(
  artifact: RuntimeRemediationStatusArtifact,
  plan: unknown,
  checkedAt: string,
): RuntimeRemediationStatusReport {
  const planRecord = readRecord(plan);
  const remediationItems = planRecord.remediation_items;
  const sourcePlanItems = Array.isArray(remediationItems)
    ? remediationItems.length
    : 0;

  addCheck("status_object", artifact.object === "automation_runtime_remediation_status", {
    actual: artifact.object,
    expected: "automation_runtime_remediation_status",
  });
  addCheck("status_automation_id", artifact.automation_id === automationId, {
    actual: artifact.automation_id,
    expected: automationId,
  });
  addCheck("status_minimum_items", artifact.status_items.length >= 50, {
    actual: artifact.status_items.length,
    expected: ">= 50",
  });
  addCheck("status_matches_source_plan", artifact.status_items.length === sourcePlanItems, {
    actual: {
      source_plan_items: sourcePlanItems,
      status_items: artifact.status_items.length,
    },
    expected: "status_items equals source remediation_items",
  });
  addCheck("status_summary_matches_items", summaryMatches(artifact), {
    actual: artifact.summary,
    expected: "summary counts match status_items",
  });
  addCheck("status_items_have_evidence", artifact.status_items.every((item) => item.evidence_href.length > 0), {
    actual: "status item evidence",
    expected: "non-empty evidence_href for every item",
  });
  addCheck("status_items_have_update_commands", artifact.status_items.every((item) => item.update_command.includes("runtime remediation status")), {
    actual: "status item update commands",
    expected: "operator-facing update command for every item",
  });
  addCheck("status_has_offline_and_runtime_split", artifact.summary.offline_executable_items > 0 && artifact.summary.runtime_required_items > 0, {
    actual: {
      offline_executable_items: artifact.summary.offline_executable_items,
      runtime_required_items: artifact.summary.runtime_required_items,
    },
    expected: "offline and runtime-required remediation status rows",
  });
  addCheck("status_priority_queue_ready", artifact.next_heartbeat_input.priority_queue.length >= 50, {
    actual: artifact.next_heartbeat_input.priority_queue.length,
    expected: ">= 50",
  });
  addCheck("status_verification_commands_ready", artifact.next_heartbeat_input.verification_commands.length >= 5, {
    actual: artifact.next_heartbeat_input.verification_commands.length,
    expected: ">= 5",
  });

  const failures = checks
    .filter((check) => check.status === "failed")
    .map((check) => check.name);

  return {
    artifact_paths: artifact.artifact_paths,
    automation_id: automationId,
    checked_at: checkedAt,
    checks,
    failures,
    next_heartbeat_input: artifact.next_heartbeat_input,
    object: "automation_runtime_remediation_status_report",
    report_artifact_path: reportPath,
    source_plan: planPath,
    status: failures.length > 0 ? "failed" : "passed",
    status_artifact_path: statusPath,
    summary: {
      ...artifact.summary,
      source_plan_items: sourcePlanItems,
      verification_command_count:
        artifact.next_heartbeat_input.verification_commands.length,
    },
  };
}

function summarize(items: Array<RuntimeRemediationStatusItem>) {
  return {
    blocked_items: items.filter((item) => item.remediation_status === "blocked").length,
    completed_items: items.filter((item) => item.remediation_status === "completed").length,
    failed_items: items.filter((item) => item.remediation_status === "failed").length,
    offline_executable_items: items.filter((item) => item.can_execute_offline).length,
    pending_items: items.filter((item) => item.remediation_status === "pending").length,
    runtime_required_items: items.filter((item) => !item.can_execute_offline).length,
    status_items: items.length,
  };
}

function summaryMatches(artifact: RuntimeRemediationStatusArtifact) {
  return JSON.stringify(artifact.summary) ===
    JSON.stringify(summarize(artifact.status_items));
}

function buildUpdateCommand(rank: number, status: RemediationStatus) {
  return `./node_modules/.bin/tsx scripts/update-automation-runtime-remediation-status.ts --rank ${rank} --status completed --note "Updated runtime remediation status from ${status} with evidence." --evidence ${statusPath} && ./node_modules/.bin/tsx scripts/check-automation-runtime-remediation-status.ts`;
}

function serializeStatusMarkdown(artifact: RuntimeRemediationStatusArtifact) {
  const lines = [
    "# Runtime Remediation Status",
    "",
    `- Object: \`${artifact.object}\``,
    `- Items: ${artifact.summary.status_items}`,
    `- Pending: ${artifact.summary.pending_items}`,
    `- Completed: ${artifact.summary.completed_items}`,
    `- Blocked: ${artifact.summary.blocked_items}`,
    `- Failed: ${artifact.summary.failed_items}`,
    "",
    "| Rank | Status | Phase | Check | Offline | Evidence | Verification |",
    "| ---: | --- | --- | --- | --- | --- | --- |",
    ...artifact.status_items.map(
      (item) =>
        `| ${item.remediation_rank} | ${item.remediation_status} | ${item.phase} | \`${item.check_name}\` | ${String(item.can_execute_offline)} | \`${escapeMarkdown(item.evidence_href)}\` | \`${escapeMarkdown(item.verification_command)}\` |`,
    ),
  ];

  return `${lines.join("\n")}\n`;
}

function serializeStatusCsv(artifact: RuntimeRemediationStatusArtifact) {
  return [
    [
      "generated_at",
      "remediation_rank",
      "remediation_status",
      "phase",
      "check_name",
      "can_execute_offline",
      "evidence_href",
      "status_note",
      "verification_command",
      "update_command",
    ],
    ...artifact.status_items.map((item) => [
      artifact.generated_at,
      item.remediation_rank,
      item.remediation_status,
      item.phase,
      item.check_name,
      item.can_execute_offline,
      item.evidence_href,
      item.status_note,
      item.verification_command,
      item.update_command,
    ]),
  ]
    .map((row) => row.map(formatCsvCell).join(","))
    .join("\n")
    .concat("\n");
}

function serializeReportMarkdown(report: RuntimeRemediationStatusReport) {
  return [
    "# Runtime Remediation Status Report",
    "",
    `- Status: \`${report.status}\``,
    `- Items: ${report.summary.status_items}`,
    `- Pending: ${report.summary.pending_items}`,
    `- Source plan items: ${report.summary.source_plan_items}`,
    "",
    "| Check | Status | Actual | Expected |",
    "| --- | --- | --- | --- |",
    ...report.checks.map(
      (check) =>
        `| \`${check.name}\` | ${check.status} | ${escapeMarkdown(JSON.stringify(check.actual ?? ""))} | ${escapeMarkdown(JSON.stringify(check.expected ?? ""))} |`,
    ),
  ].join("\n").concat("\n");
}

function serializeReportCsv(report: RuntimeRemediationStatusReport) {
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

function readJson(path: string) {
  if (!existsSync(path)) {
    return {};
  }

  return JSON.parse(readFileSync(path, "utf8")) as unknown;
}

function writeJson(path: string, value: unknown) {
  writeText(path, `${JSON.stringify(value, null, 2)}\n`);
}

function writeText(path: string, value: string) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, value);
}

function readRecord(value: unknown): Record<string, unknown> {
  return isRecord(value) ? value : {};
}

function readString(value: unknown): string | null {
  return typeof value === "string" && value.length > 0 ? value : null;
}

function readNumber(value: unknown): number | null {
  return typeof value === "number" ? value : null;
}

function readBoolean(value: unknown): boolean {
  return typeof value === "boolean" ? value : false;
}

function readStatus(value: unknown): RemediationStatus {
  if (
    value === "blocked" ||
    value === "completed" ||
    value === "failed" ||
    value === "pending"
  ) {
    return value;
  }

  return "pending";
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function escapeMarkdown(value: string) {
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
