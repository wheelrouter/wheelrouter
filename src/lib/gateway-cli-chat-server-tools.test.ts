import { describe, expect, it } from "vitest";

import {
  buildGatewayCliChatServerToolsPath,
  parseGatewayCliChatServerToolsResponse,
} from "./gateway-cli-chat-server-tools";

const available = (id: string) => ({
  execution_mode: "pre_dispatch_context",
  id,
  status: "available",
  supports_streaming: true,
  unavailable_reason: null,
});

const unavailable = (id: string, unavailableReason: string) => ({
  execution_mode: null,
  id,
  status: "unavailable",
  supports_streaming: false,
  unavailable_reason: unavailableReason,
});

function validResponse() {
  return {
    data: [
      unavailable("openrouter:web_search", "search_provider_not_configured"),
      available("openrouter:web_fetch"),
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
    object: "chat.server_tool_capability_list",
  };
}

describe("gateway CLI chat server tools", () => {
  it("targets the read-only server-tools endpoint", () => {
    expect(buildGatewayCliChatServerToolsPath()).toBe(
      "/api/chat/server-tools",
    );
  });

  it("projects only fixed enums and deeply freezes the complete tool set", () => {
    const input = validResponse();
    Object.assign(input, { raw_error: "private failure detail" });
    Object.assign(input.data[0], {
      description: "free-text description",
      provider_config: "private config",
    });

    const result = parseGatewayCliChatServerToolsResponse(input);

    expect(result).toEqual(validResponse());
    expect(Object.isFrozen(result)).toBe(true);
    expect(Object.isFrozen(result.data)).toBe(true);
    expect(result.data.every(Object.isFrozen)).toBe(true);
    expect(Object.keys(result.data[0])).toEqual([
      "execution_mode",
      "id",
      "status",
      "supports_streaming",
      "unavailable_reason",
    ]);
    expect(JSON.stringify(result)).not.toMatch(
      /description|failure detail|private config|raw_error/,
    );
  });

  it("accepts configured conditional tools while preserving fixed tools", () => {
    const input = validResponse();
    for (const index of [0, 4, 5, 6]) {
      input.data[index] = available(input.data[index].id);
    }

    expect(parseGatewayCliChatServerToolsResponse(input).data).toEqual(
      input.data,
    );
  });

  it("rejects unknown, duplicate, and incomplete tool collections", () => {
    const mutations = [
      (input: ReturnType<typeof validResponse>) => {
        input.data[0].id = "openrouter:unknown";
      },
      (input: ReturnType<typeof validResponse>) => {
        input.data[0].id = "openrouter:web_fetch";
      },
      (input: ReturnType<typeof validResponse>) => {
        input.data.pop();
      },
      (input: ReturnType<typeof validResponse>) => {
        input.data.push(available("openrouter:web_fetch"));
      },
    ];

    for (const mutate of mutations) {
      const input = validResponse();
      mutate(input);
      expect(() => parseGatewayCliChatServerToolsResponse(input)).toThrow(
        "Invalid chat server-tools response",
      );
    }
  });

  it("enforces status, mode, streaming, reason, and per-tool consistency", () => {
    const mutations = [
      (input: ReturnType<typeof validResponse>) => {
        input.data[0].status = "ready";
      },
      (input: ReturnType<typeof validResponse>) => {
        input.data[0].execution_mode = "pre_dispatch_context";
      },
      (input: ReturnType<typeof validResponse>) => {
        input.data[0].supports_streaming = true;
      },
      (input: ReturnType<typeof validResponse>) => {
        input.data[0].unavailable_reason = "advisor_model_not_configured";
      },
      (input: ReturnType<typeof validResponse>) => {
        input.data[1].status = "unavailable";
        input.data[1].execution_mode = null;
        input.data[1].supports_streaming = false;
        input.data[1].unavailable_reason = "search_provider_not_configured";
      },
      (input: ReturnType<typeof validResponse>) => {
        input.data[2] = available("openrouter:image_generation");
      },
      (input: ReturnType<typeof validResponse>) => {
        input.data[3].supports_streaming = false;
      },
      (input: ReturnType<typeof validResponse>) => {
        input.data[7] = available("openrouter:shell");
      },
    ];

    for (const mutate of mutations) {
      const input = validResponse();
      mutate(input);
      expect(() => parseGatewayCliChatServerToolsResponse(input)).toThrow(
        "Invalid chat server-tools response",
      );
    }
  });

  it("rejects proxies at every structured boundary without invoking traps", () => {
    for (const location of ["response", "data", "tool"] as const) {
      const input = validResponse();
      let trapCalls = 0;
      const proxy = new Proxy(
        location === "response"
          ? input
          : location === "data"
            ? input.data
            : input.data[0],
        {
          getPrototypeOf() {
            trapCalls += 1;
            return Object.prototype;
          },
          ownKeys() {
            trapCalls += 1;
            return [];
          },
        },
      );
      if (location === "data") input.data = proxy as typeof input.data;
      if (location === "tool") input.data[0] = proxy as typeof input.data[0];

      expect(() =>
        parseGatewayCliChatServerToolsResponse(
          location === "response" ? proxy : input,
        ),
      ).toThrow("Invalid chat server-tools response");
      expect(trapCalls).toBe(0);
    }
  });

  it("rejects accessors without executing getters", () => {
    for (const location of ["response", "data", "tool"] as const) {
      const input = validResponse();
      const target =
        location === "response"
          ? input
          : location === "data"
            ? input.data
            : input.data[0];
      let getterCalls = 0;
      Object.defineProperty(target, "hostile", {
        enumerable: true,
        get() {
          getterCalls += 1;
          return "private detail";
        },
      });

      expect(() => parseGatewayCliChatServerToolsResponse(input)).toThrow(
        "Invalid chat server-tools response",
      );
      expect(getterCalls).toBe(0);
    }
  });

  it.each([
    null,
    [],
    {},
    { ...validResponse(), object: "chat.server_tools" },
    { ...validResponse(), data: new Array(8) },
  ])("rejects an invalid top-level response", (input) => {
    expect(() => parseGatewayCliChatServerToolsResponse(input)).toThrowError(
      new TypeError("Invalid chat server-tools response"),
    );
  });
});
