import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

const automationId = "openrouter";
const archivePath =
  ".artifacts/automation/openrouter-operator-execution-archive.json";
const archiveMarkdownPath =
  ".artifacts/automation/openrouter-operator-execution-archive.md";
const archiveCsvPath =
  ".artifacts/automation/openrouter-operator-execution-archive.csv";
const reportPath =
  ".artifacts/automation/openrouter-operator-execution-archive-report.json";
const reportMarkdownPath =
  ".artifacts/automation/openrouter-operator-execution-archive-report.md";
const reportCsvPath =
  ".artifacts/automation/openrouter-operator-execution-archive-report.csv";
const receiptPath =
  ".artifacts/automation/openrouter-operator-execution-receipt.json";
const statusOverridesPath =
  ".artifacts/automation/openrouter-operator-execution-status-overrides.json";
const statusOverridesBriefPath =
  ".artifacts/automation/openrouter-operator-execution-status-overrides-brief.json";

type CheckStatus = "failed" | "passed";
type ReceiptStatus = "blocked" | "completed" | "failed" | "pending";

type ArchiveRecord = {
  archived_at: string;
  completed_at: string | null;
  completion_note: string | null;
  dispatch_id: string | null;
  evidence_href: string | null;
  object: "automation_operator_execution_archive_record";
  pack_rank: number;
  receipt_status: ReceiptStatus;
  source_receipt_artifact: typeof receiptPath;
  source_status_overrides_artifact: typeof statusOverridesPath;
  source_status_overrides_brief_artifact: typeof statusOverridesBriefPath;
  verification_command: string | null;
};

type ArchiveArtifact = {
  archive_records: Array<ArchiveRecord>;
  artifact_paths: {
    csv: typeof archiveCsvPath;
    json: typeof archivePath;
    markdown: typeof archiveMarkdownPath;
    report_csv: typeof reportCsvPath;
    report_json: typeof reportPath;
    report_markdown: typeof reportMarkdownPath;
    source_receipt: typeof receiptPath;
    source_status_overrides: typeof statusOverridesPath;
    source_status_overrides_brief: typeof statusOverridesBriefPath;
  };
  automation_id: typeof automationId;
  generated_at: string;
  next_heartbeat_input: {
    next_artifact: typeof archivePath;
    next_full_slice: string;
    priority_queue: Array<string>;
    verification_commands: Array<string>;
  };
  object: "automation_operator_execution_archive";
  summary: {
    archived_items: number;
    blocked_items: number;
    completed_items: number;
    failed_items: number;
    pending_items: number;
  };
};

type ArchiveReport = {
  archive_artifact_path: typeof archivePath;
  artifact_paths: ArchiveArtifact["artifact_paths"];
  automation_id: typeof automationId;
  checked_at: string;
  checks: Array<{
    actual?: unknown;
    expected?: unknown;
    name: string;
    status: CheckStatus;
  }>;
  failures: Array<string>;
  next_heartbeat_input: ArchiveArtifact["next_heartbeat_input"];
  object: "automation_operator_execution_archive_report";
  report_artifact_path: typeof reportPath;
  status: CheckStatus;
  summary: ArchiveArtifact["summary"] & {
    source_receipt_items: number | null;
    source_status_override_items: number | null;
  };
};

const checks: ArchiveReport["checks"] = [];

function main() {
  const generatedAt = new Date().toISOString();
  const receipt = existsSync(receiptPath) ? readJson(receiptPath) : null;
  const overrides = existsSync(statusOverridesPath)
    ? readJson(statusOverridesPath)
    : null;
  const brief = existsSync(statusOverridesBriefPath)
    ? readJson(statusOverridesBriefPath)
    : null;

  const receiptItems = readItems(receipt, "receipt_items");
  const overrideItems = readItems(overrides, "override_items");
  const briefActions = readItems(brief, "next_actions");
  const records = buildArchiveRecords(receiptItems, overrideItems, generatedAt);
  const summary = summarizeRecords(records);
  const archive = buildArchive(records, summary, generatedAt);
  const report = buildReport(
    archive,
    receiptItems.length,
    overrideItems.length,
    briefActions.length,
    brief,
    generatedAt,
  );

  writeJsonArtifact(archivePath, archive);
  writeTextArtifact(archiveMarkdownPath, serializeArchiveMarkdown(archive));
  writeTextArtifact(archiveCsvPath, serializeArchiveCsv(archive));
  writeJsonArtifact(reportPath, report);
  writeTextArtifact(reportMarkdownPath, serializeReportMarkdown(report));
  writeTextArtifact(reportCsvPath, serializeReportCsv(report));

  console.log(JSON.stringify(report, null, 2));

  if (report.status === "failed") {
    process.exit(1);
  }
}

function buildArchiveRecords(
  receiptItems: Array<Record<string, unknown>>,
  overrideItems: Array<Record<string, unknown>>,
  generatedAt: string,
): Array<ArchiveRecord> {
  const overridesByRank = new Map(
    overrideItems.map((item) => [readNumber(item.pack_rank), item]),
  );

  return receiptItems.map((item) => {
    const packRank = readNumber(item.pack_rank);
    const override = overridesByRank.get(packRank);
    const receiptStatus = readReceiptStatus(
      readString(override?.receipt_status) ?? readString(item.receipt_status),
    );

    return {
      archived_at: generatedAt,
      completed_at:
        readString(override?.completed_at) ?? readString(item.completed_at),
      completion_note:
        readString(override?.completion_note) ??
        readString(item.completion_note),
      dispatch_id:
        readString(override?.dispatch_id) ?? readString(item.dispatch_id),
      evidence_href:
        readString(override?.evidence_href) ?? readString(item.evidence_href),
      object: "automation_operator_execution_archive_record",
      pack_rank: packRank,
      receipt_status: receiptStatus,
      source_receipt_artifact: receiptPath,
      source_status_overrides_artifact: statusOverridesPath,
      source_status_overrides_brief_artifact: statusOverridesBriefPath,
      verification_command:
        readString(override?.verification_command) ??
        readString(item.verification_command),
    };
  });
}

function buildArchive(
  records: Array<ArchiveRecord>,
  summary: ArchiveArtifact["summary"],
  generatedAt: string,
): ArchiveArtifact {
  return {
    archive_records: records,
    artifact_paths: {
      csv: archiveCsvPath,
      json: archivePath,
      markdown: archiveMarkdownPath,
      report_csv: reportCsvPath,
      report_json: reportPath,
      report_markdown: reportMarkdownPath,
      source_receipt: receiptPath,
      source_status_overrides: statusOverridesPath,
      source_status_overrides_brief: statusOverridesBriefPath,
    },
    automation_id: automationId,
    generated_at: generatedAt,
    next_heartbeat_input: {
      next_artifact: archivePath,
      next_full_slice:
        "Resolve pending or failed receipts and verify every completion with evidence before using this archive as completed evidence.",
      priority_queue: [
        `archived_items:${summary.archived_items}`,
        `completed_items:${summary.completed_items}`,
        `pending_items:${summary.pending_items}`,
        `blocked_items:${summary.blocked_items}`,
        `failed_items:${summary.failed_items}`,
        ...records.slice(0, 15).map(
          (item) =>
            `${item.pack_rank}:${item.dispatch_id ?? "dispatch"}:${item.receipt_status}`,
        ),
      ],
      verification_commands: [
        "./node_modules/.bin/tsx scripts/check-automation-execution-archive.ts",
        "./node_modules/.bin/tsx scripts/check-automation-execution-status-overrides.ts",
        "./node_modules/.bin/tsx scripts/check-automation-heartbeat-contract.ts",
      ],
    },
    object: "automation_operator_execution_archive",
    summary,
  };
}

function buildReport(
  archive: ArchiveArtifact,
  sourceReceiptItems: number,
  sourceStatusOverrideItems: number,
  briefActions: number,
  brief: unknown,
  checkedAt: string,
): ArchiveReport {
  const briefRecord = isRecord(brief) ? brief : {};
  addCheck("source_receipt_exists", sourceReceiptItems > 0, {
    actual: sourceReceiptItems,
    expected: ">= 50",
  });
  addCheck("source_status_overrides_exists", sourceStatusOverrideItems > 0, {
    actual: sourceStatusOverrideItems,
    expected: ">= 50",
  });
  addCheck("source_brief_ready_to_archive", briefRecord.brief_status === "ready_to_archive", {
    actual: briefRecord.brief_status,
    expected: "ready_to_archive",
  });
  addCheck("archive_minimum_items", archive.archive_records.length >= 50, {
    actual: archive.archive_records.length,
    expected: ">= 50",
  });
  addCheck(
    "archive_matches_source_receipt_count",
    archive.archive_records.length === sourceReceiptItems,
    {
      actual: {
        archived_items: archive.archive_records.length,
        source_receipt_items: sourceReceiptItems,
      },
      expected: "archive_records equals source receipt_items",
    },
  );
  addCheck(
    "archive_matches_status_override_count",
    archive.archive_records.length === sourceStatusOverrideItems,
    {
      actual: {
        archived_items: archive.archive_records.length,
        source_status_override_items: sourceStatusOverrideItems,
      },
      expected: "archive_records equals source status override items",
    },
  );
  addCheck("archive_matches_brief_actions", archive.archive_records.length === briefActions, {
    actual: {
      archived_items: archive.archive_records.length,
      brief_actions: briefActions,
    },
    expected: "archive_records equals brief next_actions",
  });
  addCheck(
    "archive_all_completed",
    archive.archive_records.every((item) => item.receipt_status === "completed"),
    {
      actual: archive.summary,
      expected: "all archive records completed",
    },
  );
  addCheck(
    "archive_completed_evidence_present",
    archive.archive_records.every(
      (item) =>
        isNonEmptyString(item.evidence_href) &&
        isNonEmptyString(item.completed_at) &&
        isNonEmptyString(item.completion_note),
    ),
    {
      actual: "record evidence/completed_at/completion_note",
      expected: "non-empty evidence for every completed archive record",
    },
  );
  addCheck("archive_artifact_paths", archive.artifact_paths.json === archivePath, {
    actual: archive.artifact_paths,
    expected: archivePath,
  });

  const failures = checks
    .filter((check) => check.status === "failed")
    .map((check) => check.name);

  if (failures.length === 0) {
    archive.next_heartbeat_input.next_full_slice =
      "Use this archive as completed evidence, then consume the next operator ready-pack product slice instead of reprocessing completed receipt rows.";
  }

  return {
    archive_artifact_path: archivePath,
    artifact_paths: archive.artifact_paths,
    automation_id: automationId,
    checked_at: checkedAt,
    checks,
    failures,
    next_heartbeat_input: archive.next_heartbeat_input,
    object: "automation_operator_execution_archive_report",
    report_artifact_path: reportPath,
    status: failures.length === 0 ? "passed" : "failed",
    summary: {
      ...archive.summary,
      source_receipt_items: sourceReceiptItems || null,
      source_status_override_items: sourceStatusOverrideItems || null,
    },
  };
}

function summarizeRecords(records: Array<ArchiveRecord>) {
  return records.reduce(
    (summary, record) => ({
      ...summary,
      [statusSummaryKey(record.receipt_status)]:
        summary[statusSummaryKey(record.receipt_status)] + 1,
    }),
    {
      archived_items: records.length,
      blocked_items: 0,
      completed_items: 0,
      failed_items: 0,
      pending_items: 0,
    },
  );
}

function statusSummaryKey(status: ReceiptStatus) {
  return `${status}_items` as
    | "blocked_items"
    | "completed_items"
    | "failed_items"
    | "pending_items";
}

function addCheck(
  name: string,
  passed: boolean,
  details: { actual?: unknown; expected?: unknown } = {},
) {
  checks.push({
    ...details,
    name,
    status: passed ? "passed" : "failed",
  });
}

function serializeArchiveMarkdown(archive: ArchiveArtifact) {
  return [
    "# OpenRouter operator execution archive",
    "",
    `automation_id: ${archive.automation_id}`,
    `archived_items: ${archive.summary.archived_items}`,
    `completed_items: ${archive.summary.completed_items}`,
    `source_receipt: ${archive.artifact_paths.source_receipt}`,
    `source_status_overrides: ${archive.artifact_paths.source_status_overrides}`,
    `source_status_overrides_brief: ${archive.artifact_paths.source_status_overrides_brief}`,
    "",
    "## Records",
    ...archive.archive_records.map(
      (item) =>
        `${item.pack_rank}. ${item.dispatch_id ?? "dispatch"} [${item.receipt_status}]\n   - evidence: ${item.evidence_href ?? ""}\n   - completed_at: ${item.completed_at ?? ""}\n   - completion_note: ${item.completion_note ?? ""}`,
    ),
  ].join("\n");
}

function serializeArchiveCsv(archive: ArchiveArtifact) {
  const rows = [
    [
      "pack_rank",
      "dispatch_id",
      "receipt_status",
      "evidence_href",
      "completed_at",
      "completion_note",
      "verification_command",
      "archive_artifact",
    ],
    ...archive.archive_records.map((item) => [
      String(item.pack_rank),
      item.dispatch_id ?? "",
      item.receipt_status,
      item.evidence_href ?? "",
      item.completed_at ?? "",
      item.completion_note ?? "",
      item.verification_command ?? "",
      archivePath,
    ]),
  ];

  return rows.map((row) => row.map(csvCell).join(",")).join("\n");
}

function serializeReportMarkdown(report: ArchiveReport) {
  return [
    "# OpenRouter operator execution archive report",
    "",
    `status: ${report.status}`,
    `archived_items: ${report.summary.archived_items}`,
    `completed_items: ${report.summary.completed_items}`,
    `source_receipt_items: ${report.summary.source_receipt_items ?? 0}`,
    `source_status_override_items: ${report.summary.source_status_override_items ?? 0}`,
    "",
    "## Checks",
    ...report.checks.map(
      (check) => `- ${check.name}: ${check.status}`,
    ),
  ].join("\n");
}

function serializeReportCsv(report: ArchiveReport) {
  const rows = [
    ["check", "status", "actual", "expected"],
    ...report.checks.map((check) => [
      check.name,
      check.status,
      JSON.stringify(check.actual ?? ""),
      JSON.stringify(check.expected ?? ""),
    ]),
  ];

  return rows.map((row) => row.map(csvCell).join(",")).join("\n");
}

function readJson(path: string): unknown {
  return JSON.parse(readFileSync(path, "utf8")) as unknown;
}

function readItems(source: unknown, key: string) {
  if (!isRecord(source) || !Array.isArray(source[key])) {
    return [];
  }

  return source[key].filter(isRecord);
}

function writeJsonArtifact(path: string, value: unknown) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`);
}

function writeTextArtifact(path: string, value: string) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, value.endsWith("\n") ? value : `${value}\n`);
}

function readString(value: unknown) {
  return typeof value === "string" && value.length > 0 ? value : null;
}

function readNumber(value: unknown) {
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
}

function readReceiptStatus(value: unknown): ReceiptStatus {
  return value === "blocked" ||
    value === "completed" ||
    value === "failed" ||
    value === "pending"
    ? value
    : "pending";
}

function isNonEmptyString(value: unknown) {
  return typeof value === "string" && value.trim().length > 0;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function csvCell(value: string) {
  return `"${value.replaceAll('"', '""')}"`;
}

main();
