import { readFile } from "node:fs/promises";

const dashboardSource = await readFile(
  new URL("../src/routes/dashboard.tsx", import.meta.url),
  "utf8",
);
const supportPageSource = await readFile(
  new URL("../src/routes/support.tsx", import.meta.url),
  "utf8",
);
const playgroundSource = await readFile(
  new URL("../src/routes/playground.tsx", import.meta.url),
  "utf8",
);
const activitySource = await readFile(
  new URL("../src/routes/activity.tsx", import.meta.url),
  "utf8",
);
const billingSource = await readFile(
  new URL("../src/routes/billing.tsx", import.meta.url),
  "utf8",
);
const presetDetailSource = await readFile(
  new URL("../src/routes/dashboard_.presets.$id.tsx", import.meta.url),
  "utf8",
);
const billingReadinessSource = await readFile(
  new URL("../src/lib/billing-readiness.ts", import.meta.url),
  "utf8",
);
const creditsServerSource = await readFile(
  new URL("../src/lib/credits.server.ts", import.meta.url),
  "utf8",
);
const usageServerSource = await readFile(
  new URL("../src/lib/usage.server.ts", import.meta.url),
  "utf8",
);
const i18nSource = (
  await readFile(new URL("../src/lib/i18n.tsx", import.meta.url), "utf8")
).replaceAll("'", '"');
const guardrailDashboardSource = await readFile(
  new URL("../src/lib/guardrail-dashboard.ts", import.meta.url),
  "utf8",
);
const dashboardApiKeysRouteSource = await readFile(
  new URL("../src/routes/api/keys.ts", import.meta.url),
  "utf8",
);
const apiKeyAutomationExecutionPolicySource = await readFile(
  new URL(
    "../src/lib/api-key-automation-execution-policy.ts",
    import.meta.url,
  ),
  "utf8",
);
const personalOnboardingReadinessSource = await readFile(
  new URL("../src/lib/personal-onboarding-readiness.ts", import.meta.url),
  "utf8",
);
const personalOnboardingReadinessServerSource = await readFile(
  new URL(
    "../src/lib/personal-onboarding-readiness.server.ts",
    import.meta.url,
  ),
  "utf8",
);
const personalOnboardingReadinessRouteSource = await readFile(
  new URL("../src/routes/api/onboarding/readiness.ts", import.meta.url),
  "utf8",
);
const openApiContractSource = await readFile(
  new URL("../src/lib/openapi-contract.server.ts", import.meta.url),
  "utf8",
);
const billingSupportTicketsRouteSource = await readFile(
  new URL("../src/routes/api/billing/support-tickets.ts", import.meta.url),
  "utf8",
);
const supportActionLogSource = await readFile(
  new URL("../src/lib/support-action-log.server.ts", import.meta.url),
  "utf8",
);
const supportCloseoutHttpSmokeSource = await readFile(
  new URL("../scripts/smoke/support-closeout-http.ts", import.meta.url),
  "utf8",
);

const failures: Array<string> = [];

function expect(condition: unknown, message: string) {
  if (!condition) {
    failures.push(message);
  }
}

expect(
  dashboardSource.includes("fetch(`/api/presets/${encodeURIComponent(id)}`"),
  "Dashboard preset row mutations should use the resource-style /api/presets/{id} endpoint.",
);
expect(
  presetDetailSource.includes(
    "fetch(`/api/presets/${encodeURIComponent(preset.id)}`",
  ),
  "Dashboard preset detail mutations should use the resource-style /api/presets/{id} endpoint.",
);
expect(
  /Math\.max\(0,\s*presetOffset - PRESET_PAGE_SIZE\),\s*presetStatusFilter,\s*presetSearch,/.test(
    dashboardSource,
  ),
  "Dashboard preset previous-page action should preserve the active search query.",
);
expect(
  /presetOffset \+ PRESET_PAGE_SIZE,\s*presetStatusFilter,\s*presetSearch,/.test(
    dashboardSource,
  ),
  "Dashboard preset next-page action should preserve the active search query.",
);
expect(
  dashboardSource.includes("Budget exhausted"),
  "Dashboard API key rows should surface exhausted key budgets.",
);
expect(
  dashboardSource.includes("formatKeyBudgetNote(key, t)"),
  "Dashboard API key rows should explain remaining budget state.",
);
expect(
  dashboardSource.includes("getApiKeyLifecycleKind(key)") &&
    dashboardSource.includes("data-api-key-lifecycle") &&
    dashboardSource.includes('t("dashboard.keysLifecycleFilter")'),
  "Dashboard API key rows should expose a localized, explicit lifecycle state.",
);
expect(
  dashboardSource.includes('"dashboard.keysDisableDescription"') &&
    dashboardSource.includes('t("dashboard.keysRevokeDescription")') &&
    i18nSource.includes('"dashboard.keysRevokeDescription"') &&
    i18nSource.includes(
      "Permanently prevent this secret from authenticating. Usage and audit history are retained.",
    ) &&
    i18nSource.includes("永久阻止此密钥再次认证；用量和审计历史会继续保留。"),
  "Dashboard API key lifecycle actions should distinguish reversible disable from permanent revocation in both locales.",
);
expect(
  dashboardSource.includes('data-api-key-expired-recovery="true"') &&
    dashboardSource.includes('t("dashboard.keysExpiredDescription")') &&
    dashboardSource.includes('t("dashboard.keysExpiredCreateAction")') &&
    dashboardSource.includes("setShowCreateModal(true)") &&
    i18nSource.includes("Create a replacement, then revoke this key") &&
    i18nSource.includes("请先创建替代密钥"),
  "Expired Dashboard keys should offer localized replacement guidance instead of a misleading disable action.",
);
expect(
  dashboardSource.includes('t("dashboard.keysNeverExpires")') &&
    dashboardSource.includes('t("dashboard.keysExpirationLabel")') &&
    dashboardSource.includes('t("dashboard.keysNoExpiration")') &&
    i18nSource.includes('"dashboard.keysNeverExpires": "Never expires"') &&
    i18nSource.includes('"dashboard.keysNeverExpires": "永不过期"'),
  "Dashboard expiration fields should not reuse the semantically different never-used copy.",
);
expect(
  [
    "keysExpiration1Hour",
    "keysExpiration1Day",
    "keysExpiration7Days",
    "keysExpiration30Days",
    "keysExpiration90Days",
    "keysExpiration180Days",
    "keysExpiration1Year",
  ].every((key) => dashboardSource.includes(`t("dashboard.${key}")`)) &&
    !dashboardSource.includes('<option value="1h">1 hour</option>') &&
    !dashboardSource.includes('t("section.mgmtKeysNeverExpires")'),
  "Dashboard API-key expiration presets and management-key no-expiry state should use the shared localized lifecycle copy.",
);
expect(
  dashboardSource.includes('<option value="daily">Daily</option>') &&
    dashboardSource.includes('<option value="daily">') &&
    dashboardSource.includes('<option value="weekly">') &&
    dashboardSource.includes('<option value="monthly">'),
  "Every Dashboard API-key creation surface should expose daily, weekly, and monthly budget reset windows.",
);
expect(
  dashboardSource.includes('data-api-key-reset-window-editor="true"') &&
    dashboardSource.includes(
      'getKeyLifecycleState(target).kind !== "active"',
    ) &&
    dashboardSource.includes("onClick={() => onSaveKeyControls(key.id)}") &&
    dashboardSource.includes("!canEditResetWindow ||") &&
    dashboardSource.includes("keyControlsSavingId === key.id"),
  "Dashboard existing-key reset-window edits should reuse the guarded save path and stay disabled outside the active lifecycle.",
);
expect(
  dashboardSource.includes("route.suggested_actions?.length") &&
    dashboardSource.includes('className="router-sim-guidance"'),
  "Dashboard routing simulation should show reason-specific recovery guidance for filtered routes.",
);
expect(
  personalOnboardingReadinessSource.includes(
    "getPersonalOnboardingReadiness",
  ) &&
    personalOnboardingReadinessSource.includes(
      "getPersonalOnboardingReadinessForUser",
    ) &&
    personalOnboardingReadinessServerSource.includes(
      "personal_user_onboarding_readiness",
    ) &&
    personalOnboardingReadinessServerSource.includes(
      "provider_runtime_not_configured",
    ) &&
    personalOnboardingReadinessServerSource.includes("credits_empty") &&
    personalOnboardingReadinessServerSource.includes("api_key_missing") &&
    personalOnboardingReadinessServerSource.includes("ui_action") &&
    personalOnboardingReadinessServerSource.includes("focus_create_key_form") &&
    /target_id:\s*["']api-key-create["']/.test(
      personalOnboardingReadinessServerSource,
    ) &&
    /action_href:\s*["']\/dashboard#api-key-create["']/.test(
      personalOnboardingReadinessServerSource,
    ) &&
    /create_href:\s*["']\/dashboard#api-key-create["']/.test(
      personalOnboardingReadinessServerSource,
    ) &&
    personalOnboardingReadinessServerSource.includes("first_success_smoke") &&
    personalOnboardingReadinessServerSource.includes("recommended_models") &&
    personalOnboardingReadinessServerSource.includes(
      "recommended_model_key_creation",
    ) &&
    personalOnboardingReadinessServerSource.includes(
      "personal_onboarding_recommended_model_key_creation",
    ) &&
    personalOnboardingReadinessServerSource.includes(
      "personal_onboarding_create_key_confirmation_panel",
    ) &&
    personalOnboardingReadinessServerSource.includes(
      "personal_onboarding_create_key_preflight",
    ) &&
    personalOnboardingReadinessServerSource.includes("all_models_allowed") &&
    personalOnboardingReadinessServerSource.includes(
      "[data-dashboard-api-key-create-confirmation]",
    ) &&
    personalOnboardingReadinessServerSource.includes(
      "[data-dashboard-api-key-create-preflight]",
    ) &&
    personalOnboardingReadinessServerSource.includes(
      "multi_model_smoke_matrix",
    ) &&
    personalOnboardingReadinessServerSource.includes(
      "multi_model_quickstart",
    ) &&
    personalOnboardingReadinessServerSource.includes(
      "personal_onboarding_multi_model_smoke_matrix",
    ) &&
    personalOnboardingReadinessServerSource.includes(
      "personal_onboarding_multi_model_quickstart",
    ) &&
    personalOnboardingReadinessServerSource.includes(
      "create_scoped_key_then_run_playground",
    ) &&
    personalOnboardingReadinessServerSource.includes(
      "model_must_be_allowlisted",
    ) &&
    personalOnboardingReadinessServerSource.includes(
      "recommended_models[].id",
    ) &&
    personalOnboardingReadinessServerSource.includes(
      'authentication: "server_session"',
    ) &&
    personalOnboardingReadinessServerSource.includes(
      "selectRecommendedModels",
    ) &&
    personalOnboardingReadinessServerSource.includes(
      "playground_href: `/playground?model=",
    ) &&
    personalOnboardingReadinessServerSource.includes("operator_packet") &&
    personalOnboardingReadinessServerSource.includes(
      "support_handoff_contract",
    ) &&
    personalOnboardingReadinessServerSource.includes(
      "playground_first_success_support_handoff_contract",
    ) &&
    personalOnboardingReadinessServerSource.includes(
      "redacted_authorization_only",
    ) &&
    personalOnboardingReadinessServerSource.includes(
      "post_success_verification",
    ) &&
    personalOnboardingReadinessServerSource.includes(
      "personal_onboarding_post_success_verification",
    ) &&
    personalOnboardingReadinessServerSource.includes(
      "post_success_next_actions",
    ) &&
    personalOnboardingReadinessServerSource.includes(
      "personal_onboarding_post_success_next_actions",
    ) &&
    personalOnboardingReadinessServerSource.includes(
      "continue_multi_model_usage_after_first_success",
    ) &&
    personalOnboardingReadinessServerSource.includes(
      "second_model_success_verification",
    ) &&
    personalOnboardingReadinessServerSource.includes(
      "personal_onboarding_second_model_success_verification",
    ) &&
    personalOnboardingReadinessServerSource.includes(
      "evidence.source.second_model_handoff",
    ) &&
    personalOnboardingReadinessServerSource.includes("credit_ledger") &&
    personalOnboardingReadinessServerSource.includes("curl_command") &&
    personalOnboardingReadinessServerSource.includes("blocked_until") &&
    personalOnboardingReadinessServerSource.includes(
      "POST /v1/chat/completions with the request_body returns object=chat.completion.",
    ) &&
    personalOnboardingReadinessRouteSource.includes(
      "createFileRoute('/api/onboarding/readiness')",
    ) &&
    dashboardSource.includes("getPersonalOnboardingReadiness") &&
    dashboardSource.includes("firstRunReadiness") &&
    dashboardSource.includes("firstRunApiKeyAcquisition") &&
    dashboardSource.includes("firstRunRecommendedModels") &&
    dashboardSource.includes("firstRunRecommendedModelKeyCreation") &&
    dashboardSource.includes("newKeyCreateConfirmation") &&
    dashboardSource.includes("newKeyCreatePreflight") &&
    dashboardSource.includes("newKeyCreatePreflightChecks") &&
    dashboardSource.includes("newKeyAllowedModelPreview") &&
    dashboardSource.includes("firstRunMultiModelSmokeMatrix") &&
    dashboardSource.includes("firstRunMultiModelQuickstart") &&
    dashboardSource.includes("data-personal-onboarding-readiness") &&
    dashboardSource.includes("data-personal-onboarding-recommended-models") &&
    dashboardSource.includes(
      "data-personal-onboarding-recommended-model-key-creation",
    ) &&
    dashboardSource.includes("data-dashboard-api-key-create-confirmation") &&
    dashboardSource.includes("data-dashboard-api-key-create-preflight") &&
    dashboardSource.includes("data-dashboard-api-key-create-preflight-check") &&
    dashboardSource.includes('"dashboard.createKeyConfirmationEyebrow"') &&
    dashboardSource.includes('"dashboard.createKeyPreflightEyebrow"') &&
    dashboardSource.includes(
      "data-personal-onboarding-multi-model-smoke-matrix",
    ) &&
    dashboardSource.includes(
      "data-personal-onboarding-multi-model-quickstart",
    ) &&
    dashboardSource.includes(
      "data-personal-onboarding-multi-model-create-key",
    ) &&
    dashboardSource.includes(
      "data-personal-onboarding-multi-model-copy-request",
    ) &&
    dashboardSource.includes(
      "data-personal-onboarding-multi-model-smoke-row",
    ) &&
    dashboardSource.includes("onUseQuickstartModelForNewKey") &&
    dashboardSource.includes("onCopyQuickstartRequestBody") &&
    dashboardSource.includes("firstRunMultiModelQuickstart.cards.map") &&
    dashboardSource.includes("firstRunMultiModelSmokeMatrix.requests.map") &&
    dashboardSource.includes(
      "firstRunRecommendedModelKeyCreation.required_dashboard_selectors.map",
    ) &&
    dashboardSource.includes("onUseRecommendedModelForNewKey") &&
    dashboardSource.includes(
      "data-personal-onboarding-recommended-model-create-key",
    ) &&
    dashboardSource.includes("setNewKeyAllowedModels(model.id)") &&
    dashboardSource.includes('"dashboard.createKeyRecommendedModelNotice"') &&
    dashboardSource.includes("firstRunRecommendedModels.map") &&
    dashboardSource.includes("formatPersonalOnboardingStepLabel") &&
    dashboardSource.includes("first_success_smoke.playground_href") &&
    dashboardSource.includes("firstRunSmokePacket") &&
    dashboardSource.includes("firstRunSupportHandoffContract") &&
    dashboardSource.includes("firstRunPostSuccessVerification") &&
    dashboardSource.includes("firstRunPostSuccessNextActions") &&
    dashboardSource.includes("firstRunRuntimeResolutionContract") &&
    dashboardSource.includes("firstRunScopeRepairRetryVerification") &&
    dashboardSource.includes("firstRunSecondModelSuccessVerification") &&
    dashboardSource.includes("data-personal-onboarding-first-success-smoke") &&
    dashboardSource.includes(
      "data-personal-onboarding-support-handoff-contract",
    ) &&
    dashboardSource.includes(
      "data-personal-onboarding-post-success-verification",
    ) &&
    dashboardSource.includes(
      "data-personal-onboarding-first-success-runtime-resolution",
    ) &&
    dashboardSource.includes(
      "data-personal-onboarding-scope-repair-retry-verification",
    ) &&
    dashboardSource.includes(
      "data-personal-onboarding-second-model-success-verification",
    ) &&
    personalOnboardingReadinessServerSource.includes(
      "personal_onboarding_scope_repair_retry_verification",
    ) &&
    personalOnboardingReadinessServerSource.includes(
      "personal_first_success_runtime_resolution_contract",
    ) &&
    personalOnboardingReadinessServerSource.includes(
      "runtime_resolution_contract",
    ) &&
    personalOnboardingReadinessServerSource.includes(
      "resolve_provider_quota_or_byok_before_live_first_success",
    ) &&
    /["']\/dashboard#billing["'] as const/.test(
      personalOnboardingReadinessServerSource,
    ) &&
    personalOnboardingReadinessServerSource.includes("/dashboard#byok") &&
    /["']\/dashboard#api-keys["'] as const/.test(
      personalOnboardingReadinessServerSource,
    ) &&
    /["']\/dashboard#usage["'] as const/.test(
      personalOnboardingReadinessServerSource,
    ) &&
    /key:\s*["']check_shared_credits["'] as const/.test(
      personalOnboardingReadinessServerSource,
    ) &&
    /key:\s*["']check_byok_provider_quota["'] as const/.test(
      personalOnboardingReadinessServerSource,
    ) &&
    /key:\s*["']check_key_scope["'] as const/.test(
      personalOnboardingReadinessServerSource,
    ) &&
    /key:\s*["']check_usage_evidence["'] as const/.test(
      personalOnboardingReadinessServerSource,
    ) &&
    personalOnboardingReadinessServerSource.includes(
      "scope_repair_retry_verification",
    ) &&
    personalOnboardingReadinessServerSource.includes(
      '[data-playground-scope-repair-return="saved"]',
    ) &&
    personalOnboardingReadinessServerSource.includes(
      "evidence.source.scope_repair_retry",
    ) &&
    dashboardSource.includes("firstRunSmokePacket.curl_command") &&
    dashboardSource.includes("firstRunSmokePacket.acceptance_checks") &&
    dashboardSource.includes(
      "firstRunSupportHandoffContract.required_fields.map",
    ) &&
    dashboardSource.includes(
      "firstRunPostSuccessVerification.required_panels.map",
    ) &&
    dashboardSource.includes(
      "firstRunRuntimeResolutionContract.dashboard_entrypoints.map",
    ) &&
    dashboardSource.includes(
      "firstRunRuntimeResolutionContract.recovery_matrix.map",
    ) &&
    dashboardSource.includes(
      "data-personal-onboarding-first-success-runtime-resolution-matrix",
    ) &&
    dashboardSource.includes(
      "data-personal-onboarding-first-success-runtime-resolution-action",
    ) &&
    dashboardSource.includes("firstRunNextAction.label") &&
    dashboardSource.includes("firstRunCreateKeyAction") &&
    dashboardSource.includes(
      'firstRunNextAction?.ui_action.kind === "focus_create_key_form"',
    ) &&
    dashboardSource.includes("focusApiKeyCreateTarget") &&
    dashboardSource.includes(
      'data-dashboard-first-run-create-key-action="focus-create-key"',
    ) &&
    dashboardSource.includes('id="api-key-create"') &&
    dashboardSource.includes("dashboard-api-key-create-target") &&
    dashboardSource.includes("data-dashboard-api-key-create-target-notice") &&
    dashboardSource.includes("data-dashboard-api-key-card-create-action") &&
    dashboardSource.includes("data-dashboard-api-key-acquisition-guide") &&
    dashboardSource.includes(
      "data-dashboard-api-key-acquisition-primary-action",
    ) &&
    dashboardSource.includes("data-dashboard-api-key-acquisition-step") &&
    dashboardSource.includes("data-dashboard-api-key-get-started") &&
    dashboardSource.includes("data-dashboard-api-key-success-actions") &&
    dashboardSource.includes("data-dashboard-api-key-copy-secret") &&
    dashboardSource.includes("data-dashboard-api-key-open-chat-with-key") &&
    dashboardSource.includes(
      "data-dashboard-api-key-open-playground-with-key",
    ) &&
    dashboardSource.includes("dashboard-api-key-create-fields") &&
    dashboardSource.includes("data-dashboard-api-key-create-fields") &&
    dashboardSource.includes("dashboard-api-key-create-actions") &&
    dashboardSource.indexOf("data-dashboard-api-key-create-fields") <
      dashboardSource.indexOf("dashboard-api-key-create-actions") &&
    dashboardSource.includes("keyNameInputRef") &&
    dashboardSource.includes('"dashboard.createKeyFormTitle"') &&
    dashboardSource.includes('"dashboard.createKeyFormBody"') &&
    dashboardSource.includes('"dashboard.apiKeyGetStartedBody"') &&
    dashboardSource.includes('"dashboard.apiKeyGetStartedAction"') &&
    dashboardSource.includes('"dashboard.apiKeyAcquisitionTitle"') &&
    dashboardSource.includes('"dashboard.apiKeyAcquisitionPrimaryCreate"') &&
    dashboardSource.includes('"dashboard.apiKeyAcquisitionPrimaryChat"') &&
    dashboardSource.includes('"dashboard.apiKeyGetStartedStep1"') &&
    dashboardSource.includes('"dashboard.apiKeyGetStartedStep2"') &&
    dashboardSource.includes('"dashboard.apiKeyGetStartedStep3"') &&
    dashboardSource.includes('"dashboard.createKeySuccessNextTitle"') &&
    dashboardSource.includes('"dashboard.createKeyOpenChatWithKey"') &&
    dashboardSource.includes('"dashboard.createKeyChatHandoffPrompt"') &&
    dashboardSource.includes("ai-gateway-chat-dashboard-key-handoff") &&
    dashboardSource.includes("chat_dashboard_key_handoff") &&
    dashboardSource.includes("openChatWithNewKey") &&
    dashboardSource.includes('"dashboard.createKeyTargetNotice"') &&
    i18nSource.includes('"dashboard.createKeyFormTitle"') &&
    i18nSource.includes('"dashboard.createKeyFormBody"') &&
    i18nSource.includes('"dashboard.apiKeyGetStartedBody"') &&
    i18nSource.includes('"dashboard.apiKeyGetStartedNotice"') &&
    i18nSource.includes('"dashboard.apiKeyAcquisitionTitle"') &&
    i18nSource.includes('"dashboard.apiKeyAcquisitionBody"') &&
    i18nSource.includes('"dashboard.apiKeyAcquisitionStepCopyBody"') &&
    i18nSource.includes('"dashboard.apiKeyAcquisitionPrimaryCreate"') &&
    i18nSource.includes('"dashboard.apiKeyGetStartedStep1Body"') &&
    i18nSource.includes('"dashboard.apiKeyGetStartedStep2Body"') &&
    i18nSource.includes('"dashboard.apiKeyGetStartedStep3Body"') &&
    i18nSource.includes('"dashboard.createKeySuccessNextBody"') &&
    i18nSource.includes('"dashboard.createKeyCopySecret"') &&
    i18nSource.includes('"dashboard.createKeyOpenPlaygroundWithKey"') &&
    i18nSource.includes('"dashboard.createKeyChatHandoffPrompt"') &&
    i18nSource.includes('"dashboard.createKeyTargetNotice"') &&
    i18nSource.includes('"dashboard.createKeyRecommendedModelNotice"') &&
    openApiContractSource.includes("recommended_model_key_creation") &&
    openApiContractSource.includes(
      "personal_onboarding_recommended_model_key_creation",
    ) &&
    openApiContractSource.includes(
      "personal_onboarding_create_key_confirmation_panel",
    ) &&
    openApiContractSource.includes(
      "personal_onboarding_create_key_preflight",
    ) &&
    openApiContractSource.includes("empty_allowed_models_behavior") &&
    openApiContractSource.includes(
      "[data-dashboard-api-key-create-confirmation]",
    ) &&
    openApiContractSource.includes(
      "[data-dashboard-api-key-create-preflight]",
    ) &&
    openApiContractSource.includes("multi_model_smoke_matrix") &&
    openApiContractSource.includes("multi_model_quickstart") &&
    openApiContractSource.includes(
      "personal_onboarding_multi_model_smoke_matrix",
    ) &&
    openApiContractSource.includes(
      "personal_onboarding_multi_model_quickstart",
    ) &&
    openApiContractSource.includes("create_scoped_key_then_run_playground") &&
    openApiContractSource.includes("model_must_be_allowlisted") &&
    openApiContractSource.includes(
      "[data-dashboard-api-key-first-chat-open-playground-with-key]",
    ) &&
    dashboardSource.includes("firstRunRecommendedModel.id"),
  "Dashboard first-run panel should consume personal onboarding readiness, render blockers, expose the next action, focus the real create-key form for api_key_missing, render labeled create-key fields before the final create action, hand off to the recommended Playground model, and show the first-success smoke pack.",
);
expect(
  dashboardSource.includes("data-dashboard-model-discovery") &&
    dashboardSource.includes("data-dashboard-model-discovery-controls") &&
    dashboardSource.includes("data-dashboard-model-discovery-summary") &&
    dashboardSource.includes("data-dashboard-model-discovery-selected") &&
    dashboardSource.includes("data-dashboard-model-discovery-row") &&
    dashboardSource.includes("buildDashboardModelDiscoverySummary") &&
    dashboardSource.includes("modelDiscoveryQuery") &&
    dashboardSource.includes("modelDiscoveryProvider") &&
    dashboardSource.includes("modelDiscoveryCapability") &&
    dashboardSource.includes("modelDiscoveryMaxOutputPrice") &&
    dashboardSource.includes("modelDiscoveryMinContext") &&
    dashboardSource.includes("selectedDiscoveryModelId") &&
    dashboardSource.includes("onUseDiscoveredModelForNewKey") &&
    dashboardSource.includes("setNewKeyAllowedModels(modelId)") &&
    dashboardSource.includes("setRouterModel(modelId)") &&
    dashboardSource.includes("getModelPath(selectedDiscoveryModel)") &&
    dashboardSource.includes("emptyPlaygroundSearch") &&
    dashboardSource.includes("model: selectedDiscoveryModel.id") &&
    dashboardSource.includes('"dashboard.modelDiscoveryBody"') &&
    dashboardSource.includes('"dashboard.modelDiscoveryOpenPlayground"') &&
    dashboardSource.includes('"dashboard.modelDiscoveryUseForKey"') &&
    dashboardSource.includes('"dashboard.modelDiscoveryCheapestOutput"') &&
    i18nSource.includes('"dashboard.modelDiscoveryBody"') &&
    i18nSource.includes('"dashboard.modelDiscoverySearchPlaceholder"') &&
    i18nSource.includes('"dashboard.modelDiscoveryAllProviders"') &&
    i18nSource.includes('"dashboard.modelDiscoveryAllCapabilities"') &&
    i18nSource.includes('"dashboard.modelDiscoveryUseForKey"') &&
    i18nSource.includes('"dashboard.modelDiscoveryOpenPlayground"'),
  "Dashboard should expose an OpenRouter-style model discovery panel that filters catalog metadata, hands selected models to Playground, and can apply the selected model to a new API key.",
);
expect(
  !dashboardSource.includes("ai-gateway-playground-key") &&
    dashboardSource.includes(
      "data-dashboard-api-key-first-chat-open-playground-with-key",
    ) &&
    dashboardSource.includes("openPlaygroundWithNewKey") &&
    playgroundSource.includes("ai-gateway-playground-key") &&
    playgroundSource.includes("dashboardKeyHandoffReady") &&
    playgroundSource.includes(
      "window.sessionStorage.removeItem('ai-gateway-playground-key')",
    ) &&
    playgroundSource.includes("'/api/chat/completions'") &&
    playgroundSource.includes(
      "workspace_id=${encodeURIComponent(workspaceId)}",
    ) &&
    playgroundSource.includes("data-playground-dashboard-first-run") &&
    playgroundSource.includes("data-playground-dashboard-second-model") &&
    playgroundSource.includes("secondModelHandoffReady") &&
    playgroundSource.includes("new URLSearchParams(window.location.search)") &&
    playgroundSource.includes(
      "second_model_handoff: secondModelHandoffReady",
    ) &&
    playgroundSource.includes("playground_first_success_evidence") &&
    playgroundSource.includes("data-playground-first-success-evidence") &&
    playgroundSource.includes("copyFirstSuccessEvidenceJson") &&
    playgroundSource.includes("playground_first_success_support_handoff") &&
    playgroundSource.includes(
      "data-playground-first-success-support-handoff",
    ) &&
    playgroundSource.includes("copyFirstSuccessSupportHandoffJson") &&
    playgroundSource.includes(
      "ai-gateway-playground-first-success-support-handoff",
    ) &&
    playgroundSource.includes("persistFirstSuccessSupportHandoff") &&
    playgroundSource.includes("playground_model_scope_failure_recovery") &&
    playgroundSource.includes("data-playground-model-scope-failure-recovery") &&
    playgroundSource.includes("copyFailureRecoveryJson") &&
    playgroundSource.includes("model_not_allowed") &&
    playgroundSource.includes(
      "create_scoped_key: '/dashboard#api-key-create'",
    ) &&
    playgroundSource.includes("repair_key_scope") &&
    playgroundSource.includes("scope_repair_model") &&
    playgroundSource.includes("scope_repair_status") &&
    playgroundSource.includes("parseScopeRepairStatus") &&
    playgroundSource.includes("buildDashboardScopeRepairHref") &&
    playgroundSource.includes("data-playground-scope-repair-return") &&
    playgroundSource.includes("scopeRepairReturnReady") &&
    playgroundSource.includes("scope_repair_retry: scopeRepairReturnReady") &&
    playgroundSource.includes("scope_repair_status: scopeRepairReturnReady") &&
    playgroundSource.includes("api_key_included: false") &&
    playgroundSource.includes("prompt_included: false") &&
    playgroundSource.includes("buildFirstSuccessActivityHref") &&
    playgroundSource.includes("buildFirstSuccessBillingHref") &&
    playgroundSource.includes("/activity?generation=") &&
    playgroundSource.includes("/billing?generation=") &&
    dashboardSource.includes("buildFirstSuccessActivityHref") &&
    dashboardSource.includes("buildFirstSuccessBillingHref") &&
    dashboardSource.includes("/billing#ledger") &&
    activitySource.includes("data-activity-generation-focus") &&
    activitySource.includes("data-activity-generation-row") &&
    activitySource.includes("initialFilters.generation") &&
    activitySource.includes("copyHighlightedGenerationId") &&
    activitySource.includes("activity.openBillingEvidence") &&
    activitySource.includes("activity.retryInPlayground") &&
    activitySource.includes(
      "workspaceId={workspace === 'all' ? undefined : workspace}",
    ) &&
    billingSource.includes("data-billing-generation-focus") &&
    billingSource.includes("data-billing-generation-row") &&
    billingSource.includes("copyHighlightedGenerationId") &&
    billingSource.includes("billing.openGeneration") &&
    billingSource.includes(
      "buildReceiptDetailHref(highlightedLedgerEntry.id)",
    ) &&
    billingSource.includes("usageEventId") &&
    creditsServerSource.includes("usageEventId: creditLedger.usageEventId") &&
    usageServerSource.includes("usageEvent.id} ilike") &&
    i18nSource.includes('"activity.generationFocus"') &&
    i18nSource.includes('"activity.copyGeneration"') &&
    i18nSource.includes('"activity.retryInPlayground"') &&
    i18nSource.includes('"billing.generationFocus"') &&
    i18nSource.includes('"billing.copyGeneration"') &&
    i18nSource.includes('"billing.openGeneration"') &&
    playgroundSource.includes("'playground.dashboardFirstRunRun'") &&
    playgroundSource.includes("'playground.dashboardSecondModelRun'") &&
    playgroundSource.includes("onClick={() => void runPrompt()}") &&
    playgroundSource.includes("onClick={copyRequestJson}") &&
    i18nSource.includes('"playground.dashboardFirstRunTitle"') &&
    i18nSource.includes('"playground.dashboardFirstRunRun"') &&
    i18nSource.includes('"playground.dashboardFirstRunCopyRequest"') &&
    i18nSource.includes('"playground.dashboardSecondModelTitle"') &&
    i18nSource.includes('"playground.dashboardSecondModelRun"') &&
    i18nSource.includes('"playground.dashboardSecondModelCopyRequest"') &&
    i18nSource.includes('"playground.firstSuccessEvidenceTitle"') &&
    i18nSource.includes('"playground.firstSuccessSourceScopeRepair"') &&
    i18nSource.includes('"playground.copyFirstSuccessEvidence"') &&
    i18nSource.includes('"playground.copyFirstSuccessSupportHandoff"') &&
    i18nSource.includes('"playground.firstSuccessSupportTitle"') &&
    i18nSource.includes('"playground.modelScopeFailureTitle"') &&
    i18nSource.includes('"playground.modelScopeFailureRepairKey"') &&
    i18nSource.includes('"playground.modelScopeFailureCopy"') &&
    i18nSource.includes('"playground.scopeRepairReturnTitle"') &&
    i18nSource.includes('"playground.scopeRepairReturnRun"') &&
    i18nSource.includes('"playground.scopeRepairReturnCopyRequest"') &&
    i18nSource.includes('"dashboard.scopeRepairRetryVerificationTitle"') &&
    dashboardSource.includes(
      "data-dashboard-playground-first-success-record",
    ) &&
    dashboardSource.includes("multiModelReadinessStatus") &&
    dashboardSource.includes("firstRunMultiModelReadiness") &&
    dashboardSource.includes("serverOwnedMultiModelReadinessStatus") &&
    dashboardSource.includes("onCopyMultiModelReadinessSupportHandoff") &&
    dashboardSource.includes("multi_model_readiness") &&
    dashboardSource.includes("multiModelReadinessVerifiedCount") &&
    dashboardSource.includes("data-dashboard-multi-model-readiness") &&
    dashboardSource.includes(
      "data-dashboard-multi-model-readiness-copy-support-handoff",
    ) &&
    dashboardSource.includes(
      "personal_onboarding_multi_model_readiness_support_handoff",
    ) &&
    personalOnboardingReadinessServerSource.includes(
      "personal_onboarding_multi_model_readiness",
    ) &&
    personalOnboardingReadinessServerSource.includes(
      "personal_onboarding_multi_model_readiness_support_handoff_contract",
    ) &&
    personalOnboardingReadinessServerSource.includes(
      "server_contract_with_dashboard_evidence_overlay",
    ) &&
    openApiContractSource.includes("multi_model_readiness") &&
    openApiContractSource.includes(
      "personal_onboarding_multi_model_readiness_support_handoff",
    ) &&
    dashboardSource.includes("latestPlaygroundSecondModelVerified") &&
    dashboardSource.includes(
      "data-dashboard-playground-second-model-success-record",
    ) &&
    dashboardSource.includes(
      "data-dashboard-playground-second-model-open-activity",
    ) &&
    dashboardSource.includes(
      "data-dashboard-playground-second-model-open-billing",
    ) &&
    dashboardSource.includes("second_model_handoff") &&
    dashboardSource.includes(
      "readDashboardPlaygroundFirstSuccessSupportHandoff",
    ) &&
    dashboardSource.includes("readDashboardChatFirstSuccessEvidence") &&
    dashboardSource.includes("latestChatFirstSuccessEvidence") &&
    dashboardSource.includes("data-dashboard-chat-first-success-record") &&
    dashboardSource.includes(
      "data-dashboard-chat-first-success-open-activity",
    ) &&
    dashboardSource.includes(
      "data-dashboard-chat-first-success-open-billing",
    ) &&
    dashboardSource.includes(
      "data-dashboard-chat-first-success-copy-evidence",
    ) &&
    dashboardSource.includes("ai-gateway-chat-first-success-evidence") &&
    dashboardSource.includes("chat_first_success_evidence") &&
    personalOnboardingReadinessServerSource.includes(
      "personal_onboarding_chat_success_verification",
    ) &&
    personalOnboardingReadinessServerSource.includes(
      "ai-gateway-chat-first-success-evidence",
    ) &&
    personalOnboardingReadinessServerSource.includes(
      "[data-dashboard-chat-first-success-record]",
    ) &&
    openApiContractSource.includes(
      "personal_onboarding_chat_success_verification",
    ) &&
    openApiContractSource.includes("ai-gateway-chat-first-success-evidence") &&
    dashboardSource.includes(
      "data-dashboard-playground-first-success-post-success-verification",
    ) &&
    dashboardSource.includes("latestPlaygroundUsageMatch") &&
    dashboardSource.includes("latestPlaygroundLedgerMatch") &&
    dashboardSource.includes("playground_first_success_support_handoff") &&
    dashboardSource.includes("latestPlaygroundFirstSuccessHandoff") &&
    dashboardSource.includes('"dashboard.playgroundFirstSuccessTitle"') &&
    dashboardSource.includes('"dashboard.chatFirstSuccessTitle"') &&
    dashboardSource.includes('"dashboard.playgroundSecondModelSuccessTitle"') &&
    i18nSource.includes('"dashboard.playgroundFirstSuccessTitle"') &&
    i18nSource.includes('"dashboard.chatFirstSuccessTitle"') &&
    i18nSource.includes('"dashboard.chatFirstSuccessEvidenceCopied"') &&
    i18nSource.includes('"dashboard.playgroundFirstSuccessSecondModel"') &&
    i18nSource.includes('"dashboard.multiModelReadinessMultiVerifiedTitle"') &&
    i18nSource.includes(
      '"dashboard.multiModelReadinessSecondBillingPendingTitle"',
    ) &&
    i18nSource.includes('"dashboard.multiModelReadinessCopySupportHandoff"') &&
    i18nSource.includes(
      '"dashboard.multiModelReadinessSupportHandoffCopied"',
    ) &&
    i18nSource.includes('"dashboard.playgroundSecondModelSuccessTitle"') &&
    i18nSource.includes('"dashboard.playgroundFirstSuccessScopeRepair"') &&
    i18nSource.includes(
      '"dashboard.playgroundFirstSuccessVerificationEyebrow"',
    ) &&
    i18nSource.includes('"dashboard.playgroundFirstSuccessUsageVerified"') &&
    i18nSource.includes('"dashboard.playgroundFirstSuccessLedgerReview"') &&
    dashboardSource.includes(
      "data-dashboard-playground-first-success-next-actions",
    ) &&
    dashboardSource.includes(
      "data-dashboard-playground-first-success-copy-generation",
    ) &&
    dashboardSource.includes(
      "data-dashboard-playground-first-success-continue-playground",
    ) &&
    dashboardSource.includes(
      "data-dashboard-playground-first-success-try-next-model",
    ) &&
    dashboardSource.includes(
      "data-dashboard-playground-first-success-create-next-key",
    ) &&
    dashboardSource.includes(
      "data-dashboard-playground-first-success-next-readiness",
    ) &&
    dashboardSource.includes(
      "data-dashboard-playground-first-success-next-preflight",
    ) &&
    dashboardSource.includes(
      "data-dashboard-playground-first-success-copy-next-preflight",
    ) &&
    dashboardSource.includes(
      "dashboard_playground_first_success_next_model_preflight",
    ) &&
    dashboardSource.includes(
      "data-dashboard-api-key-next-model-create-context",
    ) &&
    dashboardSource.includes(
      "data-dashboard-api-key-next-model-create-receipt",
    ) &&
    dashboardSource.includes(
      "data-dashboard-api-key-next-model-open-playground-with-key",
    ) &&
    dashboardSource.includes("buildSecondModelHandoffHref") &&
    dashboardSource.includes('handoff", "second_model"') &&
    dashboardSource.includes("createKeyNextModelPreflight.next_actions") &&
    dashboardSource.includes(
      "dashboard.createKeyNextModelReceiptUseKeyInPlayground",
    ) &&
    dashboardSource.includes("pendingCreateKeyNextModelPreflight") &&
    dashboardSource.includes("createdKeyNextModelPreflight") &&
    dashboardSource.includes("firstSuccessFollowupReadinessStatus") &&
    dashboardSource.includes("firstSuccessFollowupEstimatedCostMicroUsd") &&
    dashboardSource.includes("firstSuccessFollowupAllowedKey") &&
    dashboardSource.includes("firstSuccessFollowupPreflight") &&
    dashboardSource.includes("onCopyFirstSuccessNextModelPreflight") &&
    dashboardSource.includes("estimateModelCostMicroUsd") &&
    dashboardSource.includes("onCopyFirstSuccessGeneration") &&
    dashboardSource.includes("firstSuccessFollowupModel") &&
    i18nSource.includes('"dashboard.playgroundFirstSuccessNextActionsTitle"') &&
    i18nSource.includes(
      '"dashboard.playgroundFirstSuccessContinuePlayground"',
    ) &&
    i18nSource.includes('"dashboard.playgroundFirstSuccessTryNextModel"') &&
    i18nSource.includes(
      '"dashboard.playgroundFirstSuccessNextReadinessCost"',
    ) &&
    i18nSource.includes(
      '"dashboard.playgroundFirstSuccessNextReadinessKeyAllowed"',
    ) &&
    i18nSource.includes(
      '"dashboard.playgroundFirstSuccessCopyNextPreflight"',
    ) &&
    i18nSource.includes('"dashboard.createKeyNextModelContextEyebrow"') &&
    i18nSource.includes('"dashboard.createKeyNextModelReceiptEyebrow"'),
  "Dashboard API-key creation should open Playground without persisting the plaintext key, and Playground should use the authenticated same-origin server path, expose a first-run request action, render sanitized first-success evidence plus a redacted support handoff, correlate usage activity and credits ledger review, and show recovery actions.",
);
expect(
  dashboardSource.includes("setCreateKeyError(null)") &&
    dashboardSource.includes(
      "const payload = await readJsonResponse(response)",
    ) &&
    dashboardSource.includes("readApiKeyCreateReceipt(payload)") &&
    dashboardSource.includes("dashboard_api_key_create_receipt") &&
    dashboardSource.includes("dashboard_api_key_create_scope_receipt") &&
    dashboardSource.includes("data-dashboard-api-key-create-scope-receipt") &&
    dashboardSource.includes("dashboard.createKeyScopeReceiptEyebrow") &&
    dashboardSource.includes("dashboard.createKeyScopeReceiptScopedRecovery") &&
    dashboardSource.includes("dashboard_api_key_post_create_checklist") &&
    dashboardSource.includes("data-dashboard-api-key-post-create-checklist") &&
    dashboardSource.includes(
      "data-dashboard-api-key-post-create-checklist-step",
    ) &&
    dashboardSource.includes('"dashboard.createKeyReceiptChecklistTitle"') &&
    dashboardSource.includes("dashboard_api_key_models_probe_receipt") &&
    dashboardSource.includes("buildApiKeyModelsProbeReceipt") &&
    dashboardSource.includes("countOpenAiModelListItems") &&
    dashboardSource.includes("onTestNewKeyModels") &&
    dashboardSource.includes("onCopyNewKeyModelsProbeReceipt") &&
    dashboardSource.includes("onSubmitNewKeyModelsProbeReceipt") &&
    dashboardSource.includes("onSubmitNewKeyAuthenticatedSmokeResult") &&
    dashboardSource.includes("buildApiKeyAuthenticatedSmokeResult") &&
    dashboardSource.includes("models_probe_failure_request") &&
    dashboardSource.includes("supportBodyTemplate") &&
    dashboardSource.includes("record_api_key_models_probe_failure") &&
    dashboardSource.includes("record_api_key_authenticated_smoke_result") &&
    dashboardSource.includes("smoke_result: smokeResult") &&
    dashboardSource.includes(
      "dashboard_api_key_create_authenticated_smoke_result",
    ) &&
    dashboardSource.includes("api_key_authenticated_smoke") &&
    dashboardSource.includes("probe_receipt: newKeyModelsProbeReceipt") &&
    dashboardSource.includes("authorization: `Bearer ${newKey}`") &&
    /buildCreatedKeyModelsCurl\(\s*createKeyReceiptView!\.plaintextKey\s*,?\s*\)/.test(
      dashboardSource,
    ) &&
    dashboardSource.includes("first_chat_request") &&
    dashboardSource.includes("dashboard_api_key_first_chat_request") &&
    dashboardSource.includes("data-dashboard-api-key-first-chat-request") &&
    dashboardSource.includes("data-dashboard-api-key-first-chat-test") &&
    dashboardSource.includes(
      "data-dashboard-api-key-first-chat-open-playground-with-key",
    ) &&
    dashboardSource.includes("openPlaygroundWithNewKey(") &&
    !dashboardSource.includes("window.sessionStorage.setItem(") &&
    dashboardSource.includes("first_chat_request.playground_href") &&
    dashboardSource.includes("dashboard_api_key_first_chat_receipt") &&
    dashboardSource.includes("dashboard_api_key_first_chat_debit_evidence") &&
    dashboardSource.includes("data-dashboard-api-key-first-chat-receipt") &&
    dashboardSource.includes(
      "data-dashboard-api-key-first-chat-debit-evidence",
    ) &&
    dashboardSource.includes("onTestNewKeyFirstChat") &&
    dashboardSource.includes("buildApiKeyFirstChatReceipt") &&
    dashboardSource.includes("readJsonUsageCostMicroUsd") &&
    dashboardSource.includes("readOptionalIntegerHeader") &&
    dashboardSource.includes("x-generation-id") &&
    dashboardSource.includes("x-credits-balance-micro-usd") &&
    dashboardSource.includes("usage_cost_micro_usd") &&
    dashboardSource.includes("credits_balance_after_micro_usd") &&
    dashboardSource.includes("usage_snapshot_href") &&
    dashboardSource.includes("billing_ledger_href") &&
    dashboardSource.includes("buildCreatedKeyFirstChatCurl") &&
    dashboardSource.includes("buildCreatedKeyFirstChatPython") &&
    dashboardSource.includes("dashboard.createKeyReceiptFirstChatTitle") &&
    dashboardSource.includes("dashboard.createKeyReceiptFirstChatGeneration") &&
    dashboardSource.includes(
      "dashboard.createKeyReceiptFirstChatUseKeyInPlayground",
    ) &&
    i18nSource.includes(
      '"dashboard.createKeyReceiptFirstChatUseKeyInPlayground"',
    ) &&
    dashboardSource.includes("dashboard.createKeyReceiptFirstChatCost") &&
    dashboardSource.includes("dashboard.createKeyReceiptFirstChatBalance") &&
    dashboardSource.includes("dashboard.createKeyReceiptFirstChatUsageLink") &&
    dashboardSource.includes(
      "dashboard.createKeyReceiptFirstChatCreditsLink",
    ) &&
    dashboardSource.includes("dashboard.createKeyReceiptFirstChatLedgerLink") &&
    dashboardSource.includes("dashboard.createKeyReceiptTitle") &&
    dashboardSource.includes("dashboard.createKeyReceiptProbePassed") &&
    dashboardSource.includes("dashboard.createKeyReceiptProbeSupportSubmit") &&
    dashboardSource.includes("dashboard.createKeyReceiptSmokeSupportSubmit") &&
    i18nSource.includes('"dashboard.createKeyScopeReceiptAllModels"') &&
    i18nSource.includes('"dashboard.createKeyScopeReceiptBlank"') &&
    i18nSource.includes('"dashboard.createKeyScopeReceiptAllModelsRecovery"') &&
    dashboardSource.includes("readApiKeyCreateError(") &&
    dashboardSource.includes("readApiKeyCreateSupportDiagnostic(") &&
    dashboardSource.includes("server_diagnostic: input.serverDiagnostic") &&
    dashboardSource.includes("Open GET /api/keys to verify session") &&
    dashboardSource.includes("isApiKeyReadinessPayload") &&
    dashboardSource.includes('method: "GET"') &&
    dashboardSource.includes("readinessPayload.default_workspace.id") &&
    dashboardSource.includes("workspaceId: createWorkspaceId || null") &&
    dashboardSource.includes('t("dashboard.createKeyFailedWorkspace")') &&
    dashboardSource.includes('t("dashboard.createKeyUnexpectedResponse")') &&
    dashboardSource.includes("finally") &&
    dashboardSource.includes("setIsCreating(false)") &&
    dashboardSource.includes("data-dashboard-api-key-limit-readiness") &&
    dashboardSource.includes(
      "data-dashboard-api-key-production-readiness-gate",
    ) &&
    dashboardSource.includes("displayedApiKeyLimitSummary") &&
    dashboardSource.includes("displayedApiKeyLimitSupport") &&
    dashboardSource.includes("displayedApiKeyProductionReadinessGate") &&
    dashboardSource.includes("production_readiness_gate") &&
    dashboardSource.includes("dashboard_api_key_production_readiness_gate") &&
    dashboardSource.includes("dashboard_api_key_production_preflight_item") &&
    dashboardSource.includes(
      "dashboard_api_key_production_preflight_summary",
    ) &&
    dashboardSource.includes("data-dashboard-api-key-production-preflight") &&
    dashboardSource.includes(
      "data-dashboard-api-key-production-preflight-item",
    ) &&
    dashboardSource.includes(
      "data-dashboard-api-key-production-launch-blockers",
    ) &&
    dashboardSource.includes("readiness_review_request") &&
    dashboardSource.includes("launch_blocker_codes") &&
    dashboardSource.includes("preflight_items") &&
    dashboardSource.includes("preflight_summary") &&
    dashboardSource.includes("production_launch_allowed_now") &&
    dashboardSource.includes("limit_risk_review_required") &&
    dashboardSource.includes("models_probe_required_after_create") &&
    dashboardSource.includes("models_probe_operator_packet") &&
    dashboardSource.includes("first_chat_pending") &&
    dashboardSource.includes("first_chat_evidence") &&
    dashboardSource.includes("first_chat_debit_evidence") &&
    dashboardSource.includes("usage_cost_present") &&
    dashboardSource.includes("wallet_balance_header_present") &&
    dashboardSource.includes("generation_href") &&
    dashboardSource.includes("credits_href") &&
    dashboardSource.includes("billing_ledger_href") &&
    dashboardSource.includes(
      "data-dashboard-api-key-production-first-chat-evidence",
    ) &&
    dashboardSource.includes(
      "data-dashboard-api-key-production-first-chat-debit-evidence",
    ) &&
    dashboardSource.includes(
      "dashboard_api_key_models_probe_operator_packet",
    ) &&
    dashboardSource.includes(
      "data-dashboard-api-key-models-probe-operator-packet",
    ) &&
    dashboardSource.includes(
      "data-dashboard-api-key-models-probe-operator-packet-body",
    ) &&
    dashboardSource.includes("dashboard.apiKeyLimitReadiness") &&
    dashboardSource.includes("dashboard.apiKeyLimitSupportBrief") &&
    dashboardSource.includes("dashboard.apiKeyProductionReadinessGate") &&
    dashboardSource.includes(
      "dashboard.apiKeyProductionReadinessModelsProbePacket",
    ) &&
    dashboardSource.includes(
      "dashboard.apiKeyProductionReadinessFirstChatEvidence",
    ) &&
    dashboardSource.includes(
      "dashboard.apiKeyProductionReadinessFirstChatDebitEvidence",
    ) &&
    dashboardSource.includes(
      "dashboard.apiKeyProductionReadinessFirstChatGenerationLink",
    ) &&
    dashboardSource.includes(
      "dashboard.apiKeyProductionReadinessFirstChatCreditsLink",
    ) &&
    dashboardSource.includes(
      "dashboard.apiKeyProductionReadinessFirstChatLedgerLink",
    ) &&
    dashboardSource.includes("dashboard.apiKeyProductionReadinessReady") &&
    dashboardSource.includes(
      "dashboard.apiKeyProductionReadinessReviewRequired",
    ) &&
    dashboardSource.includes("dashboard_api_key_scope_update_receipt") &&
    dashboardSource.includes("data-dashboard-api-key-scope-update-receipt") &&
    dashboardSource.includes("readApiKeyScopeUpdateReceipt") &&
    dashboardSource.includes("dashboard.keyScopeUpdateReceiptOpenPlayground") &&
    dashboardSource.includes("dashboard_api_key_scope_repair_prefill") &&
    dashboardSource.includes("data-dashboard-api-key-scope-repair") &&
    dashboardSource.includes("readDashboardScopeRepairRequest") &&
    dashboardSource.includes("appendAllowedModelInput") &&
    dashboardSource.includes("buildPlaygroundModelRetryHref") &&
    dashboardSource.includes("scope_repair_status") &&
    dashboardSource.includes('"saved"') &&
    dashboardSource.includes("scope_repair_source") &&
    dashboardSource.includes("onSubmitApiKeyLimitReadinessReview") &&
    dashboardSource.includes("record_api_key_limit_readiness_review") &&
    dashboardSource.includes(
      'data-api-key-limit-readiness-submit="record_api_key_limit_readiness_review"',
    ) &&
    dashboardSource.includes('role="alert"') &&
    dashboardSource.includes("buildApiKeyCreateFailureDiagnostic") &&
    dashboardSource.includes("retry_request:") &&
    dashboardSource.includes("support_ticket_request:") &&
    dashboardSource.includes("dashboard.createKeyFailureRetry") &&
    dashboardSource.includes("dashboard.createKeyFailureCheckReadiness") &&
    dashboardSource.includes("dashboard.createKeyFailureOpenSupport") &&
    dashboardSource.includes("dashboard.api_key_create_failure_diagnostic") &&
    dashboardSource.includes("onCopyCreateKeyFailureDiagnostic") &&
    dashboardSource.includes("dashboard.createKeyFailureDiagnosticCopy") &&
    dashboardSource.includes("onSubmitCreateKeyFailureDiagnostic") &&
    dashboardSource.includes("record_api_key_create_failure") &&
    dashboardSource.includes("readApiKeyCreateFailureRetryGuidance(") &&
    dashboardSource.includes(
      "billing_support_api_key_create_failure_retry_guidance",
    ) &&
    dashboardSource.includes("dashboard.createKeyFailureSupportSubmit") &&
    i18nSource.includes('"dashboard.createKeyFailedWorkspace"') &&
    i18nSource.includes('"dashboard.createKeyUnexpectedResponse"') &&
    i18nSource.includes('"dashboard.createKeyFailureDiagnosticBody"') &&
    i18nSource.includes('"dashboard.createKeyFailureDiagnosticCopied"') &&
    i18nSource.includes('"dashboard.apiKeyLimitReadiness"') &&
    i18nSource.includes('"dashboard.apiKeyLimitSupportBrief"') &&
    i18nSource.includes('"dashboard.apiKeyLimitReviewSubmit"') &&
    i18nSource.includes('"dashboard.apiKeyLimitReviewSubmitted"') &&
    i18nSource.includes('"dashboard.apiKeyProductionReadinessGate"') &&
    i18nSource.includes('"dashboard.createKeyReceiptFirstChatTitle"') &&
    i18nSource.includes('"dashboard.createKeyReceiptFirstChatGeneration"') &&
    i18nSource.includes('"dashboard.createKeyReceiptFirstChatCost"') &&
    i18nSource.includes('"dashboard.createKeyReceiptFirstChatBalance"') &&
    i18nSource.includes('"dashboard.createKeyReceiptFirstChatUsageLink"') &&
    i18nSource.includes('"dashboard.createKeyReceiptFirstChatCreditsLink"') &&
    i18nSource.includes('"dashboard.createKeyReceiptFirstChatLedgerLink"') &&
    i18nSource.includes(
      '"dashboard.apiKeyProductionReadinessModelsProbePacket"',
    ) &&
    i18nSource.includes(
      '"dashboard.apiKeyProductionReadinessFirstChatEvidence"',
    ) &&
    i18nSource.includes(
      '"dashboard.apiKeyProductionReadinessFirstChatUsagePresent"',
    ) &&
    i18nSource.includes(
      '"dashboard.apiKeyProductionReadinessFirstChatDebitEvidence"',
    ) &&
    i18nSource.includes(
      '"dashboard.apiKeyProductionReadinessFirstChatDebitReady"',
    ) &&
    i18nSource.includes(
      '"dashboard.apiKeyProductionReadinessFirstChatDebitMissing"',
    ) &&
    i18nSource.includes(
      '"dashboard.apiKeyProductionReadinessFirstChatGenerationLink"',
    ) &&
    i18nSource.includes(
      '"dashboard.apiKeyProductionReadinessFirstChatCreditsLink"',
    ) &&
    i18nSource.includes(
      '"dashboard.apiKeyProductionReadinessFirstChatLedgerLink"',
    ) &&
    i18nSource.includes('"dashboard.apiKeyProductionReadinessReady"') &&
    i18nSource.includes(
      '"dashboard.apiKeyProductionReadinessReviewRequired"',
    ) &&
    i18nSource.includes('"dashboard.keyScopeUpdateReceiptTitle"') &&
    i18nSource.includes('"dashboard.keyScopeUpdateReceiptOpenPlayground"') &&
    i18nSource.includes('"dashboard.keyScopeRepairTitle"') &&
    i18nSource.includes('"dashboard.keyScopeRepairSaveNext"') &&
    i18nSource.includes('"dashboard.keyScopeRepairSaved"') &&
    i18nSource.includes('"dashboard.keyScopeRepairRetryPlayground"') &&
    i18nSource.includes('"dashboard.createKeyFailureSupportSubmitted"'),
  "Dashboard API key creation should surface localized API/server errors, expose copyable and submit-ready support diagnostics, and always reset the creating state.",
);
expect(
  dashboardApiKeysRouteSource.includes("GET: async ({ request })") &&
    dashboardApiKeysRouteSource.includes("readDashboardWorkspaceScope") &&
    dashboardApiKeysRouteSource.includes("dashboard_api_keys_readiness") &&
    dashboardApiKeysRouteSource.includes("ensureDefaultWorkspaceForUser") &&
    dashboardApiKeysRouteSource.includes("readCreateWorkspaceId") &&
    dashboardApiKeysRouteSource.includes("buildApiKeysReadinessResponse") &&
    dashboardApiKeysRouteSource.includes("create_contract") &&
    dashboardApiKeysRouteSource.includes("key_limit_summary") &&
    dashboardApiKeysRouteSource.includes("key_limit_support") &&
    dashboardApiKeysRouteSource.includes("dashboard_api_key_limit_summary") &&
    dashboardApiKeysRouteSource.includes("dashboard_api_key_limit_support") &&
    dashboardApiKeysRouteSource.includes("production_readiness_gate") &&
    dashboardApiKeysRouteSource.includes(
      "dashboard_api_key_production_readiness_gate",
    ) &&
    dashboardApiKeysRouteSource.includes("buildApiKeyAutomationExecutionPolicy") &&
    apiKeyAutomationExecutionPolicySource.includes(
      "dashboard_api_key_automation_execution_policy",
    ) &&
    apiKeyAutomationExecutionPolicySource.includes(
      "automated_execution_allowed",
    ) &&
    apiKeyAutomationExecutionPolicySource.includes(
      "requires_explicit_operator_authorization",
    ) &&
    apiKeyAutomationExecutionPolicySource.includes("create_api_key") &&
    apiKeyAutomationExecutionPolicySource.includes("provider_models_probe") &&
    apiKeyAutomationExecutionPolicySource.includes(
      "provider_chat_completion",
    ) &&
    apiKeyAutomationExecutionPolicySource.includes("record_smoke_evidence") &&
    dashboardApiKeysRouteSource.includes(
      "dashboard_api_key_production_preflight_item",
    ) &&
    dashboardApiKeysRouteSource.includes(
      "dashboard_api_key_production_preflight_summary",
    ) &&
    dashboardApiKeysRouteSource.includes("launch_blocker_codes") &&
    dashboardApiKeysRouteSource.includes("preflight_items") &&
    dashboardApiKeysRouteSource.includes("preflight_summary") &&
    dashboardApiKeysRouteSource.includes("production_launch_allowed_now") &&
    dashboardApiKeysRouteSource.includes("models_probe_pending") &&
    dashboardApiKeysRouteSource.includes("first_chat_pending") &&
    dashboardApiKeysRouteSource.includes("first_chat_debit_pending") &&
    dashboardApiKeysRouteSource.includes("first_chat_after_create") &&
    dashboardApiKeysRouteSource.includes("first_chat_debit_after_create") &&
    dashboardApiKeysRouteSource.includes(
      "dashboard_api_key_production_first_chat_evidence",
    ) &&
    dashboardApiKeysRouteSource.includes(
      "dashboard_api_key_production_first_chat_debit_evidence",
    ) &&
    dashboardApiKeysRouteSource.includes("first_chat_completion_satisfied") &&
    dashboardApiKeysRouteSource.includes("limit_controls_review") &&
    dashboardApiKeysRouteSource.includes(
      "record_api_key_limit_readiness_review",
    ) &&
    dashboardApiKeysRouteSource.includes("limit_risk_review_required") &&
    dashboardApiKeysRouteSource.includes("support_ticket_href") &&
    dashboardApiKeysRouteSource.includes("byok_excluded_from_limits") &&
    dashboardApiKeysRouteSource.includes("unlimited_active_keys") &&
    dashboardApiKeysRouteSource.includes("expected_success_object") &&
    dashboardApiKeysRouteSource.includes("create_success_contract_required") &&
    dashboardApiKeysRouteSource.includes(
      "models_probe_required_after_create",
    ) &&
    dashboardApiKeysRouteSource.includes("models_probe_operator_packet") &&
    dashboardApiKeysRouteSource.includes(
      "dashboard_api_key_models_probe_operator_packet",
    ) &&
    dashboardApiKeysRouteSource.includes("acceptance_checks") &&
    dashboardApiKeysRouteSource.includes("safe_created_key_fields") &&
    dashboardApiKeysRouteSource.includes('create_endpoint: "/api/keys"') &&
    dashboardApiKeysRouteSource.includes(
      'support_diagnostic_endpoint: "/api/billing/support-tickets"',
    ) &&
    dashboardApiKeysRouteSource.includes(
      'apiKeyOperationFailedResponse(error, "read")',
    ) &&
    dashboardApiKeysRouteSource.includes(
      'object: "api_key_operation_failure_diagnostic"',
    ) &&
    dashboardApiKeysRouteSource.includes("support_ticket_endpoint") &&
    dashboardApiKeysRouteSource.includes("retry_request") &&
    dashboardApiKeysRouteSource.includes("support_ticket_request") &&
    dashboardApiKeysRouteSource.includes("record_api_key_create_failure") &&
    dashboardApiKeysRouteSource.includes("buildApiKeyCreateSuccessResponse") &&
    dashboardApiKeysRouteSource.includes(
      "buildApiKeyCreateAuthenticatedSmokePlan",
    ) &&
    dashboardApiKeysRouteSource.includes("dashboard_api_key_create_success") &&
    dashboardApiKeysRouteSource.includes(
      "dashboard_api_key_create_authenticated_smoke_plan",
    ) &&
    dashboardApiKeysRouteSource.includes("authenticated_smoke") &&
    dashboardApiKeysRouteSource.includes("smoke_plan_object") &&
    dashboardApiKeysRouteSource.includes("forbidden_created_key_fields") &&
    dashboardApiKeysRouteSource.includes("forbidden_probe_receipt_fields") &&
    dashboardApiKeysRouteSource.includes("created_key") &&
    dashboardApiKeysRouteSource.includes("models_probe_required") &&
    dashboardApiKeysRouteSource.includes("models_probe_failure_request") &&
    dashboardApiKeysRouteSource.includes(
      "record_api_key_models_probe_failure",
    ) &&
    dashboardApiKeysRouteSource.includes("probe_receipt_required_object") &&
    dashboardApiKeysRouteSource.includes("dashboard_api_key_create_receipt") &&
    dashboardApiKeysRouteSource.includes(
      "dashboard_api_key_create_scope_receipt",
    ) &&
    dashboardApiKeysRouteSource.includes("empty_allowed_models_behavior") &&
    dashboardApiKeysRouteSource.includes(
      "[data-dashboard-api-key-create-scope-receipt]",
    ) &&
    dashboardApiKeysRouteSource.includes(
      "dashboard_api_key_scope_update_receipt",
    ) &&
    dashboardApiKeysRouteSource.includes(
      "[data-dashboard-api-key-scope-update-receipt]",
    ) &&
    dashboardApiKeysRouteSource.includes("test_updated_scope") &&
    dashboardApiKeysRouteSource.includes(
      "dashboard_api_key_post_create_checklist",
    ) &&
    dashboardApiKeysRouteSource.includes("required_before_leaving_page") &&
    dashboardApiKeysRouteSource.includes(
      "[data-dashboard-api-key-post-create-checklist]",
    ) &&
    dashboardApiKeysRouteSource.includes("first_chat_request") &&
    dashboardApiKeysRouteSource.includes(
      "dashboard_api_key_first_chat_request",
    ) &&
    dashboardApiKeysRouteSource.includes("first_chat_completion") &&
    dashboardApiKeysRouteSource.includes(
      "dashboard_api_key_first_chat_receipt",
    ) &&
    dashboardApiKeysRouteSource.includes(
      'chat_completions_endpoint: "/v1/chat/completions"',
    ) &&
    dashboardApiKeysRouteSource.includes("/v1/chat/completions") &&
    dashboardApiKeysRouteSource.includes("browser_probe") &&
    dashboardApiKeysRouteSource.includes(
      "dashboard_api_key_models_probe_receipt",
    ) &&
    dashboardApiKeysRouteSource.includes('models_endpoint: "/v1/models"') &&
    dashboardApiKeysRouteSource.includes('readiness_endpoint: "/api/keys"') &&
    openApiContractSource.includes("dashboard_api_key_create_scope_receipt") &&
    openApiContractSource.includes("empty_allowed_models_behavior") &&
    openApiContractSource.includes(
      "[data-dashboard-api-key-create-scope-receipt]",
    ) &&
    openApiContractSource.includes("dashboard_api_key_scope_update_receipt") &&
    openApiContractSource.includes(
      "[data-dashboard-api-key-scope-update-receipt]",
    ) &&
    openApiContractSource.includes("test_updated_scope") &&
    openApiContractSource.includes("dashboard_api_key_post_create_checklist") &&
    openApiContractSource.includes("required_before_leaving_page") &&
    openApiContractSource.includes(
      "[data-dashboard-api-key-post-create-checklist]",
    ),
  "Dashboard /api/keys should expose a session-authenticated readiness read and authenticated smoke plan for create-key troubleshooting.",
);
expect(
  dashboardSource.includes(
    "data-dashboard-api-key-automation-execution-policy",
  ) &&
    dashboardSource.includes("automation_execution_policy") &&
    dashboardSource.includes("buildApiKeyAutomationExecutionPolicy") &&
    apiKeyAutomationExecutionPolicySource.includes(
      "automated_execution_allowed",
    ) &&
    apiKeyAutomationExecutionPolicySource.includes(
      "requires_explicit_operator_authorization",
    ) &&
    [
      "dashboard.apiKeyAutomationExecutionPolicyTitle",
      "dashboard.apiKeyAutomationExecutionPolicyBlocked",
      "dashboard.apiKeyAutomationExecutionPolicyAuthorizationRequired",
      "dashboard.apiKeyAutomationExecutionPolicyRestrictedActions",
    ].every(
      (key) => dashboardSource.includes(key) && i18nSource.includes(`"${key}"`),
    ),
  "Dashboard API key readiness should render the blocked automation execution policy with explicit human-authorization guidance and localized copy.",
);
expect(
  billingSupportTicketsRouteSource.includes(
    "record_api_key_models_probe_failure",
  ) &&
    billingSupportTicketsRouteSource.includes(
      "record_api_key_authenticated_smoke_result",
    ) &&
    billingSupportTicketsRouteSource.includes(
      "record_api_key_limit_readiness_review",
    ) &&
    billingSupportTicketsRouteSource.includes(
      "dashboard_api_key_models_probe_receipt",
    ) &&
    billingSupportTicketsRouteSource.includes(
      "dashboard_api_key_create_authenticated_smoke_result",
    ) &&
    billingSupportTicketsRouteSource.includes(
      "billing_support_api_key_models_probe_failure_receipt",
    ) &&
    billingSupportTicketsRouteSource.includes(
      "billing_support_api_key_authenticated_smoke_receipt",
    ) &&
    billingSupportTicketsRouteSource.includes(
      "billing_support_api_key_authenticated_smoke_first_chat_evidence",
    ) &&
    billingSupportTicketsRouteSource.includes(
      "billing_support_api_key_limit_readiness_review_receipt",
    ) &&
    billingSupportTicketsRouteSource.includes("api_key_models_probe_failure") &&
    billingSupportTicketsRouteSource.includes("api_key_authenticated_smoke") &&
    billingSupportTicketsRouteSource.includes("first_chat_evidence") &&
    billingSupportTicketsRouteSource.includes("first_chat_debit_evidence") &&
    billingSupportTicketsRouteSource.includes("first_chat_completion") &&
    billingSupportTicketsRouteSource.includes("first_chat_evidence_missing") &&
    billingSupportTicketsRouteSource.includes(
      "first_chat_debit_evidence_missing",
    ) &&
    billingSupportTicketsRouteSource.includes(
      "requires_successful_first_chat_completion",
    ) &&
    billingSupportTicketsRouteSource.includes(
      "requires_first_chat_debit_evidence",
    ) &&
    billingSupportTicketsRouteSource.includes(
      "api_key_limit_readiness_review",
    ) &&
    billingSupportTicketsRouteSource.includes(
      "billing_support_api_key_models_probe_closeout_recommendation",
    ) &&
    billingSupportTicketsRouteSource.includes(
      "billing_support_api_key_authenticated_smoke_closeout_recommendation",
    ) &&
    billingSupportTicketsRouteSource.includes(
      "buildApiKeyModelsProbeFailureSupportReceipt",
    ) &&
    billingSupportTicketsRouteSource.includes(
      "buildApiKeyAuthenticatedSmokeResultSupportReceipt",
    ) &&
    billingSupportTicketsRouteSource.includes(
      "buildApiKeyLimitReadinessReviewSupportReceipt",
    ) &&
    billingSupportTicketsRouteSource.includes(
      "support-action-log-limit-readiness-review",
    ) &&
    billingSupportTicketsRouteSource.includes(
      "application/vnd.ai-gateway.support-action-log-limit-readiness-review+json",
    ) &&
    supportActionLogSource.includes(
      "billing_support_action_log_limit_readiness_review_pack",
    ) &&
    supportActionLogSource.includes(
      "buildSupportActionLogLimitReadinessReviewPack",
    ) &&
    supportActionLogSource.includes(
      "serializeSupportActionLogLimitReadinessReviewMarkdown",
    ) &&
    supportActionLogSource.includes(
      "serializeSupportActionLogLimitReadinessReviewCsv",
    ) &&
    supportActionLogSource.includes("review_budget_rpm_byok_controls") &&
    supportActionLogSource.includes(
      "billing_support_action_log_limit_readiness_closeout_verification",
    ) &&
    supportActionLogSource.includes("ready_for_external_close") &&
    supportActionLogSource.includes("open_remediation_review") &&
    billingSupportTicketsRouteSource.includes(
      "sanitizeApiKeyModelsProbeReceipt",
    ) &&
    billingSupportTicketsRouteSource.includes(
      "sanitizeApiKeyAuthenticatedSmokeResult",
    ) &&
    billingSupportTicketsRouteSource.includes(
      "billing_support_api_key_models_probe_plaintext_key_policy",
    ) &&
    billingSupportTicketsRouteSource.includes(
      "billing_support_api_key_authenticated_smoke_plaintext_key_policy",
    ) &&
    billingSupportTicketsRouteSource.includes(
      "billing_support_api_key_models_probe_receipt_sanitization",
    ) &&
    billingSupportTicketsRouteSource.includes(
      "billing_support_api_key_authenticated_smoke_result_sanitization",
    ) &&
    billingSupportTicketsRouteSource.includes("plaintext_key_allowed") &&
    billingSupportTicketsRouteSource.includes("redacted_fields") &&
    billingSupportTicketsRouteSource.includes("redacted_field_paths") &&
    billingSupportTicketsRouteSource.includes("retained_fields") &&
    billingSupportTicketsRouteSource.includes("probe_closeout_action") &&
    billingSupportTicketsRouteSource.includes("smoke_closeout_action") &&
    billingSupportTicketsRouteSource.includes("attach_audit_verification") &&
    billingSupportTicketsRouteSource.includes(
      'auditVerificationHref: probeOk ? "/v1/models" : null',
    ) &&
    i18nSource.includes('"dashboard.createKeyReceiptProbeSupportSubmit"') &&
    i18nSource.includes('"dashboard.createKeyReceiptProbeSupportSubmitted"') &&
    i18nSource.includes('"dashboard.createKeyReceiptSmokeSupportSubmit"') &&
    i18nSource.includes('"dashboard.createKeyReceiptSmokeSupportSubmitted"') &&
    i18nSource.includes('"dashboard.createKeyReceiptSmokePlan"'),
  "Dashboard /v1/models probe receipts should be submit-ready for support without exposing the plaintext key, and failed probes should require audit evidence before closeout.",
);
expect(
  supportPageSource.includes("support_action=api_key_models_probe_failure") &&
    supportPageSource.includes(
      "support.billingOpsApiKeyModelsProbeFailureLog",
    ) &&
    supportPageSource.includes(
      "support.billingOpsApiKeyModelsProbeFailureMarkdown",
    ) &&
    supportPageSource.includes(
      "support.billingOpsApiKeyModelsProbeFailureCsv",
    ) &&
    supportPageSource.includes("format=support-action-log") &&
    supportPageSource.includes("format=support-action-log-markdown") &&
    supportPageSource.includes("format=support-action-log-csv") &&
    i18nSource.includes('"support.billingOpsApiKeyModelsProbeFailureLog"') &&
    i18nSource.includes(
      '"support.billingOpsApiKeyModelsProbeFailureMarkdown"',
    ) &&
    i18nSource.includes('"support.billingOpsApiKeyModelsProbeFailureCsv"'),
  "Support billing operations should expose JSON, Markdown, and CSV queues for API key /v1/models probe failure receipts.",
);
expect(
  supportPageSource.includes("SupportApiKeyAuthenticatedSmokeCloseoutBoard") &&
    supportPageSource.includes(
      "support-api-key-authenticated-smoke-closeout-controls",
    ) &&
    supportPageSource.includes("buildApiKeyAuthenticatedSmokeCloseoutHref") &&
    supportPageSource.includes("readApiKeyAuthenticatedSmokeCloseoutRows") &&
    supportPageSource.includes(
      'support_action: "api_key_authenticated_smoke"',
    ) &&
    supportPageSource.includes(
      "data-api-key-authenticated-smoke-closeout-load",
    ) &&
    supportPageSource.includes(
      "data-api-key-authenticated-smoke-closeout-submit",
    ) &&
    supportPageSource.includes("smoke_result_sanitization") &&
    supportPageSource.includes("redacted_field_paths") &&
    supportPageSource.includes("redactionStatus") &&
    supportPageSource.includes(
      'params.set("redaction_status", input.redactionStatus)',
    ) &&
    supportPageSource.includes(
      'params.set("production_launch_status", input.productionLaunchStatus)',
    ) &&
    supportPageSource.includes(
      "support.apiKeyAuthenticatedSmokeCloseoutRedactedQueue",
    ) &&
    supportPageSource.includes(
      "support.apiKeyAuthenticatedSmokeCloseoutCleanQueue",
    ) &&
    supportPageSource.includes(
      "support.apiKeyAuthenticatedSmokeCloseoutLaunchReadyQueue",
    ) &&
    supportPageSource.includes(
      "support.apiKeyAuthenticatedSmokeCloseoutLaunchBlockedQueue",
    ) &&
    supportPageSource.includes(
      "support.apiKeyAuthenticatedSmokeCloseoutTitle",
    ) &&
    supportPageSource.includes(
      "support.apiKeyAuthenticatedSmokeCloseoutReadyQueue",
    ) &&
    supportPageSource.includes(
      "data-api-key-authenticated-smoke-redaction-review-console",
    ) &&
    supportPageSource.includes(
      "data-api-key-authenticated-smoke-redaction-review-load",
    ) &&
    supportPageSource.includes(
      "data-api-key-authenticated-smoke-redaction-review-submit",
    ) &&
    supportPageSource.includes(
      "data-api-key-authenticated-smoke-redaction-review-copy",
    ) &&
    supportPageSource.includes(
      "readApiKeyAuthenticatedSmokeRedactionReviewPack",
    ) &&
    supportPageSource.includes("submitRedactionReviewBatch") &&
    supportPageSource.includes("loadRedactionBatchReconciliation") &&
    supportPageSource.includes("closeoutBatchRequest") &&
    supportPageSource.includes("buildCloseoutBatchHandoff") &&
    supportPageSource.includes(
      "buildApiKeyAuthenticatedSmokePostBatchHandoff",
    ) &&
    supportPageSource.includes(
      "mergeApiKeyAuthenticatedSmokeRedactionReviewPacks",
    ) &&
    supportPageSource.includes(
      "evaluateApiKeyAuthenticatedSmokePostBatchClientGate",
    ) &&
    supportPageSource.includes(
      "data-api-key-authenticated-smoke-redaction-review-reconciliation-load",
    ) &&
    supportPageSource.includes(
      "data-api-key-authenticated-smoke-redaction-review-reconciliation",
    ) &&
    supportPageSource.includes(
      "data-api-key-authenticated-smoke-redaction-review-reconciliation-gate",
    ) &&
    supportPageSource.includes(
      "data-api-key-authenticated-smoke-redaction-review-client-post-batch-gate",
    ) &&
    supportPageSource.includes(
      "data-api-key-authenticated-smoke-redaction-review-client-post-batch-failures",
    ) &&
    supportPageSource.includes(
      "data-api-key-authenticated-smoke-redaction-review-post-batch-expectation",
    ) &&
    supportPageSource.includes(
      "data-api-key-authenticated-smoke-redaction-review-post-batch-handoff",
    ) &&
    supportPageSource.includes(
      "data-api-key-authenticated-smoke-redaction-review-service-post-batch-handoff",
    ) &&
    supportPageSource.includes(
      "data-api-key-authenticated-smoke-redaction-review-service-post-batch-handoff-copy",
    ) &&
    supportPageSource.includes(
      "data-api-key-authenticated-smoke-redaction-review-closeout-batch-export",
    ) &&
    supportPageSource.includes(
      "support-action-log-redaction-review-closeout-batch",
    ) &&
    supportPageSource.includes("postBatchReconciliationExpectation") &&
    supportPageSource.includes("postBatchHandoff") &&
    supportPageSource.includes("post_batch_handoff") &&
    supportPageSource.includes("handoff_text") &&
    supportPageSource.includes("verificationRequest") &&
    supportPageSource.includes("verificationGate") &&
    supportPageSource.includes("verification_request") &&
    supportPageSource.includes("verification_gate") &&
    supportPageSource.includes("verification_expected_summary") &&
    supportPageSource.includes(
      "data-api-key-authenticated-smoke-redaction-review-service-post-batch-verification-gate",
    ) &&
    supportPageSource.includes("verification_pass_condition") &&
    supportPageSource.includes("verification_gate_passed") &&
    supportPageSource.includes("verification_passed_status") &&
    supportPageSource.includes("verification_failed_status") &&
    supportPageSource.includes("client_verification_status") &&
    supportPageSource.includes("client_verification_failed_conditions") &&
    supportPageSource.includes("expected_close_ready_count") &&
    supportPageSource.includes("actual_close_ready") &&
    supportActionLogSource.includes(
      "billing_support_closeout_reconciliation_post_batch_verification_gate_evaluation",
    ) &&
    supportActionLogSource.includes("verification_gate_evaluation") &&
    supportActionLogSource.includes("expected_close_ready_missing") &&
    supportPageSource.includes(
      "support.apiKeyAuthenticatedSmokeRedactionReviewTitle",
    ) &&
    supportPageSource.includes(
      "support.apiKeyAuthenticatedSmokeRedactionReviewPostBatchExpectation",
    ) &&
    supportPageSource.includes(
      "support.apiKeyAuthenticatedSmokeRedactionReviewReconciliationLoad",
    ) &&
    i18nSource.includes('"support.apiKeyAuthenticatedSmokeCloseoutTitle"') &&
    i18nSource.includes('"support.apiKeyAuthenticatedSmokeCloseoutSubmit"') &&
    i18nSource.includes(
      '"support.apiKeyAuthenticatedSmokeCloseoutRedactedQueue"',
    ) &&
    i18nSource.includes(
      '"support.apiKeyAuthenticatedSmokeCloseoutCleanQueue"',
    ) &&
    i18nSource.includes(
      '"support.apiKeyAuthenticatedSmokeRedactionReviewTitle"',
    ) &&
    i18nSource.includes(
      '"support.apiKeyAuthenticatedSmokeRedactionReviewSubmit"',
    ) &&
    i18nSource.includes(
      '"support.apiKeyAuthenticatedSmokeRedactionReviewPostBatchVerify"',
    ) &&
    i18nSource.includes(
      '"support.apiKeyAuthenticatedSmokeRedactionReviewPostBatchHandoff"',
    ) &&
    i18nSource.includes(
      '"support.apiKeyAuthenticatedSmokeRedactionReviewPostBatchVerificationGate"',
    ) &&
    i18nSource.includes(
      '"support.apiKeyAuthenticatedSmokeRedactionReviewPostBatchClientGate"',
    ) &&
    supportPageSource.includes(
      "support.apiKeyAuthenticatedSmokeRedactionReviewLaunchReady",
    ) &&
    supportPageSource.includes(
      "support.apiKeyAuthenticatedSmokeRedactionReviewLaunchBlocked",
    ) &&
    i18nSource.includes(
      '"support.apiKeyAuthenticatedSmokeRedactionReviewLaunchReady"',
    ) &&
    i18nSource.includes(
      '"support.apiKeyAuthenticatedSmokeRedactionReviewLaunchBlocked"',
    ) &&
    i18nSource.includes(
      '"support.apiKeyAuthenticatedSmokeRedactionReviewLaunchReadyQueue"',
    ) &&
    i18nSource.includes(
      '"support.apiKeyAuthenticatedSmokeRedactionReviewLaunchBlockedQueue"',
    ) &&
    supportPageSource.includes(
      "data-api-key-authenticated-smoke-production-launch-review-export",
    ) &&
    supportPageSource.includes(
      "data-api-key-authenticated-smoke-production-launch-review-console",
    ) &&
    supportPageSource.includes(
      "data-api-key-authenticated-smoke-production-launch-review-load",
    ) &&
    supportPageSource.includes(
      "data-api-key-authenticated-smoke-production-launch-review-pack",
    ) &&
    supportPageSource.includes(
      "data-api-key-authenticated-smoke-production-launch-review-copy",
    ) &&
    supportPageSource.includes(
      "data-api-key-authenticated-smoke-production-launch-review-items",
    ) &&
    supportPageSource.includes(
      "data-api-key-authenticated-smoke-production-launch-review-submit",
    ) &&
    supportPageSource.includes(
      "data-api-key-authenticated-smoke-production-launch-review-result",
    ) &&
    supportPageSource.includes(
      "data-api-key-authenticated-smoke-production-launch-review-reconciliation-load",
    ) &&
    supportPageSource.includes(
      "data-api-key-authenticated-smoke-production-launch-review-reconciliation",
    ) &&
    supportPageSource.includes("closeout_request_body") &&
    supportPageSource.includes("closeout_reconciliation_href") &&
    supportPageSource.includes("submitProductionLaunchCloseout") &&
    supportPageSource.includes("loadProductionLaunchCloseoutReconciliation") &&
    supportPageSource.includes(
      "readApiKeyAuthenticatedSmokeProductionLaunchReviewPack",
    ) &&
    supportPageSource.includes(
      "buildApiKeyAuthenticatedSmokeProductionLaunchHandoff",
    ) &&
    supportPageSource.includes("support-action-log-production-launch-review") &&
    supportPageSource.includes(
      "support.apiKeyAuthenticatedSmokeProductionLaunchReviewJson",
    ) &&
    supportPageSource.includes(
      "support.apiKeyAuthenticatedSmokeProductionLaunchReviewMarkdown",
    ) &&
    supportPageSource.includes(
      "support.apiKeyAuthenticatedSmokeProductionLaunchReviewCsv",
    ) &&
    i18nSource.includes(
      '"support.apiKeyAuthenticatedSmokeProductionLaunchReviewJson"',
    ) &&
    i18nSource.includes(
      '"support.apiKeyAuthenticatedSmokeProductionLaunchReviewMarkdown"',
    ) &&
    i18nSource.includes(
      '"support.apiKeyAuthenticatedSmokeProductionLaunchReviewCsv"',
    ) &&
    i18nSource.includes(
      '"support.apiKeyAuthenticatedSmokeProductionLaunchReviewTitle"',
    ) &&
    i18nSource.includes(
      '"support.apiKeyAuthenticatedSmokeProductionLaunchReviewLoad"',
    ) &&
    i18nSource.includes(
      '"support.apiKeyAuthenticatedSmokeProductionLaunchReviewReadyQueue"',
    ) &&
    i18nSource.includes(
      '"support.apiKeyAuthenticatedSmokeProductionLaunchReviewBlockedQueue"',
    ) &&
    i18nSource.includes(
      '"support.apiKeyAuthenticatedSmokeProductionLaunchReviewSubmit"',
    ) &&
    i18nSource.includes(
      '"support.apiKeyAuthenticatedSmokeProductionLaunchReviewReceipt"',
    ) &&
    i18nSource.includes(
      '"support.apiKeyAuthenticatedSmokeProductionLaunchReviewReconciliationLoad"',
    ) &&
    i18nSource.includes(
      '"support.apiKeyAuthenticatedSmokeProductionLaunchReviewReconciliationStatus"',
    ) &&
    i18nSource.includes(
      '"support.apiKeyAuthenticatedSmokeRedactionReviewBatchJson"',
    ) &&
    i18nSource.includes(
      '"support.apiKeyAuthenticatedSmokeRedactionReviewBatchMarkdown"',
    ) &&
    i18nSource.includes(
      '"support.apiKeyAuthenticatedSmokeRedactionReviewBatchCsv"',
    ) &&
    i18nSource.includes(
      '"support.apiKeyAuthenticatedSmokeRedactionReviewReconciliationLoad"',
    ),
  "Support page should expose a loadable authenticated API key smoke closeout board with action-log filters, redaction evidence, guarded closeout submit controls, redaction review batch closeout controls, production launch review controls, batch reconciliation follow-up, and copyable post-batch handoff evidence.",
);
expect(
  billingSupportTicketsRouteSource.includes(
    'const redactionStatus = search.get("redaction_status") ?? "all"',
  ) &&
    billingSupportTicketsRouteSource.includes(
      'const productionLaunchStatus =\n          search.get("production_launch_status") ?? "all"',
    ) &&
    billingSupportTicketsRouteSource.includes(
      "isSupportActionLogRedactionStatus",
    ) &&
    billingSupportTicketsRouteSource.includes(
      "isSupportActionLogProductionLaunchStatus",
    ) &&
    billingSupportTicketsRouteSource.includes(
      "invalid_billing_support_tickets_redaction_status",
    ) &&
    billingSupportTicketsRouteSource.includes(
      "invalid_billing_support_tickets_production_launch_status",
    ) &&
    supportActionLogSource.includes("redaction_summary") &&
    supportActionLogSource.includes(
      "billing_support_action_log_redaction_summary",
    ) &&
    supportActionLogSource.includes("readSupportActionLogRedactionSummary") &&
    supportActionLogSource.includes("redacted_secret_entries") &&
    supportActionLogSource.includes("clean_secret_entries") &&
    supportActionLogSource.includes("redacted_field_count") &&
    supportActionLogSource.includes("redacted_field_paths") &&
    supportActionLogSource.includes("redaction_status") &&
    supportActionLogSource.includes("production_launch_status") &&
    supportActionLogSource.includes(
      "billing_support_action_log_redaction_review_pack",
    ) &&
    supportActionLogSource.includes(
      "billing_support_action_log_redaction_review_closeout_batch_request",
    ) &&
    supportActionLogSource.includes(
      "billing_support_action_log_redaction_review_post_batch_reconciliation_expectation",
    ) &&
    supportActionLogSource.includes(
      "billing_support_action_log_production_launch_review_pack",
    ) &&
    supportActionLogSource.includes(
      "buildSupportActionLogProductionLaunchReviewPack",
    ) &&
    supportActionLogSource.includes(
      "serializeSupportActionLogProductionLaunchReviewMarkdown",
    ) &&
    supportActionLogSource.includes(
      "serializeSupportActionLogProductionLaunchReviewCsv",
    ) &&
    supportActionLogSource.includes(
      "billing_support_action_log_production_launch_operator_followup",
    ) &&
    supportActionLogSource.includes("attach_launch_evidence") &&
    supportActionLogSource.includes("rerun_authenticated_smoke") &&
    supportActionLogSource.includes("closeout_batch_request") &&
    supportActionLogSource.includes("post_batch_reconciliation_expectation") &&
    supportActionLogSource.includes("post_batch_handoff") &&
    supportActionLogSource.includes(
      "billing_support_action_log_redaction_review_post_batch_handoff",
    ) &&
    supportActionLogSource.includes(
      "buildSupportActionLogRedactionReviewPostBatchHandoff",
    ) &&
    supportActionLogSource.includes("handoff_text") &&
    supportActionLogSource.includes("verification_request") &&
    supportActionLogSource.includes("verification_gate") &&
    supportActionLogSource.includes(
      "billing_support_action_log_redaction_review_post_batch_verification_gate",
    ) &&
    supportActionLogSource.includes("summary_matches_expected_zero_blockers") &&
    supportActionLogSource.includes("accepted_for_ticket_closeout") &&
    supportActionLogSource.includes("requires_replay_or_evidence_repair") &&
    supportActionLogSource.includes("verification_expected_summary") &&
    supportActionLogSource.includes("post_batch_verification_method") &&
    supportActionLogSource.includes(
      "post_batch_verification_expected_summary",
    ) &&
    supportActionLogSource.includes(
      "post_batch_verification_expected_blocked_needs_replay",
    ) &&
    supportActionLogSource.includes(
      "billing_support_action_log_redaction_review_closeout_batch_export",
    ) &&
    supportActionLogSource.includes(
      "buildSupportActionLogRedactionReviewCloseoutBatchExport",
    ) &&
    supportActionLogSource.includes("expected_close_ready_count") &&
    supportActionLogSource.includes("verification_href") &&
    supportActionLogSource.includes("required_summary_fields") &&
    supportActionLogSource.includes("apply_closeout_batch") &&
    supportActionLogSource.includes("required_followup_export_hrefs") &&
    supportActionLogSource.includes("operator_decision") &&
    billingSupportTicketsRouteSource.includes(
      "support-action-log-redaction-review",
    ) &&
    billingSupportTicketsRouteSource.includes(
      "support-action-log-production-launch-review",
    ) &&
    billingSupportTicketsRouteSource.includes(
      "support-action-log-redaction-review-closeout-batch",
    ),
  "Support action-log should expose a redaction_status filter, redaction summary, Markdown/CSV redaction evidence, and an operator redaction review pack with executable closeout batch requests plus post-batch handoff evidence for API key smoke/probe receipt queues.",
);
expect(
  supportPageSource.includes(
    'data-contract-marker="support-operator-execution-receipt-evidence-board"',
  ) &&
    supportPageSource.includes(
      'data-contract-marker="support-operator-execution-receipt-row-loader"',
    ) &&
    supportPageSource.includes("supportOperatorExecutionReceiptEvidence") &&
    supportPageSource.includes("SupportOperatorExecutionReceiptRowsBoard") &&
    supportPageSource.includes("readOperatorExecutionReceiptRows") &&
    supportPageSource.includes("buildOperatorExecutionReceiptRowsHref") &&
    supportPageSource.includes("buildOperatorExecutionReceiptRowHandoff") &&
    supportPageSource.includes("buildOperatorExecutionStatusOverrideDraft") &&
    supportPageSource.includes("data-operator-execution-receipt-evidence") &&
    supportPageSource.includes(
      "data-operator-execution-receipt-status-filter",
    ) &&
    supportPageSource.includes("data-operator-execution-receipt-load") &&
    supportPageSource.includes("data-operator-execution-receipt-row-select") &&
    supportPageSource.includes(
      "data-operator-execution-receipt-selected-row",
    ) &&
    supportPageSource.includes("data-operator-execution-receipt-copy") &&
    supportPageSource.includes(
      "data-operator-execution-status-override-draft",
    ) &&
    supportPageSource.includes(
      "data-operator-execution-status-override-command",
    ) &&
    supportPageSource.includes(
      "data-operator-execution-status-override-artifact",
    ) &&
    supportPageSource.includes(
      "scripts/update-automation-execution-status-overrides.ts",
    ) &&
    supportPageSource.includes(
      "automation_operator_execution_status_override_item",
    ) &&
    supportPageSource.includes("source_evidence_href") &&
    supportPageSource.includes("override_evidence_href") &&
    supportPageSource.includes("effective_evidence_href") &&
    supportPageSource.includes("format=operator-execution-receipt") &&
    supportPageSource.includes("format=operator-execution-receipt-markdown") &&
    supportPageSource.includes("format=operator-execution-receipt-csv") &&
    supportPageSource.includes(
      "support-action-log-redaction-review-closeout-batch",
    ) &&
    i18nSource.includes('"support.operatorExecutionReceiptEvidenceTitle"') &&
    i18nSource.includes('"support.operatorExecutionReceiptEvidenceSource"') &&
    i18nSource.includes('"support.operatorExecutionReceiptEvidenceOverride"') &&
    i18nSource.includes(
      '"support.operatorExecutionReceiptEvidenceEffective"',
    ) &&
    i18nSource.includes('"support.operatorExecutionReceiptRowsTitle"') &&
    i18nSource.includes('"support.operatorExecutionReceiptRowsLoad"') &&
    i18nSource.includes('"support.operatorExecutionReceiptRowsCopy"') &&
    i18nSource.includes(
      '"support.operatorExecutionReceiptRowsEffectiveEvidence"',
    ) &&
    i18nSource.includes(
      '"support.operatorExecutionStatusOverrideDraftTitle"',
    ) &&
    i18nSource.includes(
      '"support.operatorExecutionStatusOverrideDraftCommand"',
    ) &&
    i18nSource.includes(
      '"support.operatorExecutionStatusOverrideDraftArtifact"',
    ),
  "Support page should expose an operator execution receipt evidence board, row loader, and status override draft command with source, override, and effective evidence links for closeout batch operations.",
);
expect(
  dashboardApiKeysRouteSource.includes(
    "const workspaceId = await readCreateWorkspaceId(",
  ) &&
    dashboardApiKeysRouteSource.includes(
      "const workspace = await ensureDefaultWorkspaceForUser(session.user.id)",
    ) &&
    dashboardApiKeysRouteSource.includes(
      "buildCreateApiKeyInput(body, workspaceId.value)",
    ),
  "Dashboard /api/keys POST should auto-provision the default workspace when create-key requests omit workspace_id.",
);
expect(
  billingSupportTicketsRouteSource.includes(
    "buildApiKeyCreateFailureServerDiagnosticSummary",
  ) &&
    billingSupportTicketsRouteSource.includes(
      "server_diagnostic_summary: serverDiagnosticSummary",
    ) &&
    billingSupportTicketsRouteSource.includes(
      "buildApiKeyCreateFailureRetryGuidance",
    ) &&
    billingSupportTicketsRouteSource.includes(
      "retry_guidance: retryGuidance",
    ) &&
    billingSupportTicketsRouteSource.includes(
      "billing_support_api_key_create_failure_retry_guidance",
    ) &&
    billingSupportTicketsRouteSource.includes("recommended_action") &&
    billingSupportTicketsRouteSource.includes("retry_create_key") &&
    billingSupportTicketsRouteSource.includes("diagnostic.server_diagnostic") &&
    billingSupportTicketsRouteSource.includes(
      "billing_support_api_key_create_failure_server_diagnostic_summary",
    ) &&
    billingSupportTicketsRouteSource.includes(
      "Open GET /api/keys to verify session",
    ) &&
    billingSupportTicketsRouteSource.includes(
      'support_ticket_endpoint: "/api/billing/support-tickets"',
    ),
  "API key creation failure support receipts should expose a first-class server diagnostic summary for operator triage.",
);
expect(
  billingSupportTicketsRouteSource.includes(
    'const retryAction = search.get("retry_action") ?? "all"',
  ) &&
    billingSupportTicketsRouteSource.includes(
      'const retryAllowed = search.get("retry_allowed") ?? "all"',
    ) &&
    supportActionLogSource.includes(
      "billing_support_action_log_retry_guidance_summary",
    ) &&
    supportActionLogSource.includes(
      "readSupportActionLogRetryGuidanceSummary",
    ) &&
    supportActionLogSource.includes("retry_guidance_entries") &&
    supportActionLogSource.includes("retry_allowed_entries") &&
    supportActionLogSource.includes("retry_refresh_session_entries") &&
    supportActionLogSource.includes("retry_create_key_entries") &&
    supportActionLogSource.includes("retry_check_readiness_entries") &&
    supportActionLogSource.includes(
      "entry.retry_guidance?.recommended_action === input.retryAction",
    ) &&
    supportActionLogSource.includes(
      "entry.retry_guidance?.retry_allowed === true",
    ) &&
    billingSupportTicketsRouteSource.includes("record_api_key_retry_outcome") &&
    billingSupportTicketsRouteSource.includes(
      'actionLogId: search.get("action_log_id") ?? "all"',
    ) &&
    billingSupportTicketsRouteSource.includes(
      "billing_support_api_key_retry_outcome_receipt",
    ) &&
    supportActionLogSource.includes(
      "eq(supportActionLog.id, input.actionLogId)",
    ) &&
    billingSupportTicketsRouteSource.includes(
      "support_closeout_recommendation",
    ) &&
    billingSupportTicketsRouteSource.includes("retry_closeout_action") &&
    billingSupportTicketsRouteSource.includes("isApiKeyRetryOutcome") &&
    supportPageSource.includes(
      'data-contract-marker="support-api-key-retry-outcome-controls"',
    ) &&
    supportPageSource.includes(
      'data-api-key-retry-outcome-submit="record_api_key_retry_outcome"',
    ) &&
    supportPageSource.includes('action: "record_api_key_retry_outcome"') &&
    supportPageSource.includes("source_action_log_id: actionLogId.trim()") &&
    supportPageSource.includes("buildApiKeyRetryOutcomeActionLogHref") &&
    supportPageSource.includes("readApiKeyRetryOutcomeSubmitResult") &&
    supportPageSource.includes("readApiKeyRetryOutcomeCloseoutAction") &&
    supportPageSource.includes(
      'data-api-key-retry-outcome-closeout-submit="apply_closeout_action"',
    ) &&
    supportPageSource.includes("support.apiKeyRetryOutcomeTitle") &&
    supportActionLogSource.includes("retry_recommended_action") &&
    supportActionLogSource.includes("retry_operator_steps") &&
    i18nSource.includes('"support.billingOpsApiKeyCreateFailureRetryable"') &&
    i18nSource.includes(
      '"support.billingOpsApiKeyCreateFailureRefreshSession"',
    ) &&
    i18nSource.includes('"support.billingOpsApiKeyRetryOutcomeReceipt"') &&
    i18nSource.includes('"support.apiKeyRetryOutcomeTitle"') &&
    i18nSource.includes('"support.apiKeyRetryOutcomeSubmit"'),
  "Support action-log exports should expose API key create failure retry guidance and retry outcome receipts as filterable JSON, Markdown, CSV, and support-page operator submit controls.",
);
expect(
  supportPageSource.includes(
    'data-contract-marker="support-api-key-models-probe-closeout-controls"',
  ) &&
    supportPageSource.includes(
      'data-api-key-models-probe-closeout-load="support-action-log"',
    ) &&
    supportPageSource.includes(
      'data-api-key-models-probe-closeout-submit="apply_closeout_action"',
    ) &&
    supportPageSource.includes("buildApiKeyModelsProbeCloseoutHref") &&
    supportPageSource.includes("readApiKeyModelsProbeCloseoutRows") &&
    supportPageSource.includes("api_key_models_probe_failure") &&
    supportPageSource.includes("support.apiKeyModelsProbeCloseoutTitle") &&
    supportPageSource.includes("support.apiKeyModelsProbeCloseoutSubmit") &&
    i18nSource.includes('"support.apiKeyModelsProbeCloseoutTitle"') &&
    i18nSource.includes('"support.apiKeyModelsProbeCloseoutSubmit"'),
  "Support page should expose a guarded closeout console for API key /v1/models probe failure receipts.",
);
expect(
  supportPageSource.includes(
    'data-contract-marker="support-api-key-limit-readiness-dispatch-controls"',
  ) &&
    supportPageSource.includes(
      'data-api-key-limit-readiness-dispatch-load="support-action-log-limit-readiness-review"',
    ) &&
    supportPageSource.includes(
      'data-api-key-limit-readiness-dispatch-submit="dispatch_limit_readiness_remediation"',
    ) &&
    supportPageSource.includes("SupportApiKeyLimitReadinessDispatchBoard") &&
    supportPageSource.includes("buildApiKeyLimitReadinessReviewHref") &&
    supportPageSource.includes("readApiKeyLimitReadinessDispatchPack") &&
    supportPageSource.includes("readApiKeyLimitReadinessDispatchReceipt") &&
    supportPageSource.includes("support-action-log-limit-readiness-review") &&
    supportPageSource.includes("api_key_limit_readiness_review") &&
    supportPageSource.includes(
      "api_key_limit_readiness_remediation_dispatch",
    ) &&
    supportPageSource.includes(
      'data-api-key-limit-readiness-dispatch-execution-gate="true"',
    ) &&
    supportPageSource.includes("dispatch_execution_gate") &&
    supportPageSource.includes(
      "support.apiKeyLimitReadinessDispatchGateCloseNow",
    ) &&
    supportPageSource.includes("supportActionLog.closeout_href") &&
    billingSupportTicketsRouteSource.includes("dispatchExecutionGate") &&
    billingSupportTicketsRouteSource.includes(
      "billing_support_limit_readiness_dispatch_execution_gate",
    ) &&
    billingSupportTicketsRouteSource.includes("ticket_close_allowed_now") &&
    i18nSource.includes('"support.apiKeyLimitReadinessDispatchTitle"') &&
    i18nSource.includes('"support.apiKeyLimitReadinessDispatchSubmit"'),
  "Support page should expose a guarded API-key limit readiness dispatch console that loads review packs and persists dispatch_limit_readiness_remediation receipts.",
);
expect(
  billingSupportTicketsRouteSource.includes(
    "buildSupportTicketFinalAuditPack",
  ) &&
    billingSupportTicketsRouteSource.includes(
      'format === "support-ticket-final-audit-pack"',
    ) &&
    billingSupportTicketsRouteSource.includes(
      'format === "support-ticket-final-audit-pack-markdown"',
    ) &&
    billingSupportTicketsRouteSource.includes(
      'format === "support-ticket-final-audit-pack-csv"',
    ) &&
    billingSupportTicketsRouteSource.includes("coverage_status") &&
    billingSupportTicketsRouteSource.includes("operator_decision") &&
    billingSupportTicketsRouteSource.includes("ticket_closure_gate") &&
    billingSupportTicketsRouteSource.includes(
      "buildSupportTicketFinalAuditTicketClosureGate",
    ) &&
    billingSupportTicketsRouteSource.includes(
      "apply_support_ticket_final_audit_gate",
    ) &&
    billingSupportTicketsRouteSource.includes(
      "ticket_closure_gate_apply_request",
    ) &&
    billingSupportTicketsRouteSource.includes("ready_to_close") &&
    billingSupportTicketsRouteSource.includes("missing_attachment_coverage") &&
    supportPageSource.includes(
      'data-contract-marker="support-ticket-final-audit-pack-console"',
    ) &&
    supportPageSource.includes(
      'data-support-ticket-final-audit-pack-load="support-ticket-final-audit-pack"',
    ) &&
    supportPageSource.includes(
      'data-support-ticket-final-audit-pack-export="markdown"',
    ) &&
    supportPageSource.includes(
      "data-support-ticket-final-audit-pack-ticket-closure-gate",
    ) &&
    supportPageSource.includes("data-support-ticket-final-audit-gate-apply") &&
    supportPageSource.includes(
      "data-support-ticket-final-audit-gate-apply-submit",
    ) &&
    supportPageSource.includes(
      "data-support-ticket-final-audit-gate-closure-verification",
    ) &&
    supportPageSource.includes(
      "data-support-ticket-final-audit-gate-receipt-id",
    ) &&
    supportPageSource.includes(
      "data-support-ticket-final-audit-gate-next-step",
    ) &&
    supportPageSource.includes(
      "data-support-ticket-final-audit-gate-required-evidence",
    ) &&
    supportPageSource.includes(
      "data-support-ticket-final-audit-gate-evidence",
    ) &&
    supportPageSource.includes(
      "data-support-ticket-final-audit-gate-closeout-filter",
    ) &&
    supportPageSource.includes(
      "data-support-ticket-final-audit-gate-external-ticket-action-packet",
    ) &&
    supportPageSource.includes(
      "data-support-ticket-final-audit-gate-external-ticket-note-template",
    ) &&
    supportPageSource.includes(
      "data-closeout-log-final-audit-gate-closure-verification",
    ) &&
    supportPageSource.includes(
      "data-closeout-log-final-audit-gate-closure-filter",
    ) &&
    supportPageSource.includes(
      "data-closeout-log-external-ticket-action-packet",
    ) &&
    supportPageSource.includes(
      "data-closeout-log-external-ticket-note-template",
    ) &&
    supportPageSource.includes("ticket_closure_verification") &&
    supportPageSource.includes("external_ticket_action_packet") &&
    supportPageSource.includes("external_ticket_action") &&
    supportPageSource.includes("support.externalTicketActionPacket") &&
    supportPageSource.includes("support.externalTicketNoteTemplate") &&
    supportPageSource.includes("support.ticketFinalAuditGateVerification") &&
    supportPageSource.includes("support.ticketFinalAuditGateReceiptId") &&
    supportPageSource.includes("support.ticketFinalAuditGateNextStep") &&
    supportPageSource.includes(
      "support.ticketFinalAuditGateRequiredEvidence",
    ) &&
    supportPageSource.includes("support.ticketFinalAuditGateEvidence") &&
    billingSupportTicketsRouteSource.includes(
      "billing.support_ticket_final_audit_gate_closure_verification",
    ) &&
    supportActionLogSource.includes("ticket_closure_verification") &&
    supportActionLogSource.includes(
      "billing.support_ticket_final_audit_gate_closure_verification",
    ) &&
    supportActionLogSource.includes("external_ticket_action_packet") &&
    supportActionLogSource.includes(
      "billing.support_ticket_final_audit_gate_external_ticket_action_packet",
    ) &&
    billingSupportTicketsRouteSource.includes("closeout_log_filter_href") &&
    billingSupportTicketsRouteSource.includes(
      "external_ticket_action_packet",
    ) &&
    billingSupportTicketsRouteSource.includes("ticket_note_template") &&
    billingSupportTicketsRouteSource.includes("ready_for_external_close") &&
    supportPageSource.includes("final_audit_gate_status") &&
    supportPageSource.includes("final_audit_gate_receipt_id") &&
    supportPageSource.includes("support.closeoutLogFinalAuditGateStatus") &&
    supportPageSource.includes("support.closeoutLogFinalAuditGateReceipt") &&
    supportPageSource.includes("support.closeoutAuditSummaryFinalGateEmpty") &&
    supportPageSource.includes("final_audit_gate_empty") &&
    supportPageSource.includes("externalTicketActionPackets") &&
    supportPageSource.includes(
      "data-closeout-audit-summary-external-ticket-note-template",
    ) &&
    supportPageSource.includes(
      "data-closeout-audit-summary-external-ticket-bulk-handoff",
    ) &&
    supportPageSource.includes(
      "data-closeout-audit-summary-external-ticket-bulk-handoff-text",
    ) &&
    supportPageSource.includes(
      "data-closeout-audit-summary-external-ticket-action-rows",
    ) &&
    supportPageSource.includes(
      "data-closeout-audit-summary-external-ticket-action-row",
    ) &&
    supportPageSource.includes(
      "data-closeout-audit-summary-external-ticket-result-request",
    ) &&
    supportPageSource.includes("externalTicketBulkHandoff") &&
    supportPageSource.includes("readExternalTicketBulkHandoffRows") &&
    supportPageSource.includes("readExternalTicketResultRequestBody") &&
    supportPageSource.includes("resultReceiptRequestBody") &&
    supportPageSource.includes("sampleExternalTicketNoteTemplates") &&
    supportPageSource.includes("data-closeout-audit-summary-load") &&
    supportPageSource.includes("data-closeout-audit-summary-metrics") &&
    supportPageSource.includes("data-closeout-audit-summary-row") &&
    supportPageSource.includes(
      "data-closeout-audit-summary-final-gate-metric",
    ) &&
    supportPageSource.includes("readSupportCloseoutAuditSummary") &&
    supportPageSource.includes("ticket_closure_gate_status") &&
    supportPageSource.includes("readSupportTicketFinalAuditPack") &&
    supportPageSource.includes("buildSupportTicketFinalAuditPackHandoff") &&
    supportActionLogSource.includes("external_ticket_action_packets") &&
    supportActionLogSource.includes(
      "unique_external_ticket_action_evidence_hrefs",
    ) &&
    supportActionLogSource.includes("sample_external_ticket_note_templates") &&
    supportActionLogSource.includes("external_ticket_bulk_handoff") &&
    supportActionLogSource.includes("action_rows") &&
    supportActionLogSource.includes("result_receipt_request") &&
    supportActionLogSource.includes(
      "record_external_ticket_bulk_handoff_result",
    ) &&
    supportActionLogSource.includes(
      "billing_support_closeout_audit_summary_external_ticket_action_row",
    ) &&
    supportActionLogSource.includes(
      "billing_support_closeout_audit_summary_external_ticket_bulk_handoff",
    ) &&
    billingSupportTicketsRouteSource.includes(
      "buildExternalTicketBulkHandoffResultReceipt",
    ) &&
    billingSupportTicketsRouteSource.includes(
      "billing_support_external_ticket_bulk_handoff_result_receipt",
    ) &&
    billingSupportTicketsRouteSource.includes(
      "application/vnd.ai-gateway.external-ticket-bulk-handoff-result-receipt+json",
    ) &&
    i18nSource.includes('"support.externalTicketBulkHandoff"') &&
    supportPageSource.includes("support.ticketFinalAuditTitle") &&
    i18nSource.includes('"support.ticketFinalAuditTitle"') &&
    i18nSource.includes('"support.ticketFinalAuditCoverageReceipt"') &&
    i18nSource.includes('"support.ticketFinalAuditGateStatus"') &&
    i18nSource.includes('"support.ticketFinalAuditGateApply"') &&
    i18nSource.includes('"support.closeoutLogFinalAuditGateStatus"') &&
    i18nSource.includes('"support.closeoutAuditSummaryLoad"') &&
    i18nSource.includes('"support.closeoutAuditSummaryFinalGateReceipts"') &&
    i18nSource.includes('"support.closeoutAuditSummaryFinalGateEmpty"') &&
    i18nSource.includes('"support.closeoutLogFinalAuditGateReceipt"'),
  "Support page should expose the final audit pack as an operator-ready close/hold/repair console with JSON, Markdown, CSV, and copyable receipt evidence.",
);
expect(
  supportCloseoutHttpSmokeSource.includes(
    "supportTicketFinalAuditPackResponse",
  ) &&
    supportCloseoutHttpSmokeSource.includes(
      "support-ticket-final-audit-pack-markdown",
    ) &&
    supportCloseoutHttpSmokeSource.includes(
      "support-ticket-final-audit-pack-csv",
    ) &&
    supportCloseoutHttpSmokeSource.includes(
      "http_get_support_ticket_final_audit_pack",
    ) &&
    supportCloseoutHttpSmokeSource.includes(
      "has_support_ticket_final_audit_pack_console",
    ) &&
    supportCloseoutHttpSmokeSource.includes(
      "attach_coverage_and_close_ticket",
    ) &&
    supportCloseoutHttpSmokeSource.includes("attach_hold_evidence") &&
    supportCloseoutHttpSmokeSource.includes(
      "record_final_timeline_attachment_coverage",
    ) &&
    supportCloseoutHttpSmokeSource.includes("coverage_receipt_hrefs") &&
    supportCloseoutHttpSmokeSource.includes("operator_decision") &&
    supportCloseoutHttpSmokeSource.includes(
      "support_ticket_final_audit_pack_runtime_smoke",
    ) &&
    supportCloseoutHttpSmokeSource.includes(
      "support_ticket_final_audit_pack_console_browser_smoke",
    ) &&
    supportCloseoutHttpSmokeSource.includes(
      "has_support_ticket_final_audit_pack_export_links",
    ),
  "Support closeout HTTP smoke should verify final audit pack JSON, Markdown, CSV, close/hold decisions, and Support-page console contract.",
);
expect(
  dashboardSource.includes('aria-label={t("dashboard.createKeyNameLabel")}') &&
    /placeholder=\{t\(\s*"dashboard\.createKeyAllowedModelsPlaceholder"\s*,?\s*\)\}/.test(
      dashboardSource,
    ) &&
    dashboardSource.includes(
      'placeholder={t("dashboard.createKeyRpmPlaceholder")}',
    ) &&
    /placeholder=\{t\(\s*"dashboard\.createKeyMonthlyBudgetPlaceholder"\s*,?\s*\)\}/.test(
      dashboardSource,
    ) &&
    dashboardSource.includes('t("dashboard.createKeyDailyReset")') &&
    dashboardSource.includes('t("dashboard.createKeyCanManageKeys")') &&
    dashboardSource.includes('t("dashboard.createKeyIncludeByokUsage")') &&
    dashboardSource.includes('t("dashboard.createKeyOneTimeSecret")') &&
    i18nSource.includes('"dashboard.createKeyAllowedModelsPlaceholder"') &&
    i18nSource.includes('"dashboard.createKeyTestInPlayground"'),
  "Dashboard API key creation form labels and recovery actions should be localized.",
);
expect(
  dashboardSource.includes("dashboard.billingOpsAlertsReport") &&
    dashboardSource.includes("severity=warning&support_action=all"),
  "Dashboard billing operations should expose the warning follow-up alerts Markdown report.",
);
expect(
  dashboardSource.includes("dashboard.billingOpsLedgerCsv") &&
    dashboardSource.includes(
      "/api/billing/ledger?type=all&limit=50&offset=0&format=csv",
    ),
  "Dashboard billing operations should expose the ledger CSV export.",
);
expect(
  dashboardSource.includes("dashboard.billingOpsLedgerReport") &&
    dashboardSource.includes("dashboard.billingOpsReceiptsReport") &&
    dashboardSource.includes(
      "receipt_evidence_status=all&receipt_support_action=all&format=markdown",
    ),
  "Dashboard billing operations should expose ledger and receipt Markdown reports.",
);
expect(
  dashboardSource.includes("paid_usage_support_queues") &&
    billingReadinessSource.includes("configure_stripe") &&
    billingReadinessSource.includes("setup_payment_method") &&
    billingReadinessSource.includes("top_up_credits") &&
    billingReadinessSource.includes("actionHref: '/billing#top-up-credits'") &&
    billingReadinessSource.includes("actionHref: '/billing#auto-top-up-ops'"),
  "Dashboard copied billing reports should include paid-usage support queue summaries.",
);
expect(
  dashboardSource.includes("buildSharedBillingPaidUsageSupportQueues"),
  "Dashboard paid-usage support queues should use the shared billing readiness helper.",
);
expect(
  dashboardSource.includes("billingInvestigation.paid_usage_support_queue") &&
    dashboardSource.includes("dashboard.billingOpsPaidUsageActiveQueue"),
  "Dashboard should render the active paid-usage support queue context.",
);
expect(
  dashboardSource.includes("dashboard-runtime-guardrail-rejections") &&
    dashboardSource.includes("billingOpsRecentGuardrailBlocks") &&
    dashboardSource.includes("rejection.generation_href") &&
    dashboardSource.includes("Recent runtime guardrail rejections") &&
    dashboardSource.includes("buildRuntimeGuardrailTicketHandoff") &&
    dashboardSource.includes("dashboard.billingOpsRuntimeGuardrailCopy") &&
    dashboardSource.includes("review_guardrail_activity"),
  "Dashboard billing operations should expose recent runtime guardrail rejection samples, generation evidence, and copyable ticket handoff text.",
);
expect(
  dashboardSource.includes("buildBillingKeyAutomationHandoff") &&
    dashboardSource.includes("dashboard.billingOpsKeyAutomationHandoffCopy") &&
    dashboardSource.includes("dashboard.billingOpsKeyRemediationNextInput") &&
    dashboardSource.includes("dashboard.billingOpsKeyAutomationManifest") &&
    dashboardSource.includes("dashboard.billingOpsKeyAutomationRunbook") &&
    dashboardSource.includes("dashboard.billingOpsKeyTicketDraft") &&
    dashboardSource.includes(
      "dashboard.billingOpsKeyRemediationAuditEvidence",
    ) &&
    dashboardSource.includes("buildBillingKeyRiskRemediationAuditHref") &&
    dashboardSource.includes("buildBillingKeyRecentEventsInline") &&
    dashboardSource.includes(
      "recent_events=${buildBillingKeyRecentEventsInline",
    ) &&
    dashboardSource.includes("billing.support_ticket_manifest.next_input") &&
    dashboardSource.includes(
      "dashboard.billingOpsKeyRemediationNextInputPanel",
    ) &&
    dashboardSource.includes(
      "dashboard.billingOpsKeyRemediationCopyNextInput",
    ) &&
    dashboardSource.includes(
      "billingKeyRemediationPreview.automation_next_input.required_work_items.slice",
    ) &&
    dashboardSource.includes("BillingKeyRemediationAuditEvidence") &&
    dashboardSource.includes("onLoadBillingKeyRemediationAuditEvidence") &&
    dashboardSource.includes("onCopyBillingKeyRemediationAuditNextInput") &&
    dashboardSource.includes(
      "dashboard.billingOpsKeyRemediationAuditHistoryTitle",
    ) &&
    dashboardSource.includes(
      "dashboard.billingOpsKeyRemediationAuditHistoryCopyNextInput",
    ) &&
    dashboardSource.includes(
      "billingKeyRemediationAuditEvidence.automation_next_input.required_work_items.slice",
    ) &&
    dashboardSource.includes(
      "/api/billing/key-risk-remediation/audit?limit=10&offset=0",
    ) &&
    dashboardSource.includes("billingKeyRemediationApprovalReviewer.trim()") &&
    dashboardSource.includes("billingKeyRemediationApprovalNote.trim()") &&
    dashboardSource.includes("operator_approval") &&
    dashboardSource.includes("approval_receipt") &&
    dashboardSource.includes("receipt_summary") &&
    dashboardSource.includes("approved_patch_ids") &&
    dashboardSource.includes(
      "dashboard.billingOpsKeyRemediationReceiptApproved",
    ) &&
    dashboardSource.includes(
      "dashboard.billingOpsKeyRemediationReceiptPatchIds",
    ) &&
    dashboardSource.includes(
      "dashboard.billingOpsKeyRemediationApprovalTitle",
    ) &&
    dashboardSource.includes(
      "dashboard.billingOpsKeyRemediationApprovalMissing",
    ) &&
    dashboardSource.includes("#automation_next_input") &&
    dashboardSource.includes(
      "/api/billing/support-tickets?${search.toString()}",
    ),
  "Dashboard key-risk queues should expose machine-consumable automation next input, operator approval apply controls, apply audit history, runbook, manifest, and ticket handoff links.",
);
expect(
  dashboardSource.includes("ignoredModels") &&
    dashboardSource.includes("ignoredProviders") &&
    dashboardSource.includes("assignmentCountLabel") &&
    dashboardSource.includes("guardrailNoneAssigned") &&
    dashboardSource.includes("activeWorkspaceMembers.map") &&
    dashboardSource.includes("workspaceApiKeys.map") &&
    guardrailDashboardSource.includes("ignored_models") &&
    guardrailDashboardSource.includes("ignored_providers") &&
    guardrailDashboardSource.includes("invalid_limit"),
  "Dashboard guardrails should edit model/provider allow and deny policies, validate spend limits, scope assignable subjects to the active workspace, and distinguish no assignments from global scope.",
);

const personalOnboardingRefreshStart = dashboardSource.indexOf(
  "async function refreshPersonalOnboardingReadiness",
);
const personalOnboardingRefreshSource =
  personalOnboardingRefreshStart >= 0
    ? dashboardSource.slice(
        personalOnboardingRefreshStart,
        personalOnboardingRefreshStart + 2_500,
      )
    : null;
const createKeySource = dashboardSource.match(
  /async function onCreateKey\s*\([^)]*\)\s*\{[\s\S]*?\n\s*async function onCreateManagementKey/,
)?.[0];

expect(
  /const\s*\[\s*[\w$]*PersonalOnboardingReadiness[\w$]*\s*,\s*setPersonalOnboardingReadiness[\w$]*\s*\][\s\S]{0,100}?useState\s*\(\s*personalOnboardingReadiness\s*\)/.test(
    dashboardSource,
  ) &&
    personalOnboardingRefreshSource !== null &&
    /fetch\(\s*["']\/api\/onboarding\/readiness["']\s*,\s*\{/.test(
      personalOnboardingRefreshSource,
    ) &&
    /method:\s*["']GET["']/.test(personalOnboardingRefreshSource) &&
    /(?:Accept|accept):\s*["']application\/json["']/.test(
      personalOnboardingRefreshSource,
    ) &&
    ["pending", "ready", "failed"].every((status) =>
      personalOnboardingRefreshSource.includes(
        `setPersonalOnboardingReadinessRefreshStatus("${status}")`,
      ),
    ) &&
    /(?:await|void)\s+refreshPersonalOnboardingReadiness\s*\(\s*\)/.test(
      createKeySource ?? "",
    ) &&
    /data-personal-onboarding-readiness-refresh\s*=\s*\{\s*personalOnboardingReadinessRefreshStatus\s*\}/.test(
      dashboardSource,
    ) &&
    /<button[\s\S]{0,500}?onClick=\{(?:refreshPersonalOnboardingReadiness|[\s\S]{0,200}?refreshPersonalOnboardingReadiness\s*\(\s*\)[\s\S]{0,50}?)\}[\s\S]{0,300}?>[\s\S]{0,100}?dashboard\.onboardingRefreshRetry[\s\S]{0,100}?<\/button>/.test(
      dashboardSource,
    ),
  "Dashboard personal onboarding readiness should initialize local state from loader data, refresh it through the JSON GET endpoint after key creation, expose pending/ready/failed state, and offer an explicit retry control.",
);

if (failures.length > 0) {
  console.error("Dashboard source check failed:");

  for (const failure of failures) {
    console.error(`- ${failure}`);
  }

  process.exit(1);
}

console.log("Dashboard source check passed.");
