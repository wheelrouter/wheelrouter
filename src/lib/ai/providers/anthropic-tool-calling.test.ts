import { describe, expect, it } from "vitest";

import {
  toAnthropicToolChoice,
  toAnthropicPayload,
  toAnthropicToolUseBlocks,
  toAnthropicTools,
  toOpenAIChatCompletion,
} from "#/lib/ai/providers/anthropic.server";

// Certification: OpenAI tool-calling shapes pass through our Anthropic adapter
// end-to-end (request transform + response normalization + follow-up
// round-trip). Pass-through only — the caller executes function tools, we do not.
// All fixtures are recorded payloads; no live provider calls are made here.

const OPENAI_TOOLS = [
  {
    type: "function",
    function: {
      name: "get_weather",
      description: "Get the current weather for a city",
      parameters: {
        type: "object",
        properties: {
          city: { type: "string" },
          unit: { type: "string", enum: ["c", "f"] },
        },
        required: ["city"],
      },
    },
  },
];

describe("Anthropic adapter — request tool schema transform (cert 2a)", () => {
  it("maps OpenAI tools[] into Anthropic flat input_schema tools", () => {
    expect(toAnthropicTools(OPENAI_TOOLS)).toEqual([
      {
        name: "get_weather",
        description: "Get the current weather for a city",
        input_schema: {
          type: "object",
          properties: {
            city: { type: "string" },
            unit: { type: "string", enum: ["c", "f"] },
          },
          required: ["city"],
        },
      },
    ]);
  });

  it("falls back to an empty object schema when parameters are absent", () => {
    expect(
      toAnthropicTools([{ type: "function", function: { name: "ping" } }]),
    ).toEqual([
      { name: "ping", input_schema: { type: "object", properties: {} } },
    ]);
  });

  it("drops non-function (server) tools and malformed entries", () => {
    expect(
      toAnthropicTools([
        { type: "web_search" },
        { type: "function" },
        { type: "function", function: { name: "" } },
        ...OPENAI_TOOLS,
      ]),
    ).toEqual([
      {
        name: "get_weather",
        description: "Get the current weather for a city",
        input_schema: OPENAI_TOOLS[0].function.parameters,
      },
    ]);
  });

  it("returns an empty list for non-array tools", () => {
    expect(toAnthropicTools(undefined)).toEqual([]);
    expect(toAnthropicTools(null)).toEqual([]);
  });
});

describe("Anthropic adapter — tool_choice transform (cert 2a)", () => {
  it.each([false, true])(
    "preserves parallel_tool_calls=%s for auto, required, named, and default choice",
    (parallel) => {
      for (const [choice, expected] of [
        [undefined, { type: "auto" }],
        ["auto", { type: "auto" }],
        ["required", { type: "any" }],
        [
          { type: "function", function: { name: "get_weather" } },
          { type: "tool", name: "get_weather" },
        ],
      ] as const) {
        expect(
          toAnthropicPayload({
            model: "claude-sonnet-5",
            messages: [{ role: "user", content: "Weather?" }],
            tools: OPENAI_TOOLS,
            tool_choice: choice,
            parallel_tool_calls: parallel,
          }),
        ).toMatchObject({
          tool_choice: { ...expected, disable_parallel_tool_use: !parallel },
        });
      }
    },
  );

  it("does not add a parallel control to none or create a choice without tools", () => {
    expect(
      toAnthropicPayload({
        model: "claude-sonnet-5",
        messages: [{ role: "user", content: "Hi" }],
        tools: OPENAI_TOOLS,
        tool_choice: "none",
        parallel_tool_calls: false,
      }),
    ).toHaveProperty("tool_choice", { type: "none" });
    expect(
      toAnthropicPayload({
        model: "claude-sonnet-5",
        messages: [{ role: "user", content: "Hi" }],
        parallel_tool_calls: false,
      }),
    ).not.toHaveProperty("tool_choice");
  });

  it("maps OpenAI string tool_choice values to Anthropic types", () => {
    expect(toAnthropicToolChoice("auto")).toEqual({ type: "auto" });
    expect(toAnthropicToolChoice("required")).toEqual({ type: "any" });
    expect(toAnthropicToolChoice("none")).toEqual({ type: "none" });
  });

  it("maps a named function tool_choice to Anthropic tool selection", () => {
    expect(
      toAnthropicToolChoice({
        type: "function",
        function: { name: "get_weather" },
      }),
    ).toEqual({ type: "tool", name: "get_weather" });
  });

  it("returns null when no tool_choice is provided", () => {
    expect(toAnthropicToolChoice(undefined)).toBeNull();
    expect(toAnthropicToolChoice("bogus")).toBeNull();
  });
});

describe("Anthropic adapter — tool_use response normalization (cert 2b)", () => {
  it("normalizes a tool_use response to OpenAI tool_calls + finish_reason tool_calls", () => {
    // Recorded Anthropic /v1/messages response choosing a tool.
    const anthropicResponse = {
      id: "msg_01ABC",
      content: [
        {
          type: "tool_use",
          id: "toolu_01XYZ",
          name: "get_weather",
          input: { city: "Paris", unit: "c" },
        },
      ],
      stop_reason: "tool_use",
      usage: { input_tokens: 42, output_tokens: 17 },
    };

    const result = toOpenAIChatCompletion(
      anthropicResponse,
      "anthropic/claude-3-5-sonnet",
    );

    expect(result.object).toBe("chat.completion");
    expect(result.choices[0].finish_reason).toBe("tool_calls");
    const message = result.choices[0].message as Record<string, unknown>;
    expect(message.content).toBeNull();
    expect(message.tool_calls).toEqual([
      {
        id: "toolu_01XYZ",
        type: "function",
        function: {
          name: "get_weather",
          arguments: JSON.stringify({ city: "Paris", unit: "c" }),
        },
      },
    ]);
    expect(result.usage).toEqual({
      prompt_tokens: 42,
      completion_tokens: 17,
      total_tokens: 59,
    });
  });

  it("keeps plain text responses on the OpenAI content field", () => {
    const result = toOpenAIChatCompletion(
      {
        id: "msg_text",
        content: [{ type: "text", text: "Sunny and warm." }],
        stop_reason: "end_turn",
        usage: { input_tokens: 5, output_tokens: 4 },
      },
      "anthropic/claude-3-5-sonnet",
    );

    expect(result.choices[0].finish_reason).toBe("stop");
    const message = result.choices[0].message as Record<string, unknown>;
    expect(message.content).toBe("Sunny and warm.");
    expect(message.tool_calls).toBeUndefined();
  });

  it("preserves leading text alongside tool calls", () => {
    const result = toOpenAIChatCompletion(
      {
        id: "msg_mixed",
        content: [
          { type: "text", text: "Let me check that." },
          {
            type: "tool_use",
            id: "toolu_2",
            name: "get_weather",
            input: { city: "NYC" },
          },
        ],
        stop_reason: "tool_use",
        usage: { input_tokens: 10, output_tokens: 8 },
      },
      "anthropic/claude-3-5-sonnet",
    );

    const message = result.choices[0].message as Record<string, unknown>;
    expect(message.content).toBe("Let me check that.");
    expect((message.tool_calls as Array<unknown>).length).toBe(1);
  });
});

describe("Anthropic adapter — follow-up tool_result round-trip (cert 2c)", () => {
  it("preserves tool-result errors and text/image content for Anthropic", () => {
    expect(
      toAnthropicPayload({
        model: "anthropic/claude-sonnet",
        max_tokens: 64,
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
      }),
    ).toMatchObject({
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
  });

  it("converts assistant tool_calls[] into Anthropic tool_use content blocks", () => {
    // OpenAI assistant turn that requested a tool call.
    const assistantToolCalls = [
      {
        id: "toolu_01XYZ",
        type: "function",
        function: {
          name: "get_weather",
          arguments: JSON.stringify({ city: "Paris", unit: "c" }),
        },
      },
    ];

    expect(toAnthropicToolUseBlocks(assistantToolCalls)).toEqual([
      {
        type: "tool_use",
        id: "toolu_01XYZ",
        name: "get_weather",
        input: { city: "Paris", unit: "c" },
      },
    ]);
  });

  it("parses OpenAI string arguments into an Anthropic input object", () => {
    const blocks = toAnthropicToolUseBlocks([
      { id: "c1", function: { name: "f", arguments: '{"a":1}' } },
    ]);
    expect(blocks[0].input).toEqual({ a: 1 });
  });

  it("defaults to an empty input object for invalid argument JSON", () => {
    const blocks = toAnthropicToolUseBlocks([
      { id: "c1", function: { name: "f", arguments: "not-json" } },
    ]);
    expect(blocks[0].input).toEqual({});
  });

  it("synthesizes a tool_call id when the assistant turn omits one", () => {
    const blocks = toAnthropicToolUseBlocks([
      { function: { name: "f", arguments: "{}" } },
    ]);
    expect(typeof blocks[0].id).toBe("string");
    expect(blocks[0].id.length).toBeGreaterThan(0);
  });
});
