import { readFileSync, writeFileSync } from "node:fs";

const artifactPath =
  ".artifacts/automation/openrouter-operator-execution-status-overrides.json";
const allowedStatuses = ["blocked", "completed", "failed", "pending"] as const;
const usage =
  "Usage: tsx scripts/update-automation-execution-status-overrides.ts (--dispatch-id <id[,id]> | --pack-rank <n[,n]> | --all) --status <pending|completed|blocked|failed> [--note <text>] [--evidence <href>] [--verification-command <command>] [--completed-at <iso>]";

type ReceiptItemStatus = (typeof allowedStatuses)[number];

type StatusOverrideArtifact = {
  generated_at: string;
  object: "automation_operator_execution_status_overrides";
  override_items: Array<StatusOverrideItem>;
  summary: Record<string, number>;
};

type StatusOverrideItem = {
  completed_at: string | null;
  completion_note: string | null;
  dispatch_id: string;
  evidence_href: string;
  object: "automation_operator_execution_status_override_item";
  pack_rank: number;
  receipt_status: ReceiptItemStatus;
  verification_command: string;
};

type UpdateOptions = {
  completedAt: string | null;
  dispatchIds: Set<string> | "all";
  evidenceHref: string | null;
  note: string | null;
  packRanks: Set<number>;
  status: ReceiptItemStatus;
  verificationCommand: string | null;
};

function main() {
  const options = parseArgs(process.argv.slice(2));
  const artifact = readArtifact();
  const updatedItems = artifact.override_items.map((item) =>
    shouldUpdate(item, options) ? updateItem(item, options) : item,
  );
  const updatedCount = updatedItems.filter(
    (item, index) => item !== artifact.override_items[index],
  ).length;

  if (updatedCount === 0) {
    throw new Error(
      `No execution status override items matched. ${usage}`,
    );
  }

  const updatedArtifact: StatusOverrideArtifact = {
    ...artifact,
    generated_at: new Date().toISOString(),
    override_items: updatedItems,
    summary: buildSummary(updatedItems),
  };

  writeFileSync(artifactPath, `${JSON.stringify(updatedArtifact, null, 2)}\n`);
  console.log(
    JSON.stringify(
      {
        artifact_path: artifactPath,
        automation_id: "openrouter",
        object: "automation_operator_execution_status_overrides_update",
        status: "updated",
        summary: {
          ...updatedArtifact.summary,
          updated_items: updatedCount,
        },
        verification_commands: [
          "./node_modules/.bin/tsx scripts/check-automation-execution-status-overrides.ts",
          "./node_modules/.bin/tsx scripts/build-automation-operator-dispatch-report.ts",
        ],
      },
      null,
      2,
    ),
  );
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
  const dispatchIds = updateAll ? "all" : readStringSet(raw.get("dispatch-id"));
  const packRanks = readRankSet(raw.get("pack-rank"));
  if (dispatchIds !== "all" && dispatchIds.size === 0 && packRanks.size === 0) {
    throw new Error(`Select items with --dispatch-id, --pack-rank, or --all. ${usage}`);
  }

  return {
    completedAt: raw.get("completed-at") ?? null,
    dispatchIds,
    evidenceHref: raw.get("evidence") ?? null,
    note: raw.get("note") ?? null,
    packRanks,
    status,
    verificationCommand: raw.get("verification-command") ?? null,
  };
}

function readArtifact(): StatusOverrideArtifact {
  const parsed = JSON.parse(readFileSync(artifactPath, "utf8")) as unknown;
  if (
    !isRecord(parsed) ||
    parsed.object !== "automation_operator_execution_status_overrides" ||
    !Array.isArray(parsed.override_items)
  ) {
    throw new Error(`${artifactPath} is not an execution status overrides artifact.`);
  }

  return {
    ...(parsed as StatusOverrideArtifact),
    override_items: parsed.override_items.map(readOverrideItem),
  };
}

function readOverrideItem(input: unknown): StatusOverrideItem {
  if (!isRecord(input)) {
    throw new Error("Invalid override item: expected object.");
  }

  const status = readStatus(String(input.receipt_status));
  if (
    input.object !== "automation_operator_execution_status_override_item" ||
    typeof input.dispatch_id !== "string" ||
    typeof input.pack_rank !== "number" ||
    typeof input.evidence_href !== "string" ||
    typeof input.verification_command !== "string"
  ) {
    throw new Error("Invalid override item shape.");
  }

  return {
    completed_at:
      typeof input.completed_at === "string" ? input.completed_at : null,
    completion_note:
      typeof input.completion_note === "string" ? input.completion_note : null,
    dispatch_id: input.dispatch_id,
    evidence_href: input.evidence_href,
    object: "automation_operator_execution_status_override_item",
    pack_rank: input.pack_rank,
    receipt_status: status,
    verification_command: input.verification_command,
  };
}

function shouldUpdate(item: StatusOverrideItem, options: UpdateOptions) {
  return (
    options.dispatchIds === "all" ||
    options.dispatchIds.has(item.dispatch_id) ||
    options.packRanks.has(item.pack_rank)
  );
}

function updateItem(
  item: StatusOverrideItem,
  options: UpdateOptions,
): StatusOverrideItem {
  const note = normalizeNote(options.note, options.status);
  const completedAt = normalizeCompletedAt(options.completedAt, options.status);

  return {
    ...item,
    completed_at: completedAt,
    completion_note: note,
    evidence_href: options.evidenceHref ?? item.evidence_href,
    receipt_status: options.status,
    verification_command: options.verificationCommand ?? item.verification_command,
  };
}

function normalizeNote(note: string | null, status: ReceiptItemStatus) {
  if (status === "pending") {
    return null;
  }

  if (!note || note.trim().length === 0) {
    throw new Error(`--note is required when status is ${status}.`);
  }

  return note;
}

function normalizeCompletedAt(
  completedAt: string | null,
  status: ReceiptItemStatus,
) {
  if (status === "pending") {
    return null;
  }

  if (status === "blocked" || status === "failed") {
    return completedAt ?? null;
  }

  return completedAt ?? new Date().toISOString();
}

function buildSummary(items: Array<StatusOverrideItem>) {
  const summary = {
    blocked_items: 0,
    completed_items: 0,
    failed_items: 0,
    override_items: items.length,
    pending_items: 0,
  };

  for (const item of items) {
    if (item.receipt_status === "blocked") summary.blocked_items += 1;
    if (item.receipt_status === "completed") summary.completed_items += 1;
    if (item.receipt_status === "failed") summary.failed_items += 1;
    if (item.receipt_status === "pending") summary.pending_items += 1;
  }

  return summary;
}

function readStatus(value: unknown): ReceiptItemStatus {
  if (allowedStatuses.includes(value as ReceiptItemStatus)) {
    return value as ReceiptItemStatus;
  }

  throw new Error(
    `Invalid --status ${String(value)}. Expected one of ${allowedStatuses.join(", ")}.`,
  );
}

function readStringSet(value: string | undefined) {
  return new Set(
    (value ?? "")
      .split(",")
      .map((item) => item.trim())
      .filter(Boolean),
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

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

main();
