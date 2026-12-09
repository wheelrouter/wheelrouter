import { describe, expect, it } from "vitest";

import { gatewayModels } from "#/lib/ai/models";
import { toChatCompletionBody } from "#/lib/ai/text-completions.server";

describe("legacy text completion request mapping", () => {
  it.each([false, true])(
    "keeps supported sampling parameters identical when stream=%s",
    (stream) => {
      const model = gatewayModels[0]!;
      expect(
        toChatCompletionBody(
          {
            model: model.id,
            prompt: "Complete this",
            stream,
            max_tokens: 64,
            n: 2,
            stop: ["END"],
            temperature: 0.3,
            top_p: 0.8,
            presence_penalty: 0.2,
            frequency_penalty: 0.1,
            seed: 9,
            user: "caller-1",
          },
          model,
          "Complete this",
        ),
      ).toEqual({
        model: model.id,
        stream,
        max_tokens: 64,
        n: 2,
        stop: ["END"],
        temperature: 0.3,
        top_p: 0.8,
        presence_penalty: 0.2,
        frequency_penalty: 0.1,
        seed: 9,
        user: "caller-1",
        messages: [{ role: "user", content: "Complete this" }],
      });
    },
  );
});
