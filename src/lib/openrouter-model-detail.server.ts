import {
  readOpenRouterAliasFact,
  type OpenRouterDetailFailureCode,
  type OpenRouterEndpointFact,
} from "./openrouter-model-detail";
import {
  isTruncatedDescription,
  resolveOpenRouterModelDescription,
  type OpenRouterModelDescriptionSource,
} from "#/lib/openrouter-model-description.server";

const OPENROUTER_ORIGIN = "https://openrouter.ai";

type DescriptionFact = {
  description: string;
  isSummary: boolean;
  source: OpenRouterModelDescriptionSource;
};

export async function handleOpenRouterModelDetailRequest(
  provider: string,
  model: string,
  fetchImpl: typeof fetch = fetch,
) {
  const modelId = `${provider}/${model}`;
  const encodedProvider = encodeURIComponent(provider);
  const encodedModel = encodeURIComponent(model);
  const modelUrl = `${OPENROUTER_ORIGIN}/api/v1/model/${encodedProvider}/${encodedModel}`;
  const endpointsUrl = `${OPENROUTER_ORIGIN}/api/v1/models/${encodedProvider}/${encodedModel}/endpoints`;
  const imageEndpointsUrl = `${OPENROUTER_ORIGIN}/api/v1/images/models/${encodedProvider}/${encodedModel}/endpoints`;

  let modelResponse: Response;
  try {
    modelResponse = await fetchImpl(modelUrl, createRequestInit());
  } catch (error) {
    return unavailableModelResponse(modelId, transportFailureCode(error));
  }

  if (modelResponse.status === 404) {
    return Response.json(
      { error: "Official OpenRouter model not found.", modelId },
      { status: 404 },
    );
  }
  if (!modelResponse.ok) {
    return unavailableModelResponse(
      modelId,
      statusFailureCode(modelResponse.status),
      modelResponse.status,
    );
  }

  let modelPayload: unknown;
  try {
    modelPayload = await modelResponse.json();
  } catch {
    return unavailableModelResponse(
      modelId,
      "invalid_json",
      modelResponse.status,
    );
  }

  const modelData = readRecord(modelPayload).data;
  if (typeof readRecord(modelData).id !== "string")
    return unavailableModelResponse(
      modelId,
      "invalid_schema",
      modelResponse.status,
    );
  const alias = readOpenRouterAliasFact(modelId, modelData);
  const hasImageOutput =
    !alias && readOutputModalities(modelData).includes("image");
  const [descriptionFact, endpointsResult, imageEndpointsResult] =
    await Promise.all([
      resolveDescriptionFact(modelId, modelData, fetchImpl),
      alias
        ? Promise.resolve(null)
        : fetchOptionalJson(fetchImpl, endpointsUrl),
      hasImageOutput
        ? fetchOptionalJson(fetchImpl, imageEndpointsUrl)
        : Promise.resolve(null),
    ]);
  const genericEndpoints = readEndpointResult(
    endpointsResult,
    false,
    Boolean(alias),
  );
  const imageEndpoints = readEndpointResult(imageEndpointsResult, true, false);

  const data: Record<string, unknown> = {
    descriptionFact,
    alias,
    endpoints: genericEndpoints.items,
    endpointsAvailable:
      genericEndpoints.fact.state === "available" ||
      genericEndpoints.fact.state === "empty",
    endpointFacts: genericEndpoints.fact,
    model: modelData ?? null,
  };
  const source: Record<string, string> = {
    endpoints: `${OPENROUTER_ORIGIN}/api/v1/models/${provider}/${model}/endpoints`,
    model: `${OPENROUTER_ORIGIN}/api/v1/model/${provider}/${model}`,
    page: `${OPENROUTER_ORIGIN}/${provider}/${model}`,
  };

  if (hasImageOutput) {
    data.imageEndpoints = imageEndpoints.items;
    data.imageEndpointsAvailable =
      imageEndpoints.fact.state === "available" ||
      imageEndpoints.fact.state === "empty";
    data.imageEndpointFacts = imageEndpoints.fact;
    source.imageEndpoints = `${OPENROUTER_ORIGIN}/api/v1/images/models/${provider}/${model}/endpoints`;
  }

  return Response.json(
    {
      data,
      fetchedAt: new Date().toISOString(),
      modelId,
      object: "openrouter_model_detail",
      source,
    },
    {
      headers: {
        "cache-control":
          genericEndpoints.fact.state === "unavailable" ||
          (hasImageOutput && imageEndpoints.fact.state === "unavailable")
            ? "no-store"
            : "public, max-age=300, stale-while-revalidate=3600",
        "x-data-source": "openrouter-public-api",
        "x-model-availability": "discovery_only",
      },
    },
  );
}

async function resolveDescriptionFact(
  modelId: string,
  modelData: unknown,
  fetchImpl: typeof fetch,
): Promise<DescriptionFact> {
  const description = readRecord(modelData).description;
  if (typeof description !== "string" || description.trim().length === 0) {
    return {
      description: "",
      isSummary: true,
      source: "catalog",
    };
  }

  try {
    const result = await resolveOpenRouterModelDescription(
      modelId,
      description,
      fetchImpl,
    );
    return {
      description: result.description,
      isSummary: result.isSummary,
      source: result.source,
    };
  } catch {
    return {
      description,
      isSummary: isTruncatedDescription(description),
      source: "catalog",
    };
  }
}

function createRequestInit(): RequestInit {
  return {
    headers: { accept: "application/json", "accept-encoding": "identity" },
    signal: AbortSignal.timeout(15_000),
  };
}

type OptionalJsonResult = {
  payload: unknown;
  status: number | null;
  failure: OpenRouterDetailFailureCode | null;
};

async function fetchOptionalJson(
  fetchImpl: typeof fetch,
  url: string,
): Promise<OptionalJsonResult> {
  let response: Response;
  try {
    response = await fetchImpl(url, createRequestInit());
  } catch (error) {
    return {
      payload: null,
      status: null,
      failure: transportFailureCode(error),
    };
  }
  if (!response.ok)
    return {
      payload: null,
      status: response.status,
      failure: statusFailureCode(response.status),
    };
  try {
    return {
      payload: await response.json(),
      status: response.status,
      failure: null,
    };
  } catch {
    return { payload: null, status: response.status, failure: "invalid_json" };
  }
}

function readEndpointResult(
  result: OptionalJsonResult | null,
  image: boolean,
  alias: boolean,
): { items: unknown[]; fact: OpenRouterEndpointFact } {
  if (alias)
    return {
      items: [],
      fact: { state: "not_applicable", reason: "alias", upstreamStatus: null },
    };
  if (!result)
    return {
      items: [],
      fact: { state: "not_applicable", reason: null, upstreamStatus: null },
    };
  if (result.failure)
    return {
      items: [],
      fact: {
        state: "unavailable",
        reason: result.failure,
        upstreamStatus: result.status,
      },
    };
  const container = image
    ? readRecord(result.payload)
    : readRecord(readRecord(result.payload).data);
  const items = container.endpoints;
  if (
    !Array.isArray(items) ||
    items.some(
      (item) => !item || typeof item !== "object" || Array.isArray(item),
    )
  )
    return {
      items: [],
      fact: {
        state: "unavailable",
        reason: "invalid_schema",
        upstreamStatus: result.status,
      },
    };
  return {
    items,
    fact: {
      state: items.length ? "available" : "empty",
      reason: null,
      upstreamStatus: result.status,
    },
  };
}

function statusFailureCode(status: number): OpenRouterDetailFailureCode {
  return status === 404
    ? "not_found"
    : status === 429
      ? "rate_limited"
      : "upstream_error";
}

function transportFailureCode(error: unknown): OpenRouterDetailFailureCode {
  return error instanceof Error &&
    (error.name === "TimeoutError" || error.name === "AbortError")
    ? "timeout"
    : "transport_error";
}

function readOutputModalities(modelData: unknown): string[] {
  const architecture = readRecord(readRecord(modelData).architecture);
  return Array.isArray(architecture.output_modalities)
    ? architecture.output_modalities.filter(
        (modality): modality is string => typeof modality === "string",
      )
    : [];
}

function unavailableModelResponse(
  modelId: string,
  code: OpenRouterDetailFailureCode,
  upstreamStatus: number | null = null,
): Response {
  return Response.json(
    {
      error: "Official OpenRouter model metadata is temporarily unavailable.",
      code,
      upstreamStatus,
      modelId,
    },
    { status: 502, headers: { "cache-control": "no-store" } },
  );
}

function readRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}
