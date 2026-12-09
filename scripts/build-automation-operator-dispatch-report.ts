import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

const automationId = "openrouter";
const cadence = "FREQ=MINUTELY;INTERVAL=15";
const dispatchPath = ".artifacts/automation/openrouter-operator-dispatch.json";
const dispatchMarkdownPath =
  ".artifacts/automation/openrouter-operator-dispatch.md";
const dispatchJsonlPath =
  ".artifacts/automation/openrouter-operator-dispatch.jsonl";
const reportPath =
  ".artifacts/automation/openrouter-operator-dispatch-report.json";
const reportMarkdownPath =
  ".artifacts/automation/openrouter-operator-dispatch-report.md";
const reportCsvPath =
  ".artifacts/automation/openrouter-operator-dispatch-report.csv";
const readyPackPath =
  ".artifacts/automation/openrouter-operator-ready-pack.json";
const readyPackMarkdownPath =
  ".artifacts/automation/openrouter-operator-ready-pack.md";
const readyPackCsvPath =
  ".artifacts/automation/openrouter-operator-ready-pack.csv";
const readyPackReportPath =
  ".artifacts/automation/openrouter-operator-ready-pack-report.json";
const readyPackReportMarkdownPath =
  ".artifacts/automation/openrouter-operator-ready-pack-report.md";
const readyPackReportCsvPath =
  ".artifacts/automation/openrouter-operator-ready-pack-report.csv";
const executionReceiptPath =
  ".artifacts/automation/openrouter-operator-execution-receipt.json";
const executionReceiptMarkdownPath =
  ".artifacts/automation/openrouter-operator-execution-receipt.md";
const executionReceiptCsvPath =
  ".artifacts/automation/openrouter-operator-execution-receipt.csv";
const executionStatusOverridesPath =
  ".artifacts/automation/openrouter-operator-execution-status-overrides.json";
const executionStatusOverridesMarkdownPath =
  ".artifacts/automation/openrouter-operator-execution-status-overrides.md";
const executionStatusOverridesCsvPath =
  ".artifacts/automation/openrouter-operator-execution-status-overrides.csv";
const executionStatusOverridesBriefPath =
  ".artifacts/automation/openrouter-operator-execution-status-overrides-brief.json";
const executionStatusOverridesBriefMarkdownPath =
  ".artifacts/automation/openrouter-operator-execution-status-overrides-brief.md";
const executionStatusOverridesBriefCsvPath =
  ".artifacts/automation/openrouter-operator-execution-status-overrides-brief.csv";

type ReceiptItemStatus = "blocked" | "completed" | "failed" | "pending";

type DispatchPlan = {
  artifact_paths?: Record<string, unknown>;
  automation_id?: string;
  cadence?: string;
  dispatch_items?: Array<Record<string, unknown>>;
  lanes?: Array<Record<string, unknown>>;
  next_heartbeat_input?: Record<string, unknown>;
  object?: string;
  report_status?: string;
  summary?: Record<string, unknown>;
  work_mode?: string;
};

type DispatchReport = {
  artifact_paths: {
    csv: string;
    execution_receipt: string;
    execution_receipt_csv: string;
    execution_receipt_markdown: string;
    execution_status_overrides: string;
    execution_status_overrides_brief: string;
    execution_status_overrides_brief_csv: string;
    execution_status_overrides_brief_markdown: string;
    execution_status_overrides_csv: string;
    execution_status_overrides_markdown: string;
    json: string;
    markdown: string;
    source_dispatch: string;
    source_dispatch_jsonl: string;
    source_dispatch_markdown: string;
  };
  automation_id: typeof automationId;
  cadence: typeof cadence;
  generated_at: string;
  lane_summaries: Array<DispatchReportLane>;
  next_heartbeat_input: {
    current_risks: Array<string>;
    next_api: string;
    next_artifact: string;
    next_csv_artifact: string;
    next_entrypoint_url: string;
    next_full_slice: string;
    next_markdown_artifact: string;
    priority_queue: Array<string>;
    ready_dispatch_count: number;
    verification_commands: Array<string>;
  };
  object: "automation_operator_dispatch_report";
  report_status: "passed";
  risks: Array<DispatchReportRisk>;
  source_object: "automation_operator_dispatch_plan";
  summary: {
    blocked_items: number;
    blocked_ratio: number;
    executable_lane_count: number;
    lane_count: number;
    queued_items: number;
    ready_items: number;
    ready_ratio: number;
    total_items: number;
    verification_command_count: number;
  };
  verification_matrix: Array<DispatchReportVerification>;
  work_mode: "full_15_minute_product_slice";
};

type OperatorReadyPack = {
  artifact_paths: {
    csv: string;
    json: string;
    markdown: string;
    source_dispatch: string;
    source_dispatch_report: string;
  };
  automation_id: typeof automationId;
  cadence: typeof cadence;
  execution_items: Array<Record<string, unknown>>;
  generated_at: string;
  next_heartbeat_input: DispatchReport["next_heartbeat_input"];
  object: "automation_operator_ready_pack";
  risks: Array<DispatchReportRisk>;
  selected_lanes: Array<DispatchReportLane>;
  summary: {
    blocked_items: number;
    first_dispatch_id: string | null;
    first_lane: string | null;
    lane_count: number;
    minimum_meaningful_items: 50;
    packed_items: number;
    queued_items: number;
    ready_ratio: number;
    total_items: number;
  };
  verification_matrix: Array<DispatchReportVerification>;
  work_mode: "full_15_minute_product_slice";
};

type OperatorReadyPackReport = {
  artifact_paths: {
    csv: string;
    json: string;
    markdown: string;
    source_ready_pack: string;
  };
  automation_id: typeof automationId;
  cadence: typeof cadence;
  direct_closeout_batch_coverage: {
    entrypoints: Array<{
      dispatch_id: string | null;
      evidence_href: string | null;
      object: "automation_operator_ready_pack_report_direct_closeout_batch_entrypoint";
      pack_rank: number;
    }>;
    object: "automation_operator_ready_pack_report_direct_closeout_batch_coverage";
    packed_items: number;
    required_formats: Array<
      | "data-dashboard-api-key-limit-readiness"
      | "key_limit_summary"
      | "key_limit_support"
    >;
  };
  generated_at: string;
  lane_coverage: Array<Record<string, unknown>>;
  next_heartbeat_input: DispatchReport["next_heartbeat_input"];
  object: "automation_operator_ready_pack_report";
  report_status: "passed" | "failed";
  risks: Array<DispatchReportRisk>;
  summary: {
    acceptance_checks: number;
    blocked_items: number;
    failed_checks: number;
    minimum_meaningful_items: 50;
    packed_items: number;
    remaining_ready_items: number;
    total_items: number;
    verification_command_count: number;
  };
  verification_coverage: Array<Record<string, unknown>>;
  work_mode: "full_15_minute_product_slice";
};

type OperatorExecutionReceipt = {
  artifact_paths: {
    csv: string;
    json: string;
    markdown: string;
    status_overrides: string;
    source_ready_pack: string;
    source_ready_pack_report: string;
  };
  automation_id: typeof automationId;
  cadence: typeof cadence;
  generated_at: string;
  next_heartbeat_input: DispatchReport["next_heartbeat_input"];
  object: "automation_operator_execution_receipt";
  receipt_items: Array<OperatorExecutionReceiptItem>;
  receipt_status: "blocked" | "completed" | "failed" | "mixed" | "pending";
  risks: Array<DispatchReportRisk>;
  source_object: "automation_operator_ready_pack";
  summary: {
    blocked_items: number;
    completed_items: number;
    failed_items: number;
    filter_receipt_item_status: "all" | ReceiptItemStatus;
    filtered_items: number;
    pending_items: number;
    ready_pack_report_status: OperatorReadyPackReport["report_status"];
    receipt_items: number;
    source_receipt_items: number;
    verification_command_count: number;
  };
  verification_matrix: Array<DispatchReportVerification>;
  work_mode: "full_15_minute_product_slice";
};

type OperatorExecutionReceiptItem = {
  completed_at: string | null;
  completion_note: string | null;
  dispatch_id: string | null;
  effective_evidence_href: string | null;
  evidence_href: string | null;
  expected_output: string | null;
  lane: string | null;
  object: "automation_operator_execution_receipt_item";
  operator_action: string | null;
  override_evidence_href: string | null;
  owner_hint: string | null;
  pack_rank: number;
  receipt_status: ReceiptItemStatus;
  source_evidence_href: string | null;
  source_item: string | null;
  verification_command: string | null;
};

type OperatorExecutionStatusOverrides = {
  artifact_paths: {
    brief: string;
    brief_csv: string;
    brief_markdown: string;
    csv: string;
    json: string;
    markdown: string;
    source_execution_receipt: string;
    source_ready_pack: string;
  };
  automation_id: typeof automationId;
  cadence: typeof cadence;
  generated_at: string;
  object: "automation_operator_execution_status_overrides";
  override_items: Array<OperatorExecutionStatusOverrideItem>;
  summary: {
    blocked_items: number;
    completed_items: number;
    failed_items: number;
    override_items: number;
    pending_items: number;
  };
};

type OperatorExecutionStatusOverridesBrief = {
  artifact_paths: {
    csv: string;
    json: string;
    markdown: string;
    report_json: string;
    status_overrides_json: string;
  };
  automation_id: typeof automationId;
  brief_artifact_path: string;
  brief_status: "ready_to_archive" | "ready_to_update";
  checked_at: string;
  next_actions: Array<{
    dispatch_id: string | null;
    evidence_href: string | null;
    object: "automation_operator_execution_status_overrides_brief_action";
    pack_rank: number;
    receipt_status: ReceiptItemStatus;
    recommended_action: "archive_evidence" | "update_execution_status";
    update_command: string | null;
    verification_command: string | null;
  }>;
  next_heartbeat_input: {
    next_artifact: string;
    next_full_slice: string;
    priority_queue: Array<string>;
    verification_commands: Array<string>;
  };
  object: "automation_operator_execution_status_overrides_brief";
  report_artifact_path: string;
  status_overrides_artifact_path: string;
  summary: OperatorExecutionStatusOverrides["summary"] & {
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

type OperatorExecutionStatusOverrideItem = {
  completed_at: string | null;
  completion_note: string | null;
  dispatch_id: string | null;
  evidence_href: string | null;
  object: "automation_operator_execution_status_override_item";
  pack_rank: number;
  receipt_status: ReceiptItemStatus;
  verification_command: string | null;
};

type DispatchReportLane = {
  dispatch_ids: Array<string>;
  evidence_hrefs: Array<string>;
  first_rank: number;
  lane: string;
  next_api: string | null;
  object: "automation_operator_dispatch_report_lane";
  owner_hints: Array<string>;
  queued_items: number;
  recommended_action: string;
  source_ranks: Array<number>;
  verification_commands: Array<string>;
};

type DispatchReportVerification = {
  command: string;
  dispatch_ids: Array<string>;
  expected_signal: string;
  lanes: Array<string>;
  object: "automation_operator_dispatch_report_verification";
  rank: number;
};

type DispatchReportRisk = {
  mitigation: string;
  object: "automation_operator_dispatch_report_risk";
  rank: number;
  risk: string;
};

function main() {
  ensureDispatchArtifact();

  const dispatch = parseDispatchPlan(readFileSync(dispatchPath, "utf8"));
  const report = buildReport(dispatch);
  const readyPack = buildReadyPack(report, dispatch);
  const readyPackReport = buildReadyPackReport(readyPack);
  const statusOverrides = readExecutionStatusOverrides(readyPack);
  const executionReceipt = buildExecutionReceipt(
    readyPack,
    readyPackReport,
    statusOverrides,
  );
  const nextStatusOverrides = buildExecutionStatusOverrides(executionReceipt);
  const statusOverridesBrief =
    buildExecutionStatusOverridesBrief(nextStatusOverrides);

  assertReport(report, dispatch);
  assertReadyPack(readyPack);
  assertReadyPackReport(readyPackReport);
  assertExecutionReceipt(executionReceipt);
  assertExecutionStatusOverrides(nextStatusOverrides, executionReceipt);
  assertExecutionStatusOverridesBrief(
    statusOverridesBrief,
    nextStatusOverrides,
  );
  writeArtifacts(
    report,
    readyPack,
    readyPackReport,
    executionReceipt,
    nextStatusOverrides,
    statusOverridesBrief,
  );

  console.log(JSON.stringify(report, null, 2));
}

function ensureDispatchArtifact() {
  if (existsSync(dispatchPath)) {
    return;
  }

  const result = spawnSync(
    "./node_modules/.bin/tsx",
    ["scripts/build-automation-operator-dispatch.ts"],
    {
      encoding: "utf8",
      env: process.env,
      timeout: 12_000,
    },
  );

  if (result.status !== 0 || !existsSync(dispatchPath)) {
    throw new Error(
      `Could not build source operator dispatch artifact. stderr=${result.stderr.trim()}`,
    );
  }
}

function parseDispatchPlan(source: string): DispatchPlan {
  const parsed = JSON.parse(source) as unknown;

  if (!isRecord(parsed)) {
    throw new Error("Operator dispatch artifact must be a JSON object.");
  }

  return parsed;
}

function buildReport(dispatch: DispatchPlan): DispatchReport {
  const dispatchItems = readArray(dispatch.dispatch_items);
  const laneSummaries = buildLaneSummaries(dispatchItems);
  const verificationMatrix = buildVerificationMatrix(laneSummaries);
  const risks = buildRisks(dispatch);
  const readyItems = readNumber(dispatch.summary?.ready_items);
  const blockedItems = readNumber(dispatch.summary?.blocked_items);
  const queuedItems = readNumber(dispatch.summary?.queued_items);
  const totalItems = readyItems + blockedItems;
  const firstLaneNextApi = readString(laneSummaries[0]?.next_api) ?? reportPath;

  return {
    artifact_paths: {
      csv: reportCsvPath,
      execution_receipt: executionReceiptPath,
      execution_receipt_csv: executionReceiptCsvPath,
      execution_receipt_markdown: executionReceiptMarkdownPath,
      execution_status_overrides: executionStatusOverridesPath,
      execution_status_overrides_brief: executionStatusOverridesBriefPath,
      execution_status_overrides_brief_csv:
        executionStatusOverridesBriefCsvPath,
      execution_status_overrides_brief_markdown:
        executionStatusOverridesBriefMarkdownPath,
      execution_status_overrides_csv: executionStatusOverridesCsvPath,
      execution_status_overrides_markdown: executionStatusOverridesMarkdownPath,
      json: reportPath,
      markdown: reportMarkdownPath,
      source_dispatch:
        readString(dispatch.artifact_paths?.json) ?? dispatchPath,
      source_dispatch_jsonl:
        readString(dispatch.artifact_paths?.jsonl) ?? dispatchJsonlPath,
      source_dispatch_markdown:
        readString(dispatch.artifact_paths?.markdown) ?? dispatchMarkdownPath,
    },
    automation_id: automationId,
    cadence,
    generated_at: new Date().toISOString(),
    lane_summaries: laneSummaries,
    next_heartbeat_input: {
      current_risks: readStringArray(
        dispatch.next_heartbeat_input?.current_risks,
      ),
      next_api: firstLaneNextApi,
      next_artifact: readyPackPath,
      next_csv_artifact: reportCsvPath,
      next_entrypoint_url:
        readString(dispatch.next_heartbeat_input?.next_entrypoint_url) ??
        "/support",
      next_full_slice:
        "Consume operator-ready-pack when runtime is available, fall back to openrouter-operator-ready-pack.json offline, then complete API/server/UI/OpenAPI/check coverage before emitting the next structured input.",
      next_markdown_artifact: reportMarkdownPath,
      priority_queue: laneSummaries.map(
        (lane) =>
          `${lane.lane}: ${lane.queued_items} queued items starting at rank ${lane.first_rank}`,
      ),
      ready_dispatch_count: queuedItems,
      verification_commands: uniqueStrings([
        ...verificationMatrix.map((item) => item.command),
        "./node_modules/.bin/tsx scripts/build-automation-operator-dispatch-report.ts",
        ...readStringArray(
          dispatch.next_heartbeat_input?.verification_commands,
        ),
      ]),
    },
    object: "automation_operator_dispatch_report",
    report_status: "passed",
    risks,
    source_object: "automation_operator_dispatch_plan",
    summary: {
      blocked_items: blockedItems,
      blocked_ratio: ratio(blockedItems, totalItems),
      executable_lane_count: laneSummaries.filter(
        (lane) => lane.queued_items > 0,
      ).length,
      lane_count: laneSummaries.length,
      queued_items: queuedItems,
      ready_items: readyItems,
      ready_ratio: ratio(readyItems, totalItems),
      total_items: totalItems,
      verification_command_count: verificationMatrix.length,
    },
    verification_matrix: verificationMatrix,
    work_mode: "full_15_minute_product_slice",
  };
}

function buildReadyPack(
  report: DispatchReport,
  dispatch: DispatchPlan,
): OperatorReadyPack {
  const dispatchItems = readArray(dispatch.dispatch_items).slice(0, 50);
  const stabilityEvidenceItems = buildReadyPackStabilityEvidenceItems(
    report.generated_at,
  );
  const executionItems = [
    ...stabilityEvidenceItems,
    ...dispatchItems.map((item, index) => ({
      object: "automation_operator_ready_pack_item",
      pack_rank: stabilityEvidenceItems.length + index + 1,
      dispatch_id: readString(item.dispatch_id),
      lane: readString(item.lane),
      source_rank: readNumber(item.source_rank),
      source_item: readString(item.source_item),
      operator_action: readString(item.operator_action),
      expected_output: readString(item.expected_output),
      evidence_href: readString(item.evidence_href),
      verification_command: readString(item.verification_command),
      owner_hint: readString(item.owner_hint),
      acceptance: readStringArray(item.acceptance),
    })),
  ];
  const selectedLanes = report.lane_summaries.slice(0, 5);
  const firstDispatchId =
    readString(dispatchItems[0]?.dispatch_id) ??
    selectedLanes[0]?.dispatch_ids[0] ??
    null;

  return {
    artifact_paths: {
      csv: readyPackCsvPath,
      json: readyPackPath,
      markdown: readyPackMarkdownPath,
      source_dispatch: dispatchPath,
      source_dispatch_report: reportPath,
    },
    automation_id: automationId,
    cadence,
    execution_items: executionItems,
    generated_at: report.generated_at,
    next_heartbeat_input: {
      ...report.next_heartbeat_input,
      next_api:
        "/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=review_budget&format=operator-ready-pack&work_item_status=ready",
      next_artifact: readyPackPath,
      next_csv_artifact: readyPackCsvPath,
      next_full_slice:
        "Consume this ready pack first, execute execution_items in order, keep runtime blockers explicit, then regenerate ready-pack and dispatch report artifacts.",
      next_markdown_artifact: readyPackMarkdownPath,
      priority_queue: dispatchItems.map(
        (item, index) =>
          `${stabilityEvidenceItems.length + index + 1}:${readString(item.dispatch_id) ?? "dispatch"}:${readString(item.lane) ?? "lane"}`,
      ),
    },
    object: "automation_operator_ready_pack",
    risks: report.risks,
    selected_lanes: selectedLanes,
    summary: {
      blocked_items: report.summary.blocked_items,
      first_dispatch_id: firstDispatchId,
      first_lane: selectedLanes[0]?.lane ?? null,
      lane_count: report.summary.lane_count,
      minimum_meaningful_items: 50,
      packed_items: executionItems.length,
      queued_items: report.summary.queued_items,
      ready_ratio: report.summary.ready_ratio,
      total_items: report.summary.total_items,
    },
    verification_matrix: report.verification_matrix,
    work_mode: report.work_mode,
  };
}

function buildReadyPackStabilityEvidenceItems(
  generatedAt: string,
): Array<Record<string, unknown>> {
  return [
    {
      object: "automation_operator_ready_pack_item",
      pack_rank: 1,
      check_name: "production_build_artifact_check",
      dispatch_id: "stability-production-build-artifact",
      lane: "stability_gate",
      source_rank: 0,
      source_item:
        "Verify production build/Nitro artifact before consuming provider-routing parity work.",
      operator_action:
        "Run production build artifact contract and attach Nitro node-server evidence.",
      expected_output:
        "production_build_artifact_check passes with node-server preset, Nitro framework, server/index.mjs, and public assets.",
      evidence_href: ".output/nitro.json",
      verification_command:
        "./node_modules/.bin/tsx scripts/check-production-build-artifacts.ts",
      owner_hint: "Build Guardian",
      acceptance: [
        "production_build_artifact_check.status is passed",
        "nitro_manifest.preset is node-server",
        "nitro_manifest.server_entry is server/index.mjs",
      ],
      generated_at: generatedAt,
    },
    {
      object: "automation_operator_ready_pack_item",
      pack_rank: 2,
      check_name: "self_managed_first_success_controlled_provider",
      dispatch_id: "stability-self-managed-first-success",
      lane: "stability_gate",
      source_rank: 0,
      source_item:
        "Verify API key to chat first-success with self-managed app and controlled provider fixture.",
      operator_action:
        "Run controlled first-success smoke and attach backend generation/activity/billing evidence.",
      expected_output:
        "personal_first_success_smoke passes with fixture-openai provider_request_id, generation metadata, activity summary, billing ledger, key status, and zero runtime blockers.",
      evidence_href:
        ".artifacts/automation/openrouter-personal-first-success-smoke.json",
      verification_command:
        "./node_modules/.bin/tsx scripts/smoke/personal-first-success-controlled-provider.ts",
      owner_hint: "Chat and Playground Owner",
      acceptance: [
        "controlled_provider_fixture.enabled is true",
        "post_success_evidence.status is verified",
        "runtime_blockers is empty",
      ],
      generated_at: generatedAt,
    },
  ];
}

function buildReadyPackReport(
  readyPack: OperatorReadyPack,
): OperatorReadyPackReport {
  const laneCounts = new Map<string, number>();
  const verificationCounts = new Map<string, number>();

  for (const item of readyPack.execution_items) {
    const lane = readString(item.lane) ?? "unassigned";
    const command = readString(item.verification_command) ?? "unverified";
    laneCounts.set(lane, (laneCounts.get(lane) ?? 0) + 1);
    verificationCounts.set(command, (verificationCounts.get(command) ?? 0) + 1);
  }

  const failedChecks = [
    readyPack.execution_items.length >= 50,
    readyPack.selected_lanes.length >= 5,
    readyPack.verification_matrix.length > 0,
    readyPack.next_heartbeat_input.next_api.includes(
      "format=operator-ready-pack",
    ),
  ].filter((passed) => !passed).length;
  const directCloseoutBatchEntries = readyPack.execution_items
    .filter((item) =>
      [
        "data-dashboard-api-key-limit-readiness",
        "key_limit_summary",
        "key_limit_support",
      ].some((marker) => JSON.stringify(item).includes(marker)),
    )
    .map((item) => ({
      dispatch_id: readString(item.dispatch_id),
      evidence_href: readString(item.evidence_href),
      object:
        "automation_operator_ready_pack_report_direct_closeout_batch_entrypoint" as const,
      pack_rank: readNumber(item.pack_rank),
    }));

  return {
    artifact_paths: {
      csv: readyPackReportCsvPath,
      json: readyPackReportPath,
      markdown: readyPackReportMarkdownPath,
      source_ready_pack: readyPackPath,
    },
    automation_id: automationId,
    cadence,
    direct_closeout_batch_coverage: {
      entrypoints: directCloseoutBatchEntries,
      object:
        "automation_operator_ready_pack_report_direct_closeout_batch_coverage",
      packed_items: directCloseoutBatchEntries.length,
      required_formats: [
        "key_limit_summary",
        "data-dashboard-api-key-limit-readiness",
        "key_limit_support",
      ],
    },
    generated_at: readyPack.generated_at,
    lane_coverage: Array.from(laneCounts.entries()).map(
      ([lane, packedItems], index) => ({
        object: "automation_operator_ready_pack_report_lane",
        rank: index + 1,
        lane,
        packed_items: packedItems,
      }),
    ),
    next_heartbeat_input: {
      ...readyPack.next_heartbeat_input,
      next_api:
        "/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=review_budget&format=operator-ready-pack-report&work_item_status=ready",
      next_artifact: readyPackReportPath,
      next_csv_artifact: readyPackReportCsvPath,
      next_full_slice:
        "Consume ready-pack-report first to verify the previous pack, then execute remaining ready-pack items and regenerate all operator artifacts.",
      next_markdown_artifact: readyPackReportMarkdownPath,
      priority_queue: [
        `report_status:${failedChecks === 0 ? "passed" : "failed"}`,
        `packed_items:${readyPack.execution_items.length}`,
        `remaining_ready_items:${Math.max(readyPack.summary.queued_items - readyPack.execution_items.length, 0)}`,
        ...readyPack.next_heartbeat_input.priority_queue.slice(0, 17),
      ],
    },
    object: "automation_operator_ready_pack_report",
    report_status: failedChecks === 0 ? "passed" : "failed",
    risks: readyPack.risks,
    summary: {
      acceptance_checks: 4,
      blocked_items: readyPack.summary.blocked_items,
      failed_checks: failedChecks,
      minimum_meaningful_items: 50,
      packed_items: readyPack.execution_items.length,
      remaining_ready_items: Math.max(
        readyPack.summary.queued_items - readyPack.execution_items.length,
        0,
      ),
      total_items: readyPack.summary.total_items,
      verification_command_count: verificationCounts.size,
    },
    verification_coverage: Array.from(verificationCounts.entries()).map(
      ([command, packedItems], index) => ({
        object: "automation_operator_ready_pack_report_verification",
        rank: index + 1,
        command,
        packed_items: packedItems,
      }),
    ),
    work_mode: readyPack.work_mode,
  };
}

function buildExecutionReceipt(
  readyPack: OperatorReadyPack,
  readyPackReport: OperatorReadyPackReport,
  statusOverrides: OperatorExecutionStatusOverrides,
): OperatorExecutionReceipt {
  const overridesByKey = buildStatusOverrideIndex(statusOverrides);
  const receiptItems = readyPack.execution_items.map((item) => {
    const packRank = readNumber(item.pack_rank);
    const dispatchId = readString(item.dispatch_id);
    const override =
      overridesByKey.get(statusOverrideKey(packRank, dispatchId)) ??
      overridesByKey.get(statusOverrideKey(packRank, null));
    const receiptStatus = override?.receipt_status ?? "pending";
    const sourceEvidenceHref = readString(item.evidence_href);
    const overrideEvidenceHref = readString(override?.evidence_href);
    const effectiveEvidenceHref = overrideEvidenceHref ?? sourceEvidenceHref;

    return {
      completed_at:
        receiptStatus === "pending" ? null : (override?.completed_at ?? null),
      completion_note:
        receiptStatus === "pending"
          ? null
          : (override?.completion_note ??
            `Marked ${receiptStatus} by ${executionStatusOverridesPath}`),
      dispatch_id: dispatchId,
      effective_evidence_href: effectiveEvidenceHref,
      evidence_href: effectiveEvidenceHref,
      expected_output: readString(item.expected_output),
      lane: readString(item.lane),
      object: "automation_operator_execution_receipt_item" as const,
      operator_action: readString(item.operator_action),
      override_evidence_href: overrideEvidenceHref,
      owner_hint: readString(item.owner_hint),
      pack_rank: packRank,
      receipt_status: receiptStatus,
      source_evidence_href: sourceEvidenceHref,
      source_item: readString(item.source_item),
      verification_command:
        readString(override?.verification_command) ??
        readString(item.verification_command),
    };
  });
  const verificationCommands = uniqueStrings(
    receiptItems.map((item) => item.verification_command),
  );
  const receiptStatusCounts = countReceiptStatuses(receiptItems);
  const receiptStatus = summarizeReceiptStatus(receiptStatusCounts);

  return {
    artifact_paths: {
      csv: executionReceiptCsvPath,
      json: executionReceiptPath,
      markdown: executionReceiptMarkdownPath,
      status_overrides: executionStatusOverridesPath,
      source_ready_pack: readyPackPath,
      source_ready_pack_report: readyPackReportPath,
    },
    automation_id: automationId,
    cadence,
    generated_at: readyPackReport.generated_at,
    next_heartbeat_input: {
      ...readyPackReport.next_heartbeat_input,
      next_artifact: executionReceiptPath,
      next_csv_artifact: executionReceiptCsvPath,
      next_full_slice:
        "Consume execution receipt first, update openrouter-operator-execution-status-overrides.json with completed/blocked/failed evidence, then regenerate ready-pack-report and execution-receipt artifacts.",
      next_markdown_artifact: executionReceiptMarkdownPath,
      priority_queue: [
        `receipt_status:${receiptStatus}`,
        "receipt_item_status:all",
        `pending_items:${receiptStatusCounts.pending}`,
        `completed_items:${receiptStatusCounts.completed}`,
        `blocked_items:${receiptStatusCounts.blocked}`,
        `failed_items:${receiptStatusCounts.failed}`,
        `status_overrides:${executionStatusOverridesPath}`,
        `filtered_items:${receiptItems.length}`,
        ...receiptItems
          .filter((item) => item.receipt_status === "pending")
          .slice(0, 14)
          .map(
            (item) =>
              `${item.pack_rank}:${item.dispatch_id ?? "dispatch"}:${item.lane ?? "lane"}`,
          ),
      ],
    },
    object: "automation_operator_execution_receipt",
    receipt_items: receiptItems,
    receipt_status: receiptStatus,
    risks: readyPack.risks,
    source_object: "automation_operator_ready_pack",
    summary: {
      blocked_items: receiptStatusCounts.blocked,
      completed_items: receiptStatusCounts.completed,
      failed_items: receiptStatusCounts.failed,
      filter_receipt_item_status: "all",
      filtered_items: receiptItems.length,
      pending_items: receiptStatusCounts.pending,
      ready_pack_report_status: readyPackReport.report_status,
      receipt_items: receiptItems.length,
      source_receipt_items: receiptItems.length,
      verification_command_count: verificationCommands.length,
    },
    verification_matrix: readyPack.verification_matrix,
    work_mode: readyPack.work_mode,
  };
}

function readExecutionStatusOverrides(
  readyPack: OperatorReadyPack,
): OperatorExecutionStatusOverrides {
  if (!existsSync(executionStatusOverridesPath)) {
    return buildPendingStatusOverrides(readyPack);
  }

  const parsed = JSON.parse(
    readFileSync(executionStatusOverridesPath, "utf8"),
  ) as unknown;

  if (!isRecord(parsed)) {
    throw new Error(
      "Execution status overrides artifact must be a JSON object.",
    );
  }

  const overrideItems = readArray(parsed.override_items).map((item) => ({
    completed_at: readString(item.completed_at),
    completion_note: readString(item.completion_note),
    dispatch_id: readString(item.dispatch_id),
    evidence_href: readString(item.evidence_href),
    object: "automation_operator_execution_status_override_item" as const,
    pack_rank: readNumber(item.pack_rank),
    receipt_status: readReceiptStatus(item.receipt_status),
    verification_command: readString(item.verification_command),
  }));
  const normalized = buildExecutionStatusOverridesFromItems(
    overrideItems,
    readString(parsed.generated_at) ?? new Date().toISOString(),
  );

  if (normalized.summary.override_items === 0) {
    return buildPendingStatusOverrides(readyPack);
  }

  return normalized;
}

function buildPendingStatusOverrides(
  readyPack: OperatorReadyPack,
): OperatorExecutionStatusOverrides {
  return buildExecutionStatusOverridesFromItems(
    readyPack.execution_items.map((item) => ({
      completed_at: null,
      completion_note: null,
      dispatch_id: readString(item.dispatch_id),
      evidence_href: readString(item.evidence_href),
      object: "automation_operator_execution_status_override_item" as const,
      pack_rank: readNumber(item.pack_rank),
      receipt_status: "pending" as const,
      verification_command: readString(item.verification_command),
    })),
    readyPack.generated_at,
  );
}

function buildExecutionStatusOverrides(
  receipt: OperatorExecutionReceipt,
): OperatorExecutionStatusOverrides {
  return buildExecutionStatusOverridesFromItems(
    receipt.receipt_items.map((item) => ({
      completed_at: item.completed_at,
      completion_note: item.completion_note,
      dispatch_id: item.dispatch_id,
      evidence_href: item.evidence_href,
      object: "automation_operator_execution_status_override_item" as const,
      pack_rank: item.pack_rank,
      receipt_status: item.receipt_status,
      verification_command: item.verification_command,
    })),
    receipt.generated_at,
  );
}

function buildExecutionStatusOverridesFromItems(
  overrideItems: Array<OperatorExecutionStatusOverrideItem>,
  generatedAt: string,
): OperatorExecutionStatusOverrides {
  const counts = countReceiptStatuses(overrideItems);

  return {
    artifact_paths: {
      brief: executionStatusOverridesBriefPath,
      brief_csv: executionStatusOverridesBriefCsvPath,
      brief_markdown: executionStatusOverridesBriefMarkdownPath,
      csv: executionStatusOverridesCsvPath,
      json: executionStatusOverridesPath,
      markdown: executionStatusOverridesMarkdownPath,
      source_execution_receipt: executionReceiptPath,
      source_ready_pack: readyPackPath,
    },
    automation_id: automationId,
    cadence,
    generated_at: generatedAt,
    object: "automation_operator_execution_status_overrides",
    override_items: overrideItems,
    summary: {
      blocked_items: counts.blocked,
      completed_items: counts.completed,
      failed_items: counts.failed,
      override_items: overrideItems.length,
      pending_items: counts.pending,
    },
  };
}

function buildExecutionStatusOverridesBrief(
  overrides: OperatorExecutionStatusOverrides,
): OperatorExecutionStatusOverridesBrief {
  const attentionItems = overrides.override_items.filter(
    (item) =>
      item.receipt_status === "pending" ||
      item.receipt_status === "blocked" ||
      item.receipt_status === "failed",
  );
  const actionSource =
    attentionItems.length > 0
      ? [
          ...attentionItems,
          ...overrides.override_items.filter(
            (item) => item.receipt_status === "completed",
          ),
        ]
      : overrides.override_items;
  const nextActions = actionSource.slice(0, 50).map((item) => ({
    dispatch_id: item.dispatch_id,
    evidence_href: item.evidence_href,
    object:
      "automation_operator_execution_status_overrides_brief_action" as const,
    pack_rank: item.pack_rank,
    receipt_status: item.receipt_status,
    recommended_action:
      item.receipt_status === "completed"
        ? ("archive_evidence" as const)
        : ("update_execution_status" as const),
    update_command:
      item.receipt_status === "completed"
        ? null
        : `./node_modules/.bin/tsx scripts/update-automation-execution-status-overrides.ts --pack-rank ${item.pack_rank} --status completed --note "Completed from heartbeat evidence."`,
    verification_command: item.verification_command,
  }));
  const briefStatus =
    attentionItems.length > 0 ? "ready_to_update" : "ready_to_archive";

  return {
    artifact_paths: {
      csv: executionStatusOverridesBriefCsvPath,
      json: executionStatusOverridesBriefPath,
      markdown: executionStatusOverridesBriefMarkdownPath,
      report_json: reportPath,
      status_overrides_json: executionStatusOverridesPath,
    },
    automation_id: automationId,
    brief_artifact_path: executionStatusOverridesBriefPath,
    brief_status: briefStatus,
    checked_at: overrides.generated_at,
    next_actions: nextActions,
    next_heartbeat_input: {
      next_artifact: executionStatusOverridesBriefPath,
      next_full_slice:
        briefStatus === "ready_to_update"
          ? "Use the brief to update pending, blocked, or failed receipt statuses with concrete evidence, then rerun dispatch-report and status-overrides checks."
          : "Archive completed receipt evidence, keep the brief linked from dispatch-report, then consume the next ready-pack slice.",
      priority_queue: [
        `brief_status:${briefStatus}`,
        `next_action_items:${nextActions.length}`,
        `attention_items:${attentionItems.length}`,
        `pending_items:${overrides.summary.pending_items}`,
        `completed_items:${overrides.summary.completed_items}`,
        `blocked_items:${overrides.summary.blocked_items}`,
        `failed_items:${overrides.summary.failed_items}`,
        ...nextActions
          .slice(0, 13)
          .map(
            (item) =>
              `${item.pack_rank}:${item.dispatch_id ?? "dispatch"}:${item.receipt_status}`,
          ),
      ],
      verification_commands: uniqueStrings(
        nextActions.map((item) => item.verification_command),
      ),
    },
    object: "automation_operator_execution_status_overrides_brief",
    report_artifact_path: reportPath,
    status_overrides_artifact_path: executionStatusOverridesPath,
    summary: {
      ...overrides.summary,
      attention_items: attentionItems.length,
      next_action_items: nextActions.length,
    },
    support_ticket: {
      evidence_hrefs: uniqueStrings(
        nextActions.map((item) => item.evidence_href),
      ),
      object: "automation_operator_execution_status_overrides_support_ticket",
      queue: "automation_operator_execution_status_overrides",
      recommended_action:
        briefStatus === "ready_to_update"
          ? "Update pending receipt statuses with fresh heartbeat evidence before the next 15-minute run."
          : "Archive completed receipt evidence and move to the next ready-pack slice.",
      severity: attentionItems.length > 0 ? "warning" : "info",
      title: "OpenRouter operator execution status overrides brief",
    },
  };
}

function buildStatusOverrideIndex(
  statusOverrides: OperatorExecutionStatusOverrides,
) {
  const index = new Map<string, OperatorExecutionStatusOverrideItem>();

  for (const item of statusOverrides.override_items) {
    index.set(statusOverrideKey(item.pack_rank, item.dispatch_id), item);
  }

  return index;
}

function statusOverrideKey(packRank: number, dispatchId: string | null) {
  return `${packRank}:${dispatchId ?? ""}`;
}

function countReceiptStatuses(
  items: Array<{ receipt_status: ReceiptItemStatus }>,
) {
  return items.reduce(
    (counts, item) => ({
      ...counts,
      [item.receipt_status]: counts[item.receipt_status] + 1,
    }),
    { blocked: 0, completed: 0, failed: 0, pending: 0 },
  );
}

function summarizeReceiptStatus(
  counts: ReturnType<typeof countReceiptStatuses>,
): OperatorExecutionReceipt["receipt_status"] {
  if (counts.pending === 0 && counts.blocked === 0 && counts.failed === 0) {
    return "completed";
  }

  if (counts.completed === 0 && counts.blocked === 0 && counts.failed === 0) {
    return "pending";
  }

  if (counts.completed === 0 && counts.pending === 0 && counts.failed === 0) {
    return "blocked";
  }

  if (counts.completed === 0 && counts.pending === 0 && counts.blocked === 0) {
    return "failed";
  }

  return "mixed";
}

function readReceiptStatus(value: unknown): ReceiptItemStatus {
  return value === "blocked" ||
    value === "completed" ||
    value === "failed" ||
    value === "pending"
    ? value
    : "pending";
}

function buildLaneSummaries(
  dispatchItems: Array<Record<string, unknown>>,
): Array<DispatchReportLane> {
  const lanes = new Map<string, Array<Record<string, unknown>>>();

  for (const item of dispatchItems) {
    const lane = readString(item.lane) ?? "unassigned";
    lanes.set(lane, [...(lanes.get(lane) ?? []), item]);
  }

  return Array.from(lanes.entries())
    .map(([lane, items]) => {
      const sourceRanks = items.map((item) => readNumber(item.source_rank));

      return {
        dispatch_ids: uniqueStrings(
          items.map(
            (item) => readString(item.dispatch_id) ?? readString(item.id),
          ),
        ),
        evidence_hrefs: uniqueStrings(
          items.map(
            (item) =>
              readString(item.evidence_href) ?? readString(item.evidence),
          ),
        ),
        first_rank: Math.min(...sourceRanks),
        lane,
        next_api: readString(items[0]?.next_api),
        object: "automation_operator_dispatch_report_lane" as const,
        owner_hints: uniqueStrings(
          items.map((item) => readString(item.owner_hint)),
        ),
        queued_items: items.length,
        recommended_action: readRecommendedAction(lane, items),
        source_ranks: sourceRanks,
        verification_commands: uniqueStrings(
          items.map((item) => readString(item.verification_command)),
        ),
      };
    })
    .sort((left, right) => left.first_rank - right.first_rank);
}

function buildVerificationMatrix(
  lanes: Array<DispatchReportLane>,
): Array<DispatchReportVerification> {
  const grouped = new Map<
    string,
    { dispatchIds: Array<string>; lanes: Array<string> }
  >();

  for (const lane of lanes) {
    for (const command of lane.verification_commands) {
      const current = grouped.get(command) ?? { dispatchIds: [], lanes: [] };
      current.dispatchIds.push(...lane.dispatch_ids);
      current.lanes.push(lane.lane);
      grouped.set(command, current);
    }
  }

  return Array.from(grouped.entries())
    .map(([command, value], index) => ({
      command,
      dispatch_ids: uniqueStrings(value.dispatchIds),
      expected_signal:
        "Command exits 0 or reports a structured runtime blocker.",
      lanes: uniqueStrings(value.lanes),
      object: "automation_operator_dispatch_report_verification" as const,
      rank: index + 1,
    }))
    .sort((left, right) => left.rank - right.rank);
}

function buildRisks(dispatch: DispatchPlan): Array<DispatchReportRisk> {
  const currentRisks = readStringArray(
    dispatch.next_heartbeat_input?.current_risks,
  );

  return currentRisks.map((risk, index) => ({
    mitigation:
      "Keep consuming offline work-order, operator checklist, dispatch, and dispatch report artifacts until runtime smoke is available.",
    object: "automation_operator_dispatch_report_risk" as const,
    rank: index + 1,
    risk,
  }));
}

function readRecommendedAction(
  lane: string,
  items: Array<Record<string, unknown>>,
) {
  const firstAction = readString(items[0]?.operator_action);

  if (firstAction) {
    return firstAction;
  }

  return `Complete the ${lane} dispatch lane and rerun its verification command.`;
}

function assertReport(report: DispatchReport, dispatch: DispatchPlan) {
  const failures: Array<string> = [];

  if (dispatch.object !== "automation_operator_dispatch_plan") {
    failures.push(
      "source dispatch object must be automation_operator_dispatch_plan",
    );
  }

  if (dispatch.automation_id !== automationId || dispatch.cadence !== cadence) {
    failures.push("source dispatch automation id and cadence must match");
  }

  if (report.summary.queued_items < 50) {
    failures.push("report must retain 50+ queued dispatch items");
  }

  if (report.summary.lane_count < 5) {
    failures.push("report must keep at least five dispatch lanes");
  }

  if (report.verification_matrix.length < 3) {
    failures.push("report must expose at least three verification commands");
  }

  if (
    !report.artifact_paths.json.endsWith(
      "openrouter-operator-dispatch-report.json",
    ) ||
    !report.artifact_paths.markdown.endsWith(
      "openrouter-operator-dispatch-report.md",
    ) ||
    !report.artifact_paths.csv.endsWith(
      "openrouter-operator-dispatch-report.csv",
    ) ||
    !report.artifact_paths.execution_receipt.endsWith(
      "openrouter-operator-execution-receipt.json",
    ) ||
    !report.artifact_paths.execution_receipt_markdown.endsWith(
      "openrouter-operator-execution-receipt.md",
    ) ||
    !report.artifact_paths.execution_receipt_csv.endsWith(
      "openrouter-operator-execution-receipt.csv",
    ) ||
    !report.artifact_paths.execution_status_overrides_brief.endsWith(
      "openrouter-operator-execution-status-overrides-brief.json",
    ) ||
    !report.artifact_paths.execution_status_overrides_brief_markdown.endsWith(
      "openrouter-operator-execution-status-overrides-brief.md",
    ) ||
    !report.artifact_paths.execution_status_overrides_brief_csv.endsWith(
      "openrouter-operator-execution-status-overrides-brief.csv",
    )
  ) {
    failures.push(
      "report artifact paths must use dispatch-report and execution-receipt filenames",
    );
  }

  if (
    report.lane_summaries.some(
      (lane) =>
        lane.queued_items < 1 ||
        lane.dispatch_ids.length !== lane.queued_items ||
        lane.evidence_hrefs.length < 1 ||
        lane.source_ranks.length !== lane.queued_items ||
        !Number.isFinite(lane.first_rank),
    )
  ) {
    failures.push(
      "each lane summary must contain dispatch ids, evidence hrefs, ranks, and queued items",
    );
  }

  if (failures.length > 0) {
    throw new Error(failures.join("\n"));
  }
}

function assertReadyPack(pack: OperatorReadyPack) {
  const failures: Array<string> = [];

  if (pack.execution_items.length < 50) {
    failures.push("ready pack must retain at least 50 execution items");
  }

  if (
    !pack.next_heartbeat_input.next_api.includes("format=operator-ready-pack")
  ) {
    failures.push("ready pack next_api must point to operator-ready-pack");
  }

  if (pack.selected_lanes.length < 5) {
    failures.push("ready pack must include the first five selected lanes");
  }

  if (
    !JSON.stringify(pack).includes("key_limit_summary") ||
    !JSON.stringify(pack).includes("key_limit_support") ||
    !JSON.stringify(pack).includes("data-dashboard-api-key-limit-readiness")
  ) {
    failures.push(
      "ready pack must include the API-key limit readiness support handoff",
    );
  }

  if (
    !JSON.stringify(pack).includes("production_build_artifact_check") ||
    !JSON.stringify(pack).includes(".output/nitro.json") ||
    !JSON.stringify(pack).includes(
      "self_managed_first_success_controlled_provider",
    ) ||
    !JSON.stringify(pack).includes(
      "openrouter-personal-first-success-smoke.json",
    )
  ) {
    failures.push(
      "ready pack must include production build and self-managed first-success stability evidence",
    );
  }

  if (failures.length > 0) {
    throw new Error(failures.join("\n"));
  }
}

function assertReadyPackReport(report: OperatorReadyPackReport) {
  const failures: Array<string> = [];

  if (report.report_status !== "passed") {
    failures.push("ready pack report must pass acceptance checks");
  }

  if (!report.next_heartbeat_input.next_api.includes("operator-ready-pack")) {
    failures.push("ready pack report next_api must remain in ready-pack flow");
  }

  if (report.lane_coverage.length < 5) {
    failures.push("ready pack report must include lane coverage");
  }

  if (
    report.direct_closeout_batch_coverage.packed_items < 3 ||
    !report.direct_closeout_batch_coverage.entrypoints.some((item) =>
      item.evidence_href?.includes("/api/keys"),
    ) ||
    !report.direct_closeout_batch_coverage.entrypoints.some((item) =>
      item.evidence_href?.includes("/dashboard#api-keys"),
    ) ||
    !report.direct_closeout_batch_coverage.entrypoints.some((item) =>
      item.evidence_href?.includes("check-automation-heartbeat-contract"),
    )
  ) {
    failures.push(
      "ready pack report must preserve API-key limit readiness coverage",
    );
  }

  if (failures.length > 0) {
    throw new Error(failures.join("\n"));
  }
}

function assertExecutionReceipt(receipt: OperatorExecutionReceipt) {
  const failures: Array<string> = [];

  if (receipt.object !== "automation_operator_execution_receipt") {
    failures.push("execution receipt object is invalid");
  }

  if (receipt.summary.receipt_items < 50) {
    failures.push("execution receipt must include at least 50 receipt items");
  }

  if (receipt.summary.source_receipt_items < 50) {
    failures.push("execution receipt source item count must be at least 50");
  }

  if (receipt.summary.filtered_items !== receipt.receipt_items.length) {
    failures.push("execution receipt filtered count must match receipt items");
  }

  if (
    receipt.summary.pending_items +
      receipt.summary.completed_items +
      receipt.summary.blocked_items +
      receipt.summary.failed_items !==
    receipt.summary.source_receipt_items
  ) {
    failures.push(
      "execution receipt status counts must match source receipt items",
    );
  }

  if (receipt.summary.ready_pack_report_status !== "passed") {
    failures.push("execution receipt source ready-pack report must pass");
  }

  if (failures.length > 0) {
    throw new Error(failures.join("\n"));
  }
}

function assertExecutionStatusOverrides(
  statusOverrides: OperatorExecutionStatusOverrides,
  receipt: OperatorExecutionReceipt,
) {
  const failures: Array<string> = [];

  if (
    statusOverrides.object !== "automation_operator_execution_status_overrides"
  ) {
    failures.push("execution status overrides object is invalid");
  }

  if (statusOverrides.summary.override_items < 50) {
    failures.push("execution status overrides must include 50+ override items");
  }

  if (
    statusOverrides.summary.override_items !== receipt.summary.receipt_items
  ) {
    failures.push("status override item count must match execution receipt");
  }

  if (
    statusOverrides.override_items.some(
      (item) =>
        item.receipt_status !== "pending" &&
        !item.completed_at &&
        !item.completion_note,
    )
  ) {
    failures.push(
      "non-pending status overrides must include completed_at or completion_note evidence",
    );
  }

  if (failures.length > 0) {
    throw new Error(failures.join("\n"));
  }
}

function assertExecutionStatusOverridesBrief(
  brief: OperatorExecutionStatusOverridesBrief,
  overrides: OperatorExecutionStatusOverrides,
) {
  const failures: Array<string> = [];

  if (brief.object !== "automation_operator_execution_status_overrides_brief") {
    failures.push("execution status overrides brief object is invalid");
  }

  if (brief.brief_artifact_path !== executionStatusOverridesBriefPath) {
    failures.push("brief artifact path must match the canonical JSON path");
  }

  if (brief.next_actions.length < 50) {
    failures.push("brief must retain at least 50 next actions");
  }

  if (
    brief.summary.next_action_items !== brief.next_actions.length ||
    brief.summary.override_items !== overrides.summary.override_items
  ) {
    failures.push("brief summary must match override and action counts");
  }

  if (brief.next_heartbeat_input.next_artifact !== brief.brief_artifact_path) {
    failures.push(
      "brief next heartbeat input must point to the brief artifact",
    );
  }

  if (
    overrides.summary.pending_items +
      overrides.summary.blocked_items +
      overrides.summary.failed_items ===
      0 &&
    brief.brief_status !== "ready_to_archive"
  ) {
    failures.push("completed-only brief must be ready_to_archive");
  }

  if (failures.length > 0) {
    throw new Error(failures.join("\n"));
  }
}

function writeArtifacts(
  report: DispatchReport,
  readyPack: OperatorReadyPack,
  readyPackReport: OperatorReadyPackReport,
  executionReceipt: OperatorExecutionReceipt,
  executionStatusOverrides: OperatorExecutionStatusOverrides,
  executionStatusOverridesBrief: OperatorExecutionStatusOverridesBrief,
) {
  writeJsonArtifact(reportPath, report);
  writeTextArtifact(reportMarkdownPath, serializeMarkdown(report));
  writeTextArtifact(reportCsvPath, serializeCsv(report));
  writeJsonArtifact(readyPackPath, readyPack);
  writeTextArtifact(
    readyPackMarkdownPath,
    serializeReadyPackMarkdown(readyPack),
  );
  writeTextArtifact(readyPackCsvPath, serializeReadyPackCsv(readyPack));
  writeJsonArtifact(readyPackReportPath, readyPackReport);
  writeTextArtifact(
    readyPackReportMarkdownPath,
    serializeReadyPackReportMarkdown(readyPackReport),
  );
  writeTextArtifact(
    readyPackReportCsvPath,
    serializeReadyPackReportCsv(readyPackReport),
  );
  writeJsonArtifact(executionReceiptPath, executionReceipt);
  writeJsonArtifact(executionStatusOverridesPath, executionStatusOverrides);
  writeTextArtifact(
    executionStatusOverridesMarkdownPath,
    serializeExecutionStatusOverridesMarkdown(executionStatusOverrides),
  );
  writeTextArtifact(
    executionStatusOverridesCsvPath,
    serializeExecutionStatusOverridesCsv(executionStatusOverrides),
  );
  writeJsonArtifact(
    executionStatusOverridesBriefPath,
    executionStatusOverridesBrief,
  );
  writeTextArtifact(
    executionStatusOverridesBriefMarkdownPath,
    serializeExecutionStatusOverridesBriefMarkdown(
      executionStatusOverridesBrief,
    ),
  );
  writeTextArtifact(
    executionStatusOverridesBriefCsvPath,
    serializeExecutionStatusOverridesBriefCsv(executionStatusOverridesBrief),
  );
  writeTextArtifact(
    executionReceiptMarkdownPath,
    serializeExecutionReceiptMarkdown(executionReceipt),
  );
  writeTextArtifact(
    executionReceiptCsvPath,
    serializeExecutionReceiptCsv(executionReceipt),
  );
}

function writeJsonArtifact(path: string, value: unknown) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`);
}

function writeTextArtifact(path: string, value: string) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, value.endsWith("\n") ? value : `${value}\n`);
}

function serializeMarkdown(report: DispatchReport) {
  const lanes = report.lane_summaries
    .map(
      (lane) =>
        `- ${lane.lane}: ${lane.queued_items} queued, first_rank=${lane.first_rank}, next_api=${lane.next_api ?? "n/a"}`,
    )
    .join("\n");
  const verification = report.verification_matrix
    .map((item) => `${item.rank}. ${item.command}`)
    .join("\n");
  const risks = report.risks
    .map((item) => `- ${item.risk}\n  - mitigation: ${item.mitigation}`)
    .join("\n");

  return [
    "# OpenRouter operator dispatch report",
    "",
    `automation_id: ${report.automation_id}`,
    `cadence: ${report.cadence}`,
    `queued_items: ${report.summary.queued_items}`,
    `lane_count: ${report.summary.lane_count}`,
    `ready_ratio: ${report.summary.ready_ratio}`,
    "",
    "## Lanes",
    lanes,
    "",
    "## Verification",
    verification,
    "",
    "## Risks",
    risks || "- none",
    "",
    "## Next heartbeat input",
    `next_api: ${report.next_heartbeat_input.next_api}`,
    `next_artifact: ${report.next_heartbeat_input.next_artifact}`,
    `next_full_slice: ${report.next_heartbeat_input.next_full_slice}`,
  ].join("\n");
}

function serializeCsv(report: DispatchReport) {
  const rows = [
    [
      "lane",
      "queued_items",
      "first_rank",
      "dispatch_ids",
      "owner_hints",
      "verification_commands",
      "next_api",
      "recommended_action",
    ],
    ...report.lane_summaries.map((lane) => [
      lane.lane,
      String(lane.queued_items),
      String(lane.first_rank),
      lane.dispatch_ids.join("|"),
      lane.owner_hints.join("|"),
      lane.verification_commands.join("|"),
      lane.next_api ?? "",
      lane.recommended_action,
    ]),
  ];

  return rows.map((row) => row.map(csvCell).join(",")).join("\n");
}

function serializeReadyPackMarkdown(pack: OperatorReadyPack) {
  const items = pack.execution_items
    .map(
      (item) =>
        `${readNumber(item.pack_rank)}. ${readString(item.dispatch_id) ?? "dispatch"} ${readString(item.lane) ?? "lane"}\n   - source_rank: ${readNumber(item.source_rank)}\n   - action: ${readString(item.operator_action) ?? ""}\n   - verification: ${readString(item.verification_command) ?? ""}`,
    )
    .join("\n");

  return [
    "# OpenRouter operator ready pack",
    "",
    `automation_id: ${pack.automation_id}`,
    `cadence: ${pack.cadence}`,
    `packed_items: ${pack.summary.packed_items}`,
    `first_lane: ${pack.summary.first_lane ?? "none"}`,
    `first_dispatch_id: ${pack.summary.first_dispatch_id ?? "none"}`,
    "",
    "## Execution items",
    items,
    "",
    "## Next heartbeat input",
    `next_api: ${pack.next_heartbeat_input.next_api}`,
    `next_artifact: ${pack.next_heartbeat_input.next_artifact}`,
    `next_full_slice: ${pack.next_heartbeat_input.next_full_slice}`,
  ].join("\n");
}

function serializeReadyPackCsv(pack: OperatorReadyPack) {
  const rows = [
    [
      "pack_rank",
      "dispatch_id",
      "lane",
      "source_rank",
      "source_item",
      "operator_action",
      "expected_output",
      "evidence_href",
      "verification_command",
      "owner_hint",
    ],
    ...pack.execution_items.map((item) => [
      String(readNumber(item.pack_rank)),
      readString(item.dispatch_id) ?? "",
      readString(item.lane) ?? "",
      String(readNumber(item.source_rank)),
      readString(item.source_item) ?? "",
      readString(item.operator_action) ?? "",
      readString(item.expected_output) ?? "",
      readString(item.evidence_href) ?? "",
      readString(item.verification_command) ?? "",
      readString(item.owner_hint) ?? "",
    ]),
  ];

  return rows.map((row) => row.map(csvCell).join(",")).join("\n");
}

function serializeReadyPackReportMarkdown(report: OperatorReadyPackReport) {
  const lanes = report.lane_coverage
    .map(
      (lane) =>
        `- ${readString(lane.lane) ?? "lane"}: packed_items=${readNumber(lane.packed_items)}`,
    )
    .join("\n");
  const verification = report.verification_coverage
    .map(
      (item) =>
        `- ${readString(item.command) ?? "command"}: packed_items=${readNumber(item.packed_items)}`,
    )
    .join("\n");
  const directCloseoutBatch = report.direct_closeout_batch_coverage.entrypoints
    .map(
      (item) =>
        `- pack_rank=${item.pack_rank}; dispatch_id=${item.dispatch_id ?? "n/a"}; evidence=${item.evidence_href ?? "n/a"}`,
    )
    .join("\n");

  return [
    "# OpenRouter operator ready pack report",
    "",
    `automation_id: ${report.automation_id}`,
    `cadence: ${report.cadence}`,
    `report_status: ${report.report_status}`,
    `packed_items: ${report.summary.packed_items}`,
    `remaining_ready_items: ${report.summary.remaining_ready_items}`,
    `failed_checks: ${report.summary.failed_checks}`,
    "",
    "## Lane coverage",
    lanes,
    "",
    "## Verification coverage",
    verification,
    "",
    "## API Key Limit Readiness Coverage",
    directCloseoutBatch || "- none",
    "",
    "## Next heartbeat input",
    `next_api: ${report.next_heartbeat_input.next_api}`,
    `next_artifact: ${report.next_heartbeat_input.next_artifact}`,
    `next_full_slice: ${report.next_heartbeat_input.next_full_slice}`,
  ].join("\n");
}

function serializeReadyPackReportCsv(report: OperatorReadyPackReport) {
  const rows = [
    [
      "generated_at",
      "report_status",
      "packed_items",
      "remaining_ready_items",
      "failed_checks",
      "lane",
      "lane_packed_items",
      "direct_closeout_batch_packed_items",
      "direct_closeout_batch_entrypoints",
      "next_api",
    ],
    ...report.lane_coverage.map((lane) => [
      report.generated_at,
      report.report_status,
      String(report.summary.packed_items),
      String(report.summary.remaining_ready_items),
      String(report.summary.failed_checks),
      readString(lane.lane) ?? "",
      String(readNumber(lane.packed_items)),
      String(report.direct_closeout_batch_coverage.packed_items),
      report.direct_closeout_batch_coverage.entrypoints
        .map((item) => item.evidence_href ?? "")
        .join("|"),
      report.next_heartbeat_input.next_api,
    ]),
  ];

  return rows.map((row) => row.map(csvCell).join(",")).join("\n");
}

function serializeExecutionReceiptMarkdown(receipt: OperatorExecutionReceipt) {
  const items = receipt.receipt_items
    .map(
      (item) =>
        `${item.pack_rank}. ${item.dispatch_id ?? "dispatch"} ${item.lane ?? "lane"} [${item.receipt_status}]\n   - action: ${item.operator_action ?? "(none)"}\n   - expected_output: ${item.expected_output ?? "(none)"}\n   - evidence: ${item.evidence_href ?? "(none)"}\n   - source_evidence: ${item.source_evidence_href ?? "(none)"}\n   - override_evidence: ${item.override_evidence_href ?? "(none)"}\n   - verification: ${item.verification_command ?? "(none)"}\n   - completion_note: ${item.completion_note ?? "(none)"}`,
    )
    .join("\n");

  return [
    "# OpenRouter operator execution receipt",
    "",
    `automation_id: ${receipt.automation_id}`,
    `cadence: ${receipt.cadence}`,
    `receipt_status: ${receipt.receipt_status}`,
    `receipt_item_status_filter: ${receipt.summary.filter_receipt_item_status}`,
    `source_receipt_items: ${receipt.summary.source_receipt_items}`,
    `receipt_items: ${receipt.summary.receipt_items}`,
    `filtered_items: ${receipt.summary.filtered_items}`,
    `pending_items: ${receipt.summary.pending_items}`,
    `completed_items: ${receipt.summary.completed_items}`,
    `blocked_items: ${receipt.summary.blocked_items}`,
    `failed_items: ${receipt.summary.failed_items}`,
    `ready_pack_report_status: ${receipt.summary.ready_pack_report_status}`,
    `status_overrides: ${receipt.artifact_paths.status_overrides}`,
    "",
    "## Receipt items",
    items,
    "",
    "## Next heartbeat input",
    `next_api: ${receipt.next_heartbeat_input.next_api}`,
    `next_artifact: ${receipt.next_heartbeat_input.next_artifact}`,
    `next_full_slice: ${receipt.next_heartbeat_input.next_full_slice}`,
  ].join("\n");
}

function serializeExecutionReceiptCsv(receipt: OperatorExecutionReceipt) {
  const rows = [
    [
      "pack_rank",
      "dispatch_id",
      "lane",
      "receipt_status",
      "receipt_item_status_filter",
      "source_receipt_items",
      "filtered_items",
      "pending_items",
      "completed_items",
      "blocked_items",
      "failed_items",
      "status_overrides",
      "operator_action",
      "expected_output",
      "evidence_href",
      "source_evidence_href",
      "override_evidence_href",
      "effective_evidence_href",
      "verification_command",
      "owner_hint",
      "completed_at",
      "completion_note",
    ],
    ...receipt.receipt_items.map((item) => [
      String(item.pack_rank),
      item.dispatch_id ?? "",
      item.lane ?? "",
      item.receipt_status,
      receipt.summary.filter_receipt_item_status,
      String(receipt.summary.source_receipt_items),
      String(receipt.summary.filtered_items),
      String(receipt.summary.pending_items),
      String(receipt.summary.completed_items),
      String(receipt.summary.blocked_items),
      String(receipt.summary.failed_items),
      receipt.artifact_paths.status_overrides,
      item.operator_action ?? "",
      item.expected_output ?? "",
      item.evidence_href ?? "",
      item.source_evidence_href ?? "",
      item.override_evidence_href ?? "",
      item.effective_evidence_href ?? "",
      item.verification_command ?? "",
      item.owner_hint ?? "",
      item.completed_at ?? "",
      item.completion_note ?? "",
    ]),
  ];

  return rows.map((row) => row.map(csvCell).join(",")).join("\n");
}

function serializeExecutionStatusOverridesMarkdown(
  overrides: OperatorExecutionStatusOverrides,
) {
  const items = overrides.override_items
    .map(
      (item) =>
        `${item.pack_rank}. ${item.dispatch_id ?? "dispatch"} [${item.receipt_status}]\n   - evidence: ${item.evidence_href ?? "(none)"}\n   - verification: ${item.verification_command ?? "(none)"}\n   - completed_at: ${item.completed_at ?? "(none)"}\n   - completion_note: ${item.completion_note ?? "(none)"}`,
    )
    .join("\n");

  return [
    "# OpenRouter operator execution status overrides",
    "",
    `automation_id: ${overrides.automation_id}`,
    `cadence: ${overrides.cadence}`,
    `override_items: ${overrides.summary.override_items}`,
    `pending_items: ${overrides.summary.pending_items}`,
    `completed_items: ${overrides.summary.completed_items}`,
    `blocked_items: ${overrides.summary.blocked_items}`,
    `failed_items: ${overrides.summary.failed_items}`,
    `source_execution_receipt: ${overrides.artifact_paths.source_execution_receipt}`,
    "",
    "## Override items",
    items,
  ].join("\n");
}

function serializeExecutionStatusOverridesCsv(
  overrides: OperatorExecutionStatusOverrides,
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
    ...overrides.override_items.map((item) => [
      String(item.pack_rank),
      item.dispatch_id ?? "",
      item.receipt_status,
      String(overrides.summary.pending_items),
      String(overrides.summary.completed_items),
      String(overrides.summary.blocked_items),
      String(overrides.summary.failed_items),
      item.evidence_href ?? "",
      item.verification_command ?? "",
      item.completed_at ?? "",
      item.completion_note ?? "",
      overrides.artifact_paths.source_execution_receipt,
    ]),
  ];

  return rows.map((row) => row.map(csvCell).join(",")).join("\n");
}

function serializeExecutionStatusOverridesBriefMarkdown(
  brief: OperatorExecutionStatusOverridesBrief,
) {
  const actions = brief.next_actions
    .map(
      (item) =>
        `${item.pack_rank}. ${item.dispatch_id ?? "dispatch"} [${item.receipt_status}]\n   - action: ${item.recommended_action}\n   - update: ${item.update_command ?? "(none)"}\n   - evidence: ${item.evidence_href ?? "(none)"}\n   - verification: ${item.verification_command ?? "(none)"}`,
    )
    .join("\n");

  return [
    "# OpenRouter operator execution status overrides brief",
    "",
    `automation_id: ${brief.automation_id}`,
    `brief_status: ${brief.brief_status}`,
    `attention_items: ${brief.summary.attention_items}`,
    `next_action_items: ${brief.summary.next_action_items}`,
    `status_overrides: ${brief.status_overrides_artifact_path}`,
    `report: ${brief.report_artifact_path}`,
    "",
    "## Next actions",
    actions,
    "",
    "## Next heartbeat input",
    `next_artifact: ${brief.next_heartbeat_input.next_artifact}`,
    `next_full_slice: ${brief.next_heartbeat_input.next_full_slice}`,
  ].join("\n");
}

function serializeExecutionStatusOverridesBriefCsv(
  brief: OperatorExecutionStatusOverridesBrief,
) {
  const rows = [
    [
      "pack_rank",
      "dispatch_id",
      "receipt_status",
      "recommended_action",
      "attention_items",
      "next_action_items",
      "evidence_href",
      "verification_command",
      "update_command",
      "brief_artifact_path",
      "status_overrides_artifact_path",
    ],
    ...brief.next_actions.map((item) => [
      String(item.pack_rank),
      item.dispatch_id ?? "",
      item.receipt_status,
      item.recommended_action,
      String(brief.summary.attention_items),
      String(brief.summary.next_action_items),
      item.evidence_href ?? "",
      item.verification_command ?? "",
      item.update_command ?? "",
      brief.brief_artifact_path,
      brief.status_overrides_artifact_path,
    ]),
  ];

  return rows.map((row) => row.map(csvCell).join(",")).join("\n");
}

function csvCell(value: string) {
  return `"${value.replaceAll('"', '""')}"`;
}

function readArray(value: unknown): Array<Record<string, unknown>> {
  return Array.isArray(value) ? value.filter(isRecord) : [];
}

function readString(value: unknown) {
  return typeof value === "string" && value.length > 0 ? value : null;
}

function readStringArray(value: unknown) {
  if (!Array.isArray(value)) {
    return [];
  }

  return uniqueStrings(value.map(readString));
}

function readNumber(value: unknown) {
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
}

function ratio(numerator: number, denominator: number) {
  if (denominator <= 0) {
    return 0;
  }

  return Number((numerator / denominator).toFixed(4));
}

function uniqueStrings(values: Array<string | null>) {
  return Array.from(
    new Set(
      values.filter((value): value is string => typeof value === "string"),
    ),
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

main();
