import { describe, expect, it } from "vitest";
import { findGatewayModel, listOpenAICompatibleModels } from "./models";
import { toProviderChatCompletionBody } from "#/lib/provider-adapters/chat-completions.server";
import { getGpt6ChatRequestError } from "./openai-gpt6";

const models = [
  ["gpt-6-astra", 10, 50],
  ["gpt-6.1-sol", 2, 10],
  ["gpt-6.1-terra", 1, 5],
  ["gpt-6-sol", 2, 10],
  ["gpt-6-luna", 0.1, 0.5],
] as const;

describe("GPT-6 real model routes", () => {
  it("does not impose direct OpenAI normalization on an OpenRouter BYOK route", () => {
    expect(
      toProviderChatCompletionBody(
        {
          max_tokens: 32,
          temperature: 0.3,
          model: "openrouter/openai/gpt-6.1-sol",
        },
        { model: "openai/gpt-6.1-sol", provider: "openrouter" },
      ),
    ).toMatchObject({
      model: "openai/gpt-6.1-sol",
      max_tokens: 32,
      temperature: 0.3,
    });
  });
  it.each(models)(
    "publishes the exact %s route and standard tariff",
    (id, input, output) => {
      expect(findGatewayModel(`openai/${id}`)).toMatchObject({
        upstreamModel: id,
        provider: "openai",
        capabilities: { contextWindow: 1_050_000 },
        pricing: {
          inputPerMillionUsd: input,
          outputPerMillionUsd: output,
          longContext: {
            promptTokenThreshold: 272_000,
            inputMultiplier: 2,
            outputMultiplier: 1.5,
          },
        },
      });
      expect(
        listOpenAICompatibleModels().data.some(
          (model) => model.id === `openai/${id}`,
        ),
      ).toBe(true);
    },
  );

  it.each(models)(
    "normalizes %s output limits and reasoning instead of leaking legacy controls",
    (id) => {
      const body = toProviderChatCompletionBody(
        {
          messages: [{ role: "user", content: "hello" }],
          max_tokens: 128,
          reasoning: { effort: "low" },
          temperature: 0.7,
          top_p: 0.8,
          logprobs: true,
          top_logprobs: 2,
          stream: true,
        },
        { model: id },
      );
      expect(body).toMatchObject({
        model: id,
        max_completion_tokens: 128,
        reasoning_effort: "low",
        stream_options: { include_usage: true },
      });
      for (const key of [
        "max_tokens",
        "reasoning",
        "temperature",
        "top_p",
        "logprobs",
        "top_logprobs",
      ]) {
        expect(body).not.toHaveProperty(key);
      }
    },
  );

  it("preserves an explicit completion cap and none-compatible sampling", () => {
    expect(
      toProviderChatCompletionBody(
        {
          max_tokens: 10,
          max_completion_tokens: 20,
          reasoning_effort: "none",
          temperature: 0.2,
          top_p: 0.9,
        },
        { model: "gpt-6-luna" },
      ),
    ).toMatchObject({
      max_completion_tokens: 20,
      reasoning_effort: "none",
      temperature: 0.2,
      top_p: 0.9,
    });
  });
  it("translates the Chat reasoning switch instead of silently ignoring it", () => {
    expect(
      toProviderChatCompletionBody(
        { reasoning: { enabled: false } },
        { model: "gpt-6-luna" },
      ),
    ).toMatchObject({ reasoning_effort: "none" });
    expect(
      toProviderChatCompletionBody(
        { reasoning: { enabled: true } },
        { model: "gpt-6.1-sol" },
      ),
    ).toMatchObject({ reasoning_effort: "medium" });
    expect(
      getGpt6ChatRequestError({ reasoning: { enabled: false } }, "gpt-6.1-sol")
        ?.status,
    ).toBe(400);
  });

  it.each(["gpt-6-astra", "gpt-6.1-sol"])(
    "rejects none effort for %s",
    (id) => {
      expect(
        getGpt6ChatRequestError({ reasoning_effort: "none" }, id)?.status,
      ).toBe(400);
    },
  );

  it.each(["gpt-6-astra", "gpt-6.1-sol", "gpt-6.1-terra"])(
    "does not pretend %s supports Chat tool calls",
    (id) => {
      expect(
        getGpt6ChatRequestError({ tools: [{ type: "function" }] }, id)?.status,
      ).toBe(400);
    },
  );

  it("allows certified none-effort legacy GPT-6 tool routes only", () => {
    expect(
      getGpt6ChatRequestError(
        { tools: [{}], reasoning_effort: "none" },
        "gpt-6-luna",
      ),
    ).toBeNull();
    expect(
      getGpt6ChatRequestError(
        { tools: [{}], reasoning_effort: "low" },
        "gpt-6-luna",
      )?.status,
    ).toBe(400);
    expect(
      getGpt6ChatRequestError(
        { reasoning_effort: "experimental" },
        "gpt-6-luna",
      )?.status,
    ).toBe(400);
    expect(
      getGpt6ChatRequestError(
        { reasoning_effort: "experimental" },
        "gpt-4.1-mini",
      ),
    ).toBeNull();
  });
});
