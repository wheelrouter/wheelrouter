import {
  smokeApiKeyAuditApi,
  smokeApiKeyModelAllowlistApi,
  smokeRequestValidationAliasesApi,
  smokeUserModelCatalogApi,
  withSmokeManagementKey,
} from "./api-keys.ts";
import { getAuthCookie } from "./auth.ts";
import { smokeByokManagementApi } from "./byok.ts";
import {
  createSmokeScopedApiKey,
  deleteSmokeApiKey,
  smokeControlPlanePaginationApi,
} from "./control-plane.ts";
import { smokeControlPlaneErrorSemanticsApi } from "./control-plane-errors.ts";
import { smokeGuardrailManagementApi } from "./guardrails.ts";
import { assert, baseUrl } from "./http.ts";
import { smokeObservabilityDestinationManagementApi } from "./observability.ts";
import { createSmokePreset, smokePresetManagementApi } from "./presets.ts";
import { smokeWorkspaceManagementApi } from "./workspaces.ts";

export async function smokeAuthenticatedDashboard(options: {
  authEmail?: string;
  authPassword?: string;
  authStorageStatePath?: string;
  chatModel: string;
}) {
  const cookie = await getAuthCookie(options);
  const dashboardResponse = await fetch(`${baseUrl}/dashboard`, {
    headers: { cookie },
    redirect: "manual",
  });
  assert(
    dashboardResponse.status === 200,
    `/dashboard returned ${dashboardResponse.status}`,
  );
  const dashboardBody = await dashboardResponse.text();

  if (
    !dashboardBody.includes("Gateway Endpoint") &&
    !dashboardBody.includes("网关端点")
  ) {
    const readinessResponse = await fetch(
      `${baseUrl}/api/onboarding/readiness`,
      {
        headers: { cookie },
      },
    );
    const readinessBody = (await readinessResponse.json()) as {
      object?: unknown;
    };

    assert(
      readinessResponse.status === 200 &&
        readinessBody.object === 'personal_user_onboarding_readiness',
      '/dashboard deferred shell did not have authenticated onboarding server facts',
    );
    return;
  }

  assert(
    dashboardBody.includes("Gateway Endpoint") ||
      dashboardBody.includes("网关端点"),
    "/dashboard did not render the authenticated overview",
  );
  assert(
    dashboardBody.includes("Reusable request presets") ||
      dashboardBody.includes("可复用请求预设"),
    "/dashboard did not render the preset management panel",
  );
  assert(
    dashboardBody.includes("Status") || dashboardBody.includes("状态"),
    "/dashboard did not render preset status filtering controls",
  );
  assert(
    dashboardBody.includes("Archive selected") ||
      dashboardBody.includes("归档选中"),
    "/dashboard did not render preset bulk archive controls",
  );
  assert(
    dashboardBody.includes("Select visible") ||
      dashboardBody.includes("选择本页"),
    "/dashboard did not render preset select-visible controls",
  );
  assert(
    dashboardBody.includes("Name or slug") ||
      dashboardBody.includes("名称或 slug"),
    "/dashboard did not render preset search controls",
  );
  assert(
    dashboardBody.includes("Billing operations for this account") ||
      dashboardBody.includes("当前账号的计费运维入口"),
    "/dashboard did not render the billing operations support panel",
  );
  assert(
    dashboardBody.includes("Checkout API") &&
      (dashboardBody.includes("Billing status API") ||
        dashboardBody.includes("计费状态 API")),
    "/dashboard did not render billing checkout recovery links",
  );
  assert(
    dashboardBody.includes("If checkout cannot start") ||
      dashboardBody.includes("如果 Checkout 无法启动"),
    "/dashboard did not render billing checkout failure recovery guidance",
  );
  assert(
    dashboardBody.includes("Retry auto top-up") ||
      dashboardBody.includes("重试自动充值"),
    "/dashboard did not render the manual auto top-up retry action",
  );
  assert(
    (dashboardBody.includes("Paid usage readiness") &&
      (dashboardBody.includes("Stripe checkout missing") ||
        dashboardBody.includes("Customer record missing") ||
        dashboardBody.includes("Payment method missing") ||
        dashboardBody.includes("Ready for paid usage"))) ||
      (dashboardBody.includes("付费使用就绪度") &&
        (dashboardBody.includes("缺少 Stripe Checkout 配置") ||
          dashboardBody.includes("缺少客户记录") ||
          dashboardBody.includes("缺少支付方式") ||
          dashboardBody.includes("可用于付费流量"))),
    "/dashboard did not render paid usage readiness guidance",
  );
  assert(
    (dashboardBody.includes("Threshold shortfall") &&
      dashboardBody.includes("Auto top-up readiness") &&
      dashboardBody.includes("Auto top-up recovery") &&
      dashboardBody.includes("Latest settings attempt")) ||
      (dashboardBody.includes("距离阈值差额") &&
        dashboardBody.includes("自动充值状态") &&
        dashboardBody.includes("自动充值恢复") &&
        dashboardBody.includes("最近设置尝试")),
    "/dashboard did not render billing settings observability fields",
  );
  assert(
    dashboardBody.includes("Snapshot summary") ||
      dashboardBody.includes("快照摘要"),
    "/dashboard did not render the billing investigation summary",
  );
  assert(
    dashboardBody.includes("Receipt evidence") ||
      dashboardBody.includes("收据证据"),
    "/dashboard did not render receipt evidence support visibility",
  );
  assert(
    dashboardBody.includes("Receipt queues") ||
      dashboardBody.includes("收据队列"),
    "/dashboard did not render receipt evidence queue links",
  );
  assert(
    (dashboardBody.includes("Receipt reconciliation queue") &&
      dashboardBody.includes("Ledger receipt review") &&
      dashboardBody.includes("Linked receipt checks")) ||
      (dashboardBody.includes("收据对账队列") &&
        dashboardBody.includes("Ledger 收据复核") &&
        dashboardBody.includes("已链接收据检查")),
    "/dashboard did not render priority receipt support queues",
  );
  assert(
    (dashboardBody.includes("Paid usage queues") &&
      dashboardBody.includes("Active paid usage queue") &&
      dashboardBody.includes("All paid usage queues")) ||
      (dashboardBody.includes("付费使用队列") &&
        dashboardBody.includes("当前付费使用队列") &&
        dashboardBody.includes("全部付费使用队列")),
    "/dashboard did not render active paid usage support queue context",
  );
  assert(
    dashboardBody.includes("review_paid_usage_support_queues") &&
      dashboardBody.includes("paid_usage_payment_method_missing") &&
      dashboardBody.includes("support_action=setup_payment_method"),
    "/dashboard did not render stable paid usage support queue drilldown links",
  );
  assert(
    (dashboardBody.includes("Key support queues") &&
      dashboardBody.includes("Budget exhausted") &&
      dashboardBody.includes("Missing budget") &&
      dashboardBody.includes("Rate limit exhausted")) ||
      (dashboardBody.includes("Key 支持队列") &&
        dashboardBody.includes("预算已耗尽") &&
        dashboardBody.includes("缺少预算") &&
        dashboardBody.includes("限流已耗尽")),
    "/dashboard did not render key-level billing support queues",
  );
  assert(
    dashboardBody.includes("code=budget_exhausted") &&
      dashboardBody.includes("code=rate_limit_exhausted") &&
      dashboardBody.includes("code=missing_monthly_budget") &&
      dashboardBody.includes("support_action=review_budget") &&
      dashboardBody.includes("support_action=review_limit") &&
      dashboardBody.includes("/dashboard#api-keys"),
    "/dashboard did not render stable key support queue drilldown links",
  );
  assert(
    (dashboardBody.includes("Automation next input") &&
      dashboardBody.includes("Automation manifest") &&
      dashboardBody.includes("Automation runbook") &&
      dashboardBody.includes("Ticket draft") &&
      dashboardBody.includes("Copy key automation handoff")) ||
      (dashboardBody.includes("自动任务下一步输入") &&
        dashboardBody.includes("自动任务清单") &&
        dashboardBody.includes("自动任务 Runbook") &&
        dashboardBody.includes("工单草稿") &&
        dashboardBody.includes("复制 Key 自动任务交接")),
    "/dashboard did not render key-risk automation handoff actions",
  );
  assert(
    dashboardBody.includes("#automation_next_input") &&
      dashboardBody.includes("format=next-input") &&
      dashboardBody.includes("format=runbook") &&
      dashboardBody.includes("format=ticket") &&
      dashboardBody.includes("category=api_key_risk") &&
      dashboardBody.includes("recent_events=") &&
      dashboardBody.includes("billing.key_risk_remediation.apply") &&
      dashboardBody.includes("billing.support_ticket_manifest.next_input") &&
      dashboardBody.includes("billing.support_automation_runbook"),
    "/dashboard did not render machine-consumable key-risk automation links",
  );
  assert(
    dashboardBody.includes("reconcile_stripe_receipt") &&
      dashboardBody.includes("review_ledger_receipt") &&
      dashboardBody.includes("pending_stripe_receipt") &&
      dashboardBody.includes("ledger_only"),
    "/dashboard did not render stable receipt support queue actions",
  );
  assert(
    dashboardBody.includes("format=csv") &&
      dashboardBody.includes("format=markdown") &&
      dashboardBody.includes(
        "receipt_support_action=reconcile_stripe_receipt",
      ) &&
      dashboardBody.includes("receipt_evidence_status=pending_stripe_receipt"),
    "/dashboard did not render JSON/CSV/report links for priority receipt queues",
  );
  assert(
    dashboardBody.includes("Copy receipt queue summary") ||
      dashboardBody.includes("复制收据队列摘要"),
    "/dashboard did not render the receipt queue summary copy control",
  );
  assert(
    (dashboardBody.includes("Auto top-up status") &&
      dashboardBody.includes("Payment method") &&
      dashboardBody.includes("Support action")) ||
      (dashboardBody.includes("自动充值状态") &&
        dashboardBody.includes("支付方式") &&
        dashboardBody.includes("支持动作")),
    "/dashboard did not render auto top-up guardrail visibility",
  );
  assert(
    dashboardBody.includes("Copy support report") ||
      dashboardBody.includes("复制客服报告"),
    "/dashboard did not render the billing investigation support report control",
  );
  assert(
    dashboardBody.includes("POST /api/billing/key-risk-remediation") &&
      (dashboardBody.includes("Copy remediation dry-run") ||
        dashboardBody.includes("复制修复 dry-run")) &&
      (dashboardBody.includes("Copy reviewed apply command") ||
        dashboardBody.includes("复制复核后应用命令")) &&
      (dashboardBody.includes("Run dry-run preview") ||
        dashboardBody.includes("运行 dry-run 预览")) &&
      (dashboardBody.includes("Review key controls") ||
        dashboardBody.includes("复核 Key 控制项")) &&
      (dashboardBody.includes("Prefill controls") ||
        dashboardBody.includes("填入控制项")) &&
      (dashboardBody.includes("Prefill all patches") ||
        dashboardBody.includes("批量填入补丁")),
    "/dashboard did not render the key remediation dry-run control",
  );
  assert(
    dashboardBody.includes("Follow-up queue") ||
      dashboardBody.includes("跟进队列"),
    "/dashboard did not render the billing follow-up queue link",
  );
  assert(
    dashboardBody.includes("Budget blocked keys") ||
      dashboardBody.includes("预算拦截 Key"),
    "/dashboard did not render budget-blocked API key visibility",
  );
  assert(
    dashboardBody.includes("Investigation report") ||
      dashboardBody.includes("排查报告"),
    "/dashboard did not render the billing investigation report link",
  );
  assert(
    dashboardBody.includes("Follow-up reasons") ||
      dashboardBody.includes("跟进原因"),
    "/dashboard did not render the billing follow-up reason breakdown",
  );
  assert(
    dashboardBody.includes("Support actions") ||
      dashboardBody.includes("支持动作"),
    "/dashboard did not render the billing support action breakdown",
  );
  assert(
    dashboardBody.includes("Review wallet balance") ||
      dashboardBody.includes("查看钱包余额") ||
      dashboardBody.includes("Retry auto top-up") ||
      dashboardBody.includes("重试自动充值"),
    "/dashboard did not render a localized billing support action control",
  );
  assert(
    dashboardBody.includes("Queue page") || dashboardBody.includes("队列页"),
    "/dashboard did not render the billing alert queue page info",
  );
  assert(
    dashboardBody.includes("Copy queue summary") ||
      dashboardBody.includes("复制队列摘要"),
    "/dashboard did not render the billing alert queue summary copy control",
  );
  assert(
    dashboardBody.includes("Download CSV") ||
      dashboardBody.includes("下载 CSV"),
    "/dashboard did not render the billing alert queue CSV export link",
  );
  assert(
    (dashboardBody.includes("Previous page") &&
      dashboardBody.includes("Next page")) ||
      (dashboardBody.includes("上一页") && dashboardBody.includes("下一页")),
    "/dashboard did not render the billing alert queue pagination controls",
  );
  assert(
    !dashboardBody.includes("Something went wrong!"),
    "/dashboard rendered an error boundary",
  );

  await smokeBillingPage(cookie);
  await smokeBillingStatus(cookie);
  await smokeBillingSettings(cookie);
  await smokeBillingGuardrails(cookie);
  await smokeBillingCheckoutNotConfigured(cookie);
  await smokeBillingPaymentMethodSetupNotConfigured(cookie);
  await smokeBillingAutoTopUpAttemptNotConfigured(cookie);
  await smokeBillingExport(cookie);
  await smokeActivityPage(cookie);
  await smokeUsageExport(cookie);
  await smokePresetSessionManagement(cookie);

  await withSmokeManagementKey(
    cookie,
    async ({ plaintextKey: managementKey }) => {
      await smokeOpenRouterAdjacentApis(managementKey);
      await smokeBillingStatusManagementApi(managementKey);
      await smokeBillingLedgerManagementApi(managementKey);
      await smokeBillingSettingsManagementApi(managementKey);
      await smokeBillingGuardrailsManagementApi(managementKey);
      await smokeBillingInvestigationManagementApi(managementKey);
      await smokeBillingReceiptsManagementApi(managementKey);
      await smokeBillingExportManagementApi(managementKey);
      await smokeDatasetExportsApi(managementKey);
      await smokeCreditsSummaryApi(managementKey);
      await smokeRequestValidationAliasesApi(managementKey);
      await smokeApiKeyAuditApi(managementKey);
      await smokeApiKeyModelAllowlistApi(managementKey);
      await smokeUserModelCatalogApi(managementKey);
      await smokeByokManagementApi(managementKey);
      await smokeControlPlanePaginationApi(managementKey);
      await smokeGuardrailManagementApi(managementKey);
      await smokeObservabilityDestinationManagementApi(managementKey);
      await smokeWorkspaceManagementApi(managementKey);
      await smokeControlPlaneErrorSemanticsApi(managementKey);
      const preset = await createSmokePreset(managementKey, options.chatModel);
      await smokePresetManagementApi(managementKey, preset, options.chatModel);
      await smokePresetDetailPage(cookie, preset);
    },
  );
}

async function smokeBillingLedgerManagementApi(managementKey: string) {
  const response = await fetch(
    `${baseUrl}/api/billing/ledger?type=all&start_date=2020-01-01&end_date=2999-12-31&limit=5&offset=0`,
    {
      headers: { authorization: `Bearer ${managementKey}` },
    },
  );
  assert(
    response.ok,
    `/api/billing/ledger management key returned ${response.status}`,
  );

  const body = (await response.json()) as {
    account_user_id?: unknown;
    actor_api_key_id?: unknown;
    auth_type?: unknown;
    data?: Array<Record<string, unknown>>;
    end_date?: unknown;
    links?: {
      alerts?: unknown;
      csv?: unknown;
      export_csv?: unknown;
      export_json?: unknown;
      guardrails?: unknown;
      markdown_report?: unknown;
      next?: unknown;
      previous?: unknown;
      receipts?: unknown;
      self?: unknown;
      settings?: unknown;
    };
    object?: unknown;
    start_date?: unknown;
  };
  assert(
    body.object === "list" &&
      body.auth_type === "management_key" &&
      typeof body.account_user_id === "string" &&
      typeof body.actor_api_key_id === "string" &&
      typeof body.start_date === "string" &&
      typeof body.end_date === "string" &&
      typeof body.links?.self === "string" &&
      body.links.self.includes("type=all") &&
      body.links.self.includes("limit=5") &&
      typeof body.links?.alerts === "string" &&
      body.links.alerts.includes("follow_up=true") &&
      typeof body.links?.csv === "string" &&
      body.links.csv.includes("type=all") &&
      body.links.csv.includes("limit=5") &&
      body.links.csv.includes("format=csv") &&
      body.links.guardrails === "/api/billing/guardrails" &&
      typeof body.links?.markdown_report === "string" &&
      body.links.markdown_report.includes("/api/billing/investigation") &&
      body.links.markdown_report.includes("format=markdown") &&
      body.links.markdown_report.includes("receipt_evidence_status=all") &&
      body.links.markdown_report.includes("receipt_support_action=all") &&
      typeof body.links?.export_csv === "string" &&
      body.links.export_csv.includes("format=csv") &&
      typeof body.links?.export_json === "string" &&
      body.links.export_json.includes("format=json") &&
      typeof body.links?.receipts === "string" &&
      body.links.receipts.includes("/api/billing/receipts") &&
      body.links.settings === "/api/billing/settings" &&
      body.links.previous === null &&
      (typeof body.links.next === "string" || body.links.next === null) &&
      Array.isArray(body.data) &&
      body.data.every(
        (row) =>
          typeof row.receipt_evidence_status === "string" &&
          typeof row.receipt_support_action === "string" &&
          typeof row.receipt_support_action_href === "string" &&
          typeof row.receipt_support_report_href === "string" &&
          row.receipt_support_report_href.includes("format=markdown") &&
          typeof row.receipt_reconciliation_href === "string" &&
          row.resolve_href === row.receipt_support_action_href,
      ),
    "/api/billing/ledger management key did not return the admin ledger envelope",
  );

  const csvResponse = await fetch(
    `${baseUrl}/api/billing/ledger?type=all&start_date=2020-01-01&end_date=2999-12-31&limit=5&offset=0&format=csv`,
    {
      headers: { authorization: `Bearer ${managementKey}` },
    },
  );
  assert(
    csvResponse.ok,
    `/api/billing/ledger?format=csv management key returned ${csvResponse.status}`,
  );
  assert(
    csvResponse.headers.get("content-type")?.includes("text/csv"),
    "/api/billing/ledger?format=csv did not return CSV",
  );
  const csv = await csvResponse.text();
  assert(
    csv.startsWith(
      "id,type,amount_micro_usd,balance_after_micro_usd,description,external_id,stripe_checkout_session_id,stripe_invoice_id,stripe_payment_intent_id,stripe_receipt_url,receipt_evidence_status,receipt_support_action,receipt_support_action_href,receipt_support_report_href,receipt_reconciliation_href,resolve_href,created_at",
    ),
    "/api/billing/ledger?format=csv did not return the expected ledger CSV header",
  );
}

async function smokeBillingStatusManagementApi(managementKey: string) {
  const response = await fetch(`${baseUrl}/api/billing/status`, {
    headers: { authorization: `Bearer ${managementKey}` },
  });
  assert(
    response.ok,
    `/api/billing/status management key returned ${response.status}`,
  );

  const body = (await response.json()) as {
    accountUserId?: unknown;
    actorApiKeyId?: unknown;
    authType?: unknown;
    configured?: unknown;
    links?: {
      self?: unknown;
      status?: unknown;
      auto_top_up_attempt?: unknown;
      checkout?: unknown;
      guardrails?: unknown;
      settings?: unknown;
    };
    paymentMethodConfigured?: unknown;
    readiness?: {
      actionHref?: unknown;
      blockers?: unknown;
      code?: unknown;
      tone?: unknown;
    };
    stripeCheckoutConfigured?: unknown;
    stripeCustomerConfigured?: unknown;
    stripeSubscriptionConfigured?: unknown;
  };

  assert(
    body.authType === "management_key" &&
      typeof body.actorApiKeyId === "string" &&
      typeof body.accountUserId === "string" &&
      typeof body.configured === "boolean" &&
      typeof body.paymentMethodConfigured === "boolean" &&
      typeof body.readiness?.actionHref === "string" &&
      Array.isArray(body.readiness.blockers) &&
      typeof body.readiness.code === "string" &&
      typeof body.readiness.tone === "string" &&
      typeof body.stripeCheckoutConfigured === "boolean" &&
      typeof body.stripeCustomerConfigured === "boolean" &&
      typeof body.stripeSubscriptionConfigured === "boolean" &&
      body.links?.self === "/api/billing/status" &&
      body.links.status === "/api/billing/status" &&
      body.links.auto_top_up_attempt === "/api/billing/auto-top-up/attempt" &&
      body.links.checkout === "/api/billing/checkout" &&
      body.links.guardrails === "/api/billing/guardrails" &&
      body.links.settings === "/api/billing/settings",
    "/api/billing/status management key did not return the billing status control envelope",
  );
}

async function smokeBillingSettingsManagementApi(managementKey: string) {
  const response = await fetch(`${baseUrl}/api/billing/settings`, {
    headers: { authorization: `Bearer ${managementKey}` },
  });
  assert(
    response.ok,
    `/api/billing/settings management key returned ${response.status}`,
  );

  const body = (await response.json()) as {
    accountUserId?: unknown;
    actorApiKeyId?: unknown;
    authType?: unknown;
    autoTopUpAmountMicroUsd?: unknown;
    autoTopUpConfigured?: unknown;
    autoTopUpEnabled?: unknown;
    autoTopUpLastAttempt?: {
      currentStatus?: unknown;
      paymentMethodConfigured?: unknown;
      requiresSupportFollowUp?: unknown;
      supportAction?: unknown;
      supportActionHref?: unknown;
    };
    autoTopUpReadiness?: unknown;
    autoTopUpRecoveryPath?: unknown;
    autoTopUpRecoveryRequired?: unknown;
    isLowBalance?: unknown;
    links?: {
      alerts?: unknown;
      auto_top_up_attempt?: unknown;
      billing_console?: unknown;
      checkout?: unknown;
      export_csv?: unknown;
      export_json?: unknown;
      guardrails?: unknown;
      investigation?: unknown;
      ledger?: unknown;
      payment_method_setup?: unknown;
      receipts?: unknown;
      self?: unknown;
      support_report?: unknown;
    };
    lowBalanceAlertMicroUsd?: unknown;
    paymentMethodConfigured?: unknown;
    paymentMethodConfiguredAt?: unknown;
    stripeCheckoutConfigured?: unknown;
    topUpRequiredToThresholdMicroUsd?: unknown;
    topUpRequiredToThresholdUsd?: unknown;
  };
  assert(
    body.authType === "management_key" &&
      typeof body.accountUserId === "string" &&
      typeof body.actorApiKeyId === "string" &&
      typeof body.links?.self === "string" &&
      body.links.self === "/api/billing/settings" &&
      typeof body.links?.billing_console === "string" &&
      typeof body.links?.checkout === "string" &&
      typeof body.links?.alerts === "string" &&
      body.links.alerts.includes("follow_up=true") &&
      body.links.auto_top_up_attempt === "/api/billing/auto-top-up/attempt" &&
      typeof body.links?.export_csv === "string" &&
      body.links.export_csv.includes("format=csv") &&
      typeof body.links?.export_json === "string" &&
      body.links.export_json.includes("format=json") &&
      typeof body.links?.guardrails === "string" &&
      typeof body.links?.investigation === "string" &&
      body.links.investigation.includes("escalation=follow_up") &&
      typeof body.links?.ledger === "string" &&
      body.links.ledger.includes("/api/billing/ledger") &&
      body.links.payment_method_setup === "/api/billing/payment-method/setup" &&
      typeof body.links?.receipts === "string" &&
      body.links.receipts.includes("/api/billing/receipts") &&
      typeof body.links?.support_report === "string" &&
      body.links.support_report.includes("format=markdown") &&
      typeof body.lowBalanceAlertMicroUsd === "number" &&
      typeof body.autoTopUpAmountMicroUsd === "number" &&
      typeof body.autoTopUpEnabled === "boolean" &&
      typeof body.autoTopUpConfigured === "boolean" &&
      typeof body.autoTopUpLastAttempt?.currentStatus === "string" &&
      typeof body.autoTopUpLastAttempt.paymentMethodConfigured === "boolean" &&
      typeof body.autoTopUpLastAttempt.requiresSupportFollowUp === "boolean" &&
      typeof body.autoTopUpLastAttempt.supportAction === "string" &&
      typeof body.autoTopUpLastAttempt.supportActionHref === "string" &&
      typeof body.autoTopUpReadiness === "string" &&
      typeof body.autoTopUpRecoveryPath === "string" &&
      typeof body.autoTopUpRecoveryRequired === "boolean" &&
      typeof body.isLowBalance === "boolean" &&
      typeof body.paymentMethodConfigured === "boolean" &&
      (typeof body.paymentMethodConfiguredAt === "string" ||
        body.paymentMethodConfiguredAt === null) &&
      typeof body.stripeCheckoutConfigured === "boolean" &&
      typeof body.topUpRequiredToThresholdMicroUsd === "number" &&
      typeof body.topUpRequiredToThresholdUsd === "number",
    "/api/billing/settings management key did not return the billing controls envelope",
  );
}

async function smokeBillingGuardrailsManagementApi(managementKey: string) {
  const response = await fetch(`${baseUrl}/api/billing/guardrails`, {
    headers: { authorization: `Bearer ${managementKey}` },
  });
  assert(
    response.ok,
    `/api/billing/guardrails management key returned ${response.status}`,
  );

  const body = (await response.json()) as {
    account_user_id?: unknown;
    actor_api_key_id?: unknown;
    auth_type?: unknown;
    auto_top_up?: {
      blocker_reason?: unknown;
      current_status?: unknown;
      last_attempt_at?: unknown;
      last_attempt_error_code?: unknown;
      last_attempt_reason?: unknown;
      last_attempt_stripe_status?: unknown;
      payment_method_configured?: unknown;
      requires_support_follow_up?: unknown;
      stripe_configured?: unknown;
      support_action?: unknown;
      support_action_href?: unknown;
    };
    key_limits?: unknown;
    paid_usage_readiness?: {
      actionHref?: unknown;
      blockers?: unknown;
      code?: unknown;
      tone?: unknown;
    };
    links?: {
      activity_guardrails?: unknown;
      alerts?: unknown;
      auto_top_up_attempt?: unknown;
      billing_console?: unknown;
      export_csv?: unknown;
      export_json?: unknown;
      investigation?: unknown;
      ledger?: unknown;
      payment_method_setup?: unknown;
      receipts?: unknown;
      self?: unknown;
      settings?: unknown;
      support_report?: unknown;
    };
    object?: unknown;
  };
  assert(
    body.object === "billing.guardrails" &&
      body.auth_type === "management_key" &&
      typeof body.account_user_id === "string" &&
      typeof body.actor_api_key_id === "string" &&
      typeof body.links?.self === "string" &&
      body.links.self === "/api/billing/guardrails" &&
      typeof body.links?.settings === "string" &&
      typeof body.links?.alerts === "string" &&
      body.links.alerts.includes("follow_up=true") &&
      typeof body.links?.investigation === "string" &&
      body.links.investigation.includes("escalation=follow_up") &&
      typeof body.links?.export_csv === "string" &&
      body.links.export_csv.includes("format=csv") &&
      typeof body.links?.export_json === "string" &&
      body.links.export_json.includes("format=json") &&
      typeof body.links?.ledger === "string" &&
      typeof body.links?.receipts === "string" &&
      body.links.receipts.includes("/api/billing/receipts") &&
      typeof body.links?.support_report === "string" &&
      body.links.support_report.includes("format=markdown") &&
      body.links.auto_top_up_attempt === "/api/billing/auto-top-up/attempt" &&
      body.links.payment_method_setup === "/api/billing/payment-method/setup" &&
      typeof body.links?.activity_guardrails === "string" &&
      typeof body.auto_top_up?.current_status === "string" &&
      (typeof body.auto_top_up.blocker_reason === "string" ||
        body.auto_top_up.blocker_reason === null) &&
      (typeof body.auto_top_up.last_attempt_at === "string" ||
        body.auto_top_up.last_attempt_at === null) &&
      (typeof body.auto_top_up.last_attempt_error_code === "string" ||
        body.auto_top_up.last_attempt_error_code === null) &&
      (typeof body.auto_top_up.last_attempt_reason === "string" ||
        body.auto_top_up.last_attempt_reason === null) &&
      (typeof body.auto_top_up.last_attempt_stripe_status === "string" ||
        body.auto_top_up.last_attempt_stripe_status === null) &&
      typeof body.auto_top_up.payment_method_configured === "boolean" &&
      typeof body.auto_top_up.requires_support_follow_up === "boolean" &&
      typeof body.auto_top_up.stripe_configured === "boolean" &&
      typeof body.auto_top_up.support_action === "string" &&
      typeof body.auto_top_up.support_action_href === "string" &&
      typeof body.paid_usage_readiness?.actionHref === "string" &&
      Array.isArray(body.paid_usage_readiness.blockers) &&
      typeof body.paid_usage_readiness.code === "string" &&
      typeof body.paid_usage_readiness.tone === "string" &&
      ["ready", "warning"].includes(body.paid_usage_readiness.tone) &&
      Array.isArray(body.key_limits),
    "/api/billing/guardrails management key did not return guardrail visibility",
  );

  const alertsResponse = await fetch(
    `${baseUrl}/api/billing/alerts?severity=warning&code=all&api_key_id=all&follow_up=true&limit=2&offset=0`,
    {
      headers: { authorization: `Bearer ${managementKey}` },
    },
  );
  assert(
    alertsResponse.ok,
    `/api/billing/alerts management key returned ${alertsResponse.status}`,
  );
  const alertsBody = (await alertsResponse.json()) as {
    account_user_id?: unknown;
    actor_api_key_id?: unknown;
    auth_type?: unknown;
    code_filter?: unknown;
    data?: Array<Record<string, unknown>>;
    follow_up_filter?: unknown;
    has_more?: unknown;
    limit?: unknown;
    links?: {
      all_follow_up_reasons?: unknown;
      all_support_actions?: unknown;
      csv?: unknown;
      export_json?: unknown;
      follow_up_queue?: unknown;
      guardrails?: unknown;
      json?: unknown;
      markdown_report?: unknown;
      next?: unknown;
      previous?: unknown;
      receipts?: unknown;
      self?: unknown;
      settings?: unknown;
    };
    object?: unknown;
    offset?: unknown;
    page_info?: {
      current_page?: unknown;
      range_end?: unknown;
      range_start?: unknown;
      remaining?: unknown;
      total_pages?: unknown;
    };
    severity_filter?: unknown;
    summary?: {
      filtered_alerts?: unknown;
      page_remaining?: unknown;
      returned_alerts?: unknown;
      support_follow_up_alerts?: unknown;
      total_alerts?: unknown;
      warning_alerts?: unknown;
    };
    support_follow_up_by_code?: Array<Record<string, unknown>>;
    support_follow_up_by_action?: Array<Record<string, unknown>>;
    support_follow_up_total?: unknown;
    support_action_filter?: unknown;
    total?: unknown;
  };
  assert(
    alertsBody.object === "list" &&
      alertsBody.auth_type === "management_key" &&
      typeof alertsBody.account_user_id === "string" &&
      typeof alertsBody.actor_api_key_id === "string" &&
      Array.isArray(alertsBody.data) &&
      alertsBody.data.every(
        (alert) =>
          typeof alert.code === "string" &&
          typeof alert.alert_href === "string" &&
          typeof alert.requires_support_follow_up === "boolean" &&
          typeof alert.support_action === "string" &&
          typeof alert.support_action_href === "string" &&
          alert.resolve_href === alert.support_action_href,
      ) &&
      alertsBody.code_filter === null &&
      alertsBody.follow_up_filter === true &&
      typeof alertsBody.links?.self === "string" &&
      alertsBody.links.self.includes("follow_up=true") &&
      typeof alertsBody.links?.csv === "string" &&
      alertsBody.links.csv.includes("format=csv") &&
      alertsBody.links.csv.includes("follow_up=true") &&
      typeof alertsBody.links?.json === "string" &&
      alertsBody.links.json.includes("format=json") &&
      alertsBody.links.json.includes("follow_up=true") &&
      typeof alertsBody.links?.export_json === "string" &&
      alertsBody.links.export_json.includes("format=json") &&
      alertsBody.links.guardrails === "/api/billing/guardrails" &&
      typeof alertsBody.links?.receipts === "string" &&
      alertsBody.links.receipts.includes("/api/billing/receipts") &&
      alertsBody.links.settings === "/api/billing/settings" &&
      typeof alertsBody.links?.markdown_report === "string" &&
      alertsBody.links.markdown_report.includes("/api/billing/investigation") &&
      alertsBody.links.markdown_report.includes("format=markdown") &&
      alertsBody.links.markdown_report.includes("escalation=follow_up") &&
      alertsBody.links.markdown_report.includes("severity=warning") &&
      alertsBody.links.markdown_report.includes("support_action=all") &&
      (typeof alertsBody.links.next === "string" ||
        alertsBody.links.next === null) &&
      alertsBody.links.previous === null &&
      typeof alertsBody.links?.follow_up_queue === "string" &&
      alertsBody.links.follow_up_queue.includes("follow_up=true") &&
      typeof alertsBody.links?.all_follow_up_reasons === "string" &&
      alertsBody.links.all_follow_up_reasons.includes("severity=all") &&
      alertsBody.links.all_follow_up_reasons.includes("follow_up=true") &&
      typeof alertsBody.links?.all_support_actions === "string" &&
      alertsBody.links.all_support_actions.includes("support_action=all") &&
      typeof alertsBody.page_info?.current_page === "number" &&
      (typeof alertsBody.page_info.range_end === "number" ||
        alertsBody.page_info.range_end === null) &&
      (typeof alertsBody.page_info.range_start === "number" ||
        alertsBody.page_info.range_start === null) &&
      typeof alertsBody.page_info.remaining === "number" &&
      typeof alertsBody.page_info.total_pages === "number" &&
      typeof alertsBody.summary?.filtered_alerts === "number" &&
      typeof alertsBody.summary.page_remaining === "number" &&
      typeof alertsBody.summary.returned_alerts === "number" &&
      typeof alertsBody.summary.support_follow_up_alerts === "number" &&
      typeof alertsBody.summary.total_alerts === "number" &&
      typeof alertsBody.summary.warning_alerts === "number" &&
      Array.isArray(alertsBody.support_follow_up_by_code) &&
      alertsBody.support_follow_up_by_code.every(
        (item) =>
          typeof item.code === "string" &&
          typeof item.count === "number" &&
          typeof item.csv_href === "string" &&
          item.csv_href.includes("format=csv") &&
          typeof item.queue_href === "string" &&
          item.queue_href.includes("follow_up=true"),
      ) &&
      Array.isArray(alertsBody.support_follow_up_by_action) &&
      alertsBody.support_follow_up_by_action.every(
        (item) =>
          typeof item.support_action === "string" &&
          typeof item.count === "number" &&
          typeof item.csv_href === "string" &&
          item.csv_href.includes("format=csv") &&
          item.csv_href.includes("support_action=") &&
          typeof item.queue_href === "string" &&
          item.queue_href.includes("support_action="),
      ) &&
      typeof alertsBody.support_follow_up_total === "number" &&
      alertsBody.support_action_filter === null &&
      alertsBody.limit === 2 &&
      alertsBody.offset === 0 &&
      alertsBody.severity_filter === "warning" &&
      typeof alertsBody.total === "number" &&
      typeof alertsBody.has_more === "boolean",
    "/api/billing/alerts management key did not return paginated guardrail alerts",
  );

  const invalidAlertSupportActionResponse = await fetch(
    `${baseUrl}/api/billing/alerts?support_action=typo_paid_usage_action`,
    {
      headers: { authorization: `Bearer ${managementKey}` },
    },
  );
  const invalidAlertSupportActionBody =
    (await invalidAlertSupportActionResponse.json()) as {
      error?: { code?: unknown; message?: unknown };
    };
  assert(
    invalidAlertSupportActionResponse.status === 400 &&
      invalidAlertSupportActionBody.error?.code ===
        "invalid_billing_support_action_filter" &&
      typeof invalidAlertSupportActionBody.error.message === "string" &&
      invalidAlertSupportActionBody.error.message.includes("review_budget") &&
      invalidAlertSupportActionBody.error.message.includes(
        "setup_payment_method",
      ),
    "/api/billing/alerts did not reject an unknown support_action",
  );

  const alertsCsvResponse = await fetch(
    `${baseUrl}/api/billing/alerts?severity=warning&follow_up=true&limit=2&offset=0&format=csv`,
    {
      headers: { authorization: `Bearer ${managementKey}` },
    },
  );
  assert(
    alertsCsvResponse.ok,
    `/api/billing/alerts?format=csv management key returned ${alertsCsvResponse.status}`,
  );
  assert(
    alertsCsvResponse.headers.get("content-type")?.includes("text/csv"),
    "/api/billing/alerts?format=csv did not return CSV",
  );
  assert(
    alertsCsvResponse.headers
      .get("content-disposition")
      ?.includes("ai-gateway-billing-alerts-"),
    "/api/billing/alerts?format=csv did not return a billing alerts filename",
  );
  const alertsCsv = await alertsCsvResponse.text();
  assert(
    alertsCsv.startsWith(
      "id,type,code,severity,requires_support_follow_up,message,action,href,support_action,support_action_href,resolve_href,alert_href,api_key_id,api_key_name,activity_href",
    ),
    "/api/billing/alerts?format=csv did not return the expected alerts CSV header",
  );
}

async function smokeBillingInvestigationManagementApi(managementKey: string) {
  const response = await fetch(
    `${baseUrl}/api/billing/investigation?severity=all&escalation=follow_up&limit=3`,
    {
      headers: { authorization: `Bearer ${managementKey}` },
    },
  );
  assert(
    response.ok,
    `/api/billing/investigation management key returned ${response.status}`,
  );

  const body = (await response.json()) as {
    account_user_id?: unknown;
    actor_api_key_id?: unknown;
    alert_severity_filter?: unknown;
    alert_support_action_filter?: unknown;
    receipt_evidence_status_filter?: unknown;
    receipt_support_action_filter?: unknown;
    escalation_filter?: unknown;
    escalation_level?: unknown;
    alerts?: { data?: unknown; object?: unknown; total?: unknown };
    auth_type?: unknown;
    guardrails?: { object?: unknown };
    limit?: unknown;
    links?: {
      alert_follow_up_queue?: unknown;
      follow_up_queue?: unknown;
      ledger?: unknown;
      ledger_csv?: unknown;
      paid_usage_all_queue?: unknown;
      paid_usage_all_queue_csv?: unknown;
      paid_usage_all_queue_report?: unknown;
      receipts?: unknown;
      receipts_csv?: unknown;
      receipt_all_queue?: unknown;
      receipt_ledger_review_queue?: unknown;
      receipt_linked_queue?: unknown;
      receipt_reconciliation_queue?: unknown;
      alert_follow_up_csv?: unknown;
      alerts?: unknown;
      alerts_csv?: unknown;
      export_csv?: unknown;
      export_json?: unknown;
      markdown_report?: unknown;
      self?: unknown;
    };
    next_actions?: Array<Record<string, unknown>>;
    object?: unknown;
    recent_ledger?: { data?: unknown; object?: unknown };
    recent_receipts?: { data?: unknown; object?: unknown };
    matches_escalation_filter?: unknown;
    receipt_support_queue?: {
      csv_href?: unknown;
      name?: unknown;
      object?: unknown;
      queue_href?: unknown;
      receipt_evidence_status?: unknown;
      receipt_support_action?: unknown;
      report_href?: unknown;
      resolve_href?: unknown;
      requires_support_follow_up?: unknown;
      selected?: unknown;
      suggested_next_action?: unknown;
    };
    paid_usage_support_queue?: {
      action_href?: unknown;
      count?: unknown;
      csv_href?: unknown;
      name?: unknown;
      object?: unknown;
      queue_href?: unknown;
      reason?: unknown;
      report_href?: unknown;
      resolve_href?: unknown;
      selected?: unknown;
      suggested_next_action?: unknown;
      support_action?: unknown;
    };
    requires_support_follow_up?: unknown;
    summary?: {
      auto_top_up?: {
        blocker_reason?: unknown;
        current_status?: unknown;
        last_attempt_at?: unknown;
        last_attempt_error_code?: unknown;
        last_attempt_reason?: unknown;
        last_attempt_stripe_status?: unknown;
        payment_method_configured?: unknown;
        requires_support_follow_up?: unknown;
        support_action?: unknown;
        support_action_href?: unknown;
      };
      escalation?: { href?: unknown; level?: unknown; reason?: unknown };
      blocked_budget_keys?: unknown;
      key_risk?: unknown;
      key_risk_queue?: Record<string, unknown>;
      key_support_queues?: unknown;
      paid_usage_readiness?: {
        actionHref?: unknown;
        blockers?: unknown;
        code?: unknown;
        tone?: unknown;
      };
      paid_usage_support_queues?: unknown;
      receipt_evidence?: {
        by_status?: unknown;
        by_support_action?: unknown;
        links?: {
          all?: unknown;
          by_status?: unknown;
          by_support_action?: unknown;
        };
        pending_support_action_count?: unknown;
        total?: unknown;
      };
      receipt_support_queue_manifest?: unknown;
      recent_ledger_entries?: unknown;
      recent_receipts?: unknown;
      support_follow_up_alerts?: unknown;
      wallet?: unknown;
      warning_alerts?: unknown;
    };
  };
  assert(
    body.object === "billing.investigation" &&
      body.auth_type === "management_key" &&
      typeof body.account_user_id === "string" &&
      typeof body.actor_api_key_id === "string" &&
      body.alert_severity_filter === "all" &&
      body.alert_support_action_filter === "all" &&
      body.receipt_evidence_status_filter === "all" &&
      body.receipt_support_action_filter === "all" &&
      body.escalation_filter === "follow_up" &&
      typeof body.escalation_level === "string" &&
      typeof body.matches_escalation_filter === "boolean" &&
      typeof body.requires_support_follow_up === "boolean" &&
      body.receipt_support_queue?.object ===
        "billing.investigation_receipt_support_queue" &&
      body.receipt_support_queue.selected === false &&
      body.receipt_support_queue.name === "all_receipts" &&
      body.receipt_support_queue.receipt_evidence_status === null &&
      body.receipt_support_queue.receipt_support_action === null &&
      typeof body.receipt_support_queue.requires_support_follow_up ===
        "boolean" &&
      body.receipt_support_queue.suggested_next_action ===
        "review_receipt_queue" &&
      typeof body.receipt_support_queue.queue_href === "string" &&
      body.receipt_support_queue.queue_href.includes("/api/billing/receipts") &&
      typeof body.receipt_support_queue.csv_href === "string" &&
      body.receipt_support_queue.csv_href.includes("format=csv") &&
      body.receipt_support_queue.resolve_href ===
        body.receipt_support_queue.queue_href &&
      typeof body.receipt_support_queue.report_href === "string" &&
      body.receipt_support_queue.report_href.includes("format=markdown") &&
      body.paid_usage_support_queue?.object ===
        "billing.investigation_paid_usage_support_queue" &&
      body.paid_usage_support_queue.selected === false &&
      body.paid_usage_support_queue.name === "all_paid_usage_support_queues" &&
      body.paid_usage_support_queue.support_action === null &&
      body.paid_usage_support_queue.reason === null &&
      typeof body.paid_usage_support_queue.count === "number" &&
      body.paid_usage_support_queue.suggested_next_action ===
        "review_paid_usage_support_queues" &&
      body.paid_usage_support_queue.action_href === "/billing" &&
      body.paid_usage_support_queue.resolve_href ===
        body.paid_usage_support_queue.action_href &&
      typeof body.paid_usage_support_queue.queue_href === "string" &&
      body.paid_usage_support_queue.queue_href.includes("follow_up=true") &&
      typeof body.paid_usage_support_queue.csv_href === "string" &&
      body.paid_usage_support_queue.csv_href.includes("format=csv") &&
      typeof body.paid_usage_support_queue.report_href === "string" &&
      body.paid_usage_support_queue.report_href.includes("format=markdown") &&
      body.limit === 3 &&
      body.guardrails?.object === "billing.guardrails" &&
      body.alerts?.object === "list" &&
      body.recent_ledger?.object === "list" &&
      body.recent_receipts?.object === "list" &&
      Array.isArray(body.recent_ledger.data) &&
      Array.isArray(body.recent_receipts.data) &&
      Array.isArray(body.next_actions) &&
      body.next_actions.every(
        (action) =>
          typeof action.code === "string" &&
          typeof action.action === "string" &&
          typeof action.alert_href === "string",
      ) &&
      typeof body.summary?.escalation?.level === "string" &&
      typeof body.summary.escalation.reason === "string" &&
      typeof body.summary.escalation.href === "string" &&
      typeof body.summary.paid_usage_readiness?.actionHref === "string" &&
      Array.isArray(body.summary.paid_usage_readiness.blockers) &&
      typeof body.summary.paid_usage_readiness.code === "string" &&
      typeof body.summary.paid_usage_readiness.tone === "string" &&
      ["ready", "warning"].includes(body.summary.paid_usage_readiness.tone) &&
      body.summary.key_risk_queue?.object === "billing.key_risk_queue" &&
      typeof body.summary.key_risk_queue.count === "number" &&
      typeof body.summary.key_risk_queue.queue_href === "string" &&
      typeof body.summary.key_risk_queue.remediation_plan === "object" &&
      body.summary.key_risk_queue.remediation_plan !== null &&
      (
        body.summary.key_risk_queue.remediation_plan as {
          object?: unknown;
        }
      ).object === "billing.key_risk_remediation_plan" &&
      (
        body.summary.key_risk_queue.remediation_plan as {
          dry_run?: unknown;
        }
      ).dry_run === true &&
      Array.isArray(
        (
          body.summary.key_risk_queue.remediation_plan as {
            patch_requests?: unknown;
          }
        ).patch_requests,
      ) &&
      Array.isArray(body.summary.key_support_queues) &&
      body.summary.key_support_queues.length === 3 &&
      body.summary.key_support_queues.every(
        (queue) =>
          typeof queue === "object" &&
          queue !== null &&
          (queue as { object?: unknown }).object ===
            "billing.key_support_queue" &&
          typeof (queue as { action?: unknown }).action === "string" &&
          typeof (queue as { reason?: unknown }).reason === "string" &&
          typeof (queue as { count?: unknown }).count === "number" &&
          (queue as { resolve_href?: unknown }).resolve_href ===
            (queue as { action_href?: unknown }).action_href &&
          typeof (queue as { queue_href?: unknown }).queue_href === "string" &&
          typeof (queue as { key_risk_href?: unknown }).key_risk_href ===
            "string" &&
          ((queue as { key_risk_href?: string }).key_risk_href ?? "").includes(
            "/api/billing/guardrails",
          ) &&
          typeof (queue as { csv_href?: unknown }).csv_href === "string" &&
          typeof (queue as { report_href?: unknown }).report_href === "string",
      ) &&
      Array.isArray(body.summary.paid_usage_support_queues) &&
      body.summary.paid_usage_support_queues.length === 3 &&
      body.summary.paid_usage_support_queues.every(
        (queue) =>
          typeof queue === "object" &&
          queue !== null &&
          (queue as { object?: unknown }).object ===
            "billing.paid_usage_support_queue" &&
          typeof (queue as { action?: unknown }).action === "string" &&
          typeof (queue as { reason?: unknown }).reason === "string" &&
          typeof (queue as { count?: unknown }).count === "number" &&
          typeof (queue as { action_href?: unknown }).action_href ===
            "string" &&
          (queue as { resolve_href?: unknown }).resolve_href ===
            (queue as { action_href?: unknown }).action_href &&
          typeof (queue as { queue_href?: unknown }).queue_href === "string" &&
          typeof (queue as { csv_href?: unknown }).csv_href === "string" &&
          typeof (queue as { report_href?: unknown }).report_href ===
            "string" &&
          (queue as { queue_href: string }).queue_href.includes(
            "support_action=",
          ) &&
          (queue as { csv_href: string }).csv_href.includes("format=csv") &&
          (queue as { report_href: string }).report_href.includes(
            "format=markdown",
          ),
      ) &&
      body.summary.paid_usage_support_queues.some(
        (queue) =>
          typeof queue === "object" &&
          queue !== null &&
          (queue as { action?: unknown }).action === "configure_stripe" &&
          (queue as { reason?: unknown }).reason ===
            "paid_usage_stripe_checkout_missing",
      ) &&
      body.summary.paid_usage_support_queues.some(
        (queue) =>
          typeof queue === "object" &&
          queue !== null &&
          (queue as { action?: unknown }).action === "setup_payment_method" &&
          (queue as { reason?: unknown }).reason ===
            "paid_usage_payment_method_missing",
      ) &&
      body.summary.paid_usage_support_queues.some(
        (queue) =>
          typeof queue === "object" &&
          queue !== null &&
          (queue as { action?: unknown }).action === "top_up_credits" &&
          (queue as { reason?: unknown }).reason ===
            "paid_usage_stripe_customer_missing",
      ) &&
      Array.isArray(body.summary.blocked_budget_keys) &&
      body.summary.blocked_budget_keys.every(
        (key) =>
          typeof key === "object" &&
          key !== null &&
          typeof (key as { href?: unknown }).href === "string",
      ) &&
      typeof body.summary?.auto_top_up?.current_status === "string" &&
      (typeof body.summary.auto_top_up.blocker_reason === "string" ||
        body.summary.auto_top_up.blocker_reason === null) &&
      (typeof body.summary.auto_top_up.last_attempt_at === "string" ||
        body.summary.auto_top_up.last_attempt_at === null) &&
      (typeof body.summary.auto_top_up.last_attempt_error_code === "string" ||
        body.summary.auto_top_up.last_attempt_error_code === null) &&
      (typeof body.summary.auto_top_up.last_attempt_reason === "string" ||
        body.summary.auto_top_up.last_attempt_reason === null) &&
      (typeof body.summary.auto_top_up.last_attempt_stripe_status ===
        "string" ||
        body.summary.auto_top_up.last_attempt_stripe_status === null) &&
      typeof body.summary.auto_top_up.payment_method_configured === "boolean" &&
      typeof body.summary.auto_top_up.requires_support_follow_up ===
        "boolean" &&
      typeof body.summary.auto_top_up.support_action === "string" &&
      typeof body.summary.auto_top_up.support_action_href === "string" &&
      typeof body.summary?.receipt_evidence?.total === "number" &&
      typeof body.summary.receipt_evidence.pending_support_action_count ===
        "number" &&
      typeof body.summary.receipt_evidence.by_status === "object" &&
      body.summary.receipt_evidence.by_status !== null &&
      typeof body.summary.receipt_evidence.by_support_action === "object" &&
      body.summary.receipt_evidence.by_support_action !== null &&
      typeof body.summary.receipt_evidence.links?.by_status === "object" &&
      body.summary.receipt_evidence.links.by_status !== null &&
      typeof body.summary.receipt_evidence.links.by_support_action ===
        "object" &&
      body.summary.receipt_evidence.links.by_support_action !== null &&
      typeof body.summary.receipt_evidence.links.all === "string" &&
      body.summary.receipt_evidence.links.all.includes(
        "receipt_evidence_status=all",
      ) &&
      body.summary.receipt_evidence.links.all.includes(
        "receipt_support_action=all",
      ) &&
      Array.isArray(body.summary.receipt_support_queue_manifest) &&
      body.summary.receipt_support_queue_manifest.length === 4 &&
      body.summary.receipt_support_queue_manifest.some(
        (queue) =>
          typeof queue === "object" &&
          queue !== null &&
          (queue as { name?: unknown }).name === "all_receipts" &&
          (queue as { receipt_support_action?: unknown })
            .receipt_support_action === "all" &&
          (queue as { receipt_evidence_status?: unknown })
            .receipt_evidence_status === "all",
      ) &&
      body.summary.receipt_support_queue_manifest.every(
        (queue) =>
          typeof queue === "object" &&
          queue !== null &&
          (queue as { object?: unknown }).object ===
            "billing.receipt_support_queue_manifest_entry" &&
          typeof (queue as { name?: unknown }).name === "string" &&
          typeof (queue as { receipt_support_action?: unknown })
            .receipt_support_action === "string" &&
          typeof (queue as { receipt_evidence_status?: unknown })
            .receipt_evidence_status === "string" &&
          typeof (queue as { queue_href?: unknown }).queue_href === "string" &&
          typeof (queue as { csv_href?: unknown }).csv_href === "string" &&
          typeof (queue as { report_href?: unknown }).report_href ===
            "string" &&
          (queue as { report_href: string }).report_href.includes(
            "format=markdown",
          ) &&
          (queue as { report_href: string }).report_href.includes(
            "receipt_support_action=",
          ) &&
          (queue as { report_href: string }).report_href.includes(
            "receipt_evidence_status=",
          ),
      ) &&
      typeof body.summary?.warning_alerts === "number" &&
      typeof body.summary.support_follow_up_alerts === "number" &&
      typeof body.summary?.recent_ledger_entries === "number" &&
      typeof body.summary?.recent_receipts === "number" &&
      typeof body.links?.ledger === "string" &&
      body.links.ledger.includes("limit=3") &&
      typeof body.links?.ledger_csv === "string" &&
      body.links.ledger_csv.includes("limit=3") &&
      body.links.ledger_csv.includes("format=csv") &&
      typeof body.links?.receipts === "string" &&
      body.links.receipts.includes("limit=3") &&
      typeof body.links?.receipts_csv === "string" &&
      body.links.receipts_csv.includes("format=csv") &&
      body.links.receipts_csv.includes("limit=3") &&
      typeof body.links?.receipt_all_queue === "string" &&
      body.links.receipt_all_queue.includes("limit=3") &&
      body.links.receipt_all_queue.includes("receipt_evidence_status=all") &&
      body.links.receipt_all_queue.includes("receipt_support_action=all") &&
      typeof body.links?.receipt_reconciliation_queue === "string" &&
      body.links.receipt_reconciliation_queue.includes(
        "receipt_support_action=reconcile_stripe_receipt",
      ) &&
      body.links.receipt_reconciliation_queue.includes("limit=3") &&
      typeof body.links?.receipt_ledger_review_queue === "string" &&
      body.links.receipt_ledger_review_queue.includes(
        "receipt_support_action=review_ledger_receipt",
      ) &&
      body.links.receipt_ledger_review_queue.includes(
        "receipt_evidence_status=ledger_only",
      ) &&
      typeof body.links?.receipt_linked_queue === "string" &&
      body.links.receipt_linked_queue.includes(
        "receipt_support_action=view_stripe_receipt",
      ) &&
      body.links.receipt_linked_queue.includes(
        "receipt_evidence_status=linked",
      ) &&
      typeof body.links?.self === "string" &&
      body.links.self.includes("escalation=follow_up") &&
      body.links.self.includes("limit=3") &&
      body.links.self.includes("support_action=all") &&
      body.links.self.includes("receipt_evidence_status=all") &&
      body.links.self.includes("receipt_support_action=all") &&
      typeof body.links?.markdown_report === "string" &&
      body.links.markdown_report.includes("format=markdown") &&
      body.links.markdown_report.includes("escalation=follow_up") &&
      body.links.markdown_report.includes("support_action=all") &&
      body.links.markdown_report.includes("receipt_evidence_status=all") &&
      body.links.markdown_report.includes("receipt_support_action=all") &&
      typeof body.links?.alerts === "string" &&
      body.links.alerts.includes("support_action=all") &&
      typeof body.links?.alert_follow_up_queue === "string" &&
      body.links.alert_follow_up_queue.includes("follow_up=true") &&
      body.links.alert_follow_up_queue.includes("support_action=all") &&
      typeof body.links?.alert_follow_up_csv === "string" &&
      body.links.alert_follow_up_csv.includes("format=csv") &&
      body.links.alert_follow_up_csv.includes("follow_up=true") &&
      body.links.alert_follow_up_csv.includes("support_action=all") &&
      typeof body.links?.paid_usage_all_queue === "string" &&
      body.links.paid_usage_all_queue.includes("follow_up=true") &&
      body.links.paid_usage_all_queue.includes("support_action=all") &&
      typeof body.links?.paid_usage_all_queue_csv === "string" &&
      body.links.paid_usage_all_queue_csv.includes("format=csv") &&
      body.links.paid_usage_all_queue_csv.includes("support_action=all") &&
      typeof body.links?.paid_usage_all_queue_report === "string" &&
      body.links.paid_usage_all_queue_report.includes("format=markdown") &&
      body.links.paid_usage_all_queue_report.includes("support_action=all") &&
      typeof body.links?.alerts_csv === "string" &&
      body.links.alerts_csv.includes("format=csv") &&
      body.links.alerts_csv.includes("support_action=all") &&
      typeof body.links?.follow_up_queue === "string" &&
      body.links.follow_up_queue.includes("escalation=follow_up") &&
      body.links.follow_up_queue.includes("support_action=all") &&
      typeof body.links?.export_csv === "string" &&
      body.links.export_csv.includes("format=csv") &&
      typeof body.links?.export_json === "string" &&
      body.links.export_json.includes("format=json"),
    "/api/billing/investigation management key did not return the support snapshot envelope",
  );

  const receiptFilteredResponse = await fetch(
    `${baseUrl}/api/billing/investigation?receipt_support_action=review_ledger_receipt&receipt_evidence_status=ledger_only&limit=2`,
    {
      headers: { authorization: `Bearer ${managementKey}` },
    },
  );
  assert(
    receiptFilteredResponse.ok,
    `/api/billing/investigation receipt filter returned ${receiptFilteredResponse.status}`,
  );
  const receiptFilteredBody = (await receiptFilteredResponse.json()) as {
    links?: { self?: unknown };
    next_actions?: Array<Record<string, unknown>>;
    receipt_evidence_status_filter?: unknown;
    receipt_support_queue?: {
      queue_href?: unknown;
      receipt_evidence_status?: unknown;
      receipt_support_action?: unknown;
      report_href?: unknown;
      resolve_href?: unknown;
      requires_support_follow_up?: unknown;
      selected?: unknown;
      suggested_next_action?: unknown;
    };
    receipt_support_action_filter?: unknown;
    recent_receipts?: { data?: unknown };
  };
  assert(
    receiptFilteredBody.receipt_evidence_status_filter === "ledger_only" &&
      receiptFilteredBody.receipt_support_action_filter ===
        "review_ledger_receipt" &&
      typeof receiptFilteredBody.links?.self === "string" &&
      receiptFilteredBody.links.self.includes(
        "receipt_evidence_status=ledger_only",
      ) &&
      receiptFilteredBody.links.self.includes(
        "receipt_support_action=review_ledger_receipt",
      ) &&
      receiptFilteredBody.receipt_support_queue?.selected === true &&
      receiptFilteredBody.receipt_support_queue.receipt_evidence_status ===
        "ledger_only" &&
      receiptFilteredBody.receipt_support_queue.receipt_support_action ===
        "review_ledger_receipt" &&
      receiptFilteredBody.receipt_support_queue.requires_support_follow_up ===
        true &&
      receiptFilteredBody.receipt_support_queue.suggested_next_action ===
        "review_ledger_receipt" &&
      typeof receiptFilteredBody.receipt_support_queue.queue_href ===
        "string" &&
      receiptFilteredBody.receipt_support_queue.queue_href.includes(
        "receipt_evidence_status=ledger_only",
      ) &&
      receiptFilteredBody.receipt_support_queue.resolve_href ===
        receiptFilteredBody.receipt_support_queue.queue_href &&
      typeof receiptFilteredBody.receipt_support_queue.report_href ===
        "string" &&
      receiptFilteredBody.receipt_support_queue.report_href.includes(
        "receipt_support_action=review_ledger_receipt",
      ) &&
      Array.isArray(receiptFilteredBody.next_actions) &&
      receiptFilteredBody.next_actions.some(
        (action) =>
          action.code === "receipt_queue_review_ledger_receipt" &&
          action.action === "review_ledger_receipt" &&
          action.severity === "warning" &&
          typeof action.href === "string" &&
          action.href.includes("receipt_evidence_status=ledger_only") &&
          typeof action.alert_href === "string" &&
          action.alert_href.includes("format=markdown"),
      ) &&
      Array.isArray(receiptFilteredBody.recent_receipts?.data),
    "/api/billing/investigation did not preserve receipt queue filters",
  );

  for (const paidUsageQueue of [
    {
      action: "configure_stripe",
      actionHref: "/billing#top-up-credits",
      reason: "paid_usage_stripe_checkout_missing",
    },
    {
      action: "top_up_credits",
      actionHref: "/billing#top-up-credits",
      reason: "paid_usage_stripe_customer_missing",
    },
    {
      action: "setup_payment_method",
      actionHref: "/billing#auto-top-up-ops",
      reason: "paid_usage_payment_method_missing",
    },
  ]) {
    const paidUsageFilteredResponse = await fetch(
      `${baseUrl}/api/billing/investigation?support_action=${paidUsageQueue.action}&limit=2`,
      {
        headers: { authorization: `Bearer ${managementKey}` },
      },
    );
    assert(
      paidUsageFilteredResponse.ok,
      `/api/billing/investigation paid usage ${paidUsageQueue.action} filter returned ${paidUsageFilteredResponse.status}`,
    );
    const paidUsageFilteredBody = (await paidUsageFilteredResponse.json()) as {
      alert_support_action_filter?: unknown;
      links?: { self?: unknown };
      next_actions?: Array<Record<string, unknown>>;
      paid_usage_support_queue?: {
        action_href?: unknown;
        csv_href?: unknown;
        queue_href?: unknown;
        reason?: unknown;
        report_href?: unknown;
        resolve_href?: unknown;
        selected?: unknown;
        suggested_next_action?: unknown;
        support_action?: unknown;
      };
    };
    assert(
      paidUsageFilteredBody.alert_support_action_filter ===
        paidUsageQueue.action &&
        typeof paidUsageFilteredBody.links?.self === "string" &&
        paidUsageFilteredBody.links.self.includes(
          `support_action=${paidUsageQueue.action}`,
        ) &&
        paidUsageFilteredBody.paid_usage_support_queue?.selected === true &&
        paidUsageFilteredBody.paid_usage_support_queue.support_action ===
          paidUsageQueue.action &&
        paidUsageFilteredBody.paid_usage_support_queue.reason ===
          paidUsageQueue.reason &&
        paidUsageFilteredBody.paid_usage_support_queue.suggested_next_action ===
          paidUsageQueue.action &&
        paidUsageFilteredBody.paid_usage_support_queue.action_href ===
          paidUsageQueue.actionHref &&
        paidUsageFilteredBody.paid_usage_support_queue.resolve_href ===
          paidUsageQueue.actionHref &&
        typeof paidUsageFilteredBody.paid_usage_support_queue.queue_href ===
          "string" &&
        paidUsageFilteredBody.paid_usage_support_queue.queue_href.includes(
          `support_action=${paidUsageQueue.action}`,
        ) &&
        typeof paidUsageFilteredBody.paid_usage_support_queue.csv_href ===
          "string" &&
        paidUsageFilteredBody.paid_usage_support_queue.csv_href.includes(
          "format=csv",
        ) &&
        typeof paidUsageFilteredBody.paid_usage_support_queue.report_href ===
          "string" &&
        paidUsageFilteredBody.paid_usage_support_queue.report_href.includes(
          `support_action=${paidUsageQueue.action}`,
        ) &&
        Array.isArray(paidUsageFilteredBody.next_actions) &&
        paidUsageFilteredBody.next_actions.some(
          (action) =>
            action.code === `paid_usage_queue_${paidUsageQueue.action}` &&
            action.action === paidUsageQueue.action &&
            action.href ===
              paidUsageFilteredBody.paid_usage_support_queue?.queue_href &&
            action.alert_href ===
              paidUsageFilteredBody.paid_usage_support_queue?.report_href &&
            action.support_action === paidUsageQueue.action &&
            action.support_action_href ===
              paidUsageFilteredBody.paid_usage_support_queue?.action_href,
        ),
      `/api/billing/investigation did not preserve paid usage ${paidUsageQueue.action} queue filters`,
    );
  }

  const invalidPaidUsageFilterResponse = await fetch(
    `${baseUrl}/api/billing/investigation?support_action=typo_paid_usage_action&limit=2`,
    {
      headers: { authorization: `Bearer ${managementKey}` },
    },
  );
  const invalidPaidUsageFilterBody =
    (await invalidPaidUsageFilterResponse.json()) as {
      error?: { code?: unknown; message?: unknown };
    };
  assert(
    invalidPaidUsageFilterResponse.status === 400 &&
      invalidPaidUsageFilterBody.error?.code ===
        "invalid_billing_support_action_filter" &&
      typeof invalidPaidUsageFilterBody.error.message === "string" &&
      invalidPaidUsageFilterBody.error.message.includes(
        "setup_payment_method",
      ) &&
      invalidPaidUsageFilterBody.error.message.includes("top_up_credits"),
    "/api/billing/investigation did not reject an unknown paid usage support_action",
  );

  const markdownResponse = await fetch(
    `${baseUrl}/api/billing/investigation?severity=all&escalation=follow_up&limit=3&format=markdown`,
    {
      headers: { authorization: `Bearer ${managementKey}` },
    },
  );
  assert(
    markdownResponse.ok,
    `/api/billing/investigation?format=markdown management key returned ${markdownResponse.status}`,
  );
  assert(
    markdownResponse.headers.get("content-type")?.includes("text/markdown"),
    "/api/billing/investigation?format=markdown did not return markdown",
  );
  const markdown = await markdownResponse.text();
  assert(
    markdown.includes("# WheelRouter billing investigation") &&
      markdown.includes("## Follow-up links") &&
      markdown.includes("alert_support_action_filter: all") &&
      markdown.includes("receipt_evidence_status_filter: all") &&
      markdown.includes("receipt_support_action_filter: all") &&
      markdown.includes("active_receipt_queue: all_receipts") &&
      markdown.includes(
        "active_receipt_queue_next_action: review_receipt_queue",
      ) &&
      markdown.includes("auto_top_up_support_action:") &&
      markdown.includes("auto_top_up_support_action_href:") &&
      markdown.includes("paid_usage_readiness_code:") &&
      markdown.includes("paid_usage_readiness_blockers:") &&
      markdown.includes("paid_usage_readiness_action_href:") &&
      markdown.includes("paid_usage_support_queues:") &&
      markdown.includes("active_paid_usage_queue:") &&
      markdown.includes("active_paid_usage_queue_selected:") &&
      markdown.includes("active_paid_usage_queue_href:") &&
      markdown.includes("## Paid usage queues") &&
      markdown.includes("paid_usage_stripe_checkout_missing") &&
      markdown.includes("action=configure_stripe") &&
      markdown.includes("/billing#top-up-credits") &&
      markdown.includes("paid_usage_stripe_customer_missing") &&
      markdown.includes("action=top_up_credits") &&
      markdown.includes("paid_usage_payment_method_missing") &&
      markdown.includes("action=setup_payment_method") &&
      markdown.includes("/billing#auto-top-up-ops") &&
      markdown.includes("Resolve:") &&
      markdown.includes("blocked_budget_key_count:") &&
      markdown.includes("## Key support queues") &&
      markdown.includes("rate_limit_exhausted") &&
      markdown.includes("/dashboard#api-keys") &&
      markdown.includes("## Key remediation evidence") &&
      markdown.includes(
        "management_patch_href: /api/billing/key-risk-remediation",
      ) &&
      markdown.includes("audit_evidence_hrefs:") &&
      markdown.includes("target_api_key_id=") &&
      markdown.includes("billing.key_risk_remediation.apply") &&
      markdown.includes("receipt_evidence_pending_support_action_count:") &&
      markdown.includes("receipt_evidence_by_status:") &&
      markdown.includes("receipt_evidence_link_all:") &&
      markdown.includes("receipt_evidence_links_by_status:") &&
      markdown.includes("## Receipt support queue manifest") &&
      markdown.includes("action=reconcile_stripe_receipt") &&
      markdown.includes("evidence=pending_stripe_receipt") &&
      markdown.includes("receipt_support_action=reconcile_stripe_receipt") &&
      markdown.includes("receipt_evidence_status=pending_stripe_receipt") &&
      markdown.includes("ledger_csv:") &&
      markdown.includes("receipt_all_queue:") &&
      markdown.includes("receipt_reconciliation_queue:") &&
      markdown.includes("receipt_ledger_review_queue:") &&
      markdown.includes("receipt_linked_queue:") &&
      markdown.includes("ledger_status=") &&
      markdown.includes("ledger_action=") &&
      markdown.includes("ledger_report=/api/billing/investigation") &&
      markdown.includes("receipt_status=") &&
      markdown.includes("receipt_action=") &&
      markdown.includes("report=/api/billing/investigation") &&
      markdown.includes("format=markdown") &&
      markdown.includes("receipts_csv:") &&
      markdown.includes("export_csv:") &&
      markdown.includes("alert_follow_up_csv:"),
    "/api/billing/investigation?format=markdown did not return the support report",
  );
}

async function smokeBillingReceiptsManagementApi(managementKey: string) {
  const response = await fetch(
    `${baseUrl}/api/billing/receipts?type=all&start_date=2020-01-01&end_date=2999-12-31&limit=5&offset=0`,
    {
      headers: { authorization: `Bearer ${managementKey}` },
    },
  );
  assert(
    response.ok,
    `/api/billing/receipts management key returned ${response.status}`,
  );

  const body = (await response.json()) as {
    account_user_id?: unknown;
    actor_api_key_id?: unknown;
    auth_type?: unknown;
    data?: unknown;
    end_date?: unknown;
    links?: {
      alerts?: unknown;
      csv?: unknown;
      export_json?: unknown;
      guardrails?: unknown;
      ledger?: unknown;
      markdown_report?: unknown;
      next?: unknown;
      previous?: unknown;
      self?: unknown;
      settings?: unknown;
    };
    object?: unknown;
    start_date?: unknown;
    summary?: {
      by_evidence_status?: unknown;
      by_support_action?: unknown;
      by_type?: unknown;
      credits_micro_usd?: unknown;
      debits_micro_usd?: unknown;
      filtered_receipts?: unknown;
      invoice_reference_count?: unknown;
      net_micro_usd?: unknown;
      payment_intent_reference_count?: unknown;
      pending_receipt_link_count?: unknown;
      receipt_link_count?: unknown;
    };
    receipt_evidence_status?: unknown;
    receipt_support_action?: unknown;
    support_queue?: {
      csv_href?: unknown;
      filtered_receipts?: unknown;
      investigation_href?: unknown;
      report_href?: unknown;
      object?: unknown;
      queue_href?: unknown;
      receipt_evidence_status?: unknown;
      receipt_support_action?: unknown;
      requires_support_follow_up?: unknown;
      returned_receipts?: unknown;
      resolve_href?: unknown;
      selected?: unknown;
      suggested_next_action?: unknown;
    };
    type_filter?: unknown;
  };
  assert(
    body.object === "list" &&
      body.auth_type === "management_key" &&
      typeof body.account_user_id === "string" &&
      typeof body.actor_api_key_id === "string" &&
      typeof body.start_date === "string" &&
      typeof body.end_date === "string" &&
      typeof body.links?.self === "string" &&
      body.links.self.includes("type=all") &&
      body.links.self.includes("limit=5") &&
      typeof body.links?.alerts === "string" &&
      body.links.alerts.includes("follow_up=true") &&
      typeof body.links?.csv === "string" &&
      body.links.csv.includes("type=all") &&
      body.links.csv.includes("limit=5") &&
      body.links.csv.includes("format=csv") &&
      typeof body.links?.export_json === "string" &&
      body.links.export_json.includes("format=json") &&
      body.links.guardrails === "/api/billing/guardrails" &&
      typeof body.links?.ledger === "string" &&
      body.links.ledger.includes("/api/billing/ledger") &&
      typeof body.links.markdown_report === "string" &&
      body.links.markdown_report.includes("/api/billing/investigation") &&
      body.links.markdown_report.includes("format=markdown") &&
      body.links.markdown_report.includes("receipt_evidence_status=all") &&
      body.links.markdown_report.includes("receipt_support_action=all") &&
      body.links.settings === "/api/billing/settings" &&
      body.receipt_evidence_status === null &&
      body.receipt_support_action === null &&
      body.type_filter === "all" &&
      typeof body.summary?.filtered_receipts === "number" &&
      typeof body.summary.credits_micro_usd === "number" &&
      typeof body.summary.debits_micro_usd === "number" &&
      typeof body.summary.net_micro_usd === "number" &&
      typeof body.summary.invoice_reference_count === "number" &&
      typeof body.summary.payment_intent_reference_count === "number" &&
      typeof body.summary.pending_receipt_link_count === "number" &&
      typeof body.summary.receipt_link_count === "number" &&
      body.support_queue?.object === "billing.receipt_support_queue" &&
      body.support_queue.selected === false &&
      body.support_queue.receipt_evidence_status === null &&
      body.support_queue.receipt_support_action === null &&
      typeof body.support_queue.filtered_receipts === "number" &&
      typeof body.support_queue.returned_receipts === "number" &&
      typeof body.support_queue.requires_support_follow_up === "boolean" &&
      body.support_queue.suggested_next_action === "review_receipt_queue" &&
      typeof body.support_queue.queue_href === "string" &&
      body.support_queue.queue_href.includes("type=all") &&
      typeof body.support_queue.csv_href === "string" &&
      body.support_queue.csv_href.includes("format=csv") &&
      body.support_queue.resolve_href === body.support_queue.queue_href &&
      typeof body.support_queue.investigation_href === "string" &&
      body.support_queue.investigation_href.includes(
        "/api/billing/investigation",
      ) &&
      typeof body.support_queue.report_href === "string" &&
      body.support_queue.report_href.includes("format=markdown") &&
      typeof body.summary.by_evidence_status === "object" &&
      body.summary.by_evidence_status !== null &&
      typeof body.summary.by_support_action === "object" &&
      body.summary.by_support_action !== null &&
      Array.isArray(body.summary.by_type) &&
      body.summary.by_type.every(
        (item) =>
          typeof item.type === "string" &&
          typeof item.count === "number" &&
          typeof item.credits_micro_usd === "number" &&
          typeof item.debits_micro_usd === "number" &&
          typeof item.net_micro_usd === "number",
      ) &&
      (body.data as Array<Record<string, unknown>>).every(
        (receipt) =>
          typeof receipt.receipt_detail_href === "string" &&
          receipt.receipt_detail_href.includes("ledger_id=") &&
          typeof receipt.receipt_evidence_status === "string" &&
          typeof receipt.receipt_reconciliation_href === "string" &&
          typeof receipt.receipt_support_action === "string" &&
          typeof receipt.receipt_support_action_href === "string" &&
          typeof receipt.receipt_support_report_href === "string" &&
          receipt.resolve_href === receipt.receipt_support_action_href &&
          receipt.receipt_support_report_href.includes("format=markdown") &&
          receipt.receipt_support_report_href.includes(
            "receipt_support_action=",
          ),
      ) &&
      body.links.previous === null &&
      (typeof body.links.next === "string" || body.links.next === null) &&
      Array.isArray(body.data),
    "/api/billing/receipts management key did not return the receipt envelope",
  );

  const csvResponse = await fetch(
    `${baseUrl}/api/billing/receipts?type=all&start_date=2020-01-01&end_date=2999-12-31&limit=5&offset=0&format=csv`,
    {
      headers: { authorization: `Bearer ${managementKey}` },
    },
  );
  assert(
    csvResponse.ok,
    `/api/billing/receipts?format=csv management key returned ${csvResponse.status}`,
  );
  assert(
    csvResponse.headers.get("content-type")?.includes("text/csv"),
    "/api/billing/receipts?format=csv did not return CSV",
  );
  const csv = await csvResponse.text();
  assert(
    csv.startsWith(
      "id,ledger_id,type,amount_micro_usd,balance_after_micro_usd,currency,description,external_id,stripe_checkout_session_id,stripe_invoice_id,stripe_payment_intent_id,stripe_receipt_url,receipt_evidence_status,receipt_support_action,receipt_support_action_href,receipt_support_report_href,receipt_detail_href,receipt_reconciliation_href,resolve_href,created_at",
    ),
    "/api/billing/receipts?format=csv did not return the expected receipts CSV header",
  );

  const filteredResponse = await fetch(
    `${baseUrl}/api/billing/receipts?receipt_support_action=review_ledger_receipt&receipt_evidence_status=ledger_only&limit=2&offset=0`,
    {
      headers: { authorization: `Bearer ${managementKey}` },
    },
  );
  assert(
    filteredResponse.ok,
    `/api/billing/receipts support filter returned ${filteredResponse.status}`,
  );
  const filteredBody = (await filteredResponse.json()) as {
    links?: { self?: unknown };
    receipt_evidence_status?: unknown;
    receipt_support_action?: unknown;
    support_queue?: {
      investigation_href?: unknown;
      queue_href?: unknown;
      receipt_evidence_status?: unknown;
      receipt_support_action?: unknown;
      report_href?: unknown;
      resolve_href?: unknown;
      requires_support_follow_up?: unknown;
      selected?: unknown;
      suggested_next_action?: unknown;
    };
  };
  assert(
    filteredBody.receipt_evidence_status === "ledger_only" &&
      filteredBody.receipt_support_action === "review_ledger_receipt" &&
      filteredBody.support_queue?.selected === true &&
      filteredBody.support_queue.receipt_evidence_status === "ledger_only" &&
      filteredBody.support_queue.receipt_support_action ===
        "review_ledger_receipt" &&
      filteredBody.support_queue.requires_support_follow_up === true &&
      filteredBody.support_queue.suggested_next_action ===
        "review_ledger_receipt" &&
      typeof filteredBody.support_queue.queue_href === "string" &&
      filteredBody.support_queue.queue_href.includes(
        "receipt_support_action=review_ledger_receipt",
      ) &&
      filteredBody.support_queue.resolve_href ===
        filteredBody.support_queue.queue_href &&
      typeof filteredBody.support_queue.investigation_href === "string" &&
      filteredBody.support_queue.investigation_href.includes(
        "receipt_evidence_status=ledger_only",
      ) &&
      filteredBody.support_queue.investigation_href.includes(
        "receipt_support_action=review_ledger_receipt",
      ) &&
      typeof filteredBody.support_queue.report_href === "string" &&
      filteredBody.support_queue.report_href.includes("format=markdown") &&
      filteredBody.support_queue.report_href.includes(
        "receipt_support_action=review_ledger_receipt",
      ) &&
      typeof filteredBody.links?.self === "string" &&
      filteredBody.links.self.includes("receipt_evidence_status=ledger_only") &&
      filteredBody.links.self.includes(
        "receipt_support_action=review_ledger_receipt",
      ),
    "/api/billing/receipts did not preserve receipt support filters",
  );
}

async function smokeBillingExportManagementApi(managementKey: string) {
  const response = await fetch(
    `${baseUrl}/api/billing/export?format=json&type=all&start_date=2020-01-01&end_date=2999-12-31`,
    {
      headers: { authorization: `Bearer ${managementKey}` },
    },
  );
  assert(
    response.ok,
    `/api/billing/export management key returned ${response.status}`,
  );

  const body = (await response.json()) as {
    account_user_id?: unknown;
    actor_api_key_id?: unknown;
    auth_type?: unknown;
    data?: unknown;
    end_date?: unknown;
    links?: {
      alerts?: unknown;
      csv?: unknown;
      guardrails?: unknown;
      json?: unknown;
      ledger?: unknown;
      markdown_report?: unknown;
      receipts?: unknown;
      self?: unknown;
      settings?: unknown;
    };
    object?: unknown;
    start_date?: unknown;
    type_filter?: unknown;
  };
  assert(
    body.object === "billing.export" &&
      body.auth_type === "management_key" &&
      typeof body.account_user_id === "string" &&
      typeof body.actor_api_key_id === "string" &&
      body.type_filter === "all" &&
      typeof body.start_date === "string" &&
      typeof body.end_date === "string" &&
      typeof body.links?.self === "string" &&
      body.links.self.includes("format=json") &&
      typeof body.links?.alerts === "string" &&
      body.links.alerts.includes("follow_up=true") &&
      typeof body.links?.csv === "string" &&
      body.links.csv.includes("format=csv") &&
      body.links.guardrails === "/api/billing/guardrails" &&
      typeof body.links?.json === "string" &&
      body.links.json.includes("format=json") &&
      typeof body.links?.ledger === "string" &&
      body.links.ledger.includes("/api/billing/ledger") &&
      typeof body.links?.markdown_report === "string" &&
      body.links.markdown_report.includes("/api/billing/investigation") &&
      body.links.markdown_report.includes("format=markdown") &&
      body.links.markdown_report.includes("receipt_evidence_status=all") &&
      body.links.markdown_report.includes("receipt_support_action=all") &&
      typeof body.links?.receipts === "string" &&
      body.links.receipts.includes("/api/billing/receipts") &&
      body.links.settings === "/api/billing/settings" &&
      Array.isArray(body.data),
    "/api/billing/export management key did not return the filtered export envelope",
  );
}

async function smokeDatasetExportsApi(managementKey: string) {
  // Dataset exports are machine-consumed public-discovery surfaces. Smoke both
  // JSON metadata and file-oriented formats so docs, dashboards, and downstream
  // analytics jobs cannot drift from the same server contract.
  const jsonResponse = await fetch(
    `${baseUrl}/datasets/rankings-daily?limit=1`,
    {
      headers: { authorization: `Bearer ${managementKey}` },
    },
  );
  assert(
    jsonResponse.ok,
    `/datasets/rankings-daily returned ${jsonResponse.status}`,
  );
  assert(
    jsonResponse.headers.get("content-type")?.includes("application/json"),
    "/datasets/rankings-daily did not return JSON",
  );
  assertDatasetExportHeaders(jsonResponse, "/datasets/rankings-daily");
  const jsonBody = (await jsonResponse.json()) as {
    data?: unknown;
    meta?: { citation?: unknown; source?: unknown; version?: unknown };
  };
  assert(
    Array.isArray(jsonBody.data) &&
      typeof jsonBody.meta?.source === "string" &&
      typeof jsonBody.meta.citation === "string" &&
      typeof jsonBody.meta.version === "string",
    "/datasets/rankings-daily did not return stable dataset metadata",
  );

  const csvResponse = await fetch(
    `${baseUrl}/datasets/providers-daily?limit=1&format=csv`,
    {
      headers: { authorization: `Bearer ${managementKey}` },
    },
  );
  assert(
    csvResponse.ok,
    `/datasets/providers-daily?format=csv returned ${csvResponse.status}`,
  );
  assert(
    csvResponse.headers.get("content-type")?.includes("text/csv"),
    "/datasets/providers-daily?format=csv did not return CSV",
  );
  assert(
    csvResponse.headers
      .get("content-disposition")
      ?.includes("providers-daily_"),
    "/datasets/providers-daily?format=csv did not return an attachment filename",
  );
  assertDatasetExportHeaders(
    csvResponse,
    "/datasets/providers-daily?format=csv",
  );
  await csvResponse.text();

  const jsonlResponse = await fetch(
    `${baseUrl}/datasets/apps-daily?limit=1&format=jsonl`,
    {
      headers: { authorization: `Bearer ${managementKey}` },
    },
  );
  assert(
    jsonlResponse.ok,
    `/datasets/apps-daily?format=jsonl returned ${jsonlResponse.status}`,
  );
  assert(
    jsonlResponse.headers.get("content-type")?.includes("application/x-ndjson"),
    "/datasets/apps-daily?format=jsonl did not return JSONL",
  );
  assert(
    jsonlResponse.headers.get("content-disposition")?.includes("apps-daily_"),
    "/datasets/apps-daily?format=jsonl did not return an attachment filename",
  );
  assertDatasetExportHeaders(
    jsonlResponse,
    "/datasets/apps-daily?format=jsonl",
  );
  await jsonlResponse.text();

  await expectDatasetExportError({
    code: "invalid_request_error",
    label: "invalid dataset format",
    managementKey,
    param: "format",
    path: "/datasets/rankings-daily?format=xml",
  });
  await expectDatasetExportError({
    code: "invalid_request_error",
    label: "invalid dataset limit",
    managementKey,
    param: "limit",
    path: "/datasets/providers-daily?limit=0",
  });
  await expectDatasetExportError({
    code: "invalid_request_error",
    label: "oversized dataset date window",
    managementKey,
    param: "start_date",
    path: "/datasets/apps-daily?start_date=2025-01-01&end_date=2025-02-15",
  });
}

function assertDatasetExportHeaders(response: Response, label: string) {
  assert(
    response.headers.get("x-dataset-source") === "WheelRouter" &&
      response.headers.get("x-dataset-version") === "v1" &&
      typeof response.headers.get("x-dataset-citation") === "string" &&
      typeof response.headers.get("x-dataset-as-of") === "string" &&
      response.headers.get("x-dataset-ratelimit-limit") === "30" &&
      typeof response.headers.get("x-dataset-ratelimit-remaining") ===
        "string" &&
      response.headers.get("x-dataset-daily-limit") === "500" &&
      typeof response.headers.get("x-dataset-daily-remaining") === "string",
    `${label} did not return stable dataset provenance and quota headers`,
  );
}

async function expectDatasetExportError({
  code,
  label,
  managementKey,
  param,
  path,
}: {
  code: string;
  label: string;
  managementKey: string;
  param: string;
  path: string;
}) {
  const response = await fetch(`${baseUrl}${path}`, {
    headers: { authorization: `Bearer ${managementKey}` },
  });
  assert(response.status === 400, `${label} returned ${response.status}`);
  const body = (await response.json()) as {
    error?: { code?: unknown; param?: unknown; type?: unknown };
  };

  // Dataset clients use OpenAI-compatible errors for automated retries and
  // user-facing export form validation, so keep the code/type/param envelope
  // explicit instead of accepting any generic 400.
  assert(
    body.error?.code === code &&
      body.error.type === "invalid_request_error" &&
      body.error.param === param,
    `${label} did not return the expected OpenAI-compatible dataset error`,
  );
}

async function smokeBillingPage(cookie: string) {
  const billingResponse = await fetch(`${baseUrl}/billing`, {
    headers: { cookie },
    redirect: "manual",
  });
  assert(
    billingResponse.status === 200,
    `/billing returned ${billingResponse.status}`,
  );
  const billingBody = await billingResponse.text();

  // The billing page is the commercial control surface for credits, receipts,
  // and spend guardrails. Assert multiple stable sections so SSR regressions do
  // not hide behind a simple 200 status.
  const expectedSections = [
    ["Billing History", "计费历史"],
    ["Balance", "余额"],
    ["Credit top-up", "余额充值"],
    ["Paid usage readiness", "付费使用就绪度"],
    ["Checkout API", "Checkout API"],
    ["Billing status API", "计费状态 API"],
    ["If checkout fails", "如果 Checkout 失败"],
    ["Threshold shortfall", "距离阈值差额"],
    ["Auto top-up readiness", "自动充值状态"],
    ["Auto top-up recovery", "自动充值恢复"],
    ["Latest settings attempt", "最近设置尝试"],
    ["Auto top-up status", "自动充值状态"],
    ["Support action", "支持动作"],
    ["Last attempt", "最近尝试"],
    ["Retry auto top-up", "重试自动充值"],
    ["Attempt auto top-up API", "尝试自动充值 API"],
    ["Receipt center", "收据中心"],
    ["Filtered receipts", "筛选后收据"],
    ["Filtered credits", "筛选后入账"],
    ["Stripe receipt links", "Stripe 收据链接"],
    ["Stripe payment intent refs", "Stripe payment intent 引用"],
    ["Pending receipt links", "待补收据链接"],
    [
      "Receipt evidence is synced from the receipts API",
      "凭证证据已与收据 API 汇总同步",
    ],
    ["Receipt queues", "收据队列"],
    ["Reconcile Stripe receipt", "对账 Stripe 收据"],
    ["Open receipt detail", "打开收据详情"],
    ["Receipt evidence", "收据证据"],
    ["Review ledger receipt", "复核流水收据"],
    ["Support report", "支持报告"],
    ["Start date", "开始日期"],
    ["Export window", "导出账期"],
    ["Spend guardrails", "花费保护"],
    ["Billing API", "Billing API"],
  ];

  for (const [englishText, chineseText] of expectedSections) {
    assert(
      billingBody.includes(englishText) || billingBody.includes(chineseText),
      `/billing did not render expected section: ${englishText}`,
    );
  }

  const expectedAnchors = [
    'id="top-up-credits"',
    'id="auto-top-up-ops"',
    'id="spend-guardrails"',
    'id="receipt-center"',
  ];

  for (const anchor of expectedAnchors) {
    assert(
      billingBody.includes(anchor),
      `/billing did not render anchor: ${anchor}`,
    );
  }

  assert(
    billingBody.includes("/api/billing/investigation?") &&
      billingBody.includes("format=csv") &&
      billingBody.includes("format=markdown") &&
      billingBody.includes("receipt_evidence_status=pending_stripe_receipt") &&
      billingBody.includes("receipt_support_action="),
    "/billing did not render receipt support report links",
  );

  assert(
    !billingBody.includes("Something went wrong!"),
    "/billing rendered an error boundary",
  );
}

async function smokeOpenRouterAdjacentApis(managementKey: string) {
  // These smaller OpenRouter-compatible surfaces often sit outside the main
  // chat path, so keep them in the authenticated smoke gate to prevent alias
  // drift while the public contract keeps expanding.
  const activityResponse = await fetch(`${baseUrl}/activity?format=json`, {
    headers: { authorization: `Bearer ${managementKey}` },
  });
  assert(
    activityResponse.ok,
    `/activity?format=json returned ${activityResponse.status}`,
  );
  assert(
    activityResponse.headers.get("content-type")?.includes("application/json"),
    "/activity?format=json did not return JSON",
  );
  const activityBody = (await activityResponse.json()) as { data?: unknown };

  // `/activity` is also a browser page. Bearer/JSON requests must continue to
  // receive the OpenRouter data-only activity envelope instead of Dashboard
  // HTML, otherwise API clients cannot query usage summaries from root aliases.
  assert(
    Array.isArray(activityBody.data),
    "/activity?format=json did not return the activity data envelope",
  );

  const bearerActivityResponse = await fetch(`${baseUrl}/activity`, {
    headers: { authorization: `Bearer ${managementKey}` },
  });
  assert(
    bearerActivityResponse.ok,
    `/activity with Bearer returned ${bearerActivityResponse.status}`,
  );
  assert(
    bearerActivityResponse.headers
      .get("content-type")
      ?.includes("application/json"),
    "/activity with Bearer did not return JSON",
  );
  const bearerActivityBody = (await bearerActivityResponse.json()) as {
    data?: unknown;
  };

  // Bearer auth is itself an API signal for OpenRouter root aliases. This keeps
  // usage-summary clients from being redirected into the browser Dashboard page
  // when they omit the optional `format=json` query parameter.
  assert(
    Array.isArray(bearerActivityBody.data),
    "/activity with Bearer did not return the activity data envelope",
  );

  for (const path of [
    "/api/v1/endpoints/zdr",
    "/v1/endpoints/zdr",
    "/endpoints/zdr",
  ]) {
    const response = await fetch(`${baseUrl}${path}`, {
      headers: { authorization: `Bearer ${managementKey}` },
    });
    assert(response.ok, `${path} returned ${response.status}`);
    const body = (await response.json()) as { data?: unknown };
    assert(
      Array.isArray(body.data),
      `${path} did not return a ZDR endpoint list`,
    );
  }

  for (const path of ["/api/v1/cache/analytics", "/v1/cache/analytics"]) {
    const response = await fetch(`${baseUrl}${path}`, {
      headers: { authorization: `Bearer ${managementKey}` },
    });
    assert(response.ok, `${path} returned ${response.status}`);
    const body = (await response.json()) as {
      active_entries?: unknown;
      cache_hit_rate_30d?: unknown;
      object?: unknown;
      requests_30d?: unknown;
      savings_micro_usd_30d?: unknown;
    };
    assert(
      body.object === "response_cache.analytics" &&
        typeof body.active_entries === "number" &&
        typeof body.cache_hit_rate_30d === "number" &&
        typeof body.requests_30d === "number" &&
        typeof body.savings_micro_usd_30d === "number",
      `${path} did not return stable response-cache analytics`,
    );
  }

  for (const path of ["/api/v1/generation", "/v1/generation", "/generation"]) {
    await expectOpenRouterAdjacentError(
      path,
      managementKey,
      400,
      "missing_generation_id",
    );
  }

  await expectOpenRouterAdjacentError(
    "/generation/content",
    managementKey,
    400,
    "missing_generation_id",
  );
}

async function expectOpenRouterAdjacentError(
  path: string,
  bearerToken: string,
  status: number,
  code: string,
) {
  const response = await fetch(`${baseUrl}${path}`, {
    headers: { authorization: `Bearer ${bearerToken}` },
  });
  assert(response.status === status, `${path} returned ${response.status}`);
  const body = (await response.json()) as { error?: { code?: unknown } };
  assert(
    body.error?.code === code,
    `${path} returned error code ${String(body.error?.code)}`,
  );
}

async function smokeBillingStatus(cookie: string) {
  const statusResponse = await fetch(`${baseUrl}/api/billing/status`, {
    headers: { cookie },
  });
  assert(
    statusResponse.status === 200,
    `/api/billing/status returned ${statusResponse.status}`,
  );

  const body = (await statusResponse.json()) as {
    accountUserId?: unknown;
    actorApiKeyId?: unknown;
    authType?: unknown;
    configured?: unknown;
    links?: {
      alerts?: unknown;
      auto_top_up_attempt?: unknown;
      billing_console?: unknown;
      checkout?: unknown;
      export_csv?: unknown;
      export_json?: unknown;
      guardrails?: unknown;
      investigation?: unknown;
      ledger?: unknown;
      payment_method_setup?: unknown;
      receipts?: unknown;
      self?: unknown;
      settings?: unknown;
      status?: unknown;
      support_report?: unknown;
    };
    paymentMethodConfigured?: unknown;
    paymentMethodConfiguredAt?: unknown;
    readiness?: {
      actionHref?: unknown;
      blockers?: unknown;
      code?: unknown;
      tone?: unknown;
    };
    status?: unknown;
    stripeCheckoutConfigured?: unknown;
    stripeCustomerConfigured?: unknown;
    stripeSubscriptionConfigured?: unknown;
  };

  // The billing page and checkout controls both read this small status
  // contract. The links make the billing status response useful to support
  // tooling and API clients without hard-coding commercial follow-up routes.
  assert(
    body.authType === "session" &&
      body.actorApiKeyId === null &&
      typeof body.accountUserId === "string" &&
      typeof body.configured === "boolean",
    "/api/billing/status did not return the session billing status envelope",
  );
  assert(
    typeof body.stripeCheckoutConfigured === "boolean" &&
      typeof body.stripeCustomerConfigured === "boolean" &&
      typeof body.stripeSubscriptionConfigured === "boolean",
    "/api/billing/status did not return Stripe configuration visibility",
  );
  assert(
    typeof body.status === "string" && body.status.length > 0,
    "/api/billing/status did not return a stable billing status string",
  );
  assert(
    typeof body.paymentMethodConfigured === "boolean" &&
      (typeof body.paymentMethodConfiguredAt === "string" ||
        body.paymentMethodConfiguredAt === null),
    "/api/billing/status did not return payment method setup state",
  );
  assert(
    typeof body.readiness?.actionHref === "string" &&
      Array.isArray(body.readiness.blockers) &&
      typeof body.readiness.code === "string" &&
      typeof body.readiness.tone === "string" &&
      ["ready", "warning"].includes(body.readiness.tone),
    "/api/billing/status did not return commercial readiness guidance",
  );
  assert(
    body.links?.billing_console === "/billing" &&
      body.links.self === "/api/billing/status" &&
      body.links.status === "/api/billing/status" &&
      body.links.auto_top_up_attempt === "/api/billing/auto-top-up/attempt" &&
      body.links.checkout === "/api/billing/checkout" &&
      body.links.settings === "/api/billing/settings" &&
      body.links.guardrails === "/api/billing/guardrails" &&
      body.links.payment_method_setup === "/api/billing/payment-method/setup" &&
      typeof body.links.alerts === "string" &&
      body.links.alerts.includes("/api/billing/alerts") &&
      body.links.alerts.includes("follow_up=true") &&
      typeof body.links.investigation === "string" &&
      body.links.investigation.includes("/api/billing/investigation") &&
      body.links.investigation.includes("escalation=follow_up") &&
      typeof body.links.support_report === "string" &&
      body.links.support_report.includes("format=markdown") &&
      body.links.support_report.includes("receipt_evidence_status=all") &&
      typeof body.links.export_csv === "string" &&
      body.links.export_csv.includes("format=csv") &&
      typeof body.links.export_json === "string" &&
      body.links.export_json.includes("format=json") &&
      typeof body.links.ledger === "string" &&
      body.links.ledger.includes("/api/billing/ledger") &&
      typeof body.links.receipts === "string" &&
      body.links.receipts.includes("/api/billing/receipts"),
    "/api/billing/status did not return stable commercial follow-up links",
  );
}

async function smokeBillingGuardrails(cookie: string) {
  const response = await fetch(`${baseUrl}/api/billing/guardrails`, {
    headers: { cookie },
  });
  assert(response.ok, `/api/billing/guardrails returned ${response.status}`);

  const body = (await response.json()) as {
    auto_top_up?: {
      blocker_reason?: unknown;
      current_status?: unknown;
      last_attempt_at?: unknown;
      last_attempt_error_code?: unknown;
      last_attempt_reason?: unknown;
      last_attempt_stripe_status?: unknown;
      payment_method_configured?: unknown;
      requires_support_follow_up?: unknown;
      stripe_configured?: unknown;
      support_action?: unknown;
      support_action_href?: unknown;
    };
    key_limits?: Array<Record<string, unknown>>;
    key_risk_queue?: Record<string, unknown>;
    key_support_queues?: Array<Record<string, unknown>>;
    keys?: {
      exhausted_budget?: unknown;
      exhausted_rate_limit?: unknown;
    };
    links?: {
      alerts?: unknown;
      auto_top_up_attempt?: unknown;
      export_csv?: unknown;
      export_json?: unknown;
      investigation?: unknown;
      ledger?: unknown;
      payment_method_setup?: unknown;
      receipts?: unknown;
      self?: unknown;
      settings?: unknown;
      support_report?: unknown;
    };
  };
  assert(
    Array.isArray(body.key_limits) &&
      Array.isArray(body.key_support_queues) &&
      body.key_support_queues.length === 3 &&
      body.key_support_queues.every(
        (queue) =>
          queue.object === "billing.key_support_queue" &&
          typeof queue.action === "string" &&
          typeof queue.reason === "string" &&
          typeof queue.count === "number" &&
          queue.action_href === "/dashboard#api-keys" &&
          queue.resolve_href === queue.action_href &&
          typeof queue.queue_href === "string" &&
          queue.queue_href.includes("/api/billing/alerts") &&
          typeof queue.key_risk_href === "string" &&
          queue.key_risk_href.includes("/api/billing/guardrails") &&
          queue.key_risk_href.includes("key_risk=") &&
          typeof queue.csv_href === "string" &&
          queue.csv_href.includes("format=csv") &&
          typeof queue.report_href === "string" &&
          queue.report_href.includes("format=markdown"),
      ) &&
      body.key_support_queues.some(
        (queue) => queue.reason === "budget_exhausted",
      ) &&
      body.key_support_queues.some(
        (queue) => queue.reason === "rate_limit_exhausted",
      ) &&
      body.key_support_queues.some(
        (queue) => queue.reason === "missing_monthly_budget",
      ) &&
      body.links?.self === "/api/billing/guardrails" &&
      body.key_risk_queue?.object === "billing.key_risk_queue" &&
      body.key_risk_queue.key_risk === "all" &&
      body.key_risk_queue.support_action === "all" &&
      body.key_risk_queue.selected === false &&
      typeof body.key_risk_queue.count === "number" &&
      Array.isArray(body.key_risk_queue.keys) &&
      typeof body.key_risk_queue.queue_href === "string" &&
      body.key_risk_queue.queue_href.includes("/api/billing/guardrails") &&
      typeof body.key_risk_queue.alerts_href === "string" &&
      body.key_risk_queue.alerts_href.includes("/api/billing/alerts") &&
      typeof body.key_risk_queue.csv_href === "string" &&
      body.key_risk_queue.csv_href.includes("format=csv") &&
      typeof body.key_risk_queue.report_href === "string" &&
      body.key_risk_queue.report_href.includes("format=markdown") &&
      typeof body.key_risk_queue.remediation_plan === "object" &&
      body.key_risk_queue.remediation_plan !== null &&
      (body.key_risk_queue.remediation_plan as { object?: unknown }).object ===
        "billing.key_risk_remediation_plan" &&
      (body.key_risk_queue.remediation_plan as { dry_run?: unknown })
        .dry_run === true &&
      (
        body.key_risk_queue.remediation_plan as {
          management_patch_href?: unknown;
        }
      ).management_patch_href === "/api/billing/key-risk-remediation" &&
      (
        body.key_risk_queue.remediation_plan as {
          dashboard_patch_href?: unknown;
        }
      ).dashboard_patch_href === "/api/keys" &&
      Array.isArray(
        (body.key_risk_queue.remediation_plan as { patch_requests?: unknown })
          .patch_requests,
      ) &&
      body.key_risk_queue.resolve_href === "/dashboard#api-keys" &&
      (body.key_risk_queue.suggested_next_action === "review_budget" ||
        body.key_risk_queue.suggested_next_action === "review_limit") &&
      typeof body.links?.settings === "string" &&
      typeof body.links?.alerts === "string" &&
      body.links.alerts.includes("follow_up=true") &&
      typeof body.links?.investigation === "string" &&
      body.links.investigation.includes("escalation=follow_up") &&
      typeof body.links?.export_csv === "string" &&
      body.links.export_csv.includes("format=csv") &&
      typeof body.links?.export_json === "string" &&
      body.links.export_json.includes("format=json") &&
      typeof body.links?.ledger === "string" &&
      body.links.ledger.includes("/api/billing/ledger") &&
      body.links.auto_top_up_attempt === "/api/billing/auto-top-up/attempt" &&
      body.links.payment_method_setup === "/api/billing/payment-method/setup" &&
      typeof body.links?.receipts === "string" &&
      body.links.receipts.includes("/api/billing/receipts") &&
      typeof body.links?.support_report === "string" &&
      body.links.support_report.includes("format=markdown") &&
      typeof body.auto_top_up?.current_status === "string" &&
      (typeof body.auto_top_up.blocker_reason === "string" ||
        body.auto_top_up.blocker_reason === null) &&
      (typeof body.auto_top_up.last_attempt_at === "string" ||
        body.auto_top_up.last_attempt_at === null) &&
      (typeof body.auto_top_up.last_attempt_error_code === "string" ||
        body.auto_top_up.last_attempt_error_code === null) &&
      (typeof body.auto_top_up.last_attempt_reason === "string" ||
        body.auto_top_up.last_attempt_reason === null) &&
      (typeof body.auto_top_up.last_attempt_stripe_status === "string" ||
        body.auto_top_up.last_attempt_stripe_status === null) &&
      typeof body.auto_top_up.payment_method_configured === "boolean" &&
      typeof body.auto_top_up.requires_support_follow_up === "boolean" &&
      typeof body.auto_top_up.stripe_configured === "boolean" &&
      typeof body.auto_top_up.support_action === "string" &&
      typeof body.auto_top_up.support_action_href === "string" &&
      typeof body.keys?.exhausted_budget === "number" &&
      typeof body.keys.exhausted_rate_limit === "number",
    "/api/billing/guardrails did not return per-key quota and budget visibility",
  );

  const keyRiskResponse = await fetch(
    `${baseUrl}/api/billing/guardrails?key_risk=missing_monthly_budget&support_action=review_budget`,
    {
      headers: { cookie },
    },
  );
  assert(
    keyRiskResponse.ok,
    `/api/billing/guardrails key_risk filter returned ${keyRiskResponse.status}`,
  );
  const keyRiskBody = (await keyRiskResponse.json()) as {
    key_risk_queue?: Record<string, unknown>;
  };
  assert(
    keyRiskBody.key_risk_queue?.object === "billing.key_risk_queue" &&
      keyRiskBody.key_risk_queue.key_risk === "missing_monthly_budget" &&
      keyRiskBody.key_risk_queue.support_action === "review_budget" &&
      keyRiskBody.key_risk_queue.selected === true &&
      typeof keyRiskBody.key_risk_queue.count === "number" &&
      Array.isArray(keyRiskBody.key_risk_queue.keys) &&
      typeof keyRiskBody.key_risk_queue.queue_href === "string" &&
      keyRiskBody.key_risk_queue.queue_href.includes(
        "key_risk=missing_monthly_budget",
      ) &&
      typeof keyRiskBody.key_risk_queue.alerts_href === "string" &&
      keyRiskBody.key_risk_queue.alerts_href.includes(
        "code=missing_monthly_budget",
      ) &&
      typeof keyRiskBody.key_risk_queue.csv_href === "string" &&
      keyRiskBody.key_risk_queue.csv_href.includes("format=csv") &&
      typeof keyRiskBody.key_risk_queue.remediation_plan === "object" &&
      keyRiskBody.key_risk_queue.remediation_plan !== null &&
      (
        keyRiskBody.key_risk_queue.remediation_plan as {
          support_action?: unknown;
        }
      ).support_action === "review_budget" &&
      (
        keyRiskBody.key_risk_queue.remediation_plan as {
          key_risk?: unknown;
        }
      ).key_risk === "missing_monthly_budget" &&
      Array.isArray(
        (
          keyRiskBody.key_risk_queue.remediation_plan as {
            resolution_notes?: unknown;
          }
        ).resolution_notes,
      ),
    "/api/billing/guardrails key_risk filter did not return concrete key queue details",
  );

  const keyRiskRemediationResponse = await fetch(
    `${baseUrl}/api/billing/key-risk-remediation`,
    {
      body: JSON.stringify({
        key_risk: "missing_monthly_budget",
        support_action: "review_budget",
      }),
      headers: { cookie, "content-type": "application/json" },
      method: "POST",
    },
  );
  assert(
    keyRiskRemediationResponse.ok,
    `/api/billing/key-risk-remediation returned ${keyRiskRemediationResponse.status}`,
  );
  const keyRiskRemediationBody = (await keyRiskRemediationResponse.json()) as {
    automation_next_input?: {
      automation_id?: unknown;
      dry_run_request?: { body?: unknown; href?: unknown; method?: unknown };
      minimum_meaningful_items?: unknown;
      next_entrypoint_href?: unknown;
      required_work_items?: unknown;
      reviewed_apply_request?: {
        body?: unknown;
        href?: unknown;
        method?: unknown;
      };
      verification?: { commands?: unknown };
      work_mode?: unknown;
    };
    dry_run?: unknown;
    key_risk?: unknown;
    links?: Record<string, unknown>;
    object?: unknown;
    results?: Array<Record<string, unknown>>;
    reviewed_apply_request?: {
      dry_run?: unknown;
      patch_requests?: unknown;
    };
    support_action?: unknown;
  };
  assert(
    keyRiskRemediationBody.object === "billing.key_risk_remediation_apply" &&
      keyRiskRemediationBody.dry_run === true &&
      keyRiskRemediationBody.key_risk === "missing_monthly_budget" &&
      keyRiskRemediationBody.support_action === "review_budget" &&
      Array.isArray(keyRiskRemediationBody.results) &&
      keyRiskRemediationBody.results.every(
        (result) =>
          result.object === "billing.key_risk_remediation_result" &&
          typeof result.id === "string" &&
          typeof result.dashboard_href === "string" &&
          (result.status !== "dry_run" ||
            (typeof result.audit_href === "string" &&
              result.audit_href.includes("target_api_key_id="))) &&
          (result.status === "dry_run" || result.status === "not_found"),
      ) &&
      typeof keyRiskRemediationBody.links?.activity === "string" &&
      keyRiskRemediationBody.links.activity.includes(
        "/activity?status=guardrail",
      ) &&
      typeof keyRiskRemediationBody.links?.guardrails === "string" &&
      keyRiskRemediationBody.links.guardrails.includes(
        "key_risk=missing_monthly_budget",
      ) &&
      keyRiskRemediationBody.links.key_management === "/api/v1/keys" &&
      keyRiskRemediationBody.links.dashboard_keys === "/dashboard#api-keys" &&
      typeof keyRiskRemediationBody.links.support_report === "string" &&
      keyRiskRemediationBody.links.support_report.includes("format=markdown") &&
      keyRiskRemediationBody.reviewed_apply_request?.dry_run === false &&
      Array.isArray(
        keyRiskRemediationBody.reviewed_apply_request.patch_requests,
      ) &&
      keyRiskRemediationBody.automation_next_input?.automation_id ===
        "openrouter" &&
      keyRiskRemediationBody.automation_next_input.minimum_meaningful_items ===
        50 &&
      keyRiskRemediationBody.automation_next_input.work_mode ===
        "full_15_minute_product_slice" &&
      typeof keyRiskRemediationBody.automation_next_input
        .next_entrypoint_href === "string" &&
      keyRiskRemediationBody.automation_next_input.next_entrypoint_href ===
        "/api/billing/key-risk-remediation" &&
      Array.isArray(
        keyRiskRemediationBody.automation_next_input.required_work_items,
      ) &&
      keyRiskRemediationBody.automation_next_input.required_work_items.length >=
        50 &&
      keyRiskRemediationBody.automation_next_input.dry_run_request?.method ===
        "POST" &&
      keyRiskRemediationBody.automation_next_input.reviewed_apply_request
        ?.method === "POST" &&
      Array.isArray(
        keyRiskRemediationBody.automation_next_input.verification?.commands,
      ),
    "/api/billing/key-risk-remediation did not return a dry-run remediation envelope with automation next input",
  );

  const keyRiskSupportNextInputResponse = await fetch(
    `${baseUrl}/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=review_budget&format=next-input`,
    {
      headers: { cookie },
    },
  );
  assert(
    keyRiskSupportNextInputResponse.ok,
    `/api/billing/support-tickets key-risk next-input returned ${keyRiskSupportNextInputResponse.status}`,
  );
  const keyRiskSupportNextInputBody =
    (await keyRiskSupportNextInputResponse.json()) as {
      automation_id?: unknown;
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
      blocked_work_items?: Array<{
        can_execute_now?: unknown;
        item?: unknown;
        status?: unknown;
      }>;
      ready_work_items?: Array<{
        can_execute_now?: unknown;
        category?: unknown;
        evidence_href?: unknown;
        expected_output?: unknown;
        item?: unknown;
        rank?: unknown;
        required?: unknown;
        status?: unknown;
        verification_command?: unknown;
      }>;
      required_work_items?: unknown;
      task_queue?: Array<{
        automation_href?: unknown;
        recent_events?: Array<{
          action?: unknown;
          href?: unknown;
          label?: unknown;
          source?: unknown;
        }>;
        support_action?: unknown;
      }>;
      verification?: { commands?: unknown };
      work_mode?: unknown;
    };
  const supportTaskQueue = keyRiskSupportNextInputBody.task_queue ?? [];
  const supportReadyWorkItems =
    keyRiskSupportNextInputBody.ready_work_items ?? [];
  const supportBlockedWorkItems =
    keyRiskSupportNextInputBody.blocked_work_items ?? [];
  const supportRecentEvents = supportTaskQueue.flatMap(
    (queue) => queue.recent_events ?? [],
  );
  assert(
    keyRiskSupportNextInputBody.object ===
      "billing_support_automation_next_input" &&
      keyRiskSupportNextInputBody.automation_id === "openrouter" &&
      keyRiskSupportNextInputBody.cadence === "FREQ=MINUTELY;INTERVAL=15" &&
      keyRiskSupportNextInputBody.minimum_meaningful_items === 50 &&
      keyRiskSupportNextInputBody.work_mode ===
        "full_15_minute_product_slice" &&
      keyRiskSupportNextInputBody.entrypoints?.support_page_href ===
        "/support" &&
      typeof keyRiskSupportNextInputBody.entrypoints?.runbook_href ===
        "string" &&
      typeof keyRiskSupportNextInputBody.entrypoints?.ticket_href ===
        "string" &&
      Array.isArray(keyRiskSupportNextInputBody.required_work_items) &&
      keyRiskSupportNextInputBody.required_work_items.length >= 50 &&
      Array.isArray(keyRiskSupportNextInputBody.ready_work_items) &&
      supportReadyWorkItems.length > 0 &&
      Array.isArray(keyRiskSupportNextInputBody.blocked_work_items) &&
      supportReadyWorkItems.length + supportBlockedWorkItems.length >= 50 &&
      Array.isArray(keyRiskSupportNextInputBody.verification?.commands) &&
      typeof keyRiskSupportNextInputBody.entrypoints
        ?.operator_checklist_ready_href === "string" &&
      keyRiskSupportNextInputBody.entrypoints.operator_checklist_ready_href.includes(
        "work_item_status=ready",
      ) &&
      supportReadyWorkItems.every(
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
      supportBlockedWorkItems.every(
        (item) =>
          item.status === "blocked" &&
          item.can_execute_now === false &&
          typeof item.item === "string",
      ) &&
      (supportTaskQueue.length === 0 ||
        supportTaskQueue.some(
          (queue) =>
            queue.support_action === "review_budget" &&
            typeof queue.automation_href === "string",
        )) &&
      (supportRecentEvents.length === 0 ||
        (supportRecentEvents.some(
          (event) =>
            event.source === "audit" &&
            event.action === "billing.key_risk_remediation.apply" &&
            typeof event.href === "string" &&
            event.href.includes("/api/billing/key-risk-remediation/audit"),
        ) &&
          supportRecentEvents.some(
            (event) =>
              event.source === "remediation" &&
              event.action === "billing.key_risk_remediation.preview" &&
              typeof event.href === "string" &&
              event.href.includes("/api/billing/key-risk-remediation"),
          ) &&
          supportRecentEvents.some(
            (event) =>
              event.source === "manifest" &&
              event.action === "billing.support_ticket_manifest.next_input" &&
              typeof event.href === "string" &&
              event.href.includes("format=next-input"),
          ) &&
          supportRecentEvents.some(
            (event) =>
              event.source === "manifest" &&
              event.action === "billing.support_automation_runbook" &&
              typeof event.href === "string" &&
              event.href.includes("format=runbook"),
          ) &&
          supportRecentEvents.some(
            (event) =>
              event.source === "manifest" &&
              event.action === "billing.support_ticket_draft" &&
              typeof event.href === "string" &&
              event.href.includes("format=ticket"),
          ))),
    "/api/billing/support-tickets key-risk next-input did not return 50+ heartbeat work items",
  );

  const keyRiskSupportWorkOrderResponse = await fetch(
    `${baseUrl}/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=review_budget&format=work-order`,
    {
      headers: { cookie },
    },
  );
  assert(
    keyRiskSupportWorkOrderResponse.ok,
    `/api/billing/support-tickets key-risk work-order returned ${keyRiskSupportWorkOrderResponse.status}`,
  );
  const keyRiskSupportWorkOrderBody =
    (await keyRiskSupportWorkOrderResponse.json()) as {
      acceptance_report?: {
        actual_items?: unknown;
        expected_closeout?: unknown;
        minimum_items?: unknown;
        rejects_padding?: unknown;
      };
      automation_id?: unknown;
      cadence?: unknown;
      entrypoints?: {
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
      recent_events?: Array<{
        action?: unknown;
        href?: unknown;
        label?: unknown;
        source?: unknown;
      }>;
      task_queue?: Array<{
        automation_href?: unknown;
        recent_events?: Array<{
          action?: unknown;
          href?: unknown;
          label?: unknown;
          source?: unknown;
        }>;
        support_action?: unknown;
      }>;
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
  const supportWorkOrderItems = keyRiskSupportWorkOrderBody.work_items ?? [];
  const supportWorkOrderRecentEvents =
    keyRiskSupportWorkOrderBody.recent_events ?? [];
  assert(
    keyRiskSupportWorkOrderBody.object ===
      "billing_support_automation_work_order" &&
      keyRiskSupportWorkOrderBody.automation_id === "openrouter" &&
      keyRiskSupportWorkOrderBody.cadence === "FREQ=MINUTELY;INTERVAL=15" &&
      keyRiskSupportWorkOrderBody.minimum_meaningful_items === 50 &&
      keyRiskSupportWorkOrderBody.work_mode ===
        "full_15_minute_product_slice" &&
      keyRiskSupportWorkOrderBody.entrypoints?.support_page === "/support" &&
      typeof keyRiskSupportWorkOrderBody.entrypoints?.next_input_href ===
        "string" &&
      typeof keyRiskSupportWorkOrderBody.entrypoints?.runbook_href ===
        "string" &&
      typeof keyRiskSupportWorkOrderBody.entrypoints?.work_order_href ===
        "string" &&
      Array.isArray(keyRiskSupportWorkOrderBody.verification?.commands) &&
      Array.isArray(
        keyRiskSupportWorkOrderBody.next_heartbeat_input?.priority_queue,
      ) &&
      Array.isArray(
        keyRiskSupportWorkOrderBody.next_heartbeat_input?.verification_commands,
      ) &&
      keyRiskSupportWorkOrderBody.next_heartbeat_input?.next_entrypoint_url ===
        "/support" &&
      typeof keyRiskSupportWorkOrderBody.next_heartbeat_input?.next_api ===
        "string" &&
      keyRiskSupportWorkOrderBody.next_heartbeat_input.next_api.includes(
        "format=next-input",
      ) &&
      keyRiskSupportWorkOrderBody.acceptance_report?.minimum_items === 50 &&
      typeof keyRiskSupportWorkOrderBody.acceptance_report?.actual_items ===
        "number" &&
      keyRiskSupportWorkOrderBody.acceptance_report.actual_items >= 50 &&
      typeof keyRiskSupportWorkOrderBody.acceptance_report
        ?.expected_closeout === "string" &&
      typeof keyRiskSupportWorkOrderBody.acceptance_report?.rejects_padding ===
        "string" &&
      supportWorkOrderItems.length >= 50 &&
      supportWorkOrderItems.every(
        (item, index) =>
          item.rank === index + 1 &&
          item.required === true &&
          typeof item.category === "string" &&
          typeof item.item === "string" &&
          typeof item.expected_output === "string" &&
          (typeof item.evidence_href === "string" ||
            item.evidence_href === null),
      ) &&
      (supportWorkOrderRecentEvents.length === 0 ||
        (supportWorkOrderRecentEvents.some(
          (event) =>
            event.source === "manifest" &&
            event.action === "billing.support_ticket_manifest.next_input" &&
            typeof event.href === "string" &&
            event.href.includes("format=next-input"),
        ) &&
          supportWorkOrderRecentEvents.some(
            (event) =>
              event.source === "manifest" &&
              event.action === "billing.support_automation_work_order" &&
              typeof event.href === "string" &&
              event.href.includes("format=work-order"),
          ))),
    "/api/billing/support-tickets key-risk work-order did not return a ranked 50+ heartbeat work order",
  );

  const invalidKeyRiskActionResponse = await fetch(
    `${baseUrl}/api/billing/guardrails?key_risk=budget_exhausted&support_action=top_up_credits`,
    {
      headers: { cookie },
    },
  );
  assert(
    invalidKeyRiskActionResponse.status === 400,
    "/api/billing/guardrails accepted a non-key support action filter",
  );

  const alertsResponse = await fetch(
    `${baseUrl}/api/billing/alerts?severity=warning&code=all&api_key_id=all&follow_up=true&limit=2&offset=0`,
    {
      headers: { cookie },
    },
  );
  assert(
    alertsResponse.ok,
    `/api/billing/alerts returned ${alertsResponse.status}`,
  );
  const alertsBody = (await alertsResponse.json()) as {
    api_key_id_filter?: unknown;
    code_filter?: unknown;
    data?: Array<Record<string, unknown>>;
    follow_up_filter?: unknown;
    has_more?: unknown;
    limit?: unknown;
    links?: {
      all_follow_up_reasons?: unknown;
      all_support_actions?: unknown;
      csv?: unknown;
      export_json?: unknown;
      follow_up_queue?: unknown;
      guardrails?: unknown;
      json?: unknown;
      markdown_report?: unknown;
      next?: unknown;
      previous?: unknown;
      receipts?: unknown;
      self?: unknown;
      settings?: unknown;
    };
    offset?: unknown;
    page_info?: {
      current_page?: unknown;
      range_end?: unknown;
      range_start?: unknown;
      remaining?: unknown;
      total_pages?: unknown;
    };
    severity_filter?: unknown;
    summary?: {
      filtered_alerts?: unknown;
      page_remaining?: unknown;
      returned_alerts?: unknown;
      support_follow_up_alerts?: unknown;
      total_alerts?: unknown;
      warning_alerts?: unknown;
    };
    support_follow_up_by_code?: Array<Record<string, unknown>>;
    support_follow_up_by_action?: Array<Record<string, unknown>>;
    support_follow_up_total?: unknown;
    support_action_filter?: unknown;
    total?: unknown;
  };
  assert(
    Array.isArray(alertsBody.data) &&
      alertsBody.data.every(
        (alert) =>
          typeof alert.code === "string" &&
          typeof alert.alert_href === "string" &&
          typeof alert.requires_support_follow_up === "boolean" &&
          typeof alert.support_action === "string" &&
          typeof alert.support_action_href === "string",
      ) &&
      alertsBody.api_key_id_filter === null &&
      alertsBody.code_filter === null &&
      alertsBody.follow_up_filter === true &&
      typeof alertsBody.links?.self === "string" &&
      alertsBody.links.self.includes("follow_up=true") &&
      typeof alertsBody.links?.csv === "string" &&
      alertsBody.links.csv.includes("format=csv") &&
      alertsBody.links.csv.includes("follow_up=true") &&
      typeof alertsBody.links?.json === "string" &&
      alertsBody.links.json.includes("format=json") &&
      alertsBody.links.json.includes("follow_up=true") &&
      typeof alertsBody.links?.export_json === "string" &&
      alertsBody.links.export_json.includes("format=json") &&
      alertsBody.links.guardrails === "/api/billing/guardrails" &&
      typeof alertsBody.links?.receipts === "string" &&
      alertsBody.links.receipts.includes("/api/billing/receipts") &&
      alertsBody.links.settings === "/api/billing/settings" &&
      typeof alertsBody.links?.markdown_report === "string" &&
      alertsBody.links.markdown_report.includes("/api/billing/investigation") &&
      alertsBody.links.markdown_report.includes("format=markdown") &&
      (typeof alertsBody.links.next === "string" ||
        alertsBody.links.next === null) &&
      alertsBody.links.previous === null &&
      typeof alertsBody.links?.follow_up_queue === "string" &&
      alertsBody.links.follow_up_queue.includes("follow_up=true") &&
      typeof alertsBody.links?.all_follow_up_reasons === "string" &&
      alertsBody.links.all_follow_up_reasons.includes("severity=all") &&
      alertsBody.links.all_follow_up_reasons.includes("follow_up=true") &&
      typeof alertsBody.links?.all_support_actions === "string" &&
      alertsBody.links.all_support_actions.includes("support_action=all") &&
      typeof alertsBody.page_info?.current_page === "number" &&
      (typeof alertsBody.page_info.range_end === "number" ||
        alertsBody.page_info.range_end === null) &&
      (typeof alertsBody.page_info.range_start === "number" ||
        alertsBody.page_info.range_start === null) &&
      typeof alertsBody.page_info.remaining === "number" &&
      typeof alertsBody.page_info.total_pages === "number" &&
      typeof alertsBody.summary?.filtered_alerts === "number" &&
      typeof alertsBody.summary.page_remaining === "number" &&
      typeof alertsBody.summary.returned_alerts === "number" &&
      typeof alertsBody.summary.support_follow_up_alerts === "number" &&
      typeof alertsBody.summary.total_alerts === "number" &&
      typeof alertsBody.summary.warning_alerts === "number" &&
      Array.isArray(alertsBody.support_follow_up_by_code) &&
      alertsBody.support_follow_up_by_code.every(
        (item) =>
          typeof item.code === "string" &&
          typeof item.count === "number" &&
          typeof item.csv_href === "string" &&
          item.csv_href.includes("format=csv") &&
          typeof item.queue_href === "string" &&
          item.queue_href.includes("follow_up=true"),
      ) &&
      Array.isArray(alertsBody.support_follow_up_by_action) &&
      alertsBody.support_follow_up_by_action.every(
        (item) =>
          typeof item.support_action === "string" &&
          typeof item.count === "number" &&
          typeof item.csv_href === "string" &&
          item.csv_href.includes("format=csv") &&
          item.csv_href.includes("support_action=") &&
          typeof item.queue_href === "string" &&
          item.queue_href.includes("support_action="),
      ) &&
      typeof alertsBody.support_follow_up_total === "number" &&
      alertsBody.support_action_filter === null &&
      alertsBody.limit === 2 &&
      alertsBody.offset === 0 &&
      alertsBody.severity_filter === "warning" &&
      typeof alertsBody.total === "number" &&
      typeof alertsBody.has_more === "boolean",
    "/api/billing/alerts did not return paginated guardrail alert codes",
  );
}

async function smokeBillingSettings(cookie: string) {
  const settingsResponse = await fetch(`${baseUrl}/api/billing/settings`, {
    body: JSON.stringify({
      autoTopUpAmountUsd: 25,
      autoTopUpEnabled: true,
      lowBalanceAlertUsd: 3,
    }),
    headers: {
      "content-type": "application/json",
      cookie,
    },
    method: "PATCH",
  });
  assert(
    settingsResponse.status === 200,
    `/api/billing/settings returned ${settingsResponse.status}`,
  );

  const body = (await settingsResponse.json()) as {
    autoTopUpAmountMicroUsd?: unknown;
    autoTopUpConfigured?: unknown;
    autoTopUpEnabled?: unknown;
    autoTopUpLastAttempt?: {
      currentStatus?: unknown;
      paymentMethodConfigured?: unknown;
      requiresSupportFollowUp?: unknown;
      supportAction?: unknown;
      supportActionHref?: unknown;
    };
    autoTopUpReadiness?: unknown;
    autoTopUpRecoveryPath?: unknown;
    autoTopUpRecoveryRequired?: unknown;
    isLowBalance?: unknown;
    links?: {
      alerts?: unknown;
      auto_top_up_attempt?: unknown;
      billing_console?: unknown;
      checkout?: unknown;
      export_csv?: unknown;
      export_json?: unknown;
      guardrails?: unknown;
      investigation?: unknown;
      ledger?: unknown;
      payment_method_setup?: unknown;
      receipts?: unknown;
      self?: unknown;
      support_report?: unknown;
    };
    lowBalanceAlertMicroUsd?: unknown;
    paymentMethodConfigured?: unknown;
    paymentMethodConfiguredAt?: unknown;
    stripeCheckoutConfigured?: unknown;
    topUpRequiredToThresholdMicroUsd?: unknown;
    topUpRequiredToThresholdUsd?: unknown;
  };

  // This endpoint persists wallet guardrails used by the Billing page. Assert
  // the server-side USD-to-micro-USD conversion so UI form changes cannot
  // accidentally drift away from wallet storage semantics.
  assert(
    body.lowBalanceAlertMicroUsd === 3_000_000,
    "/api/billing/settings did not persist the low-balance alert threshold",
  );
  assert(
    body.autoTopUpAmountMicroUsd === 25_000_000,
    "/api/billing/settings did not persist the auto top-up amount",
  );
  assert(
    body.autoTopUpEnabled === true,
    "/api/billing/settings did not persist the auto top-up enabled flag",
  );
  assert(
    body.autoTopUpConfigured === true &&
      typeof body.autoTopUpLastAttempt?.currentStatus === "string" &&
      typeof body.autoTopUpLastAttempt.paymentMethodConfigured === "boolean" &&
      typeof body.autoTopUpLastAttempt.requiresSupportFollowUp === "boolean" &&
      typeof body.autoTopUpLastAttempt.supportAction === "string" &&
      typeof body.autoTopUpLastAttempt.supportActionHref === "string" &&
      typeof body.autoTopUpReadiness === "string" &&
      typeof body.autoTopUpRecoveryPath === "string" &&
      typeof body.autoTopUpRecoveryRequired === "boolean" &&
      typeof body.isLowBalance === "boolean" &&
      typeof body.paymentMethodConfigured === "boolean" &&
      (typeof body.paymentMethodConfiguredAt === "string" ||
        body.paymentMethodConfiguredAt === null) &&
      typeof body.stripeCheckoutConfigured === "boolean" &&
      typeof body.topUpRequiredToThresholdMicroUsd === "number" &&
      typeof body.topUpRequiredToThresholdUsd === "number",
    "/api/billing/settings did not return billing settings observability fields",
  );
  assert(
    body.links?.self === "/api/billing/settings" &&
      typeof body.links.alerts === "string" &&
      body.links.alerts.includes("follow_up=true") &&
      body.links.auto_top_up_attempt === "/api/billing/auto-top-up/attempt" &&
      body.links.billing_console === "/billing" &&
      body.links.checkout === "/api/billing/checkout" &&
      typeof body.links.export_csv === "string" &&
      body.links.export_csv.includes("format=csv") &&
      typeof body.links.export_json === "string" &&
      body.links.export_json.includes("format=json") &&
      body.links.guardrails === "/api/billing/guardrails" &&
      typeof body.links.investigation === "string" &&
      body.links.investigation.includes("escalation=follow_up") &&
      typeof body.links.ledger === "string" &&
      body.links.ledger.includes("/api/billing/ledger") &&
      body.links.payment_method_setup === "/api/billing/payment-method/setup" &&
      typeof body.links.receipts === "string" &&
      body.links.receipts.includes("/api/billing/receipts") &&
      typeof body.links.support_report === "string" &&
      body.links.support_report.includes("format=markdown"),
    "/api/billing/settings did not return follow-up links",
  );
}

async function smokeCreditsSummaryApi(managementKey: string) {
  for (const path of ["/api/v1/credits", "/v1/credits", "/credits"]) {
    const response = await fetch(`${baseUrl}${path}`, {
      headers: { authorization: `Bearer ${managementKey}` },
    });
    assert(response.ok, `${path} returned ${response.status}`);

    const body = (await response.json()) as {
      data?: {
        balance?: unknown;
        balance_micro_usd?: unknown;
        total_credits?: unknown;
        total_credits_micro_usd?: unknown;
        total_usage?: unknown;
        total_usage_micro_usd?: unknown;
      };
    };

    // Credits power OpenRouter-style prepaid billing. Check all public aliases
    // so SDK users and OpenRouter-compatible clients see the same wallet shape.
    assert(
      typeof body.data?.total_credits === "number",
      `${path} did not return lifetime credit totals`,
    );
    assert(
      typeof body.data?.total_usage === "number",
      `${path} did not return lifetime usage totals`,
    );
    assert(
      typeof body.data?.balance === "number",
      `${path} did not return decimal wallet balance`,
    );
    assert(
      typeof body.data?.balance_micro_usd === "number" &&
        typeof body.data?.total_credits_micro_usd === "number" &&
        typeof body.data?.total_usage_micro_usd === "number",
      `${path} did not return micro-USD reconciliation fields`,
    );
  }

  const scopedKey = await createSmokeScopedApiKey(managementKey, {
    label: "credits-permission",
    requestsPerMinute: 1,
  });

  try {
    for (const path of ["/api/v1/credits", "/v1/credits", "/credits"]) {
      await expectCreditsPermissionDenied(path, scopedKey.plaintext);
    }
  } finally {
    await deleteSmokeApiKey(managementKey, scopedKey.hash);
  }
}

async function expectCreditsPermissionDenied(
  path: string,
  bearerToken: string,
) {
  const response = await fetch(`${baseUrl}${path}`, {
    headers: { authorization: `Bearer ${bearerToken}` },
  });
  assert(
    response.status === 403,
    `${path} returned ${response.status} for a scoped key`,
  );

  const body = (await response.json()) as {
    error?: {
      code?: unknown;
      type?: unknown;
    };
  };

  assert(
    body.error?.code === "management_permission_required",
    `${path} did not require management permission for credits access`,
  );
  assert(
    body.error?.type === "permission_error",
    `${path} did not return a permission_error type for scoped credits access`,
  );
}

async function smokeBillingCheckoutNotConfigured(cookie: string) {
  if (process.env.STRIPE_SECRET_KEY) {
    return;
  }

  const checkoutResponse = await fetch(`${baseUrl}/api/billing/checkout`, {
    body: JSON.stringify({ amountUsd: 10 }),
    headers: {
      "content-type": "application/json",
      cookie,
    },
    method: "POST",
  });
  assert(
    checkoutResponse.status === 501,
    `/api/billing/checkout returned ${checkoutResponse.status} without Stripe configured`,
  );

  const body = (await checkoutResponse.json()) as {
    code?: unknown;
    error?: unknown;
    links?: {
      alerts?: unknown;
      auto_top_up_attempt?: unknown;
      billing_console?: unknown;
      checkout?: unknown;
      export_json?: unknown;
      guardrails?: unknown;
      investigation?: unknown;
      ledger?: unknown;
      payment_method_setup?: unknown;
      receipts?: unknown;
      settings?: unknown;
      status?: unknown;
      support_report?: unknown;
    };
  };

  // Local and CI release gates normally run without Stripe credentials. Lock in
  // the graceful not-configured response while avoiding real checkout creation
  // in environments that do have production-like Stripe keys.
  assert(
    body.code === "stripe_not_configured",
    "/api/billing/checkout did not return the Stripe not-configured code",
  );
  assert(
    typeof body.error === "string" && body.error.length > 0,
    "/api/billing/checkout did not return a human-readable Stripe setup error",
  );
  assert(
    body.links?.billing_console === "/billing" &&
      body.links.auto_top_up_attempt === "/api/billing/auto-top-up/attempt" &&
      body.links.checkout === "/api/billing/checkout" &&
      body.links.status === "/api/billing/status" &&
      body.links.settings === "/api/billing/settings" &&
      body.links.guardrails === "/api/billing/guardrails" &&
      body.links.payment_method_setup === "/api/billing/payment-method/setup" &&
      typeof body.links.alerts === "string" &&
      body.links.alerts.includes("follow_up=true") &&
      typeof body.links.investigation === "string" &&
      body.links.investigation.includes("escalation=follow_up") &&
      typeof body.links.support_report === "string" &&
      body.links.support_report.includes("format=markdown") &&
      typeof body.links.export_json === "string" &&
      body.links.export_json.includes("format=json") &&
      typeof body.links.ledger === "string" &&
      body.links.ledger.includes("/api/billing/ledger") &&
      typeof body.links.receipts === "string" &&
      body.links.receipts.includes("/api/billing/receipts"),
    "/api/billing/checkout did not return stable billing follow-up links",
  );
}

async function smokeBillingPaymentMethodSetupNotConfigured(cookie: string) {
  if (process.env.STRIPE_SECRET_KEY) {
    return;
  }

  const setupResponse = await fetch(
    `${baseUrl}/api/billing/payment-method/setup`,
    {
      headers: { cookie },
      method: "POST",
    },
  );
  assert(
    setupResponse.status === 501,
    `/api/billing/payment-method/setup returned ${setupResponse.status} without Stripe configured`,
  );

  const body = (await setupResponse.json()) as {
    code?: unknown;
    error?: unknown;
    links?: {
      alerts?: unknown;
      auto_top_up_attempt?: unknown;
      billing_console?: unknown;
      checkout?: unknown;
      guardrails?: unknown;
      investigation?: unknown;
      payment_method_setup?: unknown;
      settings?: unknown;
      status?: unknown;
      support_report?: unknown;
    };
  };

  assert(
    body.code === "stripe_not_configured" &&
      typeof body.error === "string" &&
      typeof body.links?.alerts === "string" &&
      body.links.alerts.includes("follow_up=true") &&
      body.links?.auto_top_up_attempt === "/api/billing/auto-top-up/attempt" &&
      body.links?.billing_console === "/billing" &&
      body.links.checkout === "/api/billing/checkout" &&
      body.links.guardrails === "/api/billing/guardrails" &&
      typeof body.links.investigation === "string" &&
      body.links.investigation.includes("escalation=follow_up") &&
      body.links.payment_method_setup === "/api/billing/payment-method/setup" &&
      body.links.settings === "/api/billing/settings" &&
      body.links.status === "/api/billing/status" &&
      typeof body.links.support_report === "string" &&
      body.links.support_report.includes("format=markdown"),
    "/api/billing/payment-method/setup did not return stable setup recovery links",
  );
}

async function smokeBillingAutoTopUpAttemptNotConfigured(cookie: string) {
  if (process.env.STRIPE_SECRET_KEY) {
    return;
  }

  const attemptResponse = await fetch(
    `${baseUrl}/api/billing/auto-top-up/attempt`,
    {
      headers: { cookie },
      method: "POST",
    },
  );
  assert(
    attemptResponse.status === 501,
    `/api/billing/auto-top-up/attempt returned ${attemptResponse.status} without Stripe configured`,
  );

  const body = (await attemptResponse.json()) as {
    code?: unknown;
    links?: {
      alerts?: unknown;
      auto_top_up_attempt?: unknown;
      billing_console?: unknown;
      checkout?: unknown;
      guardrails?: unknown;
      investigation?: unknown;
      payment_method_setup?: unknown;
      settings?: unknown;
      status?: unknown;
      support_report?: unknown;
    };
    reason?: unknown;
    status?: unknown;
  };

  assert(
    body.code === "stripe_not_configured" &&
      body.reason === "stripe_not_configured" &&
      body.status === "skipped" &&
      typeof body.links?.alerts === "string" &&
      body.links.alerts.includes("follow_up=true") &&
      body.links?.auto_top_up_attempt === "/api/billing/auto-top-up/attempt" &&
      body.links.billing_console === "/billing" &&
      body.links.checkout === "/api/billing/checkout" &&
      body.links.guardrails === "/api/billing/guardrails" &&
      typeof body.links.investigation === "string" &&
      body.links.investigation.includes("escalation=follow_up") &&
      body.links.payment_method_setup === "/api/billing/payment-method/setup" &&
      body.links.settings === "/api/billing/settings" &&
      body.links.status === "/api/billing/status" &&
      typeof body.links.support_report === "string" &&
      body.links.support_report.includes("format=markdown"),
    "/api/billing/auto-top-up/attempt did not return stable recovery links",
  );
}

async function smokeBillingExport(cookie: string) {
  const exportResponse = await fetch(`${baseUrl}/api/billing/export`, {
    headers: { cookie },
  });
  assert(
    exportResponse.status === 200,
    `/api/billing/export returned ${exportResponse.status}`,
  );
  assert(
    exportResponse.headers.get("content-type")?.includes("text/csv"),
    "/api/billing/export did not return a CSV content type",
  );
  assert(
    exportResponse.headers
      .get("content-disposition")
      ?.includes("ai-gateway-billing-"),
    "/api/billing/export did not return the billing export filename",
  );

  const csv = await exportResponse.text();
  assert(
    csv.startsWith(
      "created_at,id,type,amount_micro_usd,balance_after_micro_usd",
    ),
    "/api/billing/export did not return the expected billing CSV header",
  );
  assert(
    csv.includes("stripe_invoice_id") &&
      csv.includes("stripe_receipt_url") &&
      csv.includes("receipt_support_report_href") &&
      csv.includes("resolve_href"),
    "/api/billing/export did not include Stripe receipt support columns",
  );

  const jsonResponse = await fetch(
    `${baseUrl}/api/billing/export?format=json`,
    {
      headers: { cookie },
    },
  );
  assert(
    jsonResponse.status === 200,
    `/api/billing/export?format=json returned ${jsonResponse.status}`,
  );
  assert(
    jsonResponse.headers.get("content-type")?.includes("application/json"),
    "/api/billing/export?format=json did not return JSON",
  );
  assert(
    jsonResponse.headers
      .get("content-disposition")
      ?.includes("ai-gateway-billing-"),
    "/api/billing/export?format=json did not return the billing export filename",
  );

  const json = (await jsonResponse.json()) as {
    object?: unknown;
    format?: unknown;
    data?: Array<Record<string, unknown>>;
    links?: {
      billing_console?: unknown;
      investigation?: unknown;
      markdown_report?: unknown;
      support_report?: unknown;
    };
  };
  assert(
    json.object === "billing.export" &&
      json.format === "json" &&
      json.links?.billing_console === "/billing" &&
      typeof json.links?.investigation === "string" &&
      json.links.investigation.includes("/api/billing/investigation") &&
      json.links.investigation.includes("escalation=follow_up") &&
      typeof json.links?.markdown_report === "string" &&
      json.links.markdown_report.includes("/api/billing/investigation") &&
      json.links.markdown_report.includes("format=markdown") &&
      json.links.markdown_report.includes("receipt_evidence_status=all") &&
      json.links.markdown_report.includes("receipt_support_action=all") &&
      typeof json.links?.support_report === "string" &&
      json.links.support_report.includes("/api/billing/investigation") &&
      json.links.support_report.includes("format=markdown") &&
      json.links.support_report.includes("receipt_evidence_status=all") &&
      json.links.support_report.includes("receipt_support_action=all") &&
      Array.isArray(json.data),
    "/api/billing/export?format=json did not return the export envelope",
  );

  const firstRow = json.data[0];
  if (firstRow) {
    assert(
      "stripe_invoice_id" in firstRow &&
        "stripe_receipt_url" in firstRow &&
        "receipt_reconciliation_href" in firstRow &&
        "receipt_support_action_href" in firstRow &&
        "receipt_support_report_href" in firstRow &&
        "resolve_href" in firstRow &&
        firstRow.resolve_href === firstRow.receipt_support_action_href,
      "/api/billing/export?format=json did not include Stripe receipt support fields",
    );
  }
}

async function smokeActivityPage(cookie: string) {
  const activityResponse = await fetch(`${baseUrl}/activity`, {
    headers: { cookie },
    redirect: "manual",
  });
  assert(
    activityResponse.status === 200,
    `/activity returned ${activityResponse.status}`,
  );
  const activityBody = await activityResponse.text();

  // Activity is the usage investigation surface behind OpenRouter-style
  // dashboards. Keep this smoke anchored on stable labels, not row counts,
  // because a fresh smoke account can legitimately have no requests yet.
  const expectedSections = [
    ["Activity", "Activity"],
    ["Inspect recent gateway requests.", "查看最近的网关请求。"],
    ["Cache observability", "缓存可观测性"],
    [
      "Response cache fields are ready for reporting.",
      "响应缓存字段已经可用于报表。",
    ],
    ["Activity API", "Activity API"],
    ["No requests match the current filters.", "没有请求匹配当前筛选条件。"],
  ];

  for (const [englishText, chineseText] of expectedSections) {
    assert(
      activityBody.includes(englishText) || activityBody.includes(chineseText),
      `/activity did not render expected section: ${englishText}`,
    );
  }

  assert(
    !activityBody.includes("Something went wrong!"),
    "/activity rendered an error boundary",
  );
}

async function smokeUsageExport(cookie: string) {
  const exportResponse = await fetch(
    `${baseUrl}/api/usage/export?provider=all&status=all&q=`,
    {
      headers: { cookie },
    },
  );
  assert(
    exportResponse.status === 200,
    `/api/usage/export returned ${exportResponse.status}`,
  );
  assert(
    exportResponse.headers.get("content-type")?.includes("text/csv"),
    "/api/usage/export did not return a CSV content type",
  );
  assert(
    exportResponse.headers
      .get("content-disposition")
      ?.includes("ai-gateway-usage-"),
    "/api/usage/export did not return the usage export filename",
  );
  const csv = await exportResponse.text();
  assert(
    csv.startsWith(
      "created_at,id,api_key_name,api_type,app_id,model,provider,status_code",
    ),
    "/api/usage/export did not return the expected usage CSV header",
  );
}

async function smokePresetSessionManagement(cookie: string) {
  const sessionPresetListResponse = await fetch(
    `${baseUrl}/api/presets?limit=1&offset=0&q=smoke`,
    {
      headers: { cookie },
    },
  );
  assert(
    sessionPresetListResponse.ok,
    `/api/presets session list returned ${sessionPresetListResponse.status}`,
  );
  const sessionPresetListBody = (await sessionPresetListResponse.json()) as {
    data?: Array<unknown>;
    has_more?: boolean;
    limit?: number;
    object?: string;
    offset?: number;
    total?: number;
  };
  assert(
    sessionPresetListBody.object === "list" &&
      Array.isArray(sessionPresetListBody.data) &&
      typeof sessionPresetListBody.has_more === "boolean" &&
      sessionPresetListBody.limit === 1 &&
      sessionPresetListBody.offset === 0 &&
      typeof sessionPresetListBody.total === "number",
    "/api/presets session list did not return paginated preset metadata",
  );

  const sessionArchiveResponse = await fetch(`${baseUrl}/api/presets`, {
    body: JSON.stringify({ ids: ["preset_missing_session_smoke"] }),
    headers: {
      cookie,
      "content-type": "application/json",
    },
    method: "DELETE",
  });
  assert(
    sessionArchiveResponse.ok,
    `/api/presets session DELETE returned ${sessionArchiveResponse.status}`,
  );
  const sessionArchiveBody = (await sessionArchiveResponse.json()) as {
    archived_ids?: Array<string>;
    not_found_ids?: Array<string>;
  };
  assert(
    sessionArchiveBody.archived_ids?.length === 0 &&
      sessionArchiveBody.not_found_ids?.includes(
        "preset_missing_session_smoke",
      ),
    "/api/presets session DELETE did not return bulk archive metadata",
  );
}

async function smokePresetDetailPage(
  cookie: string,
  preset: { id: string; slug: string },
) {
  const detailResponse = await fetch(
    `${baseUrl}/dashboard/presets/${preset.id}`,
    {
      headers: { cookie },
      redirect: "manual",
    },
  );
  assert(
    detailResponse.status === 200,
    `/dashboard/presets/${preset.id} returned ${detailResponse.status}`,
  );
  const detailBody = await detailResponse.text();
  assert(
    detailBody.includes(preset.slug),
    "/dashboard/presets/$id did not render the preset slug",
  );
  assert(
    detailBody.includes("temperature"),
    "/dashboard/presets/$id did not render reusable preset config",
  );
  assert(
    detailBody.includes("Audit trail") || detailBody.includes("审计记录"),
    "/dashboard/presets/$id did not render preset audit events",
  );
  assert(
    detailBody.includes("Load more audit events") ||
      detailBody.includes("加载更多审计记录") ||
      detailBody.includes("Audit events are loaded in pages") ||
      detailBody.includes("审计记录按页加载"),
    "/dashboard/presets/$id did not render paginated audit affordances",
  );
  assert(
    detailBody.includes("version.designate") &&
      (detailBody.includes("Action") || detailBody.includes("事件")),
    "/dashboard/presets/$id did not render audit action filtering controls",
  );
  assert(
    detailBody.includes("status.update") && detailBody.includes("bulk.archive"),
    "/dashboard/presets/$id did not render lifecycle audit actions",
  );
  assert(
    detailBody.includes("Keep smoke replies short."),
    "/dashboard/presets/$id did not render reusable system instructions",
  );
  assert(
    !detailBody.includes("Something went wrong!"),
    "/dashboard/presets/$id rendered an error boundary",
  );
}
