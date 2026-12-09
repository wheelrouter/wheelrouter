import { createOpenApiDocument } from "#/lib/openapi-contract.server";

type HttpMethod = "delete" | "get" | "patch" | "post";

type ExpectedOperation = {
  method: HttpMethod;
  operationId: string;
  path: string;
};

type OpenApiSchemaProbe = {
  additionalProperties?: boolean;
  anyOf?: OpenApiSchemaProbe[];
  description?: string;
  enum?: Array<boolean | null | number | string>;
  items?: OpenApiSchemaProbe;
  maxItems?: number;
  minItems?: number;
  minimum?: number;
  oneOf?: OpenApiSchemaProbe[];
  properties?: Record<string, OpenApiSchemaProbe>;
  required?: string[];
  type?: string | string[];
  uniqueItems?: boolean;
};

type OpenApiOperationProbe = {
  description?: string;
  operationId?: string;
  requestBody?: {
    content?: Record<string, { schema?: OpenApiSchemaProbe }>;
  };
  responses?: Record<
    string,
    {
      content?: Record<string, { schema?: OpenApiSchemaProbe }>;
      headers?: Record<string, { schema?: OpenApiSchemaProbe }>;
    }
  >;
  security?: Array<Record<string, unknown>>;
};

const apiKeyAutomationRestrictedActions = [
  "create_api_key",
  "provider_models_probe",
  "provider_chat_completion",
  "record_smoke_evidence",
] as const;

function isExactApiKeyAutomationExecutionPolicy(
  schema: OpenApiSchemaProbe | undefined,
) {
  const properties = schema?.properties;
  const restrictedActions = properties?.restricted_actions;

  return (
    schema?.type === "object" &&
    schema.additionalProperties === false &&
    schema.required?.length === 5 &&
    [
      "automated_execution_allowed",
      "next_operator_step",
      "object",
      "requires_explicit_operator_authorization",
      "restricted_actions",
    ].every((field) => schema.required?.includes(field)) &&
    Object.keys(properties ?? {}).length === 5 &&
    properties?.object?.type === "string" &&
    properties.object.enum?.length === 1 &&
    properties.object.enum[0] ===
      "dashboard_api_key_automation_execution_policy" &&
    properties.automated_execution_allowed?.type === "boolean" &&
    properties.automated_execution_allowed.enum?.length === 1 &&
    properties.automated_execution_allowed.enum[0] === false &&
    properties.requires_explicit_operator_authorization?.type === "boolean" &&
    properties.requires_explicit_operator_authorization.enum?.length === 1 &&
    properties.requires_explicit_operator_authorization.enum[0] === true &&
    properties.next_operator_step?.type === "string" &&
    restrictedActions?.type === "array" &&
    restrictedActions.minItems === 4 &&
    restrictedActions.maxItems === 4 &&
    restrictedActions.uniqueItems === true &&
    restrictedActions.items?.type === "string" &&
    restrictedActions.items.enum?.length === 4 &&
    apiKeyAutomationRestrictedActions.every((action) =>
      restrictedActions.items?.enum?.includes(action),
    )
  );
}

const expectedOperations: Array<ExpectedOperation> = [
  {
    method: "get",
    operationId: "exportChatHistory",
    path: "/api/chat/rooms/export",
  },
  {
    method: "post",
    operationId: "createChatCompletion",
    path: "/api/v1/chat/completions",
  },
  {
    method: "post",
    operationId: "createChatCompletionOpenAiAlias",
    path: "/v1/chat/completions",
  },
  {
    method: "post",
    operationId: "createTextCompletion",
    path: "/api/v1/completions",
  },
  {
    method: "post",
    operationId: "createTextCompletionOpenAiAlias",
    path: "/v1/completions",
  },
  {
    method: "post",
    operationId: "createGatewayResponses",
    path: "/api/v1/responses",
  },
  {
    method: "post",
    operationId: "createResponsesOpenAiAlias",
    path: "/v1/responses",
  },
  {
    method: "post",
    operationId: "createGatewayEmbeddings",
    path: "/api/v1/embeddings",
  },
  {
    method: "post",
    operationId: "createEmbeddingsOpenAiAlias",
    path: "/v1/embeddings",
  },
  { method: "get", operationId: "listModels", path: "/api/v1/models" },
  { method: "get", operationId: "listModelsOpenAiAlias", path: "/v1/models" },
  {
    method: "get",
    operationId: "listGatewayProviders",
    path: "/api/v1/providers",
  },
  {
    method: "get",
    operationId: "listProvidersOpenAiAlias",
    path: "/v1/providers",
  },
  { method: "get", operationId: "countModels", path: "/api/v1/models/count" },
  {
    method: "get",
    operationId: "countModelsOpenAiAlias",
    path: "/v1/models/count",
  },
  {
    method: "get",
    operationId: "listModelEndpoints",
    path: "/api/v1/models/{author}/{slug}/endpoints",
  },
  {
    method: "get",
    operationId: "listModelEndpointsOpenAiAlias",
    path: "/v1/models/{author}/{slug}/endpoints",
  },
  {
    method: "get",
    operationId: "listZdrEndpoints",
    path: "/api/v1/endpoints/zdr",
  },
  {
    method: "get",
    operationId: "listZdrEndpointsOpenAiAlias",
    path: "/v1/endpoints/zdr",
  },
  { method: "get", operationId: "getCurrentGatewayKey", path: "/api/v1/key" },
  {
    method: "get",
    operationId: "getDashboardApiKeysReadiness",
    path: "/api/keys",
  },
  {
    method: "post",
    operationId: "createDashboardApiKey",
    path: "/api/keys",
  },
  {
    method: "patch",
    operationId: "updateDashboardApiKey",
    path: "/api/keys",
  },
  {
    method: "delete",
    operationId: "deleteDashboardApiKey",
    path: "/api/keys",
  },
  { method: "get", operationId: "getCurrentKeyOpenAiAlias", path: "/v1/key" },
  { method: "get", operationId: "listManagedKeys", path: "/api/v1/keys" },
  { method: "post", operationId: "createManagedKey", path: "/api/v1/keys" },
  { method: "patch", operationId: "updateManagedKey", path: "/api/v1/keys" },
  {
    method: "delete",
    operationId: "revokeManagedKeyByBody",
    path: "/api/v1/keys",
  },
  {
    method: "get",
    operationId: "listManagedKeysOpenAiAlias",
    path: "/v1/keys",
  },
  {
    method: "post",
    operationId: "createManagedKeyOpenAiAlias",
    path: "/v1/keys",
  },
  {
    method: "patch",
    operationId: "updateManagedKeyOpenAiAlias",
    path: "/v1/keys",
  },
  {
    method: "delete",
    operationId: "revokeManagedKeyByBodyOpenAiAlias",
    path: "/v1/keys",
  },
  { method: "get", operationId: "getManagedKey", path: "/api/v1/keys/{id}" },
  {
    method: "delete",
    operationId: "revokeManagedKey",
    path: "/api/v1/keys/{id}",
  },
  {
    method: "patch",
    operationId: "updateManagedKeyByPath",
    path: "/api/v1/keys/{id}",
  },
  {
    method: "get",
    operationId: "getManagedKeyOpenAiAlias",
    path: "/v1/keys/{id}",
  },
  {
    method: "delete",
    operationId: "revokeManagedKeyOpenAiAlias",
    path: "/v1/keys/{id}",
  },
  {
    method: "patch",
    operationId: "updateManagedKeyByPathOpenAiAlias",
    path: "/v1/keys/{id}",
  },
  {
    method: "post",
    operationId: "createApiKeyAuthCode",
    path: "/api/v1/auth/keys/code",
  },
  {
    method: "post",
    operationId: "exchangeApiKeyAuthCode",
    path: "/api/v1/auth/keys",
  },
  {
    method: "get",
    operationId: "listRoutingFilterReasons",
    path: "/api/routing/filter-reasons",
  },
  {
    method: "post",
    operationId: "simulateRoutingPolicy",
    path: "/api/routing/simulate",
  },
  { method: "get", operationId: "listKeyActivity", path: "/api/v1/activity" },
  {
    method: "get",
    operationId: "listKeyActivityOpenAiAlias",
    path: "/v1/activity",
  },
  {
    method: "get",
    operationId: "getGatewayGeneration",
    path: "/api/v1/generation",
  },
  {
    method: "get",
    operationId: "getGenerationOpenAiAlias",
    path: "/v1/generation",
  },
  { method: "get", operationId: "getGatewayCredits", path: "/api/v1/credits" },
  { method: "get", operationId: "getCreditsOpenAiAlias", path: "/v1/credits" },
  {
    method: "get",
    operationId: "listBillingAlerts",
    path: "/api/billing/alerts",
  },
  {
    method: "post",
    operationId: "attemptBillingAutoTopUp",
    path: "/api/billing/auto-top-up/attempt",
  },
  {
    method: "post",
    operationId: "createBillingCheckoutSession",
    path: "/api/billing/checkout",
  },
  {
    method: "get",
    operationId: "exportBillingLedger",
    path: "/api/billing/export",
  },
  {
    method: "get",
    operationId: "getBillingGuardrails",
    path: "/api/billing/guardrails",
  },
  {
    method: "get",
    operationId: "getBillingInvestigation",
    path: "/api/billing/investigation",
  },
  {
    method: "get",
    operationId: "previewBillingKeyRiskRemediation",
    path: "/api/billing/key-risk-remediation",
  },
  {
    method: "post",
    operationId: "applyBillingKeyRiskRemediation",
    path: "/api/billing/key-risk-remediation",
  },
  {
    method: "get",
    operationId: "listBillingKeyRiskRemediationAuditEvidence",
    path: "/api/billing/key-risk-remediation/audit",
  },
  {
    method: "post",
    operationId: "applyBillingSupportTicketOperatorRequest",
    path: "/api/billing/support-tickets",
  },
  {
    method: "get",
    operationId: "listBillingLedger",
    path: "/api/billing/ledger",
  },
  {
    method: "post",
    operationId: "createBillingPaymentMethodSetup",
    path: "/api/billing/payment-method/setup",
  },
  {
    method: "get",
    operationId: "listBillingReceipts",
    path: "/api/billing/receipts",
  },
  {
    method: "get",
    operationId: "getBillingSettings",
    path: "/api/billing/settings",
  },
  {
    method: "patch",
    operationId: "updateBillingSettings",
    path: "/api/billing/settings",
  },
  { method: "get", operationId: "getPublicStatus", path: "/api/status" },
  { method: "get", operationId: "getPublicStatusRss", path: "/api/status/rss" },
  {
    method: "get",
    operationId: "listProviderIncidents",
    path: "/api/v1/status/incidents",
  },
  {
    method: "post",
    operationId: "createProviderIncident",
    path: "/api/v1/status/incidents",
  },
  {
    method: "get",
    operationId: "getProviderIncident",
    path: "/api/v1/status/incidents/{id}",
  },
  {
    method: "patch",
    operationId: "updateProviderIncident",
    path: "/api/v1/status/incidents/{id}",
  },
  {
    method: "delete",
    operationId: "deleteProviderIncident",
    path: "/api/v1/status/incidents/{id}",
  },
  {
    method: "post",
    operationId: "resolveProviderIncident",
    path: "/api/v1/status/incidents/{id}/resolve",
  },
  { method: "get", operationId: "listBYOKKeys", path: "/byok" },
  { method: "post", operationId: "createBYOKKey", path: "/byok" },
  { method: "get", operationId: "getBYOKKey", path: "/byok/{id}" },
  { method: "delete", operationId: "deleteBYOKKey", path: "/byok/{id}" },
  { method: "patch", operationId: "updateBYOKKey", path: "/byok/{id}" },
];

const document = createOpenApiDocument("http://localhost:3000");
const failures: Array<string> = [];
const operationIds = new Set<string>();
const routingPresets = document.info["x-ai-gateway-routing-presets"] as
  | Array<{
      id?: string;
      provider?: {
        allow_fallbacks?: boolean;
        data_collection?: string;
        max_price?: { completion?: string; prompt?: string };
        preferred_max_latency?: { p50?: number; p90?: number };
        preferred_min_throughput?: { p50?: number; p90?: number };
        sort?: string | { by?: string; partition?: string };
        zdr?: boolean;
      };
    }>
  | undefined;

for (const expected of expectedOperations) {
  const operation = document.paths[expected.path]?.[expected.method];

  if (!operation) {
    failures.push(`Missing ${expected.method.toUpperCase()} ${expected.path}`);
    continue;
  }

  if (operation.operationId !== expected.operationId) {
    failures.push(
      `Expected ${expected.method.toUpperCase()} ${expected.path} operationId ` +
        `${expected.operationId}, got ${operation.operationId}`,
    );
  }
}

for (const [path, methods] of Object.entries(document.paths)) {
  for (const [method, operation] of Object.entries(methods)) {
    const operationId = operation.operationId;

    // SDK generators rely on operationId uniqueness. Catching duplicates here
    // prevents subtle client-code collisions long before publishing packages.
    if (operationIds.has(operationId)) {
      failures.push(
        `Duplicate operationId ${operationId} at ${method.toUpperCase()} ${path}`,
      );
    }

    operationIds.add(operationId);

    const requiresLocalSecurity =
      (path.startsWith("/api/v1") || path.startsWith("/v1")) &&
      path !== "/api/v1/auth/keys";

    if (operation.security === undefined && requiresLocalSecurity) {
      failures.push(
        `${method.toUpperCase()} ${path} is missing bearer auth security metadata`,
      );
    }
  }
}

const dashboardApiKeysPath = document.paths["/api/keys"] as
  | {
      get?: OpenApiOperationProbe;
      post?: OpenApiOperationProbe;
    }
  | undefined;
const internalAuthCodeIssuanceOperation = document.paths[
  "/api/v1/auth/keys/code"
]?.post as OpenApiOperationProbe | undefined;
const publicAuthCodeIssuanceOperation = document.paths["/auth/keys/code"]
  ?.post as OpenApiOperationProbe | undefined;
const internalAuthCodeExchangeOperation = document.paths["/api/v1/auth/keys"]
  ?.post as OpenApiOperationProbe | undefined;
const publicAuthCodeExchangeOperation = document.paths["/auth/keys"]?.post as
  | OpenApiOperationProbe
  | undefined;
const authCodeIssuanceSchemas = [
  internalAuthCodeIssuanceOperation?.requestBody?.content?.["application/json"]
    ?.schema,
  publicAuthCodeIssuanceOperation?.requestBody?.content?.["application/json"]
    ?.schema,
] as Array<OpenApiSchemaProbe | undefined>;
const authCodeExchangeSchemas = [
  internalAuthCodeExchangeOperation?.requestBody?.content?.["application/json"]
    ?.schema,
  publicAuthCodeExchangeOperation?.requestBody?.content?.["application/json"]
    ?.schema,
] as Array<OpenApiSchemaProbe | undefined>;

for (const [index, schema] of authCodeIssuanceSchemas.entries()) {
  const path = index === 0 ? "/api/v1/auth/keys/code" : "/auth/keys/code";
  const challenge = schema?.properties?.code_challenge;
  const method = schema?.properties?.code_challenge_method;

  if (challenge?.type !== "string") {
    failures.push(`${path} must document code_challenge as a string`);
  }

  if (
    method?.type !== "string" ||
    method.enum?.length !== 2 ||
    !method.enum.includes("S256") ||
    !method.enum.includes("plain")
  ) {
    failures.push(
      `${path} must document code_challenge_method as exactly S256 or plain`,
    );
  }
}

for (const [index, schema] of authCodeExchangeSchemas.entries()) {
  const path = index === 0 ? "/api/v1/auth/keys" : "/auth/keys";
  const description = schema?.properties?.code_challenge_method?.description;

  if (
    !description?.includes("must match the method persisted") ||
    !description.includes("invalid_code_verifier")
  ) {
    failures.push(
      `${path} must document persisted PKCE method matching and invalid_code_verifier`,
    );
  }
}
const personalOnboardingReadinessPath = document.paths[
  "/api/onboarding/readiness"
] as
  | {
      get?: OpenApiOperationProbe;
    }
  | undefined;
const personalOnboardingReadinessSuccess =
  personalOnboardingReadinessPath?.get?.responses?.["200"]?.content?.[
    "application/json"
  ]?.schema;
const personalOnboardingReadinessStep =
  personalOnboardingReadinessSuccess?.properties?.steps?.items;
const personalOnboardingRecommendedModels =
  personalOnboardingReadinessSuccess?.properties?.recommended_models;
const personalOnboardingReadinessStepUiAction =
  personalOnboardingReadinessStep?.properties?.ui_action;
const personalOnboardingNextBestAction =
  personalOnboardingReadinessSuccess?.properties?.next_best_action;
const personalOnboardingApiKeyAcquisition =
  personalOnboardingReadinessSuccess?.properties?.api_key_acquisition;
const personalOnboardingNextBestActionUiAction =
  personalOnboardingNextBestAction?.properties?.ui_action;
const personalOnboardingMultiModelReadiness =
  personalOnboardingReadinessSuccess?.properties?.multi_model_readiness;
const personalOnboardingFirstSuccessSmoke =
  personalOnboardingReadinessSuccess?.properties?.first_success_smoke;
const personalOnboardingSupportHandoffContract =
  personalOnboardingFirstSuccessSmoke?.properties?.support_handoff_contract;
const personalOnboardingPostSuccessVerification =
  personalOnboardingFirstSuccessSmoke?.properties?.post_success_verification;
const personalOnboardingPostSuccessNextActions =
  personalOnboardingFirstSuccessSmoke?.properties?.post_success_next_actions;
const personalOnboardingSecondModelSuccessVerification =
  personalOnboardingFirstSuccessSmoke?.properties
    ?.second_model_success_verification;
const dashboardApiKeysGetSuccess =
  dashboardApiKeysPath?.get?.responses?.["200"]?.content?.["application/json"]
    ?.schema;
const dashboardApiKeysPostRequest =
  dashboardApiKeysPath?.post?.requestBody?.content?.["application/json"]
    ?.schema;
const dashboardApiKeysPostSuccess =
  dashboardApiKeysPath?.post?.responses?.["200"]?.content?.["application/json"]
    ?.schema;
const dashboardApiKeysFailure =
  dashboardApiKeysPath?.post?.responses?.["5XX"]?.content?.["application/json"]
    ?.schema;
const dashboardApiKeysFailureDiagnostic =
  dashboardApiKeysFailure?.properties?.support_diagnostic;
const chatSupportEvidencePath = document.paths[
  "/api/chat/support-evidence"
] as
  | {
      post?: OpenApiOperationProbe;
    }
  | undefined;
const chatSupportEvidenceRequest =
  chatSupportEvidencePath?.post?.requestBody?.content?.["application/json"]
    ?.schema;
const chatSupportEvidenceSuccess =
  chatSupportEvidencePath?.post?.responses?.["200"]?.content?.[
    "application/json"
  ]?.schema;
const chatRoomsPath = document.paths["/api/chat/rooms"] as
  | {
      delete?: OpenApiOperationProbe;
      get?: OpenApiOperationProbe;
      post?: OpenApiOperationProbe;
    }
  | undefined;
const chatRoomsListSuccess =
  chatRoomsPath?.get?.responses?.["200"]?.content?.["application/json"]
    ?.schema;
const chatRoomsSyncRequest =
  chatRoomsPath?.post?.requestBody?.content?.["application/json"]?.schema;
const chatRoomsSyncSuccess =
  chatRoomsPath?.post?.responses?.["200"]?.content?.["application/json"]
    ?.schema;
const chatRoomsDeleteSuccess =
  chatRoomsPath?.delete?.responses?.["200"]?.content?.["application/json"]
    ?.schema;
const chatRoomsDeleteRequest =
  chatRoomsPath?.delete?.requestBody?.content?.["application/json"]?.schema;
const chatRoomOperations = [
  chatRoomsPath?.get,
  chatRoomsPath?.post,
  chatRoomsPath?.delete,
];
const chatHistoryExportPath = document.paths["/api/chat/rooms/export"] as
  | { get?: OpenApiOperationProbe }
  | undefined;
const chatHistoryExportSuccess =
  chatHistoryExportPath?.get?.responses?.["200"]?.content?.["application/json"]
    ?.schema;

if (
  !dashboardApiKeysPath?.get?.security?.some(
    (entry) => "betterAuthSession" in entry,
  )
) {
  failures.push("/api/keys GET should document Better Auth session security");
}

if (
  chatHistoryExportPath?.get?.operationId !== "exportChatHistory" ||
  !chatHistoryExportPath.get.security?.some(
    (entry) => "betterAuthSession" in entry,
  ) ||
  chatHistoryExportSuccess?.properties?.object?.enum?.[0] !==
    "chat_history_export" ||
  chatHistoryExportSuccess?.properties?.storage_policy?.properties
    ?.includes_api_keys?.enum?.[0] !== false ||
  chatHistoryExportSuccess.properties.storage_policy.properties
    .includes_authorization_headers?.enum?.[0] !== false ||
  chatHistoryExportSuccess.properties.storage_policy.properties
    .includes_deleted_rooms?.enum?.[0] !== false ||
  Object.values(chatHistoryExportPath.get.responses ?? {}).some(
    (response) =>
      response.headers?.["cache-control"]?.schema?.enum?.[0] !==
        "private, no-store" ||
      response.headers?.vary?.schema?.enum?.[0] !== "Cookie",
  )
) {
  failures.push(
    "/api/chat/rooms/export should document private session security and exclude deleted rooms and credential material.",
  );
}

if (
  !chatSupportEvidencePath?.post?.security?.some(
    (entry) => "betterAuthSession" in entry,
  ) ||
  chatSupportEvidenceRequest?.properties?.support_kind?.enum?.includes(
    "first_success",
  ) !== true ||
  chatSupportEvidenceRequest?.properties?.support_kind?.enum?.includes(
    "failure",
  ) !== true ||
  chatSupportEvidenceRequest?.properties?.endpoint?.enum?.[0] !==
    "/v1/chat/completions" ||
  chatSupportEvidenceSuccess?.properties?.object?.enum?.[0] !==
    "chat_support_evidence_receipt" ||
  chatSupportEvidenceSuccess?.properties?.redaction_summary?.properties
    ?.plaintext_key_removed?.enum?.[0] !== true ||
  chatSupportEvidenceSuccess.properties.redaction_summary.properties
    .stores_prompt_or_response_content?.enum?.[0] !== false ||
  !chatSupportEvidenceSuccess.properties.support_export_href
) {
  failures.push(
    "/api/chat/support-evidence should document signed-in Chat first-success/failure support receipts, /v1/chat/completions scope, support export hrefs, and no prompt/API-key storage.",
  );
}

if (
  !chatRoomsPath?.get?.security?.some((entry) => "betterAuthSession" in entry) ||
  !chatRoomsPath?.post?.security?.some((entry) => "betterAuthSession" in entry) ||
  !chatRoomsPath?.delete?.security?.some((entry) => "betterAuthSession" in entry) ||
  chatRoomsListSuccess?.properties?.object?.enum?.[0] !== "chat_room_list" ||
  chatRoomsSyncSuccess?.properties?.object?.enum?.[0] !==
    "chat_room_sync_receipt" ||
  !chatRoomsDeleteRequest?.oneOf?.some(
    (schema) =>
      schema.required?.[0] === "all" && schema.properties?.all?.enum?.[0] === true,
  ) ||
  !chatRoomsDeleteSuccess?.oneOf?.some(
    (schema) =>
      schema.properties?.object?.enum?.[0] === "chat_room_delete_receipt" &&
      schema.properties?.deleted?.enum?.[0] === true,
  ) ||
  !chatRoomsDeleteSuccess?.oneOf?.some(
    (schema) =>
      schema.properties?.object?.enum?.[0] ===
        "chat_room_delete_all_receipt" &&
      schema.properties?.deleted_count?.minimum === 0,
  ) ||
  !chatRoomsSyncRequest?.properties?.rooms ||
  chatRoomsSyncSuccess?.properties?.sync_policy?.properties?.stores_api_keys
    ?.enum?.[0] !== false ||
  chatRoomsSyncSuccess.properties.sync_policy.properties
    .stores_authorization_headers?.enum?.[0] !== false ||
  chatRoomsSyncSuccess.properties.sync_policy.properties.stores_messages?.enum?.[0] !==
    true ||
  chatRoomOperations.some(
    (operation) =>
      !operation?.description?.includes("session-cookie API") ||
      !operation.description.includes(
        "not a public OpenAI-compatible endpoint",
      ) ||
      Object.values(operation.responses ?? {}).some(
        (response) =>
          response.headers?.["cache-control"]?.schema?.enum?.[0] !==
            "private, no-store" ||
          response.headers?.vary?.schema?.enum?.[0] !== "Cookie",
      ),
  ) ||
  !chatRoomsPath?.delete?.description?.includes(
    "scrubs the stored title, model selection, and message payloads",
  ) ||
  !chatRoomsPath.delete.description.includes(
    "user- and Workspace-scoped tombstones",
  )
) {
  failures.push(
    "/api/chat/rooms should document a private session-cookie API, private/no-store Cookie-varying responses, message storage, credential exclusions, single/all deletion, and scrubbed scoped tombstones.",
  );
}

if (
  !personalOnboardingReadinessSuccess?.required?.includes("next_best_action") ||
  !personalOnboardingReadinessSuccess?.required?.includes(
    "api_key_acquisition",
  ) ||
  !personalOnboardingReadinessSuccess.required.includes("steps") ||
  !personalOnboardingReadinessSuccess.required.includes("recommended_models") ||
  !personalOnboardingReadinessSuccess.required.includes(
    "multi_model_readiness",
  ) ||
  personalOnboardingReadinessStep?.required?.includes("ui_action") !== true ||
  personalOnboardingReadinessStepUiAction?.required?.includes("kind") !==
    true ||
  personalOnboardingReadinessStepUiAction.required.includes("target_id") !==
    true ||
  !personalOnboardingReadinessStepUiAction.properties?.kind?.enum?.includes(
    "focus_create_key_form",
  ) ||
  personalOnboardingNextBestAction?.required?.includes("ui_action") !== true ||
  !personalOnboardingNextBestActionUiAction?.properties?.kind?.enum?.includes(
    "focus_create_key_form",
  )
) {
  failures.push(
    "/api/onboarding/readiness should document ui_action on steps and next_best_action so api_key_missing can focus the real create-key form",
  );
}

if (
  personalOnboardingApiKeyAcquisition?.properties?.object?.enum?.[0] !==
    "personal_onboarding_api_key_acquisition_guide" ||
  personalOnboardingApiKeyAcquisition?.properties?.create_href?.enum?.[0] !==
    "/dashboard#api-key-create" ||
  !personalOnboardingApiKeyAcquisition?.properties?.status?.enum?.includes(
    "key_missing",
  ) ||
  !personalOnboardingApiKeyAcquisition.properties.status.enum.includes(
    "key_ready",
  ) ||
  !personalOnboardingApiKeyAcquisition.properties.next_step?.enum?.includes(
    "create_platform_key",
  ) ||
  !personalOnboardingApiKeyAcquisition.properties.next_step.enum.includes(
    "open_chat_with_gateway_key",
  ) ||
  !personalOnboardingApiKeyAcquisition.properties.primary_action?.properties?.kind?.enum?.includes(
    "focus_create_key_form",
  ) ||
  !personalOnboardingApiKeyAcquisition.properties.primary_action.properties.kind.enum.includes(
    "open_chat",
  ) ||
  !personalOnboardingApiKeyAcquisition.properties.required_dashboard_selectors?.items?.enum?.includes(
    "[data-dashboard-api-key-acquisition-guide]",
  ) ||
  !personalOnboardingApiKeyAcquisition.properties.required_dashboard_selectors.items.enum.includes(
    "[data-dashboard-api-key-acquisition-primary-action]",
  ) ||
  !personalOnboardingApiKeyAcquisition.properties.required_dashboard_selectors.items.enum.includes(
    "[data-dashboard-api-key-copy-secret]",
  ) ||
  personalOnboardingApiKeyAcquisition.properties.support_copy_object?.enum?.[0] !==
    "personal_onboarding_api_key_acquisition_guide"
) {
  failures.push(
    "/api/onboarding/readiness should document api_key_acquisition so Dashboard can explain where a signed-in user gets an sk-agw platform key",
  );
}

if (
  personalOnboardingMultiModelReadiness?.properties?.object?.enum?.[0] !==
    "personal_onboarding_multi_model_readiness" ||
  personalOnboardingMultiModelReadiness?.properties?.dashboard_selector
    ?.enum?.[0] !== "[data-dashboard-multi-model-readiness]" ||
  personalOnboardingMultiModelReadiness?.properties?.current_state_source
    ?.enum?.[0] !== "server_contract_with_dashboard_evidence_overlay" ||
  !personalOnboardingMultiModelReadiness?.properties?.status?.enum?.includes(
    "no_model_verified",
  ) ||
  !personalOnboardingMultiModelReadiness.properties.status.enum.includes(
    "single_model_verified",
  ) ||
  !personalOnboardingMultiModelReadiness.properties.status.enum.includes(
    "second_model_billing_pending",
  ) ||
  !personalOnboardingMultiModelReadiness.properties.status.enum.includes(
    "multi_model_verified",
  ) ||
  !personalOnboardingMultiModelReadiness.required?.includes(
    "support_handoff",
  ) ||
  personalOnboardingMultiModelReadiness.properties.support_handoff?.properties
    ?.object?.enum?.[0] !==
    "personal_onboarding_multi_model_readiness_support_handoff_contract" ||
  personalOnboardingMultiModelReadiness.properties.support_handoff?.properties
    ?.copy_object?.enum?.[0] !==
    "personal_onboarding_multi_model_readiness_support_handoff" ||
  personalOnboardingMultiModelReadiness.properties.support_handoff?.properties
    ?.ui_selector?.enum?.[0] !==
    "[data-dashboard-multi-model-readiness-copy-support-handoff]" ||
  personalOnboardingMultiModelReadiness.properties.support_handoff?.properties
    ?.redaction?.properties?.api_key_included?.enum?.[0] !== false ||
  !personalOnboardingMultiModelReadiness.properties.support_handoff?.properties?.status_lanes?.items?.enum?.includes(
    "second_model_pending_usage",
  ) ||
  personalOnboardingMultiModelReadiness.properties.evidence_policy?.properties
    ?.second_model_requires_source_flag?.enum?.[0] !==
    "evidence.source.second_model_handoff" ||
  !personalOnboardingMultiModelReadiness.properties.next_actions?.items?.properties?.key?.enum?.includes(
    "try_second_model",
  ) ||
  !personalOnboardingMultiModelReadiness.properties.next_actions.items.properties.key.enum.includes(
    "review_billing_ledger",
  )
) {
  failures.push(
    "/api/onboarding/readiness should document multi_model_readiness so Dashboard, support, and automation share the same 0/1/2-model readiness contract",
  );
}

if (
  personalOnboardingRecommendedModels?.items?.required?.includes("id") !==
    true ||
  personalOnboardingRecommendedModels.items.required.includes(
    "playground_href",
  ) !== true ||
  personalOnboardingRecommendedModels.items.required.includes("reason") !==
    true ||
  !personalOnboardingRecommendedModels.items.properties?.reason?.enum?.includes(
    "fast_text",
  ) ||
  !personalOnboardingRecommendedModels.items.properties.reason.enum.includes(
    "low_cost",
  ) ||
  !personalOnboardingRecommendedModels.items.properties.reason.enum.includes(
    "large_context",
  )
) {
  failures.push(
    "/api/onboarding/readiness should document recommended_models with Playground hrefs and trial reasons so normal users can try more than one model after signup",
  );
}

if (
  !personalOnboardingFirstSuccessSmoke?.required?.includes(
    "support_handoff_contract",
  ) ||
  personalOnboardingSupportHandoffContract?.properties?.object?.enum?.[0] !==
    "playground_first_success_support_handoff_contract" ||
  personalOnboardingSupportHandoffContract?.properties?.copy_object?.enum?.[0] !==
    "playground_first_success_support_handoff" ||
  personalOnboardingSupportHandoffContract?.properties?.ui_selector?.enum?.[0] !==
    '[data-playground-first-success-support-handoff="ready"]' ||
  personalOnboardingSupportHandoffContract?.properties?.redaction?.properties
    ?.required_header_policy?.enum?.[0] !== "redacted_authorization_only"
) {
  failures.push(
    "/api/onboarding/readiness should document first_success_smoke.support_handoff_contract for the redacted Playground support handoff",
  );
}

if (
  !personalOnboardingFirstSuccessSmoke?.required?.includes(
    "post_success_verification",
  ) ||
  personalOnboardingPostSuccessVerification?.properties?.object?.enum?.[0] !==
    "personal_onboarding_post_success_verification" ||
  personalOnboardingPostSuccessVerification?.properties?.support_copy_object
    ?.enum?.[0] !== "playground_first_success_support_handoff" ||
  personalOnboardingPostSuccessVerification?.properties?.ui_selector?.enum?.[0] !==
    '[data-personal-onboarding-post-success-verification="ready"]' ||
  !personalOnboardingPostSuccessVerification?.properties?.required_panels?.items
    ?.properties?.key?.enum?.includes("usage_activity") ||
  !personalOnboardingPostSuccessVerification.properties.required_panels.items.properties.key.enum.includes(
    "credit_ledger",
  ) ||
  !personalOnboardingPostSuccessVerification.properties.required_panels.items.properties.key.enum.includes(
    "api_key_status",
  )
) {
  failures.push(
    "/api/onboarding/readiness should document first_success_smoke.post_success_verification for Dashboard activity, Credits, and API key evidence after the first model call",
  );
}

if (
  !personalOnboardingFirstSuccessSmoke?.required?.includes(
    "post_success_next_actions",
  ) ||
  personalOnboardingPostSuccessNextActions?.properties?.object?.enum?.[0] !==
    "personal_onboarding_post_success_next_actions" ||
  personalOnboardingPostSuccessNextActions?.properties?.primary_goal?.enum?.[0] !==
    "continue_multi_model_usage_after_first_success" ||
  personalOnboardingPostSuccessNextActions?.properties?.ui_selector?.enum?.[0] !==
    "[data-dashboard-playground-first-success-next-actions]" ||
  !personalOnboardingPostSuccessNextActions?.properties?.actions?.required?.includes(
    "copy_generation",
  ) ||
  !personalOnboardingPostSuccessNextActions.properties.actions.required.includes(
    "continue_playground",
  ) ||
  !personalOnboardingPostSuccessNextActions.properties.actions.required.includes(
    "copy_next_model_preflight",
  ) ||
  !personalOnboardingPostSuccessNextActions.properties.actions.required.includes(
    "try_next_model",
  ) ||
  !personalOnboardingPostSuccessNextActions.properties.actions.required.includes(
    "create_scoped_key",
  ) ||
  personalOnboardingPostSuccessNextActions.properties.actions.properties
    ?.copy_next_model_preflight?.properties?.copies?.enum?.[0] !==
    "dashboard_playground_first_success_next_model_preflight" ||
  personalOnboardingPostSuccessNextActions.properties.actions.properties
    ?.copy_next_model_preflight?.properties?.selector?.enum?.[0] !==
    "[data-dashboard-playground-first-success-copy-next-preflight]"
) {
  failures.push(
    "/api/onboarding/readiness should document first_success_smoke.post_success_next_actions for copying generation ids, continuing Playground, trying another model, and creating scoped keys after the first model call",
  );
}

if (
  !personalOnboardingFirstSuccessSmoke?.required?.includes(
    "second_model_success_verification",
  ) ||
  personalOnboardingSecondModelSuccessVerification?.properties?.object
    ?.enum?.[0] !==
    "personal_onboarding_second_model_success_verification" ||
  personalOnboardingSecondModelSuccessVerification?.properties
    ?.expected_playground_handoff_href_template?.enum?.[0] !==
    "/playground?model={model_id}&handoff=second_model" ||
  personalOnboardingSecondModelSuccessVerification?.properties?.ui_selector
    ?.enum?.[0] !==
    '[data-personal-onboarding-second-model-success-verification="ready"]' ||
  !personalOnboardingSecondModelSuccessVerification?.properties
    ?.required_dashboard_selectors?.items?.enum?.includes(
      "[data-dashboard-playground-second-model-success-record]",
    ) ||
  !personalOnboardingSecondModelSuccessVerification?.properties
    ?.required_dashboard_selectors?.items?.enum?.includes(
    "[data-dashboard-playground-second-model-open-activity]",
  ) ||
  !personalOnboardingSecondModelSuccessVerification?.properties
    ?.required_dashboard_selectors?.items?.enum?.includes(
    "[data-dashboard-playground-second-model-open-billing]",
  ) ||
  !personalOnboardingSecondModelSuccessVerification?.properties
    ?.required_evidence_fields?.items?.enum?.includes(
    "evidence.source.second_model_handoff",
  )
) {
  failures.push(
    "/api/onboarding/readiness should document first_success_smoke.second_model_success_verification for Dashboard and Playground proof that a scoped key has run a second model",
  );
}

if (!dashboardApiKeysPath?.post?.description?.includes("default workspace")) {
  failures.push(
    "/api/keys POST should document default workspace auto-provisioning",
  );
}

for (const field of [
  "controls",
  "create_contract",
  "default_workspace",
  "key_counts",
  "key_limit_summary",
  "key_limit_support",
  "keys",
  "production_readiness_gate",
  "readiness",
  "workspace_counts",
]) {
  if (
    !dashboardApiKeysGetSuccess?.required?.includes(field) ||
    !dashboardApiKeysGetSuccess?.properties?.[field]
  ) {
    failures.push(`/api/keys readiness response should document ${field}`);
  }
}

if (
  dashboardApiKeysGetSuccess?.properties?.create_contract?.properties
    ?.expected_success_object?.enum?.[0] !== "dashboard_api_key_create_success"
) {
  failures.push(
    "/api/keys readiness response should document the create-success envelope contract",
  );
}

const dashboardApiKeysReadinessSmokePlan =
  dashboardApiKeysGetSuccess?.properties?.create_contract?.properties
    ?.authenticated_smoke;
const dashboardApiKeyLimitSummary =
  dashboardApiKeysGetSuccess?.properties?.key_limit_summary;
const dashboardApiKeyLimitSupport =
  dashboardApiKeysGetSuccess?.properties?.key_limit_support;
const dashboardApiKeyProductionReadinessGate =
  dashboardApiKeysGetSuccess?.properties?.production_readiness_gate;
const dashboardApiKeyAutomationExecutionPolicy =
  dashboardApiKeyProductionReadinessGate?.properties
    ?.automation_execution_policy;
const dashboardApiKeyProductionReadinessGateLaunchBlockers =
  dashboardApiKeyProductionReadinessGate?.properties?.launch_blocker_codes;
const dashboardApiKeyProductionReadinessGatePreflightItems =
  dashboardApiKeyProductionReadinessGate?.properties?.preflight_items?.items;
const dashboardApiKeyProductionReadinessGatePreflightSummary =
  dashboardApiKeyProductionReadinessGate?.properties?.preflight_summary;
const dashboardApiKeyProductionReadinessGateRequest =
  dashboardApiKeyProductionReadinessGate?.properties?.readiness_review_request;
const dashboardApiKeyProductionReadinessGateRequestBody =
  dashboardApiKeyProductionReadinessGateRequest?.properties?.body_template;
const dashboardApiKeyModelsProbeEvidenceRequiredObjects =
  dashboardApiKeyProductionReadinessGate?.properties
    ?.models_probe_evidence_request?.properties?.required_objects;
const dashboardApiKeyModelsProbeOperatorPacket =
  dashboardApiKeyProductionReadinessGate?.properties
    ?.models_probe_operator_packet;
const dashboardApiKeyModelsProbeOperatorPacketSupportRequest =
  dashboardApiKeyModelsProbeOperatorPacket?.properties?.support_submit_request;
const dashboardApiKeyModelsProbeOperatorPacketSupportBody =
  dashboardApiKeyModelsProbeOperatorPacketSupportRequest?.properties
    ?.body_template;
const dashboardApiKeyModelsProbeOperatorPacketRequiredObjects =
  dashboardApiKeyModelsProbeOperatorPacketSupportRequest?.properties
    ?.required_objects;
const dashboardApiKeyModelsProbeOperatorPacketTestRequest =
  dashboardApiKeyModelsProbeOperatorPacket?.properties?.test_request;
const dashboardApiKeysReadinessKeyItem =
  dashboardApiKeysGetSuccess?.properties?.keys?.items;
const dashboardApiKeysReadinessSmokeStepName =
  dashboardApiKeysReadinessSmokePlan?.properties?.steps?.items?.properties
    ?.name;
const dashboardApiKeysPostSmokePlan =
  dashboardApiKeysPostSuccess?.properties?.authenticated_smoke;
const dashboardApiKeysPostSmokeStepName =
  dashboardApiKeysPostSmokePlan?.properties?.steps?.items?.properties?.name;

if (
  !dashboardApiKeysGetSuccess?.properties?.create_contract?.required?.includes(
    "authenticated_smoke",
  ) ||
  dashboardApiKeysReadinessSmokePlan?.properties?.object?.enum?.[0] !==
    "dashboard_api_key_create_authenticated_smoke_plan" ||
  !dashboardApiKeysReadinessSmokeStepName?.enum?.includes("readiness") ||
  !dashboardApiKeysReadinessSmokeStepName.enum.includes("create_key") ||
  !dashboardApiKeysReadinessSmokeStepName.enum.includes("models_probe") ||
  !dashboardApiKeysReadinessSmokeStepName.enum.includes(
    "support_probe_failure_handoff",
  )
) {
  failures.push(
    "/api/keys readiness create_contract should document the authenticated create-key smoke plan",
  );
}

if (
  dashboardApiKeysGetSuccess?.properties?.create_contract?.properties
    ?.verification_endpoint?.enum?.[0] !== "/v1/models"
) {
  failures.push(
    "/api/keys readiness create_contract should document the /v1/models verification endpoint",
  );
}

if (
  dashboardApiKeysGetSuccess?.properties?.create_contract?.properties?.safe_created_key_fields?.items?.enum?.includes(
    "plaintextKey",
  ) ||
  dashboardApiKeysGetSuccess?.properties?.create_contract?.properties?.safe_created_key_fields?.items?.enum?.includes(
    "plaintext_key",
  )
) {
  failures.push(
    "/api/keys readiness safe_created_key_fields should not document plaintext key material",
  );
}

if (
  !dashboardApiKeysGetSuccess?.properties?.readiness?.required?.includes(
    "create_success_contract_required",
  ) ||
  !dashboardApiKeysGetSuccess?.properties?.readiness?.required?.includes(
    "models_probe_required_after_create",
  )
) {
  failures.push(
    "/api/keys readiness should require create contract and post-create models probe flags",
  );
}

if (
  dashboardApiKeyLimitSummary?.properties?.object?.enum?.[0] !==
    "dashboard_api_key_limit_summary" ||
  !dashboardApiKeyLimitSummary.required?.includes("unlimited_active_keys") ||
  !dashboardApiKeyLimitSummary.required?.includes("exhausted_budget_keys") ||
  !dashboardApiKeyLimitSummary.required?.includes(
    "total_monthly_budget_micro_usd",
  )
) {
  failures.push(
    "/api/keys readiness response should document API-key limit summary risk counters",
  );
}

if (
  dashboardApiKeyLimitSupport?.properties?.object?.enum?.[0] !==
    "dashboard_api_key_limit_support" ||
  !dashboardApiKeyLimitSupport.required?.includes("support_ticket_href") ||
  !dashboardApiKeyLimitSupport.required?.includes("risk_codes") ||
  !dashboardApiKeyLimitSupport.properties?.risk_codes?.items?.enum?.includes(
    "byok_excluded_from_limits",
  )
) {
  failures.push(
    "/api/keys readiness response should document API-key limit support handoff",
  );
}

if (
  !dashboardApiKeyProductionReadinessGate?.required?.includes(
    "automation_execution_policy",
  ) ||
  !isExactApiKeyAutomationExecutionPolicy(
    dashboardApiKeyAutomationExecutionPolicy,
  )
) {
  failures.push(
    "/api/keys production_readiness_gate should document the closed automation execution policy",
  );
}

if (
  dashboardApiKeyProductionReadinessGate?.properties?.object?.enum?.[0] !==
    "dashboard_api_key_production_readiness_gate" ||
  !dashboardApiKeyProductionReadinessGate.required?.includes(
    "limit_risk_review_required",
  ) ||
  !dashboardApiKeyProductionReadinessGate.required.includes(
    "launch_blocker_codes",
  ) ||
  !dashboardApiKeyProductionReadinessGate.required.includes(
    "preflight_items",
  ) ||
  !dashboardApiKeyProductionReadinessGate.required.includes(
    "preflight_summary",
  ) ||
  !dashboardApiKeyProductionReadinessGate.required.includes(
    "production_launch_allowed_now",
  ) ||
  !dashboardApiKeyProductionReadinessGate.required.includes(
    "readiness_review_request",
  ) ||
  !dashboardApiKeyProductionReadinessGate.required.includes(
    "models_probe_operator_packet",
  ) ||
  !dashboardApiKeyProductionReadinessGate.properties?.closeout_status?.enum?.includes(
    "ready",
  ) ||
  !dashboardApiKeyProductionReadinessGate.properties?.closeout_status?.enum?.includes(
    "review_required",
  ) ||
  !dashboardApiKeyProductionReadinessGateRequest?.properties?.endpoint?.enum?.includes(
    "/api/billing/support-tickets",
  ) ||
  !dashboardApiKeyProductionReadinessGateRequestBody?.properties?.action?.enum?.includes(
    "record_api_key_limit_readiness_review",
  ) ||
  !dashboardApiKeyProductionReadinessGateRequestBody?.required?.includes(
    "key_limit_summary",
  ) ||
  !dashboardApiKeyProductionReadinessGateRequestBody.required.includes(
    "key_limit_support",
  ) ||
  !dashboardApiKeyProductionReadinessGateLaunchBlockers?.items?.enum?.includes(
    "models_probe_pending",
  ) ||
  dashboardApiKeyProductionReadinessGatePreflightItems?.properties?.object
    ?.enum?.[0] !== "dashboard_api_key_production_preflight_item" ||
  !dashboardApiKeyProductionReadinessGatePreflightItems?.properties?.code?.enum?.includes(
    "limit_controls_review",
  ) ||
  !dashboardApiKeyProductionReadinessGatePreflightItems?.properties?.code?.enum?.includes(
    "models_probe_after_create",
  ) ||
  !dashboardApiKeyProductionReadinessGatePreflightItems?.properties?.code?.enum?.includes(
    "first_chat_after_create",
  ) ||
  !dashboardApiKeyProductionReadinessGatePreflightItems?.properties?.code?.enum?.includes(
    "first_chat_debit_after_create",
  ) ||
  !dashboardApiKeyProductionReadinessGatePreflightItems?.properties?.status?.enum?.includes(
    "blocked",
  ) ||
  !dashboardApiKeyProductionReadinessGatePreflightItems?.properties?.status?.enum?.includes(
    "passed",
  ) ||
  !dashboardApiKeyProductionReadinessGatePreflightItems?.properties?.status?.enum?.includes(
    "pending",
  ) ||
  dashboardApiKeyProductionReadinessGatePreflightSummary?.properties?.object
    ?.enum?.[0] !== "dashboard_api_key_production_preflight_summary" ||
  !dashboardApiKeyProductionReadinessGatePreflightSummary?.required?.includes(
    "blocked_items",
  ) ||
  !dashboardApiKeyProductionReadinessGatePreflightSummary.required.includes(
    "pending_items",
  ) ||
  dashboardApiKeyModelsProbeOperatorPacket?.properties?.object?.enum?.[0] !==
    "dashboard_api_key_models_probe_operator_packet" ||
  !dashboardApiKeyModelsProbeOperatorPacket.required?.includes(
    "acceptance_checks",
  ) ||
  !dashboardApiKeyModelsProbeOperatorPacket.properties?.status?.enum?.includes(
    "pending",
  ) ||
  !dashboardApiKeyModelsProbeOperatorPacket.properties?.status?.enum?.includes(
    "satisfied",
  ) ||
  !dashboardApiKeyModelsProbeOperatorPacket.properties?.blocker_code?.enum?.includes(
    "models_probe_pending",
  ) ||
  dashboardApiKeyModelsProbeOperatorPacketTestRequest?.properties?.endpoint
    ?.enum?.[0] !== "/v1/models" ||
  dashboardApiKeyModelsProbeOperatorPacketTestRequest?.properties
    ?.expected_object?.enum?.[0] !== "list" ||
  dashboardApiKeyModelsProbeOperatorPacketTestRequest?.properties?.result_object
    ?.enum?.[0] !== "dashboard_api_key_models_probe_receipt" ||
  dashboardApiKeyModelsProbeOperatorPacketSupportRequest?.properties?.endpoint
    ?.enum?.[0] !== "/api/billing/support-tickets" ||
  dashboardApiKeyModelsProbeOperatorPacketSupportBody?.properties?.action
    ?.enum?.[0] !== "record_api_key_authenticated_smoke_result" ||
  ![
    "dashboard_api_key_create_authenticated_smoke_result",
    "dashboard_api_key_models_probe_receipt",
    "dashboard_api_key_first_chat_receipt",
    "dashboard_api_key_first_chat_debit_evidence",
  ].every(
    (object) =>
      dashboardApiKeyModelsProbeEvidenceRequiredObjects?.items?.enum?.includes(
        object,
      ) &&
      dashboardApiKeyModelsProbeOperatorPacketRequiredObjects?.items?.enum?.includes(
        object,
      ),
  )
) {
  failures.push(
    "/api/keys readiness response should document the production_readiness_gate, launch blockers, preflight items, models probe operator packet, and support-ready review requests",
  );
}

for (const field of [
  "budget_remaining_micro_usd",
  "budget_used_micro_usd",
  "include_byok_usage_in_limits",
  "monthly_budget_micro_usd",
  "requests_per_minute",
]) {
  if (
    !dashboardApiKeysReadinessKeyItem?.required?.includes(field) ||
    !dashboardApiKeysReadinessKeyItem?.properties?.[field]
  ) {
    failures.push(
      `/api/keys readiness key rows should document limit field ${field}`,
    );
  }
}

for (const field of ["workspaceId", "workspace_id"]) {
  if (!dashboardApiKeysPostRequest?.properties?.[field]) {
    failures.push(`/api/keys POST request should document ${field}`);
  }
}

if (!dashboardApiKeysPostSuccess?.properties?.create_receipt) {
  failures.push(
    "/api/keys POST success should document the dashboard_api_key_create_receipt handoff",
  );
}

if (
  dashboardApiKeysPostSuccess?.properties?.object?.enum?.[0] !==
  "dashboard_api_key_create_success"
) {
  failures.push(
    "/api/keys POST success should document the dashboard_api_key_create_success envelope",
  );
}

for (const field of ["authenticated_smoke", "created_key", "readiness"]) {
  if (
    !dashboardApiKeysPostSuccess?.required?.includes(field) ||
    !dashboardApiKeysPostSuccess?.properties?.[field]
  ) {
    failures.push(`/api/keys POST success should document ${field}`);
  }
}

if (
  dashboardApiKeysPostSmokePlan?.properties?.object?.enum?.[0] !==
    "dashboard_api_key_create_authenticated_smoke_plan" ||
  !dashboardApiKeysPostSmokeStepName?.enum?.includes("readiness") ||
  !dashboardApiKeysPostSmokeStepName.enum.includes("create_key") ||
  !dashboardApiKeysPostSmokeStepName.enum.includes("models_probe") ||
  !dashboardApiKeysPostSmokeStepName.enum.includes(
    "support_probe_failure_handoff",
  )
) {
  failures.push(
    "/api/keys POST success should document the authenticated create-key smoke plan",
  );
}

if (
  dashboardApiKeysPostSuccess?.properties?.created_key?.properties
    ?.plaintextKey ||
  dashboardApiKeysPostSuccess?.properties?.created_key?.properties
    ?.plaintext_key
) {
  failures.push(
    "/api/keys created_key should not document plaintext key material",
  );
}

if (
  dashboardApiKeysPostSuccess?.properties?.readiness?.properties
    ?.verification_endpoint?.enum?.[0] !== "/v1/models"
) {
  failures.push(
    "/api/keys readiness should document the /v1/models verification endpoint",
  );
}

if (
  dashboardApiKeysPostSuccess?.properties?.readiness?.properties
    ?.smoke_plan_object?.enum?.[0] !==
  "dashboard_api_key_create_authenticated_smoke_plan"
) {
  failures.push(
    "/api/keys readiness should point to the authenticated smoke plan object",
  );
}

if (
  dashboardApiKeysPostSuccess?.properties?.create_receipt?.properties
    ?.test_request?.properties?.endpoint?.enum?.[0] !== "/v1/models"
) {
  failures.push(
    "/api/keys create_receipt should document the /v1/models verification probe",
  );
}
if (
  !dashboardApiKeysPostSuccess?.properties?.create_receipt?.required?.includes(
    "authenticated_smoke",
  ) ||
  dashboardApiKeysPostSuccess?.properties?.create_receipt?.properties
    ?.authenticated_smoke?.properties?.object?.enum?.[0] !==
    "dashboard_api_key_create_authenticated_smoke_plan" ||
  dashboardApiKeysPostSuccess?.properties?.create_receipt?.properties
    ?.browser_probe?.properties?.result_object?.enum?.[0] !==
    "dashboard_api_key_models_probe_receipt"
) {
  failures.push(
    "/api/keys create_receipt should document the authenticated smoke plan and browser models probe receipt",
  );
}

const apiKeyCreateSupportHandoff =
  dashboardApiKeysPostSuccess?.properties?.create_receipt?.properties
    ?.support_handoff;
const apiKeyModelsProbeFailureRequest =
  apiKeyCreateSupportHandoff?.properties?.models_probe_failure_request;

if (
  !apiKeyCreateSupportHandoff?.required?.includes(
    "models_probe_failure_request",
  ) ||
  apiKeyModelsProbeFailureRequest?.properties?.endpoint?.enum?.[0] !==
    "/api/billing/support-tickets" ||
  apiKeyModelsProbeFailureRequest?.properties?.method?.enum?.[0] !== "POST"
) {
  failures.push(
    "/api/keys create_receipt should document the models probe failure support request",
  );
}

if (
  apiKeyModelsProbeFailureRequest?.properties?.body_template?.properties?.action
    ?.enum?.[0] !== "record_api_key_models_probe_failure" ||
  apiKeyModelsProbeFailureRequest?.properties?.probe_receipt_required_object
    ?.enum?.[0] !== "dashboard_api_key_models_probe_receipt"
) {
  failures.push(
    "/api/keys models probe failure support request should target dashboard_api_key_models_probe_receipt intake",
  );
}

for (const field of ["code", "error", "support_diagnostic"]) {
  if (
    !dashboardApiKeysFailure?.required?.includes(field) ||
    !dashboardApiKeysFailure?.properties?.[field]
  ) {
    failures.push(`/api/keys failure response should document ${field}`);
  }
}

for (const field of [
  "endpoint",
  "method",
  "next_actions",
  "object",
  "operation",
  "readiness_endpoint",
  "retry_request",
  "retryable",
  "status",
  "support_owner",
  "support_ticket_request",
  "support_ticket_endpoint",
]) {
  if (
    !dashboardApiKeysFailureDiagnostic?.required?.includes(field) ||
    !dashboardApiKeysFailureDiagnostic?.properties?.[field]
  ) {
    failures.push(`/api/keys support_diagnostic should document ${field}`);
  }
}

if (
  dashboardApiKeysFailureDiagnostic?.properties?.retry_request?.properties
    ?.next_operator_step === undefined
) {
  failures.push(
    "/api/keys support_diagnostic.retry_request should document the executable retry next step",
  );
}

if (
  dashboardApiKeysFailureDiagnostic?.properties?.support_ticket_request
    ?.properties?.body_template?.properties?.action?.enum?.[0] !==
  "record_api_key_create_failure"
) {
  failures.push(
    "/api/keys support_diagnostic.support_ticket_request should document record_api_key_create_failure",
  );
}

const providerPreferences = document.components.schemas.ProviderPreferences as {
  ["x-ai-gateway-routing-presets"]?: typeof routingPresets;
};
const providerPresetIds = new Set(
  providerPreferences["x-ai-gateway-routing-presets"]?.map(
    (preset) => preset.id,
  ),
);
const chatCompletionResponse = document.components.schemas
  .ChatCompletionResponse as {
  properties?: {
    openrouter_metadata?: {
      properties?: {
        routing_policy?: {
          properties?: Record<string, unknown>;
          required?: Array<string>;
        };
      };
      required?: Array<string>;
    };
  };
};
const routingPolicySchema =
  chatCompletionResponse.properties?.openrouter_metadata?.properties
    ?.routing_policy;
const routingSimulationResponse = document.components.schemas
  .RoutingSimulationResponse as {
  properties?: {
    filtered_routes?: {
      items?: {
        properties?: Record<
          string,
          {
            properties?: Record<string, unknown>;
            required?: Array<string>;
          }
        >;
        required?: Array<string>;
      };
    };
    routing_policy?: {
      properties?: Record<string, unknown>;
      required?: Array<string>;
    };
    routes?: {
      items?: {
        properties?: Record<
          string,
          {
            properties?: Record<string, unknown>;
            required?: Array<string>;
          }
        >;
        required?: Array<string>;
      };
    };
    strategy?: { enum?: Array<string> };
    summary?: unknown;
    support_diagnostic?: {
      properties?: Record<
        string,
        {
          items?: {
            properties?: Record<string, unknown>;
          };
          oneOf?: Array<{ properties?: Record<string, unknown> }>;
          properties?: Record<string, unknown>;
        }
      >;
      required?: Array<string>;
    };
  };
  required?: Array<string>;
};
const routeFilterReasonListResponse = document.components.schemas
  .RouteFilterReasonListResponse as {
  properties?: {
    data?: {
      items?: {
        properties?: Record<string, unknown> & {
          code?: {
            enum?: Array<string>;
          };
        };
        required?: Array<string>;
      };
    };
    response_headers?: {
      items?: {
        properties?: {
          name?: {
            enum?: Array<string>;
          };
        };
      };
    };
  };
};
const routingSimulationPolicySchema =
  routingSimulationResponse.properties?.routing_policy;
const routingSimulationRouteSchema =
  routingSimulationResponse.properties?.routes?.items;
const routingSimulationFilteredRouteSchema =
  routingSimulationResponse.properties?.filtered_routes?.items;
const openAIErrorSchema = document.components.schemas.OpenAIError as {
  properties?: {
    error?: {
      properties?: {
        type?: {
          enum?: Array<string>;
        };
      };
    };
  };
};
const openAIErrorTypes =
  openAIErrorSchema.properties?.error?.properties?.type?.enum ?? [];
const routeFilterReasonCodes =
  routeFilterReasonListResponse.properties?.data?.items?.properties?.code
    ?.enum ?? [];
const routeFilterReasonSchema =
  routeFilterReasonListResponse.properties?.data?.items;
const routeDiagnosticHeaders =
  routeFilterReasonListResponse.properties?.response_headers?.items?.properties
    ?.name?.enum ?? [];
const chatCompletionHeaders = (document.paths["/api/v1/chat/completions"]?.post
  ?.responses?.["200"]?.headers ?? {}) as Record<string, unknown>;
const billingAlertsContent = (document.paths["/api/billing/alerts"]?.get
  ?.responses?.["200"]?.content ?? {}) as Record<string, unknown>;
const billingAlertsJsonSchema = (
  billingAlertsContent["application/json"] as
    | { schema?: { properties?: Record<string, Record<string, unknown>> } }
    | undefined
)?.schema;
const billingAlertsTicketSchema = (
  billingAlertsContent["application/vnd.ai-gateway.billing-ticket+json"] as
    | {
        schema?: {
          properties?: Record<string, unknown>;
          required?: string[];
        };
      }
    | undefined
)?.schema;
const billingAlertsLinksSchema = billingAlertsJsonSchema?.properties?.links as
  | { properties?: Record<string, unknown>; required?: string[] }
  | undefined;
const billingAlertsItemSchema = billingAlertsJsonSchema?.properties?.data
  ?.items as
  | {
      properties?: Record<string, { description?: string }>;
      required?: string[];
    }
  | undefined;
const billingAlertsSupportActionParam = document.paths[
  "/api/billing/alerts"
]?.get?.parameters?.find(
  (parameter) =>
    typeof parameter === "object" &&
    parameter !== null &&
    "name" in parameter &&
    parameter.name === "support_action",
) as { description?: string } | undefined;
const billingAlertsFormatParam = document.paths[
  "/api/billing/alerts"
]?.get?.parameters?.find(
  (parameter) =>
    typeof parameter === "object" &&
    parameter !== null &&
    "name" in parameter &&
    parameter.name === "format",
) as { description?: string } | undefined;
const billingExportContent = (document.paths["/api/billing/export"]?.get
  ?.responses?.["200"]?.content ?? {}) as Record<string, unknown>;
const billingExportJsonSchema = (
  billingExportContent["application/json"] as
    | { schema?: { properties?: Record<string, Record<string, unknown>> } }
    | undefined
)?.schema;
const billingExportLinksSchema = billingExportJsonSchema?.properties?.links as
  | { properties?: Record<string, unknown>; required?: string[] }
  | undefined;
const billingCheckoutContent = (document.paths["/api/billing/checkout"]?.post
  ?.responses?.["200"]?.content ?? {}) as Record<string, unknown>;
const billingCheckoutJsonSchema = (
  billingCheckoutContent["application/json"] as
    | { schema?: { properties?: Record<string, Record<string, unknown>> } }
    | undefined
)?.schema;
const billingCheckoutLinksSchema = billingCheckoutJsonSchema?.properties
  ?.links as
  | { properties?: Record<string, unknown>; required?: string[] }
  | undefined;
const billingStatusContent = (document.paths["/api/billing/status"]?.get
  ?.responses?.["200"]?.content ?? {}) as Record<string, unknown>;
const billingStatusJsonSchema = (
  billingStatusContent["application/json"] as
    | {
        schema?: {
          properties?: Record<string, Record<string, unknown>>;
          required?: string[];
        };
      }
    | undefined
)?.schema;
const billingStatusLinksSchema = billingStatusJsonSchema?.properties?.links as
  | { properties?: Record<string, unknown>; required?: string[] }
  | undefined;
const billingStatusReadinessSchema = billingStatusJsonSchema?.properties
  ?.readiness as
  | { properties?: Record<string, unknown>; required?: string[] }
  | undefined;
const billingStatusSecurity = document.paths["/api/billing/status"]?.get
  ?.security as Array<Record<string, unknown>> | undefined;
const billingInvestigationContent = (document.paths[
  "/api/billing/investigation"
]?.get?.responses?.["200"]?.content ?? {}) as Record<string, unknown>;
const billingSupportTicketsContent = (document.paths[
  "/api/billing/support-tickets"
]?.get?.responses?.["200"]?.content ?? {}) as Record<string, unknown>;
const billingSupportTicketsFormatParam = document.paths[
  "/api/billing/support-tickets"
]?.get?.parameters?.find(
  (parameter) =>
    typeof parameter === "object" &&
    parameter !== null &&
    "name" in parameter &&
    parameter.name === "format",
) as { description?: string } | undefined;
const billingSupportTicketsCategoryParam = document.paths[
  "/api/billing/support-tickets"
]?.get?.parameters?.find(
  (parameter) =>
    typeof parameter === "object" &&
    parameter !== null &&
    "name" in parameter &&
    parameter.name === "category",
) as { description?: string } | undefined;
const billingSupportTicketsSeverityParam = document.paths[
  "/api/billing/support-tickets"
]?.get?.parameters?.find(
  (parameter) =>
    typeof parameter === "object" &&
    parameter !== null &&
    "name" in parameter &&
    parameter.name === "severity",
) as { description?: string } | undefined;
const billingSupportTicketsSupportActionParam = document.paths[
  "/api/billing/support-tickets"
]?.get?.parameters?.find(
  (parameter) =>
    typeof parameter === "object" &&
    parameter !== null &&
    "name" in parameter &&
    parameter.name === "support_action",
) as { description?: string } | undefined;
const billingSupportTicketsActionLogIdParam = document.paths[
  "/api/billing/support-tickets"
]?.get?.parameters?.find(
  (parameter) =>
    typeof parameter === "object" &&
    parameter !== null &&
    "name" in parameter &&
    parameter.name === "action_log_id",
) as { description?: string } | undefined;
const billingSupportTicketsCloseoutStatusParam = document.paths[
  "/api/billing/support-tickets"
]?.get?.parameters?.find(
  (parameter) =>
    typeof parameter === "object" &&
    parameter !== null &&
    "name" in parameter &&
    parameter.name === "closeout_status",
) as { description?: string } | undefined;
const billingSupportTicketsExpectedCloseReadyCountParam = document.paths[
  "/api/billing/support-tickets"
]?.get?.parameters?.find(
  (parameter) =>
    typeof parameter === "object" &&
    parameter !== null &&
    "name" in parameter &&
    parameter.name === "expected_close_ready_count",
) as { description?: string } | undefined;
const billingSupportTicketsRetryActionParam = document.paths[
  "/api/billing/support-tickets"
]?.get?.parameters?.find(
  (parameter) =>
    typeof parameter === "object" &&
    parameter !== null &&
    "name" in parameter &&
    parameter.name === "retry_action",
) as { description?: string } | undefined;
const billingSupportTicketsRetryAllowedParam = document.paths[
  "/api/billing/support-tickets"
]?.get?.parameters?.find(
  (parameter) =>
    typeof parameter === "object" &&
    parameter !== null &&
    "name" in parameter &&
    parameter.name === "retry_allowed",
) as { description?: string } | undefined;
const billingSupportTicketsRedactionStatusParam = document.paths[
  "/api/billing/support-tickets"
]?.get?.parameters?.find(
  (parameter) =>
    typeof parameter === "object" &&
    parameter !== null &&
    "name" in parameter &&
    parameter.name === "redaction_status",
) as { description?: string } | undefined;
const billingSupportTicketsProductionLaunchStatusParam = document.paths[
  "/api/billing/support-tickets"
]?.get?.parameters?.find(
  (parameter) =>
    typeof parameter === "object" &&
    parameter !== null &&
    "name" in parameter &&
    parameter.name === "production_launch_status",
) as { description?: string } | undefined;
const billingSupportTicketsAppliedStatusParam = document.paths[
  "/api/billing/support-tickets"
]?.get?.parameters?.find(
  (parameter) =>
    typeof parameter === "object" &&
    parameter !== null &&
    "name" in parameter &&
    parameter.name === "applied_status",
) as { description?: string } | undefined;
const billingSupportTicketsActionTypeParam = document.paths[
  "/api/billing/support-tickets"
]?.get?.parameters?.find(
  (parameter) =>
    typeof parameter === "object" &&
    parameter !== null &&
    "name" in parameter &&
    parameter.name === "action_type",
) as { description?: string } | undefined;
const billingSupportTicketsReplayAuditStatusParam = document.paths[
  "/api/billing/support-tickets"
]?.get?.parameters?.find(
  (parameter) =>
    typeof parameter === "object" &&
    parameter !== null &&
    "name" in parameter &&
    parameter.name === "replay_audit_status",
) as { description?: string } | undefined;
const billingSupportTicketsReplayHandoffDecisionParam = document.paths[
  "/api/billing/support-tickets"
]?.get?.parameters?.find(
  (parameter) =>
    typeof parameter === "object" &&
    parameter !== null &&
    "name" in parameter &&
    parameter.name === "replay_handoff_decision",
) as { description?: string } | undefined;
const billingSupportTicketsFinalTicketStateParam = document.paths[
  "/api/billing/support-tickets"
]?.get?.parameters?.find(
  (parameter) =>
    typeof parameter === "object" &&
    parameter !== null &&
    "name" in parameter &&
    parameter.name === "final_ticket_state",
) as { description?: string } | undefined;
const billingSupportTicketsFinalHandoffReceiptIdParam = document.paths[
  "/api/billing/support-tickets"
]?.get?.parameters?.find(
  (parameter) =>
    typeof parameter === "object" &&
    parameter !== null &&
    "name" in parameter &&
    parameter.name === "final_handoff_receipt_id",
) as { description?: string } | undefined;
const billingSupportTicketsFinalAuditGateReceiptIdParam = document.paths[
  "/api/billing/support-tickets"
]?.get?.parameters?.find(
  (parameter) =>
    typeof parameter === "object" &&
    parameter !== null &&
    "name" in parameter &&
    parameter.name === "final_audit_gate_receipt_id",
) as { description?: string } | undefined;
const billingSupportTicketsFinalAuditGateStatusParam = document.paths[
  "/api/billing/support-tickets"
]?.get?.parameters?.find(
  (parameter) =>
    typeof parameter === "object" &&
    parameter !== null &&
    "name" in parameter &&
    parameter.name === "final_audit_gate_status",
) as { description?: string } | undefined;
const billingSupportTicketsFinalTicketDecisionParam = document.paths[
  "/api/billing/support-tickets"
]?.get?.parameters?.find(
  (parameter) =>
    typeof parameter === "object" &&
    parameter !== null &&
    "name" in parameter &&
    parameter.name === "final_ticket_decision",
) as { description?: string } | undefined;
const billingSupportTicketsLimitParam = document.paths[
  "/api/billing/support-tickets"
]?.get?.parameters?.find(
  (parameter) =>
    typeof parameter === "object" &&
    parameter !== null &&
    "name" in parameter &&
    parameter.name === "limit",
) as { description?: string } | undefined;
const billingSupportTicketsPostOperation = document.paths[
  "/api/billing/support-tickets"
]?.post as OpenApiOperationProbe | undefined;
const billingSupportTicketsPostRequestSchema =
  billingSupportTicketsPostOperation?.requestBody?.content?.["application/json"]
    ?.schema;
const billingSupportTicketsPostReceiptSchema =
  billingSupportTicketsPostOperation?.responses?.["200"]?.content?.[
    "application/vnd.ai-gateway.operator-apply-receipt+json"
  ]?.schema;
const billingSupportTicketsPostBlockedReceiptSchema =
  billingSupportTicketsPostOperation?.responses?.["409"]?.content?.[
    "application/vnd.ai-gateway.operator-apply-receipt+json"
  ]?.schema;
const billingSupportTicketsPostCloseoutReceiptSchema =
  billingSupportTicketsPostOperation?.responses?.["200"]?.content?.[
    "application/vnd.ai-gateway.support-closeout-receipt+json"
  ]?.schema;
const billingSupportTicketsPostCloseoutBatchReceiptSchema =
  billingSupportTicketsPostOperation?.responses?.["200"]?.content?.[
    "application/vnd.ai-gateway.support-closeout-batch-receipt+json"
  ]?.schema;
const billingSupportTicketsPostLimitReadinessDispatchReceiptSchema =
  billingSupportTicketsPostOperation?.responses?.["200"]?.content?.[
    "application/vnd.ai-gateway.limit-readiness-remediation-dispatch-receipt+json"
  ]?.schema;
const billingSupportTicketsPostCloseoutReplayHandoffReceiptSchema =
  billingSupportTicketsPostOperation?.responses?.["200"]?.content?.[
    "application/vnd.ai-gateway.support-closeout-replay-handoff-receipt+json"
  ]?.schema;
const billingSupportTicketsPostFinalHandoffReceiptSchema =
  billingSupportTicketsPostOperation?.responses?.["200"]?.content?.[
    "application/vnd.ai-gateway.support-ticket-final-handoff-receipt+json"
  ]?.schema;
const billingSupportTicketsPostAttachmentCoverageReceiptSchema =
  billingSupportTicketsPostOperation?.responses?.["200"]?.content?.[
    "application/vnd.ai-gateway.support-ticket-final-timeline-attachment-coverage-receipt+json"
  ]?.schema;
const billingSupportTicketsPostFinalAuditGateReceiptSchema =
  billingSupportTicketsPostOperation?.responses?.["200"]?.content?.[
    "application/vnd.ai-gateway.support-ticket-final-audit-gate-receipt+json"
  ]?.schema;
const billingSupportTicketsPostExternalTicketBulkResultReceiptSchema =
  billingSupportTicketsPostOperation?.responses?.["200"]?.content?.[
    "application/vnd.ai-gateway.external-ticket-bulk-handoff-result-receipt+json"
  ]?.schema;
const billingSupportTicketsPostCloseoutReconciliationSchema =
  billingSupportTicketsPostOperation?.responses?.["200"]?.content?.[
    "application/vnd.ai-gateway.support-closeout-reconciliation+json"
  ]?.schema;
const billingSupportTicketsPostApiKeyCreateFailureReceiptSchema =
  billingSupportTicketsPostOperation?.responses?.["200"]?.content?.[
    "application/vnd.ai-gateway.api-key-create-failure-receipt+json"
  ]?.schema;
const billingSupportTicketsPostApiKeyModelsProbeFailureReceiptSchema =
  billingSupportTicketsPostOperation?.responses?.["200"]?.content?.[
    "application/vnd.ai-gateway.api-key-models-probe-failure-receipt+json"
  ]?.schema;
const billingSupportTicketsPostApiKeyAuthenticatedSmokeReceiptSchema =
  billingSupportTicketsPostOperation?.responses?.["200"]?.content?.[
    "application/vnd.ai-gateway.api-key-authenticated-smoke-receipt+json"
  ]?.schema;
const billingSupportTicketsPostApiKeyLimitReadinessReviewReceiptSchema =
  billingSupportTicketsPostOperation?.responses?.["200"]?.content?.[
    "application/vnd.ai-gateway.api-key-limit-readiness-review-receipt+json"
  ]?.schema;
const billingSupportTicketsPostApiKeyRetryOutcomeReceiptSchema =
  billingSupportTicketsPostOperation?.responses?.["200"]?.content?.[
    "application/vnd.ai-gateway.api-key-retry-outcome-receipt+json"
  ]?.schema;
const billingSupportTicketsPostBlockedCloseoutReceiptSchema =
  billingSupportTicketsPostOperation?.responses?.["409"]?.content?.[
    "application/vnd.ai-gateway.support-closeout-receipt+json"
  ]?.schema;
const billingSupportTicketsPostBlockedCloseoutBatchReceiptSchema =
  billingSupportTicketsPostOperation?.responses?.["409"]?.content?.[
    "application/vnd.ai-gateway.support-closeout-batch-receipt+json"
  ]?.schema;
const billingSupportTicketsPostBlockedLimitReadinessDispatchReceiptSchema =
  billingSupportTicketsPostOperation?.responses?.["409"]?.content?.[
    "application/vnd.ai-gateway.limit-readiness-remediation-dispatch-receipt+json"
  ]?.schema;
const billingSupportTicketsPostBlockedCloseoutReplayHandoffReceiptSchema =
  billingSupportTicketsPostOperation?.responses?.["409"]?.content?.[
    "application/vnd.ai-gateway.support-closeout-replay-handoff-receipt+json"
  ]?.schema;
const billingSupportTicketsPostBlockedFinalHandoffReceiptSchema =
  billingSupportTicketsPostOperation?.responses?.["409"]?.content?.[
    "application/vnd.ai-gateway.support-ticket-final-handoff-receipt+json"
  ]?.schema;
const billingSupportTicketsPostBlockedAttachmentCoverageReceiptSchema =
  billingSupportTicketsPostOperation?.responses?.["409"]?.content?.[
    "application/vnd.ai-gateway.support-ticket-final-timeline-attachment-coverage-receipt+json"
  ]?.schema;
const billingSupportTicketsPostBlockedFinalAuditGateReceiptSchema =
  billingSupportTicketsPostOperation?.responses?.["409"]?.content?.[
    "application/vnd.ai-gateway.support-ticket-final-audit-gate-receipt+json"
  ]?.schema;
const billingSupportTicketsPostBlockedExternalTicketBulkResultReceiptSchema =
  billingSupportTicketsPostOperation?.responses?.["409"]?.content?.[
    "application/vnd.ai-gateway.external-ticket-bulk-handoff-result-receipt+json"
  ]?.schema;
const billingSupportTicketsPostBlockedApiKeyRetryOutcomeReceiptSchema =
  billingSupportTicketsPostOperation?.responses?.["409"]?.content?.[
    "application/vnd.ai-gateway.api-key-retry-outcome-receipt+json"
  ]?.schema;
const billingSupportTicketsWorkItemStatusParam = document.paths[
  "/api/billing/support-tickets"
]?.get?.parameters?.find(
  (parameter) =>
    typeof parameter === "object" &&
    parameter !== null &&
    "name" in parameter &&
    parameter.name === "work_item_status",
) as { description?: string } | undefined;
const billingSupportTicketsJsonSchema = (
  billingSupportTicketsContent["application/json"] as
    | { schema?: { properties?: Record<string, Record<string, unknown>> } }
    | undefined
)?.schema;
const billingSupportTicketsTicketSchema = (
  billingSupportTicketsContent[
    "application/vnd.ai-gateway.billing-ticket+json"
  ] as
    | {
        schema?: {
          properties?: Record<string, { enum?: string[] }>;
        };
      }
    | undefined
)?.schema;
const billingSupportTicketsRunbookSchema = (
  billingSupportTicketsContent[
    "application/vnd.ai-gateway.automation-runbook+json"
  ] as
    | {
        schema?: {
          properties?: Record<
            string,
            { enum?: string[]; required?: string[]; properties?: unknown }
          >;
          required?: string[];
        };
      }
    | undefined
)?.schema;
const billingSupportTicketsNextInputSchema = (
  billingSupportTicketsContent[
    "application/vnd.ai-gateway.automation-next-input+json"
  ] as
    | { schema?: OpenApiSchemaProbe }
    | undefined
)?.schema;
const billingSupportTicketsRuntimeManifestSchema = (
  billingSupportTicketsContent[
    "application/vnd.ai-gateway.automation-runtime-manifest+json"
  ] as
    | {
        schema?: {
          properties?: Record<
            string,
            {
              enum?: string[];
              minimum?: number;
              minItems?: number;
              properties?: Record<string, { required?: string[] } | unknown>;
            }
          >;
          required?: string[];
        };
      }
    | undefined
)?.schema;
const billingSupportTicketsWorkOrderMedia = billingSupportTicketsContent[
  "application/vnd.ai-gateway.automation-work-order+json"
] as
  | {
      examples?: Record<
        string,
        {
          summary?: string;
          value?: {
            acceptance_report?: {
              actual_items?: number;
              minimum_items?: number;
            };
            entrypoints?: Record<string, unknown>;
            next_heartbeat_input?: Record<string, unknown>;
            object?: string;
            work_items?: Array<Record<string, unknown>>;
          };
        }
      >;
      schema?: OpenApiSchemaProbe;
    }
  | undefined;
const billingSupportTicketsWorkOrderSchema =
  billingSupportTicketsWorkOrderMedia?.schema;
const billingSupportTicketsWorkOrderExample =
  billingSupportTicketsWorkOrderMedia?.examples?.fiftyItemWorkOrder?.value;
const billingSupportTicketsOperatorChecklistSchema = (
  billingSupportTicketsContent[
    "application/vnd.ai-gateway.operator-checklist+json"
  ] as
    | {
        schema?: {
          properties?: Record<string, OpenApiSchemaProbe>;
          required?: string[];
        };
      }
    | undefined
)?.schema;
const billingSupportTicketsOperatorDispatchSchema = (
  billingSupportTicketsContent[
    "application/vnd.ai-gateway.operator-dispatch+json"
  ] as
    | {
        schema?: {
          properties?: Record<
            string,
            {
              enum?: string[];
              minimum?: number;
              minItems?: number;
              properties?: Record<string, { required?: string[] } | unknown>;
              required?: string[];
            }
          >;
          required?: string[];
        };
      }
    | undefined
)?.schema;
const billingSupportTicketsOperatorDispatchReportSchema = (
  billingSupportTicketsContent[
    "application/vnd.ai-gateway.operator-dispatch-report+json"
  ] as
    | {
        schema?: {
          properties?: Record<
            string,
            {
              enum?: string[];
              minimum?: number;
              minItems?: number;
              properties?: Record<string, { required?: string[] } | unknown>;
              required?: string[];
            }
          >;
          required?: string[];
        };
      }
    | undefined
)?.schema;
const billingSupportTicketsOperatorBriefSchema = (
  billingSupportTicketsContent[
    "application/vnd.ai-gateway.operator-brief+json"
  ] as
    | {
        schema?: {
          properties?: Record<
            string,
            {
              enum?: string[];
              minimum?: number;
              minItems?: number;
              properties?: Record<string, { required?: string[] } | unknown>;
              required?: string[];
            }
          >;
          required?: string[];
        };
      }
    | undefined
)?.schema;
const billingSupportTicketsOperatorReadyPackSchema = (
  billingSupportTicketsContent[
    "application/vnd.ai-gateway.operator-ready-pack+json"
  ] as
    | {
        schema?: {
          properties?: Record<string, OpenApiSchemaProbe>;
          required?: string[];
        };
      }
    | undefined
)?.schema;
const billingSupportTicketsOperatorReadyPackReportSchema = (
  billingSupportTicketsContent[
    "application/vnd.ai-gateway.operator-ready-pack-report+json"
  ] as
    | {
        schema?: {
          properties?: Record<
            string,
            {
              enum?: string[];
              minimum?: number;
              minItems?: number;
              properties?: Record<string, { required?: string[] } | unknown>;
              required?: string[];
            }
          >;
          required?: string[];
        };
      }
    | undefined
)?.schema;
const billingSupportTicketsOperatorApplyRequestPackSchema = (
  billingSupportTicketsContent[
    "application/vnd.ai-gateway.operator-apply-request-pack+json"
  ] as
    | {
        schema?: {
          properties?: Record<
            string,
            {
              enum?: string[];
              minimum?: number;
              minItems?: number;
              properties?: Record<string, { required?: string[] } | unknown>;
              required?: string[];
              items?: {
                required?: string[];
                properties?: Record<
                  string,
                  { required?: string[]; enum?: string[] } | unknown
                >;
              };
            }
          >;
          required?: string[];
        };
      }
    | undefined
)?.schema;
const billingSupportTicketsOperatorExecutionReceiptSchema = (
  billingSupportTicketsContent[
    "application/vnd.ai-gateway.operator-execution-receipt+json"
  ] as
    | {
        schema?: {
          properties?: Record<
            string,
            {
              enum?: string[];
              minimum?: number;
              minItems?: number;
              properties?: Record<string, { required?: string[] } | unknown>;
              required?: string[];
            }
          >;
          required?: string[];
        };
      }
    | undefined
)?.schema;
const operatorExecutionReceiptItemSchema = (
  billingSupportTicketsOperatorExecutionReceiptSchema?.properties
    ?.receipt_items as
    | {
        items?: {
          properties?: Record<string, unknown>;
          required?: string[];
        };
      }
    | undefined
)?.items;
const billingSupportTicketsOperatorExecutionStatusOverridesSchema = (
  billingSupportTicketsContent[
    "application/vnd.ai-gateway.operator-execution-status-overrides+json"
  ] as
    | {
        schema?: {
          properties?: Record<
            string,
            {
              enum?: string[];
              minimum?: number;
              minItems?: number;
              properties?: Record<string, { required?: string[] } | unknown>;
              required?: string[];
            }
          >;
          required?: string[];
        };
      }
    | undefined
)?.schema;
const billingSupportTicketsOperatorExecutionStatusOverridesReportSchema = (
  billingSupportTicketsContent[
    "application/vnd.ai-gateway.operator-execution-status-overrides-report+json"
  ] as
    | {
        schema?: {
          properties?: Record<
            string,
            {
              enum?: string[];
              minimum?: number;
              minItems?: number;
              properties?: Record<string, { required?: string[] } | unknown>;
              required?: string[];
            }
          >;
          required?: string[];
        };
      }
    | undefined
)?.schema;
const billingSupportTicketsOperatorExecutionStatusOverridesBriefSchema = (
  billingSupportTicketsContent[
    "application/vnd.ai-gateway.operator-execution-status-overrides-brief+json"
  ] as
    | {
        schema?: {
          properties?: Record<
            string,
            {
              enum?: string[];
              minimum?: number;
              minItems?: number;
              maxItems?: number;
              properties?: Record<string, { required?: string[] } | unknown>;
              required?: string[];
            }
          >;
          required?: string[];
        };
      }
    | undefined
)?.schema;
const billingSupportTicketsRuntimeBlockersSchema = (
  billingSupportTicketsContent[
    "application/vnd.ai-gateway.runtime-blockers+json"
  ] as
    | {
        schema?: {
          properties?: Record<
            string,
            {
              enum?: string[];
              items?: { properties?: Record<string, unknown> };
              properties?: Record<string, { required?: string[] } | unknown>;
              required?: string[];
            }
          >;
          required?: string[];
        };
      }
    | undefined
)?.schema;
const billingSupportTicketsRuntimeRemediationPlanSchema = (
  billingSupportTicketsContent[
    "application/vnd.ai-gateway.runtime-remediation-plan+json"
  ] as
    | {
        schema?: {
          properties?: Record<
            string,
            {
              enum?: string[];
              items?: {
                minItems?: number;
                properties?: Record<string, unknown>;
              };
              minItems?: number;
              properties?: Record<string, { required?: string[] } | unknown>;
              required?: string[];
            }
          >;
          required?: string[];
        };
      }
    | undefined
)?.schema;
const billingSupportTicketsRoutingDiagnosticSchema = (
  billingSupportTicketsContent[
    "application/vnd.ai-gateway.routing-diagnostic+json"
  ] as
    | {
        schema?: {
          properties?: Record<
            string,
            {
              enum?: string[];
              items?: {
                minItems?: number;
                properties?: Record<string, unknown>;
              };
              minItems?: number;
              properties?: Record<string, { required?: string[] } | unknown>;
              required?: string[];
            }
          >;
          required?: string[];
        };
      }
    | undefined
)?.schema;
const billingSupportTicketsNextInputEntrypointsSchema =
  billingSupportTicketsNextInputSchema?.properties?.entrypoints as
    | { properties?: Record<string, unknown> }
    | undefined;
const billingSupportTicketManifestEntrySchema = billingSupportTicketsJsonSchema
  ?.properties?.queues?.items as
  | {
      properties?: Record<
        string,
        {
          description?: string;
          enum?: string[];
          items?: {
            properties?: Record<
              string,
              { enum?: string[]; description?: string }
            >;
            required?: string[];
          };
          properties?: Record<
            string,
            {
              description?: string;
              enum?: string[];
              items?: {
                enum?: string[];
              };
              properties?: Record<string, { enum?: string[] }>;
            }
          >;
          required?: string[];
        }
      >;
      required?: string[];
    }
  | undefined;
const billingSupportTicketRemediationReceiptClosureSchema =
  billingSupportTicketManifestEntrySchema?.properties
    ?.remediation_receipt_closure as
    | {
        properties?: Record<
          string,
          {
            enum?: string[];
            items?: {
              properties?: Record<string, unknown>;
              required?: string[];
            };
          }
        >;
        required?: string[];
        type?: string | string[];
      }
    | undefined;
const billingSupportTicketRemediationClosureActionSchema =
  billingSupportTicketManifestEntrySchema?.properties
    ?.remediation_closure_action as
    | {
        properties?: Record<
          string,
          {
            enum?: string[];
            properties?: Record<string, { enum?: string[] }>;
            required?: string[];
          }
        >;
        required?: string[];
        type?: string | string[];
      }
    | undefined;
const billingSupportTicketManifestFiltersSchema =
  billingSupportTicketsJsonSchema?.properties?.filters as
    | {
        properties?: Record<string, { enum?: string[] }>;
        required?: string[];
      }
    | undefined;
const billingSupportTicketManifestActionPlanSchema =
  billingSupportTicketsJsonSchema?.properties?.action_plan as
    | {
        properties?: Record<
          string,
          { properties?: Record<string, unknown>; required?: string[] }
        >;
        required?: string[];
      }
    | undefined;
const billingSupportTicketManifestRecommendedOrderSchema =
  billingSupportTicketManifestActionPlanSchema?.properties
    ?.recommended_order as
    | {
        items?: {
          properties?: Record<string, { description?: string }>;
          required?: string[];
        };
      }
    | undefined;
const billingSupportTicketRunbookImplementationSliceSchema =
  billingSupportTicketsRunbookSchema?.properties?.implementation_slice as
    | {
        properties?: Record<string, { description?: string }>;
        required?: string[];
      }
    | undefined;
const billingSupportTicketRunbookTaskQueueSchema =
  billingSupportTicketsRunbookSchema?.properties?.task_queue as
    | {
        items?: {
          properties?: Record<
            string,
            {
              description?: string;
              items?: {
                properties?: Record<
                  string,
                  { enum?: string[]; description?: string }
                >;
                required?: string[];
              };
            }
          >;
          required?: string[];
        };
      }
    | undefined;
const billingSupportTicketNextInputTaskQueueSchema =
  billingSupportTicketsNextInputSchema?.properties?.task_queue as
    | {
        items?: {
          properties?: Record<
            string,
            {
              description?: string;
              items?: {
                properties?: Record<
                  string,
                  { enum?: string[]; description?: string }
                >;
                required?: string[];
              };
            }
          >;
          required?: string[];
        };
      }
    | undefined;
const billingSupportTicketManifestLinksSchema = billingSupportTicketsJsonSchema
  ?.properties?.links as
  | { properties?: Record<string, unknown>; required?: string[] }
  | undefined;
const billingInvestigationDescription =
  document.paths["/api/billing/investigation"]?.get?.description;
const billingInvestigationSupportActionParam = document.paths[
  "/api/billing/investigation"
]?.get?.parameters?.find(
  (parameter) =>
    typeof parameter === "object" &&
    parameter !== null &&
    "name" in parameter &&
    parameter.name === "support_action",
) as { description?: string } | undefined;
const billingInvestigationJsonSchema = (
  billingInvestigationContent["application/json"] as
    | { schema?: { properties?: Record<string, Record<string, unknown>> } }
    | undefined
)?.schema;
const billingInvestigationSummarySchema = billingInvestigationJsonSchema
  ?.properties?.summary as { properties?: Record<string, unknown> } | undefined;
const billingInvestigationPaidUsageReadinessSchema = (
  billingInvestigationSummarySchema?.properties as
    | Record<
        string,
        { properties?: Record<string, unknown>; required?: string[] }
      >
    | undefined
)?.paid_usage_readiness;
const billingInvestigationPaidUsageQueueSchema = (
  billingInvestigationSummarySchema?.properties as
    | Record<
        string,
        {
          items?: {
            properties?: Record<
              string,
              { description?: string; enum?: string[] }
            >;
            required?: string[];
          };
        }
      >
    | undefined
)?.paid_usage_support_queues?.items;
const billingInvestigationKeySupportQueueSchema = (
  billingInvestigationSummarySchema?.properties as
    | Record<
        string,
        {
          items?: {
            properties?: Record<
              string,
              { description?: string; enum?: string[] }
            >;
            required?: string[];
          };
        }
      >
    | undefined
)?.key_support_queues?.items;
const billingInvestigationKeyRiskQueueSchema = (
  billingInvestigationSummarySchema?.properties as
    | Record<
        string,
        { properties?: Record<string, unknown>; required?: string[] }
      >
    | undefined
)?.key_risk_queue;
const billingInvestigationActivePaidUsageQueueSchema =
  billingInvestigationJsonSchema?.properties?.paid_usage_support_queue as
    | {
        properties?: Record<
          string,
          { description?: string; enum?: Array<string | null> }
        >;
        required?: string[];
      }
    | undefined;
const billingInvestigationLinksSchema = billingInvestigationJsonSchema
  ?.properties?.links as
  | { properties?: Record<string, unknown>; required?: string[] }
  | undefined;
const billingInvestigationNextActionSchema = (
  billingInvestigationJsonSchema?.properties?.next_actions as
    | {
        items?: {
          properties?: Record<string, { description?: string }>;
        };
      }
    | undefined
)?.items;
const billingReceiptManifestEntrySchema = (
  billingInvestigationSummarySchema?.properties as
    | Record<
        string,
        {
          items?: {
            properties?: Record<
              string,
              { description?: string; enum?: string[] }
            >;
            required?: string[];
          };
        }
      >
    | undefined
)?.receipt_support_queue_manifest?.items;
const billingInvestigationReceiptSupportQueueSchema =
  billingInvestigationJsonSchema?.properties?.receipt_support_queue as
    | {
        properties?: Record<string, { description?: string }>;
        required?: string[];
      }
    | undefined;
const billingReceiptEvidenceLinksSchema = (
  (
    billingInvestigationSummarySchema?.properties as
      | Record<string, { properties?: Record<string, unknown> }>
      | undefined
  )?.receipt_evidence?.properties as
    | Record<
        string,
        { properties?: Record<string, unknown>; required?: string[] }
      >
    | undefined
)?.links;
const billingReceiptsContent = (document.paths["/api/billing/receipts"]?.get
  ?.responses?.["200"]?.content ?? {}) as Record<string, unknown>;
const billingReceiptsJsonSchema = (
  billingReceiptsContent["application/json"] as
    | { schema?: { properties?: Record<string, Record<string, unknown>> } }
    | undefined
)?.schema;
const billingReceiptsTicketSchema = (
  billingReceiptsContent["application/vnd.ai-gateway.billing-ticket+json"] as
    | {
        schema?: {
          properties?: Record<string, unknown>;
          required?: string[];
        };
      }
    | undefined
)?.schema;
const billingReceiptsLinksSchema = billingReceiptsJsonSchema?.properties
  ?.links as
  | { properties?: Record<string, unknown>; required?: string[] }
  | undefined;
const billingReceiptsItemSchema = billingReceiptsJsonSchema?.properties?.data
  ?.items as
  | {
      properties?: Record<string, { description?: string }>;
      required?: string[];
    }
  | undefined;
const billingReceiptsSupportQueueSchema = billingReceiptsJsonSchema?.properties
  ?.support_queue as
  | {
      properties?: Record<string, { description?: string }>;
      required?: string[];
    }
  | undefined;
const billingLedgerContent = (document.paths["/api/billing/ledger"]?.get
  ?.responses?.["200"]?.content ?? {}) as Record<string, unknown>;
const billingLedgerJsonSchema = (
  billingLedgerContent["application/json"] as
    | { schema?: { properties?: Record<string, Record<string, unknown>> } }
    | undefined
)?.schema;
const billingLedgerLinksSchema = billingLedgerJsonSchema?.properties?.links as
  | { properties?: Record<string, unknown>; required?: string[] }
  | undefined;
const billingLedgerItemSchema = billingLedgerJsonSchema?.properties?.data
  ?.items as
  | {
      properties?: Record<string, { description?: string }>;
      required?: string[];
    }
  | undefined;
const billingGuardrailsContent = (document.paths["/api/billing/guardrails"]?.get
  ?.responses?.["200"]?.content ?? {}) as Record<string, unknown>;
const billingGuardrailsJsonSchema = (
  billingGuardrailsContent["application/json"] as
    | { schema?: { properties?: Record<string, Record<string, unknown>> } }
    | undefined
)?.schema;
const billingGuardrailsTicketSchema = (
  billingGuardrailsContent["application/vnd.ai-gateway.billing-ticket+json"] as
    | {
        schema?: {
          properties?: Record<string, unknown>;
          required?: string[];
        };
      }
    | undefined
)?.schema;
const billingGuardrailsFormatParam = document.paths[
  "/api/billing/guardrails"
]?.get?.parameters?.find(
  (parameter) =>
    typeof parameter === "object" &&
    parameter !== null &&
    "name" in parameter &&
    parameter.name === "format",
) as { description?: string } | undefined;
const billingGuardrailsLinksSchema = billingGuardrailsJsonSchema?.properties
  ?.links as
  | { properties?: Record<string, unknown>; required?: string[] }
  | undefined;
const billingGuardrailsPaidUsageReadinessSchema = billingGuardrailsJsonSchema
  ?.properties?.paid_usage_readiness as
  | { properties?: Record<string, unknown>; required?: string[] }
  | undefined;
const billingGuardrailsKeySupportQueueSchema = billingGuardrailsJsonSchema
  ?.properties?.key_support_queues?.items as
  | {
      properties?: Record<string, { description?: string; enum?: string[] }>;
      required?: string[];
    }
  | undefined;
const billingGuardrailsKeyRiskQueueSchema = billingGuardrailsJsonSchema
  ?.properties?.key_risk_queue as
  | {
      properties?: Record<string, { enum?: string[] }>;
      required?: string[];
    }
  | undefined;
const billingGuardrailsRejectionsSchema = billingGuardrailsJsonSchema
  ?.properties?.guardrail_rejections_30d as
  | {
      properties?: Record<
        string,
        {
          items?: { properties?: Record<string, unknown>; required?: string[] };
        }
      >;
    }
  | undefined;
const billingGuardrailsRecentRejectionSchema =
  billingGuardrailsRejectionsSchema?.properties?.recent?.items;
const billingGuardrailsModelRejectionSchema =
  billingGuardrailsRejectionsSchema?.properties?.by_model?.items;
const billingGuardrailsProviderRejectionSchema =
  billingGuardrailsRejectionsSchema?.properties?.by_provider?.items;
const billingKeyRiskRemediationRequestBody = document.paths[
  "/api/billing/key-risk-remediation"
]?.post?.requestBody as
  | {
      content?: Record<
        string,
        { schema?: { properties?: Record<string, Record<string, unknown>> } }
      >;
    }
  | undefined;
const billingKeyRiskRemediationRequestSchema = (
  billingKeyRiskRemediationRequestBody?.content?.["application/json"] as
    | {
        schema?: {
          properties?: Record<string, Record<string, unknown>>;
        };
      }
    | undefined
)?.schema;
const billingKeyRiskRemediationPreviewContent = (document.paths[
  "/api/billing/key-risk-remediation"
]?.get?.responses?.["200"]?.content ?? {}) as Record<string, unknown>;
const billingKeyRiskRemediationPreviewJsonSchema = (
  billingKeyRiskRemediationPreviewContent["application/json"] as
    | {
        schema?: {
          properties?: Record<string, Record<string, unknown>>;
          required?: string[];
        };
      }
    | undefined
)?.schema;
const billingKeyRiskRemediationAutomationNextInputSchema =
  billingKeyRiskRemediationPreviewJsonSchema?.properties
    ?.automation_next_input as
    | {
        properties?: Record<
          string,
          { enum?: string[]; minimum?: number; minItems?: number }
        >;
        required?: string[];
      }
    | undefined;
const billingKeyRiskRemediationContent = (document.paths[
  "/api/billing/key-risk-remediation"
]?.post?.responses?.["200"]?.content ?? {}) as Record<string, unknown>;
const billingKeyRiskRemediationJsonSchema = (
  billingKeyRiskRemediationContent["application/json"] as
    | {
        schema?: {
          properties?: Record<string, Record<string, unknown>>;
          required?: string[];
        };
      }
    | undefined
)?.schema;
const billingKeyRiskRemediationAuditContent = (document.paths[
  "/api/billing/key-risk-remediation/audit"
]?.get?.responses?.["200"]?.content ?? {}) as Record<string, unknown>;
const billingKeyRiskRemediationAuditJsonSchema = (
  billingKeyRiskRemediationAuditContent["application/json"] as
    | {
        schema?: {
          properties?: Record<string, Record<string, unknown>>;
          required?: string[];
        };
      }
    | undefined
)?.schema;
const billingKeyRiskRemediationAuditDataSchema =
  billingKeyRiskRemediationAuditJsonSchema?.properties?.data?.items as
    | {
        properties?: Record<
          string,
          { properties?: Record<string, unknown>; required?: string[] }
        >;
        required?: string[];
      }
    | undefined;
const billingKeyRiskRemediationAuditNextInputSchema =
  billingKeyRiskRemediationAuditJsonSchema?.properties
    ?.automation_next_input as
    | {
        properties?: Record<
          string,
          { enum?: string[]; minimum?: number; minItems?: number }
        >;
        required?: string[];
      }
    | undefined;
const billingKeyRiskRemediationAuditLinksSchema =
  billingKeyRiskRemediationAuditJsonSchema?.properties?.links as
    | {
        properties?: Record<string, unknown>;
        required?: string[];
      }
    | undefined;
const billingSettingsContent = (document.paths["/api/billing/settings"]?.get
  ?.responses?.["200"]?.content ?? {}) as Record<string, unknown>;
const billingSettingsJsonSchema = (
  billingSettingsContent["application/json"] as
    | { schema?: { properties?: Record<string, Record<string, unknown>> } }
    | undefined
)?.schema;
const billingSettingsLinksSchema = billingSettingsJsonSchema?.properties
  ?.links as
  | { properties?: Record<string, unknown>; required?: string[] }
  | undefined;

for (const presetId of ["balanced", "cheapest", "fastest", "privacy"]) {
  if (!routingPresets?.some((preset) => preset.id === presetId)) {
    failures.push(`OpenAPI info is missing routing preset ${presetId}`);
  }

  if (!providerPresetIds.has(presetId)) {
    failures.push(
      `ProviderPreferences schema is missing routing preset ${presetId}`,
    );
  }
}

const privacyPreset = routingPresets?.find((preset) => preset.id === "privacy");
if (
  privacyPreset?.provider?.data_collection !== "deny" ||
  privacyPreset.provider.zdr !== true ||
  privacyPreset.provider.allow_fallbacks !== false
) {
  failures.push(
    "OpenAPI privacy routing preset must deny data collection, require ZDR, and disable fallback",
  );
}

if (
  !billingAlertsContent["application/json"] ||
  !billingAlertsContent["text/csv"]
) {
  failures.push(
    "/api/billing/alerts should document both JSON and CSV success responses",
  );
}

if (
  !billingAlertsLinksSchema?.required?.includes("markdown_report") ||
  !billingAlertsLinksSchema?.properties?.markdown_report
) {
  failures.push(
    "/api/billing/alerts should document the current alert Markdown report link",
  );
}

for (const field of ["support_action_href", "resolve_href"]) {
  if (
    !billingAlertsItemSchema?.required?.includes(field) ||
    !billingAlertsItemSchema?.properties?.[field]
  ) {
    failures.push(`/api/billing/alerts alert items should document ${field}`);
  }
}

if (
  !billingAlertsItemSchema?.properties?.resolve_href?.description?.includes(
    "Direct Dashboard or API target",
  )
) {
  failures.push(
    "/api/billing/alerts alert item resolve_href should document direct resolution semantics",
  );
}

if (!billingAlertsFormatParam?.description?.includes("ticket")) {
  failures.push(
    "/api/billing/alerts format parameter should document ticket support drafts",
  );
}

if (!billingGuardrailsFormatParam?.description?.includes("ticket")) {
  failures.push(
    "/api/billing/guardrails format parameter should document ticket support drafts",
  );
}

if (
  !billingAlertsTicketSchema?.required?.includes("handoff_markdown") ||
  !billingAlertsTicketSchema.required.includes("evidence") ||
  !billingAlertsTicketSchema.properties?.handoff_markdown ||
  !billingAlertsTicketSchema.properties.evidence
) {
  failures.push(
    "/api/billing/alerts should document the billing support-ticket draft response schema",
  );
}

if (
  !billingGuardrailsContent["application/json"] ||
  !billingGuardrailsContent["application/vnd.ai-gateway.billing-ticket+json"]
) {
  failures.push(
    "/api/billing/guardrails should document JSON and ticket draft success responses",
  );
}

if (
  !billingGuardrailsTicketSchema?.required?.includes("handoff_markdown") ||
  !billingGuardrailsTicketSchema.required.includes("evidence") ||
  !billingGuardrailsTicketSchema.properties?.key_risk ||
  !billingGuardrailsTicketSchema.properties?.support_action
) {
  failures.push(
    "/api/billing/guardrails should document the API key risk support-ticket draft response schema",
  );
}

for (const action of [
  "configure_stripe",
  "review_billing_guardrails",
  "review_budget",
  "review_guardrail_activity",
  "review_limit",
  "setup_payment_method",
  "top_up_credits",
]) {
  if (
    !billingAlertsSupportActionParam?.description?.includes(action) ||
    !billingInvestigationSupportActionParam?.description?.includes(action)
  ) {
    failures.push(
      `/api/billing support_action query params should document ${action}`,
    );
  }
}

for (const field of [
  "selected",
  "support_action",
  "reason",
  "action_href",
  "resolve_href",
  "queue_href",
  "csv_href",
  "report_href",
]) {
  if (
    !billingInvestigationActivePaidUsageQueueSchema?.required?.includes(
      field,
    ) ||
    !billingInvestigationActivePaidUsageQueueSchema?.properties?.[field]
  ) {
    failures.push(
      `/api/billing/investigation paid_usage_support_queue should document ${field}`,
    );
  }
}

if (
  !billingInvestigationActivePaidUsageQueueSchema?.properties?.resolve_href?.description?.includes(
    "Direct Dashboard or API target",
  )
) {
  failures.push(
    "/api/billing/investigation paid_usage_support_queue resolve_href should document direct resolution semantics",
  );
}

if (
  !billingInvestigationActivePaidUsageQueueSchema?.properties?.support_action?.enum?.includes(
    "setup_payment_method",
  ) ||
  !billingInvestigationActivePaidUsageQueueSchema.properties.reason?.enum?.includes(
    "paid_usage_payment_method_missing",
  )
) {
  failures.push(
    "/api/billing/investigation paid_usage_support_queue should document paid usage drilldown filters",
  );
}

for (const field of [
  "action_href",
  "resolve_href",
  "queue_href",
  "csv_href",
  "report_href",
]) {
  if (
    !billingInvestigationPaidUsageQueueSchema?.required?.includes(field) ||
    !billingInvestigationPaidUsageQueueSchema?.properties?.[field]
  ) {
    failures.push(
      `/api/billing/investigation summary.paid_usage_support_queues should document ${field}`,
    );
  }
}

if (
  !billingInvestigationPaidUsageQueueSchema?.properties?.resolve_href?.description?.includes(
    "Direct Dashboard or API target",
  )
) {
  failures.push(
    "/api/billing/investigation summary.paid_usage_support_queues resolve_href should document direct resolution semantics",
  );
}

if (
  !billingSupportTicketsContent["application/json"] ||
  billingSupportTicketsJsonSchema?.properties?.object === undefined ||
  billingSupportTicketsJsonSchema.properties.queues === undefined
) {
  failures.push(
    "/api/billing/support-tickets should document the support-ticket manifest response",
  );
}

if (!billingSupportTicketsContent["text/markdown"]) {
  failures.push(
    "/api/billing/support-tickets should document the Markdown manifest report response",
  );
}

if (!billingSupportTicketsContent["text/csv"]) {
  failures.push(
    "/api/billing/support-tickets should document the CSV manifest export response",
  );
}

if (
  !billingSupportTicketsContent[
    "application/vnd.ai-gateway.billing-ticket+json"
  ]
) {
  failures.push(
    "/api/billing/support-tickets should document the billing ticket draft response",
  );
}

if (
  !billingSupportTicketsContent[
    "application/vnd.ai-gateway.automation-runbook+json"
  ]
) {
  failures.push(
    "/api/billing/support-tickets should document the automation runbook response",
  );
}

if (
  !billingSupportTicketsContent[
    "application/vnd.ai-gateway.automation-next-input+json"
  ]
) {
  failures.push(
    "/api/billing/support-tickets should document the automation next-input response",
  );
}

if (
  !billingSupportTicketsContent[
    "application/vnd.ai-gateway.automation-runtime-manifest+json"
  ]
) {
  failures.push(
    "/api/billing/support-tickets should document the automation runtime manifest response",
  );
}

if (
  !billingSupportTicketsContent[
    "application/vnd.ai-gateway.automation-work-order+json"
  ]
) {
  failures.push(
    "/api/billing/support-tickets should document the automation work-order response",
  );
}

if (
  !billingSupportTicketsContent[
    "application/vnd.ai-gateway.operator-checklist+json"
  ]
) {
  failures.push(
    "/api/billing/support-tickets should document the status-aware operator checklist response",
  );
}

if (
  !billingSupportTicketsContent[
    "application/vnd.ai-gateway.operator-dispatch+json"
  ]
) {
  failures.push(
    "/api/billing/support-tickets should document the lane-based operator dispatch response",
  );
}

if (
  !billingSupportTicketsContent[
    "application/vnd.ai-gateway.operator-dispatch-report+json"
  ]
) {
  failures.push(
    "/api/billing/support-tickets should document the operator dispatch report response",
  );
}

if (
  !billingSupportTicketsContent[
    "application/vnd.ai-gateway.operator-brief+json"
  ]
) {
  failures.push(
    "/api/billing/support-tickets should document the compact operator brief response",
  );
}

if (
  !billingSupportTicketsContent[
    "application/vnd.ai-gateway.operator-ready-pack+json"
  ]
) {
  failures.push(
    "/api/billing/support-tickets should document the executable operator ready-pack response",
  );
}

if (
  !billingSupportTicketsContent[
    "application/vnd.ai-gateway.operator-ready-pack-report+json"
  ]
) {
  failures.push(
    "/api/billing/support-tickets should document the operator ready-pack acceptance report response",
  );
}

if (
  !billingSupportTicketsContent[
    "application/vnd.ai-gateway.support-action-log+json"
  ]
) {
  failures.push(
    "/api/billing/support-tickets should document the durable support action log response",
  );
}

if (
  !billingSupportTicketsContent[
    "application/vnd.ai-gateway.support-action-log-redaction-review+json"
  ]
) {
  failures.push(
    "/api/billing/support-tickets should document the support action-log redaction review pack response",
  );
}

if (
  !billingSupportTicketsContent[
    "application/vnd.ai-gateway.support-action-log-production-launch-review+json"
  ]
) {
  failures.push(
    "/api/billing/support-tickets should document the support action-log production launch review pack response",
  );
}

if (
  !billingSupportTicketsContent[
    "application/vnd.ai-gateway.support-action-log-limit-readiness-review+json"
  ]
) {
  failures.push(
    "/api/billing/support-tickets should document the support action-log limit readiness review pack response",
  );
}

if (
  !billingSupportTicketsContent[
    "application/vnd.ai-gateway.support-closeout-log+json"
  ]
) {
  failures.push(
    "/api/billing/support-tickets should document the durable support closeout receipt log response",
  );
}

if (
  !billingSupportTicketsContent[
    "application/vnd.ai-gateway.support-closeout-batch-history+json"
  ]
) {
  failures.push(
    "/api/billing/support-tickets should document the durable support closeout batch history response",
  );
}

const billingSupportTicketsSupportActionLogSchema = (
  billingSupportTicketsContent[
    "application/vnd.ai-gateway.support-action-log+json"
  ] as { schema?: OpenApiSchemaProbe } | undefined
)?.schema;
const billingSupportTicketsSupportActionLogEntry = (
  billingSupportTicketsSupportActionLogSchema?.properties?.entries as
    | OpenApiSchemaProbe
    | undefined
)?.items as OpenApiSchemaProbe | undefined;
const billingSupportTicketsSupportActionLogReadiness =
  billingSupportTicketsSupportActionLogEntry?.properties?.closeout_readiness as
    | OpenApiSchemaProbe
    | undefined;
const billingSupportTicketsSupportActionLogCloseoutAction =
  billingSupportTicketsSupportActionLogEntry?.properties?.closeout_action as
    | OpenApiSchemaProbe
    | undefined;
const billingSupportTicketsSupportActionLogRedaction =
  billingSupportTicketsSupportActionLogEntry?.properties?.redaction_summary as
    | OpenApiSchemaProbe
    | undefined;
const billingSupportTicketsSupportActionLogRedactionStatus =
  billingSupportTicketsSupportActionLogRedaction?.properties
    ?.redaction_status as OpenApiSchemaProbe | undefined;
const billingSupportTicketsSupportActionLogProductionLaunch =
  billingSupportTicketsSupportActionLogEntry?.properties
    ?.production_launch_evidence as OpenApiSchemaProbe | undefined;
const billingSupportTicketsSupportActionLogProductionLaunchStatus =
  billingSupportTicketsSupportActionLogProductionLaunch?.properties?.status as
    | OpenApiSchemaProbe
    | undefined;
const billingSupportTicketsSupportActionLogSummary =
  billingSupportTicketsSupportActionLogSchema?.properties?.summary as
    | OpenApiSchemaProbe
    | undefined;
const billingSupportTicketsSupportActionLogFilters =
  billingSupportTicketsSupportActionLogSchema?.properties?.filters as
    | OpenApiSchemaProbe
    | undefined;
const billingSupportTicketsSupportActionLogRetryGuidance =
  billingSupportTicketsSupportActionLogEntry?.properties?.retry_guidance as
    | OpenApiSchemaProbe
    | undefined;
const billingSupportTicketsSupportActionLogRetryAction =
  billingSupportTicketsSupportActionLogRetryGuidance?.properties
    ?.recommended_action as OpenApiSchemaProbe | undefined;
const billingSupportTicketsSupportActionLogReadinessStatus =
  billingSupportTicketsSupportActionLogReadiness?.properties?.status as
    | OpenApiSchemaProbe
    | undefined;
const billingSupportTicketsSupportActionLogCloseoutActionAction =
  billingSupportTicketsSupportActionLogCloseoutAction?.properties?.action as
    | OpenApiSchemaProbe
    | undefined;
const billingSupportTicketsLimitReadinessReviewSchema = (
  billingSupportTicketsContent[
    "application/vnd.ai-gateway.support-action-log-limit-readiness-review+json"
  ] as { schema?: OpenApiSchemaProbe } | undefined
)?.schema;
const billingSupportTicketsLimitReadinessReviewSummary =
  billingSupportTicketsLimitReadinessReviewSchema?.properties?.summary as
    | OpenApiSchemaProbe
    | undefined;
const billingSupportTicketsLimitReadinessReviewItem = (
  billingSupportTicketsLimitReadinessReviewSchema?.properties?.review_items as
    | OpenApiSchemaProbe
    | undefined
)?.items as OpenApiSchemaProbe | undefined;
const billingSupportTicketsLimitReadinessReviewItemSummary =
  billingSupportTicketsLimitReadinessReviewItem?.properties
    ?.key_limit_summary as OpenApiSchemaProbe | undefined;
const billingSupportTicketsLimitReadinessReviewItemSupport =
  billingSupportTicketsLimitReadinessReviewItem?.properties
    ?.key_limit_support as OpenApiSchemaProbe | undefined;
const billingSupportTicketsLimitReadinessReviewDecision =
  billingSupportTicketsLimitReadinessReviewItem?.properties
    ?.operator_decision as OpenApiSchemaProbe | undefined;
const billingSupportTicketsLimitReadinessReviewCloseoutVerification =
  billingSupportTicketsLimitReadinessReviewItem?.properties
    ?.closeout_verification as OpenApiSchemaProbe | undefined;
const billingSupportTicketsLimitReadinessReviewCloseoutVerificationAction =
  billingSupportTicketsLimitReadinessReviewCloseoutVerification?.properties
    ?.external_ticket_action as OpenApiSchemaProbe | undefined;
const billingSupportTicketsLimitReadinessReviewCloseoutVerificationStatus =
  billingSupportTicketsLimitReadinessReviewCloseoutVerification?.properties
    ?.verification_status as OpenApiSchemaProbe | undefined;
const billingSupportTicketsLimitReadinessReviewRequestPack =
  billingSupportTicketsLimitReadinessReviewSchema?.properties
    ?.closeout_request_pack as OpenApiSchemaProbe | undefined;
const billingSupportTicketsLimitReadinessReviewRemediationPack =
  billingSupportTicketsLimitReadinessReviewSchema?.properties
    ?.remediation_request_pack as OpenApiSchemaProbe | undefined;
const billingSupportTicketsLimitReadinessReviewDryRunTemplate =
  billingSupportTicketsLimitReadinessReviewRemediationPack?.properties
    ?.dry_run_request_template as OpenApiSchemaProbe | undefined;
const billingSupportTicketsLimitReadinessReviewDryRunBody =
  billingSupportTicketsLimitReadinessReviewDryRunTemplate?.properties
    ?.body_template as OpenApiSchemaProbe | undefined;
const billingSupportTicketsLimitReadinessReviewDryRunValue =
  billingSupportTicketsLimitReadinessReviewDryRunBody?.properties?.dry_run as
    | { enum?: boolean[] }
    | undefined;
const billingSupportTicketsLimitReadinessReviewApplyTemplate =
  billingSupportTicketsLimitReadinessReviewRemediationPack?.properties
    ?.reviewed_apply_request_template as OpenApiSchemaProbe | undefined;
const billingSupportTicketsLimitReadinessReviewApplyBody =
  billingSupportTicketsLimitReadinessReviewApplyTemplate?.properties
    ?.body_template as OpenApiSchemaProbe | undefined;
const billingSupportTicketsLimitReadinessReviewApplyDryRunValue =
  billingSupportTicketsLimitReadinessReviewApplyBody?.properties?.dry_run as
    | { enum?: boolean[] }
    | undefined;
const billingSupportTicketsLimitReadinessReviewApplyApproval =
  billingSupportTicketsLimitReadinessReviewApplyBody?.properties
    ?.operator_approval as OpenApiSchemaProbe | undefined;
const billingSupportTicketsLimitReadinessReviewPreviewRequest =
  billingSupportTicketsLimitReadinessReviewRequestPack?.properties
    ?.remediation_preview_request as OpenApiSchemaProbe | undefined;
const billingSupportTicketsLimitReadinessReviewBatchRequest =
  billingSupportTicketsLimitReadinessReviewRequestPack?.properties
    ?.closeout_batch_request as OpenApiSchemaProbe | undefined;
const billingSupportTicketsLimitReadinessReviewBatchBody =
  billingSupportTicketsLimitReadinessReviewBatchRequest?.properties
    ?.body_template as OpenApiSchemaProbe | undefined;
const billingSupportTicketsRedactionReviewSchema = (
  billingSupportTicketsContent[
    "application/vnd.ai-gateway.support-action-log-redaction-review+json"
  ] as { schema?: OpenApiSchemaProbe } | undefined
)?.schema;
const billingSupportTicketsRedactionReviewSummary =
  billingSupportTicketsRedactionReviewSchema?.properties?.summary as
    | OpenApiSchemaProbe
    | undefined;
const billingSupportTicketsRedactionReviewItem = (
  billingSupportTicketsRedactionReviewSchema?.properties?.review_items as
    | OpenApiSchemaProbe
    | undefined
)?.items as OpenApiSchemaProbe | undefined;
const billingSupportTicketsRedactionReviewDecision =
  billingSupportTicketsRedactionReviewItem?.properties?.operator_decision as
    | OpenApiSchemaProbe
    | undefined;
const billingSupportTicketsRedactionReviewProductionLaunch =
  billingSupportTicketsRedactionReviewItem?.properties
    ?.production_launch_evidence as OpenApiSchemaProbe | undefined;
const billingSupportTicketsRedactionReviewProductionLaunchStatus =
  billingSupportTicketsRedactionReviewProductionLaunch?.properties?.status as
    | OpenApiSchemaProbe
    | undefined;
const billingSupportTicketsRedactionReviewBatchRequest =
  billingSupportTicketsRedactionReviewSchema?.properties
    ?.closeout_batch_request as OpenApiSchemaProbe | undefined;
const billingSupportTicketsRedactionReviewBatchBody =
  billingSupportTicketsRedactionReviewBatchRequest?.properties
    ?.body_template as OpenApiSchemaProbe | undefined;
const billingSupportTicketsRedactionReviewPostBatchExpectation =
  billingSupportTicketsRedactionReviewBatchRequest?.properties
    ?.post_batch_reconciliation_expectation as OpenApiSchemaProbe | undefined;
const billingSupportTicketsRedactionReviewCloseoutBatchExportSchema = (
  billingSupportTicketsContent[
    "application/vnd.ai-gateway.support-action-log-redaction-review-closeout-batch+json"
  ] as { schema?: OpenApiSchemaProbe } | undefined
)?.schema;
const billingSupportTicketsRedactionReviewCloseoutBatchExportSummary =
  billingSupportTicketsRedactionReviewCloseoutBatchExportSchema?.properties
    ?.summary as OpenApiSchemaProbe | undefined;
const billingSupportTicketsRedactionReviewCloseoutBatchExportRequest =
  billingSupportTicketsRedactionReviewCloseoutBatchExportSchema?.properties
    ?.closeout_batch_request as OpenApiSchemaProbe | undefined;
const billingSupportTicketsRedactionReviewCloseoutBatchExportHandoff =
  billingSupportTicketsRedactionReviewCloseoutBatchExportSchema?.properties
    ?.post_batch_handoff as OpenApiSchemaProbe | undefined;
const billingSupportTicketsRedactionReviewPostBatchHandoff =
  billingSupportTicketsRedactionReviewSchema?.properties?.post_batch_handoff as
    | OpenApiSchemaProbe
    | undefined;
const billingSupportTicketsRedactionReviewPostBatchVerificationRequest =
  billingSupportTicketsRedactionReviewPostBatchHandoff?.properties
    ?.verification_request as OpenApiSchemaProbe | undefined;
const billingSupportTicketsRedactionReviewPostBatchExpectedSummary =
  billingSupportTicketsRedactionReviewPostBatchVerificationRequest?.properties
    ?.expected_summary as OpenApiSchemaProbe | undefined;
const billingSupportTicketsRedactionReviewPostBatchVerificationGate =
  billingSupportTicketsRedactionReviewPostBatchHandoff?.properties
    ?.verification_gate as OpenApiSchemaProbe | undefined;
const billingSupportTicketsRedactionReviewPostBatchGateSummaryMatch =
  billingSupportTicketsRedactionReviewPostBatchVerificationGate?.properties
    ?.required_summary_match as OpenApiSchemaProbe | undefined;
const billingSupportTicketsProductionLaunchReviewSchema = (
  billingSupportTicketsContent[
    "application/vnd.ai-gateway.support-action-log-production-launch-review+json"
  ] as { schema?: OpenApiSchemaProbe } | undefined
)?.schema;
const billingSupportTicketsProductionLaunchReviewSummary =
  billingSupportTicketsProductionLaunchReviewSchema?.properties?.summary as
    | OpenApiSchemaProbe
    | undefined;
const billingSupportTicketsProductionLaunchReviewItem = (
  billingSupportTicketsProductionLaunchReviewSchema?.properties
    ?.review_items as OpenApiSchemaProbe | undefined
)?.items as OpenApiSchemaProbe | undefined;
const billingSupportTicketsProductionLaunchReviewDecision =
  billingSupportTicketsProductionLaunchReviewItem?.properties
    ?.operator_decision as OpenApiSchemaProbe | undefined;
const billingSupportTicketsProductionLaunchReviewFollowup =
  billingSupportTicketsProductionLaunchReviewSchema?.properties
    ?.operator_followup as OpenApiSchemaProbe | undefined;
const billingSupportTicketsRedactionReviewCloseoutBatchVerificationRequest =
  billingSupportTicketsRedactionReviewCloseoutBatchExportHandoff?.properties
    ?.verification_request as OpenApiSchemaProbe | undefined;
const billingSupportTicketsRedactionReviewCloseoutBatchExpectedSummary =
  billingSupportTicketsRedactionReviewCloseoutBatchVerificationRequest
    ?.properties?.expected_summary as OpenApiSchemaProbe | undefined;
const billingSupportTicketsRedactionReviewCloseoutBatchVerificationGate =
  billingSupportTicketsRedactionReviewCloseoutBatchExportHandoff?.properties
    ?.verification_gate as OpenApiSchemaProbe | undefined;
const billingSupportTicketsRedactionReviewCloseoutBatchGateSummaryMatch =
  billingSupportTicketsRedactionReviewCloseoutBatchVerificationGate?.properties
    ?.required_summary_match as OpenApiSchemaProbe | undefined;

if (
  !billingSupportTicketsSupportActionLogEntry?.required?.includes(
    "closeout_readiness",
  ) ||
  !billingSupportTicketsSupportActionLogEntry.required.includes(
    "closeout_action",
  ) ||
  !billingSupportTicketsSupportActionLogEntry.required.includes(
    "retry_guidance",
  ) ||
  !billingSupportTicketsSupportActionLogEntry.required.includes(
    "redaction_summary",
  ) ||
  !billingSupportTicketsSupportActionLogEntry.required.includes(
    "production_launch_evidence",
  ) ||
  !billingSupportTicketsCloseoutStatusParam?.description?.includes(
    "ready_to_close",
  ) ||
  !billingSupportTicketsCloseoutStatusParam?.description?.includes(
    "missing_required_evidence",
  ) ||
  !billingSupportTicketsRetryActionParam?.description?.includes(
    "refresh_session",
  ) ||
  !billingSupportTicketsRetryActionParam?.description?.includes(
    "retry_create_key",
  ) ||
  !billingSupportTicketsRetryAllowedParam?.description?.includes("true") ||
  !billingSupportTicketsRedactionStatusParam?.description?.includes(
    "redacted",
  ) ||
  !billingSupportTicketsRedactionStatusParam?.description?.includes(
    "Authorization",
  ) ||
  !billingSupportTicketsSupportActionParam?.description?.includes(
    "api_key_models_probe_failure",
  ) ||
  !billingSupportTicketsSupportActionParam?.description?.includes(
    "/v1/models probe receipts",
  ) ||
  !billingSupportTicketsSupportActionParam?.description?.includes(
    "api_key_limit_readiness_review",
  ) ||
  !billingSupportTicketsSupportActionParam?.description?.includes(
    "budget/RPM/BYOK limit readiness receipts",
  ) ||
  !billingSupportTicketsActionLogIdParam?.description?.includes(
    "exact original API key failure receipt",
  ) ||
  !billingSupportTicketsProductionLaunchStatusParam?.description?.includes(
    "ready_for_launch",
  ) ||
  !billingSupportTicketsProductionLaunchStatusParam.description.includes(
    "not_ready_for_launch",
  ) ||
  !billingSupportTicketsSupportActionLogFilters?.required?.includes(
    "action_log_id",
  ) ||
  !billingSupportTicketsSupportActionLogFilters?.required?.includes(
    "retry_action",
  ) ||
  !billingSupportTicketsSupportActionLogFilters?.required?.includes(
    "retry_allowed",
  ) ||
  !billingSupportTicketsSupportActionLogFilters?.required?.includes(
    "redaction_status",
  ) ||
  !billingSupportTicketsSupportActionLogFilters?.required?.includes(
    "production_launch_status",
  ) ||
  !billingSupportTicketsSupportActionLogRetryGuidance?.required?.includes(
    "recommended_action",
  ) ||
  !billingSupportTicketsSupportActionLogRetryGuidance?.required?.includes(
    "operator_steps",
  ) ||
  !billingSupportTicketsSupportActionLogRetryAction?.enum?.includes(
    "refresh_session",
  ) ||
  !billingSupportTicketsSupportActionLogRetryAction?.enum?.includes(
    "retry_create_key",
  ) ||
  !billingSupportTicketsSupportActionLogReadiness?.required?.includes(
    "close_ticket_allowed",
  ) ||
  !billingSupportTicketsSupportActionLogReadinessStatus?.enum?.includes(
    "ready_to_close",
  ) ||
  !billingSupportTicketsSupportActionLogReadinessStatus?.enum?.includes(
    "missing_required_evidence",
  ) ||
  !billingSupportTicketsSupportActionLogRedaction?.required?.includes(
    "redacted_field_paths",
  ) ||
  !billingSupportTicketsSupportActionLogRedactionStatus?.enum?.includes(
    "redacted",
  ) ||
  !billingSupportTicketsSupportActionLogRedactionStatus?.enum?.includes(
    "clean",
  ) ||
  !billingSupportTicketsSupportActionLogProductionLaunch?.required?.includes(
    "launch_evidence_allowed",
  ) ||
  !billingSupportTicketsSupportActionLogProductionLaunch.required.includes(
    "blocker_codes",
  ) ||
  !billingSupportTicketsSupportActionLogProductionLaunchStatus?.enum?.includes(
    "ready_for_launch",
  ) ||
  !billingSupportTicketsSupportActionLogProductionLaunchStatus.enum.includes(
    "not_ready_for_launch",
  ) ||
  !billingSupportTicketsSupportActionLogSummary?.required?.includes(
    "closeout_ready_entries",
  ) ||
  !billingSupportTicketsSupportActionLogSummary?.required?.includes(
    "retry_guidance_entries",
  ) ||
  !billingSupportTicketsSupportActionLogSummary?.required?.includes(
    "retry_allowed_entries",
  ) ||
  !billingSupportTicketsSupportActionLogSummary?.required?.includes(
    "redacted_secret_entries",
  ) ||
  !billingSupportTicketsSupportActionLogSummary?.required?.includes(
    "clean_secret_entries",
  ) ||
  !billingSupportTicketsSupportActionLogCloseoutAction?.required?.includes(
    "request_body",
  ) ||
  !billingSupportTicketsSupportActionLogCloseoutAction?.required?.includes(
    "next_operator_step",
  ) ||
  !billingSupportTicketsSupportActionLogCloseoutActionAction?.enum?.includes(
    "close_ticket",
  ) ||
  !billingSupportTicketsSupportActionLogCloseoutActionAction?.enum?.includes(
    "attach_evidence",
  )
) {
  failures.push(
    "/api/billing/support-tickets support-action-log should document closeout readiness, retry guidance filters, redaction filters, and closeout actions for support operators",
  );
}

if (
  !billingSupportTicketsLimitReadinessReviewSchema?.properties?.object?.enum?.includes(
    "billing_support_action_log_limit_readiness_review_pack",
  ) ||
  !billingSupportTicketsLimitReadinessReviewSchema.required?.includes(
    "review_items",
  ) ||
  !billingSupportTicketsLimitReadinessReviewSchema.required.includes(
    "remediation_request_pack",
  ) ||
  !billingSupportTicketsLimitReadinessReviewSchema.required.includes(
    "closeout_request_pack",
  ) ||
  !billingSupportTicketsLimitReadinessReviewSummary?.required?.includes(
    "review_required_entries",
  ) ||
  !billingSupportTicketsLimitReadinessReviewSummary.required.includes(
    "needs_remediation_entries",
  ) ||
  !billingSupportTicketsLimitReadinessReviewSummary.required.includes(
    "unique_risk_codes",
  ) ||
  !billingSupportTicketsLimitReadinessReviewItem?.required?.includes(
    "key_limit_summary",
  ) ||
  !billingSupportTicketsLimitReadinessReviewItem.required.includes(
    "key_limit_support",
  ) ||
  !billingSupportTicketsLimitReadinessReviewItem.required.includes(
    "support_closeout_recommendation",
  ) ||
  !billingSupportTicketsLimitReadinessReviewItem.required.includes(
    "operator_decision",
  ) ||
  !billingSupportTicketsLimitReadinessReviewItem.required.includes(
    "closeout_verification",
  ) ||
  !billingSupportTicketsLimitReadinessReviewItemSummary?.required?.includes(
    "unlimited_active_keys",
  ) ||
  !billingSupportTicketsLimitReadinessReviewItemSummary.required.includes(
    "exhausted_budget_keys",
  ) ||
  !billingSupportTicketsLimitReadinessReviewItemSummary.required.includes(
    "byok_excluded_from_limits",
  ) ||
  !billingSupportTicketsLimitReadinessReviewItemSupport?.required?.includes(
    "risk_codes",
  ) ||
  !billingSupportTicketsLimitReadinessReviewDecision?.enum?.includes(
    "attach_readiness_receipt_and_close",
  ) ||
  !billingSupportTicketsLimitReadinessReviewDecision.enum.includes(
    "review_budget_rpm_byok_controls",
  ) ||
  !billingSupportTicketsLimitReadinessReviewCloseoutVerification?.properties?.object?.enum?.includes(
    "billing_support_action_log_limit_readiness_closeout_verification",
  ) ||
  !billingSupportTicketsLimitReadinessReviewCloseoutVerification.required?.includes(
    "ready_for_external_close",
  ) ||
  !billingSupportTicketsLimitReadinessReviewCloseoutVerification.required.includes(
    "external_ticket_action",
  ) ||
  !billingSupportTicketsLimitReadinessReviewCloseoutVerification.required.includes(
    "remediation_preview_href",
  ) ||
  !billingSupportTicketsLimitReadinessReviewCloseoutVerification.required.includes(
    "closeout_request_body",
  ) ||
  !billingSupportTicketsLimitReadinessReviewCloseoutVerificationAction?.enum?.includes(
    "attach_readiness_receipt_and_close",
  ) ||
  !billingSupportTicketsLimitReadinessReviewCloseoutVerificationAction.enum.includes(
    "open_remediation_review",
  ) ||
  !billingSupportTicketsLimitReadinessReviewCloseoutVerificationStatus?.enum?.includes(
    "close_ready",
  ) ||
  !billingSupportTicketsLimitReadinessReviewCloseoutVerificationStatus.enum.includes(
    "review_required",
  ) ||
  !billingSupportTicketsLimitReadinessReviewRemediationPack?.required?.includes(
    "dry_run_request_template",
  ) ||
  !billingSupportTicketsLimitReadinessReviewRemediationPack.required.includes(
    "reviewed_apply_request_template",
  ) ||
  !billingSupportTicketsLimitReadinessReviewRemediationPack.required.includes(
    "audit_verification_request",
  ) ||
  !billingSupportTicketsLimitReadinessReviewDryRunValue?.enum?.includes(true) ||
  !billingSupportTicketsLimitReadinessReviewDryRunBody?.properties?.support_action?.enum?.includes(
    "api_key_limit_readiness_review",
  ) ||
  !billingSupportTicketsLimitReadinessReviewDryRunBody?.properties?.patch_requests_source?.enum?.includes(
    "preview.patch_requests",
  ) ||
  !billingSupportTicketsLimitReadinessReviewApplyDryRunValue?.enum?.includes(
    false,
  ) ||
  !billingSupportTicketsLimitReadinessReviewApplyApproval?.properties?.approved_patch_ids_source?.enum?.includes(
    "preview.patch_requests[].id",
  ) ||
  !billingSupportTicketsLimitReadinessReviewRequestPack?.required?.includes(
    "remediation_preview_request",
  ) ||
  !billingSupportTicketsLimitReadinessReviewRequestPack.required.includes(
    "closeout_batch_request",
  ) ||
  !billingSupportTicketsLimitReadinessReviewPreviewRequest?.required?.includes(
    "expected_fields",
  ) ||
  !billingSupportTicketsLimitReadinessReviewBatchRequest?.required?.includes(
    "body_template",
  ) ||
  !billingSupportTicketsLimitReadinessReviewBatchBody?.properties?.action?.enum?.includes(
    "apply_closeout_batch",
  ) ||
  !billingSupportTicketsLimitReadinessReviewBatchBody?.properties?.support_action?.enum?.includes(
    "api_key_limit_readiness_review",
  )
) {
  failures.push(
    "/api/billing/support-tickets support-action-log-limit-readiness-review should document clear versus review_required API key limit receipts, per-row closeout verification, remediation preview requests, and closeout batch bodies",
  );
}

if (
  !billingSupportTicketsRedactionReviewSchema?.properties?.object?.enum?.includes(
    "billing_support_action_log_redaction_review_pack",
  ) ||
  !billingSupportTicketsRedactionReviewSchema.required?.includes(
    "review_items",
  ) ||
  !billingSupportTicketsRedactionReviewSchema.required.includes(
    "closeout_batch_request",
  ) ||
  !billingSupportTicketsRedactionReviewSchema.required.includes(
    "post_batch_handoff",
  ) ||
  !billingSupportTicketsRedactionReviewSchema?.properties?.export_hrefs?.required?.includes(
    "closeout_batch",
  ) ||
  !billingSupportTicketsRedactionReviewSummary?.required?.includes(
    "redacted_entries",
  ) ||
  !billingSupportTicketsRedactionReviewSummary.required.includes(
    "unique_redacted_field_paths",
  ) ||
  !billingSupportTicketsRedactionReviewSummary.required.includes(
    "production_launch_ready_entries",
  ) ||
  !billingSupportTicketsRedactionReviewSummary.required.includes(
    "production_launch_blocked_entries",
  ) ||
  !billingSupportTicketsRedactionReviewItem?.required?.includes(
    "closeout_request_body",
  ) ||
  !billingSupportTicketsRedactionReviewItem.required.includes(
    "operator_decision",
  ) ||
  !billingSupportTicketsRedactionReviewItem.required.includes(
    "redacted_field_paths",
  ) ||
  !billingSupportTicketsRedactionReviewItem.required.includes(
    "production_launch_evidence",
  ) ||
  !billingSupportTicketsRedactionReviewProductionLaunch?.required?.includes(
    "required_evidence_hrefs",
  ) ||
  !billingSupportTicketsRedactionReviewProductionLaunchStatus?.enum?.includes(
    "ready_for_launch",
  ) ||
  !billingSupportTicketsRedactionReviewProductionLaunchStatus.enum.includes(
    "not_ready_for_launch",
  ) ||
  !billingSupportTicketsRedactionReviewDecision?.enum?.includes(
    "close_ticket",
  ) ||
  !billingSupportTicketsRedactionReviewDecision.enum.includes(
    "attach_audit_verification",
  ) ||
  !billingSupportTicketsRedactionReviewDecision.enum.includes(
    "review_clean_receipt",
  ) ||
  !billingSupportTicketsRedactionReviewBatchRequest?.required?.includes(
    "body_template",
  ) ||
  !billingSupportTicketsRedactionReviewBatchRequest.required.includes(
    "required_followup_export_hrefs",
  ) ||
  !billingSupportTicketsRedactionReviewBatchRequest.required.includes(
    "post_batch_reconciliation_expectation",
  ) ||
  !billingSupportTicketsRedactionReviewPostBatchExpectation?.properties?.object?.enum?.includes(
    "billing_support_action_log_redaction_review_post_batch_reconciliation_expectation",
  ) ||
  !billingSupportTicketsRedactionReviewPostBatchExpectation.required?.includes(
    "expected_close_ready_count",
  ) ||
  !billingSupportTicketsRedactionReviewPostBatchExpectation.required.includes(
    "expected_replay_blocked_count",
  ) ||
  !billingSupportTicketsRedactionReviewPostBatchExpectation.required.includes(
    "verification_href",
  ) ||
  !billingSupportTicketsRedactionReviewPostBatchHandoff?.required?.includes(
    "handoff_text",
  ) ||
  !billingSupportTicketsRedactionReviewPostBatchHandoff.required.includes(
    "verification_href",
  ) ||
  !billingSupportTicketsRedactionReviewPostBatchHandoff.required.includes(
    "verification_request",
  ) ||
  !billingSupportTicketsRedactionReviewPostBatchHandoff.required.includes(
    "verification_gate",
  ) ||
  !billingSupportTicketsRedactionReviewPostBatchVerificationRequest?.required?.includes(
    "expected_summary",
  ) ||
  !billingSupportTicketsRedactionReviewPostBatchExpectedSummary?.required?.includes(
    "close_ready",
  ) ||
  !billingSupportTicketsRedactionReviewPostBatchExpectedSummary.required.includes(
    "blocked_needs_replay",
  ) ||
  !billingSupportTicketsRedactionReviewPostBatchExpectedSummary.required.includes(
    "evidence_attachment_required",
  ) ||
  !billingSupportTicketsRedactionReviewPostBatchExpectedSummary.required.includes(
    "audit_attachment_required",
  ) ||
  !billingSupportTicketsRedactionReviewPostBatchVerificationGate?.properties?.object?.enum?.includes(
    "billing_support_action_log_redaction_review_post_batch_verification_gate",
  ) ||
  !billingSupportTicketsRedactionReviewPostBatchVerificationGate.required?.includes(
    "pass_condition",
  ) ||
  !billingSupportTicketsRedactionReviewPostBatchVerificationGate.required.includes(
    "required_summary_match",
  ) ||
  !billingSupportTicketsRedactionReviewPostBatchVerificationGate.required.includes(
    "failure_conditions",
  ) ||
  !billingSupportTicketsRedactionReviewPostBatchVerificationGate.required.includes(
    "passed_status",
  ) ||
  !billingSupportTicketsRedactionReviewPostBatchVerificationGate.required.includes(
    "failed_status",
  ) ||
  !billingSupportTicketsRedactionReviewPostBatchVerificationGate.properties?.pass_condition?.enum?.includes(
    "summary_matches_expected_zero_blockers",
  ) ||
  !billingSupportTicketsRedactionReviewPostBatchGateSummaryMatch?.required?.includes(
    "close_ready",
  ) ||
  !billingSupportTicketsRedactionReviewPostBatchGateSummaryMatch.required.includes(
    "blocked_needs_replay",
  ) ||
  !billingSupportTicketsRedactionReviewBatchBody?.properties?.action?.enum?.includes(
    "apply_closeout_batch",
  ) ||
  !billingSupportTicketsRedactionReviewBatchBody?.properties?.batch_lead_decision?.enum?.includes(
    "close_ready",
  )
) {
  failures.push(
    "/api/billing/support-tickets support-action-log-redaction-review should document operator decisions, closeout request bodies, redacted field evidence, batch closeout requests, and service-generated post-batch handoff evidence",
  );
}

if (
  !billingSupportTicketsProductionLaunchReviewSchema?.properties?.object?.enum?.includes(
    "billing_support_action_log_production_launch_review_pack",
  ) ||
  !billingSupportTicketsProductionLaunchReviewSchema.required?.includes(
    "operator_followup",
  ) ||
  !billingSupportTicketsProductionLaunchReviewSummary?.required?.includes(
    "ready_for_launch_entries",
  ) ||
  !billingSupportTicketsProductionLaunchReviewSummary.required.includes(
    "not_ready_for_launch_entries",
  ) ||
  !billingSupportTicketsProductionLaunchReviewSummary.required.includes(
    "redacted_secret_blockers",
  ) ||
  !billingSupportTicketsProductionLaunchReviewItem?.required?.includes(
    "production_launch_status",
  ) ||
  !billingSupportTicketsProductionLaunchReviewItem.required.includes(
    "launch_evidence_allowed",
  ) ||
  !billingSupportTicketsProductionLaunchReviewItem.required.includes(
    "closeout_request_body",
  ) ||
  !billingSupportTicketsProductionLaunchReviewItem.required.includes(
    "closeout_reconciliation_href",
  ) ||
  !billingSupportTicketsProductionLaunchReviewDecision?.enum?.includes(
    "attach_launch_evidence",
  ) ||
  !billingSupportTicketsProductionLaunchReviewDecision.enum.includes(
    "rerun_authenticated_smoke",
  ) ||
  !billingSupportTicketsProductionLaunchReviewFollowup?.required?.includes(
    "ready_to_attach_action_log_ids",
  ) ||
  !billingSupportTicketsProductionLaunchReviewFollowup.required.includes(
    "blocked_action_log_ids",
  ) ||
  !billingSupportTicketsProductionLaunchReviewFollowup.required.includes(
    "redaction_review_href",
  )
) {
  failures.push(
    "/api/billing/support-tickets support-action-log-production-launch-review should document launch summary, attach/rerun operator decisions, and ready/blocked followup queues",
  );
}

if (
  !billingSupportTicketsRedactionReviewCloseoutBatchExportSchema?.properties?.object?.enum?.includes(
    "billing_support_action_log_redaction_review_closeout_batch_export",
  ) ||
  !billingSupportTicketsRedactionReviewCloseoutBatchExportSchema.required?.includes(
    "closeout_batch_request",
  ) ||
  !billingSupportTicketsRedactionReviewCloseoutBatchExportSchema.required.includes(
    "source_redaction_review_href",
  ) ||
  !billingSupportTicketsRedactionReviewCloseoutBatchExportSchema.required.includes(
    "post_batch_handoff",
  ) ||
  !billingSupportTicketsRedactionReviewCloseoutBatchExportSummary?.required?.includes(
    "expected_close_ready_count",
  ) ||
  !billingSupportTicketsRedactionReviewCloseoutBatchExportSummary.required.includes(
    "expected_replay_blocked_count",
  ) ||
  !billingSupportTicketsRedactionReviewCloseoutBatchExportRequest?.required?.includes(
    "post_batch_reconciliation_expectation",
  ) ||
  !billingSupportTicketsRedactionReviewCloseoutBatchExportHandoff?.properties?.object?.enum?.includes(
    "billing_support_action_log_redaction_review_post_batch_handoff",
  ) ||
  !billingSupportTicketsRedactionReviewCloseoutBatchExportHandoff.required?.includes(
    "handoff_text",
  ) ||
  !billingSupportTicketsRedactionReviewCloseoutBatchExportHandoff.required.includes(
    "verification_href",
  ) ||
  !billingSupportTicketsRedactionReviewCloseoutBatchExportHandoff.required.includes(
    "verification_request",
  ) ||
  !billingSupportTicketsRedactionReviewCloseoutBatchExportHandoff.required.includes(
    "verification_gate",
  ) ||
  !billingSupportTicketsRedactionReviewCloseoutBatchVerificationRequest?.required?.includes(
    "expected_summary",
  ) ||
  !billingSupportTicketsRedactionReviewCloseoutBatchExpectedSummary?.required?.includes(
    "close_ready",
  ) ||
  !billingSupportTicketsRedactionReviewCloseoutBatchExpectedSummary.required.includes(
    "blocked_needs_replay",
  ) ||
  !billingSupportTicketsRedactionReviewCloseoutBatchExpectedSummary.required.includes(
    "evidence_attachment_required",
  ) ||
  !billingSupportTicketsRedactionReviewCloseoutBatchExpectedSummary.required.includes(
    "audit_attachment_required",
  ) ||
  !billingSupportTicketsRedactionReviewCloseoutBatchVerificationGate?.properties?.object?.enum?.includes(
    "billing_support_action_log_redaction_review_post_batch_verification_gate",
  ) ||
  !billingSupportTicketsRedactionReviewCloseoutBatchVerificationGate.required?.includes(
    "pass_condition",
  ) ||
  !billingSupportTicketsRedactionReviewCloseoutBatchVerificationGate.required.includes(
    "required_summary_match",
  ) ||
  !billingSupportTicketsRedactionReviewCloseoutBatchVerificationGate.required.includes(
    "failure_conditions",
  ) ||
  !billingSupportTicketsRedactionReviewCloseoutBatchVerificationGate.required.includes(
    "passed_status",
  ) ||
  !billingSupportTicketsRedactionReviewCloseoutBatchVerificationGate.required.includes(
    "failed_status",
  ) ||
  !billingSupportTicketsRedactionReviewCloseoutBatchVerificationGate.properties?.pass_condition?.enum?.includes(
    "summary_matches_expected_zero_blockers",
  ) ||
  !billingSupportTicketsRedactionReviewCloseoutBatchGateSummaryMatch?.required?.includes(
    "close_ready",
  ) ||
  !billingSupportTicketsRedactionReviewCloseoutBatchGateSummaryMatch.required.includes(
    "blocked_needs_replay",
  )
) {
  failures.push(
    "/api/billing/support-tickets support-action-log-redaction-review-closeout-batch should document direct batch request exports, post-batch reconciliation expectations, and post-batch handoff evidence",
  );
}

const billingSupportTicketsFinalHandoffSchema = (
  billingSupportTicketsContent[
    "application/vnd.ai-gateway.support-ticket-final-handoff+json"
  ] as { schema?: OpenApiSchemaProbe } | undefined
)?.schema;
const billingSupportTicketsFinalHandoffSummary =
  billingSupportTicketsFinalHandoffSchema?.properties?.summary as
    | OpenApiSchemaProbe
    | undefined;
const billingSupportTicketsFinalHandoffItem = (
  billingSupportTicketsFinalHandoffSchema?.properties?.all_handoffs as
    | OpenApiSchemaProbe
    | undefined
)?.items as OpenApiSchemaProbe | undefined;
const billingSupportTicketsFinalDecision = billingSupportTicketsFinalHandoffItem
  ?.properties?.final_ticket_decision as OpenApiSchemaProbe | undefined;
const billingSupportTicketsFinalHandoffInstruction =
  billingSupportTicketsFinalHandoffItem?.properties?.final_handoff as
    | OpenApiSchemaProbe
    | undefined;
const billingSupportTicketsFinalHandoffApplyRequest =
  billingSupportTicketsFinalHandoffItem?.properties
    ?.ticket_state_apply_request as OpenApiSchemaProbe | undefined;

if (
  !billingSupportTicketsFormatParam?.description?.includes(
    "support-ticket-final-handoff",
  ) ||
  !billingSupportTicketsFormatParam.description.includes(
    "repair_prefill_request",
  ) ||
  !billingSupportTicketsFinalHandoffSchema?.required?.includes(
    "blocked_repair_prefills",
  ) ||
  !billingSupportTicketsFinalHandoffSchema.required.includes(
    "next_heartbeat_input",
  ) ||
  !billingSupportTicketsFinalHandoffSummary?.required?.includes(
    "repair_required_items",
  ) ||
  !billingSupportTicketsFinalDecision?.enum?.includes("close_ticket") ||
  !billingSupportTicketsFinalDecision.enum.includes("hold_ticket") ||
  !billingSupportTicketsFinalDecision.enum.includes(
    "repair_blocked_receipts",
  ) ||
  !billingSupportTicketsFinalHandoffItem?.required?.includes(
    "repair_prefill_request",
  ) ||
  !billingSupportTicketsFinalHandoffItem.required.includes(
    "ticket_state_apply_request",
  ) ||
  !billingSupportTicketsFinalHandoffApplyRequest?.description?.includes(
    "apply_support_ticket_final_handoff",
  ) ||
  !billingSupportTicketsFinalHandoffInstruction?.required?.includes(
    "ticket_action",
  )
) {
  failures.push(
    "/api/billing/support-tickets should document support-ticket-final-handoff with close/hold decisions, blocked receipt repair prefills, and final ticket-state apply request bodies",
  );
}

const billingSupportTicketsSupportCloseoutLogSchema = (
  billingSupportTicketsContent[
    "application/vnd.ai-gateway.support-closeout-log+json"
  ] as { schema?: OpenApiSchemaProbe } | undefined
)?.schema;
const billingSupportTicketsFinalTimelineSchema = (
  billingSupportTicketsContent[
    "application/vnd.ai-gateway.support-ticket-final-timeline+json"
  ] as { schema?: OpenApiSchemaProbe } | undefined
)?.schema;
const billingSupportTicketsFinalTimelineAttachmentPackSchema = (
  billingSupportTicketsContent[
    "application/vnd.ai-gateway.support-ticket-final-timeline-attachment-pack+json"
  ] as { schema?: OpenApiSchemaProbe } | undefined
)?.schema;
const billingSupportTicketsFinalAuditPackSchema = (
  billingSupportTicketsContent[
    "application/vnd.ai-gateway.support-ticket-final-audit-pack+json"
  ] as { schema?: OpenApiSchemaProbe } | undefined
)?.schema;
const billingSupportTicketsFinalTimelineSummary =
  billingSupportTicketsFinalTimelineSchema?.properties?.summary as
    | OpenApiSchemaProbe
    | undefined;
const billingSupportTicketsFinalTimelineFilters =
  billingSupportTicketsFinalTimelineSchema?.properties?.filters as
    | OpenApiSchemaProbe
    | undefined;
const billingSupportTicketsFinalTimelineDrilldown =
  billingSupportTicketsFinalTimelineSchema?.properties?.drilldown_views as
    | OpenApiSchemaProbe
    | undefined;
const billingSupportTicketsFinalTimelineEntry = (
  billingSupportTicketsFinalTimelineSchema?.properties?.timeline_events as
    | OpenApiSchemaProbe
    | undefined
)?.items as OpenApiSchemaProbe | undefined;
const billingSupportTicketsFinalTimelinePhase =
  billingSupportTicketsFinalTimelineEntry?.properties?.phase as
    | OpenApiSchemaProbe
    | undefined;

if (
  !billingSupportTicketsFormatParam?.description?.includes(
    "support-ticket-final-timeline",
  ) ||
  !billingSupportTicketsFinalTimelineSchema?.required?.includes(
    "timeline_events",
  ) ||
  !billingSupportTicketsFinalTimelineSchema.required.includes(
    "drilldown_views",
  ) ||
  !billingSupportTicketsFinalTimelineSchema.required.includes("filters") ||
  !billingSupportTicketsFinalTimelineFilters?.required?.includes(
    "final_handoff_receipt_id",
  ) ||
  !billingSupportTicketsFinalTimelineFilters.required.includes(
    "final_ticket_state",
  ) ||
  !billingSupportTicketsFinalTimelineFilters.required.includes(
    "final_ticket_decision",
  ) ||
  !billingSupportTicketsFinalTimelineDrilldown?.required?.includes(
    "closed_tickets_href",
  ) ||
  !billingSupportTicketsFinalTimelineDrilldown.required.includes(
    "receipt_hrefs",
  ) ||
  !JSON.stringify(
    billingSupportTicketsFinalTimelineDrilldown.properties?.receipt_hrefs,
  ).includes("event_count") ||
  !JSON.stringify(
    billingSupportTicketsFinalTimelineDrilldown.properties?.receipt_hrefs,
  ).includes("attachment_pack_href") ||
  !billingSupportTicketsFinalTimelineSummary?.required?.includes(
    "final_apply_events",
  ) ||
  !billingSupportTicketsFinalTimelineSummary.required.includes(
    "unique_final_handoff_receipts",
  ) ||
  !billingSupportTicketsFinalTimelineEntry?.required?.includes(
    "source_closeout_log_entry_ids",
  ) ||
  !billingSupportTicketsFinalTimelineEntry.required.includes(
    "final_handoff_receipt_id",
  ) ||
  !billingSupportTicketsFinalTimelinePhase?.enum?.includes(
    "final_apply_recorded",
  ) ||
  !billingSupportTicketsFinalTimelinePhase.enum.includes(
    "replay_handoff_recorded",
  )
) {
  failures.push(
    "/api/billing/support-tickets should document support-ticket-final-timeline with final apply events, replay handoff events, final receipt ids, and source closeout-log evidence",
  );
}
const billingSupportTicketsFinalTimelineAttachmentPackSummary =
  billingSupportTicketsFinalTimelineAttachmentPackSchema?.properties
    ?.summary as OpenApiSchemaProbe | undefined;
const billingSupportTicketsFinalTimelineAttachmentPackEntryPoints =
  billingSupportTicketsFinalTimelineAttachmentPackSchema?.properties
    ?.entrypoints as OpenApiSchemaProbe | undefined;
const billingSupportTicketsFinalTimelineAttachmentPackAttachments = (
  billingSupportTicketsFinalTimelineAttachmentPackSchema?.properties
    ?.attachments as OpenApiSchemaProbe | undefined
)?.items as OpenApiSchemaProbe | undefined;
const billingSupportTicketsFinalTimelineAttachmentPackCoverageRequest =
  billingSupportTicketsFinalTimelineAttachmentPackSchema?.properties
    ?.coverage_verification_request as OpenApiSchemaProbe | undefined;

if (
  !billingSupportTicketsFormatParam?.description?.includes(
    "support-ticket-final-timeline-attachment-pack",
  ) ||
  !billingSupportTicketsFinalTimelineAttachmentPackSchema?.required?.includes(
    "attachments",
  ) ||
  !billingSupportTicketsFinalTimelineAttachmentPackSchema.required.includes(
    "timeline_events",
  ) ||
  !billingSupportTicketsFinalTimelineAttachmentPackSchema.required.includes(
    "coverage_verification_request",
  ) ||
  !billingSupportTicketsFinalTimelineAttachmentPackSummary?.required?.includes(
    "final_handoff_receipt_id",
  ) ||
  !billingSupportTicketsFinalTimelineAttachmentPackSummary.required.includes(
    "attachment_count",
  ) ||
  !billingSupportTicketsFinalTimelineAttachmentPackEntryPoints?.required?.includes(
    "attachment_pack_markdown_href",
  ) ||
  !billingSupportTicketsFinalTimelineAttachmentPackEntryPoints.required.includes(
    "attachment_pack_csv_href",
  ) ||
  !billingSupportTicketsFinalTimelineAttachmentPackAttachments?.required?.includes(
    "media_type",
  ) ||
  !billingSupportTicketsFinalTimelineAttachmentPackAttachments.required.includes(
    "required_for_closeout",
  ) ||
  !JSON.stringify(
    billingSupportTicketsFinalTimelineAttachmentPackCoverageRequest,
  ).includes("record_final_timeline_attachment_coverage")
) {
  failures.push(
    "/api/billing/support-tickets should document support-ticket-final-timeline-attachment-pack with receipt-scoped attachments, entrypoints, coverage verification request, and closeout evidence",
  );
}

const billingSupportTicketsFinalAuditPackSummary =
  billingSupportTicketsFinalAuditPackSchema?.properties?.summary as
    | OpenApiSchemaProbe
    | undefined;
const billingSupportTicketsFinalAuditPackEntryPoints =
  billingSupportTicketsFinalAuditPackSchema?.properties?.entrypoints as
    | OpenApiSchemaProbe
    | undefined;
const billingSupportTicketsFinalAuditPackTicketClosureGate =
  billingSupportTicketsFinalAuditPackSchema?.properties?.ticket_closure_gate as
    | OpenApiSchemaProbe
    | undefined;
const billingSupportTicketsFinalAuditPackExternalBulkGate =
  billingSupportTicketsFinalAuditPackSchema?.properties
    ?.external_ticket_bulk_handoff_result_gate as
    | OpenApiSchemaProbe
    | undefined;
const billingSupportTicketsFinalAuditPackExternalBulkGateStatus =
  billingSupportTicketsFinalAuditPackExternalBulkGate?.properties
    ?.gate_status as OpenApiSchemaProbe | undefined;
const billingSupportTicketsFinalAuditPackTicketClosureGateStatus =
  billingSupportTicketsFinalAuditPackTicketClosureGate?.properties
    ?.gate_status as OpenApiSchemaProbe | undefined;
const billingSupportTicketsFinalAuditPackTicketClosureGateFailedConditions = (
  billingSupportTicketsFinalAuditPackTicketClosureGate?.properties
    ?.failed_conditions as OpenApiSchemaProbe | undefined
)?.items as OpenApiSchemaProbe | undefined;
const billingSupportTicketsFinalAuditPackTicketClosureApplyRequest =
  billingSupportTicketsFinalAuditPackSchema?.properties
    ?.ticket_closure_gate_apply_request as OpenApiSchemaProbe | undefined;
const billingSupportTicketsFinalAuditPackTicketClosureApplyRequestBody =
  billingSupportTicketsFinalAuditPackTicketClosureApplyRequest?.properties
    ?.body as OpenApiSchemaProbe | undefined;
const billingSupportTicketsFinalAuditPackTicketClosureApplyRequestBodyAction =
  billingSupportTicketsFinalAuditPackTicketClosureApplyRequestBody?.properties
    ?.action as OpenApiSchemaProbe | undefined;
const billingSupportTicketsFinalAuditPackTicketClosureApplyExpectedStatus =
  billingSupportTicketsFinalAuditPackTicketClosureApplyRequest?.properties
    ?.expected_receipt_status as OpenApiSchemaProbe | undefined;
const billingSupportTicketsFinalAuditPackItem = (
  billingSupportTicketsFinalAuditPackSchema?.properties?.audit_items as
    | OpenApiSchemaProbe
    | undefined
)?.items as OpenApiSchemaProbe | undefined;
const billingSupportTicketsFinalAuditPackCoverageStatus =
  billingSupportTicketsFinalAuditPackItem?.properties?.coverage_status as
    | OpenApiSchemaProbe
    | undefined;
const billingSupportTicketsFinalAuditPackOperatorDecision =
  billingSupportTicketsFinalAuditPackItem?.properties?.operator_decision as
    | OpenApiSchemaProbe
    | undefined;

if (
  !billingSupportTicketsFormatParam?.description?.includes(
    "support-ticket-final-audit-pack",
  ) ||
  !billingSupportTicketsFormatParam.description.includes("coverage_status") ||
  !billingSupportTicketsFormatParam.description.includes("operator_decision") ||
  !billingSupportTicketsFinalAuditPackSchema?.required?.includes(
    "audit_items",
  ) ||
  !billingSupportTicketsFinalAuditPackSchema.required.includes(
    "next_heartbeat_input",
  ) ||
  !billingSupportTicketsFinalAuditPackSchema.required.includes(
    "ticket_closure_gate",
  ) ||
  !billingSupportTicketsFinalAuditPackSchema.required.includes(
    "ticket_closure_gate_apply_request",
  ) ||
  !billingSupportTicketsFinalAuditPackSchema.required.includes(
    "external_ticket_bulk_handoff_result_gate",
  ) ||
  !billingSupportTicketsFinalAuditPackExternalBulkGate?.required?.includes(
    "closeout_log_href",
  ) ||
  !billingSupportTicketsFinalAuditPackExternalBulkGate.required.includes(
    "blocked_result_entries",
  ) ||
  !billingSupportTicketsFinalAuditPackExternalBulkGate.required.includes(
    "repair_required_entries",
  ) ||
  !billingSupportTicketsFinalAuditPackExternalBulkGateStatus?.enum?.includes(
    "ready_to_close",
  ) ||
  !billingSupportTicketsFinalAuditPackExternalBulkGateStatus.enum.includes(
    "hold_open",
  ) ||
  !billingSupportTicketsFinalAuditPackExternalBulkGateStatus.enum.includes(
    "repair_required",
  ) ||
  !billingSupportTicketsFinalAuditPackTicketClosureGate?.required?.includes(
    "gate_status",
  ) ||
  !billingSupportTicketsFinalAuditPackTicketClosureGate.required.includes(
    "close_allowed",
  ) ||
  !billingSupportTicketsFinalAuditPackTicketClosureGate.required.includes(
    "failed_conditions",
  ) ||
  !billingSupportTicketsFinalAuditPackTicketClosureGate.required.includes(
    "recommended_final_ticket_state",
  ) ||
  !billingSupportTicketsFinalAuditPackTicketClosureGateStatus?.enum?.includes(
    "ready_to_close",
  ) ||
  !billingSupportTicketsFinalAuditPackTicketClosureGateStatus.enum.includes(
    "coverage_required",
  ) ||
  !billingSupportTicketsFinalAuditPackTicketClosureGateStatus.enum.includes(
    "repair_required",
  ) ||
  !billingSupportTicketsFinalAuditPackTicketClosureGateFailedConditions?.enum?.includes(
    "missing_attachment_coverage",
  ) ||
  !billingSupportTicketsFinalAuditPackTicketClosureGateFailedConditions.enum.includes(
    "blocked_final_receipts_present",
  ) ||
  !billingSupportTicketsFinalAuditPackTicketClosureGateFailedConditions.enum.includes(
    "external_ticket_bulk_results_blocked",
  ) ||
  !billingSupportTicketsFinalAuditPackTicketClosureGateFailedConditions.enum.includes(
    "external_ticket_bulk_results_missing",
  ) ||
  !billingSupportTicketsFinalAuditPackTicketClosureApplyRequest?.required?.includes(
    "body",
  ) ||
  !billingSupportTicketsFinalAuditPackTicketClosureApplyRequest.required.includes(
    "expected_receipt_status",
  ) ||
  !billingSupportTicketsFinalAuditPackTicketClosureApplyExpectedStatus?.enum?.includes(
    "recorded",
  ) ||
  !billingSupportTicketsFinalAuditPackTicketClosureApplyExpectedStatus.enum.includes(
    "blocked",
  ) ||
  !billingSupportTicketsFinalAuditPackTicketClosureApplyRequestBodyAction?.enum?.includes(
    "apply_support_ticket_final_audit_gate",
  ) ||
  !billingSupportTicketsFinalAuditPackSummary?.required?.includes(
    "close_ready_receipts",
  ) ||
  !billingSupportTicketsFinalAuditPackSummary.required.includes(
    "missing_coverage_receipts",
  ) ||
  !billingSupportTicketsFinalAuditPackSummary.required.includes(
    "external_ticket_bulk_result_entries",
  ) ||
  !billingSupportTicketsFinalAuditPackSummary.required.includes(
    "external_ticket_bulk_blocked_entries",
  ) ||
  !billingSupportTicketsFinalAuditPackEntryPoints?.required?.includes(
    "support_ticket_final_audit_pack_csv_href",
  ) ||
  !billingSupportTicketsFinalAuditPackItem?.required?.includes(
    "final_handoff_receipt_id",
  ) ||
  !billingSupportTicketsFinalAuditPackItem.required.includes(
    "attachment_pack_hrefs",
  ) ||
  !billingSupportTicketsFinalAuditPackItem.required.includes(
    "coverage_receipt_hrefs",
  ) ||
  !billingSupportTicketsFinalAuditPackCoverageStatus?.enum?.includes(
    "verified",
  ) ||
  !billingSupportTicketsFinalAuditPackCoverageStatus.enum.includes("missing") ||
  !billingSupportTicketsFinalAuditPackOperatorDecision?.enum?.includes(
    "attach_coverage_and_close_ticket",
  ) ||
  !billingSupportTicketsFinalAuditPackOperatorDecision.enum.includes(
    "record_attachment_coverage",
  )
) {
  failures.push(
    "/api/billing/support-tickets should document support-ticket-final-audit-pack with receipt-level timeline evidence, external-ticket bulk result gate, coverage status, operator decisions, and closeout readiness",
  );
}

const supportTicketAttachmentCoverageReceiptObject =
  billingSupportTicketsPostAttachmentCoverageReceiptSchema?.properties
    ?.object as { enum?: string[] } | undefined;
const supportTicketAttachmentCoverageReceiptAction =
  billingSupportTicketsPostAttachmentCoverageReceiptSchema?.properties
    ?.action as { enum?: string[] } | undefined;
const supportTicketAttachmentCoverageBlockedObject =
  billingSupportTicketsPostBlockedAttachmentCoverageReceiptSchema?.properties
    ?.object as { enum?: string[] } | undefined;

if (
  !supportTicketAttachmentCoverageReceiptObject?.enum?.includes(
    "billing_support_ticket_final_timeline_attachment_coverage_receipt",
  ) ||
  !supportTicketAttachmentCoverageReceiptAction?.enum?.includes(
    "record_final_timeline_attachment_coverage",
  ) ||
  !billingSupportTicketsPostAttachmentCoverageReceiptSchema?.required?.includes(
    "required_attachment_hrefs",
  ) ||
  !billingSupportTicketsPostAttachmentCoverageReceiptSchema.required.includes(
    "verified_attachment_hrefs",
  ) ||
  !billingSupportTicketsPostAttachmentCoverageReceiptSchema.required.includes(
    "missing_attachment_hrefs",
  ) ||
  !billingSupportTicketsPostAttachmentCoverageReceiptSchema.required.includes(
    "durable_closeout_log_entries",
  ) ||
  !supportTicketAttachmentCoverageBlockedObject?.enum?.includes(
    "billing_support_ticket_final_timeline_attachment_coverage_receipt",
  )
) {
  failures.push(
    "POST /api/billing/support-tickets should document record_final_timeline_attachment_coverage success and blocked receipts",
  );
}
const billingSupportTicketsSupportCloseoutLogEntry = (
  billingSupportTicketsSupportCloseoutLogSchema?.properties?.entries as
    | OpenApiSchemaProbe
    | undefined
)?.items as OpenApiSchemaProbe | undefined;
const billingSupportTicketsSupportCloseoutLogFilters =
  billingSupportTicketsSupportCloseoutLogSchema?.properties?.filters as
    | OpenApiSchemaProbe
    | undefined;
const billingSupportTicketsSupportCloseoutLogSummary =
  billingSupportTicketsSupportCloseoutLogSchema?.properties?.summary as
    | OpenApiSchemaProbe
    | undefined;
const billingSupportTicketsSupportCloseoutLogActionType =
  billingSupportTicketsSupportCloseoutLogEntry?.properties?.action_type as
    | OpenApiSchemaProbe
    | undefined;
const billingSupportTicketsSupportCloseoutLogAppliedStatus =
  billingSupportTicketsSupportCloseoutLogEntry?.properties?.applied_status as
    | OpenApiSchemaProbe
    | undefined;
const billingSupportTicketsSupportCloseoutLogReplayDecision =
  billingSupportTicketsSupportCloseoutLogEntry?.properties
    ?.replay_handoff_decision as OpenApiSchemaProbe | undefined;
const billingSupportTicketsSupportCloseoutLogFinalHandoffReceiptId =
  billingSupportTicketsSupportCloseoutLogEntry?.properties
    ?.final_handoff_receipt_id as OpenApiSchemaProbe | undefined;
const billingSupportTicketsSupportCloseoutLogFinalAuditGateReceiptId =
  billingSupportTicketsSupportCloseoutLogEntry?.properties
    ?.final_audit_gate_receipt_id as OpenApiSchemaProbe | undefined;
const billingSupportTicketsSupportCloseoutLogFinalAuditGateStatus =
  billingSupportTicketsSupportCloseoutLogEntry?.properties
    ?.final_audit_gate_status as OpenApiSchemaProbe | undefined;
const billingSupportTicketsSupportCloseoutLogTicketClosureVerification =
  billingSupportTicketsSupportCloseoutLogEntry?.properties
    ?.ticket_closure_verification as OpenApiSchemaProbe | undefined;
const billingSupportTicketsSupportCloseoutLogExternalBulkResultReceiptId =
  billingSupportTicketsSupportCloseoutLogEntry?.properties
    ?.external_ticket_bulk_handoff_result_receipt_id as
    | OpenApiSchemaProbe
    | undefined;
const billingSupportTicketsSupportCloseoutLogExternalBulkResultAction =
  billingSupportTicketsSupportCloseoutLogEntry?.properties
    ?.external_ticket_result_action as OpenApiSchemaProbe | undefined;
const billingSupportTicketsSupportCloseoutLogExternalBulkResultVerification =
  billingSupportTicketsSupportCloseoutLogEntry?.properties
    ?.external_ticket_verification_status as OpenApiSchemaProbe | undefined;
const billingSupportTicketsSupportCloseoutLogTicketClosureVerificationObject =
  billingSupportTicketsSupportCloseoutLogTicketClosureVerification?.anyOf?.find(
    (candidate) =>
      candidate.properties?.object?.enum?.includes(
        "billing.support_ticket_final_audit_gate_closure_verification",
      ),
  );
const billingSupportTicketsSupportCloseoutLogTicketClosureExternalAction =
  billingSupportTicketsSupportCloseoutLogTicketClosureVerificationObject
    ?.properties?.external_ticket_action as OpenApiSchemaProbe | undefined;
const billingSupportTicketsSupportCloseoutLogTicketClosureStatus =
  billingSupportTicketsSupportCloseoutLogTicketClosureVerificationObject
    ?.properties?.verification_status as OpenApiSchemaProbe | undefined;
const billingSupportTicketsSupportCloseoutLogExternalTicketPacket =
  billingSupportTicketsSupportCloseoutLogEntry?.properties
    ?.external_ticket_action_packet as OpenApiSchemaProbe | undefined;
const billingSupportTicketsSupportCloseoutLogExternalTicketPacketObject =
  billingSupportTicketsSupportCloseoutLogExternalTicketPacket?.anyOf?.find(
    (candidate) =>
      candidate.properties?.object?.enum?.includes(
        "billing.support_ticket_final_audit_gate_external_ticket_action_packet",
      ),
  );
const billingSupportTicketsSupportCloseoutLogExternalTicketPacketAction =
  billingSupportTicketsSupportCloseoutLogExternalTicketPacketObject?.properties
    ?.action as OpenApiSchemaProbe | undefined;
const billingSupportTicketsSupportCloseoutLogFinalTicketDecision =
  billingSupportTicketsSupportCloseoutLogEntry?.properties
    ?.final_ticket_decision as OpenApiSchemaProbe | undefined;
const billingSupportTicketsSupportCloseoutLogFinalTicketState =
  billingSupportTicketsSupportCloseoutLogEntry?.properties
    ?.final_ticket_state as OpenApiSchemaProbe | undefined;
const billingSupportTicketsSupportCloseoutLogCoverageRepair =
  billingSupportTicketsSupportCloseoutLogEntry?.properties
    ?.coverage_repair_request as OpenApiSchemaProbe | undefined;
const billingSupportTicketsSupportCloseoutLogCoverageRepairObject =
  billingSupportTicketsSupportCloseoutLogCoverageRepair?.anyOf?.find(
    (candidate) =>
      candidate.properties?.object?.enum?.includes(
        "billing_support_attachment_coverage_repair_request",
      ),
  );

if (
  !billingSupportTicketsFormatParam?.description?.includes(
    "support-closeout-log",
  ) ||
  !billingSupportTicketsAppliedStatusParam?.description?.includes("blocked") ||
  !billingSupportTicketsAppliedStatusParam.description.includes("recorded") ||
  !billingSupportTicketsReplayHandoffDecisionParam?.description?.includes(
    "close_ticket",
  ) ||
  !billingSupportTicketsReplayHandoffDecisionParam.description.includes(
    "hold_ticket",
  ) ||
  !billingSupportTicketsFinalTicketStateParam?.description?.includes(
    "closed",
  ) ||
  !billingSupportTicketsFinalTicketStateParam.description.includes(
    "held_open",
  ) ||
  !billingSupportTicketsFinalHandoffReceiptIdParam?.description?.includes(
    "final handoff apply receipt",
  ) ||
  !billingSupportTicketsFinalAuditGateReceiptIdParam?.description?.includes(
    "apply_support_ticket_final_audit_gate",
  ) ||
  !billingSupportTicketsFinalAuditGateStatusParam?.description?.includes(
    "ready_to_close",
  ) ||
  !billingSupportTicketsFinalAuditGateStatusParam.description.includes(
    "hold_open",
  ) ||
  !billingSupportTicketsFinalTicketDecisionParam?.description?.includes(
    "close_ticket",
  ) ||
  !billingSupportTicketsFinalTicketDecisionParam.description.includes(
    "hold_ticket",
  ) ||
  !billingSupportTicketsActionTypeParam?.description?.includes(
    "record_final_timeline_attachment_coverage",
  ) ||
  !billingSupportTicketsActionTypeParam.description.includes(
    "record_external_ticket_bulk_handoff_result",
  ) ||
  !billingSupportTicketsSupportCloseoutLogFilters?.required?.includes(
    "action_type",
  ) ||
  !billingSupportTicketsSupportCloseoutLogEntry?.required?.includes(
    "action_type",
  ) ||
  !billingSupportTicketsSupportCloseoutLogActionType?.type ||
  !billingSupportTicketsSupportCloseoutLogEntry?.required?.includes(
    "blocked_reasons",
  ) ||
  !billingSupportTicketsSupportCloseoutLogEntry.required.includes(
    "source_action_log",
  ) ||
  !billingSupportTicketsSupportCloseoutLogEntry.required.includes(
    "closeout_receipt_href",
  ) ||
  !billingSupportTicketsSupportCloseoutLogEntry.required.includes(
    "next_operator_step",
  ) ||
  !billingSupportTicketsSupportCloseoutLogEntry.required.includes(
    "replay_handoff_decision",
  ) ||
  !billingSupportTicketsSupportCloseoutLogEntry.required.includes(
    "final_ticket_state",
  ) ||
  !billingSupportTicketsSupportCloseoutLogEntry.required.includes(
    "final_handoff_receipt_id",
  ) ||
  !billingSupportTicketsSupportCloseoutLogEntry.required.includes(
    "final_audit_gate_receipt_id",
  ) ||
  !billingSupportTicketsSupportCloseoutLogEntry.required.includes(
    "final_audit_gate_status",
  ) ||
  !billingSupportTicketsSupportCloseoutLogEntry.required.includes(
    "ticket_closure_verification",
  ) ||
  !billingSupportTicketsSupportCloseoutLogEntry.required.includes(
    "external_ticket_action_packet",
  ) ||
  !billingSupportTicketsSupportCloseoutLogEntry.required.includes(
    "external_ticket_bulk_handoff_result_receipt_id",
  ) ||
  !billingSupportTicketsSupportCloseoutLogEntry.required.includes(
    "external_ticket_result_action",
  ) ||
  !billingSupportTicketsSupportCloseoutLogEntry.required.includes(
    "external_ticket_source_closeout_log_entry_id",
  ) ||
  !billingSupportTicketsSupportCloseoutLogEntry.required.includes(
    "external_ticket_verification_status",
  ) ||
  !billingSupportTicketsSupportCloseoutLogExternalBulkResultReceiptId?.type ||
  !billingSupportTicketsSupportCloseoutLogExternalBulkResultAction?.enum?.includes(
    "attach_receipt_and_close_ticket",
  ) ||
  !billingSupportTicketsSupportCloseoutLogExternalBulkResultAction.enum.includes(
    "repair_gate_before_close",
  ) ||
  !billingSupportTicketsSupportCloseoutLogExternalBulkResultVerification?.enum?.includes(
    "close_ready",
  ) ||
  !billingSupportTicketsSupportCloseoutLogExternalBulkResultVerification.enum.includes(
    "held_open",
  ) ||
  !billingSupportTicketsSupportCloseoutLogExternalTicketPacketObject?.required?.includes(
    "ticket_note_template",
  ) ||
  !billingSupportTicketsSupportCloseoutLogExternalTicketPacketObject.required.includes(
    "evidence_hrefs",
  ) ||
  !billingSupportTicketsSupportCloseoutLogExternalTicketPacketAction?.enum?.includes(
    "attach_receipt_and_close_ticket",
  ) ||
  !billingSupportTicketsSupportCloseoutLogEntry.required.includes(
    "final_ticket_decision",
  ) ||
  !billingSupportTicketsSupportCloseoutLogEntry.required.includes(
    "source_batch_id",
  ) ||
  !billingSupportTicketsSupportCloseoutLogEntry.required.includes(
    "source_closeout_log_entry_ids",
  ) ||
  !billingSupportTicketsSupportCloseoutLogEntry.required.includes(
    "coverage_repair_request",
  ) ||
  !billingSupportTicketsSupportCloseoutLogCoverageRepairObject?.required?.includes(
    "body",
  ) ||
  !billingSupportTicketsSupportCloseoutLogCoverageRepairObject.required.includes(
    "missing_attachment_hrefs",
  ) ||
  !billingSupportTicketsSupportCloseoutLogCoverageRepairObject.required.includes(
    "required_attachment_hrefs",
  ) ||
  !billingSupportTicketsSupportCloseoutLogCoverageRepairObject.required.includes(
    "verified_attachment_hrefs",
  ) ||
  !billingSupportTicketsSupportCloseoutLogCoverageRepairObject.required.includes(
    "next_operator_step",
  ) ||
  !JSON.stringify(
    billingSupportTicketsSupportCloseoutLogCoverageRepairObject.properties
      ?.body,
  ).includes("record_final_timeline_attachment_coverage") ||
  !billingSupportTicketsSupportCloseoutLogAppliedStatus?.enum?.includes(
    "blocked",
  ) ||
  !billingSupportTicketsSupportCloseoutLogAppliedStatus?.enum?.includes(
    "recorded",
  ) ||
  !billingSupportTicketsSupportCloseoutLogReplayDecision?.enum?.includes(
    "close_ticket",
  ) ||
  !billingSupportTicketsSupportCloseoutLogReplayDecision?.enum?.includes(
    "hold_ticket",
  ) ||
  !billingSupportTicketsSupportCloseoutLogFinalHandoffReceiptId?.type ||
  !billingSupportTicketsSupportCloseoutLogFinalAuditGateReceiptId?.type ||
  !billingSupportTicketsSupportCloseoutLogFinalAuditGateStatus?.enum?.includes(
    "ready_to_close",
  ) ||
  !billingSupportTicketsSupportCloseoutLogFinalAuditGateStatus?.enum?.includes(
    "hold_open",
  ) ||
  !billingSupportTicketsSupportCloseoutLogFinalAuditGateStatus?.enum?.includes(
    "coverage_required",
  ) ||
  !billingSupportTicketsSupportCloseoutLogFinalAuditGateStatus?.enum?.includes(
    "repair_required",
  ) ||
  !billingSupportTicketsSupportCloseoutLogTicketClosureVerificationObject?.required?.includes(
    "closeout_log_filter_href",
  ) ||
  !billingSupportTicketsSupportCloseoutLogTicketClosureVerificationObject.required.includes(
    "ready_for_external_close",
  ) ||
  !billingSupportTicketsSupportCloseoutLogTicketClosureExternalAction?.enum?.includes(
    "attach_receipt_and_close_ticket",
  ) ||
  !billingSupportTicketsSupportCloseoutLogTicketClosureExternalAction.enum.includes(
    "repair_gate_before_close",
  ) ||
  !billingSupportTicketsSupportCloseoutLogTicketClosureStatus?.enum?.includes(
    "close_ready",
  ) ||
  !billingSupportTicketsSupportCloseoutLogTicketClosureStatus.enum.includes(
    "coverage_required",
  ) ||
  !billingSupportTicketsSupportCloseoutLogFinalTicketDecision?.enum?.includes(
    "close_ticket",
  ) ||
  !billingSupportTicketsSupportCloseoutLogFinalTicketDecision?.enum?.includes(
    "hold_ticket",
  ) ||
  !billingSupportTicketsSupportCloseoutLogFinalTicketState?.enum?.includes(
    "closed",
  ) ||
  !billingSupportTicketsSupportCloseoutLogFinalTicketState?.enum?.includes(
    "held_open",
  ) ||
  !billingSupportTicketsSupportCloseoutLogFinalTicketState?.enum?.includes(
    "blocked",
  ) ||
  !billingSupportTicketsSupportCloseoutLogSummary?.required?.includes(
    "attachment_coverage_entries",
  ) ||
  !billingSupportTicketsSupportCloseoutLogSummary.required.includes(
    "attachment_coverage_recorded_entries",
  ) ||
  !billingSupportTicketsSupportCloseoutLogSummary.required.includes(
    "attachment_coverage_blocked_entries",
  ) ||
  !billingSupportTicketsSupportCloseoutLogSummary.required.includes(
    "blocked_entries",
  ) ||
  !billingSupportTicketsSupportCloseoutLogSummary.required.includes(
    "close_ticket_entries",
  ) ||
  !billingSupportTicketsSupportCloseoutLogSummary.required.includes(
    "replay_handoff_close_ticket_entries",
  ) ||
  !billingSupportTicketsSupportCloseoutLogSummary.required.includes(
    "replay_handoff_hold_ticket_entries",
  ) ||
  !billingSupportTicketsSupportCloseoutLogSummary.required.includes(
    "final_handoff_apply_entries",
  ) ||
  !billingSupportTicketsSupportCloseoutLogSummary.required.includes(
    "final_audit_gate_apply_entries",
  ) ||
  !billingSupportTicketsSupportCloseoutLogSummary.required.includes(
    "final_audit_gate_ready_to_close_entries",
  ) ||
  !billingSupportTicketsSupportCloseoutLogSummary.required.includes(
    "final_audit_gate_hold_open_entries",
  ) ||
  !billingSupportTicketsSupportCloseoutLogSummary.required.includes(
    "final_audit_gate_empty_entries",
  ) ||
  !billingSupportTicketsSupportCloseoutLogSummary.required.includes(
    "unique_final_audit_gate_receipts",
  ) ||
  !billingSupportTicketsSupportCloseoutLogSummary.required.includes(
    "external_ticket_bulk_result_entries",
  ) ||
  !billingSupportTicketsSupportCloseoutLogSummary.required.includes(
    "external_ticket_bulk_result_recorded_entries",
  ) ||
  !billingSupportTicketsSupportCloseoutLogSummary.required.includes(
    "external_ticket_bulk_result_blocked_entries",
  ) ||
  !billingSupportTicketsSupportCloseoutLogSummary.required.includes(
    "external_ticket_bulk_result_closed_entries",
  ) ||
  !billingSupportTicketsSupportCloseoutLogSummary.required.includes(
    "external_ticket_bulk_result_held_open_entries",
  ) ||
  !billingSupportTicketsSupportCloseoutLogSummary.required.includes(
    "external_ticket_bulk_result_repair_entries",
  ) ||
  !billingSupportTicketsSupportCloseoutLogSummary.required.includes(
    "unique_external_ticket_bulk_result_receipts",
  ) ||
  !billingSupportTicketsSupportCloseoutLogSummary.required.includes(
    "final_handoff_close_ticket_entries",
  ) ||
  !billingSupportTicketsSupportCloseoutLogSummary.required.includes(
    "final_handoff_hold_ticket_entries",
  ) ||
  !billingSupportTicketsSupportCloseoutLogSummary.required.includes(
    "unique_final_handoff_receipts",
  ) ||
  !billingSupportTicketsSupportCloseoutLogSummary.required.includes(
    "final_ticket_closed_entries",
  ) ||
  !billingSupportTicketsSupportCloseoutLogSummary.required.includes(
    "final_ticket_held_open_entries",
  ) ||
  !billingSupportTicketsSupportCloseoutLogSummary.required.includes(
    "final_ticket_blocked_entries",
  )
) {
  failures.push(
    "/api/billing/support-tickets support-closeout-log should document recorded/blocked closeout receipt history, action_type coverage receipt filters, replay handoff close/hold filters, final handoff receipt and decision filters, final audit gate receipt/status filters, external ticket bulk result receipt linkage, final ticket-state filters, blocked reasons, source action-log evidence, and operator next steps",
  );
}

const billingSupportTicketsSupportCloseoutReconciliationSchema = (
  billingSupportTicketsContent[
    "application/vnd.ai-gateway.support-closeout-reconciliation+json"
  ] as { schema?: OpenApiSchemaProbe } | undefined
)?.schema;
const billingSupportTicketsSupportCloseoutReconciliationEntry = (
  billingSupportTicketsSupportCloseoutReconciliationSchema?.properties
    ?.entries as OpenApiSchemaProbe | undefined
)?.items as OpenApiSchemaProbe | undefined;
const billingSupportTicketsSupportCloseoutReconciliationControl =
  billingSupportTicketsSupportCloseoutReconciliationEntry?.properties
    ?.execution_control as OpenApiSchemaProbe | undefined;
const billingSupportTicketsSupportCloseoutReconciliationStatus =
  billingSupportTicketsSupportCloseoutReconciliationEntry?.properties
    ?.reconciliation_status as OpenApiSchemaProbe | undefined;
const billingSupportTicketsSupportCloseoutReconciliationGate =
  billingSupportTicketsSupportCloseoutReconciliationSchema?.properties
    ?.verification_gate_evaluation as OpenApiSchemaProbe | undefined;
const billingSupportTicketsSupportCloseoutReconciliationGateActualSummary =
  billingSupportTicketsSupportCloseoutReconciliationGate?.properties
    ?.actual_summary as OpenApiSchemaProbe | undefined;
const billingSupportTicketsSupportCloseoutReconciliationGateExpectedSummary =
  billingSupportTicketsSupportCloseoutReconciliationGate?.properties
    ?.expected_summary as OpenApiSchemaProbe | undefined;
const billingSupportTicketsSupportCloseoutReconciliationGateFailedConditions =
  billingSupportTicketsSupportCloseoutReconciliationGate?.properties
    ?.failed_conditions as OpenApiSchemaProbe | undefined;

if (
  !billingSupportTicketsFormatParam?.description?.includes(
    "support-closeout-reconciliation",
  ) ||
  !billingSupportTicketsAppliedStatusParam?.description?.includes(
    "support-closeout-reconciliation",
  ) ||
  !billingSupportTicketsCloseoutStatusParam?.description?.includes(
    "support-closeout-reconciliation",
  ) ||
  !billingSupportTicketsExpectedCloseReadyCountParam?.description?.includes(
    "verification_gate_evaluation",
  ) ||
  !billingSupportTicketsSupportCloseoutReconciliationSchema?.properties
    ?.summary ||
  !billingSupportTicketsSupportCloseoutReconciliationSchema.required?.includes(
    "verification_gate_evaluation",
  ) ||
  !billingSupportTicketsSupportCloseoutReconciliationEntry?.required?.includes(
    "operator_decision",
  ) ||
  !billingSupportTicketsSupportCloseoutReconciliationEntry.required.includes(
    "execution_control",
  ) ||
  !billingSupportTicketsSupportCloseoutReconciliationEntry.required.includes(
    "source_closeout_log",
  ) ||
  !billingSupportTicketsSupportCloseoutReconciliationStatus?.enum?.includes(
    "close_ready",
  ) ||
  !billingSupportTicketsSupportCloseoutReconciliationStatus?.enum?.includes(
    "blocked_needs_replay",
  ) ||
  !billingSupportTicketsSupportCloseoutReconciliationControl?.required?.includes(
    "request_body",
  ) ||
  !billingSupportTicketsSupportCloseoutReconciliationControl.required.includes(
    "expected_receipt_status",
  ) ||
  !billingSupportTicketsSupportCloseoutReconciliationGate?.required?.includes(
    "passed",
  ) ||
  !billingSupportTicketsSupportCloseoutReconciliationGate.required.includes(
    "actual_summary",
  ) ||
  !billingSupportTicketsSupportCloseoutReconciliationGate.required.includes(
    "expected_summary",
  ) ||
  !billingSupportTicketsSupportCloseoutReconciliationGate.required.includes(
    "failed_conditions",
  ) ||
  !billingSupportTicketsSupportCloseoutReconciliationGate.properties?.pass_condition?.enum?.includes(
    "summary_matches_expected_zero_blockers",
  ) ||
  !billingSupportTicketsSupportCloseoutReconciliationGate.properties?.passed_status?.enum?.includes(
    "accepted_for_ticket_closeout",
  ) ||
  !billingSupportTicketsSupportCloseoutReconciliationGate.properties?.failed_status?.enum?.includes(
    "requires_replay_or_evidence_repair",
  ) ||
  !billingSupportTicketsSupportCloseoutReconciliationGateActualSummary?.required?.includes(
    "close_ready",
  ) ||
  !billingSupportTicketsSupportCloseoutReconciliationGateExpectedSummary?.required?.includes(
    "close_ready",
  ) ||
  !billingSupportTicketsSupportCloseoutReconciliationGateFailedConditions?.items?.enum?.includes(
    "close_ready_mismatch",
  )
) {
  failures.push(
    "/api/billing/support-tickets support-closeout-reconciliation should document close-ready versus blocked replay decisions, executable controls, and post-batch verification gate evaluation",
  );
}

const billingSupportTicketsSupportCloseoutBatchHistorySchema = (
  billingSupportTicketsContent[
    "application/vnd.ai-gateway.support-closeout-batch-history+json"
  ] as { schema?: OpenApiSchemaProbe } | undefined
)?.schema;
const billingSupportTicketsSupportCloseoutBatchHistoryEntry = (
  billingSupportTicketsSupportCloseoutBatchHistorySchema?.properties
    ?.entries as OpenApiSchemaProbe | undefined
)?.items as OpenApiSchemaProbe | undefined;
const billingSupportTicketsSupportCloseoutBatchHistorySummary =
  billingSupportTicketsSupportCloseoutBatchHistorySchema?.properties
    ?.summary as OpenApiSchemaProbe | undefined;
const billingSupportTicketsSupportCloseoutBatchHistoryLeadDecision =
  billingSupportTicketsSupportCloseoutBatchHistoryEntry?.properties
    ?.lead_decision as OpenApiSchemaProbe | undefined;
const billingSupportTicketsSupportCloseoutBatchHistoryReplayAudit =
  billingSupportTicketsSupportCloseoutBatchHistoryEntry?.properties
    ?.replay_audit_status as OpenApiSchemaProbe | undefined;

if (
  !billingSupportTicketsFormatParam?.description?.includes(
    "support-closeout-batch-history",
  ) ||
  !billingSupportTicketsAppliedStatusParam?.description?.includes(
    "support-closeout-batch-history",
  ) ||
  !billingSupportTicketsCloseoutStatusParam?.description?.includes(
    "support-closeout-batch-history",
  ) ||
  !billingSupportTicketsLimitParam?.description?.includes(
    "support-closeout-batch-history",
  ) ||
  !billingSupportTicketsReplayAuditStatusParam?.description?.includes(
    "support-closeout-batch-history",
  ) ||
  !billingSupportTicketsReplayAuditStatusParam.description.includes(
    "replayed_recorded",
  ) ||
  !billingSupportTicketsSupportCloseoutBatchHistorySchema?.required?.includes(
    "export_hrefs",
  ) ||
  !billingSupportTicketsSupportCloseoutBatchHistorySchema.required.includes(
    "entries",
  ) ||
  !billingSupportTicketsSupportCloseoutBatchHistorySchema.required.includes(
    "summary",
  ) ||
  !billingSupportTicketsSupportCloseoutBatchHistorySchema.required.includes(
    "next_heartbeat_input",
  ) ||
  !billingSupportTicketsSupportCloseoutBatchHistoryEntry?.required?.includes(
    "batch_id",
  ) ||
  !billingSupportTicketsSupportCloseoutBatchHistoryEntry.required.includes(
    "child_receipt_hrefs",
  ) ||
  !billingSupportTicketsSupportCloseoutBatchHistoryEntry.required.includes(
    "next_operator_step",
  ) ||
  !billingSupportTicketsSupportCloseoutBatchHistoryEntry.required.includes(
    "replay_audit_status",
  ) ||
  !billingSupportTicketsSupportCloseoutBatchHistoryEntry.required.includes(
    "unresolved_blocked_receipt_ids",
  ) ||
  !billingSupportTicketsSupportCloseoutBatchHistoryLeadDecision?.enum?.includes(
    "close_ready",
  ) ||
  !billingSupportTicketsSupportCloseoutBatchHistoryReplayAudit?.enum?.includes(
    "replayed_recorded",
  ) ||
  !billingSupportTicketsSupportCloseoutBatchHistoryReplayAudit.enum.includes(
    "unresolved_blocked",
  ) ||
  !billingSupportTicketsSupportCloseoutBatchHistorySummary?.required?.includes(
    "total_batches",
  ) ||
  !billingSupportTicketsSupportCloseoutBatchHistorySummary.required.includes(
    "blocked_child_receipts",
  ) ||
  !billingSupportTicketsSupportCloseoutBatchHistorySummary.required.includes(
    "replayed_recorded_batches",
  ) ||
  !billingSupportTicketsSupportCloseoutBatchHistorySummary.required.includes(
    "unresolved_blocked_child_receipts",
  )
) {
  failures.push(
    "/api/billing/support-tickets support-closeout-batch-history should document durable batch-level closeout history with replay audit filters, export hrefs, child receipts, summary counts, and next heartbeat input",
  );
}

const billingSupportTicketsSupportCloseoutAuditSummarySchema = (
  billingSupportTicketsContent[
    "application/vnd.ai-gateway.support-closeout-audit-summary+json"
  ] as { schema?: OpenApiSchemaProbe } | undefined
)?.schema;
const billingSupportTicketsSupportCloseoutAuditSummaryLead =
  billingSupportTicketsSupportCloseoutAuditSummarySchema?.properties
    ?.lead_summary as OpenApiSchemaProbe | undefined;
const billingSupportTicketsSupportCloseoutAuditSummaryExternalBulkHandoff =
  billingSupportTicketsSupportCloseoutAuditSummarySchema?.properties
    ?.external_ticket_bulk_handoff as OpenApiSchemaProbe | undefined;
const billingSupportTicketsSupportCloseoutAuditSummaryExternalBulkActionRows = (
  billingSupportTicketsSupportCloseoutAuditSummaryExternalBulkHandoff
    ?.properties?.action_rows as OpenApiSchemaProbe | undefined
)?.items as OpenApiSchemaProbe | undefined;
const billingSupportTicketsSupportCloseoutAuditSummaryExternalBulkResultReceiptRequest =
  billingSupportTicketsSupportCloseoutAuditSummaryExternalBulkHandoff
    ?.properties?.result_receipt_request as OpenApiSchemaProbe | undefined;
const billingSupportTicketsSupportCloseoutAuditSummaryRows = (
  billingSupportTicketsSupportCloseoutAuditSummarySchema?.properties?.rows as
    | OpenApiSchemaProbe
    | undefined
)?.items as OpenApiSchemaProbe | undefined;
const billingSupportTicketsSupportCloseoutAuditSummaryDecision =
  billingSupportTicketsSupportCloseoutAuditSummaryRows?.properties
    ?.lead_decision as OpenApiSchemaProbe | undefined;
const billingSupportTicketsSupportCloseoutAuditSummaryRowGateReceipts =
  billingSupportTicketsSupportCloseoutAuditSummaryRows?.properties
    ?.final_audit_gate_receipts as OpenApiSchemaProbe | undefined;
const billingSupportTicketsSupportCloseoutAuditSummaryExternalPackets =
  billingSupportTicketsSupportCloseoutAuditSummaryLead?.properties
    ?.external_ticket_action_packets as OpenApiSchemaProbe | undefined;
const billingSupportTicketsSupportCloseoutAuditSummaryRowExternalEvidence =
  billingSupportTicketsSupportCloseoutAuditSummaryRows?.properties
    ?.external_ticket_action_evidence_hrefs as OpenApiSchemaProbe | undefined;

if (
  !billingSupportTicketsFormatParam?.description?.includes(
    "support-closeout-audit-summary",
  ) ||
  !billingSupportTicketsSupportCloseoutAuditSummarySchema?.required?.includes(
    "lead_summary",
  ) ||
  !billingSupportTicketsSupportCloseoutAuditSummarySchema.required.includes(
    "rows",
  ) ||
  !billingSupportTicketsSupportCloseoutAuditSummarySchema.required.includes(
    "external_ticket_bulk_handoff",
  ) ||
  !billingSupportTicketsSupportCloseoutAuditSummaryExternalBulkHandoff?.required?.includes(
    "handoff_text",
  ) ||
  !billingSupportTicketsSupportCloseoutAuditSummaryExternalBulkHandoff.required.includes(
    "ticket_note_templates",
  ) ||
  !billingSupportTicketsSupportCloseoutAuditSummaryExternalBulkHandoff.required.includes(
    "action_rows",
  ) ||
  !billingSupportTicketsSupportCloseoutAuditSummaryExternalBulkHandoff.required.includes(
    "result_receipt_request",
  ) ||
  !billingSupportTicketsSupportCloseoutAuditSummaryExternalBulkResultReceiptRequest?.required?.includes(
    "body",
  ) ||
  !billingSupportTicketsSupportCloseoutAuditSummaryExternalBulkResultReceiptRequest.required.includes(
    "expected_receipt_object",
  ) ||
  !billingSupportTicketsSupportCloseoutAuditSummaryExternalBulkActionRows?.required?.includes(
    "final_audit_gate_receipt_id",
  ) ||
  !billingSupportTicketsSupportCloseoutAuditSummaryExternalBulkActionRows.required.includes(
    "source_action_log_id",
  ) ||
  !billingSupportTicketsSupportCloseoutAuditSummaryExternalBulkActionRows.required.includes(
    "source_closeout_log_entry_id",
  ) ||
  !billingSupportTicketsSupportCloseoutAuditSummaryExternalBulkActionRows.required.includes(
    "ticket_note_template",
  ) ||
  !billingSupportTicketsSupportCloseoutAuditSummaryExternalBulkActionRows.required.includes(
    "verification_status",
  ) ||
  !billingSupportTicketsSupportCloseoutAuditSummaryExternalBulkHandoff.required.includes(
    "evidence_hrefs",
  ) ||
  !billingSupportTicketsSupportCloseoutAuditSummaryExternalBulkHandoff.required.includes(
    "close_ticket_count",
  ) ||
  !billingSupportTicketsSupportCloseoutAuditSummaryLead?.required?.includes(
    "support_lead_review_required",
  ) ||
  !billingSupportTicketsSupportCloseoutAuditSummaryLead.required.includes(
    "blocked_replay_receipts",
  ) ||
  !billingSupportTicketsSupportCloseoutAuditSummaryLead.required.includes(
    "final_audit_gate_receipts",
  ) ||
  !billingSupportTicketsSupportCloseoutAuditSummaryLead.required.includes(
    "final_audit_gate_ready_to_close",
  ) ||
  !billingSupportTicketsSupportCloseoutAuditSummaryLead.required.includes(
    "final_audit_gate_hold_open",
  ) ||
  !billingSupportTicketsSupportCloseoutAuditSummaryLead.required.includes(
    "final_audit_gate_empty",
  ) ||
  !billingSupportTicketsSupportCloseoutAuditSummaryLead.required.includes(
    "unique_final_audit_gate_receipts",
  ) ||
  !billingSupportTicketsSupportCloseoutAuditSummaryLead.required.includes(
    "external_ticket_action_packets",
  ) ||
  !billingSupportTicketsSupportCloseoutAuditSummaryLead.required.includes(
    "external_ticket_action_close_ticket",
  ) ||
  !billingSupportTicketsSupportCloseoutAuditSummaryLead.required.includes(
    "external_ticket_action_repair_before_close",
  ) ||
  !billingSupportTicketsSupportCloseoutAuditSummaryLead.required.includes(
    "unique_external_ticket_action_evidence_hrefs",
  ) ||
  !billingSupportTicketsSupportCloseoutAuditSummaryRows?.required?.includes(
    "next_operator_step",
  ) ||
  !billingSupportTicketsSupportCloseoutAuditSummaryRows.required.includes(
    "final_audit_gate_receipts",
  ) ||
  !billingSupportTicketsSupportCloseoutAuditSummaryRows.required.includes(
    "final_audit_gate_ready_to_close",
  ) ||
  !billingSupportTicketsSupportCloseoutAuditSummaryRows.required.includes(
    "final_audit_gate_empty",
  ) ||
  !billingSupportTicketsSupportCloseoutAuditSummaryRows.required.includes(
    "sample_final_audit_gate_receipt_ids",
  ) ||
  !billingSupportTicketsSupportCloseoutAuditSummaryRows.required.includes(
    "final_audit_gate_receipt_hrefs",
  ) ||
  !billingSupportTicketsSupportCloseoutAuditSummaryRows.required.includes(
    "external_ticket_action_packets",
  ) ||
  !billingSupportTicketsSupportCloseoutAuditSummaryRows.required.includes(
    "external_ticket_action_evidence_hrefs",
  ) ||
  !billingSupportTicketsSupportCloseoutAuditSummaryRows.required.includes(
    "sample_external_ticket_note_templates",
  ) ||
  billingSupportTicketsSupportCloseoutAuditSummaryRowGateReceipts?.type !==
    "integer" ||
  billingSupportTicketsSupportCloseoutAuditSummaryExternalPackets?.type !==
    "integer" ||
  billingSupportTicketsSupportCloseoutAuditSummaryRowExternalEvidence?.type !==
    "integer" ||
  !billingSupportTicketsSupportCloseoutAuditSummaryDecision?.enum?.includes(
    "replay_blocked_receipts",
  )
) {
  failures.push(
    "/api/billing/support-tickets support-closeout-audit-summary should document support lead closeout audit summary exports with status counts, replay decisions, final audit gate counts, external ticket action packets, evidence gaps, and next steps",
  );
}

if (
  !billingSupportTicketsContent[
    "application/vnd.ai-gateway.operator-execution-receipt+json"
  ]
) {
  failures.push(
    "/api/billing/support-tickets should document the operator execution receipt response",
  );
}

if (
  !billingSupportTicketsContent[
    "application/vnd.ai-gateway.operator-execution-status-overrides+json"
  ]
) {
  failures.push(
    "/api/billing/support-tickets should document the operator execution status overrides response",
  );
}

if (
  !billingSupportTicketsContent[
    "application/vnd.ai-gateway.operator-execution-status-overrides-report+json"
  ]
) {
  failures.push(
    "/api/billing/support-tickets should document the operator execution status overrides report response",
  );
}

if (
  !billingSupportTicketsContent[
    "application/vnd.ai-gateway.operator-execution-status-overrides-brief+json"
  ]
) {
  failures.push(
    "/api/billing/support-tickets should document the operator execution status overrides brief response",
  );
}

if (
  !billingSupportTicketsFormatParam?.description?.includes("markdown") ||
  !billingSupportTicketsFormatParam.description.includes("csv") ||
  !billingSupportTicketsFormatParam.description.includes("ticket") ||
  !billingSupportTicketsFormatParam.description.includes("runbook") ||
  !billingSupportTicketsFormatParam.description.includes("next-input") ||
  !billingSupportTicketsFormatParam.description.includes(
    "next-input-markdown",
  ) ||
  !billingSupportTicketsFormatParam.description.includes("next-input-csv") ||
  !billingSupportTicketsFormatParam.description.includes("runtime-manifest") ||
  !billingSupportTicketsFormatParam.description.includes("work-order") ||
  !billingSupportTicketsFormatParam.description.includes(
    "work-order-markdown",
  ) ||
  !billingSupportTicketsFormatParam.description.includes("work-order-csv") ||
  !billingSupportTicketsFormatParam.description.includes(
    "operator-checklist",
  ) ||
  !billingSupportTicketsFormatParam.description.includes(
    "operator-checklist-markdown",
  ) ||
  !billingSupportTicketsFormatParam.description.includes(
    "operator-checklist-jsonl",
  ) ||
  !billingSupportTicketsFormatParam.description.includes(
    "operator-checklist-csv",
  ) ||
  !billingSupportTicketsFormatParam.description.includes("operator-dispatch") ||
  !billingSupportTicketsFormatParam.description.includes(
    "operator-dispatch-markdown",
  ) ||
  !billingSupportTicketsFormatParam.description.includes(
    "operator-dispatch-jsonl",
  ) ||
  !billingSupportTicketsFormatParam.description.includes(
    "operator-dispatch-csv",
  ) ||
  !billingSupportTicketsFormatParam.description.includes(
    "operator-dispatch-report",
  ) ||
  !billingSupportTicketsFormatParam.description.includes(
    "operator-dispatch-report-markdown",
  ) ||
  !billingSupportTicketsFormatParam.description.includes(
    "operator-dispatch-report-csv",
  ) ||
  !billingSupportTicketsFormatParam.description.includes("operator-brief") ||
  !billingSupportTicketsFormatParam.description.includes(
    "operator-brief-markdown",
  ) ||
  !billingSupportTicketsFormatParam.description.includes(
    "operator-brief-csv",
  ) ||
  !billingSupportTicketsFormatParam.description.includes(
    "operator-ready-pack",
  ) ||
  !billingSupportTicketsFormatParam.description.includes(
    "operator-ready-pack-markdown",
  ) ||
  !billingSupportTicketsFormatParam.description.includes(
    "operator-ready-pack-csv",
  ) ||
  !billingSupportTicketsFormatParam.description.includes(
    "operator-ready-pack-report",
  ) ||
  !billingSupportTicketsFormatParam.description.includes(
    "operator-ready-pack-report-markdown",
  ) ||
  !billingSupportTicketsFormatParam.description.includes(
    "operator-ready-pack-report-csv",
  ) ||
  !billingSupportTicketsFormatParam.description.includes(
    "operator-apply-request-pack",
  ) ||
  !billingSupportTicketsFormatParam.description.includes(
    "operator-apply-request-pack-markdown",
  ) ||
  !billingSupportTicketsFormatParam.description.includes(
    "operator-apply-request-pack-csv",
  ) ||
  !billingSupportTicketsFormatParam.description.includes(
    "operator-execution-receipt",
  ) ||
  !billingSupportTicketsFormatParam.description.includes(
    "operator-execution-receipt-markdown",
  ) ||
  !billingSupportTicketsFormatParam.description.includes(
    "operator-execution-receipt-csv",
  ) ||
  !billingSupportTicketsFormatParam.description.includes(
    "operator-execution-status-overrides",
  ) ||
  !billingSupportTicketsFormatParam.description.includes(
    "operator-execution-status-overrides-markdown",
  ) ||
  !billingSupportTicketsFormatParam.description.includes(
    "operator-execution-status-overrides-csv",
  ) ||
  !billingSupportTicketsFormatParam.description.includes(
    "operator-execution-status-overrides-report",
  ) ||
  !billingSupportTicketsFormatParam.description.includes(
    "operator-execution-status-overrides-report-markdown",
  ) ||
  !billingSupportTicketsFormatParam.description.includes(
    "operator-execution-status-overrides-report-csv",
  ) ||
  !billingSupportTicketsFormatParam.description.includes(
    "operator-execution-status-overrides-brief",
  ) ||
  !billingSupportTicketsFormatParam.description.includes(
    "operator-execution-status-overrides-brief-markdown",
  ) ||
  !billingSupportTicketsFormatParam.description.includes(
    "operator-execution-status-overrides-brief-csv",
  ) ||
  !billingSupportTicketsFormatParam.description.includes("runtime-blockers") ||
  !billingSupportTicketsFormatParam.description.includes(
    "runtime-blockers-markdown",
  ) ||
  !billingSupportTicketsFormatParam.description.includes(
    "runtime-blockers-csv",
  ) ||
  !billingSupportTicketsFormatParam.description.includes(
    "runtime-remediation-plan",
  ) ||
  !billingSupportTicketsFormatParam.description.includes(
    "runtime-remediation-plan-markdown",
  ) ||
  !billingSupportTicketsFormatParam.description.includes(
    "runtime-remediation-plan-csv",
  ) ||
  !billingSupportTicketsFormatParam.description.includes(
    "routing-diagnostic",
  ) ||
  !billingSupportTicketsFormatParam.description.includes(
    "routing-diagnostic-markdown",
  ) ||
  !billingSupportTicketsFormatParam.description.includes(
    "routing-diagnostic-csv",
  ) ||
  !billingSupportTicketsFormatParam.description.includes(
    "routing-diagnostic-ticket",
  ) ||
  !billingSupportTicketsFormatParam.description.includes(
    "support-action-log-redaction-review",
  ) ||
  !billingSupportTicketsFormatParam.description.includes(
    "support-action-log-limit-readiness-review",
  ) ||
  !billingSupportTicketsFormatParam.description.includes(
    "support-action-log-limit-readiness-review-markdown",
  ) ||
  !billingSupportTicketsFormatParam.description.includes(
    "support-action-log-limit-readiness-review-csv",
  ) ||
  !billingSupportTicketsFormatParam.description.includes(
    "support-action-log-production-launch-review",
  ) ||
  !billingSupportTicketsFormatParam.description.includes(
    "support-action-log-production-launch-review-markdown",
  ) ||
  !billingSupportTicketsFormatParam.description.includes(
    "support-action-log-production-launch-review-csv",
  ) ||
  !billingSupportTicketsFormatParam.description.includes(
    "support-action-log-redaction-review-markdown",
  ) ||
  !billingSupportTicketsFormatParam.description.includes(
    "support-action-log-redaction-review-csv",
  ) ||
  !billingSupportTicketsFormatParam.description.includes(
    "support-action-log-redaction-review-closeout-batch",
  )
) {
  failures.push(
    "/api/billing/support-tickets should document format=markdown, format=csv, format=ticket, format=runbook, format=next-input, next-input-markdown, next-input-csv, runtime-manifest, runtime-blockers, runtime-remediation-plan, routing-diagnostic, work-order, operator checklist/dispatch/brief/ready-pack, operator-ready-pack-report, operator-apply-request-pack, support-action-log-redaction-review, operator-execution-receipt, and operator-execution-status-overrides export variants",
  );
}

if (
  !billingSupportTicketsTicketSchema?.properties?.object?.enum?.includes(
    "billing_manifest_support_ticket_draft",
  )
) {
  failures.push(
    "/api/billing/support-tickets ticket response should document billing_manifest_support_ticket_draft",
  );
}

if (
  !billingSupportTicketsTicketSchema?.properties?.object?.enum?.includes(
    "routing_diagnostic_support_ticket_draft",
  ) ||
  !billingSupportTicketsTicketSchema?.properties?.attachments ||
  !billingSupportTicketsTicketSchema?.properties?.diagnostic_payload
) {
  failures.push(
    "/api/billing/support-tickets ticket response should document routing_diagnostic_support_ticket_draft attachments and diagnostic_payload",
  );
}

if (
  !billingSupportTicketsRunbookSchema?.properties?.object?.enum?.includes(
    "billing_support_automation_runbook",
  ) ||
  !billingSupportTicketsRunbookSchema.required?.includes("automation_id") ||
  !billingSupportTicketsRunbookSchema.required.includes(
    "implementation_slice",
  ) ||
  !billingSupportTicketsRunbookSchema.required.includes("task_queue") ||
  !billingSupportTicketsRunbookSchema.required.includes("verification") ||
  !billingSupportTicketsRunbookSchema.required.includes("links")
) {
  failures.push(
    "/api/billing/support-tickets runbook response should document the heartbeat automation task package",
  );
}

if (
  !billingSupportTicketsNextInputSchema?.properties?.object?.enum?.includes(
    "billing_support_automation_next_input",
  ) ||
  !billingSupportTicketsNextInputSchema.required?.includes(
    "minimum_meaningful_items",
  ) ||
  billingSupportTicketsNextInputSchema.properties.minimum_meaningful_items
    ?.minimum !== 50 ||
  !billingSupportTicketsNextInputSchema.required.includes(
    "next_entrypoint_href",
  ) ||
  !billingSupportTicketsNextInputSchema.required.includes("entrypoints") ||
  !billingSupportTicketsNextInputSchema.required.includes(
    "work_item_summary",
  ) ||
  !billingSupportTicketsNextInputSchema.required.includes("ready_work_items") ||
  !billingSupportTicketsNextInputSchema.required.includes(
    "blocked_work_items",
  ) ||
  billingSupportTicketsNextInputSchema.properties.work_item_summary ===
    undefined ||
  billingSupportTicketsNextInputSchema.properties.ready_work_items?.minItems !==
    1 ||
  !(
    "operator_checklist_href" in
    (billingSupportTicketsNextInputEntrypointsSchema?.properties ?? {})
  ) ||
  !(
    "operator_checklist_ready_href" in
    (billingSupportTicketsNextInputEntrypointsSchema?.properties ?? {})
  ) ||
  !(
    "operator_checklist_blocked_href" in
    (billingSupportTicketsNextInputEntrypointsSchema?.properties ?? {})
  ) ||
  !(
    "operator_checklist_markdown_href" in
    (billingSupportTicketsNextInputEntrypointsSchema?.properties ?? {})
  ) ||
  !(
    "operator_checklist_jsonl_href" in
    (billingSupportTicketsNextInputEntrypointsSchema?.properties ?? {})
  ) ||
  !(
    "operator_checklist_csv_href" in
    (billingSupportTicketsNextInputEntrypointsSchema?.properties ?? {})
  ) ||
  !(
    "operator_dispatch_href" in
    (billingSupportTicketsNextInputEntrypointsSchema?.properties ?? {})
  ) ||
  !(
    "operator_dispatch_jsonl_href" in
    (billingSupportTicketsNextInputEntrypointsSchema?.properties ?? {})
  ) ||
  !(
    "operator_dispatch_report_href" in
    (billingSupportTicketsNextInputEntrypointsSchema?.properties ?? {})
  ) ||
  !(
    "operator_dispatch_report_markdown_href" in
    (billingSupportTicketsNextInputEntrypointsSchema?.properties ?? {})
  ) ||
  !(
    "operator_dispatch_report_csv_href" in
    (billingSupportTicketsNextInputEntrypointsSchema?.properties ?? {})
  ) ||
  !(
    "next_input_markdown_href" in
    (billingSupportTicketsNextInputEntrypointsSchema?.properties ?? {})
  ) ||
  !(
    "next_input_csv_href" in
    (billingSupportTicketsNextInputEntrypointsSchema?.properties ?? {})
  ) ||
  !billingSupportTicketsNextInputSchema.required.includes(
    "required_work_items",
  ) ||
  billingSupportTicketsNextInputSchema.properties.required_work_items
    ?.minItems !== 50 ||
  !billingSupportTicketsNextInputSchema.required.includes("task_queue") ||
  !billingSupportTicketsNextInputSchema.required.includes(
    "next_candidate_slices",
  ) ||
  !billingSupportTicketsNextInputSchema.required.includes(
    "api_key_automation_execution_policy",
  ) ||
  !isExactApiKeyAutomationExecutionPolicy(
    billingSupportTicketsNextInputSchema.properties
      .api_key_automation_execution_policy,
  )
) {
  failures.push(
    "/api/billing/support-tickets next-input response should document the 50+ item machine-consumable heartbeat package",
  );
}

if (
  !billingSupportTicketManifestEntrySchema?.required?.includes(
    "remediation_receipt_closure",
  ) ||
  !billingSupportTicketManifestEntrySchema.required.includes(
    "remediation_closure_action",
  ) ||
  !billingSupportTicketManifestRecommendedOrderSchema?.items?.properties
    ?.remediation_receipt_closure ||
  !billingSupportTicketManifestRecommendedOrderSchema.items.properties
    ?.remediation_closure_action ||
  !billingSupportTicketRunbookTaskQueueSchema?.items?.required?.includes(
    "remediation_receipt_closure",
  ) ||
  !billingSupportTicketRunbookTaskQueueSchema.items.required.includes(
    "remediation_closure_action",
  ) ||
  !billingSupportTicketNextInputTaskQueueSchema?.items?.required?.includes(
    "remediation_receipt_closure",
  ) ||
  !billingSupportTicketNextInputTaskQueueSchema.items.required.includes(
    "remediation_closure_action",
  ) ||
  !billingSupportTicketRemediationReceiptClosureSchema?.required?.includes(
    "approval_receipt_href",
  ) ||
  !billingSupportTicketRemediationReceiptClosureSchema.required.includes(
    "receipt_summary_href",
  ) ||
  !billingSupportTicketRemediationReceiptClosureSchema.required.includes(
    "closure_status",
  ) ||
  !billingSupportTicketRemediationReceiptClosureSchema.required.includes(
    "close_allowed",
  ) ||
  !billingSupportTicketRemediationReceiptClosureSchema.required.includes(
    "reopen_required",
  ) ||
  !billingSupportTicketRemediationReceiptClosureSchema.required.includes(
    "missing_approval_receipts",
  ) ||
  !billingSupportTicketRemediationReceiptClosureSchema.required.includes(
    "export_attachments",
  ) ||
  !billingSupportTicketRemediationReceiptClosureSchema.properties?.closure_status?.enum?.includes(
    "pending_audit_receipt",
  ) ||
  !billingSupportTicketRemediationReceiptClosureSchema.properties.closure_status.enum.includes(
    "ready_to_close",
  ) ||
  !billingSupportTicketRemediationReceiptClosureSchema.properties.closure_status.enum.includes(
    "reopen_missing_receipt",
  ) ||
  !billingSupportTicketRemediationReceiptClosureSchema.properties.export_attachments?.items?.required?.includes(
    "purpose",
  )
) {
  failures.push(
    "/api/billing/support-tickets should document remediation_receipt_closure across manifest, runbook, next-input, and support-ticket evidence",
  );
}

if (
  !billingSupportTicketRemediationClosureActionSchema?.required?.includes(
    "action",
  ) ||
  !billingSupportTicketRemediationClosureActionSchema.required.includes(
    "action_status",
  ) ||
  !billingSupportTicketRemediationClosureActionSchema.required.includes(
    "target_href",
  ) ||
  !billingSupportTicketRemediationClosureActionSchema.required.includes(
    "automation_payload",
  ) ||
  !billingSupportTicketRemediationClosureActionSchema.required.includes(
    "operator_apply_request",
  ) ||
  !billingSupportTicketRemediationClosureActionSchema.required.includes(
    "audit_verification_request",
  ) ||
  !billingSupportTicketRemediationClosureActionSchema.properties?.action?.enum?.includes(
    "wait_for_receipt",
  ) ||
  !billingSupportTicketRemediationClosureActionSchema.properties.action.enum.includes(
    "close_ticket",
  ) ||
  !billingSupportTicketRemediationClosureActionSchema.properties.action.enum.includes(
    "reopen_queue",
  ) ||
  !billingSupportTicketRemediationClosureActionSchema.properties.action_status?.enum?.includes(
    "blocked_missing_receipt",
  ) ||
  !billingSupportTicketRemediationClosureActionSchema.properties.action_status.enum.includes(
    "requires_reopen",
  ) ||
  !billingSupportTicketRemediationClosureActionSchema.properties.automation_payload?.required?.includes(
    "required_evidence_hrefs",
  ) ||
  !billingSupportTicketRemediationClosureActionSchema.properties.automation_payload.required.includes(
    "operator_apply_request",
  ) ||
  !billingSupportTicketRemediationClosureActionSchema.properties.operator_apply_request?.required?.includes(
    "expected_status",
  ) ||
  !billingSupportTicketRemediationClosureActionSchema.properties.operator_apply_request.required.includes(
    "required_evidence_hrefs",
  )
) {
  failures.push(
    "/api/billing/support-tickets should document remediation_closure_action close/re-open decisions with action, status, target, apply request, verification request, and automation payload",
  );
}

if (
  !billingSupportTicketsRuntimeManifestSchema?.properties?.object?.enum?.includes(
    "automation_runtime_manifest",
  ) ||
  !billingSupportTicketsRuntimeManifestSchema.required?.includes(
    "blocker_taxonomy",
  ) ||
  !billingSupportTicketsRuntimeManifestSchema.required.includes(
    "next_heartbeat_input",
  ) ||
  !billingSupportTicketsRuntimeManifestSchema.required.includes(
    "required_work_items",
  ) ||
  billingSupportTicketsRuntimeManifestSchema.properties.minimum_meaningful_items
    ?.minimum !== 50 ||
  billingSupportTicketsRuntimeManifestSchema.properties.required_work_items
    ?.minItems !== 50 ||
  !billingSupportTicketsRuntimeManifestSchema.properties.entrypoints
    ?.properties ||
  !(
    "runtime_manifest_href" in
    billingSupportTicketsRuntimeManifestSchema.properties.entrypoints.properties
  ) ||
  !(
    "automation_preflight" in
    billingSupportTicketsRuntimeManifestSchema.properties.entrypoints.properties
  ) ||
  !(
    "operator_checklist_ready_href" in
    billingSupportTicketsRuntimeManifestSchema.properties.entrypoints.properties
  ) ||
  !(
    "operator_dispatch_href" in
    billingSupportTicketsRuntimeManifestSchema.properties.entrypoints.properties
  )
) {
  failures.push(
    "/api/billing/support-tickets runtime-manifest response should document blocker taxonomy, entrypoints, next heartbeat input, and 50+ work semantics",
  );
}

if (
  !billingSupportTicketsWorkOrderSchema?.properties?.object?.enum?.includes(
    "billing_support_automation_work_order",
  ) ||
  !billingSupportTicketsWorkOrderSchema.required?.includes("work_items") ||
  !billingSupportTicketsWorkOrderSchema.required.includes(
    "acceptance_report",
  ) ||
  !billingSupportTicketsWorkOrderSchema.required.includes(
    "next_heartbeat_input",
  ) ||
  billingSupportTicketsWorkOrderSchema.properties.minimum_meaningful_items
    ?.minimum !== 50 ||
  billingSupportTicketsWorkOrderSchema.properties.work_items?.minItems !== 50 ||
  !billingSupportTicketsWorkOrderSchema.properties.entrypoints?.properties ||
  !(
    "work_order_href" in
    billingSupportTicketsWorkOrderSchema.properties.entrypoints.properties
  ) ||
  !(
    "work_order_markdown_href" in
    billingSupportTicketsWorkOrderSchema.properties.entrypoints.properties
  ) ||
  !(
    "work_order_csv_href" in
    billingSupportTicketsWorkOrderSchema.properties.entrypoints.properties
  ) ||
  !(
    "operator_checklist_href" in
    billingSupportTicketsWorkOrderSchema.properties.entrypoints.properties
  ) ||
  !(
    "operator_checklist_ready_href" in
    billingSupportTicketsWorkOrderSchema.properties.entrypoints.properties
  ) ||
  !(
    "operator_checklist_markdown_href" in
    billingSupportTicketsWorkOrderSchema.properties.entrypoints.properties
  ) ||
  !(
    "operator_checklist_jsonl_href" in
    billingSupportTicketsWorkOrderSchema.properties.entrypoints.properties
  ) ||
  !(
    "operator_checklist_csv_href" in
    billingSupportTicketsWorkOrderSchema.properties.entrypoints.properties
  ) ||
  !(
    "operator_dispatch_href" in
    billingSupportTicketsWorkOrderSchema.properties.entrypoints.properties
  ) ||
  !(
    "operator_brief_href" in
    billingSupportTicketsWorkOrderSchema.properties.entrypoints.properties
  ) ||
  !(
    "operator_brief_csv_href" in
    billingSupportTicketsWorkOrderSchema.properties.entrypoints.properties
  ) ||
  !billingSupportTicketsWorkOrderSchema.required.includes(
    "api_key_automation_execution_policy",
  ) ||
  !isExactApiKeyAutomationExecutionPolicy(
    billingSupportTicketsWorkOrderSchema.properties
      .api_key_automation_execution_policy,
  )
) {
  failures.push(
    "/api/billing/support-tickets work-order response should document ranked 50+ work_items, acceptance report, export entrypoints, and next heartbeat input",
  );
}

if (
  billingSupportTicketsWorkOrderExample?.object !==
    "billing_support_automation_work_order" ||
  !Array.isArray(billingSupportTicketsWorkOrderExample.work_items) ||
  billingSupportTicketsWorkOrderExample.work_items.length < 50 ||
  billingSupportTicketsWorkOrderExample.acceptance_report?.minimum_items !==
    50 ||
  billingSupportTicketsWorkOrderExample.acceptance_report?.actual_items !==
    billingSupportTicketsWorkOrderExample.work_items.length ||
  !billingSupportTicketsWorkOrderExample.entrypoints ||
  !("work_order_href" in billingSupportTicketsWorkOrderExample.entrypoints) ||
  !(
    "work_order_markdown_href" in
    billingSupportTicketsWorkOrderExample.entrypoints
  ) ||
  !(
    "work_order_csv_href" in billingSupportTicketsWorkOrderExample.entrypoints
  ) ||
  !(
    "operator_checklist_ready_href" in
    billingSupportTicketsWorkOrderExample.entrypoints
  ) ||
  !(
    "operator_checklist_markdown_href" in
    billingSupportTicketsWorkOrderExample.entrypoints
  ) ||
  !(
    "operator_checklist_jsonl_href" in
    billingSupportTicketsWorkOrderExample.entrypoints
  ) ||
  !(
    "operator_checklist_csv_href" in
    billingSupportTicketsWorkOrderExample.entrypoints
  ) ||
  !(
    "operator_dispatch_href" in
    billingSupportTicketsWorkOrderExample.entrypoints
  ) ||
  !(
    "operator_dispatch_jsonl_href" in
    billingSupportTicketsWorkOrderExample.entrypoints
  ) ||
  !(
    "operator_brief_href" in billingSupportTicketsWorkOrderExample.entrypoints
  ) ||
  !(
    "operator_brief_csv_href" in
    billingSupportTicketsWorkOrderExample.entrypoints
  ) ||
  billingSupportTicketsWorkOrderExample.work_items.some(
    (item) =>
      typeof item.status !== "string" ||
      typeof item.status_reason !== "string" ||
      typeof item.operator_action !== "string" ||
      typeof item.owner_hint !== "string" ||
      typeof item.verification_command !== "string",
  ) ||
  !billingSupportTicketsWorkOrderExample.next_heartbeat_input ||
  typeof billingSupportTicketsWorkOrderExample.next_heartbeat_input.next_api !==
    "string" ||
  !billingSupportTicketsWorkOrderExample.next_heartbeat_input.next_api.includes(
    "format=work-order",
  )
) {
  failures.push(
    "/api/billing/support-tickets work-order response should include a 50+ item OpenAPI example with acceptance_report, work_order_href, and next heartbeat input",
  );
}

if (
  !billingSupportTicketsOperatorChecklistSchema?.properties?.object?.enum?.includes(
    "billing_support_operator_checklist",
  ) ||
  !billingSupportTicketsOperatorChecklistSchema.required?.includes(
    "checklist_items",
  ) ||
  !billingSupportTicketsOperatorChecklistSchema.required.includes(
    "next_heartbeat_input",
  ) ||
  !billingSupportTicketsOperatorChecklistSchema.properties.summary ||
  !billingSupportTicketsOperatorChecklistSchema.properties.entrypoints ||
  !billingSupportTicketsOperatorChecklistSchema.properties.checklist_items ||
  !billingSupportTicketsOperatorChecklistSchema.properties.filters ||
  !(
    "operator_dispatch_href" in
    ((
      billingSupportTicketsOperatorChecklistSchema.properties.entrypoints as {
        properties?: Record<string, unknown>;
      }
    ).properties ?? {})
  )
) {
  failures.push(
    "/api/billing/support-tickets operator-checklist response should document filters, summary, entrypoints, checklist_items, and next heartbeat input",
  );
}

if (
  !billingSupportTicketsOperatorDispatchSchema?.properties?.object?.enum?.includes(
    "billing_support_operator_dispatch_plan",
  ) ||
  !billingSupportTicketsOperatorDispatchSchema.required?.includes(
    "dispatch_items",
  ) ||
  !billingSupportTicketsOperatorDispatchSchema.required.includes("lanes") ||
  !billingSupportTicketsOperatorDispatchSchema.required.includes(
    "blocked_items",
  ) ||
  !billingSupportTicketsOperatorDispatchSchema.required.includes(
    "next_heartbeat_input",
  ) ||
  billingSupportTicketsOperatorDispatchSchema.properties.summary ===
    undefined ||
  billingSupportTicketsOperatorDispatchSchema.properties.dispatch_items
    ?.minItems !== 1 ||
  billingSupportTicketsOperatorDispatchSchema.properties.lanes?.minItems !==
    1 ||
  !billingSupportTicketsOperatorDispatchSchema.properties.entrypoints ||
  !billingSupportTicketsOperatorDispatchSchema.properties.filters
) {
  failures.push(
    "/api/billing/support-tickets operator-dispatch response should document filters, summary, lanes, dispatch_items, blocked_items, entrypoints, and next heartbeat input",
  );
}

if (
  !billingSupportTicketsOperatorDispatchReportSchema?.properties?.object?.enum?.includes(
    "billing_support_operator_dispatch_report",
  ) ||
  !billingSupportTicketsOperatorDispatchReportSchema.required?.includes(
    "lane_summaries",
  ) ||
  !billingSupportTicketsOperatorDispatchReportSchema.required.includes(
    "verification_matrix",
  ) ||
  !billingSupportTicketsOperatorDispatchReportSchema.required.includes(
    "risks",
  ) ||
  !billingSupportTicketsOperatorDispatchReportSchema.required.includes(
    "next_heartbeat_input",
  ) ||
  !billingSupportTicketsOperatorDispatchReportSchema.properties
    ?.lane_summaries ||
  !billingSupportTicketsOperatorDispatchReportSchema.properties
    ?.verification_matrix ||
  !billingSupportTicketsOperatorDispatchReportSchema.properties?.entrypoints
) {
  failures.push(
    "/api/billing/support-tickets operator-dispatch-report response should document lane_summaries, verification_matrix, risks, entrypoints, and next heartbeat input",
  );
}

if (
  !billingSupportTicketsOperatorBriefSchema?.properties?.object?.enum?.includes(
    "billing_support_operator_brief",
  ) ||
  !billingSupportTicketsOperatorBriefSchema.required?.includes("top_lanes") ||
  !billingSupportTicketsOperatorBriefSchema.required.includes(
    "verification_commands",
  ) ||
  !billingSupportTicketsOperatorBriefSchema.required.includes("risks") ||
  !billingSupportTicketsOperatorBriefSchema.required.includes(
    "next_heartbeat_input",
  ) ||
  !billingSupportTicketsOperatorBriefSchema.properties?.top_lanes ||
  billingSupportTicketsOperatorBriefSchema.properties.top_lanes.minItems !==
    1 ||
  !billingSupportTicketsOperatorBriefSchema.properties?.summary ||
  !billingSupportTicketsOperatorBriefSchema.properties?.entrypoints
) {
  failures.push(
    "/api/billing/support-tickets operator-brief response should document top_lanes, verification_commands, risks, entrypoints, and next heartbeat input",
  );
}

if (
  !billingSupportTicketsOperatorReadyPackSchema?.properties?.object?.enum?.includes(
    "billing_support_operator_ready_pack",
  ) ||
  !billingSupportTicketsOperatorReadyPackSchema.required?.includes(
    "execution_items",
  ) ||
  !billingSupportTicketsOperatorReadyPackSchema.required.includes(
    "selected_lanes",
  ) ||
  !billingSupportTicketsOperatorReadyPackSchema.required.includes(
    "verification_matrix",
  ) ||
  !billingSupportTicketsOperatorReadyPackSchema.required.includes("risks") ||
  !billingSupportTicketsOperatorReadyPackSchema.required.includes(
    "next_heartbeat_input",
  ) ||
  !billingSupportTicketsOperatorReadyPackSchema.properties?.execution_items ||
  billingSupportTicketsOperatorReadyPackSchema.properties.execution_items
    .minItems !== 1 ||
  !billingSupportTicketsOperatorReadyPackSchema.properties.execution_items.items?.required?.includes(
    "closeout_replay_execution",
  ) ||
  !billingSupportTicketsOperatorReadyPackSchema.properties.execution_items.items?.properties?.closeout_replay_execution?.properties?.object?.enum?.includes(
    "billing_support_operator_ready_pack_closeout_replay_execution",
  ) ||
  !billingSupportTicketsOperatorReadyPackSchema.properties.execution_items.items?.properties?.closeout_replay_execution?.properties?.close_ready_status?.enum?.includes(
    "replayed_recorded",
  ) ||
  !billingSupportTicketsOperatorReadyPackSchema.properties.execution_items.items?.properties?.closeout_replay_execution?.properties?.hold_required_statuses?.items?.enum?.includes(
    "unresolved_blocked",
  ) ||
  !billingSupportTicketsOperatorReadyPackSchema.properties?.summary ||
  !billingSupportTicketsOperatorReadyPackSchema.properties?.entrypoints
) {
  failures.push(
    "/api/billing/support-tickets operator-ready-pack response should document execution_items, closeout_replay_execution, selected_lanes, verification_matrix, risks, entrypoints, and next heartbeat input",
  );
}

if (
  !billingSupportTicketsOperatorReadyPackReportSchema?.properties?.object?.enum?.includes(
    "billing_support_operator_ready_pack_report",
  ) ||
  !billingSupportTicketsOperatorReadyPackReportSchema.required?.includes(
    "lane_coverage",
  ) ||
  !billingSupportTicketsOperatorReadyPackReportSchema.required.includes(
    "verification_coverage",
  ) ||
  !billingSupportTicketsOperatorReadyPackReportSchema.required.includes(
    "acceptance_checks",
  ) ||
  !billingSupportTicketsOperatorReadyPackReportSchema.required.includes(
    "next_heartbeat_input",
  ) ||
  !billingSupportTicketsOperatorReadyPackReportSchema.properties
    ?.lane_coverage ||
  billingSupportTicketsOperatorReadyPackReportSchema.properties.lane_coverage
    .minItems !== 1 ||
  !billingSupportTicketsOperatorReadyPackReportSchema.properties
    ?.verification_coverage ||
  !billingSupportTicketsOperatorReadyPackReportSchema.properties
    ?.acceptance_checks ||
  !billingSupportTicketsOperatorReadyPackReportSchema.properties?.summary ||
  !billingSupportTicketsOperatorReadyPackReportSchema.properties?.entrypoints
) {
  failures.push(
    "/api/billing/support-tickets operator-ready-pack-report response should document lane_coverage, verification_coverage, acceptance_checks, entrypoints, and next heartbeat input",
  );
}

for (const [label, schema] of [
  ["operator-checklist", billingSupportTicketsOperatorChecklistSchema],
  ["operator-dispatch", billingSupportTicketsOperatorDispatchSchema],
  ["operator-dispatch-report", billingSupportTicketsOperatorDispatchReportSchema],
  ["operator-brief", billingSupportTicketsOperatorBriefSchema],
  ["operator-ready-pack", billingSupportTicketsOperatorReadyPackSchema],
  ["operator-ready-pack-report", billingSupportTicketsOperatorReadyPackReportSchema],
] as const) {
  const evidence = schema?.properties?.remediation_review_evidence as
    | {
        additionalProperties?: unknown;
        properties?: Record<string, { enum?: string[] }>;
        required?: string[];
      }
    | undefined;
  if (
    !schema?.required?.includes("remediation_review_evidence") ||
    !evidence?.required?.includes("object") ||
    !evidence.required.includes("operator_review_href") ||
    !evidence.required.includes("audit_evidence_href") ||
    !evidence.properties?.object?.enum?.includes(
      "billing_support_operator_remediation_review_evidence",
    ) ||
    evidence.additionalProperties !== false
  ) {
    failures.push(
      `/api/billing/support-tickets ${label} response should preserve the bounded remediation review and audit evidence handoff`,
    );
  }
}

const operatorApplyRequestPackItems =
  billingSupportTicketsOperatorApplyRequestPackSchema?.properties?.request_items
    ?.items;
const operatorApplyRequestPackItemProperties =
  operatorApplyRequestPackItems?.properties as
    | Record<string, { enum?: string[]; required?: string[] }>
    | undefined;
const operatorApplyRequestPackActionSchema =
  operatorApplyRequestPackItemProperties?.action;

if (
  !billingSupportTicketsOperatorApplyRequestPackSchema?.properties?.object?.enum?.includes(
    "billing_support_operator_apply_request_pack",
  ) ||
  !billingSupportTicketsOperatorApplyRequestPackSchema.required?.includes(
    "request_items",
  ) ||
  !billingSupportTicketsOperatorApplyRequestPackSchema.required.includes(
    "verification_matrix",
  ) ||
  !billingSupportTicketsOperatorApplyRequestPackSchema.required.includes(
    "next_heartbeat_input",
  ) ||
  !billingSupportTicketsOperatorApplyRequestPackSchema.properties?.summary ||
  !billingSupportTicketsOperatorApplyRequestPackSchema.properties
    ?.entrypoints ||
  !billingSupportTicketsOperatorApplyRequestPackSchema.properties
    ?.request_items ||
  !operatorApplyRequestPackItems?.required?.includes(
    "operator_apply_request",
  ) ||
  !operatorApplyRequestPackItems.required.includes(
    "audit_verification_request",
  ) ||
  !operatorApplyRequestPackItems.required.includes("required_evidence_hrefs") ||
  !operatorApplyRequestPackActionSchema?.enum?.includes("wait_for_receipt") ||
  !operatorApplyRequestPackActionSchema.enum.includes("close_ticket") ||
  !operatorApplyRequestPackActionSchema.enum.includes("reopen_queue")
) {
  failures.push(
    "/api/billing/support-tickets operator-apply-request-pack response should document request_items with operator_apply_request, audit_verification_request, evidence, action decisions, and next heartbeat input",
  );
}

const operatorApplyReceiptExecutionRecord =
  billingSupportTicketsPostReceiptSchema?.properties?.execution_record as
    | {
        properties?: Record<string, OpenApiSchemaProbe | unknown>;
        required?: string[];
      }
    | undefined;
const operatorApplyReceiptPersistentStore = operatorApplyReceiptExecutionRecord
  ?.properties?.persistent_store as OpenApiSchemaProbe | undefined;
const operatorApplyReceiptAuditVerification =
  billingSupportTicketsPostReceiptSchema?.properties
    ?.audit_verification_result as
    | { properties?: Record<string, OpenApiSchemaProbe | unknown> }
    | undefined;
const operatorApplyReceiptSupportActionLog =
  billingSupportTicketsPostReceiptSchema?.properties?.support_action_log as
    | OpenApiSchemaProbe
    | undefined;
const operatorApplyReceiptSupportActionLogReceipt =
  operatorApplyReceiptSupportActionLog?.anyOf?.find((schema) =>
    schema.required?.includes("persisted"),
  );
const operatorApplyReceiptCloseoutStatus =
  operatorApplyReceiptSupportActionLogReceipt?.properties?.closeout_status as
    | OpenApiSchemaProbe
    | undefined;
const operatorApplyReceiptCloseoutReadiness =
  operatorApplyReceiptSupportActionLogReceipt?.properties
    ?.closeout_readiness as OpenApiSchemaProbe | undefined;
const operatorApplyReceiptCloseoutAction =
  operatorApplyReceiptSupportActionLogReceipt?.properties?.closeout_action as
    | OpenApiSchemaProbe
    | undefined;
const operatorApplyReceiptCloseoutActionAction =
  operatorApplyReceiptCloseoutAction?.properties?.action as
    | OpenApiSchemaProbe
    | undefined;
const operatorApplyReceiptRequestAction = billingSupportTicketsPostRequestSchema
  ?.properties?.action as { enum?: string[] } | undefined;
const operatorApplyReceiptRequestCloseoutAction =
  billingSupportTicketsPostRequestSchema?.properties?.closeout_action as
    | { enum?: string[] }
    | undefined;
const operatorApplyReceiptRequestCloseoutStatus =
  billingSupportTicketsPostRequestSchema?.properties?.closeout_status as
    | { enum?: string[] }
    | undefined;
const apiKeyRetryOutcomeRequestRetryAction =
  billingSupportTicketsPostRequestSchema?.properties?.retry_action as
    | { enum?: string[] }
    | undefined;
const apiKeyRetryOutcomeRequestRetryOutcome =
  billingSupportTicketsPostRequestSchema?.properties?.retry_outcome as
    | { enum?: string[] }
    | undefined;
const apiKeyModelsProbeFailureRequestProbeReceipt =
  billingSupportTicketsPostRequestSchema?.properties?.probe_receipt as
    | OpenApiSchemaProbe
    | undefined;
const operatorApplyReceiptStatus = billingSupportTicketsPostReceiptSchema
  ?.properties?.apply_status as { enum?: string[] } | undefined;
const operatorApplyReceiptObject = billingSupportTicketsPostReceiptSchema
  ?.properties?.object as { enum?: string[] } | undefined;
const operatorApplyBlockedReceiptObject =
  billingSupportTicketsPostBlockedReceiptSchema?.properties?.object as
    | { enum?: string[] }
    | undefined;
const supportCloseoutReceiptObject =
  billingSupportTicketsPostCloseoutReceiptSchema?.properties?.object as
    | { enum?: string[] }
    | undefined;
const supportCloseoutReceiptAppliedStatus =
  billingSupportTicketsPostCloseoutReceiptSchema?.properties?.applied_status as
    | { enum?: string[] }
    | undefined;
const supportCloseoutReceiptBlockedObject =
  billingSupportTicketsPostBlockedCloseoutReceiptSchema?.properties?.object as
    | { enum?: string[] }
    | undefined;
const supportCloseoutReplayHandoffReceiptObject =
  billingSupportTicketsPostCloseoutReplayHandoffReceiptSchema?.properties
    ?.object as { enum?: string[] } | undefined;
const supportCloseoutReplayHandoffReceiptDecision =
  billingSupportTicketsPostCloseoutReplayHandoffReceiptSchema?.properties
    ?.closeout_decision as OpenApiSchemaProbe | undefined;
const supportCloseoutReplayHandoffDurableEntries =
  billingSupportTicketsPostCloseoutReplayHandoffReceiptSchema?.properties
    ?.durable_closeout_log_entries as OpenApiSchemaProbe | undefined;
const supportCloseoutReplayHandoffDurableEntry =
  supportCloseoutReplayHandoffDurableEntries?.items as
    | OpenApiSchemaProbe
    | undefined;
const supportCloseoutReplayHandoffDurableEntryObject =
  supportCloseoutReplayHandoffDurableEntry?.properties?.object as
    | { enum?: string[] }
    | undefined;
const supportCloseoutReplayHandoffBlockedObject =
  billingSupportTicketsPostBlockedCloseoutReplayHandoffReceiptSchema?.properties
    ?.object as { enum?: string[] } | undefined;
const supportTicketFinalHandoffReceiptObject =
  billingSupportTicketsPostFinalHandoffReceiptSchema?.properties?.object as
    | { enum?: string[] }
    | undefined;
const supportTicketFinalHandoffReceiptAction =
  billingSupportTicketsPostFinalHandoffReceiptSchema?.properties?.action as
    | { enum?: string[] }
    | undefined;
const supportTicketFinalHandoffReceiptTicketState =
  billingSupportTicketsPostFinalHandoffReceiptSchema?.properties
    ?.ticket_state as { enum?: string[] } | undefined;
const supportTicketFinalHandoffBlockedObject =
  billingSupportTicketsPostBlockedFinalHandoffReceiptSchema?.properties
    ?.object as { enum?: string[] } | undefined;
const supportTicketFinalAuditGateReceiptObject =
  billingSupportTicketsPostFinalAuditGateReceiptSchema?.properties?.object as
    | { enum?: string[] }
    | undefined;
const supportTicketFinalAuditGateReceiptAction =
  billingSupportTicketsPostFinalAuditGateReceiptSchema?.properties?.action as
    | { enum?: string[] }
    | undefined;
const supportTicketFinalAuditGateReceiptStatus =
  billingSupportTicketsPostFinalAuditGateReceiptSchema?.properties
    ?.gate_status as { enum?: string[] } | undefined;
const supportTicketFinalAuditGateClosureVerification =
  billingSupportTicketsPostFinalAuditGateReceiptSchema?.properties
    ?.ticket_closure_verification as OpenApiSchemaProbe | undefined;
const supportTicketFinalAuditGateClosureVerificationAction =
  supportTicketFinalAuditGateClosureVerification?.properties
    ?.external_ticket_action as OpenApiSchemaProbe | undefined;
const supportTicketFinalAuditGateClosureVerificationStatus =
  supportTicketFinalAuditGateClosureVerification?.properties
    ?.verification_status as OpenApiSchemaProbe | undefined;
const supportTicketFinalAuditGateExternalTicketPacket =
  billingSupportTicketsPostFinalAuditGateReceiptSchema?.properties
    ?.external_ticket_action_packet as OpenApiSchemaProbe | undefined;
const supportTicketFinalAuditGateExternalTicketPacketAction =
  supportTicketFinalAuditGateExternalTicketPacket?.properties?.action as
    | OpenApiSchemaProbe
    | undefined;
const supportTicketFinalAuditGateBlockedObject =
  billingSupportTicketsPostBlockedFinalAuditGateReceiptSchema?.properties
    ?.object as { enum?: string[] } | undefined;
const externalTicketBulkResultReceiptObject =
  billingSupportTicketsPostExternalTicketBulkResultReceiptSchema?.properties
    ?.object as { enum?: string[] } | undefined;
const externalTicketBulkResultReceiptAction =
  billingSupportTicketsPostExternalTicketBulkResultReceiptSchema?.properties
    ?.action as { enum?: string[] } | undefined;
const externalTicketBulkResultReceiptRows =
  billingSupportTicketsPostExternalTicketBulkResultReceiptSchema?.properties
    ?.result_rows as OpenApiSchemaProbe | undefined;
const externalTicketBulkResultReceiptRow =
  externalTicketBulkResultReceiptRows?.items as OpenApiSchemaProbe | undefined;
const externalTicketBulkResultReceiptDurableEntries =
  billingSupportTicketsPostExternalTicketBulkResultReceiptSchema?.properties
    ?.durable_closeout_log_entries as OpenApiSchemaProbe | undefined;
const externalTicketBulkResultReceiptDurableEntry =
  externalTicketBulkResultReceiptDurableEntries?.items as
    | OpenApiSchemaProbe
    | undefined;
const externalTicketBulkResultReceiptDurableEntryObject =
  externalTicketBulkResultReceiptDurableEntry?.properties?.object as
    | { enum?: string[] }
    | undefined;
const externalTicketBulkBlockedResultReceiptObject =
  billingSupportTicketsPostBlockedExternalTicketBulkResultReceiptSchema
    ?.properties?.object as { enum?: string[] } | undefined;
const supportCloseoutReconciliationPostObject =
  billingSupportTicketsPostCloseoutReconciliationSchema?.properties?.object as
    | { enum?: string[] }
    | undefined;
const apiKeyCreateFailureReceiptObject =
  billingSupportTicketsPostApiKeyCreateFailureReceiptSchema?.properties
    ?.object as { enum?: string[] } | undefined;
const apiKeyCreateFailureReceiptAction =
  billingSupportTicketsPostApiKeyCreateFailureReceiptSchema?.properties
    ?.action as { enum?: string[] } | undefined;
const apiKeyCreateFailureReceiptRetryGuidance =
  billingSupportTicketsPostApiKeyCreateFailureReceiptSchema?.properties
    ?.retry_guidance as
    | {
        properties?: Record<string, OpenApiSchemaProbe | unknown>;
        required?: string[];
      }
    | undefined;
const apiKeyCreateFailureReceiptRetryGuidanceObject =
  apiKeyCreateFailureReceiptRetryGuidance?.properties?.object as
    | { enum?: string[] }
    | undefined;
const apiKeyCreateFailureReceiptRetryAction =
  apiKeyCreateFailureReceiptRetryGuidance?.properties?.recommended_action as
    | { enum?: string[] }
    | undefined;
const apiKeyCreateFailureReceiptRetryAllowed =
  apiKeyCreateFailureReceiptRetryGuidance?.properties?.retry_allowed as
    | OpenApiSchemaProbe
    | undefined;
const apiKeyCreateFailureReceiptOperatorSteps =
  apiKeyCreateFailureReceiptRetryGuidance?.properties?.operator_steps as
    | OpenApiSchemaProbe
    | undefined;
const apiKeyCreateFailureReceiptSummary =
  billingSupportTicketsPostApiKeyCreateFailureReceiptSchema?.properties
    ?.server_diagnostic_summary as
    | {
        properties?: Record<string, OpenApiSchemaProbe | unknown>;
        required?: string[];
      }
    | undefined;
const apiKeyCreateFailureReceiptSummaryObject =
  apiKeyCreateFailureReceiptSummary?.properties?.object as
    | { enum?: string[] }
    | undefined;
const apiKeyCreateFailureReceiptSummaryCaptured =
  apiKeyCreateFailureReceiptSummary?.properties?.captured as
    | OpenApiSchemaProbe
    | undefined;
const apiKeyCreateFailureReceiptSummaryNextActions =
  apiKeyCreateFailureReceiptSummary?.properties?.next_actions as
    | OpenApiSchemaProbe
    | undefined;
const apiKeyModelsProbeFailureReceiptObject =
  billingSupportTicketsPostApiKeyModelsProbeFailureReceiptSchema?.properties
    ?.object as { enum?: string[] } | undefined;
const apiKeyModelsProbeFailureReceiptAction =
  billingSupportTicketsPostApiKeyModelsProbeFailureReceiptSchema?.properties
    ?.action as { enum?: string[] } | undefined;
const apiKeyModelsProbeFailureReceiptProbe =
  billingSupportTicketsPostApiKeyModelsProbeFailureReceiptSchema?.properties
    ?.probe_receipt as
    | {
        properties?: Record<string, OpenApiSchemaProbe | unknown>;
        required?: string[];
      }
    | undefined;
const apiKeyModelsProbeFailureReceiptProbeObject =
  apiKeyModelsProbeFailureReceiptProbe?.properties?.object as
    | { enum?: string[] }
    | undefined;
const apiKeyModelsProbeFailureReceiptPlaintextPolicy =
  billingSupportTicketsPostApiKeyModelsProbeFailureReceiptSchema?.properties
    ?.plaintext_key_policy as
    | {
        properties?: Record<string, OpenApiSchemaProbe | unknown>;
        required?: string[];
      }
    | undefined;
const apiKeyModelsProbeFailureReceiptPlaintextPolicyObject =
  apiKeyModelsProbeFailureReceiptPlaintextPolicy?.properties?.object as
    | { enum?: string[] }
    | undefined;
const apiKeyModelsProbeFailureReceiptPlaintextAllowed =
  apiKeyModelsProbeFailureReceiptPlaintextPolicy?.properties
    ?.plaintext_key_allowed as { enum?: boolean[]; type?: string } | undefined;
const apiKeyModelsProbeFailureReceiptOmitFields =
  apiKeyModelsProbeFailureReceiptPlaintextPolicy?.properties
    ?.receipt_must_omit_fields as OpenApiSchemaProbe | undefined;
const apiKeyModelsProbeFailureReceiptSanitization =
  billingSupportTicketsPostApiKeyModelsProbeFailureReceiptSchema?.properties
    ?.probe_receipt_sanitization as
    | {
        properties?: Record<string, OpenApiSchemaProbe | unknown>;
        required?: string[];
      }
    | undefined;
const apiKeyModelsProbeFailureReceiptSanitizationObject =
  apiKeyModelsProbeFailureReceiptSanitization?.properties?.object as
    | { enum?: string[] }
    | undefined;
const apiKeyModelsProbeFailureReceiptSanitized =
  apiKeyModelsProbeFailureReceiptSanitization?.properties?.sanitized as
    | { enum?: boolean[]; type?: string }
    | undefined;
const apiKeyModelsProbeFailureReceiptRedactedFields =
  apiKeyModelsProbeFailureReceiptSanitization?.properties?.redacted_fields as
    | OpenApiSchemaProbe
    | undefined;
const apiKeyModelsProbeFailureReceiptRecommendation =
  billingSupportTicketsPostApiKeyModelsProbeFailureReceiptSchema?.properties
    ?.support_closeout_recommendation as
    | {
        properties?: Record<string, OpenApiSchemaProbe | unknown>;
        required?: string[];
      }
    | undefined;
const apiKeyModelsProbeFailureReceiptRecommendedNextAction =
  apiKeyModelsProbeFailureReceiptRecommendation?.properties
    ?.recommended_next_action as { enum?: string[] } | undefined;
const apiKeyModelsProbeFailureReceiptCloseoutAction =
  billingSupportTicketsPostApiKeyModelsProbeFailureReceiptSchema?.properties
    ?.probe_closeout_action as
    | {
        properties?: Record<string, OpenApiSchemaProbe | unknown>;
        required?: string[];
      }
    | undefined;
const apiKeyModelsProbeFailureReceiptCloseoutActionAction =
  apiKeyModelsProbeFailureReceiptCloseoutAction?.properties?.action as
    | { enum?: string[] }
    | undefined;
const apiKeyModelsProbeFailureReceiptCloseoutActionBody =
  apiKeyModelsProbeFailureReceiptCloseoutAction?.properties?.request_body as
    | {
        properties?: Record<string, OpenApiSchemaProbe | unknown>;
        required?: string[];
      }
    | undefined;
const apiKeyModelsProbeFailureReceiptCloseoutActionBodyAction =
  apiKeyModelsProbeFailureReceiptCloseoutActionBody?.properties?.action as
    | { enum?: string[] }
    | undefined;
const apiKeyAuthenticatedSmokeRequestSmokeResult =
  billingSupportTicketsPostRequestSchema?.properties?.smoke_result as
    | OpenApiSchemaProbe
    | undefined;
const apiKeyLimitReadinessReviewRequestSummary =
  billingSupportTicketsPostRequestSchema?.properties?.key_limit_summary as
    | OpenApiSchemaProbe
    | undefined;
const apiKeyLimitReadinessReviewRequestSupport =
  billingSupportTicketsPostRequestSchema?.properties?.key_limit_support as
    | OpenApiSchemaProbe
    | undefined;
const apiKeyAuthenticatedSmokeReceiptObject =
  billingSupportTicketsPostApiKeyAuthenticatedSmokeReceiptSchema?.properties
    ?.object as { enum?: string[] } | undefined;
const apiKeyAuthenticatedSmokeReceiptAction =
  billingSupportTicketsPostApiKeyAuthenticatedSmokeReceiptSchema?.properties
    ?.action as { enum?: string[] } | undefined;
const apiKeyAuthenticatedSmokeReceiptApplyStatus =
  billingSupportTicketsPostApiKeyAuthenticatedSmokeReceiptSchema?.properties
    ?.apply_status as { enum?: string[] } | undefined;
const apiKeyAuthenticatedSmokeReceiptPlaintextPolicy =
  billingSupportTicketsPostApiKeyAuthenticatedSmokeReceiptSchema?.properties
    ?.plaintext_key_policy as
    | {
        properties?: Record<string, OpenApiSchemaProbe | unknown>;
        required?: string[];
      }
    | undefined;
const apiKeyAuthenticatedSmokeReceiptPlaintextPolicyObject =
  apiKeyAuthenticatedSmokeReceiptPlaintextPolicy?.properties?.object as
    | { enum?: string[] }
    | undefined;
const apiKeyAuthenticatedSmokeReceiptPlaintextAllowed =
  apiKeyAuthenticatedSmokeReceiptPlaintextPolicy?.properties
    ?.plaintext_key_allowed as { enum?: boolean[]; type?: string } | undefined;
const apiKeyAuthenticatedSmokeReceiptOmitFields =
  apiKeyAuthenticatedSmokeReceiptPlaintextPolicy?.properties
    ?.receipt_must_omit_fields as OpenApiSchemaProbe | undefined;
const apiKeyAuthenticatedSmokeReceiptContract =
  billingSupportTicketsPostApiKeyAuthenticatedSmokeReceiptSchema?.properties
    ?.smoke_contract as
    | {
        properties?: Record<string, OpenApiSchemaProbe | unknown>;
        required?: string[];
      }
    | undefined;
const apiKeyAuthenticatedSmokeReceiptContractObject =
  apiKeyAuthenticatedSmokeReceiptContract?.properties?.object as
    | { enum?: string[] }
    | undefined;
const apiKeyAuthenticatedSmokeReceiptContractSource =
  apiKeyAuthenticatedSmokeReceiptContract?.properties?.source_object as
    | { enum?: string[] }
    | undefined;
const apiKeyAuthenticatedSmokeReceiptResult =
  billingSupportTicketsPostApiKeyAuthenticatedSmokeReceiptSchema?.properties
    ?.smoke_result as
    | {
        properties?: Record<string, OpenApiSchemaProbe | unknown>;
        required?: string[];
      }
    | undefined;
const apiKeyAuthenticatedSmokeReceiptResultObject =
  apiKeyAuthenticatedSmokeReceiptResult?.properties?.object as
    | { enum?: string[] }
    | undefined;
const apiKeyAuthenticatedSmokeReceiptSanitization =
  billingSupportTicketsPostApiKeyAuthenticatedSmokeReceiptSchema?.properties
    ?.smoke_result_sanitization as
    | {
        properties?: Record<string, OpenApiSchemaProbe | unknown>;
        required?: string[];
      }
    | undefined;
const apiKeyAuthenticatedSmokeReceiptSanitizationObject =
  apiKeyAuthenticatedSmokeReceiptSanitization?.properties?.object as
    | { enum?: string[] }
    | undefined;
const apiKeyAuthenticatedSmokeReceiptSanitized =
  apiKeyAuthenticatedSmokeReceiptSanitization?.properties?.sanitized as
    | { enum?: boolean[]; type?: string }
    | undefined;
const apiKeyAuthenticatedSmokeReceiptRedactedFieldPaths =
  apiKeyAuthenticatedSmokeReceiptSanitization?.properties
    ?.redacted_field_paths as OpenApiSchemaProbe | undefined;
const apiKeyAuthenticatedSmokeReceiptStatus =
  billingSupportTicketsPostApiKeyAuthenticatedSmokeReceiptSchema?.properties
    ?.smoke_status as { enum?: string[] } | undefined;
const apiKeyAuthenticatedSmokeReceiptRecommendation =
  billingSupportTicketsPostApiKeyAuthenticatedSmokeReceiptSchema?.properties
    ?.support_closeout_recommendation as
    | {
        properties?: Record<string, OpenApiSchemaProbe | unknown>;
        required?: string[];
      }
    | undefined;
const apiKeyAuthenticatedSmokeReceiptRecommendationObject =
  apiKeyAuthenticatedSmokeReceiptRecommendation?.properties?.object as
    | { enum?: string[] }
    | undefined;
const apiKeyAuthenticatedSmokeReceiptRecommendedNextAction =
  apiKeyAuthenticatedSmokeReceiptRecommendation?.properties
    ?.recommended_next_action as { enum?: string[] } | undefined;
const apiKeyLimitReadinessReviewReceiptObject =
  billingSupportTicketsPostApiKeyLimitReadinessReviewReceiptSchema?.properties
    ?.object as { enum?: string[] } | undefined;
const apiKeyLimitReadinessReviewReceiptAction =
  billingSupportTicketsPostApiKeyLimitReadinessReviewReceiptSchema?.properties
    ?.action as { enum?: string[] } | undefined;
const apiKeyLimitReadinessReviewReceiptSummary =
  billingSupportTicketsPostApiKeyLimitReadinessReviewReceiptSchema?.properties
    ?.key_limit_summary as
    | {
        properties?: Record<string, OpenApiSchemaProbe | unknown>;
        required?: string[];
      }
    | undefined;
const apiKeyLimitReadinessReviewReceiptSupport =
  billingSupportTicketsPostApiKeyLimitReadinessReviewReceiptSchema?.properties
    ?.key_limit_support as
    | {
        properties?: Record<string, OpenApiSchemaProbe | unknown>;
        required?: string[];
      }
    | undefined;
const apiKeyLimitReadinessReviewReceiptStatus =
  billingSupportTicketsPostApiKeyLimitReadinessReviewReceiptSchema?.properties
    ?.review_status as { enum?: string[] } | undefined;
const apiKeyLimitReadinessReviewReceiptRecommendation =
  billingSupportTicketsPostApiKeyLimitReadinessReviewReceiptSchema?.properties
    ?.support_closeout_recommendation as
    | {
        properties?: Record<string, OpenApiSchemaProbe | unknown>;
        required?: string[];
      }
    | undefined;
const apiKeyLimitReadinessReviewReceiptRecommendationObject =
  apiKeyLimitReadinessReviewReceiptRecommendation?.properties?.object as
    | { enum?: string[] }
    | undefined;
const apiKeyLimitReadinessReviewReceiptRecommendedNextAction =
  apiKeyLimitReadinessReviewReceiptRecommendation?.properties
    ?.recommended_next_action as { enum?: string[] } | undefined;
const limitReadinessDispatchReceiptObject =
  billingSupportTicketsPostLimitReadinessDispatchReceiptSchema?.properties
    ?.object as { enum?: string[] } | undefined;
const limitReadinessDispatchReceiptAction =
  billingSupportTicketsPostLimitReadinessDispatchReceiptSchema?.properties
    ?.action as { enum?: string[] } | undefined;
const limitReadinessDispatchReceiptApplyStatus =
  billingSupportTicketsPostLimitReadinessDispatchReceiptSchema?.properties
    ?.apply_status as { enum?: string[] } | undefined;
const limitReadinessDispatchReceiptClearCloseout =
  billingSupportTicketsPostLimitReadinessDispatchReceiptSchema?.properties
    ?.clear_closeout_dispatch as OpenApiSchemaProbe | undefined;
const limitReadinessDispatchReceiptExecutionGate =
  billingSupportTicketsPostLimitReadinessDispatchReceiptSchema?.properties
    ?.dispatch_execution_gate as
    | {
        properties?: Record<string, OpenApiSchemaProbe | unknown>;
        required?: string[];
      }
    | undefined;
const limitReadinessDispatchReceiptExecutionGateObject =
  limitReadinessDispatchReceiptExecutionGate?.properties?.object as
    | { enum?: string[] }
    | undefined;
const limitReadinessDispatchReceiptRemediation =
  billingSupportTicketsPostLimitReadinessDispatchReceiptSchema?.properties
    ?.remediation_dispatch as OpenApiSchemaProbe | undefined;
const limitReadinessDispatchReceiptSupportActionLog =
  billingSupportTicketsPostLimitReadinessDispatchReceiptSchema?.properties
    ?.support_action_log as
    | {
        properties?: Record<string, OpenApiSchemaProbe | unknown>;
        required?: string[];
      }
    | undefined;
const limitReadinessDispatchReceiptSupportActionLogObject =
  limitReadinessDispatchReceiptSupportActionLog?.properties?.object as
    | { enum?: string[] }
    | undefined;
const limitReadinessDispatchReceiptNextOperatorStep =
  billingSupportTicketsPostLimitReadinessDispatchReceiptSchema?.properties
    ?.next_operator_step as OpenApiSchemaProbe | undefined;
const limitReadinessDispatchBlockedReceiptObject =
  billingSupportTicketsPostBlockedLimitReadinessDispatchReceiptSchema
    ?.properties?.object as { enum?: string[] } | undefined;
const limitReadinessDispatchBlockedReceiptSupportActionLog =
  billingSupportTicketsPostBlockedLimitReadinessDispatchReceiptSchema
    ?.properties?.support_action_log as OpenApiSchemaProbe | undefined;
const limitReadinessDispatchBlockedReceiptExecutionGate =
  billingSupportTicketsPostBlockedLimitReadinessDispatchReceiptSchema
    ?.properties?.dispatch_execution_gate as OpenApiSchemaProbe | undefined;
const limitReadinessDispatchBlockedReceiptNextOperatorStep =
  billingSupportTicketsPostBlockedLimitReadinessDispatchReceiptSchema
    ?.properties?.next_operator_step as OpenApiSchemaProbe | undefined;
const apiKeyRetryOutcomeReceiptObject =
  billingSupportTicketsPostApiKeyRetryOutcomeReceiptSchema?.properties
    ?.object as { enum?: string[] } | undefined;
const apiKeyRetryOutcomeReceiptAction =
  billingSupportTicketsPostApiKeyRetryOutcomeReceiptSchema?.properties
    ?.action as { enum?: string[] } | undefined;
const apiKeyRetryOutcomeReceiptApplyStatus =
  billingSupportTicketsPostApiKeyRetryOutcomeReceiptSchema?.properties
    ?.apply_status as { enum?: string[] } | undefined;
const apiKeyRetryOutcomeReceiptRetryAction =
  billingSupportTicketsPostApiKeyRetryOutcomeReceiptSchema?.properties
    ?.retry_action as { enum?: string[] } | undefined;
const apiKeyRetryOutcomeReceiptRetryOutcome =
  billingSupportTicketsPostApiKeyRetryOutcomeReceiptSchema?.properties
    ?.retry_outcome as { enum?: string[] } | undefined;
const apiKeyRetryOutcomeReceiptCloseoutRecommendation =
  billingSupportTicketsPostApiKeyRetryOutcomeReceiptSchema?.properties
    ?.support_closeout_recommendation as
    | {
        properties?: Record<string, OpenApiSchemaProbe | unknown>;
        required?: string[];
      }
    | undefined;
const apiKeyRetryOutcomeReceiptCloseoutRecommendationObject =
  apiKeyRetryOutcomeReceiptCloseoutRecommendation?.properties?.object as
    | { enum?: string[] }
    | undefined;
const apiKeyRetryOutcomeReceiptRecommendedNextAction =
  apiKeyRetryOutcomeReceiptCloseoutRecommendation?.properties
    ?.recommended_next_action as { enum?: string[] } | undefined;
const apiKeyRetryOutcomeReceiptCloseoutAction =
  billingSupportTicketsPostApiKeyRetryOutcomeReceiptSchema?.properties
    ?.retry_closeout_action as
    | {
        properties?: Record<string, OpenApiSchemaProbe | unknown>;
        required?: string[];
      }
    | undefined;
const apiKeyRetryOutcomeReceiptCloseoutActionObject =
  apiKeyRetryOutcomeReceiptCloseoutAction?.properties?.object as
    | { enum?: string[] }
    | undefined;
const apiKeyRetryOutcomeReceiptCloseoutActionAction =
  apiKeyRetryOutcomeReceiptCloseoutAction?.properties?.action as
    | { enum?: string[] }
    | undefined;
const apiKeyRetryOutcomeReceiptCloseoutActionRequestBody =
  apiKeyRetryOutcomeReceiptCloseoutAction?.properties?.request_body as
    | {
        properties?: Record<string, OpenApiSchemaProbe | unknown>;
        required?: string[];
      }
    | undefined;
const apiKeyRetryOutcomeReceiptCloseoutActionRequestAction =
  apiKeyRetryOutcomeReceiptCloseoutActionRequestBody?.properties?.action as
    | { enum?: string[] }
    | undefined;
const apiKeyRetryOutcomeBlockedReceiptObject =
  billingSupportTicketsPostBlockedApiKeyRetryOutcomeReceiptSchema?.properties
    ?.object as { enum?: string[] } | undefined;

if (
  !billingSupportTicketsPostOperation?.security?.length ||
  !billingSupportTicketsPostRequestSchema?.required?.includes("action") ||
  !operatorApplyReceiptRequestAction?.enum?.includes(
    "apply_operator_request",
  ) ||
  !operatorApplyReceiptRequestAction.enum.includes("apply_closeout_action") ||
  !operatorApplyReceiptRequestAction.enum.includes("apply_closeout_batch") ||
  !operatorApplyReceiptRequestAction.enum.includes(
    "dispatch_limit_readiness_remediation",
  ) ||
  !operatorApplyReceiptRequestAction.enum.includes(
    "apply_closeout_replay_handoff",
  ) ||
  !operatorApplyReceiptRequestAction.enum.includes(
    "record_api_key_retry_outcome",
  ) ||
  !operatorApplyReceiptRequestAction.enum.includes(
    "record_api_key_authenticated_smoke_result",
  ) ||
  !operatorApplyReceiptRequestAction.enum.includes(
    "record_api_key_limit_readiness_review",
  ) ||
  !operatorApplyReceiptRequestAction.enum.includes(
    "apply_support_ticket_final_handoff",
  ) ||
  !operatorApplyReceiptRequestAction.enum.includes(
    "record_final_timeline_attachment_coverage",
  ) ||
  !operatorApplyReceiptRequestAction.enum.includes(
    "apply_support_ticket_final_audit_gate",
  ) ||
  !operatorApplyReceiptRequestAction.enum.includes(
    "record_external_ticket_bulk_handoff_result",
  ) ||
  !operatorApplyReceiptRequestAction.enum.includes(
    "reconcile_closeout_history",
  ) ||
  !billingSupportTicketsPostRequestSchema.properties?.applied_status ||
  !billingSupportTicketsPostRequestSchema.properties?.limit ||
  !billingSupportTicketsPostRequestSchema.properties?.action_log_id ||
  !billingSupportTicketsPostRequestSchema.properties?.lead_decision ||
  !billingSupportTicketsPostRequestSchema.properties?.selected_receipt_ids ||
  !billingSupportTicketsPostRequestSchema.properties?.selected_action_log_ids ||
  !billingSupportTicketsPostRequestSchema.properties?.select_all_matching ||
  !billingSupportTicketsPostRequestSchema.properties?.source_batch_id ||
  !billingSupportTicketsPostRequestSchema.properties
    ?.source_child_receipt_ids ||
  !billingSupportTicketsPostRequestSchema.properties?.replay_audit_status ||
  !billingSupportTicketsPostRequestSchema.properties?.expected_decision ||
  !billingSupportTicketsPostRequestSchema.properties?.final_ticket_decision ||
  !billingSupportTicketsPostRequestSchema.properties
    ?.durable_closeout_log_entry_ids ||
  !billingSupportTicketsPostRequestSchema.properties
    ?.expected_persisted_status ||
  !billingSupportTicketsPostRequestSchema.properties
    ?.final_handoff_receipt_id ||
  !billingSupportTicketsPostRequestSchema.properties
    ?.required_attachment_hrefs ||
  !billingSupportTicketsPostRequestSchema.properties
    ?.verified_attachment_hrefs ||
  !billingSupportTicketsPostRequestSchema.properties?.expected_gate_status ||
  !billingSupportTicketsPostRequestSchema.properties
    ?.final_handoff_receipt_ids ||
  !billingSupportTicketsPostRequestSchema.properties?.retry_action ||
  !billingSupportTicketsPostRequestSchema.properties?.retry_outcome ||
  !billingSupportTicketsPostRequestSchema.properties?.source_action_log_id ||
  !apiKeyRetryOutcomeRequestRetryAction?.enum?.includes("check_readiness") ||
  !apiKeyRetryOutcomeRequestRetryAction.enum.includes("refresh_session") ||
  !apiKeyRetryOutcomeRequestRetryAction.enum.includes("retry_create_key") ||
  !apiKeyRetryOutcomeRequestRetryOutcome?.enum?.includes("key_created") ||
  !apiKeyRetryOutcomeRequestRetryOutcome.enum.includes("readiness_blocked") ||
  !apiKeyRetryOutcomeRequestRetryOutcome.enum.includes("retry_failed") ||
  !apiKeyRetryOutcomeRequestRetryOutcome.enum.includes(
    "session_refresh_required",
  ) ||
  !operatorApplyReceiptRequestCloseoutAction?.enum?.includes("close_ticket") ||
  !operatorApplyReceiptRequestCloseoutAction.enum.includes("attach_evidence") ||
  !operatorApplyReceiptRequestCloseoutStatus?.enum?.includes(
    "ready_to_close",
  ) ||
  !operatorApplyReceiptRequestCloseoutStatus.enum.includes(
    "missing_required_evidence",
  ) ||
  !operatorApplyReceiptObject?.enum?.includes(
    "billing_support_operator_apply_receipt",
  ) ||
  !billingSupportTicketsPostReceiptSchema?.required?.includes(
    "execution_record",
  ) ||
  !billingSupportTicketsPostReceiptSchema?.required?.includes(
    "audit_verification_result",
  ) ||
  !billingSupportTicketsPostReceiptSchema?.required?.includes(
    "next_heartbeat_input",
  ) ||
  !billingSupportTicketsPostReceiptSchema.required.includes(
    "support_action_log",
  ) ||
  !operatorApplyReceiptStatus?.enum?.includes("recorded") ||
  !operatorApplyReceiptStatus.enum.includes("dry_run_recorded") ||
  !operatorApplyReceiptStatus.enum.includes("blocked") ||
  !operatorApplyReceiptExecutionRecord?.properties
    ?.missing_required_evidence_hrefs ||
  !operatorApplyReceiptExecutionRecord.required?.includes("action_log_id") ||
  !operatorApplyReceiptExecutionRecord.properties?.action_log_id ||
  !operatorApplyReceiptPersistentStore?.enum?.includes("support_action_log") ||
  !billingSupportTicketsPostReceiptSchema.properties?.support_action_log ||
  !operatorApplyReceiptSupportActionLogReceipt?.required?.includes(
    "closeout_href",
  ) ||
  !operatorApplyReceiptSupportActionLogReceipt.required.includes(
    "closeout_status",
  ) ||
  !operatorApplyReceiptSupportActionLogReceipt.required.includes(
    "close_ticket_allowed",
  ) ||
  !operatorApplyReceiptSupportActionLogReceipt.required.includes(
    "closeout_readiness",
  ) ||
  !operatorApplyReceiptSupportActionLogReceipt.required.includes(
    "closeout_action",
  ) ||
  !operatorApplyReceiptCloseoutStatus?.enum?.includes("ready_to_close") ||
  !operatorApplyReceiptCloseoutStatus.enum.includes(
    "missing_required_evidence",
  ) ||
  !operatorApplyReceiptCloseoutReadiness?.required?.includes(
    "close_ticket_allowed",
  ) ||
  !operatorApplyReceiptCloseoutReadiness.required.includes(
    "next_operator_step",
  ) ||
  !operatorApplyReceiptCloseoutAction?.required?.includes("request_body") ||
  !operatorApplyReceiptCloseoutAction.required.includes("next_operator_step") ||
  !operatorApplyReceiptCloseoutActionAction?.enum?.includes("close_ticket") ||
  !operatorApplyReceiptCloseoutActionAction.enum.includes("attach_evidence") ||
  !operatorApplyReceiptExecutionRecord.properties?.close_ticket_recorded ||
  !operatorApplyReceiptExecutionRecord.properties?.reopen_queue_recorded ||
  !operatorApplyReceiptExecutionRecord.properties?.wait_for_receipt_recorded ||
  !operatorApplyReceiptAuditVerification?.properties?.verification_status ||
  !operatorApplyReceiptAuditVerification.properties?.verification_href ||
  !operatorApplyBlockedReceiptObject?.enum?.includes(
    "billing_support_operator_apply_receipt",
  ) ||
  !supportCloseoutReceiptObject?.enum?.includes(
    "billing_support_action_log_closeout_receipt",
  ) ||
  !supportCloseoutReceiptAppliedStatus?.enum?.includes("recorded") ||
  !supportCloseoutReceiptAppliedStatus.enum.includes("blocked") ||
  !billingSupportTicketsPostCloseoutReceiptSchema?.required?.includes(
    "source_action_log",
  ) ||
  !billingSupportTicketsPostCloseoutReceiptSchema.required.includes(
    "next_heartbeat_input",
  ) ||
  !billingSupportTicketsPostCloseoutReceiptSchema.required.includes(
    "blocked_reasons",
  ) ||
  !billingSupportTicketsPostCloseoutBatchReceiptSchema?.required?.includes(
    "receipts",
  ) ||
  !billingSupportTicketsPostCloseoutBatchReceiptSchema.required.includes(
    "selected_receipt_ids",
  ) ||
  !billingSupportTicketsPostCloseoutBatchReceiptSchema.required.includes(
    "recorded_count",
  ) ||
  !billingSupportTicketsPostCloseoutBatchReceiptSchema.required.includes(
    "blocked_count",
  ) ||
  !billingSupportTicketsPostCloseoutBatchReceiptSchema.required.includes(
    "next_heartbeat_input",
  ) ||
  !supportCloseoutReplayHandoffReceiptObject?.enum?.includes(
    "billing_support_closeout_replay_handoff_receipt",
  ) ||
  !billingSupportTicketsPostCloseoutReplayHandoffReceiptSchema?.required?.includes(
    "replay_handoff",
  ) ||
  !billingSupportTicketsPostCloseoutReplayHandoffReceiptSchema.required.includes(
    "closeout_decision",
  ) ||
  !billingSupportTicketsPostCloseoutReplayHandoffReceiptSchema.required.includes(
    "unresolved_blocked_receipt_ids",
  ) ||
  !billingSupportTicketsPostCloseoutReplayHandoffReceiptSchema.required.includes(
    "durable_closeout_log_entries",
  ) ||
  !supportCloseoutReplayHandoffDurableEntryObject?.enum?.includes(
    "billing_support_closeout_replay_handoff_log_entry",
  ) ||
  !supportCloseoutReplayHandoffDurableEntry?.required?.includes("href") ||
  !supportCloseoutReplayHandoffDurableEntry.required.includes(
    "source_batch_id",
  ) ||
  !supportCloseoutReplayHandoffDurableEntry.required.includes(
    "closeout_status",
  ) ||
  !supportCloseoutReplayHandoffReceiptDecision?.enum?.includes(
    "close_ticket",
  ) ||
  !supportCloseoutReplayHandoffReceiptDecision.enum.includes("hold_ticket") ||
  !supportCloseoutReplayHandoffBlockedObject?.enum?.includes(
    "billing_support_closeout_replay_handoff_receipt",
  ) ||
  !supportTicketFinalHandoffReceiptObject?.enum?.includes(
    "billing_support_ticket_final_handoff_apply_receipt",
  ) ||
  !supportTicketFinalHandoffReceiptAction?.enum?.includes(
    "apply_support_ticket_final_handoff",
  ) ||
  !supportTicketFinalHandoffReceiptTicketState?.enum?.includes("closed") ||
  !supportTicketFinalHandoffReceiptTicketState.enum.includes("held_open") ||
  !billingSupportTicketsPostFinalHandoffReceiptSchema?.required?.includes(
    "durable_closeout_log_entries",
  ) ||
  !billingSupportTicketsPostFinalHandoffReceiptSchema.required.includes(
    "requested_closeout_log_entry_ids",
  ) ||
  !supportTicketFinalHandoffBlockedObject?.enum?.includes(
    "billing_support_ticket_final_handoff_apply_receipt",
  ) ||
  !supportTicketFinalAuditGateReceiptObject?.enum?.includes(
    "billing_support_ticket_final_audit_gate_receipt",
  ) ||
  !supportTicketFinalAuditGateReceiptAction?.enum?.includes(
    "apply_support_ticket_final_audit_gate",
  ) ||
  !supportTicketFinalAuditGateReceiptStatus?.enum?.includes("ready_to_close") ||
  !supportTicketFinalAuditGateReceiptStatus.enum.includes("hold_open") ||
  !billingSupportTicketsPostFinalAuditGateReceiptSchema?.required?.includes(
    "ticket_closure_verification",
  ) ||
  !billingSupportTicketsPostFinalAuditGateReceiptSchema.required.includes(
    "external_ticket_action_packet",
  ) ||
  !supportTicketFinalAuditGateClosureVerification?.required?.includes(
    "closeout_log_filter_href",
  ) ||
  !supportTicketFinalAuditGateClosureVerification.required.includes(
    "external_ticket_action",
  ) ||
  !supportTicketFinalAuditGateClosureVerification.required.includes(
    "ready_for_external_close",
  ) ||
  !supportTicketFinalAuditGateClosureVerificationAction?.enum?.includes(
    "attach_receipt_and_close_ticket",
  ) ||
  !supportTicketFinalAuditGateClosureVerificationAction.enum.includes(
    "repair_gate_before_close",
  ) ||
  !supportTicketFinalAuditGateClosureVerificationStatus?.enum?.includes(
    "close_ready",
  ) ||
  !supportTicketFinalAuditGateClosureVerificationStatus.enum.includes(
    "coverage_required",
  ) ||
  !supportTicketFinalAuditGateExternalTicketPacket?.required?.includes(
    "ticket_note_template",
  ) ||
  !supportTicketFinalAuditGateExternalTicketPacket.required.includes(
    "evidence_hrefs",
  ) ||
  !supportTicketFinalAuditGateExternalTicketPacketAction?.enum?.includes(
    "attach_receipt_and_close_ticket",
  ) ||
  !supportTicketFinalAuditGateBlockedObject?.enum?.includes(
    "billing_support_ticket_final_audit_gate_receipt",
  ) ||
  !externalTicketBulkResultReceiptObject?.enum?.includes(
    "billing_support_external_ticket_bulk_handoff_result_receipt",
  ) ||
  !externalTicketBulkResultReceiptAction?.enum?.includes(
    "record_external_ticket_bulk_handoff_result",
  ) ||
  !billingSupportTicketsPostExternalTicketBulkResultReceiptSchema?.required?.includes(
    "result_rows",
  ) ||
  !billingSupportTicketsPostExternalTicketBulkResultReceiptSchema.required.includes(
    "summary",
  ) ||
  !billingSupportTicketsPostExternalTicketBulkResultReceiptSchema.required.includes(
    "durable_closeout_log_entries",
  ) ||
  !billingSupportTicketsPostExternalTicketBulkResultReceiptSchema.required.includes(
    "support_closeout_log_href",
  ) ||
  !externalTicketBulkResultReceiptRow?.required?.includes(
    "final_audit_gate_receipt_id",
  ) ||
  !externalTicketBulkResultReceiptRow.required.includes(
    "source_action_log_id",
  ) ||
  !externalTicketBulkResultReceiptRow.required.includes(
    "source_closeout_log_entry_id",
  ) ||
  !externalTicketBulkResultReceiptRow.required.includes("result") ||
  !externalTicketBulkResultReceiptDurableEntryObject?.enum?.includes(
    "billing_support_external_ticket_bulk_handoff_result_log_entry",
  ) ||
  !externalTicketBulkResultReceiptDurableEntry?.required?.includes("href") ||
  !externalTicketBulkResultReceiptDurableEntry.required.includes(
    "durable_external_ticket_bulk_handoff_result_receipt_id",
  ) ||
  !externalTicketBulkBlockedResultReceiptObject?.enum?.includes(
    "billing_support_external_ticket_bulk_handoff_result_receipt",
  ) ||
  !supportTicketAttachmentCoverageReceiptObject?.enum?.includes(
    "billing_support_ticket_final_timeline_attachment_coverage_receipt",
  ) ||
  !supportTicketAttachmentCoverageBlockedObject?.enum?.includes(
    "billing_support_ticket_final_timeline_attachment_coverage_receipt",
  ) ||
  !billingSupportTicketsPostBlockedCloseoutBatchReceiptSchema?.required?.includes(
    "skipped",
  ) ||
  !supportCloseoutReceiptBlockedObject?.enum?.includes(
    "billing_support_action_log_closeout_receipt",
  ) ||
  !supportCloseoutReconciliationPostObject?.enum?.includes(
    "billing_support_closeout_reconciliation",
  )
) {
  failures.push(
    "POST /api/billing/support-tickets should document apply_operator_request, apply_closeout_action, apply_closeout_batch, apply_closeout_replay_handoff, apply_support_ticket_final_handoff, record_external_ticket_bulk_handoff_result, reconcile_closeout_history, operator apply receipts, support closeout receipts, replay handoff receipts, final handoff ticket-state receipts, final audit gate external_ticket_action_packet, external ticket bulk handoff result receipts, batch closeout receipts, blocker receipts, audit verification, and next heartbeat input",
  );
}

if (
  !billingSupportTicketsPostApiKeyCreateFailureReceiptSchema?.required?.includes(
    "retry_guidance",
  ) ||
  !billingSupportTicketsPostApiKeyCreateFailureReceiptSchema.required.includes(
    "server_diagnostic_summary",
  ) ||
  !billingSupportTicketsPostApiKeyCreateFailureReceiptSchema.required.includes(
    "support_action_log",
  ) ||
  !apiKeyCreateFailureReceiptObject?.enum?.includes(
    "billing_support_api_key_create_failure_receipt",
  ) ||
  !apiKeyCreateFailureReceiptAction?.enum?.includes(
    "record_api_key_create_failure",
  ) ||
  !apiKeyCreateFailureReceiptRetryGuidance?.required?.includes(
    "recommended_action",
  ) ||
  !apiKeyCreateFailureReceiptRetryGuidance.required.includes("retry_allowed") ||
  !apiKeyCreateFailureReceiptRetryGuidance.required.includes(
    "retry_endpoint",
  ) ||
  !apiKeyCreateFailureReceiptRetryGuidance.required.includes(
    "readiness_endpoint",
  ) ||
  !apiKeyCreateFailureReceiptRetryGuidance.required.includes(
    "support_ticket_endpoint",
  ) ||
  !apiKeyCreateFailureReceiptRetryGuidance.required.includes("user_message") ||
  !apiKeyCreateFailureReceiptRetryGuidance.required.includes(
    "operator_steps",
  ) ||
  !apiKeyCreateFailureReceiptRetryGuidanceObject?.enum?.includes(
    "billing_support_api_key_create_failure_retry_guidance",
  ) ||
  !apiKeyCreateFailureReceiptRetryAction?.enum?.includes("check_readiness") ||
  !apiKeyCreateFailureReceiptRetryAction.enum.includes("refresh_session") ||
  !apiKeyCreateFailureReceiptRetryAction.enum.includes("retry_create_key") ||
  apiKeyCreateFailureReceiptRetryAllowed?.type !== "boolean" ||
  apiKeyCreateFailureReceiptOperatorSteps?.type !== "array" ||
  !apiKeyCreateFailureReceiptSummary?.required?.includes("captured") ||
  !apiKeyCreateFailureReceiptSummary.required.includes("retryable") ||
  !apiKeyCreateFailureReceiptSummary.required.includes("status") ||
  !apiKeyCreateFailureReceiptSummary.required.includes("operation") ||
  !apiKeyCreateFailureReceiptSummary.required.includes("method") ||
  !apiKeyCreateFailureReceiptSummary.required.includes("endpoint") ||
  !apiKeyCreateFailureReceiptSummary.required.includes("readiness_endpoint") ||
  !apiKeyCreateFailureReceiptSummary.required.includes(
    "support_ticket_endpoint",
  ) ||
  !apiKeyCreateFailureReceiptSummary.required.includes("next_actions") ||
  !apiKeyCreateFailureReceiptSummaryObject?.enum?.includes(
    "billing_support_api_key_create_failure_server_diagnostic_summary",
  ) ||
  apiKeyCreateFailureReceiptSummaryCaptured?.type !== "boolean" ||
  apiKeyCreateFailureReceiptSummaryNextActions?.type !== "array"
) {
  failures.push(
    "/api/billing/support-tickets record_api_key_create_failure receipt should document retry_guidance and a first-class server_diagnostic_summary for support triage",
  );
}

if (
  !operatorApplyReceiptRequestAction?.enum?.includes(
    "record_api_key_models_probe_failure",
  ) ||
  apiKeyModelsProbeFailureRequestProbeReceipt?.type !== "object" ||
  !billingSupportTicketsPostApiKeyModelsProbeFailureReceiptSchema?.required?.includes(
    "probe_receipt",
  ) ||
  !billingSupportTicketsPostApiKeyModelsProbeFailureReceiptSchema.required.includes(
    "support_closeout_recommendation",
  ) ||
  !billingSupportTicketsPostApiKeyModelsProbeFailureReceiptSchema.required.includes(
    "plaintext_key_policy",
  ) ||
  !billingSupportTicketsPostApiKeyModelsProbeFailureReceiptSchema.required.includes(
    "probe_receipt_sanitization",
  ) ||
  !billingSupportTicketsPostApiKeyModelsProbeFailureReceiptSchema.required.includes(
    "probe_closeout_action",
  ) ||
  !billingSupportTicketsPostApiKeyModelsProbeFailureReceiptSchema.required.includes(
    "support_action_log",
  ) ||
  !apiKeyModelsProbeFailureReceiptObject?.enum?.includes(
    "billing_support_api_key_models_probe_failure_receipt",
  ) ||
  !apiKeyModelsProbeFailureReceiptAction?.enum?.includes(
    "record_api_key_models_probe_failure",
  ) ||
  !apiKeyModelsProbeFailureReceiptProbe?.required?.includes("endpoint") ||
  !apiKeyModelsProbeFailureReceiptProbe.required.includes("checked_at") ||
  !apiKeyModelsProbeFailureReceiptProbe.required.includes("ok") ||
  !apiKeyModelsProbeFailureReceiptProbe.required.includes("model_count") ||
  !apiKeyModelsProbeFailureReceiptProbe.required.includes("status_text") ||
  !apiKeyModelsProbeFailureReceiptProbeObject?.enum?.includes(
    "dashboard_api_key_models_probe_receipt",
  ) ||
  !apiKeyModelsProbeFailureReceiptPlaintextPolicy?.required?.includes(
    "plaintext_key_allowed",
  ) ||
  !apiKeyModelsProbeFailureReceiptPlaintextPolicy.required.includes(
    "receipt_must_omit_fields",
  ) ||
  !apiKeyModelsProbeFailureReceiptPlaintextPolicyObject?.enum?.includes(
    "billing_support_api_key_models_probe_plaintext_key_policy",
  ) ||
  apiKeyModelsProbeFailureReceiptPlaintextAllowed?.enum?.[0] !== false ||
  apiKeyModelsProbeFailureReceiptOmitFields?.type !== "array" ||
  !apiKeyModelsProbeFailureReceiptSanitization?.required?.includes(
    "redacted_fields",
  ) ||
  !apiKeyModelsProbeFailureReceiptSanitization.required.includes(
    "retained_fields",
  ) ||
  !apiKeyModelsProbeFailureReceiptSanitization.required.includes(
    "plaintext_key_removed",
  ) ||
  !apiKeyModelsProbeFailureReceiptSanitizationObject?.enum?.includes(
    "billing_support_api_key_models_probe_receipt_sanitization",
  ) ||
  apiKeyModelsProbeFailureReceiptSanitized?.enum?.[0] !== true ||
  apiKeyModelsProbeFailureReceiptRedactedFields?.type !== "array" ||
  !apiKeyModelsProbeFailureReceiptRecommendation?.required?.includes(
    "recommended_next_action",
  ) ||
  !apiKeyModelsProbeFailureReceiptRecommendedNextAction?.enum?.includes(
    "attach_audit_verification",
  ) ||
  !apiKeyModelsProbeFailureReceiptRecommendedNextAction.enum.includes(
    "close_ticket",
  ) ||
  !apiKeyModelsProbeFailureReceiptCloseoutAction?.required?.includes(
    "request_body",
  ) ||
  !apiKeyModelsProbeFailureReceiptCloseoutActionAction?.enum?.includes(
    "attach_audit_verification",
  ) ||
  !apiKeyModelsProbeFailureReceiptCloseoutActionAction.enum.includes(
    "close_ticket",
  ) ||
  !apiKeyModelsProbeFailureReceiptCloseoutActionBodyAction?.enum?.includes(
    "apply_closeout_action",
  )
) {
  failures.push(
    "/api/billing/support-tickets record_api_key_models_probe_failure should document sanitized non-secret /v1/models probe receipts, plaintext-key policy, explicit sanitization evidence, support closeout recommendation, executable probe_closeout_action, and durable support-action-log evidence",
  );
}

if (
  !operatorApplyReceiptRequestAction?.enum?.includes(
    "record_api_key_authenticated_smoke_result",
  ) ||
  apiKeyAuthenticatedSmokeRequestSmokeResult?.type !== "object" ||
  !billingSupportTicketsPostApiKeyAuthenticatedSmokeReceiptSchema?.required?.includes(
    "smoke_result",
  ) ||
  !billingSupportTicketsPostApiKeyAuthenticatedSmokeReceiptSchema.required.includes(
    "smoke_result_sanitization",
  ) ||
  !billingSupportTicketsPostApiKeyAuthenticatedSmokeReceiptSchema.required.includes(
    "smoke_contract",
  ) ||
  !billingSupportTicketsPostApiKeyAuthenticatedSmokeReceiptSchema.required.includes(
    "plaintext_key_policy",
  ) ||
  !billingSupportTicketsPostApiKeyAuthenticatedSmokeReceiptSchema.required.includes(
    "support_closeout_recommendation",
  ) ||
  !billingSupportTicketsPostApiKeyAuthenticatedSmokeReceiptSchema.required.includes(
    "smoke_closeout_action",
  ) ||
  !billingSupportTicketsPostApiKeyAuthenticatedSmokeReceiptSchema.required.includes(
    "support_action_log",
  ) ||
  !apiKeyAuthenticatedSmokeReceiptObject?.enum?.includes(
    "billing_support_api_key_authenticated_smoke_receipt",
  ) ||
  !apiKeyAuthenticatedSmokeReceiptAction?.enum?.includes(
    "record_api_key_authenticated_smoke_result",
  ) ||
  !apiKeyAuthenticatedSmokeReceiptApplyStatus?.enum?.includes("blocked") ||
  !apiKeyAuthenticatedSmokeReceiptApplyStatus.enum.includes("recorded") ||
  !apiKeyAuthenticatedSmokeReceiptPlaintextPolicy?.required?.includes(
    "plaintext_key_allowed",
  ) ||
  !apiKeyAuthenticatedSmokeReceiptPlaintextPolicy.required.includes(
    "receipt_must_omit_fields",
  ) ||
  !apiKeyAuthenticatedSmokeReceiptPlaintextPolicyObject?.enum?.includes(
    "billing_support_api_key_authenticated_smoke_plaintext_key_policy",
  ) ||
  apiKeyAuthenticatedSmokeReceiptPlaintextAllowed?.enum?.[0] !== false ||
  apiKeyAuthenticatedSmokeReceiptOmitFields?.type !== "array" ||
  !apiKeyAuthenticatedSmokeReceiptContract?.required?.includes(
    "source_object",
  ) ||
  !apiKeyAuthenticatedSmokeReceiptContract.required.includes("missing_steps") ||
  !apiKeyAuthenticatedSmokeReceiptContractObject?.enum?.includes(
    "billing_support_api_key_authenticated_smoke_contract",
  ) ||
  !apiKeyAuthenticatedSmokeReceiptContractSource?.enum?.includes(
    "dashboard_api_key_create_authenticated_smoke_plan",
  ) ||
  !apiKeyAuthenticatedSmokeReceiptResult?.required?.includes("object") ||
  !apiKeyAuthenticatedSmokeReceiptResultObject?.enum?.includes(
    "dashboard_api_key_create_authenticated_smoke_result",
  ) ||
  !apiKeyAuthenticatedSmokeReceiptSanitization?.required?.includes(
    "redacted_field_paths",
  ) ||
  !apiKeyAuthenticatedSmokeReceiptSanitization.required.includes(
    "plaintext_key_removed",
  ) ||
  !apiKeyAuthenticatedSmokeReceiptSanitizationObject?.enum?.includes(
    "billing_support_api_key_authenticated_smoke_result_sanitization",
  ) ||
  apiKeyAuthenticatedSmokeReceiptSanitized?.enum?.[0] !== true ||
  apiKeyAuthenticatedSmokeReceiptRedactedFieldPaths?.type !== "array" ||
  !apiKeyAuthenticatedSmokeReceiptStatus?.enum?.includes("blocked") ||
  !apiKeyAuthenticatedSmokeReceiptStatus.enum.includes("failed") ||
  !apiKeyAuthenticatedSmokeReceiptStatus.enum.includes("passed") ||
  !apiKeyAuthenticatedSmokeReceiptRecommendation?.required?.includes(
    "recommended_next_action",
  ) ||
  !apiKeyAuthenticatedSmokeReceiptRecommendationObject?.enum?.includes(
    "billing_support_api_key_authenticated_smoke_closeout_recommendation",
  ) ||
  !apiKeyAuthenticatedSmokeReceiptRecommendedNextAction?.enum?.includes(
    "close_ticket",
  ) ||
  !apiKeyAuthenticatedSmokeReceiptRecommendedNextAction.enum.includes(
    "rerun_smoke",
  ) ||
  !apiKeyAuthenticatedSmokeReceiptRecommendedNextAction.enum.includes(
    "resolve_runtime_blocker",
  )
) {
  failures.push(
    "/api/billing/support-tickets record_api_key_authenticated_smoke_result should document authenticated create-key smoke receipts, recursive plaintext-key/header sanitization, smoke contract evidence, closeout recommendation, support action log, and next heartbeat input",
  );
}

if (
  !operatorApplyReceiptRequestAction?.enum?.includes(
    "record_api_key_limit_readiness_review",
  ) ||
  apiKeyLimitReadinessReviewRequestSummary?.type !== "object" ||
  apiKeyLimitReadinessReviewRequestSupport?.type !== "object" ||
  !billingSupportTicketsPostApiKeyLimitReadinessReviewReceiptSchema?.required?.includes(
    "key_limit_summary",
  ) ||
  !billingSupportTicketsPostApiKeyLimitReadinessReviewReceiptSchema.required.includes(
    "key_limit_support",
  ) ||
  !billingSupportTicketsPostApiKeyLimitReadinessReviewReceiptSchema.required.includes(
    "review_status",
  ) ||
  !billingSupportTicketsPostApiKeyLimitReadinessReviewReceiptSchema.required.includes(
    "support_closeout_recommendation",
  ) ||
  !billingSupportTicketsPostApiKeyLimitReadinessReviewReceiptSchema.required.includes(
    "limit_readiness_closeout_action",
  ) ||
  !billingSupportTicketsPostApiKeyLimitReadinessReviewReceiptSchema.required.includes(
    "support_action_log",
  ) ||
  !apiKeyLimitReadinessReviewReceiptObject?.enum?.includes(
    "billing_support_api_key_limit_readiness_review_receipt",
  ) ||
  !apiKeyLimitReadinessReviewReceiptAction?.enum?.includes(
    "record_api_key_limit_readiness_review",
  ) ||
  !apiKeyLimitReadinessReviewReceiptSummary?.required?.includes(
    "unlimited_active_keys",
  ) ||
  !apiKeyLimitReadinessReviewReceiptSummary.required.includes(
    "exhausted_budget_keys",
  ) ||
  !apiKeyLimitReadinessReviewReceiptSupport?.required?.includes("risk_codes") ||
  !apiKeyLimitReadinessReviewReceiptSupport.required.includes(
    "support_ticket_href",
  ) ||
  !apiKeyLimitReadinessReviewReceiptStatus?.enum?.includes("clear") ||
  !apiKeyLimitReadinessReviewReceiptStatus.enum.includes("review_required") ||
  !apiKeyLimitReadinessReviewReceiptRecommendation?.required?.includes(
    "recommended_next_action",
  ) ||
  !apiKeyLimitReadinessReviewReceiptRecommendationObject?.enum?.includes(
    "billing_support_api_key_limit_readiness_closeout_recommendation",
  ) ||
  !apiKeyLimitReadinessReviewReceiptRecommendedNextAction?.enum?.includes(
    "close_ticket",
  ) ||
  !apiKeyLimitReadinessReviewReceiptRecommendedNextAction.enum.includes(
    "review_budget_rpm_byok_controls",
  )
) {
  failures.push(
    "/api/billing/support-tickets record_api_key_limit_readiness_review should document Dashboard limit readiness support intake, risk summary, closeout recommendation, support action log, and next heartbeat input",
  );
}

if (
  !operatorApplyReceiptRequestAction?.enum?.includes(
    "dispatch_limit_readiness_remediation",
  ) ||
  !billingSupportTicketsPostLimitReadinessDispatchReceiptSchema?.required?.includes(
    "source_review_pack",
  ) ||
  !billingSupportTicketsPostLimitReadinessDispatchReceiptSchema.required.includes(
    "clear_closeout_dispatch",
  ) ||
  !billingSupportTicketsPostLimitReadinessDispatchReceiptSchema.required.includes(
    "dispatch_execution_gate",
  ) ||
  !billingSupportTicketsPostLimitReadinessDispatchReceiptSchema.required.includes(
    "remediation_dispatch",
  ) ||
  !billingSupportTicketsPostLimitReadinessDispatchReceiptSchema.required.includes(
    "operator_runbook",
  ) ||
  !billingSupportTicketsPostLimitReadinessDispatchReceiptSchema.required.includes(
    "support_action_log",
  ) ||
  !billingSupportTicketsPostLimitReadinessDispatchReceiptSchema.required.includes(
    "next_operator_step",
  ) ||
  !limitReadinessDispatchReceiptObject?.enum?.includes(
    "billing_support_limit_readiness_remediation_dispatch_receipt",
  ) ||
  !limitReadinessDispatchReceiptAction?.enum?.includes(
    "dispatch_limit_readiness_remediation",
  ) ||
  !limitReadinessDispatchReceiptApplyStatus?.enum?.includes("blocked") ||
  !limitReadinessDispatchReceiptApplyStatus.enum.includes("dry_run_recorded") ||
  !limitReadinessDispatchReceiptApplyStatus.enum.includes("recorded") ||
  !limitReadinessDispatchReceiptClearCloseout ||
  !limitReadinessDispatchReceiptExecutionGate?.required?.includes(
    "ticket_close_allowed_now",
  ) ||
  !limitReadinessDispatchReceiptExecutionGate.required.includes(
    "remediation_approval_required",
  ) ||
  !limitReadinessDispatchReceiptExecutionGate.required.includes(
    "audit_verification_required",
  ) ||
  !limitReadinessDispatchReceiptExecutionGate.required.includes(
    "blocked_until",
  ) ||
  !limitReadinessDispatchReceiptExecutionGateObject?.enum?.includes(
    "billing_support_limit_readiness_dispatch_execution_gate",
  ) ||
  !limitReadinessDispatchReceiptRemediation ||
  !limitReadinessDispatchReceiptSupportActionLog?.required?.includes("id") ||
  !limitReadinessDispatchReceiptSupportActionLog.required.includes("href") ||
  !limitReadinessDispatchReceiptSupportActionLog.required.includes(
    "closeout_href",
  ) ||
  !limitReadinessDispatchReceiptSupportActionLog.required.includes(
    "closeout_action",
  ) ||
  !limitReadinessDispatchReceiptSupportActionLogObject?.enum?.includes(
    "billing_support_action_log_receipt",
  ) ||
  !limitReadinessDispatchReceiptNextOperatorStep ||
  !limitReadinessDispatchBlockedReceiptObject?.enum?.includes(
    "billing_support_limit_readiness_remediation_dispatch_receipt",
  ) ||
  !billingSupportTicketsPostBlockedLimitReadinessDispatchReceiptSchema?.required?.includes(
    "support_action_log",
  ) ||
  !billingSupportTicketsPostBlockedLimitReadinessDispatchReceiptSchema.required.includes(
    "next_operator_step",
  ) ||
  !billingSupportTicketsPostBlockedLimitReadinessDispatchReceiptSchema.required.includes(
    "dispatch_execution_gate",
  ) ||
  !limitReadinessDispatchBlockedReceiptSupportActionLog ||
  !limitReadinessDispatchBlockedReceiptExecutionGate ||
  !limitReadinessDispatchBlockedReceiptNextOperatorStep
) {
  failures.push(
    "/api/billing/support-tickets dispatch_limit_readiness_remediation should document API-key limit readiness dispatch receipts, durable support_action_log closeout evidence, clear closeout dispatch, remediation dispatch, blocked receipts, and next heartbeat input",
  );
}

if (
  !billingSupportTicketsPostApiKeyRetryOutcomeReceiptSchema?.required?.includes(
    "retry_action",
  ) ||
  !billingSupportTicketsPostApiKeyRetryOutcomeReceiptSchema.required.includes(
    "retry_outcome",
  ) ||
  !billingSupportTicketsPostApiKeyRetryOutcomeReceiptSchema.required.includes(
    "source_action_log_href",
  ) ||
  !billingSupportTicketsPostApiKeyRetryOutcomeReceiptSchema.required.includes(
    "support_closeout_recommendation",
  ) ||
  !billingSupportTicketsPostApiKeyRetryOutcomeReceiptSchema.required.includes(
    "retry_closeout_action",
  ) ||
  !billingSupportTicketsPostApiKeyRetryOutcomeReceiptSchema.required.includes(
    "next_heartbeat_input",
  ) ||
  !apiKeyRetryOutcomeReceiptObject?.enum?.includes(
    "billing_support_api_key_retry_outcome_receipt",
  ) ||
  !apiKeyRetryOutcomeReceiptAction?.enum?.includes(
    "record_api_key_retry_outcome",
  ) ||
  !apiKeyRetryOutcomeReceiptApplyStatus?.enum?.includes("recorded") ||
  !apiKeyRetryOutcomeReceiptApplyStatus.enum.includes("blocked") ||
  !apiKeyRetryOutcomeReceiptRetryAction?.enum?.includes("check_readiness") ||
  !apiKeyRetryOutcomeReceiptRetryAction.enum.includes("refresh_session") ||
  !apiKeyRetryOutcomeReceiptRetryAction.enum.includes("retry_create_key") ||
  !apiKeyRetryOutcomeReceiptRetryOutcome?.enum?.includes("key_created") ||
  !apiKeyRetryOutcomeReceiptRetryOutcome.enum.includes("readiness_blocked") ||
  !apiKeyRetryOutcomeReceiptRetryOutcome.enum.includes("retry_failed") ||
  !apiKeyRetryOutcomeReceiptRetryOutcome.enum.includes(
    "session_refresh_required",
  ) ||
  !apiKeyRetryOutcomeReceiptCloseoutRecommendation?.required?.includes(
    "close_ticket_allowed",
  ) ||
  !apiKeyRetryOutcomeReceiptCloseoutRecommendation.required.includes(
    "recommended_next_action",
  ) ||
  !apiKeyRetryOutcomeReceiptCloseoutRecommendation.required.includes(
    "required_evidence_hrefs",
  ) ||
  !apiKeyRetryOutcomeReceiptCloseoutRecommendationObject?.enum?.includes(
    "billing_support_api_key_retry_outcome_closeout_recommendation",
  ) ||
  !apiKeyRetryOutcomeReceiptRecommendedNextAction?.enum?.includes(
    "close_ticket",
  ) ||
  !apiKeyRetryOutcomeReceiptRecommendedNextAction.enum.includes(
    "refresh_session",
  ) ||
  !apiKeyRetryOutcomeReceiptRecommendedNextAction.enum.includes(
    "check_readiness",
  ) ||
  !apiKeyRetryOutcomeReceiptCloseoutAction?.required?.includes(
    "request_body",
  ) ||
  !apiKeyRetryOutcomeReceiptCloseoutAction.required.includes(
    "close_ticket_allowed",
  ) ||
  !apiKeyRetryOutcomeReceiptCloseoutAction.required.includes(
    "closeout_status",
  ) ||
  !apiKeyRetryOutcomeReceiptCloseoutActionObject?.enum?.includes(
    "billing_support_action_log_closeout_action",
  ) ||
  !apiKeyRetryOutcomeReceiptCloseoutActionAction?.enum?.includes(
    "close_ticket",
  ) ||
  !apiKeyRetryOutcomeReceiptCloseoutActionAction.enum.includes(
    "attach_evidence",
  ) ||
  !apiKeyRetryOutcomeReceiptCloseoutActionRequestBody?.required?.includes(
    "action_log_id",
  ) ||
  !apiKeyRetryOutcomeReceiptCloseoutActionRequestBody.required.includes(
    "closeout_action",
  ) ||
  !apiKeyRetryOutcomeReceiptCloseoutActionRequestAction?.enum?.includes(
    "apply_closeout_action",
  ) ||
  !apiKeyRetryOutcomeBlockedReceiptObject?.enum?.includes(
    "billing_support_api_key_retry_outcome_receipt",
  )
) {
  failures.push(
    "/api/billing/support-tickets record_api_key_retry_outcome receipt should document retry result evidence, executable closeout action, blocked receipt semantics, and next heartbeat input",
  );
}

if (
  !billingSupportTicketsOperatorExecutionReceiptSchema?.properties?.object?.enum?.includes(
    "billing_support_operator_execution_receipt",
  ) ||
  !billingSupportTicketsOperatorExecutionReceiptSchema.required?.includes(
    "receipt_items",
  ) ||
  !billingSupportTicketsOperatorExecutionReceiptSchema.required.includes(
    "receipt_status",
  ) ||
  !billingSupportTicketsOperatorExecutionReceiptSchema.required.includes(
    "next_heartbeat_input",
  ) ||
  !billingSupportTicketsOperatorExecutionReceiptSchema.properties?.filters ||
  !billingSupportTicketsOperatorExecutionReceiptSchema.properties
    ?.receipt_items ||
  !billingSupportTicketsOperatorExecutionReceiptSchema.properties?.summary ||
  !(
    billingSupportTicketsOperatorExecutionReceiptSchema.properties.summary as {
      properties?: Record<string, { minimum?: number } | unknown>;
      required?: string[];
    }
  ).required?.includes("source_receipt_items") ||
  (
    (
      billingSupportTicketsOperatorExecutionReceiptSchema.properties
        .summary as {
        properties?: Record<string, { minimum?: number } | unknown>;
      }
    ).properties?.source_receipt_items as { minimum?: number } | undefined
  )?.minimum !== 50 ||
  !(
    billingSupportTicketsOperatorExecutionReceiptSchema.properties.summary as {
      required?: string[];
    }
  ).required?.includes("filter_receipt_item_status") ||
  !(
    billingSupportTicketsOperatorExecutionReceiptSchema.properties.summary as {
      required?: string[];
    }
  ).required?.includes("filtered_items") ||
  !billingSupportTicketsOperatorExecutionReceiptSchema.properties
    ?.entrypoints ||
  !billingSupportTicketsOperatorExecutionReceiptSchema.properties
    ?.verification_matrix ||
  !operatorExecutionReceiptItemSchema?.required?.includes(
    "source_evidence_href",
  ) ||
  !operatorExecutionReceiptItemSchema.required.includes(
    "override_evidence_href",
  ) ||
  !operatorExecutionReceiptItemSchema.required.includes(
    "effective_evidence_href",
  ) ||
  !operatorExecutionReceiptItemSchema.properties?.source_evidence_href ||
  !operatorExecutionReceiptItemSchema.properties.override_evidence_href ||
  !operatorExecutionReceiptItemSchema.properties.effective_evidence_href
) {
  failures.push(
    "/api/billing/support-tickets operator-execution-receipt response should document source_receipt_items, filter_receipt_item_status, filtered receipt_items, source/override/effective evidence hrefs, receipt_status, summary, entrypoints, verification_matrix, and next heartbeat input",
  );
}

const operatorExecutionStatusOverridesSummarySchema =
  billingSupportTicketsOperatorExecutionStatusOverridesSchema?.properties
    ?.summary as { required?: string[] } | undefined;
const operatorExecutionStatusOverridesProperties =
  billingSupportTicketsOperatorExecutionStatusOverridesSchema?.properties;

if (
  !operatorExecutionStatusOverridesSummarySchema?.required?.includes(
    "override_items",
  ) ||
  !operatorExecutionStatusOverridesProperties?.artifact_paths ||
  !operatorExecutionStatusOverridesProperties?.override_items ||
  !operatorExecutionStatusOverridesProperties?.next_heartbeat_input
) {
  failures.push(
    "/api/billing/support-tickets operator-execution-status-overrides response should document artifact_paths, override_items, summary, and next heartbeat input",
  );
}

const operatorExecutionStatusOverridesReportSummarySchema =
  billingSupportTicketsOperatorExecutionStatusOverridesReportSchema?.properties
    ?.summary as { required?: string[] } | undefined;
const operatorExecutionStatusOverridesReportProperties =
  billingSupportTicketsOperatorExecutionStatusOverridesReportSchema?.properties;

if (
  !operatorExecutionStatusOverridesReportSummarySchema?.required?.includes(
    "failed_checks",
  ) ||
  !operatorExecutionStatusOverridesReportProperties?.acceptance_checks ||
  !operatorExecutionStatusOverridesReportProperties?.status_coverage
) {
  failures.push(
    "/api/billing/support-tickets operator-execution-status-overrides-report response should document failed_checks, acceptance_checks, and status coverage",
  );
}

const operatorExecutionStatusOverridesBriefSummarySchema =
  billingSupportTicketsOperatorExecutionStatusOverridesBriefSchema?.properties
    ?.summary as { required?: string[] } | undefined;
const operatorExecutionStatusOverridesBriefProperties =
  billingSupportTicketsOperatorExecutionStatusOverridesBriefSchema?.properties;

if (
  !operatorExecutionStatusOverridesBriefSummarySchema?.required?.includes(
    "next_action_items",
  ) ||
  !operatorExecutionStatusOverridesBriefProperties?.brief_status ||
  !operatorExecutionStatusOverridesBriefProperties?.next_actions ||
  !operatorExecutionStatusOverridesBriefProperties?.support_ticket ||
  !operatorExecutionStatusOverridesBriefProperties?.next_heartbeat_input
) {
  failures.push(
    "/api/billing/support-tickets operator-execution-status-overrides-brief response should document brief_status, next actions, support ticket, summary, and next heartbeat input",
  );
}

const runtimeBlockersSummarySchema = billingSupportTicketsRuntimeBlockersSchema
  ?.properties?.summary as { required?: string[] } | undefined;
const runtimeBlockersRecordSchema = billingSupportTicketsRuntimeBlockersSchema
  ?.properties?.blocker_records?.items?.properties as
  | Record<string, unknown>
  | undefined;

if (
  !billingSupportTicketsRuntimeBlockersSchema?.required?.includes(
    "blocker_records",
  ) ||
  !billingSupportTicketsRuntimeBlockersSchema.required.includes(
    "next_heartbeat_input",
  ) ||
  !runtimeBlockersSummarySchema?.required?.includes("critical_count") ||
  !runtimeBlockersRecordSchema?.check_name ||
  !runtimeBlockersRecordSchema?.blocker_type ||
  !runtimeBlockersRecordSchema?.verification_command
) {
  failures.push(
    "/api/billing/support-tickets runtime-blockers response should document blocker_records, summary severity counts, verification commands, and next heartbeat input",
  );
}

const runtimeRemediationPlanSummarySchema =
  billingSupportTicketsRuntimeRemediationPlanSchema?.properties?.summary as
    | { required?: string[] }
    | undefined;
const runtimeRemediationPlanItemSchema =
  billingSupportTicketsRuntimeRemediationPlanSchema?.properties
    ?.remediation_items?.items?.properties as
    | Record<string, unknown>
    | undefined;
const runtimeRemediationPlanSupportTicketSchema =
  billingSupportTicketsRuntimeRemediationPlanSchema?.properties
    ?.support_ticket as { required?: string[] } | undefined;

if (
  !billingSupportTicketsRuntimeRemediationPlanSchema?.required?.includes(
    "remediation_items",
  ) ||
  !billingSupportTicketsRuntimeRemediationPlanSchema.required.includes(
    "support_ticket",
  ) ||
  !billingSupportTicketsRuntimeRemediationPlanSchema.required.includes(
    "next_heartbeat_input",
  ) ||
  !runtimeRemediationPlanSummarySchema?.required?.includes(
    "remediation_item_count",
  ) ||
  !runtimeRemediationPlanItemSchema?.expected_signal ||
  !runtimeRemediationPlanItemSchema?.verification_command ||
  !runtimeRemediationPlanItemSchema?.evidence_href ||
  !runtimeRemediationPlanSupportTicketSchema?.required?.includes(
    "evidence_hrefs",
  )
) {
  failures.push(
    "/api/billing/support-tickets runtime-remediation-plan response should document 50+ remediation_items, support ticket evidence, expected signals, verification commands, and next heartbeat input",
  );
}

const routingDiagnosticSummarySchema =
  billingSupportTicketsRoutingDiagnosticSchema?.properties?.summary as
    | { properties?: Record<string, { minimum?: number }>; required?: string[] }
    | undefined;
const routingDiagnosticChecklistSchema =
  billingSupportTicketsRoutingDiagnosticSchema?.properties
    ?.diagnostic_checklist as
    | {
        items?: { properties?: Record<string, unknown>; required?: string[] };
        minItems?: number;
      }
    | undefined;
const routingDiagnosticEntrypointsSchema =
  billingSupportTicketsRoutingDiagnosticSchema?.properties?.entrypoints as
    | { required?: string[] }
    | undefined;
const routingDiagnosticRequestTemplateSchema =
  billingSupportTicketsRoutingDiagnosticSchema?.properties?.request_template as
    | { required?: string[] }
    | undefined;
const routingDiagnosticSupportTicketSchema =
  billingSupportTicketsRoutingDiagnosticSchema?.properties?.support_ticket as
    | { required?: string[] }
    | undefined;
const routingDiagnosticNextHeartbeatSchema =
  billingSupportTicketsRoutingDiagnosticSchema?.properties
    ?.next_heartbeat_input as
    | {
        properties?: Record<string, { minItems?: number }>;
        required?: string[];
      }
    | undefined;

if (
  !billingSupportTicketsRoutingDiagnosticSchema?.required?.includes(
    "diagnostic_checklist",
  ) ||
  !billingSupportTicketsRoutingDiagnosticSchema.required.includes(
    "request_template",
  ) ||
  !billingSupportTicketsRoutingDiagnosticSchema.required.includes(
    "support_ticket",
  ) ||
  !billingSupportTicketsRoutingDiagnosticSchema.required.includes(
    "next_heartbeat_input",
  ) ||
  !routingDiagnosticSummarySchema?.properties?.checklist_items?.minimum ||
  routingDiagnosticChecklistSchema?.minItems !== 50 ||
  !routingDiagnosticChecklistSchema.items?.properties?.expected_signal ||
  !routingDiagnosticChecklistSchema.items?.properties?.verification_command ||
  !routingDiagnosticChecklistSchema.items?.properties?.evidence_href ||
  !routingDiagnosticEntrypointsSchema?.required?.includes(
    "simulation_endpoint",
  ) ||
  !routingDiagnosticRequestTemplateSchema?.required?.includes("body") ||
  !routingDiagnosticSupportTicketSchema?.required?.includes("evidence_hrefs") ||
  !routingDiagnosticNextHeartbeatSchema?.required?.includes("next_api") ||
  routingDiagnosticNextHeartbeatSchema.properties?.ready_work_items
    ?.minItems !== 50
) {
  failures.push(
    "/api/billing/support-tickets routing-diagnostic response should document request_template, 50+ diagnostic_checklist rows, support ticket evidence, and next heartbeat input",
  );
}

if (
  !billingSupportTicketsWorkItemStatusParam?.description?.includes("ready") ||
  !billingSupportTicketsWorkItemStatusParam.description.includes("blocked") ||
  !billingSupportTicketsWorkItemStatusParam.description.includes("done")
) {
  failures.push(
    "/api/billing/support-tickets should document work_item_status filters for operator checklists",
  );
}

if (
  !billingSupportTicketRunbookImplementationSliceSchema?.required?.includes(
    "automation_plan_href",
  ) ||
  !billingSupportTicketRunbookImplementationSliceSchema.properties?.automation_plan_href?.description?.includes(
    "15-minute heartbeat",
  ) ||
  !billingSupportTicketRunbookTaskQueueSchema?.items?.required?.includes(
    "automation_href",
  ) ||
  !billingSupportTicketRunbookTaskQueueSchema.items.required.includes(
    "audit_evidence_href",
  ) ||
  !billingSupportTicketRunbookTaskQueueSchema.items.required.includes(
    "recent_events",
  ) ||
  !billingSupportTicketRunbookTaskQueueSchema.items.required.includes(
    "remediation_review",
  ) ||
  !billingSupportTicketRunbookTaskQueueSchema.items.properties?.automation_href?.description?.includes(
    "GET /api/billing/key-risk-remediation",
  ) ||
  !billingSupportTicketRunbookTaskQueueSchema.items.properties?.audit_evidence_href?.description?.includes(
    "GET /api/billing/key-risk-remediation/audit",
  ) ||
  !billingSupportTicketRunbookTaskQueueSchema.items.properties?.recent_events?.items?.properties?.action?.description?.includes(
    "billing.key_risk_remediation.apply",
  ) ||
  !billingSupportTicketRunbookTaskQueueSchema.items.properties?.recent_events?.items?.properties?.source?.enum?.includes(
    "audit",
  ) ||
  !billingSupportTicketRunbookTaskQueueSchema.items.properties?.remediation_review?.description?.includes(
    "API-key risk remediation review package",
  )
) {
  failures.push(
    "/api/billing/support-tickets runbook should document automation_plan_href plus task_queue automation_href, audit_evidence_href, recent_events, and remediation_review for machine-consumable heartbeat work",
  );
}

if (
  !billingSupportTicketsNextInputSchema?.required?.includes(
    "commercial_feature_focus",
  ) ||
  !billingSupportTicketsNextInputSchema.required.includes("next_full_slice") ||
  !(
    billingSupportTicketsNextInputSchema.properties
      ?.commercial_feature_focus as { description?: string } | undefined
  )?.description?.includes("commercial product capability") ||
  !(
    billingSupportTicketsNextInputSchema.properties?.next_full_slice as
      | { description?: string }
      | undefined
  )?.description?.includes("Concrete commercial feature loop") ||
  !billingSupportTicketNextInputTaskQueueSchema?.items?.required?.includes(
    "recent_events",
  ) ||
  !billingSupportTicketNextInputTaskQueueSchema.items.properties?.recent_events?.items?.required?.includes(
    "evidence_href",
  ) ||
  !billingSupportTicketNextInputTaskQueueSchema.items.properties.recent_events.items.properties?.source?.enum?.includes(
    "remediation",
  ) ||
  !billingSupportTicketNextInputTaskQueueSchema.items.required.includes(
    "remediation_review",
  ) ||
  !billingSupportTicketNextInputTaskQueueSchema.items.properties?.remediation_review?.description?.includes(
    "API-key risk remediation review package",
  )
) {
  failures.push(
    "/api/billing/support-tickets next-input should document commercial feature focus, next_full_slice, recent_events evidence, and remediation_review for the next heartbeat",
  );
}

if (
  !billingSupportTicketsCategoryParam?.description?.includes("paid_usage") ||
  !billingSupportTicketsCategoryParam.description.includes("receipt") ||
  !billingSupportTicketsCategoryParam.description.includes("api_key_risk")
) {
  failures.push(
    "/api/billing/support-tickets should document category filters for support queues",
  );
}

if (!billingSupportTicketsSeverityParam?.description?.includes("warning")) {
  failures.push(
    "/api/billing/support-tickets should document severity filters for support queues",
  );
}

if (
  !billingSupportTicketsSupportActionParam?.description?.includes(
    "review_budget",
  )
) {
  failures.push(
    "/api/billing/support-tickets should document support_action filters for support queues",
  );
}

if (
  !billingSupportTicketManifestFiltersSchema?.required?.includes("category") ||
  !billingSupportTicketManifestFiltersSchema.required.includes("severity") ||
  !billingSupportTicketManifestFiltersSchema.required.includes(
    "support_action",
  ) ||
  !billingSupportTicketManifestFiltersSchema.properties?.category?.enum?.includes(
    "receipt",
  ) ||
  !billingSupportTicketManifestFiltersSchema.properties.severity?.enum?.includes(
    "warning",
  )
) {
  failures.push(
    "/api/billing/support-tickets should document applied manifest filters",
  );
}

if (
  !billingSupportTicketsJsonSchema?.properties?.action_plan ||
  !billingSupportTicketManifestActionPlanSchema?.required?.includes(
    "primary_queue",
  ) ||
  !billingSupportTicketManifestActionPlanSchema.required.includes(
    "recommended_order",
  ) ||
  !billingSupportTicketManifestActionPlanSchema.required.includes("exports") ||
  !billingSupportTicketManifestActionPlanSchema.properties?.exports?.required?.includes(
    "csv_href",
  ) ||
  !billingSupportTicketManifestActionPlanSchema.properties.exports.required.includes(
    "runbook_href",
  ) ||
  !billingSupportTicketManifestActionPlanSchema.properties.exports.required.includes(
    "next_input_href",
  ) ||
  !billingSupportTicketManifestActionPlanSchema.properties.exports.required.includes(
    "ticket_href",
  ) ||
  !billingSupportTicketManifestActionPlanSchema.properties.exports.required.includes(
    "routing_diagnostic_href",
  ) ||
  !billingSupportTicketManifestActionPlanSchema.properties.exports.required.includes(
    "routing_diagnostic_ticket_href",
  )
) {
  failures.push(
    "/api/billing/support-tickets should document the priority action plan and canonical export links",
  );
}

for (const field of [
  "category",
  "count",
  "csv_href",
  "name",
  "automation_href",
  "queue_href",
  "reason",
  "report_href",
  "recent_events",
  "closeout_replay_handoff",
  "remediation_review",
  "resolve_href",
  "source_endpoint",
  "suggested_next_action",
  "support_action",
  "ticket_href",
]) {
  if (
    !billingSupportTicketManifestEntrySchema?.required?.includes(field) ||
    !billingSupportTicketManifestEntrySchema?.properties?.[field]
  ) {
    failures.push(
      `/api/billing/support-tickets queue entries should document ${field}`,
    );
  }
}

const billingSupportTicketCloseoutReplayHandoffSchema =
  billingSupportTicketManifestEntrySchema?.properties?.closeout_replay_handoff;

for (const field of [
  "object",
  "batch_history_href",
  "batch_history_markdown_href",
  "batch_history_csv_href",
  "replayed_recorded_href",
  "unresolved_blocked_href",
  "mixed_replay_href",
  "close_allowed_when",
  "hold_required_when",
  "required_evidence_fields",
  "export_attachments",
  "operator_steps",
  "support_ticket_summary",
]) {
  if (
    !billingSupportTicketCloseoutReplayHandoffSchema?.required?.includes(
      field,
    ) ||
    !billingSupportTicketCloseoutReplayHandoffSchema?.properties?.[field]
  ) {
    failures.push(
      `/api/billing/support-tickets queue closeout_replay_handoff should document ${field}`,
    );
  }
}

if (
  !billingSupportTicketCloseoutReplayHandoffSchema?.description?.includes(
    "API-key risk closeout replay handoff",
  ) ||
  !billingSupportTicketCloseoutReplayHandoffSchema.properties?.object?.enum?.includes(
    "billing.support_ticket_closeout_replay_handoff",
  ) ||
  !billingSupportTicketCloseoutReplayHandoffSchema.properties?.replayed_recorded_href?.description?.includes(
    "replay_audit_status=replayed_recorded",
  ) ||
  !billingSupportTicketCloseoutReplayHandoffSchema.properties?.unresolved_blocked_href?.description?.includes(
    "replay_audit_status=unresolved_blocked",
  ) ||
  !billingSupportTicketCloseoutReplayHandoffSchema.properties?.close_allowed_when?.enum?.includes(
    "replayed_recorded",
  ) ||
  !billingSupportTicketCloseoutReplayHandoffSchema.properties?.support_ticket_summary?.properties?.close_ready_status?.enum?.includes(
    "replayed_recorded",
  )
) {
  failures.push(
    "/api/billing/support-tickets queue closeout_replay_handoff should document replay audit close/hold semantics",
  );
}

if (
  !billingSupportTicketManifestEntrySchema?.properties?.recent_events?.description?.includes(
    "Machine-consumable recent evidence",
  ) ||
  !billingSupportTicketManifestEntrySchema.properties.recent_events.items?.required?.includes(
    "evidence_href",
  ) ||
  !billingSupportTicketManifestEntrySchema.properties.recent_events.items.properties?.source?.enum?.includes(
    "audit",
  )
) {
  failures.push(
    "/api/billing/support-tickets queue entries should document recent_events audit evidence links",
  );
}

const billingSupportTicketManifestRemediationReviewSchema =
  billingSupportTicketManifestEntrySchema?.properties?.remediation_review as
    | {
        description?: string;
        properties?: Record<
          string,
          {
            description?: string;
            items?: {
              properties?: Record<string, unknown>;
              required?: string[];
            };
            required?: string[];
          }
        >;
        required?: string[];
      }
    | undefined;

for (const field of [
  "operator_review_href",
  "audit_evidence_href",
  "support_ticket_manifest_href",
  "preview_available",
  "dry_run_request",
  "reviewed_apply_request",
  "apply_gate",
  "review_summary",
  "preview_review_items",
  "expected_preview_fields",
  "operator_action",
]) {
  if (
    !billingSupportTicketManifestRemediationReviewSchema?.required?.includes(
      field,
    ) ||
    !billingSupportTicketManifestRemediationReviewSchema?.properties?.[field]
  ) {
    failures.push(
      `/api/billing/support-tickets queue remediation_review should document ${field}`,
    );
  }
}

if (
  !billingSupportTicketManifestRemediationReviewSchema?.description?.includes(
    "API-key risk remediation review package",
  ) ||
  !billingSupportTicketManifestRemediationReviewSchema.properties?.operator_review_href?.description?.includes(
    "GET /api/billing/key-risk-remediation",
  ) ||
  !billingSupportTicketManifestRemediationReviewSchema.properties?.dry_run_request?.description?.includes(
    "dry-run request",
  ) ||
  !billingSupportTicketManifestRemediationReviewSchema.properties?.reviewed_apply_request?.description?.includes(
    "apply request template",
  ) ||
  !billingSupportTicketManifestRemediationReviewSchema.properties?.reviewed_apply_request?.description?.includes(
    "operator_approval",
  ) ||
  !billingSupportTicketManifestRemediationReviewSchema.properties?.apply_gate?.description?.includes(
    "approval gate",
  ) ||
  !billingSupportTicketManifestRemediationReviewSchema.properties?.preview_review_items?.items?.required?.includes(
    "patch_request",
  ) ||
  !billingSupportTicketManifestRemediationReviewSchema.properties.preview_review_items.items.required.includes(
    "evidence_hrefs",
  )
) {
  failures.push(
    "/api/billing/support-tickets queue remediation_review should document operator review href, dry-run/apply requests, apply gate, preview items, patch request, and evidence links",
  );
}

const billingSupportTicketRemediationReviewedApplySchema =
  billingSupportTicketManifestRemediationReviewSchema?.properties
    ?.reviewed_apply_request as
    | {
        properties?: Record<string, unknown>;
        required?: string[];
      }
    | undefined;

for (const field of [
  "approval_required",
  "apply_allowed",
  "audit_evidence_href",
  "approval_receipt_href",
  "body",
  "blocked_reason",
  "verification_href",
]) {
  if (
    !billingSupportTicketRemediationReviewedApplySchema?.required?.includes(
      field,
    ) ||
    !billingSupportTicketRemediationReviewedApplySchema.properties?.[field]
  ) {
    failures.push(
      `/api/billing/support-tickets queue remediation_review.reviewed_apply_request should document ${field}`,
    );
  }
}

const billingSupportTicketRemediationApplyGateSchema =
  billingSupportTicketManifestRemediationReviewSchema?.properties
    ?.apply_gate as
    | {
        properties?: Record<string, unknown>;
        required?: string[];
      }
    | undefined;

for (const field of [
  "apply_allowed",
  "blocked_reason",
  "required_approval_statuses",
  "current_approval_statuses",
  "patch_request_count",
  "pending_review_count",
  "approved_review_count",
  "audit_evidence_href",
  "approval_receipt_href",
  "verification_href",
]) {
  if (
    !billingSupportTicketRemediationApplyGateSchema?.required?.includes(
      field,
    ) ||
    !billingSupportTicketRemediationApplyGateSchema?.properties?.[field]
  ) {
    failures.push(
      `/api/billing/support-tickets queue remediation_review.apply_gate should document ${field}`,
    );
  }
}

if (
  !billingSupportTicketManifestEntrySchema?.properties?.automation_href?.description?.includes(
    "GET /api/billing/key-risk-remediation",
  ) ||
  !billingSupportTicketManifestRecommendedOrderSchema?.items?.properties?.automation_href?.description?.includes(
    "GET /api/billing/key-risk-remediation",
  )
) {
  failures.push(
    "/api/billing/support-tickets automation_href should document direct queue automation and API-key risk dry-run plan semantics",
  );
}

if (
  !billingSupportTicketManifestEntrySchema?.properties?.category?.enum?.includes(
    "paid_usage",
  ) ||
  !billingSupportTicketManifestEntrySchema.properties.category.enum.includes(
    "receipt",
  ) ||
  !billingSupportTicketManifestEntrySchema.properties.category.enum.includes(
    "api_key_risk",
  )
) {
  failures.push(
    "/api/billing/support-tickets queue entries should document paid_usage, receipt, and api_key_risk categories",
  );
}

if (
  !billingSupportTicketManifestEntrySchema?.properties?.ticket_href?.description?.includes(
    "application/vnd.ai-gateway.billing-ticket+json",
  )
) {
  failures.push(
    "/api/billing/support-tickets ticket_href should document the billing ticket media type",
  );
}

for (const field of [
  "alert_follow_up_href",
  "billing_console_href",
  "guardrails_href",
  "investigation_href",
  "receipt_all_href",
  "report_href",
  "self",
]) {
  if (
    !billingSupportTicketManifestLinksSchema?.required?.includes(field) ||
    !billingSupportTicketManifestLinksSchema?.properties?.[field]
  ) {
    failures.push(
      `/api/billing/support-tickets links should document ${field}`,
    );
  }
}

for (const field of [
  "json",
  "export_json",
  "guardrails",
  "receipts",
  "settings",
]) {
  if (
    !billingAlertsLinksSchema?.required?.includes(field) ||
    !billingAlertsLinksSchema?.properties?.[field]
  ) {
    failures.push(`/api/billing/alerts links should document ${field}`);
  }
}

if (
  !billingExportContent["application/json"] ||
  !billingExportContent["text/csv"]
) {
  failures.push(
    "/api/billing/export should document both JSON and CSV success responses",
  );
}

if (
  !billingExportLinksSchema?.required?.includes("markdown_report") ||
  !billingExportLinksSchema?.properties?.markdown_report
) {
  failures.push(
    "/api/billing/export should document the support Markdown report link",
  );
}

for (const field of [
  "alerts",
  "billing_console",
  "guardrails",
  "investigation",
  "ledger",
  "receipts",
  "settings",
  "support_report",
]) {
  if (
    !billingExportLinksSchema?.required?.includes(field) ||
    !billingExportLinksSchema?.properties?.[field]
  ) {
    failures.push(`/api/billing/export links should document ${field}`);
  }
}

for (const field of [
  "alerts",
  "checkout",
  "status",
  "export_csv",
  "export_json",
  "guardrails",
  "investigation",
  "support_report",
]) {
  if (
    !billingCheckoutLinksSchema?.required?.includes(field) ||
    !billingCheckoutLinksSchema?.properties?.[field]
  ) {
    failures.push(`/api/billing/checkout links should document ${field}`);
  }
}

for (const field of [
  "accountUserId",
  "actorApiKeyId",
  "authType",
  "readiness",
  "stripeCheckoutConfigured",
  "stripeCustomerConfigured",
  "stripeSubscriptionConfigured",
]) {
  if (
    !billingStatusJsonSchema?.required?.includes(field) ||
    !billingStatusJsonSchema?.properties?.[field]
  ) {
    failures.push(`/api/billing/status should document ${field}`);
  }
}

for (const field of ["actionHref", "blockers", "code", "tone"]) {
  if (
    !billingStatusReadinessSchema?.required?.includes(field) ||
    !billingStatusReadinessSchema?.properties?.[field]
  ) {
    failures.push(`/api/billing/status readiness should document ${field}`);
  }
}

if (!billingStatusSecurity?.some((entry) => "bearerAuth" in entry)) {
  failures.push(
    "/api/billing/status should document management-key bearer auth",
  );
}

for (const field of ["actionHref", "blockers", "code", "tone"]) {
  if (
    !billingGuardrailsPaidUsageReadinessSchema?.required?.includes(field) ||
    !billingGuardrailsPaidUsageReadinessSchema?.properties?.[field]
  ) {
    failures.push(
      `/api/billing/guardrails paid_usage_readiness should document ${field}`,
    );
  }
}

for (const field of [
  "by_code",
  "by_key",
  "by_model",
  "by_provider",
  "by_workspace",
  "recent",
  "total",
  "window_days",
]) {
  if (!billingGuardrailsRejectionsSchema?.properties?.[field]) {
    failures.push(
      `/api/billing/guardrails guardrail_rejections_30d should document ${field}`,
    );
  }
}

for (const field of ["activity_href", "count", "model"]) {
  if (
    !billingGuardrailsModelRejectionSchema?.required?.includes(field) ||
    !billingGuardrailsModelRejectionSchema.properties?.[field]
  ) {
    failures.push(
      `/api/billing/guardrails guardrail_rejections_30d.by_model should document ${field}`,
    );
  }
}

for (const field of ["activity_href", "count", "provider"]) {
  if (
    !billingGuardrailsProviderRejectionSchema?.required?.includes(field) ||
    !billingGuardrailsProviderRejectionSchema.properties?.[field]
  ) {
    failures.push(
      `/api/billing/guardrails guardrail_rejections_30d.by_provider should document ${field}`,
    );
  }
}

for (const field of [
  "activity_href",
  "api_key_name",
  "code",
  "created_at",
  "generation_href",
  "id",
  "model",
  "provider",
  "status_code",
]) {
  if (
    !billingGuardrailsRecentRejectionSchema?.required?.includes(field) ||
    !billingGuardrailsRecentRejectionSchema.properties?.[field]
  ) {
    failures.push(
      `/api/billing/guardrails guardrail_rejections_30d.recent should document ${field}`,
    );
  }
}

const billingKeySupportQueueSchemas: Array<
  [
    string,
    (
      | {
          properties?: Record<
            string,
            { description?: string; enum?: string[] }
          >;
          required?: string[];
        }
      | undefined
    ),
  ]
> = [
  [
    "/api/billing/guardrails key_support_queues",
    billingGuardrailsKeySupportQueueSchema,
  ],
  [
    "/api/billing/investigation summary.key_support_queues",
    billingInvestigationKeySupportQueueSchema,
  ],
];

for (const [label, schema] of billingKeySupportQueueSchemas) {
  for (const field of [
    "action",
    "action_href",
    "count",
    "csv_href",
    "key_risk_href",
    "queue_href",
    "reason",
    "report_href",
    "resolve_href",
  ]) {
    if (!schema?.required?.includes(field) || !schema.properties?.[field]) {
      failures.push(`${label} should document ${field}`);
    }
  }

  if (
    !schema?.properties?.reason?.enum?.includes("budget_exhausted") ||
    !schema.properties.reason.enum.includes("missing_monthly_budget") ||
    !schema.properties.reason.enum.includes("rate_limit_exhausted")
  ) {
    failures.push(`${label} should document key risk queue reasons`);
  }

  if (
    !schema?.properties?.resolve_href?.description?.includes(
      "Direct Dashboard target",
    )
  ) {
    failures.push(
      `${label} resolve_href should document Dashboard remediation semantics`,
    );
  }
}

for (const field of [
  "alerts_href",
  "count",
  "csv_href",
  "key_risk",
  "keys",
  "queue_href",
  "remediation_plan",
  "report_href",
  "resolve_href",
  "selected",
  "suggested_next_action",
  "support_action",
]) {
  if (
    !billingGuardrailsKeyRiskQueueSchema?.required?.includes(field) ||
    !billingGuardrailsKeyRiskQueueSchema?.properties?.[field]
  ) {
    failures.push(
      `/api/billing/guardrails key_risk_queue should document ${field}`,
    );
  }
}

const billingGuardrailsKeyRiskRemediationPlanSchema =
  billingGuardrailsKeyRiskQueueSchema?.properties?.remediation_plan as
    | {
        properties?: Record<string, any>;
        required?: string[];
      }
    | undefined;

for (const field of [
  "dashboard_patch_href",
  "dry_run",
  "key_risk",
  "management_patch_href",
  "patch_requests",
  "review_items",
  "review_summary",
  "resolution_notes",
  "support_action",
]) {
  if (
    !billingGuardrailsKeyRiskRemediationPlanSchema?.required?.includes(field) ||
    !billingGuardrailsKeyRiskRemediationPlanSchema?.properties?.[field]
  ) {
    failures.push(
      `/api/billing/guardrails key_risk_queue.remediation_plan should document ${field}`,
    );
  }
}

const billingGuardrailsKeyRiskReviewSummarySchema =
  billingGuardrailsKeyRiskRemediationPlanSchema?.properties?.review_summary as
    | {
        properties?: Record<string, any>;
        required?: string[];
      }
    | undefined;

for (const field of [
  "audit_evidence_href",
  "budget_patch_count",
  "patch_count",
  "rate_limit_patch_count",
  "requires_review",
  "safety_checks",
  "support_ticket_manifest_href",
]) {
  if (
    !billingGuardrailsKeyRiskReviewSummarySchema?.required?.includes(field) ||
    !billingGuardrailsKeyRiskReviewSummarySchema?.properties?.[field]
  ) {
    failures.push(
      `/api/billing/guardrails key_risk_queue.remediation_plan.review_summary should document ${field}`,
    );
  }
}

const billingGuardrailsKeyRiskReviewItemSchema =
  billingGuardrailsKeyRiskRemediationPlanSchema?.properties?.review_items
    ?.items as
    | {
        properties?: Record<string, any>;
        required?: string[];
      }
    | undefined;

for (const field of [
  "approval_status",
  "current_controls",
  "evidence_hrefs",
  "key_id",
  "operator_note",
  "patch_request",
  "recommended_change",
  "safety_checks",
]) {
  if (
    !billingGuardrailsKeyRiskReviewItemSchema?.required?.includes(field) ||
    !billingGuardrailsKeyRiskReviewItemSchema?.properties?.[field]
  ) {
    failures.push(
      `/api/billing/guardrails key_risk_queue.remediation_plan.review_items should document ${field}`,
    );
  }
}

for (const field of [
  "account_user_id",
  "apply_request",
  "automation_next_input",
  "dry_run_request",
  "key_risk",
  "links",
  "next_action",
  "remediation_plan",
  "requested",
  "selected_queue",
  "source_handoff",
  "support_action",
]) {
  if (
    !billingKeyRiskRemediationPreviewJsonSchema?.required?.includes(field) ||
    !billingKeyRiskRemediationPreviewJsonSchema.properties?.[field]
  ) {
    failures.push(
      `/api/billing/key-risk-remediation GET response should document ${field}`,
    );
  }
}

const billingKeyRiskRemediationPreviewSourceHandoffSchema =
  billingKeyRiskRemediationPreviewJsonSchema?.properties?.source_handoff as
    | OpenApiSchemaProbe
    | undefined;
const billingKeyRiskRemediationPreviewSupportActionSchema =
  billingKeyRiskRemediationPreviewJsonSchema?.properties?.support_action as
    | OpenApiSchemaProbe
    | undefined;

if (
  !billingKeyRiskRemediationPreviewSupportActionSchema?.enum?.includes(
    "api_key_limit_readiness_review",
  ) ||
  !billingKeyRiskRemediationPreviewSourceHandoffSchema?.properties?.source ||
  !billingKeyRiskRemediationPreviewSourceHandoffSchema.properties.source.enum?.includes(
    "support_action_log_limit_readiness_review",
  ) ||
  !billingKeyRiskRemediationPreviewSourceHandoffSchema.properties
    ?.readiness_review_pack_href ||
  !billingKeyRiskRemediationPreviewSourceHandoffSchema.properties
    ?.remediation_preview_href ||
  !billingKeyRiskRemediationPreviewSourceHandoffSchema.properties?.operator_step
) {
  failures.push(
    "/api/billing/key-risk-remediation GET response should document readiness-review source_handoff and api_key_limit_readiness_review support_action",
  );
}

if (
  !billingKeyRiskRemediationPreviewJsonSchema?.properties?.object ||
  !(
    billingKeyRiskRemediationPreviewJsonSchema.properties.object as {
      enum?: string[];
    }
  ).enum?.includes("billing.key_risk_remediation_plan_preview")
) {
  failures.push(
    "/api/billing/key-risk-remediation GET response should document billing.key_risk_remediation_plan_preview",
  );
}

for (const field of [
  "account_user_id",
  "automation_id",
  "dry_run_request",
  "links",
  "minimum_meaningful_items",
  "next_candidate_slices",
  "next_entrypoint_href",
  "operator_review_href",
  "priority",
  "required_work_items",
  "review_package",
  "reviewed_apply_request",
  "risks",
  "selected_queue",
  "source_handoff",
  "structured_handoff",
  "verification",
  "work_mode",
]) {
  if (
    !billingKeyRiskRemediationAutomationNextInputSchema?.required?.includes(
      field,
    ) ||
    !billingKeyRiskRemediationAutomationNextInputSchema.properties?.[field]
  ) {
    failures.push(
      `/api/billing/key-risk-remediation automation_next_input should document ${field}`,
    );
  }
}

if (
  !billingKeyRiskRemediationAutomationNextInputSchema?.properties?.object?.enum?.includes(
    "billing.key_risk_remediation_automation_next_input",
  ) ||
  !billingKeyRiskRemediationAutomationNextInputSchema.properties?.automation_id?.enum?.includes(
    "openrouter",
  ) ||
  billingKeyRiskRemediationAutomationNextInputSchema.properties
    ?.minimum_meaningful_items?.minimum !== 50 ||
  billingKeyRiskRemediationAutomationNextInputSchema.properties
    ?.required_work_items?.minItems !== 50
) {
  failures.push(
    "/api/billing/key-risk-remediation automation_next_input should document openrouter 50+ item heartbeat semantics",
  );
}

for (const field of [
  "dry_run",
  "key_risk",
  "operator_approval",
  "patch_requests",
  "support_action",
]) {
  if (!billingKeyRiskRemediationRequestSchema?.properties?.[field]) {
    failures.push(
      `/api/billing/key-risk-remediation request should document ${field}`,
    );
  }
}

const billingKeyRiskRemediationPatchRequestsSchema =
  billingKeyRiskRemediationRequestSchema?.properties?.patch_requests as
    | {
        maxItems?: number;
        items?: {
          properties?: Record<string, { minimum?: number }>;
          required?: string[];
        };
      }
    | undefined;

if (
  billingKeyRiskRemediationPatchRequestsSchema?.maxItems !== 25 ||
  !billingKeyRiskRemediationPatchRequestsSchema.items?.required?.includes(
    "id",
  ) ||
  !billingKeyRiskRemediationPatchRequestsSchema.items.properties
    ?.monthlyBudgetUsd ||
  !billingKeyRiskRemediationPatchRequestsSchema.items.properties
    ?.requestsPerMinute
) {
  failures.push(
    "/api/billing/key-risk-remediation request should document bounded patch_requests",
  );
}

const billingKeyRiskRemediationOperatorApprovalSchema =
  billingKeyRiskRemediationRequestSchema?.properties?.operator_approval as
    | {
        description?: string;
        properties?: Record<string, unknown>;
        required?: string[];
      }
    | undefined;

for (const field of [
  "approved",
  "approved_at",
  "approval_note",
  "approved_patch_ids",
  "reviewer",
]) {
  if (
    !billingKeyRiskRemediationOperatorApprovalSchema?.required?.includes(
      field,
    ) ||
    !billingKeyRiskRemediationOperatorApprovalSchema.properties?.[field]
  ) {
    failures.push(
      `/api/billing/key-risk-remediation request operator_approval should document ${field}`,
    );
  }
}

if (
  !billingKeyRiskRemediationOperatorApprovalSchema?.description?.includes(
    "required when POST /api/billing/key-risk-remediation is called with dry_run:false",
  )
) {
  failures.push(
    "/api/billing/key-risk-remediation request operator_approval should document reviewed apply enforcement",
  );
}

for (const field of [
  "account_user_id",
  "applied",
  "approval_receipts",
  "automation_next_input",
  "dry_run",
  "key_risk",
  "links",
  "receipt_summary",
  "requested",
  "results",
  "reviewed_apply_request",
  "skipped",
  "support_action",
]) {
  if (
    !billingKeyRiskRemediationJsonSchema?.required?.includes(field) ||
    !billingKeyRiskRemediationJsonSchema.properties?.[field]
  ) {
    failures.push(
      `/api/billing/key-risk-remediation response should document ${field}`,
    );
  }
}

const billingKeyRiskRemediationApplyAutomationNextInputSchema =
  billingKeyRiskRemediationJsonSchema?.properties?.automation_next_input as
    | {
        properties?: Record<string, any>;
        required?: string[];
      }
    | undefined;

for (const field of [
  "account_user_id",
  "automation_id",
  "dry_run_request",
  "links",
  "minimum_meaningful_items",
  "next_candidate_slices",
  "next_entrypoint_href",
  "operator_review_href",
  "priority",
  "required_work_items",
  "review_package",
  "reviewed_apply_request",
  "risks",
  "selected_queue",
  "structured_handoff",
  "verification",
  "work_mode",
]) {
  if (
    !billingKeyRiskRemediationApplyAutomationNextInputSchema?.required?.includes(
      field,
    ) ||
    !billingKeyRiskRemediationApplyAutomationNextInputSchema.properties?.[field]
  ) {
    failures.push(
      `/api/billing/key-risk-remediation POST automation_next_input should document ${field}`,
    );
  }
}

if (
  !billingKeyRiskRemediationApplyAutomationNextInputSchema?.properties?.object?.enum?.includes(
    "billing.key_risk_remediation_automation_next_input",
  ) ||
  !billingKeyRiskRemediationApplyAutomationNextInputSchema.properties?.automation_id?.enum?.includes(
    "openrouter",
  ) ||
  billingKeyRiskRemediationApplyAutomationNextInputSchema.properties
    ?.minimum_meaningful_items?.minimum !== 50 ||
  billingKeyRiskRemediationApplyAutomationNextInputSchema.properties
    ?.required_work_items?.minItems !== 50
) {
  failures.push(
    "/api/billing/key-risk-remediation POST automation_next_input should document openrouter 50+ item heartbeat semantics",
  );
}

const billingKeyRiskRemediationApplyRequestSchema =
  billingKeyRiskRemediationJsonSchema?.properties?.reviewed_apply_request as
    | {
        properties?: Record<
          string,
          { enum?: Array<boolean | string>; items?: unknown; maxItems?: number }
        >;
        required?: string[];
      }
    | undefined;

for (const field of [
  "dry_run",
  "key_risk",
  "operator_approval",
  "patch_requests",
  "support_action",
]) {
  if (
    !billingKeyRiskRemediationApplyRequestSchema?.required?.includes(field) ||
    !billingKeyRiskRemediationApplyRequestSchema.properties?.[field]
  ) {
    failures.push(
      `/api/billing/key-risk-remediation reviewed_apply_request should document ${field}`,
    );
  }
}

if (
  !billingKeyRiskRemediationApplyRequestSchema?.properties?.dry_run?.enum?.includes(
    false,
  ) ||
  billingKeyRiskRemediationApplyRequestSchema.properties?.patch_requests
    ?.maxItems !== 25 ||
  !billingKeyRiskRemediationApplyRequestSchema.properties?.operator_approval
) {
  failures.push(
    "/api/billing/key-risk-remediation reviewed_apply_request should document dry_run false, operator_approval, and bounded patch_requests",
  );
}

const billingKeyRiskRemediationResultSchema =
  billingKeyRiskRemediationJsonSchema?.properties?.results?.items as
    | {
        properties?: Record<string, { enum?: string[] }>;
        required?: string[];
      }
    | undefined;
const billingKeyRiskRemediationApprovalReceiptSchema =
  billingKeyRiskRemediationJsonSchema?.properties?.approval_receipts?.items as
    | {
        properties?: Record<string, unknown>;
        required?: string[];
      }
    | undefined;
const billingKeyRiskRemediationReceiptSummarySchema =
  billingKeyRiskRemediationJsonSchema?.properties?.receipt_summary as
    | {
        properties?: Record<string, unknown>;
        required?: string[];
      }
    | undefined;

if (
  !billingKeyRiskRemediationResultSchema?.required?.includes("status") ||
  !billingKeyRiskRemediationResultSchema.properties?.status?.enum?.includes(
    "dry_run",
  ) ||
  !billingKeyRiskRemediationResultSchema.properties.status.enum.includes(
    "applied",
  ) ||
  !billingKeyRiskRemediationResultSchema.properties.status.enum.includes(
    "not_found",
  )
) {
  failures.push(
    "/api/billing/key-risk-remediation results should document dry_run/applied/not_found",
  );
}

for (const field of [
  "action",
  "applied_controls",
  "applied_patch_approved",
  "approval_note",
  "approved_at",
  "approved_patch_ids",
  "audit_event_id",
  "audit_href",
  "dashboard_key_href",
  "requested_patch",
  "reviewer",
]) {
  if (
    !billingKeyRiskRemediationApprovalReceiptSchema?.required?.includes(
      field,
    ) ||
    !billingKeyRiskRemediationApprovalReceiptSchema.properties?.[field]
  ) {
    failures.push(
      `/api/billing/key-risk-remediation approval_receipts should document ${field}`,
    );
  }
}

for (const field of ["action", "approved_receipts", "object"]) {
  if (
    !billingKeyRiskRemediationReceiptSummarySchema?.required?.includes(field) ||
    !billingKeyRiskRemediationReceiptSummarySchema.properties?.[field]
  ) {
    failures.push(
      `/api/billing/key-risk-remediation receipt_summary should document ${field}`,
    );
  }
}

const billingKeyRiskRemediationLinksSchema = billingKeyRiskRemediationJsonSchema
  ?.properties?.links as
  | { properties?: Record<string, unknown>; required?: string[] }
  | undefined;

for (const field of ["dashboard_keys", "guardrails", "key_management"]) {
  if (
    !billingKeyRiskRemediationLinksSchema?.required?.includes(field) ||
    !billingKeyRiskRemediationLinksSchema.properties?.[field]
  ) {
    failures.push(
      `/api/billing/key-risk-remediation links should document ${field}`,
    );
  }
}

for (const field of ["activity", "support_report"]) {
  if (
    !billingKeyRiskRemediationLinksSchema?.required?.includes(field) ||
    !billingKeyRiskRemediationLinksSchema.properties?.[field]
  ) {
    failures.push(
      `/api/billing/key-risk-remediation links should document ${field}`,
    );
  }
}

for (const field of ["activity_href", "audit_href", "dashboard_href"]) {
  if (!billingKeyRiskRemediationResultSchema?.properties?.[field]) {
    failures.push(
      `/api/billing/key-risk-remediation results should document ${field}`,
    );
  }
}

for (const field of [
  "account_user_id",
  "action",
  "automation_next_input",
  "data",
  "has_more",
  "key_risk",
  "links",
  "returned",
  "support_action",
  "total_matching_action_events",
]) {
  if (
    !billingKeyRiskRemediationAuditJsonSchema?.required?.includes(field) ||
    !billingKeyRiskRemediationAuditJsonSchema.properties?.[field]
  ) {
    failures.push(
      `/api/billing/key-risk-remediation/audit response should document ${field}`,
    );
  }
}

const billingKeyRiskRemediationAuditObjectSchema =
  billingKeyRiskRemediationAuditJsonSchema?.properties?.object as
    | { enum?: string[] }
    | undefined;

if (
  !billingKeyRiskRemediationAuditObjectSchema?.enum?.includes(
    "billing.key_risk_remediation_audit_evidence",
  )
) {
  failures.push(
    "/api/billing/key-risk-remediation/audit should document billing.key_risk_remediation_audit_evidence",
  );
}

if (
  !billingKeyRiskRemediationAuditDataSchema?.required?.includes(
    "evidence_hrefs",
  ) ||
  !billingKeyRiskRemediationAuditDataSchema.properties?.approval_receipt ||
  !billingKeyRiskRemediationAuditDataSchema.properties?.evidence_hrefs?.required?.includes(
    "audit_href",
  ) ||
  !billingKeyRiskRemediationAuditDataSchema.properties.evidence_hrefs.required.includes(
    "dashboard_key_href",
  )
) {
  failures.push(
    "/api/billing/key-risk-remediation/audit data should document approval_receipt plus audit and dashboard evidence hrefs",
  );
}

if (
  !billingKeyRiskRemediationAuditNextInputSchema?.properties?.object?.enum?.includes(
    "billing.key_risk_remediation_audit_next_input",
  ) ||
  !billingKeyRiskRemediationAuditNextInputSchema.properties?.automation_id?.enum?.includes(
    "openrouter",
  ) ||
  billingKeyRiskRemediationAuditNextInputSchema.properties
    ?.minimum_meaningful_items?.minimum !== 50 ||
  billingKeyRiskRemediationAuditNextInputSchema.properties?.required_work_items
    ?.minItems !== 50 ||
  !billingKeyRiskRemediationAuditNextInputSchema.required?.includes(
    "receipt_summary",
  ) ||
  !billingKeyRiskRemediationAuditNextInputSchema.properties?.receipt_summary
) {
  failures.push(
    "/api/billing/key-risk-remediation/audit automation_next_input should document openrouter 50+ item heartbeat semantics and receipt_summary",
  );
}

for (const field of [
  "dashboard_keys",
  "guardrails",
  "remediation_preview",
  "self",
  "support_ticket_manifest",
]) {
  if (
    !billingKeyRiskRemediationAuditLinksSchema?.required?.includes(field) ||
    !billingKeyRiskRemediationAuditLinksSchema.properties?.[field]
  ) {
    failures.push(
      `/api/billing/key-risk-remediation/audit links should document ${field}`,
    );
  }
}

for (const field of [
  "alerts_href",
  "count",
  "csv_href",
  "key_risk",
  "queue_href",
  "remediation_plan",
  "report_href",
  "selected",
  "support_action",
]) {
  if (
    !billingInvestigationKeyRiskQueueSchema?.required?.includes(field) ||
    !billingInvestigationKeyRiskQueueSchema?.properties?.[field]
  ) {
    failures.push(
      `/api/billing/investigation summary.key_risk_queue should document ${field}`,
    );
  }
}

if (
  !billingGuardrailsKeyRiskQueueSchema?.properties?.key_risk?.enum?.includes(
    "all",
  ) ||
  !billingGuardrailsKeyRiskQueueSchema.properties.key_risk.enum.includes(
    "budget_exhausted",
  ) ||
  !billingGuardrailsKeyRiskQueueSchema.properties.key_risk.enum.includes(
    "missing_monthly_budget",
  ) ||
  !billingGuardrailsKeyRiskQueueSchema.properties.key_risk.enum.includes(
    "rate_limit_exhausted",
  )
) {
  failures.push(
    "/api/billing/guardrails should document key_risk_queue reasons",
  );
}

if (
  !billingGuardrailsKeyRiskQueueSchema?.properties?.support_action?.enum?.includes(
    "all",
  ) ||
  !billingGuardrailsKeyRiskQueueSchema.properties.support_action.enum.includes(
    "review_budget",
  ) ||
  !billingGuardrailsKeyRiskQueueSchema.properties.support_action.enum.includes(
    "review_limit",
  )
) {
  failures.push(
    "/api/billing/guardrails should document key_risk_queue support actions",
  );
}

if (
  !billingInvestigationPaidUsageQueueSchema?.properties?.action?.enum?.includes(
    "configure_stripe",
  ) ||
  !billingInvestigationPaidUsageQueueSchema.properties.action.enum.includes(
    "setup_payment_method",
  ) ||
  !billingInvestigationPaidUsageQueueSchema.properties.action.enum.includes(
    "top_up_credits",
  ) ||
  !billingInvestigationPaidUsageQueueSchema.properties.reason?.enum?.includes(
    "paid_usage_payment_method_missing",
  )
) {
  failures.push(
    "/api/billing/investigation should document paid usage support queues",
  );
}

for (const field of [
  "alerts",
  "auto_top_up_attempt",
  "billing_console",
  "checkout",
  "guardrails",
  "payment_method_setup",
  "self",
  "settings",
  "status",
  "support_report",
]) {
  if (
    !billingStatusLinksSchema?.required?.includes(field) ||
    !billingStatusLinksSchema?.properties?.[field]
  ) {
    failures.push(`/api/billing/status links should document ${field}`);
  }
}

if (
  !billingInvestigationContent["application/json"] ||
  !billingInvestigationContent["text/markdown"]
) {
  failures.push(
    "/api/billing/investigation should document both JSON and Markdown success responses",
  );
}

if (
  typeof billingInvestigationDescription !== "string" ||
  !billingInvestigationDescription.includes(
    "runtime guardrail ticket handoff",
  ) ||
  !billingInvestigationDescription.includes("review_guardrail_activity")
) {
  failures.push(
    "/api/billing/investigation should document runtime guardrail ticket handoff in Markdown reports",
  );
}

for (const field of [
  "created_at",
  "generation_href",
  "model",
  "provider",
  "status_code",
]) {
  if (!billingInvestigationNextActionSchema?.properties?.[field]) {
    failures.push(
      `/api/billing/investigation next_actions should document ${field}`,
    );
  }
}

if (
  !billingInvestigationNextActionSchema?.properties?.generation_href?.description?.includes(
    "runtime guardrail rejection",
  )
) {
  failures.push(
    "/api/billing/investigation next_actions generation_href should document runtime guardrail evidence",
  );
}

if (
  !billingReceiptsContent["application/json"] ||
  !billingReceiptsContent["text/csv"] ||
  !billingReceiptsContent["application/vnd.ai-gateway.billing-ticket+json"]
) {
  failures.push(
    "/api/billing/receipts should document JSON, CSV, and ticket draft success responses",
  );
}

if (
  !billingReceiptsTicketSchema?.required?.includes("handoff_markdown") ||
  !billingReceiptsTicketSchema.required.includes("evidence") ||
  !billingReceiptsTicketSchema.properties?.receipt_support_action ||
  !billingReceiptsTicketSchema.properties.receipt_evidence_status
) {
  failures.push(
    "/api/billing/receipts should document the receipt support-ticket draft response schema",
  );
}

if (
  !billingReceiptsLinksSchema?.required?.includes("csv") ||
  !billingReceiptsLinksSchema?.properties?.csv
) {
  failures.push(
    "/api/billing/receipts should document the current page CSV link",
  );
}

if (
  !billingReceiptsLinksSchema?.required?.includes("markdown_report") ||
  !billingReceiptsLinksSchema?.properties?.markdown_report
) {
  failures.push(
    "/api/billing/receipts should document the current filter Markdown report link",
  );
}

for (const field of ["actionHref", "blockers", "code", "tone"]) {
  if (
    !billingInvestigationPaidUsageReadinessSchema?.required?.includes(field) ||
    !billingInvestigationPaidUsageReadinessSchema?.properties?.[field]
  ) {
    failures.push(
      `/api/billing/investigation summary.paid_usage_readiness should document ${field}`,
    );
  }
}

for (const field of [
  "alerts",
  "billing_console",
  "export_json",
  "guardrails",
  "investigation",
  "ledger",
  "settings",
  "support_report",
]) {
  if (
    !billingReceiptsLinksSchema?.required?.includes(field) ||
    !billingReceiptsLinksSchema?.properties?.[field]
  ) {
    failures.push(`/api/billing/receipts links should document ${field}`);
  }
}

if (
  !billingLedgerContent["application/json"] ||
  !billingLedgerContent["text/csv"]
) {
  failures.push(
    "/api/billing/ledger should document both JSON and CSV success responses",
  );
}

if (
  !billingLedgerLinksSchema?.required?.includes("csv") ||
  !billingLedgerLinksSchema?.properties?.csv
) {
  failures.push(
    "/api/billing/ledger should document the current page CSV link",
  );
}

if (
  !billingLedgerLinksSchema?.required?.includes("markdown_report") ||
  !billingLedgerLinksSchema?.properties?.markdown_report
) {
  failures.push(
    "/api/billing/ledger should document the current ledger Markdown report link",
  );
}

for (const field of [
  "alerts",
  "billing_console",
  "guardrails",
  "investigation",
  "receipts",
  "settings",
  "support_report",
]) {
  if (
    !billingLedgerLinksSchema?.required?.includes(field) ||
    !billingLedgerLinksSchema?.properties?.[field]
  ) {
    failures.push(`/api/billing/ledger links should document ${field}`);
  }
}

if (
  !billingInvestigationLinksSchema?.required?.includes("receipt_all_queue") ||
  !billingInvestigationLinksSchema?.properties?.receipt_all_queue
) {
  failures.push(
    "/api/billing/investigation should document the all receipt queue link",
  );
}

if (
  !billingInvestigationLinksSchema?.required?.includes("ledger_csv") ||
  !billingInvestigationLinksSchema?.properties?.ledger_csv
) {
  failures.push(
    "/api/billing/investigation should document the ledger CSV link",
  );
}

for (const field of [
  "paid_usage_all_queue",
  "paid_usage_all_queue_csv",
  "paid_usage_all_queue_report",
]) {
  if (
    !billingInvestigationLinksSchema?.required?.includes(field) ||
    !billingInvestigationLinksSchema?.properties?.[field]
  ) {
    failures.push(`/api/billing/investigation links should document ${field}`);
  }
}

if (
  !billingReceiptManifestEntrySchema?.properties?.receipt_support_action?.enum?.includes(
    "all",
  ) ||
  !billingReceiptManifestEntrySchema?.properties?.receipt_evidence_status?.enum?.includes(
    "all",
  )
) {
  failures.push(
    "/api/billing/investigation manifest should document all receipt queue filters",
  );
}

const billingReceiptItemSchemas: Array<
  [
    string,
    (
      | {
          properties?: Record<string, { description?: string }>;
          required?: string[];
        }
      | undefined
    ),
  ]
> = [
  ["/api/billing/ledger data items", billingLedgerItemSchema],
  ["/api/billing/receipts data items", billingReceiptsItemSchema],
];

for (const [label, schema] of billingReceiptItemSchemas) {
  if (
    !schema?.required?.includes("resolve_href") ||
    !schema.properties?.resolve_href
  ) {
    failures.push(`${label} should document resolve_href`);
  }

  if (
    !schema?.properties?.resolve_href?.description?.includes(
      "Direct receipt support target",
    )
  ) {
    failures.push(
      `${label} resolve_href should document direct support semantics`,
    );
  }
}

const billingReceiptQueueSchemas: Array<
  [
    string,
    (
      | {
          properties?: Record<string, { description?: string }>;
          required?: string[];
        }
      | undefined
    ),
  ]
> = [
  [
    "/api/billing/investigation receipt_support_queue",
    billingInvestigationReceiptSupportQueueSchema,
  ],
  ["/api/billing/receipts support_queue", billingReceiptsSupportQueueSchema],
  [
    "/api/billing/investigation receipt_support_queue_manifest",
    billingReceiptManifestEntrySchema,
  ],
];

for (const [label, schema] of billingReceiptQueueSchemas) {
  if (
    !schema?.required?.includes("resolve_href") ||
    !schema.properties?.resolve_href
  ) {
    failures.push(`${label} should document resolve_href`);
  }

  if (
    !schema?.properties?.resolve_href?.description?.includes(
      "Direct receipt support queue target",
    )
  ) {
    failures.push(
      `${label} resolve_href should document direct queue semantics`,
    );
  }
}

if (
  !billingReceiptEvidenceLinksSchema?.required?.includes("all") ||
  !billingReceiptEvidenceLinksSchema?.properties?.all
) {
  failures.push(
    "/api/billing/investigation receipt evidence links should document all",
  );
}

for (const field of [
  "export_csv",
  "export_json",
  "ledger",
  "receipts",
  "support_report",
]) {
  if (
    !billingGuardrailsLinksSchema?.required?.includes(field) ||
    !billingGuardrailsLinksSchema?.properties?.[field]
  ) {
    failures.push(`/api/billing/guardrails links should document ${field}`);
  }
}

for (const field of [
  "alerts",
  "auto_top_up_attempt",
  "export_csv",
  "export_json",
  "investigation",
  "ledger",
  "receipts",
  "support_report",
]) {
  if (
    !billingSettingsLinksSchema?.required?.includes(field) ||
    !billingSettingsLinksSchema?.properties?.[field]
  ) {
    failures.push(`/api/billing/settings links should document ${field}`);
  }
}

const cheapestPreset = routingPresets?.find(
  (preset) => preset.id === "cheapest",
);
if (
  cheapestPreset?.provider?.sort !== "price" ||
  cheapestPreset.provider.max_price?.prompt !== "1" ||
  cheapestPreset.provider.max_price?.completion !== "5"
) {
  failures.push(
    "OpenAPI cheapest routing preset must publish OpenRouter-style sort and max_price caps",
  );
}

const fastestPreset = routingPresets?.find((preset) => preset.id === "fastest");
const fastestPresetSort =
  typeof fastestPreset?.provider?.sort === "object"
    ? fastestPreset.provider.sort
    : undefined;
if (
  fastestPresetSort?.by !== "latency" ||
  fastestPresetSort.partition !== "none" ||
  fastestPreset?.provider?.preferred_min_throughput?.p50 !== 80 ||
  fastestPreset?.provider?.preferred_min_throughput?.p90 !== 40 ||
  fastestPreset?.provider?.preferred_max_latency?.p50 !== 0.6 ||
  fastestPreset?.provider?.preferred_max_latency?.p90 !== 1.2
) {
  failures.push(
    "OpenAPI fastest routing preset must publish OpenRouter-style object sort and percentile health cutoffs",
  );
}

for (const field of [
  "allow_fallbacks",
  "data_collection",
  "ignore",
  "max_price",
  "only",
  "order",
  "quantizations",
  "require_parameters",
  "sort",
  "zdr",
]) {
  if (!routingPolicySchema?.required?.includes(field)) {
    failures.push(
      `ChatCompletionResponse openrouter_metadata.routing_policy is missing required ${field}`,
    );
  }

  if (!routingPolicySchema?.properties?.[field]) {
    failures.push(
      `ChatCompletionResponse openrouter_metadata.routing_policy is missing property ${field}`,
    );
  }
}

for (const field of [
  "filtered_routes",
  "routing_policy",
  "strategy",
  "summary",
  "support_diagnostic",
  "routes",
]) {
  if (!routingSimulationResponse.required?.includes(field)) {
    failures.push(`RoutingSimulationResponse is missing required ${field}`);
  }
}

for (const field of [
  "allow_fallbacks",
  "data_collection",
  "ignore",
  "max_price",
  "only",
  "order",
  "quantizations",
  "require_parameters",
  "sort",
  "zdr",
]) {
  if (!routingSimulationPolicySchema?.required?.includes(field)) {
    failures.push(
      `RoutingSimulationResponse routing_policy is missing required ${field}`,
    );
  }
}

for (const field of ["pricing", "routing_signals"]) {
  if (!routingSimulationRouteSchema?.required?.includes(field)) {
    failures.push(`RoutingSimulationRoute is missing required ${field}`);
  }

  if (!routingSimulationRouteSchema?.properties?.[field]) {
    failures.push(`RoutingSimulationRoute is missing property ${field}`);
  }

  if (!routingSimulationFilteredRouteSchema?.required?.includes(field)) {
    failures.push(
      `RoutingSimulationFilteredRoute is missing required ${field}`,
    );
  }

  if (!routingSimulationFilteredRouteSchema?.properties?.[field]) {
    failures.push(
      `RoutingSimulationFilteredRoute is missing property ${field}`,
    );
  }
}

if (
  !routingSimulationFilteredRouteSchema?.required?.includes(
    "suggested_actions",
  ) ||
  !routingSimulationFilteredRouteSchema?.properties?.suggested_actions
) {
  failures.push(
    "RoutingSimulationFilteredRoute is missing required suggested_actions",
  );
}

for (const field of [
  "audio_usd",
  "exceeded",
  "image_usd",
  "input_per_million_usd",
  "max_price_exceeded",
  "output_per_million_usd",
  "pricing_available",
  "request_usd",
]) {
  const routePricingSchema = routingSimulationRouteSchema?.properties?.pricing;
  const filteredRoutePricingSchema =
    routingSimulationFilteredRouteSchema?.properties?.pricing;

  if (!routePricingSchema?.required?.includes(field)) {
    failures.push(
      `RoutingSimulationRoute pricing is missing required ${field}`,
    );
  }

  if (!routePricingSchema?.properties?.[field]) {
    failures.push(
      `RoutingSimulationRoute pricing is missing property ${field}`,
    );
  }

  if (!filteredRoutePricingSchema?.required?.includes(field)) {
    failures.push(
      `RoutingSimulationFilteredRoute pricing is missing required ${field}`,
    );
  }

  if (!filteredRoutePricingSchema?.properties?.[field]) {
    failures.push(
      `RoutingSimulationFilteredRoute pricing is missing property ${field}`,
    );
  }
}

for (const field of [
  "latency_ms",
  "source",
  "throughput_tokens_per_second",
  "uptime_last_30m",
]) {
  const routeSignalSchema =
    routingSimulationRouteSchema?.properties?.routing_signals;
  const filteredRouteSignalSchema =
    routingSimulationFilteredRouteSchema?.properties?.routing_signals;

  if (!routeSignalSchema?.required?.includes(field)) {
    failures.push(
      `RoutingSimulationRoute routing_signals is missing required ${field}`,
    );
  }

  if (!routeSignalSchema?.properties?.[field]) {
    failures.push(
      `RoutingSimulationRoute routing_signals is missing property ${field}`,
    );
  }

  if (!filteredRouteSignalSchema?.required?.includes(field)) {
    failures.push(
      `RoutingSimulationFilteredRoute routing_signals is missing required ${field}`,
    );
  }

  if (!filteredRouteSignalSchema?.properties?.[field]) {
    failures.push(
      `RoutingSimulationFilteredRoute routing_signals is missing property ${field}`,
    );
  }
}

const routingSimulationSupportDiagnosticSchema =
  routingSimulationResponse.properties?.support_diagnostic;

for (const field of [
  "candidate_routes",
  "cap_failures",
  "filtered_routes",
  "markdown",
  "next_actions",
  "selected_route",
]) {
  if (!routingSimulationSupportDiagnosticSchema?.required?.includes(field)) {
    failures.push(
      `RoutingSimulationResponse support_diagnostic is missing required ${field}`,
    );
  }

  if (!routingSimulationSupportDiagnosticSchema?.properties?.[field]) {
    failures.push(
      `RoutingSimulationResponse support_diagnostic is missing property ${field}`,
    );
  }
}

const routingSimulationSupportCandidateSchema =
  routingSimulationSupportDiagnosticSchema?.properties?.candidate_routes?.items;
const routingSimulationSupportFilteredSchema =
  routingSimulationSupportDiagnosticSchema?.properties?.filtered_routes?.items;
const routingSimulationSupportSelectedSchema =
  routingSimulationSupportDiagnosticSchema?.properties?.selected_route?.oneOf?.find(
    (schema) => schema.properties,
  );
const routingSimulationSupportCapFailureSchema =
  routingSimulationSupportDiagnosticSchema?.properties?.cap_failures?.items;

for (const field of [
  "health",
  "pricing",
  "provider",
  "routing_signals",
  "upstream_model",
]) {
  if (!routingSimulationSupportCandidateSchema?.properties?.[field]) {
    failures.push(
      `RoutingSimulationResponse support candidate route is missing property ${field}`,
    );
  }

  if (!routingSimulationSupportSelectedSchema?.properties?.[field]) {
    failures.push(
      `RoutingSimulationResponse support selected route is missing property ${field}`,
    );
  }
}

for (const field of [
  "pricing",
  "provider",
  "reason_labels",
  "reasons",
  "routing_signals",
  "suggested_actions",
  "upstream_model",
]) {
  if (!routingSimulationSupportFilteredSchema?.properties?.[field]) {
    failures.push(
      `RoutingSimulationResponse support filtered route is missing property ${field}`,
    );
  }
}

for (const field of ["provider", "summary", "upstream_model"]) {
  if (!routingSimulationSupportCapFailureSchema?.properties?.[field]) {
    failures.push(
      `RoutingSimulationResponse support cap failure is missing property ${field}`,
    );
  }
}

if (
  !routingSimulationResponse.properties?.strategy?.enum?.includes("fallback")
) {
  failures.push("RoutingSimulationResponse strategy must include fallback");
}

for (const reasonCode of [
  "max_price_exceeded",
  "provider_ignored",
  "data_policy_mismatch",
]) {
  if (!routeFilterReasonCodes.includes(reasonCode)) {
    failures.push(
      `RouteFilterReasonListResponse is missing reason code ${reasonCode}`,
    );
  }
}

for (const field of ["action", "code", "example", "label"]) {
  if (!routeFilterReasonSchema?.required?.includes(field)) {
    failures.push(
      `RouteFilterReasonListResponse reason is missing required ${field}`,
    );
  }

  if (!routeFilterReasonSchema?.properties?.[field]) {
    failures.push(
      `RouteFilterReasonListResponse reason is missing property ${field}`,
    );
  }
}

for (const header of [
  "x-gateway-provider",
  "x-gateway-route-summary",
  "x-gateway-route-trace",
  "x-gateway-upstream-model",
]) {
  if (!chatCompletionHeaders[header]) {
    failures.push(
      `Chat completion response is missing ${header} response header contract`,
    );
  }

  if (!routeDiagnosticHeaders.includes(header)) {
    failures.push(
      `RouteFilterReasonListResponse is missing diagnostic header ${header}`,
    );
  }
}

for (const errorType of [
  "api_error",
  "authentication_error",
  "billing_error",
  "invalid_request_error",
  "permission_error",
  "rate_limit_error",
]) {
  if (!openAIErrorTypes.includes(errorType)) {
    failures.push(`OpenAIError schema is missing error type ${errorType}`);
  }
}

if (failures.length > 0) {
  console.error("OpenAPI contract check failed:");

  for (const failure of failures) {
    console.error(`- ${failure}`);
  }

  process.exit(1);
}

console.log(
  `OpenAPI contract check passed: ${expectedOperations.length} operations verified.`,
);
