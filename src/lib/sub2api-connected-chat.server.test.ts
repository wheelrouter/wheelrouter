import { beforeEach, describe, expect, it, vi } from "vitest";

const serverToolProbe = vi.hoisted(() => ({
  onPrepare: undefined as (() => void) | undefined,
  prepare: vi.fn(),
}));

vi.mock("#/lib/ai/server-tools", async (importOriginal) => {
  const actual = await importOriginal<typeof import("#/lib/ai/server-tools")>();
  return {
    ...actual,
    prepareChatServerTools: async (
      ...args: Parameters<typeof actual.prepareChatServerTools>
    ) => {
      serverToolProbe.prepare();
      serverToolProbe.onPrepare?.();
      return actual.prepareChatServerTools(...args);
    },
  };
});

import { tryHandleConnectedSub2ApiChatRequest } from "./sub2api-connected-chat.server";

function request(body: unknown) {
  return new Request("http://localhost:3000/api/chat/completions", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      cookie: "agw_core_session=encrypted",
    },
    body: JSON.stringify(body),
  });
}

const authorizeBeforeConnectedWork = vi.fn(async () => undefined);

describe("connected sub2api Chat", () => {
  beforeEach(() => {
    authorizeBeforeConnectedWork.mockClear();
    serverToolProbe.prepare.mockClear();
    serverToolProbe.onPrepare = undefined;
  });

  it("dispatches a linked user request with the private core key and upstream model", async () => {
    const fetchMock = vi.fn<typeof fetch>(async () =>
      Response.json({
        choices: [{ message: { content: "hello", role: "assistant" } }],
        id: "chatcmpl_core",
        object: "chat.completion",
        usage: { completion_tokens: 1, prompt_tokens: 1, total_tokens: 2 },
      }),
    );

    const response = await tryHandleConnectedSub2ApiChatRequest(
      request({
        messages: [{ content: "hi", role: "user" }],
        model: "openai/gpt-4.1-mini",
      }),
      {
        authorizeBeforeConnectedWork,
        env: { SUB2API_CONNECTED_CHAT_ENABLED: "true" },
        fetch: fetchMock,
        resolveCredential: async () => ({
          ok: true,
          credential: {
            apiKey: "sk-private-preview",
            coreUserId: 41,
            groupId: 7,
            id: "sub2api:91",
            label: "WheelRouter · OpenAI default",
            provider: "openai",
          },
        }),
      },
    );

    expect(response?.status).toBe(200);
    expect(fetchMock).toHaveBeenCalledWith(
      "http://127.0.0.1:8088/v1/chat/completions",
      expect.objectContaining({
        headers: {
          authorization: "Bearer sk-private-preview",
          "content-type": "application/json",
        },
        method: "POST",
        redirect: "error",
      }),
    );
    const init = fetchMock.mock.calls[0]?.[1];
    expect(JSON.parse(String(init?.body))).toMatchObject({
      model: "gpt-4.1-mini",
    });
    expect(response?.headers.get("x-gateway-core")).toBe("sub2api-user");
    expect(JSON.stringify(await response?.clone().json())).not.toContain(
      "sk-private-preview",
    );
  });

  it("executes Datetime locally instead of leaking the server tool upstream", async () => {
    const fetchMock = vi.fn<typeof fetch>(async () =>
      Response.json({
        choices: [{ message: { content: "today", role: "assistant" } }],
        id: "chatcmpl_datetime",
        object: "chat.completion",
        usage: { completion_tokens: 1, prompt_tokens: 8, total_tokens: 9 },
      }),
    );
    const response = await tryHandleConnectedSub2ApiChatRequest(
      request({
        messages: [{ content: "What date is it?", role: "user" }],
        model: "openai/gpt-4.1-mini",
        tools: [{ type: "openrouter:datetime" }],
      }),
      {
        authorizeBeforeConnectedWork,
        env: { SUB2API_CONNECTED_CHAT_ENABLED: "true" },
        fetch: fetchMock,
        resolveCredential: async () => ({
          ok: true,
          credential: {
            apiKey: "sk-private-preview",
            coreUserId: 41,
            groupId: 7,
            id: "sub2api:91",
            label: "WheelRouter · OpenAI default",
            provider: "openai",
          },
        }),
      },
    );

    const init = fetchMock.mock.calls[0]?.[1];
    const forwarded = JSON.parse(String(init?.body)) as {
      messages: Array<{ content: string; role: string }>;
      tools?: unknown;
    };
    expect(forwarded.tools).toBeUndefined();
    expect(forwarded.messages[0]).toMatchObject({
      content: expect.stringContaining("openrouter:datetime"),
      role: "system",
    });
    expect(response?.headers.get("x-gateway-server-tools")).toBe(
      "openrouter:datetime",
    );
  });

  it("does not inspect credentials or dispatch until connected Chat is explicitly enabled", async () => {
    const fetchMock = vi.fn<typeof fetch>();
    const resolveCredential = vi.fn();

    const response = await tryHandleConnectedSub2ApiChatRequest(
      request({
        messages: [{ content: "hi", role: "user" }],
        model: "openai/gpt-4.1-mini",
      }),
      {
        authorizeBeforeConnectedWork,
        env: {},
        fetch: fetchMock,
        resolveCredential,
      },
    );

    expect(response).toBeNull();
    expect(authorizeBeforeConnectedWork).not.toHaveBeenCalled();
    expect(resolveCredential).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(serverToolProbe.prepare).not.toHaveBeenCalled();
  });

  it("fails closed before connected work when the authorization guard is missing", async () => {
    const fetchMock = vi.fn<typeof fetch>();
    const resolveCredential = vi.fn();

    const response = await tryHandleConnectedSub2ApiChatRequest(
      request({
        messages: [{ content: "hi", role: "user" }],
        model: "openai/gpt-4.1-mini",
        tools: [{ type: "openrouter:datetime" }],
      }),
      {
        env: { SUB2API_CONNECTED_CHAT_ENABLED: "true" },
        fetch: fetchMock,
        resolveCredential,
      },
    );

    expect(response?.status).toBe(503);
    await expect(response?.clone().json()).resolves.toMatchObject({
      error: { code: "connected_authorization_not_configured" },
    });
    expect(resolveCredential).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(serverToolProbe.prepare).not.toHaveBeenCalled();
  });

  it("runs authorization before tools, credential loading, and connected dispatch", async () => {
    const order: string[] = [];
    const guardError = new Response("not found", { status: 404 });
    const guard = vi.fn(async () => {
      order.push("authorize");
      throw guardError;
    });
    const resolveCredential = vi.fn(async () => {
      order.push("credential");
      return {
        ok: true as const,
        credential: {
          apiKey: "must-not-be-read",
          coreUserId: 41,
          groupId: 7,
          id: "sub2api:91",
          label: "WheelRouter · OpenAI default",
          provider: "openai",
        },
      };
    });
    const fetchMock = vi.fn<typeof fetch>(async () => {
      order.push("dispatch");
      return Response.json({});
    });

    await expect(
      tryHandleConnectedSub2ApiChatRequest(
        request({
          messages: [{ content: "hi", role: "user" }],
          model: "openai/gpt-4.1-mini",
          // A valid executable tool proves authorization is reached before
          // server-tool preparation rather than being bypassed by validation.
          tools: [{ type: "openrouter:datetime" }],
        }),
        {
          authorizeBeforeConnectedWork: guard,
          env: { SUB2API_CONNECTED_CHAT_ENABLED: "true" },
          fetch: fetchMock,
          resolveCredential,
        },
      ),
    ).rejects.toBe(guardError);

    expect(order).toEqual(["authorize"]);
    expect(serverToolProbe.prepare).not.toHaveBeenCalled();
    expect(resolveCredential).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("preserves authorization, tool, credential, then dispatch ordering when allowed", async () => {
    const order: string[] = [];
    const guard = vi.fn(async () => {
      order.push("authorize");
    });
    serverToolProbe.onPrepare = () => order.push("tools");
    const resolveCredential = vi.fn(async () => {
      order.push("credential");
      return {
        ok: true as const,
        credential: {
          apiKey: "sk-private-preview",
          coreUserId: 41,
          groupId: 7,
          id: "sub2api:91",
          label: "WheelRouter · OpenAI default",
          provider: "openai",
        },
      };
    });
    const fetchMock = vi.fn<typeof fetch>(async (_input, init) => {
      const forwarded = JSON.parse(String(init?.body)) as {
        messages: Array<{ content: string; role: string }>;
        tools?: unknown;
      };
      expect(forwarded.tools).toBeUndefined();
      expect(forwarded.messages[0]).toMatchObject({
        content: expect.stringContaining("openrouter:datetime"),
        role: "system",
      });
      order.push("dispatch");
      return Response.json({
        choices: [{ message: { content: "today", role: "assistant" } }],
        id: "chatcmpl_order",
        object: "chat.completion",
      });
    });

    const response = await tryHandleConnectedSub2ApiChatRequest(
      request({
        messages: [{ content: "What date is it?", role: "user" }],
        model: "openai/gpt-4.1-mini",
        tools: [{ type: "openrouter:datetime" }],
      }),
      {
        authorizeBeforeConnectedWork: guard,
        env: { SUB2API_CONNECTED_CHAT_ENABLED: "true" },
        fetch: fetchMock,
        resolveCredential,
      },
    );

    expect(response?.status).toBe(200);
    expect(order).toEqual(["authorize", "tools", "credential", "dispatch"]);
  });

  it("marks a linked-account readiness failure and never falls back to another payer", async () => {
    const fetchMock = vi.fn<typeof fetch>();
    const response = await tryHandleConnectedSub2ApiChatRequest(
      request({
        messages: [{ content: "hi", role: "user" }],
        model: "openai/gpt-4.1-mini",
      }),
      {
        authorizeBeforeConnectedWork,
        env: { SUB2API_CONNECTED_CHAT_ENABLED: "true" },
        fetch: fetchMock,
        resolveCredential: async () => ({
          ok: false,
          response: Response.json(
            { code: "core_group_unavailable", error: "No active group." },
            { status: 409 },
          ),
        }),
      },
    );

    expect(response?.status).toBe(409);
    expect(response?.headers.get("x-gateway-core")).toBe("sub2api-user");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("keeps the existing WheelRouter path when the local user is not connected", async () => {
    const fetchMock = vi.fn<typeof fetch>();
    const response = await tryHandleConnectedSub2ApiChatRequest(
      request({
        messages: [{ content: "hi", role: "user" }],
        model: "openai/gpt-4.1-mini",
      }),
      {
        authorizeBeforeConnectedWork,
        env: { SUB2API_CONNECTED_CHAT_ENABLED: "true" },
        fetch: fetchMock,
        resolveCredential: async () => ({
          ok: false,
          response: Response.json(
            { code: "core_account_not_connected", error: "Not connected." },
            { status: 409 },
          ),
        }),
      },
    );

    expect(response).toBeNull();
    expect(authorizeBeforeConnectedWork).toHaveBeenCalledOnce();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("rejects an unsafe core inference URL before dispatch", async () => {
    const fetchMock = vi.fn<typeof fetch>();
    const response = await tryHandleConnectedSub2ApiChatRequest(
      request({
        messages: [{ content: "hi", role: "user" }],
        model: "openai/gpt-4.1-mini",
      }),
      {
        authorizeBeforeConnectedWork,
        env: {
          SUB2API_BASE_URL: "http://example.com/v1",
          SUB2API_CONNECTED_CHAT_ENABLED: "true",
        },
        fetch: fetchMock,
        resolveCredential: async () => ({
          ok: true,
          credential: {
            apiKey: "sk-private-preview",
            coreUserId: 41,
            groupId: 7,
            id: "sub2api:91",
            label: "WheelRouter · OpenAI default",
            provider: "openai",
          },
        }),
      },
    );

    expect(response?.status).toBe(503);
    expect(response?.headers.get("x-gateway-core")).toBe("sub2api-user");
    expect(fetchMock).not.toHaveBeenCalled();
  });
});


it("rejects a platform-forbidden model before connected tools, credentials or dispatch", async () => {
  const resolveCredential = vi.fn();
  const fetchMock = vi.fn();
  serverToolProbe.prepare.mockClear();
  const response = await tryHandleConnectedSub2ApiChatRequest(
    request({ model: "openai/gpt-5.6-terra", messages: [{ role: "user", content: "hi" }] }),
    {
      authorizeBeforeConnectedWork,
      env: { SUB2API_CONNECTED_CHAT_ENABLED: "true", PLATFORM_ALLOWED_MODELS: "openai/gpt-4.1-mini" },
      fetch: fetchMock,
      resolveCredential,
    },
  );
  expect(response?.status).toBe(403);
  expect(await response?.json()).toMatchObject({ error: { code: "model_not_allowed" } });
  expect(serverToolProbe.prepare).not.toHaveBeenCalled();
  expect(resolveCredential).not.toHaveBeenCalled();
  expect(fetchMock).not.toHaveBeenCalled();
});
