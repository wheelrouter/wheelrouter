import { describe, expect, it } from "vitest";
import {
  createChatRoomExportFilename,
  parseChatRoom,
  serializeChatRoom,
} from "#/lib/chat/room-portability";
import type { ChatRoom } from "#/lib/chat/use-chat-rooms";

const source: ChatRoom = {
  id: "room-secret",
  title: "Portable room",
  updatedAt: "2026-09-23T10:00:02.000Z",
  modelIds: ["vendor/model"],
  modelInstances: [{ id: "instance-secret", modelId: "vendor/model" }],
  messages: [{
    id: "message-secret", role: "assistant", content: "  whitespace  ",
    createdAt: "2026-09-23T10:00:00.000Z", modelId: "vendor/model",
    modelInstanceId: "instance-secret", generationId: "generation-secret",
    status: "sent", totalTokens: 42,
    toolCalls: [{ id: "tool-secret", index: 0, type: "function", function: { name: "lookup", arguments: "secret" } }],
  }],
};

describe("Chat room portability", () => {
  it("exports only the public v1 schema and imports fresh identities", () => {
    const exported = serializeChatRoom({ ...source, authorization: "Bearer secret", userId: "user-secret" } as ChatRoom);
    const value = JSON.parse(exported);
    expect(value).toMatchObject({ object: "wheelrouter.chat_room_export", version: 1, room: {
      title: "Portable room", models: [{ key: "model-1", model_id: "vendor/model" }],
      messages: [{ role: "assistant", content: "  whitespace  ", model_key: "model-1", total_tokens: 42 }],
    }});
    expect(JSON.stringify(value)).not.toMatch(/room-secret|instance-secret|message-secret|generation-secret|tool-secret|Bearer|user-secret|status/);
    const result = parseChatRoom(exported);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.room.id).not.toBe(source.id);
    expect(result.room.messages[0].id).not.toBe(source.messages[0].id);
    expect(result.room.modelInstances?.[0].id).not.toBe(source.modelInstances?.[0].id);
    expect(result.room.messages[0].modelInstanceId).toBe(result.room.modelInstances?.[0].id);
    expect(result.room.messages[0].content).toBe("  whitespace  ");
  });

  it.each([
    ["invalid_json", "{"],
    ["invalid_object", []],
    ["unsupported_version", { ...JSON.parse(serializeChatRoom(source)), version: 2 }],
    ["invalid_object", { ...JSON.parse(serializeChatRoom(source)), authorization: "secret" }],
  ])("returns stable %s", (reason, input) => {
    expect(parseChatRoom(input)).toEqual({ ok: false, reason });
  });

  it("atomically rejects nested extras, limits, dangling keys and future dates", () => {
    const value = JSON.parse(serializeChatRoom(source));
    const invalid = (room: unknown, reason: string) => expect(parseChatRoom({ ...value, room })).toEqual({ ok: false, reason });
    invalid({ ...value.room, workspace_id: "secret" }, "invalid_object");
    invalid({ ...value.room, models: [{ ...value.room.models[0], id: "secret" }] }, "invalid_models");
    invalid({ ...value.room, messages: [{ ...value.room.messages[0], status: "sent" }] }, "invalid_messages");
    invalid({ ...value.room, models: Array.from({ length: 5 }, (_, i) => ({ key: `m-${i}`, model_id: `v/m-${i}` })) }, "invalid_models");
    invalid({ ...value.room, messages: [{ ...value.room.messages[0], model_key: "missing" }] }, "invalid_messages");
    invalid({ ...value.room, messages: Array.from({ length: 81 }, () => ({ role: "user", content: "x", created_at: "2026-09-23T10:00:00Z" })) }, "invalid_messages");
    invalid({ ...value.room, messages: [{ ...value.room.messages[0], content: "x".repeat(8001) }] }, "invalid_messages");
    invalid({ ...value.room, messages: [{ ...value.room.messages[0], total_tokens: 1_000_000_000_001 }] }, "invalid_messages");
    const future = new Date(Date.now() + 10 * 60 * 1000).toISOString();
    expect(parseChatRoom({ ...value, exported_at: future })).toEqual({ ok: false, reason: "invalid_exported_at" });
    invalid({ ...value.room, messages: [{ ...value.room.messages[0], created_at: future }] }, "invalid_messages");
    expect(parseChatRoom(`{"x":"${"界".repeat(400_000)}"}`)).toEqual({ ok: false, reason: "invalid_size" });
  });

  it("creates a path-safe dated filename with a 48-character slug", () => {
    expect(createChatRoomExportFilename("Quarterly / Revenue\\Plan\u0000", new Date("2026-09-24T01:00:00Z")))
      .toBe("wheelrouter-chat-quarterly-revenue-plan-2026-09-24.json");
    const filename = createChatRoomExportFilename("a".repeat(80), new Date("2026-09-24"));
    expect(filename.slice(17, -16)).toHaveLength(48);
    expect(filename).not.toMatch(/[\\/\u0000-\u001f]/);
  });

  it("omits tool-only runtime turns that cannot be safely reconstructed", () => {
    const exported = JSON.parse(
      serializeChatRoom({
        ...source,
        messages: [{ ...source.messages[0], content: "" }],
      }),
    );
    expect(exported.room.messages).toEqual([]);
    expect(parseChatRoom(exported).ok).toBe(true);
  });
});
