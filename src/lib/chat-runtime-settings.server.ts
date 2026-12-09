import { and, eq, or } from "drizzle-orm";

import { db } from "#/db";
import { chatRuntimeSetting, workspace, workspaceMember } from "#/db/schema";
import {
  listChatServerToolCapabilities,
  type ChatServerToolId,
} from "#/lib/ai/server-tools";
import { readCurrentSession } from "#/lib/session.server";
import {
  evaluateWorkspaceCapability,
  parseWorkspaceDeveloperBillingRolesEnabled,
} from "#/lib/workspace-capabilities";

const DEFAULT_MEMORY_MAX_MESSAGES = 8;
const MAX_MEMORY_MESSAGES = 80;

export type ChatRuntimeBehavior = {
  datetimeEnabled: boolean;
  enabledServerTools: ChatServerToolId[];
  memoryEnabled: boolean;
  memoryMaxMessages: number;
};

export type ChatRuntimeSettingsPatch = {
  datetimeEnabled?: boolean;
  serverTools?: Partial<Record<ChatServerToolId, boolean>>;
  memoryEnabled?: boolean;
  memoryMaxMessages?: number;
};

export type ChatRuntimeSettingsResponse = ReturnType<
  typeof buildChatRuntimeSettingsResponse
>;

type ResolvedScope =
  | { canWrite: true; id: string; role: "owner"; type: "user" }
  | {
      canWrite: boolean;
      id: string;
      role: "admin" | "member" | "owner" | "viewer";
      type: "workspace";
    };

type ChatRuntimeSettingsTransaction = Parameters<
  Parameters<typeof db.transaction>[0]
>[0];

const DEFAULT_BEHAVIOR: ChatRuntimeBehavior = {
  datetimeEnabled: false,
  enabledServerTools: [],
  memoryEnabled: true,
  memoryMaxMessages: DEFAULT_MEMORY_MAX_MESSAGES,
};

export async function readChatRuntimeSettingsForUser(
  userId: string,
  workspaceId?: string,
): Promise<ChatRuntimeSettingsResponse | null> {
  if (!workspaceId) {
    const scope = personalScope(userId);
    const behavior = await readBehavior(db, scope);
    return buildChatRuntimeSettingsResponse(scope, behavior);
  }

  return db.transaction(async (tx) => {
    const access = await lockWorkspaceSettingsAccess(tx, userId, workspaceId);
    if (!access || !access.canRead) return null;
    const behavior = await readBehavior(tx, access.scope);
    return buildChatRuntimeSettingsResponse(access.scope, behavior);
  });
}

export async function applyChatRuntimeSettingsToRequestForCurrentUser(
  request: Request,
  workspaceId?: string,
) {
  const session = await readCurrentSession();
  if (!session) throw new Response("Unauthorized", { status: 401 });
  const settings = await readChatRuntimeSettingsForUser(
    session.user.id,
    workspaceId,
  );
  if (!settings) throw new Response("Workspace not found", { status: 404 });

  let body: unknown;
  try {
    body = await request.clone().json();
  } catch {
    return request;
  }
  if (!isRecord(body)) return request;

  const configuredBody = applyChatRuntimeBehavior(
    body,
    behaviorFromSettings(settings),
  );
  const headers = new Headers(request.headers);
  headers.set("content-type", "application/json");
  return new Request(request.url, {
    body: JSON.stringify(configuredBody),
    headers,
    method: request.method,
    signal: request.signal,
  });
}

export async function updateChatRuntimeSettingsForUser(
  userId: string,
  workspaceId: string | undefined,
  patch: ChatRuntimeSettingsPatch,
): Promise<ChatRuntimeSettingsResponse | { error: "forbidden" | "not_found" }> {
  if (!workspaceId) {
    return updateBehavior(db, personalScope(userId), patch);
  }

  return db.transaction(async (tx) => {
    const access = await lockWorkspaceSettingsAccess(tx, userId, workspaceId);
    if (!access) return { error: "not_found" as const };
    if (!access.canWrite) {
      return {
        error: access.canRead ? ("forbidden" as const) : ("not_found" as const),
      };
    }
    return updateBehavior(tx, access.scope, patch);
  });
}

export function parseChatRuntimeSettingsPatch(body: Record<string, unknown>) {
  const patch: ChatRuntimeSettingsPatch = {};
  const serverTools = body.server_tools;
  const chatMemory = body.chat_memory;

  if (serverTools !== undefined) {
    if (!isRecord(serverTools)) {
      return invalid("server_tools must be an object.");
    }
    const capabilities = listChatServerToolCapabilities().data;
    const capabilityById = new Map(
      capabilities.map((capability) => [capability.id, capability]),
    );
    const parsedTools: Partial<Record<ChatServerToolId, boolean>> = {};
    for (const [id, enabled] of Object.entries(serverTools)) {
      if (typeof enabled !== "boolean") {
        return invalid(`server_tools.${id} must be a boolean.`);
      }
      const capability = capabilityById.get(id as ChatServerToolId);
      if (!capability) {
        return invalid(`${id} is not a supported server tool.`);
      }
      if (enabled && capability.status !== "available") {
        return invalid(`${id} is unavailable and cannot be enabled.`);
      }
      parsedTools[capability.id] = enabled;
    }
    patch.serverTools = parsedTools;
    if (parsedTools["openrouter:datetime"] !== undefined) {
      patch.datetimeEnabled = parsedTools["openrouter:datetime"];
    }
  }

  if (chatMemory !== undefined) {
    if (!isRecord(chatMemory)) {
      return invalid("chat_memory must be an object.");
    }
    if (chatMemory.enabled !== undefined) {
      if (typeof chatMemory.enabled !== "boolean") {
        return invalid("chat_memory.enabled must be a boolean.");
      }
      patch.memoryEnabled = chatMemory.enabled;
    }
    if (chatMemory.max_context_messages !== undefined) {
      const value = chatMemory.max_context_messages;
      if (
        !Number.isInteger(value) ||
        (value as number) < 1 ||
        (value as number) > MAX_MEMORY_MESSAGES
      ) {
        return invalid(
          `chat_memory.max_context_messages must be an integer from 1 to ${MAX_MEMORY_MESSAGES}.`,
        );
      }
      patch.memoryMaxMessages = value as number;
    }
  }

  if (Object.keys(patch).length === 0) {
    return invalid("No supported Chat setting was provided.");
  }
  return { ok: true as const, patch };
}

export function applyChatRuntimeBehavior(
  body: Record<string, unknown>,
  behavior: ChatRuntimeBehavior,
) {
  const next = { ...body };
  if (Array.isArray(body.messages)) {
    next.messages = limitConversationMessages(
      body.messages,
      behavior.memoryEnabled ? behavior.memoryMaxMessages : 1,
    );
  }
  if (behavior.enabledServerTools.length > 0) {
    const tools = Array.isArray(body.tools) ? [...body.tools] : [];
    for (const id of behavior.enabledServerTools) {
      if (!tools.some((tool) => readToolType(tool) === id)) {
        tools.push({ type: id });
      }
    }
    next.tools = tools;
  }
  return next;
}

export function behaviorFromSettings(
  settings: ChatRuntimeSettingsResponse,
): ChatRuntimeBehavior {
  const enabledServerTools = settings.server_tools.data
    .filter((tool) => tool.enabled)
    .map((tool) => tool.id);
  return {
    datetimeEnabled: enabledServerTools.includes("openrouter:datetime"),
    enabledServerTools,
    memoryEnabled: settings.chat_memory.enabled,
    memoryMaxMessages: settings.chat_memory.max_context_messages,
  };
}

function buildChatRuntimeSettingsResponse(
  scope: ResolvedScope,
  behavior: ChatRuntimeBehavior,
) {
  return {
    chat_memory: {
      cross_room_recall: false as const,
      enabled: behavior.memoryEnabled,
      max_context_messages: behavior.memoryMaxMessages,
      max_stored_messages_per_room: 80,
      persisted_room_history: true as const,
    },
    object: "chat.runtime_settings" as const,
    scope: {
      can_write: scope.canWrite,
      id: scope.id,
      role: scope.role,
      type: scope.type,
    },
    server_tools: {
      data: listChatServerToolCapabilities().data.map((capability) => ({
        ...capability,
        enabled: behavior.enabledServerTools.includes(capability.id),
      })),
      object: "chat.server_tool_setting_list" as const,
    },
  };
}

function personalScope(userId: string): ResolvedScope {
  return { canWrite: true, id: userId, role: "owner", type: "user" };
}

async function lockWorkspaceSettingsAccess(
  tx: ChatRuntimeSettingsTransaction,
  userId: string,
  idOrSlug: string,
) {
  const [ownedWorkspace] = await tx
    .select({ id: workspace.id })
    .from(workspace)
    .where(
      and(
        eq(workspace.userId, userId),
        or(eq(workspace.id, idOrSlug), eq(workspace.slug, idOrSlug)),
      ),
    )
    .for("update")
    .limit(1);

  let workspaceId = ownedWorkspace?.id;
  let persistedRole: unknown = ownedWorkspace ? "owner" : null;
  if (!workspaceId) {
    const candidates = await tx
      .select({ workspaceId: workspace.id })
      .from(workspace)
      .innerJoin(
        workspaceMember,
        and(
          eq(workspaceMember.workspaceId, workspace.id),
          eq(workspaceMember.userId, userId),
        ),
      )
      .where(or(eq(workspace.id, idOrSlug), eq(workspace.slug, idOrSlug)))
      .limit(2);
    if (candidates.length !== 1) return null;

    workspaceId = candidates[0].workspaceId;
    const [lockedWorkspace] = await tx
      .select({ id: workspace.id })
      .from(workspace)
      .where(eq(workspace.id, workspaceId))
      .for("update")
      .limit(1);
    if (!lockedWorkspace) return null;

    const [member] = await tx
      .select({ role: workspaceMember.role })
      .from(workspaceMember)
      .where(
        and(
          eq(workspaceMember.workspaceId, workspaceId),
          eq(workspaceMember.userId, userId),
        ),
      )
      .for("update")
      .limit(1);
    persistedRole = member?.role;
  }

  const options = {
    developerBillingRolesEnabled: parseWorkspaceDeveloperBillingRolesEnabled(
      process.env.WORKSPACE_DEVELOPER_BILLING_ROLES_ENABLED,
    ),
  };
  const read = evaluateWorkspaceCapability(
    persistedRole,
    "workspace_settings_read",
    options,
  );
  const write = evaluateWorkspaceCapability(
    persistedRole,
    "workspace_settings_manage",
    options,
  );
  if (!read.role || !isSettingsRole(read.role)) return null;

  const canRead = read.decision === "allow";
  const canWrite = write.decision === "allow";
  return {
    canRead,
    canWrite,
    scope: {
      canWrite,
      id: workspaceId,
      role: read.role,
      type: "workspace" as const,
    },
  };
}

function isSettingsRole(
  role: string,
): role is "admin" | "member" | "owner" | "viewer" {
  return (
    role === "owner" ||
    role === "admin" ||
    role === "member" ||
    role === "viewer"
  );
}

type ChatRuntimeSettingsExecutor = Pick<
  ChatRuntimeSettingsTransaction,
  "insert" | "select"
>;

async function readBehavior(
  executor: ChatRuntimeSettingsExecutor,
  scope: ResolvedScope,
): Promise<ChatRuntimeBehavior> {
  const [row] = await executor
    .select()
    .from(chatRuntimeSetting)
    .where(eq(chatRuntimeSetting.id, scopeRowId(scope)))
    .limit(1);
  if (!row) return { ...DEFAULT_BEHAVIOR };
  return {
    datetimeEnabled: row.datetimeEnabled,
    enabledServerTools: normalizeEnabledServerTools(row.enabledServerTools),
    memoryEnabled: row.memoryEnabled,
    memoryMaxMessages: row.memoryMaxMessages,
  };
}

async function updateBehavior(
  executor: ChatRuntimeSettingsExecutor,
  scope: ResolvedScope,
  patch: ChatRuntimeSettingsPatch,
): Promise<ChatRuntimeSettingsResponse> {
  const current = await readBehavior(executor, scope);
  const enabledServerTools = new Set(current.enabledServerTools);
  for (const [id, enabled] of Object.entries(patch.serverTools ?? {})) {
    if (enabled) enabledServerTools.add(id as ChatServerToolId);
    else enabledServerTools.delete(id as ChatServerToolId);
  }
  const next: ChatRuntimeBehavior = {
    ...current,
    ...patch,
    datetimeEnabled: enabledServerTools.has("openrouter:datetime"),
    enabledServerTools: [...enabledServerTools],
  };
  const now = new Date();
  const values = {
    datetimeEnabled: next.datetimeEnabled,
    enabledServerTools: next.enabledServerTools,
    memoryEnabled: next.memoryEnabled,
    memoryMaxMessages: next.memoryMaxMessages,
    updatedAt: now,
  };

  await executor
    .insert(chatRuntimeSetting)
    .values({
      ...values,
      createdAt: now,
      id: scopeRowId(scope),
      userId: scope.type === "user" ? scope.id : null,
      workspaceId: scope.type === "workspace" ? scope.id : null,
    })
    .onConflictDoUpdate({
      target: chatRuntimeSetting.id,
      set: values,
    });

  return buildChatRuntimeSettingsResponse(scope, next);
}

function normalizeEnabledServerTools(value: unknown): ChatServerToolId[] {
  const known = new Set(
    listChatServerToolCapabilities().data.map((capability) => capability.id),
  );
  const values = Array.isArray(value) ? value : [];
  return [
    ...new Set(
      values.filter(
        (id): id is ChatServerToolId =>
          typeof id === "string" && known.has(id as ChatServerToolId),
      ),
    ),
  ];
}

function scopeRowId(scope: Pick<ResolvedScope, "id" | "type">) {
  return `${scope.type}:${scope.id}`;
}

function limitConversationMessages(messages: unknown[], limit: number) {
  const conversationCount = messages.filter((message) => {
    const role = readMessageRole(message);
    return role !== "system" && role !== "developer";
  }).length;
  let seenConversation = 0;
  return messages.filter((message) => {
    const role = readMessageRole(message);
    if (role === "system" || role === "developer") return true;
    seenConversation += 1;
    return seenConversation > conversationCount - limit;
  });
}

function readMessageRole(input: unknown) {
  if (!isRecord(input)) return null;
  return typeof input.role === "string" ? input.role : null;
}

function readToolType(input: unknown): ChatServerToolId | string | null {
  if (!isRecord(input)) return null;
  return typeof input.type === "string" ? input.type : null;
}

function isRecord(input: unknown): input is Record<string, unknown> {
  return Boolean(input) && typeof input === "object" && !Array.isArray(input);
}

function invalid(message: string) {
  return { message, ok: false as const };
}
