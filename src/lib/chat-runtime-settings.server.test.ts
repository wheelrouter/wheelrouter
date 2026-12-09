import { describe, expect, it } from "vitest";

import {
  applyChatRuntimeBehavior,
  parseChatRuntimeSettingsPatch,
} from "#/lib/chat-runtime-settings.server";

describe("Chat runtime settings contract", () => {
  it("accepts available server-tool toggles and bounded room context", () => {
    expect(
      parseChatRuntimeSettingsPatch({
        chat_memory: { enabled: false, max_context_messages: 12 },
        server_tools: {
          "openrouter:datetime": true,
          "openrouter:web_fetch": true,
        },
      }),
    ).toEqual({
      ok: true,
      patch: {
        datetimeEnabled: true,
        memoryEnabled: false,
        memoryMaxMessages: 12,
        serverTools: {
          "openrouter:datetime": true,
          "openrouter:web_fetch": true,
        },
      },
    });
  });

  it.each([
    "openrouter:web_search",
    "openrouter:fusion",
    "openrouter:advisor",
    "openrouter:subagent",
    "openrouter:shell",
  ])("fails closed when %s is enabled", (id) => {
    const result = parseChatRuntimeSettingsPatch({
      server_tools: { [id]: true },
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.message).toContain("cannot be enabled");
  });

  it("rejects an unbounded context window", () => {
    const result = parseChatRuntimeSettingsPatch({
      chat_memory: { max_context_messages: 81 },
    });
    expect(result.ok).toBe(false);
  });

  it("keeps trusted instructions, trims old room messages, and enables Datetime", () => {
    const body = applyChatRuntimeBehavior(
      {
        messages: [
          { content: "system", role: "system" },
          { content: "old", role: "user" },
          { content: "old answer", role: "assistant" },
          { content: "current", role: "user" },
        ],
        model: "test/model",
        tools: [{ function: { name: "lookup" }, type: "function" }],
      },
      {
        datetimeEnabled: true,
        enabledServerTools: ["openrouter:datetime", "openrouter:web_fetch"],
        memoryEnabled: false,
        memoryMaxMessages: 8,
      },
    );

    expect(body.messages).toEqual([
      { content: "system", role: "system" },
      { content: "current", role: "user" },
    ]);
    expect(body.tools).toEqual([
      { function: { name: "lookup" }, type: "function" },
      { type: "openrouter:datetime" },
      { type: "openrouter:web_fetch" },
    ]);
  });

  it("does not duplicate an explicit Datetime tool", () => {
    const body = applyChatRuntimeBehavior(
      { tools: [{ type: "openrouter:datetime" }] },
      {
        datetimeEnabled: true,
        enabledServerTools: ["openrouter:datetime"],
        memoryEnabled: true,
        memoryMaxMessages: 8,
      },
    );
    expect(body.tools).toEqual([{ type: "openrouter:datetime" }]);
  });
});
