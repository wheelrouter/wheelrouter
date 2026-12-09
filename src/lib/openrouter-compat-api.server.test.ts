import { describe, expect, it } from "vitest";

import {
  handleDeprecatedCoinbaseCreditsRequest,
  handleEmptyOpenRouterDataListRequest,
  handleEmptyOpenRouterListRequest,
  handleEmbeddingModelsRequest,
  handleUnsupportedOpenRouterEndpointRequest,
} from "#/lib/openrouter-compat-api.server";

describe("OpenRouter compatibility API placeholders", () => {
  it("returns an OpenAI-compatible auth error for protected unsupported endpoints", async () => {
    const response = await handleUnsupportedOpenRouterEndpointRequest(
      new Request("https://gateway.example/responses", { method: "POST" }),
      { feature: "Responses API" },
    );
    const body = (await response.json()) as {
      error: { code: string; type: string };
    };

    expect(response.status).toBe(401);
    expect(body.error).toMatchObject({
      code: "missing_api_key",
      type: "authentication_error",
    });
  });

  it("returns certified embedding models once an adapter is available", async () => {
    const response = handleEmbeddingModelsRequest(
      new Request("https://gateway.example/embeddings/models"),
    );
    const body = (await response.json()) as {
      data: Array<{ id: string }>;
      object: string;
    };

    expect(response.status).toBe(200);
    expect(body.object).toBe("list");
    expect(body.data.map((model) => model.id)).toContain(
      "openai/text-embedding-3-small",
    );
  });

  it("returns stable empty lists for registry-style compatibility surfaces", async () => {
    const response = handleEmptyOpenRouterListRequest();
    const body = (await response.json()) as {
      data: Array<unknown>;
      object: string;
    };

    expect(response.status).toBe(200);
    expect(body).toEqual({ object: "list", data: [] });
  });

  it("returns data-only empty lists for registry endpoints that use that envelope", async () => {
    const response = handleEmptyOpenRouterDataListRequest();
    const body = (await response.json()) as { data: Array<unknown> };

    expect(response.status).toBe(200);
    expect(body).toEqual({ data: [] });
  });

  it("returns the official 410 for deprecated Coinbase credits checkout", async () => {
    const response = handleDeprecatedCoinbaseCreditsRequest();
    const body = (await response.json()) as {
      error: { code: number; message: string };
    };

    expect(response.status).toBe(410);
    expect(body.error.code).toBe(410);
    expect(body.error.message).toContain(
      "Coinbase Commerce credits API has been removed",
    );
  });
});
