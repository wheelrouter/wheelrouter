import { describe, expect, it, vi } from "vitest";

import { handleOpenRouterModelDetailRequest } from "#/lib/openrouter-model-detail.server";

const MODEL_URL = "https://openrouter.ai/api/v1/model/deepgram/aura-2";
const ENDPOINTS_URL =
  "https://openrouter.ai/api/v1/models/deepgram/aura-2/endpoints";
const MODEL_PAGE_URL = "https://openrouter.ai/deepgram/aura-2";
const IMAGE_ENDPOINTS_URL =
  "https://openrouter.ai/api/v1/images/models/black-forest-labs/flux.2-pro/endpoints";

describe("OpenRouter model detail API", () => {
  it("merges official model metadata and provider endpoints", async () => {
    const model = {
      architecture: {
        input_modalities: ["text"],
        output_modalities: ["speech"],
      },
      description: "A multilingual text-to-speech model.",
      id: "deepgram/aura-2",
      name: "Deepgram: Aura-2",
    };
    const endpoint = {
      name: "Deepgram",
      pricing: { prompt: "0.00003" },
      provider_name: "Deepgram",
      status: 0,
    };
    const fetchImpl = mockOpenRouterFetch({
      endpointsResponse: Response.json({
        data: { endpoints: [endpoint], id: model.id },
      }),
      modelResponse: Response.json({ data: model }),
    });

    const response = await handleOpenRouterModelDetailRequest(
      "deepgram",
      "aura-2",
      fetchImpl,
    );
    const body = await readSuccessBody(response);

    expect(response.status).toBe(200);
    expect(body.data).toMatchObject({
      descriptionFact: {
        description: model.description,
        isSummary: false,
        source: "catalog",
      },
      endpoints: [endpoint],
      endpointsAvailable: true,
      model,
    });
    expect(fetchImpl).toHaveBeenCalledWith(
      MODEL_URL,
      expect.objectContaining({
        headers: { accept: "application/json", "accept-encoding": "identity" },
        signal: expect.any(AbortSignal),
      }),
    );
    expect(fetchImpl).toHaveBeenCalledWith(
      ENDPOINTS_URL,
      expect.objectContaining({
        headers: { accept: "application/json", "accept-encoding": "identity" },
        signal: expect.any(AbortSignal),
      }),
    );

    const returnedEndpoint = body.data.endpoints[0];
    expect(returnedEndpoint).toMatchObject({ status: 0 });
    expect(returnedEndpoint).not.toHaveProperty("online");
    expect(returnedEndpoint).not.toHaveProperty("available");
    expect(returnedEndpoint).not.toHaveProperty("isOnline");
  });

  it("returns 404 when the official model does not exist", async () => {
    const fetchImpl = mockOpenRouterFetch({
      endpointsResponse: Response.json({ data: { endpoints: [] } }),
      modelResponse: Response.json(
        { error: "Model not found" },
        { status: 404 },
      ),
    });

    const response = await handleOpenRouterModelDetailRequest(
      "deepgram",
      "missing",
      fetchImpl,
    );

    expect(response.status).toBe(404);
    await expect(response.json()).resolves.toMatchObject({
      error: "Official OpenRouter model not found.",
      modelId: "deepgram/missing",
    });
  });

  it("maps an upstream model failure to a temporary gateway error", async () => {
    const fetchImpl = mockOpenRouterFetch({
      endpointsResponse: Response.json({ data: { endpoints: [] } }),
      modelResponse: Response.json(
        { error: "Upstream unavailable" },
        { status: 503 },
      ),
    });

    const response = await handleOpenRouterModelDetailRequest(
      "deepgram",
      "aura-2",
      fetchImpl,
    );

    expect(response.status).toBe(502);
    await expect(response.json()).resolves.toMatchObject({
      error: "Official OpenRouter model metadata is temporarily unavailable.",
      modelId: "deepgram/aura-2",
    });
  });

  it("keeps model metadata when endpoint discovery is unavailable", async () => {
    const model = {
      id: "deepgram/aura-2",
      name: "Deepgram: Aura-2",
    };
    const fetchImpl = mockOpenRouterFetch({
      endpointsResponse: Response.json(
        { error: "Endpoint service unavailable" },
        { status: 503 },
      ),
      modelResponse: Response.json({ data: model }),
    });

    const response = await handleOpenRouterModelDetailRequest(
      "deepgram",
      "aura-2",
      fetchImpl,
    );
    const body = await readSuccessBody(response);

    expect(response.status).toBe(200);
    expect(body.data).toMatchObject({
      descriptionFact: emptyDescriptionFact(),
      endpoints: [],
      endpointsAvailable: false,
      model,
    });
  });

  it("keeps model metadata when endpoint discovery throws a network error", async () => {
    const model = {
      architecture: {
        input_modalities: ["text"],
        output_modalities: ["speech"],
      },
      id: "deepgram/aura-2",
      name: "Deepgram: Aura-2",
    };
    const fetchImpl = mockOpenRouterFetch({
      endpointsResponse: new TypeError("fetch failed"),
      modelResponse: Response.json({ data: model }),
    });

    const response = await handleOpenRouterModelDetailRequest(
      "deepgram",
      "aura-2",
      fetchImpl,
    );
    const body = await readSuccessBody(response);

    expect(response.status).toBe(200);
    expect(body.data).toMatchObject({
      descriptionFact: emptyDescriptionFact(),
      endpoints: [],
      endpointsAvailable: false,
      model,
    });
    expect(fetchImpl).toHaveBeenCalledWith(
      ENDPOINTS_URL,
      expect.objectContaining({
        headers: { accept: "application/json", "accept-encoding": "identity" },
        signal: expect.any(AbortSignal),
      }),
    );
  });

  it("fetches official image endpoints and preserves their billing units", async () => {
    const model = {
      architecture: {
        input_modalities: ["text", "image"],
        output_modalities: ["image"],
      },
      id: "black-forest-labs/flux.2-pro",
      name: "Black Forest Labs: FLUX.2 Pro",
    };
    const imageEndpoint = {
      pricing: [
        {
          billable: "output_image",
          cost_usd: "0.03",
          unit: "megapixel",
        },
      ],
      provider_name: "Black Forest Labs",
    };
    const fetchImpl = mockOpenRouterFetch({
      endpointsResponse: Response.json({
        data: { endpoints: [], id: model.id },
      }),
      imageEndpointsResponse: Response.json({
        endpoints: [imageEndpoint],
      }),
      modelResponse: Response.json({ data: model }),
    });

    const response = await handleOpenRouterModelDetailRequest(
      "black-forest-labs",
      "flux.2-pro",
      fetchImpl,
    );
    const body = await readSuccessBody(response);

    expect(response.status).toBe(200);
    expect(body.data).toMatchObject({
      descriptionFact: emptyDescriptionFact(),
      endpoints: [],
      endpointsAvailable: true,
      imageEndpoints: [imageEndpoint],
      imageEndpointsAvailable: true,
      model,
    });
    expect(body.data.imageEndpoints?.[0]).toMatchObject({
      pricing: [
        {
          billable: "output_image",
          cost_usd: "0.03",
          unit: "megapixel",
        },
      ],
    });
    expect(body.source.imageEndpoints).toBe(IMAGE_ENDPOINTS_URL);
    expect(fetchImpl).toHaveBeenCalledWith(
      IMAGE_ENDPOINTS_URL,
      expect.objectContaining({
        headers: { accept: "application/json", "accept-encoding": "identity" },
        signal: expect.any(AbortSignal),
      }),
    );
  });

  it("degrades image endpoint discovery independently from generic endpoints", async () => {
    const model = {
      architecture: {
        input_modalities: ["text"],
        output_modalities: ["image"],
      },
      id: "black-forest-labs/flux.2-pro",
      name: "Black Forest Labs: FLUX.2 Pro",
    };
    const genericEndpoint = {
      name: "Black Forest Labs",
      provider_name: "Black Forest Labs",
    };
    const fetchImpl = mockOpenRouterFetch({
      endpointsResponse: Response.json({
        data: { endpoints: [genericEndpoint], id: model.id },
      }),
      imageEndpointsResponse: new TypeError("image endpoint fetch failed"),
      modelResponse: Response.json({ data: model }),
    });

    const response = await handleOpenRouterModelDetailRequest(
      "black-forest-labs",
      "flux.2-pro",
      fetchImpl,
    );
    const body = await readSuccessBody(response);

    expect(response.status).toBe(200);
    expect(body.data).toMatchObject({
      descriptionFact: emptyDescriptionFact(),
      endpoints: [genericEndpoint],
      endpointsAvailable: true,
      imageEndpoints: [],
      imageEndpointsAvailable: false,
      model,
    });
    expect(fetchImpl).toHaveBeenCalledWith(
      IMAGE_ENDPOINTS_URL,
      expect.any(Object),
    );
  });

  it("does not request image endpoints for non-image output models", async () => {
    const model = {
      architecture: {
        input_modalities: ["text"],
        output_modalities: ["speech"],
      },
      id: "deepgram/aura-2",
      name: "Deepgram: Aura-2",
    };
    const fetchImpl = mockOpenRouterFetch({
      endpointsResponse: Response.json({
        data: { endpoints: [], id: model.id },
      }),
      imageEndpointsResponse: new Error(
        "Non-image models must not request image endpoints",
      ),
      modelResponse: Response.json({ data: model }),
    });

    const response = await handleOpenRouterModelDetailRequest(
      "deepgram",
      "aura-2",
      fetchImpl,
    );
    const body = await readSuccessBody(response);

    expect(response.status).toBe(200);
    expect(body.data).toMatchObject({
      descriptionFact: emptyDescriptionFact(),
      endpoints: [],
      endpointsAvailable: true,
      model,
    });
    expect(fetchImpl).not.toHaveBeenCalledWith(
      expect.stringContaining("/api/v1/images/models/"),
      expect.anything(),
    );
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it("resolves a truncated catalog description from official page metadata", async () => {
    const summary =
      "Aura-2 is a multilingual text-to-speech model for production voice applications...";
    const fullDescription =
      "Aura-2 is a multilingual text-to-speech model for production voice applications. It supports a broad voice catalog and multiple languages.";
    const model = {
      description: summary,
      id: "deepgram/aura-2",
      name: "Deepgram: Aura-2",
    };
    const fetchImpl = mockOpenRouterFetch({
      endpointsResponse: Response.json({ data: { endpoints: [] } }),
      modelPageResponse: new Response(
        `<script type="application/ld+json">${JSON.stringify({
          description: fullDescription,
        })}</script>`,
      ),
      modelResponse: Response.json({ data: model }),
    });

    const response = await handleOpenRouterModelDetailRequest(
      "deepgram",
      "aura-2",
      fetchImpl,
    );
    const body = await readSuccessBody(response);

    expect(response.status).toBe(200);
    expect(body.data.descriptionFact).toEqual({
      description: fullDescription,
      isSummary: false,
      source: "model-page-json-ld",
    });
    expect(fetchImpl).toHaveBeenCalledWith(
      MODEL_PAGE_URL,
      expect.objectContaining({
        headers: { accept: "text/html,application/xhtml+xml" },
        redirect: "error",
        signal: expect.any(AbortSignal),
      }),
    );
  });

  it("keeps the catalog summary and endpoint facts when page resolution fails", async () => {
    const summary =
      "Aura-2 is a multilingual text-to-speech model for production voice applications…";
    const endpoint = {
      name: "Deepgram",
      provider_name: "Deepgram",
      status: 0,
    };
    const model = {
      description: summary,
      id: "deepgram/aura-2",
      name: "Deepgram: Aura-2",
    };
    const fetchImpl = mockOpenRouterFetch({
      endpointsResponse: Response.json({
        data: { endpoints: [endpoint] },
      }),
      modelPageResponse: new TypeError("page fetch failed"),
      modelResponse: Response.json({ data: model }),
    });

    const response = await handleOpenRouterModelDetailRequest(
      "deepgram",
      "aura-2",
      fetchImpl,
    );
    const body = await readSuccessBody(response);

    expect(response.status).toBe(200);
    expect(body.data).toMatchObject({
      descriptionFact: {
        description: summary,
        isSummary: true,
        source: "catalog",
      },
      endpoints: [endpoint],
      endpointsAvailable: true,
      model,
    });
  });

  it("does not fetch the model page for a complete catalog description", async () => {
    const model = {
      description:
        "Aura-2 is a multilingual text-to-speech model for production voice applications.",
      id: "deepgram/aura-2",
      name: "Deepgram: Aura-2",
    };
    const fetchImpl = mockOpenRouterFetch({
      endpointsResponse: Response.json({ data: { endpoints: [] } }),
      modelPageResponse: new Error(
        "Complete descriptions must not fetch the model page",
      ),
      modelResponse: Response.json({ data: model }),
    });

    const response = await handleOpenRouterModelDetailRequest(
      "deepgram",
      "aura-2",
      fetchImpl,
    );
    const body = await readSuccessBody(response);

    expect(response.status).toBe(200);
    expect(body.data.descriptionFact).toEqual({
      description: model.description,
      isSummary: false,
      source: "catalog",
    });
    expect(fetchImpl).not.toHaveBeenCalledWith(
      MODEL_PAGE_URL,
      expect.anything(),
    );
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it("publishes cache policy and official source provenance", async () => {
    const fetchImpl = mockOpenRouterFetch({
      endpointsResponse: Response.json({ data: { endpoints: [] } }),
      modelResponse: Response.json({
        data: { id: "deepgram/aura-2", name: "Deepgram: Aura-2" },
      }),
    });

    const response = await handleOpenRouterModelDetailRequest(
      "deepgram",
      "aura-2",
      fetchImpl,
    );
    const body = await readSuccessBody(response);

    expect(response.headers.get("cache-control")).toBe(
      "public, max-age=300, stale-while-revalidate=3600",
    );
    expect(response.headers.get("x-data-source")).toBe("openrouter-public-api");
    expect(response.headers.get("x-model-availability")).toBe("discovery_only");
    expect(body.source).toEqual({
      endpoints: ENDPOINTS_URL,
      model: MODEL_URL,
      page: "https://openrouter.ai/deepgram/aura-2",
    });
  });
});

function mockOpenRouterFetch(input: {
  endpointsResponse: Response | Error;
  imageEndpointsResponse?: Response | Error;
  modelPageResponse?: Response | Error;
  modelResponse: Response;
}) {
  return vi.fn<typeof fetch>(async (request) => {
    const url = String(request);
    if (url.includes("/api/v1/images/models/")) {
      return resolveMockResponse(input.imageEndpointsResponse, url);
    }
    if (url.includes("/api/v1/models/") && url.endsWith("/endpoints")) {
      return resolveMockResponse(input.endpointsResponse, url);
    }
    if (url.includes("/api/v1/model/")) {
      return input.modelResponse;
    }
    if (url === MODEL_PAGE_URL) {
      return resolveMockResponse(input.modelPageResponse, url);
    }
    throw new Error(`Unexpected OpenRouter request: ${url}`);
  });
}

function resolveMockResponse(
  response: Response | Error | undefined,
  url: string,
): Response {
  if (!response) {
    throw new Error(`Missing mock response for ${url}`);
  }
  if (response instanceof Error) {
    throw response;
  }
  return response;
}

async function readSuccessBody(response: Response) {
  return (await response.json()) as {
    data: {
      descriptionFact: {
        description: string;
        isSummary: boolean;
        source: string;
      };
      endpoints: Array<Record<string, unknown>>;
      endpointsAvailable: boolean;
      imageEndpoints?: Array<Record<string, unknown>>;
      imageEndpointsAvailable?: boolean;
      model: Record<string, unknown> | null;
    };
    source: {
      endpoints: string;
      imageEndpoints?: string;
      model: string;
      page: string;
    };
  };
}

function emptyDescriptionFact() {
  return {
    description: "",
    isSummary: true,
    source: "catalog",
  };
}
