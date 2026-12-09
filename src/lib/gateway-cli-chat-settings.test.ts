import { describe, expect, it } from "vitest";

import {
  GatewayCliChatSettingsQueryError,
  buildGatewayCliChatSettingsPath,
  parseGatewayCliChatSettingsQuery,
  parseGatewayCliChatSettingsResponse,
} from "./gateway-cli-chat-settings";

const available = (id: string, enabled = false) => ({
  enabled,
  execution_mode: "pre_dispatch_context",
  id,
  status: "available",
  supports_streaming: true,
  unavailable_reason: null,
});

const unavailable = (id: string, unavailableReason: string) => ({
  enabled: false,
  execution_mode: null,
  id,
  status: "unavailable",
  supports_streaming: false,
  unavailable_reason: unavailableReason,
});

function validResponse() {
  return {
    chat_memory: {
      cross_room_recall: false,
      enabled: true,
      max_context_messages: 8,
      max_stored_messages_per_room: 80,
      persisted_room_history: true,
      private_history: "must-not-leak",
    },
    object: "chat.runtime_settings",
    scope: {
      can_write: false,
      id: "workspace_private",
      role: "member",
      type: "workspace",
      user_id: "user_private",
    },
    server_tools: {
      data: [
        unavailable(
          "openrouter:web_search",
          "search_provider_not_configured",
        ),
        available("openrouter:web_fetch", true),
        unavailable(
          "openrouter:image_generation",
          "image_generation_adapter_not_certified",
        ),
        available("openrouter:datetime"),
        unavailable("openrouter:fusion", "fusion_models_not_configured"),
        unavailable("openrouter:advisor", "advisor_model_not_configured"),
        unavailable("openrouter:subagent", "subagent_model_not_configured"),
        unavailable("openrouter:shell", "sandbox_runtime_not_implemented"),
      ],
      object: "chat.server_tool_setting_list",
      internal: "must-not-leak",
    },
    raw_error: "must-not-leak",
  };
}

describe("gateway CLI chat settings query", () => {
  it.each([
    [[], {}, "/api/chat/settings"],
    [
      ["--workspace-id", "workspace:production"],
      { workspaceId: "workspace:production" },
      "/api/chat/settings?workspace_id=workspace%3Aproduction",
    ],
  ] as const)("parses %j and builds a safe path", (tokens, expected, path) => {
    const query = parseGatewayCliChatSettingsQuery(tokens);
    expect(query).toEqual(expected);
    expect(Object.isFrozen(query)).toBe(true);
    expect(buildGatewayCliChatSettingsPath(query)).toBe(path);
  });

  it.each([
    ["--workspace-id"],
    ["--workspace-id", ""],
    ["--workspace-id", " workspace"],
    ["--workspace-id", "../workspace"],
    ["--workspace-id", "workspace/other"],
    ["--workspace-id", "workspace\\other"],
    ["--workspace-id", "%2e%2e"],
    ["--workspace-id", "x".repeat(201)],
    ["--workspace-id", "one", "--workspace-id", "two"],
    ["--secret", "private"],
  ].map((tokens) => ({ tokens })))("rejects unsafe arguments: $tokens", ({ tokens }) => {
    expect(() => parseGatewayCliChatSettingsQuery(tokens)).toThrow(
      GatewayCliChatSettingsQueryError,
    );
  });

  it("rejects proxies and accessors without invoking traps or getters", () => {
    let trapCalls = 0;
    const proxy = new Proxy(["--workspace-id", "workspace_1"], {
      ownKeys() {
        trapCalls += 1;
        return [];
      },
    });
    expect(() => parseGatewayCliChatSettingsQuery(proxy)).toThrow(
      GatewayCliChatSettingsQueryError,
    );
    expect(trapCalls).toBe(0);

    let getterCalls = 0;
    const tokens = ["--workspace-id", "workspace_1"];
    Object.defineProperty(tokens, "1", {
      get() {
        getterCalls += 1;
        return "workspace_1";
      },
    });
    expect(() => parseGatewayCliChatSettingsQuery(tokens)).toThrow(
      GatewayCliChatSettingsQueryError,
    );
    expect(getterCalls).toBe(0);
  });

  it("revalidates programmatic path inputs", () => {
    expect(() =>
      buildGatewayCliChatSettingsPath(new Proxy({}, {})),
    ).toThrow(GatewayCliChatSettingsQueryError);
    expect(() =>
      buildGatewayCliChatSettingsPath({ workspaceId: "../admin" }),
    ).toThrow(GatewayCliChatSettingsQueryError);
    expect(() =>
      buildGatewayCliChatSettingsPath({
        workspaceId: "workspace_1",
        secret: "private",
      } as unknown as { workspaceId: string }),
    ).toThrow(GatewayCliChatSettingsQueryError);
  });
});

describe("gateway CLI chat settings response", () => {
  it("returns only the deeply frozen safe settings projection", () => {
    const parsed = parseGatewayCliChatSettingsResponse(validResponse());

    expect(parsed.scope).toEqual({
      can_write: false,
      role: "member",
      type: "workspace",
    });
    expect(parsed.chat_memory).toEqual({
      cross_room_recall: false,
      enabled: true,
      max_context_messages: 8,
      max_stored_messages_per_room: 80,
      persisted_room_history: true,
    });
    expect(parsed.server_tools.data[1]).toEqual({
      enabled: true,
      execution_mode: "pre_dispatch_context",
      id: "openrouter:web_fetch",
      status: "available",
      supports_streaming: true,
      unavailable_reason: null,
    });
    expect(Object.isFrozen(parsed)).toBe(true);
    expect(Object.isFrozen(parsed.chat_memory)).toBe(true);
    expect(Object.isFrozen(parsed.scope)).toBe(true);
    expect(Object.isFrozen(parsed.server_tools)).toBe(true);
    expect(Object.isFrozen(parsed.server_tools.data)).toBe(true);
    expect(Object.isFrozen(parsed.server_tools.data[0])).toBe(true);
    expect(JSON.stringify(parsed)).not.toMatch(
      /workspace_private|user_private|private_history|raw_error|internal/,
    );
  });

  it("accepts every valid scope and enforces role/write consistency", () => {
    for (const [type, role, canWrite] of [
      ["user", "owner", true],
      ["workspace", "owner", true],
      ["workspace", "admin", true],
      ["workspace", "member", false],
      ["workspace", "viewer", false],
    ] as const) {
      const input = validResponse();
      Object.assign(input.scope, { can_write: canWrite, role, type });
      expect(parseGatewayCliChatSettingsResponse(input).scope).toEqual({
        can_write: canWrite,
        role,
        type,
      });
    }

    for (const scope of [
      { can_write: false, role: "owner", type: "user" },
      { can_write: true, role: "member", type: "workspace" },
      { can_write: false, role: "admin", type: "workspace" },
      { can_write: true, role: "operator", type: "workspace" },
    ]) {
      const input = validResponse();
      Object.assign(input.scope, scope);
      expect(() => parseGatewayCliChatSettingsResponse(input)).toThrow(
        "Invalid chat settings response",
      );
    }
  });

  it("rejects invalid memory bounds and fixed values", () => {
    for (const [key, value] of [
      ["max_context_messages", 0],
      ["max_context_messages", 81],
      ["max_context_messages", 1.5],
      ["max_stored_messages_per_room", 79],
      ["cross_room_recall", true],
      ["persisted_room_history", false],
      ["enabled", "true"],
    ] as const) {
      const input = validResponse();
      Object.assign(input.chat_memory, { [key]: value });
      expect(() => parseGatewayCliChatSettingsResponse(input)).toThrow(
        "Invalid chat settings response",
      );
    }
  });

  it("rejects unknown, duplicate, incomplete, and inconsistent tools", () => {
    const mutations = [
      (input: ReturnType<typeof validResponse>) => {
        input.server_tools.data[0].id = "openrouter:unknown";
      },
      (input: ReturnType<typeof validResponse>) => {
        input.server_tools.data[0].id = "openrouter:web_fetch";
      },
      (input: ReturnType<typeof validResponse>) => {
        input.server_tools.data.pop();
      },
      (input: ReturnType<typeof validResponse>) => {
        input.server_tools.data[0].unavailable_reason =
          "fusion_models_not_configured";
      },
      (input: ReturnType<typeof validResponse>) => {
        input.server_tools.data[0].enabled = true;
      },
      (input: ReturnType<typeof validResponse>) => {
        input.server_tools.data[1].supports_streaming = false;
      },
      (input: ReturnType<typeof validResponse>) => {
        input.server_tools.data[1].execution_mode = null;
      },
      (input: ReturnType<typeof validResponse>) => {
        input.server_tools.data[1].unavailable_reason =
          "search_provider_not_configured";
      },
    ];

    for (const mutate of mutations) {
      const input = validResponse();
      mutate(input);
      expect(() => parseGatewayCliChatSettingsResponse(input)).toThrow(
        "Invalid chat settings response",
      );
    }
  });

  it("rejects proxies at every structured boundary", () => {
    expect(() =>
      parseGatewayCliChatSettingsResponse(new Proxy(validResponse(), {})),
    ).toThrow("Invalid chat settings response");

    for (const location of [
      "chat_memory",
      "scope",
      "server_tools",
      "data",
      "tool",
    ] as const) {
      const input = validResponse();
      if (location === "data") {
        input.server_tools.data = new Proxy(input.server_tools.data, {});
      } else if (location === "tool") {
        input.server_tools.data[0] = new Proxy(
          input.server_tools.data[0],
          {},
        );
      } else {
        Object.defineProperty(input, location, {
          value: new Proxy(input[location], {}),
        });
      }
      expect(() => parseGatewayCliChatSettingsResponse(input)).toThrow(
        "Invalid chat settings response",
      );
    }
  });

  it("rejects accessors without executing getters", () => {
    for (const targetOf of [
      (input: ReturnType<typeof validResponse>) => input,
      (input: ReturnType<typeof validResponse>) => input.chat_memory,
      (input: ReturnType<typeof validResponse>) => input.scope,
      (input: ReturnType<typeof validResponse>) => input.server_tools,
      (input: ReturnType<typeof validResponse>) => input.server_tools.data,
      (input: ReturnType<typeof validResponse>) => input.server_tools.data[0],
    ]) {
      const input = validResponse();
      let getterCalls = 0;
      Object.defineProperty(targetOf(input), "hostile", {
        enumerable: true,
        get() {
          getterCalls += 1;
          return "secret";
        },
      });
      expect(() => parseGatewayCliChatSettingsResponse(input)).toThrow(
        "Invalid chat settings response",
      );
      expect(getterCalls).toBe(0);
    }
  });
});
