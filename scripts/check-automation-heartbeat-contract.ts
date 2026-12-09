import { readFileSync } from "node:fs";

const files = {
  automationManifest: "scripts/build-automation-runtime-manifest.ts",
  automationOperatorDispatch: "scripts/build-automation-operator-dispatch.ts",
  automationOperatorDispatchReport:
    "scripts/build-automation-operator-dispatch-report.ts",
  automationRuntimeRemediationPlan:
    "scripts/check-automation-runtime-remediation-plan.ts",
  automationRuntimeRemediationStatus:
    "scripts/check-automation-runtime-remediation-status.ts",
  automationRuntimeRemediationStatusUpdate:
    "scripts/update-automation-runtime-remediation-status.ts",
  automationRuntimeBlockerResolutionReceipt:
    "scripts/check-automation-runtime-blocker-resolution-receipt.ts",
  applySqlMigrations: "scripts/apply-sql-migrations.ts",
  automationOperatorExecutionStatusOverrides:
    "scripts/check-automation-execution-status-overrides.ts",
  automationOperatorExecutionArchive:
    "scripts/check-automation-execution-archive.ts",
  automationOperatorExecutionStatusOverridesUpdate:
    "scripts/update-automation-execution-status-overrides.ts",
  automationOperatorJsonl: "scripts/check-automation-operator-jsonl.ts",
  automationPreflight: "scripts/check-automation-runtime-preflight.ts",
  runtimeSmokes: "scripts/check-runtime-smokes.ts",
  automationSmoke: "scripts/smoke/automation-heartbeat.ts",
  automationWorkOrderParity: "scripts/check-automation-work-order-parity.ts",
  checkContracts: "scripts/check-contracts.ts",
  dashboardRoute: "src/routes/dashboard.tsx",
  dashboardSmoke: "scripts/smoke/dashboard.ts",
  i18n: "src/lib/i18n.tsx",
  heartbeatPrompt: "docs/automation/openrouter-parity-heartbeat.md",
  apiKeyAutomationExecutionPolicy:
    "src/lib/api-key-automation-execution-policy.ts",
  apiKeysRoute: "src/routes/api/keys.ts",
  openapiCheck: "scripts/check-openapi-contract.ts",
  openapiContract: "src/lib/openapi-contract.server.ts",
  packageJson: "package.json",
  packageScriptRunner: "scripts/run-package-script.mjs",
  productionBuildArtifacts: "scripts/check-production-build-artifacts.ts",
  dashboardHashPanelsSmoke: "scripts/smoke/dashboard-hash-panels.ts",
  dashboardWorkspaceMembersContract:
    "scripts/check-dashboard-workspace-members-contract.ts",
  dashboardWorkspaceMembersFixture:
    "scripts/check-dashboard-workspace-members-fixture.ts",
  dashboardWorkspaceMembersBrowserSmoke:
    "scripts/smoke/dashboard-workspace-members-browser.ts",
  workspaceMembersBackendFactsContract:
    "scripts/check-workspace-members-backend-facts-contract.ts",
  openapiManagementOffsetNullableContract:
    "scripts/check-openapi-management-offset-nullable-contract.ts",
  publicSmokeHttp: "scripts/smoke/http.ts",
  publicSmoke: "scripts/smoke.ts",
  schema: "src/db/schema.ts",
  supportApi: "src/routes/api/billing/support-tickets.ts",
  supportActionLog: "src/lib/support-action-log.server.ts",
  supportActionLogMigration: "drizzle/0047_support_action_log.sql",
  supportCloseoutLogMigration: "drizzle/0048_support_closeout_log.sql",
  supportCloseoutReconciliationSmoke:
    "scripts/smoke/support-closeout-reconciliation.ts",
  supportCloseoutHttpSmoke: "scripts/smoke/support-closeout-http.ts",
  supportCloseoutBrowserSmoke: "scripts/smoke/support-closeout-browser.mjs",
  personalFirstSuccessSmoke: "scripts/smoke/personal-first-success.ts",
  personalFirstSuccessControlledProviderSmoke:
    "scripts/smoke/personal-first-success-controlled-provider.ts",
  authGoogleLoginBrowserSmoke: "scripts/smoke/auth-google-login-browser.ts",
  authKeyCodeExchangeFixture: "scripts/check-auth-key-code-exchange-fixture.ts",
  chatSupportEvidenceSmoke: "scripts/smoke/chat-support-evidence.ts",
  chatRoomsSyncSmoke: "scripts/smoke/chat-rooms-sync.ts",
  chatRoomControlsContract: "scripts/check-chat-room-controls-contract.ts",
  chatSessionZdrContract: "scripts/check-chat-session-zdr-contract.ts",
  chatFirstRequestLayoutContract:
    "scripts/check-chat-first-request-layout-contract.ts",
  chatFirstSuccessQualityContract:
    "scripts/check-chat-first-success-quality-contract.ts",
  chatFirstResponseProofContract:
    "scripts/check-chat-first-response-proof-contract.ts",
  chatRetryCloseoutContract: "scripts/check-chat-retry-closeout-contract.ts",
  chatRequestLifecycleContract:
    "scripts/check-chat-request-lifecycle-contract.ts",
  chatStreamingResponseContract:
    "scripts/check-chat-streaming-response-contract.ts",
  chatUsageLedgerResultContract:
    "scripts/check-chat-usage-ledger-result-contract.ts",
  dashboardApiKeyChatHandoffContract:
    "scripts/check-dashboard-api-key-chat-handoff-contract.ts",
  dashboardProviderRuntimeSettingsContract:
    "scripts/check-dashboard-provider-runtime-settings-contract.ts",
  dashboardProviderRuntimeBrowserSmoke:
    "scripts/smoke/dashboard-provider-runtime.ts",
  chatFailureRecoveryContract:
    "scripts/check-chat-failure-recovery-contract.ts",
  workspaceBudgetsContract: "scripts/check-workspace-budgets-contract.ts",
  workspaceControlPlaneContract:
    "scripts/check-workspace-control-plane-contract.ts",
  chatRoute: "src/routes/chat.tsx",
  chatSidebar: "src/components/chat/ChatSidebar.tsx",
  useChatCompletion: "src/lib/chat/use-chat-completion.ts",
  useChatRooms: "src/lib/chat/use-chat-rooms.ts",
  emptyState: "src/components/chat/EmptyState.tsx",
  modelTabs: "src/components/chat/ModelTabs.tsx",
  composer: "src/components/chat/Composer.tsx",
  messageBubble: "src/components/chat/MessageBubble.tsx",
  chatRoomsRoute: "src/routes/api/chat/rooms.ts",
  chatRoomsServer: "src/lib/chat-rooms.server.ts",
  workspacesApi: "src/lib/workspaces-api.server.ts",
  workspacesServer: "src/lib/workspaces.server.ts",
  workspaceBudgetIntervalRoute:
    "src/routes/workspaces/$id/budgets/$interval.ts",
  workspaceBudgetsRoute: "src/routes/workspaces/$id/budgets.ts",
  chatRoomsMigration: "drizzle/0049_chat_rooms.sql",
  chatSupportEvidenceRoute: "src/routes/api/chat/support-evidence.ts",
  chatSupportEvidenceServer: "src/lib/chat-support-evidence.server.ts",
  styles: "src/styles.css",
  supportRoute: "src/routes/support.tsx",
};

const source = Object.fromEntries(
  Object.entries(files).map(([key, path]) => [key, readFileSync(path, "utf8")]),
) as Record<keyof typeof files, string>;
const failures: Array<string> = [];

function expect(condition: unknown, message: string) {
  if (!condition) {
    failures.push(message);
  }
}

function sourceSection(sourceText: string, start: string, end: string) {
  const startIndex = sourceText.indexOf(start);
  const endIndex = sourceText.indexOf(end, startIndex + start.length);

  return startIndex >= 0 && endIndex > startIndex
    ? sourceText.slice(startIndex, endIndex)
    : "";
}

expect(
  source.packageJson.includes('"automation:check"') &&
    source.packageJson.includes(
      "scripts/check-automation-heartbeat-contract.ts",
    ) &&
    source.packageJson.includes('"automation:manifest"') &&
    source.packageJson.includes(
      "scripts/build-automation-runtime-manifest.ts",
    ) &&
    source.packageJson.includes('"automation:work-order"') &&
    source.packageJson.includes("--work-order") &&
    source.packageJson.includes('"automation:work-order:parity"') &&
    source.packageJson.includes(
      "scripts/check-automation-work-order-parity.ts",
    ) &&
    source.packageJson.includes('"automation:operator-jsonl"') &&
    source.packageJson.includes("scripts/check-automation-operator-jsonl.ts") &&
    source.packageJson.includes('"automation:operator-dispatch"') &&
    source.packageJson.includes(
      "scripts/build-automation-operator-dispatch.ts",
    ) &&
    source.packageJson.includes('"automation:operator-dispatch-report"') &&
    source.packageJson.includes(
      "scripts/build-automation-operator-dispatch-report.ts",
    ) &&
    source.packageJson.includes('"automation:runtime-remediation-plan"') &&
    source.packageJson.includes(
      "scripts/check-automation-runtime-remediation-plan.ts",
    ) &&
    source.packageJson.includes('"automation:runtime-remediation-status"') &&
    source.packageJson.includes(
      "scripts/check-automation-runtime-remediation-status.ts",
    ) &&
    source.packageJson.includes(
      '"automation:runtime-remediation-status:update"',
    ) &&
    source.packageJson.includes(
      "scripts/update-automation-runtime-remediation-status.ts",
    ) &&
    source.packageJson.includes(
      '"automation:runtime-blocker-resolution-receipt"',
    ) &&
    source.packageJson.includes(
      "scripts/check-automation-runtime-blocker-resolution-receipt.ts",
    ) &&
    source.packageJson.includes(
      '"automation:operator-execution-status-overrides"',
    ) &&
    source.packageJson.includes(
      "scripts/check-automation-execution-status-overrides.ts",
    ) &&
    source.packageJson.includes(
      '"automation:operator-execution-status-overrides:update"',
    ) &&
    source.packageJson.includes(
      "scripts/update-automation-execution-status-overrides.ts",
    ) &&
    source.packageJson.includes('"automation:operator-execution-archive"') &&
    source.packageJson.includes(
      "scripts/check-automation-execution-archive.ts",
    ) &&
    source.packageJson.includes('"automation:preflight"') &&
    source.packageJson.includes(
      "scripts/check-automation-runtime-preflight.ts",
    ) &&
    source.packageJson.includes('"smoke:automation"') &&
    source.packageJson.includes("scripts/smoke/automation-heartbeat.ts") &&
    source.packageJson.includes('"smoke:support-closeout-reconciliation"') &&
    source.packageJson.includes(
      "scripts/smoke/support-closeout-reconciliation.ts --json",
    ) &&
    source.packageJson.includes('"smoke:support-closeout-http"') &&
    source.packageJson.includes(
      "scripts/smoke/support-closeout-http.ts --json",
    ) &&
    source.packageJson.includes('"smoke:support-closeout-browser"') &&
    source.packageJson.includes(
      "scripts/smoke/support-closeout-browser.mjs --json",
    ) &&
    source.packageJson.includes('"smoke:personal-first-success"') &&
    source.packageJson.includes(
      "scripts/smoke/personal-first-success.ts --json --allow-runtime-blockers",
    ) &&
    source.packageJson.includes('"smoke:personal-first-success:fixture"') &&
    source.packageJson.includes(
      "scripts/smoke/personal-first-success-controlled-provider.ts",
    ) &&
    source.packageJson.includes('"smoke:auth-google-login-browser"') &&
    source.packageJson.includes("scripts/smoke/auth-google-login-browser.ts") &&
    source.packageJson.includes('"smoke:chat-support-evidence"') &&
    source.packageJson.includes(
      "scripts/smoke/chat-support-evidence.ts --json",
    ),
  "package.json should expose automation:check, automation:manifest, automation:work-order:parity, automation:operator-jsonl, automation:operator-dispatch, automation:operator-dispatch-report, automation:runtime-remediation-plan, automation:runtime-remediation-status, automation:runtime-remediation-status:update, automation:runtime-blocker-resolution-receipt, automation:operator-execution-status-overrides, automation:operator-execution-status-overrides:update, automation:preflight, smoke:automation, smoke:support-closeout-reconciliation, smoke:support-closeout-http, smoke:support-closeout-browser, smoke:personal-first-success, smoke:auth-google-login-browser, and smoke:chat-support-evidence for heartbeat-ready verification.",
);

expect(
  source.heartbeatPrompt.includes("Core Bug And Runtime Heartbeat") &&
    source.heartbeatPrompt.includes(
      "15-minute-openrouter-parity-architect-sprint",
    ) &&
    source.heartbeatPrompt.includes("it is **paused** to conserve tokens") &&
    source.heartbeatPrompt.includes(
      "Production build, startup, health, readiness, and hosted-commit failures",
    ) &&
    source.heartbeatPrompt.includes(
      "Auth/session, workspace, API-key, provider request, usage, wallet, and ledger",
    ) &&
    source.heartbeatPrompt.includes(
      "Chat, Responses, Completions, and Embeddings contract regressions",
    ) &&
    source.heartbeatPrompt.includes(
      "It must not spend a cycle on catalog-count growth",
    ) &&
    source.heartbeatPrompt.includes(
      "Run the smallest executable gate that proves the fix",
    ) &&
    source.heartbeatPrompt.includes(
      "The handoff belongs in `docs/agents/current-state.md`",
    ) &&
    source.heartbeatPrompt.includes(
      "clearly separated from runtime-proven behavior",
    ),
  "The reviewed OpenRouter heartbeat intent should remain paused and scoped to executable core bugs, focused evidence, and truthful handoff records.",
);

expect(
  source.authGoogleLoginBrowserSmoke.includes(
    "auth_google_login_browser_smoke",
  ) &&
    source.authGoogleLoginBrowserSmoke.includes(
      "browser_renders_continue_with_google_button_when_frontend_enabled",
    ) &&
    source.authGoogleLoginBrowserSmoke.includes(
      "browser_google_button_targets_dashboard_callback",
    ) &&
    source.authGoogleLoginBrowserSmoke.includes(
      "browser_keeps_provider_token_boundary_clear",
    ) &&
    source.authGoogleLoginBrowserSmoke.includes(
      "OpenRouter Login/OAuth/API Keys",
    ),
  "auth Google login browser smoke should verify the /login Google entrypoint, callback handoff, and provider-token boundary.",
);

expect(
  source.automationManifest.includes(
    "/Users/chenya/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/bin/node",
  ) &&
    source.automationManifest.includes("node_modules/tsx/dist/cli.mjs") &&
    source.automationManifest.includes("node_modules/typescript/bin/tsc") &&
    !source.automationManifest.includes("./node_modules/.bin/tsx") &&
    !source.automationManifest.includes("./node_modules/.bin/tsc") &&
    !source.automationManifest.includes(
      '"node scripts/smoke/support-closeout-browser.mjs --json"',
    ) &&
    source.automationWorkOrderParity.includes("process.execPath") &&
    source.automationWorkOrderParity.includes(
      "node_modules/tsx/dist/cli.mjs",
    ) &&
    source.automationPreflight.includes("process.execPath") &&
    source.automationPreflight.includes("node_modules/vite/bin/vite.js") &&
    source.automationPreflight.includes('viteReadinessPath = "/api/status"') &&
    source.automationPreflight.includes('checkHttpGet("/support", 45_000)') &&
    source.automationPreflight.includes(
      "runtime_smokes_skipped_until_vite_serves_http",
    ),
  "automation manifest, work-order parity, and runtime preflight should use the bundled Node runtime directly and avoid cascading smoke failures when Vite listens but does not serve HTTP.",
);

expect(
  source.personalFirstSuccessSmoke.includes("personal_first_success_smoke") &&
    source.personalFirstSuccessSmoke.includes(
      '"openrouter-personal-first-success-smoke"',
    ) &&
    source.personalFirstSuccessSmoke.includes(
      "data-dashboard-api-key-acquisition-guide",
    ) &&
    source.personalFirstSuccessSmoke.includes("/api/onboarding/readiness") &&
    source.personalFirstSuccessSmoke.includes("/api/keys") &&
    source.personalFirstSuccessSmoke.includes("/v1/models") &&
    source.personalFirstSuccessSmoke.includes("/v1/chat/completions") &&
    source.personalFirstSuccessSmoke.includes("sk-agw") &&
    source.personalFirstSuccessSmoke.includes("allowRuntimeBlockers") &&
    source.automationPreflight.includes("personal_first_success_smoke") &&
    source.automationPreflight.includes("checkPersonalFirstSuccessSmoke") &&
    source.automationPreflight.includes(
      "rootCommands.personalFirstSuccessSmoke",
    ) &&
    source.automationPreflight.includes(
      "personal_first_success_controlled_provider_smoke",
    ) &&
    source.automationPreflight.includes(
      "checkPersonalFirstSuccessControlledProviderSmoke",
    ) &&
    source.automationPreflight.includes(
      "rootCommands.personalFirstSuccessControlledProviderSmoke",
    ) &&
    source.automationPreflight.includes("self_managed_checks_still_run") &&
    source.automationPreflight.includes(
      "checks.push(checkPersonalFirstSuccessControlledProviderSmoke());",
    ) &&
    source.personalFirstSuccessControlledProviderSmoke.includes(
      "scripts/smoke/fake-openai-provider.ts",
    ) &&
    source.personalFirstSuccessControlledProviderSmoke.includes(
      "--controlled-provider-fixture",
    ) &&
    source.personalFirstSuccessControlledProviderSmoke.includes(
      "OPENAI_BASE_URL",
    ) &&
    source.authKeyCodeExchangeFixture.includes(
      "auth_key_code_exchange_fixture",
    ) &&
    source.authKeyCodeExchangeFixture.includes("exchangeApiKeyAuthCode") &&
    source.authKeyCodeExchangeFixture.includes(
      "auth_code_replay_is_rejected",
    ) &&
    source.packageJson.includes("auth-key-code-exchange-fixture:check") &&
    source.runtimeSmokes.includes("Auth key code exchange DB fixture") &&
    source.runtimeSmokes.includes(
      "scripts/check-auth-key-code-exchange-fixture.ts",
    ) &&
    source.runtimeSmokes.includes("Personal first-success smoke") &&
    source.runtimeSmokes.includes("scripts/smoke/personal-first-success.ts") &&
    source.runtimeSmokes.includes("First success server facts fixture") &&
    source.runtimeSmokes.includes(
      "scripts/check-first-success-server-facts-fixture.ts",
    ) &&
    source.runtimeSmokes.includes(
      "backend generation metadata, activity aggregate, billing ledger, and API key status facts",
    ) &&
    source.runtimeSmokes.includes("requiresBaseUrl: false") &&
    source.runtimeSmokes.includes("const onlyFilters = readOnlyFilters") &&
    source.runtimeSmokes.includes(
      'const listChecks = cliArgs.includes("--list")',
    ) &&
    source.runtimeSmokes.includes("No runtime smoke checks matched --only") &&
    source.runtimeSmokes.includes("selectedRuntimeChecks") &&
    source.runtimeSmokes.includes("selection:") &&
    source.runtimeSmokes.includes("selected_count") &&
    source.runtimeSmokes.includes("total_available") &&
    source.packageJson.includes('"scripts:run"') &&
    source.packageJson.includes("node scripts/run-package-script.mjs") &&
    source.packageScriptRunner.includes("packageJson.scripts") &&
    source.packageScriptRunner.includes("spawnSync") &&
    source.packageScriptRunner.includes("splitShellLike") &&
    source.packageScriptRunner.includes("splitShellSequence") &&
    source.packageScriptRunner.includes("resolveCommand") &&
    source.packageScriptRunner.includes("process.execPath") &&
    source.packageScriptRunner.includes("node_modules/tsx/dist/cli.mjs") &&
    source.packageScriptRunner.includes("--list") &&
    source.packageJson.includes('"runtime-smokes:list"') &&
    source.packageJson.includes("scripts/check-runtime-smokes.ts --list") &&
    source.packageJson.includes('"runtime-smokes:first-success-path"') &&
    source.packageJson.includes(
      "scripts/check-runtime-smokes.ts --only auth-key-code-exchange,personal-first-success-controlled-provider,first-success-server-facts",
    ) &&
    source.packageJson.includes(
      '"runtime-smokes:first-success-server-facts"',
    ) &&
    source.packageJson.includes(
      "scripts/check-runtime-smokes.ts --only first-success-server-facts",
    ) &&
    source.packageJson.includes(
      '"runtime-smokes:first-success-controlled-provider"',
    ) &&
    source.packageJson.includes(
      "scripts/check-runtime-smokes.ts --only personal-first-success-controlled-provider",
    ) &&
    source.packageJson.includes("first-success-server-facts:check") &&
    source.checkContracts.includes("First success server facts fixture") &&
    source.checkContracts.includes(
      "scripts/check-first-success-server-facts-fixture.ts",
    ),
  "personal first-success smoke, server-facts fixture, and auth-code exchange fixture should verify Dashboard key acquisition, platform key creation, backend generation/activity/billing/key facts, auth-code DB exchange facts, /v1/models, /v1/chat/completions, runtime blocker classification, and runtime-smoke aggregation.",
);

expect(
  source.packageJson.includes('"dashboard-workspaces-control-plane:check"') &&
    source.packageJson.includes(
      "scripts/check-workspaces-home-contract.ts &&",
    ) &&
    source.packageJson.includes(
      "scripts/smoke/dashboard-settings-redirects.ts --json &&",
    ) &&
    source.packageJson.includes(
      "scripts/smoke/dashboard-hash-panels.ts --json &&",
    ) &&
    source.packageJson.includes('"smoke:dashboard-hash-panels"') &&
    source.dashboardHashPanelsSmoke.includes("dashboard_hash_panels_smoke") &&
    source.dashboardHashPanelsSmoke.includes('hash: "api-keys"') &&
    source.dashboardHashPanelsSmoke.includes('hash: "billing"') &&
    source.dashboardHashPanelsSmoke.includes('hash: "settings"') &&
    source.dashboardHashPanelsSmoke.includes('hash: "privacy"') &&
    source.dashboardHashPanelsSmoke.includes('hash: "preferences"') &&
    source.dashboardHashPanelsSmoke.includes('domId: "billing"') &&
    source.dashboardHashPanelsSmoke.includes("data-dashboard-api-keys-panel") &&
    source.dashboardHashPanelsSmoke.includes(
      "data-dashboard-billing-credits-panel",
    ) &&
    source.dashboardHashPanelsSmoke.includes("data-dashboard-settings-panel") &&
    source.dashboardHashPanelsSmoke.includes("data-dashboard-privacy-panel") &&
    source.dashboardHashPanelsSmoke.includes(
      "data-dashboard-preferences-panel",
    ) &&
    source.packageJson.includes(
      "scripts/check-dashboard-settings-preferences-contract.ts --json &&",
    ) &&
    source.packageJson.includes(
      "scripts/check-dashboard-provider-runtime-settings-contract.ts --json",
    ) &&
    source.packageScriptRunner.includes('char === "&" && next === "&"'),
  "Dashboard/Workspaces control-plane package gate should execute Workspaces home, Settings redirects smoke, Dashboard hash panel smoke, Settings/Preferences, and provider runtime settings contracts through the local package-script runner.",
);

expect(
  source.packageJson.includes('"dashboard-workspace-members-runtime:check"') &&
    source.packageJson.includes(
      "scripts/check-dashboard-workspace-members-contract.ts &&",
    ) &&
    source.packageJson.includes(
      "scripts/check-dashboard-workspace-members-fixture.ts &&",
    ) &&
    source.packageJson.includes(
      "scripts/smoke/dashboard-workspace-members-browser.ts &&",
    ) &&
    source.packageJson.includes(
      "scripts/check-workspace-members-backend-facts-contract.ts",
    ) &&
    source.packageJson.includes('"workspace-members-backend-facts:check"') &&
    source.checkContracts.includes(
      "Workspace members backend facts contract",
    ) &&
    source.dashboardWorkspaceMembersContract.includes(
      "Dashboard workspace members operation UI",
    ) &&
    source.dashboardWorkspaceMembersContract.includes(
      "inviteWorkspaceMember,",
    ) &&
    source.dashboardWorkspaceMembersContract.includes(
      "removeWorkspaceMember,",
    ) &&
    source.dashboardWorkspaceMembersContract.includes(
      "updateWorkspaceMemberRole,",
    ) &&
    source.dashboardWorkspaceMembersContract.includes(
      "cancelWorkspaceInvite,",
    ) &&
    source.dashboardWorkspaceMembersFixture.includes(
      "dashboard_workspace_members_fixture",
    ) &&
    source.dashboardWorkspaceMembersFixture.includes(
      "invite_existing_member",
    ) &&
    source.dashboardWorkspaceMembersFixture.includes("cancel_invite") &&
    source.dashboardWorkspaceMembersBrowserSmoke.includes(
      "dashboard_workspace_members_browser_smoke",
    ) &&
    source.dashboardWorkspaceMembersBrowserSmoke.includes(
      "browser_invite_existing_member_adds_row_and_status",
    ) &&
    source.dashboardWorkspaceMembersBrowserSmoke.includes(
      "browser_invite_new_member_creates_pending_invite_link",
    ) &&
    source.dashboardWorkspaceMembersBrowserSmoke.includes(
      "browser_role_change_updates_member_row",
    ) &&
    source.dashboardWorkspaceMembersBrowserSmoke.includes(
      "browser_remove_member_deletes_non_owner_row",
    ) &&
    source.dashboardWorkspaceMembersBrowserSmoke.includes(
      "browser_cancel_invite_removes_pending_invite_row",
    ) &&
    source.workspaceMembersBackendFactsContract.includes(
      "workspace members backend active-key blocker",
    ) &&
    source.workspaceMembersBackendFactsContract.includes(
      "activeWorkspaceApiKeys",
    ) &&
    source.workspaceMembersBackendFactsContract.includes(
      "eq(apiKey.workspaceId, existing.id)",
    ) &&
    source.workspaceMembersBackendFactsContract.includes(
      "isNull(apiKey.disabledAt)",
    ) &&
    source.workspaceMembersBackendFactsContract.includes(
      "isNull(apiKey.revokedAt)",
    ) &&
    source.workspacesServer.includes("activeWorkspaceApiKeys") &&
    source.workspacesServer.includes(
      "Workspace members with active API keys cannot be removed.",
    ) &&
    source.openapiContract.includes(
      "members with active workspace API keys must delete or disable those keys before removal",
    ),
  "Dashboard workspace members runtime gate should bundle contract, fixture, browser smoke, and backend active-API-key removal blocker coverage for invite, role update, remove, cancel, owner guards, and /dashboard#members canonical recovery.",
);

expect(
  source.packageJson.includes('"openapi-management-offset-nullable:check"') &&
    source.packageJson.includes(
      "scripts/check-openapi-management-offset-nullable-contract.ts",
    ) &&
    source.checkContracts.includes(
      "OpenAPI management offset nullable contract",
    ) &&
    source.openapiManagementOffsetNullableContract.includes(
      "OpenAPI management offset nullable contract",
    ) &&
    source.openapiManagementOffsetNullableContract.includes("'/workspaces'") &&
    source.openapiManagementOffsetNullableContract.includes("'/keys'") &&
    source.openapiManagementOffsetNullableContract.includes(
      "'/observability/destinations'",
    ) &&
    source.openapiManagementOffsetNullableContract.includes(
      "offset.schema?.type !== 'integer'",
    ) &&
    source.openapiManagementOffsetNullableContract.includes(
      "offset.schema.nullable !== true",
    ) &&
    source.openapiContract.includes('type: "integer",') &&
    source.openapiContract.includes("nullable: true,") &&
    !source.openapiContract.includes(
      'queryParam("offset", "Number of records to skip for pagination.", {\n      type: ["integer", "null"]',
    ),
  "OpenAPI management offset nullable gate should keep workspace, key, guardrail, BYOK, observability, and organization list offsets aligned to OpenRouter's nullable integer parameter shape.",
);

expect(
  source.chatSupportEvidenceRoute.includes("/api/chat/support-evidence") &&
    source.chatSupportEvidenceServer.includes(
      "recordChatSupportEvidenceForRequest",
    ) &&
    source.chatSupportEvidenceServer.includes(
      "chat_support_evidence_receipt",
    ) &&
    source.chatSupportEvidenceServer.includes(
      "stores_prompt_or_response_content",
    ) &&
    source.useChatCompletion.includes("submitChatSupportEvidence") &&
    source.chatRoute.includes("data-chat-support-evidence") &&
    source.openapiContract.includes("/api/chat/support-evidence") &&
    source.openapiCheck.includes("/api/chat/support-evidence") &&
    source.chatSupportEvidenceSmoke.includes("chat_support_evidence_smoke") &&
    source.chatSupportEvidenceSmoke.includes(
      "openrouter-chat-support-evidence-smoke.json",
    ) &&
    source.automationPreflight.includes("chat_support_evidence_smoke") &&
    source.automationPreflight.includes("checkChatSupportEvidenceSmoke") &&
    source.automationPreflight.includes(
      "rootCommands.chatSupportEvidenceSmoke",
    ) &&
    source.runtimeSmokes.includes("Chat support evidence smoke") &&
    source.runtimeSmokes.includes("scripts/smoke/chat-support-evidence.ts"),
  "Chat support evidence should persist redacted first-success/failure receipts through /api/chat/support-evidence, render support status in Chat, publish OpenAPI, and run smoke/preflight runtime gates.",
);

expect(
  source.chatRoomsRoute.includes("/api/chat/rooms") &&
    source.chatRoomsServer.includes("syncChatRoomsForRequest") &&
    source.chatRoomsServer.includes("stores_api_keys: false") &&
    source.chatRoomsMigration.includes(
      'CREATE TABLE IF NOT EXISTS "chat_room"',
    ) &&
    source.schema.includes("export const chatRoom") &&
    source.useChatRooms.includes("hydrateServerRooms") &&
    source.chatSidebar.includes("data-chat-room-server-sync") &&
    source.chatSidebar.includes("data-chat-room-rename") &&
    source.chatSidebar.includes("data-chat-room-delete") &&
    source.chatSidebar.includes("data-chat-room-title-input") &&
    source.chatRoomControlsContract.includes("chat_room_controls_contract") &&
    source.openapiContract.includes("/api/chat/rooms") &&
    source.openapiCheck.includes("/api/chat/rooms") &&
    source.chatRoomsSyncSmoke.includes("chat_rooms_sync_smoke") &&
    source.chatRoomsSyncSmoke.includes(
      "openrouter-chat-rooms-sync-smoke.json",
    ) &&
    source.automationPreflight.includes("chat_rooms_sync_smoke") &&
    source.automationPreflight.includes("checkChatRoomsSyncSmoke") &&
    source.automationPreflight.includes("checkChatRoomControlsContract") &&
    source.automationPreflight.includes("rootCommands.chatRoomsSyncSmoke") &&
    source.runtimeSmokes.includes("Chat rooms sync smoke") &&
    source.checkContracts.includes("Chat room controls contract") &&
    source.runtimeSmokes.includes("scripts/smoke/chat-rooms-sync.ts"),
  "Chat room controls should persist signed-in account rooms through /api/chat/rooms, render account-sync status plus rename/delete controls, publish OpenAPI, and run static/preflight/runtime gates.",
);

expect(
  source.chatSessionZdrContract.includes("Chat session ZDR contract passed.") &&
    source.chatSessionZdrContract.includes('role="switch"') &&
    source.chatSessionZdrContract.includes("provider.data_collection=deny") &&
    source.checkContracts.includes("Chat session ZDR contract") &&
    source.checkContracts.includes("scripts/check-chat-session-zdr-contract.ts") &&
    source.automationPreflight.includes("checkChatSessionZdrContract") &&
    source.automationPreflight.includes("chat_session_zdr_contract") &&
    source.automationPreflight.includes("rootCommands.chatSessionZdrContract"),
  "Chat session ZDR should remain a fail-closed standalone contract in the contract aggregate and automation runtime preflight.",
);

expect(
  source.emptyState.includes("data-chat-empty-state") &&
    source.modelTabs.includes('data-chat-add-model-tab="true"') &&
    source.modelTabs.includes("onClick={onAdd}") &&
    source.chatRoute.includes("onAdd={() => {") &&
    source.chatRoute.includes("setIsModelPickerOpen((current) => !current)") &&
    source.chatRoute.includes("open={isModelPickerOpen}") &&
    source.chatRoute.includes("addModelToRoom(modelId, freeModelsOnly)") &&
    source.emptyState.includes("data-chat-category-card") &&
    source.chatRoute.includes("data-chat-composer-request-strip") &&
    source.styles.includes(".chat-launch-panel") &&
    source.styles.includes(".chat-composer-request-strip") &&
    source.i18n.includes("chat.launchTitle") &&
    source.i18n.includes("创建平台 Key") &&
    source.chatFirstRequestLayoutContract.includes(
      "chat_first_request_layout_contract",
    ) &&
    source.automationPreflight.includes(
      "checkChatFirstRequestLayoutContract",
    ) &&
    source.checkContracts.includes("Chat first-request layout contract"),
  "Chat first-request layout should give personal users a clear /chat path for selecting models, creating or pasting AI Gateway platform keys, seeing /v1/chat/completions, and starting a real model request.",
);

expect(
  source.chatRoute.includes("data-chat-session-readiness") &&
    source.emptyState.includes("data-chat-prompt-suggestion") &&
    source.chatRoute.includes("data-chat-composer") &&
    source.messageBubble.includes("formatChatTimestamp") &&
    source.styles.includes(".chat-session-readiness") &&
    source.styles.includes(".chat-first-request-steps") &&
    source.styles.includes("width: fit-content") &&
    source.i18n.includes("chat.platformKeyRule") &&
    source.i18n.includes("内部推理凭据始终保留在服务端") &&
    source.chatFirstSuccessQualityContract.includes(
      "chat_first_success_quality_contract",
    ) &&
    source.automationPreflight.includes(
      "checkChatFirstSuccessQualityContract",
    ) &&
    source.checkContracts.includes("Chat first-success quality contract"),
  "Chat first-success quality should make the signed-in normal-user path understandable with session readiness, visible first-request steps, explicit server-session guidance, readable message bubbles, and automation coverage.",
);

expect(
  source.chatRoute.includes("data-chat-first-response-proof") &&
    source.chatRoute.includes("data-chat-first-response-proof-diagnostics") &&
    source.useChatCompletion.includes("first_response_status: 'success'") &&
    source.useChatCompletion.includes("first_response_status: 'blocked'") &&
    source.chatRoute.includes("provider_runtime_status") &&
    source.chatRoute.includes("provider_blocker_code") &&
    source.styles.includes(".chat-first-response-proof") &&
    source.i18n.includes("chat.firstResponseProofTitle") &&
    source.chatFirstResponseProofContract.includes(
      "chat_first_response_proof_contract",
    ) &&
    source.automationPreflight.includes(
      "checkChatFirstResponseProofContract",
    ) &&
    source.checkContracts.includes("Chat first-response proof contract"),
  "Chat first-response proof should make the first real model reply or runtime blocker legible to normal users, support, and operators.",
);

expect(
  source.chatRoute.includes("data-chat-failure-retry-first-request") &&
    source.composer.includes("data-chat-composer-retry-first-request") &&
    source.useChatCompletion.includes("type ChatRetryRequestContext") &&
    source.useChatCompletion.includes("reuseLastUserMessage: true") &&
    source.useChatCompletion.includes("findLastUserPrompt") &&
    source.chatSupportEvidenceServer.includes("retry_available?: unknown") &&
    source.chatSupportEvidenceServer.includes("retry_resolved_failure_code") &&
    source.styles.includes(".chat-retry-button") &&
    source.i18n.includes("chat.failureAction.retryFirstRequest") &&
    source.chatRetryCloseoutContract.includes("chat_retry_closeout_contract") &&
    source.automationPreflight.includes("checkChatRetryCloseoutContract") &&
    source.checkContracts.includes("Chat retry closeout contract"),
  "Chat retry closeout should let a normal user retry the blocked first request in the same room, preserve message history without duplicating the user prompt, and record retry support evidence.",
);

expect(
  source.chatRoute.includes("data-chat-request-lifecycle") &&
    source.chatRoute.includes("data-chat-request-stop") &&
    source.chatRoute.includes("type ChatRequestLifecycle") &&
    source.useChatCompletion.includes("requestAbortControllerRef") &&
    source.useChatCompletion.includes("signal: requestController.signal") &&
    source.useChatCompletion.includes("request_cancelled: cancelled") &&
    source.chatSupportEvidenceServer.includes(
      "request_lifecycle_status?: unknown",
    ) &&
    source.chatSupportEvidenceServer.includes("readRequestLifecycleStatus") &&
    source.styles.includes(".chat-request-lifecycle") &&
    source.i18n.includes("chat.requestLifecycleTitle") &&
    source.chatRequestLifecycleContract.includes(
      "chat_request_lifecycle_contract",
    ) &&
    source.automationPreflight.includes("checkChatRequestLifecycleContract") &&
    source.checkContracts.includes("Chat request lifecycle contract"),
  "Chat request lifecycle should make /v1/chat/completions progress, elapsed time, cancellation, and lifecycle support evidence visible to normal users and operators.",
);

expect(
  source.useChatCompletion.includes("type ChatCompletionStreamChunk") &&
    source.useChatCompletion.includes("stream: true") &&
    source.useChatCompletion.includes("stream_options") &&
    source.useChatCompletion.includes("readChatCompletionStream(response") &&
    source.useChatCompletion.includes("effectiveUpdatePhase('streaming')") &&
    source.useChatCompletion.includes("response_streamed: true") &&
    source.useChatCompletion.includes(
      "stream_chunk_count: streamResult.chunk_count",
    ) &&
    source.chatSupportEvidenceServer.includes("response_streamed?: unknown") &&
    source.chatSupportEvidenceServer.includes("stream_chunk_count?: unknown") &&
    source.i18n.includes("chat.assistantStreaming") &&
    source.chatStreamingResponseContract.includes(
      "chat_streaming_response_contract",
    ) &&
    source.automationPreflight.includes("checkChatStreamingResponseContract") &&
    source.checkContracts.includes("Chat streaming response contract"),
  "Chat streaming response should make /v1/chat/completions stream:true replies appear incrementally, preserve lifecycle progress, and record streaming support evidence.",
);

expect(
  source.chatRoute.includes("type ChatUsageLedgerResult") &&
    source.chatRoute.includes("data-chat-usage-ledger-result") &&
    source.chatRoute.includes("chat_usage_ledger_result") &&
    source.useChatCompletion.includes("createChatUsageLedgerResult") &&
    source.useChatCompletion.includes("summarizeChatUsage") &&
    source.chatRoute.includes("support_action_log_href") &&
    source.i18n.includes("chat.usageLedgerTitle") &&
    source.styles.includes(".chat-usage-ledger-result") &&
    source.chatUsageLedgerResultContract.includes(
      "chat_usage_ledger_result_contract",
    ) &&
    source.automationPreflight.includes("checkChatUsageLedgerResultContract") &&
    source.checkContracts.includes("Chat usage ledger result contract"),
  "Chat usage ledger result should make successful Chat replies show usage tokens, billing ledger status, activity/billing links, support receipt links, and a redacted copy packet.",
);

expect(
  source.dashboardRoute.includes(
    "data-dashboard-api-key-chat-handoff-confirmation",
  ) &&
    source.dashboardRoute.includes(
      "data-dashboard-api-key-chat-handoff-primary",
    ) &&
    source.dashboardRoute.includes(
      'handoff_secret_storage: "server_session"',
    ) &&
    source.dashboardRoute.includes('key_source: "ai_gateway_server_session"') &&
    source.chatRoute.includes("data-chat-dashboard-handoff-readiness") &&
    source.chatRoute.includes("key_last4?: string | null") &&
    source.i18n.includes("dashboard.createKeyChatHandoffTitle") &&
    source.i18n.includes("chat.dashboardHandoffPlatformKey") &&
    source.styles.includes(".dashboard-api-key-chat-handoff-confirmation") &&
    source.styles.includes(".chat-dashboard-handoff-readiness") &&
    source.dashboardApiKeyChatHandoffContract.includes(
      "dashboard_api_key_chat_handoff_contract",
    ) &&
    source.automationPreflight.includes(
      "checkDashboardApiKeyChatHandoffContract",
    ) &&
    source.checkContracts.includes("Dashboard API key Chat handoff contract"),
  "Dashboard API key Chat handoff should make the post-registration key acquisition path visible while Chat authenticates with a server-side signed-in session and never receives the plaintext API key.",
);

expect(
  source.dashboardRoute.includes("data-dashboard-provider-runtime-settings") &&
    source.dashboardRoute.includes(
      "data-dashboard-provider-runtime-checklist",
    ) &&
    source.dashboardRoute.includes(
      "data-dashboard-provider-runtime-preflight",
    ) &&
    source.dashboardRoute.includes("dashboardProviderRuntimeEnv") &&
    source.dashboardRoute.includes("buildDashboardProviderRuntimeSettings") &&
    source.dashboardRoute.includes("/api/providers/preflight?provider=") &&
    source.chatRoute.includes("data-chat-provider-runtime-repair-primary") &&
    source.useChatCompletion.includes("/dashboard#providers") &&
    source.i18n.includes("dashboard.providerRuntimeChecklistBody") &&
    source.styles.includes(".dashboard-provider-runtime-settings") &&
    source.styles.includes(".dashboard-provider-runtime-row") &&
    source.dashboardProviderRuntimeSettingsContract.includes(
      "dashboard_provider_runtime_settings_contract",
    ) &&
    source.dashboardProviderRuntimeBrowserSmoke.includes(
      "dashboard_provider_runtime_browser_smoke",
    ) &&
    source.dashboardProviderRuntimeBrowserSmoke.includes(
      "data-dashboard-provider-runtime-settings",
    ) &&
    source.dashboardProviderRuntimeBrowserSmoke.includes(
      "/api/providers/preflight?provider=openai",
    ) &&
    source.packageJson.includes("smoke:dashboard-provider-runtime") &&
    source.automationPreflight.includes(
      "checkDashboardProviderRuntimeSettingsContract",
    ) &&
    source.automationPreflight.includes(
      "checkDashboardProviderRuntimeBrowserSmoke",
    ) &&
    source.checkContracts.includes(
      "Dashboard provider runtime settings contract",
    ) &&
    source.runtimeSmokes.includes("Dashboard provider runtime browser smoke") &&
    source.runtimeSmokes.includes(
      "scripts/smoke/dashboard-provider-runtime.ts",
    ),
  "Dashboard provider runtime settings should turn /dashboard#providers into an actionable Chat repair target with env names, BYOK vault counts, provider preflight links, Playground handoff, bilingual guidance, and automation coverage.",
);

expect(
  source.chatRoute.includes("data-chat-failure-diagnostics") &&
    source.chatRoute.includes("data-chat-failure-primary-action") &&
    source.chatRoute.includes("data-chat-failure-refresh-provider") &&
    source.chatRoute.includes("failurePrimaryAction") &&
    source.chatRoute.includes("lastSupportReceipt?.action_log_id") &&
    source.styles.includes(".chat-failure-recovery-header") &&
    source.i18n.includes("chat.failurePrimaryAction.api_key_invalid") &&
    source.i18n.includes("chat.failureAction.refreshProvider") &&
    source.chatFailureRecoveryContract.includes(
      "chat_failure_recovery_contract",
    ) &&
    source.automationPreflight.includes("checkChatFailureRecoveryContract") &&
    source.checkContracts.includes("Chat failure recovery contract"),
  "Chat failure recovery should turn failed /v1/chat/completions attempts into scannable diagnostics with provider preflight refresh, platform-key/model-scope actions, support receipt evidence, and copyable recovery packets.",
);

expect(
  source.workspacesServer.includes("OpenRouterWorkspaceBudget") &&
    source.workspacesServer.includes("listOpenRouterWorkspaceBudgetsForUser") &&
    source.workspacesServer.includes(
      "upsertOpenRouterWorkspaceBudgetForUser",
    ) &&
    source.workspacesServer.includes(
      "deleteOpenRouterWorkspaceBudgetForUser",
    ) &&
    source.workspacesServer.includes("WORKSPACE_BUDGET_INTERVALS") &&
    source.workspacesServer.includes(
      "enforced_intervals: WORKSPACE_BUDGET_INTERVALS",
    ) &&
    source.workspacesApi.includes(
      "handleOpenRouterWorkspaceBudgetsListRequest",
    ) &&
    source.workspacesApi.includes(
      "handleOpenRouterWorkspaceBudgetUpsertRequest",
    ) &&
    source.workspacesApi.includes(
      "handleOpenRouterWorkspaceBudgetDeleteRequest",
    ) &&
    source.workspacesApi.includes("requireWorkspaceManagementKey(request)") &&
    source.workspaceBudgetsRoute.includes("/workspaces/$id/budgets") &&
    source.workspaceBudgetIntervalRoute.includes(
      "/workspaces/$id/budgets/$interval",
    ) &&
    source.openapiContract.includes("/workspaces/{id}/budgets") &&
    source.openapiContract.includes("workspaceBudgetSchema") &&
    source.workspaceBudgetsContract.includes("workspace_budgets_contract") &&
    source.packageJson.includes("workspace-budgets:check") &&
    source.automationPreflight.includes("checkWorkspaceBudgetsContract") &&
    source.checkContracts.includes("Workspace budgets contract"),
  "Workspace budgets should expose OpenRouter-compatible management-key list/upsert/delete APIs, document them in OpenAPI, and keep heartbeat/runtime contract coverage.",
);

expect(
  source.workspaceControlPlaneContract.includes(
    "workspace_control_plane_contract",
  ) &&
    source.workspaceControlPlaneContract.includes(
      "authenticated_dashboard_smoke_runs_control_plane_helpers",
    ) &&
    source.packageJson.includes("workspace-control-plane:check") &&
    source.automationPreflight.includes("checkWorkspaceControlPlaneContract") &&
    source.automationPreflight.includes("workspace_control_plane_contract") &&
    source.checkContracts.includes("Workspace control-plane contract"),
  "Workspace control-plane contract should keep BYOK, guardrails, and observability lifecycle smokes visible in package scripts, contract aggregation, heartbeat coverage, and runtime preflight.",
);

expect(
  source.apiKeysRoute.includes("buildApiKeyCreateSuccessResponse") &&
    source.apiKeysRoute.includes("buildApiKeysReadinessResponse") &&
    source.apiKeysRoute.includes("buildApiKeyCreateAuthenticatedSmokePlan") &&
    source.apiKeysRoute.includes("dashboard_api_key_create_success") &&
    source.apiKeysRoute.includes(
      "dashboard_api_key_create_authenticated_smoke_plan",
    ) &&
    source.apiKeysRoute.includes("create_contract") &&
    source.apiKeysRoute.includes("production_readiness_gate") &&
    source.apiKeysRoute.includes(
      "dashboard_api_key_production_readiness_gate",
    ) &&
    source.apiKeysRoute.includes("buildApiKeyAutomationExecutionPolicy") &&
    source.apiKeyAutomationExecutionPolicy.includes(
      "dashboard_api_key_automation_execution_policy",
    ) &&
    source.apiKeyAutomationExecutionPolicy.includes(
      "automated_execution_allowed",
    ) &&
    source.apiKeyAutomationExecutionPolicy.includes(
      "requires_explicit_operator_authorization",
    ) &&
    source.apiKeyAutomationExecutionPolicy.includes("provider_models_probe") &&
    source.apiKeyAutomationExecutionPolicy.includes(
      "provider_chat_completion",
    ) &&
    source.apiKeysRoute.includes(
      "dashboard_api_key_production_preflight_item",
    ) &&
    source.apiKeysRoute.includes(
      "dashboard_api_key_production_preflight_summary",
    ) &&
    source.apiKeysRoute.includes("launch_blocker_codes") &&
    source.apiKeysRoute.includes("preflight_items") &&
    source.apiKeysRoute.includes("preflight_summary") &&
    source.apiKeysRoute.includes("production_launch_allowed_now") &&
    source.apiKeysRoute.includes("models_probe_pending") &&
    source.apiKeysRoute.includes("models_probe_operator_packet") &&
    source.apiKeysRoute.includes(
      "dashboard_api_key_models_probe_operator_packet",
    ) &&
    source.apiKeysRoute.includes("acceptance_checks") &&
    source.apiKeysRoute.includes("limit_controls_review") &&
    source.apiKeysRoute.includes("limit_risk_review_required") &&
    source.apiKeysRoute.includes("record_api_key_limit_readiness_review") &&
    source.apiKeysRoute.includes("authenticated_smoke") &&
    source.apiKeysRoute.includes("smoke_plan_object") &&
    source.apiKeysRoute.includes("forbidden_created_key_fields") &&
    source.apiKeysRoute.includes("forbidden_probe_receipt_fields") &&
    source.apiKeysRoute.includes("expected_success_object") &&
    source.apiKeysRoute.includes("create_success_contract_required") &&
    source.apiKeysRoute.includes("models_probe_required_after_create") &&
    source.apiKeysRoute.includes("safe_created_key_fields") &&
    source.apiKeysRoute.includes("created_key") &&
    source.apiKeysRoute.includes("models_probe_required") &&
    source.apiKeysRoute.includes("models_probe_failure_request") &&
    source.apiKeysRoute.includes("record_api_key_models_probe_failure") &&
    source.apiKeysRoute.includes("probe_receipt_required_object") &&
    source.apiKeysRoute.includes("verification_endpoint") &&
    source.apiKeysRoute.includes("/v1/models") &&
    source.apiKeysRoute.includes("support_ticket_endpoint") &&
    source.apiKeysRoute.includes("/api/billing/support-tickets"),
  "Dashboard API key creation should expose a stable create-success envelope with safe created_key metadata, authenticated smoke plan, an explicit no-automation execution boundary, models probe readiness, and support handoff.",
);

const apiKeyAutomationPolicySchemaSource = sourceSection(
  source.openapiContract,
  "const dashboardApiKeyAutomationExecutionPolicySchema",
  "const dashboardApiKeysReadinessSchema",
);
const automationNextInputSchemaSource = sourceSection(
  source.openapiContract,
  "const billingSupportAutomationNextInputSchema",
  "const automationRuntimeBlockerTaxonomySchema",
);
const automationWorkOrderSchemaSource = sourceSection(
  source.openapiContract,
  "const automationWorkOrderSchema",
  "const automationOperatorRemediationReviewEvidenceSchema",
);
const exactRestrictedActions = [
  "create_api_key",
  "provider_models_probe",
  "provider_chat_completion",
  "record_smoke_evidence",
];

expect(
  apiKeyAutomationPolicySchemaSource.includes("additionalProperties: false") &&
    apiKeyAutomationPolicySchemaSource.includes("enum: [false]") &&
    apiKeyAutomationPolicySchemaSource.includes("enum: [true]") &&
    apiKeyAutomationPolicySchemaSource.includes("minItems: 4") &&
    apiKeyAutomationPolicySchemaSource.includes("maxItems: 4") &&
    apiKeyAutomationPolicySchemaSource.includes("uniqueItems: true") &&
    exactRestrictedActions.every(
      (action) =>
        apiKeyAutomationPolicySchemaSource.match(
          new RegExp(`\\"${action}\\"`, "g"),
        )?.length === 1,
    ) &&
    [automationNextInputSchemaSource, automationWorkOrderSchemaSource].every(
      (schemaSource) =>
        schemaSource.match(/"api_key_automation_execution_policy"/g)
          ?.length === 1 &&
        schemaSource.includes(
          "api_key_automation_execution_policy:\n      dashboardApiKeyAutomationExecutionPolicySchema",
        ),
    ),
  "Automation next-input and work-order OpenAPI handoffs should require the same exact closed API-key automation execution policy.",
);

expect(
  source.dashboardRoute.includes("onSubmitNewKeyAuthenticatedSmokeResult") &&
    source.dashboardRoute.includes("buildApiKeyAuthenticatedSmokeResult") &&
    source.dashboardRoute.includes(
      "record_api_key_authenticated_smoke_result",
    ) &&
    source.dashboardRoute.includes("smoke_result: smokeResult") &&
    source.dashboardRoute.includes(
      "dashboard_api_key_create_authenticated_smoke_result",
    ) &&
    source.dashboardRoute.includes(
      "dashboard.createKeyReceiptSmokeSupportSubmit",
    ),
  "Dashboard should submit the full authenticated API key create smoke result to Support without sending the one-time plaintext key.",
);

expect(
  source.dashboardRoute.includes("production_readiness_gate") &&
    source.dashboardRoute.includes("displayedApiKeyProductionReadinessGate") &&
    source.dashboardRoute.includes(
      "buildDashboardApiKeyProductionReadinessGate",
    ) &&
    source.dashboardRoute.includes(
      "data-dashboard-api-key-production-readiness-gate",
    ) &&
    source.dashboardRoute.includes(
      "dashboard_api_key_production_readiness_gate",
    ) &&
    source.dashboardRoute.includes(
      "dashboard_api_key_production_preflight_item",
    ) &&
    source.dashboardRoute.includes(
      "dashboard_api_key_production_preflight_summary",
    ) &&
    source.dashboardRoute.includes(
      "data-dashboard-api-key-production-preflight",
    ) &&
    source.dashboardRoute.includes(
      "data-dashboard-api-key-production-preflight-item",
    ) &&
    source.dashboardRoute.includes(
      "data-dashboard-api-key-production-launch-blockers",
    ) &&
    source.dashboardRoute.includes("launch_blocker_codes") &&
    source.dashboardRoute.includes("preflight_items") &&
    source.dashboardRoute.includes("preflight_summary") &&
    source.dashboardRoute.includes("production_launch_allowed_now") &&
    source.dashboardRoute.includes("models_probe_operator_packet") &&
    source.dashboardRoute.includes(
      "data-dashboard-api-key-models-probe-operator-packet",
    ) &&
    source.dashboardRoute.includes(
      "data-dashboard-api-key-models-probe-operator-packet-body",
    ) &&
    source.dashboardRoute.includes("readiness_review_request") &&
    source.dashboardRoute.includes("readinessReviewRequest.endpoint") &&
    source.dashboardRoute.includes("readinessReviewBodyTemplate") &&
    source.dashboardRoute.includes("limit_risk_review_required") &&
    source.dashboardRoute.includes("models_probe_required_after_create") &&
    source.i18n.includes('"dashboard.apiKeyProductionReadinessGate"') &&
    source.i18n.includes('"dashboard.apiKeyProductionReadinessReady"') &&
    source.i18n.includes('"dashboard.apiKeyProductionReadinessReviewRequired"'),
  "Dashboard should render the API-key production_readiness_gate preflight blockers and use its readiness_review_request for Support handoff.",
);

expect(
  source.supportApi.includes("record_api_key_models_probe_failure") &&
    source.supportApi.includes("record_api_key_authenticated_smoke_result") &&
    source.supportApi.includes("record_api_key_limit_readiness_review") &&
    source.supportApi.includes("buildApiKeyModelsProbeFailureSupportReceipt") &&
    source.supportApi.includes(
      "buildApiKeyAuthenticatedSmokeResultSupportReceipt",
    ) &&
    source.supportApi.includes(
      "buildApiKeyLimitReadinessReviewSupportReceipt",
    ) &&
    source.supportApi.includes("sanitizeApiKeyAuthenticatedSmokeResult") &&
    source.supportApi.includes("sanitizeApiKeyModelsProbeReceipt") &&
    source.supportApi.includes(
      "billing_support_api_key_models_probe_plaintext_key_policy",
    ) &&
    source.supportApi.includes(
      "billing_support_api_key_authenticated_smoke_plaintext_key_policy",
    ) &&
    source.supportApi.includes(
      "billing_support_api_key_models_probe_receipt_sanitization",
    ) &&
    source.supportApi.includes(
      "billing_support_api_key_authenticated_smoke_result_sanitization",
    ) &&
    source.supportApi.includes("plaintext_key_allowed") &&
    source.supportApi.includes("receipt_must_omit_fields") &&
    source.supportApi.includes("redacted_fields") &&
    source.supportApi.includes("redacted_field_paths") &&
    source.supportApi.includes("retained_fields") &&
    source.supportApi.includes("probe_closeout_action") &&
    source.supportApi.includes("smoke_closeout_action") &&
    source.supportApi.includes("limit_readiness_closeout_action") &&
    source.supportApi.includes("api_key_authenticated_smoke") &&
    source.supportApi.includes("api_key_models_probe_failure") &&
    source.supportApi.includes("api_key_limit_readiness_review"),
  "Support API key models probe and authenticated smoke intakes should sanitize receipts, document plaintext-key policy, and produce closeout-ready support evidence.",
);

expect(
  source.supportRoute.includes(
    "SupportApiKeyAuthenticatedSmokeCloseoutBoard",
  ) &&
    source.supportRoute.includes(
      "support-api-key-authenticated-smoke-closeout-controls",
    ) &&
    source.supportRoute.includes("buildApiKeyAuthenticatedSmokeCloseoutHref") &&
    source.supportRoute.includes("readApiKeyAuthenticatedSmokeCloseoutRows") &&
    source.supportRoute.includes("api_key_authenticated_smoke") &&
    source.supportRoute.includes("smoke_result_sanitization") &&
    source.supportRoute.includes("redacted_field_paths") &&
    source.supportRoute.includes("redactionStatus") &&
    source.supportRoute.includes(
      "support.apiKeyAuthenticatedSmokeCloseoutRedactedQueue",
    ) &&
    source.supportRoute.includes(
      "support.apiKeyAuthenticatedSmokeCloseoutCleanQueue",
    ) &&
    source.supportRoute.includes(
      "data-api-key-authenticated-smoke-closeout-submit",
    ),
  "Support page should let operators load authenticated API key smoke action-log receipts and submit guarded closeout actions without hand-copying JSON.",
);

expect(
  source.supportRoute.includes("SupportApiKeyLimitReadinessDispatchBoard") &&
    source.supportRoute.includes(
      "support-api-key-limit-readiness-dispatch-controls",
    ) &&
    source.supportRoute.includes(
      "data-api-key-limit-readiness-dispatch-load",
    ) &&
    source.supportRoute.includes(
      'data-api-key-limit-readiness-dispatch-submit="dispatch_limit_readiness_remediation"',
    ) &&
    source.supportRoute.includes("buildApiKeyLimitReadinessReviewHref") &&
    source.supportRoute.includes("readApiKeyLimitReadinessDispatchPack") &&
    source.supportRoute.includes("readApiKeyLimitReadinessDispatchReceipt") &&
    source.supportRoute.includes("support-action-log-limit-readiness-review") &&
    source.supportRoute.includes(
      "api_key_limit_readiness_remediation_dispatch",
    ) &&
    source.supportRoute.includes("supportActionLog.closeout_href") &&
    source.i18n.includes('"support.apiKeyLimitReadinessDispatchTitle"') &&
    source.i18n.includes('"support.apiKeyLimitReadinessDispatchResult"'),
  "Support page should expose an operator-ready API key limit readiness dispatch console for persisted remediation-dispatch receipts.",
);

expect(
  source.supportApi.includes(
    'const redactionStatus = search.get("redaction_status") ?? "all"',
  ) &&
    source.supportApi.includes("isSupportActionLogRedactionStatus") &&
    source.supportApi.includes(
      "invalid_billing_support_tickets_redaction_status",
    ) &&
    source.supportActionLog.includes("redaction_summary") &&
    source.supportActionLog.includes(
      "billing_support_action_log_redaction_summary",
    ) &&
    source.supportActionLog.includes("readSupportActionLogRedactionSummary") &&
    source.supportActionLog.includes("redacted_secret_entries") &&
    source.supportActionLog.includes("clean_secret_entries") &&
    source.supportActionLog.includes("redacted_field_count") &&
    source.supportActionLog.includes("redacted_field_paths") &&
    source.supportActionLog.includes("redaction_status") &&
    source.supportActionLog.includes(
      "billing_support_action_log_redaction_review_pack",
    ) &&
    source.supportActionLog.includes(
      "billing_support_action_log_redaction_review_post_batch_reconciliation_expectation",
    ) &&
    source.supportActionLog.includes(
      "billing_support_action_log_redaction_review_closeout_batch_export",
    ) &&
    source.supportActionLog.includes(
      "billing_support_action_log_redaction_review_post_batch_handoff",
    ) &&
    source.supportActionLog.includes(
      "buildSupportActionLogRedactionReviewCloseoutBatchExport",
    ) &&
    source.supportActionLog.includes(
      "buildSupportActionLogRedactionReviewPostBatchHandoff",
    ) &&
    source.supportActionLog.includes("post_batch_handoff") &&
    source.supportActionLog.includes("handoff_text") &&
    source.supportActionLog.includes("verification_request") &&
    source.supportActionLog.includes("verification_gate") &&
    source.supportActionLog.includes(
      "billing_support_action_log_redaction_review_post_batch_verification_gate",
    ) &&
    source.supportActionLog.includes(
      "summary_matches_expected_zero_blockers",
    ) &&
    source.supportActionLog.includes("accepted_for_ticket_closeout") &&
    source.supportActionLog.includes("requires_replay_or_evidence_repair") &&
    source.supportActionLog.includes("verification_expected_summary") &&
    source.supportActionLog.includes("post_batch_verification_method") &&
    source.supportActionLog.includes(
      "post_batch_verification_expected_summary",
    ) &&
    source.supportActionLog.includes(
      "post_batch_verification_expected_blocked_needs_replay",
    ) &&
    source.supportActionLog.includes("post_batch_reconciliation_expectation") &&
    source.supportActionLog.includes("expected_close_ready_count") &&
    source.supportActionLog.includes("verification_href") &&
    source.supportActionLog.includes("operator_decision") &&
    source.supportActionLog.includes(
      "billing_support_action_log_production_launch_review_pack",
    ) &&
    source.supportActionLog.includes(
      "buildSupportActionLogProductionLaunchReviewPack",
    ) &&
    source.supportActionLog.includes("attach_launch_evidence") &&
    source.supportActionLog.includes("rerun_authenticated_smoke") &&
    source.supportApi.includes("support-action-log-redaction-review") &&
    source.supportApi.includes("support-action-log-production-launch-review") &&
    source.supportApi.includes(
      "support-action-log-redaction-review-closeout-batch",
    ) &&
    source.supportApi.includes("support-action-log-limit-readiness-review") &&
    source.supportActionLog.includes(
      "billing_support_action_log_limit_readiness_review_pack",
    ) &&
    source.supportActionLog.includes(
      "buildSupportActionLogLimitReadinessReviewPack",
    ) &&
    source.supportActionLog.includes("review_budget_rpm_byok_controls") &&
    source.supportActionLog.includes(
      "billing_support_action_log_limit_readiness_closeout_verification",
    ) &&
    source.supportActionLog.includes("ready_for_external_close") &&
    source.supportActionLog.includes("open_remediation_review") &&
    source.supportRoute.includes(
      "data-api-key-authenticated-smoke-redaction-review-post-batch-expectation",
    ) &&
    source.supportRoute.includes(
      "data-api-key-authenticated-smoke-redaction-review-post-batch-handoff",
    ) &&
    source.supportRoute.includes(
      "data-api-key-authenticated-smoke-redaction-review-service-post-batch-handoff",
    ) &&
    source.supportRoute.includes(
      "data-api-key-authenticated-smoke-redaction-review-service-post-batch-handoff-copy",
    ) &&
    source.supportRoute.includes(
      "data-api-key-authenticated-smoke-redaction-review-closeout-batch-export",
    ) &&
    source.supportRoute.includes(
      "data-api-key-authenticated-smoke-production-launch-review-export",
    ) &&
    source.supportRoute.includes(
      "data-api-key-authenticated-smoke-production-launch-review-console",
    ) &&
    source.supportRoute.includes(
      "data-api-key-authenticated-smoke-production-launch-review-load",
    ) &&
    source.supportRoute.includes(
      "data-api-key-authenticated-smoke-production-launch-review-pack",
    ) &&
    source.supportRoute.includes(
      "data-api-key-authenticated-smoke-production-launch-review-copy",
    ) &&
    source.supportRoute.includes(
      "data-api-key-authenticated-smoke-production-launch-review-items",
    ) &&
    source.supportRoute.includes(
      "data-api-key-authenticated-smoke-production-launch-review-submit",
    ) &&
    source.supportRoute.includes(
      "data-api-key-authenticated-smoke-production-launch-review-result",
    ) &&
    source.supportRoute.includes("closeout_request_body") &&
    source.supportRoute.includes("submitProductionLaunchCloseout") &&
    source.supportRoute.includes(
      "readApiKeyAuthenticatedSmokeProductionLaunchReviewPack",
    ) &&
    source.supportRoute.includes(
      "buildApiKeyAuthenticatedSmokeProductionLaunchHandoff",
    ) &&
    source.supportRoute.includes("postBatchReconciliationExpectation") &&
    source.supportRoute.includes("postBatchHandoff") &&
    source.supportRoute.includes("post_batch_handoff") &&
    source.supportRoute.includes("handoff_text") &&
    source.supportRoute.includes("verificationRequest") &&
    source.supportRoute.includes("verificationGate") &&
    source.supportRoute.includes("verification_request") &&
    source.supportRoute.includes("verification_gate") &&
    source.supportRoute.includes("verification_expected_summary") &&
    source.supportRoute.includes(
      "data-api-key-authenticated-smoke-redaction-review-service-post-batch-verification-gate",
    ) &&
    source.supportRoute.includes(
      "data-api-key-authenticated-smoke-redaction-review-reconciliation-gate",
    ) &&
    source.supportRoute.includes(
      "data-api-key-authenticated-smoke-redaction-review-client-post-batch-gate",
    ) &&
    source.supportRoute.includes(
      "data-api-key-authenticated-smoke-redaction-review-client-post-batch-failures",
    ) &&
    source.supportRoute.includes("verification_pass_condition") &&
    source.supportRoute.includes("verification_gate_passed") &&
    source.supportRoute.includes("verification_passed_status") &&
    source.supportRoute.includes("verification_failed_status") &&
    source.supportRoute.includes(
      "buildApiKeyAuthenticatedSmokePostBatchHandoff",
    ) &&
    source.supportRoute.includes(
      "mergeApiKeyAuthenticatedSmokeRedactionReviewPacks",
    ) &&
    source.supportRoute.includes(
      "evaluateApiKeyAuthenticatedSmokePostBatchClientGate",
    ) &&
    source.supportRoute.includes("client_verification_status") &&
    source.supportRoute.includes("client_verification_failed_conditions") &&
    source.supportRoute.includes("expected_close_ready_count") &&
    source.supportRoute.includes("actual_close_ready") &&
    source.supportActionLog.includes(
      "billing_support_closeout_reconciliation_post_batch_verification_gate_evaluation",
    ) &&
    source.supportActionLog.includes("verification_gate_evaluation") &&
    source.supportActionLog.includes("expected_close_ready_missing") &&
    source.i18n.includes(
      "support.apiKeyAuthenticatedSmokeRedactionReviewPostBatchHandoff",
    ) &&
    source.i18n.includes(
      "support.apiKeyAuthenticatedSmokeRedactionReviewPostBatchVerificationGate",
    ) &&
    source.i18n.includes(
      "support.apiKeyAuthenticatedSmokeRedactionReviewPostBatchClientGate",
    ) &&
    source.i18n.includes(
      "support.apiKeyAuthenticatedSmokeProductionLaunchReviewTitle",
    ) &&
    source.i18n.includes(
      "support.apiKeyAuthenticatedSmokeProductionLaunchReviewLoad",
    ) &&
    source.i18n.includes(
      "support.apiKeyAuthenticatedSmokeProductionLaunchReviewReadyQueue",
    ) &&
    source.i18n.includes(
      "support.apiKeyAuthenticatedSmokeProductionLaunchReviewBlockedQueue",
    ) &&
    source.i18n.includes(
      "support.apiKeyAuthenticatedSmokeProductionLaunchReviewSubmit",
    ) &&
    source.i18n.includes(
      "support.apiKeyAuthenticatedSmokeProductionLaunchReviewReceipt",
    ) &&
    source.i18n.includes(
      "support.apiKeyAuthenticatedSmokeProductionLaunchReviewReconciliationLoad",
    ) &&
    source.supportRoute.includes(
      "data-api-key-authenticated-smoke-production-launch-review-reconciliation-load",
    ) &&
    source.supportRoute.includes(
      "loadProductionLaunchCloseoutReconciliation",
    ) &&
    source.supportActionLog.includes("closeout_reconciliation_href") &&
    source.openapiContract.includes("closeout_reconciliation_href") &&
    source.openapiContract.includes("redaction_status") &&
    source.openapiContract.includes(
      "support-action-log-limit-readiness-review",
    ) &&
    source.openapiContract.includes(
      "billing_support_action_log_limit_readiness_review_pack",
    ) &&
    source.openapiContract.includes("support-action-log-redaction-review") &&
    source.openapiContract.includes(
      "support-action-log-production-launch-review",
    ) &&
    source.openapiContract.includes(
      "billing_support_action_log_production_launch_review_pack",
    ) &&
    source.openapiContract.includes(
      "billing_support_action_log_production_launch_operator_followup",
    ) &&
    source.openapiContract.includes("post_batch_reconciliation_expectation") &&
    source.openapiContract.includes(
      "billing_support_action_log_redaction_review_post_batch_reconciliation_expectation",
    ) &&
    source.openapiContract.includes(
      "billing_support_action_log_redaction_review_closeout_batch_export",
    ) &&
    source.openapiContract.includes(
      "billing_support_action_log_redaction_review_post_batch_handoff",
    ) &&
    source.openapiContract.includes("post_batch_handoff") &&
    source.openapiContract.includes(
      "support-action-log-redaction-review-closeout-batch",
    ) &&
    source.openapiContract.includes(
      "billing_support_action_log_redaction_review_pack",
    ) &&
    source.openapiContract.includes(
      "billing_support_action_log_redaction_summary",
    ),
  "Support action-log should provide redaction_status filters, redaction summaries, export-visible redaction evidence, and operator redaction review packs for secret-safe API key support evidence.",
);

expect(
  source.automationManifest.includes('object: "automation_runtime_manifest"') &&
    source.automationManifest.includes(
      'const cadence = "FREQ=MINUTELY;INTERVAL=15"',
    ) &&
    source.automationManifest.includes(
      'work_mode: "full_15_minute_product_slice"',
    ) &&
    source.automationManifest.includes("requiredWorkItems") &&
    source.automationManifest.includes('object: "automation_work_order"') &&
    source.automationManifest.includes("AutomationRuntimeWorkOrder") &&
    source.automationManifest.includes("buildAutomationRuntimeWorkOrder") &&
    source.automationManifest.includes("readWorkItemCategory") &&
    source.automationManifest.includes("readWorkItemEvidence") &&
    source.automationManifest.includes("acceptance_report") &&
    source.automationManifest.includes("work_items") &&
    source.automationManifest.includes("minimum_items: 50") &&
    source.automationManifest.includes("--work-order") &&
    source.automationManifest.includes("priorityQueue") &&
    source.automationManifest.includes("blockerTaxonomy") &&
    source.automationManifest.includes("next_heartbeat_input") &&
    source.automationManifest.includes("support_next_input_api") &&
    source.automationManifest.includes("support_runbook_api") &&
    source.automationManifest.includes("support_work_order_api") &&
    source.automationManifest.includes("support_operator_checklist_api") &&
    source.automationManifest.includes(
      "support_operator_checklist_markdown_api",
    ) &&
    source.automationManifest.includes(
      "support_operator_checklist_jsonl_api",
    ) &&
    source.automationManifest.includes("support_operator_checklist_csv_api") &&
    source.automationManifest.includes("support_operator_dispatch_api") &&
    source.automationManifest.includes(
      "support_operator_dispatch_markdown_api",
    ) &&
    source.automationManifest.includes("support_operator_dispatch_jsonl_api") &&
    source.automationManifest.includes("support_operator_dispatch_csv_api") &&
    source.automationManifest.includes("support_operator_brief_api") &&
    source.automationManifest.includes("support_operator_brief_markdown_api") &&
    source.automationManifest.includes("support_operator_brief_csv_api") &&
    source.automationManifest.includes("support_operator_ready_pack_api") &&
    source.automationManifest.includes(
      "support_operator_ready_pack_markdown_api",
    ) &&
    source.automationManifest.includes("support_operator_ready_pack_csv_api") &&
    source.automationManifest.includes(
      "support_operator_ready_pack_report_api",
    ) &&
    source.automationManifest.includes(
      "support_operator_ready_pack_report_markdown_api",
    ) &&
    source.automationManifest.includes(
      "support_operator_ready_pack_report_csv_api",
    ) &&
    source.automationManifest.includes("support_operator_apply_receipt_api") &&
    source.automationManifest.includes("dashboard_api_keys_create_api") &&
    source.automationManifest.includes("dashboard_api_keys_readiness_api") &&
    source.automationManifest.includes(
      "dashboard_api_key_create_success_onboarding_envelope",
    ) &&
    source.automationManifest.includes("dashboard_api_key_create_success") &&
    source.automationManifest.includes(
      "support_ticket_final_timeline_attachment_pack_api",
    ) &&
    source.automationManifest.includes(
      "support_attachment_coverage_recorded_log_api",
    ) &&
    source.automationManifest.includes(
      "support_attachment_coverage_blocked_log_api",
    ) &&
    source.automationManifest.includes(
      "support_attachment_coverage_repair_log_api",
    ) &&
    source.automationManifest.includes(
      "api_key_risk_support_ticket_attachment_coverage_receipts",
    ) &&
    source.automationManifest.includes(
      "support_ticket_attachment_coverage_receipt_filters",
    ) &&
    source.automationManifest.includes(
      "record_final_timeline_attachment_coverage",
    ) &&
    source.automationManifest.includes(
      "action_type=record_final_timeline_attachment_coverage",
    ) &&
    source.automationManifest.includes("format=operator-dispatch") &&
    source.automationManifest.includes("format=operator-dispatch-report") &&
    source.automationManifest.includes("format=operator-brief") &&
    source.automationManifest.includes("format=operator-brief-csv") &&
    source.automationManifest.includes("format=operator-ready-pack") &&
    source.automationManifest.includes("format=operator-ready-pack-csv") &&
    source.automationManifest.includes("format=operator-ready-pack-report") &&
    source.automationManifest.includes(
      "format=operator-ready-pack-report-csv",
    ) &&
    source.automationManifest.includes("automation_operator_jsonl") &&
    source.automationManifest.includes(
      "scripts/check-automation-operator-jsonl.ts",
    ) &&
    source.automationManifest.includes("automation_operator_dispatch") &&
    source.automationManifest.includes(
      "scripts/build-automation-operator-dispatch.ts",
    ) &&
    source.automationManifest.includes("automation_operator_dispatch_report") &&
    source.automationManifest.includes(
      "scripts/build-automation-operator-dispatch-report.ts",
    ) &&
    source.automationManifest.includes(
      "automation_operator_execution_status_overrides",
    ) &&
    source.automationManifest.includes(
      "scripts/check-automation-execution-status-overrides.ts",
    ) &&
    source.automationManifest.includes(
      "automation_operator_execution_status_overrides_update",
    ) &&
    source.automationManifest.includes(
      "scripts/update-automation-execution-status-overrides.ts",
    ) &&
    source.automationManifest.includes("operator_execution_receipt_artifact") &&
    source.automationManifest.includes(
      "operator_execution_receipt_markdown_artifact",
    ) &&
    source.automationManifest.includes(
      "operator_execution_receipt_csv_artifact",
    ) &&
    source.automationManifest.includes(
      "operator_execution_status_overrides_artifact",
    ) &&
    source.automationManifest.includes(
      ".artifacts/automation/openrouter-operator-execution-receipt.json",
    ) &&
    source.automationManifest.includes(
      ".artifacts/automation/openrouter-operator-execution-receipt.md",
    ) &&
    source.automationManifest.includes(
      ".artifacts/automation/openrouter-operator-execution-receipt.csv",
    ) &&
    source.automationManifest.includes(
      ".artifacts/automation/openrouter-operator-execution-status-overrides.json",
    ) &&
    source.automationManifest.includes(
      "automation_operator_execution_receipt",
    ) &&
    source.automationManifest.includes("automation_operator_jsonl_report") &&
    source.automationManifest.includes("automation_operator_dispatch_plan") &&
    source.automationManifest.includes("automation_operator_dispatch_report") &&
    source.automationManifest.includes(
      ".artifacts/automation/openrouter-operator-dispatch-report.json",
    ) &&
    source.automationManifest.includes("automation_work_order") &&
    source.automationManifest.includes("operator_action") &&
    source.automationManifest.includes("status_reason") &&
    source.automationManifest.includes("verification_command") &&
    source.automationManifest.includes(
      "scripts/check-automation-runtime-preflight.ts",
    ) &&
    source.automationManifest.includes(
      'tsxCommand("scripts/smoke/automation-heartbeat.ts", "--json")',
    ) &&
    source.automationManifest.includes("support_closeout_http_smoke") &&
    source.automationManifest.includes(
      '"scripts/smoke/support-closeout-http.ts"',
    ) &&
    source.automationManifest.includes("support_closeout_browser_smoke") &&
    source.automationManifest.includes("nodeCommand(") &&
    source.automationManifest.includes(
      '"scripts/smoke/support-closeout-browser.mjs"',
    ) &&
    source.automationManifest.includes(
      "support_closeout_replay_handoff_support_export",
    ) &&
    source.automationManifest.includes("replay_handoff_decision") &&
    source.automationManifest.includes("support-closeout-log") &&
    source.automationManifest.includes("support_closeout_browser_smoke") &&
    source.automationManifest.includes(
      "SMOKE_BASE_URL=https://your-hosted-domain.example",
    ) &&
    source.automationManifest.includes("--markdown") &&
    source.automationManifest.includes("serializeManifestMarkdown") &&
    source.automationManifest.includes("support_ticket_final_audit_pack_api") &&
    source.automationManifest.includes("support-ticket-final-audit-pack") &&
    source.automationManifest.includes(
      "api_key_limit_readiness_support_handoff",
    ) &&
    source.automationManifest.includes("dashboard_api_key_limit_summary") &&
    source.automationManifest.includes("dashboard_api_key_limit_support") &&
    source.automationManifest.includes(
      "api_key_limit_readiness_support_intake",
    ) &&
    source.automationManifest.includes(
      "key_limit_support.support_ticket_href",
    ) &&
    source.automationManifest.includes(
      "data-dashboard-api-key-limit-readiness",
    ) &&
    source.automationManifest.includes(
      "api_key_authenticated_smoke_redaction_review_closeout_batch_request",
    ) &&
    source.automationManifest.includes(
      "billing_support_action_log_redaction_review_closeout_batch_request",
    ) &&
    source.automationManifest.includes(
      "dispatch_limit_readiness_remediation",
    ) &&
    source.automationManifest.includes(
      "billing_support_limit_readiness_remediation_dispatch_receipt",
    ) &&
    source.automationManifest.includes(
      "dispatch_limit_readiness_remediation support_action_log receipt",
    ) &&
    source.automationManifest.includes(
      "api_key_limit_readiness_remediation_dispatch closeout_href",
    ) &&
    source.automationManifest.includes(
      "billing_support_limit_readiness_dispatch_execution_gate",
    ) &&
    source.supportApi.includes("dispatchExecutionGate") &&
    source.supportApi.includes("ticket_close_allowed_now") &&
    source.supportRoute.includes(
      'data-api-key-limit-readiness-dispatch-execution-gate="true"',
    ) &&
    source.openapiContract.includes("dispatch_execution_gate") &&
    source.automationManifest.includes("support_action_log.closeout_href") &&
    source.automationManifest.includes("apply_closeout_batch body_template") &&
    source.automationManifest.includes(
      "POST action=dispatch_limit_readiness_remediation for api_key_limit_readiness_review receipts",
    ) &&
    source.automationManifest.includes(
      "open key_limit_support.support_ticket_href",
    ) &&
    source.automationManifest.includes(
      "post_batch_handoff.verification_gate",
    ) &&
    source.automationManifest.includes("accepted closeout status") &&
    source.automationManifest.includes(
      "Verify final audit pack closes the support ticket handoff loop",
    ),
  "Automation runtime manifest should expose 15-minute work queue, blockers, final audit pack entrypoints, next heartbeat input, JSON, and Markdown output.",
);

expect(
  source.automationPreflight.includes(
    'object: "automation_runtime_preflight"',
  ) &&
    source.automationPreflight.includes(
      "export async function runAutomationRuntimePreflight",
    ) &&
    source.automationPreflight.includes(
      "import.meta.url === `file://${process.argv[1]}`",
    ) &&
    source.automationPreflight.includes("preflight_runner") &&
    source.automationPreflight.includes("ensureLocalViteDevServer") &&
    source.automationPreflight.includes("managed_dev_server") &&
    source.automationPreflight.includes("stopManagedViteServer") &&
    source.automationPreflight.includes("native_binding_failure") &&
    source.automationPreflight.includes("checkDatabase") &&
    source.automationPreflight.includes("checkAutomationSmokeJson") &&
    source.automationPreflight.includes("checkAutomationWorkOrderJson") &&
    source.automationPreflight.includes("automation_work_order_json") &&
    source.automationPreflight.includes("checkAutomationOperatorJsonl") &&
    source.automationPreflight.includes("automation_operator_jsonl") &&
    source.automationPreflight.includes("summarizeAutomationOperatorJsonl") &&
    source.automationPreflight.includes("checkAutomationOperatorDispatch") &&
    source.automationPreflight.includes("automation_operator_dispatch") &&
    source.automationPreflight.includes(
      "summarizeAutomationOperatorDispatch",
    ) &&
    source.automationPreflight.includes(
      "checkAutomationOperatorDispatchReport",
    ) &&
    source.automationPreflight.includes(
      "automation_operator_dispatch_report",
    ) &&
    source.automationPreflight.includes(
      "summarizeAutomationOperatorDispatchReport",
    ) &&
    source.automationPreflight.includes(
      "rootCommands.automationOperatorExecutionStatusOverrides",
    ) &&
    source.automationPreflight.includes(
      "rootCommands.automationOperatorExecutionStatusOverridesUpdate",
    ) &&
    source.automationPreflight.includes(
      "rootCommands.automationOperatorExecutionArchive",
    ) &&
    source.automationPreflight.includes(
      "checkAutomationOperatorExecutionStatusOverrides",
    ) &&
    source.automationPreflight.includes(
      "checkAutomationOperatorExecutionArchive",
    ) &&
    source.automationPreflight.includes(
      "automation_operator_execution_status_overrides",
    ) &&
    source.automationPreflight.includes(
      "automation_operator_execution_archive",
    ) &&
    source.automationPreflight.includes(
      "summarizeAutomationOperatorExecutionStatusOverrides",
    ) &&
    source.automationPreflight.includes(
      "summarizeAutomationOperatorExecutionArchive",
    ) &&
    source.automationPreflight.includes(
      "operator_execution_status_overrides_report_artifact_path",
    ) &&
    source.automationPreflight.includes(
      "operator_execution_status_overrides_report_markdown_artifact_path",
    ) &&
    source.automationPreflight.includes(
      "operator_execution_status_overrides_report_csv_artifact_path",
    ) &&
    source.automationPreflight.includes(
      "operator_execution_status_overrides_brief_artifact_path",
    ) &&
    source.automationPreflight.includes(
      "operator_execution_status_overrides_brief_markdown_artifact_path",
    ) &&
    source.automationPreflight.includes(
      "operator_execution_status_overrides_brief_csv_artifact_path",
    ) &&
    source.automationPreflight.includes(
      "operator_execution_archive_artifact_path",
    ) &&
    source.automationPreflight.includes(
      "operator_execution_archive_markdown_artifact_path",
    ) &&
    source.automationPreflight.includes(
      "operator_execution_archive_csv_artifact_path",
    ) &&
    source.automationPreflight.includes(
      "operator_execution_archive_report_artifact_path",
    ) &&
    source.automationPreflight.includes(
      "operator_execution_archive_report_markdown_artifact_path",
    ) &&
    source.automationPreflight.includes(
      "operator_execution_archive_report_csv_artifact_path",
    ) &&
    source.automationPreflight.includes(
      ".artifacts/automation/openrouter-runtime-blockers.json",
    ) &&
    source.automationPreflight.includes(
      ".artifacts/automation/openrouter-runtime-blockers.md",
    ) &&
    source.automationPreflight.includes(
      ".artifacts/automation/openrouter-runtime-blockers.csv",
    ) &&
    source.automationPreflight.includes(
      'object: "automation_runtime_blockers"',
    ) &&
    source.automationPreflight.includes("automation_runtime_blocker_record") &&
    source.automationPreflight.includes("buildRuntimeBlockersArtifact") &&
    source.automationPreflight.includes("writeRuntimeBlockerArtifacts") &&
    source.automationPreflight.includes("serializeRuntimeBlockersMarkdown") &&
    source.automationPreflight.includes("serializeRuntimeBlockersCsv") &&
    source.automationPreflight.includes("runtime_blockers_artifact_path") &&
    source.automationPreflight.includes(
      "runtime_blockers_markdown_artifact_path",
    ) &&
    source.automationPreflight.includes("runtime_blockers_csv_artifact_path") &&
    source.automationPreflight.includes("blocked_work_items") &&
    source.automationPreflight.includes("ready_work_items") &&
    source.automationPreflight.includes("runtimeBlockerVerificationCommand") &&
    source.automationPreflight.includes(
      "execution_status_overrides_brief_artifact_path",
    ) &&
    source.automationPreflight.includes(
      "execution_status_overrides_brief_markdown_artifact_path",
    ) &&
    source.automationPreflight.includes(
      "execution_status_overrides_brief_csv_artifact_path",
    ) &&
    source.automationPreflight.includes("offline_work_order") &&
    source.automationPreflight.includes("summarizeAutomationWorkOrder") &&
    source.automationPreflight.includes("readOfflineWorkOrderSummary") &&
    source.automationPreflight.includes("support_work_order_api") &&
    source.automationPreflight.includes("item_count") &&
    source.automationPreflight.includes("acceptance_minimum_items") &&
    source.automationPreflight.includes("loadLocalEnvDefaults") &&
    source.automationPreflight.includes("local_env_defaults") &&
    source.automationPreflight.includes('[".env.local", ".env"]') &&
    source.automationPreflight.includes(
      "constructor: error.constructor.name",
    ) &&
    source.automationPreflight.includes("type FormattedError") &&
    source.automationPreflight.includes("const formatted: FormattedError") &&
    source.automationPreflight.includes("formatted.errors = nestedErrors") &&
    source.automationPreflight.includes(
      "formatted.stack = trimLarge(error.stack)",
    ) &&
    source.automationPreflight.includes("automation_smoke_json") &&
    source.automationPreflight.includes("http_support_page") &&
    source.automationPreflight.includes("rootCommands.hostedSmoke") &&
    source.automationPreflight.includes("rootCommands.automationContract") &&
    source.automationPreflight.includes("rootCommands.automationManifest") &&
    source.automationPreflight.includes("rootCommands.automationWorkOrder") &&
    source.automationPreflight.includes(
      "rootCommands.automationOperatorJsonl",
    ) &&
    source.automationPreflight.includes(
      "rootCommands.automationOperatorDispatch",
    ) &&
    source.automationPreflight.includes(
      "rootCommands.automationOperatorDispatchReport",
    ) &&
    source.automationPreflight.includes(
      "rootCommands.automationOperatorExecutionArchive",
    ) &&
    source.automationPreflight.includes("next_commands") &&
    source.automationPreflight.includes(
      "refresh local node_modules optional native bindings",
    ) &&
    source.automationPreflight.includes("`SMOKE_BASE_URL=${baseUrl}") &&
    source.automationPreflight.includes("normalizeChecksForHostedRuntime") &&
    source.automationPreflight.includes('runtime_mode: "hosted"') &&
    source.automationPreflight.includes("local-only when SMOKE_BASE_URL") &&
    source.automationPreflight.includes('hosted_smoke: "passed"'),
  "Automation runtime preflight should diagnose dev server, Vite native bindings, DB, offline work-order JSON, smoke JSON, and next commands.",
);

expect(
  source.automationPreflight.includes("checkAutomationWorkOrderParityJson") &&
    source.automationPreflight.includes("automation_work_order_parity") &&
    source.automationPreflight.includes("summarizeAutomationWorkOrderParity") &&
    source.automationPreflight.includes("artifact_path") &&
    source.automationPreflight.includes("markdown_artifact_path") &&
    source.automationPreflight.includes("csv_artifact_path") &&
    source.automationPreflight.includes("next_input_artifact_path") &&
    source.automationPreflight.includes("next_input_markdown_artifact_path") &&
    source.automationPreflight.includes("next_input_csv_artifact_path") &&
    source.automationPreflight.includes("operator_checklist_artifact_path") &&
    source.automationPreflight.includes(
      "operator_checklist_markdown_artifact_path",
    ) &&
    source.automationPreflight.includes(
      "operator_checklist_jsonl_artifact_path",
    ) &&
    source.automationPreflight.includes(
      "operator_checklist_jsonl_report_artifact_path",
    ) &&
    source.automationPreflight.includes("operator_dispatch_artifact_path") &&
    source.automationPreflight.includes(
      "operator_dispatch_jsonl_artifact_path",
    ) &&
    source.automationPreflight.includes(
      "operator_dispatch_markdown_artifact_path",
    ) &&
    source.automationPreflight.includes(
      "operator_dispatch_report_artifact_path",
    ) &&
    source.automationPreflight.includes(
      "operator_dispatch_report_markdown_artifact_path",
    ) &&
    source.automationPreflight.includes(
      "operator_dispatch_report_csv_artifact_path",
    ) &&
    source.automationPreflight.includes(
      "operator_execution_receipt_artifact_path",
    ) &&
    source.automationPreflight.includes(
      "operator_execution_receipt_markdown_artifact_path",
    ) &&
    source.automationPreflight.includes(
      "operator_execution_receipt_csv_artifact_path",
    ) &&
    source.automationPreflight.includes(
      "operator_execution_status_overrides_artifact_path",
    ) &&
    source.automationPreflight.includes(
      "operator_execution_status_overrides_markdown_artifact_path",
    ) &&
    source.automationPreflight.includes(
      "operator_execution_status_overrides_csv_artifact_path",
    ) &&
    source.automationPreflight.includes(
      "operator_execution_status_overrides_report_artifact_path",
    ) &&
    source.automationPreflight.includes(
      "operator_execution_status_overrides_report_markdown_artifact_path",
    ) &&
    source.automationPreflight.includes(
      "operator_execution_status_overrides_report_csv_artifact_path",
    ) &&
    source.automationPreflight.includes(
      "operator_execution_status_overrides_brief_artifact_path",
    ) &&
    source.automationPreflight.includes(
      "operator_execution_status_overrides_brief_markdown_artifact_path",
    ) &&
    source.automationPreflight.includes(
      "operator_execution_status_overrides_brief_csv_artifact_path",
    ) &&
    source.automationPreflight.includes(
      "operator_execution_archive_artifact_path",
    ) &&
    source.automationPreflight.includes(
      "operator_execution_archive_report_artifact_path",
    ) &&
    source.automationPreflight.includes(
      "operator_checklist_csv_artifact_path",
    ) &&
    source.automationPreflight.includes("parity_check") &&
    source.automationPreflight.includes("parity_ready") &&
    source.automationPreflight.includes(
      "scripts/check-automation-work-order-parity.ts",
    ),
  "Automation runtime preflight should expose work-order parity and artifact paths for the next heartbeat.",
);

expect(
  source.automationOperatorExecutionArchive.includes(
    ".artifacts/automation/openrouter-operator-execution-archive.json",
  ) &&
    source.automationOperatorExecutionArchive.includes(
      ".artifacts/automation/openrouter-operator-execution-archive.md",
    ) &&
    source.automationOperatorExecutionArchive.includes(
      ".artifacts/automation/openrouter-operator-execution-archive.csv",
    ) &&
    source.automationOperatorExecutionArchive.includes(
      ".artifacts/automation/openrouter-operator-execution-archive-report.json",
    ) &&
    source.automationOperatorExecutionArchive.includes(
      ".artifacts/automation/openrouter-operator-execution-archive-report.md",
    ) &&
    source.automationOperatorExecutionArchive.includes(
      ".artifacts/automation/openrouter-operator-execution-archive-report.csv",
    ) &&
    source.automationOperatorExecutionArchive.includes(
      'object: "automation_operator_execution_archive"',
    ) &&
    source.automationOperatorExecutionArchive.includes(
      "automation_operator_execution_archive_record",
    ) &&
    source.automationOperatorExecutionArchive.includes(
      'object: "automation_operator_execution_archive_report"',
    ) &&
    source.automationOperatorExecutionArchive.includes(
      "source_brief_ready_to_archive",
    ) &&
    source.automationOperatorExecutionArchive.includes(
      "archive_minimum_items",
    ) &&
    source.automationOperatorExecutionArchive.includes(
      "archive_matches_source_receipt_count",
    ) &&
    source.automationOperatorExecutionArchive.includes(
      "archive_matches_status_override_count",
    ) &&
    source.automationOperatorExecutionArchive.includes(
      "archive_matches_brief_actions",
    ) &&
    source.automationOperatorExecutionArchive.includes(
      "archive_all_completed",
    ) &&
    source.automationOperatorExecutionArchive.includes(
      "archive_completed_evidence_present",
    ) &&
    source.automationOperatorExecutionArchive.includes(
      "serializeArchiveMarkdown",
    ) &&
    source.automationOperatorExecutionArchive.includes("serializeArchiveCsv") &&
    source.automationOperatorExecutionArchive.includes(
      "serializeReportMarkdown",
    ) &&
    source.automationOperatorExecutionArchive.includes("serializeReportCsv") &&
    source.packageJson.includes('"automation:operator-execution-archive"') &&
    source.packageJson.includes(
      "scripts/check-automation-execution-archive.ts",
    ),
  "Automation execution archive should validate completed receipt evidence, write archive/report artifacts, and remain available as an explicit operational gate.",
);

expect(
  source.automationRuntimeRemediationPlan.includes(
    ".artifacts/automation/openrouter-runtime-remediation-plan.json",
  ) &&
    source.automationRuntimeRemediationPlan.includes(
      ".artifacts/automation/openrouter-runtime-remediation-plan.md",
    ) &&
    source.automationRuntimeRemediationPlan.includes(
      ".artifacts/automation/openrouter-runtime-remediation-plan.csv",
    ) &&
    source.automationRuntimeRemediationPlan.includes(
      ".artifacts/automation/openrouter-runtime-remediation-plan-report.json",
    ) &&
    source.automationRuntimeRemediationPlan.includes(
      'object: "automation_runtime_remediation_plan"',
    ) &&
    source.automationRuntimeRemediationPlan.includes(
      'object: "automation_runtime_remediation_plan_report"',
    ) &&
    source.automationRuntimeRemediationPlan.includes("plan_minimum_items") &&
    source.automationRuntimeRemediationPlan.includes(
      "plan_has_support_ticket_evidence",
    ) &&
    source.automationRuntimeRemediationPlan.includes(
      "plan_has_entrypoint_exports",
    ) &&
    source.automationRuntimeRemediationPlan.includes(
      "plan_has_verification_commands",
    ) &&
    source.automationRuntimeRemediationPlan.includes(
      "plan_has_offline_and_runtime_split",
    ) &&
    source.automationRuntimeRemediationPlan.includes(
      "plan_priority_queue_is_heartbeat_ready",
    ) &&
    source.automationRuntimeRemediationPlan.includes(
      "self_managed_first_success_controlled_provider",
    ) &&
    source.automationRuntimeRemediationPlan.includes(
      "scripts/smoke/personal-first-success-controlled-provider.ts",
    ) &&
    source.automationRuntimeRemediationPlan.includes(
      "plan_ready_work_items_include_first_success",
    ) &&
    source.automationRuntimeRemediationPlan.includes(
      "plan_includes_self_managed_first_success",
    ) &&
    source.automationRuntimeRemediationPlan.includes("serializePlanMarkdown") &&
    source.automationRuntimeRemediationPlan.includes("serializePlanCsv") &&
    source.automationRuntimeRemediationPlan.includes(
      "serializeReportMarkdown",
    ) &&
    source.automationRuntimeRemediationPlan.includes("serializeReportCsv") &&
    source.checkContracts.includes("Automation runtime remediation plan") &&
    source.checkContracts.includes(
      "scripts/check-automation-runtime-remediation-plan.ts",
    ),
  "Automation runtime remediation plan should generate 50+ JSON/Markdown/CSV remediation artifacts, report acceptance checks, and join contract aggregation.",
);

expect(
  source.packageJson.includes('"production-build-artifacts:check"') &&
    source.packageJson.includes(
      "scripts/check-production-build-artifacts.ts",
    ) &&
    source.checkContracts.includes("Production build artifact contract") &&
    source.productionBuildArtifacts.includes('".output/nitro.json"') &&
    source.productionBuildArtifacts.includes('".output/server/index.mjs"') &&
    source.productionBuildArtifacts.includes('preset !== "node-server"') &&
    source.productionBuildArtifacts.includes('framework?.name !== "nitro"') &&
    source.productionBuildArtifacts.includes(
      'serverEntry !== "server/index.mjs"',
    ) &&
    source.productionBuildArtifacts.includes('publicDir !== "public"') &&
    source.productionBuildArtifacts.includes(
      'commands?.preview !== "node ./server/index.mjs"',
    ) &&
    source.productionBuildArtifacts.includes("production_build_artifact_check"),
  "Production build artifact contract should verify Nitro node-server manifest, server entry, public assets, and package/aggregate contract wiring.",
);

expect(
  source.automationRuntimeRemediationStatus.includes(
    ".artifacts/automation/openrouter-runtime-remediation-status.json",
  ) &&
    source.automationRuntimeRemediationStatus.includes(
      ".artifacts/automation/openrouter-runtime-remediation-status.md",
    ) &&
    source.automationRuntimeRemediationStatus.includes(
      ".artifacts/automation/openrouter-runtime-remediation-status.csv",
    ) &&
    source.automationRuntimeRemediationStatus.includes(
      ".artifacts/automation/openrouter-runtime-remediation-status-report.json",
    ) &&
    source.automationRuntimeRemediationStatus.includes(
      'object: "automation_runtime_remediation_status"',
    ) &&
    source.automationRuntimeRemediationStatus.includes(
      'object: "automation_runtime_remediation_status_report"',
    ) &&
    source.automationRuntimeRemediationStatus.includes(
      "status_minimum_items",
    ) &&
    source.automationRuntimeRemediationStatus.includes(
      "status_matches_source_plan",
    ) &&
    source.automationRuntimeRemediationStatus.includes(
      "status_summary_matches_items",
    ) &&
    source.automationRuntimeRemediationStatus.includes(
      "status_items_have_evidence",
    ) &&
    source.automationRuntimeRemediationStatus.includes(
      "status_items_have_update_commands",
    ) &&
    source.automationRuntimeRemediationStatus.includes(
      "status_has_offline_and_runtime_split",
    ) &&
    source.automationRuntimeRemediationStatus.includes(
      "status_priority_queue_ready",
    ) &&
    source.automationRuntimeRemediationStatus.includes(
      "serializeStatusMarkdown",
    ) &&
    source.automationRuntimeRemediationStatus.includes("serializeStatusCsv") &&
    source.automationRuntimeRemediationStatus.includes(
      "serializeReportMarkdown",
    ) &&
    source.automationRuntimeRemediationStatus.includes("serializeReportCsv") &&
    source.automationRuntimeRemediationStatus.includes(
      "scripts/update-automation-runtime-remediation-status.ts",
    ) &&
    source.automationRuntimeRemediationStatusUpdate.includes(
      ".artifacts/automation/openrouter-runtime-remediation-status.json",
    ) &&
    source.automationRuntimeRemediationStatusUpdate.includes(
      ".artifacts/automation/openrouter-runtime-remediation-status-update-report.json",
    ) &&
    source.automationRuntimeRemediationStatusUpdate.includes(
      ".artifacts/automation/openrouter-runtime-remediation-status-update-report.md",
    ) &&
    source.automationRuntimeRemediationStatusUpdate.includes(
      ".artifacts/automation/openrouter-runtime-remediation-status-update-report.csv",
    ) &&
    source.automationRuntimeRemediationStatusUpdate.includes(
      "automation_runtime_remediation_status_update_report",
    ) &&
    source.automationRuntimeRemediationStatusUpdate.includes("--rank") &&
    source.automationRuntimeRemediationStatusUpdate.includes("--all") &&
    source.automationRuntimeRemediationStatusUpdate.includes("--status") &&
    source.automationRuntimeRemediationStatusUpdate.includes("--note") &&
    source.automationRuntimeRemediationStatusUpdate.includes("--evidence") &&
    source.automationRuntimeRemediationStatusUpdate.includes("buildSummary") &&
    source.automationRuntimeRemediationStatusUpdate.includes(
      "serializeUpdateReportMarkdown",
    ) &&
    source.automationRuntimeRemediationStatusUpdate.includes(
      "serializeUpdateReportCsv",
    ) &&
    source.checkContracts.includes("Automation runtime remediation status") &&
    source.checkContracts.includes(
      "scripts/check-automation-runtime-remediation-status.ts",
    ),
  "Automation runtime remediation status should convert the 50+ remediation plan into status-trackable JSON/Markdown/CSV artifacts, report acceptance checks, and join contract aggregation.",
);

expect(
  source.automationRuntimeBlockerResolutionReceipt.includes(
    ".artifacts/automation/openrouter-runtime-blocker-resolution-receipt.json",
  ) &&
    source.automationRuntimeBlockerResolutionReceipt.includes(
      ".artifacts/automation/openrouter-runtime-blocker-resolution-receipt.md",
    ) &&
    source.automationRuntimeBlockerResolutionReceipt.includes(
      ".artifacts/automation/openrouter-runtime-blocker-resolution-receipt.csv",
    ) &&
    source.automationRuntimeBlockerResolutionReceipt.includes(
      ".artifacts/automation/openrouter-runtime-blocker-resolution-receipt-report.json",
    ) &&
    source.automationRuntimeBlockerResolutionReceipt.includes(
      ".artifacts/automation/openrouter-runtime-blocker-resolution-receipt-report.md",
    ) &&
    source.automationRuntimeBlockerResolutionReceipt.includes(
      ".artifacts/automation/openrouter-runtime-blocker-resolution-receipt-report.csv",
    ) &&
    source.automationRuntimeBlockerResolutionReceipt.includes(
      'object: "automation_runtime_blocker_resolution_receipt"',
    ) &&
    source.automationRuntimeBlockerResolutionReceipt.includes(
      "automation_runtime_blocker_resolution_receipt_item",
    ) &&
    source.automationRuntimeBlockerResolutionReceipt.includes(
      'object: "automation_runtime_blocker_resolution_receipt_report"',
    ) &&
    source.automationRuntimeBlockerResolutionReceipt.includes(
      "receipt_matches_source_blockers",
    ) &&
    source.automationRuntimeBlockerResolutionReceipt.includes(
      "receipt_items_have_evidence",
    ) &&
    source.automationRuntimeBlockerResolutionReceipt.includes(
      "receipt_items_have_verification",
    ) &&
    source.automationRuntimeBlockerResolutionReceipt.includes(
      "receipt_summary_matches_items",
    ) &&
    source.automationRuntimeBlockerResolutionReceipt.includes(
      "receipt_has_runtime_blocker_queue",
    ) &&
    source.automationRuntimeBlockerResolutionReceipt.includes(
      "serializeReceiptMarkdown",
    ) &&
    source.automationRuntimeBlockerResolutionReceipt.includes(
      "serializeReceiptCsv",
    ) &&
    source.automationRuntimeBlockerResolutionReceipt.includes(
      "serializeReportMarkdown",
    ) &&
    source.automationRuntimeBlockerResolutionReceipt.includes(
      "serializeReportCsv",
    ) &&
    source.checkContracts.includes(
      "Automation runtime blocker resolution receipt",
    ) &&
    source.checkContracts.includes(
      "scripts/check-automation-runtime-blocker-resolution-receipt.ts",
    ),
  "Automation runtime blocker resolution receipt should map current runtime blockers to remediation status evidence, emit JSON/Markdown/CSV receipt/report artifacts, and join contract aggregation.",
);

expect(
  source.automationOperatorJsonl.includes(
    ".artifacts/automation/openrouter-operator-checklist.jsonl",
  ) &&
    source.automationOperatorJsonl.includes(
      ".artifacts/automation/openrouter-operator-checklist-report.json",
    ) &&
    source.automationOperatorJsonl.includes(
      'object: "automation_operator_jsonl_report"',
    ) &&
    source.automationOperatorJsonl.includes(
      "billing_support_operator_checklist_jsonl_header",
    ) &&
    source.automationOperatorJsonl.includes(
      "billing_support_operator_checklist_jsonl_item",
    ) &&
    source.automationOperatorJsonl.includes("jsonl_header_cadence") &&
    source.automationOperatorJsonl.includes(
      "jsonl_header_minimum_total_items",
    ) &&
    source.automationOperatorJsonl.includes("jsonl_has_ready_work") &&
    source.automationOperatorJsonl.includes(
      "jsonl_executable_items_match_ready",
    ) &&
    source.automationOperatorJsonl.includes("jsonl_ranks_are_contiguous") &&
    source.automationOperatorJsonl.includes("can_execute_now") &&
    source.automationOperatorJsonl.includes("isBriefDispatchOrReportNextApi") &&
    source.automationOperatorJsonl.includes("format=operator-brief") &&
    source.automationOperatorJsonl.includes(
      "openrouter-operator-dispatch-report.json",
    ) &&
    source.automationOperatorJsonl.includes("next_heartbeat_input") &&
    source.automationOperatorJsonl.includes("writeFileSync(reportPath") &&
    source.checkContracts.includes("Automation operator JSONL") &&
    source.checkContracts.includes(
      "scripts/check-automation-operator-jsonl.ts",
    ),
  "Automation operator JSONL check should validate queue line shape, ready/executable parity, contiguous ranks, report artifacts, and contract aggregation.",
);

expect(
  source.automationOperatorExecutionStatusOverrides.includes(
    ".artifacts/automation/openrouter-operator-execution-status-overrides.json",
  ) &&
    source.automationOperatorExecutionStatusOverrides.includes(
      ".artifacts/automation/openrouter-operator-execution-status-overrides.md",
    ) &&
    source.automationOperatorExecutionStatusOverrides.includes(
      ".artifacts/automation/openrouter-operator-execution-status-overrides.csv",
    ) &&
    source.automationOperatorExecutionStatusOverrides.includes(
      ".artifacts/automation/openrouter-operator-execution-status-overrides-report.json",
    ) &&
    source.automationOperatorExecutionStatusOverrides.includes(
      ".artifacts/automation/openrouter-operator-execution-status-overrides-report.md",
    ) &&
    source.automationOperatorExecutionStatusOverrides.includes(
      ".artifacts/automation/openrouter-operator-execution-status-overrides-report.csv",
    ) &&
    source.automationOperatorExecutionStatusOverrides.includes(
      ".artifacts/automation/openrouter-operator-execution-status-overrides-brief.json",
    ) &&
    source.automationOperatorExecutionStatusOverrides.includes(
      ".artifacts/automation/openrouter-operator-execution-status-overrides-brief.md",
    ) &&
    source.automationOperatorExecutionStatusOverrides.includes(
      ".artifacts/automation/openrouter-operator-execution-status-overrides-brief.csv",
    ) &&
    source.automationOperatorExecutionStatusOverrides.includes(
      'object: "automation_operator_execution_status_overrides_brief"',
    ) &&
    source.automationOperatorExecutionStatusOverrides.includes(
      "automation_operator_execution_status_overrides_brief_action",
    ) &&
    source.automationOperatorExecutionStatusOverrides.includes(
      "buildStatusOverridesBrief",
    ) &&
    source.automationOperatorExecutionStatusOverrides.includes(
      'object: "automation_operator_execution_status_overrides_report"',
    ) &&
    source.automationOperatorExecutionStatusOverrides.includes(
      "automation_operator_execution_status_overrides",
    ) &&
    source.automationOperatorExecutionStatusOverrides.includes(
      "automation_operator_execution_status_override_item",
    ) &&
    source.automationOperatorExecutionStatusOverrides.includes(
      "ReceiptItemStatus",
    ) &&
    source.automationOperatorExecutionStatusOverrides.includes(
      "status_overrides_minimum_items",
    ) &&
    source.automationOperatorExecutionStatusOverrides.includes(
      "status_overrides_matches_source_receipt_count",
    ) &&
    source.automationOperatorExecutionStatusOverrides.includes(
      "status_overrides_matches_ready_pack_count",
    ) &&
    source.automationOperatorExecutionStatusOverrides.includes(
      "status_overrides_summary_matches_items",
    ) &&
    source.automationOperatorExecutionStatusOverrides.includes(
      "status_overrides_pack_ranks_are_contiguous",
    ) &&
    source.automationOperatorExecutionStatusOverrides.includes(
      "status_overrides_dispatch_ids_are_unique",
    ) &&
    source.automationOperatorExecutionStatusOverrides.includes(
      "pending_completion_note_null",
    ) &&
    source.automationOperatorExecutionStatusOverrides.includes(
      "completed_at_iso",
    ) &&
    source.automationOperatorExecutionStatusOverrides.includes(
      'status === "blocked" || status === "failed"',
    ) &&
    source.automationOperatorExecutionStatusOverrides.includes(
      "isNonEmptyString(item.completion_note)",
    ) &&
    source.automationOperatorExecutionStatusOverrides.includes(
      "next_heartbeat_input",
    ) &&
    source.automationOperatorExecutionStatusOverrides.includes(
      "writeFileSync(reportPath",
    ) &&
    source.automationOperatorExecutionStatusOverrides.includes(
      "serializeStatusOverridesMarkdown",
    ) &&
    source.automationOperatorExecutionStatusOverrides.includes(
      "serializeStatusOverridesCsv",
    ) &&
    source.automationOperatorExecutionStatusOverrides.includes(
      "serializeReportMarkdown",
    ) &&
    source.automationOperatorExecutionStatusOverrides.includes(
      "serializeReportCsv",
    ) &&
    source.automationOperatorExecutionStatusOverrides.includes(
      "serializeBriefMarkdown",
    ) &&
    source.automationOperatorExecutionStatusOverrides.includes(
      "serializeBriefCsv",
    ) &&
    source.checkContracts.includes(
      "Automation operator execution status overrides",
    ) &&
    source.checkContracts.includes(
      "scripts/check-automation-execution-status-overrides.ts",
    ),
  "Automation execution status override check should validate receipt status evidence, source item parity, report artifacts, and contract aggregation.",
);

expect(
  source.automationOperatorExecutionStatusOverridesUpdate.includes(
    ".artifacts/automation/openrouter-operator-execution-status-overrides.json",
  ) &&
    source.automationOperatorExecutionStatusOverridesUpdate.includes(
      "automation_operator_execution_status_overrides_update",
    ) &&
    source.automationOperatorExecutionStatusOverridesUpdate.includes(
      "ReceiptItemStatus",
    ) &&
    source.automationOperatorExecutionStatusOverridesUpdate.includes(
      "--dispatch-id",
    ) &&
    source.automationOperatorExecutionStatusOverridesUpdate.includes(
      "--pack-rank",
    ) &&
    source.automationOperatorExecutionStatusOverridesUpdate.includes("--all") &&
    source.automationOperatorExecutionStatusOverridesUpdate.includes(
      "--status",
    ) &&
    source.automationOperatorExecutionStatusOverridesUpdate.includes(
      "--note",
    ) &&
    source.automationOperatorExecutionStatusOverridesUpdate.includes(
      "--evidence",
    ) &&
    source.automationOperatorExecutionStatusOverridesUpdate.includes(
      "--verification-command",
    ) &&
    source.automationOperatorExecutionStatusOverridesUpdate.includes(
      "buildSummary",
    ) &&
    source.automationOperatorExecutionStatusOverridesUpdate.includes(
      "updated_items",
    ) &&
    source.automationOperatorExecutionStatusOverridesUpdate.includes(
      "scripts/check-automation-execution-status-overrides.ts",
    ) &&
    source.automationOperatorExecutionStatusOverridesUpdate.includes(
      "scripts/build-automation-operator-dispatch-report.ts",
    ),
  "Automation execution status override updater should provide machine-safe CLI status updates and verification handoff.",
);

expect(
  source.automationOperatorDispatch.includes(
    ".artifacts/automation/openrouter-operator-dispatch.json",
  ) &&
    source.automationOperatorDispatch.includes(
      ".artifacts/automation/openrouter-operator-dispatch.md",
    ) &&
    source.automationOperatorDispatch.includes(
      ".artifacts/automation/openrouter-operator-dispatch.jsonl",
    ) &&
    source.automationOperatorDispatch.includes(
      ".artifacts/automation/openrouter-operator-checklist-report.json",
    ) &&
    source.automationOperatorDispatch.includes(
      'object: "automation_operator_dispatch_plan"',
    ) &&
    source.automationOperatorDispatch.includes(
      "automation_operator_dispatch_item",
    ) &&
    source.automationOperatorDispatch.includes("dispatch_items") &&
    source.automationOperatorDispatch.includes("buildLanes") &&
    source.automationOperatorDispatch.includes("queued_items") &&
    source.automationOperatorDispatch.includes("ready_items") &&
    source.automationOperatorDispatch.includes("ready_dispatch_count") &&
    source.automationOperatorDispatch.includes("next_heartbeat_input") &&
    source.automationOperatorDispatch.includes("serializeMarkdown") &&
    source.automationOperatorDispatch.includes("serializeJsonl") &&
    source.automationOperatorDispatch.includes("assertPlan") &&
    source.checkContracts.includes("Automation operator dispatch") &&
    source.checkContracts.includes(
      "scripts/build-automation-operator-dispatch.ts",
    ),
  "Automation operator dispatch should convert the ready JSONL queue into lane-based JSON, Markdown, and JSONL artifacts with source contract coverage.",
);

expect(
  source.automationOperatorDispatchReport.includes(
    ".artifacts/automation/openrouter-operator-dispatch-report.json",
  ) &&
    source.automationOperatorDispatchReport.includes(
      ".artifacts/automation/openrouter-operator-dispatch-report.md",
    ) &&
    source.automationOperatorDispatchReport.includes(
      ".artifacts/automation/openrouter-operator-dispatch-report.csv",
    ) &&
    source.automationOperatorDispatchReport.includes(
      'object: "automation_operator_dispatch_report"',
    ) &&
    source.automationOperatorDispatchReport.includes(
      'source_object: "automation_operator_dispatch_plan"',
    ) &&
    source.automationOperatorDispatchReport.includes("lane_summaries") &&
    source.automationOperatorDispatchReport.includes("verification_matrix") &&
    source.automationOperatorDispatchReport.includes("risks") &&
    source.automationOperatorDispatchReport.includes("dispatch_id") &&
    source.automationOperatorDispatchReport.includes("evidence_href") &&
    source.automationOperatorDispatchReport.includes("buildLaneSummaries") &&
    source.automationOperatorDispatchReport.includes(
      "buildVerificationMatrix",
    ) &&
    source.automationOperatorDispatchReport.includes("serializeMarkdown") &&
    source.automationOperatorDispatchReport.includes("serializeCsv") &&
    source.automationOperatorDispatchReport.includes(
      "automation_operator_ready_pack",
    ) &&
    source.automationOperatorDispatchReport.includes(
      ".artifacts/automation/openrouter-operator-ready-pack.json",
    ) &&
    source.automationOperatorDispatchReport.includes("buildReadyPack") &&
    source.automationOperatorDispatchReport.includes("assertReadyPack") &&
    source.automationOperatorDispatchReport.includes(
      "serializeReadyPackMarkdown",
    ) &&
    source.automationOperatorDispatchReport.includes("serializeReadyPackCsv") &&
    source.automationOperatorDispatchReport.includes(
      "automation_operator_ready_pack_report",
    ) &&
    source.automationOperatorDispatchReport.includes(
      ".artifacts/automation/openrouter-operator-ready-pack-report.json",
    ) &&
    source.automationOperatorDispatchReport.includes("buildReadyPackReport") &&
    source.automationOperatorDispatchReport.includes("assertReadyPackReport") &&
    source.automationOperatorDispatchReport.includes(
      "direct_closeout_batch_coverage",
    ) &&
    source.automationOperatorDispatchReport.includes(
      "automation_operator_ready_pack_report_direct_closeout_batch_coverage",
    ) &&
    source.automationOperatorDispatchReport.includes("key_limit_summary") &&
    source.automationOperatorDispatchReport.includes("key_limit_support") &&
    source.automationOperatorDispatchReport.includes(
      "data-dashboard-api-key-limit-readiness",
    ) &&
    source.automationOperatorDispatchReport.includes(
      "buildReadyPackStabilityEvidenceItems",
    ) &&
    source.automationOperatorDispatchReport.includes(
      "production_build_artifact_check",
    ) &&
    source.automationOperatorDispatchReport.includes(".output/nitro.json") &&
    source.automationOperatorDispatchReport.includes(
      "self_managed_first_success_controlled_provider",
    ) &&
    source.automationOperatorDispatchReport.includes(
      "openrouter-personal-first-success-smoke.json",
    ) &&
    source.automationOperatorDispatchReport.includes(
      "serializeReadyPackReportMarkdown",
    ) &&
    source.automationOperatorDispatchReport.includes(
      "serializeReadyPackReportCsv",
    ) &&
    source.automationOperatorDispatchReport.includes(
      "automation_operator_execution_receipt",
    ) &&
    source.automationOperatorDispatchReport.includes(
      "automation_operator_execution_receipt_item",
    ) &&
    source.automationOperatorDispatchReport.includes(
      ".artifacts/automation/openrouter-operator-execution-receipt.json",
    ) &&
    source.automationOperatorDispatchReport.includes(
      ".artifacts/automation/openrouter-operator-execution-receipt.md",
    ) &&
    source.automationOperatorDispatchReport.includes(
      ".artifacts/automation/openrouter-operator-execution-receipt.csv",
    ) &&
    source.automationOperatorDispatchReport.includes(
      ".artifacts/automation/openrouter-operator-execution-status-overrides.json",
    ) &&
    source.automationOperatorDispatchReport.includes(
      ".artifacts/automation/openrouter-operator-execution-status-overrides.md",
    ) &&
    source.automationOperatorDispatchReport.includes(
      ".artifacts/automation/openrouter-operator-execution-status-overrides.csv",
    ) &&
    source.automationOperatorDispatchReport.includes(
      ".artifacts/automation/openrouter-operator-execution-status-overrides-brief.json",
    ) &&
    source.automationOperatorDispatchReport.includes(
      ".artifacts/automation/openrouter-operator-execution-status-overrides-brief.md",
    ) &&
    source.automationOperatorDispatchReport.includes(
      ".artifacts/automation/openrouter-operator-execution-status-overrides-brief.csv",
    ) &&
    source.automationOperatorDispatchReport.includes("buildExecutionReceipt") &&
    source.automationOperatorDispatchReport.includes(
      "readExecutionStatusOverrides",
    ) &&
    source.automationOperatorDispatchReport.includes(
      "buildExecutionStatusOverrides",
    ) &&
    source.automationOperatorDispatchReport.includes(
      "buildExecutionStatusOverridesBrief",
    ) &&
    source.automationOperatorDispatchReport.includes(
      "automation_operator_execution_status_overrides",
    ) &&
    source.automationOperatorDispatchReport.includes(
      "automation_operator_execution_status_overrides_brief",
    ) &&
    source.automationOperatorDispatchReport.includes(
      "automation_operator_execution_status_overrides_brief_action",
    ) &&
    source.automationOperatorDispatchReport.includes(
      "automation_operator_execution_status_override_item",
    ) &&
    source.automationOperatorDispatchReport.includes(
      "assertExecutionStatusOverrides",
    ) &&
    source.automationOperatorDispatchReport.includes(
      "assertExecutionStatusOverridesBrief",
    ) &&
    source.automationOperatorDispatchReport.includes(
      "assertExecutionReceipt",
    ) &&
    source.automationOperatorDispatchReport.includes("source_receipt_items") &&
    source.automationOperatorDispatchReport.includes("filtered_items") &&
    source.automationOperatorDispatchReport.includes(
      "filter_receipt_item_status",
    ) &&
    source.automationOperatorDispatchReport.includes(
      "receipt_item_status:all",
    ) &&
    source.automationOperatorDispatchReport.includes("status_overrides") &&
    source.automationOperatorDispatchReport.includes("completed_items") &&
    source.automationOperatorDispatchReport.includes("blocked_items") &&
    source.automationOperatorDispatchReport.includes("failed_items") &&
    source.automationOperatorDispatchReport.includes(
      "serializeExecutionReceiptMarkdown",
    ) &&
    source.automationOperatorDispatchReport.includes(
      "serializeExecutionReceiptCsv",
    ) &&
    source.automationOperatorDispatchReport.includes(
      "serializeExecutionStatusOverridesMarkdown",
    ) &&
    source.automationOperatorDispatchReport.includes(
      "serializeExecutionStatusOverridesCsv",
    ) &&
    source.automationOperatorDispatchReport.includes(
      "serializeExecutionStatusOverridesBriefMarkdown",
    ) &&
    source.automationOperatorDispatchReport.includes(
      "serializeExecutionStatusOverridesBriefCsv",
    ) &&
    source.automationOperatorDispatchReport.includes(
      "execution_status_overrides_brief",
    ) &&
    source.automationOperatorDispatchReport.includes("receipt_status") &&
    source.automationOperatorDispatchReport.includes("pending_items") &&
    source.automationOperatorDispatchReport.includes("completion_note") &&
    source.automationOperatorDispatchReport.includes("assertReport") &&
    source.checkContracts.includes("Automation operator dispatch report") &&
    source.checkContracts.includes(
      "scripts/build-automation-operator-dispatch-report.ts",
    ),
  "Automation operator dispatch report should convert dispatch lanes into JSON, Markdown, and CSV report artifacts with source contract coverage.",
);

expect(
  source.automationWorkOrderParity.includes(
    ".artifacts/automation/openrouter-work-order.json",
  ) &&
    source.automationWorkOrderParity.includes(
      ".artifacts/automation/openrouter-next-input.json",
    ) &&
    source.automationWorkOrderParity.includes(
      ".artifacts/automation/openrouter-next-input.md",
    ) &&
    source.automationWorkOrderParity.includes(
      ".artifacts/automation/openrouter-next-input.csv",
    ) &&
    source.automationWorkOrderParity.includes(
      "billing_support_automation_next_input",
    ) &&
    source.automationWorkOrderParity.includes("ready_work_items") &&
    source.automationWorkOrderParity.includes("blocked_work_items") &&
    source.automationWorkOrderParity.includes("work_item_summary") &&
    source.automationWorkOrderParity.includes(
      ".artifacts/automation/openrouter-work-order.md",
    ) &&
    source.automationWorkOrderParity.includes(
      ".artifacts/automation/openrouter-work-order.csv",
    ) &&
    source.automationWorkOrderParity.includes(
      ".artifacts/automation/openrouter-operator-checklist.json",
    ) &&
    source.automationWorkOrderParity.includes(
      ".artifacts/automation/openrouter-operator-checklist.csv",
    ) &&
    source.automationWorkOrderParity.includes(
      ".artifacts/automation/openrouter-operator-checklist.jsonl",
    ) &&
    source.automationWorkOrderParity.includes(
      ".artifacts/automation/openrouter-operator-dispatch-report.json",
    ) &&
    source.automationWorkOrderParity.includes(
      ".artifacts/automation/openrouter-operator-dispatch-report.md",
    ) &&
    source.automationWorkOrderParity.includes(
      ".artifacts/automation/openrouter-operator-dispatch-report.csv",
    ) &&
    source.automationWorkOrderParity.includes(
      "application/vnd.ai-gateway.automation-work-order+json",
    ) &&
    source.automationWorkOrderParity.includes("fiftyItemWorkOrder") &&
    source.automationWorkOrderParity.includes("minimumItems = 50") &&
    source.automationWorkOrderParity.includes("serializeWorkOrderMarkdown") &&
    source.automationWorkOrderParity.includes("serializeWorkOrderCsv") &&
    source.automationWorkOrderParity.includes("serializeNextInputMarkdown") &&
    source.automationWorkOrderParity.includes("serializeNextInputCsv") &&
    source.automationWorkOrderParity.includes(
      "serializeOperatorChecklistMarkdown",
    ) &&
    source.automationWorkOrderParity.includes(
      "serializeOperatorChecklistJsonl",
    ) &&
    source.automationWorkOrderParity.includes(
      "serializeOperatorChecklistCsv",
    ) &&
    source.automationWorkOrderParity.includes("expectOperatorChecklistShape") &&
    source.automationWorkOrderParity.includes("format=work-order") &&
    source.automationWorkOrderParity.includes("format=work-order-markdown") &&
    source.automationWorkOrderParity.includes("format=work-order-csv") &&
    source.automationWorkOrderParity.includes("format=operator-checklist") &&
    source.automationWorkOrderParity.includes(
      "format=operator-checklist-markdown",
    ) &&
    source.automationWorkOrderParity.includes(
      "format=operator-checklist-jsonl",
    ) &&
    source.automationWorkOrderParity.includes("operator_checklist_markdown") &&
    source.automationWorkOrderParity.includes("operator_checklist_jsonl") &&
    source.automationWorkOrderParity.includes("operator_dispatch_report") &&
    source.automationWorkOrderParity.includes("operator_brief_href") &&
    source.automationWorkOrderParity.includes("format=operator-brief") &&
    source.automationWorkOrderParity.includes("format=operator-brief-csv") &&
    source.automationWorkOrderParity.includes(
      "format=operator-dispatch-report",
    ) &&
    source.automationWorkOrderParity.includes(
      "format=operator-dispatch-report-csv",
    ) &&
    source.automationWorkOrderParity.includes("next_input_markdown") &&
    source.automationWorkOrderParity.includes("next_input_csv") &&
    source.automationWorkOrderParity.includes(
      "automation_work_order_parity_report",
    ) &&
    source.automationWorkOrderParity.includes("writeJsonArtifact") &&
    source.checkContracts.includes("Automation work-order parity") &&
    source.checkContracts.includes(
      "scripts/check-automation-work-order-parity.ts",
    ),
  "Automation work-order parity should compare offline output with OpenAPI example and write machine-readable artifacts.",
);

expect(
  source.supportRoute.includes("support-key-queue-recent-events") &&
    source.supportRoute.includes("support.keyQueueRecentEvents") &&
    source.supportRoute.includes("support.keyQueueRecentEventApplyAudit") &&
    source.supportRoute.includes("support.keyQueueRecentEventDryRun") &&
    source.supportRoute.includes("support.keyQueueRecentEventManifest") &&
    source.supportRoute.includes(
      "support.keyQueueRecentEventManifestMarkdown",
    ) &&
    source.supportRoute.includes("support.keyQueueRecentEventManifestCsv") &&
    source.supportRoute.includes("support.keyQueueRecentEventRunbook") &&
    source.supportRoute.includes(
      "support.keyQueueRecentEventRuntimeManifest",
    ) &&
    source.supportRoute.includes("support.keyQueueRecentEventWorkOrder") &&
    source.supportRoute.includes(
      "support.billingOpsTicketManifestWorkOrderMarkdown",
    ) &&
    source.supportRoute.includes(
      "support.billingOpsTicketManifestWorkOrderCsv",
    ) &&
    source.supportRoute.includes(
      "support.billingOpsTicketManifestOperatorChecklist",
    ) &&
    source.supportRoute.includes(
      "support.billingOpsTicketManifestOperatorChecklistMarkdown",
    ) &&
    source.supportRoute.includes(
      "support.billingOpsTicketManifestOperatorChecklistJsonl",
    ) &&
    source.supportRoute.includes(
      "support.billingOpsTicketManifestOperatorChecklistCsv",
    ) &&
    source.supportRoute.includes(
      "support.billingOpsTicketManifestOperatorExecutionReceipt",
    ) &&
    source.supportRoute.includes(
      "support.billingOpsTicketManifestOperatorExecutionReceiptMarkdown",
    ) &&
    source.supportRoute.includes(
      "support.billingOpsTicketManifestOperatorExecutionReceiptCsv",
    ) &&
    source.supportRoute.includes(
      "support.billingOpsTicketManifestOperatorDispatch",
    ) &&
    source.supportRoute.includes(
      "support.billingOpsTicketManifestOperatorDispatchMarkdown",
    ) &&
    source.supportRoute.includes(
      "support.billingOpsTicketManifestOperatorDispatchJsonl",
    ) &&
    source.supportRoute.includes(
      "support.billingOpsTicketManifestOperatorDispatchCsv",
    ) &&
    source.supportRoute.includes(
      "support.billingOpsTicketManifestNextInputMarkdown",
    ) &&
    source.supportRoute.includes(
      "support.billingOpsTicketManifestNextInputCsv",
    ) &&
    source.supportRoute.includes("format=next-input-markdown") &&
    source.supportRoute.includes("format=next-input-csv") &&
    source.supportRoute.includes("format=work-order-markdown") &&
    source.supportRoute.includes("format=work-order-csv") &&
    source.supportRoute.includes("format=operator-checklist") &&
    source.supportRoute.includes("format=operator-checklist-markdown") &&
    source.supportRoute.includes("format=operator-checklist-jsonl") &&
    source.supportRoute.includes("format=operator-checklist-csv") &&
    source.supportRoute.includes("format=operator-dispatch") &&
    source.supportRoute.includes("format=operator-dispatch-markdown") &&
    source.supportRoute.includes("format=operator-dispatch-jsonl") &&
    source.supportRoute.includes("format=operator-dispatch-csv") &&
    source.supportRoute.includes("format=operator-dispatch-report") &&
    source.supportRoute.includes("format=operator-dispatch-report-markdown") &&
    source.supportRoute.includes("format=operator-dispatch-report-csv") &&
    source.supportRoute.includes("format=operator-brief") &&
    source.supportRoute.includes("format=operator-brief-markdown") &&
    source.supportRoute.includes("format=operator-brief-csv") &&
    source.supportRoute.includes("format=operator-ready-pack") &&
    source.supportRoute.includes("format=operator-ready-pack-markdown") &&
    source.supportRoute.includes("format=operator-ready-pack-csv") &&
    source.supportRoute.includes("format=operator-ready-pack-report") &&
    source.supportRoute.includes(
      "format=operator-ready-pack-report-markdown",
    ) &&
    source.supportRoute.includes("format=operator-ready-pack-report-csv") &&
    source.supportRoute.includes("format=operator-execution-receipt") &&
    source.supportRoute.includes(
      "format=operator-execution-receipt-markdown",
    ) &&
    source.supportRoute.includes("format=operator-execution-receipt-csv") &&
    source.supportRoute.includes(
      'data-contract-marker="support-operator-execution-receipt-evidence-board"',
    ) &&
    source.supportRoute.includes(
      'data-contract-marker="support-operator-execution-receipt-row-loader"',
    ) &&
    source.supportRoute.includes("SupportOperatorExecutionReceiptRowsBoard") &&
    source.supportRoute.includes("readOperatorExecutionReceiptRows") &&
    source.supportRoute.includes("buildOperatorExecutionReceiptRowHandoff") &&
    source.supportRoute.includes("buildOperatorExecutionStatusOverrideDraft") &&
    source.supportRoute.includes(
      "data-operator-execution-receipt-status-filter",
    ) &&
    source.supportRoute.includes("data-operator-execution-receipt-load") &&
    source.supportRoute.includes("data-operator-execution-receipt-copy") &&
    source.supportRoute.includes(
      "data-operator-execution-status-override-draft",
    ) &&
    source.supportRoute.includes(
      "data-operator-execution-status-override-command",
    ) &&
    source.supportRoute.includes(
      "data-operator-execution-status-override-artifact",
    ) &&
    source.supportRoute.includes(
      "scripts/update-automation-execution-status-overrides.ts",
    ) &&
    source.supportRoute.includes(
      "automation_operator_execution_status_override_item",
    ) &&
    source.supportRoute.includes("source_evidence_href") &&
    source.supportRoute.includes("override_evidence_href") &&
    source.supportRoute.includes("effective_evidence_href") &&
    source.supportRoute.includes(
      "format=operator-execution-status-overrides",
    ) &&
    source.supportRoute.includes(
      "format=operator-execution-status-overrides-markdown",
    ) &&
    source.supportRoute.includes(
      "format=operator-execution-status-overrides-csv",
    ) &&
    source.supportRoute.includes(
      "format=operator-execution-status-overrides-report",
    ) &&
    source.supportRoute.includes(
      "format=operator-execution-status-overrides-report-markdown",
    ) &&
    source.supportRoute.includes(
      "format=operator-execution-status-overrides-report-csv",
    ) &&
    source.supportRoute.includes(
      "format=operator-execution-status-overrides-brief",
    ) &&
    source.supportRoute.includes(
      "format=operator-execution-status-overrides-brief-markdown",
    ) &&
    source.supportRoute.includes(
      "format=operator-execution-status-overrides-brief-csv",
    ) &&
    source.supportRoute.includes("format=runtime-blockers") &&
    source.supportRoute.includes("format=runtime-blockers-markdown") &&
    source.supportRoute.includes("format=runtime-blockers-csv") &&
    source.supportRoute.includes("format=runtime-remediation-plan") &&
    source.supportRoute.includes("format=runtime-remediation-plan-markdown") &&
    source.supportRoute.includes("format=runtime-remediation-plan-csv") &&
    source.supportRoute.includes("format=routing-diagnostic") &&
    source.supportRoute.includes("format=routing-diagnostic-markdown") &&
    source.supportRoute.includes("format=routing-diagnostic-csv") &&
    source.supportRoute.includes("format=routing-diagnostic-ticket") &&
    source.supportRoute.includes("support_action=api_key_create_failure") &&
    source.supportRoute.includes(
      "apply_status=recorded&format=support-action-log",
    ) &&
    source.supportRoute.includes(
      "apply_status=recorded&format=support-action-log-markdown",
    ) &&
    source.supportRoute.includes(
      "apply_status=recorded&format=support-action-log-csv",
    ) &&
    source.supportRoute.includes(
      "support.billingOpsTicketManifestRuntimeBlockers",
    ) &&
    source.supportRoute.includes(
      "support.billingOpsTicketManifestRuntimeRemediationPlan",
    ) &&
    source.supportRoute.includes(
      "support.billingOpsTicketManifestRoutingDiagnostic",
    ) &&
    source.supportRoute.includes(
      "support.billingOpsTicketManifestRoutingDiagnosticTicket",
    ) &&
    source.supportRoute.includes("support.billingOpsApiKeyCreateFailureLog") &&
    source.supportRoute.includes(
      "support.billingOpsApiKeyCreateFailureMarkdown",
    ) &&
    source.supportRoute.includes("support.billingOpsApiKeyCreateFailureCsv") &&
    source.supportRoute.includes("work_item_status=ready") &&
    source.supportRoute.includes("support.keyQueueRecentEventTicket"),
  "Support page should render key-risk recent_events, API key create-failure intake, execution receipt evidence board, and direct JSON/Markdown/CSV automation evidence links.",
);

expect(
  source.i18n.includes("support.billingOpsTicketManifestNextInputMarkdown") &&
    source.i18n.includes(
      "support.billingOpsTicketManifestNextInputMarkdownBody",
    ) &&
    source.i18n.includes(
      "support.billingOpsTicketManifestOperatorExecutionStatusOverridesBrief",
    ) &&
    source.i18n.includes(
      "support.billingOpsTicketManifestOperatorExecutionStatusOverridesBriefMarkdown",
    ) &&
    source.i18n.includes(
      "support.billingOpsTicketManifestOperatorExecutionStatusOverridesBriefCsv",
    ) &&
    source.i18n.includes("support.billingOpsApiKeyCreateFailureLog") &&
    source.i18n.includes("support.billingOpsApiKeyCreateFailureMarkdown") &&
    source.i18n.includes("support.billingOpsApiKeyCreateFailureCsv") &&
    source.i18n.includes("support.billingOpsTicketManifestNextInputCsv") &&
    source.i18n.includes("support.billingOpsTicketManifestNextInputCsvBody") &&
    source.i18n.includes("support.billingOpsTicketManifestRuntimeBlockers") &&
    source.i18n.includes(
      "support.billingOpsTicketManifestRuntimeBlockersMarkdown",
    ) &&
    source.i18n.includes(
      "support.billingOpsTicketManifestRuntimeBlockersCsv",
    ) &&
    source.i18n.includes(
      "support.billingOpsTicketManifestRuntimeRemediationPlan",
    ) &&
    source.i18n.includes(
      "support.billingOpsTicketManifestRuntimeRemediationPlanMarkdown",
    ) &&
    source.i18n.includes(
      "support.billingOpsTicketManifestRuntimeRemediationPlanCsv",
    ) &&
    source.i18n.includes("support.billingOpsTicketManifestRoutingDiagnostic") &&
    source.i18n.includes(
      "support.billingOpsTicketManifestRoutingDiagnosticMarkdown",
    ) &&
    source.i18n.includes(
      "support.billingOpsTicketManifestRoutingDiagnosticCsv",
    ) &&
    source.i18n.includes("support.keyQueueRecentEventManifestMarkdown") &&
    source.i18n.includes("support.keyQueueRecentEventManifestCsv") &&
    source.i18n.includes("下一步输入 Markdown") &&
    source.i18n.includes("下一步输入 CSV") &&
    source.i18n.includes("support.billingOpsTicketManifestWorkOrderMarkdown") &&
    source.i18n.includes(
      "support.billingOpsTicketManifestWorkOrderMarkdownBody",
    ) &&
    source.i18n.includes("support.billingOpsTicketManifestWorkOrderCsv") &&
    source.i18n.includes("support.billingOpsTicketManifestWorkOrderCsvBody") &&
    source.i18n.includes("support.billingOpsTicketManifestOperatorChecklist") &&
    source.i18n.includes(
      "support.billingOpsTicketManifestOperatorChecklistMarkdown",
    ) &&
    source.i18n.includes(
      "support.billingOpsTicketManifestOperatorChecklistMarkdownBody",
    ) &&
    source.i18n.includes(
      "support.billingOpsTicketManifestOperatorChecklistJsonl",
    ) &&
    source.i18n.includes(
      "support.billingOpsTicketManifestOperatorChecklistJsonlBody",
    ) &&
    source.i18n.includes(
      "support.billingOpsTicketManifestOperatorChecklistCsv",
    ) &&
    source.i18n.includes("support.billingOpsTicketManifestOperatorDispatch") &&
    source.i18n.includes(
      "support.billingOpsTicketManifestOperatorDispatchReport",
    ) &&
    source.i18n.includes("support.keyQueueRecentEventOperatorDispatchReport") &&
    source.i18n.includes(
      "support.billingOpsTicketManifestOperatorDispatchJsonl",
    ) &&
    source.i18n.includes("Operator dispatch") &&
    source.i18n.includes("Execution receipt") &&
    source.i18n.includes("Runtime blockers") &&
    source.i18n.includes("执行回执") &&
    source.i18n.includes("运行时阻塞") &&
    source.i18n.includes("运行时修复计划") &&
    source.i18n.includes("Operator 调度") &&
    source.i18n.includes("工单 Markdown") &&
    source.i18n.includes("工单 CSV") &&
    source.i18n.includes("Ready 执行清单") &&
    source.i18n.includes("Ready 清单 Markdown") &&
    source.i18n.includes("Ready 清单 CSV"),
  "Support i18n should include English and Chinese labels for next-input, work-order, and operator checklist exports.",
);

expect(
  source.supportRoute.includes(
    "/api/billing/key-risk-remediation/audit?limit=25&offset=0&key_risk=",
  ) &&
    source.supportRoute.includes("billing.key_risk_remediation.apply") &&
    source.supportRoute.includes("billing.key_risk_remediation.preview") &&
    source.supportRoute.includes(
      "billing.support_ticket_manifest.next_input",
    ) &&
    source.supportRoute.includes(
      "billing.support_ticket_manifest.next_input.markdown",
    ) &&
    source.supportRoute.includes(
      "billing.support_ticket_manifest.next_input.csv",
    ) &&
    source.supportRoute.includes("billing.support_automation_runbook") &&
    source.supportRoute.includes("billing.automation_runtime_manifest") &&
    source.supportRoute.includes("billing.support_automation_work_order") &&
    source.supportRoute.includes("billing.support_operator_dispatch") &&
    source.supportRoute.includes("billing.support_operator_dispatch.jsonl") &&
    source.supportRoute.includes("billing.support_ticket_draft"),
  "Support page should expose audit, dry-run, manifest JSON/Markdown/CSV, runbook, runtime-manifest, and ticket recent_events actions.",
);

expect(
  source.dashboardRoute.includes("type BillingKeyRiskQueueLocator") &&
    source.dashboardRoute.includes("buildBillingKeyRecentEventsInline") &&
    source.dashboardRoute.includes(
      "recent_events=${buildBillingKeyRecentEventsInline",
    ) &&
    source.dashboardRoute.includes(
      "recent_events: ${buildBillingKeyRecentEventsInline",
    ) &&
    source.dashboardRoute.includes("billing.key_risk_remediation.apply") &&
    source.dashboardRoute.includes(
      "billing.support_ticket_manifest.next_input",
    ) &&
    source.dashboardRoute.includes("billing.support_automation_runbook"),
  "Dashboard handoff should keep typed key-risk recent_events in reports, selected queue handoff, and queue matrix.",
);

expect(
  source.supportApi.includes(
    'const automationCadence = "FREQ=MINUTELY;INTERVAL=15"',
  ) &&
    source.supportApi.includes(
      "minimum_meaningful_items: automationMinimumMeaningfulItems",
    ) &&
    source.supportApi.includes("work_mode: automationWorkMode") &&
    source.supportApi.includes('"runtime-manifest"') &&
    source.supportApi.includes('"work-order"') &&
    source.supportApi.includes('"work-order-markdown"') &&
    source.supportApi.includes('"work-order-csv"') &&
    source.supportApi.includes('"next-input-markdown"') &&
    source.supportApi.includes('"next-input-csv"') &&
    source.supportApi.includes('"operator-checklist"') &&
    source.supportApi.includes('"operator-checklist-markdown"') &&
    source.supportApi.includes('"operator-checklist-jsonl"') &&
    source.supportApi.includes('"operator-checklist-csv"') &&
    source.supportApi.includes('"operator-dispatch"') &&
    source.supportApi.includes('"operator-dispatch-markdown"') &&
    source.supportApi.includes('"operator-dispatch-jsonl"') &&
    source.supportApi.includes('"operator-dispatch-csv"') &&
    source.supportApi.includes('"operator-dispatch-report"') &&
    source.supportApi.includes('"operator-dispatch-report-markdown"') &&
    source.supportApi.includes('"operator-dispatch-report-csv"') &&
    source.supportApi.includes('"operator-brief"') &&
    source.supportApi.includes('"operator-brief-markdown"') &&
    source.supportApi.includes('"operator-brief-csv"') &&
    source.supportApi.includes('"operator-ready-pack"') &&
    source.supportApi.includes('"operator-ready-pack-markdown"') &&
    source.supportApi.includes('"operator-ready-pack-csv"') &&
    source.supportApi.includes('"operator-ready-pack-report"') &&
    source.supportApi.includes('"operator-ready-pack-report-markdown"') &&
    source.supportApi.includes('"operator-ready-pack-report-csv"') &&
    source.supportApi.includes('"operator-execution-receipt"') &&
    source.supportApi.includes('"operator-execution-receipt-markdown"') &&
    source.supportApi.includes('"operator-execution-receipt-csv"') &&
    source.supportApi.includes("POST: async") &&
    source.supportApi.includes("billing_support_operator_apply_receipt") &&
    source.supportApi.includes("readOperatorApplyRequestBody") &&
    source.supportApi.includes("selectOperatorApplyRequestItem") &&
    source.supportApi.includes("buildManifestAutomationOperatorApplyReceipt") &&
    source.supportApi.includes('"operator-execution-status-overrides"') &&
    source.supportApi.includes(
      '"operator-execution-status-overrides-markdown"',
    ) &&
    source.supportApi.includes('"operator-execution-status-overrides-csv"') &&
    source.supportApi.includes(
      '"operator-execution-status-overrides-report"',
    ) &&
    source.supportApi.includes(
      '"operator-execution-status-overrides-report-markdown"',
    ) &&
    source.supportApi.includes(
      '"operator-execution-status-overrides-report-csv"',
    ) &&
    source.supportApi.includes('"operator-execution-status-overrides-brief"') &&
    source.supportApi.includes(
      '"operator-execution-status-overrides-brief-markdown"',
    ) &&
    source.supportApi.includes(
      '"operator-execution-status-overrides-brief-csv"',
    ) &&
    source.supportApi.includes('"runtime-blockers"') &&
    source.supportApi.includes('"runtime-blockers-markdown"') &&
    source.supportApi.includes('"runtime-blockers-csv"') &&
    source.supportApi.includes('"runtime-remediation-plan"') &&
    source.supportApi.includes('"runtime-remediation-plan-markdown"') &&
    source.supportApi.includes('"runtime-remediation-plan-csv"') &&
    source.supportApi.includes('"routing-diagnostic"') &&
    source.supportApi.includes('"routing-diagnostic-markdown"') &&
    source.supportApi.includes('"routing-diagnostic-csv"') &&
    source.supportApi.includes('"routing-diagnostic-ticket"') &&
    source.supportApi.includes(
      "application/vnd.ai-gateway.runtime-blockers+json",
    ) &&
    source.supportApi.includes(
      "application/vnd.ai-gateway.runtime-remediation-plan+json",
    ) &&
    source.supportApi.includes(
      "application/vnd.ai-gateway.routing-diagnostic+json",
    ) &&
    source.supportApi.includes("RuntimeBlockerArtifact") &&
    source.supportApi.includes("RuntimeRemediationPlan") &&
    source.supportApi.includes("RoutingSupportDiagnosticPackage") &&
    source.supportApi.includes("RoutingSupportDiagnosticTicketDraft") &&
    source.supportApi.includes("readRuntimeBlockersArtifact") &&
    source.supportApi.includes("buildRuntimeRemediationPlan") &&
    source.supportApi.includes("buildRoutingSupportDiagnosticPackage") &&
    source.supportApi.includes("buildRoutingSupportDiagnosticTicketDraft") &&
    source.supportApi.includes("serializeRoutingSupportDiagnosticMarkdown") &&
    source.supportApi.includes("serializeRoutingSupportDiagnosticCsv") &&
    source.supportApi.includes("serializeRuntimeBlockersMarkdown") &&
    source.supportApi.includes("serializeRuntimeBlockersCsv") &&
    source.supportApi.includes("serializeRuntimeRemediationPlanMarkdown") &&
    source.supportApi.includes("serializeRuntimeRemediationPlanCsv") &&
    source.supportApi.includes(
      ".artifacts/automation/openrouter-runtime-blockers.json",
    ) &&
    source.supportApi.includes("work_item_status") &&
    source.supportApi.includes("receipt_item_status") &&
    source.supportApi.includes("ReceiptItemStatusFilter") &&
    source.supportApi.includes("isReceiptItemStatusFilter") &&
    source.supportApi.includes("countReceiptItemsByStatus") &&
    source.supportApi.includes("filter_receipt_item_status") &&
    source.supportApi.includes("source_receipt_items") &&
    source.supportApi.includes("filtered_items") &&
    source.supportApi.includes(
      ".artifacts/automation/openrouter-operator-execution-status-overrides.json",
    ) &&
    source.supportApi.includes("serializeAutomationWorkOrderMarkdown") &&
    source.supportApi.includes("serializeAutomationWorkOrderCsv") &&
    source.supportApi.includes("serializeAutomationNextInputMarkdown") &&
    source.supportApi.includes("serializeAutomationNextInputCsv") &&
    source.supportApi.includes(
      "serializeAutomationOperatorChecklistMarkdown",
    ) &&
    source.supportApi.includes("serializeAutomationOperatorChecklistJsonl") &&
    source.supportApi.includes("serializeAutomationOperatorChecklistCsv") &&
    source.supportApi.includes("buildManifestAutomationOperatorDispatch") &&
    source.supportApi.includes("serializeAutomationOperatorDispatchMarkdown") &&
    source.supportApi.includes("serializeAutomationOperatorDispatchJsonl") &&
    source.supportApi.includes("serializeAutomationOperatorDispatchCsv") &&
    source.supportApi.includes(
      "buildManifestAutomationOperatorDispatchReport",
    ) &&
    source.supportApi.includes("buildManifestAutomationOperatorBrief") &&
    source.supportApi.includes("buildManifestAutomationOperatorReadyPack") &&
    source.supportApi.includes(
      "buildManifestAutomationOperatorReadyPackReport",
    ) &&
    source.supportApi.includes(
      "buildManifestAutomationOperatorExecutionReceipt",
    ) &&
    source.supportApi.includes(
      "serializeAutomationOperatorDispatchReportMarkdown",
    ) &&
    source.supportApi.includes(
      "serializeAutomationOperatorDispatchReportCsv",
    ) &&
    source.supportApi.includes("serializeAutomationOperatorBriefMarkdown") &&
    source.supportApi.includes("serializeAutomationOperatorBriefCsv") &&
    source.supportApi.includes(
      "serializeAutomationOperatorReadyPackMarkdown",
    ) &&
    source.supportApi.includes("serializeAutomationOperatorReadyPackCsv") &&
    source.supportApi.includes(
      "serializeAutomationOperatorReadyPackReportMarkdown",
    ) &&
    source.supportApi.includes(
      "serializeAutomationOperatorReadyPackReportCsv",
    ) &&
    source.supportApi.includes(
      "serializeAutomationOperatorExecutionReceiptMarkdown",
    ) &&
    source.supportApi.includes(
      "serializeAutomationOperatorExecutionReceiptCsv",
    ) &&
    source.supportApi.includes(
      "application/vnd.ai-gateway.operator-dispatch+json",
    ) &&
    source.supportApi.includes("billing_support_operator_dispatch_plan") &&
    source.supportApi.includes("billing_support_operator_dispatch_item") &&
    source.supportApi.includes("billing_support_operator_dispatch_lane") &&
    source.supportApi.includes("billing_support_operator_dispatch_report") &&
    source.supportApi.includes(
      "billing_support_operator_remediation_review_evidence",
    ) &&
    source.supportApi.includes("remediation_review_evidence") &&
    source.supportApi.includes("remediation_audit_evidence_href") &&
    source.supportApi.includes("billing_support_operator_brief") &&
    source.supportApi.includes("billing_support_operator_brief_lane") &&
    source.supportApi.includes("billing_support_operator_ready_pack") &&
    source.supportApi.includes("billing_support_operator_ready_pack_item") &&
    source.supportApi.includes(
      "billing_support_operator_ready_pack_closeout_replay_execution",
    ) &&
    source.supportApi.includes("closeout_replay_execution") &&
    source.supportApi.includes(
      "buildOperatorReadyPackCloseoutReplayExecution",
    ) &&
    source.supportApi.includes(
      "serializeReadyPackCloseoutReplayExecutionInline",
    ) &&
    source.supportApi.includes("billing_support_operator_ready_pack_report") &&
    source.supportApi.includes(
      "billing_support_operator_ready_pack_report_lane",
    ) &&
    source.supportApi.includes(
      "billing_support_operator_ready_pack_report_verification",
    ) &&
    source.supportApi.includes(
      "billing_support_operator_ready_pack_report_check",
    ) &&
    source.supportApi.includes("billing_support_operator_execution_receipt") &&
    source.supportApi.includes(
      "billing_support_operator_execution_receipt_item",
    ) &&
    source.automationOperatorDispatchReport.includes("source_evidence_href") &&
    source.automationOperatorDispatchReport.includes(
      "override_evidence_href",
    ) &&
    source.automationOperatorDispatchReport.includes(
      "effective_evidence_href",
    ) &&
    source.supportApi.includes(
      "billing_support_operator_dispatch_report_lane",
    ) &&
    source.supportApi.includes(
      "billing_support_operator_dispatch_report_verification",
    ) &&
    source.supportApi.includes("work_order_markdown_href") &&
    source.supportApi.includes("work_order_csv_href") &&
    source.supportApi.includes("operator_checklist_href") &&
    source.supportApi.includes("operator_checklist_ready_href") &&
    source.supportApi.includes("operator_checklist_blocked_href") &&
    source.supportApi.includes("operator_checklist_markdown_href") &&
    source.supportApi.includes("operator_checklist_jsonl_href") &&
    source.supportApi.includes("operator_dispatch_href") &&
    source.supportApi.includes("operator_dispatch_jsonl_href") &&
    source.supportApi.includes("operator_dispatch_report_href") &&
    source.supportApi.includes("operator_dispatch_report_csv_href") &&
    source.supportApi.includes("operator_brief_href") &&
    source.supportApi.includes("operator_brief_csv_href") &&
    source.supportApi.includes("operator_ready_pack_report_href") &&
    source.supportApi.includes("operator_ready_pack_report_csv_href") &&
    source.supportApi.includes("operator_execution_receipt_href") &&
    source.supportApi.includes("operator_execution_receipt_csv_href") &&
    source.supportApi.includes("operator_execution_status_overrides_href") &&
    source.supportApi.includes(
      "operator_execution_status_overrides_report_href",
    ) &&
    source.supportApi.includes(
      "serializeAutomationOperatorExecutionStatusOverridesMarkdown",
    ) &&
    source.supportApi.includes(
      "serializeAutomationOperatorExecutionStatusOverridesReportCsv",
    ) &&
    source.supportApi.includes(
      "buildManifestAutomationOperatorExecutionStatusOverridesBrief",
    ) &&
    source.supportApi.includes(
      "serializeAutomationOperatorExecutionStatusOverridesBriefMarkdown",
    ) &&
    source.supportApi.includes(
      "serializeAutomationOperatorExecutionStatusOverridesBriefCsv",
    ) &&
    source.supportApi.includes(
      "operator_execution_status_overrides_brief_href",
    ) &&
    source.supportApi.includes("next_input_markdown_href") &&
    source.supportApi.includes("next_input_csv_href") &&
    source.supportApi.includes("ready_work_items") &&
    source.supportApi.includes("blocked_work_items") &&
    source.supportApi.includes("work_item_summary") &&
    source.supportApi.includes("serializeNextInputWorkItem") &&
    source.supportApi.includes("buildManifestAutomationRuntimeManifest") &&
    source.supportApi.includes("buildManifestAutomationWorkOrder") &&
    source.supportApi.includes("buildManifestAutomationOperatorChecklist") &&
    source.supportApi.includes(
      "application/vnd.ai-gateway.automation-runtime-manifest+json",
    ) &&
    source.supportApi.includes(
      "application/vnd.ai-gateway.automation-work-order+json",
    ) &&
    source.supportApi.includes(
      "application/vnd.ai-gateway.operator-checklist+json",
    ) &&
    source.supportApi.includes("runtime_manifest_href") &&
    source.supportApi.includes("work_order_href") &&
    source.supportApi.includes("work_items") &&
    source.supportApi.includes("operator_action") &&
    source.supportApi.includes("status_reason") &&
    source.supportApi.includes("verification_command") &&
    source.supportApi.includes("acceptance_report") &&
    source.supportApi.includes("blocker_taxonomy") &&
    source.supportApi.includes("next_heartbeat_input") &&
    source.supportApi.includes("const requiredWorkItems") &&
    source.supportApi.includes("recommendedOrder.map") &&
    source.supportApi.includes("recent_events: queue.recent_events") &&
    source.supportApi.includes("buildQueueRecentEvents"),
  "Support ticket next-input API should preserve 15-minute cadence, 50+ work, task_queue, and recent_events evidence.",
);

expect(
  source.openapiContract.includes("const automationWorkOrderExample") &&
    source.openapiContract.includes("fiftyItemWorkOrder") &&
    source.openapiContract.includes(
      "50-item billing support automation work order",
    ) &&
    source.openapiContract.includes("Array.from({ length: 50 }") &&
    source.openapiContract.includes(
      'object: "billing_support_automation_work_order"',
    ) &&
    source.openapiContract.includes("acceptance_report") &&
    source.openapiContract.includes("next_heartbeat_input") &&
    source.openapiContract.includes("work_order_href") &&
    source.openapiContract.includes("work_order_markdown_href") &&
    source.openapiContract.includes("work_order_csv_href") &&
    source.openapiContract.includes("automationOperatorChecklistSchema") &&
    source.openapiContract.includes("automationOperatorDispatchSchema") &&
    source.openapiContract.includes("automationOperatorDispatchReportSchema") &&
    source.openapiContract.includes(
      "automationOperatorReadyPackReportSchema",
    ) &&
    source.openapiContract.includes(
      "automationOperatorExecutionReceiptSchema",
    ) &&
    source.openapiContract.includes("receipt_item_status") &&
    source.openapiContract.includes("filter_receipt_item_status") &&
    source.openapiContract.includes("source_receipt_items") &&
    source.openapiContract.includes("filtered_items") &&
    source.openapiContract.includes("operator_checklist_href") &&
    source.openapiContract.includes("operator_checklist_ready_href") &&
    source.openapiContract.includes("operator_checklist_markdown_href") &&
    source.openapiContract.includes("operator_checklist_jsonl_href") &&
    source.openapiContract.includes("operator_dispatch_href") &&
    source.openapiContract.includes("operator_dispatch_jsonl_href") &&
    source.openapiContract.includes("operator_dispatch_report_href") &&
    source.openapiContract.includes("operator_dispatch_report_csv_href") &&
    source.openapiContract.includes("next_input_markdown_href") &&
    source.openapiContract.includes("next_input_csv_href") &&
    source.openapiContract.includes("ready_work_items") &&
    source.openapiContract.includes("blocked_work_items") &&
    source.openapiContract.includes("work_item_summary") &&
    source.openapiContract.includes("operator-checklist") &&
    source.openapiContract.includes("operator-checklist-markdown") &&
    source.openapiContract.includes("operator-checklist-jsonl") &&
    source.openapiContract.includes("operator-dispatch") &&
    source.openapiContract.includes("operator-dispatch-markdown") &&
    source.openapiContract.includes("operator-dispatch-jsonl") &&
    source.openapiContract.includes("next-input-markdown") &&
    source.openapiContract.includes("next-input-csv") &&
    source.openapiContract.includes("operator-checklist-csv") &&
    source.openapiContract.includes("operator-dispatch-csv") &&
    source.openapiContract.includes("operator-dispatch-report") &&
    source.openapiContract.includes("operator-dispatch-report-markdown") &&
    source.openapiContract.includes("operator-dispatch-report-csv") &&
    source.openapiContract.includes("operator-brief") &&
    source.openapiContract.includes("operator-brief-markdown") &&
    source.openapiContract.includes("operator-brief-csv") &&
    source.openapiContract.includes("operator-ready-pack") &&
    source.openapiContract.includes("operator-ready-pack-markdown") &&
    source.openapiContract.includes("operator-ready-pack-csv") &&
    source.openapiContract.includes("operator-ready-pack-report") &&
    source.openapiContract.includes("operator-ready-pack-report-markdown") &&
    source.openapiContract.includes("operator-ready-pack-report-csv") &&
    source.openapiContract.includes("operator-execution-receipt") &&
    source.openapiContract.includes("operator-execution-receipt-markdown") &&
    source.openapiContract.includes("operator-execution-receipt-csv") &&
    source.openapiContract.includes("operator-execution-status-overrides") &&
    source.openapiContract.includes(
      "operator-execution-status-overrides-markdown",
    ) &&
    source.openapiContract.includes(
      "operator-execution-status-overrides-csv",
    ) &&
    source.openapiContract.includes(
      "operator-execution-status-overrides-report",
    ) &&
    source.openapiContract.includes(
      "operator-execution-status-overrides-brief",
    ) &&
    source.openapiContract.includes(
      "operator-execution-status-overrides-brief-markdown",
    ) &&
    source.openapiContract.includes(
      "operator-execution-status-overrides-brief-csv",
    ) &&
    source.openapiContract.includes(
      "billing_support_operator_execution_status_overrides_brief",
    ) &&
    source.openapiContract.includes(
      "application/vnd.ai-gateway.operator-execution-status-overrides-brief+json",
    ) &&
    source.openapiContract.includes("runtime-blockers") &&
    source.openapiContract.includes("runtime-blockers-markdown") &&
    source.openapiContract.includes("runtime-blockers-csv") &&
    source.openapiContract.includes("runtime-remediation-plan") &&
    source.openapiContract.includes("runtime-remediation-plan-markdown") &&
    source.openapiContract.includes("runtime-remediation-plan-csv") &&
    source.openapiContract.includes("routing-diagnostic") &&
    source.openapiContract.includes("routing-diagnostic-markdown") &&
    source.openapiContract.includes("routing-diagnostic-csv") &&
    source.openapiContract.includes("routing-diagnostic-ticket") &&
    source.openapiContract.includes(
      "application/vnd.ai-gateway.runtime-blockers+json",
    ) &&
    source.openapiContract.includes(
      "application/vnd.ai-gateway.runtime-remediation-plan+json",
    ) &&
    source.openapiContract.includes(
      "application/vnd.ai-gateway.routing-diagnostic+json",
    ) &&
    source.openapiContract.includes("automation_runtime_blockers") &&
    source.openapiContract.includes("automation_runtime_blocker_record") &&
    source.openapiContract.includes("automation_runtime_remediation_plan") &&
    source.openapiContract.includes("automation_runtime_remediation_item") &&
    source.openapiContract.includes("routing_support_diagnostic_package") &&
    source.openapiContract.includes("routing_support_diagnostic_check") &&
    source.openapiContract.includes(
      "routing_diagnostic_support_ticket_draft",
    ) &&
    source.openapiContract.includes("work_item_status") &&
    source.openapiContract.includes(
      "application/vnd.ai-gateway.operator-checklist+json",
    ) &&
    source.openapiContract.includes(
      "application/vnd.ai-gateway.operator-dispatch+json",
    ) &&
    source.openapiContract.includes("billing_support_operator_dispatch_plan") &&
    source.openapiContract.includes("billing_support_operator_dispatch_item") &&
    source.openapiContract.includes("billing_support_operator_dispatch_lane") &&
    source.openapiContract.includes(
      "billing_support_operator_dispatch_report",
    ) &&
    source.openapiContract.includes(
      "billing_support_operator_remediation_review_evidence",
    ) &&
    source.openapiContract.includes("remediation_review_evidence") &&
    source.openapiContract.includes("billing_support_operator_brief") &&
    source.openapiContract.includes("billing_support_operator_brief_lane") &&
    source.openapiContract.includes("billing_support_operator_ready_pack") &&
    source.openapiContract.includes(
      "billing_support_operator_ready_pack_item",
    ) &&
    source.openapiContract.includes(
      "billing_support_operator_ready_pack_closeout_replay_execution",
    ) &&
    source.openapiContract.includes("closeout_replay_execution") &&
    source.openapiContract.includes("close_ready_status") &&
    source.openapiContract.includes("hold_required_statuses") &&
    source.openapiContract.includes(
      "billing_support_operator_ready_pack_report",
    ) &&
    source.openapiContract.includes(
      "billing_support_operator_ready_pack_report_lane",
    ) &&
    source.openapiContract.includes(
      "billing_support_operator_ready_pack_report_check",
    ) &&
    source.openapiContract.includes(
      "billing_support_operator_execution_receipt",
    ) &&
    source.openapiContract.includes(
      "billing_support_operator_execution_receipt_item",
    ) &&
    source.openapiContract.includes("source_evidence_href") &&
    source.openapiContract.includes("override_evidence_href") &&
    source.openapiContract.includes("effective_evidence_href") &&
    source.openapiContract.includes(
      "billing_support_operator_execution_status_overrides",
    ) &&
    source.openapiContract.includes(
      "billing_support_operator_execution_status_override_item",
    ) &&
    source.openapiContract.includes(
      "billing_support_operator_execution_status_overrides_report",
    ) &&
    source.openapiContract.includes("lane_summaries") &&
    source.openapiContract.includes("verification_matrix") &&
    source.openapiContract.includes("work-order-markdown") &&
    source.openapiContract.includes("work-order-csv") &&
    source.openapiCheck.includes("billingSupportTicketsWorkOrderExample") &&
    source.openapiCheck.includes("fiftyItemWorkOrder") &&
    source.openapiCheck.includes("work_items.length < 50") &&
    source.openapiCheck.includes(
      "billingSupportTicketsOperatorChecklistSchema",
    ) &&
    source.openapiCheck.includes(
      "billingSupportTicketsOperatorDispatchSchema",
    ) &&
    source.openapiCheck.includes(
      "billingSupportTicketsOperatorReadyPackReportSchema",
    ) &&
    source.openapiCheck.includes("operator-ready-pack-report") &&
    source.openapiCheck.includes(
      "application/vnd.ai-gateway.operator-ready-pack-report+json",
    ) &&
    source.openapiCheck.includes("operator-execution-receipt") &&
    source.openapiCheck.includes(
      "application/vnd.ai-gateway.operator-execution-receipt+json",
    ) &&
    source.openapiCheck.includes("applyBillingSupportTicketOperatorRequest") &&
    source.openapiCheck.includes(
      "application/vnd.ai-gateway.operator-apply-receipt+json",
    ) &&
    source.openapiCheck.includes(
      "application/vnd.ai-gateway.support-action-log+json",
    ) &&
    source.openapiCheck.includes(
      "application/vnd.ai-gateway.support-closeout-log+json",
    ) &&
    source.openapiContract.includes("automationOperatorApplyReceiptSchema") &&
    source.openapiContract.includes("supportActionLogSchema") &&
    source.openapiContract.includes("supportCloseoutLogSchema") &&
    source.openapiContract.includes("billing_support_action_log") &&
    source.openapiContract.includes("billing_support_closeout_log") &&
    source.openapiContract.includes("support_action_log") &&
    source.openapiContract.includes("billing_support_operator_apply_receipt") &&
    source.openapiCheck.includes("operator-execution-status-overrides") &&
    source.openapiCheck.includes(
      "application/vnd.ai-gateway.operator-execution-status-overrides+json",
    ) &&
    source.openapiCheck.includes(
      "application/vnd.ai-gateway.operator-execution-status-overrides-report+json",
    ) &&
    source.openapiCheck.includes(
      "application/vnd.ai-gateway.operator-execution-status-overrides-brief+json",
    ) &&
    source.openapiCheck.includes(
      "operator-execution-status-overrides-brief response should document brief_status",
    ) &&
    source.openapiCheck.includes(
      "billingSupportTicketsRuntimeBlockersSchema",
    ) &&
    source.openapiCheck.includes(
      "billingSupportTicketsRuntimeRemediationPlanSchema",
    ) &&
    source.openapiCheck.includes(
      "billingSupportTicketsRoutingDiagnosticSchema",
    ) &&
    source.openapiCheck.includes(
      "application/vnd.ai-gateway.runtime-blockers+json",
    ) &&
    source.openapiCheck.includes(
      "application/vnd.ai-gateway.runtime-remediation-plan+json",
    ) &&
    source.openapiCheck.includes(
      "application/vnd.ai-gateway.routing-diagnostic+json",
    ) &&
    source.openapiCheck.includes("routing_diagnostic_support_ticket_draft") &&
    source.openapiCheck.includes(
      "runtime-blockers response should document blocker_records",
    ) &&
    source.openapiCheck.includes(
      "runtime-remediation-plan response should document 50+ remediation_items",
    ) &&
    source.openapiCheck.includes(
      "routing-diagnostic response should document request_template",
    ) &&
    source.openapiCheck.includes(
      "operator-dispatch response should document filters",
    ) &&
    source.openapiCheck.includes("billingSupportTicketsWorkItemStatusParam") &&
    source.openapiCheck.includes("ready_work_items") &&
    source.openapiCheck.includes("blocked_work_items") &&
    source.openapiCheck.includes("work_item_summary") &&
    source.openapiCheck.includes("next_input_markdown_href") &&
    source.openapiCheck.includes("next_input_csv_href") &&
    source.openapiCheck.includes(
      "work-order response should include a 50+ item OpenAPI example",
    ),
  "OpenAPI contract should publish and verify a 50+ item work-order example for automation consumers.",
);

expect(
  source.schema.includes("supportActionLog") &&
    source.schema.includes("support_action_log") &&
    source.schema.includes("support_action_log_user_id_idx") &&
    source.supportActionLogMigration.includes(
      'CREATE TABLE IF NOT EXISTS "support_action_log"',
    ) &&
    source.supportActionLogMigration.includes(
      '"support_action_log_apply_status_idx"',
    ) &&
    source.supportCloseoutLogMigration.includes(
      'CREATE TABLE IF NOT EXISTS "support_closeout_log"',
    ) &&
    source.applySqlMigrations.includes("0047_support_action_log.sql") &&
    source.applySqlMigrations.includes("0048_support_closeout_log.sql") &&
    source.supportCloseoutLogMigration.includes(
      '"support_closeout_log_action_log_id_idx"',
    ) &&
    source.schema.includes("supportCloseoutLog") &&
    source.schema.includes("support_closeout_log") &&
    source.schema.includes("blockedReasons") &&
    source.supportCloseoutLogMigration.includes('"blocked_reasons" text') &&
    source.supportActionLog.includes("recordSupportActionLogForRequest") &&
    source.supportActionLog.includes("recordSupportCloseoutForRequest") &&
    source.supportActionLog.includes("listSupportActionLogForRequest") &&
    source.supportActionLog.includes("listSupportCloseoutLogForRequest") &&
    source.supportActionLog.includes(
      "buildSupportCloseoutReconciliationForRequest",
    ) &&
    source.supportActionLog.includes("closeout_readiness") &&
    source.supportActionLog.includes("closeout_action") &&
    source.supportActionLog.includes("billing_support_closeout_log_entry") &&
    source.supportActionLog.includes(
      "billing_support_closeout_reconciliation_entry",
    ) &&
    source.supportActionLog.includes(
      "billing_support_closeout_execution_control",
    ) &&
    source.supportActionLog.includes(
      "billing_support_action_log_closeout_receipt",
    ) &&
    source.supportActionLog.includes(
      "api_key_risk_support_closeout_receipts",
    ) &&
    source.supportActionLog.includes(
      "api_key_risk_support_closeout_reconciliation",
    ) &&
    source.supportActionLog.includes(
      "billing_support_action_log_closeout_action",
    ) &&
    source.supportActionLog.includes("ready_to_close") &&
    source.supportActionLog.includes("missing_required_evidence") &&
    source.supportActionLog.includes("serializeSupportActionLogMarkdown") &&
    source.supportActionLog.includes("serializeSupportActionLogCsv") &&
    source.supportActionLog.includes("serializeSupportCloseoutLogMarkdown") &&
    source.supportActionLog.includes("serializeSupportCloseoutLogCsv") &&
    source.supportActionLog.includes(
      "serializeSupportCloseoutReconciliationMarkdown",
    ) &&
    source.supportActionLog.includes(
      "serializeSupportCloseoutReconciliationCsv",
    ) &&
    source.supportActionLog.includes(
      "billing_support_closeout_audit_summary",
    ) &&
    source.supportActionLog.includes(
      "billing_support_closeout_audit_summary_row",
    ) &&
    source.supportActionLog.includes(
      "buildSupportCloseoutAuditSummaryForRequest",
    ) &&
    source.supportActionLog.includes(
      "buildSupportCloseoutBatchHistoryForRequest",
    ) &&
    source.supportActionLog.includes(
      "billing_support_closeout_batch_history",
    ) &&
    source.supportActionLog.includes("replay_audit_status") &&
    source.supportActionLog.includes("replayed_recorded_batches") &&
    source.supportActionLog.includes("unresolved_blocked_receipt_ids") &&
    source.supportActionLog.includes(
      "serializeSupportCloseoutBatchHistoryMarkdown",
    ) &&
    source.supportActionLog.includes(
      "serializeSupportCloseoutBatchHistoryCsv",
    ) &&
    source.supportActionLog.includes(
      "serializeSupportCloseoutAuditSummaryMarkdown",
    ) &&
    source.supportActionLog.includes(
      "serializeSupportCloseoutAuditSummaryCsv",
    ) &&
    source.supportActionLog.includes("support_lead_review_required") &&
    source.supportActionLog.includes("replay_blocked_receipts") &&
    source.supportApi.includes("recordSupportActionLogForRequest") &&
    source.supportApi.includes("recordSupportCloseoutForRequest") &&
    source.supportApi.includes("recordSupportCloseoutBatchForRequest") &&
    source.supportApi.includes("buildSupportCloseoutAuditSummaryForRequest") &&
    source.supportApi.includes("buildSupportCloseoutBatchHistoryForRequest") &&
    source.supportApi.includes("buildKeyRiskCloseoutReplayHandoff") &&
    source.supportApi.includes(
      "billing.support_ticket_closeout_replay_handoff",
    ) &&
    source.supportApi.includes(
      "billing.support_ticket_closeout_replay_receipt_evidence",
    ) &&
    source.supportApi.includes(
      "buildCloseoutReplayReceiptEvidenceForRequest",
    ) &&
    source.supportApi.includes(
      "billing.support_ticket_replay_receipt_action_pack",
    ) &&
    source.supportApi.includes(
      "billing.support_ticket_replay_receipt_action_item",
    ) &&
    source.supportApi.includes("buildSupportTicketReplayReceiptActionPack") &&
    source.supportApi.includes(
      "serializeSupportTicketReplayReceiptActionPackMarkdown",
    ) &&
    source.supportApi.includes(
      "serializeSupportTicketReplayReceiptActionPackCsv",
    ) &&
    source.supportApi.includes('format === "support-ticket-action-pack"') &&
    source.supportApi.includes("record_support_ticket_replay_receipt_action") &&
    source.supportApi.includes(
      "recordSupportTicketReplayReceiptActionForRequest",
    ) &&
    source.supportApi.includes(
      "billing_support_ticket_replay_receipt_action_receipt",
    ) &&
    source.supportApi.includes(
      "billing_support_ticket_replay_receipt_action_log_entry",
    ) &&
    source.supportApi.includes("persisted_receipt_status") &&
    source.supportApi.includes(
      "billing.support_ticket_replay_receipt_action_status",
    ) &&
    source.supportApi.includes("billing.support_ticket_final_handoff") &&
    source.supportApi.includes(
      "billing.support_ticket_final_handoff_apply_request",
    ) &&
    source.supportApi.includes(
      "billing_support_ticket_final_handoff_apply_receipt",
    ) &&
    source.supportApi.includes("apply_support_ticket_final_handoff") &&
    source.supportApi.includes("ticket_state_apply_request") &&
    source.supportApi.includes("buildSupportTicketFinalHandoff") &&
    source.supportApi.includes("buildSupportTicketFinalTimeline") &&
    source.supportApi.includes("buildSupportTicketFinalAuditPack") &&
    source.supportApi.includes(
      "recordSupportTicketFinalHandoffApplyForRequest",
    ) &&
    source.supportApi.includes("serializeSupportTicketFinalHandoffMarkdown") &&
    source.supportApi.includes("serializeSupportTicketFinalHandoffCsv") &&
    source.supportApi.includes("serializeSupportTicketFinalTimelineMarkdown") &&
    source.supportApi.includes("serializeSupportTicketFinalTimelineCsv") &&
    source.supportApi.includes('format === "support-ticket-final-handoff"') &&
    source.supportApi.includes('format === "support-ticket-final-timeline"') &&
    source.supportApi.includes(
      'format === "support-ticket-final-audit-pack"',
    ) &&
    source.supportApi.includes("coverage_status") &&
    source.supportApi.includes("operator_decision") &&
    source.supportApi.includes("ticket_closure_gate") &&
    source.supportApi.includes(
      "buildSupportTicketFinalAuditTicketClosureGate",
    ) &&
    source.supportApi.includes("missing_attachment_coverage") &&
    source.supportApi.includes("repair_prefill_request") &&
    source.supportApi.includes("final_ticket_decision") &&
    source.supportApi.includes("persisted_recorded_actions") &&
    source.supportApi.includes("persisted_blocked_actions") &&
    source.supportApi.includes("latest_applied_status") &&
    source.supportApi.includes("closeout_replay_receipt_evidence") &&
    source.supportApi.includes("close_ticket_receipt_count") &&
    source.supportApi.includes("hold_ticket_receipt_count") &&
    source.supportApi.includes("support_ticket_sections") &&
    source.supportApi.includes("closeout_replay_handoff") &&
    source.supportApi.includes("apply_closeout_replay_handoff") &&
    source.supportApi.includes(
      "billing_support_closeout_replay_handoff_receipt",
    ) &&
    source.supportApi.includes("buildSupportCloseoutReplayHandoffReceipt") &&
    source.supportApi.includes("replayed_recorded_href") &&
    source.supportApi.includes("unresolved_blocked_href") &&
    source.supportApi.includes("apply_closeout_action") &&
    source.supportApi.includes("apply_closeout_batch") &&
    source.supportApi.includes("listSupportActionLogForRequest") &&
    source.supportApi.includes("listSupportCloseoutLogForRequest") &&
    source.supportApi.includes(
      "buildSupportCloseoutReconciliationForRequest",
    ) &&
    source.supportApi.includes('format === "support-action-log"') &&
    source.supportApi.includes('format === "support-closeout-log"') &&
    source.supportApi.includes(
      'format === "support-closeout-reconciliation"',
    ) &&
    source.supportApi.includes('format === "support-closeout-audit-summary"') &&
    source.supportApi.includes('format === "support-closeout-batch-history"') &&
    source.supportApi.includes("reconcile_closeout_history") &&
    source.supportApi.includes("readSupportActionLogCloseoutStatus") &&
    source.supportApi.includes("applied_status") &&
    source.supportApi.includes("closeout_status") &&
    source.supportApi.includes("replay_handoff_decision") &&
    source.supportActionLog.includes(
      "readSupportCloseoutReplayHandoffDecision",
    ) &&
    source.supportActionLog.includes("replay_handoff_close_ticket_entries") &&
    source.supportActionLog.includes("replay_handoff_hold_ticket_entries") &&
    source.supportApi.includes("closeout_href") &&
    source.supportApi.includes("close_ticket_allowed") &&
    source.supportApi.includes("support-closeout-log+json") &&
    source.supportApi.includes("support-closeout-audit-summary+json") &&
    source.supportApi.includes("support-closeout-reconciliation+json") &&
    source.supportApi.includes("support-closeout-batch-history+json") &&
    source.supportApi.includes("support-closeout-batch-receipt+json") &&
    source.supportApi.includes("closeout_action") &&
    source.supportApi.includes("support-closeout-receipt+json") &&
    source.supportApi.includes('"support_action_log"') &&
    source.supportApi.includes("action_log_id") &&
    source.supportCloseoutReconciliationSmoke.includes(
      'object: "support_closeout_reconciliation_smoke"',
    ) &&
    source.supportCloseoutReconciliationSmoke.includes("canManageKeys: true") &&
    source.supportCloseoutReconciliationSmoke.includes(
      "recordSupportActionLogForRequest",
    ) &&
    source.supportCloseoutReconciliationSmoke.includes(
      "recordSupportCloseoutForRequest",
    ) &&
    source.supportCloseoutReconciliationSmoke.includes(
      "buildSupportCloseoutReconciliationForRequest",
    ) &&
    source.supportCloseoutReconciliationSmoke.includes(
      "reconciliation_close_ready",
    ) &&
    source.supportCloseoutReconciliationSmoke.includes(
      'reconciliation_status === "close_ready"',
    ) &&
    source.supportCloseoutReconciliationSmoke.includes("cleanupSmokeRows") &&
    source.supportCloseoutHttpSmoke.includes(
      'object: "support_closeout_http_smoke"',
    ) &&
    source.supportCloseoutHttpSmoke.includes(
      '"api_key_risk_authenticated_close_ticket_http_smoke"',
    ) &&
    source.supportCloseoutHttpSmoke.includes("canManageKeys: true") &&
    source.supportCloseoutHttpSmoke.includes(
      "recordSupportActionLogForRequest",
    ) &&
    source.supportCloseoutHttpSmoke.includes("fetch(") &&
    source.supportCloseoutHttpSmoke.includes('"POST"') &&
    source.supportCloseoutHttpSmoke.includes('"apply_closeout_action"') &&
    source.supportCloseoutHttpSmoke.includes('"apply_closeout_batch"') &&
    source.supportCloseoutHttpSmoke.includes("support-closeout-receipt+json") &&
    source.supportCloseoutHttpSmoke.includes(
      "support-closeout-batch-receipt+json",
    ) &&
    source.supportCloseoutHttpSmoke.includes(
      "http_post_closeout_batch_receipt_recorded",
    ) &&
    source.supportCloseoutHttpSmoke.includes(
      "support-closeout-reconciliation",
    ) &&
    source.supportCloseoutHttpSmoke.includes(
      "support-closeout-audit-summary",
    ) &&
    source.supportCloseoutHttpSmoke.includes(
      "http_get_closeout_audit_summary",
    ) &&
    source.supportCloseoutHttpSmoke.includes(
      "http_get_closeout_batch_history",
    ) &&
    source.supportCloseoutHttpSmoke.includes(
      "support-closeout-batch-history+json",
    ) &&
    source.supportCloseoutHttpSmoke.includes("replay_blocked_receipts") &&
    source.supportCloseoutHttpSmoke.includes(
      "support-closeout-execution-controls",
    ) &&
    source.supportCloseoutHttpSmoke.includes(
      "http_get_reconciliation_close_ready",
    ) &&
    source.supportCloseoutHttpSmoke.includes("cleanupSmokeRows") &&
    source.automationPreflight.includes(
      "support_closeout_reconciliation_smoke",
    ) &&
    source.automationPreflight.includes(
      "checkSupportCloseoutReconciliationSmoke",
    ) &&
    source.automationPreflight.includes("support_closeout_http_smoke") &&
    source.automationPreflight.includes("checkSupportCloseoutHttpSmoke") &&
    source.automationPreflight.includes("support_closeout_browser_smoke") &&
    source.automationPreflight.includes("checkSupportCloseoutBrowserSmoke") &&
    source.runtimeSmokes.includes("Support closeout reconciliation smoke") &&
    source.runtimeSmokes.includes(
      "scripts/smoke/support-closeout-reconciliation.ts",
    ) &&
    source.runtimeSmokes.includes("Support closeout HTTP smoke") &&
    source.runtimeSmokes.includes("scripts/smoke/support-closeout-http.ts") &&
    source.runtimeSmokes.includes("Support closeout browser smoke") &&
    source.runtimeSmokes.includes(
      "scripts/smoke/support-closeout-browser.mjs",
    ) &&
    source.supportCloseoutBrowserSmoke.includes(
      "support_closeout_browser_smoke",
    ) &&
    source.supportCloseoutBrowserSmoke.includes("JSDOM") &&
    source.supportCloseoutBrowserSmoke.includes(
      "support-closeout-http-smoke.json",
    ) &&
    source.supportCloseoutBrowserSmoke.includes(
      "data-closeout-batch-history-replay-handoff-submit",
    ) &&
    source.supportCloseoutBrowserSmoke.includes(
      "data-closeout-batch-history-replay-handoff-result",
    ) &&
    source.supportCloseoutBrowserSmoke.includes(
      "data-closeout-batch-history-refresh-after-handoff",
    ) &&
    source.supportCloseoutBrowserSmoke.includes(
      "support-api-key-models-probe-closeout-controls",
    ) &&
    source.supportCloseoutBrowserSmoke.includes(
      "data-api-key-models-probe-closeout-load",
    ) &&
    source.supportCloseoutBrowserSmoke.includes(
      "data-api-key-models-probe-closeout-submit",
    ) &&
    source.supportCloseoutBrowserSmoke.includes(
      "api_key_risk_support_ticket_replay_action_panel_and_models_probe_closeout_browser_verification",
    ) &&
    source.supportCloseoutBrowserSmoke.includes(
      "api_key_risk_support_closeout_replay_handoff_browser_verification",
    ) &&
    source.supportCloseoutHttpSmoke.includes(
      "http_get_support_ticket_replay_action_pack",
    ) &&
    source.supportCloseoutHttpSmoke.includes(
      "http_post_support_ticket_replay_action_receipts",
    ) &&
    source.supportCloseoutHttpSmoke.includes(
      "http_get_support_ticket_replay_action_receipt_filters",
    ) &&
    source.supportCloseoutHttpSmoke.includes("support-ticket-action-pack") &&
    source.supportCloseoutHttpSmoke.includes(
      "http_get_support_ticket_replay_action_pack_persisted_status",
    ) &&
    source.supportCloseoutHttpSmoke.includes(
      "has_support_ticket_replay_action_persisted_status",
    ) &&
    source.supportCloseoutHttpSmoke.includes(
      "has_support_ticket_replay_action_execute_controls",
    ) &&
    source.supportCloseoutHttpSmoke.includes(
      "has_support_ticket_replay_action_submit_control",
    ) &&
    source.supportCloseoutHttpSmoke.includes(
      "has_support_ticket_replay_action_refresh_control",
    ) &&
    source.supportCloseoutHttpSmoke.includes(
      "http_get_support_ticket_final_handoff",
    ) &&
    source.supportCloseoutHttpSmoke.includes(
      "http_post_support_ticket_final_handoff_apply_receipts",
    ) &&
    source.supportCloseoutHttpSmoke.includes(
      "http_get_support_ticket_final_handoff_ticket_state_filters",
    ) &&
    source.supportCloseoutHttpSmoke.includes(
      "http_get_support_ticket_final_handoff_ticket_state_exports",
    ) &&
    source.supportCloseoutHttpSmoke.includes(
      "http_get_support_ticket_final_handoff_apply_receipt_audit_filters",
    ) &&
    source.supportCloseoutHttpSmoke.includes(
      "http_get_support_ticket_final_timeline_exports",
    ) &&
    source.supportCloseoutHttpSmoke.includes(
      "http_get_support_ticket_final_timeline_drilldown_filters",
    ) &&
    source.supportCloseoutHttpSmoke.includes("drilldown_views") &&
    source.supportCloseoutHttpSmoke.includes("support_ticket_final_timeline") &&
    source.supportCloseoutHttpSmoke.includes(
      "has_support_ticket_final_timeline_links",
    ) &&
    source.supportCloseoutHttpSmoke.includes("final_handoff_receipt_id") &&
    source.supportCloseoutHttpSmoke.includes("final_ticket_decision") &&
    source.supportCloseoutHttpSmoke.includes("final_ticket_state") &&
    source.supportCloseoutHttpSmoke.includes(
      "support_ticket_final_handoff_close_receipt",
    ) &&
    source.supportCloseoutHttpSmoke.includes(
      "support_ticket_final_handoff_hold_receipt",
    ) &&
    source.supportCloseoutHttpSmoke.includes(
      "has_support_ticket_final_handoff_links",
    ) &&
    source.supportCloseoutHttpSmoke.includes(
      "has_support_ticket_final_handoff_apply_console",
    ) &&
    source.supportCloseoutHttpSmoke.includes(
      "has_support_ticket_final_handoff_apply_submit_control",
    ) &&
    source.supportCloseoutHttpSmoke.includes(
      "has_support_ticket_final_handoff_apply_refresh_control",
    ) &&
    source.supportCloseoutHttpSmoke.includes("support-ticket-final-handoff") &&
    source.supportCloseoutHttpSmoke.includes(
      "has_support_ticket_replay_action_panel",
    ) &&
    source.supportRoute.includes(
      "data-support-ticket-replay-action-persisted-status",
    ) &&
    source.supportRoute.includes("support.ticketReplayActionPersisted") &&
    source.supportRoute.includes("support.ticketReplayActionLatestReceipt") &&
    source.supportRoute.includes("data-support-ticket-replay-action-submit") &&
    source.supportRoute.includes("data-support-ticket-replay-action-refresh") &&
    source.supportRoute.includes("data-support-ticket-replay-action-result") &&
    source.supportRoute.includes("data-support-ticket-final-handoff-export") &&
    source.supportRoute.includes("data-support-ticket-final-timeline-export") &&
    source.supportRoute.includes("data-support-ticket-final-timeline-view") &&
    source.supportRoute.includes(
      'data-contract-marker="support-ticket-final-timeline-inline-console"',
    ) &&
    source.supportRoute.includes(
      "data-support-ticket-final-timeline-inline-load",
    ) &&
    source.supportRoute.includes(
      "data-support-ticket-final-timeline-inline-summary",
    ) &&
    source.supportRoute.includes(
      "data-support-ticket-final-timeline-inline-event",
    ) &&
    source.supportRoute.includes("readSupportTicketFinalTimelinePack") &&
    source.supportRoute.includes("buildSupportTicketFinalTimelineHref") &&
    source.supportRoute.includes(
      'data-contract-marker="support-ticket-final-handoff-apply-console"',
    ) &&
    source.supportRoute.includes("data-support-ticket-final-handoff-submit") &&
    source.supportRoute.includes("data-support-ticket-final-handoff-refresh") &&
    source.supportRoute.includes("data-support-ticket-final-handoff-result") &&
    source.supportRoute.includes(
      'data-closeout-log-replay-filter="final_ticket_state"',
    ) &&
    source.supportRoute.includes(
      'data-closeout-log-replay-filter="final_ticket_decision"',
    ) &&
    source.supportRoute.includes(
      "data-closeout-log-replay-ticket-state-view",
    ) &&
    source.supportRoute.includes("data-closeout-log-replay-action-type-view") &&
    source.supportRoute.includes(
      "record_external_ticket_bulk_handoff_result",
    ) &&
    source.supportRoute.includes("finalHandoffReceiptId") &&
    source.supportRoute.includes("sourceCloseoutLogEntryIds") &&
    source.supportRoute.includes("readSupportTicketFinalHandoffPack") &&
    source.supportRoute.includes("submitSupportTicketFinalHandoff") &&
    source.supportRoute.includes("support.ticketFinalHandoffJson") &&
    source.supportRoute.includes("support.ticketFinalTimelineJson") &&
    source.supportRoute.includes("support.ticketFinalTimelineClosed") &&
    source.supportRoute.includes("support.ticketFinalTimelineHeldOpen") &&
    source.supportRoute.includes("support.ticketFinalTimelineInlineTitle") &&
    source.supportRoute.includes(
      "support.ticketFinalTimelineReceiptDrilldowns",
    ) &&
    source.supportRoute.includes("support.ticketFinalTimelineReceiptEvents") &&
    source.supportRoute.includes(
      "support.ticketFinalTimelineReceiptMarkdown",
    ) &&
    source.supportRoute.includes("support.ticketFinalTimelineReceiptCsv") &&
    source.supportRoute.includes(
      "support.ticketFinalTimelineReceiptAttachmentPack",
    ) &&
    source.supportRoute.includes(
      "support.ticketFinalTimelineReceiptAttachmentMarkdown",
    ) &&
    source.supportRoute.includes(
      "support.ticketFinalTimelineReceiptAttachmentCsv",
    ) &&
    source.supportRoute.includes(
      "support.ticketFinalTimelineReceiptAttachmentCoverageRequest",
    ) &&
    source.supportRoute.includes("support.ticketFinalTimelineCoverageRecord") &&
    source.supportRoute.includes("support.ticketFinalTimelineCoverageResult") &&
    source.supportRoute.includes(
      "data-support-ticket-final-audit-pack-ticket-closure-gate",
    ) &&
    source.supportRoute.includes(
      "data-support-ticket-final-audit-gate-apply",
    ) &&
    source.supportRoute.includes(
      "data-support-ticket-final-audit-gate-apply-submit",
    ) &&
    source.supportRoute.includes("ticket_closure_gate_status") &&
    source.supportRoute.includes("support.ticketFinalAuditGateStatus") &&
    source.supportRoute.includes("support.ticketFinalAuditGateCloseAllowed") &&
    source.supportRoute.includes("support.ticketFinalAuditGateApply") &&
    source.supportRoute.includes("support.ticketFinalTimelineTotalEvents") &&
    source.supportRoute.includes(
      "data-support-ticket-final-timeline-inline-receipt-controls",
    ) &&
    source.supportRoute.includes(
      "data-support-ticket-final-timeline-inline-receipt-event-count",
    ) &&
    source.supportRoute.includes(
      "data-support-ticket-final-timeline-inline-receipt-export",
    ) &&
    source.supportRoute.includes(
      "data-support-ticket-final-timeline-inline-receipt-attachment",
    ) &&
    source.supportRoute.includes(
      "data-support-ticket-final-timeline-inline-receipt-attachment-coverage-request",
    ) &&
    source.supportRoute.includes(
      "data-support-ticket-final-timeline-inline-receipt-attachment-coverage-submit",
    ) &&
    source.supportRoute.includes(
      "data-support-ticket-final-timeline-inline-receipt-attachment-coverage-result",
    ) &&
    source.supportRoute.includes(
      "readSupportTicketFinalTimelineAttachmentCoverageResult",
    ) &&
    source.supportRoute.includes(
      "data-support-ticket-final-timeline-inline-receipt-load",
    ) &&
    source.supportRoute.includes(
      "data-support-ticket-final-timeline-inline-receipt-href",
    ) &&
    source.supportRoute.includes(
      "readSupportTicketFinalTimelineReceiptDrilldown",
    ) &&
    source.supportApi.includes("event_count") &&
    source.supportApi.includes(
      "support-ticket-final-timeline-attachment-pack",
    ) &&
    source.supportApi.includes(
      "billing.support_ticket_final_timeline_attachment_pack",
    ) &&
    source.supportApi.includes(
      "serializeSupportTicketFinalTimelineAttachmentPackMarkdown",
    ) &&
    source.supportApi.includes(
      "serializeSupportTicketFinalTimelineAttachmentPackCsv",
    ) &&
    source.supportApi.includes("record_final_timeline_attachment_coverage") &&
    source.supportApi.includes("coverage_verification_request") &&
    source.supportApi.includes(
      "billing_support_ticket_final_timeline_attachment_coverage_receipt",
    ) &&
    source.supportApi.includes(
      "support-ticket-final-timeline-attachment-coverage-receipt+json",
    ) &&
    source.supportCloseoutBrowserSmoke.includes(
      "browser_support_ticket_replay_action_panel",
    ) &&
    source.supportCloseoutBrowserSmoke.includes(
      "browser_support_ticket_replay_action_receipts_persisted",
    ) &&
    source.supportCloseoutBrowserSmoke.includes(
      'data-support-ticket-replay-action-persisted-status="recorded"',
    ) &&
    source.supportCloseoutBrowserSmoke.includes(
      "support_ticket_final_handoff_ticket_state_apply_receipt",
    ) &&
    source.supportCloseoutBrowserSmoke.includes(
      "browser_support_ticket_replay_action_execute_controls",
    ) &&
    source.supportCloseoutBrowserSmoke.includes(
      "browser_support_ticket_final_handoff_links",
    ) &&
    source.supportCloseoutBrowserSmoke.includes(
      "browser_support_ticket_final_timeline_inline_console",
    ) &&
    source.supportCloseoutBrowserSmoke.includes(
      "data-support-ticket-final-timeline-export",
    ) &&
    source.supportCloseoutBrowserSmoke.includes(
      "data-support-ticket-final-timeline-view",
    ) &&
    source.supportCloseoutBrowserSmoke.includes(
      "browser_support_ticket_final_handoff_apply_receipts",
    ) &&
    source.supportCloseoutBrowserSmoke.includes("final_handoff_receipt_id") &&
    source.supportCloseoutBrowserSmoke.includes("final_ticket_decision") &&
    source.supportCloseoutBrowserSmoke.includes("final_ticket_state") &&
    source.supportCloseoutBrowserSmoke.includes(
      "data-closeout-log-replay-ticket-state-view",
    ) &&
    source.supportCloseoutBrowserSmoke.includes(
      "api_key_risk_support_ticket_replay_action_panel_browser_verification",
    ) &&
    source.openapiContract.includes("support-ticket-action-pack") &&
    source.openapiContract.includes("support-ticket-final-handoff") &&
    source.openapiContract.includes("support-ticket-final-timeline") &&
    source.openapiContract.includes("support-ticket-final-audit-pack") &&
    source.openapiContract.includes(
      "billing.support_ticket_final_audit_pack",
    ) &&
    source.openapiContract.includes(
      "billing.support_ticket_final_audit_ticket_closure_gate",
    ) &&
    source.openapiContract.includes(
      "billing.support_ticket_external_ticket_bulk_handoff_result_gate",
    ) &&
    source.openapiContract.includes(
      "external_ticket_bulk_handoff_result_gate",
    ) &&
    source.openapiContract.includes("external_ticket_bulk_results_blocked") &&
    source.openapiContract.includes(
      "external_ticket_bulk_handoff_result_receipt_id",
    ) &&
    source.openapiContract.includes("external_ticket_bulk_result_entries") &&
    source.openapiContract.includes(
      "unique_external_ticket_bulk_result_receipts",
    ) &&
    source.openapiContract.includes("ticket_closure_gate") &&
    source.openapiContract.includes("ticket_closure_gate_apply_request") &&
    source.openapiContract.includes("apply_support_ticket_final_audit_gate") &&
    source.supportApi.includes("ticket_closure_verification") &&
    source.supportApi.includes("external_ticket_action_packet") &&
    source.supportApi.includes("ticket_note_template") &&
    source.supportApi.includes("closeout_log_filter_href") &&
    source.supportApi.includes("external_ticket_action") &&
    source.supportRoute.includes(
      "data-support-ticket-final-audit-gate-closure-verification",
    ) &&
    source.supportRoute.includes(
      "data-support-ticket-final-audit-gate-receipt-id",
    ) &&
    source.supportRoute.includes(
      "data-support-ticket-final-audit-gate-next-step",
    ) &&
    source.supportRoute.includes(
      "data-support-ticket-final-audit-gate-required-evidence",
    ) &&
    source.supportRoute.includes(
      "data-support-ticket-final-audit-gate-evidence",
    ) &&
    source.supportRoute.includes(
      "data-support-ticket-final-audit-gate-closeout-filter",
    ) &&
    source.supportRoute.includes(
      "data-support-ticket-final-audit-external-bulk-result-gate",
    ) &&
    source.supportRoute.includes(
      "data-support-ticket-final-audit-external-bulk-result-log",
    ) &&
    source.supportRoute.includes(
      "data-support-ticket-final-audit-gate-external-ticket-action-packet",
    ) &&
    source.supportRoute.includes(
      "data-support-ticket-final-audit-gate-external-ticket-note-template",
    ) &&
    source.supportRoute.includes(
      "data-closeout-log-final-audit-gate-closure-verification",
    ) &&
    source.supportRoute.includes(
      "data-closeout-log-final-audit-gate-closure-filter",
    ) &&
    source.supportRoute.includes(
      "data-closeout-log-external-ticket-action-packet",
    ) &&
    source.supportRoute.includes(
      "data-closeout-log-external-ticket-note-template",
    ) &&
    source.automationManifest.includes(
      "billing.support_ticket_final_audit_gate_closure_verification",
    ) &&
    source.automationManifest.includes(
      "billing.support_ticket_final_audit_gate_external_ticket_action_packet",
    ) &&
    source.supportActionLog.includes("ticket_closure_verification") &&
    source.supportActionLog.includes("external_ticket_action_packet") &&
    source.supportActionLog.includes(
      "billing.support_ticket_final_audit_gate_closure_verification",
    ) &&
    source.supportActionLog.includes(
      "billing.support_ticket_final_audit_gate_external_ticket_action_packet",
    ) &&
    source.i18n.includes('"support.externalTicketActionPacket"') &&
    source.i18n.includes('"support.externalTicketNoteTemplate"') &&
    source.i18n.includes('"support.ticketFinalAuditGateReceiptId"') &&
    source.i18n.includes('"support.ticketFinalAuditGateNextStep"') &&
    source.i18n.includes('"support.ticketFinalAuditGateRequiredEvidence"') &&
    source.i18n.includes('"support.ticketFinalAuditGateEvidence"') &&
    source.openapiContract.includes("final_audit_gate_receipt_id") &&
    source.openapiContract.includes("final_audit_gate_status") &&
    source.openapiContract.includes("external_ticket_action_packet") &&
    source.openapiContract.includes(
      "billing_support_ticket_final_audit_gate_receipt",
    ) &&
    source.openapiContract.includes("ready_to_close") &&
    source.openapiContract.includes("coverage_status") &&
    source.openapiContract.includes("operator_decision") &&
    source.openapiContract.includes("billing.support_ticket_final_timeline") &&
    source.openapiContract.includes(
      "billing.support_ticket_final_timeline_drilldown_views",
    ) &&
    source.openapiContract.includes(
      "final close/hold support-ticket handoff rows",
    ) &&
    source.openapiContract.includes(
      "support-ticket-replay-action-receipt+json",
    ) &&
    source.openapiContract.includes(
      "support-ticket-final-handoff-receipt+json",
    ) &&
    source.openapiContract.includes(
      "support-ticket-final-timeline-attachment-coverage-receipt+json",
    ) &&
    source.openapiContract.includes("apply_support_ticket_final_handoff") &&
    source.openapiContract.includes(
      "record_final_timeline_attachment_coverage",
    ) &&
    source.openapiContract.includes(
      "billing_support_ticket_replay_receipt_action_receipt",
    ) &&
    source.supportApi.includes(
      "application/vnd.ai-gateway.support-action-log+json",
    ) &&
    source.supportRoute.includes(
      "support.billingOpsTicketManifestSupportActionLog",
    ) &&
    source.supportRoute.includes(
      "support.billingOpsTicketManifestSupportCloseoutLog",
    ) &&
    source.supportRoute.includes(
      "support.billingOpsTicketManifestSupportCloseoutReconciliation",
    ) &&
    source.supportRoute.includes(
      "support.billingOpsTicketManifestSupportCloseoutAuditSummary",
    ) &&
    source.supportRoute.includes(
      "support.billingOpsTicketManifestSupportCloseoutBatchHistory",
    ) &&
    source.supportRoute.includes("support-action-log-closeout-board") &&
    source.supportRoute.includes("support-closeout-reconciliation-board") &&
    source.supportRoute.includes("support-closeout-audit-batch-controls") &&
    source.supportRoute.includes("support-closeout-batch-history-board") &&
    source.supportRoute.includes("SupportCloseoutAuditBatchBoard") &&
    source.supportRoute.includes("SupportCloseoutBatchHistoryBoard") &&
    source.supportRoute.includes("supportCloseoutAuditBatchControls") &&
    source.supportRoute.includes("data-closeout-audit-filter-controls") &&
    source.supportRoute.includes("data-closeout-audit-filter") &&
    source.supportRoute.includes('"applied_status"') &&
    source.supportRoute.includes('"closeout_status"') &&
    source.supportRoute.includes(
      'data-closeout-audit-filter="final_audit_gate_status"',
    ) &&
    source.supportRoute.includes("finalAuditGateStatus") &&
    source.supportRoute.includes("data-closeout-audit-summary-load") &&
    source.supportRoute.includes("data-closeout-audit-summary-metrics") &&
    source.supportRoute.includes("data-closeout-audit-summary-row") &&
    source.supportRoute.includes(
      "data-closeout-audit-summary-final-gate-metric",
    ) &&
    source.supportRoute.includes("externalTicketActionPackets") &&
    source.supportRoute.includes(
      "data-closeout-audit-summary-external-ticket-note-template",
    ) &&
    source.supportRoute.includes(
      "data-closeout-audit-summary-external-ticket-bulk-handoff",
    ) &&
    source.supportRoute.includes(
      "data-closeout-audit-summary-external-ticket-bulk-handoff-text",
    ) &&
    source.supportRoute.includes(
      "data-closeout-audit-summary-external-ticket-action-rows",
    ) &&
    source.supportRoute.includes(
      "data-closeout-audit-summary-external-ticket-action-row",
    ) &&
    source.supportRoute.includes(
      "data-closeout-audit-summary-external-ticket-result-request",
    ) &&
    source.supportRoute.includes("externalTicketBulkHandoff") &&
    source.supportRoute.includes("readExternalTicketBulkHandoffRows") &&
    source.supportRoute.includes("readExternalTicketResultRequestBody") &&
    source.supportRoute.includes("resultReceiptRequestBody") &&
    source.supportRoute.includes("sampleExternalTicketNoteTemplates") &&
    source.supportActionLog.includes("external_ticket_action_packets") &&
    source.supportActionLog.includes(
      "unique_external_ticket_action_evidence_hrefs",
    ) &&
    source.supportActionLog.includes("sample_external_ticket_note_templates") &&
    source.supportActionLog.includes("external_ticket_bulk_handoff") &&
    source.supportActionLog.includes("action_rows") &&
    source.supportActionLog.includes("result_receipt_request") &&
    source.supportActionLog.includes(
      "record_external_ticket_bulk_handoff_result",
    ) &&
    source.supportActionLog.includes("source_action_log_id") &&
    source.supportActionLog.includes("source_closeout_log_entry_id") &&
    source.supportActionLog.includes(
      "external_ticket_bulk_handoff_result_receipt_id",
    ) &&
    source.supportActionLog.includes("external_ticket_bulk_result_entries") &&
    source.supportActionLog.includes(
      "unique_external_ticket_bulk_result_receipts",
    ) &&
    source.supportActionLog.includes(
      "billing_support_closeout_audit_summary_external_ticket_action_row",
    ) &&
    source.supportActionLog.includes(
      "billing_support_closeout_audit_summary_external_ticket_bulk_handoff",
    ) &&
    source.openapiContract.includes("external_ticket_action_packets") &&
    source.openapiContract.includes("external_ticket_bulk_handoff") &&
    source.openapiContract.includes("action_rows") &&
    source.openapiContract.includes(
      "billing_support_external_ticket_bulk_handoff_result_receipt",
    ) &&
    source.openapiContract.includes(
      "billing_support_external_ticket_bulk_handoff_result_log_entry",
    ) &&
    source.openapiContract.includes(
      "external_ticket_bulk_handoff_result_receipt_id",
    ) &&
    source.openapiContract.includes("external_ticket_result_action") &&
    source.openapiContract.includes("external_ticket_verification_status") &&
    source.openapiContract.includes("support_closeout_log_href") &&
    source.openapiContract.includes(
      "external-ticket-bulk-handoff-result-receipt+json",
    ) &&
    source.openapiCheck.includes(
      "record_external_ticket_bulk_handoff_result",
    ) &&
    source.openapiCheck.includes(
      "external ticket bulk result receipt linkage",
    ) &&
    source.i18n.includes('"support.externalTicketBulkHandoff"') &&
    source.openapiContract.includes(
      "unique_external_ticket_action_evidence_hrefs",
    ) &&
    source.supportRoute.includes(
      "support.closeoutAuditSummaryFinalGateEmpty",
    ) &&
    source.supportRoute.includes("final_audit_gate_empty") &&
    source.supportRoute.includes("readSupportCloseoutAuditSummary") &&
    source.supportRoute.includes("data-closeout-audit-export") &&
    source.supportRoute.includes("data-closeout-audit-batch-control") &&
    source.supportRoute.includes("data-closeout-batch-submit-panel") &&
    source.supportRoute.includes("data-closeout-batch-submit") &&
    source.supportRoute.includes("data-closeout-batch-request-preview") &&
    source.supportRoute.includes("data-closeout-batch-selected-receipts") &&
    source.supportRoute.includes("data-closeout-batch-selected-actions") &&
    source.supportRoute.includes("data-closeout-batch-select-all") &&
    source.supportRoute.includes("data-closeout-batch-result") &&
    source.supportRoute.includes("data-closeout-batch-child-receipts") &&
    source.supportRoute.includes("data-closeout-batch-handoff") &&
    source.supportRoute.includes("data-closeout-batch-history-controls") &&
    source.supportRoute.includes("data-closeout-batch-history-filter") &&
    source.supportRoute.includes("data-closeout-batch-history-load") &&
    source.supportRoute.includes("data-closeout-batch-history-export") &&
    source.supportRoute.includes("data-closeout-batch-history-copy") &&
    source.supportRoute.includes("data-closeout-batch-history-copy-handoff") &&
    source.supportRoute.includes("data-closeout-batch-history-handoff-link") &&
    source.supportRoute.includes("data-closeout-batch-history-replay") &&
    source.supportRoute.includes("data-closeout-batch-history-replay-submit") &&
    source.supportRoute.includes(
      "data-closeout-batch-history-replay-handoff-submit",
    ) &&
    source.supportRoute.includes(
      "data-closeout-batch-history-replay-handoff-result",
    ) &&
    source.supportRoute.includes("submitReplayHandoff") &&
    source.supportRoute.includes("apply_closeout_replay_handoff") &&
    source.supportRoute.includes("data-closeout-batch-history-replay-result") &&
    source.supportRoute.includes("data-closeout-batch-history-empty") &&
    source.supportRoute.includes(
      'data-contract-marker="support-closeout-log-replay-filter-board"',
    ) &&
    source.supportRoute.includes("data-closeout-log-replay-controls") &&
    source.supportRoute.includes("data-closeout-log-replay-filter") &&
    source.supportRoute.includes("final_audit_gate_status") &&
    source.supportRoute.includes("final_audit_gate_receipt_id") &&
    source.supportRoute.includes("support.closeoutLogFinalAuditGateStatus") &&
    source.supportRoute.includes("finalTicketState") &&
    source.supportRoute.includes("data-closeout-log-replay-load") &&
    source.supportRoute.includes("data-closeout-log-replay-export") &&
    source.supportRoute.includes("data-closeout-log-replay-decision-view") &&
    source.supportRoute.includes("data-closeout-log-replay-copy") &&
    source.supportRoute.includes(
      'data-contract-marker="support-ticket-replay-receipt-evidence-board"',
    ) &&
    source.supportRoute.includes(
      "data-support-ticket-replay-receipt-controls",
    ) &&
    source.supportRoute.includes("data-support-ticket-replay-receipt-load") &&
    source.supportRoute.includes("data-support-ticket-replay-receipt-export") &&
    source.supportRoute.includes(
      "data-support-ticket-replay-receipt-section",
    ) &&
    source.supportRoute.includes("data-support-ticket-replay-receipt-copy") &&
    source.supportRoute.includes(
      'data-contract-marker="support-ticket-replay-action-panel"',
    ) &&
    source.supportRoute.includes(
      "data-support-ticket-replay-action-controls",
    ) &&
    source.supportRoute.includes("data-support-ticket-replay-action-load") &&
    source.supportRoute.includes("data-support-ticket-replay-action-export") &&
    source.supportRoute.includes("data-support-ticket-replay-action-item") &&
    source.supportRoute.includes("data-support-ticket-replay-action-copy") &&
    source.supportRoute.includes("readSupportTicketReplayReceiptActionPack") &&
    source.supportRoute.includes(
      "buildSupportTicketReplayReceiptActionHandoff",
    ) &&
    source.supportRoute.includes(
      "readSupportTicketReplayReceiptEvidencePackage",
    ) &&
    source.supportRoute.includes(
      "buildSupportTicketReplayReceiptEvidenceHandoff",
    ) &&
    source.supportRoute.includes("readSupportCloseoutLogReplayRows") &&
    source.supportRoute.includes("buildSupportCloseoutLogReplayHandoff") &&
    source.supportRoute.includes(
      "buildSupportCloseoutBatchHistoryReplayRequest",
    ) &&
    source.supportRoute.includes(
      "buildSupportCloseoutBatchHistoryReplayHandoff",
    ) &&
    source.supportRoute.includes(
      "buildSupportCloseoutBatchHistoryOperatorHandoff",
    ) &&
    source.supportRoute.includes("close_ready") &&
    source.supportRoute.includes("replay_blocked_receipts") &&
    source.supportRoute.includes("attach_audit_verification") &&
    source.supportRoute.includes("support-closeout-execution-controls") &&
    source.supportRoute.includes("support-closeout-post-control") &&
    source.supportRoute.includes("data-closeout-post-submit") &&
    source.supportRoute.includes("data-closeout-post-result") &&
    source.supportRoute.includes("data-closeout-row-prefill") &&
    source.supportRoute.includes("data-closeout-row-load") &&
    source.supportRoute.includes("data-closeout-row-select") &&
    source.supportRoute.includes("data-closeout-row-prefilled") &&
    source.supportRoute.includes("data-closeout-handoff") &&
    source.supportRoute.includes("SupportCloseoutPostConsole") &&
    source.supportRoute.includes("loadReconciliationRows") &&
    source.supportRoute.includes("applyCloseoutRow") &&
    source.supportRoute.includes("findRefreshedCloseoutRow") &&
    source.supportRoute.includes("buildCloseTicketHandoff") &&
    source.supportRoute.includes("readCloseoutReconciliationRows") &&
    source.supportRoute.includes("buildCloseoutPostRowsHref") &&
    source.supportRoute.includes("Authorization: `Bearer") &&
    source.supportRoute.includes('method: "POST"') &&
    source.supportRoute.includes("buildCloseoutPostReconciliationHref") &&
    source.supportRoute.includes("readReconciliationStatus") &&
    source.supportRoute.includes("supportActionLogCloseoutQueues") &&
    source.supportRoute.includes("supportCloseoutReconciliationQueues") &&
    source.supportRoute.includes("supportCloseoutExecutionControls") &&
    source.supportRoute.includes("data-execution-control") &&
    source.i18n.includes("support.closeoutPostTitle") &&
    source.i18n.includes("support.closeoutPostSubmit") &&
    source.i18n.includes("support.closeoutPostRecorded") &&
    source.i18n.includes("support.closeoutPostReconciliationStatus") &&
    source.i18n.includes("support.closeoutPostRowsLoad") &&
    source.i18n.includes("support.closeoutBatchHistoryReplayResult") &&
    source.i18n.includes("support.closeoutBatchHistoryReplayHandoff") &&
    source.i18n.includes("support.closeoutLogReplayTitle") &&
    source.i18n.includes("support.closeoutLogReplayDecision") &&
    source.i18n.includes("support.ticketReplayReceiptTitle") &&
    source.i18n.includes("support.ticketReplayReceiptLoad") &&
    source.i18n.includes("support.ticketReplayReceiptEvidence") &&
    source.i18n.includes("支持工单重放回执证据") &&
    source.i18n.includes("support.closeoutPostRowsSelect") &&
    source.i18n.includes("support.closeoutPostPrefilledNote") &&
    source.i18n.includes("support.closeoutPostHandoff") &&
    source.supportRoute.includes("support.closeoutExecutionAllowed") &&
    source.supportRoute.includes("support.closeoutExecutionPayload") &&
    source.supportRoute.includes("support.closeoutExecutionEvidence") &&
    source.supportRoute.includes("support.closeoutExecutionRefresh") &&
    source.i18n.includes("support.closeoutAuditBatchTitle") &&
    source.i18n.includes("support.closeoutAuditBatchReady") &&
    source.i18n.includes("support.closeoutAuditBatchBlocked") &&
    source.i18n.includes("support.closeoutAuditBatchAudit") &&
    source.i18n.includes("support.closeoutAuditSummaryLoad") &&
    source.i18n.includes("support.closeoutAuditSummaryFinalGateReceipts") &&
    source.i18n.includes("support.closeoutAuditSummaryFinalGateBlocked") &&
    source.i18n.includes("support.closeoutBatchSubmitTitle") &&
    source.i18n.includes("support.closeoutBatchSubmit") &&
    source.i18n.includes("support.closeoutBatchRecorded") &&
    source.i18n.includes("support.closeoutBatchChildReceipts") &&
    source.i18n.includes("support.closeoutBatchHandoff") &&
    source.i18n.includes(
      "support.billingOpsTicketManifestSupportCloseoutBatchHistory",
    ) &&
    source.i18n.includes("批量关闭历史") &&
    source.supportRoute.includes("attach_receipt_and_close_ticket") &&
    source.supportRoute.includes("rerun_apply_then_replay") &&
    source.supportRoute.includes("replay_blocked_receipts") &&
    source.supportCloseoutHttpSmoke.includes("has_audit_batch_board") &&
    source.supportCloseoutHttpSmoke.includes("has_audit_filter_controls") &&
    source.supportCloseoutHttpSmoke.includes("has_audit_batch_ready_control") &&
    source.supportCloseoutHttpSmoke.includes(
      "has_audit_batch_blocked_control",
    ) &&
    source.supportCloseoutHttpSmoke.includes("has_audit_batch_audit_control") &&
    source.supportCloseoutHttpSmoke.includes("has_audit_batch_submit_panel") &&
    source.supportCloseoutHttpSmoke.includes("has_audit_batch_submit_button") &&
    source.supportCloseoutHttpSmoke.includes(
      "has_audit_batch_request_preview",
    ) &&
    source.supportCloseoutHttpSmoke.includes(
      "has_audit_batch_selected_receipts",
    ) &&
    source.supportCloseoutHttpSmoke.includes(
      "has_audit_batch_selected_actions",
    ) &&
    source.supportCloseoutHttpSmoke.includes("has_audit_batch_select_all") &&
    source.supportCloseoutHttpSmoke.includes("has_audit_batch_history_board") &&
    source.supportCloseoutHttpSmoke.includes(
      "has_audit_batch_history_load_control",
    ) &&
    source.supportCloseoutHttpSmoke.includes(
      "has_audit_batch_history_export_links",
    ) &&
    source.supportCloseoutHttpSmoke.includes(
      "has_audit_batch_history_copy_handoff",
    ) &&
    source.supportCloseoutHttpSmoke.includes(
      'data-closeout-batch-history-copy-handoff="closeout-replay"',
    ) &&
    source.supportCloseoutHttpSmoke.includes(
      "http_get_closeout_batch_history_replay_audit",
    ) &&
    source.supportCloseoutHttpSmoke.includes(
      "http_get_support_ticket_manifest_closeout_replay_handoff",
    ) &&
    source.supportCloseoutHttpSmoke.includes(
      "http_get_support_ticket_exports_closeout_replay_handoff",
    ) &&
    source.supportCloseoutHttpSmoke.includes(
      "http_get_support_operator_ready_pack_closeout_replay_execution",
    ) &&
    source.supportCloseoutHttpSmoke.includes(
      "http_post_closeout_replay_handoff_receipt",
    ) &&
    source.supportCloseoutHttpSmoke.includes("apply_closeout_replay_handoff") &&
    source.supportCloseoutHttpSmoke.includes("support_operator_ready_pack") &&
    source.supportCloseoutHttpSmoke.includes(
      "has_audit_batch_history_filter_replay_audit",
    ) &&
    source.supportCloseoutHttpSmoke.includes(
      "has_closeout_log_replay_filter_board",
    ) &&
    source.supportCloseoutHttpSmoke.includes(
      "has_closeout_log_replay_decision_filter",
    ) &&
    source.supportCloseoutHttpSmoke.includes(
      "has_closeout_log_replay_decision_views",
    ) &&
    source.supportCloseoutBrowserSmoke.includes(
      "browser_replay_filter_decision_views",
    ) &&
    source.supportCloseoutHttpSmoke.includes(
      "http_get_closeout_replay_handoff_decision_filters",
    ) &&
    source.supportCloseoutHttpSmoke.includes(
      "http_get_closeout_replay_handoff_export_evidence",
    ) &&
    source.supportCloseoutHttpSmoke.includes(
      "replay_handoff_decision=hold_ticket",
    ) &&
    source.supportRoute.includes("action=apply_closeout_action") &&
    source.supportRoute.includes("action=apply_closeout_batch") &&
    source.supportRoute.includes("support-closeout-log") &&
    source.supportRoute.includes("replay_handoff_decision=close_ticket") &&
    source.supportRoute.includes("replay_handoff_decision=hold_ticket") &&
    source.supportRoute.includes("support-closeout-audit-summary") &&
    source.supportRoute.includes("support-closeout-reconciliation") &&
    source.supportRoute.includes("support-closeout-batch-history") &&
    source.supportRoute.includes(
      'data-closeout-batch-history-filter="replay_audit_status"',
    ) &&
    source.supportRoute.includes("data-closeout-batch-history-replay-audit") &&
    source.supportRoute.includes("closeout_status") &&
    source.supportRoute.includes(
      "support.closeoutBatchHistoryReplayAuditStatus",
    ) &&
    source.supportRoute.includes("billing.support_action_log") &&
    source.openapiContract.includes(
      "billing.support_ticket_closeout_replay_handoff",
    ) &&
    source.openapiContract.includes("closeout_replay_handoff") &&
    source.openapiContract.includes("replayed_recorded_href") &&
    source.openapiContract.includes("unresolved_blocked_href") &&
    source.openapiContract.includes("closeout_readiness") &&
    source.openapiContract.includes("closeout_action") &&
    source.openapiContract.includes("apply_closeout_action") &&
    source.openapiContract.includes("apply_closeout_batch") &&
    source.openapiContract.includes("apply_closeout_replay_handoff") &&
    source.openapiContract.includes(
      "support-closeout-replay-handoff-receipt+json",
    ) &&
    source.openapiContract.includes(
      "billing_support_closeout_replay_handoff_receipt",
    ) &&
    source.openapiContract.includes("supportCloseoutReceiptSchema") &&
    source.openapiContract.includes("supportCloseoutBatchReceiptSchema") &&
    source.openapiContract.includes("supportCloseoutBatchHistorySchema") &&
    source.openapiContract.includes("supportCloseoutLogSchema") &&
    source.openapiContract.includes("replay_handoff_decision") &&
    source.openapiContract.includes("final_handoff_receipt_id") &&
    source.openapiContract.includes("final_audit_gate_receipt_id") &&
    source.openapiContract.includes("final_audit_gate_status") &&
    source.openapiContract.includes("final_audit_gate_empty") &&
    source.supportActionLog.includes("final_audit_gate_empty") &&
    source.openapiContract.includes("final_ticket_decision") &&
    source.openapiContract.includes("unique_final_handoff_receipts") &&
    source.openapiContract.includes("unique_final_audit_gate_receipts") &&
    source.openapiContract.includes(
      "unique_external_ticket_bulk_result_receipts",
    ) &&
    source.openapiContract.includes("replay_handoff_close_ticket_entries") &&
    source.openapiContract.includes("replay_handoff_hold_ticket_entries") &&
    source.openapiContract.includes("supportCloseoutAuditSummarySchema") &&
    source.openapiContract.includes("supportCloseoutReconciliationSchema") &&
    source.openapiContract.includes("support-closeout-receipt+json") &&
    source.openapiContract.includes("support-closeout-log+json") &&
    source.openapiContract.includes("support-closeout-audit-summary+json") &&
    source.openapiContract.includes("support-closeout-reconciliation+json") &&
    source.openapiContract.includes("support-closeout-batch-history+json") &&
    source.openapiContract.includes("support-closeout-batch-receipt+json") &&
    source.openapiContract.includes("reconcile_closeout_history") &&
    source.openapiCheck.includes("closeout actions") &&
    source.openapiCheck.includes("support-closeout-log should document") &&
    source.openapiCheck.includes("replay handoff close/hold filters") &&
    source.openapiCheck.includes(
      "final handoff receipt and decision filters",
    ) &&
    source.openapiCheck.includes("final audit gate receipt/status filters") &&
    source.openapiCheck.includes(
      "external ticket bulk result receipt linkage",
    ) &&
    source.openapiCheck.includes(
      "support-closeout-audit-summary should document",
    ) &&
    source.openapiCheck.includes(
      "support-closeout-reconciliation should document",
    ) &&
    source.openapiCheck.includes(
      "support-closeout-batch-history should document",
    ) &&
    source.openapiCheck.includes("billingSupportTicketsActionTypeParam") &&
    source.openapiCheck.includes("record_final_timeline_attachment_coverage") &&
    source.openapiCheck.includes("attachment_coverage_entries") &&
    source.openapiCheck.includes("coverage_repair_request") &&
    source.supportActionLog.includes("actionType") &&
    source.supportActionLog.includes("attachment_coverage_recorded_entries") &&
    source.supportActionLog.includes("attachment_coverage_blocked_entries") &&
    source.supportActionLog.includes("coverage_repair_request") &&
    source.supportActionLog.includes(
      "billing_support_attachment_coverage_repair_request",
    ) &&
    source.supportActionLog.includes("buildAttachmentCoverageRepairRequest") &&
    source.supportRoute.includes(
      'data-contract-marker="support-ticket-attachment-coverage-receipt-filter-board"',
    ) &&
    source.supportRoute.includes(
      'data-contract-marker="support-ticket-attachment-coverage-repair-console"',
    ) &&
    source.supportRoute.includes(
      "supportTicketAttachmentCoverageReceiptQueues",
    ) &&
    source.supportRoute.includes(
      "buildSupportTicketAttachmentCoverageRepairHref",
    ) &&
    source.supportRoute.includes("readSupportAttachmentCoverageRepairRows") &&
    source.supportRoute.includes(
      "submitSupportTicketAttachmentCoverageRepair",
    ) &&
    source.supportRoute.includes(
      "data-support-ticket-attachment-coverage-receipt-filter",
    ) &&
    source.supportRoute.includes(
      "data-support-ticket-attachment-coverage-receipt-export",
    ) &&
    source.supportRoute.includes(
      "data-support-ticket-attachment-coverage-repair-submit",
    ) &&
    source.supportRoute.includes(
      'action_type: "record_final_timeline_attachment_coverage"',
    ) &&
    source.supportRoute.includes(
      'actionType: "record_final_timeline_attachment_coverage"',
    ) &&
    source.i18n.includes("support.ticketCoverageReceiptFilterTitle") &&
    source.i18n.includes("support.ticketCoverageReceiptFilterRecorded") &&
    source.i18n.includes("support.ticketCoverageReceiptFilterBlocked") &&
    source.i18n.includes("support.ticketCoverageRepairTitle") &&
    source.i18n.includes("support.ticketCoverageRepairSubmit") &&
    source.i18n.includes("support.keyQueueRecentEventSupportActionLog"),
  "Support action log should persist operator apply receipts, expose executable closeout receipts, publish closeout history exports, reconcile recorded/blocked closeout receipts into execution controls, and render close-ready/replay controls on the Support page.",
);

expect(
  source.publicSmoke.includes(
    "support billing key risk recent events content",
  ) &&
    source.publicSmoke.includes(
      "support billing operator execution receipt content",
    ) &&
    source.publicSmoke.includes(
      "support billing operator execution receipt endpoint",
    ) &&
    source.publicSmoke.includes(
      "support billing operator execution receipt pending filter",
    ) &&
    source.publicSmoke.includes(
      "support billing operator execution receipt completed filter",
    ) &&
    source.publicSmoke.includes(
      "support billing operator execution receipt invalid filter",
    ) &&
    source.publicSmoke.includes(
      "support billing operator execution receipt markdown filter",
    ) &&
    source.publicSmoke.includes(
      "support billing operator execution receipt csv filter",
    ) &&
    source.publicSmoke.includes(
      "support billing operator status overrides brief",
    ) &&
    source.publicSmoke.includes(
      "support billing operator status overrides brief markdown",
    ) &&
    source.publicSmoke.includes(
      "support billing operator status overrides brief csv",
    ) &&
    source.publicSmoke.includes(
      "expectOperatorExecutionStatusOverridesBrief",
    ) &&
    source.publicSmoke.includes(
      "application/vnd.ai-gateway.operator-execution-status-overrides-brief+json",
    ) &&
    source.publicSmoke.includes("expectOperatorExecutionReceiptFilter") &&
    source.publicSmoke.includes("expectOperatorExecutionReceiptTextFilter") &&
    source.publicSmoke.includes("expectOperatorExecutionReceiptFilterError") &&
    source.publicSmoke.includes("receipt_item_status=pending") &&
    source.publicSmoke.includes("Unauthorized") &&
    source.publicSmoke.includes('"completed", 20') &&
    source.publicSmoke.includes(
      "invalid_billing_support_tickets_receipt_item_status",
    ) &&
    source.publicSmoke.includes(
      "support billing key risk recent events apply audit link",
    ) &&
    source.publicSmoke.includes(
      "support billing key risk recent events manifest link",
    ) &&
    source.publicSmoke.includes(
      "support billing key risk recent events runbook link",
    ) &&
    source.publicSmoke.includes(
      "support billing key risk recent events runtime manifest link",
    ) &&
    source.publicSmoke.includes(
      "support billing key risk recent events work order link",
    ) &&
    source.publicSmoke.includes(
      "support billing key risk recent events ticket link",
    ),
  "Public smoke should verify Support page recent_events and operator execution receipt filter entrypoints.",
);

expect(
  source.publicSmoke.includes("SMOKE_CHECK_TIMEOUT_MS") &&
    source.publicSmoke.includes("SMOKE_PROGRESS") &&
    source.publicSmoke.includes("runSmokeCheck") &&
    source.publicSmoke.includes("withSmokeCheckTimeout") &&
    source.publicSmoke.includes("logSmokeResult") &&
    source.publicSmoke.includes("timed out after") &&
    source.publicSmokeHttp.includes("SMOKE_FETCH_TIMEOUT_MS") &&
    source.publicSmokeHttp.includes("SMOKE_TEXT_CACHE") &&
    source.publicSmokeHttp.includes("configureSmokeFetchTimeout") &&
    source.publicSmokeHttp.includes("smokeTextCache") &&
    source.publicSmokeHttp.includes("readSmokeText") &&
    source.publicSmokeHttp.includes("Smoke fetch timed out after"),
  "Public smoke should expose progress logs, per-check timeouts, fetch timeouts, and text caching so heartbeat/release runs cannot hang silently.",
);

expect(
  source.automationSmoke.includes("smokeAutomationHeartbeat") &&
    source.automationSmoke.includes("/support") &&
    source.automationSmoke.includes(
      "/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=review_budget&format=next-input",
    ) &&
    source.automationSmoke.includes(
      "/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=review_budget&format=work-order",
    ) &&
    source.automationSmoke.includes("AutomationHeartbeatSmokeResult") &&
    source.automationSmoke.includes("AutomationWorkOrder") &&
    source.automationSmoke.includes('status: "passed"') &&
    source.automationSmoke.includes("support_task_count") &&
    source.automationSmoke.includes("work_order_item_count") &&
    source.automationSmoke.includes("work_order_acceptance_report") &&
    source.automationSmoke.includes("recent_event_actions") &&
    source.automationSmoke.includes(
      'nextInput.cadence === "FREQ=MINUTELY;INTERVAL=15"',
    ) &&
    source.automationSmoke.includes(
      "nextInput.required_work_items.length >= 50",
    ) &&
    source.automationSmoke.includes("workOrder.work_items") &&
    source.automationSmoke.includes(
      'workOrder.object === "billing_support_automation_work_order"',
    ) &&
    source.automationSmoke.includes(
      "workOrder.acceptance_report?.minimum_items === 50",
    ) &&
    source.automationSmoke.includes("workItems.length >= 50") &&
    source.automationSmoke.includes("workOrder.next_heartbeat_input") &&
    source.automationSmoke.includes("automation next-input did not include") &&
    source.automationSmoke.includes('process.argv.includes("--json")') &&
    source.automationSmoke.includes(
      '"./node_modules/.bin/vite dev --port 3000"',
    ) &&
    source.automationSmoke.includes(
      "scripts/smoke/automation-heartbeat.ts --json",
    ) &&
    source.automationSmoke.includes(
      "SMOKE_BASE_URL=https://your-hosted-domain.example",
    ) &&
    source.automationSmoke.includes("remediation_hints") &&
    source.automationSmoke.includes("AuthSmokeError") &&
    source.automationSmoke.includes('status: "blocked"') &&
    source.automationSmoke.includes(
      'code: "local_auth_fixture_unavailable"',
    ) &&
    source.automationSmoke.includes('"AUTH_EMAIL_UNAVAILABLE"') &&
    source.automationSmoke.includes("required_environment") &&
    source.automationSmoke.includes("isLoopbackBaseUrl") &&
    source.automationSmoke.includes(
      "refresh local node_modules optional native bindings",
    ) &&
    source.automationSmoke.includes("DATABASE_URL and auth routes available") &&
    source.automationSmoke.includes("billing.key_risk_remediation.apply") &&
    source.automationSmoke.includes("billing.key_risk_remediation.preview") &&
    source.automationSmoke.includes(
      "billing.support_ticket_manifest.next_input",
    ) &&
    source.automationSmoke.includes("billing.support_automation_runbook") &&
    source.automationSmoke.includes("billing.support_automation_work_order") &&
    source.automationSmoke.includes("format=work-order") &&
    source.automationSmoke.includes("billing.support_ticket_draft"),
  "Automation smoke should verify Support page and authenticated support-ticket next-input recent_events over HTTP, while reporting local invite-only auth as a structured blocked result.",
);

expect(
  source.dashboardSmoke.includes(
    "/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=review_budget&format=next-input",
  ) &&
    source.dashboardSmoke.includes(
      "/api/billing/support-tickets?category=api_key_risk&severity=warning&support_action=review_budget&format=work-order",
    ) &&
    source.dashboardSmoke.includes("billing_support_automation_next_input") &&
    source.dashboardSmoke.includes("billing_support_automation_work_order") &&
    source.dashboardSmoke.includes('cadence === "FREQ=MINUTELY;INTERVAL=15"') &&
    source.dashboardSmoke.includes("required_work_items.length >=") &&
    source.dashboardSmoke.includes("supportWorkOrderItems.length >=") &&
    source.dashboardSmoke.includes(
      "keyRiskSupportWorkOrderBody.acceptance_report?.minimum_items === 50",
    ) &&
    source.dashboardSmoke.includes("billing.support_automation_work_order") &&
    source.dashboardSmoke.includes("billing.key_risk_remediation.apply") &&
    source.dashboardSmoke.includes("billing.key_risk_remediation.preview") &&
    source.dashboardSmoke.includes(
      "billing.support_ticket_manifest.next_input",
    ) &&
    source.dashboardSmoke.includes("billing.support_automation_runbook") &&
    source.dashboardSmoke.includes("billing.support_ticket_draft"),
  "Authenticated dashboard smoke should verify support-ticket next-input and work-order recent_events evidence.",
);

const cadenceTextSources: Array<[string, string]> = [
  ["automationManifest", source.automationManifest],
  ["automationOperatorDispatch", source.automationOperatorDispatch],
  ["automationOperatorDispatchReport", source.automationOperatorDispatchReport],
  ["automationRuntimeRemediationPlan", source.automationRuntimeRemediationPlan],
  [
    "automationOperatorExecutionStatusOverrides",
    source.automationOperatorExecutionStatusOverrides,
  ],
  ["automationSmoke", source.automationSmoke],
  ["dashboardSmoke", source.dashboardSmoke],
  ["supportApi", source.supportApi],
  // Provider uptime's 30-minute window is not an automation cadence.
  ["i18n", source.i18n.replace(/^\s*["']status\.uptime["']:\s*["'][^"'\n]*["'],?$/gm, "")],
  ["openapiContract", source.openapiContract],
];

const staleCadenceTextSources = cadenceTextSources
  .filter(([, text]) => {
    const withoutWorkMode = text.replaceAll("full_15_minute_product_slice", "");

    return /hourly|每小时|30-minute|30 分钟|FREQ=HOURLY|FREQ=MINUTELY;INTERVAL=30/.test(
      withoutWorkMode,
    );
  })
  .map(([name]) => name);

expect(
  staleCadenceTextSources.length === 0,
  `Automation cadence copy should say 15-minute/15 分钟 and must not keep hourly/30-minute cadence copy. Stale sources: ${staleCadenceTextSources.join(", ")}`,
);

if (failures.length > 0) {
  console.error("Automation heartbeat contract check failed:");

  for (const failure of failures) {
    console.error(`- ${failure}`);
  }

  process.exit(1);
}

console.log("Automation heartbeat contract check passed.");
