import {
  getModelInstances,
  parseModelInstances,
  type ChatModelInstance,
} from "./model-instances";
import {
  readChatMessageMetadata,
  type ChatMessageMetadata,
} from "./message-metadata";
import {
  type Dispatch,
  type KeyboardEvent,
  type SetStateAction,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";

import { authClient } from "#/lib/auth-client";
import {
  normalizeChatToolCalls,
  type ChatToolCall,
} from "#/lib/chat/tool-calls";

export const chatRoomsStorageKey = "ai-gateway-chat-rooms";
export const chatGuestRoomsStorageKey = `${chatRoomsStorageKey}:v2:guest`;
export const chatGuestModelHandoffStorageKey = `${chatRoomsStorageKey}:v2:guest-model-handoff`;
export const chatRoomsLegacyQuarantineKey =
  "ai-gateway-chat-rooms:legacy-quarantine";

export function chatRoomsStorageKeyForScope(
  userId: string,
  workspaceId?: string,
) {
  return `${chatRoomsStorageKey}:v2:${encodeURIComponent(userId)}:${workspaceId ? encodeURIComponent(workspaceId) : "default"}`;
}

const fallbackModelId = "openai/gpt-4.1-mini";

type ChatRole = "assistant" | "system" | "user";

export type ChatMessage = ChatMessageMetadata & {
  content: string;
  createdAt: string;
  id: string;
  modelId?: string;
  modelInstanceId?: string;
  role: ChatRole;
  status?: "error" | "pending" | "sent";
  toolCalls?: Array<ChatToolCall>;
};

export type ChatRoom = {
  id: string;
  messages: Array<ChatMessage>;
  modelIds: Array<string>;
  modelInstances?: ChatModelInstance[];
  title: string;
  updatedAt: string;
};

type ChatRoomSyncResponse = {
  object?: string;
  rooms?: Array<ChatRoom>;
  summary?: {
    synced_rooms?: number;
  };
  sync_policy?: {
    stores_api_keys?: boolean;
    stores_messages?: boolean;
  };
};

type DashboardHandoffSeed = {
  model: string;
} | null;

type GuestModelHandoff = {
  modelIds: Array<string>;
  modelInstances: Array<ChatModelInstance>;
  updatedAt: string;
};

type UseChatRoomsOptions = {
  t: (key: string) => string;
  /** Applies only to new rooms; never rewrites a saved or explicitly pinned model. */
  defaultModelId?: string;
  /**
   * Dashboard handoff seed loaded by chat.tsx (non-room concern). Used to build
   * the initial room when the user arrives from the dashboard key handoff flow.
   */
  dashboardHandoff: DashboardHandoffSeed;
  workspaceId?: string;
  /**
   * Side effects chat.tsx wants to run when a brand-new room is created. These
   * touch non-room state (composer prompt + model picker) so they are injected
   * rather than owned by this hook.
   */
  onRoomCreated?: () => void;
  /**
   * When false, room changes stay in React memory for this page session. The
   * existing browser/account snapshot is readable but is not mutated.
   */
  historySavingEnabled?: boolean;
};

/**
 * Owns the chat-room concern extracted from src/routes/chat.tsx: the rooms list,
 * active/selected room, room search, create/rename/delete, message mutations on a
 * room, and the localStorage + /api/chat/rooms sync lifecycle.
 */
export function useChatRooms(options: UseChatRoomsOptions) {
  const {
    t,
    dashboardHandoff,
    historySavingEnabled = true,
    onRoomCreated,
    workspaceId,
  } = options;
  const { data: session, isPending: isSessionPending } =
    authClient.useSession();
  const userId = session?.user.id;
  const storageScopeKey = !isSessionPending
    ? userId
      ? chatRoomsStorageKeyForScope(userId, workspaceId)
      : chatGuestRoomsStorageKey
    : null;

  const [roomState, setRoomState] = useState<{
    rooms: Array<ChatRoom>;
    scopeKey: string | null;
  }>({ rooms: [], scopeKey: null });
  const rooms = roomState.scopeKey === storageScopeKey ? roomState.rooms : [];
  const setRooms: Dispatch<SetStateAction<Array<ChatRoom>>> = useCallback(
    (update) => {
      setRoomState((current) => {
        if (!storageScopeKey || current.scopeKey !== storageScopeKey) {
          return current;
        }
        const nextRooms =
          typeof update === "function" ? update(current.rooms) : update;
        return { rooms: nextRooms, scopeKey: storageScopeKey };
      });
    },
    [storageScopeKey],
  );
  const [activeRoomId, setActiveRoomId] = useState<string>("");
  const [roomSearch, setRoomSearch] = useState("");
  const [editingRoomId, setEditingRoomId] = useState<string | null>(null);
  const [editingRoomTitle, setEditingRoomTitle] = useState("");
  const [roomActionStatus, setRoomActionStatus] = useState<string | null>(null);
  const [roomSyncStatus, setRoomSyncStatus] = useState<string | null>(null);
  const hasHydratedServerRoomsRef = useRef(false);
  const hydratedStorageScopeRef = useRef<string | null>(null);
  const hydrationRevisionRef = useRef(0);
  const roomSyncTimerRef = useRef<number | null>(null);
  const roomSyncAbortRef = useRef<AbortController | null>(null);
  const roomSyncEpochRef = useRef(0);
  const roomSyncQueueRef = useRef<Promise<void>>(Promise.resolve());
  const suppressedPersistenceRef = useRef<{
    roomId: string;
    scopeKey: string;
  } | null>(null);
  const consumedGuestModelHandoffRef = useRef<{
    handoff: GuestModelHandoff;
    scopeKey: string;
  } | null>(null);

  useEffect(() => {
    const revision = ++hydrationRevisionRef.current;
    hydratedStorageScopeRef.current = null;
    hasHydratedServerRoomsRef.current = false;
    roomSyncEpochRef.current += 1;
    roomSyncAbortRef.current?.abort();
    roomSyncAbortRef.current = null;
    if (roomSyncTimerRef.current !== null) {
      window.clearTimeout(roomSyncTimerRef.current);
      roomSyncTimerRef.current = null;
    }

    if (!storageScopeKey) {
      setRoomState({ rooms: [], scopeKey: null });
      setActiveRoomId("");
      setRoomSyncStatus(null);
      return;
    }

    const storedRooms = readStoredRooms(storageScopeKey, {
      allowLegacyMigration: Boolean(userId) && workspaceId === undefined,
      userId: userId ?? "",
    });
    let initialRooms = buildInitialRooms({
      // chat.tsx validates the handoff's user and workspace before passing it
      // here, so it can safely seed either a default or explicit workspace.
      dashboardHandoff,
      storedRooms,
      t,
    });

    if (userId && !dashboardHandoff) {
      const storedGuestHandoff = readGuestModelHandoff();
      if (storedGuestHandoff) {
        consumedGuestModelHandoffRef.current = {
          handoff: storedGuestHandoff,
          scopeKey: storageScopeKey,
        };
        window.localStorage.removeItem(chatGuestModelHandoffStorageKey);
      }
      const guestHandoff =
        storedGuestHandoff ??
        (consumedGuestModelHandoffRef.current?.scopeKey === storageScopeKey
          ? consumedGuestModelHandoffRef.current.handoff
          : null);
      if (guestHandoff) {
        initialRooms = applyGuestModelHandoff({
          handoff: guestHandoff,
          hasStoredRooms: storedRooms.length > 0,
          rooms: initialRooms,
          t,
        });
      }
    }

    hydratedStorageScopeRef.current = storageScopeKey;
    setRoomState({ rooms: initialRooms, scopeKey: storageScopeKey });
    setActiveRoomId(initialRooms[0]?.id ?? "");
    setRoomSyncStatus(null);
    if (!userId) {
      const guestRoom = initialRooms[0];
      if (
        historySavingEnabled &&
        guestRoom &&
        !readGuestModelHandoff() &&
        hasExplicitGuestModelSelection(guestRoom)
      ) {
        writeGuestModelHandoff(guestRoom);
      }
      setRoomSyncStatus(t("chat.roomSyncLocalOnly"));
      return;
    }
    void hydrateServerRooms(revision, storageScopeKey, workspaceId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [storageScopeKey, t]);

  useEffect(() => {
    if (!storageScopeKey || roomState.scopeKey !== storageScopeKey) {
      return;
    }

    if (!historySavingEnabled) {
      roomSyncEpochRef.current += 1;
      roomSyncAbortRef.current?.abort();
      roomSyncAbortRef.current = null;
      if (roomSyncTimerRef.current !== null) {
        window.clearTimeout(roomSyncTimerRef.current);
        roomSyncTimerRef.current = null;
      }
      setRoomSyncStatus(t("chat.roomSyncSessionOnly"));
      return;
    }

    const suppressedPersistence = suppressedPersistenceRef.current;
    if (suppressedPersistence?.scopeKey === storageScopeKey) {
      if (
        roomState.rooms.length === 1 &&
        roomState.rooms[0]?.id === suppressedPersistence.roomId
      ) {
        suppressedPersistenceRef.current = null;
      }
      return;
    }

    if (roomState.rooms.length > 0) {
      window.localStorage.setItem(
        storageScopeKey,
        JSON.stringify(roomState.rooms),
      );
    }

    if (!hasHydratedServerRoomsRef.current || roomState.rooms.length === 0) {
      return;
    }

    if (roomSyncTimerRef.current !== null) {
      window.clearTimeout(roomSyncTimerRef.current);
    }

    setRoomSyncStatus(t("chat.roomSyncSaving"));
    const syncEpoch = ++roomSyncEpochRef.current;
    roomSyncAbortRef.current?.abort();
    roomSyncTimerRef.current = window.setTimeout(() => {
      const controller = new AbortController();
      roomSyncAbortRef.current = controller;
      roomSyncQueueRef.current = roomSyncQueueRef.current
        .catch(() => undefined)
        .then(() =>
          syncRoomsToAccount(
            roomState.rooms,
            syncEpoch,
            storageScopeKey,
            controller,
          ),
        );
    }, 700);

    return () => {
      if (roomSyncTimerRef.current !== null) {
        window.clearTimeout(roomSyncTimerRef.current);
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [historySavingEnabled, roomState, storageScopeKey, workspaceId]);

  const scopedRooms = rooms;
  const activeRoom =
    scopedRooms.find((room) => room.id === activeRoomId) ?? scopedRooms[0];
  const visibleRooms = scopedRooms.filter((room) => {
    const query = roomSearch.trim().toLowerCase();
    if (!query) {
      return true;
    }

    return (
      room.title.toLowerCase().includes(query) ||
      room.messages.some((message) =>
        message.content.toLowerCase().includes(query),
      )
    );
  });

  function createRoom() {
    const room = createEmptyRoom(t, options.defaultModelId);
    setRooms((current) => [room, ...current]);
    setActiveRoomId(room.id);
    setEditingRoomId(room.id);
    setEditingRoomTitle(room.title);
    setRoomActionStatus(t("chat.roomDuplicated"));
    onRoomCreated?.();
  }

  function duplicateActiveRoom() {
    if (!activeRoom) return;
    const duplicate: ChatRoom = {
      ...activeRoom,
      id: createId(),
      messages: activeRoom.messages.map((message) => ({
        ...message,
        ...(message.toolCalls
          ? { toolCalls: message.toolCalls.map((toolCall) => ({ ...toolCall })) }
          : {}),
      })),
      modelIds: [...activeRoom.modelIds],
      ...(activeRoom.modelInstances
        ? {
            modelInstances: activeRoom.modelInstances.map((instance) => ({
              ...instance,
            })),
          }
        : {}),
      title: createDuplicateRoomTitle(activeRoom.title, scopedRooms),
      updatedAt: new Date().toISOString(),
    };
    setRooms((current) => [duplicate, ...current]);
    setActiveRoomId(duplicate.id);
    setRoomActionStatus(t("chat.roomCreated"));
  }

  function clearActiveRoomModels() {
    if (!activeRoom || activeRoom.modelIds.length === 0) return;
    const nextRoom: ChatRoom = {
      ...activeRoom,
      modelIds: [],
      modelInstances: [],
      updatedAt: new Date().toISOString(),
    };
    if (!userId && historySavingEnabled) writeGuestModelHandoff(nextRoom);
    setRooms((current) =>
      current.map((room) => (room.id === activeRoom.id ? nextRoom : room)),
    );
    setRoomActionStatus(t("chat.roomModelsCleared"));
  }

  function clearActiveRoomMessages() {
    if (!activeRoom || activeRoom.messages.length === 0) return;
    const nextRoom: ChatRoom = {
      ...activeRoom,
      messages: [],
      updatedAt: new Date().toISOString(),
    };
    setRooms((current) =>
      current.map((room) => (room.id === activeRoom.id ? nextRoom : room)),
    );
    setRoomActionStatus(t("chat.roomMessagesCleared"));
  }

  /**
   * Branch a conversation: fork the active room's history up to (and including)
   * the clicked message into a brand-new room, then switch to it. The original
   * room is untouched. Messages are deep-copied with fresh ids so the two rooms
   * mutate independently. Model selection carries over via modelIds.
   */
  function branchRoom(messageId: string) {
    const source = activeRoom
    if (!source) {
      return
    }

    const index = source.messages.findIndex((message) => message.id === messageId)
    if (index < 0) {
      return
    }

    const branchedMessages = source.messages.slice(0, index + 1).map((message) => ({
      ...structuredClone(message),
      id: createId(),
    }))

    const room: ChatRoom = {
      id: createId(),
      messages: branchedMessages,
      modelIds: [...source.modelIds],
      ...(source.modelInstances ? { modelInstances: structuredClone(source.modelInstances) } : {}),
      title: `${source.title} ${t('chat.branchSuffix')}`.slice(0, 120),
      updatedAt: new Date().toISOString(),
    }

    setRooms((current) => [room, ...current])
    setActiveRoomId(room.id)
    setRoomActionStatus(t('chat.roomBranched'))
  }

  function startRoomRename(room: ChatRoom) {
    setEditingRoomId(room.id);
    setEditingRoomTitle(room.title);
    setRoomActionStatus(null);
  }

  function cancelRoomRename() {
    setEditingRoomId(null);
    setEditingRoomTitle("");
  }

  function commitRoomRename(roomId: string) {
    const nextTitle = editingRoomTitle.trim();

    if (!nextTitle) {
      setRoomActionStatus(t("chat.roomRenameEmpty"));
      return;
    }

    setRooms((current) =>
      current.map((room) =>
        room.id === roomId
          ? {
              ...room,
              title: nextTitle.slice(0, 120),
              updatedAt: new Date().toISOString(),
            }
          : room,
      ),
    );
    setEditingRoomId(null);
    setEditingRoomTitle("");
    setRoomActionStatus(t("chat.roomRenamed"));
  }

  function handleRoomTitleKeyDown(
    event: KeyboardEvent<HTMLInputElement>,
    roomId: string,
  ) {
    if (event.key === "Enter") {
      event.preventDefault();
      commitRoomRename(roomId);
    }

    if (event.key === "Escape") {
      event.preventDefault();
      cancelRoomRename();
    }
  }

  async function deleteRoom(roomId: string | string[]) {
    const roomIds = Array.isArray(roomId) ? roomId : [roomId];
    if (!roomIds.length) return;
    setRoomActionStatus(t("chat.roomDeleting"));

    const expectedScopeKey = storageScopeKey;
    if (!expectedScopeKey) return;

    const remainingRooms = rooms.filter((room) => !roomIds.includes(room.id));
    const nextRooms =
      remainingRooms.length > 0 ? remainingRooms : [createEmptyRoom(t)];
    if (!historySavingEnabled) {
      setRoomState((current) =>
        current.scopeKey === expectedScopeKey
          ? { rooms: nextRooms, scopeKey: expectedScopeKey }
          : current,
      );
      setActiveRoomId((currentActiveRoomId) =>
        roomIds.includes(currentActiveRoomId)
          ? (nextRooms[0]?.id ?? "")
          : currentActiveRoomId,
      );
      setRoomActionStatus(t("chat.roomSyncSessionOnly"));
      if (editingRoomId && roomIds.includes(editingRoomId)) {
        cancelRoomRename();
      }
      return;
    }

    // Persist the original scope immediately. A Workspace switch while DELETE
    // is pending must not make the state setter target the new scope.
    window.localStorage.setItem(expectedScopeKey, JSON.stringify(nextRooms));
    setRoomState((current) =>
      current.scopeKey === expectedScopeKey
        ? { rooms: nextRooms, scopeKey: expectedScopeKey }
        : current,
    );
    setActiveRoomId((currentActiveRoomId) =>
      roomIds.includes(currentActiveRoomId)
        ? (nextRooms[0]?.id ?? "")
        : currentActiveRoomId,
    );

    if (!userId) {
      setRoomActionStatus(t("chat.roomDeletedLocalOnly"));
      if (editingRoomId && roomIds.includes(editingRoomId)) {
        cancelRoomRename();
      }
      return;
    }

    // Abort the old snapshot and serialize DELETE after it. The server also
    // writes a tombstone because abort cannot guarantee that an already-sent
    // POST stopped executing.
    roomSyncEpochRef.current += 1;
    roomSyncAbortRef.current?.abort();
    if (roomSyncTimerRef.current !== null) {
      window.clearTimeout(roomSyncTimerRef.current);
      roomSyncTimerRef.current = null;
    }
    const deleteRequest = roomSyncQueueRef.current
      .catch(() => undefined)
      .then(() =>
        Promise.all(
          roomIds.map((id) =>
            fetch(chatRoomsApiUrl(workspaceId), {
              body: JSON.stringify({ id }),
              headers: { "content-type": "application/json" },
              method: "DELETE",
            }),
          ),
        ),
      )
      .then(
        (responses) =>
          responses.find((response) => !response.ok) ?? responses[0],
      );
    roomSyncQueueRef.current = deleteRequest.then(
      () => undefined,
      () => undefined,
    );

    try {
      const response = await deleteRequest;
      if (hydratedStorageScopeRef.current === expectedScopeKey) {
        setRoomActionStatus(
          response.ok ? t("chat.roomDeleted") : t("chat.roomDeletedLocalOnly"),
        );
      }
    } catch {
      if (hydratedStorageScopeRef.current === expectedScopeKey) {
        setRoomActionStatus(t("chat.roomDeletedLocalOnly"));
      }
    }

    if (editingRoomId && roomIds.includes(editingRoomId)) {
      cancelRoomRename();
    }
  }

  async function deleteAllSavedRooms() {
    const expectedScopeKey = storageScopeKey;
    if (!expectedScopeKey) return false;

    roomSyncEpochRef.current += 1;
    roomSyncAbortRef.current?.abort();
    if (roomSyncTimerRef.current !== null) {
      window.clearTimeout(roomSyncTimerRef.current);
      roomSyncTimerRef.current = null;
    }

    if (userId) {
      const deleteRequest = roomSyncQueueRef.current
        .catch(() => undefined)
        .then(() =>
          fetch(chatRoomsApiUrl(workspaceId), {
            body: JSON.stringify({ all: true }),
            headers: { "content-type": "application/json" },
            method: "DELETE",
          }),
        );
      roomSyncQueueRef.current = deleteRequest.then(
        () => undefined,
        () => undefined,
      );

      try {
        const response = await deleteRequest;
        if (!response.ok) {
          setRoomActionStatus(t("chat.savedHistoryDeleteFailed"));
          return false;
        }
      } catch {
        setRoomActionStatus(t("chat.savedHistoryDeleteFailed"));
        return false;
      }
    }

    if (hydratedStorageScopeRef.current !== expectedScopeKey) return false;
    const emptyRoom = createEmptyRoom(t);
    suppressedPersistenceRef.current = {
      roomId: emptyRoom.id,
      scopeKey: expectedScopeKey,
    };
    window.localStorage.removeItem(expectedScopeKey);
    if (!userId) {
      window.localStorage.removeItem(chatGuestModelHandoffStorageKey);
    }
    setRoomState({ rooms: [emptyRoom], scopeKey: expectedScopeKey });
    setActiveRoomId(emptyRoom.id);
    setRoomActionStatus(t("chat.savedHistoryDeleted"));
    return true;
  }

  async function hydrateServerRooms(
    revision: number,
    expectedStorageScopeKey: string,
    expectedWorkspaceId: string | undefined,
  ) {
    try {
      const response = await fetch(chatRoomsApiUrl(expectedWorkspaceId));

      if (
        hydrationRevisionRef.current !== revision ||
        hydratedStorageScopeRef.current !== expectedStorageScopeKey
      ) {
        return;
      }

      if (response.status === 401) {
        hasHydratedServerRoomsRef.current = true;
        setRoomSyncStatus(t("chat.roomSyncLocalOnly"));
        return;
      }

      if (!response.ok) {
        hasHydratedServerRoomsRef.current = true;
        setRoomSyncStatus(t("chat.roomSyncFailed"));
        return;
      }

      const body = (await response.json()) as ChatRoomSyncResponse;
      if (
        hydrationRevisionRef.current !== revision ||
        hydratedStorageScopeRef.current !== expectedStorageScopeKey
      ) {
        return;
      }
      const serverRooms = normalizeSyncedRooms(body.rooms);
      setRooms((current) => {
        const mergedRooms = mergeRoomsByRecency(serverRooms, current);
        return mergedRooms.length > 0 ? mergedRooms : current;
      });
      // Keep state updaters pure: React may replay the room updater during
      // rendering. Scheduling another state update inside it causes a loop.
      setActiveRoomId((activeId) => activeId || serverRooms[0]?.id || "");

      hasHydratedServerRoomsRef.current = true;
      setRoomSyncStatus(
        serverRooms.length > 0
          ? t("chat.roomSyncLoaded")
          : t("chat.roomSyncSaved"),
      );
    } catch {
      if (hydrationRevisionRef.current !== revision) {
        return;
      }
      hasHydratedServerRoomsRef.current = true;
      setRoomSyncStatus(t("chat.roomSyncFailed"));
    }
  }

  async function syncRoomsToAccount(
    nextRooms: Array<ChatRoom>,
    syncEpoch: number,
    expectedStorageScopeKey: string,
    controller: AbortController,
  ) {
    const isCurrent = () =>
      roomSyncEpochRef.current === syncEpoch &&
      hydratedStorageScopeRef.current === expectedStorageScopeKey &&
      !controller.signal.aborted;
    try {
      const response = await fetch(chatRoomsApiUrl(workspaceId), {
        body: JSON.stringify({
          rooms: nextRooms.slice(0, 20),
        }),
        headers: {
          "content-type": "application/json",
        },
        method: "POST",
        signal: controller.signal,
      });

      if (!isCurrent()) return;

      if (response.status === 401) {
        setRoomSyncStatus(t("chat.roomSyncLocalOnly"));
        return;
      }

      if (!response.ok) {
        setRoomSyncStatus(t("chat.roomSyncFailed"));
        return;
      }

      const body = (await response.json()) as ChatRoomSyncResponse;
      if (!isCurrent()) return;
      setRoomSyncStatus(
        body.summary?.synced_rooms
          ? t("chat.roomSyncSaved")
          : t("chat.roomSyncLocalOnly"),
      );
    } catch {
      if (isCurrent()) setRoomSyncStatus(t("chat.roomSyncFailed"));
    } finally {
      if (roomSyncAbortRef.current === controller) {
        roomSyncAbortRef.current = null;
      }
    }
  }

  function addModelToRoom(modelId: string, replaceExisting = false) {
    if (!activeRoom) return;
    const updatedAt = new Date().toISOString();
    const updateRoom = (room: ChatRoom) =>
      addModelSelection(room, modelId, replaceExisting, updatedAt);
    const nextRoom = addModelSelection(
      activeRoom,
      modelId,
      replaceExisting,
      updatedAt,
    );
    if (nextRoom === activeRoom) return;
    if (!userId && historySavingEnabled) writeGuestModelHandoff(nextRoom);
    setRooms((current) =>
      current.map((room) =>
        room.id === activeRoom.id ? updateRoom(room) : room,
      ),
    );
  }

  function duplicateModelInRoom(instanceId: string) {
    if (!activeRoom) return;
    const duplicateId = createId();
    const updatedAt = new Date().toISOString();
    const updateRoom = (room: ChatRoom) =>
      duplicateModelSelection(room, instanceId, duplicateId, updatedAt);
    const nextRoom = duplicateModelSelection(
      activeRoom,
      instanceId,
      duplicateId,
      updatedAt,
    );
    if (nextRoom === activeRoom) return;
    if (!userId && historySavingEnabled) writeGuestModelHandoff(nextRoom);
    setRooms((current) =>
      current.map((room) =>
        room.id === activeRoom.id ? updateRoom(room) : room,
      ),
    );
  }

  function removeModelFromRoom(instanceId: string) {
    if (!activeRoom) return;
    const updatedAt = new Date().toISOString();
    const updateRoom = (room: ChatRoom) =>
      removeModelSelection(room, instanceId, updatedAt);
    const nextRoom = removeModelSelection(activeRoom, instanceId, updatedAt);
    if (nextRoom === activeRoom) return;
    if (!userId && historySavingEnabled) writeGuestModelHandoff(nextRoom);
    setRooms((current) =>
      current.map((room) =>
        room.id === activeRoom.id ? updateRoom(room) : room,
      ),
    );
  }

  function appendMessages(roomId: string, messages: Array<ChatMessage>) {
    setRooms((current) =>
      current.map((room) => {
        if (room.id !== roomId) {
          return room;
        }

        const nextMessages = [...room.messages, ...messages];
        return {
          ...room,
          messages: nextMessages,
          title:
            room.title === t("chat.newRoomTitle")
              ? createRoomTitle(nextMessages, t)
              : room.title,
          updatedAt: new Date().toISOString(),
        };
      }),
    );
  }

  function replaceMessage(
    roomId: string,
    messageId: string,
    patch: Pick<ChatMessage, "content" | "modelId" | "status"> &
      Partial<Pick<ChatMessage, "toolCalls" | "totalTokens" | "generationId">>,
  ) {
    setRooms((current) =>
      current.map((room) =>
        room.id === roomId
          ? {
              ...room,
              messages: room.messages.map((message) =>
                message.id === messageId
                  ? {
                      ...message,
                      ...patch,
                    }
                  : message,
              ),
              updatedAt: new Date().toISOString(),
            }
          : room,
      ),
    );
  }

  return {
    rooms: scopedRooms,
    setRooms,
    activeRoomId,
    setActiveRoomId,
    roomSearch,
    setRoomSearch,
    editingRoomId,
    editingRoomTitle,
    setEditingRoomTitle,
    roomActionStatus,
    roomSyncStatus,
    activeRoom,
    visibleRooms,
    createRoom,
    duplicateActiveRoom,
    branchRoom,
    clearActiveRoomModels,
    clearActiveRoomMessages,
    startRoomRename,
    cancelRoomRename,
    commitRoomRename,
    handleRoomTitleKeyDown,
    deleteRoom,
    deleteAllSavedRooms,
    addModelToRoom,
    removeModelFromRoom,
    duplicateModelInRoom,
    appendMessages,
    replaceMessage,
  };
}

function createDuplicateRoomTitle(title: string, rooms: Array<ChatRoom>) {
  const usedTitles = new Set(rooms.map((room) => room.title));
  let suffix = 2;
  while (usedTitles.has(`${title} · ${suffix}`)) suffix += 1;
  return `${title} · ${suffix}`;
}

function addModelSelection(
  room: ChatRoom,
  modelId: string,
  replaceExisting: boolean,
  updatedAt: string,
) {
  const instances = getModelInstances(room);
  const existing = instances.find((instance) => instance.modelId === modelId);
  if (!replaceExisting && !existing && instances.length >= 4) return room;
  const next = replaceExisting
    ? [existing ?? { id: modelId, modelId }]
    : existing
      ? [
          existing,
          ...instances.filter((instance) => instance.id !== existing.id),
        ]
      : [{ id: modelId, modelId }, ...instances];
  return {
    ...room,
    modelIds: [...new Set(next.map((instance) => instance.modelId))],
    ...(room.modelInstances ? { modelInstances: next } : {}),
    updatedAt,
  };
}

function duplicateModelSelection(
  room: ChatRoom,
  instanceId: string,
  duplicateId: string,
  updatedAt: string,
) {
  const instances = getModelInstances(room);
  const source = instances.find((instance) => instance.id === instanceId);
  if (!source || instances.length >= 4) return room;
  const next = [...instances];
  next.splice(instances.indexOf(source) + 1, 0, {
    id: duplicateId,
    modelId: source.modelId,
  });
  return { ...room, modelInstances: next, updatedAt };
}

function removeModelSelection(
  room: ChatRoom,
  instanceId: string,
  updatedAt: string,
) {
  const instances = getModelInstances(room);
  const next = instances.filter((instance) => instance.id !== instanceId);
  if (next.length === instances.length) return room;
  return {
    ...room,
    modelIds: [...new Set(next.map((instance) => instance.modelId))],
    ...(room.modelInstances ? { modelInstances: next } : {}),
    updatedAt,
  };
}

function writeGuestModelHandoff(room: ChatRoom) {
  const handoff: GuestModelHandoff = {
    modelIds: room.modelIds,
    modelInstances: getModelInstances(room),
    updatedAt: room.updatedAt,
  };
  window.localStorage.setItem(
    chatGuestModelHandoffStorageKey,
    JSON.stringify(handoff),
  );
}

function hasExplicitGuestModelSelection(room: ChatRoom) {
  return (
    room.modelIds.length !== 1 ||
    room.modelIds[0] !== fallbackModelId ||
    room.modelInstances !== undefined
  );
}

function readGuestModelHandoff(): GuestModelHandoff | null {
  try {
    const raw = window.localStorage.getItem(chatGuestModelHandoffStorageKey);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return null;
    }
    const record = parsed as Record<string, unknown>;
    const modelIds = readTextArray(record.modelIds, 4);
    const explicitlyEmptyModels =
      Array.isArray(record.modelIds) && record.modelIds.length === 0;
    const modelInstances = parseModelInstances(record.modelInstances, modelIds);
    const updatedAt = readText(record.updatedAt, 40);
    if (
      !updatedAt ||
      modelInstances === null ||
      modelInstances === undefined ||
      (modelIds.length === 0 && !explicitlyEmptyModels)
    ) {
      return null;
    }
    return { modelIds, modelInstances, updatedAt: readDateText(updatedAt) };
  } catch {
    return null;
  }
}

function applyGuestModelHandoff(input: {
  handoff: GuestModelHandoff;
  hasStoredRooms: boolean;
  rooms: Array<ChatRoom>;
  t: (key: string) => string;
}) {
  const room: ChatRoom = {
    id: createId(),
    messages: [],
    modelIds: input.handoff.modelIds,
    modelInstances: input.handoff.modelInstances,
    title: input.t("chat.newRoomTitle"),
    updatedAt: input.handoff.updatedAt,
  };

  if (!input.hasStoredRooms && input.rooms.length === 1) {
    return [room];
  }

  return [room, ...input.rooms].slice(0, 20);
}

function createEmptyRoom(t: (key: string) => string, defaultModelId = fallbackModelId): ChatRoom {
  return {
    id: createId(),
    messages: [],
    modelIds: [defaultModelId],
    title: t("chat.newRoomTitle"),
    updatedAt: new Date().toISOString(),
  };
}

function createId() {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function createRoomTitle(
  messages: Array<ChatMessage>,
  t: (key: string) => string,
) {
  const firstUserMessage = messages
    .find((message) => message.role === "user")
    ?.content.trim();

  if (!firstUserMessage) {
    return t("chat.newRoomTitle");
  }

  return firstUserMessage.length > 34
    ? `${firstUserMessage.slice(0, 34)}...`
    : firstUserMessage;
}

function readStoredRooms(
  storageKey: string,
  legacy: { allowLegacyMigration: boolean; userId: string },
): Array<ChatRoom> {
  try {
    const raw = window.localStorage.getItem(storageKey);
    if (!raw) {
      return readOwnedLegacyRooms(legacy);
    }

    const parsed = JSON.parse(raw) as Array<ChatRoom>;
    if (!Array.isArray(parsed)) {
      return [];
    }

    return normalizeSyncedRooms(parsed);
  } catch {
    return [];
  }
}

function readOwnedLegacyRooms(input: {
  allowLegacyMigration: boolean;
  userId: string;
}) {
  if (!input.allowLegacyMigration) {
    return [];
  }

  try {
    const raw = window.localStorage.getItem(chatRoomsStorageKey);
    if (!raw) {
      return [];
    }
    const parsed = JSON.parse(raw) as unknown;

    // Old unscoped arrays carry no owner proof and stay quarantined. An owned
    // envelope can be migrated safely, and only into that user's default scope.
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      if (Array.isArray(parsed)) {
        window.localStorage.setItem(
          chatRoomsLegacyQuarantineKey,
          JSON.stringify({
            object: "chat_rooms_legacy_quarantine",
            reason: "owner_unverifiable",
            status: "quarantined",
          }),
        );
      }
      return [];
    }
    const record = parsed as Record<string, unknown>;
    if (record.userId !== input.userId) {
      return [];
    }
    return normalizeSyncedRooms(record.rooms);
  } catch {
    return [];
  }
}

function normalizeSyncedRooms(value: unknown): Array<ChatRoom> {
  if (!Array.isArray(value)) {
    return [];
  }

  return value
    .map((room) => {
      if (!room || typeof room !== "object" || Array.isArray(room)) {
        return null;
      }

      const record = room as Record<string, unknown>;
      const id = readText(record.id, 160);
      const title = readText(record.title, 120) ?? "New chat";
      const modelIds = readTextArray(record.modelIds, 4);
      const explicitlyEmptyModels =
        Array.isArray(record.modelIds) && record.modelIds.length === 0;
      const modelInstances = parseModelInstances(
        record.modelInstances,
        modelIds,
      );
      const messages = normalizeSyncedMessages(record.messages);
      const updatedAt = readDateText(record.updatedAt);

      if (
        !id ||
        modelInstances === null ||
        (modelIds.length === 0 && !explicitlyEmptyModels)
      ) {
        return null;
      }

      return {
        id,
        messages,
        modelIds,
        ...(modelInstances ? { modelInstances } : {}),
        title,
        updatedAt,
      };
    })
    .filter((room): room is ChatRoom => room !== null)
    .slice(0, 20);
}

function normalizeSyncedMessages(value: unknown): Array<ChatMessage> {
  if (!Array.isArray(value)) {
    return [];
  }

  return value
    .map((message) => {
      if (!message || typeof message !== "object" || Array.isArray(message)) {
        return null;
      }

      const record = message as Record<string, unknown>;
      const content = readText(record.content, 8_000);
      const toolCalls = normalizeChatToolCalls(
        record.toolCalls ?? record.tool_calls,
      );
      const id = readText(record.id, 160);
      const role =
        record.role === "assistant" ||
        record.role === "system" ||
        record.role === "user"
          ? record.role
          : null;

      if ((!content && toolCalls.length === 0) || !id || !role) {
        return null;
      }

      const status =
        record.status === "error" ||
        record.status === "pending" ||
        record.status === "sent"
          ? record.status
          : undefined;

      const nextMessage: ChatMessage = {
        ...readChatMessageMetadata(record),
        content: content ?? "",
        createdAt: readDateText(record.createdAt),
        id,
        modelId: readText(record.modelId, 160) ?? undefined,
        modelInstanceId: readText(record.modelInstanceId, 160) ?? undefined,
        role,
        status,
        toolCalls: toolCalls.length > 0 ? toolCalls : undefined,
      };

      return nextMessage;
    })
    .filter((message): message is ChatMessage => message !== null)
    .slice(-80);
}

function mergeRoomsByRecency(
  serverRooms: Array<ChatRoom>,
  localRooms: Array<ChatRoom>,
) {
  const byId = new Map<string, ChatRoom>();

  for (const room of [...localRooms, ...serverRooms]) {
    const current = byId.get(room.id);
    if (
      !current ||
      Date.parse(room.updatedAt) >= Date.parse(current.updatedAt)
    ) {
      byId.set(room.id, room);
    }
  }

  return Array.from(byId.values())
    .sort(
      (left, right) => Date.parse(right.updatedAt) - Date.parse(left.updatedAt),
    )
    .slice(0, 20);
}

function readText(value: unknown, maxLength: number) {
  return typeof value === "string" && value.trim()
    ? value.trim().slice(0, maxLength)
    : null;
}

function chatRoomsApiUrl(workspaceId: string | undefined) {
  return workspaceId === undefined
    ? "/api/chat/rooms"
    : `/api/chat/rooms?workspace_id=${encodeURIComponent(workspaceId)}`;
}

function readTextArray(value: unknown, maxItems: number) {
  if (!Array.isArray(value)) {
    return [];
  }

  return value
    .map((item) => readText(item, 160))
    .filter((item): item is string => item !== null)
    .slice(0, maxItems);
}

function readDateText(value: unknown) {
  if (typeof value === "string") {
    const date = new Date(value);
    if (!Number.isNaN(date.getTime())) {
      return date.toISOString();
    }
  }

  return new Date().toISOString();
}

function buildInitialRooms(input: {
  dashboardHandoff: DashboardHandoffSeed;
  storedRooms: Array<ChatRoom>;
  t: (key: string) => string;
}) {
  if (!input.dashboardHandoff) {
    return input.storedRooms.length > 0
      ? input.storedRooms
      : [createEmptyRoom(input.t)];
  }

  const handoffModel = input.dashboardHandoff.model;
  const room: ChatRoom = {
    id: createId(),
    messages: [],
    modelIds: [handoffModel],
    title: input.t("chat.dashboardHandoffRoomTitle"),
    updatedAt: new Date().toISOString(),
  };

  return [
    room,
    ...input.storedRooms.filter((storedRoom) => storedRoom.id !== room.id),
  ].slice(0, 20);
}
