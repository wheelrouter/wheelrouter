import { describe, expect, it } from "vitest";

import {
  toChatCompletionBodyForTest,
  toMessagesResponseForTest,
} from "#/lib/ai/messages-api.server";

describe("Messages API adapter", () => {
  it("normalizes Anthropic Messages input to the shared chat-completions pipeline", () => {
    const result = toChatCompletionBodyForTest({
      max_tokens: 64,
      messages: [{ content: "Hello", role: "user" }],
      model: "anthropic/claude-3-5-sonnet",
      stop_sequences: ["END"],
      system: [{ text: "Be concise.", type: "text" }],
      temperature: 0.4,
    });

    expect(result).toEqual({
      max_tokens: 64,
      messages: [
        { content: "Be concise.", role: "system" },
        { content: "Hello", role: "user" },
      ],
      model: "anthropic/claude-3-5-sonnet",
      stop: ["END"],
      temperature: 0.4,
    });
  });

  it("translates OpenAI-compatible chat output to Anthropic MessagesResult shape", async () => {
    const response = await toMessagesResponseForTest(
      Response.json(
        {
          choices: [
            {
              finish_reason: "stop",
              message: { content: "Hi there.", role: "assistant" },
            },
          ],
          id: "gen_123",
          model: "anthropic/claude-3-5-sonnet",
          usage: {
            completion_tokens: 4,
            cost: 0.00001,
            prompt_tokens: 8,
          },
        },
        {
          headers: {
            "x-gateway-byok": "false",
            "x-gateway-provider": "anthropic",
            "x-generation-id": "gen_123",
          },
        },
      ),
    );
    const body = await response.json();

    expect(response.headers.get("x-generation-id")).toBe("gen_123");
    expect(body).toMatchObject({
      content: [{ text: "Hi there.", type: "text" }],
      id: "gen_123",
      model: "anthropic/claude-3-5-sonnet",
      provider: "anthropic",
      role: "assistant",
      stop_reason: "end_turn",
      type: "message",
      usage: {
        cost: 0.00001,
        input_tokens: 8,
        output_tokens: 4,
      },
    });
  });

  it("round-trips native tool definitions, tool use and tool results through the chat core", () => {
    const result = toChatCompletionBodyForTest({
      model: "anthropic/claude-sonnet",
      max_tokens: 64,
      stream: true,
      tools: [
        {
          name: "weather",
          description: "Read weather",
          input_schema: {
            type: "object",
            properties: { city: { type: "string" } },
          },
        },
      ],
      tool_choice: { type: "tool", name: "weather" },
      messages: [
        { role: "user", content: "Weather?" },
        {
          role: "assistant",
          content: [
            { type: "text", text: "Checking." },
            {
              type: "tool_use",
              id: "toolu_1",
              name: "weather",
              input: { city: "Paris" },
            },
          ],
        },
        {
          role: "user",
          content: [
            {
              type: "tool_result",
              tool_use_id: "toolu_1",
              content: [{ type: "text", text: "Sunny" }],
            },
          ],
        },
      ],
    });

    expect(result).toMatchObject({
      stream: true,
      tools: [
        {
          type: "function",
          function: {
            name: "weather",
            description: "Read weather",
            parameters: {
              type: "object",
              properties: { city: { type: "string" } },
            },
          },
        },
      ],
      tool_choice: { type: "function", function: { name: "weather" } },
      messages: [
        { role: "user", content: "Weather?" },
        {
          role: "assistant",
          content: [{ type: "text", text: "Checking." }],
          tool_calls: [
            {
              id: "toolu_1",
              type: "function",
              function: { name: "weather", arguments: '{"city":"Paris"}' },
            },
          ],
        },
        { role: "tool", tool_call_id: "toolu_1", content: "Sunny" },
      ],
    });
  });

  it("preserves tool errors and converts text and image result blocks", () => {
    const result = toChatCompletionBodyForTest({
      model: "anthropic/claude-sonnet",
      max_tokens: 64,
      messages: [
        {
          role: "user",
          content: [
            {
              type: "tool_result",
              tool_use_id: "toolu_1",
              is_error: true,
              content: [
                { type: "text", text: "failed" },
                {
                  type: "image",
                  source: {
                    type: "base64",
                    media_type: "image/png",
                    data: "aGVsbG8=",
                  },
                },
              ],
            },
          ],
        },
      ],
    });

    expect(result).toMatchObject({
      messages: [
        {
          role: "tool",
          tool_call_id: "toolu_1",
          is_error: true,
          content: [
            { type: "text", text: "failed" },
            {
              type: "image_url",
              image_url: { url: "data:image/png;base64,aGVsbG8=" },
            },
          ],
        },
      ],
    });
  });

  it.each([undefined, null, 0, -1, 1.5, "64"])(
    "requires positive integer max_tokens (%s)",
    async (maxTokens) => {
      const result = toChatCompletionBodyForTest({
        model: "anthropic/claude-sonnet",
        max_tokens: maxTokens,
        messages: [{ role: "user", content: "Hello" }],
      });
      expect(result).toBeInstanceOf(Response);
      const response = result as Response;
      expect(response.status).toBe(400);
      await expect(response.json()).resolves.toMatchObject({
        error: { code: "invalid_max_tokens", param: "max_tokens" },
      });
    },
  );

  it("passes cache read and write counters through non-streaming usage", async () => {
    const response = await toMessagesResponseForTest(
      Response.json({
        choices: [
          {
            finish_reason: "stop",
            message: { role: "assistant", content: "ok" },
          },
        ],
        usage: {
          prompt_tokens: 8,
          completion_tokens: 2,
          prompt_tokens_details: { cached_tokens: 5, cache_write_tokens: 3 },
        },
      }),
    );
    await expect(response.json()).resolves.toMatchObject({
      usage: { cache_read_input_tokens: 5, cache_creation_input_tokens: 3 },
    });
  });

  it("restores Anthropic non-cache input tokens from normalized prompt usage", async () => {
    const response = await toMessagesResponseForTest(
      Response.json(
        {
          choices: [
            {
              finish_reason: "stop",
              message: { role: "assistant", content: "ok" },
            },
          ],
          usage: {
            prompt_tokens: 33,
            completion_tokens: 2,
            prompt_tokens_details: {
              cached_tokens: 5,
              cache_write_tokens: 3,
            },
          },
        },
        { headers: { "x-gateway-provider": "anthropic" } },
      ),
    );

    await expect(response.json()).resolves.toMatchObject({
      usage: {
        input_tokens: 25,
        cache_read_input_tokens: 5,
        cache_creation_input_tokens: 3,
      },
    });
  });

  it("translates non-streaming tool calls back to native tool_use blocks", async () => {
    const response = await toMessagesResponseForTest(
      Response.json({
        id: "msg_tools",
        model: "anthropic/claude-sonnet",
        choices: [
          {
            finish_reason: "tool_calls",
            message: {
              role: "assistant",
              content: null,
              tool_calls: [
                {
                  id: "toolu_1",
                  type: "function",
                  function: { name: "weather", arguments: '{"city":"Paris"}' },
                },
              ],
            },
          },
        ],
        usage: { prompt_tokens: 2, completion_tokens: 3 },
      }),
    );

    await expect(response.json()).resolves.toMatchObject({
      stop_reason: "tool_use",
      content: [
        {
          type: "tool_use",
          id: "toolu_1",
          name: "weather",
          input: { city: "Paris" },
        },
      ],
    });
  });
});
