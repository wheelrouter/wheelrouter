import { afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ forbidden: vi.fn() }));
vi.mock("#/db", () => ({
  db: new Proxy({}, { get: () => mocks.forbidden }),
  schema: {},
}));
vi.mock("undici", () => ({ fetch: mocks.forbidden, ProxyAgent: class {} }));
vi.mock("#/lib/openai-compatible", async (original) => ({
  ...(await original<typeof import("#/lib/openai-compatible")>()),
  authenticateInferenceApiRequest: async () => ({
    allowedModels: [],
    apiKeyHash: "unit-key-hash",
    apiKeyId: "unit-key",
    userId: "unit-user",
    workspaceId: null,
  }),
}));
import { handleChatCompletionsApiPost } from "./chat-completions-api.server";

afterEach(() => {
  expect(mocks.forbidden).not.toHaveBeenCalled();
  vi.clearAllMocks();
});
describe("GPT-6 compatibility admission", () => {
  it.each(["openai/gpt-6.1-sol", "openai/latest", "~openai/gpt-latest"])(
    "rejects unsupported effort for %s before tools, database or network work",
    async (model) => {
      const response = await handleChatCompletionsApiPost(
        new Request("http://unit.test/v1/chat/completions", {
          method: "POST",
          body: JSON.stringify({
            model,
            reasoning_effort: "none",
            messages: [{ role: "user", content: "hello" }],
          }),
        }),
      );
      expect(response.status).toBe(400);
      expect((await response.json()).error.code).toBe(
        "unsupported_reasoning_effort",
      );
    },
  );
  it("rejects tool requests requiring Responses without pretending to dispatch", async () => {
    const response = await handleChatCompletionsApiPost(
      new Request("http://unit.test/v1/chat/completions", {
        method: "POST",
        body: JSON.stringify({
          model: "openai/gpt-6.1-terra",
          messages: [{ role: "user", content: "hello" }],
          tools: [
            {
              type: "function",
              function: { name: "lookup", parameters: { type: "object" } },
            },
          ],
        }),
      }),
    );
    expect(response.status).toBe(400);
    expect((await response.json()).error.code).toBe("responses_api_required");
  });
});
