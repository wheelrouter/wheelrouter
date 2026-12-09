import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

const artifactPath =
  ".artifacts/automation/openrouter-runtime-remediation-status.json";
const updateReportPath =
  ".artifacts/automation/openrouter-runtime-remediation-status-update-report.json";
const updateReportMarkdownPath =
  ".artifacts/automation/openrouter-runtime-remediation-status-update-report.md";
const updateReportCsvPath =
  ".artifacts/automation/openrouter-runtime-remediation-status-update-report.csv";
const allowedStatuses = ["blocked", "completed", "failed", "pending"] as const;
const usage =
  "Usage: tsx scripts/update-automation-runtime-remediation-status.ts (--rank <n[,n]> | --all) --status <pending|completed|blocked|failed> [--note <text>] [--evidence <href>] [--verification-command <command>] [--completed-at <iso>]";

type RemediationStatus = (typeof allowedStatuses)[number];

type RuntimeRemediationStatusArtifact = {
  generated_at: string;
  object: "automation_runtime_remediation_status";
  status_items: Array<RuntimeRemediationStatusItem>;
  summary: Record<string, number>;
};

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

type UpdateOptions = {
  completedAt: string | null;
  evidenceHref: string | null;
  note: string | null;
  ranks: Set<number> | "all";
  status: RemediationStatus;
  verificationCommand: string | null;
};

type UpdateReport = {
  artifact_paths: {
    csv: typeof updateReportCsvPath;
    json: typeof updateReportPath;
    markdown: typeof updateReportMarkdownPath;
    status_artifact: typeof artifactPath;
  };
  automation_id: "openrouter";
  checked_at: string;
  next_heartbeat_input: {
    next_artifact: typeof artifactPath;
    priority_queue: Array<string>;
    verification_commands: Array<string>;
  };
  object: "automation_runtime_remediation_status_update_report";
  status: "updated";
  summary: ReturnType<typeof buildSummary> & {
    updated_items: number;
  };
  updated_items: Array<{
    check_name: string;
    evidence_href: string;
    new_status: RemediationStatus;
    old_status: RemediationStatus;
    remediation_rank: number;
    verification_command: string;
  }>;
};

function main() {
  const options = parseArgs(process.argv.slice(2));
  const artifact = readArtifact();
  const previousItems = artifact.status_items;
  const updatedItems = artifact.status_items.map((item) =>
    shouldUpdate(item, options) ? updateItem(item, options) : item,
  );
  const updatedCount = updatedItems.filter(
    (item, index) => item !== artifact.status_items[index],
  ).length;

  if (updatedCount === 0) {
    throw new Error(`No runtime remediation status items matched. ${usage}`);
  }

  const updatedArtifact: RuntimeRemediationStatusArtifact = {
    ...artifact,
    generated_at: new Date().toISOString(),
    status_items: updatedItems,
    summary: buildSummary(updatedItems),
  };

  writeFileSync(artifactPath, `${JSON.stringify(updatedArtifact, null, 2)}\n`);
  const report = buildUpdateReport(previousItems, updatedItems, updatedCount);
  writeText(updateReportPath, `${JSON.stringify(report, null, 2)}\n`);
  writeText(updateReportMarkdownPath, serializeUpdateReportMarkdown(report));
  writeText(updateReportCsvPath, serializeUpdateReportCsv(report));
  console.log(JSON.stringify(report, null, 2));
}

function parseArgs(args: Array<string>): UpdateOptions {
  const raw = new Map<string, string>();
  let updateAll = false;

  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index];

    if (arg === "--all") {
      updateAll = true;
      continue;
    }

    if (!arg.startsWith("--")) {
      throw new Error(`Unexpected argument: ${arg}`);
    }

    const value = args[index + 1];
    if (!value || value.startsWith("--")) {
      throw new Error(`Missing value for ${arg}`);
    }

    raw.set(arg.slice(2), value);
    index += 1;
  }

  const status = readStatus(raw.get("status"));
  const ranks = updateAll ? "all" : readRankSet(raw.get("rank"));
  if (ranks !== "all" && ranks.size === 0) {
    throw new Error(`Select items with --rank or --all. ${usage}`);
  }

  return {
    completedAt: raw.get("completed-at") ?? null,
    evidenceHref: raw.get("evidence") ?? null,
    note: raw.get("note") ?? null,
    ranks,
    status,
    verificationCommand: raw.get("verification-command") ?? null,
  };
}

function readArtifact(): RuntimeRemediationStatusArtifact {
  const parsed = JSON.parse(readFileSync(artifactPath, "utf8")) as unknown;
  if (
    !isRecord(parsed) ||
    parsed.object !== "automation_runtime_remediation_status" ||
    !Array.isArray(parsed.status_items)
  ) {
    throw new Error(`${artifactPath} is not a runtime remediation status artifact.`);
  }

  return {
    ...(parsed as RuntimeRemediationStatusArtifact),
    status_items: parsed.status_items.map(readStatusItem),
  };
}

function readStatusItem(input: unknown): RuntimeRemediationStatusItem {
  if (!isRecord(input)) {
    throw new Error("Invalid runtime remediation status item: expected object.");
  }

  const status = readStatus(String(input.remediation_status));
  if (
    input.object !== "automation_runtime_remediation_status_item" ||
    typeof input.action !== "string" ||
    typeof input.can_execute_offline !== "boolean" ||
    typeof input.check_name !== "string" ||
    typeof input.evidence_href !== "string" ||
    typeof input.expected_signal !== "string" ||
    typeof input.phase !== "string" ||
    typeof input.remediation_rank !== "number" ||
    typeof input.status_note !== "string" ||
    typeof input.update_command !== "string" ||
    typeof input.verification_command !== "string"
  ) {
    throw new Error("Invalid runtime remediation status item shape.");
  }

  return {
    action: input.action,
    can_execute_offline: input.can_execute_offline,
    check_name: input.check_name,
    completed_at:
      typeof input.completed_at === "string" ? input.completed_at : null,
    evidence_href: input.evidence_href,
    expected_signal: input.expected_signal,
    object: "automation_runtime_remediation_status_item",
    phase: input.phase,
    remediation_rank: input.remediation_rank,
    remediation_status: status,
    status_note: input.status_note,
    update_command: input.update_command,
    verification_command: input.verification_command,
  };
}

function shouldUpdate(
  item: RuntimeRemediationStatusItem,
  options: UpdateOptions,
) {
  return options.ranks === "all" || options.ranks.has(item.remediation_rank);
}

function updateItem(
  item: RuntimeRemediationStatusItem,
  options: UpdateOptions,
): RuntimeRemediationStatusItem {
  const note = normalizeNote(options.note, options.status);
  const completedAt = normalizeCompletedAt(options.completedAt, options.status);

  return {
    ...item,
    completed_at: completedAt,
    evidence_href: options.evidenceHref ?? item.evidence_href,
    remediation_status: options.status,
    status_note: note,
    verification_command: options.verificationCommand ?? item.verification_command,
  };
}

function normalizeNote(note: string | null, status: RemediationStatus) {
  if (status === "pending") {
    return "Pending operator evidence.";
  }

  if (!note || note.trim().length === 0) {
    throw new Error(`--note is required when status is ${status}.`);
  }

  return note;
}

function normalizeCompletedAt(
  completedAt: string | null,
  status: RemediationStatus,
) {
  if (status === "pending") {
    return null;
  }

  if (status === "blocked" || status === "failed") {
    return completedAt ?? null;
  }

  return completedAt ?? new Date().toISOString();
}

function buildSummary(items: Array<RuntimeRemediationStatusItem>) {
  const summary = {
    blocked_items: 0,
    completed_items: 0,
    failed_items: 0,
    offline_executable_items: 0,
    pending_items: 0,
    runtime_required_items: 0,
    status_items: items.length,
  };

  for (const item of items) {
    if (item.remediation_status === "blocked") summary.blocked_items += 1;
    if (item.remediation_status === "completed") summary.completed_items += 1;
    if (item.remediation_status === "failed") summary.failed_items += 1;
    if (item.remediation_status === "pending") summary.pending_items += 1;
    if (item.can_execute_offline) {
      summary.offline_executable_items += 1;
    } else {
      summary.runtime_required_items += 1;
    }
  }

  return summary;
}

function buildUpdateReport(
  previousItems: Array<RuntimeRemediationStatusItem>,
  updatedItems: Array<RuntimeRemediationStatusItem>,
  updatedCount: number,
): UpdateReport {
  const changedItems = updatedItems
    .map((item, index) => ({
      item,
      previous: previousItems[index],
    }))
    .filter(({ item, previous }) => item !== previous)
    .map(({ item, previous }) => ({
      check_name: item.check_name,
      evidence_href: item.evidence_href,
      new_status: item.remediation_status,
      old_status: previous.remediation_status,
      remediation_rank: item.remediation_rank,
      verification_command: item.verification_command,
    }));

  return {
    artifact_paths: {
      csv: updateReportCsvPath,
      json: updateReportPath,
      markdown: updateReportMarkdownPath,
      status_artifact: artifactPath,
    },
    automation_id: "openrouter",
    checked_at: new Date().toISOString(),
    next_heartbeat_input: {
      next_artifact: artifactPath,
      priority_queue: changedItems.map(
        (item) =>
          `${item.remediation_rank}:${item.old_status}->${item.new_status}:${item.check_name}`,
      ),
      verification_commands: [
        "./node_modules/.bin/tsx scripts/check-automation-runtime-remediation-status.ts",
        "./node_modules/.bin/tsx scripts/check-automation-runtime-preflight.ts",
        "git diff --check",
      ],
    },
    object: "automation_runtime_remediation_status_update_report",
    status: "updated",
    summary: {
      ...buildSummary(updatedItems),
      updated_items: updatedCount,
    },
    updated_items: changedItems,
  };
}

function serializeUpdateReportMarkdown(report: UpdateReport) {
  const lines = [
    "# Runtime Remediation Status Update Report",
    "",
    `- Object: \`${report.object}\``,
    `- Updated items: ${report.summary.updated_items}`,
    `- Pending: ${report.summary.pending_items}`,
    `- Completed: ${report.summary.completed_items}`,
    `- Blocked: ${report.summary.blocked_items}`,
    `- Failed: ${report.summary.failed_items}`,
    "",
    "| Rank | Check | Old | New | Evidence | Verification |",
    "| ---: | --- | --- | --- | --- | --- |",
    ...report.updated_items.map(
      (item) =>
        `| ${item.remediation_rank} | \`${escapeMarkdown(item.check_name)}\` | ${item.old_status} | ${item.new_status} | \`${escapeMarkdown(item.evidence_href)}\` | \`${escapeMarkdown(item.verification_command)}\` |`,
    ),
  ];

  return `${lines.join("\n")}\n`;
}

function serializeUpdateReportCsv(report: UpdateReport) {
  return [
    [
      "checked_at",
      "remediation_rank",
      "check_name",
      "old_status",
      "new_status",
      "evidence_href",
      "verification_command",
    ],
    ...report.updated_items.map((item) => [
      report.checked_at,
      item.remediation_rank,
      item.check_name,
      item.old_status,
      item.new_status,
      item.evidence_href,
      item.verification_command,
    ]),
  ]
    .map((row) => row.map(formatCsvCell).join(","))
    .join("\n")
    .concat("\n");
}

function readStatus(value: unknown): RemediationStatus {
  if (allowedStatuses.includes(value as RemediationStatus)) {
    return value as RemediationStatus;
  }

  throw new Error(
    `Invalid --status ${String(value)}. Expected one of ${allowedStatuses.join(", ")}.`,
  );
}

function readRankSet(value: string | undefined) {
  return new Set(
    (value ?? "")
      .split(",")
      .map((item) => Number(item.trim()))
      .filter((item) => Number.isInteger(item) && item > 0),
  );
}

function writeText(path: string, value: string) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, value);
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

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

main();
