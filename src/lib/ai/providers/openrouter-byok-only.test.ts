import { readFile } from "node:fs/promises";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  executeChatCompletionRoute: vi.fn(),
  findByokCredentialsForRoute: vi.fn(),
  getDataPolicyForUserId: vi.fn(),
  getProviderOperationalSignals: vi.fn(),
}));

vi.mock("#/lib/byok.server", () => ({
  findByokCredentialsForRoute: mocks.findByokCredentialsForRoute,
}));

vi.mock("#/lib/data-policy.server", () => ({
  getDataPolicyForUserId: mocks.getDataPolicyForUserId,
}));

vi.mock("#/lib/ai/data-policy-routing", () => ({
  applyProviderDataDefaults: (body: Record<string, unknown>) => body,
  dataPolicyToProviderDefaults: () => ({}),
}));

vi.mock("#/lib/usage.server", () => ({
  getProviderOperationalSignals: mocks.getProviderOperationalSignals,
}));

vi.mock("#/lib/routing-policy/provider-routing", () => ({
  explainProviderRouteCandidates: () => [],
  readConfiguredFallbacks: () => [],
  resolveProviderRoutes: ({ model }: { model: GatewayModel }) => [
    { provider: model.provider, upstreamModel: model.upstreamModel },
  ],
}));

vi.mock("#/lib/provider-adapters/chat-completions.server", async (importOriginal) => {
  const actual = await importOriginal<
    typeof import("#/lib/provider-adapters/chat-completions.server")
  >();

  return {
    ...actual,
    executeChatCompletionRoute: mocks.executeChatCompletionRoute,
  };
});

import type { GatewayModel } from "#/lib/ai/models";
import {
  buildByokRouteAttempts,
  buildOpenRouterByokRouteAttempts,
  createChatCompletionForModel,
} from "#/lib/ai/providers/index.server";

const model = {
  billingMode: "external_byok",
  id: "vendor/runtime-model",
  provider: "openrouter",
  upstreamModel: "vendor/runtime-model",
} as GatewayModel;

beforeEach(() => {
  vi.clearAllMocks();
  mocks.getDataPolicyForUserId.mockResolvedValue({});
  mocks.getProviderOperationalSignals.mockResolvedValue({});
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("OpenRouter BYOK-only route attempts", () => {
  it("orders prioritized and fallback credentials without inserting shared capacity", () => {
    const prioritized = credential("prioritized", false);
    const fallback = credential("fallback", true);

    expect(
      buildOpenRouterByokRouteAttempts([fallback, prioritized]),
    ).toEqual([prioritized, fallback]);
    expect(buildOpenRouterByokRouteAttempts([])).toEqual([]);

    // Other direct providers keep their existing shared-capacity seam. This
    // contrast makes a future accidental OpenRouter shared fallback visible.
    expect(buildByokRouteAttempts([prioritized, fallback])).toEqual([
      prioritized,
      null,
      fallback,
    ]);
    expect(
      buildByokRouteAttempts([prioritized, fallback], true),
    ).toEqual([prioritized, fallback]);
    expect(buildByokRouteAttempts([], true)).toEqual([]);
  });

  it("retries only matching BYOK credentials and reports no shared attempt", async () => {
    mocks.findByokCredentialsForRoute.mockResolvedValue([
      credential("primary", false),
      credential("last-resort", true),
    ]);
    mocks.executeChatCompletionRoute
      .mockResolvedValueOnce(Response.json({}, { status: 429 }))
      .mockResolvedValueOnce(Response.json({ ok: true }));

    const response = await createChatCompletionForModel(
      model,
      requestBody(),
      requestContext(),
    );

    expect(mocks.executeChatCompletionRoute).toHaveBeenCalledTimes(2);
    expect(
      mocks.executeChatCompletionRoute.mock.calls.map(
        ([input]) => input.byokCredential?.id ?? "shared",
      ),
    ).toEqual(["primary", "last-resort"]);
    expect(response.headers.get("x-gateway-byok")).toBe("true");
    expect(response.headers.get("x-gateway-byok-credential-id")).toBe(
      "last-resort",
    );
    expect(
      JSON.parse(response.headers.get("x-gateway-route-attempts") ?? "[]"),
    ).toEqual([
      expect.objectContaining({ byok: true, provider: "openrouter", status: 429 }),
      expect.objectContaining({ byok: true, provider: "openrouter", status: 200 }),
    ]);
  });

  it("fails before provider dispatch when no scoped OpenRouter credential exists", async () => {
    mocks.findByokCredentialsForRoute.mockResolvedValue([]);

    const response = await createChatCompletionForModel(
      model,
      requestBody(),
      requestContext(),
    );
    const body = (await response.json()) as { error?: { code?: string } };

    expect(response.status).toBe(400);
    expect(body.error?.code).toBe("openrouter_byok_required");
    expect(mocks.executeChatCompletionRoute).not.toHaveBeenCalled();
    expect(response.headers.get("x-gateway-route-attempts")).toBe("[]");
    expect(response.headers.get("x-gateway-byok")).toBe("false");
  });

  it("requires a user credential for external-BYOK direct provider models", async () => {
    const directModel = {
      billingMode: "external_byok",
      id: "qwen/qwen3.8-2.4t-a95b",
      provider: "qwen",
      upstreamModel: "qwen3.8-2.4t-a95b",
    } as GatewayModel;
    mocks.findByokCredentialsForRoute.mockResolvedValue([]);

    const response = await createChatCompletionForModel(
      directModel,
      requestBodyForModel(directModel),
      requestContext(),
    );
    const body = (await response.json()) as { error?: { code?: string } };

    expect(response.status).toBe(400);
    expect(body.error?.code).toBe("provider_byok_required");
    expect(mocks.executeChatCompletionRoute).not.toHaveBeenCalled();
    expect(response.headers.get("x-gateway-byok")).toBe("false");
  });

  it("does not fall back to the gateway credential for external-BYOK providers", async () => {
    const directModel = {
      billingMode: "external_byok",
      id: "qwen/qwen3.8-2.4t-a95b",
      provider: "qwen",
      upstreamModel: "qwen3.8-2.4t-a95b",
    } as GatewayModel;
    mocks.findByokCredentialsForRoute.mockResolvedValue([
      credential("qwen-user-key", false),
    ]);
    mocks.executeChatCompletionRoute.mockResolvedValue(
      Response.json({}, { status: 401 }),
    );

    const response = await createChatCompletionForModel(
      directModel,
      requestBodyForModel(directModel),
      requestContext(),
    );

    expect(mocks.executeChatCompletionRoute).toHaveBeenCalledTimes(1);
    expect(
      mocks.executeChatCompletionRoute.mock.calls[0]?.[0].byokCredential?.id,
    ).toBe("qwen-user-key");
    expect(response.headers.get("x-gateway-byok")).toBe("true");
  });
});

describe("OpenRouter external-BYOK billing contract", () => {
  it("zeroes paid preauthorization and preserves the no-debit settlement branch", async () => {
    const source = normalizeWhitespace(
      await readFile(
        new URL("../chat-completions-api.server.ts", import.meta.url),
        "utf8",
      ),
    );

    expect(source).toContain(
      'requestedModels.every((model) => model.billingMode === "external_byok")',
    );
    expect(source).toContain(
      "estimatedMaxCostMicroUsd = guaranteedExternalByok ? 0 : estimateMaxRequestedModelCostMicroUsd",
    );
    expect(source).toContain(
      "!guaranteedExternalByok && !quota.allowed && quota.reason",
    );
    expect(source).toContain(
      "(!guaranteedExternalByok || authResult.includeByokUsageInLimits) && spendLimit.budgetMicroUsd !== null",
    );
    expect(source).toContain(
      "!guaranteedExternalByok && workspaceSpendLimit.budgetMicroUsd !== null",
    );
    expect(source).toContain(
      "hasSufficientCredits( authResult.userId, estimatedMaxCostMicroUsd",
    );
    expect(source).toContain(
      "if (!isStreaming && response.ok && costMicroUsd > 0 && !isByok)",
    );
    expect(source).toContain("settleNonStreamingUsageBilling");
  });
});

function credential(id: string, isFallback: boolean) {
  return {
    apiKey: `openrouter-user-key-${id}`,
    id,
    isFallback,
    label: `sk-or-${id}`,
    sortOrder: 0,
  };
}

function requestBody() {
  return requestBodyForModel(model);
}

function requestBodyForModel(model: GatewayModel) {
  return {
    messages: [{ content: "hello", role: "user" }],
    model: model.id,
  };
}

function requestContext() {
  return {
    apiKeyHash: "gateway-key-hash",
    userId: "user-1",
    workspaceId: "workspace-1",
  };
}

function normalizeWhitespace(input: string) {
  return input.replace(/\s+/g, " ").trim();
}
