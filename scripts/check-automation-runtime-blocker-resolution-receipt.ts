import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

const automationId = "openrouter";
const blockersPath = ".artifacts/automation/openrouter-runtime-blockers.json";
const remediationStatusPath =
  ".artifacts/automation/openrouter-runtime-remediation-status.json";
const remediationStatusReportPath =
  ".artifacts/automation/openrouter-runtime-remediation-status-report.json";
const remediationUpdateReportPath =
  ".artifacts/automation/openrouter-runtime-remediation-status-update-report.json";
const receiptPath =
  ".artifacts/automation/openrouter-runtime-blocker-resolution-receipt.json";
const receiptMarkdownPath =
  ".artifacts/automation/openrouter-runtime-blocker-resolution-receipt.md";
const receiptCsvPath =
  ".artifacts/automation/openrouter-runtime-blocker-resolution-receipt.csv";
const reportPath =
  ".artifacts/automation/openrouter-runtime-blocker-resolution-receipt-report.json";
const reportMarkdownPath =
  ".artifacts/automation/openrouter-runtime-blocker-resolution-receipt-report.md";
const reportCsvPath =
  ".artifacts/automation/openrouter-runtime-blocker-resolution-receipt-report.csv";

type CheckStatus = "failed" | "passed";
type RemediationStatus = "blocked" | "completed" | "failed" | "pending";

type RuntimeBlockerRecord = {
  action: string;
  check_name: string;
  rank: number;
  severity: "critical" | "warning";
  status: "failed" | "warning";
  verification_command: string;
};

type RemediationStatusItem = {
  check_name: string;
  completed_at: string | null;
  evidence_href: string;
  remediation_rank: number;
  remediation_status: RemediationStatus;
  status_note: string;
  verification_command: string;
};

type ResolutionReceiptItem = {
  action: string;
  blocker_rank: number;
  check_name: string;
  completed_at: string | null;
  evidence_href: string | null;
  object: "automation_runtime_blocker_resolution_receipt_item";
  resolution_note: string;
  resolution_status: RemediationStatus;
  severity: "critical" | "warning";
  source_blocker_status: "failed" | "warning";
  source_remediation_rank: number | null;
  verification_command: string;
};

type ResolutionReceipt = {
  artifact_paths: {
    csv: typeof receiptCsvPath;
    json: typeof receiptPath;
    markdown: typeof receiptMarkdownPath;
    report_csv: typeof reportCsvPath;
    report_json: typeof reportPath;
    report_markdown: typeof reportMarkdownPath;
    source_blockers: typeof blockersPath;
    source_remediation_status: typeof remediationStatusPath;
    source_remediation_status_report: typeof remediationStatusReportPath;
    source_update_report: typeof remediationUpdateReportPath;
  };
  automation_id: typeof automationId;
  generated_at: string;
  next_heartbeat_input: {
    next_artifact: typeof receiptPath;
    next_full_slice: string;
    priority_queue: Array<string>;
    verification_commands: Array<string>;
  };
  object: "automation_runtime_blocker_resolution_receipt";
  receipt_items: Array<ResolutionReceiptItem>;
  summary: {
    blocked_items: number;
    completed_items: number;
    critical_items: number;
    failed_items: number;
    pending_items: number;
    receipt_items: number;
    source_blockers: number;
    warning_items: number;
  };
};

type ResolutionReceiptReport = {
  artifact_paths: ResolutionReceipt["artifact_paths"];
  automation_id: typeof automationId;
  checked_at: string;
  checks: Array<{
    actual?: unknown;
    expected?: unknown;
    name: string;
    status: CheckStatus;
  }>;
  failures: Array<string>;
  next_heartbeat_input: ResolutionReceipt["next_heartbeat_input"];
  object: "automation_runtime_blocker_resolution_receipt_report";
  receipt_artifact_path: typeof receiptPath;
  report_artifact_path: typeof reportPath;
  status: CheckStatus;
  summary: ResolutionReceipt["summary"] & {
    source_status_items: number;
    updated_items: number;
    verification_command_count: number;
  };
};

const checks: ResolutionReceiptReport["checks"] = [];

function main() {
  const generatedAt = new Date().toISOString();
  const blockers = readBlockers();
  const statusItems = readStatusItems();
  const updatedItems = readUpdatedItems();
  const receiptItems = buildReceiptItems(blockers, statusItems);
  const receipt = buildReceipt(receiptItems, blockers.length, generatedAt);
  const report = buildReport(
    receipt,
    statusItems.length,
    updatedItems.length,
    generatedAt,
  );

  writeJson(receiptPath, receipt);
  writeText(receiptMarkdownPath, serializeReceiptMarkdown(receipt));
  writeText(receiptCsvPath, serializeReceiptCsv(receipt));
  writeJson(reportPath, report);
  writeText(reportMarkdownPath, serializeReportMarkdown(report));
  writeText(reportCsvPath, serializeReportCsv(report));

  console.log(JSON.stringify(report, null, 2));

  if (report.status === "failed") {
    process.exit(1);
  }
}

function readBlockers(): Array<RuntimeBlockerRecord> {
  const payload = readJson(blockersPath);
  const blockerRecords = readArray(readRecord(payload).blocker_records);

  return blockerRecords.map((item, index) => {
    const record = readRecord(item);

    return {
      action: readString(record.action) ?? "Resolve runtime blocker.",
      check_name: readString(record.check_name) ?? `runtime_blocker_${index + 1}`,
      rank: readNumber(record.rank) ?? index + 1,
      severity: readSeverity(record.severity),
      status: readBlockerStatus(record.status),
      verification_command:
        readString(record.verification_command) ??
        "./node_modules/.bin/tsx scripts/check-automation-runtime-preflight.ts",
    };
  });
}

function readStatusItems(): Array<RemediationStatusItem> {
  const payload = readJson(remediationStatusPath);
  const statusItems = readArray(readRecord(payload).status_items);

  return statusItems.map((item, index) => {
    const record = readRecord(item);

    return {
      check_name:
        readString(record.check_name) ?? `runtime_remediation_${index + 1}`,
      completed_at: readString(record.completed_at),
      evidence_href: readString(record.evidence_href) ?? remediationStatusPath,
      remediation_rank: readNumber(record.remediation_rank) ?? index + 1,
      remediation_status: readRemediationStatus(record.remediation_status),
      status_note: readString(record.status_note) ?? "No status note recorded.",
      verification_command:
        readString(record.verification_command) ??
        "./node_modules/.bin/tsx scripts/check-automation-runtime-remediation-status.ts",
    };
  });
}

function readUpdatedItems() {
  if (!existsSync(remediationUpdateReportPath)) {
    return [];
  }

  const payload = readJson(remediationUpdateReportPath);
  return readArray(readRecord(payload).updated_items);
}

function buildReceiptItems(
  blockers: Array<RuntimeBlockerRecord>,
  statusItems: Array<RemediationStatusItem>,
): Array<ResolutionReceiptItem> {
  const statusByCheckName = new Map(
    statusItems.map((item) => [item.check_name, item]),
  );
  const pendingStatusQueue = statusItems.filter(
    (item) => item.remediation_status === "pending",
  );

  return blockers.map((blocker, index) => {
    const statusItem = statusByCheckName.get(blocker.check_name) ??
      pendingStatusQueue[index] ??
      null;
    const resolutionStatus = statusItem?.remediation_status ?? "pending";

    return {
      action:
        resolutionStatus === "completed"
          ? "Keep evidence attached and rerun runtime preflight."
          : blocker.action,
      blocker_rank: blocker.rank,
      check_name: blocker.check_name,
      completed_at: statusItem?.completed_at ?? null,
      evidence_href: statusItem?.evidence_href ?? blockersPath,
      object: "automation_runtime_blocker_resolution_receipt_item",
      resolution_note: statusItem?.status_note ?? "Pending runtime remediation.",
      resolution_status: resolutionStatus,
      severity: blocker.severity,
      source_blocker_status: blocker.status,
      source_remediation_rank: statusItem?.remediation_rank ?? null,
      verification_command:
        statusItem?.verification_command ?? blocker.verification_command,
    };
  });
}

function buildReceipt(
  receiptItems: Array<ResolutionReceiptItem>,
  sourceBlockers: number,
  generatedAt: string,
): ResolutionReceipt {
  const summary = summarize(receiptItems, sourceBlockers);

  return {
    artifact_paths: {
      csv: receiptCsvPath,
      json: receiptPath,
      markdown: receiptMarkdownPath,
      report_csv: reportCsvPath,
      report_json: reportPath,
      report_markdown: reportMarkdownPath,
      source_blockers: blockersPath,
      source_remediation_status: remediationStatusPath,
      source_remediation_status_report: remediationStatusReportPath,
      source_update_report: remediationUpdateReportPath,
    },
    automation_id: automationId,
    generated_at: generatedAt,
    next_heartbeat_input: {
      next_artifact: receiptPath,
      next_full_slice:
        summary.pending_items > 0
          ? "Resolve pending runtime blocker receipt items with concrete environment evidence, then rerun runtime preflight."
          : "Rerun runtime preflight and convert completed blocker receipts into release validation evidence.",
      priority_queue: receiptItems.map(
        (item) =>
          `${item.blocker_rank}:${item.resolution_status}:${item.check_name}`,
      ),
      verification_commands: [
        "./node_modules/.bin/tsx scripts/check-automation-runtime-blocker-resolution-receipt.ts",
        "./node_modules/.bin/tsx scripts/check-automation-runtime-remediation-status.ts",
        "./node_modules/.bin/tsx scripts/check-automation-runtime-preflight.ts",
        "./node_modules/.bin/tsx scripts/check-automation-heartbeat-contract.ts",
        "git diff --check",
      ],
    },
    object: "automation_runtime_blocker_resolution_receipt",
    receipt_items: receiptItems,
    summary,
  };
}

function buildReport(
  receipt: ResolutionReceipt,
  sourceStatusItems: number,
  updatedItems: number,
  checkedAt: string,
): ResolutionReceiptReport {
  addCheck("receipt_object", receipt.object === "automation_runtime_blocker_resolution_receipt", {
    actual: receipt.object,
    expected: "automation_runtime_blocker_resolution_receipt",
  });
  addCheck("receipt_automation_id", receipt.automation_id === automationId, {
    actual: receipt.automation_id,
    expected: automationId,
  });
  addCheck("receipt_matches_source_blockers", receipt.receipt_items.length === receipt.summary.source_blockers, {
    actual: {
      receipt_items: receipt.receipt_items.length,
      source_blockers: receipt.summary.source_blockers,
    },
    expected: "receipt_items equals source runtime blocker records",
  });
  addCheck("receipt_has_pending_or_completed_status", receipt.receipt_items.every((item) => item.resolution_status === "pending" || item.resolution_status === "completed" || item.resolution_status === "blocked" || item.resolution_status === "failed"), {
    actual: "receipt item statuses",
    expected: "known remediation status for every runtime blocker",
  });
  addCheck("receipt_items_have_evidence", receipt.receipt_items.every((item) => typeof item.evidence_href === "string" && item.evidence_href.length > 0), {
    actual: "receipt item evidence",
    expected: "non-empty evidence_href for every receipt item",
  });
  addCheck("receipt_items_have_verification", receipt.receipt_items.every((item) => item.verification_command.length > 0), {
    actual: "receipt item verification commands",
    expected: "non-empty verification_command for every receipt item",
  });
  addCheck("receipt_summary_matches_items", summaryMatches(receipt), {
    actual: receipt.summary,
    expected: "summary counts match receipt_items",
  });
  addCheck("receipt_has_runtime_blocker_queue", receipt.next_heartbeat_input.priority_queue.length >= receipt.receipt_items.length, {
    actual: receipt.next_heartbeat_input.priority_queue.length,
    expected: "priority queue covers every runtime blocker",
  });
  addCheck("receipt_verification_commands_ready", receipt.next_heartbeat_input.verification_commands.length >= 5, {
    actual: receipt.next_heartbeat_input.verification_commands.length,
    expected: ">= 5",
  });

  const failures = checks
    .filter((check) => check.status === "failed")
    .map((check) => check.name);

  return {
    artifact_paths: receipt.artifact_paths,
    automation_id: automationId,
    checked_at: checkedAt,
    checks,
    failures,
    next_heartbeat_input: receipt.next_heartbeat_input,
    object: "automation_runtime_blocker_resolution_receipt_report",
    receipt_artifact_path: receiptPath,
    report_artifact_path: reportPath,
    status: failures.length > 0 ? "failed" : "passed",
    summary: {
      ...receipt.summary,
      source_status_items: sourceStatusItems,
      updated_items: updatedItems,
      verification_command_count:
        receipt.next_heartbeat_input.verification_commands.length,
    },
  };
}

function summarize(
  items: Array<ResolutionReceiptItem>,
  sourceBlockers: number,
): ResolutionReceipt["summary"] {
  return {
    blocked_items: items.filter((item) => item.resolution_status === "blocked")
      .length,
    completed_items: items.filter((item) => item.resolution_status === "completed")
      .length,
    critical_items: items.filter((item) => item.severity === "critical").length,
    failed_items: items.filter((item) => item.resolution_status === "failed")
      .length,
    pending_items: items.filter((item) => item.resolution_status === "pending")
      .length,
    receipt_items: items.length,
    source_blockers: sourceBlockers,
    warning_items: items.filter((item) => item.severity === "warning").length,
  };
}

function summaryMatches(receipt: ResolutionReceipt) {
  return JSON.stringify(receipt.summary) ===
    JSON.stringify(summarize(receipt.receipt_items, receipt.summary.source_blockers));
}

function serializeReceiptMarkdown(receipt: ResolutionReceipt) {
  const lines = [
    "# Runtime Blocker Resolution Receipt",
    "",
    `- Object: \`${receipt.object}\``,
    `- Receipt items: ${receipt.summary.receipt_items}`,
    `- Pending: ${receipt.summary.pending_items}`,
    `- Completed: ${receipt.summary.completed_items}`,
    `- Critical: ${receipt.summary.critical_items}`,
    `- Warnings: ${receipt.summary.warning_items}`,
    "",
    "| Rank | Check | Blocker | Resolution | Severity | Evidence | Verification |",
    "| ---: | --- | --- | --- | --- | --- | --- |",
    ...receipt.receipt_items.map(
      (item) =>
        `| ${item.blocker_rank} | \`${escapeMarkdown(item.check_name)}\` | ${item.source_blocker_status} | ${item.resolution_status} | ${item.severity} | \`${escapeMarkdown(item.evidence_href ?? "")}\` | \`${escapeMarkdown(item.verification_command)}\` |`,
    ),
    "",
    "## Next Heartbeat",
    "",
    receipt.next_heartbeat_input.next_full_slice,
  ];

  return `${lines.join("\n")}\n`;
}

function serializeReceiptCsv(receipt: ResolutionReceipt) {
  return [
    [
      "generated_at",
      "blocker_rank",
      "check_name",
      "source_blocker_status",
      "resolution_status",
      "severity",
      "source_remediation_rank",
      "evidence_href",
      "verification_command",
      "resolution_note",
    ],
    ...receipt.receipt_items.map((item) => [
      receipt.generated_at,
      item.blocker_rank,
      item.check_name,
      item.source_blocker_status,
      item.resolution_status,
      item.severity,
      item.source_remediation_rank ?? "",
      item.evidence_href ?? "",
      item.verification_command,
      item.resolution_note,
    ]),
  ]
    .map((row) => row.map(csvCell).join(","))
    .join("\n")
    .concat("\n");
}

function serializeReportMarkdown(report: ResolutionReceiptReport) {
  return [
    "# Runtime Blocker Resolution Receipt Report",
    "",
    `- Status: \`${report.status}\``,
    `- Receipt items: ${report.summary.receipt_items}`,
    `- Source blockers: ${report.summary.source_blockers}`,
    `- Pending: ${report.summary.pending_items}`,
    `- Completed: ${report.summary.completed_items}`,
    "",
    "| Check | Status | Actual | Expected |",
    "| --- | --- | --- | --- |",
    ...report.checks.map(
      (check) =>
        `| \`${check.name}\` | ${check.status} | ${escapeMarkdown(JSON.stringify(check.actual ?? ""))} | ${escapeMarkdown(JSON.stringify(check.expected ?? ""))} |`,
    ),
  ].join("\n").concat("\n");
}

function serializeReportCsv(report: ResolutionReceiptReport) {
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
    .map((row) => row.map(csvCell).join(","))
    .join("\n")
    .concat("\n");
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

function readRecord(value: unknown): Record<string, unknown> {
  return isRecord(value) ? value : {};
}

function readArray(value: unknown) {
  return Array.isArray(value) ? value : [];
}

function readString(value: unknown) {
  return typeof value === "string" && value.length > 0 ? value : null;
}

function readNumber(value: unknown) {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function readSeverity(value: unknown): RuntimeBlockerRecord["severity"] {
  return value === "critical" || value === "warning" ? value : "warning";
}

function readBlockerStatus(value: unknown): RuntimeBlockerRecord["status"] {
  return value === "failed" || value === "warning" ? value : "warning";
}

function readRemediationStatus(value: unknown): RemediationStatus {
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

function escapeMarkdown(value: string) {
  return value.replaceAll("|", "\\|").replaceAll("\n", " ");
}

function csvCell(value: unknown) {
  return `"${String(value ?? "").replaceAll('"', '""')}"`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

main();
