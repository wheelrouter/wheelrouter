import { getModelInstances } from "./model-instances";
import { createChatRoomExportFilename } from "./room-portability";
import type { ChatRoom } from "./use-chat-rooms";

/**
 * A human-readable transcript, not a backup format. Text is fenced with a
 * delimiter longer than any delimiter in the message so untrusted content
 * cannot escape into transcript headings or raw Markdown/HTML.
 */
export function serializeChatRoomMarkdown(room: ChatRoom): string {
  const lines = [
    `# ${escapeInline(room.title.replace(/\s+/g, " ").trim() || "Chat")}`,
    "",
    "## Models",
    "",
  ];
  const models = getModelInstances(room).slice(0, 4);
  if (models.length === 0) {
    lines.push("_No models selected._");
  } else {
    for (const model of models) {
      lines.push(`- ${escapeInline(model.modelId)}`);
    }
  }
  lines.push("", "## Conversation", "");

  const messages = room.messages.filter(
    (message) =>
      (message.role === "user" || message.role === "assistant") &&
      message.status !== "pending" &&
      message.status !== "error" &&
      message.content.length > 0,
  );
  if (messages.length === 0) {
    lines.push("_No completed messages._", "");
  }
  for (const message of messages) {
    const role = message.role === "user" ? "User" : "Assistant";
    const model = message.modelId
      ? ` · ${escapeInline(message.modelId)}`
      : "";
    const timestamp = safeTimestamp(message.createdAt);
    lines.push(
      `### ${role}${model}${timestamp ? ` · ${timestamp}` : ""}`,
      "",
    );
    const fence = "~".repeat(
      Math.max(3, ...Array.from(message.content.matchAll(/~+/g), ([run]) => run.length + 1)),
    );
    lines.push(`${fence}text`, message.content, fence, "");
  }
  return `${lines.join("\n").trimEnd()}\n`;
}

export function createChatRoomMarkdownFilename(
  title: string,
  now: Date = new Date(),
): string {
  return createChatRoomExportFilename(title, now).replace(/\.json$/, ".md");
}

function escapeInline(value: string): string {
  return value
    .replace(/\s+/g, " ")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/([\\`*_{}\[\]()#+.!|~-])/g, "\\$1");
}

function safeTimestamp(value: string): string | null {
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
}
