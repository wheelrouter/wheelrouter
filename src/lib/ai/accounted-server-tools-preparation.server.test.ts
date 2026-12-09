import { describe, expect, it, vi } from "vitest";

import {
  AccountedServerToolPreparationError,
  prepareAccountedServerTools,
} from "#/lib/ai/accounted-server-tools-preparation.server";

const request = new Request("http://localhost:3000/api/chat/completions", {
  method: "POST",
});

describe("accounted server-tool preparation", () => {
  it("runs one configured Advisor call, removes the marker, and injects metered context", async () => {
    const dispatch = vi.fn(async () => ({
      content: "Review the failure modes first.",
      generationId: "gen-advisor-1",
      model: "openai/gpt-5.6-sol",
      ok: true as const,
    }));
    const result = await prepareAccountedServerTools({
      authorization: "Bearer sk-agw_test",
      body: {
        messages: [{ content: "Review this design", role: "user" }],
        tools: [{ type: "openrouter:advisor" }],
      },
      dispatch,
      env: { WHEELROUTER_ADVISOR_MODEL: "openai/gpt-5.6-sol" },
      operationId: "parent-1",
      request,
    });

    expect(result.execution).toMatchObject({
      generationIds: ["gen-advisor-1"],
      id: "openrouter:advisor",
    });
    expect(result.body.tools).toBeUndefined();
    expect(result.body.messages).toEqual([
      expect.objectContaining({
        content: expect.stringContaining("gen-advisor-1"),
        role: "system",
      }),
      { content: "Review this design", role: "user" },
    ]);
    expect(dispatch).toHaveBeenCalledTimes(1);
  });

  it("fails closed when multiple nested-model tools are requested", async () => {
    await expect(prepareAccountedServerTools({
      authorization: "Bearer sk-agw_test",
      body: {
        messages: [{ content: "Help", role: "user" }],
        tools: [
          { type: "openrouter:advisor" },
          { type: "openrouter:subagent" },
        ],
      },
      dispatch: vi.fn(),
      request,
    })).rejects.toBeInstanceOf(AccountedServerToolPreparationError);
  });

  it("does not dispatch when tool execution is disabled for the request", async () => {
    const dispatch = vi.fn();
    const result = await prepareAccountedServerTools({
      authorization: "Bearer sk-agw_test",
      body: {
        max_tool_calls: 0,
        messages: [{ content: "Help", role: "user" }],
        tools: [{ type: "openrouter:advisor" }],
      },
      dispatch,
      request,
    });
    expect(result).toMatchObject({ execution: null });
    expect(result.body.tools).toBeUndefined();
    expect(dispatch).not.toHaveBeenCalled();
  });
});
