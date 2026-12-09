import { beforeEach, describe, expect, it, vi } from "vitest";

type Handler = (input: { request: Request }) => Promise<Response>;

const boundary = vi.hoisted(() => ({
  deleteRoom: vi.fn(),
  handlers: undefined as
    | undefined
    | { DELETE: Handler; GET: Handler; POST: Handler },
  listRooms: vi.fn(),
  syncRooms: vi.fn(),
}));

vi.mock("@tanstack/react-router", () => ({
  createFileRoute:
    () =>
    (options: {
      server: { handlers: { DELETE: Handler; GET: Handler; POST: Handler } };
    }) => {
      boundary.handlers = options.server.handlers;
      return options;
    },
}));

vi.mock("#/lib/chat-rooms.server", () => ({
  deleteChatRoomForRequest: boundary.deleteRoom,
  listChatRoomsForRequest: boundary.listRooms,
  syncChatRoomsForRequest: boundary.syncRooms,
}));

await import("./rooms");

beforeEach(() => {
  vi.clearAllMocks();
  boundary.deleteRoom.mockResolvedValue({ deleted: true, id: "room-1" });
  boundary.listRooms.mockResolvedValue({ data: [], object: "list" });
  boundary.syncRooms.mockResolvedValue({ synced: true });
});

describe("Chat rooms HTTP boundary", () => {
  it.each(["POST", "DELETE"] as const)(
    "rejects cross-origin %s before parsing or storage access",
    async (method) => {
      const response = await boundary.handlers![method]({
        request: request(method, "{broken", "https://evil.example"),
      });

      expect(response.status).toBe(403);
      expect(await response.json()).toEqual({
        code: "invalid_origin",
        error: "Mutation requests must come from the same origin.",
      });
      expect(boundary.syncRooms).not.toHaveBeenCalled();
      expect(boundary.deleteRoom).not.toHaveBeenCalled();
      expectPrivate(response);
    },
  );

  it("passes same-origin POST and DELETE requests to storage", async () => {
    const post = await boundary.handlers!.POST({
      request: request("POST", JSON.stringify({ rooms: [] })),
    });
    const deletion = await boundary.handlers!.DELETE({
      request: request("DELETE", JSON.stringify({ id: "room-1" })),
    });

    expect(post.status).toBe(200);
    expect(deletion.status).toBe(200);
    expect(boundary.syncRooms).toHaveBeenCalledWith(
      { rooms: [] },
      { workspaceId: undefined },
    );
    expect(boundary.deleteRoom).toHaveBeenCalledWith(
      { id: "room-1" },
      { workspaceId: undefined },
    );
    expectPrivate(post);
    expectPrivate(deletion);
  });

  it("passes a scoped delete-all request through without weakening private headers", async () => {
    boundary.deleteRoom.mockResolvedValueOnce({
      deleted_count: 3,
      object: "chat_room_delete_all_receipt",
    });

    const response = await boundary.handlers!.DELETE({
      request: new Request(
        "https://gateway.example/api/chat/rooms?workspace_id=workspace-1",
        {
          body: JSON.stringify({ all: true }),
          headers: {
            "content-type": "application/json",
            origin: "https://gateway.example",
          },
          method: "DELETE",
        },
      ),
    });

    expect(boundary.deleteRoom).toHaveBeenCalledWith(
      { all: true },
      { workspaceId: "workspace-1" },
    );
    expect(await response.json()).toEqual({
      deleted_count: 3,
      object: "chat_room_delete_all_receipt",
    });
    expectPrivate(response);
  });

  it("marks successful GET responses private and cookie-varying", async () => {
    const response = await boundary.handlers!.GET({ request: request("GET") });

    expect(response.status).toBe(200);
    expect(boundary.listRooms).toHaveBeenCalledWith({ workspaceId: undefined });
    expectPrivate(response);
  });

  it("marks validation, downstream, and unavailable errors private", async () => {
    const invalidJson = await boundary.handlers!.POST({
      request: request("POST", "{broken"),
    });
    expect(invalidJson.status).toBe(400);
    expectPrivate(invalidJson);

    boundary.listRooms.mockResolvedValueOnce(
      Response.json(
        { code: "unauthorized", error: "Unauthorized" },
        { status: 401 },
      ),
    );
    const downstream = await boundary.handlers!.GET({
      request: request("GET"),
    });
    expect(downstream.status).toBe(401);
    expectPrivate(downstream);

    boundary.listRooms.mockRejectedValueOnce(new Error("storage unavailable"));
    const unavailable = await boundary.handlers!.GET({
      request: request("GET"),
    });
    expect(unavailable.status).toBe(503);
    expectPrivate(unavailable);
  });
});

function request(
  method: string,
  body?: string,
  origin = "https://gateway.example",
) {
  return new Request("https://gateway.example/api/chat/rooms", {
    body,
    headers: {
      ...(body === undefined ? {} : { "content-type": "application/json" }),
      ...(method === "GET" ? {} : { origin }),
    },
    method,
  });
}

function expectPrivate(response: Response) {
  expect(response.headers.get("cache-control")).toBe("private, no-store");
  expect(response.headers.get("vary")).toBe("Cookie");
}
