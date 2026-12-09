import { getModelInstances } from "./model-instances";
import type { ChatMessage, ChatRoom } from "./use-chat-rooms";

export const chatRoomPortableObject = "wheelrouter.chat_room_export";
export const chatRoomPortableVersion = 1;

const maxImportBytes = 1024 * 1024;
const maxFutureSkewMs = 5 * 60 * 1000;

export type ChatRoomImportErrorReason =
  | "invalid_json"
  | "invalid_size"
  | "invalid_object"
  | "unsupported_version"
  | "invalid_exported_at"
  | "invalid_title"
  | "invalid_models"
  | "invalid_messages";

export type ChatRoomImportResult =
  | { ok: true; room: ChatRoom }
  | { ok: false; reason: ChatRoomImportErrorReason };

const rootKeys = new Set(["object", "version", "exported_at", "room"]);
const roomKeys = new Set(["title", "models", "messages"]);
const modelKeys = new Set(["key", "model_id"]);
const messageKeys = new Set([
  "role",
  "content",
  "created_at",
  "model_key",
  "total_tokens",
]);

export function serializeChatRoom(room: ChatRoom) {
  const instances = getModelInstances(room).slice(0, 4);
  const keysByInstanceId = new Map<string, string>();
  const keysByModelId = new Map<string, string>();
  const models = instances.map((instance, index) => {
    const key = `model-${index + 1}`;
    keysByInstanceId.set(instance.id, key);
    if (!keysByModelId.has(instance.modelId)) {
      keysByModelId.set(instance.modelId, key);
    }
    return { key, model_id: instance.modelId };
  });
  const messages = room.messages
    .filter(
      (message): message is ChatMessage & { role: "assistant" | "user" } =>
        (message.role === "assistant" || message.role === "user") &&
        message.content.length >= 1 &&
        message.content.length <= 8_000,
    )
    .slice(-80)
    .map((message) => {
      const modelKey = message.modelInstanceId
        ? keysByInstanceId.get(message.modelInstanceId)
        : message.modelId
          ? keysByModelId.get(message.modelId)
          : undefined;
      return {
        role: message.role,
        content: message.content,
        created_at: normalizeExportDate(message.createdAt),
        ...(modelKey ? { model_key: modelKey } : {}),
        ...(message.totalTokens === undefined ||
        !Number.isSafeInteger(message.totalTokens) ||
        message.totalTokens < 0 ||
        message.totalTokens > 1_000_000_000_000
          ? {}
          : { total_tokens: message.totalTokens }),
      };
    });
  return JSON.stringify(
    {
      object: chatRoomPortableObject,
      version: chatRoomPortableVersion,
      exported_at: new Date().toISOString(),
      room: {
        title: room.title.trim().slice(0, 120) || "Imported chat",
        models,
        messages,
      },
    },
    null,
    2,
  );
}

export function parseChatRoom(input: string | unknown): ChatRoomImportResult {
  let value: unknown = input;
  if (typeof input === "string") {
    if (new TextEncoder().encode(input).byteLength > maxImportBytes) {
      return { ok: false, reason: "invalid_size" };
    }
    try {
      value = JSON.parse(input) as unknown;
    } catch {
      return { ok: false, reason: "invalid_json" };
    }
  }
  if (!isRecord(value) || !hasOnlyKeys(value, rootKeys)) {
    return { ok: false, reason: "invalid_object" };
  }
  if (value.object !== chatRoomPortableObject) {
    return { ok: false, reason: "invalid_object" };
  }
  if (value.version !== chatRoomPortableVersion) {
    return { ok: false, reason: "unsupported_version" };
  }
  if (!readDate(value.exported_at)) {
    return { ok: false, reason: "invalid_exported_at" };
  }
  if (!isRecord(value.room) || !hasOnlyKeys(value.room, roomKeys)) {
    return { ok: false, reason: "invalid_object" };
  }
  const title = readTrimmedText(value.room.title, 120);
  if (!title) return { ok: false, reason: "invalid_title" };
  const parsedModels = parseModels(value.room.models);
  if (!parsedModels) return { ok: false, reason: "invalid_models" };
  const messages = parseMessages(value.room.messages, parsedModels.byKey);
  if (!messages) return { ok: false, reason: "invalid_messages" };

  return {
    ok: true,
    room: {
      id: createId(),
      title,
      modelIds: [
        ...new Set(parsedModels.instances.map((instance) => instance.modelId)),
      ],
      modelInstances: parsedModels.instances.map((instance) => ({ ...instance })),
      messages,
      updatedAt: new Date().toISOString(),
    },
  };
}

export function createChatRoomExportFilename(
  title: string,
  now: Date = new Date(),
) {
  const slug =
    title
      .normalize("NFKC")
      .replace(/[\u0000-\u001f\u007f/\\]+/g, " ")
      .toLocaleLowerCase("en-US")
      .replace(/[^\p{L}\p{N}]+/gu, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 48)
      .replace(/-+$/g, "") || "room";
  const date = Number.isNaN(now.getTime()) ? new Date() : now;
  return `wheelrouter-chat-${slug}-${date.toISOString().slice(0, 10)}.json`;
}

function parseModels(value: unknown) {
  if (!Array.isArray(value) || value.length > 4) return null;
  const keys = new Set<string>();
  const byKey = new Map<string, { id: string; modelId: string }>();
  const instances: Array<{ id: string; modelId: string }> = [];
  for (const item of value) {
    if (!isRecord(item) || !hasOnlyKeys(item, modelKeys)) return null;
    const key = readTrimmedText(item.key, 64);
    const modelId = readTrimmedText(item.model_id, 160);
    if (!key || !modelId || keys.has(key)) return null;
    keys.add(key);
    const instance = { id: createId(), modelId };
    instances.push(instance);
    byKey.set(key, instance);
  }
  return { byKey, instances };
}

function parseMessages(
  value: unknown,
  modelsByKey: Map<string, { id: string; modelId: string }>,
) {
  if (!Array.isArray(value) || value.length > 80) return null;
  const messages: ChatMessage[] = [];
  for (const item of value) {
    if (!isRecord(item) || !hasOnlyKeys(item, messageKeys)) return null;
    if (item.role !== "assistant" && item.role !== "user") return null;
    if (
      typeof item.content !== "string" ||
      item.content.length < 1 ||
      item.content.length > 8_000
    ) {
      return null;
    }
    const createdAt = readDate(item.created_at);
    if (!createdAt) return null;
    let model: { id: string; modelId: string } | undefined;
    if (item.model_key !== undefined) {
      const modelKey = readTrimmedText(item.model_key, 64);
      if (!modelKey) return null;
      model = modelsByKey.get(modelKey);
      if (!model) return null;
    }
    const totalTokens = readTotalTokens(item.total_tokens);
    if (totalTokens === null) return null;
    messages.push({
      id: createId(),
      role: item.role,
      content: item.content,
      createdAt,
      ...(model
        ? { modelId: model.modelId, modelInstanceId: model.id }
        : {}),
      ...(totalTokens === undefined ? {} : { totalTokens }),
    });
  }
  return messages;
}

function readTrimmedText(value: unknown, maxLength: number) {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length >= 1 && trimmed.length <= maxLength ? trimmed : null;
}

function readDate(value: unknown) {
  if (typeof value !== "string") return null;
  const date = new Date(value);
  if (
    Number.isNaN(date.getTime()) ||
    date.getTime() > Date.now() + maxFutureSkewMs
  ) {
    return null;
  }
  return date.toISOString();
}

function normalizeExportDate(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? new Date().toISOString()
    : date.toISOString();
}

function readTotalTokens(value: unknown) {
  if (value === undefined) return undefined;
  return typeof value === "number" &&
    Number.isSafeInteger(value) &&
    value >= 0 &&
    value <= 1_000_000_000_000
    ? value
    : null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function hasOnlyKeys(record: Record<string, unknown>, keys: Set<string>) {
  return Object.keys(record).every((key) => keys.has(key));
}

function createId() {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}
