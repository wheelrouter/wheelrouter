// @vitest-environment jsdom
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { StrictMode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  chatGuestModelHandoffStorageKey,
  chatGuestRoomsStorageKey,
  chatRoomsLegacyQuarantineKey,
  chatRoomsStorageKey,
  chatRoomsStorageKeyForScope,
  type ChatRoom,
  useChatRooms,
} from "#/lib/chat/use-chat-rooms";

const session = vi.hoisted(() => ({
  data: { user: { id: "user-a" } } as { user: { id: string } } | null,
  isPending: false,
}));

vi.mock("#/lib/auth-client", () => ({
  authClient: { useSession: () => session },
}));

const t = (key: string) => key;
const room = (id: string, modelId = "vendor/model") => ({
  id,
  messages: [],
  modelIds: [modelId],
  title: id,
  updatedAt: "2026-09-10T00:00:00.000Z",
});

beforeEach(() => {
  const values = new Map<string, string>();
  const localStorage = {
    clear: vi.fn(() => values.clear()),
    getItem: vi.fn((key: string) => values.get(key) ?? null),
    removeItem: vi.fn((key: string) => values.delete(key)),
    setItem: vi.fn((key: string, value: string) => values.set(key, value)),
  };
  vi.stubGlobal("localStorage", localStorage);
  Object.defineProperty(window, "localStorage", {
    configurable: true,
    value: localStorage,
  });
  session.data = { user: { id: "user-a" } };
  session.isPending = false;
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue(new Response(null, { status: 401 })),
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("Workspace-scoped Chat rooms", () => {
  it("uses the current callable default for new rooms without changing saved selections", async () => {
    const key = chatRoomsStorageKeyForScope("user-a", "workspace-a");
    window.localStorage.setItem(key, JSON.stringify([room("saved-room", "openai/gpt-4.1-mini")]));
    const { result } = renderHook(() => useChatRooms({
      dashboardHandoff: null, t, workspaceId: "workspace-a",
      defaultModelId: "openai/gpt-6.1-sol",
    }));
    await waitFor(() => expect(result.current.activeRoom?.id).toBe("saved-room"));
    act(() => result.current.createRoom());
    expect(result.current.activeRoom?.modelIds).toEqual(["openai/gpt-6.1-sol"]);
    expect(result.current.rooms.find(room => room.id === "saved-room")?.modelIds).toEqual(["openai/gpt-4.1-mini"]);
  });
  it("duplicates the active room with independent identity and retained content", async () => {
    const key = chatRoomsStorageKeyForScope("user-a", "workspace-a");
    const source: ChatRoom = {
      ...room("source-room"),
      messages: [
        {
          content: "Retained conversation",
          createdAt: "2026-09-10T00:00:00.000Z",
          id: "message-1",
          role: "user",
          status: "sent",
        },
      ],
      modelInstances: [{ id: "instance-1", modelId: "vendor/model" }],
      title: "Research",
    };
    window.localStorage.setItem(key, JSON.stringify([source]));
    const { result } = renderHook(() =>
      useChatRooms({ dashboardHandoff: null, t, workspaceId: "workspace-a" }),
    );
    await waitFor(() => expect(result.current.activeRoom?.id).toBe(source.id));

    act(() => result.current.duplicateActiveRoom());

    expect(result.current.rooms).toHaveLength(2);
    expect(result.current.activeRoom).toMatchObject({
      messages: source.messages,
      modelIds: source.modelIds,
      modelInstances: source.modelInstances,
      title: "Research · 2",
    });
    expect(result.current.activeRoom?.id).not.toBe(source.id);
    expect(result.current.activeRoom?.messages).not.toBe(source.messages);
    expect(result.current.activeRoom?.modelIds).not.toBe(source.modelIds);
    await waitFor(() =>
      expect(JSON.parse(window.localStorage.getItem(key) ?? "[]")).toHaveLength(
        2,
      ),
    );
  });

  it("clears models and messages independently through account sync", async () => {
    const source: ChatRoom = {
      ...room("source-room"),
      messages: [
        {
          content: "Keep or clear independently",
          createdAt: "2026-09-10T00:00:00.000Z",
          id: "message-1",
          role: "user",
        },
      ],
      modelInstances: [{ id: "vendor/model", modelId: "vendor/model" }],
    };
    let serverRooms = [source];
    window.localStorage.setItem(
      chatRoomsStorageKeyForScope("user-a", "workspace-a"),
      JSON.stringify(serverRooms),
    );
    vi.mocked(fetch).mockImplementation(async (_url, init) => {
      if (init?.method === "POST") {
        serverRooms = (JSON.parse(String(init.body)) as { rooms: ChatRoom[] })
          .rooms;
      }
      return Response.json({
        rooms: serverRooms,
        summary: { synced_rooms: serverRooms.length },
      });
    });
    const { result } = renderHook(() =>
      useChatRooms({ dashboardHandoff: null, t, workspaceId: "workspace-a" }),
    );
    await waitFor(() => expect(result.current.activeRoom?.id).toBe(source.id));

    act(() => result.current.clearActiveRoomModels());
    expect(result.current.activeRoom).toMatchObject({
      messages: source.messages,
      modelIds: [],
      modelInstances: [],
    });
    await waitFor(() => expect(serverRooms[0].modelIds).toEqual([]), {
      timeout: 2_000,
    });

    act(() => result.current.addModelToRoom("vendor/new-model"));
    act(() => result.current.clearActiveRoomMessages());
    expect(result.current.activeRoom).toMatchObject({
      messages: [],
      modelIds: ["vendor/new-model"],
    });
    await waitFor(() => expect(serverRooms[0].messages).toEqual([]), {
      timeout: 2_000,
    });
  });

  it("persists guest room actions locally without server requests", async () => {
    session.data = null;
    const { result } = renderHook(() =>
      useChatRooms({ dashboardHandoff: null, t }),
    );
    await waitFor(() => expect(result.current.activeRoom).toBeDefined());
    act(() =>
      result.current.appendMessages(result.current.activeRoom!.id, [
        {
          content: "Guest conversation",
          createdAt: "2026-09-10T00:00:00.000Z",
          id: "guest-message",
          role: "user",
        },
      ]),
    );
    act(() => result.current.duplicateActiveRoom());
    expect(result.current.rooms).toHaveLength(2);
    act(() => result.current.clearActiveRoomModels());
    expect(result.current.activeRoom).toMatchObject({
      messages: [{ content: "Guest conversation" }],
      modelIds: [],
    });
    act(() => result.current.clearActiveRoomMessages());
    expect(result.current.activeRoom).toMatchObject({
      messages: [],
      modelIds: [],
    });
    await waitFor(() =>
      expect(
        JSON.parse(
          window.localStorage.getItem(chatGuestRoomsStorageKey) ?? "[]",
        ),
      ).toHaveLength(2),
    );
    expect(fetch).not.toHaveBeenCalled();
  });

  it("keeps new room changes in memory while history saving is disabled", async () => {
    const key = chatRoomsStorageKeyForScope("user-a", "workspace-a");
    window.localStorage.setItem(key, JSON.stringify([room("saved-room")]));
    vi.mocked(window.localStorage.setItem).mockClear();
    const { result } = renderHook(() =>
      useChatRooms({
        dashboardHandoff: null,
        historySavingEnabled: false,
        t,
        workspaceId: "workspace-a",
      }),
    );
    await waitFor(() =>
      expect(result.current.activeRoom?.id).toBe("saved-room"),
    );
    vi.mocked(fetch).mockClear();

    act(() =>
      result.current.appendMessages("saved-room", [
        {
          content: "Session-only message",
          createdAt: "2026-09-24T00:00:00.000Z",
          id: "session-message",
          role: "user",
        },
      ]),
    );
    act(() => result.current.createRoom());

    expect(result.current.rooms).toHaveLength(2);
    expect(result.current.roomSyncStatus).toBe("chat.roomSyncSessionOnly");
    expect(window.localStorage.setItem).not.toHaveBeenCalled();
    expect(fetch).not.toHaveBeenCalled();
    expect(JSON.parse(window.localStorage.getItem(key) ?? "[]")).toEqual([
      room("saved-room"),
    ]);
  });

  it("does not persist guest rooms or model handoff while session-only", async () => {
    session.data = null;
    const { result } = renderHook(() =>
      useChatRooms({
        dashboardHandoff: null,
        historySavingEnabled: false,
        t,
      }),
    );
    await waitFor(() => expect(result.current.activeRoom).toBeDefined());
    vi.mocked(window.localStorage.setItem).mockClear();

    act(() => result.current.addModelToRoom("vendor/session-only", true));
    act(() => result.current.createRoom());

    expect(window.localStorage.setItem).not.toHaveBeenCalled();
    expect(
      window.localStorage.getItem(chatGuestModelHandoffStorageKey),
    ).toBeNull();
    expect(fetch).not.toHaveBeenCalled();
  });

  it("persists the current in-memory snapshot once history saving is enabled", async () => {
    const key = chatRoomsStorageKeyForScope("user-a", "workspace-a");
    window.localStorage.setItem(key, JSON.stringify([room("saved-room")]));
    vi.mocked(fetch).mockImplementation(async (_url, init) =>
      init?.method === "POST"
        ? Response.json({ rooms: [], summary: { synced_rooms: 1 } })
        : Response.json({ rooms: [room("saved-room")] }),
    );
    const { result, rerender } = renderHook(
      ({ enabled }) =>
        useChatRooms({
          dashboardHandoff: null,
          historySavingEnabled: enabled,
          t,
          workspaceId: "workspace-a",
        }),
      { initialProps: { enabled: false } },
    );
    await waitFor(() =>
      expect(result.current.activeRoom?.id).toBe("saved-room"),
    );
    act(() =>
      result.current.appendMessages("saved-room", [
        {
          content: "Save this snapshot",
          createdAt: "2026-09-24T00:00:00.000Z",
          id: "saved-message",
          role: "user",
        },
      ]),
    );
    vi.mocked(fetch).mockClear();
    vi.mocked(window.localStorage.setItem).mockClear();

    rerender({ enabled: true });

    await waitFor(() =>
      expect(window.localStorage.setItem).toHaveBeenCalledWith(
        key,
        expect.stringContaining("Save this snapshot"),
      ),
    );
    await waitFor(
      () =>
        expect(
          vi.mocked(fetch).mock.calls.some(([, init]) => init?.method === "POST"),
        ).toBe(true),
      { timeout: 2_000 },
    );
  });

  it("deletes all saved rooms in only the active account scope", async () => {
    const key = chatRoomsStorageKeyForScope("user-a", "workspace-a");
    window.localStorage.setItem(
      key,
      JSON.stringify([room("saved-a"), room("saved-b")]),
    );
    vi.mocked(fetch).mockImplementation(async (_url, init) => {
      if (init?.method === "DELETE") {
        return Response.json({
          deleted_count: 2,
          object: "chat_room_delete_all_receipt",
        });
      }
      return Response.json({ rooms: [room("saved-a"), room("saved-b")] });
    });
    const { result } = renderHook(() =>
      useChatRooms({ dashboardHandoff: null, t, workspaceId: "workspace-a" }),
    );
    await waitFor(() => expect(result.current.rooms).toHaveLength(2));
    vi.mocked(fetch).mockClear();

    await act(async () => {
      expect(await result.current.deleteAllSavedRooms()).toBe(true);
    });

    expect(window.localStorage.getItem(key)).toBeNull();
    expect(result.current.rooms).toHaveLength(1);
    expect(result.current.rooms[0]).toMatchObject({ messages: [] });
    expect(result.current.roomActionStatus).toBe("chat.savedHistoryDeleted");
    expect(fetch).toHaveBeenCalledWith(
      "/api/chat/rooms?workspace_id=workspace-a",
      expect.objectContaining({
        body: JSON.stringify({ all: true }),
        method: "DELETE",
      }),
    );
  });

  it("duplicates a canonical model with independent identity and persists independent removal", async () => {
    const key = chatRoomsStorageKeyForScope("user-a", "workspace-a");
    window.localStorage.setItem(key, JSON.stringify([room("existing-room")]));
    const first = renderHook(() =>
      useChatRooms({ dashboardHandoff: null, t, workspaceId: "workspace-a" }),
    );
    act(() => first.result.current.duplicateModelInRoom("vendor/model"));
    const instances = first.result.current.activeRoom!.modelInstances!;
    expect(instances).toHaveLength(2);
    expect(instances[0]).toEqual({
      id: "vendor/model",
      modelId: "vendor/model",
    });
    expect(instances[1].modelId).toBe("vendor/model");
    expect(instances[1].id).not.toBe(instances[0].id);
    first.unmount();
    const second = renderHook(() =>
      useChatRooms({ dashboardHandoff: null, t, workspaceId: "workspace-a" }),
    );
    expect(second.result.current.activeRoom?.modelInstances).toEqual(instances);
    act(() => second.result.current.removeModelFromRoom(instances[0].id));
    expect(second.result.current.activeRoom).toMatchObject({
      modelIds: ["vendor/model"],
      modelInstances: [instances[1]],
    });
    act(() => second.result.current.removeModelFromRoom(instances[1].id));
    expect(second.result.current.activeRoom).toMatchObject({
      modelIds: [],
      modelInstances: [],
    });
    act(() => second.result.current.addModelToRoom("paid/model"));
    for (let index = 0; index < 3; index++)
      act(() => second.result.current.duplicateModelInRoom("paid/model"));
    expect(second.result.current.activeRoom?.modelInstances).toHaveLength(4);
    act(() => second.result.current.duplicateModelInRoom("paid/model"));
    expect(second.result.current.activeRoom?.modelInstances).toHaveLength(4);
    act(() => second.result.current.addModelToRoom("free/model", true));
    expect(second.result.current.activeRoom).toMatchObject({
      modelIds: ["free/model"],
      modelInstances: [{ id: "free/model", modelId: "free/model" }],
    });
  });

  it("keeps conversation history when the last model is removed, synced, and loaded again", async () => {
    const key = chatRoomsStorageKeyForScope("user-a", "workspace-a");
    const history: ChatRoom["messages"] = [
      {
        id: "message-1",
        content: "Previous conversation",
        role: "user",
        createdAt: "2026-09-10T00:00:00.000Z",
        status: "sent",
      },
    ];
    let serverRooms: ChatRoom[] = [
      { ...room("existing-room"), messages: history },
    ];
    window.localStorage.setItem(key, JSON.stringify(serverRooms));
    vi.mocked(fetch).mockImplementation(async (_url, init) => {
      if (init?.method === "POST") {
        const body = JSON.parse(String(init.body)) as { rooms: ChatRoom[] };
        serverRooms = body.rooms;
      }
      return Response.json({
        rooms: serverRooms,
        summary: { synced_rooms: serverRooms.length },
      });
    });
    const first = renderHook(() =>
      useChatRooms({ dashboardHandoff: null, t, workspaceId: "workspace-a" }),
    );
    await waitFor(() =>
      expect(first.result.current.roomSyncStatus).toBe("chat.roomSyncSaving"),
    );
    act(() => first.result.current.removeModelFromRoom("vendor/model"));
    expect(first.result.current.activeRoom).toMatchObject({
      id: "existing-room",
      modelIds: [],
      messages: history,
    });
    await waitFor(() => expect(serverRooms[0].modelIds).toEqual([]), {
      timeout: 2000,
    });
    expect(JSON.parse(window.localStorage.getItem(key)!)[0]).toMatchObject({
      modelIds: [],
      messages: history,
    });
    first.unmount();

    const second = renderHook(() =>
      useChatRooms({ dashboardHandoff: null, t, workspaceId: "workspace-a" }),
    );
    await waitFor(() =>
      expect(second.result.current.roomSyncStatus).toBe("chat.roomSyncSaving"),
    );
    expect(second.result.current.activeRoom).toMatchObject({
      id: "existing-room",
      modelIds: [],
      messages: history,
    });
    act(() => second.result.current.addModelToRoom("vendor/new-model"));
    expect(second.result.current.activeRoom).toMatchObject({
      modelIds: ["vendor/new-model"],
      messages: history,
    });
  });

  it("accepts only explicitly empty arrays as an empty server selection", async () => {
    const malformed = [undefined, null, "vendor/model", {}, [false], [" "]];
    vi.mocked(fetch).mockImplementation(async () =>
      Response.json({
        rooms: [
          { ...room("empty-room"), modelIds: [] },
          ...malformed.map((modelIds, index) => ({
            ...room(`invalid-${index}`),
            modelIds,
          })),
        ],
      }),
    );
    const { result } = renderHook(() =>
      useChatRooms({ dashboardHandoff: null, t }),
    );
    await waitFor(() =>
      expect(
        result.current.rooms.some((value) => value.id === "empty-room"),
      ).toBe(true),
    );
    expect(
      result.current.rooms.find((value) => value.id === "empty-room")?.modelIds,
    ).toEqual([]);
    expect(
      result.current.rooms.some((value) => value.id.startsWith("invalid-")),
    ).toBe(false);
  });

  it("hydrates server rooms without scheduling updates from a replayed state updater", async () => {
    vi.mocked(fetch).mockImplementation(async () =>
      Response.json({ rooms: [room("server-room")] }),
    );
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const { result, rerender } = renderHook(
        () => useChatRooms({ dashboardHandoff: null, t }),
        { wrapper: StrictMode },
      );
      await waitFor(() =>
        expect(
          result.current.rooms.some((value) => value.id === "server-room"),
        ).toBe(true),
      );
      rerender();
      expect(result.current.activeRoom).toBeDefined();
      expect(error.mock.calls.flat().join(" ")).not.toMatch(
        /Maximum update depth|Cannot update/,
      );
    } finally {
      error.mockRestore();
    }
  });
  it("deletes selected rooms together without restoring another selected room", async () => {
    const key = chatRoomsStorageKeyForScope("user-a", "workspace-a");
    window.localStorage.setItem(
      key,
      JSON.stringify([room("a"), room("b"), room("keep")]),
    );
    const { result } = renderHook(() =>
      useChatRooms({ dashboardHandoff: null, t, workspaceId: "workspace-a" }),
    );
    await waitFor(() => expect(result.current.rooms).toHaveLength(3));
    await act(async () => result.current.deleteRoom(["a", "b"]));
    expect(result.current.rooms.map((item) => item.id)).toEqual(["keep"]);
    expect(
      JSON.parse(window.localStorage.getItem(key)!).map(
        (item: ChatRoom) => item.id,
      ),
    ).toEqual(["keep"]);
    const deleted = vi
      .mocked(fetch)
      .mock.calls.filter(([, init]) => init?.method === "DELETE")
      .map(([, init]) => JSON.parse(String(init?.body)).id);
    expect(deleted).toEqual(["a", "b"]);
  });
  it("uses a key containing both user and workspace identities", () => {
    expect(chatRoomsStorageKeyForScope("user/a", "workspace/a")).toBe(
      "ai-gateway-chat-rooms:v2:user%2Fa:workspace%2Fa",
    );
    expect(chatRoomsStorageKeyForScope("user/a")).toBe(
      "ai-gateway-chat-rooms:v2:user%2Fa:default",
    );
  });

  it("clears the visible room synchronously while switching workspaces, then loads only the target scope", async () => {
    window.localStorage.setItem(
      chatRoomsStorageKeyForScope("user-a", "workspace-a"),
      JSON.stringify([room("room-a")]),
    );
    window.localStorage.setItem(
      chatRoomsStorageKeyForScope("user-a", "workspace-b"),
      JSON.stringify([room("room-b")]),
    );

    const { result, rerender } = renderHook(
      ({ workspaceId }) =>
        useChatRooms({ dashboardHandoff: null, t, workspaceId }),
      { initialProps: { workspaceId: "workspace-a" } },
    );
    await waitFor(() => expect(result.current.activeRoom?.id).toBe("room-a"));

    vi.mocked(window.localStorage.setItem).mockClear();
    rerender({ workspaceId: "workspace-b" });
    expect(result.current.rooms.some((value) => value.id === "room-a")).toBe(
      false,
    );
    await waitFor(() => expect(result.current.activeRoom?.id).toBe("room-b"));
    const workspaceBWrites = vi
      .mocked(window.localStorage.setItem)
      .mock.calls.filter(
        ([key]) => key === chatRoomsStorageKeyForScope("user-a", "workspace-b"),
      );
    expect(workspaceBWrites).not.toHaveLength(0);
    expect(
      workspaceBWrites.every(([, value]) => !value.includes("room-a")),
    ).toBe(true);
  });

  it("isolates account rooms from the local signed-out preview and account switching", async () => {
    window.localStorage.setItem(
      chatRoomsStorageKeyForScope("user-a", "workspace-a"),
      JSON.stringify([room("room-a")]),
    );
    window.localStorage.setItem(
      chatRoomsStorageKeyForScope("user-b", "workspace-a"),
      JSON.stringify([room("room-b")]),
    );
    const { result, rerender } = renderHook(() =>
      useChatRooms({ dashboardHandoff: null, t, workspaceId: "workspace-a" }),
    );
    await waitFor(() => expect(result.current.activeRoom?.id).toBe("room-a"));

    session.data = null;
    rerender();
    expect(result.current.rooms.some((value) => value.id === "room-a")).toBe(
      false,
    );
    await waitFor(() => expect(result.current.activeRoom).toBeDefined());
    expect(window.localStorage.getItem(chatGuestRoomsStorageKey)).not.toContain(
      "room-a",
    );

    session.data = { user: { id: "user-b" } };
    rerender();
    expect(result.current.rooms.some((value) => value.id === "room-a")).toBe(
      false,
    );
    await waitFor(() => expect(result.current.activeRoom?.id).toBe("room-b"));
  });

  it("keeps signed-out preview rooms local and selectable without server sync", async () => {
    session.data = null;
    const { result } = renderHook(() =>
      useChatRooms({ dashboardHandoff: null, t }),
    );

    await waitFor(() => expect(result.current.activeRoom).toBeDefined());
    act(() =>
      result.current.appendMessages(result.current.activeRoom!.id, [
        {
          content: "private guest prompt",
          createdAt: "2026-09-10T00:00:00.000Z",
          id: "guest-message",
          role: "user",
        },
      ]),
    );
    act(() => result.current.addModelToRoom("vendor/preview", true));

    expect(result.current.activeRoom?.modelIds).toEqual(["vendor/preview"]);
    expect(window.localStorage.getItem(chatGuestRoomsStorageKey)).toContain(
      "vendor/preview",
    );
    expect(
      JSON.parse(
        window.localStorage.getItem(chatGuestModelHandoffStorageKey) ?? "null",
      ),
    ).toMatchObject({
      modelIds: ["vendor/preview"],
      modelInstances: [{ id: "vendor/preview", modelId: "vendor/preview" }],
    });
    expect(
      window.localStorage.getItem(chatGuestModelHandoffStorageKey),
    ).not.toContain("private guest prompt");
    expect(fetch).not.toHaveBeenCalled();
  });

  it("hands off only the guest model selection after sign-in and consumes it once", async () => {
    const postedRooms: ChatRoom[][] = [];
    vi.mocked(fetch).mockImplementation(async (_url, init) => {
      if (init?.method === "POST") {
        const body = JSON.parse(String(init.body)) as { rooms: ChatRoom[] };
        postedRooms.push(body.rooms);
        return Response.json({ summary: { synced_rooms: body.rooms.length } });
      }
      return Response.json({ rooms: [room("account-room", "account/model")] });
    });
    session.data = null;
    const first = renderHook(() =>
      useChatRooms({ dashboardHandoff: null, t, workspaceId: "workspace-a" }),
    );
    await waitFor(() => expect(first.result.current.activeRoom).toBeDefined());
    act(() =>
      first.result.current.appendMessages(first.result.current.activeRoom!.id, [
        {
          content: "do not upload this guest message",
          createdAt: "2026-09-10T00:00:00.000Z",
          id: "private-message",
          role: "user",
        },
      ]),
    );
    act(() => first.result.current.addModelToRoom("vendor/selected", true));

    session.data = { user: { id: "user-a" } };
    first.rerender();

    await waitFor(() =>
      expect(first.result.current.activeRoom?.modelIds).toEqual([
        "vendor/selected",
      ]),
    );
    expect(first.result.current.activeRoom?.messages).toEqual([]);
    expect(
      window.localStorage.getItem(chatGuestModelHandoffStorageKey),
    ).toBeNull();
    expect(window.localStorage.getItem(chatGuestRoomsStorageKey)).toContain(
      "do not upload this guest message",
    );
    await waitFor(() => expect(postedRooms.length).toBeGreaterThan(0), {
      timeout: 2_000,
    });
    expect(JSON.stringify(postedRooms)).not.toContain(
      "do not upload this guest message",
    );
    expect(
      postedRooms
        .at(-1)
        ?.find((value) => value.modelIds.includes("vendor/selected")),
    ).toMatchObject({ messages: [], modelIds: ["vendor/selected"] });

    first.unmount();
    const second = renderHook(() =>
      useChatRooms({ dashboardHandoff: null, t, workspaceId: "workspace-a" }),
    );
    await waitFor(() =>
      expect(
        second.result.current.rooms.filter((value) =>
          value.modelIds.includes("vendor/selected"),
        ),
      ).toHaveLength(1),
    );
  });

  it("backfills a model-only handoff for a pre-existing guest selection", async () => {
    session.data = null;
    window.localStorage.setItem(
      chatGuestRoomsStorageKey,
      JSON.stringify([
        {
          ...room("older-guest-room", "vendor/previous-selection"),
          messages: [
            {
              content: "older private guest prompt",
              createdAt: "2026-09-10T00:00:00.000Z",
              id: "older-private-message",
              role: "user",
            },
          ],
        },
      ]),
    );
    const { result, rerender } = renderHook(() =>
      useChatRooms({ dashboardHandoff: null, t }),
    );
    await waitFor(() =>
      expect(
        window.localStorage.getItem(chatGuestModelHandoffStorageKey),
      ).toContain("vendor/previous-selection"),
    );
    expect(
      window.localStorage.getItem(chatGuestModelHandoffStorageKey),
    ).not.toContain("older private guest prompt");

    session.data = { user: { id: "user-a" } };
    rerender();
    await waitFor(() =>
      expect(result.current.activeRoom?.modelIds).toEqual([
        "vendor/previous-selection",
      ]),
    );
    expect(result.current.activeRoom?.messages).toEqual([]);
  });

  it("never assigns unowned legacy rooms to an explicit workspace", async () => {
    window.localStorage.setItem(
      chatRoomsStorageKey,
      JSON.stringify([room("legacy")]),
    );
    const { result } = renderHook(() =>
      useChatRooms({ dashboardHandoff: null, t, workspaceId: "workspace-b" }),
    );
    await waitFor(() => expect(result.current.rooms).toHaveLength(1));
    expect(result.current.rooms.some((value) => value.id === "legacy")).toBe(
      false,
    );
    expect(window.localStorage.getItem(chatRoomsStorageKey)).not.toBeNull();
  });

  it("marks an ownerless legacy array as quarantined instead of claiming it", async () => {
    window.localStorage.setItem(
      chatRoomsStorageKey,
      JSON.stringify([room("ownerless-legacy")]),
    );
    const { result } = renderHook(() =>
      useChatRooms({ dashboardHandoff: null, t }),
    );

    await waitFor(() => expect(result.current.rooms).toHaveLength(1));
    expect(
      result.current.rooms.some((value) => value.id === "ownerless-legacy"),
    ).toBe(false);
    expect(
      JSON.parse(
        window.localStorage.getItem(chatRoomsLegacyQuarantineKey) ?? "null",
      ),
    ).toEqual({
      object: "chat_rooms_legacy_quarantine",
      reason: "owner_unverifiable",
      status: "quarantined",
    });
  });

  it("migrates an owner-proven legacy envelope only into that user default workspace", async () => {
    window.localStorage.setItem(
      chatRoomsStorageKey,
      JSON.stringify({ userId: "user-a", rooms: [room("owned-legacy")] }),
    );
    const { result } = renderHook(() =>
      useChatRooms({ dashboardHandoff: null, t }),
    );
    await waitFor(() =>
      expect(
        result.current.rooms.some((value) => value.id === "owned-legacy"),
      ).toBe(true),
    );
    expect(
      window.localStorage.getItem(chatRoomsStorageKeyForScope("user-a")),
    ).not.toBeNull();
  });

  it("quarantines an owner-proven envelope when another account signs in", async () => {
    window.localStorage.setItem(
      chatRoomsStorageKey,
      JSON.stringify({ userId: "user-b", rooms: [room("user-b-legacy")] }),
    );
    const { result } = renderHook(() =>
      useChatRooms({ dashboardHandoff: null, t }),
    );
    await waitFor(() => expect(result.current.rooms).toHaveLength(1));
    expect(
      result.current.rooms.some((value) => value.id === "user-b-legacy"),
    ).toBe(false);
  });

  it("hydrates explicit workspace rooms only from its scoped endpoint", async () => {
    vi.mocked(fetch).mockResolvedValueOnce(
      Response.json({ rooms: [room("server-workspace-b")] }),
    );
    const { result } = renderHook(() =>
      useChatRooms({ dashboardHandoff: null, t, workspaceId: "workspace-b" }),
    );
    await waitFor(() =>
      expect(
        result.current.rooms.some((value) => value.id === "server-workspace-b"),
      ).toBe(true),
    );
    expect(fetch).toHaveBeenCalledWith(
      "/api/chat/rooms?workspace_id=workspace-b",
    );
  });

  it("ignores an older default-workspace server response after switching scope", async () => {
    let resolveDefault!: (response: Response) => void;
    vi.mocked(fetch).mockImplementationOnce(
      () =>
        new Promise<Response>((resolve) => {
          resolveDefault = resolve;
        }),
    );
    window.localStorage.setItem(
      chatRoomsStorageKeyForScope("user-a", "workspace-b"),
      JSON.stringify([room("room-b")]),
    );
    const { result, rerender } = renderHook(
      ({ workspaceId }: { workspaceId?: string }) =>
        useChatRooms({ dashboardHandoff: null, t, workspaceId }),
      { initialProps: { workspaceId: undefined as string | undefined } },
    );
    await waitFor(() => expect(fetch).toHaveBeenCalledWith("/api/chat/rooms"));

    rerender({ workspaceId: "workspace-b" });
    await waitFor(() =>
      expect(fetch).toHaveBeenCalledWith(
        "/api/chat/rooms?workspace_id=workspace-b",
      ),
    );
    await waitFor(() => expect(result.current.activeRoom?.id).toBe("room-b"));
    await act(async () =>
      resolveDefault(Response.json({ rooms: [room("stale-default")] })),
    );
    expect(
      result.current.rooms.some((value) => value.id === "stale-default"),
    ).toBe(false);
    expect(result.current.activeRoom?.id).toBe("room-b");
  });

  it("merges server hydration into the latest local edits made while GET is pending", async () => {
    let resolveGet!: (response: Response) => void;
    vi.mocked(fetch).mockImplementationOnce(
      () => new Promise<Response>((resolve) => (resolveGet = resolve)),
    );
    const original = room("same-room");
    window.localStorage.setItem(
      chatRoomsStorageKeyForScope("user-a"),
      JSON.stringify([original]),
    );
    const { result } = renderHook(() =>
      useChatRooms({ dashboardHandoff: null, t }),
    );
    await waitFor(() => expect(fetch).toHaveBeenCalledWith("/api/chat/rooms"));

    act(() => {
      result.current.setRooms((current) =>
        current.map((value) =>
          value.id === "same-room"
            ? {
                ...value,
                title: "edited while loading",
                updatedAt: "2026-09-10T00:00:02.000Z",
              }
            : value,
        ),
      );
    });
    await act(async () =>
      resolveGet(
        Response.json({
          rooms: [
            {
              ...original,
              title: "stale server",
              updatedAt: "2026-09-10T00:00:01.000Z",
            },
          ],
        }),
      ),
    );

    expect(
      result.current.rooms.find((value) => value.id === "same-room")?.title,
    ).toBe("edited while loading");
  });

  it("persists new rooms only under the active account and workspace key", async () => {
    const { result } = renderHook(() =>
      useChatRooms({ dashboardHandoff: null, t, workspaceId: "workspace-a" }),
    );
    await waitFor(() => expect(result.current.rooms).toHaveLength(1));
    act(() => result.current.createRoom());
    await waitFor(() =>
      expect(
        JSON.parse(
          window.localStorage.getItem(
            chatRoomsStorageKeyForScope("user-a", "workspace-a"),
          ) ?? "[]",
        ),
      ).toHaveLength(2),
    );
    expect(
      window.localStorage.getItem(
        chatRoomsStorageKeyForScope("user-a", "workspace-b"),
      ),
    ).toBeNull();
  });

  it("aborts stale default-workspace POSTs and starts the next write only after cleanup", async () => {
    vi.useFakeTimers();
    const postSignals: AbortSignal[] = [];
    vi.mocked(fetch).mockImplementation((_url, init) => {
      if (init?.method !== "POST") {
        return Promise.resolve(Response.json({ rooms: [] }));
      }
      const signal = init.signal!;
      postSignals.push(signal);
      return new Promise<Response>((_resolve, reject) => {
        signal.addEventListener("abort", () =>
          reject(new DOMException("aborted", "AbortError")),
        );
      });
    });
    const { result } = renderHook(() =>
      useChatRooms({ dashboardHandoff: null, t }),
    );
    await act(async () => Promise.resolve());
    await act(async () => Promise.resolve());

    act(() => result.current.createRoom());
    await act(async () => vi.advanceTimersByTimeAsync(701));
    expect(postSignals).toHaveLength(1);

    act(() => result.current.createRoom());
    expect(postSignals[0]?.aborted).toBe(true);
    await act(async () => vi.advanceTimersByTimeAsync(701));
    await act(async () => Promise.resolve());
    expect(postSignals).toHaveLength(2);
    vi.useRealTimers();
  });

  it("removes locally first, aborts an old POST, then serializes the DELETE", async () => {
    vi.useFakeTimers();
    const calls: string[] = [];
    let postSignal: AbortSignal | undefined;
    window.localStorage.setItem(
      chatRoomsStorageKeyForScope("user-a"),
      JSON.stringify([room("delete-me")]),
    );
    vi.mocked(fetch).mockImplementation((_url, init) => {
      if (init?.method === "POST") {
        calls.push("POST");
        postSignal = init.signal ?? undefined;
        return new Promise<Response>((_resolve, reject) => {
          postSignal?.addEventListener("abort", () =>
            reject(new DOMException("aborted", "AbortError")),
          );
        });
      }
      if (init?.method === "DELETE") {
        calls.push("DELETE");
        return Promise.resolve(Response.json({ deleted: true }));
      }
      return Promise.resolve(Response.json({ rooms: [] }));
    });
    const { result } = renderHook(() =>
      useChatRooms({ dashboardHandoff: null, t }),
    );
    await act(async () => Promise.resolve());
    await act(async () => Promise.resolve());
    act(() =>
      result.current.setRooms((current) =>
        current.map((value) => ({
          ...value,
          title: "edited",
          updatedAt: "2026-09-10T00:00:01.000Z",
        })),
      ),
    );
    await act(async () => vi.advanceTimersByTimeAsync(701));
    expect(calls).toEqual(["POST"]);

    await act(async () => result.current.deleteRoom("delete-me"));

    expect(postSignal?.aborted).toBe(true);
    expect(calls).toEqual(["POST", "DELETE"]);
    expect(
      JSON.parse(
        window.localStorage.getItem(chatRoomsStorageKeyForScope("user-a")) ??
          "[]",
      ).some((value: ChatRoom) => value.id === "delete-me"),
    ).toBe(false);
    vi.useRealTimers();
  });

  it("keeps the original scope deletion when switching while DELETE is pending", async () => {
    let resolveDelete!: (response: Response) => void;
    window.localStorage.setItem(
      chatRoomsStorageKeyForScope("user-a", "workspace-a"),
      JSON.stringify([room("room-a")]),
    );
    window.localStorage.setItem(
      chatRoomsStorageKeyForScope("user-a", "workspace-b"),
      JSON.stringify([room("room-b")]),
    );
    vi.mocked(fetch).mockImplementation((_url, init) =>
      init?.method === "DELETE"
        ? new Promise<Response>((resolve) => (resolveDelete = resolve))
        : Promise.resolve(Response.json({ rooms: [] })),
    );
    const { result, rerender } = renderHook(
      ({ workspaceId }) =>
        useChatRooms({ dashboardHandoff: null, t, workspaceId }),
      { initialProps: { workspaceId: "workspace-a" } },
    );
    await waitFor(() => expect(result.current.activeRoom?.id).toBe("room-a"));

    let deletion!: Promise<void>;
    act(() => {
      deletion = result.current.deleteRoom("room-a");
    });
    expect(
      JSON.parse(
        window.localStorage.getItem(
          chatRoomsStorageKeyForScope("user-a", "workspace-a"),
        ) ?? "[]",
      ).some((value: ChatRoom) => value.id === "room-a"),
    ).toBe(false);
    rerender({ workspaceId: "workspace-b" });
    await waitFor(() => expect(result.current.activeRoom?.id).toBe("room-b"));
    await act(async () => resolveDelete(Response.json({ deleted: true })));
    await act(async () => deletion);

    expect(result.current.activeRoom?.id).toBe("room-b");
    expect(result.current.roomActionStatus).not.toBe("chat.roomDeleted");
  });
});
