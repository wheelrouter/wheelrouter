import { describe, expect, it, vi } from "vitest";

import {
  chatDisplayPreferencesStorageKeyForScope,
  defaultChatDisplayPreferences,
  normalizeChatDisplayPreferences,
  readChatDisplayPreferences,
  writeChatDisplayPreferences,
} from "./display-preferences";

function createStorage(initialValues: Record<string, string> = {}) {
  const values = new Map(Object.entries(initialValues));

  return {
    getItem: vi.fn((key: string) => values.get(key) ?? null),
    setItem: vi.fn((key: string, value: string) => {
      values.set(key, value);
    }),
  };
}

describe("chat display preferences", () => {
  it("builds isolated and URL-safe user/workspace storage keys", () => {
    expect(
      chatDisplayPreferencesStorageKeyForScope("user/a", "workspace/a"),
    ).not.toBe(
      chatDisplayPreferencesStorageKeyForScope("user/a", "workspace/b"),
    );
    expect(
      chatDisplayPreferencesStorageKeyForScope("user/a", "workspace/a"),
    ).not.toBe(
      chatDisplayPreferencesStorageKeyForScope("user/b", "workspace/a"),
    );
    expect(
      chatDisplayPreferencesStorageKeyForScope("user/a", "workspace/a"),
    ).toContain("user%2Fa:workspace%2Fa");
  });

  it("reads and writes only the supported preference fields", () => {
    const storage = createStorage();

    expect(
      writeChatDisplayPreferences(
        "user-a",
        "workspace-a",
        { density: "compact", lineWidth: "wide" },
        storage,
      ),
    ).toBe(true);
    expect(
      readChatDisplayPreferences("user-a", "workspace-a", storage),
    ).toEqual({ density: "compact", lineWidth: "wide" });

    const serialized = storage.setItem.mock.calls[0]?.[1];
    expect(JSON.parse(serialized ?? "null")).toEqual({
      density: "compact",
      lineWidth: "wide",
    });
  });

  it("keeps preferences isolated across users and workspaces", () => {
    const storage = createStorage();

    writeChatDisplayPreferences(
      "user-a",
      "workspace-a",
      { density: "compact", lineWidth: "standard" },
      storage,
    );
    writeChatDisplayPreferences(
      "user-a",
      "workspace-b",
      { density: "comfortable", lineWidth: "wide" },
      storage,
    );

    expect(
      readChatDisplayPreferences("user-a", "workspace-a", storage),
    ).toEqual({ density: "compact", lineWidth: "standard" });
    expect(
      readChatDisplayPreferences("user-a", "workspace-b", storage),
    ).toEqual({ density: "comfortable", lineWidth: "wide" });
    expect(
      readChatDisplayPreferences("user-b", "workspace-a", storage),
    ).toEqual(defaultChatDisplayPreferences);
  });

  it.each([
    null,
    undefined,
    [],
    "compact",
    42,
    { density: "dense", lineWidth: "full" },
  ])("normalizes invalid or legacy values safely: %j", (value) => {
    expect(normalizeChatDisplayPreferences(value)).toEqual(
      defaultChatDisplayPreferences,
    );
  });

  it("preserves valid fields while defaulting invalid fields", () => {
    expect(
      normalizeChatDisplayPreferences({
        density: "compact",
        lineWidth: "legacy-wide",
        messages: ["must not persist"],
        apiKey: "must not persist",
      }),
    ).toEqual({ density: "compact", lineWidth: "standard" });
  });

  it("falls back when stored JSON is malformed or storage throws", () => {
    const malformedKey = chatDisplayPreferencesStorageKeyForScope(
      "user-a",
      "workspace-a",
    );
    const malformedStorage = createStorage({ [malformedKey]: "{" });
    const throwingStorage = {
      getItem: vi.fn(() => {
        throw new Error("storage unavailable");
      }),
      setItem: vi.fn(() => {
        throw new Error("storage unavailable");
      }),
    };

    expect(
      readChatDisplayPreferences("user-a", "workspace-a", malformedStorage),
    ).toEqual(defaultChatDisplayPreferences);
    expect(
      readChatDisplayPreferences("user-a", "workspace-a", throwingStorage),
    ).toEqual(defaultChatDisplayPreferences);
    expect(
      writeChatDisplayPreferences(
        "user-a",
        "workspace-a",
        defaultChatDisplayPreferences,
        throwingStorage,
      ),
    ).toBe(false);
  });

  it("does not require browser storage during SSR", () => {
    expect(readChatDisplayPreferences("user-a", "workspace-a", null)).toEqual(
      defaultChatDisplayPreferences,
    );
    expect(
      writeChatDisplayPreferences(
        "user-a",
        "workspace-a",
        defaultChatDisplayPreferences,
        null,
      ),
    ).toBe(false);
  });
});
