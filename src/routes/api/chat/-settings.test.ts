import { beforeEach, describe, expect, it, vi } from "vitest";

type Handler = (input: { request: Request }) => Promise<Response>;

const boundary = vi.hoisted(() => ({
  handlers: undefined as undefined | { GET: Handler; PUT: Handler },
  parsePatch: vi.fn(),
  readSession: vi.fn(),
  readSettings: vi.fn(),
  updateSettings: vi.fn(),
}));

vi.mock("@tanstack/react-router", () => ({
  createFileRoute:
    () =>
    (options: { server: { handlers: { GET: Handler; PUT: Handler } } }) => {
      boundary.handlers = options.server.handlers;
      return options;
    },
}));

vi.mock("#/lib/session.server", () => ({
  readCurrentSession: boundary.readSession,
}));

vi.mock("#/lib/chat-runtime-settings.server", () => ({
  parseChatRuntimeSettingsPatch: boundary.parsePatch,
  readChatRuntimeSettingsForUser: boundary.readSettings,
  updateChatRuntimeSettingsForUser: boundary.updateSettings,
}));

await import("./settings");

const settings = {
  chat_memory: {
    cross_room_recall: false,
    enabled: true,
    max_context_messages: 8,
    max_stored_messages_per_room: 80,
    persisted_room_history: true,
  },
  object: "chat.runtime_settings",
  scope: {
    can_write: true,
    id: "workspace-1",
    role: "admin",
    type: "workspace",
  },
  server_tools: { data: [], object: "chat.server_tool_setting_list" },
};

beforeEach(() => {
  vi.clearAllMocks();
  boundary.readSession.mockResolvedValue({ user: { id: "user-1" } });
  boundary.readSettings.mockResolvedValue(settings);
  boundary.parsePatch.mockReturnValue({
    ok: true,
    patch: { memoryEnabled: false },
  });
  boundary.updateSettings.mockResolvedValue(settings);
});

describe("Chat runtime settings route contract", () => {
  it("returns the existing 404 envelope when an authenticated GET cannot read the workspace", async () => {
    boundary.readSettings.mockResolvedValueOnce(null);

    const response = await boundary.handlers!.GET({
      request: request("GET", undefined, "workspace-denied"),
    });

    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({
      code: "invalid_request",
      error: "Workspace not found.",
    });
    expect(boundary.readSettings).toHaveBeenCalledWith(
      "user-1",
      "workspace-denied",
    );
  });

  it.each([
    ["forbidden", 403, "Only workspace admins can update Chat settings."],
    ["not_found", 404, "Workspace not found."],
  ] as const)(
    "keeps PUT %s distinct from the other authorization outcome",
    async (error, status, message) => {
      boundary.updateSettings.mockResolvedValueOnce({ error });

      const response = await boundary.handlers!.PUT({
        request: request(
          "PUT",
          JSON.stringify({ chat_memory: { enabled: false } }),
          "workspace-1",
        ),
      });

      expect(response.status).toBe(status);
      expect(await response.json()).toEqual({
        code: "invalid_request",
        error: message,
      });
      expect(boundary.updateSettings).toHaveBeenCalledWith(
        "user-1",
        "workspace-1",
        { memoryEnabled: false },
      );
    },
  );

  it("returns 400 for malformed input without calling the update boundary", async () => {
    boundary.parsePatch.mockReturnValueOnce({
      message: "chat_memory.enabled must be a boolean.",
      ok: false,
    });

    const response = await boundary.handlers!.PUT({
      request: request(
        "PUT",
        JSON.stringify({ chat_memory: { enabled: "yes" } }),
        "workspace-1",
      ),
    });

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({
      code: "invalid_request",
      error: "chat_memory.enabled must be a boolean.",
    });
    expect(boundary.updateSettings).not.toHaveBeenCalled();
  });

  it.each(["GET", "PUT"] as const)(
    "keeps successful %s responses unchanged",
    async (method) => {
      const response = await boundary.handlers![method]({
        request: request(
          method,
          method === "PUT"
            ? JSON.stringify({ chat_memory: { enabled: false } })
            : undefined,
          "workspace-1",
        ),
      });

      expect(response.status).toBe(200);
      expect(await response.json()).toEqual(settings);
      expect(response.headers.get("cache-control")).toBe("no-store");
    },
  );

  it.each(["developer", "billing"])(
    "does not widen the %s role at the route boundary",
    async () => {
      boundary.readSettings.mockResolvedValueOnce(null);

      const response = await boundary.handlers!.GET({
        request: request("GET", undefined, "workspace-1"),
      });

      expect(response.status).toBe(404);
      expect(boundary.readSettings).toHaveBeenCalledTimes(1);
      expect(boundary.readSettings).toHaveBeenCalledWith(
        "user-1",
        "workspace-1",
      );
    },
  );
});

function request(method: "GET" | "PUT", body?: string, workspaceId?: string) {
  const url = new URL("https://gateway.example/api/chat/settings");
  if (workspaceId !== undefined) {
    url.searchParams.set("workspace_id", workspaceId);
  }
  return new Request(url, {
    body,
    headers: {
      ...(body === undefined ? {} : { "content-type": "application/json" }),
      ...(method === "PUT" ? { origin: url.origin } : {}),
    },
    method,
  });
}
