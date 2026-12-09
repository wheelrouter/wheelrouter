import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  authenticate: vi.fn(),
  chat: vi.fn(),
}));

vi.mock("#/lib/openai-compatible", async (importOriginal) => {
  const original =
    await importOriginal<typeof import("#/lib/openai-compatible")>();
  return {
    ...original,
    authenticateInferenceApiRequest: mocks.authenticate,
  };
});

vi.mock("#/lib/ai/chat-completions-api.server", () => ({
  handleChatCompletionsApiPost: mocks.chat,
}));

import { handleResponsesApiPost } from "#/lib/ai/responses-api.server";

const authenticated = {
  apiKeyHash: "hash",
  apiKeyId: "key_1",
  apiKeyName: "test",
  allowedModels: [],
  budgetResetInterval: null,
  canManageKeys: false,
  includeByokUsageInLimits: false,
  monthlyBudgetMicroUsd: null,
  requestsPerMinute: null,
  userId: "user_1",
  workspaceId: "workspace_1",
};

const tool = {
  type: "function",
  name: "get_weather",
  parameters: { type: "object" },
};

beforeEach(() => {
  mocks.authenticate.mockReset().mockResolvedValue(authenticated);
  mocks.chat.mockReset();
});

describe("Responses non-streaming function tools route", () => {
  it("routes multimodal Responses input through the authenticated Chat runtime", async () => {
    mocks.chat.mockResolvedValue(
      Response.json({
        id: "chatcmpl_vision_1",
        model: "openrouter/openai/gpt-4.1-mini",
        choices: [
          {
            finish_reason: "stop",
            message: { role: "assistant", content: "A chart." },
          },
        ],
        usage: { prompt_tokens: 8, completion_tokens: 2, total_tokens: 10 },
      }),
    );

    const response = await handleResponsesApiPost(
      new Request("https://gateway.example/v1/responses", {
        method: "POST",
        headers: { authorization: "Bearer sk-test" },
        body: JSON.stringify({
          model: "openrouter/openai/gpt-4.1-mini",
          input: [
            {
              role: "user",
              content: [
                { type: "input_text", text: "Describe this" },
                {
                  type: "input_image",
                  image_url: "https://images.example.test/chart.png",
                },
              ],
            },
          ],
        }),
      }),
    );

    expect(mocks.authenticate).toHaveBeenCalledTimes(1);
    expect(mocks.chat).toHaveBeenCalledTimes(1);
    const [chatRequest, context] = mocks.chat.mock.calls[0];
    expect(context).toEqual({ authenticated, billingSurface: "responses" });
    expect(await chatRequest.json()).toEqual({
      model: "openrouter/openai/gpt-4.1-mini",
      messages: [
        {
          role: "user",
          content: [
            { type: "text", text: "Describe this" },
            {
              type: "image_url",
              image_url: { url: "https://images.example.test/chart.png" },
            },
          ],
        },
      ],
    });
    expect(await response.json()).toMatchObject({
      model: "openrouter/openai/gpt-4.1-mini",
      output_text: "A chart.",
      output: [
        {
          type: "message",
          role: "assistant",
          content: [{ type: "output_text", text: "A chart." }],
        },
      ],
    });
  });

  it("reuses authenticated Chat execution and returns Responses function calls", async () => {
    mocks.chat.mockResolvedValue(
      Response.json(
        {
          id: "chatcmpl_1",
          model: "openai/gpt-4.1-mini",
          choices: [
            {
              finish_reason: "tool_calls",
              message: {
                role: "assistant",
                content: null,
                tool_calls: [
                  {
                    id: "call_1",
                    type: "function",
                    function: { name: "lookup", arguments: '{"id":1}' },
                  },
                ],
              },
            },
          ],
          usage: { prompt_tokens: 5, completion_tokens: 4, total_tokens: 9 },
        },
        { headers: { "x-generation-id": "gen_1" } },
      ),
    );

    const response = await handleResponsesApiPost(
      new Request("https://gateway.example/v1/responses", {
        method: "POST",
        headers: { authorization: "Bearer sk-test" },
        body: JSON.stringify({
          model: "openai/gpt-4.1-mini",
          input: "Find it",
          tools: [
            {
              type: "function",
              name: "lookup",
              parameters: { type: "object" },
            },
          ],
          tool_choice: "auto",
        }),
      }),
    );

    expect(mocks.authenticate).toHaveBeenCalledTimes(1);
    expect(mocks.chat).toHaveBeenCalledTimes(1);
    const [chatRequest, context] = mocks.chat.mock.calls[0];
    expect(context).toEqual({
      authenticated,
      billingSurface: "responses",
    });
    expect(await chatRequest.json()).toMatchObject({
      model: "openai/gpt-4.1-mini",
      messages: [{ role: "user", content: "Find it" }],
      tools: [
        {
          type: "function",
          function: { name: "lookup", parameters: { type: "object" } },
        },
      ],
      tool_choice: "auto",
    });
    expect(await response.json()).toMatchObject({
      gateway_generation_id: "gen_1",
      output: [
        {
          type: "function_call",
          call_id: "call_1",
          name: "lookup",
          arguments: '{"id":1}',
          status: "completed",
        },
      ],
    });
  });

  it("rejects a non-boolean stream before Chat dispatch", async () => {
    const response = await handleResponsesApiPost(
      new Request("https://gateway.example/v1/responses", {
        method: "POST",
        headers: { authorization: "Bearer sk-test" },
        body: JSON.stringify({
          model: "openai/gpt-4.1-mini",
          input: "Find it",
          stream: "false",
          tools: [{ type: "function", name: "lookup" }],
        }),
      }),
    );

    expect(response.status).toBe(400);
    expect(mocks.authenticate).toHaveBeenCalledTimes(1);
    expect(mocks.chat).not.toHaveBeenCalled();
  });

  it("explicitly rejects output-image controls before provider dispatch", async () => {
    const response = await handleResponsesApiPost(
      new Request("https://gateway.example/v1/responses", {
        method: "POST",
        headers: { authorization: "Bearer sk-test" },
        body: JSON.stringify({
          model: "openai/gpt-4.1-mini",
          input: "Draw a cat",
          modalities: ["image"],
          image_config: { aspect_ratio: "1:1" },
        }),
      }),
    );

    expect(response.status).toBe(501);
    expect(await response.json()).toMatchObject({
      error: { code: "unsupported_responses_control" },
    });
    expect(mocks.chat).not.toHaveBeenCalled();
  });

  it("authenticates before returning a validation error and never dispatches", async () => {
    const response = await handleResponsesApiPost(
      new Request("https://gateway.example/v1/responses", {
        method: "POST",
        headers: { authorization: "Bearer sk-test" },
        body: JSON.stringify({
          model: "openai/gpt-4.1-mini",
          input: "Search",
          tools: [{ type: "web_search_preview" }],
        }),
      }),
    );

    expect(response.status).toBe(501);
    expect(mocks.authenticate).toHaveBeenCalledTimes(1);
    expect(mocks.chat).not.toHaveBeenCalled();
  });

  it.each([
    {
      label: "top-level field",
      body: { input: "Search", tools: [tool], private_option: true },
    },
    {
      label: "tool field",
      body: { input: "Search", tools: [{ ...tool, private_option: true }] },
    },
    {
      label: "tool choice field",
      body: {
        input: "Search",
        tools: [tool],
        tool_choice: { type: "function", name: "get_weather", extra: true },
      },
    },
    {
      label: "function call field",
      body: {
        input: [
          {
            type: "function_call",
            call_id: "call_1",
            name: "get_weather",
            arguments: "{}",
            extra: true,
          },
        ],
      },
    },
    {
      label: "function output content field",
      body: {
        input: [
          {
            type: "function_call",
            call_id: "call_1",
            name: "get_weather",
            arguments: "{}",
          },
          {
            type: "function_call_output",
            call_id: "call_1",
            output: [{ type: "input_text", text: "sunny", extra: true }],
          },
        ],
      },
    },
  ])(
    "rejects an unsupported $label before Chat/provider dispatch",
    async ({ body }) => {
      const response = await handleResponsesApiPost(
        new Request("https://gateway.example/v1/responses", {
          method: "POST",
          headers: { authorization: "Bearer sk-test" },
          body: JSON.stringify({ model: "openai/gpt-4.1-mini", ...body }),
        }),
      );

      expect(response.status).toBe(501);
      expect(await response.json()).toMatchObject({
        error: { code: "unsupported_responses_field" },
      });
      expect(mocks.chat).not.toHaveBeenCalled();
    },
  );
});
