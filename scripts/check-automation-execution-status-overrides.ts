import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

const automationId = "openrouter";
const cadence = "FREQ=MINUTELY;INTERVAL=15";
const artifactPath =
  ".artifacts/automation/openrouter-operator-execution-status-overrides.json";
const artifactMarkdownPath =
  ".artifacts/automation/openrouter-operator-execution-status-overrides.md";
const artifactCsvPath =
  ".artifacts/automation/openrouter-operator-execution-status-overrides.csv";
const reportPath =
  ".artifacts/automation/openrouter-operator-execution-status-overrides-report.json";
const reportMarkdownPath =
  ".artifacts/automation/openrouter-operator-execution-status-overrides-report.md";
const reportCsvPath =
  ".artifacts/automation/openrouter-operator-execution-status-overrides-report.csv";
const briefPath =
  ".artifacts/automation/openrouter-operator-execution-status-overrides-brief.json";
const briefMarkdownPath =
  ".artifacts/automation/openrouter-operator-execution-status-overrides-brief.md";
const briefCsvPath =
  ".artifacts/automation/openrouter-operator-execution-status-overrides-brief.csv";
const receiptPath =
  ".artifacts/automation/openrouter-operator-execution-receipt.json";
const readyPackPath =
  ".artifacts/automation/openrouter-operator-ready-pack.json";

type CheckStatus = "failed" | "passed";
type ReceiptItemStatus = "blocked" | "completed" | "failed" | "pending";
type ReceiptItemStatusCounts = Record<ReceiptItemStatus, number>;

type StatusOverrideCheck = {
  actual?: unknown;
  expected?: unknown;
  name: string;
  status: CheckStatus;
};

type StatusOverrideReport = {
  artifact_paths: {
    brief_csv: typeof briefCsvPath;
    brief_json: typeof briefPath;
    brief_markdown: typeof briefMarkdownPath;
    csv: typeof artifactCsvPath;
    json: typeof artifactPath;
    markdown: typeof artifactMarkdownPath;
    report_csv: typeof reportCsvPath;
    report_json: typeof reportPath;
    report_markdown: typeof reportMarkdownPath;
    source_execution_receipt: typeof receiptPath;
    source_ready_pack: typeof readyPackPath;
  };
  artifact_path: typeof artifactPath;
  automation_id: typeof automationId;
  checked_at: string;
  checks: Array<StatusOverrideCheck>;
  failures: Array<string>;
  next_heartbeat_input: {
    next_artifact: typeof artifactPath;
    next_full_slice: string;
    priority_queue: Array<string>;
    verification_commands: Array<string>;
  };
  object: "automation_operator_execution_status_overrides_report";
  report_artifact_path: typeof reportPath;
  source_execution_receipt: typeof receiptPath;
  source_ready_pack: typeof readyPackPath;
  status: CheckStatus;
  summary: {
    blocked_items: number;
    completed_items: number;
    failed_items: number;
    override_items: number;
    pending_items: number;
    source_receipt_items: number | null;
    source_ready_pack_items: number | null;
  };
};

type StatusOverrideBrief = {
  artifact_paths: {
    csv: typeof briefCsvPath;
    json: typeof briefPath;
    markdown: typeof briefMarkdownPath;
    report_json: typeof reportPath;
    status_overrides_json: typeof artifactPath;
  };
  automation_id: typeof automationId;
  brief_artifact_path: typeof briefPath;
  brief_status: "ready_to_archive" | "ready_to_update" | "requires_attention";
  checked_at: string;
  next_actions: Array<{
    dispatch_id: string | null;
    evidence_href: string | null;
    expected_output: string | null;
    object: "automation_operator_execution_status_overrides_brief_action";
    pack_rank: number | null;
    receipt_status: ReceiptItemStatus | null;
    recommended_action: "archive_evidence" | "update_execution_status";
    update_command: string | null;
    verification_command: string | null;
  }>;
  next_heartbeat_input: {
    next_artifact: typeof briefPath;
    next_full_slice: string;
    priority_queue: Array<string>;
    verification_commands: Array<string>;
  };
  object: "automation_operator_execution_status_overrides_brief";
  report_artifact_path: typeof reportPath;
  status_overrides_artifact_path: typeof artifactPath;
  summary: StatusOverrideReport["summary"] & {
    attention_items: number;
    next_action_items: number;
  };
  support_ticket: {
    evidence_hrefs: Array<string>;
    object: "automation_operator_execution_status_overrides_support_ticket";
    queue: "automation_operator_execution_status_overrides";
    recommended_action: string;
    severity: "info" | "warning";
    title: string;
  };
};

const checks: Array<StatusOverrideCheck> = [];

function main() {
  if (!existsSync(artifactPath)) {
    addCheck("status_overrides_artifact_exists", false, {
      actual: "missing",
      expected:
        "./node_modules/.bin/tsx scripts/build-automation-operator-dispatch-report.ts",
    });

    return writeReport(null, null, []);
  }

  const overrides = readJsonArtifact(artifactPath);
  const receipt = existsSync(receiptPath) ? readJsonArtifact(receiptPath) : null;
  const readyPack = existsSync(readyPackPath)
    ? readJsonArtifact(readyPackPath)
    : null;

  const overrideRecord = isRecord(overrides) ? overrides : {};
  const artifactPaths = isRecord(overrideRecord.artifact_paths)
    ? overrideRecord.artifact_paths
    : {};
  const overrideItems = Array.isArray(overrideRecord.override_items)
    ? overrideRecord.override_items.filter(isRecord)
    : [];
  const receiptItems = readItems(receipt, "receipt_items");
  const readyPackItems = readItems(readyPack, "pack_items");
  const summary = countStatuses(overrideItems);

  addCheck(
    "status_overrides_object",
    overrideRecord.object === "automation_operator_execution_status_overrides",
    {
      actual: overrideRecord.object,
      expected: "automation_operator_execution_status_overrides",
    },
  );
  addCheck("status_overrides_automation_id", overrideRecord.automation_id === automationId, {
    actual: overrideRecord.automation_id,
    expected: automationId,
  });
  addCheck("status_overrides_cadence", overrideRecord.cadence === cadence, {
    actual: overrideRecord.cadence,
    expected: cadence,
  });
  addCheck(
    "status_overrides_artifact_path",
    artifactPaths.json === artifactPath,
    {
      actual: artifactPaths.json,
      expected: artifactPath,
    },
  );
  addCheck(
    "status_overrides_markdown_artifact_path",
    artifactPaths.markdown === artifactMarkdownPath,
    {
      actual: artifactPaths.markdown,
      expected: artifactMarkdownPath,
    },
  );
  addCheck(
    "status_overrides_csv_artifact_path",
    artifactPaths.csv === artifactCsvPath,
    {
      actual: artifactPaths.csv,
      expected: artifactCsvPath,
    },
  );
  addCheck(
    "status_overrides_source_execution_receipt_path",
    artifactPaths.source_execution_receipt === receiptPath,
    {
      actual: artifactPaths.source_execution_receipt,
      expected: receiptPath,
    },
  );
  addCheck(
    "status_overrides_source_ready_pack_path",
    artifactPaths.source_ready_pack === readyPackPath,
    {
      actual: artifactPaths.source_ready_pack,
      expected: readyPackPath,
    },
  );
  addCheck("status_overrides_minimum_items", overrideItems.length >= 50, {
    actual: overrideItems.length,
    expected: ">= 50",
  });
  addCheck(
    "status_overrides_matches_source_receipt_count",
    receiptItems.length === 0 || overrideItems.length === receiptItems.length,
    {
      actual: {
        override_items: overrideItems.length,
        source_receipt_items: receiptItems.length || null,
      },
      expected: "override_items equals source receipt_items when receipt exists",
    },
  );
  addCheck(
    "status_overrides_matches_ready_pack_count",
    readyPackItems.length === 0 || overrideItems.length === readyPackItems.length,
    {
      actual: {
        override_items: overrideItems.length,
        source_ready_pack_items: readyPackItems.length || null,
      },
      expected: "override_items equals source ready pack item count when pack exists",
    },
  );
  addCheck(
    "status_overrides_summary_matches_items",
    readNumber(overrideRecord, ["summary", "override_items"]) ===
      overrideItems.length &&
      readNumber(overrideRecord, ["summary", "pending_items"]) ===
        summary.pending &&
      readNumber(overrideRecord, ["summary", "completed_items"]) ===
        summary.completed &&
      readNumber(overrideRecord, ["summary", "blocked_items"]) ===
        summary.blocked &&
      readNumber(overrideRecord, ["summary", "failed_items"]) === summary.failed,
    {
      actual: {
        summary: overrideRecord.summary,
        counted: summary,
      },
      expected: "summary counts match override item statuses",
    },
  );
  addCheck(
    "status_overrides_pack_ranks_are_contiguous",
    ranksAreContiguous(overrideItems),
    {
      actual: overrideItems.map((item) => item.pack_rank),
      expected: "pack_rank 1..n without gaps",
    },
  );
  addCheck(
    "status_overrides_dispatch_ids_are_unique",
    uniqueStringCount(overrideItems, "dispatch_id") === overrideItems.length,
    {
      actual: uniqueStringCount(overrideItems, "dispatch_id"),
      expected: overrideItems.length,
    },
  );

  validateOverrideItems(overrideItems, receiptItems, readyPackItems);

  return writeReport(receiptItems, readyPackItems, overrideItems);
}

function validateOverrideItems(
  overrideItems: Array<Record<string, unknown>>,
  receiptItems: Array<Record<string, unknown>>,
  readyPackItems: Array<Record<string, unknown>>,
) {
  const receiptKeys = new Set(receiptItems.map(readItemKey).filter(Boolean));
  const readyPackRanks = new Set(
    readyPackItems
      .map((item) => (typeof item.pack_rank === "number" ? item.pack_rank : null))
      .filter((rank): rank is number => rank !== null),
  );

  for (const [index, item] of overrideItems.entries()) {
    const rank = index + 1;
    const prefix = `status_override_item_${rank}`;
    const status = readReceiptStatus(item.receipt_status);
    const key = readItemKey(item);

    addCheck(
      `${prefix}_object`,
      item.object === "automation_operator_execution_status_override_item",
      {
        actual: item.object,
        expected: "automation_operator_execution_status_override_item",
      },
    );
    addCheck(`${prefix}_pack_rank`, item.pack_rank === rank, {
      actual: item.pack_rank,
      expected: rank,
    });
    addCheck(`${prefix}_dispatch_id`, isNonEmptyString(item.dispatch_id), {
      actual: item.dispatch_id,
      expected: "non-empty dispatch_id",
    });
    addCheck(`${prefix}_status_allowed`, status !== null, {
      actual: item.receipt_status,
      expected: "pending | completed | blocked | failed",
    });
    addCheck(`${prefix}_evidence_href`, isNonEmptyString(item.evidence_href), {
      actual: item.evidence_href,
      expected: "non-empty evidence_href",
    });
    addCheck(
      `${prefix}_verification_command`,
      isNonEmptyString(item.verification_command),
      {
        actual: item.verification_command,
        expected: "non-empty verification_command",
      },
    );

    if (receiptKeys.size > 0) {
      addCheck(`${prefix}_matches_source_receipt`, key !== null && receiptKeys.has(key), {
        actual: key,
        expected: "pack_rank:dispatch_id present in source receipt",
      });
    }

    if (readyPackRanks.size > 0 && typeof item.pack_rank === "number") {
      addCheck(`${prefix}_matches_ready_pack_rank`, readyPackRanks.has(item.pack_rank), {
        actual: item.pack_rank,
        expected: "pack_rank present in source ready pack",
      });
    }

    validateStatusEvidence(prefix, item, status);
  }
}

function validateStatusEvidence(
  prefix: string,
  item: Record<string, unknown>,
  status: ReceiptItemStatus | null,
) {
  if (status === "pending") {
    addCheck(`${prefix}_pending_completed_at_null`, item.completed_at === null, {
      actual: item.completed_at,
      expected: null,
    });
    addCheck(
      `${prefix}_pending_completion_note_null`,
      item.completion_note === null,
      {
        actual: item.completion_note,
        expected: null,
      },
    );
    return;
  }

  if (status === "completed") {
    addCheck(`${prefix}_completed_at_iso`, isIsoDateString(item.completed_at), {
      actual: item.completed_at,
      expected: "ISO completed_at timestamp",
    });
    addCheck(
      `${prefix}_completed_completion_note`,
      isNonEmptyString(item.completion_note),
      {
        actual: item.completion_note,
        expected: "non-empty completion_note",
      },
    );
    return;
  }

  if (status === "blocked" || status === "failed") {
    addCheck(
      `${prefix}_${status}_completion_note`,
      isNonEmptyString(item.completion_note),
      {
        actual: item.completion_note,
        expected: "non-empty blocker/failure note",
      },
    );
    addCheck(
      `${prefix}_${status}_completed_at_null_or_iso`,
      item.completed_at === null || isIsoDateString(item.completed_at),
      {
        actual: item.completed_at,
        expected: "null or ISO timestamp",
      },
    );
  }
}

function readJsonArtifact(path: string): unknown {
  try {
    return JSON.parse(readFileSync(path, "utf8")) as unknown;
  } catch (error) {
    addCheck(`${path}_valid_json`, false, {
      actual: error instanceof Error ? error.message : String(error),
      expected: "valid JSON artifact",
    });
    return null;
  }
}

function readItems(input: unknown, field: string) {
  if (!isRecord(input) || !Array.isArray(input[field])) {
    return [];
  }

  return input[field].filter(isRecord);
}

function readReceiptStatus(value: unknown): ReceiptItemStatus | null {
  return value === "blocked" ||
    value === "completed" ||
    value === "failed" ||
    value === "pending"
    ? value
    : null;
}

function readItemKey(item: Record<string, unknown>) {
  if (typeof item.pack_rank !== "number" || typeof item.dispatch_id !== "string") {
    return null;
  }

  return `${item.pack_rank}:${item.dispatch_id}`;
}

function countStatuses(
  items: Array<Record<string, unknown>>,
): ReceiptItemStatusCounts {
  const counts: ReceiptItemStatusCounts = {
    blocked: 0,
    completed: 0,
    failed: 0,
    pending: 0,
  };

  for (const item of items) {
    const status = readReceiptStatus(item.receipt_status);
    if (status) {
      counts[status] += 1;
    }
  }

  return counts;
}

function ranksAreContiguous(items: Array<Record<string, unknown>>) {
  return items.every((item, index) => item.pack_rank === index + 1);
}

function uniqueStringCount(items: Array<Record<string, unknown>>, field: string) {
  return new Set(
    items
      .map((item) => item[field])
      .filter((value): value is string => typeof value === "string" && value.length > 0),
  ).size;
}

function readNumber(input: Record<string, unknown>, path: Array<string>) {
  let value: unknown = input;
  for (const key of path) {
    if (!isRecord(value)) {
      return null;
    }
    value = value[key];
  }

  return typeof value === "number" ? value : null;
}

function isIsoDateString(value: unknown) {
  if (typeof value !== "string" || value.length === 0) {
    return false;
  }

  const parsed = Date.parse(value);
  return Number.isFinite(parsed) && value.includes("T");
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function addCheck(
  name: string,
  passed: boolean,
  details?: { actual?: unknown; expected?: unknown },
) {
  checks.push({
    actual: details?.actual,
    expected: details?.expected,
    name,
    status: passed ? "passed" : "failed",
  });
}

function writeReport(
  receiptItems: Array<Record<string, unknown>> | null,
  readyPackItems: Array<Record<string, unknown>> | null,
  overrideItems: Array<Record<string, unknown>>,
) {
  const counts = countStatuses(overrideItems);
  const failures = checks
    .filter((check) => check.status === "failed")
    .map((check) => check.name);
  const report: StatusOverrideReport = {
    artifact_paths: {
      brief_csv: briefCsvPath,
      brief_json: briefPath,
      brief_markdown: briefMarkdownPath,
      csv: artifactCsvPath,
      json: artifactPath,
      markdown: artifactMarkdownPath,
      report_csv: reportCsvPath,
      report_json: reportPath,
      report_markdown: reportMarkdownPath,
      source_execution_receipt: receiptPath,
      source_ready_pack: readyPackPath,
    },
    artifact_path: artifactPath,
    automation_id: automationId,
    checked_at: new Date().toISOString(),
    checks,
    failures,
    next_heartbeat_input: {
      next_artifact: artifactPath,
      next_full_slice:
        "Update openrouter-operator-execution-status-overrides.json with completed/blocked/failed evidence, then regenerate dispatch report and receipt artifacts.",
      priority_queue: [
        `pending_items:${counts.pending}`,
        `completed_items:${counts.completed}`,
        `blocked_items:${counts.blocked}`,
        `failed_items:${counts.failed}`,
        `override_items:${overrideItems.length}`,
      ],
      verification_commands: [
        "./node_modules/.bin/tsx scripts/check-automation-execution-status-overrides.ts",
        "./node_modules/.bin/tsx scripts/build-automation-operator-dispatch-report.ts",
        "./node_modules/.bin/tsx scripts/check-automation-heartbeat-contract.ts",
      ],
    },
    object: "automation_operator_execution_status_overrides_report",
    report_artifact_path: reportPath,
    source_execution_receipt: receiptPath,
    source_ready_pack: readyPackPath,
    status: failures.length > 0 ? "failed" : "passed",
    summary: {
      blocked_items: counts.blocked,
      completed_items: counts.completed,
      failed_items: counts.failed,
      override_items: overrideItems.length,
      pending_items: counts.pending,
      source_receipt_items: receiptItems?.length ?? null,
      source_ready_pack_items: readyPackItems?.length ?? null,
    },
  };
  const brief = buildStatusOverridesBrief(report, overrideItems);

  mkdirSync(dirname(reportPath), { recursive: true });
  writeFileSync(reportPath, `${JSON.stringify(report, null, 2)}\n`);
  writeFileSync(briefPath, `${JSON.stringify(brief, null, 2)}\n`);
  writeFileSync(
    artifactMarkdownPath,
    serializeStatusOverridesMarkdown(report, overrideItems),
  );
  writeFileSync(
    artifactCsvPath,
    serializeStatusOverridesCsv(report, overrideItems),
  );
  writeFileSync(reportMarkdownPath, serializeReportMarkdown(report));
  writeFileSync(reportCsvPath, serializeReportCsv(report));
  writeFileSync(briefMarkdownPath, serializeBriefMarkdown(brief));
  writeFileSync(briefCsvPath, serializeBriefCsv(brief));
  console.log(JSON.stringify(report, null, 2));

  if (report.status === "failed") {
    process.exit(1);
  }
}

function serializeStatusOverridesMarkdown(
  report: StatusOverrideReport,
  overrideItems: Array<Record<string, unknown>>,
) {
  const items = overrideItems
    .map(
      (item) =>
        `${readNumber(item, ["pack_rank"]) ?? ""}. ${readString(item.dispatch_id) ?? "dispatch"} [${readString(item.receipt_status) ?? "unknown"}]\n   - evidence: ${readString(item.evidence_href) ?? ""}\n   - verification: ${readString(item.verification_command) ?? ""}\n   - completed_at: ${readString(item.completed_at) ?? ""}\n   - completion_note: ${readString(item.completion_note) ?? ""}`,
    )
    .join("\n");

  return [
    "# OpenRouter operator execution status overrides",
    "",
    `automation_id: ${report.automation_id}`,
    `checked_at: ${report.checked_at}`,
    `status: ${report.status}`,
    `override_items: ${report.summary.override_items}`,
    `pending_items: ${report.summary.pending_items}`,
    `completed_items: ${report.summary.completed_items}`,
    `blocked_items: ${report.summary.blocked_items}`,
    `failed_items: ${report.summary.failed_items}`,
    `source_execution_receipt: ${report.source_execution_receipt}`,
    "",
    "## Override items",
    items,
    "",
  ].join("\n");
}

function serializeStatusOverridesCsv(
  report: StatusOverrideReport,
  overrideItems: Array<Record<string, unknown>>,
) {
  const rows = [
    [
      "pack_rank",
      "dispatch_id",
      "receipt_status",
      "pending_items",
      "completed_items",
      "blocked_items",
      "failed_items",
      "evidence_href",
      "verification_command",
      "completed_at",
      "completion_note",
      "source_execution_receipt",
    ],
    ...overrideItems.map((item) => [
      String(readNumber(item, ["pack_rank"]) ?? ""),
      readString(item.dispatch_id) ?? "",
      readString(item.receipt_status) ?? "",
      String(report.summary.pending_items),
      String(report.summary.completed_items),
      String(report.summary.blocked_items),
      String(report.summary.failed_items),
      readString(item.evidence_href) ?? "",
      readString(item.verification_command) ?? "",
      readString(item.completed_at) ?? "",
      readString(item.completion_note) ?? "",
      report.source_execution_receipt,
    ]),
  ];

  return rows.map((row) => row.map(csvCell).join(",")).join("\n");
}

function serializeReportMarkdown(report: StatusOverrideReport) {
  const checks = report.checks
    .map((check) => `- ${check.name}: ${check.status}`)
    .join("\n");

  return [
    "# OpenRouter operator execution status overrides report",
    "",
    `automation_id: ${report.automation_id}`,
    `checked_at: ${report.checked_at}`,
    `status: ${report.status}`,
    `override_items: ${report.summary.override_items}`,
    `source_receipt_items: ${report.summary.source_receipt_items ?? ""}`,
    `source_ready_pack_items: ${report.summary.source_ready_pack_items ?? ""}`,
    `failed_checks: ${report.failures.length}`,
    "",
    "## Checks",
    checks,
    "",
    "## Next heartbeat input",
    `next_artifact: ${report.next_heartbeat_input.next_artifact}`,
    `next_full_slice: ${report.next_heartbeat_input.next_full_slice}`,
    "",
  ].join("\n");
}

function serializeReportCsv(report: StatusOverrideReport) {
  const rows = [
    [
      "checked_at",
      "status",
      "check_name",
      "check_status",
      "override_items",
      "source_receipt_items",
      "source_ready_pack_items",
      "next_artifact",
    ],
    ...report.checks.map((check) => [
      report.checked_at,
      report.status,
      check.name,
      check.status,
      String(report.summary.override_items),
      String(report.summary.source_receipt_items ?? ""),
      String(report.summary.source_ready_pack_items ?? ""),
      report.next_heartbeat_input.next_artifact,
    ]),
  ];

  return rows.map((row) => row.map(csvCell).join(",")).join("\n");
}

function buildStatusOverridesBrief(
  report: StatusOverrideReport,
  overrideItems: Array<Record<string, unknown>>,
): StatusOverrideBrief {
  const attentionItems = overrideItems.filter((item) => {
    const status = readReceiptStatus(item.receipt_status);
    return status === "pending" || status === "blocked" || status === "failed";
  });
  const actionSource =
    attentionItems.length > 0
      ? attentionItems
      : overrideItems.filter((item) => readReceiptStatus(item.receipt_status) === "completed");
  const nextActions: StatusOverrideBrief["next_actions"] = actionSource
    .map((item) => {
    const status = readReceiptStatus(item.receipt_status);

      return {
        dispatch_id: readString(item.dispatch_id),
        evidence_href: readString(item.evidence_href),
        expected_output: readString(item.expected_output),
        object: "automation_operator_execution_status_overrides_brief_action",
        pack_rank: readNumber(item, ["pack_rank"]),
        receipt_status: status,
        recommended_action:
          status === "completed" ? "archive_evidence" : "update_execution_status",
        update_command: readString(item.update_command),
        verification_command: readString(item.verification_command),
      };
    });
  const briefStatus =
    report.failures.length > 0
      ? "requires_attention"
      : report.summary.pending_items > 0 ||
          report.summary.blocked_items > 0 ||
          report.summary.failed_items > 0
        ? "ready_to_update"
        : "ready_to_archive";

  return {
    artifact_paths: {
      csv: briefCsvPath,
      json: briefPath,
      markdown: briefMarkdownPath,
      report_json: reportPath,
      status_overrides_json: artifactPath,
    },
    automation_id: automationId,
    brief_artifact_path: briefPath,
    brief_status: briefStatus,
    checked_at: report.checked_at,
    next_actions: nextActions,
    next_heartbeat_input: {
      next_artifact: briefPath,
      next_full_slice:
        briefStatus === "ready_to_archive"
          ? "Archive completed status override evidence, then move to the next operator ready-pack product slice."
          : "Consume the offline status overrides brief, update pending/blocked/failed evidence, and rerun status override verification.",
      priority_queue: [
        `brief_status:${briefStatus}`,
        `next_action_items:${nextActions.length}`,
        `attention_items:${attentionItems.length}`,
        `pending_items:${report.summary.pending_items}`,
        `completed_items:${report.summary.completed_items}`,
        `blocked_items:${report.summary.blocked_items}`,
        `failed_items:${report.summary.failed_items}`,
        ...nextActions
          .slice(0, 13)
          .map(
            (item) =>
              `${item.pack_rank ?? "rank"}:${item.dispatch_id ?? "dispatch"}:${item.receipt_status ?? "unknown"}`,
          ),
      ],
      verification_commands: [
        "./node_modules/.bin/tsx scripts/check-automation-execution-status-overrides.ts",
        "./node_modules/.bin/tsx scripts/check-automation-runtime-preflight.ts",
        "./node_modules/.bin/tsx scripts/check-automation-heartbeat-contract.ts",
      ],
    },
    object: "automation_operator_execution_status_overrides_brief",
    report_artifact_path: reportPath,
    status_overrides_artifact_path: artifactPath,
    summary: {
      ...report.summary,
      attention_items: attentionItems.length,
      next_action_items: nextActions.length,
    },
    support_ticket: {
      evidence_hrefs: [artifactPath, reportPath, briefPath],
      object: "automation_operator_execution_status_overrides_support_ticket",
      queue: "automation_operator_execution_status_overrides",
      recommended_action:
        briefStatus === "ready_to_archive"
          ? "All receipt rows are completed; archive evidence and continue with the next 15-minute operator slice."
          : "Update pending, blocked, or failed receipt rows with completion evidence before refreshing execution receipts.",
      severity: briefStatus === "ready_to_archive" ? "info" : "warning",
      title: `OpenRouter operator execution status overrides brief: ${briefStatus}`,
    },
  };
}

function serializeBriefMarkdown(brief: StatusOverrideBrief) {
  const actions = brief.next_actions
    .map(
      (item) =>
        `${item.pack_rank ?? ""}. ${item.dispatch_id ?? "dispatch"} [${item.receipt_status ?? "unknown"}]\n   - recommended_action: ${item.recommended_action}\n   - evidence: ${item.evidence_href ?? ""}\n   - update_command: ${item.update_command ?? ""}\n   - verification: ${item.verification_command ?? ""}`,
    )
    .join("\n");

  return [
    "# OpenRouter operator execution status overrides brief",
    "",
    `automation_id: ${brief.automation_id}`,
    `checked_at: ${brief.checked_at}`,
    `brief_status: ${brief.brief_status}`,
    `next_action_items: ${brief.summary.next_action_items}`,
    `attention_items: ${brief.summary.attention_items}`,
    `pending_items: ${brief.summary.pending_items}`,
    `completed_items: ${brief.summary.completed_items}`,
    "",
    "## Support ticket",
    `title: ${brief.support_ticket.title}`,
    `severity: ${brief.support_ticket.severity}`,
    `recommended_action: ${brief.support_ticket.recommended_action}`,
    "",
    "## Next actions",
    actions,
    "",
    "## Next heartbeat input",
    `next_artifact: ${brief.next_heartbeat_input.next_artifact}`,
    `next_full_slice: ${brief.next_heartbeat_input.next_full_slice}`,
    "",
  ].join("\n").replace(/[ \t]+$/gm, "");
}

function serializeBriefCsv(brief: StatusOverrideBrief) {
  const rows = [
    [
      "checked_at",
      "brief_status",
      "source_receipt_items",
      "override_items",
      "pending_items",
      "completed_items",
      "attention_items",
      "next_action_items",
      "pack_rank",
      "dispatch_id",
      "receipt_status",
      "recommended_action",
      "evidence_href",
      "update_command",
      "verification_command",
      "next_artifact",
    ],
    ...brief.next_actions.map((item) => [
      brief.checked_at,
      brief.brief_status,
      String(brief.summary.source_receipt_items ?? ""),
      String(brief.summary.override_items),
      String(brief.summary.pending_items),
      String(brief.summary.completed_items),
      String(brief.summary.attention_items),
      String(brief.summary.next_action_items),
      String(item.pack_rank ?? ""),
      item.dispatch_id ?? "",
      item.receipt_status ?? "",
      item.recommended_action,
      item.evidence_href ?? "",
      item.update_command ?? "",
      item.verification_command ?? "",
      brief.next_heartbeat_input.next_artifact,
    ]),
  ];

  return rows.map((row) => row.map(csvCell).join(",")).join("\n");
}

function readString(value: unknown) {
  return typeof value === "string" ? value : null;
}

function csvCell(value: string) {
  return `"${value.replaceAll('"', '""')}"`;
}

main();
