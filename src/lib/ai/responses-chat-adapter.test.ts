import { describe, expect, it } from "vitest";

import {
  isResponsesChatCompatibilityRequest,
  isResponsesChatToolRequest,
  toChatBodyFromResponses,
  toResponsesResponse,
} from "#/lib/ai/responses-chat-adapter";

const tool = {
  type: "function",
  name: "get_weather",
  description: "Get weather",
  parameters: {
    type: "object",
    properties: { city: { type: "string" } },
    required: ["city"],
  },
  strict: true,
};

describe("Responses non-streaming Chat tool adapter", () => {
  it("maps Responses function tools and a named tool choice to Chat", async () => {
    const result = toChatBodyFromResponses({
      model: "openai/gpt-4.1-mini",
      input: "Weather in Paris?",
      instructions: "Be concise.",
      max_output_tokens: 120,
      parallel_tool_calls: false,
      tools: [tool],
      tool_choice: { type: "function", name: "get_weather" },
    });

    expect(result).toEqual({
      model: "openai/gpt-4.1-mini",
      messages: [
        { role: "system", content: "Be concise." },
        { role: "user", content: "Weather in Paris?" },
      ],
      max_completion_tokens: 120,
      parallel_tool_calls: false,
      tools: [
        {
          type: "function",
          function: {
            name: "get_weather",
            description: "Get weather",
            parameters: tool.parameters,
            strict: true,
          },
        },
      ],
      tool_choice: {
        type: "function",
        function: { name: "get_weather" },
      },
    });
  });

  it("round-trips function_call and function_call_output input items", () => {
    const result = toChatBodyFromResponses({
      model: "openai/gpt-4.1-mini",
      input: [
        { role: "user", content: [{ type: "input_text", text: "Weather?" }] },
        {
          type: "function_call",
          call_id: "call_weather_1",
          name: "get_weather",
          arguments: '{"city":"Paris"}',
          status: "completed",
        },
        {
          type: "function_call_output",
          call_id: "call_weather_1",
          output: [
            { type: "input_text", text: '{"temp_c":' },
            { type: "input_text", text: "18}" },
          ],
        },
      ],
      tools: [tool],
      tool_choice: "auto",
    });

    expect(result).toMatchObject({
      messages: [
        {
          role: "user",
          content: [{ type: "text", text: "Weather?" }],
        },
        {
          role: "assistant",
          content: null,
          tool_calls: [
            {
              id: "call_weather_1",
              type: "function",
              function: {
                name: "get_weather",
                arguments: '{"city":"Paris"}',
              },
            },
          ],
        },
        {
          role: "tool",
          tool_call_id: "call_weather_1",
          content: '{"temp_c":18}',
        },
      ],
    });
  });

  it("groups parallel calls and accepts their outputs in either order", () => {
    const result = toChatBodyFromResponses({
      model: "openai/gpt-4.1-mini",
      input: [
        { role: "user", content: "Compare cities" },
        {
          type: "function_call",
          call_id: "call_paris",
          name: "weather",
          arguments: '{"city":"Paris"}',
        },
        {
          type: "function_call",
          call_id: "call_rome",
          name: "weather",
          arguments: '{"city":"Rome"}',
        },
        { type: "function_call_output", call_id: "call_rome", output: "20 C" },
        { type: "function_call_output", call_id: "call_paris", output: "18 C" },
      ],
      tools: [tool],
    });

    expect(result).toMatchObject({
      messages: [
        { role: "user", content: "Compare cities" },
        {
          role: "assistant",
          tool_calls: [
            { id: "call_paris", function: { name: "weather" } },
            { id: "call_rome", function: { name: "weather" } },
          ],
        },
        { role: "tool", tool_call_id: "call_rome", content: "20 C" },
        { role: "tool", tool_call_id: "call_paris", content: "18 C" },
      ],
    });
  });

  it.each([
    [
      "orphan output",
      [{ type: "function_call_output", call_id: "unknown", output: "x" }],
    ],
    [
      "duplicate output",
      [
        {
          type: "function_call",
          call_id: "c1",
          name: "lookup",
          arguments: "{}",
        },
        { type: "function_call_output", call_id: "c1", output: "x" },
        { type: "function_call_output", call_id: "c1", output: "x" },
      ],
    ],
    [
      "message before all outputs",
      [
        {
          type: "function_call",
          call_id: "c1",
          name: "lookup",
          arguments: "{}",
        },
        { role: "user", content: "continue" },
      ],
    ],
    [
      "new call after output begins",
      [
        {
          type: "function_call",
          call_id: "c1",
          name: "lookup",
          arguments: "{}",
        },
        {
          type: "function_call",
          call_id: "c2",
          name: "lookup",
          arguments: "{}",
        },
        { type: "function_call_output", call_id: "c1", output: "x" },
        {
          type: "function_call",
          call_id: "c3",
          name: "lookup",
          arguments: "{}",
        },
      ],
    ],
  ])("rejects invalid tool turn ordering: %s", async (_label, input) => {
    const result = toChatBodyFromResponses({
      model: "openai/gpt-4.1-mini",
      input,
      tools: [tool],
    });
    expect(result).toBeInstanceOf(Response);
    expect((result as Response).status).toBe(400);
  });

  it("rejects non-boolean stream and unsupported Responses-only controls", async () => {
    const invalidStream = toChatBodyFromResponses({
      model: "openai/gpt-4.1-mini",
      input: "hello",
      stream: "false",
      tools: [tool],
    });
    expect(invalidStream).toBeInstanceOf(Response);
    expect((invalidStream as Response).status).toBe(400);

    for (const control of [
      { background: true },
      { include: ["reasoning.encrypted_content"] },
      { previous_response_id: "resp_prior" },
      { store: true },
      { text: { format: { type: "json_object" } } },
    ]) {
      const result = toChatBodyFromResponses({
        model: "openai/gpt-4.1-mini",
        input: "hello",
        tools: [tool],
        ...control,
      });
      expect(result).toBeInstanceOf(Response);
      expect((result as Response).status).toBe(501);
    }
  });

  it("rejects server tools and malformed tool items before dispatch", async () => {
    const serverTool = toChatBodyFromResponses({
      model: "openai/gpt-4.1-mini",
      input: "search",
      tools: [{ type: "web_search_preview" }],
    });
    expect(serverTool).toBeInstanceOf(Response);
    expect((serverTool as Response).status).toBe(501);
    expect(await (serverTool as Response).json()).toMatchObject({
      error: { code: "unsupported_responses_tool" },
    });

    const malformed = toChatBodyFromResponses({
      model: "openai/gpt-4.1-mini",
      input: [
        { type: "function_call", call_id: "", name: "lookup", arguments: "{}" },
      ],
      tools: [tool],
    });
    expect(malformed).toBeInstanceOf(Response);
    expect((malformed as Response).status).toBe(400);
  });

  it("detects non-streaming tool and structured-content compatibility requests", () => {
    expect(isResponsesChatToolRequest({ input: "hello", model: "x" })).toBe(
      false,
    );
    expect(
      isResponsesChatToolRequest({ input: "hello", model: "x", tools: [tool] }),
    ).toBe(true);
    expect(
      isResponsesChatCompatibilityRequest({
        input: [{ type: "function_call_output", call_id: "c", output: "ok" }],
        model: "x",
      }),
    ).toBe(true);
    expect(
      isResponsesChatToolRequest({
        input: "hello",
        model: "x",
        stream: true,
        tools: [tool],
      }),
    ).toBe(false);
    expect(
      isResponsesChatToolRequest({
        input: [
          {
            role: "user",
            content: [
              { type: "input_image", image_url: "https://x.test/a.png" },
            ],
          },
        ],
        model: "x",
      }),
    ).toBe(true);
  });

  it("preserves mixed text and image ordering for the shared Chat runtime", () => {
    const result = toChatBodyFromResponses({
      model: "openrouter/openai/gpt-4.1-mini",
      input: [
        {
          role: "user",
          content: [
            { type: "input_text", text: "first" },
            {
              type: "input_image",
              image_url: "https://images.example.test/chart.png",
              detail: "high",
            },
            { type: "input_text", text: "last" },
          ],
        },
      ],
      provider: { order: ["openrouter"] },
    });

    expect(result).toEqual({
      model: "openrouter/openai/gpt-4.1-mini",
      messages: [
        {
          role: "user",
          content: [
            { type: "text", text: "first" },
            {
              type: "image_url",
              image_url: {
                url: "https://images.example.test/chart.png",
                detail: "high",
              },
            },
            { type: "text", text: "last" },
          ],
        },
      ],
      provider: { order: ["openrouter"] },
    });
  });

  it("accepts supported base64 image data without decoding or reordering it", () => {
    const dataUrl = "data:image/png;base64,aGVsbG8=";
    const result = toChatBodyFromResponses({
      model: "openai/gpt-4.1-mini",
      input: [
        {
          role: "user",
          content: [{ type: "input_image", image_url: dataUrl }],
        },
      ],
    });

    expect(result).toMatchObject({
      messages: [
        {
          role: "user",
          content: [{ type: "image_url", image_url: { url: dataUrl } }],
        },
      ],
    });
  });

  it.each([
    {
      label: "non-user image",
      content: [{ type: "input_image", image_url: "https://x.test/a.png" }],
      role: "developer",
      status: 400,
      code: "invalid_input_image_role",
    },
    {
      label: "file reference",
      content: [{ type: "input_image", file_id: "file_secret" }],
      role: "user",
      status: 501,
      code: "unsupported_responses_image_reference",
    },
    {
      label: "audio",
      content: [{ type: "input_audio", input_audio: { data: "abc" } }],
      role: "user",
      status: 501,
      code: "unsupported_responses_content_block",
    },
    {
      label: "unsafe data media type",
      content: [
        {
          type: "input_image",
          image_url: "data:text/html;base64,PGgxPng8L2gxPg==",
        },
      ],
      role: "user",
      status: 400,
      code: "invalid_input_image",
    },
    {
      label: "insecure URL",
      content: [{ type: "input_image", image_url: "http://x.test/a.png" }],
      role: "user",
      status: 400,
      code: "invalid_input_image",
    },
    {
      label: "oversized URL",
      content: [
        {
          type: "input_image",
          image_url: `https://x.test/${"a".repeat(8_200)}`,
        },
      ],
      role: "user",
      status: 400,
      code: "invalid_input_image",
    },
    {
      label: "unknown text field",
      content: [{ type: "input_text", text: "hello", private: "drop me" }],
      role: "user",
      status: 501,
      code: "unsupported_responses_content_field",
    },
  ])(
    "rejects unsupported multimodal input without silently dropping it: $label",
    async ({ code, content, role, status }) => {
      const result = toChatBodyFromResponses({
        model: "openai/gpt-4.1-mini",
        input: [{ role, content }],
      });
      expect(result).toBeInstanceOf(Response);
      expect((result as Response).status).toBe(status);
      expect(await (result as Response).json()).toMatchObject({
        error: { code },
      });
    },
  );

  it("rejects unsupported message fields instead of silently dropping them", async () => {
    const result = toChatBodyFromResponses({
      model: "openai/gpt-4.1-mini",
      input: [
        {
          role: "user",
          content: [{ type: "input_text", text: "hello" }],
          secret_provider_option: true,
        },
      ],
    });

    expect(result).toBeInstanceOf(Response);
    expect((result as Response).status).toBe(501);
    expect(await (result as Response).json()).toMatchObject({
      error: {
        code: "unsupported_responses_input_field",
        param: "input.0.secret_provider_option",
      },
    });
  });

  it("translates Chat text and tool calls into Responses output items", async () => {
    const chatResponse = Response.json(
      {
        id: "chatcmpl_123",
        model: "openai/gpt-4.1-mini",
        choices: [
          {
            finish_reason: "tool_calls",
            message: {
              role: "assistant",
              content: "I will check.",
              tool_calls: [
                {
                  id: "call_weather_1",
                  type: "function",
                  function: {
                    name: "get_weather",
                    arguments: '{"city":"Paris"}',
                  },
                },
              ],
            },
          },
        ],
        usage: {
          prompt_tokens: 20,
          completion_tokens: 7,
          total_tokens: 27,
          cost: 0.00001,
          cost_micro_usd: 10,
        },
      },
      { headers: { "x-generation-id": "gen_123" } },
    );

    const response = await toResponsesResponse(chatResponse);
    expect(response.status).toBe(200);
    expect(response.headers.get("x-generation-id")).toBe("gen_123");
    expect(await response.json()).toMatchObject({
      id: "chatcmpl_123",
      object: "response",
      model: "openai/gpt-4.1-mini",
      status: "completed",
      gateway_generation_id: "gen_123",
      output_text: "I will check.",
      output: [
        {
          type: "message",
          role: "assistant",
          status: "completed",
          content: [
            { type: "output_text", text: "I will check.", annotations: [] },
          ],
        },
        {
          type: "function_call",
          call_id: "call_weather_1",
          name: "get_weather",
          arguments: '{"city":"Paris"}',
          status: "completed",
        },
      ],
      usage: {
        input_tokens: 20,
        output_tokens: 7,
        total_tokens: 27,
        cost: 0.00001,
        cost_micro_usd: 10,
      },
    });
  });

  it("returns a redacted 502 for malformed successful Chat output", async () => {
    const response = await toResponsesResponse(
      new Response("<html>provider secret</html>", {
        headers: { "content-type": "text/html" },
        status: 200,
      }),
    );

    expect(response.status).toBe(502);
    expect(JSON.stringify(await response.json())).not.toContain(
      "provider secret",
    );
  });

  it("rejects unsupported image output instead of dropping the content", async () => {
    const response = await toResponsesResponse(
      Response.json({
        id: "chatcmpl_image",
        choices: [
          {
            finish_reason: "stop",
            message: {
              content: [
                {
                  type: "image_url",
                  image_url: { url: "https://private.example.test/result.png" },
                },
              ],
            },
          },
        ],
      }),
    );

    expect(response.status).toBe(502);
    expect(await response.json()).toEqual({
      error: {
        code: "invalid_provider_response",
        message: "Upstream provider returned an invalid response.",
        type: "api_error",
      },
    });
  });

  it.each([
    { images: [{ image_url: "https://private.example.test/result.png" }] },
    { images: [{ image_url: "data:image/png;base64,c2VjcmV0" }] },
  ])("redacts Chat message.images output: $images", async (messageFields) => {
    const response = await toResponsesResponse(
      Response.json({
        id: "chatcmpl_images",
        choices: [
          {
            finish_reason: "stop",
            message: { content: "caption", ...messageFields },
          },
        ],
      }),
    );

    const body = await response.text();
    expect(response.status).toBe(502);
    expect(body).not.toContain("private.example.test");
    expect(body).not.toContain("c2VjcmV0");
    expect(JSON.parse(body)).toMatchObject({
      error: { code: "invalid_provider_response" },
    });
  });

  it("marks missing usage pending instead of fabricating zero tokens", async () => {
    const response = await toResponsesResponse(
      Response.json({
        id: "chatcmpl_pending",
        model: "openai/gpt-4.1-mini",
        choices: [
          {
            finish_reason: "tool_calls",
            message: {
              content: null,
              tool_calls: [
                {
                  id: "call_pending",
                  function: { name: "lookup", arguments: "{}" },
                },
              ],
            },
          },
        ],
      }),
    );
    const body = (await response.json()) as Record<string, unknown>;

    expect(response.status).toBe(200);
    expect(response.headers.get("x-gateway-accounting-state")).toBe("pending");
    expect(body).not.toHaveProperty("usage");
    expect(body.gateway_accounting_status).toBe("pending_reconciliation");
  });

  it("marks malformed usage pending instead of echoing impossible totals", async () => {
    const response = await toResponsesResponse(
      Response.json({
        id: "chatcmpl_bad_usage",
        model: "openai/gpt-4.1-mini",
        choices: [
          {
            finish_reason: "stop",
            message: { content: "done" },
          },
        ],
        usage: { prompt_tokens: 5, completion_tokens: 4, total_tokens: 2 },
      }),
    );
    const body = (await response.json()) as Record<string, unknown>;

    expect(response.headers.get("x-gateway-accounting-state")).toBe("pending");
    expect(body).not.toHaveProperty("usage");
  });
});
