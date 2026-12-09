import { DrizzleQueryError } from "drizzle-orm";
import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  selectFails: false,
  error: new Error("unused"),
}));
vi.mock("#/db", () => ({
  db: {
    transaction: async (callback: (tx: { select: () => never }) => unknown) =>
      callback({ select: () => { throw state.error; } }),
    select: () => ({
      from: () => ({
        where: () => ({
          limit: async () => {
            if (state.selectFails) throw state.error;
            return [
              { enabled: true, samplingRatePpm: 1_000_000, apiKeyIds: null },
            ];
          },
        }),
      }),
    }),
    insert: () => ({
      values: () => ({
        onConflictDoUpdate: async () => {
          throw state.error;
        },
      }),
    }),
  },
}));
vi.mock("#/lib/session.server", () => ({ readCurrentSession: vi.fn() }));

import { exchangeApiKeyAuthCode } from "./api-keys.server";
import { saveGenerationContentIfEnabled } from "./generation-content.server";
import { writeCachedChatCompletionResponse } from "./response-cache.server";

const privateValue = "synthetic-private-content-never-log";
let warn: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  state.selectFails = false;
  state.error = new DrizzleQueryError(
    "insert private_content values ($1)",
    [privateValue],
    Object.assign(new Error(`driver detail: ${privateValue}`), {
      code: "23505",
    }),
  );
  warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

function expectSafeLog() {
  expect(warn).toHaveBeenCalledOnce();
  expect(warn.mock.calls[0]).toHaveLength(2);
  expect(warn.mock.calls[0][1]).toEqual({
    category: "database_error",
    sqlState: "23505",
  });
  expect(JSON.stringify(warn.mock.calls)).not.toContain(privateValue);
}

describe("database failures at sensitive logging boundaries", () => {
  it("does not log authorization-code SQL bind values", async () => {
    state.selectFails = true;
    expect(await exchangeApiKeyAuthCode({ code: privateValue })).toEqual({
      error: "auth_code_store_unavailable",
    });
    expectSafeLog();
  });

  it("does not log response-cache body bind values", async () => {
    const result = await writeCachedChatCompletionResponse({
      apiKeyHash: "fixture-hash",
      body: {
        model: "fixture-model",
        messages: [{ role: "user", content: privateValue }],
        prompt_cache_key: "fixture-cache",
      },
      model: "fixture-model",
      provider: "openai",
      response: Response.json({
        choices: [{ message: { content: privateValue } }],
      }),
      sourceGenerationId: "fixture-generation",
      userId: "fixture-user",
    });
    expect(result.saved).toBe(false);
    expectSafeLog();
  });

  it("does not log retained prompt or output bind values", async () => {
    vi.stubEnv("GENERATION_CONTENT_RETENTION_ENABLED", "true");
    expect(
      await saveGenerationContentIfEnabled({
        apiKeyId: "fixture-key",
        generationId: "fixture-generation",
        input: privateValue,
        output: privateValue,
        userId: "fixture-user",
        workspaceId: "fixture-workspace",
      }),
    ).toEqual({ saved: false, reason: "storage_failed" });
    expectSafeLog();
  });
});
