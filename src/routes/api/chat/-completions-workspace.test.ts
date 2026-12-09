import { beforeEach, describe, expect, it, vi } from "vitest";

const boundary = vi.hoisted(() => ({
  connected: vi.fn(
    async (
      _request: Request,
      _dependencies?: {
        authorizeBeforeConnectedWork?: () => Promise<void>;
      },
    ) => null as Response | null,
  ),
  configure: vi.fn(async (request: Request) => request),
  handle: vi.fn<(request: Request) => Promise<Response>>(async () =>
    Response.json({ ok: true }),
  ),
  materialize: vi.fn(async ({ body }: { body: unknown; workspaceId: string }) => body),
  post: undefined as
    | undefined
    | ((input: { request: Request }) => Promise<Response>),
  provision: vi.fn(async (workspaceId?: string) => ({
    key: `key:${workspaceId ?? "default"}`,
    name: "__first_party_chat__",
    workspaceId: workspaceId ?? "workspace-default",
  })),
  resolveWorkspace: vi.fn(
    async (workspaceId?: string) => workspaceId ?? "workspace-default",
  ),
  authorizeConnected: vi.fn(async (_workspaceId: string) => undefined),
}));

vi.mock("@tanstack/react-router", () => ({
  createFileRoute:
    () =>
    (options: {
      server: {
        handlers: {
          POST: NonNullable<typeof boundary.post>;
        };
      };
    }) => {
      boundary.post = options.server.handlers.POST;
      return options;
    },
}));
vi.mock("#/lib/ai/chat-completions-api.server", () => ({
  handleChatCompletionsApiPost: boundary.handle,
}));
vi.mock("#/lib/sub2api-connected-chat.server", () => ({
  tryHandleConnectedSub2ApiChatRequest: boundary.connected,
}));
vi.mock("#/lib/chat-runtime-settings.server", () => ({
  applyChatRuntimeSettingsToRequestForCurrentUser: boundary.configure,
}));
vi.mock("#/lib/chat/chat-workspace-attachments.server", () => ({
  materializeWorkspaceChatAttachmentsForCurrentUser: boundary.materialize,
  WorkspaceChatAttachmentError: class WorkspaceChatAttachmentError extends Error {
    constructor(readonly code: string, readonly status: number) { super(code) }
  },
}));
vi.mock("#/lib/chat-key.server", () => ({
  ensureFirstPartyChatKeyForCurrentUser: boundary.provision,
  requireFirstPartyChatInferenceForCurrentUser: boundary.authorizeConnected,
  resolveFirstPartyChatWorkspaceForCurrentUser: boundary.resolveWorkspace,
}));

import "#/routes/api/chat/completions";

beforeEach(() => {
  vi.clearAllMocks();
  boundary.configure.mockImplementation(async (request: Request) => request);
  boundary.connected.mockResolvedValue(null);
  boundary.materialize.mockImplementation(async ({ body }) => body);
  boundary.resolveWorkspace.mockImplementation(async (workspaceId?: string) =>
    workspaceId === "other-user-workspace"
      ? Promise.reject(new Response("Workspace not found", { status: 404 }))
      : (workspaceId ?? "workspace-default"),
  );
  boundary.provision.mockImplementation(async (workspaceId?: string) => ({
    key: `key:${workspaceId ?? "default"}`,
    name: "__first_party_chat__",
    workspaceId: workspaceId ?? "workspace-default",
  }));
});

describe("first-party Chat workspace routing", () => {
  it("preserves an explicit native balance rejection during Chat preparation", async () => {
    boundary.configure.mockRejectedValueOnce(new Error('managed_core_insufficient_balance'));
    const response = await boundary.post!({ request: new Request('http://localhost/api/chat/completions', { method: 'POST', body: '{}' }) });
    expect(response.status).toBe(402);
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(await response.json()).toMatchObject({ error: { code: 'insufficient_credits', message: 'Insufficient credits.' } });
    expect(boundary.handle).not.toHaveBeenCalled();
  });

  it("passes the requested workspace through the membership-gated key service", async () => {
    const response = await boundary.post!({
      request: new Request(
        "http://localhost/api/chat/completions?workspace_id=workspace-b",
        { method: "POST", body: "{}" },
      ),
    });
    expect(response.status).toBe(200);
    expect(boundary.provision).toHaveBeenCalledWith("workspace-b");
    expect(boundary.configure).toHaveBeenCalledWith(
      expect.any(Request),
      "workspace-b",
    );
    const forwarded = boundary.handle.mock.calls[0]?.[0] as Request;
    expect(forwarded.headers.get("authorization")).toBe(
      "Bearer key:workspace-b",
    );
  });

  it("uses the linked Sub2API user path without provisioning or charging the local Chat key", async () => {
    boundary.connected.mockResolvedValueOnce(
      Response.json(
        { id: "chatcmpl_core", object: "chat.completion" },
        { headers: { "x-gateway-core": "sub2api-user" } },
      ),
    );
    const request = new Request("http://localhost/api/chat/completions", {
      method: "POST",
      body: JSON.stringify({
        messages: [{ content: "hello", role: "user" }],
        model: "openai/gpt-4.1-mini",
      }),
    });

    const response = await boundary.post!({ request });

    expect(response.headers.get("x-gateway-core")).toBe("sub2api-user");
    expect(boundary.connected).toHaveBeenCalledWith(request, {
      authorizeBeforeConnectedWork: expect.any(Function),
    });
    const authorizeBeforeConnectedWork =
      boundary.connected.mock.calls[0]?.[1]?.authorizeBeforeConnectedWork;
    expect(authorizeBeforeConnectedWork).toBeTypeOf("function");
    await authorizeBeforeConnectedWork!();
    expect(boundary.authorizeConnected).toHaveBeenCalledWith(
      "workspace-default",
    );
    expect(boundary.resolveWorkspace).toHaveBeenCalledWith(undefined);
    expect(boundary.provision).not.toHaveBeenCalled();
    expect(boundary.handle).not.toHaveBeenCalled();
  });

  it("rechecks inference permission before connected Sub2API work", async () => {
    boundary.authorizeConnected.mockRejectedValueOnce(
      new Response("Workspace not found", { status: 404 }),
    );
    boundary.connected.mockImplementationOnce(async (_request, dependencies) => {
      await dependencies?.authorizeBeforeConnectedWork?.();
      return Response.json({ id: "must-not-dispatch" });
    });

    const response = await boundary.post!({
      request: new Request("http://localhost/api/chat/completions", {
        body: JSON.stringify({
          messages: [{ content: "hello", role: "user" }],
          model: "openai/gpt-4.1-mini",
        }),
        method: "POST",
      }),
    });

    expect(response.status).toBe(404);
    expect(boundary.authorizeConnected).toHaveBeenCalledWith(
      "workspace-default",
    );
    expect(boundary.provision).not.toHaveBeenCalled();
    expect(boundary.handle).not.toHaveBeenCalled();
  });

  it("does not dispatch when another user workspace is rejected", async () => {
    boundary.provision.mockRejectedValueOnce(
      new Response("Workspace not found", { status: 404 }),
    );
    const response = await boundary.post!({
      request: new Request(
        "http://localhost/api/chat/completions?workspace_id=other-user-workspace",
        { method: "POST", body: "{}" },
      ),
    });
    expect(response.status).toBe(404);
    expect(boundary.resolveWorkspace).toHaveBeenCalledWith(
      "other-user-workspace",
    );
    expect(boundary.provision).not.toHaveBeenCalled();
    expect(boundary.connected).not.toHaveBeenCalled();
    expect(boundary.handle).not.toHaveBeenCalled();
  });

  it("rejects an explicitly blank workspace without provisioning the default key", async () => {
    boundary.connected.mockResolvedValueOnce(
      Response.json({ id: "must-not-dispatch" }),
    );
    const response = await boundary.post!({
      request: new Request(
        "http://localhost/api/chat/completions?workspace_id=%20",
        { method: "POST", body: "{}" },
      ),
    });
    expect(response.status).toBe(404);
    expect(boundary.provision).not.toHaveBeenCalled();
    expect(boundary.connected).not.toHaveBeenCalled();
    expect(boundary.handle).not.toHaveBeenCalled();
  });

  it("materializes authenticated workspace file references before dispatch", async () => {
    const response = await boundary.post!({
      request: new Request(
        "http://localhost/api/chat/completions?workspace_id=workspace-b",
        {
          method: "POST",
          body: JSON.stringify({
            messages: [{
              content: [{
                file: {
                  file_id: "file-1",
                  wheelrouter_key_id: "key-1",
                  wheelrouter_source: "workspace",
                },
                type: "file",
              }],
              role: "user",
            }],
            model: "openai/gpt-4.1-mini",
          }),
        },
      ),
    });

    expect(response.status).toBe(200);
    expect(boundary.materialize).toHaveBeenCalledWith(expect.objectContaining({
      workspaceId: "workspace-b",
    }));
  });
});
