import { AuthSmokeError, getAuthCookie } from "./auth.ts";
import { assert, baseUrl, configureFetchProxy } from "./http.ts";

type RecentEvent = {
  action?: unknown;
  href?: unknown;
  label?: unknown;
  source?: unknown;
};

type AutomationTaskQueueEntry = {
  automation_href?: unknown;
  queue_href?: unknown;
  recent_events?: Array<RecentEvent>;
  support_action?: unknown;
};

type AutomationWorkItem = {
  can_execute_now?: unknown;
  category?: unknown;
  evidence_href?: unknown;
  expected_output?: unknown;
  item?: unknown;
  rank?: unknown;
  required?: unknown;
  status?: unknown;
  verification_command?: unknown;
};

type AutomationNextInput = {
  automation_id?: unknown;
  blocked_work_items?: Array<AutomationWorkItem>;
  cadence?: unknown;
  entrypoints?: {
    operator_checklist_ready_href?: unknown;
    next_input_href?: unknown;
    runbook_href?: unknown;
    support_page_href?: unknown;
    ticket_href?: unknown;
  };
  minimum_meaningful_items?: unknown;
  object?: unknown;
  ready_work_items?: Array<AutomationWorkItem>;
  required_work_items?: unknown;
  risks?: unknown;
  structured_handoff?: unknown;
  task_queue?: Array<AutomationTaskQueueEntry>;
  verification?: { commands?: unknown };
  work_mode?: unknown;
};

type AutomationWorkOrder = {
  acceptance_report?: {
    actual_items?: unknown;
    expected_closeout?: unknown;
    minimum_items?: unknown;
    rejects_padding?: unknown;
  };
  automation_id?: unknown;
  cadence?: unknown;
  entrypoints?: {
    manifest_href?: unknown;
    next_input_href?: unknown;
    runbook_href?: unknown;
    support_page?: unknown;
    ticket_href?: unknown;
    work_order_href?: unknown;
  };
  minimum_meaningful_items?: unknown;
  next_heartbeat_input?: {
    next_api?: unknown;
    next_entrypoint_url?: unknown;
    priority_queue?: unknown;
    verification_commands?: unknown;
  };
  object?: unknown;
  recent_events?: Array<RecentEvent>;
  task_queue?: Array<AutomationTaskQueueEntry>;
  verification?: { commands?: unknown };
  work_items?: Array<{
    category?: unknown;
    evidence_href?: unknown;
    expected_output?: unknown;
    item?: unknown;
    rank?: unknown;
    required?: unknown;
  }>;
  work_mode?: unknown;
};

type AutomationHeartbeatSmokeResult = {
  automation_id: "openrouter";
  base_url: string;
  checked_at: string;
  entrypoints: {
    next_input_api: string;
    support_page: string;
    work_order_api: string;
  };
  recent_event_actions: Array<string>;
  status: "passed";
  support_task_count: number;
  work_order_item_count: number;
  verified: {
    cadence: "FREQ=MINUTELY;INTERVAL=15";
    minimum_meaningful_items: 50;
    ready_work_items: true;
    support_page_recent_events: true;
    work_order_acceptance_report: true;
    work_mode: "full_15_minute_product_slice";
  };
};

type AutomationHeartbeatSmokeBlockedResult = {
  automation_id: "openrouter";
  base_url: string;
  blocked_by: {
    code: "local_auth_fixture_unavailable";
    message: string;
    alternative_environment: ["SMOKE_AUTH_EMAIL", "SMOKE_AUTH_PASSWORD"];
    required_environment: ["SMOKE_AUTH_STORAGE_STATE"];
    sign_in_status: 401;
    sign_up_code: "AUTH_EMAIL_UNAVAILABLE";
    sign_up_status: 503;
  };
  checked_at: string;
  entrypoints: {
    next_input_api: string;
    support_page: string;
    work_order_api: string;
  };
  status: "blocked";
  verified: {
    support_page_recent_events: true;
  };
};

type SmokeFailure = {
  cause?: string;
  code?: string;
  message: string;
};

const keyRiskNextInputPath =
  "/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=review_budget&format=next-input";
const keyRiskWorkOrderPath =
  "/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=review_budget&format=work-order";

export async function smokeAutomationHeartbeat(
  options: {
    authEmail?: string;
    authPassword?: string;
    authStorageStatePath?: string;
  } = {},
): Promise<
  AutomationHeartbeatSmokeResult | AutomationHeartbeatSmokeBlockedResult
> {
  const supportResponse = await fetch(`${baseUrl}/support`);
  assert(supportResponse.ok, `/support returned ${supportResponse.status}`);
  const supportBody = await supportResponse.text();

  assert(
    supportBody.includes("Recent events") || supportBody.includes("最近事件"),
    "/support did not render key-risk recent events copy",
  );
  assert(
    supportBody.includes("/api/billing/key-risk-remediation/audit") &&
      supportBody.includes("category=api_key_risk") &&
      supportBody.includes("format=next-input") &&
      supportBody.includes("format=next-input-markdown") &&
      supportBody.includes("format=next-input-csv") &&
      supportBody.includes("format=runbook") &&
      supportBody.includes("format=work-order") &&
      supportBody.includes("format=operator-checklist") &&
      supportBody.includes("format=operator-checklist-markdown") &&
      supportBody.includes("format=operator-checklist-jsonl") &&
      supportBody.includes("format=operator-checklist-csv") &&
      supportBody.includes("format=operator-brief") &&
      supportBody.includes("format=operator-brief-markdown") &&
      supportBody.includes("format=operator-brief-csv") &&
      supportBody.includes("format=operator-ready-pack") &&
      supportBody.includes("format=operator-ready-pack-markdown") &&
      supportBody.includes("format=operator-ready-pack-csv") &&
      supportBody.includes("format=operator-ready-pack-report") &&
      supportBody.includes("format=operator-ready-pack-report-markdown") &&
      supportBody.includes("format=operator-ready-pack-report-csv") &&
      supportBody.includes("format=operator-execution-receipt") &&
      supportBody.includes("format=operator-execution-receipt-markdown") &&
      supportBody.includes("format=operator-execution-receipt-csv") &&
      supportBody.includes("format=operator-execution-status-overrides") &&
      supportBody.includes(
        "format=operator-execution-status-overrides-report",
      ) &&
      supportBody.includes(
        "format=operator-execution-status-overrides-brief",
      ) &&
      supportBody.includes("format=ticket") &&
      supportBody.includes("#automation_next_input"),
    "/support did not render all automation heartbeat evidence links",
  );

  let cookie: string;
  try {
    cookie = await getAuthCookie(options);
  } catch (error) {
    if (isLocalAuthFixtureBlocker(error, options)) {
      return {
        automation_id: "openrouter",
        base_url: baseUrl,
        blocked_by: {
          code: "local_auth_fixture_unavailable",
          message:
            "The loopback app rejected the generated smoke account. Supply a secure saved session state, or an existing invited test account through the legacy credential variables.",
          alternative_environment: ["SMOKE_AUTH_EMAIL", "SMOKE_AUTH_PASSWORD"],
          required_environment: ["SMOKE_AUTH_STORAGE_STATE"],
          sign_in_status: 401,
          sign_up_code: "AUTH_EMAIL_UNAVAILABLE",
          sign_up_status: 503,
        },
        checked_at: new Date().toISOString(),
        entrypoints: {
          next_input_api: keyRiskNextInputPath,
          support_page: "/support",
          work_order_api: keyRiskWorkOrderPath,
        },
        status: "blocked",
        verified: {
          support_page_recent_events: true,
        },
      };
    }
    throw error;
  }
  const nextInputResponse = await fetch(`${baseUrl}${keyRiskNextInputPath}`, {
    headers: { cookie },
  });
  assert(
    nextInputResponse.ok,
    `${keyRiskNextInputPath} returned ${nextInputResponse.status}`,
  );

  const nextInput = (await nextInputResponse.json()) as AutomationNextInput;
  const taskQueue = nextInput.task_queue ?? [];
  const recentEvents = taskQueue.flatMap((queue) => queue.recent_events ?? []);
  const readyWorkItems = nextInput.ready_work_items ?? [];
  const blockedWorkItems = nextInput.blocked_work_items ?? [];

  assert(
    nextInput.object === "billing_support_automation_next_input" &&
      nextInput.automation_id === "openrouter" &&
      nextInput.cadence === "FREQ=MINUTELY;INTERVAL=15" &&
      nextInput.minimum_meaningful_items === 50 &&
      nextInput.work_mode === "full_15_minute_product_slice" &&
      nextInput.entrypoints?.support_page_href === "/support" &&
      Array.isArray(nextInput.required_work_items) &&
      nextInput.required_work_items.length >= 50 &&
      Array.isArray(nextInput.ready_work_items) &&
      readyWorkItems.length > 0 &&
      Array.isArray(nextInput.blocked_work_items) &&
      readyWorkItems.length + blockedWorkItems.length >= 50 &&
      Array.isArray(nextInput.verification?.commands) &&
      Array.isArray(nextInput.risks) &&
      typeof nextInput.structured_handoff === "string" &&
      typeof nextInput.entrypoints?.operator_checklist_ready_href === "string" &&
      nextInput.entrypoints.operator_checklist_ready_href.includes(
        "work_item_status=ready",
      ) &&
      readyWorkItems.every(
        (item) =>
          typeof item.rank === "number" &&
          item.status === "ready" &&
          item.required === true &&
          item.can_execute_now === true &&
          typeof item.category === "string" &&
          typeof item.item === "string" &&
          typeof item.expected_output === "string" &&
          typeof item.verification_command === "string" &&
          (typeof item.evidence_href === "string" ||
            item.evidence_href === null),
      ) &&
      blockedWorkItems.every(
        (item) =>
          item.status === "blocked" &&
          item.can_execute_now === false &&
          typeof item.item === "string",
      ),
    "automation next-input did not return the 15-minute 50+ work envelope",
  );

  const receiptMarkdownPath =
    "/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=review_budget&format=operator-execution-receipt-markdown&work_item_status=ready&receipt_item_status=pending";
  const receiptMarkdownResponse = await fetch(
    `${baseUrl}${receiptMarkdownPath}`,
    { headers: { cookie } },
  );
  assert(
    receiptMarkdownResponse.ok,
    `${receiptMarkdownPath} returned ${receiptMarkdownResponse.status}`,
  );

  const receiptMarkdownBody = await receiptMarkdownResponse.text();
  assert(
    receiptMarkdownBody.includes(
      "receipt_item_status_filter: pending",
    ) &&
      /- receipt_items: (1[0-9]|[2-9][0-9])/.test(receiptMarkdownBody) &&
      receiptMarkdownBody.includes("## Receipt items") &&
      receiptMarkdownBody.includes("receipt_status: pending"),
    "operator execution receipt Markdown did not preserve the pending receipt status filter",
  );

  if (recentEvents.length > 0) {
    expectRecentEvent(recentEvents, {
      action: "billing.key_risk_remediation.apply",
      hrefIncludes: "/api/billing/key-risk-remediation/audit",
      source: "audit",
    });
    expectRecentEvent(recentEvents, {
      action: "billing.key_risk_remediation.preview",
      hrefIncludes: "/api/billing/key-risk-remediation",
      source: "remediation",
    });
    expectRecentEvent(recentEvents, {
      action: "billing.support_ticket_manifest.next_input",
      hrefIncludes: "format=next-input",
      source: "manifest",
    });
    expectRecentEvent(recentEvents, {
      action: "billing.support_ticket_manifest.next_input.markdown",
      hrefIncludes: "format=next-input-markdown",
      source: "manifest",
    });
    expectRecentEvent(recentEvents, {
      action: "billing.support_ticket_manifest.next_input.csv",
      hrefIncludes: "format=next-input-csv",
      source: "manifest",
    });
    expectRecentEvent(recentEvents, {
      action: "billing.support_automation_runbook",
      hrefIncludes: "format=runbook",
      source: "manifest",
    });
    expectRecentEvent(recentEvents, {
      action: "billing.support_automation_work_order",
      hrefIncludes: "format=work-order",
      source: "manifest",
    });
    expectRecentEvent(recentEvents, {
      action: "billing.support_ticket_draft",
      hrefIncludes: "format=ticket",
      source: "manifest",
    });
  }

  const workOrderResponse = await fetch(`${baseUrl}${keyRiskWorkOrderPath}`, {
    headers: { cookie },
  });
  assert(
    workOrderResponse.ok,
    `${keyRiskWorkOrderPath} returned ${workOrderResponse.status}`,
  );

  const workOrder = (await workOrderResponse.json()) as AutomationWorkOrder;
  const workItems = workOrder.work_items ?? [];
  const workOrderRecentEvents = workOrder.recent_events ?? [];

  assert(
    workOrder.object === "billing_support_automation_work_order" &&
      workOrder.automation_id === "openrouter" &&
      workOrder.cadence === "FREQ=MINUTELY;INTERVAL=15" &&
      workOrder.minimum_meaningful_items === 50 &&
      workOrder.work_mode === "full_15_minute_product_slice" &&
      workOrder.entrypoints?.support_page === "/support" &&
      typeof workOrder.entrypoints?.next_input_href === "string" &&
      typeof workOrder.entrypoints?.runbook_href === "string" &&
      typeof workOrder.entrypoints?.work_order_href === "string" &&
      Array.isArray(workOrder.verification?.commands) &&
      Array.isArray(workOrder.next_heartbeat_input?.priority_queue) &&
      Array.isArray(workOrder.next_heartbeat_input?.verification_commands) &&
      workOrder.next_heartbeat_input?.next_entrypoint_url === "/support" &&
      typeof workOrder.next_heartbeat_input?.next_api === "string" &&
      workOrder.next_heartbeat_input.next_api.includes("format=next-input") &&
      workOrder.acceptance_report?.minimum_items === 50 &&
      typeof workOrder.acceptance_report?.expected_closeout === "string" &&
      typeof workOrder.acceptance_report?.rejects_padding === "string" &&
      typeof workOrder.acceptance_report?.actual_items === "number" &&
      workOrder.acceptance_report.actual_items >= 50 &&
      workItems.length >= 50 &&
      workItems.every(
        (item, index) =>
          item.rank === index + 1 &&
          item.required === true &&
          typeof item.category === "string" &&
          typeof item.item === "string" &&
          typeof item.expected_output === "string" &&
          (typeof item.evidence_href === "string" ||
            item.evidence_href === null),
      ),
    "automation work-order did not return a ranked 50+ item execution package",
  );

  if (workOrderRecentEvents.length > 0) {
    expectRecentEvent(workOrderRecentEvents, {
      action: "billing.support_ticket_manifest.next_input",
      hrefIncludes: "format=next-input",
      source: "manifest",
    });
    expectRecentEvent(workOrderRecentEvents, {
      action: "billing.support_ticket_manifest.next_input.markdown",
      hrefIncludes: "format=next-input-markdown",
      source: "manifest",
    });
    expectRecentEvent(workOrderRecentEvents, {
      action: "billing.support_ticket_manifest.next_input.csv",
      hrefIncludes: "format=next-input-csv",
      source: "manifest",
    });
    expectRecentEvent(workOrderRecentEvents, {
      action: "billing.support_automation_work_order",
      hrefIncludes: "format=work-order",
      source: "manifest",
    });
  }

  return {
    automation_id: "openrouter",
    base_url: baseUrl,
    checked_at: new Date().toISOString(),
    entrypoints: {
      next_input_api: keyRiskNextInputPath,
      support_page: "/support",
      work_order_api: keyRiskWorkOrderPath,
    },
    recent_event_actions: recentEvents
      .map((event) => (typeof event.action === "string" ? event.action : null))
      .filter((action): action is string => Boolean(action)),
    status: "passed",
    support_task_count: taskQueue.length || readyWorkItems.length,
    work_order_item_count: workItems.length,
    verified: {
      cadence: "FREQ=MINUTELY;INTERVAL=15",
      minimum_meaningful_items: 50,
      ready_work_items: true,
      support_page_recent_events: true,
      work_order_acceptance_report: true,
      work_mode: "full_15_minute_product_slice",
    },
  };
}

function expectRecentEvent(
  recentEvents: Array<RecentEvent>,
  expected: { action: string; hrefIncludes: string; source: string },
) {
  assert(
    recentEvents.some(
      (event) =>
        event.source === expected.source &&
        event.action === expected.action &&
        typeof event.label === "string" &&
        typeof event.href === "string" &&
        event.href.includes(expected.hrefIncludes),
    ),
    `automation next-input did not include ${expected.source}:${expected.action}`,
  );
}

export function isLocalAuthFixtureBlocker(
  error: unknown,
  options: {
    authEmail?: string;
    authPassword?: string;
    authStorageStatePath?: string;
  },
) {
  if (
    !(error instanceof AuthSmokeError) ||
    options.authEmail !== undefined ||
    options.authPassword !== undefined ||
    options.authStorageStatePath !== undefined ||
    !isLoopbackBaseUrl(baseUrl)
  ) {
    return false;
  }

  const signIn = asRecord(error.diagnostics.sign_in);
  const signUp = asRecord(error.diagnostics.sign_up);

  return (
    signIn.status === 401 &&
    signUp.status === 503 &&
    signUp.error === "code:AUTH_EMAIL_UNAVAILABLE"
  );
}

function asRecord(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === "object"
    ? (value as Record<string, unknown>)
    : {};
}

function isLoopbackBaseUrl(value: string) {
  try {
    const url = new URL(value);
    return (
      url.protocol === "http:" &&
      ["127.0.0.1", "localhost", "[::1]"].includes(url.hostname)
    );
  } catch {
    return false;
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  configureFetchProxy();
  const jsonOutput = process.argv.includes("--json");
  smokeAutomationHeartbeat({
    authEmail: process.env.SMOKE_AUTH_EMAIL,
    authPassword: process.env.SMOKE_AUTH_PASSWORD,
    authStorageStatePath: process.env.SMOKE_AUTH_STORAGE_STATE,
  })
    .then((result) => {
      if (jsonOutput) {
        console.log(JSON.stringify(result, null, 2));
        return;
      }

      if (result.status === "blocked") {
        console.log("Automation heartbeat smoke blocked.");
        console.log(result.blocked_by.message);
        return;
      }

      console.log("Automation heartbeat smoke passed.");
      console.log(
        `Verified ${result.support_task_count} ready work items and ${result.recent_event_actions.length} recent_events actions.`,
      );
    })
    .catch((error: unknown) => {
      const failure = formatSmokeFailure(error);

      if (jsonOutput) {
        console.error(
          JSON.stringify(
            {
              automation_id: "openrouter",
              base_url: baseUrl,
              checked_at: new Date().toISOString(),
              entrypoints: {
                next_input_api: keyRiskNextInputPath,
                support_page: "/support",
                work_order_api: keyRiskWorkOrderPath,
              },
              next_commands: [
                "./node_modules/.bin/tsx scripts/build-automation-runtime-manifest.ts --work-order",
                "./node_modules/.bin/vite dev --port 3000",
                "./node_modules/.bin/tsx scripts/smoke/automation-heartbeat.ts --json",
                "SMOKE_BASE_URL=https://your-hosted-domain.example ./node_modules/.bin/tsx scripts/smoke/automation-heartbeat.ts --json",
              ],
              remediation_hints: [
                "If vite dev fails before serving, refresh local node_modules optional native bindings before retrying.",
                "If localhost is unavailable but a hosted/staging app exists, set SMOKE_BASE_URL and run the same smoke against that base URL.",
                "The smoke creates or signs in with a Better Auth session, so the target app must have DATABASE_URL and auth routes available.",
              ],
              blocker: failure,
              status: "failed",
            },
            null,
            2,
          ),
        );
      } else {
        console.error(failure.message);
        if (failure.cause) {
          console.error(`Cause: ${failure.cause}`);
        }
        if (failure.code) {
          console.error(`Code: ${failure.code}`);
        }
        console.error(
          "Next: start a dev server or set SMOKE_BASE_URL, then rerun ./node_modules/.bin/tsx scripts/smoke/automation-heartbeat.ts --json",
        );
        console.error(
          "If Vite fails before serving, refresh local node_modules optional native bindings first.",
        );
      }

      process.exit(1);
    });
}

function formatSmokeFailure(error: unknown): SmokeFailure {
  if (!(error instanceof Error)) {
    return { message: String(error) };
  }

  const cause = error.cause;

  if (cause instanceof Error) {
    const code =
      "code" in cause && typeof cause.code === "string"
        ? cause.code
        : undefined;

    return {
      cause: cause.message,
      code,
      message: error.message,
    };
  }

  return { message: error.message };
}
