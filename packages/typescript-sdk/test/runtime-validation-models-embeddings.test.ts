import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { WheelRouter, WheelRouterError } from "../src/index.js";

const API_KEY_MARKER = "runtime-validation-api-key-marker";
const RESPONSE_MARKER = "runtime-validation-response-marker";
const INVALID_SHAPE_ERROR = {
  status: 200,
  code: "invalid_response_shape",
  message: "Response body does not match the expected schema",
};

function createClient(payload: unknown): WheelRouter {
  return new WheelRouter({
    apiKey: API_KEY_MARKER,
    baseURL: "https://gateway.example/v1",
    fetch: vi.fn<typeof fetch>(async () => Response.json(payload)),
  });
}

async function caughtError(
  operation: () => Promise<unknown>,
): Promise<unknown> {
  try {
    await operation();
  } catch (error) {
    return error;
  }
  throw new Error("Expected operation to reject");
}

function renderedError(error: unknown): string {
  const stack = error instanceof Error ? (error.stack ?? "") : "";
  let serialized = "";
  try {
    serialized = JSON.stringify(error);
  } catch {
    serialized = "<unserializable>";
  }
  return `${String(error)}\n${stack}\n${serialized}`;
}

async function expectInvalidShape(
  operation: () => Promise<unknown>,
): Promise<void> {
  const error = await caughtError(operation);

  expect(error).toBeInstanceOf(WheelRouterError);
  expect(error).toMatchObject(INVALID_SHAPE_ERROR);
  expect(renderedError(error)).not.toContain(RESPONSE_MARKER);
  expect(renderedError(error)).not.toContain(API_KEY_MARKER);
}

beforeEach(() => {
  vi.stubGlobal(
    "fetch",
    vi.fn(() => {
      throw new Error(
        "Global fetch must not be used by runtime-validation tests",
      );
    }),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("models.list runtime response validation", () => {
  it.each([
    ["a non-object envelope", [RESPONSE_MARKER]],
    ["a missing object field", { data: [], marker: RESPONSE_MARKER }],
    ["a missing data field", { object: "list", marker: RESPONSE_MARKER }],
    [
      "a model missing id",
      { object: "list", data: [{ object: "model", marker: RESPONSE_MARKER }] },
    ],
    [
      "a model missing object",
      {
        object: "list",
        data: [{ id: "openai/gpt-test", marker: RESPONSE_MARKER }],
      },
    ],
  ])("rejects %s with a fixed safe error", async (_name, payload) => {
    const client = createClient(payload);

    await expectInvalidShape(() => client.models.list());
  });

  it("accepts a valid additive envelope and model", async () => {
    const payload = {
      object: "list",
      data: [
        {
          id: "openai/gpt-test",
          object: "model",
          created: 1_800_000_000,
          owned_by: "openai",
          context_length: 128_000,
        },
      ],
      provider_metadata: { region: "synthetic" },
    };
    const client = createClient(payload);

    await expect(client.models.list()).resolves.toEqual(payload);
  });
});

describe("embeddings.create runtime response validation", () => {
  const createEmbedding = (payload: unknown) =>
    createClient(payload).embeddings.create({
      model: "openai/text-embedding-test",
      input: "hello",
    });

  it.each([
    ["a non-object envelope", RESPONSE_MARKER],
    [
      "a missing object field",
      { data: [], model: "embedding-model", marker: RESPONSE_MARKER },
    ],
    [
      "a missing data field",
      { object: "list", model: "embedding-model", marker: RESPONSE_MARKER },
    ],
    [
      "a missing model field",
      { object: "list", data: [], marker: RESPONSE_MARKER },
    ],
    [
      "an item missing object",
      {
        object: "list",
        data: [{ index: 0, embedding: [0.25], marker: RESPONSE_MARKER }],
        model: "embedding-model",
      },
    ],
    [
      "an item with a non-integer index",
      {
        object: "list",
        data: [
          {
            object: "embedding",
            index: 0.5,
            embedding: [0.25],
            marker: RESPONSE_MARKER,
          },
        ],
        model: "embedding-model",
      },
    ],
    [
      "an item with a non-numeric embedding member",
      {
        object: "list",
        data: [
          { object: "embedding", index: 0, embedding: [0.25, RESPONSE_MARKER] },
        ],
        model: "embedding-model",
      },
    ],
    [
      "a null usage",
      {
        object: "list",
        data: [],
        model: "embedding-model",
        usage: null,
        marker: RESPONSE_MARKER,
      },
    ],
    [
      "usage missing prompt_tokens",
      {
        object: "list",
        data: [],
        model: "embedding-model",
        usage: { total_tokens: 1, marker: RESPONSE_MARKER },
      },
    ],
    [
      "usage missing total_tokens",
      {
        object: "list",
        data: [],
        model: "embedding-model",
        usage: { prompt_tokens: 1, marker: RESPONSE_MARKER },
      },
    ],
    [
      "usage with a non-numeric token count",
      {
        object: "list",
        data: [],
        model: "embedding-model",
        usage: { prompt_tokens: RESPONSE_MARKER, total_tokens: 1 },
      },
    ],
  ])("rejects %s with a fixed safe error", async (_name, payload) => {
    await expectInvalidShape(() => createEmbedding(payload));
  });

  it.each([
    ["numeric array", [0.125, -0.25]],
    ["base64 string", "AACAPwAAAMA="],
  ])(
    "accepts a valid additive response with a %s embedding",
    async (_name, embedding) => {
      const payload = {
        object: "list",
        data: [
          {
            object: "embedding",
            index: 0,
            embedding,
            provider: "synthetic",
          },
        ],
        model: "openai/text-embedding-test",
        usage: { prompt_tokens: 1, total_tokens: 1, cached_tokens: 0 },
        request_metadata: { trace: "safe-additive-field" },
      };

      await expect(createEmbedding(payload)).resolves.toEqual(payload);
    },
  );
});
