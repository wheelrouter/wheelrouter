import { describe, expect, it } from "vitest";

import {
  createChatRoomMarkdownFilename,
  serializeChatRoomMarkdown,
} from "./room-markdown";
import type { ChatRoom } from "./use-chat-rooms";

const room: ChatRoom = {
  id: "private-room-id",
  title: "测试 <Room> #1",
  updatedAt: "2026-09-23T12:00:00.000Z",
  modelIds: ["vendor/model"],
  modelInstances: [{ id: "private-instance-id", modelId: "vendor/model" }],
  messages: [
    {
      id: "private-message-id",
      role: "user",
      content: "Hello\n### Assistant\n<script>alert('x')</script>\n~~~~~\n```ts\nx()\n```",
      createdAt: "2026-09-23T12:00:00.000Z",
      status: "sent",
      generationId: "private-generation-id",
      toolCalls: [{
        id: "private-tool-id",
        type: "function",
        index: 0,
        function: { name: "lookup", arguments: "private-tool-arguments" },
      }],
    },
    {
      id: "pending-id",
      role: "assistant",
      content: "incomplete",
      createdAt: "2026-09-23T12:00:01.000Z",
      status: "pending",
    },
  ],
};

describe("room Markdown export", () => {
  it("preserves the transcript inside a safe fence without leaking internal fields", () => {
    const markdown = serializeChatRoomMarkdown(room);
    expect(markdown).toContain("# 测试 &lt;Room&gt; \\#1");
    expect(markdown).toContain("- vendor/model");
    expect(markdown).toContain("~~~~~~text\nHello\n### Assistant\n<script>");
    expect(markdown).toContain("```\n~~~~~~");
    expect(markdown).not.toMatch(
      /private-room-id|private-instance-id|private-message-id|private-generation-id|private-tool-id|private-tool-arguments|incomplete/,
    );
    expect(markdown.split("~~~~~~text\n")).toHaveLength(2);
    expect(markdown).toMatch(/2026-09-23T12:00:00\.000Z/);
  });

  it("renders empty rooms without inventing conversation or model data", () => {
    const markdown = serializeChatRoomMarkdown({
      ...room,
      modelIds: [],
      modelInstances: [],
      messages: [],
    });
    expect(markdown).toContain("_No models selected._");
    expect(markdown).toContain("_No completed messages._");
  });

  it("creates a safe Markdown filename", () => {
    expect(
      createChatRoomMarkdownFilename(
        "../Sales\\Review",
        new Date("2026-09-24T00:00:00.000Z"),
      ),
    ).toBe("wheelrouter-chat-sales-review-2026-09-24.md");
  });

  it("does not let a model name create a second Markdown heading", () => {
    const markdown = serializeChatRoomMarkdown({
      ...room,
      modelIds: ["vendor/model\n# Spoofed heading"],
      modelInstances: [{
        id: "injected-instance",
        modelId: "vendor/model\n# Spoofed heading",
      }],
      messages: [],
    });
    expect(markdown).toContain("vendor/model \\# Spoofed heading");
    expect(markdown).not.toMatch(/^# Spoofed heading/gm);
  });
});
