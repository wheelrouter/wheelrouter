import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

const automationId = "openrouter";
const cadence = "FREQ=MINUTELY;INTERVAL=15";
const checklistPath =
  ".artifacts/automation/openrouter-operator-checklist.jsonl";
const reportPath =
  ".artifacts/automation/openrouter-operator-checklist-report.json";
const dispatchPath = ".artifacts/automation/openrouter-operator-dispatch.json";
const dispatchMarkdownPath =
  ".artifacts/automation/openrouter-operator-dispatch.md";
const dispatchJsonlPath =
  ".artifacts/automation/openrouter-operator-dispatch.jsonl";

type ChecklistItem = {
  can_execute_now: boolean;
  category: string;
  evidence_href: string;
  expected_output: Array<string>;
  item: string;
  next_api: string;
  next_entrypoint_url: string;
  operator_action: string;
  owner_hint: string;
  rank: number;
  required: boolean;
  status: "blocked" | "done" | "ready";
  status_reason: string;
  verification_command: string;
};

type DispatchItem = {
  acceptance: Array<string>;
  dispatch_id: string;
  entrypoint_url: string;
  evidence_href: string;
  lane: string;
  next_api: string;
  operator_action: string;
  owner_hint: string;
  rank: number;
  source_rank: number;
  source_item: string;
  status: "blocked" | "queued";
  status_reason: string;
  verification_command: string;
};

type DispatchPlan = {
  artifact_paths: {
    json: typeof dispatchPath;
    jsonl: typeof dispatchJsonlPath;
    markdown: typeof dispatchMarkdownPath;
    source_checklist_jsonl: typeof checklistPath;
    source_report: typeof reportPath;
  };
  automation_id: typeof automationId;
  cadence: typeof cadence;
  dispatch_items: Array<DispatchItem>;
  generated_at: string;
  lanes: Array<{
    first_rank: number;
    lane: string;
    owner_hints: Array<string>;
    queued_items: number;
    verification_commands: Array<string>;
  }>;
  next_heartbeat_input: {
    current_risks: Array<string>;
    next_artifact: typeof dispatchPath;
    next_entrypoint_url: string;
    priority_queue: Array<string>;
    ready_dispatch_count: number;
    verification_commands: Array<string>;
  };
  object: "automation_operator_dispatch_plan";
  report_status: "passed";
  summary: {
    blocked_items: number;
    queued_items: number;
    ready_items: number;
    total_items: number;
  };
  work_mode: "full_15_minute_product_slice";
};

function main() {
  const { header, items } = readChecklist();
  const report = readReport();

  const readyItems = items.filter(
    (item) => item.status === "ready" && item.can_execute_now,
  );
  const blockedItems = items.filter((item) => item.status === "blocked");
  const dispatchItems = readyItems.map(toDispatchItem);
  const plan: DispatchPlan = {
    artifact_paths: {
      json: dispatchPath,
      jsonl: dispatchJsonlPath,
      markdown: dispatchMarkdownPath,
      source_checklist_jsonl: checklistPath,
      source_report: reportPath,
    },
    automation_id: automationId,
    cadence,
    dispatch_items: dispatchItems,
    generated_at: new Date().toISOString(),
    lanes: buildLanes(dispatchItems),
    next_heartbeat_input: {
      current_risks: readStringArray(
        readNested(header, ["next_heartbeat_input", "current_risks"]),
      ),
      next_artifact: dispatchPath,
      next_entrypoint_url: "/support",
      priority_queue: dispatchItems
        .slice(0, 50)
        .map((item) => `${item.dispatch_id}: ${item.source_item}`),
      ready_dispatch_count: dispatchItems.length,
      verification_commands: uniqueStrings([
        "./node_modules/.bin/tsx scripts/check-automation-operator-jsonl.ts",
        "./node_modules/.bin/tsx scripts/build-automation-operator-dispatch.ts",
        ...dispatchItems.map((item) => item.verification_command),
      ]).slice(0, 12),
    },
    object: "automation_operator_dispatch_plan",
    report_status: "passed",
    summary: {
      blocked_items: blockedItems.length,
      queued_items: dispatchItems.length,
      ready_items: readyItems.length,
      total_items: items.length,
    },
    work_mode: "full_15_minute_product_slice",
  };

  assertPlan(plan, report, header);
  writeArtifacts(plan);
  console.log(JSON.stringify(plan, null, 2));
}

function readChecklist() {
  if (!existsSync(checklistPath)) {
    throw new Error(
      `Missing ${checklistPath}; run ./node_modules/.bin/tsx scripts/check-automation-work-order-parity.ts first.`,
    );
  }

  const objects = readFileSync(checklistPath, "utf8")
    .trim()
    .split(/\r?\n/)
    .filter(Boolean)
    .map((line, index) => {
      try {
        return JSON.parse(line) as unknown;
      } catch (error) {
        throw new Error(`Invalid JSONL at line ${index + 1}: ${String(error)}`);
      }
    });
  const header = requireRecord(objects[0], "operator checklist JSONL header");
  const items = objects
    .slice(1)
    .map((value, index) =>
      normalizeChecklistItem(
        requireRecord(value, `operator checklist item ${index + 1}`),
      ),
    );

  if (header.object !== "billing_support_operator_checklist_jsonl_header") {
    throw new Error("Operator checklist JSONL header object mismatch.");
  }

  if (header.automation_id !== automationId || header.cadence !== cadence) {
    throw new Error(
      "Operator checklist JSONL automation id or cadence mismatch.",
    );
  }

  return { header, items };
}

function readReport() {
  if (!existsSync(reportPath)) {
    throw new Error(
      `Missing ${reportPath}; run ./node_modules/.bin/tsx scripts/check-automation-operator-jsonl.ts first.`,
    );
  }

  const report = requireRecord(
    JSON.parse(readFileSync(reportPath, "utf8")) as unknown,
    "operator JSONL report",
  );

  if (
    report.object !== "automation_operator_jsonl_report" ||
    report.status !== "passed"
  ) {
    throw new Error("Operator JSONL report must pass before dispatch.");
  }

  return report;
}

function normalizeChecklistItem(item: Record<string, unknown>): ChecklistItem {
  const status = item.status;

  if (status !== "ready" && status !== "blocked" && status !== "done") {
    throw new Error(`Unsupported operator checklist status: ${String(status)}`);
  }

  return {
    can_execute_now: item.can_execute_now === true,
    category: readRequiredString(item.category, "category"),
    evidence_href: readRequiredString(item.evidence_href, "evidence_href"),
    expected_output: readRequiredStringArray(
      item.expected_output,
      "expected_output",
    ),
    item: readRequiredString(item.item, "item"),
    next_api: readRequiredString(item.next_api, "next_api"),
    next_entrypoint_url: readRequiredString(
      item.next_entrypoint_url,
      "next_entrypoint_url",
    ),
    operator_action: readRequiredString(
      item.operator_action,
      "operator_action",
    ),
    owner_hint: readRequiredString(item.owner_hint, "owner_hint"),
    rank: readRequiredNumber(item.rank, "rank"),
    required: item.required === true,
    status,
    status_reason: readRequiredString(item.status_reason, "status_reason"),
    verification_command: readRequiredString(
      item.verification_command,
      "verification_command",
    ),
  };
}

function toDispatchItem(item: ChecklistItem, index: number): DispatchItem {
  const queueRank = index + 1;

  return {
    acceptance: item.expected_output,
    dispatch_id: `openrouter-dispatch-${String(queueRank).padStart(2, "0")}`,
    entrypoint_url: item.next_entrypoint_url,
    evidence_href: item.evidence_href,
    lane: readLane(item.category),
    next_api: item.next_api,
    operator_action: item.operator_action,
    owner_hint: item.owner_hint,
    rank: queueRank,
    source_rank: item.rank,
    source_item: item.item,
    status: "queued",
    status_reason: item.status_reason,
    verification_command: item.verification_command,
  };
}

function buildLanes(items: Array<DispatchItem>): DispatchPlan["lanes"] {
  const lanes = new Map<string, Array<DispatchItem>>();

  for (const item of items) {
    lanes.set(item.lane, [...(lanes.get(item.lane) ?? []), item]);
  }

  return [...lanes.entries()]
    .map(([lane, laneItems]) => ({
      first_rank: Math.min(...laneItems.map((item) => item.rank)),
      lane,
      owner_hints: uniqueStrings(laneItems.map((item) => item.owner_hint)),
      queued_items: laneItems.length,
      verification_commands: uniqueStrings(
        laneItems.map((item) => item.verification_command),
      ),
    }))
    .sort((left, right) => left.first_rank - right.first_rank);
}

function assertPlan(
  plan: DispatchPlan,
  report: Record<string, unknown>,
  header: Record<string, unknown>,
) {
  const reportSummary = requireRecord(
    report.summary,
    "operator report summary",
  );
  const headerSummary = requireRecord(
    header.summary,
    "operator checklist header summary",
  );
  const headerReady = readRequiredNumber(
    headerSummary.ready_items,
    "header ready_items",
  );
  const reportReady = readRequiredNumber(
    reportSummary.ready_items,
    "ready_items",
  );
  const reportExecutable = readRequiredNumber(
    reportSummary.executable_items,
    "executable_items",
  );

  if (plan.summary.queued_items < 50) {
    throw new Error("Dispatch plan requires at least 50 queued items.");
  }

  if (plan.summary.queued_items !== headerReady) {
    throw new Error(
      "Dispatch queued count must match JSONL header ready count.",
    );
  }

  if (reportReady !== reportExecutable) {
    throw new Error(
      "Operator JSONL report ready count must match executable item count.",
    );
  }

  if (!ranksAreContiguous(plan.dispatch_items)) {
    throw new Error("Dispatch item ranks must be contiguous.");
  }

  if (plan.lanes.length < 5) {
    throw new Error("Dispatch plan should preserve cross-functional lanes.");
  }
}

function writeArtifacts(plan: DispatchPlan) {
  mkdirSync(dirname(dispatchPath), { recursive: true });
  writeFileSync(dispatchPath, `${JSON.stringify(plan, null, 2)}\n`);
  writeFileSync(dispatchMarkdownPath, serializeMarkdown(plan));
  writeFileSync(dispatchJsonlPath, serializeJsonl(plan));
}

function serializeMarkdown(plan: DispatchPlan) {
  const lines = [
    "# OpenRouter Automation Operator Dispatch",
    "",
    `- Automation: ${plan.automation_id}`,
    `- Cadence: ${plan.cadence}`,
    `- Queued: ${plan.summary.queued_items}`,
    `- Blocked: ${plan.summary.blocked_items}`,
    `- Next artifact: ${plan.artifact_paths.json}`,
    "",
    "## Lanes",
    "",
    ...plan.lanes.map(
      (lane) =>
        `- ${lane.lane}: ${lane.queued_items} queued; verify with ${lane.verification_commands.join(" | ")}`,
    ),
    "",
    "## Dispatch Queue",
    "",
    ...plan.dispatch_items.map(
      (item) =>
        `${item.rank}. ${item.dispatch_id} [${item.lane}] source#${item.source_rank} ${item.source_item} -> ${item.verification_command}`,
    ),
    "",
  ];

  return `${lines.join("\n")}\n`;
}

function serializeJsonl(plan: DispatchPlan) {
  const header = {
    automation_id: plan.automation_id,
    cadence: plan.cadence,
    object: "automation_operator_dispatch_header",
    summary: plan.summary,
  };
  const rows = plan.dispatch_items.map((item) => ({
    ...item,
    automation_id: plan.automation_id,
    cadence: plan.cadence,
    object: "automation_operator_dispatch_item",
  }));

  return `${[header, ...rows].map((row) => JSON.stringify(row)).join("\n")}\n`;
}

function readLane(category: string) {
  const map: Record<string, string> = {
    api_contract: "api-contract",
    automation_manifest: "automation-manifest",
    diagnosis: "diagnosis",
    handoff: "handoff",
    openapi: "openapi-contract",
    product_behavior: "product-behavior",
    smoke: "smoke",
    source_contract: "source-contract",
    support_export: "support-export",
    typescript: "typescript",
  };

  return map[category] ?? "product-ops";
}

function ranksAreContiguous(items: Array<DispatchItem>) {
  return items.every((item, index) => item.rank === index + 1);
}

function uniqueStrings(values: Array<string>) {
  return [...new Set(values.filter((value) => value.trim().length > 0))];
}

function readStringArray(value: unknown) {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === "string")
    : [];
}

function readRequiredString(value: unknown, name: string) {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new Error(`Expected non-empty string for ${name}.`);
  }

  return value;
}

function readRequiredStringArray(value: unknown, name: string) {
  const items = readStringArray(value);

  if (items.length === 0) {
    throw new Error(`Expected non-empty string array for ${name}.`);
  }

  return items;
}

function readRequiredNumber(value: unknown, name: string) {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw new Error(`Expected finite number for ${name}.`);
  }

  return value;
}

function readNested(value: Record<string, unknown>, path: Array<string>) {
  let current: unknown = value;

  for (const segment of path) {
    if (!isRecord(current)) {
      return undefined;
    }

    current = current[segment];
  }

  return current;
}

function requireRecord(value: unknown, name: string): Record<string, unknown> {
  if (!isRecord(value)) {
    throw new Error(`Expected object for ${name}.`);
  }

  return value;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

main();
