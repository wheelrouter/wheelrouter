import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

const automationId = "openrouter";
const cadence = "FREQ=MINUTELY;INTERVAL=15";
const artifactPath =
  ".artifacts/automation/openrouter-operator-checklist.jsonl";
const reportPath =
  ".artifacts/automation/openrouter-operator-checklist-report.json";

type CheckStatus = "failed" | "passed";

type OperatorJsonlCheck = {
  actual?: unknown;
  expected?: unknown;
  name: string;
  status: CheckStatus;
};

type OperatorJsonlReport = {
  artifact_path: typeof artifactPath;
  automation_id: typeof automationId;
  checked_at: string;
  checks: Array<OperatorJsonlCheck>;
  failures: Array<string>;
  next_heartbeat_input: Record<string, unknown> | null;
  object: "automation_operator_jsonl_report";
  report_artifact_path: typeof reportPath;
  status: CheckStatus;
  summary: {
    blocked_items: number;
    done_items: number;
    executable_items: number;
    line_count: number;
    ready_items: number;
    total_items: number;
  };
};

type OperatorJsonlStatusCounts = {
  blocked: number;
  done: number;
  ready: number;
};

const checks: Array<OperatorJsonlCheck> = [];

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

function main() {
  if (!existsSync(artifactPath)) {
    addCheck("jsonl_artifact_exists", false, {
      actual: "missing",
      expected:
        "./node_modules/.bin/tsx scripts/check-automation-work-order-parity.ts",
    });

    return writeReport([], null);
  }

  const source = readFileSync(artifactPath, "utf8");
  const lines = source
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  const objects = parseJsonlLines(lines);
  const header = isRecord(objects[0]) ? objects[0] : null;
  const items = objects.slice(1).filter(isRecord);

  addCheck("jsonl_has_header_and_items", lines.length >= 2, {
    actual: lines.length,
    expected: ">= 2",
  });
  addCheck(
    "jsonl_header_object",
    header?.object === "billing_support_operator_checklist_jsonl_header",
    {
      actual: header?.object,
      expected: "billing_support_operator_checklist_jsonl_header",
    },
  );
  addCheck(
    "jsonl_header_automation_id",
    header?.automation_id === automationId,
    {
      actual: header?.automation_id,
      expected: automationId,
    },
  );
  addCheck("jsonl_header_cadence", header?.cadence === cadence, {
    actual: header?.cadence,
    expected: cadence,
  });
  addCheck(
    "jsonl_header_work_mode",
    header?.work_mode === "full_15_minute_product_slice",
    {
      actual: header?.work_mode,
      expected: "full_15_minute_product_slice",
    },
  );

  const summary = isRecord(header?.summary) ? header.summary : {};
  const statusCounts = countStatuses(items);
  const executableItems = items.filter(
    (item) => item.status === "ready" && item.can_execute_now === true,
  ).length;
  const headerTotal =
    typeof summary.total_items === "number" ? summary.total_items : null;
  const headerReady =
    typeof summary.ready_items === "number" ? summary.ready_items : null;
  const headerBlocked =
    typeof summary.blocked_items === "number" ? summary.blocked_items : null;
  const headerDone =
    typeof summary.done_items === "number" ? summary.done_items : null;

  addCheck("jsonl_header_minimum_total_items", (headerTotal ?? 0) >= 50, {
    actual: headerTotal,
    expected: ">= 50",
  });
  addCheck("jsonl_total_count_matches_items", headerTotal === items.length, {
    actual: { header_total: headerTotal, item_lines: items.length },
    expected: "header summary total_items equals item line count",
  });
  addCheck(
    "jsonl_ready_count_matches_items",
    headerReady === statusCounts.ready,
    {
      actual: { header_ready: headerReady, item_ready: statusCounts.ready },
      expected: "header summary ready_items equals ready line count",
    },
  );
  addCheck(
    "jsonl_blocked_count_matches_items",
    headerBlocked === statusCounts.blocked,
    {
      actual: {
        header_blocked: headerBlocked,
        item_blocked: statusCounts.blocked,
      },
      expected: "header summary blocked_items equals blocked line count",
    },
  );
  addCheck("jsonl_done_count_matches_items", headerDone === statusCounts.done, {
    actual: { header_done: headerDone, item_done: statusCounts.done },
    expected: "header summary done_items equals done line count",
  });
  addCheck(
    "jsonl_counts_sum_to_total",
    statusCounts.ready + statusCounts.blocked + statusCounts.done ===
      items.length,
    {
      actual: statusCounts,
      expected: "ready + blocked + done equals total item lines",
    },
  );
  addCheck("jsonl_has_ready_work", statusCounts.ready >= 50, {
    actual: statusCounts.ready,
    expected: ">= 50 ready items for next heartbeat queueing",
  });
  addCheck(
    "jsonl_executable_items_match_ready",
    executableItems === statusCounts.ready,
    {
      actual: {
        executable_items: executableItems,
        ready_items: statusCounts.ready,
      },
      expected: "each ready item has can_execute_now=true",
    },
  );
  addCheck("jsonl_ranks_are_contiguous", ranksAreContiguous(items), {
    actual: items.map((item) => item.rank),
    expected: "1..n without gaps",
  });
  addCheck(
    "jsonl_header_entrypoint_mentions_jsonl_format",
    includesString(
      readNested(header, ["entrypoints", "operator_checklist_jsonl_href"]),
      "format=operator-checklist-jsonl",
    ),
    {
      actual: readNested(header, [
        "entrypoints",
        "operator_checklist_jsonl_href",
      ]),
      expected: "operator-checklist-jsonl API href",
    },
  );
  addCheck(
    "jsonl_header_next_input_mentions_operator_brief_or_dispatch",
    isBriefDispatchOrReportNextApi(
      readNested(header, ["next_heartbeat_input", "next_api"]),
    ),
    {
      actual: readNested(header, ["next_heartbeat_input", "next_api"]),
      expected:
        "/api/onboarding/readiness, /api/keys, operator apply receipt API, operator-apply-request-pack API, operator-ready-pack API, operator-brief API, operator-dispatch API, or offline dispatch report artifact",
    },
  );

  validateItems(items);

  return writeReport(
    lines,
    isRecord(header?.next_heartbeat_input) ? header.next_heartbeat_input : null,
    {
      blocked_items: statusCounts.blocked,
      done_items: statusCounts.done,
      executable_items: executableItems,
      line_count: lines.length,
      ready_items: statusCounts.ready,
      total_items: items.length,
    },
  );
}

function parseJsonlLines(lines: Array<string>) {
  return lines.map((line, index) => {
    try {
      return JSON.parse(line) as unknown;
    } catch (error) {
      addCheck(`jsonl_line_${index + 1}_valid_json`, false, {
        actual: error instanceof Error ? error.message : String(error),
        expected: "valid JSON object per line",
      });

      return null;
    }
  });
}

function validateItems(items: Array<Record<string, unknown>>) {
  for (const [index, item] of items.entries()) {
    const rank = index + 1;
    const prefix = `jsonl_item_${rank}`;
    const status = typeof item.status === "string" ? item.status : null;

    addCheck(
      `${prefix}_object`,
      item.object === "billing_support_operator_checklist_jsonl_item",
      {
        actual: item.object,
        expected: "billing_support_operator_checklist_jsonl_item",
      },
    );
    addCheck(`${prefix}_rank`, item.rank === rank, {
      actual: item.rank,
      expected: rank,
    });
    addCheck(
      `${prefix}_status`,
      status === "ready" || status === "blocked" || status === "done",
      {
        actual: status,
        expected: "ready | blocked | done",
      },
    );
    addCheck(`${prefix}_category`, nonEmptyString(item.category), {
      actual: item.category,
      expected: "non-empty category",
    });
    addCheck(`${prefix}_item`, nonEmptyString(item.item), {
      actual: item.item,
      expected: "non-empty item",
    });
    addCheck(`${prefix}_evidence_href`, nonEmptyString(item.evidence_href), {
      actual: item.evidence_href,
      expected: "non-empty evidence href",
    });
    addCheck(`${prefix}_expected_output`, nonEmptyArray(item.expected_output), {
      actual: item.expected_output,
      expected: "non-empty expected_output array",
    });
    addCheck(
      `${prefix}_operator_action`,
      nonEmptyString(item.operator_action),
      {
        actual: item.operator_action,
        expected: "non-empty operator action",
      },
    );
    addCheck(`${prefix}_owner_hint`, nonEmptyString(item.owner_hint), {
      actual: item.owner_hint,
      expected: "non-empty owner hint",
    });
    addCheck(
      `${prefix}_verification_command`,
      nonEmptyString(item.verification_command),
      {
        actual: item.verification_command,
        expected: "non-empty verification command",
      },
    );
    addCheck(`${prefix}_required`, typeof item.required === "boolean", {
      actual: item.required,
      expected: "boolean required flag",
    });
    addCheck(
      `${prefix}_can_execute_now`,
      item.can_execute_now === (status === "ready"),
      {
        actual: item.can_execute_now,
        expected: status === "ready",
      },
    );
    addCheck(
      `${prefix}_next_api`,
      isBriefDispatchOrReportNextApi(item.next_api),
      {
        actual: item.next_api,
        expected:
          "/api/onboarding/readiness, /api/keys, operator apply receipt API, operator-apply-request-pack API, operator-ready-pack API, operator-brief API, ready queue API href, or offline dispatch report artifact",
      },
    );
    addCheck(
      `${prefix}_next_entrypoint_url`,
      isSupportedOperatorEntrypoint(item.next_entrypoint_url),
      {
        actual: item.next_entrypoint_url,
        expected: "/support, /dashboard, or /dashboard#api-keys",
      },
    );
  }
}

function isSupportedOperatorEntrypoint(value: unknown) {
  return (
    value === "/support" ||
    value === "/dashboard" ||
    value === "/dashboard#api-keys"
  );
}

function isBriefDispatchOrReportNextApi(value: unknown) {
  return (
    value === "/api/onboarding/readiness" ||
    value === "/api/keys" ||
    includesString(value, "/api/billing/support-tickets") ||
    includesString(value, "format=operator-apply-request-pack") ||
    includesString(value, "format=operator-brief") ||
    includesString(value, "format=operator-ready-pack") ||
    includesString(value, "format=operator-dispatch") ||
    includesString(value, "openrouter-operator-dispatch-report.json")
  );
}

function countStatuses(
  items: Array<Record<string, unknown>>,
): OperatorJsonlStatusCounts {
  return items.reduce<OperatorJsonlStatusCounts>(
    (counts, item) => {
      if (item.status === "ready") {
        counts.ready += 1;
      } else if (item.status === "blocked") {
        counts.blocked += 1;
      } else if (item.status === "done") {
        counts.done += 1;
      }

      return counts;
    },
    { blocked: 0, done: 0, ready: 0 },
  );
}

function ranksAreContiguous(items: Array<Record<string, unknown>>) {
  return items.every((item, index) => item.rank === index + 1);
}

function writeReport(
  lines: Array<string>,
  nextHeartbeatInput: Record<string, unknown> | null,
  summary = {
    blocked_items: 0,
    done_items: 0,
    executable_items: 0,
    line_count: lines.length,
    ready_items: 0,
    total_items: 0,
  },
) {
  const failures = checks
    .filter((check) => check.status === "failed")
    .map((check) => check.name);
  const report: OperatorJsonlReport = {
    artifact_path: artifactPath,
    automation_id: automationId,
    checked_at: new Date().toISOString(),
    checks,
    failures,
    next_heartbeat_input: nextHeartbeatInput,
    object: "automation_operator_jsonl_report",
    report_artifact_path: reportPath,
    status: failures.length === 0 ? "passed" : "failed",
    summary,
  };

  mkdirSync(dirname(reportPath), { recursive: true });
  writeFileSync(reportPath, `${JSON.stringify(report, null, 2)}\n`);
  console.log(JSON.stringify(report, null, 2));

  if (report.status === "failed") {
    process.exit(1);
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readNested(
  value: Record<string, unknown> | null,
  path: Array<string>,
) {
  let current: unknown = value;

  for (const segment of path) {
    if (!isRecord(current)) {
      return undefined;
    }

    current = current[segment];
  }

  return current;
}

function includesString(value: unknown, expected: string) {
  return typeof value === "string" && value.includes(expected);
}

function nonEmptyString(value: unknown) {
  return typeof value === "string" && value.trim().length > 0;
}

function nonEmptyArray(value: unknown) {
  return Array.isArray(value) && value.length > 0;
}

main();
