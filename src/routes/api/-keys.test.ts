import { readFileSync } from "node:fs";

import { beforeEach, describe, expect, it, vi } from "vitest";

type ApiKeyRouteHandler = (input: { request: Request }) => Promise<Response>;

const routeBoundary = vi.hoisted(() => ({
  handlers: undefined as
    | undefined
    | {
        DELETE: ApiKeyRouteHandler;
        GET: ApiKeyRouteHandler;
        PATCH: ApiKeyRouteHandler;
        POST: ApiKeyRouteHandler;
      },
  createApiKeyForCurrentUser: vi.fn(),
  ensureDefaultWorkspaceForUser: vi.fn(),
  listApiKeysForUser: vi.fn(),
  logApiKeyAuditEventForCurrentUser: vi.fn(),
  readLatestApiKeyProductionProbeEvidenceForUser: vi.fn(),
  resolveApiKeyIdByHashForCurrentUser: vi.fn(),
  resolveWorkspaceCapabilityRoleForUser: vi.fn(),
  resolveWorkspaceRoleForUser: vi.fn(),
  revokeApiKeyForCurrentUser: vi.fn(),
  setApiKeyDisabledForCurrentUser: vi.fn(),
  updateApiKeyAllowedModelsForCurrentUser: vi.fn(),
}));

vi.mock("@tanstack/react-router", () => ({
  createFileRoute:
    () =>
    (options: {
      server: {
        handlers: {
          DELETE: ApiKeyRouteHandler;
          GET: ApiKeyRouteHandler;
          PATCH: ApiKeyRouteHandler;
          POST: ApiKeyRouteHandler;
        };
      };
    }) => {
      routeBoundary.handlers = options.server.handlers;
      return options;
    },
}));

vi.mock("#/lib/api-keys.server", () => ({
  createApiKeyForCurrentUser: routeBoundary.createApiKeyForCurrentUser,
  listApiKeysForUser: routeBoundary.listApiKeysForUser,
  logApiKeyAuditEventForCurrentUser:
    routeBoundary.logApiKeyAuditEventForCurrentUser,
  resolveApiKeyIdByHashForCurrentUser:
    routeBoundary.resolveApiKeyIdByHashForCurrentUser,
  revokeApiKeyForCurrentUser: routeBoundary.revokeApiKeyForCurrentUser,
  setApiKeyDisabledForCurrentUser:
    routeBoundary.setApiKeyDisabledForCurrentUser,
  updateApiKeyAllowedModelsForCurrentUser:
    routeBoundary.updateApiKeyAllowedModelsForCurrentUser,
}));

vi.mock("#/lib/support-action-log.server", async (importOriginal) => ({
  ...(await importOriginal<typeof import("#/lib/support-action-log.server")>()),
  readLatestApiKeyProductionProbeEvidenceForUser:
    routeBoundary.readLatestApiKeyProductionProbeEvidenceForUser,
}));

vi.mock("#/lib/session.server", () => ({
  readCurrentSession: vi.fn(async () => ({ user: { id: "user_123" } })),
}));

vi.mock("#/lib/workspaces.server", () => ({
  ensureDefaultWorkspaceForUser:
    routeBoundary.ensureDefaultWorkspaceForUser,
  listOpenRouterWorkspacesForUser: vi.fn(async () => ({
    items: [],
    total_count: 1,
  })),
  resolveWorkspaceCapabilityRoleForUser:
    routeBoundary.resolveWorkspaceCapabilityRoleForUser,
  resolveWorkspaceRoleForUser: routeBoundary.resolveWorkspaceRoleForUser,
}));

import { ApiKeyWorkspaceNotFoundError } from "#/lib/api-key-errors";
import { buildLatestApiKeyProductionProbeEvidence } from "#/lib/support-action-log.server";
import { buildApiKeyAuthenticatedSmokeResultSupportReceipt } from "#/routes/api/billing/support-tickets";
import {
  apiKeyOperationFailedResponse,
  buildCreateApiKeyInput,
  buildApiKeyCreateReceipt,
  buildApiKeyCreateAuthenticatedSmokePlan,
  buildApiKeyCreateSuccessResponse,
  buildApiKeyScopeUpdateReceipt,
  buildApiKeysReadinessResponse,
  filterApiKeyProductionProbeEvidenceForVisibleKeys,
  readDashboardWorkspaceScope,
} from "#/routes/api/keys";

describe("API key audit ownership", () => {
  const routeSource = readFileSync(new URL("./keys.ts", import.meta.url), "utf8");
  const createBranch = routeSource.slice(
    routeSource.indexOf("POST: async"),
    routeSource.indexOf("PATCH: async"),
  );
  const disabledBranch = routeSource.slice(
    routeSource.indexOf('if (typeof body.disabled === "boolean")'),
    routeSource.indexOf("const allowedModels ="),
  );
  const controlsUpdateBranch = routeSource.slice(
    routeSource.indexOf("const allowedModels ="),
    routeSource.indexOf("DELETE: async"),
  );

  it("leaves disable and enable auditing to the atomic server mutation", () => {
    expect(disabledBranch).toContain("setApiKeyDisabledForCurrentUser(");
    expect(disabledBranch).not.toContain(
      "logApiKeyAuditEventForCurrentUser(",
    );
  });

  it("leaves controls update auditing to the atomic server mutation", () => {
    expect(controlsUpdateBranch).toContain(
      "updateApiKeyAllowedModelsForCurrentUser(",
    );
    expect(controlsUpdateBranch).not.toContain(
      "logApiKeyAuditEventForCurrentUser({",
    );
  });

  it("leaves create auditing to the atomic server mutation", () => {
    expect(createBranch).toContain("createApiKeyForCurrentUser(");
    expect(createBranch).not.toContain("logApiKeyAuditEventForCurrentUser(");
  });

  it("does not write API key audit events directly from the route", () => {
    expect(routeSource).not.toContain("logApiKeyAuditEventForCurrentUser");
  });
});

describe("buildCreateApiKeyInput", () => {
  it.each([true, false, "invalid-but-server-owned", undefined])(
    "passes requested canManageKeys=%s through without route coercion",
    (canManageKeys) => {
      expect(
        buildCreateApiKeyInput(
          { canManageKeys, name: "  Team key  " },
          "workspace_123",
        ),
      ).toMatchObject({
        canManageKeys,
        name: "Team key",
        workspaceId: "workspace_123",
      });
    },
  );
});

describe("live Dashboard API-key Workspace capability scope", () => {
  const ownOrdinaryKey = {
    budgetExhausted: false,
    budgetKnownUsedMicroUsd: 0,
    budgetRemainingMicroUsd: null,
    budgetUsedMicroUsd: 0,
    canManageKeys: false,
    disabledAt: null,
    expiresAt: null,
    hash: "hash_own",
    id: "key_own",
    includeByokUsageInLimits: true,
    keyLast4: "own1",
    keyPrefix: "sk-agw_own",
    monthlyBudgetMicroUsd: null,
    name: "Developer key",
    requestsPerMinute: null,
    tokensPerMinute: null,
    unknownCostRequests: 0,
    workspaceId: "workspace_dev",
  };

  function routeRequest(
    method: "DELETE" | "GET" | "PATCH" | "POST",
    body?: Record<string, unknown>,
  ) {
    return new Request(
      method === "GET"
        ? "https://gateway.example/api/keys?workspace_id=workspace_dev"
        : "https://gateway.example/api/keys",
      {
        body: body === undefined ? undefined : JSON.stringify(body),
        headers:
          body === undefined
            ? undefined
            : {
                "content-type": "application/json",
                origin: "https://gateway.example",
              },
        method,
      },
    );
  }

  beforeEach(() => {
    vi.clearAllMocks();
    routeBoundary.ensureDefaultWorkspaceForUser.mockResolvedValue({
      id: "workspace_123",
      name: "Workspace",
      slug: "workspace",
    });
    routeBoundary.resolveWorkspaceRoleForUser.mockRejectedValue(
      new Error("legacy Workspace resolver must not be used by /api/keys"),
    );
    routeBoundary.resolveWorkspaceCapabilityRoleForUser.mockResolvedValue({
      role: "developer",
      workspaceId: "workspace_dev",
    });
    routeBoundary.listApiKeysForUser.mockResolvedValue([ownOrdinaryKey]);
    routeBoundary.readLatestApiKeyProductionProbeEvidenceForUser.mockResolvedValue(
      undefined,
    );
    routeBoundary.resolveApiKeyIdByHashForCurrentUser.mockResolvedValue(
      "key_own",
    );
    routeBoundary.setApiKeyDisabledForCurrentUser.mockResolvedValue({
      disabledAt: "2026-09-26T18:00:00.000Z",
      id: "key_own",
    });
    routeBoundary.createApiKeyForCurrentUser.mockResolvedValue({
      allowedModels: "",
      budgetResetInterval: "monthly",
      budgetRemainingMicroUsd: null,
      budgetUsedMicroUsd: 0,
      budgetExhausted: false,
      canManageKeys: false,
      createdAt: "2026-09-27T05:00:00.000Z",
      disabledAt: null,
      expiresAt: null,
      hash: "hash_created",
      id: "key_created",
      includeByokUsageInLimits: true,
      keyLast4: "ated",
      keyPrefix: "sk-agw_created",
      lastUsedAt: null,
      monthlyBudgetMicroUsd: null,
      name: "Default key",
      plaintextKey: "sk-agw_created_secret",
      requestsPerMinute: null,
      tokensPerMinute: null,
      workspaceId: "workspace_123",
    });
  });

  it("auto-provisions the default Workspace before creating when workspace_id is omitted", async () => {
    const response = await routeBoundary.handlers!.POST({
      request: routeRequest("POST", { name: "Default key" }),
    });

    expect(response.status).toBe(200);
    expect(routeBoundary.ensureDefaultWorkspaceForUser).toHaveBeenCalledWith(
      "user_123",
    );
    expect(routeBoundary.createApiKeyForCurrentUser).toHaveBeenCalledWith(
      expect.objectContaining({
        name: "Default key",
        workspaceId: "workspace_123",
      }),
    );
    expect(
      routeBoundary.resolveWorkspaceCapabilityRoleForUser,
    ).not.toHaveBeenCalled();
  });

  it("uses the dedicated resolver instead of the legacy resolver", async () => {
    await expect(
      readDashboardWorkspaceScope(" workspace_dev ", "user_123"),
    ).resolves.toEqual({ ok: true, value: "workspace_dev" });

    expect(
      routeBoundary.resolveWorkspaceCapabilityRoleForUser,
    ).toHaveBeenCalledWith("user_123", "workspace_dev");
    expect(routeBoundary.resolveWorkspaceRoleForUser).not.toHaveBeenCalled();
  });

  it("lets an enabled developer scope reads to downstream-filtered own ordinary keys", async () => {
    routeBoundary.readLatestApiKeyProductionProbeEvidenceForUser.mockResolvedValue(
      {
        api_key_id: "hash_shared",
        key_last4: "hide",
        secret_marker: "hidden-shared-probe-evidence",
      },
    );
    const response = await routeBoundary.handlers!.GET({
      request: routeRequest("GET"),
    });

    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body).toMatchObject({
      keys: [
        {
          can_manage_keys: false,
          id: "hash_own",
          workspace_id: "workspace_dev",
        },
      ],
    });
    expect(JSON.stringify(body)).not.toContain("hash_shared");
    expect(JSON.stringify(body)).not.toContain(
      "hidden-shared-probe-evidence",
    );
    expect(routeBoundary.listApiKeysForUser).toHaveBeenCalledWith(
      "user_123",
      "workspace_dev",
    );
    expect(routeBoundary.resolveWorkspaceRoleForUser).not.toHaveBeenCalled();
  });

  it("lets an enabled developer reach the existing own-key mutation seam", async () => {
    const response = await routeBoundary.handlers!.PATCH({
      request: routeRequest("PATCH", {
        disabled: true,
        id: "hash_own",
        workspaceId: "workspace_dev",
      }),
    });

    expect(response.status).toBe(200);
    expect(
      routeBoundary.resolveApiKeyIdByHashForCurrentUser,
    ).toHaveBeenCalledWith("hash_own", "workspace_dev");
    expect(
      routeBoundary.setApiKeyDisabledForCurrentUser,
    ).toHaveBeenCalledWith("key_own", true, "workspace_dev");
    expect(routeBoundary.resolveWorkspaceRoleForUser).not.toHaveBeenCalled();
  });

  it("returns an empty key view for billing without loading key detail or causing side effects", async () => {
    routeBoundary.resolveWorkspaceCapabilityRoleForUser.mockResolvedValue({
      role: "billing",
      workspaceId: "workspace_dev",
    });
    routeBoundary.listApiKeysForUser.mockResolvedValue([]);

    const response = await routeBoundary.handlers!.GET({
      request: routeRequest("GET"),
    });

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({ keys: [] });
    expect(
      routeBoundary.readLatestApiKeyProductionProbeEvidenceForUser,
    ).not.toHaveBeenCalled();
    expect(routeBoundary.resolveApiKeyIdByHashForCurrentUser).not.toHaveBeenCalled();
    expect(routeBoundary.logApiKeyAuditEventForCurrentUser).not.toHaveBeenCalled();
    expect(routeBoundary.revokeApiKeyForCurrentUser).not.toHaveBeenCalled();
    expect(routeBoundary.setApiKeyDisabledForCurrentUser).not.toHaveBeenCalled();
    expect(
      routeBoundary.updateApiKeyAllowedModelsForCurrentUser,
    ).not.toHaveBeenCalled();
  });

  it("retains probe evidence only for an independently visible key", () => {
    const evidence = {
      api_key_id: "hash_own",
    } as Parameters<
      typeof filterApiKeyProductionProbeEvidenceForVisibleKeys
    >[0];

    expect(
      filterApiKeyProductionProbeEvidenceForVisibleKeys(evidence, [
        { hash: "hash_own", id: "key_own" },
      ]),
    ).toBe(evidence);
    expect(
      filterApiKeyProductionProbeEvidenceForVisibleKeys(evidence, [
        { hash: "hash_other", id: "key_other" },
      ]),
    ).toBeUndefined();
  });

  it("returns generic key-not-found for billing mutation denial without audit or writes", async () => {
    routeBoundary.resolveWorkspaceCapabilityRoleForUser.mockResolvedValue({
      role: "billing",
      workspaceId: "workspace_dev",
    });
    routeBoundary.resolveApiKeyIdByHashForCurrentUser.mockResolvedValue(null);

    const response = await routeBoundary.handlers!.PATCH({
      request: routeRequest("PATCH", {
        disabled: true,
        id: "hash_shared",
        workspaceId: "workspace_dev",
      }),
    });

    expect(response.status).toBe(404);
    await expect(response.json()).resolves.toEqual({
      code: "api_key_not_found",
      error: "API key not found.",
    });
    expect(routeBoundary.logApiKeyAuditEventForCurrentUser).not.toHaveBeenCalled();
    expect(routeBoundary.setApiKeyDisabledForCurrentUser).not.toHaveBeenCalled();
    expect(
      routeBoundary.updateApiKeyAllowedModelsForCurrentUser,
    ).not.toHaveBeenCalled();
  });

  it.each([
    "default-off developer role",
    "missing membership",
    "unknown persisted role",
    "cross-Workspace membership",
  ])("keeps %s fail-closed as Workspace not found", async () => {
    routeBoundary.resolveWorkspaceCapabilityRoleForUser.mockResolvedValue(null);

    const response = await routeBoundary.handlers!.GET({
      request: routeRequest("GET"),
    });

    expect(response.status).toBe(404);
    await expect(response.json()).resolves.toMatchObject({
      error: "Workspace not found.",
    });
    expect(routeBoundary.listApiKeysForUser).not.toHaveBeenCalled();
    expect(routeBoundary.resolveApiKeyIdByHashForCurrentUser).not.toHaveBeenCalled();
    expect(routeBoundary.logApiKeyAuditEventForCurrentUser).not.toHaveBeenCalled();
    expect(routeBoundary.resolveWorkspaceRoleForUser).not.toHaveBeenCalled();
  });
});

describe("buildApiKeyCreateReceipt", () => {
  it("returns a post-create handoff for SDK and models verification", () => {
    expect(
      buildApiKeyCreateReceipt({
        id: "key_123",
        keyLast4: "abcd",
        keyPrefix: "sk-agw_demo",
        name: "Default key",
        workspaceId: "workspace_123",
      }),
    ).toMatchObject({
      api_key_id: "key_123",
      authenticated_smoke: {
        object: "dashboard_api_key_create_authenticated_smoke_plan",
        steps: [
          {
            endpoint: "/api/keys",
            expected_object: "dashboard_api_keys_readiness",
            method: "GET",
            name: "readiness",
          },
          {
            endpoint: "/api/keys",
            expected_object: "dashboard_api_key_create_success",
            method: "POST",
            name: "create_key",
          },
          {
            endpoint: "/v1/models",
            expected_object: "list",
            method: "GET",
            name: "models_probe",
          },
          {
            endpoint: "/v1/chat/completions",
            expected_object: "chat.completion",
            method: "POST",
            name: "first_chat_completion",
          },
          {
            action: "record_api_key_models_probe_failure",
            endpoint: "/api/billing/support-tickets",
            expected_object:
              "billing_support_api_key_models_probe_failure_receipt",
            method: "POST",
            name: "support_probe_failure_handoff",
          },
        ],
      },
      key_last4: "abcd",
      key_prefix: "sk-agw_demo",
      key_scope: {
        allowed_model_count: 0,
        allowed_models: [],
        empty_allowed_models_behavior: "all_models_allowed",
        mode: "all_models",
        object: "dashboard_api_key_create_scope_receipt",
        ui_selector: "[data-dashboard-api-key-create-scope-receipt]",
      },
      object: "dashboard_api_key_create_receipt",
      post_create_checklist: {
        object: "dashboard_api_key_post_create_checklist",
        required_before_leaving_page: ["copy_secret", "test_models"],
        steps: [
          {
            endpoint: null,
            key: "copy_secret",
            status: "required_now",
          },
          {
            endpoint: "/v1/models",
            key: "test_models",
            status: "required_now",
          },
          {
            endpoint: "/v1/chat/completions",
            key: "run_first_chat",
            status: "recommended_next",
          },
          {
            key: "open_playground",
            status: "recommended_next",
          },
          {
            endpoint: "/dashboard#activity",
            key: "verify_usage",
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
      first_chat_request: {
        endpoint: "/v1/chat/completions",
        expected_object: "chat.completion",
        method: "POST",
        model: "openai/gpt-4.1-mini",
        object: "dashboard_api_key_first_chat_request",
        request_body: {
          max_tokens: 64,
          model: "openai/gpt-4.1-mini",
          temperature: 0.2,
        },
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
          probe_receipt_required_object:
            "dashboard_api_key_models_probe_receipt",
        },
        support_ticket_endpoint: "/api/billing/support-tickets",
      },
      test_request: {
        endpoint: "/v1/models",
        method: "GET",
      },
      workspace_id: "workspace_123",
    });
  });

  it("uses the first allowlisted model for the post-create first chat request", () => {
    const receipt = buildApiKeyCreateReceipt({
      allowedModels: "anthropic/claude-3.5-sonnet, openai/gpt-4.1-mini",
      id: "hash_123",
      keyLast4: "abcd",
      keyPrefix: "sk-agw_demo",
      name: "Default key",
      workspaceId: "workspace_123",
    });

    expect(receipt.first_chat_request).toMatchObject({
      endpoint: "/v1/chat/completions",
      model: "anthropic/claude-3.5-sonnet",
      playground_href:
        "/playground?model=anthropic%2Fclaude-3.5-sonnet",
      request_body: {
        model: "anthropic/claude-3.5-sonnet",
      },
    });
    expect(receipt.first_chat_request.curl_command).toContain(
      "/v1/chat/completions",
    );
    expect(receipt.first_chat_request.curl_command).toContain(
      "<one-time plaintext key>",
    );
    expect(receipt.first_chat_request.python_openai_snippet).toContain(
      "client.chat.completions.create",
    );
    expect(receipt.key_scope).toMatchObject({
      allowed_model_count: 2,
      allowed_models: ["anthropic/claude-3.5-sonnet", "openai/gpt-4.1-mini"],
      mode: "scoped_models",
      object: "dashboard_api_key_create_scope_receipt",
      ui_selector: "[data-dashboard-api-key-create-scope-receipt]",
    });
    expect(receipt.key_scope.recovery_hint).toContain("allowed_models");
  });
});

describe("buildApiKeyCreateAuthenticatedSmokePlan", () => {
  it("returns a machine-consumable authenticated smoke plan for the full create-key loop", () => {
    const plan = buildApiKeyCreateAuthenticatedSmokePlan();

    expect(plan).toMatchObject({
      object: "dashboard_api_key_create_authenticated_smoke_plan",
      requires: {
        authenticated_session_cookie: true,
      },
      steps: [
        {
          endpoint: "/api/keys",
          expected_object: "dashboard_api_keys_readiness",
          method: "GET",
          name: "readiness",
        },
        {
          endpoint: "/api/keys",
          expected_object: "dashboard_api_key_create_success",
          forbidden_created_key_fields: [
            "plaintextKey",
            "plaintext_key",
            "api_key",
          ],
          method: "POST",
          name: "create_key",
        },
        {
          endpoint: "/v1/models",
          expected_object: "list",
          method: "GET",
          name: "models_probe",
          receipt_object: "dashboard_api_key_models_probe_receipt",
        },
        {
          endpoint: "/v1/chat/completions",
          expected_object: "chat.completion",
          method: "POST",
          name: "first_chat_completion",
          receipt_object: "dashboard_api_key_first_chat_receipt",
        },
        {
          action: "record_api_key_models_probe_failure",
          endpoint: "/api/billing/support-tickets",
          expected_object:
            "billing_support_api_key_models_probe_failure_receipt",
          forbidden_probe_receipt_fields: [
            "plaintextKey",
            "plaintext_key",
            "api_key",
          ],
          method: "POST",
          name: "support_probe_failure_handoff",
          required_fields: [
            "plaintext_key_policy",
            "probe_receipt",
            "probe_receipt_sanitization",
            "support_closeout_recommendation",
          ],
        },
      ],
    });
    expect(plan.success_criteria.join(" ")).toContain(
      "probe_receipt_sanitization",
    );
  });
});

describe("apiKeyOperationFailedResponse", () => {
  it("normalizes thrown unauthorized responses to the dashboard JSON envelope", async () => {
    const response = await apiKeyOperationFailedResponse(
      new Response("Unauthorized", { status: 401 }),
      "create",
    );

    await expect(response.json()).resolves.toEqual({
      code: "unauthorized",
      error: "Unauthorized",
    });
    expect(response.status).toBe(401);
    expect(response.headers.get("content-type")).toContain("application/json");
  });

  it("keeps non-json thrown response messages readable for create-key failures", async () => {
    const response = await apiKeyOperationFailedResponse(
      new Response("database unavailable", { status: 503 }),
      "create",
    );

    await expect(response.json()).resolves.toMatchObject({
      code: "api_key_operation_failed",
      error: "database unavailable",
      support_diagnostic: {
        endpoint: "/api/keys",
        method: "POST",
        object: "api_key_operation_failure_diagnostic",
        operation: "create",
        readiness_endpoint: "/api/keys",
        retry_request: {
          body_required: true,
          endpoint: "/api/keys",
          method: "POST",
        },
        retryable: true,
        status: 503,
        support_owner: "api_keys",
        support_ticket_request: {
          body_template: {
            action: "record_api_key_create_failure",
            diagnostic_source: "dashboard.api_key_create_failure_diagnostic",
            evidence_hrefs: ["/dashboard#api-keys", "/api/keys"],
          },
          endpoint: "/api/billing/support-tickets",
          method: "POST",
        },
        support_ticket_endpoint: "/api/billing/support-tickets",
      },
    });
    expect(response.status).toBe(503);
  });

  it("maps server capability denials to the existing forbidden envelope", async () => {
    const response = await apiKeyOperationFailedResponse(
      new Response("Workspace capability denied.", {
        status: 403,
      }),
      "create",
    );

    await expect(response.json()).resolves.toEqual({
      code: "invalid_request",
      error: "Workspace capability denied.",
    });
    expect(response.status).toBe(403);
  });

  it.each(["update", "delete"] as const)(
    "keeps generic %s workspace failures on the workspace-not-found contract",
    async (operation) => {
      const response = await apiKeyOperationFailedResponse(
        new ApiKeyWorkspaceNotFoundError(),
        operation,
      );

      await expect(response.json()).resolves.toEqual({
        code: "workspace_not_found",
        error: "Workspace not found.",
      });
      expect(response.status).toBe(404);
    },
  );

  it("keeps create workspace denials on the workspace-not-found contract", async () => {
    const response = await apiKeyOperationFailedResponse(
      new ApiKeyWorkspaceNotFoundError(),
      "create",
    );

    await expect(response.json()).resolves.toEqual({
      code: "workspace_not_found",
      error: "Workspace not found.",
    });
    expect(response.status).toBe(404);
  });

  it.each(["update", "delete"] as const)(
    "retains the %s diagnostic for unrelated failures",
    async (operation) => {
      const response = await apiKeyOperationFailedResponse(
        new Response("database unavailable", { status: 503 }),
        operation,
      );

      await expect(response.json()).resolves.toMatchObject({
        code: "api_key_operation_failed",
        error: "database unavailable",
        support_diagnostic: {
          method: operation === "update" ? "PATCH" : "DELETE",
          object: "api_key_operation_failure_diagnostic",
          operation,
          retryable: true,
          status: 503,
        },
      });
      expect(response.status).toBe(503);
    },
  );

  it("turns unexpected exceptions into a retryable create-key diagnostic", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const response = await apiKeyOperationFailedResponse(
      new Error("connection refused"),
      "create",
    );

    await expect(response.json()).resolves.toMatchObject({
      code: "api_key_operation_failed",
      error: "Could not create API key. Check database connectivity and retry.",
      support_diagnostic: {
        method: "POST",
        object: "api_key_operation_failure_diagnostic",
        operation: "create",
        retry_request: {
          body_required: true,
          endpoint: "/api/keys",
          method: "POST",
        },
        retryable: true,
        status: 500,
        support_ticket_request: {
          endpoint: "/api/billing/support-tickets",
          method: "POST",
        },
      },
    });
    expect(response.status).toBe(500);
    expect(spy).toHaveBeenCalledOnce();
    spy.mockRestore();
  });

  it("uses the same structured envelope for read-readiness failures", async () => {
    const response = await apiKeyOperationFailedResponse(
      new Response("readiness unavailable", { status: 503 }),
      "read",
    );

    await expect(response.json()).resolves.toMatchObject({
      code: "api_key_operation_failed",
      error: "readiness unavailable",
      support_diagnostic: {
        method: "GET",
        object: "api_key_operation_failure_diagnostic",
        operation: "read",
        readiness_endpoint: "/api/keys",
        retry_request: {
          body_required: false,
          endpoint: "/api/keys",
          method: "GET",
        },
        status: 503,
      },
    });
    expect(response.status).toBe(503);
  });
});

describe("PATCH/DELETE API-key target non-enumeration", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    routeBoundary.resolveWorkspaceCapabilityRoleForUser.mockResolvedValue({
      role: "member",
      workspaceId: "workspace_123",
    });
    routeBoundary.resolveApiKeyIdByHashForCurrentUser.mockResolvedValue(
      "internal_key_123",
    );
  });

  it.each([
    [
      "PATCH disable",
      "PATCH",
      { disabled: true },
      routeBoundary.setApiKeyDisabledForCurrentUser,
    ],
    [
      "PATCH controls",
      "PATCH",
      { allowedModels: "openai/gpt-4.1-mini" },
      routeBoundary.updateApiKeyAllowedModelsForCurrentUser,
    ],
    ["DELETE", "DELETE", {}, routeBoundary.revokeApiKeyForCurrentUser],
  ] as const)(
    "%s hides the final locked capability denial behind key not found",
    async (_label, method, body, mutation) => {
      mutation.mockRejectedValueOnce(new ApiKeyWorkspaceNotFoundError());
      const response = await routeBoundary.handlers![method]({
        request: new Request("https://gateway.example/api/keys", {
          body: JSON.stringify({
            ...body,
            id: "hash_123",
            workspaceId: "workspace_123",
          }),
          headers: {
            "content-type": "application/json",
            origin: "https://gateway.example",
          },
          method,
        }),
      });

      expect(response.status).toBe(404);
      await expect(response.json()).resolves.toEqual({
        code: "api_key_not_found",
        error: "API key not found.",
      });
      expect(mutation).toHaveBeenCalledOnce();
      expect(
        routeBoundary.logApiKeyAuditEventForCurrentUser,
      ).not.toHaveBeenCalled();
    },
  );
});

describe("buildApiKeyCreateSuccessResponse", () => {
  it("wraps create-key success with a stable onboarding envelope", () => {
    const response = buildApiKeyCreateSuccessResponse({
      allowedModels: "openai/gpt-4o-mini",
      budgetResetInterval: "monthly",
      budgetRemainingMicroUsd: null,
      budgetUsedMicroUsd: 0,
      budgetExhausted: false,
      canManageKeys: false,
      createdAt: "2026-06-15T13:48:17.618Z",
      disabledAt: null,
      expiresAt: null,
      hash: "hash_123",
      id: "hash_123",
      includeByokUsageInLimits: true,
      keyLast4: "abcd",
      keyPrefix: "sk-agw_demo",
      lastUsedAt: null,
      monthlyBudgetMicroUsd: 5000000,
      name: "Default key",
      plaintextKey: "sk-agw_demo_secret",
      requestsPerMinute: 60,
      tokensPerMinute: 80_000,
      workspaceId: "workspace_123",
    });

    expect(response).toMatchObject({
      id: "hash_123",
      object: "dashboard_api_key_create_success",
      plaintextKey: "sk-agw_demo_secret",
      created_key: {
        hash: "hash_123",
        id: "hash_123",
        key_last4: "abcd",
        key_prefix: "sk-agw_demo",
        tokens_per_minute: 80_000,
        monthly_budget_micro_usd: 5000000,
        requests_per_minute: 60,
        workspace_id: "workspace_123",
      },
      authenticated_smoke: {
        object: "dashboard_api_key_create_authenticated_smoke_plan",
      },
      create_receipt: {
        authenticated_smoke: {
          object: "dashboard_api_key_create_authenticated_smoke_plan",
        },
        object: "dashboard_api_key_create_receipt",
        test_request: {
          endpoint: "/v1/models",
          method: "GET",
        },
      },
      readiness: {
        code: "created",
        models_probe_required: true,
        playground_href: "/playground",
        smoke_plan_object: "dashboard_api_key_create_authenticated_smoke_plan",
        support_ticket_endpoint: "/api/billing/support-tickets",
        verification_endpoint: "/v1/models",
      },
    });
    expect(response.created_key).not.toHaveProperty("plaintextKey");
    expect(response.created_key).not.toHaveProperty("plaintext_key");
    expect(JSON.stringify(response)).not.toContain("key_123");
  });
});

describe("buildApiKeyScopeUpdateReceipt", () => {
  it("returns a scoped-model validation receipt after editing key controls", () => {
    expect(
      buildApiKeyScopeUpdateReceipt({
        allowedModels: "openai/gpt-4.1-mini, anthropic/claude-3.5-haiku",
        id: "key_123",
        keyLast4: "abcd",
        keyPrefix: "sk-agw_demo",
        name: "Default key",
        workspaceId: "workspace_123",
      }),
    ).toMatchObject({
      allowed_model_count: 2,
      allowed_models: [
        "openai/gpt-4.1-mini",
        "anthropic/claude-3.5-haiku",
      ],
      api_key_id: "key_123",
      empty_allowed_models_behavior: "all_models_allowed",
      key_last4: "abcd",
      key_prefix: "sk-agw_demo",
      mode: "scoped_models",
      next_actions: [
        "test_updated_scope",
        "open_playground",
        "verify_usage_after_first_success",
      ],
      object: "dashboard_api_key_scope_update_receipt",
      playground_href: "/playground?model=openai%2Fgpt-4.1-mini",
      recovery_hrefs: {
        create_scoped_key: "/dashboard#api-key-create",
        edit_key_scope: "/dashboard#api-keys",
        open_playground: "/playground?model=openai%2Fgpt-4.1-mini",
      },
      test_request: {
        endpoint: "/v1/chat/completions",
        expected_object: "chat.completion",
        method: "POST",
        model: "openai/gpt-4.1-mini",
      },
      ui_selector: "[data-dashboard-api-key-scope-update-receipt]",
      workspace_id: "workspace_123",
    });
  });

  it("keeps blank allowlists explicit as all-model mode", () => {
    expect(
      buildApiKeyScopeUpdateReceipt({
        allowedModels: "",
        id: "key_123",
      }),
    ).toMatchObject({
      allowed_model_count: 0,
      allowed_models: [],
      empty_allowed_models_behavior: "all_models_allowed",
      mode: "all_models",
      object: "dashboard_api_key_scope_update_receipt",
      playground_href: "/playground?model=openai%2Fgpt-4.1-mini",
      test_request: {
        model: "openai/gpt-4.1-mini",
      },
    });
  });
});

describe("buildApiKeysReadinessResponse", () => {
  it("describes the create-success contract before the Dashboard posts a new key", () => {
    const response = buildApiKeysReadinessResponse({
      activeKeyCount: 1,
      defaultWorkspace: {
        id: "workspace_123",
        name: "Default workspace",
        slug: "default",
      },
      keys: [
        {
          budgetExhausted: false,
          budgetRemainingMicroUsd: 9_000_000,
          budgetUsedMicroUsd: 1_000_000,
          canManageKeys: false,
          disabledAt: null,
          expiresAt: null,
          hash: "hash_123",
          id: "key_123",
          includeByokUsageInLimits: false,
          keyLast4: "abcd",
          keyPrefix: "sk-agw_demo",
          monthlyBudgetMicroUsd: 10_000_000,
          name: "Default key",
          requestsPerMinute: 60,
          workspaceId: "workspace_123",
        },
      ],
      workspaceCount: 2,
    });

    expect(response).toMatchObject({
      controls: {
        can_create_key: true,
        create_endpoint: "/api/keys",
        support_diagnostic_endpoint: "/api/billing/support-tickets",
        workspace_required: false,
      },
      create_contract: {
        authenticated_smoke: {
          object: "dashboard_api_key_create_authenticated_smoke_plan",
        },
        expected_success_object: "dashboard_api_key_create_success",
        support_ticket_endpoint: "/api/billing/support-tickets",
        verification_endpoint: "/v1/models",
      },
      default_workspace: {
        id: "workspace_123",
      },
      key_counts: {
        active: 1,
        total: 1,
      },
      key_limit_summary: {
        active_keys: 1,
        budgeted_keys: 1,
        byok_excluded_from_limits: 1,
        exhausted_budget_keys: 0,
        object: "dashboard_api_key_limit_summary",
        rate_limited_keys: 1,
        total_budget_remaining_micro_usd: 9_000_000,
        total_budget_used_micro_usd: 1_000_000,
        total_monthly_budget_micro_usd: 10_000_000,
        unlimited_active_keys: 0,
      },
      key_limit_support: {
        object: "dashboard_api_key_limit_support",
        risk_codes: ["byok_excluded_from_limits"],
        support_ticket_href: expect.stringContaining("format=operator-brief"),
      },
      keys: [
        {
          budget_remaining_micro_usd: 9_000_000,
          budget_used_micro_usd: 1_000_000,
          id: "hash_123",
          include_byok_usage_in_limits: false,
          monthly_budget_micro_usd: 10_000_000,
          requests_per_minute: 60,
        },
      ],
      object: "dashboard_api_keys_readiness",
      production_readiness_gate: {
        automation_execution_policy: {
          automated_execution_allowed: false,
          next_operator_step:
            "Automation must stop until a human explicitly authorizes the concrete environment and operation.",
          object: "dashboard_api_key_automation_execution_policy",
          requires_explicit_operator_authorization: true,
          restricted_actions: [
            "create_api_key",
            "provider_models_probe",
            "provider_chat_completion",
            "record_smoke_evidence",
          ],
        },
        closeout_status: "review_required",
        create_key_allowed_now: true,
        launch_blocker_codes: [
          "byok_excluded_from_limits",
          "models_probe_pending",
          "first_chat_pending",
          "first_chat_debit_pending",
        ],
        limit_risk_review_required: true,
        models_probe_required_after_create: true,
        object: "dashboard_api_key_production_readiness_gate",
        preflight_summary: {
          blocked_items: 1,
          object: "dashboard_api_key_production_preflight_summary",
          passed_items: 2,
          pending_items: 3,
          total_items: 6,
        },
        production_launch_allowed_now: false,
        readiness_review_request: {
          body_template: {
            action: "record_api_key_limit_readiness_review",
            key_limit_summary: {
              object: "dashboard_api_key_limit_summary",
            },
            key_limit_support: {
              object: "dashboard_api_key_limit_support",
            },
          },
          endpoint: "/api/billing/support-tickets",
          method: "POST",
          required_objects: [
            "dashboard_api_key_limit_summary",
            "dashboard_api_key_limit_support",
          ],
        },
        risk_codes: ["byok_excluded_from_limits"],
        support_ticket_href: expect.stringContaining("format=operator-brief"),
        verification_commands: [
          "GET /api/keys",
          "POST /api/keys",
          "GET /v1/models",
          "POST /v1/chat/completions",
          "POST /api/billing/support-tickets action=record_api_key_authenticated_smoke_result",
          "POST /api/billing/support-tickets action=record_api_key_limit_readiness_review",
        ],
      },
      readiness: {
        code: "ready",
        create_success_contract_required: true,
        models_probe_required_after_create: true,
      },
      workspace_counts: {
        total: 2,
      },
    });
    expect(response.create_contract.required_success_fields).toContain(
      "plaintextKey",
    );
    expect(response.create_contract.safe_created_key_fields).not.toContain(
      "plaintextKey",
    );
    expect(response.create_contract.safe_created_key_fields).not.toContain(
      "plaintext_key",
    );
    expect(
      Object.keys(
        response.production_readiness_gate.automation_execution_policy,
      ).sort(),
    ).toEqual([
      "automated_execution_allowed",
      "next_operator_step",
      "object",
      "requires_explicit_operator_authorization",
      "restricted_actions",
    ]);
    expect(
      JSON.stringify(
        response.production_readiness_gate.automation_execution_policy,
      ),
    ).not.toMatch(/plaintext|secret|token|authorization_header/i);
  });

  it("marks the production readiness gate ready when active keys have budget/RPM controls", () => {
    const response = buildApiKeysReadinessResponse({
      activeKeyCount: 1,
      defaultWorkspace: {
        id: "workspace_123",
        name: "Default workspace",
        slug: "default",
      },
      keys: [
        {
          budgetExhausted: false,
          budgetRemainingMicroUsd: 9_000_000,
          budgetUsedMicroUsd: 1_000_000,
          canManageKeys: false,
          disabledAt: null,
          expiresAt: null,
          hash: "hash_123",
          id: "key_123",
          includeByokUsageInLimits: true,
          keyLast4: "abcd",
          keyPrefix: "sk-agw_demo",
          monthlyBudgetMicroUsd: 10_000_000,
          name: "Production key",
          requestsPerMinute: 60,
          workspaceId: "workspace_123",
        },
      ],
      workspaceCount: 1,
    });

    expect(response.production_readiness_gate).toMatchObject({
      closeout_status: "ready",
      create_key_allowed_now: true,
      limit_risk_review_required: false,
      models_probe_evidence_request: {
        body_template: {
          action: "record_api_key_authenticated_smoke_result",
          evidence_hrefs: expect.arrayContaining([
            "/dashboard#api-keys",
            "/api/keys",
            "/v1/models",
          ]),
        },
        endpoint: "/api/billing/support-tickets",
        method: "POST",
        requires_successful_models_probe: true,
        required_objects: expect.arrayContaining([
          "dashboard_api_key_create_authenticated_smoke_result",
          "dashboard_api_key_models_probe_receipt",
        ]),
        status: "pending",
      },
      models_probe_operator_packet: {
        blocker_code: "models_probe_pending",
        object: "dashboard_api_key_models_probe_operator_packet",
        status: "pending",
        support_submit_request: {
          body_template: {
            action: "record_api_key_authenticated_smoke_result",
          },
          endpoint: "/api/billing/support-tickets",
          method: "POST",
          required_objects: expect.arrayContaining([
            "dashboard_api_key_create_authenticated_smoke_result",
            "dashboard_api_key_models_probe_receipt",
          ]),
        },
        test_request: {
          authorization_header: "Bearer <one-time plaintext key>",
          endpoint: "/v1/models",
          expected_object: "list",
          method: "GET",
          result_object: "dashboard_api_key_models_probe_receipt",
        },
      },
      models_probe_required_after_create: true,
      object: "dashboard_api_key_production_readiness_gate",
      risk_codes: [],
    });
    expect(response.production_readiness_gate.launch_blocker_codes).toEqual([
      "models_probe_pending",
      "first_chat_pending",
      "first_chat_debit_pending",
    ]);
    expect(response.production_readiness_gate.preflight_items).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          code: "limit_controls_review",
          status: "passed",
        }),
        expect.objectContaining({
          code: "models_probe_after_create",
          status: "pending",
        }),
        expect.objectContaining({
          code: "first_chat_after_create",
          status: "pending",
        }),
      ]),
    );
    expect(
      response.production_readiness_gate.production_launch_allowed_now,
    ).toBe(false);
  });

  it("keeps first chat blocker when support action log only has models evidence", () => {
    const productionProbeEvidence = buildLatestApiKeyProductionProbeEvidence([
      {
        createdAt: "2026-06-18T14:40:00.000Z",
        evidenceHrefs: [
          "/api/billing/support-tickets?format=support-action-log&support_action=api_key_authenticated_smoke&apply_status=recorded",
        ],
        id: "sal_123",
        receiptJson: {
          object: "billing_support_api_key_authenticated_smoke_receipt",
          smoke_result: {
            checked_at: "2026-06-18T14:39:00.000Z",
            object: "dashboard_api_key_create_authenticated_smoke_result",
            status: "passed",
            steps: [
              { name: "readiness", status: "passed" },
              { name: "create_key", status: "passed" },
              {
                endpoint: "/v1/models",
                expected_object: "list",
                model_count: 8,
                name: "models_probe",
                response_object: "list",
                status: "passed",
              },
              { name: "support_probe_failure_handoff", status: "passed" },
            ],
          },
          smoke_status: "passed",
        },
        supportAction: "api_key_authenticated_smoke",
      },
    ]);
    const response = buildApiKeysReadinessResponse({
      activeKeyCount: 1,
      defaultWorkspace: {
        id: "workspace_123",
        name: "Default workspace",
        slug: "default",
      },
      keys: [
        {
          budgetExhausted: false,
          budgetRemainingMicroUsd: 9_000_000,
          budgetUsedMicroUsd: 1_000_000,
          canManageKeys: false,
          disabledAt: null,
          expiresAt: null,
          hash: "hash_123",
          id: "key_123",
          includeByokUsageInLimits: true,
          keyLast4: "abcd",
          keyPrefix: "sk-agw_demo",
          monthlyBudgetMicroUsd: 10_000_000,
          name: "Production key",
          requestsPerMinute: 60,
          workspaceId: "workspace_123",
        },
      ],
      productionProbeEvidence,
      workspaceCount: 1,
    });

    expect(response.production_readiness_gate).toMatchObject({
      launch_blocker_codes: [
        "first_chat_pending",
        "first_chat_debit_pending",
      ],
      models_probe_evidence: {
        action_log_id: "sal_123",
        first_chat_completion_satisfied: false,
        first_chat_evidence: {
          evidence_ready: false,
          status: "missing",
        },
        model_count: 8,
        source: "api_key_authenticated_smoke",
        status: "passed",
      },
      models_probe_evidence_request: {
        body_template: {
          action: "record_api_key_authenticated_smoke_result",
        },
        status: "satisfied",
      },
      models_probe_operator_packet: {
        blocker_code: null,
        object: "dashboard_api_key_models_probe_operator_packet",
        status: "satisfied",
      },
      preflight_summary: {
        blocked_items: 0,
        passed_items: 4,
        pending_items: 2,
      },
      production_launch_allowed_now: false,
    });
    expect(response.production_readiness_gate.preflight_items).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          code: "models_probe_after_create",
          evidence_href:
            "/api/billing/support-tickets?format=support-action-log&support_action=api_key_authenticated_smoke&apply_status=recorded",
          status: "passed",
        }),
        expect.objectContaining({
          code: "first_chat_after_create",
          evidence_href: "/v1/chat/completions",
          status: "pending",
        }),
      ]),
    );
  });

  it("clears production launch blockers when support action log has models and first chat evidence", () => {
    const productionProbeEvidence = buildLatestApiKeyProductionProbeEvidence([
      {
        createdAt: "2026-06-18T14:40:00.000Z",
        evidenceHrefs: [
          "/api/billing/support-tickets?format=support-action-log&support_action=api_key_authenticated_smoke&apply_status=recorded",
        ],
        id: "sal_123",
        receiptJson: {
          first_chat_evidence: {
            endpoint: "/v1/chat/completions",
            evidence_ready: true,
            expected_object: "chat.completion",
            object:
              "billing_support_api_key_authenticated_smoke_first_chat_evidence",
            status: "passed",
            usage_evidence_present: true,
          },
          first_chat_debit_evidence: {
            billing_ledger_href:
              "/api/billing/ledger?type=debit&limit=10&offset=0",
            credits_balance_after_micro_usd: 4_999_877,
            credits_href: "/credits",
            evidence_ready: true,
            generation_href: "/generation?id=gen_first_chat",
            generation_id: "gen_first_chat",
            object:
              "billing_support_api_key_authenticated_smoke_first_chat_debit_evidence",
            usage_cost_micro_usd: 123,
            usage_cost_present: true,
            wallet_balance_header_present: true,
          },
          object: "billing_support_api_key_authenticated_smoke_receipt",
          production_launch_evidence: {
            object:
              "billing_support_api_key_authenticated_smoke_launch_evidence",
            blocker_codes: [],
            launch_evidence_allowed: true,
            status: "ready_for_launch",
          },
          smoke_result: {
            checked_at: "2026-06-18T14:39:00.000Z",
            object: "dashboard_api_key_create_authenticated_smoke_result",
            status: "passed",
            steps: [
              { name: "readiness", status: "passed" },
              { name: "create_key", status: "passed" },
              {
                endpoint: "/v1/models",
                expected_object: "list",
                model_count: 8,
                name: "models_probe",
                response_object: "list",
                status: "passed",
              },
              {
                endpoint: "/v1/chat/completions",
                expected_object: "chat.completion",
                name: "first_chat_completion",
                billing_ledger_href:
                  "/api/billing/ledger?type=debit&limit=10&offset=0",
                credits_balance_after_micro_usd: 4_999_877,
                credits_snapshot_href: "/credits",
                debit_evidence: {
                  cost_micro_usd: 123,
                  credits_balance_after_micro_usd: 4_999_877,
                  generation_id: "gen_first_chat",
                  object: "dashboard_api_key_first_chat_debit_evidence",
                  usage_cost_present: true,
                  wallet_balance_header_present: true,
                },
                status: "passed",
                status_text:
                  "200 OK - chat.completion - usage present - /v1/chat/completions",
                generation_id: "gen_first_chat",
                usage_cost_micro_usd: 123,
                usage_snapshot_href: "/generation?id=gen_first_chat",
              },
              { name: "support_probe_failure_handoff", status: "passed" },
            ],
          },
          smoke_status: "passed",
        },
        supportAction: "api_key_authenticated_smoke",
      },
    ]);
    const response = buildApiKeysReadinessResponse({
      activeKeyCount: 1,
      defaultWorkspace: {
        id: "workspace_123",
        name: "Default workspace",
        slug: "default",
      },
      keys: [
        {
          budgetExhausted: false,
          budgetRemainingMicroUsd: 9_000_000,
          budgetUsedMicroUsd: 1_000_000,
          canManageKeys: false,
          disabledAt: null,
          expiresAt: null,
          hash: "hash_123",
          id: "key_123",
          includeByokUsageInLimits: true,
          keyLast4: "abcd",
          keyPrefix: "sk-agw_demo",
          monthlyBudgetMicroUsd: 10_000_000,
          name: "Production key",
          requestsPerMinute: 60,
          workspaceId: "workspace_123",
        },
      ],
      productionProbeEvidence,
      workspaceCount: 1,
    });

    expect(response.production_readiness_gate).toMatchObject({
      launch_blocker_codes: [],
      models_probe_evidence: {
        first_chat_completion_satisfied: true,
        first_chat_debit_evidence: {
          billing_ledger_href:
            "/api/billing/ledger?type=debit&limit=10&offset=0",
          credits_balance_after_micro_usd: 4_999_877,
          credits_href: "/credits",
          evidence_ready: true,
          generation_href: "/dashboard?generation=gen_first_chat#usage",
          generation_id: "gen_first_chat",
          object: "dashboard_api_key_production_first_chat_debit_evidence",
          usage_cost_micro_usd: 123,
          usage_cost_present: true,
          wallet_balance_header_present: true,
        },
        first_chat_evidence: {
          endpoint: "/v1/chat/completions",
          evidence_ready: true,
          expected_object: "chat.completion",
          object: "dashboard_api_key_production_first_chat_evidence",
          status: "passed",
          usage_evidence_present: true,
        },
        status: "passed",
      },
      preflight_summary: {
        blocked_items: 0,
        passed_items: 6,
        pending_items: 0,
      },
      production_launch_allowed_now: true,
    });
    expect(response.production_readiness_gate.preflight_items).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          code: "first_chat_debit_after_create",
          evidence_href: "/dashboard?generation=gen_first_chat#usage",
          status: "passed",
        }),
      ]),
    );
    expect(response.production_readiness_gate.preflight_items).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          code: "first_chat_after_create",
          evidence_href:
            "/api/billing/support-tickets?format=support-action-log&support_action=api_key_authenticated_smoke&apply_status=recorded",
          status: "passed",
        }),
      ]),
    );
  });

  it.each([
    [
      "a failed models step",
      {
        endpoint: "/v1/models",
        expected_object: "list",
        model_count: 0,
        name: "models_probe",
        status: "failed",
      },
    ],
    [
      "evidence from the wrong endpoint and response object",
      {
        endpoint: "/v1/chat/completions",
        expected_object: "chat.completion",
        model_count: 8,
        name: "models_probe",
        status: "passed",
      },
    ],
  ])(
    "keeps production launch blocked when a top-level passed receipt contains %s",
    (_case, modelsProbeStep) => {
      const productionProbeEvidence =
        buildLatestApiKeyProductionProbeEvidence([
          {
            createdAt: "2026-06-18T14:40:00.000Z",
            evidenceHrefs: [
              "/api/billing/support-tickets?format=support-action-log&support_action=api_key_authenticated_smoke&apply_status=recorded",
            ],
            id: "sal_malformed_models_probe",
            receiptJson: {
              first_chat_evidence: {
                endpoint: "/v1/chat/completions",
                evidence_ready: true,
                expected_object: "chat.completion",
                status: "passed",
                usage_evidence_present: true,
              },
              first_chat_debit_evidence: {
                credits_balance_after_micro_usd: 4_999_877,
                evidence_ready: true,
                generation_id: "gen_first_chat",
                usage_cost_micro_usd: 123,
                usage_cost_present: true,
                wallet_balance_header_present: true,
              },
              object: "billing_support_api_key_authenticated_smoke_receipt",
              production_launch_evidence: {
                blocker_codes: [],
                launch_evidence_allowed: true,
                status: "ready_for_launch",
              },
              smoke_result: {
                checked_at: "2026-06-18T14:39:00.000Z",
                object: "dashboard_api_key_create_authenticated_smoke_result",
                status: "passed",
                steps: [modelsProbeStep],
              },
              smoke_status: "passed",
            },
            supportAction: "api_key_authenticated_smoke",
          },
        ]);
      const response = buildApiKeysReadinessResponse({
        activeKeyCount: 1,
        defaultWorkspace: {
          id: "workspace_123",
          name: "Default workspace",
          slug: "default",
        },
        keys: [
          {
            budgetExhausted: false,
            budgetRemainingMicroUsd: 9_000_000,
            budgetUsedMicroUsd: 1_000_000,
            canManageKeys: false,
            disabledAt: null,
            expiresAt: null,
            hash: "hash_123",
            id: "key_123",
            includeByokUsageInLimits: true,
            keyLast4: "abcd",
            keyPrefix: "sk-agw_demo",
            monthlyBudgetMicroUsd: 10_000_000,
            name: "Production key",
            requestsPerMinute: 60,
            workspaceId: "workspace_123",
          },
        ],
        productionProbeEvidence,
        workspaceCount: 1,
      });

      expect(response.production_readiness_gate).toMatchObject({
        launch_blocker_codes: expect.arrayContaining(["models_probe_pending"]),
        production_launch_allowed_now: false,
      });
    },
  );
});

describe("buildLatestApiKeyProductionProbeEvidence", () => {
  it("uses replayed /v1/models probe receipts as production evidence", () => {
    expect(
      buildLatestApiKeyProductionProbeEvidence([
        {
          createdAt: new Date("2026-06-18T14:41:00.000Z"),
          evidenceHrefs: ["/v1/models"],
          id: "sal_probe_123",
          receiptJson: {
            object: "billing_support_api_key_models_probe_failure_receipt",
            probe_receipt: {
              checked_at: "2026-06-18T14:40:00.000Z",
              model_count: 12,
              object: "dashboard_api_key_models_probe_receipt",
              ok: true,
              status: 200,
              support_handoff: {
                api_key_id: "key_123",
                key_last4: "abcd",
              },
            },
          },
          supportAction: "api_key_models_probe_failure",
        },
      ]),
    ).toMatchObject({
      action_log_id: "sal_probe_123",
      api_key_id: "key_123",
      evidence_href: "/v1/models",
      key_last4: "abcd",
      model_count: 12,
      source: "api_key_models_probe_failure",
      status: "passed",
    });
  });

  it("keeps production probe evidence pending when recorded receipts are blocked or failed", () => {
    expect(
      buildLatestApiKeyProductionProbeEvidence([
        {
          createdAt: "2026-06-18T14:41:00.000Z",
          evidenceHrefs: ["/v1/models"],
          id: "sal_probe_failed",
          receiptJson: JSON.stringify({
            object: "billing_support_api_key_models_probe_failure_receipt",
            probe_receipt: {
              object: "dashboard_api_key_models_probe_receipt",
              ok: false,
              status: 503,
            },
          }),
          supportAction: "api_key_models_probe_failure",
        },
      ]),
    ).toMatchObject({
      action_log_id: null,
      source: "none",
      status: "pending",
    });
  });

  it("ignores passed authenticated smoke receipts that are not launch evidence ready", () => {
    expect(
      buildLatestApiKeyProductionProbeEvidence([
        {
          createdAt: "2026-06-18T14:42:00.000Z",
          evidenceHrefs: ["/support-action-log/sal_redacted"],
          id: "sal_redacted",
          receiptJson: {
            object: "billing_support_api_key_authenticated_smoke_receipt",
            production_launch_evidence: {
              object:
                "billing_support_api_key_authenticated_smoke_launch_evidence",
              blocker_codes: ["secret_fields_redacted"],
              launch_evidence_allowed: false,
              status: "not_ready_for_launch",
            },
            smoke_result: {
              checked_at: "2026-06-18T14:41:00.000Z",
              object: "dashboard_api_key_create_authenticated_smoke_result",
              status: "passed",
              steps: [
                { name: "readiness", status: "passed" },
                { name: "create_key", status: "passed" },
                { model_count: 8, name: "models_probe", status: "passed" },
                {
                  name: "support_probe_failure_handoff",
                  status: "passed",
                },
              ],
            },
            smoke_status: "passed",
          },
          supportAction: "api_key_authenticated_smoke",
        },
      ]),
    ).toMatchObject({
      action_log_id: null,
      source: "none",
      status: "pending",
    });
  });
});

describe("buildApiKeyAuthenticatedSmokeResultSupportReceipt", () => {
  it("extracts first chat receipt evidence from authenticated smoke results", () => {
    const receipt = buildApiKeyAuthenticatedSmokeResultSupportReceipt({
      evidenceHrefs: ["/dashboard#api-key-create"],
      generatedAt: "2026-06-19T06:30:00.000Z",
      operatorNote: "First chat support evidence",
      smokeResult: {
        checked_at: "2026-06-19T06:29:00.000Z",
        evidence_hrefs: [
          "/api/keys",
          "/v1/models",
          "/v1/chat/completions",
        ],
        object: "dashboard_api_key_create_authenticated_smoke_result",
        status: "passed",
        steps: [
          { name: "readiness", status: "passed" },
          { name: "create_key", status: "passed" },
          {
            endpoint: "/v1/models",
            expected_object: "list",
            model_count: 8,
            name: "models_probe",
            response_object: "list",
            status: "passed",
          },
          {
            billing_ledger_href:
              "/api/billing/ledger?type=debit&limit=10&offset=0",
            credits_balance_after_micro_usd: 4_999_877,
            credits_snapshot_href: "/credits",
            debit_evidence: {
              cost_micro_usd: 123,
              credits_balance_after_micro_usd: 4_999_877,
              generation_id: "gen_first_chat",
              object: "dashboard_api_key_first_chat_debit_evidence",
              usage_cost_present: true,
              wallet_balance_header_present: true,
            },
            endpoint: "/v1/chat/completions",
            expected_object: "chat.completion",
            generation_id: "gen_first_chat",
            name: "first_chat_completion",
            status: "passed",
            status_text:
              "200 OK - chat.completion - usage present - /v1/chat/completions",
            usage_cost_micro_usd: 123,
            usage_snapshot_href: "/generation?id=gen_first_chat",
          },
          { name: "support_probe_failure_handoff", status: "passed" },
        ],
      },
    });

    expect(receipt.smoke_contract).toMatchObject({
      missing_steps: [],
      required_steps: expect.arrayContaining(["first_chat_completion"]),
    });
    expect(receipt.first_chat_evidence).toMatchObject({
      evidence_ready: true,
      expected_object: "chat.completion",
      object: "billing_support_api_key_authenticated_smoke_first_chat_evidence",
      status: "passed",
      usage_evidence_present: true,
    });
    expect(receipt.first_chat_debit_evidence).toMatchObject({
      billing_ledger_href:
        "/api/billing/ledger?type=debit&limit=10&offset=0",
      credits_balance_after_micro_usd: 4_999_877,
      credits_href: "/credits",
      evidence_ready: true,
      generation_href: "/dashboard?generation=gen_first_chat#usage",
      generation_id: "gen_first_chat",
      object:
        "billing_support_api_key_authenticated_smoke_first_chat_debit_evidence",
      usage_cost_micro_usd: 123,
      usage_cost_present: true,
      wallet_balance_header_present: true,
    });
    expect(receipt.production_launch_evidence.required_evidence_hrefs).toEqual(
      expect.arrayContaining([
        "/v1/chat/completions",
        "/dashboard?generation=gen_first_chat#usage",
        "/credits",
        "/api/billing/ledger?type=debit&limit=10&offset=0",
      ]),
    );
    expect(receipt.next_heartbeat_input.current_risks).toContain(
      "First chat evidence is derived from sanitized Dashboard smoke steps and does not include the one-time plaintext API key.",
    );
  });
});
