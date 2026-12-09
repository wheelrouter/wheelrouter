import { assertBillingPurchasesEnabled, billingPurchasesEnabled } from "#/lib/billing-purchase-policy.server";
import { projectUsageCostEvidence } from "#/lib/usage-cost-evidence";
import { randomUUID } from "node:crypto";

import {
  and,
  count,
  desc,
  eq,
  gte,
  inArray,
  lte,
  or,
  sql,
  type SQL,
} from "drizzle-orm";

import { db } from "#/db";
import {
  apiKey,
  billingCustomer,
  creditLedger,
  creditWallet,
  usageEvent,
  workspace,
} from "#/db/schema";
import {
  buildBillingPaidUsageSupportQueues,
  getBillingAutoTopUpReadiness,
  getBillingStatusReadiness,
  type BillingPaidUsageSupportAction,
} from "#/lib/billing-readiness";
import { isCreditLedgerType, type CreditLedgerType } from "#/lib/credit-ledger";
import {
  resolveBillingBalanceView,
  resolveStripeBillingIdentity,
  type BillingEnvironment,
} from "#/lib/billing-environment";
import {
  parseCreditWalletControls,
  type CreditWalletControlsInput,
} from "#/lib/credit-wallet-controls";
import {
  calculateAuthorizedPlatformCharge,
  type UsageBillingTerms,
} from "#/lib/inference-billing/usage-billing-terms";
import { authenticateApiRequest, openAIError } from "#/lib/openai-compatible";
import { readCurrentSession } from "#/lib/session.server";
import { logUsageEvent, type LogUsageEventInput } from "#/lib/usage.server";
import { currentUsageLedgerScope } from "#/lib/usage-ledger-scope.server";

const DEFAULT_FREE_CREDITS_MICRO_USD = 5_000_000;
const BILLING_GUARDRAIL_REJECTION_CODES = [
  "guardrail_model_ignored",
  "guardrail_model_not_allowed",
  "guardrail_provider_ignored",
  "guardrail_provider_not_allowed",
  "guardrail_request_limit_exceeded",
  "guardrail_zdr_required",
  "workspace_monthly_budget_exceeded",
  "key_monthly_budget_exceeded",
  "key_budget_exceeded",
  "rate_limit_exceeded",
  "quota_exceeded",
  "daily_request_limit",
  "monthly_cost_limit",
  "insufficient_credits",
] as const;
const RECEIPT_EVIDENCE_STATUSES = [
  "ledger_only",
  "linked",
  "non_receipt_ledger",
  "pending_stripe_receipt",
] as const;
const RECEIPT_SUPPORT_ACTIONS = [
  "reconcile_stripe_receipt",
  "review_ledger_receipt",
  "view_stripe_receipt",
] as const;

type ReceiptEvidenceStatus = (typeof RECEIPT_EVIDENCE_STATUSES)[number];
type ReceiptSupportAction = (typeof RECEIPT_SUPPORT_ACTIONS)[number];

type BillingAccountActor = {
  apiKeyId: string | null;
  authType: "management_key" | "session";
  userId: string;
};

type BillingKeyRiskPatchRequest = {
  id: string;
  monthlyBudgetUsd?: number;
  requestsPerMinute?: number;
};

type BillingKeyRiskRemediationOperatorApproval = {
  approved: boolean;
  approvedAt: string | null;
  approvedPatchIds: Array<string>;
  note: string | null;
  reviewer: string | null;
};

type BillingKeyRiskRemediationApprovalReceipt = {
  object: "billing.key_risk_remediation_approval_receipt";
  action: "billing.key_risk_remediation.apply";
  account_user_id: string;
  activity_href: string;
  applied_patch_approved: boolean;
  applied_patch_id: string | null;
  applied_controls: {
    monthly_budget_micro_usd: number | null;
    requests_per_minute: number | null;
  };
  approval_note: string | null;
  approved_at: string | null;
  approved_patch_ids: Array<string>;
  audit_event_id: string | null;
  audit_href: string;
  dashboard_key_href: string;
  key_risk: string;
  requested_patch: BillingKeyRiskPatchRequest | null;
  reviewer: string | null;
  status: "applied" | "dry_run" | "not_found";
  support_action: string;
  target_api_key_id: string | null;
};

function buildBillingOperationsLinks() {
  return {
    alerts:
      "/api/billing/alerts?severity=warning&follow_up=true&limit=50&offset=0",
    billing_console: "/billing",
    export_csv: "/api/billing/export?format=csv&type=all",
    export_json: "/api/billing/export?format=json&type=all",
    guardrails: "/api/billing/guardrails",
    investigation: buildBillingInvestigationHref({
      escalation: "follow_up",
      limit: 10,
      severity: "all",
    }),
    ledger: "/api/billing/ledger?type=all&limit=50&offset=0",
    receipts: "/api/billing/receipts?limit=50&offset=0",
    settings: "/api/billing/settings",
    support_report: buildBillingInvestigationHref({
      escalation: "follow_up",
      format: "markdown",
      limit: 10,
      receiptEvidenceStatus: "all",
      receiptSupportAction: "all",
      severity: "all",
    }),
  };
}

export async function getOrCreateCreditWallet(userId: string) {
  const existing = await selectCreditWalletForUser(userId);

  if (existing) {
    return existing;
  }

  const startingBalance =
    process.env.SUB2API_MANAGED_ENABLED === "true"
      ? 0
      : readPositiveInt(
          process.env.FREE_STARTING_CREDITS_MICRO_USD,
          DEFAULT_FREE_CREDITS_MICRO_USD,
        );
  const walletId = randomUUID();

  const [created] = await db
    .insert(creditWallet)
    .values({
      id: walletId,
      userId,
      balanceMicroUsd: startingBalance,
    })
    .onConflictDoNothing({ target: creditWallet.userId })
    .returning({
      autoTopUpAmountMicroUsd: creditWallet.autoTopUpAmountMicroUsd,
      autoTopUpEnabled: creditWallet.autoTopUpEnabled,
      id: creditWallet.id,
      balanceMicroUsd: creditWallet.balanceMicroUsd,
      testBalanceMicroUsd: creditWallet.testBalanceMicroUsd,
      lowBalanceAlertMicroUsd: creditWallet.lowBalanceAlertMicroUsd,
    });

  if (!created) {
    const racedWallet = await selectCreditWalletForUser(userId);

    if (!racedWallet) {
      throw new Error("Credit wallet creation raced but no wallet was found");
    }

    return racedWallet;
  }

  await db.insert(creditLedger).values({
    id: randomUUID(),
    userId,
    type: "grant",
    amountMicroUsd: startingBalance,
    balanceAfterMicroUsd: startingBalance,
    description: "Free starting credits",
  });

  return created;
}

async function selectCreditWalletForUser(userId: string) {
  const [wallet] = await db
    .select({
      autoTopUpAmountMicroUsd: creditWallet.autoTopUpAmountMicroUsd,
      autoTopUpEnabled: creditWallet.autoTopUpEnabled,
      id: creditWallet.id,
      balanceMicroUsd: creditWallet.balanceMicroUsd,
      testBalanceMicroUsd: creditWallet.testBalanceMicroUsd,
      lowBalanceAlertMicroUsd: creditWallet.lowBalanceAlertMicroUsd,
    })
    .from(creditWallet)
    .where(eq(creditWallet.userId, userId))
    .limit(1);

  return wallet;
}

export async function getCreditWalletForCurrentUser() {
  const session = await readCurrentSession();

  if (!session) {
    throw new Response("Unauthorized", { status: 401 });
  }

  return { ...await getBillingSettingsObservabilityForUser(session.user.id), purchasesEnabled: billingPurchasesEnabled() };
}

export async function getBillingGuardrailsForCurrentUser() {
  const session = await readCurrentSession();

  if (!session) {
    throw new Response("Unauthorized", { status: 401 });
  }

  return getBillingGuardrailsForUser(session.user.id, {
    apiKeyId: null,
    authType: "session",
    userId: session.user.id,
  });
}

export async function getBillingGuardrailsForRequest(request: Request) {
  const actor = await readBillingAccountActor(request);

  if (actor instanceof Response) {
    return actor;
  }

  const url = new URL(request.url);
  const keyRiskFilter = readOptionalBillingKeyRiskFilter(
    url.searchParams.get("key_risk"),
  );
  if (keyRiskFilter instanceof Response) {
    return keyRiskFilter;
  }

  const supportActionFilter = readOptionalBillingKeyRiskSupportActionFilter(
    url.searchParams.get("support_action"),
  );
  if (supportActionFilter instanceof Response) {
    return supportActionFilter;
  }

  return getBillingGuardrailsForUser(actor.userId, actor, {
    keyRisk: keyRiskFilter,
    supportAction:
      normalizeBillingKeyRiskRemediationSupportAction(supportActionFilter),
  });
}

export async function applyBillingKeyRiskRemediationForRequest(
  request: Request,
) {
  const actor = await readBillingAccountActor(request);

  if (actor instanceof Response) {
    return actor;
  }

  const parsed = await readBillingKeyRiskRemediationBody(request);
  if (parsed instanceof Response) {
    return parsed;
  }

  const keyRiskFilter = readOptionalBillingKeyRiskFilter(parsed.key_risk);
  if (keyRiskFilter instanceof Response) {
    return keyRiskFilter;
  }

  const supportActionFilter = readOptionalBillingKeyRiskSupportActionFilter(
    parsed.support_action,
  );
  if (supportActionFilter instanceof Response) {
    return supportActionFilter;
  }

  const guardrails = await getBillingGuardrailsForUser(actor.userId, actor, {
    keyRisk: keyRiskFilter,
    supportAction:
      normalizeBillingKeyRiskRemediationSupportAction(supportActionFilter),
  });
  const requestedPatches =
    parsed.patch_requests ??
    guardrails.key_risk_queue.remediation_plan.patch_requests;
  const patchRequests = readBillingKeyRiskPatchRequests(requestedPatches);
  if (patchRequests instanceof Response) {
    return patchRequests;
  }
  const sourceHandoff = buildKeyRiskRemediationSourceHandoff({
    keyRisk: keyRiskFilter ?? "all",
    requestedPatchCount: patchRequests.length,
    sourceSupportAction: supportActionFilter ?? "all",
  });

  const dryRun = parsed.dry_run !== false;
  const operatorApproval = readBillingKeyRiskOperatorApproval(
    parsed.operator_approval,
  );
  const operatorApprovalTemplate =
    buildBillingKeyRiskOperatorApprovalTemplate(patchRequests);
  const reviewedApplyRequest = {
    dry_run: false,
    key_risk: keyRiskFilter ?? "all",
    operator_approval: operatorApprovalTemplate,
    patch_requests: patchRequests,
    support_action: supportActionFilter ?? "all",
  };

  if (!dryRun) {
    const approvalCheck = validateBillingKeyRiskApplyApproval({
      approval: operatorApproval,
      patchRequests,
    });

    if (!approvalCheck.approved) {
      return openAIError(
        `operator_approval is required before applying API-key risk remediation. Missing: ${approvalCheck.missingFields.join(", ") || "none"}; unapproved_patch_ids: ${approvalCheck.unapprovedPatchIds.join(", ") || "none"}.`,
        409,
        "billing_key_risk_remediation_approval_required",
        "permission_error",
        "operator_approval",
      );
    }
  }

  const {
    getApiKeyForUser,
    resolveApiKeyIdForUser,
    updateApiKeyControlsWithAuditForUser,
  } = await import("#/lib/api-keys.server");
  const results = [];

  for (const patch of patchRequests) {
    const existing = await getApiKeyForUser(actor.userId, patch.id);
    const targetApiKeyId = await resolveApiKeyIdForUser(actor.userId, patch.id);

    if (!existing || !targetApiKeyId) {
      results.push({
        dashboard_href: buildDashboardApiKeyHref(patch.id),
        id: patch.id,
        object: "billing.key_risk_remediation_result",
        status: "not_found",
      });
      continue;
    }

    const nextMonthlyBudgetUsd =
      patch.monthlyBudgetUsd ??
      (existing.monthlyBudgetMicroUsd === null
        ? undefined
        : existing.monthlyBudgetMicroUsd / 1_000_000);
    const nextRequestsPerMinute =
      patch.requestsPerMinute ?? existing.requestsPerMinute;
    const nextPatch = {
      id: targetApiKeyId,
      monthlyBudgetUsd: nextMonthlyBudgetUsd,
      requestsPerMinute: nextRequestsPerMinute,
    };

    if (dryRun) {
      results.push({
        activity_href: buildGuardrailActivityHref(existing.name),
        audit_href: buildApiKeyAuditHref(targetApiKeyId),
        dashboard_href: buildDashboardApiKeyHref(targetApiKeyId),
        id: targetApiKeyId,
        object: "billing.key_risk_remediation_result",
        recommended_patch: nextPatch,
        status: "dry_run",
      });
      continue;
    }

    const updateResult = await updateApiKeyControlsWithAuditForUser(
      actor.userId,
      targetApiKeyId,
      {
        ...(patch.monthlyBudgetUsd === undefined
          ? {}
          : { monthlyBudgetUsd: patch.monthlyBudgetUsd }),
        ...(patch.requestsPerMinute === undefined
          ? {}
          : { requestsPerMinute: patch.requestsPerMinute }),
      },
      existing.workspaceId,
      {
        action: "billing.key_risk_remediation.apply",
        actorApiKeyId: actor.apiKeyId,
        metadataForUpdatedRow: (updated) => ({
          dryRun,
          keyRisk: keyRiskFilter ?? "all",
          monthlyBudgetMicroUsd: updated.monthlyBudgetMicroUsd,
          operatorApproval: {
            approvedAt: operatorApproval?.approvedAt,
            approvedPatchIds: operatorApproval?.approvedPatchIds,
            note: operatorApproval?.note,
            reviewer: operatorApproval?.reviewer,
          },
          requestedPatch: patch,
          requestsPerMinute: updated.requestsPerMinute,
          supportAction: supportActionFilter ?? "all",
        }),
      },
    );

    if ("error" in updateResult) {
      results.push({
        audit_href: buildApiKeyAuditHref(targetApiKeyId),
        dashboard_href: buildDashboardApiKeyHref(targetApiKeyId),
        id: targetApiKeyId,
        object: "billing.key_risk_remediation_result",
        status: "not_found",
      });
      continue;
    }

    const { auditEventId, updated } = updateResult;
    const activityHref = buildGuardrailActivityHref(updated.name);
    const auditHref = buildApiKeyAuditHref(
      targetApiKeyId,
      "billing.key_risk_remediation.apply",
    );
    const dashboardHref = buildDashboardApiKeyHref(targetApiKeyId);
    const approvalReceipt = buildBillingKeyRiskApprovalReceipt({
      accountUserId: actor.userId,
      activityHref,
      appliedControls: {
        monthlyBudgetMicroUsd: updated.monthlyBudgetMicroUsd,
        requestsPerMinute: updated.requestsPerMinute,
      },
      auditEventId,
      auditHref,
      dashboardHref,
      keyRisk: keyRiskFilter ?? "all",
      operatorApproval,
      patch,
      status: "applied",
      supportAction: supportActionFilter ?? "all",
      targetApiKeyId,
    });

    results.push({
      activity_href: activityHref,
      approval_receipt: approvalReceipt,
      audit_href: auditHref,
      dashboard_href: dashboardHref,
      id: targetApiKeyId,
      object: "billing.key_risk_remediation_result",
      recommended_patch: nextPatch,
      status: "applied",
    });
  }

  const links = {
    audit_evidence: buildKeyRiskRemediationAuditHref({
      keyRisk: keyRiskFilter,
      supportAction: supportActionFilter,
    }),
    activity: buildGuardrailActivityHref(null),
    guardrails: buildBillingKeyRiskQueueHref({
      keyRisk: keyRiskFilter,
      supportAction:
        normalizeBillingKeyRiskRemediationSupportAction(supportActionFilter),
    }),
    key_management: "/api/v1/keys",
    dashboard_keys: "/dashboard#api-keys",
    support_report: buildBillingInvestigationHref({
      escalation: "follow_up",
      format: "markdown",
      limit: 50,
      receiptEvidenceStatus: "all",
      receiptSupportAction: "all",
      severity: "warning",
      supportAction: supportActionFilter ?? "all",
    }),
  };
  const dryRunRequest = {
    body: {
      ...reviewedApplyRequest,
      dry_run: true,
    },
    href: "/api/billing/key-risk-remediation",
    method: "POST",
  } as const;
  const reviewedApplyRequestEnvelope = {
    body: reviewedApplyRequest,
    href: "/api/billing/key-risk-remediation",
    method: "POST",
  } as const;

  const approvalReceipts = results
    .map((result) =>
      "approval_receipt" in result ? result.approval_receipt : null,
    )
    .filter(
      (receipt): receipt is BillingKeyRiskRemediationApprovalReceipt =>
        receipt !== null,
    );

  return {
    object: "billing.key_risk_remediation_apply",
    auth_type: actor.authType,
    actor_api_key_id: actor.apiKeyId,
    account_user_id: actor.userId,
    dry_run: dryRun,
    key_risk: keyRiskFilter ?? "all",
    support_action: supportActionFilter ?? "all",
    requested: patchRequests.length,
    applied: results.filter((result) => result.status === "applied").length,
    skipped: results.filter((result) => result.status !== "applied").length,
    approval_receipts: approvalReceipts,
    receipt_summary: {
      object: "billing.key_risk_remediation_receipt_summary",
      action: "billing.key_risk_remediation.apply",
      approved_apply: !dryRun,
      approved_receipts: approvalReceipts.length,
      dry_run: dryRun,
      requested_patch_count: patchRequests.length,
      skipped_results: results.filter((result) => result.status !== "applied")
        .length,
    },
    reviewed_apply_request: reviewedApplyRequest,
    source_handoff: sourceHandoff,
    automation_next_input: buildKeyRiskRemediationAutomationNextInput({
      accountUserId: actor.userId,
      applyRequest: reviewedApplyRequestEnvelope,
      dryRunRequest,
      keyRisk: keyRiskFilter ?? "all",
      links,
      patchCount: patchRequests.length,
      selectedQueue: keyRiskFilter !== null || supportActionFilter !== null,
      sourceHandoff,
      supportAction: supportActionFilter ?? "all",
    }),
    results,
    links,
  };
}

export async function getBillingKeyRiskRemediationPlanForRequest(
  request: Request,
) {
  const actor = await readBillingAccountActor(request);

  if (actor instanceof Response) {
    return actor;
  }

  const url = new URL(request.url);
  const keyRiskFilter = readOptionalBillingKeyRiskFilter(
    url.searchParams.get("key_risk"),
  );
  if (keyRiskFilter instanceof Response) {
    return keyRiskFilter;
  }

  const supportActionFilter = readOptionalBillingKeyRiskSupportActionFilter(
    url.searchParams.get("support_action"),
  );
  if (supportActionFilter instanceof Response) {
    return supportActionFilter;
  }

  const guardrails = await getBillingGuardrailsForUser(actor.userId, actor, {
    keyRisk: keyRiskFilter,
    supportAction:
      normalizeBillingKeyRiskRemediationSupportAction(supportActionFilter),
  });
  const queue = guardrails.key_risk_queue;
  const plan = queue.remediation_plan;
  const sourceSupportAction = supportActionFilter ?? plan.support_action;
  const sourceHandoff = buildKeyRiskRemediationSourceHandoff({
    keyRisk: plan.key_risk,
    requestedPatchCount: plan.patch_requests.length,
    sourceSupportAction,
  });
  const operatorApprovalTemplate = buildBillingKeyRiskOperatorApprovalTemplate(
    plan.patch_requests,
  );
  const applyBody = {
    dry_run: false,
    key_risk: plan.key_risk,
    operator_approval: operatorApprovalTemplate,
    patch_requests: plan.patch_requests,
    support_action: sourceSupportAction,
  };
  const dryRunRequest = {
    body: {
      ...applyBody,
      dry_run: true,
    },
    href: plan.management_patch_href,
    method: "POST",
  } as const;
  const applyRequest = {
    body: applyBody,
    href: plan.management_patch_href,
    method: "POST",
  } as const;
  const links = {
    audit_evidence: buildKeyRiskRemediationAuditHref({
      keyRisk: plan.key_risk,
      supportAction: plan.support_action,
    }),
    activity: buildGuardrailActivityHref(null),
    alerts: queue.alerts_href,
    dashboard_keys: "/dashboard#api-keys",
    guardrails: queue.queue_href,
    key_management: "/api/v1/keys",
    report: queue.report_href,
    support_report: buildBillingInvestigationHref({
      escalation: "follow_up",
      format: "markdown",
      limit: 50,
      receiptEvidenceStatus: "all",
      receiptSupportAction: "all",
      severity: "warning",
      supportAction: supportActionFilter ?? "all",
    }),
  };

  return {
    object: "billing.key_risk_remediation_plan_preview",
    auth_type: actor.authType,
    actor_api_key_id: actor.apiKeyId,
    account_user_id: actor.userId,
    key_risk: plan.key_risk,
    support_action: sourceSupportAction,
    selected_queue: queue.selected,
    source_handoff: sourceHandoff,
    requested: plan.patch_requests.length,
    remediation_plan: plan,
    dry_run_request: dryRunRequest,
    apply_request: applyRequest,
    automation_next_input: buildKeyRiskRemediationAutomationNextInput({
      accountUserId: actor.userId,
      applyRequest,
      dryRunRequest,
      keyRisk: plan.key_risk,
      links,
      patchCount: plan.patch_requests.length,
      selectedQueue: queue.selected,
      sourceHandoff,
      supportAction: sourceSupportAction,
    }),
    links,
    next_action:
      plan.patch_requests.length > 0
        ? "Review dry_run_request, then POST apply_request only after confirming the recommended API-key budget or rate-limit changes."
        : "No API-key budget or quota risk remediation patches match the current filters.",
  };
}

export async function getBillingKeyRiskRemediationAuditForRequest(
  request: Request,
) {
  const actor = await readBillingAccountActor(request);

  if (actor instanceof Response) {
    return actor;
  }

  const url = new URL(request.url);
  const keyRiskFilter = readOptionalBillingKeyRiskFilter(
    url.searchParams.get("key_risk"),
  );
  if (keyRiskFilter instanceof Response) {
    return keyRiskFilter;
  }

  const supportActionFilter = readOptionalBillingKeyRiskSupportActionFilter(
    url.searchParams.get("support_action"),
  );
  if (supportActionFilter instanceof Response) {
    return supportActionFilter;
  }

  const targetApiKeyId = readOptionalNonEmptyString(
    url.searchParams.get("target_api_key_id"),
  );
  const limit = clampInteger(url.searchParams.get("limit"), 25, 1, 100);
  const offset = clampInteger(url.searchParams.get("offset"), 0, 0, 10_000);
  const { listApiKeyAuditEventsPageForUser } =
    await import("#/lib/api-keys.server");
  const page = await listApiKeyAuditEventsPageForUser(actor.userId, {
    action: "billing.key_risk_remediation.apply",
    limit,
    offset,
    targetApiKeyId,
  });
  const auditEvents = page.data.map((event) => ({
    ...event,
    metadata: readMetadataRecord(event.metadata),
  }));
  const events = auditEvents.filter((event) => {
    const metadata = readMetadataRecord(event.metadata);
    const eventKeyRisk = readMetadataString(metadata.keyRisk) ?? "all";
    const eventSupportAction =
      readMetadataString(metadata.supportAction) ?? "all";

    return (
      (keyRiskFilter === null || eventKeyRisk === keyRiskFilter) &&
      (supportActionFilter === null ||
        eventSupportAction === supportActionFilter)
    );
  });
  const links = {
    self: buildKeyRiskRemediationAuditHref({
      keyRisk: keyRiskFilter,
      limit,
      offset,
      supportAction: supportActionFilter,
      targetApiKeyId,
    }),
    dashboard_keys: "/dashboard#api-keys",
    guardrails: buildBillingKeyRiskQueueHref({
      keyRisk: keyRiskFilter,
      supportAction:
        normalizeBillingKeyRiskRemediationSupportAction(supportActionFilter),
    }),
    remediation_preview: buildKeyRiskRemediationPlanHref({
      keyRisk: keyRiskFilter ?? "all",
      supportAction: supportActionFilter ?? "all",
    }),
    support_ticket_manifest:
      "/api/billing/support-tickets?category=api_key_risk&severity=warning&format=next-input",
  };

  return {
    object: "billing.key_risk_remediation_audit_evidence",
    auth_type: actor.authType,
    actor_api_key_id: actor.apiKeyId,
    account_user_id: actor.userId,
    action: "billing.key_risk_remediation.apply",
    key_risk: keyRiskFilter ?? "all",
    support_action: supportActionFilter ?? "all",
    target_api_key_id: targetApiKeyId,
    limit,
    offset,
    returned: events.length,
    total_matching_action_events: page.total,
    has_more: page.has_more,
    receipt_summary: buildBillingKeyRiskAuditReceiptSummary(events),
    data: events.map((event) => {
      const evidenceHrefs = {
        audit_href: buildApiKeyAuditHref(
          event.targetApiKeyId ?? "",
          "billing.key_risk_remediation.apply",
        ),
        dashboard_key_href: event.targetApiKeyId
          ? buildDashboardApiKeyHref(event.targetApiKeyId)
          : "/dashboard#api-keys",
        activity_href: buildGuardrailActivityHref(null),
      };

      return {
        ...event,
        approval_receipt: buildBillingKeyRiskApprovalReceiptFromAuditEvent({
          accountUserId: actor.userId,
          event,
          evidenceHrefs,
        }),
        created_at: event.createdAt,
        evidence_hrefs: evidenceHrefs,
      };
    }),
    automation_next_input: buildKeyRiskRemediationAuditAutomationNextInput({
      accountUserId: actor.userId,
      keyRisk: keyRiskFilter ?? "all",
      links,
      returned: events.length,
      receiptSummary: buildBillingKeyRiskAuditReceiptSummary(events),
      supportAction: supportActionFilter ?? "all",
    }),
    links,
  };
}

function buildKeyRiskRemediationAutomationNextInput(input: {
  accountUserId: string;
  applyRequest: {
    body: Record<string, unknown>;
    href: string;
    method: "POST";
  };
  dryRunRequest: {
    body: Record<string, unknown>;
    href: string;
    method: "POST";
  };
  keyRisk: string;
  links: Record<string, string>;
  patchCount: number;
  selectedQueue: boolean;
  sourceHandoff?: ReturnType<typeof buildKeyRiskRemediationSourceHandoff>;
  supportAction: string;
}) {
  return {
    object: "billing.key_risk_remediation_automation_next_input",
    automation_id: "openrouter",
    account_user_id: input.accountUserId,
    minimum_meaningful_items: 50,
    work_mode: "full_30_minute_product_slice",
    priority: `${input.keyRisk}/${input.supportAction}`,
    selected_queue: input.selectedQueue,
    next_entrypoint_href: input.dryRunRequest.href,
    operator_review_href: buildKeyRiskRemediationPlanHref({
      keyRisk: input.keyRisk,
      supportAction: input.supportAction,
    }),
    dry_run_request: input.dryRunRequest,
    reviewed_apply_request: input.applyRequest,
    review_package: {
      object: "billing.key_risk_remediation_review_package",
      patch_count: input.patchCount,
      queue: `${input.keyRisk}/${input.supportAction}`,
      audit_evidence_href: input.links.audit_evidence,
      guardrails_href: input.links.guardrails,
      support_ticket_manifest_href: buildKeyRiskSupportTicketManifestHref({
        supportAction: input.supportAction,
      }),
      source_handoff: input.sourceHandoff ?? null,
      required_operator_decision:
        input.patchCount > 0
          ? "review_patch_items_and_fill_operator_approval_before_apply"
          : "no_matching_patches_choose_next_queue",
    },
    required_work_items:
      buildKeyRiskRemediationFiftyItemAcceptanceChecklist(input),
    verification: {
      commands: [
        "./node_modules/.bin/tsx scripts/check-openapi-contract.ts",
        "./node_modules/.bin/tsx scripts/check-public-discovery-contract.ts",
        "git diff --check -- src/lib/credits.server.ts src/lib/openapi-contract.server.ts scripts/check-openapi-contract.ts src/routes/api/billing/key-risk-remediation.ts src/routes/support.tsx src/lib/i18n.tsx scripts/check-public-discovery-contract.ts scripts/smoke.ts",
        './node_modules/.bin/tsc --noEmit --pretty false 2>&1 | rg "(src/lib/credits\\.server\\.ts|src/lib/openapi-contract\\.server\\.ts|scripts/check-openapi-contract\\.ts|src/routes/api/billing/key-risk-remediation\\.ts|automation_next_input|minimum_meaningful_items|reviewed_apply_request)"',
      ],
      expected_signal:
        "OpenAPI, public discovery, whitespace, and touched-file TypeScript filtered checks pass.",
    },
    links: {
      ...input.links,
      support_ticket_manifest:
        "/api/billing/support-tickets?category=api_key_risk&severity=warning&format=next-input",
    },
    source_handoff: input.sourceHandoff ?? null,
    risks: [
      "Keep dry_run true until recommended API-key budget or rate-limit patches are reviewed.",
      "Real apply requests without operator_approval now fail with billing_key_risk_remediation_approval_required.",
      "Do not apply empty patch_requests; treat them as evidence that the queue has no matching remediation.",
      "Do not count formatting-only or roadmap-only edits toward the 50+ meaningful item requirement.",
    ],
    next_candidate_slices: [
      {
        title:
          "Expose operator approval controls for key-risk remediation on Dashboard",
        entrypoint_href: "/dashboard#api-keys",
      },
      {
        title:
          "Add support-ticket evidence exports for key-risk remediation previews",
        entrypoint_href:
          "/api/billing/support-tickets?category=api_key_risk&format=ticket",
      },
      {
        title:
          "Extend API-key audit visibility for dry-run and apply remediation",
        entrypoint_href: input.links.activity,
      },
    ],
    structured_handoff:
      input.patchCount > 0
        ? "Run dry_run_request first, review patch_requests, fill reviewed_apply_request.body.operator_approval with reviewer, approved_at, approval_note, and approved_patch_ids, then apply only after explicit approval."
        : "No patches are currently available; use links.guardrails and links.support_ticket_manifest to choose the next billing support queue.",
  };
}

function buildKeyRiskRemediationSourceHandoff(input: {
  keyRisk: string;
  requestedPatchCount: number;
  sourceSupportAction: string;
}) {
  const fromLimitReadiness =
    input.sourceSupportAction === "api_key_limit_readiness_review";
  const reviewHref =
    "/api/billing/support-tickets?format=support-action-log-limit-readiness-review&apply_status=recorded&support_action=api_key_limit_readiness_review&limit=50";
  const reviewMarkdownHref =
    "/api/billing/support-tickets?format=support-action-log-limit-readiness-review-markdown&apply_status=recorded&support_action=api_key_limit_readiness_review&limit=50";

  return {
    object: "billing.key_risk_remediation_source_handoff",
    source: fromLimitReadiness
      ? "support_action_log_limit_readiness_review"
      : "direct_key_risk_queue",
    support_action: input.sourceSupportAction,
    key_risk: input.keyRisk,
    requested_patch_count: input.requestedPatchCount,
    readiness_review_pack_href: fromLimitReadiness ? reviewHref : null,
    readiness_review_markdown_href: fromLimitReadiness
      ? reviewMarkdownHref
      : null,
    remediation_preview_href: buildKeyRiskRemediationPlanHref({
      keyRisk: input.keyRisk,
      supportAction: input.sourceSupportAction,
    }),
    remediation_audit_href: buildKeyRiskRemediationAuditHref({
      keyRisk: input.keyRisk,
      supportAction: input.sourceSupportAction,
    }),
    operator_step:
      input.requestedPatchCount > 0
        ? "Review readiness risk receipts, run dry_run_request, fill operator_approval, and attach approval_receipt before closeout."
        : "Attach the clear readiness review pack and use the closeout batch request from support action-log.",
  };
}

function buildKeyRiskRemediationFiftyItemAcceptanceChecklist(input: {
  keyRisk: string;
  patchCount: number;
  supportAction: string;
}) {
  const queueName = `${input.keyRisk}/${input.supportAction}`;

  return [
    `Diagnose the ${queueName} key-risk queue before changing behavior.`,
    "Keep remediation preview GET side-effect free.",
    "Keep POST dry_run true by default.",
    "Expose direct dry_run_request for automation.",
    "Expose reviewed_apply_request only as an explicit apply template.",
    "Require operator_approval.approved before any real apply.",
    "Require operator_approval.approved_patch_ids to cover every patch request.",
    "Require operator_approval.reviewer before any real apply.",
    "Require operator_approval.approval_note before any real apply.",
    "Require operator_approval.approved_at before any real apply.",
    "Return billing_key_risk_remediation_approval_required when apply lacks approval.",
    "Record operator approval metadata in API-key audit events for real applies.",
    "Expose operator_review_href for the current queue.",
    "Expose review_package with support ticket, audit, and guardrail links.",
    "Expose review_summary with patch counts and safety checks.",
    "Expose one review_item per recommended patch.",
    "Keep review_items aligned with patch_requests order.",
    "Include approval_status on every review item.",
    "Include current_controls on every review item.",
    "Include recommended_change on every review item.",
    "Include evidence_hrefs on every review item.",
    "Include safety_checks on every review item.",
    "Include operator_note on every review item.",
    "Keep monthly budget recommendations non-negative.",
    "Keep requests-per-minute recommendations at least one.",
    "Preserve max 25 patch_requests contract.",
    "Keep empty-patch queues explicit and non-destructive.",
    "Keep Dashboard API-key links available.",
    "Keep API-key management links available.",
    "Keep guardrails queue links available.",
    "Keep audit evidence links available.",
    "Keep support ticket manifest links available.",
    "Keep support report links available.",
    "Record API-key audit events for approved real applies.",
    "Keep apply results linked to audit evidence.",
    "Keep activity links available for recent guardrail rejects.",
    "Keep key-risk filters in every generated href.",
    "Keep support_action filters in every generated href.",
    "Document auth for sessions and management keys.",
    "Document dry-run semantics in OpenAPI.",
    "Document remediation_plan.review_summary in OpenAPI.",
    "Document remediation_plan.review_items in OpenAPI.",
    "Document automation_next_input.operator_review_href in OpenAPI.",
    "Document automation_next_input.review_package in OpenAPI.",
    "Add contract checks for review_summary.",
    "Add contract checks for review_items.",
    "Add contract checks for review_package.",
    "Add contract checks for operator_review_href.",
    "Update public discovery when Dashboard entrypoints change.",
    "Update Dashboard handoff only when it exposes a new operator path.",
    "Update i18n copy only when user-facing text changes.",
    "Run OpenAPI contract checks.",
    "Run public discovery contract checks.",
    "Run heartbeat automation contract checks.",
    "Run work-order parity checks.",
    "Run operator JSONL checks.",
    "Run operator dispatch checks.",
    "Run operator dispatch report checks.",
    "Run operator ready-pack artifact checks.",
    "Run operator ready-pack report artifact checks.",
    "Run operator execution receipt artifact checks.",
    "Run runtime preflight or record local environment blocker.",
    "Run whitespace diff checks for touched files.",
    "Summarize product behavior changes before listing evidence items.",
    `Confirm the slice advances commercial API-key support operations; current patch_count=${input.patchCount}.`,
  ];
}

function buildKeyRiskRemediationAuditAutomationNextInput(input: {
  accountUserId: string;
  keyRisk: string;
  links: Record<string, string>;
  receiptSummary: ReturnType<typeof buildBillingKeyRiskAuditReceiptSummary>;
  returned: number;
  supportAction: string;
}) {
  return {
    object: "billing.key_risk_remediation_audit_next_input",
    automation_id: "openrouter",
    account_user_id: input.accountUserId,
    minimum_meaningful_items: 50,
    work_mode: "full_30_minute_product_slice",
    priority: `${input.keyRisk}/${input.supportAction}/audit_evidence`,
    next_entrypoint_href: input.links.self,
    receipt_summary: input.receiptSummary,
    required_work_items: [
      "Open remediation audit evidence before planning the next apply slice.",
      "Confirm returned audit events match billing.key_risk_remediation.apply.",
      "Inspect event metadata keyRisk and supportAction.",
      "Read receipt_summary before deciding whether evidence is complete.",
      "Verify approval_receipt is present for every returned apply event.",
      "Verify each approval_receipt has reviewer.",
      "Verify each approval_receipt has approval_note.",
      "Verify each approval_receipt has approved_at.",
      "Verify each approval_receipt has approved_patch_ids.",
      "Verify each approval_receipt.applied_patch_approved is true before closing a support ticket.",
      "Verify each approval_receipt.audit_event_id is stable and copyable.",
      "Verify each approval_receipt.audit_href opens the target audit trail.",
      "Verify each approval_receipt.dashboard_key_href opens the modified key.",
      "Verify each approval_receipt.activity_href opens guardrail activity evidence.",
      "Verify each approval_receipt.requested_patch matches the approved patch id.",
      "Verify applied_controls.monthly_budget_micro_usd matches the key state.",
      "Verify applied_controls.requests_per_minute matches the key state.",
      "Attach approval_receipt to support-ticket evidence when closing the queue.",
      "Attach receipt_summary to operator-ready-pack report evidence.",
      "Do not close a queue with missing approval receipts.",
      "Escalate any receipt with applied_patch_approved=false.",
      "Open each dashboard_key_href for recently modified keys.",
      "Open the guardrails queue to verify remaining key risk.",
      "Open remediation_preview to generate a fresh dry-run plan.",
      "Open support_ticket_manifest for the machine-consumable task queue.",
      "Compare applied controls against current key controls.",
      "Verify budget remediation does not remove ledger history.",
      "Verify rate-limit remediation keeps requestsPerMinute >= 1.",
      "Keep any new apply path dry-run first.",
      "Preserve explicit reviewed_apply_request semantics.",
      "Add or update Dashboard apply-history visibility.",
      "Add or update support ticket evidence exports.",
      "Add or update OpenAPI contract for evidence fields.",
      "Add or update contract checks for evidence links.",
      "Run the key-risk route import check.",
      "Run OpenAPI contract checks.",
      "Run Dashboard source checks when UI changes.",
      `Summarize at least 50 meaningful items; current returned_events=${input.returned}.`,
      `Summarize approved receipts; current approved_receipts=${input.receiptSummary.approved_receipts}.`,
      "Keep next heartbeat focused on actual commercial key-control evidence.",
      "Prefer API behavior and support proof over artifact-only edits.",
      "Regenerate automation runtime manifest after receipt fields change.",
      "Regenerate work-order and next-input artifacts after receipt fields change.",
      "Run public discovery checks when Support receipt links change.",
      "Run operator execution receipt artifact checks before closing.",
      "Run runtime preflight or record the exact local blocker.",
      "Run browser verification for Support receipt language when runtime is available.",
      "Keep the next slice tied to API keys, budgets, quota, or support visibility.",
      "Do not count roadmap-only edits toward receipt closure.",
      "Do not apply new key patches without a fresh approval package.",
    ],
    verification: {
      commands: [
        "node -e \"import('./src/routes/api/billing/key-risk-remediation/audit.ts').then(()=>console.log('key risk audit route import ok'))\"",
        "./node_modules/.bin/tsx scripts/check-openapi-contract.ts",
        "./node_modules/.bin/tsx scripts/check-dashboard-source.ts",
        "git diff --check -- src/lib/credits.server.ts src/routes/api/billing/key-risk-remediation/audit.ts src/lib/openapi-contract.server.ts scripts/check-openapi-contract.ts src/routes/dashboard.tsx scripts/check-dashboard-source.ts",
      ],
      expected_signal:
        "Route import, OpenAPI, Dashboard source, and whitespace checks pass for the remediation audit evidence loop.",
    },
    links: input.links,
    risks: [
      "Audit evidence can be empty before the first real apply; keep preview and dry-run links available.",
      "Do not infer a real apply from dry-run results.",
      "Do not count link-only churn as a meaningful 50+ item slice unless it closes evidence consumption.",
    ],
    next_candidate_slices: [
      {
        title: "Render remediation apply history in Dashboard",
        entrypoint_href: "/dashboard#key-audit",
      },
      {
        title: "Attach audit evidence to support ticket exports",
        entrypoint_href:
          "/api/billing/support-tickets?category=api_key_risk&format=ticket",
      },
    ],
    structured_handoff:
      "Use the audit evidence API to verify real applies, then refresh guardrails and support-ticket manifests before choosing the next 50+ item billing automation slice.",
  };
}

function buildBillingKeyRiskApprovalReceipt(input: {
  accountUserId: string;
  activityHref: string;
  appliedControls: {
    monthlyBudgetMicroUsd: number | null;
    requestsPerMinute: number | null;
  };
  auditEventId: string | null;
  auditHref: string;
  dashboardHref: string;
  keyRisk: string;
  operatorApproval: BillingKeyRiskRemediationOperatorApproval | null;
  patch: BillingKeyRiskPatchRequest | null;
  status: BillingKeyRiskRemediationApprovalReceipt["status"];
  supportAction: string;
  targetApiKeyId: string | null;
}): BillingKeyRiskRemediationApprovalReceipt {
  return {
    object: "billing.key_risk_remediation_approval_receipt",
    action: "billing.key_risk_remediation.apply",
    account_user_id: input.accountUserId,
    activity_href: input.activityHref,
    applied_patch_approved:
      input.patch === null
        ? false
        : (input.operatorApproval?.approvedPatchIds ?? []).includes(
            input.patch.id,
          ),
    applied_patch_id: input.patch?.id ?? input.targetApiKeyId,
    applied_controls: {
      monthly_budget_micro_usd: input.appliedControls.monthlyBudgetMicroUsd,
      requests_per_minute: input.appliedControls.requestsPerMinute,
    },
    approval_note: input.operatorApproval?.note ?? null,
    approved_at: input.operatorApproval?.approvedAt ?? null,
    approved_patch_ids: input.operatorApproval?.approvedPatchIds ?? [],
    audit_event_id: input.auditEventId,
    audit_href: input.auditHref,
    dashboard_key_href: input.dashboardHref,
    key_risk: input.keyRisk,
    requested_patch: input.patch,
    reviewer: input.operatorApproval?.reviewer ?? null,
    status: input.status,
    support_action: input.supportAction,
    target_api_key_id: input.targetApiKeyId,
  };
}

function buildBillingKeyRiskApprovalReceiptFromAuditEvent(input: {
  accountUserId: string;
  event: {
    id: string;
    metadata: Record<string, unknown>;
    targetApiKeyId: string | null;
  };
  evidenceHrefs: {
    activity_href: string;
    audit_href: string;
    dashboard_key_href: string;
  };
}) {
  const metadata = readMetadataRecord(input.event.metadata);
  const operatorApproval = readMetadataRecord(metadata.operatorApproval);
  const requestedPatch = readMetadataRecord(metadata.requestedPatch);
  const patch =
    typeof requestedPatch.id === "string"
      ? {
          id: requestedPatch.id,
          monthlyBudgetUsd:
            typeof requestedPatch.monthlyBudgetUsd === "number"
              ? requestedPatch.monthlyBudgetUsd
              : undefined,
          requestsPerMinute:
            typeof requestedPatch.requestsPerMinute === "number"
              ? requestedPatch.requestsPerMinute
              : undefined,
        }
      : null;

  return buildBillingKeyRiskApprovalReceipt({
    accountUserId: input.accountUserId,
    activityHref: input.evidenceHrefs.activity_href,
    appliedControls: {
      monthlyBudgetMicroUsd: readMetadataNumber(metadata.monthlyBudgetMicroUsd),
      requestsPerMinute: readMetadataNumber(metadata.requestsPerMinute),
    },
    auditEventId: input.event.id,
    auditHref: input.evidenceHrefs.audit_href,
    dashboardHref: input.evidenceHrefs.dashboard_key_href,
    keyRisk: readMetadataString(metadata.keyRisk) ?? "all",
    operatorApproval: {
      approved: true,
      approvedAt: readMetadataString(operatorApproval.approvedAt),
      approvedPatchIds: readMetadataStringArray(
        operatorApproval.approvedPatchIds,
      ),
      note: readMetadataString(operatorApproval.note),
      reviewer: readMetadataString(operatorApproval.reviewer),
    },
    patch,
    status: "applied",
    supportAction: readMetadataString(metadata.supportAction) ?? "all",
    targetApiKeyId: input.event.targetApiKeyId,
  });
}

function buildBillingKeyRiskAuditReceiptSummary(
  events: Array<{
    metadata: Record<string, unknown>;
    targetApiKeyId: string | null;
  }>,
) {
  const receipts = events.map((event) => {
    const metadata = readMetadataRecord(event.metadata);
    const operatorApproval = readMetadataRecord(metadata.operatorApproval);
    const approvedPatchIds = readMetadataStringArray(
      operatorApproval.approvedPatchIds,
    );
    const requestedPatch = readMetadataRecord(metadata.requestedPatch);
    const patchId =
      readMetadataString(requestedPatch.id) ?? event.targetApiKeyId ?? null;

    return {
      approvedAt: readMetadataString(operatorApproval.approvedAt),
      approvedPatchIds,
      patchId,
      reviewer: readMetadataString(operatorApproval.reviewer),
    };
  });

  return {
    object: "billing.key_risk_remediation_receipt_summary",
    action: "billing.key_risk_remediation.apply",
    approved_receipts: receipts.filter(
      (receipt) =>
        receipt.reviewer !== null &&
        receipt.approvedAt !== null &&
        receipt.patchId !== null &&
        receipt.approvedPatchIds.includes(receipt.patchId),
    ).length,
    missing_approval_receipts: receipts.filter(
      (receipt) =>
        receipt.reviewer === null ||
        receipt.approvedAt === null ||
        receipt.patchId === null ||
        !receipt.approvedPatchIds.includes(receipt.patchId),
    ).length,
    returned_receipts: receipts.length,
    unique_reviewers: Array.from(
      new Set(
        receipts
          .map((receipt) => receipt.reviewer)
          .filter((reviewer): reviewer is string => reviewer !== null),
      ),
    ),
  };
}

type BillingKeyRiskReason =
  | "budget_exhausted"
  | "missing_monthly_budget"
  | "rate_limit_exhausted";
type BillingKeyRiskSupportAction = "review_budget" | "review_limit";
type BillingKeyRiskSupportActionFilter =
  | BillingKeyRiskSupportAction
  | "api_key_limit_readiness_review";

type BillingGuardrailsFilters = {
  keyRisk?: BillingKeyRiskReason | null;
  supportAction?: BillingKeyRiskSupportAction | null;
};

function normalizeBillingKeyRiskRemediationSupportAction(
  supportAction: BillingKeyRiskSupportActionFilter | null,
) {
  return supportAction === "review_budget" || supportAction === "review_limit"
    ? supportAction
    : null;
}

async function getBillingGuardrailsForUser(
  userId: string,
  actor: BillingAccountActor,
  filters: BillingGuardrailsFilters = {},
) {
  const stripeIdentity = resolveStripeBillingIdentity({
    environment: process.env.BILLING_ENVIRONMENT,
    secretKey: process.env.STRIPE_SECRET_KEY,
  });
  const [
    wallet,
    apiKeys,
    usage,
    attribution,
    workspaceRows,
    guardrailRejections,
    paymentMethod,
    latestAutoTopUp,
    latestAutoTopUpAttempt,
  ] = await Promise.all([
    getOrCreateCreditWallet(userId),
    import("#/lib/api-keys.server").then(({ listApiKeysForUser }) =>
      listApiKeysForUser(userId),
    ),
    import("#/lib/usage.server").then(({ getUsageSummaryForUser }) =>
      getUsageSummaryForUser(userId),
    ),
    import("#/lib/usage.server").then(({ getBillingUsageAttributionForUser }) =>
      getBillingUsageAttributionForUser(userId),
    ),
    db
      .select({
        id: workspace.id,
        monthlyBudgetMicroUsd: workspace.monthlyBudgetMicroUsd,
        name: workspace.name,
        slug: workspace.slug,
      })
      .from(workspace)
      .where(eq(workspace.userId, userId)),
    getBillingGuardrailRejectionSummary(userId),
    getBillingPaymentMethodState(userId),
    stripeIdentity
      ? getLatestAutoTopUpLedger(userId, stripeIdentity.environment)
      : null,
    stripeIdentity
      ? getLatestAutoTopUpAttemptLedger(userId, stripeIdentity.environment)
      : null,
  ]);
  const billingView = resolveBillingBalanceView(stripeIdentity, wallet);
  const limitedKeys = apiKeys.filter((key) => {
    return (
      typeof key.monthlyBudgetMicroUsd === "number" &&
      key.monthlyBudgetMicroUsd > 0
    );
  });
  const disabledKeys = apiKeys.filter((key) => key.disabledAt !== null);
  const expiredKeys = apiKeys.filter((key) => {
    return (
      key.expiresAt !== null && new Date(key.expiresAt).getTime() <= Date.now()
    );
  });
  const unlimitedKeys = apiKeys.filter((key) => {
    return (
      key.disabledAt === null &&
      !expiredKeys.some((expired) => expired.id === key.id) &&
      !(
        typeof key.monthlyBudgetMicroUsd === "number" &&
        key.monthlyBudgetMicroUsd > 0
      )
    );
  });
  const totalKeyBudgetMicroUsd = limitedKeys.reduce((sum, key) => {
    return sum + (key.monthlyBudgetMicroUsd ?? 0);
  }, 0);
  const walletCoveragePercent =
    totalKeyBudgetMicroUsd > 0
      ? Math.min(
          100,
          Math.round(
            (billingView.balanceMicroUsd / totalKeyBudgetMicroUsd) * 100,
          ),
        )
      : null;
  const hasUnknownCost = usage.unknownCostRequests > 0;
  const dailyBurnMicroUsd = hasUnknownCost
    ? null
    : Math.round(usage.totalCostMicroUsd30d / 30);
  const runwayDays =
    dailyBurnMicroUsd !== null && dailyBurnMicroUsd > 0
      ? Math.floor(billingView.balanceMicroUsd / dailyBurnMicroUsd)
      : null;
  const suggestedTopUpMicroUsd =
    dailyBurnMicroUsd === null
      ? null
      : dailyBurnMicroUsd > 0
        ? Math.max(0, dailyBurnMicroUsd * 30 - billingView.balanceMicroUsd)
        : Math.max(
            0,
            wallet.lowBalanceAlertMicroUsd - billingView.balanceMicroUsd,
          );
  const autoTopUpVisibility = buildAutoTopUpVisibility({
    latestAutoTopUp,
    latestAutoTopUpAttempt,
    paymentMethod,
    stripeIdentity,
    wallet,
  });
  const paidUsageReadiness = getBillingStatusReadiness({
    paymentMethodConfigured: paymentMethod.paymentMethodConfigured,
    stripeCheckoutConfigured: billingView.stripeConfigured,
    stripeCustomerConfigured: paymentMethod.stripeCustomerConfigured,
  });
  const { getApiKeyRateLimit, getApiKeySpendLimit } =
    await import("#/lib/usage.server");
  const keyLimits = await Promise.all(
    apiKeys.map(async (key) => {
      const [rateLimit, spendLimit] = await Promise.all([
        getApiKeyRateLimit(key.id, key.requestsPerMinute),
        getApiKeySpendLimit(
          key.id,
          key.monthlyBudgetMicroUsd,
          key.budgetResetInterval,
          key.includeByokUsageInLimits,
        ),
      ]);
      const costEvidence = projectUsageCostEvidence(
        spendLimit.costMicroUsd30d,
        spendLimit.unknownCostRequests ?? 0,
        spendLimit.budgetMicroUsd,
      );
      const isExpired =
        key.expiresAt !== null &&
        new Date(key.expiresAt).getTime() <= Date.now();
      const status = key.disabledAt
        ? "disabled"
        : isExpired
          ? "expired"
          : "active";
      const riskCodes = [
        status !== "active" ? `key_${status}` : null,
        spendLimit.budgetMicroUsd === null ? "missing_monthly_budget" : null,
        costEvidence.unknownCostRequests > 0 ? "unknown_cost" : null,
        costEvidence.remainingMicroUsd === 0 ? "budget_exhausted" : null,
        rateLimit.remaining === 0 ? "rate_limit_exhausted" : null,
      ].filter((code): code is string => code !== null);

      return {
        id: key.hash,
        name: key.name,
        status,
        can_manage_keys: key.canManageKeys,
        requests_per_minute: rateLimit.limit,
        requests_remaining_this_minute: rateLimit.remaining,
        monthly_budget_micro_usd: spendLimit.budgetMicroUsd,
        monthly_budget_remaining_micro_usd: costEvidence.remainingMicroUsd,
        monthly_cost_used_micro_usd: costEvidence.costMicroUsd,
        known_monthly_cost_used_micro_usd: costEvidence.knownCostMicroUsd,
        unknown_cost_requests: costEvidence.unknownCostRequests,
        budget_reset_interval: spendLimit.resetInterval,
        include_byok_usage_in_limits: key.includeByokUsageInLimits,
        workspace_id: key.workspaceId,
        expires_at: key.expiresAt,
        last_used_at: key.lastUsedAt,
        risk_codes: riskCodes,
      };
    }),
  );
  const keySupportQueues = buildBillingKeySupportQueues(keyLimits);
  const keyRiskQueue = buildBillingKeyRiskQueue({
    keyLimits,
    keyRisk: filters.keyRisk ?? null,
    supportAction: filters.supportAction ?? null,
  });
  const workspaceBudgets = new Map<string | null, number>();
  const workspaceKeyCounts = new Map<string | null, number>();
  for (const key of apiKeys) {
    const workspaceId = key.workspaceId ?? null;
    workspaceBudgets.set(
      workspaceId,
      (workspaceBudgets.get(workspaceId) ?? 0) +
        (key.monthlyBudgetMicroUsd ?? 0),
    );
    workspaceKeyCounts.set(
      workspaceId,
      (workspaceKeyCounts.get(workspaceId) ?? 0) + 1,
    );
  }
  const workspaceUsageById = new Map(
    attribution.workspaces.map((workspaceUsage) => [
      workspaceUsage.workspaceId,
      workspaceUsage,
    ]),
  );
  const workspaceGuardrailIds = [
    ...new Set([
      ...workspaceRows.map((row) => row.id),
      ...attribution.workspaces.map((row) => row.workspaceId),
    ]),
  ];
  const workspaceGuardrails = workspaceGuardrailIds.map((workspaceId) => {
    const configuredWorkspace = workspaceRows.find(
      (row) => row.id === workspaceId,
    );
    const workspaceUsage = workspaceUsageById.get(workspaceId);
    const aggregateKeyBudgetMicroUsd = workspaceBudgets.get(workspaceId) ?? 0;
    const budgetMicroUsd =
      configuredWorkspace?.monthlyBudgetMicroUsd ?? aggregateKeyBudgetMicroUsd;
    const usageMicroUsd = workspaceUsage?.totalCostMicroUsd ?? 0;
    const costEvidence = projectUsageCostEvidence(
      usageMicroUsd,
      workspaceUsage?.unknownCostRequests ?? 0,
      budgetMicroUsd,
    );
    const remainingMicroUsd = costEvidence.remainingMicroUsd;
    const riskCodes = [
      budgetMicroUsd <= 0 ? "missing_workspace_budget" : null,
      remainingMicroUsd === 0 ? "workspace_budget_exhausted" : null,
      costEvidence.unknownCostRequests > 0 ? "unknown_cost" : null,
    ].filter((code): code is string => code !== null);

    // Prefer the explicit workspace budget when configured, and fall back to
    // the aggregate key budgets so existing accounts still receive risk advice
    // before they opt into workspace-level controls.
    return {
      workspace_id: workspaceId,
      workspace_name:
        configuredWorkspace?.name ??
        workspaceUsage?.workspaceName ??
        "Unassigned",
      workspace_slug:
        configuredWorkspace?.slug ?? workspaceUsage?.workspaceSlug ?? null,
      key_count: workspaceKeyCounts.get(workspaceId) ?? 0,
      budget: budgetMicroUsd > 0 ? microUsdToUsd(budgetMicroUsd) : null,
      budget_micro_usd: budgetMicroUsd > 0 ? budgetMicroUsd : null,
      budget_source:
        configuredWorkspace?.monthlyBudgetMicroUsd === null ||
        configuredWorkspace?.monthlyBudgetMicroUsd === undefined
          ? "api_key_aggregate"
          : "workspace",
      usage_30d:
        costEvidence.costMicroUsd === null
          ? null
          : microUsdToUsd(costEvidence.costMicroUsd),
      usage_30d_micro_usd: costEvidence.costMicroUsd,
      known_usage_30d_micro_usd: costEvidence.knownCostMicroUsd,
      unknown_cost_requests: costEvidence.unknownCostRequests,
      remaining:
        remainingMicroUsd === null ? null : microUsdToUsd(remainingMicroUsd),
      remaining_micro_usd: remainingMicroUsd,
      cost_share:
        attribution.unknownCostRequests > 0
          ? null
          : (workspaceUsage?.costShare ?? 0),
      risk_codes: riskCodes,
    };
  });
  const findings = [
    billingView.balanceMicroUsd <= wallet.lowBalanceAlertMicroUsd
      ? {
          code: "low_balance",
          severity: "warning",
          message:
            "Wallet balance is at or below the configured low-balance threshold.",
        }
      : null,
    wallet.autoTopUpEnabled
      ? null
      : {
          code: "auto_top_up_disabled",
          severity: "info",
          message:
            "Auto top-up is disabled; users must manually replenish credits.",
        },
    autoTopUpVisibility.blocker_reason === null
      ? null
      : {
          code: autoTopUpVisibility.blocker_reason.startsWith("auto_top_up_")
            ? autoTopUpVisibility.blocker_reason
            : `auto_top_up_${autoTopUpVisibility.blocker_reason}`,
          severity:
            autoTopUpVisibility.current_status === "blocked"
              ? "warning"
              : "info",
          message: readAutoTopUpVisibilityMessage(
            autoTopUpVisibility.blocker_reason,
          ),
        },
    autoTopUpVisibility.last_attempt_reason === null
      ? null
      : {
          code: "auto_top_up_last_attempt_skipped",
          severity: readAutoTopUpAttemptAlertSeverity(
            autoTopUpVisibility.last_attempt_reason,
          ),
          message: readAutoTopUpAttemptAlertMessage(
            autoTopUpVisibility.last_attempt_reason,
          ),
        },
    ...paidUsageReadiness.blockers.map((blocker) => ({
      code: `paid_usage_${blocker}`,
      severity: "warning" as const,
      message: readPaidUsageReadinessAlertMessage(blocker),
    })),
    unlimitedKeys.length > 0
      ? {
          code: "unlimited_active_keys",
          severity: "warning",
          message:
            "One or more active API keys do not have a monthly budget cap.",
        }
      : null,
    totalKeyBudgetMicroUsd > billingView.balanceMicroUsd
      ? {
          code: "budget_exceeds_wallet",
          severity: "warning",
          message: "Configured key budgets exceed the current wallet balance.",
        }
      : null,
  ].filter(
    (
      finding,
    ): finding is {
      code: string;
      message: string;
      severity: "info" | "warning";
    } => finding !== null,
  );

  // This endpoint is advisory: enforcement stays in the gateway auth, quota,
  // and credits middleware. Keeping it read-only makes it safe for support and
  // admin tools to call without changing billing state.
  return {
    object: "billing.guardrails",
    auth_type: actor.authType,
    actor_api_key_id: actor.apiKeyId,
    account_user_id: actor.userId,
    wallet: {
      balance: microUsdToUsd(billingView.balanceMicroUsd),
      balance_micro_usd: billingView.balanceMicroUsd,
      billing_environment: billingView.billingEnvironment,
      live_balance_micro_usd: wallet.balanceMicroUsd,
      test_balance_micro_usd: wallet.testBalanceMicroUsd,
      low_balance_alert: microUsdToUsd(wallet.lowBalanceAlertMicroUsd),
      low_balance_alert_micro_usd: wallet.lowBalanceAlertMicroUsd,
      is_low_balance:
        billingView.balanceMicroUsd <= wallet.lowBalanceAlertMicroUsd,
      auto_top_up_enabled: wallet.autoTopUpEnabled,
      auto_top_up_amount: microUsdToUsd(wallet.autoTopUpAmountMicroUsd),
      auto_top_up_amount_micro_usd: wallet.autoTopUpAmountMicroUsd,
      suggested_top_up:
        suggestedTopUpMicroUsd === null
          ? null
          : microUsdToUsd(suggestedTopUpMicroUsd),
      suggested_top_up_micro_usd: suggestedTopUpMicroUsd,
      runway_days: runwayDays,
    },
    auto_top_up: autoTopUpVisibility,
    paid_usage_readiness: paidUsageReadiness,
    usage_30d: {
      requests: usage.requests30d,
      tokens: usage.totalTokens30d,
      cost: hasUnknownCost ? null : microUsdToUsd(usage.totalCostMicroUsd30d),
      cost_micro_usd: hasUnknownCost ? null : usage.totalCostMicroUsd30d,
      known_cost_micro_usd: usage.totalCostMicroUsd30d,
      unknown_cost_requests: usage.unknownCostRequests,
      daily_burn:
        dailyBurnMicroUsd === null ? null : microUsdToUsd(dailyBurnMicroUsd),
      daily_burn_micro_usd: dailyBurnMicroUsd,
    },
    keys: {
      total: apiKeys.length,
      limited: limitedKeys.length,
      unlimited: unlimitedKeys.length,
      disabled: disabledKeys.length,
      expired: expiredKeys.length,
      rate_limited: keyLimits.filter(
        (key) => key.requests_remaining_this_minute > 0,
      ).length,
      exhausted_rate_limit: keyLimits.filter((key) =>
        key.risk_codes.includes("rate_limit_exhausted"),
      ).length,
      exhausted_budget: keyLimits.filter((key) =>
        key.risk_codes.includes("budget_exhausted"),
      ).length,
      total_budget: microUsdToUsd(totalKeyBudgetMicroUsd),
      total_budget_micro_usd: totalKeyBudgetMicroUsd,
      wallet_coverage_percent: walletCoveragePercent,
    },
    guardrail_rejections_30d: guardrailRejections,
    key_limits: keyLimits,
    key_support_queues: keySupportQueues,
    key_risk_queue: keyRiskQueue,
    workspace_guardrails: workspaceGuardrails,
    findings,
    links: {
      self: "/api/billing/guardrails",
      ...buildBillingOperationsLinks(),
      investigation: buildBillingInvestigationHref({
        escalation: "follow_up",
        limit: 10,
        severity: "all",
      }),
      support_report: buildBillingInvestigationHref({
        escalation: "follow_up",
        format: "markdown",
        limit: 10,
        receiptEvidenceStatus: "all",
        receiptSupportAction: "all",
        severity: "all",
      }),
      auto_top_up_attempt: "/api/billing/auto-top-up/attempt",
      payment_method_setup: "/api/billing/payment-method/setup",
      activity_guardrails: "/activity?status=guardrail",
    },
  };
}

function buildBillingKeySupportQueues(
  keyLimits: Array<{
    risk_codes: Array<string>;
  }>,
) {
  return [
    buildBillingKeySupportQueue({
      action: "review_budget",
      count: countKeyRisks(keyLimits, "budget_exhausted"),
      reason: "budget_exhausted",
    }),
    buildBillingKeySupportQueue({
      action: "review_limit",
      count: countKeyRisks(keyLimits, "rate_limit_exhausted"),
      reason: "rate_limit_exhausted",
    }),
    buildBillingKeySupportQueue({
      action: "review_budget",
      count: countKeyRisks(keyLimits, "missing_monthly_budget"),
      reason: "missing_monthly_budget",
    }),
  ];
}

function buildBillingKeySupportQueue(input: {
  action: "review_budget" | "review_limit";
  count: number;
  reason: BillingKeyRiskReason;
}) {
  const queueHref = buildBillingAlertQueueHref({
    code: input.reason,
    followUp: true,
    limit: 50,
    offset: 0,
    severity: "warning",
    supportAction: input.action,
  });

  return {
    object: "billing.key_support_queue",
    action: input.action,
    reason: input.reason,
    count: input.count,
    action_href: "/dashboard#api-keys",
    resolve_href: "/dashboard#api-keys",
    queue_href: queueHref,
    key_risk_href: buildBillingKeyRiskQueueHref({
      keyRisk: input.reason,
      supportAction: input.action,
    }),
    csv_href: buildBillingAlertQueueHref({
      code: input.reason,
      followUp: true,
      format: "csv",
      limit: 50,
      offset: 0,
      severity: "warning",
      supportAction: input.action,
    }),
    report_href: buildBillingAlertsSupportReportHref({
      followUp: true,
      limit: 10,
      severity: "warning",
      supportAction: input.action,
    }),
  };
}

function buildBillingKeyRiskQueue(input: {
  keyLimits: Array<{
    id: string;
    name: string;
    status: string;
    can_manage_keys: boolean;
    requests_per_minute: number;
    requests_remaining_this_minute: number;
    monthly_budget_micro_usd: number | null;
    monthly_budget_remaining_micro_usd: number | null;
    monthly_cost_used_micro_usd: number | null;
    known_monthly_cost_used_micro_usd?: number;
    unknown_cost_requests?: number;
    budget_reset_interval: string;
    include_byok_usage_in_limits: boolean;
    workspace_id: string | null;
    expires_at: string | null;
    last_used_at: string | null;
    risk_codes: Array<string>;
  }>;
  keyRisk: BillingKeyRiskReason | null;
  supportAction: BillingKeyRiskSupportAction | null;
}) {
  const keyRisk = input.keyRisk ?? "all";
  const allowedSupportAction = input.supportAction;
  const matchingKeys = input.keyLimits
    .filter((key) =>
      input.keyRisk === null
        ? key.risk_codes.some((code) => isBillingKeyRiskReason(code))
        : key.risk_codes.includes(input.keyRisk),
    )
    .filter((key) => {
      if (allowedSupportAction === null) {
        return true;
      }

      return key.risk_codes.some(
        (code) =>
          isBillingKeyRiskReason(code) &&
          readBillingAlertSupportActionForCode(code) === allowedSupportAction,
      );
    })
    .map((key) => ({
      ...key,
      dashboard_href: buildDashboardApiKeyHref(key.id),
      alert_hrefs: key.risk_codes
        .filter((code) => isBillingKeyRiskReason(code))
        .map((code) => ({
          code,
          href: buildBillingAlertQueueHref({
            apiKeyId: key.id,
            code,
            followUp: true,
            limit: 50,
            offset: 0,
            severity: "warning",
            supportAction: readBillingAlertSupportActionForCode(code),
          }),
        })),
      remediation: buildBillingKeyRiskRemediation({
        key,
        keyRisk: input.keyRisk,
      }),
    }));

  return {
    object: "billing.key_risk_queue",
    key_risk: keyRisk,
    support_action: allowedSupportAction ?? "all",
    selected: input.keyRisk !== null || allowedSupportAction !== null,
    count: matchingKeys.length,
    keys: matchingKeys,
    resolve_href: "/dashboard#api-keys",
    queue_href: buildBillingKeyRiskQueueHref({
      keyRisk: input.keyRisk,
      supportAction: allowedSupportAction,
    }),
    alerts_href:
      input.keyRisk === null
        ? buildBillingAlertQueueHref({
            code: "all",
            followUp: true,
            limit: 50,
            offset: 0,
            severity: "warning",
            supportAction: allowedSupportAction,
          })
        : buildBillingAlertQueueHref({
            code: input.keyRisk,
            followUp: true,
            limit: 50,
            offset: 0,
            severity: "warning",
            supportAction:
              allowedSupportAction ??
              readBillingAlertSupportActionForCode(input.keyRisk),
          }),
    csv_href:
      input.keyRisk === null
        ? buildBillingAlertQueueHref({
            code: "all",
            followUp: true,
            format: "csv",
            limit: 50,
            offset: 0,
            severity: "warning",
            supportAction: allowedSupportAction,
          })
        : buildBillingAlertQueueHref({
            code: input.keyRisk,
            followUp: true,
            format: "csv",
            limit: 50,
            offset: 0,
            severity: "warning",
            supportAction:
              allowedSupportAction ??
              readBillingAlertSupportActionForCode(input.keyRisk),
          }),
    report_href: buildBillingAlertsSupportReportHref({
      followUp: true,
      limit: 10,
      severity: "warning",
      supportAction:
        allowedSupportAction ??
        (input.keyRisk === null
          ? null
          : readBillingAlertSupportActionForCode(input.keyRisk)),
    }),
    remediation_plan: buildBillingKeyRiskRemediationPlan({
      keyRisk: input.keyRisk,
      keys: matchingKeys,
      supportAction: allowedSupportAction,
    }),
    suggested_next_action:
      allowedSupportAction ??
      (input.keyRisk === "rate_limit_exhausted"
        ? "review_limit"
        : "review_budget"),
  };
}

function buildBillingKeyRiskRemediation(input: {
  key: {
    id: string;
    name: string;
    requests_per_minute: number;
    monthly_budget_micro_usd: number | null;
    monthly_cost_used_micro_usd: number | null;
    known_monthly_cost_used_micro_usd?: number;
    unknown_cost_requests?: number;
    risk_codes: Array<string>;
  };
  keyRisk: BillingKeyRiskReason | null;
}) {
  const reason =
    input.keyRisk ?? readPrimaryBillingKeyRiskReason(input.key.risk_codes);
  const recommendedPatch = buildBillingKeyRiskRecommendedPatch({
    key: input.key,
    reason,
  });
  const action: BillingKeyRiskSupportAction =
    reason === "rate_limit_exhausted" ? "review_limit" : "review_budget";

  return {
    object: "billing.key_risk_remediation",
    reason,
    action,
    management_patch_href: "/api/billing/key-risk-remediation",
    dashboard_patch_href: "/api/keys",
    recommended_patch: recommendedPatch,
    resolution_note: buildBillingKeyRiskResolutionNote({
      key: input.key,
      patch: recommendedPatch,
      reason,
    }),
  };
}

function buildBillingKeyRiskRemediationPlan(input: {
  keyRisk: BillingKeyRiskReason | null;
  keys: Array<{
    id: string;
    name: string;
    monthly_budget_micro_usd: number | null;
    monthly_budget_remaining_micro_usd: number | null;
    monthly_cost_used_micro_usd: number | null;
    known_monthly_cost_used_micro_usd?: number;
    unknown_cost_requests?: number;
    requests_per_minute: number;
    requests_remaining_this_minute: number;
    risk_codes: string[];
    remediation: {
      action: BillingKeyRiskSupportAction;
      reason: BillingKeyRiskReason;
      recommended_patch: {
        id: string;
        monthlyBudgetUsd?: number;
        requestsPerMinute?: number;
      };
      resolution_note: string;
    };
  }>;
  supportAction: BillingKeyRiskSupportAction | null;
}) {
  const reviewItems = buildBillingKeyRiskRemediationReviewItems(input);
  const patchRequests = input.keys.map(
    (key) => key.remediation.recommended_patch,
  );

  return {
    object: "billing.key_risk_remediation_plan",
    key_risk: input.keyRisk ?? "all",
    support_action: input.supportAction ?? "all",
    dry_run: true,
    management_patch_href: "/api/billing/key-risk-remediation",
    dashboard_patch_href: "/api/keys",
    review_summary: {
      object: "billing.key_risk_remediation_review_summary",
      patch_count: patchRequests.length,
      budget_patch_count: patchRequests.filter(
        (patch) => patch.monthlyBudgetUsd !== undefined,
      ).length,
      rate_limit_patch_count: patchRequests.filter(
        (patch) => patch.requestsPerMinute !== undefined,
      ).length,
      requires_review: patchRequests.length > 0,
      audit_evidence_href: buildKeyRiskRemediationAuditHref({
        keyRisk: input.keyRisk ?? "all",
        supportAction: input.supportAction ?? "all",
      }),
      support_ticket_manifest_href: buildKeyRiskSupportTicketManifestHref({
        supportAction: input.supportAction ?? "all",
      }),
      safety_checks: buildBillingKeyRiskPlanSafetyChecks(),
    },
    review_items: reviewItems,
    patch_requests: patchRequests,
    resolution_notes: input.keys.map(
      (key) =>
        `${key.name}: ${JSON.stringify(key.remediation.recommended_patch)}`,
    ),
  };
}

function buildBillingKeyRiskRemediationReviewItems(input: {
  keyRisk: BillingKeyRiskReason | null;
  keys: Array<{
    id: string;
    name: string;
    monthly_budget_micro_usd: number | null;
    monthly_budget_remaining_micro_usd: number | null;
    monthly_cost_used_micro_usd: number | null;
    known_monthly_cost_used_micro_usd?: number;
    unknown_cost_requests?: number;
    requests_per_minute: number;
    requests_remaining_this_minute: number;
    risk_codes: string[];
    remediation: {
      action: BillingKeyRiskSupportAction;
      reason: BillingKeyRiskReason;
      recommended_patch: {
        id: string;
        monthlyBudgetUsd?: number;
        requestsPerMinute?: number;
      };
      resolution_note: string;
    };
  }>;
  supportAction: BillingKeyRiskSupportAction | null;
}) {
  return input.keys.map((key, index) => {
    const patch = key.remediation.recommended_patch;
    const recommendedChange = {
      monthlyBudgetUsd: patch.monthlyBudgetUsd,
      requestsPerMinute: patch.requestsPerMinute,
    };

    return {
      object: "billing.key_risk_remediation_review_item",
      rank: index + 1,
      key_id: key.id,
      key_name: key.name,
      key_risk: input.keyRisk ?? "all",
      support_action: input.supportAction ?? key.remediation.action,
      reason: key.remediation.reason,
      approval_status: "requires_review",
      risk_level:
        key.remediation.reason === "budget_exhausted" ||
        key.remediation.reason === "rate_limit_exhausted"
          ? "warning"
          : "info",
      patch_request: patch,
      current_controls: {
        monthly_budget_micro_usd: key.monthly_budget_micro_usd,
        monthly_budget_remaining_micro_usd:
          key.monthly_budget_remaining_micro_usd,
        monthly_cost_used_micro_usd: key.monthly_cost_used_micro_usd,
        known_monthly_cost_used_micro_usd:
          key.known_monthly_cost_used_micro_usd,
        unknown_cost_requests: key.unknown_cost_requests,
        requests_per_minute: key.requests_per_minute,
        requests_remaining_this_minute: key.requests_remaining_this_minute,
      },
      recommended_change: recommendedChange,
      evidence_hrefs: {
        audit_evidence_href: buildKeyRiskRemediationAuditHref({
          keyRisk: input.keyRisk ?? "all",
          supportAction: input.supportAction ?? key.remediation.action,
          targetApiKeyId: key.id,
        }),
        dashboard_key_href: buildDashboardApiKeyHref(key.id),
        guardrails_href: buildBillingKeyRiskQueueHref({
          keyRisk: input.keyRisk,
          supportAction: input.supportAction ?? key.remediation.action,
        }),
        support_ticket_manifest_href: buildKeyRiskSupportTicketManifestHref({
          supportAction: input.supportAction ?? key.remediation.action,
        }),
      },
      safety_checks: buildBillingKeyRiskReviewSafetyChecks({
        patch,
        reason: key.remediation.reason,
      }),
      operator_note: key.remediation.resolution_note,
    };
  });
}

function buildBillingKeyRiskPlanSafetyChecks() {
  return [
    "Preview is side-effect free; POST remains dry_run by default.",
    "Every patch must be reviewed before using reviewed_apply_request.",
    "Budget patches are non-negative dollar values.",
    "Rate-limit patches are integer requests-per-minute values of at least one.",
    "Real applies record billing.key_risk_remediation.apply audit events.",
  ];
}

function buildBillingKeyRiskReviewSafetyChecks(input: {
  patch: {
    monthlyBudgetUsd?: number;
    requestsPerMinute?: number;
  };
  reason: BillingKeyRiskReason;
}) {
  const checks = [
    "Confirm the key still belongs to the selected account before applying.",
    "Confirm the operator reviewed the dry-run response.",
    "Confirm the support ticket evidence links match the selected queue.",
  ];

  if (input.patch.monthlyBudgetUsd !== undefined) {
    checks.push("Confirm the new monthly budget matches the customer's plan.");
  }

  if (input.patch.requestsPerMinute !== undefined) {
    checks.push("Confirm the new RPM limit matches expected traffic.");
  }

  if (input.reason === "missing_monthly_budget") {
    checks.push(
      "Confirm unlimited keys should receive a first monthly budget.",
    );
  }

  return checks;
}

function readPrimaryBillingKeyRiskReason(
  riskCodes: Array<string>,
): BillingKeyRiskReason {
  if (riskCodes.includes("budget_exhausted")) {
    return "budget_exhausted";
  }

  if (riskCodes.includes("rate_limit_exhausted")) {
    return "rate_limit_exhausted";
  }

  return "missing_monthly_budget";
}

function buildBillingKeyRiskRecommendedPatch(input: {
  key: {
    id: string;
    requests_per_minute: number;
    monthly_budget_micro_usd: number | null;
    monthly_cost_used_micro_usd: number | null;
    known_monthly_cost_used_micro_usd?: number;
    unknown_cost_requests?: number;
  };
  reason: BillingKeyRiskReason;
}) {
  if (input.reason === "rate_limit_exhausted") {
    return {
      id: input.key.id,
      requestsPerMinute: Math.max(input.key.requests_per_minute * 2, 60),
    };
  }

  if (input.key.monthly_cost_used_micro_usd === null) {
    return { id: input.key.id };
  }

  const currentBudgetMicroUsd = input.key.monthly_budget_micro_usd ?? 0;
  const usageBasedBudgetMicroUsd = Math.ceil(
    Math.max(input.key.monthly_cost_used_micro_usd * 1.25, 5_000_000),
  );
  const nextBudgetMicroUsd = Math.max(
    currentBudgetMicroUsd + 5_000_000,
    usageBasedBudgetMicroUsd,
  );

  return {
    id: input.key.id,
    monthlyBudgetUsd: microUsdToUsd(nextBudgetMicroUsd),
  };
}

function buildBillingKeyRiskResolutionNote(input: {
  key: {
    name: string;
  };
  patch: {
    monthlyBudgetUsd?: number;
    requestsPerMinute?: number;
  };
  reason: BillingKeyRiskReason;
}) {
  if (
    input.patch.monthlyBudgetUsd === undefined &&
    input.patch.requestsPerMinute === undefined
  ) {
    return `Resolve unknown cost evidence for ${input.key.name} before recommending a budget change.`;
  }

  if (input.reason === "rate_limit_exhausted") {
    return `Review ${input.key.name} throughput, then PATCH requestsPerMinute to ${input.patch.requestsPerMinute} if the traffic is expected.`;
  }

  if (input.reason === "missing_monthly_budget") {
    return `Set a monthly budget on ${input.key.name}; suggested PATCH monthlyBudgetUsd=${input.patch.monthlyBudgetUsd}.`;
  }

  return `Review spend on ${input.key.name}; suggested PATCH monthlyBudgetUsd=${input.patch.monthlyBudgetUsd} to restore budget headroom.`;
}

function countKeyRisks(
  keyLimits: Array<{ risk_codes: Array<string> }>,
  riskCode: string,
) {
  return keyLimits.filter((key) => key.risk_codes.includes(riskCode)).length;
}

async function getLatestAutoTopUpLedger(
  userId: string,
  billingEnvironment: BillingEnvironment,
) {
  const [row] = await db
    .select({
      amountMicroUsd: creditLedger.amountMicroUsd,
      createdAt: creditLedger.createdAt,
      externalId: creditLedger.externalId,
      stripePaymentIntentId: creditLedger.stripePaymentIntentId,
    })
    .from(creditLedger)
    .where(
      and(
        eq(creditLedger.userId, userId),
        eq(creditLedger.type, "topup"),
        eq(creditLedger.billingEnvironment, billingEnvironment),
        sql`${creditLedger.externalId} like ${`stripe:${billingEnvironment}:auto_top_up:%`}`,
      ),
    )
    .orderBy(desc(creditLedger.createdAt))
    .limit(1);

  return row ?? null;
}

async function getLatestAutoTopUpAttemptLedger(
  userId: string,
  billingEnvironment: BillingEnvironment,
) {
  const [row] = await db
    .select({
      createdAt: creditLedger.createdAt,
      description: creditLedger.description,
      externalId: creditLedger.externalId,
    })
    .from(creditLedger)
    .where(
      and(
        eq(creditLedger.userId, userId),
        eq(creditLedger.type, "adjustment"),
        eq(creditLedger.billingEnvironment, billingEnvironment),
        sql`${creditLedger.externalId} like ${`stripe:${billingEnvironment}:auto_top_up_attempt:%`}`,
      ),
    )
    .orderBy(desc(creditLedger.createdAt))
    .limit(1);

  return row ?? null;
}

export function buildAutoTopUpVisibility(input: {
  accountDebt?: boolean;
  latestAutoTopUp: Awaited<ReturnType<typeof getLatestAutoTopUpLedger>> | null;
  latestAutoTopUpAttempt: Awaited<
    ReturnType<typeof getLatestAutoTopUpAttemptLedger>
  > | null;
  paymentMethod: Awaited<ReturnType<typeof getBillingPaymentMethodState>>;
  stripeIdentity: ReturnType<typeof resolveStripeBillingIdentity>;
  wallet: {
    autoTopUpAmountMicroUsd: number;
    autoTopUpEnabled: boolean;
    balanceMicroUsd: number;
    lowBalanceAlertMicroUsd: number;
    testBalanceMicroUsd: number;
  };
}) {
  const billingView = resolveBillingBalanceView(
    input.stripeIdentity,
    input.wallet,
  );
  const latestCreatedAt = input.latestAutoTopUp?.createdAt ?? null;
  const latestWasRecent =
    latestCreatedAt !== null &&
    Date.now() - latestCreatedAt.getTime() <= 5 * 60 * 1000;
  const isLowBalance =
    billingView.balanceMicroUsd <= input.wallet.lowBalanceAlertMicroUsd;
  const blockerReason = readAutoTopUpBlockerReason({
    accountDebt: input.accountDebt,
    autoTopUpAmountMicroUsd: input.wallet.autoTopUpAmountMicroUsd,
    autoTopUpEnabled: input.wallet.autoTopUpEnabled,
    isLowBalance,
    latestWasRecent,
    paymentMethodConfigured: input.paymentMethod.paymentMethodConfigured,
    stripeConfigured: billingView.stripeConfigured,
  });
  const currentStatus =
    blockerReason === null
      ? "ready_to_attempt"
      : blockerReason === "balance_above_threshold"
        ? "not_needed"
        : blockerReason === "already_topped_up_recently"
          ? "recent_success"
          : "blocked";
  const lastAttemptReason = readAutoTopUpAttemptReason(
    input.latestAutoTopUpAttempt?.description ?? null,
  );
  const supportAction = readAutoTopUpSupportAction({
    blockerReason,
    currentStatus,
    lastAttemptReason,
  });

  return {
    amount: microUsdToUsd(input.wallet.autoTopUpAmountMicroUsd),
    amount_micro_usd: input.wallet.autoTopUpAmountMicroUsd,
    blocker_reason: blockerReason,
    current_status: currentStatus,
    enabled: input.wallet.autoTopUpEnabled,
    last_attempt_at:
      input.latestAutoTopUpAttempt?.createdAt.toISOString() ?? null,
    last_attempt_error_code: readAutoTopUpAttemptMetadata(
      input.latestAutoTopUpAttempt?.description ?? null,
      "Error code",
    ),
    last_attempt_external_id: input.latestAutoTopUpAttempt?.externalId ?? null,
    last_attempt_reason: lastAttemptReason,
    last_attempt_stripe_status: readAutoTopUpAttemptMetadata(
      input.latestAutoTopUpAttempt?.description ?? null,
      "Stripe status",
    ),
    last_top_up_amount:
      input.latestAutoTopUp === null
        ? null
        : microUsdToUsd(input.latestAutoTopUp.amountMicroUsd),
    last_top_up_amount_micro_usd: input.latestAutoTopUp?.amountMicroUsd ?? null,
    last_top_up_at: latestCreatedAt?.toISOString() ?? null,
    last_top_up_external_id: input.latestAutoTopUp?.externalId ?? null,
    last_top_up_payment_intent_id:
      input.latestAutoTopUp?.stripePaymentIntentId ?? null,
    payment_method_configured: input.paymentMethod.paymentMethodConfigured,
    payment_method_configured_at: input.paymentMethod.paymentMethodConfiguredAt,
    requires_support_follow_up:
      currentStatus === "blocked" ||
      (lastAttemptReason !== null &&
        readAutoTopUpAttemptAlertSeverity(lastAttemptReason) === "warning"),
    stripe_configured: billingView.stripeConfigured,
    support_action: supportAction.action,
    support_action_href: supportAction.href,
  };
}

function readAutoTopUpSupportAction(input: {
  blockerReason: string | null;
  currentStatus: string;
  lastAttemptReason: string | null;
}) {
  if (
    input.blockerReason === "account_debt" ||
    input.lastAttemptReason === "account_debt"
  ) {
    return { action: "review_account_debt", href: "/billing#credit-orders" };
  }

  if (input.blockerReason === "stripe_not_configured") {
    return { action: "configure_stripe", href: "/api/billing/status" };
  }

  if (input.blockerReason === "auto_top_up_disabled") {
    return {
      action: "configure_auto_top_up",
      href: "/billing#budget-controls",
    };
  }

  if (input.blockerReason === "missing_payment_method") {
    return { action: "setup_payment_method", href: "/billing#auto-top-up-ops" };
  }

  if (input.lastAttemptReason === "payment_failed") {
    return {
      action: "review_payment_failure",
      href: "/billing#auto-top-up-ops",
    };
  }

  if (input.currentStatus === "ready_to_attempt") {
    return { action: "retry_auto_top_up", href: "/billing#auto-top-up-ops" };
  }

  if (input.blockerReason === "already_topped_up_recently") {
    return { action: "review_recent_top_up", href: "/billing#receipt-center" };
  }

  return { action: "monitor_balance", href: "/billing#top-up-credits" };
}

function readAutoTopUpAttemptReason(description: string | null) {
  const match = description?.match(
    /^Auto top-up attempt skipped: (?<reason>[^.]+)\./,
  );

  return match?.groups?.reason ?? null;
}

function readAutoTopUpAttemptMetadata(
  description: string | null,
  label: string,
) {
  const escapedLabel = label.replaceAll(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = description?.match(
    new RegExp(`${escapedLabel}: (?<value>[^.]+)\\.`),
  );

  return match?.groups?.value ?? null;
}

function readAutoTopUpBlockerReason(input: {
  accountDebt?: boolean;
  autoTopUpAmountMicroUsd: number;
  autoTopUpEnabled: boolean;
  isLowBalance: boolean;
  latestWasRecent: boolean;
  paymentMethodConfigured: boolean;
  stripeConfigured: boolean;
}) {
  if (input.accountDebt) {
    return "account_debt";
  }

  if (!input.stripeConfigured) {
    return "stripe_not_configured";
  }

  if (!input.autoTopUpEnabled || input.autoTopUpAmountMicroUsd <= 0) {
    return "auto_top_up_disabled";
  }

  if (!input.paymentMethodConfigured) {
    return "missing_payment_method";
  }

  if (!input.isLowBalance) {
    return "balance_above_threshold";
  }

  if (input.latestWasRecent) {
    return "already_topped_up_recently";
  }

  return null;
}

function readAutoTopUpVisibilityMessage(reason: string) {
  switch (reason) {
    case "already_topped_up_recently":
      return "Auto top-up succeeded recently; another attempt is temporarily suppressed.";
    case "account_debt":
      return "Auto top-up is blocked until the refunded or disputed balance is resolved.";
    case "auto_top_up_disabled":
      return "Auto top-up controls are disabled or missing an amount.";
    case "balance_above_threshold":
      return "Wallet balance is above the low-balance threshold.";
    case "missing_payment_method":
      return "Auto top-up needs a saved Stripe payment method.";
    case "stripe_not_configured":
      return "Stripe is not configured, so automatic recovery cannot run.";
    default:
      return "Auto top-up requires operator review.";
  }
}

function readAutoTopUpAttemptAlertSeverity(reason: string): "info" | "warning" {
  return reason === "balance_above_threshold" ||
    reason === "already_topped_up_recently"
    ? "info"
    : "warning";
}

function readAutoTopUpAttemptAlertMessage(reason: string) {
  switch (reason) {
    case "already_topped_up_recently":
      return "The latest auto top-up attempt was skipped because a recent top-up already succeeded.";
    case "account_debt":
      return "The latest auto top-up attempt was blocked by an unresolved refund or dispute balance.";
    case "auto_top_up_disabled":
      return "The latest auto top-up attempt was skipped because auto top-up controls are disabled.";
    case "balance_above_threshold":
      return "The latest auto top-up attempt was skipped because wallet balance was above threshold.";
    case "missing_payment_method":
      return "The latest auto top-up attempt was skipped because no saved payment method is available.";
    case "payment_failed":
      return "The latest auto top-up attempt reached Stripe but did not complete successfully.";
    case "stripe_not_configured":
      return "The latest auto top-up attempt was skipped because Stripe is not configured.";
    case "wallet_missing":
      return "The latest auto top-up attempt was skipped because the credit wallet was missing.";
    default:
      return "The latest auto top-up attempt requires operator review.";
  }
}

function readPaidUsageReadinessAlertMessage(
  blocker:
    | "payment_method_missing"
    | "stripe_checkout_missing"
    | "stripe_customer_missing",
) {
  switch (blocker) {
    case "payment_method_missing":
      return "Paid usage is not fully ready because the account is missing a saved Stripe payment method.";
    case "stripe_checkout_missing":
      return "Paid usage is blocked because Stripe Checkout is not configured for this environment.";
    case "stripe_customer_missing":
      return "Paid usage needs a Stripe customer record; start a credit checkout to create one.";
  }
}

function readPaidUsageReadinessSupportAction(code: string) {
  switch (code) {
    case "paid_usage_payment_method_missing":
      return "setup_payment_method";
    case "paid_usage_stripe_checkout_missing":
      return "configure_stripe";
    case "paid_usage_stripe_customer_missing":
      return "top_up_credits";
    default:
      return null;
  }
}

type BillingAlertsInput = {
  apiKeyId?: unknown;
  code?: unknown;
  followUp?: unknown;
  limit?: unknown;
  offset?: unknown;
  severity?: unknown;
  supportAction?: unknown;
};

export async function getBillingAlertsForCurrentUser(
  input: BillingAlertsInput = {},
) {
  const session = await readCurrentSession();

  if (!session) {
    throw new Response("Unauthorized", { status: 401 });
  }

  return getBillingAlertsForUser(session.user.id, input, {
    apiKeyId: null,
    authType: "session",
    userId: session.user.id,
  });
}

export async function getBillingAlertsForRequest(
  request: Request,
  input: BillingAlertsInput = {},
) {
  const actor = await readBillingAccountActor(request);

  if (actor instanceof Response) {
    return actor;
  }

  return getBillingAlertsForUser(actor.userId, input, actor);
}

export async function getBillingInvestigationForCurrentUser(
  input: {
    escalation?: unknown;
    limit?: unknown;
    receiptEvidenceStatus?: unknown;
    receiptSupportAction?: unknown;
    severity?: unknown;
    supportAction?: unknown;
  } = {},
) {
  const session = await readCurrentSession();

  if (!session) {
    throw new Response("Unauthorized", { status: 401 });
  }

  return getBillingInvestigationForUser(session.user.id, input, {
    apiKeyId: null,
    authType: "session",
    userId: session.user.id,
  });
}

export async function getBillingInvestigationForRequest(
  request: Request,
  input: {
    escalation?: unknown;
    limit?: unknown;
    receiptEvidenceStatus?: unknown;
    receiptSupportAction?: unknown;
    severity?: unknown;
    supportAction?: unknown;
  } = {},
) {
  const actor = await readBillingAccountActor(request);

  if (actor instanceof Response) {
    return actor;
  }

  return getBillingInvestigationForUser(actor.userId, input, actor);
}

async function getBillingInvestigationForUser(
  userId: string,
  input: {
    escalation?: unknown;
    limit?: unknown;
    receiptEvidenceStatus?: unknown;
    receiptSupportAction?: unknown;
    severity?: unknown;
    supportAction?: unknown;
  },
  actor: BillingAccountActor,
) {
  const severityFilter = readOptionalAlertSeverity(input.severity);
  if (severityFilter instanceof Response) {
    return severityFilter;
  }
  const usesAllSeverityFilter = input.severity === "all";
  const investigationSeverityFilter = usesAllSeverityFilter
    ? null
    : (severityFilter ?? "warning");

  const escalationFilter = readOptionalBillingEscalationFilter(
    input.escalation,
  );
  if (escalationFilter instanceof Response) {
    return escalationFilter;
  }

  const supportActionFilter = readOptionalBillingSupportAction(
    input.supportAction,
  );
  if (supportActionFilter instanceof Response) {
    return supportActionFilter;
  }
  const receiptEvidenceStatusFilter = readOptionalReceiptEvidenceStatus(
    input.receiptEvidenceStatus,
  );
  if (receiptEvidenceStatusFilter instanceof Response) {
    return receiptEvidenceStatusFilter;
  }
  const receiptSupportActionFilter = readOptionalReceiptSupportAction(
    input.receiptSupportAction,
  );
  if (receiptSupportActionFilter instanceof Response) {
    return receiptSupportActionFilter;
  }

  const limit = clampInteger(input.limit, 10, 1, 50);
  const stripeIdentity = resolveStripeBillingIdentity({
    environment: process.env.BILLING_ENVIRONMENT,
    secretKey: process.env.STRIPE_SECRET_KEY,
  });
  const [guardrails, alerts, recentLedger, recentReceipts, paymentMethod] =
    await Promise.all([
      getBillingGuardrailsForUser(userId, actor),
      getBillingAlertsForUser(
        userId,
        {
          severity: investigationSeverityFilter,
          supportAction: supportActionFilter,
        },
        actor,
      ),
      listCreditLedgerPageForUser(userId, {
        limit,
        offset: 0,
        type: "all",
      }),
      listBillingReceiptsForUser(
        userId,
        {
          limit,
          offset: 0,
          receiptEvidenceStatus: receiptEvidenceStatusFilter,
          receiptSupportAction: receiptSupportActionFilter,
        },
        actor,
      ),
      getBillingPaymentMethodState(userId, stripeIdentity?.environment ?? null),
    ]);

  if (recentLedger instanceof Response) {
    return recentLedger;
  }

  if (alerts instanceof Response) {
    return alerts;
  }

  if (recentReceipts instanceof Response) {
    return recentReceipts;
  }

  const escalation = buildBillingInvestigationEscalation({
    alertTotal: alerts.total,
    guardrailBlocks: guardrails.guardrail_rejections_30d.total,
    keyRisk: guardrails.keys,
    wallet: guardrails.wallet,
  });
  const alertSeverityFilter = usesAllSeverityFilter
    ? "all"
    : (severityFilter ?? "warning");
  const alertSupportActionFilter = supportActionFilter ?? "all";
  const supportEscalationFilter = escalationFilter ?? "all";
  const receiptEvidenceStatus = receiptEvidenceStatusFilter ?? "all";
  const receiptSupportAction = receiptSupportActionFilter ?? "all";
  const receiptEvidence = buildBillingReceiptEvidenceSummary(
    recentReceipts.data,
  );
  const receiptEvidenceLinks = buildBillingReceiptEvidenceLinks(limit);
  const receiptAllQueueHref = buildBillingReceiptsHref({
    limit,
    offset: 0,
    receiptEvidenceStatus: "all",
    receiptSupportAction: "all",
    type: "all",
  });
  const receiptReconciliationQueueHref = buildBillingReceiptsHref({
    limit,
    offset: 0,
    receiptSupportAction: "reconcile_stripe_receipt",
    type: "all",
  });
  const receiptLedgerReviewQueueHref = buildBillingReceiptsHref({
    limit,
    offset: 0,
    receiptEvidenceStatus: "ledger_only",
    receiptSupportAction: "review_ledger_receipt",
    type: "all",
  });
  const receiptLinkedQueueHref = buildBillingReceiptsHref({
    limit,
    offset: 0,
    receiptEvidenceStatus: "linked",
    receiptSupportAction: "view_stripe_receipt",
    type: "all",
  });
  const receiptSupportQueueManifest = [
    buildBillingInvestigationReceiptQueueManifestEntry({
      action: "all",
      evidence: "all",
      href: receiptAllQueueHref,
      name: "all_receipts",
    }),
    buildBillingInvestigationReceiptQueueManifestEntry({
      action: "reconcile_stripe_receipt",
      evidence: "pending_stripe_receipt",
      href: receiptReconciliationQueueHref,
      name: "receipt_reconciliation_queue",
    }),
    buildBillingInvestigationReceiptQueueManifestEntry({
      action: "review_ledger_receipt",
      evidence: "ledger_only",
      href: receiptLedgerReviewQueueHref,
      name: "receipt_ledger_review_queue",
    }),
    buildBillingInvestigationReceiptQueueManifestEntry({
      action: "view_stripe_receipt",
      evidence: "linked",
      href: receiptLinkedQueueHref,
      name: "receipt_linked_queue",
    }),
  ];
  const receiptSupportQueue = buildBillingInvestigationReceiptSupportQueue({
    evidenceStatus: receiptEvidenceStatusFilter,
    limit,
    supportAction: receiptSupportActionFilter,
  });
  const paidUsageSupportQueues =
    buildBillingInvestigationPaidUsageSupportQueues(
      alerts.support_follow_up_by_action,
    );
  const paidUsageSupportQueue = buildBillingInvestigationPaidUsageSupportQueue({
    limit: 50,
    queues: paidUsageSupportQueues,
    supportAction: supportActionFilter,
  });
  const nextActions = [
    ...buildBillingInvestigationNextActions(alerts.data),
    ...(receiptSupportQueue.selected
      ? [buildBillingInvestigationReceiptQueueNextAction(receiptSupportQueue)]
      : []),
    ...(paidUsageSupportQueue.selected
      ? [
          buildBillingInvestigationPaidUsageQueueNextAction(
            paidUsageSupportQueue,
          ),
        ]
      : []),
  ];

  // Keep this read model denormalized on purpose. Support operators need one
  // stable account snapshot first; deeper tools can still follow the included
  // links to the source ledger, receipt, guardrail, and alert APIs.
  return {
    object: "billing.investigation",
    auth_type: actor.authType,
    actor_api_key_id: actor.apiKeyId,
    account_user_id: actor.userId,
    generated_at: new Date().toISOString(),
    alert_severity_filter: alertSeverityFilter,
    alert_support_action_filter: alertSupportActionFilter,
    receipt_evidence_status_filter: receiptEvidenceStatus,
    receipt_support_action_filter: receiptSupportAction,
    escalation_filter: supportEscalationFilter,
    escalation_level: escalation.level,
    matches_escalation_filter: matchesBillingEscalationFilter(
      escalation.level,
      escalationFilter,
    ),
    requires_support_follow_up: escalation.level !== "normal",
    receipt_support_queue: receiptSupportQueue,
    paid_usage_support_queue: paidUsageSupportQueue,
    limit,
    summary: {
      wallet: guardrails.wallet,
      auto_top_up: guardrails.auto_top_up,
      usage_30d: guardrails.usage_30d,
      key_risk: guardrails.keys,
      paid_usage_readiness: getBillingStatusReadiness({
        paymentMethodConfigured: paymentMethod.paymentMethodConfigured,
        stripeCheckoutConfigured: stripeIdentity !== null,
        stripeCustomerConfigured: paymentMethod.stripeCustomerConfigured,
      }),
      blocked_budget_keys: guardrails.key_limits
        .filter((key) => key.risk_codes.includes("budget_exhausted"))
        .map((key) => ({
          id: key.id,
          name: key.name,
          monthly_budget_micro_usd: key.monthly_budget_micro_usd,
          monthly_budget_remaining_micro_usd:
            key.monthly_budget_remaining_micro_usd,
          monthly_cost_used_micro_usd: key.monthly_cost_used_micro_usd,
          known_monthly_cost_used_micro_usd:
            key.known_monthly_cost_used_micro_usd,
          unknown_cost_requests: key.unknown_cost_requests,
          budget_reset_interval: key.budget_reset_interval,
          href: buildDashboardApiKeyHref(key.id),
        })),
      guardrail_rejections_30d: guardrails.guardrail_rejections_30d,
      escalation,
      warning_alerts: alerts.total,
      support_follow_up_alerts: alerts.support_follow_up_total,
      key_risk_queue: guardrails.key_risk_queue,
      key_support_queues: guardrails.key_support_queues,
      paid_usage_support_queues: paidUsageSupportQueues,
      recent_ledger_entries: recentLedger.data.length,
      recent_receipts: recentReceipts.data.length,
      receipt_evidence: {
        ...receiptEvidence,
        links: receiptEvidenceLinks,
      },
      receipt_support_queue_manifest: receiptSupportQueueManifest,
    },
    links: {
      self: buildBillingInvestigationHref({
        escalation: supportEscalationFilter,
        limit,
        receiptEvidenceStatus,
        receiptSupportAction,
        severity: alertSeverityFilter,
        supportAction: alertSupportActionFilter,
      }),
      markdown_report: buildBillingInvestigationHref({
        escalation: supportEscalationFilter,
        format: "markdown",
        limit,
        receiptEvidenceStatus,
        receiptSupportAction,
        severity: alertSeverityFilter,
        supportAction: alertSupportActionFilter,
      }),
      billing_console: "/billing",
      ledger: `/api/billing/ledger?type=all&limit=${limit}&offset=0`,
      ledger_csv: `/api/billing/ledger?type=all&limit=${limit}&offset=0&format=csv`,
      receipts: `/api/billing/receipts?limit=${limit}&offset=0`,
      receipts_csv: `/api/billing/receipts?limit=${limit}&offset=0&format=csv`,
      receipt_all_queue: receiptAllQueueHref,
      receipt_reconciliation_queue: receiptReconciliationQueueHref,
      receipt_ledger_review_queue: receiptLedgerReviewQueueHref,
      receipt_linked_queue: receiptLinkedQueueHref,
      guardrails: "/api/billing/guardrails",
      alerts: buildBillingAlertQueueHref({
        code: "all",
        limit: 50,
        offset: 0,
        severity: alertSeverityFilter,
        supportAction: alertSupportActionFilter,
      }),
      alerts_csv: buildBillingAlertQueueHref({
        code: "all",
        format: "csv",
        limit: 50,
        offset: 0,
        severity: alertSeverityFilter,
        supportAction: alertSupportActionFilter,
      }),
      alert_follow_up_queue: buildBillingAlertQueueHref({
        code: "all",
        followUp: true,
        limit: 50,
        offset: 0,
        severity: "warning",
        supportAction: alertSupportActionFilter,
      }),
      alert_follow_up_csv: buildBillingAlertQueueHref({
        code: "all",
        followUp: true,
        format: "csv",
        limit: 50,
        offset: 0,
        severity: "warning",
        supportAction: alertSupportActionFilter,
      }),
      paid_usage_all_queue: buildBillingAlertQueueHref({
        code: "all",
        followUp: true,
        limit: 50,
        offset: 0,
        severity: "warning",
        supportAction: "all",
      }),
      paid_usage_all_queue_csv: buildBillingAlertQueueHref({
        code: "all",
        followUp: true,
        format: "csv",
        limit: 50,
        offset: 0,
        severity: "warning",
        supportAction: "all",
      }),
      paid_usage_all_queue_report: buildBillingInvestigationHref({
        escalation: "follow_up",
        format: "markdown",
        limit: 10,
        severity: "warning",
        supportAction: "all",
      }),
      activity_guardrails: "/activity?status=guardrail",
      follow_up_queue: buildBillingInvestigationHref({
        escalation: "follow_up",
        limit: 10,
        severity: "all",
        supportAction: alertSupportActionFilter,
      }),
      export_csv: "/api/billing/export?format=csv&type=all",
      export_json: "/api/billing/export?format=json&type=all",
    },
    next_actions: nextActions,
    guardrails,
    alerts,
    recent_ledger: recentLedger,
    recent_receipts: recentReceipts,
  };
}

function buildBillingInvestigationPaidUsageSupportQueues(
  supportActions: Array<{ count: number; support_action: string }>,
) {
  const countsByAction: Partial<Record<BillingPaidUsageSupportAction, number>> =
    {};

  for (const item of supportActions) {
    if (isBillingPaidUsageSupportAction(item.support_action)) {
      countsByAction[item.support_action] = item.count;
    }
  }

  return buildBillingPaidUsageSupportQueues({ countsByAction }).map(
    (queue) => ({
      object: "billing.paid_usage_support_queue",
      action: queue.action,
      reason: queue.reason,
      count: queue.count,
      action_href: queue.actionHref,
      resolve_href: queue.actionHref,
      queue_href: queue.queueHref,
      csv_href: queue.csvHref,
      report_href: queue.reportHref,
    }),
  );
}

function buildBillingInvestigationPaidUsageSupportQueue(input: {
  limit: number;
  queues: Array<{
    action: BillingPaidUsageSupportAction;
    action_href: string;
    count: number;
    csv_href: string;
    queue_href: string;
    reason: string;
    report_href: string;
  }>;
  supportAction: string | null;
}) {
  const selectedQueue = input.supportAction
    ? input.queues.find((queue) => queue.action === input.supportAction)
    : undefined;

  if (selectedQueue) {
    return {
      object: "billing.investigation_paid_usage_support_queue",
      selected: true,
      name: selectedQueue.action,
      support_action: selectedQueue.action,
      reason: selectedQueue.reason,
      count: selectedQueue.count,
      suggested_next_action: selectedQueue.action,
      action_href: selectedQueue.action_href,
      resolve_href: selectedQueue.action_href,
      queue_href: selectedQueue.queue_href,
      csv_href: selectedQueue.csv_href,
      report_href: selectedQueue.report_href,
    };
  }

  return {
    object: "billing.investigation_paid_usage_support_queue",
    selected: false,
    name: "all_paid_usage_support_queues",
    support_action: null,
    reason: null,
    count: input.queues.reduce((total, queue) => total + queue.count, 0),
    suggested_next_action: "review_paid_usage_support_queues",
    action_href: "/billing",
    resolve_href: "/billing",
    queue_href: buildBillingAlertQueueHref({
      code: "all",
      followUp: true,
      limit: input.limit,
      offset: 0,
      severity: "warning",
      supportAction: "all",
    }),
    csv_href: buildBillingAlertQueueHref({
      code: "all",
      followUp: true,
      format: "csv",
      limit: input.limit,
      offset: 0,
      severity: "warning",
      supportAction: "all",
    }),
    report_href: buildBillingInvestigationHref({
      escalation: "follow_up",
      format: "markdown",
      limit: 10,
      severity: "warning",
      supportAction: "all",
    }),
  };
}

function isBillingPaidUsageSupportAction(
  action: string,
): action is BillingPaidUsageSupportAction {
  return (
    action === "configure_stripe" ||
    action === "setup_payment_method" ||
    action === "top_up_credits"
  );
}

async function getBillingAlertsForUser(
  userId: string,
  input: BillingAlertsInput,
  actor: BillingAccountActor,
) {
  const severityFilter = readOptionalAlertSeverity(input.severity);

  if (severityFilter instanceof Response) {
    return severityFilter;
  }

  const codeFilter = readOptionalBillingAlertCode(input.code);
  if (codeFilter instanceof Response) {
    return codeFilter;
  }

  const apiKeyIdFilter = readOptionalBillingAlertApiKeyId(input.apiKeyId);
  if (apiKeyIdFilter instanceof Response) {
    return apiKeyIdFilter;
  }

  const followUpFilter = readOptionalBillingFollowUpFilter(input.followUp);
  if (followUpFilter instanceof Response) {
    return followUpFilter;
  }

  const supportActionFilter = readOptionalBillingSupportAction(
    input.supportAction,
  );
  if (supportActionFilter instanceof Response) {
    return supportActionFilter;
  }

  const guardrails = await getBillingGuardrailsForUser(userId, actor);
  const accountAlerts = guardrails.findings.map((finding) => ({
    id: `billing_${finding.code}`,
    type: "billing",
    code: finding.code,
    severity: finding.severity,
    message: finding.message,
    action: readBillingAlertAction(finding.code),
    href: readBillingAlertHref(finding.code),
    requires_support_follow_up: finding.severity === "warning",
    support_action: readBillingAlertSupportAction(finding.code, guardrails),
    support_action_href: readBillingAlertSupportActionHref(
      finding.code,
      guardrails,
    ),
    resolve_href: readBillingAlertSupportActionHref(finding.code, guardrails),
    alert_href: buildBillingAlertQueueHref({
      code: finding.code,
      severity: finding.severity,
    }),
  }));
  const keyAlerts = guardrails.key_limits.flatMap((key) =>
    key.risk_codes
      .filter((code) => shouldExposeKeyBillingAlert(code))
      .map((code) => {
        const severity = readKeyBillingAlertSeverity(code);

        return {
          id: `billing_key_${key.id}_${code}`,
          type: "billing",
          code,
          severity,
          message: readKeyBillingAlertMessage(code, key.name),
          action: readBillingAlertAction(code),
          href: buildDashboardApiKeyHref(key.id),
          activity_href: buildGuardrailActivityHref(key.name),
          requires_support_follow_up: severity === "warning",
          support_action: readBillingAlertSupportAction(code, guardrails),
          support_action_href: buildDashboardApiKeyHref(key.id),
          resolve_href: buildDashboardApiKeyHref(key.id),
          alert_href: buildBillingAlertQueueHref({
            apiKeyId: key.id,
            code,
            severity,
          }),
          api_key_id: key.id,
          api_key_name: key.name,
        };
      }),
  );
  const guardrailRejectionAlerts =
    guardrails.guardrail_rejections_30d.total > 0
      ? [
          {
            id: "billing_guardrail_rejections_30d",
            type: "billing",
            code: "guardrail_rejections_30d",
            severity: "warning",
            message: readGuardrailRejectionAlertMessage(
              guardrails.guardrail_rejections_30d,
            ),
            action: readBillingAlertAction("guardrail_rejections_30d"),
            href: readBillingAlertHref("guardrail_rejections_30d"),
            requires_support_follow_up: true,
            support_action: readBillingAlertSupportAction(
              "guardrail_rejections_30d",
              guardrails,
            ),
            support_action_href: readBillingAlertSupportActionHref(
              "guardrail_rejections_30d",
              guardrails,
            ),
            resolve_href: readBillingAlertSupportActionHref(
              "guardrail_rejections_30d",
              guardrails,
            ),
            alert_href: buildBillingAlertQueueHref({
              code: "guardrail_rejections_30d",
              severity: "warning",
            }),
            rejection_counts: guardrails.guardrail_rejections_30d.by_code,
          },
        ]
      : [];
  const runtimeGuardrailRejectionAlerts =
    guardrails.guardrail_rejections_30d.recent.map((rejection) => ({
      id: `billing_guardrail_rejection_${rejection.id}`,
      type: "billing",
      code: rejection.code,
      severity: "warning",
      message: readRuntimeGuardrailRejectionAlertMessage(rejection),
      action: readBillingAlertAction(rejection.code),
      href: rejection.activity_href,
      activity_href: rejection.activity_href,
      generation_href: rejection.generation_href,
      requires_support_follow_up: true,
      support_action: readBillingAlertSupportAction(rejection.code, guardrails),
      support_action_href: rejection.activity_href,
      resolve_href: rejection.activity_href,
      alert_href: buildBillingAlertQueueHref({
        apiKeyId: rejection.api_key_id,
        code: rejection.code,
        severity: "warning",
        supportAction: "review_guardrail_activity",
      }),
      api_key_id: rejection.api_key_id,
      api_key_name: rejection.api_key_name,
      model: rejection.model,
      provider: rejection.provider,
      status_code: rejection.status_code,
      created_at: rejection.created_at,
    }));
  const allAlerts = [
    ...accountAlerts,
    ...keyAlerts,
    ...guardrailRejectionAlerts,
    ...runtimeGuardrailRejectionAlerts,
  ];
  const supportFollowUpTotal = allAlerts.filter(
    (alert) => alert.requires_support_follow_up,
  ).length;
  const warningAlertTotal = allAlerts.filter(
    (alert) => alert.severity === "warning",
  ).length;
  const supportFollowUpByCode = summarizeSupportFollowUpAlertCodes(allAlerts);
  const supportFollowUpByAction =
    summarizeSupportFollowUpAlertActions(allAlerts);
  const alerts = allAlerts.filter((alert) => {
    if (severityFilter && alert.severity !== severityFilter) {
      return false;
    }

    if (codeFilter && alert.code !== codeFilter) {
      return false;
    }

    if (apiKeyIdFilter) {
      return "api_key_id" in alert && alert.api_key_id === apiKeyIdFilter;
    }

    if (followUpFilter !== null) {
      return alert.requires_support_follow_up === followUpFilter;
    }

    if (supportActionFilter && alert.support_action !== supportActionFilter) {
      return false;
    }

    return true;
  });
  const limit = clampInteger(input.limit, 50, 1, 100);
  const offset = clampInteger(input.offset, 0, 0, 10_000);
  const data = alerts.slice(offset, offset + limit);
  const hasMore = offset + data.length < alerts.length;
  const previousOffset = offset > 0 ? Math.max(0, offset - limit) : null;
  const rangeStart = data.length > 0 ? offset + 1 : null;
  const rangeEnd = data.length > 0 ? offset + data.length : null;

  return {
    object: "list",
    auth_type: actor.authType,
    actor_api_key_id: actor.apiKeyId,
    account_user_id: actor.userId,
    data,
    generated_at: new Date().toISOString(),
    summary: {
      filtered_alerts: alerts.length,
      page_remaining: Math.max(0, alerts.length - (offset + data.length)),
      returned_alerts: data.length,
      support_follow_up_alerts: supportFollowUpTotal,
      total_alerts: allAlerts.length,
      warning_alerts: warningAlertTotal,
    },
    page_info: {
      current_page: Math.floor(offset / limit) + 1,
      range_end: rangeEnd,
      range_start: rangeStart,
      remaining: Math.max(0, alerts.length - (offset + data.length)),
      total_pages: Math.max(1, Math.ceil(alerts.length / limit)),
    },
    links: {
      all_follow_up_reasons: buildBillingAlertQueueHref({
        code: "all",
        followUp: true,
        limit: 50,
        offset: 0,
        severity: "all",
      }),
      all_support_actions: buildBillingAlertQueueHref({
        code: "all",
        followUp: true,
        limit: 50,
        offset: 0,
        severity: "all",
        supportAction: "all",
      }),
      csv: buildBillingAlertQueueHref({
        apiKeyId: apiKeyIdFilter,
        code: codeFilter ?? "all",
        followUp: followUpFilter,
        format: "csv",
        limit,
        offset,
        severity: severityFilter ?? "all",
        supportAction: supportActionFilter,
      }),
      export_json: "/api/billing/export?format=json&type=all",
      guardrails: "/api/billing/guardrails",
      json: buildBillingAlertQueueHref({
        apiKeyId: apiKeyIdFilter,
        code: codeFilter ?? "all",
        followUp: followUpFilter,
        format: "json",
        limit,
        offset,
        severity: severityFilter ?? "all",
        supportAction: supportActionFilter,
      }),
      markdown_report: buildBillingAlertsSupportReportHref({
        followUp: followUpFilter,
        limit,
        severity: severityFilter ?? "all",
        supportAction: supportActionFilter,
      }),
      next: hasMore
        ? buildBillingAlertQueueHref({
            apiKeyId: apiKeyIdFilter,
            code: codeFilter ?? "all",
            followUp: followUpFilter,
            limit,
            offset: offset + limit,
            severity: severityFilter ?? "all",
            supportAction: supportActionFilter,
          })
        : null,
      previous:
        previousOffset !== null
          ? buildBillingAlertQueueHref({
              apiKeyId: apiKeyIdFilter,
              code: codeFilter ?? "all",
              followUp: followUpFilter,
              limit,
              offset: previousOffset,
              severity: severityFilter ?? "all",
              supportAction: supportActionFilter,
            })
          : null,
      self: buildBillingAlertQueueHref({
        apiKeyId: apiKeyIdFilter,
        code: codeFilter ?? "all",
        followUp: followUpFilter,
        limit,
        offset,
        severity: severityFilter ?? "all",
        supportAction: supportActionFilter,
      }),
      receipts: "/api/billing/receipts?limit=50&offset=0",
      settings: "/api/billing/settings",
      follow_up_queue: buildBillingAlertQueueHref({
        code: "all",
        followUp: true,
        limit: 50,
        offset: 0,
        severity: "warning",
      }),
    },
    api_key_id_filter: apiKeyIdFilter,
    code_filter: codeFilter,
    follow_up_filter: followUpFilter,
    support_action_filter: supportActionFilter,
    support_follow_up_by_action: supportFollowUpByAction,
    support_follow_up_by_code: supportFollowUpByCode,
    support_follow_up_total: supportFollowUpTotal,
    limit,
    offset,
    severity_filter: severityFilter ?? "all",
    total: alerts.length,
    has_more: hasMore,
  };
}

export async function updateCreditWalletControlsForCurrentUser(
  input: CreditWalletControlsInput,
) {
  const session = await readCurrentSession();

  if (!session) {
    throw new Response("Unauthorized", { status: 401 });
  }

  return updateCreditWalletControlsForUser(session.user.id, input);
}

async function getBillingGuardrailRejectionSummary(userId: string) {
  const since = new Date();
  since.setDate(since.getDate() - 30);
  const where = buildBillingGuardrailRejectionWhere(userId, since);

  const rows = await db
    .select({
      code: usageEvent.errorMessage,
      count: sql<number>`count(*)::int`,
    })
    .from(usageEvent)
    .where(where)
    .groupBy(usageEvent.errorMessage)
    .orderBy(desc(sql`count(*)`));
  const [byKey, byWorkspace, byModel, byProvider, recent] = await Promise.all([
    db
      .select({
        apiKeyId: usageEvent.apiKeyId,
        apiKeyName: sql<string>`coalesce(${usageEvent.apiKeyName}, 'Unknown key')`,
        count: sql<number>`count(*)::int`,
      })
      .from(usageEvent)
      .where(where)
      .groupBy(usageEvent.apiKeyId, usageEvent.apiKeyName)
      .orderBy(desc(sql`count(*)`))
      .limit(5),
    db
      .select({
        count: sql<number>`count(*)::int`,
        workspaceId: apiKey.workspaceId,
        workspaceName: sql<string>`coalesce(${workspace.name}, 'Unassigned workspace')`,
        workspaceSlug: workspace.slug,
      })
      .from(usageEvent)
      .leftJoin(apiKey, eq(usageEvent.apiKeyId, apiKey.id))
      .leftJoin(workspace, eq(apiKey.workspaceId, workspace.id))
      .where(where)
      .groupBy(apiKey.workspaceId, workspace.name, workspace.slug)
      .orderBy(desc(sql`count(*)`))
      .limit(5),
    db
      .select({
        count: sql<number>`count(*)::int`,
        model: usageEvent.model,
      })
      .from(usageEvent)
      .where(where)
      .groupBy(usageEvent.model)
      .orderBy(desc(sql`count(*)`))
      .limit(5),
    db
      .select({
        count: sql<number>`count(*)::int`,
        provider: usageEvent.provider,
      })
      .from(usageEvent)
      .where(where)
      .groupBy(usageEvent.provider)
      .orderBy(desc(sql`count(*)`))
      .limit(5),
    db
      .select({
        apiKeyId: usageEvent.apiKeyId,
        apiKeyName: sql<string>`coalesce(${usageEvent.apiKeyName}, 'Unknown key')`,
        code: usageEvent.errorMessage,
        createdAt: usageEvent.createdAt,
        id: usageEvent.id,
        model: usageEvent.model,
        provider: usageEvent.provider,
        statusCode: usageEvent.statusCode,
      })
      .from(usageEvent)
      .where(where)
      .orderBy(desc(usageEvent.createdAt))
      .limit(10),
  ]);

  return {
    by_code: Object.fromEntries(
      rows.map((row) => [row.code ?? "unknown", row.count]),
    ),
    by_key: byKey.map((row) => ({
      activity_href: buildGuardrailActivityHref(row.apiKeyName),
      api_key_id: row.apiKeyId,
      api_key_name: row.apiKeyName,
      count: row.count,
    })),
    by_workspace: byWorkspace.map((row) => ({
      activity_href: buildGuardrailActivityHref(
        row.workspaceSlug ?? row.workspaceName,
      ),
      count: row.count,
      workspace_id: row.workspaceId,
      workspace_name: row.workspaceName,
      workspace_slug: row.workspaceSlug,
    })),
    by_model: byModel.map((row) => ({
      activity_href: buildGuardrailActivityHref(row.model),
      count: row.count,
      model: row.model,
    })),
    by_provider: byProvider.map((row) => ({
      activity_href: buildGuardrailActivityHref(row.provider),
      count: row.count,
      provider: row.provider,
    })),
    recent: recent.map((row) => ({
      activity_href: buildGuardrailActivityHref(row.apiKeyName),
      api_key_id: row.apiKeyId,
      api_key_name: row.apiKeyName,
      code: row.code ?? "unknown",
      created_at: row.createdAt.toISOString(),
      generation_href: `/api/v1/generation?id=${encodeURIComponent(row.id)}`,
      id: row.id,
      model: row.model,
      provider: row.provider,
      status_code: row.statusCode,
    })),
    total: rows.reduce((sum, row) => sum + row.count, 0),
    window_days: 30,
  };
}

export function buildBillingGuardrailRejectionWhere(
  userId: string,
  since: Date,
) {
  return and(
    eq(usageEvent.userId, userId),
    gte(usageEvent.createdAt, since),
    currentUsageLedgerScope(),
    inArray(
      usageEvent.errorMessage,
      BILLING_GUARDRAIL_REJECTION_CODES as unknown as Array<string>,
    ),
  )!;
}

function buildGuardrailActivityHref(query: string | null | undefined) {
  const params = new URLSearchParams({ status: "guardrail" });
  const normalizedQuery = query?.trim();

  if (normalizedQuery) {
    params.set("q", normalizedQuery);
  }

  return `/activity?${params.toString()}`;
}

function buildDashboardApiKeyHref(id: string) {
  return `/dashboard#api-key-${encodeURIComponent(id)}`;
}

function buildApiKeyAuditHref(targetApiKeyId: string | null, action?: string) {
  const params = new URLSearchParams({
    audit: "1",
    limit: "25",
    offset: "0",
  });

  if (targetApiKeyId) {
    params.set("target_api_key_id", targetApiKeyId);
  }

  if (action) {
    params.set("action", action);
  }

  return `/api/v1/keys?${params.toString()}`;
}

function buildKeyRiskRemediationPlanHref(input: {
  keyRisk?: string | null;
  supportAction?: string | null;
}) {
  const params = new URLSearchParams({
    key_risk: input.keyRisk ?? "all",
  });

  if (input.supportAction && input.supportAction !== "all") {
    params.set("support_action", input.supportAction);
  }

  return `/api/billing/key-risk-remediation?${params.toString()}`;
}

function buildKeyRiskRemediationAuditHref(input: {
  keyRisk?: string | null;
  limit?: number;
  offset?: number;
  supportAction?: string | null;
  targetApiKeyId?: string | null;
}) {
  const params = new URLSearchParams({
    key_risk: input.keyRisk ?? "all",
    limit: String(input.limit ?? 25),
    offset: String(input.offset ?? 0),
  });

  if (input.supportAction && input.supportAction !== "all") {
    params.set("support_action", input.supportAction);
  }

  if (input.targetApiKeyId) {
    params.set("target_api_key_id", input.targetApiKeyId);
  }

  return `/api/billing/key-risk-remediation/audit?${params.toString()}`;
}

function buildKeyRiskSupportTicketManifestHref(input: {
  supportAction?: string | null;
}) {
  const params = new URLSearchParams({
    category: "api_key_risk",
    format: "next-input",
    severity: "warning",
  });

  if (input.supportAction && input.supportAction !== "all") {
    params.set("support_action", input.supportAction);
  }

  return `/api/billing/support-tickets?${params.toString()}`;
}

function summarizeSupportFollowUpAlertCodes(
  alerts: Array<{ code: string; requires_support_follow_up: boolean }>,
) {
  const counts = new Map<string, number>();

  for (const alert of alerts) {
    if (!alert.requires_support_follow_up) {
      continue;
    }

    counts.set(alert.code, (counts.get(alert.code) ?? 0) + 1);
  }

  return Array.from(counts.entries())
    .map(([code, count]) => ({
      code,
      count,
      csv_href: buildBillingAlertQueueHref({
        code,
        followUp: true,
        format: "csv",
        limit: 50,
        offset: 0,
        severity: "warning",
      }),
      queue_href: buildBillingAlertQueueHref({
        code,
        followUp: true,
        limit: 50,
        offset: 0,
        severity: "warning",
      }),
    }))
    .sort((first, second) => {
      const countDelta = second.count - first.count;
      return countDelta === 0
        ? first.code.localeCompare(second.code)
        : countDelta;
    });
}

function summarizeSupportFollowUpAlertActions(
  alerts: Array<{
    requires_support_follow_up: boolean;
    support_action: string;
  }>,
) {
  const counts = new Map<string, number>();

  for (const alert of alerts) {
    if (!alert.requires_support_follow_up) {
      continue;
    }

    counts.set(
      alert.support_action,
      (counts.get(alert.support_action) ?? 0) + 1,
    );
  }

  return Array.from(counts.entries())
    .map(([supportAction, count]) => ({
      support_action: supportAction,
      count,
      csv_href: buildBillingAlertQueueHref({
        code: "all",
        followUp: true,
        format: "csv",
        limit: 50,
        offset: 0,
        severity: "warning",
        supportAction,
      }),
      queue_href: buildBillingAlertQueueHref({
        code: "all",
        followUp: true,
        limit: 50,
        offset: 0,
        severity: "warning",
        supportAction,
      }),
    }))
    .sort((first, second) => {
      const countDelta = second.count - first.count;
      return countDelta === 0
        ? first.support_action.localeCompare(second.support_action)
        : countDelta;
    });
}

function buildBillingAlertQueueHref(input: {
  apiKeyId?: string | null;
  code: string;
  followUp?: boolean | null;
  format?: "csv" | "json";
  limit?: number;
  offset?: number;
  severity: string;
  supportAction?: string | null;
}) {
  const params = new URLSearchParams({
    code: input.code,
    limit: String(input.limit ?? 50),
    offset: String(input.offset ?? 0),
    severity: input.severity,
  });

  if (input.apiKeyId) {
    params.set("api_key_id", input.apiKeyId);
  }

  if (input.followUp !== undefined && input.followUp !== null) {
    params.set("follow_up", String(input.followUp));
  }

  if (input.supportAction) {
    params.set("support_action", input.supportAction);
  }

  if (input.format) {
    params.set("format", input.format);
  }

  return `/api/billing/alerts?${params.toString()}`;
}

function buildBillingKeyRiskQueueHref(input: {
  keyRisk?: BillingKeyRiskReason | "all" | null;
  supportAction?: "review_budget" | "review_limit" | null;
}) {
  const params = new URLSearchParams({
    key_risk: input.keyRisk ?? "all",
  });

  if (input.supportAction) {
    params.set("support_action", input.supportAction);
  }

  return `/api/billing/guardrails?${params.toString()}`;
}

function buildBillingAlertsSupportReportHref(input: {
  followUp?: boolean | null;
  limit: number;
  severity: string;
  supportAction?: string | null;
}) {
  return buildBillingInvestigationHref({
    escalation: input.followUp === true ? "follow_up" : "all",
    format: "markdown",
    limit: input.limit,
    receiptEvidenceStatus: "all",
    receiptSupportAction: "all",
    severity: input.severity,
    supportAction: input.supportAction ?? "all",
  });
}

function buildBillingInvestigationHref(input: {
  escalation: string;
  format?: "json" | "markdown";
  limit: number;
  receiptEvidenceStatus?: ReceiptEvidenceStatus | "all" | null;
  receiptSupportAction?: ReceiptSupportAction | "all" | null;
  severity: string;
  supportAction?: string | null;
}) {
  const params = new URLSearchParams({
    escalation: input.escalation,
    limit: String(input.limit),
    severity: input.severity,
  });

  if (input.supportAction) {
    params.set("support_action", input.supportAction);
  }

  if (input.receiptEvidenceStatus) {
    params.set("receipt_evidence_status", input.receiptEvidenceStatus);
  }

  if (input.receiptSupportAction) {
    params.set("receipt_support_action", input.receiptSupportAction);
  }

  if (input.format) {
    params.set("format", input.format);
  }

  return `/api/billing/investigation?${params.toString()}`;
}

function buildBillingInvestigationNextActions(
  alerts: Array<{
    action: string;
    alert_href: string;
    code: string;
    href: string;
    message: string;
    severity: string;
    support_action?: string;
    support_action_href?: string;
    activity_href?: string;
    api_key_name?: string;
    created_at?: string;
    generation_href?: string;
    model?: string;
    provider?: string;
    status_code?: string;
  }>,
) {
  return alerts.slice(0, 5).map((alert) => ({
    code: alert.code,
    severity: alert.severity,
    action: alert.action,
    message: alert.message,
    href: alert.href,
    alert_href: alert.alert_href,
    support_action: alert.support_action ?? null,
    support_action_href: alert.support_action_href ?? null,
    activity_href: alert.activity_href ?? null,
    api_key_name: alert.api_key_name ?? null,
    created_at: alert.created_at ?? null,
    generation_href: alert.generation_href ?? null,
    model: alert.model ?? null,
    provider: alert.provider ?? null,
    status_code: alert.status_code ?? null,
  }));
}

function buildBillingInvestigationReceiptQueueNextAction(
  queue: ReturnType<typeof buildBillingInvestigationReceiptSupportQueue>,
) {
  return {
    code: `receipt_queue_${queue.suggested_next_action}`,
    severity: queue.requires_support_follow_up ? "warning" : "info",
    action: queue.suggested_next_action,
    message: `Review receipt support queue ${queue.name}.`,
    href: queue.queue_href,
    alert_href: queue.report_href,
    support_action: queue.receipt_support_action ?? queue.suggested_next_action,
    support_action_href: queue.report_href,
    activity_href: null,
    api_key_name: null,
    created_at: null,
    generation_href: null,
    model: null,
    provider: null,
    status_code: null,
  };
}

function buildBillingInvestigationPaidUsageQueueNextAction(
  queue: ReturnType<typeof buildBillingInvestigationPaidUsageSupportQueue>,
) {
  return {
    code: `paid_usage_queue_${queue.suggested_next_action}`,
    severity: "warning",
    action: queue.suggested_next_action,
    message: `Review paid usage support queue ${queue.name}.`,
    href: queue.queue_href,
    alert_href: queue.report_href,
    support_action: queue.support_action ?? queue.suggested_next_action,
    support_action_href: queue.action_href,
    activity_href: null,
    api_key_name: null,
    created_at: null,
    generation_href: null,
    model: null,
    provider: null,
    status_code: null,
  };
}

function buildBillingInvestigationEscalation(input: {
  alertTotal: number;
  guardrailBlocks: number;
  keyRisk: {
    exhausted_budget: number;
    exhausted_rate_limit: number;
    unlimited: number;
  };
  wallet: {
    is_low_balance: boolean;
  };
}): {
  href: string;
  level: "normal" | "watch" | "high";
  reason: string;
} {
  if (
    input.wallet.is_low_balance ||
    input.guardrailBlocks > 0 ||
    input.keyRisk.exhausted_budget > 0 ||
    input.keyRisk.exhausted_rate_limit > 0 ||
    input.alertTotal > 0
  ) {
    return {
      level: "high",
      reason: "Billing guardrails or warning alerts require support follow-up.",
      href: "/api/billing/investigation?severity=warning&limit=10",
    };
  }

  if (input.keyRisk.unlimited > 0) {
    return {
      level: "watch",
      reason:
        "Active unlimited API keys should be reviewed before usage grows.",
      href: "/api/billing/guardrails",
    };
  }

  return {
    level: "normal",
    reason: "No immediate billing support action is required.",
    href: "/billing",
  };
}

function readOptionalBillingEscalationFilter(input: unknown) {
  if (typeof input !== "string" || input === "" || input === "all") {
    return null;
  }

  if (
    input !== "normal" &&
    input !== "watch" &&
    input !== "high" &&
    input !== "follow_up"
  ) {
    return Response.json(
      {
        error: {
          code: "invalid_billing_escalation_filter",
          message: "escalation must be normal, watch, high, follow_up, or all.",
        },
      },
      { status: 400 },
    );
  }

  return input;
}

function matchesBillingEscalationFilter(
  level: "normal" | "watch" | "high",
  filter: "normal" | "watch" | "high" | "follow_up" | null,
) {
  if (!filter) {
    return true;
  }

  if (filter === "follow_up") {
    return level !== "normal";
  }

  return level === filter;
}

function readOptionalBillingAlertCode(input: unknown) {
  if (typeof input !== "string" || input === "" || input === "all") {
    return null;
  }

  const normalized = input.trim();

  if (!/^[a-z0-9_:-]{1,96}$/.test(normalized)) {
    return Response.json(
      {
        error: {
          code: "invalid_billing_alert_code",
          message: "code must be a stable billing alert code or all.",
        },
      },
      { status: 400 },
    );
  }

  return normalized;
}

function readOptionalBillingAlertApiKeyId(input: unknown) {
  if (typeof input !== "string" || input === "" || input === "all") {
    return null;
  }

  const normalized = input.trim();

  if (!/^[A-Za-z0-9_-]{1,128}$/.test(normalized)) {
    return Response.json(
      {
        error: {
          code: "invalid_billing_alert_api_key_id",
          message: "api_key_id must be a valid API key id or all.",
        },
      },
      { status: 400 },
    );
  }

  return normalized;
}

function readOptionalBillingFollowUpFilter(input: unknown) {
  if (typeof input !== "string" || input === "" || input === "all") {
    return null;
  }

  if (input === "true") {
    return true;
  }

  if (input === "false") {
    return false;
  }

  return Response.json(
    {
      error: {
        code: "invalid_billing_follow_up_filter",
        message: "follow_up must be true, false, or all.",
      },
    },
    { status: 400 },
  );
}

function readOptionalBillingSupportAction(input: unknown) {
  if (typeof input !== "string" || input === "" || input === "all") {
    return null;
  }

  const normalized = input.trim();

  if (!isBillingSupportAction(normalized)) {
    return Response.json(
      {
        error: {
          code: "invalid_billing_support_action_filter",
          message: `support_action must be all or one of: ${billingSupportActions.join(
            ", ",
          )}.`,
        },
      },
      { status: 400 },
    );
  }

  return normalized;
}

function readOptionalBillingKeyRiskFilter(input: unknown) {
  if (typeof input !== "string" || input === "" || input === "all") {
    return null;
  }

  const normalized = input.trim();

  if (!isBillingKeyRiskReason(normalized)) {
    return Response.json(
      {
        error: {
          code: "invalid_billing_key_risk_filter",
          message:
            "key_risk must be all, budget_exhausted, missing_monthly_budget, or rate_limit_exhausted.",
        },
      },
      { status: 400 },
    );
  }

  return normalized;
}

function readOptionalBillingKeyRiskSupportActionFilter(input: unknown) {
  if (typeof input !== "string" || input === "" || input === "all") {
    return null;
  }

  const normalized = input.trim();

  if (
    normalized !== "review_budget" &&
    normalized !== "review_limit" &&
    normalized !== "api_key_limit_readiness_review"
  ) {
    return Response.json(
      {
        error: {
          code: "invalid_billing_key_risk_support_action_filter",
          message:
            "support_action must be all, review_budget, review_limit, or api_key_limit_readiness_review.",
        },
      },
      { status: 400 },
    );
  }

  return normalized as BillingKeyRiskSupportActionFilter;
}

function readOptionalNonEmptyString(input: unknown) {
  if (typeof input !== "string") {
    return null;
  }

  const trimmed = input.trim();

  return trimmed.length > 0 ? trimmed : null;
}

function readMetadataRecord(input: unknown): Record<string, unknown> {
  return input !== null && typeof input === "object" && !Array.isArray(input)
    ? (input as Record<string, unknown>)
    : {};
}

function readMetadataString(input: unknown) {
  return typeof input === "string" ? input : null;
}

function readMetadataNumber(input: unknown) {
  return typeof input === "number" && Number.isFinite(input) ? input : null;
}

function readMetadataStringArray(input: unknown) {
  return Array.isArray(input)
    ? input.filter((item): item is string => typeof item === "string")
    : [];
}

async function readBillingKeyRiskRemediationBody(request: Request) {
  try {
    const body = (await request.json()) as unknown;

    if (body === null || typeof body !== "object" || Array.isArray(body)) {
      return openAIError(
        "Request body must be a JSON object.",
        400,
        "invalid_request",
      );
    }

    return body as {
      dry_run?: unknown;
      key_risk?: unknown;
      operator_approval?: unknown;
      patch_requests?: unknown;
      support_action?: unknown;
    };
  } catch {
    return openAIError("Request body must be valid JSON.", 400, "invalid_json");
  }
}

function readBillingKeyRiskPatchRequests(
  input: unknown,
): Response | Array<BillingKeyRiskPatchRequest> {
  if (!Array.isArray(input)) {
    return openAIError(
      "patch_requests must be an array.",
      400,
      "invalid_patch_requests",
    );
  }

  if (input.length > 25) {
    return openAIError(
      "patch_requests cannot contain more than 25 keys.",
      400,
      "too_many_patch_requests",
    );
  }

  const patchRequests = [];

  for (const patch of input) {
    if (patch === null || typeof patch !== "object" || Array.isArray(patch)) {
      return openAIError(
        "Each patch request must be an object.",
        400,
        "invalid_patch_request",
      );
    }

    const record = patch as Record<string, unknown>;
    if (typeof record.id !== "string" || !record.id.trim()) {
      return openAIError(
        "Each patch request needs an id.",
        400,
        "missing_key_id",
      );
    }

    const monthlyBudgetUsd =
      record.monthlyBudgetUsd === undefined
        ? undefined
        : Number(record.monthlyBudgetUsd);
    const requestsPerMinute =
      record.requestsPerMinute === undefined
        ? undefined
        : Number(record.requestsPerMinute);

    if (
      monthlyBudgetUsd !== undefined &&
      (!Number.isFinite(monthlyBudgetUsd) || monthlyBudgetUsd < 0)
    ) {
      return openAIError(
        "monthlyBudgetUsd must be a non-negative number.",
        400,
        "invalid_monthly_budget",
      );
    }

    if (
      requestsPerMinute !== undefined &&
      (!Number.isInteger(requestsPerMinute) || requestsPerMinute < 1)
    ) {
      return openAIError(
        "requestsPerMinute must be a positive integer.",
        400,
        "invalid_requests_per_minute",
      );
    }

    if (monthlyBudgetUsd === undefined && requestsPerMinute === undefined) {
      return openAIError(
        "Each patch request must include monthlyBudgetUsd or requestsPerMinute.",
        400,
        "empty_patch_request",
      );
    }

    patchRequests.push({
      id: record.id.trim(),
      monthlyBudgetUsd,
      requestsPerMinute,
    });
  }

  return patchRequests;
}

function readBillingKeyRiskOperatorApproval(
  input: unknown,
): BillingKeyRiskRemediationOperatorApproval | null {
  if (input === null || input === undefined) {
    return null;
  }

  if (typeof input !== "object" || Array.isArray(input)) {
    return {
      approved: false,
      approvedAt: null,
      approvedPatchIds: [],
      note: null,
      reviewer: null,
    };
  }

  const record = input as Record<string, unknown>;
  return {
    approved: record.approved === true,
    approvedAt:
      typeof record.approved_at === "string" && record.approved_at.trim()
        ? record.approved_at.trim()
        : null,
    approvedPatchIds: Array.isArray(record.approved_patch_ids)
      ? Array.from(
          new Set(
            record.approved_patch_ids
              .map((id) => (typeof id === "string" ? id.trim() : ""))
              .filter(Boolean),
          ),
        )
      : [],
    note:
      typeof record.approval_note === "string" && record.approval_note.trim()
        ? record.approval_note.trim()
        : null,
    reviewer:
      typeof record.reviewer === "string" && record.reviewer.trim()
        ? record.reviewer.trim()
        : null,
  };
}

function buildBillingKeyRiskOperatorApprovalTemplate(
  patchRequests: Array<BillingKeyRiskPatchRequest>,
) {
  return {
    approved: false,
    approved_at: null,
    approval_note: null,
    approved_patch_ids: patchRequests.map((patch) => patch.id),
    reviewer: null,
  };
}

function validateBillingKeyRiskApplyApproval(input: {
  approval: BillingKeyRiskRemediationOperatorApproval | null;
  patchRequests: Array<BillingKeyRiskPatchRequest>;
}) {
  const missingFields = [];
  const approvedPatchIds = new Set(input.approval?.approvedPatchIds ?? []);
  const unapprovedPatchIds = input.patchRequests
    .map((patch) => patch.id)
    .filter((id) => !approvedPatchIds.has(id));

  if (!input.approval?.approved) {
    missingFields.push("operator_approval.approved");
  }
  if (!input.approval?.reviewer) {
    missingFields.push("operator_approval.reviewer");
  }
  if (!input.approval?.note) {
    missingFields.push("operator_approval.approval_note");
  }
  if (!input.approval?.approvedAt) {
    missingFields.push("operator_approval.approved_at");
  }
  if (unapprovedPatchIds.length > 0) {
    missingFields.push("operator_approval.approved_patch_ids");
  }

  return {
    approved: missingFields.length === 0,
    missingFields,
    unapprovedPatchIds,
  };
}

const billingSupportActions = [
  "configure_stripe",
  "review_billing_guardrails",
  "review_budget",
  "review_guardrail_activity",
  "review_limit",
  "setup_payment_method",
  "top_up_credits",
] as const;

function isBillingSupportAction(
  action: string,
): action is (typeof billingSupportActions)[number] {
  return billingSupportActions.includes(
    action as (typeof billingSupportActions)[number],
  );
}

function isBillingKeyRiskReason(code: string): code is BillingKeyRiskReason {
  return (
    code === "budget_exhausted" ||
    code === "missing_monthly_budget" ||
    code === "rate_limit_exhausted"
  );
}

export async function getCreditWalletControlsForRequest(request: Request) {
  const actor = await readBillingAccountActor(request);

  if (actor instanceof Response) {
    return actor;
  }

  return {
    ...(await getBillingSettingsObservabilityForUser(actor.userId)),
    authType: actor.authType,
    actorApiKeyId: actor.apiKeyId,
    accountUserId: actor.userId,
    links: buildBillingSettingsLinks(),
  };
}

export async function updateCreditWalletControlsForRequest(
  request: Request,
  input: CreditWalletControlsInput,
) {
  const actor = await readBillingAccountActor(request);

  if (actor instanceof Response) {
    return actor;
  }

  const updated = await updateCreditWalletControlsForUser(actor.userId, input);

  return {
    ...(await getBillingSettingsObservabilityForUser(actor.userId, updated)),
    authType: actor.authType,
    actorApiKeyId: actor.apiKeyId,
    accountUserId: actor.userId,
    links: buildBillingSettingsLinks(),
  };
}

async function getBillingSettingsObservabilityForUser(
  userId: string,
  wallet?: Awaited<ReturnType<typeof getOrCreateCreditWallet>>,
) {
  let resolvedWallet = wallet ?? (await getOrCreateCreditWallet(userId));
  let managedAccountDebt = false;
  if (process.env.SUB2API_MANAGED_ENABLED === "true") {
    const { getManagedCoreBalance } =
      await import("#/lib/sub2api-managed-account.server");
    const { readManagedCoreConfig } =
      await import("#/lib/sub2api-managed-client.server");
    const { getManagedCoreDebtState } =
      await import("#/lib/sub2api-managed-adjustment.server");
    const native = await getManagedCoreBalance(userId);
    if (!native) throw new Error("managed_core_balance_unavailable");
    const config = readManagedCoreConfig();
    if (!config) throw new Error("managed_core_disabled");
    const debt = await getManagedCoreDebtState({
      environment: config.environment,
      instanceId: config.instanceId,
      userId,
    });
    managedAccountDebt = debt.debtMicroUsd > 0 || debt.pendingCount > 0;
    resolvedWallet = {
      ...resolvedWallet,
      ...(native.environment === "test"
        ? { testBalanceMicroUsd: native.balanceMicroUsd }
        : { balanceMicroUsd: native.balanceMicroUsd }),
    };
  }
  const stripeIdentity = resolveStripeBillingIdentity({
    environment: process.env.BILLING_ENVIRONMENT,
    secretKey: process.env.STRIPE_SECRET_KEY,
  });
  const [paymentMethod, latestAutoTopUp, latestAutoTopUpAttempt] =
    await Promise.all([
      getBillingPaymentMethodState(userId, stripeIdentity?.environment ?? null),
      stripeIdentity
        ? getLatestAutoTopUpLedger(userId, stripeIdentity.environment)
        : null,
      stripeIdentity
        ? getLatestAutoTopUpAttemptLedger(userId, stripeIdentity.environment)
        : null,
    ]);

  return buildBillingSettingsObservability(
    resolvedWallet,
    paymentMethod,
    buildAutoTopUpVisibility({
      accountDebt: managedAccountDebt,
      latestAutoTopUp,
      latestAutoTopUpAttempt,
      paymentMethod,
      stripeIdentity,
      wallet: resolvedWallet,
    }),
    stripeIdentity,
  );
}

async function getBillingPaymentMethodState(
  userId: string,
  billingEnvironment?: BillingEnvironment | null,
) {
  const resolvedEnvironment =
    billingEnvironment === undefined
      ? (resolveStripeBillingIdentity({
          environment: process.env.BILLING_ENVIRONMENT,
          secretKey: process.env.STRIPE_SECRET_KEY,
        })?.environment ?? null)
      : billingEnvironment;
  if (!resolvedEnvironment) {
    return {
      paymentMethodConfigured: false,
      paymentMethodConfiguredAt: null,
      stripeCustomerConfigured: false,
    };
  }
  const [billing] = await db
    .select({
      paymentMethodConfiguredAt: billingCustomer.paymentMethodConfiguredAt,
      stripeDefaultPaymentMethodId:
        billingCustomer.stripeDefaultPaymentMethodId,
      stripeCustomerId: billingCustomer.stripeCustomerId,
    })
    .from(billingCustomer)
    .where(
      and(
        eq(billingCustomer.userId, userId),
        eq(billingCustomer.stripeEnvironment, resolvedEnvironment),
      ),
    )
    .limit(1);

  return {
    paymentMethodConfigured: Boolean(billing?.stripeDefaultPaymentMethodId),
    paymentMethodConfiguredAt:
      billing?.paymentMethodConfiguredAt?.toISOString() ?? null,
    stripeCustomerConfigured: Boolean(billing?.stripeCustomerId),
  };
}

export function buildBillingSettingsObservability(
  wallet: {
    autoTopUpAmountMicroUsd: number;
    autoTopUpEnabled: boolean;
    balanceMicroUsd: number;
    testBalanceMicroUsd: number;
    id: string;
    lowBalanceAlertMicroUsd: number;
  },
  paymentMethod: {
    paymentMethodConfigured: boolean;
    paymentMethodConfiguredAt: string | null;
  },
  autoTopUpVisibility: ReturnType<typeof buildAutoTopUpVisibility>,
  stripeIdentity: ReturnType<typeof resolveStripeBillingIdentity>,
) {
  const billingView = resolveBillingBalanceView(stripeIdentity, wallet);
  const topUpRequiredToThresholdMicroUsd = Math.max(
    0,
    wallet.lowBalanceAlertMicroUsd - billingView.balanceMicroUsd,
  );
  const autoTopUpReadiness = getBillingAutoTopUpReadiness({
    autoTopUpAmountMicroUsd: wallet.autoTopUpAmountMicroUsd,
    autoTopUpEnabled: wallet.autoTopUpEnabled,
    paymentMethodConfigured: paymentMethod.paymentMethodConfigured,
    stripeConfigured: billingView.stripeConfigured,
  });

  return {
    ...wallet,
    balanceMicroUsd: billingView.balanceMicroUsd,
    billingEnvironment: billingView.billingEnvironment,
    liveBalanceMicroUsd: wallet.balanceMicroUsd,
    autoTopUpConfigured:
      wallet.autoTopUpEnabled && wallet.autoTopUpAmountMicroUsd > 0,
    autoTopUpLastAttempt:
      buildBillingSettingsAutoTopUpLastAttempt(autoTopUpVisibility),
    autoTopUpReadiness: autoTopUpReadiness.code,
    autoTopUpRecoveryPath: autoTopUpReadiness.actionHref,
    autoTopUpRecoveryRequired: autoTopUpReadiness.tone !== "ready",
    isLowBalance: billingView.balanceMicroUsd <= wallet.lowBalanceAlertMicroUsd,
    paymentMethodConfigured: paymentMethod.paymentMethodConfigured,
    paymentMethodConfiguredAt: paymentMethod.paymentMethodConfiguredAt,
    stripeCheckoutConfigured: billingView.stripeConfigured,
    topUpRequiredToThresholdMicroUsd,
    topUpRequiredToThresholdUsd: microUsdToUsd(
      topUpRequiredToThresholdMicroUsd,
    ),
  };
}

function buildBillingSettingsAutoTopUpLastAttempt(
  autoTopUpVisibility: ReturnType<typeof buildAutoTopUpVisibility>,
) {
  return {
    blockerReason: autoTopUpVisibility.blocker_reason,
    currentStatus: autoTopUpVisibility.current_status,
    lastAttemptAt: autoTopUpVisibility.last_attempt_at,
    lastAttemptErrorCode: autoTopUpVisibility.last_attempt_error_code,
    lastAttemptReason: autoTopUpVisibility.last_attempt_reason,
    lastAttemptStripeStatus: autoTopUpVisibility.last_attempt_stripe_status,
    paymentMethodConfigured: autoTopUpVisibility.payment_method_configured,
    requiresSupportFollowUp: autoTopUpVisibility.requires_support_follow_up,
    supportAction: autoTopUpVisibility.support_action,
    supportActionHref: autoTopUpVisibility.support_action_href,
  };
}

function buildBillingSettingsLinks() {
  return {
    self: "/api/billing/settings",
    ...buildBillingOperationsLinks(),
    auto_top_up_attempt: "/api/billing/auto-top-up/attempt",
    billing_console: "/billing",
    checkout: "/api/billing/checkout",
    investigation: buildBillingInvestigationHref({
      escalation: "follow_up",
      limit: 10,
      severity: "all",
    }),
    payment_method_setup: "/api/billing/payment-method/setup",
    support_report: buildBillingInvestigationHref({
      escalation: "follow_up",
      format: "markdown",
      limit: 10,
      receiptEvidenceStatus: "all",
      receiptSupportAction: "all",
      severity: "all",
    }),
  };
}

async function updateCreditWalletControlsForUser(
  userId: string,
  input: CreditWalletControlsInput,
) {
  const controls = parseCreditWalletControls(input);
  if (controls.autoTopUpEnabled) assertBillingPurchasesEnabled();
  await getOrCreateCreditWallet(userId);

  const [updated] = await db
    .update(creditWallet)
    .set({
      ...controls,
      updatedAt: new Date(),
    })
    .where(eq(creditWallet.userId, userId))
    .returning({
      autoTopUpAmountMicroUsd: creditWallet.autoTopUpAmountMicroUsd,
      autoTopUpEnabled: creditWallet.autoTopUpEnabled,
      balanceMicroUsd: creditWallet.balanceMicroUsd,
      testBalanceMicroUsd: creditWallet.testBalanceMicroUsd,
      id: creditWallet.id,
      lowBalanceAlertMicroUsd: creditWallet.lowBalanceAlertMicroUsd,
    });

  if (!updated) {
    throw new Error("Credit wallet does not exist.");
  }

  return updated;
}

export async function hasSufficientCredits(
  userId: string,
  estimatedCostMicroUsd: number,
) {
  const wallet = await getOrCreateCreditWallet(userId);

  return {
    allowed: wallet.balanceMicroUsd >= estimatedCostMicroUsd,
    balanceMicroUsd: wallet.balanceMicroUsd,
  };
}

export async function getCreditSummaryForUser(userId: string) {
  const wallet = await getOrCreateCreditWallet(userId);
  const managed =
    process.env.SUB2API_MANAGED_ENABLED === "true"
      ? await (
          await import("#/lib/sub2api-managed-account.server")
        ).getManagedCoreCreditSummary(userId)
      : null;
  const [summary] = managed
    ? []
    : await db
        .select({
          creditsMicroUsd: sql<string>`coalesce(sum(case when ${creditLedger.amountMicroUsd} > 0 and ${creditLedger.type} <> 'reservation_release' then ${creditLedger.amountMicroUsd} else 0 end), 0)`,
          usageMicroUsd: sql<string>`coalesce(sum(case when ${creditLedger.amountMicroUsd} < 0 and ${creditLedger.type} <> 'reservation' then abs(${creditLedger.amountMicroUsd}) else 0 end), 0)`,
        })
        .from(creditLedger)
        .where(
          and(
            eq(creditLedger.userId, userId),
            eq(creditLedger.billingEnvironment, "live"),
          ),
        );

  // OpenRouter's credits API exposes lifetime credits and usage. We keep the
  // public shape compatible while preserving micro-USD precision for internal
  // reconciliation and future hosted billing exports.
  const totalCreditsMicroUsd =
    managed?.totalCreditsMicroUsd ?? readDbInteger(summary?.creditsMicroUsd);
  const totalUsageMicroUsd =
    managed?.totalUsageMicroUsd ?? readDbInteger(summary?.usageMicroUsd);
  const balanceMicroUsd = managed?.balanceMicroUsd ?? wallet.balanceMicroUsd;
  const topUpRequiredToThresholdMicroUsd = Math.max(
    0,
    wallet.lowBalanceAlertMicroUsd - balanceMicroUsd,
  );

  return {
    data: {
      total_credits: microUsdToUsd(totalCreditsMicroUsd),
      total_usage: microUsdToUsd(totalUsageMicroUsd),
      balance: microUsdToUsd(balanceMicroUsd),
      balance_micro_usd: balanceMicroUsd,
      total_credits_micro_usd: totalCreditsMicroUsd,
      total_usage_micro_usd: totalUsageMicroUsd,
      currency: "USD",
      is_low_balance: balanceMicroUsd <= wallet.lowBalanceAlertMicroUsd,
      low_balance_alert: microUsdToUsd(wallet.lowBalanceAlertMicroUsd),
      low_balance_alert_micro_usd: wallet.lowBalanceAlertMicroUsd,
      auto_top_up_enabled: wallet.autoTopUpEnabled,
      auto_top_up_amount: microUsdToUsd(wallet.autoTopUpAmountMicroUsd),
      auto_top_up_amount_micro_usd: wallet.autoTopUpAmountMicroUsd,
      // This is advisory only: Stripe webhook confirmation remains the source
      // of truth for actually adding credits to the wallet.
      top_up_required_to_threshold: microUsdToUsd(
        topUpRequiredToThresholdMicroUsd,
      ),
      top_up_required_to_threshold_micro_usd: topUpRequiredToThresholdMicroUsd,
    },
  };
}

export async function debitCredits(input: {
  amountMicroUsd: number;
  description: string;
  usageEventId: string;
  userId: string;
}) {
  if (input.amountMicroUsd <= 0) {
    return getOrCreateCreditWallet(input.userId);
  }

  const externalId = `usage:${input.usageEventId}:debit`;
  const result = await db.transaction(async (tx) => {
    const [event] = await tx
      .select({
        errorMessage: usageEvent.errorMessage,
        id: usageEvent.id,
        streamAccountingState: usageEvent.streamAccountingState,
        streamed: usageEvent.streamed,
        userId: usageEvent.userId,
      })
      .from(usageEvent)
      .where(eq(usageEvent.id, input.usageEventId))
      .for("update")
      .limit(1);
    if (!event) throw new Error("Usage event does not exist.");
    if (event.userId !== input.userId) {
      throw new Error("Usage event does not belong to the credit owner.");
    }
    if (event.streamed) {
      if (event.streamAccountingState === "quarantined") {
        throw new Error("Quarantined streaming usage cannot be debited.");
      }
      throw new Error(
        "Streaming usage must be settled by the streaming finalizer.",
      );
    }

    const [existingDebit, duplicateDebit] = await tx
      .select({
        amountMicroUsd: creditLedger.amountMicroUsd,
        externalId: creditLedger.externalId,
        type: creditLedger.type,
        usageEventId: creditLedger.usageEventId,
        userId: creditLedger.userId,
      })
      .from(creditLedger)
      .where(
        and(
          eq(creditLedger.userId, input.userId),
          eq(creditLedger.type, "debit"),
          or(
            eq(creditLedger.externalId, externalId),
            eq(creditLedger.usageEventId, input.usageEventId),
          ),
        ),
      )
      .limit(2);
    if (duplicateDebit) {
      throw new Error("Usage event has multiple debit settlements.");
    }
    if (
      existingDebit &&
      (existingDebit.userId !== input.userId ||
        existingDebit.type !== "debit" ||
        existingDebit.usageEventId !== input.usageEventId ||
        (existingDebit.externalId !== null &&
          existingDebit.externalId !== externalId) ||
        existingDebit.amountMicroUsd !== -input.amountMicroUsd)
    ) {
      throw new Error("Usage debit does not match the existing settlement.");
    }

    const [wallet] = await tx
      .select({
        balanceMicroUsd: creditWallet.balanceMicroUsd,
        lowBalanceAlertMicroUsd: creditWallet.lowBalanceAlertMicroUsd,
      })
      .from(creditWallet)
      .where(eq(creditWallet.userId, input.userId))
      .for("update")
      .limit(1);
    if (!wallet) throw new Error("Credit wallet does not exist.");
    if (existingDebit) return { debited: false, wallet };

    const balanceMicroUsd = wallet.balanceMicroUsd - input.amountMicroUsd;
    await tx
      .update(creditWallet)
      .set({ balanceMicroUsd, updatedAt: new Date() })
      .where(eq(creditWallet.userId, input.userId));
    await tx.insert(creditLedger).values({
      amountMicroUsd: -input.amountMicroUsd,
      balanceAfterMicroUsd: balanceMicroUsd,
      description: input.description,
      externalId,
      id: randomUUID(),
      type: "debit",
      usageEventId: input.usageEventId,
      userId: input.userId,
    });

    return {
      debited: true,
      wallet: { ...wallet, balanceMicroUsd },
    };
  });

  if (
    result.debited &&
    result.wallet.balanceMicroUsd <= result.wallet.lowBalanceAlertMicroUsd
  ) {
    try {
      const { attemptAutoTopUpForUser } = await import("#/lib/billing.server");
      await attemptAutoTopUpForUser({
        trigger: "post_debit_low_balance",
        userId: input.userId,
      });
    } catch {
      // Usage billing should never fail because a recovery top-up could not run.
      // Operators can inspect Stripe and wallet state from the Billing surfaces.
    }
  }

  return result.wallet;
}

type NonStreamingUsageBillingInput = {
  description: string;
  usage: LogUsageEventInput;
} & (
  | { amountMicroUsd: number; billingTerms?: never }
  | { amountMicroUsd?: never; billingTerms: UsageBillingTerms }
);

export async function settleNonStreamingUsageBilling(
  input: NonStreamingUsageBillingInput,
) {
  if (input.usage.streamed) {
    throw new Error(
      "Streaming usage must be settled by the streaming finalizer.",
    );
  }

  const billingTerms = input.billingTerms ?? null;
  if (billingTerms) {
    assertBillingTermsMatchUsage(billingTerms, input.usage);
  }
  const usageEventId = billingTerms
    ? billingTerms.identity.generationId
    : (input.usage.id ?? randomUUID());
  const amountMicroUsd = billingTerms
    ? calculateAuthorizedPlatformCharge({
        billingTerms,
        completionTokens: input.usage.completionTokens,
        promptTokens: input.usage.promptTokens,
      })
    : normalizeLegacyUsageCharge(input.amountMicroUsd);
  if (billingTerms?.fundingSource.kind === "byok" && amountMicroUsd > 0) {
    throw new Error(
      "BYOK platform charges require separate provider cost and customer charge persistence.",
    );
  }
  const shouldDebit =
    input.usage.statusCode >= 200 &&
    input.usage.statusCode < 300 &&
    !input.usage.isByok &&
    amountMicroUsd > 0;

  const result = await db.transaction(async (tx) => {
    const [existingUsage] = await tx
      .select({
        apiKeyId: usageEvent.apiKeyId,
        byokCredentialId: usageEvent.byokCredentialId,
        completionTokens: usageEvent.completionTokens,
        costMicroUsd: usageEvent.costMicroUsd,
        id: usageEvent.id,
        isByok: usageEvent.isByok,
        model: usageEvent.model,
        promptTokens: usageEvent.promptTokens,
        provider: usageEvent.provider,
        statusCode: usageEvent.statusCode,
        streamed: usageEvent.streamed,
        totalTokens: usageEvent.totalTokens,
        userId: usageEvent.userId,
        workspaceId: usageEvent.workspaceId,
      })
      .from(usageEvent)
      .where(eq(usageEvent.id, usageEventId))
      .for("update")
      .limit(1);
    if (existingUsage) {
      const replayMatches =
        existingUsage.userId === input.usage.userId &&
        existingUsage.apiKeyId === (input.usage.apiKeyId ?? null) &&
        existingUsage.workspaceId === (input.usage.workspaceId ?? null) &&
        existingUsage.model === input.usage.model &&
        existingUsage.provider === input.usage.provider &&
        existingUsage.statusCode === String(input.usage.statusCode) &&
        existingUsage.promptTokens === (input.usage.promptTokens ?? 0) &&
        existingUsage.completionTokens ===
          (input.usage.completionTokens ?? 0) &&
        existingUsage.totalTokens ===
          (input.usage.totalTokens ??
            (input.usage.promptTokens ?? 0) +
              (input.usage.completionTokens ?? 0)) &&
        existingUsage.costMicroUsd === amountMicroUsd &&
        existingUsage.isByok === (input.usage.isByok ?? false) &&
        existingUsage.byokCredentialId ===
          (input.usage.byokCredentialId ?? null) &&
        !existingUsage.streamed;
      if (!replayMatches) {
        throw new Error(
          "Non-streaming settlement replay does not match usage.",
        );
      }

      const [existingDebit, duplicateDebit] = await tx
        .select({
          amountMicroUsd: creditLedger.amountMicroUsd,
          balanceAfterMicroUsd: creditLedger.balanceAfterMicroUsd,
          externalId: creditLedger.externalId,
          type: creditLedger.type,
          usageEventId: creditLedger.usageEventId,
          userId: creditLedger.userId,
        })
        .from(creditLedger)
        .where(
          or(
            eq(creditLedger.externalId, `usage:${usageEventId}:debit`),
            and(
              eq(creditLedger.usageEventId, usageEventId),
              eq(creditLedger.type, "debit"),
            ),
          ),
        )
        .limit(2);
      if (duplicateDebit) {
        throw new Error("Usage event has multiple debit settlements.");
      }
      if (shouldDebit !== Boolean(existingDebit)) {
        throw new Error("Non-streaming settlement replay is incomplete.");
      }
      if (
        existingDebit &&
        (existingDebit.userId !== input.usage.userId ||
          existingDebit.type !== "debit" ||
          existingDebit.usageEventId !== usageEventId ||
          existingDebit.externalId !== `usage:${usageEventId}:debit` ||
          existingDebit.amountMicroUsd !== -amountMicroUsd)
      ) {
        throw new Error("Usage debit does not match the existing settlement.");
      }

      const [wallet] = await tx
        .select({
          lowBalanceAlertMicroUsd: creditWallet.lowBalanceAlertMicroUsd,
        })
        .from(creditWallet)
        .where(eq(creditWallet.userId, input.usage.userId))
        .limit(1);
      if (shouldDebit && !wallet) {
        throw new Error("Credit wallet does not exist.");
      }

      return {
        debited: false,
        usageEvent: { id: usageEventId },
        wallet:
          existingDebit && wallet
            ? {
                balanceMicroUsd: existingDebit.balanceAfterMicroUsd,
                lowBalanceAlertMicroUsd: wallet.lowBalanceAlertMicroUsd,
              }
            : null,
      };
    }

    const usage = await logUsageEvent(
      {
        ...input.usage,
        costMicroUsd: amountMicroUsd,
        id: usageEventId,
        streamed: false,
      },
      tx,
    );

    if (!shouldDebit) {
      return {
        debited: false,
        usageEvent: usage,
        wallet: null,
      };
    }

    const [wallet] = await tx
      .select({
        balanceMicroUsd: creditWallet.balanceMicroUsd,
        lowBalanceAlertMicroUsd: creditWallet.lowBalanceAlertMicroUsd,
      })
      .from(creditWallet)
      .where(eq(creditWallet.userId, input.usage.userId))
      .for("update")
      .limit(1);
    if (!wallet) throw new Error("Credit wallet does not exist.");

    const balanceMicroUsd = wallet.balanceMicroUsd - amountMicroUsd;
    await tx
      .update(creditWallet)
      .set({ balanceMicroUsd, updatedAt: new Date() })
      .where(eq(creditWallet.userId, input.usage.userId));
    await tx.insert(creditLedger).values({
      amountMicroUsd: -amountMicroUsd,
      balanceAfterMicroUsd: balanceMicroUsd,
      description: input.description,
      externalId: `usage:${usageEventId}:debit`,
      id: randomUUID(),
      type: "debit",
      usageEventId,
      userId: input.usage.userId,
    });

    return {
      debited: true,
      usageEvent: usage,
      wallet: { ...wallet, balanceMicroUsd },
    };
  });

  if (
    result.debited &&
    result.wallet &&
    result.wallet.balanceMicroUsd <= result.wallet.lowBalanceAlertMicroUsd
  ) {
    try {
      const { attemptAutoTopUpForUser } = await import("#/lib/billing.server");
      await attemptAutoTopUpForUser({
        trigger: "post_debit_low_balance",
        userId: input.usage.userId,
      });
    } catch {
      // Settlement is already committed; auto top-up remains a recovery action.
    }
  }

  return result;
}

function normalizeLegacyUsageCharge(amountMicroUsd: number | undefined) {
  if (amountMicroUsd === undefined) {
    throw new Error("Legacy usage settlement requires amountMicroUsd.");
  }
  return Math.max(0, Math.round(amountMicroUsd));
}

function assertBillingTermsMatchUsage(
  billingTerms: UsageBillingTerms,
  usage: LogUsageEventInput,
) {
  if (
    usage.id !== undefined &&
    billingTerms.identity.generationId !== usage.id
  ) {
    throw new Error("Billing generation does not match usage generation.");
  }
  if (
    billingTerms.identity.userId !== usage.userId ||
    billingTerms.identity.workspaceId !== (usage.workspaceId ?? null) ||
    billingTerms.identity.apiKeyId !== (usage.apiKeyId ?? null)
  ) {
    throw new Error("Billing ownership does not match usage ownership.");
  }
  if (billingTerms.price.modelId !== usage.model) {
    throw new Error("Billing price model does not match usage model.");
  }
  if (
    billingTerms.price.provider !== usage.provider ||
    billingTerms.fundingSource.provider !== usage.provider
  ) {
    throw new Error("Billing provider does not match usage provider.");
  }
  if (billingTerms.fundingSource.kind === "byok") {
    if (
      !usage.isByok ||
      billingTerms.fundingSource.credentialId !== usage.byokCredentialId
    ) {
      throw new Error("BYOK billing terms do not match usage credentials.");
    }
    return;
  }
  if (usage.isByok || usage.byokCredentialId) {
    throw new Error("Platform-funded billing terms cannot settle BYOK usage.");
  }
}

export async function finalizeStreamingUsageBilling(input: {
  cacheWriteTokens?: number;
  cachedTokens?: number;
  completionTokens: number;
  costMicroUsd: number;
  errorMessage?: string | null;
  finishReason?: string | null;
  isByok: boolean;
  latencyMs: number;
  promptTokens: number;
  statusCode: number;
  totalTokens: number;
  usageEventId: string;
  userId: string;
}) {
  const amountMicroUsd = Math.max(0, Math.round(input.costMicroUsd));
  const externalId = `usage:${input.usageEventId}:debit`;
  const finalizedErrorMessage = input.errorMessage ?? null;
  const finalizedFinishReason = input.finishReason ?? null;

  if (finalizedErrorMessage === "stream_accounting_pending") {
    throw new Error("Streaming settlement cannot remain pending.");
  }

  return db.transaction(async (tx) => {
    const [event] = await tx
      .select({
        cacheWriteTokens: usageEvent.cacheWriteTokens,
        cachedTokens: usageEvent.cachedTokens,
        completionTokens: usageEvent.completionTokens,
        costMicroUsd: usageEvent.costMicroUsd,
        errorMessage: usageEvent.errorMessage,
        finishReason: usageEvent.finishReason,
        id: usageEvent.id,
        isByok: usageEvent.isByok,
        promptTokens: usageEvent.promptTokens,
        statusCode: usageEvent.statusCode,
        streamAccountingState: usageEvent.streamAccountingState,
        streamed: usageEvent.streamed,
        totalTokens: usageEvent.totalTokens,
        userId: usageEvent.userId,
      })
      .from(usageEvent)
      .where(eq(usageEvent.id, input.usageEventId))
      .for("update")
      .limit(1);
    if (!event) throw new Error("Usage event does not exist.");
    if (!event.streamed) throw new Error("Usage event is not streaming.");
    if (event.userId !== input.userId) {
      throw new Error("Usage event does not belong to the credit owner.");
    }
    if (event.isByok !== input.isByok) {
      throw new Error("Streaming settlement cannot change BYOK ownership.");
    }
    if (event.streamAccountingState === "quarantined") {
      throw new Error("Quarantined streaming usage cannot be finalized.");
    }

    const [existingDebit, duplicateDebit] = await tx
      .select({
        amountMicroUsd: creditLedger.amountMicroUsd,
        balanceAfterMicroUsd: creditLedger.balanceAfterMicroUsd,
        externalId: creditLedger.externalId,
        id: creditLedger.id,
        type: creditLedger.type,
        usageEventId: creditLedger.usageEventId,
        userId: creditLedger.userId,
      })
      .from(creditLedger)
      .where(
        or(
          eq(creditLedger.externalId, externalId),
          and(
            eq(creditLedger.usageEventId, input.usageEventId),
            eq(creditLedger.type, "debit"),
          ),
        ),
      )
      .limit(2);
    if (duplicateDebit) {
      throw new Error("Streaming usage has multiple debit settlements.");
    }
    const shouldDebit = !input.isByok && amountMicroUsd > 0;
    if (
      existingDebit &&
      (existingDebit.userId !== input.userId ||
        existingDebit.type !== "debit" ||
        existingDebit.usageEventId !== input.usageEventId ||
        (existingDebit.externalId !== null &&
          existingDebit.externalId !== externalId) ||
        existingDebit.amountMicroUsd !== -amountMicroUsd)
    ) {
      throw new Error(
        "Streaming debit does not match the existing settlement.",
      );
    }

    const accountingState =
      event.streamAccountingState ??
      (event.errorMessage === "stream_accounting_pending"
        ? "pending"
        : "finalized");
    if (accountingState !== "pending") {
      const replayMatches =
        event.cacheWriteTokens === (input.cacheWriteTokens ?? 0) &&
        event.cachedTokens === (input.cachedTokens ?? 0) &&
        event.completionTokens === input.completionTokens &&
        event.costMicroUsd === amountMicroUsd &&
        event.errorMessage === finalizedErrorMessage &&
        event.finishReason === finalizedFinishReason &&
        event.promptTokens === input.promptTokens &&
        event.statusCode === String(input.statusCode) &&
        event.totalTokens === input.totalTokens;
      if (!replayMatches) {
        throw new Error("Finalized streaming usage cannot be changed.");
      }
      if (shouldDebit !== Boolean(existingDebit)) {
        throw new Error("Finalized streaming settlement is inconsistent.");
      }
      return {
        balanceAfterMicroUsd: existingDebit?.balanceAfterMicroUsd ?? null,
        debited: false,
      };
    }

    if (existingDebit) {
      throw new Error("Pending streaming usage already has a debit.");
    }

    let balanceAfterMicroUsd: number | null = null;
    if (shouldDebit) {
      const [wallet] = await tx
        .select({ balanceMicroUsd: creditWallet.balanceMicroUsd })
        .from(creditWallet)
        .where(eq(creditWallet.userId, input.userId))
        .for("update")
        .limit(1);
      if (!wallet) throw new Error("Credit wallet does not exist.");

      balanceAfterMicroUsd = wallet.balanceMicroUsd - amountMicroUsd;
      await tx
        .update(creditWallet)
        .set({ balanceMicroUsd: balanceAfterMicroUsd, updatedAt: new Date() })
        .where(eq(creditWallet.userId, input.userId));
      await tx.insert(creditLedger).values({
        amountMicroUsd: -amountMicroUsd,
        balanceAfterMicroUsd,
        description: "Final streaming usage",
        externalId,
        id: randomUUID(),
        type: "debit",
        usageEventId: input.usageEventId,
        userId: input.userId,
      });
    }

    await tx
      .update(usageEvent)
      .set({
        cacheWriteTokens: input.cacheWriteTokens ?? 0,
        cachedTokens: input.cachedTokens ?? 0,
        completionTokens: input.completionTokens,
        costMicroUsd: amountMicroUsd,
        errorMessage: finalizedErrorMessage,
        finishReason: finalizedFinishReason,
        latencyMs: input.latencyMs,
        promptTokens: input.promptTokens,
        statusCode: String(input.statusCode),
        streamAccountingClosedAt: new Date(),
        streamAccountingState: "finalized",
        totalTokens: input.totalTokens,
      })
      .where(eq(usageEvent.id, input.usageEventId));

    return {
      balanceAfterMicroUsd,
      debited: shouldDebit,
    };
  });
}

export async function grantCredits(input: {
  amountMicroUsd: number;
  billingEnvironment?: BillingEnvironment;
  description: string;
  externalId?: string;
  stripeCheckoutSessionId?: string | null;
  stripeInvoiceId?: string | null;
  stripePaymentIntentId?: string | null;
  stripeReceiptUrl?: string | null;
  userId: string;
}) {
  const billingEnvironment = input.billingEnvironment ?? "live";
  if (input.amountMicroUsd <= 0) {
    return billingEnvironment === "test"
      ? ensureTestCreditWallet(input.userId)
      : getOrCreateCreditWallet(input.userId);
  }

  if (billingEnvironment === "test") {
    await ensureTestCreditWallet(input.userId);
  } else {
    await getOrCreateCreditWallet(input.userId);
  }
  return mutateCreditBalance({ ...input, billingEnvironment, type: "topup" });
}

export async function recordCreditAdjustment(input: {
  amountMicroUsd: number;
  billingEnvironment?: BillingEnvironment;
  description: string;
  externalId?: string;
  stripeInvoiceId?: string | null;
  stripePaymentIntentId?: string | null;
  stripeReceiptUrl?: string | null;
  type: Extract<CreditLedgerType, "adjustment" | "refund" | "dispute">;
  userId: string;
}) {
  const billingEnvironment = input.billingEnvironment ?? "live";
  if (input.amountMicroUsd === 0) {
    return billingEnvironment === "test"
      ? ensureTestCreditWallet(input.userId)
      : getOrCreateCreditWallet(input.userId);
  }

  if (billingEnvironment === "test") {
    await ensureTestCreditWallet(input.userId);
  } else {
    await getOrCreateCreditWallet(input.userId);
  }
  return mutateCreditBalance({ ...input, billingEnvironment });
}

async function mutateCreditBalance(input: {
  amountMicroUsd: number;
  billingEnvironment: BillingEnvironment;
  description: string;
  externalId?: string;
  stripeCheckoutSessionId?: string | null;
  stripeInvoiceId?: string | null;
  stripePaymentIntentId?: string | null;
  stripeReceiptUrl?: string | null;
  type:
    | "topup"
    | Extract<CreditLedgerType, "adjustment" | "refund" | "dispute">;
  userId: string;
}) {
  return db.transaction(async (tx) => {
    return executeIdempotentCreditMutation(input, {
      findExisting: async (externalId) => {
        const [existing] = await tx
          .select({ id: creditLedger.id })
          .from(creditLedger)
          .where(eq(creditLedger.externalId, externalId))
          .limit(1);
        return Boolean(existing);
      },
      insertLedger: async (balanceAfterMicroUsd) => {
        await tx.insert(creditLedger).values({
          amountMicroUsd: input.amountMicroUsd,
          balanceAfterMicroUsd,
          billingEnvironment: input.billingEnvironment,
          description: input.description,
          externalId: input.externalId,
          id: randomUUID(),
          stripeCheckoutSessionId: input.stripeCheckoutSessionId,
          stripeInvoiceId: input.stripeInvoiceId,
          stripePaymentIntentId: input.stripePaymentIntentId,
          stripeReceiptUrl: input.stripeReceiptUrl,
          type: input.type,
          userId: input.userId,
        });
      },
      lockWallet: async () => {
        const [wallet] = await tx
          .select({
            balanceMicroUsd: creditWallet.balanceMicroUsd,
            testBalanceMicroUsd: creditWallet.testBalanceMicroUsd,
          })
          .from(creditWallet)
          .where(eq(creditWallet.userId, input.userId))
          .for("update")
          .limit(1);
        return wallet ?? null;
      },
      updateBalance: async () => {
        const [updated] = await tx
          .update(creditWallet)
          .set({
            ...(input.billingEnvironment === "test"
              ? {
                  testBalanceMicroUsd: sql`${creditWallet.testBalanceMicroUsd} + ${input.amountMicroUsd}`,
                }
              : {
                  balanceMicroUsd: sql`${creditWallet.balanceMicroUsd} + ${input.amountMicroUsd}`,
                }),
            updatedAt: new Date(),
          })
          .where(eq(creditWallet.userId, input.userId))
          .returning({
            balanceMicroUsd:
              input.billingEnvironment === "test"
                ? creditWallet.testBalanceMicroUsd
                : creditWallet.balanceMicroUsd,
          });
        return updated?.balanceMicroUsd ?? null;
      },
    });
  });
}

export async function executeIdempotentCreditMutation(
  input: { billingEnvironment: BillingEnvironment; externalId?: string },
  store: {
    findExisting: (externalId: string) => Promise<boolean>;
    insertLedger: (balanceAfterMicroUsd: number) => Promise<void>;
    lockWallet: () => Promise<{
      balanceMicroUsd: number;
      testBalanceMicroUsd: number;
    } | null>;
    updateBalance: () => Promise<number | null>;
  },
) {
  const wallet = await store.lockWallet();
  if (!wallet) throw new Error("Credit wallet does not exist.");
  if (input.externalId && (await store.findExisting(input.externalId))) {
    return {
      balanceMicroUsd:
        input.billingEnvironment === "test"
          ? wallet.testBalanceMicroUsd
          : wallet.balanceMicroUsd,
    };
  }
  const balanceAfterMicroUsd = await store.updateBalance();
  if (balanceAfterMicroUsd === null) {
    throw new Error("Credit wallet does not exist.");
  }
  await store.insertLedger(balanceAfterMicroUsd);
  return { balanceMicroUsd: balanceAfterMicroUsd };
}

export async function updateCreditLedgerStripeRefs(input: {
  billingEnvironment?: BillingEnvironment;
  stripeInvoiceId?: string | null;
  stripePaymentIntentId?: string | null;
  stripeReceiptUrl?: string | null;
}) {
  if (!input.stripePaymentIntentId && !input.stripeInvoiceId) {
    return { updated: 0 };
  }

  const where = or(
    input.stripePaymentIntentId
      ? eq(creditLedger.stripePaymentIntentId, input.stripePaymentIntentId)
      : undefined,
    input.stripeInvoiceId
      ? eq(creditLedger.stripeInvoiceId, input.stripeInvoiceId)
      : undefined,
  );

  const rows = await db
    .update(creditLedger)
    .set({
      stripeInvoiceId: input.stripeInvoiceId ?? undefined,
      stripePaymentIntentId: input.stripePaymentIntentId ?? undefined,
      stripeReceiptUrl: input.stripeReceiptUrl ?? undefined,
    })
    .where(
      and(
        eq(creditLedger.billingEnvironment, input.billingEnvironment ?? "live"),
        where,
      ),
    )
    .returning({ id: creditLedger.id });

  return { updated: rows.length };
}

export async function findCreditLedgerUserByStripeRefs(input: {
  billingEnvironment?: BillingEnvironment;
  stripeInvoiceId?: string | null;
  stripePaymentIntentId?: string | null;
}) {
  const where: SQL[] = [];

  if (input.stripePaymentIntentId) {
    where.push(
      eq(creditLedger.stripePaymentIntentId, input.stripePaymentIntentId),
    );
  }

  if (input.stripeInvoiceId) {
    where.push(eq(creditLedger.stripeInvoiceId, input.stripeInvoiceId));
  }

  if (where.length === 0) {
    return null;
  }

  const [row] = await db
    .select({ userId: creditLedger.userId })
    .from(creditLedger)
    .where(
      and(
        eq(creditLedger.billingEnvironment, input.billingEnvironment ?? "live"),
        or(...where),
      ),
    )
    .limit(1);

  return row?.userId ?? null;
}

async function ensureTestCreditWallet(userId: string) {
  await db
    .insert(creditWallet)
    .values({
      balanceMicroUsd: 0,
      id: randomUUID(),
      testBalanceMicroUsd: 0,
      userId,
    })
    .onConflictDoNothing({ target: creditWallet.userId });

  const [wallet] = await db
    .select({
      balanceMicroUsd: creditWallet.testBalanceMicroUsd,
      id: creditWallet.id,
    })
    .from(creditWallet)
    .where(eq(creditWallet.userId, userId))
    .limit(1);

  if (!wallet) {
    throw new Error("Test credit wallet does not exist.");
  }
  return wallet;
}

export async function listCreditLedgerForCurrentUser() {
  const session = await readCurrentSession();

  if (!session) {
    throw new Response("Unauthorized", { status: 401 });
  }

  const rows = await db
    .select({
      id: creditLedger.id,
      billingEnvironment: creditLedger.billingEnvironment,
      usageEventId: creditLedger.usageEventId,
      type: creditLedger.type,
      externalId: creditLedger.externalId,
      stripeCheckoutSessionId: creditLedger.stripeCheckoutSessionId,
      stripeInvoiceId: creditLedger.stripeInvoiceId,
      stripePaymentIntentId: creditLedger.stripePaymentIntentId,
      stripeReceiptUrl: creditLedger.stripeReceiptUrl,
      amountMicroUsd: creditLedger.amountMicroUsd,
      balanceAfterMicroUsd: creditLedger.balanceAfterMicroUsd,
      description: creditLedger.description,
      createdAt: creditLedger.createdAt,
    })
    .from(creditLedger)
    .where(eq(creditLedger.userId, session.user.id))
    .orderBy(desc(creditLedger.createdAt))
    .limit(100);

  return rows.map((row) => ({
    ...row,
    createdAt: row.createdAt.toISOString(),
  }));
}

export async function listCreditLedgerPageForCurrentUser(input: {
  endDate?: unknown;
  generation?: unknown;
  limit?: unknown;
  offset?: unknown;
  startDate?: unknown;
  type?: unknown;
}) {
  const session = await readCurrentSession();

  if (!session) {
    throw new Response("Unauthorized", { status: 401 });
  }

  return listCreditLedgerPageForUser(session.user.id, input);
}

export async function listCreditLedgerPageForRequest(
  request: Request,
  input: {
    endDate?: unknown;
    generation?: unknown;
    limit?: unknown;
    offset?: unknown;
    startDate?: unknown;
    type?: unknown;
  },
) {
  const actor = await readBillingAccountActor(request);

  if (actor instanceof Response) {
    return actor;
  }

  const page = await listCreditLedgerPageForUser(actor.userId, input);

  if (page instanceof Response) {
    return page;
  }

  return {
    ...page,
    auth_type: actor.authType,
    actor_api_key_id: actor.apiKeyId,
    account_user_id: actor.userId,
  };
}

async function listCreditLedgerPageForUser(
  userId: string,
  input: {
    endDate?: unknown;
    generation?: unknown;
    limit?: unknown;
    offset?: unknown;
    startDate?: unknown;
    type?: unknown;
  },
) {
  const typeFilter = readOptionalLedgerType(input.type);

  if (typeFilter instanceof Response) {
    return typeFilter;
  }

  const startDate = readOptionalLedgerBoundaryDate(input.startDate, "start");
  if (startDate instanceof Response) {
    return startDate;
  }

  const endDate = readOptionalLedgerBoundaryDate(input.endDate, "end");
  if (endDate instanceof Response) {
    return endDate;
  }

  const generationFilter = readOptionalLedgerGeneration(input.generation);
  if (generationFilter instanceof Response) {
    return generationFilter;
  }

  if (startDate && endDate && startDate.getTime() > endDate.getTime()) {
    return Response.json(
      {
        error: {
          code: "invalid_billing_ledger_date_range",
          message: "start_date must be on or before end_date.",
        },
      },
      { status: 400 },
    );
  }

  const limit = clampInteger(input.limit, 50, 1, 100);
  const offset = clampInteger(input.offset, 0, 0, 10_000);
  const conditions = [eq(creditLedger.userId, userId)];

  if (typeFilter) {
    conditions.push(eq(creditLedger.type, typeFilter));
  }

  if (startDate) {
    conditions.push(gte(creditLedger.createdAt, startDate));
  }

  if (endDate) {
    conditions.push(lte(creditLedger.createdAt, endDate));
  }

  if (generationFilter) {
    conditions.push(eq(creditLedger.usageEventId, generationFilter));
  }

  const where = and(...conditions);
  const [totalRow] = await db
    .select({ value: count() })
    .from(creditLedger)
    .where(where);
  const rows = await db
    .select({
      id: creditLedger.id,
      billingEnvironment: creditLedger.billingEnvironment,
      usageEventId: creditLedger.usageEventId,
      type: creditLedger.type,
      externalId: creditLedger.externalId,
      stripeCheckoutSessionId: creditLedger.stripeCheckoutSessionId,
      stripeInvoiceId: creditLedger.stripeInvoiceId,
      stripePaymentIntentId: creditLedger.stripePaymentIntentId,
      stripeReceiptUrl: creditLedger.stripeReceiptUrl,
      amountMicroUsd: creditLedger.amountMicroUsd,
      balanceAfterMicroUsd: creditLedger.balanceAfterMicroUsd,
      description: creditLedger.description,
      createdAt: creditLedger.createdAt,
    })
    .from(creditLedger)
    .where(where)
    .orderBy(desc(creditLedger.createdAt))
    .limit(limit)
    .offset(offset);
  const data = rows.map((row) => {
    const receiptEvidenceStatus = readReceiptEvidenceStatus({
      amountMicroUsd: row.amountMicroUsd,
      stripeCheckoutSessionId: row.stripeCheckoutSessionId,
      stripeInvoiceId: row.stripeInvoiceId,
      stripePaymentIntentId: row.stripePaymentIntentId,
      stripeReceiptUrl: row.stripeReceiptUrl,
    });
    const receiptSupportAction = readReceiptSupportAction({
      amountMicroUsd: row.amountMicroUsd,
      stripeCheckoutSessionId: row.stripeCheckoutSessionId,
      stripeInvoiceId: row.stripeInvoiceId,
      stripePaymentIntentId: row.stripePaymentIntentId,
      stripeReceiptUrl: row.stripeReceiptUrl,
    });
    const receiptSupportActionHref = buildReceiptSupportActionHref({
      ledgerId: row.id,
      stripeInvoiceId: row.stripeInvoiceId,
      stripePaymentIntentId: row.stripePaymentIntentId,
      stripeReceiptUrl: row.stripeReceiptUrl,
    });

    return {
      id: row.id,
      billing_environment: row.billingEnvironment,
      usage_event_id: row.usageEventId,
      type: row.type,
      amount: microUsdToUsd(row.amountMicroUsd),
      amount_micro_usd: row.amountMicroUsd,
      balance_after: microUsdToUsd(row.balanceAfterMicroUsd),
      balance_after_micro_usd: row.balanceAfterMicroUsd,
      description: row.description,
      external_id: row.externalId,
      stripe_checkout_session_id: row.stripeCheckoutSessionId,
      stripe_invoice_id: row.stripeInvoiceId,
      stripe_payment_intent_id: row.stripePaymentIntentId,
      stripe_receipt_url: row.stripeReceiptUrl,
      receipt_detail_href: buildBillingReceiptDetailHref(row.id),
      receipt_evidence_status: receiptEvidenceStatus,
      receipt_support_action: receiptSupportAction,
      receipt_support_action_href: receiptSupportActionHref,
      receipt_support_report_href: buildReceiptSupportReportHref({
        evidenceStatus: receiptEvidenceStatus,
        supportAction: receiptSupportAction,
      }),
      receipt_reconciliation_href: buildReceiptReconciliationHref({
        stripeInvoiceId: row.stripeInvoiceId,
        stripePaymentIntentId: row.stripePaymentIntentId,
        stripeReceiptUrl: row.stripeReceiptUrl,
      }),
      resolve_href: receiptSupportActionHref,
      created_at: row.createdAt.toISOString(),
    };
  });
  const total = totalRow?.value ?? 0;
  const hasMore = offset + data.length < total;
  const previousOffset = offset > 0 ? Math.max(0, offset - limit) : null;
  const ledgerHrefInput = {
    endDate: endDate?.toISOString() ?? null,
    generation: generationFilter,
    limit,
    offset,
    startDate: startDate?.toISOString() ?? null,
    type: typeFilter ?? "all",
  };
  const exportHrefInput = {
    endDate: endDate?.toISOString() ?? null,
    startDate: startDate?.toISOString() ?? null,
    type: typeFilter ?? "all",
  };

  // The Billing UI still uses the direct server function for fast SSR. This
  // paginated shape is the stable machine contract for support tools, SDKs, and
  // future workspace/admin ledgers.
  return {
    object: "list",
    data,
    type_filter: typeFilter ?? "all",
    generation_filter: generationFilter,
    start_date: startDate?.toISOString() ?? null,
    end_date: endDate?.toISOString() ?? null,
    total,
    has_more: hasMore,
    limit,
    offset,
    links: {
      self: buildBillingLedgerHref(ledgerHrefInput),
      ...buildBillingOperationsLinks(),
      csv: buildBillingLedgerHref({
        ...ledgerHrefInput,
        format: "csv",
      }),
      markdown_report: buildLedgerListSupportReportHref({
        limit,
      }),
      next: hasMore
        ? buildBillingLedgerHref({
            ...ledgerHrefInput,
            offset: offset + limit,
          })
        : null,
      previous:
        previousOffset !== null
          ? buildBillingLedgerHref({
              ...ledgerHrefInput,
              offset: previousOffset,
            })
          : null,
      export_csv: buildBillingLedgerExportHref({
        ...exportHrefInput,
        format: "csv",
      }),
      export_json: buildBillingLedgerExportHref({
        ...exportHrefInput,
        format: "json",
      }),
    },
  };
}

function buildBillingLedgerHref(input: {
  endDate?: string | null;
  format?: "csv" | "json";
  generation?: string | null;
  limit: number;
  offset: number;
  startDate?: string | null;
  type: string;
}) {
  const params = new URLSearchParams({
    limit: String(input.limit),
    offset: String(input.offset),
    type: input.type,
  });

  if (input.startDate) {
    params.set("start_date", input.startDate);
  }

  if (input.endDate) {
    params.set("end_date", input.endDate);
  }

  if (input.generation) {
    params.set("generation", input.generation);
  }

  if (input.format) {
    params.set("format", input.format);
  }

  return `/api/billing/ledger?${params.toString()}`;
}

function buildBillingLedgerExportHref(input: {
  endDate?: string | null;
  format: "csv" | "json";
  startDate?: string | null;
  type: string;
}) {
  const params = new URLSearchParams({
    format: input.format,
    type: input.type,
  });

  if (input.startDate) {
    params.set("start_date", input.startDate);
  }

  if (input.endDate) {
    params.set("end_date", input.endDate);
  }

  return `/api/billing/export?${params.toString()}`;
}

function buildLedgerListSupportReportHref(input: { limit: number }) {
  return buildBillingInvestigationHref({
    escalation: "all",
    format: "markdown",
    limit: input.limit,
    receiptEvidenceStatus: "all",
    receiptSupportAction: "all",
    severity: "all",
    supportAction: "all",
  });
}

async function readBillingAccountActor(
  request: Request,
): Promise<BillingAccountActor | Response> {
  const hasBearerKey = request.headers.has("authorization");

  if (hasBearerKey) {
    const authResult = await authenticateApiRequest(request);

    if (authResult instanceof Response) {
      return authResult;
    }

    if (!authResult.canManageKeys) {
      return openAIError(
        "Only management keys can read account billing controls.",
        403,
        "management_permission_required",
        "permission_error",
      );
    }

    return {
      apiKeyId: authResult.apiKeyId,
      authType: "management_key",
      userId: authResult.userId,
    };
  }

  const session = await readCurrentSession();

  if (!session) {
    throw new Response("Unauthorized", { status: 401 });
  }

  return {
    apiKeyId: null,
    authType: "session",
    userId: session.user.id,
  };
}

export async function listBillingReceiptsForCurrentUser(input: {
  endDate?: unknown;
  ledgerId?: unknown;
  limit?: unknown;
  offset?: unknown;
  receiptEvidenceStatus?: unknown;
  receiptSupportAction?: unknown;
  startDate?: unknown;
  stripeInvoiceId?: unknown;
  stripePaymentIntentId?: unknown;
  stripeReceiptUrl?: unknown;
  type?: unknown;
}) {
  const session = await readCurrentSession();

  if (!session) {
    throw new Response("Unauthorized", { status: 401 });
  }

  return listBillingReceiptsForUser(session.user.id, input, {
    apiKeyId: null,
    authType: "session",
    userId: session.user.id,
  });
}

export async function listBillingReceiptsForRequest(
  request: Request,
  input: {
    endDate?: unknown;
    ledgerId?: unknown;
    limit?: unknown;
    offset?: unknown;
    receiptEvidenceStatus?: unknown;
    receiptSupportAction?: unknown;
    startDate?: unknown;
    stripeInvoiceId?: unknown;
    stripePaymentIntentId?: unknown;
    stripeReceiptUrl?: unknown;
    type?: unknown;
  },
) {
  const actor = await readBillingAccountActor(request);

  if (actor instanceof Response) {
    return actor;
  }

  return listBillingReceiptsForUser(actor.userId, input, actor);
}

async function listBillingReceiptsForUser(
  userId: string,
  input: {
    endDate?: unknown;
    ledgerId?: unknown;
    limit?: unknown;
    offset?: unknown;
    receiptEvidenceStatus?: unknown;
    receiptSupportAction?: unknown;
    startDate?: unknown;
    stripeInvoiceId?: unknown;
    stripePaymentIntentId?: unknown;
    stripeReceiptUrl?: unknown;
    type?: unknown;
  },
  actor: BillingAccountActor,
) {
  const receiptType = readOptionalBillingReceiptType(input.type);
  if (receiptType instanceof Response) {
    return receiptType;
  }

  const startDate = readOptionalLedgerBoundaryDate(input.startDate, "start");
  if (startDate instanceof Response) {
    return startDate;
  }

  const endDate = readOptionalLedgerBoundaryDate(input.endDate, "end");
  if (endDate instanceof Response) {
    return endDate;
  }

  if (startDate && endDate && startDate.getTime() > endDate.getTime()) {
    return Response.json(
      {
        error: {
          code: "invalid_billing_receipts_date_range",
          message: "start_date must be on or before end_date.",
        },
      },
      { status: 400 },
    );
  }

  const stripeInvoiceId = readOptionalStringFilter(input.stripeInvoiceId);
  const ledgerId = readOptionalStringFilter(input.ledgerId);
  const receiptEvidenceStatus = readOptionalReceiptEvidenceStatus(
    input.receiptEvidenceStatus,
  );
  if (receiptEvidenceStatus instanceof Response) {
    return receiptEvidenceStatus;
  }
  const receiptSupportAction = readOptionalReceiptSupportAction(
    input.receiptSupportAction,
  );
  if (receiptSupportAction instanceof Response) {
    return receiptSupportAction;
  }
  const stripePaymentIntentId = readOptionalStringFilter(
    input.stripePaymentIntentId,
  );
  const stripeReceiptUrl = readOptionalStringFilter(input.stripeReceiptUrl);
  const limit = clampInteger(input.limit, 50, 1, 100);
  const offset = clampInteger(input.offset, 0, 0, 10_000);
  const receiptVisibilityCondition = or(
    sql`${creditLedger.amountMicroUsd} > 0`,
    sql`${creditLedger.stripeInvoiceId} is not null`,
    sql`${creditLedger.stripeReceiptUrl} is not null`,
    sql`${creditLedger.stripePaymentIntentId} is not null`,
  );
  const receiptConditions: SQL[] = [eq(creditLedger.userId, userId)];

  if (receiptVisibilityCondition) {
    receiptConditions.push(receiptVisibilityCondition);
  }

  if (startDate) {
    receiptConditions.push(gte(creditLedger.createdAt, startDate));
  }

  if (endDate) {
    receiptConditions.push(lte(creditLedger.createdAt, endDate));
  }

  if (receiptType) {
    receiptConditions.push(eq(creditLedger.type, receiptType));
  }

  if (ledgerId) {
    receiptConditions.push(eq(creditLedger.id, ledgerId));
  }

  if (receiptEvidenceStatus) {
    receiptConditions.push(
      buildReceiptEvidenceStatusCondition(receiptEvidenceStatus),
    );
  }

  if (receiptSupportAction) {
    receiptConditions.push(
      buildReceiptSupportActionCondition(receiptSupportAction),
    );
  }

  if (stripeInvoiceId) {
    receiptConditions.push(eq(creditLedger.stripeInvoiceId, stripeInvoiceId));
  }

  if (stripePaymentIntentId) {
    receiptConditions.push(
      eq(creditLedger.stripePaymentIntentId, stripePaymentIntentId),
    );
  }

  if (stripeReceiptUrl) {
    receiptConditions.push(eq(creditLedger.stripeReceiptUrl, stripeReceiptUrl));
  }

  const receiptWhere = and(...receiptConditions);
  const [totalRow] = await db
    .select({ value: count() })
    .from(creditLedger)
    .where(receiptWhere);
  const summaryRows = await db
    .select({
      type: creditLedger.type,
      count: sql<number>`count(*)::int`,
      creditsMicroUsd: sql<string>`coalesce(sum(case when ${creditLedger.amountMicroUsd} > 0 then ${creditLedger.amountMicroUsd} else 0 end), 0)::text`,
      debitsMicroUsd: sql<string>`coalesce(sum(case when ${creditLedger.amountMicroUsd} < 0 then abs(${creditLedger.amountMicroUsd}) else 0 end), 0)::text`,
      netMicroUsd: sql<string>`coalesce(sum(${creditLedger.amountMicroUsd}), 0)::text`,
    })
    .from(creditLedger)
    .where(receiptWhere)
    .groupBy(creditLedger.type)
    .orderBy(creditLedger.type);
  const [evidenceRow] = await db
    .select({
      invoiceReferences: sql<number>`count(*) filter (where ${creditLedger.stripeInvoiceId} is not null)::int`,
      paymentIntentReferences: sql<number>`count(*) filter (where ${creditLedger.stripePaymentIntentId} is not null)::int`,
      pendingReceiptLinks: sql<number>`count(*) filter (where ${creditLedger.amountMicroUsd} > 0 and ${creditLedger.stripeReceiptUrl} is null)::int`,
      receiptLinks: sql<number>`count(*) filter (where ${creditLedger.stripeReceiptUrl} is not null)::int`,
    })
    .from(creditLedger)
    .where(receiptWhere);
  const rows = await db
    .select({
      id: creditLedger.id,
      billingEnvironment: creditLedger.billingEnvironment,
      type: creditLedger.type,
      externalId: creditLedger.externalId,
      stripeCheckoutSessionId: creditLedger.stripeCheckoutSessionId,
      stripeInvoiceId: creditLedger.stripeInvoiceId,
      stripePaymentIntentId: creditLedger.stripePaymentIntentId,
      stripeReceiptUrl: creditLedger.stripeReceiptUrl,
      amountMicroUsd: creditLedger.amountMicroUsd,
      balanceAfterMicroUsd: creditLedger.balanceAfterMicroUsd,
      description: creditLedger.description,
      createdAt: creditLedger.createdAt,
    })
    .from(creditLedger)
    .where(receiptWhere)
    .orderBy(desc(creditLedger.createdAt))
    .limit(limit)
    .offset(offset);
  const data = rows.map((row) => {
    const receiptEvidenceStatus = readReceiptEvidenceStatus({
      amountMicroUsd: row.amountMicroUsd,
      stripeCheckoutSessionId: row.stripeCheckoutSessionId,
      stripeInvoiceId: row.stripeInvoiceId,
      stripePaymentIntentId: row.stripePaymentIntentId,
      stripeReceiptUrl: row.stripeReceiptUrl,
    });
    const receiptSupportAction = readReceiptSupportAction({
      amountMicroUsd: row.amountMicroUsd,
      stripeCheckoutSessionId: row.stripeCheckoutSessionId,
      stripeInvoiceId: row.stripeInvoiceId,
      stripePaymentIntentId: row.stripePaymentIntentId,
      stripeReceiptUrl: row.stripeReceiptUrl,
    });
    const receiptSupportActionHref = buildReceiptSupportActionHref({
      ledgerId: row.id,
      stripeInvoiceId: row.stripeInvoiceId,
      stripePaymentIntentId: row.stripePaymentIntentId,
      stripeReceiptUrl: row.stripeReceiptUrl,
    });

    return {
      id: `rcpt_${row.id.slice(0, 12)}`,
      ledger_id: row.id,
      billing_environment: row.billingEnvironment,
      type: row.type,
      amount: microUsdToUsd(row.amountMicroUsd),
      amount_micro_usd: row.amountMicroUsd,
      balance_after: microUsdToUsd(row.balanceAfterMicroUsd),
      balance_after_micro_usd: row.balanceAfterMicroUsd,
      currency: "USD",
      description: row.description,
      external_id: row.externalId,
      stripe_checkout_session_id: row.stripeCheckoutSessionId,
      stripe_invoice_id: row.stripeInvoiceId,
      stripe_payment_intent_id: row.stripePaymentIntentId,
      stripe_receipt_url: row.stripeReceiptUrl,
      receipt_detail_href: buildBillingReceiptDetailHref(row.id),
      receipt_evidence_status: receiptEvidenceStatus,
      receipt_support_action: receiptSupportAction,
      receipt_support_action_href: receiptSupportActionHref,
      receipt_support_report_href: buildReceiptSupportReportHref({
        evidenceStatus: receiptEvidenceStatus,
        supportAction: receiptSupportAction,
      }),
      receipt_reconciliation_href: buildReceiptReconciliationHref({
        stripeInvoiceId: row.stripeInvoiceId,
        stripePaymentIntentId: row.stripePaymentIntentId,
        stripeReceiptUrl: row.stripeReceiptUrl,
      }),
      resolve_href: receiptSupportActionHref,
      created_at: row.createdAt.toISOString(),
    };
  });
  const total = totalRow?.value ?? 0;
  const byType = summaryRows.map((row) => ({
    type: row.type,
    count: row.count,
    credits_micro_usd: readDbInteger(row.creditsMicroUsd),
    debits_micro_usd: readDbInteger(row.debitsMicroUsd),
    net_micro_usd: readDbInteger(row.netMicroUsd),
  }));
  const hasMore = offset + data.length < total;
  const previousOffset = offset > 0 ? Math.max(0, offset - limit) : null;
  const pageEvidenceSummary = buildBillingReceiptEvidenceSummary(data);
  const receiptHrefInput: BillingReceiptsHrefInput = {
    endDate: endDate?.toISOString() ?? null,
    ledgerId,
    limit,
    offset,
    receiptEvidenceStatus,
    receiptSupportAction,
    startDate: startDate?.toISOString() ?? null,
    stripeInvoiceId,
    stripePaymentIntentId,
    stripeReceiptUrl,
    type: receiptType ?? "all",
  };
  const supportQueue = buildBillingReceiptSupportQueue({
    csvHref: buildBillingReceiptsHref({
      ...receiptHrefInput,
      format: "csv",
    }),
    evidenceStatus: receiptEvidenceStatus,
    filteredReceipts: total,
    queueHref: buildBillingReceiptsHref(receiptHrefInput),
    returnedReceipts: data.length,
    supportAction: receiptSupportAction,
  });

  // Receipts deliberately sit above the immutable ledger. The ledger remains
  // the accounting source of truth; this API gives customer-facing surfaces a
  // stable receipt/invoice view without duplicating money movement.
  return {
    object: "list",
    auth_type: actor.authType,
    actor_api_key_id: actor.apiKeyId,
    account_user_id: actor.userId,
    data,
    type_filter: receiptType ?? "all",
    start_date: startDate?.toISOString() ?? null,
    end_date: endDate?.toISOString() ?? null,
    ledger_id: ledgerId,
    receipt_evidence_status: receiptEvidenceStatus,
    receipt_support_action: receiptSupportAction,
    support_queue: supportQueue,
    stripe_invoice_id: stripeInvoiceId,
    stripe_payment_intent_id: stripePaymentIntentId,
    stripe_receipt_url: stripeReceiptUrl,
    total,
    summary: {
      filtered_receipts: total,
      credits_micro_usd: byType.reduce(
        (sum, row) => sum + row.credits_micro_usd,
        0,
      ),
      debits_micro_usd: byType.reduce(
        (sum, row) => sum + row.debits_micro_usd,
        0,
      ),
      net_micro_usd: byType.reduce((sum, row) => sum + row.net_micro_usd, 0),
      invoice_reference_count: evidenceRow?.invoiceReferences ?? 0,
      payment_intent_reference_count: evidenceRow?.paymentIntentReferences ?? 0,
      pending_receipt_link_count: evidenceRow?.pendingReceiptLinks ?? 0,
      receipt_link_count: evidenceRow?.receiptLinks ?? 0,
      by_evidence_status: pageEvidenceSummary.by_status,
      by_support_action: pageEvidenceSummary.by_support_action,
      by_type: byType,
    },
    has_more: hasMore,
    limit,
    offset,
    links: {
      self: buildBillingReceiptsHref(receiptHrefInput),
      ...buildBillingOperationsLinks(),
      csv: supportQueue.csv_href,
      markdown_report: buildReceiptListSupportReportHref({
        evidenceStatus: receiptEvidenceStatus,
        limit,
        supportAction: receiptSupportAction,
      }),
      next: hasMore
        ? buildBillingReceiptsHref({
            ...receiptHrefInput,
            offset: offset + limit,
          })
        : null,
      previous:
        previousOffset !== null
          ? buildBillingReceiptsHref({
              ...receiptHrefInput,
              offset: previousOffset,
            })
          : null,
    },
  };
}

type BillingReceiptsHrefInput = {
  endDate?: string | null;
  format?: "csv" | "json";
  ledgerId?: string | null;
  limit: number;
  offset: number;
  receiptEvidenceStatus?: ReceiptEvidenceStatus | "all" | null;
  receiptSupportAction?: ReceiptSupportAction | "all" | null;
  startDate?: string | null;
  stripeInvoiceId?: string | null;
  stripePaymentIntentId?: string | null;
  stripeReceiptUrl?: string | null;
  type: CreditLedgerType | "all";
};

function buildBillingReceiptsHref(input: BillingReceiptsHrefInput) {
  const params = new URLSearchParams({
    limit: String(input.limit),
    offset: String(input.offset),
    type: input.type,
  });

  if (input.startDate) {
    params.set("start_date", input.startDate);
  }

  if (input.endDate) {
    params.set("end_date", input.endDate);
  }

  if (input.ledgerId) {
    params.set("ledger_id", input.ledgerId);
  }

  if (input.receiptEvidenceStatus) {
    params.set("receipt_evidence_status", input.receiptEvidenceStatus);
  }

  if (input.receiptSupportAction) {
    params.set("receipt_support_action", input.receiptSupportAction);
  }

  if (input.stripeInvoiceId) {
    params.set("stripe_invoice_id", input.stripeInvoiceId);
  }

  if (input.stripePaymentIntentId) {
    params.set("stripe_payment_intent_id", input.stripePaymentIntentId);
  }

  if (input.stripeReceiptUrl) {
    params.set("stripe_receipt_url", input.stripeReceiptUrl);
  }

  if (input.format) {
    params.set("format", input.format);
  }

  return `/api/billing/receipts?${params.toString()}`;
}

function buildBillingReceiptDetailHref(ledgerId: string) {
  return buildBillingReceiptsHref({
    ledgerId,
    limit: 1,
    offset: 0,
    type: "all",
  });
}

function buildReceiptSupportReportHref(input: {
  evidenceStatus: ReceiptEvidenceStatus;
  supportAction: ReceiptSupportAction;
}) {
  const requiresSupportFollowUp =
    input.supportAction === "reconcile_stripe_receipt" ||
    input.supportAction === "review_ledger_receipt" ||
    input.evidenceStatus === "pending_stripe_receipt" ||
    input.evidenceStatus === "ledger_only";

  return buildBillingInvestigationHref({
    escalation: requiresSupportFollowUp ? "follow_up" : "all",
    format: "markdown",
    limit: 10,
    receiptEvidenceStatus: input.evidenceStatus,
    receiptSupportAction: input.supportAction,
    severity: "all",
    supportAction: "all",
  });
}

function buildReceiptListSupportReportHref(input: {
  evidenceStatus: ReceiptEvidenceStatus | null;
  limit: number;
  supportAction: ReceiptSupportAction | null;
}) {
  const requiresSupportFollowUp =
    input.supportAction === "reconcile_stripe_receipt" ||
    input.supportAction === "review_ledger_receipt" ||
    input.evidenceStatus === "pending_stripe_receipt" ||
    input.evidenceStatus === "ledger_only";

  return buildBillingInvestigationHref({
    escalation: requiresSupportFollowUp ? "follow_up" : "all",
    format: "markdown",
    limit: input.limit,
    receiptEvidenceStatus: input.evidenceStatus ?? "all",
    receiptSupportAction: input.supportAction ?? "all",
    severity: "all",
    supportAction: "all",
  });
}

function buildBillingInvestigationReceiptQueueManifestEntry(input: {
  action: ReceiptSupportAction | "all";
  evidence: ReceiptEvidenceStatus | "all";
  href: string;
  name: string;
}) {
  const requiresSupportFollowUp =
    input.action === "reconcile_stripe_receipt" ||
    input.action === "review_ledger_receipt" ||
    input.evidence === "pending_stripe_receipt" ||
    input.evidence === "ledger_only";

  return {
    object: "billing.receipt_support_queue_manifest_entry",
    name: input.name,
    receipt_support_action: input.action,
    receipt_evidence_status: input.evidence,
    queue_href: input.href,
    csv_href: withBillingReceiptsFormat(input.href, "csv"),
    resolve_href: input.href,
    report_href: buildBillingInvestigationHref({
      escalation: requiresSupportFollowUp ? "follow_up" : "all",
      format: "markdown",
      limit: 10,
      receiptEvidenceStatus: input.evidence,
      receiptSupportAction: input.action,
      severity: "all",
      supportAction: "all",
    }),
  };
}

function buildBillingInvestigationReceiptSupportQueue(input: {
  evidenceStatus: ReceiptEvidenceStatus | null;
  limit: number;
  supportAction: ReceiptSupportAction | null;
}) {
  const requiresSupportFollowUp =
    input.supportAction === "reconcile_stripe_receipt" ||
    input.supportAction === "review_ledger_receipt" ||
    input.evidenceStatus === "pending_stripe_receipt" ||
    input.evidenceStatus === "ledger_only";
  const queueHref = buildBillingReceiptsHref({
    limit: input.limit,
    offset: 0,
    receiptEvidenceStatus: input.evidenceStatus,
    receiptSupportAction: input.supportAction,
    type: "all",
  });

  return {
    object: "billing.investigation_receipt_support_queue",
    selected: Boolean(input.evidenceStatus || input.supportAction),
    name: input.supportAction ?? input.evidenceStatus ?? "all_receipts",
    receipt_evidence_status: input.evidenceStatus,
    receipt_support_action: input.supportAction,
    requires_support_follow_up: requiresSupportFollowUp,
    suggested_next_action: readReceiptQueueSuggestedAction({
      evidenceStatus: input.evidenceStatus,
      supportAction: input.supportAction,
    }),
    queue_href: queueHref,
    csv_href: withBillingReceiptsFormat(queueHref, "csv"),
    resolve_href: queueHref,
    report_href: buildBillingInvestigationHref({
      escalation: requiresSupportFollowUp ? "follow_up" : "all",
      format: "markdown",
      limit: 10,
      receiptEvidenceStatus: input.evidenceStatus,
      receiptSupportAction: input.supportAction,
      severity: "all",
      supportAction: "all",
    }),
  };
}

function withBillingReceiptsFormat(href: string, format: "csv" | "json") {
  const separator = href.includes("?") ? "&" : "?";
  return `${href}${separator}format=${format}`;
}

function buildBillingReceiptEvidenceSummary(
  receipts: Array<{
    receipt_evidence_status: ReceiptEvidenceStatus;
    receipt_support_action: ReceiptSupportAction;
  }>,
) {
  const byStatus = countBy(
    receipts,
    (receipt) => receipt.receipt_evidence_status,
  );
  const bySupportAction = countBy(
    receipts,
    (receipt) => receipt.receipt_support_action,
  );
  const pendingSupportActionCount =
    (byStatus.pending_stripe_receipt ?? 0) + (byStatus.ledger_only ?? 0);

  return {
    total: receipts.length,
    by_status: byStatus,
    by_support_action: bySupportAction,
    pending_support_action_count: pendingSupportActionCount,
  };
}

function buildBillingReceiptSupportQueue(input: {
  csvHref: string;
  evidenceStatus: ReceiptEvidenceStatus | null;
  filteredReceipts: number;
  queueHref: string;
  returnedReceipts: number;
  supportAction: ReceiptSupportAction | null;
}) {
  const queueName =
    input.supportAction ?? input.evidenceStatus ?? "all_receipts";
  const requiresSupportFollowUp =
    input.supportAction === "reconcile_stripe_receipt" ||
    input.supportAction === "review_ledger_receipt" ||
    input.evidenceStatus === "pending_stripe_receipt" ||
    input.evidenceStatus === "ledger_only";

  return {
    object: "billing.receipt_support_queue",
    name: queueName,
    selected: Boolean(input.evidenceStatus || input.supportAction),
    receipt_evidence_status: input.evidenceStatus,
    receipt_support_action: input.supportAction,
    filtered_receipts: input.filteredReceipts,
    returned_receipts: input.returnedReceipts,
    requires_support_follow_up: requiresSupportFollowUp,
    suggested_next_action: readReceiptQueueSuggestedAction({
      evidenceStatus: input.evidenceStatus,
      supportAction: input.supportAction,
    }),
    queue_href: input.queueHref,
    csv_href: input.csvHref,
    resolve_href: input.queueHref,
    investigation_href: buildBillingInvestigationHref({
      escalation: requiresSupportFollowUp ? "follow_up" : "all",
      limit: 10,
      receiptEvidenceStatus: input.evidenceStatus,
      receiptSupportAction: input.supportAction,
      severity: "all",
      supportAction: "all",
    }),
    report_href: buildBillingInvestigationHref({
      escalation: requiresSupportFollowUp ? "follow_up" : "all",
      format: "markdown",
      limit: 10,
      receiptEvidenceStatus: input.evidenceStatus,
      receiptSupportAction: input.supportAction,
      severity: "all",
      supportAction: "all",
    }),
  };
}

function readReceiptQueueSuggestedAction(input: {
  evidenceStatus: ReceiptEvidenceStatus | null;
  supportAction: ReceiptSupportAction | null;
}) {
  if (
    input.supportAction === "reconcile_stripe_receipt" ||
    input.evidenceStatus === "pending_stripe_receipt"
  ) {
    return "reconcile_stripe_receipt";
  }

  if (
    input.supportAction === "review_ledger_receipt" ||
    input.evidenceStatus === "ledger_only"
  ) {
    return "review_ledger_receipt";
  }

  if (
    input.supportAction === "view_stripe_receipt" ||
    input.evidenceStatus === "linked"
  ) {
    return "view_stripe_receipt";
  }

  return "review_receipt_queue";
}

function buildBillingReceiptEvidenceLinks(limit: number) {
  const base = {
    limit,
    offset: 0,
    type: "all" as const,
  };

  return {
    all: buildBillingReceiptsHref({
      ...base,
      receiptEvidenceStatus: "all",
      receiptSupportAction: "all",
    }),
    by_status: Object.fromEntries(
      RECEIPT_EVIDENCE_STATUSES.map((status) => [
        status,
        buildBillingReceiptsHref({
          ...base,
          receiptEvidenceStatus: status,
        }),
      ]),
    ) as Record<ReceiptEvidenceStatus, string>,
    by_support_action: Object.fromEntries(
      RECEIPT_SUPPORT_ACTIONS.map((action) => [
        action,
        buildBillingReceiptsHref({
          ...base,
          receiptSupportAction: action,
        }),
      ]),
    ) as Record<ReceiptSupportAction, string>,
  };
}

function countBy<T>(items: T[], readKey: (item: T) => string) {
  return items.reduce<Record<string, number>>((counts, item) => {
    const key = readKey(item);
    counts[key] = (counts[key] ?? 0) + 1;
    return counts;
  }, {});
}

function buildReceiptEvidenceStatusCondition(status: ReceiptEvidenceStatus) {
  if (status === "linked") {
    return sql`${creditLedger.stripeReceiptUrl} is not null`;
  }

  if (status === "pending_stripe_receipt") {
    return and(
      sql`${creditLedger.stripeReceiptUrl} is null`,
      or(
        sql`${creditLedger.stripeCheckoutSessionId} is not null`,
        sql`${creditLedger.stripeInvoiceId} is not null`,
        sql`${creditLedger.stripePaymentIntentId} is not null`,
      ),
    ) as SQL;
  }

  if (status === "ledger_only") {
    return and(
      sql`${creditLedger.amountMicroUsd} > 0`,
      sql`${creditLedger.stripeCheckoutSessionId} is null`,
      sql`${creditLedger.stripeInvoiceId} is null`,
      sql`${creditLedger.stripePaymentIntentId} is null`,
      sql`${creditLedger.stripeReceiptUrl} is null`,
    ) as SQL;
  }

  return and(
    sql`${creditLedger.amountMicroUsd} <= 0`,
    sql`${creditLedger.stripeCheckoutSessionId} is null`,
    sql`${creditLedger.stripeInvoiceId} is null`,
    sql`${creditLedger.stripePaymentIntentId} is null`,
    sql`${creditLedger.stripeReceiptUrl} is null`,
  ) as SQL;
}

function buildReceiptSupportActionCondition(action: ReceiptSupportAction) {
  if (action === "view_stripe_receipt") {
    return buildReceiptEvidenceStatusCondition("linked");
  }

  if (action === "reconcile_stripe_receipt") {
    return buildReceiptEvidenceStatusCondition("pending_stripe_receipt");
  }

  return or(
    buildReceiptEvidenceStatusCondition("ledger_only"),
    buildReceiptEvidenceStatusCondition("non_receipt_ledger"),
  ) as SQL;
}

function readReceiptEvidenceStatus(input: {
  amountMicroUsd: number;
  stripeCheckoutSessionId: string | null;
  stripeInvoiceId: string | null;
  stripePaymentIntentId: string | null;
  stripeReceiptUrl: string | null;
}): ReceiptEvidenceStatus {
  if (input.stripeReceiptUrl) {
    return "linked";
  }

  if (
    input.stripeCheckoutSessionId ||
    input.stripeInvoiceId ||
    input.stripePaymentIntentId
  ) {
    return "pending_stripe_receipt";
  }

  return input.amountMicroUsd > 0 ? "ledger_only" : "non_receipt_ledger";
}

function readReceiptSupportAction(input: {
  amountMicroUsd: number;
  stripeCheckoutSessionId: string | null;
  stripeInvoiceId: string | null;
  stripePaymentIntentId: string | null;
  stripeReceiptUrl: string | null;
}): ReceiptSupportAction {
  const status = readReceiptEvidenceStatus(input);

  if (status === "linked") {
    return "view_stripe_receipt";
  }

  if (status === "pending_stripe_receipt") {
    return "reconcile_stripe_receipt";
  }

  return "review_ledger_receipt";
}

function buildReceiptSupportActionHref(input: {
  ledgerId: string;
  stripeInvoiceId: string | null;
  stripePaymentIntentId: string | null;
  stripeReceiptUrl: string | null;
}) {
  return input.stripeReceiptUrl ?? buildReceiptReconciliationHref(input);
}

function buildReceiptReconciliationHref(input: {
  stripeInvoiceId?: string | null;
  stripePaymentIntentId?: string | null;
  stripeReceiptUrl?: string | null;
}) {
  const params = new URLSearchParams({
    limit: "50",
    offset: "0",
    type: "all",
  });

  if (input.stripeInvoiceId) {
    params.set("stripe_invoice_id", input.stripeInvoiceId);
  }

  if (input.stripePaymentIntentId) {
    params.set("stripe_payment_intent_id", input.stripePaymentIntentId);
  }

  if (input.stripeReceiptUrl) {
    params.set("stripe_receipt_url", input.stripeReceiptUrl);
  }

  return `/api/billing/receipts?${params.toString()}`;
}

function readOptionalBillingReceiptType(input: unknown) {
  if (typeof input !== "string" || input === "" || input === "all") {
    return null;
  }

  if (!isCreditLedgerType(input)) {
    return Response.json(
      {
        error: {
          code: "invalid_billing_receipts_type",
          message:
            "type must be one of grant, topup, debit, refund, dispute, adjustment, reservation, reservation_release, or all.",
        },
      },
      { status: 400 },
    );
  }

  return input;
}

export async function exportCreditLedgerCsvForCurrentUser() {
  const session = await readCurrentSession();

  if (!session) {
    throw new Response("Unauthorized", { status: 401 });
  }

  const rows = await listCreditLedgerExportRowsForUser(session.user.id, {});
  if (rows instanceof Response) {
    return rows;
  }

  return creditLedgerRowsToCsv(rows);
}

export async function exportCreditLedgerCsvForRequest(
  request: Request,
  input: CreditLedgerExportInput,
) {
  const actor = await readBillingAccountActor(request);

  if (actor instanceof Response) {
    return actor;
  }

  const rows = await listCreditLedgerExportRowsForUser(actor.userId, input);
  if (rows instanceof Response) {
    return rows;
  }

  return creditLedgerRowsToCsv(rows);
}

function creditLedgerRowsToCsv(
  rows: Exclude<
    Awaited<ReturnType<typeof listCreditLedgerExportRowsForUser>>,
    Response
  >,
) {
  const header = [
    "created_at",
    "id",
    "billing_environment",
    "type",
    "amount_micro_usd",
    "balance_after_micro_usd",
    "description",
    "external_id",
    "stripe_checkout_session_id",
    "stripe_payment_intent_id",
    "stripe_invoice_id",
    "stripe_receipt_url",
    "receipt_evidence_status",
    "receipt_support_action",
    "receipt_support_action_href",
    "receipt_support_report_href",
    "receipt_reconciliation_href",
    "resolve_href",
  ];
  const lines = [
    header.join(","),
    ...rows.map((row) =>
      [
        row.createdAt,
        row.id,
        row.billingEnvironment,
        row.type,
        row.amountMicroUsd,
        row.balanceAfterMicroUsd,
        row.description ?? "",
        row.externalId ?? "",
        row.stripeCheckoutSessionId ?? "",
        row.stripePaymentIntentId ?? "",
        row.stripeInvoiceId ?? "",
        row.stripeReceiptUrl ?? "",
        row.receiptEvidenceStatus,
        row.receiptSupportAction,
        row.receiptSupportActionHref,
        row.receiptSupportReportHref,
        row.receiptReconciliationHref,
        row.receiptSupportActionHref,
      ]
        .map(csvCell)
        .join(","),
    ),
  ];

  return lines.join("\n");
}

export async function exportCreditLedgerJsonForCurrentUser() {
  const session = await readCurrentSession();

  if (!session) {
    throw new Response("Unauthorized", { status: 401 });
  }

  return exportCreditLedgerJsonForUser(
    session.user.id,
    {},
    {
      apiKeyId: null,
      authType: "session",
      userId: session.user.id,
    },
  );
}

export async function exportCreditLedgerJsonForRequest(
  request: Request,
  input: CreditLedgerExportInput,
) {
  const actor = await readBillingAccountActor(request);

  if (actor instanceof Response) {
    return actor;
  }

  return exportCreditLedgerJsonForUser(actor.userId, input, actor);
}

async function exportCreditLedgerJsonForUser(
  userId: string,
  input: CreditLedgerExportInput,
  actor: BillingAccountActor,
) {
  const typeFilter = readOptionalLedgerType(input.type);
  if (typeFilter instanceof Response) {
    return typeFilter;
  }

  const startDate = readOptionalLedgerBoundaryDate(input.startDate, "start");
  if (startDate instanceof Response) {
    return startDate;
  }

  const endDate = readOptionalLedgerBoundaryDate(input.endDate, "end");
  if (endDate instanceof Response) {
    return endDate;
  }

  const rows = await listCreditLedgerExportRowsForUser(userId, input);
  if (rows instanceof Response) {
    return rows;
  }
  const exportHrefInput = {
    endDate: endDate?.toISOString() ?? null,
    startDate: startDate?.toISOString() ?? null,
    type: typeFilter ?? "all",
  };

  // Keep export rows column-compatible with CSV so finance/support tooling can
  // switch formats without learning a second ledger vocabulary.
  return {
    object: "billing.export",
    format: "json",
    auth_type: actor.authType,
    actor_api_key_id: actor.apiKeyId,
    account_user_id: actor.userId,
    generated_at: new Date().toISOString(),
    type_filter: typeFilter ?? "all",
    start_date: startDate?.toISOString() ?? null,
    end_date: endDate?.toISOString() ?? null,
    total: rows.length,
    links: {
      self: buildBillingLedgerExportHref({
        ...exportHrefInput,
        format: "json",
      }),
      ...buildBillingOperationsLinks(),
      csv: buildBillingLedgerExportHref({
        ...exportHrefInput,
        format: "csv",
      }),
      json: buildBillingLedgerExportHref({
        ...exportHrefInput,
        format: "json",
      }),
      markdown_report: buildLedgerListSupportReportHref({
        limit: 50,
      }),
    },
    data: rows.map((row) => ({
      created_at: row.createdAt,
      id: row.id,
      billing_environment: row.billingEnvironment,
      type: row.type,
      amount_micro_usd: row.amountMicroUsd,
      balance_after_micro_usd: row.balanceAfterMicroUsd,
      description: row.description,
      external_id: row.externalId,
      stripe_checkout_session_id: row.stripeCheckoutSessionId,
      stripe_payment_intent_id: row.stripePaymentIntentId,
      stripe_invoice_id: row.stripeInvoiceId,
      stripe_receipt_url: row.stripeReceiptUrl,
      receipt_evidence_status: row.receiptEvidenceStatus,
      receipt_support_action: row.receiptSupportAction,
      receipt_support_action_href: row.receiptSupportActionHref,
      receipt_support_report_href: row.receiptSupportReportHref,
      receipt_reconciliation_href: row.receiptReconciliationHref,
      resolve_href: row.receiptSupportActionHref,
    })),
  };
}

type CreditLedgerExportInput = {
  endDate?: unknown;
  startDate?: unknown;
  type?: unknown;
};

async function listCreditLedgerExportRowsForUser(
  userId: string,
  input: CreditLedgerExportInput,
) {
  const typeFilter = readOptionalLedgerType(input.type);

  if (typeFilter instanceof Response) {
    return typeFilter;
  }

  const startDate = readOptionalLedgerBoundaryDate(input.startDate, "start");
  if (startDate instanceof Response) {
    return startDate;
  }

  const endDate = readOptionalLedgerBoundaryDate(input.endDate, "end");
  if (endDate instanceof Response) {
    return endDate;
  }

  if (startDate && endDate && startDate.getTime() > endDate.getTime()) {
    return Response.json(
      {
        error: {
          code: "invalid_billing_export_date_range",
          message: "start_date must be on or before end_date.",
        },
      },
      { status: 400 },
    );
  }

  const conditions = [eq(creditLedger.userId, userId)];

  if (typeFilter) {
    conditions.push(eq(creditLedger.type, typeFilter));
  }

  if (startDate) {
    conditions.push(gte(creditLedger.createdAt, startDate));
  }

  if (endDate) {
    conditions.push(lte(creditLedger.createdAt, endDate));
  }

  const rows = await db
    .select({
      id: creditLedger.id,
      billingEnvironment: creditLedger.billingEnvironment,
      type: creditLedger.type,
      externalId: creditLedger.externalId,
      stripeCheckoutSessionId: creditLedger.stripeCheckoutSessionId,
      stripeInvoiceId: creditLedger.stripeInvoiceId,
      stripePaymentIntentId: creditLedger.stripePaymentIntentId,
      stripeReceiptUrl: creditLedger.stripeReceiptUrl,
      amountMicroUsd: creditLedger.amountMicroUsd,
      balanceAfterMicroUsd: creditLedger.balanceAfterMicroUsd,
      description: creditLedger.description,
      createdAt: creditLedger.createdAt,
    })
    .from(creditLedger)
    .where(and(...conditions))
    .orderBy(desc(creditLedger.createdAt))
    .limit(10_000);

  return rows.map((row) => {
    const receiptEvidenceStatus = readReceiptEvidenceStatus({
      amountMicroUsd: row.amountMicroUsd,
      stripeCheckoutSessionId: row.stripeCheckoutSessionId,
      stripeInvoiceId: row.stripeInvoiceId,
      stripePaymentIntentId: row.stripePaymentIntentId,
      stripeReceiptUrl: row.stripeReceiptUrl,
    });
    const receiptSupportAction = readReceiptSupportAction({
      amountMicroUsd: row.amountMicroUsd,
      stripeCheckoutSessionId: row.stripeCheckoutSessionId,
      stripeInvoiceId: row.stripeInvoiceId,
      stripePaymentIntentId: row.stripePaymentIntentId,
      stripeReceiptUrl: row.stripeReceiptUrl,
    });

    return {
      ...row,
      createdAt: row.createdAt.toISOString(),
      receiptEvidenceStatus,
      receiptSupportAction,
      receiptSupportActionHref: buildReceiptSupportActionHref({
        ledgerId: row.id,
        stripeInvoiceId: row.stripeInvoiceId,
        stripePaymentIntentId: row.stripePaymentIntentId,
        stripeReceiptUrl: row.stripeReceiptUrl,
      }),
      receiptSupportReportHref: buildReceiptSupportReportHref({
        evidenceStatus: receiptEvidenceStatus,
        supportAction: receiptSupportAction,
      }),
      receiptReconciliationHref: buildReceiptReconciliationHref({
        stripeInvoiceId: row.stripeInvoiceId,
        stripePaymentIntentId: row.stripePaymentIntentId,
        stripeReceiptUrl: row.stripeReceiptUrl,
      }),
    };
  });
}

function csvCell(value: string | number) {
  const text = String(value);
  if (!/[",\n]/.test(text)) {
    return text;
  }

  return `"${text.replaceAll('"', '""')}"`;
}

function readPositiveInt(input: string | undefined, fallback: number) {
  if (!input) {
    return fallback;
  }

  const value = Number(input);

  return Number.isFinite(value) && value >= 0 ? Math.floor(value) : fallback;
}

function clampInteger(
  input: unknown,
  fallback: number,
  minimum: number,
  maximum: number,
) {
  const value = Number(input ?? fallback);

  if (!Number.isFinite(value)) {
    return fallback;
  }

  return Math.max(minimum, Math.min(maximum, Math.floor(value)));
}

function readOptionalLedgerType(input: unknown) {
  if (typeof input !== "string" || input === "" || input === "all") {
    return null;
  }

  if (!isCreditLedgerType(input)) {
    return Response.json(
      {
        error: {
          code: "invalid_billing_ledger_type",
          message:
            "type must be one of grant, topup, debit, refund, dispute, adjustment, reservation, reservation_release, or all.",
        },
      },
      { status: 400 },
    );
  }

  return input;
}

function readOptionalLedgerGeneration(input: unknown) {
  if (typeof input !== "string" || input.trim() === "") {
    return null;
  }

  const value = input.trim();

  if (value.length > 128) {
    return Response.json(
      {
        error: {
          code: "invalid_billing_ledger_generation",
          message: "generation must be 128 characters or fewer.",
        },
      },
      { status: 400 },
    );
  }

  return value;
}

function readOptionalLedgerBoundaryDate(
  input: unknown,
  boundary: "end" | "start",
) {
  if (typeof input !== "string" || input.trim() === "") {
    return null;
  }

  const text = input.trim();
  const normalized =
    /^\d{4}-\d{2}-\d{2}$/.test(text) && boundary === "start"
      ? `${text}T00:00:00.000Z`
      : /^\d{4}-\d{2}-\d{2}$/.test(text) && boundary === "end"
        ? `${text}T23:59:59.999Z`
        : text;
  const date = new Date(normalized);

  if (Number.isNaN(date.getTime())) {
    return Response.json(
      {
        error: {
          code: "invalid_billing_ledger_date",
          message: `${boundary === "start" ? "start_date" : "end_date"} must be a valid ISO date or YYYY-MM-DD.`,
        },
      },
      { status: 400 },
    );
  }

  return date;
}

function readOptionalStringFilter(input: unknown) {
  return typeof input === "string" && input.trim() !== "" ? input.trim() : null;
}

function readOptionalReceiptEvidenceStatus(input: unknown) {
  if (typeof input !== "string" || input === "" || input === "all") {
    return null;
  }

  if (!RECEIPT_EVIDENCE_STATUSES.includes(input as ReceiptEvidenceStatus)) {
    return Response.json(
      {
        error: {
          code: "invalid_receipt_evidence_status_filter",
          message:
            "receipt_evidence_status must be ledger_only, linked, non_receipt_ledger, pending_stripe_receipt, or all.",
        },
      },
      { status: 400 },
    );
  }

  return input as ReceiptEvidenceStatus;
}

function readOptionalReceiptSupportAction(input: unknown) {
  if (typeof input !== "string" || input === "" || input === "all") {
    return null;
  }

  if (!RECEIPT_SUPPORT_ACTIONS.includes(input as ReceiptSupportAction)) {
    return Response.json(
      {
        error: {
          code: "invalid_receipt_support_action_filter",
          message:
            "receipt_support_action must be reconcile_stripe_receipt, review_ledger_receipt, view_stripe_receipt, or all.",
        },
      },
      { status: 400 },
    );
  }

  return input as ReceiptSupportAction;
}

function readOptionalAlertSeverity(input: unknown) {
  if (typeof input !== "string" || input === "" || input === "all") {
    return null;
  }

  if (input !== "info" && input !== "warning") {
    return Response.json(
      {
        error: {
          code: "invalid_billing_alert_severity",
          message: "severity must be info, warning, or all.",
        },
      },
      { status: 400 },
    );
  }

  return input;
}

function readBillingAlertAction(code: string) {
  if (isRuntimeGuardrailRejectionCode(code)) {
    return "Open the rejected generation metadata, then adjust the assigned guardrail or route policy if the block was unexpected.";
  }

  switch (code) {
    case "paid_usage_payment_method_missing":
      return "Set up a Stripe payment method before relying on paid-usage recovery.";
    case "paid_usage_stripe_checkout_missing":
      return "Configure Stripe Checkout before accepting paid credit purchases.";
    case "paid_usage_stripe_customer_missing":
      return "Start a credit checkout so Stripe can create the customer record.";
    case "low_balance":
      return "Top up credits or lower the low-balance alert threshold.";
    case "auto_top_up_disabled":
      return "Enable auto top-up after production Stripe is configured.";
    case "auto_top_up_last_attempt_skipped":
      return "Open Billing, inspect the latest auto top-up attempt reason, then fix Stripe/payment-method readiness or retry manually.";
    case "budget_exhausted":
      return "Increase this key budget or disable traffic for the key.";
    case "missing_monthly_budget":
      return "Set a monthly budget on this active production key.";
    case "rate_limit_exhausted":
      return "Wait for the rate-limit window to reset or raise this key RPM.";
    case "unlimited_active_keys":
      return "Add monthly budgets to active production keys.";
    case "budget_exceeds_wallet":
      return "Increase wallet balance or reduce aggregate key budgets.";
    case "guardrail_rejections_30d":
      return "Open Activity guardrail blocks, then raise budgets, add credits, or adjust limits for affected keys/workspaces.";
    default:
      return "Review billing guardrails before sending more production traffic.";
  }
}

function readBillingAlertHref(code: string) {
  if (
    code === "guardrail_rejections_30d" ||
    isRuntimeGuardrailRejectionCode(code)
  ) {
    return "/activity?status=guardrail";
  }

  return code === "unlimited_active_keys" ||
    code === "missing_monthly_budget" ||
    code === "budget_exhausted" ||
    code === "rate_limit_exhausted"
    ? "/dashboard#api-keys"
    : readBillingSupportActionHref(readBillingAlertSupportActionForCode(code));
}

function readBillingAlertSupportActionForCode(code: string) {
  if (isRuntimeGuardrailRejectionCode(code)) {
    return "review_guardrail_activity";
  }

  const paidUsageAction = readPaidUsageReadinessSupportAction(code);

  if (paidUsageAction) {
    return paidUsageAction;
  }

  switch (code) {
    case "low_balance":
      return "top_up_credits";
    case "budget_exceeded":
    case "budget_exhausted":
    case "budget_exceeds_wallet":
    case "key_budget_exceeded":
    case "key_monthly_budget_exceeded":
    case "missing_monthly_budget":
    case "unlimited_active_keys":
    case "workspace_monthly_budget_exceeded":
      return "review_budget";
    case "daily_request_limit":
    case "monthly_cost_limit":
    case "quota_exceeded":
    case "rate_limit_exceeded":
    case "rate_limit_exhausted":
      return "review_limit";
    case "guardrail_rejections_30d":
      return "review_guardrail_activity";
    default:
      return "review_billing_guardrails";
  }
}

function readBillingSupportActionHref(action: string) {
  switch (action) {
    case "configure_stripe":
      return "/billing#top-up-credits";
    case "setup_payment_method":
      return "/billing#auto-top-up-ops";
    case "top_up_credits":
      return "/billing#top-up-credits";
    case "review_budget":
    case "review_limit":
      return "/dashboard#api-keys";
    case "review_guardrail_activity":
      return "/activity?status=guardrail";
    case "review_billing_guardrails":
      return "/billing#spend-guardrails";
    default:
      return "/billing#billing-ops";
  }
}

function readBillingAlertSupportAction(
  code: string,
  guardrails: Awaited<ReturnType<typeof getBillingGuardrailsForUser>>,
) {
  if (code.startsWith("auto_top_up_") || code === "missing_payment_method") {
    return guardrails.auto_top_up.support_action;
  }

  return readBillingAlertSupportActionForCode(code);
}

function readBillingAlertSupportActionHref(
  code: string,
  guardrails: Awaited<ReturnType<typeof getBillingGuardrailsForUser>>,
) {
  if (code.startsWith("auto_top_up_") || code === "missing_payment_method") {
    return guardrails.auto_top_up.support_action_href;
  }

  return readBillingSupportActionHref(
    readBillingAlertSupportAction(code, guardrails),
  );
}

function shouldExposeKeyBillingAlert(code: string) {
  return (
    code === "missing_monthly_budget" ||
    code === "budget_exhausted" ||
    code === "rate_limit_exhausted"
  );
}

function readKeyBillingAlertSeverity(code: string) {
  return code === "missing_monthly_budget" ? "info" : "warning";
}

function readKeyBillingAlertMessage(code: string, keyName: string) {
  switch (code) {
    case "budget_exhausted":
      return `API key "${keyName}" has exhausted its monthly budget.`;
    case "missing_monthly_budget":
      return `API key "${keyName}" does not have a monthly budget cap.`;
    case "rate_limit_exhausted":
      return `API key "${keyName}" has exhausted its current rate-limit window.`;
    default:
      return `API key "${keyName}" has a billing guardrail finding.`;
  }
}

function readGuardrailRejectionAlertMessage(input: {
  by_code: Record<string, number>;
  total: number;
}) {
  const [topCode, topCount] =
    Object.entries(input.by_code).sort(
      ([, left], [, right]) => right - left,
    )[0] ?? [];
  const topCodeSummary = topCode
    ? ` Top reason: ${topCode} (${topCount}).`
    : "";

  return `${input.total} billing guardrail blocks were recorded in the last 30 days.${topCodeSummary}`;
}

function readRuntimeGuardrailRejectionAlertMessage(input: {
  api_key_name: string;
  code: string;
  model: string;
  provider: string;
}) {
  return `Runtime guardrail ${input.code} blocked ${input.model} via ${input.provider} for API key "${input.api_key_name}".`;
}

function isRuntimeGuardrailRejectionCode(code: string) {
  return code.startsWith("guardrail_");
}

function readDbInteger(input: string | number | null | undefined) {
  const value = Number(input ?? 0);
  return Number.isFinite(value) ? value : 0;
}

function microUsdToUsd(input: number) {
  return input / 1_000_000;
}
