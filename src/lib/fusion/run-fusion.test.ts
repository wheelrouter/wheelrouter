import { describe, expect, it, vi } from "vitest";

import { runFusionOrchestration } from "#/lib/fusion/run-fusion";

function success(content: string) {
  return { content, evidence: null, error: null, recovery: null };
}

function failure(error: string) {
  return { content: "", evidence: null, error, recovery: { kind: "provider" } };
}

describe("runFusionOrchestration", () => {
  it("dispatches every candidate before waiting for one to finish", async () => {
    const resolvers = new Map<
      string,
      (value: ReturnType<typeof success>) => void
    >();
    const callModel = vi.fn((model: string) => {
      if (model === "fuser") return Promise.resolve(success("Fused"));
      return new Promise<ReturnType<typeof success>>((resolve) => {
        resolvers.set(model, resolve);
      });
    });

    const run = runFusionOrchestration({
      callModel,
      fuser: "fuser",
      models: ["one", "two", "three"],
      prompt: "Compare these answers.",
    });

    expect(callModel.mock.calls.map(([model]) => model)).toEqual([
      "one",
      "two",
      "three",
    ]);

    resolvers.get("one")!(success("One"));
    resolvers.get("two")!(success("Two"));
    resolvers.get("three")!(success("Three"));

    await expect(run).resolves.toMatchObject({
      candidates: [{ model: "one" }, { model: "two" }, { model: "three" }],
      degradationReason: null,
      failureReason: null,
      fused: { content: "Fused", model: "fuser" },
    });
  });

  it("excludes failed candidates from the fuser prompt", async () => {
    const callModel = vi.fn(
      async (
        model: string,
        _messages: Array<{ content: string; role: string }>,
      ) => {
        if (model === "two") return failure("HTTP 503");
        if (model === "fuser") return success("Fused");
        return success(`Answer from ${model}`);
      },
    );

    const result = await runFusionOrchestration({
      callModel,
      fuser: "fuser",
      models: ["one", "two", "three"],
      prompt: "Question",
    });

    expect(result.fused?.content).toBe("Fused");
    expect(callModel).toHaveBeenCalledTimes(4);
    const fuserMessages = callModel.mock.calls[3]![1];
    expect(fuserMessages[1]?.content).toContain("Answer from one");
    expect(fuserMessages[1]?.content).toContain("Answer from three");
    expect(fuserMessages[1]?.content).not.toContain("HTTP 503");
    expect(fuserMessages[1]?.content).not.toContain("Candidate 2 — two");
  });

  it("does not call the fuser when every candidate fails", async () => {
    const callModel = vi.fn(async () => failure("HTTP 503"));

    const result = await runFusionOrchestration({
      callModel,
      fuser: "fuser",
      models: ["one", "two", "three"],
      prompt: "Question",
    });

    expect(result.fused).toBeNull();
    expect(result.failureReason).toBe("all_panels_failed");
    expect(callModel).toHaveBeenCalledTimes(3);
    expect(result.degradationReason).toBeNull();
  });

  it("preserves candidate answers when the judge fails", async () => {
    const callModel = vi.fn(async (model: string) =>
      model === "fuser" ? failure("HTTP 503") : success(`Answer from ${model}`),
    );

    const result = await runFusionOrchestration({
      callModel,
      fuser: "fuser",
      models: ["one", "two"],
      prompt: "Question",
    });

    expect(result).toMatchObject({
      candidates: [
        { content: "Answer from one", model: "one" },
        { content: "Answer from two", model: "two" },
      ],
      degradationReason: "judge_failed",
      failureReason: null,
      fused: { content: "", error: "HTTP 503", model: "fuser" },
    });
    expect(callModel).toHaveBeenCalledTimes(3);
  });

  it("types an empty judge completion as a degradation", async () => {
    const callModel = vi.fn(async (model: string) =>
      model === "fuser" ? success("   ") : success(`Answer from ${model}`),
    );

    const result = await runFusionOrchestration({
      callModel,
      fuser: "fuser",
      models: ["one"],
      prompt: "Question",
    });

    expect(result.degradationReason).toBe("judge_failed");
    expect(result.failureReason).toBeNull();
    expect(result.fused).toMatchObject({
      content: "   ",
      error: null,
      model: "fuser",
    });
  });
});
