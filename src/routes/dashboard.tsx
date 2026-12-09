import { WorkspaceModal } from "#/components/workspace-modal";
import { WorkspaceDestinations } from "#/components/workspace-destinations";
import {
  isWorkspaceSection,
  resolveDashboardSection,
  matchesWorkspaceKeySearch,
} from "#/lib/workspace-page-state";
import { WorkspaceBudgetEditor } from "#/components/workspace-budget-editor";
import {
  WorkspaceFilesPanel,
  WorkspaceServerTools,
  WorkspaceClassifiersPanel,
} from "#/components/workspace-capability-pages";
import { WorkspaceNavigation } from "#/components/workspace-navigation";
import "#/components/workspace-pages.css";
import { CreditsPaymentActions } from "#/components/billing/credits-payment-actions";
import { CreditOrders } from "#/components/billing/credit-orders";
import { toCreditLedgerDisplayRow } from "#/lib/credit-ledger-display-row";
import { RequestLogTable } from "#/components/activity/request-log-table";
import { AccountProfileEditor } from "#/components/account-profile-editor";
import { Sub2ApiAccountLinker } from "#/components/sub2api-account-linker";
import { Sub2ApiAccountSummary } from "#/components/sub2api-account-summary";
import {
  ProfileUsageSummary,
  ProfileActivityHeatmap,
} from "#/components/activity/profile-usage-summary";
import { WorkspaceListTable } from "#/components/workspace-list-table";
import {
  createFileRoute,
  Link,
  redirect,
  useLocation,
  useRouter,
} from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import {
  Bell,
  Search,
  MoreVertical,
  Info,
  UserRound,
  Settings,
  LockKeyhole,
  Archive,
  Activity,
  AppWindow,
  BookOpen,
  ChevronsUpDown,
  SlidersHorizontal,
  Wallet,
} from "lucide-react";
import type { ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { listApiKeyAuditEvents, listApiKeys } from "#/lib/api-keys";
import {
  buildApiKeyAutomationExecutionPolicy,
  type ApiKeyAutomationExecutionPolicy,
} from "#/lib/api-key-automation-execution-policy";
import { getBillingStatus } from "#/lib/billing";
import { CREDIT_TOPUP_PRESETS_USD } from "#/lib/billing-config";
import {
  buildBillingPaidUsageSupportQueues as buildSharedBillingPaidUsageSupportQueues,
  getBillingAutoTopUpReadiness,
} from "#/lib/billing-readiness";
import {
  formatAutoTopUpBlocker,
  formatAutoTopUpStatus,
} from "#/lib/billing-format";
import { listProviderCredentials } from "#/lib/byok";
import {
  getBillingInvestigation,
  getCreditWallet,
  listCreditLedger,
  listCreditLedgerPage,
} from "#/lib/credits";
import {
  estimateModelCostMicroUsd,
  gatewayModels,
  getModelPath,
  type GatewayModel,
  type UpstreamProviderId,
} from "#/lib/ai/models";
import { useI18n } from "#/lib/i18n";
import {
  getApiKeyLifecycleKind,
  type ApiKeyLifecycleKind,
} from "#/lib/api-key-lifecycle";
import {
  assignmentCountLabel,
  buildGuardrailPolicyPayload,
  createGuardrailPolicyDraft,
  type GuardrailPolicyDraft,
} from "#/lib/guardrail-dashboard";
import {
  formatUsageCost,
  formatKnownCostSubtotal,
} from "#/lib/usage-cost-display";
import {
  getPersonalOnboardingReadiness,
  type PersonalOnboardingReadiness,
} from "#/lib/personal-onboarding-readiness";
import { listPresets } from "#/lib/presets";
import { emptyPlaygroundSearch } from "#/lib/public-route-search";
import {
  buildWorkspacePlaygroundHref,
  withWorkspaceId,
} from "#/lib/workspace-navigation";
import { formatRouteFilterReason } from "#/lib/routing-policy/route-filter-reasons";
import {
  buildDashboardGenerationEvidenceHref,
  countServerVerifiedFirstSuccessModels,
  findLedgerEntryForGeneration,
  isServerVerifiedFirstSuccessEvent,
  resolveGenerationUsageMatchKind,
} from "#/lib/dashboard-first-success-evidence";
import { getCurrentSession } from "#/lib/session";
import {
  getUsageQuota,
  getUsageSummary,
  getGenerationMetadata,
  listApiKeyUsage,
  listModelUsage,
  listProviderHealth,
  listUsageEvents,
} from "#/lib/usage";
import {
  cancelWorkspaceInvite,
  inviteWorkspaceMember,
  listWorkspaceInvites,
  listWorkspaceMembers,
  listWorkspaces,
  removeWorkspaceMember,
  updateWorkspaceMemberRole,
  updateWorkspace,
  updateWorkspaceBudget,
  type WorkspaceAssignableRole,
} from "#/lib/workspaces";
import { getDataPolicy, updateDataPolicy } from "#/lib/data-policy";
import { gatewayProviders } from "#/lib/ai/providers";
import { getPreferences, updatePreferences } from "#/lib/preferences";
import { SiteHeader } from "#/components/site-header";
import { ActivityAnalyticsPanel } from "#/components/activity/activity-analytics-panel";
import { EligibilityPreview } from "#/components/dashboard/eligibility-preview";
import { DeveloperAppsPanel } from "#/components/dashboard/developer-apps-panel";
import { ProviderChannelOperatorController } from "#/components/provider-channels/ProviderChannelOperatorController";
import "#/components/activity/activity-analytics.css";

type RouterSimulation = {
  error?: string;
  filtered_routes?: Array<{
    pricing?: RouterSimulationPricingSnapshot;
    provider: string;
    reasons: Array<string>;
    routing_signals?: RouterSimulationSignalSnapshot;
    suggested_actions?: Array<string>;
    upstream_model: string;
  }>;
  model?: string;
  route_count?: number;
  routing_policy?: {
    allow_fallbacks: boolean | null;
    data_collection: string | null;
    max_price: Record<string, number | string> | null;
    ignore: Array<string>;
    only: Array<string>;
    order: Array<string>;
    quantizations: Array<string>;
    require_parameters: boolean;
    sort: string | null;
    zdr: boolean;
  };
  routes?: Array<{
    index: number;
    latency_ms: number | null;
    pricing?: RouterSimulationPricingSnapshot;
    provider: string;
    routing_signals?: RouterSimulationSignalSnapshot;
    selected: boolean;
    throughput_tokens_per_second: number | null;
    upstream_model: string;
    uptime_last_30m: number | null;
  }>;
  selected?: {
    provider: string;
    upstreamModel: string;
  } | null;
  strategy?: string;
  summary?: string;
  support_diagnostic?: {
    markdown: string;
    next_actions: Array<string>;
  };
};

type RouterSimulationPricingExceeded = {
  actual: number | null;
  dimension: string;
  max: number | null;
};

type RouterSimulationPricingSnapshot = {
  audio_usd: null;
  exceeded: Array<RouterSimulationPricingExceeded>;
  image_usd: null;
  input_per_million_usd: number | null;
  max_price_exceeded: boolean;
  output_per_million_usd: number | null;
  pricing_available: boolean;
  request_usd: null;
};

type RouterSimulationSignalSnapshot = {
  latency_ms: number | null;
  source: "live" | "none";
  throughput_tokens_per_second: number | null;
  uptime_last_30m: number | null;
};

type ApiKeyDashboardRow = Awaited<ReturnType<typeof listApiKeys>>[number];
type ApiKeyCreateFailureSupportReceipt = {
  retry_guidance?: {
    object?: string;
    user_message?: string;
  };
};
type BillingInvestigationSnapshot = Awaited<
  ReturnType<typeof getBillingInvestigation>
>;
type BillingKeySupportQueueRow =
  BillingInvestigationSnapshot["summary"]["key_support_queues"][number];
type BillingKeyRiskQueueLocator = Partial<
  Pick<BillingKeySupportQueueRow, "action" | "reason">
> & {
  key_risk?: string;
  support_action?: string;
};
type BillingKeyRemediationPreview = {
  object: "billing.key_risk_remediation_apply";
  applied: number;
  approval_receipts: Array<BillingKeyRemediationApprovalReceipt>;
  automation_next_input: BillingKeyRemediationAutomationNextInput;
  dry_run: boolean;
  links: {
    activity: string;
    audit_evidence: string;
    dashboard_keys: string;
    guardrails: string;
    key_management: string;
    support_report: string;
  };
  requested: number;
  receipt_summary: BillingKeyRemediationReceiptSummary;
  reviewed_apply_request: ReturnType<
    typeof buildBillingKeyRemediationApplyBody
  >;
  results: Array<{
    activity_href?: string;
    audit_href?: string;
    dashboard_href?: string;
    id: string;
    object: "billing.key_risk_remediation_result";
    recommended_patch?: {
      id: string;
      monthlyBudgetUsd?: number;
      requestsPerMinute?: number;
    };
    approval_receipt?: BillingKeyRemediationApprovalReceipt;
    status: "applied" | "dry_run" | "not_found";
  }>;
  skipped: number;
};
type BillingKeyRemediationReceiptSummary = {
  object: "billing.key_risk_remediation_receipt_summary";
  action: "billing.key_risk_remediation.apply";
  approved_apply?: boolean;
  approved_receipts: number;
  dry_run?: boolean;
  missing_approval_receipts?: number;
  requested_patch_count?: number;
  returned_receipts?: number;
  skipped_results?: number;
  unique_reviewers?: Array<string>;
};
type BillingKeyRemediationApprovalReceipt = {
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
  requested_patch: Record<string, unknown> | null;
  reviewer: string | null;
  status: "applied" | "dry_run" | "not_found";
  support_action: string;
  target_api_key_id: string | null;
};
type BillingKeyRemediationAuditEvidence = {
  object: "billing.key_risk_remediation_audit_evidence";
  action: "billing.key_risk_remediation.apply";
  automation_next_input: BillingKeyRemediationAuditNextInput;
  data: Array<{
    action: string;
    actorApiKeyId: string | null;
    createdAt: string;
    created_at: string;
    evidence_hrefs: {
      activity_href: string;
      audit_href: string;
      dashboard_key_href: string;
    };
    approval_receipt: BillingKeyRemediationApprovalReceipt;
    id: string;
    metadata: Record<string, unknown>;
    targetApiKeyId: string | null;
  }>;
  has_more: boolean;
  key_risk: string;
  links: {
    dashboard_keys: string;
    guardrails: string;
    remediation_preview: string;
    self: string;
    support_ticket_manifest: string;
  };
  limit: number;
  offset: number;
  receipt_summary: BillingKeyRemediationReceiptSummary;
  returned: number;
  support_action: string;
  total_matching_action_events: number;
};
type BillingKeyRemediationAuditNextInput = {
  account_user_id: string;
  automation_id: "openrouter";
  links: Record<string, string>;
  minimum_meaningful_items: number;
  next_candidate_slices: Array<{
    entrypoint_href: string;
    title: string;
  }>;
  next_entrypoint_href: string;
  object: "billing.key_risk_remediation_audit_next_input";
  priority: string;
  required_work_items: Array<string>;
  risks: Array<string>;
  structured_handoff: string;
  verification: {
    commands: Array<string>;
    expected_signal: string;
  };
  work_mode: string;
};
type BillingKeyRemediationAutomationNextInput = {
  account_user_id: string;
  automation_id: "openrouter";
  dry_run_request: {
    body: Record<string, unknown>;
    href: string;
    method: "POST";
  };
  links: Record<string, string>;
  minimum_meaningful_items: number;
  next_candidate_slices: Array<{
    entrypoint_href: string;
    title: string;
  }>;
  next_entrypoint_href: string;
  object: "billing.key_risk_remediation_automation_next_input";
  priority: string;
  required_work_items: Array<string>;
  reviewed_apply_request: {
    body: Record<string, unknown>;
    href: string;
    method: "POST";
  };
  risks: Array<string>;
  selected_queue: boolean;
  structured_handoff: string;
  verification: {
    commands: Array<string>;
    expected_signal: string;
  };
  work_mode: "full_30_minute_product_slice";
};
type WorkspaceDashboardRow = Awaited<
  ReturnType<typeof listWorkspaces>
>["data"][number];
type ApiKeyCreateFailureDiagnostic = {
  created_at: string;
  endpoint: "/api/keys";
  error: string;
  method: "POST";
  next_actions: Array<string>;
  object: "dashboard.api_key_create_failure_diagnostic";
  requested_controls: {
    allowed_models_configured: boolean;
    budget_reset_interval: string;
    can_manage_keys: boolean;
    expires_at_configured: boolean;
    include_byok_usage_in_limits: boolean;
    key_name_present: boolean;
    monthly_budget_configured: boolean;
    requests_per_minute_configured: boolean;
    workspace_configured: boolean;
  };
  retry_request: {
    body: Record<string, unknown>;
    endpoint: "/api/keys";
    method: "POST";
  };
  server_diagnostic?: ApiKeyCreateSupportDiagnostic;
  support_owner: "api_keys";
  support_ticket_request: {
    body: {
      action: "record_api_key_create_failure";
      diagnostic: "dashboard.api_key_create_failure_diagnostic";
      evidence_hrefs: Array<string>;
    };
    endpoint: "/api/billing/support-tickets";
    method: "POST";
  };
  workspace_id: string | null;
  workspace_label: string;
};
type ApiKeyCreateSupportDiagnostic = {
  endpoint?: string;
  error?: string;
  method?: string;
  next_actions?: Array<string>;
  object: "api_key_operation_failure_diagnostic";
  operation?: string;
  readiness_endpoint?: string;
  retry_request?: Record<string, unknown>;
  retryable?: boolean;
  status?: number;
  support_owner?: string;
  support_ticket_request?: Record<string, unknown>;
  support_ticket_endpoint?: string;
};
type ApiKeyLimitSummaryPayload = {
  active_keys: number;
  budgeted_keys: number;
  byok_excluded_from_limits: number;
  exhausted_budget_keys: number;
  object: "dashboard_api_key_limit_summary";
  rate_limited_keys: number;
  total_budget_remaining_micro_usd: number | null;
  unknown_cost_requests?: number;
  total_budget_used_micro_usd: number | null;
  total_monthly_budget_micro_usd: number;
  unlimited_active_keys: number;
};
type ApiKeyLimitSupportPayload = {
  evidence_hrefs: Array<string>;
  next_operator_step: string;
  object: "dashboard_api_key_limit_support";
  risk_codes: Array<string>;
  support_ticket_href: string;
};
type ApiKeyProductionReadinessGatePayload = {
  automation_execution_policy: ApiKeyAutomationExecutionPolicy;
  audit_hrefs: Array<string>;
  closeout_status: "ready" | "review_required";
  create_key_allowed_now: boolean;
  evidence_required: Array<string>;
  launch_blocker_codes: Array<string>;
  limit_risk_review_required: boolean;
  models_probe_evidence: {
    object: "dashboard_api_key_production_probe_evidence";
    action_log_id: string | null;
    api_key_id: string | null;
    checked_at: string | null;
    evidence_href: string | null;
    first_chat_completion_satisfied: boolean;
    first_chat_evidence: {
      endpoint: string | null;
      evidence_ready: boolean;
      expected_object: string | null;
      next_operator_step: string;
      object: "dashboard_api_key_production_first_chat_evidence";
      status: "blocked" | "failed" | "missing" | "not_applicable" | "passed";
      usage_evidence_present: boolean;
    };
    first_chat_debit_evidence: {
      billing_ledger_href: string | null;
      credits_balance_after_micro_usd: number | null;
      credits_href: string | null;
      evidence_ready: boolean;
      generation_href: string | null;
      generation_id: string | null;
      next_operator_step: string;
      object: "dashboard_api_key_production_first_chat_debit_evidence";
      usage_cost_micro_usd: number | null;
      usage_cost_present: boolean;
      wallet_balance_header_present: boolean;
    };
    key_last4: string | null;
    model_count: number | null;
    next_operator_step: string;
    source:
      | "api_key_authenticated_smoke"
      | "api_key_models_probe_failure"
      | "none";
    status: "passed" | "pending";
  };
  models_probe_evidence_request: {
    body_template: {
      action: "record_api_key_authenticated_smoke_result";
      evidence_hrefs: Array<string>;
      operator_note: string;
    };
    endpoint: "/api/billing/support-tickets";
    method: "POST";
    next_operator_step: string;
    requires_successful_models_probe: boolean;
    required_objects: Array<string>;
    status: "pending" | "satisfied";
  };
  models_probe_operator_packet: {
    acceptance_checks: Array<string>;
    blocker_code: "models_probe_pending" | null;
    evidence_hrefs: Array<string>;
    next_operator_step: string;
    object: "dashboard_api_key_models_probe_operator_packet";
    status: "pending" | "satisfied";
    support_submit_request: {
      body_template: {
        action: "record_api_key_authenticated_smoke_result";
        evidence_hrefs: Array<string>;
        operator_note: string;
      };
      endpoint: "/api/billing/support-tickets";
      method: "POST";
      required_objects: Array<string>;
    };
    test_request: {
      authorization_header: string;
      endpoint: "/v1/models";
      expected_object: "list";
      method: "GET";
      result_object: "dashboard_api_key_models_probe_receipt";
    };
  };
  models_probe_required_after_create: boolean;
  next_operator_step: string;
  object: "dashboard_api_key_production_readiness_gate";
  preflight_items: Array<{
    code: string;
    evidence_href: string;
    next_operator_step: string;
    object: "dashboard_api_key_production_preflight_item";
    required: boolean;
    status: "blocked" | "passed" | "pending";
  }>;
  preflight_summary: {
    blocked_items: number;
    object: "dashboard_api_key_production_preflight_summary";
    passed_items: number;
    pending_items: number;
    total_items: number;
  };
  production_launch_allowed_now: boolean;
  readiness_review_request: {
    body_template: {
      action: "record_api_key_limit_readiness_review";
      evidence_hrefs: Array<string>;
      key_limit_summary: ApiKeyLimitSummaryPayload;
      key_limit_support: ApiKeyLimitSupportPayload;
      operator_note: string;
    };
    endpoint: "/api/billing/support-tickets";
    method: "POST";
    required_objects: Array<string>;
  };
  risk_codes: Array<string>;
  support_ticket_href: string;
  verification_commands: Array<string>;
};
type ApiKeyReadinessPayload = {
  default_workspace: {
    id: string;
    name: string;
    slug: string;
  };
  key_limit_summary?: ApiKeyLimitSummaryPayload;
  key_limit_support?: ApiKeyLimitSupportPayload;
  object: "dashboard_api_keys_readiness";
  production_readiness_gate?: ApiKeyProductionReadinessGatePayload;
};
type ApiKeyCreateReceipt = {
  api_key_id: string;
  authenticated_smoke: ApiKeyCreateAuthenticatedSmokePlan;
  first_chat_request: {
    curl_command: string;
    endpoint: "/v1/chat/completions";
    expected_object: "chat.completion";
    method: "POST";
    model: string;
    next_actions: Array<string>;
    object: "dashboard_api_key_first_chat_request";
    playground_href: string;
    python_openai_snippet: string;
    request_body: {
      max_tokens: number;
      messages: Array<{
        content: string;
        role: "user" | "system" | "assistant";
      }>;
      model: string;
      temperature: number;
    };
  };
  key_last4: string;
  key_prefix: string;
  key_scope: {
    allowed_model_count: number;
    allowed_models: Array<string>;
    empty_allowed_models_behavior: "all_models_allowed";
    mode: "all_models" | "scoped_models";
    object: "dashboard_api_key_create_scope_receipt";
    recovery_hint: string;
    ui_selector: "[data-dashboard-api-key-create-scope-receipt]";
  };
  browser_probe: {
    authorization_header: string;
    endpoint: string;
    expected_object: string;
    method: "GET";
    result_object: "dashboard_api_key_models_probe_receipt";
  };
  next_actions: Array<string>;
  object: "dashboard_api_key_create_receipt";
  post_create_checklist: {
    object: "dashboard_api_key_post_create_checklist";
    required_before_leaving_page: Array<"copy_secret" | "test_models">;
    steps: Array<{
      endpoint: string | null;
      key:
        | "copy_secret"
        | "test_models"
        | "run_first_chat"
        | "open_playground"
        | "verify_usage";
      label: string;
      status: "required_now" | "recommended_next" | "after_success";
    }>;
    ui_selector: "[data-dashboard-api-key-post-create-checklist]";
  };
  playground_href: string;
  sdk: {
    base_url: string;
    chat_completions_endpoint: string;
    models_endpoint: string;
    openai_client_base_url: string;
  };
  support_handoff: {
    dashboard_href: string;
    models_probe_failure_request?: {
      body_template: {
        action: "record_api_key_models_probe_failure";
        evidence_hrefs: Array<string>;
        operator_note: string;
      };
      endpoint: "/api/billing/support-tickets";
      method: "POST";
      next_operator_step: string;
      probe_receipt_required_object: "dashboard_api_key_models_probe_receipt";
    };
    support_ticket_endpoint: string;
  };
  test_request: {
    endpoint: string;
    method: "GET";
    next_operator_step: string;
  };
  workspace_id: string | null;
};
type ApiKeyCreateAuthenticatedSmokePlan = {
  next_operator_step: string;
  object: "dashboard_api_key_create_authenticated_smoke_plan";
  requires: {
    authenticated_session_cookie: boolean;
    database: string;
    one_time_plaintext_key: string;
  };
  steps: Array<{
    endpoint: string;
    expected_object: string;
    method: "GET" | "POST";
    name: string;
  }>;
};
type ApiKeyScopeUpdateReceipt = {
  allowed_model_count: number;
  allowed_models: Array<string>;
  api_key_id: string;
  dashboard_href: "/dashboard#api-keys";
  empty_allowed_models_behavior: "all_models_allowed";
  key_last4: string | null;
  key_prefix: string | null;
  mode: "all_models" | "scoped_models";
  name: string;
  next_actions: Array<
    | "test_updated_scope"
    | "open_playground"
    | "verify_usage_after_first_success"
  >;
  object: "dashboard_api_key_scope_update_receipt";
  playground_href: string;
  recovery_hrefs: {
    create_scoped_key: "/dashboard#api-key-create";
    edit_key_scope: "/dashboard#api-keys";
    open_playground: string;
  };
  test_request: {
    endpoint: "/v1/chat/completions";
    expected_object: "chat.completion";
    method: "POST";
    model: string;
    request_body_summary: {
      max_tokens: number;
      message_count: number;
      model: string;
    };
  };
  ui_selector: "[data-dashboard-api-key-scope-update-receipt]";
  workspace_id: string | null;
};
type DashboardScopeRepairRequest = {
  model: string;
  object: "dashboard_api_key_scope_repair_prefill";
  retry_playground_href: string;
  source: "playground_model_scope_failure_recovery";
  status: "prefilled" | "no_target_key" | "already_allowed" | "saved";
  target_key_id: string | null;
  target_key_name: string | null;
  ui_selector: "[data-dashboard-api-key-scope-repair]";
};
type DashboardPlaygroundFirstSuccessSupportHandoff = {
  copied_at?: string;
  dashboard_hrefs: {
    api_keys?: string;
    billing_ledger?: string;
    usage_activity?: string;
  };
  evidence: {
    endpoint?: string;
    estimated_cost_usd?: number | null;
    generation_id?: string | null;
    model?: string;
    object?: "playground_first_success_evidence";
    provider?: string | null;
    route_summary?: string | null;
    source?: {
      second_model_handoff?: boolean;
      scope_repair_retry?: boolean;
      scope_repair_status?: "saved" | null;
    };
    status?: "passed";
    upstream_model?: string | null;
    usage?: {
      completion_tokens?: number;
      prompt_tokens?: number;
      total_tokens?: number;
    } | null;
  };
  object: "playground_first_success_support_handoff";
  page_url?: string;
  redaction?: {
    api_key_included?: false;
    prompt_included?: false;
  };
};
type DashboardChatFirstSuccessEvidence = {
  activity_href?: string;
  billing_href?: string;
  copied_from?: "chat";
  created_at?: string;
  dashboard_hrefs?: {
    api_keys?: string;
    billing?: string;
    usage?: string;
  };
  endpoint: "/v1/chat/completions";
  has_usage: boolean;
  model: string;
  object: string;
  playground_href?: string;
  response_id: string;
  room_id: string;
  usage: unknown;
};
type DashboardPlaygroundFirstSuccessNextModelPreflight = {
  copied_at?: string;
  created_api_key?: {
    id: string;
    last4: string;
    name: string;
  };
  current_generation_id: string | null;
  current_model: string | null;
  key_scope: {
    active_key_count: number;
    allowed_key_id: string | null;
    allowed_key_last4: string | null;
    allowed_key_name: string | null;
    recommendation:
      | "active_key_allows_model"
      | "create_scoped_key"
      | "create_api_key";
    status: "allowed" | "needs_scoped_key" | "no_active_key";
  };
  next_actions: {
    create_scoped_key_href: "/dashboard#api-key-create";
    playground_href: string | null;
    try_next_model_selector: "[data-dashboard-playground-first-success-try-next-model]";
  };
  next_model: {
    id: string | null;
    name: string | null;
    path: string | null;
    provider: string | null;
  };
  object: "dashboard_playground_first_success_next_model_preflight";
  redaction: {
    api_key_included: false;
    prompt_included: false;
  };
  smoke_estimate: {
    completion_tokens: 128;
    cost_micro_usd: number | null;
    prompt_tokens: 32;
    wallet_balance_micro_usd: number;
    wallet_covers: boolean;
  };
  status: "single_model" | "needs_credits" | "needs_scoped_key" | "ready";
};
type ApiKeyModelsProbeReceipt = {
  checked_at: string;
  endpoint: string;
  model_count: number | null;
  object: "dashboard_api_key_models_probe_receipt";
  ok: boolean;
  response_object: string | null;
  status: number;
  status_text: string;
  support_handoff: {
    api_key_id: string;
    key_last4: string;
    receipt_href: string;
  } | null;
};
type ApiKeyFirstChatReceipt = {
  checked_at: string;
  billing_ledger_href: string;
  credits_balance_after_micro_usd: number | null;
  credits_snapshot_href: string;
  debit_evidence: {
    cost_micro_usd: number | null;
    credits_balance_after_micro_usd: number | null;
    generation_id: string | null;
    object: "dashboard_api_key_first_chat_debit_evidence";
    usage_cost_present: boolean;
    wallet_balance_header_present: boolean;
  };
  endpoint: string;
  expected_object: "chat.completion";
  generation_id: string | null;
  model: string;
  object: "dashboard_api_key_first_chat_receipt";
  ok: boolean;
  response_object: string | null;
  status: number;
  status_text: string;
  usage_cost_micro_usd: number | null;
  usage_present: boolean;
  usage_snapshot_href: string;
};
type ApiKeyAuthenticatedSmokeResult = {
  api_key_id: string;
  checked_at: string;
  evidence_hrefs: Array<string>;
  key_last4: string;
  object: "dashboard_api_key_create_authenticated_smoke_result";
  source_plan_object: "dashboard_api_key_create_authenticated_smoke_plan";
  status: "blocked" | "failed" | "passed";
  steps: Array<{
    endpoint: string;
    expected_object: string;
    method: "GET" | "POST";
    model_count?: number | null;
    name: string;
    response_object?: string | null;
    status: "blocked" | "failed" | "passed";
    status_text: string;
  }>;
  support_handoff: {
    endpoint: "/api/billing/support-tickets";
    method: "POST";
    support_action: "api_key_authenticated_smoke";
  };
};
type KeyLifecycleFilter = "all" | ApiKeyLifecycleKind;

function readWorkspaceAssignableRole(value: string): WorkspaceAssignableRole {
  if (value === "admin" || value === "member") {
    return value;
  }

  // Unknown client values must resolve to the least-privileged assignable role.
  return "viewer";
}

type ProviderCredential = Omit<
  Awaited<ReturnType<typeof listProviderCredentials>>[number],
  "disabledAt"
> & {
  disabledAt: string | null;
};
type PresetDashboardRow = Awaited<ReturnType<typeof listPresets>>[number];
type SerializableJson =
  | Array<SerializableJson>
  | boolean
  | null
  | number
  | string
  | { [key: string]: SerializableJson };
type PresetStatusFilter = "all" | "active" | "disabled" | "archived";
type PresetListResponse = {
  data: Array<PresetDashboardRow>;
  has_more: boolean;
  limit: number;
  object: "list";
  offset: number;
  total: number;
};

const PRESET_PAGE_SIZE = 10;
const dashboardProviderRuntimeEnv: Record<
  UpstreamProviderId,
  {
    baseUrlEnv: string;
    defaultBaseUrl: string;
    keyEnv: string;
    modelsPath: string;
  }
> = {
  anthropic: {
    baseUrlEnv: "ANTHROPIC_BASE_URL",
    defaultBaseUrl: "https://api.anthropic.com/v1",
    keyEnv: "ANTHROPIC_API_KEY",
    modelsPath: "/models",
  },
  baidu: {
    baseUrlEnv: "QIANFAN_BASE_URL",
    defaultBaseUrl: "https://qianfan.baidubce.com/v2",
    keyEnv: "QIANFAN_API_KEY",
    modelsPath: "/models",
  },
  "bytedance-seed": {
    baseUrlEnv: "ARK_BASE_URL",
    defaultBaseUrl: "https://ark.cn-beijing.volces.com/api/v3",
    keyEnv: "ARK_API_KEY",
    modelsPath: "/models",
  },
  deepseek: {
    baseUrlEnv: "DEEPSEEK_BASE_URL",
    defaultBaseUrl: "https://api.deepseek.com",
    keyEnv: "DEEPSEEK_API_KEY",
    modelsPath: "/models",
  },
  gemini: {
    baseUrlEnv: "GEMINI_BASE_URL",
    defaultBaseUrl: "https://generativelanguage.googleapis.com/v1beta",
    keyEnv: "GEMINI_API_KEY",
    modelsPath: "/models",
  },
  groq: {
    baseUrlEnv: "GROQ_BASE_URL",
    defaultBaseUrl: "https://api.groq.com/openai/v1",
    keyEnv: "GROQ_API_KEY",
    modelsPath: "/models",
  },
  mistral: {
    baseUrlEnv: "MISTRAL_BASE_URL",
    defaultBaseUrl: "https://api.mistral.ai/v1",
    keyEnv: "MISTRAL_API_KEY",
    modelsPath: "/models",
  },
  moonshotai: {
    baseUrlEnv: "MOONSHOT_BASE_URL",
    defaultBaseUrl: "https://api.moonshot.ai/v1",
    keyEnv: "MOONSHOT_API_KEY",
    modelsPath: "/models",
  },
  openai: {
    baseUrlEnv: "OPENAI_BASE_URL",
    defaultBaseUrl: "https://api.openai.com/v1",
    keyEnv: "OPENAI_API_KEY",
    modelsPath: "/models",
  },
  openrouter: {
    baseUrlEnv: "OPENROUTER_BASE_URL",
    defaultBaseUrl: "https://openrouter.ai/api/v1",
    keyEnv: "User BYOK credential",
    modelsPath: "/models/user",
  },
  qwen: {
    baseUrlEnv: "DASHSCOPE_BASE_URL",
    defaultBaseUrl: "https://dashscope.aliyuncs.com/compatible-mode/v1",
    keyEnv: "DASHSCOPE_API_KEY",
    modelsPath: "/models",
  },
  tencent: {
    baseUrlEnv: "HUNYUAN_BASE_URL",
    defaultBaseUrl: "https://tokenhub-intl.tencentmaas.com/v1",
    keyEnv: "HUNYUAN_API_KEY",
    modelsPath: "/models",
  },
  together: {
    baseUrlEnv: "TOGETHER_BASE_URL",
    defaultBaseUrl: "https://api.together.xyz/v1",
    keyEnv: "TOGETHER_API_KEY",
    modelsPath: "/models",
  },
  xai: {
    baseUrlEnv: "XAI_BASE_URL",
    defaultBaseUrl: "https://api.x.ai/v1",
    keyEnv: "XAI_API_KEY",
    modelsPath: "/models",
  },
  "z-ai": {
    baseUrlEnv: "ZAI_BASE_URL",
    defaultBaseUrl: "https://api.z.ai/api/paas/v4",
    keyEnv: "ZAI_API_KEY",
    modelsPath: "/models",
  },
};

function buildDashboardProviderRuntimeSettings(input: {
  credentials: Array<ProviderCredential>;
  health: Awaited<ReturnType<typeof listProviderHealth>>;
  models: Array<GatewayModel>;
}) {
  return (Object.keys(dashboardProviderRuntimeEnv) as Array<UpstreamProviderId>)
    .map((provider) => {
      const env = dashboardProviderRuntimeEnv[provider];
      const providerModels = input.models.filter(
        (model) => model.provider === provider,
      );
      const credentials = input.credentials.filter(
        (credential) => credential.provider === provider,
      );
      const activeCredentials = credentials.filter(
        (credential) => !credential.disabledAt,
      );
      const health = input.health.find((item) => item.provider === provider);
      const sampleModel = providerModels[0]?.id ?? `${provider}/default`;

      return {
        activeCredentialCount: activeCredentials.length,
        avgLatencyMs: health?.avgLatencyMs ?? null,
        baseUrlEnv: env.baseUrlEnv,
        credentialCount: credentials.length,
        defaultBaseUrlOrigin: providerRuntimeOrigin(env.defaultBaseUrl),
        errorRate: health?.errorRate ?? 0,
        errors: health?.errors ?? 0,
        keyEnv: env.keyEnv,
        modelCount: providerModels.length,
        modelsPath: env.modelsPath,
        preflightHref: `/api/providers/preflight?provider=${encodeURIComponent(
          provider,
        )}&model=${encodeURIComponent(sampleModel)}`,
        provider,
        requests: health?.requests ?? 0,
        sampleModel,
        status: health?.status ?? "verify",
      };
    })
    .sort((left, right) => right.modelCount - left.modelCount);
}

function providerRuntimeOrigin(value: string) {
  try {
    return new URL(value).origin;
  } catch {
    return value;
  }
}

function dashboardBillingOperations(t: (key: string) => string) {
  // These are account-scoped authenticated links. They intentionally mirror
  // the support launchpad so a signed-in operator can investigate wallet,
  // receipt, risk, and export state without rebuilding URLs by hand.
  return [
    {
      body: t("dashboard.billingOpsConsoleBody"),
      href: "/billing",
      label: t("dashboard.billingOpsConsoleLabel"),
      title: t("dashboard.billingOpsConsole"),
    },
    {
      body: t("dashboard.billingOpsInvestigationBody"),
      href: "/api/billing/investigation",
      label: t("dashboard.billingOpsInvestigationLabel"),
      title: t("dashboard.billingOpsInvestigation"),
    },
    {
      body: t("dashboard.billingOpsFollowUpBody"),
      href: "/api/billing/investigation?severity=all&escalation=follow_up&limit=10",
      label: t("dashboard.billingOpsFollowUpLabel"),
      title: t("dashboard.billingOpsFollowUp"),
    },
    {
      body: t("dashboard.billingOpsInvestigationReportBody"),
      href: "/api/billing/investigation?severity=all&escalation=follow_up&limit=10&format=markdown",
      label: t("dashboard.billingOpsInvestigationReportLabel"),
      title: t("dashboard.billingOpsInvestigationReport"),
    },
    {
      body: t("dashboard.billingOpsLedgerBody"),
      href: "/api/billing/ledger?type=all&limit=50&offset=0",
      label: t("dashboard.billingOpsLedgerLabel"),
      title: t("dashboard.billingOpsLedger"),
    },
    {
      body: t("dashboard.billingOpsLedgerCsvBody"),
      href: "/api/billing/ledger?type=all&limit=50&offset=0&format=csv",
      label: t("dashboard.billingOpsLedgerCsvLabel"),
      title: t("dashboard.billingOpsLedgerCsv"),
    },
    {
      body: t("dashboard.billingOpsLedgerReportBody"),
      href: "/api/billing/investigation?escalation=all&limit=50&severity=all&support_action=all&receipt_evidence_status=all&receipt_support_action=all&format=markdown",
      label: t("dashboard.billingOpsLedgerReportLabel"),
      title: t("dashboard.billingOpsLedgerReport"),
    },
    {
      body: t("dashboard.billingOpsReceiptsBody"),
      href: "/api/billing/receipts?limit=50&offset=0",
      label: t("dashboard.billingOpsReceiptsLabel"),
      title: t("dashboard.billingOpsReceipts"),
    },
    {
      body: t("dashboard.billingOpsReceiptsCsvBody"),
      href: "/api/billing/receipts?limit=50&offset=0&format=csv",
      label: t("dashboard.billingOpsReceiptsCsvLabel"),
      title: t("dashboard.billingOpsReceiptsCsv"),
    },
    {
      body: t("dashboard.billingOpsReceiptsReportBody"),
      href: "/api/billing/investigation?escalation=all&limit=50&severity=all&support_action=all&receipt_evidence_status=all&receipt_support_action=all&format=markdown",
      label: t("dashboard.billingOpsReceiptsReportLabel"),
      title: t("dashboard.billingOpsReceiptsReport"),
    },
    {
      body: t("dashboard.billingOpsGuardrailsBody"),
      href: "/api/billing/guardrails",
      label: t("dashboard.billingOpsGuardrailsLabel"),
      title: t("dashboard.billingOpsGuardrails"),
    },
    {
      body: t("dashboard.billingOpsAlertsBody"),
      href: "/api/billing/alerts?severity=warning&follow_up=true&limit=50&offset=0",
      label: t("dashboard.billingOpsAlertsLabel"),
      title: t("dashboard.billingOpsAlerts"),
    },
    {
      body: t("dashboard.billingOpsAlertsCsvBody"),
      href: "/api/billing/alerts?severity=warning&follow_up=true&limit=50&offset=0&format=csv",
      label: t("dashboard.billingOpsAlertsCsvLabel"),
      title: t("dashboard.billingOpsAlertsCsv"),
    },
    {
      body: t("dashboard.billingOpsAlertsReportBody"),
      href: "/api/billing/investigation?escalation=follow_up&limit=50&severity=warning&support_action=all&receipt_evidence_status=all&receipt_support_action=all&format=markdown",
      label: t("dashboard.billingOpsAlertsReportLabel"),
      title: t("dashboard.billingOpsAlertsReport"),
    },
    {
      body: t("dashboard.billingOpsExportBody"),
      href: "/api/billing/export?format=json&type=all",
      label: t("dashboard.billingOpsExportLabel"),
      title: t("dashboard.billingOpsExport"),
    },
    {
      body: t("dashboard.billingOpsExportCsvBody"),
      href: "/api/billing/export?format=csv&type=all",
      label: t("dashboard.billingOpsExportCsvLabel"),
      title: t("dashboard.billingOpsExportCsv"),
    },
  ] as const;
}

export const Route = createFileRoute("/dashboard")({
  // Keep beforeLoad to the auth guard ONLY. It blocks navigation until it
  // resolves and gets no pending UI, so putting data fetches here made every
  // click to /dashboard hang on the previous page while ~17 requests ran.
  beforeLoad: async () => {
    const session = await getCurrentSession();

    if (!session) {
      throw redirect({ to: "/login" });
    }

    return { session };
  },
  // Data fetching lives in the loader: it is cached (defaultPreloadStaleTime),
  // gets proper pending handling, and — critically — the calls run in PARALLEL
  // via Promise.all instead of 17 sequential awaits, so the dashboard opens in
  // one round-trip instead of seventeen.
  loader: async ({ context, location }) => {
    const loaderSearch = location.search as Record<string, unknown>;
    const loaderEvidenceGeneration = readDashboardSearchParam(
      loaderSearch.generation,
    );
    const [
      apiKeys,
      rawApiKeyAuditEvents,
      rawProviderCredentials,
      presets,
      creditWallet,
      creditLedger,
      billingInvestigation,
      usage,
      quota,
      apiKeyUsage,
      modelUsage,
      providerHealth,
      usageEvents,
      billing,
      workspaces,
      workspaceInvites,
      workspaceMembers,
      personalOnboardingReadiness,
      dashboardFocusedUsageMetadata,
      dashboardFocusedLedgerPage,
    ] = await Promise.all([
      listApiKeys(),
      listApiKeyAuditEvents(),
      listProviderCredentials(),
      listPresets(),
      getCreditWallet(),
      listCreditLedger(),
      getBillingInvestigation(),
      getUsageSummary(),
      getUsageQuota(),
      listApiKeyUsage(),
      listModelUsage(),
      listProviderHealth(),
      listUsageEvents(),
      getBillingStatus(),
      listWorkspaces(),
      listWorkspaceInvites(),
      listWorkspaceMembers(),
      getPersonalOnboardingReadiness(),
      loaderEvidenceGeneration
        ? getGenerationMetadata({
            data: {
              generationId: loaderEvidenceGeneration,
            },
          })
        : Promise.resolve(null),
      loaderEvidenceGeneration
        ? listCreditLedgerPage({
            data: {
              generation: loaderEvidenceGeneration,
              limit: 1,
              offset: 0,
              type: "debit",
            },
          })
        : Promise.resolve(null),
    ]);

    const apiKeyAuditEvents = rawApiKeyAuditEvents.map((event) => ({
      ...event,
      metadata: toSerializableJson(event.metadata),
    }));
    const providerCredentials = rawProviderCredentials.map((credential) => ({
      ...credential,
      disabledAt: normalizeNullableDateTime(credential.disabledAt),
    }));

    return {
      apiKeyUsage,
      apiKeyAuditEvents,
      apiKeys,
      billing,
      billingInvestigation,
      creditLedger,
      creditWallet,
      quota,
      modelUsage,
      providerHealth,
      providerCredentials,
      dashboardFocusedLedgerPage,
      dashboardFocusedUsageMetadata,
      personalOnboardingReadiness,
      presets,
      session: context.session,
      usage,
      usageEvents,
      workspaceInvites,
      workspaceMembers,
      workspaces,
    };
  },
  component: DashboardPage,
});

function DashboardPage() {
  const { t, locale } = useI18n();
  const router = useRouter();
  const {
    apiKeyUsage,
    apiKeyAuditEvents,
    apiKeys,
    billing,
    billingInvestigation,
    creditLedger,
    creditWallet,
    dashboardFocusedLedgerPage,
    quota,
    modelUsage,
    providerHealth,
    providerCredentials,
    personalOnboardingReadiness,
    dashboardFocusedUsageMetadata,
    presets,
    session,
    usage,
    usageEvents,
    workspaceInvites,
    workspaceMembers,
    workspaces,
  } = Route.useLoaderData();
  const [keys, setKeys] = useState(apiKeys);
  const [currentPersonalOnboardingReadiness, setPersonalOnboardingReadiness] =
    useState(personalOnboardingReadiness);
  const [
    personalOnboardingReadinessRefreshStatus,
    setPersonalOnboardingReadinessRefreshStatus,
  ] = useState<"pending" | "ready" | "failed">("ready");
  useEffect(() => {
    setPersonalOnboardingReadiness(personalOnboardingReadiness);
    setPersonalOnboardingReadinessRefreshStatus("ready");
  }, [personalOnboardingReadiness]);
  const [activeSection, setActiveSectionState] = useState(() => {
    const hash = router.state.location.hash.replace(/^#/, "");
    return hash === "workspace-overview" || !hash ? "workspace-activity" : hash;
  });
  function setActiveSection(section: string, workspaceId = activeWorkspaceId) {
    const next = resolveDashboardSection(activeSection, section);
    setActiveSectionState(next);
    void router.navigate({
      to: "/dashboard",
      hash: next,
      hashScrollIntoView: false,
      resetScroll: true,
      search: (previous) => ({
        ...previous,
        workspace_id: isWorkspaceSection(next) ? workspaceId : undefined,
      }),
    });
  }
  // Open a section from a URL hash (e.g. /dashboard#profile) so the avatar
  // dropdown and other deep-links can jump straight to an account section.
  // Reads the router hash (not window.hashchange) so same-page TanStack Link
  // navigations — which use pushState and don't fire hashchange — still switch.
  const routerHash = useLocation({ select: (loc) => loc.hash });
  const routerSearch = useLocation({
    select: (loc) => loc.search as Record<string, unknown>,
  });
  const dashboardEvidenceGeneration = readDashboardSearchParam(
    routerSearch.generation,
  );
  const dashboardEvidenceResponse = readDashboardSearchParam(
    routerSearch.response,
  );
  const dashboardEvidenceSource = readDashboardReceiptSourceParam(
    routerSearch.receipt_source,
  );
  const dashboardEvidenceFocus = dashboardEvidenceGeneration
    ? { id: dashboardEvidenceGeneration, kind: "generation" }
    : dashboardEvidenceResponse
      ? { id: dashboardEvidenceResponse, kind: "response" }
      : null;
  const dashboardFocusedUsageEvent =
    dashboardEvidenceFocus?.kind === "generation"
      ? (usageEvents.find(
          (event) => event.generationId === dashboardEvidenceFocus.id,
        ) ?? null)
      : null;
  const dashboardFocusedLedgerExactMatch = findLedgerEntryForGeneration(
    creditLedger,
    dashboardFocusedUsageEvent?.generationId,
  );
  const dashboardFocusedLedgerEntry = dashboardFocusedLedgerExactMatch;
  const dashboardFocusedLedgerRemoteExactMatch =
    dashboardFocusedLedgerExactMatch
      ? null
      : (dashboardFocusedLedgerPage?.data[0] ?? null);
  const dashboardFocusedLedgerMatchKind = dashboardFocusedLedgerExactMatch
    ? "exact"
    : dashboardFocusedLedgerRemoteExactMatch
      ? "remote_exact"
      : "not_found";
  const dashboardFocusedUsageMetadataHref =
    dashboardEvidenceFocus?.kind === "generation"
      ? buildDashboardGenerationEvidenceHref(dashboardEvidenceFocus.id)
      : null;
  const dashboardFocusedUsageMetadataData =
    dashboardFocusedUsageMetadata?.data ?? null;
  const dashboardFocusedUsageMatchKind = resolveGenerationUsageMatchKind({
    hasGenerationFocus: dashboardEvidenceFocus?.kind === "generation",
    hasLocalUsageEvent: Boolean(dashboardFocusedUsageEvent),
    hasMetadata: Boolean(dashboardFocusedUsageMetadataData),
  });
  const dashboardFirstRequestReceipt = dashboardEvidenceFocus
    ? {
        object: "dashboard_first_request_receipt" as const,
        evidence_id: dashboardEvidenceFocus.id,
        evidence_kind: dashboardEvidenceFocus.kind,
        api_key_id: dashboardFocusedUsageMetadataData?.api_key_id ?? null,
        api_key_name: dashboardFocusedUsageMetadataData?.api_key_name ?? null,
        dashboard_api_keys_href: buildDashboardFirstSuccessEvidenceHref(
          "api-keys",
          dashboardEvidenceFocus.kind,
          dashboardEvidenceFocus.id,
          dashboardEvidenceSource,
        ),
        dashboard_billing_href: buildDashboardFirstSuccessEvidenceHref(
          "billing",
          dashboardEvidenceFocus.kind,
          dashboardEvidenceFocus.id,
          dashboardEvidenceSource,
        ),
        dashboard_usage_href: buildDashboardFirstSuccessEvidenceHref(
          "usage",
          dashboardEvidenceFocus.kind,
          dashboardEvidenceFocus.id,
          dashboardEvidenceSource,
        ),
        billing_ledger_href: dashboardFocusedLedgerPage?.links.self ?? null,
        billing_match: dashboardFocusedLedgerMatchKind,
        receipt_source: dashboardEvidenceSource,
        support_next_action: "review_usage_billing_and_api_key_attribution",
        usage_match: dashboardFocusedUsageMatchKind,
        usage_metadata_href: dashboardFocusedUsageMetadataHref,
        workspace_id: dashboardFocusedUsageMetadataData?.workspace_id ?? null,
        workspace_name:
          dashboardFocusedUsageMetadataData?.workspace_name ?? null,
      }
    : null;
  useEffect(() => {
    const target = (routerHash ?? "").replace(/^#/, "");
    const hashSectionMap: Record<string, string> = {
      "workspace-overview": "workspace-activity",
      "workspace-activity": "workspace-activity",
      "workspace-logs": "workspace-logs",
      "router-sim": "router-sim",
      "routing-simulator": "routing-simulator",
      files: "files",
      classifiers: "classifiers",
      "api-keys": "api-keys",
      apps: "apps",
      billing: "credits",
      byok: "byok",
      credits: "credits",
      guardrails: "guardrails",
      logs: "logs",
      members: "members",
      "mgmt-keys": "mgmt-keys",
      observability: "observability",
      plugins: "plugins",
      presets: "presets",
      preferences: "preferences",
      notifications: "notifications",
      privacy: "privacy",
      profile: "profile",
      settings: "settings",
      usage: "usage",
      workspaces: "workspaces",
    };
    const section = hashSectionMap[target];
    if (section) setActiveSectionState(section);
  }, [routerHash]);
  const [workspaceRows, setWorkspaceRows] = useState(workspaces.data);
  const [workspaceInviteRows, setWorkspaceInviteRows] = useState(
    workspaceInvites.data,
  );
  const [workspaceMemberRows, setWorkspaceMemberRows] = useState(
    workspaceMembers.data,
  );
  // Workspace switcher
  const [showWorkspaceSwitcher, setShowWorkspaceSwitcher] = useState(false);
  const workspaceSwitcherRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!showWorkspaceSwitcher) return;
    const dismiss = (event: PointerEvent) => {
      if (event.target instanceof Node && !workspaceSwitcherRef.current?.contains(event.target)) setShowWorkspaceSwitcher(false);
    };
    document.addEventListener("pointerdown", dismiss);
    return () => document.removeEventListener("pointerdown", dismiss);
  }, [showWorkspaceSwitcher]);
  const [activeWorkspaceId, setActiveWorkspaceId] = useState(
    () =>
      workspaces.data.find(
        (workspace) => workspace.id === routerSearch.workspace_id,
      )?.id ??
      workspaces.data[0]?.id ??
      "default",
  );
  useEffect(() => {
    const selected = workspaceRows.find(
      (workspace) => workspace.id === routerSearch.workspace_id,
    );
    if (selected) setActiveWorkspaceId(selected.id);
  }, [routerSearch.workspace_id, workspaceRows]);
  const activeWorkspace =
    workspaceRows.find((w) => w.id === activeWorkspaceId) ?? workspaceRows[0];
  const [wsSettingsName, setWsSettingsName] = useState(
    activeWorkspace?.name ?? "",
  );
  const [wsSettingsSaving, setWsSettingsSaving] = useState(false);
  const [wsSettingsSaved, setWsSettingsSaved] = useState(false);
  const [wsSettingsError, setWsSettingsError] = useState("");
  // Keep the settings name field in sync when the active workspace changes.
  useEffect(() => {
    setWsSettingsName(activeWorkspace?.name ?? "");
    setWsSettingsSaved(false);
  }, [activeWorkspaceId]);
  const defaultWorkspaceId = workspaces.data[0]?.id ?? "default";
  const activeWorkspaceMembers =
    workspaceMemberRows.find((row) => row.workspace_id === activeWorkspaceId)
      ?.members ?? [];
  const activeWorkspaceInvites =
    workspaceInviteRows.find((row) => row.workspace_id === activeWorkspaceId)
      ?.invites ?? [];
  const activeWorkspaceMemberCount = activeWorkspaceMembers.length;
  const [memberInviteEmail, setMemberInviteEmail] = useState("");
  const [memberInviteRole, setMemberInviteRole] =
    useState<WorkspaceAssignableRole>("member");
  const [memberActionBusy, setMemberActionBusy] = useState<string | null>(null);
  const [memberActionStatus, setMemberActionStatus] = useState<string | null>(
    null,
  );
  // Keys belonging to the active workspace — derived from `keys` (local state) so new keys appear immediately
  const workspaceApiKeys = keys.filter(
    (key) =>
      !key.canManageKeys &&
      (key.workspaceId === activeWorkspaceId ||
        (!key.workspaceId && activeWorkspaceId === defaultWorkspaceId)),
  );
  // Create workspace modal
  const [showCreateWorkspaceModal, setShowCreateWorkspaceModal] =
    useState(false);
  const [createWsName, setCreateWsName] = useState("");
  const [createWsSlug, setCreateWsSlug] = useState("");
  const [createWsDesc, setCreateWsDesc] = useState("");
  const workspaceOptions = workspaceRows;
  // ── Guardrails (wired to /api/guardrails — session-authed) ──
  type GuardrailRowData = {
    id: string;
    name: string;
    description: string | null;
    allowed_models: Array<string> | null;
    allowed_providers: Array<string> | null;
    ignored_models: Array<string> | null;
    ignored_providers: Array<string> | null;
    content_filters: Array<unknown> | null;
    content_filter_builtins: Array<unknown> | null;
    limit_usd: number | null;
    reset_interval: string | null;
    workspace_id: string;
  };
  const [guardrailRows, setGuardrailRows] = useState<Array<GuardrailRowData>>(
    [],
  );
  const [guardrailsLoading, setGuardrailsLoading] = useState(false);
  const [guardrailsError, setGuardrailsError] = useState<string | null>(null);
  const [guardrailsLoaded, setGuardrailsLoaded] = useState(false);
  const [newGuardrailName, setNewGuardrailName] = useState("");
  const [showNewGuardrail, setShowNewGuardrail] = useState(false);
  const [guardrailSearch, setGuardrailSearch] = useState("");
  const [creatingGuardrail, setCreatingGuardrail] = useState(false);
  // Per-guardrail assigned API-key hashes (lazy-loaded when a row expands).
  const [guardrailKeyMap, setGuardrailKeyMap] = useState<
    Record<string, Array<string>>
  >({});
  const [guardrailKeyBusy, setGuardrailKeyBusy] = useState<string | null>(null);
  // Per-guardrail assigned member user ids. Eligible subjects come from the
  // active workspace instead of the broader organization directory.
  const [guardrailMemberMap, setGuardrailMemberMap] = useState<
    Record<string, Array<string>>
  >({});
  const [guardrailMemberBusy, setGuardrailMemberBusy] = useState<string | null>(
    null,
  );
  // Per-guardrail monthly spend-limit editor (PATCH /api/guardrails/$id).
  const [guardrailPolicyDrafts, setGuardrailPolicyDrafts] = useState<
    Record<string, GuardrailPolicyDraft>
  >({});
  const [guardrailLimitBusy, setGuardrailLimitBusy] = useState<string | null>(
    null,
  );
  const [guardrailActionErrors, setGuardrailActionErrors] = useState<
    Record<string, string>
  >({});
  async function saveGuardrailLimit(guardrailId: string) {
    const draft = guardrailPolicyDrafts[guardrailId];
    if (!draft) return;
    const payload = buildGuardrailPolicyPayload(draft);
    if (!payload.ok) {
      setGuardrailActionErrors((previous) => ({
        ...previous,
        [guardrailId]: t("workspaceUi.guardrailInvalidLimit"),
      }));
      return;
    }
    setGuardrailLimitBusy(guardrailId);
    setGuardrailActionErrors((previous) => ({
      ...previous,
      [guardrailId]: "",
    }));
    try {
      const response = await fetch(`/api/guardrails/${guardrailId}`, {
        body: JSON.stringify(payload.value),
        credentials: "include",
        headers: { "content-type": "application/json" },
        method: "PATCH",
      });
      if (!response.ok) {
        const json = await response.json().catch(() => null);
        setGuardrailActionErrors((previous) => ({
          ...previous,
          [guardrailId]:
            typeof json?.error === "string"
              ? json.error
              : t("workspaceUi.guardrailSaveFailed"),
        }));
        return;
      }
      const json = await response.json();
      const updated = json?.data;
      if (updated) {
        setGuardrailRows((prev) =>
          prev.map((row) =>
            row.id === guardrailId ? { ...row, ...updated } : row,
          ),
        );
      }
    } catch {
      setGuardrailActionErrors((previous) => ({
        ...previous,
        [guardrailId]: t("workspaceUi.guardrailSaveFailed"),
      }));
    } finally {
      setGuardrailLimitBusy(null);
    }
  }
  async function loadGuardrailMembers(guardrailId: string) {
    setGuardrailMemberBusy(guardrailId);
    try {
      const response = await fetch(
        `/api/guardrails/${guardrailId}/assignments/members`,
        { credentials: "include" },
      );
      if (!response.ok) return;
      const json = await response.json();
      const ids = Array.isArray(json?.data)
        ? json.data.map((row: { user_id: string }) => row.user_id)
        : [];
      setGuardrailMemberMap((prev) => ({ ...prev, [guardrailId]: ids }));
    } finally {
      setGuardrailMemberBusy(null);
    }
  }
  async function toggleGuardrailMember(
    guardrailId: string,
    memberUserId: string,
    assign: boolean,
  ) {
    setGuardrailMemberBusy(guardrailId);
    setGuardrailActionErrors((previous) => ({
      ...previous,
      [guardrailId]: "",
    }));
    try {
      const response = await fetch(
        `/api/guardrails/${guardrailId}/assignments/members`,
        {
          body: JSON.stringify({ member_user_ids: [memberUserId] }),
          credentials: "include",
          headers: { "content-type": "application/json" },
          method: assign ? "POST" : "DELETE",
        },
      );
      if (!response.ok) {
        setGuardrailActionErrors((previous) => ({
          ...previous,
          [guardrailId]: t("workspaceUi.guardrailAssignmentFailed"),
        }));
        return;
      }
      setGuardrailMemberMap((prev) => {
        const current = new Set(prev[guardrailId] ?? []);
        if (assign) current.add(memberUserId);
        else current.delete(memberUserId);
        return { ...prev, [guardrailId]: [...current] };
      });
    } catch {
      setGuardrailActionErrors((previous) => ({
        ...previous,
        [guardrailId]: t("workspaceUi.guardrailAssignmentFailed"),
      }));
    } finally {
      setGuardrailMemberBusy(null);
    }
  }
  async function loadGuardrailKeys(guardrailId: string) {
    setGuardrailKeyBusy(guardrailId);
    try {
      const response = await fetch(
        `/api/guardrails/${guardrailId}/assignments/keys`,
        { credentials: "include" },
      );
      if (!response.ok) return;
      const json = await response.json();
      const hashes = Array.isArray(json?.data)
        ? json.data.map((row: { key_hash: string }) => row.key_hash)
        : [];
      setGuardrailKeyMap((prev) => ({ ...prev, [guardrailId]: hashes }));
    } finally {
      setGuardrailKeyBusy(null);
    }
  }
  async function toggleGuardrailKey(
    guardrailId: string,
    keyHash: string,
    assign: boolean,
  ) {
    setGuardrailKeyBusy(guardrailId);
    setGuardrailActionErrors((previous) => ({
      ...previous,
      [guardrailId]: "",
    }));
    try {
      const response = await fetch(
        `/api/guardrails/${guardrailId}/assignments/keys`,
        {
          body: JSON.stringify({ key_hashes: [keyHash] }),
          credentials: "include",
          headers: { "content-type": "application/json" },
          method: assign ? "POST" : "DELETE",
        },
      );
      if (!response.ok) {
        setGuardrailActionErrors((previous) => ({
          ...previous,
          [guardrailId]: t("workspaceUi.guardrailAssignmentFailed"),
        }));
        return;
      }
      setGuardrailKeyMap((prev) => {
        const current = new Set(prev[guardrailId] ?? []);
        if (assign) current.add(keyHash);
        else current.delete(keyHash);
        return { ...prev, [guardrailId]: [...current] };
      });
    } catch {
      setGuardrailActionErrors((previous) => ({
        ...previous,
        [guardrailId]: t("workspaceUi.guardrailAssignmentFailed"),
      }));
    } finally {
      setGuardrailKeyBusy(null);
    }
  }
  useEffect(() => {
    if (!["guardrails", "api-keys"].includes(activeSection) || guardrailsLoaded)
      return;
    let cancelled = false;
    setGuardrailsLoading(true);
    setGuardrailsError(null);
    fetch(
      `/api/guardrails?workspace_id=${encodeURIComponent(activeWorkspaceId)}`,
      {
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
      },
    )
      .then(async (res) => {
        const json = await res.json();
        if (cancelled) return;
        if (!res.ok) {
          setGuardrailsError(
            typeof json?.error === "string"
              ? json.error
              : "Failed to load guardrails",
          );
          return;
        }
        const rows: GuardrailRowData[] = Array.isArray(json?.data)
          ? json.data
          : [];
        setGuardrailRows(rows);
        setGuardrailsLoaded(true);
        for (const row of rows) void loadGuardrailKeys(row.id);
      })
      .catch(() => {
        if (!cancelled) setGuardrailsError("Network error loading guardrails");
      })
      .finally(() => {
        if (!cancelled) setGuardrailsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [activeSection, guardrailsLoaded, activeWorkspaceId]);
  // Refetch when switching workspaces while already on the guardrails view.
  useEffect(() => {
    setGuardrailsLoaded(false);
    setGuardrailRows([]);
    setGuardrailKeyMap({});
    setGuardrailMemberMap({});
    setGuardrailPolicyDrafts({});
    setGuardrailActionErrors({});
    setSelectedKeyIds(new Set());
  }, [activeWorkspaceId]);
  const handleCreateGuardrail = async () => {
    const name = newGuardrailName.trim();
    if (!name || creatingGuardrail) return;
    setCreatingGuardrail(true);
    setGuardrailsError(null);
    try {
      const res = await fetch("/api/guardrails", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ name, workspace_id: activeWorkspaceId }),
      });
      const json = await res.json();
      if (!res.ok) {
        setGuardrailsError(
          typeof json?.error === "string"
            ? json.error
            : "Failed to create guardrail",
        );
        return;
      }
      const created = json?.data as GuardrailRowData | undefined;
      if (created) setGuardrailRows((prev) => [...prev, created]);
      setNewGuardrailName("");
      setShowNewGuardrail(false);
    } catch (e) {
      setGuardrailsError("Network error creating guardrail");
    } finally {
      setCreatingGuardrail(false);
    }
  };
  const handleDeleteGuardrail = async (id: string) => {
    const prev = guardrailRows;
    setGuardrailRows((rows) => rows.filter((r) => r.id !== id));
    try {
      const res = await fetch(`/api/guardrails/${encodeURIComponent(id)}`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
      });
      if (!res.ok) {
        setGuardrailRows(prev);
        const json = await res.json().catch(() => null);
        setGuardrailsError(
          typeof json?.error === "string"
            ? json.error
            : "Failed to delete guardrail",
        );
      }
    } catch (e) {
      setGuardrailRows(prev);
      setGuardrailsError("Network error deleting guardrail");
    }
  };
  const [keyLifecycleFilter, setKeyLifecycleFilter] =
    useState<KeyLifecycleFilter>("all");
  const visibleApiKeys = keys.filter(
    (key) =>
      matchesKeyLifecycleFilter(key, keyLifecycleFilter) &&
      (activeWorkspaceId === defaultWorkspaceId
        ? !key.workspaceId || key.workspaceId === defaultWorkspaceId
        : key.workspaceId === activeWorkspaceId),
  );
  const [keyNameSearch, setKeyNameSearch] = useState("");
  const [selectedKeyIds, setSelectedKeyIds] = useState<Set<string>>(new Set());
  const [expandedKeyIds, setExpandedKeyIds] = useState<ReadonlySet<string>>(
    () => new Set<string>(),
  );
  const searchedApiKeys = visibleApiKeys.filter((key) =>
    matchesWorkspaceKeySearch(key, keyNameSearch),
  );
  const toggleKeyExpanded = (keyId: string) => {
    setExpandedKeyIds((current) => {
      const next = new Set(current);
      if (next.has(keyId)) {
        next.delete(keyId);
      } else {
        next.add(keyId);
      }
      return next;
    });
  };
  const keyLifecycleCounts = {
    active: workspaceApiKeys.filter((key) =>
      matchesKeyLifecycleFilter(key, "active"),
    ).length,
    disabled: workspaceApiKeys.filter((key) =>
      matchesKeyLifecycleFilter(key, "disabled"),
    ).length,
    expired: workspaceApiKeys.filter((key) =>
      matchesKeyLifecycleFilter(key, "expired"),
    ).length,
  };
  const [presetRows, setPresetRows] = useState(
    presets.slice(0, PRESET_PAGE_SIZE),
  );
  const [presetStatusFilter, setPresetStatusFilter] =
    useState<PresetStatusFilter>("all");
  const [presetOffset, setPresetOffset] = useState(0);
  const [presetTotal, setPresetTotal] = useState(presets.length);
  const [presetHasMore, setPresetHasMore] = useState(
    presets.length > PRESET_PAGE_SIZE,
  );
  const [presetSearch, setPresetSearch] = useState("");
  const [presetLoading, setPresetLoading] = useState(false);
  const [selectedPresetIds, setSelectedPresetIds] = useState<Array<string>>([]);
  const visibleArchivablePresetIds = presetRows
    .filter((preset) => preset.status !== "archived")
    .map((preset) => preset.id);
  const [newKey, setNewKey] = useState<string | null>(null);
  const [newKeyCreateReceipt, setNewKeyCreateReceipt] =
    useState<ApiKeyCreateReceipt | null>(null);
  const [lastKeyScopeUpdateReceipt, setLastKeyScopeUpdateReceipt] =
    useState<ApiKeyScopeUpdateReceipt | null>(null);
  const [scopeRepairRequest, setScopeRepairRequest] =
    useState<DashboardScopeRepairRequest | null>(null);
  const [
    latestPlaygroundFirstSuccessHandoff,
    setLatestPlaygroundFirstSuccessHandoff,
  ] = useState<DashboardPlaygroundFirstSuccessSupportHandoff | null>(null);
  const [latestChatFirstSuccessEvidence, setLatestChatFirstSuccessEvidence] =
    useState<DashboardChatFirstSuccessEvidence | null>(null);
  const [
    pendingCreateKeyNextModelPreflight,
    setPendingCreateKeyNextModelPreflight,
  ] = useState<DashboardPlaygroundFirstSuccessNextModelPreflight | null>(null);
  const [createdKeyNextModelPreflight, setCreatedKeyNextModelPreflight] =
    useState<DashboardPlaygroundFirstSuccessNextModelPreflight | null>(null);
  const [apiKeyLimitSupport, setApiKeyLimitSupport] = useState<
    ApiKeyReadinessPayload["key_limit_support"] | null
  >(null);
  const [apiKeyLimitSummary, setApiKeyLimitSummary] = useState<
    ApiKeyReadinessPayload["key_limit_summary"] | null
  >(null);
  const [apiKeyProductionReadinessGate, setApiKeyProductionReadinessGate] =
    useState<ApiKeyReadinessPayload["production_readiness_gate"] | null>(null);
  const localApiKeyLimitSummary = buildDashboardApiKeyLimitSummary(keys);
  const displayedApiKeyLimitSummary =
    apiKeyLimitSummary ?? localApiKeyLimitSummary;
  const displayedApiKeyLimitSupport =
    apiKeyLimitSupport ??
    buildDashboardApiKeyLimitSupport(displayedApiKeyLimitSummary);
  const displayedApiKeyProductionReadinessGate =
    apiKeyProductionReadinessGate ??
    buildDashboardApiKeyProductionReadinessGate({
      summary: displayedApiKeyLimitSummary,
      support: displayedApiKeyLimitSupport,
    });
  const [apiKeyLimitReviewStatus, setApiKeyLimitReviewStatus] = useState<
    string | null
  >(null);
  const [isSubmittingApiKeyLimitReview, setIsSubmittingApiKeyLimitReview] =
    useState(false);
  const [newKeyModelsProbeReceipt, setNewKeyModelsProbeReceipt] =
    useState<ApiKeyModelsProbeReceipt | null>(null);
  const [isTestingNewKeyModels, setIsTestingNewKeyModels] = useState(false);
  const [newKeyFirstChatReceipt, setNewKeyFirstChatReceipt] =
    useState<ApiKeyFirstChatReceipt | null>(null);
  const [isTestingNewKeyFirstChat, setIsTestingNewKeyFirstChat] =
    useState(false);
  const keyNameInputRef = useRef<HTMLInputElement | null>(null);
  const [createKeyTargetNotice, setCreateKeyTargetNotice] = useState<
    string | null
  >(null);
  const [newKeyModelsProbeCopyStatus, setNewKeyModelsProbeCopyStatus] =
    useState<string | null>(null);
  const [newKeyCopyStatus, setNewKeyCopyStatus] = useState<string | null>(null);
  const [firstRunQuickstartCopyStatus, setFirstRunQuickstartCopyStatus] =
    useState<string | null>(null);
  const [firstSuccessCopyStatus, setFirstSuccessCopyStatus] = useState<
    string | null
  >(null);
  const [firstRequestReceiptCopyStatus, setFirstRequestReceiptCopyStatus] =
    useState<string | null>(null);
  const [newKeyModelsProbeSupportStatus, setNewKeyModelsProbeSupportStatus] =
    useState<string | null>(null);
  const [
    newKeyAuthenticatedSmokeSupportStatus,
    setNewKeyAuthenticatedSmokeSupportStatus,
  ] = useState<string | null>(null);
  const [
    isSubmittingNewKeyModelsProbeSupport,
    setIsSubmittingNewKeyModelsProbeSupport,
  ] = useState(false);
  const [
    isSubmittingNewKeyAuthenticatedSmokeSupport,
    setIsSubmittingNewKeyAuthenticatedSmokeSupport,
  ] = useState(false);
  const [keyName, setKeyName] = useState("Default key");
  const [newKeyAllowedModels, setNewKeyAllowedModels] = useState("");
  const [modelDiscoveryQuery, setModelDiscoveryQuery] = useState("");
  const [modelDiscoveryProvider, setModelDiscoveryProvider] = useState("all");
  const [modelDiscoveryCapability, setModelDiscoveryCapability] =
    useState("text");
  const [modelDiscoveryMaxOutputPrice, setModelDiscoveryMaxOutputPrice] =
    useState("");
  const [modelDiscoveryMinContext, setModelDiscoveryMinContext] = useState("");
  const [selectedDiscoveryModelId, setSelectedDiscoveryModelId] = useState(
    personalOnboardingReadiness?.recommended_model?.id ??
      gatewayModels[0]?.id ??
      "",
  );
  const [newKeyRequestsPerMinute, setNewKeyRequestsPerMinute] = useState("");
  const [newKeyTokensPerMinute, setNewKeyTokensPerMinute] = useState("");
  const [newKeyMonthlyBudget, setNewKeyMonthlyBudget] = useState("");
  const [newKeyBudgetResetInterval, setNewKeyBudgetResetInterval] =
    useState("monthly");
  const [newKeyExpiresAt, setNewKeyExpiresAt] = useState("");
  const [newKeyExpirationPreset, setNewKeyExpirationPreset] = useState("");
  // Management Keys modal
  const [showMgmtKeyModal, setShowMgmtKeyModal] = useState(false);
  const [mgmtKeyName, setMgmtKeyName] = useState("");
  const [mgmtKeyCreated, setMgmtKeyCreated] = useState<string | null>(null);
  const [mgmtKeyCopied, setMgmtKeyCopied] = useState(false);
  const [mgmtKeyError, setMgmtKeyError] = useState<string | null>(null);
  const [mgmtKeyCreating, setMgmtKeyCreating] = useState(false);
  // Plugin default toggles (UI state; mirrors OpenRouter defaults — Response
  // Healing on, Pareto Router off).
  const [toolsTab, setToolsTab] = useState<"server" | "plugins">("server");
  // Workspace boolean settings (observability + data discount) persist through
  // the workspace update path. Driven directly off the active workspace row so
  // they survive reload; optimistic update reverts on failure.
  type WorkspaceFlag =
    | "is_observability_io_logging_enabled"
    | "is_observability_broadcast_enabled"
    | "is_data_discount_logging_enabled";
  async function persistWorkspaceFlag(field: WorkspaceFlag, value: boolean) {
    if (!activeWorkspace) {
      return;
    }
    const id = activeWorkspace.id;
    setWorkspaceRows((cur) =>
      cur.map((w) => (w.id === id ? { ...w, [field]: value } : w)),
    );
    try {
      const data: {
        id: string;
        is_observability_io_logging_enabled?: boolean;
        is_observability_broadcast_enabled?: boolean;
        is_data_discount_logging_enabled?: boolean;
      } = { id };
      data[field] = value;
      const updated = await updateWorkspace({ data });
      setWorkspaceRows((cur) => cur.map((w) => (w.id === id ? updated : w)));
    } catch {
      setWorkspaceRows((cur) =>
        cur.map((w) => (w.id === id ? { ...w, [field]: !value } : w)),
      );
    }
  }

  type WorkspaceSelectField = "default_provider_sort" | "default_text_model";
  async function persistWorkspaceSelect(
    field: WorkspaceSelectField,
    value: string | null,
  ) {
    if (!activeWorkspace) {
      return;
    }
    const id = activeWorkspace.id;
    const previous = activeWorkspace[field] ?? null;
    setWorkspaceRows((cur) =>
      cur.map((w) => (w.id === id ? { ...w, [field]: value } : w)),
    );
    try {
      const data: {
        id: string;
        default_provider_sort?: string | null;
        default_text_model?: string | null;
      } = { id };
      data[field] = value;
      const updated = await updateWorkspace({ data });
      setWorkspaceRows((cur) => cur.map((w) => (w.id === id ? updated : w)));
    } catch {
      setWorkspaceRows((cur) =>
        cur.map((w) => (w.id === id ? { ...w, [field]: previous } : w)),
      );
    }
  }
  // Privacy data-policy toggles (UI state; defaults mirror OpenRouter — only the
  // "free endpoints may train" policy is on by default).
  const [privacyToggles, setPrivacyToggles] = useState<Record<string, boolean>>(
    {
      zdrNonFrontier: false,
      zdrAnthropic: false,
      zdrOpenAI: false,
      zdrGoogle: false,
      paidTrain: false,
      freeTrain: true,
      freePublish: false,
      discount: false,
    },
  );
  const [privacyProviders, setPrivacyProviders] = useState<{
    allowed: string[];
    ignored: string[];
  }>({ allowed: [], ignored: [] });
  const [privacyAllowlist, setPrivacyAllowlist] = useState<string[]>([]);
  const [allowlistInput, setAllowlistInput] = useState("");
  // Load the persisted account data policy once on mount.
  useEffect(() => {
    let cancelled = false;
    void getDataPolicy()
      .then((policy) => {
        if (cancelled) return;
        setPrivacyToggles(policy as unknown as Record<string, boolean>);
        const p = policy as unknown as {
          allowedProviders?: string[];
          ignoredProviders?: string[];
          promptInjectionAllowlist?: string[];
        };
        setPrivacyProviders({
          allowed: p.allowedProviders ?? [],
          ignored: p.ignoredProviders ?? [],
        });
        setPrivacyAllowlist(p.promptInjectionAllowlist ?? []);
      })
      .catch(() => {
        // Keep optimistic defaults if the fetch fails.
      });
    return () => {
      cancelled = true;
    };
  }, []);
  // Optimistically update an allow/ignore provider list + persist; revert on error.
  function updateProviderList(list: "allowed" | "ignored", next: string[]) {
    const prev = privacyProviders;
    setPrivacyProviders({ ...privacyProviders, [list]: next });
    const payload =
      list === "allowed"
        ? { allowedProviders: next }
        : { ignoredProviders: next };
    void updateDataPolicy({ data: payload }).catch(() =>
      setPrivacyProviders(prev),
    );
  }
  // Persist the prompt-injection allowlist (optimistic + revert on failure).
  function persistAllowlist(next: string[]) {
    const prev = privacyAllowlist;
    setPrivacyAllowlist(next);
    void updateDataPolicy({ data: { promptInjectionAllowlist: next } }).catch(
      () => setPrivacyAllowlist(prev),
    );
  }
  function addAllowlistPhrase() {
    const phrase = allowlistInput.trim();
    if (!phrase || privacyAllowlist.includes(phrase)) {
      setAllowlistInput("");
      return;
    }
    persistAllowlist([...privacyAllowlist, phrase]);
    setAllowlistInput("");
  }
  // Optimistically flip + persist; revert the single key on failure.
  const togglePrivacy = (key: string) => {
    const next = !privacyToggles[key];
    setPrivacyToggles((current) => ({ ...current, [key]: next }));
    void updateDataPolicy({ data: { [key]: next } }).catch(() => {
      setPrivacyToggles((current) => ({ ...current, [key]: !next }));
    });
  };
  // Preferences toggles (UI state; all off by default like OpenRouter).
  const [prefToggles, setPrefToggles] = useState<Record<string, boolean>>({
    analytics: false,
    lowBalance: false,
    chatNotif: false,
  });
  const [prefDateFormat, setPrefDateFormat] = useState("default");
  const PREF_FIELD: Record<
    string,
    "analyticsCookies" | "lowBalanceAlerts" | "chatCompletionNotifications"
  > = {
    analytics: "analyticsCookies",
    lowBalance: "lowBalanceAlerts",
    chatNotif: "chatCompletionNotifications",
  };
  // Load persisted preferences once on mount.
  useEffect(() => {
    let cancelled = false;
    void getPreferences()
      .then((prefs) => {
        if (cancelled) return;
        setPrefToggles({
          analytics: prefs.analyticsCookies,
          lowBalance: prefs.lowBalanceAlerts,
          chatNotif: prefs.chatCompletionNotifications,
        });
        setPrefDateFormat(prefs.dateFormat);
      })
      .catch(() => {
        // Keep defaults if the fetch fails.
      });
    return () => {
      cancelled = true;
    };
  }, []);
  // Optimistically flip + persist a preference toggle; revert on failure.
  const togglePref = (key: string) => {
    const next = !prefToggles[key];
    setPrefToggles((current) => ({ ...current, [key]: next }));
    void updatePreferences({ data: { [PREF_FIELD[key]]: next } }).catch(() => {
      setPrefToggles((current) => ({ ...current, [key]: !next }));
    });
  };
  function persistDateFormat(value: string) {
    const prev = prefDateFormat;
    setPrefDateFormat(value);
    void updatePreferences({ data: { dateFormat: value } }).catch(() =>
      setPrefDateFormat(prev),
    );
  }
  // Presets view: 'list' | 'new'
  const [presetView, setPresetView] = useState<"list" | "new">("list");
  const [presetIncludeProviderPrefs, setPresetIncludeProviderPrefs] =
    useState(false);
  // Credits add modal
  const [newKeyCanManageKeys, setNewKeyCanManageKeys] = useState(false);
  const [newKeyIncludeByokUsageInLimits, setNewKeyIncludeByokUsageInLimits] =
    useState(true);
  const [newKeyWorkspaceId, setNewKeyWorkspaceId] =
    useState(defaultWorkspaceId);
  const [createKeyError, setCreateKeyError] = useState<string | null>(null);
  const [createKeyFailureDiagnostic, setCreateKeyFailureDiagnostic] =
    useState<ApiKeyCreateFailureDiagnostic | null>(null);
  const [
    createKeyFailureDiagnosticCopyStatus,
    setCreateKeyFailureDiagnosticCopyStatus,
  ] = useState<string | null>(null);
  const [createKeyFailureSupportStatus, setCreateKeyFailureSupportStatus] =
    useState<string | null>(null);
  const [
    isSubmittingCreateKeyFailureSupport,
    setIsSubmittingCreateKeyFailureSupport,
  ] = useState(false);
  const [workspaceBudgetInputs, setWorkspaceBudgetInputs] = useState(
    Object.fromEntries(
      workspaces.data.map((workspace) => [
        workspace.id,
        workspace.monthly_budget_micro_usd
          ? (workspace.monthly_budget_micro_usd / 1_000_000).toString()
          : "",
      ]),
    ),
  );
  const [allowedModelInputs, setAllowedModelInputs] = useState(
    Object.fromEntries(apiKeys.map((key) => [key.id, key.allowedModels ?? ""])),
  );
  const [workspaceInputs, setWorkspaceInputs] = useState(
    Object.fromEntries(apiKeys.map((key) => [key.id, key.workspaceId ?? ""])),
  );
  void workspaceInputs;
  const [requestsPerMinuteInputs, setRequestsPerMinuteInputs] = useState(
    Object.fromEntries(
      apiKeys.map((key) => [key.id, key.requestsPerMinute?.toString() ?? ""]),
    ),
  );
  const [tokensPerMinuteInputs, setTokensPerMinuteInputs] = useState(
    Object.fromEntries(
      apiKeys.map((key) => [key.id, key.tokensPerMinute?.toString() ?? ""]),
    ),
  );
  const [monthlyBudgetInputs, setMonthlyBudgetInputs] = useState(
    Object.fromEntries(
      apiKeys.map((key) => [
        key.id,
        key.monthlyBudgetMicroUsd
          ? (key.monthlyBudgetMicroUsd / 1_000_000).toString()
          : "",
      ]),
    ),
  );
  const [budgetResetInputs, setBudgetResetInputs] = useState(
    Object.fromEntries(
      apiKeys.map((key) => [key.id, key.budgetResetInterval ?? "monthly"]),
    ),
  );
  const [keyControlsSavingId, setKeyControlsSavingId] = useState<string | null>(
    null,
  );
  const [expiresAtInputs, setExpiresAtInputs] = useState(
    Object.fromEntries(
      apiKeys.map((key) => [key.id, formatDateTimeInput(key.expiresAt)]),
    ),
  );
  const [canManageKeyInputs, setCanManageKeyInputs] = useState(
    Object.fromEntries(apiKeys.map((key) => [key.id, key.canManageKeys])),
  );
  const [includeByokUsageInputs, setIncludeByokUsageInputs] = useState(
    Object.fromEntries(
      apiKeys.map((key) => [key.id, key.includeByokUsageInLimits !== false]),
    ),
  );
  useEffect(() => {
    const repair = readDashboardScopeRepairRequest(window.location.search);
    if (!repair) {
      return;
    }

    const activeKeys = keys.filter((key) =>
      matchesKeyLifecycleFilter(key, "active"),
    );
    const targetKey =
      activeKeys.find((key) => {
        const allowedModels = parseAllowedModelInput(key.allowedModels);
        return (
          allowedModels.length > 0 && !allowedModels.includes(repair.model)
        );
      }) ??
      activeKeys.find((key) => {
        const allowedModels = parseAllowedModelInput(key.allowedModels);
        return allowedModels.length > 0 && allowedModels.includes(repair.model);
      }) ??
      activeKeys[0] ??
      null;

    if (!targetKey) {
      setScopeRepairRequest({
        ...repair,
        status: "no_target_key",
        target_key_id: null,
        target_key_name: null,
      });
      setActiveSection("api-keys");
      return;
    }

    const nextAllowedModels = appendAllowedModelInput(
      allowedModelInputs[targetKey.id] ?? targetKey.allowedModels ?? "",
      repair.model,
    );
    const alreadyAllowed =
      parseAllowedModelInput(targetKey.allowedModels).includes(repair.model) ||
      parseAllowedModelInput(allowedModelInputs[targetKey.id]).includes(
        repair.model,
      );

    setAllowedModelInputs((current) => ({
      ...current,
      [targetKey.id]: nextAllowedModels,
    }));
    setKeyLifecycleFilter("all");
    setScopeRepairRequest({
      ...repair,
      status: alreadyAllowed ? "already_allowed" : "prefilled",
      target_key_id: targetKey.id,
      target_key_name: targetKey.name,
    });
    setActiveSection("api-keys");
    window.setTimeout(() => {
      document.getElementById(`api-key-${targetKey.id}`)?.scrollIntoView({
        behavior: "smooth",
        block: "center",
      });
    }, 150);
  }, []);
  useEffect(() => {
    setLatestPlaygroundFirstSuccessHandoff(
      readDashboardPlaygroundFirstSuccessSupportHandoff(),
    );
    setLatestChatFirstSuccessEvidence(readDashboardChatFirstSuccessEvidence());
  }, []);
  const [isCreating, setIsCreating] = useState(false);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [routerModel, setRouterModel] = useState("openai/gpt-4.1-mini");
  const [routerOnly, setRouterOnly] = useState("");
  const [routerIgnore, setRouterIgnore] = useState("");
  const [routerOrder, setRouterOrder] = useState("");
  const [routerSort, setRouterSort] = useState("");
  const [routerMaxInputPrice, setRouterMaxInputPrice] = useState("");
  const [routerMaxOutputPrice, setRouterMaxOutputPrice] = useState("");
  const [routerStream, setRouterStream] = useState(false);
  const [routerJson, setRouterJson] = useState(false);
  const [routerTools, setRouterTools] = useState(false);
  const [routerSimulation, setRouterSimulation] =
    useState<RouterSimulation | null>(null);
  const [routerDiagnosticCopyStatus, setRouterDiagnosticCopyStatus] = useState<
    string | null
  >(null);
  const [billingInvestigationCopyStatus, setBillingInvestigationCopyStatus] =
    useState<string | null>(null);
  const [billingKeyRemediationCopyStatus, setBillingKeyRemediationCopyStatus] =
    useState<string | null>(null);
  const [
    billingKeyRemediationApplyCopyStatus,
    setBillingKeyRemediationApplyCopyStatus,
  ] = useState<string | null>(null);
  const [
    billingKeyRemediationApprovalReviewer,
    setBillingKeyRemediationApprovalReviewer,
  ] = useState("");
  const [
    billingKeyRemediationApprovalNote,
    setBillingKeyRemediationApprovalNote,
  ] = useState("");
  const [billingKeyRemediationApprovedAt, setBillingKeyRemediationApprovedAt] =
    useState("");
  const [
    billingKeyRemediationNextInputCopyStatus,
    setBillingKeyRemediationNextInputCopyStatus,
  ] = useState<string | null>(null);
  const [billingKeyRemediationPreview, setBillingKeyRemediationPreview] =
    useState<BillingKeyRemediationPreview | null>(null);
  const [
    billingKeyRemediationPreviewStatus,
    setBillingKeyRemediationPreviewStatus,
  ] = useState<string | null>(null);
  const [
    billingKeyRemediationPrefillStatus,
    setBillingKeyRemediationPrefillStatus,
  ] = useState<string | null>(null);
  const [billingKeyRemediationPendingIds, setBillingKeyRemediationPendingIds] =
    useState<Array<string>>([]);
  const [
    billingKeyAutomationHandoffStatus,
    setBillingKeyAutomationHandoffStatus,
  ] = useState<string | null>(null);
  const [
    billingKeyRemediationAuditEvidence,
    setBillingKeyRemediationAuditEvidence,
  ] = useState<BillingKeyRemediationAuditEvidence | null>(null);
  const [
    billingKeyRemediationAuditEvidenceStatus,
    setBillingKeyRemediationAuditEvidenceStatus,
  ] = useState<string | null>(null);
  const [
    isLoadingBillingKeyRemediationAuditEvidence,
    setIsLoadingBillingKeyRemediationAuditEvidence,
  ] = useState(false);
  const [
    isPreviewingBillingKeyRemediation,
    setIsPreviewingBillingKeyRemediation,
  ] = useState(false);
  const [billingAlertQueueCopyStatus, setBillingAlertQueueCopyStatus] =
    useState<string | null>(null);
  const [billingReceiptQueueCopyStatus, setBillingReceiptQueueCopyStatus] =
    useState<string | null>(null);
  const [
    billingRuntimeGuardrailCopyStatus,
    setBillingRuntimeGuardrailCopyStatus,
  ] = useState<string | null>(null);
  const [checkoutStatus, setCheckoutStatus] = useState<string | null>(null);
  // Logs section: paged + filterable request log (via /api/activity/events).
  const [logRows, setLogRows] = useState<typeof usageEvents>(usageEvents);
  const [logPage, setLogPage] = useState(1);
  const [logTotal, setLogTotal] = useState(usageEvents.length);
  const [logHasMore, setLogHasMore] = useState(false);
  const [logFrom, setLogFrom] = useState("");
  const [logTo, setLogTo] = useState("");
  const [logProvider, setLogProvider] = useState("");
  const [logLoading, setLogLoading] = useState(false);
  const [logError, setLogError] = useState("");
  const logRequestSequence = useRef(0);
  const [logLoaded, setLogLoaded] = useState(false);
  useEffect(() => {
    if (
      (activeSection === "logs" || activeSection === "workspace-logs") &&
      !logLoaded
    ) {
      void fetchLogs(1);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeSection, logLoaded]);
  useEffect(() => {
    setLogLoaded(false);
    setLogRows([]);
  }, [activeWorkspaceId, activeSection]);
  // Credits "Recent Transactions": paged via /api/billing/ledger.
  const [txRows, setTxRows] =
    useState<Array<ReturnType<typeof toCreditLedgerDisplayRow>>>(creditLedger);
  const [txOffset, setTxOffset] = useState(0);
  const [txTotal, setTxTotal] = useState(creditLedger.length);
  const [txHasMore, setTxHasMore] = useState(false);
  const [txLoading, setTxLoading] = useState(false);
  const [txLoaded, setTxLoaded] = useState(false);
  const TX_PAGE_SIZE = 10;
  useEffect(() => {
    if (activeSection === "credits" && !txLoaded) {
      void fetchTransactions(0);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeSection, txLoaded]);
  const [byokCredentials, setByokCredentials] = useState(providerCredentials);
  const [byokName, setByokName] = useState("OpenAI BYOK");
  const [byokProvider, setByokProvider] = useState("openai");
  const [byokProviderKey, setByokProviderKey] = useState("");
  const [byokDetail, setByokDetail] = useState(false);
  const [byokSearch, setByokSearch] = useState("");
  const [byokError, setByokError] = useState("");
  const byokProviderOptions = [
    ["openrouter", "OpenRouter"],
    ["anthropic", "Anthropic"],
    ["deepseek", "DeepSeek"],
    ["gemini", "Google Gemini"],
    ["groq", "Groq"],
    ["mistral", "Mistral AI"],
    ["moonshotai", "Moonshot AI / Kimi"],
    ["openai", "OpenAI"],
    ["together", "Together AI"],
    ["xai", "xAI"],
  ];
  const providerRuntimeSettings = buildDashboardProviderRuntimeSettings({
    credentials: byokCredentials,
    health: providerHealth,
    models: gatewayModels,
  });
  const providerRuntimeSummary = {
    blocked: providerRuntimeSettings.filter(
      (provider) =>
        provider.status === "degraded" || provider.status === "slow",
    ).length,
    byokCredentials: providerRuntimeSettings.reduce(
      (total, provider) => total + provider.activeCredentialCount,
      0,
    ),
    providers: providerRuntimeSettings.length,
    recentTraffic: providerRuntimeSettings.filter(
      (provider) => provider.requests > 0,
    ).length,
  };
  const hasLowCreditBalance = creditWallet.balanceMicroUsd < 1_000_000;
  const receiptEvidence = billingInvestigation.summary.receipt_evidence;
  const receiptEvidenceStatusRows = Object.entries(
    receiptEvidence.by_status,
  ) as Array<[keyof typeof receiptEvidence.links.by_status, number]>;
  const receiptEvidenceActionRows = Object.entries(
    receiptEvidence.by_support_action,
  ) as Array<[keyof typeof receiptEvidence.links.by_support_action, number]>;
  const receiptPriorityQueueRows = buildBillingReceiptSupportQueueManifest(
    billingInvestigation,
  ).map((queue) => ({
    ...queue,
    ...getReceiptSupportQueueDisplayCopy(queue.name, t),
  }));
  const keyLimitRowsById = new Map(
    billingInvestigation.guardrails.key_limits.map((row) => [row.id, row]),
  );
  const keySupportQueueRows =
    billingInvestigation.summary.key_support_queues.map((queue) => ({
      ...queue,
      ...getKeySupportQueueDisplayCopy(queue.reason, t),
      audit_evidence_href: buildBillingKeyRiskRemediationAuditHref({
        queue,
      }),
      automation_manifest_href: buildBillingKeyRiskSupportTicketHref({
        format: "next-input",
        queue,
      }),
      automation_runbook_href: buildBillingKeyRiskSupportTicketHref({
        format: "runbook",
        queue,
      }),
      remediation_next_input_href: buildBillingKeyRiskRemediationPreviewHref({
        queue,
        target: "automation_next_input",
      }),
      remediation_plan_href: buildBillingKeyRiskRemediationPreviewHref({
        queue,
      }),
      ticket_href: buildBillingKeyRiskSupportTicketHref({
        format: "ticket",
        queue,
      }),
    }));
  const activeKeySupportQueueRows = keySupportQueueRows.filter(
    (queue) => queue.count > 0,
  );
  const billingKeyRemediationDryRunBody =
    buildBillingKeyRemediationDryRunBody(billingInvestigation);
  const billingKeyRemediationDryRunCurl = buildBillingKeyRemediationDryRunCurl(
    billingKeyRemediationDryRunBody,
  );
  const billingKeyRemediationApplyBody = buildBillingKeyRemediationApplyBody(
    billingKeyRemediationDryRunBody,
  );
  const billingKeyRemediationPatchableCount =
    billingKeyRemediationPreview?.results.filter(
      (result) => result.recommended_patch,
    ).length ?? 0;
  const billingKeyRemediationApprovedPatchIds =
    billingKeyRemediationPreview?.reviewed_apply_request.patch_requests.map(
      (patch) => patch.id,
    ) ?? [];
  const billingKeyRemediationApprovalReady =
    billingKeyRemediationApprovalReviewer.trim().length > 0 &&
    billingKeyRemediationApprovalNote.trim().length > 0 &&
    billingKeyRemediationApprovedPatchIds.length > 0;
  const autoTopUpReadiness = getBillingAutoTopUpReadiness({
    autoTopUpAmountMicroUsd: creditWallet.autoTopUpAmountMicroUsd,
    autoTopUpEnabled: creditWallet.autoTopUpEnabled,
    paymentMethodConfigured: creditWallet.paymentMethodConfigured,
    stripeConfigured: billing.configured,
  });
  const billingStatusReadiness = billing.readiness;
  const firstRunReadiness = currentPersonalOnboardingReadiness;
  const firstRunReadySteps =
    firstRunReadiness?.steps.filter((step) => step.ready).length ?? 0;
  const firstRunTotalSteps = firstRunReadiness?.steps.length ?? 0;
  const firstRunNextAction = firstRunReadiness?.next_best_action;
  const firstRunApiKeyAcquisition =
    firstRunReadiness?.api_key_acquisition ?? null;
  const firstRunCreateKeyAction =
    firstRunNextAction?.ui_action.kind === "focus_create_key_form" ||
    firstRunNextAction?.href === "#api-key-create" ||
    firstRunNextAction?.href.endsWith("#api-key-create") ||
    firstRunNextAction?.code === "api_key_missing";
  const firstRunRecommendedModel = firstRunReadiness?.recommended_model;
  const firstRunSmokePacket =
    firstRunReadiness?.first_success_smoke.operator_packet;
  const firstRunSupportHandoffContract =
    firstRunReadiness?.first_success_smoke.support_handoff_contract;
  const firstRunPostSuccessVerification =
    firstRunReadiness?.first_success_smoke.post_success_verification;
  const firstRunPostSuccessNextActions =
    firstRunReadiness?.first_success_smoke.post_success_next_actions;
  const firstRunRuntimeResolutionContract =
    firstRunReadiness?.first_success_smoke.runtime_resolution_contract;
  const firstRunScopeRepairRetryVerification =
    firstRunReadiness?.first_success_smoke.scope_repair_retry_verification;
  const firstRunSecondModelSuccessVerification =
    firstRunReadiness?.first_success_smoke.second_model_success_verification;
  const firstRunChatSuccessVerification =
    firstRunReadiness?.first_success_smoke.chat_success_verification;
  const firstRunRecommendedModels = firstRunReadiness?.recommended_models ?? [];
  const firstRunRecommendedModelKeyCreation =
    firstRunReadiness?.recommended_model_key_creation;
  const firstRunMultiModelReadiness = firstRunReadiness?.multi_model_readiness;
  const firstRunMultiModelSmokeMatrix =
    firstRunReadiness?.multi_model_smoke_matrix;
  const firstRunMultiModelQuickstart =
    firstRunReadiness?.multi_model_quickstart;
  const latestPlaygroundFirstSuccessEvidence =
    latestPlaygroundFirstSuccessHandoff?.evidence ?? null;
  const serverVerifiedFirstSuccessEvents = usageEvents.filter((event) =>
    isServerVerifiedFirstSuccessEvent(event, activeWorkspaceId),
  );
  const latestServerFirstSuccessEvent =
    serverVerifiedFirstSuccessEvents[0] ?? null;
  const serverVerifiedFirstSuccessModelCount = Math.min(
    firstRunMultiModelReadiness?.target_verified_models ?? 2,
    countServerVerifiedFirstSuccessModels(usageEvents, activeWorkspaceId),
  );
  const firstSuccessCurrentModelId =
    latestPlaygroundFirstSuccessEvidence?.model ??
    firstRunRecommendedModel?.id ??
    firstRunRecommendedModels[0]?.id ??
    null;
  const firstSuccessContinuePlaygroundHref = firstSuccessCurrentModelId
    ? buildWorkspacePlaygroundHref(
        firstSuccessCurrentModelId,
        activeWorkspaceId,
      )
    : withWorkspaceId(
        firstRunReadiness?.first_success_smoke.playground_href ?? "/playground",
        activeWorkspaceId,
      );
  const firstSuccessFollowupModel =
    latestPlaygroundFirstSuccessEvidence && firstSuccessCurrentModelId
      ? (firstRunRecommendedModels.find(
          (model) => model.id !== firstSuccessCurrentModelId,
        ) ?? null)
      : null;
  const firstSuccessFollowupCatalogModel = firstSuccessFollowupModel
    ? (gatewayModels.find(
        (model) => model.id === firstSuccessFollowupModel.id,
      ) ?? null)
    : null;
  const firstSuccessFollowupEstimatedCostMicroUsd =
    firstSuccessFollowupCatalogModel
      ? estimateModelCostMicroUsd({
          completionTokens: 128,
          model: firstSuccessFollowupCatalogModel,
          promptTokens: 32,
        })
      : null;
  const firstSuccessActiveKeys = keys.filter(
    (key) => !key.canManageKeys && matchesKeyLifecycleFilter(key, "active"),
  );
  const firstSuccessFollowupAllowedKey = firstSuccessFollowupModel
    ? (firstSuccessActiveKeys.find((key) => {
        const allowedModels = parseAllowedModelInput(
          allowedModelInputs[key.id] ?? key.allowedModels,
        );
        return (
          allowedModels.length === 0 ||
          allowedModels.includes(firstSuccessFollowupModel.id)
        );
      }) ?? null)
    : null;
  const firstSuccessFollowupNeedsScopedKey = Boolean(
    firstSuccessFollowupModel && !firstSuccessFollowupAllowedKey,
  );
  const firstSuccessFollowupWalletCovers =
    typeof firstSuccessFollowupEstimatedCostMicroUsd === "number"
      ? creditWallet.balanceMicroUsd >=
        firstSuccessFollowupEstimatedCostMicroUsd
      : creditWallet.balanceMicroUsd > 0;
  const firstSuccessFollowupReadinessStatus = !firstSuccessFollowupModel
    ? "single_model"
    : !firstSuccessFollowupWalletCovers
      ? "needs_credits"
      : firstSuccessFollowupNeedsScopedKey
        ? "needs_scoped_key"
        : "ready";
  const firstSuccessFollowupKeyScopeLabel = !firstSuccessFollowupModel
    ? t("dashboard.playgroundFirstSuccessNextReadinessSingleModel")
    : firstSuccessFollowupAllowedKey
      ? `${t("dashboard.playgroundFirstSuccessNextReadinessKeyAllowed")} · ${
          firstSuccessFollowupAllowedKey.name
        }`
      : firstSuccessActiveKeys.length > 0
        ? t("dashboard.playgroundFirstSuccessNextReadinessCreateScoped")
        : t("dashboard.playgroundFirstSuccessNextReadinessNoActiveKey");
  const firstSuccessFollowupPreflight: DashboardPlaygroundFirstSuccessNextModelPreflight =
    {
      current_generation_id:
        latestPlaygroundFirstSuccessEvidence?.generation_id ?? null,
      current_model: firstSuccessCurrentModelId,
      key_scope: {
        active_key_count: firstSuccessActiveKeys.length,
        allowed_key_id: firstSuccessFollowupAllowedKey?.id ?? null,
        allowed_key_last4: firstSuccessFollowupAllowedKey?.keyLast4 ?? null,
        allowed_key_name: firstSuccessFollowupAllowedKey?.name ?? null,
        recommendation: firstSuccessFollowupAllowedKey
          ? "active_key_allows_model"
          : firstSuccessActiveKeys.length > 0
            ? "create_scoped_key"
            : "create_api_key",
        status: firstSuccessFollowupAllowedKey
          ? "allowed"
          : firstSuccessActiveKeys.length > 0
            ? "needs_scoped_key"
            : "no_active_key",
      },
      next_actions: {
        create_scoped_key_href: "/dashboard#api-key-create",
        playground_href: firstSuccessFollowupModel
          ? withWorkspaceId(
              firstSuccessFollowupModel.playground_href,
              activeWorkspaceId,
            )
          : null,
        try_next_model_selector:
          "[data-dashboard-playground-first-success-try-next-model]",
      },
      next_model: {
        id: firstSuccessFollowupModel?.id ?? null,
        name: firstSuccessFollowupModel?.name ?? null,
        path: firstSuccessFollowupCatalogModel
          ? getModelPath(firstSuccessFollowupCatalogModel)
          : null,
        provider: firstSuccessFollowupModel?.provider ?? null,
      },
      object: "dashboard_playground_first_success_next_model_preflight",
      redaction: {
        api_key_included: false,
        prompt_included: false,
      },
      smoke_estimate: {
        completion_tokens: 128,
        cost_micro_usd: firstSuccessFollowupEstimatedCostMicroUsd,
        prompt_tokens: 32,
        wallet_balance_micro_usd: creditWallet.balanceMicroUsd,
        wallet_covers: firstSuccessFollowupWalletCovers,
      },
      status: firstSuccessFollowupReadinessStatus,
    };
  const latestPlaygroundSecondModelVerified = Boolean(
    latestPlaygroundFirstSuccessEvidence?.source?.second_model_handoff,
  );
  const latestPlaygroundFirstSuccessSource = latestPlaygroundSecondModelVerified
    ? t("dashboard.playgroundFirstSuccessSecondModel")
    : latestPlaygroundFirstSuccessEvidence?.source?.scope_repair_retry
      ? t("dashboard.playgroundFirstSuccessScopeRepair")
      : t("dashboard.playgroundFirstSuccessFirstRun");
  const latestPlaygroundUsageMatch =
    latestPlaygroundFirstSuccessEvidence?.generation_id
      ? (serverVerifiedFirstSuccessEvents.find(
          (event) =>
            event.generationId ===
            latestPlaygroundFirstSuccessEvidence.generation_id,
        ) ?? null)
      : null;
  const latestPlaygroundLedgerMatch = findLedgerEntryForGeneration(
    creditLedger,
    latestPlaygroundUsageMatch?.generationId,
  );
  const latestPlaygroundPostSuccessStatus = latestPlaygroundUsageMatch
    ? latestPlaygroundLedgerMatch
      ? "usage_and_ledger_verified"
      : "usage_verified"
    : "pending_usage";
  const latestServerFirstSuccessLedgerMatch = findLedgerEntryForGeneration(
    creditLedger,
    latestServerFirstSuccessEvent?.generationId,
  );
  const multiModelReadinessStatus =
    serverVerifiedFirstSuccessModelCount >= 2
      ? latestServerFirstSuccessLedgerMatch
        ? "multi_model_verified"
        : "second_model_billing_pending"
      : serverVerifiedFirstSuccessModelCount === 1
        ? latestServerFirstSuccessLedgerMatch
          ? "single_model_verified"
          : "single_model_billing_pending"
        : latestPlaygroundFirstSuccessEvidence
          ? latestPlaygroundSecondModelVerified
            ? "second_model_pending_usage"
            : "single_model_pending_usage"
          : "no_model_verified";
  const serverOwnedMultiModelReadinessStatus = multiModelReadinessStatus;
  const multiModelReadinessVerifiedCount = serverVerifiedFirstSuccessModelCount;
  const multiModelReadinessTitle =
    multiModelReadinessStatus === "multi_model_verified"
      ? t("dashboard.multiModelReadinessMultiVerifiedTitle")
      : multiModelReadinessStatus === "second_model_billing_pending"
        ? t("dashboard.multiModelReadinessSecondBillingPendingTitle")
        : multiModelReadinessStatus === "second_model_pending_usage"
          ? t("dashboard.multiModelReadinessSecondPendingTitle")
          : multiModelReadinessStatus === "single_model_verified"
            ? t("dashboard.multiModelReadinessSingleVerifiedTitle")
            : multiModelReadinessStatus === "single_model_billing_pending"
              ? t("dashboard.multiModelReadinessSingleBillingPendingTitle")
              : multiModelReadinessStatus === "single_model_pending_usage"
                ? t("dashboard.multiModelReadinessSinglePendingTitle")
                : t("dashboard.multiModelReadinessNoModelTitle");
  const multiModelReadinessBody =
    multiModelReadinessStatus === "multi_model_verified"
      ? t("dashboard.multiModelReadinessMultiVerifiedBody")
      : multiModelReadinessStatus === "second_model_billing_pending"
        ? t("dashboard.multiModelReadinessSecondBillingPendingBody")
        : multiModelReadinessStatus === "second_model_pending_usage"
          ? t("dashboard.multiModelReadinessSecondPendingBody")
          : multiModelReadinessStatus === "single_model_verified"
            ? t("dashboard.multiModelReadinessSingleVerifiedBody")
            : multiModelReadinessStatus === "single_model_billing_pending"
              ? t("dashboard.multiModelReadinessSingleBillingPendingBody")
              : multiModelReadinessStatus === "single_model_pending_usage"
                ? t("dashboard.multiModelReadinessSinglePendingBody")
                : t("dashboard.multiModelReadinessNoModelBody");
  const multiModelReadinessLatestSourceLabel =
    serverVerifiedFirstSuccessModelCount > 0
      ? t("dashboard.workspacesFirstSuccessEvidenceServerUsage")
      : latestPlaygroundFirstSuccessEvidence
        ? latestPlaygroundFirstSuccessSource
        : (firstRunMultiModelReadiness?.current_state_source ??
          t("dashboard.multiModelReadinessUsagePending"));
  const modelDiscoveryProviderOptions = Array.from(
    new Set(gatewayModels.map((model) => model.provider)),
  ).sort();
  const modelDiscoverySummary = buildDashboardModelDiscoverySummary({
    capability: modelDiscoveryCapability,
    maxOutputPrice: modelDiscoveryMaxOutputPrice,
    minContext: modelDiscoveryMinContext,
    provider: modelDiscoveryProvider,
    query: modelDiscoveryQuery,
  });
  const selectedDiscoveryModel =
    gatewayModels.find((model) => model.id === selectedDiscoveryModelId) ??
    modelDiscoverySummary.models[0] ??
    gatewayModels[0];
  const newKeyAllowedModelIds = newKeyAllowedModels
    .split(",")
    .map((model) => model.trim())
    .filter(Boolean);
  const newKeyAllowedModelPreview =
    newKeyAllowedModelIds.length === 1
      ? gatewayModels.find((model) => model.id === newKeyAllowedModelIds[0])
      : null;
  const newKeyCreateConfirmation =
    firstRunRecommendedModelKeyCreation?.confirmation_panel;
  const newKeyCreatePreflight =
    firstRunRecommendedModelKeyCreation?.create_form_preflight;
  const newKeyCreatePreflightChecks = [
    {
      key: "name_present",
      label: t("dashboard.createKeyPreflightName"),
      ready: keyName.trim().length > 0,
      value: keyName.trim() || t("dashboard.createKeyPreflightNameMissing"),
    },
    {
      key: "model_scope_reviewed",
      label: t("dashboard.createKeyPreflightScope"),
      ready: newKeyAllowedModelIds.length > 0,
      value:
        newKeyAllowedModelIds.length > 0
          ? newKeyAllowedModelIds.join(", ")
          : t("dashboard.createKeyPreflightScopeAllModels"),
    },
    {
      key: "limits_reviewed",
      label: t("dashboard.createKeyPreflightLimits"),
      ready:
        newKeyRequestsPerMinute.trim().length > 0 ||
        newKeyMonthlyBudget.trim().length > 0,
      value:
        newKeyRequestsPerMinute.trim().length > 0 ||
        newKeyMonthlyBudget.trim().length > 0
          ? [
              newKeyRequestsPerMinute.trim()
                ? `${newKeyRequestsPerMinute.trim()} RPM`
                : null,
              newKeyMonthlyBudget.trim()
                ? `$${newKeyMonthlyBudget.trim()} / ${newKeyBudgetResetInterval}`
                : null,
            ]
              .filter(Boolean)
              .join(" · ")
          : t("dashboard.createKeyPreflightLimitsDefault"),
    },
    {
      key: "expiration_reviewed",
      label: t("dashboard.createKeyPreflightExpiration"),
      ready: newKeyExpiresAt.trim().length > 0,
      value:
        newKeyExpiresAt.trim() ||
        t("dashboard.createKeyPreflightExpirationDefault"),
    },
    {
      key: "workspace_selected",
      label: t("dashboard.createKeyPreflightWorkspace"),
      ready: newKeyWorkspaceId.trim().length > 0,
      value:
        workspaceOptions.find((workspace) => workspace.id === newKeyWorkspaceId)
          ?.name ?? t("dashboard.createKeyPreflightWorkspaceDefault"),
    },
  ];
  const newKeyCreatePreflightReadyCount = newKeyCreatePreflightChecks.filter(
    (check) => check.ready,
  ).length;
  const formatApiKeyPostCreateStepStatus = (
    step: ApiKeyCreateReceipt["post_create_checklist"]["steps"][number],
  ) => {
    if (step.status === "required_now") {
      return t("dashboard.createKeyReceiptChecklistNow");
    }

    if (step.status === "recommended_next") {
      return t("dashboard.createKeyReceiptChecklistNext");
    }

    return t("dashboard.createKeyReceiptChecklistThen");
  };
  const formatApiKeyPostCreateStepLabel = (
    step: ApiKeyCreateReceipt["post_create_checklist"]["steps"][number],
  ) => {
    if (step.key === "copy_secret") {
      return t("dashboard.createKeyReceiptChecklistCopySecret");
    }

    if (step.key === "test_models") {
      return t("dashboard.createKeyReceiptChecklistTestModels");
    }

    if (step.key === "run_first_chat") {
      return t("dashboard.createKeyReceiptChecklistRunFirstChat");
    }

    if (step.key === "open_playground") {
      return t("dashboard.createKeyReceiptChecklistOpenPlayground");
    }

    return t("dashboard.createKeyReceiptChecklistVerifyUsage");
  };
  const formatApiKeyPostCreateStepDescription = (
    step: ApiKeyCreateReceipt["post_create_checklist"]["steps"][number],
  ) => {
    if (step.key === "copy_secret") {
      return t("dashboard.createKeyReceiptChecklistCopySecretBody");
    }

    if (step.key === "test_models") {
      return t("dashboard.createKeyReceiptChecklistTestModelsBody");
    }

    if (step.key === "run_first_chat") {
      return t("dashboard.createKeyReceiptChecklistRunFirstChatBody");
    }

    if (step.key === "open_playground") {
      return t("dashboard.createKeyReceiptChecklistOpenPlaygroundBody");
    }

    return t("dashboard.createKeyReceiptChecklistVerifyUsageBody");
  };

  function onUseDiscoveredModelForNewKey(modelId: string) {
    setPendingCreateKeyNextModelPreflight(null);
    setSelectedDiscoveryModelId(modelId);
    setNewKeyAllowedModels(modelId);
    setRouterModel(modelId);
    focusApiKeyCreateTarget();
  }

  function onUseRecommendedModelForNewKey(
    model: {
      id: string;
      playground_href: string;
    },
    input?: { preflight?: DashboardPlaygroundFirstSuccessNextModelPreflight },
  ) {
    setPendingCreateKeyNextModelPreflight(input?.preflight ?? null);
    setSelectedDiscoveryModelId(model.id);
    setNewKeyAllowedModels(model.id);
    setRouterModel(model.id);
    focusApiKeyCreateTarget({
      notice: input?.preflight
        ? `${t("dashboard.createKeyNextModelNotice")} ${model.id}`
        : `${t("dashboard.createKeyRecommendedModelNotice")} ${model.id}`,
    });
  }

  function onUseQuickstartModelForNewKey(card: {
    model_id: string;
    name: string;
  }) {
    setPendingCreateKeyNextModelPreflight(null);
    setSelectedDiscoveryModelId(card.model_id);
    setNewKeyAllowedModels(card.model_id);
    setRouterModel(card.model_id);
    focusApiKeyCreateTarget({
      notice: `${t("dashboard.multiModelQuickstartScopedKeyNotice")} ${card.name}`,
    });
  }

  async function onCopyQuickstartRequestBody(card: {
    model_id: string;
    request_body: unknown;
  }) {
    try {
      await navigator.clipboard.writeText(
        JSON.stringify(card.request_body, null, 2),
      );
      setFirstRunQuickstartCopyStatus(
        `${t("dashboard.multiModelQuickstartCopied")} ${card.model_id}`,
      );
    } catch {
      setFirstRunQuickstartCopyStatus(
        t("dashboard.multiModelQuickstartCopyFailed"),
      );
    }
  }

  async function onCopyFirstSuccessGeneration() {
    const generationId =
      latestPlaygroundFirstSuccessEvidence?.generation_id?.trim();

    if (!generationId) {
      setFirstSuccessCopyStatus(
        t("dashboard.playgroundFirstSuccessCopyGenerationMissing"),
      );
      return;
    }

    try {
      await navigator.clipboard.writeText(generationId);
      setFirstSuccessCopyStatus(
        `${t("dashboard.playgroundFirstSuccessGenerationCopied")} ${generationId}`,
      );
    } catch {
      setFirstSuccessCopyStatus(
        t("dashboard.playgroundFirstSuccessGenerationCopyFailed"),
      );
    }
  }

  async function onCopyFirstSuccessNextModelPreflight() {
    try {
      await navigator.clipboard.writeText(
        JSON.stringify(
          {
            ...firstSuccessFollowupPreflight,
            copied_at: new Date().toISOString(),
          },
          null,
          2,
        ),
      );
      setFirstSuccessCopyStatus(
        t("dashboard.playgroundFirstSuccessNextPreflightCopied"),
      );
    } catch {
      setFirstSuccessCopyStatus(
        t("dashboard.playgroundFirstSuccessNextPreflightCopyFailed"),
      );
    }
  }

  async function onCopyChatFirstSuccessEvidence() {
    if (!latestChatFirstSuccessEvidence) {
      setFirstSuccessCopyStatus(t("dashboard.chatFirstSuccessCopyMissing"));
      return;
    }

    try {
      await navigator.clipboard.writeText(
        JSON.stringify(
          {
            chat_first_success_evidence: {
              ...latestChatFirstSuccessEvidence,
              copied_at: new Date().toISOString(),
            },
            readiness_contract:
              firstRunChatSuccessVerification?.object ??
              "personal_onboarding_chat_success_verification",
          },
          null,
          2,
        ),
      );
      setFirstSuccessCopyStatus(t("dashboard.chatFirstSuccessEvidenceCopied"));
    } catch {
      setFirstSuccessCopyStatus(
        t("dashboard.chatFirstSuccessEvidenceCopyFailed"),
      );
    }
  }

  async function onCopyMultiModelReadinessSupportHandoff() {
    const supportHandoff = firstRunMultiModelReadiness?.support_handoff ?? null;

    try {
      await navigator.clipboard.writeText(
        JSON.stringify(
          {
            copied_at: new Date().toISOString(),
            dashboard_selector:
              firstRunMultiModelReadiness?.dashboard_selector ??
              "[data-dashboard-multi-model-readiness]",
            evidence: {
              billing_ledger_found: Boolean(latestPlaygroundLedgerMatch),
              generation_id:
                latestPlaygroundFirstSuccessEvidence?.generation_id ?? null,
              latest_source: multiModelReadinessLatestSourceLabel,
              model: latestPlaygroundFirstSuccessEvidence?.model ?? null,
              usage_found: Boolean(latestPlaygroundUsageMatch),
            },
            evidence_policy:
              firstRunMultiModelReadiness?.evidence_policy ?? null,
            latest_evidence_source: latestPlaygroundSecondModelVerified
              ? "second_model_handoff"
              : latestPlaygroundFirstSuccessEvidence?.source?.scope_repair_retry
                ? "scope_repair_retry"
                : latestPlaygroundFirstSuccessEvidence
                  ? "first_model"
                  : (firstRunMultiModelReadiness?.latest_evidence_source ??
                    "none"),
            next_actions: firstRunMultiModelReadiness?.next_actions ?? [],
            object:
              supportHandoff?.copy_object ??
              "personal_onboarding_multi_model_readiness_support_handoff",
            redaction: supportHandoff?.redaction ?? {
              api_key_included: false,
              prompt_included: false,
            },
            status: serverOwnedMultiModelReadinessStatus,
            support_contract: supportHandoff,
            target_verified_models:
              firstRunMultiModelReadiness?.target_verified_models ?? 2,
            verified_models: multiModelReadinessVerifiedCount,
          },
          null,
          2,
        ),
      );
      setFirstSuccessCopyStatus(
        t("dashboard.multiModelReadinessSupportHandoffCopied"),
      );
    } catch {
      setFirstSuccessCopyStatus(
        t("dashboard.multiModelReadinessSupportHandoffCopyFailed"),
      );
    }
  }

  function focusApiKeyCreateTarget(input?: { notice?: string }) {
    setActiveSection("api-keys");
    window.setTimeout(() => {
      document.getElementById("api-key-create")?.scrollIntoView({
        behavior: "smooth",
        block: "center",
      });
    }, 50);
    setCreateKeyTargetNotice(
      input?.notice ?? t("dashboard.createKeyTargetNotice"),
    );
    window.setTimeout(() => keyNameInputRef.current?.focus(), 250);
  }

  async function onSaveWorkspaceBudget(id: string) {
    const updated = await updateWorkspaceBudget({
      data: {
        id,
        monthlyBudgetUsd: workspaceBudgetInputs[id] ?? "",
      },
    });

    if (!updated) {
      return;
    }

    setWorkspaceRows((current) =>
      current.map((workspace) => (workspace.id === id ? updated : workspace)),
    );
    setWorkspaceBudgetInputs((current) => ({
      ...current,
      [id]: updated.monthly_budget_micro_usd
        ? (updated.monthly_budget_micro_usd / 1_000_000).toString()
        : "",
    }));
  }

  async function refreshWorkspaceMemberFacts() {
    const [members, invites] = await Promise.all([
      listWorkspaceMembers(),
      listWorkspaceInvites(),
    ]);
    setWorkspaceMemberRows(members.data);
    setWorkspaceInviteRows(invites.data);
  }

  async function onInviteWorkspaceMember() {
    const email = memberInviteEmail.trim();

    if (!activeWorkspaceId || email.length === 0) {
      setMemberActionStatus(
        locale.startsWith("zh") ? "请输入成员邮箱。" : "Enter a member email.",
      );
      return;
    }

    setMemberActionBusy("invite");
    setMemberActionStatus(null);

    try {
      const result = await inviteWorkspaceMember({
        data: {
          email,
          role: memberInviteRole,
          workspaceId: activeWorkspaceId,
        },
      });
      await refreshWorkspaceMemberFacts();
      setMemberInviteEmail("");
      setMemberActionStatus(
        result.delivery === "sent"
          ? locale.startsWith("zh")
            ? "邀请邮件已发送。"
            : "Invitation email sent."
          : locale.startsWith("zh")
            ? "邀请已排队，将在邮件服务恢复后重试。"
            : "Invitation queued and will retry when email delivery recovers.",
      );
    } catch (error) {
      setMemberActionStatus(
        error instanceof Error
          ? error.message
          : locale.startsWith("zh")
            ? "成员邀请失败。"
            : "Failed to invite member.",
      );
    } finally {
      setMemberActionBusy(null);
    }
  }

  async function onRemoveWorkspaceMember(memberUserId: string) {
    if (!activeWorkspaceId) {
      return;
    }

    setMemberActionBusy(`remove:${memberUserId}`);
    setMemberActionStatus(null);

    try {
      await removeWorkspaceMember({
        data: { memberUserId, workspaceId: activeWorkspaceId },
      });
      await refreshWorkspaceMemberFacts();
      setMemberActionStatus(
        locale.startsWith("zh") ? "成员已移除。" : "Member removed.",
      );
    } catch (error) {
      setMemberActionStatus(
        error instanceof Error
          ? error.message
          : locale.startsWith("zh")
            ? "移除成员失败。"
            : "Failed to remove member.",
      );
    } finally {
      setMemberActionBusy(null);
    }
  }

  async function onUpdateWorkspaceMemberRole(
    memberUserId: string,
    role: WorkspaceAssignableRole,
  ) {
    if (!activeWorkspaceId) {
      return;
    }

    setMemberActionBusy(`role:${memberUserId}`);
    setMemberActionStatus(null);

    try {
      await updateWorkspaceMemberRole({
        data: { memberUserId, role, workspaceId: activeWorkspaceId },
      });
      await refreshWorkspaceMemberFacts();
      setMemberActionStatus(
        locale.startsWith("zh") ? "成员角色已更新。" : "Member role updated.",
      );
    } catch (error) {
      setMemberActionStatus(
        error instanceof Error
          ? error.message
          : locale.startsWith("zh")
            ? "更新成员角色失败。"
            : "Failed to update member role.",
      );
    } finally {
      setMemberActionBusy(null);
    }
  }

  async function onCancelWorkspaceInvite(inviteId: string) {
    if (!activeWorkspaceId) {
      return;
    }

    setMemberActionBusy(`cancel:${inviteId}`);
    setMemberActionStatus(null);

    try {
      await cancelWorkspaceInvite({
        data: { inviteId, workspaceId: activeWorkspaceId },
      });
      await refreshWorkspaceMemberFacts();
      setMemberActionStatus(
        locale.startsWith("zh") ? "邀请已取消。" : "Invite canceled.",
      );
    } catch (error) {
      setMemberActionStatus(
        error instanceof Error
          ? error.message
          : locale.startsWith("zh")
            ? "取消邀请失败。"
            : "Failed to cancel invite.",
      );
    } finally {
      setMemberActionBusy(null);
    }
  }

  async function refreshPersonalOnboardingReadiness() {
    setPersonalOnboardingReadinessRefreshStatus("pending");

    try {
      const response = await fetch("/api/onboarding/readiness", {
        method: "GET",
        headers: { accept: "application/json" },
      });
      const payload = await readJsonResponse(response);

      if (!response.ok || !isPersonalOnboardingReadinessPayload(payload)) {
        setPersonalOnboardingReadinessRefreshStatus("failed");
        return false;
      }

      setPersonalOnboardingReadiness(payload);
      setPersonalOnboardingReadinessRefreshStatus("ready");
      return true;
    } catch {
      setPersonalOnboardingReadinessRefreshStatus("failed");
      return false;
    }
  }

  async function onCreateKey() {
    setIsCreating(true);
    setCreateKeyError(null);
    setCreateKeyFailureDiagnostic(null);
    setCreateKeyFailureDiagnosticCopyStatus(null);
    setCreateKeyFailureSupportStatus(null);
    let createWorkspaceId = newKeyWorkspaceId || defaultWorkspaceId;
    let createKeyFailurePayload: unknown = null;

    try {
      if (!createWorkspaceId) {
        const readinessResponse = await fetch(
          withWorkspaceId("/api/keys", activeWorkspaceId),
          {
            headers: { accept: "application/json" },
            method: "GET",
          },
        );
        const readinessPayload = await readJsonResponse(readinessResponse);

        if (!readinessResponse.ok) {
          createKeyFailurePayload = readinessPayload;
          throw new Error(
            readApiKeyCreateError(
              readinessPayload,
              t("dashboard.createKeyFailedWorkspace"),
            ),
          );
        }

        if (!isApiKeyReadinessPayload(readinessPayload)) {
          throw new Error(t("dashboard.createKeyUnexpectedResponse"));
        }

        createWorkspaceId = readinessPayload.default_workspace.id;
        setApiKeyLimitSummary(readinessPayload.key_limit_summary ?? null);
        setApiKeyLimitSupport(readinessPayload.key_limit_support ?? null);
        setApiKeyProductionReadinessGate(
          readinessPayload.production_readiness_gate ?? null,
        );
        setNewKeyWorkspaceId(createWorkspaceId);
      }

      const response = await fetch("/api/keys", {
        body: JSON.stringify({
          allowedModels: newKeyAllowedModels,
          budgetResetInterval: newKeyBudgetResetInterval,
          canManageKeys: newKeyCanManageKeys,
          expiresAt: readDateTimeInput(newKeyExpiresAt),
          includeByokUsageInLimits: newKeyIncludeByokUsageInLimits,
          monthlyBudgetUsd: newKeyMonthlyBudget,
          name: keyName,
          requestsPerMinute: newKeyRequestsPerMinute,
          tokensPerMinute: newKeyTokensPerMinute,
          workspaceId: createWorkspaceId || null,
        }),
        headers: { "content-type": "application/json" },
        method: "POST",
      });
      const payload = await readJsonResponse(response);

      if (!response.ok) {
        createKeyFailurePayload = payload;
        throw new Error(
          readApiKeyCreateError(
            payload,
            t("dashboard.createKeyFailedWorkspace"),
          ),
        );
      }

      if (hasApiKeyError(payload)) {
        throw new Error(
          readApiKeyCreateError(payload, t("dashboard.createKeyFailed")),
        );
      }

      if (!isApiKeyCreatePayload(payload)) {
        throw new Error(t("dashboard.createKeyUnexpectedResponse"));
      }

      const created = payload;

      setKeys((current) => [
        {
          id: created.id,
          hash: created.hash,
          name: created.name,
          keyPrefix: created.keyPrefix,
          keyLast4: created.keyLast4,
          allowedModels: created.allowedModels,
          budgetResetInterval: created.budgetResetInterval,
          canManageKeys: created.canManageKeys,
          creatorUserId: created.creatorUserId,
          includeByokUsageInLimits: created.includeByokUsageInLimits,
          ioLoggingId: created.ioLoggingId,
          monthlyBudgetMicroUsd: created.monthlyBudgetMicroUsd,
          budgetExhausted: false,
          budgetRemainingMicroUsd: created.monthlyBudgetMicroUsd,
          budgetUsedMicroUsd: 0,
          budgetKnownUsedMicroUsd: 0,
          unknownCostRequests: 0,
          requestsPerMinute: created.requestsPerMinute,
          tokensPerMinute: created.tokensPerMinute,
          createdAt: created.createdAt,
          disabledAt: created.disabledAt,
          expiresAt: created.expiresAt,
          lastUsedAt: null,
          workspaceId: created.workspaceId,
        },
        ...current,
      ]);
      setWorkspaceInputs((current) => ({
        ...current,
        [created.id]: created.workspaceId ?? "",
      }));
      setAllowedModelInputs((current) => ({
        ...current,
        [created.id]: created.allowedModels ?? "",
      }));
      setRequestsPerMinuteInputs((current) => ({
        ...current,
        [created.id]: created.requestsPerMinute?.toString() ?? "",
      }));
      setMonthlyBudgetInputs((current) => ({
        ...current,
        [created.id]: created.monthlyBudgetMicroUsd
          ? (created.monthlyBudgetMicroUsd / 1_000_000).toString()
          : "",
      }));
      setBudgetResetInputs((current) => ({
        ...current,
        [created.id]: created.budgetResetInterval ?? "monthly",
      }));
      setExpiresAtInputs((current) => ({
        ...current,
        [created.id]: formatDateTimeInput(created.expiresAt),
      }));
      setCanManageKeyInputs((current) => ({
        ...current,
        [created.id]: created.canManageKeys,
      }));
      setIncludeByokUsageInputs((current) => ({
        ...current,
        [created.id]: created.includeByokUsageInLimits !== false,
      }));
      setNewKey(created.plaintextKey ?? null);
      setNewKeyCopyStatus(null);
      setNewKeyCreateReceipt(readApiKeyCreateReceipt(payload));
      setCreatedKeyNextModelPreflight(
        pendingCreateKeyNextModelPreflight
          ? {
              ...pendingCreateKeyNextModelPreflight,
              created_api_key: {
                id: created.id,
                last4: created.keyLast4,
                name: created.name,
              },
              key_scope: {
                ...pendingCreateKeyNextModelPreflight.key_scope,
                allowed_key_id: created.id,
                allowed_key_last4: created.keyLast4,
                allowed_key_name: created.name,
                recommendation: "active_key_allows_model",
                status: "allowed",
              },
              status: pendingCreateKeyNextModelPreflight.smoke_estimate
                .wallet_covers
                ? "ready"
                : "needs_credits",
            }
          : null,
      );
      setNewKeyModelsProbeReceipt(null);
      setNewKeyFirstChatReceipt(null);
      setNewKeyModelsProbeCopyStatus(null);
      setNewKeyModelsProbeSupportStatus(null);
      setNewKeyAuthenticatedSmokeSupportStatus(null);
      setKeyName("Default key");
      setNewKeyAllowedModels("");
      setNewKeyRequestsPerMinute("");
      setNewKeyMonthlyBudget("");
      setNewKeyBudgetResetInterval("monthly");
      setNewKeyExpiresAt("");
      setNewKeyExpirationPreset("");
      setNewKeyCanManageKeys(false);
      setNewKeyIncludeByokUsageInLimits(true);
      setNewKeyWorkspaceId(createWorkspaceId || defaultWorkspaceId);
      setPendingCreateKeyNextModelPreflight(null);
      setCreateKeyFailureDiagnostic(null);
      setCreateKeyFailureDiagnosticCopyStatus(null);
      setCreateKeyFailureSupportStatus(null);
      await refreshPersonalOnboardingReadiness();
    } catch (error) {
      const message =
        error instanceof Error ? error.message : t("dashboard.createKeyRetry");

      setCreateKeyError(message);
      setNewKeyCreateReceipt(null);
      setNewKeyModelsProbeReceipt(null);
      setNewKeyFirstChatReceipt(null);
      setNewKeyModelsProbeCopyStatus(null);
      setNewKeyModelsProbeSupportStatus(null);
      setNewKeyAuthenticatedSmokeSupportStatus(null);
      setCreateKeyFailureDiagnostic(
        buildApiKeyCreateFailureDiagnostic({
          allowedModels: newKeyAllowedModels,
          budgetResetInterval: newKeyBudgetResetInterval,
          canManageKeys: newKeyCanManageKeys,
          error: message,
          expiresAt: newKeyExpiresAt,
          includeByokUsageInLimits: newKeyIncludeByokUsageInLimits,
          keyName,
          monthlyBudgetUsd: newKeyMonthlyBudget,
          requestsPerMinute: newKeyRequestsPerMinute,
          tokensPerMinute: newKeyTokensPerMinute,
          serverDiagnostic: readApiKeyCreateSupportDiagnostic(
            createKeyFailurePayload,
          ),
          workspaceId: createWorkspaceId || newKeyWorkspaceId || null,
          workspaces: workspaceOptions,
          t,
        }),
      );
    } finally {
      setIsCreating(false);
    }
  }

  // Management keys are real API keys with canManageKeys=true. Create through the
  // same /api/keys endpoint so they persist and show up in the list (the
  // section previously generated a throwaway random string client-side).
  async function onCreateManagementKey() {
    const name = mgmtKeyName.trim();
    if (!name) {
      return;
    }
    setMgmtKeyError(null);
    setMgmtKeyCreating(true);
    try {
      const response = await fetch("/api/keys", {
        body: JSON.stringify({
          canManageKeys: true,
          name,
          workspaceId: activeWorkspaceId,
        }),
        headers: { "content-type": "application/json" },
        method: "POST",
      });
      const payload = await readJsonResponse(response);

      if (
        !response.ok ||
        hasApiKeyError(payload) ||
        !isApiKeyCreatePayload(payload)
      ) {
        throw new Error(
          readApiKeyCreateError(payload, t("dashboard.createKeyFailed")),
        );
      }

      const created = payload;
      setKeys((current) => [
        {
          id: created.id,
          hash: created.hash,
          name: created.name,
          keyPrefix: created.keyPrefix,
          keyLast4: created.keyLast4,
          allowedModels: created.allowedModels,
          budgetResetInterval: created.budgetResetInterval,
          canManageKeys: created.canManageKeys,
          creatorUserId: created.creatorUserId,
          includeByokUsageInLimits: created.includeByokUsageInLimits,
          ioLoggingId: created.ioLoggingId,
          monthlyBudgetMicroUsd: created.monthlyBudgetMicroUsd,
          budgetExhausted: false,
          budgetRemainingMicroUsd: created.monthlyBudgetMicroUsd,
          budgetUsedMicroUsd: 0,
          budgetKnownUsedMicroUsd: 0,
          unknownCostRequests: 0,
          requestsPerMinute: created.requestsPerMinute,
          tokensPerMinute: created.tokensPerMinute,
          createdAt: created.createdAt,
          disabledAt: created.disabledAt,
          expiresAt: created.expiresAt,
          lastUsedAt: null,
          workspaceId: created.workspaceId,
        },
        ...current,
      ]);
      setMgmtKeyCreated(created.plaintextKey ?? null);
    } catch (error) {
      setMgmtKeyError(
        error instanceof Error ? error.message : t("dashboard.createKeyRetry"),
      );
    } finally {
      setMgmtKeyCreating(false);
    }
  }

  async function onSaveWorkspaceSettings() {
    if (!activeWorkspace) {
      return;
    }
    const name = wsSettingsName.trim();
    if (!name) {
      return;
    }
    setWsSettingsSaving(true);
    setWsSettingsSaved(false);
    setWsSettingsError("");
    try {
      const updated = await updateWorkspace({
        data: { id: activeWorkspace.id, name },
      });
      setWorkspaceRows((current) =>
        current.map((w) => (w.id === updated.id ? updated : w)),
      );
      setWsSettingsSaved(true);
    } catch {
      setWsSettingsError(t("workspaceUi.saveError"));
    } finally {
      setWsSettingsSaving(false);
    }
  }

  async function onSubmitApiKeyLimitReadinessReview() {
    setIsSubmittingApiKeyLimitReview(true);
    setApiKeyLimitReviewStatus(null);

    try {
      const readinessReviewRequest =
        displayedApiKeyProductionReadinessGate.readiness_review_request;
      const readinessReviewBodyTemplate = readinessReviewRequest.body_template;
      const response = await fetch(readinessReviewRequest.endpoint, {
        body: JSON.stringify({
          ...readinessReviewBodyTemplate,
          evidence_hrefs: Array.from(
            new Set([
              ...readinessReviewBodyTemplate.evidence_hrefs,
              ...displayedApiKeyLimitSupport.evidence_hrefs,
            ]),
          ),
          key_limit_summary:
            readinessReviewBodyTemplate.key_limit_summary ??
            displayedApiKeyLimitSummary,
          key_limit_support:
            readinessReviewBodyTemplate.key_limit_support ??
            displayedApiKeyLimitSupport,
        }),
        headers: {
          accept: "application/json",
          "content-type": "application/json",
        },
        method: readinessReviewRequest.method,
      });
      const payload = await readJsonResponse(response);

      if (!response.ok) {
        throw new Error(
          readApiKeyCreateError(payload, "Support review failed"),
        );
      }

      setApiKeyLimitReviewStatus(t("dashboard.apiKeyLimitReviewSubmitted"));
    } catch (error) {
      setApiKeyLimitReviewStatus(
        error instanceof Error
          ? error.message
          : t("dashboard.apiKeyLimitReviewFailed"),
      );
    } finally {
      setIsSubmittingApiKeyLimitReview(false);
    }
  }

  async function onTestNewKeyModels() {
    if (!newKey || !newKeyCreateReceipt) {
      return;
    }

    setIsTestingNewKeyModels(true);
    setNewKeyModelsProbeCopyStatus(null);
    setNewKeyModelsProbeSupportStatus(null);
    setNewKeyAuthenticatedSmokeSupportStatus(null);

    try {
      const response = await fetch(newKeyCreateReceipt.browser_probe.endpoint, {
        headers: {
          accept: "application/json",
          authorization: `Bearer ${newKey}`,
        },
        method: newKeyCreateReceipt.browser_probe.method,
      });
      const payload = await readJsonResponse(response);

      setNewKeyModelsProbeReceipt(
        buildApiKeyModelsProbeReceipt({
          apiKeyId: newKeyCreateReceipt.api_key_id,
          endpoint: newKeyCreateReceipt.browser_probe.endpoint,
          keyLast4: newKeyCreateReceipt.key_last4,
          payload,
          response,
        }),
      );
    } catch (error) {
      setNewKeyModelsProbeReceipt(
        buildApiKeyModelsProbeReceipt({
          apiKeyId: newKeyCreateReceipt.api_key_id,
          endpoint: newKeyCreateReceipt.browser_probe.endpoint,
          error,
          keyLast4: newKeyCreateReceipt.key_last4,
        }),
      );
    } finally {
      setIsTestingNewKeyModels(false);
    }
  }

  async function onTestNewKeyFirstChat() {
    if (!newKey || !newKeyCreateReceipt) {
      return;
    }

    setIsTestingNewKeyFirstChat(true);
    setNewKeyAuthenticatedSmokeSupportStatus(null);

    try {
      const firstChatRequest = newKeyCreateReceipt.first_chat_request;
      const response = await fetch(firstChatRequest.endpoint, {
        body: JSON.stringify(firstChatRequest.request_body),
        headers: {
          accept: "application/json",
          authorization: `Bearer ${newKey}`,
          "content-type": "application/json",
        },
        method: firstChatRequest.method,
      });
      const payload = await readJsonResponse(response);

      setNewKeyFirstChatReceipt(
        buildApiKeyFirstChatReceipt({
          request: firstChatRequest,
          payload,
          response,
        }),
      );
    } catch (error) {
      setNewKeyFirstChatReceipt(
        buildApiKeyFirstChatReceipt({
          request: newKeyCreateReceipt.first_chat_request,
          error,
        }),
      );
    } finally {
      setIsTestingNewKeyFirstChat(false);
    }
  }

  async function onCopyNewKeyModelsProbeReceipt() {
    if (!newKeyModelsProbeReceipt) {
      return;
    }

    try {
      await navigator.clipboard.writeText(
        JSON.stringify(newKeyModelsProbeReceipt, null, 2),
      );
      setNewKeyModelsProbeCopyStatus(
        t("dashboard.createKeyReceiptProbeCopied"),
      );
    } catch {
      setNewKeyModelsProbeCopyStatus(
        t("dashboard.createKeyReceiptProbeCopyFailed"),
      );
    }
  }

  async function onSubmitNewKeyModelsProbeReceipt() {
    if (!newKeyModelsProbeReceipt) {
      return;
    }

    setIsSubmittingNewKeyModelsProbeSupport(true);
    setNewKeyModelsProbeSupportStatus(null);

    try {
      const supportRequest =
        newKeyCreateReceipt?.support_handoff.models_probe_failure_request;
      const supportBodyTemplate =
        supportRequest?.body_template ??
        ({
          action: "record_api_key_models_probe_failure",
          evidence_hrefs: [
            "/dashboard#api-keys",
            newKeyModelsProbeReceipt.endpoint,
          ],
          operator_note:
            "Dashboard API key /v1/models probe result submitted without plaintext secret.",
        } satisfies NonNullable<
          ApiKeyCreateReceipt["support_handoff"]["models_probe_failure_request"]
        >["body_template"]);
      const response = await fetch(
        supportRequest?.endpoint ?? "/api/billing/support-tickets",
        {
          body: JSON.stringify({
            ...supportBodyTemplate,
            evidence_hrefs: Array.from(
              new Set([
                ...supportBodyTemplate.evidence_hrefs,
                newKeyModelsProbeReceipt.endpoint,
              ]),
            ),
            probe_receipt: newKeyModelsProbeReceipt,
          }),
          headers: { "content-type": "application/json" },
          method: supportRequest?.method ?? "POST",
        },
      );

      if (!response.ok) {
        throw new Error(t("dashboard.createKeyReceiptProbeSupportFailed"));
      }

      setNewKeyModelsProbeSupportStatus(
        t("dashboard.createKeyReceiptProbeSupportSubmitted"),
      );
    } catch {
      setNewKeyModelsProbeSupportStatus(
        t("dashboard.createKeyReceiptProbeSupportFailed"),
      );
    } finally {
      setIsSubmittingNewKeyModelsProbeSupport(false);
    }
  }

  async function onSubmitNewKeyAuthenticatedSmokeResult() {
    if (!newKeyCreateReceipt) {
      return;
    }

    setIsSubmittingNewKeyAuthenticatedSmokeSupport(true);
    setNewKeyAuthenticatedSmokeSupportStatus(null);

    try {
      const smokeResult = buildApiKeyAuthenticatedSmokeResult({
        createReceipt: newKeyCreateReceipt,
        firstChatReceipt: newKeyFirstChatReceipt,
        probeReceipt: newKeyModelsProbeReceipt,
      });
      const productionEvidenceRequest =
        displayedApiKeyProductionReadinessGate.models_probe_evidence_request;
      const productionEvidenceBodyTemplate =
        productionEvidenceRequest.body_template;
      const response = await fetch(productionEvidenceRequest.endpoint, {
        body: JSON.stringify({
          ...productionEvidenceBodyTemplate,
          evidence_hrefs: Array.from(
            new Set([
              ...productionEvidenceBodyTemplate.evidence_hrefs,
              ...smokeResult.evidence_hrefs,
            ]),
          ),
          smoke_result: smokeResult,
        }),
        headers: { "content-type": "application/json" },
        method: productionEvidenceRequest.method,
      });

      if (!response.ok) {
        throw new Error(t("dashboard.createKeyReceiptSmokeSupportFailed"));
      }

      setNewKeyAuthenticatedSmokeSupportStatus(
        t("dashboard.createKeyReceiptSmokeSupportSubmitted"),
      );
      const readinessResponse = await fetch(
        withWorkspaceId("/api/keys", activeWorkspaceId),
        {
          headers: { accept: "application/json" },
          method: "GET",
        },
      );
      const readinessPayload = await readJsonResponse(readinessResponse);

      if (readinessResponse.ok && isApiKeyReadinessPayload(readinessPayload)) {
        setApiKeyLimitSummary(readinessPayload.key_limit_summary ?? null);
        setApiKeyLimitSupport(readinessPayload.key_limit_support ?? null);
        setApiKeyProductionReadinessGate(
          readinessPayload.production_readiness_gate ?? null,
        );
      }
    } catch {
      setNewKeyAuthenticatedSmokeSupportStatus(
        t("dashboard.createKeyReceiptSmokeSupportFailed"),
      );
    } finally {
      setIsSubmittingNewKeyAuthenticatedSmokeSupport(false);
    }
  }

  async function onCopyCreateKeyFailureDiagnostic() {
    if (!createKeyFailureDiagnostic) {
      return;
    }

    try {
      await navigator.clipboard.writeText(
        JSON.stringify(createKeyFailureDiagnostic, null, 2),
      );
      setCreateKeyFailureDiagnosticCopyStatus(
        t("dashboard.createKeyFailureDiagnosticCopied"),
      );
    } catch {
      setCreateKeyFailureDiagnosticCopyStatus(
        t("dashboard.createKeyFailureDiagnosticCopyFailed"),
      );
    }
  }

  async function onSubmitCreateKeyFailureDiagnostic() {
    if (!createKeyFailureDiagnostic) {
      return;
    }

    setIsSubmittingCreateKeyFailureSupport(true);
    setCreateKeyFailureSupportStatus(null);

    try {
      const response = await fetch("/api/billing/support-tickets", {
        body: JSON.stringify({
          action: "record_api_key_create_failure",
          diagnostic: createKeyFailureDiagnostic,
          evidence_hrefs: ["/dashboard#api-keys", "/api/keys"],
          operator_note:
            "Dashboard API key creation failed; user submitted support diagnostic.",
        }),
        headers: { "content-type": "application/json" },
        method: "POST",
      });

      if (!response.ok) {
        throw new Error(t("dashboard.createKeyFailureSupportFailed"));
      }

      const receipt = await readJsonResponse(response);
      const retryGuidance = readApiKeyCreateFailureRetryGuidance(receipt);
      setCreateKeyFailureSupportStatus(
        retryGuidance
          ? `${t("dashboard.createKeyFailureSupportSubmitted")} ${retryGuidance}`
          : t("dashboard.createKeyFailureSupportSubmitted"),
      );
    } catch {
      setCreateKeyFailureSupportStatus(
        t("dashboard.createKeyFailureSupportFailed"),
      );
    } finally {
      setIsSubmittingCreateKeyFailureSupport(false);
    }
  }

  async function onRevokeKey(id: string) {
    if (!window.confirm(t("dashboard.keysRevokeConfirm"))) {
      return;
    }

    const response = await fetch("/api/keys", {
      body: JSON.stringify({ id, workspaceId: activeWorkspaceId }),
      headers: { "content-type": "application/json" },
      method: "DELETE",
    });

    if (response.ok) {
      setKeys((current) => current.filter((key) => key.id !== id));
      setAllowedModelInputs((current) => {
        const next = { ...current };
        delete next[id];
        return next;
      });
      setRequestsPerMinuteInputs((current) => {
        const next = { ...current };
        delete next[id];
        return next;
      });
      setMonthlyBudgetInputs((current) => {
        const next = { ...current };
        delete next[id];
        return next;
      });
      setBudgetResetInputs((current) => {
        const next = { ...current };
        delete next[id];
        return next;
      });
      setExpiresAtInputs((current) => {
        const next = { ...current };
        delete next[id];
        return next;
      });
      setCanManageKeyInputs((current) => {
        const next = { ...current };
        delete next[id];
        return next;
      });
      setIncludeByokUsageInputs((current) => {
        const next = { ...current };
        delete next[id];
        return next;
      });
      setBillingKeyRemediationPendingIds((current) =>
        current.filter((pendingId) => pendingId !== id),
      );
      setWorkspaceInputs((current) => {
        const next = { ...current };
        delete next[id];
        return next;
      });
    }
  }

  async function onSaveKeyControls(id: string) {
    const target = keys.find((key) => key.id === id);
    if (!target || getKeyLifecycleState(target).kind !== "active") {
      return;
    }

    setKeyControlsSavingId(id);
    const allowedModels = allowedModelInputs[id] ?? "";
    try {
      const response = await fetch("/api/keys", {
        body: JSON.stringify({
          allowedModels,
          budgetResetInterval: budgetResetInputs[id] ?? "monthly",
          canManageKeys: canManageKeyInputs[id] === true,
          expiresAt: readDateTimeInput(expiresAtInputs[id] ?? ""),
          id,
          includeByokUsageInLimits: includeByokUsageInputs[id] !== false,
          monthlyBudgetUsd: monthlyBudgetInputs[id] ?? "",
          requestsPerMinute: requestsPerMinuteInputs[id] ?? "",
          tokensPerMinute: tokensPerMinuteInputs[id] ?? "",
          workspaceId: activeWorkspaceId,
        }),
        headers: { "content-type": "application/json" },
        method: "PATCH",
      });
      const result = await response.json();

      if (!response.ok) {
        return;
      }

      setKeys((current) =>
        current.map((key) =>
          key.id === id
            ? {
                ...key,
                allowedModels: result.allowedModels,
                budgetResetInterval: result.budgetResetInterval,
                canManageKeys: result.canManageKeys,
                expiresAt: result.expiresAt,
                includeByokUsageInLimits: result.includeByokUsageInLimits,
                monthlyBudgetMicroUsd: result.monthlyBudgetMicroUsd,
                ...deriveUpdatedKeyBudgetState(
                  key,
                  result.monthlyBudgetMicroUsd,
                ),
                requestsPerMinute: result.requestsPerMinute,
                tokensPerMinute: result.tokensPerMinute,
                workspaceId: result.workspaceId,
              }
            : key,
        ),
      );
      setAllowedModelInputs((current) => ({
        ...current,
        [id]: result.allowedModels ?? "",
      }));
      setRequestsPerMinuteInputs((current) => ({
        ...current,
        [id]: result.requestsPerMinute?.toString() ?? "",
      }));
      setTokensPerMinuteInputs((current) => ({
        ...current,
        [id]: result.tokensPerMinute?.toString() ?? "",
      }));
      setMonthlyBudgetInputs((current) => ({
        ...current,
        [id]: result.monthlyBudgetMicroUsd
          ? (result.monthlyBudgetMicroUsd / 1_000_000).toString()
          : "",
      }));
      setBudgetResetInputs((current) => ({
        ...current,
        [id]: result.budgetResetInterval ?? "monthly",
      }));
      setExpiresAtInputs((current) => ({
        ...current,
        [id]: formatDateTimeInput(result.expiresAt),
      }));
      setCanManageKeyInputs((current) => ({
        ...current,
        [id]: result.canManageKeys,
      }));
      setIncludeByokUsageInputs((current) => ({
        ...current,
        [id]: result.includeByokUsageInLimits !== false,
      }));
      setWorkspaceInputs((current) => ({
        ...current,
        [id]: result.workspaceId ?? "",
      }));
      setLastKeyScopeUpdateReceipt(readApiKeyScopeUpdateReceipt(result));
      if (scopeRepairRequest?.target_key_id === id) {
        setScopeRepairRequest((current) =>
          current ? { ...current, status: "saved" } : current,
        );
      }
      setBillingKeyRemediationPendingIds((current) =>
        current.filter((pendingId) => pendingId !== id),
      );
    } finally {
      setKeyControlsSavingId(null);
    }
  }

  async function onToggleKeyDisabled(id: string, disabled: boolean) {
    const response = await fetch("/api/keys", {
      body: JSON.stringify({ disabled, id, workspaceId: activeWorkspaceId }),
      headers: { "content-type": "application/json" },
      method: "PATCH",
    });
    const result = await response.json();

    if (response.ok) {
      setKeys((current) =>
        current.map((key) =>
          key.id === id ? { ...key, disabledAt: result.disabledAt } : key,
        ),
      );
    }
  }

  async function fetchLogs(page = 1) {
    const requestId = ++logRequestSequence.current;
    setLogLoading(true);
    setLogError("");
    try {
      const params = new URLSearchParams({ limit: "20", page: String(page) });
      if (logFrom) params.set("from", logFrom);
      if (logTo) params.set("to", logTo);
      if (logProvider) params.set("provider", logProvider);
      if (activeSection === "workspace-logs")
        params.set("workspace", activeWorkspaceId);
      const response = await fetch(
        `/api/activity/events?${params.toString()}`,
        {
          credentials: "include",
        },
      );
      if (!response.ok) throw new Error("Unable to load logs");
      const data = await response.json();
      if (requestId !== logRequestSequence.current) return;
      setLogRows(data.rows ?? []);
      setLogPage(data.page ?? page);
      setLogTotal(data.total ?? 0);
      setLogHasMore(Boolean(data.hasMore));
      setLogLoaded(true);
    } catch {
      if (requestId === logRequestSequence.current)
        setLogError(t("workspaceUi.logsLoadError"));
    } finally {
      if (requestId === logRequestSequence.current) setLogLoading(false);
    }
  }

  async function fetchTransactions(offset = 0) {
    setTxLoading(true);
    try {
      const data = await listCreditLedgerPage({
        data: { limit: TX_PAGE_SIZE, offset },
      });
      setTxRows(data.data.map(toCreditLedgerDisplayRow));
      setTxOffset(data.offset);
      setTxTotal(data.total);
      setTxHasMore(data.has_more);
      setTxLoaded(true);
    } finally {
      setTxLoading(false);
    }
  }

  async function onCheckout(amountUsd = 10) {
    setCheckoutStatus(t("billing.checkoutStarting"));
    const response = await fetch("/api/billing/checkout", {
      body: JSON.stringify({ amountUsd }),
      headers: { "content-type": "application/json" },
      method: "POST",
    });
    const result = await response.json();

    if (response.ok && result.url) {
      window.location.href = result.url;
      return;
    }

    setCheckoutStatus(
      result.error?.message ?? result.error ?? t("billing.checkoutFailed"),
    );
  }

  async function onPaymentMethodSetup() {
    setCheckoutStatus(t("billing.paymentMethodSetupStarting"));
    const response = await fetch("/api/billing/payment-method/setup", {
      method: "POST",
    });
    const result = await response.json();

    if (response.ok && result.url) {
      window.location.href = result.url;
      return;
    }

    setCheckoutStatus(
      result.error?.message ??
        result.error ??
        t("billing.paymentMethodSetupFailed"),
    );
  }

  async function onAttemptAutoTopUp() {
    setCheckoutStatus(t("billing.autoTopUpRetrying"));
    const response = await fetch("/api/billing/auto-top-up/attempt", {
      method: "POST",
    });
    const result = await response.json();

    if (result.status === "succeeded") {
      await router.invalidate();
      setCheckoutStatus(
        `${t("billing.autoTopUpRetrySucceeded")}: ${formatUsdFromMicro(result.amountMicroUsd)} · ${t(
          "dashboard.billingOpsSnapshotRefreshed",
        )}`,
      );
      return;
    }

    if (result.status === "pending_credit") {
      await router.invalidate();
      setCheckoutStatus(t("billing.paymentPendingCredit"));
      return;
    }

    if (result.status === "skipped") {
      await router.invalidate();
      setCheckoutStatus(
        `${t("billing.autoTopUpRetrySkipped")}: ${formatAutoTopUpBlocker(
          result.reason,
          t,
        )} · ${t("dashboard.billingOpsSnapshotRefreshed")}`,
      );
      return;
    }

    setCheckoutStatus(
      result.error?.message ??
        result.error ??
        t("billing.autoTopUpRetryFailed"),
    );
  }

  function renderBillingSupportActionControl(action: string, href: string) {
    const label = t(`dashboard.billingSupportAction.${action}`);

    if (action === "retry_auto_top_up") {
      return (
        <Button
          className="h-11 text-sm"
          onClick={onAttemptAutoTopUp}
          type="button"
        >
          {label}
        </Button>
      );
    }

    if (
      action === "setup_payment_method" ||
      action === "review_payment_failure"
    ) {
      return (
        <Button
          className="h-11 text-sm"
          onClick={onPaymentMethodSetup}
          type="button"
        >
          {label}
        </Button>
      );
    }

    if (action === "top_up_credits") {
      return (
        <Button
          className="h-11 text-sm"
          onClick={() => onCheckout(25)}
          type="button"
        >
          {label}
        </Button>
      );
    }

    return (
      <a className="button-link secondary" href={href}>
        {label}
      </a>
    );
  }

  async function onSimulateRouting() {
    const provider: Record<string, unknown> = {
      allow_fallbacks: true,
      ignore: readCsv(routerIgnore),
      only: readCsv(routerOnly),
      order: readCsv(routerOrder),
    };

    if (routerSort) {
      provider.sort = routerSort;
    }

    if (routerMaxInputPrice || routerMaxOutputPrice) {
      provider.max_price = {
        prompt: String(routerMaxInputPrice),
        completion: String(routerMaxOutputPrice),
      };
    }

    const response = await fetch("/api/routing/simulate", {
      body: JSON.stringify({
        model: routerModel,
        provider,
        response_format: routerJson ? { type: "json_object" } : undefined,
        stream: routerStream,
        tools: routerTools ? [{ type: "function" }] : undefined,
      }),
      headers: { "content-type": "application/json" },
      method: "POST",
    });

    setRouterSimulation((await response.json()) as RouterSimulation);
    setRouterDiagnosticCopyStatus(null);
  }

  async function onCopyRoutingDiagnostic() {
    if (!routerSimulation) {
      return;
    }

    const report = buildRoutingDiagnosticReport(routerSimulation);

    try {
      await navigator.clipboard.writeText(report);
      setRouterDiagnosticCopyStatus("Diagnostic copied");
    } catch {
      setRouterDiagnosticCopyStatus("Copy failed");
    }
  }

  async function onCopyBillingInvestigationReport() {
    const report = buildBillingInvestigationReport(billingInvestigation);

    try {
      await navigator.clipboard.writeText(report);
      setBillingInvestigationCopyStatus(t("dashboard.billingOpsReportCopied"));
    } catch {
      setBillingInvestigationCopyStatus(
        t("dashboard.billingOpsReportCopyFailed"),
      );
    }
  }

  async function onCopyBillingKeyAutomationHandoff() {
    const report = buildBillingKeyAutomationHandoff(billingInvestigation);

    try {
      await navigator.clipboard.writeText(report);
      setBillingKeyAutomationHandoffStatus(
        t("dashboard.billingOpsKeyAutomationHandoffCopied"),
      );
    } catch {
      setBillingKeyAutomationHandoffStatus(
        t("dashboard.billingOpsReportCopyFailed"),
      );
    }
  }

  async function onCopyBillingKeyRemediationDryRun() {
    try {
      await navigator.clipboard.writeText(billingKeyRemediationDryRunCurl);
      setBillingKeyRemediationCopyStatus(
        t("dashboard.billingOpsKeyRemediationCopied"),
      );
    } catch {
      setBillingKeyRemediationCopyStatus(
        t("dashboard.billingOpsReportCopyFailed"),
      );
    }
  }

  async function onCopyBillingKeyRemediationApplyCommand() {
    const reviewer = billingKeyRemediationApprovalReviewer.trim();
    const approvalNote = billingKeyRemediationApprovalNote.trim();

    if (!reviewer || !approvalNote) {
      setBillingKeyRemediationApplyCopyStatus(
        t("dashboard.billingOpsKeyRemediationApprovalMissing"),
      );
      return;
    }

    const reviewedApplyBody =
      billingKeyRemediationPreview?.reviewed_apply_request ??
      billingKeyRemediationApplyBody;
    const applyCurl = buildBillingKeyRemediationDryRunCurl({
      ...reviewedApplyBody,
      dry_run: false,
      operator_approval: {
        approval_note: approvalNote,
        approved: true,
        approved_at:
          billingKeyRemediationApprovedAt.trim() || new Date().toISOString(),
        approved_patch_ids: reviewedApplyBody.patch_requests.map(
          (patch) => patch.id,
        ),
        reviewer,
      },
    });

    try {
      await navigator.clipboard.writeText(applyCurl);
      setBillingKeyRemediationApplyCopyStatus(
        t("dashboard.billingOpsKeyRemediationApplyCopied"),
      );
    } catch {
      setBillingKeyRemediationApplyCopyStatus(
        t("dashboard.billingOpsReportCopyFailed"),
      );
    }
  }

  async function onCopyBillingKeyRemediationNextInput() {
    if (!billingKeyRemediationPreview?.automation_next_input) {
      return;
    }

    try {
      await navigator.clipboard.writeText(
        JSON.stringify(
          billingKeyRemediationPreview.automation_next_input,
          null,
          2,
        ),
      );
      setBillingKeyRemediationNextInputCopyStatus(
        t("dashboard.billingOpsKeyRemediationNextInputCopied"),
      );
    } catch {
      setBillingKeyRemediationNextInputCopyStatus(
        t("dashboard.billingOpsReportCopyFailed"),
      );
    }
  }

  async function onLoadBillingKeyRemediationAuditEvidence() {
    setIsLoadingBillingKeyRemediationAuditEvidence(true);
    setBillingKeyRemediationAuditEvidenceStatus(null);

    try {
      const response = await fetch(
        "/api/billing/key-risk-remediation/audit?limit=10&offset=0",
      );
      const evidence =
        (await response.json()) as BillingKeyRemediationAuditEvidence & {
          error?: { message?: string };
        };

      if (!response.ok || evidence.error) {
        setBillingKeyRemediationAuditEvidence(null);
        setBillingKeyRemediationAuditEvidenceStatus(
          evidence.error?.message ?? t("dashboard.billingOpsReportCopyFailed"),
        );
        return;
      }

      setBillingKeyRemediationAuditEvidence(evidence);
      setBillingKeyRemediationAuditEvidenceStatus(
        t("dashboard.billingOpsKeyRemediationAuditEvidenceLoaded"),
      );
    } catch {
      setBillingKeyRemediationAuditEvidence(null);
      setBillingKeyRemediationAuditEvidenceStatus(
        t("dashboard.billingOpsReportCopyFailed"),
      );
    } finally {
      setIsLoadingBillingKeyRemediationAuditEvidence(false);
    }
  }

  async function onCopyBillingKeyRemediationAuditNextInput() {
    if (!billingKeyRemediationAuditEvidence?.automation_next_input) {
      return;
    }

    try {
      await navigator.clipboard.writeText(
        JSON.stringify(
          billingKeyRemediationAuditEvidence.automation_next_input,
          null,
          2,
        ),
      );
      setBillingKeyRemediationAuditEvidenceStatus(
        t("dashboard.billingOpsKeyRemediationAuditNextInputCopied"),
      );
    } catch {
      setBillingKeyRemediationAuditEvidenceStatus(
        t("dashboard.billingOpsReportCopyFailed"),
      );
    }
  }

  async function onPreviewBillingKeyRemediationDryRun() {
    setIsPreviewingBillingKeyRemediation(true);
    setBillingKeyRemediationPreviewStatus(null);
    setBillingKeyRemediationPrefillStatus(null);

    try {
      const response = await fetch("/api/billing/key-risk-remediation", {
        body: JSON.stringify(billingKeyRemediationDryRunBody),
        headers: { "content-type": "application/json" },
        method: "POST",
      });
      const preview =
        (await response.json()) as BillingKeyRemediationPreview & {
          error?: { message?: string };
        };

      if (!response.ok || preview.error) {
        setBillingKeyRemediationPreview(null);
        setBillingKeyRemediationPreviewStatus(
          preview.error?.message ?? t("dashboard.billingOpsReportCopyFailed"),
        );
        return;
      }

      setBillingKeyRemediationPreview(preview);
      setBillingKeyRemediationPreviewStatus(
        t("dashboard.billingOpsKeyRemediationPreviewReady"),
      );
    } catch {
      setBillingKeyRemediationPreview(null);
      setBillingKeyRemediationPreviewStatus(
        t("dashboard.billingOpsReportCopyFailed"),
      );
    } finally {
      setIsPreviewingBillingKeyRemediation(false);
    }
  }

  function onPrefillBillingKeyRemediationPatch(
    result: BillingKeyRemediationPreview["results"][number],
  ) {
    if (!result.recommended_patch) {
      return;
    }

    if (result.recommended_patch.monthlyBudgetUsd !== undefined) {
      setMonthlyBudgetInputs((current) => ({
        ...current,
        [result.id]:
          result.recommended_patch?.monthlyBudgetUsd?.toString() ?? "",
      }));
    }

    if (result.recommended_patch.requestsPerMinute !== undefined) {
      setRequestsPerMinuteInputs((current) => ({
        ...current,
        [result.id]:
          result.recommended_patch?.requestsPerMinute?.toString() ?? "",
      }));
    }

    setBillingKeyRemediationPendingIds((current) =>
      current.includes(result.id) ? current : [...current, result.id],
    );
    setBillingKeyRemediationPrefillStatus(
      t("dashboard.billingOpsKeyRemediationPrefilled"),
    );
  }

  function onPrefillAllBillingKeyRemediationPatches() {
    if (!billingKeyRemediationPreview) {
      return;
    }

    const patchResults = billingKeyRemediationPreview.results.filter(
      (result) => result.recommended_patch,
    );

    if (patchResults.length === 0) {
      return;
    }

    setMonthlyBudgetInputs((current) => {
      const next = { ...current };

      for (const result of patchResults) {
        const monthlyBudgetUsd = result.recommended_patch?.monthlyBudgetUsd;

        if (monthlyBudgetUsd !== undefined) {
          next[result.id] = monthlyBudgetUsd.toString();
        }
      }

      return next;
    });

    setRequestsPerMinuteInputs((current) => {
      const next = { ...current };

      for (const result of patchResults) {
        const requestsPerMinute = result.recommended_patch?.requestsPerMinute;

        if (requestsPerMinute !== undefined) {
          next[result.id] = requestsPerMinute.toString();
        }
      }

      return next;
    });

    setBillingKeyRemediationPendingIds((current) => {
      const next = new Set(current);

      for (const result of patchResults) {
        next.add(result.id);
      }

      return [...next];
    });
    setBillingKeyRemediationPrefillStatus(
      t("dashboard.billingOpsKeyRemediationPrefilledAll"),
    );
  }

  async function onCopyBillingAlertQueueSummary() {
    const report = buildBillingAlertQueueSummary(billingInvestigation);

    try {
      await navigator.clipboard.writeText(report);
      setBillingAlertQueueCopyStatus(t("dashboard.billingOpsAlertQueueCopied"));
    } catch {
      setBillingAlertQueueCopyStatus(t("dashboard.billingOpsReportCopyFailed"));
    }
  }

  async function onCopyBillingReceiptQueueSummary() {
    const report = buildBillingReceiptQueueSummary(billingInvestigation);

    try {
      await navigator.clipboard.writeText(report);
      setBillingReceiptQueueCopyStatus(
        t("dashboard.billingOpsReceiptQueueCopied"),
      );
    } catch {
      setBillingReceiptQueueCopyStatus(
        t("dashboard.billingOpsReportCopyFailed"),
      );
    }
  }

  async function onCopyRuntimeGuardrailTicketHandoff() {
    const report = buildRuntimeGuardrailTicketHandoff(billingInvestigation);

    try {
      await navigator.clipboard.writeText(report);
      setBillingRuntimeGuardrailCopyStatus(
        t("dashboard.billingOpsRuntimeGuardrailCopied"),
      );
    } catch {
      setBillingRuntimeGuardrailCopyStatus(
        t("dashboard.billingOpsReportCopyFailed"),
      );
    }
  }

  const paidUsageSupportQueues =
    buildBillingPaidUsageSupportQueues(billingInvestigation);
  const activePaidUsageSupportQueue =
    billingInvestigation.paid_usage_support_queue;

  async function onCreateByokCredential() {
    setByokError("");
    const response = await fetch("/api/byok", {
      body: JSON.stringify({
        name: byokName,
        provider: byokProvider,
        providerKey: byokProviderKey,
        workspaceId: activeWorkspaceId,
      }),
      headers: { "content-type": "application/json" },
      method: "POST",
    });
    const created = (await response.json()) as ProviderCredential & {
      error?: string;
    };

    if (!response.ok || created.error) {
      setByokError(created.error ?? t("workspaceUi.saveError"));
      return;
    }

    setByokCredentials((current) => [created, ...current]);
    setByokProviderKey("");
  }

  async function onRevokeByokCredential(id: string) {
    const response = await fetch("/api/byok", {
      body: JSON.stringify({ id }),
      headers: { "content-type": "application/json" },
      method: "DELETE",
    });

    if (response.ok) {
      setByokCredentials((current) =>
        current.filter((credential) => credential.id !== id),
      );
    }
  }

  async function onSetPresetStatus(
    id: string,
    status: "active" | "disabled" | "archived",
  ) {
    const response = await fetch(`/api/presets/${encodeURIComponent(id)}`, {
      body: JSON.stringify({ status }),
      headers: { "content-type": "application/json" },
      method: "PATCH",
    });

    if (!response.ok) {
      return;
    }

    await loadPresetPage(presetOffset, presetStatusFilter, presetSearch);
  }

  async function onSetPresetDesignatedVersion(
    id: string,
    designatedVersionId: string,
  ) {
    const response = await fetch(`/api/presets/${encodeURIComponent(id)}`, {
      body: JSON.stringify({ designatedVersionId }),
      headers: { "content-type": "application/json" },
      method: "PATCH",
    });

    if (!response.ok) {
      return;
    }

    const updated = await response.json();
    setPresetRows((current) =>
      current.map((preset) => (preset.id === id ? updated : preset)),
    );
  }

  async function loadPresetPage(
    offset: number,
    status: PresetStatusFilter = presetStatusFilter,
    search: string = presetSearch,
  ) {
    setPresetLoading(true);

    try {
      const params = new URLSearchParams({
        limit: PRESET_PAGE_SIZE.toString(),
        offset: offset.toString(),
      });
      if (status !== "all") {
        params.set("status", status);
      }
      if (search.trim()) {
        params.set("q", search.trim());
      }

      const response = await fetch(`/api/presets?${params.toString()}`);

      if (!response.ok) {
        return;
      }

      const body = (await response.json()) as PresetListResponse;
      setPresetRows(body.data);
      setPresetOffset(body.offset);
      setPresetTotal(body.total);
      setPresetHasMore(body.has_more);
      setSelectedPresetIds([]);
    } finally {
      setPresetLoading(false);
    }
  }

  function onPresetStatusFilterChange(status: PresetStatusFilter) {
    setPresetStatusFilter(status);
    void loadPresetPage(0, status);
  }

  function onTogglePresetSelection(id: string, checked: boolean) {
    setSelectedPresetIds((current) =>
      checked
        ? Array.from(new Set([...current, id]))
        : current.filter((selectedId) => selectedId !== id),
    );
  }

  function onToggleVisiblePresetSelection() {
    const allVisibleSelected =
      visibleArchivablePresetIds.length > 0 &&
      visibleArchivablePresetIds.every((id) => selectedPresetIds.includes(id));

    setSelectedPresetIds((current) =>
      allVisibleSelected
        ? current.filter((id) => !visibleArchivablePresetIds.includes(id))
        : Array.from(new Set([...current, ...visibleArchivablePresetIds])),
    );
  }

  async function onArchiveSelectedPresets() {
    if (selectedPresetIds.length === 0) {
      return;
    }

    const response = await fetch("/api/presets", {
      body: JSON.stringify({ ids: selectedPresetIds }),
      headers: { "content-type": "application/json" },
      method: "DELETE",
    });

    if (!response.ok) {
      return;
    }

    await loadPresetPage(presetOffset, presetStatusFilter, presetSearch);
  }

  function openPlaygroundWithNewKey(href = "/playground") {
    window.location.href = withWorkspaceId(href, activeWorkspaceId);
  }

  function openChatWithNewKey() {
    if (newKey) {
      window.localStorage.setItem(
        `ai-gateway-chat-dashboard-key-handoff:v2:${encodeURIComponent(session.user.id)}:${encodeURIComponent(activeWorkspaceId)}`,
        JSON.stringify({
          created_at: new Date().toISOString(),
          endpoint: "/v1/chat/completions",
          handoff_secret_storage: "server_session",
          key_last4: null,
          key_source: "ai_gateway_server_session",
          model:
            newKeyCreateReceipt?.first_chat_request.model ??
            newKeyAllowedModelIds[0] ??
            "openai/gpt-4.1-mini",
          object: "chat_dashboard_key_handoff",
          prompt: t("dashboard.createKeyChatHandoffPrompt"),
          source: "dashboard_api_key_create",
          user_id: session.user.id,
          workspace_id: activeWorkspaceId,
        }),
      );
    }

    window.location.href = `/chat?workspace_id=${encodeURIComponent(activeWorkspaceId)}`;
  }

  async function onCopyNewKey() {
    if (!newKey) {
      return;
    }

    try {
      await navigator.clipboard.writeText(newKey);
      setNewKeyCopyStatus(t("dashboard.createKeyCopySecretCopied"));
    } catch {
      setNewKeyCopyStatus(t("dashboard.createKeyCopySecretFailed"));
    }
  }

  async function onCopyDashboardFirstRequestReceipt(
    receiptSection: "api-keys" | "billing" | "usage",
  ) {
    if (!dashboardFirstRequestReceipt) {
      return;
    }

    try {
      await navigator.clipboard.writeText(
        JSON.stringify(
          {
            ...dashboardFirstRequestReceipt,
            receipt_section: receiptSection,
            receipt_section_href:
              getDashboardFirstRequestReceiptSectionHref(receiptSection),
          },
          null,
          2,
        ),
      );
      setFirstRequestReceiptCopyStatus(
        t("dashboard.firstRequestReceiptCopied"),
      );
    } catch {
      setFirstRequestReceiptCopyStatus(
        t("dashboard.firstRequestReceiptCopyFailed"),
      );
    }
  }

  async function onCopyFirstSuccessBillingRecoverySupportPacket() {
    if (!firstRunRuntimeResolutionContract) {
      return;
    }

    try {
      await navigator.clipboard.writeText(
        JSON.stringify(
          {
            billing_evidence: {
              billing_ledger_href:
                dashboardFirstRequestReceipt?.billing_ledger_href ??
                "/api/billing/ledger?type=debit&limit=1&offset=0",
              dashboard_billing_href:
                dashboardFirstRequestReceipt?.dashboard_billing_href ??
                "/dashboard#billing",
              dashboard_usage_href:
                dashboardFirstRequestReceipt?.dashboard_usage_href ??
                "/dashboard#usage",
              ledger_match: dashboardFocusedLedgerMatchKind,
              receipt_source: dashboardEvidenceSource,
            },
            copied_at: new Date().toISOString(),
            object:
              "dashboard_first_success_billing_provider_recovery_support_packet",
            recovery_actions: firstRunRuntimeResolutionContract.recovery_matrix,
            redaction: {
              api_key_secret_included: false,
              provider_token_included: false,
            },
            required_fields:
              firstRunRuntimeResolutionContract.support_packet_contract
                .required_fields,
            required_selectors:
              firstRunRuntimeResolutionContract.support_packet_contract
                .required_selectors,
            source:
              firstRunRuntimeResolutionContract.support_packet_contract.source,
            support_copy: firstRunRuntimeResolutionContract.support_copy,
          },
          null,
          2,
        ),
      );
      setFirstRequestReceiptCopyStatus(
        "Billing recovery support packet copied.",
      );
    } catch {
      setFirstRequestReceiptCopyStatus(
        t("dashboard.firstRequestReceiptCopyFailed"),
      );
    }
  }

  function renderDashboardFirstRequestReceiptFocus(input: {
    children?: ReactNode;
    match?: string | null;
    section: "api-keys" | "billing" | "usage";
    title: string;
  }) {
    if (!dashboardEvidenceFocus) {
      return null;
    }

    return (
      <div
        className="dashboard-first-success-evidence-focus"
        data-dashboard-first-request-receipt={
          dashboardFirstRequestReceipt?.object
        }
        data-dashboard-first-request-receipt-section={input.section}
        data-dashboard-first-success-evidence-focus={input.section}
        data-dashboard-first-success-evidence-match={input.match ?? undefined}
      >
        <span>{t("dashboard.firstSuccessEvidenceFocusEyebrow")}</span>
        <strong>{input.title}</strong>
        <code>{dashboardEvidenceFocus.id}</code>
        {dashboardEvidenceSource ? (
          <small
            data-dashboard-first-request-receipt-source={
              dashboardEvidenceSource
            }
          >
            {t("dashboard.firstRequestReceiptSource")} ·{" "}
            {dashboardEvidenceSource}
          </small>
        ) : null}
        {input.children}
        {dashboardFirstRequestReceipt ? (
          <div
            className="dashboard-first-request-receipt-actions"
            data-dashboard-first-request-receipt-actions="true"
          >
            <button
              className="credits-link"
              data-dashboard-first-request-receipt-copy="true"
              onClick={() =>
                void onCopyDashboardFirstRequestReceipt(input.section)
              }
              type="button"
            >
              {t("dashboard.firstRequestReceiptCopy")}
            </button>
            {firstRequestReceiptCopyStatus ? (
              <span
                className="dashboard-copy-status"
                data-dashboard-first-request-receipt-copy-status="true"
                role="status"
              >
                {firstRequestReceiptCopyStatus}
              </span>
            ) : null}
          </div>
        ) : null}
      </div>
    );
  }

  function getDashboardFirstRequestReceiptSectionHref(
    receiptSection: "api-keys" | "billing" | "usage",
  ) {
    if (!dashboardFirstRequestReceipt) {
      return null;
    }

    if (receiptSection === "api-keys") {
      return dashboardFirstRequestReceipt.dashboard_api_keys_href;
    }

    if (receiptSection === "billing") {
      return dashboardFirstRequestReceipt.dashboard_billing_href;
    }

    return dashboardFirstRequestReceipt.dashboard_usage_href;
  }

  const createKeyAllowedModelPreview = newKeyAllowedModelPreview ?? null;
  const createKeyPendingNextModelPreflight = pendingCreateKeyNextModelPreflight;
  const createKeyReceipt = newKeyCreateReceipt;
  const createKeyNextModelPreflight = createdKeyNextModelPreflight;
  const createKeyFirstChatReceipt = newKeyFirstChatReceipt;
  const createKeyModelsProbeReceipt = newKeyModelsProbeReceipt;
  const createKeyAllowedModelPreviewName =
    createKeyAllowedModelPreview?.name ?? null;
  const createKeyAllowedModelPreviewProvider =
    createKeyAllowedModelPreview?.provider ?? null;
  const createKeyPendingNextModelView = createKeyPendingNextModelPreflight
    ? {
        costMicroUsd:
          createKeyPendingNextModelPreflight.smoke_estimate.cost_micro_usd,
        modelName:
          createKeyPendingNextModelPreflight.next_model.name ??
          createKeyPendingNextModelPreflight.next_model.id ??
          t("dashboard.playgroundFirstSuccessNextReadinessUnknown"),
        status: createKeyPendingNextModelPreflight.status,
        walletCovers:
          createKeyPendingNextModelPreflight.smoke_estimate.wallet_covers,
      }
    : null;
  const createKeyReceiptView =
    createKeyReceipt && newKey
      ? { plaintextKey: newKey, receipt: createKeyReceipt }
      : null;
  const createKeyNextModelView = createKeyNextModelPreflight
    ? {
        createdApiKeyLabel: createKeyNextModelPreflight.created_api_key
          ? `${createKeyNextModelPreflight.created_api_key.name} · ...${createKeyNextModelPreflight.created_api_key.last4}`
          : "-",
        nextModelId: createKeyNextModelPreflight.next_model.id ?? "recommended",
        nextModelName:
          createKeyNextModelPreflight.next_model.name ??
          createKeyNextModelPreflight.next_model.id,
        playgroundHref: withWorkspaceId(
          createKeyNextModelPreflight.next_actions.playground_href ??
            "/playground",
          activeWorkspaceId,
        ),
        status: createKeyNextModelPreflight.status,
      }
    : null;
  const createKeyFirstChatReceiptView = createKeyFirstChatReceipt
    ? {
        receipt: createKeyFirstChatReceipt,
        usageCostMicroUsd: createKeyFirstChatReceipt.usage_cost_micro_usd,
        creditsBalanceAfterMicroUsd:
          createKeyFirstChatReceipt.credits_balance_after_micro_usd,
      }
    : null;
  const createKeyModelsProbeReceiptView = createKeyModelsProbeReceipt
    ? { receipt: createKeyModelsProbeReceipt }
    : null;

  const workspaceContext = isWorkspaceSection(activeSection) ? (
              <div className="ws-switcher-wrap" ref={workspaceSwitcherRef} onKeyDown={(event) => { if (event.key === "Escape") { setShowWorkspaceSwitcher(false); workspaceSwitcherRef.current?.querySelector("button")?.focus(); } }}>
                <button
                  className="dashboard-workspace-switcher"
                  data-slot="workspace-switcher"
                  aria-expanded={showWorkspaceSwitcher}
                  type="button"
                  onClick={() => setShowWorkspaceSwitcher((v) => !v)}
                >
                  <span className="dashboard-workspace-meta">
                    <span className="dashboard-workspace-name">
                      {activeWorkspace?.name === "Default"
                        ? t("workspaceUi.defaultWorkspace")
                        : (activeWorkspace?.name ??
                          t("workspaceUi.defaultWorkspace"))}
                    </span>
                  </span>
                  <ChevronsUpDown
                    aria-hidden="true"
                    className="dashboard-workspace-chevron"
                    size={16}
                  />
                </button>
                {showWorkspaceSwitcher && (
                  <div
                    className="ws-dropdown"
                    onClick={() => setShowWorkspaceSwitcher(false)}
                  >
                    {workspaceRows.length > 0 ? (
                      workspaceRows.map((ws) => (
                        <button
                          key={ws.id}
                          className={`ws-dropdown-item${ws.id === activeWorkspaceId ? " is-active" : ""}`}
                          type="button"
                          onClick={() => {
                            setActiveWorkspaceId(ws.id);
                            setActiveSection(activeSection, ws.id);
                          }}
                        >
                          {ws.name}
                        </button>
                      ))
                    ) : (
                      <button
                        className="ws-dropdown-item is-active"
                        type="button"
                        onClick={() => setActiveSection("workspace-activity")}
                      >
                        Default Workspace
                      </button>
                    )}
                    <button
                      className="ws-dropdown-create"
                      type="button"
                      onClick={() => {
                        setCreateWsName("");
                        setCreateWsSlug("");
                        setCreateWsDesc("");
                        setActiveSection("workspaces");
                        setShowCreateWorkspaceModal(true);
                      }}
                    >
                      <span style={{ fontSize: "1rem", lineHeight: 1 }}>+</span>{" "}
                      {t("workspaceList.new")}
                    </button>
                  </div>
                )}
              </div>
  ) : undefined;

  return (
    <div
      className={`dashboard-shell${isWorkspaceSection(activeSection) ? " workspace-mode" : ""}`}
    >
      <SiteHeader compactMobile workspaceContext={workspaceContext} workspaceId={isWorkspaceSection(activeSection) ? activeWorkspaceId : undefined} />
      <main className="dashboard-page">
        <aside className="dashboard-sidebar">
          {/* ── ACCOUNT MODE sidebar (workspaces list + account sections) ── */}
          {[
            "workspaces",
            "apps",
            "profile",
            "usage",
            "logs",
            "credits",
            "billing",
            "mgmt-keys",
            "privacy",
            "preferences",
            "notifications",
          ].includes(activeSection) ? (
            <nav className="dashboard-nav" aria-label="Dashboard navigation">
              <p className="dashboard-nav-label">ACCOUNT</p>
              <div className="dashboard-nav-section">
                <button
                  className={`dashboard-nav-item${activeSection === "workspaces" ? " is-active" : ""}`}
                  onClick={() => setActiveSection("workspaces")}
                  type="button"
                >
                  <Archive aria-hidden="true" size={18} />
                  <span>{t("dashboard.workspaces")}</span>
                </button>
                <button
                  className={`dashboard-nav-item${activeSection === "profile" ? " is-active" : ""}`}
                  onClick={() => setActiveSection("profile")}
                  type="button"
                >
                  <UserRound aria-hidden="true" size={18} />
                  <span>{t("dashboard.profile")}</span>
                </button>
                <button
                  className={`dashboard-nav-item${activeSection === "apps" ? " is-active" : ""}`}
                  onClick={() => setActiveSection("apps")}
                  type="button"
                >
                  <AppWindow aria-hidden="true" size={18} />
                  <span>{t("apps.eyebrow")}</span>
                </button>
                <button
                  className={`dashboard-nav-item${activeSection === "usage" ? " is-active" : ""}`}
                  onClick={() => setActiveSection("usage")}
                  type="button"
                >
                  <Activity aria-hidden="true" size={18} />
                  <span>{t("dashboard.activity")}</span>
                </button>
                <button
                  className={`dashboard-nav-item${activeSection === "logs" ? " is-active" : ""}`}
                  onClick={() => setActiveSection("logs")}
                  type="button"
                >
                  <svg
                    aria-hidden="true"
                    width="18"
                    height="18"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                  >
                    <line x1="8" y1="6" x2="21" y2="6" />
                    <line x1="8" y1="12" x2="21" y2="12" />
                    <line x1="8" y1="18" x2="21" y2="18" />
                    <line x1="3" y1="6" x2="3.01" y2="6" />
                    <line x1="3" y1="12" x2="3.01" y2="12" />
                    <line x1="3" y1="18" x2="3.01" y2="18" />
                  </svg>
                  <span>{t("dashboard.logs")}</span>
                </button>
                <button
                  className={`dashboard-nav-item${activeSection === "credits" ? " is-active" : ""}`}
                  onClick={() => {
                    setActiveSection("credits");
                    void router.navigate({ to: "/dashboard", hash: "credits" });
                  }}
                  type="button"
                >
                  <Wallet aria-hidden="true" size={18} />
                  <span>{t("dashboard.credits")}</span>
                </button>
                <button
                  className={`dashboard-nav-item${activeSection === "mgmt-keys" ? " is-active" : ""}`}
                  onClick={() => setActiveSection("mgmt-keys")}
                  type="button"
                >
                  <LockKeyhole aria-hidden="true" size={18} />
                  <span>{t("dashboard.mgmtKeys")}</span>
                </button>
                <button
                  className={`dashboard-nav-item${activeSection === "notifications" ? " is-active" : ""}`}
                  onClick={() => setActiveSection("notifications")}
                  type="button"
                >
                  <Bell size={18} />
                  <span>{t("section.prefNotifications")}</span>
                </button>
                <button
                  className={`dashboard-nav-item${activeSection === "privacy" ? " is-active" : ""}`}
                  onClick={() => setActiveSection("privacy")}
                  type="button"
                >
                  <BookOpen aria-hidden="true" size={18} />
                  <span>{t("dashboard.privacy")}</span>
                </button>
                <button
                  className={`dashboard-nav-item${activeSection === "preferences" ? " is-active" : ""}`}
                  onClick={() => setActiveSection("preferences")}
                  type="button"
                >
                  <Settings aria-hidden="true" size={18} />
                  <span>{t("dashboard.preferences")}</span>
                </button>
              </div>
            </nav>
          ) : (
            /* ── WORKSPACE MODE sidebar ── */
            <>
              <button
                data-slot="workspace-back"
                className="ws-back-link"
                type="button"
                onClick={() => setActiveSection("workspaces")}
              >
                ← {t("dashboard.backToAccount")}
              </button>
              <WorkspaceNavigation
                activeSection={activeSection}
                onNavigate={setActiveSection}
              />
            </>
          )}
        </aside>

        <section className="dashboard-main" id="overview">
          <header hidden className="dashboard-header">
            <div>
              <p className="muted">{t("dashboard.signedInAs")}</p>
              <strong>{session.user.email}</strong>
            </div>
          </header>

          {activeSection === "overview" && (
            <section className="first-run-panel">
              <div className="dashboard-page-header">
                <div>
                  <h1 className="dashboard-page-title">Overview</h1>
                  <p className="dashboard-page-subtitle">
                    Get from signup to a working API call.
                  </p>
                </div>
              </div>
              <div>
                <p>
                  Create a gateway key, test a model in the browser, then copy
                  the SDK snippet into your app.
                </p>
                {firstRunReadiness ? (
                  <div
                    className={`first-run-status ${firstRunReadiness.status}`}
                    data-personal-onboarding-readiness={
                      firstRunReadiness.status
                    }
                  >
                    <strong>
                      {firstRunReadiness.status === "ready"
                        ? "Ready to run a model"
                        : "Setup needs attention"}
                    </strong>
                    <span>
                      {firstRunReadySteps}/{firstRunTotalSteps} checks ready
                      {firstRunRecommendedModel
                        ? ` · ${firstRunRecommendedModel.id}`
                        : " · no recommended model yet"}
                    </span>
                  </div>
                ) : null}
                <div
                  aria-live="polite"
                  data-personal-onboarding-readiness-refresh={
                    personalOnboardingReadinessRefreshStatus
                  }
                >
                  {personalOnboardingReadinessRefreshStatus === "pending" ? (
                    <small>{t("dashboard.onboardingRefreshPending")}</small>
                  ) : personalOnboardingReadinessRefreshStatus === "failed" ? (
                    <small>
                      {t("dashboard.onboardingRefreshFailed")} {" "}
                      <button
                        onClick={refreshPersonalOnboardingReadiness}
                        type="button"
                      >
                        {t("dashboard.onboardingRefreshRetry")}
                      </button>
                    </small>
                  ) : (
                    <small>{t("dashboard.onboardingRefreshReady")}</small>
                  )}
                </div>
              </div>
              {firstRunReadiness ? (
                <ol aria-label="Personal onboarding readiness">
                  {firstRunReadiness.steps.map((step) => (
                    <li
                      className={
                        step.ready
                          ? "done"
                          : firstRunNextAction?.code === step.blocker_code
                            ? "active"
                            : ""
                      }
                      key={step.key}
                    >
                      <span>
                        {formatPersonalOnboardingStepLabel(step.key)}
                        {step.blocker_code ? ` · ${step.blocker_code}` : ""}
                      </span>
                    </li>
                  ))}
                </ol>
              ) : (
                <ol>
                  <li className={keys.length > 0 || newKey ? "done" : ""}>
                    Create an API key
                  </li>
                  <li className={newKey ? "active" : ""}>Open Playground</li>
                  <li>Copy curl, Python, or JavaScript</li>
                </ol>
              )}
              <div className="first-run-actions">
                {firstRunNextAction && firstRunCreateKeyAction ? (
                  <button
                    className="button-link secondary"
                    data-dashboard-first-run-create-key-action="focus-create-key"
                    onClick={() => focusApiKeyCreateTarget()}
                    type="button"
                  >
                    {firstRunNextAction.label}
                  </button>
                ) : firstRunNextAction ? (
                  <a
                    className="button-link secondary"
                    href={
                      firstRunNextAction.href.startsWith("/playground")
                        ? withWorkspaceId(
                            firstRunNextAction.href,
                            activeWorkspaceId,
                          )
                        : firstRunNextAction.href
                    }
                  >
                    {firstRunNextAction.label}
                  </a>
                ) : (
                  <button
                    className="button-link secondary"
                    data-dashboard-first-run-create-key-action="focus-create-key"
                    onClick={() => focusApiKeyCreateTarget()}
                    type="button"
                  >
                    Create key
                  </button>
                )}
                <a
                  className="button-link secondary"
                  href="/api/onboarding/readiness"
                >
                  Check readiness
                </a>
                <a
                  className="button-link"
                  href={withWorkspaceId(
                    firstRunReadiness?.first_success_smoke.playground_href ??
                      "/playground",
                    activeWorkspaceId,
                  )}
                >
                  Open Playground
                </a>
              </div>
              {firstRunApiKeyAcquisition ? (
                <div
                  className="dashboard-api-key-acquisition-guide"
                  data-dashboard-api-key-acquisition-guide={
                    firstRunApiKeyAcquisition.status
                  }
                  data-dashboard-api-key-create-target="true"
                >
                  <div>
                    <span>{t("dashboard.apiKeyAcquisitionEyebrow")}</span>
                    <strong>{t("dashboard.apiKeyAcquisitionTitle")}</strong>
                    <p>{t("dashboard.apiKeyAcquisitionBody")}</p>
                    <p className="dashboard-api-key-acquisition-note">
                      sk-agw platform keys are created here; raw OpenAI provider
                      tokens belong in server runtime configuration.
                    </p>
                  </div>
                  <dl>
                    <div>
                      <dt>{t("dashboard.apiKeyAcquisitionStatus")}</dt>
                      <dd>
                        {firstRunApiKeyAcquisition.status === "key_ready"
                          ? t("dashboard.apiKeyAcquisitionStatusReady")
                          : t("dashboard.apiKeyAcquisitionStatusMissing")}
                      </dd>
                    </div>
                    <div>
                      <dt>{t("dashboard.apiKeyAcquisitionActiveKeys")}</dt>
                      <dd>{firstRunApiKeyAcquisition.active_key_count}</dd>
                    </div>
                    <div>
                      <dt>{t("dashboard.apiKeyAcquisitionNextStep")}</dt>
                      <dd>
                        {firstRunApiKeyAcquisition.next_step ===
                        "open_chat_with_gateway_key"
                          ? t("dashboard.apiKeyAcquisitionStepChat")
                          : t("dashboard.apiKeyAcquisitionStepCreate")}
                      </dd>
                    </div>
                  </dl>
                  <ol>
                    {firstRunApiKeyAcquisition.steps.map((step) => (
                      <li
                        className={step.ready ? "done" : ""}
                        data-dashboard-api-key-acquisition-step={step.key}
                        key={step.key}
                      >
                        <span>
                          {step.key === "create_platform_key"
                            ? t("dashboard.apiKeyAcquisitionStepCreate")
                            : step.key === "copy_one_time_secret"
                              ? t("dashboard.apiKeyAcquisitionStepCopy")
                              : t("dashboard.apiKeyAcquisitionStepChat")}
                        </span>
                        <p>
                          {step.key === "create_platform_key"
                            ? t("dashboard.apiKeyAcquisitionStepCreateBody")
                            : step.key === "copy_one_time_secret"
                              ? t("dashboard.apiKeyAcquisitionStepCopyBody")
                              : t("dashboard.apiKeyAcquisitionStepChatBody")}
                        </p>
                      </li>
                    ))}
                  </ol>
                  {firstRunApiKeyAcquisition.primary_action.kind ===
                  "focus_create_key_form" ? (
                    <button
                      className="button-link"
                      data-dashboard-api-key-acquisition-primary-action={
                        firstRunApiKeyAcquisition.primary_action.kind
                      }
                      onClick={() =>
                        focusApiKeyCreateTarget({
                          notice: t("dashboard.apiKeyGetStartedNotice"),
                        })
                      }
                      type="button"
                    >
                      {t("dashboard.apiKeyAcquisitionPrimaryCreate")}
                    </button>
                  ) : (
                    <a
                      className="button-link"
                      data-dashboard-api-key-acquisition-primary-action={
                        firstRunApiKeyAcquisition.primary_action.kind
                      }
                      href={firstRunApiKeyAcquisition.primary_action.href}
                    >
                      {t("dashboard.apiKeyAcquisitionPrimaryChat")}
                    </a>
                  )}
                </div>
              ) : null}
              {latestChatFirstSuccessEvidence ? (
                <div
                  className="dashboard-chat-first-success-record"
                  data-dashboard-chat-first-success-record={
                    firstRunChatSuccessVerification ? "api_contract" : "local"
                  }
                >
                  <div>
                    <span>{t("dashboard.chatFirstSuccessEyebrow")}</span>
                    <strong>{t("dashboard.chatFirstSuccessTitle")}</strong>
                    <p>{t("dashboard.chatFirstSuccessBody")}</p>
                  </div>
                  <dl>
                    <div>
                      <dt>{t("dashboard.chatFirstSuccessModel")}</dt>
                      <dd>{latestChatFirstSuccessEvidence.model}</dd>
                    </div>
                    <div>
                      <dt>{t("dashboard.chatFirstSuccessResponse")}</dt>
                      <dd>{latestChatFirstSuccessEvidence.response_id}</dd>
                    </div>
                    <div>
                      <dt>{t("dashboard.chatFirstSuccessUsage")}</dt>
                      <dd>
                        {latestChatFirstSuccessEvidence.has_usage
                          ? t("dashboard.chatFirstSuccessUsagePresent")
                          : t("dashboard.chatFirstSuccessUsagePending")}
                      </dd>
                    </div>
                    <div>
                      <dt>{t("dashboard.chatFirstSuccessSavedAt")}</dt>
                      <dd>
                        {latestChatFirstSuccessEvidence.created_at
                          ? new Date(
                              latestChatFirstSuccessEvidence.created_at,
                            ).toLocaleString()
                          : "local browser"}
                      </dd>
                    </div>
                  </dl>
                  <div className="dashboard-playground-first-success-actions">
                    <a
                      className="button-link secondary"
                      data-dashboard-chat-first-success-open-activity={
                        latestChatFirstSuccessEvidence.response_id
                      }
                      href={
                        latestChatFirstSuccessEvidence.dashboard_hrefs?.usage ??
                        latestChatFirstSuccessEvidence.activity_href ??
                        buildFirstSuccessActivityHref(
                          latestChatFirstSuccessEvidence.response_id,
                        )
                      }
                    >
                      {t("dashboard.playgroundFirstSuccessOpenActivity")}
                    </a>
                    <a
                      className="button-link secondary"
                      data-dashboard-chat-first-success-open-billing={
                        latestChatFirstSuccessEvidence.response_id
                      }
                      href={
                        latestChatFirstSuccessEvidence.dashboard_hrefs
                          ?.billing ??
                        latestChatFirstSuccessEvidence.billing_href ??
                        buildFirstSuccessBillingHref(
                          latestChatFirstSuccessEvidence.response_id,
                        )
                      }
                    >
                      {t("dashboard.playgroundFirstSuccessOpenCredits")}
                    </a>
                    <a
                      className="button-link secondary"
                      data-dashboard-chat-first-success-open-api-keys={
                        latestChatFirstSuccessEvidence.response_id
                      }
                      href={
                        latestChatFirstSuccessEvidence.dashboard_hrefs
                          ?.api_keys ??
                        buildDashboardFirstSuccessEvidenceHref(
                          "api-keys",
                          "generation",
                          latestChatFirstSuccessEvidence.response_id,
                        )
                      }
                    >
                      {t("dashboard.playgroundFirstSuccessOpenKeys")}
                    </a>
                    <a
                      className="button-link secondary"
                      href={withWorkspaceId(
                        latestChatFirstSuccessEvidence.playground_href ??
                          `/playground?model=${encodeURIComponent(
                            latestChatFirstSuccessEvidence.model,
                          )}`,
                        activeWorkspaceId,
                      )}
                    >
                      {t("dashboard.chatFirstSuccessOpenPlayground")}
                    </a>
                    <a
                      className="button-link"
                      href={`/chat?workspace_id=${encodeURIComponent(activeWorkspaceId)}`}
                    >
                      {t("dashboard.chatFirstSuccessOpenChat")}
                    </a>
                    <button
                      className="button-link secondary"
                      data-dashboard-chat-first-success-copy-evidence={
                        latestChatFirstSuccessEvidence.response_id
                      }
                      onClick={() => void onCopyChatFirstSuccessEvidence()}
                      type="button"
                    >
                      {t("dashboard.chatFirstSuccessCopyEvidence")}
                    </button>
                  </div>
                </div>
              ) : null}
              {latestPlaygroundFirstSuccessEvidence ? (
                <div
                  className="dashboard-playground-first-success-record"
                  data-dashboard-playground-first-success-record={
                    latestPlaygroundSecondModelVerified
                      ? "second_model_handoff"
                      : latestPlaygroundFirstSuccessEvidence.source
                            ?.scope_repair_retry
                        ? "scope_repair_retry"
                        : "first_run"
                  }
                >
                  <div>
                    <span>{t("dashboard.playgroundFirstSuccessEyebrow")}</span>
                    <strong>
                      {t("dashboard.playgroundFirstSuccessTitle")}
                    </strong>
                    <p>{t("dashboard.playgroundFirstSuccessBody")}</p>
                  </div>
                  <div
                    className="dashboard-multi-model-readiness"
                    data-dashboard-multi-model-readiness={
                      serverOwnedMultiModelReadinessStatus
                    }
                  >
                    <div>
                      <span>{t("dashboard.multiModelReadinessEyebrow")}</span>
                      <strong>{multiModelReadinessTitle}</strong>
                      <p>{multiModelReadinessBody}</p>
                      <button
                        className="button-link secondary"
                        data-dashboard-multi-model-readiness-copy-support-handoff={
                          serverOwnedMultiModelReadinessStatus
                        }
                        onClick={() =>
                          void onCopyMultiModelReadinessSupportHandoff()
                        }
                        type="button"
                      >
                        {t("dashboard.multiModelReadinessCopySupportHandoff")}
                      </button>
                    </div>
                    <dl>
                      <div>
                        <dt>
                          {t("dashboard.multiModelReadinessVerifiedModels")}
                        </dt>
                        <dd>
                          {multiModelReadinessVerifiedCount}/2{" "}
                          {t("dashboard.multiModelReadinessModelTarget")}
                        </dd>
                      </div>
                      <div>
                        <dt>
                          {t("dashboard.multiModelReadinessLatestSource")}
                        </dt>
                        <dd>{multiModelReadinessLatestSourceLabel}</dd>
                      </div>
                      <div>
                        <dt>{t("dashboard.multiModelReadinessEvidence")}</dt>
                        <dd>
                          {latestPlaygroundUsageMatch
                            ? latestPlaygroundLedgerMatch
                              ? t("dashboard.multiModelReadinessUsageAndLedger")
                              : t("dashboard.multiModelReadinessUsageOnly")
                            : t("dashboard.multiModelReadinessUsagePending")}
                        </dd>
                      </div>
                    </dl>
                  </div>
                  <dl>
                    <div>
                      <dt>{t("dashboard.playgroundFirstSuccessModel")}</dt>
                      <dd>
                        {latestPlaygroundFirstSuccessEvidence.model ??
                          "unknown"}
                      </dd>
                    </div>
                    <div>
                      <dt>{t("dashboard.playgroundFirstSuccessGeneration")}</dt>
                      <dd>
                        {latestPlaygroundFirstSuccessEvidence.generation_id ??
                          "pending"}
                      </dd>
                    </div>
                    <div>
                      <dt>{t("dashboard.playgroundFirstSuccessProvider")}</dt>
                      <dd>
                        {latestPlaygroundFirstSuccessEvidence.provider ??
                          "gateway"}
                      </dd>
                    </div>
                    <div>
                      <dt>{t("dashboard.playgroundFirstSuccessSource")}</dt>
                      <dd>{latestPlaygroundFirstSuccessSource}</dd>
                    </div>
                    <div>
                      <dt>{t("dashboard.playgroundFirstSuccessCost")}</dt>
                      <dd>
                        {formatUsdAmount(
                          latestPlaygroundFirstSuccessEvidence.estimated_cost_usd,
                        )}
                      </dd>
                    </div>
                    <div>
                      <dt>{t("dashboard.playgroundFirstSuccessSavedAt")}</dt>
                      <dd>
                        {latestPlaygroundFirstSuccessHandoff?.copied_at
                          ? new Date(
                              latestPlaygroundFirstSuccessHandoff.copied_at,
                            ).toLocaleString()
                          : "local browser"}
                      </dd>
                    </div>
                  </dl>
                  {latestPlaygroundSecondModelVerified ? (
                    <div
                      className="dashboard-playground-second-model-success"
                      data-dashboard-playground-second-model-success-record={
                        latestPlaygroundPostSuccessStatus
                      }
                    >
                      <div>
                        <span>
                          {t("dashboard.playgroundSecondModelSuccessEyebrow")}
                        </span>
                        <strong>
                          {t("dashboard.playgroundSecondModelSuccessTitle")}
                        </strong>
                        <p>{t("dashboard.playgroundSecondModelSuccessBody")}</p>
                      </div>
                      <dl>
                        <div>
                          <dt>
                            {t("dashboard.playgroundSecondModelSuccessModel")}
                          </dt>
                          <dd>
                            {latestPlaygroundFirstSuccessEvidence.model ??
                              "unknown"}
                          </dd>
                        </div>
                        <div>
                          <dt>
                            {t(
                              "dashboard.playgroundSecondModelSuccessEvidence",
                            )}
                          </dt>
                          <dd>
                            {latestPlaygroundUsageMatch
                              ? t(
                                  "dashboard.playgroundSecondModelSuccessUsageMatched",
                                )
                              : t(
                                  "dashboard.playgroundSecondModelSuccessUsagePending",
                                )}
                          </dd>
                        </div>
                      </dl>
                      <div className="dashboard-playground-first-success-actions">
                        <a
                          className="button-link secondary"
                          data-dashboard-playground-second-model-open-activity={
                            latestPlaygroundFirstSuccessEvidence.generation_id ??
                            "pending"
                          }
                          href={
                            latestPlaygroundFirstSuccessEvidence.generation_id
                              ? buildFirstSuccessActivityHref(
                                  latestPlaygroundFirstSuccessEvidence.generation_id,
                                )
                              : (latestPlaygroundFirstSuccessHandoff
                                  ?.dashboard_hrefs.usage_activity ??
                                "/activity")
                          }
                        >
                          {t("dashboard.playgroundFirstSuccessOpenActivity")}
                        </a>
                        <a
                          className="button-link secondary"
                          data-dashboard-playground-second-model-open-billing={
                            latestPlaygroundFirstSuccessEvidence.generation_id ??
                            "pending"
                          }
                          href={
                            latestPlaygroundFirstSuccessEvidence.generation_id
                              ? buildFirstSuccessBillingHref(
                                  latestPlaygroundFirstSuccessEvidence.generation_id,
                                )
                              : (latestPlaygroundFirstSuccessHandoff
                                  ?.dashboard_hrefs.billing_ledger ??
                                "/billing#ledger")
                          }
                        >
                          {t("dashboard.playgroundFirstSuccessOpenCredits")}
                        </a>
                      </div>
                    </div>
                  ) : null}
                  <div
                    className="dashboard-playground-first-success-verification"
                    data-dashboard-playground-first-success-post-success-verification={
                      latestPlaygroundPostSuccessStatus
                    }
                  >
                    <div>
                      <span>
                        {t(
                          "dashboard.playgroundFirstSuccessVerificationEyebrow",
                        )}
                      </span>
                      <strong>
                        {latestPlaygroundUsageMatch
                          ? t("dashboard.playgroundFirstSuccessUsageVerified")
                          : t("dashboard.playgroundFirstSuccessUsagePending")}
                      </strong>
                      <p>
                        {latestPlaygroundUsageMatch
                          ? t(
                              "dashboard.playgroundFirstSuccessUsageVerifiedBody",
                            )
                          : t(
                              "dashboard.playgroundFirstSuccessUsagePendingBody",
                            )}
                      </p>
                    </div>
                    <dl>
                      <div>
                        <dt>
                          {t("dashboard.playgroundFirstSuccessUsageStatus")}
                        </dt>
                        <dd>
                          {latestPlaygroundUsageMatch
                            ? `${latestPlaygroundUsageMatch.model} · ${formatUsageCost(
                                latestPlaygroundUsageMatch.costMicroUsd,
                                formatUsdFromMicro,
                                t,
                              )}`
                            : t(
                                "dashboard.playgroundFirstSuccessUsageNeedsRefresh",
                              )}
                        </dd>
                      </div>
                      <div>
                        <dt>
                          {t("dashboard.playgroundFirstSuccessLedgerStatus")}
                        </dt>
                        <dd>
                          {latestPlaygroundLedgerMatch
                            ? `${latestPlaygroundLedgerMatch.type} · ${formatUsdFromMicro(
                                latestPlaygroundLedgerMatch.amountMicroUsd,
                              )}`
                            : t("dashboard.playgroundFirstSuccessLedgerReview")}
                        </dd>
                      </div>
                      <div>
                        <dt>{t("dashboard.playgroundFirstSuccessNextStep")}</dt>
                        <dd>
                          {latestPlaygroundUsageMatch
                            ? t(
                                "dashboard.playgroundFirstSuccessNextStepExplore",
                              )
                            : t("dashboard.playgroundFirstSuccessNextStepRun")}
                        </dd>
                      </div>
                    </dl>
                  </div>
                  <div className="dashboard-playground-first-success-actions">
                    <a
                      className="button-link secondary"
                      href={
                        latestPlaygroundFirstSuccessEvidence.generation_id
                          ? buildFirstSuccessActivityHref(
                              latestPlaygroundFirstSuccessEvidence.generation_id,
                            )
                          : (latestPlaygroundFirstSuccessHandoff
                              ?.dashboard_hrefs.usage_activity ?? "/activity")
                      }
                    >
                      {t("dashboard.playgroundFirstSuccessOpenActivity")}
                    </a>
                    <a
                      className="button-link secondary"
                      href={
                        latestPlaygroundFirstSuccessEvidence.generation_id
                          ? buildFirstSuccessBillingHref(
                              latestPlaygroundFirstSuccessEvidence.generation_id,
                            )
                          : (latestPlaygroundFirstSuccessHandoff
                              ?.dashboard_hrefs.billing_ledger ??
                            "/billing#ledger")
                      }
                    >
                      {t("dashboard.playgroundFirstSuccessOpenCredits")}
                    </a>
                    <a
                      className="button-link secondary"
                      href={
                        latestPlaygroundFirstSuccessHandoff?.dashboard_hrefs
                          .api_keys ?? "/dashboard#api-keys"
                      }
                    >
                      {t("dashboard.playgroundFirstSuccessOpenKeys")}
                    </a>
                  </div>
                  <div
                    className="dashboard-playground-first-success-next-actions"
                    data-dashboard-playground-first-success-next-actions={
                      firstRunPostSuccessNextActions
                        ? firstSuccessFollowupModel
                          ? "multi_model_ready"
                          : "ready"
                        : "local_fallback"
                    }
                  >
                    <div>
                      <span>
                        {t(
                          "dashboard.playgroundFirstSuccessNextActionsEyebrow",
                        )}
                      </span>
                      <strong>
                        {t("dashboard.playgroundFirstSuccessNextActionsTitle")}
                      </strong>
                      <p>
                        {firstSuccessFollowupModel
                          ? t("dashboard.playgroundFirstSuccessNextActionsBody")
                          : t(
                              "dashboard.playgroundFirstSuccessNextActionsSingleModelBody",
                            )}
                      </p>
                    </div>
                    <dl
                      className="dashboard-playground-first-success-next-readiness"
                      data-dashboard-playground-first-success-next-readiness={
                        firstSuccessFollowupReadinessStatus
                      }
                      data-dashboard-playground-first-success-next-preflight={
                        firstSuccessFollowupPreflight.object
                      }
                    >
                      <div>
                        <dt>
                          {t(
                            "dashboard.playgroundFirstSuccessNextReadinessModel",
                          )}
                        </dt>
                        <dd>
                          {firstSuccessFollowupModel
                            ? firstSuccessFollowupModel.name
                            : (firstSuccessCurrentModelId ??
                              t(
                                "dashboard.playgroundFirstSuccessNextReadinessUnknown",
                              ))}
                        </dd>
                      </div>
                      <div>
                        <dt>
                          {t(
                            "dashboard.playgroundFirstSuccessNextReadinessCost",
                          )}
                        </dt>
                        <dd>
                          {firstSuccessFollowupEstimatedCostMicroUsd === null
                            ? t(
                                "dashboard.playgroundFirstSuccessNextReadinessCostUnknown",
                              )
                            : `${formatUsdFromMicro(
                                firstSuccessFollowupEstimatedCostMicroUsd,
                              )} · ${t(
                                firstSuccessFollowupWalletCovers
                                  ? "dashboard.playgroundFirstSuccessNextReadinessWalletCovers"
                                  : "dashboard.playgroundFirstSuccessNextReadinessWalletLow",
                              )}`}
                        </dd>
                      </div>
                      <div>
                        <dt>
                          {t(
                            "dashboard.playgroundFirstSuccessNextReadinessKey",
                          )}
                        </dt>
                        <dd>{firstSuccessFollowupKeyScopeLabel}</dd>
                      </div>
                    </dl>
                    <div className="dashboard-playground-first-success-actions">
                      <button
                        className="button-link secondary"
                        data-dashboard-playground-first-success-copy-generation={
                          latestPlaygroundFirstSuccessEvidence.generation_id ??
                          "pending"
                        }
                        onClick={() => void onCopyFirstSuccessGeneration()}
                        type="button"
                      >
                        {t("dashboard.playgroundFirstSuccessCopyGeneration")}
                      </button>
                      <a
                        className="button-link"
                        data-dashboard-playground-first-success-continue-playground={
                          firstSuccessCurrentModelId ?? "recommended"
                        }
                        href={firstSuccessContinuePlaygroundHref}
                      >
                        {t(
                          "dashboard.playgroundFirstSuccessContinuePlayground",
                        )}
                      </a>
                      {firstSuccessFollowupModel ? (
                        <button
                          className="button-link secondary"
                          data-dashboard-playground-first-success-copy-next-preflight={
                            firstSuccessFollowupModel.id
                          }
                          onClick={() =>
                            void onCopyFirstSuccessNextModelPreflight()
                          }
                          type="button"
                        >
                          {t(
                            "dashboard.playgroundFirstSuccessCopyNextPreflight",
                          )}
                        </button>
                      ) : null}
                      {firstSuccessFollowupModel ? (
                        <a
                          className="button-link secondary"
                          data-dashboard-playground-first-success-try-next-model={
                            firstSuccessFollowupModel.id
                          }
                          href={withWorkspaceId(
                            firstSuccessFollowupModel.playground_href,
                            activeWorkspaceId,
                          )}
                        >
                          {t("dashboard.playgroundFirstSuccessTryNextModel")} ·{" "}
                          {firstSuccessFollowupModel.name}
                        </a>
                      ) : null}
                      {firstSuccessFollowupModel ? (
                        <button
                          className="button-link secondary"
                          data-dashboard-playground-first-success-create-next-key={
                            firstSuccessFollowupModel.id
                          }
                          onClick={() =>
                            onUseRecommendedModelForNewKey(
                              firstSuccessFollowupModel,
                              { preflight: firstSuccessFollowupPreflight },
                            )
                          }
                          type="button"
                        >
                          {t(
                            "dashboard.playgroundFirstSuccessCreateNextScopedKey",
                          )}
                        </button>
                      ) : null}
                    </div>
                    {firstSuccessCopyStatus ? (
                      <p className="dashboard-copy-status" role="status">
                        {firstSuccessCopyStatus}
                      </p>
                    ) : null}
                  </div>
                </div>
              ) : null}
              {firstRunRecommendedModels.length > 0 ? (
                <div
                  className="first-run-model-try-list"
                  data-personal-onboarding-recommended-models={
                    firstRunRecommendedModels.length
                  }
                >
                  <span>Try more models</span>
                  <ul aria-label="Recommended models to try">
                    {firstRunRecommendedModels.map((model) => (
                      <li
                        data-personal-onboarding-recommended-model-key={
                          model.id
                        }
                        key={model.id}
                      >
                        <a
                          href={withWorkspaceId(
                            model.playground_href,
                            activeWorkspaceId,
                          )}
                        >
                          {model.name}
                        </a>
                        <span>
                          {model.provider} · {model.reason.replace("_", " ")} ·{" "}
                          {model.context_window.toLocaleString()} context
                        </span>
                        <button
                          className="first-run-model-key-action"
                          data-personal-onboarding-recommended-model-create-key={
                            model.id
                          }
                          onClick={() => onUseRecommendedModelForNewKey(model)}
                          type="button"
                        >
                          {t("dashboard.modelDiscoveryUseForKey")}
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
              {firstRunRecommendedModelKeyCreation ? (
                <div
                  className="first-run-model-key-creation-contract"
                  data-personal-onboarding-recommended-model-key-creation="ready"
                >
                  <span>Recommended model key creation</span>
                  <strong>
                    {
                      firstRunRecommendedModelKeyCreation.field_mapping
                        .allowed_models_field
                    }{" "}
                    ←{" "}
                    {
                      firstRunRecommendedModelKeyCreation.field_mapping
                        .model_source
                    }
                  </strong>
                  <dl>
                    <div>
                      <dt>Create key target</dt>
                      <dd>
                        {firstRunRecommendedModelKeyCreation.create_key_href}
                      </dd>
                    </div>
                    <div>
                      <dt>Playground target</dt>
                      <dd>
                        {
                          firstRunRecommendedModelKeyCreation
                            .post_create_handoff.target_href_template
                        }
                      </dd>
                    </div>
                    <div>
                      <dt>Playground authentication</dt>
                      <dd>
                        {
                          firstRunRecommendedModelKeyCreation
                            .post_create_handoff.authentication
                        }
                      </dd>
                    </div>
                  </dl>
                  <ul aria-label="Recommended model key creation selectors">
                    {firstRunRecommendedModelKeyCreation.required_dashboard_selectors.map(
                      (selector) => (
                        <li key={selector}>{selector}</li>
                      ),
                    )}
                  </ul>
                </div>
              ) : null}
              {firstRunMultiModelQuickstart &&
              firstRunMultiModelQuickstart.cards.length > 0 ? (
                <div
                  className="first-run-multi-model-quickstart"
                  data-personal-onboarding-multi-model-quickstart="ready"
                >
                  <div>
                    <span>{t("dashboard.multiModelQuickstartEyebrow")}</span>
                    <strong>{t("dashboard.multiModelQuickstartTitle")}</strong>
                    <p>{t("dashboard.multiModelQuickstartBody")}</p>
                  </div>
                  <ul aria-label={t("dashboard.multiModelQuickstartTitle")}>
                    {firstRunMultiModelQuickstart.cards.map((card) => (
                      <li
                        data-personal-onboarding-multi-model-quickstart-card={
                          card.model_id
                        }
                        key={card.model_id}
                      >
                        <div className="first-run-multi-model-quickstart-card-header">
                          <strong>{card.name}</strong>
                          <span>
                            {card.provider} · {card.reason.replace("_", " ")}
                          </span>
                        </div>
                        <ol>
                          {card.steps.map((step) => (
                            <li key={step.key}>{step.label}</li>
                          ))}
                        </ol>
                        <div className="first-run-multi-model-quickstart-actions">
                          <button
                            data-personal-onboarding-multi-model-create-key={
                              card.model_id
                            }
                            onClick={() => onUseQuickstartModelForNewKey(card)}
                            type="button"
                          >
                            {t("dashboard.multiModelQuickstartCreateKey")}
                          </button>
                          <a
                            className="button-link secondary"
                            href={withWorkspaceId(
                              card.actions.open_playground.href,
                              activeWorkspaceId,
                            )}
                          >
                            {t("dashboard.multiModelQuickstartOpenPlayground")}
                          </a>
                          <button
                            data-personal-onboarding-multi-model-copy-request={
                              card.model_id
                            }
                            onClick={() => onCopyQuickstartRequestBody(card)}
                            type="button"
                          >
                            {t("dashboard.multiModelQuickstartCopyRequest")}
                          </button>
                        </div>
                      </li>
                    ))}
                  </ul>
                  {firstRunQuickstartCopyStatus ? (
                    <p className="dashboard-copy-status" role="status">
                      {firstRunQuickstartCopyStatus}
                    </p>
                  ) : null}
                </div>
              ) : null}
              {firstRunMultiModelSmokeMatrix &&
              firstRunMultiModelSmokeMatrix.requests.length > 0 ? (
                <div
                  className="first-run-multi-model-smoke-matrix"
                  data-personal-onboarding-multi-model-smoke-matrix="ready"
                >
                  <span>Multi-model smoke matrix</span>
                  <strong>
                    {firstRunMultiModelSmokeMatrix.expected_object} ·{" "}
                    {
                      firstRunMultiModelSmokeMatrix.key_scope_requirement
                        .allowed_models_field
                    }
                  </strong>
                  <ul aria-label="Multi-model first request smoke matrix">
                    {firstRunMultiModelSmokeMatrix.requests.map((request) => (
                      <li
                        data-personal-onboarding-multi-model-smoke-row={
                          request.model_id
                        }
                        key={request.model_id}
                      >
                        <a
                          href={withWorkspaceId(
                            request.playground_href,
                            activeWorkspaceId,
                          )}
                        >
                          {request.name}
                        </a>
                        <span>
                          {request.provider} ·{" "}
                          {request.reason.replace("_", " ")}
                        </span>
                        <code>{request.key_scope.allowed_models_value}</code>
                        <pre>
                          {JSON.stringify(request.request_body, null, 2)}
                        </pre>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
              {firstRunSmokePacket ? (
                <div
                  className="first-run-smoke-pack"
                  data-personal-onboarding-first-success-smoke={
                    firstRunSmokePacket.blocked_until.length === 0
                      ? "ready"
                      : "blocked"
                  }
                >
                  <div>
                    <strong>First-success smoke pack</strong>
                    <span>{firstRunSmokePacket.next_operator_step}</span>
                  </div>
                  <pre>{firstRunSmokePacket.curl_command}</pre>
                  <ul aria-label="First-success acceptance checks">
                    {firstRunSmokePacket.acceptance_checks.map((check) => (
                      <li key={check}>{check}</li>
                    ))}
                  </ul>
                  {firstRunSupportHandoffContract ? (
                    <div
                      className="first-run-support-handoff-contract"
                      data-personal-onboarding-support-handoff-contract={
                        firstRunSupportHandoffContract.copy_object
                      }
                    >
                      <span>Support handoff contract</span>
                      <strong>
                        {firstRunSupportHandoffContract.copy_object}
                      </strong>
                      <dl>
                        <div>
                          <dt>UI selector</dt>
                          <dd>{firstRunSupportHandoffContract.ui_selector}</dd>
                        </div>
                        <div>
                          <dt>Redaction</dt>
                          <dd>
                            {
                              firstRunSupportHandoffContract.redaction
                                .required_header_policy
                            }
                          </dd>
                        </div>
                        <div>
                          <dt>Evidence links</dt>
                          <dd>
                            {[
                              firstRunSupportHandoffContract.dashboard_hrefs
                                .usage_activity,
                              firstRunSupportHandoffContract.dashboard_hrefs
                                .billing_ledger,
                              firstRunSupportHandoffContract.dashboard_hrefs
                                .api_keys,
                            ].join(" / ")}
                          </dd>
                        </div>
                      </dl>
                      <ul aria-label="Support handoff required fields">
                        {firstRunSupportHandoffContract.required_fields.map(
                          (field) => (
                            <li key={field}>{field}</li>
                          ),
                        )}
                      </ul>
                    </div>
                  ) : null}
                  {firstRunPostSuccessVerification ? (
                    <div
                      className="first-run-post-success-verification"
                      data-personal-onboarding-post-success-verification="ready"
                    >
                      <span>Post-success verification</span>
                      <strong>
                        {firstRunPostSuccessVerification.support_copy_object}
                      </strong>
                      <ul aria-label="Post-success verification panels">
                        {firstRunPostSuccessVerification.required_panels.map(
                          (panel) => (
                            <li key={panel.key}>
                              <a href={panel.href}>{panel.label}</a>
                              <span>{panel.expected_evidence}</span>
                            </li>
                          ),
                        )}
                      </ul>
                    </div>
                  ) : null}
                  {firstRunRuntimeResolutionContract ? (
                    <div
                      className="first-run-runtime-resolution"
                      data-personal-onboarding-first-success-runtime-resolution="ready"
                    >
                      <span>Runtime blocker recovery</span>
                      <strong>
                        {firstRunRuntimeResolutionContract.next_action}
                      </strong>
                      <ul aria-label="First-success runtime recovery entrypoints">
                        {firstRunRuntimeResolutionContract.dashboard_entrypoints.map(
                          (href) => (
                            <li key={href}>
                              <a href={href}>{href}</a>
                            </li>
                          ),
                        )}
                      </ul>
                      <p>
                        {firstRunRuntimeResolutionContract.support_copy.join(
                          " ",
                        )}
                      </p>
                      <div
                        className="first-run-runtime-resolution-matrix"
                        data-personal-onboarding-first-success-runtime-resolution-matrix="ready"
                      >
                        <span>Quota and BYOK recovery matrix</span>
                        <ul aria-label="First-success quota and BYOK recovery matrix">
                          {firstRunRuntimeResolutionContract.recovery_matrix.map(
                            (item) => (
                              <li
                                data-personal-onboarding-first-success-runtime-resolution-action={
                                  item.key
                                }
                                key={item.key}
                              >
                                <a href={item.href}>{item.label}</a>
                                <code>{item.blocker_code}</code>
                                <p>{item.system_fact}</p>
                              </li>
                            ),
                          )}
                        </ul>
                      </div>
                      <div
                        className="first-run-runtime-resolution-support-packet"
                        data-personal-onboarding-first-success-runtime-resolution-support-packet="ready"
                      >
                        <span>Provider recovery support packet</span>
                        <ul aria-label="First-success provider recovery support packet fields">
                          {firstRunRuntimeResolutionContract.support_packet_contract.required_fields.map(
                            (field) => (
                              <li key={field}>
                                <code>{field}</code>
                              </li>
                            ),
                          )}
                        </ul>
                      </div>
                    </div>
                  ) : null}
                  {firstRunScopeRepairRetryVerification ? (
                    <div
                      className="first-run-scope-repair-retry-verification"
                      data-personal-onboarding-scope-repair-retry-verification="ready"
                    >
                      <span>
                        {t("dashboard.scopeRepairRetryVerificationEyebrow")}
                      </span>
                      <strong>
                        {t("dashboard.scopeRepairRetryVerificationTitle")}
                      </strong>
                      <p>{t("dashboard.scopeRepairRetryVerificationBody")}</p>
                      <dl>
                        <div>
                          <dt>
                            {t("dashboard.scopeRepairRetryVerificationHref")}
                          </dt>
                          <dd>
                            {
                              firstRunScopeRepairRetryVerification.expected_playground_return_href_template
                            }
                          </dd>
                        </div>
                        <div>
                          <dt>
                            {t("dashboard.scopeRepairRetryVerificationCopy")}
                          </dt>
                          <dd>
                            {
                              firstRunScopeRepairRetryVerification.support_copy_object
                            }
                          </dd>
                        </div>
                      </dl>
                      <ul
                        aria-label={t(
                          "dashboard.scopeRepairRetryVerificationSelectors",
                        )}
                      >
                        {firstRunScopeRepairRetryVerification.required_playground_selectors.map(
                          (selector) => (
                            <li key={selector}>{selector}</li>
                          ),
                        )}
                      </ul>
                      <ul
                        aria-label={t(
                          "dashboard.scopeRepairRetryVerificationFields",
                        )}
                      >
                        {firstRunScopeRepairRetryVerification.required_evidence_fields.map(
                          (field) => (
                            <li key={field}>{field}</li>
                          ),
                        )}
                      </ul>
                    </div>
                  ) : null}
                  {firstRunSecondModelSuccessVerification ? (
                    <div
                      className="first-run-second-model-success-verification"
                      data-personal-onboarding-second-model-success-verification="ready"
                    >
                      <span>
                        {t("dashboard.secondModelSuccessVerificationEyebrow")}
                      </span>
                      <strong>
                        {t("dashboard.secondModelSuccessVerificationTitle")}
                      </strong>
                      <p>{t("dashboard.secondModelSuccessVerificationBody")}</p>
                      <dl>
                        <div>
                          <dt>
                            {t("dashboard.secondModelSuccessVerificationHref")}
                          </dt>
                          <dd>
                            {
                              firstRunSecondModelSuccessVerification.expected_playground_handoff_href_template
                            }
                          </dd>
                        </div>
                        <div>
                          <dt>
                            {t("dashboard.secondModelSuccessVerificationCopy")}
                          </dt>
                          <dd>
                            {
                              firstRunSecondModelSuccessVerification.support_copy_object
                            }
                          </dd>
                        </div>
                      </dl>
                      <ul
                        aria-label={t(
                          "dashboard.secondModelSuccessVerificationDashboardSelectors",
                        )}
                      >
                        {firstRunSecondModelSuccessVerification.required_dashboard_selectors.map(
                          (selector) => (
                            <li key={selector}>{selector}</li>
                          ),
                        )}
                      </ul>
                      <ul
                        aria-label={t(
                          "dashboard.secondModelSuccessVerificationPlaygroundSelectors",
                        )}
                      >
                        {firstRunSecondModelSuccessVerification.required_playground_selectors.map(
                          (selector) => (
                            <li key={selector}>{selector}</li>
                          ),
                        )}
                      </ul>
                      <ul
                        aria-label={t(
                          "dashboard.secondModelSuccessVerificationFields",
                        )}
                      >
                        {firstRunSecondModelSuccessVerification.required_evidence_fields.map(
                          (field) => (
                            <li key={field}>{field}</li>
                          ),
                        )}
                      </ul>
                    </div>
                  ) : null}
                </div>
              ) : null}
            </section>
          )}

          {activeSection === "overview" && (
            <div className="dashboard-grid">
              <article>
                <span>API Keys</span>
                <strong>{keys.length}</strong>
                <p>{t("dashboard.apiKeyGetStartedBody")}</p>
                <button
                  className="dashboard-card-action"
                  data-dashboard-api-key-card-create-action="true"
                  onClick={() =>
                    focusApiKeyCreateTarget({
                      notice: t("dashboard.apiKeyGetStartedNotice"),
                    })
                  }
                  type="button"
                >
                  {t("dashboard.apiKeyGetStartedAction")}
                </button>
              </article>

              <article>
                <span>Gateway Endpoint</span>
                <strong>/v1/chat/completions</strong>
                <p>OpenAI-compatible chat completions are live.</p>
                <Link
                  className="model-detail-link"
                  search={{
                    ...emptyPlaygroundSearch,
                    workspace_id: activeWorkspaceId,
                  }}
                  to="/playground"
                >
                  Test in Playground
                </Link>
              </article>

              <article>
                <span>Provider Adapter</span>
                <strong>
                  {new Set(gatewayModels.map((model) => model.provider)).size}{" "}
                  providers
                </strong>
                <p>OpenAI and Anthropic routing are wired into this layer.</p>
              </article>

              <article>
                <span>Usage + Billing</span>
                <strong>
                  {formatKnownCostSubtotal(
                    usage.totalCostMicroUsd30d,
                    usage.unknownCostRequests,
                    formatUsdFromMicro,
                    t,
                  )}
                </strong>
                <p>
                  {usage.requests30d} requests and {usage.totalTokens30d} tokens
                  in the last 30 days.
                </p>
              </article>

              <article>
                <span>Credits</span>
                <strong>
                  {formatUsdFromMicro(creditWallet.balanceMicroUsd)}
                </strong>
                <p>
                  Successful requests debit this balance by estimated model
                  cost.
                </p>
              </article>

              <article>
                <span>Presets</span>
                <strong>{presetRows.length}</strong>
                <p>
                  Reusable OpenRouter-compatible request settings for repeated
                  calls.
                </p>
              </article>

              <article>
                <span>Quota</span>
                <strong>
                  {quota.requestsToday}/{quota.dailyRequestLimit} today
                </strong>
                <p>
                  {quota.dailyRequestsRemaining} requests left today.{" "}
                  {formatUsdFromMicro(quota.monthlyCostRemainingMicroUsd)} cost
                  room left this month.
                </p>
              </article>
            </div>
          )}

          {activeSection === "models" && (
            <section className="api-key-panel" id="models">
              <div className="dashboard-page-header">
                <div>
                  <h1 className="dashboard-page-title">{t("common.models")}</h1>
                  <p className="dashboard-page-subtitle">
                    {t("dashboard.modelDiscoveryBody")}
                  </p>
                </div>
              </div>

              <div
                className="dashboard-model-discovery"
                data-dashboard-model-discovery="openrouter-style"
              >
                <div
                  className="dashboard-model-discovery-controls"
                  data-dashboard-model-discovery-controls="true"
                >
                  <input
                    aria-label={t("dashboard.modelDiscoverySearch")}
                    className="key-name-input"
                    onChange={(event) =>
                      setModelDiscoveryQuery(event.target.value)
                    }
                    placeholder={t("dashboard.modelDiscoverySearchPlaceholder")}
                    value={modelDiscoveryQuery}
                  />
                  <select
                    aria-label={t("dashboard.modelDiscoveryProvider")}
                    className="key-name-input"
                    onChange={(event) =>
                      setModelDiscoveryProvider(event.target.value)
                    }
                    value={modelDiscoveryProvider}
                  >
                    <option value="all">
                      {t("dashboard.modelDiscoveryAllProviders")}
                    </option>
                    {modelDiscoveryProviderOptions.map((provider) => (
                      <option key={provider} value={provider}>
                        {provider}
                      </option>
                    ))}
                  </select>
                  <select
                    aria-label={t("dashboard.modelDiscoveryCapability")}
                    className="key-name-input"
                    onChange={(event) =>
                      setModelDiscoveryCapability(event.target.value)
                    }
                    value={modelDiscoveryCapability}
                  >
                    <option value="all">
                      {t("dashboard.modelDiscoveryAllCapabilities")}
                    </option>
                    <option value="text">text</option>
                    <option value="image">image</option>
                    <option value="tools">tools</option>
                    <option value="response_format">response_format</option>
                    <option value="reasoning">reasoning</option>
                  </select>
                  <input
                    aria-label={t("dashboard.modelDiscoveryMaxOutputPrice")}
                    className="key-name-input"
                    inputMode="decimal"
                    onChange={(event) =>
                      setModelDiscoveryMaxOutputPrice(event.target.value)
                    }
                    placeholder={t(
                      "dashboard.modelDiscoveryMaxOutputPricePlaceholder",
                    )}
                    value={modelDiscoveryMaxOutputPrice}
                  />
                  <input
                    aria-label={t("dashboard.modelDiscoveryMinContext")}
                    className="key-name-input"
                    inputMode="numeric"
                    onChange={(event) =>
                      setModelDiscoveryMinContext(event.target.value)
                    }
                    placeholder={t(
                      "dashboard.modelDiscoveryMinContextPlaceholder",
                    )}
                    value={modelDiscoveryMinContext}
                  />
                </div>

                <div
                  className="dashboard-model-discovery-summary"
                  data-dashboard-model-discovery-summary={
                    modelDiscoverySummary.models.length
                  }
                >
                  <dl>
                    <div>
                      <dt>{t("dashboard.modelDiscoveryMatches")}</dt>
                      <dd>
                        {modelDiscoverySummary.models.length}/
                        {modelDiscoverySummary.totalModels}
                      </dd>
                    </div>
                    <div>
                      <dt>{t("dashboard.modelDiscoveryProviders")}</dt>
                      <dd>{modelDiscoverySummary.providerCount}</dd>
                    </div>
                    <div>
                      <dt>{t("dashboard.modelDiscoveryCheapestOutput")}</dt>
                      <dd>
                        {modelDiscoverySummary.cheapestOutputModel
                          ? `$${modelDiscoverySummary.cheapestOutputModel.pricing.outputPerMillionUsd}/M`
                          : t("dashboard.modelDiscoveryNoMatches")}
                      </dd>
                    </div>
                    <div>
                      <dt>{t("dashboard.modelDiscoveryLargestContext")}</dt>
                      <dd>
                        {modelDiscoverySummary.largestContextModel
                          ? modelDiscoverySummary.largestContextModel.capabilities.contextWindow.toLocaleString()
                          : t("dashboard.modelDiscoveryNoMatches")}
                      </dd>
                    </div>
                  </dl>
                </div>

                {selectedDiscoveryModel ? (
                  <div
                    className="dashboard-model-discovery-selected"
                    data-dashboard-model-discovery-selected={
                      selectedDiscoveryModel.id
                    }
                  >
                    <div>
                      <span>{t("dashboard.modelDiscoverySelected")}</span>
                      <strong>{selectedDiscoveryModel.name}</strong>
                      <code>{selectedDiscoveryModel.id}</code>
                      <small>
                        ${selectedDiscoveryModel.pricing.inputPerMillionUsd}/M{" "}
                        {t("dashboard.modelDiscoveryInput")} · $
                        {selectedDiscoveryModel.pricing.outputPerMillionUsd}/M{" "}
                        {t("dashboard.modelDiscoveryOutput")} ·{" "}
                        {selectedDiscoveryModel.capabilities.contextWindow.toLocaleString()}{" "}
                        {t("dashboard.modelDiscoveryContext")}
                      </small>
                    </div>
                    <div className="dashboard-model-discovery-actions">
                      <Link
                        className="model-detail-link"
                        search={{
                          ...emptyPlaygroundSearch,
                          model: selectedDiscoveryModel.id,
                          workspace_id: activeWorkspaceId,
                        }}
                        to="/playground"
                      >
                        {t("dashboard.modelDiscoveryOpenPlayground")}
                      </Link>
                      <a
                        className="model-detail-link secondary"
                        href={getModelPath(selectedDiscoveryModel)}
                      >
                        {t("dashboard.modelDiscoveryDetails")}
                      </a>
                      <button
                        onClick={() =>
                          onUseDiscoveredModelForNewKey(
                            selectedDiscoveryModel.id,
                          )
                        }
                        type="button"
                      >
                        {t("dashboard.modelDiscoveryUseForKey")}
                      </button>
                    </div>
                  </div>
                ) : null}

                <div className="model-list">
                  {modelDiscoverySummary.models.length === 0 ? (
                    <p className="muted">
                      {t("dashboard.modelDiscoveryNoMatches")}
                    </p>
                  ) : (
                    modelDiscoverySummary.models.map((model) => (
                      <article
                        className="model-row dashboard-model-discovery-row"
                        data-dashboard-model-discovery-row={model.id}
                        key={model.id}
                      >
                        <div>
                          <strong>{model.name}</strong>
                          <code>{model.id}</code>
                          <small>
                            {model.provider} · $
                            {model.pricing.inputPerMillionUsd}/M{" "}
                            {t("dashboard.modelDiscoveryInput")} · $
                            {model.pricing.outputPerMillionUsd}/M{" "}
                            {t("dashboard.modelDiscoveryOutput")} ·{" "}
                            {model.capabilities.contextWindow.toLocaleString()}{" "}
                            {t("dashboard.modelDiscoveryContext")}
                            {model.fallbacks?.length
                              ? ` · ${t("dashboard.modelDiscoveryFallback")}: ${model.fallbacks
                                  .map((fallback) => fallback.upstreamModel)
                                  .join(", ")}`
                              : ""}
                          </small>
                          <small>
                            {model.capabilities.input.join(", ")} →{" "}
                            {model.capabilities.output.join(", ")} ·{" "}
                            {model.supportedParameters.slice(0, 5).join(", ") ||
                              t("dashboard.modelDiscoveryNoExtraParameters")}
                          </small>
                        </div>
                        <div className="dashboard-model-discovery-actions">
                          <button
                            onClick={() =>
                              setSelectedDiscoveryModelId(model.id)
                            }
                            type="button"
                          >
                            {t("dashboard.modelDiscoverySelect")}
                          </button>
                          <Link
                            className="model-detail-link"
                            search={{
                              ...emptyPlaygroundSearch,
                              model: model.id,
                              workspace_id: activeWorkspaceId,
                            }}
                            to="/playground"
                          >
                            {t("dashboard.modelDiscoveryOpenPlayground")}
                          </Link>
                        </div>
                      </article>
                    ))
                  )}
                </div>
              </div>
            </section>
          )}

          {activeSection === "providers" && (
            <section className="api-key-panel" id="providers">
              <div className="dashboard-page-header">
                <div>
                  <h1 className="dashboard-page-title">
                    {t("dashboard.providers")}
                  </h1>
                  <p className="dashboard-page-subtitle">
                    {t("dashboard.providerRuntimeSettingsBody")}
                  </p>
                </div>
              </div>

              <div
                className="dashboard-provider-runtime-settings"
                data-dashboard-provider-runtime-settings="ready"
              >
                <div
                  className="dashboard-provider-runtime-summary"
                  data-dashboard-provider-runtime-summary="true"
                >
                  <article>
                    <span>{t("dashboard.providerRuntimeProviders")}</span>
                    <strong>{providerRuntimeSummary.providers}</strong>
                    <p>{t("dashboard.providerRuntimeProvidersBody")}</p>
                  </article>
                  <article>
                    <span>{t("dashboard.providerRuntimeTraffic")}</span>
                    <strong>{providerRuntimeSummary.recentTraffic}</strong>
                    <p>{t("dashboard.providerRuntimeTrafficBody")}</p>
                  </article>
                  <article>
                    <span>{t("dashboard.providerRuntimeByok")}</span>
                    <strong>{providerRuntimeSummary.byokCredentials}</strong>
                    <p>{t("dashboard.providerRuntimeByokBody")}</p>
                  </article>
                  <article>
                    <span>{t("dashboard.providerRuntimeBlocked")}</span>
                    <strong>{providerRuntimeSummary.blocked}</strong>
                    <p>{t("dashboard.providerRuntimeBlockedBody")}</p>
                  </article>
                </div>

                <div
                  className="dashboard-provider-runtime-checklist"
                  data-dashboard-provider-channel-operator="true"
                >
                  <div>
                    <span>{t("dashboard.providerChannelOperatorEyebrow")}</span>
                    <strong>{t("dashboard.providerChannelOperatorTitle")}</strong>
                    <p>{t("dashboard.providerChannelOperatorBody")}</p>
                    <p role="note">
                      {t("dashboard.providerChannelOperatorAccessNote")}
                    </p>
                  </div>
                  <ProviderChannelOperatorController
                    labels={{
                      loadFailed: t("dashboard.providerChannelLoadFailed"),
                      loading: t("dashboard.providerChannelLoading"),
                      retry: t("dashboard.providerChannelRetry"),
                      updateFailed: t("dashboard.providerChannelUpdateFailed"),
                      updateSucceeded: t(
                        "dashboard.providerChannelUpdateSucceeded",
                      ),
                      operator: {
                        actions: t("dashboard.providerChannelActions"),
                        channel: t("dashboard.providerChannelChannel"),
                        credentialConfigured: t(
                          "dashboard.providerChannelCredentialConfigured",
                        ),
                        credentialMissing: t(
                          "dashboard.providerChannelCredentialMissing",
                        ),
                        credentials: t("dashboard.providerChannelCredentials"),
                        dataPolicy: t("dashboard.providerChannelDataPolicy"),
                        disable: t("dashboard.providerChannelDisable"),
                        disabled: t("dashboard.providerChannelDisabled"),
                        degraded: t("dashboard.providerChannelDegraded"),
                        empty: t("dashboard.providerChannelEmpty"),
                        enable: t("dashboard.providerChannelEnable"),
                        enabled: t("dashboard.providerChannelEnabled"),
                        failureCount: (count) =>
                          `${count} ${t("dashboard.providerChannelFailures")}`,
                        features: t("dashboard.providerChannelFeatures"),
                        health: t("dashboard.providerChannelHealth"),
                        priority: t("dashboard.providerChannelPriority"),
                        recoveryDue: t("dashboard.providerChannelRecoveryDue"),
                        recoveryNotRequired: t(
                          "dashboard.providerChannelRecoveryNotRequired",
                        ),
                        recoveryScheduled: (timestamp) =>
                          `${t("dashboard.providerChannelRecoveryScheduled")} ${timestamp}`,
                        saveRouting: t("dashboard.providerChannelSaveRouting"),
                        streaming: t("dashboard.providerChannelStreaming"),
                        structuredOutputs: t(
                          "dashboard.providerChannelStructuredOutputs",
                        ),
                        tableLabel: t("dashboard.providerChannelTableLabel"),
                        tools: t("dashboard.providerChannelTools"),
                        weight: t("dashboard.providerChannelWeight"),
                      },
                    }}
                  />
                </div>

                <div
                  className="dashboard-provider-runtime-checklist"
                  data-dashboard-provider-runtime-checklist="true"
                >
                  <div>
                    <span>
                      {t("dashboard.providerRuntimeChecklistEyebrow")}
                    </span>
                    <strong>
                      {t("dashboard.providerRuntimeChecklistTitle")}
                    </strong>
                    <p>{t("dashboard.providerRuntimeChecklistBody")}</p>
                  </div>
                  <ol>
                    <li>
                      <span>1</span>
                      <div>
                        <strong>
                          {t("dashboard.providerRuntimeChecklistEnv")}
                        </strong>
                        <p>{t("dashboard.providerRuntimeChecklistEnvBody")}</p>
                      </div>
                    </li>
                    <li>
                      <span>2</span>
                      <div>
                        <strong>
                          {t("dashboard.providerRuntimeChecklistPreflight")}
                        </strong>
                        <p>
                          {t("dashboard.providerRuntimeChecklistPreflightBody")}
                        </p>
                      </div>
                    </li>
                    <li>
                      <span>3</span>
                      <div>
                        <strong>
                          {t("dashboard.providerRuntimeChecklistRetry")}
                        </strong>
                        <p>
                          {t("dashboard.providerRuntimeChecklistRetryBody")}
                        </p>
                      </div>
                    </li>
                  </ol>
                </div>

                <div className="model-list">
                  {providerRuntimeSettings.map((provider) => (
                    <article
                      className="model-row dashboard-provider-runtime-row"
                      data-dashboard-provider-runtime-row={provider.provider}
                      key={provider.provider}
                    >
                      <div>
                        <strong>{provider.provider}</strong>
                        <small>
                          {provider.modelCount}{" "}
                          {t("dashboard.providerRuntimeModels")} ·{" "}
                          {provider.requests}{" "}
                          {t("dashboard.providerRuntimeRequests")} ·{" "}
                          {provider.errors}{" "}
                          {t("dashboard.providerRuntimeErrors")} ·{" "}
                          {(provider.errorRate * 100).toFixed(1)}% · avg{" "}
                          {provider.avgLatencyMs === null
                            ? t("activity.latencyUnavailable")
                            : `${provider.avgLatencyMs}ms`}
                        </small>
                      </div>
                      <dl>
                        <div>
                          <dt>{t("dashboard.providerRuntimeKeyEnv")}</dt>
                          <dd>{provider.keyEnv}</dd>
                        </div>
                        <div>
                          <dt>{t("dashboard.providerRuntimeBaseUrl")}</dt>
                          <dd>
                            {provider.baseUrlEnv} ·{" "}
                            {provider.defaultBaseUrlOrigin}
                          </dd>
                        </div>
                        <div>
                          <dt>{t("dashboard.providerRuntimeByokVault")}</dt>
                          <dd>
                            {provider.activeCredentialCount}/
                            {provider.credentialCount}
                          </dd>
                        </div>
                        <div>
                          <dt>{t("dashboard.providerRuntimeSampleModel")}</dt>
                          <dd>{provider.sampleModel}</dd>
                        </div>
                      </dl>
                      <div className="dashboard-provider-runtime-actions">
                        <span
                          data-dashboard-provider-runtime-status={
                            provider.status
                          }
                        >
                          {provider.status}
                        </span>
                        <a
                          data-dashboard-provider-runtime-preflight="true"
                          href={provider.preflightHref}
                        >
                          {t("dashboard.providerRuntimeOpenPreflight")}
                        </a>
                        <Link
                          search={{
                            ...emptyPlaygroundSearch,
                            model: provider.sampleModel,
                            workspace_id: activeWorkspaceId,
                          }}
                          to="/playground"
                        >
                          {t("dashboard.providerRuntimeOpenPlayground")}
                        </Link>
                      </div>
                    </article>
                  ))}
                </div>
              </div>
            </section>
          )}

          {activeSection === "byok" && (
            <section className="api-key-panel" id="byok">
              <div className="dashboard-page-header">
                <div>
                  <h1 className="dashboard-page-title">BYOK</h1>
                  <p className="dashboard-page-subtitle">
                    Bring your own provider API keys.
                  </p>
                </div>
              </div>

              {!byokDetail ? (
                <>
                  <div className="workspace-tabs">
                    <button
                      data-slot="workspace-tab"
                      type="button"
                      aria-selected="true"
                    >
                      {t("workspaceUi.providers")}
                    </button>
                  </div>
                  <div className="workspace-info">
                    <p>{t("workspaceUi.byokDesc")}</p>
                    <input
                      className="or-search-input"
                      type="search"
                      aria-label={t("workspaceUi.searchProviders")}
                      placeholder={t("workspaceUi.searchProviders")}
                      value={byokSearch}
                      onChange={(e) => setByokSearch(e.target.value)}
                    />
                  </div>
                  <h3 className="or-subsection-title">
                    {t("workspaceUi.availableProviders")}
                  </h3>
                  <div className="workspace-provider-list">
                    {byokProviderOptions
                      .filter(([, name]) =>
                        name.toLowerCase().includes(byokSearch.toLowerCase()),
                      )
                      .map(([id, name]) => (
                        <button
                          className="workspace-provider-row"
                          data-slot="provider-row"
                          type="button"
                          key={id}
                          onClick={() => {
                            setByokProvider(id);
                            setByokDetail(true);
                            setByokError("");
                          }}
                        >
                          <span className="or-provider-logo">{name[0]}</span>
                          <span>{name}</span>
                          <span className="workspace-provider-status">
                            {byokCredentials.some(
                              (key) =>
                                key.provider === id &&
                                !key.disabledAt &&
                                (!key.workspaceId ||
                                  key.workspaceId === activeWorkspaceId),
                            )
                              ? t("workspaceUi.configured")
                              : t("workspaceUi.notConfigured")}
                          </span>
                          <span>›</span>
                        </button>
                      ))}
                  </div>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    className="credits-link"
                    onClick={() => setByokDetail(false)}
                  >
                    ← BYOK
                  </button>
                  <h2 className="or-subsection-title">
                    {
                      byokProviderOptions.find(
                        ([id]) => id === byokProvider,
                      )?.[1]
                    }
                  </h2>
                  <div className="workspace-info">
                    <div>
                      <strong>{t("workspaceUi.providerKeys")}</strong>
                      <p>{t("workspaceUi.byokDesc")}</p>
                    </div>
                  </div>
                  <div className="router-sim-grid">
                    <select
                      aria-label="BYOK provider"
                      className="key-name-input"
                      onChange={(event) => setByokProvider(event.target.value)}
                      value={byokProvider}
                    >
                      {byokProviderOptions.map(([id, name]) => (
                        <option key={id} value={id}>
                          {name}
                        </option>
                      ))}
                    </select>
                    <input
                      aria-label="BYOK credential name"
                      className="key-name-input"
                      onChange={(event) => setByokName(event.target.value)}
                      placeholder="Credential name"
                      value={byokName}
                    />
                    <input
                      aria-label="BYOK provider key"
                      className="key-name-input"
                      onChange={(event) =>
                        setByokProviderKey(event.target.value)
                      }
                      placeholder="Provider API key"
                      type="password"
                      value={byokProviderKey}
                    />
                  </div>

                  <Button
                    className="h-11 text-sm"
                    disabled={!byokName.trim() || !byokProviderKey.trim()}
                    onClick={() =>
                      void onCreateByokCredential().catch(() =>
                        setByokError(t("workspaceUi.saveError")),
                      )
                    }
                    type="button"
                  >
                    {t("section.save")}
                  </Button>

                  {byokError && (
                    <p role="alert" className="workspace-form-error">
                      {byokError}
                    </p>
                  )}
                  <div className="api-key-list byok-list">
                    {byokCredentials.length === 0 ? (
                      <p className="muted">No provider keys saved yet.</p>
                    ) : (
                      byokCredentials
                        .filter(
                          (credential) =>
                            credential.provider === byokProvider &&
                            (!credential.workspaceId ||
                              credential.workspaceId === activeWorkspaceId),
                        )
                        .map((credential) => (
                          <div className="api-key-row" key={credential.id}>
                            <div>
                              <strong>{credential.name}</strong>
                              <span>
                                {credential.provider} · {credential.keyPrefix}
                                ...
                                {credential.keyLast4}
                              </span>
                              <small>
                                Created{" "}
                                {new Date(
                                  credential.createdAt,
                                ).toLocaleString()}
                              </small>
                            </div>
                            <Button
                              className="h-11 text-sm"
                              onClick={() =>
                                onRevokeByokCredential(credential.id)
                              }
                              type="button"
                            >
                              Revoke
                            </Button>
                          </div>
                        ))
                    )}
                  </div>
                </>
              )}
            </section>
          )}

          {activeSection === "routing-simulator" && (
            <section className="api-key-panel" id="router-sim">
              <div className="dashboard-page-header">
                <div>
                  <h1 className="dashboard-page-title">Router Sim</h1>
                  <p className="dashboard-page-subtitle">
                    Simulate routing decisions across your configured providers.
                  </p>
                </div>
              </div>

              <div className="router-sim-grid">
                <select
                  aria-label="Router simulation model"
                  className="key-name-input"
                  onChange={(event) => setRouterModel(event.target.value)}
                  value={routerModel}
                >
                  {gatewayModels.map((model) => (
                    <option key={model.id} value={model.id}>
                      {model.id}
                    </option>
                  ))}
                </select>
                <input
                  aria-label="Provider only list"
                  className="key-name-input"
                  onChange={(event) => setRouterOnly(event.target.value)}
                  placeholder="Only providers, comma-separated"
                  value={routerOnly}
                />
                <input
                  aria-label="Provider ignore list"
                  className="key-name-input"
                  onChange={(event) => setRouterIgnore(event.target.value)}
                  placeholder="Ignore providers, comma-separated"
                  value={routerIgnore}
                />
                <input
                  aria-label="Provider order list"
                  className="key-name-input"
                  onChange={(event) => setRouterOrder(event.target.value)}
                  placeholder="Provider order, comma-separated"
                  value={routerOrder}
                />
                <select
                  aria-label="Provider sort"
                  className="key-name-input"
                  onChange={(event) => setRouterSort(event.target.value)}
                  value={routerSort}
                >
                  <option value="">Default order</option>
                  <option value="price">Sort by price</option>
                  <option value="latency">Sort by latency placeholder</option>
                  <option value="throughput">
                    Sort by throughput placeholder
                  </option>
                </select>
                <input
                  aria-label="Max input price"
                  className="key-name-input"
                  inputMode="decimal"
                  onChange={(event) =>
                    setRouterMaxInputPrice(event.target.value)
                  }
                  placeholder="Max input $/M"
                  value={routerMaxInputPrice}
                />
                <input
                  aria-label="Max output price"
                  className="key-name-input"
                  inputMode="decimal"
                  onChange={(event) =>
                    setRouterMaxOutputPrice(event.target.value)
                  }
                  placeholder="Max output $/M"
                  value={routerMaxOutputPrice}
                />
              </div>

              <div className="router-sim-options">
                <label className="key-checkbox">
                  <input
                    checked={routerStream}
                    onChange={(event) => setRouterStream(event.target.checked)}
                    type="checkbox"
                  />
                  <span>Stream</span>
                </label>
                <label className="key-checkbox">
                  <input
                    checked={routerJson}
                    onChange={(event) => setRouterJson(event.target.checked)}
                    type="checkbox"
                  />
                  <span>JSON response</span>
                </label>
                <label className="key-checkbox">
                  <input
                    checked={routerTools}
                    onChange={(event) => setRouterTools(event.target.checked)}
                    type="checkbox"
                  />
                  <span>Tools</span>
                </label>
              </div>

              <div className="router-sim-actions">
                <Button
                  className="h-11 text-sm"
                  onClick={onSimulateRouting}
                  type="button"
                >
                  Simulate route
                </Button>
                <Button
                  className="h-11 text-sm"
                  disabled={
                    !routerSimulation || Boolean(routerSimulation.error)
                  }
                  onClick={onCopyRoutingDiagnostic}
                  type="button"
                  variant="outline"
                >
                  Copy diagnosis
                </Button>
                {routerDiagnosticCopyStatus ? (
                  <span>{routerDiagnosticCopyStatus}</span>
                ) : null}
              </div>

              {routerSimulation ? (
                <div className="router-sim-result">
                  {routerSimulation.error ? (
                    <p className="muted">{routerSimulation.error}</p>
                  ) : (
                    <>
                      <strong>
                        {routerSimulation.selected
                          ? `${routerSimulation.selected.provider}:${routerSimulation.selected.upstreamModel}`
                          : "No route available"}
                      </strong>
                      <span>
                        {routerSimulation.route_count ?? 0} candidate routes
                      </span>
                      {routerSimulation.summary ? (
                        <span>{routerSimulation.summary}</span>
                      ) : null}
                      <div className="router-sim-explain">
                        <div>
                          <span className="router-sim-label">
                            Selected route
                          </span>
                          <strong>
                            {routerSimulation.selected
                              ? `${routerSimulation.selected.provider} can serve this request`
                              : "No provider can serve this policy"}
                          </strong>
                        </div>
                        <div>
                          <span className="router-sim-label">
                            Policy outcome
                          </span>
                          <strong>
                            {formatRoutingOutcome(routerSimulation)}
                          </strong>
                        </div>
                      </div>
                      {routerSimulation.routing_policy ? (
                        <pre className="code-sample compact">
                          <code>
                            {JSON.stringify(
                              {
                                routing_policy: routerSimulation.routing_policy,
                              },
                              null,
                              2,
                            )}
                          </code>
                        </pre>
                      ) : null}
                      <div className="api-key-list">
                        {(routerSimulation.routes ?? []).map((route) => (
                          <div
                            className="api-key-row"
                            key={`${route.provider}-${route.upstream_model}`}
                          >
                            <div>
                              <strong>
                                {route.index + 1}. {route.provider}
                                {route.selected ? " · selected" : ""}
                              </strong>
                              <span>
                                {route.upstream_model}
                                {" · "}
                                {formatRouteHealth(route)}
                              </span>
                              <span>
                                {formatRoutingPricingSummary(route.pricing)}
                              </span>
                              <span>
                                {formatRoutingSignalSummary(
                                  route.routing_signals,
                                )}
                              </span>
                              {formatRoutingPriceExceeded(route.pricing) ? (
                                <small className="router-sim-warning">
                                  {formatRoutingPriceExceeded(route.pricing)}
                                </small>
                              ) : null}
                            </div>
                          </div>
                        ))}
                      </div>
                      {routerSimulation.filtered_routes?.length ? (
                        <div className="router-sim-filtered">
                          <strong>Filtered routes</strong>
                          {routerSimulation.filtered_routes.map((route) => (
                            <div
                              className="router-sim-filtered-row"
                              key={`${route.provider}-${route.upstream_model}`}
                            >
                              <span>
                                {route.provider}:{route.upstream_model}
                              </span>
                              <small>
                                {route.reasons
                                  .map(formatRouteFilterReason)
                                  .join(" · ")}
                              </small>
                              {route.suggested_actions?.length ? (
                                <small className="router-sim-guidance">
                                  {route.suggested_actions.join(" · ")}
                                </small>
                              ) : null}
                              <small>
                                {formatRoutingPricingSummary(route.pricing)}
                              </small>
                              <small>
                                {formatRoutingSignalSummary(
                                  route.routing_signals,
                                )}
                              </small>
                              {formatRoutingPriceExceeded(route.pricing) ? (
                                <small className="router-sim-warning">
                                  {formatRoutingPriceExceeded(route.pricing)}
                                </small>
                              ) : null}
                            </div>
                          ))}
                        </div>
                      ) : null}
                    </>
                  )}
                </div>
              ) : null}
            </section>
          )}

          {activeSection === "presets" &&
            presetView === "list" &&
            presetRows.length > 0 && (
              <section className="api-key-panel" id="presets">
                <div className="dashboard-page-header">
                  <div>
                    <h1 className="dashboard-page-title">
                      {t("dashboard.presetsTitle")}
                    </h1>
                    <p className="dashboard-page-subtitle">
                      {t("dashboard.presetsBody")}
                    </p>
                  </div>
                  <button
                    type="button"
                    className="dashboard-keys-new-btn"
                    onClick={() => setPresetView("new")}
                  >
                    {t("section.newPreset")}
                  </button>
                </div>

                <div className="preset-toolbar">
                  <label>
                    <span>{t("dashboard.presetStatusFilter")}</span>
                    <select
                      onChange={(event) =>
                        onPresetStatusFilterChange(
                          event.currentTarget.value as PresetStatusFilter,
                        )
                      }
                      value={presetStatusFilter}
                    >
                      <option value="all">
                        {t("dashboard.presetStatusAll")}
                      </option>
                      <option value="active">
                        {t("dashboard.presetStatusActive")}
                      </option>
                      <option value="disabled">
                        {t("dashboard.presetStatusDisabled")}
                      </option>
                      <option value="archived">
                        {t("dashboard.presetStatusArchived")}
                      </option>
                    </select>
                  </label>
                  <label>
                    <span>{t("dashboard.presetSearch")}</span>
                    <input
                      onChange={(event) =>
                        setPresetSearch(event.currentTarget.value)
                      }
                      onKeyDown={(event) => {
                        if (event.key === "Enter") {
                          void loadPresetPage(
                            0,
                            presetStatusFilter,
                            presetSearch,
                          );
                        }
                      }}
                      placeholder={t("dashboard.presetSearchPlaceholder")}
                      value={presetSearch}
                    />
                  </label>
                  <Button
                    className="h-10 text-sm"
                    disabled={presetLoading}
                    onClick={() =>
                      loadPresetPage(0, presetStatusFilter, presetSearch)
                    }
                    type="button"
                  >
                    {t("dashboard.search")}
                  </Button>
                  <span>
                    {presetLoading
                      ? t("dashboard.loading")
                      : presetTotal === 0
                        ? `0 / ${presetTotal}`
                        : `${presetOffset + 1}-${Math.min(
                            presetOffset + presetRows.length,
                            presetTotal,
                          )} / ${presetTotal}`}
                  </span>
                  <Button
                    className="h-10 text-sm"
                    disabled={
                      presetLoading || visibleArchivablePresetIds.length === 0
                    }
                    onClick={onToggleVisiblePresetSelection}
                    type="button"
                  >
                    {visibleArchivablePresetIds.length > 0 &&
                    visibleArchivablePresetIds.every((id) =>
                      selectedPresetIds.includes(id),
                    )
                      ? t("dashboard.clearPresetSelection")
                      : t("dashboard.selectVisiblePresets")}
                  </Button>
                  <Button
                    className="h-10 text-sm"
                    disabled={presetLoading || selectedPresetIds.length === 0}
                    onClick={onArchiveSelectedPresets}
                    type="button"
                  >
                    {t("dashboard.archiveSelectedPresets")} (
                    {selectedPresetIds.length})
                  </Button>
                </div>

                <div className="api-key-list">
                  {presetRows.length === 0 ? (
                    <p className="muted">{t("dashboard.presetsEmpty")}</p>
                  ) : (
                    presetRows.map((preset) => (
                      <div className="api-key-row" key={preset.id}>
                        <label className="preset-select">
                          <input
                            checked={selectedPresetIds.includes(preset.id)}
                            disabled={preset.status === "archived"}
                            onChange={(event) =>
                              onTogglePresetSelection(
                                preset.id,
                                event.currentTarget.checked,
                              )
                            }
                            type="checkbox"
                          />
                          <span>{t("dashboard.selectPreset")}</span>
                        </label>
                        <div>
                          <strong>{preset.name}</strong>
                          <span>
                            {preset.slug} · {preset.status} · v
                            {preset.designatedVersion ?? "-"}
                          </span>
                          <small>
                            {t("dashboard.presetVersionHistory")}:{" "}
                            {preset.versionCount}
                          </small>
                          <small>
                            {preset.configKeys.length > 0
                              ? `${t("dashboard.presetConfigFields")}: ${preset.configKeys.join(", ")}`
                              : t("dashboard.presetNoConfigFields")}
                          </small>
                          {preset.systemPromptPreview ? (
                            <small>{preset.systemPromptPreview}</small>
                          ) : null}
                          <small>
                            {t("dashboard.updated")}{" "}
                            {new Date(preset.updatedAt).toLocaleString()}
                          </small>
                          {preset.versions.length > 0 ? (
                            <div className="preset-version-list">
                              {preset.versions.slice(0, 3).map((version) => (
                                <div
                                  className="preset-version-item"
                                  key={version.id}
                                >
                                  <small>
                                    v{version.version}
                                    {version.isDesignated
                                      ? ` · ${t("dashboard.presetCurrentVersion")}`
                                      : ""}
                                    {" · "}
                                    {version.configKeys.length > 0
                                      ? version.configKeys.join(", ")
                                      : t("dashboard.presetNoConfigFields")}
                                  </small>
                                  {!version.isDesignated ? (
                                    <Button
                                      className="h-8 text-xs"
                                      onClick={() =>
                                        onSetPresetDesignatedVersion(
                                          preset.id,
                                          version.id,
                                        )
                                      }
                                      type="button"
                                    >
                                      {t("dashboard.presetMakeCurrent")}
                                    </Button>
                                  ) : null}
                                </div>
                              ))}
                            </div>
                          ) : null}
                        </div>
                        <a
                          className="button-link secondary"
                          href={`/presets/${preset.slug}/responses`}
                        >
                          API
                        </a>
                        <Link
                          className="button-link secondary"
                          params={{ id: preset.id }}
                          to="/dashboard/presets/$id"
                        >
                          {t("dashboard.presetDetails")}
                        </Link>
                        <Button
                          className="h-11 text-sm"
                          onClick={() =>
                            onSetPresetStatus(
                              preset.id,
                              preset.status === "active"
                                ? "disabled"
                                : "active",
                            )
                          }
                          type="button"
                        >
                          {preset.status === "active"
                            ? t("dashboard.disablePreset")
                            : t("dashboard.enablePreset")}
                        </Button>
                        {preset.status !== "archived" ? (
                          <Button
                            className="h-11 text-sm"
                            onClick={() =>
                              onSetPresetStatus(preset.id, "archived")
                            }
                            type="button"
                          >
                            {t("dashboard.archivePreset")}
                          </Button>
                        ) : null}
                      </div>
                    ))
                  )}
                </div>

                <div className="preset-pagination">
                  <Button
                    className="h-10 text-sm"
                    disabled={presetLoading || presetOffset === 0}
                    onClick={() =>
                      loadPresetPage(
                        Math.max(0, presetOffset - PRESET_PAGE_SIZE),
                        presetStatusFilter,
                        presetSearch,
                      )
                    }
                    type="button"
                  >
                    {t("dashboard.previousPage")}
                  </Button>
                  <Button
                    className="h-10 text-sm"
                    disabled={presetLoading || !presetHasMore}
                    onClick={() =>
                      loadPresetPage(
                        presetOffset + PRESET_PAGE_SIZE,
                        presetStatusFilter,
                        presetSearch,
                      )
                    }
                    type="button"
                  >
                    {t("dashboard.nextPage")}
                  </Button>
                </div>
              </section>
            )}

          {activeSection === "top-models" && (
            <section className="api-key-panel" id="top-models">
              <div className="dashboard-page-header">
                <div>
                  <h1 className="dashboard-page-title">
                    {t("dashboard.topModels")}
                  </h1>
                  <p className="dashboard-page-subtitle">
                    {t("dashboard.topModels30d")}
                  </p>
                </div>
              </div>

              <div className="model-list">
                {modelUsage.length === 0 ? (
                  <p className="muted">No model usage yet.</p>
                ) : (
                  modelUsage.map((model) => (
                    <article
                      className="model-row"
                      key={`${model.provider}-${model.model}`}
                    >
                      <div>
                        <strong>{model.model}</strong>
                        <small>
                          {model.requests} requests · {model.totalTokens} tokens
                          ·{" "}
                          {formatKnownCostSubtotal(
                            model.totalCostMicroUsd,
                            model.unknownCostRequests,
                            formatUsdFromMicro,
                            t,
                          )}{" "}
                          · avg{" "}
                          {model.avgLatencyMs === null
                            ? t("activity.latencyUnavailable")
                            : `${model.avgLatencyMs}ms`}{" "}
                          · {model.errors} errors
                        </small>
                      </div>
                      <span>{model.provider}</span>
                    </article>
                  ))
                )}
              </div>
            </section>
          )}

          {(activeSection === "api-keys" || activeSection === "key-audit") && (
            <section
              className="api-key-panel dashboard-keys-panel"
              data-dashboard-api-keys-panel="true"
              id="api-keys"
            >
              <div className="dashboard-keys-page-header">
                <div>
                  <h1 className="dashboard-keys-page-title">API Keys</h1>
                  <p className="dashboard-keys-page-subtitle">
                    {t("workspaceUi.keysDesc")}{" "}
                    <Info
                      size={14}
                      aria-hidden="true"
                      style={{ display: "inline" }}
                    />
                  </p>
                </div>
                <button
                  className="dashboard-keys-new-btn"
                  onClick={() => {
                    setNewKeyWorkspaceId(activeWorkspaceId);
                    setShowCreateModal(true);
                  }}
                  type="button"
                >
                  + New Key
                </button>
              </div>

              {renderDashboardFirstRequestReceiptFocus({
                section: "api-keys",
                title: t("dashboard.firstSuccessEvidenceFocusApiKeys"),
                children: (
                  <>
                    {dashboardFirstRequestReceipt ? (
                      <dl
                        className="dashboard-first-success-evidence-summary"
                        data-dashboard-first-success-api-key-metadata-summary="true"
                      >
                        <div>
                          <dt>
                            {t("dashboard.firstSuccessEvidenceApiKeyName")}
                          </dt>
                          <dd>
                            {dashboardFirstRequestReceipt.api_key_name ??
                              t("dashboard.firstSuccessEvidenceApiKeyUnknown")}
                          </dd>
                        </div>
                        <div>
                          <dt>{t("dashboard.firstSuccessEvidenceApiKeyId")}</dt>
                          <dd>
                            {dashboardFirstRequestReceipt.api_key_id ?? "-"}
                          </dd>
                        </div>
                        <div>
                          <dt>
                            {t("dashboard.firstSuccessEvidenceApiKeyWorkspace")}
                          </dt>
                          <dd>
                            {dashboardFirstRequestReceipt.workspace_name ??
                              dashboardFirstRequestReceipt.workspace_id ??
                              t(
                                "dashboard.firstSuccessEvidenceApiKeyWorkspacePersonal",
                              )}
                          </dd>
                        </div>
                      </dl>
                    ) : null}
                  </>
                ),
              })}

              <section
                aria-labelledby="dashboard-api-key-automation-execution-policy-title"
                className="rounded-md border border-amber-500/40 bg-amber-500/10 p-3"
                data-dashboard-api-key-automation-execution-policy={
                  displayedApiKeyProductionReadinessGate
                    .automation_execution_policy.object
                }
              >
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className="font-medium"
                    id="dashboard-api-key-automation-execution-policy-title"
                  >
                    {t("dashboard.apiKeyAutomationExecutionPolicyTitle")}
                  </span>
                  <strong>
                    {t("dashboard.apiKeyAutomationExecutionPolicyBlocked")}
                  </strong>
                </div>
                <p>
                  {t(
                    "dashboard.apiKeyAutomationExecutionPolicyAuthorizationRequired",
                  )}
                </p>
                <p className="font-medium">
                  {t(
                    "dashboard.apiKeyAutomationExecutionPolicyRestrictedActions",
                  )}
                </p>
                <ul className="list-inside list-disc">
                  {displayedApiKeyProductionReadinessGate.automation_execution_policy.restricted_actions.map(
                    (action) => (
                      <li key={action}>
                        <code>{action}</code>
                      </li>
                    ),
                  )}
                </ul>
                <p className="muted">
                  {
                    displayedApiKeyProductionReadinessGate
                      .automation_execution_policy.next_operator_step
                  }
                </p>
              </section>

              {false && (
                <div
                  hidden
                  className="dashboard-key-limit-readiness"
                  data-dashboard-api-key-limit-readiness="true"
                >
                  <div>
                    <span>{t("dashboard.apiKeyLimitReadiness")}</span>
                    <strong>
                      {displayedApiKeyLimitSupport.risk_codes.length > 0
                        ? t("dashboard.apiKeyLimitReadinessNeedsReview")
                        : t("dashboard.apiKeyLimitReadinessClear")}
                    </strong>
                    <p>{displayedApiKeyLimitSupport.next_operator_step}</p>
                  </div>
                  <dl>
                    <div>
                      <dt>{t("dashboard.apiKeyLimitActive")}</dt>
                      <dd>{displayedApiKeyLimitSummary.active_keys}</dd>
                    </div>
                    <div>
                      <dt>{t("dashboard.apiKeyLimitBudgeted")}</dt>
                      <dd>{displayedApiKeyLimitSummary.budgeted_keys}</dd>
                    </div>
                    <div>
                      <dt>{t("dashboard.apiKeyLimitRateLimited")}</dt>
                      <dd>{displayedApiKeyLimitSummary.rate_limited_keys}</dd>
                    </div>
                    <div>
                      <dt>{t("dashboard.apiKeyLimitUnlimited")}</dt>
                      <dd>
                        {displayedApiKeyLimitSummary.unlimited_active_keys}
                      </dd>
                    </div>
                    <div>
                      <dt>{t("dashboard.apiKeyLimitExhausted")}</dt>
                      <dd>
                        {displayedApiKeyLimitSummary.exhausted_budget_keys}
                      </dd>
                    </div>
                  </dl>
                  <div className="dashboard-key-limit-actions">
                    <a href={displayedApiKeyLimitSupport.support_ticket_href}>
                      {t("dashboard.apiKeyLimitSupportBrief")}
                    </a>
                    <Button
                      className="h-10 text-sm"
                      data-api-key-limit-readiness-submit="record_api_key_limit_readiness_review"
                      disabled={isSubmittingApiKeyLimitReview}
                      onClick={onSubmitApiKeyLimitReadinessReview}
                      type="button"
                    >
                      {isSubmittingApiKeyLimitReview
                        ? t("dashboard.apiKeyLimitReviewSubmitting")
                        : t("dashboard.apiKeyLimitReviewSubmit")}
                    </Button>
                    <code>
                      {displayedApiKeyLimitSupport.risk_codes.join(", ") ||
                        "clear"}
                    </code>
                  </div>
                  <div
                    hidden
                    className="dashboard-key-production-readiness-gate"
                    data-dashboard-api-key-production-readiness-gate={
                      displayedApiKeyProductionReadinessGate.object
                    }
                  >
                    <div>
                      <span>
                        {t("dashboard.apiKeyProductionReadinessGate")}
                      </span>
                      <strong>
                        {displayedApiKeyProductionReadinessGate.limit_risk_review_required
                          ? t(
                              "dashboard.apiKeyProductionReadinessReviewRequired",
                            )
                          : t("dashboard.apiKeyProductionReadinessReady")}
                      </strong>
                      <p>
                        {
                          displayedApiKeyProductionReadinessGate.next_operator_step
                        }
                      </p>
                    </div>
                    <dl>
                      <div>
                        <dt>
                          {t(
                            "dashboard.apiKeyProductionReadinessCreateAllowed",
                          )}
                        </dt>
                        <dd>
                          {displayedApiKeyProductionReadinessGate.create_key_allowed_now
                            ? t("dashboard.apiKeyProductionReadinessYes")
                            : t("dashboard.apiKeyProductionReadinessNo")}
                        </dd>
                      </div>
                      <div>
                        <dt>
                          {t("dashboard.apiKeyProductionReadinessModelsProbe")}
                        </dt>
                        <dd>
                          {displayedApiKeyProductionReadinessGate.models_probe_required_after_create
                            ? t("dashboard.apiKeyProductionReadinessYes")
                            : t("dashboard.apiKeyProductionReadinessNo")}
                        </dd>
                      </div>
                      <div>
                        <dt>
                          {t("dashboard.apiKeyProductionReadinessCloseout")}
                        </dt>
                        <dd>
                          {
                            displayedApiKeyProductionReadinessGate.closeout_status
                          }
                        </dd>
                      </div>
                    </dl>
                    <div
                      className="dashboard-key-production-preflight"
                      data-dashboard-api-key-production-preflight="true"
                    >
                      <span>
                        {t("dashboard.apiKeyProductionReadinessPreflight")}
                      </span>
                      <code
                        data-dashboard-api-key-production-launch-blockers={
                          displayedApiKeyProductionReadinessGate.launch_blocker_codes.join(
                            ",",
                          ) || "none"
                        }
                      >
                        {displayedApiKeyProductionReadinessGate.launch_blocker_codes.join(
                          ", ",
                        ) || t("dashboard.apiKeyProductionReadinessNoBlockers")}
                      </code>
                      <dl>
                        <div>
                          <dt>
                            {t(
                              "dashboard.apiKeyProductionReadinessPreflightPassed",
                            )}
                          </dt>
                          <dd>
                            {
                              displayedApiKeyProductionReadinessGate
                                .preflight_summary.passed_items
                            }
                          </dd>
                        </div>
                        <div>
                          <dt>
                            {t(
                              "dashboard.apiKeyProductionReadinessPreflightBlocked",
                            )}
                          </dt>
                          <dd>
                            {
                              displayedApiKeyProductionReadinessGate
                                .preflight_summary.blocked_items
                            }
                          </dd>
                        </div>
                        <div>
                          <dt>
                            {t(
                              "dashboard.apiKeyProductionReadinessPreflightPending",
                            )}
                          </dt>
                          <dd>
                            {
                              displayedApiKeyProductionReadinessGate
                                .preflight_summary.pending_items
                            }
                          </dd>
                        </div>
                      </dl>
                      <ul>
                        {displayedApiKeyProductionReadinessGate.preflight_items.map(
                          (item) => (
                            <li
                              data-dashboard-api-key-production-preflight-item={
                                item.code
                              }
                              key={item.code}
                            >
                              <span>{item.code}</span>
                              <strong>{item.status}</strong>
                              <a href={item.evidence_href}>
                                {t(
                                  "dashboard.apiKeyProductionReadinessEvidence",
                                )}
                              </a>
                            </li>
                          ),
                        )}
                      </ul>
                      <div
                        className="dashboard-key-production-probe-evidence"
                        data-dashboard-api-key-production-probe-evidence={
                          displayedApiKeyProductionReadinessGate
                            .models_probe_evidence.status
                        }
                      >
                        <span>
                          {t(
                            "dashboard.apiKeyProductionReadinessProbeEvidence",
                          )}
                        </span>
                        <strong>
                          {
                            displayedApiKeyProductionReadinessGate
                              .models_probe_evidence.status
                          }
                        </strong>
                        <code>
                          {
                            displayedApiKeyProductionReadinessGate
                              .models_probe_evidence.source
                          }
                        </code>
                        {displayedApiKeyProductionReadinessGate
                          .models_probe_evidence.evidence_href ? (
                          <a
                            href={
                              displayedApiKeyProductionReadinessGate
                                .models_probe_evidence.evidence_href ??
                              undefined
                            }
                          >
                            {t("dashboard.apiKeyProductionReadinessEvidence")}
                          </a>
                        ) : null}
                        <button
                          data-dashboard-api-key-production-submit-evidence={
                            displayedApiKeyProductionReadinessGate
                              .models_probe_evidence_request.body_template
                              .action
                          }
                          disabled={
                            isSubmittingNewKeyAuthenticatedSmokeSupport ||
                            !newKeyCreateReceipt ||
                            !newKeyModelsProbeReceipt?.ok ||
                            displayedApiKeyProductionReadinessGate
                              .models_probe_evidence_request.status ===
                              "satisfied"
                          }
                          onClick={onSubmitNewKeyAuthenticatedSmokeResult}
                          type="button"
                        >
                          {isSubmittingNewKeyAuthenticatedSmokeSupport
                            ? t(
                                "dashboard.apiKeyProductionReadinessSubmitEvidenceSubmitting",
                              )
                            : t(
                                "dashboard.apiKeyProductionReadinessSubmitEvidence",
                              )}
                        </button>
                        <p className="muted">
                          {newKeyModelsProbeReceipt?.ok
                            ? displayedApiKeyProductionReadinessGate
                                .models_probe_evidence_request
                                .next_operator_step
                            : t(
                                "dashboard.apiKeyProductionReadinessSubmitEvidenceRequiresProbe",
                              )}
                        </p>
                      </div>
                      <div
                        className="dashboard-key-production-first-chat-evidence"
                        data-dashboard-api-key-production-first-chat-evidence={
                          displayedApiKeyProductionReadinessGate
                            .models_probe_evidence.first_chat_evidence.status
                        }
                      >
                        <span>
                          {t(
                            "dashboard.apiKeyProductionReadinessFirstChatEvidence",
                          )}
                        </span>
                        <strong>
                          {
                            displayedApiKeyProductionReadinessGate
                              .models_probe_evidence.first_chat_evidence.status
                          }
                        </strong>
                        <code>
                          {displayedApiKeyProductionReadinessGate
                            .models_probe_evidence.first_chat_evidence
                            .endpoint ?? "/v1/chat/completions"}
                        </code>
                        <code>
                          {displayedApiKeyProductionReadinessGate
                            .models_probe_evidence.first_chat_evidence
                            .expected_object ?? "chat.completion"}
                        </code>
                        <span>
                          {displayedApiKeyProductionReadinessGate
                            .models_probe_evidence.first_chat_evidence
                            .usage_evidence_present
                            ? t(
                                "dashboard.apiKeyProductionReadinessFirstChatUsagePresent",
                              )
                            : t(
                                "dashboard.apiKeyProductionReadinessFirstChatUsageMissing",
                              )}
                        </span>
                        <p className="muted">
                          {
                            displayedApiKeyProductionReadinessGate
                              .models_probe_evidence.first_chat_evidence
                              .next_operator_step
                          }
                        </p>
                      </div>
                      <div
                        className="dashboard-key-production-first-chat-evidence dashboard-key-production-first-chat-debit-evidence"
                        data-dashboard-api-key-production-first-chat-debit-evidence={
                          displayedApiKeyProductionReadinessGate
                            .models_probe_evidence.first_chat_debit_evidence
                            .evidence_ready
                            ? "ready"
                            : "missing"
                        }
                      >
                        <span>
                          {t(
                            "dashboard.apiKeyProductionReadinessFirstChatDebitEvidence",
                          )}
                        </span>
                        <strong>
                          {displayedApiKeyProductionReadinessGate
                            .models_probe_evidence.first_chat_debit_evidence
                            .evidence_ready
                            ? t(
                                "dashboard.apiKeyProductionReadinessFirstChatDebitReady",
                              )
                            : t(
                                "dashboard.apiKeyProductionReadinessFirstChatDebitMissing",
                              )}
                        </strong>
                        <code>
                          {displayedApiKeyProductionReadinessGate
                            .models_probe_evidence.first_chat_debit_evidence
                            .generation_id ?? "generation_pending"}
                        </code>
                        <span>
                          {t(
                            "dashboard.apiKeyProductionReadinessFirstChatCost",
                          )}
                          :{" "}
                          {displayedApiKeyProductionReadinessGate
                            .models_probe_evidence.first_chat_debit_evidence
                            .usage_cost_micro_usd === null
                            ? t(
                                "dashboard.apiKeyProductionReadinessFirstChatUsageCostMissing",
                              )
                            : formatUsdFromMicro(
                                displayedApiKeyProductionReadinessGate
                                  .models_probe_evidence
                                  .first_chat_debit_evidence
                                  .usage_cost_micro_usd ?? 0,
                              )}
                        </span>
                        <span>
                          {t(
                            "dashboard.apiKeyProductionReadinessFirstChatBalance",
                          )}
                          :{" "}
                          {displayedApiKeyProductionReadinessGate
                            .models_probe_evidence.first_chat_debit_evidence
                            .credits_balance_after_micro_usd === null
                            ? t(
                                "dashboard.apiKeyProductionReadinessFirstChatBalanceMissing",
                              )
                            : formatUsdFromMicro(
                                displayedApiKeyProductionReadinessGate
                                  .models_probe_evidence
                                  .first_chat_debit_evidence
                                  .credits_balance_after_micro_usd ?? 0,
                              )}
                        </span>
                        <span>
                          {displayedApiKeyProductionReadinessGate
                            .models_probe_evidence.first_chat_debit_evidence
                            .usage_cost_present
                            ? t(
                                "dashboard.apiKeyProductionReadinessFirstChatUsageCostPresent",
                              )
                            : t(
                                "dashboard.apiKeyProductionReadinessFirstChatUsageCostMissing",
                              )}
                        </span>
                        <span>
                          {displayedApiKeyProductionReadinessGate
                            .models_probe_evidence.first_chat_debit_evidence
                            .wallet_balance_header_present
                            ? t(
                                "dashboard.apiKeyProductionReadinessFirstChatBalancePresent",
                              )
                            : t(
                                "dashboard.apiKeyProductionReadinessFirstChatBalanceMissing",
                              )}
                        </span>
                        <div className="dashboard-key-production-first-chat-debit-links">
                          {displayedApiKeyProductionReadinessGate
                            .models_probe_evidence.first_chat_debit_evidence
                            .generation_href ? (
                            <a
                              href={
                                displayedApiKeyProductionReadinessGate
                                  .models_probe_evidence
                                  .first_chat_debit_evidence.generation_href ??
                                undefined
                              }
                            >
                              {t(
                                "dashboard.apiKeyProductionReadinessFirstChatGenerationLink",
                              )}
                            </a>
                          ) : null}
                          {displayedApiKeyProductionReadinessGate
                            .models_probe_evidence.first_chat_debit_evidence
                            .credits_href ? (
                            <a
                              href={
                                displayedApiKeyProductionReadinessGate
                                  .models_probe_evidence
                                  .first_chat_debit_evidence.credits_href ??
                                undefined
                              }
                            >
                              {t(
                                "dashboard.apiKeyProductionReadinessFirstChatCreditsLink",
                              )}
                            </a>
                          ) : null}
                          {displayedApiKeyProductionReadinessGate
                            .models_probe_evidence.first_chat_debit_evidence
                            .billing_ledger_href ? (
                            <a
                              href={
                                displayedApiKeyProductionReadinessGate
                                  .models_probe_evidence
                                  .first_chat_debit_evidence
                                  .billing_ledger_href ?? undefined
                              }
                            >
                              {t(
                                "dashboard.apiKeyProductionReadinessFirstChatLedgerLink",
                              )}
                            </a>
                          ) : null}
                        </div>
                        <p className="muted">
                          {
                            displayedApiKeyProductionReadinessGate
                              .models_probe_evidence.first_chat_debit_evidence
                              .next_operator_step
                          }
                        </p>
                      </div>
                      <div
                        className="dashboard-key-models-probe-operator-packet"
                        data-dashboard-api-key-models-probe-operator-packet={
                          displayedApiKeyProductionReadinessGate
                            .models_probe_operator_packet.status
                        }
                      >
                        <div>
                          <span>
                            {t(
                              "dashboard.apiKeyProductionReadinessModelsProbePacket",
                            )}
                          </span>
                          <strong>
                            {
                              displayedApiKeyProductionReadinessGate
                                .models_probe_operator_packet.status
                            }
                          </strong>
                          <code>
                            {displayedApiKeyProductionReadinessGate
                              .models_probe_operator_packet.blocker_code ??
                              "clear"}
                          </code>
                        </div>
                        <dl>
                          <div>
                            <dt>
                              {t(
                                "dashboard.apiKeyProductionReadinessProbePacketTest",
                              )}
                            </dt>
                            <dd>
                              {
                                displayedApiKeyProductionReadinessGate
                                  .models_probe_operator_packet.test_request
                                  .method
                              }{" "}
                              {
                                displayedApiKeyProductionReadinessGate
                                  .models_probe_operator_packet.test_request
                                  .endpoint
                              }
                            </dd>
                          </div>
                          <div>
                            <dt>
                              {t(
                                "dashboard.apiKeyProductionReadinessProbePacketSupport",
                              )}
                            </dt>
                            <dd>
                              {
                                displayedApiKeyProductionReadinessGate
                                  .models_probe_operator_packet
                                  .support_submit_request.method
                              }{" "}
                              {
                                displayedApiKeyProductionReadinessGate
                                  .models_probe_operator_packet
                                  .support_submit_request.endpoint
                              }
                            </dd>
                          </div>
                        </dl>
                        <textarea
                          data-dashboard-api-key-models-probe-operator-packet-body="true"
                          readOnly
                          value={JSON.stringify(
                            displayedApiKeyProductionReadinessGate
                              .models_probe_operator_packet
                              .support_submit_request.body_template,
                            null,
                            2,
                          )}
                        />
                        <ul>
                          {displayedApiKeyProductionReadinessGate.models_probe_operator_packet.acceptance_checks
                            .slice(0, 3)
                            .map((check) => (
                              <li key={check}>{check}</li>
                            ))}
                        </ul>
                        <p className="muted">
                          {
                            displayedApiKeyProductionReadinessGate
                              .models_probe_operator_packet.next_operator_step
                          }
                        </p>
                      </div>
                    </div>
                  </div>
                  {apiKeyLimitReviewStatus ? (
                    <p className="dashboard-key-limit-review-status">
                      {apiKeyLimitReviewStatus}
                    </p>
                  ) : null}
                </div>
              )}

              {false && (
                <div hidden className="dashboard-key-support-queues">
                  <div>
                    <span>{t("dashboard.keySupportQueues")}</span>
                    <strong>
                      {activeKeySupportQueueRows.length > 0
                        ? `${activeKeySupportQueueRows.reduce(
                            (total, queue) => total + queue.count,
                            0,
                          )} ${t("dashboard.keySupportQueueOpenFindings")}`
                        : t("dashboard.keySupportQueueClear")}
                    </strong>
                    <p>{t("dashboard.keySupportQueuesSummary")}</p>
                    <Button
                      className="h-10 text-sm"
                      onClick={onCopyBillingKeyAutomationHandoff}
                      type="button"
                    >
                      {t("dashboard.billingOpsKeyAutomationHandoffCopy")}
                    </Button>
                    {billingKeyAutomationHandoffStatus ? (
                      <p className="dashboard-copy-status" role="status">
                        {billingKeyAutomationHandoffStatus}
                      </p>
                    ) : null}
                  </div>
                  <div>
                    {keySupportQueueRows.map((queue) => (
                      <article key={queue.reason}>
                        <div>
                          <span>{queue.label}</span>
                          <strong>{queue.count}</strong>
                          <p>{queue.body}</p>
                        </div>
                        <div className="dashboard-key-support-links">
                          <a href={queue.resolve_href}>
                            {t("dashboard.resolve")}
                          </a>
                          <a href={queue.key_risk_href}>
                            {t("dashboard.queue")}
                          </a>
                          <a href={queue.remediation_plan_href}>
                            {t("dashboard.billingOpsKeyRemediationPlan")}
                          </a>
                          <a href={queue.remediation_next_input_href}>
                            {t("dashboard.billingOpsKeyRemediationNextInput")}
                          </a>
                          <a href={queue.audit_evidence_href}>
                            {t(
                              "dashboard.billingOpsKeyRemediationAuditEvidence",
                            )}
                          </a>
                          <a href={queue.automation_manifest_href}>
                            {t("dashboard.billingOpsKeyAutomationManifest")}
                          </a>
                          <a href={queue.automation_runbook_href}>
                            {t("dashboard.billingOpsKeyAutomationRunbook")}
                          </a>
                          <a href={queue.ticket_href}>
                            {t("dashboard.billingOpsKeyTicketDraft")}
                          </a>
                          <a href={queue.csv_href}>
                            {t("dashboard.downloadCsv")}
                          </a>
                          <a href={queue.report_href}>
                            {t("dashboard.supportReport")}
                          </a>
                        </div>
                        <small className="muted">
                          recent_events=
                          {buildBillingKeyRecentEventsInline(queue)} ·
                          audit:billing.key_risk_remediation.apply ·
                          manifest:billing.support_ticket_manifest.next_input ·
                          manifest:billing.support_automation_runbook
                        </small>
                      </article>
                    ))}
                  </div>
                </div>
              )}

              {false && (
                <div hidden className="api-key-list">
                  {workspaceOptions.map((workspace) => (
                    <div className="api-key-row" key={workspace.id}>
                      <div>
                        <strong>{formatWorkspaceOption(workspace)}</strong>
                        <span>
                          {t("dashboard.workspaceMonthlyBudget")}:{" "}
                          {workspace.monthly_budget_micro_usd
                            ? formatUsdFromMicro(
                                workspace.monthly_budget_micro_usd,
                              )
                            : t("dashboard.unlimitedWorkspaceBudget")}
                        </span>
                        <small>{t("dashboard.workspaceBudgetBody")}</small>
                        <input
                          aria-label={`${t("dashboard.workspaceMonthlyBudget")} for ${workspace.name}`}
                          className="key-name-input"
                          inputMode="decimal"
                          onChange={(event) =>
                            setWorkspaceBudgetInputs((current) => ({
                              ...current,
                              [workspace.id]: event.target.value,
                            }))
                          }
                          placeholder="Workspace monthly budget USD"
                          value={workspaceBudgetInputs[workspace.id] ?? ""}
                        />
                      </div>
                      <Button
                        className="h-11 text-sm"
                        onClick={() => onSaveWorkspaceBudget(workspace.id)}
                        type="button"
                      >
                        {t("dashboard.saveWorkspaceBudget")}
                      </Button>
                    </div>
                  ))}
                </div>
              )}

              <div
                hidden
                className="dashboard-api-key-create-target"
                data-dashboard-api-key-create-target="true"
                id="api-key-create"
              >
                {createKeyTargetNotice ? (
                  <p
                    className="dashboard-api-key-create-target-notice"
                    data-dashboard-api-key-create-target-notice="true"
                    role="status"
                  >
                    {createKeyTargetNotice}
                  </p>
                ) : null}
                <div className="dashboard-api-key-create-header">
                  <strong>{t("dashboard.createKeyFormTitle")}</strong>
                  <p>{t("dashboard.createKeyFormBody")}</p>
                </div>
                <ol
                  className="dashboard-api-key-get-started"
                  data-dashboard-api-key-get-started="true"
                >
                  <li>
                    <span>{t("dashboard.apiKeyGetStartedStep1")}</span>
                    <p>{t("dashboard.apiKeyGetStartedStep1Body")}</p>
                  </li>
                  <li>
                    <span>{t("dashboard.apiKeyGetStartedStep2")}</span>
                    <p>{t("dashboard.apiKeyGetStartedStep2Body")}</p>
                  </li>
                  <li>
                    <span>{t("dashboard.apiKeyGetStartedStep3")}</span>
                    <p>{t("dashboard.apiKeyGetStartedStep3Body")}</p>
                  </li>
                </ol>
              </div>
              {false && (
                <>
                  {createKeyError ? (
                    <p className="form-error" role="alert">
                      {createKeyError}
                    </p>
                  ) : null}
                  {createKeyFailureDiagnostic ? (
                    <div className="dashboard-inline-support-actions">
                      <Button
                        className="h-10 text-sm"
                        onClick={onCopyCreateKeyFailureDiagnostic}
                        type="button"
                      >
                        {t("dashboard.createKeyFailureDiagnosticCopy")}
                      </Button>
                      <Button
                        className="h-10 text-sm"
                        disabled={isCreating}
                        onClick={onCreateKey}
                        type="button"
                      >
                        {isCreating
                          ? t("dashboard.createKeyCreating")
                          : t("dashboard.createKeyFailureRetry")}
                      </Button>
                      <a
                        className="button-link secondary"
                        href="/api/keys"
                        rel="noreferrer"
                        target="_blank"
                      >
                        {t("dashboard.createKeyFailureCheckReadiness")}
                      </a>
                      <a
                        className="button-link secondary"
                        href="/support#api-key-retry"
                      >
                        {t("dashboard.createKeyFailureOpenSupport")}
                      </a>
                      <Button
                        className="h-10 text-sm"
                        disabled={isSubmittingCreateKeyFailureSupport}
                        onClick={onSubmitCreateKeyFailureDiagnostic}
                        type="button"
                      >
                        {isSubmittingCreateKeyFailureSupport
                          ? t("dashboard.createKeyFailureSupportSubmitting")
                          : t("dashboard.createKeyFailureSupportSubmit")}
                      </Button>
                      {createKeyFailureSupportStatus ? (
                        <p className="dashboard-copy-status" role="status">
                          {createKeyFailureSupportStatus}
                        </p>
                      ) : null}
                      {createKeyFailureDiagnosticCopyStatus ? (
                        <p className="dashboard-copy-status" role="status">
                          {createKeyFailureDiagnosticCopyStatus}
                        </p>
                      ) : (
                        <p className="muted">
                          {t("dashboard.createKeyFailureDiagnosticBody")}
                        </p>
                      )}
                    </div>
                  ) : null}
                  <div
                    className="dashboard-api-key-create-fields"
                    data-dashboard-api-key-create-fields="true"
                  >
                    <label className="dashboard-api-key-create-field">
                      <span>{t("dashboard.createKeyNameLabel")}</span>
                      <input
                        aria-label={t("dashboard.createKeyNameLabel")}
                        className="key-name-input"
                        onChange={(event) => setKeyName(event.target.value)}
                        ref={keyNameInputRef}
                        value={keyName}
                      />
                    </label>
                    <label className="dashboard-api-key-create-field wide">
                      <span>{t("dashboard.createKeyAllowedModelsLabel")}</span>
                      <input
                        aria-label={t("dashboard.createKeyAllowedModelsLabel")}
                        className="key-name-input model-allowlist-input"
                        onChange={(event) =>
                          setNewKeyAllowedModels(event.target.value)
                        }
                        placeholder={t(
                          "dashboard.createKeyAllowedModelsPlaceholder",
                        )}
                        value={newKeyAllowedModels}
                      />
                    </label>
                    {newKeyCreateConfirmation ? (
                      <div
                        className="dashboard-api-key-create-confirmation"
                        data-dashboard-api-key-create-confirmation={
                          newKeyAllowedModelIds.length > 0
                            ? "scoped"
                            : "all-models"
                        }
                      >
                        <span>
                          {t("dashboard.createKeyConfirmationEyebrow")}
                        </span>
                        <strong>
                          {createKeyAllowedModelPreviewName
                            ? createKeyAllowedModelPreviewName
                            : newKeyAllowedModelIds.length > 1
                              ? t(
                                  "dashboard.createKeyConfirmationMultipleModels",
                                )
                              : t("dashboard.createKeyConfirmationAllModels")}
                        </strong>
                        <dl>
                          <div>
                            <dt>
                              {t(
                                "dashboard.createKeyConfirmationAllowedModels",
                              )}
                            </dt>
                            <dd>
                              <code>
                                {newKeyAllowedModelIds.length > 0
                                  ? newKeyAllowedModelIds.join(", ")
                                  : t(
                                      "dashboard.createKeyConfirmationBlankAllowed",
                                    )}
                              </code>
                            </dd>
                          </div>
                          <div>
                            <dt>
                              {t("dashboard.createKeyConfirmationProvider")}
                            </dt>
                            <dd>
                              {createKeyAllowedModelPreviewProvider ??
                                t(
                                  "dashboard.createKeyConfirmationProviderVaries",
                                )}
                            </dd>
                          </div>
                          <div>
                            <dt>
                              {t("dashboard.createKeyConfirmationNextStep")}
                            </dt>
                            <dd>
                              {t("dashboard.createKeyConfirmationNextStepBody")}
                            </dd>
                          </div>
                        </dl>
                        <p>
                          {newKeyAllowedModelIds.length > 0
                            ? t("dashboard.createKeyConfirmationScopedBody")
                            : t("dashboard.createKeyConfirmationAllModelsBody")}
                        </p>
                      </div>
                    ) : null}
                    {createKeyPendingNextModelView ? (
                      <div
                        className="dashboard-api-key-next-model-create-context"
                        data-dashboard-api-key-next-model-create-context={
                          createKeyPendingNextModelView!.status
                        }
                      >
                        <div>
                          <span>
                            {t("dashboard.createKeyNextModelContextEyebrow")}
                          </span>
                          <strong>
                            {createKeyPendingNextModelView!.modelName}
                          </strong>
                        </div>
                        <dl>
                          <div>
                            <dt>
                              {t("dashboard.createKeyNextModelContextCost")}
                            </dt>
                            <dd>
                              {createKeyPendingNextModelView!.costMicroUsd ===
                              null
                                ? t(
                                    "dashboard.playgroundFirstSuccessNextReadinessCostUnknown",
                                  )
                                : formatUsdFromMicro(
                                    createKeyPendingNextModelView!
                                      .costMicroUsd ?? 0,
                                  )}
                            </dd>
                          </div>
                          <div>
                            <dt>
                              {t("dashboard.createKeyNextModelContextWallet")}
                            </dt>
                            <dd>
                              {createKeyPendingNextModelView!.walletCovers
                                ? t(
                                    "dashboard.playgroundFirstSuccessNextReadinessWalletCovers",
                                  )
                                : t(
                                    "dashboard.playgroundFirstSuccessNextReadinessWalletLow",
                                  )}
                            </dd>
                          </div>
                          <div>
                            <dt>
                              {t("dashboard.createKeyNextModelContextNext")}
                            </dt>
                            <dd>
                              {t("dashboard.createKeyNextModelContextNextBody")}
                            </dd>
                          </div>
                        </dl>
                      </div>
                    ) : null}
                    {newKeyCreatePreflight ? (
                      <div
                        className="dashboard-api-key-create-preflight"
                        data-dashboard-api-key-create-preflight={
                          newKeyCreatePreflightReadyCount ===
                          newKeyCreatePreflightChecks.length
                            ? "ready"
                            : "needs-review"
                        }
                      >
                        <div className="dashboard-api-key-create-preflight-header">
                          <span>
                            {t("dashboard.createKeyPreflightEyebrow")}
                          </span>
                          <strong>
                            {t("dashboard.createKeyPreflightTitle")}{" "}
                            {newKeyCreatePreflightReadyCount}/
                            {newKeyCreatePreflightChecks.length}
                          </strong>
                        </div>
                        <ul>
                          {newKeyCreatePreflightChecks.map((check) => (
                            <li
                              data-dashboard-api-key-create-preflight-check={
                                check.key
                              }
                              data-status={check.ready ? "ready" : "review"}
                              key={check.key}
                            >
                              <span aria-hidden="true">
                                {check.ready ? "OK" : "!"}
                              </span>
                              <div>
                                <strong>{check.label}</strong>
                                <p>{check.value}</p>
                              </div>
                            </li>
                          ))}
                        </ul>
                      </div>
                    ) : null}
                    <div className="key-control-grid">
                      <label className="dashboard-api-key-create-field">
                        <span>{t("dashboard.createKeyRpmLabel")}</span>
                        <input
                          aria-label={t("dashboard.createKeyRpmLabel")}
                          className="key-name-input"
                          inputMode="numeric"
                          onChange={(event) =>
                            setNewKeyRequestsPerMinute(event.target.value)
                          }
                          placeholder={t("dashboard.createKeyRpmPlaceholder")}
                          value={newKeyRequestsPerMinute}
                        />
                      </label>
                      <label className="dashboard-api-key-create-field">
                        <span>{t("dashboard.createKeyTpmLabel")}</span>
                        <input
                          aria-label={t("dashboard.createKeyTpmLabel")}
                          className="key-name-input"
                          inputMode="numeric"
                          onChange={(event) =>
                            setNewKeyTokensPerMinute(event.target.value)
                          }
                          placeholder={t("dashboard.createKeyTpmPlaceholder")}
                          value={newKeyTokensPerMinute}
                        />
                      </label>
                      <label className="dashboard-api-key-create-field">
                        <span>
                          {t("dashboard.createKeyMonthlyBudgetLabel")}
                        </span>
                        <input
                          aria-label={t(
                            "dashboard.createKeyMonthlyBudgetLabel",
                          )}
                          className="key-name-input"
                          inputMode="decimal"
                          onChange={(event) =>
                            setNewKeyMonthlyBudget(event.target.value)
                          }
                          placeholder={t(
                            "dashboard.createKeyMonthlyBudgetPlaceholder",
                          )}
                          value={newKeyMonthlyBudget}
                        />
                      </label>
                      <label className="dashboard-api-key-create-field">
                        <span>{t("dashboard.createKeyBudgetResetLabel")}</span>
                        <select
                          aria-label={t("dashboard.createKeyBudgetResetLabel")}
                          className="key-name-input"
                          onChange={(event) =>
                            setNewKeyBudgetResetInterval(event.target.value)
                          }
                          value={newKeyBudgetResetInterval}
                        >
                          <option value="daily">
                            {t("dashboard.createKeyDailyReset")}
                          </option>
                          <option value="weekly">
                            {t("dashboard.createKeyWeeklyReset")}
                          </option>
                          <option value="monthly">
                            {t("dashboard.createKeyMonthlyReset")}
                          </option>
                        </select>
                      </label>
                      <label className="dashboard-api-key-create-field">
                        <span>{t("dashboard.createKeyExpirationLabel")}</span>
                        <input
                          aria-label={t("dashboard.createKeyExpirationLabel")}
                          className="key-name-input"
                          onChange={(event) =>
                            setNewKeyExpiresAt(event.target.value)
                          }
                          placeholder={t(
                            "dashboard.createKeyExpirationPlaceholder",
                          )}
                          type="datetime-local"
                          value={newKeyExpiresAt}
                        />
                      </label>
                      <label className="dashboard-api-key-create-field">
                        <span>{t("dashboard.keyWorkspace")}</span>
                        <select
                          aria-label={t("dashboard.keyWorkspace")}
                          className="key-name-input"
                          onChange={(event) =>
                            setNewKeyWorkspaceId(event.target.value)
                          }
                          value={newKeyWorkspaceId}
                        >
                          <option value="">
                            {t("dashboard.unassignedWorkspace")}
                          </option>
                          {workspaceOptions.map((workspace) => (
                            <option key={workspace.id} value={workspace.id}>
                              {formatWorkspaceOption(workspace)}
                            </option>
                          ))}
                        </select>
                      </label>
                    </div>
                    <label className="key-checkbox">
                      <input
                        checked={newKeyCanManageKeys}
                        onChange={(event) =>
                          setNewKeyCanManageKeys(event.target.checked)
                        }
                        type="checkbox"
                      />
                      <span>{t("dashboard.createKeyCanManageKeys")}</span>
                    </label>
                    <label className="key-checkbox">
                      <input
                        checked={newKeyIncludeByokUsageInLimits}
                        onChange={(event) =>
                          setNewKeyIncludeByokUsageInLimits(
                            event.target.checked,
                          )
                        }
                        type="checkbox"
                      />
                      <span>{t("dashboard.createKeyIncludeByokUsage")}</span>
                    </label>
                    <div className="dashboard-api-key-create-actions">
                      <Button
                        className="h-11 text-sm"
                        disabled={isCreating}
                        onClick={onCreateKey}
                        type="button"
                      >
                        {isCreating
                          ? t("dashboard.createKeyCreating")
                          : t("dashboard.createKey")}
                      </Button>
                    </div>
                  </div>

                  {newKey ? (
                    <div className="one-time-key">
                      <span>{t("dashboard.createKeyOneTimeSecret")}</span>
                      <code>{newKey}</code>
                      <div
                        className="dashboard-api-key-success-actions"
                        data-dashboard-api-key-success-actions="true"
                      >
                        <div>
                          <strong>
                            {t("dashboard.createKeySuccessNextTitle")}
                          </strong>
                          <p>{t("dashboard.createKeySuccessNextBody")}</p>
                        </div>
                        <button
                          data-dashboard-api-key-copy-secret="true"
                          onClick={onCopyNewKey}
                          type="button"
                        >
                          {t("dashboard.createKeyCopySecret")}
                        </button>
                        <button
                          data-dashboard-api-key-open-chat-with-key="true"
                          onClick={openChatWithNewKey}
                          type="button"
                        >
                          {t("dashboard.createKeyOpenChatWithKey")}
                        </button>
                        <button
                          data-dashboard-api-key-open-playground-with-key="true"
                          onClick={() =>
                            openPlaygroundWithNewKey(
                              createKeyReceipt?.first_chat_request
                                .playground_href,
                            )
                          }
                          type="button"
                        >
                          {t("dashboard.createKeyOpenPlaygroundWithKey")}
                        </button>
                      </div>
                      {createKeyReceiptView ? (
                        <div
                          className="dashboard-api-key-chat-handoff-confirmation"
                          data-dashboard-api-key-chat-handoff-confirmation="ready"
                        >
                          <div>
                            <span>
                              {t("dashboard.createKeyChatHandoffEyebrow")}
                            </span>
                            <strong>
                              {t("dashboard.createKeyChatHandoffTitle")}
                            </strong>
                            <p>{t("dashboard.createKeyChatHandoffBody")}</p>
                          </div>
                          <dl>
                            <div>
                              <dt>{t("dashboard.createKeyChatHandoffKey")}</dt>
                              <dd>
                                ...{createKeyReceiptView!.receipt.key_last4}
                              </dd>
                            </div>
                            <div>
                              <dt>
                                {t("dashboard.createKeyChatHandoffModel")}
                              </dt>
                              <dd>
                                <code>
                                  {
                                    createKeyReceiptView!.receipt
                                      .first_chat_request.model
                                  }
                                </code>
                              </dd>
                            </div>
                            <div>
                              <dt>
                                {t("dashboard.createKeyChatHandoffEndpoint")}
                              </dt>
                              <dd>
                                <code>
                                  {
                                    createKeyReceiptView!.receipt
                                      .first_chat_request.endpoint
                                  }
                                </code>
                              </dd>
                            </div>
                            <div>
                              <dt>
                                {t("dashboard.createKeyChatHandoffSecurity")}
                              </dt>
                              <dd>
                                {t(
                                  "dashboard.createKeyChatHandoffSecurityBody",
                                )}
                              </dd>
                            </div>
                          </dl>
                          <button
                            data-dashboard-api-key-chat-handoff-primary="true"
                            onClick={openChatWithNewKey}
                            type="button"
                          >
                            {t("dashboard.createKeyChatHandoffPrimary")}
                          </button>
                        </div>
                      ) : null}
                      {newKeyCopyStatus ? (
                        <p className="dashboard-copy-status" role="status">
                          {newKeyCopyStatus}
                        </p>
                      ) : null}
                      {createKeyReceiptView ? (
                        <div className="dashboard-create-key-receipt">
                          <strong>
                            {t("dashboard.createKeyReceiptTitle")}
                          </strong>
                          <p className="muted">
                            {t("dashboard.createKeyReceiptBody")}
                          </p>
                          <dl>
                            <div>
                              <dt>{t("dashboard.createKeyReceiptBaseUrl")}</dt>
                              <dd>
                                <code>
                                  {
                                    createKeyReceiptView!.receipt.sdk
                                      .openai_client_base_url
                                  }
                                </code>
                              </dd>
                            </div>
                            <div>
                              <dt>
                                {t("dashboard.createKeyReceiptModelsEndpoint")}
                              </dt>
                              <dd>
                                <code>
                                  {
                                    createKeyReceiptView!.receipt.sdk
                                      .models_endpoint
                                  }
                                </code>
                              </dd>
                            </div>
                            <div>
                              <dt>
                                {t("dashboard.createKeyReceiptChatEndpoint")}
                              </dt>
                              <dd>
                                <code>
                                  {
                                    createKeyReceiptView!.receipt.sdk
                                      .chat_completions_endpoint
                                  }
                                </code>
                              </dd>
                            </div>
                            <div>
                              <dt>
                                {t("dashboard.createKeyReceiptSmokePlan")}
                              </dt>
                              <dd>
                                {formatApiKeyCreateAuthenticatedSmokePlan(
                                  createKeyReceiptView!.receipt
                                    .authenticated_smoke,
                                )}
                              </dd>
                            </div>
                          </dl>
                          <code className="dashboard-create-key-curl">
                            {buildCreatedKeyModelsCurl(
                              createKeyReceiptView!.plaintextKey,
                            )}
                          </code>
                          <div
                            className="dashboard-api-key-create-scope-receipt"
                            data-dashboard-api-key-create-scope-receipt={
                              createKeyReceiptView!.receipt.key_scope.mode
                            }
                          >
                            <div>
                              <span>
                                {t("dashboard.createKeyScopeReceiptEyebrow")}
                              </span>
                              <strong>
                                {createKeyReceiptView!.receipt.key_scope
                                  .mode === "scoped_models"
                                  ? t("dashboard.createKeyScopeReceiptScoped")
                                  : t(
                                      "dashboard.createKeyScopeReceiptAllModels",
                                    )}
                              </strong>
                            </div>
                            <dl>
                              <div>
                                <dt>
                                  {t("dashboard.createKeyScopeReceiptMode")}
                                </dt>
                                <dd>
                                  {createKeyReceiptView!.receipt.key_scope
                                    .mode === "scoped_models"
                                    ? t(
                                        "dashboard.createKeyScopeReceiptScopedMode",
                                      )
                                    : t(
                                        "dashboard.createKeyScopeReceiptAllModelsMode",
                                      )}
                                </dd>
                              </div>
                              <div>
                                <dt>
                                  {t("dashboard.createKeyScopeReceiptModels")}
                                </dt>
                                <dd>
                                  <code>
                                    {createKeyReceiptView!.receipt.key_scope
                                      .allowed_models.length > 0
                                      ? createKeyReceiptView!.receipt.key_scope.allowed_models.join(
                                          ", ",
                                        )
                                      : t(
                                          "dashboard.createKeyScopeReceiptBlank",
                                        )}
                                  </code>
                                </dd>
                              </div>
                              <div>
                                <dt>
                                  {t("dashboard.createKeyScopeReceiptNext")}
                                </dt>
                                <dd>
                                  {createKeyReceiptView!.receipt.key_scope
                                    .mode === "scoped_models"
                                    ? t(
                                        "dashboard.createKeyScopeReceiptScopedRecovery",
                                      )
                                    : t(
                                        "dashboard.createKeyScopeReceiptAllModelsRecovery",
                                      )}
                                </dd>
                              </div>
                            </dl>
                          </div>
                          {createKeyNextModelView ? (
                            <div
                              className="dashboard-api-key-next-model-create-receipt"
                              data-dashboard-api-key-next-model-create-receipt={
                                createKeyNextModelView!.status
                              }
                            >
                              <div>
                                <span>
                                  {t(
                                    "dashboard.createKeyNextModelReceiptEyebrow",
                                  )}
                                </span>
                                <strong>
                                  {createKeyNextModelView!.nextModelName}
                                </strong>
                              </div>
                              <dl>
                                <div>
                                  <dt>
                                    {t(
                                      "dashboard.createKeyNextModelReceiptKey",
                                    )}
                                  </dt>
                                  <dd>
                                    {createKeyNextModelView!.createdApiKeyLabel}
                                  </dd>
                                </div>
                                <div>
                                  <dt>
                                    {t(
                                      "dashboard.createKeyNextModelReceiptStatus",
                                    )}
                                  </dt>
                                  <dd>
                                    {createKeyNextModelView!.status === "ready"
                                      ? t(
                                          "dashboard.createKeyNextModelReceiptReady",
                                        )
                                      : t(
                                          "dashboard.createKeyNextModelReceiptNeedsCredits",
                                        )}
                                  </dd>
                                </div>
                                <div>
                                  <dt>
                                    {t(
                                      "dashboard.createKeyNextModelReceiptNext",
                                    )}
                                  </dt>
                                  <dd>
                                    <button
                                      data-dashboard-api-key-next-model-open-playground-with-key={
                                        createKeyNextModelView!.nextModelId
                                      }
                                      onClick={() =>
                                        openPlaygroundWithNewKey(
                                          buildSecondModelHandoffHref(
                                            createKeyNextModelView!
                                              .playgroundHref,
                                          ),
                                        )
                                      }
                                      type="button"
                                    >
                                      {t(
                                        "dashboard.createKeyNextModelReceiptUseKeyInPlayground",
                                      )}
                                    </button>
                                    <a
                                      href={buildSecondModelHandoffHref(
                                        createKeyNextModelView!.playgroundHref,
                                      )}
                                    >
                                      {t(
                                        "dashboard.createKeyNextModelReceiptOpenPlayground",
                                      )}
                                    </a>
                                  </dd>
                                </div>
                              </dl>
                            </div>
                          ) : null}
                          <div
                            className="dashboard-api-key-post-create-checklist"
                            data-dashboard-api-key-post-create-checklist={
                              createKeyReceiptView!.receipt
                                .post_create_checklist.object
                            }
                          >
                            <div>
                              <span>
                                {t(
                                  "dashboard.createKeyReceiptChecklistEyebrow",
                                )}
                              </span>
                              <strong>
                                {t("dashboard.createKeyReceiptChecklistTitle")}
                              </strong>
                            </div>
                            <ol>
                              {createKeyReceiptView!.receipt.post_create_checklist.steps.map(
                                (step) => (
                                  <li
                                    data-dashboard-api-key-post-create-checklist-step={
                                      step.key
                                    }
                                    data-status={step.status}
                                    key={step.key}
                                  >
                                    <span>
                                      {formatApiKeyPostCreateStepStatus(step)}
                                    </span>
                                    <div>
                                      <strong>
                                        {formatApiKeyPostCreateStepLabel(step)}
                                      </strong>
                                      <p>
                                        {formatApiKeyPostCreateStepDescription(
                                          step,
                                        )}
                                      </p>
                                      {step.endpoint ? (
                                        <code>{step.endpoint}</code>
                                      ) : null}
                                    </div>
                                  </li>
                                ),
                              )}
                            </ol>
                          </div>
                          <div
                            className="dashboard-create-key-first-chat"
                            data-dashboard-api-key-first-chat-request={
                              createKeyReceiptView!.receipt.first_chat_request
                                .object
                            }
                          >
                            <strong>
                              {t("dashboard.createKeyReceiptFirstChatTitle")}
                            </strong>
                            <p className="muted">
                              {t("dashboard.createKeyReceiptFirstChatBody")}
                            </p>
                            <dl>
                              <div>
                                <dt>
                                  {t(
                                    "dashboard.createKeyReceiptFirstChatModel",
                                  )}
                                </dt>
                                <dd>
                                  <code>
                                    {
                                      createKeyReceiptView!.receipt
                                        .first_chat_request.model
                                    }
                                  </code>
                                </dd>
                              </div>
                              <div>
                                <dt>
                                  {t(
                                    "dashboard.createKeyReceiptFirstChatExpected",
                                  )}
                                </dt>
                                <dd>
                                  <code>
                                    {
                                      createKeyReceiptView!.receipt
                                        .first_chat_request.expected_object
                                    }
                                  </code>
                                </dd>
                              </div>
                            </dl>
                            <pre>
                              {buildCreatedKeyFirstChatCurl(
                                createKeyReceiptView!.receipt
                                  .first_chat_request,
                                createKeyReceiptView!.plaintextKey,
                              )}
                            </pre>
                            <pre>
                              {buildCreatedKeyFirstChatPython(
                                createKeyReceiptView!.receipt
                                  .first_chat_request,
                                createKeyReceiptView!.plaintextKey,
                              )}
                            </pre>
                            <a
                              className="button-link secondary"
                              href={withWorkspaceId(
                                createKeyReceiptView!.receipt.first_chat_request
                                  .playground_href,
                                activeWorkspaceId,
                              )}
                            >
                              {t(
                                "dashboard.createKeyReceiptFirstChatPlayground",
                              )}
                            </a>
                            <button
                              data-dashboard-api-key-first-chat-open-playground-with-key="true"
                              onClick={() =>
                                openPlaygroundWithNewKey(
                                  createKeyReceiptView!.receipt
                                    .first_chat_request.playground_href,
                                )
                              }
                              type="button"
                            >
                              {t(
                                "dashboard.createKeyReceiptFirstChatUseKeyInPlayground",
                              )}
                            </button>
                            <button
                              data-dashboard-api-key-first-chat-test="true"
                              disabled={isTestingNewKeyFirstChat}
                              onClick={onTestNewKeyFirstChat}
                              type="button"
                            >
                              {isTestingNewKeyFirstChat
                                ? t(
                                    "dashboard.createKeyReceiptFirstChatTesting",
                                  )
                                : t("dashboard.createKeyReceiptFirstChatTest")}
                            </button>
                            {createKeyFirstChatReceiptView ? (
                              <div
                                className={
                                  createKeyFirstChatReceiptView!.receipt.ok
                                    ? "dashboard-create-key-probe is-success"
                                    : "dashboard-create-key-probe is-error"
                                }
                                data-dashboard-api-key-first-chat-receipt={
                                  createKeyFirstChatReceiptView!.receipt.object
                                }
                              >
                                <strong>
                                  {createKeyFirstChatReceiptView!.receipt.ok
                                    ? t(
                                        "dashboard.createKeyReceiptFirstChatPassed",
                                      )
                                    : t(
                                        "dashboard.createKeyReceiptFirstChatFailed",
                                      )}
                                </strong>
                                <p className="muted">
                                  {formatApiKeyFirstChatReceipt(
                                    createKeyFirstChatReceiptView!.receipt,
                                  )}
                                </p>
                                <div
                                  className="dashboard-create-key-first-chat-usage"
                                  data-dashboard-api-key-first-chat-debit-evidence={
                                    createKeyFirstChatReceiptView!.receipt
                                      .debit_evidence.object
                                  }
                                >
                                  <span>
                                    {t(
                                      "dashboard.createKeyReceiptFirstChatGeneration",
                                    )}{" "}
                                    <code>
                                      {createKeyFirstChatReceiptView!.receipt
                                        .generation_id ?? "-"}
                                    </code>
                                  </span>
                                  <span>
                                    {t(
                                      "dashboard.createKeyReceiptFirstChatCost",
                                    )}{" "}
                                    {createKeyFirstChatReceiptView!
                                      .usageCostMicroUsd === null
                                      ? "-"
                                      : formatUsdFromMicro(
                                          createKeyFirstChatReceiptView!
                                            .usageCostMicroUsd ?? 0,
                                        )}
                                  </span>
                                  <span>
                                    {t(
                                      "dashboard.createKeyReceiptFirstChatBalance",
                                    )}{" "}
                                    {createKeyFirstChatReceiptView!
                                      .creditsBalanceAfterMicroUsd === null
                                      ? "-"
                                      : formatUsdFromMicro(
                                          createKeyFirstChatReceiptView!
                                            .creditsBalanceAfterMicroUsd ?? 0,
                                        )}
                                  </span>
                                  <a
                                    href={
                                      createKeyFirstChatReceiptView!.receipt
                                        .usage_snapshot_href
                                    }
                                  >
                                    {t(
                                      "dashboard.createKeyReceiptFirstChatUsageLink",
                                    )}
                                  </a>
                                  <a
                                    href={
                                      createKeyFirstChatReceiptView!.receipt
                                        .credits_snapshot_href
                                    }
                                  >
                                    {t(
                                      "dashboard.createKeyReceiptFirstChatCreditsLink",
                                    )}
                                  </a>
                                  <a
                                    href={
                                      createKeyFirstChatReceiptView!.receipt
                                        .billing_ledger_href
                                    }
                                  >
                                    {t(
                                      "dashboard.createKeyReceiptFirstChatLedgerLink",
                                    )}
                                  </a>
                                </div>
                              </div>
                            ) : null}
                          </div>
                          <button
                            disabled={isTestingNewKeyModels}
                            onClick={onTestNewKeyModels}
                            type="button"
                          >
                            {isTestingNewKeyModels
                              ? t("dashboard.createKeyReceiptTestingModels")
                              : t("dashboard.createKeyReceiptTestModels")}
                          </button>
                          <button
                            disabled={
                              isSubmittingNewKeyAuthenticatedSmokeSupport
                            }
                            onClick={onSubmitNewKeyAuthenticatedSmokeResult}
                            type="button"
                          >
                            {isSubmittingNewKeyAuthenticatedSmokeSupport
                              ? t(
                                  "dashboard.createKeyReceiptSmokeSupportSubmitting",
                                )
                              : t(
                                  "dashboard.createKeyReceiptSmokeSupportSubmit",
                                )}
                          </button>
                          {newKeyAuthenticatedSmokeSupportStatus ? (
                            <p className="muted">
                              {newKeyAuthenticatedSmokeSupportStatus}
                            </p>
                          ) : null}
                          {createKeyModelsProbeReceiptView ? (
                            <div
                              className={
                                createKeyModelsProbeReceiptView!.receipt.ok
                                  ? "dashboard-create-key-probe is-success"
                                  : "dashboard-create-key-probe is-error"
                              }
                            >
                              <strong>
                                {createKeyModelsProbeReceiptView!.receipt.ok
                                  ? t("dashboard.createKeyReceiptProbePassed")
                                  : t("dashboard.createKeyReceiptProbeFailed")}
                              </strong>
                              <p className="muted">
                                {formatApiKeyModelsProbeReceipt(
                                  createKeyModelsProbeReceiptView!.receipt,
                                )}
                              </p>
                              <div className="dashboard-create-key-probe-actions">
                                <button
                                  onClick={onCopyNewKeyModelsProbeReceipt}
                                  type="button"
                                >
                                  {t("dashboard.createKeyReceiptProbeCopy")}
                                </button>
                                <button
                                  disabled={
                                    isSubmittingNewKeyModelsProbeSupport
                                  }
                                  onClick={onSubmitNewKeyModelsProbeReceipt}
                                  type="button"
                                >
                                  {isSubmittingNewKeyModelsProbeSupport
                                    ? t(
                                        "dashboard.createKeyReceiptProbeSupportSubmitting",
                                      )
                                    : t(
                                        "dashboard.createKeyReceiptProbeSupportSubmit",
                                      )}
                                </button>
                              </div>
                              {newKeyModelsProbeCopyStatus ? (
                                <p className="muted">
                                  {newKeyModelsProbeCopyStatus}
                                </p>
                              ) : null}
                              {newKeyModelsProbeSupportStatus ? (
                                <p className="muted">
                                  {newKeyModelsProbeSupportStatus}
                                </p>
                              ) : null}
                            </div>
                          ) : null}
                        </div>
                      ) : null}
                      <button
                        onClick={() => openPlaygroundWithNewKey()}
                        type="button"
                      >
                        {t("dashboard.createKeyTestInPlayground")}
                      </button>
                    </div>
                  ) : null}

                  <div className="key-filter-bar">
                    <label>
                      <span>{t("dashboard.keysLifecycleFilter")}</span>
                      <select
                        aria-label={t("dashboard.keysLifecycleFilter")}
                        onChange={(event) =>
                          setKeyLifecycleFilter(
                            event.target.value as KeyLifecycleFilter,
                          )
                        }
                        value={keyLifecycleFilter}
                      >
                        <option value="all">
                          {t("dashboard.keysLifecycleAll")} (
                          {workspaceApiKeys.length})
                        </option>
                        <option value="active">
                          {t("dashboard.keysLifecycleActive")} (
                          {keyLifecycleCounts.active})
                        </option>
                        <option value="disabled">
                          {t("dashboard.keysLifecycleDisabled")} (
                          {keyLifecycleCounts.disabled})
                        </option>
                        <option value="expired">
                          {t("dashboard.keysLifecycleExpired")} (
                          {keyLifecycleCounts.expired})
                        </option>
                      </select>
                    </label>
                  </div>
                </>
              )}

              {scopeRepairRequest ? (
                <div
                  className={`dashboard-api-key-scope-repair ${scopeRepairRequest.status}`}
                  data-dashboard-api-key-scope-repair={
                    scopeRepairRequest.object
                  }
                  role="status"
                >
                  <div>
                    <span>{t("dashboard.keyScopeRepairEyebrow")}</span>
                    <strong>{t("dashboard.keyScopeRepairTitle")}</strong>
                    <p className="muted">
                      {scopeRepairRequest.status === "no_target_key"
                        ? t("dashboard.keyScopeRepairNoKey")
                        : scopeRepairRequest.status === "already_allowed"
                          ? t("dashboard.keyScopeRepairAlreadyAllowed")
                          : scopeRepairRequest.status === "saved"
                            ? t("dashboard.keyScopeRepairSaved")
                            : t("dashboard.keyScopeRepairPrefilled")}
                    </p>
                  </div>
                  <dl>
                    <div>
                      <dt>{t("dashboard.keyScopeRepairModel")}</dt>
                      <dd>
                        <code>{scopeRepairRequest.model}</code>
                      </dd>
                    </div>
                    <div>
                      <dt>{t("dashboard.keyScopeRepairTarget")}</dt>
                      <dd>
                        {scopeRepairRequest.target_key_name ??
                          t("dashboard.keyScopeRepairNoTarget")}
                      </dd>
                    </div>
                    <div>
                      <dt>{t("dashboard.keyScopeRepairNext")}</dt>
                      <dd>
                        {scopeRepairRequest.status === "no_target_key"
                          ? t("dashboard.keyScopeRepairCreateNext")
                          : scopeRepairRequest.status === "saved"
                            ? t("dashboard.keyScopeRepairRetryNext")
                            : t("dashboard.keyScopeRepairSaveNext")}
                      </dd>
                    </div>
                  </dl>
                  {scopeRepairRequest.status === "no_target_key" ? (
                    <a href="#api-key-create">
                      {t("dashboard.keyScopeRepairCreateKey")}
                    </a>
                  ) : (
                    <a
                      href={withWorkspaceId(
                        scopeRepairRequest.retry_playground_href,
                        activeWorkspaceId,
                      )}
                    >
                      {t("dashboard.keyScopeRepairRetryPlayground")}
                    </a>
                  )}
                </div>
              ) : null}

              {showCreateModal && (
                <div
                  className="create-key-modal-overlay"
                  onClick={(e) => {
                    if (e.target === e.currentTarget) {
                      setShowCreateModal(false);
                      setNewKey(null);
                    }
                  }}
                >
                  <div className="create-key-modal">
                    <button
                      className="create-key-modal-close"
                      onClick={() => {
                        setShowCreateModal(false);
                        setNewKey(null);
                      }}
                      type="button"
                      aria-label="Close"
                    >
                      ✕
                    </button>

                    {newKey ? (
                      /* Image #20 — key reveal after creation */
                      <div className="create-key-reveal">
                        <p className="create-key-reveal-title">Your new key:</p>
                        <div className="create-key-reveal-code">
                          <code>{newKey}</code>
                          <button
                            className="create-key-reveal-copy"
                            onClick={onCopyNewKey}
                            type="button"
                            aria-label="Copy key"
                          >
                            <svg
                              width="16"
                              height="16"
                              viewBox="0 0 24 24"
                              fill="none"
                              stroke="currentColor"
                              strokeWidth="2"
                            >
                              <rect x="9" y="9" width="13" height="13" rx="2" />
                              <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
                            </svg>
                          </button>
                        </div>
                        <p className="create-key-reveal-warn">
                          Please copy it now and write it down somewhere safe.{" "}
                          <strong>You will not be able to see it again.</strong>
                        </p>
                        <p className="create-key-reveal-hint">
                          You can use it with OpenAI-compatible apps, or{" "}
                          <a href="/docs">your own code</a>.
                        </p>
                      </div>
                    ) : (
                      /* Image #19 — create form */
                      <>
                        <div className="create-key-modal-field">
                          <label className="create-key-modal-label">
                            {t("dashboard.keysNameLabel")}
                          </label>
                          <input
                            className="create-key-modal-input"
                            onChange={(e) => setKeyName(e.target.value)}
                            placeholder='e.g. "Chatbot Key"'
                            type="text"
                            value={keyName}
                          />
                        </div>
                        <div className="create-key-modal-field">
                          <label className="create-key-modal-label">
                            {t("dashboard.keysCreditLimitLabel")}{" "}
                            <span className="create-key-modal-label-opt">
                              ({t("dashboard.keysOptional")})
                            </span>
                          </label>
                          <input
                            className="create-key-modal-input"
                            inputMode="decimal"
                            onChange={(e) =>
                              setNewKeyMonthlyBudget(e.target.value)
                            }
                            placeholder={t(
                              "dashboard.keysCreditLimitPlaceholder",
                            )}
                            type="text"
                            value={newKeyMonthlyBudget}
                          />
                        </div>
                        <div className="create-key-modal-field">
                          <label className="create-key-modal-label">
                            {t("dashboard.keysResetLimitEveryLabel")}
                          </label>
                          {newKeyMonthlyBudget.trim() ? (
                            <select
                              className="create-key-modal-input"
                              onChange={(e) =>
                                setNewKeyBudgetResetInterval(
                                  e.target.value as
                                    | "daily"
                                    | "monthly"
                                    | "weekly",
                                )
                              }
                              value={newKeyBudgetResetInterval}
                            >
                              <option value="daily">Daily</option>
                              <option value="monthly">Monthly</option>
                              <option value="weekly">Weekly</option>
                            </select>
                          ) : (
                            <input
                              className="create-key-modal-input"
                              readOnly
                              value={t("dashboard.keysNotApplicable")}
                            />
                          )}
                        </div>
                        <div className="create-key-modal-field">
                          <label className="create-key-modal-label">
                            {t("dashboard.keysExpirationLabel")}
                          </label>
                          <select
                            className="create-key-modal-input"
                            onChange={(e) => {
                              const preset = e.target.value;
                              setNewKeyExpirationPreset(preset);
                              if (!preset) {
                                setNewKeyExpiresAt("");
                                return;
                              }
                              const ms: Record<string, number> = {
                                "1h": 3600000,
                                "1d": 86400000,
                                "7d": 604800000,
                                "30d": 2592000000,
                                "90d": 7776000000,
                                "180d": 15552000000,
                                "1y": 31536000000,
                              };
                              setNewKeyExpiresAt(
                                new Date(Date.now() + ms[preset])
                                  .toISOString()
                                  .slice(0, 16),
                              );
                            }}
                            value={newKeyExpirationPreset}
                          >
                            <option value="">
                              {t("dashboard.keysNoExpiration")}
                            </option>
                            <option value="1h">
                              {t("dashboard.keysExpiration1Hour")}
                            </option>
                            <option value="1d">
                              {t("dashboard.keysExpiration1Day")}
                            </option>
                            <option value="7d">
                              {t("dashboard.keysExpiration7Days")}
                            </option>
                            <option value="30d">
                              {t("dashboard.keysExpiration30Days")}
                            </option>
                            <option value="90d">
                              {t("dashboard.keysExpiration90Days")}
                            </option>
                            <option value="180d">
                              {t("dashboard.keysExpiration180Days")}
                            </option>
                            <option value="1y">
                              {t("dashboard.keysExpiration1Year")}
                            </option>
                          </select>
                        </div>
                        {createKeyError && (
                          <p className="create-key-modal-error">
                            {createKeyError}
                          </p>
                        )}
                        <button
                          className="create-key-modal-submit"
                          disabled={isCreating || !keyName.trim()}
                          onClick={async () => {
                            try {
                              await onCreateKey();
                            } catch {
                              /* error displayed above */
                            }
                          }}
                          type="button"
                        >
                          {isCreating ? "Creating..." : "Create"}
                        </button>
                      </>
                    )}
                  </div>
                </div>
              )}

              <div className="dashboard-keys-table">
                <div className="dashboard-keys-toolbar">
                  <Search size={18} aria-hidden="true" />
                  <input
                    aria-label={t("dashboard.keysSearchLabel")}
                    className="dashboard-keys-search"
                    onChange={(event) => setKeyNameSearch(event.target.value)}
                    placeholder={t("dashboard.keysSearchPlaceholder")}
                    type="search"
                    value={keyNameSearch}
                  />
                </div>

                {selectedKeyIds.size > 0 && (
                  <div className="workspace-selection-bar">
                    <span>
                      {selectedKeyIds.size} {t("workspaceUi.selected")}
                    </span>
                    <button
                      type="button"
                      className="or-configure-btn"
                      onClick={() => setSelectedKeyIds(new Set())}
                    >
                      {t("workspaceUi.clearSelection")}
                    </button>
                  </div>
                )}
                <div className="dashboard-keys-head">
                  <span className="dashboard-keys-col-check">
                    <input
                      type="checkbox"
                      aria-label={t("workspaceUi.selectAll")}
                      checked={
                        searchedApiKeys.length > 0 &&
                        searchedApiKeys.every((key) =>
                          selectedKeyIds.has(key.id),
                        )
                      }
                      onChange={(event) =>
                        setSelectedKeyIds(
                          event.target.checked
                            ? new Set(searchedApiKeys.map((key) => key.id))
                            : new Set(),
                        )
                      }
                    />
                  </span>
                  <span>{t("dashboard.keysColumnKey")}</span>
                  <span>{t("dashboard.guardrails")}</span>
                  <span>{t("dashboard.keysColumnExpires")}</span>
                  <span>{t("dashboard.keysColumnLastUsed")}</span>
                  <span>{t("dashboard.keysColumnUsage")}</span>
                  <span>{t("dashboard.keysColumnLimit")}</span>
                  <span className="dashboard-keys-col-actions" />
                </div>
                {workspaceApiKeys.length === 0 ? (
                  <p className="muted">
                    {t("section.noApiKeysYet")} — {t("section.noApiKeysDesc")}
                  </p>
                ) : visibleApiKeys.length === 0 ? (
                  <p className="muted">{t("dashboard.keysLifecycleEmpty")}</p>
                ) : searchedApiKeys.length === 0 ? (
                  <p className="muted">{t("dashboard.keysSearchEmpty")}</p>
                ) : (
                  <>
                    {searchedApiKeys.map((key) => {
                      const keyLimit = keyLimitRowsById.get(key.id);
                      const hasPendingRemediationPatch =
                        billingKeyRemediationPendingIds.includes(key.id);
                      const isExpanded = expandedKeyIds.has(key.id);
                      const canEditResetWindow =
                        getKeyLifecycleState(key).kind === "active" &&
                        key.monthlyBudgetMicroUsd !== null;

                      return (
                        <div
                          className={`dashboard-keys-row ${
                            hasPendingRemediationPatch
                              ? "pending-remediation-patch"
                              : ""
                          } ${
                            scopeRepairRequest?.target_key_id === key.id
                              ? "scope-repair-target"
                              : ""
                          } ${isExpanded ? "is-expanded" : ""}`}
                          data-inactive={Boolean(
                            key.disabledAt ||
                            (key.expiresAt &&
                              new Date(key.expiresAt).getTime() < Date.now()),
                          )}
                          id={`api-key-${key.id}`}
                          key={key.id}
                        >
                          <div className="dashboard-keys-cells">
                            <div className="dashboard-keys-col-check">
                              <input
                                type="checkbox"
                                aria-label={`${t("workspaceUi.select")} ${key.name}`}
                                checked={selectedKeyIds.has(key.id)}
                                onChange={(event) =>
                                  setSelectedKeyIds((previous) => {
                                    const next = new Set(previous);
                                    if (event.target.checked) next.add(key.id);
                                    else next.delete(key.id);
                                    return next;
                                  })
                                }
                              />
                            </div>
                            <div className="dashboard-keys-cell-key">
                              <div className="key-title-row">
                                <strong>{key.name}</strong>
                              </div>
                              <code className="dashboard-keys-secret">
                                {key.keyPrefix}...{key.keyLast4}
                              </code>
                            </div>
                            <div
                              className="dashboard-keys-cell"
                              data-label={t("dashboard.guardrails")}
                            >
                              {guardrailRows
                                .filter((g) =>
                                  guardrailKeyMap[g.id]?.includes(key.hash),
                                )
                                .map((g) => g.name)
                                .join(", ") || t("workspaceUi.noGuardrails")}
                            </div>
                            <div
                              className="dashboard-keys-cell"
                              data-label={t("dashboard.keysColumnExpires")}
                            >
                              {key.expiresAt
                                ? new Date(key.expiresAt).getTime() < Date.now()
                                  ? t("requestLog.expired")
                                  : new Date(key.expiresAt).toLocaleString(
                                      locale,
                                    )
                                : t("dashboard.keysNeverExpires")}
                            </div>
                            <div
                              className="dashboard-keys-cell"
                              data-label={t("dashboard.keysColumnLastUsed")}
                            >
                              {key.lastUsedAt
                                ? new Date(key.lastUsedAt).toLocaleDateString()
                                : t("dashboard.keysNeverUsed")}
                            </div>
                            <div
                              className="dashboard-keys-cell"
                              data-label={t("dashboard.keysColumnUsage")}
                            >
                              {keyLimit
                                ? formatUsageCost(
                                    keyLimit.monthly_cost_used_micro_usd,
                                    formatUsdFromMicro,
                                    t,
                                  )
                                : "—"}
                            </div>
                            <div
                              className="dashboard-keys-cell"
                              data-label={t("dashboard.keysColumnLimit")}
                            >
                              <div className="workspace-limit-label">
                                <span>
                                  {key.monthlyBudgetMicroUsd !== null
                                    ? formatUsdFromMicro(
                                        key.monthlyBudgetMicroUsd,
                                      )
                                    : t("dashboard.keysUnlimited")}
                                </span>
                                <span className="workspace-limit-badge">
                                  {key.monthlyBudgetMicroUsd === null
                                    ? t("workspaceUi.total")
                                    : t(
                                        `workspaceUi.interval.${key.budgetResetInterval ?? "monthly"}`,
                                      )}
                                </span>
                              </div>
                              <div className="workspace-limit-track">
                                <span
                                  style={{
                                    width: `${key.monthlyBudgetMicroUsd ? Math.min(100, (key.budgetKnownUsedMicroUsd / key.monthlyBudgetMicroUsd) * 100) : 0}%`,
                                  }}
                                />
                              </div>
                            </div>
                            <div className="dashboard-keys-cell dashboard-keys-col-actions">
                              <button
                                aria-expanded={isExpanded}
                                aria-label="Key options"
                                data-slot="key-options"
                                className="dashboard-keys-dots"
                                onClick={() => toggleKeyExpanded(key.id)}
                                type="button"
                              >
                                <MoreVertical size={18} aria-hidden="true" />
                              </button>
                            </div>
                          </div>
                          <div
                            className={`dashboard-keys-manage-panel ${isExpanded ? "" : "is-collapsed"}`}
                          >
                            {/* Header row */}
                            <div className="kd-header">
                              <div className="kd-header-left">
                                <strong className="kd-name">{key.name}</strong>
                                <span
                                  className={`key-state-pill ${getKeyLifecycleState(key).tone}`}
                                  data-api-key-lifecycle={
                                    getKeyLifecycleState(key).kind
                                  }
                                >
                                  {t(getKeyLifecycleState(key).labelKey)}
                                </span>
                              </div>
                            </div>
                            <div className="kd-meta-row">
                              <span className="kd-prefix">
                                🔑 {key.keyPrefix}...{key.keyLast4}
                              </span>
                              <span className="kd-created">
                                📅{" "}
                                {new Date(key.createdAt).toLocaleDateString()}
                              </span>
                            </div>

                            {/* Three columns */}
                            <div className="kd-cols">
                              {/* Left: settings */}
                              <div className="kd-col kd-col-settings">
                                <div className="kd-field">
                                  <label className="kd-field-label">
                                    {t("dashboard.keysNameLabel")}
                                  </label>
                                  <input
                                    className="kd-field-input"
                                    defaultValue={key.name}
                                    readOnly
                                  />
                                </div>
                                <div className="kd-field">
                                  <label className="kd-field-label">
                                    {t("dashboard.keysExpirationLabel")}
                                  </label>
                                  <input
                                    className="kd-field-input"
                                    value={
                                      key.expiresAt
                                        ? new Date(
                                            key.expiresAt,
                                          ).toLocaleString(locale)
                                        : t("dashboard.keysNoExpiration")
                                    }
                                    readOnly
                                  />
                                </div>
                                <div className="kd-field">
                                  <label className="kd-field-label">
                                    {t("dashboard.keysCreditLimitLabel")}
                                  </label>
                                  <input
                                    className="kd-field-input"
                                    value={
                                      key.monthlyBudgetMicroUsd
                                        ? formatUsdFromMicro(
                                            key.monthlyBudgetMicroUsd,
                                          )
                                        : ""
                                    }
                                    placeholder={t(
                                      "dashboard.keysCreditLimitPlaceholder",
                                    )}
                                    readOnly
                                  />
                                </div>
                                <div className="kd-field">
                                  <label className="kd-field-label">
                                    {t("dashboard.keysResetLimitLabel")}
                                  </label>
                                  <select
                                    className="kd-field-input"
                                    data-api-key-reset-window-editor="true"
                                    disabled={
                                      !canEditResetWindow ||
                                      keyControlsSavingId === key.id
                                    }
                                    onChange={(event) =>
                                      setBudgetResetInputs((current) => ({
                                        ...current,
                                        [key.id]: event.target.value,
                                      }))
                                    }
                                    value={
                                      key.monthlyBudgetMicroUsd !== null
                                        ? (budgetResetInputs[key.id] ??
                                          key.budgetResetInterval ??
                                          "monthly")
                                        : "monthly"
                                    }
                                  >
                                    {(
                                      ["daily", "weekly", "monthly"] as const
                                    ).map((interval) => (
                                      <option key={interval} value={interval}>
                                        {t(`workspaceUi.interval.${interval}`)}
                                      </option>
                                    ))}
                                  </select>
                                  <button
                                    className="button-link secondary"
                                    disabled={
                                      !canEditResetWindow ||
                                      keyControlsSavingId === key.id
                                    }
                                    onClick={() => onSaveKeyControls(key.id)}
                                    type="button"
                                  >
                                    {keyControlsSavingId === key.id
                                      ? t("dashboard.billingCreditsSaving")
                                      : t("dashboard.billingCreditsSave")}
                                  </button>
                                </div>
                              </div>

                              {/* Center: usage */}
                              <div className="kd-col kd-col-usage">
                                <div className="kd-section-title">
                                  {t("dashboard.keysUsageTitle")}
                                </div>
                                <div className="kd-usage-row">
                                  <span>{t("dashboard.keysUsageTotal")}</span>
                                  <span>
                                    {keyLimit
                                      ? formatUsageCost(
                                          keyLimit.monthly_cost_used_micro_usd,
                                          formatUsdFromMicro,
                                          t,
                                        )
                                      : t("activity.costUnknown")}
                                  </span>
                                </div>
                                <div className="kd-usage-row">
                                  <span>
                                    {t("dashboard.keysColumnLastUsed")}
                                  </span>
                                  <span>
                                    {key.lastUsedAt
                                      ? new Date(
                                          key.lastUsedAt,
                                        ).toLocaleDateString()
                                      : t("dashboard.keysNeverUsed")}
                                  </span>
                                </div>
                                <small className="key-budget-note kd-budget-note">
                                  {formatKeyBudgetNote(key, t)}
                                </small>
                                <div
                                  className="kd-section-title"
                                  style={{ marginTop: "16px" }}
                                >
                                  {t("dashboard.keysMetadataTitle")}
                                </div>
                                <div className="kd-usage-row">
                                  <span>{t("dashboard.keysCreatedLabel")}</span>
                                  <span>
                                    {new Date(
                                      key.createdAt,
                                    ).toLocaleDateString()}
                                  </span>
                                </div>
                              </div>

                              {/* Right: spend */}
                              <div className="kd-col kd-col-spend">
                                <div className="kd-section-title">
                                  {t("dashboard.keysSpendTitle")}
                                </div>
                                <div className="kd-spend-amount">
                                  {keyLimit
                                    ? formatUsageCost(
                                        keyLimit.monthly_cost_used_micro_usd,
                                        formatUsdFromMicro,
                                        t,
                                      )
                                    : t("activity.costUnknown")}
                                </div>
                              </div>
                            </div>

                            {/* Danger zone */}
                            <div className="kd-danger-zone">
                              {getKeyLifecycleState(key).kind === "expired" ? (
                                <div
                                  className="kd-danger-row"
                                  data-api-key-expired-recovery="true"
                                >
                                  <div>
                                    <div className="kd-danger-title">
                                      {t("dashboard.keysExpiredTitle")}
                                    </div>
                                    <div className="kd-danger-desc">
                                      {t("dashboard.keysExpiredDescription")}
                                    </div>
                                  </div>
                                  <button
                                    className="kd-danger-btn kd-danger-btn-enable"
                                    onClick={() => setShowCreateModal(true)}
                                    type="button"
                                  >
                                    {t("dashboard.keysExpiredCreateAction")}
                                  </button>
                                </div>
                              ) : (
                                <div className="kd-danger-row">
                                  <div>
                                    <div className="kd-danger-title">
                                      {key.disabledAt
                                        ? t("dashboard.keysEnableTitle")
                                        : t("dashboard.keysDisableTitle")}
                                    </div>
                                    <div className="kd-danger-desc">
                                      {key.disabledAt
                                        ? t("dashboard.keysEnableDescription")
                                        : t("dashboard.keysDisableDescription")}
                                    </div>
                                  </div>
                                  <button
                                    className={`kd-danger-btn ${key.disabledAt ? "kd-danger-btn-enable" : ""}`}
                                    onClick={() =>
                                      onToggleKeyDisabled(
                                        key.id,
                                        !key.disabledAt,
                                      )
                                    }
                                    type="button"
                                  >
                                    {key.disabledAt
                                      ? t("dashboard.keysEnableAction")
                                      : t("dashboard.keysDisableAction")}
                                  </button>
                                </div>
                              )}
                              <div className="kd-danger-row">
                                <div>
                                  <div className="kd-danger-title">
                                    {t("dashboard.keysRevokeTitle")}
                                  </div>
                                  <div className="kd-danger-desc">
                                    {t("dashboard.keysRevokeDescription")}
                                  </div>
                                </div>
                                <button
                                  className="kd-danger-btn"
                                  onClick={() => onRevokeKey(key.id)}
                                  type="button"
                                >
                                  {t("dashboard.keysRevokeAction")}
                                </button>
                              </div>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </>
                )}
                <div className="dashboard-keys-count">
                  {workspaceApiKeys.length}{" "}
                  {workspaceApiKeys.length === 1 ? "key" : "keys"}
                </div>
              </div>

              {lastKeyScopeUpdateReceipt ? (
                <div
                  className="dashboard-api-key-scope-update-receipt"
                  data-dashboard-api-key-scope-update-receipt={
                    lastKeyScopeUpdateReceipt.mode
                  }
                  role="status"
                >
                  <div>
                    <span>{t("dashboard.keyScopeUpdateReceiptEyebrow")}</span>
                    <strong>{t("dashboard.keyScopeUpdateReceiptTitle")}</strong>
                    <p className="muted">
                      {t("dashboard.keyScopeUpdateReceiptBody")}
                    </p>
                  </div>
                  <dl>
                    <div>
                      <dt>{t("dashboard.keyScopeUpdateReceiptKey")}</dt>
                      <dd>
                        {lastKeyScopeUpdateReceipt.key_prefix ?? "sk-agw"}...
                        {lastKeyScopeUpdateReceipt.key_last4 ?? "****"}
                      </dd>
                    </div>
                    <div>
                      <dt>{t("dashboard.keyScopeUpdateReceiptMode")}</dt>
                      <dd>
                        {lastKeyScopeUpdateReceipt.mode === "scoped_models"
                          ? t("dashboard.keyScopeUpdateReceiptScoped")
                          : t("dashboard.keyScopeUpdateReceiptAllModels")}
                      </dd>
                    </div>
                    <div>
                      <dt>{t("dashboard.keyScopeUpdateReceiptModels")}</dt>
                      <dd>
                        {lastKeyScopeUpdateReceipt.allowed_models.length > 0 ? (
                          lastKeyScopeUpdateReceipt.allowed_models.map(
                            (modelId) => <code key={modelId}>{modelId}</code>,
                          )
                        ) : (
                          <span>
                            {t(
                              "dashboard.keyScopeUpdateReceiptAllModelsAllowed",
                            )}
                          </span>
                        )}
                      </dd>
                    </div>
                    <div>
                      <dt>{t("dashboard.keyScopeUpdateReceiptTestModel")}</dt>
                      <dd>
                        <code>
                          {lastKeyScopeUpdateReceipt.test_request.model}
                        </code>
                      </dd>
                    </div>
                  </dl>
                  <div className="dashboard-api-key-scope-update-actions">
                    <a
                      href={withWorkspaceId(
                        lastKeyScopeUpdateReceipt.playground_href,
                        activeWorkspaceId,
                      )}
                    >
                      {t("dashboard.keyScopeUpdateReceiptOpenPlayground")}
                    </a>
                    <a href="/dashboard#api-key-create">
                      {t("dashboard.keyScopeUpdateReceiptCreateScopedKey")}
                    </a>
                  </div>
                </div>
              ) : null}

              <div hidden className="usage-by-key">
                <h3>30 day usage by key</h3>
                {apiKeyUsage.length === 0 ? (
                  <p className="muted">No API key usage yet.</p>
                ) : (
                  <div className="api-key-list">
                    {apiKeyUsage.map((row) => (
                      <div
                        className="api-key-row"
                        key={row.apiKeyId ?? row.apiKeyName}
                      >
                        <div>
                          <strong>{row.apiKeyName}</strong>
                          <span>
                            {row.requests} requests · {row.totalTokens} tokens ·{" "}
                            {formatKnownCostSubtotal(
                              row.totalCostMicroUsd,
                              row.unknownCostRequests,
                              formatUsdFromMicro,
                              t,
                            )}
                          </span>
                        </div>
                        <time dateTime={row.lastUsedAt}>
                          {new Date(row.lastUsedAt).toLocaleString()}
                        </time>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div hidden className="usage-by-key" id="key-audit">
                <h3>API key audit</h3>
                {apiKeyAuditEvents.length === 0 ? (
                  <p className="muted">No key changes recorded yet.</p>
                ) : (
                  <div className="api-key-list">
                    {apiKeyAuditEvents.map((event) => (
                      <div className="api-key-row" key={event.id}>
                        <div>
                          <strong>{formatAuditAction(event.action)}</strong>
                          <span>
                            Target {shortId(event.targetApiKeyId)} · Actor{" "}
                            {event.actorApiKeyId
                              ? shortId(event.actorApiKeyId)
                              : "dashboard"}
                          </span>
                          <small>{formatAuditMetadata(event.metadata)}</small>
                        </div>
                        <time dateTime={event.createdAt}>
                          {new Date(event.createdAt).toLocaleString()}
                        </time>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </section>
          )}

          {(activeSection === "usage" ||
            activeSection === "workspace-activity") && (
            <section
              className="api-key-panel"
              data-dashboard-usage-panel="true"
              id="usage"
            >
              <ActivityAnalyticsPanel
                key={activeSection === "workspace-activity" ? activeWorkspaceId : "account"}
                workspaceId={activeSection === "workspace-activity" ? activeWorkspaceId : undefined}
                showPageHeader
                initialView={routerSearch.activity_view}
                initialWindow={routerSearch.activity_window}
                onScopeChange={(scope) => {
                  void router.navigate({
                    to: "/dashboard",
                    hash: activeSection,
                    hashScrollIntoView: false,
                    resetScroll: false,
                    search: (previous) => ({ ...previous, ...scope, workspace_id: activeSection === "workspace-activity" ? activeWorkspaceId : undefined }),
                  });
                }}
              />

              {activeSection === "usage" && (
                <>
                  {renderDashboardFirstRequestReceiptFocus({
                    match: dashboardFirstRequestReceipt?.usage_match,
                    section: "usage",
                    title: t("dashboard.firstSuccessEvidenceFocusUsage"),
                    children: (
                      <>
                        <small>
                          {dashboardFocusedUsageEvent
                            ? t("dashboard.firstSuccessEvidenceUsageMatched")
                            : dashboardFocusedUsageMetadataHref
                              ? t(
                                  "dashboard.firstSuccessEvidenceUsageMetadataRecovery",
                                )
                              : t("dashboard.firstSuccessEvidenceUsageMissing")}
                        </small>
                        {dashboardFirstRequestReceipt?.usage_metadata_href ? (
                          <a
                            className="credits-link"
                            data-dashboard-first-success-usage-metadata-href="true"
                            href={
                              dashboardFirstRequestReceipt.usage_metadata_href
                            }
                          >
                            {t("dashboard.firstSuccessEvidenceUsageMetadata")}
                          </a>
                        ) : null}
                        {dashboardFocusedUsageMetadataData ? (
                          <dl
                            className="dashboard-first-success-evidence-summary"
                            data-dashboard-first-success-usage-metadata-summary="true"
                          >
                            <div>
                              <dt>
                                {t(
                                  "dashboard.firstSuccessEvidenceUsageMetadataModel",
                                )}
                              </dt>
                              <dd>{dashboardFocusedUsageMetadataData.model}</dd>
                            </div>
                            <div>
                              <dt>
                                {t(
                                  "dashboard.firstSuccessEvidenceUsageMetadataCost",
                                )}
                              </dt>
                              <dd>
                                {formatUsageCost(
                                  dashboardFocusedUsageMetadataData.total_cost_micro_usd,
                                  formatUsdFromMicro,
                                  t,
                                )}
                              </dd>
                            </div>
                            <div>
                              <dt>
                                {t(
                                  "dashboard.firstSuccessEvidenceUsageMetadataTokens",
                                )}
                              </dt>
                              <dd>
                                {dashboardFocusedUsageMetadataData.tokens_total}
                              </dd>
                            </div>
                            <div>
                              <dt>
                                {t(
                                  "dashboard.firstSuccessEvidenceUsageMetadataStatus",
                                )}
                              </dt>
                              <dd>
                                {dashboardFocusedUsageMetadataData.status}
                              </dd>
                            </div>
                          </dl>
                        ) : null}
                      </>
                    ),
                  })}

                  {/* Recent activity (raw generations) */}
                  <div
                    className="dashboard-page-header"
                    style={{ marginTop: "1.5rem" }}
                  >
                    <div>
                      <h2 className="dashboard-section-title">
                        Recent activity
                      </h2>
                    </div>
                  </div>
                  {usageEvents.length === 0 ? (
                    <div className="activity-empty">
                      <p>No transactions found</p>
                      <span>
                        Try adjusting the date range or filters to see more
                        data.
                      </span>
                    </div>
                  ) : (
                    <div className="activity-log-table">
                      <div className="activity-log-head">
                        <span>Model</span>
                        <span>API Key</span>
                        <span>Tokens</span>
                        <span>Cost</span>
                        <span>Latency</span>
                        <span>Time</span>
                      </div>
                      {usageEvents.map((event) => {
                        const isFocusedUsageEvent =
                          dashboardEvidenceFocus?.kind === "generation" &&
                          event.generationId === dashboardEvidenceFocus.id;
                        return (
                          <div
                            className={`activity-log-row${isFocusedUsageEvent ? " is-evidence-match" : ""}`}
                            data-dashboard-first-success-usage-match={
                              isFocusedUsageEvent ? "true" : undefined
                            }
                            key={event.id}
                          >
                            <span className="activity-log-model">
                              {event.model}
                            </span>
                            <span>{event.apiKeyName ?? "—"}</span>
                            <span>{event.totalTokens ?? 0}</span>
                            <span>
                              {formatUsageCost(
                                event.costMicroUsd,
                                formatUsdFromMicro,
                                t,
                              )}
                            </span>
                            <span>
                              {event.latencyMs ? `${event.latencyMs}ms` : "—"}
                            </span>
                            <time dateTime={event.createdAt}>
                              {new Date(event.createdAt).toLocaleString()}
                            </time>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </>
              )}
            </section>
          )}

          {(activeSection === "logs" || activeSection === "workspace-logs") && (
            <section
              className="api-key-panel logs-section"
              data-dashboard-logs-panel="true"
              id="logs"
            >
              <div className="dashboard-page-header">
                <div>
                  <h1 className="dashboard-page-title">Logs</h1>
                  <p className="dashboard-page-subtitle">
                    View your request logs and history.
                  </p>
                </div>
              </div>

              {/* Filters */}
              <div className="logs-filters">
                <label>
                  {locale.startsWith("zh") ? "起始" : "From"}
                  <input
                    onChange={(event) => setLogFrom(event.currentTarget.value)}
                    type="date"
                    value={logFrom}
                  />
                </label>
                <label>
                  {locale.startsWith("zh") ? "结束" : "To"}
                  <input
                    onChange={(event) => setLogTo(event.currentTarget.value)}
                    type="date"
                    value={logTo}
                  />
                </label>
                <label>
                  {locale.startsWith("zh") ? "服务商" : "Provider"}
                  <select
                    onChange={(event) =>
                      setLogProvider(event.currentTarget.value)
                    }
                    value={logProvider}
                  >
                    <option value="">
                      {locale.startsWith("zh") ? "全部" : "All"}
                    </option>
                    {gatewayProviders.map((provider) => (
                      <option key={provider.id} value={provider.id}>
                        {provider.name}
                      </option>
                    ))}
                  </select>
                </label>
                <button
                  className="button-link"
                  disabled={logLoading}
                  onClick={() => fetchLogs(1)}
                  type="button"
                >
                  {logLoading
                    ? locale.startsWith("zh")
                      ? "查询中…"
                      : "Loading…"
                    : locale.startsWith("zh")
                      ? "应用"
                      : "Apply"}
                </button>
                {(logFrom || logTo || logProvider) && (
                  <button
                    className="button-link secondary"
                    onClick={() => {
                      setLogFrom("");
                      setLogTo("");
                      setLogProvider("");
                      setLogLoaded(false);
                    }}
                    type="button"
                  >
                    {locale.startsWith("zh") ? "清除" : "Clear"}
                  </button>
                )}
              </div>

              {logError && (
                <p role="alert" className="workspace-form-error">
                  {logError}
                </p>
              )}
              <RequestLogTable
                rows={
                  activeSection === "workspace-logs"
                    ? logRows.filter(
                        (row) => row.workspaceId === activeWorkspaceId,
                      )
                    : logRows
                }
              />
              <>
                <div className="logs-pager">
                  <button
                    className="or-outline-btn"
                    disabled={logPage <= 1 || logLoading}
                    onClick={() => fetchLogs(logPage - 1)}
                    type="button"
                  >
                    ←
                  </button>
                  <span className="or-muted">
                    {locale.startsWith("zh")
                      ? `第 ${logPage} 页 · 共 ${logTotal} 条`
                      : `Page ${logPage} · ${logTotal} total`}
                  </span>
                  <button
                    className="or-outline-btn"
                    disabled={!logHasMore || logLoading}
                    onClick={() => fetchLogs(logPage + 1)}
                    type="button"
                  >
                    →
                  </button>
                </div>
              </>
            </section>
          )}

          {/* ── GUARDRAILS ── */}
          {activeSection === "guardrails" && (
            <section className="api-key-panel">
              <div className="dashboard-page-header">
                <div>
                  <h1 className="dashboard-page-title">
                    {t("dashboard.guardrails")}
                  </h1>
                  <p className="dashboard-page-subtitle">
                    {t("section.guardrailsDesc")}
                  </p>
                </div>
                <button
                  className="dashboard-keys-new-btn"
                  type="button"
                  onClick={() => setShowNewGuardrail(true)}
                >
                  {creatingGuardrail ? "…" : t("section.newGuardrail")}
                </button>
              </div>
              <div className="or-section-toolbar">
                <input
                  className="or-search-input"
                  placeholder={t("workspaceUi.searchName")}
                  aria-label={t("workspaceUi.searchName")}
                  type="search"
                  value={guardrailSearch}
                  onChange={(e) => setGuardrailSearch(e.target.value)}
                />
              </div>
              {showNewGuardrail && (
                <WorkspaceModal
                  labelledBy="new-guardrail-title"
                  onClose={() => {
                    if (!creatingGuardrail) setShowNewGuardrail(false);
                  }}
                >
                  <form
                    className="workspace-dialog"
                    role="dialog"
                    aria-modal="true"
                    aria-labelledby="new-guardrail-title"
                    onSubmit={(e) => {
                      e.preventDefault();
                      void handleCreateGuardrail();
                    }}
                  >
                    <h2 id="new-guardrail-title">
                      {t("section.newGuardrail")}
                    </h2>
                    <label className="or-field-label" htmlFor="guardrail-name">
                      {t("section.guardrailsTableName")}
                    </label>
                    <input
                      id="guardrail-name"
                      className="or-input"
                      autoFocus
                      required
                      maxLength={120}
                      value={newGuardrailName}
                      onChange={(e) => setNewGuardrailName(e.target.value)}
                    />
                    <p>{t("workspaceUi.guardrailCreateHint")}</p>
                    {guardrailsError && (
                      <p role="alert" className="workspace-form-error">
                        {guardrailsError}
                      </p>
                    )}
                    <div className="workspace-inline-actions">
                      <button
                        className="or-configure-btn"
                        type="button"
                        disabled={creatingGuardrail}
                        onClick={() => setShowNewGuardrail(false)}
                      >
                        {t("workspaceUi.cancel")}
                      </button>
                      <button
                        className="dashboard-keys-new-btn"
                        type="submit"
                        disabled={creatingGuardrail || !newGuardrailName.trim()}
                      >
                        {creatingGuardrail ? "…" : t("section.newGuardrail")}
                      </button>
                    </div>
                  </form>
                </WorkspaceModal>
              )}
              {guardrailsError && (
                <p
                  className="or-muted"
                  style={{ color: "#dc2626", marginBottom: 8 }}
                >
                  {guardrailsError}
                </p>
              )}
              <div className="or-table">
                <div className="or-table-head">
                  <span>{t("section.guardrailsTableName")}</span>
                  <span>{t("section.guardrailsTableStatus")}</span>
                  <span>{t("section.guardrailsTablePolicies")}</span>
                  <span>{t("section.guardrailsTableMembers")}</span>
                  <span>{t("section.guardrailsTableApiKeys")}</span>
                </div>
                {guardrailsLoading && guardrailRows.length === 0 ? (
                  <div className="or-table-row">
                    <span className="or-muted">
                      {t("section.loading") || "Loading…"}
                    </span>
                  </div>
                ) : guardrailRows.length === 0 ? (
                  <div className="or-table-row">
                    <span className="or-muted">
                      {t("section.guardrailsNoPolicies")}
                    </span>
                  </div>
                ) : (
                  guardrailRows
                    .filter((g) =>
                      g.name
                        .toLowerCase()
                        .includes(guardrailSearch.toLowerCase()),
                    )
                    .map((g) => {
                      const policyCount =
                        (g.allowed_models?.length ?? 0) +
                        (g.ignored_models?.length ?? 0) +
                        (g.allowed_providers?.length ?? 0) +
                        (g.ignored_providers?.length ?? 0) +
                        (g.content_filters?.length ?? 0) +
                        (g.content_filter_builtins?.length ?? 0) +
                        (g.limit_usd !== null ? 1 : 0);
                      return (
                        <div className="or-table-row" key={g.id}>
                          <span className="or-guardrail-name">
                            {g.name}
                            {g.description ? (
                              <small>{g.description}</small>
                            ) : null}
                            {guardrailActionErrors[g.id] ? (
                              <small
                                className="workspace-form-error"
                                role="alert"
                              >
                                {guardrailActionErrors[g.id]}
                              </small>
                            ) : null}
                          </span>
                          <span>
                            <span className="or-status-dot active" />{" "}
                            {t("section.guardrailsActive")}
                          </span>
                          <span className="or-muted">
                            <details
                              className="guardrail-keys-details"
                              onToggle={(event) => {
                                if (
                                  event.currentTarget.open &&
                                  guardrailPolicyDrafts[g.id] === undefined
                                ) {
                                  setGuardrailPolicyDrafts((prev) => ({
                                    ...prev,
                                    [g.id]: createGuardrailPolicyDraft(g),
                                  }));
                                }
                              }}
                            >
                              <summary>
                                {g.limit_usd != null
                                  ? `$${g.limit_usd}/mo`
                                  : policyCount > 0
                                    ? policyCount
                                    : t("section.guardrailsNoPolicies")}
                              </summary>
                              <div className="guardrail-keys-list">
                                <label className="auto-top-up-amount">
                                  {locale.startsWith("zh")
                                    ? "月度花费上限 (USD)"
                                    : "Monthly spend limit (USD)"}
                                  <input
                                    min={0}
                                    onChange={(event) =>
                                      setGuardrailPolicyDrafts((prev) => ({
                                        ...prev,
                                        [g.id]: {
                                          ...prev[g.id],
                                          limitUsd: event.currentTarget.value,
                                        },
                                      }))
                                    }
                                    placeholder={
                                      locale.startsWith("zh")
                                        ? "留空=无上限"
                                        : "Blank = no cap"
                                    }
                                    type="number"
                                    value={
                                      guardrailPolicyDrafts[g.id]?.limitUsd ??
                                      ""
                                    }
                                  />
                                </label>
                                <label className="auto-top-up-amount">
                                  {t("workspaceUi.guardrailAllowedModels")}
                                  <input
                                    onChange={(event) =>
                                      setGuardrailPolicyDrafts((prev) => ({
                                        ...prev,
                                        [g.id]: {
                                          ...prev[g.id],
                                          allowedModels:
                                            event.currentTarget.value,
                                        },
                                      }))
                                    }
                                    placeholder={t(
                                      "workspaceUi.guardrailBlankAll",
                                    )}
                                    type="text"
                                    value={
                                      guardrailPolicyDrafts[g.id]
                                        ?.allowedModels ?? ""
                                    }
                                  />
                                </label>
                                <label className="auto-top-up-amount">
                                  {t("workspaceUi.guardrailBlockedModels")}
                                  <input
                                    onChange={(event) =>
                                      setGuardrailPolicyDrafts((prev) => ({
                                        ...prev,
                                        [g.id]: {
                                          ...prev[g.id],
                                          ignoredModels:
                                            event.currentTarget.value,
                                        },
                                      }))
                                    }
                                    placeholder={t(
                                      "workspaceUi.guardrailBlankNone",
                                    )}
                                    type="text"
                                    value={
                                      guardrailPolicyDrafts[g.id]
                                        ?.ignoredModels ?? ""
                                    }
                                  />
                                </label>
                                <label className="auto-top-up-amount">
                                  {t("workspaceUi.guardrailAllowedProviders")}
                                  <input
                                    onChange={(event) =>
                                      setGuardrailPolicyDrafts((prev) => ({
                                        ...prev,
                                        [g.id]: {
                                          ...prev[g.id],
                                          allowedProviders:
                                            event.currentTarget.value,
                                        },
                                      }))
                                    }
                                    placeholder={t(
                                      "workspaceUi.guardrailBlankAll",
                                    )}
                                    type="text"
                                    value={
                                      guardrailPolicyDrafts[g.id]
                                        ?.allowedProviders ?? ""
                                    }
                                  />
                                </label>
                                <label className="auto-top-up-amount">
                                  {t("workspaceUi.guardrailBlockedProviders")}
                                  <input
                                    onChange={(event) =>
                                      setGuardrailPolicyDrafts((prev) => ({
                                        ...prev,
                                        [g.id]: {
                                          ...prev[g.id],
                                          ignoredProviders:
                                            event.currentTarget.value,
                                        },
                                      }))
                                    }
                                    placeholder={t(
                                      "workspaceUi.guardrailBlankNone",
                                    )}
                                    type="text"
                                    value={
                                      guardrailPolicyDrafts[g.id]
                                        ?.ignoredProviders ?? ""
                                    }
                                  />
                                </label>
                                <button
                                  className="button-link"
                                  disabled={guardrailLimitBusy === g.id}
                                  onClick={() => saveGuardrailLimit(g.id)}
                                  type="button"
                                >
                                  {guardrailLimitBusy === g.id
                                    ? locale.startsWith("zh")
                                      ? "保存中…"
                                      : "Saving…"
                                    : locale.startsWith("zh")
                                      ? "保存"
                                      : "Save"}
                                </button>
                              </div>
                            </details>
                          </span>
                          <span className="or-muted">
                            <details
                              className="guardrail-keys-details"
                              onToggle={(event) => {
                                if (
                                  event.currentTarget.open &&
                                  guardrailMemberMap[g.id] === undefined
                                ) {
                                  void loadGuardrailMembers(g.id);
                                }
                              }}
                            >
                              <summary>
                                ⚙{" "}
                                {assignmentCountLabel(
                                  guardrailMemberMap[g.id],
                                  {
                                    count: (count) =>
                                      `${count} ${t("workspaceUi.guardrailMembersUnit")}`,
                                    manage: t(
                                      "workspaceUi.guardrailManageAssignments",
                                    ),
                                    none: t(
                                      "workspaceUi.guardrailNoneAssigned",
                                    ),
                                  },
                                )}
                              </summary>
                              <div className="guardrail-keys-list">
                                {guardrailMemberBusy === g.id &&
                                guardrailMemberMap[g.id] === undefined ? (
                                  <span className="or-muted">
                                    {locale.startsWith("zh")
                                      ? "加载中…"
                                      : "Loading…"}
                                  </span>
                                ) : activeWorkspaceMembers.length === 0 ? (
                                  <span className="or-muted">
                                    {locale.startsWith("zh")
                                      ? "没有成员"
                                      : "No members"}
                                  </span>
                                ) : (
                                  activeWorkspaceMembers.map((member) => {
                                    const assigned = (
                                      guardrailMemberMap[g.id] ?? []
                                    ).includes(member.user_id);
                                    return (
                                      <label
                                        className="guardrail-key-row"
                                        key={member.id}
                                      >
                                        <input
                                          checked={assigned}
                                          disabled={
                                            guardrailMemberBusy === g.id
                                          }
                                          onChange={(event) =>
                                            toggleGuardrailMember(
                                              g.id,
                                              member.user_id,
                                              event.currentTarget.checked,
                                            )
                                          }
                                          type="checkbox"
                                        />
                                        {member.user_id}{" "}
                                        <span className="or-muted">
                                          · {member.role}
                                        </span>
                                      </label>
                                    );
                                  })
                                )}
                              </div>
                            </details>
                          </span>
                          <span
                            className="or-muted"
                            style={{
                              display: "flex",
                              justifyContent: "space-between",
                              alignItems: "flex-start",
                              gap: 8,
                            }}
                          >
                            <details
                              className="guardrail-keys-details"
                              onToggle={(event) => {
                                if (
                                  event.currentTarget.open &&
                                  guardrailKeyMap[g.id] === undefined
                                ) {
                                  void loadGuardrailKeys(g.id);
                                }
                              }}
                            >
                              <summary>
                                🔑{" "}
                                {assignmentCountLabel(guardrailKeyMap[g.id], {
                                  count: (count) =>
                                    `${count} ${t("workspaceUi.guardrailKeysUnit")}`,
                                  manage: t(
                                    "workspaceUi.guardrailManageAssignments",
                                  ),
                                  none: t("workspaceUi.guardrailNoneAssigned"),
                                })}
                              </summary>
                              <div className="guardrail-keys-list">
                                {guardrailKeyBusy === g.id &&
                                guardrailKeyMap[g.id] === undefined ? (
                                  <span className="or-muted">
                                    {locale.startsWith("zh")
                                      ? "加载中…"
                                      : "Loading…"}
                                  </span>
                                ) : workspaceApiKeys.length === 0 ? (
                                  <span className="or-muted">
                                    {locale.startsWith("zh")
                                      ? "没有 API Key"
                                      : "No API keys"}
                                  </span>
                                ) : (
                                  workspaceApiKeys.map((key) => {
                                    const assigned = (
                                      guardrailKeyMap[g.id] ?? []
                                    ).includes(key.hash);
                                    return (
                                      <label
                                        className="guardrail-key-row"
                                        key={key.id}
                                      >
                                        <input
                                          checked={assigned}
                                          disabled={guardrailKeyBusy === g.id}
                                          onChange={(event) =>
                                            toggleGuardrailKey(
                                              g.id,
                                              key.hash,
                                              event.currentTarget.checked,
                                            )
                                          }
                                          type="checkbox"
                                        />
                                        {key.name}{" "}
                                        <span className="or-muted">
                                          ···{key.keyLast4}
                                        </span>
                                      </label>
                                    );
                                  })
                                )}
                              </div>
                            </details>
                            <button
                              type="button"
                              aria-label={t("section.delete") || "Delete"}
                              title={t("section.delete") || "Delete"}
                              onClick={() => handleDeleteGuardrail(g.id)}
                              style={{
                                background: "none",
                                border: "none",
                                cursor: "pointer",
                                color: "#9ca3af",
                                fontSize: "1.1rem",
                                lineHeight: 1,
                                padding: "0 4px",
                              }}
                            >
                              ×
                            </button>
                          </span>
                        </div>
                      );
                    })
                )}
                <div className="or-table-footer">
                  {guardrailRows.length}{" "}
                  {guardrailRows.length === 1 ? "guardrail" : "guardrails"}
                </div>
              </div>
            </section>
          )}

          {/* ── ROUTING ── */}
          {activeSection === "router-sim" && (
            <section className="api-key-panel">
              <div className="dashboard-page-header">
                <div>
                  <h1 className="dashboard-page-title">
                    {t("dashboard.routing")}
                  </h1>
                </div>
              </div>
              <div className="or-routing-block">
                <div className="or-routing-label-col">
                  <div className="or-routing-icon">⇄</div>
                  <strong>{t("section.routingAutoRouter")}</strong>
                  <p>{t("section.routingAutoRouterDesc")}</p>
                </div>
                <div className="or-routing-content-col">
                  <label className="or-field-label">
                    {t("workspaceUi.costTier")}
                  </label>
                  <select
                    className="or-select"
                    aria-label={t("workspaceUi.costTier")}
                    disabled
                  >
                    <option>{t("workspaceUi.lowDefault")}</option>
                  </select>
                  <p className="or-field-hint">
                    {t("workspaceUi.autoRouterUnavailable")}
                  </p>
                  <label className="or-field-label">
                    {t("section.routingAllowedModels")}
                  </label>
                  <textarea
                    className="or-textarea"
                    placeholder="anthropic/*, openai/gpt-4o, google/*"
                    rows={4}
                    disabled
                  />
                  <p className="or-field-hint">
                    {t("section.routingAllowedModelsHint")}
                  </p>
                  <div className="or-toggle-row">
                    <span>{t("section.routingPreventOverrides")}</span>
                    <button
                      className="or-toggle"
                      type="button"
                      role="switch"
                      aria-checked={false}
                      aria-label={t("section.routingPreventOverrides")}
                      disabled
                    />
                  </div>
                  <div style={{ textAlign: "right", marginTop: 12 }}>
                    <button
                      className="dashboard-keys-new-btn"
                      type="button"
                      disabled
                    >
                      {t("section.save")}
                    </button>
                  </div>
                </div>
              </div>
              <div className="or-routing-block">
                <div className="or-routing-label-col">
                  <div className="or-routing-icon">≡</div>
                  <strong>{t("section.routingDefaultSort")}</strong>
                  <p>{t("section.routingDefaultSortDesc")}</p>
                </div>
                <div className="or-routing-content-col">
                  <select
                    className="or-select"
                    value={activeWorkspace?.default_provider_sort ?? ""}
                    onChange={(e) =>
                      persistWorkspaceSelect(
                        "default_provider_sort",
                        e.target.value || null,
                      )
                    }
                  >
                    <option value="">
                      {t("section.routingDefaultSortBalanced")}
                    </option>
                    <option value="price">
                      {t("section.routingDefaultSortPrice")}
                    </option>
                    <option value="throughput">
                      {t("section.routingDefaultSortThroughput")}
                    </option>
                    <option value="latency">
                      {t("section.routingDefaultSortLatency")}
                    </option>
                  </select>
                </div>
              </div>
              <div className="or-routing-block">
                <div className="or-routing-label-col">
                  <div className="or-routing-icon">⊙</div>
                  <strong>{t("section.routingDefaultModel")}</strong>
                  <p>{t("section.routingDefaultModelDesc")}</p>
                </div>
                <div className="or-routing-content-col">
                  <select
                    className="or-select"
                    value={activeWorkspace?.default_text_model ?? ""}
                    onChange={(e) =>
                      persistWorkspaceSelect(
                        "default_text_model",
                        e.target.value || null,
                      )
                    }
                  >
                    <option value="">{t("section.routingNoDefault")}</option>
                    {gatewayModels.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </section>
          )}

          {/* ── PRESETS ── */}
          {activeSection === "presets" &&
            presetView === "list" &&
            presetRows.length === 0 &&
            !presetLoading && (
              <section className="api-key-panel">
                <div className="dashboard-page-header">
                  <div>
                    <h1 className="dashboard-page-title">
                      {t("dashboard.presets")}
                    </h1>
                    <p className="dashboard-page-subtitle">
                      {t("section.presetsDesc")}
                    </p>
                  </div>
                  <button
                    className="dashboard-keys-new-btn"
                    type="button"
                    onClick={() => setPresetView("new")}
                  >
                    {t("section.newPreset")}
                  </button>
                </div>
                <div className="activity-empty" style={{ paddingTop: 40 }}>
                  <span style={{ fontSize: 32, lineHeight: 1 }}>🗄</span>
                  <p style={{ marginTop: 12 }}>{t("section.presetsEmpty")}</p>
                  <span>{t("section.presetsEmptyDesc")}</span>
                </div>
              </section>
            )}
          {activeSection === "presets" && presetView === "new" && (
            <section className="api-key-panel preset-form-panel">
              {/* breadcrumb + title */}
              <div className="preset-form-topbar">
                <button
                  className="preset-back-link"
                  type="button"
                  onClick={() => setPresetView("list")}
                >
                  ← {t("dashboard.presets")}
                </button>
                <span className="preset-breadcrumb-sep">›</span>
                <span className="preset-breadcrumb-cur">New Preset</span>
              </div>
              <div
                className="dashboard-page-header"
                style={{ marginBottom: 24 }}
              >
                <h1 className="dashboard-page-title">New Preset</h1>
                <button className="dashboard-keys-new-btn" type="button">
                  Save Preset
                </button>
              </div>

              {/* Basic Info */}
              <div className="preset-section">
                <div className="preset-section-label-col">
                  <div className="preset-section-icon">ⓘ</div>
                  <strong>Basic Info</strong>
                  <p>
                    Preset name and description for identification and
                    organization.
                  </p>
                </div>
                <div className="preset-section-fields">
                  <div className="preset-field-group">
                    <label className="or-field-label">Name</label>
                    <input className="or-input preset-input" placeholder="" />
                  </div>
                  <div className="preset-field-group">
                    <label className="or-field-label">Slug</label>
                    <input className="or-input preset-input" placeholder="" />
                  </div>
                  <div className="preset-field-group">
                    <label className="or-field-label">Description</label>
                    <input className="or-input preset-input" placeholder="" />
                  </div>
                </div>
              </div>

              {/* System Prompt */}
              <div className="preset-section">
                <div className="preset-section-label-col">
                  <div className="preset-section-icon">📄</div>
                  <strong>
                    System Prompt{" "}
                    <span style={{ fontWeight: 400 }}>(Optional)</span>
                  </strong>
                  <p>
                    Set instructions that will be included with every request
                    using this preset.
                  </p>
                </div>
                <div className="preset-section-fields">
                  <textarea
                    className="or-textarea preset-input"
                    rows={5}
                    placeholder=""
                    style={{ minHeight: 100 }}
                  />
                </div>
              </div>

              {/* Models */}
              <div className="preset-section">
                <div className="preset-section-label-col">
                  <div className="preset-section-icon">⊙</div>
                  <strong>Models</strong>
                </div>
                <div className="preset-section-fields">
                  <div className="or-field-label">
                    Model Selection (Optional)
                  </div>
                  <p className="or-field-hint">
                    Specify which model(s) this preset should use. Leave empty
                    to allow any model. If multiple models are selected, they
                    will be used as fallbacks.
                  </p>
                  <button
                    className="or-add-dest-btn"
                    style={{
                      marginTop: 10,
                      padding: "7px 14px",
                      fontSize: "0.875rem",
                    }}
                    type="button"
                  >
                    + Add model
                  </button>
                </div>
              </div>

              {/* Provider Routing */}
              <div className="preset-section">
                <div className="preset-section-label-col">
                  <div className="preset-section-icon">⚙</div>
                  <strong>Provider Routing</strong>
                  <p>
                    Control which providers are used and routing preferences.
                  </p>
                </div>
                <div className="preset-section-fields">
                  <div className="or-field-label">Provider Preferences</div>
                  <p className="or-field-hint">
                    Configure provider routing preferences like allowed/ignored
                    providers, fallbacks, etc.
                  </p>
                  <label
                    className="preset-checkbox-row"
                    style={{ marginTop: 10 }}
                  >
                    <input
                      type="checkbox"
                      checked={presetIncludeProviderPrefs}
                      onChange={(e) =>
                        setPresetIncludeProviderPrefs(e.target.checked)
                      }
                    />
                    <span>Include Provider Preferences</span>
                  </label>
                  {presetIncludeProviderPrefs && (
                    <div className="preset-provider-prefs">
                      <div className="preset-field-group">
                        <label className="or-field-label">sort</label>
                        <p className="or-field-hint">
                          The sorting strategy to use for this request, if
                          "order" is not specified.
                        </p>
                        <select className="or-select preset-input">
                          <option value="">--</option>
                          <option>price</option>
                          <option>throughput</option>
                          <option>latency</option>
                        </select>
                      </div>
                      <div className="preset-field-group">
                        <label className="or-field-label">
                          data_collection
                        </label>
                        <p className="or-field-hint">
                          Data collection setting. allow / deny
                        </p>
                        <select className="or-select preset-input">
                          <option value="">--</option>
                          <option>allow</option>
                          <option>deny</option>
                        </select>
                      </div>
                      <div className="preset-field-group">
                        <label className="or-field-label">order</label>
                        <p className="or-field-hint">
                          An ordered list of provider slugs. The router will
                          attempt to use the first provider in the subset of
                          this list that supports your requested model.
                        </p>
                        <div className="preset-provider-multiselect">
                          <input
                            className="or-search-input"
                            placeholder="Search..."
                            style={{ marginBottom: 8 }}
                          />
                          <div className="preset-provider-checklist">
                            {[
                              "Anthropic",
                              "OpenAI",
                              "Google",
                              "Groq",
                              "Mistral",
                              "DeepSeek",
                              "Azure",
                              "Amazon Bedrock",
                              "Together",
                              "Fireworks",
                              "Perplexity",
                              "Cohere",
                            ].map((p) => (
                              <label className="preset-checkbox-row" key={p}>
                                <input type="checkbox" />
                                <span>{p}</span>
                              </label>
                            ))}
                          </div>
                        </div>
                      </div>
                      <div className="preset-field-group">
                        <label className="or-field-label">only</label>
                        <p className="or-field-hint">
                          List of provider slugs to allow for this request.
                        </p>
                        <div className="preset-provider-multiselect">
                          <input
                            className="or-search-input"
                            placeholder="Search..."
                            style={{ marginBottom: 8 }}
                          />
                          <div className="preset-provider-checklist">
                            {[
                              "Anthropic",
                              "OpenAI",
                              "Google",
                              "Groq",
                              "Mistral",
                              "DeepSeek",
                              "Azure",
                              "Amazon Bedrock",
                            ].map((p) => (
                              <label className="preset-checkbox-row" key={p}>
                                <input type="checkbox" />
                                <span>{p}</span>
                              </label>
                            ))}
                          </div>
                        </div>
                      </div>
                      <div className="preset-field-group">
                        <label className="or-field-label">ignore</label>
                        <p className="or-field-hint">
                          List of provider slugs to ignore for this request.
                        </p>
                        <div className="preset-provider-multiselect">
                          <input
                            className="or-search-input"
                            placeholder="Search..."
                            style={{ marginBottom: 8 }}
                          />
                          <div className="preset-provider-checklist">
                            {[
                              "Anthropic",
                              "OpenAI",
                              "Google",
                              "Groq",
                              "Mistral",
                              "DeepSeek",
                              "Azure",
                              "Amazon Bedrock",
                            ].map((p) => (
                              <label className="preset-checkbox-row" key={p}>
                                <input type="checkbox" />
                                <span>{p}</span>
                              </label>
                            ))}
                          </div>
                        </div>
                      </div>
                      <div className="preset-field-group">
                        <label className="or-field-label">quantizations</label>
                        <p className="or-field-hint">
                          A list of quantization levels to filter the provider
                          by.
                        </p>
                        <div
                          className="preset-provider-checklist"
                          style={{
                            border: "1px solid #e6e7ef",
                            borderRadius: 8,
                            padding: 10,
                          }}
                        >
                          {[
                            "int4",
                            "int8",
                            "fp4",
                            "fp6",
                            "fp8",
                            "fp16",
                            "bf16",
                            "fp32",
                            "unknown",
                          ].map((q) => (
                            <label className="preset-checkbox-row" key={q}>
                              <input type="checkbox" />
                              <span>{q}</span>
                            </label>
                          ))}
                        </div>
                      </div>
                      <div className="preset-field-group">
                        <label className="or-field-label">max_price</label>
                        <p className="or-field-hint">
                          Maximum price per million tokens (USD).
                        </p>
                        <div
                          style={{
                            display: "flex",
                            gap: 12,
                            alignItems: "center",
                          }}
                        >
                          <div>
                            <span className="or-field-hint">Prompt:</span>
                            <input
                              className="or-input"
                              style={{ width: 100, marginLeft: 6 }}
                              placeholder="0.00"
                            />
                          </div>
                          <div>
                            <span className="or-field-hint">Completion:</span>
                            <input
                              className="or-input"
                              style={{ width: 100, marginLeft: 6 }}
                              placeholder="0.00"
                            />
                          </div>
                        </div>
                      </div>
                      <div className="preset-field-group">
                        <label className="or-field-label">
                          preferred_min_throughput
                        </label>
                        <p className="or-field-hint">
                          Preferred minimum throughput (tokens/sec). Endpoints
                          below may still be used but are deprioritized.
                        </p>
                        <div className="preset-throughput-grid">
                          {["p50", "p75", "p90", "p99"].map((p) => (
                            <div key={p}>
                              <span className="or-field-hint">{p}</span>
                              <input
                                className="or-input"
                                placeholder="e.g. 100"
                              />
                            </div>
                          ))}
                        </div>
                      </div>
                      <div className="preset-field-group">
                        <label className="or-field-label">
                          preferred_max_latency
                        </label>
                        <p className="or-field-hint">
                          Preferred maximum latency (seconds). Endpoints above
                          may still be used but are deprioritized.
                        </p>
                        <div className="preset-throughput-grid">
                          {["p50", "p75", "p90", "p99"].map((p) => (
                            <div key={p}>
                              <span className="or-field-hint">{p}</span>
                              <input
                                className="or-input"
                                placeholder="e.g. 5"
                              />
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* Parameters */}
              <div className="preset-section">
                <div className="preset-section-label-col">
                  <div className="preset-section-icon">⚙</div>
                  <strong>Parameters</strong>
                </div>
                <div className="preset-section-fields">
                  <div className="or-field-label">Parameters</div>
                  <p className="or-field-hint">
                    Configure model parameters. Check the boxes to include
                    parameters in this preset.
                  </p>
                  {[
                    {
                      name: "Temperature",
                      hint: "Controls randomness. Lower = more deterministic.",
                      min: 0,
                      max: 2,
                      step: 0.01,
                      def: 1,
                    },
                    {
                      name: "Top P",
                      hint: "Nucleus sampling. Controls diversity via cumulative probability.",
                      min: 0,
                      max: 1,
                      step: 0.01,
                      def: 1,
                    },
                    {
                      name: "Top K",
                      hint: "Limits the number of highest probability tokens to consider.",
                      min: 1,
                      max: 200,
                      step: 1,
                      def: 40,
                    },
                    {
                      name: "Frequency Penalty",
                      hint: "Reduces repetition based on token frequency.",
                      min: -2,
                      max: 2,
                      step: 0.01,
                      def: 0,
                    },
                    {
                      name: "Presence Penalty",
                      hint: "Reduces repetition based on whether tokens appear.",
                      min: -2,
                      max: 2,
                      step: 0.01,
                      def: 0,
                    },
                    {
                      name: "Repetition Penalty",
                      hint: "Penalizes repetition. Values > 1 discourage repetition.",
                      min: 0.1,
                      max: 5,
                      step: 0.01,
                      def: 1,
                    },
                    {
                      name: "Max Tokens",
                      hint: "Maximum number of tokens to generate.",
                      min: 1,
                      max: 200000,
                      step: 1,
                      def: 1024,
                    },
                  ].map((p) => (
                    <div className="preset-param-row" key={p.name}>
                      <label className="preset-checkbox-row">
                        <input type="checkbox" />
                        <span className="or-field-label">{p.name}</span>
                      </label>
                      <p className="or-field-hint">{p.hint}</p>
                      <div className="preset-param-control">
                        <input
                          className="or-slider"
                          type="range"
                          min={p.min}
                          max={p.max}
                          step={p.step}
                          defaultValue={p.def}
                          style={{ flex: 1 }}
                        />
                        <input
                          className="or-input"
                          defaultValue={p.def}
                          style={{ width: 70, textAlign: "right" }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Reasoning */}
              <div className="preset-section">
                <div className="preset-section-label-col">
                  <div className="preset-section-icon">💡</div>
                  <strong>Reasoning</strong>
                </div>
                <div className="preset-section-fields">
                  <label className="preset-checkbox-row">
                    <input type="checkbox" />
                    <span className="or-field-label">
                      Include Reasoning config
                    </span>
                  </label>
                  <p className="or-field-hint">
                    Configure reasoning (thinking) parameters for models that
                    support extended reasoning.
                  </p>
                  <div className="preset-param-row" style={{ marginTop: 12 }}>
                    <label className="preset-checkbox-row">
                      <input type="checkbox" />
                      <span className="or-field-label">Enable Reasoning</span>
                    </label>
                    <p className="or-field-hint">
                      Enable extended reasoning for models that support it
                      (e.g., Claude, Gemini).
                    </p>
                  </div>
                  <div className="preset-param-row">
                    <label className="preset-checkbox-row">
                      <input type="checkbox" />
                      <span className="or-field-label">Reasoning Effort</span>
                    </label>
                    <select className="or-select preset-input">
                      <option>medium</option>
                      <option>low</option>
                      <option>high</option>
                    </select>
                  </div>
                  <div className="preset-param-row">
                    <label className="preset-checkbox-row">
                      <input type="checkbox" />
                      <span className="or-field-label">
                        Reasoning Max Tokens
                      </span>
                    </label>
                    <input
                      className="or-input preset-input"
                      defaultValue={1024}
                    />
                  </div>
                  <div className="preset-param-row">
                    <label className="preset-checkbox-row">
                      <input type="checkbox" />
                      <span className="or-field-label">
                        Exclude Reasoning from Response
                      </span>
                    </label>
                    <p className="or-field-hint">
                      When enabled, reasoning tokens will not be included in the
                      response output.
                    </p>
                  </div>
                </div>
              </div>

              <div
                style={{
                  display: "flex",
                  justifyContent: "flex-end",
                  paddingTop: 16,
                  borderTop: "1px solid #e6e7ef",
                  marginTop: 24,
                }}
              >
                <button
                  className="or-outline-btn"
                  type="button"
                  onClick={() => setPresetView("list")}
                  style={{ marginRight: 10 }}
                >
                  Cancel
                </button>
                <button className="dashboard-keys-new-btn" type="button">
                  Save Preset
                </button>
              </div>
            </section>
          )}

          {activeSection === "apps" && <DeveloperAppsPanel />}

          {/* ── PLUGINS ── */}
          {activeSection === "plugins" && (
            <section
              className="api-key-panel"
              data-dashboard-plugins-contract-status="request-level-contract"
              data-dashboard-plugins-panel="true"
            >
              <div className="dashboard-page-header">
                <div>
                  <h1 className="dashboard-page-title">
                    {t("workspaceUi.tools")}
                  </h1>
                </div>
              </div>
              <div
                className="workspace-tabs"
                role="tablist"
                aria-label={t("workspaceUi.tools")}
              >
                <button
                  data-slot="workspace-tab"
                  role="tab"
                  type="button"
                  aria-selected={toolsTab === "server"}
                  onClick={() => setToolsTab("server")}
                >
                  {t("workspaceUi.serverTools")}
                </button>
                <button
                  data-slot="workspace-tab"
                  role="tab"
                  type="button"
                  aria-selected={toolsTab === "plugins"}
                  onClick={() => setToolsTab("plugins")}
                >
                  {t("dashboard.plugins")}
                </button>
              </div>
              {toolsTab === "server" ? (
                <WorkspaceServerTools workspaceId={activeWorkspaceId} />
              ) : (
                <>
                  <h3 className="or-subsection-title">
                    {t("section.pluginsTitle")}
                  </h3>
                  <p className="or-subsection-desc">
                    {t("section.pluginsDesc")}
                  </p>
                  <div className="or-plugin-contract-callout">
                    <div>
                      <span className="or-field-label">
                        {t("plugin.contractStatusTitle")}
                      </span>
                      <p className="or-field-hint">
                        {t("plugin.contractStatusBody")}
                      </p>
                    </div>
                    <div className="or-plugin-actions">
                      <Link
                        className="or-configure-btn"
                        data-dashboard-plugins-docs-link="true"
                        to="/docs"
                        hash="plugins"
                      >
                        <BookOpen size={14} />
                        {t("plugin.docsLink")}
                      </Link>
                      <Link
                        className="or-configure-btn"
                        data-dashboard-plugins-api-reference-link="true"
                        to="/api-reference"
                      >
                        <SlidersHorizontal size={14} />
                        {t("plugin.apiReferenceLink")}
                      </Link>
                    </div>
                  </div>
                  <div className="or-plugin-list">
                    <div
                      className="or-plugin-row"
                      data-dashboard-plugin-row="web-search"
                    >
                      <div>
                        <span className="or-plugin-name">
                          {t("plugin.webSearch")}
                        </span>
                        <span className="or-plugin-desc">
                          {t("plugin.webSearchDesc")}
                        </span>
                      </div>
                      <div className="or-plugin-actions">
                        <Link
                          className="or-configure-btn"
                          to="/docs"
                          hash="plugins"
                        >
                          <SlidersHorizontal size={14} />
                          {t("plugin.configure")}
                        </Link>
                      </div>
                    </div>
                    <div
                      className="or-plugin-row"
                      data-dashboard-plugin-row="pdf-inputs"
                    >
                      <div>
                        <span className="or-plugin-name">
                          {t("plugin.pdfInputs")}
                        </span>
                        <span className="or-plugin-desc">
                          {t("plugin.pdfInputsDesc")}
                        </span>
                      </div>
                      <div className="or-plugin-actions">
                        <Link
                          className="or-configure-btn"
                          to="/docs"
                          hash="plugins"
                        >
                          <SlidersHorizontal size={14} />
                          {t("plugin.configure")}
                        </Link>
                      </div>
                    </div>
                    <div
                      className="or-plugin-row"
                      data-dashboard-plugin-row="response-healing"
                    >
                      <div>
                        <span className="or-plugin-name">
                          {t("plugin.responseHealing")}
                        </span>
                        <span className="or-plugin-desc">
                          {t("plugin.responseHealingDesc")}
                        </span>
                      </div>
                      <div className="or-plugin-actions">
                        <Link
                          className="or-configure-btn"
                          to="/docs"
                          hash="plugins"
                        >
                          <SlidersHorizontal size={14} />
                          {t("plugin.configure")}
                        </Link>
                        <button
                          className="or-toggle"
                          type="button"
                          role="switch"
                          aria-checked={false}
                          aria-label={t("plugin.responseHealing")}
                          disabled
                        />
                      </div>
                    </div>
                    <div
                      className="or-plugin-row"
                      data-dashboard-plugin-row="pareto-router"
                    >
                      <div>
                        <span className="or-plugin-name">
                          {t("plugin.paretoRouter")}
                        </span>
                        <span className="or-plugin-desc">
                          {t("plugin.paretoRouterDesc")}
                        </span>
                      </div>
                      <div className="or-plugin-actions">
                        <Link
                          className="or-configure-btn"
                          to="/docs"
                          hash="plugins"
                        >
                          <SlidersHorizontal size={14} />
                          {t("plugin.configure")}
                        </Link>
                        <button
                          className="or-toggle"
                          type="button"
                          role="switch"
                          aria-checked={false}
                          aria-label={t("plugin.paretoRouter")}
                          disabled
                        />
                      </div>
                    </div>
                  </div>
                </>
              )}
            </section>
          )}

          {/* ── OBSERVABILITY ── */}
          {activeSection === "observability" && (
            <section className="api-key-panel">
              <div className="dashboard-page-header">
                <div>
                  <h1 className="dashboard-page-title">
                    {t("dashboard.observability")}
                  </h1>
                </div>
              </div>
              <div className="or-obs-row">
                <div>
                  <span className="or-field-label">
                    {t("section.obsLogging")}{" "}
                    <span className="nav-beta-tag">Beta</span>
                  </span>
                  <p className="or-field-hint">{t("section.obsLoggingDesc")}</p>
                </div>
                <button
                  className={`or-toggle${activeWorkspace?.is_observability_io_logging_enabled ? " is-on" : ""}`}
                  type="button"
                  role="switch"
                  aria-checked={
                    !!activeWorkspace?.is_observability_io_logging_enabled
                  }
                  aria-label={t("section.obsLogging")}
                  onClick={() =>
                    persistWorkspaceFlag(
                      "is_observability_io_logging_enabled",
                      !activeWorkspace?.is_observability_io_logging_enabled,
                    )
                  }
                />
              </div>
              <div className="or-obs-row">
                <div>
                  <span className="or-field-label">
                    {t("section.obsBroadcast")}
                  </span>
                  <p className="or-field-hint">
                    {t("section.obsBroadcastDesc")}
                  </p>
                </div>
                <button
                  className={`or-toggle${activeWorkspace?.is_observability_broadcast_enabled ? " is-on" : ""}`}
                  type="button"
                  role="switch"
                  aria-checked={
                    !!activeWorkspace?.is_observability_broadcast_enabled
                  }
                  aria-label={t("section.obsBroadcast")}
                  onClick={() =>
                    persistWorkspaceFlag(
                      "is_observability_broadcast_enabled",
                      !activeWorkspace?.is_observability_broadcast_enabled,
                    )
                  }
                />
              </div>
              <p className="or-section-label" style={{ marginTop: 16 }}>
                {t("section.obsAvailable")}
              </p>
              <WorkspaceDestinations
                workspaceId={activeWorkspaceId}
                enabled={Boolean(
                  activeWorkspace?.is_observability_broadcast_enabled,
                )}
              />
            </section>
          )}

          {/* ── CLASSIFIERS ── */}
          {activeSection === "files" && (
            <WorkspaceFilesPanel
              workspaceId={activeWorkspaceId}
              onOpenKeys={() => setActiveSection("api-keys")}
            />
          )}
          {activeSection === "classifiers" && <WorkspaceClassifiersPanel />}

          {/* ── SETTINGS ── */}
          {activeSection === "settings" && (
            <section
              className="api-key-panel"
              data-dashboard-settings-panel="true"
              id="settings"
            >
              <div className="dashboard-page-header">
                <div>
                  <h1 className="dashboard-page-title">
                    {t("dashboard.settings")}
                  </h1>
                  <p className="dashboard-page-subtitle">
                    {t("workspaceUi.settingsDesc")}
                  </p>
                </div>
              </div>
              <div className="or-settings-block">
                <div className="or-settings-row">
                  <span className="or-settings-key">
                    {t("section.settingsCreated")}
                  </span>
                  <span className="or-settings-val">
                    {activeWorkspace?.created_at
                      ? new Date(activeWorkspace.created_at).toLocaleString()
                      : "—"}
                  </span>
                </div>
                <div className="or-settings-row">
                  <span className="or-settings-key">
                    {t("section.settingsId")}
                  </span>
                  <span className="or-settings-val or-mono">
                    {activeWorkspace?.id ?? "—"}
                  </span>
                </div>
              </div>
              <div className="or-settings-block">
                <h3 className="or-subsection-title">
                  {t("section.settingsGeneral")}
                </h3>
                <div className="or-settings-row">
                  <span className="or-settings-key">
                    {t("section.settingsName")}
                  </span>
                  <input
                    className="or-input"
                    value={wsSettingsName}
                    onChange={(e) => setWsSettingsName(e.target.value)}
                  />
                </div>
                <div className="or-settings-row">
                  <span className="or-settings-key">
                    {t("section.settingsDiscount")}
                  </span>
                  <div>
                    <button
                      className={`or-toggle${activeWorkspace?.is_data_discount_logging_enabled ? " is-on" : ""}`}
                      type="button"
                      role="switch"
                      aria-checked={
                        !!activeWorkspace?.is_data_discount_logging_enabled
                      }
                      aria-label={t("section.settingsDiscount")}
                      disabled={!privacyToggles.discount}
                      onClick={() =>
                        persistWorkspaceFlag(
                          "is_data_discount_logging_enabled",
                          !activeWorkspace?.is_data_discount_logging_enabled,
                        )
                      }
                    />
                    {!privacyToggles.discount ? (
                      <p className="or-field-hint" style={{ marginTop: 4 }}>
                        {t("section.settingsDiscountHint")}
                      </p>
                    ) : null}
                  </div>
                </div>
              </div>
              {activeWorkspace && (
                <WorkspaceBudgetEditor
                  key={activeWorkspace.id}
                  workspace={activeWorkspace}
                  onSaved={() => {
                    void listWorkspaces().then((result) =>
                      setWorkspaceRows(result.data),
                    );
                  }}
                />
              )}
              <div className="or-settings-block" style={{ marginTop: 24 }}>
                <h3 className="or-subsection-title">
                  {t("section.settingsVideoGen")}
                </h3>
                <div className="or-settings-row">
                  <div>
                    <span className="or-settings-key">
                      {t("section.settingsWebhookUrl")}
                    </span>
                    <p className="or-field-hint">
                      {t("section.settingsWebhookUrlDesc")}
                    </p>
                  </div>
                  <input
                    className="or-input"
                    disabled
                    aria-label={t("section.settingsWebhookUrl")}
                    placeholder="https://example.com/webhook"
                    style={{ width: 280 }}
                  />
                </div>
                <div className="or-settings-row" style={{ marginTop: 12 }}>
                  <div>
                    <span className="or-settings-key">
                      {t("section.settingsWebhookSecret")}
                    </span>
                    <p className="or-field-hint">
                      {t("section.settingsWebhookSecretDesc")}
                    </p>
                  </div>
                  <div
                    style={{ display: "flex", alignItems: "center", gap: 8 }}
                  >
                    <input
                      className="or-input"
                      defaultValue={t("section.settingsWebhookSecretNone")}
                      readOnly
                      style={{ width: 240 }}
                    />
                    <button
                      className="or-gear-btn"
                      type="button"
                      disabled
                      title={t("workspaceUi.videoUnavailable")}
                    >
                      ↺
                    </button>
                  </div>
                </div>
              </div>
              <p className="or-field-hint">
                {t("workspaceUi.videoUnavailable")}
              </p>
              {wsSettingsError && (
                <p role="alert" className="workspace-form-error">
                  {wsSettingsError}
                </p>
              )}
              <div
                style={{
                  textAlign: "right",
                  marginTop: 16,
                  display: "flex",
                  justifyContent: "flex-end",
                  alignItems: "center",
                  gap: 12,
                }}
              >
                {wsSettingsSaved ? (
                  <span style={{ fontSize: "0.8125rem", color: "#16a34a" }}>
                    {t("section.settingsSaved")}
                  </span>
                ) : null}
                <button
                  className="dashboard-keys-new-btn"
                  type="button"
                  disabled={
                    wsSettingsSaving ||
                    !wsSettingsName.trim() ||
                    wsSettingsName.trim() === activeWorkspace?.name
                  }
                  onClick={() => void onSaveWorkspaceSettings()}
                >
                  {wsSettingsSaving ? "…" : t("section.save")}
                </button>
              </div>
              <div className="or-settings-block" style={{ marginTop: 24 }}>
                <h3>{t("workspaces.members.title")}</h3>
                <p className="or-field-hint">
                  {t("workspaces.members.subtitle")}
                </p>
                <button
                  className="or-configure-btn"
                  type="button"
                  onClick={() => setActiveSection("members")}
                >
                  {t("workspaceUi.manageMembers")}
                </button>
              </div>
            </section>
          )}

          {/* ── PROFILE ── */}
          {activeSection === "profile" && (
            <section
              className="api-key-panel"
              data-dashboard-profile-panel="true"
              id="profile"
            >
              {/* Avatar + name */}
              <div className="or-profile-header">
                <div className="or-profile-avatar-wrap">
                  <div className="or-profile-avatar">
                    {session.user.name?.[0]?.toUpperCase() ||
                      session.user.email?.[0]?.toUpperCase() ||
                      "U"}
                  </div>
                </div>
                <div>
                  <div className="or-profile-name">
                    {session.user.name ||
                      session.user.email?.split("@")[0] ||
                      "User"}
                  </div>
                  <div className="or-profile-email">{session.user.email}</div>
                </div>
              </div>

              <ProfileUsageSummary />

              <ProfileActivityHeatmap />

              {/* API Keys summary */}
              <div className="or-profile-section">
                <div className="or-profile-section-header">
                  <h3>
                    {t("section.profileApiKeys")}{" "}
                    <span style={{ color: "var(--brand-link)", marginLeft: 4 }}>
                      {apiKeys.length}
                    </span>
                  </h3>
                </div>
                <div className="profile-keys-meta">
                  <div>
                    <span className="profile-stat-label">
                      {t("section.profileActiveKeys")}
                    </span>
                    <strong>
                      {apiKeys.filter((k) => !k.disabledAt).length}
                    </strong>
                  </div>
                  <div>
                    <span className="profile-stat-label">
                      {t("section.profileDisabledKeys")}
                    </span>
                    <strong>
                      {apiKeys.filter((k) => k.disabledAt).length}
                    </strong>
                  </div>
                  <div>
                    <span className="profile-stat-label">Last created</span>
                    <strong>
                      {apiKeys.length > 0
                        ? new Date(apiKeys[0].createdAt).toLocaleDateString()
                        : "—"}
                    </strong>
                  </div>
                </div>
                {apiKeys.length > 0 && (
                  <div className="or-table" style={{ marginTop: 12 }}>
                    <div
                      className="or-table-head"
                      style={{ gridTemplateColumns: "1fr 200px 160px 100px" }}
                    >
                      <span>Name</span>
                      <span>Key</span>
                      <span>Workspace</span>
                      <span>Created</span>
                    </div>
                    {apiKeys.slice(0, 5).map((k) => (
                      <div
                        className="or-table-row"
                        style={{ gridTemplateColumns: "1fr 200px 160px 100px" }}
                        key={k.id}
                      >
                        <span>{k.name || "—"}</span>
                        <span className="or-mono">
                          {k.keyPrefix && k.keyLast4
                            ? `${k.keyPrefix}...${k.keyLast4}`
                            : "—"}
                        </span>
                        <span className="or-muted">
                          {workspaceRows.find(
                            (ws) =>
                              ws.id === (k.workspaceId || defaultWorkspaceId),
                          )?.name ?? "—"}
                        </span>
                        <span className="or-muted">
                          {new Date(k.createdAt).toLocaleDateString()}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </section>
          )}

          {/* ── MANAGEMENT KEYS ── */}
          {activeSection === "mgmt-keys" && (
            <section
              className="api-key-panel"
              data-dashboard-mgmt-keys-panel="true"
              id="mgmt-keys"
            >
              <div className="dashboard-page-header">
                <div>
                  <h1 className="dashboard-page-title">
                    {t("dashboard.mgmtKeys")}
                  </h1>
                  <p className="dashboard-page-subtitle">
                    {t("section.mgmtKeysDesc")}
                  </p>
                </div>
                <button
                  className="dashboard-keys-new-btn"
                  type="button"
                  onClick={() => {
                    setMgmtKeyName("");
                    setMgmtKeyCreated(null);
                    setMgmtKeyCopied(false);
                    setMgmtKeyError(null);
                    setShowMgmtKeyModal(true);
                  }}
                >
                  {t("section.newKey")}
                </button>
              </div>
              {(() => {
                const managementKeys = keys.filter((k) => k.canManageKeys);
                if (managementKeys.length === 0) {
                  return (
                    <div className="activity-empty" style={{ paddingTop: 40 }}>
                      <span style={{ fontSize: 32 }}>🔑</span>
                      <p>{t("section.mgmtKeysEmpty")}</p>
                      <span>{t("section.mgmtKeysEmptyDesc")}</span>
                    </div>
                  );
                }
                return (
                  <div className="dashboard-keys-table">
                    <div className="dashboard-keys-head">
                      <span>{t("dashboard.keysColumnKey")}</span>
                      <span>{t("section.mgmtKeysHint")}</span>
                      <span>{t("dashboard.keysColumnExpires")}</span>
                      <span>{t("requestLog.status")}</span>
                    </div>
                    {managementKeys.map((key) => (
                      <div className="dashboard-keys-row" key={key.id}>
                        <div className="dashboard-keys-cells">
                          <div className="dashboard-keys-cell-key">
                            <div className="key-title-row">
                              <strong>{key.name}</strong>
                            </div>
                          </div>
                          <div
                            className="dashboard-keys-cell"
                            data-label={t("section.mgmtKeysHint")}
                          >
                            <code className="dashboard-keys-secret">
                              {key.keyPrefix}...{key.keyLast4}
                            </code>
                          </div>
                          <div
                            className="dashboard-keys-cell"
                            data-label={t("dashboard.keysColumnExpires")}
                          >
                            {key.expiresAt
                              ? new Date(key.expiresAt).toLocaleDateString(
                                  locale,
                                )
                              : t("dashboard.keysNeverExpires")}
                          </div>
                          <div className="dashboard-keys-cell">
                            {key.disabledAt
                              ? t("requestLog.disabled")
                              : key.expiresAt &&
                                  new Date(key.expiresAt) <= new Date()
                                ? t("requestLog.expired")
                                : t("requestLog.active")}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                );
              })()}
              {/* Create Management Key modal */}
              {showMgmtKeyModal && (
                <div
                  className="create-key-modal-overlay"
                  onClick={(e) => {
                    if (e.target === e.currentTarget) {
                      setShowMgmtKeyModal(false);
                      setMgmtKeyCreated(null);
                    }
                  }}
                >
                  <div className="create-key-modal" style={{ maxWidth: 480 }}>
                    <button
                      className="create-key-modal-close"
                      type="button"
                      onClick={() => {
                        setShowMgmtKeyModal(false);
                        setMgmtKeyCreated(null);
                      }}
                    >
                      ✕
                    </button>
                    {mgmtKeyCreated ? (
                      <div className="create-key-reveal">
                        <p className="create-key-reveal-title">
                          Create a Management Key
                        </p>
                        <p
                          style={{
                            fontSize: "0.875rem",
                            color: "#555",
                            textAlign: "center",
                            marginBottom: 12,
                          }}
                        >
                          Your new management key:
                        </p>
                        <div className="create-key-reveal-code">
                          <code style={{ fontSize: "0.8rem" }}>
                            {mgmtKeyCreated}
                          </code>
                          <button
                            className="create-key-reveal-copy"
                            type="button"
                            onClick={() => {
                              navigator.clipboard.writeText(mgmtKeyCreated!);
                              setMgmtKeyCopied(true);
                              setTimeout(() => setMgmtKeyCopied(false), 2000);
                            }}
                          >
                            {mgmtKeyCopied ? "✓" : "⧉"}
                          </button>
                        </div>
                        <p className="create-key-reveal-warn">
                          Please copy it now and write it down somewhere safe.{" "}
                          <strong>You will not be able to see it again.</strong>
                        </p>
                        <p
                          style={{
                            fontSize: "0.8rem",
                            color: "#dc2626",
                            marginTop: 8,
                          }}
                        >
                          This is a management key. It can only be used to
                          manage other API keys and cannot make model requests.
                        </p>
                        <p
                          style={{
                            fontSize: "0.8rem",
                            color: "#555",
                            marginTop: 6,
                          }}
                        >
                          You can use it with our admin API endpoints to manage
                          API keys programmatically.
                        </p>
                      </div>
                    ) : (
                      <>
                        <h2
                          style={{
                            fontSize: "1.1rem",
                            fontWeight: 700,
                            marginBottom: 20,
                          }}
                        >
                          Create a Management Key
                        </h2>
                        <label
                          className="or-field-label"
                          style={{ display: "block", marginBottom: 6 }}
                        >
                          Name
                        </label>
                        <input
                          className="or-input"
                          placeholder='e.g. "Management Key"'
                          style={{ width: "100%", marginBottom: 20 }}
                          value={mgmtKeyName}
                          onChange={(e) => setMgmtKeyName(e.target.value)}
                          autoFocus
                        />
                        {mgmtKeyError ? (
                          <p
                            style={{
                              fontSize: "0.8rem",
                              color: "#dc2626",
                              marginBottom: 12,
                            }}
                          >
                            {mgmtKeyError}
                          </p>
                        ) : null}
                        <div
                          style={{
                            display: "flex",
                            justifyContent: "flex-end",
                          }}
                        >
                          <button
                            className="dashboard-keys-new-btn"
                            type="button"
                            disabled={!mgmtKeyName.trim() || mgmtKeyCreating}
                            onClick={() => void onCreateManagementKey()}
                          >
                            {mgmtKeyCreating ? "…" : "Create"}
                          </button>
                        </div>
                      </>
                    )}
                  </div>
                </div>
              )}
            </section>
          )}

          {/* ── PRIVACY ── */}
          {activeSection === "privacy" && (
            <section
              className="api-key-panel"
              data-dashboard-privacy-panel="true"
              id="privacy"
            >
              <div className="dashboard-page-header">
                <div>
                  <h1 className="dashboard-page-title">
                    {t("dashboard.privacy")}
                  </h1>
                  <p className="dashboard-page-subtitle">
                    {t("section.privacyDesc")}
                  </p>
                </div>
              </div>
              <div className="or-routing-block">
                <div className="or-routing-label-col">
                  <div className="or-routing-icon">⊙</div>
                  <strong>{t("section.privacyDataPolicies")}</strong>
                  <p>{t("section.privacyDataPoliciesDesc")}</p>
                </div>
                <div className="or-routing-content-col">
                  <div className="or-field-label">
                    {t("section.privacyZDR")}
                  </div>
                  <p className="or-field-hint">{t("section.privacyZDRDesc")}</p>
                  {(
                    [
                      {
                        id: "zdrNonFrontier",
                        labelKey: "section.privacyNonFrontier",
                        descKey: "section.privacyNonFrontierDesc",
                      },
                      {
                        id: "zdrAnthropic",
                        labelKey: "section.privacyAnthropic",
                        descKey: "section.privacyAnthropicDesc",
                      },
                      {
                        id: "zdrOpenAI",
                        labelKey: "section.privacyOpenAI",
                        descKey: "section.privacyOpenAIDesc",
                      },
                      {
                        id: "zdrGoogle",
                        labelKey: "section.privacyGoogle",
                        descKey: "section.privacyGoogleDesc",
                      },
                    ] as const
                  ).map((item) => (
                    <div
                      className="or-toggle-row"
                      key={item.id}
                      style={{ marginTop: 12 }}
                    >
                      <div>
                        <span className="or-field-label">
                          {t(item.labelKey)}
                        </span>
                        <p className="or-field-hint">{t(item.descKey)}</p>
                      </div>
                      <button
                        className={`or-toggle${privacyToggles[item.id] ? " is-on" : ""}`}
                        type="button"
                        role="switch"
                        aria-checked={privacyToggles[item.id]}
                        aria-label={t(item.labelKey)}
                        onClick={() => togglePrivacy(item.id)}
                      />
                    </div>
                  ))}
                  {(
                    [
                      {
                        id: "paidTrain",
                        labelKey: "section.privacyPaidTrain",
                        descKey: "section.privacyPaidTrainDesc",
                        mt: 16,
                      },
                      {
                        id: "freeTrain",
                        labelKey: "section.privacyFreeTrain",
                        descKey: "section.privacyFreeTrainDesc",
                        mt: 12,
                      },
                      {
                        id: "freePublish",
                        labelKey: "section.privacyFreePublish",
                        descKey: "section.privacyFreePublishDesc",
                        mt: 12,
                      },
                      {
                        id: "discount",
                        labelKey: "section.privacyDiscount",
                        descKey: "section.privacyDiscountDesc",
                        mt: 12,
                      },
                    ] as const
                  ).map((item) => (
                    <div
                      className="or-toggle-row"
                      key={item.id}
                      style={{ marginTop: item.mt }}
                    >
                      <div>
                        <span className="or-field-label">
                          {t(item.labelKey)}
                        </span>
                        <p className="or-field-hint">{t(item.descKey)}</p>
                      </div>
                      <button
                        className={`or-toggle${privacyToggles[item.id] ? " is-on" : ""}`}
                        type="button"
                        role="switch"
                        aria-checked={privacyToggles[item.id]}
                        aria-label={t(item.labelKey)}
                        onClick={() => togglePrivacy(item.id)}
                      />
                    </div>
                  ))}
                </div>
              </div>
              <div className="or-routing-block" style={{ marginTop: 16 }}>
                <div className="or-routing-label-col">
                  <div className="or-routing-icon">⊟</div>
                  <strong>{t("section.privacyProviders")}</strong>
                  <p>{t("section.privacyProvidersDesc")}</p>
                </div>
                <div className="or-routing-content-col">
                  {[
                    {
                      list: "allowed" as const,
                      labelKey: "section.privacyAllowedProviders",
                      descKey: "section.privacyAllowedProvidersDesc",
                    },
                    {
                      list: "ignored" as const,
                      labelKey: "section.privacyIgnoredProviders",
                      descKey: "section.privacyIgnoredProvidersDesc",
                    },
                  ].map(({ list, labelKey, descKey }, index) => {
                    const selected = privacyProviders[list];
                    return (
                      <div
                        key={list}
                        style={index > 0 ? { marginTop: 16 } : undefined}
                      >
                        <div className="or-field-label">{t(labelKey)}</div>
                        <p className="or-field-hint">{t(descKey)}</p>
                        <div className="or-provider-picker">
                          {selected.map((id) => (
                            <span className="or-provider-chip" key={id}>
                              {gatewayProviders.find((p) => p.id === id)
                                ?.name ?? id}
                              <button
                                type="button"
                                aria-label={`remove ${id}`}
                                onClick={() =>
                                  updateProviderList(
                                    list,
                                    selected.filter((p) => p !== id),
                                  )
                                }
                              >
                                ×
                              </button>
                            </span>
                          ))}
                          <select
                            className="or-select or-provider-picker-add"
                            value=""
                            data-chat-provider-add={list}
                            onChange={(e) => {
                              if (e.target.value)
                                updateProviderList(list, [
                                  ...selected,
                                  e.target.value,
                                ]);
                            }}
                          >
                            <option value="">{t("section.privacyAdd")}</option>
                            {gatewayProviders
                              .filter((p) => !selected.includes(p.id))
                              .map((p) => (
                                <option key={p.id} value={p.id}>
                                  {p.name}
                                </option>
                              ))}
                          </select>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
              <div className="or-routing-block" style={{ marginTop: 16 }}>
                <div className="or-routing-label-col">
                  <div className="or-routing-icon">⛨</div>
                  <strong>{t("section.allowlistTitle")}</strong>
                  <p>{t("section.allowlistDesc")}</p>
                </div>
                <div className="or-routing-content-col">
                  <p className="or-field-hint">{t("section.allowlistHint")}</p>
                  {privacyAllowlist.length > 0 ? (
                    <div className="or-provider-picker">
                      {privacyAllowlist.map((phrase) => (
                        <span className="or-provider-chip" key={phrase}>
                          {phrase}
                          <button
                            type="button"
                            aria-label={`remove ${phrase}`}
                            onClick={() =>
                              persistAllowlist(
                                privacyAllowlist.filter((p) => p !== phrase),
                              )
                            }
                          >
                            ×
                          </button>
                        </span>
                      ))}
                    </div>
                  ) : null}
                  <div style={{ display: "flex", gap: 8, marginTop: 8 }}>
                    <input
                      className="or-input"
                      style={{ flex: 1 }}
                      data-chat-allowlist-input
                      placeholder={t("section.allowlistPlaceholder")}
                      value={allowlistInput}
                      onChange={(e) => setAllowlistInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          addAllowlistPhrase();
                        }
                      }}
                    />
                    <button
                      className="or-add-dest-btn"
                      type="button"
                      onClick={addAllowlistPhrase}
                    >
                      {t("section.allowlistAdd")}
                    </button>
                  </div>
                </div>
              </div>
              <EligibilityPreview />
            </section>
          )}

          {/* ── PREFERENCES ── */}
          {activeSection === "preferences" && (
            <section
              className="api-key-panel"
              data-dashboard-preferences-panel="true"
              id="preferences"
            >
              <div className="dashboard-page-header">
                <div>
                  <h1 className="dashboard-page-title">
                    {t("dashboard.preferences")}
                  </h1>
                </div>
              </div>
              <div className="or-settings-block">
                <div className="or-settings-row">
                  <div>
                    <span className="or-settings-key">
                      {t("section.prefUser")}
                    </span>
                    <p className="or-field-hint">{t("section.prefUserDesc")}</p>
                  </div>
                  <AccountProfileEditor
                    name={session.user.name ?? ""}
                    email={session.user.email}
                  />
                </div>
                <div className="or-settings-row">
                  <div>
                    <span className="or-settings-key">
                      {t("section.prefAccountType")}
                    </span>
                  </div>
                  <span
                    className="or-outline-btn"
                    style={{ cursor: "default" }}
                  >
                    {t("section.prefAccountTypeVal")} ↑
                  </span>
                </div>
                <div className="or-settings-row">
                  <div>
                    <span className="or-settings-key">
                      {t("sub2apiLink.setting")}
                    </span>
                    <p className="or-field-hint">
                      {t("sub2apiLink.settingDesc")}
                    </p>
                  </div>
                  <Sub2ApiAccountLinker email={session.user.email} />
                </div>
                <div className="or-settings-row">
                  <div>
                    <span className="or-settings-key">
                      {t("section.prefDateFormat")}
                    </span>
                    <p className="or-field-hint">
                      {t("section.prefDateFormatDesc")}
                    </p>
                  </div>
                  <select
                    className="or-select"
                    style={{ width: 160 }}
                    value={prefDateFormat}
                    data-pref-date-format
                    onChange={(e) => persistDateFormat(e.target.value)}
                  >
                    <option value="default">
                      {t("section.prefDateDefault")}
                    </option>
                    <option value="iso">{t("section.prefDateISO")}</option>
                    <option value="us">{t("section.prefDateUS")}</option>
                  </select>
                </div>
                <div className="or-settings-row">
                  <div>
                    <span className="or-settings-key">
                      {t("section.prefAnalytics")}
                    </span>
                    <p className="or-field-hint">
                      {t("section.prefAnalyticsDesc")}
                    </p>
                  </div>
                  <button
                    className={`or-toggle${prefToggles.analytics ? " is-on" : ""}`}
                    type="button"
                    role="switch"
                    aria-checked={prefToggles.analytics}
                    aria-label={t("section.prefAnalytics")}
                    onClick={() => togglePref("analytics")}
                  />
                </div>
              </div>
            </section>
          )}

          {activeSection === "notifications" && (
            <section
              className="api-key-panel"
              id="notifications"
              data-dashboard-notifications-panel="true"
            >
              <div className="dashboard-page-header">
                <div>
                  <h1 className="dashboard-page-title">
                    {t("section.prefNotifications")}
                  </h1>
                  <p className="dashboard-page-subtitle">
                    {t("accountParity.notificationsSubtitle")}
                  </p>
                </div>
              </div>{" "}
              <div className="or-settings-block" style={{ marginTop: 24 }}>
                <h3 className="or-subsection-title">
                  {t("accountParity.budgetSpend")}
                </h3>
                <div className="or-settings-row">
                  <div>
                    <span className="or-settings-key">
                      {t("section.prefLowBalance")}
                    </span>
                    <p className="or-field-hint">
                      {t("section.prefLowBalanceDesc")} {session.user.email}
                    </p>
                  </div>
                  <button
                    className={`or-toggle${prefToggles.lowBalance ? " is-on" : ""}`}
                    type="button"
                    role="switch"
                    aria-checked={prefToggles.lowBalance}
                    aria-label={t("section.prefLowBalance")}
                    onClick={() => togglePref("lowBalance")}
                  />
                </div>
                <h3 className="or-subsection-title">
                  {t("accountParity.chat")}
                </h3>
                <div className="or-settings-row" style={{ marginTop: 12 }}>
                  <div>
                    <span className="or-settings-key">
                      {t("section.prefChatNotif")}
                    </span>
                    <p className="or-field-hint">
                      {t("section.prefChatNotifDesc")}
                    </p>
                  </div>
                  <button
                    className={`or-toggle${prefToggles.chatNotif ? " is-on" : ""}`}
                    type="button"
                    role="switch"
                    aria-checked={prefToggles.chatNotif}
                    aria-label={t("section.prefChatNotif")}
                    onClick={() => togglePref("chatNotif")}
                  />
                </div>
              </div>
            </section>
          )}

          {/* ── WORKSPACES LIST ── */}
          {activeSection === "workspaces" && (
            <section
              className="ws-overview-panel"
              data-dashboard-workspaces-panel="true"
              id="workspaces"
            >
              <div className="dashboard-page-header">
                <div>
                  <h1 className="dashboard-page-title">
                    {t("dashboard.workspaces")}
                  </h1>
                  <p className="dashboard-page-subtitle">
                    {t("workspaceList.subtitle")}
                  </p>
                </div>
                <button
                  className="dashboard-keys-new-btn"
                  type="button"
                  onClick={() => {
                    setCreateWsName("");
                    setCreateWsSlug("");
                    setCreateWsDesc("");
                    setShowCreateWorkspaceModal(true);
                  }}
                >
                  {t("workspaceList.new")}
                </button>
              </div>

              <WorkspaceListTable
                workspaces={workspaceRows}
                keys={keys}
                defaultWorkspaceId={defaultWorkspaceId}
                onOpen={(id) => {
                  setActiveWorkspaceId(id);
                  setActiveSection("workspace-activity", id);
                }}
                onKeys={(id) => {
                  setActiveWorkspaceId(id);
                  setActiveSection("api-keys", id);
                }}
                onSettings={(id) => {
                  setActiveWorkspaceId(id);
                  setActiveSection("settings", id);
                }}
              />

              {/* Create Workspace Modal */}
              {showCreateWorkspaceModal && (
                <div
                  className="create-key-modal-overlay"
                  onClick={(e) => {
                    if (e.target === e.currentTarget)
                      setShowCreateWorkspaceModal(false);
                  }}
                >
                  <div className="ws-create-modal">
                    <button
                      className="create-key-modal-close"
                      type="button"
                      onClick={() => setShowCreateWorkspaceModal(false)}
                    >
                      ✕
                    </button>
                    <h2 className="ws-create-modal-title">Create workspace</h2>
                    <p className="ws-create-modal-subtitle">
                      Workspaces let you organize API keys, guardrails, and
                      settings.
                    </p>
                    <div className="ws-create-form">
                      <div className="preset-field-group">
                        <label className="or-field-label">Name</label>
                        <input
                          className="or-input ws-create-input"
                          placeholder="My workspace"
                          value={createWsName}
                          onChange={(e) => {
                            setCreateWsName(e.target.value);
                            setCreateWsSlug(
                              e.target.value
                                .toLowerCase()
                                .replace(/\s+/g, "-")
                                .replace(/[^a-z0-9-]/g, ""),
                            );
                          }}
                          autoFocus
                        />
                      </div>
                      <div className="preset-field-group">
                        <label className="or-field-label">Slug</label>
                        <input
                          className="or-input ws-create-input"
                          placeholder="my-workspace"
                          value={createWsSlug}
                          onChange={(e) =>
                            setCreateWsSlug(
                              e.target.value
                                .toLowerCase()
                                .replace(/[^a-z0-9-]/g, ""),
                            )
                          }
                        />
                        <p className="or-field-hint">
                          Used as the workspace API identifier in Dashboard
                          metadata. Lowercase letters, numbers, and hyphens
                          only.
                        </p>
                      </div>
                      <div className="preset-field-group">
                        <label className="or-field-label">
                          Description{" "}
                          <span style={{ fontWeight: 400, color: "#9ca3af" }}>
                            (optional)
                          </span>
                        </label>
                        <input
                          className="or-input ws-create-input"
                          placeholder="What is this workspace for?"
                          value={createWsDesc}
                          onChange={(e) => setCreateWsDesc(e.target.value)}
                        />
                      </div>
                    </div>
                    <div className="ws-create-footer">
                      <button
                        className="or-outline-btn"
                        type="button"
                        style={{ padding: "10px 20px" }}
                        onClick={() => setShowCreateWorkspaceModal(false)}
                      >
                        Cancel
                      </button>
                      <button
                        className="dashboard-keys-new-btn"
                        style={{ padding: "10px 20px" }}
                        type="button"
                        disabled={!createWsName.trim()}
                        onClick={async () => {
                          const slug =
                            createWsSlug.trim() ||
                            createWsName
                              .trim()
                              .toLowerCase()
                              .replace(/\s+/g, "-");
                          try {
                            const res = await fetch("/api/workspaces", {
                              method: "POST",
                              headers: { "Content-Type": "application/json" },
                              body: JSON.stringify({
                                name: createWsName.trim(),
                                slug,
                                description: createWsDesc.trim() || undefined,
                              }),
                            });
                            const json = await res.json();
                            if (!res.ok) {
                              const msg =
                                typeof json?.error === "string"
                                  ? json.error
                                  : (json?.error?.message ??
                                    "Failed to create workspace");
                              alert(msg);
                              return;
                            }
                            const created = json?.data ?? json;
                            setWorkspaceRows((prev) => [...prev, created]);
                            setActiveWorkspaceId(created.id);
                            setCreateWsName("");
                            setCreateWsSlug("");
                            setCreateWsDesc("");
                            setShowCreateWorkspaceModal(false);
                            setActiveSection("workspace-activity");
                          } catch (e) {
                            alert("Network error creating workspace");
                          }
                        }}
                      >
                        {t("workspaceList.new")}
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </section>
          )}

          {activeSection === "members" && (
            <section
              className="api-key-panel"
              data-dashboard-workspace-members-panel="true"
              id="members"
            >
              <div className="dashboard-page-header">
                <div>
                  <h1 className="dashboard-page-title">
                    {t("workspaces.members.title")}
                  </h1>
                  <p className="dashboard-page-subtitle">
                    {t("workspaces.members.subtitle")}
                  </p>
                </div>
                <span
                  className="pill"
                  data-dashboard-workspace-members-count={
                    activeWorkspaceMemberCount
                  }
                >
                  {activeWorkspaceMemberCount}
                </span>
              </div>

              <div
                className="api-card"
                data-dashboard-workspace-members-invite-form="true"
              >
                <strong>{t("workspaces.members.addAction")}</strong>
                <div className="model-search-wrap" style={{ marginTop: 12 }}>
                  <input
                    className="model-search-input"
                    data-dashboard-workspace-members-invite-email="true"
                    onChange={(event) =>
                      setMemberInviteEmail(event.target.value)
                    }
                    placeholder={
                      locale.startsWith("zh") ? "成员邮箱" : "Member email"
                    }
                    type="email"
                    value={memberInviteEmail}
                  />
                  <select
                    className="or-select"
                    data-dashboard-workspace-members-invite-role="true"
                    onChange={(event) =>
                      setMemberInviteRole(
                        readWorkspaceAssignableRole(event.target.value),
                      )
                    }
                    value={memberInviteRole}
                  >
                    <option value="viewer">
                      {t("workspaces.members.roleViewer")}
                    </option>
                    <option value="member">
                      {t("workspaces.members.roleMember")}
                    </option>
                    <option value="admin">
                      {t("workspaces.members.roleAdmin")}
                    </option>
                  </select>
                  <button
                    className="dashboard-keys-new-btn"
                    data-dashboard-workspace-members-invite-submit="true"
                    disabled={memberActionBusy === "invite"}
                    onClick={() => void onInviteWorkspaceMember()}
                    type="button"
                  >
                    {t("workspaces.members.addAction")}
                  </button>
                </div>
                <p className="or-field-hint">
                  {t("workspaces.members.addHint")}
                </p>
                <p
                  className="or-field-hint"
                  data-dashboard-workspace-members-role-hint="true"
                >
                  {t("workspaces.members.rolesHint")}
                </p>
                {memberActionStatus ? (
                  <p
                    className="or-field-hint"
                    data-dashboard-workspace-members-action-status="true"
                  >
                    {memberActionStatus}
                  </p>
                ) : null}
              </div>

              <div
                className="or-table"
                data-dashboard-workspace-members-table="true"
              >
                <div className="ws-table-head">
                  <span>{locale.startsWith("zh") ? "用户 ID" : "User ID"}</span>
                  <span>{t("workspaces.members.roleAdmin")}</span>
                  <span>
                    {locale.startsWith("zh") ? "创建时间" : "Created"}
                  </span>
                  <span>{locale.startsWith("zh") ? "操作" : "Actions"}</span>
                </div>
                {activeWorkspaceMembers.length === 0 ? (
                  <div
                    className="ws-table-row"
                    data-dashboard-workspace-members-empty="true"
                  >
                    <span>
                      <strong>{t("workspaces.members.emptyTitle")}</strong>
                    </span>
                    <span className="or-muted">
                      {t("workspaces.members.emptyBody")}
                    </span>
                    <span className="or-muted">
                      {activeWorkspace?.id ?? activeWorkspaceId}
                    </span>
                    <span className="or-muted">-</span>
                  </div>
                ) : (
                  activeWorkspaceMembers.map((member) => (
                    <div
                      className="ws-table-row"
                      data-dashboard-workspace-members-row={member.id}
                      data-dashboard-workspace-members-role={member.role}
                      data-dashboard-workspace-members-user={member.user_id}
                      key={member.id}
                    >
                      <span>
                        <strong>{member.user_id}</strong>
                        <small className="or-muted">
                          {member.workspace_id}
                        </small>
                      </span>
                      <span>
                        <select
                          className="or-select"
                          data-dashboard-workspace-members-role-select={
                            member.id
                          }
                          disabled={
                            memberActionBusy === `role:${member.user_id}` ||
                            member.user_id === activeWorkspace?.created_by
                          }
                          onChange={(event) =>
                            void onUpdateWorkspaceMemberRole(
                              member.user_id,
                              readWorkspaceAssignableRole(event.target.value),
                            )
                          }
                          value={member.role}
                        >
                          <option value="viewer">
                            {t("workspaces.members.roleViewer")}
                          </option>
                          <option value="member">
                            {t("workspaces.members.roleMember")}
                          </option>
                          <option value="admin">
                            {t("workspaces.members.roleAdmin")}
                          </option>
                        </select>
                      </span>
                      <span className="or-muted">
                        {new Date(member.created_at).toLocaleString()}
                      </span>
                      <span>
                        <button
                          className="credits-link"
                          data-dashboard-workspace-members-remove={member.id}
                          disabled={
                            memberActionBusy === `remove:${member.user_id}` ||
                            member.user_id === activeWorkspace?.created_by
                          }
                          onClick={() =>
                            void onRemoveWorkspaceMember(member.user_id)
                          }
                          type="button"
                        >
                          {t("workspaces.members.removeAction")}
                        </button>
                      </span>
                    </div>
                  ))
                )}
              </div>

              {activeWorkspaceInvites.length > 0 ? (
                <div
                  className="api-card"
                  data-dashboard-workspace-members-invites="true"
                >
                  <strong>
                    {locale.startsWith("zh") ? "待处理邀请" : "Pending invites"}
                  </strong>
                  <div className="or-table" style={{ marginTop: 12 }}>
                    {activeWorkspaceInvites.map((invite) => (
                      <div
                        className="ws-table-row"
                        data-dashboard-workspace-members-invite-row={invite.id}
                        key={invite.id}
                      >
                        <span>
                          <strong>{invite.email}</strong>
                          <small className="or-muted">
                            {new Date(invite.expires_at).toLocaleString()}
                          </small>
                        </span>
                        <span>
                          {invite.role === "admin"
                            ? t("workspaces.members.roleAdmin")
                            : invite.role === "viewer"
                              ? t("workspaces.members.roleViewer")
                              : t("workspaces.members.roleMember")}
                        </span>
                        <span className="or-muted">
                          {new Date(invite.created_at).toLocaleString()}
                        </span>
                        <span>
                          <button
                            className="credits-link"
                            data-dashboard-workspace-members-invite-cancel={
                              invite.id
                            }
                            disabled={
                              memberActionBusy === `cancel:${invite.id}`
                            }
                            onClick={() =>
                              void onCancelWorkspaceInvite(invite.id)
                            }
                            type="button"
                          >
                            {locale.startsWith("zh") ? "取消" : "Cancel"}
                          </button>
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              ) : null}
            </section>
          )}

          {activeSection === "billing" && (
            <section className="api-key-panel" id="billing-checkout">
              <div className="dashboard-page-header">
                <div>
                  <h1 className="dashboard-page-title">
                    {t("dashboard.billing")}
                  </h1>
                  <p className="dashboard-page-subtitle">
                    {t("billing.topUp")}
                  </p>
                </div>
              </div>

              <div className="api-key-row">
                <div>
                  <strong>{billing.status}</strong>
                  <span>
                    {billing.configured
                      ? "Stripe Checkout is ready for credit purchases."
                      : "Set STRIPE_SECRET_KEY to enable credit checkout."}
                  </span>
                  <span>
                    {t("billing.paidUsageReadiness")}:{" "}
                    {t(
                      `billing.statusReadiness.${billingStatusReadiness.code}`,
                    )}
                  </span>
                  <small>
                    {t(
                      `billing.statusReadiness.${billingStatusReadiness.code}.body`,
                    )}
                  </small>
                  {billingStatusReadiness.blockers.length > 0 ? (
                    <span>
                      {t("billing.statusReadinessBlockers")}:{" "}
                      {billingStatusReadiness.blockers
                        .map((blocker) =>
                          t(`billing.statusReadinessBlocker.${blocker}`),
                        )
                        .join(" · ")}
                    </span>
                  ) : null}
                  <span>{t("dashboard.billingCheckoutRecoveryBody")}</span>
                  <span>
                    {t("billing.thresholdShortfall")}:{" "}
                    {formatUsdFromMicro(
                      creditWallet.topUpRequiredToThresholdMicroUsd,
                    )}
                  </span>
                  <span>
                    {t("billing.autoTopUpReadiness")}:{" "}
                    {creditWallet.autoTopUpConfigured
                      ? t("billing.configured")
                      : t("billing.notConfigured")}
                  </span>
                  <span>
                    {t("billing.autoTopUpRecovery")}:{" "}
                    {t(autoTopUpReadiness.titleKey)}
                  </span>
                  <span>
                    {t("billing.autoTopUpSettingsAttempt")}:{" "}
                    {creditWallet.autoTopUpLastAttempt
                      ? formatAutoTopUpStatus(
                          creditWallet.autoTopUpLastAttempt.currentStatus,
                          t,
                        )
                      : t("billing.autoTopUpNever")}
                  </span>
                  <small>{t(autoTopUpReadiness.bodyKey)}</small>
                </div>
                <div className="top-up-actions">
                  <Link
                    className="button-link secondary"
                    search={{
                      credits: undefined,
                      generation: undefined,
                      payment_method: undefined,
                    }}
                    to="/billing"
                  >
                    {t("billing.history")}
                  </Link>
                  {autoTopUpReadiness.code === "payment_method_missing" ? (
                    <Button
                      className="h-11 text-sm"
                      onClick={onPaymentMethodSetup}
                      type="button"
                    >
                      {t("billing.paymentMethodSetup")}
                    </Button>
                  ) : (
                    <a
                      className="button-link secondary"
                      href={autoTopUpReadiness.actionHref}
                    >
                      {t(autoTopUpReadiness.actionKey)}
                    </a>
                  )}
                  <Button
                    className="h-11 text-sm"
                    onClick={onAttemptAutoTopUp}
                    type="button"
                  >
                    {t("billing.autoTopUpRetry")}
                  </Button>
                  <a
                    className="button-link secondary"
                    href={billing.links.checkout}
                  >
                    {t("billing.checkoutApi")}
                  </a>
                  <a
                    className="button-link secondary"
                    href="/api/billing/status"
                  >
                    {t("billing.statusApi")}
                  </a>
                  <a
                    className="button-link secondary"
                    href={billing.links.receipts}
                  >
                    {t("billing.receiptsApi")}
                  </a>
                  <a
                    className="button-link secondary"
                    href={billing.links.ledger}
                  >
                    Ledger API
                  </a>
                  {CREDIT_TOPUP_PRESETS_USD.map((amount) => (
                    <Button
                      className="h-11 text-sm"
                      disabled={!billing.configured}
                      key={amount}
                      onClick={() => onCheckout(amount)}
                      type="button"
                    >
                      {t(`billing.preset${amount}`)}
                    </Button>
                  ))}
                </div>
              </div>
              {checkoutStatus ? (
                <p className="muted">{checkoutStatus}</p>
              ) : null}

              {hasLowCreditBalance ? (
                <div className="billing-alert">
                  <strong>{t("billing.lowBalance")}</strong>
                  <p>{t("billing.lowBalanceBody")}</p>
                </div>
              ) : null}
            </section>
          )}

          {activeSection === "billing-ops" && (
            <section className="api-key-panel" id="billing-ops">
              <div className="dashboard-page-header">
                <div>
                  <h1 className="dashboard-page-title">
                    {t("dashboard.billingOpsTitle")}
                  </h1>
                  <p className="dashboard-page-subtitle">
                    {t("dashboard.billingOpsBody")}
                  </p>
                </div>
              </div>

              <div className="dashboard-investigation-summary">
                <div>
                  <span>{t("dashboard.billingOpsSnapshot")}</span>
                  <strong>
                    {formatUsdFromMicro(
                      billingInvestigation.summary.wallet.balance_micro_usd,
                    )}
                  </strong>
                  <p>{t("dashboard.billingOpsWallet")}</p>
                </div>
                <div>
                  <span>{t("dashboard.billingOpsEscalation")}</span>
                  <strong>
                    {billingInvestigation.summary.escalation.level}
                  </strong>
                  <p>{billingInvestigation.summary.escalation.reason}</p>
                </div>
                <div>
                  <span>{t("dashboard.billingOpsWarnings")}</span>
                  <strong>
                    {billingInvestigation.summary.support_follow_up_alerts} /{" "}
                    {billingInvestigation.summary.warning_alerts}
                  </strong>
                  <p>{t("dashboard.billingOpsFollowUpWarningsBody")}</p>
                </div>
                <div>
                  <span>{t("dashboard.billingOpsGuardrailBlocks")}</span>
                  <strong>
                    {
                      billingInvestigation.summary.guardrail_rejections_30d
                        .total
                    }
                  </strong>
                  <p>{t("dashboard.billingOpsGuardrailBlocksBody")}</p>
                </div>
                <div>
                  <span>{t("dashboard.billingOpsKeyRisk")}</span>
                  <strong>
                    {billingInvestigation.summary.key_risk.unlimited} /{" "}
                    {billingInvestigation.summary.key_risk.total}
                  </strong>
                  <p>{t("dashboard.billingOpsKeyRiskBody")}</p>
                </div>
                <div>
                  <span>{t("dashboard.billingOpsBudgetBlockedKeys")}</span>
                  <strong>
                    {billingInvestigation.summary.blocked_budget_keys.length}
                  </strong>
                  <p>{t("dashboard.billingOpsBudgetBlockedKeysBody")}</p>
                </div>
                <div>
                  <span>{t("dashboard.billingOpsEvidence")}</span>
                  <strong>
                    {billingInvestigation.summary.recent_ledger_entries} /{" "}
                    {billingInvestigation.summary.recent_receipts}
                  </strong>
                  <p>{t("dashboard.billingOpsEvidenceBody")}</p>
                </div>
                <div>
                  <span>{t("dashboard.billingOpsReceiptEvidence")}</span>
                  <strong>
                    {receiptEvidence.pending_support_action_count} /{" "}
                    {receiptEvidence.total}
                  </strong>
                  <p>{t("dashboard.billingOpsReceiptEvidenceBody")}</p>
                </div>
                <div>
                  <span>{t("billing.autoTopUpOpsStatus")}</span>
                  <strong>
                    {formatAutoTopUpStatus(
                      billingInvestigation.summary.auto_top_up.current_status,
                      t,
                    )}
                  </strong>
                  <p>
                    {[
                      formatAutoTopUpBlocker(
                        billingInvestigation.summary.auto_top_up
                          .last_attempt_reason ??
                          billingInvestigation.summary.auto_top_up
                            .blocker_reason,
                        t,
                      ),
                      billingInvestigation.summary.auto_top_up
                        .last_attempt_error_code
                        ? `${t("billing.autoTopUpOpsErrorCode")}: ${billingInvestigation.summary.auto_top_up.last_attempt_error_code}`
                        : null,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                </div>
                <div>
                  <span>{t("billing.autoTopUpOpsPaymentMethod")}</span>
                  <strong>
                    {billingInvestigation.summary.auto_top_up
                      .payment_method_configured
                      ? t("billing.configured")
                      : t("billing.notConfigured")}
                  </strong>
                  <p>{t("dashboard.billingOpsAutoTopUpPaymentBody")}</p>
                </div>
                <div>
                  <span>{t("billing.autoTopUpOpsSupportAction")}</span>
                  <strong>
                    {t(
                      `dashboard.billingSupportAction.${billingInvestigation.summary.auto_top_up.support_action}`,
                    )}
                  </strong>
                  <p>
                    <a
                      href={
                        billingInvestigation.summary.auto_top_up
                          .support_action_href
                      }
                    >
                      {
                        billingInvestigation.summary.auto_top_up
                          .support_action_href
                      }
                    </a>
                  </p>
                  {renderBillingSupportActionControl(
                    billingInvestigation.summary.auto_top_up.support_action,
                    billingInvestigation.summary.auto_top_up
                      .support_action_href,
                  )}
                </div>
              </div>

              {billingInvestigation.summary.blocked_budget_keys.length > 0 ? (
                <div className="dashboard-alert-breakdown">
                  <div>
                    <span>{t("dashboard.billingOpsBudgetBlockedKeys")}</span>
                    <p>{t("dashboard.billingOpsBudgetBlockedKeysListBody")}</p>
                  </div>
                  <div>
                    {billingInvestigation.summary.blocked_budget_keys
                      .slice(0, 6)
                      .map((key) => (
                        <a href={key.href} key={key.id}>
                          <code>{key.name}</code>
                          <strong>
                            {formatUsageCost(
                              key.monthly_cost_used_micro_usd,
                              formatUsdFromMicro,
                              t,
                            )}{" "}
                            /{" "}
                            {key.monthly_budget_micro_usd
                              ? formatUsdFromMicro(key.monthly_budget_micro_usd)
                              : t("billing.none")}
                          </strong>
                          <span>{key.budget_reset_interval}</span>
                        </a>
                      ))}
                  </div>
                </div>
              ) : (
                <div className="dashboard-alert-breakdown">
                  <div>
                    <span>{t("dashboard.billingOpsBudgetBlockedKeys")}</span>
                    <p>{t("dashboard.billingOpsNoBudgetBlockedKeys")}</p>
                  </div>
                </div>
              )}

              <div className="dashboard-alert-breakdown">
                <div>
                  <span>{t("dashboard.billingOpsReceiptQueues")}</span>
                  <p>{t("dashboard.billingOpsReceiptQueuesBody")}</p>
                  <Button
                    className="h-10 text-sm"
                    onClick={onCopyBillingReceiptQueueSummary}
                    type="button"
                  >
                    {t("dashboard.billingOpsReceiptQueueCopy")}
                  </Button>
                  {billingReceiptQueueCopyStatus ? (
                    <p className="dashboard-copy-status" role="status">
                      {billingReceiptQueueCopyStatus}
                    </p>
                  ) : null}
                </div>
                <div>
                  {receiptPriorityQueueRows.map((queue) => (
                    <article
                      className="dashboard-receipt-priority-card"
                      key={queue.href}
                    >
                      <code>{queue.tag}</code>
                      <strong>{queue.label}</strong>
                      <span>
                        {queue.action} / {queue.evidence}
                      </span>
                      <div className="dashboard-receipt-priority-links">
                        <a href={queue.href}>
                          {t("dashboard.billingOpsReceiptQueueJson")}
                        </a>
                        <a href={queue.csvHref}>
                          {t("dashboard.billingOpsReceiptQueueCsv")}
                        </a>
                        <a href={queue.reportHref}>
                          {t("dashboard.billingOpsReceiptQueueReport")}
                        </a>
                      </div>
                    </article>
                  ))}
                  {receiptEvidenceStatusRows.map(([status, count]) => (
                    <a
                      href={receiptEvidence.links.by_status[status]}
                      key={`receipt-status-${status}`}
                    >
                      <code>
                        {t(`billing.receiptEvidenceStatus.${status}`)}
                      </code>
                      <strong>{count}</strong>
                    </a>
                  ))}
                  {receiptEvidenceActionRows.map(([action, count]) => (
                    <a
                      href={receiptEvidence.links.by_support_action[action]}
                      key={`receipt-action-${action}`}
                    >
                      <code>{t(`billing.receiptSupportAction.${action}`)}</code>
                      <strong>{count}</strong>
                    </a>
                  ))}
                </div>
              </div>

              <div className="dashboard-billing-report-panel">
                <div>
                  <strong>{t("dashboard.billingOpsReportTitle")}</strong>
                  <p>{t("dashboard.billingOpsReportBody")}</p>
                </div>
                <Button
                  className="h-11 text-sm"
                  onClick={onCopyBillingInvestigationReport}
                  type="button"
                >
                  {t("dashboard.billingOpsReportCopy")}
                </Button>
                {billingInvestigationCopyStatus ? (
                  <p className="dashboard-copy-status" role="status">
                    {billingInvestigationCopyStatus}
                  </p>
                ) : null}
                <div className="dashboard-key-remediation-panel">
                  <div>
                    <strong>
                      {t("dashboard.billingOpsKeyRemediationTitle")}
                    </strong>
                    <p>{t("dashboard.billingOpsKeyRemediationBody")}</p>
                  </div>
                  <dl>
                    <div>
                      <dt>{t("dashboard.billingOpsKeyRemediationEndpoint")}</dt>
                      <dd>
                        <code>POST /api/billing/key-risk-remediation</code>
                      </dd>
                    </div>
                    <div>
                      <dt>{t("dashboard.billingOpsPaidUsageQueueCount")}</dt>
                      <dd>
                        {billingKeyRemediationDryRunBody.patch_requests.length}
                      </dd>
                    </div>
                  </dl>
                  <pre className="dashboard-key-remediation-code">
                    {JSON.stringify(billingKeyRemediationDryRunBody, null, 2)}
                  </pre>
                  <div>
                    <Button
                      className="h-10 text-sm"
                      disabled={isPreviewingBillingKeyRemediation}
                      onClick={onPreviewBillingKeyRemediationDryRun}
                      type="button"
                    >
                      {isPreviewingBillingKeyRemediation
                        ? t("dashboard.billingOpsKeyRemediationPreviewLoading")
                        : t("dashboard.billingOpsKeyRemediationPreview")}
                    </Button>
                    <Button
                      className="h-10 text-sm"
                      onClick={onCopyBillingKeyRemediationDryRun}
                      type="button"
                    >
                      {t("dashboard.billingOpsKeyRemediationCopy")}
                    </Button>
                    <Button
                      className="h-10 text-sm"
                      disabled={
                        !billingKeyRemediationPreview ||
                        billingKeyRemediationPatchableCount === 0
                      }
                      onClick={onCopyBillingKeyRemediationApplyCommand}
                      type="button"
                    >
                      {t("dashboard.billingOpsKeyRemediationCopyApply")}
                    </Button>
                    <p>{t("dashboard.billingOpsKeyRemediationApplyNote")}</p>
                    <p>{t("dashboard.billingOpsKeyRemediationApprovalHint")}</p>
                    <p>{t("dashboard.billingOpsKeyRemediationReviewHint")}</p>
                    <p>
                      {t("dashboard.billingOpsKeyRemediationPrefill")} /{" "}
                      {t("dashboard.billingOpsKeyRemediationPrefillAll")}
                    </p>
                  </div>
                  {billingKeyRemediationPreviewStatus ? (
                    <p className="dashboard-copy-status" role="status">
                      {billingKeyRemediationPreviewStatus}
                    </p>
                  ) : null}
                  {billingKeyRemediationPreview ? (
                    <div className="dashboard-key-remediation-preview">
                      <dl>
                        <div>
                          <dt>
                            {t("dashboard.billingOpsKeyRemediationRequested")}
                          </dt>
                          <dd>{billingKeyRemediationPreview.requested}</dd>
                        </div>
                        <div>
                          <dt>
                            {t("dashboard.billingOpsKeyRemediationSkipped")}
                          </dt>
                          <dd>{billingKeyRemediationPreview.skipped}</dd>
                        </div>
                        <div>
                          <dt>
                            {t("dashboard.billingOpsKeyRemediationDryRun")}
                          </dt>
                          <dd>
                            {billingKeyRemediationPreview.dry_run
                              ? "true"
                              : "false"}
                          </dd>
                        </div>
                      </dl>
                      <div className="dashboard-key-remediation-preview-actions">
                        <Button
                          className="h-10 text-sm"
                          disabled={billingKeyRemediationPatchableCount === 0}
                          onClick={onPrefillAllBillingKeyRemediationPatches}
                          type="button"
                        >
                          {t("dashboard.billingOpsKeyRemediationPrefillAll")}
                        </Button>
                      </div>
                      <div className="dashboard-key-remediation-approval-panel">
                        <div>
                          <strong>
                            {t(
                              "dashboard.billingOpsKeyRemediationApprovalTitle",
                            )}
                          </strong>
                          <p>
                            {t(
                              "dashboard.billingOpsKeyRemediationApprovalBody",
                            )}
                          </p>
                        </div>
                        <dl>
                          <div>
                            <dt>
                              {t(
                                "dashboard.billingOpsKeyRemediationApprovalPatchIds",
                              )}
                            </dt>
                            <dd>
                              {billingKeyRemediationApprovedPatchIds.length}
                            </dd>
                          </div>
                          <div>
                            <dt>
                              {t(
                                "dashboard.billingOpsKeyRemediationApprovalStatus",
                              )}
                            </dt>
                            <dd>
                              {billingKeyRemediationApprovalReady
                                ? t(
                                    "dashboard.billingOpsKeyRemediationApprovalReady",
                                  )
                                : t(
                                    "dashboard.billingOpsKeyRemediationApprovalIncomplete",
                                  )}
                            </dd>
                          </div>
                        </dl>
                        <label>
                          <span>
                            {t(
                              "dashboard.billingOpsKeyRemediationApprovalReviewer",
                            )}
                          </span>
                          <input
                            autoComplete="name"
                            onChange={(event) =>
                              setBillingKeyRemediationApprovalReviewer(
                                event.currentTarget.value,
                              )
                            }
                            placeholder={t(
                              "dashboard.billingOpsKeyRemediationApprovalReviewerPlaceholder",
                            )}
                            type="text"
                            value={billingKeyRemediationApprovalReviewer}
                          />
                        </label>
                        <label>
                          <span>
                            {t(
                              "dashboard.billingOpsKeyRemediationApprovalApprovedAt",
                            )}
                          </span>
                          <input
                            onChange={(event) =>
                              setBillingKeyRemediationApprovedAt(
                                event.currentTarget.value,
                              )
                            }
                            placeholder="2026-06-07T00:00:00.000Z"
                            type="text"
                            value={billingKeyRemediationApprovedAt}
                          />
                        </label>
                        <label>
                          <span>
                            {t(
                              "dashboard.billingOpsKeyRemediationApprovalNote",
                            )}
                          </span>
                          <textarea
                            onChange={(event) =>
                              setBillingKeyRemediationApprovalNote(
                                event.currentTarget.value,
                              )
                            }
                            placeholder={t(
                              "dashboard.billingOpsKeyRemediationApprovalNotePlaceholder",
                            )}
                            rows={3}
                            value={billingKeyRemediationApprovalNote}
                          />
                        </label>
                        <pre className="dashboard-key-remediation-code">
                          {JSON.stringify(
                            {
                              operator_approval: {
                                approval_note:
                                  billingKeyRemediationApprovalNote.trim(),
                                approved: true,
                                approved_at:
                                  billingKeyRemediationApprovedAt.trim() ||
                                  "generated_when_copied",
                                approved_patch_ids:
                                  billingKeyRemediationApprovedPatchIds,
                                reviewer:
                                  billingKeyRemediationApprovalReviewer.trim(),
                              },
                            },
                            null,
                            2,
                          )}
                        </pre>
                      </div>
                      <div className="dashboard-key-remediation-evidence-links">
                        <a href={billingKeyRemediationPreview.links.guardrails}>
                          {t("dashboard.billingOpsKeyRemediationGuardrails")}
                        </a>
                        <a href={billingKeyRemediationPreview.links.activity}>
                          {t("dashboard.billingOpsKeyRemediationActivityQueue")}
                        </a>
                        <a
                          href={
                            billingKeyRemediationPreview.links.audit_evidence
                          }
                        >
                          {t("dashboard.billingOpsKeyRemediationAuditEvidence")}
                        </a>
                        <a
                          href={
                            billingKeyRemediationPreview.links.support_report
                          }
                        >
                          {t("dashboard.billingOpsKeyRemediationSupportReport")}
                        </a>
                      </div>
                      <div className="dashboard-key-remediation-automation-panel">
                        <div>
                          <strong>
                            {t(
                              "dashboard.billingOpsKeyRemediationNextInputPanel",
                            )}
                          </strong>
                          <p>
                            {t(
                              "dashboard.billingOpsKeyRemediationNextInputPanelBody",
                            )}
                          </p>
                        </div>
                        <dl>
                          <div>
                            <dt>
                              {t("dashboard.billingOpsKeyRemediationWorkMode")}
                            </dt>
                            <dd>
                              {
                                billingKeyRemediationPreview
                                  .automation_next_input.work_mode
                              }
                            </dd>
                          </div>
                          <div>
                            <dt>
                              {t(
                                "dashboard.billingOpsKeyRemediationMinimumItems",
                              )}
                            </dt>
                            <dd>
                              {
                                billingKeyRemediationPreview
                                  .automation_next_input
                                  .minimum_meaningful_items
                              }
                            </dd>
                          </div>
                          <div>
                            <dt>
                              {t("dashboard.billingOpsKeyRemediationPriority")}
                            </dt>
                            <dd>
                              {
                                billingKeyRemediationPreview
                                  .automation_next_input.priority
                              }
                            </dd>
                          </div>
                        </dl>
                        <div className="dashboard-key-remediation-evidence-links">
                          <a
                            href={
                              billingKeyRemediationPreview.automation_next_input
                                .next_entrypoint_href
                            }
                          >
                            {t(
                              "dashboard.billingOpsKeyRemediationNextEntrypoint",
                            )}
                          </a>
                          {billingKeyRemediationPreview.automation_next_input
                            .links.support_ticket_manifest ? (
                            <a
                              href={
                                billingKeyRemediationPreview
                                  .automation_next_input.links
                                  .support_ticket_manifest
                              }
                            >
                              {t("dashboard.billingOpsKeyAutomationManifest")}
                            </a>
                          ) : null}
                          <Button
                            className="h-10 text-sm"
                            onClick={onCopyBillingKeyRemediationNextInput}
                            type="button"
                          >
                            {t(
                              "dashboard.billingOpsKeyRemediationCopyNextInput",
                            )}
                          </Button>
                        </div>
                        <pre className="dashboard-key-remediation-code">
                          {JSON.stringify(
                            {
                              next_entrypoint_href:
                                billingKeyRemediationPreview
                                  .automation_next_input.next_entrypoint_href,
                              audit_evidence_href:
                                billingKeyRemediationPreview
                                  .automation_next_input.links.audit_evidence,
                              required_work_items:
                                billingKeyRemediationPreview.automation_next_input.required_work_items.slice(
                                  0,
                                  20,
                                ),
                              risks:
                                billingKeyRemediationPreview
                                  .automation_next_input.risks,
                              verification:
                                billingKeyRemediationPreview
                                  .automation_next_input.verification,
                            },
                            null,
                            2,
                          )}
                        </pre>
                      </div>
                      <div className="dashboard-key-remediation-results">
                        {billingKeyRemediationPreview.results.map((result) => (
                          <div key={result.id}>
                            <code>{result.id}</code>
                            <strong>{result.status}</strong>
                            <div>
                              {result.recommended_patch ? (
                                <span>
                                  {[
                                    result.recommended_patch
                                      .monthlyBudgetUsd === undefined
                                      ? null
                                      : `${t("dashboard.billingOpsKeyRemediationBudget")}: $${result.recommended_patch.monthlyBudgetUsd}`,
                                    result.recommended_patch
                                      .requestsPerMinute === undefined
                                      ? null
                                      : `${t("dashboard.billingOpsKeyRemediationRpm")}: ${result.recommended_patch.requestsPerMinute}`,
                                  ]
                                    .filter(Boolean)
                                    .join(" / ")}
                                </span>
                              ) : (
                                <span>
                                  {t(
                                    "dashboard.billingOpsKeyRemediationNoPatch",
                                  )}
                                </span>
                              )}
                              <a
                                href={
                                  result.dashboard_href ??
                                  `#api-key-${result.id}`
                                }
                              >
                                {t(
                                  "dashboard.billingOpsKeyRemediationReviewKey",
                                )}
                              </a>
                              {result.activity_href ? (
                                <a href={result.activity_href}>
                                  {t(
                                    "dashboard.billingOpsKeyRemediationActivity",
                                  )}
                                </a>
                              ) : null}
                              {result.audit_href ? (
                                <a href={result.audit_href}>
                                  {t("dashboard.billingOpsKeyRemediationAudit")}
                                </a>
                              ) : null}
                              {result.recommended_patch ? (
                                <button
                                  onClick={() =>
                                    onPrefillBillingKeyRemediationPatch(result)
                                  }
                                  type="button"
                                >
                                  {t(
                                    "dashboard.billingOpsKeyRemediationPrefill",
                                  )}
                                </button>
                              ) : null}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  ) : null}
                  <div className="dashboard-key-remediation-audit-panel">
                    <div>
                      <strong>
                        {t(
                          "dashboard.billingOpsKeyRemediationAuditHistoryTitle",
                        )}
                      </strong>
                      <p>
                        {t(
                          "dashboard.billingOpsKeyRemediationAuditHistoryBody",
                        )}
                      </p>
                    </div>
                    <div className="dashboard-key-remediation-preview-actions">
                      <Button
                        className="h-10 text-sm"
                        disabled={isLoadingBillingKeyRemediationAuditEvidence}
                        onClick={onLoadBillingKeyRemediationAuditEvidence}
                        type="button"
                      >
                        {isLoadingBillingKeyRemediationAuditEvidence
                          ? t(
                              "dashboard.billingOpsKeyRemediationAuditHistoryLoading",
                            )
                          : t(
                              "dashboard.billingOpsKeyRemediationAuditHistoryLoad",
                            )}
                      </Button>
                      <Button
                        className="h-10 text-sm"
                        disabled={!billingKeyRemediationAuditEvidence}
                        onClick={onCopyBillingKeyRemediationAuditNextInput}
                        type="button"
                      >
                        {t(
                          "dashboard.billingOpsKeyRemediationAuditHistoryCopyNextInput",
                        )}
                      </Button>
                      <a href="/api/billing/key-risk-remediation/audit?limit=10&offset=0">
                        {t("dashboard.billingOpsKeyRemediationAuditHistoryApi")}
                      </a>
                    </div>
                    {billingKeyRemediationAuditEvidence ? (
                      <>
                        <dl>
                          <div>
                            <dt>
                              {t(
                                "dashboard.billingOpsKeyRemediationAuditReturned",
                              )}
                            </dt>
                            <dd>
                              {billingKeyRemediationAuditEvidence.returned}
                            </dd>
                          </div>
                          <div>
                            <dt>
                              {t(
                                "dashboard.billingOpsKeyRemediationAuditTotal",
                              )}
                            </dt>
                            <dd>
                              {
                                billingKeyRemediationAuditEvidence.total_matching_action_events
                              }
                            </dd>
                          </div>
                          <div>
                            <dt>
                              {t(
                                "dashboard.billingOpsKeyRemediationReceiptApproved",
                              )}
                            </dt>
                            <dd>
                              {
                                billingKeyRemediationAuditEvidence
                                  .receipt_summary.approved_receipts
                              }
                            </dd>
                          </div>
                          <div>
                            <dt>
                              {t(
                                "dashboard.billingOpsKeyRemediationReceiptMissing",
                              )}
                            </dt>
                            <dd>
                              {
                                billingKeyRemediationAuditEvidence
                                  .receipt_summary.missing_approval_receipts
                              }
                            </dd>
                          </div>
                          <div>
                            <dt>
                              {t(
                                "dashboard.billingOpsKeyRemediationMinimumItems",
                              )}
                            </dt>
                            <dd>
                              {
                                billingKeyRemediationAuditEvidence
                                  .automation_next_input
                                  .minimum_meaningful_items
                              }
                            </dd>
                          </div>
                        </dl>
                        <div className="dashboard-key-remediation-evidence-links">
                          <a
                            href={billingKeyRemediationAuditEvidence.links.self}
                          >
                            {t(
                              "dashboard.billingOpsKeyRemediationAuditHistoryApi",
                            )}
                          </a>
                          <a
                            href={
                              billingKeyRemediationAuditEvidence.links
                                .remediation_preview
                            }
                          >
                            {t("dashboard.billingOpsKeyRemediationPlan")}
                          </a>
                          <a
                            href={
                              billingKeyRemediationAuditEvidence.links
                                .support_ticket_manifest
                            }
                          >
                            {t("dashboard.billingOpsKeyAutomationManifest")}
                          </a>
                        </div>
                        <div className="dashboard-key-remediation-results">
                          {billingKeyRemediationAuditEvidence.data.length >
                          0 ? (
                            billingKeyRemediationAuditEvidence.data.map(
                              (event) => (
                                <div key={event.id}>
                                  <code>
                                    {event.targetApiKeyId ?? event.id}
                                  </code>
                                  <strong>
                                    {event.approval_receipt.reviewer ??
                                      readAuditMetadataLabel(event.metadata)}
                                  </strong>
                                  <span>
                                    <time dateTime={event.created_at}>
                                      {formatDateTime(event.created_at)}
                                    </time>
                                  </span>
                                  <span>
                                    {t(
                                      "dashboard.billingOpsKeyRemediationReceiptPatchIds",
                                    )}
                                    :{" "}
                                    {event.approval_receipt.approved_patch_ids.join(
                                      ", ",
                                    ) || "n/a"}
                                  </span>
                                  <span>
                                    {t(
                                      "dashboard.billingOpsKeyRemediationReceiptAppliedControls",
                                    )}
                                    :{" "}
                                    {[
                                      event.approval_receipt.applied_controls
                                        .monthly_budget_micro_usd === null
                                        ? null
                                        : `budget=${event.approval_receipt.applied_controls.monthly_budget_micro_usd}`,
                                      event.approval_receipt.applied_controls
                                        .requests_per_minute === null
                                        ? null
                                        : `rpm=${event.approval_receipt.applied_controls.requests_per_minute}`,
                                    ]
                                      .filter(Boolean)
                                      .join(" / ") || "n/a"}
                                  </span>
                                  <div>
                                    <a
                                      href={
                                        event.approval_receipt
                                          .dashboard_key_href
                                      }
                                    >
                                      {t(
                                        "dashboard.billingOpsKeyRemediationReviewKey",
                                      )}
                                    </a>
                                    <a href={event.approval_receipt.audit_href}>
                                      {t(
                                        "dashboard.billingOpsKeyRemediationAudit",
                                      )}
                                    </a>
                                    <a
                                      href={
                                        event.approval_receipt.activity_href
                                      }
                                    >
                                      {t(
                                        "dashboard.billingOpsKeyRemediationActivity",
                                      )}
                                    </a>
                                  </div>
                                </div>
                              ),
                            )
                          ) : (
                            <div>
                              <code>billing.key_risk_remediation.apply</code>
                              <strong>
                                {t(
                                  "dashboard.billingOpsKeyRemediationAuditHistoryEmpty",
                                )}
                              </strong>
                              <span>
                                {t(
                                  "dashboard.billingOpsKeyRemediationAuditHistoryEmptyBody",
                                )}
                              </span>
                            </div>
                          )}
                        </div>
                        <pre className="dashboard-key-remediation-code">
                          {JSON.stringify(
                            {
                              next_entrypoint_href:
                                billingKeyRemediationAuditEvidence
                                  .automation_next_input.next_entrypoint_href,
                              receipt_summary:
                                billingKeyRemediationAuditEvidence.receipt_summary,
                              priority:
                                billingKeyRemediationAuditEvidence
                                  .automation_next_input.priority,
                              required_work_items:
                                billingKeyRemediationAuditEvidence.automation_next_input.required_work_items.slice(
                                  0,
                                  20,
                                ),
                              risks:
                                billingKeyRemediationAuditEvidence
                                  .automation_next_input.risks,
                            },
                            null,
                            2,
                          )}
                        </pre>
                      </>
                    ) : null}
                  </div>
                  {billingKeyRemediationAuditEvidenceStatus ? (
                    <p className="dashboard-copy-status" role="status">
                      {billingKeyRemediationAuditEvidenceStatus}
                    </p>
                  ) : null}
                  {billingKeyRemediationPrefillStatus ? (
                    <p className="dashboard-copy-status" role="status">
                      {billingKeyRemediationPrefillStatus}
                    </p>
                  ) : null}
                  {billingKeyRemediationCopyStatus ? (
                    <p className="dashboard-copy-status" role="status">
                      {billingKeyRemediationCopyStatus}
                    </p>
                  ) : null}
                  {billingKeyRemediationApplyCopyStatus ? (
                    <p className="dashboard-copy-status" role="status">
                      {billingKeyRemediationApplyCopyStatus}
                    </p>
                  ) : null}
                  {billingKeyRemediationNextInputCopyStatus ? (
                    <p className="dashboard-copy-status" role="status">
                      {billingKeyRemediationNextInputCopyStatus}
                    </p>
                  ) : null}
                </div>
              </div>

              {billingInvestigation.alerts.support_follow_up_by_code.length >
              0 ? (
                <div className="dashboard-alert-breakdown">
                  <div>
                    <span>{t("dashboard.billingOpsFollowUpReasons")}</span>
                    <p>{t("dashboard.billingOpsFollowUpReasonsBody")}</p>
                  </div>
                  <div>
                    {billingInvestigation.alerts.support_follow_up_by_code
                      .slice(0, 6)
                      .map((item) => (
                        <a href={item.queue_href} key={item.code}>
                          <code>{item.code}</code>
                          <strong>{item.count}</strong>
                        </a>
                      ))}
                  </div>
                </div>
              ) : (
                <div className="dashboard-alert-breakdown">
                  <div>
                    <span>{t("dashboard.billingOpsFollowUpReasons")}</span>
                    <p>{t("dashboard.billingOpsNoFollowUpReasons")}</p>
                  </div>
                </div>
              )}

              {billingInvestigation.alerts.support_follow_up_by_action.length >
              0 ? (
                <div className="dashboard-alert-breakdown">
                  <div>
                    <span>{t("dashboard.billingOpsSupportActions")}</span>
                    <p>{t("dashboard.billingOpsSupportActionsBody")}</p>
                  </div>
                  <div>
                    {billingInvestigation.alerts.support_follow_up_by_action
                      .slice(0, 6)
                      .map((item) => (
                        <a href={item.queue_href} key={item.support_action}>
                          <code>{item.support_action}</code>
                          <strong>{item.count}</strong>
                        </a>
                      ))}
                  </div>
                </div>
              ) : (
                <div className="dashboard-alert-breakdown">
                  <div>
                    <span>{t("dashboard.billingOpsSupportActions")}</span>
                    <p>{t("dashboard.billingOpsNoSupportActions")}</p>
                  </div>
                </div>
              )}

              <div className="dashboard-paid-usage-support-queues">
                <div>
                  <span>{t("dashboard.billingOpsPaidUsageQueues")}</span>
                  <p>{t("dashboard.billingOpsPaidUsageQueuesBody")}</p>
                </div>
                <section className="dashboard-paid-usage-active-queue">
                  <div>
                    <span>{t("dashboard.billingOpsPaidUsageActiveQueue")}</span>
                    <strong>
                      {activePaidUsageSupportQueue.selected
                        ? activePaidUsageSupportQueue.name
                        : t("dashboard.billingOpsPaidUsageAllQueues")}
                    </strong>
                    <p>
                      {activePaidUsageSupportQueue.selected
                        ? t("dashboard.billingOpsPaidUsageActiveQueueBody")
                        : t("dashboard.billingOpsPaidUsageAllQueuesBody")}
                    </p>
                  </div>
                  <dl>
                    <div>
                      <dt>{t("dashboard.billingOpsPaidUsageQueueAction")}</dt>
                      <dd>
                        {activePaidUsageSupportQueue.support_action ?? "all"}
                      </dd>
                    </div>
                    <div>
                      <dt>{t("dashboard.billingOpsPaidUsageQueueReason")}</dt>
                      <dd>{activePaidUsageSupportQueue.reason ?? "all"}</dd>
                    </div>
                    <div>
                      <dt>{t("dashboard.billingOpsPaidUsageQueueCount")}</dt>
                      <dd>{activePaidUsageSupportQueue.count}</dd>
                    </div>
                  </dl>
                  <div className="dashboard-paid-usage-queue-links">
                    {renderBillingSupportActionControl(
                      activePaidUsageSupportQueue.suggested_next_action,
                      activePaidUsageSupportQueue.action_href,
                    )}
                    <a href={activePaidUsageSupportQueue.queue_href}>
                      {t("dashboard.billingOpsAlertApi")}
                    </a>
                    <a href={activePaidUsageSupportQueue.csv_href}>
                      {t("dashboard.billingOpsAlertQueueCsv")}
                    </a>
                    <a href={activePaidUsageSupportQueue.report_href}>
                      {t("dashboard.billingOpsReceiptQueueReport")}
                    </a>
                  </div>
                </section>
                <div>
                  {paidUsageSupportQueues.map((queue) => (
                    <article key={queue.action}>
                      <div>
                        <code>{queue.reason}</code>
                        <strong>{t(queue.titleKey)}</strong>
                        <p>{t(queue.bodyKey)}</p>
                      </div>
                      <dl>
                        <div>
                          <dt>
                            {t("dashboard.billingOpsPaidUsageQueueAction")}
                          </dt>
                          <dd>{queue.action}</dd>
                        </div>
                        <div>
                          <dt>
                            {t("dashboard.billingOpsPaidUsageQueueCount")}
                          </dt>
                          <dd>{queue.count}</dd>
                        </div>
                      </dl>
                      <div className="dashboard-paid-usage-queue-links">
                        {renderBillingSupportActionControl(
                          queue.action,
                          queue.actionHref,
                        )}
                        <a href={queue.queueHref}>
                          {t("dashboard.billingOpsAlertApi")}
                        </a>
                        <a href={queue.csvHref}>
                          {t("dashboard.billingOpsAlertQueueCsv")}
                        </a>
                        <a href={queue.reportHref}>
                          {t("dashboard.billingOpsReceiptQueueReport")}
                        </a>
                      </div>
                    </article>
                  ))}
                </div>
              </div>

              {billingInvestigation.next_actions.length > 0 ? (
                <div className="dashboard-billing-alert-queue">
                  <div>
                    <span>{t("dashboard.billingOpsNextActions")}</span>
                    <p>{t("dashboard.billingOpsNextActionsBody")}</p>
                  </div>
                  <ul>
                    {billingInvestigation.next_actions.map((action) => (
                      <li key={`${action.code}-${action.alert_href}`}>
                        <div>
                          <strong>{action.action}</strong>
                          <p>{action.message}</p>
                          {action.api_key_name ? (
                            <code>{action.api_key_name}</code>
                          ) : null}
                        </div>
                        <div>
                          {action.support_action && action.support_action_href
                            ? renderBillingSupportActionControl(
                                action.support_action,
                                action.support_action_href,
                              )
                            : null}
                          <a href={action.href}>
                            {t("dashboard.billingOpsAlertOpen")}
                          </a>
                          <a href={action.alert_href}>
                            {t("dashboard.billingOpsAlertApi")}
                          </a>
                          {action.activity_href ? (
                            <a href={action.activity_href}>
                              {t("dashboard.billingOpsAlertActivity")}
                            </a>
                          ) : null}
                        </div>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}

              <div className="dashboard-billing-alert-queue">
                <div>
                  <span>{t("dashboard.billingOpsAlertQueue")}</span>
                  <p>
                    {t("dashboard.billingOpsAlertQueueBody")}{" "}
                    {t("dashboard.billingOpsAlertQueueCount")}:{" "}
                    {billingInvestigation.summary.support_follow_up_alerts} /{" "}
                    {billingInvestigation.summary.warning_alerts}
                  </p>
                  <p className="dashboard-alert-page-info">
                    {t("dashboard.billingOpsAlertQueuePageInfo")}:{" "}
                    {formatBillingAlertPageInfo(billingInvestigation.alerts)}
                  </p>
                  <div className="dashboard-alert-queue-actions">
                    <Button
                      className="h-10 text-sm"
                      onClick={onCopyBillingAlertQueueSummary}
                      type="button"
                    >
                      {t("dashboard.billingOpsAlertQueueCopy")}
                    </Button>
                    <a href={billingInvestigation.alerts.links.csv}>
                      {t("dashboard.billingOpsAlertQueueCsv")}
                    </a>
                    {billingInvestigation.alerts.links.previous ? (
                      <a href={billingInvestigation.alerts.links.previous}>
                        {t("dashboard.billingOpsAlertQueuePrevious")}
                      </a>
                    ) : (
                      <span aria-disabled="true">
                        {t("dashboard.billingOpsAlertQueuePrevious")}
                      </span>
                    )}
                    {billingInvestigation.alerts.links.next ? (
                      <a href={billingInvestigation.alerts.links.next}>
                        {t("dashboard.billingOpsAlertQueueNext")}
                      </a>
                    ) : (
                      <span aria-disabled="true">
                        {t("dashboard.billingOpsAlertQueueNext")}
                      </span>
                    )}
                    {billingAlertQueueCopyStatus ? (
                      <p className="dashboard-copy-status" role="status">
                        {billingAlertQueueCopyStatus}
                      </p>
                    ) : null}
                  </div>
                </div>
                {billingInvestigation.alerts.data.length === 0 ? (
                  <p className="muted">{t("dashboard.billingOpsNoAlerts")}</p>
                ) : (
                  <ul>
                    {billingInvestigation.alerts.data
                      .slice(0, 5)
                      .map((alert) => (
                        <li key={alert.id}>
                          <div>
                            <strong>{alert.message}</strong>
                            <p>
                              {t("dashboard.billingOpsAlertAction")}:{" "}
                              {alert.action}
                            </p>
                            {"api_key_name" in alert && alert.api_key_name ? (
                              <code>{alert.api_key_name}</code>
                            ) : null}
                          </div>
                          <div>
                            <a href={alert.href}>
                              {t("dashboard.billingOpsAlertOpen")}
                            </a>
                            {"alert_href" in alert && alert.alert_href ? (
                              <a href={alert.alert_href}>
                                {t("dashboard.billingOpsAlertApi")}
                              </a>
                            ) : null}
                            {"activity_href" in alert && alert.activity_href ? (
                              <a href={alert.activity_href}>
                                {t("dashboard.billingOpsAlertActivity")}
                              </a>
                            ) : null}
                          </div>
                        </li>
                      ))}
                  </ul>
                )}
              </div>

              <div className="dashboard-guardrail-blocks">
                <div>
                  <span>{t("dashboard.billingOpsBlockedKeys")}</span>
                  {billingInvestigation.summary.guardrail_rejections_30d.by_key
                    .length === 0 ? (
                    <p className="muted">{t("dashboard.billingOpsNoBlocks")}</p>
                  ) : (
                    <ul>
                      {billingInvestigation.summary.guardrail_rejections_30d.by_key.map(
                        (item) => (
                          <li key={item.api_key_id ?? item.api_key_name}>
                            <a href={item.activity_href}>
                              <strong>{item.api_key_name}</strong>
                              <span>{item.count}</span>
                            </a>
                          </li>
                        ),
                      )}
                    </ul>
                  )}
                </div>
                <div>
                  <span>{t("dashboard.billingOpsBlockedWorkspaces")}</span>
                  {billingInvestigation.summary.guardrail_rejections_30d
                    .by_workspace.length === 0 ? (
                    <p className="muted">{t("dashboard.billingOpsNoBlocks")}</p>
                  ) : (
                    <ul>
                      {billingInvestigation.summary.guardrail_rejections_30d.by_workspace.map(
                        (item) => (
                          <li key={item.workspace_id ?? item.workspace_name}>
                            <a href={item.activity_href}>
                              <strong>{item.workspace_name}</strong>
                              <span>{item.count}</span>
                            </a>
                          </li>
                        ),
                      )}
                    </ul>
                  )}
                </div>
              </div>

              <div
                className="dashboard-billing-alert-queue"
                data-contract-marker="dashboard-runtime-guardrail-rejections"
              >
                <div>
                  <span>{t("dashboard.billingOpsRecentGuardrailBlocks")}</span>
                  <p>{t("dashboard.billingOpsRecentGuardrailBlocksBody")}</p>
                  <Button
                    className="h-10 text-sm"
                    disabled={
                      billingInvestigation.summary.guardrail_rejections_30d
                        .recent.length === 0
                    }
                    onClick={onCopyRuntimeGuardrailTicketHandoff}
                    type="button"
                  >
                    {t("dashboard.billingOpsRuntimeGuardrailCopy")}
                  </Button>
                  {billingRuntimeGuardrailCopyStatus ? (
                    <p className="dashboard-copy-status" role="status">
                      {billingRuntimeGuardrailCopyStatus}
                    </p>
                  ) : null}
                </div>
                {billingInvestigation.summary.guardrail_rejections_30d.recent
                  .length === 0 ? (
                  <p className="muted">
                    {t("dashboard.billingOpsNoRecentBlocks")}
                  </p>
                ) : (
                  <ul>
                    {billingInvestigation.summary.guardrail_rejections_30d.recent
                      .slice(0, 5)
                      .map((rejection) => (
                        <li key={rejection.id}>
                          <div>
                            <strong>{rejection.code}</strong>
                            <p>
                              {t("dashboard.billingOpsRecentGuardrailModel")}:{" "}
                              {rejection.model} ·{" "}
                              {t("dashboard.billingOpsRecentGuardrailProvider")}
                              : {rejection.provider} ·{" "}
                              {t("dashboard.billingOpsRecentGuardrailStatus")}:{" "}
                              {rejection.status_code}
                            </p>
                            <code>
                              {rejection.api_key_name} · {rejection.created_at}
                            </code>
                          </div>
                          <div>
                            <a
                              href={buildDashboardGenerationEvidenceHref(
                                rejection.id,
                              )}
                            >
                              {t("dashboard.billingOpsGuardrailGeneration")}
                            </a>
                            <a href={rejection.activity_href}>
                              {t("dashboard.billingOpsAlertActivity")}
                            </a>
                          </div>
                        </li>
                      ))}
                  </ul>
                )}
              </div>

              <div className="dashboard-billing-ops-grid">
                {dashboardBillingOperations(t).map((item) => (
                  <a href={item.href} key={item.href}>
                    <span>{item.label}</span>
                    <strong>{item.title}</strong>
                    <p>{item.body}</p>
                  </a>
                ))}
              </div>
            </section>
          )}

          {activeSection === "credits" && (
            <section
              className="api-key-panel"
              data-dashboard-billing-credits-panel="true"
              id="billing"
            >
              <div className="dashboard-page-header">
                <div>
                  <h1 className="dashboard-page-title">
                    {t("dashboard.credits")}
                  </h1>
                  <p
                    className="or-muted"
                    style={{ fontSize: "0.875rem", marginTop: 2 }}
                  >
                    {t("dashboard.billingCreditsAccount")}: {session.user.email}
                  </p>
                </div>
              </div>

              <Sub2ApiAccountSummary />

              {renderDashboardFirstRequestReceiptFocus({
                match: dashboardFirstRequestReceipt?.billing_match,
                section: "billing",
                title: t("dashboard.firstSuccessEvidenceFocusBilling"),
                children: (
                  <>
                    <small>
                      {dashboardFocusedLedgerMatchKind === "exact"
                        ? t("dashboard.firstSuccessEvidenceBillingExact")
                        : dashboardFocusedLedgerMatchKind === "remote_exact"
                          ? t(
                              "dashboard.firstSuccessEvidenceBillingRemoteExact",
                            )
                          : t("dashboard.firstSuccessEvidenceBillingMissing")}
                    </small>
                    {dashboardFocusedLedgerRemoteExactMatch ? (
                      <a
                        className="credits-link"
                        data-dashboard-first-success-billing-exact-ledger-href="true"
                        href={
                          dashboardFirstRequestReceipt?.billing_ledger_href ??
                          "/api/billing/ledger?type=debit&limit=1&offset=0"
                        }
                      >
                        {t("dashboard.firstSuccessEvidenceBillingExactLedger")}
                      </a>
                    ) : null}
                  </>
                ),
              })}

              {firstRunRuntimeResolutionContract &&
              dashboardFirstRequestReceipt ? (
                <div
                  className="dashboard-first-success-provider-recovery-billing"
                  data-dashboard-first-success-provider-recovery-billing="ready"
                >
                  <div>
                    <span>First-success billing recovery support packet</span>
                    <strong>
                      {firstRunRuntimeResolutionContract.next_action}
                    </strong>
                    <p>
                      {firstRunRuntimeResolutionContract.support_copy.join(" ")}
                    </p>
                  </div>
                  <button
                    className="credits-link"
                    data-dashboard-first-success-provider-recovery-billing-copy="true"
                    onClick={onCopyFirstSuccessBillingRecoverySupportPacket}
                    type="button"
                  >
                    Copy support packet
                  </button>
                  <ul aria-label="First-success billing recovery support packet fields">
                    {firstRunRuntimeResolutionContract.support_packet_contract.required_fields.map(
                      (field) => (
                        <li
                          data-dashboard-first-success-provider-recovery-billing-field={
                            field
                          }
                          key={field}
                        >
                          <code>{field}</code>
                        </li>
                      ),
                    )}
                  </ul>
                  <div className="dashboard-first-success-provider-recovery-billing-actions">
                    {firstRunRuntimeResolutionContract.recovery_matrix.map(
                      (item) => (
                        <a
                          data-dashboard-first-success-provider-recovery-billing-action={
                            item.key
                          }
                          href={item.href}
                          key={item.key}
                        >
                          <span>{item.label}</span>
                          <code>{item.blocker_code}</code>
                        </a>
                      ),
                    )}
                  </div>
                </div>
              ) : null}

              <button
                className="credits-refresh"
                data-slot="credits-refresh"
                aria-label={t("creditsFlow.refresh")}
                onClick={async () => {
                  await router.invalidate();
                  await fetchTransactions(0);
                }}
              >
                ↻
              </button>
              {/* Balance card */}
              <div className="credits-balance-card">
                <div className="credits-balance-inner">
                  <span className="credits-balance-label">
                    {t("creditsFlow.available")}{" "}
                    <span title={t("creditsFlow.balanceHint")}>ⓘ</span>
                  </span>
                  <span className="credits-balance-amount">
                    {formatUsdFromMicro(creditWallet.balanceMicroUsd)}
                  </span>
                  <span className="credits-balance-subtitle">
                    {t("creditsFlow.payg")}
                  </span>
                </div>
              </div>

              <CreditsPaymentActions
                paymentMethodConfigured={billing.paymentMethodConfigured}
                wallet={creditWallet}
                onRefresh={async () => {
                  await router.invalidate();
                  await fetchTransactions(0);
                }}
              />
              <CreditOrders />

              {/* Recent Transactions */}
              <div style={{ marginTop: 28 }}>
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    marginBottom: 12,
                  }}
                >
                  <h3 style={{ fontSize: "1rem", fontWeight: 600, margin: 0 }}>
                    {t("dashboard.billingCreditsRecentTransactions")}{" "}
                    <a className="credits-history-link" href="/billing/history">
                      {t("creditsFlow.history")} ↗
                    </a>
                  </h3>
                  <div
                    style={{ display: "flex", alignItems: "center", gap: 8 }}
                  >
                    <span className="or-muted" style={{ fontSize: "0.8rem" }}>
                      {txTotal}
                    </span>
                    <button
                      className="or-outline-btn"
                      disabled={txOffset <= 0 || txLoading}
                      onClick={() =>
                        fetchTransactions(Math.max(0, txOffset - TX_PAGE_SIZE))
                      }
                      type="button"
                      style={{ padding: "4px 10px", fontSize: "0.8rem" }}
                    >
                      ←
                    </button>
                    <button
                      className="or-outline-btn"
                      disabled={!txHasMore || txLoading}
                      onClick={() => fetchTransactions(txOffset + TX_PAGE_SIZE)}
                      type="button"
                      style={{ padding: "4px 10px", fontSize: "0.8rem" }}
                    >
                      →
                    </button>
                  </div>
                </div>
                <p className="or-field-hint" style={{ marginBottom: 12 }}>
                  {t("dashboard.billingCreditsEnterprisePrompt")}{" "}
                  <a className="credits-link" href="/enterprise">
                    {t("dashboard.billingCreditsContactSales")}
                  </a>
                </p>
                <div className="credits-tx-table">
                  {txRows.length === 0 ? (
                    <div
                      style={{
                        padding: "32px 0",
                        textAlign: "center",
                        color: "#9ca3af",
                        fontSize: "0.875rem",
                      }}
                    >
                      {t("dashboard.billingCreditsNoTransactions")}
                    </div>
                  ) : (
                    txRows.map((entry) => {
                      const isFocusedLedgerEntry =
                        dashboardFocusedLedgerEntry?.id === entry.id;
                      return (
                        <div
                          className={`credits-tx-row${isFocusedLedgerEntry ? " is-evidence-match" : ""}`}
                          data-dashboard-first-success-billing-match={
                            isFocusedLedgerEntry
                              ? dashboardFocusedLedgerMatchKind
                              : undefined
                          }
                          key={entry.id}
                        >
                          <div>
                            <strong style={{ fontSize: "0.875rem" }}>
                              {entry.type}
                            </strong>
                            {entry.description && (
                              <span
                                className="or-muted"
                                style={{ fontSize: "0.8rem", marginLeft: 8 }}
                              >
                                {entry.description}
                              </span>
                            )}
                          </div>
                          <div style={{ textAlign: "right" }}>
                            <span
                              style={{
                                fontWeight: 600,
                                color:
                                  entry.amountMicroUsd >= 0
                                    ? "#22c55e"
                                    : "#ef4444",
                              }}
                            >
                              {entry.amountMicroUsd >= 0 ? "+" : ""}
                              {formatUsdFromMicro(entry.amountMicroUsd)}
                            </span>
                            <span
                              className="or-muted"
                              style={{ fontSize: "0.8rem", marginLeft: 12 }}
                            >
                              {new Date(entry.createdAt).toLocaleDateString()}
                            </span>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            </section>
          )}

          {activeSection === "docs" && (
            <section className="api-key-panel" id="docs">
              <div className="dashboard-page-header">
                <div>
                  <h1 className="dashboard-page-title">Quickstart</h1>
                  <p className="dashboard-page-subtitle">
                    OpenAI-compatible SDK — drop in your gateway URL and key.
                  </p>
                </div>
              </div>

              <pre className="code-sample">
                <code>{`from openai import OpenAI

client = OpenAI(
    api_key="sk-agw_...",
    base_url="http://localhost:3000/v1"
)

response = client.chat.completions.create(
    model="openai/gpt-4.1-mini",
    messages=[{"role": "user", "content": "hello"}],
)

print(response.choices[0].message.content)`}</code>
              </pre>
            </section>
          )}
        </section>
      </main>
    </div>
  );
}

function formatUsdFromMicro(microUsd: number) {
  return new Intl.NumberFormat("en-US", {
    currency: "USD",
    maximumFractionDigits: 6,
    minimumFractionDigits: 2,
    style: "currency",
  }).format(microUsd / 1_000_000);
}

function buildFirstSuccessActivityHref(generationId?: string | null) {
  return generationId
    ? `/activity?generation=${encodeURIComponent(generationId)}&q=${encodeURIComponent(
        generationId,
      )}`
    : "/activity";
}

function buildFirstSuccessBillingHref(generationId?: string | null) {
  return generationId
    ? `/billing?generation=${encodeURIComponent(generationId)}#ledger`
    : "/billing#ledger";
}

function buildDashboardFirstSuccessEvidenceHref(
  section: "api-keys" | "billing" | "usage",
  evidenceKind: string,
  evidenceId?: string | null,
  receiptSource?: "chat" | "playground" | null,
) {
  const cleanEvidenceId =
    typeof evidenceId === "string" && evidenceId !== "generation_pending"
      ? evidenceId.trim()
      : "";
  if (!cleanEvidenceId) {
    return `/dashboard#${section}`;
  }
  const queryKey = evidenceKind === "response" ? "response" : "generation";
  const params = new URLSearchParams({ [queryKey]: cleanEvidenceId });
  if (receiptSource) {
    params.set("receipt_source", receiptSource);
  }
  return `/dashboard?${params.toString()}#${section}`;
}

function readDashboardReceiptSourceParam(value: unknown) {
  const source = readDashboardSearchParam(value);
  return source === "chat" || source === "playground" ? source : null;
}

function readDashboardSearchParam(value: unknown) {
  if (typeof value === "string") {
    const trimmed = value.trim();
    return trimmed.length > 0 ? trimmed : null;
  }
  if (Array.isArray(value)) {
    const first = value.find(
      (item): item is string => typeof item === "string",
    );
    return first?.trim() ? first.trim() : null;
  }
  return null;
}

function formatUsdAmount(amountUsd?: number | null) {
  if (typeof amountUsd !== "number" || !Number.isFinite(amountUsd)) {
    return "$0.00";
  }

  return new Intl.NumberFormat("en-US", {
    currency: "USD",
    maximumFractionDigits: 6,
    minimumFractionDigits: 2,
    style: "currency",
  }).format(amountUsd);
}

function buildDashboardModelDiscoverySummary(input: {
  capability: string;
  maxOutputPrice: string;
  minContext: string;
  provider: string;
  query: string;
}) {
  const normalizedQuery = normalizeDashboardModelDiscoveryText(input.query);
  const maxOutputPrice = parseOptionalPositiveNumber(input.maxOutputPrice);
  const minContext = parseOptionalPositiveNumber(input.minContext);
  const models = gatewayModels
    .filter((model) => {
      if (input.provider !== "all" && model.provider !== input.provider) {
        return false;
      }

      if (
        maxOutputPrice !== null &&
        model.pricing.outputPerMillionUsd > maxOutputPrice
      ) {
        return false;
      }

      if (
        minContext !== null &&
        model.capabilities.contextWindow < minContext
      ) {
        return false;
      }

      if (
        input.capability !== "all" &&
        !modelMatchesDashboardDiscoveryCapability(model, input.capability)
      ) {
        return false;
      }

      if (!normalizedQuery) {
        return true;
      }

      return normalizeDashboardModelDiscoveryText(
        [
          model.id,
          model.name,
          model.provider,
          model.ownedBy,
          model.upstreamModel,
          ...model.categories,
          ...model.supportedParameters,
          ...model.capabilities.input,
          ...model.capabilities.output,
        ].join(" "),
      ).includes(normalizedQuery);
    })
    .sort((left, right) => {
      const outputPriceDelta =
        left.pricing.outputPerMillionUsd - right.pricing.outputPerMillionUsd;

      if (outputPriceDelta !== 0) {
        return outputPriceDelta;
      }

      return right.capabilities.contextWindow - left.capabilities.contextWindow;
    });
  const providerCount = new Set(models.map((model) => model.provider)).size;
  const cheapestOutputModel = models[0] ?? null;
  const largestContextModel =
    models
      .slice()
      .sort(
        (left, right) =>
          right.capabilities.contextWindow - left.capabilities.contextWindow,
      )[0] ?? null;

  return {
    cheapestOutputModel,
    largestContextModel,
    models,
    providerCount,
    totalModels: gatewayModels.length,
  };
}

function modelMatchesDashboardDiscoveryCapability(
  model: GatewayModel,
  capability: string,
) {
  if (capability === "tools") {
    return model.supportedParameters.includes("tools");
  }

  if (capability === "response_format") {
    return model.supportedParameters.includes("response_format");
  }

  if (capability === "reasoning") {
    return model.categories.includes("reasoning");
  }

  return (
    (model.capabilities.input as Array<string>).includes(capability) ||
    (model.capabilities.output as Array<string>).includes(capability) ||
    (model.categories as Array<string>).includes(capability)
  );
}

function normalizeDashboardModelDiscoveryText(input: string) {
  return input
    .toLowerCase()
    .replace(/[^a-z0-9.\/-]+/g, " ")
    .trim();
}

function parseOptionalPositiveNumber(value: string) {
  const trimmed = value.trim();

  if (!trimmed) {
    return null;
  }

  const parsed = Number(trimmed);

  if (!Number.isFinite(parsed) || parsed < 0) {
    return null;
  }

  return parsed;
}

function formatPersonalOnboardingStepLabel(
  stepKey: PersonalOnboardingReadiness["steps"][number]["key"],
) {
  switch (stepKey) {
    case "account_workspace":
      return "Account and workspace";
    case "credits":
      return "Credits available";
    case "api_key":
      return "API key ready";
    case "provider_runtime":
      return "Provider runtime configured";
    case "recommended_model":
      return "Recommended model available";
    default:
      return stepKey;
  }
}

function formatBillingAlertPageInfo(
  alerts: BillingInvestigationSnapshot["alerts"],
) {
  const range =
    alerts.page_info.range_start !== null && alerts.page_info.range_end !== null
      ? `${alerts.page_info.range_start}-${alerts.page_info.range_end}`
      : "0";

  return `${range} / ${alerts.total}, remaining ${alerts.page_info.remaining}, page ${alerts.page_info.current_page}/${alerts.page_info.total_pages}`;
}

function buildBillingAlertQueueSummary(
  investigation: BillingInvestigationSnapshot,
) {
  const alerts = investigation.alerts.data.slice(0, 5);
  const actions = investigation.alerts.support_follow_up_by_action.slice(0, 6);
  const paidUsageQueues = buildBillingPaidUsageSupportQueues(investigation);
  const reasons = investigation.alerts.support_follow_up_by_code.slice(0, 6);

  const lines = [
    "# WheelRouter billing alert queue",
    `generated_at: ${investigation.generated_at}`,
    `account_user_id: ${investigation.account_user_id}`,
    `escalation_level: ${investigation.escalation_level}`,
    `requires_support_follow_up: ${investigation.requires_support_follow_up}`,
    `queue_page: ${formatBillingAlertPageInfo(investigation.alerts)}`,
    `queue_summary: total=${investigation.alerts.summary.total_alerts}, filtered=${investigation.alerts.summary.filtered_alerts}, returned=${investigation.alerts.summary.returned_alerts}, remaining=${investigation.alerts.summary.page_remaining}`,
    `follow_up_alerts: ${investigation.summary.support_follow_up_alerts}`,
    `warning_alerts: ${investigation.summary.warning_alerts}`,
    "",
    "## Follow-up reasons",
    ...(reasons.length
      ? reasons.map(
          (reason) =>
            `- ${reason.code}: ${reason.count} Queue: ${reason.queue_href} CSV: ${reason.csv_href}`,
        )
      : ["- none"]),
    "",
    "## Support actions",
    ...(actions.length
      ? actions.map(
          (action) =>
            `- ${action.support_action}: ${action.count} Queue: ${action.queue_href} CSV: ${action.csv_href}`,
        )
      : ["- none"]),
    "",
    "## Paid usage queues",
    ...paidUsageQueues.map(
      (queue) =>
        `- ${queue.reason}: action=${queue.action} open_alerts=${queue.count} Resolve: ${queue.actionHref} Queue: ${queue.queueHref} CSV: ${queue.csvHref} Report: ${queue.reportHref}`,
    ),
    "",
    "## Alerts",
    ...(alerts.length
      ? alerts.map((alert) =>
          [
            `- [${alert.severity}] ${alert.code}: ${alert.message}`,
            `Action: ${alert.action}`,
            `Support action: ${alert.support_action}`,
            `Support action link: ${alert.support_action_href}`,
            `Resolve: ${alert.resolve_href}`,
            `Link: ${alert.href}`,
            `Alert API: ${alert.alert_href}`,
          ].join(" "),
        )
      : ["- none"]),
    "",
    "## Queue links",
    `self: ${investigation.alerts.links.self}`,
    `csv: ${investigation.alerts.links.csv}`,
    `next: ${investigation.alerts.links.next ?? "none"}`,
    `previous: ${investigation.alerts.links.previous ?? "none"}`,
    `follow_up_queue: ${investigation.alerts.links.follow_up_queue}`,
    `all_follow_up_reasons: ${investigation.alerts.links.all_follow_up_reasons}`,
    `all_support_actions: ${investigation.alerts.links.all_support_actions}`,
  ];

  return lines.join("\n");
}

function buildBillingPaidUsageSupportQueues(
  investigation: BillingInvestigationSnapshot,
) {
  const countsByAction = Object.fromEntries(
    investigation.alerts.support_follow_up_by_action.map((item) => [
      item.support_action,
      item.count,
    ]),
  );

  return buildSharedBillingPaidUsageSupportQueues({ countsByAction }).map(
    (queue) => ({
      ...queue,
      bodyKey: queue.dashboardBodyKey,
      titleKey: queue.dashboardTitleKey,
    }),
  );
}

function buildBillingReceiptQueueSummary(
  investigation: BillingInvestigationSnapshot,
) {
  const receiptEvidence = investigation.summary.receipt_evidence;
  const statusRows = (
    Object.entries(receiptEvidence.by_status) as Array<
      [keyof typeof receiptEvidence.links.by_status, number]
    >
  ).slice(0, 8);
  const actionRows = (
    Object.entries(receiptEvidence.by_support_action) as Array<
      [keyof typeof receiptEvidence.links.by_support_action, number]
    >
  ).slice(0, 8);

  const lines = [
    "# WheelRouter billing receipt queue",
    `generated_at: ${investigation.generated_at}`,
    `account_user_id: ${investigation.account_user_id}`,
    `escalation_level: ${investigation.escalation_level}`,
    `receipt_evidence_total: ${receiptEvidence.total}`,
    `receipt_evidence_pending_support_action_count: ${receiptEvidence.pending_support_action_count}`,
    "",
    "## Priority queues",
    `- receipt_reconciliation_queue: ${investigation.links.receipt_reconciliation_queue}`,
    `- receipt_ledger_review_queue: ${investigation.links.receipt_ledger_review_queue}`,
    `- receipt_linked_queue: ${investigation.links.receipt_linked_queue}`,
    "",
    ...buildBillingReceiptSupportQueueManifestLines(investigation),
    "",
    "## Evidence status queues",
    ...(statusRows.length
      ? statusRows.map(
          ([status, count]) =>
            `- ${status}: ${count} Queue: ${receiptEvidence.links.by_status[status]}`,
        )
      : ["- none"]),
    "",
    "## Support action queues",
    ...(actionRows.length
      ? actionRows.map(
          ([action, count]) =>
            `- ${action}: ${count} Queue: ${receiptEvidence.links.by_support_action[action]}`,
        )
      : ["- none"]),
    "",
    "## Receipt API links",
    `receipts: ${investigation.links.receipts}`,
    `receipts_csv: ${investigation.links.receipts_csv}`,
    `investigation_report: ${investigation.links.markdown_report}`,
  ];

  return lines.join("\n");
}

function buildBillingReceiptSupportQueueManifestLines(
  investigation: BillingInvestigationSnapshot,
) {
  return [
    "## Receipt support queue manifest",
    ...buildBillingReceiptSupportQueueManifest(investigation).map(
      (queue) =>
        `- ${queue.name}: action=${queue.action} evidence=${queue.evidence} ` +
        `json=${queue.href} csv=${queue.csvHref} report=${queue.reportHref}`,
    ),
  ];
}

function buildBillingReceiptSupportQueueManifest(
  investigation: BillingInvestigationSnapshot,
) {
  return [
    {
      action: "reconcile_stripe_receipt",
      csvHref: withCsvFormat(investigation.links.receipt_reconciliation_queue),
      evidence: "pending_stripe_receipt",
      href: investigation.links.receipt_reconciliation_queue,
      name: "receipt_reconciliation_queue",
      reportHref: withReceiptInvestigationFilters(
        investigation.links.markdown_report,
        {
          receiptEvidenceStatus: "pending_stripe_receipt",
          receiptSupportAction: "reconcile_stripe_receipt",
        },
      ),
    },
    {
      action: "review_ledger_receipt",
      csvHref: withCsvFormat(investigation.links.receipt_ledger_review_queue),
      evidence: "ledger_only",
      href: investigation.links.receipt_ledger_review_queue,
      name: "receipt_ledger_review_queue",
      reportHref: withReceiptInvestigationFilters(
        investigation.links.markdown_report,
        {
          receiptEvidenceStatus: "ledger_only",
          receiptSupportAction: "review_ledger_receipt",
        },
      ),
    },
    {
      action: "view_stripe_receipt",
      csvHref: withCsvFormat(investigation.links.receipt_linked_queue),
      evidence: "linked",
      href: investigation.links.receipt_linked_queue,
      name: "receipt_linked_queue",
      reportHref: withReceiptInvestigationFilters(
        investigation.links.markdown_report,
        {
          receiptEvidenceStatus: "linked",
          receiptSupportAction: "view_stripe_receipt",
        },
      ),
    },
  ] as const;
}

function withReceiptInvestigationFilters(
  href: string,
  input: {
    receiptEvidenceStatus: string;
    receiptSupportAction: string;
  },
) {
  const separator = href.includes("?") ? "&" : "?";
  return `${href}${separator}receipt_evidence_status=${input.receiptEvidenceStatus}&receipt_support_action=${input.receiptSupportAction}`;
}

function withCsvFormat(href: string) {
  return href.includes("?") ? `${href}&format=csv` : `${href}?format=csv`;
}

function getReceiptSupportQueueDisplayCopy(
  name: string,
  t: (key: string) => string,
) {
  if (name === "receipt_reconciliation_queue") {
    return {
      label: t("support.billingOpsReceiptReconciliation"),
      tag: t("support.billingOpsReceiptReconciliationLabel"),
    };
  }

  if (name === "receipt_ledger_review_queue") {
    return {
      label: t("support.billingOpsReceiptLedgerReview"),
      tag: t("support.billingOpsReceiptLedgerReviewLabel"),
    };
  }

  return {
    label: t("support.billingOpsReceiptLinked"),
    tag: t("support.billingOpsReceiptLinkedLabel"),
  };
}

function getKeyLifecycleState(key: ApiKeyDashboardRow) {
  const kind = getApiKeyLifecycleKind(key);
  const states = {
    active: { labelKey: "dashboard.keysLifecycleActive", tone: "ready" },
    disabled: {
      labelKey: "dashboard.keysLifecycleDisabled",
      tone: "warning",
    },
    expired: { labelKey: "dashboard.keysLifecycleExpired", tone: "danger" },
  } as const;
  return { kind, ...states[kind] };
}

function matchesKeyLifecycleFilter(
  key: ApiKeyDashboardRow,
  filter: KeyLifecycleFilter,
) {
  if (filter === "all") {
    return true;
  }

  return getKeyLifecycleState(key).kind === filter;
}

function formatKeyBudgetNote(
  key: ApiKeyDashboardRow,
  t: (key: string) => string,
) {
  if (key.budgetUsedMicroUsd === null || key.unknownCostRequests > 0) {
    return key.unknownCostRequests === 0
      ? t("activity.costUnknown")
      : formatKnownCostSubtotal(
          key.budgetKnownUsedMicroUsd,
          key.unknownCostRequests,
          formatUsdFromMicro,
          t,
        );
  }
  if (!key.monthlyBudgetMicroUsd || key.monthlyBudgetMicroUsd <= 0) {
    return "No monthly budget cap. Add a budget to prevent runaway spend.";
  }

  const remaining = key.budgetRemainingMicroUsd ?? key.monthlyBudgetMicroUsd;
  const used = key.budgetUsedMicroUsd;
  const reset = key.budgetResetInterval ?? "monthly";

  if (key.budgetExhausted || remaining <= 0) {
    return `Budget exhausted for this ${reset} window. Increase the budget or wait for reset before traffic resumes.`;
  }

  return `${formatUsdFromMicro(remaining)} remaining of ${formatUsdFromMicro(
    key.monthlyBudgetMicroUsd,
  )}; ${formatUsdFromMicro(used)} used in the current ${reset} window.`;
}

function buildDashboardApiKeyLimitSummary(keys: Array<ApiKeyDashboardRow>) {
  const activeKeys = keys.filter((key) =>
    matchesKeyLifecycleFilter(key, "active"),
  );
  const budgetedKeys = activeKeys.filter(
    (key) => (key.monthlyBudgetMicroUsd ?? 0) > 0,
  );
  const rateLimitedKeys = activeKeys.filter(
    (key) => (key.requestsPerMinute ?? 0) > 0,
  );
  const unlimitedActiveKeys = activeKeys.filter(
    (key) =>
      !(key.monthlyBudgetMicroUsd && key.monthlyBudgetMicroUsd > 0) &&
      !(key.requestsPerMinute && key.requestsPerMinute > 0),
  );
  const exhaustedBudgetKeys = activeKeys.filter((key) => key.budgetExhausted);
  const byokExcludedKeys = activeKeys.filter(
    (key) => key.includeByokUsageInLimits === false,
  );

  return {
    active_keys: activeKeys.length,
    budgeted_keys: budgetedKeys.length,
    byok_excluded_from_limits: byokExcludedKeys.length,
    exhausted_budget_keys: exhaustedBudgetKeys.length,
    object: "dashboard_api_key_limit_summary" as const,
    rate_limited_keys: rateLimitedKeys.length,
    unknown_cost_requests: activeKeys.reduce(
      (total, key) => total + key.unknownCostRequests,
      0,
    ),
    total_budget_remaining_micro_usd: budgetedKeys.some(
      (key) =>
        key.unknownCostRequests > 0 || key.budgetRemainingMicroUsd === null,
    )
      ? null
      : budgetedKeys.reduce(
          (total, key) => total + (key.budgetRemainingMicroUsd ?? 0),
          0,
        ),
    total_budget_used_micro_usd: activeKeys.some(
      (key) => key.unknownCostRequests > 0 || key.budgetUsedMicroUsd === null,
    )
      ? null
      : activeKeys.reduce(
          (total, key) => total + (key.budgetUsedMicroUsd ?? 0),
          0,
        ),
    total_monthly_budget_micro_usd: budgetedKeys.reduce(
      (total, key) => total + (key.monthlyBudgetMicroUsd ?? 0),
      0,
    ),
    unlimited_active_keys: unlimitedActiveKeys.length,
  };
}

function buildDashboardApiKeyLimitSupport(
  summary: NonNullable<ApiKeyReadinessPayload["key_limit_summary"]>,
) {
  const riskCodes = [
    summary.unlimited_active_keys > 0 ? "unlimited_active_keys" : null,
    (summary.unknown_cost_requests ?? 0) > 0 ? "unknown_cost" : null,
    summary.exhausted_budget_keys > 0 ? "budget_exhausted" : null,
    summary.byok_excluded_from_limits > 0 ? "byok_excluded_from_limits" : null,
  ].filter((code): code is string => Boolean(code));
  const supportHref =
    "/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=review_budget&format=operator-brief&work_item_status=ready";

  return {
    evidence_hrefs: ["/dashboard#api-keys", "/api/keys", supportHref],
    next_operator_step:
      riskCodes.length > 0
        ? "Open the API-key risk operator brief, review unlimited or exhausted keys, then apply approved budget/RPM remediation."
        : "No API-key limit risk is visible in readiness; continue with normal key creation and /v1/models smoke.",
    object: "dashboard_api_key_limit_support" as const,
    risk_codes: riskCodes,
    support_ticket_href: supportHref,
  };
}

function buildDashboardApiKeyProductionReadinessGate({
  summary,
  support,
}: {
  summary: ApiKeyLimitSummaryPayload;
  support: ApiKeyLimitSupportPayload;
}) {
  const limitRiskReviewRequired = support.risk_codes.length > 0;
  const closeoutStatus = limitRiskReviewRequired ? "review_required" : "ready";
  const launchBlockerCodes = [
    ...support.risk_codes,
    "models_probe_pending",
    "first_chat_pending",
    "first_chat_debit_pending",
  ];
  const preflightItems = [
    {
      code: "default_workspace_ready",
      evidence_href: "/api/keys",
      next_operator_step:
        "Default workspace is available; continue with Dashboard key creation.",
      object: "dashboard_api_key_production_preflight_item" as const,
      required: true,
      status: "passed" as const,
    },
    {
      code: "limit_controls_review",
      evidence_href: support.support_ticket_href,
      next_operator_step: limitRiskReviewRequired
        ? "Submit the API-key limit readiness review before approving production traffic."
        : "Budget, RPM, and BYOK limit readiness has no visible risk.",
      object: "dashboard_api_key_production_preflight_item" as const,
      required: true,
      status: limitRiskReviewRequired
        ? ("blocked" as const)
        : ("passed" as const),
    },
    {
      code: "create_success_contract",
      evidence_href: "/api/keys",
      next_operator_step:
        "POST /api/keys must return dashboard_api_key_create_success with safe created_key metadata.",
      object: "dashboard_api_key_production_preflight_item" as const,
      required: true,
      status: "passed" as const,
    },
    {
      code: "models_probe_after_create",
      evidence_href: "/v1/models",
      next_operator_step:
        "After creating the key, run GET /v1/models with the one-time plaintext key before production traffic.",
      object: "dashboard_api_key_production_preflight_item" as const,
      required: true,
      status: "pending" as const,
    },
    {
      code: "first_chat_after_create",
      evidence_href: "/v1/chat/completions",
      next_operator_step:
        "After creating the key, run Test first chat with the one-time plaintext key before production traffic.",
      object: "dashboard_api_key_production_preflight_item" as const,
      required: true,
      status: "pending" as const,
    },
    {
      code: "first_chat_debit_after_create",
      evidence_href: "/dashboard#usage",
      next_operator_step:
        "After the first chat succeeds, confirm generation usage cost, credit balance, and debit ledger evidence before production traffic.",
      object: "dashboard_api_key_production_preflight_item" as const,
      required: true,
      status: "pending" as const,
    },
  ];

  return {
    automation_execution_policy: buildApiKeyAutomationExecutionPolicy(),
    audit_hrefs: [
      "/dashboard#api-keys",
      "/api/keys",
      support.support_ticket_href,
      "/v1/models",
      "/v1/chat/completions",
      "/dashboard#usage",
      "/credits",
      "/api/billing/ledger?type=debit&limit=10&offset=0",
    ],
    closeout_status: closeoutStatus as "ready" | "review_required",
    create_key_allowed_now: true,
    evidence_required: [
      "dashboard_api_key_limit_summary",
      "dashboard_api_key_limit_support",
      "dashboard_api_key_production_readiness_gate",
      "dashboard_api_key_create_receipt",
      "dashboard_api_key_models_probe_receipt",
      "dashboard_api_key_first_chat_receipt",
      "dashboard_api_key_first_chat_debit_evidence",
      "dashboard_api_key_production_first_chat_evidence",
      "dashboard_api_key_production_first_chat_debit_evidence",
    ],
    limit_risk_review_required: limitRiskReviewRequired,
    launch_blocker_codes: launchBlockerCodes,
    models_probe_evidence: {
      object: "dashboard_api_key_production_probe_evidence" as const,
      action_log_id: null,
      api_key_id: null,
      checked_at: null,
      evidence_href: null,
      first_chat_completion_satisfied: false,
      first_chat_evidence: {
        endpoint: null,
        evidence_ready: false,
        expected_object: null,
        next_operator_step:
          "Create a Dashboard API key and run Test first chat before production launch.",
        object: "dashboard_api_key_production_first_chat_evidence" as const,
        status: "missing" as const,
        usage_evidence_present: false,
      },
      first_chat_debit_evidence: {
        billing_ledger_href: null,
        credits_balance_after_micro_usd: null,
        credits_href: null,
        evidence_ready: false,
        generation_href: null,
        generation_id: null,
        next_operator_step:
          "Create a Dashboard API key and run Test first chat until generation, usage cost, credit balance, and debit-ledger evidence are recorded.",
        object:
          "dashboard_api_key_production_first_chat_debit_evidence" as const,
        usage_cost_micro_usd: null,
        usage_cost_present: false,
        wallet_balance_header_present: false,
      },
      key_last4: null,
      model_count: null,
      next_operator_step:
        "Create a Dashboard API key, run GET /v1/models and Test first chat with the one-time plaintext key, then record sanitized support-action-log model, response, and debit evidence.",
      source: "none" as const,
      status: "pending" as const,
    },
    models_probe_evidence_request: {
      body_template: {
        action: "record_api_key_authenticated_smoke_result" as const,
        evidence_hrefs: [
          "/dashboard#api-keys",
          "/api/keys",
          "/v1/models",
          "/v1/chat/completions",
          "/dashboard#usage",
          "/credits",
          "/api/billing/ledger?type=debit&limit=10&offset=0",
        ],
        operator_note:
          "Dashboard API key authenticated /v1/models and first-chat debit production evidence submitted without plaintext secret.",
      },
      endpoint: "/api/billing/support-tickets" as const,
      method: "POST" as const,
      next_operator_step:
        "Create a Dashboard API key, run GET /v1/models, then submit the authenticated smoke result.",
      requires_successful_models_probe: true,
      required_objects: [
        "dashboard_api_key_create_authenticated_smoke_result",
        "dashboard_api_key_models_probe_receipt",
        "dashboard_api_key_first_chat_receipt",
        "dashboard_api_key_first_chat_debit_evidence",
      ],
      status: "pending" as const,
    },
    models_probe_operator_packet: {
      acceptance_checks: [
        "POST /api/keys returns dashboard_api_key_create_success with no plaintext key in persisted metadata.",
        "GET /v1/models with Authorization: Bearer <one-time plaintext key> returns object=list.",
        "dashboard_api_key_models_probe_receipt has ok=true, status=200, and model_count > 0.",
        "POST /v1/chat/completions with the same one-time key returns object=chat.completion and usage evidence.",
        "dashboard_api_key_first_chat_debit_evidence includes generation id, usage cost, post-debit credit balance, and debit ledger links.",
        "POST /api/billing/support-tickets records record_api_key_authenticated_smoke_result without plaintext key material.",
        "GET /api/keys clears models_probe_pending, first_chat_pending, and first_chat_debit_pending, then returns production_launch_allowed_now=true when limit controls are clean.",
      ],
      blocker_code: "models_probe_pending" as const,
      evidence_hrefs: [
        "/dashboard#api-keys",
        "/api/keys",
        "/v1/models",
        "/v1/chat/completions",
        "/dashboard#usage",
        "/credits",
        "/api/billing/ledger?type=debit&limit=10&offset=0",
      ],
      next_operator_step:
        "Create a Dashboard API key, run GET /v1/models and Test first chat, then submit the authenticated smoke and debit evidence result.",
      object: "dashboard_api_key_models_probe_operator_packet" as const,
      status: "pending" as const,
      support_submit_request: {
        body_template: {
          action: "record_api_key_authenticated_smoke_result" as const,
          evidence_hrefs: [
            "/dashboard#api-keys",
            "/api/keys",
            "/v1/models",
            "/v1/chat/completions",
            "/dashboard#usage",
            "/credits",
            "/api/billing/ledger?type=debit&limit=10&offset=0",
          ],
          operator_note:
            "Dashboard API key authenticated /v1/models and first-chat debit production evidence submitted without plaintext secret.",
        },
        endpoint: "/api/billing/support-tickets" as const,
        method: "POST" as const,
        required_objects: [
          "dashboard_api_key_create_authenticated_smoke_result",
          "dashboard_api_key_models_probe_receipt",
          "dashboard_api_key_first_chat_receipt",
          "dashboard_api_key_first_chat_debit_evidence",
        ],
      },
      test_request: {
        authorization_header: "Bearer <one-time plaintext key>",
        endpoint: "/v1/models" as const,
        expected_object: "list" as const,
        method: "GET" as const,
        result_object: "dashboard_api_key_models_probe_receipt" as const,
      },
    },
    models_probe_required_after_create: true,
    next_operator_step: limitRiskReviewRequired
      ? "Submit the API-key limit readiness review to Support before approving production traffic expansion."
      : "Create the key, run the /v1/models probe and Test first chat, then archive the readiness evidence with the support handoff.",
    object: "dashboard_api_key_production_readiness_gate" as const,
    preflight_items: preflightItems,
    preflight_summary: {
      blocked_items: preflightItems.filter((item) => item.status === "blocked")
        .length,
      object: "dashboard_api_key_production_preflight_summary" as const,
      passed_items: preflightItems.filter((item) => item.status === "passed")
        .length,
      pending_items: preflightItems.filter((item) => item.status === "pending")
        .length,
      total_items: preflightItems.length,
    },
    production_launch_allowed_now: false,
    readiness_review_request: {
      body_template: {
        action: "record_api_key_limit_readiness_review" as const,
        evidence_hrefs: support.evidence_hrefs,
        key_limit_summary: summary,
        key_limit_support: support,
        operator_note:
          "Dashboard API key production readiness gate submitted for support review.",
      },
      endpoint: "/api/billing/support-tickets" as const,
      method: "POST" as const,
      required_objects: [
        "dashboard_api_key_limit_summary",
        "dashboard_api_key_limit_support",
      ],
    },
    risk_codes: support.risk_codes,
    support_ticket_href: support.support_ticket_href,
    verification_commands: [
      "npm run check:contracts",
      "npm run automation:check",
      "npm run automation:operator-jsonl",
      "npm run automation:operator-dispatch-report",
    ],
  };
}

function deriveUpdatedKeyBudgetState(
  key: ApiKeyDashboardRow,
  monthlyBudgetMicroUsd: number | null,
) {
  const used = key.budgetUsedMicroUsd;
  const remaining =
    (used === null || key.unknownCostRequests > 0) &&
    monthlyBudgetMicroUsd &&
    monthlyBudgetMicroUsd > 0
      ? 0
      : monthlyBudgetMicroUsd && monthlyBudgetMicroUsd > 0
        ? Math.max(0, monthlyBudgetMicroUsd - (used ?? 0))
        : null;

  return {
    budgetExhausted:
      monthlyBudgetMicroUsd !== null &&
      monthlyBudgetMicroUsd > 0 &&
      remaining !== null &&
      remaining <= 0,
    budgetRemainingMicroUsd: remaining,
    budgetUsedMicroUsd: used,
  };
}

function formatDateTime(input: string | null) {
  return input ? new Date(input).toLocaleString() : "unknown";
}

function readAuditMetadataLabel(metadata: Record<string, unknown>) {
  const keyRisk = readMetadataText(metadata.keyRisk) ?? "key_risk=unknown";
  const supportAction =
    readMetadataText(metadata.supportAction) ?? "support_action=unknown";
  const appliedPatchCount =
    readMetadataText(metadata.appliedPatchCount) ?? "patches=unknown";

  return `${keyRisk} / ${supportAction} / ${appliedPatchCount}`;
}

function readMetadataText(input: unknown) {
  if (typeof input === "string" && input.trim()) {
    return input;
  }

  if (typeof input === "number" && Number.isFinite(input)) {
    return input.toString();
  }

  if (typeof input === "boolean") {
    return input ? "true" : "false";
  }

  return null;
}

function normalizeNullableDateTime(input: Date | string | null) {
  if (!input) {
    return null;
  }

  const date = input instanceof Date ? input : new Date(input);
  return Number.isFinite(date.getTime()) ? date.toISOString() : null;
}

function toSerializableJson(input: unknown): SerializableJson {
  if (input === null) {
    return null;
  }

  if (typeof input === "string" || typeof input === "boolean") {
    return input;
  }

  if (typeof input === "number") {
    return Number.isFinite(input) ? input : null;
  }

  if (Array.isArray(input)) {
    return input.map(toSerializableJson);
  }

  if (typeof input === "object") {
    const entries = Object.entries(input).map(
      ([key, value]) => [key, toSerializableJson(value)] as const,
    );
    return Object.fromEntries(entries);
  }

  return null;
}

function formatDateTimeInput(input: string | null) {
  if (!input) {
    return "";
  }

  const date = new Date(input);

  if (!Number.isFinite(date.getTime())) {
    return "";
  }

  const localDate = new Date(
    date.getTime() - date.getTimezoneOffset() * 60_000,
  );
  return localDate.toISOString().slice(0, 16);
}

function readDateTimeInput(input: string) {
  return input ? new Date(input).toISOString() : "";
}

async function readJsonResponse(response: Response) {
  try {
    return (await response.json()) as unknown;
  } catch {
    return null;
  }
}

function isPersonalOnboardingReadinessPayload(
  payload: unknown,
): payload is PersonalOnboardingReadiness {
  if (!isJsonRecord(payload)) {
    return false;
  }

  const firstSuccessSmoke = payload.first_success_smoke;
  const nextBestAction = payload.next_best_action;
  const recommendedModel = payload.recommended_model;

  return (
    payload.object === "personal_user_onboarding_readiness" &&
    (payload.status === "blocked" || payload.status === "ready") &&
    isJsonRecord(payload.api_keys) &&
    isJsonRecord(payload.api_key_acquisition) &&
    Array.isArray(payload.api_key_acquisition.steps) &&
    isJsonRecord(payload.credits) &&
    isJsonRecord(payload.default_workspace) &&
    typeof payload.default_workspace.id === "string" &&
    isJsonRecord(firstSuccessSmoke) &&
    typeof firstSuccessSmoke.playground_href === "string" &&
    isJsonRecord(firstSuccessSmoke.operator_packet) &&
    Array.isArray(firstSuccessSmoke.operator_packet.acceptance_checks) &&
    Array.isArray(firstSuccessSmoke.operator_packet.blocked_until) &&
    Array.isArray(firstSuccessSmoke.operator_packet.evidence_hrefs) &&
    Array.isArray(firstSuccessSmoke.operator_packet.steps) &&
    isJsonRecord(firstSuccessSmoke.post_success_verification) &&
    Array.isArray(firstSuccessSmoke.post_success_verification.required_panels) &&
    isJsonRecord(firstSuccessSmoke.post_success_next_actions) &&
    isJsonRecord(firstSuccessSmoke.post_success_next_actions.actions) &&
    isJsonRecord(firstSuccessSmoke.runtime_resolution_contract) &&
    Array.isArray(firstSuccessSmoke.runtime_resolution_contract.recovery_matrix) &&
    isJsonRecord(firstSuccessSmoke.scope_repair_retry_verification) &&
    isJsonRecord(firstSuccessSmoke.second_model_success_verification) &&
    isJsonRecord(firstSuccessSmoke.chat_success_verification) &&
    isJsonRecord(firstSuccessSmoke.support_handoff_contract) &&
    isJsonRecord(nextBestAction) &&
    typeof nextBestAction.code === "string" &&
    typeof nextBestAction.href === "string" &&
    typeof nextBestAction.label === "string" &&
    isJsonRecord(nextBestAction.ui_action) &&
    isJsonRecord(payload.provider_runtime) &&
    Array.isArray(payload.provider_runtime.configured_providers) &&
    Array.isArray(payload.provider_runtime.missing_providers) &&
    (recommendedModel === null || isJsonRecord(recommendedModel)) &&
    Array.isArray(payload.recommended_models) &&
    isJsonRecord(payload.recommended_model_key_creation) &&
    Array.isArray(payload.recommended_model_key_creation.required_dashboard_selectors) &&
    isJsonRecord(payload.multi_model_readiness) &&
    Array.isArray(payload.multi_model_readiness.next_actions) &&
    isJsonRecord(payload.multi_model_smoke_matrix) &&
    Array.isArray(payload.multi_model_smoke_matrix.requests) &&
    isJsonRecord(payload.multi_model_quickstart) &&
    Array.isArray(payload.multi_model_quickstart.cards) &&
    Array.isArray(payload.steps) &&
    payload.steps.every(
      (step) =>
        isJsonRecord(step) &&
        typeof step.key === "string" &&
        typeof step.ready === "boolean" &&
        typeof step.action_href === "string" &&
        isJsonRecord(step.ui_action),
    ) &&
    isJsonRecord(payload.user) &&
    typeof payload.user.id === "string"
  );
}

function isJsonRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function hasApiKeyError(
  payload: unknown,
): payload is { error?: string | { message?: string } } {
  return (
    typeof payload === "object" &&
    payload !== null &&
    "error" in payload &&
    Boolean((payload as { error?: unknown }).error)
  );
}

function isApiKeyCreatePayload(
  payload: unknown,
): payload is ApiKeyDashboardRow & {
  create_receipt?: unknown;
  plaintextKey?: string;
} {
  return (
    typeof payload === "object" &&
    payload !== null &&
    typeof (payload as { id?: unknown }).id === "string"
  );
}

function readApiKeyCreateReceipt(payload: unknown): ApiKeyCreateReceipt | null {
  if (typeof payload !== "object" || payload === null) {
    return null;
  }

  const receipt = (payload as { create_receipt?: unknown }).create_receipt;

  if (
    typeof receipt === "object" &&
    receipt !== null &&
    (receipt as { object?: unknown }).object ===
      "dashboard_api_key_create_receipt"
  ) {
    return receipt as ApiKeyCreateReceipt;
  }

  return null;
}

function readDashboardScopeRepairRequest(
  search: string,
): DashboardScopeRepairRequest | null {
  const params = new URLSearchParams(search);
  const model = params.get("scope_repair_model")?.trim();
  const source = params.get("scope_repair_source");

  if (!model || source !== "playground_model_scope_failure_recovery") {
    return null;
  }

  return {
    model,
    object: "dashboard_api_key_scope_repair_prefill",
    retry_playground_href: buildPlaygroundModelRetryHref(model),
    source: "playground_model_scope_failure_recovery",
    status: "prefilled",
    target_key_id: null,
    target_key_name: null,
    ui_selector: "[data-dashboard-api-key-scope-repair]",
  };
}

function buildPlaygroundModelRetryHref(model: string) {
  const params = new URLSearchParams({
    model,
    scope_repair_status: "saved",
  });

  return `/playground?${params.toString()}`;
}

function buildSecondModelHandoffHref(href: string) {
  const [path, query = ""] = href.split("?");
  const params = new URLSearchParams(query);
  params.set("handoff", "second_model");

  return `${path}?${params.toString()}`;
}

function readDashboardPlaygroundFirstSuccessSupportHandoff(): DashboardPlaygroundFirstSuccessSupportHandoff | null {
  if (typeof window === "undefined") {
    return null;
  }

  const raw = window.localStorage.getItem(
    "ai-gateway-playground-first-success-support-handoff",
  );
  if (!raw) {
    return null;
  }

  try {
    const payload = JSON.parse(
      raw,
    ) as Partial<DashboardPlaygroundFirstSuccessSupportHandoff>;
    if (
      payload.object !== "playground_first_success_support_handoff" ||
      typeof payload.dashboard_hrefs !== "object" ||
      payload.dashboard_hrefs === null ||
      payload.evidence?.object !== "playground_first_success_evidence" ||
      payload.evidence.status !== "passed" ||
      payload.redaction?.api_key_included !== false ||
      payload.redaction?.prompt_included !== false
    ) {
      return null;
    }

    return payload as DashboardPlaygroundFirstSuccessSupportHandoff;
  } catch {
    return null;
  }
}

function readDashboardChatFirstSuccessEvidence(): DashboardChatFirstSuccessEvidence | null {
  if (typeof window === "undefined") {
    return null;
  }

  const raw = window.localStorage.getItem(
    "ai-gateway-chat-first-success-evidence",
  );
  if (!raw) {
    return null;
  }

  try {
    const payload = JSON.parse(
      raw,
    ) as Partial<DashboardChatFirstSuccessEvidence>;
    if (
      payload.endpoint !== "/v1/chat/completions" ||
      typeof payload.model !== "string" ||
      !payload.model ||
      typeof payload.response_id !== "string" ||
      !payload.response_id ||
      typeof payload.room_id !== "string" ||
      !payload.room_id ||
      payload.copied_from !== "chat"
    ) {
      return null;
    }

    return {
      activity_href: payload.activity_href,
      billing_href: payload.billing_href,
      copied_from: "chat",
      created_at: payload.created_at,
      dashboard_hrefs: {
        api_keys: buildDashboardFirstSuccessEvidenceHref(
          "api-keys",
          "generation",
          payload.response_id,
          "chat",
        ),
        billing: buildDashboardFirstSuccessEvidenceHref(
          "billing",
          "generation",
          payload.response_id,
          "chat",
        ),
        usage: buildDashboardFirstSuccessEvidenceHref(
          "usage",
          "generation",
          payload.response_id,
          "chat",
        ),
      },
      endpoint: "/v1/chat/completions",
      has_usage: Boolean(payload.has_usage),
      model: payload.model,
      object: payload.object ?? "chat.completion",
      playground_href: payload.playground_href,
      response_id: payload.response_id,
      room_id: payload.room_id,
      usage: payload.usage ?? null,
    };
  } catch {
    return null;
  }
}

function parseAllowedModelInput(value?: string | null) {
  if (!value) return [];

  return value
    .split(",")
    .map((modelId) => modelId.trim())
    .filter(Boolean);
}

function appendAllowedModelInput(value: string, modelId: string) {
  const models = parseAllowedModelInput(value);
  if (!models.includes(modelId)) {
    models.push(modelId);
  }

  return models.join(", ");
}

function readApiKeyScopeUpdateReceipt(
  payload: unknown,
): ApiKeyScopeUpdateReceipt | null {
  if (typeof payload !== "object" || payload === null) {
    return null;
  }

  const receipt = (payload as { update_receipt?: unknown }).update_receipt;

  if (
    typeof receipt === "object" &&
    receipt !== null &&
    (receipt as { object?: unknown }).object ===
      "dashboard_api_key_scope_update_receipt"
  ) {
    return receipt as ApiKeyScopeUpdateReceipt;
  }

  return null;
}

function buildCreatedKeyModelsCurl(key: string) {
  return `curl https://your-domain.example/v1/models -H "Authorization: Bearer ${key}"`;
}

function buildCreatedKeyFirstChatCurl(
  request: ApiKeyCreateReceipt["first_chat_request"],
  key: string,
) {
  return request.curl_command.replace("<one-time plaintext key>", key);
}

function buildCreatedKeyFirstChatPython(
  request: ApiKeyCreateReceipt["first_chat_request"],
  key: string,
) {
  return request.python_openai_snippet.replace("<one-time plaintext key>", key);
}

function formatApiKeyCreateAuthenticatedSmokePlan(
  plan: ApiKeyCreateAuthenticatedSmokePlan,
) {
  return `${plan.steps.length} steps - ${plan.next_operator_step}`;
}

function buildApiKeyAuthenticatedSmokeResult(input: {
  createReceipt: ApiKeyCreateReceipt;
  firstChatReceipt: ApiKeyFirstChatReceipt | null;
  probeReceipt: ApiKeyModelsProbeReceipt | null;
}): ApiKeyAuthenticatedSmokeResult {
  const supportHandoffReady = Boolean(
    input.createReceipt.support_handoff.models_probe_failure_request,
  );
  const stepStatusByName = new Map<
    string,
    { status: "blocked" | "failed" | "passed"; statusText: string }
  >([
    ["readiness", { status: "passed", statusText: "GET /api/keys ready" }],
    [
      "create_key",
      {
        status: "passed",
        statusText: "POST /api/keys returned dashboard_api_key_create_success",
      },
    ],
    [
      "models_probe",
      input.probeReceipt
        ? {
            status: input.probeReceipt.ok ? "passed" : "failed",
            statusText: formatApiKeyModelsProbeReceipt(input.probeReceipt),
          }
        : {
            status: "blocked",
            statusText: "Dashboard /v1/models probe has not run yet.",
          },
    ],
    [
      "support_probe_failure_handoff",
      input.probeReceipt?.ok
        ? {
            status: "passed",
            statusText:
              "No failed probe handoff required because /v1/models passed.",
          }
        : supportHandoffReady
          ? {
              status: "passed",
              statusText:
                "Support handoff template is available for failed /v1/models probes.",
            }
          : {
              status: "blocked",
              statusText:
                "Support handoff template is unavailable for failed /v1/models probes.",
            },
    ],
    [
      "first_chat_completion",
      input.firstChatReceipt
        ? {
            status: input.firstChatReceipt.ok ? "passed" : "failed",
            statusText: [
              formatApiKeyFirstChatReceipt(input.firstChatReceipt),
              input.firstChatReceipt.generation_id
                ? `generation=${input.firstChatReceipt.generation_id}`
                : null,
              input.firstChatReceipt.usage_cost_micro_usd !== null
                ? `cost_micro_usd=${input.firstChatReceipt.usage_cost_micro_usd}`
                : null,
              input.firstChatReceipt.credits_balance_after_micro_usd !== null
                ? `credits_balance_after_micro_usd=${input.firstChatReceipt.credits_balance_after_micro_usd}`
                : null,
            ]
              .filter(Boolean)
              .join(" "),
          }
        : {
            status: "blocked",
            statusText:
              "Dashboard /v1/chat/completions first chat request has not run yet.",
          },
    ],
  ]);
  const steps = input.createReceipt.authenticated_smoke.steps.map((step) => {
    const status = stepStatusByName.get(step.name) ?? {
      status: "blocked" as const,
      statusText: "Smoke step status is unavailable.",
    };
    const firstChatEvidence =
      step.name === "first_chat_completion" && input.firstChatReceipt
        ? {
            billing_ledger_href: input.firstChatReceipt.billing_ledger_href,
            credits_balance_after_micro_usd:
              input.firstChatReceipt.credits_balance_after_micro_usd,
            credits_snapshot_href: input.firstChatReceipt.credits_snapshot_href,
            debit_evidence: input.firstChatReceipt.debit_evidence,
            generation_id: input.firstChatReceipt.generation_id,
            receipt_object: input.firstChatReceipt.object,
            usage_cost_micro_usd: input.firstChatReceipt.usage_cost_micro_usd,
            usage_present: input.firstChatReceipt.usage_present,
            usage_snapshot_href: input.firstChatReceipt.usage_snapshot_href,
          }
        : {};
    const modelsProbeEvidence =
      step.name === "models_probe" && input.probeReceipt
        ? {
            model_count: input.probeReceipt.model_count,
            response_object: input.probeReceipt.response_object,
          }
        : {};

    return {
      endpoint: step.endpoint,
      expected_object: step.expected_object,
      method: step.method,
      name: step.name,
      status: status.status,
      status_text: status.statusText,
      ...firstChatEvidence,
      ...modelsProbeEvidence,
    };
  });
  const overallStatus = steps.some((step) => step.status === "blocked")
    ? "blocked"
    : steps.some((step) => step.status === "failed")
      ? "failed"
      : "passed";

  return {
    api_key_id: input.createReceipt.api_key_id,
    checked_at: new Date().toISOString(),
    evidence_hrefs: Array.from(
      new Set([
        "/dashboard#api-keys",
        "/api/keys",
        input.createReceipt.sdk.models_endpoint,
        input.createReceipt.first_chat_request.endpoint,
        "/api/billing/support-tickets?format=support-action-log&support_action=api_key_authenticated_smoke&apply_status=recorded",
      ]),
    ),
    key_last4: input.createReceipt.key_last4,
    object: "dashboard_api_key_create_authenticated_smoke_result",
    source_plan_object: input.createReceipt.authenticated_smoke.object,
    status: overallStatus,
    steps,
    support_handoff: {
      endpoint: "/api/billing/support-tickets",
      method: "POST",
      support_action: "api_key_authenticated_smoke",
    },
  };
}

function buildApiKeyFirstChatReceipt(input: {
  error?: unknown;
  payload?: unknown;
  request: ApiKeyCreateReceipt["first_chat_request"];
  response?: Response;
}): ApiKeyFirstChatReceipt {
  const responseObject = readJsonObjectString(input.payload, "object");
  const generationId =
    readJsonObjectString(input.payload, "id") ??
    input.response?.headers.get("x-generation-id") ??
    null;
  const usageCostMicroUsd = readJsonUsageCostMicroUsd(input.payload);
  const creditsBalanceAfterMicroUsd = readOptionalIntegerHeader(
    input.response,
    "x-credits-balance-micro-usd",
  );
  const status = input.response?.status ?? 0;
  const statusText =
    input.response?.statusText ||
    (input.error instanceof Error ? input.error.message : "Network error");

  return {
    billing_ledger_href: "/api/billing/ledger?type=debit&limit=10&offset=0",
    checked_at: new Date().toISOString(),
    credits_balance_after_micro_usd: creditsBalanceAfterMicroUsd,
    credits_snapshot_href: "/credits",
    debit_evidence: {
      cost_micro_usd: usageCostMicroUsd,
      credits_balance_after_micro_usd: creditsBalanceAfterMicroUsd,
      generation_id: generationId,
      object: "dashboard_api_key_first_chat_debit_evidence",
      usage_cost_present: usageCostMicroUsd !== null,
      wallet_balance_header_present: creditsBalanceAfterMicroUsd !== null,
    },
    endpoint: input.request.endpoint,
    expected_object: input.request.expected_object,
    generation_id: generationId,
    model: input.request.model,
    object: "dashboard_api_key_first_chat_receipt",
    ok:
      Boolean(input.response?.ok) &&
      responseObject === input.request.expected_object,
    response_object: responseObject,
    status,
    status_text: statusText,
    usage_cost_micro_usd: usageCostMicroUsd,
    usage_present: hasJsonObjectKey(input.payload, "usage"),
    usage_snapshot_href: generationId
      ? buildDashboardGenerationEvidenceHref(generationId)
      : "/activity",
  };
}

function readJsonUsageCostMicroUsd(payload: unknown) {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    return null;
  }

  const usage = (payload as { usage?: unknown }).usage;
  if (!usage || typeof usage !== "object" || Array.isArray(usage)) {
    return null;
  }

  const value = (usage as { cost_micro_usd?: unknown }).cost_micro_usd;
  if (typeof value === "number" && Number.isFinite(value)) {
    return Math.max(0, Math.round(value));
  }

  return null;
}

function readOptionalIntegerHeader(
  response: Response | undefined,
  name: string,
) {
  const value = response?.headers.get(name);
  if (!value) return null;
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return null;
  return Math.round(parsed);
}

function buildApiKeyModelsProbeReceipt(input: {
  apiKeyId: string;
  endpoint: string;
  error?: unknown;
  keyLast4: string;
  payload?: unknown;
  response?: Response;
}): ApiKeyModelsProbeReceipt {
  const modelCount = countOpenAiModelListItems(input.payload);
  const responseObject = readJsonObjectString(input.payload, "object");
  const status = input.response?.status ?? 0;
  const statusText =
    input.response?.statusText ||
    (input.error instanceof Error ? input.error.message : "Network error");

  return {
    checked_at: new Date().toISOString(),
    endpoint: input.endpoint,
    model_count: modelCount,
    object: "dashboard_api_key_models_probe_receipt",
    ok: Boolean(
      input.response?.ok &&
        responseObject === "list" &&
        modelCount !== null &&
        modelCount > 0,
    ),
    response_object: responseObject,
    status,
    status_text: statusText,
    support_handoff: {
      api_key_id: input.apiKeyId,
      key_last4: input.keyLast4,
      receipt_href: "/dashboard#api-keys",
    },
  };
}

function countOpenAiModelListItems(payload: unknown) {
  if (typeof payload !== "object" || payload === null) {
    return null;
  }

  const data = (payload as { data?: unknown }).data;

  return Array.isArray(data) ? data.length : null;
}

function formatApiKeyModelsProbeReceipt(receipt: ApiKeyModelsProbeReceipt) {
  const modelSummary =
    typeof receipt.model_count === "number"
      ? `${receipt.model_count} models`
      : "model count unavailable";

  return `${receipt.status} ${receipt.status_text} - ${modelSummary} - ${receipt.endpoint}`;
}

function formatApiKeyFirstChatReceipt(receipt: ApiKeyFirstChatReceipt) {
  const responseObject = receipt.response_object ?? "object unavailable";
  const usageStatus = receipt.usage_present ? "usage present" : "usage missing";

  return `${receipt.status} ${receipt.status_text} - ${responseObject} - ${usageStatus} - ${receipt.endpoint}`;
}

function readJsonObjectString(payload: unknown, key: string) {
  if (typeof payload !== "object" || payload === null) {
    return null;
  }

  const value = (payload as Record<string, unknown>)[key];
  return typeof value === "string" ? value : null;
}

function hasJsonObjectKey(payload: unknown, key: string) {
  return typeof payload === "object" && payload !== null && key in payload;
}

function isApiKeyReadinessPayload(
  payload: unknown,
): payload is ApiKeyReadinessPayload {
  if (typeof payload !== "object" || payload === null) {
    return false;
  }

  const defaultWorkspace = (payload as { default_workspace?: unknown })
    .default_workspace;

  return (
    (payload as { object?: unknown }).object ===
      "dashboard_api_keys_readiness" &&
    typeof defaultWorkspace === "object" &&
    defaultWorkspace !== null &&
    typeof (defaultWorkspace as { id?: unknown }).id === "string" &&
    Boolean((defaultWorkspace as { id: string }).id.trim())
  );
}

function readApiKeyCreateError(payload: unknown, fallback: string) {
  if (typeof payload !== "object" || payload === null) {
    return fallback;
  }

  const error = (payload as { error?: unknown }).error;
  if (typeof error === "string" && error.trim()) {
    return error;
  }
  if (
    typeof error === "object" &&
    error !== null &&
    typeof (error as { message?: unknown }).message === "string" &&
    (error as { message: string }).message.trim()
  ) {
    return (error as { message: string }).message;
  }

  const message = (payload as { message?: unknown }).message;
  if (typeof message === "string" && message.trim()) {
    return message;
  }

  return fallback;
}

function readApiKeyCreateSupportDiagnostic(
  payload: unknown,
): ApiKeyCreateSupportDiagnostic | undefined {
  if (typeof payload !== "object" || payload === null) {
    return undefined;
  }

  const diagnostic = (payload as { support_diagnostic?: unknown })
    .support_diagnostic;

  if (
    typeof diagnostic === "object" &&
    diagnostic !== null &&
    (diagnostic as { object?: unknown }).object ===
      "api_key_operation_failure_diagnostic"
  ) {
    return diagnostic as ApiKeyCreateSupportDiagnostic;
  }

  return undefined;
}

function readApiKeyCreateFailureRetryGuidance(payload: unknown) {
  if (typeof payload !== "object" || payload === null) {
    return null;
  }

  const receipt = payload as ApiKeyCreateFailureSupportReceipt;
  const guidance = receipt.retry_guidance;

  if (
    guidance?.object ===
      "billing_support_api_key_create_failure_retry_guidance" &&
    typeof guidance.user_message === "string" &&
    guidance.user_message.trim()
  ) {
    return guidance.user_message;
  }

  return null;
}

function buildApiKeyCreateFailureDiagnostic(input: {
  allowedModels: string;
  budgetResetInterval: string;
  canManageKeys: boolean;
  error: string;
  expiresAt: string;
  includeByokUsageInLimits: boolean;
  keyName: string;
  monthlyBudgetUsd: string;
  requestsPerMinute: string;
  tokensPerMinute: string;
  serverDiagnostic?: ApiKeyCreateSupportDiagnostic;
  workspaceId: string | null;
  workspaces: Array<WorkspaceDashboardRow>;
  t: (key: string) => string;
}): ApiKeyCreateFailureDiagnostic {
  const retryRequestBody = {
    allowedModels: input.allowedModels,
    budgetResetInterval: input.budgetResetInterval,
    canManageKeys: input.canManageKeys,
    expiresAt: readDateTimeInput(input.expiresAt),
    includeByokUsageInLimits: input.includeByokUsageInLimits,
    monthlyBudgetUsd: input.monthlyBudgetUsd,
    name: input.keyName,
    requestsPerMinute: input.requestsPerMinute,
    tokensPerMinute: input.tokensPerMinute,
    workspaceId: input.workspaceId,
  };

  return {
    created_at: new Date().toISOString(),
    endpoint: "/api/keys",
    error: input.error,
    method: "POST",
    next_actions: [
      "Confirm the user is still signed in before retrying the create-key request.",
      "Open GET /api/keys to verify session, default workspace, key counts, and create readiness.",
      "Check whether the selected workspace exists and is owned by the current user.",
      "Inspect the /api/keys response body, server logs, and database connectivity.",
      "Attach this diagnostic JSON to the api_keys support queue if retry still fails.",
    ],
    object: "dashboard.api_key_create_failure_diagnostic",
    requested_controls: {
      allowed_models_configured: Boolean(input.allowedModels.trim()),
      budget_reset_interval: input.budgetResetInterval,
      can_manage_keys: input.canManageKeys,
      expires_at_configured: Boolean(input.expiresAt.trim()),
      include_byok_usage_in_limits: input.includeByokUsageInLimits,
      key_name_present: Boolean(input.keyName.trim()),
      monthly_budget_configured: Boolean(input.monthlyBudgetUsd.trim()),
      requests_per_minute_configured: Boolean(input.requestsPerMinute.trim()),
      workspace_configured: Boolean(input.workspaceId),
    },
    retry_request: {
      body: retryRequestBody,
      endpoint: "/api/keys",
      method: "POST",
    },
    server_diagnostic: input.serverDiagnostic,
    support_owner: "api_keys",
    support_ticket_request: {
      body: {
        action: "record_api_key_create_failure",
        diagnostic: "dashboard.api_key_create_failure_diagnostic",
        evidence_hrefs: ["/dashboard#api-keys", "/api/keys"],
      },
      endpoint: "/api/billing/support-tickets",
      method: "POST",
    },
    workspace_id: input.workspaceId,
    workspace_label: formatWorkspaceLabel(
      input.workspaceId,
      input.workspaces,
      input.t,
    ),
  };
}

function formatWorkspaceOption(workspace: WorkspaceDashboardRow) {
  return `${workspace.name} (${workspace.slug})`;
}

function formatWorkspaceLabel(
  id: string | null | undefined,
  workspaces: Array<WorkspaceDashboardRow>,
  t: (key: string) => string,
) {
  if (!id) {
    return t("dashboard.unassignedWorkspace");
  }

  const workspace = workspaces.find((candidate) => candidate.id === id);

  return workspace ? formatWorkspaceOption(workspace) : id;
}

function getKeySupportQueueDisplayCopy(
  reason: BillingKeySupportQueueRow["reason"],
  t: (key: string) => string,
) {
  const copyByReason = {
    budget_exhausted: {
      body: t("dashboard.keySupportQueueBudgetBody"),
      label: t("dashboard.keySupportQueueBudget"),
    },
    missing_monthly_budget: {
      body: t("dashboard.keySupportQueueMissingBudgetBody"),
      label: t("dashboard.keySupportQueueMissingBudget"),
    },
    rate_limit_exhausted: {
      body: t("dashboard.keySupportQueueRateBody"),
      label: t("dashboard.keySupportQueueRate"),
    },
  } satisfies Record<
    BillingKeySupportQueueRow["reason"],
    { body: string; label: string }
  >;

  return copyByReason[reason];
}

function formatRoutingOutcome(simulation: RouterSimulation) {
  const available = simulation.route_count ?? simulation.routes?.length ?? 0;
  const filtered = simulation.filtered_routes?.length ?? 0;

  if (!simulation.selected) {
    return filtered > 0
      ? `${filtered} route${filtered === 1 ? "" : "s"} blocked by policy`
      : "No available route matched the request";
  }

  if (filtered > 0) {
    return `${available} available, ${filtered} filtered by policy`;
  }

  return `${available} available, no policy conflicts`;
}

function formatRouteHealth(
  route: NonNullable<RouterSimulation["routes"]>[number],
) {
  const signals = route.routing_signals;
  const parts = [
    signals?.latency_ms === null || signals?.latency_ms === undefined
      ? route.latency_ms === null
        ? null
        : `${route.latency_ms} ms latency`
      : `${signals.latency_ms} ms latency`,
    signals?.throughput_tokens_per_second === null ||
    signals?.throughput_tokens_per_second === undefined
      ? route.throughput_tokens_per_second === null
        ? null
        : `${route.throughput_tokens_per_second} tps`
      : `${signals.throughput_tokens_per_second} tps`,
    signals?.uptime_last_30m === null || signals?.uptime_last_30m === undefined
      ? route.uptime_last_30m === null
        ? null
        : `${route.uptime_last_30m}% uptime`
      : `${signals.uptime_last_30m}% uptime`,
  ].filter(Boolean);

  return parts.length > 0 ? parts.join(" · ") : "health warming up";
}

function formatRoutingPrice(value: number | null | undefined) {
  if (value === null || value === undefined) {
    return "n/a";
  }

  return `$${value.toFixed(value >= 1 ? 2 : 4)}/M`;
}

function formatRoutingSignalSource(
  signal: RouterSimulationSignalSnapshot | undefined,
) {
  if (!signal || signal.source === "none") {
    return "No telemetry yet";
  }

  return "Live telemetry";
}

function formatRoutingPricingSummary(
  pricing: RouterSimulationPricingSnapshot | undefined,
) {
  if (!pricing || !pricing.pricing_available) {
    return "Pricing unavailable";
  }

  const cap = pricing.max_price_exceeded ? " · max_price blocked" : "";

  return (
    `${formatRoutingPrice(pricing.input_per_million_usd)} input` +
    ` · ${formatRoutingPrice(pricing.output_per_million_usd)} output${cap}`
  );
}

function formatRoutingPriceExceeded(
  pricing: RouterSimulationPricingSnapshot | undefined,
) {
  if (!pricing?.max_price_exceeded) {
    return null;
  }

  if (pricing.exceeded.length === 0) {
    return "Blocked by max_price policy";
  }

  return pricing.exceeded
    .map(
      (entry) =>
        `${entry.dimension} ${formatRoutingPrice(entry.actual)} > ${formatRoutingPrice(entry.max)}`,
    )
    .join(" · ");
}

function formatRoutingSignalSummary(
  signal: RouterSimulationSignalSnapshot | undefined,
) {
  const parts = [
    formatRoutingSignalSource(signal),
    signal?.latency_ms === null || signal?.latency_ms === undefined
      ? null
      : `${signal.latency_ms} ms`,
    signal?.throughput_tokens_per_second === null ||
    signal?.throughput_tokens_per_second === undefined
      ? null
      : `${signal.throughput_tokens_per_second} tps`,
    signal?.uptime_last_30m === null || signal?.uptime_last_30m === undefined
      ? null
      : `${signal.uptime_last_30m}% uptime`,
  ].filter(Boolean);

  return parts.join(" · ");
}

function buildRoutingDiagnosticReport(simulation: RouterSimulation) {
  if (simulation.support_diagnostic?.markdown) {
    return simulation.support_diagnostic.markdown;
  }

  const selectedRoute = simulation.routes?.find((route) => route.selected);
  const lines = [
    "# WheelRouter routing diagnosis",
    `model: ${simulation.model ?? "unknown"}`,
    `selected: ${
      simulation.selected
        ? `${simulation.selected.provider}:${simulation.selected.upstreamModel}`
        : "none"
    }`,
    `outcome: ${formatRoutingOutcome(simulation)}`,
    `strategy: ${simulation.strategy ?? "unknown"}`,
    `summary: ${simulation.summary ?? "n/a"}`,
    `selected_pricing: ${formatRoutingPricingSummary(selectedRoute?.pricing)}`,
    `selected_signals: ${formatRoutingSignalSummary(
      selectedRoute?.routing_signals,
    )}`,
    "",
    "## Candidate routes",
    ...(simulation.routes?.length
      ? simulation.routes.map(
          (route) =>
            `- ${route.index + 1}. ${route.provider}:${route.upstream_model}` +
            `${route.selected ? " [selected]" : ""} - ${formatRouteHealth(route)}` +
            ` - pricing: ${formatRoutingPricingSummary(route.pricing)}` +
            ` - signals: ${formatRoutingSignalSummary(route.routing_signals)}` +
            (formatRoutingPriceExceeded(route.pricing)
              ? ` - cap: ${formatRoutingPriceExceeded(route.pricing)}`
              : ""),
        )
      : ["- none"]),
    "",
    "## Filtered routes",
    ...(simulation.filtered_routes?.length
      ? simulation.filtered_routes.map(
          (route) =>
            `- ${route.provider}:${route.upstream_model} - ` +
            route.reasons.map(formatRouteFilterReason).join("; ") +
            ` - pricing: ${formatRoutingPricingSummary(route.pricing)}` +
            ` - signals: ${formatRoutingSignalSummary(route.routing_signals)}` +
            (formatRoutingPriceExceeded(route.pricing)
              ? ` - cap: ${formatRoutingPriceExceeded(route.pricing)}`
              : ""),
        )
      : ["- none"]),
  ];

  if (simulation.routing_policy) {
    // Include raw policy JSON last so support engineers can diff the exact
    // constraints without losing the human-readable summary above.
    lines.push(
      "",
      "## Routing policy",
      JSON.stringify(simulation.routing_policy, null, 2),
    );
  }

  return lines.join("\n");
}

function buildBillingInvestigationReport(
  investigation: BillingInvestigationSnapshot,
) {
  const alerts = investigation.alerts.data.slice(0, 5);
  const blockedBudgetKeys = investigation.summary.blocked_budget_keys.slice(
    0,
    5,
  );
  const keyRemediationDryRunBody =
    buildBillingKeyRemediationDryRunBody(investigation);
  const keyRemediationApplyBody = buildBillingKeyRemediationApplyBody(
    keyRemediationDryRunBody,
  );
  const nextActions = investigation.next_actions.slice(0, 5);
  const ledgerRows = investigation.recent_ledger.data.slice(0, 5);
  const paidUsageQueues = buildBillingPaidUsageSupportQueues(investigation);
  const recentGuardrailRejections =
    investigation.summary.guardrail_rejections_30d.recent.slice(0, 5);
  const receiptRows = investigation.recent_receipts.data.slice(0, 5);

  const lines = [
    "# WheelRouter billing investigation",
    `generated_at: ${investigation.generated_at}`,
    `auth_type: ${investigation.auth_type}`,
    `account_user_id: ${investigation.account_user_id}`,
    `actor_api_key_id: ${investigation.actor_api_key_id ?? "dashboard-session"}`,
    `alert_severity_filter: ${investigation.alert_severity_filter}`,
    `escalation_filter: ${investigation.escalation_filter}`,
    `matches_escalation_filter: ${investigation.matches_escalation_filter}`,
    `requires_support_follow_up: ${investigation.requires_support_follow_up}`,
    `support_follow_up_alerts: ${investigation.summary.support_follow_up_alerts}`,
    `support_follow_up_by_code: ${JSON.stringify(
      investigation.alerts.support_follow_up_by_code,
    )}`,
    `paid_usage_support_queues: ${JSON.stringify(
      paidUsageQueues.map((queue) => ({
        action: queue.action,
        action_href: queue.actionHref,
        count: queue.count,
        reason: queue.reason,
        queue_href: queue.queueHref,
        report_href: queue.reportHref,
        resolve_href: queue.actionHref,
      })),
    )}`,
    "",
    "## Wallet",
    `balance: ${formatUsdFromMicro(investigation.summary.wallet.balance_micro_usd)}`,
    `runway_days: ${investigation.summary.wallet.runway_days ?? "unknown"}`,
    `low_balance: ${investigation.summary.wallet.is_low_balance}`,
    `auto_top_up_enabled: ${investigation.summary.wallet.auto_top_up_enabled}`,
    `auto_top_up_status: ${investigation.summary.auto_top_up.current_status}`,
    `auto_top_up_blocker: ${investigation.summary.auto_top_up.blocker_reason ?? "none"}`,
    `auto_top_up_last_attempt_at: ${investigation.summary.auto_top_up.last_attempt_at ?? "none"}`,
    `auto_top_up_last_attempt_reason: ${investigation.summary.auto_top_up.last_attempt_reason ?? "none"}`,
    `auto_top_up_last_attempt_stripe_status: ${investigation.summary.auto_top_up.last_attempt_stripe_status ?? "none"}`,
    `auto_top_up_last_attempt_error_code: ${investigation.summary.auto_top_up.last_attempt_error_code ?? "none"}`,
    `auto_top_up_requires_support_follow_up: ${investigation.summary.auto_top_up.requires_support_follow_up}`,
    `auto_top_up_support_action: ${investigation.summary.auto_top_up.support_action}`,
    `auto_top_up_support_action_href: ${investigation.summary.auto_top_up.support_action_href}`,
    `receipt_evidence_total: ${investigation.summary.receipt_evidence.total}`,
    `receipt_evidence_pending_support_action_count: ${investigation.summary.receipt_evidence.pending_support_action_count}`,
    `receipt_evidence_by_status: ${JSON.stringify(investigation.summary.receipt_evidence.by_status)}`,
    `receipt_evidence_by_support_action: ${JSON.stringify(investigation.summary.receipt_evidence.by_support_action)}`,
    `receipt_evidence_links_by_status: ${JSON.stringify(investigation.summary.receipt_evidence.links.by_status)}`,
    `receipt_evidence_links_by_support_action: ${JSON.stringify(investigation.summary.receipt_evidence.links.by_support_action)}`,
    "",
    ...buildBillingReceiptSupportQueueManifestLines(investigation),
    "",
    "## Paid usage queues",
    ...paidUsageQueues.map(
      (queue) =>
        `- ${queue.reason}: action=${queue.action} open_alerts=${queue.count} resolve=${queue.actionHref} queue=${queue.queueHref} csv=${queue.csvHref} report=${queue.reportHref}`,
    ),
    "",
    `payment_method_configured: ${investigation.summary.auto_top_up.payment_method_configured}`,
    `escalation_level: ${investigation.summary.escalation.level}`,
    `escalation_reason: ${investigation.summary.escalation.reason}`,
    `escalation_href: ${investigation.summary.escalation.href}`,
    "",
    "## 30 day usage",
    `requests: ${investigation.summary.usage_30d.requests}`,
    `cost: ${investigation.summary.usage_30d.cost_micro_usd === null ? "unknown" : formatUsdFromMicro(investigation.summary.usage_30d.cost_micro_usd)}`,
    `daily_burn: ${investigation.summary.usage_30d.daily_burn_micro_usd === null ? "unknown" : formatUsdFromMicro(investigation.summary.usage_30d.daily_burn_micro_usd)}`,
    "",
    "## Key risk",
    `total_keys: ${investigation.summary.key_risk.total}`,
    `unlimited_active_keys: ${investigation.summary.key_risk.unlimited}`,
    `exhausted_budget_keys: ${investigation.summary.key_risk.exhausted_budget}`,
    `exhausted_rate_limit_keys: ${investigation.summary.key_risk.exhausted_rate_limit}`,
    `blocked_budget_key_count: ${blockedBudgetKeys.length}`,
    ...blockedBudgetKeys.map(
      (key) =>
        `- budget_blocked_key=${key.name} id=${key.id} used_micro_usd=${key.monthly_cost_used_micro_usd} budget_micro_usd=${key.monthly_budget_micro_usd ?? "none"} reset=${key.budget_reset_interval} href=${key.href}`,
    ),
    "",
    "## Key support queues",
    ...investigation.summary.key_support_queues.map(
      (queue) =>
        `- ${queue.reason}: action=${queue.action} open_alerts=${queue.count} resolve=${queue.resolve_href} keys=${queue.key_risk_href} alerts=${queue.queue_href} plan=${buildBillingKeyRiskRemediationPreviewHref({ queue })} next_input=${buildBillingKeyRiskRemediationPreviewHref({ queue, target: "automation_next_input" })} audit_evidence=${buildBillingKeyRiskRemediationAuditHref({ queue })} automation_manifest=${buildBillingKeyRiskSupportTicketHref({ format: "next-input", queue })} runbook=${buildBillingKeyRiskSupportTicketHref({ format: "runbook", queue })} ticket=${buildBillingKeyRiskSupportTicketHref({ format: "ticket", queue })} csv=${queue.csv_href} report=${queue.report_href} recent_events=${buildBillingKeyRecentEventsInline(queue)}`,
    ),
    "",
    "## Key remediation dry run",
    `queue: ${investigation.summary.key_risk_queue.queue_href}`,
    `management_patch_href: ${investigation.summary.key_risk_queue.remediation_plan.management_patch_href}`,
    `dashboard_patch_href: ${investigation.summary.key_risk_queue.remediation_plan.dashboard_patch_href}`,
    `automation_next_input_href: ${buildBillingKeyRiskRemediationPreviewHref({ queue: investigation.summary.key_risk_queue, target: "automation_next_input" })}`,
    `audit_evidence_href: ${buildBillingKeyRiskRemediationAuditHref({ queue: investigation.summary.key_risk_queue })}`,
    `automation_manifest_href: ${buildBillingKeyRiskSupportTicketHref({ format: "next-input", queue: investigation.summary.key_risk_queue })}`,
    `automation_runbook_href: ${buildBillingKeyRiskSupportTicketHref({ format: "runbook", queue: investigation.summary.key_risk_queue })}`,
    `ticket_draft_href: ${buildBillingKeyRiskSupportTicketHref({ format: "ticket", queue: investigation.summary.key_risk_queue })}`,
    `recent_events: ${buildBillingKeyRecentEventsInline(investigation.summary.key_risk_queue)}`,
    `dry_run_body: ${JSON.stringify(keyRemediationDryRunBody)}`,
    `dry_run_curl: ${JSON.stringify(buildBillingKeyRemediationDryRunCurl(keyRemediationDryRunBody))}`,
    `reviewed_apply_body: ${JSON.stringify(keyRemediationApplyBody)}`,
    `reviewed_apply_curl: ${JSON.stringify(buildBillingKeyRemediationDryRunCurl(keyRemediationApplyBody))}`,
    `patch_requests: ${JSON.stringify(investigation.summary.key_risk_queue.remediation_plan.patch_requests)}`,
    `resolution_notes: ${JSON.stringify(investigation.summary.key_risk_queue.remediation_plan.resolution_notes)}`,
    "",
    "## Guardrail blocks",
    `total_30d: ${investigation.summary.guardrail_rejections_30d.total}`,
    `by_code: ${JSON.stringify(investigation.summary.guardrail_rejections_30d.by_code)}`,
    `by_model: ${JSON.stringify(investigation.summary.guardrail_rejections_30d.by_model)}`,
    `by_provider: ${JSON.stringify(investigation.summary.guardrail_rejections_30d.by_provider)}`,
    `top_keys: ${JSON.stringify(investigation.summary.guardrail_rejections_30d.by_key)}`,
    `top_workspaces: ${JSON.stringify(investigation.summary.guardrail_rejections_30d.by_workspace)}`,
    "### Recent runtime guardrail rejections",
    ...(recentGuardrailRejections.length
      ? recentGuardrailRejections.map(
          (rejection) =>
            `- ${rejection.created_at} ${rejection.code} model=${rejection.model} provider=${rejection.provider} key=${rejection.api_key_name} status=${rejection.status_code} generation=${rejection.generation_href} activity=${rejection.activity_href}`,
        )
      : ["- none"]),
    "",
    ...buildRuntimeGuardrailTicketHandoffLines(investigation),
    "",
    "## Alerts",
    ...(alerts.length
      ? alerts.map((alert) =>
          [
            `- [${alert.severity}] ${alert.code}: ${alert.message}`,
            `Action: ${alert.action}`,
            `Resolve: ${alert.resolve_href}`,
            `Link: ${alert.href}`,
            `Alert API: ${alert.alert_href}`,
            "activity_href" in alert && alert.activity_href
              ? `Activity: ${alert.activity_href}`
              : null,
          ]
            .filter(Boolean)
            .join(" "),
        )
      : ["- none"]),
    "",
    "## Next actions",
    ...(nextActions.length
      ? nextActions.map((action) =>
          [
            `- [${action.severity}] ${action.code}: ${action.action}`,
            `Link: ${action.href}`,
            `Alert API: ${action.alert_href}`,
            action.activity_href ? `Activity: ${action.activity_href}` : null,
          ]
            .filter(Boolean)
            .join(" "),
        )
      : ["- none"]),
    "",
    "## Recent ledger",
    ...(ledgerRows.length
      ? ledgerRows.map(
          (entry) =>
            `- ${entry.created_at} ${entry.type} ${formatUsdFromMicro(entry.amount_micro_usd)} ` +
            `balance=${formatUsdFromMicro(entry.balance_after_micro_usd)} id=${entry.id} ` +
            `ledger_status=${entry.receipt_evidence_status} ledger_action=${entry.receipt_support_action} ` +
            `ledger_action_href=${entry.receipt_support_action_href} ledger_report=${entry.receipt_support_report_href} ` +
            `resolve=${entry.resolve_href} reconcile=${entry.receipt_reconciliation_href}`,
        )
      : ["- none"]),
    "",
    "## Recent receipts",
    ...(receiptRows.length
      ? receiptRows.map(
          (receipt) =>
            `- ${receipt.created_at} ${receipt.type} ${formatUsdFromMicro(receipt.amount_micro_usd)} ` +
            `ledger=${receipt.ledger_id} receipt_status=${receipt.receipt_evidence_status} ` +
            `receipt_action=${receipt.receipt_support_action} detail=${receipt.receipt_detail_href} ` +
            `action_href=${receipt.receipt_support_action_href} report=${receipt.receipt_support_report_href} ` +
            `resolve=${receipt.resolve_href} reconcile=${receipt.receipt_reconciliation_href}`,
        )
      : ["- none"]),
    "",
    "## Follow-up links",
    `self: ${investigation.links.self}`,
    `markdown_report: ${investigation.links.markdown_report}`,
    `billing_console: ${investigation.links.billing_console}`,
    `ledger: ${investigation.links.ledger}`,
    `receipts: ${investigation.links.receipts}`,
    `receipts_csv: ${investigation.links.receipts_csv}`,
    `receipt_reconciliation_queue: ${investigation.links.receipt_reconciliation_queue}`,
    `receipt_ledger_review_queue: ${investigation.links.receipt_ledger_review_queue}`,
    `receipt_linked_queue: ${investigation.links.receipt_linked_queue}`,
    `guardrails: ${investigation.links.guardrails}`,
    `alerts: ${investigation.links.alerts}`,
    `alerts_csv: ${investigation.links.alerts_csv}`,
    `alert_follow_up_queue: ${investigation.links.alert_follow_up_queue}`,
    `alert_follow_up_csv: ${investigation.links.alert_follow_up_csv}`,
    `activity_guardrails: ${investigation.links.activity_guardrails}`,
    `follow_up_queue: ${investigation.links.follow_up_queue}`,
    `export_csv: ${investigation.links.export_csv}`,
    `export_json: ${investigation.links.export_json}`,
  ];

  return lines.join("\n");
}

function buildRuntimeGuardrailTicketHandoff(
  investigation: BillingInvestigationSnapshot,
) {
  return [
    "# Runtime guardrail ticket handoff",
    `generated_at: ${investigation.generated_at}`,
    `account_user_id: ${investigation.account_user_id}`,
    `support_action: review_guardrail_activity`,
    `queue: /api/billing/alerts?severity=warning&follow_up=true&support_action=review_guardrail_activity&limit=50&offset=0`,
    `report: /api/billing/investigation?severity=warning&escalation=follow_up&support_action=review_guardrail_activity&limit=10&format=markdown`,
    "",
    ...buildRuntimeGuardrailTicketHandoffLines(investigation),
  ].join("\n");
}

function buildBillingKeyAutomationHandoff(
  investigation: BillingInvestigationSnapshot,
) {
  const keyRemediationDryRunBody =
    buildBillingKeyRemediationDryRunBody(investigation);
  const keyRemediationApplyBody = buildBillingKeyRemediationApplyBody(
    keyRemediationDryRunBody,
  );
  const selectedQueue = investigation.summary.key_risk_queue;

  return [
    "# API key risk automation handoff",
    `automation_id: openrouter`,
    `generated_at: ${investigation.generated_at}`,
    `account_user_id: ${investigation.account_user_id}`,
    `minimum_meaningful_items: 50`,
    `work_mode: full_30_minute_product_slice`,
    `priority_queue: ${selectedQueue.key_risk}/${selectedQueue.support_action}`,
    `next_entrypoint_href: ${buildBillingKeyRiskRemediationPreviewHref({ queue: selectedQueue, target: "automation_next_input" })}`,
    `operator_review_href: ${buildBillingKeyRiskRemediationPreviewHref({ queue: selectedQueue })}`,
    `review_package_focus: review remediation_plan.review_summary and remediation_plan.review_items before any apply`,
    `dry_run_preview_href: ${buildBillingKeyRiskRemediationPreviewHref({ queue: selectedQueue })}`,
    `automation_manifest_href: ${buildBillingKeyRiskSupportTicketHref({ format: "next-input", queue: selectedQueue })}`,
    `automation_runbook_href: ${buildBillingKeyRiskSupportTicketHref({ format: "runbook", queue: selectedQueue })}`,
    `audit_evidence_href: ${buildBillingKeyRiskRemediationAuditHref({ queue: selectedQueue })}`,
    `ticket_draft_href: ${buildBillingKeyRiskSupportTicketHref({ format: "ticket", queue: selectedQueue })}`,
    `support_report_href: ${selectedQueue.report_href}`,
    `guardrails_queue_href: ${selectedQueue.queue_href}`,
    `dashboard_keys_href: /dashboard#api-keys`,
    `dry_run_body: ${JSON.stringify(keyRemediationDryRunBody)}`,
    `dry_run_curl: ${JSON.stringify(buildBillingKeyRemediationDryRunCurl(keyRemediationDryRunBody))}`,
    `reviewed_apply_body: ${JSON.stringify(keyRemediationApplyBody)}`,
    `reviewed_apply_curl: ${JSON.stringify(buildBillingKeyRemediationDryRunCurl(keyRemediationApplyBody))}`,
    "",
    "## Commercial feature focus",
    "Use this handoff to move API-key support from passive alert triage to reviewed budget/RPM remediation. The 50+ checklist below is acceptance evidence; the primary output should be product behavior, contract, operator evidence, and verification.",
    "",
    "## Acceptance evidence checklist",
    ...buildBillingKeyAutomationWorkItems().map((item, index) => {
      return `${index + 1}. ${item}`;
    }),
    "",
    "## Queue matrix",
    ...investigation.summary.key_support_queues.map((queue) => {
      return [
        `- reason=${queue.reason}`,
        `action=${queue.action}`,
        `open_alerts=${queue.count}`,
        `next_input=${buildBillingKeyRiskRemediationPreviewHref({ queue, target: "automation_next_input" })}`,
        `audit_evidence=${buildBillingKeyRiskRemediationAuditHref({ queue })}`,
        `manifest=${buildBillingKeyRiskSupportTicketHref({ format: "next-input", queue })}`,
        `runbook=${buildBillingKeyRiskSupportTicketHref({ format: "runbook", queue })}`,
        `ticket=${buildBillingKeyRiskSupportTicketHref({ format: "ticket", queue })}`,
        `recent_events=${buildBillingKeyRecentEventsInline(queue)}`,
      ].join(" ");
    }),
    "",
    "## Verification",
    "./node_modules/.bin/tsx scripts/check-dashboard-source.ts",
    "./node_modules/.bin/tsx scripts/check-openapi-contract.ts",
    "./node_modules/.bin/tsx scripts/check-public-discovery-contract.ts",
    "git diff --check -- src/routes/dashboard.tsx src/lib/i18n.tsx scripts/check-dashboard-source.ts scripts/smoke/dashboard.ts",
  ].join("\n");
}

function buildBillingKeyAutomationWorkItems() {
  return [
    "Open the operator_review_href before choosing code edits.",
    "Confirm the selected key-risk queue and support action.",
    "Review remediation_plan.review_summary for queue-level risk.",
    "Review remediation_plan.review_items for per-key patch evidence.",
    "Confirm every review_item has approval_status requires_review.",
    "Confirm every review_item has current_controls.",
    "Confirm every review_item has recommended_change.",
    "Confirm every review_item has evidence_hrefs.",
    "Confirm every review_item has safety_checks.",
    "Confirm every review_item has operator_note.",
    "Check missing monthly budget keys.",
    "Check exhausted budget keys.",
    "Check exhausted rate-limit keys.",
    "Review each recommended budget patch.",
    "Review each recommended RPM patch.",
    "Verify patch_requests are bounded before apply.",
    "Verify empty patch_requests are treated as no-op evidence.",
    "Keep preview GET side-effect free.",
    "Keep POST dry_run true by default.",
    "Keep reviewed_apply_body separate from dry_run_body.",
    "Copy the ticket draft for support auditability.",
    "Copy the automation manifest for the next heartbeat.",
    "Copy the runbook when multiple queues need triage.",
    "Open Dashboard API keys for human review.",
    "Open guardrail queue evidence.",
    "Open Activity evidence before applying real patches.",
    "Open audit evidence before and after real apply.",
    "Open support report after remediation planning.",
    "Verify key controls after apply.",
    "Verify audit events after apply.",
    "Refresh support report after changes.",
    "Confirm API behavior changed before counting the slice complete.",
    "Confirm server logic changed before counting the slice complete.",
    "Confirm OpenAPI contract changed when response shape changes.",
    "Confirm contract checks protect new commercial fields.",
    "Confirm Dashboard copy points to operator review rather than list volume.",
    "Confirm i18n copy is updated when user-facing text changes.",
    "Confirm public discovery exposes new operator entrypoints.",
    "Confirm support ticket export can consume the same queue.",
    "Confirm next-input can be consumed by the next heartbeat.",
    "Confirm no roadmap-only edits count as implementation.",
    "Confirm no TODO-only edits count as implementation.",
    "Run dashboard source checks.",
    "Run OpenAPI contract checks.",
    "Run public discovery contract checks.",
    "Run automation heartbeat contract checks.",
    "Run work-order parity checks.",
    "Run operator JSONL checks.",
    "Run operator dispatch checks.",
    "Run operator dispatch report checks.",
    "Run operator ready-pack artifact checks.",
    "Run operator ready-pack report artifact checks.",
    "Run operator execution receipt artifact checks.",
    "Run runtime preflight or record a local environment blocker.",
    "Run touched-file TypeScript checks.",
    "Run whitespace diff checks.",
    "Summarize product behavior first, then list evidence items.",
    "Choose the next commercial slice from billing, routing, or support visibility.",
  ];
}

function buildBillingKeyRecentEventsInline(queue: BillingKeyRiskQueueLocator) {
  return [
    `audit:billing.key_risk_remediation.apply:${buildBillingKeyRiskRemediationAuditHref({ queue })}`,
    `remediation:billing.key_risk_remediation.preview:${buildBillingKeyRiskRemediationPreviewHref({ queue })}`,
    `manifest:billing.support_ticket_manifest.next_input:${buildBillingKeyRiskSupportTicketHref({ format: "next-input", queue })}`,
    `manifest:billing.support_automation_runbook:${buildBillingKeyRiskSupportTicketHref({ format: "runbook", queue })}`,
    `manifest:billing.support_ticket_draft:${buildBillingKeyRiskSupportTicketHref({ format: "ticket", queue })}`,
  ].join(" | ");
}

function buildRuntimeGuardrailTicketHandoffLines(
  investigation: BillingInvestigationSnapshot,
) {
  const recent = investigation.summary.guardrail_rejections_30d.recent.slice(
    0,
    5,
  );

  return [
    "## Runtime guardrail ticket handoff",
    ...(recent.length
      ? recent.map((rejection) =>
          [
            `- support_action=review_guardrail_activity code=${rejection.code}`,
            `created_at=${rejection.created_at}`,
            `model=${rejection.model}`,
            `provider=${rejection.provider}`,
            `api_key=${rejection.api_key_name}`,
            `status=${rejection.status_code}`,
            `generation_href=${rejection.generation_href}`,
            `activity_href=${rejection.activity_href}`,
            `alert_href=${buildRuntimeGuardrailAlertHref(rejection)}`,
          ].join(" "),
        )
      : ["- none"]),
  ];
}

function buildRuntimeGuardrailAlertHref(
  rejection: BillingInvestigationSnapshot["summary"]["guardrail_rejections_30d"]["recent"][number],
) {
  const params = new URLSearchParams({
    code: rejection.code,
    follow_up: "true",
    limit: "50",
    offset: "0",
    severity: "warning",
    support_action: "review_guardrail_activity",
  });

  if (rejection.api_key_id) {
    params.set("api_key_id", rejection.api_key_id);
  }

  return `/api/billing/alerts?${params.toString()}`;
}

function buildBillingKeyRemediationDryRunBody(
  investigation: BillingInvestigationSnapshot,
) {
  const plan = investigation.summary.key_risk_queue.remediation_plan;

  return {
    dry_run: true,
    key_risk: plan.key_risk,
    patch_requests: plan.patch_requests,
    support_action: plan.support_action,
  };
}

function buildBillingKeyRemediationApplyBody(
  body: ReturnType<typeof buildBillingKeyRemediationDryRunBody>,
) {
  return {
    ...body,
    dry_run: false,
  };
}

function buildBillingKeyRemediationDryRunCurl(
  body: Omit<
    ReturnType<typeof buildBillingKeyRemediationDryRunBody>,
    "dry_run"
  > & {
    dry_run: boolean;
    operator_approval?: Record<string, unknown>;
  },
) {
  return [
    "curl -X POST /api/billing/key-risk-remediation \\",
    "  -H 'Content-Type: application/json' \\",
    `  -d '${JSON.stringify(body)}'`,
  ].join("\n");
}

function buildBillingKeyRiskRemediationPreviewHref(input: {
  queue: BillingKeyRiskQueueLocator;
  target?: "automation_next_input";
}) {
  const keyRisk = input.queue.reason ?? input.queue.key_risk;
  const supportAction = input.queue.action ?? input.queue.support_action;
  const search = new URLSearchParams();

  if (keyRisk && keyRisk !== "all") {
    search.set("key_risk", keyRisk);
  }

  if (supportAction && supportAction !== "all") {
    search.set("support_action", supportAction);
  }

  const query = search.toString();
  const href = query
    ? `/api/billing/key-risk-remediation?${query}`
    : "/api/billing/key-risk-remediation";

  return input.target === "automation_next_input"
    ? `${href}#automation_next_input`
    : href;
}

function buildBillingKeyRiskRemediationAuditHref(input: {
  queue: BillingKeyRiskQueueLocator;
}) {
  const keyRisk = input.queue.reason ?? input.queue.key_risk;
  const supportAction = input.queue.action ?? input.queue.support_action;
  const search = new URLSearchParams({
    limit: "25",
    offset: "0",
  });

  if (keyRisk && keyRisk !== "all") {
    search.set("key_risk", keyRisk);
  }

  if (supportAction && supportAction !== "all") {
    search.set("support_action", supportAction);
  }

  return `/api/billing/key-risk-remediation/audit?${search.toString()}`;
}

function buildBillingKeyRiskSupportTicketHref(input: {
  format: "next-input" | "runbook" | "ticket";
  queue: BillingKeyRiskQueueLocator;
}) {
  const supportAction = input.queue.action ?? input.queue.support_action;
  const search = new URLSearchParams({
    category: "api_key_risk",
    format: input.format,
    severity: "warning",
  });

  if (supportAction && supportAction !== "all") {
    search.set("support_action", supportAction);
  }

  return `/api/billing/support-tickets?${search.toString()}`;
}

function formatAuditAction(action: string) {
  const labels: Record<string, string> = {
    create: "Created key",
    disable: "Disabled key",
    enable: "Enabled key",
    revoke: "Revoked key",
    update: "Updated controls",
  };

  return labels[action] ?? action;
}

function formatAuditMetadata(metadata: unknown) {
  if (!metadata || typeof metadata !== "object" || Array.isArray(metadata)) {
    return "No metadata";
  }

  const values = metadata as Record<string, unknown>;
  const parts = [
    typeof values.requestsPerMinute === "number"
      ? `RPM ${values.requestsPerMinute}`
      : null,
    typeof values.monthlyBudgetMicroUsd === "number"
      ? `Budget ${formatUsdFromMicro(values.monthlyBudgetMicroUsd)}`
      : null,
    typeof values.budgetResetInterval === "string"
      ? `Reset ${values.budgetResetInterval}`
      : null,
    typeof values.expiresAt === "string"
      ? `Expires ${formatDateTime(values.expiresAt)}`
      : null,
    values.canManageKeys === true ? "Management API" : null,
    values.includeByokUsageInLimits === false
      ? "BYOK excluded from limits"
      : null,
  ].filter(Boolean);

  return parts.length > 0 ? parts.join(" · ") : "No metadata";
}

function shortId(id: string | null) {
  return id ? `${id.slice(0, 8)}...` : "unknown";
}

function readCsv(input: string) {
  return input
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}
