export interface ChatDisplayPreferences {
  density: "comfortable" | "compact";
  lineWidth: "standard" | "wide";
}

export const defaultChatDisplayPreferences: ChatDisplayPreferences = {
  density: "comfortable",
  lineWidth: "standard",
};

const chatDisplayPreferencesStorageKey =
  "ai-gateway-chat-display-preferences:v1";

type ChatDisplayPreferencesStorage = Pick<Storage, "getItem" | "setItem">;

export function chatDisplayPreferencesStorageKeyForScope(
  userId: string,
  workspaceId: string,
) {
  return `${chatDisplayPreferencesStorageKey}:${encodeURIComponent(userId)}:${encodeURIComponent(workspaceId)}`;
}

export function normalizeChatDisplayPreferences(
  value: unknown,
): ChatDisplayPreferences {
  if (!isRecord(value)) {
    return { ...defaultChatDisplayPreferences };
  }

  return {
    density:
      value.density === "comfortable" || value.density === "compact"
        ? value.density
        : defaultChatDisplayPreferences.density,
    lineWidth:
      value.lineWidth === "standard" || value.lineWidth === "wide"
        ? value.lineWidth
        : defaultChatDisplayPreferences.lineWidth,
  };
}

export function readChatDisplayPreferences(
  userId: string,
  workspaceId: string,
  storage: ChatDisplayPreferencesStorage | null = browserStorage(),
): ChatDisplayPreferences {
  if (!storage) {
    return { ...defaultChatDisplayPreferences };
  }

  try {
    const storedValue = storage.getItem(
      chatDisplayPreferencesStorageKeyForScope(userId, workspaceId),
    );

    if (storedValue === null) {
      return { ...defaultChatDisplayPreferences };
    }

    return normalizeChatDisplayPreferences(JSON.parse(storedValue));
  } catch {
    return { ...defaultChatDisplayPreferences };
  }
}

export function writeChatDisplayPreferences(
  userId: string,
  workspaceId: string,
  preferences: ChatDisplayPreferences,
  storage: ChatDisplayPreferencesStorage | null = browserStorage(),
) {
  if (!storage) {
    return false;
  }

  const normalizedPreferences = normalizeChatDisplayPreferences(preferences);

  try {
    storage.setItem(
      chatDisplayPreferencesStorageKeyForScope(userId, workspaceId),
      JSON.stringify(normalizedPreferences),
    );
    return true;
  } catch {
    return false;
  }
}

function browserStorage(): ChatDisplayPreferencesStorage | null {
  if (typeof window === "undefined") {
    return null;
  }

  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
