import { describe, expect, it } from "vitest";

import {
  GatewayCliChatRoomsSummaryQueryError,
  type GatewayCliChatRoomsSummaryQuery,
  buildGatewayCliChatRoomsSummaryPath,
  parseGatewayCliChatRoomsSummaryQuery,
  parseGatewayCliChatRoomsSummaryResponse,
} from "./gateway-cli-chat-rooms-summary";

function message(id: string, createdAt = "2026-09-25T01:00:00.000Z") {
  return {
    content: `private content ${id}`,
    createdAt,
    generationId: `private-generation-${id}`,
    id,
    modelId: "private/model",
    role: "user",
    toolCalls: [{ id: "private-tool-call", metadata: { secret: true } }],
  };
}

function room(
  id: string,
  updatedAt: string,
  messageCount: number,
  modelIds: string[],
) {
  return {
    id,
    messages: Array.from({ length: messageCount }, (_, index) =>
      message(`${id}-${index}`),
    ),
    metadata: { private: true },
    modelIds,
    title: `Private room ${id}`,
    updatedAt,
  };
}

function validResponse() {
  return {
    object: "chat_room_list",
    rooms: [
      room("private-room-1", "2026-09-25T02:00:00+08:00", 2, ["private/a"]),
      room("private-room-2", "2026-09-25T01:00:00Z", 3, [
        "private/a",
        "private/b",
      ]),
    ],
    sync_policy: {
      max_messages_per_room: 80,
      max_models_per_room: 4,
      stores_api_keys: false,
      stores_authorization_headers: false,
      stores_messages: true,
    },
  };
}

describe("gateway CLI chat rooms summary query", () => {
  it.each([
    [[], {}, "/api/chat/rooms"],
    [
      ["--workspace-id", "workspace:production"],
      { workspaceId: "workspace:production" },
      "/api/chat/rooms?workspace_id=workspace%3Aproduction",
    ],
  ] as const)("parses %j and builds a safe path", (tokens, expected, path) => {
    const query = parseGatewayCliChatRoomsSummaryQuery(tokens);
    expect(query).toEqual(expected);
    expect(Object.isFrozen(query)).toBe(true);
    expect(buildGatewayCliChatRoomsSummaryPath(query)).toBe(path);
  });

  it.each([
    ["--workspace-id"],
    ["--workspace-id", ""],
    ["--workspace-id", "../workspace"],
    ["--workspace-id", "workspace/other"],
    ["--workspace-id", "%2e%2e"],
    ["--workspace-id", "x".repeat(201)],
    ["--workspace-id", "one", "--workspace-id", "two"],
    ["--secret", "private"],
  ].map((tokens) => ({ tokens })))("rejects unsafe arguments $tokens", ({ tokens }) => {
    expect(() => parseGatewayCliChatRoomsSummaryQuery(tokens)).toThrow(
      GatewayCliChatRoomsSummaryQueryError,
    );
  });

  it("rejects proxy and accessor arguments without invoking them", () => {
    let calls = 0;
    const proxy = new Proxy(["--workspace-id", "workspace_1"], {
      ownKeys() {
        calls += 1;
        return [];
      },
    });
    expect(() => parseGatewayCliChatRoomsSummaryQuery(proxy)).toThrow(
      GatewayCliChatRoomsSummaryQueryError,
    );
    expect(calls).toBe(0);

    const tokens = ["--workspace-id", "workspace_1"];
    Object.defineProperty(tokens, "1", {
      get() {
        calls += 1;
        return "workspace_1";
      },
    });
    expect(() => parseGatewayCliChatRoomsSummaryQuery(tokens)).toThrow(
      GatewayCliChatRoomsSummaryQueryError,
    );
    expect(calls).toBe(0);
  });

  it("revalidates programmatic path input", () => {
    expect(() => buildGatewayCliChatRoomsSummaryPath(new Proxy({}, {}))).toThrow(
      GatewayCliChatRoomsSummaryQueryError,
    );
    expect(() =>
      buildGatewayCliChatRoomsSummaryPath({ workspaceId: "../admin" }),
    ).toThrow(GatewayCliChatRoomsSummaryQueryError);
    expect(() =>
      buildGatewayCliChatRoomsSummaryPath({
        workspaceId: "workspace_1",
        secret: "private",
      } as GatewayCliChatRoomsSummaryQuery),
    ).toThrow(GatewayCliChatRoomsSummaryQueryError);
  });
});

describe("gateway CLI chat rooms summary response", () => {
  it("returns only a deeply frozen aggregate summary", () => {
    const input = validResponse();
    input.rooms[0].messages[0].content = "private content\nwith formatting";
    const result = parseGatewayCliChatRoomsSummaryResponse(input);

    expect(result).toEqual({
      object: "chat_room_summary",
      room_count: 2,
      total_message_count: 5,
      rooms_with_multiple_models: 1,
      updated_at: "2026-09-25T01:00:00Z",
      sync_policy: {
        max_messages_per_room: 80,
        max_models_per_room: 4,
        stores_api_keys: false,
        stores_authorization_headers: false,
        stores_messages: true,
      },
    });
    expect(Object.isFrozen(result)).toBe(true);
    expect(Object.isFrozen(result.sync_policy)).toBe(true);
    expect(JSON.stringify(result)).not.toMatch(
      /private-room|Private room|private content|private\/a|tool-call|metadata|generation/i,
    );
  });

  it("returns a null latest timestamp for an empty room list", () => {
    const input = validResponse();
    input.rooms = [];
    expect(parseGatewayCliChatRoomsSummaryResponse(input)).toMatchObject({
      room_count: 0,
      total_message_count: 0,
      rooms_with_multiple_models: 0,
      updated_at: null,
    });
  });

  it("enforces room, message, and model bounds", () => {
    for (const rooms of [
      Array.from({ length: 21 }, (_, index) =>
        room(`room-${index}`, "2026-09-25T00:00:00Z", 0, []),
      ),
      [room("room", "2026-09-25T00:00:00Z", 81, [])],
      [room("room", "2026-09-25T00:00:00Z", 0, ["a", "b", "c", "d", "e"])],
    ]) {
      expect(() =>
        parseGatewayCliChatRoomsSummaryResponse({
          ...validResponse(),
          rooms,
        }),
      ).toThrow("Invalid chat rooms response");
    }
  });

  it("validates bounded model instances when the response includes them", () => {
    const valid = validResponse();
    Object.assign(valid.rooms[0], {
      modelInstances: [
        { id: "private-instance-a", modelId: "private/a" },
        { id: "private-instance-b", modelId: "private/a" },
      ],
    });
    expect(parseGatewayCliChatRoomsSummaryResponse(valid).room_count).toBe(2);

    for (const modelInstances of [
      new Array(5).fill({ id: "instance", modelId: "private/a" }),
      [{ id: "instance", modelId: "private/b" }],
      [
        { id: "instance", modelId: "private/a" },
        { id: "instance", modelId: "private/a" },
      ],
      new Proxy([{ id: "instance", modelId: "private/a" }], {}),
    ]) {
      const input = validResponse();
      Object.assign(input.rooms[0], { modelInstances });
      expect(() => parseGatewayCliChatRoomsSummaryResponse(input)).toThrow(
        "Invalid chat rooms response",
      );
    }
  });

  it.each([
    "2026-09-25",
    "2026-02-30T00:00:00Z",
    "2026-09-25T24:00:00Z",
    "0000-01-01T00:00:00Z",
    "not-a-date",
  ])("rejects invalid RFC3339 timestamps: %s", (timestamp) => {
    const input = validResponse();
    input.rooms[0].updatedAt = timestamp;
    expect(() => parseGatewayCliChatRoomsSummaryResponse(input)).toThrow(
      "Invalid chat rooms response",
    );

    const messageInput = validResponse();
    messageInput.rooms[0].messages[0].createdAt = timestamp;
    expect(() => parseGatewayCliChatRoomsSummaryResponse(messageInput)).toThrow(
      "Invalid chat rooms response",
    );
  });

  it("rejects sync-policy drift", () => {
    for (const [key, value] of [
      ["max_messages_per_room", 79],
      ["max_models_per_room", 5],
      ["stores_api_keys", true],
      ["stores_authorization_headers", true],
      ["stores_messages", false],
    ] as const) {
      const input = validResponse();
      Object.assign(input.sync_policy, { [key]: value });
      expect(() => parseGatewayCliChatRoomsSummaryResponse(input)).toThrow(
        "Invalid chat rooms response",
      );
    }
  });

  it("rejects proxies at every aggregate boundary", () => {
    expect(() =>
      parseGatewayCliChatRoomsSummaryResponse(new Proxy(validResponse(), {})),
    ).toThrow("Invalid chat rooms response");

    for (const location of [
      "rooms",
      "room",
      "messages",
      "message",
      "models",
      "policy",
    ] as const) {
      const input = validResponse();
      if (location === "rooms") input.rooms = new Proxy(input.rooms, {});
      if (location === "room") input.rooms[0] = new Proxy(input.rooms[0], {});
      if (location === "messages") {
        input.rooms[0].messages = new Proxy(input.rooms[0].messages, {});
      }
      if (location === "message") {
        input.rooms[0].messages[0] = new Proxy(input.rooms[0].messages[0], {});
      }
      if (location === "models") {
        input.rooms[0].modelIds = new Proxy(input.rooms[0].modelIds, {});
      }
      if (location === "policy") {
        input.sync_policy = new Proxy(input.sync_policy, {});
      }
      expect(() => parseGatewayCliChatRoomsSummaryResponse(input)).toThrow(
        "Invalid chat rooms response",
      );
    }
  });

  it("rejects accessors without executing getters", () => {
    for (const targetOf of [
      (input: ReturnType<typeof validResponse>) => input,
      (input: ReturnType<typeof validResponse>) => input.rooms,
      (input: ReturnType<typeof validResponse>) => input.rooms[0],
      (input: ReturnType<typeof validResponse>) => input.rooms[0].messages,
      (input: ReturnType<typeof validResponse>) => input.rooms[0].messages[0],
      (input: ReturnType<typeof validResponse>) => input.rooms[0].modelIds,
      (input: ReturnType<typeof validResponse>) => input.sync_policy,
    ]) {
      const input = validResponse();
      let getterCalls = 0;
      Object.defineProperty(targetOf(input), "hostile", {
        enumerable: true,
        get() {
          getterCalls += 1;
          return "private";
        },
      });
      expect(() => parseGatewayCliChatRoomsSummaryResponse(input)).toThrow(
        "Invalid chat rooms response",
      );
      expect(getterCalls).toBe(0);
    }
  });

  it.each([
    null,
    [],
    {},
    { ...validResponse(), object: "chat_room_summary" },
  ])("rejects invalid response shape", (input) => {
    expect(() => parseGatewayCliChatRoomsSummaryResponse(input)).toThrowError(
      new TypeError("Invalid chat rooms response"),
    );
  });
});
