import { describe, expect, it, vi } from "vitest";

import {
  buildMultiModelToolContext,
  executeMultiModelServerTool,
  isMultiModelServerToolReady,
  type AccountedModelDispatcher,
} from "#/lib/ai/multi-model-server-tools.server";

function accountedDispatcher(): AccountedModelDispatcher {
  let index = 0;
  return vi.fn(async ({ model, purpose }) => ({
    content: `${purpose} answer from ${model}`,
    generationId: `gen-${++index}`,
    model,
    ok: true as const,
  }));
}

describe("multi-model server tools", () => {
  it("reports readiness only when every required accounted model is configured", () => {
    expect(isMultiModelServerToolReady("openrouter:advisor", {})).toBe(false);
    expect(
      isMultiModelServerToolReady("openrouter:advisor", {
        advisor: { model: "openai/gpt-5.6-sol" },
      }),
    ).toBe(true);
    expect(
      isMultiModelServerToolReady("openrouter:fusion", {
        fusion: {
          candidateModels: ["one"],
          judgeModel: "judge",
        },
      }),
    ).toBe(false);
  });

  it("runs advisor only through the accounted dispatcher and records evidence", async () => {
    const dispatch = accountedDispatcher();
    const result = await executeMultiModelServerTool({
      configuration: { advisor: { model: "openai/gpt-5.6-sol" } },
      dispatch,
      id: "openrouter:advisor",
      messages: [{ role: "user", content: "Review this design" }],
      operationId: "parent-1",
    });

    expect(result).toEqual({
      ok: true,
      execution: {
        content: "advisor answer from openai/gpt-5.6-sol",
        generationIds: ["gen-1"],
        id: "openrouter:advisor",
        models: ["openai/gpt-5.6-sol"],
      },
    });
    expect(dispatch).toHaveBeenCalledWith(
      expect.objectContaining({
        idempotencyKey: "parent-1:advisor:0",
        maxCompletionTokens: 768,
        purpose: "advisor",
      }),
    );
  });

  it("runs subagent with text extracted from multipart content", async () => {
    const dispatch = accountedDispatcher();
    const result = await executeMultiModelServerTool({
      configuration: { subagent: { model: "openai/gpt-5.6-luna" } },
      dispatch,
      id: "openrouter:subagent",
      messages: [
        {
          role: "user",
          content: [
            { type: "text", text: "First" },
            { type: "image_url", image_url: { url: "data:image/png;base64,x" } },
            { type: "text", text: "Second" },
          ],
        },
      ],
      operationId: "parent-2",
    });

    expect(result.ok).toBe(true);
    expect(dispatch).toHaveBeenCalledWith(
      expect.objectContaining({
        messages: expect.arrayContaining([
          expect.objectContaining({ content: "First\nSecond", role: "user" }),
        ]),
        purpose: "subagent",
      }),
    );
  });

  it("bounds Fusion to three candidates and accounts for every candidate and judge", async () => {
    const dispatch = accountedDispatcher();
    const result = await executeMultiModelServerTool({
      configuration: {
        fusion: {
          candidateModels: ["one", "two", "three", "four", "one"],
          judgeModel: "judge",
        },
      },
      dispatch,
      id: "openrouter:fusion",
      messages: [{ role: "user", content: "Compare approaches" }],
      operationId: "parent-3",
    });

    expect(dispatch).toHaveBeenCalledTimes(4);
    expect(result).toMatchObject({
      ok: true,
      execution: {
        generationIds: ["gen-1", "gen-2", "gen-3", "gen-4"],
        id: "openrouter:fusion",
        models: ["one", "two", "three", "judge"],
      },
    });
  });

  it("fails closed when generation evidence is missing", async () => {
    const result = await executeMultiModelServerTool({
      configuration: { advisor: { model: "advisor" } },
      dispatch: async () => ({
        content: "unmetered-looking answer",
        generationId: "",
        model: "advisor",
        ok: true,
      }),
      id: "openrouter:advisor",
      messages: [{ role: "user", content: "Hello" }],
      operationId: "parent-4",
    });

    expect(result).toMatchObject({
      code: "multi_model_tool_dispatch_failed",
      ok: false,
      status: 502,
    });
  });

  it("does not dispatch for unsupported input or an aborted request", async () => {
    const dispatch = accountedDispatcher();
    const unsupported = await executeMultiModelServerTool({
      configuration: { advisor: { model: "advisor" } },
      dispatch,
      id: "openrouter:advisor",
      messages: [{ role: "user", content: [{ type: "image_url" }] }],
      operationId: "parent-5",
    });
    const controller = new AbortController();
    controller.abort();
    const aborted = await executeMultiModelServerTool({
      configuration: { advisor: { model: "advisor" } },
      dispatch,
      id: "openrouter:advisor",
      messages: [{ role: "user", content: "Hello" }],
      operationId: "parent-6",
      signal: controller.signal,
    });

    expect(unsupported).toMatchObject({
      code: "multi_model_tool_unsupported_input",
      ok: false,
    });
    expect(aborted).toMatchObject({
      code: "multi_model_tool_cancelled",
      ok: false,
    });
    expect(dispatch).not.toHaveBeenCalled();
  });

  it("builds trusted parent-model context with nested generation ids", () => {
    expect(
      buildMultiModelToolContext({
        content: "Use approach B.",
        generationIds: ["gen-1", "gen-2"],
        id: "openrouter:advisor",
        models: ["advisor"],
      }),
    ).toEqual({
      content: expect.stringContaining("gen-1, gen-2"),
      role: "system",
    });
  });
});
