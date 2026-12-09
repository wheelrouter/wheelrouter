import { describe, expect, it, vi } from "vitest";

import { createAccountedModelDispatcher } from "#/lib/ai/accounted-model-dispatcher.server";

describe("accounted model dispatcher", () => {
  it("routes a nested call through the ordinary gateway with a child idempotency key", async () => {
    const dispatch = vi.fn(async (request: Request) => {
      expect(request.headers.get("authorization")).toBe("Bearer sk-agw_test");
      expect(request.headers.get("idempotency-key")).toBe("parent:advisor:0");
      expect(await request.json()).toEqual({
        max_completion_tokens: 768,
        messages: [{ role: "user", content: "hello" }],
        model: "openai/gpt-5.6-sol",
        stream: false,
      });
      return Response.json(
        {
          choices: [{ message: { content: "advice" } }],
          model: "openai/gpt-5.6-sol",
        },
        { headers: { "x-generation-id": "gen-nested-1" } },
      );
    });
    const dispatcher = createAccountedModelDispatcher({
      authorization: "Bearer sk-agw_test",
      dispatch,
      parentRequest: new Request("https://gateway.test/api/chat/completions", {
        headers: { "x-openrouter-http-referer": "https://app.test" },
      }),
    });

    await expect(
      dispatcher({
        idempotencyKey: "parent:advisor:0",
        maxCompletionTokens: 768,
        messages: [{ role: "user", content: "hello" }],
        model: "openai/gpt-5.6-sol",
        purpose: "advisor",
      }),
    ).resolves.toEqual({
      content: "advice",
      generationId: "gen-nested-1",
      model: "openai/gpt-5.6-sol",
      ok: true,
    });
  });

  it("fails closed when the gateway omits generation evidence", async () => {
    const dispatcher = createAccountedModelDispatcher({
      authorization: "Bearer sk-agw_test",
      dispatch: async () =>
        Response.json({ choices: [{ message: { content: "answer" } }] }),
      parentRequest: new Request("https://gateway.test/api/chat/completions"),
    });

    await expect(
      dispatcher({
        idempotencyKey: "parent:subagent:0",
        maxCompletionTokens: 768,
        messages: [{ role: "user", content: "hello" }],
        model: "worker",
        purpose: "subagent",
      }),
    ).resolves.toMatchObject({
      code: "nested_gateway_missing_evidence",
      ok: false,
      status: 502,
    });
  });

  it("preserves structured gateway failures", async () => {
    const dispatcher = createAccountedModelDispatcher({
      authorization: "Bearer sk-agw_test",
      dispatch: async () =>
        Response.json(
          { error: { code: "insufficient_credits", message: "No credits." } },
          { status: 402 },
        ),
      parentRequest: new Request("https://gateway.test/api/chat/completions"),
    });

    await expect(
      dispatcher({
        idempotencyKey: "parent:fusion:0",
        maxCompletionTokens: 768,
        messages: [{ role: "user", content: "hello" }],
        model: "candidate",
        purpose: "fusion_candidate",
      }),
    ).resolves.toEqual({
      code: "insufficient_credits",
      message: "No credits.",
      ok: false,
      status: 402,
    });
  });

  it("rejects construction without a gateway bearer token", () => {
    expect(() =>
      createAccountedModelDispatcher({
        authorization: "",
        parentRequest: new Request("https://gateway.test/api/chat/completions"),
      }),
    ).toThrow("authenticated gateway bearer token");
  });
});
