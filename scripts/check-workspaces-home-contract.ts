import { readFileSync } from "node:fs";

const read = (path: string) => readFileSync(path, "utf8");

const packageJson = read("package.json");
const homeRoute = read("src/routes/index.tsx");
const siteHeader = read("src/components/site-header.tsx");
const accountMenu = read("src/components/header-account-menu.tsx");
const commandPalette = read("src/components/command-palette.tsx");
const chatRoute = read("src/routes/chat.tsx");
const dashboardRoute = read("src/routes/dashboard.tsx");
const chatCompletionHook = read("src/lib/chat/use-chat-completion.ts");
const dashboardFirstSuccessEvidence = read(
  "src/lib/dashboard-first-success-evidence.ts",
);
const playgroundRoute = read("src/routes/playground.tsx");
const workbenchRoute = read("src/routes/workbench.tsx");
const settingsRoute = read("src/routes/settings.tsx");
const settingsKeysRoute = read("src/routes/settings/keys.tsx");
const settingsCreditsRoute = read("src/routes/settings/credits.tsx");
const settingsPreferencesRoute = read("src/routes/settings/preferences.tsx");
const settingsPrivacyRoute = read("src/routes/settings/privacy.tsx");
const openRouterPlan = read("docs/team/openrouter-parity/PLAN.md");
const styles = read("src/styles.css");
const apiKeysServer = read("src/lib/api-keys.server.ts");
const creditsClient = read("src/lib/credits.ts");
const usageClient = read("src/lib/usage.ts");
const usageServer = read("src/lib/usage.server.ts");
const workspacesClient = read("src/lib/workspaces.ts");
const workspacesApiServer = read("src/lib/workspaces-api.server.ts");
const workspacesServer = read("src/lib/workspaces.server.ts");

const missing: Array<string> = [];

function requireIncludes(source: string, needles: Array<string>, label: string) {
  const normalizedSource = normalizeWhitespace(source);
  for (const needle of needles) {
    if (
      !source.includes(needle) &&
      !normalizedSource.includes(normalizeWhitespace(needle))
    ) {
      missing.push(`${label} is missing ${needle}`);
    }
  }
}

function requireMatches(source: string, patterns: Array<RegExp>, label: string) {
  for (const pattern of patterns) {
    if (!pattern.test(source)) {
      missing.push(`${label} is missing semantic match ${pattern}`);
    }
  }
}

function requireExcludes(source: string, needles: Array<string>, label: string) {
  for (const needle of needles) {
    if (source.includes(needle)) {
      missing.push(`${label} still contains ${needle}`);
    }
  }
}

function normalizeWhitespace(source: string) {
  return source.replace(/\s+/g, "");
}

requireIncludes(workbenchRoute, [
  "createFileRoute('/workbench')",
  "getCurrentSession()",
  "redirect({ to: '/login' })",
  "to: '/dashboard'",
  "hash: 'workspace-activity'",
  "search: location.search",
  "replace: true",
], "legacy Workbench authenticated compatibility route");

requireExcludes(workbenchRoute, [
  'data-consumer-home="workbench"',
], "legacy Workbench must not maintain a second consumer home");

requireIncludes(settingsRoute, [
  'createFileRoute("/settings")',
  'location.pathname === "/settings"',
  'hash: "settings"',
  'to: "/dashboard"',
], "OpenRouter Settings compatibility route");

requireIncludes(settingsKeysRoute, [
  'createFileRoute("/settings/keys")',
  'hash: "api-keys"',
  'to: "/dashboard"',
], "OpenRouter Settings API keys compatibility route");

requireIncludes(settingsCreditsRoute, [
  'createFileRoute("/settings/credits")',
  'hash: "billing"',
  'to: "/dashboard"',
], "OpenRouter Settings credits compatibility route");

requireIncludes(settingsPreferencesRoute, [
  'createFileRoute("/settings/preferences")',
  'hash: "preferences"',
  'to: "/dashboard"',
], "OpenRouter Settings preferences compatibility route");

requireIncludes(settingsPrivacyRoute, [
  'createFileRoute("/settings/privacy")',
  'hash: "privacy"',
  'to: "/dashboard"',
], "OpenRouter Settings privacy compatibility route");

requireIncludes(packageJson, [
  '"smoke:dashboard-settings-redirects": "tsx scripts/smoke/dashboard-settings-redirects.ts --json"',
], "Dashboard settings redirect smoke package script");

requireIncludes(homeRoute, [
  '<SiteHeader compactMobile />',
  'home.getApiKey',
  "to={user ? '/dashboard' : '/register'}",
  "if (kind === 'usage') return { hash: 'workspace-activity', to: '/dashboard' }",
  "return { hash: 'api-keys', to: '/dashboard' }",
], "home route signed-in home entry");

requireExcludes(homeRoute, [
  "locale.startsWith('zh') ? '工作空间' : 'Workspaces'",
  "user ? t('common.workspaces') : t('home.getApiKey')",
], "home route signed-in home entry");

requireIncludes(siteHeader, [
  'to="/"',
  'to="/dashboard"',
  "t('dashboard.title')",
], "shared public navigation home entry");

requireIncludes(accountMenu, [
  "to: \"/dashboard\"",
  "dashboard.workspaces",
], "account menu consumer home entry");

requireIncludes(commandPalette, [
  "id: 'nav-home'",
  "to: '/'",
  "common.home",
], "command palette home entry");

requireExcludes(commandPalette, [
  "id: 'nav-workspaces'",
], "command palette home entry");

requireIncludes(dashboardRoute, [
  'id="workspaces"',
  'id="api-keys"',
  'id="billing"',
  'id="settings"',
  'id="usage"',
  'id="privacy"',
  'id="preferences"',
  'id="logs"',
  'id="mgmt-keys"',
  'id="profile"',
  '"api-keys": "api-keys"',
  'billing: "credits"',
  'settings: "settings"',
  'usage: "usage"',
  'privacy: "privacy"',
  'preferences: "preferences"',
  'logs: "logs"',
  '"mgmt-keys": "mgmt-keys"',
  'profile: "profile"',
  'data-dashboard-api-keys-panel="true"',
  'data-dashboard-billing-credits-panel="true"',
  'data-dashboard-settings-panel="true"',
  'data-dashboard-usage-panel="true"',
  'data-dashboard-privacy-panel="true"',
  'data-dashboard-preferences-panel="true"',
  'data-dashboard-logs-panel="true"',
  'data-dashboard-mgmt-keys-panel="true"',
  'data-dashboard-profile-panel="true"',
  'data-dashboard-workspaces-panel="true"',
  '<WorkspaceListTable',
  'workspaceList.subtitle',
  'workspaceList.new',
  "Used as the workspace API identifier in Dashboard metadata",
  'readDashboardSearchParam',
  'routerSearch.generation',
  'routerSearch.response',
  'dashboardFirstRequestReceipt',
  'object: "dashboard_first_request_receipt"',
  'readDashboardReceiptSourceParam',
  'routerSearch.receipt_source',
  'dashboard_api_keys_href',
  'dashboard_billing_href',
  'dashboard_usage_href',
  'receipt_source: dashboardEvidenceSource',
  'receipt_section: receiptSection',
  'receipt_section_href:',
  'function getDashboardFirstRequestReceiptSectionHref(',
  'dashboardFirstRequestReceipt.dashboard_api_keys_href',
  'dashboardFirstRequestReceipt.dashboard_billing_href',
  'dashboardFirstRequestReceipt.dashboard_usage_href',
  'support_next_action: "review_usage_billing_and_api_key_attribution"',
  'firstRequestReceiptCopyStatus',
  'function onCopyDashboardFirstRequestReceipt(',
  'onCopyDashboardFirstRequestReceipt(input.section)',
  'function renderDashboardFirstRequestReceiptFocus',
  'data-dashboard-first-request-receipt=',
  'data-dashboard-first-request-receipt-section={input.section}',
  'data-dashboard-first-request-receipt-actions="true"',
  'data-dashboard-first-request-receipt-copy="true"',
  'data-dashboard-first-request-receipt-copy-status="true"',
  'data-dashboard-first-request-receipt-source={dashboardEvidenceSource}',
  'data-dashboard-first-success-evidence-focus={input.section}',
  'section: "usage"',
  'section: "billing"',
  'section: "api-keys"',
  'data-dashboard-first-success-api-key-metadata-summary="true"',
  'data-dashboard-first-success-evidence-match=',
  'data-dashboard-first-success-usage-match=',
  'data-dashboard-first-success-billing-match=',
  'dashboardFocusedUsageEvent',
  'dashboardFocusedUsageMatchKind',
  'dashboardFocusedUsageMetadataHref',
  'dashboardFocusedUsageMetadataData',
  'dashboardFirstRequestReceipt.api_key_name',
  'dashboardFirstRequestReceipt.workspace_name',
  'getGenerationMetadata({',
  'data-dashboard-first-success-usage-metadata-summary="true"',
  'data-dashboard-first-success-usage-metadata-href="true"',
  'dashboardFocusedLedgerExactMatch',
  'dashboardFocusedLedgerRemoteExactMatch',
  'listCreditLedgerPage({',
  'type: "debit"',
  'dashboardFocusedLedgerPage?.data[0]',
  'findLedgerEntryForGeneration(',
  'dashboardFocusedLedgerMatchKind',
  'dashboardFocusedLedgerEntry',
  'dashboardFirstRequestReceipt?.billing_match',
  'dashboardFirstRequestReceipt?.billing_ledger_href',
  'dashboardFirstRequestReceipt?.usage_match',
  'dashboardFirstRequestReceipt?.usage_metadata_href',
  'dashboard.firstRequestReceiptCopy',
  'dashboard.firstRequestReceiptCopied',
  'dashboard.firstRequestReceiptCopyFailed',
  'dashboard.firstRequestReceiptSource',
  'dashboard.firstSuccessEvidenceFocusUsage',
  'dashboard.firstSuccessEvidenceFocusBilling',
  'dashboard.firstSuccessEvidenceFocusApiKeys',
  'dashboard.firstSuccessEvidenceApiKeyName',
  'dashboard.firstSuccessEvidenceApiKeyId',
  'dashboard.firstSuccessEvidenceApiKeyWorkspace',
  'dashboard.firstSuccessEvidenceApiKeyUnknown',
  'dashboard.firstSuccessEvidenceApiKeyWorkspacePersonal',
  'dashboard.firstSuccessEvidenceUsageMatched',
  'dashboard.firstSuccessEvidenceUsageMetadataRecovery',
  'dashboard.firstSuccessEvidenceUsageMetadata',
  'dashboard.firstSuccessEvidenceUsageMetadataModel',
  'dashboard.firstSuccessEvidenceUsageMetadataCost',
  'dashboard.firstSuccessEvidenceUsageMetadataTokens',
  'dashboard.firstSuccessEvidenceUsageMetadataStatus',
  'dashboard.firstSuccessEvidenceBillingExact',
  'dashboard.firstSuccessEvidenceBillingRemoteExact',
  'dashboard.firstSuccessEvidenceBillingExactLedger',
  'data-dashboard-first-success-billing-exact-ledger-href="true"',
  'data-dashboard-first-success-provider-recovery-billing="ready"',
  'data-dashboard-first-success-provider-recovery-billing-copy="true"',
  'data-dashboard-first-success-provider-recovery-billing-field',
  'data-dashboard-first-success-provider-recovery-billing-action',
  'First-success billing recovery support packet',
  'dashboard_first_success_billing_provider_recovery_support_packet',
  'provider_token_included: false',
  'api_key_secret_included: false',
  'personalOnboardingReadiness',
  'latestChatFirstSuccessEvidence',
  'dashboard.billingCredits',
  'dashboard.billingCreditsRecentTransactions',
  'onClick={onPaymentMethodSetup}',
  'href="/enterprise"',
  'guardrails: "guardrails"',
  'members: "members"',
  'byok: "byok"',
  'presets: "presets"',
  'plugins: "plugins"',
  'observability: "observability"',
  'billing: "credits"',
  'listWorkspaceMembers()',
  'workspaceMemberRows.find',
  'data-dashboard-workspace-members-panel="true"',
  'data-dashboard-workspace-members-count={activeWorkspaceMemberCount}',
  'data-dashboard-workspace-members-table="true"',
  'data-dashboard-workspace-members-row={member.id}',
  'data-dashboard-workspace-members-role={member.role}',
  'data-dashboard-workspace-members-user={member.user_id}',
  'data-dashboard-workspace-members-empty="true"',
  'data-dashboard-workspace-members-invite-form="true"',
  'data-dashboard-workspace-members-invite-email="true"',
  'data-dashboard-workspace-members-invite-role="true"',
  'data-dashboard-workspace-members-invite-submit="true"',
  'data-dashboard-workspace-members-action-status="true"',
  'data-dashboard-workspace-members-role-select={member.id}',
  'data-dashboard-workspace-members-remove={member.id}',
  'data-dashboard-workspace-members-invites="true"',
  'data-dashboard-workspace-members-invite-row={invite.id}',
  'data-dashboard-workspace-members-invite-cancel={invite.id}',
  't("workspaces.members.title")',
  't("workspaces.members.subtitle")',
  "inviteWorkspaceMember({",
  "removeWorkspaceMember({",
  "updateWorkspaceMemberRole({",
  "cancelWorkspaceInvite({",
  "listWorkspaceInvites()",
  "refreshWorkspaceMemberFacts",
], "Dashboard Workspaces anchors");

requireMatches(
  dashboardRoute,
  [/\bsetActiveSection\(\s*["']members["']\s*\)/],
  "Dashboard Workspaces member navigation",
);

requireExcludes(dashboardRoute, [
  'dashboardFocusedLedgerInferredMatch',
  'Math.abs(entry.amountMicroUsd)',
  '5 * 60 * 1000',
], "Dashboard generation ledger evidence");

requireIncludes(dashboardFirstSuccessEvidence, [
  'statusCode >= 200',
  'statusCode < 300',
  'event.apiType === "completions"',
  'event.errorMessage === null',
  'event.workspaceId === workspaceId',
  'Boolean(event.generationId.trim())',
  'Boolean(event.provider.trim())',
  'hasExecutionEvidence',
  'receiptSource: "playground"',
  'receiptSource: "chat"',
  'receiptSource: null',
  '"metadata_recovery"',
], "Dashboard first-success receipt sources");

requireIncludes(playgroundRoute, [
  "function buildFirstSuccessDashboardHref",
  "dashboard_hrefs: {",
  "evidence.dashboard_hrefs = {",
  "api_keys: buildFirstSuccessDashboardHref(evidence, 'api-keys')",
  "billing: buildFirstSuccessDashboardHref(evidence, 'billing')",
  "usage: buildFirstSuccessDashboardHref(evidence, 'usage')",
  "buildFirstSuccessDashboardHref(evidence, 'usage')",
  "buildFirstSuccessDashboardHref(evidence, 'billing')",
  "buildFirstSuccessDashboardHref(evidence, 'api-keys')",
  "billing_ledger: evidence.dashboard_hrefs.billing",
  "usage_activity: evidence.dashboard_hrefs.usage",
  "data-playground-first-success-dashboard-receipt=\"usage\"",
  "data-playground-first-success-dashboard-receipt=\"billing\"",
  "data-playground-first-success-dashboard-receipt=\"api-keys\"",
  "receipt_source=playground#${section}",
  "Dashboard receipt links",
], "Playground first-success Dashboard receipt handoff");

requireIncludes(chatCompletionHook, [
  "dashboard_hrefs: {",
  "buildChatFirstSuccessDashboardHref,",
  "function readStoredFirstSuccessEvidence",
  "Partial<ChatFirstSuccessEvidence>",
  "buildChatFirstSuccessDashboardHref(responseId, 'usage')",
  "buildChatFirstSuccessDashboardHref(responseId, 'billing')",
  "buildChatFirstSuccessDashboardHref(responseId, 'api-keys')",
  "buildChatFirstSuccessDashboardHref(parsed.response_id, 'usage')",
  "buildChatFirstSuccessDashboardHref(parsed.response_id, 'billing')",
  "buildChatFirstSuccessDashboardHref(parsed.response_id, 'api-keys')",
], "Chat first-success Dashboard receipt payload");

requireIncludes(dashboardFirstSuccessEvidence, [
  "export function buildChatFirstSuccessDashboardHref(",
  "dashboard?generation=${encodeURIComponent(",
  "receipt_source=chat#${section}",
], "Chat first-success Dashboard generation handoff");

requireIncludes(chatRoute, [
  "chat_first_success_evidence: lastEvidence",
  "copied_at: new Date().toISOString()",
  "page_url: window.location.href",
  "data-chat-first-success-dashboard-receipt=\"usage\"",
  "data-chat-first-success-dashboard-receipt=\"billing\"",
  "data-chat-first-success-dashboard-receipt=\"api-keys\"",
  "lastEvidence.dashboard_hrefs.usage",
  "lastEvidence.dashboard_hrefs.billing",
  "lastEvidence.dashboard_hrefs.api_keys",
  "chat.openApiKeys",
], "Chat first-success Dashboard receipt anchors");

requireIncludes(dashboardRoute, [
  "latestChatFirstSuccessEvidence.dashboard_hrefs?.usage",
  "latestChatFirstSuccessEvidence.dashboard_hrefs?.billing",
  "latestChatFirstSuccessEvidence.dashboard_hrefs?.api_keys",
  "data-dashboard-chat-first-success-open-api-keys",
  "payload.dashboard_hrefs",
], "Dashboard Chat receipt recovery links");

requireIncludes(creditsClient, [
  "export const listCreditLedgerPage",
  "listCreditLedgerPageForCurrentUser",
  "generation?: string | null",
], "credits client ledger page helper");

requireIncludes(usageClient, [
  "export const getGenerationMetadata",
  "getGenerationForCurrentUser",
  "generationId: string",
], "usage client generation metadata helper");

requireIncludes(usageServer, [
  "export async function getGenerationForCurrentUser",
  "eq(usageEvent.userId, session.user.id)",
  "apiKeyHash: apiKey.keyHash",
  "api_key_id: row.apiKeyHash ?? null",
  "api_key_name: row.apiKeyName ?? null",
  "workspace_id: row.workspaceId ?? null",
  "workspace_name: row.workspaceName ?? null",
  "formatGenerationMetadata({",
], "usage server current-user generation metadata helper");

requireExcludes(usageServer, [
  "api_key_id: row.apiKeyId ?? null",
], "usage server public generation API-key locator");

requireIncludes(workspacesClient, [
  "export const updateWorkspace",
  "updateOpenRouterWorkspaceForUser(session.user.id, data.id",
  "default_provider_sort: data.default_provider_sort",
  "default_text_model: data.default_text_model",
  "is_observability_io_logging_enabled:",
  "is_observability_broadcast_enabled:",
  "is_data_discount_logging_enabled: data.is_data_discount_logging_enabled",
], "Dashboard workspace settings persistence helper");

requireIncludes(dashboardRoute, [
  'type WorkspaceSelectField = "default_provider_sort" | "default_text_model"',
  'async function persistWorkspaceSelect(',
  'async function persistWorkspaceFlag(field: WorkspaceFlag, value: boolean)',
  'persistWorkspaceSelect("default_provider_sort"',
  'persistWorkspaceSelect("default_text_model"',
  'persistWorkspaceFlag("is_observability_io_logging_enabled"',
  'persistWorkspaceFlag("is_observability_broadcast_enabled"',
], "Dashboard OpenRouter workspace settings controls");

requireIncludes(workspacesServer, [
  "if (input.default_text_model !== undefined)",
  "value.defaultTextModel = model.value",
  "if (input.default_provider_sort !== undefined)",
  "value.defaultProviderSort = sort.value",
  "io_logging_sampling_rate must be between 0.0001 and 1.",
], "OpenRouter workspace settings validation");

if (dashboardRoute.includes('<span id="api-keys" aria-hidden="true" />')) {
  missing.push("Dashboard Workspaces anchors still uses an inert api-keys placeholder");
}

if (dashboardRoute.includes('<span id="settings" aria-hidden="true" />')) {
  missing.push("Dashboard Workspaces anchors still uses an inert settings placeholder");
}

if (dashboardRoute.includes('<span id="usage" aria-hidden="true" />')) {
  missing.push("Dashboard Workspaces anchors still uses an inert usage placeholder");
}

if (dashboardRoute.includes('<span id="privacy" aria-hidden="true" />')) {
  missing.push("Dashboard Workspaces anchors still uses an inert privacy placeholder");
}

if (dashboardRoute.includes('<span id="preferences" aria-hidden="true" />')) {
  missing.push("Dashboard Workspaces anchors still uses an inert preferences placeholder");
}

if (dashboardRoute.includes('<span id="logs" aria-hidden="true" />')) {
  missing.push("Dashboard Workspaces anchors still uses an inert logs placeholder");
}

if (dashboardRoute.includes('<span id="mgmt-keys" aria-hidden="true" />')) {
  missing.push("Dashboard Workspaces anchors still uses an inert management keys placeholder");
}

if (dashboardRoute.includes('<span id="profile" aria-hidden="true" />')) {
  missing.push("Dashboard Workspaces anchors still uses an inert profile placeholder");
}

if (dashboardRoute.includes('<span id="workspaces" aria-hidden="true" />')) {
  missing.push("Dashboard Workspaces anchors still uses an inert workspaces placeholder");
}


// Credits controls now live in the mounted component, which delegates card
// collection/confirmation to Stripe instead of a fake local payment form.
const creditsActions = read("src/components/billing/credits-payment-actions.tsx");
requireIncludes(dashboardRoute, ['<CreditsPaymentActions', 'paymentMethodConfigured={billing.paymentMethodConfigured}'], 'mounted credits actions');
requireIncludes(creditsActions, [
  'creditsFlow.add', 'creditsFlow.auto', 'creditsFlow.addMethod',
  'data-slot="payment-setup"', 'onClick={() => open("setup")}',
  'updateCreditWalletControls({', 'createCreditsCheckout({',
  'loadStripe(result.publishableKey', 'clientSecret: result.clientSecret',
  'currentActions.confirm({ redirect: "if_required" })',
  'href="/dashboard#usage"', 'role="alert"', 'onRefresh()',
], 'credits purchase, payment setup, auto-top-up and error recovery');

const settingsRedirectSmoke = read("scripts/smoke/dashboard-settings-redirects.ts");

requireIncludes(settingsRedirectSmoke, [
  'expectedLocation: "/dashboard#settings"',
  'path: "/settings"',
  'expectedLocation: "/dashboard#api-keys"',
  'path: "/settings/keys"',
  'expectedLocation: "/dashboard#billing"',
  'path: "/settings/credits"',
  'expectedLocation: "/dashboard#preferences"',
  'path: "/settings/preferences"',
  'expectedLocation: "/dashboard#privacy"',
  'path: "/settings/privacy"',
  'redirect: "manual"',
  "ensureLocalViteDevServer",
], "Dashboard settings redirect runtime smoke");

requireExcludes(packageJson, [
  "workbench-home:check",
  "workbench-readiness:check",
  "workbench-first-request:check",
  "workbench-first-call:check",
], "package scripts");

requireIncludes(openRouterPlan, [
  "Dashboard/Workspaces is now the signed-in home",
  "`/workbench` redirects to `/dashboard`",
  "Dashboard/Workspaces = consumer settings home",
], "OpenRouter parity plan");

requireExcludes(openRouterPlan, [
  "Make `/workbench` the consumer settings/home",
  "Workbench = consumer settings home",
  "Make /workbench the canonical signed-in consumer home",
], "OpenRouter parity plan");

requireIncludes(styles, [
  "Dashboard/Workspaces is the consumer home",
  ".dashboard-workspaces-first-success",
  ".dashboard-workspaces-first-success-checklist-label",
  ".dashboard-workspaces-first-success-action",
], "signed-in home CTA styles");

requireIncludes(apiKeysServer, [
  "Dashboard/Workspaces can change the cap",
], "API key monthly cap helper");

requireIncludes(usageServer, [
  "export async function sumWorkspaceSpendMicroUsd",
  "export async function getWorkspaceSpendLimit",
  "eq(usageEvent.workspaceId, input.workspaceId)",
], "workspace spend helper");

requireIncludes(workspacesClient, [
  "export const listWorkspaceInvites",
  "export const listWorkspaceMembers",
  "export const inviteWorkspaceMember",
  "export const removeWorkspaceMember",
  "export const updateWorkspaceMemberRole",
  "export const cancelWorkspaceInvite",
  "listOpenRouterWorkspaceMembersForUser",
  "inviteWorkspaceMemberByEmailForUser",
  "removeOpenRouterWorkspaceMembersForUser",
  "updateOpenRouterWorkspaceMemberRoleForUser",
  "cancelWorkspaceInviteForUser",
  "workspace_id: workspace.id",
  "members: members?.data ?? []",
  "invites: invites?.data ?? []",
], "workspace members dashboard server function");

requireIncludes(workspacesApiServer, [
  "handleOpenRouterWorkspaceMembersListRequest",
  "handleOpenRouterWorkspaceMembersAddRequest",
  "handleOpenRouterWorkspaceMembersRemoveRequest",
  "requireWorkspaceManagementKey",
], "OpenRouter-compatible workspace members API handlers");

requireIncludes(workspacesServer, [
  "export async function listOpenRouterWorkspaceMembersForUser",
  ".from(workspaceMember)",
  "rows.flatMap((row)",
  "toOpenRouterWorkspaceMember(row)",
  "export async function inviteWorkspaceMemberByEmailForUser",
  "export async function removeOpenRouterWorkspaceMembersForUser",
  "export async function updateOpenRouterWorkspaceMemberRoleForUser",
  "export async function cancelWorkspaceInviteForUser",
  "function toOpenRouterWorkspaceMember",
  "function toOpenRouterWorkspaceInvite",
  "user_id: row.userId",
  "workspace_id: row.workspaceId",
  "expires_at:",
], "workspace members backend facts");

requireExcludes(styles, [
  'primary "Workbench" (consumer home)',
  "default destination for normal users",
], "signed-in home CTA styles");

requireExcludes(dashboardRoute, [
  'placeholder="1234 1234 1234 1234"',
  'placeholder="MM / YY"',
  'placeholder="CVC"',
  '>Google Pay<',
  "/workspaces/&lt;slug&gt;",
  "/workspaces/<slug>",
], "Dashboard billing payment setup modal");

requireExcludes(apiKeysServer, [
  "workbench cap editor",
], "API key monthly cap helper");

requireExcludes(usageServer, [
  "workbench\n// spend panel",
  "workbench spend panel",
], "workspace spend helper");

if (missing.length > 0) {
  console.error("Workspaces home contract failed:");
  for (const item of missing) {
    console.error(`- ${item}`);
  }
  process.exit(1);
}

console.log("Workspaces home contract passed (Dashboard is canonical; Workbench is an authenticated compatibility redirect).");
