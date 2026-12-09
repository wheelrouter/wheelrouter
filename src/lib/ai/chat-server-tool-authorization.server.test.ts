import { afterEach, describe, expect, it, vi } from "vitest";

import { handleChatCompletionsApiPost } from "#/lib/ai/chat-completions-api.server";

const originalFetch = globalThis.fetch;

afterEach(() => {
  globalThis.fetch = originalFetch;
  vi.restoreAllMocks();
});

describe("chat server-tool fresh authorization", () => {
  it("fails closed before tool network work when the exact key is no longer authorized", async () => {
    const authorizeBeforeServerToolWork = vi.fn().mockResolvedValue(false);
    const fetch = vi.fn<typeof globalThis.fetch>();
    globalThis.fetch = fetch;

    const response = await handleChatCompletionsApiPost(
      new Request("https://gateway.test/v1/chat/completions", {
        body: JSON.stringify({
          messages: [
            { content: "Read https://example.com/status", role: "user" },
          ],
          model: "openai/gpt-4.1-mini",
          tools: [{ type: "openrouter:web_fetch" }],
        }),
        headers: { "content-type": "application/json" },
        method: "POST",
      }),
      {
        authenticated: {
          allowedModels: [],
          apiKeyHash: "hash-1",
          apiKeyId: "key-1",
          apiKeyName: "Developer key",
          budgetResetInterval: "monthly",
          canManageKeys: false,
          creatorUserId: "developer-1",
          expiresAt: null,
          includeByokUsageInLimits: true,
          lastUsedAt: null,
          monthlyBudgetMicroUsd: null,
          requestsPerMinute: null,
          userId: "workspace-owner",
          workspaceId: "workspace-1",
        },
        authorizeBeforeServerToolWork,
      },
    );

    expect(response.status).toBe(403);
    await expect(response.json()).resolves.toMatchObject({
      error: {
        code: "api_key_no_longer_authorized",
        type: "authentication_error",
      },
    });
    expect(authorizeBeforeServerToolWork).toHaveBeenCalledWith({
      apiKeyId: "key-1",
      creatorUserId: "developer-1",
      workspaceId: "workspace-1",
    });
    expect(fetch).not.toHaveBeenCalled();
  });

  it("fails closed before Workspace BYOK catalog credentials or network work", async () => {
    const authorizeBeforeCatalogExternalWork = vi
      .fn()
      .mockResolvedValue("deny");
    const fetch = vi.fn<typeof globalThis.fetch>();
    globalThis.fetch = fetch;

    const response = await handleChatCompletionsApiPost(
      new Request("https://gateway.test/v1/chat/completions", {
        body: JSON.stringify({
          messages: [{ content: "hello", role: "user" }],
          model: "openai/gpt-4.1-mini",
        }),
        headers: { "content-type": "application/json" },
        method: "POST",
      }),
      {
        authenticated: {
          allowedModels: [],
          apiKeyHash: "hash-1",
          apiKeyId: "key-1",
          apiKeyName: "Workspace key",
          budgetResetInterval: "monthly",
          canManageKeys: false,
          creatorUserId: "member-1",
          expiresAt: null,
          includeByokUsageInLimits: true,
          lastUsedAt: null,
          monthlyBudgetMicroUsd: null,
          requestsPerMinute: null,
          userId: "workspace-owner",
          workspaceId: "workspace-1",
        },
        authorizeBeforeCatalogExternalWork,
      },
    );

    expect(response.status).toBe(403);
    await expect(response.json()).resolves.toMatchObject({
      error: {
        code: "api_key_no_longer_authorized",
        type: "authentication_error",
      },
    });
    expect(authorizeBeforeCatalogExternalWork).toHaveBeenCalledWith(
      "workspace_byok",
    );
    expect(fetch).not.toHaveBeenCalled();
  });
});
