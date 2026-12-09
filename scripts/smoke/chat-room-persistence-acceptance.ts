import { randomUUID } from "node:crypto";

import { eq } from "drizzle-orm";

type Assertion = {
  name: string;
  passed: boolean;
  value?: unknown;
};

type ChatMessage = {
  content: string;
  createdAt: string;
  id: string;
  modelId?: string;
  role: "assistant" | "user";
  status: "sent";
};

type ChatRoomInput = {
  id: string;
  messages: ChatMessage[];
  modelIds: string[];
  title: string;
  updatedAt: string;
};

const baseUrl =
  process.env.CHAT_ROOM_ACCEPTANCE_BASE_URL?.trim() || "http://127.0.0.1:3000";
const fixtureDatabaseUrl =
  process.env.CHAT_ROOM_ACCEPTANCE_DATABASE_URL?.trim() ||
  "postgresql://postgres@127.0.0.1:55479/wheelrouter_local_preview";

assertLoopbackUrl(baseUrl);
assertLocalTestDatabase(fixtureDatabaseUrl);
process.env.SMOKE_BASE_URL = baseUrl;
process.env.DATABASE_URL = fixtureDatabaseUrl;

const [{ getAuthCookie }, { db }, { account, chatRoom, user }, { deleteFixtureUsers }, { hashPassword }] =
  await Promise.all([
    import("./auth.ts"),
    import("#/db"),
    import("#/db/schema"),
    import("../lib/delete-fixture-users"),
    import("better-auth/crypto"),
  ]);

const runId = randomUUID();
const password = "!QAZ2wsx-Chat-Room-Persistence";
const firstUserId = randomUUID();
const secondUserId = randomUUID();
const firstEmail = `chat-room-owner-${runId}@example.com`;
const secondEmail = `chat-room-other-${runId}@example.com`;
const primaryRoomId = `chat-room-persistence-${runId}`;
const secondaryRoomId = `chat-room-secondary-${runId}`;
const assertions: Assertion[] = [];
let cleanupError: unknown = null;

try {
  await createFixtureUser(firstUserId, firstEmail, "Chat Room Owner");
  await createFixtureUser(secondUserId, secondEmail, "Chat Room Other User");
  record("fixture_accounts_created", true, { users: 2 });

  const [ownerCookie, otherCookie] = await Promise.all([
    getAuthCookie({ authEmail: firstEmail, authPassword: password }),
    getAuthCookie({ authEmail: secondEmail, authPassword: password }),
  ]);
  record(
    "better_auth_sessions_created",
    ownerCookie.length > 0 && otherCookie.length > 0,
  );

  const unauthorized = await fetch(`${baseUrl}/api/chat/rooms`);
  record("rooms_require_session", unauthorized.status === 401, {
    status: unauthorized.status,
  });

  const firstUpdatedAt = new Date(Date.now() - 2_000).toISOString();
  const secondUpdatedAt = new Date(Date.now() - 1_000).toISOString();
  const initialMessages = messages(primaryRoomId, [
    ["user", "First user turn"],
    ["assistant", "First assistant turn"],
    ["user", "Second user turn"],
    ["assistant", "Second assistant turn"],
  ]);
  const initialRoom: ChatRoomInput = {
    id: primaryRoomId,
    messages: initialMessages,
    modelIds: ["openai/gpt-4.1-mini"],
    title: "Persistence acceptance",
    updatedAt: firstUpdatedAt,
  };
  const secondaryRoom: ChatRoomInput = {
    id: secondaryRoomId,
    messages: messages(secondaryRoomId, [["user", "A newer room"]]),
    modelIds: ["anthropic/claude-3.5-sonnet"],
    title: "Newer room",
    updatedAt: secondUpdatedAt,
  };

  const createResult = await roomsRequest(ownerCookie, "POST", {
    rooms: [initialRoom, secondaryRoom],
  });
  record(
    "rooms_created_through_http_api",
    createResult.response.ok &&
      createResult.body.object === "chat_room_sync_receipt" &&
      asRecord(createResult.body.summary).synced_rooms === 2,
    { body: createResult.body, status: createResult.response.status },
  );

  const [persisted] = await db
    .select({
      messagesJson: chatRoom.messagesJson,
      modelIds: chatRoom.modelIds,
      title: chatRoom.title,
      userId: chatRoom.userId,
    })
    .from(chatRoom)
    .where(eq(chatRoom.id, primaryRoomId))
    .limit(1);
  record(
    "room_is_database_backed",
    persisted?.userId === firstUserId &&
      persisted.title === initialRoom.title &&
      JSON.parse(persisted.messagesJson).length === 4 &&
      JSON.parse(persisted.modelIds)[0] === "openai/gpt-4.1-mini",
    persisted,
  );

  const firstList = await roomsRequest(ownerCookie, "GET");
  const firstRooms = readRooms(firstList.body);
  const listedPrimary = firstRooms.find((room) => room.id === primaryRoomId);
  record(
    "list_orders_rooms_by_recent_update",
    firstList.response.ok &&
      firstRooms[0]?.id === secondaryRoomId &&
      firstRooms[1]?.id === primaryRoomId,
    { ids: firstRooms.map((room) => room.id), status: firstList.response.status },
  );
  record(
    "room_detail_preserves_message_order",
    readMessages(listedPrimary).map((message) => message.id).join(",") ===
      initialMessages.map((message) => message.id).join(","),
    { message_ids: readMessages(listedPrimary).map((message) => message.id) },
  );

  await new Promise((resolve) => setTimeout(resolve, 20));
  const updatedMessages = [
    ...initialMessages,
    ...messages(primaryRoomId, [
      ["user", "Third user turn"],
      ["assistant", "Third assistant turn"],
    ], initialMessages.length),
  ];
  const updatedRoom: ChatRoomInput = {
    ...initialRoom,
    messages: updatedMessages,
    modelIds: ["google/gemini-2.5-flash"],
    title: "Updated persistence acceptance",
    updatedAt: new Date().toISOString(),
  };
  const updateResult = await roomsRequest(ownerCookie, "POST", {
    room: updatedRoom,
  });
  record(
    "title_model_and_messages_updated",
    updateResult.response.ok &&
      asRecord(updateResult.body.summary).synced_rooms === 1,
    { body: updateResult.body, status: updateResult.response.status },
  );

  const updatedList = await roomsRequest(ownerCookie, "GET");
  const updatedRooms = readRooms(updatedList.body);
  const updatedPrimary = updatedRooms.find((room) => room.id === primaryRoomId);
  record(
    "updated_room_reads_first_with_full_history",
    updatedRooms[0]?.id === primaryRoomId &&
      updatedPrimary?.title === updatedRoom.title &&
      readStrings(updatedPrimary?.modelIds)[0] === "google/gemini-2.5-flash" &&
      readMessages(updatedPrimary).map((message) => message.id).join(",") ===
        updatedMessages.map((message) => message.id).join(","),
    {
      first_room_id: updatedRooms[0]?.id,
      message_ids: readMessages(updatedPrimary).map((message) => message.id),
      model_ids: updatedPrimary?.modelIds,
      title: updatedPrimary?.title,
    },
  );

  const otherList = await roomsRequest(otherCookie, "GET");
  record(
    "rooms_are_isolated_between_users",
    otherList.response.ok && readRooms(otherList.body).length === 0,
    { room_count: readRooms(otherList.body).length },
  );

  const foreignDelete = await roomsRequest(otherCookie, "DELETE", {
    id: primaryRoomId,
  });
  const ownerAfterForeignDelete = await roomsRequest(ownerCookie, "GET");
  record(
    "foreign_delete_cannot_remove_owner_room",
    foreignDelete.response.ok &&
      foreignDelete.body.deleted === false &&
      readRooms(ownerAfterForeignDelete.body).some(
        (room) => room.id === primaryRoomId,
      ),
    { deleted: foreignDelete.body.deleted },
  );

  const deletePrimary = await roomsRequest(ownerCookie, "DELETE", {
    id: primaryRoomId,
  });
  const deleteSecondary = await roomsRequest(ownerCookie, "DELETE", {
    id: secondaryRoomId,
  });
  const finalList = await roomsRequest(ownerCookie, "GET");
  record(
    "owner_delete_hides_rooms_from_api",
    deletePrimary.body.deleted === true &&
      deleteSecondary.body.deleted === true &&
      readRooms(finalList.body).length === 0,
    {
      primary_deleted: deletePrimary.body.deleted,
      remaining: readRooms(finalList.body).length,
      secondary_deleted: deleteSecondary.body.deleted,
    },
  );
} catch (error) {
  record("acceptance_completed", false, errorDiagnostic(error));
} finally {
  try {
    await deleteFixtureUsers([firstUserId, secondUserId]);
  } catch (error) {
    cleanupError = error;
  }
}

const remainingRooms = await db
  .select({ id: chatRoom.id })
  .from(chatRoom)
  .where(eq(chatRoom.userId, firstUserId));
const remainingUsers = await db
  .select({ id: user.id })
  .from(user)
  .where(eq(user.id, firstUserId));
record(
  "fixture_cleanup_completed",
  cleanupError === null && remainingRooms.length === 0 && remainingUsers.length === 0,
  cleanupError
    ? errorDiagnostic(cleanupError)
    : { remaining_rooms: remainingRooms.length, remaining_users: remainingUsers.length },
);

await (globalThis as typeof globalThis & {
  pool?: { end: () => Promise<void> };
}).pool?.end();

const failed = assertions.filter((assertion) => !assertion.passed);
process.stdout.write(
  `${JSON.stringify(
    {
      assertions,
      object: "chat_room_persistence_acceptance",
      provider_requests: 0,
      ready: failed.length === 0,
      summary: {
        failed_assertions: failed.length,
        passed_assertions: assertions.length - failed.length,
        total_assertions: assertions.length,
      },
    },
    null,
    2,
  )}\n`,
);
if (failed.length > 0) process.exitCode = 1;

async function createFixtureUser(id: string, email: string, name: string) {
  const now = new Date();
  await db.transaction(async (tx) => {
    await tx.insert(user).values({
      createdAt: now,
      email,
      emailVerified: true,
      id,
      name,
      updatedAt: now,
    });
    await tx.insert(account).values({
      accountId: id,
      createdAt: now,
      id: randomUUID(),
      password: await hashPassword(password),
      providerId: "credential",
      updatedAt: now,
      userId: id,
    });
  });
}

async function roomsRequest(
  cookie: string,
  method: "DELETE" | "GET" | "POST",
  body?: Record<string, unknown>,
) {
  const response = await fetch(`${baseUrl}/api/chat/rooms`, {
    body: body === undefined ? undefined : JSON.stringify(body),
    headers: {
      cookie,
      ...(body === undefined ? {} : { "content-type": "application/json" }),
    },
    method,
  });
  return { body: asRecord(await readJsonOrText(response)), response };
}

function messages(
  roomId: string,
  turns: Array<["assistant" | "user", string]>,
  offset = 0,
): ChatMessage[] {
  return turns.map(([role, content], index) => ({
    content,
    createdAt: new Date(Date.now() + index).toISOString(),
    id: `${roomId}-message-${offset + index + 1}`,
    ...(role === "assistant" ? { modelId: "openai/gpt-4.1-mini" } : {}),
    role,
    status: "sent",
  }));
}

function readRooms(body: Record<string, unknown>) {
  return Array.isArray(body.rooms) ? body.rooms.map(asRecord) : [];
}

function readMessages(room: Record<string, unknown> | undefined) {
  return Array.isArray(room?.messages) ? room.messages.map(asRecord) : [];
}

function readStrings(value: unknown) {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === "string")
    : [];
}

function record(name: string, passed: boolean, value?: unknown) {
  assertions.push({ name, passed, value });
}

function asRecord(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

async function readJsonOrText(response: Response) {
  const text = await response.text();
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return { text };
  }
}

function assertLoopbackUrl(value: string) {
  const parsed = new URL(value);
  if (!["127.0.0.1", "localhost", "::1"].includes(parsed.hostname)) {
    throw new Error("Chat room acceptance requires a loopback app URL.");
  }
}

function assertLocalTestDatabase(value: string) {
  const parsed = new URL(value);
  const database = parsed.pathname.replace(/^\//, "");
  const localHost = ["127.0.0.1", "localhost", "::1"].includes(parsed.hostname);
  const fixtureName =
    database === "wheelrouter_local_preview" || /(?:^|[_-])(?:test|preview)(?:$|[_-])/i.test(database);
  if (parsed.protocol !== "postgresql:" || !localHost || !fixtureName) {
    throw new Error(
      "Chat room acceptance requires a loopback PostgreSQL test/preview database.",
    );
  }
}

function errorDiagnostic(error: unknown) {
  return error instanceof Error
    ? { message: error.message, name: error.name }
    : { message: String(error) };
}
