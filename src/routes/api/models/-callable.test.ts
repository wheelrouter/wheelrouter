import { beforeEach, describe, expect, it, vi } from "vitest";

import { AUTO_ROUTER_MODEL, gatewayModels } from "#/lib/ai/models";
import { parseCallableModelCatalogSnapshot } from "#/lib/ai/callable-model-catalog";

const boundary = vi.hoisted(() => ({
  get: undefined as
    | undefined
    | ((input: { request: Request }) => Promise<Response>),
  sessionUserId: "user-1",
  resolveWorkspace: vi.fn(),
  firstPartyKeyHash: vi.fn(() => "first-party-key-hash"),
  ensureFirstPartyKey: vi.fn(async (workspaceId: string) => ({
    id: `key-${workspaceId}`,
    key: 'test-only-key',
    name: '__first_party_chat__',
    workspaceId,
  })),
  managedModels: null as null | Array<Record<string, unknown>>,
  listCatalog: vi.fn(),
}));
vi.mock("@tanstack/react-router", () => ({
  createFileRoute:
    () =>
    (options: {
      server: { handlers: { GET: NonNullable<typeof boundary.get> } };
    }) => {
      boundary.get = options.server.handlers.GET;
      return options;
    },
}));
vi.mock("#/lib/auth", () => ({
  auth: {
    api: { getSession: async () => ({ user: { id: boundary.sessionUserId } }) },
  },
}));
vi.mock("#/lib/workspaces.server", () => ({
  ensureDefaultWorkspaceForUser: async () => ({ id: "workspace-1" }),
  resolveWorkspaceCapabilityRoleForUser: boundary.resolveWorkspace,
}));
vi.mock("#/lib/chat-key.server", () => ({
  deriveFirstPartyChatKeyHashForUser: boundary.firstPartyKeyHash,
  ensureFirstPartyChatKeyForCurrentUser: boundary.ensureFirstPartyKey,
}));
vi.mock("#/lib/ai/runtime-model-catalog.server", () => ({
  listCallableGatewayModelCatalog: boundary.listCatalog,
}));

import "#/routes/api/models/callable";

beforeEach(() => {
  boundary.sessionUserId = "user-1";
  boundary.managedModels = null;
  vi.clearAllMocks();
  vi.unstubAllEnvs();
  boundary.resolveWorkspace.mockImplementation(
    async (userId: string, workspaceId: string) =>
      workspaceId === `workspace-${userId.slice(-1)}`
        ? { workspaceId, role: "owner" }
        : null,
  );
  boundary.listCatalog.mockImplementation(async () => {
    const models = (
      boundary.managedModels ?? [...gatewayModels, AUTO_ROUTER_MODEL]
    ).map((model) => ({
      ...model,
      catalogObservedAt:
        "catalogObservedAt" in model &&
        typeof model.catalogObservedAt === "string"
          ? model.catalogObservedAt
          : "2026-09-10T00:00:00.000Z",
    }));
    return {
      count: {
        deduplicated: 0,
        filtersApplied: boundary.managedModels
          ? ["managed_core_user_key_group"]
          : [
              "workspace_byok_credential_scope",
              "exact_model_id_deduplication",
            ],
        inputRowsBasis:
          "after_source_eligibility_before_exact_model_id_deduplication",
        local: boundary.managedModels ? gatewayModels.length + 1 : models.length,
        preDedupe: models.length,
        runtime: boundary.managedModels ? models.length : 0,
      },
      models,
      source: boundary.managedModels ? "managed_account" : "local",
    };
  });
});

describe("session callable model response", () => {
  it("returns an actionable balance error without leaking native details", async () => {
    boundary.listCatalog.mockRejectedValueOnce(new Error('managed_core_insufficient_balance'));
    const response = await boundary.get!({ request: new Request('http://localhost/api/models/callable') });
    expect(response.status).toBe(402);
    expect(response.headers.get('cache-control')).toBe('private, no-store');
    expect(await response.json()).toEqual({ error: 'Insufficient credits.', code: 'insufficient_credits' });
  });

  it("publishes the local virtual router without mislabeling it as session BYOK", async () => {
    const response = await boundary.get!({
      request: new Request("http://localhost/api/models/callable"),
    });
    const body = await response.json();
    expect(body).toMatchObject({
      source: "local",
      workspace_id: "workspace-1",
    });
    expect(body.catalog_contract).toMatchObject({
      count: {
        basis: "workspace_eligible_catalog",
        filters_applied: expect.arrayContaining([
          "workspace_byok_credential_scope",
          "exact_model_id_deduplication",
        ]),
        input_rows_basis:
          "after_source_eligibility_before_exact_model_id_deduplication",
        returned: body.data.length,
        input_rows: body.data.length,
        rows_deduplicated: 0,
      },
      tier: "eligible",
    });
    expect(body.catalog_contract.count.filters_applied).not.toContain(
      "gateway_api_key_allowed_models",
    );
    expect(body.catalog_contract.observed_at).toBe(
      body.data[0].catalog_evidence.eligible.observed_at,
    );
    expect(body.data).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          catalog_evidence: {
            discovered: expect.objectContaining({
              source: "gateway_static_registry",
            }),
            eligible: expect.objectContaining({
              source: "gateway_static_registry",
            }),
            live_verified: null,
            scope: { kind: "workspace", workspace_id: "workspace-1" },
            tier: "eligible",
          },
        }),
      ]),
    );
    expect(body.data).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: "gateway/auto", provider: "gateway" }),
      ]),
    );
    expect(() => parseCallableModelCatalogSnapshot(body)).not.toThrow();
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(response.headers.get("x-model-catalog-tier")).toBe("eligible");
    expect(response.headers.get("x-model-live-verification")).toBe("unknown");
    expect(boundary.firstPartyKeyHash).toHaveBeenCalledWith(
      "user-1",
      "workspace-1",
    );
    expect(boundary.listCatalog).toHaveBeenCalledWith(
      expect.objectContaining({ workspaceId: "workspace-1" }),
      { sourcePolicy: "legacy_full" },
    );
  });

  it("labels account-scoped native inventory as managed instead of static", async () => {
    vi.stubEnv("SUB2API_MANAGED_ENABLED", "true");
    vi.stubEnv("SUB2API_MANAGED_ENVIRONMENT", "test");
    vi.stubEnv("SUB2API_MANAGED_INSTANCE_ID", "sandbox-catalog");
    vi.stubEnv("SUB2API_MANAGED_API_BASE_URL", "http://127.0.0.1:8091/api/v1");
    vi.stubEnv("SUB2API_MANAGED_ADMIN_KEY", "test-admin-key");
    vi.stubEnv(
      "SUB2API_MANAGED_SECRET",
      "test-secret-with-at-least-thirty-two-characters",
    );
    vi.stubEnv("SUB2API_MANAGED_GROUP_ID", "2");
    vi.stubEnv("SUB2API_MANAGED_MAX_REQUEST_COST_MICRO_USD", "1000000");
    vi.stubEnv("SUB2API_MANAGED_SANDBOX", "isolated");
    boundary.managedModels = [
      {
        ...gatewayModels[0],
        catalogObservedAt: "2026-09-21T00:00:00.000Z",
      },
    ];

    const response = await boundary.get!({
      request: new Request("http://localhost/api/models/callable"),
    });
    const body = await response.json();

    expect(body.source).toBe("managed_account");
    expect(body.data).toHaveLength(1);
    expect(body.data[0].catalog_evidence).toMatchObject({
      discovered: { source: "sub2api_user_catalog" },
      eligible: { source: "sub2api_user_catalog" },
      scope: { kind: "workspace", workspace_id: "workspace-1" },
    });
  });

  it("does not expose another workspace catalog to the signed-in user", async () => {
    const response = await boundary.get!({
      request: new Request(
        "http://localhost/api/models/callable?workspace_id=workspace-2",
      ),
    });
    expect(response.status).toBe(404);
    expect(boundary.resolveWorkspace).toHaveBeenCalledWith(
      "user-1",
      "workspace-2",
    );

    boundary.sessionUserId = "user-2";
    const ownerResponse = await boundary.get!({
      request: new Request(
        "http://localhost/api/models/callable?workspace_id=workspace-2",
      ),
    });
    expect(ownerResponse.status).toBe(200);
    await expect(ownerResponse.json()).resolves.toMatchObject({
      workspace_id: "workspace-2",
    });
  });

  it("keeps an explicitly requested developer workspace closed while the role flag is off", async () => {
    boundary.resolveWorkspace.mockResolvedValue({
      role: "developer",
      workspaceId: "workspace-developer",
    });

    const response = await boundary.get!({
      request: new Request(
        "http://localhost/api/models/callable?workspace_id=workspace-developer",
      ),
    });

    expect(response.status).toBe(404);
    expect(boundary.ensureFirstPartyKey).not.toHaveBeenCalled();
    expect(boundary.firstPartyKeyHash).not.toHaveBeenCalled();
    expect(boundary.listCatalog).not.toHaveBeenCalled();
  });

  it("excludes Workspace BYOK sources for an enabled developer", async () => {
    vi.stubEnv("WORKSPACE_DEVELOPER_BILLING_ROLES_ENABLED", "true");
    boundary.resolveWorkspace.mockResolvedValue({
      role: "developer",
      workspaceId: "workspace-developer",
    });

    const response = await boundary.get!({
      request: new Request(
        "http://localhost/api/models/callable?workspace_id=workspace-developer",
      ),
    });

    expect(response.status).toBe(200);
    expect(boundary.ensureFirstPartyKey).toHaveBeenCalledWith(
      "workspace-developer",
    );
    expect(boundary.listCatalog).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: "user-1",
        workspaceId: "workspace-developer",
      }),
      { sourcePolicy: "exclude_workspace_byok" },
    );
  });

  it.each([
    ["billing", { role: "billing", workspaceId: "workspace-denied" }],
    ["unknown role", { role: "unknown", workspaceId: "workspace-denied" }],
    ["removed membership", null],
  ])(
    "denies %s before first-party key or catalog side effects",
    async (_label, resolved) => {
      vi.stubEnv("WORKSPACE_DEVELOPER_BILLING_ROLES_ENABLED", "true");
      boundary.resolveWorkspace.mockResolvedValue(resolved);

      const response = await boundary.get!({
        request: new Request(
          "http://localhost/api/models/callable?workspace_id=workspace-denied",
        ),
      });

      expect(response.status).toBe(404);
      expect(await response.json()).toEqual({ error: "Workspace not found." });
      expect(boundary.ensureFirstPartyKey).not.toHaveBeenCalled();
      expect(boundary.firstPartyKeyHash).not.toHaveBeenCalled();
      expect(boundary.listCatalog).not.toHaveBeenCalled();
    },
  );

  it.each(["owner", "member"])(
    "keeps legacy %s callable catalog behavior",
    async (role) => {
      boundary.resolveWorkspace.mockResolvedValue({
        role,
        workspaceId: "workspace-legacy",
      });

      const response = await boundary.get!({
        request: new Request(
          "http://localhost/api/models/callable?workspace_id=workspace-legacy",
        ),
      });

      expect(response.status).toBe(200);
      expect(boundary.listCatalog).toHaveBeenCalledWith(
        expect.objectContaining({ workspaceId: "workspace-legacy" }),
        { sourcePolicy: "legacy_full" },
      );
    },
  );

  it("rejects an explicitly blank workspace instead of using the default", async () => {
    const response = await boundary.get!({
      request: new Request(
        "http://localhost/api/models/callable?workspace_id=%20",
      ),
    });
    expect(response.status).toBe(404);
    expect(boundary.resolveWorkspace).not.toHaveBeenCalled();
    expect(boundary.firstPartyKeyHash).not.toHaveBeenCalled();
  });
});
