import { createFileRoute } from "@tanstack/react-router";

import { isApiKeyWorkspaceNotFoundError } from "#/lib/api-key-errors";
import { buildApiKeyAutomationExecutionPolicy } from "#/lib/api-key-automation-execution-policy";

import {
  API_ERROR_CODES,
  apiErrorResponse,
  readJsonObjectBody,
  readRequiredString,
  requireSameOriginMutation,
  unauthorizedResponse,
} from "#/lib/http-json";
import type { ApiKeyProductionProbeEvidence } from "#/lib/support-action-log.server";

type ApiKeyRequestBody = {
  allowedModels?: unknown;
  budgetResetInterval?: unknown;
  canManageKeys?: unknown;
  isProvisioningKey?: unknown;
  is_provisioning_key?: unknown;
  disabled?: unknown;
  expiresAt?: unknown;
  id?: unknown;
  includeByokUsageInLimits?: unknown;
  monthlyBudgetUsd?: unknown;
  name?: unknown;
  requestsPerMinute?: unknown;
  tokensPerMinute?: unknown;
  workspace_id?: unknown;
  workspaceId?: unknown;
};

export const Route = createFileRoute("/api/keys")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        try {
          const [
            { listApiKeysForUser },
            { readLatestApiKeyProductionProbeEvidenceForUser },
            { readCurrentSession },
            { ensureDefaultWorkspaceForUser, listOpenRouterWorkspacesForUser },
          ] = await Promise.all([
            import("#/lib/api-keys.server"),
            import("#/lib/support-action-log.server"),
            import("#/lib/session.server"),
            import("#/lib/workspaces.server"),
          ]);
          const session = await readCurrentSession();

          if (!session) {
            return unauthorizedResponse();
          }

          const workspaceScope = await readDashboardWorkspaceScope(
            new URL(request.url).searchParams.get("workspace_id"),
            session.user.id,
          );
          if (!workspaceScope.ok) return workspaceScope.response;

          const defaultWorkspace = await ensureDefaultWorkspaceForUser(
            session.user.id,
          );
          const [keys, workspaces] = await Promise.all([
            listApiKeysForUser(session.user.id, workspaceScope.value),
            listOpenRouterWorkspacesForUser(session.user.id, { limit: 100 }),
          ]);
          const productionProbeEvidence =
            keys.length === 0
              ? undefined
              : filterApiKeyProductionProbeEvidenceForVisibleKeys(
                  await readLatestApiKeyProductionProbeEvidenceForUser(
                    session.user.id,
                  ),
                  keys,
                );
          const activeKeys = keys.filter(
            (key) =>
              !key.canManageKeys &&
              !key.disabledAt &&
              !isExpiredIsoDate(key.expiresAt),
          );

          return Response.json(
            buildApiKeysReadinessResponse({
              activeKeyCount: activeKeys.length,
              defaultWorkspace,
              keys,
              productionProbeEvidence,
              workspaceCount: workspaces.total_count,
            }),
          );
        } catch (error) {
          return apiKeyOperationFailedResponse(error, "read");
        }
      },
      POST: async ({ request }) => {
        try {
          const originError = requireSameOriginMutation(request);
          if (originError) return originError;

          const { createApiKeyForCurrentUser } = await import(
            "#/lib/api-keys.server"
          );
          const parsed = await readJsonObjectBody<ApiKeyRequestBody>(request);

          if (!parsed.ok) {
            return parsed.response;
          }

          const body = parsed.body;
          const workspaceId = await readCreateWorkspaceId(
            body.workspaceId ?? body.workspace_id,
          );

          if (!workspaceId.ok) {
            return workspaceId.response;
          }

          const created = await createApiKeyForCurrentUser(
            buildCreateApiKeyInput(body, workspaceId.value),
          );

          return Response.json(buildApiKeyCreateSuccessResponse(created));
        } catch (error) {
          return apiKeyOperationFailedResponse(error, "create");
        }
      },
      PATCH: async ({ request }) => {
        try {
          const originError = requireSameOriginMutation(request);
          if (originError) return originError;

          const {
            resolveApiKeyIdByHashForCurrentUser,
            setApiKeyDisabledForCurrentUser,
            updateApiKeyAllowedModelsForCurrentUser,
          } = await import("#/lib/api-keys.server");
          const parsed = await readJsonObjectBody<ApiKeyRequestBody>(request);

          if (!parsed.ok) {
            return parsed.response;
          }

          const body = parsed.body;

          const keyLocator = readKeyId(body.id);
          if (!keyLocator.ok) return keyLocator.response;
          const workspaceId = await readDashboardWorkspaceScope(
            body.workspaceId ?? body.workspace_id,
          );
          if (!workspaceId.ok) return workspaceId.response;
          const keyId = await resolveApiKeyIdByHashForCurrentUser(
            keyLocator.value,
            workspaceId.value,
          );
          if (!keyId) return apiKeyNotFoundResponse();

          if (typeof body.disabled === "boolean") {
            let result: Awaited<
              ReturnType<typeof setApiKeyDisabledForCurrentUser>
            >;
            try {
              result = await setApiKeyDisabledForCurrentUser(
                keyId,
                body.disabled,
                workspaceId.value,
              );
            } catch (error) {
              if (isApiKeyWorkspaceNotFoundError(error)) {
                return apiKeyNotFoundResponse();
              }
              throw error;
            }

            if ("error" in result) {
              return apiKeyNotFoundResponse();
            }

            return Response.json({ ...result, id: keyLocator.value });
          }

          const allowedModels =
            typeof body.allowedModels === "string" ? body.allowedModels : "";
          let result: Awaited<
            ReturnType<typeof updateApiKeyAllowedModelsForCurrentUser>
          >;
          try {
            result = await updateApiKeyAllowedModelsForCurrentUser(
              keyId,
              {
                allowedModels,
                budgetResetInterval: body.budgetResetInterval,
                canManageKeys: body.canManageKeys,
                expiresAt: body.expiresAt,
                includeByokUsageInLimits: body.includeByokUsageInLimits,
                monthlyBudgetUsd: body.monthlyBudgetUsd,
                requestsPerMinute: body.requestsPerMinute,
                tokensPerMinute: body.tokensPerMinute,
              },
              workspaceId.value,
            );
          } catch (error) {
            if (isApiKeyWorkspaceNotFoundError(error)) {
              return apiKeyNotFoundResponse();
            }
            throw error;
          }

          if ("error" in result) {
            return apiKeyNotFoundResponse();
          }

          return Response.json({
            ...result,
            id: keyLocator.value,
            update_receipt: buildApiKeyScopeUpdateReceipt({
              ...result,
              id: keyLocator.value,
            }),
          });
        } catch (error) {
          return apiKeyOperationFailedResponse(error, "update");
        }
      },
      DELETE: async ({ request }) => {
        try {
          const originError = requireSameOriginMutation(request);
          if (originError) return originError;

          const {
            resolveApiKeyIdByHashForCurrentUser,
            revokeApiKeyForCurrentUser,
          } = await import("#/lib/api-keys.server");
          const parsed = await readJsonObjectBody<ApiKeyRequestBody>(request);

          if (!parsed.ok) {
            return parsed.response;
          }

          const keyLocator = readKeyId(parsed.body.id);
          if (!keyLocator.ok) return keyLocator.response;
          const workspaceId = await readDashboardWorkspaceScope(
            parsed.body.workspaceId ?? parsed.body.workspace_id,
          );
          if (!workspaceId.ok) return workspaceId.response;
          const keyId = await resolveApiKeyIdByHashForCurrentUser(
            keyLocator.value,
            workspaceId.value,
          );
          if (!keyId) return apiKeyNotFoundResponse();

          let result: Awaited<ReturnType<typeof revokeApiKeyForCurrentUser>>;
          try {
            result = await revokeApiKeyForCurrentUser(
              keyId,
              workspaceId.value,
            );
          } catch (error) {
            if (isApiKeyWorkspaceNotFoundError(error)) {
              return apiKeyNotFoundResponse();
            }
            throw error;
          }
          if ("error" in result) return apiKeyNotFoundResponse();

          return Response.json({ ...result, id: keyLocator.value });
        } catch (error) {
          return apiKeyOperationFailedResponse(error, "delete");
        }
      },
    },
  },
});

function readKeyId(value: unknown) {
  return readRequiredString(value, {
    code: API_ERROR_CODES.missingKeyId,
    message: "Missing key id",
  });
}

function apiKeyNotFoundResponse() {
  return apiErrorResponse(
    API_ERROR_CODES.apiKeyNotFound,
    "API key not found.",
    404,
  );
}

export async function apiKeyOperationFailedResponse(
  error: unknown,
  operation: "create" | "delete" | "read" | "update",
) {
  if (isApiKeyWorkspaceNotFoundError(error)) {
    return Response.json(
      { code: "workspace_not_found", error: "Workspace not found." },
      { status: 404 },
    );
  }

  if (error instanceof Response) {
    if (isJsonResponse(error)) {
      return error;
    }

    if (error.status === 401) {
      return unauthorizedResponse();
    }

    const message = await readResponseText(
      error,
      `Could not ${operation} API key.`,
    );
    const status = error.status || 500;

    if (status === 400 || status === 403) {
      return apiErrorResponse(API_ERROR_CODES.invalidRequest, message, status);
    }

    return apiKeyOperationFailedJsonResponse(message, status, operation);
  }

  console.error(`[api-keys] Failed to ${operation} dashboard API key.`, error);
  return apiKeyOperationFailedJsonResponse(
    `Could not ${operation} API key. Check database connectivity and retry.`,
    500,
    operation,
  );
}

export function buildCreateApiKeyInput(
  body: ApiKeyRequestBody,
  workspaceId: string,
) {
  const name =
    typeof body.name === "string" && body.name.trim()
      ? body.name.trim().slice(0, 80)
      : "Default key";

  return {
    allowedModels: body.allowedModels,
    budgetResetInterval: body.budgetResetInterval,
    canManageKeys: body.canManageKeys,
    isProvisioningKey: body.isProvisioningKey === true || body.is_provisioning_key === true,
    expiresAt: body.expiresAt,
    includeByokUsageInLimits: body.includeByokUsageInLimits,
    monthlyBudgetUsd: body.monthlyBudgetUsd,
    name,
    requestsPerMinute: body.requestsPerMinute,
    tokensPerMinute: body.tokensPerMinute,
    workspaceId,
  };
}

function apiKeyOperationFailedJsonResponse(
  error: string,
  status: number,
  operation: "create" | "delete" | "read" | "update",
) {
  return Response.json(
    {
      code: API_ERROR_CODES.apiKeyOperationFailed,
      error,
      support_diagnostic: buildApiKeyOperationFailureDiagnostic(
        operation,
        error,
        status,
      ),
    },
    { status },
  );
}

function buildApiKeyOperationFailureDiagnostic(
  operation: "create" | "delete" | "read" | "update",
  error: string,
  status: number,
) {
  return {
    endpoint: "/api/keys",
    error,
    method: getApiKeyOperationHttpMethod(operation),
    next_actions: [
      "Confirm the Dashboard session is still authenticated.",
      "Open GET /api/keys to verify default workspace and create-key readiness.",
      "Check database connectivity, migrations, and workspace ownership before retrying.",
      "Attach this support_diagnostic payload to the api_keys support queue if retry still fails.",
    ],
    object: "api_key_operation_failure_diagnostic",
    operation,
    readiness_endpoint: "/api/keys",
    retry_request: {
      body_required: operation !== "read",
      endpoint: "/api/keys",
      method: getApiKeyOperationHttpMethod(operation),
      next_operator_step:
        operation === "create"
          ? "Retry POST /api/keys after GET /api/keys confirms the session and default workspace are ready."
          : `Retry ${getApiKeyOperationHttpMethod(operation)} /api/keys after confirming the Dashboard session.`,
    },
    retryable:
      status >= 500 || status === 408 || status === 409 || status === 429,
    status,
    support_owner: "api_keys",
    support_ticket_request: {
      body_template: {
        action: "record_api_key_create_failure",
        diagnostic_source: "dashboard.api_key_create_failure_diagnostic",
        evidence_hrefs: ["/dashboard#api-keys", "/api/keys"],
      },
      endpoint: "/api/billing/support-tickets",
      method: "POST",
      next_operator_step:
        "Submit the Dashboard failure diagnostic to the api_keys support queue when retry still fails.",
    },
    support_ticket_endpoint: "/api/billing/support-tickets",
  };
}

function getApiKeyOperationHttpMethod(
  operation: "create" | "delete" | "read" | "update",
) {
  if (operation === "read") return "GET";
  if (operation === "delete") return "DELETE";
  if (operation === "update") return "PATCH";
  return "POST";
}

export function buildApiKeyCreateReceipt(created: {
  allowedModels?: string | null;
  id: string;
  keyLast4: string;
  keyPrefix: string;
  name: string;
  workspaceId: string | null;
}) {
  const authenticatedSmoke = buildApiKeyCreateAuthenticatedSmokePlan();
  const firstChatRequest = buildApiKeyFirstChatRequest(created.allowedModels);
  const keyScope = buildApiKeyCreateScopeReceipt(created.allowedModels);

  return {
    api_key_id: created.id,
    authenticated_smoke: authenticatedSmoke,
    first_chat_request: firstChatRequest,
    key_last4: created.keyLast4,
    key_prefix: created.keyPrefix,
    key_scope: keyScope,
    next_actions: [
      "Copy the one-time secret now; it will not be shown again.",
      "Call GET /v1/models with the new key to verify authentication.",
      "Send POST /v1/chat/completions with first_chat_request to verify the first model response.",
      "Open Playground with the key stored locally for the browser test flow.",
      "Review budget, RPM, BYOK usage, and workspace controls before production use.",
    ],
    object: "dashboard_api_key_create_receipt",
    post_create_checklist: {
      object: "dashboard_api_key_post_create_checklist",
      required_before_leaving_page: ["copy_secret", "test_models"],
      steps: [
        {
          endpoint: null,
          key: "copy_secret",
          label: "Copy the one-time secret",
          status: "required_now",
        },
        {
          endpoint: "/v1/models",
          key: "test_models",
          label: "Test model authentication",
          status: "required_now",
        },
        {
          endpoint: firstChatRequest.endpoint,
          key: "run_first_chat",
          label: "Run the first chat request",
          status: "recommended_next",
        },
        {
          endpoint: firstChatRequest.playground_href,
          key: "open_playground",
          label: "Open Playground with this key",
          status: "recommended_next",
        },
        {
          endpoint: "/dashboard#activity",
          key: "verify_usage",
          label: "Verify usage and debit evidence",
          status: "after_success",
        },
      ],
      ui_selector: "[data-dashboard-api-key-post-create-checklist]",
    },
    browser_probe: {
      authorization_header: "Bearer <one-time plaintext key>",
      endpoint: "/v1/models",
      expected_object: "list",
      method: "GET",
      result_object: "dashboard_api_key_models_probe_receipt",
    },
    playground_href: "/playground",
    sdk: {
      base_url: "/v1",
      chat_completions_endpoint: "/v1/chat/completions",
      models_endpoint: "/v1/models",
      openai_client_base_url: "https://your-domain.example/v1",
    },
    support_handoff: {
      dashboard_href: "/dashboard#api-keys",
      models_probe_failure_request: {
        body_template: {
          action: "record_api_key_models_probe_failure",
          evidence_hrefs: ["/dashboard#api-keys", "/v1/models"],
          operator_note:
            "Dashboard API key /v1/models probe result submitted without plaintext secret.",
        },
        endpoint: "/api/billing/support-tickets",
        method: "POST",
        next_operator_step:
          "Submit the dashboard_api_key_models_probe_receipt when /v1/models does not return an OpenAI-compatible model list.",
        probe_receipt_required_object: "dashboard_api_key_models_probe_receipt",
      },
      support_ticket_endpoint: "/api/billing/support-tickets",
    },
    test_request: {
      endpoint: "/v1/models",
      method: "GET",
      next_operator_step:
        "Run the models probe with the one-time secret before leaving the Dashboard.",
    },
    workspace_id: created.workspaceId,
  };
}

function buildApiKeyFirstChatRequest(allowedModels?: string | null) {
  const model = readFirstAllowedModel(allowedModels) ?? "openai/gpt-4.1-mini";
  const requestBody = {
    model,
    messages: [
      {
        role: "user",
        content: "Reply with a one-sentence setup confirmation.",
      },
    ],
    max_tokens: 64,
    temperature: 0.2,
  };

  return {
    curl_command: [
      "curl https://your-domain.example/v1/chat/completions",
      '-H "Authorization: Bearer <one-time plaintext key>"',
      '-H "Content-Type: application/json"',
      `-d '${JSON.stringify(requestBody)}'`,
    ].join(" \\\n  "),
    endpoint: "/v1/chat/completions",
    expected_object: "chat.completion",
    method: "POST",
    model,
    next_actions: [
      "Run this request after /v1/models returns object=list.",
      "Open Dashboard activity to confirm the request is visible in usage.",
      "Set a monthly budget or RPM limit before sending production traffic.",
    ],
    object: "dashboard_api_key_first_chat_request",
    playground_href: `/playground?model=${encodeURIComponent(model)}`,
    python_openai_snippet: [
      "from openai import OpenAI",
      "",
      "client = OpenAI(",
      '    api_key="<one-time plaintext key>",',
      '    base_url="https://your-domain.example/v1",',
      ")",
      "",
      "completion = client.chat.completions.create(",
      `    model=${JSON.stringify(model)},`,
      '    messages=[{"role": "user", "content": "Reply with a one-sentence setup confirmation."}],',
      "    max_tokens=64,",
      "    temperature=0.2,",
      ")",
      "print(completion.choices[0].message.content)",
    ].join("\n"),
    request_body: requestBody,
  };
}

function readFirstAllowedModel(allowedModels?: string | null) {
  if (!allowedModels) return null;

  return (
    allowedModels
      .split(",")
      .map((model) => model.trim())
      .find(Boolean) ?? null
  );
}

export function buildApiKeysReadinessResponse(input: {
  activeKeyCount: number;
  defaultWorkspace: { id: string; name: string; slug: string };
  keys: Array<{
    budgetExhausted: boolean;
    budgetRemainingMicroUsd?: number | null;
    budgetUsedMicroUsd?: number | null;
    budgetKnownUsedMicroUsd?: number;
    unknownCostRequests?: number;
    monthlyBudgetMicroUsd?: number | null;
    requestsPerMinute?: number | null;
    tokensPerMinute?: number | null;
    canManageKeys: boolean;
    disabledAt: string | null;
    expiresAt: string | null;
    hash: string;
    id: string;
    includeByokUsageInLimits?: boolean;
    keyLast4: string;
    keyPrefix: string;
    name: string;
    workspaceId: string | null;
  }>;
  productionProbeEvidence?: ApiKeyProductionProbeEvidence;
  workspaceCount: number;
}) {
  const keyLimitSummary = buildApiKeyLimitSummary(input.keys);
  const keyLimitSupport = buildApiKeyLimitSupport(input.keys);

  return {
    controls: {
      can_create_key: true,
      create_endpoint: "/api/keys",
      support_diagnostic_endpoint: "/api/billing/support-tickets",
      workspace_required: false,
    },
    create_contract: {
      created_key_plaintext_policy:
        "The root plaintextKey is shown once for Dashboard copy; created_key never includes plaintextKey or plaintext_key.",
      expected_success_object: "dashboard_api_key_create_success",
      required_success_fields: [
        "object",
        "id",
        "name",
        "plaintextKey",
        "created_key",
        "create_receipt",
        "readiness",
      ],
      safe_created_key_fields: [
        "id",
        "name",
        "key_prefix",
        "key_last4",
        "workspace_id",
        "monthly_budget_micro_usd",
        "requests_per_minute",
        "allowed_models",
        "budget_reset_interval",
        "include_byok_usage_in_limits",
        "can_manage_keys",
        "created_at",
        "disabled_at",
        "expires_at",
        "hash",
      ],
      authenticated_smoke: buildApiKeyCreateAuthenticatedSmokePlan(),
      support_ticket_endpoint: "/api/billing/support-tickets",
      verification_endpoint: "/v1/models",
    },
    default_workspace: {
      id: input.defaultWorkspace.id,
      name: input.defaultWorkspace.name,
      slug: input.defaultWorkspace.slug,
    },
    key_counts: {
      active: input.activeKeyCount,
      total: input.keys.length,
    },
    key_limit_summary: keyLimitSummary,
    key_limit_support: keyLimitSupport,
    keys: input.keys.map((key) => ({
      budget_exhausted: key.budgetExhausted,
      budget_remaining_micro_usd: key.budgetRemainingMicroUsd ?? null,
      budget_used_micro_usd:
        key.budgetUsedMicroUsd === null || (key.unknownCostRequests ?? 0) > 0
          ? null
          : key.budgetUsedMicroUsd ?? 0,
      budget_known_used_micro_usd: key.budgetKnownUsedMicroUsd ?? key.budgetUsedMicroUsd ?? 0,
      unknown_cost_requests: key.unknownCostRequests ?? 0,
      can_manage_keys: key.canManageKeys,
      disabled_at: key.disabledAt,
      expires_at: key.expiresAt,
      id: key.hash,
      include_byok_usage_in_limits: key.includeByokUsageInLimits ?? true,
      key_last4: key.keyLast4,
      key_prefix: key.keyPrefix,
      monthly_budget_micro_usd: key.monthlyBudgetMicroUsd ?? null,
      name: key.name,
      requests_per_minute: key.requestsPerMinute ?? null,
      tokens_per_minute: key.tokensPerMinute ?? null,
      workspace_id: key.workspaceId,
    })),
    object: "dashboard_api_keys_readiness",
    production_readiness_gate: buildApiKeyProductionReadinessGate({
      keyLimitSummary,
      keyLimitSupport,
      productionProbeEvidence: input.productionProbeEvidence,
    }),
    readiness: {
      code: "ready",
      create_success_contract_required: true,
      models_probe_required_after_create: true,
      next_action:
        "POST /api/keys to create a Dashboard API key, then verify the one-time plaintext key with GET /v1/models.",
    },
    workspace_counts: {
      total: input.workspaceCount,
    },
  };
}

function buildApiKeyProductionReadinessGate(input: {
  keyLimitSummary: ReturnType<typeof buildApiKeyLimitSummary>;
  keyLimitSupport: ReturnType<typeof buildApiKeyLimitSupport>;
  productionProbeEvidence?: ApiKeyProductionProbeEvidence;
}) {
  const hasLimitRisks = input.keyLimitSupport.risk_codes.length > 0;
  const productionProbeEvidence =
    input.productionProbeEvidence ?? pendingApiKeyProductionProbeEvidence();
  const hasModelsProbeEvidence = productionProbeEvidence.status === "passed";
  const hasFirstChatEvidence =
    productionProbeEvidence.first_chat_completion_satisfied === true;
  const hasFirstChatDebitEvidence =
    productionProbeEvidence.first_chat_debit_evidence.evidence_ready === true;
  const modelsProbeEvidenceRequest = buildApiKeyProductionProbeEvidenceRequest(
    productionProbeEvidence,
  );
  const closeStatus = hasLimitRisks ? "review_required" : "ready";
  const launchBlockerCodes = [
    ...input.keyLimitSupport.risk_codes,
    ...(hasModelsProbeEvidence ? [] : ["models_probe_pending"]),
    ...(hasFirstChatEvidence ? [] : ["first_chat_pending"]),
    ...(hasFirstChatDebitEvidence ? [] : ["first_chat_debit_pending"]),
  ];
  const preflightItems = [
    {
      code: "default_workspace_ready",
      evidence_href: "/api/keys",
      next_operator_step:
        "Default workspace is available; continue with Dashboard key creation.",
      object: "dashboard_api_key_production_preflight_item",
      required: true,
      status: "passed",
    },
    {
      code: "limit_controls_review",
      evidence_href: input.keyLimitSupport.support_ticket_href,
      next_operator_step: hasLimitRisks
        ? "Submit the API-key limit readiness review before approving production traffic."
        : "Budget, RPM, and BYOK limit readiness has no visible risk.",
      object: "dashboard_api_key_production_preflight_item",
      required: true,
      status: hasLimitRisks ? "blocked" : "passed",
    },
    {
      code: "create_success_contract",
      evidence_href: "/api/keys",
      next_operator_step:
        "POST /api/keys must return dashboard_api_key_create_success with safe created_key metadata.",
      object: "dashboard_api_key_production_preflight_item",
      required: true,
      status: "passed",
    },
    {
      code: "models_probe_after_create",
      evidence_href: productionProbeEvidence.evidence_href ?? "/v1/models",
      next_operator_step: productionProbeEvidence.next_operator_step,
      object: "dashboard_api_key_production_preflight_item",
      required: true,
      status: hasModelsProbeEvidence ? "passed" : "pending",
    },
    {
      code: "first_chat_after_create",
      evidence_href:
        hasFirstChatEvidence && productionProbeEvidence.evidence_href
          ? productionProbeEvidence.evidence_href
          : "/v1/chat/completions",
      next_operator_step:
        productionProbeEvidence.first_chat_evidence.next_operator_step,
      object: "dashboard_api_key_production_preflight_item",
      required: true,
      status: hasFirstChatEvidence ? "passed" : "pending",
    },
    {
      code: "first_chat_debit_after_create",
      evidence_href:
        hasFirstChatDebitEvidence &&
        productionProbeEvidence.first_chat_debit_evidence.generation_href
          ? productionProbeEvidence.first_chat_debit_evidence.generation_href
          : "/dashboard#usage",
      next_operator_step:
        productionProbeEvidence.first_chat_debit_evidence.next_operator_step,
      object: "dashboard_api_key_production_preflight_item",
      required: true,
      status: hasFirstChatDebitEvidence ? "passed" : "pending",
    },
  ];
  const preflightSummary = {
    blocked_items: preflightItems.filter((item) => item.status === "blocked")
      .length,
    object: "dashboard_api_key_production_preflight_summary",
    passed_items: preflightItems.filter((item) => item.status === "passed")
      .length,
    pending_items: preflightItems.filter((item) => item.status === "pending")
      .length,
    total_items: preflightItems.length,
  };

  return {
    automation_execution_policy: buildApiKeyAutomationExecutionPolicy(),
    audit_hrefs: [
      "/api/keys",
      input.keyLimitSupport.support_ticket_href,
      "/v1/models",
      "/v1/chat/completions",
      productionProbeEvidence.first_chat_debit_evidence.generation_href ??
        "/dashboard#usage",
      productionProbeEvidence.first_chat_debit_evidence.credits_href ??
        "/credits",
      productionProbeEvidence.first_chat_debit_evidence.billing_ledger_href ??
        "/api/billing/ledger?type=debit&limit=10&offset=0",
    ],
    closeout_status: closeStatus,
    create_key_allowed_now: true,
    evidence_required: [
      "dashboard_api_keys_readiness",
      "dashboard_api_key_create_success",
      "dashboard_api_key_create_authenticated_smoke_plan",
      "dashboard_api_key_create_authenticated_smoke_result",
      "dashboard_api_key_models_probe_receipt",
      "dashboard_api_key_first_chat_receipt",
      "dashboard_api_key_first_chat_debit_evidence",
      "dashboard_api_key_models_probe_operator_packet",
      "dashboard_api_key_production_first_chat_evidence",
      "dashboard_api_key_production_first_chat_debit_evidence",
      "dashboard_api_key_production_probe_evidence",
      "dashboard_api_key_limit_summary",
      "dashboard_api_key_limit_support",
    ],
    limit_risk_review_required: hasLimitRisks,
    launch_blocker_codes: launchBlockerCodes,
    models_probe_evidence: productionProbeEvidence,
    models_probe_evidence_request: modelsProbeEvidenceRequest,
    models_probe_operator_packet: buildApiKeyModelsProbeOperatorPacket({
      evidenceRequest: modelsProbeEvidenceRequest,
      hasModelsProbeEvidence,
    }),
    models_probe_required_after_create: true,
    next_operator_step: hasLimitRisks
      ? "Submit record_api_key_limit_readiness_review, review the operator brief, then remediate budget/RPM/BYOK risks before production launch."
      : hasModelsProbeEvidence &&
          hasFirstChatEvidence &&
          hasFirstChatDebitEvidence
        ? "Production readiness has API-key limits, /v1/models evidence, first /v1/chat/completions evidence, and first debit evidence; keep the support-action-log receipt attached for launch proof."
        : "Create a key, run the authenticated /v1/models and first /v1/chat/completions smoke, verify usage/credit debit evidence, and attach the readiness evidence if support asks for launch proof.",
    object: "dashboard_api_key_production_readiness_gate",
    preflight_items: preflightItems,
    preflight_summary: preflightSummary,
    production_launch_allowed_now:
      !hasLimitRisks &&
      hasModelsProbeEvidence &&
      hasFirstChatEvidence &&
      hasFirstChatDebitEvidence,
    readiness_review_request: {
      body_template: {
        action: "record_api_key_limit_readiness_review",
        evidence_hrefs: ["/dashboard#api-keys", "/api/keys"],
        key_limit_summary: input.keyLimitSummary,
        key_limit_support: input.keyLimitSupport,
        operator_note:
          "Dashboard /api/keys production readiness gate submitted for support review.",
      },
      endpoint: "/api/billing/support-tickets",
      method: "POST",
      required_objects: [
        "dashboard_api_key_limit_summary",
        "dashboard_api_key_limit_support",
      ],
    },
    risk_codes: input.keyLimitSupport.risk_codes,
    support_ticket_href: input.keyLimitSupport.support_ticket_href,
    verification_commands: [
      "GET /api/keys",
      "POST /api/keys",
      "GET /v1/models",
      "POST /v1/chat/completions",
      "POST /api/billing/support-tickets action=record_api_key_authenticated_smoke_result",
      "POST /api/billing/support-tickets action=record_api_key_limit_readiness_review",
    ],
  };
}

function buildApiKeyModelsProbeOperatorPacket(input: {
  evidenceRequest: ReturnType<typeof buildApiKeyProductionProbeEvidenceRequest>;
  hasModelsProbeEvidence: boolean;
}) {
  return {
    acceptance_checks: [
      "POST /api/keys returns dashboard_api_key_create_success with no plaintext key in persisted metadata.",
      "GET /v1/models with Authorization: Bearer <one-time plaintext key> returns object=list.",
      "dashboard_api_key_models_probe_receipt has ok=true, status=200, and model_count > 0.",
      "POST /v1/chat/completions with the same one-time key returns object=chat.completion, usage evidence, and debit evidence.",
      "POST /api/billing/support-tickets records record_api_key_authenticated_smoke_result without plaintext key material.",
      "GET /api/keys clears models_probe_pending, first_chat_pending, and first_chat_debit_pending, then returns production_launch_allowed_now=true when limit controls are clean.",
    ],
    blocker_code: input.hasModelsProbeEvidence ? null : "models_probe_pending",
    evidence_hrefs: input.evidenceRequest.body_template.evidence_hrefs,
    next_operator_step: input.evidenceRequest.next_operator_step,
    object: "dashboard_api_key_models_probe_operator_packet",
    status: input.evidenceRequest.status,
    support_submit_request: {
      body_template: input.evidenceRequest.body_template,
      endpoint: input.evidenceRequest.endpoint,
      method: input.evidenceRequest.method,
      required_objects: input.evidenceRequest.required_objects,
    },
    test_request: {
      authorization_header: "Bearer <one-time plaintext key>",
      endpoint: "/v1/models",
      expected_object: "list",
      method: "GET",
      result_object: "dashboard_api_key_models_probe_receipt",
    },
  };
}

function buildApiKeyProductionProbeEvidenceRequest(
  evidence: ApiKeyProductionProbeEvidence,
) {
  const evidenceHrefs = [
    "/dashboard#api-keys",
    "/api/keys",
    "/v1/models",
    "/v1/chat/completions",
    evidence.first_chat_debit_evidence.generation_href ?? "/dashboard#usage",
    evidence.first_chat_debit_evidence.credits_href ?? "/credits",
    evidence.first_chat_debit_evidence.billing_ledger_href ??
      "/api/billing/ledger?type=debit&limit=10&offset=0",
    "/api/billing/support-tickets?format=support-action-log&support_action=api_key_authenticated_smoke&apply_status=recorded",
  ];

  return {
    body_template: {
      action: "record_api_key_authenticated_smoke_result",
      evidence_hrefs: evidenceHrefs,
      operator_note:
        "Dashboard API key authenticated /v1/models production evidence submitted without plaintext secret.",
    },
    endpoint: "/api/billing/support-tickets",
    method: "POST",
    next_operator_step:
      evidence.status === "passed"
        ? "Production /v1/models, first /v1/chat/completions, and first debit evidence is already recorded; keep the support-action-log receipt attached to launch evidence."
        : "Create a Dashboard API key, run GET /v1/models and POST /v1/chat/completions with the one-time plaintext key, verify usage/credit debit evidence, then POST body_template plus dashboard_api_key_create_authenticated_smoke_result.",
    requires_successful_models_probe: true,
    required_objects: [
      "dashboard_api_key_create_authenticated_smoke_result",
      "dashboard_api_key_models_probe_receipt",
      "dashboard_api_key_first_chat_receipt",
      "dashboard_api_key_first_chat_debit_evidence",
    ],
    status: evidence.status === "passed" ? "satisfied" : "pending",
  };
}

function pendingApiKeyProductionProbeEvidence(): ApiKeyProductionProbeEvidence {
  return {
    object: "dashboard_api_key_production_probe_evidence",
    action_log_id: null,
    api_key_id: null,
    checked_at: null,
    evidence_href: null,
    first_chat_completion_satisfied: false,
    first_chat_evidence: {
      object: "dashboard_api_key_production_first_chat_evidence",
      endpoint: null,
      evidence_ready: false,
      expected_object: null,
      next_operator_step:
        "Create a Dashboard API key and run the Test first chat action before production launch.",
      status: "missing",
      usage_evidence_present: false,
    },
    first_chat_debit_evidence: {
      object: "dashboard_api_key_production_first_chat_debit_evidence",
      billing_ledger_href: null,
      credits_balance_after_micro_usd: null,
      credits_href: null,
      evidence_ready: false,
      generation_href: null,
      generation_id: null,
      next_operator_step:
        "Create a Dashboard API key and run the Test first chat action until usage cost and post-debit credit balance are recorded.",
      usage_cost_micro_usd: null,
      usage_cost_present: false,
      wallet_balance_header_present: false,
    },
    key_last4: null,
    model_count: null,
    next_operator_step:
      "Create a Dashboard API key, run GET /v1/models with the one-time plaintext key, then record a sanitized support-action-log receipt.",
    source: "none",
    status: "pending",
  };
}

function buildApiKeyLimitSummary(
  keys: Parameters<typeof buildApiKeysReadinessResponse>[0]["keys"],
) {
  const activeKeys = keys.filter(
    (key) => !key.disabledAt && !isExpiredIsoDate(key.expiresAt),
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
  const totalMonthlyBudgetMicroUsd = budgetedKeys.reduce(
    (total, key) => total + (key.monthlyBudgetMicroUsd ?? 0),
    0,
  );
  const unknownCostRequests = activeKeys.reduce(
    (total, key) => total + (key.unknownCostRequests ?? 0),
    0,
  );
  const hasUnknownCosts = unknownCostRequests > 0 || activeKeys.some(key => key.budgetUsedMicroUsd === null);
  const totalBudgetUsedMicroUsd = activeKeys.reduce(
    (total, key) => total + (key.budgetKnownUsedMicroUsd ?? key.budgetUsedMicroUsd ?? 0),
    0,
  );
  const totalBudgetRemainingMicroUsd = budgetedKeys.reduce(
    (total, key) => total + (key.budgetRemainingMicroUsd ?? 0),
    0,
  );

  return {
    active_keys: activeKeys.length,
    budgeted_keys: budgetedKeys.length,
    byok_excluded_from_limits: byokExcludedKeys.length,
    exhausted_budget_keys: exhaustedBudgetKeys.length,
    object: "dashboard_api_key_limit_summary",
    rate_limited_keys: rateLimitedKeys.length,
    total_budget_remaining_micro_usd: hasUnknownCosts ? null : totalBudgetRemainingMicroUsd,
    total_budget_used_micro_usd: hasUnknownCosts ? null : totalBudgetUsedMicroUsd,
    total_budget_known_used_micro_usd: totalBudgetUsedMicroUsd,
    unknown_cost_requests: unknownCostRequests,
    total_monthly_budget_micro_usd: totalMonthlyBudgetMicroUsd,
    unlimited_active_keys: unlimitedActiveKeys.length,
  };
}

function buildApiKeyLimitSupport(
  keys: Parameters<typeof buildApiKeysReadinessResponse>[0]["keys"],
) {
  const summary = buildApiKeyLimitSummary(keys);
  const riskCodes = [
    summary.total_budget_used_micro_usd === null ? "unknown_cost" : null,
    summary.unlimited_active_keys > 0 ? "unlimited_active_keys" : null,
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
    object: "dashboard_api_key_limit_support",
    risk_codes: riskCodes,
    support_ticket_href: supportHref,
  };
}

export function buildApiKeyCreateSuccessResponse<
  Created extends {
    [key: string]: unknown;
    allowedModels: string | null;
    budgetResetInterval: string | null;
    canManageKeys: boolean;
    createdAt: string;
    disabledAt: string | null;
    expiresAt: string | null;
    hash: string;
    id: string;
    includeByokUsageInLimits: boolean;
    keyLast4: string;
    keyPrefix: string;
    monthlyBudgetMicroUsd: number | null;
    name: string;
    plaintextKey: string;
    requestsPerMinute: number | null;
    tokensPerMinute: number | null;
    workspaceId: string | null;
  },
>(created: Created) {
  const publicId = created.hash;
  const { id: _internalId, ...publicCreated } = created;
  const createReceipt = buildApiKeyCreateReceipt({
    ...created,
    id: publicId,
  });
  const authenticatedSmoke = buildApiKeyCreateAuthenticatedSmokePlan();

  return {
    ...publicCreated,
    id: publicId,
    authenticated_smoke: authenticatedSmoke,
    create_receipt: createReceipt,
    created_key: {
      allowed_models: created.allowedModels,
      budget_reset_interval: created.budgetResetInterval,
      can_manage_keys: created.canManageKeys,
      created_at: created.createdAt,
      disabled_at: created.disabledAt,
      expires_at: created.expiresAt,
      hash: created.hash,
      id: publicId,
      include_byok_usage_in_limits: created.includeByokUsageInLimits,
      key_last4: created.keyLast4,
      key_prefix: created.keyPrefix,
      monthly_budget_micro_usd: created.monthlyBudgetMicroUsd,
      name: created.name,
      requests_per_minute: created.requestsPerMinute,
      tokens_per_minute: created.tokensPerMinute,
      workspace_id: created.workspaceId,
    },
    object: "dashboard_api_key_create_success",
    readiness: {
      code: "created",
      models_probe_required: true,
      next_action:
        "Copy the one-time plaintext key, then run the /v1/models browser probe before using the key in production.",
      playground_href: createReceipt.playground_href,
      smoke_plan_object: authenticatedSmoke.object,
      support_ticket_endpoint:
        createReceipt.support_handoff.support_ticket_endpoint,
      verification_endpoint: createReceipt.test_request.endpoint,
    },
  };
}

function buildApiKeyCreateScopeReceipt(allowedModels?: string | null) {
  const allowedModelIds = parseAllowedModelIds(allowedModels);
  const mode = allowedModelIds.length > 0 ? "scoped_models" : "all_models";

  return {
    allowed_model_count: allowedModelIds.length,
    allowed_models: allowedModelIds,
    empty_allowed_models_behavior: "all_models_allowed",
    mode,
    object: "dashboard_api_key_create_scope_receipt",
    recovery_hint:
      mode === "scoped_models"
        ? "If the first chat fails with a model access error, verify that the request model matches one of allowed_models."
        : "For safer first tests, update the key to a recommended model allowlist before production use.",
    ui_selector: "[data-dashboard-api-key-create-scope-receipt]",
  };
}

export function buildApiKeyScopeUpdateReceipt(updated: {
  allowedModels?: string | null;
  id: string;
  keyLast4?: string | null;
  keyPrefix?: string | null;
  name?: string | null;
  workspaceId?: string | null;
}) {
  const allowedModelIds = parseAllowedModelIds(updated.allowedModels);
  const mode = allowedModelIds.length > 0 ? "scoped_models" : "all_models";
  const testModel = allowedModelIds[0] ?? "openai/gpt-4.1-mini";
  const playgroundHref = `/playground?model=${encodeURIComponent(testModel)}`;

  return {
    allowed_model_count: allowedModelIds.length,
    allowed_models: allowedModelIds,
    api_key_id: updated.id,
    dashboard_href: "/dashboard#api-keys",
    empty_allowed_models_behavior: "all_models_allowed",
    key_last4: updated.keyLast4 ?? null,
    key_prefix: updated.keyPrefix ?? null,
    mode,
    name: updated.name ?? "API key",
    next_actions: [
      "test_updated_scope",
      "open_playground",
      "verify_usage_after_first_success",
    ],
    object: "dashboard_api_key_scope_update_receipt",
    playground_href: playgroundHref,
    recovery_hrefs: {
      create_scoped_key: "/dashboard#api-key-create",
      edit_key_scope: "/dashboard#api-keys",
      open_playground: playgroundHref,
    },
    test_request: {
      endpoint: "/v1/chat/completions",
      expected_object: "chat.completion",
      method: "POST",
      model: testModel,
      request_body_summary: {
        max_tokens: 64,
        message_count: 1,
        model: testModel,
      },
    },
    ui_selector: "[data-dashboard-api-key-scope-update-receipt]",
    workspace_id: updated.workspaceId ?? null,
  };
}

function parseAllowedModelIds(allowedModels?: string | null) {
  if (!allowedModels) return [];

  return allowedModels
    .split(",")
    .map((modelId) => modelId.trim())
    .filter(Boolean);
}

export function buildApiKeyCreateAuthenticatedSmokePlan() {
  return {
    object: "dashboard_api_key_create_authenticated_smoke_plan",
    purpose:
      "Verify the logged-in Dashboard create-key flow from readiness through /v1/models probe and sanitized support handoff.",
    requires: {
      authenticated_session_cookie: true,
      database: "PostgreSQL reachable with migrations applied.",
      one_time_plaintext_key:
        "Use the root plaintextKey returned by POST /api/keys only for the /v1/models probe; never persist it in support payloads.",
    },
    steps: [
      {
        rank: 1,
        name: "readiness",
        method: "GET",
        endpoint: "/api/keys",
        authentication: "Better Auth session cookie",
        expected_object: "dashboard_api_keys_readiness",
        required_fields: ["create_contract", "default_workspace", "readiness"],
      },
      {
        rank: 2,
        name: "create_key",
        method: "POST",
        endpoint: "/api/keys",
        authentication: "Better Auth session cookie",
        expected_object: "dashboard_api_key_create_success",
        required_fields: [
          "plaintextKey",
          "created_key",
          "create_receipt",
          "authenticated_smoke",
        ],
        forbidden_created_key_fields: [
          "plaintextKey",
          "plaintext_key",
          "api_key",
        ],
      },
      {
        rank: 3,
        name: "models_probe",
        method: "GET",
        endpoint: "/v1/models",
        authentication: "Bearer <one-time plaintext key>",
        expected_object: "list",
        receipt_object: "dashboard_api_key_models_probe_receipt",
      },
      {
        rank: 4,
        name: "first_chat_completion",
        method: "POST",
        endpoint: "/v1/chat/completions",
        authentication: "Bearer <one-time plaintext key>",
        expected_object: "chat.completion",
        receipt_object: "dashboard_api_key_first_chat_receipt",
      },
      {
        rank: 5,
        name: "support_probe_failure_handoff",
        method: "POST",
        endpoint: "/api/billing/support-tickets",
        authentication: "Better Auth session cookie",
        action: "record_api_key_models_probe_failure",
        expected_object: "billing_support_api_key_models_probe_failure_receipt",
        required_fields: [
          "plaintext_key_policy",
          "probe_receipt",
          "probe_receipt_sanitization",
          "support_closeout_recommendation",
        ],
        forbidden_probe_receipt_fields: [
          "plaintextKey",
          "plaintext_key",
          "api_key",
        ],
      },
    ],
    success_criteria: [
      "GET /api/keys advertises the same dashboard_api_key_create_authenticated_smoke_plan.",
      "POST /api/keys returns dashboard_api_key_create_success with root plaintextKey and safe created_key metadata.",
      "GET /v1/models with the one-time key returns an OpenAI-compatible list object, or a dashboard_api_key_models_probe_receipt is submitted to Support.",
      "POST /v1/chat/completions with first_chat_request returns object=chat.completion and dashboard_api_key_first_chat_receipt captures usage presence.",
      "Support probe-failure receipt returns probe_receipt_sanitization with redacted_fields and retained_fields, and no plaintext key material.",
    ],
    next_operator_step:
      "Run this plan against localhost or SMOKE_BASE_URL after Postgres and Better Auth session cookies are available.",
  };
}

function isExpiredIsoDate(value: string | null) {
  return typeof value === "string" && new Date(value).getTime() <= Date.now();
}

export function filterApiKeyProductionProbeEvidenceForVisibleKeys(
  evidence: ApiKeyProductionProbeEvidence,
  visibleKeys: Array<{ hash: string; id: string }>,
) {
  if (!evidence.api_key_id) return undefined;

  return visibleKeys.some(
    (key) =>
      key.id === evidence.api_key_id || key.hash === evidence.api_key_id,
  )
    ? evidence
    : undefined;
}

function isJsonResponse(response: Response) {
  return (
    response.headers.get("content-type")?.includes("application/json") ?? false
  );
}

async function readResponseText(response: Response, fallback: string) {
  try {
    const text = await response.clone().text();
    return text.trim() || fallback;
  } catch {
    return fallback;
  }
}

export async function readDashboardWorkspaceScope(
  input: unknown,
  authenticatedUserId?: string,
) {
  const [
    { readCurrentSession },
    {
      ensureDefaultWorkspaceForUser,
      resolveWorkspaceCapabilityRoleForUser,
    },
  ] = await Promise.all([
    import("#/lib/session.server"),
    import("#/lib/workspaces.server"),
  ]);
  const userId = authenticatedUserId ?? (await readCurrentSession())?.user.id;
  if (!userId) {
    return { ok: false as const, response: unauthorizedResponse() };
  }

  if (input === undefined || input === null) {
    if (authenticatedUserId) {
      const workspace = await ensureDefaultWorkspaceForUser(userId);
      return { ok: true as const, value: workspace.id };
    }
    return {
      ok: false as const,
      response: apiErrorResponse(
        API_ERROR_CODES.invalidRequest,
        "workspace_id is required.",
        400,
      ),
    };
  }

  if (typeof input !== "string" || !input.trim() || input.trim().length > 120) {
    return {
      ok: false as const,
      response: apiErrorResponse(
        API_ERROR_CODES.invalidRequest,
        "workspace_id must be a non-empty string.",
        400,
      ),
    };
  }

  const access = await resolveWorkspaceCapabilityRoleForUser(
    userId,
    input.trim(),
  );
  if (!access) {
    return {
      ok: false as const,
      response: apiErrorResponse(
        API_ERROR_CODES.invalidRequest,
        "Workspace not found.",
        404,
      ),
    };
  }
  return { ok: true as const, value: access.workspaceId };
}

async function readCreateWorkspaceId(input: unknown) {
  if (input !== undefined && input !== null) {
    if (
      typeof input !== "string" ||
      !input.trim() ||
      input.trim().length > 120
    ) {
      return {
        ok: false as const,
        response: apiErrorResponse(
          API_ERROR_CODES.invalidRequest,
          "workspace_id must be a non-empty string.",
          400,
        ),
      };
    }

    const [
      { readCurrentSession },
      { resolveWorkspaceCapabilityRoleForUser },
    ] = await Promise.all([
      import("#/lib/session.server"),
      import("#/lib/workspaces.server"),
    ]);
    const session = await readCurrentSession();

    if (!session) {
      return { ok: false as const, response: unauthorizedResponse() };
    }

    const workspace = await resolveWorkspaceCapabilityRoleForUser(
      session.user.id,
      input.trim(),
    );

    if (!workspace) {
      return {
        ok: false as const,
        response: apiErrorResponse(
          API_ERROR_CODES.invalidRequest,
          "Workspace not found.",
          404,
        ),
      };
    }

    return { ok: true as const, value: workspace.workspaceId };
  }

  const [{ readCurrentSession }, { ensureDefaultWorkspaceForUser }] =
    await Promise.all([
      import("#/lib/session.server"),
      import("#/lib/workspaces.server"),
    ]);
  const session = await readCurrentSession();

  if (!session) {
    return { ok: false as const, response: unauthorizedResponse() };
  }

  const workspace = await ensureDefaultWorkspaceForUser(session.user.id);
  return { ok: true as const, value: workspace.id };
}
