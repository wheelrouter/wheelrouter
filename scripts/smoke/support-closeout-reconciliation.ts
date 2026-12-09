import { deleteFixtureUsers } from "../lib/delete-fixture-users";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";

import { eq } from "drizzle-orm";

import type { SupportCloseoutReconciliationEntry } from "#/lib/support-action-log.server";

const jsonArtifactPath =
  ".artifacts/automation/openrouter-support-closeout-reconciliation-smoke.json";
const markdownArtifactPath =
  ".artifacts/automation/openrouter-support-closeout-reconciliation-smoke.md";
const csvArtifactPath =
  ".artifacts/automation/openrouter-support-closeout-reconciliation-smoke.csv";

type SmokeResult = {
  artifact_paths: {
    csv: string;
    json: string;
    markdown: string;
  };
  assertions: Array<{
    name: string;
    passed: boolean;
    value: unknown;
  }>;
  automation_id: "openrouter";
  checked_at: string;
  cleanup: {
    api_key_deleted: boolean;
    closeout_log_deleted: boolean;
    support_action_log_deleted: boolean;
    user_deleted: boolean;
  };
  commercial_feature_focus:
    "api_key_risk_support_closeout_reconciliation_smoke";
  object: "support_closeout_reconciliation_smoke";
  reconciliation_entry: SupportCloseoutReconciliationEntry;
  smoke_actor: {
    auth_type: "management_key";
    api_key_id: string;
    user_id: string;
  };
  status: "passed" | "failed";
  support_action_log_id: string;
  support_closeout_receipt_id: string;
  next_heartbeat_input: {
    commercial_feature_focus: string;
    next_api: string;
    next_entrypoint_url: string;
    next_full_slice: string;
    priority_queue: Array<string>;
    current_risks: Array<string>;
    verification_commands: Array<string>;
  };
};

loadLocalEnvDefaults([".env.local", ".env"]);

const { db } = await import("#/db");
const {
  apiKey,
  supportActionLog,
  supportCloseoutLog,
  user,
} = await import("#/db/schema");
const {
  buildSupportCloseoutReconciliationForRequest,
  recordSupportActionLogForRequest,
  recordSupportCloseoutForRequest,
} = await import("#/lib/support-action-log.server");

async function main() {
  const cleanup = {
    apiKeyId: null as string | null,
    closeoutLogId: null as string | null,
    supportActionLogId: null as string | null,
    userId: null as string | null,
  };

  let result: SmokeResult | null = null;

  try {
    const actor = await createSmokeActor();
    cleanup.userId = actor.userId;
    cleanup.apiKeyId = actor.apiKeyId;

    const request = new Request("http://localhost/api/billing/support-tickets", {
      headers: {
        Authorization: `Bearer ${actor.plaintextKey}`,
      },
    });
    const evidenceHrefs = [
      "/api/billing/support-tickets?format=operator-apply-receipt",
      "/api/billing/support-tickets?format=operator-ready-pack-report",
      "/api/billing/support-tickets?format=operator-execution-receipt",
    ];
    const auditVerificationHref =
      "/api/billing/support-tickets?format=operator-execution-receipt#verified-closeout";

    const actionLog = await recordSupportActionLogForRequest(request, {
      action: "review_budget",
      applyStatus: "recorded",
      auditVerificationHref,
      auditVerificationStatus: "verified",
      category: "api_key_risk",
      dryRun: false,
      evidenceHrefs,
      missingRequiredEvidenceHrefs: [],
      operatorNote:
        "Authenticated close-ticket smoke: recorded non-dry-run support action with complete evidence.",
      queueName: "api_key_risk_support_closeout_reconciliation",
      receipt: {
        object: "operator_apply_receipt",
        smoke: true,
        applied_status: "recorded",
        closeout_status: "ready_to_close",
        evidence_hrefs: evidenceHrefs,
        audit_verification_href: auditVerificationHref,
      },
      requestItemRank: 1,
      requiredEvidenceHrefs: evidenceHrefs,
      severity: "warning",
      supportAction: "review_budget",
    });

    if (actionLog instanceof Response) {
      throw await responseError("recordSupportActionLogForRequest", actionLog);
    }

    cleanup.supportActionLogId = actionLog.id;

    const closeoutReceipt = await recordSupportCloseoutForRequest(request, {
      actionLogId: actionLog.id,
      closeoutAction: "close_ticket",
      closeoutStatus: "ready_to_close",
      evidenceHrefs,
      operatorNote:
        "Authenticated close-ticket smoke: closeout receipt is ready for support queue closure.",
      requestBody: {
        action: "apply_closeout_action",
        action_log_id: actionLog.id,
        closeout_action: "close_ticket",
        closeout_status: "ready_to_close",
        close_ticket_allowed: true,
        evidence_hrefs: evidenceHrefs,
      },
    });

    if (closeoutReceipt instanceof Response) {
      throw await responseError("recordSupportCloseoutForRequest", closeoutReceipt);
    }

    cleanup.closeoutLogId = closeoutReceipt.id;

    const reconciliation = await buildSupportCloseoutReconciliationForRequest(
      request,
      {
        appliedStatus: "recorded",
        closeoutStatus: "ready_to_close",
        limit: 10,
        supportAction: "review_budget",
      },
    );

    if (reconciliation instanceof Response) {
      throw await responseError(
        "buildSupportCloseoutReconciliationForRequest",
        reconciliation,
      );
    }

    const reconciliationEntry = reconciliation.entries.find(
      (entry) => entry.closeout_receipt_id === closeoutReceipt.id,
    );

    if (!reconciliationEntry) {
      throw new Error(
        `reconciliation entry was not found for closeout receipt ${closeoutReceipt.id}`,
      );
    }

    const assertions = [
      {
        name: "management_key_auth",
        passed:
          actionLog.auth_type === "management_key" &&
          actionLog.actor_api_key_id === actor.apiKeyId,
        value: {
          action_log_auth_type: actionLog.auth_type,
          action_log_actor_api_key_id: actionLog.actor_api_key_id,
        },
      },
      {
        name: "action_log_ready_to_close",
        passed:
          actionLog.closeout_readiness.status === "ready_to_close" &&
          actionLog.closeout_readiness.close_ticket_allowed === true,
        value: actionLog.closeout_readiness,
      },
      {
        name: "closeout_receipt_recorded",
        passed:
          closeoutReceipt.applied_status === "recorded" &&
          closeoutReceipt.closeout_action === "close_ticket" &&
          closeoutReceipt.close_ticket_allowed === true,
        value: {
          applied_status: closeoutReceipt.applied_status,
          closeout_action: closeoutReceipt.closeout_action,
          close_ticket_allowed: closeoutReceipt.close_ticket_allowed,
        },
      },
      {
        name: "reconciliation_close_ready",
        passed:
          reconciliationEntry.reconciliation_status === "close_ready" &&
          reconciliationEntry.operator_decision ===
            "attach_receipt_and_close_ticket" &&
          reconciliationEntry.execution_control.allowed === false,
        value: {
          reconciliation_status: reconciliationEntry.reconciliation_status,
          operator_decision: reconciliationEntry.operator_decision,
          execution_allowed: reconciliationEntry.execution_control.allowed,
        },
      },
    ];

    result = {
      artifact_paths: {
        csv: csvArtifactPath,
        json: jsonArtifactPath,
        markdown: markdownArtifactPath,
      },
      assertions,
      automation_id: "openrouter",
      checked_at: new Date().toISOString(),
      cleanup: {
        api_key_deleted: false,
        closeout_log_deleted: false,
        support_action_log_deleted: false,
        user_deleted: false,
      },
      commercial_feature_focus:
        "api_key_risk_support_closeout_reconciliation_smoke",
      object: "support_closeout_reconciliation_smoke",
      reconciliation_entry: reconciliationEntry,
      smoke_actor: {
        auth_type: "management_key",
        api_key_id: actor.apiKeyId,
        user_id: actor.userId,
      },
      status: assertions.every((assertion) => assertion.passed)
        ? "passed"
        : "failed",
      support_action_log_id: actionLog.id,
      support_closeout_receipt_id: closeoutReceipt.id,
      next_heartbeat_input: {
        commercial_feature_focus:
          "api_key_risk_support_closeout_batch_history_replay_post",
        current_risks: [
          "Service-level and HTTP support closeout behavior now cover close-ticket receipts, reconciliation rows, selected-row refresh, ticket-close handoff, closeout audit summary export, Support-page audit batch submit controls, batch receipt API responses, batch history exports, and inline history browsing; support leads still need direct blocked-row replay POST from batch history.",
          "runtime preflight may still fail on Vite/Rolldown native binding even when database-backed smoke passes.",
        ],
        next_api:
          "/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=review_budget&format=support-closeout-batch-history&applied_status=all",
        next_entrypoint_url: "/support",
        next_full_slice:
          "Add guarded Support-page replay actions from blocked batch-history rows with evidence prefill, POST receipt recording, and refreshed history.",
        priority_queue: [
          "support_closeout_batch_history_replay_post",
          "support_closeout_batch_hosted_smoke",
          "support_closeout_batch_blocked_row_replay_receipt",
        ],
        verification_commands: [
          "./node_modules/.bin/tsx scripts/smoke/support-closeout-http.ts --json",
          "./node_modules/.bin/tsx scripts/smoke/support-closeout-reconciliation.ts --json",
          "./node_modules/.bin/tsx scripts/check-automation-runtime-preflight.ts",
          "./node_modules/.bin/tsx scripts/check-openapi-contract.ts",
          "./node_modules/.bin/tsx scripts/check-automation-heartbeat-contract.ts",
        ],
      },
    };

    if (result.status !== "passed") {
      throw new Error("support closeout reconciliation smoke assertions failed");
    }
  } finally {
    const cleanupResult = await cleanupSmokeRows(cleanup);

    if (result) {
      result.cleanup = cleanupResult;
      writeArtifacts(result);
      console.log(JSON.stringify(result, null, 2));

      if (result.status !== "passed") {
        process.exit(1);
      }
    }
  }
}

async function createSmokeActor() {
  const now = new Date();
  const runId = randomUUID();
  const userId = `support-closeout-smoke-user-${runId}`;
  const apiKeyId = `support-closeout-smoke-key-${runId}`;
  const plaintextKey = `sk-agw_${randomBytes(32).toString("base64url")}`;

  await db.insert(user).values({
    id: userId,
    createdAt: now,
    email: `support-closeout-smoke-${runId}@example.invalid`,
    emailVerified: true,
    name: "Support Closeout Smoke",
    updatedAt: now,
  });

  await db.insert(apiKey).values({
    id: apiKeyId,
    canManageKeys: true,
    createdAt: now,
    keyHash: hashApiKey(plaintextKey),
    keyLast4: plaintextKey.slice(-4),
    keyPrefix: plaintextKey.slice(0, 12),
    name: "Support closeout smoke management key",
    userId,
  });

  return {
    apiKeyId,
    plaintextKey,
    userId,
  };
}

async function cleanupSmokeRows(input: {
  apiKeyId: string | null;
  closeoutLogId: string | null;
  supportActionLogId: string | null;
  userId: string | null;
}) {
  const result = {
    api_key_deleted: false,
    closeout_log_deleted: false,
    support_action_log_deleted: false,
    user_deleted: false,
  };

  if (input.closeoutLogId) {
    await db
      .delete(supportCloseoutLog)
      .where(eq(supportCloseoutLog.id, input.closeoutLogId));
    result.closeout_log_deleted = true;
  }

  if (input.supportActionLogId) {
    await db
      .delete(supportActionLog)
      .where(eq(supportActionLog.id, input.supportActionLogId));
    result.support_action_log_deleted = true;
  }

  if (input.apiKeyId) {
    await db.delete(apiKey).where(eq(apiKey.id, input.apiKeyId));
    result.api_key_deleted = true;
  }

  if (input.userId) {
    await deleteFixtureUsers([input.userId]);
    result.user_deleted = true;
  }

  return result;
}

async function responseError(label: string, response: Response) {
  return new Error(
    `${label} returned ${response.status}: ${await response.text()}`,
  );
}

function writeArtifacts(result: SmokeResult) {
  mkdirSync(".artifacts/automation", { recursive: true });
  writeFileSync(jsonArtifactPath, JSON.stringify(result, null, 2));
  writeFileSync(markdownArtifactPath, serializeMarkdown(result));
  writeFileSync(csvArtifactPath, serializeCsv(result));
}

function serializeMarkdown(result: SmokeResult) {
  return [
    "# Support closeout reconciliation smoke",
    "",
    `status: ${result.status}`,
    `checked_at: ${result.checked_at}`,
    `support_action_log_id: ${result.support_action_log_id}`,
    `support_closeout_receipt_id: ${result.support_closeout_receipt_id}`,
    `reconciliation_status: ${result.reconciliation_entry.reconciliation_status}`,
    `operator_decision: ${result.reconciliation_entry.operator_decision}`,
    `cleanup: ${JSON.stringify(result.cleanup)}`,
    "",
    "## Assertions",
    ...result.assertions.map(
      (assertion) =>
        `- ${assertion.name}: ${assertion.passed ? "passed" : "failed"}`,
    ),
    "",
    "## Next heartbeat input",
    `next_api: ${result.next_heartbeat_input.next_api}`,
    `next_full_slice: ${result.next_heartbeat_input.next_full_slice}`,
  ].join("\n");
}

function serializeCsv(result: SmokeResult) {
  const header = [
    "checked_at",
    "status",
    "support_action_log_id",
    "support_closeout_receipt_id",
    "reconciliation_status",
    "operator_decision",
    "execution_allowed",
    "close_ticket_allowed",
    "api_key_deleted",
    "support_action_log_deleted",
    "closeout_log_deleted",
    "user_deleted",
  ];

  return [
    header.join(","),
    [
      result.checked_at,
      result.status,
      result.support_action_log_id,
      result.support_closeout_receipt_id,
      result.reconciliation_entry.reconciliation_status,
      result.reconciliation_entry.operator_decision,
      String(result.reconciliation_entry.execution_control.allowed),
      String(result.reconciliation_entry.close_ticket_allowed),
      String(result.cleanup.api_key_deleted),
      String(result.cleanup.support_action_log_deleted),
      String(result.cleanup.closeout_log_deleted),
      String(result.cleanup.user_deleted),
    ]
      .map(csvCell)
      .join(","),
  ].join("\n");
}

function csvCell(value: string) {
  if (!/[",\n]/.test(value)) {
    return value;
  }

  return `"${value.replaceAll('"', '""')}"`;
}

function hashApiKey(key: string) {
  return createHash("sha256").update(key).digest("hex");
}

function loadLocalEnvDefaults(files: Array<string>) {
  for (const file of files) {
    if (!existsSync(file)) {
      continue;
    }

    const source = readFileSync(file, "utf8");

    for (const line of source.split(/\r?\n/)) {
      const trimmed = line.trim();

      if (!trimmed || trimmed.startsWith("#") || !trimmed.includes("=")) {
        continue;
      }

      const [key, ...valueParts] = trimmed.split("=");
      const name = key.trim();

      if (!name || process.env[name] !== undefined) {
        continue;
      }

      process.env[name] = unquoteEnvValue(valueParts.join("=").trim());
    }
  }
}

function unquoteEnvValue(value: string) {
  if (
    (value.startsWith('"') && value.endsWith('"')) ||
    (value.startsWith("'") && value.endsWith("'"))
  ) {
    return value.slice(1, -1);
  }

  return value;
}

main().catch((error) => {
  const result = {
    artifact_paths: {
      csv: csvArtifactPath,
      json: jsonArtifactPath,
      markdown: markdownArtifactPath,
    },
    automation_id: "openrouter",
    checked_at: new Date().toISOString(),
    commercial_feature_focus:
      "api_key_risk_support_closeout_reconciliation_smoke",
    error: {
      message: error instanceof Error ? error.message : String(error),
    },
    object: "support_closeout_reconciliation_smoke",
    status: "failed",
  };
  mkdirSync(".artifacts/automation", { recursive: true });
  writeFileSync(jsonArtifactPath, JSON.stringify(result, null, 2));
  writeFileSync(
    markdownArtifactPath,
    `# Support closeout reconciliation smoke\n\nstatus: failed\nerror: ${result.error.message}\n`,
  );
  writeFileSync(
    csvArtifactPath,
    `checked_at,status,error\n${csvCell(result.checked_at)},failed,${csvCell(result.error.message)}\n`,
  );
  console.error(JSON.stringify(result, null, 2));
  process.exit(1);
});
